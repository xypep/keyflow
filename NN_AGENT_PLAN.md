# KeyFlow – Plan für den NN-Agent (Track B)

> Stand: 2026-12-22 · Ergänzt [`ROADMAP.md`](ROADMAP.md) (Track B) und [`NEURAL_NETWORK_AGENT_SPEC.md`](NEURAL_NETWORK_AGENT_SPEC.md)
> Status: **Planung.** Track B startet als eigener zweiter Lauf, sobald der Lauf aus [`GOAL.md`](GOAL.md) fertig ist, direkt auf der Tauri-Version (2026-12-22, vorher: eingefroren bis zum Core-Release). Er ist nicht Teil von `GOAL.md`.
> Die Befunde stammen aus dem Lesen des Codes. Nichts davon wurde ausgeführt oder gemessen, Code-Skizzen sind nicht kompiliert.

## 1. Einordnung

- Der Agents-Tab ist echtes Machine Learning: eigene NN-Engine in Rust, Reinforcement Learning (DQN), kein LLM
- **NN** = nur das Netz (Beispiel: XOR-Template). **Agent** = NN + Screenshot + Maus/Tastatur + Belohnung (Beispiel: Cookie Clicker)
- Ziel von Track B: **nachweisen, dass ein Agent wirklich lernt**, also messbar besser ist als ein Zufallsklicker

## 2. Befunde im Code

Pfade relativ zu `rust-engine/src/`.

| # | Befund | Stelle | Folge |
|---|---|---|---|
| 1 | OCR-Fehler zählt als `0.0` | `nn_engine/training.rs`, `run_single_step` | Bei 5.000 Cookies erst −5.000, danach +5.000 Belohnung |
| 2 | Zahlen-Parser klebt alle Ziffern zusammen | `nn_engine/screen.rs`, `ocr_read_number` | `5,000 cookies, 12.3 per second` → `500012.3`, gilt als erfolgreich gelesen |
| 3 | `million` usw. wird nicht erkannt | `nn_engine/screen.rs`, `ocr_read_number` | Wert fällt von 999.999 auf 1 |
| 4 | `start_agent` prüft nicht, ob schon ein Training läuft | `main.rs` | Zwei Threads arbeiten am selben Netz und klicken beide (UI-Schutz nicht geprüft) |
| 5 | Kein Target Network | `nn_engine/training.rs`, `train_step` | DQN kann instabil werden |
| 6 | Epsilon sinkt nur alle 100 Schritte | `nn_engine/training.rs`, `run_agent_loop` | Cookie-Clicker-Template: rund 46.000 Schritte bis 0.1, also mindestens knapp 2 Stunden |
| 7 | Batch wird einzeln nacheinander gerechnet | `nn_engine/training.rs`, `train_step` | Langsam, eine GPU wäre kaum ausgelastet |
| 8 | OCR startet pro Aufruf ein PowerShell-Skript | `windows/ocr.rs` | Bremst jeden Schritt |

## 3. Etappen

### B0 – Belohnung reparieren · **S**

- [ ] OCR-Fehler: Schritt verwerfen und `reward_computer.reset()` aufrufen, statt `0.0` einzusetzen
- [ ] `RewardComputer::compute` gibt `Option<f32>` zurück. Bei `None` (kein Vergleichswert) nichts in den Replay Buffer legen
- [ ] Parser liest nur die **erste** Zahl
- [ ] Regel für `million`, `billion` usw.
- [ ] `start_agent` lehnt ab, wenn schon ein Training läuft
- [ ] Unit-Tests für Parser und `compute`
- Große Sprünge **nicht** pauschal wegfiltern: Beim Upgrade-Kauf sinkt der Zähler wirklich

```rust
// training.rs
let reward_value = match &pipeline.ocr_config {
    Some(oc) => match screen::ocr_read_number(oc.x, oc.y, oc.width, oc.height) {
        Ok(value) => value,
        Err(e) => {
            // Sonst bekommt die nächste Aktion die Belohnung für zwei Schritte
            pipeline.reward_computer.reset();
            return Err(e);
        }
    },
    None => 0.0,
};
```

**Done wenn:** Tests grün, ein OCR-Fehler erzeugt keinen Eintrag im Replay Buffer.

### B1 – Mini-Simulator · **M**

Cookie Clicker als kleine Rust-Logik, ohne Screenshots, OCR und Wartezeit.

- [ ] Gemeinsame Schnittstelle für Umgebungen, z. B. `reset() -> State` und `step(action) -> (State, reward, done)`. Der echte Bildschirm wird später eine weitere Umsetzung davon
- [ ] Zustand als etwa 5 Zahlen (Cookies, Cookies pro Sekunde, Upgrade-Preise) statt 7.056 Pixel
- [ ] Kleines Netz statt der rund 3,7 Mio. Gewichte des Pixel-Templates
- [ ] Fester Zufalls-Seed, damit Läufe wiederholbar sind

