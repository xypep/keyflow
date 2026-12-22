# KeyFlow – Code-Review

> Stand: 2026-12-22 · Umsetzung geplant in [`GOAL.md`](GOAL.md), Etappen 2–4 · Feature-Ideen in [`TODO.md`](TODO.md), Abschnitt 6
> Befunde zum NN-Agent stehen in [`NN_AGENT_PLAN.md`](NN_AGENT_PLAN.md)

## Wie geprüft wurde

- `tsc --noEmit`: 0 Fehler, `vite build`: OK
- Rust-Engine: **nicht** für Windows gebaut (Toolchain im Container nicht verfügbar). Befunde stammen aus dem Lesen des Codes
- Einzeln getestet: Timer-Listener (B1) und Ausbruch aus der JS-Sandbox (S2)

## Was gut ist

- UI und Engine sind sauber getrennt, das erleichtert den Tauri-Umbau
- 169 Actions, Debugger, Recorder, Testmodus, Import aus Keyboard Maestro und Power Automate
- Verschachtelte Actions, Undo und Try/Catch sind ordentlich gelöst

## Bugs

| # | Problem | Ursache | Stelle | Überlebt Tauri? |
|---|---|---|---|---|
| B1 | Timer, Textkürzel, App-Fokus, Datei-, Fenster- und Clipboard-Trigger feuern nie | `start()` klont die noch leere Binding-Liste in den Thread, spätere `add_binding` kommen dort nie an. Timer-Test: vorher angemeldet 7 Auslösungen, danach angemeldet 0 | `rust-engine/src/triggers/*.rs` (außer `hotkey.rs`), Start in `main.rs` | Ja |
| B2 | Neue, geänderte oder gelöschte Hotkeys wirken erst nach Neustart | `syncAllTriggers()` läuft nur beim App-Start | `src/App.tsx`, `src/services/triggerSync.ts` | Ja (Frontend) |
| B3 | Prompt-Actions hängen die Engine auf | `execute_macro` läuft im stdin-Thread, der auch `prompt_response` lesen müsste | `main.rs`, `executor/prompt_state.rs` | Ja, falls Ausführung synchron bleibt |
| B4 | Laufende Makros lassen sich nicht stoppen, nach 30 s kommt fälschlich ein Fehler | Wie B3, kein Cancel-Flag. RPC-Timeout in der Bridge | `main.rs`, `electron/ipc-bridge.ts` | Ja (Cancel) |
| B5 | Telegram-Actions scheitern bei Start per Trigger | Bot-Token wird nur bei „Run“ mitgeschickt | `src/services/triggerSync.ts`, vgl. `Editor.tsx` | Ja (Frontend) |
| B6 | `execute_javascript` tut nichts, meldet aber Erfolg | Engine verweist auf Electron, dort ruft niemand `js.execute` auf | `executor/mod.rs` | Ja |
| B7 | Variablen wirken in `type_text` u. a. nicht | Ersetzung nur in Shell-Skripten, Berechnungen und Telegram, mit zwei Schreibweisen (`%x%`, `{{x}}`) | `executor/mod.rs`, `actions/execute.rs`, `actions/variables.rs`, `actions/telegram.rs` | Ja |
| B8 | Textkürzel mit Großbuchstaben (case-sensitive) oder Shift-Zeichen passen nie | Zeichen wird kleingeschrieben, Shift wird ignoriert | `triggers/typed_string.rs` | Ja |
| B9 | „Mit Windows starten“ hat keine Wirkung | `setAutoLaunch` fehlt in der Preload-API, Aufruf mit `?.` scheitert still | `electron/preload.ts` | Nein |
| B10 | Makro-Verwaltung (`trigger_macro_by_name`, `cancel_*_macro`, `enable_disable_macro`) wirkungslos | Engine sendet Events, die im Frontend niemand verarbeitet | `executor/mod.rs` | Ja |

Zu TODO #4 (Telegram): B5 erklärt Fehler beim Start per Trigger. Ob „Run“ funktioniert, ist ungeprüft.

## Sicherheit und Daten

| # | Problem | Stelle |
|---|---|---|
| S1 | Makros können verloren gehen: Makros und bis zu 50 Snapshots pro Makro teilen sich `localStorage`. Ist er voll, scheitert das Speichern nur mit einer Konsolenmeldung | `src/store/macroStore.ts`, `src/services/snapshotService.ts` |
| S2 | Die JS-Sandbox (`vm`) ist keine: Testskript erreichte den Host-Prozess. Kritisch, sobald B6 behoben ist und fremde Makros importiert werden | `electron/js-executor.ts` |
| S3 | Request-Parameter samt Telegram-Bot-Token landen im Klartext im Log | `rust-engine/src/main.rs` |
| S4 | Skript-Timeout beendet den Prozess nicht, er läuft weiter | `executor/actions/execute.rs` |
| S5 | Variablenwerte werden ungeprüft in Shell-Skripte eingesetzt, z. B. Clipboard-Text als Befehl | `executor/actions/execute.rs` |

## Fazit

Die Engine-Bugs verschwinden durch Tauri nicht von selbst. Der Smoke-Test in GOAL Etappe 1 findet sie nicht, weil er weder Trigger noch Dialoge prüft. Deshalb vor dem Umbau mit Tests beheben.
