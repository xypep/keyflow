//! Starting child processes so that a timeout or a cancelled macro ends the
//! whole process tree, and so that no child can touch our RPC pipes.

use crate::cancel;
use std::io::{self, Read};
use std::process::{Child, Command, Output, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

const POLL: Duration = Duration::from_millis(10);
/// How long to wait for the rest of the output once the process has ended. A
/// program it left running in the background may keep the pipe open forever.
const OUTPUT_GRACE: Duration = Duration::from_secs(1);

#[derive(Debug)]
pub enum RunError {
    Io(io::Error),
    TimedOut,
    Cancelled,
}

pub trait CommandRunner {
    /// Like `output()`, but ends the process tree when the macro is cancelled.
    fn output_cancellable(&mut self) -> io::Result<Output>;
    /// Start a program that outlives the action. It gets no handle to our
    /// stdin/stdout, those carry the RPC protocol.
    fn spawn_detached(&mut self) -> io::Result<Child>;
}

impl CommandRunner for Command {
    fn output_cancellable(&mut self) -> io::Result<Output> {
        run(self, None).map_err(|e| match e {
            RunError::Io(e) => e,
            RunError::TimedOut | RunError::Cancelled => {
                io::Error::new(io::ErrorKind::Interrupted, cancel::CANCELLED)
            }
        })
    }

    fn spawn_detached(&mut self) -> io::Result<Child> {
        self.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()
    }
}

/// Run to the end and collect the output, or kill the process with all its
/// children on timeout or cancellation.
pub fn run(cmd: &mut Command, timeout: Option<Duration>) -> Result<Output, RunError> {
    if cancel::is_cancelled() {
        return Err(RunError::Cancelled);
    }
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(RunError::Io)?;
    let tree = ProcessTree::attach(&child);
    let stdout = Collector::start(child.stdout.take());
    let stderr = Collector::start(child.stderr.take());

    let start = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(RunError::Io)? {
            break status;
        }
        let stop = if cancel::sleep(POLL).is_err() {
            Some(RunError::Cancelled)
        } else if timeout.is_some_and(|t| start.elapsed() >= t) {
            Some(RunError::TimedOut)
        } else {
            None
        };
        if let Some(reason) = stop {
            tree.kill(&mut child);
            let _ = child.wait();
            return Err(reason);
        }
    };

    let deadline = Instant::now() + OUTPUT_GRACE;
    Ok(Output { status, stdout: stdout.finish(deadline), stderr: stderr.finish(deadline) })
}

/// Reads a pipe in the background; both pipes must be drained at the same time
/// or a chatty process blocks.
struct Collector {
    data: Arc<Mutex<Vec<u8>>>,
    done: Receiver<()>,
}

impl Collector {
    fn start(pipe: Option<impl Read + Send + 'static>) -> Self {
        let data = Arc::new(Mutex::new(Vec::new()));
        let (tx, done) = mpsc::channel();
        if let Some(mut pipe) = pipe {
            let sink = Arc::clone(&data);
            thread::spawn(move || {
                let mut buf = [0u8; 8192];
                while let Ok(n) = pipe.read(&mut buf) {
                    if n == 0 {
                        break;
                    }
                    sink.lock().unwrap().extend_from_slice(&buf[..n]);
                }
                let _ = tx.send(());
            });
        }
        Collector { data, done }
    }

    fn finish(self, deadline: Instant) -> Vec<u8> {
        let _ = self.done.recv_timeout(deadline.saturating_duration_since(Instant::now()));
        std::mem::take(&mut *self.data.lock().unwrap())
    }
}

#[cfg(windows)]
struct ProcessTree {
    /// Null if the job could not be created; `kill` then falls back to taskkill.
    job: winapi::um::winnt::HANDLE,
}

