//! Starts macros when the Telegram bot of the user gets a message. Only chats
//! that the trigger names can do that: everybody can write to a bot.

use super::bindings::{impl_binding, SharedBindings};
use crate::http::{describe, Http, NoAnswer};
use crate::logging::mask_tokens;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug, Clone)]
pub struct TelegramBinding {
    pub macro_id: String,
    pub trigger_id: String,
    pub token: String,
    pub chats: Vec<i64>,
    /// In lower case, empty for every message
    pub contains: String,
}

impl_binding!(TelegramBinding);

impl TelegramBinding {
    pub fn new(macro_id: &str, trigger_id: &str, config: &Value) -> Result<Self, String> {
        let text = |key: &str| config.get(key).and_then(|v| v.as_str()).unwrap_or("").trim();
        let chats = parse_chats(text("chatId"))?;
        if text("botToken").is_empty() {
            return Err("The bot token is missing. Add it in Settings → Telegram".into());
        }
        Ok(TelegramBinding {
            macro_id: macro_id.into(),
            trigger_id: trigger_id.into(),
            token: text("botToken").into(),
            chats,
            contains: text("filterText").to_lowercase(),
        })
    }

    fn wants(&self, message: &Message) -> bool {
        self.chats.contains(&message.chat) && message.text.to_lowercase().contains(&self.contains)
    }
}

/// Several chats are separated by commas or spaces. None means that nobody may
/// start the macro, so that is an error and not "everybody".
fn parse_chats(text: &str) -> Result<Vec<i64>, String> {
    let chats: Vec<i64> = text
        .split(|c: char| c == ',' || c == ';' || c.is_whitespace())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse().map_err(|_| format!("“{part}” is not a chat ID, those are numbers")))
        .collect::<Result<_, _>>()?;
    if chats.is_empty() { Err("Enter the chat IDs that may start this macro".into()) } else { Ok(chats) }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Message {
    pub chat: i64,
    pub sender: String,
    pub text: String,
}

#[derive(Debug, PartialEq)]
pub enum TelegramEvent {
    Fired { macro_id: String, trigger_id: String, message: Message },
    /// The bot cannot be reached, or `None` once it works again
    Trouble { macro_id: String, trigger_id: String, error: Option<String> },
}

pub struct TelegramListener {
    bindings: SharedBindings<TelegramBinding>,
    thread_handle: Option<thread::JoinHandle<()>>,
    running: Arc<AtomicBool>,
}

impl TelegramListener {
    pub fn new() -> Self {
        Self { bindings: SharedBindings::new(), thread_handle: None, running: Arc::new(AtomicBool::new(false)) }
    }

    pub fn bindings(&self) -> &SharedBindings<TelegramBinding> {
        &self.bindings
    }

    pub fn start(&mut self, sender: Sender<TelegramEvent>) {
        self.start_with(sender, crate::http::service("https://api.telegram.org"), Duration::from_secs(5));
    }

    fn start_with(&mut self, sender: Sender<TelegramEvent>, address: String, pause: Duration) {
        if self.running.swap(true, Ordering::SeqCst) {
            return;
        }
        let (bindings, running) = (self.bindings.clone(), self.running.clone());
        self.thread_handle = Some(thread::spawn(move || match Http::new() {
            Ok(http) => listen(&http, &bindings, &sender, &running, &address, pause),
            Err(e) => eprintln!("[Triggers] Telegram cannot start: {e}"),
        }));
        eprintln!("[Triggers] Telegram listener started");
    }

    pub fn stop(&mut self) {
        self.running.store(false, Ordering::SeqCst);
        if let Some(handle) = self.thread_handle.take() {
            let _ = handle.join();
        }
        eprintln!("[Triggers] Telegram listener stopped");
    }
}

/// Telegram keeps the connection open until a message arrives, at most this long
const LONG_POLL: u64 = 25;

