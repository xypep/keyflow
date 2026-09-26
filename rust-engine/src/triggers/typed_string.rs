use std::sync::mpsc::Sender;
use std::thread;

#[cfg(windows)]
use winapi::shared::minwindef::{WPARAM, LPARAM, LRESULT};
#[cfg(windows)]
use winapi::um::winuser::{
    SetWindowsHookExW, UnhookWindowsHookEx, CallNextHookEx,
    WH_KEYBOARD_LL, KBDLLHOOKSTRUCT, HC_ACTION, MSG,
};

/// A typed string trigger binding
#[derive(Debug, Clone)]
pub struct TypedStringBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub trigger_string: String,
    pub case_sensitive: bool,
}

/// Event sent when a typed string is detected
#[derive(Debug, Clone)]
pub struct TypedStringEvent {
    pub macro_id: String,
    pub trigger_id: String,
}

pub struct TypedStringListener {
    bindings: Vec<TypedStringBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: std::sync::Arc<std::sync::atomic::AtomicBool>,
}

// Thread-local storage for the hook callback
#[cfg(windows)]
thread_local! {
    static TYPED_BUFFER: std::cell::RefCell<String> = std::cell::RefCell::new(String::new());
    static TYPED_BINDINGS: std::cell::RefCell<Vec<TypedStringBinding>> = std::cell::RefCell::new(Vec::new());
    static TYPED_SENDER: std::cell::RefCell<Option<Sender<TypedStringEvent>>> = std::cell::RefCell::new(None);
}

impl TypedStringListener {
    pub fn new() -> Self {
        Self {
            bindings: Vec::new(),
            thread_handle: None,
            running: std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false)),
        }
    }

    pub fn add_binding(&mut self, binding: TypedStringBinding) {
        self.bindings.push(binding);
    }

    pub fn remove_bindings_for_macro(&mut self, macro_id: &str) {
        self.bindings.retain(|b| b.macro_id != macro_id);
    }

    pub fn start(&mut self, event_sender: Sender<TypedStringEvent>) {
        if self.running.load(std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        self.running.store(true, std::sync::atomic::Ordering::SeqCst);

        let bindings = self.bindings.clone();
        let running = self.running.clone();

        let handle = thread::spawn(move || {
            #[cfg(windows)]
            typed_string_hook_loop(bindings, event_sender, running);
        });

        self.thread_handle = Some(handle);
        eprintln!("[Triggers] Typed string listener started ({} bindings)", self.bindings.len());
    }

    pub fn stop(&mut self) {
        self.running.store(false, std::sync::atomic::Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Typed string listener stopped");
    }
}

#[cfg(windows)]
fn typed_string_hook_loop(
    bindings: Vec<TypedStringBinding>,
    event_sender: Sender<TypedStringEvent>,
    running: std::sync::Arc<std::sync::atomic::AtomicBool>,
) {
    // Store bindings and sender in thread-local storage for the hook callback
    TYPED_BINDINGS.with(|b| *b.borrow_mut() = bindings);
    TYPED_SENDER.with(|s| *s.borrow_mut() = Some(event_sender));
    TYPED_BUFFER.with(|b| b.borrow_mut().clear());

    unsafe {
        let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(typed_string_hook_proc), std::ptr::null_mut(), 0);
        if hook.is_null() {
            eprintln!("[Triggers] Failed to set keyboard hook for typed strings");
            return;
        }

        // Message loop (required for low-level hooks)
        let mut msg: MSG = std::mem::zeroed();
        while running.load(std::sync::atomic::Ordering::SeqCst) {
            use winapi::um::winuser::PeekMessageW;
            use winapi::um::winuser::PM_REMOVE;
            if PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                // Process message
            }
            thread::sleep(std::time::Duration::from_millis(10));
        }

        UnhookWindowsHookEx(hook);
    }
}

#[cfg(windows)]
unsafe extern "system" fn typed_string_hook_proc(
    code: i32,
    w_param: WPARAM,
    l_param: LPARAM,
) -> LRESULT {
    use winapi::um::winuser::{WM_KEYDOWN, WM_SYSKEYDOWN, MapVirtualKeyW, MAPVK_VK_TO_CHAR};

    if code == HC_ACTION && (w_param as u32 == WM_KEYDOWN || w_param as u32 == WM_SYSKEYDOWN) {
        let kb = &*(l_param as *const KBDLLHOOKSTRUCT);
        let vk = kb.vkCode;

        // Convert VK to char
        let ch = MapVirtualKeyW(vk, MAPVK_VK_TO_CHAR);
        if ch != 0 {
            if let Some(c) = char::from_u32(ch) {
                let c = c.to_lowercase().next().unwrap_or(c);

                TYPED_BUFFER.with(|buffer| {
                    let mut buf = buffer.borrow_mut();
                    buf.push(c);

                    // Keep buffer to a reasonable size (longest trigger string + margin)
                    if buf.len() > 100 {
                        let drain_to = buf.len() - 50;
                        buf.drain(..drain_to);
                    }

                    // Check for matches
                    TYPED_BINDINGS.with(|bindings| {
                        let bindings = bindings.borrow();
                        for binding in bindings.iter() {
                            let trigger = if binding.case_sensitive {
                                &binding.trigger_string
                            } else {
                                &binding.trigger_string.to_lowercase()
                            };

                            if buf.ends_with(trigger) {
                                eprintln!("[Triggers] Typed string matched: '{}'", binding.trigger_string);
                                TYPED_SENDER.with(|sender| {
                                    if let Some(ref s) = *sender.borrow() {
                                        let _ = s.send(TypedStringEvent {
                                            macro_id: binding.macro_id.clone(),
                                            trigger_id: binding.trigger_id.clone(),
                                        });
                                    }
                                });
                                buf.clear();
                            }
                        }
                    });
                });
            }
        }

        // Reset buffer on Enter, Escape, Tab
        if vk == 0x0D || vk == 0x1B || vk == 0x09 {
            TYPED_BUFFER.with(|buffer| buffer.borrow_mut().clear());
        }
    }

    CallNextHookEx(std::ptr::null_mut(), code, w_param, l_param)
}

impl Drop for TypedStringListener {
    fn drop(&mut self) {
        self.stop();
    }
}
