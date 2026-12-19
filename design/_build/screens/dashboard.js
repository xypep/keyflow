/* ==========================================================================
   #/dashboard (revision 3): small and focused, now editable.
   Widgets (default order): key figures · pinned macros · status · health.
   "Edit dashboard" (header) turns on edit mode:
     - every widget gets a bar with a drag handle, its title and an eye (hide/show);
     - reorder with the pointer (handle) or the keyboard (focus the handle, Alt+↑/↓ or Alt+←/→);
     - Key figures: "Choose figures" picks up to 3 of 5 (runs today, success rate, time saved,
       errors today, armed triggers);
     - Pinned macros: "Edit pins" picker, × on a card unpins, "Pin a macro" tile adds;
     - Done saves to localStorage['kf-dashboard'], Cancel / Esc discards, Reset restores defaults.
   Motion: none on regular visits (seen many times a day). Edit bars fade in (150 ms). A dragged
   widget lifts gently (shadow + 1% scale) and the others glide to their new place on drop
   (FLIP, 220 ms --ease-out). Keyboard moves are instant. Reduced motion: no movement.
   Only when the start animation hands over (KF.state.kfHandoff) do rail + sections settle in once.
   ========================================================================== */
const h = KF.h;
const D = KF.data;
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

const LS_KEY = "kf-dashboard";
const WIDGETS = {
  kpis: { title: "Key figures", icon: "hash", half: false },
  pinned: { title: "Pinned macros", icon: "pin", half: false },
  status: { title: "Status", icon: "activity", half: true, span: 5 },
  health: { title: "Health", icon: "alert-triangle", half: true, span: 7 },
};
const KPI_DEFS = {
  runs: { label: "Runs today", icon: "play", desc: "Compared with yesterday at this time" },
  success: { label: "Success rate · 7 days", icon: "check-circle", desc: "Runs without an error, last 7 days" },
  saved: { label: "Time saved · this week", icon: "timer", desc: "Estimated manual time saved" },
  errors: { label: "Errors today", icon: "alert-circle", desc: "Failed runs today vs yesterday" },
  armed: { label: "Armed triggers", icon: "zap", desc: "Hotkeys, timers and watchers ready to fire" },
};
const MAX_KPIS = 3, MAX_PINS = 8;

function defaultPins() {
  const pinned = D.macros.filter((m) => m.favorite).sort((a, b) => b.runCount - a.runCount).slice(0, 4);
  if (pinned.length < 4) D.macros.filter((m) => !m.favorite && m.enabled).sort((a, b) => b.runCount - a.runCount).slice(0, 4 - pinned.length).forEach((m) => pinned.push(m));
  return pinned.map((m) => m.id);
}
const defaults = () => ({ order: Object.keys(WIDGETS), hidden: [], kpis: ["runs", "success", "saved"], pins: defaultPins() });
const clone = (l) => JSON.parse(JSON.stringify(l));
function loadLayout() {
  const d = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (!s) return d;
    const order = (s.order || []).filter((id) => WIDGETS[id]);
    Object.keys(WIDGETS).forEach((id) => { if (!order.includes(id)) order.push(id); });
    const kpis = (s.kpis || []).filter((k) => KPI_DEFS[k]).slice(0, MAX_KPIS);
    const pins = Array.isArray(s.pins) ? s.pins.filter((id) => KF.macro(id)).slice(0, MAX_PINS) : d.pins;
    return { order, hidden: (s.hidden || []).filter((id) => WIDGETS[id]), kpis: kpis.length ? kpis : d.kpis, pins };
  } catch (e) { return d; }
}
function saveLayout(l) { try { localStorage.setItem(LS_KEY, JSON.stringify(l)); } catch (e) {} }

