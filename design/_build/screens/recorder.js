/* #/recorder: record keys, clicks and typed text (simulated), watch the
   events come in, optionally with the floating desktop overlay, then review:
   merge keystrokes, clean up, trim, remove single events and save as macro. */
const { h } = KF;

const RS = KF.state.recorder || (KF.state.recorder = {
  phase: "idle", events: [], elapsed: 0, overlay: true, overlayPos: null,
  ignoreMoves: KF.data.settings.recorderIgnoreMouseMoves !== false, capturePauses: true,
  review: null, saved: 0,
});

const KIND = {
  key: { icon: "keyboard", label: "Key" },
  text: { icon: "type", label: "Text" },
  mouse: { icon: "mouse", label: "Click" },
  scroll: { icon: "mouse", label: "Scroll" },
  move: { icon: "pointer", label: "Move" },
  wait: { icon: "timer", label: "Pause" },
  app: { icon: "window", label: "App" },
};
const kindOf = (e) => (e.kind === "mouse" && e.actionType === "scroll_wheel" ? "scroll" : e.kind);
const catOf = (type) => (KF.actionMeta(type) || {}).category || "interface";

/* After the sample recording runs out, the simulation keeps producing these. */
const POOL = [
  { gap: 1150, kind: "key", label: "D", actionType: "type_keystroke", params: { key: "D", modifiers: [] } },
  { gap: 150, kind: "key", label: "o", actionType: "type_keystroke", params: { key: "o", modifiers: [] } },
  { gap: 130, kind: "key", label: "n", actionType: "type_keystroke", params: { key: "n", modifiers: [] } },
  { gap: 140, kind: "key", label: "e", actionType: "type_keystroke", params: { key: "e", modifiers: [] } },
  { gap: 900, kind: "key", label: "Ctrl+S", actionType: "type_keystroke", params: { key: "S", modifiers: ["ctrl"] } },
  { gap: 1400, kind: "app", label: "Activate Excel", actionType: "activate_app", params: { appName: "Excel" } },
  { gap: 1300, kind: "mouse", label: "Click left at 640, 410", actionType: "move_click_mouse", params: { x: 640, y: 410, button: "left", clickType: "single", relative: true } },
  { gap: 1100, kind: "text", label: "Type “Q4 numbers”", actionType: "type_text", params: { text: "Q4 numbers" } },
  { gap: 1700, kind: "wait", label: "Pause 1.4 s", actionType: "pause", params: { duration: 1400 } },
  { gap: 800, kind: "key", label: "Alt+Tab", actionType: "type_keystroke", params: { key: "Tab", modifiers: ["alt"] } },
  { gap: 1200, kind: "mouse", label: "Double-click left at 220, 96", actionType: "move_click_mouse", params: { x: 220, y: 96, button: "left", clickType: "double", relative: true } },
];

const fmtT = (ms) => { const s = Math.max(0, ms) / 1000; const m = Math.floor(s / 60); return String(m).padStart(2, "0") + ":" + (s % 60).toFixed(1).padStart(4, "0"); };
function keyLabel(e) { return e.kind === "key" ? KF.frag(KF.kbd(e.label)) : e.label; }

/* ---------- review pipeline: raw events → rows + resulting actions ---------- */
function processReview(rv) {
  const rows = [];
  let run = null;
  rv.events.forEach((e) => {
    let state = "keep", reason = "";
    if (e.t < rv.trim[0] || e.t > rv.trim[1]) { state = "out"; reason = "Trimmed"; }
    else if (rv.removed.has(e.id)) { state = "out"; reason = "Removed"; }
    else if (!rv.keepPauses && e.kind === "wait") { state = "out"; reason = "Cleaned up"; }
    else if (rv.dropMouseNoise && (e.kind === "move" || e.actionType === "scroll_wheel")) { state = "out"; reason = "Cleaned up"; }
    const single = e.kind === "key" && e.label.length === 1;
    if (state === "keep" && rv.merge && single) {
      if (run) { run.keys.push(e); return; }
      run = { merged: true, id: "mg-" + e.id, t: e.t, keys: [e], kind: "text", actionType: "type_text" };
      rows.push(run); return;
    }
    if (state === "keep") run = null;
    rows.push({ ...e, state, reason });
  });
  rows.forEach((r) => {
    if (!r.merged) return;
    if (r.keys.length === 1) { Object.assign(r, r.keys[0], { merged: false, state: "keep" }); return; }
    r.text = r.keys.map((k) => k.label).join("");
    r.label = "Type “" + r.text + "”";
    r.params = { text: r.text };
    r.state = "keep";
  });
  const actions = rows.filter((r) => r.state === "keep").map((r) => ({ id: KF.uid("a"), type: r.actionType, params: JSON.parse(JSON.stringify(r.params || {})) }));
  return { rows, actions };
}

