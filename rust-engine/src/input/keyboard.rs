use super::held::{self, HeldInput};
use crate::cancel;
use std::thread;
use std::time::Duration;

#[cfg(windows)]
use winapi::um::winuser::{
    SendInput, INPUT, INPUT_KEYBOARD, KEYBDINPUT,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE,
    MapVirtualKeyW, MAPVK_VK_TO_VSC,
};

#[cfg(windows)]
use std::mem::size_of;

/// Send a single key press (down + up) with optional modifiers
pub fn send_keystroke(vk: u16, modifiers: &[Modifier]) -> Result<(), String> {
    let _input = super::exclusive();
    // Press modifiers down
    for m in modifiers {
        key_event(m.vk_code(), true)?;
    }

    // Press and release the key
    key_event(vk, true)?;
    thread::sleep(Duration::from_millis(10));
    key_event(vk, false)?;

    // Release modifiers (reverse order)
    for m in modifiers.iter().rev() {
        key_event(m.vk_code(), false)?;
    }

    Ok(())
}

/// Pause after each typed UTF-16 unit. Some programs look up the character only
/// when they handle the key and then get that of a later key: Notepad on
/// Windows 11 mixes up letters below 30 ms, measured on a slow machine.
const TYPING_PAUSE: Duration = Duration::from_millis(30);

/// Type a string character by character using unicode input events
pub fn type_text(text: &str) -> Result<(), String> {
    type_units(text, type_unicode_unit)
}

fn type_units(text: &str, mut send: impl FnMut(u16) -> Result<(), String>) -> Result<(), String> {
    for ch in text.chars() {
        {
            // Characters outside the basic plane, like most emoji, are two
            // units. Nothing may come between them, not even a cancellation.
            let _input = super::exclusive();
            for (i, unit) in ch.encode_utf16(&mut [0; 2]).iter().enumerate() {
                if i > 0 {
                    std::thread::sleep(TYPING_PAUSE);
                }
                send(*unit)?;
            }
        }
        cancel::sleep(TYPING_PAUSE)?;
    }
    Ok(())
}

/// Send one UTF-16 unit (down + up)
fn type_unicode_unit(unit: u16) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let mut inputs = [0, KEYEVENTF_KEYUP].map(|up| {
            let mut input: INPUT = std::mem::zeroed();
            input.type_ = INPUT_KEYBOARD;
            *input.u.ki_mut() = KEYBDINPUT {
                wVk: 0,
                wScan: unit,
                dwFlags: KEYEVENTF_UNICODE | up,
                time: 0,
                dwExtraInfo: 0,
            };
            input
        });

        let count = inputs.len() as u32;
        let sent = SendInput(count, inputs.as_mut_ptr(), size_of::<INPUT>() as i32);
        if sent != count {
            return Err(format!("SendInput sent only {} of {} events", sent, count));
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = unit;
        Err("Keyboard input not supported on this platform".to_string())
    }
}

/// Send a virtual key event (down or up)
pub(super) fn key_event(vk: u16, down: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let scan = MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) as u16;
        let mut flags = 0u32;
        if !down {
            flags |= KEYEVENTF_KEYUP;
        }
        // Extended keys (right ctrl, right alt, arrow keys, etc.)
        if is_extended_key(vk) {
            flags |= KEYEVENTF_EXTENDEDKEY;
        }

        let mut input: INPUT = std::mem::zeroed();
        input.type_ = INPUT_KEYBOARD;
        let ki = input.u.ki_mut();
        *ki = KEYBDINPUT {
            wVk: vk,
            wScan: scan,
            dwFlags: flags,
            time: 0,
            dwExtraInfo: 0,
        };

        let sent = SendInput(1, &mut input, size_of::<INPUT>() as i32);
        if sent != 1 {
            return Err(format!("SendInput failed for vk={}, down={}", vk, down));
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (vk, down);
        return Err("Keyboard input not supported on this platform".to_string());
    }

    held::note(HeldInput::Key(vk), down);
    Ok(())
}

fn is_extended_key(vk: u16) -> bool {
    matches!(vk, 0x21..=0x28 | 0x2D | 0x2E | 0x5B | 0x5C | 0xA3 | 0xA5)
    // Page Up/Down, End, Home, Arrows, Insert, Delete, Win keys, Right Ctrl, Right Alt
}

#[derive(Debug, Clone, Copy)]
pub enum Modifier {
    Ctrl,
    Alt,
    Shift,
    Win,
}

impl Modifier {
    pub fn vk_code(&self) -> u16 {
        match self {
            Modifier::Ctrl => 0x11,
            Modifier::Alt => 0x12,
            Modifier::Shift => 0x10,
            Modifier::Win => 0x5B,
        }
    }

