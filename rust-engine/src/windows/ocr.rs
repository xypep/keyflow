use super::screen_capture::{ScreenRegion, capture_screen, save_as_bmp};
use crate::process::CommandRunner;
use std::process::Command;

/// Perform OCR on a screen region using Windows OCR API via PowerShell.
/// The approach: capture region -> save as temp BMP -> call PowerShell with
/// Windows.Media.Ocr -> return recognized text.
pub fn ocr_screen_region(
    region: Option<ScreenRegion>,
    _language: &str,
) -> Result<String, String> {
    // Capture the region
    let capture = capture_screen(region)?;

    // Save to a temp file
    let temp_path = std::env::temp_dir().join("keyflow_ocr_temp.bmp");
    let temp_str = temp_path.to_string_lossy().to_string();
    save_as_bmp(&capture, &temp_str)?;

    // Run PowerShell OCR script using Windows.Media.Ocr
    let ps_script = format!(
        r#"
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.StorageFile, Windows.Foundation, ContentType = WindowsRuntime]

function Await($WinRtTask, $ResultType) {{
    $asTask = $WinRtTask.GetType().GetMethod('AsTask', @($WinRtTask.GetType()))
    if ($asTask -eq $null) {{
        $asTaskGeneric = [System.WindowsRuntimeSystemExtensions].GetMethods() |
            Where-Object {{ $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.IsGenericMethod }} |
            Select-Object -First 1
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
    }} else {{
        $netTask = $asTask.Invoke($WinRtTask, @())
    }}
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}}

$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync("{temp_path}")) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($engine -eq $null) {{
    Write-Error "OCR engine not available"
    exit 1
}}

$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
Write-Output $result.Text
"#,
        temp_path = temp_str.replace('\\', "\\\\"),
    );

    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy", "Bypass",
            "-Command",
            &ps_script,
        ])
        .output_cancellable()
        .map_err(|e| format!("Failed to run OCR PowerShell: {}", e))?;

    // Clean up temp file
    let _ = std::fs::remove_file(&temp_path);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("OCR failed: {}", stderr.trim()));
    }

    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    Ok(text)
}
