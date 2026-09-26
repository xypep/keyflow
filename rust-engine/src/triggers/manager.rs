use std::io::Write;
use std::sync::mpsc;
use std::thread;
use serde::Deserialize;
use serde_json::Value;

use crate::ipc::{RpcEvent, serialize_event};
use super::hotkey::{HotkeyListener, HotkeyEvent};
use super::typed_string::{TypedStringListener, TypedStringBinding, TypedStringEvent};
use super::app_focus::{AppFocusListener, AppFocusBinding, AppFocusEvent};
use super::timer::{TimerListener, TimerBinding, TimerMode, TimerEvent};
use super::file_watch::{FileWatchListener, FileWatchBinding, FileWatchType, FileWatchEvent};
use super::window_watch::{WindowWatchListener, WindowWatchBinding, WindowWatchEvent};
use super::clipboard_watch::{ClipboardWatchListener, ClipboardWatchBinding, ClipboardWatchEvent};

/// Trigger registration request from the frontend
#[derive(Debug, Deserialize)]
pub struct TriggerRegistration {
    pub macro_id: String,
    pub trigger_id: String,
    #[serde(rename = "type")]
    pub trigger_type: String,
    pub config: Value,
}

/// Manages all trigger listeners and forwards events via IPC
pub struct TriggerManager {
    hotkey: HotkeyListener,
    typed_string: TypedStringListener,
    app_focus: AppFocusListener,
    timer: TimerListener,
    file_watch: FileWatchListener,
    window_watch: WindowWatchListener,
    clipboard_watch: ClipboardWatchListener,
    event_thread: Option<thread::JoinHandle<()>>,
}

impl TriggerManager {
    pub fn new() -> Self {
        Self {
            hotkey: HotkeyListener::new(),
            typed_string: TypedStringListener::new(),
            app_focus: AppFocusListener::new(),
            timer: TimerListener::new(),
            file_watch: FileWatchListener::new(),
            window_watch: WindowWatchListener::new(),
            clipboard_watch: ClipboardWatchListener::new(),
            event_thread: None,
        }
    }