**Done wenn:** Ein Training läuft komplett ohne Maus und Bildschirm.

### B2 – Lernnachweis · **S**

- [ ] Zufallsklicker als Baseline
- [ ] Agent und Baseline je 5 Läufe mit verschiedenen Seeds, gleiche Schrittzahl
- [ ] Mittelwert und Streuung ausgeben

**Done wenn:** Der Agent schlägt den Zufallsklicker in allen 5 Läufen deutlich. Falls nicht: erst die Ursache finden, nicht weiter ausbauen.

### B3 – Besser und schneller lernen · **M**

Nach jeder Änderung mit B2 neu messen.

- [ ] Target Network
- [ ] Echte Batches statt Einzelbeispielen
- [ ] Epsilon-Abfall pro Schritt konfigurierbar
- [ ] 50 Simulator-Umgebungen füttern **ein** NN
- [ ] Optional: viele getrennte Trainings, um Einstellungen zu vergleichen

### B4 – HTML-Spiele mit vielen Läufen gleichzeitig · **L**

Idee (2026-12-22): Ein Spiel, das aus **einer einzelnen HTML-Datei** besteht, lädt KeyFlow direkt und startet es vielfach parallel. Eine echte App hat dagegen nur ein Fenster und eine Maus (siehe B5).

**Ablauf für den Nutzer:** neuer Input-Node „HTML Game“ → Datei auswählen → Anzahl Läufe einstellen → trainieren. Ein Lauf ist als Vorschau sichtbar, die anderen laufen unsichtbar.

Alle Läufe füttern **ein** NN. Anbindung über die Umgebungs-Schnittstelle aus B1.

| Stufe | Zustand | Aktion | Belohnung | Tempo |
|---|---|---|---|---|
| 1 – Spiel mit Schnittstelle | Zahlen aus dem Spiel | direkter Funktionsaufruf | vom Spiel | am schnellsten, ohne Zeichnen |
| 2 – beliebiges HTML-Spiel | JS-Ausdrücke des Nutzers, sonst Canvas-Pixel | simulierte Klicks und Tasten auf der Seite | JS-Ausdruck, z. B. `game.score` | langsamer |

- [ ] Stufe 1: kleine Schnittstelle festlegen, z. B. `window.kfEnv = { reset(seed), step(action) }`, für „Steinschlag“ setzt KeyFlow sie von außen auf
- [ ] Mit 1 Lauf anfangen, dann 10, dann 50. Schritte pro Sekunde und RAM messen, die sinnvolle Zahl hängt vom Spiel ab
- [ ] Jeder Lauf bekommt eigenen Speicher und eigenen Zufalls-Seed
- [ ] Stufe 2: Spielzeit beschleunigen, indem Uhr und Timer der Seite gesteuert werden (`requestAnimationFrame`, `setTimeout`, `Date.now`, `performance.now`). Nicht jedes Spiel verträgt das
- [ ] Neustart nach Game Over erkennen (`done`)
- [ ] Sicherheit: fremde HTML-Dateien isoliert laden, ohne Internet und ohne Zugriff auf die KeyFlow-API
- [ ] Technik klären: unsichtbare WebView2-Fenster in Tauri oder ein separater Headless-Browser

**Done wenn:** Der Agent schlägt im Beispielspiel den Zufallsklicker (Messung wie B2), und 10 Läufe sammeln deutlich mehr Schritte pro Sekunde als einer.

#### Beispielspiel: „Steinschlag“

Eigenes Spiel des Nutzers (Tetris-Art, eine HTML-Datei). Trainiert wird **nur der Modus „Klassisch“**, nicht „Sand“. Datei: [`examples/steinschlag.html`](examples/steinschlag.html).

- Messung 2026-12-22, ohne Grafik, zufällige Züge, ohne NN, ein Prozess: rund 4.450 Spiele bzw. 104.000 Steine pro Sekunde
- `newGame()`, `press()`, `step()`, `score`, `grid`, `cur`, `queue` und `state` sind per Skript in der Seite erreichbar, die Datei muss nicht geändert werden
- [ ] Auto-Pause umgehen: Das Spiel pausiert bei `blur` und `visibilitychange`, unsichtbare Läufe blieben sonst stehen
- [ ] Eigene Zeichenschleife bei unsichtbaren Läufen anhalten, Ton aus, Modus fest auf `classic`
- [ ] Aktion = Endposition + Drehung des Steins statt einzelner Tasten
- [ ] Zwischenbelohnungen (wenig Löcher, flacher Stapel): Zufälliges Spielen schafft nur etwa alle 30 Spiele eine Reihe
- [ ] Rekord und Einstellungen des Nutzers nicht überschreiben (eigener `localStorage` pro Lauf)

