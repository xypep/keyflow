# KeyFlow – Laufbericht

> Plan: [`GOAL.md`](GOAL.md) · Branch: `feat/tauri`

| Etappe | Status | Kurz |
|---|---|---|
| 1 – Baseline | ✅ | Baut, startet, `ping` antwortet. Smoke-Test läuft, tippt aber `€` nicht zuverlässig |
| 2 – Fundament | ✅ | Trigger, Not-Aus, Prompts und Variablen laufen, 88 Engine- und 46 Frontend-Tests grün. CI-Workflow liegt bereit, lief aber noch nie auf GitHub |
| 3a – Umbau auf Tauri 2 | ✅ | Electron ist raus, Engine läuft in der App. 105 Rust- und 58 Frontend-Tests grün, Smoke-Test 6 von 6. |
| 3b – Redesign | ✅ | Alle Ansichten nach `design/`, hell und dunkel, mit Startanimation. 107 Rust- und 97 Frontend-Tests grün, Smoke-Test 6 von 6 |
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

## Fundament (Etappe 2, 2026-12-31)

### Anforderungen

Engine-Tests stehen als Modulpfad, Frontend-Tests als Dateiname. „Desktop“ heißt: in der angemeldeten Sitzung mit echten Tastendrücken und der echten Engine oder App geprüft (Skripte nicht im Repo).

| Punkt | Umsetzung | Nachweis |
|---|---|---|
| Win32 kapseln | Win32-Code steht hinter `#[cfg(windows)]` | `cargo check --all-targets` für `x86_64-unknown-linux-gnu`: 0 Fehler (vorher 11) |
| Unit-Tests | Parser, Filter, drei Importer, NN-Basis | `variables`, `tensor`, `dense` (Gradient numerisch geprüft), `importKM`, `importPA`, `importKFV1` |
| Test-Runner | `vitest` mit `jsdom`, `npm test` und `npm run typecheck` | 46 Tests |
| CI | `.github/workflows/ci.yml`: zwei Windows-Jobs, dazu ein Linux-Check | **Nicht gelaufen**, es wurde nichts gepusht. Die Befehle daraus laufen lokal |
| B1 | Listener lesen ihre Bindings aus gemeinsamem Speicher (`triggers/bindings.rs`) | `binding_added_after_start_fires_until_removed` für alle 6 Listener; Desktop: alle 7 Trigger-Arten feuern und sind nach dem Abmelden still |
| B2 | `triggerSync.ts` gleicht bei jeder Änderung ab | `triggerSync.test.ts`; Desktop: Timer in der App ein- und ausgeschaltet |
| B3, B4 | Jedes Makro läuft in eigenem Thread, `execute_macro` antwortet sofort, Ende als `execution_complete` | `prompt_macro_gets_its_answer`, `runner::*`, `macroRunner.test.ts`; Desktop: Prompt-Dialog in der App |
| Not-Aus | Strg+Alt+F12, RPC `cancel_macro`, Stop-Knopf | `cancel_ends_pauses_loops_and_prompts`, `emergency_stop_ends_everything`, `held::*`; Desktop: Pause, Endlosschleife, Prompt, gehaltene Maustaste und Kindprozess enden in rund 0,1 s |
| Not-Aus im NN-Agent | Gleiches Abbruchsignal | `a_cancelled_agent_does_nothing_more`, `emergency_stop_ends_everything`, `paused_agent_does_not_block_the_engine`. Nicht mit echter Taste und laufendem Training geprüft |
| B5 | Trigger und Run-Knopf nutzen dieselbe Funktion | `macroRunner.test.ts` („bot token“). Kein echter Versand, in der VM liegt kein Token |
| B7, S5 | Ersetzung zentral vor jeder Action. `%name%`, `{{name}}` und `%Variable%name%` gelten überall. Skripte bekommen Werte als Umgebungsvariablen | `template::*`, `script_vars::*`, `cmd_gets_values_as_data`, `powershell_gets_values_as_data` |
| B8 | Zeichen kommt aus Shift-Zustand und Layout des aktiven Fensters | `keys_depend_on_shift_and_layout`; Desktop: `;MfG!` feuert, `;mfg!` nicht |
| S3 | Log zeigt Methode und IDs, keine Inhalte, Token maskiert | `logging::*`; Desktop: getippter Text steht nicht im Log |
| S4 | Prozesse laufen in einem Job-Objekt | `timeout_kills_child_processes_too`, `cancel_kills_child_processes_too` |

