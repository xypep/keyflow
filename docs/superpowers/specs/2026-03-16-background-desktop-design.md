# Background Desktop Feature — Design Spec

## Problem
KeyFlow's automation engine uses Windows `SendInput()` API, which sends inputs to the active foreground window. This means automations take over the user's mouse and keyboard, preventing them from doing anything else on their PC while macros run.

## Solution
Use **Windows Virtual Desktops** to create a second desktop where automations run independently. The user stays on their main desktop with full control of their mouse/keyboard. All installed apps and files are shared (same machine, same user session).

## User Experience

### Setup: Zero
- No VM software to install
- No Windows images to download
- No apps to reinstall
- Works on any Windows 10 (1803+) or Windows 11 machine

### Per-Macro Targeting
Each macro has a "Run on" setting:
- **Local** (default) — runs normally, uses your mouse/keyboard
- **Background Desktop** — runs on a hidden virtual desktop, your input stays free

### Live Preview
A panel in KeyFlow shows a live thumbnail (~2fps) of what's happening on the background desktop. Users can:
- Watch automations run in real-time
- Click to switch their view to the background desktop
- Pause/resume the preview to save resources

### Action Nodes
7 new action nodes in a "Background Desktop" category:
1. **Launch App** — start an app on the background desktop
2. **Focus Window** — find a window by title on the background desktop
3. **Screenshot** — capture a specific window on the background desktop
4. **Switch To** — switch your view to the background desktop
5. **Switch Back** — return to your main desktop
6. **Status** — get info about what's running on the background desktop
7. **Destroy Desktop** — tear down the background desktop and close its windows

## Technical Architecture

### Input Routing (Detailed)

When a macro targets the background desktop, all input actions are routed through a PostMessage-based input layer instead of `SendInput`. This is a separate implementation from the existing `input/keyboard.rs` and `input/mouse.rs` modules.

**Routing mechanism:**
The executor creates an `InputContext` at the start of macro execution based on `MacroDefinition.execution_target`:
- `InputContext::Local` — wraps the existing `input/keyboard.rs` and `input/mouse.rs` (SendInput-based)
- `InputContext::BackgroundDesktop { target_hwnd }` — wraps `virtual_desktop/background_input.rs` (PostMessage-based)

The `InputContext` is passed as a parameter to all existing action handlers that perform input (`type_keystroke`, `type_text`, `move_click_mouse`, `press_button`, `scroll_wheel`, `insert_text_by_pasting`). Each handler calls `ctx.send_key()`, `ctx.send_click()`, etc. instead of directly calling the `input::` module functions. This is a trait-based abstraction:

```rust
trait InputProvider {
    fn send_key(&self, vk: u16, modifiers: Modifiers) -> Result<()>;
    fn send_text(&self, text: &str) -> Result<()>;
    fn send_click(&self, x: i32, y: i32, button: MouseButton) -> Result<()>;
    fn send_mouse_move(&self, x: i32, y: i32) -> Result<()>;
    fn send_scroll(&self, delta: i32) -> Result<()>;
    fn paste_text(&self, text: &str) -> Result<()>;
}
```

`LocalInput` implements this trait by calling the existing `SendInput`-based functions. `BackgroundInput` implements it using `PostMessage` with child-HWND resolution. The executor selects the implementation at macro start and threads it through action dispatch.

**Keyboard input via PostMessage:**
- Target the foreground window of the background desktop (tracked by the manager)
- Send `WM_KEYDOWN` with virtual key code and scan code in lParam
- Send `WM_KEYUP` with the same
- For text: send `WM_CHAR` for each character
- Limitation: apps using `GetAsyncKeyState` or Raw Input API will not respond. These require the fallback mechanism.

