use std::sync::{Mutex, Condvar};

/// Response from the Electron prompt dialog
#[derive(Debug, Clone)]
pub struct PromptResponse {
    pub value: String,
    pub cancelled: bool,
}

/// Shared prompt state between the IPC thread and the executor thread.
/// The executor blocks on `wait_for_response()` while Electron shows a dialog.
/// The IPC thread calls `send_response()` when the user answers.
pub struct PromptState {
    response: Mutex<Option<PromptResponse>>,
    cvar: Condvar,
}

impl PromptState {
    pub fn new() -> Self {
        Self {
            response: Mutex::new(None),
            cvar: Condvar::new(),
        }
    }

    /// Called from IPC thread when the user responds to a prompt dialog
    pub fn send_response(&self, value: String, cancelled: bool) {
        let mut guard = self.response.lock().unwrap();
        *guard = Some(PromptResponse { value, cancelled });
        self.cvar.notify_one();
    }

    /// Called from executor thread — blocks until Electron sends a response
    pub fn wait_for_response(&self) -> PromptResponse {
        let mut guard = self.response.lock().unwrap();
        // Clear any stale response first
        *guard = None;
        // Wait until a response arrives
        while guard.is_none() {
            guard = self.cvar.wait(guard).unwrap();
        }
        guard.take().unwrap()
    }
}
