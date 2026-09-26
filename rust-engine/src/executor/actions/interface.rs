use crate::input::keyboard::{self, Modifier, parse_vk};
use crate::input::mouse::{self, MouseButton};
use crate::executor::actions::clipboard;
use std::thread;
use std::time::Duration;

/// Simulate a keyboard shortcut (e.g., Ctrl+Shift+A)
pub fn type_keystroke(key: &str, modifiers: &[String]) -> Result<(), String> {
    if key.is_empty() {
        return Err("Key cannot be empty".to_string());
    }

    let vk = parse_vk(key)?;
    let mods: Vec<Modifier> = modifiers.iter()
        .filter_map(|m| Modifier::from_str(m))
        .collect();

    keyboard::send_keystroke(vk, &mods)
}

/// Type text character by character
pub fn type_text(text: &str) -> Result<(), String> {
    if text.is_empty() {
        return Ok(());
    }
    keyboard::type_text(text)
}

/// Insert text by setting clipboard and pasting (faster for long text)
pub fn insert_text_by_pasting(text: &str) -> Result<(), String> {
    if text.is_empty() {
        return Ok(());
    }

    // Save current clipboard
    let old_clipboard = clipboard::get_clipboard_text().ok();

    // Set clipboard to our text and paste
    clipboard::set_clipboard_text(text)?;
    thread::sleep(Duration::from_millis(50));
    clipboard::paste()?;
    thread::sleep(Duration::from_millis(50));

    // Restore old clipboard if we had one
    if let Some(old) = old_clipboard {
        thread::sleep(Duration::from_millis(100));
        clipboard::set_clipboard_text(&old)?;
    }

    Ok(())
}

/// Move mouse to position and click
pub fn move_click_mouse(x: i32, y: i32, button: &str, click_type: &str) -> Result<(), String> {
    let btn = MouseButton::from_str(button)?;
    let double = click_type == "double";
    mouse::move_and_click(x, y, btn, double)
}

/// Press or release a mouse button
pub fn press_button(button: &str, action: &str) -> Result<(), String> {
    let btn = MouseButton::from_str(button)?;
    let down = match action {
        "down" => true,
        "up" => false,
        _ => return Err(format!("Unknown button action: {}", action)),
    };
    mouse::button_event(btn, down)
}

/// Scroll the mouse wheel
pub fn scroll_wheel(direction: &str, amount: i32) -> Result<(), String> {
    let scroll_amount = match direction {
        "up" => amount,
        "down" => -amount,
        _ => return Err(format!("Unknown scroll direction: {}", direction)),
    };
    mouse::scroll(scroll_amount)
}

/// Pause execution for a duration
pub fn pause(duration_ms: u64) -> Result<(), String> {
    eprintln!("[Action] Pausing for {}ms", duration_ms);
    thread::sleep(Duration::from_millis(duration_ms));
    Ok(())
}
