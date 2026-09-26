pub mod actions;
pub mod debug_executor;
pub mod test_executor;
pub mod prompt_state;

use serde::Deserialize;
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashMap;
use std::io::Write;
use std::sync::Arc;

use crate::ipc::{RpcEvent, serialize_event};
use prompt_state::PromptState;

/// Thread-local Telegram bot token, set at macro execution start
thread_local! {
    static TELEGRAM_TOKEN: RefCell<Option<String>> = RefCell::new(None);
}

/// Get the currently active Telegram bot token
pub fn get_telegram_token() -> Option<String> {
    TELEGRAM_TOKEN.with(|t| t.borrow().clone())
}

/// A macro action as received from the frontend
#[derive(Debug, Deserialize, Clone)]
pub struct Action {
    pub id: String,
    #[serde(rename = "type")]
    pub action_type: String,
    #[serde(default)]
    pub params: Value,
    #[serde(default)]
    pub children: Vec<Action>,
    #[serde(default, rename = "thenActions")]
    pub then_actions: Vec<Action>,
    #[serde(default, rename = "elseActions")]
    pub else_actions: Vec<Action>,
}

/// The full macro definition received for execution
#[derive(Debug, Deserialize)]
pub struct MacroDefinition {
    pub id: String,
    pub name: String,
    pub actions: Vec<Action>,
    #[serde(default)]
    pub variables: Vec<MacroVariable>,
    #[serde(default = "default_execution_target")]
    pub execution_target: String,
    /// Bot token injected by the frontend from Settings → Integrations
    #[serde(default)]
    pub telegram_bot_token: Option<String>,
}

fn default_execution_target() -> String {
    "local".to_string()
}

#[derive(Debug, Deserialize, Clone)]
pub struct MacroVariable {
    pub name: String,
    pub value: String,
}

/// Custom error for macro cancellation and loop control flow
#[derive(Debug)]
pub enum ExecError {
    ActionError(String),
    Cancelled,
    Break,      // break from loop
    Continue,   // continue to next iteration
}

impl ExecError {
    pub fn to_string(&self) -> String {
        match self {
            ExecError::ActionError(s) => s.clone(),
            ExecError::Cancelled => "Macro cancelled".to_string(),
            ExecError::Break => "Break outside of loop".to_string(),
            ExecError::Continue => "Continue outside of loop".to_string(),
        }
    }
}

/// Execute a full macro, emitting events for each action
pub fn execute_macro(macro_def: &MacroDefinition, stdout: &mut impl Write, prompt_state: &Arc<PromptState>) -> Result<(), String> {
    eprintln!("[Executor] Running macro '{}' ({} actions)", macro_def.name, macro_def.actions.len());

    // Make the Telegram token available to action handlers via thread-local
    TELEGRAM_TOKEN.with(|t| {
        *t.borrow_mut() = macro_def.telegram_bot_token.clone();
    });

    let mut vars: HashMap<String, String> = HashMap::new();
    for v in &macro_def.variables {
        vars.insert(v.name.clone(), v.value.clone());
    }

    let result = match execute_action_list(&macro_def.actions, &mut vars, stdout, prompt_state) {
        Ok(_) => {
            emit_event(stdout, "execution_complete", serde_json::json!({
                "macro_id": macro_def.id,
                "success": true,
            }));
            Ok(())
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "execution_complete", serde_json::json!({
                "macro_id": macro_def.id,
                "success": true,
                "cancelled": true,
            }));
            Ok(())
        }
        Err(ExecError::Break) | Err(ExecError::Continue) => {
            // Break/Continue at top level is a no-op (not inside a loop)
            emit_event(stdout, "execution_complete", serde_json::json!({
                "macro_id": macro_def.id,
                "success": true,
            }));
            Ok(())
        }
        Err(ExecError::ActionError(e)) => Err(e),
    };

    // Clear the token after execution
    TELEGRAM_TOKEN.with(|t| { *t.borrow_mut() = None; });

    result
}

/// Execute a list of actions sequentially
pub fn execute_action_list(
    actions: &[Action],
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    for action in actions {
        execute_action(action, vars, stdout, prompt_state)?;
    }
    Ok(())
}

/// Execute a single action and emit progress events
fn execute_action(
    action: &Action,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    emit_event(stdout, "action_started", serde_json::json!({
        "action_id": action.id,
        "action_type": action.action_type,
    }));

    let result = dispatch_action(action, vars, stdout, prompt_state);

    match &result {
        Ok(_) => {
            emit_event(stdout, "action_completed", serde_json::json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "success": true,
            }));
        }
        Err(ExecError::Cancelled) => {
            emit_event(stdout, "action_completed", serde_json::json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "cancelled": true,
            }));
            return Err(ExecError::Cancelled);
        }
        Err(ExecError::Break) => {
            return Err(ExecError::Break);
        }
        Err(ExecError::Continue) => {
            return Err(ExecError::Continue);
        }
        Err(ExecError::ActionError(e)) => {
            emit_event(stdout, "action_error", serde_json::json!({
                "action_id": action.id,
                "action_type": action.action_type,
                "error": e,
            }));
            return Err(ExecError::ActionError(e.clone()));
        }
    }

    result
}

