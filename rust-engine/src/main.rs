mod cancel;
mod emergency;
mod ipc;
mod input;
mod logging;
mod process;
mod executor;
mod triggers;
mod windows;
mod recorder;
mod nn_engine;
#[cfg(all(test, windows))]
mod test_desktop;

use input::held;
use ipc::{parse_request, serialize_event, serialize_response, RpcEvent, RpcResponse};
use triggers::TriggerManager;
use executor::debug_executor::{DebugState, DebugCommand};
use executor::test_executor::TestMode;
use executor::prompt_state::PromptState;
use executor::runner::{RunOutcome, RunRegistry};
use recorder::RecorderState;
use nn_engine::AgentState;
use serde_json::json;
use std::io::{self, BufRead, Write};
use std::sync::{Arc, Mutex};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

const VERSION: &str = env!("CARGO_PKG_VERSION");

/// Shared stdout writer type used across threads
type SharedWriter = Arc<Mutex<Box<dyn Write + Send>>>;

/// A Write adapter that locks the shared mutex per write_all+flush pair.
/// This prevents deadlocks: threads don't hold the lock across long operations.
struct MutexWriter(SharedWriter);

impl Write for MutexWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let mut guard = self.0.lock().unwrap();
        let result = guard.write(buf);
        let _ = guard.flush();
        result
    }

    fn write_all(&mut self, buf: &[u8]) -> io::Result<()> {
        let mut guard = self.0.lock().unwrap();
        guard.write_all(buf)?;
        guard.flush()
    }

    fn flush(&mut self) -> io::Result<()> {
        // Already flushed in write/write_all above
        Ok(())
    }
}

impl MutexWriter {
    fn new(shared: &SharedWriter) -> Self {
        MutexWriter(Arc::clone(shared))
    }
}

/// Everything the request handler works with, shared between threads
#[derive(Clone)]
struct Engine {
    /// Single stdout writer for all threads (triggers, debug, execution, etc.)
    shared_stdout: SharedWriter,
    trigger_manager: Arc<Mutex<TriggerManager>>,
    debug_state: Arc<DebugState>,
    prompt_state: Arc<PromptState>,
    recorder_state: Arc<RecorderState>,
    agent_state: Arc<AgentState>,
    runs: Arc<RunRegistry>,
}

impl Engine {
    fn new(stdout: Box<dyn Write + Send>) -> Self {
        Engine {
            shared_stdout: Arc::new(Mutex::new(stdout)),
            trigger_manager: Arc::new(Mutex::new(TriggerManager::new())),
            debug_state: Arc::new(DebugState::new()),
            prompt_state: Arc::new(PromptState::new()),
            recorder_state: Arc::new(RecorderState::new()),
            agent_state: Arc::new(AgentState::new()),
            runs: RunRegistry::new(),
        }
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
        emit(&self.shared_stdout, "emergency_stop", json!({ "stopped": stopped, "released": released }));
        stopped
    }
}

