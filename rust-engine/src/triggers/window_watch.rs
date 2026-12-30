use super::bindings::{impl_binding, SharedBindings};
use std::collections::HashSet;
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

/// Window watch trigger binding
#[derive(Debug, Clone)]
pub struct WindowWatchBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub title_contains: String,
    pub on_appear: bool,  // true = trigger when window appears, false = when closed
}

/// Event sent when a matching window appears or closes
#[derive(Debug, Clone)]
pub struct WindowWatchEvent {
    pub macro_id: String,
    pub trigger_id: String,
    pub window_title: String,
}

impl_binding!(WindowWatchBinding);

pub struct WindowWatchListener {
    bindings: SharedBindings<WindowWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl WindowWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn bindings(&self) -> &SharedBindings<WindowWatchBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<WindowWatchEvent>) {
        self.start_with(event_sender, get_all_window_titles, Duration::from_millis(500));
    }

    /// `probe` reads the current state from Windows, tests pass their own.
    fn start_with<P>(&mut self, event_sender: Sender<WindowWatchEvent>, probe: P, interval: Duration)
    where
        P: Fn() -> HashSet<String> + Send + 'static,
    {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let bindings = self.bindings.clone();
        let running = self.running.clone();
        self.thread_handle = Some(thread::spawn(move || {
            window_watch_loop(bindings, event_sender, running, probe, interval);
        }));
        eprintln!("[Triggers] Window watch listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Window watch listener stopped");
    }
}

fn window_watch_loop(
    bindings: SharedBindings<WindowWatchBinding>,
    event_sender: Sender<WindowWatchEvent>,
    running: Arc<AtomicBool>,
    probe: impl Fn() -> HashSet<String>,
    interval: Duration,
) {
    let mut previous_titles = probe();

    while running.load(Ordering::SeqCst) {
        let current_titles = probe();

        for entry in bindings.snapshot() {
            let binding = entry.binding;
            let search = binding.title_contains.to_lowercase();
            let changed = if binding.on_appear {
                current_titles.difference(&previous_titles)
            } else {
                previous_titles.difference(&current_titles)
            };
            for title in changed.filter(|t| t.to_lowercase().contains(&search)) {
                eprintln!("[Triggers] Window {}: '{}'", if binding.on_appear { "appeared" } else { "closed" }, title);
                let _ = event_sender.send(WindowWatchEvent {
                    macro_id: binding.macro_id.clone(),
                    trigger_id: binding.trigger_id.clone(),
                    window_title: title.clone(),
                });
            }
        }

        previous_titles = current_titles;
        thread::sleep(interval);
    }
}

#[cfg(not(windows))]
fn get_all_window_titles() -> HashSet<String> {
    HashSet::new()
}

/// Get titles of all visible top-level windows
#[cfg(windows)]
fn get_all_window_titles() -> HashSet<String> {
    use winapi::shared::minwindef::{BOOL, LPARAM, TRUE};
    use winapi::um::winuser::{EnumWindows, GetWindowTextW, IsWindowVisible};

    let mut titles: HashSet<String> = HashSet::new();
    let titles_ptr = &mut titles as *mut HashSet<String> as LPARAM;

    unsafe extern "system" fn enum_callback(hwnd: winapi::shared::windef::HWND, lparam: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) != 0 {
            let mut buf = [0u16; 512];
            let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if len > 0 {
                let title = String::from_utf16_lossy(&buf[..len as usize]);
                if !title.is_empty() {
                    let titles = &mut *(lparam as *mut HashSet<String>);
                    titles.insert(title);
                }
            }
        }
        TRUE
    }

    unsafe {
        EnumWindows(Some(enum_callback), titles_ptr);
    }

    titles
}

impl Drop for WindowWatchListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::sync::Mutex;

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let windows = Arc::new(Mutex::new(HashSet::from(["Report - Editor".to_string()])));
        let probe = Arc::clone(&windows);
        let (started, is_started) = mpsc::channel();
        let (tx, rx) = mpsc::channel();
        let mut listener = WindowWatchListener::new();
        listener.start_with(tx, move || {
            let titles = probe.lock().unwrap().clone();
            let _ = started.send(());
            titles
        }, Duration::from_millis(5));
        is_started.recv().unwrap(); // initial state is read

        for (id, on_appear) in [("open", true), ("close", false)] {
            listener.bindings().add(WindowWatchBinding {
                macro_id: id.into(), trigger_id: "t".into(), title_contains: "report".into(), on_appear,
            });
        }
        // The window that was already open does not count as new
        assert!(rx.recv_timeout(Duration::from_millis(100)).is_err());

        let wait = Duration::from_secs(10);
        windows.lock().unwrap().insert("Report 2".into());
        let event = rx.recv_timeout(wait).unwrap();
        assert_eq!((event.macro_id.as_str(), event.window_title.as_str()), ("open", "Report 2"));
        windows.lock().unwrap().remove("Report 2");
        assert_eq!(rx.recv_timeout(wait).unwrap().macro_id, "close");

        listener.bindings().remove("open", None);
        windows.lock().unwrap().insert("Report 3".into());
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }
}
