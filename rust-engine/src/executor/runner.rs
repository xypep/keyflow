//! Runs macros on their own threads and knows which ones are running, so they
//! can be cancelled.

use crate::cancel::{self, CancelToken};
use crate::input::held;
use std::collections::HashMap;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, PartialEq)]
pub enum RunOutcome {
    Completed,
    Cancelled,
    Failed(String),
}

/// The running macros by id. One macro runs at most once at a time.
#[derive(Default)]
pub struct RunRegistry {
    runs: Mutex<HashMap<String, CancelToken>>,
    changed: Condvar,
}

impl RunRegistry {
    pub fn new() -> Arc<Self> {
        Arc::new(Self::default())
    }

    fn begin(self: &Arc<Self>, macro_id: &str) -> Result<RunGuard, String> {
        let mut runs = self.runs.lock().unwrap();
        if runs.contains_key(macro_id) {
            return Err("Macro is already running".to_string());
        }
        let token = CancelToken::new();
        runs.insert(macro_id.to_string(), token.clone());
        Ok(RunGuard { registry: Arc::clone(self), macro_id: macro_id.to_string(), token })
    }

    /// Returns false if the macro is not running.
    pub fn cancel(&self, macro_id: &str) -> bool {
        match self.runs.lock().unwrap().get(macro_id) {
            Some(token) => {
                token.cancel();
                true
            }
            None => false,
        }
    }

    pub fn cancel_all(&self) -> usize {
        let runs = self.runs.lock().unwrap();
        runs.values().for_each(|token| token.cancel());
        runs.len()
    }

    /// Wait until no macro is running. Returns false on timeout.
    pub fn wait_idle(&self, timeout: Duration) -> bool {
        let deadline = Instant::now() + timeout;
        let mut runs = self.runs.lock().unwrap();
        while !runs.is_empty() {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return false;
            }
            runs = self.changed.wait_timeout(runs, left).unwrap().0;
        }
        true
    }

    /// Run `body` on a new thread. `done` gets the outcome when the macro is no
    /// longer listed as running, so it may be started again right away.
    pub fn spawn(
        self: &Arc<Self>,
        macro_id: &str,
        body: impl FnOnce() -> RunOutcome + Send + 'static,
        done: impl FnOnce(RunOutcome) + Send + 'static,
    ) -> Result<(), String> {
        let guard = self.begin(macro_id)?;
        thread::Builder::new()
            .name(format!("macro {}", macro_id))
            .spawn(move || {
                let outcome = {
                    let _scope = cancel::enter(guard.token.clone());
                    catch_unwind(AssertUnwindSafe(body))
                        .unwrap_or_else(|_| RunOutcome::Failed("Internal error in the engine".to_string()))
                };
                // A finished macro may leave a key pressed on purpose, an
                // interrupted one never got to its release
                if outcome != RunOutcome::Completed {
                    held::release_current_thread();
                }
                drop(guard);
                done(outcome);
            })
            .map(|_| ())
            .map_err(|e| format!("Could not start a thread: {}", e))
    }
}

struct RunGuard {
    registry: Arc<RunRegistry>,
    macro_id: String,
    token: CancelToken,
}

impl Drop for RunGuard {
    fn drop(&mut self) {
        self.registry.runs.lock().unwrap().remove(&self.macro_id);
        self.registry.changed.notify_all();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    const WAIT: Duration = Duration::from_secs(10);

    fn sleeper() -> RunOutcome {
        match cancel::sleep(Duration::from_secs(60)) {
            Ok(()) => RunOutcome::Completed,
            Err(_) => RunOutcome::Cancelled,
        }
    }

    #[test]
    fn runs_in_the_background_and_can_be_cancelled() {
        let registry = RunRegistry::new();
        let (tx, rx) = mpsc::channel();
        registry.spawn("a", sleeper, move |o| tx.send(o).unwrap()).unwrap();
        assert!(registry.spawn("a", sleeper, |_| {}).is_err(), "same macro twice");
        assert!(rx.try_recv().is_err());
        assert!(registry.cancel("a"));
        assert_eq!(rx.recv_timeout(WAIT).unwrap(), RunOutcome::Cancelled);
        assert!(!registry.cancel("a"));
    }

    #[test]
    fn a_macro_can_start_again_when_done_is_called() {
        let registry = RunRegistry::new();
        let (tx, rx) = mpsc::channel();
        let again = Arc::clone(&registry);
        registry.spawn("a", || RunOutcome::Completed, move |_| {
            tx.send(again.spawn("a", || RunOutcome::Completed, |_| {})).unwrap();
        }).unwrap();
        assert_eq!(rx.recv_timeout(WAIT).unwrap(), Ok(()));
    }

    #[test]
    fn cancel_all_stops_every_macro() {
        let registry = RunRegistry::new();
        for id in ["a", "b", "c"] {
            registry.spawn(id, sleeper, |_| {}).unwrap();
        }
        assert!(!registry.wait_idle(Duration::from_millis(20)));
        assert_eq!(registry.cancel_all(), 3);
        assert!(registry.wait_idle(WAIT));
    }

    #[test]
    fn a_crash_ends_only_the_macro() {
        let registry = RunRegistry::new();
        let (tx, rx) = mpsc::channel();
        registry.spawn("a", || panic!("test"), move |o| tx.send(o).unwrap()).unwrap();
        assert!(matches!(rx.recv_timeout(WAIT).unwrap(), RunOutcome::Failed(_)));
        assert!(registry.wait_idle(WAIT));
    }
}