    /// Start all trigger listeners. Events are serialized to stdout as IPC events.
    pub fn start(&mut self, stdout_writer: std::sync::Arc<std::sync::Mutex<Box<dyn Write + Send>>>) {
        // Create channels for each trigger type and merge into unified stream
        let (hotkey_tx, hotkey_rx) = mpsc::channel::<HotkeyEvent>();
        let (typed_tx, typed_rx) = mpsc::channel::<TypedStringEvent>();
        let (focus_tx, focus_rx) = mpsc::channel::<AppFocusEvent>();
        let (timer_tx, timer_rx) = mpsc::channel::<TimerEvent>();
        let (file_tx, file_rx) = mpsc::channel::<FileWatchEvent>();
        let (window_tx, window_rx) = mpsc::channel::<WindowWatchEvent>();
        let (clipboard_tx, clipboard_rx) = mpsc::channel::<ClipboardWatchEvent>();

        self.hotkey.start(hotkey_tx);
        self.typed_string.start(typed_tx);
        self.app_focus.start(focus_tx);
        self.timer.start(timer_tx);
        self.file_watch.start(file_tx);
        self.window_watch.start(window_tx);
        self.clipboard_watch.start(clipboard_tx);

        // Unified event forwarding thread
        let writer = stdout_writer;
        let handle = thread::spawn(move || {
            loop {
                // Check all channels (non-blocking)
                let mut got_event = false;

                while let Ok(e) = hotkey_rx.try_recv() {
                    emit_trigger_event(&writer, "hotkey", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = typed_rx.try_recv() {
                    emit_trigger_event(&writer, "typed_string", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = focus_rx.try_recv() {
                    emit_trigger_event(&writer, "app_focus", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = timer_rx.try_recv() {
                    emit_trigger_event(&writer, "timer", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = file_rx.try_recv() {
                    emit_trigger_event(&writer, "file_watch", &e.macro_id, &e.trigger_id, serde_json::json!({
                        "change_type": e.change_type,
                        "file_path": e.file_path,
                    }));
                    got_event = true;
                }
                while let Ok(e) = window_rx.try_recv() {
                    emit_trigger_event(&writer, "window_watch", &e.macro_id, &e.trigger_id, serde_json::json!({
                        "window_title": e.window_title,
                    }));
                    got_event = true;
                }
                while let Ok(e) = clipboard_rx.try_recv() {
                    emit_trigger_event(&writer, "clipboard_changed", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }

                if !got_event {
                    thread::sleep(std::time::Duration::from_millis(20));
                }
            }
        });

        self.event_thread = Some(handle);
        eprintln!("[Triggers] Manager started");
    }

    /// Register a trigger from a frontend request
    pub fn register_trigger(&mut self, reg: &TriggerRegistration) -> Result<(), String> {
        match reg.trigger_type.as_str() {
            "hotkey" => {
                let key = reg.config.get("key")
                    .and_then(|v| v.as_str())
                    .ok_or("Missing 'key' in hotkey config")?;
                let modifiers: Vec<String> = reg.config.get("modifiers")
                    .and_then(|v| v.as_array())
                    .map(|arr| arr.iter().filter_map(|v| v.as_str().map(String::from)).collect())
                    .unwrap_or_default();

                self.hotkey.register(&reg.macro_id, &reg.trigger_id, key, &modifiers)?;
                Ok(())
            }
            "typed_string" => {
                let trigger_string = reg.config.get("string")
                    .and_then(|v| v.as_str())
                    .ok_or("Missing 'string' in typed_string config")?;
                let case_sensitive = reg.config.get("caseSensitive")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                self.typed_string.add_binding(TypedStringBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    trigger_string: trigger_string.to_string(),
                    case_sensitive,
                });
                Ok(())
            }
            "app_focus" => {
                let app_name = reg.config.get("appName")
                    .and_then(|v| v.as_str())
                    .ok_or("Missing 'appName' in app_focus config")?;
                let on_focus = reg.config.get("onFocus")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);

                self.app_focus.add_binding(AppFocusBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    app_name: app_name.to_string(),
                    on_focus,
                });
                Ok(())
            }
            "timer" => {
                let timer_mode_str = reg.config.get("mode")
                    .and_then(|v| v.as_str())
                    .unwrap_or("interval");

                let mode = if timer_mode_str == "schedule" {
                    let time = reg.config.get("scheduleTime")
                        .and_then(|v| v.as_str())
                        .unwrap_or("09:00")
                        .to_string();
                    let days: Vec<u8> = reg.config.get("scheduleDays")
                        .and_then(|v| v.as_array())
                        .map(|arr| arr.iter().filter_map(|d| d.as_u64().map(|n| n as u8)).collect())
                        .unwrap_or_else(|| vec![1,2,3,4,5]);
                    TimerMode::Schedule { time, days }
                } else {
                    let interval_ms = reg.config.get("intervalMs")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(60000);
                    let repeat = reg.config.get("repeat")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(true);
                    TimerMode::Interval { interval_ms, repeat }
                };

                self.timer.add_binding(TimerBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    mode,
                });
                Ok(())
            }
            "file_watch" => {
                let path = reg.config.get("path")
                    .and_then(|v| v.as_str())
                    .ok_or("Missing 'path' in file_watch config")?;
                let watch_type_str = reg.config.get("watchType")
                    .and_then(|v| v.as_str())
                    .unwrap_or("any");

                self.file_watch.add_binding(FileWatchBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    path: path.to_string(),
                    watch_type: FileWatchType::from_str(watch_type_str),
                });
                Ok(())
            }
            "window_watch" => {
                let title_contains = reg.config.get("titleContains")
                    .and_then(|v| v.as_str())
                    .ok_or("Missing 'titleContains' in window_watch config")?;
                let on_appear = reg.config.get("onAppear")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);

                self.window_watch.add_binding(WindowWatchBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    title_contains: title_contains.to_string(),
                    on_appear,
                });
                Ok(())
            }
            "clipboard_changed" => {
                self.clipboard_watch.add_binding(ClipboardWatchBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                });
                Ok(())
            }
            // script and execute_macro are handled on the Electron side
            "script" | "execute_macro" => Ok(()),
            unknown => Err(format!("Unknown trigger type: {}", unknown)),
        }
    }

    /// Unregister all triggers for a macro
    pub fn unregister_macro(&mut self, macro_id: &str) {
        self.hotkey.unregister_for_macro(macro_id);
        self.typed_string.remove_bindings_for_macro(macro_id);
        self.app_focus.remove_bindings_for_macro(macro_id);
        self.timer.remove_bindings_for_macro(macro_id);
        self.file_watch.remove_bindings_for_macro(macro_id);
        self.window_watch.remove_bindings_for_macro(macro_id);
        self.clipboard_watch.remove_bindings_for_macro(macro_id);
        eprintln!("[Triggers] Unregistered all triggers for macro={}", macro_id);
    }

    pub fn stop(&mut self) {
        self.hotkey.stop();
        self.typed_string.stop();
        self.app_focus.stop();
        self.timer.stop();
        self.file_watch.stop();
        self.window_watch.stop();
        self.clipboard_watch.stop();
        eprintln!("[Triggers] Manager stopped");
    }
}

fn emit_trigger_event(
    writer: &std::sync::Arc<std::sync::Mutex<Box<dyn Write + Send>>>,
    trigger_type: &str,
    macro_id: &str,
    trigger_id: &str,
    extra: serde_json::Value,
) {
    let mut data = serde_json::json!({
        "trigger_type": trigger_type,
        "macro_id": macro_id,
        "trigger_id": trigger_id,
    });
    if let (Some(data_obj), Some(extra_obj)) = (data.as_object_mut(), extra.as_object()) {
        for (k, v) in extra_obj {
            data_obj.insert(k.clone(), v.clone());
        }
    }

    let event = RpcEvent {
        event: "trigger_fired".to_string(),
        data,
    };
    let json = serialize_event(&event);

    if let Ok(mut w) = writer.lock() {
        let _ = w.write_all(json.as_bytes());
        let _ = w.flush();
    }
}

impl Drop for TriggerManager {
    fn drop(&mut self) {
        self.stop();
    }
}
