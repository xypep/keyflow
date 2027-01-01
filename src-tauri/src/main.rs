#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod event_queue;
mod legacy;
mod opened;
mod storage;
mod window;

use event_queue::EventQueue;
use keyflow_engine::{Engine, Events};
use opened::{Opened, OpenedFile};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use storage::{Loaded, Storage};
use tauri::async_runtime::spawn_blocking;
use tauri::ipc::Response;
use tauri::{AppHandle, Manager, RunEvent, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct KeyFlow {
    engine: Engine,
    events: Arc<EventQueue>,
    storage: Arc<Storage>,
    quitting: AtomicBool,
    tray: window::TrayBehaviour,
}

type Shared<'a> = State<'a, KeyFlow>;

/// Commands run on other threads, a slow one must not stop the window.
async fn background<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    spawn_blocking(work).await.map_err(|e| format!("Internal error: {e}"))
}

#[tauri::command]
async fn engine_call(state: Shared<'_>, method: String, params: Option<Value>) -> Result<Value, String> {
    let engine = state.engine.clone();
    background(move || engine.call(&method, params.as_ref())).await?
}

#[tauri::command]
async fn next_events(state: Shared<'_>, reader: u64) -> Result<Vec<(String, Value)>, String> {
    let events = Arc::clone(&state.events);
    background(move || events.next(reader, Duration::from_secs(25))).await
}

#[tauri::command]
async fn storage_load(state: Shared<'_>) -> Result<Loaded, String> {
    let storage = Arc::clone(&state.storage);
    background(move || {
        let import = data_dir().map_or(Ok(false), |dir| legacy::import(&dir, &storage));
        let mut loaded = storage.load();
        loaded.errors.extend(import.err());
        loaded
    }).await
}

#[tauri::command]
async fn storage_read(state: Shared<'_>, name: String) -> Result<Option<Value>, String> {
    let storage = Arc::clone(&state.storage);
    background(move || storage.read(&name)).await?
}

