use std::collections::HashMap;

/// Set a variable to a text value
pub fn set_variable(vars: &mut HashMap<String, String>, name: &str, value: &str) -> Result<(), String> {
    eprintln!("[Variables] Set '{}' = '{}'", name, value);
    vars.insert(name.to_string(), value.to_string());
    Ok(())
}

/// Evaluate a simple math expression and store result in a variable
pub fn set_variable_calc(vars: &mut HashMap<String, String>, name: &str, expression: &str) -> Result<(), String> {
    // Substitute variables in the expression (KM-style %Variable%Name%)
    let mut expr = expression.to_string();
    // Handle %Variable%Name% pattern (KM style)
    loop {
        if let Some(start) = expr.find("%Variable%") {
            let rest = &expr[start + 10..];
            if let Some(end) = rest.find('%') {
                let var_name = &rest[..end];
                let val = vars.get(var_name).cloned().unwrap_or_default();
                expr = format!("{}{}{}", &expr[..start], val, &rest[end + 1..]);
                continue;
            }
        }
        break;
    }
    // Handle simple %Name% pattern
    for (k, v) in vars.iter() {
        expr = expr.replace(&format!("%{}%", k), v);
    }
    // Strip any remaining unresolved %...% references → 0
    let mut cleaned = expr.clone();
    loop {
        if let Some(start) = cleaned.find('%') {
            if let Some(end) = cleaned[start + 1..].find('%') {
                cleaned = format!("{}0{}", &cleaned[..start], &cleaned[start + 1 + end + 1..]);
                continue;
            }
        }
        break;
    }

    eprintln!("[Variables] Calc '{}' = eval('{}')", name, cleaned);
    let result = eval_math(&cleaned)?;
    vars.insert(name.to_string(), result.to_string());
    Ok(())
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
            '+' | '-' => {
                // Handle unary minus
                let is_unary = tokens.is_empty() || matches!(tokens.last(), Some(Token::Op(_)) | Some(Token::LParen));
                if is_unary && c == '-' {
                    chars.next();
                    // Read the number
                    let mut num_str = String::from("-");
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
                } else {
                    tokens.push(Token::Op(c));
                    chars.next();
                }
            }
            '*' | '/' | '%' => {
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

    let result = if is_regex {
        // Simple regex support (would need regex crate for full support)
        // For now, use basic string replacement
        eprintln!("[Variables] Regex search/replace not fully implemented, using literal");
        current.replace(search, replace)
    } else {
        current.replace(search, replace)
    };

    eprintln!("[Variables] SearchReplace '{}': '{}' -> '{}' = '{}'", name, search, replace, result);
    vars.insert(name.to_string(), result);
    Ok(())
}

/// Filter/transform a variable value
pub fn filter_variable(vars: &mut HashMap<String, String>, name: &str, filter: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();

    let result = match filter {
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
        "length" => current.len().to_string(),
        "word_count" => current.split_whitespace().count().to_string(),
        "line_count" => current.lines().count().to_string(),
        "reverse" => current.chars().rev().collect(),
        "url_encode" => {
            current.chars().map(|c| {
                if c.is_ascii_alphanumeric() || "-_.~".contains(c) {
                    c.to_string()
                } else {
                    format!("%{:02X}", c as u32)
                }
            }).collect()
        }
        "url_decode" => {
            let mut result = String::new();
            let mut chars = current.chars();
            while let Some(c) = chars.next() {
                if c == '%' {
                    let hex: String = chars.by_ref().take(2).collect();
                    if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                        result.push(byte as char);
                    }
                } else if c == '+' {
                    result.push(' ');
                } else {
                    result.push(c);
                }
            }
            result
        }
        _ => return Err(format!("Unknown filter: {}", filter)),
    };

    eprintln!("[Variables] Filter '{}' with '{}' = '{}'", name, filter, result);
    vars.insert(name.to_string(), result);
    Ok(())
}

/// Set a nested dictionary value (dot notation: "key.subkey")
pub fn set_dictionary_value(vars: &mut HashMap<String, String>, name: &str, key: &str, value: &str) -> Result<(), String> {
    eprintln!("[Variables] SetDict '{}.{}' = '{}'", name, key, value);
    // Store as "varname.key" = value for simple flat dict emulation
    let full_key = format!("{}.{}", name, key);
    vars.insert(full_key, value.to_string());
    Ok(())
}

/// Append text to an existing variable value
pub fn append_variable(vars: &mut HashMap<String, String>, name: &str, text: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();
    let new_val = format!("{}{}", current, text);
    eprintln!("[Variables] Append to '{}': '{}' -> '{}'", name, current, new_val);
    vars.insert(name.to_string(), new_val);
    Ok(())
}

/// Prepend text to an existing variable value
pub fn prepend_variable(vars: &mut HashMap<String, String>, name: &str, text: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or_default();
    let new_val = format!("{}{}", text, current);
    eprintln!("[Variables] Prepend to '{}': '{}' -> '{}'", name, current, new_val);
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
    eprintln!("[Variables] Substring '{}' [{}..+{}] = '{}'", name, resolved_start, resolved_len, result);
    vars.insert(name.to_string(), result);
    Ok(())
}

/// Set a value at a JSON path (simple dot notation) in a variable
pub fn set_json_value(vars: &mut HashMap<String, String>, name: &str, path: &str, value: &str) -> Result<(), String> {
    let current = vars.get(name).cloned().unwrap_or("{}".to_string());
    eprintln!("[Variables] SetJsonValue '{}' path='{}' value='{}'", name, path, value);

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
            eprintln!("[Variables]   '{}' = '{}'", key, string_val);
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
