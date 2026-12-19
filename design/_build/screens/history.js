/* KeyFlow mockup · screens/history.js
   History lives inside the macro editor, as the History tab of its right panel (#/macros/<id>/history).
   This file provides:
     KF.macroHistory.mount(el, macro, opts) → { tools: [Node], createSnapshot(), cleanup() }
       opts: makeAction(type), onChange(), beforeChange(label) (the editor's undo checkpoint),
             compact (panel layout: versions above the diff, snapshot button in its own head),
             onWide(bool) (side by side asks the panel to widen)
     KF.macroHistory.count(macro)           → number of snapshots
   and the legacy #/history route, which redirects to the History tab of the last selected macro.

   KF.data.snapshots stores diffs only. Full versions are reconstructed as real action trees by
   undoing those diffs backwards from the macro's current actions (ids are kept, so diffs line up).
   That is what lets Restore put a real action list back into macro.actions. */
const { h } = KF;

const HS = KF.state.history || (KF.state.history = {});
HS.models = HS.models || {};
HS.sel = HS.sel || {};
HS.expanded = HS.expanded || {};
HS.mode = HS.mode || "unified";

const SLOT_KEYS = ["thenActions", "elseActions", "children"];
const nameOf = (type) => (KF.actionMeta(type) || {}).name || type;
const catOf = (type) => (KF.actionMeta(type) || {}).category || "text";
const describe = (a) => a._note || KF.describeAction(a) || "";
const deep = (x) => JSON.parse(JSON.stringify(x));
const nums = (s) => (String(s).match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

/* ---------- reconstruct versions (real action trees) ---------- */
function findAll(list, pred, out) {
  out = out || [];
  list.forEach((a, i) => { if (pred(a)) out.push({ list, index: i, a }); SLOT_KEYS.forEach((s) => a[s] && findAll(a[s], pred, out)); });
  return out;
}
function stripName(summary, type) {
  const s = String(summary || "").trim(), n = nameOf(type);
  if (s.toLowerCase().startsWith(n.toLowerCase())) return s.slice(n.length).trim();
  const first = n.split(" ")[0];
  return s.toLowerCase().startsWith(first.toLowerCase() + " ") ? s.slice(first.length).trim() : s;
}
function splitChange(op) {
  if (op.before && op.after) return [op.before, op.after];
  const p = String(op.summary || "").split(" → ");
  return [p[0] || "", p.slice(1).join(" → ")];
}
/** A diff said "modified X → Y": put X back into the action's params. */
function undoModified(tree, op) {
  const [Lt, Rt] = splitChange(op);
  const cands = findAll(tree, (x) => x.type === op.actionType);
  if (!cands.length) return;
  const R = Rt.trim();
  const hit = cands.find((c) => R && JSON.stringify(c.a.params || {}).includes(R)) || cands[0];
  const a = hit.a, p = a.params || (a.params = {});
  let changed = false;
  const Ln = nums(Lt), Rn = nums(Rt);
  if (Ln.length && Ln.length === Rn.length) {
    const used = new Set();
    Rn.forEach((r, i) => {
      for (const k of Object.keys(p)) {
        if (used.has(k) || typeof p[k] !== "number") continue;
        if (p[k] === r) { p[k] = Ln[i]; used.add(k); changed = true; break; }
        if (p[k] === r * 1000) { p[k] = Ln[i] * 1000; used.add(k); changed = true; break; }
      }
    });
  }
  if (!changed && R) {
    let Lv = Lt.trim();
    const fw = Lv.split(/\s+/)[0].toLowerCase();
    if (Object.keys(p).some((k) => k.toLowerCase() === fw)) Lv = Lv.slice(fw.length).trim();
    for (const k of Object.keys(p)) {
      if (typeof p[k] === "string" && p[k].includes(R)) { p[k] = p[k].replace(R, Lv); changed = true; break; }
    }
  }
  if (!changed) a._note = stripName(Lt, a.type) || Lt;
}
function undoAdded(tree, op) {
  const c = findAll(tree, (x) => x.type === op.actionType);
  const last = c[c.length - 1];
  if (last) last.list.splice(last.index, 1);
}
function undoRemoved(tree, op, mk) {
  const a = mk(op.actionType);
  const text = stripName(op.summary, op.actionType);
  const key = Object.keys(a.params || {}).find((k) => typeof a.params[k] === "string");
  if (key && text) a.params[key] = text; else if (text) a._note = text;
  let at = -1;
  tree.forEach((x, i) => { if (x.type === op.actionType) at = i; });
  tree.splice(at >= 0 ? at + 1 : tree.length, 0, a);
}
function undoDiff(diff, tree, mk) {
  const t = deep(tree);
  (diff || []).forEach((op) => {
    if (op.op === "added") undoAdded(t, op);
    else if (op.op === "modified") undoModified(t, op);
    else if (op.op === "removed") undoRemoved(t, op, mk);
  });
  return t;
}
function buildModel(m, mk) {
  const snaps = KF.data.snapshots.filter((s) => s.macroId === m.id).sort((a, b) => b.timestamp - a.timestamp);
  const edited = Math.max(m.updatedAt || 0, snaps[0] ? snaps[0].timestamp : 0) || Date.now();
  const cur = { id: "current", label: "Current version", timestamp: edited, isCurrent: true };
  Object.defineProperty(cur, "actions", { get: () => m.actions, enumerable: true });
  const versions = [cur];
  let state = deep(m.actions);
  snaps.forEach((s) => {
    versions.push({ id: s.id, label: s.label, timestamp: s.timestamp, auto: !!s.auto, diff: s.diff || [], actions: deep(state) });
    state = undoDiff(s.diff, state, mk);
  });
  const oldest = snaps[snaps.length - 1];
  if (oldest && oldest.diff && oldest.diff.length) {
    versions.push({ id: "created-" + m.id, label: "Macro created", timestamp: Math.min(m.createdAt || Infinity, oldest.timestamp - 86400000), auto: true, isOrigin: true, diff: [], actions: state });
  }
  return { versions };
}

/* ---------- diff two action trees (LCS on action id) ---------- */
function flatten(actions) {
  const out = [];
  KF.walkActions(actions, (a, depth) => out.push({ uid: a.id, type: a.type, text: describe(a), params: a.params || {}, sig: JSON.stringify(a.params || {}) + "|" + (a._note || ""), depth: depth || 0 }));
  return out;
}
function diffItems(a, b) {
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i].uid === b[j].uid ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const rows = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i].uid === b[j].uid) { rows.push({ op: a[i].text === b[j].text && a[i].sig === b[j].sig ? "same" : "modified", a: a[i], b: b[j], ai: i, bi: j }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { rows.push({ op: "removed", a: a[i], ai: i }); i++; }
    else { rows.push({ op: "added", b: b[j], bi: j }); j++; }
  }
  while (i < n) { rows.push({ op: "removed", a: a[i], ai: i }); i++; }
  while (j < m) { rows.push({ op: "added", b: b[j], bi: j }); j++; }
  return rows;
}
function wordDiff(x, y) {
  const A = String(x).split(/(\s+)/), B = String(y).split(/(\s+)/);
  const n = A.length, m = B.length, L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  const push = (op, t) => { const l = out[out.length - 1]; if (l && l.op === op) l.text += t; else out.push({ op, text: t }); };
  while (i < n && j < m) { if (A[i] === B[j]) { push("eq", A[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push("del", A[i++]); else push("ins", B[j++]); }
  while (i < n) push("del", A[i++]);
  while (j < m) push("ins", B[j++]);
  return out;
}
/** When the summary reads the same but params differ (e.g. a timeout), spell the changed params out. */
const pretty = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const fmtVal = (k, v) => (typeof v === "number" && /timeout|duration|delay|interval|ms$/i.test(k) ? KF.fmt.ms(v) : typeof v === "object" ? JSON.stringify(v) : String(v));
function changeTexts(A, B) {
  if (A.text !== B.text) return [A.text, B.text];
  const keys = [...new Set(Object.keys(A.params).concat(Object.keys(B.params)))].filter((k) => JSON.stringify(A.params[k]) !== JSON.stringify(B.params[k]));
  const side = (P) => keys.map((k) => pretty(k) + " " + (P[k] === undefined ? "—" : fmtVal(k, P[k]))).join(", ");
  const base = A.text ? A.text + " · " : "";
  return keys.length ? [base + side(A.params), base + side(B.params)] : [A.text, B.text];
}
const countOps = (rows) => rows.reduce((c, r) => (c[r.op]++, c), { added: 0, removed: 0, modified: 0, same: 0 });
const dayLabel = (ts) => {
  const d = new Date(ts), n = new Date(), y = new Date(n);
  y.setDate(n.getDate() - 1);
  return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === y.toDateString() ? "Yesterday" : KF.fmt.date(ts);
};

/* ====================================================================== */
/* The History tab                                                         */
/* ====================================================================== */
function mount(el, m, opts) {
  opts = opts || {};
  const mk = opts.makeAction || ((t) => KF.newAction(t));
  if (!HS.models[m.id]) HS.models[m.id] = buildModel(m, mk);
  const md = HS.models[m.id];
  const compact = !!opts.compact;
  const root = h("div", { class: "scr-history hs-root" + (compact ? " is-compact" : "") });
  el.appendChild(root);

  const list = h("div.hs-tl", { role: "listbox", "aria-label": "Versions" });
  const tlCount = h("span.hs-count.t-num");
  const snapBtn = KF.btn(compact ? "Snapshot" : "Create snapshot", { icon: "plus", size: "sm", variant: compact ? "ghost" : "secondary", onClick: () => createSnapshot(), tip: "Save the current version", kbd: "Ctrl+Shift+S" });
  const side = h("section.hs-side", { "aria-label": "Versions" },
    h("div.hs-side-head", null, h("span.hs-h", null, "Versions"), tlCount, compact ? h("span.grow") : null, compact ? snapBtn : null),
    h("div.hs-tl-scroll.scroll", null, list));
  const main = h("section.hs-main", { "aria-label": "Changes" });
  root.append(side, main);

  /* ---------- selection ---------- */
  function rowsFor(v) { return diffItems(flatten(v.actions), flatten(md.versions[0].actions)); }
  function selected() {
    const vs = md.versions;
    let id = HS.sel[m.id];
    if (!id || !vs.find((v) => v.id === id)) {
      const firstDiff = vs.slice(1).find((v) => rowsFor(v).some((r) => r.op !== "same"));
      id = (firstDiff || vs[1] || vs[0]).id;
      HS.sel[m.id] = id;
    }
    return vs.find((v) => v.id === id);
  }
  function choose(id, focus) {
    HS.sel[m.id] = id;
    renderList(focus ? id : null);
    renderMain();
  }

  /* ---------- timeline ---------- */
  function renderList(focusId) {
    const vs = md.versions, cur = selected();
    list.innerHTML = "";
    const n = vs.filter((v) => !v.isCurrent && !v.isOrigin).length;
    tlCount.textContent = n + " snapshot" + (n === 1 ? "" : "s");
    let lastDay = null;
    vs.forEach((v, i) => {
      const day = v.isCurrent ? "Now" : dayLabel(v.timestamp);
      if (day !== lastDay) { list.appendChild(h("div.hs-day", { role: "presentation" }, day)); lastDay = day; }
      const on = v === cur;
      const c = { added: 0, removed: 0, modified: 0 };
      (v.diff || []).forEach((d) => c[d.op]++);
      const changes = (v.diff || []).length;
      const opt = h("div.hs-item", {
        role: "option", id: "hs-" + v.id, tabindex: on ? "0" : "-1", "aria-selected": String(on),
        "data-current": v.isCurrent ? "true" : null, "data-last": i === vs.length - 1 ? "true" : null,
        onClick: () => choose(v.id),
        onKeydown: (e) => {
          const items = KF.$$(".hs-item", list), k = items.indexOf(e.currentTarget);
          let nx = null;
          if (e.key === "ArrowDown") nx = Math.min(items.length - 1, k + 1);
          else if (e.key === "ArrowUp") nx = Math.max(0, k - 1);
          else if (e.key === "Home") nx = 0;
          else if (e.key === "End") nx = items.length - 1;
          if (nx != null) { e.preventDefault(); choose(items[nx].id.slice(3), true); }
        },
      },
        h("span.hs-rail", { "aria-hidden": "true" }, h("span.hs-node")),
        h("span.hs-body", null,
          h("span.hs-row1", null,
            h("span.hs-label.t-trunc", null, v.label),
            v.isCurrent ? h("span.badge.badge-accent", null, "Live") : v.auto ? h("span.badge", null, "Auto") : null),
          h("span.hs-meta.t-num", null,
            v.isCurrent ? `${flatten(v.actions).length} actions · edited ${KF.fmt.ago(v.timestamp)}` : `${KF.fmt.hm(v.timestamp)} · ${KF.fmt.ago(v.timestamp)}`),
          changes ? h("span.hs-chips.t-num", { "aria-label": `${c.added} added, ${c.removed} removed, ${c.modified} changed in this snapshot` },
            c.added ? h("span.hs-chip.is-add", null, "+" + c.added) : null,
            c.removed ? h("span.hs-chip.is-rem", null, "−" + c.removed) : null,
            c.modified ? h("span.hs-chip.is-mod", null, "~" + c.modified) : null)
            : null));
      list.appendChild(opt);
    });
    if (focusId) { const f = list.querySelector("#hs-" + CSS.escape(focusId)); if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: "nearest" }); } }
  }

  /* ---------- diff ---------- */
  const fold = (n, onClick) => h("button.hs-fold", { type: "button", onClick }, KF.iconEl("chevrons-up-down", { size: 12 }), `${n} unchanged action${n > 1 ? "s" : ""}`);
  function textNode(row, side) {
    const t = h("span.hs-text");
    if (row.op === "modified") {
      const [x, y] = changeTexts(row.a, row.b);
      wordDiff(x, y).forEach((p) => {
        if (p.op === "eq") t.appendChild(document.createTextNode(p.text));
        else if (p.op === "del" && side !== "b") t.appendChild(h("del.hs-del", null, p.text));
        else if (p.op === "ins" && side !== "a") t.appendChild(h("ins.hs-ins", null, p.text));
      });
      return t;
    }
    const it = row.b || row.a;
    if (it.text) t.textContent = it.text; else t.appendChild(h("span.t-faint", null, "No options"));
    return t;
  }
  const act = (it, row, side) => h("span.hs-act", { style: { "--d": it.depth } },
    KF.frag(KF.catIcon(catOf(it.type), { size: "sm" })), h("span.hs-name", null, nameOf(it.type)), textNode(row, side));
  const SIGN = { added: "+", removed: "−", modified: "~", same: "" };
  const OPL = { added: "Added", removed: "Removed", modified: "Changed", same: "Unchanged" };

  function unifiedRow(r) {
    const it = r.b || r.a;
    return h("div.hs-u", { role: "row", "data-op": r.op, "aria-label": OPL[r.op] + ": " + nameOf(it.type) },
      h("span.hs-sign", { "aria-hidden": "true" }, SIGN[r.op]),
      h("span.hs-n.t-num", { "aria-hidden": "true" }, r.op === "removed" ? "" : String(r.bi + 1)),
      act(it, r, "u"));
  }
  function splitRow(r) {
    const cell = (it, idx, side) => it
      ? h("div.hs-cell", { "data-op": r.op }, h("span.hs-sign", { "aria-hidden": "true" }, SIGN[r.op]), h("span.hs-n.t-num", null, String(idx + 1)), act(it, r, side))
      : h("div.hs-cell.is-blank", { "aria-hidden": "true" });
    return h("div.hs-s", { role: "row", "data-op": r.op }, cell(r.a, r.ai, "a"), cell(r.b, r.bi, "b"));
  }

  function renderMain() {
    main.innerHTML = "";
    const v = selected();
    if (opts.onWide) opts.onWide(HS.mode === "split" && !!v && !v.isCurrent);
    if (!v || v.isCurrent) {
      main.appendChild(h("div.hs-empty", null, KF.empty({
        icon: "history",
        title: md.versions.length > 1 ? "This is the live version" : "No snapshots yet",
        description: md.versions.length > 1 ? "Pick an older version on the left to see what changed since then." : "Create a snapshot now. After your next edit you can compare and roll back.",
        actions: [KF.btn("Create snapshot", { icon: "plus", onClick: createSnapshot })],
      })));
      return;
    }
    const rows = rowsFor(v), c = countOps(rows);
    const mode = HS.mode;
    const seg = KF.segmented({ size: "sm", ariaLabel: "Diff layout", value: mode, options: [{ value: "unified", label: "Unified", icon: "list" }, { value: "split", label: "Side by side", icon: "split" }],
      onChange: (x) => { HS.mode = x; renderMain(); } });
    const restoreBtn = KF.btn("Restore", { size: "sm", icon: "undo", tip: "Make this the current version", onClick: () => restore(v) });
    if (compact) seg.querySelectorAll(".seg-item").forEach((b) => { const l = b.textContent.trim(); if (l === "Side by side") b.setAttribute("data-tip", "Side by side widens the panel"); });

    const head = h("div.hs-head", null,
      h("div.hs-head-t", null,
        h("span.hs-head-k", null, "Changes since"),
        h("span.hs-head-title.t-trunc", null, v.label),
        h("span.hs-head-sub.t-num", null, KF.fmt.dateTime(v.timestamp) + " · " + flatten(v.actions).length + " → " + flatten(md.versions[0].actions).length + " actions")),
      h("div.hs-head-tools", null, seg, restoreBtn));
    main.appendChild(head);

    const total = c.added + c.removed + c.modified;
    main.appendChild(h("div.hs-stats.t-num", null,
      h("span.hs-chip.is-add" + (c.added ? "" : ".is-zero"), null, "+" + c.added + " added"),
      h("span.hs-chip.is-rem" + (c.removed ? "" : ".is-zero"), null, "−" + c.removed + " removed"),
      h("span.hs-chip.is-mod" + (c.modified ? "" : ".is-zero"), null, "~" + c.modified + " changed"),
      h("span.hs-stats-same", null, c.same + " unchanged")));

    if (!total) {
      main.appendChild(h("div.card.hs-card.hs-same", null, KF.empty({ icon: "check-circle", title: "No differences", description: `“${v.label}” has the same ${rows.length} actions as the live version.` })));
      return;
    }
    const key = m.id + ":" + v.id + ":" + mode;
    const exp = HS.expanded[key] || (HS.expanded[key] = new Set());
    const grid = h("div", { class: "hs-grid hs-grid-" + mode, role: "table", "aria-label": `Changes from ${v.label} to the current version` });
    if (mode === "split") grid.appendChild(h("div.hs-colheads", { role: "row" },
      h("span.hs-colhead", { role: "columnheader" }, h("span.hs-tag", null, "Old"), h("span.t-trunc", null, v.label)),
      h("span.hs-colhead", { role: "columnheader" }, h("span.hs-tag.is-now", null, "Now"), h("span.t-trunc", null, "Current version"))));
    const isCtx = (i) => (rows[i - 1] && rows[i - 1].op !== "same") || (rows[i + 1] && rows[i + 1].op !== "same");
    let i = 0;
    while (i < rows.length) {
      const r = rows[i];
      if (r.op === "same" && !isCtx(i)) {
        let j = i;
        while (j < rows.length && rows[j].op === "same" && !isCtx(j)) j++;
        const n = j - i, start = i;
        if (n >= 2 && !exp.has(start)) { grid.appendChild(fold(n, () => { exp.add(start); renderMain(); })); i = j; continue; }
      }
      grid.appendChild(mode === "split" ? splitRow(r) : unifiedRow(r));
      i++;
    }
    main.appendChild(h("div.card.hs-card", null, h("div.hs-scroll.scroll", null, grid)));
  }

  /* ---------- snapshot / restore ---------- */
  function snapshotOf(actions, label, auto) {
    const prev = md.versions[1];
    const v = { id: KF.uid("s"), label, timestamp: Date.now(), auto, actions: deep(actions) };
    const rows = prev ? diffItems(flatten(prev.actions), flatten(v.actions)) : [];
    v.diff = rows.filter((r) => r.op !== "same").map((r) => ({ op: r.op, actionType: (r.b || r.a).type,
      summary: r.op === "modified" ? r.a.text + " → " + r.b.text : nameOf((r.b || r.a).type) + " " + (r.b || r.a).text }));
    md.versions.splice(1, 0, v);
    KF.data.snapshots.push({ id: v.id, macroId: m.id, timestamp: v.timestamp, label, auto, diff: v.diff });
    return v;
  }
  async function createSnapshot() {
    const label = await KF.prompt({ title: "Create snapshot", description: `Saves the current version of “${m.name}”.`, label: "Label", value: "Manual snapshot", placeholder: "What changed?", confirmLabel: "Create" });
    if (label == null) return;
    const v = snapshotOf(m.actions, label.trim() || "Manual snapshot", false);
    renderList(); renderMain();
    if (opts.onChange) opts.onChange();
    KF.toast({ type: "success", title: "Snapshot created", description: `“${v.label}” · ${flatten(v.actions).length} actions` });
  }
  async function restore(v) {
    const ok = await KF.confirm({
      title: `Restore “${v.label}”?`,
      description: `${m.name} goes back to the version from ${KF.fmt.ago(v.timestamp)} (${flatten(v.actions).length} actions). The current version is saved as a snapshot first, so you can undo this.`,
      confirmLabel: "Restore",
    });
    if (!ok) return;
    if (opts.beforeChange) opts.beforeChange("restore “" + v.label + "”");
    const before = snapshotOf(m.actions, "Before restore", true);
    m.actions = deep(v.actions);
    m.updatedAt = Date.now();
    md.versions[0].timestamp = m.updatedAt;
    HS.sel[m.id] = before.id;
    renderList(); renderMain();
    if (opts.onChange) opts.onChange();
    KF.toast({ type: "success", title: "Version restored", description: `${m.name} now matches “${v.label}”.`, duration: 6000,
      action: { label: "Undo", onClick: () => { m.actions = deep(before.actions); m.updatedAt = Date.now(); if (root.isConnected) { renderList(); renderMain(); } if (opts.onChange) opts.onChange(); KF.toast({ title: "Restore undone", duration: 2000 }); } } });
  }

  renderList(); renderMain();
  return { tools: compact ? [] : [snapBtn], createSnapshot, cleanup: () => { if (opts.onWide) opts.onWide(false); } };
}

KF.macroHistory = {
  mount,
  count: (m) => KF.data.snapshots.filter((s) => s.macroId === m.id).length,
};

/* Legacy route: #/history → the History tab of the last selected macro. */
KF.route("/history", () => {
  // last macro opened in the editor; before any, the sample with the richest history
  const S = KF.state;
  const id = [S.lastEditedMacroId, "m-06", S.selectedMacroId].find((x) => x && KF.macro(x)) || (KF.data.macros[0] || {}).id;
  if (id) KF.go(`/macros/${id}/history`, { replace: true });
}, { title: "History", nav: "/macros" });
