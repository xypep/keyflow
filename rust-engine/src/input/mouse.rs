use super::held::{self, HeldInput};
use std::thread;
use std::time::Duration;

#[cfg(windows)]
use winapi::um::winuser::{
    SendInput, GetSystemMetrics, INPUT, INPUT_MOUSE, MOUSEINPUT,
    MOUSEEVENTF_MOVE, MOUSEEVENTF_ABSOLUTE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
    MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP,
    MOUSEEVENTF_WHEEL, SM_CXSCREEN, SM_CYSCREEN,
};

#[cfg(windows)]
use std::mem::size_of;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
}

impl MouseButton {
    pub fn from_str(s: &str) -> Result<Self, String> {
        match s.to_lowercase().as_str() {
            "left" => Ok(MouseButton::Left),
            "right" => Ok(MouseButton::Right),
            "middle" => Ok(MouseButton::Middle),
            _ => Err(format!("Unknown mouse button: {}", s)),
        }
    }

    #[cfg(windows)]
    fn down_flag(&self) -> u32 {
        match self {
            MouseButton::Left => MOUSEEVENTF_LEFTDOWN,
            MouseButton::Right => MOUSEEVENTF_RIGHTDOWN,
            MouseButton::Middle => MOUSEEVENTF_MIDDLEDOWN,
        }
    }

    #[cfg(windows)]
    fn up_flag(&self) -> u32 {
        match self {
            MouseButton::Left => MOUSEEVENTF_LEFTUP,
            MouseButton::Right => MOUSEEVENTF_RIGHTUP,
            MouseButton::Middle => MOUSEEVENTF_MIDDLEUP,
        }
    }
}

/// Move the mouse cursor to absolute screen coordinates
pub fn move_to(x: i32, y: i32) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let screen_w = GetSystemMetrics(SM_CXSCREEN) as i32;
        let screen_h = GetSystemMetrics(SM_CYSCREEN) as i32;

        // Convert pixel coordinates to normalized absolute coordinates (0..65535)
        let abs_x = ((x as f64) * 65535.0 / (screen_w as f64)) as i32;
        let abs_y = ((y as f64) * 65535.0 / (screen_h as f64)) as i32;

        let mut input: INPUT = std::mem::zeroed();
        input.type_ = INPUT_MOUSE;
        let mi = input.u.mi_mut();
        *mi = MOUSEINPUT {
            dx: abs_x,
            dy: abs_y,
            mouseData: 0,
            dwFlags: MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE,
            time: 0,
            dwExtraInfo: 0,
        };

        let sent = SendInput(1, &mut input, size_of::<INPUT>() as i32);
        if sent != 1 {
            return Err("SendInput failed for mouse move".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (x, y);
        return Err("Mouse input not supported on this platform".to_string());
    }

    Ok(())
}

/// Click a mouse button at the current position
pub fn click(button: MouseButton) -> Result<(), String> {
    button_event(button, true)?;
    thread::sleep(Duration::from_millis(10));
    button_event(button, false)?;
    Ok(())
}

/// Double-click a mouse button at the current position
pub fn double_click(button: MouseButton) -> Result<(), String> {
    click(button)?;
    thread::sleep(Duration::from_millis(50));
    click(button)?;
    Ok(())
}

/// Press or release a mouse button
pub fn button_event(button: MouseButton, down: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let flags = if down { button.down_flag() } else { button.up_flag() };

        let mut input: INPUT = std::mem::zeroed();
        input.type_ = INPUT_MOUSE;
        let mi = input.u.mi_mut();
        *mi = MOUSEINPUT {
            dx: 0,
            dy: 0,
            mouseData: 0,
            dwFlags: flags,
            time: 0,
            dwExtraInfo: 0,
        };

        let sent = SendInput(1, &mut input, size_of::<INPUT>() as i32);
        if sent != 1 {
            return Err("SendInput failed for mouse button".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (button, down);
        return Err("Mouse input not supported on this platform".to_string());
    }

    held::note(HeldInput::Button(button), down);
    Ok(())
}

/// Scroll the mouse wheel
pub fn scroll(amount: i32) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let mut input: INPUT = std::mem::zeroed();
        input.type_ = INPUT_MOUSE;
        let mi = input.u.mi_mut();
        *mi = MOUSEINPUT {
            dx: 0,
            dy: 0,
            mouseData: (amount * 120) as u32, // WHEEL_DELTA = 120
            dwFlags: MOUSEEVENTF_WHEEL,
            time: 0,
            dwExtraInfo: 0,
        };

        let sent = SendInput(1, &mut input, size_of::<INPUT>() as i32);
        if sent != 1 {
            return Err("SendInput failed for scroll".to_string());
        }
    }

    #[cfg(not(windows))]
    {
        let _ = amount;
        return Err("Mouse input not supported on this platform".to_string());
    }

    Ok(())
}

/// Move to position and click (convenience for image match)
pub fn click_at(x: i32, y: i32, button_str: &str) -> Result<(), String> {
    let button = MouseButton::from_str(button_str)?;
    let _input = super::exclusive();
    move_to(x, y)?;
    thread::sleep(Duration::from_millis(20));
    click(button)
}

/// Move to position and click
pub fn move_and_click(x: i32, y: i32, button: MouseButton, double: bool) -> Result<(), String> {
    let _input = super::exclusive();
    move_to(x, y)?;
    thread::sleep(Duration::from_millis(20));
    if double {
        double_click(button)
    } else {
        click(button)
    }
}
