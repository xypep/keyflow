//! Events on their way to the window. The window fetches them itself, so a
//! macro in a tight loop cannot send more than the window can handle and the
//! Stop button keeps working.

use serde_json::Value;
use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};
use std::time::Duration;

/// A macro waits when this many events have not been fetched yet
const LIMIT: usize = 500;
/// ... but not forever, the window may be gone
const PUSH_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Default)]
struct Inner {
    events: VecDeque<(String, Value)>,
    /// The page that reads now. A reloaded page replaces the old one.
    reader: u64,
    stalled: bool,
}

#[derive(Default)]
pub struct EventQueue {
    inner: Mutex<Inner>,
    changed: Condvar,
}

impl EventQueue {
    pub fn push(&self, name: &str, data: Value) {
        let mut inner = self.inner.lock().unwrap();
        if inner.events.len() >= LIMIT && !inner.stalled {
            inner = self.changed.wait_timeout_while(inner, PUSH_TIMEOUT, |i| i.events.len() >= LIMIT).unwrap().0;
            inner.stalled = inner.events.len() >= LIMIT;
        }
        if inner.stalled {
            inner.events.pop_front();
        }
        inner.events.push_back((name.to_string(), data));
        self.changed.notify_all();
    }

    /// Wait for events. Empty after `timeout`, or when another reader took over.
    pub fn next(&self, reader: u64, timeout: Duration) -> Vec<(String, Value)> {
        let mut inner = self.inner.lock().unwrap();
        if inner.reader != reader {
            inner.reader = reader;
            self.changed.notify_all();
        }
        inner = self.changed
            .wait_timeout_while(inner, timeout, |i| i.reader == reader && i.events.is_empty())
            .unwrap().0;
        if inner.reader != reader {
            return Vec::new();
        }
        inner.stalled = false;
        let events = inner.events.drain(..).collect();
        self.changed.notify_all();
        events
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Arc;
    use std::thread;
    use std::time::Instant;

    const WAIT: Duration = Duration::from_secs(20);

    #[test]
    fn nothing_is_lost_or_reordered_in_a_flood() {
        let queue = Arc::new(EventQueue::default());
        let sender = Arc::clone(&queue);
        let count = LIMIT * 5;
        let thread = thread::spawn(move || (0..count).for_each(|i| sender.push("e", json!(i))));
        let mut seen = Vec::new();
        while seen.len() < count {
            let events = queue.next(1, WAIT);
            assert!(!events.is_empty() && events.len() <= LIMIT);
            seen.extend(events.into_iter().map(|(_, data)| data));
            thread::sleep(Duration::from_millis(1));
        }
        thread.join().unwrap();
        assert!(seen.iter().enumerate().all(|(i, v)| *v == json!(i)));
    }

    #[test]
    fn without_a_reader_the_newest_events_stay() {
        let queue = EventQueue::default();
        let start = Instant::now();
        (0..LIMIT + 10).for_each(|i| queue.push("e", json!(i)));
        assert!(start.elapsed() < PUSH_TIMEOUT * 3, "waits only once");
        let events = queue.next(1, WAIT);
        assert_eq!(events.len(), LIMIT);
        assert_eq!(events.last().unwrap().1, json!(LIMIT + 9));
    }

    #[test]
    fn a_reloaded_page_takes_over() {
        let queue = Arc::new(EventQueue::default());
        let old = Arc::clone(&queue);
        let waiting = thread::spawn(move || old.next(1, WAIT));
        thread::sleep(Duration::from_millis(50));
        assert!(queue.next(2, Duration::from_millis(10)).is_empty());
        assert!(waiting.join().unwrap().is_empty());
        queue.push("e", json!(1));
        assert_eq!(queue.next(2, WAIT).len(), 1);
    }
}
