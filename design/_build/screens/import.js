/* ==========================================================================
   #/import: preview before anything is added (GOAL stage 5, TODO #3).
   Sources: .keyflow (KF.data.importPreview), Keyboard Maestro, Power Automate.
   Conflicts (same macro name) → rename / replace / skip. Hotkey clashes are
   listed separately. Import really adds groups + macros to KF.data (with Undo).
   ========================================================================== */
const h = KF.h;
const D = KF.data;
const POOL = {
  "Support Replies": ["insert_text_by_pasting", "type_keystroke", "copy", "paste"],
  "Window Management": ["activate_app", "resize_window", "pause"],
  Browser: ["open_url", "click_browser_link", "pause", "type_text"],
  default: ["type_keystroke", "pause", "execute_shell_script", "system_notification"],
};
const GROUP_LOOK = { "Support Replies": ["var(--cat-interface)", "type"], Browser: ["var(--cat-browser)", "compass"], "Power Automate": ["var(--cat-execute)", "workflow"] };

const SAMPLES = {
  keyflow: () => D.importPreview,
  km: () => ({
    fileName: "Keyboard Maestro Macros.kmmacros", path: "C:\\Users\\alex\\Downloads\\Keyboard Maestro Macros.kmmacros", sizeBytes: 64210,
    format: "Keyboard Maestro 11 (plist)", schemaVersion: "KM 11", exportedAt: Date.now() - 6 * 86400000, exportedBy: "MacBook-Alex", variables: 2, trashAfterImport: D.importPreview.trashAfterImport,
    groups: [{ name: "Keyboard Maestro import", status: "new", macros: [
      { name: "Type current date", triggers: ["Typed string ;dd"], actions: 2, status: "new" },
      { name: "Paste as plain text", triggers: ["Ctrl+Shift+V"], actions: 2, status: "conflict", note: "A macro with this name exists (2 actions). Choose rename, replace or skip." },
      { name: "Search selected text", triggers: ["Ctrl+Alt+S"], actions: 3, status: "unsupported", note: "1 action could not be converted (KM “Execute AppleScript”)." },
      { name: "Resize to 1280×720", triggers: ["Ctrl+Alt+7"], actions: 1, status: "new" },
    ] }],
    hotkeyConflicts: [{ keys: "Ctrl+Shift+V", existing: "Paste as plain text" }],
  }),
  pa: () => ({
    fileName: "Invoice export.pad", path: "C:\\Users\\alex\\Documents\\Flows\\Invoice export.pad", sizeBytes: 9432,
    format: "Power Automate Desktop (Robin)", schemaVersion: "PAD 2.4", exportedAt: Date.now() - 12 * 86400000, exportedBy: "Power Automate Desktop", variables: 4, trashAfterImport: D.importPreview.trashAfterImport,
    groups: [{ name: "Power Automate", status: "new", macros: [
      { name: "Invoice export", triggers: [], actions: 14, status: "warning", note: "4 actions (Excel, cloud connectors) become Execute Shell Script stubs." },
      { name: "Rename scanned PDFs", triggers: [], actions: 6, status: "new" },
    ] }],
    hotkeyConflicts: [],
  }),
};
const SOURCES = [
  { value: "keyflow", label: "KeyFlow file", ext: ".keyflow", icon: "package", desc: "Exported from KeyFlow. Double-clicking a file opens it here." },
  { value: "km", label: "Keyboard Maestro", ext: ".kmmacros · .xml", icon: "keyboard", desc: "Converts the actions KeyFlow supports and flags the rest." },
  { value: "pa", label: "Power Automate", ext: ".pad · .robin", icon: "workflow", desc: "Desktop flows. Cloud-only actions are marked as unsupported." },
];
const STATUS = {
  new: { label: "New", cls: "badge-success", icon: "plus" },
  conflict: { label: "Name exists", cls: "badge-warning", icon: "alert-triangle" },
  warning: { label: "Check", cls: "badge-warning", icon: "alert-triangle" },
  unsupported: { label: "Partly converted", cls: "badge-danger", icon: "alert-circle" },
};

