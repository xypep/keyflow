//! Tests of the whole engine through its RPC interface.

use super::*;
use serde_json::Value;
use std::sync::Condvar;

const WAIT: Duration = Duration::from_secs(20);

/// Collects the lines the engine writes and lets tests wait for them.
#[derive(Clone, Default)]
struct Output(Arc<(Mutex<Vec<Value>>, Condvar)>);

impl Write for Output {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        let mut events = self.0.0.lock().unwrap();
        for line in std::str::from_utf8(buf).unwrap().lines() {
            events.push(serde_json::from_str(line).unwrap());
        }
        self.0.1.notify_all();
        Ok(buf.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

struct Test {
    engine: Engine,
    output: Output,
}

impl Test {
    fn new() -> Self {
        let output = Output::default();
        Test { engine: Engine::new(Box::new(output.clone())), output }
    }

    fn call(&self, method: &str, params: Value) -> Result<Value, String> {
        let response = serde_json::to_value(handle_request(method, Some(&params), 1, &self.engine)).unwrap();
        match response.get("error").filter(|e| !e.is_null()) {
            Some(e) => Err(e.to_string()),
            None => Ok(response["result"].clone()),
        }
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

#[test]
fn cancel_ends_pauses_loops_and_prompts() {
    for (name, actions, wait_for) in [
        ("pause", json!([pause()]), "action_started"),
        ("repeat", json!([{ "id": "r", "type": "repeat", "params": { "count": i64::MAX }, "children": [] }]), "action_started"),
        ("while", json!([endless("while_loop", json!([]))]), "action_started"),
        ("until", json!([endless("until_loop", json!([{ "id": "c", "type": "comment", "params": {} }]))]), "action_started"),
        ("prompt", json!([prompt()]), "prompt_request"),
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