/* ====================================================================== */
KF.route("/recorder", (view) => {
  const root = KF.screen("recorder", view);
  let tickTimer = null, startedAt = 0, poolIdx = 0, nextPoolT = 0, nextMoveT = 0;

  root.appendChild(KF.pageHead({ title: "Recorder", sub: "Capture keys, clicks and typed text, then turn them into a macro", icon: "record" }));

  /* ---------- deck (left) ---------- */
  const dot = h("span.rc-dot", { "aria-hidden": "true" });
  const sq = h("span.rc-sq", { "aria-hidden": "true" });
  const recBtn = h("button.rc-rec", { type: "button", "aria-pressed": "false", "aria-label": "Start recording", "data-tip": "Start recording", "data-tip-kbd": "F9", onClick: () => toggle() },
    h("span.rc-rec-face", null, dot, sq));
  const ring = h("div.rc-ring", null, recBtn);
  const timeMain = h("span.rc-time-main"), timeFrac = h("span.rc-time-frac");
  const timeEl = h("div.rc-time.t-num", { role: "timer", "aria-label": "Recording time" }, timeMain, timeFrac);
  const statusEl = h("div.rc-status", { "aria-live": "polite" });
  const cKeys = h("b.t-num"), cClicks = h("b.t-num"), cText = h("b.t-num");

  const swMoves = KF.switch({ size: "sm", checked: RS.ignoreMoves, ariaLabel: "Ignore mouse moves", onChange: (v) => (RS.ignoreMoves = v) });
  const swPauses = KF.switch({ size: "sm", checked: RS.capturePauses, ariaLabel: "Record pauses", onChange: (v) => (RS.capturePauses = v) });
  const swOverlay = KF.switch({ size: "sm", checked: RS.overlay, ariaLabel: "Floating overlay", onChange: (v) => { RS.overlay = v; syncOverlay(); } });
  const opt = (sw, title, sub) => h("label.rc-opt", null, h("span.rc-opt-text", null, h("span.rc-opt-title", null, title), h("span.rc-opt-sub", null, sub)), sw);

  const deck = h("section.panel.rc-deck", { "aria-label": "Recording controls" },
    h("div.card.rc-deck-card", null,
      h("div.rc-stage", null, ring, timeEl, statusEl),
      h("div.rc-counts", null,
        h("div.rc-count", null, KF.iconEl("keyboard", { size: 14 }), h("span", null, "Keys"), cKeys),
        h("div.rc-count", null, KF.iconEl("mouse", { size: 14 }), h("span", null, "Clicks"), cClicks),
        h("div.rc-count", null, KF.iconEl("type", { size: 14 }), h("span", null, "Text"), cText))),
    h("div.panel-head.rc-opt-head", null, h("span.panel-title", { html: KF.icon("sliders") + "Options" })),
    h("div.card.rc-opts", null,
      opt(swMoves, "Ignore mouse moves", "Only clicks and scrolls are kept"),
      opt(swPauses, "Record pauses", "Gaps over 1 s become Pause actions"),
      opt(swOverlay, "Floating overlay", "A small bar on the desktop while recording")));

  /* ---------- right panel ---------- */
  const right = h("section.panel.rc-main", { "aria-label": "Captured events" });
  root.appendChild(h("div.rc-body", null, deck, right));

  /* ---------- overlay (lives on <body>, still scoped by .scr-recorder) ---------- */
  const ovTime = h("span.rc-ov-time.t-num");
  const ovCount = h("span.rc-ov-count.t-num");
  const ovStop = h("button.rc-ov-stop", { type: "button", onClick: () => stop() }, h("span.rc-ov-sq"), "Stop", h("span.kbd", null, "F9"));
  const pill = h("div.rc-pill", { role: "status", "aria-label": "Recording overlay", "data-state": "closed" },
    h("span.rc-grip", { "aria-hidden": "true", html: KF.icon("grip", { size: 12 }) }),
    h("span.rc-ov-dot", { "aria-hidden": "true" }), h("span.rc-ov-label", null, "Recording"), ovTime, h("span.rc-ov-sep"), ovCount, ovStop);
  const host = h("div.scr-recorder.rc-host", null, pill);
  document.body.appendChild(host);
  (function drag() {
    let sx = 0, sy = 0, ox = 0, oy = 0, on = false;
    pill.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || on) return;
      on = true; pill.setPointerCapture(e.pointerId); pill.classList.add("is-drag");
      const r = pill.getBoundingClientRect(); sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
    });
    pill.addEventListener("pointermove", (e) => {
      if (!on) return;
      const x = KF.clamp(ox + e.clientX - sx, 8, innerWidth - pill.offsetWidth - 8), y = KF.clamp(oy + e.clientY - sy, 8, innerHeight - pill.offsetHeight - 8);
      RS.overlayPos = { x, y }; placePill();
    });
    const end = () => { on = false; pill.classList.remove("is-drag"); };
    pill.addEventListener("pointerup", end); pill.addEventListener("pointercancel", end);
  })();
  function placePill() {
    if (RS.overlayPos) { pill.style.left = RS.overlayPos.x + "px"; pill.style.top = RS.overlayPos.y + "px"; pill.style.translate = "0 0"; }
    else { pill.style.left = "50%"; pill.style.top = "48px"; pill.style.translate = "-50% 0"; }
  }
  function syncOverlay() {
    const show = RS.overlay && RS.phase === "recording";
    if (KF.lastInput() === "keyboard") pill.setAttribute("data-instant", ""); else pill.removeAttribute("data-instant");
    placePill();
    pill.setAttribute("data-state", show ? "open" : "closed");
    pill.setAttribute("aria-hidden", String(!show));
  }

  /* ---------- rendering ---------- */
  function syncDeck() {
    const rec = RS.phase === "recording";
    recBtn.setAttribute("aria-pressed", String(rec));
    recBtn.setAttribute("aria-label", rec ? "Stop recording" : "Start recording");
    recBtn.setAttribute("data-tip", rec ? "Stop recording" : RS.phase === "review" ? "Record again" : "Start recording");
    ring.classList.toggle("is-rec", rec);
    const t = rec ? Date.now() - startedAt : RS.elapsed;
    const s = fmtT(t); timeMain.textContent = s.slice(0, -2); timeFrac.textContent = s.slice(-2);
    statusEl.innerHTML = "";
    if (rec) statusEl.append(h("span.dot.dot-danger.dot-pulse"), "Recording", h("span.t-faint", null, " · F9 to stop"));
    else if (RS.phase === "review") statusEl.append(h("span.dot"), "Stopped", h("span.t-faint", null, " · review on the right"));
    else statusEl.append(h("span.dot.dot-success"), "Ready", h("span.t-faint", null, " · press F9 anywhere"));
    const ev = RS.events;
    cKeys.textContent = ev.filter((e) => e.kind === "key").length;
    cClicks.textContent = ev.filter((e) => e.kind === "mouse").length;
    cText.textContent = ev.filter((e) => e.kind === "text").length;
    ovTime.textContent = fmtT(t);
    ovCount.textContent = ev.length + " events";
  }

  function eventRow(e, i, opts) {
    opts = opts || {};
    const k = KIND[kindOf(e)] || KIND.key;
    return h("li.rc-ev" + (opts.enter ? ".is-new" : ""), { "data-state": e.state || "keep", "data-kind": kindOf(e) },
      h("span.rc-ev-t.t-num", null, "+" + fmtT(e.t)),
      h("span.cat-icon.cat-icon-sm", { "data-cat": catOf(e.actionType), html: KF.icon(k.icon) }),
      h("span.rc-ev-label", null, e.merged ? e.label : keyLabel(e)),
      e.merged ? h("span.badge.badge-accent", { "data-tip": e.keys.map((x) => x.label).join(" ") }, KF.iconEl("layers"), e.keys.length + " keys merged") : null,
      e.state === "out" ? h("span.badge.badge-outline", null, e.reason) : null,
      h("span.rc-ev-kind", null, k.label),
      opts.actions || null);
  }

  let listEl = null;
  function renderRight() {
    right.innerHTML = "";
    listEl = null;
    if (RS.phase === "idle") {
      right.append(
        h("div.panel-head", null, h("span.panel-title", { html: KF.icon("list") + "Captured events" })),
        h("div.card.rc-card", null, h("div.rc-empty", null, KF.empty({ icon: "record", title: "Nothing recorded yet",
          description: "Press the record button or F9, then work as usual. Keys, clicks and typed text appear here as they happen.",
          actions: [KF.btn("Start recording", { icon: "record", variant: "primary", onClick: () => start() })] }),
          h("div.rc-hint", null, h("span", null, KF.iconEl("info", { size: 13 })), "Passwords typed into secure fields are never captured."))));
      return;
    }
    if (RS.phase === "recording") {
      listEl = h("ol.rc-list.scroll", { "aria-label": "Captured events", "aria-live": "polite", "aria-relevant": "additions" });
      RS.events.forEach((e, i) => listEl.appendChild(eventRow(e, i)));
      right.append(
        h("div.panel-head", null, h("span.panel-title", { html: KF.icon("list") + "Captured events" }), h("div.panel-actions", null, h("span.badge.badge-danger", null, h("span.dot.dot-danger.dot-pulse"), "Live"))),
        h("div.card.rc-card", null, listEl));
      listEl.scrollTop = listEl.scrollHeight;
      return;
    }
    renderReview();
  }

  /* ---------- review ---------- */
  function renderReview() {
    const rv = RS.review;
    const res = processReview(rv);
    const dur = rv.duration;

    // clean-up toggles
    const tg = (label, key, tip) => { const s = KF.switch({ size: "sm", checked: rv[key], label, onChange: (v) => { rv[key] = v; renderReview(); } }); s.setAttribute("data-tip", tip); return s; };

    // trim bar
    const ticks = h("div.rc-ticks", { "aria-hidden": "true" }, rv.events.map((e) => h("i", { "data-cat": catOf(e.actionType), style: { left: (e.t / dur) * 100 + "%" }, class: (e.t < rv.trim[0] || e.t > rv.trim[1]) ? "is-out" : "" })));
    const sel = h("div.rc-sel", { "aria-hidden": "true" });
    const shadeL = h("div.rc-shade.is-l", { "aria-hidden": "true" }), shadeR = h("div.rc-shade.is-r", { "aria-hidden": "true" });
    const mkHandle = (idx) => h("div.rc-handle", { role: "slider", tabindex: "0", "aria-label": idx ? "Trim end" : "Trim start", "aria-valuemin": "0", "aria-valuemax": String(Math.round(dur)), "data-i": idx });
    const hs = [mkHandle(0), mkHandle(1)];
    const track = h("div.rc-track", null, ticks, shadeL, shadeR, sel, hs[0], hs[1]);
    const trimInfo = h("div.rc-trim-info.t-num");
    const placeTrim = () => {
      const a = (rv.trim[0] / dur) * 100, b = (rv.trim[1] / dur) * 100;
      sel.style.left = a + "%"; sel.style.width = (b - a) + "%";
      shadeL.style.width = a + "%"; shadeR.style.width = (100 - b) + "%";
      hs[0].style.left = a + "%"; hs[1].style.left = b + "%";
      hs.forEach((x, i) => { x.setAttribute("aria-valuenow", String(Math.round(rv.trim[i]))); x.setAttribute("aria-valuetext", fmtT(rv.trim[i])); });
      ticks.querySelectorAll("i").forEach((t, i) => t.classList.toggle("is-out", rv.events[i].t < rv.trim[0] || rv.events[i].t > rv.trim[1]));
      trimInfo.innerHTML = "";
      trimInfo.append(h("span", null, fmtT(rv.trim[0])), h("span.t-faint", null, " – "), h("span", null, fmtT(rv.trim[1])), h("span.t-faint", null, " · " + KF.fmt.ms(rv.trim[1] - rv.trim[0]) + " kept"));
    };
    let commitTimer = null;
    const setTrim = (i, v, commit) => {
      v = Math.round(KF.clamp(v, 0, dur));
      if (i === 0) v = Math.min(v, rv.trim[1] - 200); else v = Math.max(v, rv.trim[0] + 200);
      rv.trim[i] = v; placeTrim();
      clearTimeout(commitTimer);
      if (commit) renderList(); else commitTimer = setTimeout(renderList, 60);
    };
    hs.forEach((hd, i) => {
      hd.addEventListener("pointerdown", (e) => {
        hd.setPointerCapture(e.pointerId); hd.classList.add("is-drag");
        const move = (ev) => { const r = track.getBoundingClientRect(); setTrim(i, ((ev.clientX - r.left) / r.width) * dur); };
        const up = () => { hd.classList.remove("is-drag"); hd.removeEventListener("pointermove", move); hd.removeEventListener("pointerup", up); hd.removeEventListener("pointercancel", up); renderList(); };
        hd.addEventListener("pointermove", move); hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
      });
      hd.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 1000 : 100;
        const map = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step };
        if (map[e.key] != null) { e.preventDefault(); setTrim(i, rv.trim[i] + map[e.key], true); }
        else if (e.key === "Home") { e.preventDefault(); setTrim(i, i ? rv.trim[0] + 200 : 0, true); }
        else if (e.key === "End") { e.preventDefault(); setTrim(i, i ? dur : rv.trim[1] - 200, true); }
      });
    });
    const resetTrim = KF.btn("Reset", { size: "sm", variant: "ghost", icon: "undo", onClick: () => { rv.trim = [0, dur]; placeTrim(); renderList(); } });

    // list
    const list = h("ol.rc-list.rc-review-list.scroll", { "aria-label": "Recorded events" });
    const countEl = h("span.t-num");
    function renderList() {
      const r = processReview(rv);
      const top = list.scrollTop;
      list.innerHTML = "";
      r.rows.forEach((e, i) => {
        const removable = !e.merged && !(e.state === "out" && e.reason !== "Removed");
        const act = e.state === "out" && e.reason === "Removed"
          ? KF.btn("", { size: "sm", variant: "ghost", icon: "undo", tip: "Restore", onClick: () => { rv.removed.delete(e.id); renderList(); } })
          : removable ? KF.btn("", { size: "sm", variant: "ghost", icon: "x", tip: "Remove", onClick: () => { rv.removed.add(e.id); renderList(); } }) : null;
        list.appendChild(eventRow(e, i, { actions: h("span.rc-ev-act", null, act) }));
      });
      list.scrollTop = top;
      countEl.textContent = r.actions.length;
      saveBtn.disabled = !r.actions.length;
      summary.textContent = `${rv.events.length} events → ${r.actions.length} actions`;
    }

    // save row
    const nameIn = h("input.input#rc-name", { value: rv.name, "aria-describedby": "rc-name-err", onInput: (e) => { rv.name = e.target.value; nameIn.removeAttribute("aria-invalid"); err.hidden = true; } });
    const err = h("div.field-error#rc-name-err", { hidden: true }, "Give the macro a name.");
    const groupSel = KF.select({ options: KF.data.groups.map((g) => ({ value: g.id, label: g.name, icon: g.icon })), value: rv.groupId, width: 190, ariaLabel: "Group", onChange: (v) => (rv.groupId = v) });
    const saveBtn = KF.tactile("Save as macro", { variant: "accent", icon: "save", onClick: save });
    const summary = h("span.t-sm.t-muted.t-num");

    right.append(
      h("div.panel-head", null, h("span.panel-title", { html: KF.icon("check-circle") + "Review recording" }), h("div.panel-actions", null, summary)),
      h("div.card.rc-card.rc-review", null,
        h("div.rc-clean", null,
          h("span.t-caps", null, "Clean up"),
          tg("Merge keystrokes into text", "merge", "Single key presses in a row become one Type Text action"),
          tg("Keep pauses", "keepPauses", "Off removes all recorded pauses"),
          tg("Drop scrolls & moves", "dropMouseNoise", "Remove scroll and mouse-move events")),
        h("div.rc-trim", null,
          h("div.rc-trim-head", null, h("span.t-caps", null, "Trim"), trimInfo, h("span.spacer"), resetTrim),
          track,
          h("div.rc-trim-scale.t-num", { "aria-hidden": "true" }, h("span", null, "00:00.0"), h("span", null, fmtT(dur / 2)), h("span", null, fmtT(dur)))),
        list),
      h("div.rc-save", null,
        h("div.field.rc-name-field", null, h("label.field-label", { for: "rc-name" }, "Macro name"), nameIn, err),
        h("div.field", null, h("span.field-label", null, "Group"), groupSel),
        h("div.rc-save-actions", null, KF.btn("Discard", { variant: "ghost", icon: "trash", onClick: discard }), saveBtn)));
    placeTrim(); renderList();

    function save() {
      const name = rv.name.trim();
      if (!name) { nameIn.setAttribute("aria-invalid", "true"); err.hidden = false; nameIn.focus(); return; }
      const r = processReview(rv);
      const now = Date.now();
      const m = { id: KF.uid("m"), groupId: rv.groupId, name, enabled: true, triggers: [], actions: r.actions, variables: [], appScope: { mode: "all", apps: [] },
        description: `Recorded on ${KF.fmt.date(now)} (${r.actions.length} actions).`, runCount: 0, successRate: 1, avgMs: 0, lastRun: null, updatedAt: now, createdAt: now };
      KF.data.macros.push(m);
      RS.saved++;
      RS.phase = "idle"; RS.events = []; RS.review = null; RS.elapsed = 0;
      syncDeck(); renderRight();
      KF.toast({ type: "success", title: "Macro saved", description: `“${name}” · ${r.actions.length} actions in ${KF.group(m.groupId).name}`,
        action: { label: "Open", onClick: () => { KF.state.selectedGroupId = m.groupId; KF.state.selectedMacroId = m.id; KF.go("/macros"); } } });
      recBtn.focus();
    }
  }
  async function discard() {
    const ok = await KF.confirm({ title: "Discard this recording?", description: `${RS.events.length} captured events will be lost.`, confirmLabel: "Discard", danger: true });
    if (!ok) return;
    RS.phase = "idle"; RS.events = []; RS.review = null; RS.elapsed = 0;
    syncDeck(); renderRight();
    KF.toast({ title: "Recording discarded" });
  }

  /* ---------- simulation ---------- */
  function push(e) {
    const ev = { id: KF.uid("ev"), t: e.t, kind: e.kind, label: e.label, actionType: e.actionType, params: e.params };
    RS.events.push(ev);
    if (listEl) {
      const near = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 60;
      listEl.appendChild(eventRow(ev, RS.events.length - 1, { enter: true }));
      if (near) listEl.scrollTop = listEl.scrollHeight;
    }
  }
  function tick() {
    const t = Date.now() - startedAt;
    const sample = KF.data.recording.events;
    while (RS._si < sample.length && sample[RS._si].t <= t) {
      const e = sample[RS._si++];
      if (e.kind === "wait" && !RS.capturePauses) continue;
      push(e);
    }
    if (RS._si >= sample.length) {
      if (!nextPoolT) nextPoolT = sample[sample.length - 1].t;
      while (nextPoolT + POOL[poolIdx % POOL.length].gap <= t) {
        const p = POOL[poolIdx++ % POOL.length];
        nextPoolT += p.gap;
        if (p.kind === "wait" && !RS.capturePauses) continue;
        push({ ...p, t: nextPoolT });
      }
    }
    if (!RS.ignoreMoves && t >= nextMoveT) {
      nextMoveT = t + 700 + Math.round(Math.random() * 500);
      const x = 200 + Math.round(Math.random() * 900), y = 120 + Math.round(Math.random() * 600);
      push({ t, kind: "move", label: `Move to ${x}, ${y}`, actionType: "move_click_mouse", params: { x, y, button: "left", clickType: "none", relative: false } });
    }
    syncDeck();
  }
  function start() {
    if (RS.phase === "recording") return;
    RS.phase = "recording"; RS.events = []; RS.review = null; RS._si = 0;
    poolIdx = 0; nextPoolT = 0; nextMoveT = 600;
    startedAt = Date.now();
    clearInterval(tickTimer); tickTimer = setInterval(tick, 100);
    syncDeck(); syncOverlay(); renderRight();
  }
  function stop(silent) {
    if (RS.phase !== "recording") return;
    clearInterval(tickTimer);
    RS.elapsed = Date.now() - startedAt;
    RS.phase = "review";
    const last = RS.events.length ? RS.events[RS.events.length - 1].t : 0;
    const duration = Math.max(RS.elapsed, last + 400, 1000);
    RS.review = { events: RS.events.slice(), duration, trim: [0, duration], removed: new Set(), merge: true, keepPauses: true, dropMouseNoise: false,
      name: "Recorded macro " + KF.fmt.hm(Date.now()), groupId: KF.state.selectedGroupId || KF.data.groups[0].id };
    syncDeck(); syncOverlay();
    if (!silent) renderRight();
  }
  async function toggle() {
    if (RS.phase === "recording") return stop();
    if (RS.phase === "review") {
      const ok = await KF.confirm({ title: "Start a new recording?", description: "The recording you are reviewing hasn’t been saved and will be discarded.", confirmLabel: "Record again", danger: true });
      if (!ok) return;
    }
    start();
  }

  const onKey = (e) => { if (e.key === "F9") { e.preventDefault(); toggle(); } };
  document.addEventListener("keydown", onKey);

  syncDeck(); syncOverlay(); renderRight();
  return () => {
    document.removeEventListener("keydown", onKey);
    if (RS.phase === "recording") stop(true);
    clearInterval(tickTimer);
    host.remove();
  };
}, { title: "Recorder", nav: "/recorder" });
