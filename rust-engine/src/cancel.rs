//! Cooperative cancellation for macros and the NN agent.
//!
//! Every run gets a [`CancelToken`]. The thread that executes the run enters it
//! with [`enter`], so blocking code deep inside an action (typing, sleeping,
//! waiting for a child process) can ask [`is_cancelled`] without having the
//! token passed through every function.

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

/// Error text used by helpers that return `Result<_, String>`.
pub const CANCELLED: &str = "Macro cancelled";

struct Inner {
    cancelled: AtomicBool,
    lock: Mutex<()>,
    cvar: Condvar,
}

#[derive(Clone)]
pub struct CancelToken(Arc<Inner>);

impl CancelToken {
    pub fn new() -> Self {
        CancelToken(Arc::new(Inner {
            cancelled: AtomicBool::new(false),
            lock: Mutex::new(()),
            cvar: Condvar::new(),
        }))
    }

    pub fn cancel(&self) {
        // Set the flag under the lock, otherwise a sleeper that just checked it
        // could miss the wake-up.
        let _guard = self.0.lock.lock().unwrap();
        self.0.cancelled.store(true, Ordering::SeqCst);
        self.0.cvar.notify_all();
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.cancelled.load(Ordering::SeqCst)
    }

    /// Sleep for `duration`, waking up early on cancellation.
    /// Returns true if the token was cancelled.
    pub fn wait(&self, duration: Duration) -> bool {
        let start = Instant::now();
        let mut guard = self.0.lock.lock().unwrap();
        while !self.is_cancelled() {
            let Some(left) = duration.checked_sub(start.elapsed()).filter(|d| !d.is_zero()) else {
                return false;
            };
            guard = self.0.cvar.wait_timeout(guard, left).unwrap().0;
        }
        true
    }
}

thread_local! {
    static CURRENT: RefCell<Option<CancelToken>> = const { RefCell::new(None) };
}

/// Makes a token the current one for this thread until dropped.
pub struct CancelScope {
    previous: Option<CancelToken>,
}

pub fn enter(token: CancelToken) -> CancelScope {
    CancelScope { previous: CURRENT.with(|c| c.borrow_mut().replace(token)) }
}

impl Drop for CancelScope {
    fn drop(&mut self) {
        let previous = self.previous.take();
        CURRENT.with(|c| *c.borrow_mut() = previous);
    }
}

pub fn is_cancelled() -> bool {
    CURRENT.with(|c| c.borrow().as_ref().is_some_and(|t| t.is_cancelled()))
}

pub fn check() -> Result<(), String> {
    if is_cancelled() { Err(CANCELLED.to_string()) } else { Ok(()) }
}

/// Sleep that ends early with an error when the current run is cancelled.
pub fn sleep(duration: Duration) -> Result<(), String> {
    let token = CURRENT.with(|c| c.borrow().clone());
    match token {
        Some(token) if token.wait(duration) => Err(CANCELLED.to_string()),
        Some(_) => Ok(()),
        None => {
            std::thread::sleep(duration);
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sleep_runs_to_the_end_without_cancel() {
        let _scope = enter(CancelToken::new());
        let start = Instant::now();
        assert!(sleep(Duration::from_millis(40)).is_ok());
        assert!(start.elapsed() >= Duration::from_millis(40));
    }

    #[test]
    fn cancel_wakes_a_long_sleep() {
        let token = CancelToken::new();
        let remote = token.clone();
        let _scope = enter(token);
        let canceller = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(50));
            remote.cancel();
        });
        let start = Instant::now();
        assert_eq!(sleep(Duration::from_secs(60)), Err(CANCELLED.to_string()));
        assert!(start.elapsed() < Duration::from_secs(10));
        canceller.join().unwrap();
    }

    #[test]
    fn scope_ends_with_the_guard() {
        let token = CancelToken::new();
        token.cancel();
        {
            let _scope = enter(token);
            assert!(is_cancelled());
        }
        assert!(!is_cancelled());
    }
}
