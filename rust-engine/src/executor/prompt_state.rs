use crate::cancel;
use std::collections::HashMap;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

/// Response from the prompt dialog
#[derive(Debug, Clone, PartialEq)]
pub struct PromptResponse {
    pub value: String,
    pub cancelled: bool,
}

struct Inner {
    next_id: u64,
    /// Open prompts, oldest first. The answer arrives in the second field.
    open: Vec<u64>,
    answers: HashMap<u64, PromptResponse>,
}

/// Connects macros that wait for an answer with the IPC thread that receives
/// it. Several macros can ask at the same time, so each prompt has an id.
pub struct PromptState {
    inner: Mutex<Inner>,
    cvar: Condvar,
}

impl PromptState {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner { next_id: 1, open: Vec::new(), answers: HashMap::new() }),
            cvar: Condvar::new(),
        }
    }

    /// Announce a prompt. Call this before showing the dialog, so that no
    /// answer can come too early.
    pub fn open(&self) -> u64 {
        let mut inner = self.inner.lock().unwrap();
        let id = inner.next_id;
        inner.next_id += 1;
        inner.open.push(id);
        id
    }

    /// Called from the IPC thread when the user answers. Without an id the
    /// oldest open prompt gets the answer. Returns false if nobody waits.
    pub fn send_response(&self, id: Option<u64>, value: String, cancelled: bool) -> bool {
        let mut inner = self.inner.lock().unwrap();
        let Some(id) = id.or_else(|| inner.open.first().copied()).filter(|id| inner.open.contains(id)) else {
            return false;
        };
        inner.open.retain(|open| *open != id);
        inner.answers.insert(id, PromptResponse { value, cancelled });
        self.cvar.notify_all();
        true
    }

    /// Called from the macro thread, blocks until the answer arrives.
    /// `None` means that the macro was cancelled or the time is over.
    pub fn wait_for_response(&self, id: u64, timeout: Option<Duration>) -> Option<PromptResponse> {
        let start = Instant::now();
        let mut inner = self.inner.lock().unwrap();
        loop {
            if let Some(answer) = inner.answers.remove(&id) {
                return Some(answer);
            }
            if cancel::is_cancelled() || timeout.is_some_and(|t| start.elapsed() >= t) {
                inner.open.retain(|open| *open != id);
                return None;
            }
            // Wakes up regularly to look at the cancel flag
            inner = self.cvar.wait_timeout(inner, Duration::from_millis(50)).unwrap().0;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(value: &str) -> Option<PromptResponse> {
        Some(PromptResponse { value: value.to_string(), cancelled: false })
    }

    #[test]
    fn answers_find_their_prompt() {
        let state = PromptState::new();
        let (a, b) = (state.open(), state.open());
        // Both answers are there before anybody waits
        assert!(state.send_response(Some(b), "for b".into(), false));
        assert!(state.send_response(None, "for a".into(), false));
        assert_eq!(state.wait_for_response(a, None), answer("for a"));
        assert_eq!(state.wait_for_response(b, None), answer("for b"));
    }

    #[test]
    fn late_answers_do_not_reach_the_next_prompt() {
        let state = PromptState::new();
        assert!(!state.send_response(None, "nobody asked".into(), false));
        let a = state.open();
        assert!(state.send_response(Some(a), "1".into(), false));
        assert!(!state.send_response(Some(a), "2".into(), false));
        assert_eq!(state.wait_for_response(a, None), answer("1"));
    }

    #[test]
    fn nobody_can_answer_after_the_timeout() {
        let state = PromptState::new();
        let a = state.open();
        assert_eq!(state.wait_for_response(a, Some(Duration::from_millis(100))), None);
        assert!(!state.send_response(Some(a), "late".into(), false));
    }
}
