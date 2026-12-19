/* KeyFlow mockup · screens/macros.js  (revision 3)
   #/macros                 the library: search + filter, Pinned, one collapsible section per group
   #/macros/:id             focus editor (focus layout: no sidebar). Top bar with menu bar, context bar,
                            category tool strip, centre List | Graph, right panel, status bar
   #/macros/:id/graph       the same editor with the Graph in the centre
   #/macros/:id/triggers    panel on Triggers   #/macros/:id/variables  panel on Variables
   #/macros/:id/history     panel on History (KF.macroHistory from screens/history.js)
   Everything is local, in-memory state on KF.data; only UI state (collapsed sections, panel) is remembered. */

const h = KF.h;
const S = KF.state;
const D = KF.data;
S.selectedGroupId = "all"; // the library opens on "All"; other screens may pick a group later

/* Other screens open a macro by setting KF.state.selectedMacroId and going to #/macros
   (dashboard, recorder, templates, import, Ctrl+K). The library is an overview now, so a
   selection made by another screen right before arriving there opens that macro's editor. */
let _sel = S.selectedMacroId, _extAt = 0, _internal = false;
try {
  Object.defineProperty(S, "selectedMacroId", { configurable: true, enumerable: true, get: () => _sel, set: (v) => { _sel = v; if (!_internal) _extAt = Date.now(); } });
} catch (e) { /* keep the plain property */ }
function selectMacro(id) { _internal = true; S.selectedMacroId = id; _internal = false; }

/* ------------------------------------------------------------------ */
/* Domain: control-flow slots, fields per action type                  */
/* ------------------------------------------------------------------ */
const SLOT_KEYS = ["thenActions", "elseActions", "children"];
const SLOTS = {
  if_then_else: [["thenActions", "Then"], ["elseActions", "Else"]],
  try_catch: [["thenActions", "Try"], ["elseActions", "Catch"]],
  repeat: [["children", "Repeat"]],
  for_each: [["children", "For each"]],
  while_loop: [["children", "While"]],
  until_loop: [["children", "Until"]],
  switch_case: [["children", "Cases"]],
  group: [["children", "Group"]],
};
const LOOPS = new Set(["repeat", "for_each", "while_loop", "until_loop"]);
const isContainer = (a) => !!SLOTS[a.type];

const COND_TYPES = [
  ["variable_equals", "Variable equals"], ["variable_contains", "Variable contains"], ["variable_is_empty", "Variable is empty"],
  ["variable_not_empty", "Variable is not empty"], ["clipboard_contains", "Clipboard contains"], ["clipboard_equals", "Clipboard equals"],
  ["window_title_contains", "Window title contains"], ["app_is_running", "Application is running"], ["file_exists", "File exists"], ["true", "Always"],
];
const COND_VAR = new Set(["variable_equals", "variable_contains", "variable_is_empty", "variable_not_empty"]);
const COND_NOVAL = new Set(["variable_is_empty", "variable_not_empty", "true"]);

// F(key, label, kind, options|default)
// kinds: text area code mono path var num ms pct bool select keys cond macro
const F = (key, label, kind, opt, def) => ({ key, label, kind, opt, def });
const COND = [F("condition", "Condition", "cond")];
const TITLE = F("title", "Window title", "text", null, "%FrontWindow%");
const FIELDS = {
  type_text: [F("text", "Text", "area")],
  insert_text_by_pasting: [F("text", "Text", "area")],
  set_clipboard_text: [F("text", "Text", "area")],
  type_keystroke: [F("key", "Keystroke", "keys")],
  pause: [F("duration", "Duration", "ms", null, 500)],
  filter_clipboard: [F("filter", "Filter", "select", ["uppercase", "lowercase", "title_case", "trim_whitespace", "remove_line_breaks", "url_encode"])],
  filter_variable: [F("variable", "Variable", "var"), F("filter", "Filter", "select", ["uppercase", "lowercase", "title_case", "trim_whitespace", "remove_line_breaks", "url_encode"])],
  execute_shell_script: [F("shell", "Shell", "select", ["powershell", "cmd", "bash"]), F("script", "Script", "code"), F("variable", "Save output to", "var", null, "scriptOutput"), F("timeout", "Timeout", "ms", null, 10000)],
  execute_javascript: [F("script", "Script", "code"), F("variable", "Save result to", "var", null, "result"), F("timeout", "Timeout", "ms", null, 5000)],
  if_then_else: COND, while_loop: COND, until_loop: COND, assert: COND,
  pause_until: [F("condition", "Condition", "cond"), F("timeout", "Timeout", "ms", null, 15000), F("checkInterval", "Check every", "ms", null, 500)],
  repeat: [F("count", "Times", "num", null, 3), F("variable", "Counter variable", "var", null, "round")],
  for_each: [F("variable", "Item variable", "var", null, "item"), F("source", "Collection", "select", ["lines_in_variable", "files_in_folder", "items_in_json_array", "clipboard_lines"]), F("value", "Source", "mono")],
  switch_case: [F("variable", "Variable", "var")],
  try_catch: [], group: [F("name", "Name", "text", null, "Group")],
  comment: [F("text", "Comment", "area")],
  activate_app: [F("appName", "Application", "text")],
  quit_app: [F("appName", "Application", "text"), F("force", "Force quit", "bool")],
  manipulate_window: [TITLE, F("action", "Action", "select", ["maximize", "minimize", "restore", "close", "fullscreen"])],
  move_window: [TITLE, F("x", "X", "num", null, 0), F("y", "Y", "num", null, 0)],
  resize_window: [TITLE, F("width", "Width", "num", null, 1280), F("height", "Height", "num", null, 800)],
  bring_window_to_front: [TITLE], select_window: [TITLE],
  open_url: [F("url", "URL", "mono", null, "https://")], new_browser_tab: [F("url", "URL", "mono", null, "https://")], set_browser_url: [F("url", "URL", "mono", null, "https://")],
  system_notification: [F("title", "Title", "text", null, "KeyFlow"), F("message", "Message", "area")],
  alert: [F("title", "Title", "text", null, "KeyFlow"), F("message", "Message", "area")],
  display_text: [F("text", "Text", "area"), F("duration", "Duration", "ms", null, 2000), F("fontSize", "Font size", "num", null, 20)],
  speak_text: [F("text", "Text", "area")],
  log: [F("message", "Message", "text")],
  set_variable: [F("variable", "Variable", "var", null, "myVar"), F("value", "Value", "text")],
  set_variable_calc: [F("variable", "Variable", "var", null, "total"), F("expression", "Expression", "mono", null, "%a% + 1")],
  append_variable: [F("variable", "Variable", "var"), F("text", "Text", "text")],
  search_replace: [F("variable", "Variable", "var"), F("search", "Search for", "text"), F("replace", "Replace with", "text"), F("regex", "Regular expression", "bool")],
  set_variables_from_json: [F("variable", "JSON variable", "var"), F("mappings", "Mappings", "mono")],
  http_request: [F("method", "Method", "select", ["GET", "POST", "PUT", "PATCH", "DELETE"]), F("url", "URL", "mono", null, "https://"), F("headers", "Headers", "code"), F("body", "Body", "code"), F("variable", "Save response to", "var", null, "response")],
  telegram_send_message: [F("chatId", "Chat", "text", null, "@me"), F("text", "Message", "area"), F("parseMode", "Format", "select", ["HTML", "Markdown", "None"]), F("disableNotification", "Send silently", "bool")],
  move_file: [F("source", "From", "path"), F("destination", "To", "path")],
  copy_file: [F("source", "From", "path"), F("destination", "To", "path")],
  trash_file: [F("path", "Path", "path")], open_file: [F("path", "Path", "path")], delete_file: [F("path", "Path", "path")], create_folder: [F("path", "Path", "path")], reveal_file: [F("path", "Path", "path")],
  read_file: [F("path", "Path", "path"), F("variable", "Save to", "var", null, "fileText")],
  write_file: [F("path", "Path", "path"), F("text", "Text", "area"), F("append", "Append instead of overwrite", "bool")],
  rename_file: [F("path", "Path", "path"), F("newName", "New name", "text")],
  get_file_attribute: [F("path", "Path", "path"), F("attribute", "Attribute", "select", ["created", "modified", "size", "extension"]), F("variable", "Save to", "var")],
  split_path: [F("path", "Path", "path"), F("dirVariable", "Folder", "var", null, "dir"), F("nameVariable", "Name", "var", null, "filename"), F("extVariable", "Extension", "var", null, "ext")],
  set_volume: [F("level", "Volume", "pct", null, 50)],
  set_dark_mode: [F("enabled", "Dark mode", "bool", null, true)],
  beep: [F("frequency", "Frequency", "num", null, 880), F("duration", "Duration", "ms", null, 120)],
  play_sound: [F("path", "Sound file", "path"), F("async", "Don't wait for it to finish", "bool")],
  move_click_mouse: [F("x", "X", "num", null, 0), F("y", "Y", "num", null, 0), F("button", "Button", "select", ["left", "right", "middle"]), F("clickType", "Click", "select", ["single", "double", "none"]), F("relative", "Relative to front window", "bool"),
    F("speed", "Speed", "select", ["instant", "fast", "natural", "custom"]), F("duration", "Move duration", "ms", null, 400), F("smoothPath", "Smooth path", "bool"), F("jitter", "Human jitter", "pct", null, 0)],
  display_progress: [F("action", "Action", "select", ["show", "update", "hide"]), F("title", "Title", "text"), F("message", "Message", "text")],
  capture_screen: [F("savePath", "Save to", "path"), F("monitor", "Monitor", "num", null, 0)],
  set_clipboard_to_image: [F("imagePath", "Image", "path")],
  prompt_for_input: [F("title", "Title", "text", null, "Input"), F("variable", "Save to", "var", null, "answer")],
  prompt_for_screen_rectangle: [F("variable", "Save to", "var", null, "screenRegion")],
  execute_macro: [F("macroName", "Macro", "macro")], trigger_macro_by_name: [F("macroName", "Macro", "macro")],
  wait_for_browser_load: [F("timeout", "Timeout", "ms", null, 30000)],
  set_browser_field: [F("selector", "CSS selector", "mono"), F("value", "Value", "text")],
  focus_browser_field: [F("selector", "CSS selector", "mono")],
  click_browser_link: [F("text", "Link text", "text"), F("selector", "CSS selector", "mono")],
};
/** fields for an action: declared ones, else inferred from its params */
function fieldsFor(a) {
  if (FIELDS[a.type]) return FIELDS[a.type];
  return Object.keys(a.params || {}).filter((k) => typeof a.params[k] !== "object").map((k) => {
    const v = a.params[k];
    const label = k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
    if (typeof v === "boolean") return F(k, label, "bool");
    if (typeof v === "number") return F(k, label, "num");
    return F(k, label, /path|url|script|selector/i.test(k) ? "mono" : "text");
  });
}
function defaultValue(f) {
  if (f.def !== undefined) return f.def;
  switch (f.kind) {
    case "num": return 1; case "ms": return 500; case "pct": return 50; case "bool": return false;
    case "select": return f.opt[0];
    case "cond": return { type: "variable_equals", variable: "", value: "" };
    case "macro": return (D.macros[0] || {}).name || "";
    case "keys": return "";
    default: return "";
  }
}
function makeAction(type) {
  const a = KF.newAction(type);
  (FIELDS[type] || []).forEach((f) => { a.params[f.key] = defaultValue(f); if (f.kind === "keys") a.params.modifiers = []; });
  (SLOTS[type] || []).forEach(([s]) => (a[s] = []));
  return a;
}
function cloneAction(a) {
  const c = JSON.parse(JSON.stringify(a));
  const re = (x) => { x.id = KF.uid("a"); SLOT_KEYS.forEach((s) => x[s] && x[s].forEach(re)); };
  re(c);
  return c;
}
/** find {list, index, parent, slot, action} for an action id */
function locate(list, id, parent, slot) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.id === id) return { list, index: i, parent: parent || null, slot: slot || null, action: a };
    for (const s of SLOT_KEYS) if (a[s]) { const r = locate(a[s], id, a, s); if (r) return r; }
  }
  return null;
}
function listRef(m, parentId, slot) {
  if (!parentId || parentId === "root") return m.actions;
  const p = locate(m.actions, parentId);
  if (!p) return null;
  if (!p.action[slot]) p.action[slot] = [];
  return p.action[slot];
}
function contains(a, id) { let f = false; KF.walkActions([a], (x) => { if (x.id === id) f = true; }); return f; }
const pretty = (s) => String(s).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const actionName = (a) => KF.actionMeta(a.type).name;
/** param summary; a restored old version may carry a note when its params could not be rebuilt */
const desc = (a) => a._note || KF.describeAction(a);
const curMacro = () => KF.macro(S.selectedMacroId) || D.macros[0];

/* ------------------------------------------------------------------ */
/* Local screen state                                                  */
/* ------------------------------------------------------------------ */
const L = {
  expanded: new Set(),          // expanded action blocks
  sel: null,                    // selected action id
  q: "",                        // library search
  filter: "all",                // all | on | off
  panelPrev: null,              // panel state before a debug session switched it to Variables
  globalsOpen: false,           // Variables tab: globals disclosure
  flash: null,                  // library row to scroll to after duplicate / undo
  focusName: false,             // focus the name field when the editor opens (new macro)
  status: {},                   // action id → running | done | error | paused | skipped
  bps: new Set(),               // breakpoints
  dbg: null,                    // debugger session
  graph: {},                    // per macro: { pos, view }
  fresh: null,                  // id of a just-added action (enter animation)
};
let V = null; // refs of the mounted macros view

function announce(msg) { if (V && V.live) { V.live.textContent = ""; requestAnimationFrame(() => V && (V.live.textContent = msg)); } }
function setMacro(id) {
  if (S.selectedMacroId === id) return;
  stopDebug(true);
  selectMacro(id);
  L.sel = null; L.status = {};
}

/* ------------------------------------------------------------------ */
/* Small builders                                                      */
/* ------------------------------------------------------------------ */
function iconBtn(icon, tip, onClick, o) {
  o = o || {};
  return KF.btn("", Object.assign({ icon, tip, variant: "ghost", size: "sm", onClick }, o));
}
function triggerSummary(m) {
  const t = (m.triggers || [])[0];
  if (!t) return h("span.mc-trig-none", null, "No trigger");
  const d = KF.describeTrigger(t);
  const more = m.triggers.length > 1 ? h("span.mc-more", null, "+" + (m.triggers.length - 1)) : null;
  if (d.keys) return h("span.mc-trig", null, h("span", { html: KF.kbd(d.keys) }), more);
  return h("span.mc-trig", null, KF.iconEl(d.icon, { size: 12 }), h("span.t-trunc", null, d.detail || d.label), more);
}
/** hotkey recorder: button that records the next key combination */
function keyRecorder(value, onChange, label) {
  const b = h("button.btn.btn-sm.mc-keyrec", { type: "button", "aria-label": (label || "Hotkey") + ": " + (value || "not set") + ". Press to record" });
  const paint = (v, rec) => {
    b.innerHTML = "";
    b.dataset.recording = rec ? "true" : "false";
    if (rec) b.appendChild(h("span.mc-rec-dot", { "aria-hidden": "true" })), b.appendChild(h("span", null, v ? "" : "Press keys…")), v && b.appendChild(KF.frag(KF.kbd(v)));
    else if (v) b.appendChild(KF.frag(KF.kbd(v)));
    else b.appendChild(h("span.t-faint", null, "Click to record"));
  };
  paint(value);
  let rec = false;
  const names = { " ": "Space", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Escape: "Esc", Meta: "Win" };
  const onKey = (e) => {
    if (!rec) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) { stop(); paint(value); return; }
    const mods = [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Win"].filter(Boolean);
    if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) { paint(mods.join("+"), true); return; }
    const k = names[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    value = [...mods, k].join("+");
    stop(); paint(value);
    onChange(value, { key: k, modifiers: mods.map((x) => x.toLowerCase()) });
    b.setAttribute("aria-label", (label || "Hotkey") + ": " + value);
  };
  const stop = () => { rec = false; b.dataset.recording = "false"; b.removeEventListener("keydown", onKey); };
  b.addEventListener("click", () => { if (rec) { stop(); paint(value); return; } rec = true; paint("", true); b.addEventListener("keydown", onKey); });
  b.addEventListener("blur", () => { if (rec) { stop(); paint(value); } });
  return b;
}
/** native select (used inside popovers, where KF.select's menu would close the popover) */
function nativeSelect(options, value, onChange, label) {
  const s = h("select.select.mc-nsel", { "aria-label": label });
  options.forEach(([v, l]) => s.appendChild(h("option", { value: v, selected: v === value }, l)));
  s.addEventListener("change", () => onChange(s.value));
  return s;
}

/* ------------------------------------------------------------------ */
/* Config fields                                                       */
/* ------------------------------------------------------------------ */
function fieldEl(a, f, onChange, inPopover) {
  const p = a.params || (a.params = {});
  const id = KF.uid("f");
  const set = (v) => { if (L.beforeEdit) L.beforeEdit(a); p[f.key] = v; onChange(); };
  let ctl, wide = false;
  switch (f.kind) {
    case "area": case "code": {
      ctl = h("textarea", { id, class: "textarea mc-area" + (f.kind === "code" ? " input-mono" : ""), rows: String(Math.min(5, Math.max(2, String(p[f.key] || "").split("\n").length))), spellcheck: f.kind === "code" ? "false" : null });
      ctl.value = p[f.key] == null ? "" : p[f.key];
      ctl.addEventListener("input", () => set(ctl.value));
      wide = true; break;
    }
    case "num": case "ms": case "pct": {
      const unit = f.kind === "ms" ? "ms" : f.kind === "pct" ? "%" : null;
      const inp = h("input.input.input-sm.mc-num", { id, type: "number", value: p[f.key] == null ? "" : String(p[f.key]), min: "0", step: f.kind === "ms" ? "50" : "1" });
      inp.addEventListener("input", () => set(inp.value === "" ? 0 : Number(inp.value)));
      ctl = h("div.input-wrap.mc-numwrap", null, inp, unit ? h("span.input-trail.mc-unit", null, unit) : null);
      break;
    }
    case "bool": ctl = KF.switch({ checked: !!p[f.key], size: "sm", ariaLabel: f.label, onChange: (v) => set(v) }); ctl.id = id; break;
    case "select": {
      const opts = f.opt.map((o) => [o, pretty(o)]);
      if (inPopover) ctl = nativeSelect(opts, p[f.key], set, f.label);
      else ctl = KF.select({ options: opts.map(([v, l]) => ({ value: v, label: l })), value: p[f.key], size: "sm", ariaLabel: f.label, onChange: set });
      ctl.id = id; break;
    }
    case "macro": {
      const opts = D.macros.map((m) => ({ value: m.name, label: m.name }));
      ctl = KF.select({ options: opts, value: p[f.key], size: "sm", ariaLabel: f.label, onChange: set });
      ctl.id = id; break;
    }
    case "keys": {
      const combo = [...(p.modifiers || []).map((m) => m[0].toUpperCase() + m.slice(1)), p.key].filter(Boolean).join("+");
      ctl = keyRecorder(combo, (v, parts) => { if (L.beforeEdit) L.beforeEdit(a); p.key = parts.key; p.modifiers = parts.modifiers; onChange(); }, f.label);
      ctl.id = id; break;
    }
    case "cond": {
      ctl = condEditor(p, () => onChange(), () => L.beforeEdit && L.beforeEdit(a)); wide = true;
      return h("div.mc-f.mc-f-wide", null, h("span.mc-f-label", { id: id + "-l" }, f.label), ctl);
    }
    default: {
      const mono = f.kind === "mono" || f.kind === "path" || f.kind === "var";
      const inp = h("input", { id, class: "input input-sm" + (mono ? " input-mono" : ""), value: p[f.key] == null ? "" : String(p[f.key]), spellcheck: "false", placeholder: f.kind === "var" ? "variableName" : f.kind === "path" ? "C:\\path\\to\\file" : null });
      inp.addEventListener("input", () => set(inp.value));
      if (f.kind === "var") ctl = h("div.input-wrap.mc-varwrap", null, h("span.mc-pct", { "aria-hidden": "true" }, "%"), inp);
      else if (f.kind === "path") ctl = h("div.input-wrap", null, inp, h("span.input-trail", null, iconBtn("folder", "Browse…", () => KF.toast({ title: "File picker", description: "The native dialog opens here in the app." }))));
      else ctl = inp;
      wide = f.kind === "mono" || f.kind === "path" || f.kind === "text" && /message|value|text/i.test(f.key);
    }
  }
  return h("div", { class: "mc-f" + (wide ? " mc-f-wide" : "") }, h("label.mc-f-label", { for: id }, f.label), ctl);
}
function condEditor(p, onChange, before) {
  before = before || (() => {});
  const c = p.condition || (p.condition = { type: "variable_equals", variable: "", value: "" });
  const box = h("div.mc-cond", { role: "group", "aria-label": "Condition" });
  const draw = () => {
    box.innerHTML = "";
    const sel = KF.select({ options: COND_TYPES.map(([v, l]) => ({ value: v, label: l })), value: c.type, size: "sm", ariaLabel: "Condition type", onChange: (v) => { before(); c.type = v; onChange(); draw(); } });
    box.appendChild(sel);
    if (COND_VAR.has(c.type)) {
      const v = h("input.input.input-sm.input-mono", { value: c.variable || "", placeholder: "variable", "aria-label": "Variable", spellcheck: "false" });
      v.addEventListener("input", () => { before(); c.variable = v.value; onChange(); });
      box.appendChild(h("div.input-wrap.mc-varwrap", null, h("span.mc-pct", { "aria-hidden": "true" }, "%"), v));
    }
    if (!COND_NOVAL.has(c.type)) {
      const v = h("input.input.input-sm", { value: c.value || "", placeholder: "value", "aria-label": "Value" });
      v.addEventListener("input", () => { before(); c.value = v.value; onChange(); });
      box.appendChild(v);
    }
  };
  draw();
  return box;
}
function configPanel(a, onChange, inPopover) {
  const fs = fieldsFor(a);
  const meta = KF.actionMeta(a.type);
  const wrap = h("div.mc-config");
  if (!fs.length) {
    wrap.appendChild(h("p.mc-config-empty", null, meta.description ? meta.description + ". " : "", "This action has no options."));
    return wrap;
  }
  const grid = h("div.mc-fields");
  const mouseHidden = (f) => a.type === "move_click_mouse" && ((f.key === "duration" && (a.params.speed || "instant") !== "custom") || ((f.key === "smoothPath" || f.key === "jitter") && (a.params.speed || "instant") === "instant"));
  const redraw = () => { onChange(); if (a.type === "move_click_mouse") wrap.replaceWith(configPanel(a, onChange, inPopover)); };
  fs.forEach((f) => { if (!mouseHidden(f)) grid.appendChild(fieldEl(a, f, a.type === "move_click_mouse" && ["speed", "smoothPath", "x", "y"].includes(f.key) ? redraw : onChange, inPopover)); });
  wrap.appendChild(grid);
  if (a.type === "move_click_mouse") wrap.appendChild(mousePathPreview(a));
  if (meta.description) wrap.appendChild(h("p.mc-config-desc", null, KF.iconEl("info", { size: 12 }), meta.description));
  return wrap;
}

