//! The automation engine of KeyFlow. The user interface talks to it through
//! [`Engine::call`] and gets [`Events`] back.

mod cancel;
mod emergency;
mod events;
mod input;
#[cfg(windows)]
mod http;
mod logging;
mod process;
mod secrets;
mod executor;
mod triggers;
mod windows;
mod recorder;
mod nn_engine;
#[cfg(all(test, windows))]
mod test_desktop;

pub use events::Events;
use input::held;
use triggers::TriggerManager;
use executor::debug_executor::{DebugState, DebugCommand};
use executor::test_executor::TestMode;
use executor::prompt_state::PromptState;
use executor::runner::{RunOutcome, RunRegistry};
use recorder::RecorderState;
use nn_engine::AgentState;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use std::sync::atomic::Ordering;
use std::time::Duration;

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Everything the request handler works with, shared between threads
#[derive(Clone)]
pub struct Engine {
    events: Events,
    trigger_manager: Arc<Mutex<TriggerManager>>,
    debug_state: Arc<DebugState>,
    prompt_state: Arc<PromptState>,
    recorder_state: Arc<RecorderState>,
    agent_state: Arc<AgentState>,
    runs: Arc<RunRegistry>,
}

impl Engine {
    pub fn new(events: Events) -> Self {
        Engine {
            events,
            trigger_manager: Arc::new(Mutex::new(TriggerManager::new())),
            debug_state: Arc::new(DebugState::new()),
            prompt_state: Arc::new(PromptState::new()),
            recorder_state: Arc::new(RecorderState::default()),
            agent_state: Arc::new(AgentState::new()),
            runs: RunRegistry::new(),
        }
    }

    /// Begin to listen for triggers and the emergency key.
    pub fn start(&self) {
        self.trigger_manager.lock().unwrap().start(self.events.clone());
        let engine = self.clone();
        if let Err(e) = emergency::start(move || { engine.emergency_stop(); }) {
            eprintln!("[Emergency] The emergency key does not work: {}", e);
        }
    }

    /// The file for the encrypted API keys of the user
    pub fn use_key_file(&self, path: std::path::PathBuf) {
        secrets::use_file(path);
    }

    /// Handle one request. Macros only get started here, their end is an event.
    pub fn call(&self, method: &str, params: Option<&Value>) -> Result<Value, String> {
        eprintln!("[Engine] {} ({})", method, logging::describe_params(params));
        handle_request(method, params, self)
    }

    /// No macro may keep typing without a user interface. The trigger threads
    /// end with the process: one of them may be asking our own window for its
    /// title, and waiting for it on the thread of that window never ends.
    pub fn shutdown(&self) {
        self.emergency_stop();
    }

    /// Stop all macros and the agent and let go of every key and mouse button.
    /// Returns the number of things that were running.
    fn emergency_stop(&self) -> usize {
        let agent = self.agent_state.is_running();
        self.agent_state.stop();
        let stopped = self.runs.cancel_all() + agent as usize;
        // Whoever is in the middle of a key press finishes it first
        let timeout = Duration::from_secs(2);
        let idle = self.runs.wait_idle(timeout) & self.agent_state.wait_stopped(timeout);
        let released = held::release_all();
        eprintln!("[Emergency] Stopped {}, released {} keys, all ended: {}", stopped, released, idle);
        self.events.emit("emergency_stop", json!({ "stopped": stopped, "released": released }));
        stopped
    }
}

fn completion_event(macro_id: &str, outcome: &RunOutcome) -> serde_json::Value {
    match outcome {
        RunOutcome::Completed => json!({ "macro_id": macro_id, "success": true }),
        RunOutcome::Cancelled => json!({ "macro_id": macro_id, "success": true, "cancelled": true }),
        RunOutcome::Failed(error) => json!({ "macro_id": macro_id, "success": false, "error": error }),
    }
}

fn parse_macro(params: Option<&serde_json::Value>) -> Result<executor::MacroDefinition, String> {
    let params = params.ok_or("Missing macro parameter")?;
    let definition = params.get("macro").unwrap_or(params);
    serde_json::from_value(definition.clone()).map_err(|e| format!("Failed to parse macro: {}", e))
}

