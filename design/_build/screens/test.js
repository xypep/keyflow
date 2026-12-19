/* #/test: the test window. Pick a macro, choose dry run or live, run it and
   watch the steps stream in with status, timing and values; then compare
   expected vs actual (word diff) and previous vs current (timing deltas).
   Everything is simulated locally; live runs also drive the title-bar pill. */
const { h } = KF;

/* ---------- state that survives route changes ---------- */
const TS = KF.state.test || (KF.state.test = { macroId: null, mode: "dry", inject: false, tab: "expected", runs: {}, runNo: 0 });

/* ---------- small utilities ---------- */
const hash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
const rnd = (seed) => (hash(seed) % 10000) / 10000;
const catOf = (type) => (KF.actionMeta(type) || {}).category || "text";
const nameOf = (type) => (KF.actionMeta(type) || {}).name || type;

/** Word-level diff (LCS) → [{op:'eq'|'del'|'ins', text}] */
function wordDiff(a, b) {
  const A = String(a).split(/(\s+)/), B = String(b).split(/(\s+)/);
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  const push = (op, t) => { const l = out[out.length - 1]; if (l && l.op === op) l.text += t; else out.push({ op, text: t }); };
  while (i < n && j < m) { if (A[i] === B[j]) { push("eq", A[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push("del", A[i++]); else push("ins", B[j++]); }
  while (i < n) push("del", A[i++]);
  while (j < m) push("ins", B[j++]);
  return out;
}
function diffSide(parts, side) {
  const f = document.createDocumentFragment();
  parts.forEach((p) => {
    if (p.op === "eq") f.appendChild(document.createTextNode(p.text));
    else if (p.op === "del" && side === "a") f.appendChild(h("del.tw-del", null, p.text));
    else if (p.op === "ins" && side === "b") f.appendChild(h("ins.tw-ins", null, p.text));
  });
  return f;
}

/* ---------- build the step plan for a macro ---------- */
function evalCondition(cond, macro) {
  if (!cond) return true;
  if (cond.type === "variable_contains") {
    const v = (macro.variables.find((x) => x.name === cond.variable) || {}).value || "";
    if (/\b0 failed\b/.test(v) && cond.value === "failed") return false;
    return v.includes(cond.value);
  }
  return true;
}
function plan(macro) {
  const steps = [];
  const walk = (list, depth, skipWhy) => list.forEach((a) => {
    steps.push({ a, depth, skip: skipWhy || null });
    if (a.type === "if_then_else") {
      const yes = evalCondition(a.params.condition, macro);
      walk(a.thenActions || [], depth + 1, skipWhy || (yes ? null : "then branch not taken"));
      walk(a.elseActions || [], depth + 1, skipWhy || (yes ? "else branch not taken" : null));
    } else if (a.type === "switch_case") {
      (a.children || []).forEach((c, i) => walk([c], depth + 1, skipWhy || (i === 0 ? null : "other case")));
    } else if (a.children) walk(a.children, depth + 1, skipWhy);
  });
  walk(macro.actions, 0, null);
  return steps;
}

/* ---------- simulate one step → {ms, value, actual, status} ---------- */
function simulate(step, mode, macro, runNo, failHere) {
  const a = step.a, p = a.params || {};
  const expected = KF.describeAction(a) || nameOf(a.type);
  const j = rnd(a.id + ":" + runNo + mode);
  const dry = mode === "dry";
  const vars = Object.fromEntries((macro.variables || []).map((v) => [v.name, v.value]));
  let ms = dry ? 1 + Math.round(j * 4) : Math.round(8 + j * 40), value = dry ? "Not executed" : "OK", actual = expected, status = "success";

  switch (a.type) {
    case "pause": ms = dry ? 0 : Math.round((p.duration || 0) * (1 + j * 0.04)); value = dry ? "Skipped in dry run" : "Waited " + KF.fmt.ms(ms); break;
    case "pause_until": ms = dry ? 2 : Math.round(1200 + j * 1600); value = dry ? "Assumed true" : "Met after " + KF.fmt.ms(ms); break;
    case "activate_app": ms = dry ? 2 : Math.round(180 + j * 260); value = dry ? "Would focus " + p.appName : "Focused · pid " + (4000 + Math.round(j * 9000)); break;
    case "manipulate_window": value = dry ? "Would " + p.action : "State: " + p.action + "d"; break;
    case "move_window": value = dry ? "Would move" : `x ${p.x}, y ${p.y}`; break;
    case "resize_window": {
      if (!dry && p.height > 1392) { const hh = 1392; actual = expected.replace(String(p.height), String(hh)); value = `Clamped to work area · ${p.width} × ${hh}`; status = "warn"; }
      else value = dry ? "Would resize" : `${p.width} × ${p.height}`;
      break;
    }
    case "open_url": ms = dry ? 1 : Math.round(420 + j * 500); value = dry ? "URL valid" : "HTTP 200 · new tab"; break;
    case "display_text": value = dry ? "Would show" : "Shown " + KF.fmt.ms(p.duration || 2000); break;
    case "display_progress": value = p.action === "hide" ? "Hidden" : dry ? "Would show" : "0 / " + (p.max || 100); break;
    case "copy": case "cut": value = dry ? "Clipboard untouched" : "Clipboard · " + (12 + Math.round(j * 30)) + " chars"; break;
    case "paste": value = dry ? "Would paste" : "Pasted " + (12 + Math.round(j * 30)) + " chars"; break;
    case "filter_clipboard": value = dry ? "Filter " + (p.filter || "") : "“Quarterly review” → “QUARTERLY REVIEW”"; break;
    case "type_text": case "insert_text_by_pasting": value = dry ? "Would type " + String(p.text || "").length + " chars" : "Typed " + String(p.text || "").length + " chars"; break;
    case "type_keystroke": value = dry ? "Would press" : "Sent"; break;
    case "execute_shell_script": ms = dry ? 3 : Math.round(6200 + j * 3400); value = dry ? (p.variable ? p.variable + " ← (simulated)" : "Not executed") : "exit 0" + (p.variable && vars[p.variable] ? " · " + p.variable + " = “" + vars[p.variable] + "”" : ""); break;
    case "set_variable": value = `${p.variable} = “${p.value}”`; break;
    case "if_then_else": value = dry ? "Assumed: " + (evalCondition(p.condition, macro) ? "then" : "else") : "→ " + (evalCondition(p.condition, macro) ? "then" : "else") + " branch"; break;
    case "for_each": value = dry ? "Iterates (simulated)" : "3 items · showing 1st"; break;
    case "switch_case": value = "→ case “" + ((p.cases || [])[0] || {}).value + "”"; break;
    case "system_notification": value = dry ? "Would notify" : "Toast shown"; break;
    case "beep": ms = dry ? 0 : p.duration || 300; value = dry ? "Muted" : (p.frequency || 440) + " Hz"; break;
    case "log": value = "Written to log"; break;
    case "comment": ms = 0; value = "—"; break;
  }
  if (failHere) {
    status = "error";
    const why = { execute_shell_script: "exit code 1", pause_until: "Timed out after 15 s", activate_app: "App not running", open_url: "DNS lookup failed", move_file: "Access denied" }[a.type] || "Target not found";
    value = dry ? "Validation: " + why : "Error: " + why;
  }
  return { ms, value, actual, expected, status };
}

/* ---------- status icon ---------- */
function statusEl(s) {
  const map = {
    running: h("span.spinner.tw-spin", { role: "img", "aria-label": "Running" }),
    success: h("span.tw-st.is-ok", { role: "img", "aria-label": "Passed", html: KF.icon("check", { size: 12 }) }),
    warn: h("span.tw-st.is-warn", { role: "img", "aria-label": "Differs", html: KF.icon("diff", { size: 12 }) }),
    error: h("span.tw-st.is-err", { role: "img", "aria-label": "Failed", html: KF.icon("x", { size: 12 }) }),
    cancelled: h("span.tw-st.is-skip", { role: "img", "aria-label": "Stopped", html: KF.icon("stop", { size: 12 }) }),
    skipped: h("span.tw-st.is-skip", { role: "img", "aria-label": "Skipped", html: KF.icon("minus", { size: 12 }) }),
  };
  return map[s] || map.skipped;
}

/* ====================================================================== */
KF.route("/test", (view) => {
  const root = KF.screen("test", view);
  // First visit opens the richest sample (Morning workspace); afterwards the choice sticks.
  if (!TS.macroId || !KF.macro(TS.macroId)) TS.macroId = "m-06";

  let current = null;          // run being shown
  let timer = null;            // pacing timer
  let selected = -1;           // selected step index (feed ↔ comparison)

  /* ---------- header + toolbar ---------- */
  const runBtn = KF.tactile("Run", { icon: "play", variant: "accent", kbd: "F5", tip: "Run", onClick: () => start(false) });
  runBtn.setAttribute("data-tip-kbd", "F5");
  const rerunBtn = KF.btn("Re-run", { icon: "refresh", tip: "Run again and compare with this run", kbd: null, onClick: () => start(true) });
  rerunBtn.setAttribute("data-tip-kbd", "Ctrl+Shift+F5");
  const stopBtn = KF.btn("Stop", { icon: "stop", variant: "danger", onClick: () => stop() });
  stopBtn.setAttribute("data-tip", "Stop"); stopBtn.setAttribute("data-tip-kbd", "Shift+F5");

  root.appendChild(KF.pageHead({ title: "Test window", sub: "Run a macro step by step and check what actually happened", icon: "flask", actions: [stopBtn, rerunBtn, runBtn] }));

  const macroSel = KF.select({
    options: KF.data.macros.map((m) => ({ value: m.id, label: m.name, icon: "zap" })),
    value: TS.macroId, width: 240, ariaLabel: "Macro to test",
    onChange: (v) => { TS.macroId = v; KF.state.selectedMacroId = v; renderIdle(); },
  });
  const modeSeg = KF.segmented({
    ariaLabel: "Run mode", value: TS.mode,
    options: [{ value: "dry", label: "Dry run", icon: "eye", tip: "Walk the steps without sending input" }, { value: "live", label: "Live", icon: "zap", tip: "Really send keys, clicks and commands" }],
    onChange: (v) => { TS.mode = v; syncMode(); },
  });
  const injectSw = KF.switch({ label: "Simulate a failure", checked: TS.inject, size: "sm", onChange: (v) => (TS.inject = v) });
  const liveNote = h("span.tw-live-note", { role: "note" }, KF.iconEl("alert-triangle", { size: 13 }), "Live mode sends real input to Windows");
  const trig = h("span.tw-trig");
  root.appendChild(h("div.toolbar.tw-toolbar", null,
    h("span.t-label", null, "Macro"), macroSel, trig,
    h("span.divider-v"), modeSeg, liveNote,
    h("span.spacer"), injectSw));

  /* ---------- body: feed | comparison ---------- */
  const progress = h("div.progress", { role: "progressbar", "aria-label": "Run progress", "aria-valuemin": "0", "aria-valuemax": "100" }, h("span"));
  const sumSteps = h("span.t-num"), sumTime = h("span.t-num"), sumState = h("span.tw-state");
  const countsEl = h("div.tw-counts");
  const feedList = h("div.tw-feed.scroll", { role: "listbox", "aria-label": "Action feed", tabindex: "0" });
  const feedLive = h("div.sr-only", { "aria-live": "polite" });

  const feedPanel = h("section.panel.tw-col", { "aria-label": "Live action feed" },
    h("div.panel-head", null, h("span.panel-title", { html: KF.icon("activity") + "Live action feed" }), h("div.panel-actions", null, sumState)),
    h("div.card.tw-card", null,
      h("div.tw-sum", null,
        h("div.tw-sum-row", null, h("span.t-xs.t-muted", null, "Steps"), sumSteps, h("span.tw-dotsep"), h("span.t-xs.t-muted", null, "Engine time"), sumTime, h("span.spacer"), countsEl),
        progress),
      h("div.tw-feed-head", { "aria-hidden": "true" }, h("span", null, "#"), h("span"), h("span", null, "Action"), h("span", null, "Value"), h("span.ta-r", null, "Time")),
      feedList, feedLive));

  const tabs = KF.tabs({
    ariaLabel: "Comparison", value: TS.tab,
    tabs: [{ value: "expected", label: "Expected vs actual", icon: "diff" }, { value: "previous", label: "Previous vs current", icon: "history" }],
    onChange: (v) => { TS.tab = v; renderCompare(); },
  });
  const cmpBody = h("div.tw-cmp.scroll", { role: "tabpanel" });
  const cmpFoot = h("div.panel-foot.tw-legend");
  const cmpPanel = h("section.panel.tw-col", { "aria-label": "Comparison" },
    h("div.panel-head", null, h("span.panel-title", { html: KF.icon("diff") + "Comparison" })),
    h("div.card.tw-card", null, h("div.tw-tabs", null, tabs), cmpBody),
    cmpFoot);

  root.appendChild(h("div.tw-body", null, feedPanel, cmpPanel));

  /* ---------- helpers ---------- */
  const macro = () => KF.macro(TS.macroId);
  function syncMode() {
    const live = TS.mode === "live";
    liveNote.hidden = !live;
    runBtn.classList.add("tactile-accent");
    runBtn.querySelector(".tactile-face").lastChild.textContent = live ? "Run live" : "Dry run";
  }
  function syncButtons() {
    const running = current && current.status === "running";
    runBtn.disabled = !!running;
    stopBtn.disabled = !running;
    const last = TS.runs[TS.macroId];
    rerunBtn.disabled = !!running || !last;
    modeSeg.querySelectorAll(".seg-item").forEach((b) => (b.disabled = !!running));
    macroSel.disabled = !!running;
  }
  function syncTrigger() {
    const m = macro(); trig.innerHTML = "";
    const t = m.triggers[0]; if (!t) return;
    const d = KF.describeTrigger(t);
    trig.appendChild(h("span.t-xs.t-muted.row-flex", { style: "gap:6px" }, KF.iconEl(d.icon || "zap", { size: 12 }), d.keys ? KF.frag(KF.kbd(d.keys)) : d.detail || d.label));
  }

  /* ---------- feed rendering ---------- */
  function feedRow(st, i) {
    const cat = catOf(st.a.type);
    const row = h("div.tw-row", { role: "option", id: "tw-step-" + i, "aria-selected": String(i === selected), "data-status": st.status, tabindex: "-1", onClick: () => select(i, true) },
      h("span.tw-idx.t-num", null, String(i + 1)),
      h("span.tw-stc", null, statusEl(st.status)),
      h("span.tw-act", { style: { "--d": st.depth } },
        KF.frag(KF.catIcon(cat, { size: "sm" })),
        h("span.tw-name", null, nameOf(st.a.type)),
        st.expected !== nameOf(st.a.type) ? h("span.tw-desc", null, st.expected) : null),
      st.status === "running" ? h("span.tw-val.t-faint", null, "Running…") : h("span.tw-val", { title: st.value }, st.value),
      h("span.tw-ms.t-num", null, st.status === "running" ? "…" : st.status === "skipped" || st.status === "cancelled" ? "—" : KF.fmt.ms(st.ms)));
    return row;
  }
  function renderFeed(appendOnly) {
    const r = current;
    if (!r) {
      feedList.innerHTML = "";
      const m = macro();
      feedList.appendChild(h("div.tw-empty", null,
        KF.empty({ icon: "flask", title: TS.mode === "live" ? "Ready to run live" : "Ready for a dry run",
          description: TS.mode === "live" ? "Steps appear here as they execute on your system." : "Steps appear here as they are walked through. Nothing is sent to Windows.",
          actions: [h("span.t-xs.t-muted.row-flex", null, KF.countActions(m) + " actions in “" + m.name + "” · press ", KF.frag(KF.kbd("F5")))] })));
      return;
    }
    const nearBottom = feedList.scrollHeight - feedList.scrollTop - feedList.clientHeight < 40;
    if (!appendOnly) { feedList.innerHTML = ""; r.shown.forEach((st, i) => feedList.appendChild(feedRow(st, i))); }
    else {
      const rows = feedList.children;
      r.shown.forEach((st, i) => {
        const ex = rows[i] && rows[i].classList.contains("tw-row") ? rows[i] : null;
        if (ex && ex.dataset.status === st.status) return;
        const nr = feedRow(st, i);
        if (ex) { nr.classList.add("no-enter"); ex.replaceWith(nr); } else { if (rows[0] && !rows[0].classList.contains("tw-row")) feedList.innerHTML = ""; feedList.appendChild(nr); }
      });
    }
    if (nearBottom || !appendOnly) feedList.scrollTop = feedList.scrollHeight;
  }
  function renderSummary() {
    const r = current, m = macro();
    const total = r ? r.steps.length : plan(m).length;
    const done = r ? r.shown.filter((s) => s.status !== "running").length : 0;
    sumSteps.textContent = done + " / " + total;
    const engineMs = r ? r.shown.reduce((t, s) => t + (s.status === "skipped" || s.status === "cancelled" ? 0 : s.ms || 0), 0) : 0;
    sumTime.textContent = KF.fmt.ms(engineMs);
    progress.firstChild.style.setProperty("--p", total ? done / total : 0);
    progress.setAttribute("aria-valuenow", String(Math.round((total ? done / total : 0) * 100)));
    progress.classList.toggle("progress-success", !!r && r.status === "success");
    const c = { ok: 0, warn: 0, err: 0, skip: 0 };
    (r ? r.shown : []).forEach((s) => { if (s.status === "success") c.ok++; else if (s.status === "warn") c.warn++; else if (s.status === "error") c.err++; else if (s.status === "skipped") c.skip++; });
    countsEl.innerHTML = "";
    countsEl.append(
      h("span.badge.badge-success", { "data-tip": "Passed" }, KF.iconEl("check"), String(c.ok)),
      h("span.badge.badge-warning", { "data-tip": "Differs from expected" }, KF.iconEl("diff"), String(c.warn)),
      h("span.badge.badge-danger", { "data-tip": "Failed" }, KF.iconEl("x"), String(c.err)),
      h("span.badge", { "data-tip": "Skipped branches" }, KF.iconEl("minus"), String(c.skip)));
    const label = !r ? ["Idle", ""] : { running: ["Running", "is-running"], success: ["Passed", "is-ok"], warn: ["Passed with differences", "is-warn"], error: ["Failed", "is-err"], stopped: ["Stopped", "is-skip"] }[r.status];
    sumState.className = "tw-state " + label[1];
    sumState.innerHTML = "";
    sumState.append(r && r.status === "running" ? h("span.dot.dot-accent.dot-pulse") : h("span.dot"), h("span", null, label[0] + (r ? " · " + (r.mode === "live" ? "live" : "dry run") : "")));
  }

  /* ---------- comparison ---------- */
  function renderCompare() {
    cmpBody.innerHTML = "";
    cmpFoot.innerHTML = "";
    const r = current;
    if (TS.tab === "expected") {
      const steps = r ? r.steps : plan(macro()).map((s) => ({ ...s, expected: KF.describeAction(s.a) || nameOf(s.a.type), status: "pending" }));
      cmpBody.appendChild(h("div.tw-cmp-head", { "aria-hidden": "true" }, h("span", null, "#"), h("span", null, "Expected"), h("span", null, "Actual"), h("span")));
      steps.forEach((st, i) => {
        const shown = r && r.shown[i];
        let state = "pending", a = st.expected, b = null;
        if (st.skip) state = "skip";
        if (r && r.status === "error" && !shown) state = "missing";
        if (shown) {
          if (shown.status === "running") state = "running";
          else if (shown.status === "skipped") state = "skip";
          else if (shown.status === "cancelled") state = "missing";
          else if (shown.status === "error") state = "error";
          else state = shown.actual === shown.expected ? "match" : "changed";
          b = shown.actual;
        } else if (r && r.status !== "running" && !st.skip) state = "missing";
        const parts = state === "changed" ? wordDiff(a, b) : null;
        const actualCell = h("span.tw-c-b");
        if (state === "match") actualCell.textContent = b;
        else if (state === "error") actualCell.append(h("span.t-faint", null, b), h("span.tw-err", null, KF.iconEl("alert-circle", { size: 12 }), shown.value));
        else if (parts) actualCell.appendChild(diffSide(parts, "b"));
        else if (state === "skip") actualCell.appendChild(h("span.t-faint", null, "Skipped · " + (st.skip || "branch not taken")));
        else if (state === "missing") actualCell.appendChild(h("span.tw-missing", null, "Not executed"));
        else if (state === "running") actualCell.appendChild(h("span.t-faint", null, "Running…"));
        else actualCell.appendChild(h("span.t-faint", null, "—"));
        const icon = { match: "check", changed: "diff", error: "x", missing: "minus", skip: "minus", running: "loader", pending: "dot" }[state];
        cmpBody.appendChild(h("div.tw-c-row", { "data-state": state, "data-i": i, "aria-selected": String(i === selected), onClick: () => select(i, false) },
          h("span.tw-idx.t-num", null, String(i + 1)),
          h("span.tw-c-a", { style: { "--d": st.depth } }, h("span.tw-c-name", null, nameOf(st.a.type)), parts ? diffSide(parts, "a") : a === nameOf(st.a.type) ? h("span.t-faint", null, "No parameters") : a),
          actualCell,
          h("span.tw-c-i", { "aria-label": state, html: KF.icon(icon, { size: 12 }) })));
      });
      cmpFoot.append(
        h("span.tw-lg", null, h("i.is-match"), "Match"),
        h("span.tw-lg", null, h("i.is-changed"), "Differs"),
        h("span.tw-lg", null, h("i.is-error"), "Failed"),
        h("span.tw-lg", null, h("i.is-missing"), "Not executed"),
        h("span.spacer"),
        h("span.t-num", null, r ? r.steps.filter((s, i) => r.shown[i] && r.shown[i].status === "success").length + " of " + r.steps.length + " match" : "No run yet"));
    } else {
      const prev = r && r.prev;
      if (!r || !prev) {
        cmpBody.appendChild(KF.empty({ icon: "history", title: "Nothing to compare yet", description: "Run the macro, then use Re-run. Each step’s timing is compared with the run before.",
          actions: r && r.status !== "running" ? [KF.btn("Re-run now", { icon: "refresh", size: "sm", onClick: () => start(true) })] : [] }));
        return;
      }
      cmpBody.appendChild(h("div.tw-p-head", { "aria-hidden": "true" }, h("span", null, "#"), h("span", null, "Action"), h("span.ta-r", null, "Previous"), h("span.ta-r", null, "Current"), h("span.ta-r", null, "Δ")));
      let tp = 0, tc = 0;
      r.steps.forEach((st, i) => {
        const a = prev.shown[i], b = r.shown[i];
        const ok = (s) => s && s.status !== "skipped" && s.status !== "cancelled" && s.status !== "running";
        const pa = ok(a) ? a.ms : null, cb = ok(b) ? b.ms : null;
        if (pa != null) tp += pa; if (cb != null) tc += cb;
        let delta = "", cls = "";
        if (pa != null && cb != null) {
          const d = cb - pa; const rel = pa ? d / pa : 0;
          delta = (d > 0 ? "+" : d < 0 ? "−" : "±") + KF.fmt.ms(Math.abs(d));
          cls = Math.abs(rel) < 0.1 || Math.abs(d) < 5 ? "is-flat" : d > 0 ? "is-slower" : "is-faster";
        }
        const statusChanged = a && b && b.status !== "running" && a.status !== b.status;
        cmpBody.appendChild(h("div.tw-p-row", { "data-i": i, "aria-selected": String(i === selected), onClick: () => select(i, false) },
          h("span.tw-idx.t-num", null, String(i + 1)),
          h("span.tw-p-act", { style: { "--d": st.depth } }, KF.frag(KF.catIcon(catOf(st.a.type), { size: "sm" })), h("span.t-trunc", null, nameOf(st.a.type)),
            statusChanged ? h("span.badge.badge-warning", null, a.status + " → " + b.status) : null),
          h("span.ta-r.t-num.t-muted", null, pa != null ? KF.fmt.ms(pa) : "—"),
          h("span.ta-r.t-num", null, cb != null ? KF.fmt.ms(cb) : b && b.status === "running" ? "…" : "—"),
          h("span.ta-r.t-num.tw-delta." + (cls || "is-none"), null, delta || "")));
      });
      const d = tc - tp;
      cmpFoot.append(
        h("span", null, "Previous ", h("b.t-num", null, KF.fmt.ms(tp)), " · " + (prev.mode === "live" ? "live" : "dry run")),
        h("span.spacer"),
        h("span", null, "Current ", h("b.t-num", null, KF.fmt.ms(tc))),
        h("span.badge.t-num." + (Math.abs(d) < tp * 0.05 ? "badge-outline" : d > 0 ? "badge-danger" : "badge-success"), null, (d > 0 ? "+" : d < 0 ? "−" : "±") + KF.fmt.ms(Math.abs(d))));
    }
  }

  /* ---------- selection (feed ↔ comparison) ---------- */
  function select(i, fromFeed) {
    selected = i;
    feedList.querySelectorAll(".tw-row").forEach((r, k) => r.setAttribute("aria-selected", String(k === i)));
    cmpBody.querySelectorAll("[data-i]").forEach((r) => r.setAttribute("aria-selected", String(+r.dataset.i === i)));
    const row = cmpBody.querySelector(`[data-i="${i}"]`);
    if (row) row.scrollIntoView({ block: "nearest" });
    const fr = document.getElementById("tw-step-" + i);
    if (fr) { feedList.setAttribute("aria-activedescendant", fr.id); if (!fromFeed) fr.scrollIntoView({ block: "nearest" }); }
  }
  feedList.addEventListener("keydown", (e) => {
    const n = feedList.querySelectorAll(".tw-row").length;
    if (!n) return;
    let i = selected;
    if (e.key === "ArrowDown") i = Math.min(n - 1, i + 1);
    else if (e.key === "ArrowUp") i = Math.max(0, i - 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else return;
    e.preventDefault(); select(i, false);
  });

  /* ---------- run engine ---------- */
  function start(isRerun) {
    if (current && current.status === "running") return;
    const m = macro();
    const last = TS.runs[TS.macroId];
    if (isRerun && last) { TS.mode = last.mode; modeSeg.setValue(last.mode); syncMode(); }
    const steps = plan(m);
    TS.runNo++;
    const exec = steps.map((s, i) => (s.skip ? -1 : i)).filter((i) => i >= 0);
    const risky = exec.find((i) => /^(execute_shell_script|pause_until|open_url|move_file|activate_app)$/.test(steps[i].a.type) && i > 0);
    const failAt = TS.inject ? (risky != null ? risky : exec[Math.floor(exec.length * 0.6)]) : -1;
    const run = { macroId: m.id, mode: TS.mode, steps, shown: [], status: "running", prev: last || null, startedAt: Date.now() };
    steps.forEach((s, i) => Object.assign(s, simulate(s, TS.mode, m, TS.runNo, i === failAt)));
    current = run; selected = -1;
    if (isRerun && TS.tab !== "previous") { TS.tab = "previous"; tabs.setValue("previous"); }
    if (run.mode === "live") KF.emit("run:start", { macro: m });
    renderFeed(false); renderSummary(); renderCompare(); syncButtons();
    feedLive.textContent = (run.mode === "live" ? "Live run" : "Dry run") + " started: " + m.name;
    let i = 0;
    const tick = () => {
      if (current !== run || run.status !== "running") return;
      if (i > 0) {
        const prev = run.shown[i - 1];
        prev.status = run.steps[i - 1].status;
        if (prev.status === "error") return finish("error");
      }
      if (i >= steps.length) return finish(run.shown.some((s) => s.status === "warn") ? "warn" : "success");
      const st = steps[i];
      const shown = { ...st, status: st.skip ? "skipped" : "running" };
      if (st.skip) shown.value = "Skipped";
      run.shown.push(shown);
      i++;
      renderFeed(true); renderSummary(); renderCompare();
      const base = run.mode === "dry" ? 110 : 260;
      const wait = st.skip ? 60 : Math.min(900, base + (run.mode === "live" ? Math.min(st.ms, 4000) / 8 : 0));
      timer = setTimeout(tick, KF.reducedMotion() ? Math.min(wait, 120) : wait);
    };
    timer = setTimeout(tick, 120);
  }
  function finish(status) {
    clearTimeout(timer);
    const r = current; if (!r) return;
    r.status = status;
    r.shown.forEach((s) => { if (s.status === "running") s.status = status === "stopped" ? "cancelled" : s.status; });
    TS.runs[r.macroId] = r;
    const m = macro();
    renderFeed(true); renderSummary(); renderCompare(); syncButtons();
    const engineMs = r.shown.reduce((t, s) => t + (s.status === "skipped" || s.status === "cancelled" ? 0 : s.ms || 0), 0);
    if (r.mode === "live") {
      const run = { id: KF.uid("r"), macroId: m.id, macroName: m.name, timestamp: r.startedAt, durationMs: engineMs, status: status === "error" ? "error" : status === "stopped" ? "cancelled" : "success",
        triggerType: "manual", triggerLabel: "Test window", actionTimings: r.shown.map((s) => ({ actionId: s.a.id, actionType: s.a.type, durationMs: s.ms, status: s.status === "error" ? "error" : "success" })) };
      KF.data.runs.unshift(run);
      KF.emit("run:done", { macro: m, run });
    }
    const errIdx = r.shown.findIndex((s) => s.status === "error");
    const diffs = r.shown.filter((s) => s.status === "warn").length;
    const label = r.mode === "live" ? "Live run" : "Dry run";
    feedLive.textContent = label + " " + ({ success: "passed", warn: "passed with differences", error: "failed", stopped: "stopped" }[status]);
    if (status === "success") KF.toast({ type: "success", title: `${label} passed`, description: `${m.name} · ${r.shown.length} steps · ${KF.fmt.ms(engineMs)}` });
    else if (status === "warn") KF.toast({ type: "warning", title: `${label} passed with ${diffs} difference${diffs > 1 ? "s" : ""}`, description: "See Expected vs actual for details.", action: { label: "Show", onClick: () => { tabs.setValue("expected"); TS.tab = "expected"; renderCompare(); select(r.shown.findIndex((s) => s.status === "warn"), false); } } });
    else if (status === "error") { select(errIdx, false); KF.toast({ type: "error", title: `${label} failed at step ${errIdx + 1}`, description: r.shown[errIdx].value, action: { label: "Show step", onClick: () => { select(errIdx, false); feedList.focus(); } } }); }
    else KF.toast({ title: `${label} stopped`, description: `${r.shown.filter((s) => s.status !== "cancelled").length} of ${r.steps.length} steps ran` });
  }
  function stop() { if (current && current.status === "running") finish("stopped"); }

  function renderIdle() {
    current = TS.runs[TS.macroId] || null;
    selected = -1;
    syncTrigger(); renderFeed(false); renderSummary(); renderCompare(); syncButtons();
  }

  /* ---------- keyboard: F5 run, Shift+F5 stop, Ctrl+Shift+F5 re-run ---------- */
  const onKey = (e) => {
    if (e.key !== "F5") return;
    e.preventDefault();
    if (e.shiftKey && e.ctrlKey) start(true);
    else if (e.shiftKey) stop();
    else start(false);
  };
  document.addEventListener("keydown", onKey);

  syncMode(); renderIdle();
  return () => { clearTimeout(timer); document.removeEventListener("keydown", onKey); if (current && current.status === "running") { current.status = "stopped"; if (current.mode === "live") KF.emit("run:done", { macro: macro(), run: null }); } };
}, { title: "Test window", nav: "/test" });
