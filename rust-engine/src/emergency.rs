//! The emergency stop key. It works in every program and at any time.
//!
//! Two ways, because each has a gap: a registered hotkey only fires with
//! exactly these modifiers, but the running macro may hold down another one.
//! A keyboard hook sees that, but gets no keys while a window with admin
//! rights is in front.

/// Shown in the user interface, keep in sync with `KEY` and the modifiers.
pub const HOTKEY_LABEL: &str = "Ctrl+Alt+F12";

#[cfg(windows)]
pub use windows::start;

#[cfg(not(windows))]
pub fn start(_on_stop: impl Fn() + Send + 'static) -> Result<(), String> {
    Err("not supported on this platform".to_string())
}

#[cfg(windows)]
mod windows {
    use crate::triggers::message_thread::MessageThread;
    use std::cell::RefCell;
    use std::sync::mpsc::{self, Sender};
    use std::thread;
    use winapi::shared::minwindef::{LPARAM, LRESULT, WPARAM};
    use winapi::um::winuser::{
        CallNextHookEx, GetAsyncKeyState, RegisterHotKey, SetWindowsHookExW, UnhookWindowsHookEx,
        UnregisterHotKey, HC_ACTION, KBDLLHOOKSTRUCT, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, VK_CONTROL,
        VK_F12, VK_MENU, WH_KEYBOARD_LL, WM_HOTKEY, WM_KEYDOWN, WM_SYSKEYDOWN,
    };

    const KEY: i32 = VK_F12;
    const HOTKEY_ID: i32 = 1;

    thread_local! {
        static SENDER: RefCell<Option<Sender<()>>> = const { RefCell::new(None) };
    }

    /// Runs until the engine exits. `on_stop` is called on its own thread, the
    /// hook itself must return at once.
    pub fn start(on_stop: impl Fn() + Send + 'static) -> Result<(), String> {
        let (tx, rx) = mpsc::channel::<()>();
        thread::Builder::new().name("emergency-stop".into()).spawn(move || {
            while rx.recv().is_ok() {
                on_stop();
                // Hook and hotkey report the same press, holding repeats it
                while rx.try_recv().is_ok() {}
            }
        }).map_err(|e| e.to_string())?;

        let (ready_tx, ready_rx) = mpsc::channel();
        MessageThread::spawn("emergency-key", move |messages| unsafe {
            SENDER.with(|s| *s.borrow_mut() = Some(tx.clone()));
            let hotkey = RegisterHotKey(
                std::ptr::null_mut(), HOTKEY_ID, (MOD_CONTROL | MOD_ALT | MOD_NOREPEAT) as u32, KEY as u32,
            ) != 0;
            let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), std::ptr::null_mut(), 0);
            let _ = ready_tx.send((hotkey, !hook.is_null()));
            while let Some(msg) = messages.next() {
                if msg.message == WM_HOTKEY {
                    let _ = tx.send(());
                }
            }
            if !hook.is_null() {
                UnhookWindowsHookEx(hook);
            }
            UnregisterHotKey(std::ptr::null_mut(), HOTKEY_ID);
        }).map_err(|e| e.to_string())?;

        match ready_rx.recv() {
            Ok((true, true)) => Ok(()),
            Ok((false, true)) => {
                eprintln!("[Emergency] Hotkey is taken by another program, using the hook only");
                Ok(())
            }
            Ok((true, false)) => {
                eprintln!("[Emergency] No keyboard hook, using the hotkey only");
                Ok(())
            }
            _ => Err("neither hotkey nor keyboard hook available".to_string()),
        }
    }

    unsafe extern "system" fn hook_proc(code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
        if code == HC_ACTION && (w_param as u32 == WM_KEYDOWN || w_param as u32 == WM_SYSKEYDOWN) {
            let kb = &*(l_param as *const KBDLLHOOKSTRUCT);
            let down = |vk: i32| GetAsyncKeyState(vk) < 0;
            if kb.vkCode == KEY as u32 && down(VK_CONTROL) && down(VK_MENU) {
                SENDER.with(|s| {
                    if let Some(sender) = s.borrow().as_ref() {
                        let _ = sender.send(());
                    }
                });
            }
        }
        CallNextHookEx(std::ptr::null_mut(), code, w_param, l_param)
    }
}
