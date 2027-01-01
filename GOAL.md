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

- [ ] TODO #7: Setup-Datei für einen frischen PC (alle Voraussetzungen, per Copy-Paste ausführbar)
- [ ] TODO #12: Approval-Node, Makro wartet auf Bestätigen/Ablehnen, mit optionalem Timeout (Timeout = abgelehnt)
- [ ] TODO #18: Ask-AI-Action für Ollama, Claude und ChatGPT, Antwort in eine Variable. API-Keys nicht im Makro, Export oder Log
- [ ] TODO #10: Template, das die Ask-AI-Action nutzt
- [ ] TODO #5: Telegram-Trigger in der Engine (`telegram_message`). Nur erlaubte Chat-IDs dürfen auslösen
- [ ] Offene echte Tests (API-Key, Test-Bot) in `RUN_REPORT.md` als Aufgabe für den Nutzer auflisten
- [ ] Installer aus Etappe 5 neu bauen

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
- [x] Papierkorb beim Import: immer oder nur aus dem Downloads-Ordner? → bei jedem Doppelklick, mit Schalter in der Vorschau (Vorschlag aus Etappe 5, vom Nutzer noch nicht bestätigt)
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
