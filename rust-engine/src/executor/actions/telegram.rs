//! Telegram Bot API action handlers
//!
//! Uses PowerShell's Invoke-RestMethod to make HTTPS calls to the Telegram
//! Bot API — no native TLS or C compiler dependencies needed.

use serde_json::Value;
use std::collections::HashMap;
use std::io::Write;
use std::process::Command;
use std::os::windows::process::CommandExt;

use crate::executor::{get_str, get_i64, ExecError};

type MacroVariables = HashMap<String, String>;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// ── Helpers ───────────────────────────────────────────────────

fn get_token(params: &Value) -> Result<String, ExecError> {
    let token = get_str(params, "bot_token", "");
    if token.is_empty() {
        return Err(ExecError::ActionError(
            "Telegram bot token not configured. Go to Settings → Integrations.".into(),
        ));
    }
    Ok(token.to_string())
}

/// Escape a string for embedding in a PowerShell single-quoted string
fn ps_escape(s: &str) -> String {
    s.replace('\'', "''")
}

/// Replace {{varname}} placeholders with values from the vars map
fn resolve(s: &str, vars: &MacroVariables) -> String {
    let mut result = s.to_string();
    for (k, v) in vars {
        result = result.replace(&format!("{{{{{}}}}}", k), v);
    }
    result
}

/// Run a PowerShell script and return its stdout, or an error string
fn run_ps(script: &str) -> Result<String, ExecError> {
    let output = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| ExecError::ActionError(format!("PowerShell launch failed: {}", e)))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        // Strip ANSI/BOM artifacts and take only the first meaningful line
        let msg = stderr
            .lines()
            .find(|l| {
                let t = l.trim();
                !t.is_empty() && !t.starts_with('+') && !t.starts_with("At ")
                    && !t.starts_with("CategoryInfo") && !t.starts_with("FullyQualifiedErrorId")
            })
            .map(|l| l.trim().to_string())
            .unwrap_or_else(|| stderr.trim().to_string());
        return Err(ExecError::ActionError(format!("Telegram error: {}", msg)));
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

// ── Action handlers ───────────────────────────────────────────

