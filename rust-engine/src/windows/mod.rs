pub mod screen_capture;
pub mod image_match;
#[cfg(windows)]
pub mod ocr;
#[cfg(windows)]
pub mod ui_automation;

#[cfg(not(windows))]
pub mod ocr {
    pub fn ocr_screen_region(_region: Option<super::screen_capture::ScreenRegion>, _language: &str) -> Result<String, String> {
        Err("Text recognition is only supported on Windows".into())
    }
}

#[cfg(not(windows))]
pub mod ui_automation {
    pub fn click_ui_element(_name: &str, _kind: &str, _app: &str) -> Result<(), String> {
        Err("UI Automation is only supported on Windows".into())
    }
    pub fn select_menu_item(_path: &str, _app: &str) -> Result<(), String> {
        Err("UI Automation is only supported on Windows".into())
    }
}
