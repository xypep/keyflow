/* ==========================================================================
   KeyFlow mockup kit: the KF namespace.
   Plain JS, no libraries. Loaded once, before every screens/*.js file.
   See CONTRACT.md for the public API. Anything starting with _ is private.
   ========================================================================== */
(function () {
  "use strict";
  const KF = (window.KF = window.KF || {});

  /* ----------------------------------------------------------------------
     0. Tiny utilities
     ---------------------------------------------------------------------- */
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  KF.esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c]);
  KF.$ = (sel, root) => (root || document).querySelector(sel);
  KF.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  let _uid = 0;
  KF.uid = (prefix) => (prefix || "id") + "-" + (++_uid).toString(36) + Math.random().toString(36).slice(2, 6);
  KF.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  KF.reducedMotion = () =>
    document.documentElement.classList.contains("reduce-motion") ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Parse an HTML string into a DocumentFragment. */
  KF.frag = (html) => {
    const t = document.createElement("template");
    t.innerHTML = String(html).trim();
    return t.content;
  };
  /** Same as frag; reads nicer inside h() children: h('div', {}, KF.raw(KF.icon('x'))) */
  KF.raw = KF.frag;

  /**
   * Hyperscript: KF.h('button.btn.btn-sm#save', { onClick, 'aria-label': 'Save', dataset: {id: 1} }, 'Save')
   * attrs: class | className, style (string|object), dataset (object), html (innerHTML), text,
   *        on<Event> (function), any other attribute (true → "", false/null → omitted).
   * children: Node | string | number | array | null/false. Strings are text, never HTML.
   */
  KF.h = function h(tag, attrs, ...children) {
    let tagName = tag, id = null, classes = [];
    const m = String(tag).split(/(?=[.#])/);
    tagName = m[0] || "div";
    m.slice(1).forEach((p) => (p[0] === "#" ? (id = p.slice(1)) : classes.push(p.slice(1))));
    const svgTags = { svg: 1, path: 1, circle: 1, rect: 1, line: 1, g: 1, polyline: 1, polygon: 1, text: 1, defs: 1, linearGradient: 1, stop: 1 };
    const el = svgTags[tagName] ? document.createElementNS("http://www.w3.org/2000/svg", tagName) : document.createElement(tagName);
    if (id) el.id = id;
    if (classes.length) el.setAttribute("class", classes.join(" "));
    if (attrs && (attrs.nodeType || typeof attrs !== "object" || Array.isArray(attrs))) {
      children.unshift(attrs);
      attrs = null;
    }
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class" || k === "className") {
          const cur = el.getAttribute("class");
          el.setAttribute("class", (cur ? cur + " " : "") + v);
        } else if (k === "style") {
          if (typeof v === "string") el.setAttribute("style", v);
          else for (const s in v) s.startsWith("--") ? el.style.setProperty(s, v[s]) : (el.style[s] = v[s]);
        } else if (k === "dataset") {
          for (const d in v) el.dataset[d] = v[d];
        } else if (k === "html") {
          el.innerHTML = v;
        } else if (k === "text") {
          el.textContent = v;
        } else if (k.startsWith("on") && typeof v === "function") {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "value" && "value" in el) {
          el.value = v;
        } else if (k === "checked" || k === "disabled" || k === "selected") {
          el[k] = !!v;
          if (v) el.setAttribute(k, "");
        } else {
          el.setAttribute(k, v === true ? "" : v);
        }
      }
    }
    const add = (c) => {
      if (c == null || c === false || c === true) return;
      if (Array.isArray(c)) return c.forEach(add);
      el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    };
    children.forEach(add);
    return el;
  };
  const h = KF.h;

  /* Simple event bus */
  const _bus = {};
  KF.on = (evt, fn) => { (_bus[evt] = _bus[evt] || []).push(fn); return () => KF.off(evt, fn); };
  KF.off = (evt, fn) => { _bus[evt] = (_bus[evt] || []).filter((f) => f !== fn); };
  KF.emit = (evt, data) => { (_bus[evt] || []).slice().forEach((f) => { try { f(data); } catch (e) { console.error(e); } }); };

  /* Track last input modality: keyboard-opened UI is never animated (Emil). */
  let _lastInput = "pointer";
  window.addEventListener("keydown", () => (_lastInput = "keyboard"), true);
  window.addEventListener("pointerdown", () => (_lastInput = "pointer"), true);
  KF.lastInput = () => _lastInput;

  /* ----------------------------------------------------------------------
     1. Formatting
     ---------------------------------------------------------------------- */
  const nf = new Intl.NumberFormat("en-US");
  KF.fmt = {
    num: (n) => nf.format(Math.round(n)),
    pct: (n, d = 0) => (n * 100).toFixed(d) + "%",
    ms: (ms) => (ms < 1000 ? Math.round(ms) + " ms" : ms < 60000 ? (ms / 1000).toFixed(ms < 10000 ? 2 : 1) + " s" : Math.floor(ms / 60000) + " min " + Math.round((ms % 60000) / 1000) + " s"),
    duration: (ms) => { const s = Math.round(ms / 1000); if (s < 60) return s + "s"; const m = Math.floor(s / 60); if (m < 60) return m + "m " + (s % 60) + "s"; return Math.floor(m / 60) + "h " + (m % 60) + "m"; },
    ago: (ts) => {
      if (ts == null || !isFinite(ts)) return "never";
      const d = (Date.now() - ts) / 1000;
      if (d < 45) return "just now";
      if (d < 3600) return Math.round(d / 60) + " min ago";
      if (d < 86400) return Math.round(d / 3600) + " h ago";
      if (d < 86400 * 2) return "yesterday";
      if (d < 86400 * 7) return Math.round(d / 86400) + " days ago";
      return KF.fmt.date(ts);
    },
    time: (ts) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    hm: (ts) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
    date: (ts) => new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    dateTime: (ts) => KF.fmt.date(ts) + ", " + KF.fmt.hm(ts),
    bytes: (b) => (b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(1) + " KB" : (b / 1048576).toFixed(1) + " MB"),
  };

  /* ----------------------------------------------------------------------
     2. Icons: hand-written, 24×24, Lucide-style 1.5px stroke, round caps.
     Use: KF.icon('play') → SVG string; KF.iconEl('play') → SVGElement.
     ---------------------------------------------------------------------- */
  const I = {
    // ---- action categories ----
    clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h1.5A2.5 2.5 0 0 1 20 7.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5v-11A2.5 2.5 0 0 1 6.5 5H8"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7.5 14h9"/>',
    branch: '<path d="M6 3.5v11"/><circle cx="18" cy="6" r="2.5"/><circle cx="6" cy="17.5" r="2.5"/><path d="M18 8.5a9 9 0 0 1-9 9"/>',
    terminal: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="m7 9.5 3 2.5-3 2.5M12.5 15h4.5"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.5h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".5"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/>',
    bell: '<path d="M6 9.5a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15.5 6 9.5"/><path d="M10.3 20.5a2 2 0 0 0 3.4 0"/>',
    variable: '<path d="M8 4.5c-2 0-2.5 1-2.5 2.5v2.5c0 1.5-1 2.5-2 2.5 1 0 2 1 2 2.5V17c0 1.5.5 2.5 2.5 2.5M16 4.5c2 0 2.5 1 2.5 2.5v2.5c0 1.5 1 2.5 2 2.5-1 0-2 1-2 2.5V17c0 1.5-.5 2.5-2.5 2.5"/><path d="m9.5 9.5 5 5M14.5 9.5l-5 5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    type: '<path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/>',
    prompt: '<path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.6l-4.6.9 1-4.4A8.5 8.5 0 1 1 20.5 12z"/><path d="M9.8 9.6a2.3 2.3 0 0 1 4.4.8c0 1.5-2.2 2-2.2 2M12 15.5h.01"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.75"/><path d="m21 15.5-4.5-4.5L6 20"/>',
    window: '<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M2.5 8.5h19M6 6.25h.01M8.5 6.25h.01"/>',
    music: '<path d="M9 18V5.5l11-2v12.5"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    crop: '<path d="M6 2.5V16a2 2 0 0 0 2 2h13.5"/><path d="M2.5 6H16a2 2 0 0 1 2 2v13.5"/>',
    send: '<path d="M21 3.5 10.5 14"/><path d="M21 3.5 14.5 21l-4-7-7-4z"/>',
    // ---- app areas ----
    dashboard: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    zap: '<path d="M13 2.5 4.5 13.5H12l-1 8 8.5-11H12z"/>',
    list: '<path d="M8.5 6h12M8.5 12h12M8.5 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    workflow: '<rect x="3" y="3.5" width="7" height="6" rx="1.5"/><rect x="14" y="14.5" width="7" height="6" rx="1.5"/><path d="M6.5 9.5v3a2 2 0 0 0 2 2H14"/>',
    network: '<circle cx="5" cy="7" r="2"/><circle cx="5" cy="17" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="7" r="2"/><circle cx="19" cy="17" r="2"/><path d="m6.8 8 3.4 3M6.8 16l3.4-3M13.8 11l3.4-3M13.8 13l3.4 3"/>',
    flask: '<path d="M9.5 3h5M10 3v6l-5.2 9.2A1.8 1.8 0 0 0 6.4 21h11.2a1.8 1.8 0 0 0 1.6-2.8L14 9V3"/><path d="M7.2 14.5h9.6"/>',
    record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/>',
    import: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11.5v6M9.5 15l2.5 2.5 2.5-2.5"/>',
    sliders: '<path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    template: '<rect x="3.5" y="3.5" width="17" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5M12 7.5V12l3 2"/>',
    palette: '<path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.8-1.7 1.7-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10" cy="7" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>',
    package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.3l8 4.5"/>',
    // ---- generic UI ----
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-up": '<path d="m6 15 6-6 6 6"/>',
    "chevron-left": '<path d="m15 6-6 6 6 6"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    "chevrons-up-down": '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    "arrow-right": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "arrow-left": '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    "arrow-up": '<path d="M12 19V5M6 11l6-6 6 6"/>',
    "arrow-down": '<path d="M12 5v14M6 13l6 6 6-6"/>',
    more: '<circle cx="5" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="19" cy="12" r="1.1" fill="currentColor"/>',
    "more-v": '<circle cx="12" cy="5" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="19" r="1.1" fill="currentColor"/>',
    grip: '<circle cx="9" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.1" fill="currentColor" stroke="none"/>',
    play: '<path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.2 4.1a.8.8 0 0 0-1.2.7z"/>',
    "play-solid": '<path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.2 4.1a.8.8 0 0 0-1.2.7z" fill="currentColor"/>',
    pause: '<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
    stop: '<rect x="5.5" y="5.5" width="13" height="13" rx="2"/>',
    "step-over": '<path d="M4.5 14.5a7.5 7.5 0 0 1 14.2-3.4"/><path d="M19.5 6v5.5H14"/><circle cx="12" cy="18.5" r="1.75"/>',
    "step-into": '<path d="M12 3.5v10M8 10l4 4 4-4"/><circle cx="12" cy="19.5" r="1.75"/>',
    "skip-forward": '<path d="M5 5.5v13l9.5-6.5z"/><path d="M18.5 5v14"/>',
    refresh: '<path d="M20.5 12a8.5 8.5 0 0 1-15 5.5M3.5 12a8.5 8.5 0 0 1 15-5.5"/><path d="M18.5 3v3.5H15M5.5 21v-3.5H9"/>',
    repeat: '<path d="m17 2.5 3.5 3.5-3.5 3.5"/><path d="M3.5 11.5V10a4 4 0 0 1 4-4h13M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13"/>',
    bug: '<rect x="7" y="7.5" width="10" height="12" rx="5"/><path d="M9.5 7.5V6a2.5 2.5 0 0 1 5 0v1.5M12 11v8.5M3.5 13H7M17 13h3.5M4.5 8.5l2.8 1.6M19.5 8.5l-2.8 1.6M4.5 18.5l2.8-1.6M19.5 18.5l-2.8-1.6"/>',
    breakpoint: '<circle cx="12" cy="12" r="5.5" fill="currentColor" stroke="none"/>',
    trash: '<path d="M4 6.5h16M9.5 6.5v-2h5v2M6 6.5l.9 12.6a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 6.5M10 10.5v6M14 10.5v6"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
    pencil: '<path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8 18.3l-4 1.2 1.2-4z"/><path d="m14.5 6 3 3"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    "eye-off": '<path d="M10 5.7a9.6 9.6 0 0 1 2-.2c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.3 3.1M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3"/>',
    unlock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 7.7-1.5"/>',
    sun: '<circle cx="12" cy="12" r="3.75"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8.5 21h7M12 17v4"/>',
    power: '<path d="M12 3v8.5"/><path d="M17.5 6.5a8 8 0 1 1-11 0"/>',
    command: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M10 2.5h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    "file-search": '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M14 3v5h5v3"/><circle cx="16.5" cy="16.5" r="3"/><path d="m21 21-2.4-2.4"/>',
    "folder-plus": '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.6l2 2.5h7.4a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/>',
    "text-cursor": '<path d="M9 4h1.5A1.5 1.5 0 0 1 12 5.5v13a1.5 1.5 0 0 1-1.5 1.5H9M15 4h-1.5A1.5 1.5 0 0 0 12 5.5v13a1.5 1.5 0 0 0 1.5 1.5H15M9.5 12h5"/>',
    code: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    filter: '<path d="M3.5 5h17l-6.5 7.5V19l-4 2v-8.5z"/>',
    sort: '<path d="M7 20V4M3.5 7.5 7 4l3.5 3.5M17 4v16M13.5 16.5 17 20l3.5-3.5"/>',
    download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15.5v2A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-2"/>',
    "external-link": '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4.5"/>',
    link: '<path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l2.7-2.7a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2"/><path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-2.7 2.7a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
    "alert-triangle": '<path d="M10.3 4.2 2.6 17.5a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>',
    "alert-circle": '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13M12 16.5h.01"/>',
    "check-circle": '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
    "x-circle": '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
    circle: '<circle cx="12" cy="12" r="8"/>',
    layers: '<path d="m12 3 9 4.5-9 4.5-9-4.5z"/><path d="m3 12 9 4.5 9-4.5M3 16.5 12 21l9-4.5"/>',
    sparkles: '<path d="m12 3.5 1.6 4.4a2 2 0 0 0 1.2 1.2l4.4 1.6-4.4 1.6a2 2 0 0 0-1.2 1.2L12 18l-1.6-4.5a2 2 0 0 0-1.2-1.2l-4.4-1.6 4.4-1.6a2 2 0 0 0 1.2-1.2z"/><path d="M19 3v4M17 5h4M5 17v3M3.5 18.5h3"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    chart: '<path d="M4 20h16M7 16.5V11M12 16.5V6M17 16.5V13"/>',
    gauge: '<path d="m12 14.5 3.5-5.5"/><path d="M3.5 17a8.5 8.5 0 1 1 17 0"/><circle cx="12" cy="15" r="1.25"/>',
    diff: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5V15a3 3 0 0 0 3 3h4.5M18 15.5V9a3 3 0 0 0-3-3h-4.5M13 15.5l2.5 2.5-2.5 2.5M11 3.5 8.5 6 11 8.5"/>',
    save: '<path d="M5 3.5h11.5l4 4V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5z"/><path d="M7.5 3.5V8h8V3.5M7.5 20.5v-6h9v6"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    hash: '<path d="M5 9h15M4 15h15M10 3.5 8 20.5M16 3.5l-2 17"/>',
    pointer: '<path d="m4.5 4.5 6 15 2.2-6.3 6.3-2.2z"/><path d="m13 13 6 6"/>',
    mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 7v4"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
    tag: '<path d="M3.5 12.1V4.5a1 1 0 0 1 1-1h7.6l8.4 8.4a1.5 1.5 0 0 1 0 2.1l-6.5 6.5a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.25"/>',
    maximize: '<path d="M14.5 3.5h6v6M9.5 20.5h-6v-6M20.5 3.5 14 10M3.5 20.5 10 14"/>',
    fit: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/>',
    "zoom-in": '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4M11 8.5v5M8.5 11h5"/>',
    "zoom-out": '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.4-4.4M8.5 11h5"/>',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
    "sidebar-close": '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M15.5 9.5 13 12l2.5 2.5"/>',
    "sidebar-open": '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M13 9.5l2.5 2.5-2.5 2.5"/>',
    focus: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5"/><circle cx="12" cy="12" r="2.5"/>',
    layout: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9.5h17M10 9.5v11"/>',
    inbox: '<path d="m3.5 13.5 2.5-8a1.5 1.5 0 0 1 1.4-1h9.2a1.5 1.5 0 0 1 1.4 1l2.5 8"/><path d="M3.5 13.5V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4.5h-5L14 16h-4l-1.5-2.5z"/>',
    construction: '<rect x="2.5" y="7" width="19" height="7" rx="1.5"/><path d="m7 7-3.5 7M12.5 7 9 14M18 7l-3.5 7M5.5 14v6.5M18.5 14v6.5M5.5 4v3M18.5 4v3"/>',
    volume: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    cookie: '<path d="M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3.5-3A3 3 0 0 1 14 5.5 3 3 0 0 1 12 3z"/><path d="M8.5 9.5h.01M9 15h.01M14 15.5h.01M12 12h.01"/>',
    brain: '<path d="M12 5.5a3 3 0 0 0-5.6-1.5A3 3 0 0 0 4 8.5a3.5 3.5 0 0 0 .5 6.4A3 3 0 0 0 9 19a3 3 0 0 0 3-1.5M12 5.5A3 3 0 0 1 17.6 4 3 3 0 0 1 20 8.5a3.5 3.5 0 0 1-.5 6.4A3 3 0 0 1 15 19a3 3 0 0 1-3-1.5M12 5.5v12"/>',
    split: '<path d="M16 3.5h4.5V8M8 3.5H3.5V8M20.5 3.5 13 11v9.5M3.5 3.5 11 11"/>',
    pin: '<path d="M12 16.5V21M8.5 3.5h7l-1 6 3 3.5h-11l3-3.5z"/>',
    dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
    loader: '<path d="M12 3v3M12 18v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M3 12h3M18 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
  };
  // Category & trigger aliases (so callers can use domain words)
  const ALIAS = {
    control_flow: "branch", interface: "keyboard", execute: "terminal", file: "folder", system: "cpu",
    notification: "bell", web: "globe", text: "type", window: "window", media: "music", browser: "compass",
    image_manip: "crop", telegram: "send", settings: "gear", macros: "zap", agent: "network", test: "flask",
    recorder: "record", templates: "template", graph: "workflow", design: "palette", close: "x",
    hotkey: "command", typed_string: "text-cursor", app_focus: "window", file_watch: "file-search",
    window_watch: "eye", clipboard_changed: "clipboard", script: "code", execute_macro: "zap", telegram_message: "send",
  };
  KF.icons = I;
  KF.iconNames = Object.keys(I);
  /** KF.icon(name, {size, class, label, stroke}) → SVG string. Unknown names render a small dot. */
  KF.icon = function (name, opts) {
    opts = opts || {};
    const body = I[name] || I[ALIAS[name]] || I.dot;
    const size = opts.size || 16;
    const cls = "icon" + (opts.class ? " " + opts.class : "");
    const a11y = opts.label ? ` role="img" aria-label="${KF.esc(opts.label)}"` : ' aria-hidden="true"';
    const sw = opts.stroke ? ` style="stroke-width:${opts.stroke}"` : "";
    return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24"${a11y}${sw}>${body}</svg>`;
  };
  KF.iconEl = (name, opts) => KF.frag(KF.icon(name, opts)).firstChild;

  /* ----------------------------------------------------------------------
     3. Logo: modernised flame-on-key from KeyFlowLogo.tsx.
     A Kitchen keycap (face over a firm edge) holding an ember flame.
     KF.logo({size, variant:'auto'|'light'|'dark'|'transparent'|'mono'})
     KF.logoSVG(variant, {wordmark}) → standalone SVG file content.
     ---------------------------------------------------------------------- */
  const LOGO = {
    light: { edge: "#cecece", edgeSh: "#bbbbbb", face: "#ffffff", faceStroke: "#e0e0e0", hi: "#ffffff", f1: "#e8b088", f2: "#c27a50", f3: "#9a5a3c", c1: "#fbe3c8", c2: "#eebd92", word: "#202020" },
    dark: { edge: "#0b0b0b", edgeSh: "#000000", face: "#2a2a2a", faceStroke: "#3a3a3a", hi: "#484848", f1: "#efbb93", f2: "#cd875c", f3: "#a5633f", c1: "#fde8d0", c2: "#f1c49b", word: "#eeeeee" },
  };
  const FLAME_OUT = "M32 14.5C33.2 19.8 37.6 22.6 40.4 26.6 42.4 29.4 43.5 32.3 43.5 35.2 43.5 41.6 38.4 46.5 32 46.5 25.6 46.5 20.5 41.6 20.5 35.2 20.5 31.2 22.4 27.9 25.2 25.4 25.3 28.3 26.6 30.4 28.6 31.3 27.5 25.3 28.9 19.2 32 14.5Z";
  const FLAME_IN = "M32.6 30C34.4 32.4 37 34.4 37 37.6 37 40.5 34.8 42.6 32 42.6 29.2 42.6 27 40.5 27 37.8 27 35.6 28.3 34.2 29.6 33 29.9 34.4 30.7 35.2 31.6 35.5 31.2 33.6 31.6 31.6 32.6 30Z";
  let _logoN = 0;
  function logoMark(variant, uid) {
    if (variant === "mono") {
      // Single colour (currentColor): keycap outline with thicker bottom edge, flame with the core cut out.
      return `<rect x="8.5" y="7.5" width="47" height="46" rx="13" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8.5 41.5A13 13 0 0 0 21.5 54.5H42.5A13 13 0 0 0 55.5 41.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="${FLAME_OUT}${FLAME_IN}" fill="currentColor" fill-rule="evenodd" transform="translate(0 -2)"/>`;
    }
    const c = LOGO[variant === "dark" ? "dark" : "light"];
    const flame = `<defs><linearGradient id="${uid}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.f1}"/><stop offset=".55" stop-color="${c.f2}"/><stop offset="1" stop-color="${c.f3}"/></linearGradient><linearGradient id="${uid}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.c1}"/><stop offset="1" stop-color="${c.c2}"/></linearGradient></defs>`;
    const fl = `<path class="logo-flame" d="${FLAME_OUT}" fill="url(#${uid}f)"/><path class="logo-core" d="${FLAME_IN}" fill="url(#${uid}c)"/>`;
    if (variant === "transparent") {
      // No keycap, no background: flame scaled up to fill the canvas.
      return flame + `<g transform="translate(32 33) scale(1.62) translate(-32 -30.5)">${fl}</g>`;
    }
    return (
      flame +
      `<rect class="logo-edge" x="7" y="10" width="50" height="47" rx="14" fill="${c.edge}"/>` +
      `<rect x="7" y="10" width="50" height="47" rx="14" fill="none" stroke="${c.edgeSh}" stroke-width="1" opacity=".6"/>` +
      `<rect class="logo-face" x="7.5" y="6.5" width="49" height="45" rx="13.5" fill="${c.face}" stroke="${c.faceStroke}" stroke-width="1"/>` +
      `<linearGradient id="${uid}h" gradientUnits="userSpaceOnUse" x1="0" y1="7" x2="0" y2="17"><stop offset="0" stop-color="${c.hi}" stop-opacity=".9"/><stop offset="1" stop-color="${c.hi}" stop-opacity="0"/></linearGradient>` +
      `<path d="M8.5 20A12.5 12.5 0 0 1 21 7.5H43A12.5 12.5 0 0 1 55.5 20" fill="none" stroke="url(#${uid}h)" stroke-width="1"/>` +
      `<g transform="translate(0 -1.5)">${fl}</g>`
    );
  }
  KF.logo = function (opts) {
    opts = opts || {};
    let v = opts.variant || "auto";
    if (v === "auto") v = KF.theme && KF.theme.resolved() === "dark" ? "dark" : "light";
    const size = opts.size || 24;
    const uid = "kfl" + ++_logoN;
    const label = opts.decorative ? 'aria-hidden="true"' : 'role="img" aria-label="KeyFlow"';
    return `<svg class="kf-logo${opts.class ? " " + opts.class : ""}" data-logo-variant="${opts.variant || "auto"}" width="${size}" height="${size}" viewBox="0 0 64 64" ${label}>${logoMark(v, uid)}</svg>`;
  };
  KF.logoSVG = function (variant, opts) {
    opts = opts || {};
    const uid = "kf" + variant;
    const mark = logoMark(variant, uid);
    if (!opts.wordmark) return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64">${mark}</svg>`;
    const word = variant === "dark" ? LOGO.dark.word : variant === "mono" ? "currentColor" : LOGO.light.word;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="192" viewBox="0 0 240 64"><g>${mark}</g><text x="72" y="42" font-family="Inter, 'Segoe UI', sans-serif" font-size="30" font-weight="600" letter-spacing="-0.9" fill="${word}">KeyFlow</text></svg>`;
  };
  KF.logoColors = LOGO;

  /* ----------------------------------------------------------------------
     4. Theme: light / dark / system, persisted in localStorage('kf-theme')
     ---------------------------------------------------------------------- */
  const THEME_KEY = "kf-theme";
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  const _themeFns = [];
  KF.theme = {
    get: () => { try { return localStorage.getItem(THEME_KEY) || "system"; } catch (e) { return "system"; } },
    resolved: () => { const t = KF.theme.get(); return t === "system" ? (mql.matches ? "dark" : "light") : t; },
    set: (t) => { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} KF.theme.apply(); },
    toggle: () => KF.theme.set(KF.theme.resolved() === "dark" ? "light" : "dark"),
    apply: () => {
      const dark = KF.theme.resolved() === "dark";
      document.documentElement.classList.toggle("dark", dark);
      // Re-render in-app logos that follow the theme
      KF.$$('svg.kf-logo[data-logo-variant="auto"]').forEach((svg) => {
        const size = svg.getAttribute("width");
        const cls = (svg.getAttribute("class") || "").replace(/^kf-logo ?/, "");
        svg.outerHTML = KF.logo({ size: +size, class: cls || undefined, decorative: svg.getAttribute("aria-hidden") === "true" });
      });
      _themeFns.forEach((f) => f(KF.theme.resolved()));
      KF.emit("theme", KF.theme.resolved());
    },
    onChange: (fn) => { _themeFns.push(fn); return () => _themeFns.splice(_themeFns.indexOf(fn), 1); },
  };
  mql.addEventListener("change", () => KF.theme.get() === "system" && KF.theme.apply());
  // Apply as early as possible to avoid a flash
  document.documentElement.classList.toggle("dark", KF.theme.resolved() === "dark");

  /* ----------------------------------------------------------------------
     5. Small render helpers returning HTML strings
     ---------------------------------------------------------------------- */
  /** 'Ctrl+Shift+U' → <span class="kbd-group"><kbd class="kbd">Ctrl</kbd>…</span> */
  KF.kbd = (combo) => {
    if (!combo) return "";
    const map = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", win: "Win", cmd: "Ctrl", enter: "↵", esc: "Esc", up: "↑", down: "↓", left: "←", right: "→", space: "Space", tab: "Tab", backspace: "⌫" };
    const parts = String(combo).split("+").map((p) => map[p.trim().toLowerCase()] || p.trim());
    return `<span class="kbd-group">${parts.map((p) => `<kbd class="kbd">${KF.esc(p)}</kbd>`).join("")}</span>`;
  };

  /* ----------------------------------------------------------------------
     6. Buttons & simple controls (return DOM elements)
     ---------------------------------------------------------------------- */
  /**
   * KF.btn(label, {variant, size, icon, iconRight, onClick, tip, kbd, ariaLabel, pressed, disabled, class})
   * variant: 'secondary' (default) | 'primary' | 'accent' | 'ghost' | 'danger' | 'danger-solid'
   * size: 'sm' | 'md' (default) | 'lg'. If label is empty → icon button (needs ariaLabel or tip).
   */
  KF.btn = function (label, o) {
    if (label && typeof label === "object" && !label.nodeType) { o = label; label = o.label; }
    o = o || {};
    const v = o.variant && o.variant !== "secondary" ? " btn-" + o.variant : "";
    const s = o.size && o.size !== "md" ? " btn-" + o.size : "";
    const iconOnly = !label;
    const b = h("button", {
      type: "button",
      class: "btn" + v + s + (iconOnly ? " btn-icon" : "") + (o.class ? " " + o.class : ""),
      "aria-label": o.ariaLabel || (iconOnly ? o.tip : null),
      "aria-pressed": o.pressed == null ? null : String(!!o.pressed),
      "data-tip": o.tip || null,
      "data-tip-kbd": o.kbd && o.tip ? o.kbd : null,
      disabled: o.disabled,
      onClick: o.onClick,
    });
    const lab = h("span.btn-label");
    if (o.icon) lab.appendChild(KF.iconEl(o.icon));
    if (label) lab.appendChild(document.createTextNode(label));
    if (o.iconRight) lab.appendChild(KF.iconEl(o.iconRight));
    if (o.kbd && !o.tip) lab.appendChild(KF.frag(KF.kbd(o.kbd)));
    b.appendChild(lab);
    b.setLoading = (on) => b.setAttribute("data-loading", on ? "true" : "false");
    return b;
  };

  /**
   * KF.tactile(label, {variant:'graphite'|'accent'|'danger'|'light', size:'sm'|'md'|'lg', icon, iconRight, onClick, tip, kbd, ariaLabel})
   * The physical Kitchen button. One per view, for the main action.
   */
  KF.tactile = function (label, o) {
    if (label && typeof label === "object" && !label.nodeType) { o = label; label = o.label; }
    o = o || {};
    const cls = "tactile" + (o.variant && o.variant !== "graphite" ? " tactile-" + o.variant : "") + (o.size && o.size !== "md" ? " tactile-" + o.size : "") + (!label ? " tactile-icon" : "") + (o.class ? " " + o.class : "");
    const face = h("span.tactile-face");
    if (o.icon) face.appendChild(KF.iconEl(o.icon));
    if (label) face.appendChild(h("span", null, label));
    if (o.iconRight) face.appendChild(KF.iconEl(o.iconRight));
    return h("button", { type: "button", class: cls, onClick: o.onClick, "data-tip": o.tip || null, "data-tip-kbd": o.kbd || null, "aria-label": o.ariaLabel || (!label ? o.tip : null), disabled: o.disabled }, face);
  };

  /** KF.holdButton(label, {icon, duration=1200, onConfirm, size}) → press-and-hold destructive button */
  KF.holdButton = function (label, o) {
    o = o || {};
    const dur = o.duration || 1200;
    const b = KF.btn(label, { icon: o.icon || "trash", size: o.size, variant: "danger", class: "btn-hold", tip: o.tip || "Hold to confirm" });
    const fill = h("span.hold-fill", { "aria-hidden": "true" });
    b.insertBefore(fill, b.firstChild);
    let t = null;
    const start = (e) => {
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
      if (e.type === "keydown") { if (e.repeat) return; e.preventDefault(); }
      b.dataset.holding = "true";
      fill.style.transitionDuration = dur + "ms"; // slow, linear: the user is deciding
      t = setTimeout(() => { stop(); o.onConfirm && o.onConfirm(); }, dur);
    };
    const stop = () => { clearTimeout(t); b.dataset.holding = "false"; fill.style.transitionDuration = ""; }; // snap back 200ms
    b.addEventListener("pointerdown", start);
    b.addEventListener("keydown", start);
    ["pointerup", "pointerleave", "pointercancel", "keyup", "blur"].forEach((ev) => b.addEventListener(ev, stop));
    return b;
  };

  /** KF.switch({checked, onChange(checked), label, ariaLabel, size:'sm', disabled}) → <button role=switch> (or <label> wrapper when label given; the button is wrapper.switch) */
  KF.switch = function (o) {
    o = o || {};
    const b = h("button", { type: "button", role: "switch", class: "switch" + (o.size === "sm" ? " switch-sm" : ""), "aria-checked": String(!!o.checked), "aria-label": o.label ? null : o.ariaLabel, disabled: o.disabled });
    b.setChecked = (v, silent) => { b.setAttribute("aria-checked", String(!!v)); if (!silent && o.onChange) o.onChange(!!v); };
    Object.defineProperty(b, "checked", { get: () => b.getAttribute("aria-checked") === "true" });
    b.addEventListener("click", (e) => { e.stopPropagation(); b.setChecked(!b.checked); });
    if (!o.label) return b;
    const w = h("label.switch-label", null, b, h("span", null, o.label));
    w.switch = b; // (label.control also returns it natively)
    return w;
  };

  /** KF.checkbox({checked, indeterminate, label, onChange(checked), disabled}) → <label.check-label> (input is .input) */
  KF.checkbox = function (o) {
    o = o || {};
    const i = h("input.checkbox", { type: "checkbox", checked: o.checked, disabled: o.disabled, "aria-label": o.label ? null : o.ariaLabel });
    if (o.indeterminate) i.indeterminate = true;
    i.addEventListener("change", () => o.onChange && o.onChange(i.checked));
    const l = h("label.check-label", null, i, o.label ? h("span", null, o.label) : null);
    l.input = i;
    return l;
  };

  /**
   * KF.segmented({options:[{value,label,icon,tip}], value, onChange(value), size:'sm', block, ariaLabel})
   * Sliding thumb (transition = interruptible). Arrow keys move selection. el.setValue(v).
   */
  KF.segmented = function (o) {
    const wrap = h("div", { class: "seg" + (o.size === "sm" ? " seg-sm" : "") + (o.block ? " seg-block" : ""), role: "radiogroup", "aria-label": o.ariaLabel || null });
    const thumb = h("span.seg-thumb", { "aria-hidden": "true", "data-instant": "" });
    wrap.appendChild(thumb);
    let value = o.value != null ? o.value : o.options[0].value;
    const items = o.options.map((opt) =>
      h("button", { type: "button", class: "seg-item", role: "radio", "aria-checked": String(opt.value === value), tabindex: opt.value === value ? "0" : "-1", "data-value": opt.value, "data-tip": opt.tip || null, "aria-label": !opt.label ? opt.tip : null, onClick: () => set(opt.value, true) },
        opt.icon ? KF.iconEl(opt.icon) : null, opt.label || null));
    items.forEach((i) => wrap.appendChild(i));
    function place() {
      const cur = items.find((i) => i.dataset.value == value);
      if (!cur || !cur.offsetWidth) return;
      thumb.style.width = cur.offsetWidth + "px";
      thumb.style.transform = `translateX(${cur.offsetLeft}px)`;
    }
    function set(v, user) {
      if (v === value && user) return;
      value = v;
      items.forEach((i) => { const on = i.dataset.value == v; i.setAttribute("aria-checked", String(on)); i.tabIndex = on ? 0 : -1; });
      if (KF.lastInput() === "keyboard") thumb.setAttribute("data-instant", ""); else thumb.removeAttribute("data-instant");
      place();
      if (user && o.onChange) o.onChange(v);
    }
    wrap.addEventListener("keydown", (e) => {
      const idx = items.findIndex((i) => i.dataset.value == value);
      let n = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (idx + 1) % items.length;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (idx - 1 + items.length) % items.length;
      if (n == null) return;
      e.preventDefault();
      const opt = o.options[n];
      set(opt.value, true);
      items[n].focus();
    });
    const ro = new ResizeObserver(() => { thumb.setAttribute("data-instant", ""); place(); requestAnimationFrame(() => thumb.removeAttribute("data-instant")); });
    ro.observe(wrap);
    wrap.setValue = (v) => set(v, false);
    Object.defineProperty(wrap, "value", { get: () => value });
    return wrap;
  };

  /** KF.tabs({tabs:[{value,label,icon,count}], value, onChange(value), ariaLabel}) → div.tabs[role=tablist] with sliding indicator */
  KF.tabs = function (o) {
    const wrap = h("div.tabs", { role: "tablist", "aria-label": o.ariaLabel || null });
    const ind = h("span.tabs-indicator", { "aria-hidden": "true", "data-instant": "" });
    let value = o.value != null ? o.value : o.tabs[0].value;
    const items = o.tabs.map((t) =>
      h("button", { type: "button", class: "tab", role: "tab", "aria-selected": String(t.value === value), tabindex: t.value === value ? "0" : "-1", "data-value": t.value, onClick: () => set(t.value, true) },
        t.icon ? KF.iconEl(t.icon, { size: 14 }) : null, t.label, t.count != null ? h("span.count", null, String(t.count)) : null));
    items.forEach((i) => wrap.appendChild(i));
    wrap.appendChild(ind);
    function place() {
      const cur = items.find((i) => i.dataset.value == value);
      if (!cur || !cur.offsetWidth) return;
      ind.style.width = cur.offsetWidth + "px";
      ind.style.transform = `translateX(${cur.offsetLeft}px)`;
    }
    function set(v, user) {
      value = v;
      items.forEach((i) => { const on = i.dataset.value == v; i.setAttribute("aria-selected", String(on)); i.tabIndex = on ? 0 : -1; });
      if (KF.lastInput() === "keyboard") ind.setAttribute("data-instant", ""); else ind.removeAttribute("data-instant");
      place();
      if (user && o.onChange) o.onChange(v);
    }
    wrap.addEventListener("keydown", (e) => {
      const idx = items.findIndex((i) => i.dataset.value == value);
      let n = null;
      if (e.key === "ArrowRight") n = (idx + 1) % items.length;
      if (e.key === "ArrowLeft") n = (idx - 1 + items.length) % items.length;
      if (n == null) return;
      e.preventDefault(); set(o.tabs[n].value, true); items[n].focus();
    });
    new ResizeObserver(() => { ind.setAttribute("data-instant", ""); place(); requestAnimationFrame(() => ind.removeAttribute("data-instant")); }).observe(wrap);
    wrap.setValue = (v) => set(v, false);
    Object.defineProperty(wrap, "value", { get: () => value });
    return wrap;
  };

  /* ----------------------------------------------------------------------
     7. Popover & menu (origin-aware, outside-click + Esc, focus return)
     ---------------------------------------------------------------------- */
  const _open = [];
  /**
   * KF.popover(anchor, content(Node|html string), {placement:'bottom-start'|'bottom-end'|'bottom'|'top-start'|'top-end'|'right-start'|'left-start', offset:6, class, onClose, width, focus:true, keepOthers})
   * → {el, close, reposition}
   * keepOthers: leave other open popovers alone. Defaults to true when the anchor sits inside an
   * open popover; the new one then nests: clicks inside it don't close the parent, closing the
   * parent closes it too.
   */
  KF.popover = function (anchor, content, o) {
    o = o || {};
    const parent = _open.slice().reverse().find((p) => p.el.contains(anchor)) || null;
    const keep = o.keepOthers != null ? !!o.keepOthers : !!parent;
    if (!keep) KF.closePopovers();
    const el = h("div", { class: "popover" + (o.class ? " " + o.class : ""), "data-state": "closed", role: o.role || "dialog", tabindex: "-1" });
    if (o.width) el.style.width = typeof o.width === "number" ? o.width + "px" : o.width;
    if (typeof content === "string") el.appendChild(KF.frag(content)); else if (content) el.appendChild(content);
    if (KF.lastInput() === "keyboard") el.setAttribute("data-instant", "");
    document.body.appendChild(el);
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const pw = el.offsetWidth, ph = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, off = o.offset == null ? 6 : o.offset;
      let [side, align] = (o.placement || "bottom-start").split("-");
      if (side === "bottom" && r.bottom + off + ph > vh - 8 && r.top - off - ph > 8) side = "top";
      else if (side === "top" && r.top - off - ph < 8) side = "bottom";
      if (side === "right" && r.right + off + pw > vw - 8) side = "left";
      let x, y, ox, oy;
      if (side === "bottom" || side === "top") {
        y = side === "bottom" ? r.bottom + off : r.top - off - ph;
        oy = side === "bottom" ? "top" : "bottom";
        if (align === "end") { x = r.right - pw; ox = "right"; }
        else if (!align) { x = r.left + r.width / 2 - pw / 2; ox = "center"; }
        else { x = r.left; ox = "left"; }
      } else {
        x = side === "right" ? r.right + off : r.left - off - pw;
        ox = side === "right" ? "left" : "right";
        y = align === "end" ? r.bottom - ph : r.top;
        oy = align === "end" ? "bottom" : "top";
      }
      x = KF.clamp(x, 8, vw - pw - 8);
      y = KF.clamp(y, 8, vh - ph - 8);
      el.style.left = Math.round(x) + "px";
      el.style.top = Math.round(y) + "px";
      el.style.setProperty("--origin", `${oy} ${ox}`);
    };
    place();
    el.getBoundingClientRect();
    requestAnimationFrame(() => (el.dataset.state = "open"));
    anchor.setAttribute("aria-expanded", "true");
    const api = { el, anchor, reposition: place, close: null, children: [] };
    if (parent && keep) parent.children.push(api);
    const inside = (t) => el.contains(t) || anchor.contains(t) || api.children.some((c) => c.el.contains(t));
    const onDown = (e) => { if (!inside(e.target)) api.close(); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); api.close(true); } };
    setTimeout(() => document.addEventListener("pointerdown", onDown, true), 0);
    el.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    let closed = false;
    api.close = (returnFocus) => {
      if (closed) return;
      closed = true;
      api.children.slice().forEach((c) => c.close(false));
      if (parent) { const j = parent.children.indexOf(api); if (j >= 0) parent.children.splice(j, 1); }
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", place);
      anchor.setAttribute("aria-expanded", "false");
      el.dataset.state = "closed";
      const i = _open.indexOf(api); if (i >= 0) _open.splice(i, 1);
      setTimeout(() => el.remove(), el.hasAttribute("data-instant") ? 0 : 160);
      if (returnFocus !== false && (returnFocus || el.contains(document.activeElement))) anchor.focus({ preventScroll: true });
      o.onClose && o.onClose();
    };
    _open.push(api);
    if (o.focus !== false) requestAnimationFrame(() => { const f = el.querySelector("[autofocus], input, textarea, select") || el; f.focus({ preventScroll: true }); });
    return api;
  };
  KF.closePopovers = () => _open.slice().forEach((p) => p.close(false));

  /**
   * KF.menu(anchor, items, opts) → popover api
   * items: [{label, icon, kbd, danger, disabled, checked, description, onSelect()}, {sep:true}, {heading:'Group'}]
   * opts: placement (default 'bottom-start'), width, keepOthers (see KF.popover; auto inside a popover).
   */
  KF.menu = function (anchor, items, o) {
    o = o || {};
    const m = h("div.menu", { role: "menu", tabindex: "-1" });
    const btns = [];
    items.forEach((it) => {
      if (!it) return;
      if (it.sep) return m.appendChild(h("div.menu-sep", { role: "separator" }));
      if (it.heading) return m.appendChild(h("div.menu-label", null, it.heading));
      const b = h("button", { type: "button", class: "menu-item" + (it.danger ? " is-danger" : ""), role: it.checked != null ? "menuitemradio" : "menuitem", tabindex: "-1", "aria-disabled": it.disabled ? "true" : null, "aria-checked": it.checked != null ? String(!!it.checked) : null },
        it.icon ? KF.iconEl(it.icon) : null,
        h("span.grow.t-trunc", null, it.label),
        it.checked ? h("span.menu-check", { html: KF.icon("check", { size: 14 }) }) : null,
        it.kbd ? h("span.menu-kbd", { html: KF.kbd(it.kbd) }) : null);
      b.addEventListener("click", () => { if (it.disabled) return; api.close(true); it.onSelect && it.onSelect(); });
      b.addEventListener("pointermove", () => highlight(btns.indexOf(b)));
      btns.push(b);
      m.appendChild(b);
    });
    let hi = -1;
    function highlight(i) {
      btns.forEach((b, j) => (j === i ? b.setAttribute("data-highlighted", "") : b.removeAttribute("data-highlighted")));
      hi = i;
      if (btns[i]) btns[i].focus({ preventScroll: true });
    }
    m.addEventListener("keydown", (e) => {
      const en = btns.map((b, i) => (b.getAttribute("aria-disabled") ? -1 : i)).filter((i) => i >= 0);
      const p = en.indexOf(hi);
      if (e.key === "ArrowDown") { e.preventDefault(); highlight(en[(p + 1) % en.length]); }
      else if (e.key === "ArrowUp") { e.preventDefault(); highlight(en[(p - 1 + en.length) % en.length]); }
      else if (e.key === "Home") { e.preventDefault(); highlight(en[0]); }
      else if (e.key === "End") { e.preventDefault(); highlight(en[en.length - 1]); }
      else if (e.key === "Tab") { e.preventDefault(); api.close(true); }
      else if (e.key.length === 1 && /\S/.test(e.key)) {
        const k = e.key.toLowerCase();
        const n = en.find((i) => i > hi && btns[i].textContent.trim().toLowerCase().startsWith(k)) ?? en.find((i) => btns[i].textContent.trim().toLowerCase().startsWith(k));
        if (n != null) highlight(n);
      }
    });
    const api = KF.popover(anchor, m, Object.assign({ placement: "bottom-start", role: "presentation", focus: false }, o));
    api.el.classList.add("popover-menu");
    requestAnimationFrame(() => {
      if (KF.lastInput() === "keyboard") highlight(btns.findIndex((b) => !b.getAttribute("aria-disabled")));
      else m.focus({ preventScroll: true });
    });
    return api;
  };

  /**
   * KF.select({options:[{value,label,icon,description}], value, onChange(value), placeholder, size, width, ariaLabel, keepOthers})
   * keepOthers is passed to the menu; inside a popover it defaults to true, so a select works there.
   * Custom select: trigger button + menu with checkmarks. el.value / el.setValue(v)
   */
  KF.select = function (o) {
    let value = o.value;
    const valEl = h("span.select-value");
    const b = h("button", { type: "button", class: "btn select-trigger" + (o.size === "sm" ? " btn-sm" : ""), "aria-haspopup": "menu", "aria-label": o.ariaLabel || null }, valEl, KF.iconEl("chevrons-up-down"));
    if (o.width) b.style.width = typeof o.width === "number" ? o.width + "px" : o.width;
    const render = () => {
      const cur = o.options.find((x) => x.value === value);
      valEl.textContent = cur ? cur.label : o.placeholder || "Select…";
      valEl.classList.toggle("is-placeholder", !cur);
    };
    render();
    b.addEventListener("click", () =>
      KF.menu(b, o.options.map((opt) => ({ label: opt.label, icon: opt.icon, checked: opt.value === value, onSelect: () => { value = opt.value; render(); o.onChange && o.onChange(value); } })), { width: Math.max(b.offsetWidth, 160), keepOthers: o.keepOthers }));
    b.setValue = (v) => { value = v; render(); };
    Object.defineProperty(b, "value", { get: () => value });
    return b;
  };

  /* ----------------------------------------------------------------------
     8. Tooltip: delegated via [data-tip] (+ optional data-tip-kbd, data-tip-side)
     First one waits 450ms, neighbours open instantly within 400ms (Emil).
     ---------------------------------------------------------------------- */
  const tip = { el: null, timer: null, target: null, warmUntil: 0 };
  function showTip(target, instant) {
    const text = target.getAttribute("data-tip");
    if (!text) return;
    // data-tip-when="collapsed": only while the sidebar is collapsed (the label is visible otherwise)
    if (target.getAttribute("data-tip-when") === "collapsed" && KF.sidebar && KF.sidebar.get() === "expanded") return;
    if (!tip.el) { tip.el = h("div.tooltip", { role: "tooltip", id: "kf-tooltip", "data-state": "closed" }); document.body.appendChild(tip.el); }
    const k = target.getAttribute("data-tip-kbd");
    tip.el.innerHTML = KF.esc(text) + (k ? KF.kbd(k) : "");
    tip.el.toggleAttribute("data-instant", !!instant);
    tip.el.dataset.state = "closed";
    const r = target.getBoundingClientRect();
    const tw = tip.el.offsetWidth, th = tip.el.offsetHeight;
    let side = target.getAttribute("data-tip-side") || "bottom";
    if (side === "bottom" && r.bottom + 6 + th > window.innerHeight - 4) side = "top";
    if (side === "top" && r.top - 6 - th < 4) side = "bottom";
    let x, y, origin;
    if (side === "right") { x = r.right + 6; y = r.top + r.height / 2 - th / 2; origin = "left center"; }
    else if (side === "left") { x = r.left - 6 - tw; y = r.top + r.height / 2 - th / 2; origin = "right center"; }
    else { x = r.left + r.width / 2 - tw / 2; y = side === "top" ? r.top - 6 - th : r.bottom + 6; origin = (side === "top" ? "bottom" : "top") + " center"; }
    tip.el.style.left = KF.clamp(x, 4, window.innerWidth - tw - 4) + "px";
    tip.el.style.top = KF.clamp(y, 4, window.innerHeight - th - 4) + "px";
    tip.el.style.setProperty("--origin", origin);
    tip.el.getBoundingClientRect();
    tip.el.dataset.state = "open";
    target.setAttribute("aria-describedby", "kf-tooltip");
    tip.target = target;
  }
  function hideTip() {
    clearTimeout(tip.timer);
    if (tip.el && tip.el.dataset.state === "open") { tip.warmUntil = Date.now() + 400; tip.el.dataset.state = "closed"; }
    if (tip.target) tip.target.removeAttribute("aria-describedby");
    tip.target = null;
  }
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (t === tip.target) return;
    hideTip();
    if (!t || e.pointerType === "touch") return;
    if (Date.now() < tip.warmUntil) showTip(t, true);
    else tip.timer = setTimeout(() => showTip(t, false), 450);
  });
  document.addEventListener("focusin", (e) => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (t && KF.lastInput() === "keyboard") { hideTip(); showTip(t, true); }
  });
  document.addEventListener("focusout", hideTip);
  document.addEventListener("pointerdown", hideTip, true);
  document.addEventListener("keydown", (e) => e.key === "Escape" && hideTip());
  document.addEventListener("scroll", hideTip, true);
  /** KF.tooltip(el, text, {kbd, side}): sets the data attributes */
  KF.tooltip = (el, text, o) => { el.setAttribute("data-tip", text); if (o && o.kbd) el.setAttribute("data-tip-kbd", o.kbd); if (o && o.side) el.setAttribute("data-tip-side", o.side); return el; };

  /* ----------------------------------------------------------------------
     9. Dialog / confirm / prompt (focus trap, Esc, backdrop click)
     ---------------------------------------------------------------------- */
  /**
   * KF.dialog({title, description, content(Node|html), actions:[{label, variant, icon, onClick(close), autofocus, tactile}], size:'md'|'lg'|'xl', hint(html), onClose, dismissable=true, class})
   * class: extra class(es) on the .dialog element, for screen-scoped styling.
   * → {el, body, close}
   */
  KF.dialog = function (o) {
    const prev = document.activeElement;
    const id = KF.uid("dlg");
    const body = h("div.dialog-body.scroll");
    if (typeof o.content === "string") body.innerHTML = o.content; else if (o.content) body.appendChild(o.content);
    const foot = h("div.dialog-foot");
    if (o.hint) foot.appendChild(h("div.foot-hint", { html: o.hint }));
    const card = h("div.dialog-card", null,
      h("div.dialog-head", null,
        h("div.grow", null, h("h2.dialog-title", { id: id + "-t" }, o.title || ""), o.description ? h("p.dialog-desc", { id: id + "-d" }, o.description) : null),
        o.dismissable === false ? null : KF.btn("", { icon: "x", variant: "ghost", size: "sm", ariaLabel: "Close", onClick: () => close() })),
      body);
    const dlg = h("div", { class: "dialog" + (o.size && o.size !== "md" ? " dialog-" + o.size : "") + (o.class ? " " + o.class : ""), role: "dialog", "aria-modal": "true", "aria-labelledby": id + "-t", "aria-describedby": o.description ? id + "-d" : null }, card);
    (o.actions || []).forEach((a) => {
      const b = a.tactile
        ? KF.tactile(a.label, { variant: a.variant, icon: a.icon, size: "sm", onClick: () => a.onClick ? a.onClick(close) : close() })
        : KF.btn(a.label, { variant: a.variant, icon: a.icon, onClick: () => (a.onClick ? a.onClick(close) : close()) });
      if (a.autofocus) b.setAttribute("autofocus", "");
      foot.appendChild(b);
    });
    if ((o.actions && o.actions.length) || o.hint) dlg.appendChild(foot);
    const back = h("div.dialog-backdrop", { "data-state": "closed" }, dlg);
    back.addEventListener("pointerdown", (e) => { if (e.target === back && o.dismissable !== false) close(); });
    back.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && o.dismissable !== false) { e.stopPropagation(); close(); }
      if (e.key === "Tab") {
        const f = KF.$$('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])', dlg).filter((x) => x.offsetParent);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    });
    document.body.appendChild(back);
    back.getBoundingClientRect();
    requestAnimationFrame(() => (back.dataset.state = "open"));
    requestAnimationFrame(() => { const f = dlg.querySelector("[autofocus]") || dlg.querySelector("input, textarea, select") || foot.querySelector(".btn-primary, .tactile, .btn-accent") || dlg.querySelector("button"); f && f.focus(); });
    let closed = false;
    function close(result) {
      if (closed) return;
      closed = true;
      back.dataset.state = "closed";
      setTimeout(() => back.remove(), 160);
      prev && prev.focus && prev.focus({ preventScroll: true });
      o.onClose && o.onClose(result);
    }
    return { el: dlg, body, close };
  };

  /** KF.confirm({title, description, confirmLabel='Confirm', cancelLabel='Cancel', danger}) → Promise<boolean> */
  KF.confirm = (o) => new Promise((res) => {
    let done = false;
    KF.dialog({
      title: o.title, description: o.description, content: o.content,
      onClose: () => !done && res(false),
      actions: [
        { label: o.cancelLabel || "Cancel", onClick: (c) => { done = true; res(false); c(); } },
        { label: o.confirmLabel || "Confirm", variant: o.danger ? "danger-solid" : "primary", autofocus: true, onClick: (c) => { done = true; res(true); c(); } },
      ],
    });
  });

  /** KF.prompt({title, description, label, value, placeholder, confirmLabel='Save'}) → Promise<string|null> */
  KF.prompt = (o) => new Promise((res) => {
    let done = false;
    const input = h("input.input", { value: o.value || "", placeholder: o.placeholder || "", autofocus: "" });
    const field = h("label.field", null, o.label ? h("span.field-label", null, o.label) : null, input);
    const ok = (c) => { done = true; res(input.value.trim()); c(); };
    const d = KF.dialog({ title: o.title, description: o.description, content: field, onClose: () => !done && res(null), actions: [{ label: "Cancel" }, { label: o.confirmLabel || "Save", variant: "primary", onClick: ok }] });
    input.addEventListener("keydown", (e) => e.key === "Enter" && ok(d.close));
    requestAnimationFrame(() => input.select());
  });

  /* ----------------------------------------------------------------------
     10. Toasts (transitions, max 3, pause on hover & hidden tab)
     ---------------------------------------------------------------------- */
  let toaster = null;
  /**
   * KF.toast(title | {title, description, type:'success'|'error'|'warning'|'info', icon, action:{label,onClick}, duration=4000})
   * → {dismiss}
   */
  KF.toast = function (o, extra) {
    if (typeof o === "string") o = Object.assign({ title: o }, extra || {});
    if (!toaster) { toaster = h("section.toaster", { "aria-live": "polite", "aria-label": "Notifications" }); document.body.appendChild(toaster); }
    const type = o.type || "info";
    const icon = o.icon || { success: "check-circle", error: "x-circle", warning: "alert-triangle", info: "info" }[type];
    const t = h("div", { class: "toast toast-" + type, role: type === "error" ? "alert" : "status", "data-state": "entering" },
      h("span.toast-icon", { html: KF.icon(icon) }),
      h("div.toast-body", null, h("div.toast-title", null, o.title), o.description ? h("div.toast-desc", null, o.description) : null),
      h("div.toast-actions", null,
        o.action ? KF.btn(o.action.label, { size: "sm", onClick: () => { o.action.onClick && o.action.onClick(); dismiss(); } }) : null,
        KF.btn("", { icon: "x", size: "sm", variant: "ghost", ariaLabel: "Dismiss", onClick: () => dismiss() })));
    toaster.appendChild(t);
    const all = KF.$$(".toast", toaster).filter((x) => x.dataset.state !== "exiting");
    if (all.length > 3) all[0]._dismiss && all[0]._dismiss();
    t.getBoundingClientRect();
    requestAnimationFrame(() => (t.dataset.state = "open"));
    let remaining = o.duration || 4000, started = Date.now(), timer = null, paused = false;
    const run = () => { started = Date.now(); timer = setTimeout(dismiss, remaining); };
    const pause = () => { if (paused) return; paused = true; clearTimeout(timer); remaining -= Date.now() - started; };
    const resume = () => { if (!paused) return; paused = false; run(); };
    t.addEventListener("pointerenter", pause);
    t.addEventListener("pointerleave", resume);
    const vis = () => (document.hidden ? pause() : resume());
    document.addEventListener("visibilitychange", vis);
    function dismiss() {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", vis);
      t.dataset.state = "exiting";
      setTimeout(() => t.remove(), 220);
    }
    t._dismiss = dismiss;
    if (o.duration !== Infinity) run();
    return { dismiss, el: t };
  };

  /* ----------------------------------------------------------------------
     11. Empty state, sparkline, screen helpers
     ---------------------------------------------------------------------- */
  /** KF.empty({icon, title, description, actions:[Node]}) → div.empty */
  KF.empty = (o) => h("div.empty", null,
    h("div.empty-art", { html: KF.icon(o.icon || "inbox") }),
    h("div.empty-title", null, o.title),
    o.description ? h("p.empty-desc", null, o.description) : null,
    o.actions && o.actions.length ? h("div.empty-actions", null, o.actions) : null);

  /** KF.sparkline(values, {w=120, h=32, stroke='var(--accent)', fill=true, strokeWidth=1.5}) → SVG string */
  KF.sparkline = (vals, o) => {
    o = o || {};
    const w = o.w || 120, hh = o.h || 32, sw = o.strokeWidth || 1.5;
    const min = o.min != null ? o.min : Math.min(...vals), max = o.max != null ? o.max : Math.max(...vals);
    const sx = w / Math.max(1, vals.length - 1), sy = (hh - sw * 2) / (max - min || 1);
    const pts = vals.map((v, i) => [i * sx, hh - sw - (v - min) * sy]);
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
    const stroke = o.stroke || "var(--accent)";
    const gid = KF.uid("sg");
    const fill = o.fill === false ? "" : `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${stroke}" stop-opacity=".18"/><stop offset="1" stop-color="${stroke}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${w} ${hh}L0 ${hh}Z" fill="url(#${gid})"/>`;
    return `<svg class="sparkline" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" aria-hidden="true">${fill}<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  };

  /** KF.copyText(text, {toast:'Copied'}) → Promise<boolean>. Falls back to execCommand on file:// */
  KF.copyText = async (text, o) => {
    o = o || {};
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (e) {
      const ta = h("textarea", { style: "position:fixed;opacity:0;pointer-events:none" }, text);
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
      ta.remove();
    }
    if (o.toast !== false) KF.toast(ok ? { type: "success", title: o.toast || "Copied to clipboard", duration: 2000 } : { type: "error", title: "Copy failed" });
    return ok;
  };
  /** KF.download(filename, text, mime='text/plain'): saves a generated file from the page */
  KF.download = (filename, text, mime) => {
    const url = URL.createObjectURL(new Blob([text], { type: mime || "text/plain" }));
    const a = h("a", { href: url, download: filename, style: "display:none" });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** KF.screen(name, view) → creates <div class="scr-<name> page"> inside view and returns it. */
  KF.screen = (name, view) => { const el = h("div", { class: "scr-" + name + " page" }); view.appendChild(el); return el; };

  /** KF.pageHead({title, sub, icon, actions:[Node]}) → div.page-head */
  KF.pageHead = (o) => h("header.page-head", null,
    o.icon ? h("span.cat-icon", { html: KF.icon(o.icon) }) : null,
    h("div", null, h("h1.page-title", null, o.title), o.sub ? h("p.page-sub", null, o.sub) : null),
    o.actions ? h("div.page-actions", null, o.actions) : null);

  /* ----------------------------------------------------------------------
     12. Domain: categories, action metadata, descriptions
     ---------------------------------------------------------------------- */
  // Generated from src/models/action.ts ACTION_REGISTRY: [type, name, category, description]
  const ACTION_REGISTRY = [["copy","Copy","clipboard","Copy selection to clipboard (Ctrl+C)"],
    ["cut","Cut","clipboard","Cut selection to clipboard (Ctrl+X)"],
    ["paste","Paste","clipboard","Paste from clipboard (Ctrl+V)"],
    ["set_clipboard_text","Set Clipboard to Text","clipboard","Set the system clipboard to specified text"],
    ["filter_clipboard","Filter Clipboard","clipboard","Transform clipboard contents"],
    ["named_clipboard_save","Save to Named Clipboard","clipboard","Save clipboard to a named slot"],
    ["named_clipboard_restore","Restore Named Clipboard","clipboard","Restore clipboard from a named slot"],
    ["set_clipboard_to_image","Set Clipboard to Image","clipboard","Copy an image file to the clipboard"],
    ["display_clipboard","Display Clipboard","clipboard","Show current clipboard contents in a popup"],
    ["search_replace_clipboard","Search & Replace Clipboard","clipboard","Search and replace text in clipboard"],
    ["set_clipboard_to_past","Set Clipboard to Past","clipboard","Restore from clipboard history by index"],
    ["remove_clipboard_flavors","Remove Formatting","clipboard","Strip rich text formatting, keep plain text"],
    ["apply_style_to_clipboard","Apply Style to Clipboard","clipboard","Apply font/size/color formatting to clipboard RTF"],
    ["set_clipboard_to_file_ref","Set Clipboard to File","clipboard","Put a file path on clipboard as a file drop"],
    ["type_keystroke","Type a Keystroke","interface","Simulate a keyboard shortcut"],
    ["type_text","Type Text","interface","Type text character by character"],
    ["insert_text_by_pasting","Insert Text by Pasting","interface","Insert text via clipboard paste (faster)"],
    ["move_click_mouse","Move and Click Mouse","interface","Move mouse to position and click"],
    ["press_button","Press Mouse Button","interface","Press or release a mouse button"],
    ["scroll_wheel","Scroll Wheel","interface","Scroll the mouse wheel"],
    ["pause","Pause","interface","Wait for a specified duration"],
    ["type_modifiers","Type Modifiers","interface","Hold modifier keys for a duration"],
    ["simulate_hardware_key","Simulate Hardware Key","interface","Send a low-level hardware scan code"],
    ["if_then_else","If Then Else","control_flow","Conditional branching based on a condition"],
    ["repeat","Repeat","control_flow","Repeat actions N times"],
    ["while_loop","While","control_flow","Repeat while condition is true"],
    ["until_loop","Until","control_flow","Repeat until condition becomes true"],
    ["for_each","For Each","control_flow","Iterate over lines, files, or list items"],
    ["try_catch","Try / Catch","control_flow","Catch errors from actions"],
    ["execute_macro","Execute Macro","control_flow","Run another macro by name (waits for completion)"],
    ["cancel_macro","Cancel Macro","control_flow","Stop executing the current macro"],
    ["comment","Comment","control_flow","A note that does nothing when executed"],
    ["group","Group","control_flow","Visual grouping of actions (collapsible)"],
    ["switch_case","Switch / Case","control_flow","Match a variable against multiple values"],
    ["pause_until","Pause Until","control_flow","Wait until a condition is met"],
    ["break_from_loop","Break","control_flow","Exit the current loop immediately"],
    ["continue_loop","Continue","control_flow","Skip to the next loop iteration"],
    ["throw","Throw Error","control_flow","Throw an error (caught by Try/Catch)"],
    ["assert","Assert","control_flow","Test a condition, error if false"],
    ["set_action_delay","Set Action Delay","control_flow","Set delay between all subsequent actions"],
    ["retry_this_loop","Retry Loop","control_flow","Restart the current loop iteration"],
    ["execute_subroutine","Execute Subroutine","control_flow","Call a named subroutine macro"],
    ["return_from_subroutine","Return from Subroutine","control_flow","Return a value from a subroutine"],
    ["semaphore_lock","Semaphore Lock","control_flow","Acquire a named lock (blocks if held)"],
    ["semaphore_unlock","Semaphore Unlock","control_flow","Release a named lock"],
    ["trigger_macro_by_name","Trigger Macro","control_flow","Fire another macro (fire-and-forget)"],
    ["cancel_specific_macro","Cancel Specific Macro","control_flow","Stop a running macro by name"],
    ["cancel_all_macros","Cancel All Macros","control_flow","Stop all running macros"],
    ["cancel_other_macros","Cancel Other Macros","control_flow","Stop all macros except this one"],
    ["enable_disable_macro","Enable/Disable Macro","control_flow","Enable or disable a macro or group"],
    ["debugger_breakpoint","Breakpoint","control_flow","Pause here when debugging"],
    ["clear_typed_string_buffer","Clear Typed String Buffer","control_flow","Reset the typed-string trigger buffer"],
    ["open_file","Open File / Folder","file","Open a file or folder with default application"],
    ["move_file","Move / Rename File","file","Move or rename a file or folder"],
    ["copy_file","Copy File","file","Copy a file or folder"],
    ["trash_file","Move to Trash","file","Move a file to the Recycle Bin"],
    ["delete_file","Delete File","file","Permanently delete a file"],
    ["create_folder","Create Folder","file","Create a new directory"],
    ["read_file","Read File","file","Read file contents into a variable"],
    ["write_file","Write to File","file","Write or append text to a file"],
    ["get_file_attribute","Get File Attribute","file","Get file size, date, or other attributes"],
    ["rename_file","Rename File","file","Rename a file without moving it"],
    ["duplicate_file","Duplicate File","file","Copy with auto-numbered suffix"],
    ["reveal_file","Reveal in Explorer","file","Show file in Windows Explorer"],
    ["create_unique_file","Create Unique File","file","Create file with auto-increment if exists"],
    ["set_file_attribute","Set File Attribute","file","Set read-only, hidden, or timestamp"],
    ["recursive_delete","Delete Folder Recursively","file","Delete a folder and all its contents"],
    ["activate_app","Activate Application","system","Bring an application to the foreground"],
    ["quit_app","Quit Application","system","Close an application"],
    ["hide_app","Hide / Show Application","system","Minimize or restore a window"],
    ["system_sleep","System Sleep","system","Put the system to sleep"],
    ["set_volume","Set Volume","system","Set the system audio volume"],
    ["set_brightness","Set Brightness","system","Set the display brightness"],
    ["restart_computer","Restart Computer","system","Restart the computer"],
    ["shut_down_computer","Shut Down Computer","system","Shut down the computer"],
    ["log_out","Log Out","system","Log out the current user"],
    ["start_screen_saver","Start Screen Saver","system","Activate the screen saver"],
    ["sleep_screen","Sleep Screen","system","Turn off the display"],
    ["wake_screen","Wake Screen","system","Turn on the display"],
    ["toggle_mute","Toggle Mute","system","Toggle system audio mute"],
    ["set_audio_device","Set Audio Device","system","Switch default audio input or output device"],
    ["set_dark_mode","Set Dark Mode","system","Toggle Windows dark/light mode"],
    ["set_screen_resolution","Set Screen Resolution","system","Change display resolution"],
    ["set_desktop_image","Set Desktop Wallpaper","system","Change the desktop wallpaper"],
    ["play_sound","Play Sound","system","Play a WAV sound file"],
    ["activate_last_app","Activate Last Application","system","Switch to the previous application (Alt+Tab)"],
    ["activate_next_app","Activate Next Application","system","Cycle to the next application"],
    ["quit_all_apps","Quit All Applications","system","Close all running applications"],
    ["quit_other_apps","Quit Other Applications","system","Close all except current application"],
    ["hide_all_apps","Minimize All Windows","system","Minimize all windows (Win+D)"],
    ["hide_other_apps","Minimize Other Windows","system","Minimize all windows except current"],
    ["show_all_apps","Restore All Windows","system","Restore all minimized windows"],
    ["system_notification","System Notification","notification","Show a Windows toast notification"],
    ["alert","Alert Dialog","notification","Show an alert popup dialog"],
    ["beep","Beep","notification","Play a system beep sound"],
    ["speak_text","Speak Text","notification","Read text aloud using text-to-speech"],
    ["log","Log Message","notification","Write a message to the execution log"],
    ["set_variable","Set Variable","variable","Set a variable to a text value"],
    ["set_variable_calc","Set Variable to Calculation","variable","Set a variable to a math expression result"],
    ["search_replace","Search and Replace","variable","Search and replace text in a variable"],
    ["filter_variable","Filter Variable","variable","Transform a variable value"],
    ["set_dictionary_value","Set Dictionary Value","variable","Set a nested key-value in a variable"],
    ["append_variable","Append to Variable","variable","Append text to an existing variable"],
    ["prepend_variable","Prepend to Variable","variable","Prepend text to an existing variable"],
    ["substring_variable","Substring of Variable","variable","Extract substring by index or regex"],
    ["set_json_value","Set JSON Value","variable","Set a value at a JSON path in a variable"],
    ["set_variables_from_json","Set Variables from JSON","variable","Destructure JSON string into multiple variables"],
    ["split_path","Split Path","variable","Extract dir, filename, extension from a file path"],
    ["random_variable","Random Value","variable","Generate a random number or UUID into a variable"],
    ["open_url","Open URL","web","Open a URL in the default browser"],
    ["get_url_from_browser","Get URL from Browser","web","Read the current URL from the active browser tab"],
    ["http_request","HTTP Request","web","Send an HTTP GET/POST request and store response"],
    ["search_the_web","Search the Web","web","Open default browser with a search query"],
    ["display_text","Display Text","text","Show text in an overlay window"],
    ["highlight_location","Highlight Location","text","Flash a visual highlight at screen coordinates"],
    ["execute_shell_script","Execute Shell Script","execute","Run a PowerShell or CMD script"],
    ["execute_javascript","Execute JavaScript","execute","Run JavaScript code with access to macro variables"],
    ["find_image_on_screen","Find Image on Screen","image","Find an image on screen and get its coordinates"],
    ["capture_screen","Capture Screen","image","Capture a screenshot or screen region"],
    ["ocr_screen_region","OCR Screen Region","image","Read text from a screen region using OCR"],
    ["click_ui_element","Click UI Element","image","Click a button or control by name using UI Automation"],
    ["select_menu_item","Select Menu Item","image","Select a menu item by path (e.g., File > Save)"],
    ["prompt_for_input","Prompt for User Input","prompt","Show a dialog to get text input from the user"],
    ["prompt_with_list","Prompt with List","prompt","Show a searchable list for user selection"],
    ["prompt_for_file","Prompt for File","prompt","Show a file picker dialog"],
    ["prompt_for_screen_rectangle","Prompt for Screen Region","prompt","Let user draw a screen region"],
    ["custom_html_prompt","Custom HTML Prompt","prompt","Show a custom HTML form dialog"],
    ["display_progress","Display Progress","prompt","Show, update, or hide a progress bar"],
    ["manipulate_window","Manipulate Window","window","Move, resize, minimize, maximize, or close a window"],
    ["bring_window_to_front","Bring Window to Front","window","Bring a window to the foreground by title"],
    ["select_window","Select Window","window","Focus a window by title pattern"],
    ["move_window","Move Window","window","Move a window to specific coordinates"],
    ["resize_window","Resize Window","window","Set a window width and height"],
    ["media_play_pause","Play / Pause","media","Toggle media playback"],
    ["media_next_track","Next Track","media","Skip to the next track"],
    ["media_prev_track","Previous Track","media","Go to the previous track"],
    ["media_stop","Stop","media","Stop media playback"],
    ["new_browser_tab","New Browser Tab","browser","Open a new tab in the active browser"],
    ["next_browser_tab","Next Browser Tab","browser","Switch to the next browser tab"],
    ["prev_browser_tab","Previous Browser Tab","browser","Switch to the previous browser tab"],
    ["select_browser_tab","Select Browser Tab","browser","Select a tab by index or title"],
    ["set_browser_url","Set Browser URL","browser","Navigate to a URL in the active tab"],
    ["get_browser_field","Get Browser Field","browser","Read a form field value into a variable"],
    ["set_browser_field","Set Browser Field","browser","Set a form field value"],
    ["set_browser_checkbox","Set Browser Checkbox","browser","Check or uncheck a checkbox"],
    ["submit_browser_form","Submit Browser Form","browser","Submit the active form"],
    ["click_browser_link","Click Browser Link","browser","Click a link by text or selector"],
    ["focus_browser_field","Focus Browser Field","browser","Focus a form field"],
    ["wait_for_browser_load","Wait for Page Load","browser","Wait until the page finishes loading"],
    ["execute_js_in_browser","Execute JS in Browser","browser","Run JavaScript in the browser via CDP"],
    ["create_image","Create Image","image_manip","Create a blank image"],
    ["resize_image","Resize Image","image_manip","Scale an image to new dimensions"],
    ["resize_image_to_fit","Resize Image to Fit","image_manip","Scale maintaining aspect ratio"],
    ["crop_image","Crop Image","image_manip","Crop to a region"],
    ["rotate_image","Rotate Image","image_manip","Rotate by degrees"],
    ["flip_image","Flip Image","image_manip","Flip horizontally or vertically"],
    ["trim_image","Trim Image","image_manip","Auto-trim uniform borders"],
    ["composite_image","Composite Image","image_manip","Overlay one image onto another"],
    ["draw_shape","Draw Shape","image_manip","Draw a shape onto an image"],
    ["get_image_size","Get Image Size","image_manip","Get width and height of an image"],
    ["resize_canvas","Resize Canvas","image_manip","Change canvas size without scaling"],
    ["telegram_send_message","Send Telegram Message","telegram","Send a text message to a Telegram chat"],
    ["telegram_read_messages","Read Telegram Messages","telegram","Get recent messages from a chat and store in a variable"],
    ["telegram_send_photo","Send Telegram Photo","telegram","Send a photo to a Telegram chat"],
    ["telegram_send_file","Send Telegram File","telegram","Send a document/file to a Telegram chat"],
    ["telegram_get_updates","Get Telegram Updates","telegram","Fetch new incoming messages (bot updates) into a variable"],
    ["telegram_reply_to_message","Reply to Telegram Message","telegram","Reply to a specific message in a chat"],
    ["import_error","Unsupported Action","control_flow","Placeholder for an unsupported imported action"],
    ["activate_neural_network","Activate Neural Network","execute","Enables the NN Neural Network agent editor in Graph view"]];
  // Generated from src/store/agentStore.ts NN_NODE_DEFS (ports: [id, name, portType])
  const NN_NODE_DEFS = [{"type":"screen_capture","name":"Screen Capture","category":"input","inputs":[],"outputs":[["image","Image","image"]]},
    {"type":"pixel_sampler","name":"Pixel Sampler","category":"input","inputs":[],"outputs":[["values","Values","float_arr"]]},
    {"type":"ocr_reader","name":"OCR Reader","category":"input","inputs":[],"outputs":[["value","Value","float"]]},
    {"type":"manual_input","name":"Manual Input","category":"input","inputs":[],"outputs":[["data","Data","float_arr"]]},
    {"type":"normalize","name":"Normalize","category":"processing","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"flatten","name":"Flatten","category":"processing","inputs":[["input","Input","image"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"grayscale","name":"Grayscale","category":"processing","inputs":[["input","Input","image"]],"outputs":[["output","Output","image"]]},
    {"type":"resize","name":"Resize","category":"processing","inputs":[["input","Input","image"]],"outputs":[["output","Output","image"]]},
    {"type":"dense_layer","name":"Dense Layer","category":"neural_network","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"conv_layer","name":"Conv Layer","category":"neural_network","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"activation_fn","name":"Activation","category":"neural_network","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"dropout_layer","name":"Dropout","category":"neural_network","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"output_layer","name":"Output Layer","category":"neural_network","inputs":[["input","Input","float_arr"]],"outputs":[["output","Output","float_arr"]]},
    {"type":"goal_node","name":"Goal","category":"reward","inputs":[],"outputs":[["reward","Reward","float"]]},
    {"type":"delta_reward","name":"Delta Reward","category":"reward","inputs":[["value","Value","float"]],"outputs":[["reward","Reward","float"]]},
    {"type":"binary_reward","name":"Binary Reward","category":"reward","inputs":[["value","Value","float"]],"outputs":[["reward","Reward","float"]]},
    {"type":"custom_reward","name":"Custom Reward","category":"reward","inputs":[["value","Value","float"]],"outputs":[["reward","Reward","float"]]},
    {"type":"training_config","name":"Training Config","category":"training","inputs":[],"outputs":[["config","Config","config"]]},
    {"type":"replay_buffer","name":"Replay Buffer","category":"training","inputs":[],"outputs":[["config","Config","config"]]},
    {"type":"policy_node","name":"Policy","category":"training","inputs":[["q_values","Q-Values","float_arr"]],"outputs":[["action","Action","action"]]},
    {"type":"action_space","name":"Action Space","category":"action","inputs":[["action","Action","action"]],"outputs":[]},
    {"type":"mouse_click","name":"Mouse Click","category":"action","inputs":[],"outputs":[]},
    {"type":"mouse_move","name":"Mouse Move","category":"action","inputs":[],"outputs":[]},
    {"type":"key_press","name":"Key Press","category":"action","inputs":[],"outputs":[]},
    {"type":"reward_chart","name":"Reward Chart","category":"monitor","inputs":[["metrics","Metrics","metrics"]],"outputs":[]},
    {"type":"action_log","name":"Action Log","category":"monitor","inputs":[["metrics","Metrics","metrics"]],"outputs":[]},
    {"type":"loss_display","name":"Loss Display","category":"monitor","inputs":[["metrics","Metrics","metrics"]],"outputs":[]},
    {"type":"heatmap_overlay","name":"Heatmap Overlay","category":"monitor","inputs":[["image","Image","image"],["activations","Activations","float_arr"]],"outputs":[]}];

  const CAT_LABEL = { clipboard: "Clipboard", interface: "Interface Control", control_flow: "Control Flow", execute: "Execute", file: "File", system: "System", notification: "Notification", variable: "Variable", web: "Web", text: "Text", prompt: "Prompt", image: "Image / Screen", window: "Window", media: "Media", browser: "Browser", image_manip: "Image Manipulation", telegram: "Telegram" };
  const CAT_ICON = { clipboard: "clipboard", interface: "keyboard", control_flow: "branch", execute: "terminal", file: "folder", system: "cpu", notification: "bell", variable: "variable", web: "globe", text: "type", prompt: "prompt", image: "image", window: "window", media: "music", browser: "compass", image_manip: "crop", telegram: "send" };
  /** KF.categories: [{id, label, icon, color:'var(--cat-x)', count}] in action.ts order */
  KF.categories = Object.keys(CAT_LABEL).map((id) => ({ id, label: CAT_LABEL[id], icon: CAT_ICON[id], color: `var(--cat-${id})`, count: ACTION_REGISTRY.filter((a) => a[2] === id).length }));
  KF.cat = (id) => KF.categories.find((c) => c.id === id) || { id, label: id, icon: "dot", color: "var(--gs-9)", count: 0 };
  /** KF.actions: full registry [{type, name, category, description}] (169 from action.ts) */
  KF.actions = ACTION_REGISTRY.map((a) => ({ type: a[0], name: a[1], category: a[2], description: a[3] }));
  const _meta = {};
  KF.actions.forEach((a) => (_meta[a.type] = a));
  KF.actionMeta = (type) => _meta[type] || { type, name: type, category: "control_flow", description: "" };
  KF.actionsByCategory = (cat) => KF.actions.filter((a) => a.category === cat);
  /** HTML strings for category visuals */
  KF.catChip = (cat, o) => { const c = KF.cat(cat); return `<span class="cat-chip${o && o.icon ? " has-icon" : ""}" data-cat="${c.id}">${o && o.icon ? KF.icon(c.icon) : ""}${KF.esc(o && o.label != null ? o.label : c.label)}</span>`; };
  KF.catIcon = (cat, o) => { o = o || {}; const c = KF.cat(cat); return `<span class="cat-icon${o.size ? " cat-icon-" + o.size : ""}${o.solid ? " cat-icon-solid" : ""}" data-cat="${c.id}"${o.title ? ` title="${KF.esc(c.label)}"` : ""}>${KF.icon(o.icon || c.icon)}</span>`; };
  KF.nnNodeDefs = NN_NODE_DEFS;
  KF.nnDef = (type) => NN_NODE_DEFS.find((d) => d.type === type);
  KF.nnCategories = [
    { id: "input", label: "Input", color: "var(--nn-input)", icon: "monitor" },
    { id: "processing", label: "Processing", color: "var(--nn-processing)", icon: "sliders" },
    { id: "neural_network", label: "Neural Network", color: "var(--nn-neural_network)", icon: "network" },
    { id: "reward", label: "Reward", color: "var(--nn-reward)", icon: "star" },
    { id: "training", label: "Training", color: "var(--nn-training)", icon: "activity" },
    { id: "action", label: "Action", color: "var(--nn-action)", icon: "pointer" },
    { id: "monitor", label: "Monitor", color: "var(--nn-monitor)", icon: "chart" },
  ];

  /** Trigger types (macroStore MacroTrigger['type']) */
  KF.triggerTypes = [
    { type: "hotkey", label: "Hotkey", icon: "command", description: "Press a key combination" },
    { type: "typed_string", label: "Typed string", icon: "text-cursor", description: "Type a sequence of characters anywhere" },
    { type: "app_focus", label: "Application focus", icon: "window", description: "An application activates or deactivates" },
    { type: "timer", label: "Timer", icon: "timer", description: "At a time or on an interval" },
    { type: "file_watch", label: "Folder watch", icon: "file-search", description: "Files are added or changed in a folder" },
    { type: "window_watch", label: "Window watch", icon: "eye", description: "A window with a matching title appears" },
    { type: "clipboard_changed", label: "Clipboard changed", icon: "clipboard", description: "The clipboard content changes" },
    { type: "script", label: "Script / CLI", icon: "code", description: "Run from keyflow-cli or a URL scheme" },
    { type: "execute_macro", label: "Called by macro", icon: "zap", description: "Another macro executes this one" },
    { type: "telegram_message", label: "Telegram message", icon: "send", description: "A bot receives a matching message" },
  ];
  KF.triggerType = (t) => KF.triggerTypes.find((x) => x.type === t) || { type: t, label: t, icon: "zap" };

  /** KF.describeTrigger(trigger) → {label, detail, icon} */
  KF.describeTrigger = (t) => {
    const tt = KF.triggerType(t.type), c = t.config || {};
    const detail = {
      hotkey: c.keys, typed_string: c.text ? `“${c.text}”` : "", app_focus: (c.event || "activates") + " · " + (c.app || ""),
      timer: c.label || (c.interval ? "every " + c.interval : c.at ? "at " + c.at : ""), file_watch: c.path, window_watch: c.title ? `title contains “${c.title}”` : "",
      clipboard_changed: c.filter || "any content", script: c.name || "keyflow-cli run", execute_macro: c.from || "", telegram_message: c.match ? `text matches “${c.match}”` : "",
    }[t.type];
    return { label: tt.label, detail: detail || "", icon: tt.icon, keys: t.type === "hotkey" ? c.keys : null };
  };

  /** KF.describeAction(action) → short human summary of its params ('' when none) */
  KF.describeAction = (a) => {
    const p = a.params || {};
    const q = (s, n) => { s = String(s == null ? "" : s).replace(/\s+/g, " "); n = n || 48; return s.length > n ? s.slice(0, n - 1) + "…" : s; };
    switch (a.type) {
      case "type_keystroke": return [...(p.modifiers || []).map((m) => m[0].toUpperCase() + m.slice(1)), p.key].join("+");
      case "type_text": case "insert_text_by_pasting": case "set_clipboard_text": return `“${q(p.text)}”`;
      case "pause": return KF.fmt.ms(p.duration || 0);
      case "filter_clipboard": case "filter_variable": return (p.variable ? p.variable + " → " : "") + String(p.filter || "").replace(/_/g, " ");
      case "move_click_mouse": { const verb = p.clickType === "none" ? "Move" : (p.clickType === "double" ? "Double-click " : "Click ") + (p.button || "left"); const sp = p.speed && p.speed !== "instant" ? ` · ${p.speed === "custom" ? (p.duration || 400) + " ms" : p.speed}${p.smoothPath ? ", smooth path" : ""}` : ""; return `${verb} at ${p.x}, ${p.y}${p.relative ? " (window)" : ""}${sp}`; }
      case "if_then_else": case "while_loop": case "until_loop": case "pause_until": case "assert": return KF.describeCondition(p.condition);
      case "repeat": return `${p.count}×${p.variable ? " as " + p.variable : ""}`;
      case "for_each": return `${p.variable} in ${String(p.source || "").replace(/_/g, " ")} of ${q(p.value, 30)}`;
      case "switch_case": return `${p.variable} · ${(p.cases || []).length} cases`;
      case "execute_macro": case "trigger_macro_by_name": case "execute_subroutine": return p.macroName;
      case "comment": return q(p.text, 60);
      case "group": return p.name;
      case "activate_app": case "quit_app": return p.appName;
      case "manipulate_window": return `${p.action} “${p.title}”`;
      case "bring_window_to_front": case "select_window": return `“${p.title}”`;
      case "move_window": return `“${p.title}” → ${p.x}, ${p.y}`;
      case "resize_window": return `“${p.title}” → ${p.width} × ${p.height}`;
      case "set_volume": return `${p.level}%`;
      case "set_dark_mode": return p.enabled ? "on" : "off";
      case "system_notification": case "alert": return `${p.title}: ${q(p.message, 36)}`;
      case "display_text": case "speak_text": return `“${q(p.text)}”`;
      case "log": return q(p.message);
      case "set_variable": return `${p.variable} = ${q(p.value, 32)}`;
      case "set_variable_calc": return `${p.variable} = ${p.expression}`;
      case "append_variable": return `${p.variable} += ${q(p.text, 30)}`;
      case "search_replace": return `${p.variable}: ${p.search} → ${p.replace}`;
      case "set_variables_from_json": return `${p.variable} → ${q(p.mappings, 34)}`;
      case "split_path": return q(p.path, 40);
      case "open_url": case "set_browser_url": case "new_browser_tab": return q(p.url, 50);
      case "http_request": return `${p.method || "GET"} ${q(p.url, 44)} → ${p.variable}`;
      case "execute_shell_script": return `${p.shell || "powershell"}: ${q(p.script, 40)}`;
      case "execute_javascript": case "execute_js_in_browser": return q(p.script, 46);
      case "open_file": case "trash_file": case "delete_file": case "create_folder": case "reveal_file": case "recursive_delete": case "duplicate_file": return q(p.path, 46);
      case "read_file": return `${q(p.path, 34)} → ${p.variable}`;
      case "write_file": return `${p.append ? "Append to" : "Write"} ${q(p.path, 36)}`;
      case "move_file": case "copy_file": return `${q(p.source, 22)} → ${q(p.destination, 22)}`;
      case "rename_file": return `→ ${p.newName}`;
      case "capture_screen": return p.savePath ? q(p.savePath, 40) : "Full screen";
      case "find_image_on_screen": return `${q(p.imagePath, 30)} · ${Math.round((p.threshold || 0.9) * 100)}% match`;
      case "ocr_screen_region": return `${p.region ? p.region.width + "×" + p.region.height : ""} → ${p.variable}`;
      case "click_ui_element": return `${p.elementType} “${p.elementName}” in ${p.appName}`;
      case "prompt_for_input": return `${p.title} → ${p.variable}`;
      case "prompt_with_list": return `${p.title} → ${p.variable}`;
      case "prompt_for_screen_rectangle": return `→ ${p.variable}`;
      case "telegram_send_message": case "telegram_reply_to_message": return `${p.chatId}: “${q(p.text, 34)}”`;
      case "set_browser_field": return `${p.selector} = ${q(p.value, 24)}`;
      case "click_browser_link": return p.text ? `“${p.text}”` : p.selector;
      case "wait_for_browser_load": return `timeout ${KF.fmt.ms(p.timeout || 30000)}`;
      case "scroll_wheel": return `${p.direction} ${p.amount} lines`;
      case "beep": return `${p.frequency} Hz · ${p.duration} ms`;
      case "random_variable": return `${p.variable} = ${p.min}–${p.max}`;
      default: {
        const k = Object.keys(p).filter((x) => typeof p[x] !== "object")[0];
        return k ? q(p[k], 40) : "";
      }
    }
  };
  KF.describeCondition = (c) => {
    if (!c) return "";
    const map = { variable_equals: `${c.variable} = “${c.value}”`, variable_contains: `${c.variable} contains “${c.value}”`, variable_is_empty: `${c.variable} is empty`, variable_not_empty: `${c.variable} is not empty`, clipboard_contains: `clipboard contains “${c.value}”`, clipboard_equals: `clipboard = “${c.value}”`, window_title_contains: `window title contains “${c.value}”`, app_is_running: `${c.value} is running`, file_exists: `${c.value} exists`, true: "always" };
    return map[c.type] || c.type;
  };

  /* ----------------------------------------------------------------------
     13. Sample data (deterministic): KF.data
     ---------------------------------------------------------------------- */
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const R = rng(1729);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  let _aid = 0;
  const A = (type, params, extra) => Object.assign({ id: "a" + (++_aid).toString().padStart(3, "0"), type, params: params || {} }, extra || {});
  const T = (type, config, enabled) => ({ id: "t" + (++_aid), type, enabled: enabled !== false, config: config || {} });
  const C = (type, value, variable) => ({ type, value: value || "", variable });
  const NOW = Date.now();
  const MIN = 60000, HOUR = 3600000, DAY = 86400000;

  const groups = [
    { id: "g-text", name: "Text & Snippets", color: "var(--cat-interface)", icon: "type", enabled: true, expanded: true },
    { id: "g-windows", name: "Window Management", color: "var(--cat-window)", icon: "window", enabled: true, expanded: true },
    { id: "g-dev", name: "Developer Tools", color: "var(--cat-execute)", icon: "terminal", enabled: true, expanded: true },
    { id: "g-files", name: "Files & Backup", color: "var(--cat-file)", icon: "folder", enabled: true, expanded: false },
    { id: "g-system", name: "System & Media", color: "var(--cat-system)", icon: "cpu", enabled: true, expanded: false },
    { id: "g-web", name: "Web & Telegram", color: "var(--cat-telegram)", icon: "globe", enabled: false, expanded: false },
  ];

  const M = (id, groupId, name, triggers, actions, extra) => Object.assign({ id, groupId, name, enabled: true, triggers, actions, variables: [], appScope: { mode: "all", apps: [] }, description: "" }, extra || {});

  const macros = [
    // ── Text & Snippets ──
    M("m-01", "g-text", "Expand ;sig to email signature", [T("typed_string", { text: ";sig", deleteTyped: true })], [
      A("insert_text_by_pasting", { text: "Best regards,\nAlex Morgan\nOperations · Northwind Labs\n+44 20 7946 0958" }),
    ], { description: "Types the full email signature after the abbreviation ;sig." }),
    M("m-02", "g-text", "UPPERCASE selection", [T("hotkey", { keys: "Ctrl+Shift+U" })], [
      A("copy"), A("pause", { duration: 80 }), A("filter_clipboard", { filter: "uppercase" }), A("paste"),
    ], { description: "Select text and press the hotkey to convert it to UPPERCASE.", favorite: true }),
    M("m-03", "g-text", "Insert date stamp", [T("hotkey", { keys: "Ctrl+Alt+D" })], [
      A("execute_shell_script", { script: "Get-Date -Format 'yyyy-MM-dd HH:mm'", shell: "powershell", timeout: 5000, variable: "dateStr" }),
      A("type_text", { text: "%dateStr%" }),
    ], { variables: [{ name: "dateStr", value: "2026-12-19 09:41" }], favorite: true }),
    M("m-04", "g-text", "Paste as plain text", [T("hotkey", { keys: "Ctrl+Shift+V" })], [A("remove_clipboard_flavors"), A("paste")]),
    M("m-05", "g-text", "Meeting notes template", [T("typed_string", { text: ";mtg" })], [
      A("set_variable", { variable: "meetingDate", value: "%ShortDate%" }),
      A("insert_text_by_pasting", { text: "## Meeting – %meetingDate%\nAttendees:\nAgenda:\n1.\nAction items:\n- [ ] " }),
      A("type_keystroke", { key: "Up", modifiers: [] }),
    ], { variables: [{ name: "meetingDate", value: "19 Dec 2026" }] }),
    // ── Window Management ──
    M("m-06", "g-windows", "Morning workspace", [T("hotkey", { keys: "Ctrl+Alt+M" }), T("timer", { at: "08:45", days: "Mon–Fri", label: "weekdays at 08:45" })], [
      A("comment", { text: "Opens mail, chat and the sprint board side by side." }),
      A("activate_app", { appName: "Outlook" }),
      A("pause_until", { condition: C("window_title_contains", "Inbox"), timeout: 15000, checkInterval: 500 }),
      A("manipulate_window", { title: "Outlook", action: "maximize" }),
      A("activate_app", { appName: "Microsoft Teams" }),
      A("move_window", { title: "Microsoft Teams", x: 1920, y: 0 }),
      A("resize_window", { title: "Microsoft Teams", width: 1280, height: 1400 }),
      A("open_url", { url: "https://northwind.atlassian.net/jira/software/projects/OPS/boards/12" }),
      A("display_text", { text: "Good morning ☕", duration: 2000, fontSize: 24 }),
    ], { favorite: true, description: "Opens mail, chat and the sprint board side by side." }),
    M("m-27", "g-windows", "Drag card to Done", [T("hotkey", { keys: "Ctrl+Alt+K" })], [
      A("move_click_mouse", { x: 420, y: 310, button: "left", clickType: "none", relative: false, speed: "natural", duration: 400, smoothPath: true, jitter: 15 }),
      A("press_button", { button: "left", action: "down" }),
      A("move_click_mouse", { x: 980, y: 300, button: "left", clickType: "none", relative: false, speed: "natural", duration: 400, smoothPath: true, jitter: 15 }),
      A("move_click_mouse", { x: 1460, y: 620, button: "left", clickType: "none", relative: false, speed: "natural", duration: 400, smoothPath: true, jitter: 15 }),
      A("press_button", { button: "left", action: "up" }),
    ], { description: "Drags the selected board card into the Done column along a smooth, human-looking path." }),
    M("m-07", "g-windows", "Snap window to left half", [T("hotkey", { keys: "Win+Alt+Left" })], [
      A("move_window", { title: "%FrontWindow%", x: 0, y: 0 }),
      A("resize_window", { title: "%FrontWindow%", width: 1280, height: 1400 }),
    ]),
    M("m-08", "g-windows", "Focus VS Code", [T("hotkey", { keys: "Ctrl+Alt+C" })], [
      A("if_then_else", { condition: C("app_is_running", "Code.exe") }, {
        thenActions: [A("bring_window_to_front", { title: "Visual Studio Code" })],
        elseActions: [A("activate_app", { appName: "Visual Studio Code" }), A("pause", { duration: 1200 })],
      }),
    ]),
    M("m-09", "g-windows", "Minimize everything else", [T("hotkey", { keys: "Win+Alt+H" })], [A("hide_other_apps")], { enabled: false }),
    // ── Developer ──
    M("m-10", "g-dev", "Build & run tests", [T("hotkey", { keys: "Ctrl+Alt+B" })], [
      A("display_progress", { action: "show", title: "Running tests", value: 0, max: 100, message: "npm test" }),
      A("execute_shell_script", { script: "cd C:\\dev\\keyflow; npm test -- --reporter=dot", shell: "powershell", timeout: 120000, variable: "testOutput" }),
      A("display_progress", { action: "hide" }),
      A("if_then_else", { condition: C("variable_contains", "failed", "testOutput") }, {
        thenActions: [A("system_notification", { title: "Tests failed", message: "Open the terminal for details" }), A("beep", { frequency: 440, duration: 300 })],
        elseActions: [A("system_notification", { title: "All tests passed", message: "%testOutput%" })],
      }),
      A("log", { message: "Test run finished: %testOutput%" }),
    ], { favorite: true, variables: [{ name: "testOutput", value: "212 passed, 0 failed (8.4s)" }] }),
    M("m-11", "g-dev", "Open repo in browser", [T("hotkey", { keys: "Ctrl+Alt+G" })], [
      A("execute_shell_script", { script: "git -C $PWD remote get-url origin", shell: "powershell", timeout: 5000, variable: "remoteUrl" }),
      A("search_replace", { variable: "remoteUrl", search: "git@github.com:", replace: "https://github.com/", regex: false }),
      A("open_url", { url: "%remoteUrl%" }),
    ]),
    M("m-12", "g-dev", "Format JSON in clipboard", [T("hotkey", { keys: "Ctrl+Alt+J" })], [
      A("execute_javascript", { script: "return JSON.stringify(JSON.parse(kf.clipboard), null, 2)", timeout: 5000, variable: "pretty" }),
      A("set_clipboard_text", { text: "%pretty%" }),
      A("system_notification", { title: "JSON formatted", message: "Clipboard updated" }),
    ]),
    M("m-13", "g-dev", "Stop dev servers", [T("hotkey", { keys: "Ctrl+Alt+K" })], [
      A("execute_shell_script", { script: "Get-Process node, vite -ErrorAction SilentlyContinue | Stop-Process", shell: "powershell", timeout: 10000, variable: "scriptOutput" }),
      A("system_notification", { title: "Dev servers stopped", message: "node, vite" }),
    ], { enabled: false }),
    M("m-14", "g-dev", "Screenshot region to clipboard", [T("hotkey", { keys: "Ctrl+Shift+S" })], [
      A("prompt_for_screen_rectangle", { variable: "screenRegion" }),
      A("capture_screen", { savePath: "%TEMP%\\region.png", region: { x: 0, y: 0, width: 0, height: 0 }, monitor: 0 }),
      A("set_clipboard_to_image", { imagePath: "%TEMP%\\region.png" }),
      A("beep", { frequency: 880, duration: 80 }),
    ]),
    M("m-15", "g-dev", "Cookie Clicker agent", [T("hotkey", { keys: "Ctrl+Alt+N" })], [
      A("comment", { text: "Runs the NN agent from the Agent editor until stopped." }),
      A("activate_app", { appName: "Cookie Clicker" }),
      A("activate_neural_network"),
    ], { description: "Reinforcement-learning agent that learns to maximise cookies per second." }),
    // ── Files ──
    M("m-16", "g-files", "Organize Downloads", [T("file_watch", { path: "C:\\Users\\alex\\Downloads", events: "added" })], [
      A("for_each", { source: "files_in_folder", value: "C:\\Users\\alex\\Downloads", variable: "file" }, {
        children: [
          A("split_path", { path: "%file%", dirVariable: "dir", nameVariable: "filename", extVariable: "ext" }),
          A("switch_case", { variable: "ext", cases: [{ value: "pdf" }, { value: "png" }, { value: "zip" }] }, {
            children: [
              A("move_file", { source: "%file%", destination: "C:\\Users\\alex\\Documents\\PDF" }),
              A("move_file", { source: "%file%", destination: "C:\\Users\\alex\\Pictures\\Downloads" }),
              A("move_file", { source: "%file%", destination: "D:\\Archive" }),
            ],
          }),
        ],
      }),
      A("system_notification", { title: "Downloads organised", message: "Moved new files into folders" }),
    ], { favorite: true }),
    M("m-17", "g-files", "Backup project to ZIP", [T("timer", { at: "18:00", days: "daily", label: "daily at 18:00" })], [
      A("set_variable", { variable: "stamp", value: "%Date:yyyyMMdd%" }),
      A("execute_shell_script", { script: "Compress-Archive -Path C:\\dev\\keyflow -DestinationPath D:\\Backups\\keyflow-%stamp%.zip -Force", shell: "powershell", timeout: 300000, variable: "backupResult" }),
      A("write_file", { path: "D:\\Backups\\backup.log", text: "%stamp% ok\n", append: true }),
      A("system_notification", { title: "Backup complete", message: "keyflow-%stamp%.zip" }),
    ]),
    M("m-18", "g-files", "Rename screenshots with date", [T("file_watch", { path: "C:\\Users\\alex\\Pictures\\Screenshots", events: "added" })], [
      A("for_each", { source: "files_in_folder", value: "C:\\Users\\alex\\Pictures\\Screenshots", variable: "shot" }, {
        children: [A("get_file_attribute", { path: "%shot%", attribute: "created", variable: "created" }), A("rename_file", { path: "%shot%", newName: "screenshot-%created%.png" })],
      }),
    ]),
    M("m-19", "g-files", "Empty temp folder", [T("timer", { interval: "7 days", label: "every 7 days" })], [
      A("trash_file", { path: "C:\\kf-test\\temp\\*" }),
      A("log", { message: "Temp folder emptied" }),
    ], { enabled: false }),
    // ── System & Media ──
    M("m-20", "g-system", "Quick mute toggle", [T("hotkey", { keys: "F9" })], [A("toggle_mute"), A("display_text", { text: "🔇 Muted", duration: 800, fontSize: 20 })]),
    M("m-21", "g-system", "Focus mode", [T("hotkey", { keys: "Ctrl+Alt+F" })], [
      A("set_dark_mode", { enabled: true }),
      A("set_volume", { level: 20, action: "set" }),
      A("quit_app", { appName: "Slack", force: false }),
      A("system_notification", { title: "Focus mode on", message: "Notifications paused for 50 minutes" }),
      A("pause", { duration: 3000000 }),
      A("speak_text", { text: "Focus session finished. Take a break." }),
    ]),
    M("m-22", "g-system", "Pomodoro timer", [T("hotkey", { keys: "Ctrl+Alt+P" })], [
      A("repeat", { count: 4, variable: "round" }, {
        children: [
          A("system_notification", { title: "Pomodoro %round%/4", message: "25 minutes of focus" }),
          A("pause", { duration: 1500000 }),
          A("play_sound", { path: "C:\\Windows\\Media\\Alarm01.wav", async: true }),
          A("pause", { duration: 300000 }),
        ],
      }),
    ]),
    M("m-23", "g-system", "Next track", [T("hotkey", { keys: "Ctrl+Alt+Right" })], [A("media_next_track")]),
    // ── Web & Telegram ──
    M("m-24", "g-web", "Standup summary to Telegram", [T("timer", { at: "09:25", days: "Mon–Fri", label: "weekdays at 09:25" })], [
      A("http_request", { url: "https://northwind.atlassian.net/rest/api/3/search?jql=assignee=currentUser()", method: "GET", headers: "Authorization: Bearer %JIRA_TOKEN%", body: "", variable: "response" }),
      A("set_variables_from_json", { variable: "response", mappings: "total=total, first=issues[0].fields.summary" }),
      A("telegram_send_message", { chatId: "@northwind-ops", text: "Standup: %total% open issues. Top: %first%", parseMode: "HTML", disableNotification: false }),
    ]),
    M("m-25", "g-web", "Status page watchdog", [T("timer", { interval: "5 min", label: "every 5 min" })], [
      A("http_request", { url: "https://status.northwind.dev/health", method: "GET", headers: "", body: "", variable: "health" }),
      A("if_then_else", { condition: C("variable_contains", "\"ok\":false", "health") }, {
        thenActions: [A("telegram_send_message", { chatId: "@northwind-ops", text: "⚠️ status.northwind.dev reports a problem", parseMode: "HTML" })],
        elseActions: [],
      }),
    ]),
    M("m-26", "g-web", "Log in to staging", [T("hotkey", { keys: "Ctrl+Alt+L" })], [
      A("new_browser_tab", { url: "https://staging.northwind.dev/login" }),
      A("wait_for_browser_load", { timeout: 30000 }),
      A("set_browser_field", { selector: "#email", value: "qa@northwind.dev" }),
      A("focus_browser_field", { selector: "#password" }),
      A("click_browser_link", { text: "Sign in", selector: "" }),
    ], { description: "Browser automation actions are stubs in the engine today (needs CDP)." }),
  ];
  // Stats per macro (deterministic)
  macros.forEach((m, i) => {
    m.runCount = m.enabled ? Math.round(20 + R() * 900) : Math.round(R() * 12);
    m.successRate = m.enabled ? 0.86 + R() * 0.14 : 0.7 + R() * 0.2;
    m.avgMs = Math.round(40 + R() * 2400);
    m.lastRun = m.enabled ? NOW - Math.round(R() * 3 * DAY) - i * 7 * MIN : NOW - (5 + i) * DAY;
    m.updatedAt = NOW - Math.round(R() * 20 * DAY);
    m.createdAt = m.updatedAt - Math.round(10 + R() * 120) * DAY;
  });
  macros.find((m) => m.id === "m-02").lastRun = NOW - 4 * MIN;
  macros.find((m) => m.id === "m-10").lastRun = NOW - 26 * MIN;

  // Runs (execution log) over the last 7 days
  const ERRORS = {
    "m-06": "Pause Until timed out after 15 s: no window titled “Inbox”",
    "m-10": "Execute Shell Script exited with code 1",
    "m-25": "HTTP Request failed: 503 Service Unavailable",
    "m-24": "Telegram: chat not found (@northwind-ops)",
    "m-08": "Bring Window to Front: window “Visual Studio Code” not found",
    "m-26": "Set Browser Field is not implemented in the engine (needs CDP)",
  };
  const enabledMacros = macros.filter((m) => m.enabled);
  const runs = [];
  for (let i = 0; i < 64; i++) {
    const m = i < 3 ? macros.find((x) => x.id === ["m-02", "m-10", "m-03"][i]) : pick(enabledMacros);
    const ts = i < 3 ? NOW - [4, 26, 52][i] * MIN : NOW - Math.round(Math.pow(R(), 1.6) * 7 * DAY);
    const err = ERRORS[m.id] && R() < 0.35;
    const trig = m.triggers[0];
    const dur = Math.round(m.avgMs * (0.6 + R() * 0.9));
    runs.push({
      id: "r-" + (1000 + i), macroId: m.id, macroName: m.name, timestamp: ts, durationMs: dur,
      status: err ? "error" : R() < 0.04 ? "cancelled" : "success",
      triggerType: trig.type, triggerLabel: KF.describeTrigger(trig).detail || KF.triggerType(trig.type).label,
      error: err ? ERRORS[m.id] : undefined,
      actionTimings: m.actions.map((a, j) => ({ actionId: a.id, actionType: a.type, durationMs: Math.round((dur / m.actions.length) * (0.4 + R() * 1.2)), status: err && j === m.actions.length - 1 ? "error" : "success" })),
    });
  }
  runs.sort((a, b) => b.timestamp - a.timestamp);

  // Daily usage for the last 30 days (oldest first)
  const usage = [];
  for (let d = 29; d >= 0; d--) {
    const date = new Date(NOW - d * DAY);
    const wk = date.getDay() === 0 || date.getDay() === 6;
    const r = Math.round((wk ? 22 : 64) + R() * (wk ? 18 : 46) + (29 - d) * 0.9);
    usage.push({ date: date.toISOString().slice(0, 10), runs: r, errors: Math.round(r * (0.01 + R() * 0.05)), savedMin: Math.round(r * (0.35 + R() * 0.3)) });
  }

  // Global variables (VariablesPanel / debugger inspector)
  const variables = [
    { name: "dateStr", value: "2026-12-19 09:41", scope: "Insert date stamp", type: "text" },
    { name: "testOutput", value: "212 passed, 0 failed (8.4s)", scope: "Build & run tests", type: "text" },
    { name: "remoteUrl", value: "https://github.com/xypep/keyflow", scope: "Open repo in browser", type: "text" },
    { name: "file", value: "C:\\Users\\alex\\Downloads\\invoice-0412.pdf", scope: "Organize Downloads", type: "path" },
    { name: "ext", value: "pdf", scope: "Organize Downloads", type: "text" },
    { name: "round", value: "2", scope: "Pomodoro timer", type: "number" },
    { name: "response", value: '{"total":7,"issues":[{"fields":{"summary":"Fix tray icon on HiDPI"}}]}', scope: "Standup summary to Telegram", type: "json" },
    { name: "JIRA_TOKEN", value: "••••••••••••", scope: "Global", type: "secret" },
    { name: "TEMP", value: "C:\\Users\\alex\\AppData\\Local\\Temp", scope: "System", type: "path" },
    { name: "FrontWindow", value: "keyflow – Visual Studio Code", scope: "System", type: "text" },
  ];

  // Snapshots (history) with diffs
  const snap = (id, macroId, ago, label, auto, diff) => ({ id, macroId, timestamp: NOW - ago, label, auto, diff });
  const snapshots = [
    snap("s-01", "m-06", 18 * MIN, "Before run", true, [{ op: "modified", actionType: "pause_until", summary: "Timeout 10 s → 15 s", before: "timeout 10 s", after: "timeout 15 s" }]),
    snap("s-02", "m-06", 3 * HOUR, "Added sprint board", false, [{ op: "added", actionType: "open_url", summary: "Open URL northwind.atlassian.net/…/boards/12" }, { op: "added", actionType: "display_text", summary: "Display Text “Good morning ☕”" }]),
    snap("s-03", "m-06", 1 * DAY + 2 * HOUR, "Teams on second monitor", false, [{ op: "modified", actionType: "move_window", summary: "x 0 → 1920" }, { op: "modified", actionType: "resize_window", summary: "960 × 1080 → 1280 × 1400" }, { op: "removed", actionType: "activate_app", summary: "Activate Slack" }]),
    snap("s-04", "m-06", 4 * DAY, "Initial version", false, []),
    snap("s-05", "m-10", 26 * MIN, "Before run", true, []),
    snap("s-06", "m-10", 2 * DAY, "Notify on failure", false, [{ op: "added", actionType: "if_then_else", summary: "If testOutput contains “failed”" }, { op: "added", actionType: "beep", summary: "Beep 440 Hz" }]),
    snap("s-07", "m-10", 6 * DAY, "Progress bar", false, [{ op: "added", actionType: "display_progress", summary: "Display Progress “Running tests”" }]),
    snap("s-08", "m-16", 5 * HOUR, "Archive ZIPs to D:", false, [{ op: "modified", actionType: "move_file", summary: "Destination Downloads\\ZIP → D:\\Archive" }]),
    snap("s-09", "m-02", 9 * DAY, "Shorter pause", false, [{ op: "modified", actionType: "pause", summary: "200 ms → 80 ms" }]),
  ];

  // Templates (templateService.ts)
  const templates = [
    { id: "tpl-text-expander", name: "Text Expander", category: "Text", icon: "text-cursor", description: "Type an abbreviation and it expands to full text. Set up common phrases you type often.", trigger: "Typed string", actions: ["insert_text_by_pasting"] },
    { id: "tpl-upper", name: "UPPERCASE Selection", category: "Text", icon: "type", description: "Select text and press the hotkey to convert it to UPPERCASE.", trigger: "Ctrl+Shift+U", actions: ["copy", "pause", "filter_clipboard", "paste"] },
    { id: "tpl-lower", name: "lowercase Selection", category: "Text", icon: "type", description: "Select text and press the hotkey to convert it to lowercase.", trigger: "Ctrl+Shift+L", actions: ["copy", "pause", "filter_clipboard", "paste"] },
    { id: "tpl-lorem", name: "Lorem Ipsum Generator", category: "Text", icon: "list", description: "Insert a paragraph of Lorem Ipsum placeholder text at the cursor.", trigger: "Typed string", actions: ["insert_text_by_pasting"] },
    { id: "tpl-date", name: "Insert Date Stamp", category: "Text", icon: "calendar", description: "Insert the current date and time at the cursor position.", trigger: "Ctrl+Alt+D", actions: ["execute_shell_script", "type_text"] },
    { id: "tpl-backup", name: "Backup Folder to ZIP", category: "Files", icon: "package", description: "Compress a folder into a ZIP archive with a timestamp in the filename.", trigger: "Timer", actions: ["execute_shell_script", "system_notification"] },
    { id: "tpl-organize", name: "Organize Downloads Folder", category: "Files", icon: "folder", description: "Sort files in the Downloads folder into subfolders by file type (Images, Documents, Videos, etc.).", trigger: "Folder watch", actions: ["execute_shell_script", "system_notification"] },
    { id: "tpl-launcher", name: "Quick App Launcher", category: "Windows", icon: "zap", description: "Launch your most-used applications with a single hotkey. Edit the path to customize.", trigger: "Hotkey", actions: ["activate_app"] },
    { id: "tpl-close-all", name: "Close All Windows", category: "Windows", icon: "x-circle", description: "Close all open application windows. Useful for quickly cleaning up your desktop.", trigger: "Hotkey", actions: ["execute_shell_script"] },
    { id: "tpl-workspace", name: "Workspace Setup", category: "Windows", icon: "layers", description: "Launch multiple apps at once to set up your workspace. Customize the apps and positions.", trigger: "Hotkey", actions: ["activate_app", "pause", "activate_app", "pause", "activate_app"] },
    { id: "tpl-screenshot", name: "Quick Screenshot + Paste", category: "Productivity", icon: "image", description: "Take a screenshot of the active window and paste it into the current application.", trigger: "Hotkey", actions: ["capture_screen", "paste"] },
    { id: "tpl-pomodoro", name: "Pomodoro Timer", category: "Productivity", icon: "timer", description: "25-minute work timer with a notification when time is up.", trigger: "Hotkey", actions: ["system_notification", "pause", "system_notification"] },
    { id: "tpl-meeting", name: "Meeting Notes Template", category: "Productivity", icon: "pencil", description: "Insert a formatted meeting notes template at the cursor.", trigger: "Typed string", actions: ["execute_shell_script", "insert_text_by_pasting"] },
    { id: "tpl-mute", name: "Quick Mute Toggle", category: "System", icon: "volume", description: "Toggle system audio mute/unmute with a hotkey.", trigger: "F9", actions: ["toggle_mute"] },
    { id: "tpl-sysinfo", name: "System Info to Clipboard", category: "System", icon: "cpu", description: "Copy system information (OS, CPU, RAM, disk space) to the clipboard.", trigger: "Hotkey", actions: ["execute_shell_script", "set_clipboard_text", "system_notification"] },
    { id: "tpl-recycle", name: "Empty Recycle Bin", category: "System", icon: "trash", description: "Empty the Windows Recycle Bin with a single hotkey.", trigger: "Hotkey", actions: ["execute_shell_script", "system_notification"], dangerous: true },
  ];
  templates.forEach((t) => (t.uses = Math.round(R() * 3000)));
  const agentTemplates = [
    { id: "at-cookie", name: "Cookie Clicker Agent", description: "Learns to maximize cookies per second by clicking and buying upgrades.", nodes: 14 },
    { id: "at-xor", name: "XOR Classifier", description: "Learn the XOR function — classic NN benchmark for verifying the training pipeline.", nodes: 7 },
  ];

  // NN agent graph (Cookie Clicker template laid out for a canvas, px)
  const N = (id, type, x, y, params) => ({ id, type, position: { x, y }, params: params || {} });
  const E = (source, sourceHandle, target, targetHandle) => ({ id: `e-${source}-${target}`, source, sourceHandle, target, targetHandle });
  const agentGraph = {
    name: "Cookie Clicker Agent",
    nodes: [
      N("n1", "screen_capture", 40, 60, { x: 0, y: 0, width: 400, height: 400, interval_ms: 300 }),
      N("n2", "grayscale", 40, 190),
      N("n3", "resize", 40, 300, { width: 84, height: 84 }),
      N("n4", "flatten", 40, 410),
      N("n5", "dense_layer", 300, 120, { neurons: 512, activation: "relu" }),
      N("n6", "dense_layer", 300, 250, { neurons: 256, activation: "relu" }),
      N("n7", "output_layer", 300, 380, { size: 3, activation: "none" }),
      N("n8", "policy_node", 560, 300, { strategy: "epsilon_greedy", epsilon_start: 1.0, epsilon_end: 0.1, epsilon_decay: 0.995 }),
      N("n9", "action_space", 800, 300, { actions: [{ type: "mouse_click", x: 200, y: 300, button: "left" }, { type: "mouse_click", x: 350, y: 200, button: "left" }, { type: "noop" }] }),
      N("n10", "ocr_reader", 560, 40, { x: 10, y: 10, width: 200, height: 40 }),
      N("n11", "delta_reward", 800, 40),
      N("n12", "training_config", 560, 470, { lr: 0.001, gamma: 0.99, batch_size: 32, optimizer: "adam", epsilon_start: 1.0, epsilon_end: 0.1, epsilon_decay: 0.995, action_cooldown_ms: 100 }),
      N("n13", "replay_buffer", 800, 470, { capacity: 10000 }),
      N("n14", "reward_chart", 1040, 170, { window_size: 100 }),
    ],
    edges: [
      E("n1", "image", "n2", "input"), E("n2", "output", "n3", "input"), E("n3", "output", "n4", "input"),
      E("n4", "output", "n5", "input"), E("n5", "output", "n6", "input"), E("n6", "output", "n7", "input"),
      E("n7", "output", "n8", "q_values"), E("n8", "action", "n9", "action"), E("n10", "value", "n11", "value"),
    ],
    status: "paused",
    metrics: { episode: 148, step: 52_310, reward: 0.82, cumulative_reward: 1_264.5, loss: 0.0412, epsilon: 0.21 },
    rewardHistory: [], lossHistory: [], epsilonHistory: [],
  };
  for (let i = 0; i < 120; i++) {
    const t = i / 119;
    agentGraph.rewardHistory.push(+(Math.log1p(t * 9) * 3.1 + (R() - 0.5) * 1.6 - 0.8).toFixed(3));
    agentGraph.lossHistory.push(+(0.9 * Math.exp(-t * 3.2) + 0.03 + R() * 0.06).toFixed(4));
    agentGraph.epsilonHistory.push(+Math.max(0.1, Math.pow(0.995, i * 12)).toFixed(3));
  }

  // Recorder sample (low-level hooks → actions)
  const recording = {
    startedAt: NOW - 42000,
    events: [
      { t: 0, kind: "app", label: "Activate Notepad", actionType: "activate_app", params: { appName: "Notepad" } },
      { t: 640, kind: "key", label: "Ctrl+N", actionType: "type_keystroke", params: { key: "N", modifiers: ["ctrl"] } },
      { t: 1820, kind: "text", label: "Type “Weekly report”", actionType: "type_text", params: { text: "Weekly report" } },
      { t: 3410, kind: "key", label: "Enter", actionType: "type_keystroke", params: { key: "Enter", modifiers: [] } },
      { t: 5120, kind: "mouse", label: "Click left at 412, 288", actionType: "move_click_mouse", params: { x: 412, y: 288, button: "left", clickType: "single", relative: true } },
      { t: 6930, kind: "wait", label: "Pause 1.2 s", actionType: "pause", params: { duration: 1200 } },
      { t: 8100, kind: "key", label: "Ctrl+S", actionType: "type_keystroke", params: { key: "S", modifiers: ["ctrl"] } },
      { t: 9480, kind: "text", label: "Type “report-2026-12-19”", actionType: "type_text", params: { text: "report-2026-12-19" } },
      { t: 11020, kind: "key", label: "Enter", actionType: "type_keystroke", params: { key: "Enter", modifiers: [] } },
      { t: 12750, kind: "mouse", label: "Scroll down 3 lines", actionType: "scroll_wheel", params: { direction: "down", amount: 3 } },
    ],
  };

  // .keyflow import preview
  const importPreview = {
    fileName: "northwind-team-macros.keyflow",
    path: "C:\\Users\\alex\\Downloads\\northwind-team-macros.keyflow",
    sizeBytes: 18842, format: "KeyFlow v2", schemaVersion: 2, exportedAt: NOW - 2 * DAY - 3 * HOUR, exportedBy: "WS-OPS-02",
    groups: [
      { name: "Support Replies", status: "new", macros: [
        { name: "Reply: refund approved", triggers: ["Typed string ;rfa"], actions: 2, status: "new" },
        { name: "Reply: need more info", triggers: ["Typed string ;nmi"], actions: 2, status: "new" },
        { name: "Ticket ID from clipboard", triggers: ["Ctrl+Alt+T"], actions: 4, status: "new" },
      ] },
      { name: "Window Management", status: "merge", macros: [
        { name: "Morning workspace", triggers: ["Ctrl+Alt+M"], actions: 11, status: "conflict", note: "A macro with this name exists (9 actions). Choose keep both, replace or skip." },
        { name: "Center active window", triggers: ["Win+Alt+C"], actions: 3, status: "new" },
      ] },
      { name: "Browser", status: "new", macros: [
        { name: "Fill timesheet", triggers: ["Ctrl+Alt+H"], actions: 9, status: "warning", note: "Uses 5 browser actions that are stubs in the engine (CDP)." },
        { name: "Open Grafana dashboards", triggers: ["Ctrl+Alt+O"], actions: 4, status: "new" },
      ] },
      { name: "Keyboard Maestro import", status: "new", macros: [
        { name: "Resize to 1280×720", triggers: ["Ctrl+Alt+7"], actions: 1, status: "new" },
        { name: "Search selected text", triggers: ["Ctrl+Alt+S"], actions: 3, status: "unsupported", note: "1 action could not be converted (KM “Execute AppleScript”)." },
      ] },
    ],
    variables: 6, hotkeyConflicts: [{ keys: "Ctrl+Alt+M", existing: "Morning workspace" }],
    trashAfterImport: true,
  };

  // Settings (settingsStore + appearance)
  const settings = {
    autoLaunch: true, minimizeToTray: true, closeToTray: true,
    macroSavePath: "C:\\Users\\alex\\AppData\\Roaming\\KeyFlow\\macros",
    devToolsOpen: false, telegramBotToken: "", trashKeyflowAfterImport: true,
    actionDelayMs: 0, defaultShell: "powershell", recorderIgnoreMouseMoves: true, snapshotsKeep: 50,
    jsEngine: "rquickjs", language: "English", reduceMotion: false, density: "comfortable",
  };

  // Engine / startup info (title bar + loading screen)
  const engine = {
    version: "0.9.0", engine: "keyflow-engine 0.9.0 (Rust)", runtime: "Tauri 2", status: "connected",
    // Paths the engine's last path check could not reach (drive D: not mounted). Feeds the dashboard health list.
    missingPaths: ["D:\\Archive", "D:\\Backups\\backup.log"],
    armedTriggers: macros.filter((m) => m.enabled).reduce((n, m) => n + m.triggers.filter((t) => t.enabled).length, 0),
    startupSteps: [
      { id: "engine", label: "Starting keyflow-engine", detail: "Rust · 12 ms" },
      { id: "store", label: "Loading macros", detail: `${macros.length} macros · ${groups.length} groups` },
      { id: "hooks", label: "Registering hotkeys", detail: "17 hotkeys" },
      { id: "watchers", label: "Starting folder & window watchers", detail: "2 folders · 0 windows" },
      { id: "timers", label: "Scheduling timers", detail: "4 timers" },
      { id: "ocr", label: "Checking OCR language pack", detail: "en-US" },
      { id: "nn", label: "Warming up NN engine", detail: "CPU · ndarray" },
      { id: "ready", label: "Ready", detail: "" },
    ],
  };

  KF.data = { groups, macros, runs, usage, variables, snapshots, templates, agentTemplates, agentGraph, recording, importPreview, settings, engine };

  /* Lookups & mutations shared by all screens */
  KF.macro = (id) => macros.find((m) => m.id === id);
  KF.group = (id) => groups.find((g) => g.id === id);
  KF.macrosIn = (groupId) => macros.filter((m) => m.groupId === groupId);
  /** Walk every action (incl. children / then / else) of a macro: fn(action, depth, parent, slot) */
  KF.walkActions = (list, fn, depth, parent) => {
    (list || []).forEach((a) => {
      fn(a, depth || 0, parent || null);
      ["children", "thenActions", "elseActions"].forEach((slot) => a[slot] && KF.walkActions(a[slot], fn, (depth || 0) + 1, a));
    });
  };
  KF.countActions = (m) => { let n = 0; KF.walkActions(m.actions, () => n++); return n; };
  /** KF.newAction(type) → action with default-ish params */
  KF.newAction = (type) => ({ id: KF.uid("a"), type, params: {} });

  /** Shared UI state (selection survives route changes). Screens may add keys. */
  KF.state = { selectedGroupId: "g-text", selectedMacroId: "m-02", running: null };

  /* ----------------------------------------------------------------------
     14. Fake runs: KF.runMacro(id, {stepMs, onStep, onDone, failAt, toast})
     Emits 'run:start' {macro}, 'run:step' {macro, action, index, status}, 'run:done' {macro, run}
     ---------------------------------------------------------------------- */
  KF.runMacro = function (id, o) {
    o = o || {};
    const m = KF.macro(id);
    if (!m) return null;
    if (KF.state.running) KF.state.running.cancel(true);
    const flat = [];
    KF.walkActions(m.actions, (a, depth) => flat.push({ a, depth }));
    const stepMs = o.stepMs || 320;
    let i = -1, timer = null, cancelled = false;
    const started = Date.now();
    const timings = [];
    const api = { macro: m, cancel: (silent) => { cancelled = true; clearTimeout(timer); finish("cancelled", silent); } };
    KF.state.running = api;
    KF.emit("run:start", { macro: m });
    const next = () => {
      if (cancelled) return;
      if (i >= 0) { KF.emit("run:step", { macro: m, action: flat[i].a, index: i, status: o.failAt === i ? "error" : "done" }); o.onStep && o.onStep(flat[i].a, i, o.failAt === i ? "error" : "done"); timings.push({ actionId: flat[i].a.id, actionType: flat[i].a.type, durationMs: Math.round(stepMs * (0.5 + Math.random())), status: o.failAt === i ? "error" : "success" }); if (o.failAt === i) return finish("error"); }
      i++;
      if (i >= flat.length) return finish("success");
      KF.emit("run:step", { macro: m, action: flat[i].a, index: i, status: "running" });
      o.onStep && o.onStep(flat[i].a, i, "running");
      timer = setTimeout(next, flat[i].a.type === "pause" ? stepMs * 1.6 : stepMs);
    };
    function finish(status, silent) {
      if (KF.state.running === api) KF.state.running = null;
      const run = { id: KF.uid("r"), macroId: m.id, macroName: m.name, timestamp: started, durationMs: Date.now() - started, status, triggerType: "manual", triggerLabel: "Run from editor", actionTimings: timings, error: status === "error" ? KF.actionMeta(flat[o.failAt].a.type).name + " failed (simulated)" : undefined };
      runs.unshift(run);
      m.lastRun = started; m.runCount++;
      KF.emit("run:done", { macro: m, run });
      o.onDone && o.onDone(run);
      if (silent || o.toast === false) return;
      if (status === "success") KF.toast({ type: "success", title: `${m.name} finished`, description: `${flat.length} actions in ${KF.fmt.ms(run.durationMs)}` });
      else if (status === "error") KF.toast({ type: "error", title: `${m.name} failed`, description: run.error, action: { label: "Debug", onClick: () => KF.go("/test") } });
      else KF.toast({ title: `${m.name} cancelled` });
    }
    setTimeout(next, 60);
    return api;
  };

  /* ----------------------------------------------------------------------
     15. Router: KF.route(pattern, render, opts) · KF.go(path) · KF.current()
     render(view, params, query) may return a cleanup function.
     opts: {title, nav ('/macros'), layout: 'app' | 'focus' | 'full' | 'spec', back, backLabel, placeholder}
     'focus' = full-window editor: title bar stays (window chrome + a Back button), sidebar/rail hidden,
               #view takes the whole body. Leaving the route brings the sidebar back in its saved state.
               back: path string | (params, query) => path | false (hide the title-bar Back button);
               default = the last non-focus app route. backLabel: text on that button (default "Back").
     'spec' = the design handover: shown full-window without the app shell (not part of the app).
     Later registrations of the same pattern replace earlier ones.
     ---------------------------------------------------------------------- */
  const routes = [];
  let _lastAppPath = "/dashboard", _lastNonFocusPath = "/dashboard", _focusBack = null;
  let _syncRail = () => {}, _syncStage = () => {};
  KF.route = function (pattern, render, opts) {
    const keys = [];
    const rx = new RegExp("^" + pattern.replace(/\/:([\w]+)/g, (_, k) => (keys.push(k), "/([^/]+)")) + "/?$");
    const idx = routes.findIndex((r) => r.pattern === pattern);
    const entry = { pattern, keys, rx, render, opts: opts || {} };
    if (idx >= 0) routes[idx] = entry; else routes.push(entry);
  };
  KF.routes = () => routes.map((r) => ({ pattern: r.pattern, title: r.opts.title, placeholder: !!r.opts.placeholder }));
  KF.go = (path, o) => { const h2 = "#" + path; if (o && o.replace) location.replace(h2); else if (location.hash === h2) KF._render(); else location.hash = h2; };
  let _cur = { path: "", params: {}, cleanup: null };
  KF.current = () => ({ path: _cur.path, params: _cur.params, pattern: _cur.pattern, layout: _cur.layout || "app" });
  /** KF.layout() → 'app' | 'focus' | 'full' | 'spec' (the current route's layout) */
  KF.layout = () => _cur.layout || "app";
  /** KF.exitFocus(): leave a focus-layout route (same as the title-bar Back button). */
  KF.exitFocus = () => { if (KF.layout() === "focus") KF.go(_focusBack || _lastNonFocusPath || "/dashboard"); };
  KF._render = function () {
    const raw = location.hash.replace(/^#/, "") || "/loading";
    const [path, qs] = raw.split("?");
    const query = Object.fromEntries(new URLSearchParams(qs || ""));
    let match = null, params = {};
    for (const r of routes) { const m = r.rx.exec(path); if (m) { match = r; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]))); break; } }
    const view = document.getElementById("view");
    if (!view) return;
    try { _cur.cleanup && _cur.cleanup(); } catch (e) { console.error(e); }
    KF.closePopovers();
    hideTip();
    view.innerHTML = "";
    view.className = "";
    view.scrollTop = 0;
    _cur = { path, params, pattern: match && match.pattern, layout: (match && match.opts.layout) || "app", cleanup: null };
    const app = document.querySelector(".app");
    const opts = (match && match.opts) || {};
    if (app) app.dataset.layout = opts.layout || "app";
    view.dataset.route = match ? match.pattern : "404";
    // Sidebar + title bar crumb
    const navKey = opts.nav || "/" + path.split("/")[1];
    KF.$$("[data-nav]").forEach((n) => (n.getAttribute("data-nav") === navKey ? n.setAttribute("aria-current", "page") : n.removeAttribute("aria-current")));
    const layout = opts.layout || "app";
    if ((layout === "app" || layout === "focus") && match) _lastAppPath = raw;
    if (layout === "app" && match) _lastNonFocusPath = raw;
    // Focus layout: title-bar Back button (window chrome stays; the sidebar is hidden by CSS)
    const back = document.getElementById("btn-focus-back");
    if (layout === "focus") {
      const b = opts.back;
      _focusBack = b === false ? null : typeof b === "function" ? b(params, query) : b || _lastNonFocusPath || "/dashboard";
      if (back) { back.hidden = !_focusBack; const lbl = back.querySelector(".titlebar-back-label"); if (lbl) lbl.textContent = opts.backLabel || "Back"; back.setAttribute("aria-label", (opts.backLabel ? "Back to " + opts.backLabel : "Back") + " (leave the editor)"); }
    } else { _focusBack = null; if (back) back.hidden = true; }
    _syncRail();
    _syncStage(layout);
    const crumb = document.getElementById("crumb");
    if (crumb) crumb.innerHTML = opts.title ? `<b>${KF.esc(typeof opts.title === "function" ? opts.title(params) : opts.title)}</b>` : "";
    document.title = (opts.title ? (typeof opts.title === "function" ? opts.title(params) : opts.title) + " · " : "") + "KeyFlow";
    if (!match) {
      view.appendChild(h("div.placeholder", null, KF.empty({ icon: "alert-circle", title: "Page not found", description: `No screen is registered for “${path}”.`, actions: [KF.btn("Go to dashboard", { variant: "primary", onClick: () => KF.go("/dashboard") })] })));
      return;
    }
    view.classList.add("view-enter");
    try { const c = match.render(view, params, query); if (typeof c === "function") _cur.cleanup = c; }
    catch (e) { console.error("[KF] render failed for " + match.pattern, e); view.appendChild(KF.empty({ icon: "bug", title: "This screen crashed", description: String(e && e.message) })); }
    KF.emit("route", KF.current());
  };
  window.addEventListener("hashchange", KF._render);
  // keep the Macros count in the nav current when screens add or remove macros
  const _syncNavCount = () => { const el = document.querySelector('[data-nav="/macros"] .nav-meta'); if (el && KF.data && KF.data.macros) el.textContent = String(KF.data.macros.length); };
  window.addEventListener("hashchange", _syncNavCount);
  document.addEventListener("click", () => setTimeout(_syncNavCount, 0), true);

  /* Placeholder routes: real screens override them by registering the same pattern. */
  const PLACEHOLDERS = [
    ["/loading", "Starting KeyFlow", "sparkles", "full"],
    ["/dashboard", "Dashboard", "dashboard"],
    ["/macros", "Macros", "zap"],
    ["/macros/:id/graph", "Node graph", "workflow", null, "/macros"],
    ["/insights", "Insights", "chart"],
    ["/agent", "Agent editor", "network"],
    ["/test", "Test window", "flask"],
    ["/recorder", "Recorder", "record"],
    ["/import", "Import preview", "import"],
    ["/settings", "Settings", "gear"],
    ["/templates", "Templates", "template"],
    ["/history", "History", "history", null, "/macros"],
  ];
  PLACEHOLDERS.forEach(([p, title, icon, layout, nav]) =>
    KF.route(p, (view) => {
      view.appendChild(h("div.placeholder", null, KF.empty({
        icon: "construction", title: title + " is being built",
        description: "This screen is under construction in the redesign. The shell, navigation and components around it already work.",
        actions: [KF.btn("Back to dashboard", { icon: "arrow-left", onClick: () => KF.go("/dashboard") })],
      })));
    }, { title, layout, nav, placeholder: true }));
  // The design handover is not an app screen: it renders full-window without the shell.
  KF.route("/design", (view) => { view.appendChild(h("div.placeholder", null, KF.empty({ icon: "construction", title: "Design handover is being built" }))); }, { title: "Design handover", layout: "spec", placeholder: true });
  // #/macros/<id> opens a macro. Fallback until the macros screen registers this pattern itself:
  // select the macro and show the list/editor route.
  KF.route("/macros/:id", (view, params) => {
    const m = KF.macro(params.id);
    if (m) { KF.state.selectedMacroId = m.id; KF.state.selectedGroupId = m.groupId; }
    const r = routes.find((x) => x.pattern === "/macros");
    return r ? r.render(view, {}, {}) : undefined;
  }, { title: (p) => (KF.macro(p.id) ? KF.macro(p.id).name : "Macro"), nav: "/macros", placeholder: true });

  /* ----------------------------------------------------------------------
     16. Shell wiring (runs on DOMContentLoaded, after every screen script)
     ---------------------------------------------------------------------- */
  /* Sidebar (revision 3): WORKSPACE · TOOLS · APP. Expanded shows labels, counts and the engine card;
     collapsed is the 54px icon rail (section labels become quiet dividers, labels show as tooltips).
     Entries: {path, label, icon, kbd?, count?: () => number, status?} | {section:'Label'} | {divider:true} | {spacer:true}.
     History lives in the macro editor and the design handover is not part of the app, so neither is here. */
  KF.nav = [
    { section: "Workspace" },
    { path: "/dashboard", label: "Dashboard", icon: "dashboard", kbd: "Ctrl+1" },
    { path: "/macros", label: "Macros", icon: "zap", kbd: "Ctrl+2", count: () => macros.length },
    { path: "/agent", label: "Agent", icon: "network", kbd: "Ctrl+3" },
    { section: "Tools" },
    { path: "/insights", label: "Insights", icon: "chart" },
    { path: "/test", label: "Test window", icon: "flask" },
    { path: "/recorder", label: "Recorder", icon: "record" },
    { path: "/templates", label: "Templates", icon: "template" },
    { path: "/import", label: "Import", icon: "import" },
    { spacer: true },
    { section: "App" },
    { path: "/settings", label: "Settings", icon: "gear", kbd: "Ctrl+,", status: true },
  ];

  /* KF.sidebar: 'expanded' (default) | 'collapsed', saved in localStorage['kf-sidebar'].
     The state lives on <html data-sidebar>. Focus/full/spec layouts hide the sidebar without
     changing it, so the next app route shows it exactly as it was. */
  const SB_KEY = "kf-sidebar";
  let _sbTimer = null;
  const _sbRead = () => { try { return localStorage.getItem(SB_KEY) === "collapsed" ? "collapsed" : "expanded"; } catch (e) { return "expanded"; } };
  let _sb = _sbRead();
  document.documentElement.setAttribute("data-sidebar", _sb);
  KF.sidebar = {
    get: () => _sb,
    /** set(state, {animate}): animate defaults to "pointer input and no reduced motion" (Emil: keyboard toggles are instant) */
    set(state, o) {
      if (state !== "expanded" && state !== "collapsed") return;
      if (state === _sb) return;
      const animate = o && o.animate != null ? !!o.animate : KF.lastInput() !== "keyboard";
      const app = document.querySelector(".app");
      if (app && animate && !KF.reducedMotion() && KF.layout() === "app") {
        app.classList.add("is-sb-anim");
        clearTimeout(_sbTimer);
        _sbTimer = setTimeout(() => { _syncRail(true); app.classList.remove("is-sb-anim"); }, 250);
      }
      _sb = state;
      document.documentElement.setAttribute("data-sidebar", state);
      if (!app || !app.classList.contains("is-sb-anim")) _syncRail(true);
      try { localStorage.setItem(SB_KEY, state); } catch (e) {}
      hideTip();
      KF.emit("sidebar", { state });
    },
    toggle(o) { KF.sidebar.set(_sb === "expanded" ? "collapsed" : "expanded", o); },
    onChange: (fn) => KF.on("sidebar", fn),
  };

  function themeMenu(anchor) {
    const cur = KF.theme.get();
    KF.menu(anchor, [
      { heading: "Appearance" },
      { label: "Light", icon: "sun", checked: cur === "light", onSelect: () => KF.theme.set("light") },
      { label: "Dark", icon: "moon", checked: cur === "dark", onSelect: () => KF.theme.set("dark") },
      { label: "System", icon: "monitor", checked: cur === "system", onSelect: () => KF.theme.set("system") },
    ], { placement: "bottom-end", width: 180 });
  }
  KF.themeMenu = themeMenu;

  function appMenu(anchor) {
    KF.menu(anchor, [
      { label: "New macro", icon: "plus", kbd: "Ctrl+N", onSelect: () => KF.go("/macros") },
      { label: "Import .keyflow…", icon: "import", kbd: "Ctrl+O", onSelect: () => KF.go("/import") },
      { label: "Command palette", icon: "search", kbd: "Ctrl+K", onSelect: () => KF.openCommand() },
      { sep: true },
      { label: "Replay start animation", icon: "sparkles", onSelect: () => KF.go("/loading?replay=1") },
      { sep: true },
      { label: "Settings", icon: "gear", kbd: "Ctrl+,", onSelect: () => KF.go("/settings") },
    ], { placement: "bottom-start", width: 240 });
  }

  /* Command palette: no open/close animation (keyboard UI, used constantly) */
  KF.openCommand = function () {
    if (document.querySelector(".cmdk-backdrop")) return;
    const prev = document.activeElement;
    const input = h("input.cmdk-input", { placeholder: "Search macros, screens and actions…", "aria-label": "Command", role: "combobox", "aria-expanded": "true", "aria-controls": "cmdk-list", autocomplete: "off" });
    const list = h("div.cmdk-list.scroll", { id: "cmdk-list", role: "listbox" });
    const box = h("div.cmdk", { role: "dialog", "aria-modal": "true", "aria-label": "Command palette" },
      h("div.cmdk-card", null, h("div.cmdk-input-row", null, KF.iconEl("search"), input, h("kbd.kbd", null, "Esc")), list,
      ), h("div.cmdk-foot", null, h("span", { html: KF.kbd("up") + KF.kbd("down") + " navigate" }), h("span", { html: KF.kbd("enter") + " open" }), h("span", { html: KF.kbd("esc") + " close" })));
    const back = h("div.cmdk-backdrop", null, box);
    const items = [
      ...KF.nav.filter((n) => n.path).map((n) => ({ group: "Go to", label: n.label, icon: n.icon, hint: "#" + n.path, run: () => KF.go(n.path) })),
      ...macros.map((m) => ({ group: "Run macro", label: m.name, icon: "play", hint: (m.triggers[0] && m.triggers[0].config.keys) || KF.group(m.groupId).name, run: () => { KF.runMacro(m.id); } })),
      ...macros.map((m) => ({ group: "Edit macro", label: m.name, icon: "pencil", hint: KF.group(m.groupId).name, run: () => { KF.state.selectedMacroId = m.id; KF.state.selectedGroupId = m.groupId; KF.go("/macros"); } })),
      { group: "Appearance", label: "Toggle light / dark", icon: "moon", hint: "Theme", run: () => KF.theme.toggle() },
      { group: "Appearance", label: "Replay start animation", icon: "sparkles", hint: "", run: () => KF.go("/loading?replay=1") },
    ];
    let hi = 0, shown = [];
    const render = () => {
      const q = input.value.trim().toLowerCase();
      shown = items.filter((it) => !q || (it.label + " " + it.group).toLowerCase().includes(q));
      if (!q) shown = shown.filter((it) => it.group !== "Edit macro").slice(0, 24);
      list.innerHTML = "";
      if (!shown.length) { list.appendChild(h("div.cmdk-empty", null, "No results for “" + input.value + "”")); return; }
      let g = null;
      shown.forEach((it, i) => {
        if (it.group !== g) { g = it.group; list.appendChild(h("div.cmdk-group", null, g)); }
        const b = h("button", { type: "button", class: "cmdk-item", role: "option", id: "cmdk-" + i, "aria-selected": String(i === hi), "data-highlighted": i === hi ? "" : null, onClick: () => choose(i), onPointermove: () => setHi(i, false) }, KF.iconEl(it.icon), h("span.t-trunc", null, it.label), h("span.cmdk-hint", null, it.hint || ""));
        list.appendChild(b);
      });
      input.setAttribute("aria-activedescendant", "cmdk-" + hi);
    };
    const setHi = (i, scroll) => {
      hi = KF.clamp(i, 0, shown.length - 1);
      KF.$$(".cmdk-item", list).forEach((b, j) => { b.toggleAttribute("data-highlighted", j === hi); b.setAttribute("aria-selected", String(j === hi)); });
      input.setAttribute("aria-activedescendant", "cmdk-" + hi);
      if (scroll !== false) { const el = document.getElementById("cmdk-" + hi); el && el.scrollIntoView({ block: "nearest" }); }
    };
    const close = () => { back.remove(); prev && prev.focus && prev.focus({ preventScroll: true }); };
    const choose = (i) => { const it = shown[i]; close(); it && it.run(); };
    input.addEventListener("input", () => { hi = 0; render(); });
    back.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setHi(hi + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setHi(hi - 1); }
      else if (e.key === "Enter") { e.preventDefault(); choose(hi); }
    });
    back.addEventListener("pointerdown", (e) => e.target === back && close());
    document.body.appendChild(back);
    render();
    input.focus();
  };

  function wireShell() {
    const nav = document.getElementById("nav");
    if (nav) {
      const ind = h("span.rail-indicator", { "aria-hidden": "true" });
      nav.appendChild(ind);
      let firstSection = true;
      KF.nav.forEach((n) => {
        if (n.section) { nav.appendChild(h("div", { class: "rail-section" + (firstSection ? " is-first" : ""), "aria-hidden": "true" }, h("span.rail-section-label", null, n.section))); firstSection = false; return; }
        if (n.divider) return nav.appendChild(h("div.rail-sep", { role: "separator" }));
        if (n.spacer) return nav.appendChild(h("div.rail-spacer", { "aria-hidden": "true" }));
        // .nav-item/.nav-meta kept as aliases so older lookups ('.nav-item[data-nav="/macros"] .nav-meta') still work
        const a = h("a.rail-item.nav-item", { href: "#" + n.path, "data-nav": n.path, "data-tip": n.label, "data-tip-when": "collapsed", "data-tip-side": "right", "data-tip-kbd": n.kbd || null, tabindex: "-1" },
          KF.iconEl(n.icon), h("span.rail-label", null, n.label));
        if (n.count) a.appendChild(h("span.rail-meta.nav-meta", null, String(n.count())));
        if (n.status) a.appendChild(h("span.rail-dot", { id: "rail-dot", "aria-hidden": "true" }));
        nav.appendChild(a);
      });
      const items = () => KF.$$(".rail-item", nav);
      // Roving tabindex: one tab stop; arrow keys move through the rail (Enter opens). Same in both states.
      nav.addEventListener("keydown", (e) => {
        const list = items(), i = list.indexOf(document.activeElement);
        if (i < 0) return;
        let n = null;
        if (e.key === "ArrowDown" || e.key === "ArrowRight") n = (i + 1) % list.length;
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") n = (i - 1 + list.length) % list.length;
        else if (e.key === "Home") n = 0;
        else if (e.key === "End") n = list.length - 1;
        if (n == null) return;
        e.preventDefault();
        list.forEach((x, j) => x.setAttribute("tabindex", j === n ? "0" : "-1"));
        list[n].focus();
      });
      nav.addEventListener("focusout", (e) => { if (!nav.contains(e.relatedTarget)) _syncRail(); });
      let placed = false;
      _syncRail = (forceInstant) => {
        const list = items();
        const cur = list.find((x) => x.getAttribute("aria-current") === "page");
        list.forEach((x) => x.setAttribute("tabindex", x === (cur || list[0]) ? "0" : "-1"));
        if (!cur) { ind.style.opacity = "0"; return; }
        // The indicator slides between items (spatial cue); instant from the keyboard or on first paint.
        const instant = forceInstant === true || !placed || KF.lastInput() === "keyboard" || !cur.offsetHeight;
        ind.toggleAttribute("data-instant", instant);
        ind.style.opacity = "1";
        ind.style.transform = `translateY(${cur.offsetTop + cur.offsetHeight / 2 - 9}px)`;
        if (cur.offsetHeight) placed = true;
      };
      window.addEventListener("resize", () => { placed = false; _syncRail(); });
    }
    // Sidebar toggle (top of the rail) + engine card (expanded only)
    const sbBtn = document.getElementById("btn-sidebar");
    const engSlot = document.querySelector("#rail-engine > div");
    const engCard = h("a.engine-card", { href: "#/settings?s=engine" },
      h("span.dot.dot-success", { "aria-hidden": "true" }),
      h("span.engine-card-text", null, h("span.engine-card-title"), h("span.engine-card-sub")));
    if (engSlot) engSlot.appendChild(engCard);
    const syncSidebar = () => {
      const open = _sb === "expanded";
      if (sbBtn) {
        sbBtn.innerHTML = KF.icon(open ? "sidebar-close" : "sidebar-open");
        sbBtn.setAttribute("aria-expanded", String(open));
        sbBtn.setAttribute("aria-label", open ? "Collapse sidebar" : "Expand sidebar");
        sbBtn.setAttribute("data-tip", open ? "Collapse sidebar" : "Expand sidebar");
      }
      const eng = document.getElementById("rail-engine");
      if (eng) { eng.inert = !open; eng.setAttribute("aria-hidden", String(!open)); }
    };
    if (sbBtn) sbBtn.addEventListener("click", () => KF.sidebar.toggle());
    KF.sidebar.onChange(syncSidebar);
    syncSidebar();
    const backBtn = document.getElementById("btn-focus-back");
    if (backBtn) backBtn.addEventListener("click", () => KF.exitFocus());
    // Mockup switch, outside the app window: App | Spec (design handover, not part of the app).
    const stageSlot = document.getElementById("stage-switch");
    if (stageSlot) {
      const seg = KF.segmented({
        size: "sm", ariaLabel: "Mockup view", value: "app",
        options: [{ value: "app", label: "App", icon: "monitor", tip: "The KeyFlow app" }, { value: "spec", label: "Spec", icon: "palette", tip: "Design handover (not part of the app)" }],
        onChange: (v) => KF.go(v === "spec" ? "/design" : _lastAppPath || "/dashboard"),
      });
      stageSlot.appendChild(seg);
      _syncStage = (layout) => { const v = layout === "spec" ? "spec" : "app"; if (seg.value !== v) seg.setValue(v); };
    }
    const brand = document.getElementById("brand-logo");
    if (brand) brand.innerHTML = KF.logo({ size: 20, decorative: true });
    const on = (id, fn) => { const el = document.getElementById(id); el && el.addEventListener("click", (e) => fn(el, e)); };
    on("btn-theme", themeMenu);
    on("btn-appmenu", appMenu);
    on("btn-search", () => KF.openCommand());
    on("win-min", () => KF.toast({ title: "Minimised to tray", description: "KeyFlow keeps running. (Mockup: window stays open.)" }));
    on("win-max", (el) => { const app = document.querySelector(".app"); app.classList.toggle("is-max"); el.setAttribute("aria-label", app.classList.contains("is-max") ? "Restore" : "Maximise"); });
    on("win-close", () => KF.toast({ title: "KeyFlow is still running in the tray", description: "Close to tray is on in Settings.", action: { label: "Settings", onClick: () => KF.go("/settings") } }));
    // Theme icon follows the resolved theme
    const syncThemeIcon = () => { const b = document.getElementById("btn-theme"); if (b) b.innerHTML = KF.icon(KF.theme.get() === "system" ? "monitor" : KF.theme.resolved() === "dark" ? "moon" : "sun"); };
    KF.theme.onChange(syncThemeIcon);
    syncThemeIcon();
    // Engine pill reacts to fake runs
    const pill = document.getElementById("engine-pill");
    const idle = () => { if (!pill) return; pill.classList.remove("is-running"); pill.classList.toggle("is-paused", !!KF.state.triggersPaused); pill.innerHTML = KF.state.triggersPaused ? `<span class="dot dot-warning"></span>Triggers paused` : `<span class="dot dot-success"></span>Engine connected · ${engine.armedTriggers} triggers armed`; };
    KF.on("run:start", ({ macro }) => { if (!pill) return; pill.classList.add("is-running"); pill.innerHTML = `<span class="dot dot-accent dot-pulse"></span>Running ${KF.esc(macro.name)}`; });
    KF.on("run:done", idle);
    idle();
    const ver = document.getElementById("brand-ver");
    if (ver) ver.textContent = "v" + engine.version;
    // Engine status lives in the title-bar pill and on the rail dot (Settings).
    const dot = document.getElementById("rail-dot");
    const syncDot = () => {
      if (!dot) return;
      const st = KF.state.running ? "running" : KF.state.triggersPaused ? "paused" : "ok";
      dot.dataset.status = st;
      const item = dot.parentElement;
      item.setAttribute("data-tip", "Settings · " + (st === "running" ? "engine running a macro" : st === "paused" ? "triggers paused" : "engine connected"));
      item.setAttribute("aria-label", item.getAttribute("data-tip"));
      // Engine card in the expanded sidebar mirrors the same state
      const t = engCard.querySelector(".engine-card-title"), sub = engCard.querySelector(".engine-card-sub"), d = engCard.querySelector(".dot");
      t.textContent = st === "running" ? "Running " + KF.state.running.macro.name : st === "paused" ? "Triggers paused" : "Engine connected";
      sub.textContent = st === "paused" ? "Nothing fires until you resume" : `v${engine.version} · ${engine.armedTriggers} triggers armed`;
      d.className = "dot " + (st === "running" ? "dot-accent dot-pulse" : st === "paused" ? "dot-warning" : "dot-success");
      engCard.setAttribute("aria-label", t.textContent + ", " + sub.textContent + ". Open engine settings");
    };
    KF.on("run:start", syncDot);
    KF.on("run:done", () => setTimeout(syncDot, 0));
    KF.on("triggers:pause", ({ paused }) => { KF.state.triggersPaused = !!paused; syncDot(); if (!KF.state.running) idle(); });
    syncDot();
    // Global shortcuts (no animation for keyboard-opened UI)
    document.addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); KF.openCommand(); }
      else if (mod && e.key === ",") { e.preventDefault(); KF.go("/settings"); }
      else if (mod && e.shiftKey && e.key.toLowerCase() === "l") { e.preventDefault(); KF.theme.toggle(); }
      else if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") { if (KF.layout() === "app") { e.preventDefault(); KF.sidebar.toggle(); } }
      else if (mod && !e.shiftKey && !e.altKey && /^[1-3]$/.test(e.key)) { const t = KF.nav.filter((n) => n.path)[+e.key - 1]; if (t) { e.preventDefault(); KF.go(t.path); } }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    wireShell();
    KF.theme.apply();
    if (!location.hash) location.replace("#/loading");
    KF._render();
  });
})();