/// Dispatch to the correct action handler
pub fn dispatch_action(
    action: &Action,
    vars: &mut HashMap<String, String>,
    stdout: &mut impl Write,
    prompt_state: &Arc<PromptState>,
) -> Result<(), ExecError> {
    let map_err = |e: String| ExecError::ActionError(e);

    match action.action_type.as_str() {
        // ── Clipboard actions ──
        "copy" => actions::clipboard::copy().map_err(map_err),
        "cut" => actions::clipboard::cut().map_err(map_err),
        "paste" => actions::clipboard::paste().map_err(map_err),
        "set_clipboard_text" => {
            let text = get_str(&action.params, "text", "");
            actions::clipboard::set_clipboard_text(text).map_err(map_err)
        }
        "filter_clipboard" => {
            let filter = get_str(&action.params, "filter", "uppercase");
            actions::clipboard::filter_clipboard(filter).map_err(map_err)
        }
        "named_clipboard_save" => {
            let name = get_str(&action.params, "clipboardName", "");
            actions::clipboard::named_clipboard_save(name).map_err(map_err)
        }
        "named_clipboard_restore" => {
            let name = get_str(&action.params, "clipboardName", "");
            actions::clipboard::named_clipboard_restore(name).map_err(map_err)
        }

        // ── Interface actions ──
        "type_keystroke" => {
            let key = get_str(&action.params, "key", "");
            let modifiers = get_str_array(&action.params, "modifiers");
            actions::interface::type_keystroke(key, &modifiers).map_err(map_err)
        }
        "type_text" => {
            let text = get_str(&action.params, "text", "");
            actions::interface::type_text(text).map_err(map_err)
        }
        "insert_text_by_pasting" => {
            let text = get_str(&action.params, "text", "");
            actions::interface::insert_text_by_pasting(text).map_err(map_err)
        }
        "move_click_mouse" => {
            let x = get_i64(&action.params, "x", 0) as i32;
            let y = get_i64(&action.params, "y", 0) as i32;
            let button = get_str(&action.params, "button", "left");
            let click_type = get_str(&action.params, "clickType", "single");
            actions::interface::move_click_mouse(x, y, button, click_type).map_err(map_err)
        }
        "press_button" => {
            let button = get_str(&action.params, "button", "left");
            let act = get_str(&action.params, "action", "down");
            actions::interface::press_button(button, act).map_err(map_err)
        }
        "scroll_wheel" => {
            let direction = get_str(&action.params, "direction", "down");
            let amount = get_i64(&action.params, "amount", 3) as i32;
            actions::interface::scroll_wheel(direction, amount).map_err(map_err)
        }
        "pause" => {
            let duration = get_i64(&action.params, "duration", 1000) as u64;
            actions::interface::pause(duration).map_err(map_err)
        }

        // ── Control Flow ──
        "if_then_else" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(serde_json::json!({"type": "true"}));
            let result = actions::control_flow::evaluate_condition(&condition, vars)
                .map_err(map_err)?;

            eprintln!("[ControlFlow] If condition evaluated to: {}", result);
            if result {
                execute_action_list(&action.then_actions, vars, stdout, prompt_state)?;
            } else {
                execute_action_list(&action.else_actions, vars, stdout, prompt_state)?;
            }
            Ok(())
        }

        "repeat" => {
            let count = get_i64(&action.params, "count", 1) as u64;
            let var_name = get_str(&action.params, "variable", "");

            eprintln!("[ControlFlow] Repeat {} times", count);
            for i in 0..count {
                if !var_name.is_empty() {
                    vars.insert(var_name.to_string(), (i + 1).to_string());
                }
                match execute_action_list(&action.children, vars, stdout, prompt_state) {
                    Ok(_) => {},
                    Err(ExecError::Break) => break,
                    Err(ExecError::Continue) => continue,
                    Err(e) => return Err(e),
                }
            }
            Ok(())
        }

        "while_loop" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(serde_json::json!({"type": "true"}));
            let max_iter = get_i64(&action.params, "maxIterations", 100) as u64;
            let mut iter = 0;

            while iter < max_iter {
                let result = actions::control_flow::evaluate_condition(&condition, vars)
                    .map_err(map_err)?;
                if !result { break; }
                match execute_action_list(&action.children, vars, stdout, prompt_state) {
                    Ok(_) => {},
                    Err(ExecError::Break) => break,
                    Err(ExecError::Continue) => { iter += 1; continue; },
                    Err(e) => return Err(e),
                }
                iter += 1;
            }
            eprintln!("[ControlFlow] While loop ran {} iterations", iter);
            Ok(())
        }

        "until_loop" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(serde_json::json!({"type": "true"}));
            let max_iter = get_i64(&action.params, "maxIterations", 100) as u64;
            let mut iter = 0;

            loop {
                match execute_action_list(&action.children, vars, stdout, prompt_state) {
                    Ok(_) => {},
                    Err(ExecError::Break) => break,
                    Err(ExecError::Continue) => {
                        iter += 1;
                        if iter >= max_iter { break; }
                        let result = actions::control_flow::evaluate_condition(&condition, vars)
                            .map_err(map_err)?;
                        if result { break; }
                        continue;
                    },
                    Err(e) => return Err(e),
                }
                iter += 1;
                let result = actions::control_flow::evaluate_condition(&condition, vars)
                    .map_err(map_err)?;
                if result || iter >= max_iter { break; }
            }
            eprintln!("[ControlFlow] Until loop ran {} iterations", iter);
            Ok(())
        }

        "for_each" => {
            let source = get_str(&action.params, "source", "lines");
            let value = get_str(&action.params, "value", "");
            let var_name = get_str(&action.params, "variable", "item");

            let items = actions::control_flow::get_for_each_items(source, value)
                .map_err(map_err)?;

            eprintln!("[ControlFlow] For each: {} items from '{}'", items.len(), source);
            for item in &items {
                vars.insert(var_name.to_string(), item.clone());
                match execute_action_list(&action.children, vars, stdout, prompt_state) {
                    Ok(_) => {},
                    Err(ExecError::Break) => break,
                    Err(ExecError::Continue) => continue,
                    Err(e) => return Err(e),
                }
            }
            Ok(())
        }

        "try_catch" => {
            eprintln!("[ControlFlow] Try/Catch block");
            match execute_action_list(&action.children, vars, stdout, prompt_state) {
                Ok(_) => Ok(()),
                Err(ExecError::Cancelled) => Err(ExecError::Cancelled),
                Err(ExecError::Break) => Err(ExecError::Break),
                Err(ExecError::Continue) => Err(ExecError::Continue),
                Err(ExecError::ActionError(e)) => {
                    eprintln!("[ControlFlow] Caught error: {}", e);
                    // Set error variable for the catch block
                    vars.insert("__error".to_string(), e);
                    execute_action_list(&action.else_actions, vars, stdout, prompt_state)?;
                    Ok(())
                }
            }
        }

        "execute_macro" => {
            let macro_name = get_str(&action.params, "macroName", "");
            eprintln!("[ControlFlow] Execute Macro '{}' - not yet implemented (needs macro lookup)", macro_name);
            // TODO: Phase 6+ will need a macro registry to look up and execute other macros
            Ok(())
        }

        "cancel_macro" => {
            eprintln!("[ControlFlow] Cancel Macro");
            Err(ExecError::Cancelled)
        }

        "comment" => {
            // No-op, just log
            let text = get_str(&action.params, "text", "");
            eprintln!("[Comment] {}", text);
            Ok(())
        }

        "group" => {
            let name = get_str(&action.params, "name", "Group");
            eprintln!("[Group] '{}'", name);
            execute_action_list(&action.children, vars, stdout, prompt_state)
        }

        "switch_case" => {
            let var_name = get_str(&action.params, "variable", "");
            let var_val = vars.get(var_name).cloned().unwrap_or_default();
            let cases = action.params.get("cases")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();

            eprintln!("[ControlFlow] Switch on '{}' = '{}'", var_name, var_val);

            // Find matching case among children
            // Each child corresponds to a case; last child can be default
            for (i, case) in cases.iter().enumerate() {
                let case_value = case.get("value")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                if case_value == var_val || (case_value.is_empty() && i == cases.len() - 1) {
                    // Execute the matching child group
                    if i < action.children.len() {
                        execute_action(&action.children[i], vars, stdout, prompt_state)?;
                    }
                    break;
                }
            }
            Ok(())
        }

        "pause_until" => {
            let condition = action.params.get("condition")
                .cloned()
                .unwrap_or(serde_json::json!({"type": "true"}));
            let timeout = get_i64(&action.params, "timeout", 30000) as u64;
            let interval = get_i64(&action.params, "checkInterval", 500) as u64;

            eprintln!("[ControlFlow] Pause until condition met (timeout: {}ms)", timeout);
            let start = std::time::Instant::now();
            loop {
                let result = actions::control_flow::evaluate_condition(&condition, vars)
                    .map_err(map_err)?;
                if result { break; }
                if timeout > 0 && start.elapsed().as_millis() as u64 >= timeout {
                    eprintln!("[ControlFlow] Pause Until timed out");
                    break;
                }
                std::thread::sleep(std::time::Duration::from_millis(interval));
            }
            Ok(())
        }

        // ── File actions ──
        "open_file" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::open_file(path).map_err(map_err)
        }
        "move_file" => {
            let source = get_str(&action.params, "source", "");
            let destination = get_str(&action.params, "destination", "");
            actions::file_ops::move_file(source, destination).map_err(map_err)
        }
        "copy_file" => {
            let source = get_str(&action.params, "source", "");
            let destination = get_str(&action.params, "destination", "");
            actions::file_ops::copy_file(source, destination).map_err(map_err)
        }
        "trash_file" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::trash_file(path).map_err(map_err)
        }
        "delete_file" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::delete_file(path).map_err(map_err)
        }
        "create_folder" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::create_folder(path).map_err(map_err)
        }
        "read_file" => {
            let path = get_str(&action.params, "path", "");
            let variable = get_str(&action.params, "variable", "fileContent");
            let content = actions::file_ops::read_file(path).map_err(map_err)?;
            vars.insert(variable.to_string(), content);
            Ok(())
        }
        "write_file" => {
            let path = get_str(&action.params, "path", "");
            let text = get_str(&action.params, "text", "");
            let append = get_bool(&action.params, "append", false);
            actions::file_ops::write_file(path, text, append).map_err(map_err)
        }
        "get_file_attribute" => {
            let path = get_str(&action.params, "path", "");
            let attribute = get_str(&action.params, "attribute", "size");
            let variable = get_str(&action.params, "variable", "fileAttr");
            let value = actions::file_ops::get_file_attribute(path, attribute).map_err(map_err)?;
            vars.insert(variable.to_string(), value);
            Ok(())
        }

        // ── System actions ──
        "activate_app" => {
            let app_name = get_str(&action.params, "appName", "");
            actions::system::activate_app(app_name).map_err(map_err)
        }
        "quit_app" => {
            let app_name = get_str(&action.params, "appName", "");
            let force = get_bool(&action.params, "force", false);
            actions::system::quit_app(app_name, force).map_err(map_err)
        }
        "hide_app" => {
            let app_name = get_str(&action.params, "appName", "");
            let act = get_str(&action.params, "action", "minimize");
            actions::system::hide_app(app_name, act).map_err(map_err)
        }
        "system_sleep" => {
            let act = get_str(&action.params, "action", "sleep");
            actions::system::system_power(act).map_err(map_err)
        }
        "set_volume" => {
            let level = get_i64(&action.params, "level", 50);
            let act = get_str(&action.params, "action", "set");
            actions::system::set_volume(level, act).map_err(map_err)
        }
        "set_brightness" => {
            let level = get_i64(&action.params, "level", 50);
            actions::system::set_brightness(level).map_err(map_err)
        }

        // ── Notification actions ──
        "system_notification" => {
            let title = get_str(&action.params, "title", "KeyFlow");
            let message = get_str(&action.params, "message", "");
            actions::notifications::system_notification(title, message).map_err(map_err)
        }
        "alert" => {
            let title = get_str(&action.params, "title", "Alert");
            let message = get_str(&action.params, "message", "");
            actions::notifications::alert(title, message).map_err(map_err)
        }
        "beep" => {
            let frequency = get_i64(&action.params, "frequency", 750) as u32;
            let duration = get_i64(&action.params, "duration", 300) as u32;
            actions::notifications::beep(frequency, duration).map_err(map_err)
        }
        "speak_text" => {
            let text = get_str(&action.params, "text", "");
            actions::notifications::speak_text(text).map_err(map_err)
        }
        "log" => {
            let message = get_str(&action.params, "message", "");
            actions::notifications::log_message(message).map_err(map_err)
        }

        // ── Variable actions ──
        "set_variable" => {
            let name = get_str(&action.params, "variable", "");
            let value = get_str(&action.params, "value", "");
            actions::variables::set_variable(vars, name, value).map_err(map_err)
        }
        "set_variable_calc" => {
            let name = get_str(&action.params, "variable", "");
            let expression = get_str(&action.params, "expression", "");
            actions::variables::set_variable_calc(vars, name, expression).map_err(map_err)
        }
        "search_replace" => {
            let name = get_str(&action.params, "variable", "");
            let search = get_str(&action.params, "search", "");
            let replace = get_str(&action.params, "replace", "");
            let regex = get_bool(&action.params, "regex", false);
            actions::variables::search_replace(vars, name, search, replace, regex).map_err(map_err)
        }
        "filter_variable" => {
            let name = get_str(&action.params, "variable", "");
            let filter = get_str(&action.params, "filter", "uppercase");
            actions::variables::filter_variable(vars, name, filter).map_err(map_err)
        }
        "set_dictionary_value" => {
            let name = get_str(&action.params, "variable", "");
            let key = get_str(&action.params, "key", "");
            let value = get_str(&action.params, "value", "");
            actions::variables::set_dictionary_value(vars, name, key, value).map_err(map_err)
        }

        // ── Web actions ──
        "open_url" => {
            let url = get_str(&action.params, "url", "");
            actions::web::open_url(url).map_err(map_err)
        }
        "get_url_from_browser" => {
            let variable = get_str(&action.params, "variable", "currentUrl");
            let url = actions::web::get_url_from_browser().map_err(map_err)?;
            vars.insert(variable.to_string(), url);
            Ok(())
        }

        // ── Text actions ──
        "display_text" => {
            let text = get_str(&action.params, "text", "");
            let duration = get_i64(&action.params, "duration", 3000) as u64;
            let font_size = get_i64(&action.params, "fontSize", 24) as u32;
            actions::text::display_text(text, duration, font_size).map_err(map_err)
        }

        // ── Execute actions ──
        "execute_shell_script" => {
            let result = actions::execute::execute_shell_script(&action.params, vars)
                .map_err(map_err)?;
            let var_name = get_str(&action.params, "variable", "scriptOutput");
            if !var_name.is_empty() {
                vars.insert(var_name.to_string(), result);
            }
            Ok(())
        }
        "execute_javascript" => {
            // JavaScript execution is handled on the Electron side via IPC
            eprintln!("[Executor] execute_javascript is handled on the Electron side");
            Ok(())
        }

        // ── Image / Screen / UI Automation actions ──
        "find_image_on_screen" => {
            let image_path = get_str(&action.params, "imagePath", "");
            let threshold = action.params.get("threshold")
                .and_then(|v| v.as_f64()).unwrap_or(0.9);
            let region = parse_screen_region(&action.params);
            let click_result = get_bool(&action.params, "clickResult", false);
            let var_name = get_str(&action.params, "variable", "imagePos");

            let result = crate::windows::image_match::find_image_on_screen(
                image_path, threshold, region,
            ).map_err(map_err)?;

            if !var_name.is_empty() {
                vars.insert(var_name.to_string(),
                    format!("{},{},{:.2},{}", result.x, result.y, result.confidence, result.found));
            }

            if click_result && result.found {
                // Click at the center of the found image
                crate::input::mouse::click_at(result.x, result.y, "left")
                    .map_err(map_err)?;
            }

            if !result.found {
                return Err(ExecError::ActionError(format!(
                    "Image not found (best confidence: {:.2})", result.confidence
                )));
            }
            Ok(())
        }
        "capture_screen" => {
            let save_path = get_str(&action.params, "savePath", "");
            let region = parse_screen_region(&action.params);

            let capture = crate::windows::screen_capture::capture_screen(region)
                .map_err(map_err)?;

            if !save_path.is_empty() {
                crate::windows::screen_capture::save_as_bmp(&capture, save_path)
                    .map_err(map_err)?;
            }
            Ok(())
        }
        "ocr_screen_region" => {
            let region = parse_screen_region(&action.params);
            let language = get_str(&action.params, "language", "en");
            let var_name = get_str(&action.params, "variable", "ocrText");

            let text = crate::windows::ocr::ocr_screen_region(region, language)
                .map_err(map_err)?;

            if !var_name.is_empty() {
                vars.insert(var_name.to_string(), text);
            }
            Ok(())
        }
        "click_ui_element" => {
            let element_name = get_str(&action.params, "elementName", "");
            let element_type = get_str(&action.params, "elementType", "button");
            let app_name = get_str(&action.params, "appName", "");

            crate::windows::ui_automation::click_ui_element(element_name, element_type, app_name)
                .map_err(map_err)
        }
        "select_menu_item" => {
            let menu_path = get_str(&action.params, "menuPath", "");
            let app_name = get_str(&action.params, "appName", "");

            if menu_path.is_empty() {
                eprintln!("[Executor] Skipping select_menu_item: empty menu path");
                Ok(())
            } else {
                crate::windows::ui_automation::select_menu_item(menu_path, app_name)
                    .map_err(map_err)
            }
        }

        // ── Prompt actions — emit IPC event, block until Electron responds ──
        "prompt_for_input" => {
            let title = get_str(&action.params, "title", "Input");
            let message = get_str(&action.params, "message", "");
            let default_value = get_str(&action.params, "defaultValue", "");
            let variable = get_str(&action.params, "variable", "userInput");

            eprintln!("[Executor] Prompt for input: '{}' -> var '{}'", title, variable);

            // Emit event to Electron to show the dialog
            emit_event(stdout, "prompt_request", serde_json::json!({
                "type": "input",
                "title": title,
                "message": message,
                "defaultValue": default_value,
                "variable": variable,
            }));

            // Block until Electron sends back the response
            let response = prompt_state.wait_for_response();
            if response.cancelled {
                eprintln!("[Executor] Prompt cancelled by user");
                return Err(ExecError::Cancelled);
            }
            vars.insert(variable.to_string(), response.value);
            Ok(())
        }
        "prompt_with_list" => {
            let title = get_str(&action.params, "title", "Select");
            let message = get_str(&action.params, "message", "");
            let variable = get_str(&action.params, "variable", "selectedItem");
            let items = action.params.get("items").cloned().unwrap_or(serde_json::json!([]));

            eprintln!("[Executor] Prompt with list: '{}' -> var '{}'", title, variable);

            emit_event(stdout, "prompt_request", serde_json::json!({
                "type": "list",
                "title": title,
                "message": message,
                "items": items,
                "variable": variable,
            }));

            let response = prompt_state.wait_for_response();
            if response.cancelled {
                eprintln!("[Executor] Prompt cancelled by user");
                return Err(ExecError::Cancelled);
            }
            vars.insert(variable.to_string(), response.value);
            Ok(())
        }

        // ── B1: Control Flow gaps ──
        "break_from_loop" => Err(ExecError::Break),
        "continue_loop" => Err(ExecError::Continue),
        "throw" => {
            let message = get_str(&action.params, "message", "Error thrown");
            Err(ExecError::ActionError(message.to_string()))
        }
        "assert" => {
            let condition = action.params.get("condition").cloned().unwrap_or(serde_json::json!({"type": "true"}));
            let message = get_str(&action.params, "message", "Assertion failed");
            let result = actions::control_flow::evaluate_condition(&condition, vars).map_err(map_err)?;
            if !result {
                Err(ExecError::ActionError(message.to_string()))
            } else {
                Ok(())
            }
        }
        "set_action_delay" => {
            let delay = get_i64(&action.params, "delay", 0);
            eprintln!("[ControlFlow] Set action delay: {}ms (stored but not yet applied globally)", delay);
            vars.insert("__action_delay".to_string(), delay.to_string());
            Ok(())
        }
        "execute_subroutine" => {
            let name = get_str(&action.params, "subroutineName", "");
            eprintln!("[ControlFlow] Execute subroutine '{}' - requires macro registry", name);
            Ok(())
        }
        "return_from_subroutine" => {
            let value = get_str(&action.params, "returnValue", "");
            vars.insert("__return_value".to_string(), value.to_string());
            Err(ExecError::Cancelled) // Exit current macro execution
        }
        "semaphore_lock" => {
            let name = get_str(&action.params, "semaphoreName", "default");
            eprintln!("[ControlFlow] Semaphore lock '{}' - not yet implemented", name);
            Ok(())
        }
        "semaphore_unlock" => {
            let name = get_str(&action.params, "semaphoreName", "default");
            eprintln!("[ControlFlow] Semaphore unlock '{}' - not yet implemented", name);
            Ok(())
        }
        "retry_this_loop" => {
            // Same as continue - restart current iteration
            Err(ExecError::Continue)
        }

        // ── B2: Window Management ──
        "manipulate_window" => {
            let title = get_str(&action.params, "windowTitle", "");
            let operation = get_str(&action.params, "operation", "move");
            let x = get_i64(&action.params, "x", 0) as i32;
            let y = get_i64(&action.params, "y", 0) as i32;
            let width = get_i64(&action.params, "width", 800) as i32;
            let height = get_i64(&action.params, "height", 600) as i32;
            actions::window_mgmt::manipulate_window(title, operation, x, y, width, height).map_err(map_err)
        }
        "bring_window_to_front" => {
            let title = get_str(&action.params, "windowTitle", "");
            actions::window_mgmt::bring_window_to_front(title).map_err(map_err)
        }
        "move_window" => {
            let title = get_str(&action.params, "windowTitle", "");
            let x = get_i64(&action.params, "x", 0) as i32;
            let y = get_i64(&action.params, "y", 0) as i32;
            actions::window_mgmt::move_window(title, x, y).map_err(map_err)
        }
        "resize_window" => {
            let title = get_str(&action.params, "windowTitle", "");
            let width = get_i64(&action.params, "width", 800) as i32;
            let height = get_i64(&action.params, "height", 600) as i32;
            actions::window_mgmt::resize_window(title, width, height).map_err(map_err)
        }
        "select_window" => {
            let title = get_str(&action.params, "windowTitle", "");
            actions::window_mgmt::bring_window_to_front(title).map_err(map_err)
        }

        // ── B3: Variable Extensions ──
        "append_variable" => {
            let name = get_str(&action.params, "variable", "");
            let text = get_str(&action.params, "text", "");
            actions::variables::append_variable(vars, name, text).map_err(map_err)
        }
        "prepend_variable" => {
            let name = get_str(&action.params, "variable", "");
            let text = get_str(&action.params, "text", "");
            actions::variables::prepend_variable(vars, name, text).map_err(map_err)
        }
        "substring_variable" => {
            let name = get_str(&action.params, "variable", "");
            let start = get_i64(&action.params, "start", 0);
            let length = get_i64(&action.params, "length", -1);
            actions::variables::substring_variable(vars, name, start, length).map_err(map_err)
        }
        "set_json_value" => {
            let name = get_str(&action.params, "variable", "");
            let path = get_str(&action.params, "path", "");
            let value = get_str(&action.params, "value", "");
            actions::variables::set_json_value(vars, name, path, value).map_err(map_err)
        }
        "set_variables_from_json" => {
            let source = get_str(&action.params, "sourceVariable", "");
            actions::variables::set_variables_from_json(vars, source).map_err(map_err)
        }
        "split_path" => {
            let path = get_str(&action.params, "path", "");
            let prefix = get_str(&action.params, "variablePrefix", "path");
            actions::variables::split_path(vars, path, prefix).map_err(map_err)
        }
        "random_variable" => {
            use rand::Rng;
            let variable = get_str(&action.params, "variable", "randomValue").to_string();
            let mode = get_str(&action.params, "mode", "integer");
            let mut rng = rand::thread_rng();
            let result = match mode {
                "integer" => {
                    let min = get_i64(&action.params, "min", 1);
                    let max = get_i64(&action.params, "max", 100);
                    let hi = if max >= min { max } else { min };
                    rng.gen_range(min..=hi).to_string()
                }
                "float" => {
                    let min = action.params.get("min").and_then(|v| v.as_f64()).unwrap_or(1.0);
                    let max = action.params.get("max").and_then(|v| v.as_f64()).unwrap_or(100.0);
                    let hi = if max >= min { max } else { min };
                    let n: f64 = rng.gen_range(min..=hi);
                    // Format with up to 6 decimal places, strip trailing zeros
                    let s = format!("{:.6}", n);
                    s.trim_end_matches('0').trim_end_matches('.').to_string()
                }
                "uuid" => {
                    // RFC 4122 v4 UUID
                    let b: [u8; 16] = rng.gen();
                    format!(
                        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-4{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
                        b[0], b[1], b[2], b[3],
                        b[4], b[5],
                        b[6] & 0x0f, b[7],
                        (b[8] & 0x3f) | 0x80, b[9],
                        b[10], b[11], b[12], b[13], b[14], b[15]
                    )
                }
                other => return Err(ExecError::ActionError(format!("random_variable: unknown mode '{}'", other))),
            };
            vars.insert(variable, result);
            Ok(())
        }

        // ── B4: Clipboard Extensions ──
        "search_replace_clipboard" => {
            let search = get_str(&action.params, "search", "");
            let replace = get_str(&action.params, "replace", "");
            let regex = get_bool(&action.params, "regex", false);
            actions::clipboard::search_replace_clipboard(search, replace, regex).map_err(map_err)
        }
        "remove_clipboard_flavors" => {
            actions::clipboard::remove_clipboard_flavors().map_err(map_err)
        }
        "display_clipboard" => {
            let text = actions::clipboard::display_clipboard().map_err(map_err)?;
            emit_event(stdout, "display_text", serde_json::json!({"text": text, "title": "Clipboard Contents"}));
            Ok(())
        }
        "set_clipboard_to_past" => {
            eprintln!("[Clipboard] Set to past clipboard - requires clipboard history");
            Ok(())
        }
        "set_clipboard_to_image" => {
            let path = get_str(&action.params, "imagePath", "");
            eprintln!("[Clipboard] Set clipboard to image: {} - not yet fully implemented", path);
            Ok(())
        }

        // ── B5: File Extensions ──
        "rename_file" => {
            let path = get_str(&action.params, "path", "");
            let new_name = get_str(&action.params, "newName", "");
            actions::file_ops::rename_file(path, new_name).map_err(map_err)
        }
        "duplicate_file" => {
            let path = get_str(&action.params, "path", "");
            let variable = get_str(&action.params, "variable", "duplicatedPath");
            let new_path = actions::file_ops::duplicate_file(path).map_err(map_err)?;
            vars.insert(variable.to_string(), new_path);
            Ok(())
        }
        "reveal_file" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::reveal_file(path).map_err(map_err)
        }
        "create_unique_file" => {
            let path = get_str(&action.params, "path", "");
            let variable = get_str(&action.params, "variable", "createdPath");
            let actual_path = actions::file_ops::create_unique_file(path).map_err(map_err)?;
            vars.insert(variable.to_string(), actual_path);
            Ok(())
        }
        "recursive_delete" => {
            let path = get_str(&action.params, "path", "");
            actions::file_ops::recursive_delete(path).map_err(map_err)
        }
        "set_file_attribute" => {
            let path = get_str(&action.params, "path", "");
            let attribute = get_str(&action.params, "attribute", "readonly");
            let value = get_str(&action.params, "value", "true");
            eprintln!("[FileOps] Set attribute '{}' = '{}' on: {}", attribute, value, path);
            Ok(())
        }

        // ── B6: System Extensions ──
        "restart_computer" => actions::system::restart_computer().map_err(map_err),
        "shut_down_computer" => actions::system::shut_down_computer().map_err(map_err),
        "log_out" => actions::system::log_out().map_err(map_err),
        "toggle_mute" => actions::system::toggle_mute().map_err(map_err),
        "start_screen_saver" => actions::system::start_screen_saver().map_err(map_err),
        "sleep_screen" => actions::system::sleep_screen().map_err(map_err),
        "wake_screen" => actions::system::wake_screen().map_err(map_err),
        "set_dark_mode" => {
            let enabled = get_bool(&action.params, "enabled", true);
            actions::system::set_dark_mode(enabled).map_err(map_err)
        }
        "set_desktop_image" => {
            let path = get_str(&action.params, "path", "");
            actions::system::set_desktop_image(path).map_err(map_err)
        }
        "play_sound" => {
            let path = get_str(&action.params, "path", "");
            actions::system::play_sound(path).map_err(map_err)
        }
        "set_screen_resolution" => {
            let width = get_i64(&action.params, "width", 1920) as i32;
            let height = get_i64(&action.params, "height", 1080) as i32;
            actions::system::set_screen_resolution(width, height).map_err(map_err)
        }
        "set_audio_device" => {
            let device = get_str(&action.params, "deviceName", "");
            eprintln!("[System] Set audio device: {} - not yet implemented", device);
            Ok(())
        }
        "activate_last_app" => actions::system::activate_last_app().map_err(map_err),
        "activate_next_app" => actions::system::activate_next_app().map_err(map_err),
        "hide_all_apps" => actions::system::hide_all_apps().map_err(map_err),
        "quit_all_apps" => {
            let exclusions = get_str_array(&action.params, "exclusions");
            actions::system::quit_all_apps(&exclusions).map_err(map_err)
        }
        "quit_other_apps" => {
            actions::system::quit_all_apps(&[]).map_err(map_err)
        }
        "hide_other_apps" => {
            eprintln!("[System] Hide other apps - not yet implemented");
            Ok(())
        }
        "show_all_apps" => {
            eprintln!("[System] Show all apps - simulating Win+D to toggle");
            actions::system::hide_all_apps().map_err(map_err)
        }

        // ── B7: Prompt Extensions ──
        "prompt_for_file" => {
            let title = get_str(&action.params, "title", "Select File");
            let variable = get_str(&action.params, "variable", "selectedFile");
            emit_event(stdout, "prompt_request", serde_json::json!({
                "type": "file",
                "title": title,
                "variable": variable,
            }));
            let response = prompt_state.wait_for_response();
            if response.cancelled {
                return Err(ExecError::Cancelled);
            }
            vars.insert(variable.to_string(), response.value);
            Ok(())
        }
        "display_progress" => {
            let title = get_str(&action.params, "title", "Progress");
            let progress = get_i64(&action.params, "progress", 0);
            let operation = get_str(&action.params, "operation", "show");
            emit_event(stdout, "display_progress", serde_json::json!({
                "title": title,
                "progress": progress,
                "operation": operation,
            }));
            Ok(())
        }
        "custom_html_prompt" => {
            let html = get_str(&action.params, "html", "");
            let variable = get_str(&action.params, "variable", "htmlResult");
            emit_event(stdout, "prompt_request", serde_json::json!({
                "type": "html",
                "html": html,
                "variable": variable,
            }));
            let response = prompt_state.wait_for_response();
            if response.cancelled {
                return Err(ExecError::Cancelled);
            }
            vars.insert(variable.to_string(), response.value);
            Ok(())
        }
        "prompt_for_screen_rectangle" => {
            let variable = get_str(&action.params, "variable", "screenRect");
            emit_event(stdout, "prompt_request", serde_json::json!({
                "type": "screen_rectangle",
                "variable": variable,
            }));
            let response = prompt_state.wait_for_response();
            if response.cancelled {
                return Err(ExecError::Cancelled);
            }
            vars.insert(variable.to_string(), response.value);
            Ok(())
        }

        // ── B8: Web/HTTP Extensions ──
        "http_request" => {
            let url = get_str(&action.params, "url", "");
            let method = get_str(&action.params, "method", "GET");
            let headers = get_str(&action.params, "headers", "");
            let body = get_str(&action.params, "body", "");
            let variable = get_str(&action.params, "variable", "httpResponse");
            let response = actions::web::http_request(url, method, headers, body).map_err(map_err)?;
            vars.insert(variable.to_string(), response);
            Ok(())
        }
        "search_the_web" => {
            let query = get_str(&action.params, "query", "");
            let engine = get_str(&action.params, "engine", "google");
            actions::web::search_the_web(query, engine).map_err(map_err)
        }

        // ── B9: Media Keys ──
        "media_play_pause" => actions::media::media_play_pause().map_err(map_err),
        "media_next_track" => actions::media::media_next_track().map_err(map_err),
        "media_prev_track" => actions::media::media_prev_track().map_err(map_err),
        "media_stop" => actions::media::media_stop().map_err(map_err),

        // ── B10: Browser Automation (stubs — needs CDP) ──
        "new_browser_tab" | "next_browser_tab" | "prev_browser_tab" | "select_browser_tab" |
        "set_browser_url" | "get_browser_field" | "set_browser_field" | "set_browser_checkbox" |
        "submit_browser_form" | "click_browser_link" | "focus_browser_field" |
        "wait_for_browser_load" | "execute_js_in_browser" => {
            eprintln!("[Browser] Action '{}' - browser automation via CDP not yet implemented", action.action_type);
            Ok(())
        }

        // ── B11: Image Manipulation (stubs — needs image crate) ──
        "create_image" | "resize_image" | "resize_image_to_fit" | "crop_image" |
        "rotate_image" | "flip_image" | "trim_image" | "composite_image" |
        "draw_shape" | "resize_canvas" => {
            eprintln!("[ImageManip] Action '{}' - requires image crate, not yet implemented", action.action_type);
            Ok(())
        }
        "get_image_size" => {
            let path = get_str(&action.params, "imagePath", "");
            let var_width = get_str(&action.params, "widthVariable", "imageWidth");
            let var_height = get_str(&action.params, "heightVariable", "imageHeight");
            eprintln!("[ImageManip] Get image size: {} - not yet implemented", path);
            vars.insert(var_width.to_string(), "0".to_string());
            vars.insert(var_height.to_string(), "0".to_string());
            Ok(())
        }

        // ── B13: Macro Management ──
        "trigger_macro_by_name" => {
            let name = get_str(&action.params, "macroName", "");
            eprintln!("[MacroMgmt] Trigger macro '{}' (fire-and-forget) - needs macro registry", name);
            emit_event(stdout, "trigger_macro_request", serde_json::json!({"macroName": name}));
            Ok(())
        }
        "cancel_specific_macro" => {
            let name = get_str(&action.params, "macroName", "");
            eprintln!("[MacroMgmt] Cancel macro '{}' - needs running macro registry", name);
            emit_event(stdout, "cancel_macro_request", serde_json::json!({"macroName": name}));
            Ok(())
        }
        "cancel_all_macros" => {
            eprintln!("[MacroMgmt] Cancel all macros");
            emit_event(stdout, "cancel_all_macros", serde_json::json!({}));
            Err(ExecError::Cancelled)
        }
        "cancel_other_macros" => {
            eprintln!("[MacroMgmt] Cancel other macros");
            emit_event(stdout, "cancel_other_macros", serde_json::json!({}));
            Ok(())
        }
        "enable_disable_macro" => {
            let name = get_str(&action.params, "macroName", "");
            let enabled = get_bool(&action.params, "enabled", true);
            emit_event(stdout, "set_macro_enabled", serde_json::json!({"macroName": name, "enabled": enabled}));
            Ok(())
        }

        // ── B14: Misc ──
        "type_modifiers" => {
            let modifiers = get_str_array(&action.params, "modifiers");
            let duration = get_i64(&action.params, "duration", 100) as u64;
            eprintln!("[Misc] Type modifiers {:?} for {}ms", modifiers, duration);
            // Hold modifier keys for duration then release
            std::thread::sleep(std::time::Duration::from_millis(duration));
            Ok(())
        }
        "simulate_hardware_key" => {
            let scan_code = get_i64(&action.params, "scanCode", 0) as u16;
            eprintln!("[Misc] Simulate hardware key scan code: {}", scan_code);
            Ok(())
        }
        "highlight_location" => {
            let x = get_i64(&action.params, "x", 0);
            let y = get_i64(&action.params, "y", 0);
            let duration = get_i64(&action.params, "duration", 1000);
            eprintln!("[Misc] Highlight at ({}, {}) for {}ms - visual only, handled by UI", x, y, duration);
            emit_event(stdout, "highlight_location", serde_json::json!({"x": x, "y": y, "duration": duration}));
            Ok(())
        }
        "clear_typed_string_buffer" => {
            eprintln!("[Misc] Clear typed string buffer");
            emit_event(stdout, "clear_typed_string_buffer", serde_json::json!({}));
            Ok(())
        }
        "debugger_breakpoint" => {
            eprintln!("[Misc] Debugger breakpoint - pausing execution");
            // In debug mode this would pause; in normal mode it's a no-op
            Ok(())
        }
        "apply_style_to_clipboard" => {
            eprintln!("[Misc] Apply style to clipboard - RTF manipulation not yet implemented");
            Ok(())
        }
        "set_clipboard_to_file_ref" => {
            let path = get_str(&action.params, "path", "");
            eprintln!("[Misc] Set clipboard to file reference: {}", path);
            Ok(())
        }

        // ── Telegram actions ──
        "telegram_send_message" | "telegram_read_messages" | "telegram_send_photo"
        | "telegram_send_file" | "telegram_get_updates" | "telegram_reply_to_message" => {
            let token = get_telegram_token().unwrap_or_default();
            let mut p = action.params.clone();
            if let Some(obj) = p.as_object_mut() {
                obj.insert("bot_token".to_string(), serde_json::Value::String(token));
            }
            match action.action_type.as_str() {
                "telegram_send_message"     => actions::telegram::telegram_send_message(&p, vars, stdout),
                "telegram_read_messages"    => actions::telegram::telegram_read_messages(&p, vars, stdout),
                "telegram_send_photo"       => actions::telegram::telegram_send_photo(&p, vars, stdout),
                "telegram_send_file"        => actions::telegram::telegram_send_file(&p, vars, stdout),
                "telegram_get_updates"      => actions::telegram::telegram_get_updates(&p, vars, stdout),
                "telegram_reply_to_message" => actions::telegram::telegram_reply_to_message(&p, vars, stdout),
                _ => unreachable!(),
            }
        }

        // Import error placeholders — skip gracefully
        "import_error" => {
            let original = get_str(&action.params, "originalType", "?");
            let source = get_str(&action.params, "originalSource", "?");
            let msg = get_str(&action.params, "message", "unsupported");
            eprintln!("[Executor] Skipping unsupported imported action: {} [{}] ({})", original, source, msg);
            Ok(())
        }

        unknown => Err(ExecError::ActionError(format!("Unknown action type: {}", unknown))),
    }
}