### Fehler aus Etappe 1

| # | Stand |
|---|---|
| N1 | **Stark verbessert, nicht ausgeschlossen.** Notepad vertauscht oder verliert Zeichen, wenn sie zu schnell kommen. In Messungen waren 5 bis 20 ms Abstand unzuverlässig, ab 30 ms nicht mehr. `type_text` wartet deshalb jetzt 30 ms statt 5 ms, also etwa 33 Zeichen pro Sekunde. Echtes Notepad: 13 von 14 Läufen exakt. Der Fehllauf (`€` wurde zu einem Leerzeichen) war der erste direkt nach einem Build. Eigenes Textfeld: 8 von 8 |
| N2 | Behoben: Emojis gehen als zwei UTF-16-Einheiten raus (`every_utf16_unit_is_sent`, `cancelling_does_not_split_an_emoji`) |
| N3 | Behoben: Trigger werden auch bei doppeltem Start nur einmal angemeldet (`triggerSync.test.ts`, React StrictMode) |

### Nebenbei gefunden und behoben

- **PA-Import:** Der erste Parameter verlor seinen ersten Buchstaben. Dadurch galt jede Action mit Parametern als nicht unterstützt.
- **KM-Import:** Textkürzel wurden unter dem falschen Feldnamen gespeichert.
- **KFV1-Import:** Rechnungen, Bedingungen und Mausbewegungen kamen in einer Form an, die die Engine nicht versteht.
- **Offline-Training:** Es blockierte die Engine beim Speichern der Gewichte.
- **Statuszeile:** Sie überdeckte das Eingabefeld für neue Variablen.

### Offen

- PA-Import: Der Inhalt von IF, LOOP und FOR EACH landet flach hintereinander, die IF-Bedingung ist immer wahr.
- KM-Import: Hotkeys mit numerischem KeyCode werden nicht registriert, verschachtelte Actions nicht übernommen.
- KFV1-Import: „Volume Up/Down“ setzt eine feste Lautstärke.
- `type_modifiers` und `simulate_hardware_key` drücken nichts.
- Telegram-Fotos und -Dokumente gehen nicht: `Invoke-RestMethod -Form` fehlt in PowerShell 5.1.
- Break und Continue fehlen in Schleifen des Debuggers.
- „Available in these applications“ hat keine Wirkung.
- `random_variable` mit Kommazahlen liest Grenzen nicht aus Text.
- Feuert ein Trigger, während sein Makro noch läuft, wird er ignoriert. Früher staute er sich auf.
- Der Textkürzel-Trigger reagiert nicht auf Text, den andere Programme tippen.
- `npm install` meldet 47 Schwachstellen in Abhängigkeiten, nicht angefasst.
- B6, B9, B10, S1 und S2 gehören laut Plan zu späteren Etappen.

### Testausgabe

```
cargo test --locked          88 passed; 0 failed; finished in 22.23s
Desktop-Sitzung              84 passed; 0 failed; 4 filtered out (Prozess-Tests)
npx vitest run               5 Dateien, 46 passed
npx tsc --noEmit             0 Fehler
cargo check (Windows, Linux) 0 Fehler, 41 Warnungen unter Windows
```

Ohne Desktop (SSH, Dienst) überspringen sich die Tests, die Tastatur-Layout oder Hotkeys brauchen, mit einem Hinweis. Mit `KEYFLOW_REQUIRE_DESKTOP=1` schlagen sie stattdessen fehl. Der Desktop-Lauf oben nutzte diese Einstellung.

## Umbau auf Tauri 2 (Etappe 3a, 2027-01-01)

Etappe 3 ist geteilt: 3a ist der Umbau mit dem bisherigen Aussehen, 3b das Redesign nach `design/`.

### Anforderungen

