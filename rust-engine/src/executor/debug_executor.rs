use std::collections::HashMap;
use std::sync::{Arc, Mutex, Condvar};
use std::sync::atomic::{AtomicBool, Ordering};

use serde_json::json;
use crate::events::Events;
use super::{Action, MacroDefinition, ExecError, dispatch_action};
use super::prompt_state::PromptState;
use super::runner::RunOutcome;
use super::{template, TokenScope};
use crate::cancel;
use std::time::Duration;

/// Debug commands from the user interface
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

    /// Forget what is left of an earlier session
    pub fn reset(&self) {
        *self.command.lock().unwrap() = None;
        self.running.store(true, Ordering::SeqCst);
    }

    /// Wait for a debug command (called from executor thread)
    fn wait_for_command(&self) -> DebugCommand {
        let mut guard = self.command.lock().unwrap();
        loop {
            if !self.running.load(Ordering::SeqCst) || cancel::is_cancelled() {
                return DebugCommand::Stop;
            }
            if let Some(command) = guard.take() {
                return command;
            }
            // Wakes up regularly to look at the cancel flag
            guard = self.cvar.wait_timeout(guard, Duration::from_millis(50)).unwrap().0;
        }
    }
}

/// Execute a macro in debug mode (step-by-step)
pub fn debug_execute_macro(
    macro_def: &MacroDefinition,
    events: &Events,
    debug_state: &Arc<DebugState>,
    prompt_state: &Arc<PromptState>,
) -> RunOutcome {
    let _token = TokenScope::enter(macro_def);
    eprintln!("[DebugExecutor] Starting debug of '{}' ({} actions)", macro_def.name, macro_def.actions.len());

    let mut vars: HashMap<String, String> = HashMap::new();
    for v in &macro_def.variables {
        vars.insert(v.name.clone(), v.value.clone());
    }

    // Emit initial debug state
    events.emit("debug_started", json!({
        "macro_id": macro_def.id,
        "total_actions": macro_def.actions.len(),
    }));

    let mut continuing = false;

    match debug_action_list(&macro_def.actions, &mut vars, events, debug_state, &mut continuing, prompt_state) {
        Ok(_) => {
            events.emit("debug_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "variables": vars_to_json(&vars),
            }));
            RunOutcome::Completed
        }
        Err(ExecError::Cancelled) => {
            events.emit("debug_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "cancelled": true,
                "variables": vars_to_json(&vars),
            }));
            RunOutcome::Cancelled
        }
        Err(ExecError::Break | ExecError::Continue | ExecError::Retry) => {
            events.emit("debug_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": "Break/Continue used outside of loop",
                "variables": vars_to_json(&vars),
            }));
            RunOutcome::Failed("Break/Continue used outside of loop".to_string())
        }
        Err(ExecError::ActionError(e)) => {
            events.emit("debug_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": e,
                "variables": vars_to_json(&vars),
            }));
            RunOutcome::Failed(e)
        }
    }
}

/// Execute a list of actions in debug mode
fn debug_action_list(
    actions: &[Action],
    vars: &mut HashMap<String, String>,
    events: &Events,
    debug_state: &Arc<DebugState>,
    continuing: &mut bool,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    super::check_cancelled()?;
    for (index, action) in actions.iter().enumerate() {
        debug_action(action, index, vars, events, debug_state, continuing, prompt_state)?;
    }
    Ok(())
}

/// Execute a single action in debug mode with pause
fn debug_action(
    action: &Action,
    index: usize,
    vars: &mut HashMap<String, String>,
    events: &Events,
    debug_state: &Arc<DebugState>,
    continuing: &mut bool,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    // Emit pause event — show which action is about to execute
    events.emit("debug_paused", json!({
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
    events.emit("debug_action_executing", json!({
        "action_id": action.id,
        "action_type": action.action_type,
    }));

    let start = std::time::Instant::now();

    // Handle control flow actions with debug support
    let result = match action.action_type.as_str() {
        "if_then_else" | "repeat" | "while_loop" | "until_loop" | "for_each"
        | "try_catch" | "group" | "switch_case" => {
            let params = template::resolve_params(&action.action_type, &action.params, vars);
            super::run_block(action, &params, vars, &mut |list, vars| {
                debug_action_list(list, vars, events, debug_state, continuing, prompt_state)
            })
        }
        _ => {
            dispatch_action(action, vars, events, prompt_state)
        }
    };

    let elapsed_ms = start.elapsed().as_millis() as u64;

    match &result {
        Ok(_) => {
            events.emit("debug_action_completed", json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "duration_ms": elapsed_ms,
                "variables": vars_to_json(vars),
            }));
        }
        Err(ExecError::Cancelled) => {
            events.emit("debug_action_completed", json!({
                "action_id": action.id,
                "cancelled": true,
            }));
        }
        Err(ExecError::ActionError(e)) => {
            events.emit("debug_action_error", json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "error": e,
                "duration_ms": elapsed_ms,
                "variables": vars_to_json(vars),
            }));
        }
        Err(ExecError::Break | ExecError::Continue | ExecError::Retry) => {
            // Propagate break/continue upward to be caught by loop handlers
        }
    }

    result
}

fn vars_to_json(vars: &HashMap<String, String>) -> serde_json::Value {
    let map: serde_json::Map<String, serde_json::Value> = vars.iter()
        .map(|(k, v)| (k.clone(), json!(v)))
        .collect();
    serde_json::Value::Object(map)
}
