use crate::executor::template::reference_at;
use crate::logging::brief;
use std::collections::HashMap;

/// Set a variable to a text value
pub fn set_variable(vars: &mut HashMap<String, String>, name: &str, value: &str) -> Result<(), String> {
    eprintln!("[Variables] Set '{}' = {}", name, brief(value));
    vars.insert(name.to_string(), value.to_string());
    Ok(())
}

/// Evaluate a simple math expression and store result in a variable
pub fn set_variable_calc(vars: &mut HashMap<String, String>, name: &str, expression: &str) -> Result<(), String> {
    let expr = fill_expression(expression, vars);
    eprintln!("[Variables] Calc '{}'", name);
    let result = eval_math(&expr)?;
    vars.insert(name.to_string(), result.to_string());
    Ok(())
}

/// Insert variables into an expression. Unknown names count as 0. A single `%`
/// is the modulo operator: `%a% % 3 % 2`.
fn fill_expression(expression: &str, vars: &HashMap<String, String>) -> String {
    let mut out = String::with_capacity(expression.len());
    let mut rest = expression;
    while let Some(c) = rest.chars().next() {
        if let Some((len, name)) = reference_at(rest, vars) {
            out.push_str(&vars[name]);
            rest = &rest[len..];
        } else if let Some(len) = unknown_reference(rest) {
            out.push('0');
            rest = &rest[len..];
        } else {
            out.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    out
}

/// Length of something that looks like `%name%` or `%Variable%name%`.
fn unknown_reference(rest: &str) -> Option<usize> {
    let name_end = |inner: &str| {
        let end = inner.find('%')?;
        let name = &inner[..end];
        let starts_ok = name.starts_with(|c: char| c.is_alphabetic() || c == '_');
        let chars_ok = name.chars().all(|c| c.is_alphanumeric() || " _.-".contains(c));
        (starts_ok && chars_ok && !name.ends_with(' ')).then_some(end + 1)
    };
    if let Some(inner) = rest.strip_prefix("%Variable%") {
        if let Some(len) = name_end(inner) {
            return Some("%Variable%".len() + len);
        }
    }
    name_end(rest.strip_prefix('%')?).map(|len| len + 1)
}

/// Simple math expression evaluator supporting +, -, *, /, %, parentheses
fn eval_math(expr: &str) -> Result<f64, String> {
    let trimmed = expr.trim();
    if trimmed.is_empty() {
        return Ok(0.0);
    }
    let tokens = tokenize(trimmed)?;
    if tokens.is_empty() {
        return Ok(0.0);
    }
    let mut pos = 0;
    let result = parse_expr(&tokens, &mut pos)?;
    Ok(result)
}

#[derive(Debug, Clone)]
enum Token {
    Num(f64),
    Op(char),
    LParen,
    RParen,
}

fn tokenize(expr: &str) -> Result<Vec<Token>, String> {
    let mut tokens = Vec::new();
    let mut chars = expr.chars().peekable();

    while let Some(&c) = chars.peek() {
        match c {
            ' ' | '\t' => { chars.next(); }
            '0'..='9' | '.' => {
                let mut num_str = String::new();
                while let Some(&c) = chars.peek() {
                    if c.is_ascii_digit() || c == '.' {
                        num_str.push(c);
                        chars.next();
                    } else {
                        break;
                    }
                }
                let num: f64 = num_str.parse().map_err(|_| format!("Invalid number: {}", num_str))?;
                tokens.push(Token::Num(num));
            }
            '+' | '-' | '*' | '/' | '%' => {
                tokens.push(Token::Op(c));
                chars.next();
            }
            '(' => { tokens.push(Token::LParen); chars.next(); }
            ')' => { tokens.push(Token::RParen); chars.next(); }
            // Skip unknown characters (e.g. unresolved variable refs, KM placeholders like '?')
            _ => { chars.next(); }
        }
    }
    Ok(tokens)
}

fn parse_expr(tokens: &[Token], pos: &mut usize) -> Result<f64, String> {
    let mut left = parse_term(tokens, pos)?;
    while *pos < tokens.len() {
        match tokens[*pos] {
            Token::Op('+') => { *pos += 1; left += parse_term(tokens, pos)?; }
            Token::Op('-') => { *pos += 1; left -= parse_term(tokens, pos)?; }
            _ => break,
        }
    }
    Ok(left)
}

fn parse_term(tokens: &[Token], pos: &mut usize) -> Result<f64, String> {
    let mut left = parse_factor(tokens, pos)?;
    while *pos < tokens.len() {
        match tokens[*pos] {
            Token::Op('*') => { *pos += 1; left *= parse_factor(tokens, pos)?; }
            Token::Op('/') => {
                *pos += 1;
                let right = parse_factor(tokens, pos)?;
                if right == 0.0 { return Err("Division by zero".to_string()); }
                left /= right;
            }
            Token::Op('%') => {
                *pos += 1;
                let right = parse_factor(tokens, pos)?;
                if right == 0.0 { return Err("Modulo by zero".to_string()); }
                left %= right;
            }
            _ => break,
        }
    }
    Ok(left)
}

fn parse_factor(tokens: &[Token], pos: &mut usize) -> Result<f64, String> {
    if *pos >= tokens.len() {
        // Gracefully return 0 for incomplete expressions (e.g. imported KM placeholders)
        eprintln!("[Variables] Warning: incomplete expression, defaulting to 0");
        return Ok(0.0);
    }
    match &tokens[*pos] {
        Token::Num(n) => { let v = *n; *pos += 1; Ok(v) }
        // Sign in front of a number, a variable or a parenthesis
        Token::Op('-') => { *pos += 1; Ok(-parse_factor(tokens, pos)?) }
        Token::Op('+') => { *pos += 1; parse_factor(tokens, pos) }
        Token::LParen => {
            *pos += 1;
            let val = parse_expr(tokens, pos)?;
            if *pos >= tokens.len() || !matches!(tokens[*pos], Token::RParen) {
                // Don't crash on missing paren, just return what we have
                eprintln!("[Variables] Warning: missing closing parenthesis, continuing");
                return Ok(val);
            }
            *pos += 1;
            Ok(val)
        }
        _ => {
            // Skip unexpected tokens and return 0 instead of crashing
            eprintln!("[Variables] Warning: unexpected token at position {}, defaulting to 0", pos);
            *pos += 1;
            Ok(0.0)
        }
    }
}

/// Search and replace in a variable
pub fn search_replace(vars: &mut HashMap<String, String>, name: &str, search: &str, replace: &str, is_regex: bool) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();

    let result = replace_text(&current, search, replace, is_regex)?;

    eprintln!("[Variables] SearchReplace '{}' = {}", name, brief(&result));
    vars.insert(name.to_string(), result);
    Ok(())
}

/// Replace all matches. A regular expression may use its groups as $1, $2…
pub fn replace_text(text: &str, search: &str, replace: &str, is_regex: bool) -> Result<String, String> {
    if search.is_empty() {
        return Ok(text.to_string());
    }
    if !is_regex {
        return Ok(text.replace(search, replace));
    }
    let pattern = regex::Regex::new(search).map_err(|e| format!("Invalid regular expression: {e}"))?;
    // "$1a" means group 1 and an "a", not a group named "1a"
    let replace = regex::Regex::new(r"\$(\d+)").unwrap().replace_all(replace, "$${$1}");
    Ok(pattern.replace_all(text, &*replace).into_owned())
}

/// Filter/transform a variable value
pub fn filter_variable(vars: &mut HashMap<String, String>, name: &str, filter: &str) -> Result<(), String> {
    let result = filter_text(&vars.get(name).cloned().unwrap_or_default(), filter)?;
    eprintln!("[Variables] Filter '{}' with '{}' = {}", name, filter, brief(&result));
    vars.insert(name.to_string(), result);
    Ok(())
}

pub fn filter_text(current: &str, filter: &str) -> Result<String, String> {
    Ok(match filter {
        "uppercase" => current.to_uppercase(),
        "lowercase" => current.to_lowercase(),
        "trim" => current.trim().to_string(),
        "sort_lines" => {
            let mut lines: Vec<&str> = current.lines().collect();
            lines.sort();
            lines.join("\n")
        }
        "reverse_lines" => {
            let lines: Vec<&str> = current.lines().collect();
            lines.into_iter().rev().collect::<Vec<_>>().join("\n")
        }
        "remove_duplicate_lines" => {
            let mut seen = std::collections::HashSet::new();
            current.lines()
                .filter(|line| seen.insert(line.to_string()))
                .collect::<Vec<_>>()
                .join("\n")
        }
        "length" => current.chars().count().to_string(),
        "word_count" => current.split_whitespace().count().to_string(),
        "line_count" => current.lines().count().to_string(),
        "reverse" => current.chars().rev().collect(),
        "url_encode" => url_encode(current),
        "url_decode" => url_decode(current),
        _ => return Err(format!("Unknown filter: {}", filter)),
    })
}

/// Percent-encode everything but unreserved characters (RFC 3986), as UTF-8
pub fn url_encode(text: &str) -> String {
    text.bytes().map(|b| {
        if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
            (b as char).to_string()
        } else {
            format!("%{:02X}", b)
        }
    }).collect()
}

