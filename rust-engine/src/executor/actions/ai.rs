//! The action "Ask AI": sends a text to Claude, ChatGPT or Ollama.

use crate::executor::ExecError;
use crate::http::{describe, service, Http, NoAnswer};
use crate::logging::brief;
use crate::{cancel, secrets};
use anthropic::types::beta::messages::{BetaFallbacksParam, BetaMessageParam, BetaStopReason, MessageCreateParams};
use anthropic::{ApiErrorKind, CallError, Client};
use serde_json::{json, Value};
use std::time::Duration;

/// Long enough for several pages, and the limit of what one question can cost
const MAX_TOKENS: i64 = 16_000;

pub struct Question<'a> {
    pub provider: &'a str,
    pub model: &'a str,
    pub prompt: &'a str,
    /// How the AI should behave, can be empty
    pub system: &'a str,
    pub ollama_url: &'a str,
    pub timeout: Duration,
}

/// A service with the key for it. Macros cannot change where keys are sent.
enum Service<'a> {
    Claude { address: String, key: String },
    OpenAi { address: String, key: String },
    Ollama { address: &'a str },
}

pub fn ask(question: &Question) -> Result<String, ExecError> {
    let key = |name: &str, label: &str| {
        secrets::get(name).map_err(ExecError::ActionError)?.ok_or_else(|| {
            ExecError::ActionError(format!("There is no API key for {label}. Add it in Settings → AI services"))
        })
    };
    let service = match question.provider {
        "claude" => Service::Claude { address: service("https://api.anthropic.com"), key: key("claude", "Claude")? },
        "openai" => Service::OpenAi { address: service("https://api.openai.com"), key: key("openai", "ChatGPT")? },
        "ollama" => Service::Ollama { address: question.ollama_url },
        other => return Err(ExecError::ActionError(format!("Unknown AI service: {other}"))),
    };
    ask_service(question, &service)
}

fn ask_service(question: &Question, service: &Service) -> Result<String, ExecError> {
    let fail = |text: String| Err(ExecError::ActionError(text));
    if question.prompt.trim().is_empty() {
        return fail("The question for the AI is empty".into());
    }
    if question.model.trim().is_empty() {
        return fail("No AI model is chosen".into());
    }
    eprintln!("[AI] Asking {}, model {}: {}", question.provider, question.model, brief(question.prompt));
    let http = Http::new().map_err(ExecError::ActionError)?;
    let work = async {
        match service {
            Service::Claude { address, key } => claude(question, address, key).await,
            Service::OpenAi { address, key } => openai(&http.client, question, address, key).await,
            Service::Ollama { address } => ollama(&http.client, question, address).await,
        }
    };
    let answer = match http.wait(work, question.timeout, cancel::is_cancelled) {
        Ok(answer) => answer,
        Err(NoAnswer::Stopped) => return Err(ExecError::Cancelled),
        Err(NoAnswer::TimedOut) => Err(format!("The AI did not answer within {} s", question.timeout.as_secs())),
    };
    match answer.map(|text| text.trim().to_string()) {
        Ok(text) if text.is_empty() => fail("The AI gave an empty answer".into()),
        Ok(text) => {
            eprintln!("[AI] Answer: {}", brief(&text));
            Ok(text)
        }
        Err(text) => fail(match service {
            // No service should repeat the key, but this text ends up in the history
            Service::Claude { key, .. } | Service::OpenAi { key, .. } => text.replace(key.as_str(), "<key>"),
            Service::Ollama { .. } => text,
        }),
    }
}

const CUT_OFF: &str = "The answer of the AI is too long and was cut off. Ask for a shorter one";