/* ------------------------------------------------------------------ */
/* Mouse path preview: consecutive mouse moves around this action      */
/* ------------------------------------------------------------------ */
const MOUSE_DUR = { instant: 0, fast: 180, natural: 420 };
function findSiblings(a) {
  let found = null;
  const walk = (list) => {
    if (!Array.isArray(list) || found) return;
    if (list.includes(a)) { found = list; return; }
    list.forEach((x) => { if (x && typeof x === "object") Object.values(x).forEach((v) => { if (Array.isArray(v) && v.length && typeof v[0] === "object" && v[0] && "type" in v[0]) walk(v); }); });
  };
  D.macros.forEach((m) => walk(m.actions));
  return found || [a];
}
/** the run of mouse moves this action belongs to (press/release buttons between them don't break it) */
function mouseRun(a) {
  const list = findSiblings(a), i = list.indexOf(a);
  const ok = (x) => x && (x.type === "move_click_mouse" || x.type === "press_button");
  let s = i, e = i;
  while (s > 0 && ok(list[s - 1])) s--;
  while (e < list.length - 1 && ok(list[e + 1])) e++;
  return list.slice(s, e + 1).filter((x) => x.type === "move_click_mouse");
}
function catmull(pts) {
  if (pts.length < 3) return "M" + pts.map((p) => p.join(",")).join(" L");
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}
function mousePathPreview(a) {
  const run = mouseRun(a);
  const W = 1920, H = 1080, sx = 320 / W, sy = 180 / H;
  const pts = run.map((x) => [Math.round((+x.params.x || 0) * sx), Math.round((+x.params.y || 0) * sy)]);
  const speed = a.params.speed || "instant", smooth = speed !== "instant" && !!a.params.smoothPath;
  const box = h("div.mp", { role: "group", "aria-label": "Mouse path preview" });
  const head = h("div.mp-head", null,
    h("span.mp-title", null, KF.iconEl("mouse", { size: 12 }), run.length > 1 ? `Path · ${run.length} points` : "Path preview"),
    h("span.mp-mode", null, speed === "instant" ? "Jumps (instant)" : smooth ? "Smooth curve" : "Straight lines"));
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 320 180"); svg.setAttribute("class", "mp-svg"); svg.setAttribute("aria-hidden", "true");
  let inner = `<rect class="mp-screen" x="0.5" y="0.5" width="319" height="179" rx="6"/>`;
  for (let gx = 1; gx < 8; gx++) inner += `<line class="mp-grid" x1="${gx * 40}" y1="0" x2="${gx * 40}" y2="180"/>`;
  for (let gy = 1; gy < 4; gy++) inner += `<line class="mp-grid" x1="0" y1="${gy * 45}" x2="320" y2="${gy * 45}"/>`;
  if (pts.length > 1) {
    const d = smooth ? catmull(pts) : "M" + pts.map((p) => p.join(",")).join(" L");
    inner += `<path class="mp-line${speed === "instant" ? " is-jump" : ""}" d="${d}"/>`;
  }
  pts.forEach((p, i) => { const cur = run[i] === a; inner += `<g class="mp-pt${cur ? " is-cur" : ""}"><circle cx="${p[0]}" cy="${p[1]}" r="${cur ? 6 : 4.5}"/><text x="${p[0]}" y="${p[1] - 9}">${i + 1}</text></g>`; });
  inner += `<circle class="mp-cursor" r="3.5" cx="${(pts[0] || [0])[0]}" cy="${(pts[0] || [0, 0])[1]}" opacity="0"/>`;
  svg.innerHTML = inner;
  const total = run.reduce((t, x) => t + (x.params.speed === "custom" ? (+x.params.duration || 0) : (MOUSE_DUR[x.params.speed || "instant"] || 0)), 0);
  const playBtn = h("button.btn.btn-ghost.btn-sm.mp-play", { type: "button", disabled: pts.length < 2 || speed === "instant" ? "" : null },
    KF.iconEl("play", { size: 11 }), "Preview");
  playBtn.addEventListener("click", () => {
    const path = svg.querySelector(".mp-line"), cur = svg.querySelector(".mp-cursor");
    if (!path || KF.reducedMotion()) { KF.toast({ title: "Preview", description: `${run.length} points · about ${total} ms` }); return; }
    const L = path.getTotalLength(), dur = Math.max(300, total || 600), t0 = performance.now();
    cur.setAttribute("opacity", "1");
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), pt = path.getPointAtLength(L * e); cur.setAttribute("cx", pt.x); cur.setAttribute("cy", pt.y); if (k < 1) requestAnimationFrame(step); else setTimeout(() => cur.setAttribute("opacity", "0"), 400); };
    requestAnimationFrame(step);
  });
  const foot = h("div.mp-foot", null,
    h("span", null, run.length > 1 ? `${run.length} moves in a row` : "Add more mouse moves in a row to draw a path", total ? ` · ≈ ${total} ms` : ""),
    playBtn);
  box.append(head, svg, foot);
  return box;
}

/* ------------------------------------------------------------------ */
/* Action picker (search across all actions, grouped by category)     */
/* ------------------------------------------------------------------ */
const COMMON = ["type_text", "type_keystroke", "pause", "if_then_else", "repeat", "set_variable", "execute_shell_script", "system_notification"];
function openPicker(anchor, onPick, placement) {
  const listId = KF.uid("pk");
  const input = h("input.input.input-sm.mc-pk-input", { type: "text", placeholder: `Search ${KF.actions.length} actions…`, "aria-label": "Search actions", role: "combobox", "aria-expanded": "true", "aria-controls": listId, "aria-autocomplete": "list", autocomplete: "off", spellcheck: "false", autofocus: true });
  const list = h("div.mc-pk-list.scroll", { role: "listbox", id: listId, "aria-label": "Actions" });
  const count = h("span.mc-pk-total");
  const wrap = h("div.mc-picker", null,
    h("div.mc-pk-search.input-wrap", null, KF.iconEl("search"), input),
    list,
    h("div.mc-pk-foot", null, h("span", { html: KF.kbd("Up") + KF.kbd("Down") }), "navigate", h("span", { html: KF.kbd("Enter") }), "add", count));
  let items = [], hi = 0;
  const match = (a, q) => !q || a.name.toLowerCase().includes(q) || a.type.includes(q.replace(/\s+/g, "_")) || (a.description || "").toLowerCase().includes(q) || KF.cat(a.category).label.toLowerCase().includes(q);
  function add(a) {
    const i = items.length;
    const el = h("div.mc-pk-item", { role: "option", id: listId + "-" + i, "aria-selected": "false", dataset: { cat: a.category },
      onClick: () => pick(a), onPointermove: () => { if (hi !== i) highlight(i, false); } },
      h("span", { html: KF.catIcon(a.category, { size: "sm" }) }),
      h("span.mc-pk-text", null, h("span.mc-pk-name", null, a.name), h("span.mc-pk-desc", null, a.description || KF.cat(a.category).label)));
    items.push({ a, el });
    list.appendChild(el);
  }
  const sec = (label, n, cat) => list.appendChild(h("div.mc-pk-sec", { role: "presentation", dataset: cat ? { cat } : {} }, cat ? h("span.cat-dot") : KF.iconEl("star", { size: 11 }), h("span", null, label), h("span.mc-pk-n", null, String(n))));
  function draw() {
    const q = input.value.trim().toLowerCase();
    list.innerHTML = ""; items = [];
    if (!q) { sec("Common", COMMON.length); COMMON.forEach((t) => add(KF.actionMeta(t))); }
    let total = 0;
    KF.categories.forEach((c) => {
      const acts = KF.actionsByCategory(c.id).filter((a) => match(a, q));
      if (!acts.length) return;
      total += acts.length;
      sec(c.label, acts.length, c.id);
      acts.forEach(add);
    });
    count.textContent = q ? `${total} match${total === 1 ? "" : "es"}` : `${KF.actions.length} actions`;
    if (!items.length) list.appendChild(h("div.mc-pk-empty", null, KF.iconEl("search"), h("span", null, `No action matches “${input.value.trim()}”`)));
    highlight(0, true);
  }
  function highlight(i, scroll) {
    if (!items.length) { input.removeAttribute("aria-activedescendant"); return; }
    hi = KF.clamp(i, 0, items.length - 1);
    items.forEach((it, j) => it.el.setAttribute("aria-selected", String(j === hi)));
    input.setAttribute("aria-activedescendant", items[hi].el.id);
    if (scroll) {
      const el = items[hi].el;
      if (hi === 0) list.scrollTop = 0;
      else if (el.offsetTop < list.scrollTop + 24) list.scrollTop = el.offsetTop - 28;
      else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
    }
  }
  input.addEventListener("input", draw);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); highlight(hi + 1, true); }
    else if (e.key === "ArrowUp") { e.preventDefault(); highlight(hi - 1, true); }
    else if (e.key === "PageDown") { e.preventDefault(); highlight(hi + 8, true); }
    else if (e.key === "PageUp") { e.preventDefault(); highlight(hi - 8, true); }
    else if (e.key === "Enter") { e.preventDefault(); if (items[hi]) pick(items[hi].a); }
  });
  function pick(a) { pop.close(false); onPick(a.type); }
  draw();
  const pop = KF.popover(anchor, wrap, { class: "scr-macros mc-pop mc-pk-pop", width: 360, placement: placement || "bottom-start" });
  return pop;
}

/* ------------------------------------------------------------------ */
/* Run + debugger                                                      */
/* ------------------------------------------------------------------ */
function sampleVars(m) {
  const v = { ClipboardText: "hello from keyflow", FrontWindow: "Notepad — notes.txt", ShortDate: "19 Dec 2026" };
  (m.variables || []).forEach((x) => (v[x.name] = ""));
  return v;
}
const fill = (s, vars) => String(s == null ? "" : s).replace(/%([\w:]+)%/g, (_, k) => (k in vars ? vars[k] : "%" + k + "%"));
function simulate(a, d) {
  const p = a.params || {}, V2 = d.vars, set = (k, v) => { if (!k) return; V2[k] = v; d.changed.add(k); };
  switch (a.type) {
    case "copy": set("ClipboardText", "selected text"); break;
    case "filter_clipboard": set("ClipboardText", p.filter === "uppercase" ? V2.ClipboardText.toUpperCase() : p.filter === "lowercase" ? V2.ClipboardText.toLowerCase() : V2.ClipboardText.trim()); break;
    case "set_clipboard_text": set("ClipboardText", fill(p.text, V2)); break;
    case "set_variable": set(p.variable, fill(p.value, V2)); break;
    case "set_variable_calc": set(p.variable, "42"); break;
    case "append_variable": set(p.variable, (V2[p.variable] || "") + fill(p.text, V2)); break;
    case "search_replace": set(p.variable, String(V2[p.variable] || "").split(p.search).join(p.replace)); break;
    case "execute_shell_script": set(p.variable, (m0().variables.find((x) => x.name === p.variable) || {}).value || "exit 0"); break;
    case "execute_javascript": set(p.variable, "{\n  \"ok\": true\n}"); break;
    case "http_request": set(p.variable, "{\"ok\":true,\"total\":7}"); break;
    case "read_file": set(p.variable, "file contents…"); break;
    case "prompt_for_input": set(p.variable, "user input"); break;
    case "prompt_for_screen_rectangle": set(p.variable, "120,80,640,360"); break;
    case "split_path": set(p.dirVariable, "C:\\Users\\alex\\Downloads"); set(p.nameVariable, "report"); set(p.extVariable, "pdf"); break;
    case "get_file_attribute": set(p.variable, "2026-12-19"); break;
    case "for_each": set(p.variable, p.source === "files_in_folder" ? fill(p.value, V2) + "\\report.pdf" : "first item"); break;
    case "repeat": set(p.variable, "1"); break;
  }
}
const m0 = () => curMacro();
function evalCond(c, vars) {
  if (!c) return true;
  const v = String(vars[c.variable] || "");
  switch (c.type) {
    case "variable_equals": return v === c.value;
    case "variable_contains": return v.includes(c.value);
    case "variable_is_empty": return !v;
    case "variable_not_empty": return !!v;
    case "clipboard_contains": return String(vars.ClipboardText).includes(c.value);
    case "window_title_contains": return true;
    default: return true;
  }
}
function* execGen(list, d) {
  for (const a of list) {
    if (a.disabled) { KF.walkActions([a], (x) => (L.status[x.id] = "skipped")); continue; }
    yield a;
    if (a.type === "if_then_else" || a.type === "try_catch") {
      const ok = a.type === "try_catch" ? true : evalCond(a.params.condition, d.vars);
      const run = ok ? a.thenActions : a.elseActions, skip = ok ? a.elseActions : a.thenActions;
      KF.walkActions(skip || [], (x) => (L.status[x.id] = "skipped"));
      d.branch[a.id] = ok ? (a.type === "try_catch" ? "Try" : "Then") : "Else";
      yield* execGen(run || [], d);
    } else if (a.children) {
      yield* execGen(a.children, d);
    }
  }
}
function startDebug() {
  const m = curMacro();
  if (S.running) S.running.cancel(true);
  stopDebug(true);
  L.status = {};
  const d = { macroId: m.id, vars: sampleVars(m), changed: new Set(), cur: null, step: 0, total: KF.countActions(m), state: "paused", timer: null, branch: {} };
  d.gen = execGen(m.actions, d);
  L.dbg = d;
  if (V && V.onDebugStart) V.onDebugStart(); // debugging brings up the panel on Variables (live values)
  dbgAdvance();
  KF.emit("debug:state", d);
}
function dbgAdvance() {
  const d = L.dbg;
  if (!d) return false;
  d.changed = new Set();
  if (d.cur) { simulate(d.cur, d); L.status[d.cur.id] = "done"; }
  const n = d.gen.next();
  if (n.done) { d.cur = null; d.state = "finished"; clearTimeout(d.timer); paintRun(); KF.toast({ type: "success", title: "Debug run finished", description: `${d.step} steps · no errors` }); announce("Debug run finished"); return false; }
  d.cur = n.value; d.step++;
  L.status[d.cur.id] = "paused";
  paintRun();
  revealAction(d.cur.id);
  announce(`Paused at step ${d.step}: ${actionName(d.cur)}`);
  return true;
}
function dbgStep() { const d = L.dbg; if (!d || d.state === "finished") return; if (d.state === "running") return; dbgAdvance(); }
function dbgContinue() {
  const d = L.dbg;
  if (!d || d.state === "finished") return;
  if (d.state === "running") { d.state = "paused"; clearTimeout(d.timer); paintRun(); return; } // acts as Pause
  d.state = "running";
  paintRun();
  const tick = () => {
    if (!L.dbg || L.dbg !== d || d.state !== "running") return;
    if (!dbgAdvance()) return;
    if (L.bps.has(d.cur.id)) { d.state = "paused"; paintRun(); KF.toast({ title: "Breakpoint hit", description: `Step ${d.step} · ${actionName(d.cur)}`, icon: "breakpoint", duration: 2200 }); return; }
    L.status[d.cur.id] = "running"; paintRun();
    d.timer = setTimeout(tick, 280);
  };
  d.timer = setTimeout(tick, 200);
}
function stopDebug(silent) {
  const d = L.dbg;
  if (!d) return;
  clearTimeout(d.timer);
  L.dbg = null;
  if (V && V.onDebugStop) V.onDebugStop();
  else if (L.panelPrev) { PANEL.open = L.panelPrev.open; PANEL.tab = L.panelPrev.tab; L.panelPrev = null; }
  if (!silent) { L.status = {}; KF.toast({ title: "Debugging stopped", duration: 2000 }); }
  paintRun();
}
function startRun() {
  const m = curMacro();
  if (S.running && S.running.macro.id === m.id) { S.running.cancel(); return; }
  stopDebug(true);
  L.status = {};
  KF.runMacro(m.id, { stepMs: 360 });
}

/* Paint run/debug state onto the mounted DOM without re-rendering. */
function paintRun() {
  if (!V) return;
  KF.$$(".al-item", V.root).forEach((el) => {
    const st = L.status[el.dataset.id];
    if (st) el.dataset.status = st; else el.removeAttribute("data-status");
  });
  KF.$$(".gv-node[data-id]", V.root).forEach((el) => {
    const st = L.status[el.dataset.id];
    if (st) el.dataset.status = st; else el.removeAttribute("data-status");
  });
  KF.$$(".al-lane-taken", V.root).forEach((el) => {
    const b = L.dbg && L.dbg.branch[el.dataset.owner];
    el.textContent = b ? (b === el.dataset.label ? "taken" : "skipped") : "";
    el.classList.toggle("is-taken", b === el.dataset.label);
  });
  if (V.paintEdges) V.paintEdges();
  if (V.paintHead) V.paintHead();
  if (V.paintDebug) V.paintDebug();
  if (V.paintSide) V.paintSide();
  else if (V.paintStatus) V.paintStatus();
}
function revealAction(id) {
  if (!V) return;
  const el = V.root.querySelector(`.al-item[data-id="${id}"] > .al-card`);
  if (el) el.scrollIntoView({ block: "nearest", behavior: KF.reducedMotion() ? "auto" : "smooth" });
  if (V.revealNode) V.revealNode(id);
}

/* ------------------------------------------------------------------ */
/* Trigger forms (Triggers tab)                                        */
/* ------------------------------------------------------------------ */
const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const triggerDefaults = (type) => (type === "timer" ? { at: "09:00", days: "Mon–Fri" } : {});
function triggerFields(m, t, redraw) {
  const c = t.config || (t.config = {});
  const box = h("div.tr-fields");
  const field = (label, ctl, hint, wide) => h("div", { class: "mc-f" + (wide ? " mc-f-wide" : "") }, h("span.mc-f-label", null, label), ctl, hint ? h("span.field-hint", null, hint) : null);
  const input = (key, ph, mono) => { const i = h("input", { class: "input input-sm" + (mono ? " input-mono" : ""), value: c[key] || "", placeholder: ph, "aria-label": ph, spellcheck: "false" }); i.addEventListener("input", () => { c[key] = i.value; c.label = null; }); return i; };
  const sel = (opts, value, onChange, label) => KF.select({ options: opts.map(([v, l]) => ({ value: v, label: l })), value, size: "sm", ariaLabel: label, onChange });
  const note = (txt) => box.appendChild(h("p.tr-note", null, KF.iconEl("info", { size: 12 }), h("span", null, txt)));
  switch (t.type) {
    case "hotkey":
      box.appendChild(field("Shortcut", keyRecorder(c.keys, (v) => { c.keys = v; }, "Shortcut"), "Click, then press the key combination. Esc cancels."));
      break;
    case "typed_string":
      box.appendChild(field("Trigger string", input("text", "e.g. ;sig", true)));
      box.appendChild(field("After typing", KF.switch({ checked: c.deleteTyped !== false, size: "sm", label: "Delete the typed string", onChange: (v) => (c.deleteTyped = v) })));
      break;
    case "timer": {
      const mode = c.interval ? "interval" : "schedule";
      box.appendChild(field("Runs", KF.segmented({ size: "sm", ariaLabel: "Timer mode", value: mode, options: [{ value: "schedule", label: "On a schedule" }, { value: "interval", label: "Every …" }],
        onChange: (v) => { if (v === "interval") { c.interval = c.interval || "5 min"; delete c.at; } else { c.at = c.at || "09:00"; delete c.interval; } c.label = null; redraw(); } }), null, true));
      if (mode === "schedule") {
        const time = h("input.input.input-sm.mc-time", { type: "time", value: c.at || "09:00", "aria-label": "Time" });
        time.addEventListener("input", () => { c.at = time.value; c.label = null; });
        const on = new Set(c.days === "daily" || !c.days ? DAYS : c.days === "Mon–Fri" ? DAYS.slice(0, 5) : DAYS.filter((d) => String(c.days).includes(d)));
        const days = h("div.mc-days", { role: "group", "aria-label": "Days" }, DAYS.map((d) => {
          const b = h("button.chip.mc-day", { type: "button", "aria-pressed": String(on.has(d)) }, d);
          b.addEventListener("click", () => { on.has(d) ? on.delete(d) : on.add(d); b.setAttribute("aria-pressed", String(on.has(d))); const arr = DAYS.filter((x) => on.has(x)); c.days = arr.length === 7 ? "daily" : arr.join(", "); c.label = null; });
          return b;
        }));
        box.appendChild(field("Time", time));
        box.appendChild(field("Days", days, null, true));
      } else box.appendChild(field("Every", input("interval", "5 min")));
      break;
    }
    case "app_focus":
      box.appendChild(field("Application", input("app", "e.g. Code.exe")));
      box.appendChild(field("When it", sel([["activates", "Activates"], ["deactivates", "Deactivates"], ["launches", "Launches"], ["quits", "Quits"]], c.event || "activates", (v) => (c.event = v), "Event")));
      break;
    case "file_watch":
      box.appendChild(field("Folder", input("path", "C:\\path\\to\\folder", true), null, true));
      box.appendChild(field("Watch for", sel([["any", "Any change"], ["added", "File created"], ["modified", "File modified"], ["deleted", "File deleted"]], c.events || "any", (v) => (c.events = v), "Watch for")));
      break;
    case "window_watch": box.appendChild(field("Window title contains", input("title", "e.g. Save As"), null, true)); break;
    case "clipboard_changed": note("Fires whenever the clipboard content changes."); break;
    case "script":
      box.appendChild(field("Command", h("pre.code.mc-tp-code", null, `keyflow-cli run "${m.name}"`), "Any script or terminal can start this macro.", true));
      break;
    case "execute_macro": note("Runs when another macro calls it with Execute Macro."); break;
    case "telegram_message":
      box.appendChild(field("Message contains", input("match", "Leave empty for any message")));
      box.appendChild(field("Chat ID", input("chat", "Leave empty for any chat", true)));
      break;
  }
  return box;
}

