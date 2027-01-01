//! Listens to keyboard and mouse while a recording runs.

use std::cell::RefCell;
use std::sync::mpsc;
use std::time::Instant;

use winapi::shared::minwindef::{HIWORD, LPARAM, LRESULT, WPARAM};
use winapi::shared::windef::POINT;
use winapi::um::processthreadsapi::GetCurrentProcessId;
use winapi::um::winuser::{
    CallNextHookEx, GetAncestor, GetWindowThreadProcessId, SetWindowsHookExW, UnhookWindowsHookEx, WindowFromPoint,
    GA_ROOT, HC_ACTION, KBDLLHOOKSTRUCT, MSLLHOOKSTRUCT, WHEEL_DELTA, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN, WM_KEYUP,
    WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEWHEEL, WM_RBUTTONDOWN, WM_RBUTTONUP,
    WM_SYSKEYDOWN, WM_SYSKEYUP,
};

use super::action_builder::RawEvent;
use crate::triggers::message_thread::MessageThread;

struct Listener {
    start: Instant,
    events: mpsc::Sender<RawEvent>,
}

thread_local! {
    static LISTENER: RefCell<Option<Listener>> = const { RefCell::new(None) };
}

/// Returns when the hooks are in place, so that nothing is missed. They are
/// gone once the thread is stopped.
pub fn listen(events: mpsc::Sender<RawEvent>) -> Result<MessageThread, String> {
    let (ready_tx, ready_rx) = mpsc::channel();
    let thread = MessageThread::spawn("recorder", move |messages| unsafe {
        LISTENER.with(|l| *l.borrow_mut() = Some(Listener { start: Instant::now(), events }));
        let keyboard = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), std::ptr::null_mut(), 0);
        let mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), std::ptr::null_mut(), 0);
        let ready = !keyboard.is_null() && !mouse.is_null();
        let _ = ready_tx.send(ready);
        if ready {
            while messages.next().is_some() {}
        }
        for hook in [keyboard, mouse] {
            if !hook.is_null() {
                UnhookWindowsHookEx(hook);
            }
        }
    }).map_err(|e| e.to_string())?;
    if ready_rx.recv() == Ok(true) {
        Ok(thread)
    } else {
        thread.stop();
        Err("Windows does not allow listening to keyboard and mouse".to_string())
    }
}

fn record(event: impl FnOnce(u64) -> RawEvent) {
    LISTENER.with(|l| {
        if let Some(listener) = l.borrow().as_ref() {
            let _ = listener.events.send(event(listener.start.elapsed().as_millis() as u64));
        }
    });
}

unsafe extern "system" fn keyboard_proc(code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    if code == HC_ACTION {
        let vk_code = (*(l_param as *const KBDLLHOOKSTRUCT)).vkCode as u16;
        match w_param as u32 {
            WM_KEYDOWN | WM_SYSKEYDOWN => record(|timestamp_ms| RawEvent::Keyboard { vk_code, is_down: true, timestamp_ms }),
            WM_KEYUP | WM_SYSKEYUP => record(|timestamp_ms| RawEvent::Keyboard { vk_code, is_down: false, timestamp_ms }),
            _ => {}
        }
    }
    CallNextHookEx(std::ptr::null_mut(), code, w_param, l_param)
}

unsafe extern "system" fn mouse_proc(code: i32, w_param: WPARAM, l_param: LPARAM) -> LRESULT {
    if code == HC_ACTION {
        let mouse = &*(l_param as *const MSLLHOOKSTRUCT);
        let button = match w_param as u32 {
            WM_LBUTTONDOWN => Some(("left", true)),
            WM_LBUTTONUP => Some(("left", false)),
            WM_RBUTTONDOWN => Some(("right", true)),
            WM_RBUTTONUP => Some(("right", false)),
            WM_MBUTTONDOWN => Some(("middle", true)),
            WM_MBUTTONUP => Some(("middle", false)),
            _ => None,
        };
        let POINT { x, y } = mouse.pt;
        // Stopping the recording must not become part of it
        if let Some((button, is_down)) = button.filter(|_| !is_own_window(mouse.pt)) {
            record(|timestamp_ms| RawEvent::MouseClick { x, y, button: button.to_string(), is_down, timestamp_ms });
        } else if w_param as u32 == WM_MOUSEWHEEL && !is_own_window(mouse.pt) {
            let delta = HIWORD(mouse.mouseData) as i16 as i32 / WHEEL_DELTA as i32;
            record(|timestamp_ms| RawEvent::MouseScroll { delta, timestamp_ms });
        }
    }
    CallNextHookEx(std::ptr::null_mut(), code, w_param, l_param)
}

/// The web view inside belongs to another process, its root window to us.
unsafe fn is_own_window(point: POINT) -> bool {
    let mut process = 0;
    GetWindowThreadProcessId(GetAncestor(WindowFromPoint(point), GA_ROOT), &mut process);
    process == GetCurrentProcessId()
}
