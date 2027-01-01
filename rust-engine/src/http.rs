//! Requests to AI services and Telegram. The engine works with threads, so
//! each request gets a small runtime on the thread that waits for it.

use std::future::Future;
use std::time::Duration;
use tokio::runtime::{Builder, Runtime};

/// Why there is no answer
#[derive(Debug, PartialEq)]
pub enum NoAnswer {
    Stopped,
    TimedOut,
}

/// How often a waiting request looks whether it is still wanted
const TICK: Duration = Duration::from_millis(50);

pub struct Http {
    runtime: Runtime,
    pub client: reqwest::Client,
}

impl Http {
    pub fn new() -> Result<Self, String> {
        let runtime = Builder::new_current_thread().enable_all().build().map_err(|e| e.to_string())?;
        let client = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            // A redirect could carry the key to another server
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|e| describe(e))?;
        Ok(Http { runtime, client })
    }

    /// Wait for the result on this thread. `stop` is asked again and again and
    /// drops the request as soon as it says yes.
    pub fn wait<F: Future>(&self, work: F, timeout: Duration, stop: impl Fn() -> bool) -> Result<F::Output, NoAnswer> {
        self.runtime.block_on(async {
            let stopped = async {
                while !stop() {
                    tokio::time::sleep(TICK).await;
                }
            };
            let (mut work, mut stopped) = (std::pin::pin!(work), std::pin::pin!(stopped));
            let first = std::future::poll_fn(|cx| {
                use std::task::Poll;
                // A result that is there counts, even if it is no longer wanted
                if let Poll::Ready(result) = work.as_mut().poll(cx) {
                    return Poll::Ready(Ok(result));
                }
                stopped.as_mut().poll(cx).map(|()| Err(NoAnswer::Stopped))
            });
            tokio::time::timeout(timeout, first).await.unwrap_or(Err(NoAnswer::TimedOut))
        })
    }
}

/// The reason in words. Never with the address, it can contain a token.
pub fn describe(error: reqwest::Error) -> String {
    let error = error.without_url();
    let mut text = error.to_string();
    let mut source = std::error::Error::source(&error);
    while let Some(cause) = source {
        text = format!("{text}: {cause}");
        source = cause.source();
    }
    text
}

/// Where a service is. Debug builds can be sent to a local stand-in, so that
/// tests of the whole app need neither keys nor the internet.
pub fn service(address: &str) -> String {
    #[cfg(debug_assertions)]
    if let Ok(stand_in) = std::env::var("KEYFLOW_TEST_SERVICES") {
        return stand_in;
    }
    address.to_string()
}

/// A stand-in for the services: answers every request with what `reply` says.
#[cfg(test)]
pub mod stand_in {
    use serde_json::Value;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    #[derive(Debug, Clone)]
    pub struct Request {
        pub path: String,
        pub headers: String,
        pub body: Value,
    }

    pub struct Reply {
        pub status: u16,
        pub body: Value,
        pub delay: Duration,
    }

    pub fn reply(status: u16, body: Value) -> Reply {
        Reply { status, body, delay: Duration::ZERO }
    }

    pub struct StandIn {
        pub address: String,
        pub requests: Arc<Mutex<Vec<Request>>>,
    }

    pub fn start(answer: impl Fn(&Request) -> Reply + Send + Sync + 'static) -> StandIn {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let requests = Arc::new(Mutex::new(Vec::new()));
        let (log, answer) = (Arc::clone(&requests), Arc::new(answer));
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (log, answer) = (Arc::clone(&log), Arc::clone(&answer));
                std::thread::spawn(move || {
                    let mut reader = BufReader::new(stream);
                    let mut first = String::new();
                    if reader.read_line(&mut first).unwrap_or(0) == 0 { return }
                    let (mut headers, mut length) = (String::new(), 0);
                    loop {
                        let mut line = String::new();
                        if reader.read_line(&mut line).unwrap_or(0) <= 2 { break }
                        if let Some(n) = line.to_lowercase().strip_prefix("content-length:") { length = n.trim().parse().unwrap(); }
                        headers.push_str(&line);
                    }
                    let mut body = vec![0; length];
                    reader.read_exact(&mut body).unwrap();
                    let request = Request {
                        path: first.split(' ').nth(1).unwrap_or("").to_string(),
                        headers,
                        body: serde_json::from_slice(&body).unwrap_or(Value::Null),
                    };
                    log.lock().unwrap().push(request.clone());
                    let Reply { status, body, delay } = answer(&request);
                    std::thread::sleep(delay);
                    let body = body.to_string();
                    let _ = write!(
                        reader.into_inner(),
                        "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
                        body.len(),
                    );
                });
            }
        });
        StandIn { address, requests }
    }
}
