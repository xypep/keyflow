//! Hands macro variables to shell scripts as environment variables.
//!
//! A value must never become code: clipboard text like `"; Remove-Item …` has
//! to stay text. So `%name%` in a script turns into a reference to `KF_name`
//! instead of the value itself. Plain numbers outside of strings are the one
//! exception, they are inserted directly so that `if (%n% -gt 5)` still
//! compares numbers.

use crate::executor::template::{reference_at, Variables};
use crate::process::{is_ps_double_quote, is_ps_single_quote};
use std::collections::{BTreeMap, HashSet};

/// Windows does not accept longer environment variables.
const MAX_VALUE_UTF16: usize = 32_000;
/// Stands for a literal `!` in cmd scripts that use delayed expansion.
const BANG: &str = "KF__BANG";

#[derive(Debug)]
pub struct PreparedScript {
    pub script: String,
    pub env: Vec<(String, String)>,
    /// cmd only: run with `/V:ON`, the script contains `!KF_name!` references.
    pub delayed_expansion: bool,
}

pub fn prepare(shell: &str, script: &str, vars: &Variables) -> Result<PreparedScript, String> {
    let names = env_names(vars);
    let mut used = Vec::new();
    let mut prepared = if shell == "cmd" {
        prepare_cmd(script, vars, &names, &mut used)
    } else {
        let mut scanner = PsScanner { rest: script, out: String::new(), vars, names: &names, used: &mut used };
        scanner.code(false);
        PreparedScript { script: scanner.out, env: Vec::new(), delayed_expansion: false }
    };

    for (name, env_name) in &names {
        let value = &vars[*name];
        let fits = !value.contains('\0') && value.encode_utf16().count() <= MAX_VALUE_UTF16;
        if fits {
            prepared.env.push((env_name.clone(), value.clone()));
        } else if used.contains(name) {
            return Err(format!(
                "Variable '{}' is too long for a script (max. {} characters)", name, MAX_VALUE_UTF16
            ));
        }
    }
    if prepared.delayed_expansion {
        prepared.env.push((BANG.to_string(), "!".to_string()));
    }
    Ok(prepared)
}

/// Environment name for each variable: `KF_` plus the name, with everything
/// but letters, digits and `_` replaced by `_`.
fn env_names(vars: &Variables) -> BTreeMap<&str, String> {
    let mut names: Vec<&str> = vars.keys().map(|k| k.as_str()).collect();
    names.sort_unstable();
    let mut taken = HashSet::from([BANG.to_string()]);
    let mut result = BTreeMap::new();
    for name in names {
        let base: String = "KF_".chars()
            .chain(name.chars().map(|c| if c.is_alphanumeric() { c } else { '_' }))
            .collect();
        let mut env_name = base.clone();
        let mut n = 2;
        // Environment names are not case-sensitive
        while !taken.insert(env_name.to_uppercase()) {
            env_name = format!("{}_{}", base, n);
            n += 1;
        }
        result.insert(name, env_name);
    }
    result
}

fn is_plain_number(value: &str) -> bool {
    let digits = value.strip_prefix('-').unwrap_or(value);
    let mut parts = digits.splitn(2, '.');
    let ok = |p: &str| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit());
    value.len() <= 32 && parts.next().is_some_and(ok) && parts.next().map_or(true, ok)
}

fn prepare_cmd<'a>(
    script: &'a str,
    vars: &'a Variables,
    names: &BTreeMap<&'a str, String>,
    used: &mut Vec<&'a str>,
) -> PreparedScript {
    // %name% would be pasted into the line before cmd parses it, so a value
    // could add commands. !name! is expanded after parsing.
    let mut out = String::new();
    let mut plain = String::new();
    let mut delayed = false;
    let mut rest = script;
    while let Some(c) = rest.chars().next() {
        if let Some((len, name)) = reference_at(rest, vars) {
            let value = &vars[name];
            if is_plain_number(value) {
                out.push_str(value);
                plain.push_str(value);
            } else {
                delayed = true;
                used.push(name);
                out.push_str(&format!("!{}!", names[name]));
            }
            rest = &rest[len..];
            continue;
        }
        plain.push(c);
        if c == '!' {
            out.push_str(&format!("!{}!", BANG));
        } else {
            out.push(c);
        }
        rest = &rest[c.len_utf8()..];
    }
    PreparedScript { script: if delayed { out } else { plain }, env: Vec::new(), delayed_expansion: delayed }
}

/// Walks through a PowerShell script and replaces references depending on
/// where they stand. Single-quoted strings do not expand variables, so those
/// that contain a reference become double-quoted ones with the same content.
struct PsScanner<'s, 'a> {
    rest: &'a str,
    out: String,
    vars: &'a Variables,
    names: &'s BTreeMap<&'a str, String>,
    used: &'s mut Vec<&'a str>,
}