/* ------------------------------------------------------------------ */
/* Macro-level operations (shared by the library and the editor)       */
/* ------------------------------------------------------------------ */
function rerender() { if (V && V.rerender) V.rerender(); }
function reId(x) { x.id = KF.uid("a"); SLOT_KEYS.forEach((s) => x[s] && x[s].forEach(reId)); }
function newMacro(groupId) {
  const gid = groupId || (S.selectedGroupId !== "all" && KF.group(S.selectedGroupId) ? S.selectedGroupId : (D.groups[0] || {}).id);
  const m = { id: KF.uid("m"), name: "Untitled macro", groupId: gid, enabled: true, description: "", triggers: [{ id: KF.uid("t"), type: "hotkey", enabled: true, config: {} }], actions: [], variables: [], appScope: { mode: "all", apps: [] }, runCount: 0, successRate: 1, avgMs: 0, lastRun: null, updatedAt: Date.now(), createdAt: Date.now() };
  D.macros.push(m);
  L.focusName = true;
  KF.go(`/macros/${m.id}`);
}
function duplicateMacro(m, open) {
  const c = JSON.parse(JSON.stringify(m));
  c.id = KF.uid("m"); c.name = m.name + " copy"; c.runCount = 0; c.lastRun = null; c.favorite = false; c.createdAt = c.updatedAt = Date.now();
  c.actions.forEach(reId);
  D.macros.splice(D.macros.indexOf(m) + 1, 0, c);
  KF.toast({ type: "success", title: "Macro duplicated", description: c.name, action: open ? null : { label: "Open", onClick: () => KF.go(`/macros/${c.id}`) } });
  if (open) KF.go(`/macros/${c.id}`); else { L.flash = c.id; rerender(); }
  return c;
}
function deleteMacro(m) {
  const i = D.macros.indexOf(m);
  if (i < 0) return;
  D.macros.splice(i, 1);
  const inEditor = V && V.m === m;
  if (inEditor) KF.go("/macros"); else rerender();
  KF.toast({ title: `Deleted “${m.name}”`, description: `${KF.countActions(m)} actions`, duration: 6000,
    action: { label: "Undo", onClick: () => { D.macros.splice(Math.min(i, D.macros.length), 0, m); if (V && V.lib) { L.flash = m.id; rerender(); } } } });
}
function moveMacro(m, g) {
  m.groupId = g.id;
  rerender();
  KF.toast({ title: `Moved to ${g.name}`, description: m.name, duration: 2200 });
}
function exportMacro(m) {
  KF.download(m.name.replace(/[^\w]+/g, "-").toLowerCase() + ".keyflow", JSON.stringify({ format: "keyflow", schemaVersion: 3, macros: [m] }, null, 2), "application/json");
}
function macroMenuItems(m, opts) {
  opts = opts || {};
  return [
    opts.inEditor ? null : { label: "Open editor", icon: "pencil", kbd: "Enter", onSelect: () => KF.go(`/macros/${m.id}`) },
    opts.inEditor ? null : { label: "Run", icon: "play", onSelect: () => runFromLibrary(m) },
    { label: m.favorite ? "Unpin" : "Pin to top", icon: "pin", onSelect: () => { setFavorite(m, !m.favorite); rerender(); if (V && V.paintHead) V.paintHead(); } },
    { label: "Duplicate", icon: "copy", kbd: opts.inEditor ? null : "Ctrl+D", onSelect: () => duplicateMacro(m, !!opts.inEditor) },
    { label: "Export .keyflow", icon: "download", onSelect: () => exportMacro(m) },
    { heading: "Move to group" },
    ...D.groups.filter((g) => g.id !== m.groupId).map((g) => ({ label: g.name, icon: g.icon, onSelect: () => moveMacro(m, g) })),
    { sep: true },
    { label: "Delete macro", icon: "trash", danger: true, kbd: opts.inEditor ? null : "Del", onSelect: () => deleteMacro(m) },
  ].filter(Boolean);
}
/** One source of truth for pins: macro.favorite. The dashboard keeps its own ordered pin list in
    localStorage['kf-dashboard'].pins (seeded from the favourites); keep that list in step when it exists. */
function setFavorite(m, v) {
  m.favorite = !!v;
  try {
    const raw = localStorage.getItem("kf-dashboard");
    if (!raw) return;
    const st = JSON.parse(raw);
    if (!st || !Array.isArray(st.pins)) return;
    if (v && !st.pins.includes(m.id) && st.pins.length < 8) st.pins.push(m.id);
    if (!v) st.pins = st.pins.filter((id) => id !== m.id);
    localStorage.setItem("kf-dashboard", JSON.stringify(st));
  } catch (e) { /* storage unavailable: the flag alone still works */ }
}
function runFromLibrary(m) {
  if (S.running && S.running.macro.id === m.id) { S.running.cancel(); return; }
  KF.runMacro(m.id, { stepMs: 260 });
}

/* ------------------------------------------------------------------ */
/* Persistence helpers (UI state only: collapsed sections, panel)      */
/* ------------------------------------------------------------------ */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const COLLAPSED = new Set(store.get("kf-lib-collapsed", []));
const saveCollapsed = () => store.set("kf-lib-collapsed", [...COLLAPSED]);

/* ------------------------------------------------------------------ */
/* #/macros — the library: search, filter, Pinned, one section/group   */
/* ------------------------------------------------------------------ */
KF.route("/macros", (view) => {
  // Another screen picked a macro and sent us here: open its editor instead.
  if (Date.now() - _extAt < 1500 && KF.macro(_sel)) { _extAt = 0; KF.go(`/macros/${_sel}`, { replace: true }); return; }
  stopDebug(true);
  const root = KF.screen("macros", view);
  root.classList.add("lib-root");
  const live = h("div.sr-only", { "aria-live": "polite" });
  V = { root, live, lib: true };

  const headEl = KF.pageHead({ title: "Macros", sub: " ", icon: "zap", actions: [
    KF.btn("Record", { icon: "record", size: "sm", variant: "ghost", tip: "Record a macro", kbd: "F9", onClick: () => KF.go("/recorder") }),
    KF.btn("Templates", { icon: "template", size: "sm", variant: "ghost", onClick: () => KF.go("/templates") }),
    KF.btn("", { icon: "import", size: "sm", variant: "ghost", tip: "Import .keyflow", onClick: () => KF.go("/import") }),
    KF.tactile("New macro", { variant: "accent", size: "sm", icon: "plus", tip: "New macro", kbd: "Ctrl+N", onClick: () => newMacro() }),
  ] });
  const subEl = headEl.querySelector(".page-sub");
  const search = h("input.input.input-sm", { type: "search", placeholder: "Search macros and triggers…", "aria-label": "Search macros", value: L.q, spellcheck: "false" });
  const filt = KF.segmented({ size: "sm", ariaLabel: "Status filter", value: L.filter, options: [{ value: "all", label: "All" }, { value: "on", label: "Enabled" }, { value: "off", label: "Off" }], onChange: (v) => { L.filter = v; renderList(); } });
  const toggleAll = KF.btn("Collapse all", { icon: "chevrons-up-down", size: "sm", variant: "ghost", class: "lib-toggleall", onClick: () => toggleAllSections() });
  const addGroup = KF.btn("New group", { icon: "folder-plus", size: "sm", variant: "ghost", onClick: () => newGroup() });
  const bar = h("div.lib-bar", null,
    h("div.input-wrap.lib-search", null, KF.iconEl("search"), search, h("span.input-trail", { html: KF.kbd("/") })),
    filt, h("span.grow"), toggleAll, addGroup);
  const scroll = h("div.lib-scroll.scroll");
  const col = h("div.lib-col");
  scroll.appendChild(col);
  root.append(headEl, bar, scroll, live);
  V.rerender = () => renderList();

  search.addEventListener("input", () => { L.q = search.value; renderList(); });
  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); const f = focusables()[0]; f && focusItem(f); }
    if (e.key === "Escape" && search.value) { e.stopPropagation(); search.value = ""; L.q = ""; renderList(); }
  });

  let renaming = null;
  const q = () => L.q.trim().toLowerCase();
  const matches = (m) => (L.filter === "all" || (L.filter === "on" ? m.enabled : !m.enabled))
    && (!q() || m.name.toLowerCase().includes(q()) || (m.description || "").toLowerCase().includes(q()) || m.triggers.some((t) => { const d = KF.describeTrigger(t); return (d.detail + " " + d.label + " " + (d.keys || "")).toLowerCase().includes(q()); }));
  // While searching every section with a hit is open; otherwise the saved state applies.
  const isOpen = (key) => (q() ? true : !COLLAPSED.has(key));

  function paintSub() {
    const armed = D.macros.filter((x) => x.enabled && (KF.group(x.groupId) || {}).enabled !== false).length;
    subEl.textContent = `${D.macros.length} macros in ${D.groups.length} groups · ${armed} armed`;
  }
  function sectionKeys() { return KF.$$(".lib-sec", col).map((s) => s.dataset.key); }
  function paintToggleAll() {
    const keys = sectionKeys();
    const anyOpen = keys.some((k) => !COLLAPSED.has(k));
    toggleAll.querySelector(".btn-label").lastChild.textContent = anyOpen ? "Collapse all" : "Expand all";
    toggleAll.disabled = !!q() || !keys.length;
    toggleAll.setAttribute("data-tip", q() ? "Sections stay open while you search" : anyOpen ? "Collapse every section" : "Expand every section");
  }
  function toggleAllSections() {
    const keys = sectionKeys();
    const anyOpen = keys.some((k) => !COLLAPSED.has(k));
    keys.forEach((k) => (anyOpen ? COLLAPSED.add(k) : COLLAPSED.delete(k)));
    saveCollapsed();
    KF.$$(".lib-sec", col).forEach((s) => setSecOpen(s, !anyOpen));
    paintToggleAll();
    announce(anyOpen ? "All sections collapsed" : "All sections expanded");
  }
  function setSecOpen(sec, open) {
    sec.dataset.open = String(open);
    const t = sec.querySelector(".lib-stoggle");
    if (t) t.setAttribute("aria-expanded", String(open));
    const body = sec.querySelector(".lib-sbody");
    if (open) body.removeAttribute("inert"); else body.setAttribute("inert", "");
    // keyboard and reduced motion: no height animation (Emil: never animate keyboard actions)
    sec.classList.toggle("is-instant", KF.lastInput() === "keyboard" || KF.reducedMotion());
  }
  function toggleSection(key, force) {
    const sec = col.querySelector(`.lib-sec[data-key="${CSS.escape(key)}"]`);
    if (!sec || q()) return;
    const open = force != null ? force : COLLAPSED.has(key);
    open ? COLLAPSED.delete(key) : COLLAPSED.add(key);
    saveCollapsed();
    setSecOpen(sec, open);
    paintToggleAll();
    const active = document.activeElement;
    if (!open && active && sec.querySelector(".lib-sbody").contains(active)) focusItem(sec.querySelector(".lib-stoggle"));
  }

  /* ---------- groups ---------- */
  function groupMenu(anchor, g) {
    KF.menu(anchor, [
      { label: "Rename", icon: "pencil", kbd: "F2", onSelect: () => startRename(g.id) },
      { label: "New macro here", icon: "plus", onSelect: () => newMacro(g.id) },
      { label: g.enabled ? "Turn group off" : "Turn group on", icon: g.enabled ? "pause" : "play", onSelect: () => setGroupEnabled(g, !g.enabled) },
      { sep: true },
      { label: "Delete group", icon: "trash", danger: true, onSelect: () => deleteGroup(g) },
    ], { width: 210, placement: "bottom-end" });
  }
  function startRename(id) { renaming = id; COLLAPSED.delete(id); renderList(); }
  function setGroupEnabled(g, v) {
    g.enabled = v;
    renderList(null, g.id);
    KF.toast({ title: `${g.name} ${v ? "on" : "off"}`, description: `${KF.macrosIn(g.id).length} macros ${v ? "armed" : "paused"}`, duration: 2000 });
  }
  function deleteGroup(g) {
    const ms = KF.macrosIn(g.id);
    const gi = D.groups.indexOf(g), removed = ms.map((m) => [D.macros.indexOf(m), m]);
    D.groups.splice(gi, 1);
    removed.slice().reverse().forEach(([i]) => D.macros.splice(i, 1));
    renderList();
    KF.toast({ title: `Deleted “${g.name}”`, description: ms.length ? `with ${ms.length} macro${ms.length === 1 ? "" : "s"}` : "Empty group", duration: 6000,
      action: { label: "Undo", onClick: () => { D.groups.splice(Math.min(gi, D.groups.length), 0, g); removed.forEach(([i, m]) => D.macros.splice(Math.min(i, D.macros.length), 0, m)); if (V && V.lib) renderList(null, g.id); } } });
  }
  function newGroup() {
    const g = { id: KF.uid("g"), name: "New group", color: "var(--cat-prompt)", icon: "layers", enabled: true, expanded: true };
    D.groups.push(g);
    startRename(g.id);
  }

  /* ---------- rows ---------- */
  function row(m) {
    const running = S.running && S.running.macro.id === m.id;
    const g = KF.group(m.groupId);
    const off = !m.enabled || (g && !g.enabled);
    const r = h("div", { class: "lib-row" + (off ? " is-off" : "") + (running ? " is-running" : "") + (L.flash === m.id ? " is-flash" : ""), role: "listitem", tabindex: "-1", dataset: { id: m.id },
      "aria-label": `${m.name}. ${KF.countActions(m)} actions. ${m.enabled ? "Enabled" : "Off"}. Enter opens the editor.` });
    const pin = h("button", { type: "button", class: "lib-pin", tabindex: "-1", "aria-pressed": String(!!m.favorite), "aria-label": m.favorite ? "Unpin" : "Pin", "data-tip": m.favorite ? "Unpin" : "Pin to the top", html: KF.icon("star", { size: 13 }) });
    pin.addEventListener("click", (e) => { e.stopPropagation(); setFavorite(m, !m.favorite); renderList(m.id); });
    const sw = KF.switch({ checked: m.enabled, size: "sm", ariaLabel: `${m.name} enabled`, onChange: (v) => { m.enabled = v; r.classList.toggle("is-off", !v || (g && !g.enabled)); paintSub(); if (L.filter !== "all") renderList(m.id); } });
    sw.tabIndex = -1;
    const edit = KF.btn("Edit", { size: "sm", variant: "ghost", class: "lib-edit", tip: "Open in the editor", kbd: "Enter", onClick: (e) => { e.stopPropagation(); KF.go(`/macros/${m.id}`); } });
    edit.tabIndex = -1;
    const run = KF.btn("", { icon: running ? "stop" : "play", size: "sm", variant: "ghost", tip: running ? "Stop" : "Run now", kbd: "Ctrl+Enter", class: "lib-run", onClick: (e) => { e.stopPropagation(); runFromLibrary(m); } });
    run.tabIndex = -1;
    const more = KF.btn("", { icon: "more", size: "sm", variant: "ghost", tip: "More", class: "lib-more", onClick: (e) => { e.stopPropagation(); KF.menu(more, macroMenuItems(m), { width: 220, placement: "bottom-end" }); } });
    more.tabIndex = -1;
    const n = KF.countActions(m);
    r.append(
      pin,
      h("span.lib-name", null, h("span.lib-mname.t-trunc", null, m.name), m.description ? h("span.lib-desc.t-trunc", null, m.description) : null),
      h("span.lib-trig", null, triggerSummary(m)),
      h("span.lib-num.t-num", null, `${n} action${n === 1 ? "" : "s"}`),
      h("span.lib-last.t-num", null, running ? h("span.lib-live", null, h("span.dot.dot-accent.dot-pulse"), "Running") : m.lastRun ? KF.fmt.ago(m.lastRun) : h("span.t-faint", null, "Never")),
      sw, edit, run, more);
    r.addEventListener("click", (e) => { if (e.target.closest("button")) return; KF.go(`/macros/${m.id}`); });
    r.addEventListener("contextmenu", (e) => { e.preventDefault(); KF.menu(r, macroMenuItems(m), { width: 220 }); });
    r.addEventListener("keydown", (e) => {
      if (e.target !== r) return;
      if (e.key === "Enter" && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); KF.go(`/macros/${m.id}`); }
      else if (e.key === " ") { e.preventDefault(); sw.click(); }
      else if (e.key === "Delete") { e.preventDefault(); deleteMacro(m); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === "d" || e.key === "D")) { e.preventDefault(); duplicateMacro(m); }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); e.stopPropagation(); runFromLibrary(m); }
      else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") { e.preventDefault(); KF.menu(r, macroMenuItems(m), { width: 220 }); }
    });
    return r;
  }

  /* ---------- sections ---------- */
  function section(key, label, ms, g) {
    const open = isOpen(key);
    const bodyId = "lib-body-" + key;
    const sec = h("section", { class: "lib-sec" + (g && !g.enabled ? " is-off" : ""), "data-key": key, "data-open": String(open), "aria-label": label });
    const count = h("span.lib-scount.t-num", null, String(ms.length));
    const mark = g ? h("span.lib-gdot", { style: { "--c": g.color }, "aria-hidden": "true" })
      : h("span.lib-pinmark", { "aria-hidden": "true", html: KF.icon(key === "pinned" ? "star" : "layers", { size: 12 }) });
    const chev = h("span.lib-chev", { "aria-hidden": "true", html: KF.icon("chevron-right", { size: 14 }) });
    const headRow = h("div.lib-shead");
    if (g && renaming === g.id) {
      const inp = h("input.input.input-sm.lib-rename", { value: g.name, "aria-label": "Group name", spellcheck: "false" });
      let done = false;
      const commit = (ok) => { if (done) return; done = true; if (ok && inp.value.trim()) g.name = inp.value.trim(); renaming = null; renderList(null, g.id); };
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") commit(true); if (e.key === "Escape") commit(false); });
      inp.addEventListener("blur", () => commit(true));
      requestAnimationFrame(() => { inp.focus(); inp.select(); });
      headRow.append(h("span.lib-stoggle.is-static", null, chev, mark, inp, count));
    } else {
      const t = h("button.lib-stoggle", { type: "button", tabindex: "-1", "aria-expanded": String(open), "aria-controls": bodyId, dataset: { key } },
        chev, mark, h("span.lib-sname.t-trunc", null, label), count, g && !g.enabled ? h("span.badge.lib-offbadge", null, "Paused") : null);
      t.addEventListener("click", () => toggleSection(key));
      if (g) {
        t.addEventListener("dblclick", (e) => { if (e.target.closest(".lib-sname")) startRename(g.id); });
        t.addEventListener("contextmenu", (e) => { e.preventDefault(); groupMenu(t, g); });
      }
      headRow.appendChild(t);
    }
    if (g) {
      const sw = KF.switch({ checked: g.enabled, size: "sm", ariaLabel: `${g.name} group enabled`, onChange: (v) => setGroupEnabled(g, v) });
      sw.setAttribute("data-tip", g.enabled ? "Group on: its triggers are armed" : "Group off: its triggers are paused");
      const more = KF.btn("", { icon: "more", size: "sm", variant: "ghost", tip: "Group options", class: "lib-gmore", onClick: () => groupMenu(more, g) });
      headRow.append(h("span.grow"), sw, more);
    }
    sec.appendChild(headRow);
    const list = h("div.card.lib-list", { role: "list", "aria-label": label });
    ms.forEach((m) => list.appendChild(row(m)));
    if (!ms.length) {
      const nb = KF.btn("New macro here", { size: "sm", variant: "ghost", icon: "plus", onClick: () => newMacro(g && g.id) });
      const pinnedHere = g && KF.macrosIn(g.id).length;
      list.appendChild(h("div.lib-gempty", null, h("span", null, pinnedHere ? "Its macros are all pinned above." : "No macros in this group yet."), nb));
    }
    const body = h("div.lib-sbody", { id: bodyId, role: "region", "aria-label": label }, h("div.lib-sinner", null, list));
    if (!open) body.setAttribute("inert", "");
    sec.appendChild(body);
    return sec;
  }

  function renderList(focusId, focusKey) {
    const active = document.activeElement;
    const keepRow = focusId || (active && active.closest && active.closest(".lib-row") ? active.closest(".lib-row").dataset.id : null);
    const keepKey = focusKey || (!keepRow && active && active.classList && active.classList.contains("lib-stoggle") ? active.dataset.key : null);
    col.innerHTML = "";
    paintSub();
    const ms = D.macros.filter(matches);
    const hasQuery = !!q() || L.filter !== "all";
    if (!ms.length && hasQuery) {
      col.appendChild(h("div.lib-empty", null, KF.empty({ icon: "search", title: "No macros match", description: q() ? `Nothing matches “${L.q.trim()}”.` : "No macros have this status.",
        actions: [KF.btn("Clear filters", { size: "sm", onClick: () => { L.q = ""; search.value = ""; L.filter = "all"; filt.setValue("all"); renderList(); } })] })));
      paintToggleAll();
      return;
    }
    col.appendChild(h("div.lib-cols", { "aria-hidden": "true" }, h("span"), h("span", null, "Name"), h("span", null, "Trigger"), h("span", null, "Actions"), h("span", null, "Last run"), h("span.lib-cols-on", null, "On"), h("span"), h("span"), h("span")));
    const pinned = ms.filter((m) => m.favorite);
    if (pinned.length) col.appendChild(section("pinned", "Pinned", pinned, null));
    D.groups.forEach((g) => {
      const xs = ms.filter((m) => m.groupId === g.id && !m.favorite);
      if (xs.length || !hasQuery) col.appendChild(section(g.id, g.name, xs, g));
    });
    const orphans = ms.filter((m) => !KF.group(m.groupId) && !m.favorite);
    if (orphans.length) col.appendChild(section("none", "Ungrouped", orphans, null));
    paintToggleAll();
    // roving tabindex: one stop for the whole list
    const items = focusables();
    const f = (keepRow && col.querySelector(`.lib-row[data-id="${CSS.escape(keepRow)}"]`)) || (keepKey && col.querySelector(`.lib-stoggle[data-key="${CSS.escape(keepKey)}"]`));
    const target = (f && !f.closest("[inert]") ? f : null) || items[0];
    if (target) { target.tabIndex = 0; if (f && (focusId || focusKey || col.contains(active) || active === document.body)) target.focus({ preventScroll: !L.flash }); }
    if (L.flash) { const fl = col.querySelector(`.lib-row[data-id="${CSS.escape(L.flash)}"]`); if (fl) fl.scrollIntoView({ block: "nearest" }); L.flash = null; }
  }

  /* ---------- keyboard: one roving list over section headers and rows ---------- */
  function focusables() { return KF.$$(".lib-stoggle:not(.is-static), .lib-row", col).filter((x) => !x.closest("[inert]")); }
  function focusItem(el) { if (!el) return; KF.$$("[tabindex='0']", col).forEach((x) => { if (x.matches(".lib-stoggle, .lib-row")) x.tabIndex = -1; }); el.tabIndex = 0; el.focus(); el.scrollIntoView({ block: "nearest" }); }
  col.addEventListener("keydown", (e) => {
    const t = e.target;
    if (!t.matches || !t.matches(".lib-stoggle, .lib-row") || e.altKey || e.ctrlKey || e.metaKey) return;
    const all = focusables(), i = all.indexOf(t);
    const isHead = t.classList.contains("lib-stoggle");
    const sec = t.closest(".lib-sec");
    if (e.key === "ArrowDown") { e.preventDefault(); focusItem(all[Math.min(i + 1, all.length - 1)]); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (i === 0) search.focus(); else focusItem(all[i - 1]); }
    else if (e.key === "Home") { e.preventDefault(); focusItem(all[0]); }
    else if (e.key === "End") { e.preventDefault(); focusItem(all[all.length - 1]); }
    else if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (isHead) { if (sec.dataset.open === "true") toggleSection(sec.dataset.key, false); }
      else focusItem(sec.querySelector(".lib-stoggle"));
    } else if (e.key === "ArrowRight" && isHead) {
      e.preventDefault();
      if (sec.dataset.open !== "true") toggleSection(sec.dataset.key, true);
      else { const r = sec.querySelector(".lib-row"); r && focusItem(r); }
    } else if (isHead && e.key === "F2") {
      const g = KF.group(sec.dataset.key); if (g) { e.preventDefault(); startRename(g.id); }
    } else if (isHead && ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu")) {
      const g = KF.group(sec.dataset.key); if (g) { e.preventDefault(); groupMenu(t, g); }
    }
  });
  col.addEventListener("focusin", (e) => { const t = e.target; if (t.matches && t.matches(".lib-stoggle, .lib-row") && t.tabIndex !== 0) { KF.$$(".lib-stoggle, .lib-row", col).forEach((x) => (x.tabIndex = -1)); t.tabIndex = 0; } });

  const offs = [KF.on("run:start", () => renderList()), KF.on("run:done", () => renderList())];
  const onKey = (e) => {
    const t = e.target, typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    if (document.querySelector(".dialog-backdrop")) return;
    if (mod && (e.key === "n" || e.key === "N") && !e.shiftKey) { e.preventDefault(); newMacro(); }
    else if (!typing && !mod && e.key === "/") { e.preventDefault(); search.focus(); search.select(); }
  };
  document.addEventListener("keydown", onKey);
  // another screen asked for a group (e.g. the dashboard): open its section and bring it into view
  const askedGroup = S.selectedGroupId !== "all" && KF.group(S.selectedGroupId) ? S.selectedGroupId : null;
  S.selectedGroupId = "all";
  if (askedGroup && COLLAPSED.delete(askedGroup)) saveCollapsed();
  renderList();
  if (askedGroup) { const sec = col.querySelector(`.lib-sec[data-key="${CSS.escape(askedGroup)}"]`); if (sec) sec.scrollIntoView({ block: "start" }); }
  return () => { offs.forEach((o) => o()); document.removeEventListener("keydown", onKey); V = null; };
}, { title: "Macros", nav: "/macros" });

