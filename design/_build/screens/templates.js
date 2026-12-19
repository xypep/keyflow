/* ==========================================================================
   #/templates: browse, search, preview, "Use template" → creates a macro
   (disabled until reviewed) in the chosen group, toast links to it.
   Grid: arrow keys move between cards, Enter/Space selects, "/" focuses search.
   ========================================================================== */
const h = KF.h;
const D = KF.data;
const CAT_ORDER = ["Text", "Files", "Windows", "Productivity", "System"];
const CAT_ICON = { Text: "type", Files: "folder", Windows: "window", Productivity: "zap", System: "cpu" };
const TPL_PARAMS = { insert_text_by_pasting: { text: "Best regards,\nAlex" }, pause: { duration: 100 }, filter_clipboard: { filter: "uppercase" }, system_notification: { title: "KeyFlow", message: "Done" }, execute_shell_script: { script: "# edit me", shell: "powershell" } };

function triggerFor(t, id) {
  if (/^(Ctrl|Alt|Shift|Win|F\d)/.test(t)) return { type: "hotkey", config: { keys: t } };
  if (t === "Typed string") return { type: "typed_string", config: { text: ";tpl" } };
  if (t === "Timer") return { type: "timer", config: { at: "18:00", label: "every day at 18:00" } };
  if (t === "Folder watch") return { type: "file_watch", config: { path: "C:\\Users\\alex\\Downloads" } };
  return { type: "hotkey", config: { keys: "Ctrl+Alt+" + "QWERTYZ"[[...(id || "")].reduce((n, c) => n + c.charCodeAt(0), 0) % 7] } };
}