fn listen(
    http: &Http,
    bindings: &SharedBindings<TelegramBinding>,
    sender: &Sender<TelegramEvent>,
    running: &AtomicBool,
    address: &str,
    pause: Duration,
) {
    // Nobody reads the messages without a trigger, so there is no traffic
    while running.load(Ordering::SeqCst) {
        match bindings.snapshot().last() {
            Some(entry) => listen_to_bot(http, bindings, sender, running, address, pause, &entry.binding.token),
            None => thread::sleep(Duration::from_millis(250)),
        }
    }
}

/// Until the last trigger with this token is gone
fn listen_to_bot(
    http: &Http,
    bindings: &SharedBindings<TelegramBinding>,
    sender: &Sender<TelegramEvent>,
    running: &AtomicBool,
    address: &str,
    pause: Duration,
    token: &str,
) {
    let active = || bindings.snapshot().into_iter().filter(|e| e.binding.token == token).collect::<Vec<_>>();
    let unwanted = || !running.load(Ordering::SeqCst) || active().is_empty();
    // What arrived before KeyFlow listened must not start anything now
    let mut next: Option<i64> = None;
    let mut failures = 0;
    // What each trigger was told last, by the key of its registration
    let mut told: HashMap<u64, Option<String>> = HashMap::new();

    while !unwanted() {
        let query = match next {
            None => json!({ "offset": -1, "timeout": 0, "allowed_updates": ["message"] }),
            Some(offset) => json!({ "offset": offset, "timeout": LONG_POLL, "allowed_updates": ["message"] }),
        };
        let request = http.client.post(format!("{address}/bot{token}/getUpdates")).json(&query);
        let result = match http.wait(get_updates(request), Duration::from_secs(LONG_POLL + 15), unwanted) {
            Err(NoAnswer::Stopped) => return,
            Err(NoAnswer::TimedOut) => Err(Failure { text: "Telegram does not answer".into(), wait: pause, certain: false }),
            Ok(result) => result,
        };
        let problem = match result {
            Ok(updates) => {
                failures = 0;
                let skip = next.is_none();
                next = Some(updates.iter().map(|u| u.0 + 1).max().or(next).unwrap_or(0));
                for message in updates.into_iter().filter_map(|u| u.1).filter(|_| !skip) {
                    for entry in active().iter().filter(|e| e.binding.wants(&message)) {
                        let TelegramBinding { macro_id, trigger_id, .. } = entry.binding.clone();
                        let _ = sender.send(TelegramEvent::Fired { macro_id, trigger_id, message: message.clone() });
                    }
                }
                None
            }
            Err(failure) => {
                failures += 1;
                Some(failure)
            }
        };

        // A single failure is normal when the computer wakes up
        if problem.as_ref().is_none_or(|p| p.certain || failures > 1) {
            let error = problem.as_ref().map(|p| p.text.clone());
            for entry in active() {
                if told.insert(entry.key, error.clone()).flatten() != error {
                    eprintln!("[Triggers] Telegram: {}", error.as_deref().unwrap_or("works again"));
                    let TelegramBinding { macro_id, trigger_id, .. } = entry.binding;
                    let _ = sender.send(TelegramEvent::Trouble { macro_id, trigger_id, error: error.clone() });
                }
            }
        }
        if let Some(failure) = problem {
            let end = Instant::now() + failure.wait;
            while Instant::now() < end && !unwanted() {
                thread::sleep(Duration::from_millis(50));
            }
        }
    }
}

struct Failure {
    text: String,
    wait: Duration,
    /// Will not go away on its own
    certain: bool,
}

/// The number of each update with its message, if it has one
type Updates = Vec<(i64, Option<Message>)>;

