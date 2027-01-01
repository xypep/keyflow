//! Text recognition of Windows.

use super::screen_capture::{capture_screen, ScreenRegion};
use super::ui_automation::with_com;
use ::windows::core::{Result, HSTRING};
use ::windows::Globalization::Language;
use ::windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
use ::windows::Media::Ocr::OcrEngine;
use ::windows::Storage::Streams::DataWriter;

/// Read the text on a part of the screen, one line per line of text. Falls
/// back to the languages of the user if Windows cannot read `language`.
pub fn ocr_screen_region(region: Option<ScreenRegion>, language: &str) -> std::result::Result<String, String> {
    let capture = capture_screen(region)?;
    let read = || -> Result<String> {
        let limit = OcrEngine::MaxImageDimension()?;
        if capture.width > limit || capture.height > limit {
            return Err(::windows::core::Error::new(::windows::Win32::Foundation::E_INVALIDARG, format!("the region is larger than {limit} pixels")));
        }
        let engine = Language::CreateLanguage(&HSTRING::from(language))
            .and_then(|l| OcrEngine::TryCreateFromLanguage(&l))
            .or_else(|_| OcrEngine::TryCreateFromUserProfileLanguages())?;
        let writer = DataWriter::new()?;
        writer.WriteBytes(&capture.pixels)?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &writer.DetachBuffer()?, BitmapPixelFormat::Bgra8, capture.width as i32, capture.height as i32,
        )?;
        let lines = engine.RecognizeAsync(&bitmap)?.join()?.Lines()?;
        let lines: Result<Vec<String>> = lines.into_iter().map(|line| Ok(line.Text()?.to_string())).collect();
        Ok(lines?.join("\n"))
    };
    with_com(|| read().map_err(|e| format!("Text recognition failed: {e}")))
}
