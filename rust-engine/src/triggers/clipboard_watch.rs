use super::bindings::{impl_binding, SharedBindings};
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

impl_binding!(ClipboardWatchBinding);

pub struct ClipboardWatchListener {
    bindings: SharedBindings<ClipboardWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl ClipboardWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn bindings(&self) -> &SharedBindings<ClipboardWatchBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<ClipboardWatchEvent>) {
        self.start_with(event_sender, clipboard_sequence, Duration::from_millis(250));
    }

    /// `probe` reads the current state from Windows, tests pass their own.
    fn start_with<P>(&mut self, event_sender: Sender<ClipboardWatchEvent>, probe: P, interval: Duration)
    where
        P: Fn() -> Option<u32> + Send + 'static,
    {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let bindings = self.bindings.clone();
        let running = self.running.clone();
        self.thread_handle = Some(thread::spawn(move || {
            clipboard_watch_loop(bindings, event_sender, running, probe, interval);
        }));
        eprintln!("[Triggers] Clipboard watch listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Clipboard watch listener stopped");
    }
}

fn clipboard_watch_loop(
    bindings: SharedBindings<ClipboardWatchBinding>,
    event_sender: Sender<ClipboardWatchEvent>,
    running: Arc<AtomicBool>,
    probe: impl Fn() -> Option<u32>,
    interval: Duration,
) {
    let mut last_seq = probe();

    while running.load(Ordering::SeqCst) {
        let current_seq = probe();

        if current_seq != last_seq {
            last_seq = current_seq;
            for entry in bindings.snapshot() {
                eprintln!("[Triggers] Clipboard changed: macro={}", entry.binding.macro_id);
                let _ = event_sender.send(ClipboardWatchEvent {
                    macro_id: entry.binding.macro_id,
                    trigger_id: entry.binding.trigger_id,
                });
            }
        }

        thread::sleep(interval);
    }
}

/// Windows counts every change of the clipboard.
fn clipboard_sequence() -> Option<u32> {
    #[cfg(windows)]
    {
        Some(unsafe { winapi::um::winuser::GetClipboardSequenceNumber() })
    }
    #[cfg(not(windows))]
    {
        None
    }
}

impl Drop for ClipboardWatchListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU32;
    use std::sync::mpsc;

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let seq = Arc::new(AtomicU32::new(1));
        let probe_seq = Arc::clone(&seq);
        let (tx, rx) = mpsc::channel();
        let mut listener = ClipboardWatchListener::new();
        listener.start_with(tx, move || Some(probe_seq.load(Ordering::SeqCst)), Duration::from_millis(5));

        listener.bindings().add(ClipboardWatchBinding { macro_id: "m".into(), trigger_id: "t".into() });
        // The listener may take its first reading only after this change
        let event = loop {
            seq.fetch_add(1, Ordering::SeqCst);
            if let Ok(event) = rx.recv_timeout(Duration::from_millis(200)) {
                break event;
            }
        };
        assert_eq!((event.macro_id.as_str(), event.trigger_id.as_str()), ("m", "t"));

        listener.bindings().remove("m", None);
        thread::sleep(Duration::from_millis(50));
        while rx.try_recv().is_ok() {}
        seq.fetch_add(1, Ordering::SeqCst);
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }
}