fn handle_request(method: &str, params: Option<&Value>, engine: &Engine) -> Result<Value, String> {
    let Engine { events, trigger_manager, debug_state, prompt_state, recorder_state, agent_state, runs } = engine;
    match method {
        "ping" => {
            let message = params
                .and_then(|p| p.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("pong");

            Ok(json!({
                "reply": format!("pong: {}", message),
                "timestamp": chrono_timestamp(),
            }))
        }

        "version" => Ok(json!({
                "version": VERSION,
                "platform": "windows",
                "engine": "keyflow-engine",
            })),

        "status" => Ok(json!({
                "running": true,
                "uptime_ms": 0,
                "version": VERSION,
            })),

        // Macros run on their own threads. The answer only says that the macro
        // has started, the end is reported as `execution_complete`.
        "execute_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return Err(e),
            };
            let macro_id = macro_def.id.clone();
            let (events, prompts) = (events.for_macro(&macro_id), Arc::clone(prompt_state));
            let (done_events, done_id) = (events.clone(), macro_id.clone());
            let started = runs.spawn(
                &macro_id,
                move || executor::execute_macro(&macro_def, &events, &prompts),
                move |outcome| {
                    eprintln!("[Executor] Macro {} ended: {:?}", done_id, outcome);
                    done_events.emit("execution_complete", completion_event(&done_id, &outcome));
                },
            );
            match started {
                Ok(()) => Ok(json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => Err(e),
            }
        }

        // Without macro_id everything stops, like with the emergency key
        "cancel_macro" => {
            let cancelled = match params.and_then(|p| p.get("macro_id")).and_then(|v| v.as_str()) {
                Some(macro_id) => runs.cancel(macro_id) as usize,
                None => engine.emergency_stop(),
            };
            Ok(json!({ "success": true, "cancelled": cancelled }))
        }

        "emergency_key" => Ok(json!({ "hotkey": emergency::HOTKEY_LABEL })),

        // The page can set keys and see which are there, but never read one
        "set_api_key" => {
            let text = |key: &str| params.and_then(|p| p.get(key)).and_then(|v| v.as_str()).unwrap_or("");
            secrets::set(text("name"), text("key"))?;
            Ok(secrets::status())
        }

        "api_keys" => Ok(secrets::status()),

        "register_trigger" => {
            let reg_json = match params {
                Some(p) => p,
                None => return Err("Missing params".to_string()),
            };

            match serde_json::from_value::<triggers::manager::TriggerRegistration>(reg_json.clone()) {
                Ok(reg) => {
                    match trigger_manager.lock() {
                        Ok(mut mgr) => {
                            match mgr.register_trigger(&reg) {
                                Ok(_) => Ok(json!({
                                    "success": true,
                                    "trigger_id": reg.trigger_id,
                                })),
                                Err(e) => Err(format!("Failed to register trigger: {}", e)),
                            }
                        }
                        Err(e) => Err(format!("Lock error: {}", e)),
                    }
                }
                Err(e) => Err(format!("Failed to parse trigger registration: {}", e)),
            }
        }

        // All triggers of a macro, or only `trigger_id`
        "unregister_triggers" => {
            let get = |key: &str| params.and_then(|p| p.get(key)).and_then(|v| v.as_str());
            match (get("macro_id"), trigger_manager.lock()) {
                (Some(macro_id), Ok(mut mgr)) => {
                    mgr.unregister(macro_id, get("trigger_id"));
                    Ok(json!({ "success": true }))
                }
                (None, _) => Err("Missing macro_id parameter".to_string()),
                (_, Err(e)) => Err(format!("Lock error: {}", e)),
            }
        }

        "clear_triggers" => match trigger_manager.lock() {
            Ok(mut mgr) => {
                mgr.clear();
                Ok(json!({ "success": true }))
            }
            Err(e) => Err(format!("Lock error: {}", e)),
        },

        "debug_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return Err(e),
            };
            let macro_id = macro_def.id.clone();
            let (state, prompts) = (Arc::clone(debug_state), Arc::clone(prompt_state));
            let events = events.for_macro(&macro_id);
            let started = runs.spawn(
                &macro_id,
                move || {
                    state.reset();
                    executor::debug_executor::debug_execute_macro(&macro_def, &events, &state, &prompts)
                },
                |outcome| eprintln!("[DebugExecutor] Debug ended: {:?}", outcome),
            );
            match started {
                Ok(()) => Ok(json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => Err(e),
            }
        }

        "debug_step" => {
            debug_state.send_command(DebugCommand::StepOver);
            Ok(json!({ "success": true }))
        }

        "debug_continue" => {
            debug_state.send_command(DebugCommand::Continue);
            Ok(json!({ "success": true }))
        }

        "debug_stop" => {
            debug_state.running.store(false, Ordering::SeqCst);
            debug_state.send_command(DebugCommand::Stop);
            // The current action may be in a long pause
            if let Some(macro_id) = params.and_then(|p| p.get("macro_id")).and_then(|v| v.as_str()) {
                runs.cancel(macro_id);
            }
            Ok(json!({ "success": true }))
        }

        "test_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return Err(e),
            };
            let live = params.and_then(|p| p.get("mode")).and_then(|v| v.as_str()) == Some("live");
            let mode = if live { TestMode::Live } else { TestMode::Sandbox };
            let macro_id = macro_def.id.clone();
            let (events, prompts) = (events.for_macro(&macro_id), Arc::clone(prompt_state));
            // The end is reported as `test_finished`
            let started = runs.spawn(
                &macro_id,
                move || executor::test_executor::test_execute_macro(&macro_def, &events, &mode, &prompts),
                |outcome| eprintln!("[TestExecutor] Test ended: {:?}", outcome),
            );
            match started {
                Ok(()) => Ok(json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => Err(e),
            }
        }

        "start_recording" => {
            match recorder::start_recording(recorder_state, events) {
                Ok(_) => Ok(json!({ "success": true })),
                Err(e) => Err(format!("Failed to start recording: {}", e)),
            }
        }

        "stop_recording" => {
            match recorder::stop_recording(recorder_state, events) {
                Ok(actions) => Ok(json!({
                    "success": true,
                    "actions": actions,
                })),
                Err(e) => Err(format!("Failed to stop recording: {}", e)),
            }
        }

        "prompt_response" => {
            let value = params
                .and_then(|p| p.get("value"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let cancelled = params
                .and_then(|p| p.get("cancelled"))
                .and_then(|v| v.as_bool())
                .unwrap_or(false);

            let prompt_id = params.and_then(|p| p.get("prompt_id")).and_then(|v| v.as_u64());
            let delivered = prompt_state.send_response(prompt_id, value, cancelled);
            Ok(json!({ "success": delivered }))
        }

        // ── Agent / NN Engine RPC methods ──
        "start_agent" => {
            let graph_json = match params {
                Some(p) => p,
                None => return Err("Missing graph parameter".to_string()),
            };

            match serde_json::from_value::<nn_engine::graph_compiler::AgentGraph>(graph_json.clone()) {
                Ok(graph) => {
                    match nn_engine::graph_compiler::compile_graph(&graph) {
                        Ok(pipeline) => {
                            match agent_state.start(pipeline, events.clone()) {
                                Ok(()) => Ok(json!({
                                    "success": true,
                                    "status": "started",
                                })),
                                Err(e) => Err(e),
                            }
                        }
                        Err(e) => Err(format!("Graph compilation failed: {}", e)),
                    }
                }
                Err(e) => Err(format!("Failed to parse agent graph: {}", e)),
            }
        }

        "pause_agent" => {
            agent_state.pause();
            Ok(json!({ "success": true, "status": "paused" }))
        }

        "resume_agent" => {
            agent_state.resume();
            Ok(json!({ "success": true, "status": "resumed" }))
        }

        "reset_agent" => {
            agent_state.stop();
            if !agent_state.wait_stopped(Duration::from_secs(5)) {
                return Err("Agent is still stopping, try again".to_string());
            }
            {
                let mut pl = agent_state.pipeline.lock().unwrap();
                *pl = None;
            }
            *agent_state.metrics.lock().unwrap() = nn_engine::AgentMetrics::default();
            Ok(json!({ "success": true, "status": "reset" }))
        }

        "agent_metrics" => {
            let metrics = agent_state.metrics.lock().unwrap().clone();
            Ok(serde_json::to_value(&metrics).unwrap_or(json!({})))
        }

        "save_weights" => {
            let path = params
                .and_then(|p| p.get("path"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if path.is_empty() {
                return Err("Missing path parameter".to_string());
            }
            let pl = agent_state.pipeline.lock().unwrap();
            match pl.as_ref() {
                Some(pipeline) => {
                    match nn_engine::weights_io::save_weights(&pipeline.layers, path) {
                        Ok(_) => Ok(json!({ "success": true, "path": path })),
                        Err(e) => Err(format!("Save weights failed: {}", e)),
                    }
                }
                None => Err("No agent pipeline active".to_string()),
            }
        }

        "load_weights" => {
            let path = params
                .and_then(|p| p.get("path"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if path.is_empty() {
                return Err("Missing path parameter".to_string());
            }
            let mut pl = agent_state.pipeline.lock().unwrap();
            match pl.as_mut() {
                Some(pipeline) => {
                    match nn_engine::weights_io::load_weights(&mut pipeline.layers, path) {
                        Ok(_) => Ok(json!({ "success": true, "path": path })),
                        Err(e) => Err(format!("Load weights failed: {}", e)),
                    }
                }
                None => Err("No agent pipeline active".to_string()),
            }
        }

        _ => Err(format!("Unknown method: {}", method)),
    }
}

/// Simple timestamp without chrono dependency
fn chrono_timestamp() -> String {
    use std::time::SystemTime;
    match SystemTime::now().duration_since(SystemTime::UNIX_EPOCH) {
        Ok(d) => format!("{}.{:03}", d.as_secs(), d.subsec_millis()),
        Err(_) => "0".to_string(),
    }
}


#[cfg(test)]
mod engine_tests;

#[cfg(all(test, windows))]
mod action_tests;
