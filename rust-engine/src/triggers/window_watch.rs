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

pub struct WindowWatchListener {
    bindings: Vec<WindowWatchBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl WindowWatchListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: WindowWatchBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<WindowWatchEvent>) {
        if self.running.load(Ordering::SeqCst) {
            return;
        }
        self.running.store(true, Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            #[cfg(windows)]
            window_watch_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] Window watch listener started ({} bindings)", self.bindings.len());
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Window watch listener stopped");
    }
}

#[cfg(windows)]
fn window_watch_loop(
    bindings: Vec<WindowWatchBinding>,
    event_sender: Sender<WindowWatchEvent>,
    running: Arc<AtomicBool>,
) {
    let mut previous_titles: HashSet<String> = get_all_window_titles();

    while running.load(Ordering::SeqCst) {
        let current_titles = get_all_window_titles();

        for binding in &bindings {
            let search = binding.title_contains.to_lowercase();

            if binding.on_appear {
                // Check for new windows matching the pattern
                for title in &current_titles {
                    if title.to_lowercase().contains(&search) && !previous_titles.contains(title) {
                        eprintln!("[Triggers] Window appeared: '{}'", title);
                        let _ = event_sender.send(WindowWatchEvent {
                            macro_id: binding.macro_id.clone(),
                            trigger_id: binding.trigger_id.clone(),
                            window_title: title.clone(),
                        });
                    }
                }
            } else {
                // Check for closed windows matching the pattern
                for title in &previous_titles {
                    if title.to_lowercase().contains(&search) && !current_titles.contains(title) {
                        eprintln!("[Triggers] Window closed: '{}'", title);
                        let _ = event_sender.send(WindowWatchEvent {
                            macro_id: binding.macro_id.clone(),
                            trigger_id: binding.trigger_id.clone(),
                            window_title: title.clone(),
                        });
                    }
                }
            }
        }

        previous_titles = current_titles;
        thread::sleep(Duration::from_millis(500));
    }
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
