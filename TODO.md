# KeyFlow – To-Do & Notizen

> Stand: 2026-12-18 · Abgleich der eigenen Obsidian-Notizen („To Do“, „Key Stroke“) mit dem Code.
> Projekt hieß früher **KeyStroke**, Start laut Notiz: 2025-10-29.

## 1. To-Do-Liste (aus Obsidian)

| # | To-Do | Status | Befund im Code |
|---|---|---|---|
| 1 | Obsidian-Node + Vault-Ordner in Settings auswählbar | ❌ | „Obsidian“ kommt im Code nicht vor |
| 2 | Export nach Keyboard Maestro | ✅ | `src/services/kmExportService.ts` |
| 3 | Starke Start-Animation (befriedigend, bleibt im Kopf) | ❌ | kein Splash/Intro vorhanden. Alte Idee (März 2026): Checkliste der Startschritte schiebt sich nach oben, max. 3 sichtbar – siehe `2026-03-28_KeyFlow-dashboard-mockup-design/mockups/widget_05_*`. Kommt mit dem Redesign |
| 4 | Telegram funktioniert nicht + bessere Bot-Anleitung | 🟡 | 6 Actions gebaut (PowerShell `Invoke-RestMethod`), Fehlerursache unbekannt – auf Windows testen |
| 5 | Trigger für Telegram-Bot | 🟡 | UI vorhanden (`TriggerConfig.tsx`), Engine (`triggers/manager.rs`) kennt `telegram_message` nicht → feuert nie |
| 6 | Start-App als `.exe` (Startmenü/Taskleiste anheftbar) | ❌ | `electron-builder` installiert, aber keine Build-Config; Rust-Engine wird nicht mitgepackt |
| 7 | Setup-`.txt` für frischen PC (alles per Copy-Paste in CMD) | ❌ | fehlt |
| 8 | Favoriten + Kategorie-Seitenleiste für Actions | ✅ | `ActionPicker.tsx` |
| 9 | Mehr Templates | 🟡 | 16 Makro-Templates (Text, Files, Windows, Productivity, System) + NN-Agent-Templates |
| 10 | Template für AI | ❌ | offen: LLM-Makro (HTTP an ChatGPT/Claude) oder NN-Agent? |
| 11 | Obsidian-Template mit Tutorial für „alles“ | ❌ | fehlt |
| 12 | Einfache Approval-Node (Nutzer muss bestätigen) | 🟡 | keine eigene Action; `Alert Dialog` (OK/Cancel) und `Prompt for User Input` kommen nah ran |
| 13 | **NEU:** Doppelklick auf Export-Datei → KeyFlow öffnet + importiert | ❌ | siehe Abschnitt 3 |
| 14 | **NEU:** MCP-Server (KeyFlow per KI steuerbar) | ❌ | siehe Abschnitt 4 |
| 15 | **NEU:** Mausbewegung mit einstellbarer Geschwindigkeit + Pfad | ❌ | `move_click_mouse` springt heute direkt ans Ziel (`rust-engine/src/input/mouse.rs`, `MOUSEEVENTF_ABSOLUTE`) – siehe Abschnitt 5 |
| 16 | **NEU:** Not-Aus-Hotkey, stoppt jedes Makro sofort | ✅ | `rust-engine/src/emergency.rs`, Strg+Alt+F12 |
| 17 | **NEU:** Variablen in jedem Textfeld, eine Schreibweise | ✅ | `rust-engine/src/executor/template.rs`, `%name%` |
| 18 | **NEU:** Ask-AI-Action (Ollama, Claude, ChatGPT) | ❌ | eingeplant in GOAL.md Etappe 6, siehe Abschnitt 6 |
| 19 | **NEU:** Verlauf auch für Trigger-Läufe | ✅ | Dashboard zeigt Auslöser, Dauer und Fehler (`ExecutionLog.tsx`) |
| 20 | **NEU:** Rechte-Übersicht beim Import | ❌ | eingeplant in GOAL.md Etappe 5, siehe Abschnitt 6 |

## 2. Geplante Actions (Windows) – was noch fehlt

Plan: 72 Actions (ohne macOS-only: AppleScript, Swift, Automator). Im Code: 168 – Plan weit übertroffen.