KF.route("/templates", (view) => {
  const root = KF.screen("templates", view);
  const T = D.templates;
  let cat = KF.state.tplCat || "all", q = "", sel = KF.state.tplSel || T[0].id;
  const used = (KF.state.tplUsed = KF.state.tplUsed || {});

  const search = h("input.input", { type: "search", placeholder: "Search templates", "aria-label": "Search templates", "aria-controls": "tp-grid" });
  root.appendChild(KF.pageHead({ title: "Templates", sub: `${T.length} starting points in ${CAT_ORDER.length} categories`, icon: "template",
    actions: [h("div.input-wrap.tp-search", { html: KF.icon("search") }, search, h("span.input-trail", { html: KF.kbd("/") }))] }));

  const chips = h("div.tp-chips", { role: "toolbar", "aria-label": "Category" });
  const grid = h("div.tp-grid#tp-grid", { role: "listbox", "aria-label": "Templates" });
  const count = h("p.tp-count", { "aria-live": "polite" });
  const preview = h("aside.tp-preview", { "aria-label": "Template preview" });
  root.appendChild(h("div.tp-layout", null,
    h("div.tp-left.scroll", null, h("div.tp-toolbar", null, chips, count), grid),
    h("div.tp-right.scroll", null, preview)));

  function filtered() {
    const qq = q.toLowerCase();
    return T.filter((t) => (cat === "all" || t.category === cat) && (!qq || (t.name + " " + t.description + " " + t.category).toLowerCase().includes(qq)));
  }
  function drawChips() {
    chips.innerHTML = "";
    [["all", "All", T.length]].concat(CAT_ORDER.map((c) => [c, c, T.filter((t) => t.category === c).length])).forEach(([v, l, n]) => {
      const b = h("button.chip", { type: "button", "aria-pressed": String(cat === v) }, v !== "all" ? KF.iconEl(CAT_ICON[v]) : null, l, h("span.tp-chip-n", null, String(n)));
      b.addEventListener("click", () => { cat = v; KF.state.tplCat = v; drawChips(); drawGrid(); });
      chips.appendChild(b);
    });
  }
  function drawGrid() {
    const list = filtered();
    grid.innerHTML = "";
    count.textContent = q || cat !== "all" ? `${list.length} of ${T.length}` : "";
    if (!list.length) {
      grid.appendChild(h("div.tp-empty", null, KF.empty({ icon: "search", title: "No templates match", description: `Nothing for “${q}”${cat !== "all" ? " in " + cat : ""}. Try another word, or record the macro yourself.`, actions: [KF.btn("Clear search", { onClick: () => { q = ""; search.value = ""; cat = "all"; drawChips(); drawGrid(); search.focus(); } }), KF.btn("Open recorder", { icon: "record", variant: "ghost", onClick: () => KF.go("/recorder") })] })));
      return;
    }
    if (!list.some((t) => t.id === sel)) sel = list[0].id;
    list.forEach((t) => {
      const cats = [...new Set(t.actions.map((a) => KF.actionMeta(a).category))];
      const on = t.id === sel;
      const card = h("div.card.card-link.tp-card", { role: "option", "aria-selected": String(on), tabindex: on ? "0" : "-1", dataset: { id: t.id } },
        h("div.tp-card-top", null,
          h("span.tp-icon", { html: KF.icon(t.icon || CAT_ICON[t.category]) }),
          h("span.tp-card-cat", null, t.category),
          t.dangerous ? h("span.badge.badge-danger", { html: KF.icon("alert-triangle") + "Destructive" }) : null,
          used[t.id] ? h("span.badge.badge-success", { html: KF.icon("check") + "Added" }) : null),
        h("div.tp-card-name", null, t.name),
        h("p.tp-card-desc", null, t.description),
        h("div.tp-card-foot", null,
          h("span.tp-cats", { "aria-label": "Action categories" }, cats.map((c) => h("span.cat-dot", { "data-cat": c, title: KF.cat(c).label }))),
          h("span", null, `${t.actions.length} action${t.actions.length === 1 ? "" : "s"}`),
          h("span.tp-uses", null, KF.fmt.num(t.uses + (used[t.id] ? 1 : 0)) + " uses")));
      card.addEventListener("click", () => select(t.id, false));
      card.addEventListener("dblclick", () => useTemplate(t));
      grid.appendChild(card);
    });
  }
  function select(id, focus) {
    sel = id; KF.state.tplSel = id;
    KF.$$(".tp-card", grid).forEach((c) => { const on = c.dataset.id === id; c.setAttribute("aria-selected", String(on)); c.tabIndex = on ? 0 : -1; if (on && focus) { c.focus(); c.scrollIntoView({ block: "nearest" }); } });
    drawPreview();
  }
  grid.addEventListener("keydown", (e) => {
    const cards = KF.$$(".tp-card", grid);
    const i = cards.findIndex((c) => c.dataset.id === sel);
    if (i < 0) return;
    const cols = Math.max(1, Math.round(grid.clientWidth / cards[0].offsetWidth));
    const map = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
    if (map[e.key] != null) { e.preventDefault(); const j = KF.clamp(i + map[e.key], 0, cards.length - 1); select(cards[j].dataset.id, true); }
    else if (e.key === "Home") { e.preventDefault(); select(cards[0].dataset.id, true); }
    else if (e.key === "End") { e.preventDefault(); select(cards[cards.length - 1].dataset.id, true); }
    else if (e.key === "Enter") { e.preventDefault(); const t = T.find((x) => x.id === sel); t && useTemplate(t); }
  });

  let groupId = KF.state.tplGroup || null;
  function drawPreview() {
    const t = T.find((x) => x.id === sel);
    preview.innerHTML = "";
    if (!t) return;
    const trig = triggerFor(t.trigger, t.id);
    const tt = KF.triggerType(trig.type);
    const defGroup = { Text: "g-text", Files: "g-files", Windows: "g-windows", Productivity: "g-dev", System: "g-system" }[t.category];
    const gid = groupId && KF.group(groupId) ? groupId : defGroup;
    const groupSel = KF.select({ options: D.groups.map((g) => ({ value: g.id, label: g.name, icon: g.icon })), value: gid, size: "sm", width: "100%", ariaLabel: "Add to group", onChange: (v) => { groupId = v; KF.state.tplGroup = v; } });
    const useBtn = KF.tactile(used[t.id] ? "Use again" : "Use template", { variant: "accent", icon: "plus", onClick: () => useTemplate(t, groupSel.value) });
    useBtn.classList.add("tp-use");
    preview.appendChild(h("div.panel.tp-pv", { "data-id": t.id },
      h("div.card.tp-pv-card", null,
        h("div.tp-pv-head", null,
          h("span.tp-icon.tp-icon-lg", { html: KF.icon(t.icon || CAT_ICON[t.category], { size: 20 }) }),
          h("div", null, h("h2.tp-pv-name", null, t.name), h("div.tp-pv-meta", null, `${t.category} · ${KF.fmt.num(t.uses)} uses`))),
        h("p.tp-pv-desc", null, t.description),
        t.dangerous ? h("div.tp-danger", { role: "note", html: KF.icon("alert-triangle", { size: 14 }) + "<span>This template deletes data without asking. It’s created <b>disabled</b>; review it before you turn it on.</span>" }) : null,
        h("div.tp-pv-label", null, "Trigger"),
        h("div.tp-trigger", null, h("span.tp-trigger-icon", { html: KF.icon(trig.type === "hotkey" ? "keyboard" : tt.icon, { size: 14 }) }), h("span", null, tt.label), h("span.spacer"),
          trig.type === "hotkey" && /^(Ctrl|Alt|Shift|F\d)/.test(t.trigger) ? h("span", { html: KF.kbd(t.trigger) }) : h("span.t-xs.t-muted", null, KF.describeTrigger(trig).detail || "Set after creating")),
        h("div.tp-pv-label", null, `Actions · ${t.actions.length}`),
        h("ol.tp-steps", null, t.actions.map((a, i) => {
          const m = KF.actionMeta(a);
          return h("li.tp-step", { "data-cat": m.category }, h("span.tp-step-n", null, String(i + 1)), h("span", { html: KF.catIcon(m.category, { size: "sm" }) }), h("span.tp-step-text", null, h("span.tp-step-name", null, m.name), h("span.tp-step-desc", null, m.description)));
        })),
        h("div.tp-pv-label", null, "Add to group"),
        groupSel),
      h("div.tp-pv-foot", null, useBtn, h("p.tp-pv-hint", { html: `Created <b>disabled</b> · ${KF.kbd("enter")} or double-click a card` }))));
  }

  function useTemplate(t, gid) {
    const groupIdUse = gid || (groupId && KF.group(groupId) ? groupId : ({ Text: "g-text", Files: "g-files", Windows: "g-windows", Productivity: "g-dev", System: "g-system" }[t.category]));
    const now = Date.now();
    let name = t.name, n = 2;
    while (D.macros.some((m) => m.name === name)) name = `${t.name} ${n++}`;
    const trig = triggerFor(t.trigger, t.id);
    const m = { id: KF.uid("m"), groupId: groupIdUse, name, enabled: false, description: t.description,
      triggers: [{ id: KF.uid("t"), type: trig.type, enabled: true, config: trig.config }],
      actions: t.actions.map((a) => Object.assign(KF.newAction(a), { params: Object.assign({}, TPL_PARAMS[a] || {}) })),
      variables: [], appScope: { mode: "all", apps: [] }, runCount: 0, successRate: 1, avgMs: 0, lastRun: null, updatedAt: now, createdAt: now, fromTemplate: t.id };
    D.macros.push(m);
    used[t.id] = (used[t.id] || 0) + 1;
    const g = KF.group(groupIdUse);
    KF.toast({ type: "success", title: `Created “${name}”`, description: `In ${g ? g.name : "your macros"} · disabled until you review it`, action: { label: "Open macro", onClick: () => { KF.state.selectedMacroId = m.id; KF.state.selectedGroupId = m.groupId; KF.go("/macros"); } } });
    const navMeta = document.querySelector('.nav-item[data-nav="/macros"] .nav-meta');
    if (navMeta) navMeta.textContent = String(D.macros.length);
    drawGrid(); drawPreview();
  }

  search.addEventListener("input", () => { q = search.value.trim(); drawGrid(); drawPreview(); });
  search.addEventListener("keydown", (e) => { if (e.key === "ArrowDown") { e.preventDefault(); const c = grid.querySelector(".tp-card[aria-selected=true]"); c && c.focus(); } else if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; q = ""; drawGrid(); drawPreview(); } });
  const onSlash = (e) => { if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); } };
  document.addEventListener("keydown", onSlash);

  drawChips(); drawGrid(); drawPreview();
  return () => document.removeEventListener("keydown", onSlash);
}, { title: "Templates", nav: "/templates" });