async fn claude(question: &Question<'_>, address: &str, key: &str) -> Result<String, String> {
    let client = Client::builder().api_key(key).base_url(address).build().map_err(|e| format!("Claude: {e}"))?;
    let mut params = MessageCreateParams::new(question.model.trim(), [BetaMessageParam::user(question.prompt)], MAX_TOKENS);
    if !question.system.trim().is_empty() {
        params = params.system(question.system);
    }
    if has_fallback(question.model.trim()) {
        params = params.add_beta("server-side-fallback-2026-07-01").fallbacks(BetaFallbacksParam::Default);
    }
    let message = client.beta().messages().create(params).await.map_err(|e| match e {
        CallError::Api(e) => match e.kind() {
            ApiErrorKind::Authentication => "Claude does not accept the API key. Check it in Settings → AI services".to_string(),
            ApiErrorKind::NotFound => format!("Claude does not know the model “{}”", question.model),
            ApiErrorKind::RateLimit => "Claude: too many requests, or the spending limit is reached".to_string(),
            ApiErrorKind::Overloaded => "Claude is overloaded, try again later".to_string(),
            _ => format!("Claude: {}", e.message().map_or_else(|| format!("error {}", e.status()), str::to_string)),
        },
        CallError::Connection(_) => "Claude cannot be reached. Check the internet connection".to_string(),
        other => format!("Claude: {other}"),
    })?;
    match message.stop_reason {
        Some(BetaStopReason::Refusal) => Err("Claude declined to answer this question".to_string()),
        Some(BetaStopReason::MaxTokens) => Err(CUT_OFF.to_string()),
        _ => Ok(message.text()),
    }
}

/// These models can decline harmless questions by mistake. Claude then lets
/// another model answer. Others refuse requests with this setting.
fn has_fallback(model: &str) -> bool {
    ["claude-fable-5", "claude-opus-5", "claude-sonnet-5-5", "claude-sonnet-5-6"].iter().any(|known| model.starts_with(known))
}

async fn openai(client: &reqwest::Client, question: &Question<'_>, address: &str, key: &str) -> Result<String, String> {
    let mut body = json!({ "model": question.model.trim(), "input": question.prompt, "max_output_tokens": MAX_TOKENS, "store": false });
    if !question.system.trim().is_empty() {
        body["instructions"] = question.system.into();
    }
    let request = client.post(format!("{address}/v1/responses")).bearer_auth(key).json(&body);
    let response = request.send().await.map_err(|e| {
        if e.is_connect() { "ChatGPT cannot be reached. Check the internet connection".to_string() } else { format!("ChatGPT: {}", describe(e)) }
    })?;
    let (status, answer) = read(response).await?;
    match status {
        200..=299 => {}
        401 => return Err("ChatGPT does not accept the API key. Check it in Settings → AI services".into()),
        _ => return Err(format!("ChatGPT: {}", answer["error"]["message"].as_str().map_or_else(|| format!("error {status}"), str::to_string))),
    }
    if answer["status"] == "incomplete" {
        return Err(if answer["incomplete_details"]["reason"] == "max_output_tokens" { CUT_OFF.into() } else { "ChatGPT declined to answer this question".into() });
    }
    if answer["status"] == "failed" {
        return Err(format!("ChatGPT: {}", answer["error"]["message"].as_str().unwrap_or("the request failed")));
    }
    let parts: Vec<&Value> = answer["output"].as_array().into_iter().flatten()
        .filter_map(|item| item["content"].as_array()).flatten().collect();
    if parts.iter().any(|part| part["type"] == "refusal") {
        return Err("ChatGPT declined to answer this question".into());
    }
    Ok(parts.iter().filter(|part| part["type"] == "output_text").filter_map(|part| part["text"].as_str()).collect())
}

async fn ollama(client: &reqwest::Client, question: &Question<'_>, address: &str) -> Result<String, String> {
    let address = address.trim().trim_end_matches('/');
    if !address.starts_with("http://") && !address.starts_with("https://") {
        return Err("The address of Ollama has to begin with http://".into());
    }
    let mut messages = vec![json!({ "role": "user", "content": question.prompt })];
    if !question.system.trim().is_empty() {
        messages.insert(0, json!({ "role": "system", "content": question.system }));
    }
    let body = json!({ "model": question.model.trim(), "messages": messages, "stream": false });
    let response = client.post(format!("{address}/api/chat")).json(&body).send().await.map_err(|e| {
        if e.is_connect() { format!("Ollama does not answer at {address}. Is it running?") } else { format!("Ollama: {}", describe(e)) }
    })?;
    let (status, answer) = read(response).await?;
    if status == 404 {
        return Err(format!("Ollama does not have the model “{0}”. Get it with: ollama pull {0}", question.model.trim()));
    }
    if !(200..300).contains(&status) {
        return Err(format!("Ollama: {}", answer["error"].as_str().map_or_else(|| format!("error {status}"), str::to_string)));
    }
    if answer["done_reason"] == "length" {
        return Err(CUT_OFF.into());
    }
    Ok(answer["message"]["content"].as_str().unwrap_or("").to_string())
}

