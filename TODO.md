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