async fn get_updates(request: reqwest::RequestBuilder) -> Result<Updates, Failure> {
    let brief = Duration::from_secs(5);
    let response = request.send().await.map_err(|e| Failure {
        text: if e.is_connect() { "Telegram cannot be reached. Check the internet connection".into() } else { mask_tokens(&describe(e)) },
        wait: brief,
        certain: false,
    })?;
    let status = response.status().as_u16();
    let answer: Value = response.json().await.unwrap_or_default();
    match status {
        200..=299 => Ok(parse_updates(&answer)),
        // Telegram answers 404 to a token that is not even complete
        401 | 404 => Err(Failure { text: "Telegram does not accept the bot token. Check it in Settings → Telegram".into(), wait: Duration::from_secs(30), certain: true }),
        409 => Err(Failure { text: "Another program reads the messages of this bot".into(), wait: brief, certain: false }),
        429 => Err(Failure {
            text: "Too many requests to Telegram".into(),
            wait: Duration::from_secs(answer["parameters"]["retry_after"].as_u64().unwrap_or(30).min(600)),
            certain: false,
        }),
        _ => Err(Failure { text: mask_tokens(&format!("Telegram: {}", answer["description"].as_str().unwrap_or(&format!("error {status}")))), wait: brief, certain: false }),
    }
}

