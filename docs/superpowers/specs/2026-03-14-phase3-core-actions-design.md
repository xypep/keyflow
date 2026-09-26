# Phase 3: Core Actions (Clipboard + Input Simulation)

## Summary

Implement the foundational action types for KeyFlow: clipboard manipulation and input simulation. These are the most-used actions that all other phases build upon. UI follows Keyboard Maestro's inline accordion pattern — clicking an action expands its config form in-place.

## Architecture

### Rust Engine — New Modules

**Executor runtime** (`executor/mod.rs`):
- Receives `execute_macro` RPC call with a macro JSON payload
- Walks the action tree sequentially, dispatching each action to its handler
- Reports progress via IPC events: `{ event: "action_started" }`, `{ event: "action_completed" }`, `{ event: "execution_error" }`
- Returns final result (success/error) when done

**Clipboard actions** (`executor/actions/clipboard.rs`):
- `copy` / `cut` / `paste` — simulate Ctrl+C / Ctrl+X / Ctrl+V via SendInput
- `set_clipboard_text` — Win32 `OpenClipboard` + `SetClipboardData` with CF_UNICODETEXT
- `filter_clipboard` — read clipboard, transform (uppercase, lowercase, trim, sort lines, URL encode/decode), write back
- `named_clipboard_save` / `named_clipboard_restore` — in-memory HashMap of named clipboard slots

**Input simulation** (`input/keyboard.rs`, `input/mouse.rs`):
- `keyboard.rs`: `send_keystroke(vk, modifiers)`, `type_text(string)` using `SendInput` with `INPUT_KEYBOARD`
- `mouse.rs`: `move_to(x, y)`, `click(button, x, y)`, `scroll(amount)` using `SendInput` with `INPUT_MOUSE`

**Interface actions** (`executor/actions/interface.rs`):
- `type_keystroke` — single key combo (e.g., Ctrl+Shift+A)
- `type_text` — type a string character by character
- `insert_text_by_pasting` — set clipboard + Ctrl+V (faster for long text)
- `move_click_mouse` — move + click at coordinates
- `scroll_wheel` — scroll up/down
- `pause` — sleep for N milliseconds

### React UI — New Components

**Action type definitions** (`src/models/action.ts`):
- Union type for all action kinds with typed params
- Action category enum (Clipboard, Interface, ControlFlow, etc.)
- Action metadata: display name, icon color, category, default params

**Clipboard config UI** (`src/components/actions/ClipboardActions.tsx`):
- Each clipboard action gets an inline config form (KM accordion style)
- `SetClipboardText`: textarea for the text content
- `FilterClipboard`: dropdown for filter type
- `NamedClipboard`: text input for clipboard name + save/restore toggle

**Interface config UI** (`src/components/actions/InterfaceActions.tsx`):
- `TypeKeystroke`: hotkey recorder (click + press keys to capture combo)
- `TypeText`: textarea for text to type
- `InsertTextByPasting`: textarea + note about paste method
- `MoveClickMouse`: x/y coordinate inputs + button dropdown
- `ScrollWheel`: direction + amount inputs
- `Pause`: duration input with unit selector (ms/s)

### Store Updates (`macroStore.ts`)

Add action CRUD to existing store:
- `addAction(macroId, action, index?)` — insert action at position
- `removeAction(macroId, actionId)` — delete action
- `updateAction(macroId, actionId, params)` — update action params
- `reorderActions(macroId, actionIds)` — reorder action list

### Editor Updates

- Workflow area renders action list (vertical, KM-style)
- Each action: colored left border by category, icon, name, summary text
- Click to expand inline config (accordion — only one open at a time)
- "Run" button sends macro to Rust engine via `execute_macro` RPC
- Action status indicators during execution (pending/running/done/error)

## Data Flow

```
User clicks "Run" → macroStore.selectedMacro()
  → window.keyflow.engine.call('execute_macro', { macro })
    → Rust executor walks actions[]
      → Each action dispatches to handler (clipboard.rs, interface.rs)
        → Handler calls Win32 APIs (SendInput, Clipboard, Sleep)
          → Progress events sent back via stdout
            → UI updates action status indicators
```

## Verification

Create a macro with: Set Clipboard Text → Type Text → Pause → Paste. Run it with a text editor focused. Verify text appears correctly.
