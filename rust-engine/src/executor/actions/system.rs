#[cfg(windows)]
use std::process::Command;
#[cfg(windows)]
use crate::process::{ps_escape, CommandRunner};

/// Activate (bring to foreground) an application by name
pub fn activate_app(app_name: &str) -> Result<(), String> {
    eprintln!("[System] Activating app: {}", app_name);
    #[cfg(windows)]
    {
        use winapi::um::winuser::{
            FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE, IsIconic,
        };

        // Try finding by window title first
        let wide_name: Vec<u16> = app_name.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let hwnd = FindWindowW(std::ptr::null(), wide_name.as_ptr());
            if !hwnd.is_null() {
                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_RESTORE);
                }
                SetForegroundWindow(hwnd);
                return Ok(());
            }
        }

        // Then by the name of the program, with or without ".exe"
        let wanted = app_name.to_lowercase();
        let program = super::window_mgmt::open_windows().into_iter().find(|hwnd| {
            let name = super::window_mgmt::program_of(*hwnd).unwrap_or_default().to_lowercase();
            (name == wanted || name.strip_suffix(".exe") == Some(&wanted))
                && unsafe { winapi::um::winuser::GetWindowTextLengthW(*hwnd) } > 0
        });
        if let Some(hwnd) = program {
            unsafe {
                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_RESTORE);
                }
                SetForegroundWindow(hwnd);
            }
            return Ok(());
        }

        // Fallback: try starting the app
        crate::process::shell_open(app_name).map_err(|e| format!("Failed to activate app: {}", e))?;
    }
    Ok(())
}

/// Quit an application
pub fn quit_app(app_name: &str, force: bool) -> Result<(), String> {
    eprintln!("[System] Quitting app: {} (force={})", app_name, force);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let args = if force {
            vec!["/F", "/IM", app_name]
        } else {
            vec!["/IM", app_name]
        };
        let output = Command::new("taskkill")
            .args(&args)
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to quit app: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Failed to quit '{}': {}", app_name, stderr.trim()));
        }
    }
    Ok(())
}

/// Hide (minimize) or show (restore) an application
pub fn hide_app(app_name: &str, action: &str) -> Result<(), String> {
    eprintln!("[System] {} app: {}", action, app_name);
    #[cfg(windows)]
    {
        use winapi::um::winuser::{FindWindowW, ShowWindow, SW_MINIMIZE, SW_RESTORE, SW_HIDE, SW_SHOW};

        let wide_name: Vec<u16> = app_name.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let hwnd = FindWindowW(std::ptr::null(), wide_name.as_ptr());
            if hwnd.is_null() {
                return Err(format!("Window '{}' not found", app_name));
            }
            let cmd = match action {
                "minimize" => SW_MINIMIZE,
                "restore" => SW_RESTORE,
                "hide" => SW_HIDE,
                "show" => SW_SHOW,
                _ => SW_MINIMIZE,
            };
            ShowWindow(hwnd, cmd);
        }
    }
    Ok(())
}

/// System sleep, restart, or shutdown
pub fn system_power(action: &str) -> Result<(), String> {
    eprintln!("[System] Power action: {}", action);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let args = match action {
            "sleep" => {
                // Use rundll32 for sleep
                Command::new("rundll32.exe")
                    .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                    .creation_flags(0x08000000)
                    .spawn_detached()
                    .map_err(|e| format!("Failed to sleep: {}", e))?;
                return Ok(());
            }
            "restart" => vec!["/r", "/t", "0"],
            "shutdown" => vec!["/s", "/t", "0"],
            "lock" => {
                Command::new("rundll32.exe")
                    .args(["user32.dll,LockWorkStation"])
                    .creation_flags(0x08000000)
                    .spawn_detached()
                    .map_err(|e| format!("Failed to lock: {}", e))?;
                return Ok(());
            }
            _ => return Err(format!("Unknown power action: {}", action)),
        };
        Command::new("shutdown")
            .args(&args)
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to {}: {}", action, e))?;
    }
    Ok(())
}

