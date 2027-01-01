# KeyFlow – Projekt-Index

> Bestandsaufnahme vom 2026-12-18. Ziel: Überblick, was vorhanden ist und was fehlt.
> Weiterführende Planung: [`ROADMAP.md`](ROADMAP.md), NN-Agent: [`NN_AGENT_PLAN.md`](NN_AGENT_PLAN.md), Code-Review: [`REVIEW.md`](REVIEW.md)

## 1. Was ist KeyFlow?

Windows-Automation-Tool im Stil von Keyboard Maestro / Power Automate:

- **App:** Tauri 2 (`src-tauri/`), nutzt das WebView2 von Windows
- **Frontend:** React 19 + Vite 6 + Zustand + XYFlow (Node-Graph)
- **Engine:** Rust-Bibliothek `keyflow-engine` (Win32 via `winapi`), direkt in die App eingebunden
- **Extra:** Visueller Neural-Network-/RL-Agent-Editor (CPU, `ndarray`)
- **Umfang:** ~31.000 Zeilen Code (≈ 19k TS/TSX, ≈ 12k Rust)

## 2. Git-Historie

| Commit | Datum | Inhalt |
|---|---|---|
| `bf03d81` | 2026-09-26 | Initial commit – gesamter Code in einem Schritt |
| `cb1c7ef` | 2026-09-26 | Löscht nur `.claude/`, `.superpowers/brainstorm/` (Logo-Entwürfe), `.vscode/launch.json` |

⚠️ Die eigentliche Entwicklungshistorie (Feb–Apr) ist **nicht** im Repo – alles kam als ein Commit.

## 3. Verzeichnisstruktur

```
keyflow/
├── src-tauri/           App: Fenster, Tray, Commands, Ereignis-Warteschlange, Speicherung, Übernahme der Electron-Daten
├── src/                 React-Renderer
│   ├── components/
│   │   ├── actions/     Config-UIs je Action-Kategorie (18 Dateien)
│   │   ├── layout/      Sidebar, Groups/Macro-Spalten, Editor, TriggerConfig, VariablesPanel
│   │   ├── workflow/    SequentialView, NodeGraphView, NN-Nodes, NodePalette, AgentToolbar
│   │   ├── testwindow/  Test-Modus (Action-Feed, Vergleichsansicht)
│   │   ├── debugger/    DebugToolbar, VariableInspector
│   │   ├── recorder/    Makro-Recorder UI
│   │   ├── dashboard/   Ausführungs-Log, Usage-Charts, Profiler
│   │   ├── history/     Snapshots + Diff
│   │   ├── templates/   Template-Browser
│   │   ├── settings/    Settings
│   │   └── common/      Dialoge (Import/Export/Prompt), ActionPicker, Logo …
│   ├── models/action.ts Zentrale Action-Definitionen (170 Typen)
│   ├── store/           Zustand-Stores (macro, agent, debug, test, settings, analytics, clipboard)
│   └── services/        Import (KM, Power Automate, KF v1), Export, Templates, Snapshots, Analytics
├── rust-engine/src/
│   ├── executor/        Makro-Ausführung (+ Debug- & Test-Executor), Action-Handler
│   ├── input/           Keyboard/Mouse via SendInput
│   ├── triggers/        Hotkey, Timer, File-/Window-/Clipboard-Watch, App-Focus, Typed-String
│   ├── recorder/        Low-Level-Hooks → Actions
│   ├── windows/         Screen-Capture, OCR, Image-Match, UI-Automation
│   └── nn_engine/       Tensor, Layers (Dense/Conv2D/Dropout/…), Optimizer, Training, Replay-Buffer, Policy, Reward
├── docs/superpowers/specs/   Design-Specs (Phase 3, Background Desktop)
├── NEURAL_NETWORK_AGENT_SPEC.md   NN-Agent-Spec (1241 Zeilen)
└── nn-agent-mockup.html           UI-Mockup für den NN-Editor
```

## 4. Feature-Status

### ✅ Vorhanden (Code existiert)

| Bereich | Details |
|---|---|
| Makro-Verwaltung | Gruppen, Makros, Editor, Persistenz als JSON in `%APPDATA%\KeyFlow` |
| Actions (Engine) | Clipboard, Interface/Input, Control-Flow, Variablen, Text, File-Ops, Window-Mgmt, System, Media, Notifications, Execute (Shell/Script), Web (HTTP), Telegram, OCR, Image-Match |
| Triggers (⚠️ nur Hotkey feuert, siehe [`REVIEW.md`](REVIEW.md) B1) | Hotkey, Timer, File-Watch, Window-Watch, Clipboard-Watch, App-Focus, Typed-String |
| Tools | Debugger (Step/Continue), Test-Window, Recorder, Dashboard/Analytics, Snapshots/Diff |
| Import/Export | Keyboard Maestro (Import + Export), Power Automate, KeyFlow v1 |
| NN-Agent | Graph-Editor, Property-Panel, Agent-Toolbar, Rust-NN-Engine, Templates (u. a. Cookie Clicker), RPCs `start/pause/resume/reset_agent`, `save/load_weights` |

