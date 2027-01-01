# KeyFlow – Laufbericht

> Plan: [`GOAL.md`](GOAL.md) · Branch: `feat/tauri`

| Etappe | Status | Kurz |
|---|---|---|
| 1 – Baseline | ✅ | Baut, startet, `ping` antwortet. Smoke-Test läuft, tippt aber `€` nicht zuverlässig |
| 2 – Fundament | ✅ | Trigger, Not-Aus, Prompts und Variablen laufen, 88 Engine- und 46 Frontend-Tests grün. CI-Workflow liegt bereit, lief aber noch nie auf GitHub |
| 3a – Umbau auf Tauri 2 | ✅ | Electron ist raus, Engine läuft in der App. 105 Rust- und 58 Frontend-Tests grün, Smoke-Test 6 von 6. |
| 3b – Redesign | ✅ | Alle Ansichten nach `design/`, hell und dunkel, mit Startanimation. 107 Rust- und 97 Frontend-Tests grün, Smoke-Test 6 von 6 |
| 4 – Automatischer Action-Test | ✅ | 169 Actions: 106 ok, 0 fehlgeschlagen, 48 Stubs, 15 übersprungen. Alle 7 Trigger-Arten und der Not-Aus laufen, rund 25 Fehler behoben. Offen: seltener Tippfehler bei `€` in Notepad |
| 5 – Release-Build | ✅ | Installer mit 4,1 MB. Doppelklick auf `.keyflow` zeigt eine Vorschau mit Rechte-Übersicht. Installation, Update und Deinstallation in der VM geprüft |
| 6 – Kleine Features | 🟡 | Ask AI, Approval, Telegram-Trigger, AI-Template und Setup-Datei sind fertig und gegen einen nachgebauten Server getestet. Installer neu gebaut. Claude ist mit echtem Key geprüft. Es fehlen ChatGPT, Ollama und ein Test-Bot |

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
- Im Leerlauf reserviert die App 117 bis 124 MB privaten Speicher (Debug-Build, mehrere Messungen), praktisch wie in Etappe 3a (122 MB) und knapp unter Electron (131 MB). Davon liegen 57 bis 87 MB im RAM, der Wert schwankt stark.
- Die CPU-Last im Leerlauf liegt bei 2,5 bis 4 % eines Kerns, auch im Tray. Etwa zwei Drittel davon braucht KeyFlow selbst, vermutlich die Trigger, die alle 200 bis 250 ms nachsehen.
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

## Automatischer Action-Test (Etappe 4, 2027-01-01)

**106 Actions wirken, 0 schlagen fehl, 48 sind Stubs, 15 übersprungen.** Alle außer den übersprungenen liefen als kleines Makro durch die echte Engine. Geprüft wird die Wirkung: Datei, Zwischenablage, Variable, Fenster oder die Taste, die in einem Testfenster ankommt.

Der Test liegt in `rust-engine/src/action_tests/` und übernimmt für gut eine Minute Maus und Tastatur, deshalb läuft er nur auf Wunsch:

```
cargo test -p keyflow-engine every_action -- --ignored --nocapture
```

Er schlägt fehl, sobald eine Action in der Liste der App keinen Test hat oder ein Stub keinen Fehler mehr meldet. So bleibt die Tabelle unten wahr.

### Anforderungen