    pub fn from_str(s: &str) -> Option<Self> {
        match s.to_lowercase().as_str() {
            "ctrl" | "control" => Some(Modifier::Ctrl),
            "alt" => Some(Modifier::Alt),
            "shift" => Some(Modifier::Shift),
            "win" | "super" | "meta" => Some(Modifier::Win),
            _ => None,
        }
    }
}

/// Parse a key name to a virtual key code
pub fn parse_vk(key: &str) -> Result<u16, String> {
    match key.to_uppercase().as_str() {
        // Letters
        "A" => Ok(0x41), "B" => Ok(0x42), "C" => Ok(0x43), "D" => Ok(0x44),
        "E" => Ok(0x45), "F" => Ok(0x46), "G" => Ok(0x47), "H" => Ok(0x48),
        "I" => Ok(0x49), "J" => Ok(0x4A), "K" => Ok(0x4B), "L" => Ok(0x4C),
        "M" => Ok(0x4D), "N" => Ok(0x4E), "O" => Ok(0x4F), "P" => Ok(0x50),
        "Q" => Ok(0x51), "R" => Ok(0x52), "S" => Ok(0x53), "T" => Ok(0x54),
        "U" => Ok(0x55), "V" => Ok(0x56), "W" => Ok(0x57), "X" => Ok(0x58),
        "Y" => Ok(0x59), "Z" => Ok(0x5A),
        // Numbers
        "0" => Ok(0x30), "1" => Ok(0x31), "2" => Ok(0x32), "3" => Ok(0x33),
        "4" => Ok(0x34), "5" => Ok(0x35), "6" => Ok(0x36), "7" => Ok(0x37),
        "8" => Ok(0x38), "9" => Ok(0x39),
        // Function keys
        "F1" => Ok(0x70), "F2" => Ok(0x71), "F3" => Ok(0x72), "F4" => Ok(0x73),
        "F5" => Ok(0x74), "F6" => Ok(0x75), "F7" => Ok(0x76), "F8" => Ok(0x77),
        "F9" => Ok(0x78), "F10" => Ok(0x79), "F11" => Ok(0x7A), "F12" => Ok(0x7B),
        // Special keys
        "ENTER" | "RETURN" => Ok(0x0D),
        "TAB" => Ok(0x09),
        "SPACE" => Ok(0x20),
        "BACKSPACE" | "BACK" => Ok(0x08),
        "DELETE" | "DEL" => Ok(0x2E),
        "ESCAPE" | "ESC" => Ok(0x1B),
        "INSERT" | "INS" => Ok(0x2D),
        "HOME" => Ok(0x24),
        "END" => Ok(0x23),
        "PAGEUP" | "PGUP" => Ok(0x21),
        "PAGEDOWN" | "PGDN" => Ok(0x22),
        "UP" => Ok(0x26),
        "DOWN" => Ok(0x28),
        "LEFT" => Ok(0x25),
        "RIGHT" => Ok(0x27),
        "PRINTSCREEN" | "PRTSC" => Ok(0x2C),
        "CAPSLOCK" => Ok(0x14),
        "NUMLOCK" => Ok(0x90),
        "SCROLLLOCK" => Ok(0x91),
        other => Err(format!("Unknown key: {}", other)),
    }
}

/// Send a hotkey combination (e.g., send_hotkey(&["win", "ctrl"], "d") for Win+Ctrl+D)
pub fn send_hotkey(modifier_names: &[&str], key: &str) -> Result<(), String> {
    let modifiers: Vec<Modifier> = modifier_names.iter()
        .filter_map(|m| Modifier::from_str(m))
        .collect();
    let vk = parse_vk(key)?;
    send_keystroke(vk, &modifiers)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cancel::CancelToken;

    #[test]
    fn every_utf16_unit_is_sent() {
        let mut sent = Vec::new();
        type_units("a€😀", |unit| { sent.push(unit); Ok(()) }).unwrap();
        assert_eq!(sent, [0x61, 0x20AC, 0xD83D, 0xDE00]);
    }

    #[test]
    fn cancelling_does_not_split_an_emoji() {
        let token = CancelToken::new();
        let _scope = cancel::enter(token.clone());
        let mut sent = Vec::new();
        let result = type_units("a😀b", |unit| {
            sent.push(unit);
            if sent.len() == 2 {
                token.cancel();
            }
            Ok(())
        });
        assert!(result.is_err());
        assert_eq!(sent, [0x61, 0xD83D, 0xDE00]);
    }
}
