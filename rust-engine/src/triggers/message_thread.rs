//! A thread with a Windows message loop, as needed by keyboard hooks.
//!
//! The loop blocks in `GetMessageW`. A loop that sleeps between messages would
//! delay every key press of the whole system, because Windows waits for the
//! hook before it delivers a key.

use std::sync::mpsc;
use std::thread::{self, JoinHandle};
use winapi::um::processthreadsapi::GetCurrentThreadId;
use winapi::um::winuser::{GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_QUIT};

pub struct MessageThread {
    id: u32,
    handle: JoinHandle<()>,
}

/// Handed to the thread body, only valid on that thread.
pub struct Messages(());

impl Messages {
    /// Wait for the next message, `None` when the thread shall end.
    pub fn next(&self) -> Option<MSG> {
        unsafe {
            let mut msg: MSG = std::mem::zeroed();
            (GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0).then_some(msg)
        }
    }
}

impl MessageThread {
    pub fn spawn(name: &str, body: impl FnOnce(Messages) + Send + 'static) -> std::io::Result<Self> {
        let (tx, rx) = mpsc::channel();
        let handle = thread::Builder::new().name(name.to_string()).spawn(move || {
            unsafe {
                // Creates the message queue, before that nobody can post to it
                let mut msg: MSG = std::mem::zeroed();
                PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_NOREMOVE);
                let _ = tx.send(GetCurrentThreadId());
            }
            body(Messages(()));
        })?;
        let id = rx.recv().unwrap_or(0);
        Ok(MessageThread { id, handle })
    }

    pub fn stop(self) {
        unsafe { PostThreadMessageW(self.id, WM_QUIT, 0, 0) };
        let _ = self.handle.join();
    }
}
