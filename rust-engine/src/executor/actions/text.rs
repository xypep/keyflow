use crate::logging::brief;
#[cfg(windows)]
use crate::process::{ps_escape, CommandRunner};
#[cfg(windows)]
use std::process::Command;

/// Display text in an overlay window (using PowerShell WPF)
pub fn display_text(text: &str, duration_ms: u64, font_size: u32) -> Result<(), String> {
    eprintln!("[Text] Displaying {} for {}ms at {}px", brief(text), duration_ms, font_size);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            r#"
Add-Type -AssemblyName PresentationFramework
$window = New-Object System.Windows.Window
$window.WindowStyle = 'None'
$window.AllowsTransparency = $true
$window.Background = [System.Windows.Media.Brushes]::Transparent
$window.Topmost = $true
$window.SizeToContent = 'WidthAndHeight'
$window.WindowStartupLocation = 'CenterScreen'

$border = New-Object System.Windows.Controls.Border
$border.Background = New-Object System.Windows.Media.SolidColorBrush([System.Windows.Media.Color]::FromArgb(230, 30, 30, 30))
$border.CornerRadius = New-Object System.Windows.CornerRadius(8)
$border.Padding = New-Object System.Windows.Thickness(24, 16, 24, 16)

$text = New-Object System.Windows.Controls.TextBlock
$text.Text = '{}'
$text.FontSize = {}
$text.Foreground = [System.Windows.Media.Brushes]::White
$text.FontFamily = New-Object System.Windows.Media.FontFamily('Segoe UI')
$text.TextWrapping = 'Wrap'
$text.MaxWidth = 600

$border.Child = $text
$window.Content = $border

$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds({})
$timer.Add_Tick({{ $window.Close() }})
$timer.Start()

$window.ShowDialog() | Out-Null
            "#,
            ps_escape(text),
            font_size,
            duration_ms,
        );

        Command::new("powershell")
            .args(["-NoProfile", "-STA", "-Command", &script])
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to display text: {}", e))?;
    }
    Ok(())
}
