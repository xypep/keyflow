//! What the tests of the actions work with.

use crate::{Engine, Events};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use winapi::shared::minwindef::{BOOL, LPARAM, TRUE};
use winapi::shared::windef::{HWND, RECT};
use winapi::um::winuser::*;

/// Nothing outside of this folder is ever written or deleted
pub const ROOT: &str = r"C:\kf-test\actions";
pub const TITLE: &str = "KF Target";
pub const OTHER: &str = "KF Other";

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Status { Ok, Failed, Stub, Skipped }

pub struct Row { pub status: Status, pub note: String }

pub type Check = Result<(), String>;

pub fn ensure(ok: bool, message: impl Into<String>) -> Check {
    if ok { Ok(()) } else { Err(message.into()) }
}

pub fn same<T: PartialEq<U> + std::fmt::Debug, U: std::fmt::Debug>(got: T, want: U) -> Check {
    if got == want { Ok(()) } else { Err(format!("got {got:?}, want {want:?}")) }
}

pub fn wait_for(seconds: f32, mut ready: impl FnMut() -> bool) -> bool {
    let end = Instant::now() + Duration::from_secs_f32(seconds);
    loop {
        if ready() { return true }
        if Instant::now() > end { return false }
        std::thread::sleep(Duration::from_millis(20));
    }
}

pub fn act(kind: &str, params: Value) -> Value {
    json!({ "id": kind, "type": kind, "params": params })
}

pub struct Run { pub result: Result<(), String>, pub cancelled: bool, pub vars: Vec<String>, pub events: Vec<(String, Value)>, pub took: Duration }

impl Run {
    pub fn event(&self, name: &str) -> Option<&Value> {
        self.events.iter().find(|(n, _)| n == name).map(|(_, d)| d)
    }
    pub fn started(&self) -> Vec<&str> {
        self.events.iter().filter(|(n, _)| n == "action_started").filter_map(|(_, d)| d["action_id"].as_str()).collect()
    }
}

pub struct Lab {
    pub rows: BTreeMap<String, Row>,
    engine: Engine,
    log: Arc<Mutex<Vec<(String, Value)>>>,
    /// The answer to the next question of a macro
    pub answer: Value,
    windows: Vec<Child>,
}

impl Lab {
    pub fn new() -> Self {
        // Left over from a run that was interrupted
        let _ = std::fs::remove_dir_all(ROOT);
        std::fs::create_dir_all(ROOT).unwrap();
        let source = path("target.cs");
        std::fs::write(&source, include_str!("target.cs")).unwrap();
        let out = Command::new(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
            .args(["/nologo", "/target:winexe", "/r:System.Windows.Forms.dll", "/r:System.Drawing.dll"])
            .arg(format!("/out:{}", exe())).arg(&source).output().unwrap();
        assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stdout));

