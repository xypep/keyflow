use crate::executor::actions::clipboard;
use serde_json::Value;
use std::collections::HashMap;

#[cfg(windows)]
use winapi::um::winuser::{GetForegroundWindow, GetWindowTextW};

/// Evaluate a condition against the current state
pub fn evaluate_condition(
    condition: &Value,
    vars: &HashMap<String, String>,
) -> Result<bool, String> {
    let cond_type = condition.get("type")
        .and_then(|v| v.as_str())
        .unwrap_or("true");
    let cond_value = condition.get("value")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let cond_value = &crate::executor::template::substitute(cond_value, vars);
    let cond_variable = condition.get("variable")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    match cond_type {
        "true" => Ok(true),

        "variable_equals" => {
            let var_val = vars.get(cond_variable).map(|s| s.as_str()).unwrap_or("");
            Ok(var_val == cond_value.as_str())
        }

        "variable_contains" => {
            let var_val = vars.get(cond_variable).map(|s| s.as_str()).unwrap_or("");
            Ok(var_val.contains(cond_value))
        }

        "variable_is_empty" => {
            let var_val = vars.get(cond_variable).map(|s| s.as_str()).unwrap_or("");
            Ok(var_val.is_empty() || var_val == "[]" || var_val == "null" || var_val == "0")
        }

        "variable_not_empty" => {
            let var_val = vars.get(cond_variable).map(|s| s.as_str()).unwrap_or("");
            Ok(!var_val.is_empty() && var_val != "[]" && var_val != "null" && var_val != "0")
        }

        "clipboard_contains" => {
            let clip = clipboard::get_clipboard_text().unwrap_or_default();
            Ok(clip.contains(cond_value))
        }

        "clipboard_equals" => {
            let clip = clipboard::get_clipboard_text().unwrap_or_default();
            Ok(clip == *cond_value)
        }

        "window_title_contains" => {
            let title = get_foreground_window_title();
            Ok(title.to_lowercase().contains(&cond_value.to_lowercase()))
        }

        "app_is_running" => {
            Ok(is_process_running(cond_value))
        }

        "file_exists" => {
            Ok(std::path::Path::new(cond_value).exists())
        }

        _ => Err(format!("Unknown condition type: {}", cond_type)),
    }
}

/// Get the title of the foreground window
fn get_foreground_window_title() -> String {
    #[cfg(windows)]
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    #[cfg(not(windows))]
    {
        String::new()
    }
}

/// Check if a process with the given name is running
fn is_process_running(name: &str) -> bool {
    #[cfg(windows)]
    {
        use crate::process::CommandRunner;
        use std::process::Command;
        let output = Command::new("tasklist")
            .args(&["/FI", &format!("IMAGENAME eq {}", name), "/NH"])
            .output_cancellable();

        match output {
            Ok(out) => {
                let text = String::from_utf8_lossy(&out.stdout);
                text.to_lowercase().contains(&name.to_lowercase())
            }
            Err(_) => false,
        }
    }

    #[cfg(not(windows))]
    {
        let _ = name;
        false
    }
}

/// Execute "for each" iteration source: split text into items
pub fn get_for_each_items(source: &str, value: &str) -> Result<Vec<String>, String> {
    match source {
        "lines" => Ok(value.lines().map(|s| s.to_string()).collect()),

        "list_items" => Ok(value.split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect()),

        "files_in_folder" => {
            let path = std::path::Path::new(value);
            if !path.is_dir() {
                return Err(format!("Not a directory: {}", value));
            }
            let mut files = Vec::new();
            match std::fs::read_dir(path) {
                Ok(entries) => {
                    for entry in entries {
                        if let Ok(entry) = entry {
                            files.push(entry.path().to_string_lossy().to_string());
                        }
                    }
                }
                Err(e) => return Err(format!("Failed to read directory: {}", e)),
            }
            Ok(files)
        }

        _ => Err(format!("Unknown for_each source: {}", source)),
    }
}
