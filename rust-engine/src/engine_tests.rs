//! Tests of the whole engine through its RPC interface.

use super::*;
use std::sync::Condvar;
use std::time::Instant;

const WAIT: Duration = Duration::from_secs(20);

/// Collects the events of the engine and lets tests wait for them.
#[derive(Clone, Default)]
struct Output(Arc<(Mutex<Vec<Value>>, Condvar)>);

struct Test {
    engine: Engine,
    output: Output,
}

impl Test {
    fn new() -> Self {
        let output = Output::default();
        let log = output.clone();
        let events = Events::new(move |name, data| {
            log.0.0.lock().unwrap().push(json!({ "event": name, "data": data }));
            log.0.1.notify_all();
        });
        Test { engine: Engine::new(events), output }
    }

    fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        self.engine.call(method, Some(&params))
    }

    fn start(&self, method: &str, id: &str, actions: Value) {
        let start = Instant::now();
        self.call(method, macro_json(id, actions)).unwrap();
        assert!(start.elapsed() < Duration::from_secs(2), "{method} must answer at once");
    }

    /// Wait for the first event with this name and return its data.
    fn event(&self, name: &str) -> Value {
        let deadline = Instant::now() + WAIT;
        let mut events = self.output.0.0.lock().unwrap();
        loop {
            if let Some(event) = events.iter().find(|e| e["event"] == name) {
                return event["data"].clone();
            }
            let left = deadline.saturating_duration_since(Instant::now());
            assert!(!left.is_zero(), "no {name} in {events:?}");
            events = self.output.0.1.wait_timeout(events, left).unwrap().0;
        }
    }
}

fn macro_json(id: &str, actions: Value) -> Value {
    json!({ "macro": { "id": id, "name": id, "actions": actions, "variables": [] } })
}

fn pause() -> Value {
    json!({ "id": "p", "type": "pause", "params": { "duration": 60_000 } })
}

fn prompt() -> Value {
    json!({ "id": "q", "type": "prompt_for_input", "params": { "title": "Name?", "variable": "answer" } })
}

fn endless(kind: &str, children: Value) -> Value {
    // Unset variables are empty, so this only holds for the while loop
    let value = if kind == "until_loop" { "never" } else { "" };
    let condition = json!({ "type": "variable_equals", "variable": "unset", "value": value });
    json!({ "id": "l", "type": kind, "children": children,
            "params": { "condition": condition, "maxIterations": i64::MAX } })
}

#[test]
fn prompt_macro_gets_its_answer() {
    let test = Test::new();
    let file = std::env::temp_dir().join(format!("kf-prompt-{}.txt", std::process::id()));
    test.start("execute_macro", "m", json!([
        prompt(),
        { "id": "w", "type": "write_file", "params": { "path": file.to_string_lossy(), "text": "Hallo %answer%!" } },
    ]));
    let request = test.event("prompt_request");
    assert_eq!(request["title"], "Name?");
    // The engine still answers while the macro waits
    assert!(test.call("ping", json!({ "message": "x" })).is_ok());

    let answer = json!({ "prompt_id": request["prompt_id"], "value": "Änne €", "cancelled": false });
    assert_eq!(test.call("prompt_response", answer).unwrap()["success"], true);
    assert_eq!(test.event("execution_complete"), json!({ "macro_id": "m", "success": true }));
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "Hallo Änne €!");
    std::fs::remove_file(&file).unwrap();
}

/// Runs an approval followed by a pause-free action and returns the result of
/// both: how the macro ended, and the variable if it went on.
fn approval(params: Value, answer: Option<Value>) -> (Value, Value, Option<String>) {
    static COUNT: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
    let file = std::env::temp_dir().join(format!("kf-approval-{}-{}.txt", std::process::id(), COUNT.fetch_add(1, Ordering::SeqCst)));
    let test = Test::new();
    test.start("execute_macro", "m", json!([
        { "id": "a", "type": "approval", "params": params },
        { "id": "w", "type": "write_file", "params": { "path": file.to_string_lossy(), "text": "%ok%" } },
    ]));
    let request = test.event("prompt_request");
    match answer {
        Some(mut answer) => {
            answer["prompt_id"] = request["prompt_id"].clone();
            assert_eq!(test.call("prompt_response", answer).unwrap()["success"], true);
        }
        // Nobody answers, so the dialog has to go
        None => assert_eq!(test.event("prompt_closed")["prompt_id"], request["prompt_id"]),
    }
    let end = test.event("execution_complete");
    let text = std::fs::read_to_string(&file).ok();
    let _ = std::fs::remove_file(&file);
    (request, end, text)
}