KF.route("/dashboard", (view) => {
  const root = KF.screen("dashboard", view);
  const handoff = KF.state.kfHandoff && !KF.reducedMotion();
  KF.state.kfHandoff = false;
  const offs = [];
  let inIdx = 0;
  let firstRender = true; // the hand-off entrance plays on the first render only, never in edit mode
  const enter = (el) => { if (handoff && firstRender) { el.classList.add("db-in"); el.style.setProperty("--i", inIdx++); } return el; };
  const openMacro = (id) => { const m = KF.macro(id); if (!m) return; KF.state.selectedMacroId = id; KF.state.selectedGroupId = m.groupId; KF.go("/macros/" + id); };

  const st = { edit: false, layout: loadLayout(), draft: null };
  const L = () => (st.edit ? st.draft : st.layout);

  /* ---- header ---- */
  const hr = new Date().getHours();
  const greet = hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening";
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  let head = null;
  function drawHead() {
    const actions = st.edit
      ? [
          KF.btn("Reset", { icon: "undo", variant: "ghost", onClick: resetDraft, tip: "Restore the default layout" }),
          KF.btn("Cancel", { onClick: () => exitEdit(false), tip: "Discard changes", kbd: "Esc" }),
          KF.btn("Done", { icon: "check", variant: "primary", onClick: () => exitEdit(true), class: "db-done" }),
        ]
      : [
          KF.btn("Edit dashboard", { icon: "layout", variant: "ghost", onClick: enterEdit, tip: "Reorder, hide and choose what the dashboard shows", class: "db-edit-btn" }),
          KF.btn("Insights", { icon: "chart", variant: "ghost", onClick: () => KF.go("/insights"), tip: "Usage chart, execution log, profiler" }),
          KF.tactile("New macro", { icon: "plus", size: "sm", onClick: () => KF.go("/macros"), tip: "Create a macro", kbd: "Ctrl+N" }),
        ];
    const n = KF.pageHead({ title: st.edit ? "Edit dashboard" : "Dashboard", sub: st.edit ? "Drag to reorder · the eye hides a widget · Done saves" : `${greet} · ${today}`, actions });
    if (head) head.replaceWith(n); else root.appendChild(n);
    head = n;
  }
  drawHead();
  const body = h("div.page-body.scroll");
  const wrap = h("div.db-wrap");
  const live = h("div.sr-only", { role: "status", "aria-live": "polite" });
  body.append(wrap, live);
  root.appendChild(body);
  const say = (t) => { live.textContent = ""; setTimeout(() => (live.textContent = t), 30); };

  /* ================= widget content builders ================= */

  /* ---- (a) key figures ---- */
  const U = D.usage;
  const rate = (arr) => 1 - sum(arr, (u) => u.errors) / Math.max(1, sum(arr, (u) => u.runs));
  const todayU = U[U.length - 1], yday = U[U.length - 2];
  const dayFrac = Math.max(0.15, (new Date().getHours() * 60 + new Date().getMinutes()) / 1440);
  const sign = (v) => (v >= 0 ? "+" : "−");
  function kpiData(k) {
    if (k === "runs") {
      const ydaySoFar = Math.round(yday.runs * dayFrac), d = (todayU.runs - ydaySoFar) / Math.max(1, ydaySoFar);
      return { value: KF.fmt.num(todayU.runs), delta: `${sign(d)}${Math.abs(d * 100).toFixed(0)}% vs yesterday`, dir: d >= 0 ? "up" : "down", good: d >= 0 };
    }
    if (k === "success") {
      const r7 = rate(U.slice(-7)), rPrev = rate(U.slice(-14, -7));
      return { value: (r7 * 100).toFixed(1), unit: "%", delta: `${sign(r7 - rPrev)}${Math.abs((r7 - rPrev) * 100).toFixed(1)} pts`, dir: r7 >= rPrev ? "up" : "down", good: r7 >= rPrev };
    }
    if (k === "saved") {
      const w = sum(U.slice(-7), (u) => u.savedMin), p = sum(U.slice(-14, -7), (u) => u.savedMin);
      return { value: (w / 60).toFixed(1), unit: "h", delta: `${sign(w - p)}${Math.abs(((w - p) / Math.max(1, p)) * 100).toFixed(0)}% vs last week`, dir: w >= p ? "up" : "down", good: w >= p };
    }
    if (k === "errors") {
      const ySo = Math.round(yday.errors * dayFrac), d = todayU.errors - ySo;
      return { value: KF.fmt.num(todayU.errors), delta: d === 0 ? "same as yesterday" : `${sign(d)}${Math.abs(d)} vs yesterday`, dir: d === 0 ? null : d > 0 ? "up" : "down", good: d <= 0 };
    }
    // armed
    const t = {};
    D.macros.filter((m) => m.enabled).forEach((m) => m.triggers.filter((x) => x.enabled).forEach((x) => (t[x.type] = (t[x.type] || 0) + 1)));
    if (KF.state.triggersPaused) return { value: "Paused", delta: "nothing fires", dir: null, good: false, warn: true };
    return { value: KF.fmt.num(D.engine.armedTriggers), delta: `${t.hotkey || 0} hotkeys · ${t.timer || 0} timers`, dir: null, good: null };
  }
  const kpi = (k) => {
    const def = KPI_DEFS[k], o = kpiData(k);
    const tone = o.warn ? "warn" : o.good == null ? "flat" : o.good ? "up" : "down";
    return h("div.card.card-solo.db-kpi", { dataset: { kpi: k } },
      h("div.db-kpi-label", null, KF.iconEl(def.icon, { size: 13 }), h("span", null, def.label)),
      h("div.db-kpi-row", null,
        h("span.db-kpi-value", null, o.value, o.unit ? h("span.db-kpi-unit", null, o.unit) : null),
        h("span", { class: "db-kpi-delta " + tone }, o.dir ? KF.iconEl(o.dir === "up" ? "arrow-up" : "arrow-down", { size: 11 }) : null, o.delta)));
  };
  function buildKpis() {
    const ks = L().kpis;
    return h("section.db-kpis", { "aria-label": "Key figures", style: { "--n": String(ks.length) } }, ks.map(kpi));
  }

  /* ---- (b) pinned macros ---- */
  const lastRunOf = (id) => D.runs.find((r) => r.macroId === id);
  const flatCount = (m) => { let n = 0; KF.walkActions(m.actions, () => n++); return n; };
  const liveRun = {}; // macroId → {index, total, label, result}
  let pinEls = {};
  function trigLine(m) {
    const t = m.triggers.find((x) => x.enabled) || m.triggers[0];
    if (!t) return h("span.db-pin-trig.t-faint", null, KF.iconEl("pointer", { size: 12 }), "Run manually");
    const d = KF.describeTrigger(t);
    if (t.type === "hotkey" && t.config.keys) return h("span.db-pin-trig", { html: KF.kbd(t.config.keys) });
    return h("span.db-pin-trig", null, KF.iconEl(d.icon || KF.triggerType(t.type).icon, { size: 12 }), h("span.t-trunc", null, d.detail || d.label));
  }
  function pinCard(m) {
    const g = KF.group(m.groupId) || {};
    const s = liveRun[m.id];
    const running = !st.edit && s && s.result == null;
    const card = h("article", { class: "card db-pin" + (running ? " is-running" : ""), "aria-labelledby": "db-pin-" + m.id, "aria-busy": running ? "true" : "false" });
    let action;
    if (st.edit) {
      action = h("button.db-unpin", { type: "button", "aria-label": `Unpin ${m.name}`, "data-tip": "Unpin", html: KF.icon("x", { size: 14 }) });
      action.addEventListener("click", () => { const l = L(); l.pins = l.pins.filter((id) => id !== m.id); refresh("pinned"); say(`${m.name} unpinned`); const f = KF.$(".db-unpin, .db-addpin", widgetEls.pinned); f && f.focus({ preventScroll: true }); });
    } else {
      action = h("button.db-play", { type: "button", "aria-label": running ? `Stop ${m.name}` : `Run ${m.name}`, "data-tip": running ? "Stop" : "Run now", html: KF.icon(running ? "stop" : "play-solid", { size: 14 }) });
      action.addEventListener("click", () => {
        if (running) { KF.state.running && KF.state.running.macro.id === m.id && KF.state.running.cancel(); return; }
        KF.runMacro(m.id);
      });
    }
    const lr = lastRunOf(m.id);
    let foot;
    if (running) {
      foot = h("div.db-pin-progress", { role: "status", "aria-live": "polite" },
        h("div.db-pin-step", null, h("span.t-trunc", null, s.label || "Starting…"), h("span.db-pin-count", null, `${Math.min(s.index + 1, s.total)}/${s.total}`)),
        h("div.progress", null, h("span", { style: { "--p": String(Math.max(0.04, (s.index + 1) / s.total)) } })));
    } else if (!st.edit && s && s.result) {
      const ok = s.result.status === "success";
      foot = h("div.db-pin-meta", { role: "status" }, h("span", { class: "dot " + (ok ? "dot-success" : s.result.status === "error" ? "dot-danger" : "") }),
        h("span", { class: ok ? "t-success" : s.result.status === "error" ? "t-danger" : "t-muted" }, ok ? `Finished in ${KF.fmt.ms(s.result.durationMs)}` : s.result.status === "error" ? "Failed just now" : "Cancelled"));
    } else {
      const rs = lr ? lr.status : "success";
      foot = h("div.db-pin-meta", null, h("span", { class: "dot " + (rs === "success" ? "dot-success" : rs === "error" ? "dot-danger" : "") }),
        h("span", null, m.lastRun ? "Last run " + KF.fmt.ago(m.lastRun) : "Never run"),
        rs === "error" ? h("span.t-danger", null, "· failed") : null);
    }
    const name = st.edit
      ? h("span.db-pin-name", { id: "db-pin-" + m.id }, m.name)
      : h("a.db-pin-name", { href: "#/macros/" + m.id, id: "db-pin-" + m.id, onClick: (e) => { e.preventDefault(); openMacro(m.id); } }, m.name);
    card.append(
      h("div.db-pin-top", null, h("span.cat-icon.cat-icon-sm", { style: { "--c": g.color }, html: KF.icon(g.icon || "zap") }), name, action),
      h("div.db-pin-mid", null, trigLine(m), h("span.db-pin-group.t-trunc", null, g.name || "")),
      foot);
    return card;
  }
  function drawPin(id) {
    const m = KF.macro(id); const old = pinEls[id]; if (!m || !old || !old.isConnected) return;
    const hadFocus = old.contains(document.activeElement) && document.activeElement.classList.contains("db-play");
    const n = pinCard(m); old.replaceWith(n); pinEls[id] = n;
    if (hadFocus) n.querySelector(".db-play").focus({ preventScroll: true });
  }
  function buildPinned() {
    pinEls = {};
    const grid = h("div.db-pins");
    const ms = L().pins.map((id) => KF.macro(id)).filter(Boolean);
    ms.forEach((m) => { const c = pinCard(m); pinEls[m.id] = c; grid.appendChild(c); });
    // The "Pin a macro" tile fills a gap in the last row; a full row adds via "Edit pins" in the bar instead.
    if (st.edit && ms.length < MAX_PINS && (ms.length % 4 !== 0 || !ms.length)) {
      const add = h("button.db-addpin", { type: "button", "aria-haspopup": "dialog" }, KF.iconEl("plus", { size: 14 }), h("span", null, "Pin a macro"));
      add.addEventListener("click", () => { const b = KF.$(".db-editpins", widgetEls.pinned); pinPicker(b || add); });
      grid.appendChild(add);
    }
    if (!st.edit && !ms.length) {
      grid.classList.add("is-empty");
      grid.appendChild(h("div.db-pins-empty", null, KF.iconEl("pin", { size: 16 }), h("span", null, "No pinned macros yet."), KF.btn("Edit pins", { size: "sm", variant: "ghost", onClick: () => { enterEdit(); setTimeout(() => { const b = KF.$(".db-editpins", wrap); b && pinPicker(b); }, 0); } })));
    }
    return h("section.panel.db-pinned", { "aria-labelledby": "db-pin-t" },
      h("div.panel-head", null, h("h2.panel-title#db-pin-t", { html: KF.icon("pin") + "Pinned macros" }), h("span.t-xs.t-faint", null, st.edit ? `${ms.length} of ${MAX_PINS} pins` : "Your favourites · run with one click"),
        st.edit ? null : h("div.panel-actions", null, h("a.db-link", { href: "#/macros" }, "All macros", KF.iconEl("arrow-right", { size: 12 })))),
      grid);
  }
  offs.push(KF.on("run:start", ({ macro }) => { if (!pinEls[macro.id]) return; liveRun[macro.id] = { index: -1, total: flatCount(macro), label: "Starting…", result: null }; drawPin(macro.id); }));
  offs.push(KF.on("run:step", ({ macro, action, index, status }) => {
    const s = liveRun[macro.id]; if (!s || status !== "running") return;
    s.index = index; s.label = KF.actionMeta(action.type).name;
    const el = pinEls[macro.id];
    const bar = el && el.querySelector(".progress > span");
    if (bar) { // update in place: the bar transitions, the card isn't rebuilt every step
      bar.style.setProperty("--p", String((index + 1) / s.total));
      el.querySelector(".db-pin-step .t-trunc").textContent = s.label;
      el.querySelector(".db-pin-count").textContent = `${index + 1}/${s.total}`;
    } else drawPin(macro.id);
  }));
  offs.push(KF.on("run:done", ({ macro, run }) => {
    const s = liveRun[macro.id]; if (!s) { drawHealth(); return; }
    s.result = run; drawPin(macro.id); drawHealth();
    setTimeout(() => { if (liveRun[macro.id] === s) { delete liveRun[macro.id]; drawPin(macro.id); } }, 2600);
  }));

  /* ---- (c) status ---- */
  const trig = {};
  D.macros.filter((m) => m.enabled).forEach((m) => m.triggers.filter((t) => t.enabled).forEach((t) => (trig[t.type] = (trig[t.type] || 0) + 1)));
  const armed = D.engine.armedTriggers;
  const other = armed - (trig.hotkey || 0) - (trig.timer || 0);
  const tgMacros = D.macros.filter((m) => { let f = false; KF.walkActions(m.actions, (a) => { if (KF.actionMeta(a.type).category === "telegram") f = true; }); return f; });
  let statusList = null, armSwitch = null;
  function setPaused(on, silent) {
    KF.emit("triggers:pause", { paused: on });
    armSwitch && armSwitch.setChecked(!on, true);
    drawStatus();
    if (L().kpis.includes("armed")) refresh("kpis");
    if (silent) return;
    if (on) KF.toast({ title: "All triggers paused", description: `${armed} triggers won't fire until you resume.`, icon: "pause", action: { label: "Undo", onClick: () => setPaused(false, true) } });
    else KF.toast({ type: "success", title: "Triggers armed again" });
  }
  const sRow = (o) => h("div.db-srow", { role: "listitem" },
    h("span", { class: "db-sicon" + (o.tone ? " is-" + o.tone : ""), html: KF.icon(o.icon, { size: 14 }) }),
    h("div.db-srow-text", null, h("div.db-srow-title", null, o.title, o.badge || null), h("div.db-srow-sub", null, o.sub)),
    o.trail || null);
  function drawStatus() {
    if (!statusList) return;
    const paused = !!KF.state.triggersPaused;
    const tgOk = !!(D.settings.telegramBotToken || "").trim();
    statusList.replaceChildren(
      sRow({ icon: "cpu", tone: "ok", title: "Engine", badge: h("span.badge.badge-success", null, "Connected"), sub: `${D.engine.engine} · ${D.engine.runtime}`,
        trail: h("span.db-strail.t-num", null, "12 ms") }),
      sRow({ icon: "zap", tone: paused ? "warn" : "ok", title: paused ? "Triggers paused" : `${armed} triggers armed`,
        sub: paused ? "Nothing fires until you resume" : `${trig.hotkey || 0} hotkeys · ${trig.timer || 0} timers · ${other} other`,
        trail: h("label.db-strail.db-arm", { "data-tip": "Pause or resume all triggers" }, h("span.t-xs.t-muted", null, paused ? "Paused" : "Armed"), armSwitch) }),
      sRow({ icon: "send", tone: tgOk ? "ok" : "warn", title: "Telegram", badge: tgOk ? h("span.badge.badge-success", null, "Bot connected") : h("span.badge.badge-warning", null, "Not set up"),
        sub: tgOk ? `${tgMacros.length} macros send messages` : `No bot token · ${tgMacros.length} macros need it`,
        trail: KF.btn(tgOk ? "Manage" : "Set up", { size: "sm", onClick: () => KF.go("/settings?s=telegram") }) }));
  }
  function buildStatus() {
    statusList = h("div.db-status-list", { role: "list" });
    armSwitch = KF.switch({ checked: !KF.state.triggersPaused, ariaLabel: "Triggers armed", onChange: (v) => setPaused(!v) });
    drawStatus();
    return h("section.panel.db-status", { "aria-labelledby": "db-st-t" },
      h("div.panel-head", null, h("h2.panel-title#db-st-t", { html: KF.icon("activity") + "Status" })),
      h("div.card", null, statusList));
  }

  /* ---- (d) health warnings ---- */
  let healthList = null, healthCount = null, showAll = false;
  function issues() {
    const out = [];
    const missing = D.engine.missingPaths || [];
    D.macros.forEach((m) => {
      let path = null;
      KF.walkActions(m.actions, (a) => { if (path) return; Object.values(a.params || {}).forEach((v) => { if (!path && typeof v === "string" && missing.some((p) => v.toLowerCase().startsWith(p.toLowerCase()))) path = v; }); });
      if (path) out.push({ m, kind: "path", tone: "warn", icon: "folder", text: `Path not found: ${path}`, rank: 1 });
      if (m.enabled && !m.triggers.some((t) => t.enabled)) out.push({ m, kind: "trigger", tone: "warn", icon: "zap", text: m.triggers.length ? "All triggers are off · it only runs by hand" : "No trigger · it only runs by hand", rank: 2 });
      const lr = D.runs.find((r) => r.macroId === m.id);
      if (lr && lr.status === "error") out.push({ m, kind: "failed", tone: "danger", icon: "alert-circle", text: lr.error || "Last run failed", when: lr.timestamp, rank: 0 });
    });
    out.sort((a, b) => a.rank - b.rank || (b.when || 0) - (a.when || 0));
    // Lead with the worst issue of each kind, so one noisy kind can't hide the others.
    const lead = [], seen = {};
    out.forEach((it) => { if (!seen[it.kind]) { seen[it.kind] = 1; lead.push(it); } });
    return lead.concat(out.filter((it) => !lead.includes(it)));
  }
  const KIND = { failed: "Last run failed", path: "Missing path", trigger: "No trigger" };
  function drawHealth() {
    if (!healthList || !healthList.isConnected) return;
    const list = issues();
    healthCount.textContent = String(list.length);
    healthCount.className = "badge " + (list.some((i) => i.tone === "danger") ? "badge-danger" : list.length ? "badge-warning" : "badge-success");
    healthList.replaceChildren();
    if (!list.length) {
      healthList.appendChild(h("div.db-healthy", null, KF.iconEl("check-circle", { size: 16 }), h("span", null, "All macros look healthy.")));
      return;
    }
    const max = showAll ? list.length : 4;
    list.slice(0, max).forEach((it) => {
      const fix = KF.btn("Fix", { size: "sm", iconRight: "arrow-right", ariaLabel: `Fix ${it.m.name}: ${KIND[it.kind]}`, onClick: () => openMacro(it.m.id) });
      healthList.appendChild(h("div.db-hrow", { role: "listitem" },
        h("span", { class: "db-sicon is-" + it.tone, html: KF.icon(it.icon, { size: 14 }) }),
        h("div.db-srow-text", null,
          h("div.db-srow-title", null, h("span.t-trunc", null, it.m.name), h("span", { class: "db-kind is-" + it.tone }, KIND[it.kind])),
          h("div.db-srow-sub", { title: it.text }, it.when ? `${KF.fmt.ago(it.when)} · ${it.text}` : it.text)),
        fix));
    });
    if (list.length > 4) healthList.appendChild(h("div.db-hmore", null, KF.btn(showAll ? "Show fewer" : `Show ${list.length - 4} more`, { size: "sm", variant: "ghost", iconRight: showAll ? "chevron-up" : "chevron-down", onClick: () => { showAll = !showAll; drawHealth(); } })));
  }
  function buildHealth() {
    healthList = h("div.db-health-list", { role: "list" });
    healthCount = h("span.badge");
    const sec = h("section.panel.db-health", { "aria-labelledby": "db-h-t" },
      h("div.panel-head", null, h("h2.panel-title#db-h-t", { html: KF.icon("alert-triangle") + "Health" }), healthCount,
        h("div.panel-actions", null, h("span.t-xs.t-faint", null, "Macros that need attention"))),
      h("div.card", null, healthList));
    setTimeout(drawHealth, 0);
    return sec;
  }
  const BUILD = { kpis: buildKpis, pinned: buildPinned, status: buildStatus, health: buildHealth };

  /* ================= layout + edit mode ================= */
  let widgetEls = {};
  function editBar(id) {
    const W = WIDGETS[id];
    const hidden = L().hidden.includes(id);
    const pos = L().order.indexOf(id) + 1, total = L().order.length;
    const grip = h("button.db-grip", { type: "button", "aria-label": `Move ${W.title}, position ${pos} of ${total}`, "aria-roledescription": "drag handle", "aria-describedby": "db-edit-help", "data-tip": "Drag, or Alt+↑ ↓" , html: KF.icon("grip", { size: 14 }) });
    grip.addEventListener("pointerdown", (e) => startDrag(e, id, grip));
    grip.addEventListener("keydown", (e) => {
      if (!e.altKey) return;
      const d = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      moveBy(id, d);
    });
    const eye = h("button.db-eye", { type: "button", "aria-pressed": String(!hidden), "aria-label": `${hidden ? "Show" : "Hide"} ${W.title}`, "data-tip": hidden ? "Show on dashboard" : "Hide from dashboard", html: KF.icon(hidden ? "eye-off" : "eye", { size: 14 }) });
    eye.addEventListener("click", () => {
      const l = L();
      l.hidden = hidden ? l.hidden.filter((x) => x !== id) : l.hidden.concat(id);
      render({ focus: `[data-w="${id}"] .db-eye` });
      say(`${W.title} ${hidden ? "shown" : "hidden"}`);
    });
    const extra = [];
    if (id === "kpis") { const b = KF.btn("Choose figures", { size: "sm", variant: "ghost", icon: "sliders", class: "db-choose" }); b.setAttribute("aria-haspopup", "dialog"); b.addEventListener("click", () => kpiPicker(b)); extra.push(b); }
    if (id === "pinned") { const b = KF.btn("Edit pins", { size: "sm", variant: "ghost", icon: "pin", class: "db-editpins" }); b.setAttribute("aria-haspopup", "dialog"); b.addEventListener("click", () => pinPicker(b)); extra.push(b); }
    return h("div.db-ebar", null, grip,
      h("span.db-ebar-title", null, KF.iconEl(W.icon, { size: 13 }), h("span", null, W.title),
        id === "pinned" ? h("span.db-ebar-meta", null, `${L().pins.length} of ${MAX_PINS}`) : null,
        id === "kpis" ? h("span.db-ebar-meta", null, `${L().kpis.length} of ${MAX_KPIS}`) : null,
        hidden ? h("span.badge.badge-outline", null, "Hidden") : null),
      h("span.spacer"), ...extra, eye);
  }
  function widget(id) {
    const el = h("div", { class: "db-w" + (L().hidden.includes(id) ? " is-hidden" : ""), dataset: { w: id } });
    if (st.edit) el.appendChild(editBar(id));
    const content = BUILD[id]();
    const bodyEl = h("div.db-w-body", null, content);
    // While editing, the widget's own controls are inert (no accidental runs) – except the pin editor.
    if (st.edit && id !== "pinned") bodyEl.inert = true;
    el.appendChild(bodyEl);
    widgetEls[id] = el;
    return el;
  }
  // Rebuild only a widget's content (the edit bar, and any popover anchored to it, stays put)
  function refresh(id) {
    const el = widgetEls[id]; if (!el) return;
    const old = KF.$(".db-w-body", el);
    const nb = h("div.db-w-body", null, BUILD[id]());
    if (st.edit && id !== "pinned") nb.inert = true;
    old.replaceWith(nb);
    const meta = KF.$(".db-ebar-meta", el);
    if (meta) meta.textContent = id === "pinned" ? `${L().pins.length} of ${MAX_PINS}` : `${L().kpis.length} of ${MAX_KPIS}`;
  }
  let dropLine = null;
  function render(o) {
    o = o || {};
    widgetEls = {};
    wrap.replaceChildren();
    wrap.classList.toggle("is-editing", st.edit);
    if (st.edit) {
      wrap.appendChild(h("p.db-edit-help#db-edit-help", null, KF.iconEl("grip", { size: 13 }),
        h("span", { html: `Drag a handle to reorder · or focus it and press ${KF.kbd("Alt")} + ${KF.kbd("up")} / ${KF.kbd("down")} · the eye hides a widget` })));
    }
    const ids = L().order.filter((id) => st.edit || !L().hidden.includes(id));
    if (!ids.length) {
      wrap.appendChild(h("div.db-allhidden", null, KF.empty({ icon: "layout", title: "Everything is hidden", description: "Your dashboard has no widgets. Bring some back in edit mode.", actions: [KF.btn("Edit dashboard", { icon: "layout", onClick: enterEdit })] })));
      return;
    }
    // Consecutive half-width widgets (status, health) share a row; a lone one spans the full width.
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i], b = ids[i + 1];
      if (WIDGETS[a].half && b && WIDGETS[b].half) {
        wrap.appendChild(enter(h("div.db-row.is-pair", { style: { gridTemplateColumns: `minmax(0, ${WIDGETS[a].span}fr) minmax(0, ${WIDGETS[b].span}fr)` } }, widget(a), widget(b))));
        i++;
      } else wrap.appendChild(enter(h("div.db-row", null, widget(a))));
    }
    dropLine = h("div.db-drop", { "aria-hidden": "true" });
    wrap.appendChild(dropLine);
    if (o.focus) { const f = KF.$(o.focus, wrap); f && f.focus({ preventScroll: false }); }
    firstRender = false;
  }

  /* FLIP: widgets glide from where they were to where they are now (pointer only, no reduced motion) */
  function withFlip(mutate, animate) {
    const before = {};
    KF.$$(".db-w", wrap).forEach((el) => (before[el.dataset.w] = el.getBoundingClientRect()));
    mutate();
    if (!animate || KF.reducedMotion()) return;
    KF.$$(".db-w", wrap).forEach((el) => {
      const a = before[el.dataset.w]; if (!a) return;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left, dy = a.top - b.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: EASE_OUT });
    });
  }
  function moveTo(id, index, animate) {
    const order = L().order.filter((x) => x !== id);
    order.splice(KF.clamp(index, 0, order.length), 0, id);
    const changed = order.join() !== L().order.join();
    withFlip(() => { L().order = order; render({ focus: `[data-w="${id}"] .db-grip` }); }, animate && changed);
    return changed;
  }
  function moveBy(id, d) {
    const i = L().order.indexOf(id);
    const n = KF.clamp(i + d, 0, L().order.length - 1);
    if (n === i) { say(`${WIDGETS[id].title} is already ${d < 0 ? "first" : "last"}`); return; }
    moveTo(id, n, false); // keyboard: instant
    say(`${WIDGETS[id].title} moved to position ${n + 1} of ${L().order.length}`);
  }

  /* Pointer drag: the handle captures the pointer; the widget lifts and follows; a bronze line shows
     where it will land; on drop everything glides into place. Esc cancels. */
  let drag = null;
  function startDrag(e, id, grip) {
    if (e.button !== 0 || drag) return; // one pointer at a time
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const el = widgetEls[id];
    drag = { id, el, grip, x0: e.clientX, y0: e.clientY, on: false, target: null, pointerId: e.pointerId };
    const move = (ev) => {
      if (ev.pointerId !== drag.pointerId) return;
      const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
      if (!drag.on) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.on = true;
        el.classList.add("is-lifted");
        wrap.classList.add("is-dragging-any");
        KF.closePopovers();
      }
      el.style.transform = `translate(${dx}px, ${dy}px) scale(1.01)`;
      findTarget(ev.clientX, ev.clientY);
    };
    const end = (ev, cancel) => {
      if (ev && ev.pointerId !== drag.pointerId) return;
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      grip.removeEventListener("pointercancel", cancelEv);
      window.removeEventListener("keydown", esc, true);
      const d = drag; drag = null;
      wrap.classList.remove("is-dragging-any");
      if (dropLine) dropLine.classList.remove("is-on");
      if (!d.on) return;
      if (!cancel && d.target) {
        const o2 = L().order.filter((x) => x !== d.id);
        o2.splice(o2.indexOf(d.target.id) + (d.target.after ? 1 : 0), 0, d.id);
        if (o2.join() === L().order.join()) cancel = true; // dropped where it was
      }
      if (cancel || !d.target) {
        // glide back
        const r0 = el.getBoundingClientRect();
        el.style.transform = ""; el.classList.remove("is-lifted");
        const r1 = el.getBoundingClientRect();
        if (!KF.reducedMotion()) el.animate([{ transform: `translate(${r0.left - r1.left}px, ${r0.top - r1.top}px)` }, { transform: "none" }], { duration: 200, easing: EASE_OUT });
        grip.focus({ preventScroll: true });
        return;
      }
      const order = L().order.filter((x) => x !== d.id);
      let idx = order.indexOf(d.target.id) + (d.target.after ? 1 : 0);
      if (moveTo(d.id, idx, true)) say(`${WIDGETS[d.id].title} moved to position ${idx + 1} of ${L().order.length}`);
    };
    const up = (ev) => end(ev, false);
    const cancelEv = (ev) => end(ev, true);
    const esc = (ev) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); end(null, true); } };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
    grip.addEventListener("pointercancel", cancelEv);
    window.addEventListener("keydown", esc, true);
  }
  function findTarget(x, y) {
    const others = KF.$$(".db-w", wrap).filter((el) => el !== drag.el);
    let best = null, bestD = Infinity;
    others.forEach((el) => {
      const r = el.getBoundingClientRect();
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dist = Math.hypot(dx, dy);
      if (dist < bestD) { bestD = dist; best = { el, r }; }
    });
    if (!best || bestD > 120) { drag.target = null; dropLine.classList.remove("is-on"); return; }
    const { el, r } = best;
    const inPair = el.parentElement.classList.contains("is-pair");
    const horizontal = inPair && y > r.top && y < r.bottom; // beside a half-width widget
    const after = horizontal ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
    drag.target = { id: el.dataset.w, after };
    const wr = wrap.getBoundingClientRect();
    const s = dropLine.style;
    if (horizontal) {
      const lx = (after ? r.right + 6 : r.left - 6) - wr.left;
      Object.assign(s, { left: lx - 1 + "px", top: r.top - wr.top + "px", width: "2px", height: r.height + "px" });
    } else {
      const ly = (after ? r.bottom + 8 : r.top - 8) - wr.top;
      const row = el.parentElement.getBoundingClientRect();
      Object.assign(s, { left: row.left - wr.left + "px", top: ly - 1 + "px", width: row.width + "px", height: "2px" });
    }
    dropLine.classList.add("is-on");
  }

  /* ---- pickers ---- */
  function kpiPicker(anchor) {
    const list = h("div.db-pick-list", { role: "group", "aria-label": "Key figures to show" });
    const count = h("span.db-pick-count");
    const draw = () => {
      const sel = L().kpis;
      count.textContent = `${sel.length} of ${MAX_KPIS} selected`;
      list.replaceChildren(...Object.keys(KPI_DEFS).map((k) => {
        const on = sel.includes(k);
        const cb = KF.checkbox({
          checked: on, disabled: !on && sel.length >= MAX_KPIS,
          onChange: (v) => {
            const l = L();
            if (v && l.kpis.length < MAX_KPIS) l.kpis = Object.keys(KPI_DEFS).filter((x) => x === k || l.kpis.includes(x));
            else if (!v && l.kpis.length > 1) l.kpis = l.kpis.filter((x) => x !== k);
            draw(); refresh("kpis");
            const again = KF.$(`[data-k="${k}"] input`, list); again && again.focus();
          },
        });
        cb.classList.add("db-pick-row");
        cb.dataset.k = k;
        cb.querySelector("span") && cb.querySelector("span").remove();
        cb.appendChild(h("span.db-pick-text", null, h("span.db-pick-name", null, KF.iconEl(KPI_DEFS[k].icon, { size: 13 }), KPI_DEFS[k].label), h("span.db-pick-desc", null, KPI_DEFS[k].desc)));
        if (on && sel.length === 1) cb.input.disabled = true; // keep at least one
        return cb;
      }));
    };
    draw();
    KF.popover(anchor, h("div.db-pick", null, h("div.db-pick-head", null, h("span.db-pick-title", null, "Show up to 3 figures"), count), list), { placement: "bottom-end", width: 300, class: "db-pop" });
  }
  function pinPicker(anchor) {
    const input = h("input.input.input-sm", { type: "search", placeholder: "Search macros", "aria-label": "Search macros to pin", autocomplete: "off" });
    const list = h("div.db-pick-list.scroll.db-pin-pick", { role: "group", "aria-label": "Macros to pin" });
    const count = h("span.db-pick-count");
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      const sel = L().pins;
      count.textContent = `${sel.length} of ${MAX_PINS} pinned`;
      const ms = D.macros.filter((m) => !q || (m.name + " " + ((KF.group(m.groupId) || {}).name || "")).toLowerCase().includes(q))
        .sort((a, b) => (sel.includes(b.id) - sel.includes(a.id)) || b.runCount - a.runCount);
      if (!ms.length) { list.replaceChildren(h("div.db-pick-empty", null, `No macro matches “${input.value}”`)); return; }
      list.replaceChildren(...ms.map((m) => {
        const on = sel.includes(m.id);
        const g = KF.group(m.groupId) || {};
        const cb = KF.checkbox({
          checked: on, disabled: !on && sel.length >= MAX_PINS,
          onChange: (v) => {
            const l = L();
            if (v && l.pins.length < MAX_PINS && !l.pins.includes(m.id)) l.pins = l.pins.concat(m.id);
            else if (!v) l.pins = l.pins.filter((x) => x !== m.id);
            count.textContent = `${l.pins.length} of ${MAX_PINS} pinned`;
            KF.$$(".db-pick-row", list).forEach((row) => { const i = row.input; if (!i.checked) i.disabled = l.pins.length >= MAX_PINS; });
            refresh("pinned");
            say(`${m.name} ${v ? "pinned" : "unpinned"}`);
          },
        });
        cb.classList.add("db-pick-row");
        cb.querySelector("span") && cb.querySelector("span").remove();
        cb.appendChild(h("span.db-pick-text", null, h("span.db-pick-name", null, h("span.cat-dot", { style: { "--c": g.color } }), h("span.t-trunc", null, m.name)), h("span.db-pick-desc", null, `${g.name || ""} · ${KF.fmt.num(m.runCount)} runs`)));
        return cb;
      }));
    };
    input.addEventListener("input", draw);
    input.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); const f = KF.$("input.checkbox:not(:disabled)", list); f && f.focus(); } });
    draw();
    KF.popover(anchor, h("div.db-pick", null, h("div.db-pick-head", null, h("span.db-pick-title", null, "Pinned macros"), count), h("div.db-pick-search", null, input), list,
      h("div.db-pick-foot", null, `Up to ${MAX_PINS} · shown in the order you pin them`)), { placement: "bottom-end", width: 320, class: "db-pop" });
  }

  /* ---- mode switches ---- */
  function enterEdit() {
    if (st.edit) return;
    st.edit = true; st.draft = clone(st.layout);
    drawHead(); render();
    const f = KF.$(".db-grip", wrap); f && KF.lastInput() === "keyboard" && f.focus();
    say("Editing the dashboard. Done saves, Escape cancels.");
  }
  function exitEdit(save) {
    if (!st.edit) return;
    KF.closePopovers();
    if (save) { st.layout = st.draft; saveLayout(st.layout); }
    st.edit = false; st.draft = null;
    drawHead(); render();
    if (save) KF.toast({ type: "success", title: "Dashboard saved", description: "Your layout is kept on this computer." });
    const b = KF.$(".db-edit-btn", root); b && b.focus({ preventScroll: true });
  }
  function resetDraft() {
    const prev = clone(st.draft);
    withFlip(() => { st.draft = defaults(); render(); }, KF.lastInput() !== "keyboard");
    KF.toast({ title: "Default layout restored", description: "Press Done to keep it.", icon: "undo", action: { label: "Undo", onClick: () => { if (st.edit) { st.draft = prev; render(); } } } });
  }
  const onKey = (e) => {
    if (!st.edit || e.key !== "Escape" || e.defaultPrevented) return;
    if (document.querySelector(".popover[data-state=open], .dialog-backdrop, .cmdk-backdrop")) return;
    e.preventDefault(); exitEdit(false);
  };
  document.addEventListener("keydown", onKey);
  offs.push(() => document.removeEventListener("keydown", onKey));

  render();

  /* ---- hand-over from the start animation: rail + sections settle in once ---- */
  if (handoff) {
    root.classList.add("is-handoff");
    const rail = document.querySelector(".rail");
    rail && rail.animate([{ opacity: 0, transform: "translateX(-6px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 80, easing: EASE_OUT, fill: "backwards" });
    view.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: EASE_OUT, fill: "backwards" });
  }

  return () => { offs.forEach((f) => f()); KF.closePopovers(); };
}, { title: "Dashboard", nav: "/dashboard" });