#[cfg(windows)]
impl ProcessTree {
    fn attach(child: &Child) -> Self {
        use std::os::windows::io::AsRawHandle;
        use winapi::um::handleapi::CloseHandle;
        use winapi::um::jobapi2::{AssignProcessToJobObject, CreateJobObjectW};
        unsafe {
            let mut job = CreateJobObjectW(std::ptr::null_mut(), std::ptr::null());
            if !job.is_null() && AssignProcessToJobObject(job, child.as_raw_handle() as _) == 0 {
                CloseHandle(job);
                job = std::ptr::null_mut();
            }
            ProcessTree { job }
        }
    }

    fn kill(&self, child: &mut Child) {
        if !self.job.is_null() {
            unsafe { winapi::um::jobapi2::TerminateJobObject(self.job, 1) };
        } else {
            let _ = Command::new("taskkill")
                .args(["/T", "/F", "/PID", &child.id().to_string()])
                .output();
        }
        let _ = child.kill();
    }
}

#[cfg(windows)]
impl Drop for ProcessTree {
    fn drop(&mut self) {
        // The job has no kill-on-close: programs a script started on purpose
        // keep running after a normal end.
        if !self.job.is_null() {
            unsafe { winapi::um::handleapi::CloseHandle(self.job) };
        }
    }
}

#[cfg(not(windows))]
struct ProcessTree;

#[cfg(not(windows))]
impl ProcessTree {
    fn attach(_child: &Child) -> Self {
        ProcessTree
    }

    fn kill(&self, child: &mut Child) {
        let _ = child.kill();
    }
}

/// Open a file, program or address like a double click would. Unlike
/// `cmd /C start` nothing in `target` can become a second command.
#[cfg(windows)]
pub fn shell_open(target: &str) -> Result<(), String> {
    use std::ptr::null;
    use winapi::um::combaseapi::{CoInitializeEx, CoUninitialize};
    use winapi::um::objbase::{COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE};
    use winapi::um::processenv::ExpandEnvironmentStringsW;
    use winapi::um::shellapi::ShellExecuteW;
    use winapi::um::winuser::SW_SHOWNORMAL;

    if target.trim().is_empty() {
        return Err("nothing to open".to_string());
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let target_wide = wide(target);
    let code = unsafe {
        // Paths like %USERPROFILE%\Documents, unknown names stay as they are
        let size = ExpandEnvironmentStringsW(target_wide.as_ptr(), std::ptr::null_mut(), 0);
        let mut expanded = vec![0u16; size as usize + 1];
        ExpandEnvironmentStringsW(target_wide.as_ptr(), expanded.as_mut_ptr(), expanded.len() as u32);

        let com = CoInitializeEx(std::ptr::null_mut(), COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let code = ShellExecuteW(
            std::ptr::null_mut(), wide("open").as_ptr(), expanded.as_ptr(), null(), null(), SW_SHOWNORMAL,
        ) as isize;
        if com >= 0 {
            CoUninitialize();
        }
        code
    };
    match code {
        c if c > 32 => Ok(()),
        2 | 3 => Err("not found".to_string()),
        5 => Err("access denied".to_string()),
        31 => Err("no program is associated with this file type".to_string()),
        c => Err(format!("Windows error {}", c)),
    }
}

/// Text from a console program: UTF-8 if valid, else the OEM code page that
/// Windows PowerShell and cmd use for redirected output.
pub fn decode_output(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        Err(_) => decode_oem(bytes),
    }
}

#[cfg(windows)]
fn decode_oem(bytes: &[u8]) -> String {
    use winapi::um::stringapiset::MultiByteToWideChar;
    use winapi::um::winnls::CP_OEMCP;
    unsafe {
        let len = bytes.len() as i32;
        let size = MultiByteToWideChar(CP_OEMCP, 0, bytes.as_ptr() as _, len, std::ptr::null_mut(), 0);
        let mut wide = vec![0u16; size.max(0) as usize];
        let written = MultiByteToWideChar(CP_OEMCP, 0, bytes.as_ptr() as _, len, wide.as_mut_ptr(), size);
        String::from_utf16_lossy(&wide[..written.max(0) as usize])
    }
}

#[cfg(not(windows))]
fn decode_oem(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).into_owned()
}

