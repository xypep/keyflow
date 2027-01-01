# KeyFlow – Plan für den autonomen `/goal`-Lauf

> Stand: 2026-12-18 · Ausführung: Mini-PC mit Windows-VM, Claude Code läuft **in** der VM.
> Basis: [`REVIEW.md`](REVIEW.md) · [`INDEX.md`](INDEX.md) · [`ROADMAP.md`](ROADMAP.md) · [`TODO.md`](TODO.md)

## 0. Wie `/goal` funktioniert (relevant für diesen Plan)

- Bedingung wird **inline** übergeben (max. 4.000 Zeichen), **eine Goal pro Session**
- Nach jedem Turn prüft ein separates Modell, ob die Bedingung erfüllt ist
- ⚠️ Der Prüfer **liest keine Dateien und führt nichts aus** – er sieht nur, was Claude im Gespräch ausgibt. Jede Etappe muss ihr Ergebnis deshalb **sichtbar ausgeben** (Testausgabe, Checkliste)
- Turn-Limit als Notbremse in die Bedingung schreiben („…or stop after N turns“)
- Benötigt Claude Code ≥ v2.1.139
- Doku: https://code.claude.com/docs/en/goal.md

**Start (headless, unbeaufsichtigt):**

```powershell
claude -p "/goal <Bedingung aus Abschnitt 6>" --permission-mode auto --output-format stream-json --verbose
```

`--permission-mode auto` nur in der VM verwenden, nie auf dem Haupt-PC.

## 1. VM-Voraussetzungen (vor dem Lauf, manuell)

### VM-Konzept (Stand 2026-12-22)

Claude Code arbeitet in einer eigenen Windows-VM auf dem Mini-PC (Linux-Host, 16 GB RAM). Die VM hat eigene Maus und eigenen Bildschirm: Claude kann Screenshots machen und klicken, ohne den Nutzer zu stören, und umgekehrt.

- [ ] Hypervisor KVM/QEMU, Verwaltung z. B. mit `virt-manager`
- [ ] Startwerte (Schätzung): 4–6 vCPUs, 8 GB RAM, 100 GB Disk. Den anderen Diensten auf dem Mini-PC muss genug RAM bleiben
- [ ] Claude Code **in der angemeldeten Desktop-Sitzung** starten. Über SSH gestartet sieht es den Desktop nicht, Screenshots und Klicks scheitern dann
- [ ] Zuschauen nur über die VM-Konsole (SPICE/VNC). Während des Laufs nicht hineinklicken
- [ ] Feste Auflösung und 100 % Skalierung, damit Koordinaten stimmen
- [ ] Absicherung, weil Claude hier ohne Rückfragen arbeitet:
  - GitHub-Token nur für dieses Repo, `main` per Branch Protection schützen (falls im GitHub-Tarif verfügbar)
  - keine privaten Konten, Passwörter oder freigegebenen Host-Ordner in der VM
  - VM vom restlichen Heimnetz trennen, Internet reicht
- [ ] **Entscheidung offen:** Tiny11 (sparsamer) oder die unten genannten Windows-Versionen. Bei Tiny11 vorher prüfen, ob WebView2 und Windows-OCR vorhanden sind, beides braucht KeyFlow

### Checkliste

