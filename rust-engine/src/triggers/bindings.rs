//! Trigger bindings shared between the manager, which adds and removes them at
//! any time, and the listener thread, which reads them.

use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Instant;

pub trait Binding: Clone {
    fn macro_id(&self) -> &str;
    fn trigger_id(&self) -> &str;
}

/// Implements [`Binding`] for a struct with `macro_id` and `trigger_id`.
macro_rules! impl_binding {
    ($type:ty) => {
        impl $crate::triggers::bindings::Binding for $type {
            fn macro_id(&self) -> &str { &self.macro_id }
            fn trigger_id(&self) -> &str { &self.trigger_id }
        }
    };
}
pub(super) use impl_binding;

#[derive(Debug, Clone)]
pub struct Entry<B> {
    /// Unique per registration. Listeners that keep state per binding use it as
    /// the key, so a changed trigger starts with fresh state.
    pub key: u64,
    pub added: Instant,
    pub binding: B,
}

struct Inner<B> {
    next_key: u64,
    entries: Vec<Entry<B>>,
}

/// Clones share the same list.
pub struct SharedBindings<B>(Arc<Mutex<Inner<B>>>);

impl<B> Clone for SharedBindings<B> {
    fn clone(&self) -> Self {
        SharedBindings(Arc::clone(&self.0))
    }
}

impl<B: Binding> SharedBindings<B> {
    pub fn new() -> Self {
        SharedBindings(Arc::new(Mutex::new(Inner { next_key: 0, entries: Vec::new() })))
    }

    fn lock(&self) -> MutexGuard<'_, Inner<B>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Add a binding. It replaces an earlier one of the same trigger.
    pub fn add(&self, binding: B) {
        let mut inner = self.lock();
        inner.entries.retain(|e| {
            e.binding.macro_id() != binding.macro_id() || e.binding.trigger_id() != binding.trigger_id()
        });
        let key = inner.next_key;
        inner.next_key += 1;
        inner.entries.push(Entry { key, added: Instant::now(), binding });
    }

    pub fn remove(&self, macro_id: &str, trigger_id: Option<&str>) {
        self.lock().entries.retain(|e| {
            e.binding.macro_id() != macro_id || trigger_id.is_some_and(|t| t != e.binding.trigger_id())
        });
    }

    pub fn clear(&self) {
        self.lock().entries.clear();
    }

    pub fn snapshot(&self) -> Vec<Entry<B>> {
        self.lock().entries.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Clone)]
    struct Test {
        macro_id: String,
        trigger_id: String,
    }
    impl_binding!(Test);

    fn binding(macro_id: &str, trigger_id: &str) -> Test {
        Test { macro_id: macro_id.into(), trigger_id: trigger_id.into() }
    }

    fn ids(bindings: &SharedBindings<Test>) -> Vec<String> {
        bindings.snapshot().iter().map(|e| format!("{}/{}", e.binding.macro_id, e.binding.trigger_id)).collect()
    }

    #[test]
    fn registering_a_trigger_twice_keeps_one_binding() {
        let bindings = SharedBindings::new();
        bindings.add(binding("m", "t"));
        let first = bindings.snapshot()[0].key;
        bindings.add(binding("m", "t"));
        assert_eq!(ids(&bindings), ["m/t"]);
        assert_ne!(bindings.snapshot()[0].key, first);
    }

    #[test]
    fn remove_one_trigger_or_the_whole_macro() {
        let bindings = SharedBindings::new();
        for (m, t) in [("a", "1"), ("a", "2"), ("b", "1")] {
            bindings.add(binding(m, t));
        }
        bindings.remove("a", Some("1"));
        assert_eq!(ids(&bindings), ["a/2", "b/1"]);
        bindings.remove("a", None);
        assert_eq!(ids(&bindings), ["b/1"]);
        bindings.clear();
        assert!(ids(&bindings).is_empty());
    }
}
