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
│   ├── pages/           Eine Datei je Ansicht: Dashboard, Macros, Editor, Agent, Insights, Testfenster, Recorder, Templates, Import, Settings, Startanimation
│   ├── components/
│   │   ├── ui/          Grundbausteine des Designs: Buttons, Felder, Menüs, Dialoge, Icons
│   │   ├── shell/       Titelleiste, Seitenleiste, Befehlspalette
│   │   ├── editor/      Action-Liste, Graph, Action-Auswahl, Panels für Trigger, Variablen und Verlauf
│   │   ├── actions/     Config-UIs je Action-Kategorie
│   │   └── common/      Prompt-Dialog, Speicherhinweis, Pfad-Eingabe
│   ├── styles/          `base.css` (Design-Tokens und Bausteine aus `design/`), `screens/` je Ansicht, `app.css` (Ergänzungen)
│   ├── models/          Actions (171 Typen, `action.ts`), Trigger, Seiten, Zustand der Makros
│   ├── store/           Zustand-Stores
│   └── services/        Engine-Anbindung, Import (KM, Power Automate, KF v1), Export, Templates, Snapshots, Analytics
├── SETUP.txt            Frischen PC zum Bauen einrichten
├── design/              Design-Vorgabe als klickbares Mockup (nur Referenz)
├── rust-engine/src/
│   ├── executor/        Makro-Ausführung (+ Debug- & Test-Executor), Action-Handler
│   ├── input/           Keyboard/Mouse via SendInput
│   ├── triggers/        Hotkey, Timer, File-/Window-/Clipboard-Watch, App-Focus, Typed-String, Telegram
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
| Actions (Engine) | Clipboard, Interface/Input, Control-Flow, Variablen, Text, File-Ops, Window-Mgmt, System, Media, Notifications, Execute (Shell/Script), Web (HTTP), Ask AI (Claude, ChatGPT, Ollama), Approval, Telegram, OCR, Image-Match |
| Triggers | Hotkey, Timer, File-Watch, Window-Watch, Clipboard-Watch, App-Focus, Typed-String, Telegram (nur eingetragene Chat-IDs) |
| Tools | Debugger (Step/Continue), Testfenster, Recorder, Dashboard, Insights (Nutzung, Protokoll, Profiler), Snapshots/Diff |
| Import/Export | `.keyflow` (auch per Doppelklick, mit Rechte-Übersicht), Keyboard Maestro (Import + Export), Power Automate, KeyFlow v1 |
| Installer | `npx tauri build`, NSIS, Ergänzungen in `src-tauri/installer.nsh` |
| NN-Agent | Graph-Editor, Property-Panel, Agent-Toolbar, Rust-NN-Engine, Templates (u. a. Cookie Clicker), RPCs `start/pause/resume/reset_agent`, `save/load_weights` |

### 🟡 Nur Stub / unvollständig

43 Actions fehlen und melden das beim Ausführen als Fehler (`UNAVAILABLE` in `rust-engine/src/executor/mod.rs`), 5 weitere arbeiten nur zum Teil. Die vollständige Liste steht in der Tabelle von Etappe 4 in [`RUN_REPORT.md`](RUN_REPORT.md), ein Test hält sie aktuell.

| Gruppe | Grund |
|---|---|
| 13 Browser-Actions (B10) | braucht CDP |
| 11 Bild-Actions (B11) | braucht `image`-Crate |
| `execute_macro`, `execute_subroutine`, `return_from_subroutine` | keine Macro-Registry, `trigger_macro_by_name` funktioniert |
| Semaphore, `set_action_delay`, `debugger_breakpoint`, `log` | – |
| Zwischenablage auf Bild, Datei, Verlauf oder Stil setzen | – |
| Dateiauswahl, HTML-Abfrage, Bildschirmbereich, Fortschritt, Markierung | fehlen in der Oberfläche |
| Audio-Device setzen, „Hide other apps“, `type_modifiers`, `simulate_hardware_key`, `set_file_attribute` | – |

### ❌ Fehlt komplett

| Feature | Quelle | Status |
|---|---|---|
| **Background Desktop** (Virtual Desktops, `InputContext`, 7 `vdesktop_*`-Actions, Live-Preview) | `docs/superpowers/specs/2026-03-16-background-desktop-design.md` | Nur Feld `execution_target` in `executor/mod.rs:51`; Modul `virtual_desktop/`, Actions, UI fehlen |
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
