# KeyFlow – Roadmap

> Stand: 2026-12-18 · Basis: [`INDEX.md`](INDEX.md)
> Aufwand: **S** = 1–2 Abende · **M** = ~1 Woche · **L** = mehrere Wochen

## Rückblick: alte Roadmap (rekonstruiert)

Die ursprüngliche Planung ist nicht mehr im Repo. Aus Code-Kommentaren (`executor/mod.rs`, `ActionBlock.tsx`, `action.ts`) lässt sich ein Batch-Plan **B1–B14** rekonstruieren, der Keyboard Maestro funktional nachbilden sollte:

| Batch | Thema | Status |
|---|---|---|
| B1 | Control-Flow-Lücken | 🟡 Semaphore + `set_action_delay` fehlen |
| B2 | Window Management | ✅ |
| B3 | Variablen-Erweiterungen | ✅ |
| B4 | Clipboard-Erweiterungen | 🟡 Clipboard → Bild fehlt |
| B5 | Datei-Erweiterungen | ✅ |
| B6 | System-Erweiterungen | 🟡 Audio-Device, „Hide other apps“ fehlen |
| B7 | Prompt-Erweiterungen | ✅ |
| B8 | Web/HTTP | ✅ |
| B9 | Media Keys | ✅ |
| B10 | Browser-Automation | ❌ nur Stubs (braucht CDP) |
| B11 | Bildbearbeitung | ❌ nur Stubs (braucht `image`-Crate) |
| B12 | App-Extras | ✅ (nur in `action.ts` markiert) |
| B13 | Makro-Verwaltung | 🟡 `execute_macro` fehlt (keine Macro-Registry) |
| B14 | Sonstiges | 🟡 RTF-Style auf Clipboard fehlt |

Daneben gab es zwei größere Seitenprojekte mit eigener Spec: **NN-Agent** und **Background Desktop**.

---

## Neue Roadmap

```
Phase 0  Wiederbeleben          ──┐
Phase 1  Fundament              ──┤  Pflicht, in dieser Reihenfolge
Phase 2  Core-Lücken schließen  ──┘
              │
              ├── Track A: Feature-Ausbau (B11 → B10 → Background Desktop)
              ├── Track B: NN-Agent fertigstellen
              └── Phase 7: Release
```

### Phase 0 – Wiederbeleben · **S**

Ziel: Wissen, ob das Projekt auf Windows noch läuft.

- [ ] Rust-Target installieren: `rustup target add x86_64-pc-windows-gnu` (oder in `.cargo/config.toml` auf `msvc` umstellen)
- [ ] `npm install` → `npm run build:rust:debug` → `npm run dev`
- [ ] Smoke-Test aus der Phase-3-Spec: *Set Clipboard Text → Type Text → Pause → Paste* im Editor
- [ ] Je 1 Trigger testen (Hotkey + Timer)
- [ ] Gefundene Bugs als GitHub Issues festhalten
- [ ] `README.md`: Voraussetzungen, Setup, Architektur in 10 Zeilen

**Done wenn:** App startet, ein Makro läuft per Hotkey.

### Phase 1 – Fundament · **M**

Ziel: Weiterentwicklung ohne Angst, etwas kaputtzumachen.

- [ ] Win32-Code sauber per `#[cfg(windows)]` kapseln (11 Linux-Compile-Fehler: `VK_*`, `MOD_*`)
- [ ] CI via GitHub Actions (`windows-latest`): `tsc --noEmit`, `cargo check`, `cargo test`
- [ ] Unit-Tests für die riskantesten reinen Logik-Teile:
  - [ ] Variablen-/Ausdrucks-Parser (`executor/actions/variables.rs`)
  - [ ] Importer (`importKM.ts`, `importPA.ts`, `importKFV1.ts`)
  - [ ] NN-Basis (`tensor.rs`, `dense.rs`, Gradient-Check)
- [ ] Persistenz: `localStorage` → JSON-Datei in `%APPDATA%/KeyFlow` (Backup-fähig, kein Datenverlust beim Cache-Löschen)
- [ ] Datenformat versionieren (`schemaVersion`) + Migration
- [ ] `activate_neural_network` im Executor behandeln (aktuell Absturz mit `Unknown action type`)
- [ ] 68 Rust-Warnings aufräumen

**Done wenn:** CI ist grün, Makros überleben App-Neuinstallation.

### Phase 2 – Core-Lücken schließen · **M**

Ziel: Alles, was im UI angeboten wird, funktioniert auch – außer Browser/Bild.

| Item | Batch | Aufwand | Hinweis |
|---|---|---|---|
| `execute_macro` + Macro-Registry | B13 | M | Wichtigstes Item – ermöglicht Sub-Makros. Rekursionsschutz nicht vergessen |
| `set_action_delay` global anwenden | B1 | S | im Executor-Loop |
| Semaphore lock/unlock | B1 | S | `Mutex`/`Condvar` pro Name, Timeout |
| Clipboard → Bild | B4 | S | `CF_DIB` |
| Audio-Device setzen | B6 | M | `IPolicyConfig` (undokumentiert) – evtl. streichen |
| „Hide other apps“ | B6 | S | `EnumWindows` + `ShowWindow` |
| RTF-Style auf Clipboard | B14 | M | geringer Nutzen – Kandidat zum Streichen |

