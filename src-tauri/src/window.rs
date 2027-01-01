//! The main window and its tray icon. While the window is hidden in the tray, the
//! triggers keep working.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Manager, WebviewWindowBuilder, Window, WindowEvent};

/// Which buttons of the window hide it in the tray. The page sends the user's settings.
pub struct TrayBehaviour {
    pub on_close: AtomicBool,
    pub on_minimize: AtomicBool,
}

impl Default for TrayBehaviour {
    fn default() -> Self {
        Self { on_close: AtomicBool::new(true), on_minimize: AtomicBool::new(false) }
    }
}

/// The window as described in `tauri.conf.json`
pub fn create(app: &App) -> tauri::Result<()> {
    let config = app.config().app.windows[0].clone();
    WebviewWindowBuilder::from_config(app.handle(), &config)?.build()?;
    Ok(())
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle(app: &AppHandle) {
    match app.get_webview_window("main") {
        Some(window) if window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false) => { let _ = window.hide(); }
        _ => show(app),
    }
}

pub fn on_event(window: &Window, event: &WindowEvent, tray: &TrayBehaviour, quit: fn(&AppHandle)) {
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            if tray.on_close.load(Ordering::SeqCst) {
                let _ = window.hide();
            } else {
                quit(window.app_handle());
            }
        }
        WindowEvent::Resized(_) if tray.on_minimize.load(Ordering::SeqCst) && window.is_minimized().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => {}
    }
}

pub fn create_tray(app: &AppHandle, quit: fn(&AppHandle)) -> tauri::Result<()> {
    let menu = Menu::with_items(app, &[
        &MenuItem::with_id(app, "toggle", "Show / Hide KeyFlow", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &MenuItem::with_id(app, "quit", "Quit KeyFlow", true, None::<&str>)?,
    ])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("KeyFlow - Windows Automation")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle" => toggle(app),
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } = event {
                toggle(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}
