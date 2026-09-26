use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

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

pub struct AppFocusListener {
    bindings: Vec<AppFocusBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl AppFocusListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: AppFocusBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<AppFocusEvent>) {
        if self.running.load(Ordering::SeqCst) {
            return;
        }
        self.running.store(true, Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            #[cfg(windows)]
            app_focus_poll_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] App focus listener started ({} bindings)", self.bindings.len());
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] App focus listener stopped");
    }
}

#[cfg(windows)]
fn app_focus_poll_loop(
    bindings: Vec<AppFocusBinding>,
    event_sender: Sender<AppFocusEvent>,
    running: Arc<AtomicBool>,
) {
    use winapi::um::winuser::{GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId};
    use winapi::um::processthreadsapi::OpenProcess;
    use winapi::um::handleapi::CloseHandle;
    use winapi::um::winnt::PROCESS_QUERY_LIMITED_INFORMATION;
    use winapi::um::psapi::GetModuleFileNameExW;

    let mut last_title = String::new();
    let mut last_process = String::new();

    while running.load(Ordering::SeqCst) {
        unsafe {
            let hwnd = GetForegroundWindow();
            if !hwnd.is_null() {
                // Get window title
                let mut title_buf = [0u16; 512];
                let len = GetWindowTextW(hwnd, title_buf.as_mut_ptr(), title_buf.len() as i32);
                let title = String::from_utf16_lossy(&title_buf[..len as usize]);

                // Get process name
                let mut pid: u32 = 0;
                GetWindowThreadProcessId(hwnd, &mut pid);
                let process_name = if pid != 0 {
                    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                    if !handle.is_null() {
                        let mut name_buf = [0u16; 512];
                        let name_len = GetModuleFileNameExW(handle, std::ptr::null_mut(), name_buf.as_mut_ptr(), name_buf.len() as u32);
                        CloseHandle(handle);
                        if name_len > 0 {
                            let full_path = String::from_utf16_lossy(&name_buf[..name_len as usize]);
                            full_path.rsplit('\\').next().unwrap_or("").to_string()
                        } else {
                            String::new()
                        }
                    } else {
                        String::new()
                    }
                } else {
                    String::new()
                };

                // Check if focus changed
                if title != last_title || process_name != last_process {
                    let prev_title = last_title.clone();
                    let prev_process = last_process.clone();
                    last_title = title.clone();
                    last_process = process_name.clone();

                    for binding in &bindings {
                        let app_lower = binding.app_name.to_lowercase();
                        let matches_current =
                            title.to_lowercase().contains(&app_lower) ||
                            process_name.to_lowercase().contains(&app_lower);
                        let matches_previous =
                            prev_title.to_lowercase().contains(&app_lower) ||
                            prev_process.to_lowercase().contains(&app_lower);

                        if binding.on_focus && matches_current && !matches_previous {
                            eprintln!("[Triggers] App focus gained: {}", binding.app_name);
                            let _ = event_sender.send(AppFocusEvent {
                                macro_id: binding.macro_id.clone(),
                                trigger_id: binding.trigger_id.clone(),
                            });
                        } else if !binding.on_focus && !matches_current && matches_previous {
                            eprintln!("[Triggers] App focus lost: {}", binding.app_name);
                            let _ = event_sender.send(AppFocusEvent {
                                macro_id: binding.macro_id.clone(),
                                trigger_id: binding.trigger_id.clone(),
                            });
                        }
                    }
                }
            }
        }

        thread::sleep(std::time::Duration::from_millis(200));
    }
}

impl Drop for AppFocusListener {
    fn drop(&mut self) {
        self.stop();
    }
}