- [ ] Windows 11 Enterprise **Evaluation** (90 Tage, offiziell) oder **IoT LTSC**
- [ ] Git, Node LTS, Rust via `rustup` (Toolchain `stable-x86_64-pc-windows-msvc`)
- [ ] Visual Studio Build Tools mit Workload **„Desktop development with C++“** (für Tauri + `msvc`)
- [ ] WebView2 Runtime (bei Windows 11 vorinstalliert)
- [ ] Claude Code installiert + eingeloggt, Version ≥ 2.1.139
- [ ] Repo geklont, Branch `claude/festive-fermi-q9pqfc` ausgecheckt, davon Arbeitsbranch `feat/tauri` erstellen
- [ ] **Auto-Login aktiv, Bildschirmsperre + Energiesparen aus** (sonst scheitern `SendInput`, Screen-Capture, OCR still)
- [ ] VM über die Hypervisor-Konsole laufen lassen – **RDP-Fenster nie minimieren**
- [ ] Testordner `C:\kf-test\` angelegt (einziger Ort für destruktive Datei-Tests)
- [ ] **Snapshot** der VM erstellen → nach dem Lauf jederzeit zurücksetzbar

## 2. Regeln für den Lauf

- Nach jeder Etappe: Commit auf `feat/tauri` mit Etappennummer im Titel, Ergebnis im Gespräch ausgeben
- Kein Push nach `main`, kein Pull Request
- Keine Tests deaktivieren oder löschen, um grün zu werden
- Fehler, die nicht lösbar sind: in `RUN_REPORT.md` dokumentieren und mit nächster Etappe weitermachen, statt im Kreis zu laufen
- Am Ende: `RUN_REPORT.md` mit Status jeder Etappe + Testbericht ausgeben

### Sperrliste – diese Actions NIE ausführen

| Action | Grund |
|---|---|
| `shut_down_computer`, `restart_computer`, `log_out`, `system_sleep`, `sleep_screen` | beendet die VM/den Lauf |
| `quit_all_apps`, `quit_other_apps` | beendet Claude Code selbst |
| `recursive_delete`, `delete_file`, `trash_file` | nur mit Pfaden unter `C:\kf-test\` |
| `empty_recycle_bin` (Template) | nur nach Rückfrage – nicht im Lauf |

### In der VM nicht sinnvoll testbar → als „skipped (VM)“ markieren

- `set_brightness` – kein Monitor mit Backlight
- `set_audio_device`, `toggle_mute`, Media Keys – keine echte Audio-Hardware
- Telegram-Actions – kein Bot-Token in der VM
- `ocr_screen_region` – nur testen, wenn Windows-OCR-Sprachpaket vorhanden

## 3. Etappen

### Etappe 1 – Baseline (aktueller Electron-Stand)

Ziel: Wissen, was **vor** dem Umbau funktioniert.

- [ ] `.cargo/config.toml`: Target auf `x86_64-pc-windows-msvc` umstellen (oder entfernen)
- [ ] `npm ci` → `npm run build:rust:debug` → `npx tsc --noEmit`
- [ ] App per `npm run dev` starten, Engine antwortet auf `ping`
- [ ] Smoke-Test über RPC `execute_macro`: *Set Clipboard Text → Type Text (in Notepad) → Pause → Paste* → Ergebnis per Datei/Clipboard verifizieren
- [ ] Fehlerliste in `RUN_REPORT.md` (Abschnitt „Baseline“)

**Fertig wenn:** Build-Ausgaben + Smoke-Test-Ergebnis im Gespräch ausgegeben.

### Etappe 2 – Fundament

- [ ] Win32-Code per `#[cfg(windows)]` kapseln (aktuell 11 Fehler bei `cargo check` unter Linux: `VK_*`, `MOD_*`)
- [ ] Unit-Tests: Ausdrucks-Parser + Filter (`executor/actions/variables.rs`), Importer (`importKM.ts`, `importPA.ts`, `importKFV1.ts`), NN-Basis (`tensor.rs`, `dense.rs`)
- [ ] Test-Runner fürs Frontend einrichten (z. B. `vitest`)
- [ ] GitHub-Actions-Workflow (`windows-latest`): `tsc`, `cargo check`, `cargo test`, Frontend-Tests

**Bugs aus [`REVIEW.md`](REVIEW.md), vor dem Tauri-Umbau beheben, jeweils mit Test:**

- [ ] B1: Trigger-Bindings zwischen Manager und Listener-Thread teilen (z. B. `Arc<Mutex<…>>` oder Kanal wie in `hotkey.rs`), für alle 6 betroffenen Listener. Test: Binding **nach** `start()` hinzufügen → feuert, entfernen → feuert nicht mehr
- [ ] B2: Trigger bei jeder Änderung am Makro neu anmelden (anlegen, ändern, deaktivieren, löschen, importieren)
- [ ] B3 + B4: Makros in eigenem Thread ausführen, `execute_macro` antwortet sofort, Ende kommt als Event. Test: Prompt-Makro bekommt seine Antwort
- [ ] **Not-Aus:** globaler Hotkey + RPC `cancel_macro`. Cancel-Flag zwischen Actions **und** während Pausen, Schleifen und Prompts prüfen, gehaltene Tasten/Maustasten loslassen. Gilt auch für den NN-Agent
- [ ] B5: Bot-Token auch bei Trigger-Starts mitgeben
- [ ] B7: Variablen zentral vor dem Ausführen einer Action ersetzen, eine einheitliche Schreibweise, alte weiter unterstützen. S5 dabei beachten: Shell-Skripte bekommen Werte als Umgebungsvariablen
- [ ] B8: Shift und Tastaturlayout im Textkürzel-Trigger beachten
- [ ] S3: Parameter nicht mehr vollständig loggen, Token maskieren
- [ ] S4: Prozess samt Kindprozessen beim Timeout beenden

**Fertig wenn:** `cargo test` und Frontend-Tests laufen grün, jeder Punkt oben hat einen Test oder eine Begründung in `RUN_REPORT.md`, Ausgabe im Gespräch.

### Etappe 3 – Umbau auf Tauri 2