fn url_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = bytes.get(i + 1..i + 3)
            .filter(|h| h.iter().all(u8::is_ascii_hexdigit))
            .and_then(|h| std::str::from_utf8(h).ok())
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match (bytes[i], hex) {
            (b'%', Some(byte)) => { out.push(byte); i += 3; }
            (b'+', _) => { out.push(b' '); i += 1; }
            (byte, _) => { out.push(byte); i += 1; }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Set a nested dictionary value (dot notation: "key.subkey")
pub fn set_dictionary_value(vars: &mut HashMap<String, String>, name: &str, key: &str, value: &str) -> Result<(), String> {
    eprintln!("[Variables] SetDict '{}.{}' = {}", name, key, brief(value));
    // Store as "varname.key" = value for simple flat dict emulation
    let full_key = format!("{}.{}", name, key);
    vars.insert(full_key, value.to_string());
    Ok(())
}

/// Append text to an existing variable value
pub fn append_variable(vars: &mut HashMap<String, String>, name: &str, text: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();
    let new_val = format!("{}{}", current, text);
    eprintln!("[Variables] Append to '{}': {}", name, brief(text));
    vars.insert(name.to_string(), new_val);
    Ok(())
}

/// Prepend text to an existing variable value
pub fn prepend_variable(vars: &mut HashMap<String, String>, name: &str, text: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();
    let new_val = format!("{}{}", text, current);
    eprintln!("[Variables] Prepend to '{}': {}", name, brief(text));
    vars.insert(name.to_string(), new_val);
    Ok(())
}

/// Extract a substring from a variable by start index and length.
/// Negative start counts from the end. Length of -1 means "to end".
pub fn substring_variable(vars: &mut HashMap<String, String>, name: &str, start: i64, length: i64) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();
    let chars: Vec<char> = current.chars().collect();
    let total = chars.len() as i64;

    // Resolve start: negative means from end
    let resolved_start = if start < 0 {
        (total + start).max(0) as usize
    } else {
        (start as usize).min(chars.len())
    };

    // Resolve length: -1 means to end
    let resolved_len = if length < 0 {
        chars.len() - resolved_start
    } else {
        (length as usize).min(chars.len() - resolved_start)
    };

    let result: String = chars[resolved_start..resolved_start + resolved_len].iter().collect();
    eprintln!("[Variables] Substring '{}' [{}..+{}]", name, resolved_start, resolved_len);
    vars.insert(name.to_string(), result);
    Ok(())
}