fn parse_updates(answer: &Value) -> Updates {
    answer["result"].as_array().into_iter().flatten().filter_map(|update| {
        let message = &update["message"];
        let text = [&message["text"], &message["caption"]].into_iter().find_map(|t| t.as_str()).unwrap_or("").to_string();
        let sender = ["username", "first_name"].iter().find_map(|key| message["from"][key].as_str()).unwrap_or("").to_string();
        let message = message["chat"]["id"].as_i64().map(|chat| Message { chat, sender, text });
        Some((update["update_id"].as_i64()?, message))
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::http::stand_in::{self, reply, StandIn};
    use std::sync::mpsc::{self, Receiver};
    use std::sync::Mutex;

    const TOKEN: &str = "123456789:AAExampleExampleExampleExample_0-9";

    fn config(chats: &str, filter: &str) -> Value {
        json!({ "chatId": chats, "filterText": filter, "botToken": TOKEN })
    }

    fn message(id: i64, chat: i64, text: &str) -> Value {
        json!({ "update_id": id, "message": { "message_id": id, "chat": { "id": chat }, "from": { "username": "ada" }, "text": text } })
    }

    /// Behaves like the real one: an offset confirms everything before it, a
    /// negative one counts from the end and forgets the rest.
    fn bot(updates: &Arc<Mutex<Vec<Value>>>) -> StandIn {
        let updates = Arc::clone(updates);
        stand_in::start(move |request| {
            assert_eq!(request.path, format!("/bot{TOKEN}/getUpdates"));
            let offset = request.body["offset"].as_i64().unwrap();
            let mut all = updates.lock().unwrap();
            if offset < 0 {
                let keep = all.len().saturating_sub(offset.unsigned_abs() as usize);
                all.drain(..keep);
            } else {
                all.retain(|u| u["update_id"].as_i64().unwrap() >= offset);
            }
            let result = all.clone();
            drop(all);
            if result.is_empty() { thread::sleep(Duration::from_millis(30)); }
            reply(200, json!({ "ok": true, "result": result }))
        })
    }

    fn start(address: &str) -> (TelegramListener, Receiver<TelegramEvent>) {
        let (tx, rx) = mpsc::channel();
        let mut listener = TelegramListener::new();
        listener.start_with(tx, address.to_string(), Duration::from_millis(50));
        (listener, rx)
    }

    fn requests(server: &StandIn) -> usize { server.requests.lock().unwrap().len() }

    fn wait_for_requests(server: &StandIn, more: usize) {
        let (from, end) = (requests(server), Instant::now() + Duration::from_secs(10));
        while requests(server) < from + more {
            assert!(Instant::now() < end, "no request");
            thread::sleep(Duration::from_millis(10));
        }
    }

    #[test]
    fn only_allowed_chats_and_new_messages_start_macros() {
        let updates = Arc::new(Mutex::new(vec![message(1, 7, "old"), message(2, 7, "run old")]));
        let server = bot(&updates);
        let (mut listener, rx) = start(&server.address);
        thread::sleep(Duration::from_millis(400));
        assert_eq!(requests(&server), 0, "no traffic without a trigger");

        listener.bindings().add(TelegramBinding::new("m", "t", &config("7, -100", "RUN")).unwrap());
        wait_for_requests(&server, 2);
        updates.lock().unwrap().extend([
            message(3, 8, "run from a stranger"),
            message(4, 7, "something else"),
            json!({ "update_id": 5, "edited_message": { "chat": { "id": 7 }, "text": "run edited" } }),
            message(6, 7, "please Run ä"),
            json!({ "update_id": 7, "message": { "chat": { "id": -100 }, "from": { "first_name": "Bo" }, "caption": "run photo" } }),
        ]);
        let fired = |chat, sender: &str, text: &str| TelegramEvent::Fired {
            macro_id: "m".into(), trigger_id: "t".into(), message: Message { chat, sender: sender.into(), text: text.into() },
        };
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), fired(7, "ada", "please Run ä"));
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), fired(-100, "Bo", "run photo"));
        wait_for_requests(&server, 3);
        assert!(rx.try_recv().is_err(), "nothing twice, nothing else");

        // Without the trigger the requests end, and nothing is caught up on
        listener.bindings().remove("m", None);
        thread::sleep(Duration::from_millis(200));
        let count = requests(&server);
        updates.lock().unwrap().push(message(8, 7, "run while off"));
        thread::sleep(Duration::from_millis(400));
        assert_eq!(requests(&server), count);
        listener.bindings().add(TelegramBinding::new("m", "t", &config("7", "")).unwrap());
        wait_for_requests(&server, 3);
        assert!(rx.try_recv().is_err());
        updates.lock().unwrap().push(message(9, 7, ""));
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)).unwrap(), fired(7, "ada", ""));
        listener.stop();
    }

    #[test]
    fn a_trigger_needs_chats_and_a_token() {
        let error = |config: Value| TelegramBinding::new("m", "t", &config).unwrap_err();
        assert!(error(config(" ", "")).contains("Enter the chat IDs"));
        assert!(error(config("7, @ada", "")).contains("“@ada” is not a chat ID"));
        assert!(error(json!({ "chatId": "7" })).contains("token is missing"));
        assert_eq!(TelegramBinding::new("m", "t", &config("7;-8  9", "")).unwrap().chats, [7, -8, 9]);
    }

    #[test]
    fn trouble_is_reported_once_and_taken_back() {
        let status = Arc::new(Mutex::new(401));
        let now = Arc::clone(&status);
        let server = stand_in::start(move |_| {
            thread::sleep(Duration::from_millis(20));
            reply(*now.lock().unwrap(), json!({ "ok": true, "result": [], "description": format!("bad {TOKEN}") }))
        });
        let (mut listener, rx) = start(&server.address);
        listener.bindings().add(TelegramBinding::new("m", "t", &config("7", "")).unwrap());
        let trouble = |rx: &Receiver<TelegramEvent>| match rx.recv_timeout(Duration::from_secs(10)).unwrap() {
            TelegramEvent::Trouble { error, .. } => error,
            other => panic!("{other:?}"),
        };
        assert!(trouble(&rx).unwrap().contains("does not accept the bot token"));
        // A new token is a new registration, it does not wait for the old one
        *status.lock().unwrap() = 200;
        listener.bindings().add(TelegramBinding { token: format!("{TOKEN}x"), ..TelegramBinding::new("m", "t", &config("7", "")).unwrap() });
        wait_for_requests(&server, 2);
        assert!(rx.try_recv().is_err());
        *status.lock().unwrap() = 500;
        let error = trouble(&rx).unwrap();
        assert!(error.contains("<token>") && !error.contains(TOKEN), "{error}");
        *status.lock().unwrap() = 200;
        assert_eq!(trouble(&rx), None);

        // Ends at once, also in the middle of a request
        let start = Instant::now();
        listener.stop();
        assert!(start.elapsed() < Duration::from_secs(1));
    }
}
