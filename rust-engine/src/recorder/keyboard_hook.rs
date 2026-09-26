use super::RecorderState;
use super::action_builder::RawEvent;
use std::sync::Arc;

#[cfg(windows)]
use winapi::um::winuser::{
    SetWindowsHookExW, UnhookWindowsHookEx, CallNextHookEx, GetMessageW,
    WH_KEYBOARD_LL, KBDLLHOOKSTRUCT, HC_ACTION,
    GetForegroundWindow, GetWindowTextW,
};
#[cfg(windows)]
use winapi::shared::windef::HHOOK;
#[cfg(windows)]
use winapi::shared::minwindef::{WPARAM, LPARAM, LRESULT};
#[cfg(windows)]
use std::ptr;

#[cfg(windows)]
static mut KEYBOARD_HOOK: HHOOK = ptr::null_mut();
#[cfg(windows)]
static mut RECORDER_STATE: Option<*const RecorderState> = None;

#[cfg(windows)]
unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        if let Some(state_ptr) = RECORDER_STATE {
            let state = &*state_ptr;
            if state.is_recording() {
                let kb = &*(lparam as *const KBDLLHOOKSTRUCT);
                let is_keydown = wparam as u32 == 0x0100 || wparam as u32 == 0x0104; // WM_KEYDOWN or WM_SYSKEYDOWN
                let is_keyup = wparam as u32 == 0x0101 || wparam as u32 == 0x0105; // WM_KEYUP or WM_SYSKEYUP

                if is_keydown || is_keyup {
                    // Get foreground window title
                    let window_title = get_foreground_title();

                    state.push_event(RawEvent::Keyboard {
                        vk_code: kb.vkCode as u16,
                        scan_code: kb.scanCode as u16,
                        is_down: is_keydown,
                        timestamp_ms: state.elapsed_ms(),
                        window_title,
                    });
                }
            } else {
                // Stop the hook when recording stops
                if !KEYBOARD_HOOK.is_null() {
                    UnhookWindowsHookEx(KEYBOARD_HOOK);
                    KEYBOARD_HOOK = ptr::null_mut();
                }
                // Post quit message to exit the message loop
                winapi::um::winuser::PostThreadMessageW(
                    winapi::um::processthreadsapi::GetCurrentThreadId(),
                    0x0012, // WM_QUIT
                    0, 0,
                );
            }
        }
    }
    CallNextHookEx(ptr::null_mut(), code, wparam, lparam)
}

#[cfg(windows)]
fn get_foreground_title() -> String {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 256];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len > 0 {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        }
    }
}

/// Run the keyboard hook on the current thread (blocks until recording stops).
pub fn run_keyboard_hook(state: &Arc<RecorderState>) {
    #[cfg(windows)]
    unsafe {
        RECORDER_STATE = Some(Arc::as_ptr(state));
        KEYBOARD_HOOK = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), ptr::null_mut(), 0);

        if KEYBOARD_HOOK.is_null() {
            eprintln!("[Recorder] Failed to install keyboard hook");
            return;
        }

        // Message loop — required for low-level hooks
        let mut msg = std::mem::zeroed();
        while state.is_recording() {
            let ret = GetMessageW(&mut msg, ptr::null_mut(), 0, 0);
            if ret == 0 || ret == -1 {
                break;
            }
        }

        if !KEYBOARD_HOOK.is_null() {
            UnhookWindowsHookEx(KEYBOARD_HOOK);
            KEYBOARD_HOOK = ptr::null_mut();
        }
        RECORDER_STATE = None;
    }

    #[cfg(not(windows))]
    {
        let _ = state;
        eprintln!("[Recorder] Keyboard hook not supported on this platform");
    }
}