| Action | Status | Hinweis |
|---|---|---|
| Delete Past Clipboard | ❌ | fehlt |
| Eject Disk | ❌ | fehlt |
| Apply Macros to Text | ❌ | `Filter Variable` kommt nah ran |
| Copy to Named Clipboard | 🟡 | nur zweistufig: Copy + `Save to Named Clipboard` |
| Paste from Named Clipboard | 🟡 | nur zweistufig: `Restore Named Clipboard` + Paste |
| Apply Style to Clipboard | 🟡 | in UI, Engine-Stub |
| Execute Macro | 🟡 | in UI, Engine-Stub (keine Macro-Registry) |

Zusätzlich Stubs außerhalb des Plans: 13 Browser-Actions (B10), 11 Image-Manipulation-Actions (B11), siehe `INDEX.md`.

## 3. Idee: Export-Datei per Doppelklick importieren (wie `.osu`)

**Ziel:** Datei z. B. im Downloads-Ordner anklicken → KeyFlow öffnet sich → Makro wird automatisch importiert → Datei wandert in den Papierkorb.

**Was es schon gibt:**
- Eigenes Exportformat **`.keyflow`** (ZIP mit `macro.json`, `manifest.json`, `dependencies/`) – `src/services/exportService.ts`
- Import-Vorschau: `src/components/common/KeyflowImportPreview.tsx`

**Was fehlt:**
- [ ] Dateiendung in Windows registrieren (`electron-builder` → `fileAssociations`, Icon, Beschreibung)
- [ ] Electron: Dateipfad aus `process.argv` lesen (Kaltstart)
- [ ] Electron: `app.requestSingleInstanceLock()` + `second-instance`-Event (KeyFlow läuft schon → bestehendes Fenster nutzt die Datei)
- [ ] Datei an den Renderer schicken → Import-Vorschau öffnen (✅ entschieden: **immer erst Vorschau**, Import nur per Klick auf „Importieren“)
- [ ] Nach erfolgreichem Import: Datei per `shell.trashItem()` in den Papierkorb (nicht endgültig löschen)
- [ ] Setting: „Importierte Dateien in den Papierkorb verschieben“ (✅ entschieden: **abschaltbar**)

**Entscheidungen (2026-12-18):**
- ✅ Vorschau vor dem Import (Sicherheit: fremde Makros können Shell-Skripte ausführen)
- ✅ Papierkorb-Verhalten per Setting abschaltbar

**Offene Punkte:**
- Endung: `.keyflow` beibehalten (eindeutig, schon im Code) oder kürzer? `.kf` ist bereits belegt (Gamebryo-Animationsdateien, z. B. Skyrim/Oblivion-Modding) → Konfliktgefahr
- Nur in den Papierkorb, wenn die Datei im Downloads-Ordner liegt – oder immer?
- Voraussetzung: To-Do #6 (`.exe`-Build), da Dateizuordnung erst mit installierter App funktioniert

## 4. Idee: MCP-Server (KeyFlow per KI steuerbar)

**Ziel:** Makros und NN-Graphen nicht nur manuell im Editor bauen, sondern auch per KI (Claude o. ä.) über MCP – beide Wege nutzen dasselbe JSON-Format.

**Entscheidungen (2026-12-18):**
- ✅ Transport: lokaler HTTP-Server, nur `localhost`
- ✅ Setting **„Run Macro via MCP“ (an/aus)** – darf von der KI **nicht** geändert werden (nicht als MCP-Tool verfügbar, nur in der GUI umschaltbar)

**Tools (Skizze):**
- Makros: `list_macros`, `get_macro`, `create_macro`, `update_macro`, `run_macro`, `list_action_types`
- NN-Agent: `list_node_types`, `create_agent_graph`, `validate_graph`, `start_training`, `pause_training`, `get_metrics`, `save_weights`
- Allgemein: `list_templates`, `get_run_log`

