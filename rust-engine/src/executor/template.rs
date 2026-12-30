//! Variables in action parameters.
//!
//! The spelling is `%name%`. The older `{{name}}` (Telegram) and
//! `%Variable%name%` (Keyboard Maestro) keep working. Unknown names stay as
//! they are, so "50% of 100%" and `%USERPROFILE%` survive.

use serde_json::Value;
use std::collections::HashMap;

pub type Variables = HashMap<String, String>;

/// If `rest` starts with a reference to a known variable, return the length of
/// the reference in bytes and the variable's name.
pub fn reference_at<'a>(rest: &'a str, vars: &Variables) -> Option<(usize, &'a str)> {
    if let Some(inner) = rest.strip_prefix("{{") {
        let end = inner.find("}}")?;
        let name = inner[..end].trim();
        return vars.contains_key(name).then_some((end + 4, name));
    }
    for prefix in ["%Variable%", "%"] {
        if let Some(inner) = rest.strip_prefix(prefix) {
            if let Some(end) = inner.find('%') {
                if vars.contains_key(&inner[..end]) {
                    return Some((prefix.len() + end + 1, &inner[..end]));
                }
            }
        }
    }
    None
}

/// Replace all references in one pass: a value that looks like a reference
/// itself is inserted as plain text.
pub fn substitute(text: &str, vars: &Variables) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find(['%', '{']) {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        match reference_at(rest, vars) {
            Some((len, name)) => {
                out.push_str(&vars[name]);
                rest = &rest[len..];
            }
            None => {
                out.push_str(&rest[..1]);
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// Parameters that must reach the action unchanged.
fn is_raw(action_type: &str, key: &str) -> bool {
    // Names of variables, not text
    if key == "variable" || key == "variablePrefix" || key.ends_with("Variable") {
        return true;
    }
    match key {
        // Loops check their condition again and again, see evaluate_condition
        "condition" => true,
        // Has its own rules: unknown names count as 0
        "expression" => action_type == "set_variable_calc",
        // Values reach scripts as environment variables, never as code
        "script" => matches!(action_type, "execute_shell_script" | "execute_javascript" | "execute_js_in_browser"),
        _ => false,
    }
}

/// The parameters of an action with all variables filled in.
pub fn resolve_params(action_type: &str, params: &Value, vars: &Variables) -> Value {
    match params {
        Value::Object(map) => Value::Object(map.iter().map(|(key, value)| {
            let resolved = if is_raw(action_type, key) { value.clone() } else { resolve_value(value, vars) };
            (key.clone(), resolved)
        }).collect()),
        other => other.clone(),
    }
}

fn resolve_value(value: &Value, vars: &Variables) -> Value {
    match value {
        Value::String(s) => Value::String(substitute(s, vars)),
        Value::Array(items) => Value::Array(items.iter().map(|v| resolve_value(v, vars)).collect()),
        Value::Object(map) => Value::Object(
            map.iter().map(|(k, v)| (k.clone(), resolve_value(v, vars))).collect(),
        ),
        other => other.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn vars(pairs: &[(&str, &str)]) -> Variables {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn all_spellings_work() {
        let v = vars(&[("name", "Ada"), ("Meine Größe", "42")]);
        assert_eq!(substitute("Hi %name%!", &v), "Hi Ada!");
        assert_eq!(substitute("Hi {{name}} / {{ name }}", &v), "Hi Ada / Ada");
        assert_eq!(substitute("Hi %Variable%name%", &v), "Hi Ada");
        assert_eq!(substitute("%Meine Größe%%name%", &v), "42Ada");
    }

    #[test]
    fn unknown_names_and_percent_signs_stay() {
        let v = vars(&[("x", "5")]);
        assert_eq!(substitute("50% of %x%", &v), "50% of 5");
        assert_eq!(substitute("%USERPROFILE%\\a {{y}} {x} 100%", &v), "%USERPROFILE%\\a {{y}} {x} 100%");
        assert_eq!(substitute("", &v), "");
    }

    #[test]
    fn values_are_not_expanded_again() {
        let v = vars(&[("a", "%b% {{b}}"), ("b", "secret")]);
        assert_eq!(substitute("%a%", &v), "%b% {{b}}");
    }

    #[test]
    fn params_are_resolved_except_names_conditions_and_scripts() {
        let v = vars(&[("x", "5")]);
        let params = json!({
            "text": "%x%", "variable": "%x%", "targetVariable": "%x%",
            "condition": { "value": "%x%" }, "items": ["%x%", 3], "count": 2,
        });
        assert_eq!(resolve_params("prompt_with_list", &params, &v), json!({
            "text": "5", "variable": "%x%", "targetVariable": "%x%",
            "condition": { "value": "%x%" }, "items": ["5", 3], "count": 2,
        }));
        let script = json!({ "script": "%x%", "workingDirectory": "C:\\%x%" });
        assert_eq!(resolve_params("execute_shell_script", &script, &v),
            json!({ "script": "%x%", "workingDirectory": "C:\\5" }));
        let calc = json!({ "variable": "x", "expression": "%x% + 1" });
        assert_eq!(resolve_params("set_variable_calc", &calc, &v), calc);
    }
}