#[test]
fn only_a_yes_approves() {
    let done = json!({ "macro_id": "m", "success": true });
    let stopped = json!({ "macro_id": "m", "success": true, "cancelled": true });
    let params = |on_reject: &str, seconds: i64| json!({ "title": "Sure?", "message": "Delete it", "variable": "ok", "onReject": on_reject, "timeoutSeconds": seconds });
    let yes = json!({ "value": "approved", "cancelled": false });
    let (request, end, text) = approval(params("stop", 0), Some(yes));
    assert_eq!((&request["type"], &request["title"], &request["message"], &request["timeoutSeconds"]), (&json!("approval"), &json!("Sure?"), &json!("Delete it"), &json!(0)));
    assert_eq!((end, text.as_deref()), (done.clone(), Some("true")));

    for no in [json!({ "value": "rejected", "cancelled": false }), json!({ "value": "", "cancelled": true }), json!({ "value": "approved", "cancelled": true })] {
        let (_, end, text) = approval(params("stop", 0), Some(no.clone()));
        assert_eq!((end, text), (stopped.clone(), None), "{no}");
        let (_, end, text) = approval(params("continue", 0), Some(no.clone()));
        assert_eq!((end, text.as_deref()), (done.clone(), Some("false")), "{no}");
    }

    // No answer in time is a no
    let start = Instant::now();
    let (_, end, text) = approval(params("stop", 1), None);
    assert_eq!((end, text), (stopped, None));
    let (_, end, text) = approval(params("continue", 1), None);
    assert_eq!((end, text.as_deref()), (done, Some("false")));
    assert!((2..6).contains(&start.elapsed().as_secs()), "{:?}", start.elapsed());
}

#[test]
fn keys_can_be_set_but_not_read() {
    let test = Test::new();
    let file = std::env::temp_dir().join(format!("kf-key-rpc-{}.json", std::process::id()));
    test.engine.use_key_file(file.clone());
    assert_eq!(test.call("api_keys", json!({})).unwrap(), json!({ "claude": false, "openai": false }));
    let status = test.call("set_api_key", json!({ "name": "openai", "key": "sk-test" })).unwrap();
    assert_eq!(status, json!({ "claude": false, "openai": true }));
    assert!(test.call("set_api_key", json!({ "name": "other", "key": "x" })).is_err());

    // Without a key the action says what is missing, and asks nobody
    test.start("execute_macro", "m", json!([{ "id": "a", "type": "ask_ai", "params": { "provider": "claude", "model": "m", "prompt": "Hi" } }]));
    let error = test.event("execution_complete")["error"].to_string();
    assert!(error.contains("There is no API key for Claude"), "{error}");
    let _ = std::fs::remove_file(&file);
}

#[test]
fn cancel_ends_pauses_loops_and_prompts() {
    for (name, actions, wait_for) in [
        ("pause", json!([pause()]), "action_started"),
        ("repeat", json!([{ "id": "r", "type": "repeat", "params": { "count": i64::MAX }, "children": [] }]), "action_started"),
        ("while", json!([endless("while_loop", json!([]))]), "action_started"),
        ("until", json!([endless("until_loop", json!([{ "id": "c", "type": "comment", "params": {} }]))]), "action_started"),
        ("prompt", json!([prompt()]), "prompt_request"),
        ("approval", json!([{ "id": "a", "type": "approval", "params": { "onReject": "continue", "timeoutSeconds": 60 } }, pause()]), "prompt_request"),
        ("try_catch", json!([{ "id": "t", "type": "try_catch", "children": [pause()], "elseActions": [pause()] }]), "action_started"),
    ] {
        let test = Test::new();
        test.start("execute_macro", name, actions);
        test.event(wait_for);
        let start = Instant::now();
        assert_eq!(test.call("cancel_macro", json!({ "macro_id": name })).unwrap()["cancelled"], 1);
        let done = test.event("execution_complete");
        assert_eq!(done, json!({ "macro_id": name, "success": true, "cancelled": true }));
        assert!(start.elapsed() < Duration::from_secs(5), "{name} took {:?}", start.elapsed());
        if name == "prompt" {
            test.event("prompt_closed");
        }
    }
}