/// Set system volume (0-100) or mute/unmute
pub fn set_volume(level: i64, action: &str) -> Result<(), String> {
    eprintln!("[System] Set volume: action={} level={}", action, level);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        // Build the C# helper class and the action command
        let vol_action = match action {
            "set" => format!("[Audio]::SetVolume({}.0 / 100.0)", level.max(0).min(100)),
            "mute" => "[Audio]::SetMute($true)".to_string(),
            "unmute" => "[Audio]::SetMute($false)".to_string(),
            _ => return Err(format!("Unknown volume action: {}", action)),
        };

        let script = format!(
            r#"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public class Audio {{
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {{
        int f(); int g(); int h(); int i();
        int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
        int j();
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int k(); int l(); int m(); int n();
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
        int GetMute(out bool pbMute);
    }}
    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {{
        int Activate(ref Guid id, int clsCtx, int activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }}
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {{
        int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    }}
    private static IAudioEndpointVolume GetVolume() {{
        var type = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"));
        var enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(type);
        IMMDevice dev;
        enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
        Guid volId = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        object volObj;
        dev.Activate(ref volId, 1, 0, out volObj);
        return (IAudioEndpointVolume)volObj;
    }}
    public static void SetVolume(float level) {{
        GetVolume().SetMasterVolumeLevelScalar(level, Guid.Empty);
    }}
    public static void SetMute(bool mute) {{
        GetVolume().SetMute(mute, Guid.Empty);
    }}
}}
'@
{vol_action}
"#,
            vol_action = vol_action
        );

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to set volume: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Volume error: {}", stderr.trim()));
        }
    }
    eprintln!("[System] Volume set to {} (action={})", level, action);
    Ok(())
}

/// Set display brightness (0-100)
pub fn set_brightness(level: i64) -> Result<(), String> {
    eprintln!("[System] Set brightness: {}", level);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "(Get-WmiObject -Namespace root/wmi -Class WmiMonitorBrightnessMethods).WmiSetBrightness(0, {})",
            level.max(0).min(100)
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to set brightness: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Brightness error: {}", stderr.trim()));
        }
    }
    Ok(())
}

/// Restart the computer immediately
pub fn restart_computer() -> Result<(), String> {
    eprintln!("[System] Restarting computer");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("shutdown")
            .args(["/r", "/t", "0"])
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to restart: {}", e))?;
    }
    Ok(())
}

/// Shut down the computer immediately
pub fn shut_down_computer() -> Result<(), String> {
    eprintln!("[System] Shutting down computer");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("shutdown")
            .args(["/s", "/t", "0"])
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to shut down: {}", e))?;
    }
    Ok(())
}

/// Log out the current user
pub fn log_out() -> Result<(), String> {
    eprintln!("[System] Logging out current user");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("shutdown")
            .args(["/l"])
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to log out: {}", e))?;
    }
    Ok(())
}

/// Toggle the system mute state
pub fn toggle_mute() -> Result<(), String> {
    eprintln!("[System] Toggling mute");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        let script = r#"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public class AudioToggle {
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int f(); int g(); int h(); int i();
        int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
        int j();
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int k(); int l(); int m(); int n();
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
        int GetMute(out bool pbMute);
    }
    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid id, int clsCtx, int activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
    }
    private static IAudioEndpointVolume GetVolume() {
        var type = Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"));
        var enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(type);
        IMMDevice dev;
        enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
        Guid volId = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");
        object volObj;
        dev.Activate(ref volId, 1, 0, out volObj);
        return (IAudioEndpointVolume)volObj;
    }
    public static void ToggleMute() {
        var vol = GetVolume();
        bool muted;
        vol.GetMute(out muted);
        vol.SetMute(!muted, Guid.Empty);
    }
}
'@
[AudioToggle]::ToggleMute()
"#;

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to toggle mute: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Toggle mute error: {}", stderr.trim()));
        }
    }
    Ok(())
}

/// Start the screen saver
pub fn start_screen_saver() -> Result<(), String> {
    eprintln!("[System] Starting screen saver");
    #[cfg(windows)]
    {
        use winapi::um::winuser::SendMessageW;
        use winapi::shared::windef::HWND;

        const HWND_BROADCAST_VAL: HWND = 0xFFFF as HWND;
        const WM_SYSCOMMAND: u32 = 0x0112;
        const SC_SCREENSAVE: usize = 0xF140;

        unsafe {
            SendMessageW(HWND_BROADCAST_VAL, WM_SYSCOMMAND, SC_SCREENSAVE, 0);
        }
    }

    #[cfg(not(windows))]
    {
        return Err("Screen saver not supported on this platform".to_string());
    }

    Ok(())
}

/// Put the display to sleep
pub fn sleep_screen() -> Result<(), String> {
    eprintln!("[System] Sleeping display");
    #[cfg(windows)]
    {
        use winapi::um::winuser::SendMessageW;
        use winapi::shared::windef::HWND;

        const HWND_BROADCAST_VAL: HWND = 0xFFFF as HWND;
        const WM_SYSCOMMAND: u32 = 0x0112;
        const SC_MONITORPOWER: usize = 0xF170;

        unsafe {
            // 2 = turn off, 1 = low power, -1 = on
            SendMessageW(HWND_BROADCAST_VAL, WM_SYSCOMMAND, SC_MONITORPOWER, 2);
        }
    }

    #[cfg(not(windows))]
    {
        return Err("Sleep screen not supported on this platform".to_string());
    }

    Ok(())
}

