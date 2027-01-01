//! Events from the engine to the user interface.

use serde_json::Value;
use std::sync::Arc;

type Sink = dyn Fn(&str, Value) + Send + Sync;

/// Where events go. Clones share the same receiver.
#[derive(Clone)]
pub struct Events {
    sink: Arc<Sink>,
    macro_id: Option<Arc<str>>,
}

impl Events {
    pub fn new(sink: impl Fn(&str, Value) + Send + Sync + 'static) -> Self {
        Events { sink: Arc::new(sink), macro_id: None }
    }

    /// The same receiver, but every event says which macro it belongs to.
    pub fn for_macro(&self, macro_id: &str) -> Self {
        Events { sink: Arc::clone(&self.sink), macro_id: Some(macro_id.into()) }
    }

    pub fn emit(&self, name: &str, mut data: Value) {
        if let (Some(id), Some(data)) = (&self.macro_id, data.as_object_mut()) {
            data.entry("macro_id").or_insert_with(|| Value::from(&**id));
        }
        (self.sink)(name, data);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;

    #[test]
    fn events_of_a_run_name_their_macro() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = Arc::clone(&seen);
        let events = Events::new(move |name, data| log.lock().unwrap().push((name.to_string(), data)));
        events.emit("a", json!({}));
        events.for_macro("m").emit("b", json!({ "x": 1 }));
        events.for_macro("m").emit("c", json!({ "macro_id": "other" }));
        assert_eq!(*seen.lock().unwrap(), [
            ("a".to_string(), json!({})),
            ("b".to_string(), json!({ "x": 1, "macro_id": "m" })),
            ("c".to_string(), json!({ "macro_id": "other" })),
        ]);
    }
}
