/* ==========================================================================
   #/insights: what used to crowd the dashboard, one thing at a time.
   Tabs: Usage (30-day chart) · Log (execution log) · Profiler (slowest actions).
   The active tab is kept in the hash (#/insights?tab=log) via replaceState, so
   switching tabs doesn't re-render the route. No tab-switch animation (frequent).
   ========================================================================== */
const h = KF.h;
const D = KF.data;
const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
const niceMax = (v) => { const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v)))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const dayLabel = (iso, o) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", o || { day: "numeric", month: "short" });
const STATUS = { success: { label: "Success", dot: "dot-success", cls: "t-success" }, error: { label: "Failed", dot: "dot-danger", cls: "t-danger" }, cancelled: { label: "Cancelled", dot: "", cls: "t-muted" } };
const TABS = ["usage", "log", "profiler"];

KF.route("/insights", (view, params, query) => {
  const root = KF.screen("insights", view);
  const offs = [];
  let tab = TABS.includes(query.tab) ? query.tab : "usage";
  const openMacro = (id) => { const m = KF.macro(id); if (!m) return; KF.state.selectedMacroId = id; KF.state.selectedGroupId = m.groupId; KF.go("/macros/" + id); };

  const U = D.usage;
  const rate = (arr) => 1 - sum(arr, (u) => u.errors) / Math.max(1, sum(arr, (u) => u.runs));
  root.appendChild(KF.pageHead({
    title: "Insights", sub: `Last 30 days · ${KF.fmt.num(sum(U, (u) => u.runs))} runs · ${(rate(U) * 100).toFixed(1)}% success`, icon: "chart",
    actions: [KF.btn("Export CSV", { icon: "download", onClick: () => KF.download("keyflow-runs.csv", "id,macro,status,started,durationMs\n" + D.runs.map((r) => [r.id, `"${r.macroName}"`, r.status, new Date(r.timestamp).toISOString(), r.durationMs].join(",")).join("\n"), "text/csv") })],
  }));

  const tabs = KF.tabs({
    ariaLabel: "Insights", value: tab,
    tabs: [{ value: "usage", label: "Usage", icon: "chart" }, { value: "log", label: "Log", icon: "list", count: D.runs.length }, { value: "profiler", label: "Profiler", icon: "gauge" }],
    onChange: (v) => { tab = v; history.replaceState(null, "", "#/insights" + (v === "usage" ? "" : "?tab=" + v)); show(); },
  });
  root.appendChild(h("div.toolbar.in-tabs", null, tabs));
  const body = h("div.page-body.scroll");
  root.appendChild(body);
  const panes = {};
  TABS.forEach((t) => { panes[t] = h("div.in-pane", { role: "tabpanel", "aria-label": t, hidden: true }); body.appendChild(panes[t]); });
  function show() { TABS.forEach((t) => (panes[t].hidden = t !== tab)); body.scrollTop = 0; }

  /* ---------------- Usage ---------------- */
  const todayU = U[U.length - 1];
  const r7 = rate(U.slice(-7)), rPrev = rate(U.slice(-14, -7));
  const saved30 = sum(U, (u) => u.savedMin);
  const fmtDelta = (v, unit, digits) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(digits || 0) + unit;
  const mini = (label, value, delta, dir, spark) => h("div.card.card-solo.in-stat", null,
    h("span.stat-label", null, label),
    h("div.in-stat-row", null, h("span.in-stat-value", null, value), delta ? h("span", { class: "stat-delta " + (dir || "") }, delta) : null),
    spark ? h("div.in-spark", { html: KF.sparkline(spark, { w: 200, h: 26, strokeWidth: 1.5 }) }) : null);
  panes.usage.appendChild(h("div.in-stats", null,
    mini("Runs today", KF.fmt.num(todayU.runs), null, null, U.slice(-14).map((u) => u.runs)),
    mini("Success rate · 30 d", (rate(U) * 100).toFixed(1) + "%", fmtDelta((r7 - rPrev) * 100, " pts vs last week", 1), r7 >= rPrev ? "up" : "down", U.slice(-14).map((u) => 1 - u.errors / u.runs)),
    mini("Time saved · 30 d", (saved30 / 60).toFixed(1) + " h", null, null, U.slice(-14).map((u) => u.savedMin)),
    mini("Errors · 30 d", KF.fmt.num(sum(U, (u) => u.errors)), null, null, U.slice(-14).map((u) => u.errors))));

  const MODES = {
    runs: { label: "Runs", val: (u) => u.runs, err: (u) => u.errors / Math.max(1, u.runs), fmt: (v) => KF.fmt.num(v), unit: "runs" },
    errors: { label: "Errors", val: (u) => u.errors, err: () => 1, fmt: (v) => KF.fmt.num(v), unit: "errors" },
    saved: { label: "Time saved", val: (u) => u.savedMin, err: () => 0, fmt: (v) => (v >= 60 ? Math.floor(v / 60) + " h " + (v % 60) + " min" : v + " min"), unit: "min saved" },
  };
  let mode = "runs", active = -1;
  const chartTotal = h("div.in-chart-total");
  const yAxis = h("div.in-yaxis", { "aria-hidden": "true" });
  const bars = h("div.in-bars");
  const tip = h("div.in-tip", { "aria-hidden": "true" });
  const live = h("p.sr-only", { "aria-live": "polite" });
  const xAxis = h("div.in-xaxis", { "aria-hidden": "true" }, [0, 7, 14, 21].map((i) => h("span", { style: { left: `calc(${(i + 0.5) / U.length} * 100%)` } }, dayLabel(U[i].date))), h("span", { style: { left: `calc(${(U.length - 0.5) / U.length} * 100%)` } }, "Today"));
  const barEls = U.map((u, i) => {
    const b = h("div.in-bar", { dataset: { i }, class: i === U.length - 1 ? "in-bar is-today" : "in-bar" }, h("i.in-fill", null, h("i.in-err")));
    b.addEventListener("pointerenter", () => setActive(i, false));
    return b;
  });
  barEls.forEach((b) => bars.appendChild(b));
  bars.addEventListener("pointerleave", () => setActive(-1));
  const plot = h("div.in-plot", null, h("div.in-gridlines", { "aria-hidden": "true" }, h("i"), h("i"), h("i")), bars, tip);
  const chart = h("div.in-chart", { tabindex: "0", role: "group", "aria-roledescription": "bar chart", "aria-label": "Usage over the last 30 days. Use the left and right arrow keys to read each day." }, yAxis, plot, xAxis, live);
  chart.addEventListener("keydown", (e) => {
    const n = U.length;
    let i = active < 0 ? n - 1 : active;
    if (e.key === "ArrowLeft") i = Math.max(0, i - (active < 0 ? 0 : 1));
    else if (e.key === "ArrowRight") i = Math.min(n - 1, i + (active < 0 ? 0 : 1));
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else if (e.key === "Escape") { setActive(-1); return; }
    else return;
    e.preventDefault(); setActive(i, true);
  });
  chart.addEventListener("blur", () => setActive(-1));
  let curMax = 1;
  function setActive(i, announce) {
    active = i;
    barEls.forEach((b, j) => b.classList.toggle("is-active", j === i));
    if (i < 0) { tip.dataset.state = "closed"; return; }
    const u = U[i], m = MODES[mode];
    tip.innerHTML = `<b>${KF.esc(dayLabel(u.date, { weekday: "short", day: "numeric", month: "short" }))}</b>` +
      `<span><i class="dot dot-accent"></i>Runs<em>${KF.fmt.num(u.runs)}</em></span>` +
      `<span><i class="dot dot-danger"></i>Errors<em>${KF.fmt.num(u.errors)}</em></span>` +
      `<span><i class="dot"></i>Saved<em>${MODES.saved.fmt(u.savedMin)}</em></span>`;
    const x = ((i + 0.5) / U.length) * 100;
    tip.style.left = `clamp(70px, ${x}%, calc(100% - 70px))`;
    tip.style.bottom = `calc(${Math.min(1, m.val(u) / curMax) * 100}% + 8px)`;
    if (KF.lastInput() === "keyboard" || tip.dataset.state === "open") tip.setAttribute("data-instant", ""); else tip.removeAttribute("data-instant");
    tip.dataset.state = "open";
    if (announce) live.textContent = `${dayLabel(u.date, { weekday: "long", day: "numeric", month: "long" })}: ${u.runs} runs, ${u.errors} errors, ${u.savedMin} minutes saved`;
  }
  function drawChart() {
    const m = MODES[mode];
    const vals = U.map(m.val);
    curMax = niceMax(Math.max(...vals) * 1.08);
    chart.classList.toggle("is-instant", KF.lastInput() === "keyboard");
    chart.dataset.mode = mode;
    barEls.forEach((b, i) => {
      b.firstChild.style.transform = `scaleY(${Math.max(0.006, vals[i] / curMax)})`;
      b.firstChild.firstChild.style.height = (m.err(U[i]) * 100).toFixed(2) + "%";
    });
    yAxis.innerHTML = [curMax, curMax / 2, 0].map((v) => `<span>${KF.esc(mode === "saved" ? Math.round(v / 60) + " h" : KF.fmt.num(v))}</span>`).join("");
    const total = sum(vals, (v) => v), peakI = vals.indexOf(Math.max(...vals));
    chartTotal.innerHTML = `<span class="in-big">${KF.esc(mode === "saved" ? (total / 60).toFixed(1) + " h" : KF.fmt.num(total))}</span>` +
      `<span class="t-sm t-muted">${KF.esc(mode === "saved" ? "saved in 30 days" : m.unit + " in 30 days")}</span>` +
      `<span class="in-chart-meta"><span>Avg <b>${KF.esc(mode === "saved" ? Math.round(total / U.length) + " min" : (total / U.length).toFixed(0))}</b>/day</span><span>Peak <b>${KF.esc(m.fmt(vals[peakI]))}</b> on ${KF.esc(dayLabel(U[peakI].date))}</span></span>`;
    if (active >= 0) setActive(active);
  }
  const modeSeg = KF.segmented({ options: Object.entries(MODES).map(([value, m]) => ({ value, label: m.label })), value: mode, size: "sm", ariaLabel: "Chart metric", onChange: (v) => { mode = v; drawChart(); } });
  panes.usage.appendChild(h("section.panel.in-usage", { "aria-labelledby": "in-usage-t" },
    h("div.panel-head", null, h("h2.panel-title#in-usage-t", { html: KF.icon("chart") + "Usage" }), h("span.t-xs.t-faint", null, "Last 30 days · hover or use the arrow keys"), h("div.panel-actions", null, modeSeg)),
    h("div.card.in-chart-card", null, chartTotal, chart)));
  drawChart();

  /* ---------------- Profiler ---------------- */
  const prof = {};
  D.runs.forEach((r) => r.actionTimings.forEach((t) => {
    const p = (prof[t.actionType] = prof[t.actionType] || { type: t.actionType, n: 0, total: 0, max: 0, errors: 0 });
    p.n++; p.total += t.durationMs; p.max = Math.max(p.max, t.durationMs); if (t.status === "error") p.errors++;
  }));
  let profBy = "avg";
  const profList = h("div.in-prof", { role: "list" });
  function drawProfiler() {
    const rows = Object.values(prof).filter((p) => p.n >= 3).map((p) => Object.assign(p, { avg: p.total / p.n }));
    rows.sort((a, b) => b[profBy] - a[profBy]);
    const top = rows.slice(0, 10);
    const mx = top.length ? top[0][profBy] : 1;
    profList.innerHTML = "";
    top.forEach((p, i) => {
      const meta = KF.actionMeta(p.type);
      const users = D.macros.filter((m) => { let f = false; KF.walkActions(m.actions, (a) => { if (a.type === p.type) f = true; }); return f; });
      const b = h("button.in-prof-row", { type: "button", role: "listitem", "data-cat": meta.category, "aria-haspopup": "menu", "aria-label": `${meta.name}: ${profBy === "avg" ? "average" : "slowest"} ${KF.fmt.ms(p[profBy])}, ${p.n} calls. Show macros.` },
        h("span.in-prof-rank", null, String(i + 1)),
        h("span", { html: KF.catIcon(meta.category, { size: "sm" }) }),
        h("span.in-prof-main", null,
          h("span.in-prof-name", null, h("span.t-trunc", null, meta.name), h("span.in-prof-ms", null, KF.fmt.ms(p[profBy]))),
          h("span.in-prof-track", null, h("i", { style: { transform: `scaleX(${Math.max(0.02, p[profBy] / mx)})` } })),
          h("span.in-prof-sub", null, `${p.n} calls · ${profBy === "avg" ? "max " + KF.fmt.ms(p.max) : "avg " + KF.fmt.ms(p.avg)}${p.errors ? ` · ${p.errors} failed` : ""} · used in ${users.length} macro${users.length === 1 ? "" : "s"}`)));
      b.addEventListener("click", () => {
        const items = [{ heading: `Used in ${users.length} macro${users.length === 1 ? "" : "s"}` }].concat(users.slice(0, 6).map((m) => ({ label: m.name, icon: "zap", onSelect: () => openMacro(m.id) })));
        if (!users.length) items.push({ label: "Only in deleted macros", disabled: true });
        KF.menu(b, items, { placement: "bottom-end", width: 240 });
      });
      profList.appendChild(b);
    });
  }
  const profSeg = KF.segmented({ options: [{ value: "avg", label: "Average" }, { value: "max", label: "Slowest" }], value: profBy, size: "sm", ariaLabel: "Rank by", onChange: (v) => { profBy = v; drawProfiler(); } });
  panes.profiler.appendChild(h("section.panel.in-profiler", { "aria-labelledby": "in-prof-t" },
    h("div.panel-head", null, h("h2.panel-title#in-prof-t", { html: KF.icon("gauge") + "Slowest actions" }), h("span.t-xs.t-faint", null, "Click a row to see which macros use it"), h("div.panel-actions", null, profSeg)),
    h("div.card.in-prof-card", null, profList),
    h("div.panel-foot", null, KF.iconEl("info", { size: 12 }), `From ${D.runs.length} runs in the last 7 days`)));
  drawProfiler();

  /* ---------------- Execution log ---------------- */
  let filter = "all", q = "", shown = 15, openId = null, flashId = null;
  const counts = () => ({ all: D.runs.length, success: D.runs.filter((r) => r.status === "success").length, error: D.runs.filter((r) => r.status === "error").length, cancelled: D.runs.filter((r) => r.status === "cancelled").length });
  const filterSeg = () => { const c = counts(); return KF.segmented({ options: [{ value: "all", label: `All ${c.all}` }, { value: "success", label: `Success ${c.success}` }, { value: "error", label: `Failed ${c.error}` }, { value: "cancelled", label: `Cancelled ${c.cancelled}` }], value: filter, size: "sm", ariaLabel: "Filter by status", onChange: (v) => { filter = v; shown = 15; drawLog(); } }); };
  let seg = filterSeg();
  const segSlot = h("div.in-log-filter", null, seg);
  const search = h("input.input.input-sm", { type: "search", placeholder: "Filter macros", "aria-label": "Filter runs by macro name" });
  search.addEventListener("input", () => { q = search.value.trim().toLowerCase(); shown = 15; drawLog(); });
  const tbody = h("tbody");
  const table = h("table.table.table-hover.in-log", null,
    h("thead", null, h("tr", null, h("th", { style: "width:104px" }, "Status"), h("th", null, "Macro"), h("th", null, "Trigger"), h("th", { style: "width:110px" }, "Started"), h("th.num", { style: "width:84px" }, "Duration"), h("th", { style: "width:52px" }, h("span.sr-only", null, "Details")))),
    tbody);
  const logFoot = h("div.panel-foot");
  function triggerCell(r) {
    const tt = KF.triggerType(r.triggerType);
    const icon = r.triggerType === "hotkey" ? "keyboard" : tt.icon;
    if (r.triggerType === "hotkey" && /\+|^F\d/.test(r.triggerLabel)) return h("td", { html: `<span class="in-trig">${KF.icon(icon, { size: 13 })}${KF.kbd(r.triggerLabel)}</span>` });
    return h("td", null, h("span.in-trig", null, KF.iconEl(icon, { size: 13 }), h("span.t-trunc", null, r.triggerLabel || tt.label)));
  }
  function detailRow(r) {
    const total = Math.max(1, sum(r.actionTimings, (t) => t.durationMs));
    let acc = 0;
    const wf = h("div.in-wf", { role: "list", "aria-label": "Action timings" }, r.actionTimings.map((t) => {
      const meta = KF.actionMeta(t.actionType);
      const left = acc / total; acc += t.durationMs;
      return h("div", { role: "listitem", "data-cat": meta.category, class: t.status === "error" ? "in-wf-row is-error" : "in-wf-row" },
        h("span.in-wf-name", { html: KF.catIcon(meta.category, { size: "sm" }) + `<span class="t-trunc">${KF.esc(meta.name)}</span>` }),
        h("span.in-wf-track", null, h("i", { style: { left: (left * 100).toFixed(2) + "%", width: `max(3px, ${((t.durationMs / total) * 100).toFixed(2)}%)` } })),
        h("span.in-wf-ms", null, KF.fmt.ms(t.durationMs)));
    }));
    const m = KF.macro(r.macroId);
    const acts = h("div.in-detail-actions", null,
      KF.btn("Run again", { icon: "play", size: "sm", onClick: () => KF.runMacro(r.macroId), disabled: !m }),
      KF.btn("Open in editor", { icon: "pencil", size: "sm", variant: "ghost", onClick: () => openMacro(r.macroId), disabled: !m }),
      r.status === "error" ? KF.btn("Debug", { icon: "bug", size: "sm", variant: "ghost", onClick: () => { KF.state.selectedMacroId = r.macroId; KF.go("/test"); } }) : null,
      h("span.spacer"), h("span.t-xs.t-faint", null, `${r.id} · ${KF.fmt.dateTime(r.timestamp)}`));
    return h("tr.in-detail-tr", null, h("td", { colspan: "6" }, h("div.in-detail", { id: "in-d-" + r.id },
      r.error ? h("div.in-errbox", { html: KF.icon("alert-circle", { size: 14 }) + `<span>${KF.esc(r.error)}</span>` }) : null, wf, acts)));
  }
  function drawLog() {
    const list = D.runs.filter((r) => (filter === "all" || r.status === filter) && (!q || r.macroName.toLowerCase().includes(q)));
    tbody.innerHTML = "";
    if (!list.length) tbody.appendChild(h("tr", null, h("td", { colspan: "6" }, h("div.in-log-empty", null, KF.iconEl("search"), `No runs match${q ? " “" + search.value + "”" : ""}.`))));
    list.slice(0, shown).forEach((r) => {
      const st = STATUS[r.status];
      const open = openId === r.id;
      const toggle = h("button.btn.btn-ghost.btn-icon.btn-sm.in-expand", { type: "button", "aria-expanded": String(open), "aria-controls": "in-d-" + r.id, "aria-label": `Details for ${r.macroName}`, html: KF.icon("chevron-down", { size: 14 }) });
      const tr = h("tr", { class: "in-log-row" + (open ? " is-open" : "") + (flashId === r.id ? " is-new" : "") },
        h("td", null, h("span", { class: "in-status " + st.cls }, h("span", { class: "dot " + st.dot }), st.label)),
        h("td.in-macro", null, h("span.t-trunc.t-strong", null, r.macroName)),
        triggerCell(r),
        h("td.t-muted", { title: KF.fmt.dateTime(r.timestamp) }, KF.fmt.ago(r.timestamp)),
        h("td.num", null, KF.fmt.ms(r.durationMs)),
        h("td", null, toggle));
      const flip = () => { openId = open ? null : r.id; drawLog(); const b = tbody.querySelector(`[aria-controls="in-d-${r.id}"]`); b && KF.lastInput() === "keyboard" && b.focus(); };
      tr.addEventListener("click", flip);
      tbody.appendChild(tr);
      if (open) tbody.appendChild(detailRow(r));
    });
    logFoot.innerHTML = "";
    logFoot.append(h("span", null, `Showing ${Math.min(shown, list.length)} of ${list.length}`), h("span.spacer"));
    if (list.length > shown) logFoot.appendChild(KF.btn("Show more", { size: "sm", variant: "ghost", iconRight: "chevron-down", onClick: () => { shown += 15; drawLog(); } }));
    flashId = null;
  }
  panes.log.appendChild(h("section.panel.in-logpanel", { "aria-labelledby": "in-log-t" },
    h("div.panel-head", null, h("h2.panel-title#in-log-t", { html: KF.icon("list") + "Execution log" }), h("div.panel-actions", null, h("div.input-wrap.in-search", { html: KF.icon("search") }, search), segSlot)),
    h("div.card.in-log-card", null, h("div.scroll-x", null, table)),
    logFoot));
  drawLog();

  offs.push(KF.on("run:done", ({ run }) => {
    flashId = run.id;
    const fresh = filterSeg(); segSlot.replaceChild(fresh, seg); seg = fresh;
    drawLog();
  }));

  show();
  return () => offs.forEach((f) => f());
}, { title: "Insights", nav: "/insights" });