/// Wake the display by sending a small mouse move input event
pub fn wake_screen() -> Result<(), String> {
    eprintln!("[System] Waking display");
    #[cfg(windows)]
    {
        use winapi::um::winuser::{SendInput, INPUT, INPUT_MOUSE, MOUSEINPUT, MOUSEEVENTF_MOVE};
        use std::mem::size_of;

        unsafe {
            let mut input: INPUT = std::mem::zeroed();
            input.type_ = INPUT_MOUSE;
            let mi = input.u.mi_mut();
            *mi = MOUSEINPUT {
                dx: 0,
                dy: 0,
                mouseData: 0,
                dwFlags: MOUSEEVENTF_MOVE,
                time: 0,
                dwExtraInfo: 0,
            };
            SendInput(1, &mut input, size_of::<INPUT>() as i32);
        }
    }

    #[cfg(not(windows))]
    {
        return Err("Wake screen not supported on this platform".to_string());
    }

    Ok(())
}

/// Set dark or light mode via the Windows registry
pub fn set_dark_mode(enabled: bool) -> Result<(), String> {
    eprintln!("[System] Setting dark mode: {}", enabled);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // AppsUseLightTheme: 0 = dark, 1 = light
        let value = if enabled { 0 } else { 1 };
        let script = format!(
            "Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' -Name 'AppsUseLightTheme' -Value {}; \
             Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize' -Name 'SystemUsesLightTheme' -Value {}",
            value, value
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to set dark mode: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Dark mode error: {}", stderr.trim()));
        }
    }

    #[cfg(not(windows))]
    {
        let _ = enabled;
        return Err("Dark mode not supported on this platform".to_string());
    }

    Ok(())
}

/// Set the desktop wallpaper using SystemParametersInfoW
pub fn set_desktop_image(path: &str) -> Result<(), String> {
    eprintln!("[System] Setting desktop image: {}", path);
    // Windows would show a black desktop and report success
    if !path.is_empty() && !std::path::Path::new(path).is_file() {
        return Err(format!("File not found: {}", path));
    }
    #[cfg(windows)]
    {
        use winapi::um::winuser::SystemParametersInfoW;
        use winapi::um::winuser::SPIF_UPDATEINIFILE;
        use winapi::um::winuser::SPIF_SENDCHANGE;

        const SPI_SETDESKWALLPAPER: u32 = 0x0014;

        let wide_path: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let result = SystemParametersInfoW(
                SPI_SETDESKWALLPAPER,
                0,
                wide_path.as_ptr() as *mut _,
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
            );
            if result == 0 {
                return Err("SystemParametersInfoW failed for wallpaper".to_string());
            }
        }
    }

    #[cfg(not(windows))]
    {
        let _ = path;
        return Err("Set desktop image not supported on this platform".to_string());
    }

    Ok(())
}

/// Play a sound file synchronously using PowerShell
pub fn play_sound(path: &str) -> Result<(), String> {
    eprintln!("[System] Playing sound: {}", path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "(New-Object Media.SoundPlayer '{}').PlaySync()",
            ps_escape(path)
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to play sound: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Play sound error: {}", stderr.trim()));
        }
    }

    #[cfg(not(windows))]
    {
        let _ = path;
        return Err("Play sound not supported on this platform".to_string());
    }

    Ok(())
}

/// Set the screen resolution using PowerShell and ChangeDisplaySettings
pub fn set_screen_resolution(width: i32, height: i32) -> Result<(), String> {
    eprintln!("[System] Setting screen resolution: {}x{}", width, height);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            r#"
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public class Display {{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
    public struct DEVMODE {{
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion; public short dmDriverVersion; public short dmSize;
        public short dmDriverExtra; public int dmFields;
        public int dmPositionX; public int dmPositionY; public int dmDisplayOrientation; public int dmDisplayFixedOutput;
        public short dmColor; public short dmDuplex; public short dmYResolution; public short dmTTOption;
        public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels; public int dmBitsPerPel;
        public int dmPelsWidth; public int dmPelsHeight;
        public int dmDisplayFlags; public int dmDisplayFrequency;
        public int dmICMMethod; public int dmICMIntent; public int dmMediaType; public int dmDitherType;
        public int dmReserved1; public int dmReserved2; public int dmPanningWidth; public int dmPanningHeight;
    }}

    [DllImport("user32.dll")] public static extern int EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);
    [DllImport("user32.dll")] public static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);

    public static void SetResolution(int w, int h) {{
        DEVMODE dm = new DEVMODE();
        dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        if (EnumDisplaySettings(null, -1, ref dm) != 0) {{
            dm.dmPelsWidth = w;
            dm.dmPelsHeight = h;
            dm.dmFields = 0x80000 | 0x100000; // DM_PELSWIDTH | DM_PELSHEIGHT
            int ret = ChangeDisplaySettings(ref dm, 0);
            if (ret != 0) throw new Exception("ChangeDisplaySettings returned " + ret);
        }} else {{
            throw new Exception("EnumDisplaySettings failed");
        }}
    }}
}}
'@
[Display]::SetResolution({width}, {height})
"#,
            width = width,
            height = height
        );

        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to set resolution: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Set resolution error: {}", stderr.trim()));
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (width, height);
        return Err("Set resolution not supported on this platform".to_string());
    }

    Ok(())
}