#[tauri::command]
async fn storage_write(state: Shared<'_>, name: String, data: Value) -> Result<(), String> {
    let storage = Arc::clone(&state.storage);
    background(move || storage.write(&name, &data)).await?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum DialogKind { OpenFile, OpenFolder, SaveFile }

#[derive(Deserialize)]
struct Filter { name: String, extensions: Vec<String> }

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
struct DialogOptions { title: Option<String>, filters: Vec<Filter>, default_path: Option<String> }

#[derive(Serialize)]
struct DialogAnswer { cancelled: bool, path: String }

#[tauri::command]
async fn file_dialog(window: WebviewWindow, kind: DialogKind, options: Option<DialogOptions>) -> Result<DialogAnswer, String> {
    let options = options.unwrap_or_default();
    let mut dialog = window.dialog().file().set_parent(&window);
    if let Some(title) = options.title {
        dialog = dialog.set_title(title);
    }
    for filter in &options.filters {
        let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
        dialog = dialog.add_filter(&filter.name, &extensions);
    }
    if let Some(path) = options.default_path.filter(|p| !p.is_empty()).map(PathBuf::from) {
        if path.is_dir() {
            dialog = dialog.set_directory(path);
        } else {
            if let Some(dir) = path.parent().filter(|d| d.is_dir()) {
                dialog = dialog.set_directory(dir);
            }
            if let Some(name) = path.file_name() {
                dialog = dialog.set_file_name(name.to_string_lossy());
            }
        }
    }
    let chosen = background(move || match kind {
        DialogKind::OpenFile => dialog.blocking_pick_file(),
        DialogKind::OpenFolder => dialog.blocking_pick_folder(),
        DialogKind::SaveFile => dialog.blocking_save_file(),
    }).await?;
    Ok(DialogAnswer { cancelled: chosen.is_none(), path: chosen.map(|p| p.to_string()).unwrap_or_default() })
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Only web addresses can be opened".to_string());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// A `.keyflow` file that was opened in Windows and not shown yet
#[tauri::command]
fn take_opened_file(app: AppHandle, opened: State<Opened>) -> Option<OpenedFile> {
    opened.take(app.path().download_dir().ok().as_deref())
}

#[tauri::command]
async fn read_opened_file(opened: State<'_, Opened>, id: u32) -> Result<Response, String> {
    let path = opened.path(id)?;
    background(move || opened::read(&path)).await?.map(Response::new)
}

/// After the import
#[tauri::command]
async fn trash_opened_file(app: AppHandle, opened: State<'_, Opened>, id: u32) -> Result<(), String> {
    let path = opened.path(id)?;
    if !opened::is_inside(&path, app.path().download_dir().ok().as_deref()) {
        return Err("It is not in the downloads folder".to_string());
    }
    background(move || opened::trash(&path)).await?
}

/// Returns the state Windows really has afterwards.
#[tauri::command]
fn set_auto_launch(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let launcher = app.autolaunch();
    let now = launcher.is_enabled().map_err(|e| e.to_string())?;
    if enabled != now {
        if enabled { launcher.enable() } else { launcher.disable() }.map_err(|e| e.to_string())?;
    }
    launcher.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_auto_launch(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

/// Whether the buttons of the window hide it in the tray.
#[tauri::command]
fn set_tray_behaviour(state: Shared<'_>, on_close: bool, on_minimize: bool) {
    state.tray.on_close.store(on_close, Ordering::SeqCst);
    state.tray.on_minimize.store(on_minimize, Ordering::SeqCst);
}

/// The window has saved everything.
#[tauri::command]
fn ready_to_quit(app: AppHandle, state: Shared<'_>) {
    if state.quitting.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

/// Let the window save, then end. Ends anyway if the window does not answer.
fn quit(app: &AppHandle) {
    let state = app.state::<KeyFlow>();
    if state.quitting.swap(true, Ordering::SeqCst) {
        return;
    }
    state.events.push("app:save-before-quit", json!({}));
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(3));
        app.exit(0);
    });
}

/// Electron kept its data in the same folder. `KEYFLOW_DATA_DIR` keeps tests
/// away from the user's macros.
fn data_dir() -> Option<PathBuf> {
    std::env::var_os("KEYFLOW_DATA_DIR")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("APPDATA").map(|dir| PathBuf::from(dir).join("KeyFlow")))
}

fn main() {
    tauri::Builder::default()
        // A second start can come before the rest is ready
        .manage(Opened::default())
        // Two engines would take the hotkeys from each other
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            // `keyflow.exe --quit` ends a running KeyFlow, e.g. for an update
            if args.iter().any(|a| a == "--quit") {
                return quit(app);
            }
            if app.state::<Opened>().from_args(&args, cwd.as_ref()) {
                if let Some(state) = app.try_state::<KeyFlow>() {
                    state.events.push("app:file-opened", json!({}));
                }
            }
            window::show(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            engine_call, next_events, storage_load, storage_read, storage_write,
            file_dialog, open_external, set_auto_launch, get_auto_launch, set_tray_behaviour, ready_to_quit,
            take_opened_file, read_opened_file, trash_opened_file,
        ])
        .setup(|app| {
            if std::env::args().any(|a| a == "--quit") {
                app.handle().exit(0); // Nothing was running
                return Ok(());
            }
            let args: Vec<String> = std::env::args_os().map(|a| a.to_string_lossy().into_owned()).collect();
            app.state::<Opened>().from_args(&args, &std::env::current_dir().unwrap_or_default());
            let events = Arc::new(EventQueue::default());
            let (queue, handle) = (Arc::clone(&events), app.handle().clone());
            let engine = Engine::new(Events::new(move |name, data| {
                // A trigger can start the macro while the window is in the tray
                if name == "prompt_request" {
                    window::show(&handle);
                }
                queue.push(name, data);
            }));
            let data = data_dir().ok_or("APPDATA is not set")?;
            engine.use_key_file(data.join("api-keys.json"));
            engine.start();
            let storage = Arc::new(Storage::new(data));
            app.manage(KeyFlow { engine, events, storage, quitting: AtomicBool::new(false), tray: window::TrayBehaviour::default() });
            // Not earlier, the page uses the state right away
            window::create(app)?;
            window::create_tray(app.handle(), quit)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let Some(state) = window.try_state::<KeyFlow>() {
                window::on_event(window, event, &state.tray, quit);
            }
        })
        .build(tauri::generate_context!())
        .expect("KeyFlow could not start")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Some(state) = app.try_state::<KeyFlow>() {
                    state.engine.shutdown();
                }
            }
        });
}
