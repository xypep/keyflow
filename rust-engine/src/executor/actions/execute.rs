use super::script_vars;
use crate::cancel;
use crate::executor::{get_i64, get_str};
use crate::process::{self, RunError};
use std::collections::HashMap;
use std::process::Command;
use std::time::Duration;

/// Execute a shell script (PowerShell or CMD) and return stdout.
///
/// Macro variables are passed as environment variables, see [`script_vars`].
pub fn execute_shell_script(
    params: &serde_json::Value,
    vars: &HashMap<String, String>,
) -> Result<String, String> {
    let script = get_str(params, "script", "");
    if script.is_empty() {
        return Err("No script provided".into());
    }

    let shell = get_str(params, "shell", "powershell");
    let timeout_ms = get_i64(params, "timeout", 30000).max(0) as u64;
    let working_dir = get_str(params, "workingDirectory", "");

    let prepared = script_vars::prepare(shell, script, vars)?;

    let mut cmd = match shell {
        "cmd" => cmd_command(&prepared),
        _ => {
            // Default to PowerShell
            let mut c = Command::new("powershell.exe");
            c.args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy", "Bypass",
                "-Command",
                &prepared.script,
            ]);
            c
        }
    };
    cmd.envs(prepared.env);

    if !working_dir.is_empty() {
        cmd.current_dir(working_dir);
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let output = process::run(&mut cmd, Some(Duration::from_millis(timeout_ms))).map_err(|e| match e {
        RunError::Io(e) => format!("Failed to run {}: {}", shell, e),
        RunError::TimedOut => format!("Script timed out after {}ms", timeout_ms),
        RunError::Cancelled => cancel::CANCELLED.to_string(),
    })?;

    let stdout = process::decode_output(&output.stdout);

    if !output.status.success() {
        let stderr = process::decode_output(&output.stderr);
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

#[cfg(windows)]
fn cmd_command(prepared: &script_vars::PreparedScript) -> Command {
    use std::os::windows::process::CommandExt;
    let mut c = Command::new("cmd.exe");
    if prepared.delayed_expansion {
        c.arg("/V:ON");
    }
    // cmd does not understand the usual \" quoting. With /S it removes only the
    // outer quotes and takes everything in between as written.
    c.raw_arg(format!("/S /C \"{}\"", prepared.script));
    c
}

#[cfg(not(windows))]
fn cmd_command(prepared: &script_vars::PreparedScript) -> Command {
    let mut c = Command::new("cmd.exe");
    c.args(["/C", &prepared.script]);
    c
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::Instant;

    /// Tries to break out of every kind of quoting.
    const EVIL: &str = "a'b\"c’d & echo HACKED; Write-Output HACKED `$(1+1) $(1+1) %PATH% !x! | more ^& ä€";

    fn run(shell: &str, script: &str, value: &str) -> Result<String, String> {
        let vars = HashMap::from([("v".to_string(), value.to_string())]);
        execute_shell_script(&json!({ "script": script, "shell": shell, "timeout": 60000 }), &vars)
    }

    #[test]
    fn powershell_gets_values_as_data() {
        // Output as UTF-8 so that the comparison covers umlauts and €
        let script = "[Console]::OutputEncoding = [Text.Encoding]::UTF8\n\
                      Write-Output %v%\nWrite-Output \"<%v%>\"\nWrite-Output '<%v%>'\n\
                      $h = @'\n%v%\n'@\nWrite-Output $h";
        let out = run("powershell", script, EVIL).unwrap();
        let expected = format!("{0}\r\n<{0}>\r\n<{0}>\r\n{0}", EVIL);
        assert_eq!(out.trim_start_matches('\u{feff}'), expected);
    }

    #[test]
    fn cmd_gets_values_as_data() {
        // Without € and ’, which the OEM code page cannot represent
        let value = "a'b\"c & echo HACKED | more ^& %PATH% !x! ä";
        assert_eq!(run("cmd", "echo %v%", value).unwrap(), value);
        assert_eq!(run("cmd", "echo Hi! \"%v%\"&echo second", "x & y").unwrap(), "Hi! \"x & y\"\r\nsecond");
    }

    #[test]
    fn numbers_compare_as_numbers() {
        assert_eq!(run("powershell", "if (%v% -gt 5) { 'big' } else { 'small' }", "10").unwrap(), "big");
    }

    #[test]
    fn umlauts_survive_the_default_code_page() {
        assert_eq!(run("powershell", "Write-Output %v%", "Größe ä").unwrap(), "Größe ä");
    }

    #[test]
    fn timeout_is_reported() {
        let start = Instant::now();
        let params = json!({ "script": "Start-Sleep 120", "timeout": 1000 });
        let error = execute_shell_script(&params, &HashMap::new()).unwrap_err();
        assert_eq!(error, "Script timed out after 1000ms");
        assert!(start.elapsed() < Duration::from_secs(60));
    }

    #[test]
    fn exit_code_is_an_error() {
        assert!(run("cmd", "exit 3", "").unwrap_err().contains("code 3"));
    }
}
