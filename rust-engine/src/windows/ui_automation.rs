//! Finds buttons, menus and addresses in the windows of other programs.

use crate::executor::actions::window_mgmt::window_or_front;
use ::windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
use ::windows::Win32::Foundation::{HWND, POINT};
use ::windows::Win32::UI::Accessibility::*;
use std::time::{Duration, Instant};

/// How long a menu may take to open
const MENU_WAIT: Duration = Duration::from_secs(2);

/// Call `body` with COM ready on this thread. All COM objects must stay inside.
pub(super) fn with_com<T>(body: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
    let ready = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) }.is_ok();
    let result = body();
    if ready {
        unsafe { CoUninitialize() };
    }
    result
}

struct Finder(IUIAutomation);

impl Finder {
    fn new() -> Result<Self, String> {
        unsafe { CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER) }
            .map(Finder)
            .map_err(|e| format!("UI Automation is not available: {e}"))
    }

    fn window(&self, title: &str) -> Result<IUIAutomationElement, String> {
        let hwnd = window_or_front(title)?;
        unsafe { self.0.ElementFromHandle(HWND(hwnd as _)) }.map_err(|e| format!("The window cannot be read: {e}"))
    }

    /// Everything below `root` with this name, upper and lower case are the same
    fn named(&self, root: &IUIAutomationElement, name: &str) -> Vec<IUIAutomationElement> {
        self.all(root, unsafe { self.0.CreatePropertyConditionEx(UIA_NamePropertyId, &name.into(), PropertyConditionFlags_IgnoreCase) })
    }

    fn of_type(&self, root: &IUIAutomationElement, kind: UIA_CONTROLTYPE_ID) -> Vec<IUIAutomationElement> {
        self.all(root, unsafe { self.0.CreatePropertyCondition(UIA_ControlTypePropertyId, &kind.0.into()) })
    }

    fn all(&self, root: &IUIAutomationElement, condition: ::windows::core::Result<IUIAutomationCondition>) -> Vec<IUIAutomationElement> {
        let find = || unsafe {
            let found = root.FindAll(TreeScope_Subtree, &condition?)?;
            (0..found.Length()?).map(|i| found.GetElement(i)).collect::<::windows::core::Result<Vec<_>>>()
        };
        find().unwrap_or_default()
    }

    /// Other windows of the same program: open menus are windows of their own
    fn popups(&self, window: &IUIAutomationElement) -> Vec<IUIAutomationElement> {
        let find = || unsafe {
            let same = self.0.CreatePropertyCondition(UIA_ProcessIdPropertyId, &window.CurrentProcessId()?.into())?;
            let found = self.0.GetRootElement()?.FindAll(TreeScope_Children, &same)?;
            (0..found.Length()?).map(|i| found.GetElement(i)).collect::<::windows::core::Result<Vec<_>>>()
        };
        find().unwrap_or_default()
    }
}

fn kind(element: &IUIAutomationElement) -> i32 {
    unsafe { element.CurrentControlType() }.map_or(0, |k| k.0)
}

/// Do what a click on the element does
fn activate(element: &IUIAutomationElement) -> Result<(), String> {
    unsafe {
        if let Ok(pattern) = element.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId) {
            return pattern.Invoke().map_err(|e| e.to_string());
        }
        if let Ok(pattern) = element.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId) {
            return pattern.Toggle().map_err(|e| e.to_string());
        }
        if let Ok(pattern) = element.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId) {
            return pattern.Select().map_err(|e| e.to_string());
        }
        // No pattern, but it is on the screen
        let mut point = POINT::default();
        match element.GetClickablePoint(&mut point) {
            Ok(found) if found.as_bool() => crate::input::mouse::click_at(point.x, point.y, "left"),
            _ => Err("it cannot be clicked".to_string()),
        }
    }
}

/// Click a button, checkbox or the like by its name. Without a window title
/// the window in front is meant.
pub fn click_ui_element(element_name: &str, element_type: &str, app_name: &str) -> Result<(), String> {
    if element_name.is_empty() {
        return Err("Element name is required".into());
    }
    let wanted = match element_type {
        "checkbox" => UIA_CheckBoxControlTypeId,
        "radio" => UIA_RadioButtonControlTypeId,
        "link" => UIA_HyperlinkControlTypeId,
        "tab" => UIA_TabItemControlTypeId,
        _ => UIA_ButtonControlTypeId,
    }.0;
    with_com(|| {
        let finder = Finder::new()?;
        let found = finder.named(&finder.window(app_name)?, element_name);
        // Programs do not always say what an element is, the name decides
        let element = found.iter().find(|e| kind(e) == wanted).or(found.first())
            .ok_or_else(|| format!("Element '{element_name}' not found"))?;
        activate(element).map_err(|e| format!("Element '{element_name}': {e}"))
    })
}

/// Select a menu item by path, like "File > Save As"
pub fn select_menu_item(menu_path: &str, app_name: &str) -> Result<(), String> {
    let parts: Vec<&str> = menu_path.split('>').map(str::trim).filter(|p| !p.is_empty()).collect();
    if parts.is_empty() {
        return Err("Menu path is required".into());
    }
    with_com(|| {
        let finder = Finder::new()?;
        let window = finder.window(app_name)?;
        for (i, name) in parts.iter().enumerate() {
            let end = Instant::now() + MENU_WAIT;
            let item = loop {
                // What has just opened is either inside of the window or next to it
                let mut found = finder.named(&window, name);
                if i > 0 {
                    found.extend(finder.popups(&window).iter().flat_map(|p| finder.named(p, name)));
                }
                if let Some(item) = found.into_iter().find(|e| kind(e) == UIA_MenuItemControlTypeId.0) {
                    break item;
                }
                if Instant::now() > end {
                    return Err(format!("Menu item '{name}' not found"));
                }
                crate::cancel::sleep(Duration::from_millis(50))?;
            };
            let submenu = unsafe { item.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId) };
            match submenu {
                Ok(menu) if i + 1 < parts.len() => unsafe { menu.Expand() }.map_err(|e| e.to_string()),
                _ => activate(&item),
            }.map_err(|e| format!("Menu item '{name}': {e}"))?;
        }
        Ok(())
    })
}

/// The address of the page that the browser window shows
pub fn browser_url(hwnd: winapi::shared::windef::HWND) -> Result<String, String> {
    with_com(|| {
        let finder = Finder::new()?;
        let window = unsafe { finder.0.ElementFromHandle(HWND(hwnd as _)) }.map_err(|e| e.to_string())?;
        // Chromium and Firefox tell the address of the page as its value. They
        // only start to do so when somebody asks.
        let end = Instant::now() + MENU_WAIT;
        loop {
            let url = finder.of_type(&window, UIA_DocumentControlTypeId).iter().find_map(|page| unsafe {
                let value = page.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).ok()?;
                Some(value.CurrentValue().ok()?.to_string()).filter(|url| url.contains(':'))
            });
            if let Some(url) = url {
                return Ok(url);
            }
            if Instant::now() > end {
                return Err("The browser does not tell the address of its page".to_string());
            }
            crate::cancel::sleep(Duration::from_millis(100))?;
        }
    })
}
