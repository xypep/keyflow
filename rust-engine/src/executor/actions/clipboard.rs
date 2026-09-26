use crate::input::keyboard::{self, Modifier};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

#[cfg(windows)]
use winapi::um::winuser::{
    OpenClipboard, CloseClipboard, EmptyClipboard, SetClipboardData, GetClipboardData,
    CF_UNICODETEXT,
};
#[cfg(windows)]
use winapi::um::winbase::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
#[cfg(windows)]
use std::ptr;

fn named_clipboards() -> &'static Mutex<HashMap<String, String>> {
    static INSTANCE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    INSTANCE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Simulate Ctrl+C
pub fn copy() -> Result<(), String> {
    keyboard::send_keystroke(0x43, &[Modifier::Ctrl]) // C
}

/// Simulate Ctrl+X
pub fn cut() -> Result<(), String> {
    keyboard::send_keystroke(0x58, &[Modifier::Ctrl]) // X
}

/// Simulate Ctrl+V
pub fn paste() -> Result<(), String> {
    keyboard::send_keystroke(0x56, &[Modifier::Ctrl]) // V
}

/// Set the system clipboard to the specified text using Win32 API
pub fn set_clipboard_text(text: &str) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let byte_size = wide.len() * 2;

        let hmem = GlobalAlloc(GMEM_MOVEABLE, byte_size);
        if hmem.is_null() {
            return Err("GlobalAlloc failed".to_string());
        }

        let ptr = GlobalLock(hmem);
        if ptr.is_null() {
            return Err("GlobalLock failed".to_string());
        }
        ptr::copy_nonoverlapping(wide.as_ptr() as *const u8, ptr as *mut u8, byte_size);
        GlobalUnlock(hmem);

        if OpenClipboard(ptr::null_mut()) == 0 {
            return Err("OpenClipboard failed".to_string());
        }
        EmptyClipboard();
        if SetClipboardData(CF_UNICODETEXT, hmem).is_null() {
            CloseClipboard();
            return Err("SetClipboardData failed".to_string());
        }
        CloseClipboard();
    }

    #[cfg(not(windows))]
    {
        let _ = text;
        return Err("Clipboard not supported on this platform".to_string());
    }

    Ok(())
}

/// Read the current system clipboard text
pub fn get_clipboard_text() -> Result<String, String> {
    #[cfg(windows)]
    unsafe {
        if OpenClipboard(ptr::null_mut()) == 0 {
            return Err("OpenClipboard failed".to_string());
        }

        let handle = GetClipboardData(CF_UNICODETEXT);
        if handle.is_null() {
            CloseClipboard();
            return Err("No text on clipboard".to_string());
        }

        let ptr = GlobalLock(handle) as *const u16;
        if ptr.is_null() {
            CloseClipboard();
            return Err("GlobalLock failed".to_string());
        }

        // Find null terminator
        let mut len = 0;
        while *ptr.add(len) != 0 {
            len += 1;
        }

        let slice = std::slice::from_raw_parts(ptr, len);
        let text = String::from_utf16_lossy(slice);

        GlobalUnlock(handle);
        CloseClipboard();

        Ok(text)
    }

    #[cfg(not(windows))]
    {
        Err("Clipboard not supported on this platform".to_string())
    }
}

/// Apply a filter/transform to the clipboard contents
pub fn filter_clipboard(filter: &str) -> Result<(), String> {
    let text = get_clipboard_text()?;

    let result = match filter {
        "uppercase" => text.to_uppercase(),
        "lowercase" => text.to_lowercase(),
        "trim" => text.trim().to_string(),
        "sort_lines" => {
            let mut lines: Vec<&str> = text.lines().collect();
            lines.sort();
            lines.join("\n")
        }
        "reverse_lines" => {
            let lines: Vec<&str> = text.lines().collect();
            lines.into_iter().rev().collect::<Vec<_>>().join("\n")
        }
        "remove_duplicate_lines" => {
            let mut seen = std::collections::HashSet::new();
            text.lines()
                .filter(|line| seen.insert(*line))
                .collect::<Vec<_>>()
                .join("\n")
        }
        "url_encode" => {
            // Simple percent-encoding for common chars
            text.chars().map(|c| match c {
                ' ' => "%20".to_string(),
                '&' => "%26".to_string(),
                '=' => "%3D".to_string(),
                '?' => "%3F".to_string(),
                '#' => "%23".to_string(),
                _ if c.is_ascii_alphanumeric() || "-_.~".contains(c) => c.to_string(),
                _ => format!("%{:02X}", c as u32),
            }).collect()
        }
        "url_decode" => {
            // Simple percent-decoding
            let mut result = String::new();
            let mut chars = text.chars();
            while let Some(c) = chars.next() {
                if c == '%' {
                    let hex: String = chars.by_ref().take(2).collect();
                    if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                        result.push(byte as char);
                    } else {
                        result.push('%');
                        result.push_str(&hex);
                    }
                } else if c == '+' {
                    result.push(' ');
                } else {
                    result.push(c);
                }
            }
            result
        }
        _ => return Err(format!("Unknown clipboard filter: {}", filter)),
    };

    set_clipboard_text(&result)
}

/// Save current clipboard to a named slot
pub fn named_clipboard_save(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("Named clipboard name cannot be empty".to_string());
    }
    let text = get_clipboard_text()?;
    let mut store = named_clipboards().lock().map_err(|e| e.to_string())?;
    store.insert(name.to_string(), text);
    eprintln!("[Clipboard] Saved to named clipboard '{}'", name);
    Ok(())
}

/// Restore clipboard from a named slot
pub fn named_clipboard_restore(name: &str) -> Result<(), String> {
    if name.is_empty() {
        return Err("Named clipboard name cannot be empty".to_string());
    }
    let store = named_clipboards().lock().map_err(|e| e.to_string())?;
    match store.get(name) {
        Some(text) => {
            let text = text.clone();
            drop(store); // Release lock before calling set_clipboard_text
            set_clipboard_text(&text)
        }
        None => Err(format!("Named clipboard '{}' not found", name)),
    }
}

/// Search and replace text on the clipboard
pub fn search_replace_clipboard(search: &str, replace: &str, is_regex: bool) -> Result<(), String> {
    eprintln!("[Clipboard] Search/Replace: '{}' -> '{}' (regex={})", search, replace, is_regex);
    let text = get_clipboard_text()?;

    let result = if is_regex {
        // Basic regex replacement using a simple approach
        // In production you'd use the regex crate; here we fall back to literal
        eprintln!("[Clipboard] Regex not fully supported, using literal replacement");
        text.replace(search, replace)
    } else {
        text.replace(search, replace)
    };

    set_clipboard_text(&result)
}

/// Strip formatting from the clipboard by re-setting its content as plain text
pub fn remove_clipboard_flavors() -> Result<(), String> {
    eprintln!("[Clipboard] Removing clipboard formatting (keeping plain text)");
    let text = get_clipboard_text()?;
    set_clipboard_text(&text)
}

/// Return the current clipboard content as a string for display by the caller
pub fn display_clipboard() -> Result<String, String> {
    eprintln!("[Clipboard] Display clipboard");
    get_clipboard_text()
}
