use std::collections::HashMap;
use std::process::Command;
use std::time::Duration;

/// Execute a shell script (PowerShell or CMD) and return stdout
pub fn execute_shell_script(
    params: &serde_json::Value,
    vars: &HashMap<String, String>,
) -> Result<String, String> {
    let script = params["script"].as_str().unwrap_or("");
    if script.is_empty() {
        return Err("No script provided".into());
    }

    let shell = params["shell"].as_str().unwrap_or("powershell");
    let timeout_ms = params["timeout"].as_u64().unwrap_or(30000);
    let working_dir = params["workingDirectory"].as_str().unwrap_or("");

    // Substitute variables in script: %varName% -> value
    let mut resolved_script = script.to_string();
    for (k, v) in vars {
        resolved_script = resolved_script.replace(&format!("%{}%", k), v);
    }

    let mut cmd = match shell {
        "cmd" => {
            let mut c = Command::new("cmd.exe");
            c.args(["/C", &resolved_script]);
            c
        }
        _ => {
            // Default to PowerShell
            let mut c = Command::new("powershell.exe");
            c.args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy", "Bypass",
                "-Command",
                &resolved_script,
            ]);
            c
        }
    };

    if !working_dir.is_empty() {
        cmd.current_dir(working_dir);
    }

    // Capture output with timeout
    let child = cmd
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn {}: {}", shell, e))?;

    let output = wait_with_timeout(child, Duration::from_millis(timeout_ms))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if !output.status.success() {
        let code = output.status.code().unwrap_or(-1);
        return Err(format!(
            "Script exited with code {}.\nstdout: {}\nstderr: {}",
            code,
            stdout.trim(),
            stderr.trim()
        ));
    }

    Ok(stdout.trim_end().to_string())
}

fn wait_with_timeout(
    child: std::process::Child,
    timeout: Duration,
) -> Result<std::process::Output, String> {
    use std::sync::mpsc;
    use std::thread;

    let (tx, rx) = mpsc::channel();

    let handle = thread::spawn(move || {
        let mut child = child;
        let result = child.wait_with_output();
        let _ = tx.send(result);
    });

    match rx.recv_timeout(timeout) {
        Ok(result) => {
            let _ = handle.join();
            result.map_err(|e| format!("Script IO error: {}", e))
        }
        Err(_) => {
            // Timeout — try to kill the process
            // The child is moved into the thread, so we can't kill it directly.
            // The thread will eventually finish when the process completes or is killed.
            Err(format!(
                "Script timed out after {}ms",
                timeout.as_millis()
            ))
        }
    }
}