        let log = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&log);
        let engine = Engine::new(Events::new(move |name, data| sink.lock().unwrap().push((name.to_string(), data))));
        let mut lab = Lab { rows: BTreeMap::new(), engine, log, answer: json!("answer"), windows: Vec::new() };
        lab.open(TITLE, 60, 60, true);
        lab.open(OTHER, 420, 180, false);
        lab
    }

    pub fn open(&mut self, title: &str, x: i32, y: i32, on_top: bool) {
        self.open_exe(&exe(), title, x, y, on_top);
    }

    pub fn open_exe(&mut self, exe: &str, title: &str, x: i32, y: i32, on_top: bool) {
        let log = log_file(title);
        let _ = std::fs::remove_file(&log);
        let child = Command::new(exe)
            .args([title, &log, &x.to_string(), &y.to_string(), if on_top { "top" } else { "normal" }]).spawn().unwrap();
        self.windows.push(child);
        assert!(wait_for(15.0, || log_of(title).contains("ready")), "{title} did not open");
    }

    /// Run a macro and read the named variables at its end
    pub fn run(&mut self, actions: Value, vars: Value, read: &[&str]) -> Run {
        self.run_for(actions, vars, read, 25.0)
    }

    pub fn run_for(&mut self, mut actions: Value, vars: Value, read: &[&str], seconds: f32) -> Run {
        self.log.lock().unwrap().clear();
        for (i, name) in read.iter().enumerate() {
            let file = path(&format!("var{i}"));
            let _ = std::fs::remove_file(&file);
            actions.as_array_mut().unwrap().push(json!({ "id": "read", "type": "write_file", "params": { "path": file, "text": format!("%{name}%") } }));
        }
        let variables: Vec<Value> = vars.as_object().unwrap().iter().map(|(k, v)| json!({ "name": k, "value": v })).collect();
        let start = Instant::now();
        self.engine.call("execute_macro", Some(&json!({ "macro": { "id": "m", "name": "m", "actions": actions, "variables": variables } }))).unwrap();
        let mut answered = 0;
        let done = wait_for(seconds, || {
            let events = self.log.lock().unwrap().clone();
            let asked: Vec<_> = events.iter().filter(|(n, _)| n == "prompt_request").collect();
            if let Some((_, request)) = asked.get(answered) {
                answered += 1;
                let reply = json!({ "prompt_id": request["prompt_id"], "value": self.answer, "cancelled": self.answer.is_null() });
                let _ = self.engine.call("prompt_response", Some(&reply));
            }
            events.iter().any(|(n, _)| n == "execution_complete")
        });
        let took = start.elapsed();
        if !done {
            let _ = self.engine.call("cancel_macro", Some(&json!({ "macro_id": "m" })));
            wait_for(5.0, || self.log.lock().unwrap().iter().any(|(n, _)| n == "execution_complete"));
        }
        let events = self.log.lock().unwrap().clone();
        let end = events.iter().find(|(n, _)| n == "execution_complete").map(|(_, d)| d.clone()).unwrap_or_default();
        let result = if !done { Err(format!("did not end within {seconds} s")) }
            else if end["success"] == true { Ok(()) }
            else { Err(end["error"].as_str().unwrap_or("no reason given").to_string()) };
        let vars = (0..read.len()).map(|i| std::fs::read_to_string(path(&format!("var{i}"))).unwrap_or("(not reached)".into())).collect();
        Run { result, cancelled: end["cancelled"] == true, vars, events, took }
    }

    /// Run one action on its own
    pub fn one(&mut self, kind: &str, params: Value) -> Result<Run, String> {
        let run = self.run(json!([act(kind, params)]), json!({}), &[]);
        run.result.clone().map(|()| run)
    }

    fn record(&mut self, kind: &str, status: Status, note: impl Into<String>) {
        let note = note.into();
        if status != Status::Ok { println!("  {kind}: {status:?} {note}"); }
        match self.rows.get_mut(kind) {
            // Several checks for one action: a failure stays
            Some(row) => {
                if row.status == Status::Ok { row.status = status }
                if !note.is_empty() {
                    if !row.note.is_empty() { row.note.push_str("; "); }
                    row.note.push_str(&note);
                }
            }
            None => { self.rows.insert(kind.to_string(), Row { status, note }); }
        }
    }

    /// The action has to have its effect
    pub fn works(&mut self, kind: &str, check: impl FnOnce(&mut Lab) -> Check) {
        match check(self) {
            Ok(()) => self.record(kind, Status::Ok, ""),
            Err(e) => self.record(kind, Status::Failed, e),
        }
    }

    pub fn note(&mut self, kind: &str, note: &str) { self.record(kind, Status::Ok, note); }

    /// The action does not exist yet and has to say so.
    pub fn missing(&mut self, kind: &str, why: &str) {
        match self.one(kind, json!({})) {
            Err(e) if e.contains("not available yet") => self.record(kind, Status::Stub, format!("{why}, meldet einen Fehler")),
            Err(e) => self.record(kind, Status::Failed, e),
            Ok(_) => self.record(kind, Status::Failed, "reports success, needs a real test"),
        }
    }

    /// The action does only a part of its work. The check looks for the rest
    /// and has to fail.
    pub fn stub(&mut self, kind: &str, why: &str, check: impl FnOnce(&mut Lab) -> Check) {
        match check(self) {
            Err(_) => self.record(kind, Status::Stub, why),
            Ok(()) => self.record(kind, Status::Failed, "works now, no longer a stub"),
        }
    }

    pub fn skip(&mut self, kind: &str, why: &str) { self.record(kind, Status::Skipped, why); }

    pub fn report(&self, order: &[&str]) -> (String, Vec<String>) {
        let mut table = String::from("| Action | ok | failed | stub | skipped (VM) | Anmerkung |\n|---|:-:|:-:|:-:|:-:|---|\n");
        let mut sums = [0; 4];
        let mut problems = Vec::new();
        for kind in order {
            let Some(row) = self.rows.get(*kind) else { continue };
            let column = match row.status { Status::Ok => 0, Status::Failed => 1, Status::Stub => 2, Status::Skipped => 3 };
            sums[column] += 1;
            if row.status == Status::Failed { problems.push(format!("{kind}: {}", row.note)); }
            let marks: Vec<&str> = (0..4).map(|c| if c == column { "x" } else { "" }).collect();
            table.push_str(&format!("| `{kind}` | {} | {} |\n", marks.join(" | "), row.note.replace(['|', '\n', '\r'], " ")));
        }
        table.push_str(&format!("| **Summe: {}** | **{}** | **{}** | **{}** | **{}** | |\n", sums.iter().sum::<i32>(), sums[0], sums[1], sums[2], sums[3]));
        (table, problems)
    }
}