**Mouse input via PostMessage:**
- Resolve the target child window at the click coordinates using `ChildWindowFromPointEx` on the top-level window
- Convert screen coordinates to client-relative coordinates for the target child HWND
- Post `WM_LBUTTONDOWN`/`WM_LBUTTONUP` (or right/middle variants) to the resolved child HWND with `MAKELPARAM(client_x, client_y)`
- For mouse move: `WM_MOUSEMOVE` to the child HWND
- For scroll: `WM_MOUSEWHEEL` — note this uses **screen coordinates** in lParam (not client), and is normally delivered to the focused window. Post to the top-level HWND with screen coordinates.

**Fallback mechanism (desktop-switch):**
For apps that don't respond to PostMessage (DirectX, games, Raw Input users, apps checking `GetAsyncKeyState`):
1. Determine fallback is needed (configurable per-action, or auto-detected when PostMessage has no effect after timeout)
2. Save current foreground window on the user's desktop
3. Call `SwitchDesktop` to the background desktop
4. Wait 30ms for the desktop to activate and the target window to gain focus
5. Fire `SendInput` as normal
6. Wait 20ms for input to register
7. Call `SwitchDesktop` back to the user's primary desktop
8. Restore focus to the user's previously active window
- Total time: ~50-100ms. May cause brief screen flicker.
- During fallback, the user's keyboard input is buffered by Windows and replayed after switch-back.

**UIPI (User Interface Privilege Isolation):**
- `PostMessage`/`SendMessage` are blocked when targeting a higher-privilege window (e.g., admin app)
- Detection: `PostMessage` returns `FALSE` on failure. Call `GetLastError()` — if it yields `ERROR_ACCESS_DENIED` (0x5), this is a UIPI block. Log a warning and use the fallback mechanism. Other failure codes (invalid HWND, queue full) should be handled separately.
- The fallback also fails for elevated windows unless KeyFlow itself is running elevated
- Document this limitation clearly in the UI: "Some admin apps may require running KeyFlow as Administrator"

### Virtual Desktop Management

Uses Windows COM API:
- `IVirtualDesktopManager` (documented, CLSID `{AA509086-5CA9-4C25-8F95-589D3C07B48A}`) — check which desktop a window is on, move windows between desktops
- `IVirtualDesktopManagerInternal` (undocumented) — create/destroy/switch desktops

**GUID Versioning Strategy:**
The COM interface GUIDs for `IVirtualDesktopManagerInternal` differ across Windows versions:
- Maintain a lookup table mapping Windows build numbers to known GUIDs (Win10 1803, 1903, 2004, 21H1, 21H2; Win11 21H2, 22H2, 23H2, 24H2)
- At startup: detect Windows build via `RtlGetVersion`, select matching GUIDs
- If build is unknown: attempt the latest known GUIDs, then fall back to previous versions
- If no GUIDs work: disable the Background Desktop feature with a clear error: "Background Desktop is not supported on this Windows version. Please update KeyFlow."
- Log the detected build and GUID set for debugging

### Desktop Lifecycle

**Creation:**
1. Check if a background desktop already exists (persisted desktop ID in engine state)
2. `IVirtualDesktopManagerInternal::CreateDesktop()` → returns `IVirtualDesktop`
3. Store the desktop ID in engine state
4. Emit `vdesktop_status_changed` event to frontend

**Launching apps on the background desktop:**
1. `CreateProcess` to start the application
2. Wait for the window to appear (poll `EnumWindows` every 250ms for up to 10 seconds)
3. `IVirtualDesktopManager::MoveWindowToDesktop(hwnd, desktop_id)`
4. Verify the window is on the correct desktop
5. If the app is single-instance and already running on the primary desktop, try `MoveWindowToDesktop` to move the existing window

**Crash recovery / orphan cleanup:**
- On KeyFlow startup: check if `%LOCALAPPDATA%/KeyFlow/vdesktop_state.json` exists
- If it does, read the stored desktop GUID and check if that desktop still exists via `GetDesktops()`
- If the desktop exists and no macro is running: prompt user "A background desktop from a previous session was found. Clean up?" and destroy it
- Desktop count alone is NOT sufficient for detection (user may have manually created virtual desktops)
- Store the background desktop's GUID in a file (`%LOCALAPPDATA%/KeyFlow/vdesktop_state.json`) so we can identify our desktop after a crash
- On graceful shutdown: destroy the background desktop and all windows on it

