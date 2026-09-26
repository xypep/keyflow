pub mod keyboard_hook;
pub mod mouse_hook;
pub mod action_builder;

use std::sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}};
use std::io::Write;
use std::time::Instant;
use serde_json::json;
use action_builder::RawEvent;

/// Recording state shared between hooks and the main thread
pub struct RecorderState {
    pub recording: AtomicBool,
    pub events: Mutex<Vec<RawEvent>>,
    pub start_time: Mutex<Option<Instant>>,
}

impl RecorderState {
    pub fn new() -> Self {
        Self {
            recording: AtomicBool::new(false),
            events: Mutex::new(Vec::new()),
            start_time: Mutex::new(None),
        }
    }

    pub fn start(&self) {
        *self.start_time.lock().unwrap() = Some(Instant::now());
        self.events.lock().unwrap().clear();
        self.recording.store(true, Ordering::SeqCst);
    }

    pub fn stop(&self) {
        self.recording.store(false, Ordering::SeqCst);
    }

    pub fn is_recording(&self) -> bool {
        self.recording.load(Ordering::SeqCst)
    }

    pub fn push_event(&self, event: RawEvent) {
        if self.is_recording() {
            self.events.lock().unwrap().push(event);
        }
    }

    pub fn elapsed_ms(&self) -> u64 {
        self.start_time.lock().unwrap()
            .map(|t| t.elapsed().as_millis() as u64)
            .unwrap_or(0)
    }

    pub fn take_events(&self) -> Vec<RawEvent> {
        std::mem::take(&mut *self.events.lock().unwrap())
    }
}

/// Start recording keyboard and mouse events.
/// Returns immediately; recording happens on background threads with hooks.
pub fn start_recording(
    state: &Arc<RecorderState>,
    stdout: &mut impl Write,
) -> Result<(), String> {
    if state.is_recording() {
        return Err("Already recording".to_string());
    }

    state.start();

    // Start keyboard hook thread
    let ks = Arc::clone(state);
    std::thread::spawn(move || {
        keyboard_hook::run_keyboard_hook(&ks);
    });

    // Start mouse hook thread
    let ms = Arc::clone(state);
    std::thread::spawn(move || {
        mouse_hook::run_mouse_hook(&ms);
    });

    // Emit recording started event
    let event = json!({ "event": "recording_started", "data": {} });
    let _ = writeln!(stdout, "{}", event);
    let _ = stdout.flush();

    Ok(())
}

/// Stop recording and convert raw events to macro actions.
pub fn stop_recording(
    state: &Arc<RecorderState>,
    stdout: &mut impl Write,
) -> Result<serde_json::Value, String> {
    if !state.is_recording() {
        return Err("Not recording".to_string());
    }

    state.stop();

    // Give hooks time to exit their message loops
    std::thread::sleep(std::time::Duration::from_millis(100));

    let events = state.take_events();
    let actions = action_builder::build_actions(events);

    // Emit recording stopped event
    let event = json!({ "event": "recording_stopped", "data": { "action_count": actions.len() } });
    let _ = writeln!(stdout, "{}", event);
    let _ = stdout.flush();

    Ok(json!(actions))
}
