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

use crate::cancel::{self, CancelToken};
use crate::input::held;
use crate::events::Events;
use serde_json::json;
use std::sync::{Arc, Mutex, Condvar};
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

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
    /// Interrupts pauses, typing and child processes of the agent
    cancel: Mutex<CancelToken>,
    thread: Mutex<Option<JoinHandle<()>>>,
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
            cancel: Mutex::new(CancelToken::new()),
            thread: Mutex::new(None),
        }
    }

    /// Start the agent on its own thread. One that still runs is stopped first.
    pub fn start(
        self: &Arc<Self>,
        pipeline: training::TrainingPipeline,
        events: Events,
    ) -> Result<(), String> {
        self.stop();
        if !self.wait_stopped(Duration::from_secs(5)) {
            return Err("The previous agent is still stopping, try again".to_string());
        }
        *self.pipeline.lock().unwrap() = Some(pipeline);
        *self.metrics.lock().unwrap() = AgentMetrics::default();
        let token = CancelToken::new();
        *self.cancel.lock().unwrap() = token.clone();
        self.paused.store(false, Ordering::SeqCst);
        self.running.store(true, Ordering::SeqCst);

        let state = Arc::clone(self);
        let handle = thread::Builder::new().name("agent".into()).spawn(move || {
            let _scope = cancel::enter(token);
            training::run_agent_loop(Arc::clone(&state), events);
            held::release_current_thread();
            state.running.store(false, Ordering::SeqCst);
        }).map_err(|e| {
            self.running.store(false, Ordering::SeqCst);
            format!("Could not start the agent: {}", e)
        })?;
        *self.thread.lock().unwrap() = Some(handle);
        Ok(())
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }

    /// Wait until the agent thread has ended. Returns false on timeout.
    pub fn wait_stopped(&self, timeout: Duration) -> bool {
        let deadline = Instant::now() + timeout;
        let mut thread = self.thread.lock().unwrap();
        while thread.as_ref().is_some_and(|t| !t.is_finished()) {
            if Instant::now() >= deadline {
                return false;
            }
            thread::sleep(Duration::from_millis(5));
        }
        *thread = None;
        true
    }

    pub fn wait_if_paused(&self) {
        let guard = self.pause_mutex.lock().unwrap();
        let _guard = self.pause_condvar.wait_while(guard, |_| {
            self.paused.load(Ordering::SeqCst) && self.running.load(Ordering::SeqCst)
        }).unwrap();
    }

    pub fn pause(&self) {
        self.paused.store(true, Ordering::SeqCst);
    }

    pub fn resume(&self) {
        // Change the flags under the lock, or a thread about to wait misses it
        let _guard = self.pause_mutex.lock().unwrap();
        self.paused.store(false, Ordering::SeqCst);
        self.pause_condvar.notify_all();
    }

    pub fn stop(&self) {
        self.cancel.lock().unwrap().cancel();
        let _guard = self.pause_mutex.lock().unwrap();
        self.running.store(false, Ordering::SeqCst);
        self.paused.store(false, Ordering::SeqCst);
        self.pause_condvar.notify_all();
    }
}

pub fn emit_metrics(events: &Events, metrics: &AgentMetrics) {
    events.emit("agent:metrics", serde_json::to_value(metrics).unwrap_or(json!({})));
}

pub fn emit_status(events: &Events, status: &str, detail: &str) {
    events.emit("agent:status", json!({ "status": status, "detail": detail }));
}

pub fn emit_error(events: &Events, error: &str) {
    events.emit("agent:error", json!({ "error": error }));
}