/* ====================================================================== */
/* #/macros/:id — the focus editor (modelled on a desktop image editor):   */
/*   top bar (back · name · menu bar · Enabled/Debug/Run)                  */
/*   context bar (options for the selection)                               */
/*   left tool strip (action categories) · centre (List | Graph)           */
/*   right panel (Properties · Triggers · Variables · History)             */
/*   status bar                                                            */
/* ====================================================================== */
const LAYOUT = "focus"; // CONTRACT §2a: title bar stays, sidebar hidden; our top bar has its own back button (back: false)
const PTABS = ["properties", "triggers", "variables", "history"];
const PANEL = Object.assign({ open: true, tab: "properties" }, store.get("kf-ed-panel", {}));
if (!PTABS.includes(PANEL.tab)) PANEL.tab = "properties";
const savePanel = () => store.set("kf-ed-panel", { open: PANEL.open, tab: PANEL.tab });
L.view = "list";
L.multi = new Set();
L.undo = {};
L.clip = null;
const deep = (x) => JSON.parse(JSON.stringify(x));
/** append, skipping null/false (Element.append would print "null") */
const put = (el, ...xs) => { xs.forEach((x) => x != null && x !== false && el.append(x)); return el; };
const isTyping = (t) => !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
const flatIds = (m) => { const out = []; KF.walkActions(m.actions, (a) => out.push(a.id)); return out; };
const numbering = (m) => { let n = 0; const num = {}; KF.walkActions(m.actions, (a) => (num[a.id] = ++n)); return num; };
const STRIP = () => [{ id: "common", label: "Common", icon: "star", acts: COMMON.map((t) => KF.actionMeta(t)) }]
  .concat(KF.categories.map((c) => ({ id: c.id, label: c.label, icon: c.icon, acts: KF.actionsByCategory(c.id) })));