**Destruction:**
1. Enumerate all windows on the background desktop
2. Send `WM_CLOSE` to each window, wait up to 5 seconds
3. Force-kill any remaining processes
4. `IVirtualDesktopManagerInternal::RemoveDesktop(desktop, fallback_desktop)` — moves any remaining windows to the user's desktop before destroying

### Concurrency Model

- **Local + Background can run simultaneously.** A local macro uses `SendInput` on the user's desktop. A background macro uses `PostMessage` on the background desktop. No conflict.
- **Multiple background macros:** Allowed, but they share the same background desktop. If two macros target different windows, they run fine. If they target the same window, actions are serialized through a per-window mutex.
- **User switches to background desktop manually (Win+Tab):** The engine continues using PostMessage, which still works. If a fallback-SendInput is triggered, it's now on the visible desktop, which is fine since the user chose to view it.
- **Single-instance apps:** If the target app is already on the primary desktop, move it to the background desktop before executing. Emit a `vdesktop_window_moved` event so the user knows.

### Live Preview Streaming

**Per-window capture using `PrintWindow`:**
- `PrintWindow(hwnd, hdc, PW_RENDERFULLCONTENT)` captures a single window's content, even when on a background desktop
- This captures the active/focused window on the background desktop (tracked by the manager)
- Does NOT capture the full desktop composite — just the target window
- The preview panel shows the window with a label: "DaVinci Resolve — Background Desktop"

**Streaming:**
- Spawns a dedicated thread that captures frames at the configured interval
- Compresses to JPEG using the `image` crate (already available) or a lightweight JPEG encoder
- Sends base64-encoded frame via `vdesktop_frame` RPC event
- Frontend renders in an `<img>` tag, replacing `src` on each frame
- Thread stops when preview is paused or desktop is destroyed

## Component Breakdown

### Rust Engine (new module: `virtual_desktop/`)
| File | Responsibility |
|------|---------------|
| `mod.rs` | Module root, re-exports |
| `manager.rs` | Desktop lifecycle: create, destroy, switch, move windows, GUID versioning |
| `background_input.rs` | PostMessage-based keyboard/mouse with child HWND resolution |
| `screenshot.rs` | PrintWindow capture, JPEG compression, frame streaming thread |
| `guid_table.rs` | Build-number-to-GUID lookup for IVirtualDesktopManagerInternal |

### Rust Engine (modified)
| File | Change |
|------|--------|
| `executor/mod.rs` | Add `execution_target` field to `MacroDefinition` struct. Route input actions through background_input when target is background_desktop |
| `executor/actions/virtual_desktop.rs` | Handler for 7 new action types (new file) |
| `main.rs` | Register vdesktop.* RPC methods |
| `ipc.rs` | Define new RPC method signatures |

### Electron (modified)
| File | Change |
|------|--------|
| `ipc-bridge.ts` | Forward vdesktop events to renderer |
| `preload.ts` | Expose `window.keyflow.vdesktop` API |

### Frontend (new files)
| File | Responsibility |
|------|---------------|
| `VirtualDesktopActions.tsx` | Config UI for 7 action types |
| `BackgroundDesktopPreview.tsx` | Live preview panel with controls |

### Frontend (modified)
| File | Change |
|------|--------|
| `macroStore.ts` | Add `executionTarget` to Macro interface |
| `Editor.tsx` | Add "Run on" dropdown |
| `action.ts` | Add `virtual_desktop` category + 7 action types with defaultParams |
| `ActionPicker.tsx` | Add category to picker |
| `ActionBlock.tsx` | Add summaries + config router |
| `settingsStore.ts` | Add background desktop settings |
| `Settings.tsx` | Add settings section |

## Action Node Parameters