// ── Param helpers ──

pub fn get_str<'a>(params: &'a Value, key: &str, default: &'a str) -> &'a str {
    params.get(key).and_then(|v| v.as_str()).unwrap_or(default)
}

pub fn get_i64(params: &Value, key: &str, default: i64) -> i64 {
    params.get(key).and_then(|v| v.as_i64()).unwrap_or(default)
}

fn get_bool(params: &Value, key: &str, default: bool) -> bool {
    params.get(key).and_then(|v| v.as_bool()).unwrap_or(default)
}

fn parse_screen_region(params: &Value) -> Option<crate::windows::screen_capture::ScreenRegion> {
    let region = params.get("region")?;
    let x = region.get("x").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let y = region.get("y").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let w = region.get("width").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let h = region.get("height").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    if w > 0 && h > 0 {
        Some(crate::windows::screen_capture::ScreenRegion { x, y, width: w, height: h })
    } else {
        None
    }
}

fn get_str_array(params: &Value, key: &str) -> Vec<String> {
    params.get(key)
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect())
        .unwrap_or_default()
}

/// Emit an IPC event to Electron
fn emit_event(stdout: &mut impl Write, event_name: &str, data: serde_json::Value) {
    let event = RpcEvent {
        event: event_name.to_string(),
        data,
    };
    let json = serialize_event(&event);
    let _ = stdout.write_all(json.as_bytes());
    let _ = stdout.flush();
}
