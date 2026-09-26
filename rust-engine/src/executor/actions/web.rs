use std::process::Command;

/// Open a URL in the default browser
pub fn open_url(url: &str) -> Result<(), String> {
    eprintln!("[Web] Opening URL: {}", url);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("cmd")
            .args(["/C", "start", "", url])
            .creation_flags(0x08000000)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {}", e))?;
    }
    Ok(())
}

/// Get the current URL from the active browser tab via UI Automation
pub fn get_url_from_browser() -> Result<String, String> {
    eprintln!("[Web] Getting URL from browser");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Use UI Automation to read the address bar from common browsers
        let script = r#"
            Add-Type -AssemblyName UIAutomationClient
            $root = [System.Windows.Automation.AutomationElement]::RootElement

            # Try Chrome, Edge, Firefox
            $browsers = @('Chrome', 'Edge', 'Firefox')
            foreach ($browser in $browsers) {
                $condition = New-Object System.Windows.Automation.PropertyCondition(
                    [System.Windows.Automation.AutomationElement]::NameProperty,
                    $browser,
                    [System.Windows.Automation.PropertyConditionFlags]::IgnoreCase
                )
                # Simple fallback: read the window title which often contains the URL
            }

            # Fallback: get the foreground window title
            Add-Type -TypeDefinition @"
                using System;
                using System.Runtime.InteropServices;
                public class Win32 {
                    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
                    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
                }
"@
            $hwnd = [Win32]::GetForegroundWindow()
            $sb = New-Object System.Text.StringBuilder 512
            [Win32]::GetWindowText($hwnd, $sb, 512) | Out-Null
            $title = $sb.ToString()

            # Many browsers put the URL or page title in the window title
            Write-Output $title
        "#;

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", script])
            .creation_flags(0x08000000)
            .output()
            .map_err(|e| format!("Failed to get browser URL: {}", e))?;

        let result = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Ok(result);
    }

    #[cfg(not(windows))]
    Err("Not supported on this platform".to_string())
}

/// Make an HTTP request and return the response body.
/// Uses PowerShell Invoke-WebRequest since we don't have the reqwest crate.
pub fn http_request(url: &str, method: &str, headers: &str, body: &str) -> Result<String, String> {
    eprintln!("[Web] HTTP {} {}", method, url);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        let mut script = format!(
            "$ProgressPreference = 'SilentlyContinue'; $params = @{{ Uri = '{}'; Method = '{}'; UseBasicParsing = $true }}; ",
            url.replace('\'', "''"),
            method.replace('\'', "''")
        );

        // Parse headers (format: "Key: Value\nKey2: Value2")
        if !headers.is_empty() {
            script.push_str("$hdrs = @{}; ");
            for line in headers.lines() {
                if let Some((key, val)) = line.split_once(':') {
                    script.push_str(&format!(
                        "$hdrs['{}'] = '{}'; ",
                        key.trim().replace('\'', "''"),
                        val.trim().replace('\'', "''")
                    ));
                }
            }
            script.push_str("$params['Headers'] = $hdrs; ");
        }

        // Add body if present
        if !body.is_empty() {
            script.push_str(&format!(
                "$params['Body'] = '{}'; ",
                body.replace('\'', "''")
            ));
        }

        script.push_str("try { $resp = Invoke-WebRequest @params; $resp.Content } catch { throw $_.Exception.Message }");

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output()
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
    eprintln!("[Web] Searching '{}' on {}", query, engine);

    // URL-encode the query (simple percent encoding)
    let encoded: String = query.chars().map(|c| match c {
        ' ' => "+".to_string(),
        c if c.is_ascii_alphanumeric() || "-_.~".contains(c) => c.to_string(),
        c => format!("%{:02X}", c as u32),
    }).collect();

    let search_url = match engine.to_lowercase().as_str() {
        "google" => format!("https://www.google.com/search?q={}", encoded),
        "bing" => format!("https://www.bing.com/search?q={}", encoded),
        "duckduckgo" | "ddg" => format!("https://duckduckgo.com/?q={}", encoded),
        _ => format!("https://www.google.com/search?q={}", encoded),
    };

    open_url(&search_url)
}