function editorRoute(view, params) {
  const m = KF.macro(params.id);
  const root = KF.screen("macros", view);
  root.classList.add("ed-root");
  if (!m) {
    root.classList.add("is-missing");
    root.appendChild(KF.empty({ icon: "zap", title: "Macro not found", description: `There is no macro “${params.id}”. It may have been deleted.`, actions: [KF.btn("Back to macros", { icon: "arrow-left", onClick: () => KF.go("/macros") })] }));
    return;
  }
  if (S.selectedMacroId !== m.id) setMacro(m.id);
  S.lastEditedMacroId = m.id;
  if (params.tab === "graph") L.view = "graph";
  else if (PTABS.includes(params.tab)) { PANEL.open = true; PANEL.tab = params.tab; savePanel(); }
  else if (!params.tab || params.tab === "actions") L.view = "list";
  if (L.sel && !locate(m.actions, L.sel)) { L.sel = null; L.multi = new Set(); }
  const U = L.undo[m.id] || (L.undo[m.id] = { undo: [], redo: [], lastEdit: null });

  const live = h("div.sr-only", { "aria-live": "polite" });
  V = { root, live, m };
  const ctx = { m, live };

  /* ---------------- undo / redo ---------------- */
  function checkpoint(label) {
    const cp = { actions: deep(m.actions), sel: L.sel, label };
    U.undo.push(cp);
    if (U.undo.length > 80) U.undo.shift();
    U.redo.length = 0;
    U.lastEdit = null;
    return cp;
  }
  function restoreState(s) {
    m.actions = deep(s.actions);
    m.updatedAt = Date.now();
    L.sel = s.sel && locate(m.actions, s.sel) ? s.sel : null;
    L.multi = new Set(L.sel ? [L.sel] : []);
    refresh(L.sel);
  }
  function undo() {
    const s = U.undo.pop();
    if (!s) { announce("Nothing to undo"); return; }
    U.redo.push({ actions: deep(m.actions), sel: L.sel, label: s.label });
    restoreState(s);
    announce("Undid " + s.label);
  }
  function redo() {
    const s = U.redo.pop();
    if (!s) { announce("Nothing to redo"); return; }
    U.undo.push({ actions: deep(m.actions), sel: L.sel, label: s.label });
    restoreState(s);
    announce("Redid " + s.label);
  }
  function undoTo(cp) {
    const i = U.undo.lastIndexOf(cp);
    if (i < 0) return;
    while (U.undo.length > i) undo();
  }
  // param edits: one checkpoint per action per burst of typing
  L.beforeEdit = (a) => {
    const now = Date.now();
    if (!(U.lastEdit && U.lastEdit.id === a.id && now - U.lastEdit.t < 1500)) checkpoint("edit " + actionName(a));
    U.lastEdit = { id: a.id, t: now };
  };

  /* ---------------- selection ---------------- */
  function selIds() { return [...L.multi].filter((id) => locate(m.actions, id)); }
  function topLevel(ids) { const all = ids.map((id) => locate(m.actions, id)).filter(Boolean); return all.filter((x) => !all.some((y) => y !== x && contains(y.action, x.action.id))).map((x) => x.action.id); }
  function select(id, o) {
    o = o || {};
    L.sel = id || null;
    L.multi = new Set(id ? [id] : []);
    L.anchor = id || null;
    paintSel(o);
    if (id && o.reveal) revealAction(id);
    if (id && o.focus) focusAction(id);
  }
  function toggleMulti(id) {
    if (L.multi.has(id)) L.multi.delete(id); else L.multi.add(id);
    L.sel = L.multi.has(id) ? id : [...L.multi].pop() || null;
    L.anchor = id;
    paintSel();
  }
  function selectRange(id) {
    const order = flatIds(m), a = order.indexOf(L.anchor || L.sel || id), b = order.indexOf(id);
    if (a < 0) return select(id);
    const [x, y] = a < b ? [a, b] : [b, a];
    L.multi = new Set(order.slice(x, y + 1));
    L.sel = id;
    paintSel();
  }
  function selectAll() { L.multi = new Set(flatIds(m)); L.sel = [...L.multi][0] || null; paintSel(); announce(`${L.multi.size} actions selected`); }
  function paintSel(o) {
    KF.$$(".al-item", root).forEach((el) => { const on = L.multi.has(el.dataset.id); el.classList.toggle("is-selected", on); if (on) el.dataset.selected = "true"; else el.removeAttribute("data-selected"); });
    KF.$$(".gv-node[data-id]", root).forEach((el) => { const on = L.multi.has(el.dataset.id); el.classList.toggle("is-selected", on); if (el.dataset.id[0] !== "_") el.setAttribute("aria-pressed", String(on)); });
    paintCtx(); paintStatus();
    if (PANEL.open && PANEL.tab === "properties" && !(o && o.keepPanel)) renderPanel();
    if (V && V.paintMini) V.paintMini();
  }
  function focusAction(id) {
    const el = root.querySelector(`.al-item[data-id="${id}"] > .al-card .al-head`) || root.querySelector(`.gv-node[data-id="${id}"]`);
    if (el) el.focus({ preventScroll: false });
  }

  /* ---------------- mutations ---------------- */
  function touched() { m.updatedAt = Date.now(); }
  function insertAt(parentId, slot, index, type, o) {
    o = o || {};
    const list = listRef(m, parentId, slot);
    if (!list) return null;
    checkpoint("add " + KF.actionMeta(type).name);
    const a = makeAction(type);
    list.splice(KF.clamp(index, 0, list.length), 0, a);
    // with the Properties panel open the options show there; otherwise they open inline
    if (!(PANEL.open && PANEL.tab === "properties") && fieldsFor(a).length) L.expanded.add(a.id);
    if (o.at) graphState(m).pos[a.id] = o.at;
    L.sel = a.id; L.multi = new Set([a.id]); L.fresh = a.id;
    touched();
    refresh(a.id, { focus: o.focus !== false });
    L.fresh = null;
    announce(`Added ${actionName(a)}`);
    return a;
  }
  function addAction(type, o) {
    const loc = L.sel && locate(m.actions, L.sel);
    if (loc && !(o && o.at)) return insertAt(loc.parent ? loc.parent.id : "root", loc.slot, loc.index + 1, type, o);
    return insertAt("root", null, m.actions.length, type, o);
  }
  function duplicateIds(ids) {
    ids = topLevel(ids || selIds());
    if (!ids.length) return;
    checkpoint(ids.length > 1 ? `duplicate ${ids.length} actions` : "duplicate " + actionName(locate(m.actions, ids[0]).action));
    const made = [];
    ids.forEach((id) => { const loc = locate(m.actions, id); if (!loc) return; const c = cloneAction(loc.action); loc.list.splice(loc.index + 1, 0, c); made.push(c.id); });
    L.multi = new Set(made); L.sel = made[made.length - 1] || null; L.fresh = L.sel;
    touched(); refresh(L.sel, { focus: true }); L.fresh = null;
    announce(made.length > 1 ? `Duplicated ${made.length} actions` : "Duplicated");
  }
  function deleteIds(ids) {
    ids = topLevel(ids || selIds());
    if (!ids.length) return;
    const order = KF.$$(".al-head", root).map((x) => x.closest(".al-item").dataset.id);
    const firstAt = Math.min(...ids.map((id) => order.indexOf(id)).filter((i) => i >= 0));
    const first = locate(m.actions, ids[0]).action;
    const cp = checkpoint(ids.length > 1 ? `delete ${ids.length} actions` : "delete " + actionName(first));
    const removed = ids.map((id) => locate(m.actions, id).action);
    ids.forEach((id) => { const loc = locate(m.actions, id); if (loc) loc.list.splice(loc.index, 1); L.expanded.delete(id); L.bps.delete(id); });
    // next focus: the first remaining row after the deleted ones, else the one before
    let next = null;
    for (let k = firstAt + 1; k < order.length; k++) if (locate(m.actions, order[k])) { next = order[k]; break; }
    if (!next) for (let k = firstAt - 1; k >= 0; k--) if (locate(m.actions, order[k])) { next = order[k]; break; }
    L.sel = next; L.multi = new Set(next ? [next] : []);
    touched(); refresh(next, { focus: true });
    const n = removed.reduce((s, a) => s + KF.countActions({ actions: [a] }), 0);
    KF.toast({ title: removed.length > 1 ? `Deleted ${removed.length} actions` : `Deleted ${actionName(first)}`, description: n > removed.length ? `with ${n - removed.length} nested action${n - removed.length > 1 ? "s" : ""}` : removed.length === 1 ? desc(first) || undefined : undefined, duration: 6000,
      action: { label: "Undo", onClick: () => undoTo(cp) } });
  }
  function moveBy(id, dir) {
    const loc = locate(m.actions, id);
    if (!loc) return;
    const j = loc.index + dir;
    if (j < 0 || j >= loc.list.length) { announce(dir < 0 ? "Already first" : "Already last"); return; }
    checkpoint("move " + actionName(loc.action));
    loc.list.splice(loc.index, 1);
    loc.list.splice(j, 0, loc.action);
    touched(); refresh(id, { focus: true });
    announce(`${actionName(loc.action)} moved to position ${j + 1} of ${loc.list.length}`);
  }
  function moveTo(id, parentId, slot, index) {
    const loc = locate(m.actions, id);
    const list = listRef(m, parentId, slot);
    if (!loc || !list) return;
    if (list === loc.list && (index === loc.index || index === loc.index + 1)) return;
    checkpoint("move " + actionName(loc.action));
    loc.list.splice(loc.index, 1);
    if (list === loc.list && index > loc.index) index--;
    list.splice(index, 0, loc.action);
    L.fresh = id; L.sel = id; L.multi = new Set([id]);
    touched(); refresh(id, { focus: true }); L.fresh = null;
    announce(`${actionName(loc.action)} moved`);
  }
  function toggleDisabled(ids) {
    ids = topLevel(ids || selIds());
    if (!ids.length) return;
    const acts = ids.map((id) => locate(m.actions, id).action);
    const to = !acts.every((a) => a.disabled);
    checkpoint((to ? "disable " : "enable ") + (acts.length > 1 ? acts.length + " actions" : actionName(acts[0])));
    acts.forEach((a) => { if (to) a.disabled = true; else delete a.disabled; });
    touched(); refresh(L.sel);
    announce(to ? "Disabled: the run skips it" : "Enabled");
  }
  function toggleBp(id) {
    if (!id) return;
    L.bps.has(id) ? L.bps.delete(id) : L.bps.add(id);
    const on = L.bps.has(id);
    KF.$$(`.al-item[data-id="${id}"] > .al-card .al-num`, root).forEach((b) => { b.setAttribute("aria-pressed", String(on)); b.setAttribute("data-tip", on ? "Remove breakpoint" : "Add breakpoint"); });
    const node = root.querySelector(`.gv-node[data-id="${id}"]`); if (node) node.classList.toggle("has-bp", on);
    announce(on ? "Breakpoint added" : "Breakpoint removed");
    paintCtx();
    if (PANEL.tab === "variables" || PANEL.tab === "properties") renderPanel();
  }
  function copySel() {
    const ids = topLevel(selIds());
    if (!ids.length) return;
    L.clip = ids.map((id) => deep(locate(m.actions, id).action));
    KF.toast({ title: L.clip.length > 1 ? `Copied ${L.clip.length} actions` : `Copied ${actionName(L.clip[0])}`, duration: 1600 });
  }
  function paste() {
    if (!L.clip || !L.clip.length) { announce("Clipboard is empty"); return; }
    checkpoint(L.clip.length > 1 ? `paste ${L.clip.length} actions` : "paste " + actionName(L.clip[0]));
    const loc = L.sel && locate(m.actions, L.sel);
    const list = loc ? loc.list : m.actions;
    let at = loc ? loc.index + 1 : m.actions.length;
    const made = L.clip.map((a) => { const c = cloneAction(a); list.splice(at++, 0, c); return c.id; });
    L.multi = new Set(made); L.sel = made[made.length - 1]; L.fresh = L.sel;
    touched(); refresh(L.sel, { focus: true }); L.fresh = null;
    announce(`Pasted ${made.length} action${made.length > 1 ? "s" : ""}`);
  }
  function toggleExpand(id) {
    if (!id) return;
    const open = !L.expanded.has(id);
    open ? L.expanded.add(id) : L.expanded.delete(id);
    if (L.view !== "list") { setView("list"); }
    else if (V.renderList) V.renderList(id, { animateConfig: open && KF.lastInput() !== "keyboard" });
  }
  /** keep every view of one action in step after an edit made in one of them */
  function syncAction(a, source) {
    delete a._note;
    touched();
    const meta = KF.actionMeta(a.type), s = desc(a);
    const sum = root.querySelector(`.al-item[data-id="${a.id}"] > .al-card .al-sum`); if (sum) sum.textContent = s || meta.description || "";
    const head = root.querySelector(`.al-item[data-id="${a.id}"] > .al-card .al-head`); if (head) head.setAttribute("aria-label", `${meta.name}${s ? ": " + s : ""}`);
    const ns = root.querySelector(`.gv-node[data-id="${a.id}"] .gv-nsum`); if (ns) ns.textContent = s || KF.cat(meta.category).label;
    if (source !== "inline") {
      const cfg = root.querySelector(`.al-item[data-id="${a.id}"] > .al-card > .mc-config`);
      if (cfg) cfg.replaceWith(configPanel(a, () => syncAction(a, "inline")));
    }
    if (source !== "panel" && PANEL.open && PANEL.tab === "properties" && L.sel === a.id && L.multi.size === 1) renderPanel();
    if (source !== "ctx") paintCtx();
  }

  /* ---------------- top bar ---------------- */
  const g0 = KF.group(m.groupId);
  const back = KF.btn("", { icon: "arrow-left", size: "sm", variant: "ghost", tip: "Back to Macros", class: "ed-back", ariaLabel: "Back to the macro library", onClick: () => KF.go("/macros") });
  const name = h("input.ed-name", { value: m.name, "aria-label": "Macro name", spellcheck: "false" });
  const sizeName = () => (name.style.width = Math.max(8, Math.min(40, (name.value || "").length + 1)) + "ch");
  sizeName();
  name.addEventListener("input", () => { sizeName(); m.name = name.value; m.updatedAt = Date.now(); const c = document.getElementById("crumb"); if (c) c.innerHTML = `<b>${KF.esc(m.name || "Untitled macro")}</b>`; const pn = root.querySelector(".pp-name"); if (pn && pn !== document.activeElement) pn.value = m.name; });
  name.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); name.blur(); } });
  name.addEventListener("blur", () => { if (!m.name.trim()) { m.name = "Untitled macro"; name.value = m.name; } });
  const groupBtn = h("button.ed-group", { type: "button", "aria-haspopup": "menu", "data-tip": "Move to another group" },
    h("span.ed-gdot", { "aria-hidden": "true" }), h("span.ed-gname.t-trunc"), KF.iconEl("chevron-down", { size: 12 }));
  const paintGroup = () => { const g = KF.group(m.groupId); groupBtn.style.setProperty("--c", g ? g.color : "var(--gs-9)"); groupBtn.querySelector(".ed-gname").textContent = g ? g.name : "Ungrouped"; groupBtn.setAttribute("aria-label", `Group: ${g ? g.name : "Ungrouped"}. Move to another group`); };
  paintGroup();
  groupBtn.addEventListener("click", () => KF.menu(groupBtn, [{ heading: "Move to group" }].concat(D.groups.map((g) => ({ label: g.name, icon: g.icon, checked: g.id === m.groupId, onSelect: () => { m.groupId = g.id; paintGroup(); renderPanelIf("properties"); KF.toast({ title: `Moved to ${g.name}`, duration: 1800 }); } }))), { width: 210 }));
  const menubar = buildMenubar();
  const en = KF.switch({ checked: m.enabled, size: "sm", label: m.enabled ? "Enabled" : "Off", onChange: (v) => { m.enabled = v; en.lastChild.textContent = v ? "Enabled" : "Off"; renderPanelIf("properties"); KF.toast({ title: `${m.name} ${v ? "enabled" : "turned off"}`, duration: 1800 }); } });
  en.classList.add("ed-enable");
  const debugBtn = KF.btn("Debug", { icon: "bug", size: "sm", tip: "Debug step by step", kbd: "F5", onClick: () => toggleDebug() });
  const runBtn = KF.tactile("Run", { variant: "accent", size: "sm", icon: "play-solid", tip: "Run macro", kbd: "Ctrl+Enter", onClick: startRun });
  runBtn.classList.add("mc-run");
  const top = h("header.ed-top", null,
    back,
    h("div.ed-ident", null, name, groupBtn),
    h("span.ed-top-sep", { "aria-hidden": "true" }),
    menubar.el,
    h("span.grow"),
    h("div.ed-top-tools", null, en, h("span.divider-v"), debugBtn, runBtn));
  function paintHead() {
    const running = S.running && S.running.macro.id === m.id;
    runBtn.querySelector(".tactile-face").innerHTML = running ? KF.icon("stop") + "<span>Stop</span>" : KF.icon("play-solid") + "<span>Run</span>";
    runBtn.setAttribute("data-tip", running ? "Stop run" : "Run macro");
    debugBtn.setAttribute("aria-pressed", String(!!L.dbg));
    debugBtn.querySelector(".btn-label").lastChild.textContent = L.dbg ? "Stop debug" : "Debug";
  }
  V.paintHead = paintHead;

  /* ---------------- menu bar ---------------- */
  function buildMenubar() {
    const el = h("div.ed-menubar", { role: "menubar", "aria-label": "Editor menu" });
    const defs = [["file", "File"], ["edit", "Edit"], ["action", "Action"], ["run", "Run"], ["view", "View"]];
    const keys = defs.map((d) => d[0]);
    const btns = {};
    let openApi = null, openKey = null;
    defs.forEach(([key, label]) => {
      const b = h("button.ed-mbtn", { type: "button", role: "menuitem", "aria-haspopup": "menu", "aria-expanded": "false", tabindex: key === "file" ? "0" : "-1", dataset: { menu: key } },
        h("span", null, h("u", null, label[0]), label.slice(1)));
      b.addEventListener("click", () => (openKey === key ? close() : open(key)));
      b.addEventListener("pointerenter", () => { if (openApi && openKey !== key) open(key); });
      b.addEventListener("keydown", (e) => {
        const i = keys.indexOf(key);
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const nb = btns[keys[(i + (e.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length]]; roving(nb); nb.focus(); }
        else if (e.key === "ArrowDown") { e.preventDefault(); open(key); }
      });
      btns[key] = b;
      el.appendChild(b);
    });
    function roving(b) { Object.values(btns).forEach((x) => (x.tabIndex = x === b ? 0 : -1)); }
    function close() { if (openApi) { const a = openApi; openApi = null; openKey = null; a.close(true); } }
    function open(key) {
      if (openApi) { const a = openApi; openApi = null; a.close(false); }
      openKey = key;
      roving(btns[key]);
      el.dataset.open = key;
      const api = KF.menu(btns[key], menuItems(key), { width: 252, placement: "bottom-start", keepOthers: false, offset: 4,
        onClose: () => { if (openApi === api) { openApi = null; openKey = null; } if (!openApi) delete el.dataset.open; } });
      api.el.classList.add("scr-macros", "ed-menu-pop");
      api.el.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault(); e.stopPropagation();
        const i = keys.indexOf(key);
        open(keys[(i + (e.key === "ArrowRight" ? 1 : -1) + keys.length) % keys.length]);
      });
      openApi = api;
    }
    return { el, open, btns };
  }
  function menuItems(key) {
    const one = L.multi.size === 1 && L.sel && locate(m.actions, L.sel);
    const any = selIds().length > 0;
    const a = one && one.action;
    const dbg = !!L.dbg, running = S.running && S.running.macro.id === m.id;
    switch (key) {
      case "file": return [
        { label: "New macro", icon: "plus", kbd: "Ctrl+N", onSelect: () => newMacro(m.groupId) },
        { label: "Duplicate macro", icon: "copy", onSelect: () => duplicateMacro(m, true) },
        { label: "Export .keyflow…", icon: "download", kbd: "Ctrl+E", onSelect: () => exportMacro(m) },
        { label: "Create snapshot…", icon: "history", kbd: "Ctrl+Shift+S", onSelect: () => snapshot() },
        { sep: true },
        { label: m.favorite ? "Unpin from the library" : "Pin in the library", icon: "pin", onSelect: () => { setFavorite(m, !m.favorite); renderPanelIf("properties"); } },
        { sep: true },
        { label: "Delete macro", icon: "trash", danger: true, onSelect: () => deleteMacro(m) },
      ];
      case "edit": return [
        { label: U.undo.length ? "Undo " + U.undo[U.undo.length - 1].label : "Undo", icon: "undo", kbd: "Ctrl+Z", disabled: !U.undo.length, onSelect: undo },
        { label: U.redo.length ? "Redo " + U.redo[U.redo.length - 1].label : "Redo", icon: "redo", kbd: "Ctrl+Y", disabled: !U.redo.length, onSelect: redo },
        { sep: true },
        { label: L.multi.size > 1 ? `Copy ${L.multi.size} actions` : "Copy action", icon: "copy", kbd: "Ctrl+C", disabled: !any, onSelect: copySel },
        { label: L.clip && L.clip.length > 1 ? `Paste ${L.clip.length} actions` : "Paste action", icon: "clipboard", kbd: "Ctrl+V", disabled: !L.clip, onSelect: paste },
        { sep: true },
        { label: "Select all", icon: "list", kbd: "Ctrl+A", disabled: !m.actions.length, onSelect: selectAll },
        { label: "Clear selection", icon: "x", kbd: "Esc", disabled: !any, onSelect: () => select(null) },
      ];
      case "action": return [
        { label: "Add action…", icon: "plus", kbd: "A", onSelect: () => openPicker(menubar.btns.action, (t) => addAction(t)) },
        { label: "Duplicate", icon: "copy", kbd: "Ctrl+D", disabled: !any, onSelect: () => duplicateIds() },
        { sep: true },
        { label: "Move up", icon: "arrow-up", kbd: "Alt+Up", disabled: !one || one.index === 0, onSelect: () => moveBy(a.id, -1) },
        { label: "Move down", icon: "arrow-down", kbd: "Alt+Down", disabled: !one || one.index === one.list.length - 1, onSelect: () => moveBy(a.id, 1) },
        { sep: true },
        { label: a && L.bps.has(a.id) ? "Remove breakpoint" : "Toggle breakpoint", icon: "breakpoint", kbd: "F9", disabled: !one, onSelect: () => toggleBp(a.id) },
        { label: any && selIds().every((id) => locate(m.actions, id).action.disabled) ? "Enable" : "Disable", icon: "eye-off", kbd: "Ctrl+/", disabled: !any, onSelect: () => toggleDisabled() },
        { label: one && L.expanded.has(a.id) ? "Hide options in the list" : "Show options in the list", icon: "sliders", kbd: "Enter", disabled: !one, onSelect: () => toggleExpand(a.id) },
        { sep: true },
        { label: L.multi.size > 1 ? `Delete ${L.multi.size} actions` : "Delete", icon: "trash", danger: true, kbd: "Del", disabled: !any, onSelect: () => deleteIds() },
      ];
      case "run": return [
        { label: running ? "Stop run" : "Run", icon: running ? "stop" : "play", kbd: "Ctrl+Enter", onSelect: startRun },
        { label: dbg ? "Continue" : "Debug", icon: dbg ? "skip-forward" : "bug", kbd: "F5", onSelect: () => (dbg ? dbgContinue() : toggleDebug()) },
        { label: "Step", icon: "step-over", kbd: "F10", disabled: !dbg || L.dbg.state !== "paused", onSelect: dbgStep },
        { label: "Stop", icon: "stop", kbd: "Shift+F5", disabled: !dbg && !running, onSelect: () => (dbg ? stopDebug() : S.running && S.running.cancel()) },
        { sep: true },
        { label: "Open in test window", icon: "flask", onSelect: () => { if (KF.state.test) KF.state.test.macroId = m.id; KF.go("/test"); } },
      ];
      case "view": return [
        { heading: "Centre" },
        { label: "List", icon: "list", kbd: "Alt+1", checked: L.view === "list", onSelect: () => setView("list") },
        { label: "Graph", icon: "workflow", kbd: "Alt+2", checked: L.view === "graph", onSelect: () => setView("graph") },
        { sep: true },
        { label: PANEL.open ? "Hide panel" : "Show panel", icon: PANEL.open ? "sidebar-close" : "sidebar-open", kbd: "Ctrl+.", onSelect: () => setPanel(!PANEL.open) },
        ...PTABS.map((t) => ({ label: TAB_LABEL[t], checked: PANEL.open && PANEL.tab === t, onSelect: () => setPanel(true, t) })),
        { sep: true },
        { label: "Collapse all options", icon: "chevrons-up-down", disabled: !L.expanded.size, onSelect: () => { L.expanded.clear(); if (V.renderList) V.renderList(); } },
      ];
    }
    return [];
  }

  /* ---------------- context bar ---------------- */
  const ctxBar = h("div.ed-ctx", { role: "toolbar", "aria-label": "Options for the selection" });
  const viewSeg = KF.segmented({ size: "sm", ariaLabel: "Centre view", value: L.view, options: [{ value: "list", label: "List", icon: "list", tip: "Alt+1" }, { value: "graph", label: "Graph", icon: "workflow", tip: "Alt+2" }], onChange: (v) => setView(v) });
  const ctxBody = h("div.ed-ctx-body");
  ctxBar.append(ctxBody, h("span.grow"), viewSeg);
  const tbtn = (icon, label, tip, kbd, onClick, o) => KF.btn(label, Object.assign({ icon, size: "sm", variant: "ghost", tip, kbd, onClick, class: "ed-cbtn" }, o || {}));
  function quickField(a, f) {
    const p = a.params || (a.params = {});
    const lab = h("span.ed-qlabel", null, f.label);
    let ctl;
    if (f.kind === "num" || f.kind === "ms" || f.kind === "pct") {
      const inp = h("input.input.input-sm.ed-qnum", { type: "number", value: p[f.key] == null ? "" : String(p[f.key]), min: "0", step: f.kind === "ms" ? "50" : "1", "aria-label": f.label });
      inp.addEventListener("input", () => { L.beforeEdit(a); p[f.key] = inp.value === "" ? 0 : Number(inp.value); syncAction(a, "ctx"); });
      ctl = h("div.input-wrap.ed-qwrap", null, inp, f.kind !== "num" ? h("span.input-trail.mc-unit", null, f.kind === "ms" ? "ms" : "%") : null);
    } else if (f.kind === "select") {
      ctl = KF.select({ options: f.opt.map((o) => ({ value: o, label: pretty(o) })), value: p[f.key], size: "sm", ariaLabel: f.label, onChange: (v) => { L.beforeEdit(a); p[f.key] = v; syncAction(a, "ctx"); } });
    } else if (f.kind === "bool") {
      ctl = KF.switch({ checked: !!p[f.key], size: "sm", ariaLabel: f.label, onChange: (v) => { L.beforeEdit(a); p[f.key] = v; syncAction(a, "ctx"); } });
    }
    return h("label.ed-qf", null, lab, ctl);
  }
  function paintCtx() {
    ctxBody.innerHTML = "";
    const ids = selIds();
    viewSeg.setValue(L.view);
    if (ids.length > 1) {
      ctxBody.append(
        h("span.ed-ctx-title", null, h("span.ed-ctx-n.t-num", null, String(ids.length)), " actions selected"),
        h("span.ed-ctx-sep"),
        tbtn("copy", "Duplicate", "Duplicate", "Ctrl+D", () => duplicateIds()),
        tbtn("eye-off", ids.every((id) => locate(m.actions, id).action.disabled) ? "Enable" : "Disable", "Skip them when the macro runs", "Ctrl+/", () => toggleDisabled()),
        tbtn("trash", "Delete", "Delete", "Del", () => deleteIds(), { class: "ed-cbtn is-danger" }),
        h("span.ed-ctx-sep"),
        tbtn("x", "Clear", "Clear selection", "Esc", () => select(null)));
      return;
    }
    const loc = ids.length === 1 && locate(m.actions, ids[0]);
    if (loc) {
      const a = loc.action, meta = KF.actionMeta(a.type), num = numbering(m);
      const bp = L.bps.has(a.id);
      const bpBtn = tbtn("breakpoint", "", bp ? "Remove breakpoint" : "Add breakpoint", "F9", () => toggleBp(a.id), { pressed: bp, ariaLabel: "Breakpoint" });
      const disBtn = tbtn("eye-off", "", a.disabled ? "Enable: run it again" : "Disable: the run skips it", "Ctrl+/", () => toggleDisabled([a.id]), { pressed: !!a.disabled, ariaLabel: "Disabled" });
      const quick = fieldsFor(a).filter((f) => ["num", "ms", "pct", "select", "bool"].includes(f.kind)).slice(0, 2);
      put(ctxBody,
        h("span.ed-ctx-act", { dataset: { cat: meta.category } }, h("span", { html: KF.catIcon(meta.category, { size: "sm" }) }), h("span.ed-ctx-name.t-trunc", null, meta.name), h("span.ed-ctx-step.t-num", null, `Step ${num[a.id]}`)),
        h("span.ed-ctx-sep"),
        tbtn("arrow-up", "", "Move up", "Alt+Up", () => moveBy(a.id, -1), { disabled: loc.index === 0, ariaLabel: "Move up" }),
        tbtn("arrow-down", "", "Move down", "Alt+Down", () => moveBy(a.id, 1), { disabled: loc.index === loc.list.length - 1, ariaLabel: "Move down" }),
        tbtn("copy", "", "Duplicate", "Ctrl+D", () => duplicateIds([a.id]), { ariaLabel: "Duplicate" }),
        disBtn, bpBtn,
        tbtn("trash", "", "Delete", "Del", () => deleteIds([a.id]), { ariaLabel: "Delete", class: "ed-cbtn is-danger" }),
        quick.length ? h("span.ed-ctx-sep") : null,
        ...quick.map((f) => quickField(a, f)));
      return;
    }
    const t = m.triggers.find((x) => x.enabled) || m.triggers[0];
    const td = t ? KF.describeTrigger(t) : null;
    const sc = m.appScope || { mode: "all", apps: [] };
    ctxBody.append(
      h("span.ed-ctx-title", null, KF.iconEl("zap", { size: 14 }), h("span", null, "Macro")),
      h("span.ed-ctx-sep"),
      h("button.ed-ctx-chip", { type: "button", "data-tip": "Edit triggers", onClick: () => setPanel(true, "triggers") },
        td ? (td.keys ? h("span", { html: KF.kbd(td.keys) }) : h("span.t-trunc", null, td.detail || td.label)) : h("span.t-faint", null, "No trigger"),
        m.triggers.length > 1 ? h("span.ed-ctx-more.t-num", null, "+" + (m.triggers.length - 1)) : null),
      h("span.ed-ctx-meta", null, KF.iconEl("window", { size: 13 }), sc.mode === "all" ? "All apps" : (sc.mode === "only" ? "Only in " : "Except ") + (sc.apps.join(", ") || "…")),
      h("span.ed-ctx-meta.t-num", null, KF.iconEl("variable", { size: 13 }), `${m.variables.length} variable${m.variables.length === 1 ? "" : "s"}`),
      h("span.ed-ctx-hint", null, "Select an action to edit it · ", h("span", { html: KF.kbd("A") }), " adds one"));
  }

  /* ---------------- debugger bar ---------------- */
  const dbgBar = h("div.mc-dbg", { role: "toolbar", "aria-label": "Debugger", "data-open": "false" });
  V.paintDebug = () => paintDebugBar(dbgBar);
  function toggleDebug() { if (L.dbg) { stopDebug(); return; } startDebug(); }
  V.onDebugStart = () => { L.panelPrev = { open: PANEL.open, tab: PANEL.tab }; PANEL.open = true; PANEL.tab = "variables"; paintPanelFrame(); renderPanel(); };
  V.onDebugStop = () => { if (L.panelPrev) { PANEL.open = L.panelPrev.open; PANEL.tab = L.panelPrev.tab; L.panelPrev = null; paintPanelFrame(); renderPanel(); } };

  /* ---------------- left tool strip: action categories ---------------- */
  const strip = h("nav.ed-strip", { "aria-label": "Add actions by category" });
  const stripScroll = h("div.ed-strip-scroll", { role: "toolbar", "aria-orientation": "vertical", "aria-label": "Action categories" });
  const searchBtn = h("button.ed-sbtn.is-search", { type: "button", "aria-label": "Search all actions", "aria-haspopup": "dialog", "data-tip": "Search all actions", "data-tip-kbd": "A", "data-tip-side": "right", html: KF.icon("search") + '<span class="ed-slbl">Search actions</span><kbd class="ed-scount">A</kbd>' });
  searchBtn.addEventListener("click", () => openPicker(searchBtn, (t) => addAction(t), "right-start"));
  stripScroll.append(searchBtn, h("span.ed-strip-sep", { "aria-hidden": "true" }));
  STRIP().forEach((c, i) => {
    const b = h("button.ed-sbtn", { type: "button", tabindex: "-1", dataset: c.id === "common" ? { sid: c.id } : { cat: c.id, sid: c.id }, "aria-haspopup": "menu", "aria-expanded": "false",
      "aria-label": `${c.label}, ${c.acts.length} actions`, "data-tip": `${c.label} · ${c.acts.length}`, "data-tip-side": "right", html: KF.icon(c.icon) + `<span class="ed-slbl">${KF.esc(c.label)}</span><span class="ed-scount">${c.acts.length}</span>` });
    b.addEventListener("click", () => openFlyout(b, c));
    stripScroll.appendChild(b);
    if (i === 0) stripScroll.appendChild(h("span.ed-strip-sep", { "aria-hidden": "true" }));
  });
  stripScroll.addEventListener("keydown", (e) => {
    const bs = KF.$$(".ed-sbtn", stripScroll), i = bs.indexOf(document.activeElement);
    if (i < 0) return;
    let n = null;
    if (e.key === "ArrowDown") n = Math.min(bs.length - 1, i + 1); else if (e.key === "ArrowUp") n = Math.max(0, i - 1);
    else if (e.key === "Home") n = 0; else if (e.key === "End") n = bs.length - 1;
    else if (e.key === "ArrowRight") { e.preventDefault(); bs[i].click(); return; }
    if (n == null) return;
    e.preventDefault(); bs.forEach((b, j) => (b.tabIndex = j === n ? 0 : -1)); bs[n].focus();
  });
  strip.appendChild(stripScroll);
  /* expand / collapse the category strip (like the app sidebar); remembered */
  const stripToggle = h("button.ed-sbtn.ed-stoggle", { type: "button", "aria-label": "Expand categories", "aria-expanded": "false", "data-tip": "Expand categories", "data-tip-side": "right" });
  const setStrip = (open, animate) => {
    strip.classList.toggle("is-anim", !!animate && !KF.reducedMotion?.());
    strip.classList.toggle("is-open", open);
    stripToggle.setAttribute("aria-expanded", String(open));
    stripToggle.setAttribute("aria-label", open ? "Collapse categories" : "Expand categories");
    stripToggle.innerHTML = KF.icon(open ? "chevron-left" : "chevron-right") + `<span class="ed-slbl">Collapse</span>`;
    KF.$$(".ed-sbtn", strip).forEach((b) => { if (!b.dataset.tipKeep) b.dataset.tipKeep = b.getAttribute("data-tip") || ""; if (open) b.removeAttribute("data-tip"); else if (b.dataset.tipKeep) b.setAttribute("data-tip", b === stripToggle ? "Expand categories" : b.dataset.tipKeep); });
    try { localStorage.setItem("kf-ed-strip", open ? "open" : "closed"); } catch (_) {}
  };
  stripToggle.addEventListener("click", () => setStrip(!strip.classList.contains("is-open"), true));
  strip.appendChild(h("div.ed-strip-foot", null, stripToggle));
  setStrip((() => { try { return localStorage.getItem("kf-ed-strip") === "open"; } catch (_) { return false; } })(), false);

  function openFlyout(btn, c) {
    const listId = KF.uid("fl");
    const list = h("div.fly-list.scroll", { role: "listbox", id: listId, "aria-label": c.label });
    let pop = null;
    c.acts.forEach((a) => {
      const it = h("div.fly-item", { role: "option", tabindex: "-1", "aria-selected": "false", dataset: { cat: a.category, type: a.type } },
        h("span", { html: KF.catIcon(a.category, { size: "sm" }) }),
        h("span.fly-text", null, h("span.fly-name", null, a.name), h("span.fly-desc", null, a.description || KF.cat(a.category).label)),
        h("span.fly-grip", { "aria-hidden": "true", html: KF.icon("grip", { size: 12 }) }));
      it.addEventListener("pointerdown", (e) => dragNew(e, a.type, it, () => pop && pop.close(false)));
      it.addEventListener("click", () => { if (it._dragged) return; pop.close(false); addAction(a.type); });
      it.addEventListener("keydown", (e) => {
        const items = KF.$$(".fly-item", list), i = items.indexOf(it);
        if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(items.length - 1, i + 1)].focus(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); if (i === 0) btn.focus(); else items[i - 1].focus(); }
        else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
        else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pop.close(false); addAction(a.type); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); pop.close(true); }
      });
      it.addEventListener("focus", () => KF.$$(".fly-item", list).forEach((x) => x.setAttribute("aria-selected", String(x === it))));
      list.appendChild(it);
    });
    const meta = c.id === "common" ? null : KF.cat(c.id);
    const wrap = h("div.fly", { dataset: meta ? { cat: c.id } : {} },
      h("div.fly-head", null,
        meta ? h("span", { html: KF.catIcon(c.id, { size: "sm", solid: true }) }) : h("span.fly-star", { html: KF.icon("star", { size: 12 }) }),
        h("span.fly-title", null, c.label), h("span.fly-n.t-num", null, String(c.acts.length))),
      list,
      h("div.fly-foot", null, L.sel ? "Adds after the selected action" : "Adds at the end", " · drag to place it"));
    pop = KF.popover(btn, wrap, { placement: "right-start", width: 292, offset: 8, class: "scr-macros mc-pop fly-pop", focus: false });
    if (KF.lastInput() === "keyboard") requestAnimationFrame(() => { const f = list.querySelector(".fly-item"); f && f.focus(); });
  }
  /** drag a new action out of a flyout into the list (drop line) or onto the graph canvas */
  function dragNew(e, type, srcEl, onStart) {
    if (e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, target = null, raf = 0, lx = sx, ly = sy;
    srcEl._dragged = false;
    const mv = (ev) => {
      lx = ev.clientX; ly = ev.clientY;
      if (!ghost) {
        if (Math.hypot(lx - sx, ly - sy) < 5) return;
        srcEl._dragged = true;
        const meta = KF.actionMeta(type);
        ghost = h("div.scr-macros.gv-ghost", { dataset: { cat: meta.category }, "aria-hidden": "true" }, h("span", { html: KF.catIcon(meta.category, { size: "sm" }) }), h("span", null, meta.name));
        document.body.appendChild(ghost);
        document.body.classList.add("mc-dragging");
        onStart && onStart();
      }
      ghost.style.transform = `translate(${lx + 10}px, ${ly + 8}px)`;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        if (L.view === "list" && V.hitTest) { target = V.hitTest(lx, ly, null); V.paintDrop(target); }
        else if (V.canvasHover) V.canvasHover(lx, ly);
      });
    };
    const up = (ev) => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      cancelAnimationFrame(raf);
      setTimeout(() => (srcEl._dragged = false), 0);
      if (!ghost) return;
      ghost.remove();
      document.body.classList.remove("mc-dragging");
      if (V.paintDrop) V.paintDrop(null);
      if (ev.type !== "pointerup") { if (V.canvasHover) V.canvasHover(-1, -1); return; }
      if (L.view === "list") { if (target) insertAt(target.parentId, target.slot, target.index, type); }
      else if (V.canvasDrop) { const at = V.canvasDrop(ev.clientX, ev.clientY); if (at) insertAt("root", null, m.actions.length, type, { at }); }
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }

  /* ---------------- right panel ---------------- */
  const TAB_LABEL = { properties: "Properties", triggers: "Triggers", variables: "Variables", history: "History" };
  const TAB_ICON = { properties: "sliders", triggers: "zap", variables: "variable", history: "history" };
  const histCount = () => (KF.macroHistory ? KF.macroHistory.count(m) : 0);
  const panel = h("aside.ed-panel", { "aria-label": "Inspector panel" });
  const ptabs = KF.tabs({ ariaLabel: "Panel", value: PANEL.tab, onChange: (t) => setPanel(true, t), tabs: [
    { value: "properties", label: "Properties" },
    { value: "triggers", label: "Triggers", count: m.triggers.length },
    { value: "variables", label: "Variables", count: m.variables.length },
    { value: "history", label: "History", count: histCount() },
  ] });
  const collapseBtn = KF.btn("", { icon: "chevron-right", size: "sm", variant: "ghost", tip: "Hide panel", kbd: "Ctrl+.", ariaLabel: "Hide panel", class: "ed-pclose", onClick: () => setPanel(false) });
  const pbody = h("div.ed-pbody");
  const pbox = h("div.ed-pbox", null, h("div.ed-phead", null, ptabs, collapseBtn), pbody);
  const prail = h("div.ed-prail", { role: "toolbar", "aria-orientation": "vertical", "aria-label": "Panel tabs" },
    KF.btn("", { icon: "chevron-left", size: "sm", variant: "ghost", tip: "Show panel", kbd: "Ctrl+.", ariaLabel: "Show panel", class: "ed-popen", onClick: () => setPanel(true) }),
    h("span.ed-strip-sep", { "aria-hidden": "true" }),
    ...PTABS.map((t) => { const b = h("button.ed-sbtn", { type: "button", "aria-label": "Open " + TAB_LABEL[t], "data-tip": TAB_LABEL[t], "data-tip-side": "left", html: KF.icon(TAB_ICON[t]) }); b.addEventListener("click", () => setPanel(true, t)); return b; }));
  panel.append(prail, pbox);
  let panelCur = null;
  function paintCounts() {
    const set = (v, n) => { const c = ptabs.querySelector(`[data-value="${v}"] .count`); if (c) c.textContent = String(n); };
    set("triggers", m.triggers.length); set("variables", m.variables.length); set("history", histCount());
  }
  function paintPanelFrame() {
    panel.dataset.open = String(PANEL.open);
    if (ptabs.value !== PANEL.tab) ptabs.setValue(PANEL.tab);
    if (!PANEL.open) panel.dataset.wide = "false";
  }
  function setPanel(open, tab) {
    const was = PANEL.open, wasTab = PANEL.tab;
    PANEL.open = !!open;
    if (tab) PANEL.tab = tab;
    savePanel();
    paintPanelFrame();
    if (PANEL.open && (!was || wasTab !== PANEL.tab || !panelCur)) {
      renderPanel();
      if (!was && KF.lastInput() !== "keyboard" && !KF.reducedMotion()) { pbox.classList.remove("is-entering"); void pbox.offsetWidth; pbox.classList.add("is-entering"); }
    }
    if (!PANEL.open) { unmountPanel(); if (panel.contains(document.activeElement)) { const f = root.querySelector(".ed-popen"); f && f.focus(); } }
    if (PANEL.open && !was && KF.lastInput() === "keyboard") requestAnimationFrame(() => { const t = ptabs.querySelector('[aria-selected="true"]'); t && t.focus(); });
    syncUrl();
    if (V.updateMinimap) requestAnimationFrame(() => V && V.updateMinimap && V.updateMinimap());
  }
  function renderPanelIf(tab) { if (PANEL.open && PANEL.tab === tab) renderPanel(); }
  function unmountPanel() { if (panelCur && panelCur.cleanup) { try { panelCur.cleanup(); } catch (e) { console.error(e); } } panelCur = null; pbody.innerHTML = ""; panel.dataset.wide = "false"; }
  function renderPanel() {
    if (!PANEL.open) return;
    const keep = pbody.querySelector(".pn-scroll");
    const st = keep ? keep.scrollTop : 0, sameTab = panelCur && panelCur.tab === PANEL.tab;
    unmountPanel();
    pbody.dataset.tab = PANEL.tab;
    panelCur = Object.assign({ tab: PANEL.tab }, PANEL_MOUNT[PANEL.tab](pbody) || {});
    if (sameTab) { const sc = pbody.querySelector(".pn-scroll"); if (sc) sc.scrollTop = st; }
    paintCounts();
  }
  const PANEL_MOUNT = {
    properties: (host) => mountProperties(host),
    triggers: (host) => mountTriggers(host, m, panelCtx),
    variables: (host) => mountVariables(host, m, panelCtx),
    history: (host) => {
      if (!KF.macroHistory) { host.appendChild(KF.empty({ icon: "history", title: "History unavailable" })); return {}; }
      const r = KF.macroHistory.mount(host, m, { makeAction, compact: true,
        beforeChange: (label) => checkpoint(label),
        onChange: () => { refresh(null, { keepPanel: true }); paintCounts(); },
        onWide: (w) => { panel.dataset.wide = String(!!w); if (V.updateMinimap) requestAnimationFrame(V.updateMinimap); } });
      return { cleanup: r.cleanup, createSnapshot: r.createSnapshot };
    },
  };
  const panelCtx = { paintCounts: () => { paintCounts(); paintCtx(); }, tab: () => PANEL.tab, revealAction: (id) => { select(id, { reveal: true }); } };
  function snapshot() {
    setPanel(true, "history");
    if (panelCur && panelCur.createSnapshot) panelCur.createSnapshot();
  }

  /* Properties tab */
  function mountProperties(host) {
    const sc = h("div.pn-scroll.scroll"), col = h("div.pn-col");
    sc.appendChild(col); host.appendChild(sc);
    const ids = selIds();
    if (ids.length > 1) {
      col.appendChild(h("div.pp-head", null, h("span.pp-multi.t-num", null, String(ids.length)), h("div.pp-t", null, h("b", null, "Actions selected"), h("span", null, "Changes apply to all of them"))));
      const lst = h("div.pp-mlist");
      ids.slice(0, 12).forEach((id) => { const a = locate(m.actions, id).action, meta = KF.actionMeta(a.type); lst.appendChild(h("button.pp-mrow", { type: "button", dataset: { cat: meta.category }, onClick: () => select(id, { reveal: true }) }, h("span.cat-dot"), h("span.t-trunc", null, meta.name), h("span.pp-msum.t-trunc", null, desc(a)))); });
      if (ids.length > 12) lst.appendChild(h("span.pp-more", null, `and ${ids.length - 12} more`));
      col.append(lst, h("div.pp-foot", null,
        KF.btn("Duplicate", { size: "sm", icon: "copy", onClick: () => duplicateIds() }),
        KF.btn("Disable", { size: "sm", icon: "eye-off", onClick: () => toggleDisabled() }),
        h("span.grow"),
        KF.btn("Delete", { size: "sm", icon: "trash", variant: "danger", onClick: () => deleteIds() })));
      return {};
    }
    const loc = ids.length === 1 && locate(m.actions, ids[0]);
    if (loc) {
      const a = loc.action, meta = KF.actionMeta(a.type), num = numbering(m);
      col.appendChild(h("div.pp-head", { dataset: { cat: meta.category } },
        h("span", { html: KF.catIcon(meta.category, { size: "lg" }) }),
        h("div.pp-t", null, h("b.t-trunc", null, meta.name), h("span.pp-sub", null, h("span", { html: KF.catChip(meta.category) }), h("span.t-num", null, `Step ${num[a.id]}`), a.disabled ? h("span.badge", null, "Disabled") : null, L.bps.has(a.id) ? h("span.badge.badge-danger", null, "Breakpoint") : null))));
      if (a.disabled) col.appendChild(h("p.pp-note", null, KF.iconEl("eye-off", { size: 12 }), h("span", null, "Disabled: the run skips this step. "), h("button.pp-link", { type: "button", onClick: () => toggleDisabled([a.id]) }, "Enable")));
      const cfg = configPanel(a, () => syncAction(a, "panel"));
      cfg.classList.add("pp-config");
      col.appendChild(h("div.pp-sec", null, h("span.pp-label", null, "Options"), cfg));
      if (isContainer(a)) {
        const slots = SLOTS[a.type];
        col.appendChild(h("div.pp-sec", null, h("span.pp-label", null, "Contains"),
          h("div.pp-slots", null, slots.map(([s, label]) => h("span.pp-slot", null, h("span.pp-slot-l", null, a.type === "switch_case" ? "Cases" : label), h("span.t-num", null, `${KF.countActions({ actions: a[s] || [] })} actions`))))));
      }
      col.appendChild(h("div.pp-foot", null,
        KF.btn(L.bps.has(a.id) ? "Breakpoint on" : "Breakpoint", { size: "sm", icon: "breakpoint", pressed: L.bps.has(a.id), onClick: () => toggleBp(a.id) }),
        KF.btn(a.disabled ? "Enable" : "Disable", { size: "sm", icon: "eye-off", onClick: () => toggleDisabled([a.id]) }),
        h("span.grow"),
        KF.btn("", { size: "sm", icon: "copy", tip: "Duplicate", kbd: "Ctrl+D", onClick: () => duplicateIds([a.id]) }),
        KF.btn("", { size: "sm", icon: "trash", variant: "danger", tip: "Delete", kbd: "Del", onClick: () => deleteIds([a.id]) })));
      return {};
    }
    // nothing selected: the macro itself
    const g = KF.group(m.groupId);
    const nm = h("input.input.input-sm.pp-name", { value: m.name, "aria-label": "Name", spellcheck: "false" });
    nm.addEventListener("input", () => { m.name = nm.value; name.value = nm.value; sizeName(); m.updatedAt = Date.now(); });
    const ds = h("textarea.textarea.pp-desc", { rows: "3", "aria-label": "Description", placeholder: "What does this macro do?" });
    ds.value = m.description || "";
    ds.addEventListener("input", () => (m.description = ds.value));
    const gsel = KF.select({ options: D.groups.map((x) => ({ value: x.id, label: x.name, icon: x.icon })), value: m.groupId, size: "sm", ariaLabel: "Group", onChange: (v) => { m.groupId = v; paintGroup(); } });
    const field = (label, ctl) => h("label.pp-f", null, h("span.pp-flabel", null, label), ctl);
    const stat = (k, v) => h("div.pp-stat", null, h("span.pp-stat-k", null, k), h("span.pp-stat-v.t-num", null, v));
    col.append(
      h("div.pp-head", null, h("span.pp-mark", { html: KF.icon("zap", { size: 16 }) }), h("div.pp-t", null, h("b", null, "Macro"), h("span", null, "Nothing selected · select an action to edit it"))),
      h("div.pp-sec", null, field("Name", nm), field("Group", gsel), field("Description", ds),
        h("div.pp-switches", null,
          KF.switch({ checked: m.enabled, size: "sm", label: "Enabled", onChange: (v) => { m.enabled = v; const sb = en.querySelector(".switch"); if (sb && sb.setChecked) sb.setChecked(v, true); en.lastChild.textContent = v ? "Enabled" : "Off"; } }),
          KF.switch({ checked: !!m.favorite, size: "sm", label: "Pinned in the library", onChange: (v) => setFavorite(m, v) }))),
      h("div.pp-sec", null, h("span.pp-label", null, "Runs"),
        h("div.pp-stats", null,
          stat("Runs", KF.fmt.num(m.runCount || 0)), stat("Success", KF.fmt.pct(m.successRate == null ? 1 : m.successRate, 0)),
          stat("Average", m.avgMs ? KF.fmt.ms(m.avgMs) : "—"), stat("Last run", m.lastRun ? KF.fmt.ago(m.lastRun) : "Never"))),
      h("p.pp-hint", null, "Edited ", KF.fmt.ago(m.updatedAt || Date.now()), g ? ` · in ${g.name}` : ""));
    return {};
  }

  /* ---------------- centre ---------------- */
  const center = h("div.ed-center");
  let viewCur = null;
  function mountView() {
    if (viewCur && viewCur.cleanup) { try { viewCur.cleanup(); } catch (e) { console.error(e); } }
    ["paintEdges", "revealNode", "renderList", "hitTest", "paintDrop", "canvasDrop", "canvasHover", "updateMinimap", "fitGraph", "paintMini", "zoom"].forEach((k) => (V[k] = null));
    center.innerHTML = "";
    center.dataset.view = L.view; root.dataset.view = L.view;
    viewCur = (L.view === "graph" ? mountGraph(center, m, viewCtx) : mountList(center, m, viewCtx)) || {};
    paintSel({ keepPanel: true });
    paintRun();
  }
  function setView(v) {
    if (v !== "list" && v !== "graph") return;
    if (v === L.view) { viewSeg.setValue(v); return; }
    L.view = v;
    viewSeg.setValue(v);
    KF.closePopovers();
    mountView();
    syncUrl();
    if (L.sel) requestAnimationFrame(() => revealAction(L.sel));
  }
  function refresh(focusId, o) {
    o = o || {};
    if (!root.isConnected) return;
    if (L.view === "list" && V.renderList) V.renderList(focusId, { focus: o.focus });
    else if (V.rebuildGraph) { V.rebuildGraph(); if (o.focus && focusId) focusAction(focusId); }
    paintSel({ keepPanel: o.keepPanel });
    paintCounts();
  }
  const viewCtx = { m, live, select, toggleMulti, selectRange, toggleExpand, toggleBp, toggleDisabled, insertAt, addAction, duplicateIds, deleteIds, moveBy, moveTo, syncAction,
    openPanelProps: () => { setPanel(true, "properties"); requestAnimationFrame(() => { const f = pbody.querySelector(".pp-config input, .pp-config textarea, .pp-config button"); f && f.focus(); }); },
    paintZoom: (z) => { paintStatus(z); } };

  /* ---------------- status bar ---------------- */
  const status = h("footer.ed-status", { role: "status" });
  let zoomNow = null;
  function paintStatus(z) {
    if (z != null) zoomNow = z;
    status.innerHTML = "";
    const n = KF.countActions(m), ids = selIds();
    const one = ids.length === 1 && locate(m.actions, ids[0]);
    const run = D.runs.find((r) => r.macroId === m.id);
    const running = S.running && S.running.macro.id === m.id;
    const eng = running ? ["accent dot-pulse", "Running"] : KF.state.triggersPaused ? ["warning", "Triggers paused"] : ["success", `Engine connected · ${D.engine.armedTriggers} armed`];
    const item = (icon, ...kids) => h("span.ed-st", null, icon ? KF.iconEl(icon, { size: 12 }) : null, ...kids);
    put(status,
      item("list", h("span.t-num", null, `${n} action${n === 1 ? "" : "s"}`)),
      item("pointer", ids.length > 1 ? h("span.t-num", null, `${ids.length} selected`) : one ? h("span.t-trunc", null, `Step ${numbering(m)[one.action.id]} · ${actionName(one.action)}`) : h("span.t-faint", null, "No selection")),
      item("clock", m.lastRun ? h("span", null, "Last run ", KF.fmt.ago(m.lastRun), run ? h("span", { class: "ed-st-run is-" + run.status }, " · " + (run.status === "success" ? "ok" : run.status)) : null) : h("span.t-faint", null, "Never run")),
      L.dbg ? item("bug", h("span.ed-st-dbg", null, L.dbg.state === "finished" ? "Debug finished" : `Debugging · step ${L.dbg.step}/${L.dbg.total}`)) : null,
      h("span.grow"),
      h("span.ed-st", null, h("span", { class: "dot dot-" + eng[0] }), eng[1]),
      L.view === "graph" && zoomNow != null ? h("span.ed-st.t-num", null, KF.iconEl("zoom-in", { size: 12 }), Math.round(zoomNow * 100) + "%") : null,
      h("span.ed-st", null, KF.iconEl(L.view === "graph" ? "workflow" : "list", { size: 12 }), L.view === "graph" ? "Graph" : "List"));
  }
  V.paintStatus = () => paintStatus();
  V.paintSide = () => { if (PANEL.open && PANEL.tab === "variables") renderPanel(); paintStatus(); };

  /* ---------------- assemble ---------------- */
  const main = h("div.ed-main", null, strip, center, panel);
  root.append(top, ctxBar, dbgBar, main, status, live);

  function syncUrl() {
    const p = "#/macros/" + m.id + (L.view === "graph" ? "/graph" : PANEL.open && PANEL.tab !== "properties" ? "/" + PANEL.tab : "");
    try { if (location.hash !== p) history.replaceState(null, "", p); } catch (e) { /* file:// quirks */ }
  }

  /* ---------------- run events ---------------- */
  const offs = [
    KF.on("run:start", (e) => { if (e.macro.id === m.id) { L.status = {}; paintRun(); } }),
    KF.on("run:step", (e) => { if (e.macro.id !== m.id) return; L.status[e.action.id] = e.action.disabled || isInsideDisabled(e.action.id) ? "skipped" : e.status; paintRun(); if (e.status === "running") revealAction(e.action.id); }),
    KF.on("run:done", (e) => { if (e.macro.id !== m.id) return; paintRun(); setTimeout(() => { if (V && V.root === root && !S.running && !L.dbg) { L.status = {}; paintRun(); } }, 2600); }),
    KF.on("triggers:pause", () => paintStatus()),
  ];
  function isInsideDisabled(id) { let p = locate(m.actions, id); while (p && p.parent) { if (p.parent.disabled) return true; p = locate(m.actions, p.parent.id); } return false; }

  /* ---------------- keyboard ---------------- */
  const onKey = (e) => {
    const t = e.target, typing = isTyping(t);
    const mod = e.ctrlKey || e.metaKey;
    if (document.querySelector(".dialog-backdrop")) return;
    const inPop = t.closest && t.closest(".popover");
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (mod && e.key === "Enter") { e.preventDefault(); startRun(); return; }
    if (e.key === "F5" && e.shiftKey) { if (L.dbg) { e.preventDefault(); stopDebug(); } return; }
    if (e.key === "F5") { e.preventDefault(); if (L.dbg) dbgContinue(); else toggleDebug(); return; }
    if (e.key === "F10" && !e.shiftKey && L.dbg) { e.preventDefault(); dbgStep(); return; }
    if (mod && e.key === ".") { e.preventDefault(); setPanel(!PANEL.open); return; }
    if (mod && e.shiftKey && k === "s") { e.preventDefault(); snapshot(); return; }
    if (mod && !e.shiftKey && k === "e") { e.preventDefault(); exportMacro(m); return; }
    if (mod && !e.shiftKey && k === "n") { e.preventDefault(); newMacro(m.groupId); return; }
    if (e.altKey && !mod && !e.shiftKey) {
      const mk = { f: "file", e: "edit", a: "action", r: "run", v: "view" }[k];
      if (mk && !inPop) { e.preventDefault(); menubar.open(mk); return; }
      if (k === "1" || k === "2") { e.preventDefault(); setView(k === "1" ? "list" : "graph"); return; }
    }
    if (typing || inPop) return;
    if (mod && !e.shiftKey && k === "z") { e.preventDefault(); undo(); return; }
    if (mod && (k === "y" || (e.shiftKey && k === "z"))) { e.preventDefault(); redo(); return; }
    if (mod && k === "c" && !String(window.getSelection())) { if (selIds().length) { e.preventDefault(); copySel(); } return; }
    if (mod && k === "v") { if (L.clip) { e.preventDefault(); paste(); } return; }
    if (mod && k === "a") { e.preventDefault(); selectAll(); return; }
    if (mod && k === "d") { if (selIds().length) { e.preventDefault(); duplicateIds(); } return; }
    if (mod && e.key === "/") { if (selIds().length) { e.preventDefault(); toggleDisabled(); } return; }
    if (mod || e.altKey && !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { if (L.multi.size === 1 && L.sel) { e.preventDefault(); moveBy(L.sel, e.key === "ArrowUp" ? -1 : 1); } return; }
    if (e.key === "Escape") { if (L.multi.size) { e.preventDefault(); select(null); announce("Selection cleared"); } return; }
    if ((e.key === "Delete" || e.key === "Backspace") && selIds().length && !(t.closest && t.closest(".al-head, .gv-node"))) { e.preventDefault(); deleteIds(); return; }
    if (e.key === "F9" && L.multi.size === 1) { e.preventDefault(); toggleBp(L.sel); return; }
    if (k === "a" && !(t.closest && t.closest(".al-head"))) { e.preventDefault(); openPicker(searchBtn, (tp) => addAction(tp), "right-start"); return; }
  };
  document.addEventListener("keydown", onKey);

  paintHead();
  paintPanelFrame();
  if (PANEL.open) renderPanel();
  mountView();
  paintDebugBar(dbgBar);
  paintStatus();
  syncUrl();
  if (L.focusName) { L.focusName = false; requestAnimationFrame(() => { name.focus(); name.select(); }); }
  else if (L.sel) requestAnimationFrame(() => revealAction(L.sel));
  return () => {
    offs.forEach((o) => o());
    document.removeEventListener("keydown", onKey);
    if (viewCur && viewCur.cleanup) { try { viewCur.cleanup(); } catch (e) { console.error(e); } }
    unmountPanel();
    stopDebug(true);
    document.body.classList.remove("mc-dragging");
    KF.$$(".al-ghost, .gv-ghost").forEach((g) => g.remove());
    L.beforeEdit = null;
    V = null;
  };
}
const editorTitle = (p) => { const m = KF.macro(p.id); return m ? m.name : "Macro"; };
const ED_OPTS = { title: editorTitle, nav: "/macros", layout: LAYOUT, back: false };
KF.route("/macros/:id/graph", (view, p) => editorRoute(view, { id: p.id, tab: "graph" }), ED_OPTS);
KF.route("/macros/:id/:tab", (view, p) => editorRoute(view, p), ED_OPTS);
KF.route("/macros/:id", (view, p) => editorRoute(view, p), ED_OPTS);

