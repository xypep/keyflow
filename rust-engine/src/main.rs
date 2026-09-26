mod ipc;
mod input;
mod executor;
mod triggers;
mod windows;
mod recorder;
mod nn_engine;

use ipc::{parse_request, serialize_response, RpcResponse};
use triggers::TriggerManager;
use executor::debug_executor::{DebugState, DebugCommand};
use executor::test_executor::TestMode;
use executor::prompt_state::PromptState;
use recorder::RecorderState;
use nn_engine::AgentState;
use serde_json::json;
use std::io::{self, BufRead, Write};
use std::sync::{Arc, Mutex};
use std::sync::atomic::Ordering;
use std::time::Instant;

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

fn handle_request(
    method: &str,
    params: Option<&serde_json::Value>,
    id: u64,
    shared_stdout: &SharedWriter,
    trigger_manager: &Arc<Mutex<TriggerManager>>,
    debug_state: &Arc<DebugState>,
    prompt_state: &Arc<PromptState>,
    recorder_state: &Arc<RecorderState>,
    agent_state: &Arc<AgentState>,
) -> RpcResponse {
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

        "execute_macro" => {
            let macro_json = match params {
                Some(p) => p.get("macro").unwrap_or(p),
                None => return RpcResponse::error(id, "Missing macro parameter".to_string()),
            };

            match serde_json::from_value::<executor::MacroDefinition>(macro_json.clone()) {
                Ok(macro_def) => {
                    // Use MutexWriter to avoid holding stdout lock for the entire execution.
                    // This allows the stdin loop to write RPC responses (e.g. prompt_response)
                    // while the executor is running and potentially waiting on a prompt.
                    let mut mw = MutexWriter::new(shared_stdout);
                    match executor::execute_macro(&macro_def, &mut mw, &prompt_state) {
                        Ok(_) => RpcResponse::success(id, json!({
                            "success": true,
                            "macro_id": macro_def.id,
                        })),
                        Err(e) => RpcResponse::error(id, format!("Execution failed: {}", e)),
                    }
                }
                Err(e) => RpcResponse::error(id, format!("Failed to parse macro: {}", e)),
            }
        }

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

        "unregister_triggers" => {
            let macro_id = params
                .and_then(|p| p.get("macro_id"))
                .and_then(|v| v.as_str());

            match macro_id {
                Some(mid) => {
                    match trigger_manager.lock() {
                        Ok(mut mgr) => {
                            mgr.unregister_macro(mid);
                            RpcResponse::success(id, json!({ "success": true }))
                        }
                        Err(e) => RpcResponse::error(id, format!("Lock error: {}", e)),
                    }
                }
                None => RpcResponse::error(id, "Missing macro_id parameter".to_string()),
            }
        }

        "debug_macro" => {
            let macro_json = match params {
                Some(p) => p.get("macro").unwrap_or(p),
                None => return RpcResponse::error(id, "Missing macro parameter".to_string()),
            };

            match serde_json::from_value::<executor::MacroDefinition>(macro_json.clone()) {
                Ok(macro_def) => {
                    debug_state.running.store(true, std::sync::atomic::Ordering::Relaxed);
                    let ds = Arc::clone(debug_state);
                    let writer = Arc::clone(shared_stdout);
                    let macro_id = macro_def.id.clone();

                    // Spawn debug execution on a separate thread so the stdin
                    // loop can continue processing debug_step/continue/stop.
                    // MutexWriter locks per-write, avoiding deadlock.
                    std::thread::spawn(move || {
                        let mut mw = MutexWriter(writer);
                        match executor::debug_executor::debug_execute_macro(&macro_def, &mut mw, &ds) {
                            Ok(_) => eprintln!("[DebugExecutor] Finished debug of '{}'", macro_def.name),
                            Err(e) => eprintln!("[DebugExecutor] Debug failed: {}", e),
                        }
                    });

                    RpcResponse::success(id, json!({
                        "success": true,
                        "macro_id": macro_id,
                        "async": true,
                    }))
                }
                Err(e) => RpcResponse::error(id, format!("Failed to parse macro: {}", e)),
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
            debug_state.running.store(false, std::sync::atomic::Ordering::Relaxed);
            debug_state.send_command(DebugCommand::Stop);
            RpcResponse::success(id, json!({ "success": true }))
        }

        "test_macro" => {
            let macro_json = match params {
                Some(p) => p.get("macro").unwrap_or(p),
                None => return RpcResponse::error(id, "Missing macro parameter".to_string()),
            };
            let mode_str = params
                .and_then(|p| p.get("mode"))
                .and_then(|v| v.as_str())
                .unwrap_or("sandbox");
            let mode = if mode_str == "live" { TestMode::Live } else { TestMode::Sandbox };

            match serde_json::from_value::<executor::MacroDefinition>(macro_json.clone()) {
                Ok(macro_def) => {
                    let mut mw = MutexWriter::new(shared_stdout);
                    match executor::test_executor::test_execute_macro(&macro_def, &mut mw, &mode) {
                        Ok(_) => RpcResponse::success(id, json!({
                            "success": true,
                            "macro_id": macro_def.id,
                        })),
                        Err(e) => RpcResponse::error(id, format!("Test execution failed: {}", e)),
                    }
                }
                Err(e) => RpcResponse::error(id, format!("Failed to parse macro: {}", e)),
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

            prompt_state.send_response(value, cancelled);
            RpcResponse::success(id, json!({ "success": true }))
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
                            // Store pipeline and start training thread
                            {
                                let mut pl = agent_state.pipeline.lock().unwrap();
                                *pl = Some(pipeline);
                            }
                            *agent_state.metrics.lock().unwrap() = nn_engine::AgentMetrics::default();
                            agent_state.running.store(true, Ordering::Relaxed);
                            agent_state.paused.store(false, Ordering::Relaxed);

                            let as_clone = Arc::clone(agent_state);
                            let writer = Arc::clone(shared_stdout);
                            std::thread::spawn(move || {
                                let mw = MutexWriter(writer);
                                nn_engine::training::run_agent_loop(as_clone, Box::new(mw));
                            });

                            RpcResponse::success(id, json!({
                                "success": true,
                                "status": "started",
                            }))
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
            // Wait briefly for training thread to exit
            std::thread::sleep(std::time::Duration::from_millis(100));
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

    // Initialize the trigger manager, debug state, prompt state, and recorder state
    let trigger_manager = Arc::new(Mutex::new(TriggerManager::new()));
    let debug_state = Arc::new(DebugState::new());
    let prompt_state = Arc::new(PromptState::new());
    let recorder_state = Arc::new(RecorderState::new());

    // Initialize NN agent state
    let agent_state = Arc::new(AgentState::new());

    // Single shared stdout writer for all threads (triggers, debug, execution, etc.)
    let shared_stdout: SharedWriter = Arc::new(Mutex::new(Box::new(io::stdout())));

    // Start the trigger manager with a clone of the shared writer
    if let Ok(mut mgr) = trigger_manager.lock() {
        mgr.start(Arc::clone(&shared_stdout));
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
                            "[KeyFlow Engine] Request #{}: {} (params: {:?})",
                            request.id, request.method, request.params
                        );

                        let response = handle_request(
                            &request.method,
                            request.params.as_ref(),
                            request.id,
                            &shared_stdout,
                            &trigger_manager,
                            &debug_state,
                            &prompt_state,
                            &recorder_state,
                            &agent_state,
                        );

                        let json = serialize_response(&response);
                        let mut guard = shared_stdout.lock().unwrap();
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
                        let mut guard = shared_stdout.lock().unwrap();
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

    // Clean up
    if let Ok(mut mgr) = trigger_manager.lock() {
        mgr.stop();
    }

    // Stop agent if running
    agent_state.stop();

    let elapsed = start.elapsed();
    eprintln!(
        "[KeyFlow Engine] Shutting down after {:.1}s",
        elapsed.as_secs_f64()
    );
}
