pub mod action_builder;
#[cfg(windows)]
mod hooks;

use crate::events::Events;
use action_builder::RawEvent;
use serde_json::json;
use std::sync::{mpsc, Mutex};

#[cfg(windows)]
use crate::triggers::message_thread::MessageThread;

/// The running recording, if there is one
#[derive(Default)]
pub struct RecorderState {
    #[cfg(windows)]
    running: Mutex<Option<(MessageThread, mpsc::Receiver<RawEvent>)>>,
}

/// Record keyboard and mouse until `stop_recording`.
#[cfg(windows)]
pub fn start_recording(state: &RecorderState, events: &Events) -> Result<(), String> {
    let mut running = state.running.lock().unwrap();
    if running.is_some() {
        return Err("Already recording".to_string());
    }
    let (tx, rx) = mpsc::channel();
    *running = Some((hooks::listen(tx)?, rx));
    events.emit("recording_started", json!({}));
    Ok(())
}

/// Stop recording and convert the raw events to macro actions.
#[cfg(windows)]
pub fn stop_recording(state: &RecorderState, events: &Events) -> Result<serde_json::Value, String> {
    let (thread, recorded) = state.running.lock().unwrap().take().ok_or("Not recording")?;
    thread.stop();
    let actions = action_builder::build_actions(recorded.try_iter().collect());
    events.emit("recording_stopped", json!({ "action_count": actions.len() }));
    Ok(json!(actions))
}

#[cfg(not(windows))]
pub fn start_recording(_: &RecorderState, _: &Events) -> Result<(), String> {
    Err("Recording is only supported on Windows".to_string())
}

#[cfg(not(windows))]
pub fn stop_recording(_: &RecorderState, _: &Events) -> Result<serde_json::Value, String> {
    Err("Not recording".to_string())
}