function paintDebugBar(bar) {
  const d = L.dbg;
  bar.innerHTML = "";
  bar.dataset.open = d ? "true" : "false";
  if (!d) return;
  const label = d.state === "finished" ? "Finished" : d.state === "running" ? "Running…" : "Paused";
  const append = (...xs) => xs.forEach((x) => x && bar.appendChild(x));
  append(
    h("span", { class: "mc-dbg-state", "data-state": d.state }, h("span", { class: "dot " + (d.state === "finished" ? "dot-success" : d.state === "running" ? "dot-accent dot-pulse" : "dot-warning") }), label),
    h("span.mc-dbg-step", null, d.state === "finished" ? `${d.step} steps` : h("span", null, "Step ", h("b", null, String(d.step)), ` of ${d.total}`), d.cur ? h("span.mc-dbg-cur.t-trunc", null, "· " + actionName(d.cur)) : null),
    h("span.grow"),
    KF.btn("Step", { icon: "step-over", size: "sm", tip: "Step over", kbd: "F10", disabled: d.state !== "paused", onClick: dbgStep }),
    KF.btn(d.state === "running" ? "Pause" : "Continue", { icon: d.state === "running" ? "pause" : "skip-forward", size: "sm", tip: d.state === "running" ? "Pause" : "Continue to next breakpoint", kbd: "F5", disabled: d.state === "finished", onClick: dbgContinue }),
    d.state === "finished" ? KF.btn("Restart", { icon: "refresh", size: "sm", onClick: startDebug }) : null,
    KF.btn("Stop", { icon: "stop", size: "sm", variant: "danger", tip: "Stop debugging", kbd: "Shift+F5", onClick: () => stopDebug() }));
}