**Umsetzung:**
- [ ] Rust-SDK `rmcp` im Tauri-Backend
- [ ] Auth-Token für den localhost-Port
- [ ] Setting „Run Macro via MCP“ (Standard: aus)
- [ ] Schutz gegen Umgehung: Setting-Datei könnte von einer KI mit Datei-/Shell-Zugriff direkt editiert werden → Änderungen außerhalb der GUI erkennen (z. B. Signatur/Prüfsumme) und beim nächsten Start bestätigen lassen
- [ ] Sperrliste gefährlicher Actions gilt auch für MCP
- [ ] Optional: Bestätigungs-Dialog pro `run_macro` (verknüpft mit To-Do #12 Approval-Node)

**KF 101 – Wissen für die KI mitliefern:**
- [ ] **Server Instructions** (kurz, 10–20 Zeilen): was KeyFlow ist + Regeln, z. B. „vor dem Bauen `list_action_types` aufrufen“, „erst `validate_graph`, dann `start_training`“
- [ ] **Resources**: `kf://docs/101` (Grundbegriffe: Makro, Action, Trigger, Variable; NN-Graph-Aufbau; 2–3 komplette Beispiele), Action-Katalog, Graph-Schema
- [ ] **Tool `get_guide(topic)`**: dieselben Inhalte als Tool – für Clients ohne gute Resource-Unterstützung
- [ ] **Prompts**: fertige Abläufe, z. B. „Neues Makro bauen“, „NN-Agent aus Template erstellen“
- [ ] Optional: zusätzlich als **Claude-Code-Plugin** (Skill + MCP-Server gebündelt)
- Synergie: KF 101 dient auch als Basis für das Obsidian-Tutorial-Template (To-Do #11) – einmal schreiben, zweimal nutzen

**Zeitpunkt:** nach dem Tauri-Umbau (GOAL.md Etappe 3). Makro-Teil zuerst, NN-Teil mit Track B.

## 5. Idee: Mausbewegung mit Geschwindigkeit und Pfad

Stand 2026-12-19, aus dem Redesign-Review.

**Heute:** Die Action `move_click_mouse` (Move and Click Mouse) setzt den Cursor in einem Schritt auf die Zielkoordinate. Es gibt keine sichtbare Bewegung und keine Geschwindigkeit.

**Gewünscht:**
- **Geschwindigkeit einstellbar:** pro Action, z. B. *Instant* (wie heute), *Schnell* oder *Natürlich*, oder als Dauer in ms bzw. in px/s.
- **Pfad zwischen Punkten (abschaltbar):**
  - Folgen mehrere Mausbewegungen aufeinander, z. B. (0,0) → (1000,0) → (1000,1000), kennt die App alle Punkte.
  - Daraus kann sie einen Pfad rendern: eine Linie oder eine geglättete Kurve durch die Punkte, auf Wunsch mit leichter Zufallsabweichung, damit es menschlich wirkt.
  - Der Nutzer schaltet das ein oder aus. Aus bedeutet: jeder Punkt wird wie heute direkt angesprungen.
- **Im Editor (Redesign):**
  - In den Properties der Maus-Action stehen ein Feld „Speed“ und ein Schalter „Smooth path“.
  - Bei mehreren aufeinanderfolgenden Mausbewegungen zeigt eine kleine Vorschau die Punkte und den berechneten Pfad.

**Umsetzung (Engine):**
- In `rust-engine/src/input/mouse.rs` statt eines Sprungs eine Folge von Zwischenschritten senden (`SendInput`, z. B. alle 5–10 ms), interpoliert linear oder mit Bezier/Catmull-Rom über die Folge der Punkte.
- Neue Parameter in `MoveClickMouseParams` (`src/models/action.ts`): `speed`, `smoothPath: boolean`, optional `jitter`.
- Der Default bleibt *Instant*, damit bestehende Makros sich gleich verhalten.

**Offen:**
- Gilt der Pfad nur für direkt aufeinanderfolgende Mausbewegungen, oder auch über Pausen/andere Actions hinweg?
- Soll der Recorder echte Bewegungen als Pfad aufzeichnen?

## 6. Feature-Ideen aus dem Code-Review

Stand 2026-12-22, Details zu den Befunden in [`REVIEW.md`](REVIEW.md). Alle sind im `/goal`-Lauf eingeplant.

- **Ask-AI-Action (#18):** Text an Ollama, Claude oder ChatGPT schicken, Antwort in eine Variable schreiben. Erledigt das AI-Template (#10) mit. API-Keys nicht im Makro oder Export speichern.
- **Verlauf für Trigger-Läufe (#19):** Das Dashboard protokolliert bisher nur manuelle Starts (`logExecution` in `Editor.tsx`). Trigger-Läufe mit Auslöser, Dauer und Fehler ergänzen.
- **Rechte-Übersicht beim Import (#20):** Die Import-Vorschau zeigt, was ein Makro darf, z. B. „führt Skripte aus, löscht Dateien, greift aufs Internet zu“. Passt zu #13.

**Etappe 6 in GOAL.md:** Setup-Datei (#7), Approval-Node (#12), Ask-AI-Action (#18) mit Template (#10), Telegram-Trigger (#5). Echte Tests mit API-Key und Test-Bot macht der Nutzer danach.