**Alternative:** Nicht umsetzbare Actions vorerst im `ActionPicker` ausblenden (`hidden: true` in `action.ts`) statt still zu scheitern.

**Done wenn:** Kein `not yet implemented` mehr im Core-Executor.

---

### Track A – Feature-Ausbau

#### A1 – Bildbearbeitung (B11) · **M**
- [ ] `image`-Crate einbinden
- [ ] 9 Actions: crop, resize, resize-to-fit, rotate, flip, trim, composite, create, get size
- Geringes Risiko, rein lokal, gut testbar → guter Einstieg

#### A2 – Browser-Automation (B10) · **L**
- [ ] Entscheidung: CDP direkt (Rust, WebSocket) **oder** Node-seitig über `puppeteer-core` im Electron-Main-Prozess
  - Empfehlung: **Node-seitig** – CDP-Tooling ist in JS deutlich reifer, Rust-Engine bleibt schlank
- [ ] Chrome/Edge mit `--remote-debugging-port` starten bzw. anhängen
- [ ] 13 Actions: URL, Tabs, Links, Felder, Checkboxen, Formulare

#### A3 – Background Desktop · **L**, hohes Risiko
- Spec existiert: `docs/superpowers/specs/2026-03-16-background-desktop-design.md`
- ⚠️ Risiken vor dem Start prüfen (Spike, **S**):
  - Virtual-Desktop-APIs zum Erstellen/Wechseln sind undokumentiert und brechen zwischen Windows-Builds
  - `PostMessage`-Input funktioniert bei vielen Apps nicht (Games, Chromium, UWP)
- [ ] Spike: 1 App auf 2. Desktop starten + per `PostMessage` Text tippen
- [ ] Nur bei Erfolg: `InputProvider`-Trait, `virtual_desktop/`-Modul, 7 `vdesktop_*`-Actions, Live-Preview

### Track B – NN-Agent · **L**

Code für alle Spec-Phasen ist da, aber nichts ist End-to-End verifiziert.
Befunde und Etappen B0–B6: [`NN_AGENT_PLAN.md`](NN_AGENT_PLAN.md) (2026-12-22).

- [ ] XOR-Template: konvergiert in < 1000 Epochen (Spec-Milestone Schritt 4/10)
- [ ] Training-Loop gegen numerischen Gradient-Check absichern
- [ ] Cookie-Clicker-Template: Observe → Act → Reward → Train läuft stabil
- [ ] Monitor-Nodes (RewardChart, LossDisplay, ActionLog) live
- [ ] Performance: Forward-Pass bei 84×84 Input messen (CPU-Budget)
- Später (Spec §14): GPU via `burn`, Model-Export

**Entscheidungspunkt:** Track B ist im Grunde ein eigenes Produkt. Optionen:
1. Weiterführen als Alleinstellungsmerkmal
2. Einfrieren (hinter Feature-Flag) bis der Core released ist ← entschieden 2026-12-18, **am 2026-12-22 geändert:** Track B startet als zweiter Lauf direkt nach dem `/goal`-Lauf
3. In eigenes Repo auslagern

### Phase 7 – Release · **M**

- [ ] `electron-builder`: Installer (NSIS), Rust-Sidecar mitpacken
- [ ] Code-Signing (sonst SmartScreen-Warnungen)
- [ ] Auto-Update (`electron-updater` + GitHub Releases)
- [ ] Crash-/Error-Logging in Datei
- [ ] Versionierung + `CHANGELOG.md`

---

## Empfohlene Reihenfolge

1. Phase 0 → 1 → 2 (Pflicht)
2. A1 Bildbearbeitung (schneller Erfolg)
3. Phase 7 Release v0.2 – **erste nutzbare Version**
4. A2 Browser-Automation
5. Danach entscheiden: Track B oder A3

## Offene Entscheidungen

- [x] Fokus: erst Core-Automation, danach NN-Agent
- [ ] Zielgruppe: nur Eigenbedarf oder öffentliches Release?
- [x] Technik: **Tauri 2 statt Electron** (Option D) – React-Frontend bleibt, Rust-Engine wird direkt eingebunden (2026-12-18). Ablauf siehe [`GOAL.md`](GOAL.md)
- [x] App-Design: **Redesign wird Teil des Tauri-Umbaus**. Altes Penpot-Design (März 2026, siehe `2026-03-28_KeyFlow-dashboard-mockup-design/`) ist verworfen; neues Design wird vor dem `/goal`-Lauf geliefert
- [ ] Toolchain: `windows-gnu` beibehalten oder auf `msvc` wechseln?
- [ ] Welche Stub-Actions streichen statt bauen (RTF, Audio-Device)?