- [ ] Tauri 2 einrichten, React/Vite-Frontend übernehmen
- [ ] Rust-Engine von Sidecar-Prozess (JSON über stdin/stdout) zu **Tauri Commands + Events** umbauen
- [ ] `electron/` ersetzen: `main.ts`, `ipc-bridge.ts`, `preload.ts` → `window.keyflow`-API auf Tauri `invoke`/`listen` mappen (Frontend-Code möglichst unverändert lassen)
- [ ] `tray.ts` → Tauri Tray
- [ ] `js-executor.ts` (Execute JavaScript lief in Node) → Ersatz: `rquickjs` oder `boa` (Entscheidung offen, siehe Abschnitt 5)
- [ ] Beim Ersatz mit erledigen (siehe [`REVIEW.md`](REVIEW.md)): B6 `Execute JavaScript` wirklich ausführen, S2 Skripte ohne Zugriff auf Host, Dateien und Netzwerk, B9 Autostart über das Tauri-Plugin
- [ ] B10: Makro-Verwaltung per Action wirklich ausführen (`trigger_macro_by_name`, `cancel_specific_macro`, `cancel_all_macros`, `cancel_other_macros`, `enable_disable_macro`), mit Schutz vor Endlos-Aufrufen
- [ ] TODO #19: Trigger-Läufe im Verlauf protokollieren (Auslöser, Dauer, Fehler), nicht nur manuelle Starts
- [ ] S1: Speicherfehler dem Nutzer sichtbar melden, Snapshots getrennt von den Makros ablegen
- [ ] Persistenz: `localStorage` → JSON-Dateien in `%APPDATA%\KeyFlow\` (mit `schemaVersion`), Migration bestehender Daten
- [ ] Electron-Abhängigkeiten aus `package.json` entfernen
- [ ] **Redesign umsetzen** nach der Design-Vorgabe in `design/` (siehe Abschnitt 5): Theme in `src/styles/theme.ts` ersetzen (aktuell helles macOS-Theme), Komponenten anpassen, Loading Screen mit Start-Animation (To-Do #3)

**Fertig wenn:** Smoke-Test aus Etappe 1 läuft unter Tauri identisch, Screenshots von Loading Screen + Dashboard + Editor im neuen Design erstellt und mit der Vorgabe verglichen, Ausgabe im Gespräch.

### Etappe 4 – Automatischer Action-Test

- [x] Test-Harness: pro Action ein Mini-Makro + Prüfung (Datei-Inhalt, Clipboard, Variable, Fenstertitel)
- [x] Alle Actions außer Sperrliste ausführen
- [x] Alle 7 Trigger-Arten der Engine je einmal echt auslösen, mit einem Trigger, der erst **nach** dem App-Start angelegt wurde
- [x] Not-Aus während einer langen Pause und einer Endlosschleife testen
- [x] Bericht als Tabelle: `action | ok | failed | stub | skipped (VM)` in `RUN_REPORT.md`
- [x] Bekannte Lücken bestätigen: `activate_neural_network` (Engine kennt sie nicht), Telegram-Trigger (Engine kennt ihn nicht), Stubs B10/B11

**Fertig wenn:** Berichtstabelle mit Summenzeile im Gespräch ausgegeben.

### Etappe 5 – Release-Build + `.keyflow`-Verknüpfung

- [x] `tauri build` → NSIS-Installer
- [x] Dateiverknüpfung `.keyflow` (Tauri-Bundle-Config) + Single-Instance-Plugin
- [x] Doppelklick auf `.keyflow` → **Import-Vorschau** (kein Direktimport)
- [x] TODO #20: Import-Vorschau zeigt, was das Makro darf (Skripte, Dateien löschen, Internet, Telegram), auch für verschachtelte Actions und mitgelieferte Makros
- [x] Nach Import: Datei in den Papierkorb – **per Setting abschaltbar**
- [x] Installer in der VM installieren, Testdatei doppelklicken, Ergebnis prüfen

**Fertig wenn:** Installer gebaut, Doppelklick-Test dokumentiert im Gespräch.

### Etappe 6 – Kleine Features

Kommt zuletzt: Scheitert hier etwas, steht die Tauri-Version aus Etappe 5 trotzdem. Keine echten API-Keys oder Bot-Tokens in der VM, Tests laufen gegen einen nachgebauten lokalen Server.

- [x] TODO #7: Setup-Datei für einen frischen PC (alle Voraussetzungen, per Copy-Paste ausführbar)
- [x] TODO #12: Approval-Node, Makro wartet auf Bestätigen/Ablehnen, mit optionalem Timeout (Timeout = abgelehnt)
- [x] TODO #18: Ask-AI-Action für Ollama, Claude und ChatGPT, Antwort in eine Variable. API-Keys nicht im Makro, Export oder Log
- [x] TODO #10: Template, das die Ask-AI-Action nutzt
- [x] TODO #5: Telegram-Trigger in der Engine (`telegram_message`). Nur erlaubte Chat-IDs dürfen auslösen
- [x] Offene echte Tests (API-Key, Test-Bot) in `RUN_REPORT.md` als Aufgabe für den Nutzer auflisten
- [x] Installer aus Etappe 5 neu bauen

**Fertig wenn:** Tests für jeden Punkt grün, Installer neu gebaut, Ausgabe im Gespräch.

## 4. Abschlussbericht `RUN_REPORT.md`

- Status pro Etappe (✅ / 🟡 / ❌) mit Kurzbegründung
- Action-Testtabelle (Etappe 4)
- Offene Bugs + Vorschläge für nächste Schritte
- Commit-Liste

## 5. Vor dem Lauf zu entscheiden

- [ ] **Redesign liefern** (Pflicht vor dem Lauf) – in `design/` ablegen:
  - Farben, Schriften, Abstände, Radien als **exakte Werte** (Design-Tokens), nicht nur als Screenshot
  - Screens: Loading Screen, Dashboard, Makro-Editor, Settings (mind. diese)
  - Assets: Logos (hell/dunkel/transparent), Icons, ggf. Lade-Animation
  - Lehre aus dem alten Versuch (`2026-03-28_KeyFlow-dashboard-mockup-design/`): Nachbau nach Screenshots war ungenau → exakte Werte bzw. Code-Export aus dem Design-Tool mitgeben

- [ ] JS-Engine für `Execute JavaScript`: `rquickjs` (schnell, ES2023) oder `boa` (reines Rust, langsamer)
- [x] Papierkorb beim Import: immer oder nur aus dem Downloads-Ordner? → nur aus dem Downloads-Ordner (Entscheidung 2027-01-01), mit Schalter in der Vorschau
- [ ] Endung bleibt `.keyflow` (Empfehlung) – bestätigen

## 6. `/goal`-Bedingungen

### Variante A – alles in einem Lauf

```text
Follow GOAL.md in the repo on branch feat/tauri. Work through stages 1-6 in order, committing after each stage. The goal is met when you have printed in this conversation: (1) the final RUN_REPORT.md content showing a status for every stage 1-6, (2) the output of `cargo test` and the frontend test command from the final commit, and (3) `git status` showing a clean tree on feat/tauri. Never run actions on the GOAL.md block list, never push to main, never disable tests. A stage that cannot be completed is marked failed in RUN_REPORT.md with a reason instead of being retried forever. Or stop after 150 turns.
```

### Variante B – eine Etappe pro Session (empfohlen bei Problemen)

```text
Follow GOAL.md stage <N> on branch feat/tauri. The goal is met when the stage's "Fertig wenn" check output is printed in this conversation and the stage is committed with a clean `git status`. Respect the block list, never push to main, never disable tests. Or stop after 40 turns.
```

Für Etappe 2 und 3 das Limit höher setzen (z. B. 80 Turns), sie sind deutlich größer als die anderen.

Variante B ist robuster: ein Fehler in Etappe 3 blockiert nicht den ganzen Lauf, und nach jeder Etappe kann ein VM-Snapshot gesetzt werden.

---

# Lauf 2 – MCP-Server, Obsidian-Plugin, Mauspfad, Auto-Update (Etappen 7–13)

> Stand: 2027-01-01 · Basis: Ergebnis von Lauf 1 in [`RUN_REPORT.md`](RUN_REPORT.md) (Etappen 1–5 ✅, 6 🟡)
> Regeln, Sperrliste und „skipped (VM)“ aus Abschnitt 2 gelten weiter. Arbeitsbranch bleibt `feat/tauri`.
> Die fehlenden Actions (Bildbearbeitung B11, Browser B10, Named Clipboard direkt, Delete Past Clipboard, Eject Disk …) kommen **erst in Lauf 3**, damit dieser Block nicht zu groß wird.

## 7.0 Vor dem Lauf

- [ ] In der VM: `git checkout feat/tauri` → `git pull origin claude/festive-fermi-q9pqfc` (holt diesen Plan, reiner Fast-Forward)
- [ ] VM-Snapshot erstellen
- [ ] Optional: befristeten Anthropic-API-Key **nur als Umgebungsvariable** `ANTHROPIC_API_KEY` setzen, nie in eine Datei oder einen Commit. Wird nur für den Ask-AI-Regressionstest gebraucht. Für die MCP-Tests ist kein Key nötig: Claude Code in der VM ist selbst der MCP-Client
- [ ] Obsidian in der VM installieren und einen Test-Vault unter `C:\kf-test\vault\` anlegen (für Etappe 10)

## 7.1 Entscheidungen (2027-01-01)

| Thema | Entscheidung |
|---|---|
| ChatGPT in Ask AI | bleibt drin, im UI als „untested“ markiert, kein Test |
| MCP-Umfang | Makros **und** NN-Agent |
| MCP-Transport | HTTP nur auf `127.0.0.1`, mit Token |
| `run_macro` über MCP | Schalter „Run Macro via MCP“ (Standard aus, nur in der GUI änderbar) **plus** Bestätigungsdialog bei jedem Start |
| Obsidian | wird ein **Plugin in KeyFlow** (optional, an/aus), kein Obsidian-Community-Plugin |
| Plugin-System | nur **eingebaute** Plugins (im Code, an/aus schaltbar). Fremde Plugins nachladen: später, wegen Sicherheit |
| Mauspfad | glatter Pfad nur für **direkt aufeinanderfolgende** Mausbewegungen, Pause oder andere Action beendet ihn. Standard bleibt *Instant* |

## 7.2 Etappen

### Etappe 7 – Aufräumen · **S**

- [ ] `engine_tests::keys_can_be_set_but_not_read` nur unter Windows ausführen (`#[cfg(windows)]`), unter Linux schlägt er heute fehl
- [ ] Telegram-Bot-Token aus `settings.json` in die DPAPI-Ablage (`rust-engine/src/secrets.rs`) umziehen, bestehende Tokens beim Start migrieren und aus `settings.json` löschen
- [ ] Trigger-Arten ohne angemeldetes Makro schlafen lassen (kein Abfragen). Leerlauf vorher/nachher messen (RAM, CPU), Ziel: deutlich unter den heutigen 3 % eines Kerns
- [ ] Rust-Warnungen beheben (aktuell ~40 unter Windows), keine `#[allow]`-Pauschallösungen
- [ ] `npm audit`: nur Fixes ohne Breaking Changes einspielen, den Rest mit Begründung in `RUN_REPORT.md`
- [ ] ChatGPT im Ask-AI-Dialog als „untested“ kennzeichnen

