use std::collections::HashMap;
use std::io::Write;
use std::sync::{Arc, Mutex, Condvar};
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::json;
use crate::ipc::{RpcEvent, serialize_event};
use super::{Action, MacroDefinition, ExecError, dispatch_action};
use super::prompt_state::PromptState;

/// Debug commands from Electron
#[derive(Debug, Clone, PartialEq)]
pub enum DebugCommand {
    StepOver,
    Continue,
    Stop,
}

/// Shared debug state between the main IPC thread and the executor thread
pub struct DebugState {
    pub command: Mutex<Option<DebugCommand>>,
    pub cvar: Condvar,
    pub running: AtomicBool,
}

impl DebugState {
    pub fn new() -> Self {
        Self {
            command: Mutex::new(None),
            cvar: Condvar::new(),
            running: AtomicBool::new(true),
        }
    }

    /// Send a debug command (called from IPC thread)
    pub fn send_command(&self, cmd: DebugCommand) {
        let mut guard = self.command.lock().unwrap();
        *guard = Some(cmd);
        self.cvar.notify_one();
    }

    /// Wait for a debug command (called from executor thread)
    fn wait_for_command(&self) -> DebugCommand {
        let mut guard = self.command.lock().unwrap();
        while guard.is_none() {
            if !self.running.load(Ordering::Relaxed) {
                return DebugCommand::Stop;
            }
            guard = self.cvar.wait(guard).unwrap();
        }
        guard.take().unwrap()
    }
}

/// Execute a macro in debug mode (step-by-step)
pub fn debug_execute_macro(
    macro_def: &MacroDefinition,
    stdout: &mut impl Write,
    debug_state: &Arc<DebugState>,
) -> Result<(), String> {
    eprintln!("[DebugExecutor] Starting debug of '{}' ({} actions)", macro_def.name, macro_def.actions.len());

    let mut vars: HashMap<String, String> = HashMap::new();
    for v in &macro_def.variables {
        vars.insert(v.name.clone(), v.value.clone());
    }

    // Debug mode uses a standalone prompt state (prompts will block until
    // the main IPC thread's prompt_response handler unblocks them)
    let prompt_state = Arc::new(PromptState::new());

    // Emit initial debug state
    emit_event(stdout, "debug_started", json!({
        "macro_id": macro_def.id,
        "total_actions": macro_def.actions.len(),
    }));

    let mut continuing = false;

    match debug_action_list(&macro_def.actions, &mut vars, stdout, debug_state, &mut continuing, &prompt_state) {
        Ok(_) => {
            emit_event(stdout, "debug_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "variables": vars_to_json(&vars),
            }));
            Ok(())
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "debug_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "cancelled": true,
                "variables": vars_to_json(&vars),
            }));
            Ok(())
        }
        Err(ExecError::Break) | Err(ExecError::Continue) => {
            emit_event(stdout, "debug_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": "Break/Continue used outside of loop",
                "variables": vars_to_json(&vars),
            }));
            Err("Break/Continue used outside of loop".to_string())
        }
        Err(ExecError::ActionError(e)) => {
            emit_event(stdout, "debug_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": e,
                "variables": vars_to_json(&vars),
            }));
            Err(e)
        }
    }
}

/// Execute a list of actions in debug mode
fn debug_action_list(
    actions: &[Action],
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    debug_state: &Arc<DebugState>,
    continuing: &mut bool,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    for (index, action) in actions.iter().enumerate() {
        debug_action(action, index, vars, stdout, debug_state, continuing, prompt_state)?;
    }
    Ok(())
}

/// Execute a single action in debug mode with pause
fn debug_action(
    action: &Action,
    index: usize,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    debug_state: &Arc<DebugState>,
    continuing: &mut bool,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    // Emit pause event — show which action is about to execute
    emit_event(stdout, "debug_paused", json!({
        "action_id": action.id,
        "action_type": action.action_type,
        "action_index": index,
        "variables": vars_to_json(vars),
    }));

    // If not in "continue" mode, wait for user command
    if !*continuing {
        let cmd = debug_state.wait_for_command();
        match cmd {
            DebugCommand::StepOver => { /* execute this action */ }
            DebugCommand::Continue => {
                *continuing = true; /* run remaining without pausing */
            }
            DebugCommand::Stop => {
                return Err(ExecError::Cancelled);
            }
        }
    }

    // Execute the action
    emit_event(stdout, "debug_action_executing", json!({
        "action_id": action.id,
        "action_type": action.action_type,
    }));

    let start = std::time::Instant::now();

    // Handle control flow actions with debug support
    let result = match action.action_type.as_str() {
        "if_then_else" | "repeat" | "while_loop" | "until_loop" | "for_each"
        | "try_catch" | "group" | "switch_case" => {
            debug_control_flow(action, vars, stdout, debug_state, continuing, prompt_state)
        }
        _ => {
            dispatch_action(action, vars, stdout, prompt_state)
        }
    };

    let elapsed_ms = start.elapsed().as_millis() as u64;

    match &result {
        Ok(_) => {
            emit_event(stdout, "debug_action_completed", json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "duration_ms": elapsed_ms,
                "variables": vars_to_json(vars),
            }));
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "debug_action_completed", json!({
                "action_id": action.id,
                "cancelled": true,
            }));
        }
        Err(ExecError::ActionError(e)) => {
            emit_event(stdout, "debug_action_error", json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "error": e,
                "duration_ms": elapsed_ms,
                "variables": vars_to_json(vars),
            }));
        }
        Err(ExecError::Break) | Err(ExecError::Continue) => {
            // Propagate break/continue upward to be caught by loop handlers
        }
    }

    result
}