/// Status and content. An error page of a proxy is not JSON.
async fn read(response: reqwest::Response) -> Result<(u16, Value), String> {
    let status = response.status().as_u16();
    let data = response.bytes().await.map_err(describe)?;
    match serde_json::from_slice(&data) {
        Ok(value) => Ok((status, value)),
        Err(_) if status >= 300 => Ok((status, Value::Null)),
        Err(_) => Err("The AI service sent something that is no answer".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::http::stand_in::{self, reply, Reply, StandIn};
    use std::time::Instant;

    const KEY: &str = "sk-secret-key";

    fn question<'a>(provider: &'a str, model: &'a str) -> Question<'a> {
        Question { provider, model, prompt: "Grüße €?", system: "Be brief", ollama_url: "", timeout: Duration::from_secs(20) }
    }

    fn run(server: &StandIn, question: &Question) -> Result<String, String> {
        let (address, key) = (server.address.clone(), KEY.to_string());
        let service = match question.provider {
            "claude" => Service::Claude { address, key },
            "openai" => Service::OpenAi { address, key },
            _ => Service::Ollama { address: &server.address },
        };
        ask_service(question, &service).map_err(|e| e.to_string())
    }

    /// The answer of each service to the same question, in its own format
    fn good(path: &str) -> Value {
        match path.split('?').next().unwrap() {
            "/v1/messages" => json!({
                "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
                "content": [{ "type": "thinking", "thinking": "", "signature": "x" }, { "type": "text", "text": " Hallo ä€ " }],
                "stop_reason": "end_turn", "stop_sequence": null, "stop_details": null,
                "usage": { "input_tokens": 1, "output_tokens": 1 },
            }),
            "/v1/responses" => json!({ "status": "completed", "output": [
                { "type": "reasoning", "summary": [] },
                { "type": "message", "content": [{ "type": "output_text", "text": " Hallo" }, { "type": "output_text", "text": " ä€ " }] },
            ] }),
            "/api/chat" => json!({ "message": { "role": "assistant", "content": " Hallo ä€ " }, "done": true, "done_reason": "stop" }),
            other => panic!("unexpected {other}"),
        }
    }

    #[test]
    fn every_service_gets_the_question_and_gives_the_answer() {
        let server = stand_in::start(|r| reply(200, good(&r.path)));
        for provider in ["claude", "openai", "ollama"] {
            let model = if provider == "claude" { "claude-opus-5-6" } else { "some-model" };
            assert_eq!(run(&server, &question(provider, model)), Ok("Hallo ä€".into()), "{provider}");
        }
        let requests = server.requests.lock().unwrap();
        let [claude, openai, ollama] = &requests[..] else { panic!("{requests:?}") };

        assert!(claude.headers.contains(KEY) && claude.headers.contains("server-side-fallback-2026-07-01"), "{}", claude.headers);
        assert_eq!((&claude.body["model"], &claude.body["fallbacks"]), (&json!("claude-opus-5-6"), &json!("default")));
        assert!(claude.body["messages"].to_string().contains("Grüße €?") && claude.body["system"].to_string().contains("Be brief"));

        assert!(openai.headers.contains(&format!("Bearer {KEY}")));
        assert_eq!(openai.body, json!({ "model": "some-model", "input": "Grüße €?", "instructions": "Be brief", "max_output_tokens": 16000, "store": false }));

        assert!(!ollama.headers.contains(KEY));
        assert_eq!(ollama.body["messages"], json!([{ "role": "system", "content": "Be brief" }, { "role": "user", "content": "Grüße €?" }]));
        assert_eq!(ollama.body["stream"], false);
    }

    #[test]
    fn other_claude_models_get_no_fallback() {
        let server = stand_in::start(|r| reply(200, good(&r.path)));
        run(&server, &Question { system: "", ..question("claude", "claude-haiku-5-5") }).unwrap();
        let request = server.requests.lock().unwrap()[0].clone();
        assert!(!request.headers.contains("fallback") && request.body.get("fallbacks").is_none() && request.body.get("system").is_none(), "{request:?}");
    }

    #[test]
    fn errors_say_what_to_do_and_never_contain_the_key() {
        let claude_error = |kind: &str| json!({ "type": "error", "error": { "type": kind, "message": format!("bad {KEY}") } });
        let openai_error = json!({ "error": { "message": format!("bad {KEY}"), "type": "x" } });
        let mut refused = good("/v1/messages");
        refused["stop_reason"] = json!("refusal");
        let mut long = good("/v1/messages");
        long["stop_reason"] = json!("max_tokens");
        for (provider, status, body, want) in [
            ("claude", 401, claude_error("authentication_error"), "does not accept the API key"),
            ("claude", 404, claude_error("not_found_error"), "does not know the model “m”"),
            ("claude", 400, claude_error("invalid_request_error"), "Claude: bad <key>"),
            ("claude", 200, refused, "declined"),
            ("claude", 200, long, "cut off"),
            ("openai", 401, openai_error.clone(), "does not accept the API key"),
            ("openai", 400, openai_error, "ChatGPT: bad <key>"),
            ("openai", 502, Value::Null, "error 502"),
            ("openai", 200, json!({ "status": "incomplete", "incomplete_details": { "reason": "max_output_tokens" } }), "cut off"),
            ("openai", 200, json!({ "status": "completed", "output": [{ "content": [{ "type": "refusal", "refusal": "no" }] }] }), "declined"),
            ("openai", 200, json!({ "status": "completed", "output": [] }), "empty answer"),
            ("ollama", 404, json!({ "error": "model 'm' not found" }), "ollama pull m"),
            ("ollama", 500, json!({ "error": "out of memory" }), "Ollama: out of memory"),
            ("ollama", 200, json!({ "message": { "content": "half" }, "done_reason": "length" }), "cut off"),
        ] {
            let server = stand_in::start(move |_| reply(status, body.clone()));
            let error = run(&server, &question(provider, "m")).unwrap_err();
            assert!(error.contains(want) && !error.contains(KEY), "{provider} {status}: {error}");
        }
    }

    #[test]
    fn a_service_that_is_not_there_is_named() {
        // Nothing listens on port 1
        let gone = Service::Ollama { address: "http://127.0.0.1:1/" };
        let error = ask_service(&question("ollama", "m"), &gone).unwrap_err().to_string();
        assert!(error.contains("Ollama does not answer at http://127.0.0.1:1."), "{error}");
        for (question, want) in [
            (Question { prompt: " ", ..question("ollama", "m") }, "empty"),
            (question("ollama", " "), "No AI model"),
        ] {
            assert!(ask_service(&question, &gone).unwrap_err().to_string().contains(want));
        }
        let error = ask_service(&question("ollama", "m"), &Service::Ollama { address: "localhost" }).unwrap_err().to_string();
        assert!(error.contains("http://"), "{error}");
    }

    #[test]
    fn waiting_ends_with_the_timeout_or_the_macro() {
        for provider in ["claude", "openai", "ollama"] {
            let server = stand_in::start(|r| Reply { delay: Duration::from_secs(10), ..reply(200, good(&r.path)) });
            let start = Instant::now();
            let error = run(&server, &Question { timeout: Duration::from_secs(1), ..question(provider, "m") }).unwrap_err();
            assert_eq!(error, "The AI did not answer within 1 s");

            let token = cancel::CancelToken::new();
            let _scope = cancel::enter(token.clone());
            std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(300)); token.cancel(); });
            assert_eq!(run(&server, &question(provider, "m")).unwrap_err(), ExecError::Cancelled.to_string());
            assert!(start.elapsed() < Duration::from_secs(5), "{provider}: {:?}", start.elapsed());
        }
    }
}