| Punkt | Umsetzung | Nachweis |
|---|---|---|
| Tauri 2 | `src-tauri/`, gemeinsamer Cargo-Workspace mit `rust-engine/` | `npx tauri build --debug --no-bundle` |
| Engine als Commands und Events | `keyflow-engine` ist eine Bibliothek. Ereignisse holt die Oberfläche aus einer begrenzten Warteschlange ab (`event_queue.rs`) | `nothing_is_lost_or_reordered_in_a_flood`; Desktop: Stop beendet eine Endlosschleife, die das Fenster mit Ereignissen flutet |
| `window.keyflow` | `src/services/bridge.ts` auf Basis von `invoke` | Desktop: App-Prüfung, Dateidialog, Export-Download |
| Tray | `window.rs`. Schließen versteckt das Fenster, `keyflow.exe --quit` beendet die App | Desktop: Verstecken, Wiederanzeigen, Beenden. Das Tray-Menü selbst wurde nicht angeklickt |
| B6, S2 | `rquickjs`: 64 MB Limit, Timeout, Abbruch, kein Zugriff auf Host, Dateien und Netzwerk | `javascript::*`; Desktop: Ergebnis und Variablen kommen an |
| B9 | Autostart-Plugin | Desktop: Registry-Eintrag erscheint und verschwindet. Keine echte Neuanmeldung geprüft |
| B10 | `macroManagement.ts`, höchstens 20 Makros in einer Kette | `macroManagement.test.ts`; Desktop: Starten und Deaktivieren |
| TODO #19 | Verlauf nennt Auslöser, Dauer und Fehler | Desktop: Timer- und Makro-Läufe stehen im Dashboard |
| S1 | Speicherfehler erscheinen als Hinweis mit „Try again“, Snapshots liegen getrennt | `storage.test.ts`; Desktop: Schreibfehler erzwungen |
| Persistenz | JSON in `%APPDATA%\KeyFlow` mit `schemaVersion`, beschädigte Dateien bleiben als Kopie erhalten | `storage::*` |
| Migration | `legacy.rs` liest den `localStorage` der Electron-Version, ohne ihn zu ändern | `legacy::*`; Desktop: Kopie eines echten Electron-Profils übernommen |
| Electron entfernt | `electron/` und sechs Pakete sind raus | `package.json` |

### Messwerte

Debug-Builds im Leerlauf, 4 GB RAM:

| | Electron | Tauri |
|---|---|---|
| Prozesse | 6 | 8 (davon 1 Konsole des Debug-Builds) |
| Privater Arbeitsspeicher im RAM | 64 MB | 84 MB |
| Privat reservierter Speicher | 131 MB | 122 MB |
| Fenster sichtbar nach | 3159 ms | 110 ms (Seite eventuell noch leer) |

**Der Umbau spart keinen Arbeitsspeicher.** Fast alles davon ist WebView2. Der erste volle Build dauerte 7 bis 9 Minuten, der zugesicherte Speicher stieg auf rund 5,3 GB (mit Auslagerungsdatei).

### Dabei gefunden und behoben

- Beim Beenden hing die App: Sie wartete auf einen Trigger-Thread, der selbst auf das Fenster der App wartete.
- Makros, die sich im Kreis starten, enden jetzt nach 20 Schritten.
- WebView2 fehlte in dieser VM, die Registry nannte nur noch einen alten Eintrag. Die Laufzeit 159 von Microsoft ist jetzt installiert. Die App-Prüfung lief damit ohne Umgebungsvariable erneut durch, im Leerlauf 79 MB im RAM. Die übrigen Desktop-Prüfungen und die Messwerte oben entstanden mit der WebView2-Kopie aus `System32`.

### Offen

- `execute_macro` und `execute_subroutine` tun nichts und melden trotzdem Erfolg. `trigger_macro_by_name` funktioniert.
- Die App rechnet jetzt in echten Pixeln. Auf skalierten Bildschirmen können Klick-Koordinaten alter Makros deshalb danebenliegen. Nicht geprüft.
- ~~Die Einstellungen „Close to tray“, „Minimize to tray“ und „Dev tools“ haben keine Wirkung.~~ In 3b erledigt: Die ersten beiden wirken, „Dev tools“ ist entfallen.
- Der Telegram-Token liegt weiter im Klartext in `settings.json`.
- Release-Build und Installer sind nicht gebaut (Etappe 5), der CI-Workflow lief noch nie.
- `npm audit` meldet noch 5 Schwachstellen, die nur mit größeren Versionssprüngen weggehen.

### Testausgabe

```
cargo test --workspace       10 (App) + 95 (Engine) passed; 0 failed
Desktop-Sitzung (Engine)     91 passed; 0 failed; 4 filtered out (Prozess-Tests)
npx vitest run               7 Dateien, 58 passed
npx tsc --noEmit             0 Fehler
cargo check (Linux, Engine)  0 Fehler
App-Prüfung auf dem Desktop  0 failed
Engine auf dem Desktop       alle 7 Trigger, Not-Aus in rund 0,1 s, Tippen 8/8
Smoke-Test in Notepad        6/6
```