#[test]
fn try_block_runs_from_then_actions_and_from_children() {
    for slot in ["thenActions", "children"] {
        let (good, bad) = (json!({ "id": "good", "type": "comment", "params": {} }), json!({ "id": "bad", "type": "no_such_action", "params": {} }));
        let mut action = json!({ "id": "t", "type": "try_catch", "params": {}, "elseActions": [{ "id": "caught", "type": "comment", "params": {} }] });
        action[slot] = json!([good, bad]);
        for method in ["execute_macro", "test_macro"] {
            let test = Test::new();
            test.start(method, slot, json!([action]));
            let (started, done) = if method == "execute_macro" { ("action_started", "execution_complete") } else { ("test_action", "test_finished") };
            test.event(done);
            let events = test.output.0.0.lock().unwrap();
            let ids: Vec<_> = events.iter().filter(|e| e["event"] == started).map(|e| e["data"]["action_id"].as_str().unwrap()).collect();
            // A dry run only simulates the actions, so nothing fails there
            let expected: &[&str] = if method == "execute_macro" { &["t", "good", "bad", "caught"] } else { &["t", "good", "bad"] };
            assert_eq!(ids, expected, "{method} with {slot}");
        }
    }
}

#[test]
fn emergency_stop_ends_everything() {
    let test = Test::new();
    test.start("execute_macro", "a", json!([pause()]));
    test.start("test_macro", "b", json!([pause()]));
    test.start("debug_macro", "c", json!([pause()]));
    test.call("start_agent", offline_agent()).unwrap();
    test.event("agent:metrics");
    assert_eq!(test.call("cancel_macro", json!({})).unwrap()["cancelled"], 4);
    test.event("emergency_stop");
    assert_eq!(test.event("execution_complete")["cancelled"], true);
    assert_eq!(test.event("test_finished")["cancelled"], true);
    assert_eq!(test.event("debug_finished")["cancelled"], true);
    assert!(!test.engine.agent_state.is_running());
}

#[test]
fn one_macro_runs_once_at_a_time() {
    let test = Test::new();
    test.start("execute_macro", "a", json!([pause()]));
    assert!(test.call("execute_macro", macro_json("a", json!([]))).unwrap_err().contains("already running"));
    test.start("execute_macro", "b", json!([]));
    assert_eq!(test.event("execution_complete")["macro_id"], "b");
    test.call("cancel_macro", json!({})).unwrap();
}

#[test]
fn failed_actions_are_reported() {
    let test = Test::new();
    test.start("execute_macro", "a", json!([{ "id": "x", "type": "throw", "params": { "message": "kaputt" } }]));
    let done = test.event("execution_complete");
    assert_eq!(done["success"], false);
    assert!(done["error"].as_str().unwrap().contains("kaputt"));
}