### vdesktop_launch_app
```json
{
  "app_path": "",
  "args": "",
  "working_dir": "",
  "wait_for_window": true,
  "window_timeout_ms": 10000
}
```

### vdesktop_focus_window
```json
{
  "match_mode": "title_contains",
  "match_value": "",
  "match_options": ["title_contains", "title_exact", "class_name", "process_name"]
}
```

### vdesktop_screenshot
```json
{
  "target": "focused_window",
  "target_options": ["focused_window", "by_title"],
  "window_title": "",
  "save_path": "",
  "save_to_variable": "",
  "quality": 80
}
```

### vdesktop_switch_to
```json
{}
```

### vdesktop_switch_back
```json
{}
```

### vdesktop_status
```json
{
  "save_to_variable": "vdesktop_status"
}
```

### vdesktop_destroy
```json
{
  "force_close_apps": false,
  "timeout_ms": 5000
}
```

## RPC Methods

| Method | Params | Returns |
|--------|--------|---------|
| `vdesktop.create` | `{}` | `{ desktop_id: string }` |
| `vdesktop.destroy` | `{ force: bool }` | `{ success: bool }` |
| `vdesktop.status` | `{}` | `{ exists: bool, windows: [{hwnd, title, process}] }` |
| `vdesktop.start_preview` | `{ interval_ms: u32, quality: u8 }` | `{ streaming: bool }` |
| `vdesktop.stop_preview` | `{}` | `{ stopped: bool }` |
| `vdesktop.switch_to` | `{}` | `{ switched: bool }` |
| `vdesktop.switch_back` | `{}` | `{ switched: bool }` |
| `vdesktop.launch_app` | `{ path, args, working_dir }` | `{ pid: u32, hwnd: u64 }` |
| `vdesktop.focus_window` | `{ match_mode: string, match_value: string }` | `{ hwnd: u64, title: string }` |
| `vdesktop.screenshot` | `{ target: string, window_title: string, quality: u8 }` | `{ jpeg_base64: string, width: u32, height: u32 }` |
| `vdesktop.move_window` | `{ hwnd: u64, to: "background" \| "primary" }` | `{ moved: bool }` |

## RPC Events

| Event | Data | When |
|-------|------|------|
| `vdesktop_frame` | `{ jpeg_base64: string, width: u32, height: u32 }` | Every preview interval |
| `vdesktop_status_changed` | `{ exists: bool, window_count: u32 }` | Desktop created/destroyed |
| `vdesktop_window_moved` | `{ hwnd: u64, title: string, direction: string }` | Window moved between desktops |

## Constraints & Limitations
- Requires Windows 10 version 1803+ or Windows 11
- `PostMessage` input doesn't work with apps using Raw Input, `GetAsyncKeyState`, or DirectX exclusive mode (fallback handles this)
- `PostMessage` is blocked for elevated/admin windows unless KeyFlow runs as admin (UIPI)
- `IVirtualDesktopManagerInternal` is undocumented — GUIDs vary by Windows build (mitigated by GUID lookup table + runtime detection)
- Live preview shows a single window, not the full desktop composite
- Only one background desktop is created
- Screen may flicker briefly (~50ms) when fallback mechanism activates

## Settings
| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `autoCreateDesktop` | boolean | false | Create background desktop when KeyFlow launches |
| `previewRefreshRate` | number | 500 | Preview frame interval in ms (250–2000) |
| `previewQuality` | number | 60 | JPEG quality (30–95) |

## Error Handling
- **Unsupported Windows version:** Disable feature, show banner in Settings: "Background Desktop requires Windows 10 1803+"
- **GUID detection failure:** Disable feature, show: "Background Desktop is not available on this Windows build. Please update KeyFlow."
- **PostMessage UIPI block:** Log warning, attempt fallback. If fallback also fails, emit `action_error` with message: "Cannot send input to admin application. Run KeyFlow as Administrator."
- **Crash recovery:** On startup, check `%LOCALAPPDATA%/KeyFlow/vdesktop_state.json`. If stale state found, clean up orphaned desktop.