/* ------------------------------------------------------------------ */
/* Centre: the action list                                             */
/* ------------------------------------------------------------------ */
function mountList(host, m, ctx) {
  const scroller = h("div.ed-ascroll.scroll");
  const col = h("div.ed-acol");
  const drop = h("div.al-dropline", { "aria-hidden": "true" });
  scroller.append(col, drop);
  host.appendChild(scroller);

  function render(focusId, o) {
    o = o || {};
    col.innerHTML = "";
    const num = numbering(m);
    const rootList = buildList(m.actions, "root", null, num);
    rootList.classList.add("al-root");
    col.appendChild(rootList);
    if (!m.actions.length) col.appendChild(h("div.mc-aempty", null, h("span.mc-aempty-art", { html: KF.icon("zap") }), h("b", null, "No actions yet"), h("span", null, "Pick a category on the left, or record one with F9.")));
    const addBig = h("button.mc-addbig", { type: "button", "aria-haspopup": "dialog" }, KF.iconEl("plus"), h("span", null, "Add action"), h("span.mc-addbig-k", { html: KF.kbd("A") }));
    addBig.addEventListener("click", () => openPicker(addBig, (type) => ctx.insertAt("root", null, m.actions.length, type), "top-start"));
    col.appendChild(addBig);
    if (focusId) {
      const f = col.querySelector(`.al-item[data-id="${focusId}"] > .al-card .al-head`);
      if (f) { if (o.focus !== false) f.focus({ preventScroll: true }); f.closest(".al-card").scrollIntoView({ block: "nearest" }); }
    }
    if (o.animateConfig && focusId) { const cfg = col.querySelector(`.al-item[data-id="${focusId}"] > .al-card > .mc-config`); if (cfg) cfg.classList.add("is-entering"); }
    paintRun();
  }
  function buildList(list, parentId, slot, num) {
    const el = h("div.al-list", { role: parentId === "root" ? "tree" : "group", "aria-label": parentId === "root" ? "Actions" : null, "aria-multiselectable": parentId === "root" ? "true" : null, dataset: { parent: parentId, slot: slot || "" } });
    list.forEach((a) => el.appendChild(buildItem(a, num)));
    return el;
  }
  function buildItem(a, num) {
    const meta = KF.actionMeta(a.type);
    const open = L.expanded.has(a.id);
    const sel = L.multi.has(a.id);
    const item = h("div", { class: "al-item" + (isContainer(a) ? " is-container" : "") + (L.fresh === a.id ? " is-fresh" : "") + (sel ? " is-selected" : "") + (a.disabled ? " is-disabled" : ""), dataset: sel ? { id: a.id, cat: meta.category, selected: "true" } : { id: a.id, cat: meta.category }, role: "none" });
    const summary = desc(a);
    const sumEl = h("span.al-sum.t-trunc", null, summary || meta.description || "");
    const bp = h("button", { type: "button", class: "al-num", "aria-pressed": String(L.bps.has(a.id)), "aria-label": `Breakpoint on step ${num[a.id]}`, "data-tip": L.bps.has(a.id) ? "Remove breakpoint" : "Add breakpoint", "data-tip-kbd": "F9", tabindex: "-1" }, h("span.al-num-n", null, String(num[a.id])));
    bp.addEventListener("click", (e) => { e.stopPropagation(); ctx.toggleBp(a.id); });
    const tools = h("span.al-tools", null,
      iconBtn("copy", "Duplicate", (e) => { e.stopPropagation(); ctx.duplicateIds([a.id]); }, { kbd: "Ctrl+D", class: "al-tool" }),
      iconBtn("trash", "Delete", (e) => { e.stopPropagation(); ctx.deleteIds([a.id]); }, { kbd: "Del", class: "al-tool" }));
    const moreB = iconBtn("more", "More", (e) => { e.stopPropagation(); actionMenu(moreB, a); }, { class: "al-tool" });
    tools.appendChild(moreB);
    const chev = h("button.al-chev", { type: "button", tabindex: "-1", "aria-label": open ? "Hide options" : "Show options here", "data-tip": open ? "Hide options" : "Show options here", "data-tip-kbd": "Enter", html: KF.icon("chevron-down", { size: 14 }) });
    chev.addEventListener("click", (e) => { e.stopPropagation(); ctx.select(a.id); ctx.toggleExpand(a.id); });
    const head = h("div.al-head", { tabindex: "-1", role: "treeitem", "aria-selected": String(sel), "aria-expanded": String(open), "aria-label": `${meta.name}${summary ? ": " + summary : ""}${a.disabled ? ". Disabled" : ""}` },
      h("span.al-grip", { "aria-hidden": "true", "data-tip": "Drag to reorder · Alt+↑↓", html: KF.icon("grip", { size: 14 }) }),
      bp,
      h("span", { html: KF.catIcon(meta.category) }),
      h("span.al-text", null, h("span.al-name", null, meta.name, a.disabled ? h("span.al-off", null, "Disabled") : null), sumEl),
      h("span.al-state", { "aria-hidden": "true", html: '<i class="st-spin"></i>' + KF.icon("check", { size: 12, class: "st-ok" }) + KF.icon("x", { size: 12, class: "st-err" }) + KF.icon("pause", { size: 11, class: "st-pz" }) + KF.icon("skip-forward", { size: 11, class: "st-skip" }) }),
      tools,
      chev);
    const card = h("div.al-card", null, h("span.al-stripe", { "aria-hidden": "true" }), head);
    if (open) card.appendChild(configPanel(a, () => ctx.syncAction(a, "inline")));
    item.appendChild(card);
    if (isContainer(a)) {
      const lanes = h("div.al-lanes");
      const slots = SLOTS[a.type];
      slots.forEach(([s, label], si) => {
        if (!a[s]) a[s] = [];
        const laneLabel = a.type === "switch_case" ? "Cases" : label;
        const lane = h("div.al-lane", { dataset: { slot: s } },
          h("div.al-lane-head", null,
            h("span.al-lane-tag", null, laneLabel),
            slots.length > 1 ? h("span.al-lane-taken", { dataset: { owner: a.id, label } }) : null,
            a[s].length ? null : h("span.al-lane-empty", null, "empty")),
          buildList(a[s], a.id, s, num));
        const add = h("button.al-lane-add", { type: "button", "aria-haspopup": "dialog", "aria-label": `Add action to ${laneLabel}` }, KF.iconEl("plus", { size: 12 }), h("span", null, "Add to " + laneLabel.toLowerCase()));
        add.addEventListener("click", () => openPicker(add, (type) => ctx.insertAt(a.id, s, a[s].length, type)));
        lane.appendChild(add);
        lanes.appendChild(lane);
        if (si < slots.length - 1) lanes.appendChild(h("div.al-lane-sep", { "aria-hidden": "true" }));
      });
      item.appendChild(lanes);
      if (LOOPS.has(a.type)) item.appendChild(h("div.al-loopfoot", { "aria-hidden": "true" }, KF.iconEl("repeat", { size: 11 }), h("span", null, "End " + meta.name.toLowerCase())));
    }
    head.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (V.dragMoved) return;
      if (e.ctrlKey || e.metaKey) ctx.toggleMulti(a.id);
      else if (e.shiftKey) ctx.selectRange(a.id);
      else ctx.select(a.id);
    });
    head.addEventListener("dblclick", (e) => { if (e.target.closest("button")) return; ctx.toggleExpand(a.id); });
    head.addEventListener("focus", () => { if (KF.lastInput() === "keyboard" && !L.multi.has(a.id)) ctx.select(a.id); });
    head.addEventListener("keydown", (e) => headKey(e, a, head));
    head.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!L.multi.has(a.id)) ctx.select(a.id); actionMenu(head, a); });
    head.addEventListener("pointerdown", (e) => startDrag(e, a, item));
    return item;
  }
  function headKey(e, a, head) {
    const heads = KF.$$(".al-head", col);
    const i = heads.indexOf(head);
    const mod = e.ctrlKey || e.metaKey;
    const go = (j) => { const t = heads[KF.clamp(j, 0, heads.length - 1)]; if (!t) return; if (e.shiftKey) { t.focus(); ctx.selectRange(t.closest(".al-item").dataset.id); } else { t.focus(); ctx.select(t.closest(".al-item").dataset.id); } };
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); e.stopPropagation(); ctx.moveBy(a.id, e.key === "ArrowUp" ? -1 : 1); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); go(i + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(i - 1); }
    else if (e.key === "Home") { e.preventDefault(); go(0); }
    else if (e.key === "End") { e.preventDefault(); go(heads.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ctx.toggleExpand(a.id); }
    else if (e.key === "ArrowRight" && !L.expanded.has(a.id)) { e.preventDefault(); ctx.toggleExpand(a.id); }
    else if (e.key === "ArrowLeft" && L.expanded.has(a.id)) { e.preventDefault(); ctx.toggleExpand(a.id); }
    else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); ctx.deleteIds(L.multi.has(a.id) ? null : [a.id]); }
    else if (e.key === "F9") { e.preventDefault(); e.stopPropagation(); ctx.toggleBp(a.id); }
    else if ((e.key === "a" || e.key === "A") && !mod && !e.altKey) { e.preventDefault(); e.stopPropagation(); const loc = locate(m.actions, a.id); openPicker(head, (type) => ctx.insertAt(loc.parent ? loc.parent.id : "root", loc.slot, loc.index + 1, type)); }
    else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") { e.preventDefault(); actionMenu(head, a); }
  }
  function actionMenu(anchor, a) {
    const loc = locate(m.actions, a.id);
    KF.menu(anchor, [
      { label: "Insert action below…", icon: "plus", kbd: "A", onSelect: () => openPicker(anchor, (type) => ctx.insertAt(loc.parent ? loc.parent.id : "root", loc.slot, loc.index + 1, type)) },
      { label: "Edit in panel", icon: "sidebar", onSelect: () => { ctx.select(a.id); ctx.openPanelProps(); } },
      { label: L.expanded.has(a.id) ? "Hide options here" : "Show options here", icon: "sliders", kbd: "Enter", onSelect: () => ctx.toggleExpand(a.id) },
      { label: "Duplicate", icon: "copy", kbd: "Ctrl+D", onSelect: () => ctx.duplicateIds([a.id]) },
      { sep: true },
      { label: "Move up", icon: "arrow-up", kbd: "Alt+Up", disabled: loc.index === 0, onSelect: () => ctx.moveBy(a.id, -1) },
      { label: "Move down", icon: "arrow-down", kbd: "Alt+Down", disabled: loc.index === loc.list.length - 1, onSelect: () => ctx.moveBy(a.id, 1) },
      { label: L.bps.has(a.id) ? "Remove breakpoint" : "Add breakpoint", icon: "breakpoint", kbd: "F9", onSelect: () => ctx.toggleBp(a.id) },
      { label: a.disabled ? "Enable" : "Disable", icon: "eye-off", kbd: "Ctrl+/", onSelect: () => ctx.toggleDisabled([a.id]) },
      { sep: true },
      { label: "Delete", icon: "trash", danger: true, kbd: "Del", onSelect: () => ctx.deleteIds([a.id]) },
    ], { width: 236, placement: "bottom-end" });
  }

  /* ---- drag to reorder ---- */
  function startDrag(e, a, item) {
    if (e.button !== 0 || e.target.closest("button, input, textarea, select, .mc-config")) return;
    if (S.running || (L.dbg && L.dbg.state === "running")) return;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, target = null, raf = 0, lastY = sy, lastX = sx;
    V.dragMoved = false;
    const card = item.querySelector(".al-card");
    const onMove = (ev) => {
      lastX = ev.clientX; lastY = ev.clientY;
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return;
        V.dragMoved = true;
        const r = card.getBoundingClientRect();
        ghost = h("div.scr-macros.al-ghost", { "aria-hidden": "true", style: { width: r.width + "px", left: r.left + "px", top: r.top + "px" } }, card.cloneNode(true));
        document.body.appendChild(ghost);
        item.classList.add("is-drag-source");
        document.body.classList.add("mc-dragging");
      }
      ghost.style.transform = `translate(${lastX - sx}px, ${lastY - sy}px)`;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; target = hitTest(lastX, lastY, a.id); paintDrop(target); autoScroll(lastY); });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      cancelAnimationFrame(raf);
      if (!ghost) return;
      ghost.remove();
      item.classList.remove("is-drag-source");
      document.body.classList.remove("mc-dragging");
      drop.dataset.on = "false";
      setTimeout(() => { if (V) V.dragMoved = false; }, 0);
      if (target) ctx.moveTo(a.id, target.parentId, target.slot, target.index);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }
  function hitTest(x, y, dragId) {
    const sr = col.getBoundingClientRect();
    if (x < sr.left - 60 || x > sr.right + 60) return null;
    const lists = KF.$$(".al-list", col).filter((l) => !dragId || !l.closest(`.al-item[data-id="${dragId}"]`));
    let best = null;
    lists.forEach((l) => {
      const host2 = l.parentNode.classList.contains("al-lane") ? l.parentNode : l;
      const r = host2.getBoundingClientRect();
      const pad = l.classList.contains("al-root") ? 400 : 0;
      if (y >= r.top - (pad ? 40 : 2) && y <= r.bottom + pad && x >= r.left - 8 && x <= r.right + 8) {
        const depth = KF.$$(".al-list", col).filter((o) => o.contains(l)).length;
        if (!best || depth > best.depth) best = { l, depth };
      }
    });
    if (!best) return null;
    const l = best.l;
    const items = [...l.children].filter((c) => c.classList.contains("al-item") && c.dataset.id !== dragId);
    let index = items.length, lineY;
    for (let i = 0; i < items.length; i++) {
      const hr = items[i].querySelector(".al-head").getBoundingClientRect();
      if (y < hr.top + hr.height / 2) { index = i; break; }
    }
    if (items.length === 0) { const r = l.getBoundingClientRect(); lineY = r.top + 2; }
    else if (index < items.length) lineY = items[index].getBoundingClientRect().top - 3;
    else lineY = items[items.length - 1].getBoundingClientRect().bottom + 3;
    const all = [...l.children].filter((c) => c.classList.contains("al-item"));
    const realIndex = index < items.length ? all.indexOf(items[index]) : all.length;
    const lr = l.getBoundingClientRect();
    return { parentId: l.dataset.parent, slot: l.dataset.slot || null, index: realIndex, lineY, left: lr.left, width: lr.width };
  }
  function paintDrop(t) {
    if (!t) { drop.dataset.on = "false"; return; }
    const sr = scroller.getBoundingClientRect();
    drop.dataset.on = "true";
    drop.style.transform = `translate(${t.left - sr.left}px, ${t.lineY - sr.top + scroller.scrollTop}px)`;
    drop.style.width = t.width + "px";
  }
  function autoScroll(y) {
    const r = scroller.getBoundingClientRect();
    if (y < r.top + 40) scroller.scrollTop -= 12; else if (y > r.bottom - 40) scroller.scrollTop += 12;
  }

  V.renderList = render;
  V.hitTest = hitTest;
  V.paintDrop = paintDrop;
  render();
  return { cleanup: () => { document.body.classList.remove("mc-dragging"); KF.$$(".al-ghost").forEach((g) => g.remove()); } };
}

/* ------------------------------------------------------------------ */
/* Panel: Triggers                                                     */
/* ------------------------------------------------------------------ */
function mountTriggers(host, m, ctx) {
  const sc = h("div.pn-scroll.scroll");
  const col = h("div.pn-col");
  sc.appendChild(col);
  host.appendChild(sc);
  function draw(focusId) {
    col.innerHTML = "";
    col.appendChild(h("p.pn-intro", null, "Any enabled trigger starts this macro."));
    const list = h("div.tr-list");
    m.triggers.forEach((t) => list.appendChild(card(t)));
    if (!m.triggers.length) list.appendChild(h("div.tr-empty", null, KF.empty({ icon: "zap", title: "No trigger yet", description: "Without a trigger the macro runs only from Run, the test window or another macro." })));
    col.appendChild(list);
    const add = h("button.mc-addbig.is-sm", { type: "button", "aria-haspopup": "menu" }, KF.iconEl("plus"), h("span", null, "Add trigger"));
    add.addEventListener("click", () => KF.menu(add, [{ heading: "Add trigger" }].concat(KF.triggerTypes.map((tt) => ({ label: tt.label, icon: tt.icon, onSelect: () => {
      const t = { id: KF.uid("t"), type: tt.type, enabled: true, config: triggerDefaults(tt.type) };
      m.triggers.push(t); ctx.paintCounts(); draw(t.id);
    } }))), { width: 240, placement: "bottom-start" }));
    col.appendChild(add);
    col.appendChild(scope());
    if (focusId) { const c = col.querySelector(`[data-tid="${focusId}"]`); if (c) { c.scrollIntoView({ block: "nearest" }); const f = c.querySelector(".tr-fields input, .tr-fields button"); f && f.focus({ preventScroll: true }); if (KF.lastInput() !== "keyboard") c.classList.add("is-fresh"); } }
  }
  function card(t) {
    const tt = KF.triggerType(t.type);
    const c = h("div.card.tr-card", { "data-off": t.enabled ? null : "true", dataset: { tid: t.id } });
    const typeSel = KF.select({ options: KF.triggerTypes.map((x) => ({ value: x.type, label: x.label, icon: x.icon })), value: t.type, size: "sm", ariaLabel: "Trigger type",
      onChange: (v) => { t.type = v; t.config = triggerDefaults(v); draw(t.id); } });
    const sw = KF.switch({ checked: t.enabled, size: "sm", ariaLabel: `${tt.label} trigger enabled`, onChange: (v) => { t.enabled = v; c.dataset.off = v ? "" : "true"; ctx.paintCounts(); } });
    const rm = KF.btn("", { icon: "trash", size: "sm", variant: "ghost", tip: "Remove trigger", onClick: () => {
      const at = m.triggers.indexOf(t); if (at < 0) return;
      m.triggers.splice(at, 1); ctx.paintCounts(); draw();
      KF.toast({ title: `${tt.label} trigger removed`, duration: 5000, action: { label: "Undo", onClick: () => { m.triggers.splice(at, 0, t); if (V && V.m === m) { ctx.paintCounts(); if (ctx.tab() === "triggers" && col.isConnected) draw(t.id); } } } });
    } });
    c.append(
      h("div.tr-head", null, h("span.tr-icon", { html: KF.icon(tt.icon) }), typeSel, h("span.grow"), sw, rm),
      h("p.tr-desc", null, tt.description),
      h("div.tr-body", null, triggerFields(m, t, () => draw(t.id))));
    return c;
  }
  function scope() {
    const s = m.appScope || (m.appScope = { mode: "all", apps: [] });
    const box = h("section.pn-block", { "aria-label": "Where it runs" });
    const draw2 = () => {
      box.innerHTML = "";
      box.appendChild(h("div.pn-bhead", null, h("h3.pn-h3", null, "Where it runs"), h("p.pn-sub", null, "Limit the triggers to certain applications.")));
      box.appendChild(KF.segmented({ size: "sm", block: true, ariaLabel: "App scope", value: s.mode, options: [{ value: "all", label: "All apps" }, { value: "only", label: "Only in…" }, { value: "except", label: "Except…" }],
        onChange: (v) => { s.mode = v; draw2(); ctx.paintCounts(); } }));
      if (s.mode === "all") return;
      const apps = h("div.ed-apps");
      s.apps.forEach((a, i) => apps.appendChild(h("span.chip.ed-app", null, KF.iconEl("window", { size: 12 }), a,
        h("button.chip-x", { type: "button", "aria-label": `Remove ${a}`, onClick: () => { s.apps.splice(i, 1); draw2(); } }, KF.iconEl("x", { size: 10 })))));
      const inp = h("input.input.input-sm.ed-appin", { placeholder: "Add app, e.g. Code.exe", "aria-label": "Add application", spellcheck: "false" });
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && inp.value.trim()) { e.preventDefault(); s.apps.push(inp.value.trim()); draw2(); const f = box.querySelector(".ed-appin"); f && f.focus(); } });
      apps.appendChild(inp);
      box.appendChild(apps);
    };
    draw2();
    return box;
  }
  draw();
  return {};
}

/* ------------------------------------------------------------------ */
/* Panel: Variables (live values + breakpoints while debugging)        */
/* ------------------------------------------------------------------ */
const SYS_VARS = new Set(["ClipboardText", "FrontWindow", "ShortDate", "TEMP", "PWD", "JIRA_TOKEN"]);
function varUsage(m) {
  const uses = {};
  KF.walkActions(m.actions, (a) => {
    const names = new Set();
    const s = JSON.stringify(a.params || {});
    (s.match(/%([A-Za-z_]\w*)%/g) || []).forEach((x) => names.add(x.slice(1, -1)));
    ["variable", "dirVariable", "nameVariable", "extVariable"].forEach((k) => a.params && a.params[k] && names.add(a.params[k]));
    names.forEach((n) => (uses[n] = (uses[n] || 0) + 1));
  });
  return uses;
}
function mountVariables(host, m, ctx) {
  const sc = h("div.pn-scroll.scroll");
  const col = h("div.pn-col");
  sc.appendChild(col);
  host.appendChild(sc);
  function debugBlock(d) {
    const box = h("section.pn-dbg", { "aria-label": "Debugger" });
    if (d.cur) {
      const meta = KF.actionMeta(d.cur.type);
      box.appendChild(h("div.mc-insp-cur", { dataset: { cat: meta.category } },
        h("span.mc-side-label", null, d.state === "running" ? "Running" : "Paused at"),
        h("div.mc-insp-row", null, h("span", { html: KF.catIcon(meta.category, { size: "sm" }) }), h("span.mc-insp-name.t-trunc", null, actionName(d.cur))),
        desc(d.cur) ? h("code.mc-insp-sum", null, desc(d.cur)) : null));
    } else if (d.state === "finished") box.appendChild(h("p.pn-sub", null, `Finished after ${d.step} steps.`));
    box.appendChild(h("span.mc-side-label", null, "Live values"));
    const tbl = h("div.mc-insp", { role: "table", "aria-label": "Variable values" });
    Object.keys(d.vars).forEach((k) => {
      const ch = d.changed.has(k);
      tbl.appendChild(h("div", { class: "mc-insp-var" + (ch ? " is-changed" : ""), role: "row" },
        h("span.mc-insp-k", { role: "cell" }, k),
        h("span", { class: "mc-insp-v" + (d.vars[k] === "" ? " is-empty" : ""), role: "cell", title: d.vars[k] }, d.vars[k] === "" ? "empty" : d.vars[k])));
    });
    box.appendChild(tbl);
    const bp = [...L.bps].filter((id) => locate(m.actions, id));
    box.appendChild(h("span.mc-side-label", null, "Breakpoints"));
    box.appendChild(bp.length ? h("div.mc-bplist", null, bp.map((id) => { const a = locate(m.actions, id).action; return h("button.row.mc-bprow", { type: "button", onClick: () => ctx.revealAction(id) }, h("span.mc-bpdot"), h("span.row-title", null, actionName(a))); }))
      : h("p.mc-side-hint", null, "Click a step number to add one. Continue stops there."));
    return box;
  }
  function draw(focusName) {
    col.innerHTML = "";
    const d = L.dbg && L.dbg.macroId === m.id ? L.dbg : null;
    if (d) col.appendChild(debugBlock(d));
    const uses = varUsage(m);
    col.appendChild(h("div.pn-bhead", { class: d ? "pn-bhead is-sep" : "pn-bhead" }, h("h3.pn-h3", null, "Local variables"), h("p.pn-sub", null, "Live for one run. Use them as ", h("code.inline", null, "%name%"), ".")));
    const list = h("div.vr-plist", { role: "list", "aria-label": "Local variables" });
    m.variables.forEach((v, i) => {
      const val = h("input.input.input-sm.vr-val", { value: v.value, "aria-label": `Default value of ${v.name}`, spellcheck: "false", placeholder: "empty" });
      val.addEventListener("input", () => (v.value = val.value));
      const n = uses[v.name] || 0;
      list.appendChild(h("div.vr-prow", { role: "listitem", dataset: { name: v.name } },
        h("div.vr-ptop", null,
          h("span.vr-name", null, h("span.mc-pct", { "aria-hidden": "true" }, "%"), v.name, h("span.mc-pct", { "aria-hidden": "true" }, "%")),
          h("span.vr-uses.t-num", null, n ? `used ${n}×` : h("span.t-faint", null, "not used")),
          iconBtn("trash", `Remove ${v.name}`, () => {
            m.variables.splice(i, 1); ctx.paintCounts(); draw();
            KF.toast({ title: `Removed %${v.name}%`, duration: 4000, action: { label: "Undo", onClick: () => { m.variables.splice(i, 0, v); if (V && V.m === m) { ctx.paintCounts(); if (ctx.tab() === "variables" && col.isConnected) draw(v.name); } } } });
          })),
        val));
    });
    if (!m.variables.length) list.appendChild(h("p.pn-sub", null, "No local variables yet."));
    col.appendChild(list);
    const nn = h("input.input.input-sm.input-mono", { placeholder: "New variable", "aria-label": "New variable name", spellcheck: "false" });
    const addVar = (nm) => { nm = String(nm || "").replace(/[^\w]/g, ""); if (!nm) return; if (m.variables.some((x) => x.name === nm)) { KF.toast({ type: "warning", title: `%${nm}% already exists`, duration: 2000 }); return; } m.variables.push({ name: nm, value: "" }); ctx.paintCounts(); draw(nm); };
    nn.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addVar(nn.value); } });
    col.appendChild(h("div.vr-add", null, h("div.input-wrap.mc-varwrap", null, h("span.mc-pct", { "aria-hidden": "true" }, "%"), nn), KF.btn("Add", { size: "sm", icon: "plus", onClick: () => addVar(nn.value) })));

    const missing = Object.keys(uses).filter((n) => !m.variables.some((v) => v.name === n) && !SYS_VARS.has(n) && !D.variables.some((v) => v.name === n));
    if (missing.length) {
      col.appendChild(h("section.pn-block", null,
        h("div.pn-bhead", null, h("h3.pn-h3", null, "Used in actions, not defined"), h("p.pn-sub", null, "Click one to define it.")),
        h("div.mc-refs", null, missing.map((n) => h("button.chip.mc-ref", { type: "button", onClick: () => addVar(n) }, KF.iconEl("plus"), h("span", null, n), h("span.mc-ref-n", null, String(uses[n])))))));
    }
    const gOpen = !!L.globalsOpen;
    const gBtn = h("button.ed-disclose", { type: "button", "aria-expanded": String(gOpen) }, h("span.ed-disclose-chev", { html: KF.icon("chevron-right", { size: 14 }) }), h("span", null, "Global variables"), h("span.mc-count", null, String(D.variables.length)));
    gBtn.addEventListener("click", () => { L.globalsOpen = !L.globalsOpen; draw(); const b = col.querySelector(".ed-disclose"); b && b.focus({ preventScroll: true }); });
    const gs = h("section.pn-block.ed-globals", null, gBtn);
    if (gOpen) gs.appendChild(h("div.vr-glist", { role: "table", "aria-label": "Global variables" }, D.variables.map((v) => h("div.vr-grow", { role: "row" },
      h("span.vr-name", { role: "cell" }, v.name), h("span.vr-gval.t-trunc", { role: "cell" }, v.type === "secret" ? "••••••" : String(v.value)), h("span.badge", { role: "cell" }, v.type)))),
      h("p.pn-sub", null, "Shared by every macro · edit them in Settings."));
    col.appendChild(gs);
    if (focusName) { const r = col.querySelector(`.vr-prow[data-name="${CSS.escape(focusName)}"] .vr-val`); if (r) { r.focus({ preventScroll: true }); r.closest(".vr-prow").scrollIntoView({ block: "nearest" }); } }
  }
  draw();
  return {};
}