/// Leaving a loop early used to end the whole macro while debugging or testing
#[test]
fn loops_can_be_left_in_every_mode() {
    let action = |id: &str, kind: &str, params: Value| json!({ "id": id, "type": kind, "params": params });
    let twice = json!({ "id": "r", "type": "repeat", "params": { "count": 3, "variable": "n" }, "children": [
        { "id": "i", "type": "if_then_else", "params": { "condition": { "type": "variable_equals", "variable": "n", "value": "2" } },
          "thenActions": [action("b", "break_from_loop", json!({}))], "elseActions": [action("c", "continue_loop", json!({}))] },
        action("never", "comment", json!({ "text": "x" })),
    ] });
    let actions = json!([twice, action("after", "set_variable", json!({ "variable": "x", "value": "%n%" }))]);
    for (method, started, done) in [
        ("execute_macro", "action_started", "execution_complete"),
        ("test_macro", "test_action", "test_finished"),
        ("debug_macro", "debug_action_executing", "debug_finished"),
    ] {
        let test = Test::new();
        test.start(method, "m", actions.clone());
        if method == "debug_macro" {
            test.event("debug_paused");
            test.call("debug_continue", json!({})).unwrap();
        }
        let end = test.event(done);
        assert!(end["error"].is_null(), "{method}: {end}");
        let events = test.output.0.0.lock().unwrap();
        let ids: Vec<_> = events.iter().filter(|e| e["event"] == started).map(|e| e["data"]["action_id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["r", "i", "c", "i", "b", "after"], "{method}");
    }
}

#[test]
fn missing_actions_fail_instead_of_doing_nothing() {
    for (method, done) in [("execute_macro", "execution_complete"), ("test_macro", "test_finished"), ("debug_macro", "debug_finished")] {
        let test = Test::new();
        let set = json!({ "id": "after", "type": "set_variable", "params": { "variable": "x", "value": "1" } });
        test.start(method, "m", json!([{ "id": "a", "type": "crop_image", "params": {} }, set]));
        if method == "debug_macro" {
            test.event("debug_paused");
            test.call("debug_continue", json!({})).unwrap();
        }
        let end = test.event(done);
        assert!(end["error"].as_str().unwrap_or_default().contains("\"crop image\" is not available yet"), "{method}: {end}");
        assert!(!format!("{:?}", test.output.0.0.lock().unwrap()).contains("after"), "{method} went on");
    }
}

#[test]
fn debugging_steps_through_and_stops() {
    let test = Test::new();
    let set = |id: &str| json!({ "id": id, "type": "set_variable", "params": { "name": "v", "variable": "v", "value": id } });
    test.start("debug_macro", "a", json!([set("1"), set("2")]));
    assert_eq!(test.event("debug_paused")["action_id"], "1");
    test.call("debug_step", json!({})).unwrap();
    assert_eq!(test.event("debug_action_completed")["variables"]["v"], "1");
    test.call("debug_stop", json!({ "macro_id": "a" })).unwrap();
    assert_eq!(test.event("debug_finished")["cancelled"], true);
}

fn offline_agent() -> Value {
    json!({
        "nodes": [
            { "id": "i", "type": "manual_input", "params": { "samples": [[0.0, 1.0], [1.0, 1.0]], "labels": [[1.0], [0.0]] } },
            { "id": "o", "type": "output_layer", "params": { "size": 1, "activation": "sigmoid" } },
        ],
        "edges": [{ "id": "e", "source": "i", "target": "o" }],
    })
}

#[test]
fn paused_agent_does_not_block_the_engine() {
    let test = Test::new();
    test.call("start_agent", offline_agent()).unwrap();
    test.event("agent:metrics");
    test.call("pause_agent", json!({})).unwrap();
    let file = std::env::temp_dir().join(format!("kf-weights-{}.bin", std::process::id()));
    std::thread::scope(|scope| {
        let (tx, rx) = std::sync::mpsc::channel();
        let (test, file) = (&test, &file);
        scope.spawn(move || tx.send(test.call("save_weights", json!({ "path": file.to_string_lossy() }))));
        let saved = rx.recv_timeout(WAIT);
        test.call("reset_agent", json!({})).unwrap();
        saved.expect("saving hangs").unwrap();
    });
    assert!(!test.engine.agent_state.is_running());
    std::fs::remove_file(&file).unwrap();
}

#[test]
fn bot_token_is_available_only_during_the_run() {
    let definition = |token: Value| -> executor::MacroDefinition {
        let mut json = macro_json("a", json!([]));
        json["macro"]["telegram_bot_token"] = token;
        parse_macro(Some(&json)).unwrap()
    };
    {
        let _scope = executor::TokenScope::enter(&definition(json!("test-token")));
        assert_eq!(executor::get_telegram_token().as_deref(), Some("test-token"));
    }
    assert_eq!(executor::get_telegram_token(), None);
}

#[test]
fn triggers_can_be_removed_one_by_one() {
    let test = Test::new();
    let timer = |id: &str| json!({ "macro_id": "m", "trigger_id": id, "type": "timer", "config": { "intervalMs": 100_000 } });
    test.call("register_trigger", timer("1")).unwrap();
    test.call("register_trigger", timer("2")).unwrap();
    test.call("unregister_triggers", json!({ "macro_id": "m", "trigger_id": "1" })).unwrap();
    test.call("unregister_triggers", json!({ "macro_id": "m" })).unwrap();
    test.call("clear_triggers", json!({})).unwrap();
    assert!(test.call("unregister_triggers", json!({})).is_err());
}

#[cfg(windows)]
#[test]
fn recorder_records_each_key_once() {
    use crate::input::keyboard::send_keystroke;
    if !crate::test_desktop::available() {
        return;
    }
    let test = Test::new();
    // The second recording must not be doubled by what is left of the first
    for round in 1..=3 {
        test.call("start_recording", json!({})).unwrap();
        for key in "HALLO".bytes() {
            send_keystroke(key as u16, &[]).unwrap();
        }
        let actions = test.call("stop_recording", json!({})).unwrap()["actions"].clone();
        let text: String = actions.as_array().unwrap().iter().filter_map(|a| a["params"]["text"].as_str()).collect();
        assert_eq!(text, "hallo", "recording {round}: {actions}");
    }
}