/// Send a text message to a Telegram chat
pub fn telegram_send_message(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let chat_id = resolve(get_str(params, "chatId", ""), vars);
    let text = resolve(get_str(params, "text", ""), vars);
    let parse_mode = get_str(params, "parseMode", "");
    let disable_notification = params
        .get("disableNotification")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    if chat_id.is_empty() {
        return Err(ExecError::ActionError("Telegram: chatId is required".into()));
    }
    if text.is_empty() {
        return Err(ExecError::ActionError("Telegram: text is required".into()));
    }

    let parse_mode_line = if !parse_mode.is_empty() && parse_mode != "Plain" {
        format!("parse_mode = '{}';", ps_escape(parse_mode))
    } else {
        String::new()
    };

    let script = format!(
        r#"
$body = @{{
  chat_id = '{chat_id}';
  text = '{text}';
  disable_notification = {disable};
  {parse_mode}
}} | ConvertTo-Json
try {{
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/sendMessage' -Method POST -ContentType 'application/json; charset=utf-8' -Body $body
  if (-not $r.ok) {{ throw $r.description }}
  Write-Output 'ok'
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        chat_id = ps_escape(&chat_id),
        text = ps_escape(&text),
        disable = if disable_notification { "$true" } else { "$false" },
        parse_mode = parse_mode_line,
        token = ps_escape(&token),
    );

    run_ps(&script)?;
    eprintln!("[Telegram] Message sent to chat {}", chat_id);
    Ok(())
}

/// Fetch recent messages from a chat via getUpdates, filtered by chatId
pub fn telegram_read_messages(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let chat_id = resolve(get_str(params, "chatId", ""), vars);
    let limit = get_i64(params, "limit", 10).min(100).max(1);
    let variable = get_str(params, "variable", "telegramMessages").to_string();

    let filter = if chat_id.is_empty() {
        String::from("$true")
    } else {
        format!("$_.message.chat.id -eq '{}'", ps_escape(&chat_id))
    };

    let script = format!(
        r#"
try {{
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/getUpdates?limit={limit}'
  if (-not $r.ok) {{ throw $r.description }}
  $msgs = @($r.result | Where-Object {{ {filter} }} | ForEach-Object {{
    @{{
      message_id = $_.message.message_id
      from = if ($_.message.from) {{ $_.message.from.username }} else {{ '' }}
      text = if ($_.message.text) {{ $_.message.text }} else {{ '' }}
      date = $_.message.date
      chat_id = $_.message.chat.id
    }}
  }})
  $msgs | ConvertTo-Json -Compress -Depth 5
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        token = ps_escape(&token),
        limit = limit,
        filter = filter,
    );

    let output = run_ps(&script)?;
    vars.insert(variable, if output.is_empty() { "[]".to_string() } else { output });
    eprintln!("[Telegram] Read messages done");
    Ok(())
}

/// Send a photo file to a Telegram chat
pub fn telegram_send_photo(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let chat_id = resolve(get_str(params, "chatId", ""), vars);
    let photo_path = resolve(get_str(params, "photoPath", ""), vars);
    let caption = resolve(get_str(params, "caption", ""), vars);

    if chat_id.is_empty() {
        return Err(ExecError::ActionError("Telegram: chatId is required".into()));
    }
    if photo_path.is_empty() {
        return Err(ExecError::ActionError("Telegram: photoPath is required".into()));
    }

    let caption_line = if caption.is_empty() {
        String::new()
    } else {
        format!("caption = '{}';", ps_escape(&caption))
    };

    let script = format!(
        r#"
try {{
  $form = @{{
    chat_id = '{chat_id}';
    {caption}
    photo = Get-Item -LiteralPath '{path}'
  }}
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/sendPhoto' -Method POST -Form $form
  if (-not $r.ok) {{ throw $r.description }}
  Write-Output 'ok'
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        chat_id = ps_escape(&chat_id),
        caption = caption_line,
        path = ps_escape(&photo_path),
        token = ps_escape(&token),
    );

    run_ps(&script)?;
    eprintln!("[Telegram] Photo sent to chat {}", chat_id);
    Ok(())
}

/// Send a document/file to a Telegram chat
pub fn telegram_send_file(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let chat_id = resolve(get_str(params, "chatId", ""), vars);
    let file_path = resolve(get_str(params, "filePath", ""), vars);
    let caption = resolve(get_str(params, "caption", ""), vars);

    if chat_id.is_empty() {
        return Err(ExecError::ActionError("Telegram: chatId is required".into()));
    }
    if file_path.is_empty() {
        return Err(ExecError::ActionError("Telegram: filePath is required".into()));
    }

    let caption_line = if caption.is_empty() {
        String::new()
    } else {
        format!("caption = '{}';", ps_escape(&caption))
    };

    let script = format!(
        r#"
try {{
  $form = @{{
    chat_id = '{chat_id}';
    {caption}
    document = Get-Item -LiteralPath '{path}'
  }}
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/sendDocument' -Method POST -Form $form
  if (-not $r.ok) {{ throw $r.description }}
  Write-Output 'ok'
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        chat_id = ps_escape(&chat_id),
        caption = caption_line,
        path = ps_escape(&file_path),
        token = ps_escape(&token),
    );

    run_ps(&script)?;
    eprintln!("[Telegram] File sent to chat {}", chat_id);
    Ok(())
}

/// Fetch all pending bot updates
pub fn telegram_get_updates(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let limit = get_i64(params, "limit", 10).min(100).max(1);
    let timeout = get_i64(params, "timeout", 0).max(0);
    let variable = get_str(params, "variable", "telegramUpdates").to_string();

    let script = format!(
        r#"
try {{
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/getUpdates?limit={limit}&timeout={timeout}'
  if (-not $r.ok) {{ throw $r.description }}
  $r.result | ConvertTo-Json -Compress -Depth 10
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        token = ps_escape(&token),
        limit = limit,
        timeout = timeout,
    );

    let output = run_ps(&script)?;
    vars.insert(variable, if output.is_empty() { "[]".to_string() } else { output });
    eprintln!("[Telegram] Got updates");
    Ok(())
}

/// Reply to a specific message in a Telegram chat
pub fn telegram_reply_to_message(
    params: &Value,
    vars: &mut MacroVariables,
    _stdout: &mut impl Write,
) -> Result<(), ExecError> {
    let token = get_token(params)?;
    let chat_id = resolve(get_str(params, "chatId", ""), vars);
    let message_id_str = resolve(get_str(params, "messageId", ""), vars);
    let text = resolve(get_str(params, "text", ""), vars);
    let parse_mode = get_str(params, "parseMode", "");

    if chat_id.is_empty() {
        return Err(ExecError::ActionError("Telegram: chatId is required".into()));
    }
    if text.is_empty() {
        return Err(ExecError::ActionError("Telegram: text is required".into()));
    }
    let message_id: i64 = message_id_str.parse().unwrap_or(0);
    if message_id == 0 {
        return Err(ExecError::ActionError("Telegram: valid messageId is required".into()));
    }

    let parse_mode_line = if !parse_mode.is_empty() && parse_mode != "Plain" {
        format!("parse_mode = '{}';", ps_escape(parse_mode))
    } else {
        String::new()
    };

    let script = format!(
        r#"
$body = @{{
  chat_id = '{chat_id}';
  text = '{text}';
  reply_to_message_id = {msg_id};
  {parse_mode}
}} | ConvertTo-Json
try {{
  $r = Invoke-RestMethod -Uri 'https://api.telegram.org/bot{token}/sendMessage' -Method POST -ContentType 'application/json; charset=utf-8' -Body $body
  if (-not $r.ok) {{ throw $r.description }}
  Write-Output 'ok'
}} catch {{
  Write-Error $_.Exception.Message
  exit 1
}}
"#,
        chat_id = ps_escape(&chat_id),
        text = ps_escape(&text),
        msg_id = message_id,
        parse_mode = parse_mode_line,
        token = ps_escape(&token),
    );

    run_ps(&script)?;
    eprintln!("[Telegram] Reply sent to message {} in chat {}", message_id, chat_id);
    Ok(())
}
