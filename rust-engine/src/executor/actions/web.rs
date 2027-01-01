use crate::logging::{brief, brief_url};
#[cfg(windows)]
use crate::process::{ps_escape, CommandRunner};
#[cfg(windows)]
use std::process::Command;

/// Open a URL in the default browser
pub fn open_url(url: &str) -> Result<(), String> {
    eprintln!("[Web] Opening URL: {}", brief_url(url));
    #[cfg(windows)]
    {
        crate::process::shell_open(url).map_err(|e| format!("Failed to open URL: {}", e))?;
    }
    Ok(())
}

/// Get the current URL from the active browser tab via UI Automation
pub fn get_url_from_browser() -> Result<String, String> {
    eprintln!("[Web] Getting URL from browser");
    #[cfg(windows)]
    {
        use super::window_mgmt::{open_windows, program_of};
        const BROWSERS: [&str; 7] = ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "chromium.exe"];
        // The one that was used last is in front of the others
        let window = open_windows().into_iter().find(|hwnd| {
            let has_title = unsafe { winapi::um::winuser::GetWindowTextLengthW(*hwnd) > 0 };
            has_title && program_of(*hwnd).is_some_and(|p| BROWSERS.iter().any(|b| b.eq_ignore_ascii_case(&p)))
        });
        crate::windows::ui_automation::browser_url(window.ok_or("No browser window is open")?)
    }

    #[cfg(not(windows))]
    Err("Not supported on this platform".to_string())
}

/// Make an HTTP request and return the response body.
/// Uses PowerShell Invoke-WebRequest since we don't have the reqwest crate.
pub fn http_request(url: &str, method: &str, headers: &str, body: &str) -> Result<String, String> {
    eprintln!("[Web] HTTP {} {}", method, brief_url(url));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        let mut script = format!(
            "$ProgressPreference = 'SilentlyContinue'; [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false); $params = @{{ Uri = '{}'; Method = '{}'; UseBasicParsing = $true }}; ",
            ps_escape(url),
            ps_escape(method)
        );

        // Parse headers (format: "Key: Value\nKey2: Value2")
        if !headers.is_empty() {
            script.push_str("$hdrs = @{}; ");
            for line in headers.lines() {
                if let Some((key, val)) = line.split_once(':') {
                    script.push_str(&format!(
                        "$hdrs['{}'] = '{}'; ",
                        ps_escape(key.trim()),
                        ps_escape(val.trim())
                    ));
                }
            }
            script.push_str("$params['Headers'] = $hdrs; ");
        }

        // Add body if present
        if !body.is_empty() {
            script.push_str(&format!(
                "$params['Body'] = [Text.Encoding]::UTF8.GetBytes('{}'); ",
                ps_escape(body)
            ));
        }

        script.push_str("try { $resp = Invoke-WebRequest @params } catch { throw $_.Exception.Message }; \
            $enc = [Text.Encoding]::UTF8; \
            if (\"$($resp.Headers['Content-Type'])\" -match 'charset=\"?([\\w-]+)') { try { $enc = [Text.Encoding]::GetEncoding($Matches[1]) } catch {} }; \
            [Console]::Out.Write($enc.GetString($resp.RawContentStream.ToArray()))");

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("HTTP request failed: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("HTTP {} {} failed: {}", method, url, stderr.trim()));
        }

        let response = String::from_utf8_lossy(&output.stdout).to_string();
        return Ok(response);
    }

    #[cfg(not(windows))]
    {
        let _ = (url, method, headers, body);
        Err("HTTP requests not supported on this platform".to_string())
    }
}

/// Open the default browser with a search query for the specified engine
pub fn search_the_web(query: &str, engine: &str) -> Result<(), String> {
    eprintln!("[Web] Searching {} on {}", brief(query), engine);

    let encoded = super::variables::url_encode(query);

    let search_url = match engine.to_lowercase().as_str() {
        "google" => format!("https://www.google.com/search?q={}", encoded),
        "bing" => format!("https://www.bing.com/search?q={}", encoded),
        "duckduckgo" | "ddg" => format!("https://duckduckgo.com/?q={}", encoded),
        _ => format!("https://www.google.com/search?q={}", encoded),
    };

    open_url(&search_url)
}