/// Set a value at a JSON path (simple dot notation) in a variable
pub fn set_json_value(vars: &mut HashMap<String, String>, name: &str, path: &str, value: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or("{}".to_string());
    eprintln!("[Variables] SetJsonValue '{}' path='{}' value={}", name, path, brief(value));

    // Parse the current value as JSON
    let mut json: serde_json::Value = serde_json::from_str(&current)
        .map_err(|e| format!("Failed to parse '{}' as JSON: {}", name, e))?;

    // Parse the new value - try as JSON first, fall back to string
    let new_value: serde_json::Value = serde_json::from_str(value)
        .unwrap_or_else(|_| serde_json::Value::String(value.to_string()));

    // Navigate dot-separated path
    let parts: Vec<&str> = path.split('.').collect();
    let mut current_node = &mut json;
    for (i, part) in parts.iter().enumerate() {
        if i == parts.len() - 1 {
            // Last part: set the value
            if let Some(obj) = current_node.as_object_mut() {
                obj.insert(part.to_string(), new_value.clone());
            } else {
                return Err(format!("Cannot set path '{}': intermediate value is not an object", path));
            }
        } else {
            // Navigate or create intermediate object
            if !current_node.is_object() {
                return Err(format!("Cannot navigate path '{}': intermediate value is not an object", path));
            }
            let obj = current_node.as_object_mut().unwrap();
            if !obj.contains_key(*part) {
                obj.insert(part.to_string(), serde_json::json!({}));
            }
            current_node = obj.get_mut(*part).unwrap();
        }
    }

    let serialized = serde_json::to_string(&json)
        .map_err(|e| format!("Failed to serialize JSON: {}", e))?;
    vars.insert(name.to_string(), serialized);
    Ok(())
}

