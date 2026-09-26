pub mod tensor;
pub mod layers;
pub mod optimizer;
pub mod training;
pub mod replay_buffer;
pub mod policy;
pub mod reward;
pub mod graph_compiler;
pub mod weights_io;
pub mod screen;
pub mod actions;

use crate::ipc::{RpcResponse, RpcEvent, serialize_event};
use serde_json::json;
use std::io::Write;
use std::sync::{Arc, Mutex, Condvar};
use std::sync::atomic::{AtomicBool, Ordering};

/// Agent state shared between the RPC handler and the training thread
pub struct AgentState {
    pub running: AtomicBool,
    pub paused: AtomicBool,
    pub pause_condvar: Condvar,
    pub pause_mutex: Mutex<()>,
    /// Current metrics for UI polling
    pub metrics: Mutex<AgentMetrics>,
    /// The compiled pipeline, set when agent starts
    pub pipeline: Mutex<Option<training::TrainingPipeline>>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct AgentMetrics {
    pub episode: u64,
    pub step: u64,
    pub reward: f64,
    pub cumulative_reward: f64,
    pub loss: f64,
    pub epsilon: f64,
}

impl Default for AgentMetrics {
    fn default() -> Self {
        Self {
            episode: 0,
            step: 0,
            reward: 0.0,
            cumulative_reward: 0.0,
            loss: 0.0,
            epsilon: 1.0,
        }
    }
}

impl AgentState {
    pub fn new() -> Self {
        Self {
            running: AtomicBool::new(false),
            paused: AtomicBool::new(false),
            pause_condvar: Condvar::new(),
            pause_mutex: Mutex::new(()),
            metrics: Mutex::new(AgentMetrics::default()),
            pipeline: Mutex::new(None),
        }
    }

    pub fn wait_if_paused(&self) {
        if self.paused.load(Ordering::Relaxed) {
            let guard = self.pause_mutex.lock().unwrap();
            let _guard = self.pause_condvar.wait_while(guard, |_| {
                self.paused.load(Ordering::Relaxed) && self.running.load(Ordering::Relaxed)
            }).unwrap();
        }
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::Relaxed);
    }

    pub fn resume(&self) {
        self.paused.store(false, Ordering::Relaxed);
        self.pause_condvar.notify_all();
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::Relaxed);
        self.paused.store(false, Ordering::Relaxed);
        self.pause_condvar.notify_all();
    }
}

/// Send an agent metrics event through IPC
pub fn emit_metrics(writer: &mut dyn Write, metrics: &AgentMetrics) {
    let event = RpcEvent {
        event: "agent:metrics".to_string(),
        data: serde_json::to_value(metrics).unwrap_or(json!({})),
    };
    let json = serialize_event(&event);
    let _ = writer.write_all(json.as_bytes());
    let _ = writer.flush();
}

/// Send an agent status event through IPC
pub fn emit_status(writer: &mut dyn Write, status: &str, detail: &str) {
    let event = RpcEvent {
        event: "agent:status".to_string(),
        data: json!({ "status": status, "detail": detail }),
    };
    let json = serialize_event(&event);
    let _ = writer.write_all(json.as_bytes());
    let _ = writer.flush();
}

/// Send an agent error event through IPC
pub fn emit_error(writer: &mut dyn Write, error: &str) {
    let event = RpcEvent {
        event: "agent:error".to_string(),
        data: json!({ "error": error }),
    };
    let json = serialize_event(&event);
    let _ = writer.write_all(json.as_bytes());
    let _ = writer.flush();
}