### 🟡 Nur Stub / unvollständig (Engine loggt nur „not yet implemented“)

| Action / Feature | Stelle | Grund |
|---|---|---|
| Browser-Automation (13 Actions: `set_browser_url`, `click_browser_link`, `*_browser_field`, Tabs …) | `rust-engine/src/executor/mod.rs:1102` | braucht CDP |
| Image-Manipulation (`crop/resize/rotate/flip/trim/composite/create_image`, `get_image_size`) | `rust-engine/src/executor/mod.rs:1111` | braucht `image`-Crate |
| `execute_macro` (Makro ruft Makro) | `rust-engine/src/executor/mod.rs:392` | keine Macro-Registry |
| Semaphore lock/unlock | `rust-engine/src/executor/mod.rs:798` | – |
| `set_action_delay` (wird gespeichert, nicht angewendet) | `rust-engine/src/executor/mod.rs:782` | – |
| Clipboard auf Bild setzen | `rust-engine/src/executor/mod.rs:934` | – |
| Audio-Device setzen, „Hide other apps“ | `rust-engine/src/executor/mod.rs:1001`, `:1015` | – |
| Style auf Clipboard (RTF) | `rust-engine/src/executor/mod.rs:1191` | – |

### ❌ Fehlt komplett

| Feature | Quelle | Status |
|---|---|---|
| **Background Desktop** (Virtual Desktops, `InputContext`, 7 `vdesktop_*`-Actions, Live-Preview) | `docs/superpowers/specs/2026-03-16-background-desktop-design.md` | Nur Feld `execution_target` in `executor/mod.rs:51`; Modul `virtual_desktop/`, Actions, UI fehlen |
| Action `activate_neural_network` im Executor | `src/models/action.ts` | UI kennt sie, Engine liefert `Unknown action type` |
| README / Setup-Anleitung | – | nicht vorhanden |
| Tests (Unit/Integration) | – | keine |
| CI / Build-Pipeline | – | keine |

## 5. Build-Status (geprüft im Linux-Container)

| Check | Ergebnis |
|---|---|
| `npm ci` | ✅ OK |
| `tsc --noEmit` | ✅ 0 Fehler |
| `cargo check` (Ziel `x86_64-pc-windows-gnu` aus `.cargo/config.toml`) | ⚪ nicht prüfbar – Windows-Toolchain fehlt im Container |
| `cargo check` (Linux) | ❌ 11 Fehler – Win32-Konstanten (`VK_*`, `MOD_*`) nicht per `cfg(windows)` gekapselt. Für reinen Windows-Build egal, verhindert aber Cross-Plattform-Checks/CI |

➡️ Auf Windows verifizieren: `npm run build:rust:debug` und `npm run dev`.

## 6. Specs vs. Umsetzung

| Spec | Umsetzung |
|---|---|
| Phase 3 – Core Actions (Clipboard + Input) | ✅ umgesetzt (deutlich darüber hinaus) |
| NN-Agent Spec, Phasen 1–6 | 🟡 Code für alle Bausteine vorhanden; End-to-End (z. B. Cookie-Clicker-Loop, XOR-Konvergenz) nicht verifiziert |
| Background Desktop | ❌ nicht begonnen |
| Phasen 1, 2, 4, 5 … (Core) | keine Spec-Dokumente im Repo – nur „Phase 3“ und Kommentare wie „Phase 6+“, „B10/B11“ deuten eine Roadmap an, die verloren ist |

## 7. Offene Fragen / Nächste Schritte

- [ ] Auf Windows bauen und starten – läuft es überhaupt noch?
- [ ] README mit Setup (Node, Rust, MinGW-Target) schreiben
- [ ] Entscheiden: Fokus auf Core-Automation **oder** NN-Agent weiterverfolgen?
- [ ] Stubs priorisieren (Browser via CDP vs. Image via `image`-Crate vs. `execute_macro`)
- [ ] Background-Desktop-Spec umsetzen oder verwerfen
- [ ] Persistenz: `localStorage` → Datei (JSON) im User-Verzeichnis?
- [ ] Erste Tests + CI (mind. `tsc` + `cargo check --target windows`)