## Redesign (Etappe 3b, 2027-01-01)

### Anforderungen

| Punkt | Umsetzung | Nachweis |
|---|---|---|
| Design-Tokens | `src/styles/base.css` übernimmt Farben, Abstände und Bausteine aus `design/`, `theme.ts` verweist nur noch darauf. Schrift Inter liegt bei, samt Lizenz | Screenshots neben die Vorlagen gelegt |
| Loading Screen (TODO #3) | `src/pages/Loading.tsx` zeigt die echten Startschritte. Klick oder Taste überspringt, „Reduce motion“ nimmt die Bewegung heraus | Desktop: überspringen, erneut abspielen, endet von selbst |
| Dashboard, Makros, Editor, Settings | `src/pages/`, `src/components/editor/` | Desktop: Action suchen, einfügen, rückgängig, verschieben, debuggen |
| Übrige Ansichten | Agent, Insights, Testfenster, Recorder, Templates, Import, Befehlspalette (Strg+K) | Desktop: Aufnahme, Export und Import, Vorlage, Agent verbinden und trainieren |
| Eigene Titelleiste | `decorations: false`, Knöpfe in der App | Nur über die Oberfläche bedient, Ziehen und Andocken mit der Maus nicht geprüft |
| Tray-Einstellungen | Schließen und Minimieren verstecken das Fenster nur, wenn es so eingestellt ist | Desktop: beide Einstellungen, jeweils an und aus |

### Abweichungen von der Vorlage

Die Vorlage zeigt Funktionen, die es in KeyFlow nicht gibt. Sie sind weggelassen statt nur gezeichnet:

- Haltepunkte, einzelne Actions abschalten, globale Variablen
- Dashboard umbauen, „Time saved“ (dort steht jetzt die mittlere Dauer)
- Aufnahme zuschneiden, Tastenkürzel ändern

„Where it runs“ (früher „Available in these applications“) wird gespeichert, die Engine wertet es weiter nicht aus. Das steht jetzt auch so in der Oberfläche.

### Dabei gefunden und behoben

- **Recorder verdoppelte Tasten:** Nach jeder Aufnahme blieb ein Mithör-Thread übrig, die nächste nahm alles doppelt auf, die dritte dreifach. Außerdem fehlte der Anfang, und der Klick auf „Stop“ landete in der Aufnahme. Neu in `recorder/hooks.rs`, Test `recorder_records_each_key_once`.
- **Try/Catch:** Der Try-Block aus dem Editor lief nie (`try_block_runs_from_then_actions_and_from_children`).
- **Testfenster:** Blöcke meldeten ihr Ergebnis unter der Nummer ihrer letzten inneren Action und blieben auf „läuft“ stehen.
- **Vorlagen mit Textkürzel** lösten nie aus, der Text stand im falschen Feld.
- **Nutzungsdiagramm:** Es zählte nach UTC-Tagen statt nach lokalen.
- Importierte Makros und Vorlagen starten ausgeschaltet.
- `activate_neural_network` wird nicht mehr angeboten, die Engine kannte die Action nie. Der Agent hat eine eigene Seite.

### Offen

- Der Agent-Graph geht beim Beenden verloren, wie vorher.
- Im Testmodus „Live“ meldet die Engine Blöcke nur als Ganzes, nicht ihre inneren Actions.
- Tasten, die in KeyFlow selbst gedrückt werden, nimmt der Recorder nicht auf.
- Der Recorder kennt nur die US-Belegung: Sonderzeichen und Umlaute einer deutschen Tastatur kommen falsch oder gar nicht an. Im Code gesehen, nicht nachgestellt.
- Im Leerlauf braucht die App 99 MB statt 79 MB privaten Arbeitsspeicher (Debug-Build, je eine Messung).
- Bildschirme mit Skalierung sind nicht geprüft. Das kleinste Fenster (900 × 600) passt.

### Testausgabe

```
cargo test --workspace       10 (App) + 97 (Engine) passed; 0 failed
Desktop-Sitzung (Engine)     93 passed; 0 failed; 4 filtered out (Prozess-Tests)
npx vitest run               13 Dateien, 97 passed
npx tsc --noEmit             0 Fehler
App-Prüfung auf dem Desktop  26 Prüfungen, 0 failed (24 aus 3a, 2 neue für den Tray)
Funktionen auf dem Desktop   23 Prüfungen, 0 failed
Smoke-Test in Notepad        6/6
```