/// Handle control flow actions in debug mode (recurse into children)
fn debug_control_flow(
    action: &Action,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    debug_state: &Arc<DebugState>,
    continuing: &mut bool,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    let map_err = |e: String| ExecError::ActionError(e);

    match action.action_type.as_str() {
        "if_then_else" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(json!({"type": "true"}));
            let result = super::actions::control_flow::evaluate_condition(&condition, vars)
                .map_err(map_err)?;
            if result {
                debug_action_list(&action.then_actions, vars, stdout, debug_state, continuing, prompt_state)?;
            } else {
                debug_action_list(&action.else_actions, vars, stdout, debug_state, continuing, prompt_state)?;
            }
            Ok(())
        }
        "repeat" => {
            let count = super::get_i64(&action.params, "count", 1) as u64;
            let var_name = super::get_str(&action.params, "variable", "");
            for i in 0..count {
                if !var_name.is_empty() {
                    vars.insert(var_name.to_string(), (i + 1).to_string());
                }
                debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state)?;
            }
            Ok(())
        }
        "while_loop" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(json!({"type": "true"}));
            let max_iter = super::get_i64(&action.params, "maxIterations", 100) as u64;
            let mut iter = 0;
            while iter < max_iter {
                let result = super::actions::control_flow::evaluate_condition(&condition, vars)
                    .map_err(map_err)?;
                if !result { break; }
                debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state)?;
                iter += 1;
            }
            Ok(())
        }
        "until_loop" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(json!({"type": "true"}));
            let max_iter = super::get_i64(&action.params, "maxIterations", 100) as u64;
            let mut iter = 0;
            loop {
                debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state)?;
                iter += 1;
                let result = super::actions::control_flow::evaluate_condition(&condition, vars)
                    .map_err(map_err)?;
                if result || iter >= max_iter { break; }
            }
            Ok(())
        }
        "for_each" => {
            let source = super::get_str(&action.params, "source", "lines");
            let value = super::get_str(&action.params, "value", "");
            let var_name = super::get_str(&action.params, "variable", "item");
            let items = super::actions::control_flow::get_for_each_items(source, value)
                .map_err(map_err)?;
            for item in &items {
                vars.insert(var_name.to_string(), item.clone());
                debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state)?;
            }
            Ok(())
        }
        "try_catch" => {
            match debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state) {
                Ok(_) => Ok(()),
                Err(ExecError::Cancelled) => Err(ExecError::Cancelled),
                Err(ExecError::Break) => Err(ExecError::Break),
                Err(ExecError::Continue) => Err(ExecError::Continue),
                Err(ExecError::ActionError(e)) => {
                    vars.insert("__error".to_string(), e);
                    debug_action_list(&action.else_actions, vars, stdout, debug_state, continuing, prompt_state)?;
                    Ok(())
                }
            }
        }
        "group" => {
            debug_action_list(&action.children, vars, stdout, debug_state, continuing, prompt_state)
        }
        "switch_case" => {
            let var_name = super::get_str(&action.params, "variable", "");
            let var_val = vars.get(var_name).cloned().unwrap_or_default();
            let cases = action.params.get("cases")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            for (i, case) in cases.iter().enumerate() {
                let case_value = case.get("value").and_then(|v| v.as_str()).unwrap_or("");
                if case_value == var_val || (case_value.is_empty() && i == cases.len() - 1) {
                    if i < action.children.len() {
                        debug_action(&action.children[i], i, vars, stdout, debug_state, continuing, prompt_state)?;
                    }
                    break;
                }
            }
            Ok(())
        }
        _ => dispatch_action(action, vars, stdout, prompt_state),
    }
}

fn vars_to_json(vars: &HashMap<String, String>) -> serde_json::Value {
    let map: serde_json::Map<String, serde_json::Value> = vars.iter()
        .map(|(k, v)| (k.clone(), json!(v)))
        .collect();
    serde_json::Value::Object(map)
}

fn emit_event(stdout: &mut impl Write, event_name: &str, data: serde_json::Value) {
    let event = RpcEvent {
        event: event_name.to_string(),
        data,
    };
    let json = serialize_event(&event);
    let _ = stdout.write_all(json.as_bytes());
    let _ = stdout.flush();
}