impl<'a> PsScanner<'_, 'a> {
    fn copy(&mut self, len: usize) {
        self.out.push_str(&self.rest[..len]);
        self.rest = &self.rest[len..];
    }

    fn copy_char(&mut self) {
        self.copy(self.rest.chars().next().map_or(0, char::len_utf8));
    }

    fn env_ref(&mut self, name: &'a str) -> String {
        self.used.push(name);
        format!("${{env:{}}}", self.names[name])
    }

    /// Script code up to the end, or up to the `)` of a `$(…)` in a string.
    fn code(&mut self, in_subexpression: bool) {
        let mut depth = 0;
        let mut token_start = true;
        while let Some(c) = self.rest.chars().next() {
            if let Some((len, name)) = reference_at(self.rest, self.vars) {
                let text = if is_plain_number(&self.vars[name]) {
                    self.vars[name].clone()
                } else {
                    self.env_ref(name)
                };
                self.out.push_str(&text);
                self.rest = &self.rest[len..];
                token_start = false;
                continue;
            }
            if self.rest.starts_with("<#") {
                let end = self.rest.find("#>").map_or(self.rest.len(), |i| i + 2);
                self.copy(end);
                continue;
            }
            if c == '#' && token_start {
                let end = self.rest.find('\n').unwrap_or(self.rest.len());
                self.copy(end);
                continue;
            }
            if c == '@' && self.here_string() {
                token_start = false;
                continue;
            }
            if c == '`' {
                self.copy_char();
                self.copy_char();
                token_start = false;
                continue;
            }
            if is_ps_single_quote(c) {
                self.single_quoted();
                token_start = false;
                continue;
            }
            if is_ps_double_quote(c) {
                self.copy_char();
                self.double_quoted();
                token_start = false;
                continue;
            }
            self.copy_char();
            match c {
                '(' => depth += 1,
                ')' if depth == 0 && in_subexpression => return,
                ')' => depth -= 1,
                _ => {}
            }
            token_start = c.is_whitespace() || matches!(c, '(' | ')' | '{' | '}' | ';' | '|' | '&' | ',' | '=');
        }
    }

    /// After the opening quote of an expandable string.
    fn double_quoted(&mut self) {
        while let Some(c) = self.rest.chars().next() {
            if let Some((len, name)) = reference_at(self.rest, self.vars) {
                let text = self.env_ref(name);
                self.out.push_str(&text);
                self.rest = &self.rest[len..];
            } else if self.rest.starts_with("$(") {
                self.copy(2);
                self.code(true);
            } else if c == '`' {
                self.copy_char();
                self.copy_char();
            } else if is_ps_double_quote(c) {
                self.copy_char();
                if self.rest.starts_with(is_ps_double_quote) {
                    self.copy_char(); // doubled quote, still inside
                } else {
                    return;
                }
            } else {
                self.copy_char();
            }
        }
    }

    fn single_quoted(&mut self) {
        let open = self.rest.chars().next().map_or(0, char::len_utf8);
        let body = &self.rest[open..];
        let mut content = String::new();
        let mut chars = body.char_indices().peekable();
        let mut end = body.len();
        let mut consumed = body.len();
        while let Some((i, c)) = chars.next() {
            if is_ps_single_quote(c) {
                match chars.peek() {
                    Some((_, next)) if is_ps_single_quote(*next) => {
                        content.push(*next);
                        chars.next();
                        continue;
                    }
                    _ => {
                        end = i;
                        consumed = i + c.len_utf8();
                        break;
                    }
                }
            }
            content.push(c);
        }
        if self.has_reference(&body[..end]) {
            self.out.push('"');
            self.expandable(&body[..end], true);
            self.out.push('"');
            self.rest = &self.rest[open + consumed..];
        } else {
            self.copy(open + consumed);
        }
    }

    /// `@'…'@` and `@"…"@`. Returns false if this is not a here-string.
    fn here_string(&mut self) -> bool {
        let mut chars = self.rest.chars();
        chars.next();
        let Some(quote) = chars.next() else { return false };
        let single = is_ps_single_quote(quote);
        if !single && !is_ps_double_quote(quote) {
            return false;
        }
        let header = 1 + quote.len_utf8();
        let Some(newline) = self.rest[header..].find('\n') else { return false };
        if !self.rest[header..header + newline].trim().is_empty() {
            return false;
        }
        let body_start = header + newline;
        let body = &self.rest[body_start..];
        // Ends with a quote at the start of a line, followed by @
        let mut end = None;
        for (i, _) in body.match_indices('\n') {
            let mut tail = body[i + 1..].chars();
            let closes = tail.next().is_some_and(|c| {
                if single { is_ps_single_quote(c) } else { is_ps_double_quote(c) }
            });
            if closes && tail.next() == Some('@') {
                end = Some(i);
                break;
            }
        }
        let Some(end) = end else { return false };
        let closing: usize = body[end + 1..].chars().take(2).map(char::len_utf8).sum();
        let total = body_start + end + 1 + closing;
        let content = &body[1..end.max(1)];
        if !self.has_reference(content) {
            self.copy(total);
            return true;
        }
        self.out.push_str("@\"\n");
        self.expandable(content, single);
        self.out.push_str("\n\"@");
        self.rest = &self.rest[total..];
        true
    }

    fn has_reference(&self, text: &str) -> bool {
        text.char_indices().any(|(i, _)| reference_at(&text[i..], self.vars).is_some())
    }

    /// Write string content for a double-quoted string. `literal` content comes
    /// from a single-quoted one: escape what would now be special.
    fn expandable(&mut self, mut text: &'a str, literal: bool) {
        while let Some(c) = text.chars().next() {
            if let Some((len, name)) = reference_at(text, self.vars) {
                let reference = self.env_ref(name);
                self.out.push_str(&reference);
                text = &text[len..];
                continue;
            }
            text = &text[c.len_utf8()..];
            if literal && is_ps_single_quote(c) && text.starts_with(is_ps_single_quote) {
                // '' in a single-quoted string is one quote
                let next = text.chars().next().unwrap_or(c);
                self.out.push(next);
                text = &text[next.len_utf8()..];
                continue;
            }
            if literal && (c == '$' || c == '`' || is_ps_double_quote(c)) {
                self.out.push('`');
            }
            self.out.push(c);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars(pairs: &[(&str, &str)]) -> Variables {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    fn ps(script: &str) -> String {
        prepare("powershell", script, &vars(&[("x", "a'; \"calc"), ("n", "10")])).unwrap().script
    }

    #[test]
    fn powershell_references_fit_their_context() {
        assert_eq!(ps("Write-Output %x%"), "Write-Output ${env:KF_x}");
        assert_eq!(ps("\"Hi %x%\""), "\"Hi ${env:KF_x}\"");
        assert_eq!(ps("'$a `n %x% \"q\" it''s'"), "\"`$a ``n ${env:KF_x} `\"q`\" it's\"");
        assert_eq!(ps("'plain $a'; \"%x%\""), "'plain $a'; \"${env:KF_x}\"");
        assert_eq!(ps("\"$(Get-X '%x%')\" + %x%"), "\"$(Get-X \"${env:KF_x}\")\" + ${env:KF_x}");
        assert_eq!(ps("@'\n$a %x%\n'@"), "@\"\n`$a ${env:KF_x}\n\"@");
    }

    #[test]
    fn powershell_numbers_stay_numbers_in_code() {
        assert_eq!(ps("if (%n% -gt 5) { \"%n%\" }"), "if (10 -gt 5) { \"${env:KF_n}\" }");
    }

    #[test]
    fn powershell_comments_and_operators_are_left_alone() {
        assert_eq!(ps("# it's %x%\n%x%"), "# it's %x%\n${env:KF_x}");
        assert_eq!(ps("1..3 | % { $_ % 2 }"), "1..3 | % { $_ % 2 }");
        assert_eq!(ps("a#b '%x%'"), "a#b \"${env:KF_x}\"");
    }

    #[test]
    fn cmd_uses_delayed_expansion_only_when_needed() {
        let v = vars(&[("x", "a & calc"), ("n", "3")]);
        let p = prepare("cmd", "echo Hi! %x% %n% %PATH%", &v).unwrap();
        assert_eq!(p.script, "echo Hi!KF__BANG! !KF_x! 3 %PATH%");
        assert!(p.delayed_expansion);
        let p = prepare("cmd", "echo Hi! %n%", &v).unwrap();
        assert_eq!(p.script, "echo Hi! 3");
        assert!(!p.delayed_expansion);
    }

    #[test]
    fn environment_names_are_valid_and_unique() {
        let v = vars(&[("Meine Größe", "1"), ("a b", "2"), ("a_b", "3"), ("A_B", "4")]);
        let names = env_names(&v);
        assert_eq!(names["Meine Größe"], "KF_Meine_Größe");
        let unique: HashSet<_> = names.values().map(|n| n.to_uppercase()).collect();
        assert_eq!(unique.len(), 4);
    }

    #[test]
    fn too_long_values_are_reported_only_when_used() {
        let v = vars(&[("big", &"x".repeat(40_000))]);
        assert!(prepare("powershell", "%big%", &v).is_err());
        assert!(prepare("powershell", "Get-Date", &v).unwrap().env.is_empty());
    }

    #[test]
    fn plain_numbers() {
        for ok in ["0", "42", "-3", "3.5", "-0.25"] {
            assert!(is_plain_number(ok), "{ok}");
        }
        for bad in ["", "-", ".5", "5.", "1e5", "1 ", "0x1", "1;calc", "--1"] {
            assert!(!is_plain_number(bad), "{bad}");
        }
    }
}