/// Escape text for a single-quoted PowerShell string. PowerShell also accepts
/// typographic quotes as delimiters, so those must be doubled too.
pub fn ps_escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        out.push(c);
        if is_ps_single_quote(c) {
            out.push(c);
        }
    }
    out
}

pub fn is_ps_single_quote(c: char) -> bool {
    matches!(c, '\'' | '\u{2018}'..='\u{201B}')
}

pub fn is_ps_double_quote(c: char) -> bool {
    matches!(c, '"' | '\u{201C}'..='\u{201E}')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typographic_quotes_cannot_end_a_powershell_string() {
        assert_eq!(ps_escape("it's"), "it''s");
        assert_eq!(ps_escape("a\u{2019}; calc"), "a\u{2019}\u{2019}; calc");
    }

    #[cfg(windows)]
    mod windows {
        use super::*;
        use crate::cancel::CancelToken;

        /// A PowerShell parent that starts a ping child and prints its PID.
        fn parent_with_child() -> Command {
            let mut cmd = Command::new("powershell.exe");
            cmd.args(["-NoProfile", "-NonInteractive", "-Command",
                "$p = Start-Process ping -ArgumentList '-n','120','127.0.0.1' -PassThru -WindowStyle Hidden; \
                 [IO.File]::WriteAllText($env:KF_PIDFILE, $p.Id); Start-Sleep 120"]);
            cmd
        }

        fn is_running(pid: &str) -> bool {
            let out = Command::new("tasklist")
                .args(["/FI", &format!("PID eq {}", pid), "/NH", "/FO", "CSV"])
                .output().unwrap();
            String::from_utf8_lossy(&out.stdout).contains(&format!("\"{}\"", pid))
        }

        fn wait_for_pid(path: &std::path::Path) -> String {
            for _ in 0..1200 {
                if let Ok(pid) = std::fs::read_to_string(path) {
                    if !pid.is_empty() {
                        return pid;
                    }
                }
                thread::sleep(Duration::from_millis(50));
            }
            panic!("child process did not start");
        }

        /// Runs the parent, stops it once the child exists, returns the child's PID.
        fn stop_when_child_runs(name: &str, timeout: Option<Duration>) -> (RunError, String) {
            let pid_file = std::env::temp_dir().join(format!("kf-{}-{}.pid", name, std::process::id()));
            let _ = std::fs::remove_file(&pid_file);
            let token = CancelToken::new();
            let watcher = {
                let (token, pid_file) = (token.clone(), pid_file.clone());
                thread::spawn(move || {
                    let pid = wait_for_pid(&pid_file);
                    assert!(is_running(&pid), "child must run before the stop");
                    if timeout.is_none() {
                        token.cancel();
                    }
                    pid
                })
            };
            let _scope = cancel::enter(token);
            let error = run(parent_with_child().env("KF_PIDFILE", &pid_file), timeout).unwrap_err();
            let pid = watcher.join().unwrap();
            let _ = std::fs::remove_file(&pid_file);
            (error, pid)
        }

        #[test]
        fn cancel_kills_child_processes_too() {
            let (error, pid) = stop_when_child_runs("cancel", None);
            assert!(matches!(error, RunError::Cancelled));
            assert!(!is_running(&pid), "child survived the cancel");
        }

        #[test]
        fn timeout_kills_child_processes_too() {
            let (error, pid) = stop_when_child_runs("timeout", Some(Duration::from_secs(20)));
            assert!(matches!(error, RunError::TimedOut));
            assert!(!is_running(&pid), "child survived the timeout");
        }

        #[test]
        fn large_output_does_not_block() {
            let out = run(Command::new("powershell.exe").args(["-NoProfile", "-Command",
                "'x' * 300000; [Console]::Error.Write('e' * 100000)"]), None).unwrap();
            assert!(out.stdout.len() >= 300_000);
            assert!(out.stderr.len() >= 100_000);
        }
    }
}
