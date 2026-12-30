# KeyFlow – Laufbericht

> Plan: [`GOAL.md`](GOAL.md) · Branch: `feat/tauri`

| Etappe | Status | Kurz |
|---|---|---|
| 1 – Baseline | ✅ | Baut, startet, `ping` antwortet. Smoke-Test läuft, tippt aber `€` nicht zuverlässig |
| 2 – Fundament | offen | |
| 3 – Umbau auf Tauri 2 | offen | |
| 4 – Automatischer Action-Test | offen | |
| 5 – Release-Build | offen | |
| 6 – Kleine Features | offen | |

## Baseline (Etappe 1, 2026-12-30)

**Umgebung:** Windows 11 Pro in einer VM (2 CPUs, 4 GB RAM), Node 24.22.3, npm 11.19.1, Rust 1.101 (`x86_64-pc-windows-msvc`), VS Build Tools 2022, Electron 33.4.11

### Build

| Schritt | Ergebnis |
|---|---|
| `npm ci` | ✅ 61 s |
| `cargo build` (= `npm run build:rust:debug`) | ✅ 83 s mit `jobs = 1`, 43 Warnungen |
| `npx tsc --noEmit` | ✅ 0 Fehler |
| `npm run dev` | ✅ Fenster öffnet sich, Oberfläche zeigt „Engine connected“ |
| `ping` über `window.keyflow.engine.call` | ✅ `pong: pong`, Engine 0.1.0 |

- `rust-engine/.cargo/config.toml` ist **entfernt** statt auf `msvc` umgestellt. Mit festem Target läge die Engine in `target/x86_64-pc-windows-msvc/debug`, dort sucht `electron/ipc-bridge.ts` nicht.
- Liegt auf einem anderen PC noch ein alter Build in `target/x86_64-pc-windows-gnu/debug`, startet die App diesen bevorzugt. Dort einmal `cargo clean` ausführen.
- Node 26 geht nicht: Das Installationsskript von Electron 33 bricht beim Entpacken nach der ersten Datei ab, meldet aber keinen Fehler.

### Smoke-Test

`execute_macro` in der laufenden App, Ziel ist ein leeres Textdokument in Notepad:

1. `set_clipboard_text`: `KF-PASTED äöü 123`
2. `type_text`: `KF-TYPED äöüß € `
3. `pause`: 500 ms
4. `paste`
5. `pause`: 300 ms, dann `type_keystroke` Strg+S (nur zum Prüfen über die Datei)

| Prüfung | Ergebnis (6 Läufe) |
|---|---|
| Engine meldet Erfolg, alle Events kommen an | 6 von 6 |
| Clipboard-Inhalt exakt | 6 von 6 |
| Dateiinhalt exakt | **4 von 6**, in 2 Läufen steht statt `€` ein Leerzeichen |

### Fehlerliste

| # | Befund | Stand |
|---|---|---|
| N1 | `type_text` verliert gelegentlich Zeichen: `€` wurde zu einem Leerzeichen, die Engine meldet trotzdem Erfolg | Beobachtet mit laufender App: in 2 der 6 Läufe und in einem Einzellauf davor. In 5 Läufen nur mit der Engine trat es nicht auf. Ursache offen, Vermutung: Notepad verarbeitet die Eingaben unter Last zu langsam (5 ms Abstand pro Zeichen) |
| N2 | `type_text` macht Emojis kaputt: `😀` (U+1F600) kommt als U+F600 an | Reproduzierbar, 4 von 4. Ursache: `ch as u16` in `input/keyboard.rs` schneidet ab, nötig ist `encode_utf16` |
| N3 | Beim Start wird der Hotkey des Beispielmakros zweimal registriert, der zweite Versuch schlägt fehl | Im Log gesehen, Ursache nicht geprüft |
| S3 | Request-Parameter stehen im Klartext im Log | Bestätigt (siehe [`REVIEW.md`](REVIEW.md)) |

N1 und N2 stehen nicht in `REVIEW.md`. Vorschlag: beide in Etappe 2 mit beheben.

**Nicht geprüft:** Trigger, Dialoge, Release-Build und alle übrigen Actions.
