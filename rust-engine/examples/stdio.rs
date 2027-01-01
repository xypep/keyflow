//! The engine without the app, for tests by script: one JSON request per line
//! on stdin (`{"id":1,"method":"ping"}`), answers and events on stdout.

use keyflow_engine::{Engine, Events};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

fn print(message: Value) {
    let mut out = io::stdout().lock();
    let _ = writeln!(out, "{message}").and_then(|_| out.flush());
}

fn main() {
    let engine = Engine::new(Events::new(|name, data| print(json!({ "event": name, "data": data }))));
    engine.start();
    for line in io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(request) = serde_json::from_str::<Value>(&line) else { continue };
        let method = request["method"].as_str().unwrap_or_default();
        print(match engine.call(method, request.get("params")) {
            Ok(result) => json!({ "id": request["id"], "result": result }),
            Err(error) => json!({ "id": request["id"], "error": error }),
        });
    }
    engine.shutdown();
}
