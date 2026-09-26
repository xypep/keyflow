use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

/// Clipboard watch trigger binding
#[derive(Debug, Clone)]
pub struct ClipboardWatchBinding {
    pub macro_id: String,
    pub trigger_id: String,
}

/// Event sent when clipboard content changes
#[derive(Debug, Clone)]
pub struct ClipboardWatchEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

pub struct ClipboardWatchListener {
    bindings: Vec<ClipboardWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl ClipboardWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: ClipboardWatchBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<ClipboardWatchEvent>) {
        if self.running.load(Ordering::SeqCst) {
            return;
        }
        self.running.store(true, Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            #[cfg(windows)]
            clipboard_watch_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] Clipboard watch listener started ({} bindings)", self.bindings.len());
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Clipboard watch listener stopped");
    }
}

#[cfg(windows)]
fn clipboard_watch_loop(
    bindings: Vec<ClipboardWatchBinding>,
    event_sender: Sender<ClipboardWatchEvent>,
    running: Arc<AtomicBool>,
) {
    use winapi::um::winuser::{GetClipboardSequenceNumber};

    let mut last_seq = unsafe { GetClipboardSequenceNumber() };

    while running.load(Ordering::SeqCst) {
        let current_seq = unsafe { GetClipboardSequenceNumber() };

        if current_seq != last_seq {
            last_seq = current_seq;
            eprintln!("[Triggers] Clipboard changed (seq={})", current_seq);

            for binding in &bindings {
                let _ = event_sender.send(ClipboardWatchEvent {
                    macro_id: binding.macro_id.clone(),
                    trigger_id: binding.trigger_id.clone(),
                });
            }
        }

        thread::sleep(Duration::from_millis(250));
    }
}

impl Drop for ClipboardWatchListener {
    fn drop(&mut self) {
        self.stop();
    }
}