impl Drop for Lab {
    fn drop(&mut self) {
        for child in &mut self.windows {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

pub fn path(name: &str) -> String { Path::new(ROOT).join(name).to_string_lossy().into_owned() }
pub fn exe() -> String { path("kf-target.exe") }
pub fn read(name: &str) -> String { std::fs::read_to_string(path(name)).unwrap_or("(no file)".into()) }
pub fn exists(name: &str) -> bool { PathBuf::from(path(name)).exists() }

fn log_file(title: &str) -> String { path(&format!("{}.log", title.replace(' ', "-"))) }
pub fn log_of(title: &str) -> String { std::fs::read_to_string(log_file(title)).unwrap_or_default() }

/// Empty the log of the target, put text into its box and give it the focus
pub fn prepare(text: bool) {
    let hwnd = window(TITLE);
    // A click activates a window for certain
    let r = rect(hwnd);
    crate::input::mouse::click_at(r.left + 60, r.top + 110, "left").unwrap();
    std::thread::sleep(Duration::from_millis(60));
    unsafe { SendMessageW(hwnd, 0x8001, text as usize, 0) };
    std::thread::sleep(Duration::from_millis(30));
    let _ = std::fs::write(log_file(TITLE), "");
}

/// Wait until the target has written this line
pub fn logged(line: &str) -> Check {
    if wait_for(3.0, || log_of(TITLE).lines().any(|l| l == line)) { Ok(()) }
    else { Err(format!("no “{line}” in {:?}", log_of(TITLE).lines().collect::<Vec<_>>())) }
}

fn wide(text: &str) -> Vec<u16> { text.encode_utf16().chain([0]).collect() }
pub fn window(title: &str) -> HWND { unsafe { FindWindowW(std::ptr::null(), wide(title).as_ptr()) } }
pub fn rect(hwnd: HWND) -> RECT { unsafe { let mut r = std::mem::zeroed(); GetWindowRect(hwnd, &mut r); r } }
pub fn place(title: &str) -> (i32, i32, i32, i32) { let r = rect(window(title)); (r.left, r.top, r.right - r.left, r.bottom - r.top) }
pub fn screen() -> (i32, i32) { unsafe { (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN)) } }

pub fn text_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 512];
    let n = unsafe { GetWindowTextW(hwnd, buf.as_mut_ptr(), 512) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}
pub fn class_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 256];
    let n = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), 256) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}
pub fn front() -> HWND { unsafe { GetForegroundWindow() } }
pub fn comes_to_front(title: &str) -> Check {
    if wait_for(3.0, || text_of(front()) == title) { Ok(()) } else { Err(format!("“{}” is in front", text_of(front()))) }
}

/// A visible window whose title or class matches
pub fn find(test: impl Fn(&str, &str) -> bool) -> Option<HWND> {
    unsafe extern "system" fn collect(hwnd: HWND, list: LPARAM) -> BOOL {
        if IsWindowVisible(hwnd) != 0 { (*(list as *mut Vec<HWND>)).push(hwnd); }
        TRUE
    }
    let mut all: Vec<HWND> = Vec::new();
    unsafe { EnumWindows(Some(collect), &mut all as *mut _ as LPARAM) };
    all.into_iter().find(|h| test(&text_of(*h), &class_of(*h)))
}
pub fn close(hwnd: HWND) { unsafe { PostMessageW(hwnd, WM_CLOSE, 0, 0) }; }
