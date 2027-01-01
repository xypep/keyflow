use std::sync::mpsc;
use std::thread;
use serde::Deserialize;
use serde_json::Value;

use crate::events::Events;
use super::hotkey::{HotkeyListener, HotkeyEvent};
use super::typed_string::{TypedStringListener, TypedStringBinding, TypedStringEvent};
use super::app_focus::{AppFocusListener, AppFocusBinding, AppFocusEvent};
use super::timer::{TimerListener, TimerBinding, TimerMode, TimerEvent};
use super::file_watch::{FileWatchListener, FileWatchBinding, FileWatchType, FileWatchEvent};
use super::window_watch::{WindowWatchListener, WindowWatchBinding, WindowWatchEvent};
#[cfg(windows)]
use super::telegram::{TelegramBinding, TelegramEvent, TelegramListener};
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
    #[cfg(windows)]
    telegram: TelegramListener,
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
            #[cfg(windows)]
            telegram: TelegramListener::new(),
            event_thread: None,
        }
    }

    /// Start all trigger listeners. Each firing is sent as a `trigger_fired` event.
    pub fn start(&mut self, events: Events) {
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
        #[cfg(windows)]
        let telegram_rx = {
            let (tx, rx) = mpsc::channel::<TelegramEvent>();
            self.telegram.start(tx);
            rx
        };

        // Unified event forwarding thread
        let handle = thread::spawn(move || {
            loop {
                // Check all channels (non-blocking)
                let mut got_event = false;

                while let Ok(e) = hotkey_rx.try_recv() {
                    emit_trigger_event(&events, "hotkey", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = typed_rx.try_recv() {
                    emit_trigger_event(&events, "typed_string", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = focus_rx.try_recv() {
                    emit_trigger_event(&events, "app_focus", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = timer_rx.try_recv() {
                    emit_trigger_event(&events, "timer", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }
                while let Ok(e) = file_rx.try_recv() {
                    emit_trigger_event(&events, "file_watch", &e.macro_id, &e.trigger_id, serde_json::json!({
                        "change_type": e.change_type,
                        "file_path": e.file_path,
                    }));
                    got_event = true;
                }
                while let Ok(e) = window_rx.try_recv() {
                    emit_trigger_event(&events, "window_watch", &e.macro_id, &e.trigger_id, serde_json::json!({
                        "window_title": e.window_title,
                    }));
                    got_event = true;
                }
                while let Ok(e) = clipboard_rx.try_recv() {
                    emit_trigger_event(&events, "clipboard_changed", &e.macro_id, &e.trigger_id, serde_json::json!({}));
                    got_event = true;
                }

                #[cfg(windows)]
                while let Ok(e) = telegram_rx.try_recv() {
                    match e {
                        TelegramEvent::Fired { macro_id, trigger_id, message } => {
                            emit_trigger_event(&events, "telegram_message", &macro_id, &trigger_id, serde_json::json!({
                                "text": message.text,
                                "chat_id": message.chat.to_string(),
                                "sender": message.sender,
                            }));
                        }
                        TelegramEvent::Trouble { macro_id, trigger_id, error } => {
                            events.emit("trigger_trouble", serde_json::json!({ "macro_id": macro_id, "trigger_id": trigger_id, "error": error }));
                        }
                    }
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

    /// Register a trigger from a frontend request. A trigger that is already
    /// registered is replaced, whatever its type was.
    pub fn register_trigger(&mut self, reg: &TriggerRegistration) -> Result<(), String> {
        self.unregister(&reg.macro_id, Some(&reg.trigger_id));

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
                    .filter(|s| !s.trim().is_empty())
                    .ok_or("Missing 'string' in typed_string config")?;
                let case_sensitive = reg.config.get("caseSensitive")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);

                self.typed_string.bindings().add(TypedStringBinding {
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
                    .filter(|s| !s.trim().is_empty())
                    .ok_or("Missing 'appName' in app_focus config")?;
                let on_focus = reg.config.get("onFocus")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);

                self.app_focus.bindings().add(AppFocusBinding {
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

                self.timer.bindings().add(TimerBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    mode,
                });
                Ok(())
            }
            "file_watch" => {
                let path = reg.config.get("path")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .ok_or("Missing 'path' in file_watch config")?;
                let watch_type_str = reg.config.get("watchType")
                    .and_then(|v| v.as_str())
                    .unwrap_or("any");

                self.file_watch.bindings().add(FileWatchBinding {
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
                    .filter(|s| !s.trim().is_empty())
                    .ok_or("Missing 'titleContains' in window_watch config")?;
                let on_appear = reg.config.get("onAppear")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(true);

                self.window_watch.bindings().add(WindowWatchBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                    title_contains: title_contains.to_string(),
                    on_appear,
                });
                Ok(())
            }
            "clipboard_changed" => {
                self.clipboard_watch.bindings().add(ClipboardWatchBinding {
                    macro_id: reg.macro_id.clone(),
                    trigger_id: reg.trigger_id.clone(),
                });
                Ok(())
            }
            #[cfg(windows)]
            "telegram_message" => {
                self.telegram.bindings().add(TelegramBinding::new(&reg.macro_id, &reg.trigger_id, &reg.config)?);
                Ok(())
            }
            // script and execute_macro are not triggers of the engine
            "script" | "execute_macro" => Ok(()),
            unknown => Err(format!("Unknown trigger type: {}", unknown)),
        }
    }

    /// Unregister the triggers of a macro, or only one of them
    pub fn unregister(&mut self, macro_id: &str, trigger_id: Option<&str>) {
        self.hotkey.unregister_for_macro(macro_id, trigger_id);
        self.typed_string.bindings().remove(macro_id, trigger_id);
        self.app_focus.bindings().remove(macro_id, trigger_id);
        self.timer.bindings().remove(macro_id, trigger_id);
        self.file_watch.bindings().remove(macro_id, trigger_id);
        self.window_watch.bindings().remove(macro_id, trigger_id);
        self.clipboard_watch.bindings().remove(macro_id, trigger_id);
        #[cfg(windows)]
        self.telegram.bindings().remove(macro_id, trigger_id);
    }

    /// Forget all triggers, for a user interface that starts anew
    pub fn clear(&mut self) {
        self.hotkey.unregister_all();
        self.typed_string.bindings().clear();
        self.app_focus.bindings().clear();
        self.timer.bindings().clear();
        self.file_watch.bindings().clear();
        self.window_watch.bindings().clear();
        self.clipboard_watch.bindings().clear();
        #[cfg(windows)]
        self.telegram.bindings().clear();
    }

    pub fn stop(&mut self) {
        self.hotkey.stop();
        self.typed_string.stop();
        self.app_focus.stop();
        self.timer.stop();
        self.file_watch.stop();
        self.window_watch.stop();
        self.clipboard_watch.stop();
        #[cfg(windows)]
        self.telegram.stop();
        eprintln!("[Triggers] Manager stopped");
    }
}

fn emit_trigger_event(
    events: &Events,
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

    events.emit("trigger_fired", data);
}

impl Drop for TriggerManager {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, Instant};

    fn registration(trigger_type: &str, config: Value) -> TriggerRegistration {
        TriggerRegistration {
            macro_id: "m".into(),
            trigger_id: "t".into(),
            trigger_type: trigger_type.into(),
            config,
        }
    }

    #[test]
    fn trigger_registered_after_start_reaches_the_output() {
        let (tx, rx) = mpsc::channel();
        let mut manager = TriggerManager::new();
        manager.start(Events::new(move |name, data| { let _ = tx.send((name.to_string(), data)); }));
        manager.register_trigger(&registration("timer", json!({ "intervalMs": 50, "repeat": true }))).unwrap();

        let event = rx.recv_timeout(Duration::from_secs(20)).expect("timer did not fire");
        assert_eq!(event, ("trigger_fired".to_string(), json!({ "trigger_type": "timer", "macro_id": "m", "trigger_id": "t" })));
    }

    #[test]
    fn changing_the_type_replaces_the_old_trigger() {
        let mut manager = TriggerManager::new();
        manager.register_trigger(&registration("timer", json!({}))).unwrap();
        manager.register_trigger(&registration("typed_string", json!({ "string": "abc" }))).unwrap();
        assert!(manager.timer.bindings().snapshot().is_empty());
        assert_eq!(manager.typed_string.bindings().snapshot().len(), 1);
        manager.unregister("m", None);
        assert!(manager.typed_string.bindings().snapshot().is_empty());
    }

    #[test]
    fn incomplete_triggers_are_rejected() {
        let mut manager = TriggerManager::new();
        for (kind, config) in [
            ("typed_string", json!({ "string": "" })),
            ("app_focus", json!({ "appName": " " })),
            ("file_watch", json!({})),
            ("window_watch", json!({ "titleContains": "" })),
            ("nonsense", json!({})),
        ] {
            assert!(manager.register_trigger(&registration(kind, config)).is_err(), "{kind}");
        }
    }

    #[cfg(windows)]
    #[test]
    fn hotkeys_report_conflicts_and_can_be_replaced() {
        if !crate::test_desktop::available() {
            return;
        }
        let mut manager = TriggerManager::new();
        manager.start(Events::new(|_, _| {}));
        let hotkey = |macro_id: &str| TriggerRegistration {
            macro_id: macro_id.into(),
            ..registration("hotkey", json!({ "key": "F9", "modifiers": ["ctrl", "alt", "shift", "win"] }))
        };
        manager.register_trigger(&hotkey("a")).unwrap();
        // The same trigger again is no conflict (React runs start-up code twice)
        manager.register_trigger(&hotkey("a")).unwrap();
        assert!(manager.register_trigger(&hotkey("b")).unwrap_err().contains("already in use"));
        manager.unregister("a", None);
        manager.register_trigger(&hotkey("b")).unwrap();
    }
}
