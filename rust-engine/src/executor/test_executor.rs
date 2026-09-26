/// Test Executor - Sandbox and Live observation modes
///
/// In sandbox mode: actions are logged but NOT executed on the real system.
/// In live mode: actions execute for real AND are logged.
///
/// Both modes emit test_action events via IPC for the Test Window to display.

use super::{Action, MacroDefinition, MacroVariable, ExecError, emit_event};
use super::{get_str, get_i64, get_str_array};
use std::collections::HashMap;
use std::io::Write;
use std::time::Instant;
use serde_json::json;

#[derive(Debug, Clone, PartialEq)]
pub enum TestMode {
    Sandbox,  // Intercept: log but don't execute
    Live,     // Observe: execute and log
}

/// Execute a macro in test mode, emitting detailed events for each action.
pub fn test_execute_macro(
    macro_def: &MacroDefinition,
    stdout: &mut impl Write,
    mode: &TestMode,
) -> Result<(), String> {
    let mode_str = match mode {
        TestMode::Sandbox => "sandbox",
        TestMode::Live => "live",
    };

    eprintln!("[TestExecutor] Running macro '{}' in {} mode ({} actions)",
        macro_def.name, mode_str, macro_def.actions.len());

    let mut vars: HashMap<String, String> = HashMap::new();
    for v in &macro_def.variables {
        vars.insert(v.name.clone(), v.value.clone());
    }

    emit_event(stdout, "test_started", json!({
        "macro_id": macro_def.id,
        "macro_name": macro_def.name,
        "mode": mode_str,
        "action_count": macro_def.actions.len(),
    }));

    let start = Instant::now();
    let mut action_index: usize = 0;

    let result = test_execute_action_list(
        &macro_def.actions,
        &mut vars,
        stdout,
        mode,
        &start,
        &mut action_index,
    );

    let elapsed = start.elapsed().as_millis() as u64;

    match &result {
        Ok(_) => {
            emit_event(stdout, "test_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "total_ms": elapsed,
                "action_count": action_index,
            }));
            Ok(())
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "test_finished", json!({
                "macro_id": macro_def.id,
                "success": true,
                "cancelled": true,
                "total_ms": elapsed,
            }));
            Ok(())
        }
        Err(ExecError::Break) | Err(ExecError::Continue) => {
            emit_event(stdout, "test_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": "Break/Continue used outside of loop",
                "total_ms": elapsed,
            }));
            Err("Break/Continue used outside of loop".to_string())
        }
        Err(ExecError::ActionError(e)) => {
            emit_event(stdout, "test_finished", json!({
                "macro_id": macro_def.id,
                "success": false,
                "error": e,
                "total_ms": elapsed,
            }));
            Err(e.clone())
        }
    }
}

fn test_execute_action_list(
    actions: &[Action],
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    mode: &TestMode,
    start: &Instant,
    index: &mut usize,
) -> Result<(), ExecError> {
    for action in actions {
        test_execute_action(action, vars, stdout, mode, start, index)?;
    }
    Ok(())
}

fn test_execute_action(
    action: &Action,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    mode: &TestMode,
    start: &Instant,
    index: &mut usize,
) -> Result<(), ExecError> {
    *index += 1;
    let action_start = Instant::now();
    let elapsed_from_start = start.elapsed().as_millis() as u64;

    // Describe what this action will do
    let description = describe_action(action);

    // Emit the "about to execute" event
    emit_event(stdout, "test_action", json!({
        "index": *index,
        "action_id": action.id,
        "action_type": action.action_type,
        "description": description,
        "timestamp_ms": elapsed_from_start,
        "mode": if *mode == TestMode::Sandbox { "sandbox" } else { "live" },
    }));

    let result = match mode {
        TestMode::Sandbox => {
            // In sandbox mode, simulate control flow but don't execute real actions
            sandbox_dispatch(action, vars, stdout, mode, start, index)
        }
        TestMode::Live => {
            // In live mode, execute for real
            {
                let ps = std::sync::Arc::new(super::prompt_state::PromptState::new());
                super::dispatch_action(action, vars, stdout, &ps)
            }
        }
    };

    let action_ms = action_start.elapsed().as_millis() as u64;

    match &result {
        Ok(_) => {
            emit_event(stdout, "test_action_result", json!({
                "index": *index,
                "action_id": action.id,
                "action_type": action.action_type,
                "status": "success",
                "duration_ms": action_ms,
                "description": description,
            }));
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "test_action_result", json!({
                "index": *index,
                "action_id": action.id,
                "status": "cancelled",
                "duration_ms": action_ms,
            }));
        }
        Err(ExecError::ActionError(e)) => {
            emit_event(stdout, "test_action_result", json!({
                "index": *index,
                "action_id": action.id,
                "action_type": action.action_type,
                "status": "error",
                "error": e,
                "duration_ms": action_ms,
                "description": description,
            }));
        }
        Err(ExecError::Break) | Err(ExecError::Continue) => {
            // Propagate break/continue upward to be caught by loop handlers
        }
    }

    result
}