/// Activate the last application (simulate Alt+Tab)
pub fn activate_last_app() -> Result<(), String> {
    eprintln!("[System] Activating last app (Alt+Tab)");
    use crate::input::keyboard::{self, Modifier};
    keyboard::send_keystroke(0x09, &[Modifier::Alt]) // VK_TAB = 0x09
}

/// Activate the next application (simulate Alt+Tab)
pub fn activate_next_app() -> Result<(), String> {
    eprintln!("[System] Activating next app (Alt+Tab)");
    use crate::input::keyboard::{self, Modifier};
    keyboard::send_keystroke(0x09, &[Modifier::Alt]) // VK_TAB = 0x09
}

/// Hide all windows by simulating Win+D (show desktop)
pub fn hide_all_apps() -> Result<(), String> {
    eprintln!("[System] Hiding all apps (Win+D)");
    use crate::input::keyboard::{self, Modifier};
    keyboard::send_keystroke(0x44, &[Modifier::Win]) // VK_D = 0x44
}

/// Quit all running applications, skipping exclusions and system processes
pub fn quit_all_apps(exclusions: &[String]) -> Result<(), String> {
    eprintln!("[System] Quitting all apps (exclusions: {:?})", exclusions);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;

        // Get list of running processes
        let output = Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to list processes: {}", e))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut killed = Vec::new();

        for line in stdout.lines() {
            // CSV format: "process.exe","PID","Session","SessionNum","MemUsage"
            let name = line.split(',')
                .next()
                .unwrap_or("")
                .trim_matches('"')
                .to_string();

            if name.is_empty() {
                continue;
            }

            if !may_quit(&name, exclusions) {
                continue;
            }

            if !killed.contains(&name) {
                killed.push(name.clone());
                let _ = Command::new("taskkill")
                    .args(["/F", "/IM", &name])
                    .creation_flags(0x08000000)
                    .output_cancellable();
            }
        }

        eprintln!("[System] Killed processes: {:?}", killed);
    }

    #[cfg(not(windows))]
    {
        let _ = exclusions;
        return Err("Quit all apps not supported on this platform".to_string());
    }

    Ok(())
}

/// Programs that "Quit All" must not touch: Windows itself and KeyFlow
#[cfg(windows)]
const KEEP_RUNNING: [&str; 27] = [
    "explorer.exe", "svchost.exe", "csrss.exe", "wininit.exe", "services.exe", "lsass.exe", "smss.exe", "dwm.exe",
    "winlogon.exe", "System", "System Idle Process", "Registry", "fontdrvhost.exe", "sihost.exe", "taskhostw.exe",
    "ctfmon.exe", "conhost.exe", "RuntimeBroker.exe", "SearchHost.exe", "StartMenuExperienceHost.exe",
    "ShellExperienceHost.exe", "TextInputHost.exe", "SecurityHealthSystray.exe",
    // Our own window runs in this one
    "msedgewebview2.exe", "keyflow.exe", "powershell.exe", "cmd.exe",
];

#[cfg(windows)]
fn may_quit(program: &str, exclusions: &[String]) -> bool {
    !KEEP_RUNNING.iter().any(|keep| keep.eq_ignore_ascii_case(program))
        && !exclusions.iter().any(|e| program.to_lowercase().contains(&e.to_lowercase()))
}

#[cfg(all(test, windows))]
mod tests {
    use super::may_quit;

    #[test]
    fn quit_all_spares_windows_keyflow_and_exclusions() {
        let keep = crate::executor::get_str_list(&serde_json::json!({ "exclusions": "Notepad.exe, code,," }), "exclusions");
        assert_eq!(keep, ["Notepad.exe", "code"]);
        for name in ["explorer.exe", "KEYFLOW.exe", "msedgewebview2.exe", "notepad.exe", "Code.exe"] {
            assert!(!may_quit(name, &keep), "{name}");
        }
        assert!(may_quit("calc.exe", &keep));
    }
}