KF.route("/import", (view) => {
  const root = KF.screen("import", view);
  root.appendChild(KF.pageHead({ title: "Import", sub: "Preview first: nothing is added until you press Import.", icon: "import" }));
  const body = h("div.page-body.scroll");
  root.appendChild(body);

  let source = KF.state.importSource || "keyflow";
  let P, items, hotkeyChoice, onlyAttention = false;

  /* Local working copy: per macro {include, resolution, rename} */
  function load(src) {
    source = src;
    KF.state.importSource = src;
    P = SAMPLES[src]();
    items = [];
    P.groups.forEach((g, gi) => g.macros.forEach((m, mi) => items.push({ g: gi, m, key: gi + ":" + mi, include: true, resolution: m.status === "conflict" ? "rename" : null, rename: m.name + " (imported)" })));
    hotkeyChoice = {};
    (P.hotkeyConflicts || []).forEach((c) => (hotkeyChoice[c.keys] = "none"));
    render();
  }

  /* ---------------- render ---------------- */
  function render() {
    body.innerHTML = "";
    const left = h("div.im-main");
    const right = h("aside.im-side", { "aria-label": "Import summary" });
    body.appendChild(h("div.im-grid", null, left, right));

    /* source */
    const srcGroup = h("div.im-sources", { role: "radiogroup", "aria-label": "Import from" });
    const srcBtns = SOURCES.map((s) => {
      const on = s.value === source;
      const b = h("button.im-source", { type: "button", role: "radio", "aria-checked": String(on), tabindex: on ? "0" : "-1", dataset: { v: s.value } },
        h("span.im-source-icon", { html: KF.icon(s.icon) }),
        h("span.im-source-text", null, h("span.im-source-label", null, s.label, h("span.im-ext", null, s.ext)), h("span.im-source-desc", null, s.desc)),
        h("span.im-radio", { "aria-hidden": "true" }));
      b.addEventListener("click", () => { if (s.value !== source) load(s.value); setTimeout(() => { const f = body.querySelector(`.im-source[data-v="${s.value}"]`); f && f.focus({ preventScroll: true }); }); });
      return b;
    });
    srcGroup.addEventListener("keydown", (e) => {
      const i = SOURCES.findIndex((s) => s.value === source);
      const n = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % 3 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i + 2) % 3 : null;
      if (n == null) return;
      e.preventDefault(); srcBtns[n].click();
    });
    srcBtns.forEach((b) => srcGroup.appendChild(b));
    left.appendChild(h("section.panel", { "aria-labelledby": "im-src-t" }, h("div.panel-head", null, h("h2.panel-title#im-src-t", null, "Source")), srcGroup));

    /* file card: a ticket with a perforated stub (Kitchen Ticket) */
    const ext = P.fileName.split(".").pop();
    const changeBtn = KF.btn("Change", { size: "sm", icon: "folder", onClick: (e) => KF.menu(changeBtn, [
      { heading: "Recent files" },
      { label: "northwind-team-macros.keyflow", icon: "package", checked: source === "keyflow", onSelect: () => load("keyflow") },
      { label: "Keyboard Maestro Macros.kmmacros", icon: "keyboard", checked: source === "km", onSelect: () => load("km") },
      { label: "Invoice export.pad", icon: "workflow", checked: source === "pa", onSelect: () => load("pa") },
      { sep: true },
      { label: "Browse…", icon: "folder", kbd: "Ctrl+O", onSelect: () => KF.toast({ title: "File picker", description: "Mockup: the Windows file dialog opens here." }) },
    ], { placement: "bottom-end", width: 270 }) });
    left.appendChild(h("section.im-ticket", { "aria-label": "File" },
      h("div.im-ticket-main", null,
        h("div.im-fileicon", { "aria-hidden": "true" }, KF.iconEl("file", { size: 20 }), h("span", null, "." + ext)),
        h("div.im-fileinfo", null,
          h("div.im-filename", null, P.fileName),
          h("div.im-path", { title: P.path }, P.path),
          h("dl.im-meta", null,
            h("div", null, h("dt", null, "Size"), h("dd", null, KF.fmt.bytes(P.sizeBytes))),
            h("div", null, h("dt", null, "Format"), h("dd", null, P.format)),
            h("div", null, h("dt", null, "Schema"), h("dd", null, typeof P.schemaVersion === "number" ? "v" + P.schemaVersion : P.schemaVersion)),
            h("div", null, h("dt", null, "Exported"), h("dd", { title: KF.fmt.dateTime(P.exportedAt) }, KF.fmt.ago(P.exportedAt) + " · " + P.exportedBy)))),
        h("div.im-ticket-actions", null, changeBtn)),
      h("div.im-ticket-stub", { "aria-hidden": "true" }, h("span.im-stub-label", null, "Preview"), h("span.im-barcode"))));

    left.appendChild(h("div.im-safety", { role: "note" },
      KF.iconEl("alert-triangle", { size: 14 }),
      h("span", null, h("b", null, "Imported macros run with your permissions. "), "Check shell scripts and HTTP requests before enabling them. New macros are imported ", h("b", null, "disabled"), ".")));

    /* contents */
    const total = items.length;
    const nActions = P.groups.reduce((n, g) => n + g.macros.reduce((a, m) => a + m.actions, 0), 0);
    const nTriggers = P.groups.reduce((n, g) => n + g.macros.reduce((a, m) => a + m.triggers.length, 0), 0);
    const attention = items.filter((it) => it.m.status !== "new").length;
    const attSeg = KF.segmented({ options: [{ value: "all", label: `All ${total}` }, { value: "att", label: `Needs attention ${attention}` }], value: onlyAttention ? "att" : "all", size: "sm", ariaLabel: "Show", onChange: (v) => { onlyAttention = v === "att"; drawList(); } });
    const list = h("div.im-list");
    left.appendChild(h("section.panel", { "aria-labelledby": "im-c-t" },
      h("div.panel-head", null, h("h2.panel-title#im-c-t", null, "Contents"),
        h("span.im-counts", null, [[P.groups.length, "groups"], [total, "macros"], [nActions, "actions"], [nTriggers, "triggers"], [P.variables, "variables"]].map(([n, l]) => h("span", null, h("b", null, String(n)), " " + l))),
        h("div.panel-actions", null, attSeg)),
      h("div.card", null, list),
      (P.hotkeyConflicts || []).length ? hotkeyBlock() : null));

    function drawList() {
      list.innerHTML = "";
      P.groups.forEach((g, gi) => {
        const its = items.filter((it) => it.g === gi && (!onlyAttention || it.m.status !== "new"));
        if (!its.length) return;
        const all = items.filter((it) => it.g === gi);
        const nOn = all.filter((it) => it.include).length;
        const exists = D.groups.some((x) => x.name === g.name);
        const gcb = KF.checkbox({ checked: nOn === all.length, indeterminate: nOn > 0 && nOn < all.length, ariaLabel: `Include all of ${g.name}`, onChange: (v) => { all.forEach((it) => { it.include = v; if (!v && it.resolution === "skip") it.resolution = "rename"; }); drawList(); summary(); } });
        list.appendChild(h("div.im-group", null, gcb,
          h("span.im-group-icon", { html: KF.icon(exists ? "folder" : "folder-plus", { size: 14 }) }),
          h("span.im-group-name", null, g.name),
          h("span", { class: "badge " + (exists ? "badge-outline" : "badge-accent") }, exists ? "Merges into existing group" : "New group"),
          h("span.im-group-n", null, `${nOn}/${all.length}`)));
        its.forEach((it) => list.appendChild(macroRow(it)));
      });
      if (!list.children.length) list.appendChild(h("div.im-empty", null, KF.iconEl("check-circle"), "Nothing needs attention."));
    }
    function macroRow(it) {
      const st = STATUS[it.m.status];
      const skipped = it.resolution === "skip";
      const cb = KF.checkbox({ checked: it.include && !skipped, ariaLabel: `Include ${it.m.name}`, onChange: (v) => { it.include = v; if (v && skipped) it.resolution = "rename"; drawList(); summary(); } });
      const trig = it.m.triggers.length ? it.m.triggers.map((t) => /^(Ctrl|Alt|Win|Shift|F\d)/.test(t) ? KF.kbd(t) : `<span class="im-trig">${KF.icon("text-cursor", { size: 12 })}${KF.esc(t.replace(/^Typed string /, ""))}</span>`).join("") : `<span class="im-trig t-faint">No trigger</span>`;
      const row = h("div", { class: "im-row" + (!it.include || skipped ? " is-off" : ""), dataset: { status: it.m.status } },
        cb,
        h("div.im-row-main", null,
          h("div.im-row-top", null,
            h("span.im-name", null, it.resolution === "rename" && it.include ? it.rename : it.m.name),
            h("span.im-row-trig", { html: trig }),
            h("span.im-acts", null, `${it.m.actions} action${it.m.actions === 1 ? "" : "s"}`),
            h("span", { class: "badge " + st.cls, html: KF.icon(st.icon) + st.label })),
          it.m.note ? h("p.im-note", null, it.m.note) : null,
          it.m.status === "conflict" && it.include ? resolver(it) : null));
      return row;
    }
    function resolver(it) {
      const input = h("input.input.input-sm.im-rename", { value: it.rename, "aria-label": "New name", spellcheck: "false" });
      input.addEventListener("input", () => { it.rename = input.value; const n = input.closest(".im-row").querySelector(".im-name"); n.textContent = input.value || it.m.name; input.setAttribute("aria-invalid", String(!input.value.trim() || D.macros.some((m) => m.name === input.value.trim()))); summary(); });
      const seg = KF.segmented({ options: [{ value: "rename", label: "Keep both", icon: "copy" }, { value: "replace", label: "Replace", icon: "refresh" }, { value: "skip", label: "Skip", icon: "x" }], value: it.resolution, size: "sm", ariaLabel: `Resolve name conflict for ${it.m.name}`, onChange: (v) => {
        it.resolution = v;
        if (v === "skip") { drawList(); summary(); setTimeout(() => { const s = list.querySelector(`[data-key="${it.key}"] .seg-item[aria-checked="true"]`); s && s.focus(); }); return; }
        wrap.dataset.res = v; summary(); refreshHotkeys();
      } });
      const wrap = h("div.im-resolve", { dataset: { res: it.resolution, key: it.key } }, seg,
        h("div.im-res-detail", null,
          h("label.im-res-rename", null, h("span.t-xs.t-muted", null, "Import as"), input),
          h("span.im-res-replace.t-xs", { html: KF.icon("alert-triangle", { size: 12 }) + "The existing macro is snapshotted first, then overwritten. Undo from History." })));
      return wrap;
    }
    drawList();

    function hotkeyBlock() {
      const box = h("div.im-hotkeys");
      box.appendChild(h("div.im-hk-head", { html: KF.icon("keyboard", { size: 14 }) + "<b>Hotkey conflicts</b>" }));
      (P.hotkeyConflicts || []).forEach((c) => {
        const sel = KF.select({ options: [{ value: "none", label: "Import without this hotkey" }, { value: "move", label: "Move hotkey to the imported macro" }, { value: "both", label: "Keep on both (one will win)" }], value: hotkeyChoice[c.keys], size: "sm", width: 250, ariaLabel: `Resolve ${c.keys}`, onChange: (v) => { hotkeyChoice[c.keys] = v; summary(); } });
        const row = h("div.im-hk-row", { dataset: { keys: c.keys } }, h("span", { html: KF.kbd(c.keys) }), h("span.im-hk-text", null, "already triggers ", h("b", null, c.existing)), h("span.spacer"), h("span.im-hk-resolved.badge.badge-success", { html: KF.icon("check") + "Resolved by Replace" }), sel);
        box.appendChild(row);
      });
      setTimeout(refreshHotkeys);
      return box;
    }
    function refreshHotkeys() {
      KF.$$(".im-hk-row", body).forEach((row) => {
        const keys = row.dataset.keys;
        const it = items.find((x) => x.m.status === "conflict" && x.m.triggers.includes(keys));
        row.classList.toggle("is-resolved", !!(it && it.include && it.resolution === "replace"));
      });
    }

    /* summary (right) */
    const sumBody = h("div.im-sum");
    const trashSw = KF.switch({ checked: !!D.settings.trashKeyflowAfterImport, ariaLabel: "Move file to Recycle Bin after import", onChange: (v) => { D.settings.trashKeyflowAfterImport = v; D.importPreview.trashAfterImport = v; } });
    const importBtn = KF.tactile("Import", { variant: "accent", icon: "import", onClick: doImport });
    importBtn.classList.add("im-go");
    right.appendChild(h("section.panel.im-sum-panel", null,
      h("div.panel-head", null, h("h2.panel-title", null, "Summary")),
      h("div.card.card-pad", null, sumBody,
        h("div.divider"),
        h("label.im-trash", null, h("span.im-trash-text", null, h("span.t-strong", null, "Move file to Recycle Bin after import"), h("span.field-hint", null, "Only after a successful import. You can restore it from the Recycle Bin.")), trashSw)),
      h("div.im-actions", null, KF.btn("Cancel", { onClick: cancel }), importBtn)));
    right.appendChild(h("p.im-side-note", { html: KF.icon("info", { size: 12 }) + `<span>Imported macros start <b>disabled</b>. Defaults live in Settings → Import/Export.</span>` }));
    function summary() {
      const on = items.filter((it) => it.include && it.resolution !== "skip");
      const c = { add: on.filter((it) => it.resolution !== "replace").length, replace: on.filter((it) => it.resolution === "replace").length, renamed: on.filter((it) => it.resolution === "rename").length, skip: items.length - on.length };
      const badName = on.some((it) => it.resolution === "rename" && (!it.rename.trim() || D.macros.some((m) => m.name === it.rename.trim())));
      sumBody.innerHTML = "";
      [["Add", c.add, "plus"], ["Replace", c.replace, "refresh"], ["Renamed", c.renamed, "pencil"], ["Skip", c.skip, "x"], ["Variables", P.variables, "variable"]].forEach(([l, n, ic]) =>
        sumBody.appendChild(h("div", { class: "im-sum-row" + (n ? "" : " is-zero") }, h("span", { html: KF.icon(ic, { size: 13 }) + l }), h("b", null, String(n)))));
      const n = c.add + c.replace;
      importBtn.querySelector(".tactile-face span").textContent = n ? `Import ${n} macro${n === 1 ? "" : "s"}` : "Nothing to import";
      importBtn.disabled = !n || badName;
      importBtn.setAttribute("data-tip", badName ? "Pick a unique name for the renamed macro" : "");
      if (!badName) importBtn.removeAttribute("data-tip");
    }
    summary();

    function cancel() {
      KF.toast({ title: "Import cancelled", description: `${P.fileName} was left untouched.` });
      KF.go("/dashboard");
    }

    function doImport() {
      importBtn.disabled = true;
      importBtn.querySelector(".tactile-face span").textContent = "Importing…";
      setTimeout(() => commit(), KF.reducedMotion() ? 200 : 650);
    }
    function commit() {
      const created = { groups: [], macros: [], replaced: [] };
      const now = Date.now();
      P.groups.forEach((g, gi) => {
        const its = items.filter((it) => it.g === gi && it.include && it.resolution !== "skip");
        if (!its.length) return;
        let grp = D.groups.find((x) => x.name === g.name);
        if (!grp) {
          const look = GROUP_LOOK[g.name] || ["var(--cat-text)", "folder"];
          grp = { id: KF.uid("g"), name: g.name, color: look[0], icon: look[1], enabled: true, expanded: true };
          D.groups.push(grp); created.groups.push(grp);
        }
        const pool = POOL[g.name] || POOL.default;
        its.forEach((it) => {
          const actions = Array.from({ length: it.m.actions }, (_, i) => KF.newAction(pool[i % pool.length]));
          if (it.resolution === "replace") {
            const ex = D.macros.find((m) => m.name === it.m.name);
            if (ex) { created.replaced.push({ m: ex, actions: ex.actions, updatedAt: ex.updatedAt }); ex.actions = actions; ex.updatedAt = now; return; }
          }
          const keepHotkey = !(P.hotkeyConflicts || []).some((c) => it.m.triggers.includes(c.keys) && hotkeyChoice[c.keys] === "none" && it.resolution !== "replace");
          const triggers = it.m.triggers.filter((t) => keepHotkey || !/^(Ctrl|Alt|Win|F\d)/.test(t)).map((t) => /^Typed string /.test(t)
            ? { id: KF.uid("t"), type: "typed_string", enabled: true, config: { text: t.replace(/^Typed string /, "") } }
            : { id: KF.uid("t"), type: "hotkey", enabled: true, config: { keys: t } });
          const m = { id: KF.uid("m"), groupId: grp.id, name: it.resolution === "rename" ? it.rename.trim() : it.m.name, enabled: false, triggers, actions, variables: [], appScope: { mode: "all", apps: [] },
            description: `Imported from ${P.fileName}.`, runCount: 0, successRate: 1, avgMs: 0, lastRun: null, updatedAt: now, createdAt: now, imported: true };
          D.macros.push(m); created.macros.push(m);
        });
      });
      (P.hotkeyConflicts || []).forEach((c) => {
        if (hotkeyChoice[c.keys] !== "move") return;
        const ex = D.macros.find((m) => m.name === c.existing && !m.imported);
        ex && ex.triggers.forEach((t) => { if (t.config.keys === c.keys) t.enabled = false; });
      });
      KF.state.lastImport = created;
      showDone(created);
    }
  }

  /* ---------------- done: a receipt ---------------- */
  function showDone(created) {
    const trashed = !!D.settings.trashKeyflowAfterImport;
    const n = created.macros.length + created.replaced.length;
    body.innerHTML = "";
    const byGroup = {};
    created.macros.forEach((m) => { const g = KF.group(m.groupId); (byGroup[g.name] = byGroup[g.name] || []).push(m.name); });
    created.replaced.forEach((r) => { const g = KF.group(r.m.groupId); (byGroup[g.name] = byGroup[g.name] || []).push(r.m.name + " (replaced)"); });
    const lines = Object.entries(byGroup).map(([g, ms]) => h("div.im-rc-group", null, h("div.im-rc-line", null, h("b", null, g), h("span", null, String(ms.length))), ms.map((x) => h("div.im-rc-sub", null, x))));
    const receipt = h("div.im-receipt", { role: "status" },
      h("div.im-rc-head", null, h("span.im-rc-check", { html: KF.icon("check", { size: 16 }) }), h("div", null, h("div.im-rc-title", null, `Imported ${n} macro${n === 1 ? "" : "s"}`), h("div.im-rc-time", null, KF.fmt.dateTime(Date.now())))),
      h("div.im-rc-rule"), h("div.im-rc-file", null, P.fileName),
      lines,
      h("div.im-rc-rule"),
      h("div.im-rc-line", null, h("span", null, "New groups"), h("b", null, String(created.groups.length))),
      h("div.im-rc-line", null, h("span", null, "State"), h("b", null, "Disabled")),
      h("div.im-rc-line", null, h("span", null, "File"), h("b", null, trashed ? "In Recycle Bin" : "Kept")),
      h("div.im-rc-barcode", { "aria-hidden": "true" }));
    const actions = h("div.im-done-actions", null,
      KF.tactile("Open macros", { icon: "zap", onClick: () => { const m = created.macros[0] || (created.replaced[0] && created.replaced[0].m); if (m) { KF.state.selectedMacroId = m.id; KF.state.selectedGroupId = m.groupId; } KF.go("/macros"); } }),
      KF.btn("Undo import", { icon: "undo", onClick: undo }),
      KF.btn("Import another", { variant: "ghost", onClick: () => load(source) }));
    body.appendChild(h("div.im-done", null, receipt, actions));
    if (trashed) KF.toast({ title: "Moved to Recycle Bin", description: P.fileName, icon: "trash", action: { label: "Restore", onClick: () => KF.toast({ type: "success", title: "File restored", description: P.path }) } });
    function undo() {
      created.macros.forEach((m) => { const i = D.macros.indexOf(m); i >= 0 && D.macros.splice(i, 1); });
      created.groups.forEach((g) => { const i = D.groups.indexOf(g); i >= 0 && D.groups.splice(i, 1); });
      created.replaced.forEach((r) => { r.m.actions = r.actions; r.m.updatedAt = r.updatedAt; });
      KF.toast({ title: "Import undone", description: `${n} macro${n === 1 ? "" : "s"} removed.` });
      load(source);
    }
  }

  load(source);
}, { title: "Import preview", nav: "/import" });