/// In sandbox mode, handle control flow but skip real action execution.
fn sandbox_dispatch(
    action: &Action,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    mode: &TestMode,
    start: &Instant,
    index: &mut usize,
) -> Result<(), ExecError> {
    let map_err = |e: String| ExecError::ActionError(e);

    match action.action_type.as_str() {
        // Control flow still works in sandbox mode
        "if_then_else" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(json!({"type": "true"}));
            let result = super::actions::control_flow::evaluate_condition(&condition, vars)
                .map_err(map_err)?;
            if result {
                test_execute_action_list(&action.then_actions, vars, stdout, mode, start, index)?;
            } else {
                test_execute_action_list(&action.else_actions, vars, stdout, mode, start, index)?;
            }
            Ok(())
        }
        "repeat" => {
            let count = get_i64(&action.params, "count", 1) as u64;
            let var_name = get_str(&action.params, "variable", "");
            for i in 0..count {
                if !var_name.is_empty() {
                    vars.insert(var_name.to_string(), (i + 1).to_string());
                }
                test_execute_action_list(&action.children, vars, stdout, mode, start, index)?;
            }
            Ok(())
        }
        "group" => {
            test_execute_action_list(&action.children, vars, stdout, mode, start, index)
        }
        "try_catch" => {
            match test_execute_action_list(&action.children, vars, stdout, mode, start, index) {
                Ok(_) => Ok(()),
                Err(ExecError::Cancelled) => Err(ExecError::Cancelled),
                Err(ExecError::Break) => Err(ExecError::Break),
                Err(ExecError::Continue) => Err(ExecError::Continue),
                Err(ExecError::ActionError(e)) => {
                    vars.insert("__error".to_string(), e);
                    test_execute_action_list(&action.else_actions, vars, stdout, mode, start, index)?;
                    Ok(())
                }
            }
        }
        "cancel_macro" => Err(ExecError::Cancelled),
        "comment" => Ok(()),

        // Variable actions still execute in sandbox (they don't affect the real system)
        "set_variable" => {
            let name = get_str(&action.params, "variable", "");
            let value = get_str(&action.params, "value", "");
            super::actions::variables::set_variable(vars, name, value).map_err(map_err)
        }
        "set_variable_calc" => {
            let name = get_str(&action.params, "variable", "");
            let expression = get_str(&action.params, "expression", "");
            super::actions::variables::set_variable_calc(vars, name, expression).map_err(map_err)
        }

        // Pause still applies (to maintain timing behavior)
        "pause" => {
            let duration = get_i64(&action.params, "duration", 1000) as u64;
            std::thread::sleep(std::time::Duration::from_millis(duration));
            Ok(())
        }

        // All other actions: intercepted, not executed
        _ => {
            eprintln!("[TestExecutor/Sandbox] Intercepted: {} ({})", action.action_type, action.id);
            Ok(())
        }
    }
}

/// Generate a human-readable description of what an action does.
fn describe_action(action: &Action) -> String {
    match action.action_type.as_str() {
        "type_text" => format!("Type \"{}\"", get_str(&action.params, "text", "")),
        "type_keystroke" => {
            let key = get_str(&action.params, "key", "?");
            let mods = get_str_array(&action.params, "modifiers");
            if mods.is_empty() {
                format!("Press {}", key)
            } else {
                format!("Press {}+{}", mods.join("+"), key)
            }
        }
        "move_click_mouse" => {
            let x = get_i64(&action.params, "x", 0);
            let y = get_i64(&action.params, "y", 0);
            let btn = get_str(&action.params, "button", "left");
            let ct = get_str(&action.params, "clickType", "single");
            format!("{} {} click at ({}, {})", ct, btn, x, y)
        }
        "scroll_wheel" => {
            let amt = get_i64(&action.params, "amount", 3);
            format!("Scroll wheel {}", amt)
        }
        "copy" => "Copy (Ctrl+C)".to_string(),
        "cut" => "Cut (Ctrl+X)".to_string(),
        "paste" => "Paste (Ctrl+V)".to_string(),
        "set_clipboard_text" => {
            let text = get_str(&action.params, "text", "");
            let preview = if text.len() > 40 { &text[..40] } else { text };
            format!("Set clipboard to \"{}\"", preview)
        }
        "pause" => {
            let ms = get_i64(&action.params, "duration", 1000);
            format!("Pause {}ms", ms)
        }
        "if_then_else" => "If/Then/Else condition".to_string(),
        "repeat" => format!("Repeat {} times", get_i64(&action.params, "count", 1)),
        "for_each" => "For Each iteration".to_string(),
        "while_loop" => "While loop".to_string(),
        "until_loop" => "Until loop".to_string(),
        "try_catch" => "Try/Catch block".to_string(),
        "comment" => format!("Comment: {}", get_str(&action.params, "text", "")),
        "group" => format!("Group: {}", get_str(&action.params, "name", "")),
        "set_variable" => format!("Set {} = \"{}\"",
            get_str(&action.params, "variable", "?"),
            get_str(&action.params, "value", "")),
        "set_variable_calc" => format!("Calculate {} = {}",
            get_str(&action.params, "variable", "?"),
            get_str(&action.params, "expression", "")),
        "open_file" => format!("Open \"{}\"", get_str(&action.params, "path", "")),
        "open_url" => format!("Open URL \"{}\"", get_str(&action.params, "url", "")),
        "execute_shell_script" => "Execute shell script".to_string(),
        "execute_javascript" => "Execute JavaScript".to_string(),
        "system_notification" => format!("Notify: {}", get_str(&action.params, "title", "")),
        "alert" => format!("Alert: {}", get_str(&action.params, "title", "")),
        "beep" => "Beep".to_string(),
        "speak_text" => format!("Speak \"{}\"", get_str(&action.params, "text", "")),
        "activate_app" => format!("Activate {}", get_str(&action.params, "appName", "")),
        "quit_app" => format!("Quit {}", get_str(&action.params, "appName", "")),
        "set_volume" => format!("Set volume to {}", get_i64(&action.params, "level", 50)),
        "cancel_macro" => "Cancel macro".to_string(),
        other => format!("{}", other),
    }
}