**Fertig wenn:** `cargo test --workspace` und `npx vitest run` grün, Leerlauf-Messung vorher/nachher ausgegeben, Warnungszahl vorher/nachher ausgegeben.

### Etappe 8 – MCP-Server: Makros + KF 101 · **L**

Grundlage: [`TODO.md`](TODO.md) Abschnitt 4.

- [ ] MCP-Server im Tauri-Backend mit dem offiziellen Rust-SDK `rmcp`, Transport Streamable HTTP, **nur** `127.0.0.1`, fester Standard-Port (in Settings änderbar)
- [ ] Auth: zufälliges Token, in Settings anzeigen/kopieren/neu erzeugen, in der DPAPI-Ablage speichern
- [ ] Settings-Bereich „MCP“: Server an/aus, Port, Token, Verbindungsanleitung für Claude Code und Claude Desktop zum Kopieren
- [ ] Tools: `list_macros`, `get_macro`, `create_macro`, `update_macro`, `delete_macro`, `list_action_types` (mit Parameter-Schema), `list_templates`, `create_from_template`, `run_macro`, `get_run_log`
- [ ] Jede Änderung per MCP erscheint sofort in der offenen App und läuft durch dieselbe Validierung wie der Editor. Ungültige Makros werden mit verständlichem Fehler abgelehnt
- [ ] **Sicherheit `run_macro`:**
  - [ ] Schalter „Run Macro via MCP“, Standard **aus**. Es gibt **kein** MCP-Tool, das ihn ändert
  - [ ] Bei jedem Start ein Dialog „Claude möchte Makro X starten“ mit Rechte-Übersicht (`src/models/permissions.ts`) und Bestätigen/Ablehnen. Zeitablauf = abgelehnt (wie die Approval-Action)
  - [ ] Manipulationsschutz: wird die Settings-Datei außerhalb der GUI geändert (Prüfsumme), ist MCP-Ausführung gesperrt, bis der Nutzer in der GUI bestätigt
  - [ ] Sperrliste gefährlicher Actions gilt auch für MCP
  - [ ] Not-Aus (Strg+Alt+F12) beendet auch per MCP gestartete Makros
