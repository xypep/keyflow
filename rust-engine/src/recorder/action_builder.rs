use serde::{Serialize, Deserialize};

/// Raw input events captured by hooks
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum RawEvent {
    Keyboard {
        vk_code: u16,
        scan_code: u16,
        is_down: bool,
        timestamp_ms: u64,
        window_title: String,
    },
    MouseClick {
        x: i32,
        y: i32,
        button: String,
        is_down: bool,
        timestamp_ms: u64,
        window_title: String,
    },
    MouseScroll {
        x: i32,
        y: i32,
        delta: i32,
        timestamp_ms: u64,
        window_title: String,
    },
}

impl RawEvent {
    fn timestamp_ms(&self) -> u64 {
        match self {
            RawEvent::Keyboard { timestamp_ms, .. } => *timestamp_ms,
            RawEvent::MouseClick { timestamp_ms, .. } => *timestamp_ms,
            RawEvent::MouseScroll { timestamp_ms, .. } => *timestamp_ms,
        }
    }
}

/// A macro action generated from recorded events
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordedAction {
    #[serde(rename = "type")]
    pub action_type: String,
    pub params: serde_json::Value,
}

/// VK code to key name mapping
fn vk_to_name(vk: u16) -> Option<String> {
    let name = match vk {
        0x08 => "Backspace",
        0x09 => "Tab",
        0x0D => "Enter",
        0x1B => "Escape",
        0x20 => "Space",
        0x21 => "PageUp",
        0x22 => "PageDown",
        0x23 => "End",
        0x24 => "Home",
        0x25 => "Left",
        0x26 => "Up",
        0x27 => "Right",
        0x28 => "Down",
        0x2C => "PrintScreen",
        0x2D => "Insert",
        0x2E => "Delete",
        0x30..=0x39 => return Some(((vk - 0x30) as u8 + b'0').to_string()),
        0x41..=0x5A => return Some(((vk - 0x41) as u8 + b'A').to_string()),
        0x70..=0x7B => return Some(format!("F{}", vk - 0x70 + 1)),
        0x90 => "NumLock",
        0x91 => "ScrollLock",
        _ => return None,
    };
    Some(name.to_string())
}

/// Check if VK code represents Ctrl
fn is_ctrl(vk: u16) -> bool {
    matches!(vk, 0x11 | 0xA2 | 0xA3)
}

/// Check if VK code represents Alt
fn is_alt(vk: u16) -> bool {
    matches!(vk, 0x12 | 0xA4 | 0xA5)
}

/// Check if VK code represents Shift
fn is_shift(vk: u16) -> bool {
    matches!(vk, 0x10 | 0xA0 | 0xA1)
}