/// Destructure a JSON object variable into multiple variables (one per top-level key)
pub fn set_variables_from_json(vars: &mut HashMap<String, String>, source_var: &str) -> Result<(), String> {
    let json_str = vars.get(source_var)
        .cloned()
        .ok_or_else(|| format!("Variable '{}' not found", source_var))?;

    eprintln!("[Variables] Destructuring JSON from '{}'", source_var);

    let json: serde_json::Value = serde_json::from_str(&json_str)
        .map_err(|e| format!("Failed to parse '{}' as JSON: {}", source_var, e))?;

    if let Some(obj) = json.as_object() {
        for (key, val) in obj {
            let string_val = match val {
                serde_json::Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            eprintln!("[Variables]   '{}' = {}", key, brief(&string_val));
            vars.insert(key.clone(), string_val);
        }
    } else {
        return Err(format!("Variable '{}' is not a JSON object", source_var));
    }

    Ok(())
}

/// Extract components from a file path and store them as separate variables.
/// Sets: {prefix}_dir, {prefix}_filename, {prefix}_extension, {prefix}_stem
pub fn split_path(vars: &mut HashMap<String, String>, path: &str, variable_prefix: &str) -> Result<(), String> {
    eprintln!("[Variables] SplitPath '{}' prefix='{}'", path, variable_prefix);

    let p = std::path::Path::new(path);

    let dir = p.parent()
        .map(|d| d.to_string_lossy().to_string())
        .unwrap_or_default();

    let filename = p.file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_default();

    let extension = p.extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();

    let stem = p.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();

    vars.insert(format!("{}_dir", variable_prefix), dir);
    vars.insert(format!("{}_filename", variable_prefix), filename);
    vars.insert(format!("{}_extension", variable_prefix), extension);
    vars.insert(format!("{}_stem", variable_prefix), stem);

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars(pairs: &[(&str, &str)]) -> HashMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    fn calc(expression: &str, v: &[(&str, &str)]) -> Result<String, String> {
        let mut vars = vars(v);
        set_variable_calc(&mut vars, "result", expression)?;
        Ok(vars["result"].clone())
    }

    fn filter(value: &str, name: &str) -> String {
        let mut vars = vars(&[("v", value)]);
        filter_variable(&mut vars, "v", name).unwrap();
        vars["v"].clone()
    }

    #[test]
    fn precedence_and_parentheses() {
        assert_eq!(eval_math("2 + 3 * 4"), Ok(14.0));
        assert_eq!(eval_math("(2 + 3) * 4"), Ok(20.0));
        assert_eq!(eval_math("10 - 4 - 3"), Ok(3.0));
        assert_eq!(eval_math("20 / 4 / 5"), Ok(1.0));
        assert_eq!(eval_math("1.5 * 2"), Ok(3.0));
        assert_eq!(eval_math("10 % 4 % 3"), Ok(2.0));
    }

    #[test]
    fn signs() {
        assert_eq!(eval_math("-5 + 2"), Ok(-3.0));
        assert_eq!(eval_math("3 - -2"), Ok(5.0));
        assert_eq!(eval_math("-(2 + 3)"), Ok(-5.0));
        assert_eq!(eval_math("10 / -(2)"), Ok(-5.0));
        assert_eq!(eval_math("+4"), Ok(4.0));
    }

    #[test]
    fn broken_expressions() {
        assert_eq!(eval_math(""), Ok(0.0));
        assert_eq!(eval_math("(2 + 3"), Ok(5.0));
        assert_eq!(eval_math("2 +"), Ok(2.0));
        assert!(eval_math("1 / 0").is_err());
        assert!(eval_math("1 % 0").is_err());
        assert!(eval_math("1.2.3").is_err());
    }

    #[test]
    fn variables_in_expressions() {
        let v = [("a", "7"), ("b", "-3"), ("Meine Zahl", "2")];
        assert_eq!(calc("%a% + 1", &v).unwrap(), "8");
        assert_eq!(calc("%Variable%a% * 2", &v).unwrap(), "14");
        assert_eq!(calc("{{a}} - %b%", &v).unwrap(), "10");
        assert_eq!(calc("%a% % 4 % %Meine Zahl%", &v).unwrap(), "1");
        assert_eq!(calc("10 % 3 % 2", &v).unwrap(), "1");
        assert_eq!(calc("%unknown% + %Variable%nope% + 5", &v).unwrap(), "5");
        assert_eq!(calc("7 / 2", &v).unwrap(), "3.5");
    }

    #[test]
    fn text_filters() {
        assert_eq!(filter("straße", "uppercase"), "STRASSE");
        assert_eq!(filter("ÄB", "lowercase"), "äb");
        assert_eq!(filter("  a b ", "trim"), "a b");
        assert_eq!(filter("äöü", "length"), "3");
        assert_eq!(filter("a  b\nc", "word_count"), "3");
        assert_eq!(filter("a\nb\nc", "line_count"), "3");
        assert_eq!(filter("abä", "reverse"), "äba");
        assert!(filter_variable(&mut vars(&[]), "v", "nope").is_err());
    }

    #[test]
    fn line_filters() {
        assert_eq!(filter("b\na\nc", "sort_lines"), "a\nb\nc");
        assert_eq!(filter("a\nb", "reverse_lines"), "b\na");
        assert_eq!(filter("a\nb\na", "remove_duplicate_lines"), "a\nb");
    }

    #[test]
    fn url_filters_use_utf8() {
        assert_eq!(filter("a b&ü€", "url_encode"), "a%20b%26%C3%BC%E2%82%AC");
        assert_eq!(filter("a%20b+c%26%C3%BC%E2%82%AC", "url_decode"), "a b c&ü€");
        assert_eq!(filter("100% %zz %4", "url_decode"), "100% %zz %4");
    }

    #[test]
    fn substrings_count_characters() {
        for (start, length, expected) in [(1, 2, "öü"), (-2, -1, "üß"), (0, 99, "äöüß"), (9, 1, "")] {
            let mut v = vars(&[("v", "äöüß")]);
            substring_variable(&mut v, "v", start, length).unwrap();
            assert_eq!(v["v"], expected);
        }
    }

    #[test]
    fn json_values() {
        let mut v = vars(&[("j", r#"{"a":{"b":1}}"#)]);
        set_json_value(&mut v, "j", "a.c", "2").unwrap();
        set_json_value(&mut v, "j", "x.y", "text").unwrap();
        let json: serde_json::Value = serde_json::from_str(&v["j"]).unwrap();
        assert_eq!(json, serde_json::json!({ "a": { "b": 1, "c": 2 }, "x": { "y": "text" } }));
        assert!(set_json_value(&mut v, "j", "a.b.c", "1").is_err());
    }

    #[test]
    fn append_prepend_replace() {
        let mut v = vars(&[("v", "b")]);
        append_variable(&mut v, "v", "c").unwrap();
        prepend_variable(&mut v, "v", "a").unwrap();
        search_replace(&mut v, "v", "b", "-", false).unwrap();
        assert_eq!(v["v"], "a-c");
    }
}