- [ ] **KF 101 für die KI:**
  - [ ] Server Instructions (10–20 Zeilen): was KeyFlow ist, Regeln („erst `list_action_types`“, „Makros nie ohne Rückfrage an den Nutzer starten“)
  - [ ] Resources: `kf://docs/101` (Makro, Action, Trigger, Variable `%name%`, 3 komplette Beispiele), `kf://docs/actions` (Katalog), `kf://docs/graph-schema`
  - [ ] Tool `get_guide(topic)` mit denselben Inhalten
  - [ ] Prompts: „Neues Makro bauen“, „Makro aus Template anpassen“
  - [ ] KF 101 als Markdown unter `docs/kf101/` ablegen (wird in Etappe 10 für das Obsidian-Tutorial wiederverwendet)
- [ ] **Test Ende-zu-Ende:** Claude Code in der VM verbindet sich per `claude mcp add` (HTTP + Token, Syntax in der Claude-Code-Doku prüfen). Eine frische Session (`claude -p`) baut aus einer Textbeschreibung ein Makro (z. B. „Datei in `C:\kf-test\` anlegen und Text hineinschreiben“), startet es, der Dialog wird bestätigt, das Ergebnis wird geprüft
- [ ] Negativtests: falsches Token, Schalter aus, Dialog abgelehnt, Zeitablauf, Sperrlisten-Action, manipulierte Settings-Datei – alles wird abgelehnt und verständlich gemeldet

**Fertig wenn:** Ende-zu-Ende-Test und alle Negativtests bestanden und ausgegeben, Tests grün.

### Etappe 9 – MCP-Server: NN-Agent · **M**

Grundlage: [`NN_AGENT_PLAN.md`](NN_AGENT_PLAN.md), [`NEURAL_NETWORK_AGENT_SPEC.md`](NEURAL_NETWORK_AGENT_SPEC.md).

- [ ] Vorher **B0 aus `NN_AGENT_PLAN.md`** erledigen (Belohnung reparieren, `start_agent` lehnt bei laufendem Training ab), sonst trainiert die KI auf kaputten Belohnungen
- [ ] Tools: `list_node_types` (mit Ports und Parametern), `create_agent_graph`, `update_agent_graph`, `validate_graph`, `start_training`, `pause_training`, `resume_training`, `reset_training`, `get_metrics`, `save_weights`, `load_weights`, `list_agent_templates`
- [ ] `validate_graph` nutzt denselben Graph-Compiler wie die Engine und meldet Fehler pro Node/Port
- [ ] `start_training` steht unter demselben Schutz wie `run_macro` (Schalter + Dialog), weil ein Agent Maus und Tastatur steuert. Ausnahme ohne Dialog: Graphen ohne Action-Nodes (z. B. XOR)
- [ ] KF 101 um NN-Teil ergänzen: Aufbau eines Graphen, Port-Typen, Beispiel XOR
- [ ] **Test:** eine frische Claude-Session baut per MCP das XOR-Netz aus einer Beschreibung, validiert, trainiert und liest Metriken. Spec-Meilenstein: konvergiert in < 1000 Epochen
- [ ] Not-Aus beendet ein per MCP gestartetes Training

**Fertig wenn:** XOR per MCP gebaut und konvergiert, Metriken ausgegeben, Tests grün.

### Etappe 10 – Plugin-System + Obsidian-Plugin · **M**

- [ ] Eingebautes Plugin-System: ein Plugin hat `id`, Name, Beschreibung, eigene Action-Typen, eigenen Settings-Bereich und eine eigene Kategorie im Action-Picker. In Settings → Plugins an/aus
- [ ] Ist ein Plugin aus, verschwinden seine Actions aus dem Picker. Makros, die sie nutzen, zeigen einen klaren Hinweis statt abzustürzen
- [ ] **Obsidian-Plugin** (erstes Plugin):
  - [ ] Settings: Vault-Ordner per Ordner-Dialog wählen, prüfen, dass ein `.obsidian`-Ordner darin liegt
  - [ ] Actions: Create Note, Append to Note, Prepend to Note, Read Note (in Variable), Search Notes (Text/Tag), Open Note (über `obsidian://`), Move Note to Folder, Add/Remove Tags (Frontmatter), Create Folder, Append to Daily Note
  - [ ] Pfade nur innerhalb des gewählten Vaults (kein `..`), damit ein fremdes Makro nicht woanders schreibt
  - [ ] Actions auch im MCP-Katalog (`list_action_types`) und in der Rechte-Übersicht („schreibt in deinen Obsidian-Vault“)
- [ ] **Template „KeyFlow Tutorial in Obsidian“** (TODO #11): legt das KF 101 aus `docs/kf101/` als verlinkte Notizen im Vault an
- [ ] Tests gegen den Test-Vault `C:\kf-test\vault\`

**Fertig wenn:** alle Obsidian-Actions und das Template gegen den Test-Vault geprüft, Plugin an/aus geprüft, Tests grün.

### Etappe 11 – Eingabe: Mauspfad + Hotkey-Konflikte · **M**

#### 11a – Mausbewegung mit Geschwindigkeit und Pfad

Grundlage: [`TODO.md`](TODO.md) Abschnitt 5.

- [ ] `move_click_mouse` bekommt `speed` (*Instant* = Standard, *Fast*, *Natural* oder Dauer in ms) und `smoothPath` (an/aus), optional `jitter`
- [ ] Engine (`rust-engine/src/input/mouse.rs`): Zwischenschritte per `SendInput` alle 5–10 ms, linear oder Catmull-Rom/Bezier
- [ ] `smoothPath` verbindet nur **direkt aufeinanderfolgende** Mausbewegungen
- [ ] Not-Aus bricht eine laufende Bewegung sofort ab
- [ ] Editor: Felder „Speed“ und „Smooth path“ in den Properties, kleine Vorschau des Pfads bei mehreren Mausbewegungen in Folge
- [ ] Bestehende Makros verhalten sich unverändert (Test)

#### 11b – Prüfen, ob ein Hotkey schon belegt ist (TODO #22)

Beim Aufnehmen eines Hotkeys im Trigger-Editor (und bei `create_macro`/`update_macro` über MCP) prüfen und anzeigen, **wer** die Kombination schon nutzt:

| Quelle | Wie prüfen | Anzeige |
|---|---|---|
| Eigene Makros + Not-Aus (Strg+Alt+F12) | interne Liste | „Already used by macro *X*“ |
| Andere Programme (Discord, OBS, PowerToys …) | Test-Registrierung mit `RegisterHotKey`, sofort wieder `UnregisterHotKey`. Fehler `ERROR_HOTKEY_ALREADY_REGISTERED` = belegt | „Already used by another app“ (welche, lässt sich nicht ermitteln) |
| Windows-eigene (Win+E, Win+R, Win+D, Win+V, Win+Shift+S, Alt+Tab …) | feste Liste im Code mit Beschreibung | „Windows shortcut: *File Explorer*“ |
| Deaktivierte Win-Hotkeys | Registry `HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced`, Wert `DisabledHotkeys` (nur vorhanden, wenn gesetzt; Buchstaben-Liste) | deaktivierte aus der Windows-Liste oben herausnehmen |
| Verknüpfungs-Hotkeys | `.lnk`-Dateien auf dem Desktop und im Startmenü (Benutzer + Alle Benutzer) per `IShellLink::GetHotkey` lesen | „Used by shortcut *Name.lnk*“ |

- [ ] **Nicht überschreibbar → blockieren:** Strg+Alt+Entf, Win+L (Windows lässt das nicht zu)
- [ ] Alles andere → **Warnung** mit Button **„Use anyway“**
- [ ] ⚠️ „Use anyway“ muss auch **wirklich funktionieren**: Hat ein anderes Programm den Hotkey per `RegisterHotKey` belegt, schlägt KeyFlows eigene Anmeldung ebenfalls fehl und der Trigger würde nie feuern. Dann stattdessen über den Low-Level-Tastatur-Hook (`WH_KEYBOARD_LL`, wie beim Textkürzel-Trigger) auslösen. Gleiches für Windows- und `.lnk`-Kürzel
  - Auswahl im Dialog: **„KeyFlow only“** (Standard, Tastendruck wird abgefangen) oder **„Both“** (anderes Programm bekommt ihn auch)
  - Der Trigger zeigt danach dauerhaft ein kleines Warnsymbol mit der Konfliktquelle, damit man später noch sieht, warum
  - Test: Test-App belegt einen Hotkey, „Use anyway“ mit „KeyFlow only“ → nur das Makro läuft; mit „Both“ → beide reagieren
- [ ] Grenzen in der UI ehrlich nennen: Programme mit eigenem Tastatur-Hook (manche Spiele, AutoHotkey) und Kürzel innerhalb einzelner Programme (z. B. Strg+S im Editor) lassen sich nicht erkennen
- [ ] Prüfung schnell halten: `.lnk`-Scan beim Start im Hintergrund, Ergebnis zwischenspeichern
- [ ] Tests: eigener Konflikt, Test-App registriert einen Hotkey → erkannt, `.lnk` mit Hotkey in `C:\kf-test\` bzw. im Startmenü → erkannt, `DisabledHotkeys` gesetzt → Win-Kürzel gilt als frei

**Fertig wenn:** Mausbewegung in der VM gemessen (Zwischenpositionen, Dauer), alle fünf Hotkey-Quellen mit je einem Test erkannt, Tests grün.

### Etappe 12 – Auto-Update mit Rollback · **M**

**Ansatz (entschieden 2027-01-01):** offizielles `tauri-plugin-updater` für Prüfen, Laden und Signatur-Check **plus** eigener kleiner Updater-Prozess für Backup, Health-Check und Rollback. Vor dem Coden kurz gegenprüfen, ob Velopack das einfacher löst, und Vor-/Nachteile in `RUN_REPORT.md` festhalten (Ausgangslage: Velopack ersetzt Tauris Installer → `.keyflow`-Verknüpfung müsste neu gelöst werden).

**Zentrale Config-Datei:**
- [ ] `%APPDATA%\KeyFlow\config.toml` als „Main-Datei“ für Variablen, die man von Hand ändert (TOML, weil Kommentare möglich sind). Vorlage mit Erklärungen als `config.default.toml` im Repo, wird beim ersten Start kopiert
- [ ] Update-Einstellungen darin, z. B.:
  ```toml
  [update]
  check_on_start = true
  # "github", "forgejo" oder "forgejo_then_github"
  source = "forgejo_then_github"
  github_repo = "xypep/keyflow"
  forgejo_url = "http://<mini-pc>:3000"
  forgejo_repo = "xypep/keyflow"
  timeout_seconds = 5
  ```
- [ ] Forgejo-Token (falls das Repo privat ist) **nicht** in `config.toml`, sondern in der DPAPI-Ablage
- [ ] Ungültige Config: Standardwerte nutzen, Fehler ins Log, App startet trotzdem

**1. Update-Check**
- [ ] Beim App-Start einmal im Hintergrund prüfen (blockiert den Start nicht), Quelle laut `config.toml`
- [ ] Forgejo/GitHub nicht erreichbar oder Zeitlimit: **still überspringen**, nichts anzeigen, nur ins Log. Bei `forgejo_then_github` dann GitHub versuchen
- [ ] Nur bei neuerer Version ein Hinweis mit Button „Update now“

**2. Update**
- [ ] Release-Asset laden, **Signatur prüfen** (Tauri-Updater, Ed25519) und zusätzlich SHA-256. Privater Signaturschlüssel nur als Umgebungsvariable beim Build, nie im Repo
- [ ] Separater Updater-Prozess: App beenden, alte Version + Settings in Backup-Ordner, neue Version einsetzen, starten. User-Settings und `config.toml` nie überschreiben

**3. Health-Check**
- [ ] Neue Version meldet dem Updater nach erfolgreichem Start „OK“
- [ ] OK: Backup und temporäre Dateien löschen
- [ ] Absturz oder keine Meldung innerhalb von 30 s: Rollback

**4. Rollback**
- [ ] Neue Version beenden und entfernen, alte Version samt Settings wiederherstellen und starten
- [ ] Fehlgeschlagene Version merken und nicht erneut anbieten
- [ ] Fehler in `%APPDATA%\KeyFlow\logs\update.log`

**5. UI-Texte (Englisch)**
- [ ] Erfolg: „Updated to version X.“
- [ ] Fehler: „Update to X failed. Version Y was restored.“

**Tests** (gegen einen **nachgebauten Release-Server in der VM**, weil die VM vom Heimnetz getrennt ist):
- [ ] Erfolgreiches Update von Version N auf N+1, Settings und `config.toml` bleiben erhalten
- [ ] Kaputte Version 1: stürzt beim Start ab → Rollback nachgewiesen
- [ ] Kaputte Version 2: startet, meldet aber nie „OK“ → Rollback nach 30 s nachgewiesen
- [ ] Manipulierter Download (falsche Signatur bzw. Prüfsumme) → wird nicht installiert
- [ ] Server aus / nicht erreichbar → keine Meldung, App startet normal, Eintrag im Log
- [ ] `forgejo_then_github`: Forgejo aus → GitHub-Quelle wird genutzt
- [ ] Fehlgeschlagene Version wird beim nächsten Start nicht erneut angeboten

**Fertig wenn:** alle Tests oben bestanden und ausgegeben, insbesondere beide Rollback-Fälle mit Log-Auszug.

### Etappe 13 – Release + Abschluss · **S**

- [ ] Installer neu bauen, in der VM installieren, Update über die alte Version prüfen
- [ ] Automatischen Action-Test aus Etappe 4 wiederholen (Regression), inkl. Obsidian-Actions
- [ ] MCP nach Installation prüfen: Server startet, Token bleibt erhalten, Schalter ist standardmäßig aus
- [ ] `RUN_REPORT.md` um Lauf 2 ergänzen, `TODO.md`/`INDEX.md` aktualisieren
- [ ] `feat/tauri` nach GitHub pushen: `git push github feat/tauri` (nie `main`)

**Fertig wenn:** Installer getestet, Regression ohne neue Fehler, Bericht ausgegeben, Push erfolgt.

## 7.3 `/goal`-Bedingung für Lauf 2

```text
Follow GOAL.md section "Lauf 2" on branch feat/tauri. Work through stages 7-13 in order, committing after each stage with the stage number in the title. The goal is met when you have printed in this conversation: (1) the RUN_REPORT.md section for Lauf 2 showing a status for every stage 7-13, (2) the output of `cargo test --workspace` and `npx vitest run` from the final commit, (3) the end-to-end MCP test results from stages 8 and 9 and both rollback tests from stage 12, and (4) `git status` showing a clean tree and the successful push of feat/tauri to the github remote. Never run actions on the GOAL.md block list, never push to main, never disable tests, never write API keys or tokens into files or commits. A stage that cannot be completed is marked failed in RUN_REPORT.md with a reason instead of being retried forever. Or stop after 200 turns.
```

Bei Problemen wieder Variante B (eine Etappe pro Session), Etappe 8 mit 80 Turns.
