//! What may go into the log. The log must not contain what a macro types,
//! reads or sends, and never a bot token.

use serde_json::Value;

/// Length instead of content, for values that come from the user or a macro.
pub fn brief(text: &str) -> String {
    format!("<{} chars>", text.chars().count())
}

/// Address without query and credentials, both may carry secrets.
pub fn brief_url(url: &str) -> String {
    let end = url.find(['?', '#']).unwrap_or(url.len());
    let base = &url[..end];
    match base.split_once("://") {
        Some((scheme, rest)) => {
            let host_end = rest.find('/').unwrap_or(rest.len());
            let host_start = rest[..host_end].rfind('@').map_or(0, |i| i + 1);
            mask_tokens(&format!("{}://{}", scheme, &rest[host_start..]))
        }
        None => mask_tokens(base),
    }
}

/// Replace Telegram bot tokens (`123456789:AA…`) in a text.
pub fn mask_tokens(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut copied = 0;
    let mut i = 0;
    while i < bytes.len() {
        if !bytes[i].is_ascii_digit() {
            i += 1;
            continue;
        }
        let digits_end = i + bytes[i..].iter().take_while(|b| b.is_ascii_digit()).count();
        let mut end = digits_end;
        if digits_end - i >= 6 && bytes.get(digits_end) == Some(&b':') {
            let secret = bytes[digits_end + 1..].iter()
                .take_while(|b| b.is_ascii_alphanumeric() || **b == b'_' || **b == b'-')
                .count();
            if secret >= 20 {
                end = digits_end + 1 + secret;
                out.push_str(&text[copied..i]);
                out.push_str("<token>");
                copied = end;
            }
        }
        i = end;
    }
    out.push_str(&text[copied..]);
    out
}

/// One line about a request: enough to follow what happens, no contents.
pub fn describe_params(params: Option<&Value>) -> String {
    let Some(params) = params.and_then(|p| p.as_object()) else {
        return "no params".to_string();
    };
    let mut parts = Vec::new();
    for (key, value) in params {
        parts.push(match (key.as_str(), value) {
            ("macro", Value::Object(m)) => format!(
                "macro={} actions={}",
                m.get("id").and_then(|v| v.as_str()).unwrap_or("?"),
                m.get("actions").and_then(|v| v.as_array()).map_or(0, |a| a.len()),
            ),
            ("macro_id" | "trigger_id" | "type" | "mode", Value::String(s)) => {
                format!("{}={}", key, mask_tokens(s))
            }
            (_, Value::Bool(b)) => format!("{}={}", key, b),
            _ => key.clone(),
        });
    }
    parts.join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const TOKEN: &str = "123456789:AAExampleExampleExampleExample_0-9";

    #[test]
    fn request_log_has_no_contents_and_no_token() {
        let params = json!({ "macro": {
            "id": "m1",
            "name": "Login",
            "actions": [{ "id": "a", "type": "type_text", "params": { "text": "geheim123" } }],
            "variables": [{ "name": "pw", "value": "geheim123" }],
            "telegram_bot_token": TOKEN,
        }});
        let line = describe_params(Some(&params));
        assert_eq!(line, "macro=m1 actions=1");
    }

    #[test]
    fn answers_and_trigger_texts_are_left_out() {
        let answer = describe_params(Some(&json!({ "value": "geheim", "cancelled": false })));
        assert!(!answer.contains("geheim") && answer.contains("cancelled=false"));
        let trigger = describe_params(Some(&json!({
            "macro_id": "m1", "trigger_id": "t1", "type": "typed_string",
            "config": { "string": "geheim" },
        })));
        assert!(!trigger.contains("geheim") && trigger.contains("type=typed_string"));
        assert_eq!(describe_params(None), "no params");
    }

    #[test]
    fn tokens_are_masked_everywhere() {
        let text = format!("GET /bot{}/sendMessage at 12:30, id 1234567", TOKEN);
        assert_eq!(mask_tokens(&text), "GET /bot<token>/sendMessage at 12:30, id 1234567");
        assert_eq!(mask_tokens("Größe 10:20"), "Größe 10:20");
    }

    #[test]
    fn urls_lose_query_and_credentials() {
        assert_eq!(brief_url("https://me:pw@host.test/a?key=1#x"), "https://host.test/a");
        assert_eq!(brief_url("https://host.test"), "https://host.test");
        assert_eq!(brief("äöü"), "<3 chars>");
    }
}