| Punkt | Ergebnis |
|---|---|
| Alle Actions außer Sperrliste | ✅ 169 Actions, Tabelle unten. Von der Sperrliste lief nichts. Löschen nur unter `C:\kf-test\` |
| 7 Trigger-Arten, nach dem App-Start angelegt | ✅ In der laufenden App über die Oberfläche angelegt und von außen ausgelöst: Hotkey, Text, App-Fokus, Datei, Fenster und Zwischenablage je genau ein Start, Timer im eingestellten Takt |
| Not-Aus in langer Pause und Endlosschleife | ✅ Engine hält 2 bis 6 ms nach dem Tastendruck an, die Oberfläche zeigt es nach 0,1 bis 0,5 s |
| Lücke `activate_neural_network` | ✅ bestätigt, die Engine kennt sie nicht |
| Lücke Telegram-Trigger | ✅ bestätigt: `Unknown trigger type: telegram_message`. In Etappe 6 geschlossen |
| Stubs B10 und B11 | ✅ bestätigt: 13 Browser- und 11 Bild-Actions |

`set_audio_device`, `toggle_mute` und die Medientasten sollten laut Plan übersprungen werden. Die VM hat ein Audiogerät, deshalb liefen sie doch.

### Dabei gefunden und behoben

- **Ohne Wirkung trotz Erfolgsmeldung:** `click_ui_element` und `select_menu_item` bei klassischen Windows-Programmen, `ocr_screen_region` (immer leer), `display_clipboard`, `show_all_apps`, „regex“ in `search_replace` und `search_replace_clipboard`.
- **Falsches Ergebnis:** `get_url_from_browser` lieferte den Fenstertitel, `http_request` zerstörte Umlaute, `filter_clipboard` kodierte Umlaute in URLs falsch, die UUID von `random_variable` hatte ein Zeichen zu viel, `retry_this_loop` wirkte wie `continue_loop`.
- **Falsche Stelle:** `move_click_mouse` lag 1 Pixel daneben und ignorierte „relative“. `find_image_on_screen` klickte in die Ecke statt in die Mitte und brauchte für den ganzen Bildschirm über 30 s.
- **Fehler statt Ergebnis:** `trash_file` bei Ordnern, `get_file_attribute` „exists“ bei fehlender Datei, `activate_app` mit Programmnamen, `prompt_with_list` mit Einträgen aus dem Editor. `set_desktop_image` nahm umgekehrt eine fehlende Datei an.
- **Standardwerte und Keyboard-Maestro-Import:** Viele Actions speicherten ihre Werte unter Namen, die weder Formular noch Engine kennen, zum Beispiel alle Fenster-Actions. Ein Test vergleicht die Standardwerte jetzt mit den Formularen.
- **Debugger und Testfenster:** „Break“ und „Continue“ brachen dort das ganze Makro ab. Alle drei Ausführungsarten nutzen jetzt denselben Code.
- **`quit_all_apps` und `quit_other_apps`** (nur die Auswahl getestet, nie ausgeführt): Ausnahmen aus dem Formular wurden ignoriert, „Quit other apps“ hätte auch das aktuelle Programm beendet und beide auch die eigene Oberfläche von KeyFlow.

### Offen

- 43 der 48 Stubs fehlen ganz. Sie melden seit dem Nachtrag `The action "…" is not available yet` und halten das Makro an, auch im Testfenster und im Debugger. Importierte Makros mit solchen Actions brechen deshalb an dieser Stelle ab, außer in „Try/Catch“.
- 5 Stubs laufen weiter durch, weil sie einen Teil ihrer Arbeit tun oder den Ablauf nicht verfälschen: `prompt_for_file`, `custom_html_prompt` und `prompt_for_screen_rectangle` liefern die Antwort aus einem Textfeld, `log` schreibt nur in die Ausgabe der Engine, `debugger_breakpoint` hält nicht an.
- `type_text` tippt in Notepad selten ein falsches Zeichen (statt `€` das Zeichen danach). In 2 von 18 Läufen, beide Male im ersten Notepad nach dem Start der App. Notepad schlägt das Zeichen erst nach, wenn es die Taste verarbeitet, und die Pause von 30 ms reicht auf dieser VM nicht immer. Einfügen ist nicht betroffen.
- Ton wurde nicht gehört, nur der Aufruf geprüft. Für die Medientasten lief kein Player.
- Nicht getestet: Telegram (kein Token), Helligkeit und Auflösung (der Bildschirm der VM kann beides nicht).

### Tabelle

Stand nach Etappe 6, mit den beiden neuen Actions `approval` und `ask_ai`.

| Action | ok | failed | stub | skipped (VM) | Anmerkung |
|---|:-:|:-:|:-:|:-:|---|
| `copy` | x |  |  |  |  |
| `cut` | x |  |  |  |  |
| `paste` | x |  |  |  |  |
| `set_clipboard_text` | x |  |  |  |  |
| `filter_clipboard` | x |  |  |  |  |
| `named_clipboard_save` | x |  |  |  |  |
| `named_clipboard_restore` | x |  |  |  |  |
| `set_clipboard_to_image` |  |  | x |  | kein Bild in der Zwischenablage, meldet einen Fehler |
| `display_clipboard` | x |  |  |  |  |
| `search_replace_clipboard` | x |  |  |  |  |
| `set_clipboard_to_past` |  |  | x |  | es gibt keinen Verlauf, meldet einen Fehler |
| `remove_clipboard_flavors` | x |  |  |  |  |
| `apply_style_to_clipboard` |  |  | x |  | kein formatierter Text, meldet einen Fehler |
| `set_clipboard_to_file_ref` |  |  | x |  | keine Dateien in der Zwischenablage, meldet einen Fehler |
| `type_keystroke` | x |  |  |  |  |
| `type_text` | x |  |  |  |  |
| `insert_text_by_pasting` | x |  |  |  |  |
| `move_click_mouse` | x |  |  |  |  |
| `press_button` | x |  |  |  |  |
| `scroll_wheel` | x |  |  |  |  |
| `pause` | x |  |  |  |  |
| `type_modifiers` |  |  | x |  | drückt keine Taste, meldet einen Fehler |
| `simulate_hardware_key` |  |  | x |  | sendet keine Taste, meldet einen Fehler |
| `if_then_else` | x |  |  |  |  |
| `repeat` | x |  |  |  |  |
| `while_loop` | x |  |  |  |  |
| `until_loop` | x |  |  |  |  |
| `for_each` | x |  |  |  |  |
| `try_catch` | x |  |  |  |  |
| `execute_macro` |  |  | x |  | ruft kein Makro auf, meldet einen Fehler |
| `cancel_macro` | x |  |  |  |  |
| `comment` | x |  |  |  |  |
| `group` | x |  |  |  |  |
| `switch_case` | x |  |  |  |  |
| `pause_until` | x |  |  |  |  |
| `break_from_loop` | x |  |  |  |  |
| `continue_loop` | x |  |  |  |  |
| `throw` | x |  |  |  |  |
| `assert` | x |  |  |  |  |
| `set_action_delay` |  |  | x |  | keine Wartezeit zwischen Actions, meldet einen Fehler |
| `retry_this_loop` | x |  |  |  |  |
| `execute_subroutine` |  |  | x |  | ruft kein Makro auf, meldet einen Fehler |
| `return_from_subroutine` |  |  | x |  | es gibt keine Subroutinen, meldet einen Fehler |
| `semaphore_lock` |  |  | x |  | es gibt keine Sperren, meldet einen Fehler |
| `semaphore_unlock` |  |  | x |  | es gibt keine Sperren, meldet einen Fehler |
| `trigger_macro_by_name` | x |  |  |  |  |
| `cancel_specific_macro` | x |  |  |  |  |
| `cancel_all_macros` | x |  |  |  |  |
| `cancel_other_macros` | x |  |  |  |  |
| `enable_disable_macro` | x |  |  |  |  |
| `debugger_breakpoint` |  |  | x |  | hält nirgends an, auch nicht beim Debuggen |
| `clear_typed_string_buffer` |  |  | x |  | Textkürzel lassen sich nicht zurücksetzen, meldet einen Fehler |
| `open_file` | x |  |  |  |  |
| `move_file` | x |  |  |  |  |
| `copy_file` | x |  |  |  |  |
| `trash_file` | x |  |  |  |  |
| `delete_file` | x |  |  |  |  |
| `create_folder` | x |  |  |  |  |
| `read_file` | x |  |  |  |  |
| `write_file` | x |  |  |  |  |
| `get_file_attribute` | x |  |  |  |  |
| `rename_file` | x |  |  |  |  |
| `duplicate_file` | x |  |  |  |  |
| `reveal_file` | x |  |  |  |  |
| `create_unique_file` | x |  |  |  |  |
| `set_file_attribute` |  |  | x |  | ändert keine Attribute, meldet einen Fehler |
| `recursive_delete` | x |  |  |  |  |
| `activate_app` | x |  |  |  |  |
| `quit_app` | x |  |  |  |  |
| `hide_app` | x |  |  |  |  |
| `system_sleep` |  |  |  | x | Sperrliste, nie ausgeführt |
| `set_volume` | x |  |  |  |  |
| `set_brightness` |  |  |  | x | kein Monitor mit Helligkeitsregler |
| `restart_computer` |  |  |  | x | Sperrliste, nie ausgeführt |
| `shut_down_computer` |  |  |  | x | Sperrliste, nie ausgeführt |
| `log_out` |  |  |  | x | Sperrliste, nie ausgeführt |
| `start_screen_saver` | x |  |  |  |  |
| `sleep_screen` |  |  |  | x | Sperrliste, nie ausgeführt |
| `wake_screen` | x |  |  |  | Eingabe kommt an, der Bildschirm war nicht aus (sleep_screen ist gesperrt) |
| `toggle_mute` | x |  |  |  |  |
| `set_audio_device` |  |  | x |  | schaltet nichts um, meldet einen Fehler |
| `set_dark_mode` | x |  |  |  |  |
| `set_screen_resolution` |  |  |  | x | der Bildschirm kann nur 1280 × 800 |
| `set_desktop_image` | x |  |  |  |  |
| `play_sound` | x |  |  |  | Aufruf gelingt, Ton nicht hörbar geprüft |
| `activate_last_app` | x |  |  |  |  |
| `activate_next_app` | x |  |  |  | dasselbe wie activate_last_app |
| `quit_all_apps` |  |  |  | x | Sperrliste, nie ausgeführt |
| `quit_other_apps` |  |  |  | x | Sperrliste, nie ausgeführt |
| `hide_all_apps` | x |  |  |  |  |
| `hide_other_apps` |  |  | x |  | minimiert nichts, meldet einen Fehler |
| `show_all_apps` | x |  |  |  |  |
| `system_notification` | x |  |  |  |  |
| `alert` | x |  |  |  |  |
| `beep` | x |  |  |  | Aufruf gelingt, Ton nicht hörbar geprüft |
| `speak_text` | x |  |  |  | Aufruf gelingt, Ton nicht hörbar geprüft |
| `log` |  |  | x |  | schreibt nur in die Fehlerausgabe der Engine, nicht ins Protokoll |
| `set_variable` | x |  |  |  |  |
| `set_variable_calc` | x |  |  |  |  |
| `search_replace` | x |  |  |  |  |
| `filter_variable` | x |  |  |  |  |
| `set_dictionary_value` | x |  |  |  |  |
| `append_variable` | x |  |  |  |  |
| `prepend_variable` | x |  |  |  |  |
| `substring_variable` | x |  |  |  |  |
| `set_json_value` | x |  |  |  |  |
| `set_variables_from_json` | x |  |  |  |  |
| `split_path` | x |  |  |  |  |
| `random_variable` | x |  |  |  |  |
| `open_url` | x |  |  |  |  |
| `get_url_from_browser` | x |  |  |  |  |
| `http_request` | x |  |  |  |  |
| `ask_ai` | x |  |  |  | gegen einen nachgebauten Server |
| `search_the_web` | x |  |  |  |  |
| `display_text` | x |  |  |  |  |
| `highlight_location` |  |  | x |  | keine Anzeige, meldet einen Fehler |
| `execute_shell_script` | x |  |  |  |  |
| `execute_javascript` | x |  |  |  |  |
| `find_image_on_screen` | x |  |  |  |  |
| `capture_screen` | x |  |  |  |  |
| `ocr_screen_region` | x |  |  |  |  |
| `click_ui_element` | x |  |  |  |  |
| `select_menu_item` | x |  |  |  |  |
| `approval` | x |  |  |  |  |
| `prompt_for_input` | x |  |  |  |  |
| `prompt_with_list` | x |  |  |  |  |
| `prompt_for_file` |  |  | x |  | fragt nur mit einem Textfeld, ohne Dateiauswahl |
| `prompt_for_screen_rectangle` |  |  | x |  | zeigt ein Textfeld statt einer Auswahl auf dem Bildschirm |
| `custom_html_prompt` |  |  | x |  | zeigt ein Textfeld statt des HTML |
| `display_progress` |  |  | x |  | keine Anzeige, meldet einen Fehler |
| `manipulate_window` | x |  |  |  |  |
| `bring_window_to_front` | x |  |  |  |  |
| `select_window` | x |  |  |  |  |
| `move_window` | x |  |  |  |  |
| `resize_window` | x |  |  |  |  |
| `media_play_pause` | x |  |  |  | die Taste kommt an, ein Player lief nicht |
| `media_next_track` | x |  |  |  | die Taste kommt an, ein Player lief nicht |
| `media_prev_track` | x |  |  |  | die Taste kommt an, ein Player lief nicht |
| `media_stop` | x |  |  |  | die Taste kommt an, ein Player lief nicht |
| `new_browser_tab` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `next_browser_tab` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `prev_browser_tab` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `select_browser_tab` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `set_browser_url` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `get_browser_field` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `set_browser_field` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `set_browser_checkbox` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `submit_browser_form` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `click_browser_link` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `focus_browser_field` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `wait_for_browser_load` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `execute_js_in_browser` |  |  | x |  | Browser-Steuerung fehlt (B10), meldet einen Fehler |
| `create_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `resize_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `resize_image_to_fit` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `crop_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `rotate_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `flip_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `trim_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `composite_image` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `draw_shape` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `get_image_size` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `resize_canvas` |  |  | x |  | Bildbearbeitung fehlt (B11), meldet einen Fehler |
| `telegram_send_message` |  |  |  | x | kein Bot-Token in der VM |
| `telegram_read_messages` |  |  |  | x | kein Bot-Token in der VM |
| `telegram_send_photo` |  |  |  | x | kein Bot-Token in der VM |
| `telegram_send_file` |  |  |  | x | kein Bot-Token in der VM |
| `telegram_get_updates` |  |  |  | x | kein Bot-Token in der VM |
| `telegram_reply_to_message` |  |  |  | x | kein Bot-Token in der VM |
| `import_error` | x |  |  |  | Platzhalter, wird übersprungen |
| `activate_neural_network` |  |  | x |  | der Agent hat eine eigene Seite, meldet einen Fehler |
| **Summe: 171** | **108** | **0** | **48** | **15** | |

### Testausgabe

```
Action-Test auf dem Desktop  169 Actions: 106 ok, 0 failed, 48 stub, 15 skipped (71 s)
cargo test --workspace       10 (App) + 101 (Engine) passed; 0 failed; 1 ignored (der Action-Test)
Desktop-Sitzung (Engine)     97 passed; 0 failed; 4 filtered out (Prozess-Tests)
npx vitest run               13 Dateien, 99 passed
npx tsc --noEmit             0 Fehler
Trigger und Not-Aus          22 Prüfungen, 0 failed
App-Prüfung auf dem Desktop  26 Prüfungen, 0 failed
Funktionen auf dem Desktop   23 Prüfungen, 0 failed
Smoke-Test in Notepad        5/6, 6/6, 5/6 (siehe „Offen“)
```

## Release-Build und `.keyflow`-Dateien (Etappe 5, 2027-01-01)

`npx tauri build` legt den Installer unter `target/release/bundle/nsis/KeyFlow_0.1.0_x64-setup.exe` ab (4,1 MB, Englisch und Deutsch, ohne Administratorrechte). In dieser VM dauert der erste Build rund 13 Minuten, danach 4 bis 5.

### Anforderungen

| Punkt | Ergebnis |
|---|---|
| NSIS-Installer | ✅ |
| Dateiverknüpfung und nur eine Instanz | ✅ Eine laufende App übernimmt die Datei, auch aus dem Tray |
| Doppelklick zeigt die Vorschau | ✅ Nichts wird ohne Klick auf „Import“ hinzugefügt, importierte Makros sind ausgeschaltet |
| Rechte-Übersicht (TODO #20) | ✅ Sortiert nach Gefahr, auch für Actions in Blöcken und mitgelieferte Makros. Jede Zeile öffnet die ungekürzten Skripte, Pfade und Adressen. Ein Test verlangt für jede Action eine Einstufung, unbekannte Actions lösen eine Warnung aus |
| Datei in den Papierkorb | ✅ Nur aus dem Downloads-Ordner, abschaltbar in der Vorschau und in den Einstellungen |
| Test in der VM | ✅ siehe unten |

### Doppelklick-Test mit der installierten App

| Schritt | Ergebnis |
|---|---|
| Installation (ohne Oberfläche) | 4 s, `.keyflow` zeigt auf die App |
| Datei öffnen, App läuft nicht | Vorschau erscheint, noch nichts importiert |
| Datei mit Skript und Löschen in einem Block, Internet und Telegram im zweiten Makro | Alle Rechte stehen in der Übersicht, das ganze Skript ist lesbar |
| Import einer Datei aus „Downloads“ | 2 Makros, ausgeschaltet, Datei liegt im Papierkorb |
| Echter Doppelklick im Explorer, App im Tray | Fenster kommt nach vorn, weiter nur 1 Prozess |
| Import aus einem anderen Ordner | Kein Schalter in der Vorschau, Datei bleibt liegen |
| Aus „Downloads“, Papierkorb ausgeschaltet | Datei bleibt liegen |
| Beschädigte Datei | Fehlermeldung, nichts importiert |
| Update bei laufender App | App beendet sich selbst, die letzte Änderung ist gespeichert |
| Deinstallation | Programm und Verknüpfung sind weg, die Makros bleiben |

### Entscheidungen

- **Papierkorb:** Nur Dateien, die per Doppelklick aus dem Downloads-Ordner (oder einem Unterordner) geöffnet wurden, so vom Nutzer entschieden. Die Vorschau zeigt den Schalter nur dann. Alle anderen Dateien bleiben liegen. Hat das Laufwerk keinen Papierkorb (Netzwerk, USB), bleibt die Datei ebenfalls, Windows würde sie dort endgültig löschen.
- Die Oberfläche erfährt nur Name und Nummer der Datei. Sie kann keine anderen Dateien lesen oder wegwerfen.
- `lto = "thin"` statt `true`, damit der Build mit 4 GB RAM auskommt.

### Dabei gefunden und behoben

- Der Export nahm nur Makros mit, die über `execute_macro` gestartet werden. Diese Action funktioniert nicht, `trigger_macro_by_name` fehlte.
- Dateien mit beschädigtem oder fremdem Inhalt werden jetzt beim Lesen geprüft. Vorher landeten sie ungeprüft in der Oberfläche.

### Offen

- Der Installer ist nicht signiert. Windows warnt beim Start einer heruntergeladenen Datei („Unbekannter Herausgeber“).
- Die Installation lief im Test ohne Oberfläche. Das Installationsfenster selbst wurde geöffnet, aber nicht durchgeklickt.
- „Anwendungsdaten löschen“ bei der Deinstallation entfernt nur den Browser-Cache. Makros und Einstellungen in `%APPDATA%\KeyFlow` bleiben immer.
- Wer mehrere Dateien auf einmal öffnet, sieht nur die letzte.
- Im Leerlauf braucht der Release-Build 126 MB privaten Speicher und 3 % eines Kerns, also so viel wie der Debug-Build.

### Testausgabe

```
Installer und Doppelklick    20 Prüfungen, 0 failed
cargo test --workspace       14 (App) + 101 (Engine) passed; 0 failed; 1 ignored (der Action-Test)
npx vitest run               15 Dateien, 112 passed
npx tsc --noEmit             0 Fehler
App-Prüfung auf dem Desktop  26 Prüfungen, 0 failed
Funktionen auf dem Desktop   23 Prüfungen, 0 failed
```

## Kleine Features (Etappe 6, 2027-01-01)

### Anforderungen

| Punkt | Ergebnis |
|---|---|
| Setup-Datei (TODO #7) | ✅ `SETUP.txt`, Blöcke zum Einfügen in `cmd`. Geprüft in dieser VM: Installationszeilen (alles war schon da und wurde übersprungen), frische Kopie, `npm ci` und der Build der Oberfläche. Auf einem wirklich leeren PC lief sie noch nicht |
| Approval (TODO #12) | ✅ Action „Ask for Approval“. Nur ein Klick auf „Approve“ zählt, alles andere ist ein Nein: Ablehnen, Esc, Schließen, Zeitablauf. Danach endet das Makro oder läuft mit `approved = false` weiter |
| Ask AI (TODO #18) | ✅ Claude, ChatGPT und Ollama, Antwort in eine Variable. Not-Aus und Zeitlimit brechen die Anfrage ab |
| API-Keys nicht in Makro, Export, Log | ✅ Windows verschlüsselt sie (DPAPI) in `%APPDATA%\KeyFlow\api-keys.json`. Die Oberfläche kann einen Key setzen und löschen, aber nie auslesen |
| Template (TODO #10) | ✅ „Explain Selection with AI“: Text markieren, Strg+Umschalt+Y |
| Telegram-Trigger (TODO #5) | ✅ Nur eingetragene Chat-IDs starten das Makro. Ein leeres Feld heißt „niemand“, vorher stand dort „Any chat“ |
| Installer neu gebaut | ✅ 5,3 MB (vorher 4,1, der Zuwachs kommt von den AI-Anfragen). Installation, Doppelklick, Update und Deinstallation erneut geprüft. Der Build dauerte 10 Minuten, weil viele neue Pakete dazukamen |

### Entscheidungen

- **Claude** läuft über das offizielle Rust-Paket von Anthropic (`anthropic`), ChatGPT und Ollama über einfache Anfragen. Die Adressen von Claude und ChatGPT stehen fest im Programm, ein fremdes Makro kann den Key also nicht an einen anderen Server schicken.
- **Modell** ist ein freies Textfeld mit Vorschlägen. Vorgabe für Claude ist `claude-opus-5-6`. Dieses Modell setzt voraus, dass Anthropic Anfragen 30 Tage speichern darf.
- **Ausweichmodell:** Lehnt ein Claude-Modell der Reihe 5 eine harmlose Frage ab, darf laut Anfrage ein anderes Claude-Modell antworten (`fallbacks: "default"`).
- Eine Antwort hat höchstens 16.000 Tokens. Abgeschnittene, leere und abgelehnte Antworten sind Fehler, damit ein Makro nicht mit halbem Text weitermacht.
- **Approval** nimmt keine Tastendrücke an, solange niemand einen Knopf ausgewählt hat. Das Fenster kann mitten beim Tippen aufgehen.
- **Telegram:** Nachrichten, die vor dem Start von KeyFlow kamen, starten nichts. Das Makro bekommt `%telegramText%`, `%telegramSender%` und `%telegramChatId%`. Ohne Trigger fragt KeyFlow bei Telegram nicht nach.
- Debug-Builds lassen sich mit `KEYFLOW_TEST_SERVICES` auf einen nachgebauten Server umlenken. Im Release gibt es das nicht.

### Echter Test mit Claude

In der Release-App, mit einem zeitlich begrenzten Key des Nutzers:

- `claude-opus-5-6` (1,4 s) und `claude-haiku-5-5` (0,7 s) geben den verlangten Text mit Umlauten und `€` genau zurück.
- Template: Text in einem fremden Programm markiert, Strg+Umschalt+Y, nach 2,8 s steht die Erklärung im Fenster.
- Ein falscher Key und ein unbekanntes Modell werden verständlich gemeldet.
- Der Key steht in keiner Datei der App und nicht im Log.

### Aufgabe für den Nutzer: echte Tests

| Test | So geht es | Richtig ist |
|---|---|---|
| ChatGPT | Settings → AI services, Key einfügen. In „Ask AI“ den Dienst ChatGPT wählen | Antwort in der Variable. Die vorgeschlagenen Modellnamen stammen aus der Doku von OpenAI und sind ungetestet |
| Ollama | Ollama starten, `ollama pull llama3.2`, Dienst Ollama wählen | Antwort ohne Internet |
| Telegram-Trigger | Bot bei @BotFather anlegen, Token unter Settings → Telegram, Trigger mit der eigenen Chat-ID anlegen, dem Bot schreiben | Das Makro startet in 1 bis 2 Sekunden. Von einem anderen Konto aus passiert nichts |
| Telegram-Actions | „Send Telegram Message“ an die eigene Chat-ID | Die Nachricht kommt an (TODO #4, nie mit echtem Bot getestet) |

### Offen

- Der Telegram-Token liegt weiter unverschlüsselt in `settings.json`. Die Ablage für die API-Keys könnte ihn mit übernehmen.
- Solange ein Telegram-Trigger an ist, findet „Read Telegram Messages“ keine Nachrichten. Telegram gibt jede Nachricht nur einmal heraus. Der Trigger weist darauf hin.
- In einer Telegram-Gruppe darf jedes Mitglied das Makro starten, geprüft wird nur die Gruppe.
- Programme, die unter demselben Windows-Konto laufen, können die API-Keys entschlüsseln. Davor schützt DPAPI nicht.

### Testausgabe

```
cargo test --workspace       14 (App) + 113 (Engine) passed; 0 failed; 1 ignored (der Action-Test)
Action-Test auf dem Desktop  171 Actions: 108 ok, 0 failed, 48 stub, 15 skipped (74 s)
npx vitest run               15 Dateien, 119 passed
npx tsc --noEmit             0 Fehler
cargo check (Linux)          0 Fehler
Neue Features in der App     23 Prüfungen, 0 failed
Trigger und Not-Aus          22 Prüfungen, 0 failed
App-Prüfung auf dem Desktop  26 Prüfungen, 0 failed
Funktionen auf dem Desktop   23 Prüfungen, 0 failed
Installer und Doppelklick    20 Prüfungen, 0 failed
```

## Abschluss

### Offene Punkte aus allen Etappen

1. Echte Tests mit ChatGPT, Ollama und einem Telegram-Bot, siehe oben.
2. `type_text` tippt in Notepad selten ein falsches Zeichen statt `€`.
3. 43 Actions fehlen und melden das als Fehler, 5 arbeiten nur zum Teil. Die größten Gruppen sind Browser (13) und Bildbearbeitung (11).
4. Der Installer ist nicht signiert, Windows warnt vor einer heruntergeladenen Datei.
5. Im Leerlauf 126 MB und 3 % eines Kerns: Die Trigger-Arten fragen auch dann ab, wenn kein Makro sie benutzt.
6. „Where it runs“ (nur in bestimmten Programmen) wird gespeichert, aber nicht beachtet.
7. Der CI-Workflow lief noch nie, und `feat/tauri` liegt nur auf dieser VM.

### Vorschläge für die nächsten Schritte

1. `feat/tauri` auf den Forgejo-Server schieben. Das ist auch die einzige Sicherung, und Schritt 3 in `SETUP.txt` braucht es.
2. Telegram-Token verschlüsseln und ungenutzte Trigger schlafen legen, beides klein.
3. Browser-Actions (B10) oder den MCP-Server (TODO #14) angehen.

### Commits

- `97dc64a` Stage 1: Baseline build and smoke test on Windows
- `6101e4a` Stage 2: Live triggers, emergency stop, background runs and tests
- `e2763e6` Stage 3a: Port to Tauri 2
- `dd104e2` Stage 3b: Redesign
- `a672306` Stage 4: Automatic action test
- `48231d9` Stage 4: Missing actions report an error
- `ee763bb` Stage 5: Installer and .keyflow files
- `ccef588` Stage 5: Only clean up files from the downloads folder
- Der Commit mit diesem Bericht: „Stage 6: Ask AI, approval, Telegram trigger and setup file“
