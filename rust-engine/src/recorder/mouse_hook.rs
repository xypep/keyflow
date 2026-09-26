use super::RecorderState;
use super::action_builder::RawEvent;
use std::sync::Arc;

#[cfg(windows)]
use winapi::um::winuser::{
    SetWindowsHookExW, UnhookWindowsHookEx, CallNextHookEx, GetMessageW,
    WH_MOUSE_LL, MSLLHOOKSTRUCT, HC_ACTION,
    GetForegroundWindow, GetWindowTextW,
};
#[cfg(windows)]
use winapi::shared::windef::HHOOK;
#[cfg(windows)]
use winapi::shared::minwindef::{WPARAM, LPARAM, LRESULT, HIWORD};
#[cfg(windows)]
use std::ptr;

// WM_* mouse message constants
#[cfg(windows)]
const WM_LBUTTONDOWN: u32 = 0x0201;
#[cfg(windows)]
const WM_LBUTTONUP: u32 = 0x0202;
#[cfg(windows)]
const WM_RBUTTONDOWN: u32 = 0x0204;
#[cfg(windows)]
const WM_RBUTTONUP: u32 = 0x0205;
#[cfg(windows)]
const WM_MBUTTONDOWN: u32 = 0x0207;
#[cfg(windows)]
const WM_MBUTTONUP: u32 = 0x0208;
#[cfg(windows)]
const WM_MOUSEWHEEL: u32 = 0x020A;

#[cfg(windows)]
static mut MOUSE_HOOK: HHOOK = ptr::null_mut();
#[cfg(windows)]
static mut MOUSE_RECORDER_STATE: Option<*const RecorderState> = None;

#[cfg(windows)]
unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        if let Some(state_ptr) = MOUSE_RECORDER_STATE {
            let state = &*state_ptr;
            if state.is_recording() {
                let ms = &*(lparam as *const MSLLHOOKSTRUCT);
                let msg = wparam as u32;

                // Get foreground window title
                let window_title = get_foreground_title();
                let timestamp_ms = state.elapsed_ms();

                match msg {
                    WM_LBUTTONDOWN => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "left".to_string(),
                            is_down: true,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_LBUTTONUP => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "left".to_string(),
                            is_down: false,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_RBUTTONDOWN => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "right".to_string(),
                            is_down: true,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_RBUTTONUP => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "right".to_string(),
                            is_down: false,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_MBUTTONDOWN => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "middle".to_string(),
                            is_down: true,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_MBUTTONUP => {
                        state.push_event(RawEvent::MouseClick {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            button: "middle".to_string(),
                            is_down: false,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    WM_MOUSEWHEEL => {
                        let delta = (ms.mouseData >> 16) as i16;
                        state.push_event(RawEvent::MouseScroll {
                            x: ms.pt.x,
                            y: ms.pt.y,
                            delta: delta as i32 / 120,
                            timestamp_ms,
                            window_title,
                        });
                    }
                    _ => {}
                }
            } else {
                if !MOUSE_HOOK.is_null() {
                    UnhookWindowsHookEx(MOUSE_HOOK);
                    MOUSE_HOOK = ptr::null_mut();
                }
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

/// Run the mouse hook on the current thread (blocks until recording stops).
pub fn run_mouse_hook(state: &Arc<RecorderState>) {
    #[cfg(windows)]
    unsafe {
        MOUSE_RECORDER_STATE = Some(Arc::as_ptr(state));
        MOUSE_HOOK = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), ptr::null_mut(), 0);

        if MOUSE_HOOK.is_null() {
            eprintln!("[Recorder] Failed to install mouse hook");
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

        if !MOUSE_HOOK.is_null() {
            UnhookWindowsHookEx(MOUSE_HOOK);
            MOUSE_HOOK = ptr::null_mut();
        }
        MOUSE_RECORDER_STATE = None;
    }

    #[cfg(not(windows))]
    {
        let _ = state;
        eprintln!("[Recorder] Mouse hook not supported on this platform");
    }
}
