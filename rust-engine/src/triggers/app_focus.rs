use super::bindings::{impl_binding, SharedBindings};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;

/// Binding for app focus triggers
#[derive(Debug, Clone)]
pub struct AppFocusBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub app_name: String,       // Process name or window title substring
    pub on_focus: bool,         // true = trigger on focus gained, false = on focus lost
}

/// Event sent when app focus changes
#[derive(Debug, Clone)]
pub struct AppFocusEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

impl_binding!(AppFocusBinding);

pub struct AppFocusListener {
    bindings: SharedBindings<AppFocusBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl AppFocusListener {
    pub fn new() -> Self {
        Self {
            bindings: SharedBindings::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn bindings(&self) -> &SharedBindings<AppFocusBinding> {
        &self.bindings
    }

    pub fn start(&mut self, event_sender: Sender<AppFocusEvent>) {
        self.start_with(event_sender, focused_window, Duration::from_millis(200));
    }

    /// `probe` reads the current state from Windows, tests pass their own.
    fn start_with<P>(&mut self, event_sender: Sender<AppFocusEvent>, probe: P, interval: Duration)
    where
        P: Fn() -> Option<FocusedWindow> + Send + 'static,
    {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }

        let bindings = self.bindings.clone();
        let running = self.running.clone();
        self.thread_handle = Some(thread::spawn(move || {
            app_focus_poll_loop(bindings, event_sender, running, probe, interval);
        }));
        eprintln!("[Triggers] App focus listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] App focus listener stopped");
    }
}

/// Title and program file name of the window in the foreground.
#[derive(Debug, Clone, Default, PartialEq)]
struct FocusedWindow {
    title: String,
    process: String,
}

impl FocusedWindow {
    fn matches(&self, app_lower: &str) -> bool {
        self.title.to_lowercase().contains(app_lower) || self.process.to_lowercase().contains(app_lower)
    }
}

fn app_focus_poll_loop(
    bindings: SharedBindings<AppFocusBinding>,
    event_sender: Sender<AppFocusEvent>,
    running: Arc<AtomicBool>,
    probe: impl Fn() -> Option<FocusedWindow>,
    interval: Duration,
) {
    // The app that already has the focus at the start has not just gained it
    let mut last = probe().unwrap_or_default();

    while running.load(Ordering::SeqCst) {
        if let Some(current) = probe().filter(|w| *w != last) {
            let previous = std::mem::replace(&mut last, current.clone());
            for entry in bindings.snapshot() {
                let binding = entry.binding;
                let app_lower = binding.app_name.to_lowercase();
                let now = current.matches(&app_lower);
                let before = previous.matches(&app_lower);
                if now != before && now == binding.on_focus {
                    eprintln!("[Triggers] App focus {}: {}", if now { "gained" } else { "lost" }, binding.app_name);
                    let _ = event_sender.send(AppFocusEvent {
                        macro_id: binding.macro_id,
                        trigger_id: binding.trigger_id,
                    });
                }
            }
        }

        thread::sleep(interval);
    }
}

#[cfg(windows)]
fn focused_window() -> Option<FocusedWindow> {
    use winapi::um::winuser::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId};
    use winapi::um::processthreadsapi::OpenProcess;
    use winapi::um::handleapi::CloseHandle;
    use winapi::um::winnt::PROCESS_QUERY_LIMITED_INFORMATION;
    use winapi::um::winbase::QueryFullProcessImageNameW;

    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32).max(0);
        let title = String::from_utf16_lossy(&buf[..len as usize]);

        let mut process = String::new();
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if !handle.is_null() {
            let mut size = buf.len() as u32;
            if QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size) != 0 {
                let path = String::from_utf16_lossy(&buf[..size as usize]);
                process = path.rsplit('\\').next().unwrap_or("").to_string();
            }
            CloseHandle(handle);
        }
        Some(FocusedWindow { title, process })
    }
}

#[cfg(not(windows))]
fn focused_window() -> Option<FocusedWindow> {
    None
}

impl Drop for AppFocusListener {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::sync::Mutex;

    fn binding(id: &str, on_focus: bool) -> AppFocusBinding {
        AppFocusBinding { macro_id: id.into(), trigger_id: "t".into(), app_name: "Notepad".into(), on_focus }
    }

    #[test]
    fn binding_added_after_start_fires_until_removed() {
        let window = |process: &str| FocusedWindow { title: "x".into(), process: process.into() };
        let focused = Arc::new(Mutex::new(window("explorer.exe")));
        let probe = Arc::clone(&focused);
        let (started, is_started) = mpsc::channel();
        let (tx, rx) = mpsc::channel();
        let mut listener = AppFocusListener::new();
        listener.start_with(tx, move || {
            let window = probe.lock().unwrap().clone();
            let _ = started.send(());
            Some(window)
        }, Duration::from_millis(5));
        is_started.recv().unwrap(); // initial state is read

        listener.bindings().add(binding("gain", true));
        listener.bindings().add(binding("lose", false));
        let wait = Duration::from_secs(10);
        *focused.lock().unwrap() = window("notepad.exe");
        assert_eq!(rx.recv_timeout(wait).unwrap().macro_id, "gain");
        *focused.lock().unwrap() = window("explorer.exe");
        assert_eq!(rx.recv_timeout(wait).unwrap().macro_id, "lose");

        listener.bindings().remove("gain", None);
        *focused.lock().unwrap() = window("notepad.exe");
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err());
    }
}