/// Convert raw events into macro actions with smart merging.
pub fn build_actions(events: Vec<RawEvent>) -> Vec<RecordedAction> {
    let mut actions: Vec<RecordedAction> = Vec::new();
    let mut i = 0;
    let mut last_timestamp: u64 = 0;

    // Track currently held modifiers
    let mut ctrl_down = false;
    let mut alt_down = false;
    let mut shift_down = false;

    // Buffer for collecting rapid keystrokes into type_text
    let mut text_buffer = String::new();
    let mut text_start_ts: u64 = 0;

    let flush_text = |actions: &mut Vec<RecordedAction>, buf: &mut String| {
        if !buf.is_empty() {
            actions.push(RecordedAction {
                action_type: "type_text".to_string(),
                params: serde_json::json!({ "text": buf.clone() }),
            });
            buf.clear();
        }
    };

    while i < events.len() {
        let event = &events[i];
        let ts = event.timestamp_ms();

        // Insert pause if gap > 200ms
        if last_timestamp > 0 && ts > last_timestamp + 200 {
            flush_text(&mut actions, &mut text_buffer);
            let pause_ms = ts - last_timestamp;
            // Only insert pauses > 200ms and round to nearest 100ms
            if pause_ms >= 200 {
                let rounded = ((pause_ms + 50) / 100) * 100;
                actions.push(RecordedAction {
                    action_type: "pause".to_string(),
                    params: serde_json::json!({ "duration": rounded }),
                });
            }
        }

        match event {
            RawEvent::Keyboard { vk_code, is_down, .. } => {
                let vk = *vk_code;

                // Track modifier state
                if is_ctrl(vk) { ctrl_down = *is_down; i += 1; last_timestamp = ts; continue; }
                if is_alt(vk) { alt_down = *is_down; i += 1; last_timestamp = ts; continue; }
                if is_shift(vk) { shift_down = *is_down; i += 1; last_timestamp = ts; continue; }

                // Skip key-up events for non-modifiers
                if !is_down {
                    i += 1;
                    last_timestamp = ts;
                    continue;
                }

                // Detect clipboard shortcuts (Ctrl+C, Ctrl+V, Ctrl+X)
                if ctrl_down && !alt_down {
                    flush_text(&mut actions, &mut text_buffer);
                    match vk {
                        0x43 => { // C
                            actions.push(RecordedAction {
                                action_type: "copy".to_string(),
                                params: serde_json::json!({}),
                            });
                            i += 1; last_timestamp = ts; continue;
                        }
                        0x56 => { // V
                            actions.push(RecordedAction {
                                action_type: "paste".to_string(),
                                params: serde_json::json!({}),
                            });
                            i += 1; last_timestamp = ts; continue;
                        }
                        0x58 => { // X
                            actions.push(RecordedAction {
                                action_type: "cut".to_string(),
                                params: serde_json::json!({}),
                            });
                            i += 1; last_timestamp = ts; continue;
                        }
                        _ => {}
                    }
                }

                // If any modifiers are held, emit as keystroke
                if ctrl_down || alt_down {
                    flush_text(&mut actions, &mut text_buffer);
                    if let Some(key_name) = vk_to_name(vk) {
                        let mut mods: Vec<String> = Vec::new();
                        if ctrl_down { mods.push("ctrl".to_string()); }
                        if alt_down { mods.push("alt".to_string()); }
                        if shift_down { mods.push("shift".to_string()); }

                        actions.push(RecordedAction {
                            action_type: "type_keystroke".to_string(),
                            params: serde_json::json!({
                                "key": key_name,
                                "modifiers": mods,
                            }),
                        });
                    }
                    i += 1; last_timestamp = ts; continue;
                }

                // Check if this is a printable character (no modifiers except shift)
                let is_printable = (0x30..=0x39).contains(&vk)  // 0-9
                    || (0x41..=0x5A).contains(&vk)  // A-Z
                    || vk == 0x20  // Space
                    || (0xBA..=0xC0).contains(&vk)  // OEM keys ;=/\`
                    || (0xDB..=0xDF).contains(&vk); // OEM keys []\'

                if is_printable && !ctrl_down && !alt_down {
                    // Convert VK to character
                    let ch = vk_to_char(vk, shift_down);
                    if let Some(c) = ch {
                        text_buffer.push(c);
                        if text_buffer.len() == 1 {
                            text_start_ts = ts;
                        }
                    }
                } else {
                    // Non-printable key — flush text buffer, emit as keystroke
                    flush_text(&mut actions, &mut text_buffer);
                    if let Some(key_name) = vk_to_name(vk) {
                        let mut mods: Vec<String> = Vec::new();
                        if shift_down { mods.push("shift".to_string()); }

                        actions.push(RecordedAction {
                            action_type: "type_keystroke".to_string(),
                            params: serde_json::json!({
                                "key": key_name,
                                "modifiers": mods,
                            }),
                        });
                    }
                }
            }

            RawEvent::MouseClick { x, y, button, is_down, .. } => {
                flush_text(&mut actions, &mut text_buffer);

                // We only care about mouse-down events; detect double clicks
                if *is_down {
                    // Check if next event is a click at same position within 500ms (double click)
                    let mut is_double = false;
                    if i + 2 < events.len() {
                        // Pattern: down, up, down (at same pos within 500ms) = double click
                        if let (
                            RawEvent::MouseClick { is_down: false, .. },
                            RawEvent::MouseClick { x: x2, y: y2, button: b2, is_down: true, timestamp_ms: ts2, .. }
                        ) = (&events[i + 1], &events[i + 2]) {
                            if b2 == button && (*x2 - x).abs() < 5 && (*y2 - y).abs() < 5 && (*ts2 - ts) < 500 {
                                is_double = true;
                            }
                        }
                    }

                    actions.push(RecordedAction {
                        action_type: "move_click_mouse".to_string(),
                        params: serde_json::json!({
                            "x": x,
                            "y": y,
                            "button": button,
                            "clickType": if is_double { "double" } else { "single" },
                            "relative": false,
                        }),
                    });

                    if is_double {
                        // Skip the up+down+up of the double click
                        i += 3; // skip current down, up, second down
                        // Skip the second up if it exists
                        if i < events.len() {
                            if let RawEvent::MouseClick { is_down: false, .. } = &events[i] {
                                i += 1;
                            }
                        }
                        last_timestamp = ts;
                        continue;
                    }
                }
                // Skip mouse-up events (we handle them with the down event)
            }

            RawEvent::MouseScroll { delta, .. } => {
                flush_text(&mut actions, &mut text_buffer);
                actions.push(RecordedAction {
                    action_type: "scroll_wheel".to_string(),
                    params: serde_json::json!({ "amount": delta }),
                });
            }
        }

        last_timestamp = ts;
        i += 1;
    }

    // Flush remaining text
    flush_text(&mut actions, &mut text_buffer);

    actions
}

/// Convert VK code + shift state to a character
fn vk_to_char(vk: u16, shift: bool) -> Option<char> {
    match vk {
        0x30..=0x39 => {
            if shift {
                // Shift + number = symbols on US keyboard
                let symbols = [')', '!', '@', '#', '$', '%', '^', '&', '*', '('];
                Some(symbols[(vk - 0x30) as usize])
            } else {
                Some(((vk - 0x30) as u8 + b'0') as char)
            }
        }
        0x41..=0x5A => {
            let ch = ((vk - 0x41) as u8 + b'a') as char;
            if shift { Some(ch.to_ascii_uppercase()) } else { Some(ch) }
        }
        0x20 => Some(' '),
        0xBA => Some(if shift { ':' } else { ';' }),
        0xBB => Some(if shift { '+' } else { '=' }),
        0xBC => Some(if shift { '<' } else { ',' }),
        0xBD => Some(if shift { '_' } else { '-' }),
        0xBE => Some(if shift { '>' } else { '.' }),
        0xBF => Some(if shift { '?' } else { '/' }),
        0xC0 => Some(if shift { '~' } else { '`' }),
        0xDB => Some(if shift { '{' } else { '[' }),
        0xDC => Some(if shift { '|' } else { '\\' }),
        0xDD => Some(if shift { '}' } else { ']' }),
        0xDE => Some(if shift { '"' } else { '\'' }),
        _ => None,
    }
}