fn emit(writer: &SharedWriter, event: &str, data: serde_json::Value) {
    let line = serialize_event(&RpcEvent { event: event.to_string(), data });
    let _ = MutexWriter::new(writer).write_all(line.as_bytes());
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

fn handle_request(method: &str, params: Option<&serde_json::Value>, id: u64, engine: &Engine) -> RpcResponse {
    let Engine { shared_stdout, trigger_manager, debug_state, prompt_state, recorder_state, agent_state, runs } = engine;
    match method {
        "ping" => {
            let message = params
                .and_then(|p| p.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("pong");

            RpcResponse::success(
                id,
                json!({
                    "reply": format!("pong: {}", message),
                    "timestamp": chrono_timestamp(),
                }),
            )
        }

        "version" => RpcResponse::success(
            id,
            json!({
                "version": VERSION,
                "platform": "windows",
                "engine": "keyflow-engine",
            }),
        ),

        "status" => RpcResponse::success(
            id,
            json!({
                "running": true,
                "uptime_ms": 0,
                "version": VERSION,
            }),
        ),

        // Macros run on their own threads. The answer only says that the macro
        // has started, the end is reported as `execution_complete`.
        "execute_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return RpcResponse::error(id, e),
            };
            let macro_id = macro_def.id.clone();
            let (writer, prompts) = (Arc::clone(shared_stdout), Arc::clone(prompt_state));
            let done_writer = Arc::clone(shared_stdout);
            let done_id = macro_id.clone();
            let started = runs.spawn(
                &macro_id,
                move || executor::execute_macro(&macro_def, &mut MutexWriter(writer), &prompts),
                move |outcome| {
                    eprintln!("[Executor] Macro {} ended: {:?}", done_id, outcome);
                    emit(&done_writer, "execution_complete", completion_event(&done_id, &outcome));
                },
            );
            match started {
                Ok(()) => RpcResponse::success(id, json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => RpcResponse::error(id, e),
            }
        }

        // Without macro_id everything stops, like with the emergency key
        "cancel_macro" => {
            let cancelled = match params.and_then(|p| p.get("macro_id")).and_then(|v| v.as_str()) {
                Some(macro_id) => runs.cancel(macro_id) as usize,
                None => engine.emergency_stop(),
            };
            RpcResponse::success(id, json!({ "success": true, "cancelled": cancelled }))
        }

        "emergency_key" => RpcResponse::success(id, json!({ "hotkey": emergency::HOTKEY_LABEL })),

        "register_trigger" => {
            let reg_json = match params {
                Some(p) => p,
                None => return RpcResponse::error(id, "Missing params".to_string()),
            };

            match serde_json::from_value::<triggers::manager::TriggerRegistration>(reg_json.clone()) {
                Ok(reg) => {
                    match trigger_manager.lock() {
                        Ok(mut mgr) => {
                            match mgr.register_trigger(&reg) {
                                Ok(_) => RpcResponse::success(id, json!({
                                    "success": true,
                                    "trigger_id": reg.trigger_id,
                                })),
                                Err(e) => RpcResponse::error(id, format!("Failed to register trigger: {}", e)),
                            }
                        }
                        Err(e) => RpcResponse::error(id, format!("Lock error: {}", e)),
                    }
                }
                Err(e) => RpcResponse::error(id, format!("Failed to parse trigger registration: {}", e)),
            }
        }

        // All triggers of a macro, or only `trigger_id`
        "unregister_triggers" => {
            let get = |key: &str| params.and_then(|p| p.get(key)).and_then(|v| v.as_str());
            match (get("macro_id"), trigger_manager.lock()) {
                (Some(macro_id), Ok(mut mgr)) => {
                    mgr.unregister(macro_id, get("trigger_id"));
                    RpcResponse::success(id, json!({ "success": true }))
                }
                (None, _) => RpcResponse::error(id, "Missing macro_id parameter".to_string()),
                (_, Err(e)) => RpcResponse::error(id, format!("Lock error: {}", e)),
            }
        }

        "clear_triggers" => match trigger_manager.lock() {
            Ok(mut mgr) => {
                mgr.clear();
                RpcResponse::success(id, json!({ "success": true }))
            }
            Err(e) => RpcResponse::error(id, format!("Lock error: {}", e)),
        },

        "debug_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return RpcResponse::error(id, e),
            };
            let macro_id = macro_def.id.clone();
            let (state, prompts) = (Arc::clone(debug_state), Arc::clone(prompt_state));
            let writer = Arc::clone(shared_stdout);
            let started = runs.spawn(
                &macro_id,
                move || {
                    state.reset();
                    executor::debug_executor::debug_execute_macro(&macro_def, &mut MutexWriter(writer), &state, &prompts)
                },
                |outcome| eprintln!("[DebugExecutor] Debug ended: {:?}", outcome),
            );
            match started {
                Ok(()) => RpcResponse::success(id, json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => RpcResponse::error(id, e),
            }
        }

        "debug_step" => {
            debug_state.send_command(DebugCommand::StepOver);
            RpcResponse::success(id, json!({ "success": true }))
        }

        "debug_continue" => {
            debug_state.send_command(DebugCommand::Continue);
            RpcResponse::success(id, json!({ "success": true }))
        }

        "debug_stop" => {
            debug_state.running.store(false, Ordering::SeqCst);
            debug_state.send_command(DebugCommand::Stop);
            // The current action may be in a long pause
            if let Some(macro_id) = params.and_then(|p| p.get("macro_id")).and_then(|v| v.as_str()) {
                runs.cancel(macro_id);
            }
            RpcResponse::success(id, json!({ "success": true }))
        }

        "test_macro" => {
            let macro_def = match parse_macro(params) {
                Ok(m) => m,
                Err(e) => return RpcResponse::error(id, e),
            };
            let live = params.and_then(|p| p.get("mode")).and_then(|v| v.as_str()) == Some("live");
            let mode = if live { TestMode::Live } else { TestMode::Sandbox };
            let macro_id = macro_def.id.clone();
            let (writer, prompts) = (Arc::clone(shared_stdout), Arc::clone(prompt_state));
            // The end is reported as `test_finished`
            let started = runs.spawn(
                &macro_id,
                move || executor::test_executor::test_execute_macro(&macro_def, &mut MutexWriter(writer), &mode, &prompts),
                |outcome| eprintln!("[TestExecutor] Test ended: {:?}", outcome),
            );
            match started {
                Ok(()) => RpcResponse::success(id, json!({ "success": true, "macro_id": macro_id, "async": true })),
                Err(e) => RpcResponse::error(id, e),
            }
        }

        "start_recording" => {
            let mut mw = MutexWriter::new(shared_stdout);
            match recorder::start_recording(&recorder_state, &mut mw) {
                Ok(_) => RpcResponse::success(id, json!({ "success": true })),
                Err(e) => RpcResponse::error(id, format!("Failed to start recording: {}", e)),
            }
        }

        "stop_recording" => {
            let mut mw = MutexWriter::new(shared_stdout);
            match recorder::stop_recording(&recorder_state, &mut mw) {
                Ok(actions) => RpcResponse::success(id, json!({
                    "success": true,
                    "actions": actions,
                })),
                Err(e) => RpcResponse::error(id, format!("Failed to stop recording: {}", e)),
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
            RpcResponse::success(id, json!({ "success": delivered }))
        }

        // ── Agent / NN Engine RPC methods ──
        "start_agent" => {
            let graph_json = match params {
                Some(p) => p,
                None => return RpcResponse::error(id, "Missing graph parameter".to_string()),
            };

            match serde_json::from_value::<nn_engine::graph_compiler::AgentGraph>(graph_json.clone()) {
                Ok(graph) => {
                    match nn_engine::graph_compiler::compile_graph(&graph) {
                        Ok(pipeline) => {
                            let writer = Box::new(MutexWriter::new(shared_stdout));
                            match agent_state.start(pipeline, writer) {
                                Ok(()) => RpcResponse::success(id, json!({
                                    "success": true,
                                    "status": "started",
                                })),
                                Err(e) => RpcResponse::error(id, e),
                            }
                        }
                        Err(e) => RpcResponse::error(id, format!("Graph compilation failed: {}", e)),
                    }
                }
                Err(e) => RpcResponse::error(id, format!("Failed to parse agent graph: {}", e)),
            }
        }

        "pause_agent" => {
            agent_state.pause();
            RpcResponse::success(id, json!({ "success": true, "status": "paused" }))
        }

        "resume_agent" => {
            agent_state.resume();
            RpcResponse::success(id, json!({ "success": true, "status": "resumed" }))
        }

        "reset_agent" => {
            agent_state.stop();
            if !agent_state.wait_stopped(Duration::from_secs(5)) {
                return RpcResponse::error(id, "Agent is still stopping, try again".to_string());
            }
            {
                let mut pl = agent_state.pipeline.lock().unwrap();
                *pl = None;
            }
            *agent_state.metrics.lock().unwrap() = nn_engine::AgentMetrics::default();
            RpcResponse::success(id, json!({ "success": true, "status": "reset" }))
        }

        "agent_metrics" => {
            let metrics = agent_state.metrics.lock().unwrap().clone();
            RpcResponse::success(id, serde_json::to_value(&metrics).unwrap_or(json!({})))
        }

        "save_weights" => {
            let path = params
                .and_then(|p| p.get("path"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if path.is_empty() {
                return RpcResponse::error(id, "Missing path parameter".to_string());
            }
            let pl = agent_state.pipeline.lock().unwrap();
            match pl.as_ref() {
                Some(pipeline) => {
                    match nn_engine::weights_io::save_weights(&pipeline.layers, path) {
                        Ok(_) => RpcResponse::success(id, json!({ "success": true, "path": path })),
                        Err(e) => RpcResponse::error(id, format!("Save weights failed: {}", e)),
                    }
                }
                None => RpcResponse::error(id, "No agent pipeline active".to_string()),
            }
        }

        "load_weights" => {
            let path = params
                .and_then(|p| p.get("path"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if path.is_empty() {
                return RpcResponse::error(id, "Missing path parameter".to_string());
            }
            let mut pl = agent_state.pipeline.lock().unwrap();
            match pl.as_mut() {
                Some(pipeline) => {
                    match nn_engine::weights_io::load_weights(&mut pipeline.layers, path) {
                        Ok(_) => RpcResponse::success(id, json!({ "success": true, "path": path })),
                        Err(e) => RpcResponse::error(id, format!("Load weights failed: {}", e)),
                    }
                }
                None => RpcResponse::error(id, "No agent pipeline active".to_string()),
            }
        }

        _ => RpcResponse::error(id, format!("Unknown method: {}", method)),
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

fn main() {
    eprintln!("[KeyFlow Engine] Starting v{}", VERSION);
    eprintln!("[KeyFlow Engine] Waiting for commands on stdin...");

    let stdin = io::stdin();

    let start = Instant::now();

    let engine = Engine::new(Box::new(io::stdout()));
    if let Ok(mut mgr) = engine.trigger_manager.lock() {
        mgr.start(Arc::clone(&engine.shared_stdout));
    }
    let on_emergency = engine.clone();
    if let Err(e) = emergency::start(move || { on_emergency.emergency_stop(); }) {
        eprintln!("[Emergency] The emergency key does not work: {}", e);
    }

    let stdin_lock = stdin.lock();
    for line in stdin_lock.lines() {
        match line {
            Ok(line) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }

                match parse_request(trimmed) {
                    Ok(request) => {
                        eprintln!(
                            "[KeyFlow Engine] Request #{}: {} ({})",
                            request.id, request.method, logging::describe_params(request.params.as_ref())
                        );

                        let response = handle_request(
                            &request.method,
                            request.params.as_ref(),
                            request.id,
                            &engine,
                        );

                        let json = serialize_response(&response);
                        let mut guard = engine.shared_stdout.lock().unwrap();
                        if let Err(e) = guard.write_all(json.as_bytes()) {
                            eprintln!("[KeyFlow Engine] Failed to write response: {}", e);
                            break;
                        }
                        if let Err(e) = guard.flush() {
                            eprintln!("[KeyFlow Engine] Failed to flush stdout: {}", e);
                            break;
                        }
                    }
                    Err(e) => {
                        eprintln!("[KeyFlow Engine] Parse error: {}", e);
                        let response = RpcResponse::error(0, e);
                        let json = serialize_response(&response);
                        let mut guard = engine.shared_stdout.lock().unwrap();
                        let _ = guard.write_all(json.as_bytes());
                        let _ = guard.flush();
                    }
                }
            }
            Err(e) => {
                eprintln!("[KeyFlow Engine] Failed to read stdin: {}", e);
                break;
            }
        }
    }

    // Clean up: no macro may keep typing without a user interface
    engine.emergency_stop();
    if let Ok(mut mgr) = engine.trigger_manager.lock() {
        mgr.stop();
    }

    let elapsed = start.elapsed();
    eprintln!(
        "[KeyFlow Engine] Shutting down after {:.1}s",
        elapsed.as_secs_f64()
    );
}

#[cfg(test)]
mod engine_tests;
