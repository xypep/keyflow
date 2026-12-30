#[cfg(windows)]
use std::process::Command;

#[cfg(windows)]
use winapi::um::winuser::{
    FindWindowW, SetWindowPos, ShowWindow, MoveWindow, PostMessageW, GetSystemMetrics,
    EnumWindows, GetWindowTextW, IsWindow,
    SW_MINIMIZE, SW_MAXIMIZE, SW_RESTORE,
    SWP_NOZORDER, SWP_NOACTIVATE,
    SM_CXSCREEN, SM_CYSCREEN,
    WM_CLOSE, HWND_TOP,
};
#[cfg(windows)]
use winapi::shared::windef::HWND;
#[cfg(windows)]
use winapi::shared::minwindef::{BOOL, LPARAM, TRUE, FALSE};

#[cfg(windows)]
use winapi::um::winuser::GetWindowRect;
#[cfg(windows)]
use winapi::shared::windef::RECT;

/// Find a window by exact or partial title match.
/// Tries exact match with FindWindowW first, then falls back to EnumWindows for partial matching.
#[cfg(windows)]
unsafe fn find_window_by_title(title: &str) -> Result<HWND, String> {
    // Try exact match first
    let wide_title: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
    let hwnd = FindWindowW(std::ptr::null(), wide_title.as_ptr());
    if !hwnd.is_null() {
        return Ok(hwnd);
    }

    // Fall back to partial title matching via EnumWindows
    struct SearchData {
        needle: String,
        result: HWND,
    }

    unsafe extern "system" fn enum_callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let data = &mut *(lparam as *mut SearchData);
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len > 0 {
            let window_title = String::from_utf16_lossy(&buf[..len as usize]);
            if window_title.to_lowercase().contains(&data.needle.to_lowercase()) {
                data.result = hwnd;
                return FALSE; // Stop enumeration
            }
        }
        TRUE // Continue enumeration
    }

    let mut data = SearchData {
        needle: title.to_string(),
        result: std::ptr::null_mut(),
    };

    EnumWindows(Some(enum_callback), &mut data as *mut SearchData as LPARAM);

    if data.result.is_null() {
        Err(format!("Window '{}' not found", title))
    } else {
        Ok(data.result)
    }
}

/// Move, resize, minimize, maximize, restore, close, center, or fullscreen a window.
///
/// Operations:
/// - "move": Move window to (x, y), keeping current size
/// - "resize": Resize window to (width, height), keeping current position
/// - "minimize": Minimize the window
/// - "maximize": Maximize the window
/// - "restore": Restore the window from minimized/maximized state
/// - "close": Close the window
/// - "center": Center the window on screen
/// - "fullscreen": Make the window fill the entire screen
pub fn manipulate_window(title: &str, operation: &str, x: i32, y: i32, width: i32, height: i32) -> Result<(), String> {
    eprintln!("[WindowMgmt] manipulate_window title='{}' op='{}' x={} y={} w={} h={}", title, operation, x, y, width, height);

    #[cfg(windows)]
    unsafe {
        let hwnd = find_window_by_title(title)?;

        match operation {
            "move" => {
                // Get current window rect to preserve size
                let mut rect: RECT = std::mem::zeroed();
                GetWindowRect(hwnd, &mut rect);
                let cur_w = rect.right - rect.left;
                let cur_h = rect.bottom - rect.top;
                if MoveWindow(hwnd, x, y, cur_w, cur_h, TRUE) == 0 {
                    return Err("MoveWindow failed".to_string());
                }
            }
            "resize" => {
                // Get current window rect to preserve position
                let mut rect: RECT = std::mem::zeroed();
                GetWindowRect(hwnd, &mut rect);
                if SetWindowPos(hwnd, HWND_TOP, rect.left, rect.top, width, height, SWP_NOZORDER | SWP_NOACTIVATE) == 0 {
                    return Err("SetWindowPos failed for resize".to_string());
                }
            }
            "minimize" => {
                ShowWindow(hwnd, SW_MINIMIZE);
            }
            "maximize" => {
                ShowWindow(hwnd, SW_MAXIMIZE);
            }
            "restore" => {
                ShowWindow(hwnd, SW_RESTORE);
            }
            "close" => {
                PostMessageW(hwnd, WM_CLOSE, 0, 0);
            }
            "center" => {
                let screen_w = GetSystemMetrics(SM_CXSCREEN);
                let screen_h = GetSystemMetrics(SM_CYSCREEN);
                let mut rect: RECT = std::mem::zeroed();
                GetWindowRect(hwnd, &mut rect);
                let win_w = rect.right - rect.left;
                let win_h = rect.bottom - rect.top;
                let new_x = (screen_w - win_w) / 2;
                let new_y = (screen_h - win_h) / 2;
                if MoveWindow(hwnd, new_x, new_y, win_w, win_h, TRUE) == 0 {
                    return Err("MoveWindow failed for center".to_string());
                }
            }
            "fullscreen" => {
                let screen_w = GetSystemMetrics(SM_CXSCREEN);
                let screen_h = GetSystemMetrics(SM_CYSCREEN);
                // Restore first in case it's minimized
                ShowWindow(hwnd, SW_RESTORE);
                if SetWindowPos(hwnd, HWND_TOP, 0, 0, screen_w, screen_h, SWP_NOZORDER) == 0 {
                    return Err("SetWindowPos failed for fullscreen".to_string());
                }
            }
            _ => return Err(format!("Unknown window operation: {}", operation)),
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (title, operation, x, y, width, height);
        return Err("Window management not supported on this platform".to_string());
    }

    Ok(())
}

/// Bring a window to the front (foreground) by title pattern
pub fn bring_window_to_front(title: &str) -> Result<(), String> {
    eprintln!("[WindowMgmt] Bringing to front: {}", title);

    #[cfg(windows)]
    unsafe {
        use winapi::um::winuser::{SetForegroundWindow, IsIconic};
        let hwnd = find_window_by_title(title)?;
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        if SetForegroundWindow(hwnd) == 0 {
            return Err("SetForegroundWindow failed".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = title;
        return Err("Window management not supported on this platform".to_string());
    }

    Ok(())
}

/// Move a window to specific screen coordinates
pub fn move_window(title: &str, x: i32, y: i32) -> Result<(), String> {
    eprintln!("[WindowMgmt] Moving '{}' to ({}, {})", title, x, y);

    #[cfg(windows)]
    unsafe {
        let hwnd = find_window_by_title(title)?;
        let mut rect: RECT = std::mem::zeroed();
        GetWindowRect(hwnd, &mut rect);
        let w = rect.right - rect.left;
        let h = rect.bottom - rect.top;
        if MoveWindow(hwnd, x, y, w, h, TRUE) == 0 {
            return Err("MoveWindow failed".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (title, x, y);
        return Err("Window management not supported on this platform".to_string());
    }

    Ok(())
}

/// Resize a window to specific dimensions
pub fn resize_window(title: &str, width: i32, height: i32) -> Result<(), String> {
    eprintln!("[WindowMgmt] Resizing '{}' to {}x{}", title, width, height);

    #[cfg(windows)]
    unsafe {
        let hwnd = find_window_by_title(title)?;
        let mut rect: RECT = std::mem::zeroed();
        GetWindowRect(hwnd, &mut rect);
        if SetWindowPos(hwnd, HWND_TOP, rect.left, rect.top, width, height, SWP_NOZORDER | SWP_NOACTIVATE) == 0 {
            return Err("SetWindowPos failed".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (title, width, height);
        return Err("Window management not supported on this platform".to_string());
    }

    Ok(())
}