#### Zweites Spiel: Cookie Clicker (Browser-Version)

Kommt nach „Steinschlag“. Größer und schwerer zu lernen, weil sich Upgrades oft erst spät auszahlen. Auch die Steam-Version ist nur eine Electron-App.

- [ ] Browser-Version laden, Cookie-Stand direkt aus dem Spiel lesen (`Game.cookies`), kein OCR
- [ ] Optional zum Zuschauen: Steam-Version mit kleiner Mod, die Zahlen schickt und Klicks auslöst

#### Zuschauen

- [ ] **Live:** Während des Trainings ist ein Lauf mit Grafik und in normaler Geschwindigkeit sichtbar, die anderen trainieren im Hintergrund weiter
- [ ] **Abspielen:** Knopf „Watch“ lädt gespeicherte Gewichte und spielt ein Spiel ohne Zufallszüge und ohne weiteres Training. Tempo 1×, 2×, 5×, Pause
- [ ] **Fortschritt vergleichen:** automatisch Zwischenstände speichern (z. B. nach 0, 1.000, 10.000 Spielen) und einzeln abspielen

### B5 – Echte Apps und Spiele in VMs, KeyFlow steuert von außen · **L**

Für Spiele ohne HTML. **Entschieden (2026-12-22):** Das Spiel läuft in einer VM, KeyFlow läuft **außerhalb** und verbindet sich per VNC. In der VM muss nichts von KeyFlow installiert sein.

```
KeyFlow (Windows) ── VNC ──► VM 1 (Linux + Steam/Proton oder Windows) ── Spiel
                  └─ VNC ──► VM 2 ── Spiel
```

- Bild kommt per VNC, Klicks und Tasten gehen per VNC zurück. Die echte Maus bleibt frei
- Eine KeyFlow-Instanz kann mehrere VMs steuern, alle füttern **ein** NN
- OCR läuft bei KeyFlow auf dem empfangenen Bild

- [ ] VNC-Verbindung als weitere Umgebung (Schnittstelle aus B1): Bild holen, Maus und Tasten senden
- [ ] Input-Node „Remote Screen“: Adresse, Port, Bildausschnitt, Vorschau
- [ ] OCR auf ein übergebenes Bild umstellen, statt immer den eigenen Bildschirm aufzunehmen
- [ ] Erst **eine** Linux-VM, Verzögerung zwischen Klick und neuem Bild messen, dann mehrere
- [ ] Feste Auflösung in der VM, Verbindungsabbruch erkennen und den Schritt verwerfen
- [ ] Sicherheit: VNC nur im lokalen Netz bzw. über Tunnel, immer mit Passwort, Passwort nicht im Graph oder Export speichern

Grenzen: läuft in Echtzeit, 3D-Spiele sind ohne eigene Grafikkarte in der VM meist zu langsam, ein Steam-Account ist für ein laufendes Spiel gedacht. Anzahl der VMs hängt vom RAM ab.

### B6 – GPU · **L**, optional

- Die Engine rechnet mit `ndarray` nur auf der CPU
- Lohnt sich erst fürs Pixel-Netz und erst nach echten Batches (B3). Für das Mini-Netz ist die CPU meist schneller
- [ ] In KeyFlow: `burn` (steht schon in der Spec)
- [ ] Zum Experimentieren und Lernen: PyTorch, Gewichte danach exportieren

## 4. Mehrere Agents gleichzeitig

| Weg | Bewertung |
|---|---|
| 50 Umgebungen im Simulator | ✅ Bevorzugt, braucht weder Maus noch VM |
| HTML-Spiel mit vielen Läufen (B4) | ✅ Für Spiele aus einer HTML-Datei |
| Spiel in VMs, KeyFlow steuert von außen per VNC (B5) | ✅ Für echte Apps, Linux- und Windows-VMs |
| KeyFlow in je einer Windows-VM | 🟡 Ohne Code-Umbau möglich, aber wenige VMs pro Rechner (RAM, CPU) |
| Background Desktop (Track A3) | 🟡 Viele Spiele reagieren nicht auf `PostMessage` |
| Mehrere Agents in einer KeyFlow-Instanz | ❌ Aktuell nur ein Pipeline-Platz, geteilte Maus |
| Firecracker | ❌ Kein Windows-Gast, kein Bildschirm |

Nacheinander geht heute schon: Gewichte pro Agent in eine eigene Datei speichern und bei gleichem Netzaufbau wieder laden.

## 5. Offene Entscheidungen

- [x] B0 kommt mit dem zweiten Lauf, nicht vorher (2026-12-22)
- [x] Erst HTML-Spiele (B4), dann echte Apps (B5) (Idee vom 2026-12-22)
- [x] Beispielspiel: „Steinschlag“, nur Modus „Klassisch“ (2026-12-22)