/* ------------------------------------------------------------------ */
/* Centre: the same macro as a node graph                              */
/* ------------------------------------------------------------------ */
const NW = 208, NH = 60, TW = 160, COL = 248, ROW = 100;
const graphState = (m) => L.graph[m.id] || (L.graph[m.id] = { pos: {}, view: null });
/** Top-to-bottom flowchart: sequence runs down, branches sit side by side,
    loop bodies are indented one column right and loop back. */
function layoutGraph(m) {
  const pos = {}, edges = [], nodes = [];
  function seq(list, col, row, entryExits) {
    let r = row, cols = 1, exits = entryExits;
    for (const a of list) {
      nodes.push({ id: a.id, a });
      pos[a.id] = { x: col * COL, y: r * ROW };
      (exits || []).forEach((e) => edges.push({ from: e.id, to: a.id, label: e.label, kind: e.kind }));
      const slots = SLOTS[a.type];
      if (!slots) { exits = [{ id: a.id }]; r += 1; continue; }
      if (LOOPS.has(a.type)) {
        const kids = a.children || [];
        const body = kids.length ? seq(kids, col + 1, r + 1, [{ id: a.id, label: "Body", kind: "branch" }]) : null;
        if (body) body.exits.forEach((e) => edges.push({ from: e.id, to: a.id, kind: "back" }));
        exits = [{ id: a.id, label: body ? "Done" : null }];
        cols = Math.max(cols, body ? 1 + body.cols : 1);
        r += 1 + (body ? body.rows : 0);
        continue;
      }
      const branches = a.type === "switch_case"
        ? (a.children || []).map((x, i) => [[x], ((a.params.cases || [])[i] || {}).value || "case " + (i + 1)])
        : slots.map(([sl, label]) => [a[sl] || [], label]);
      let c = col, hgt = 0, out = [];
      branches.forEach(([lst, label]) => {
        if (!lst.length) { out.push({ id: a.id, label, kind: "bypass" }); return; }
        const b = seq(lst, c, r + 1, [{ id: a.id, label, kind: "branch" }]);
        out = out.concat(b.exits); c += b.cols; hgt = Math.max(hgt, b.rows);
      });
      exits = out;
      cols = Math.max(cols, c - col || 1);
      r += 1 + hgt;
    }
    return { cols, rows: r - row, exits: exits || [] };
  }
  nodes.push({ id: "__start", start: true });
  pos.__start = { x: (NW - TW) / 2, y: -ROW + 20 };
  const res = seq(m.actions, 0, 0, [{ id: "__start" }]);
  nodes.push({ id: "__end", end: true });
  pos.__end = { x: (NW - TW) / 2, y: (m.actions.length ? res.rows : 0) * ROW };
  if (!m.actions.length) edges.push({ from: "__start", to: "__end" });
  else res.exits.forEach((e) => edges.push({ from: e.id, to: "__end", label: e.label, kind: e.kind }));
  return { pos, edges, nodes };
}

function mountGraph(host, m, ctx) {
  const G = graphState(m);
  const body = h("div.gv-body");
  host.appendChild(body);

  const canvas = h("div.gv-canvas", { tabindex: "0", role: "application", "aria-label": "Node graph. Arrow keys pan, plus and minus zoom, 0 fits. Tab to the nodes." });
  const world = h("div.gv-world");
  const svg = h("svg", { class: "gv-edges", width: "1", height: "1", "aria-hidden": "true" });
  world.appendChild(svg);
  canvas.appendChild(world);
  const zoomLbl = h("span.gv-zoomlbl", { "aria-live": "polite" });
  const zoomBar = h("div.gv-zoom", { role: "toolbar", "aria-label": "Zoom" },
    KF.btn("", { icon: "zoom-out", size: "sm", variant: "ghost", tip: "Zoom out", kbd: "-", onClick: () => zoomBy(1 / 1.2) }),
    zoomLbl,
    KF.btn("", { icon: "zoom-in", size: "sm", variant: "ghost", tip: "Zoom in", kbd: "+", onClick: () => zoomBy(1.2) }),
    h("span.divider-v"),
    KF.btn("", { icon: "fit", size: "sm", variant: "ghost", tip: "Fit to view", kbd: "0", onClick: () => fit(true) }));
  const mini = h("div.gv-mini", { "aria-label": "Minimap", role: "img" });
  const miniSvg = h("svg", { class: "gv-mini-svg" });
  const miniView = h("div.gv-mini-view");
  mini.append(miniSvg, miniView);
  const legend = h("div.gv-legend", null, h("span", null, h("i.gv-lg-seq"), "Next"), h("span", null, h("i.gv-lg-br"), "Branch"), h("span", null, h("i.gv-lg-back"), "Loop back"));
  canvas.append(zoomBar, mini, legend);
  body.appendChild(canvas);

  let lay = null, nodeEls = {}, edgeEls = [];
  const vp = G.view || { x: 80, y: 120, z: 1 };
  const P = (id) => G.pos[id] || lay.pos[id];

  function build() {
    lay = layoutGraph(m);
    KF.$$(".gv-node", world).forEach((n) => n.remove());
    nodeEls = {};
    lay.nodes.forEach((n) => {
      let el;
      if (n.start || n.end) {
        const t = m.triggers[0] ? KF.describeTrigger(m.triggers[0]) : null;
        el = h("div", { class: "gv-node gv-term " + (n.start ? "is-start" : "is-end"), dataset: { id: n.id }, tabindex: "0", role: "button", "aria-label": n.start ? "Start" : "End" },
          h("span.gv-term-ic", { html: KF.icon(n.start ? (t ? t.icon : "play") : "check", { size: 13 }) }),
          h("span.gv-term-t", null, h("b", null, n.start ? "Start" : "End"), n.start && t ? h("span", null, t.keys ? h("span", { html: KF.kbd(t.keys) }) : (t.detail || t.label)) : null),
          n.start ? h("span.gv-port.is-out") : h("span.gv-port.is-in"));
      } else {
        const meta = KF.actionMeta(n.a.type);
        const s = desc(n.a);
        const on = L.multi.has(n.id);
        el = h("div", { class: "gv-node" + (isContainer(n.a) ? " is-container" : "") + (on ? " is-selected" : "") + (n.a.disabled ? " is-disabled" : "") + (L.bps.has(n.id) ? " has-bp" : ""), dataset: { id: n.id, cat: meta.category }, tabindex: "0", role: "button", "aria-pressed": String(on), "aria-label": `${meta.name}${s ? ": " + s : ""}${n.a.disabled ? ". Disabled" : ""}` },
          h("span.gv-port.is-in"),
          h("span", { html: KF.catIcon(meta.category) }),
          h("span.gv-ntext", null, h("span.gv-nname.t-trunc", null, meta.name), h("span.gv-nsum.t-trunc", null, s || KF.cat(meta.category).label)),
          h("span.gv-bp", { "aria-hidden": "true" }),
          h("span.gv-nstate", { "aria-hidden": "true", html: '<i class="st-spin"></i>' + KF.icon("check", { size: 12, class: "st-ok" }) + KF.icon("x", { size: 12, class: "st-err" }) + KF.icon("pause", { size: 11, class: "st-pz" }) + KF.icon("skip-forward", { size: 11, class: "st-skip" }) }),
          h("span.gv-port.is-out"));
      }
      const p = P(n.id);
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      el.addEventListener("pointerdown", (e) => nodeDrag(e, n.id, el));
      el.addEventListener("keydown", (e) => nodeKey(e, n.id));
      el.addEventListener("dblclick", () => { if (!n.start && !n.end) { ctx.select(n.id); ctx.openPanelProps(); } });
      el.addEventListener("contextmenu", (e) => { if (n.start || n.end) return; e.preventDefault(); if (!L.multi.has(n.id)) ctx.select(n.id); nodeMenu(el, n.a); });
      world.appendChild(el);
      nodeEls[n.id] = el;
    });
    drawEdges();
    paintRun();
  }
  function nodeMenu(anchor, a) {
    KF.menu(anchor, [
      { label: "Edit in panel", icon: "sidebar", onSelect: () => ctx.openPanelProps() },
      { label: "Duplicate", icon: "copy", kbd: "Ctrl+D", onSelect: () => ctx.duplicateIds([a.id]) },
      { label: L.bps.has(a.id) ? "Remove breakpoint" : "Add breakpoint", icon: "breakpoint", kbd: "F9", onSelect: () => ctx.toggleBp(a.id) },
      { label: a.disabled ? "Enable" : "Disable", icon: "eye-off", kbd: "Ctrl+/", onSelect: () => ctx.toggleDisabled([a.id]) },
      { sep: true },
      { label: "Delete", icon: "trash", danger: true, kbd: "Del", onSelect: () => ctx.deleteIds([a.id]) },
    ], { width: 220 });
  }
  const box = (id) => { const p = P(id), el = nodeEls[id]; return { x: p.x, y: p.y, w: el.offsetWidth, h: el.offsetHeight }; };
  const bez = (a, b, c, d, t) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  function edgePath(e) {
    const A = box(e.from), B = box(e.to);
    if (e.kind === "back") {
      const ex = A.x + A.w / 2, ey = A.y + A.h, lx = B.x + B.w, ly = B.y + B.h / 2;
      const yb = backBottom[e.to] || ey + 24, xr = lx + 20, rr = 8;
      return { d: `M ${ex} ${ey} L ${ex} ${yb - rr} Q ${ex} ${yb} ${ex - rr} ${yb} L ${xr + rr} ${yb} Q ${xr} ${yb} ${xr} ${yb - rr} L ${xr} ${ly + rr} Q ${xr} ${ly} ${xr - rr} ${ly} L ${lx + 1} ${ly}`, mx: xr, my: yb };
    }
    if (e.kind === "bypass") {
      const x1 = A.x + A.w, y1 = A.y + A.h / 2, x2 = B.x + B.w, y2 = B.y + B.h / 2;
      const bulge = Math.max(x1, x2) + 56;
      return { d: `M ${x1} ${y1} C ${bulge} ${y1}, ${bulge} ${y2}, ${x2} ${y2}`, mx: bez(x1, bulge, bulge, x2, 0.5), my: (y1 + y2) / 2 };
    }
    const sx = A.x + A.w / 2, sy = A.y + A.h, tx = B.x + B.w / 2, ty = B.y;
    const c = Math.max(24, Math.abs(ty - sy) * 0.5);
    const t = e.kind === "branch" && Math.abs(tx - sx) > 4 ? 0.5 : 0.42;
    return { d: `M ${sx} ${sy} C ${sx} ${sy + c}, ${tx} ${ty - c}, ${tx} ${ty}`, mx: bez(sx, sx, tx, tx, t), my: bez(sy, sy + c, ty - c, ty, t) };
  }
  function drawEdges() {
    svg.innerHTML = "";
    edgeEls = [];
    const defs = h("defs");
    defs.innerHTML = '<marker id="gv-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0.5 L7.5 4 L0 7.5 z" class="gv-arrowhead"/></marker>';
    svg.appendChild(defs);
    lay.edges.forEach((e) => {
      if (!nodeEls[e.from] || !nodeEls[e.to]) return;
      const g = h("g", { class: "gv-edge" + (e.kind === "back" ? " is-back" : e.kind === "branch" ? " is-branch" : ""), dataset: { from: e.from, to: e.to } });
      const path = h("path", { class: "gv-epath", "marker-end": "url(#gv-arrow)" });
      g.appendChild(path);
      let lbl = null;
      if (e.label) { lbl = h("g", { class: "gv-elabel" }); lbl.appendChild(h("rect", { rx: "5", ry: "5", height: "16" })); const t = h("text", { "text-anchor": "middle", "dominant-baseline": "central" }); t.textContent = e.label; lbl.appendChild(t); g.appendChild(lbl); }
      svg.appendChild(g);
      edgeEls.push({ e, path, lbl, g });
    });
    updateEdges();
  }
  let backBottom = {};
  function updateEdges() {
    backBottom = {};
    edgeEls.forEach(({ e }) => { if (e.kind === "back") { const A = box(e.from); backBottom[e.to] = Math.max(backBottom[e.to] || 0, A.y + A.h + 22); } });
    edgeEls.forEach(({ e, path, lbl }) => {
      const r = edgePath(e);
      path.setAttribute("d", r.d);
      if (lbl) {
        const w = e.label.length * 5.6 + 12;
        lbl.firstChild.setAttribute("width", String(w));
        lbl.setAttribute("transform", `translate(${r.mx - w / 2}, ${r.my - 8})`);
        lbl.lastChild.setAttribute("x", String(w / 2)); lbl.lastChild.setAttribute("y", "8");
      }
    });
    updateMinimap();
  }
  V.paintEdges = () => {
    edgeEls.forEach(({ e, g }) => {
      const a = L.status[e.from], b = L.status[e.to];
      const done = (e.from === "__start" ? Object.keys(L.status).length > 0 : a === "done") && b && b !== "skipped";
      g.dataset.flow = b === "running" || b === "paused" ? (done ? "active" : "") : done ? "done" : "";
      if (b === "skipped" || a === "skipped") g.dataset.flow = "skipped";
    });
  };
  V.revealNode = (id) => {
    const p = P(id), el = nodeEls[id];
    if (!p || !el) return;
    const r = canvas.getBoundingClientRect();
    const sx = p.x * vp.z + vp.x, sy = p.y * vp.z + vp.y;
    if (sx < 40 || sx + el.offsetWidth * vp.z > r.width - 40 || sy < 40 || sy > r.height - 80) {
      vp.x = r.width / 2 - (p.x + el.offsetWidth / 2) * vp.z; vp.y = r.height / 2 - (p.y + el.offsetHeight / 2) * vp.z;
      applyView(KF.lastInput() !== "keyboard");
    }
  };

  /* Pan & zoom ------------------------------------------------------ */
  function applyView(smooth) {
    world.classList.toggle("is-smooth", !!smooth && !KF.reducedMotion());
    world.style.transform = `translate(${vp.x}px, ${vp.y}px) scale(${vp.z})`;
    const gs = 20 * vp.z;
    canvas.style.backgroundSize = `${gs}px ${gs}px`;
    canvas.style.backgroundPosition = `${vp.x}px ${vp.y}px`;
    zoomLbl.textContent = Math.round(vp.z * 100) + "%";
    G.view = vp;
    updateMinimap();
    ctx.paintZoom(vp.z);
    if (smooth) setTimeout(() => world.classList.remove("is-smooth"), 260);
  }
  function zoomAt(f, cx, cy, smooth) {
    const z = KF.clamp(vp.z * f, 0.3, 2);
    const k = z / vp.z;
    vp.x = cx - (cx - vp.x) * k; vp.y = cy - (cy - vp.y) * k; vp.z = z;
    applyView(smooth);
  }
  function zoomBy(f) { const r = canvas.getBoundingClientRect(); zoomAt(f, r.width / 2, r.height / 2, KF.lastInput() !== "keyboard"); }
  function bounds() {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    Object.keys(nodeEls).forEach((id) => { const p = P(id), el = nodeEls[id]; x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x + el.offsetWidth + 60); y2 = Math.max(y2, p.y + el.offsetHeight); });
    return { x1, y1, x2, y2 };
  }
  function fit(smooth) {
    const r = canvas.getBoundingClientRect(), b = bounds();
    const padL = 56, padR = 200, padT = 56, padB = 72;
    const aw = r.width - padL - padR, ah = r.height - padT - padB, bw = b.x2 - b.x1, bh = b.y2 - b.y1;
    const z = KF.clamp(Math.min(aw / bw, ah / bh), 0.72, 1);
    vp.z = z;
    vp.x = padL + Math.max(0, (aw - bw * z) / 2) - b.x1 * z;
    vp.y = padT + Math.max(0, (ah - bh * z) / 2) - b.y1 * z;
    applyView(smooth && KF.lastInput() !== "keyboard");
  }
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    if (e.ctrlKey || Math.abs(e.deltaY) >= 40 && !e.shiftKey && e.deltaMode !== 0 || !e.shiftKey && Math.abs(e.deltaX) < 1 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50) {
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
    } else { vp.x -= e.shiftKey ? e.deltaY : e.deltaX; vp.y -= e.shiftKey ? 0 : e.deltaY; applyView(); }
  }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.target !== canvas && e.target !== world && e.target !== svg && !e.target.closest(".gv-edges")) return;
    if (e.button !== 0 && e.button !== 1) return;
    const sx = e.clientX, sy = e.clientY, ox = vp.x, oy = vp.y;
    let moved = false;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("is-panning");
    const mv = (ev) => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true; vp.x = ox + ev.clientX - sx; vp.y = oy + ev.clientY - sy; applyView(); };
    const up = () => { canvas.removeEventListener("pointermove", mv); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up); canvas.classList.remove("is-panning"); if (!moved) ctx.select(null); };
    canvas.addEventListener("pointermove", mv); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  });
  canvas.addEventListener("keydown", (e) => {
    if (e.target !== canvas) return;
    const step = e.shiftKey ? 120 : 40;
    if (e.key === "ArrowLeft") vp.x += step; else if (e.key === "ArrowRight") vp.x -= step; else if (e.key === "ArrowUp") vp.y += step; else if (e.key === "ArrowDown") vp.y -= step;
    else if (e.key === "+" || e.key === "=") return zoomBy(1.2); else if (e.key === "-") return zoomBy(1 / 1.2); else if (e.key === "0") return fit(false);
    else return;
    e.preventDefault(); applyView();
  });

  /* Nodes ----------------------------------------------------------- */
  function nodeDrag(e, id, el) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, p0 = Object.assign({}, P(id));
    let moved = false;
    el.setPointerCapture(e.pointerId);
    const mv = (ev) => {
      const dx = (ev.clientX - sx) / vp.z, dy = (ev.clientY - sy) / vp.z;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) { moved = true; el.classList.add("is-dragging-node"); }
      G.pos[id] = { x: Math.round((p0.x + dx) / 4) * 4, y: Math.round((p0.y + dy) / 4) * 4 };
      el.style.transform = `translate(${G.pos[id].x}px, ${G.pos[id].y}px)`;
      updateEdges();
    };
    const up = (ev) => {
      el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.classList.remove("is-dragging-node");
      if (!moved && id[0] !== "_") { if (ev.ctrlKey || ev.metaKey) ctx.toggleMulti(id); else if (ev.shiftKey) ctx.selectRange(id); else ctx.select(id); }
    };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  function nodeKey(e, id) {
    const el = nodeEls[id];
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) && e.altKey) {
      e.preventDefault(); e.stopPropagation();
      const d = e.shiftKey ? 40 : 8, p = Object.assign({}, P(id));
      if (e.key === "ArrowLeft") p.x -= d; if (e.key === "ArrowRight") p.x += d; if (e.key === "ArrowUp") p.y -= d; if (e.key === "ArrowDown") p.y += d;
      G.pos[id] = p; el.style.transform = `translate(${p.x}px, ${p.y}px)`; updateEdges();
    } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      const out = lay.edges.filter((x) => x.from === id && x.kind !== "back").map((x) => x.to);
      const next = e.key === "ArrowDown" ? out[0] : out[1] || out[0];
      if (next) { nodeEls[next].focus(); if (next[0] !== "_") ctx.select(next); }
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      const inn = lay.edges.filter((x) => x.to === id && x.kind !== "back").map((x) => x.from);
      if (inn[0]) { nodeEls[inn[0]].focus(); if (inn[0][0] !== "_") ctx.select(inn[0]); }
    } else if ((e.key === "Enter" || e.key === " ") && id[0] !== "_") { e.preventDefault(); ctx.select(id); ctx.openPanelProps(); }
    else if ((e.key === "Delete" || e.key === "Backspace") && id[0] !== "_") { e.preventDefault(); e.stopPropagation(); ctx.deleteIds(L.multi.has(id) ? null : [id]); }
    else if (e.key === "F9" && id[0] !== "_") { e.preventDefault(); e.stopPropagation(); ctx.toggleBp(id); }
    else if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") { if (id[0] === "_") return; e.preventDefault(); nodeMenu(el, locate(m.actions, id).action); }
  }

  /* Dropping new actions from the tool strip ---------------------- */
  const inCanvas = (x, y) => { const r = canvas.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; };
  V.canvasHover = (x, y) => canvas.classList.toggle("is-droptarget", inCanvas(x, y));
  V.canvasDrop = (x, y) => {
    canvas.classList.remove("is-droptarget");
    if (!inCanvas(x, y)) return null;
    const r = canvas.getBoundingClientRect();
    return { x: Math.round(((x - r.left - vp.x) / vp.z - NW / 2) / 4) * 4, y: Math.round(((y - r.top - vp.y) / vp.z - NH / 2) / 4) * 4 };
  };
  V.rebuildGraph = () => { build(); updateMinimap(); };

  /* Minimap --------------------------------------------------------- */
  function updateMinimap() {
    if (!lay || !mini.isConnected) return;
    const b = bounds(), W = 168, H = 104, pad = 8;
    const s = Math.min((W - pad * 2) / (b.x2 - b.x1 || 1), (H - pad * 2) / (b.y2 - b.y1 || 1));
    const ox = pad + ((W - pad * 2) - (b.x2 - b.x1) * s) / 2, oy = pad + ((H - pad * 2) - (b.y2 - b.y1) * s) / 2;
    miniSvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    miniSvg.innerHTML = "";
    Object.keys(nodeEls).forEach((id) => {
      const p = P(id), el = nodeEls[id];
      const cat = el.dataset.cat;
      const rc = h("rect", { x: String(ox + (p.x - b.x1) * s), y: String(oy + (p.y - b.y1) * s), width: String(Math.max(3, el.offsetWidth * s)), height: String(Math.max(2, el.offsetHeight * s)), rx: "1.5", class: "gv-mini-node" + (L.multi.has(id) ? " is-sel" : "") });
      if (cat) rc.setAttribute("data-cat", cat);
      miniSvg.appendChild(rc);
    });
    const r = canvas.getBoundingClientRect();
    const vx = (-vp.x / vp.z - b.x1) * s + ox, vy = (-vp.y / vp.z - b.y1) * s + oy, vw = r.width / vp.z * s, vh = r.height / vp.z * s;
    const cx = KF.clamp(vx, 0, W), cy = KF.clamp(vy, 0, H);
    miniView.style.transform = `translate(${cx}px, ${cy}px)`;
    miniView.style.width = Math.max(6, Math.min(W, vx + vw) - cx) + "px";
    miniView.style.height = Math.max(6, Math.min(H, vy + vh) - cy) + "px";
    mini._map = { b, s, ox, oy };
  }
  V.updateMinimap = updateMinimap;
  V.paintMini = updateMinimap;
  mini.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    mini.setPointerCapture(e.pointerId);
    const go = (ev) => {
      const mr = mini.getBoundingClientRect(), mp = mini._map, r = canvas.getBoundingClientRect();
      const wx = (ev.clientX - mr.left - mp.ox) / mp.s + mp.b.x1, wy = (ev.clientY - mr.top - mp.oy) / mp.s + mp.b.y1;
      vp.x = r.width / 2 - wx * vp.z; vp.y = r.height / 2 - wy * vp.z; applyView();
    };
    go(e);
    const up = () => { mini.removeEventListener("pointermove", go); mini.removeEventListener("pointerup", up); };
    mini.addEventListener("pointermove", go); mini.addEventListener("pointerup", up);
  });

  const ro = new ResizeObserver(() => updateMinimap());
  ro.observe(canvas);
  const hadView = !!G.view;
  build();
  applyView();
  if (!hadView) requestAnimationFrame(() => fit(false));
  return { cleanup: () => { ro.disconnect(); KF.$$(".gv-ghost").forEach((g) => g.remove()); } };
}
