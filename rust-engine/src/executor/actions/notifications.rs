use std::process::Command;

/// Show a Windows toast notification using BurntToast or fallback to balloon tip
pub fn system_notification(title: &str, message: &str) -> Result<(), String> {
    eprintln!("[Notification] Toast: {} - {}", title, message);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Use .NET balloon tip which works reliably without extra modules
        let script = format!(
            r#"
Add-Type -AssemblyName System.Windows.Forms
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = [System.Drawing.SystemIcons]::Information
$notify.Visible = $true
$notify.ShowBalloonTip(5000, '{}', '{}', [System.Windows.Forms.ToolTipIcon]::Info)
Start-Sleep -Milliseconds 100
$notify.Dispose()
"#,
            title.replace('\'', "''"),
            message.replace('\'', "''"),
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| format!("Failed to show notification: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Notification error: {}", stderr.trim()));
        }
    }
    Ok(())
}

/// Show an alert popup (blocking)
pub fn alert(title: &str, message: &str) -> Result<(), String> {
    eprintln!("[Notification] Alert: {} - {}", title, message);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "Add-Type -AssemblyName PresentationFramework; \
             [System.Windows.MessageBox]::Show('{}', '{}', 'OK', 'Information') | Out-Null",
            message.replace('\'', "''"),
            title.replace('\'', "''"),
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-STA", "-Command", &script])
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| format!("Failed to show alert: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Alert error: {}", stderr.trim()));
        }
    }
    Ok(())
}

/// Play a beep sound
pub fn beep(frequency: u32, duration: u32) -> Result<(), String> {
    // Clamp frequency to valid range
    let freq = frequency.max(37).min(32767);
    let dur = duration.max(1);
    eprintln!("[Notification] Beep: {}Hz for {}ms", freq, dur);
    #[cfg(windows)]
    {
        use winapi::um::utilapiset::Beep;
        unsafe {
            if Beep(freq, dur) == 0 {
                return Err("Beep failed".to_string());
            }
        }
    }
    Ok(())
}

/// Speak text using Windows SAPI
pub fn speak_text(text: &str) -> Result<(), String> {
    eprintln!("[Notification] Speaking: {}", text);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "Add-Type -AssemblyName System.Speech; \
             $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; \
             $synth.Speak('{}')",
            text.replace('\'', "''"),
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| format!("Failed to speak: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Speak error: {}", stderr.trim()));
        }
    }
    Ok(())
}

/// Log a message (writes to stderr for now, could be a log file later)
pub fn log_message(message: &str) -> Result<(), String> {
    eprintln!("[Log] {}", message);
    Ok(())
}
