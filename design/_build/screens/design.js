/* #/design: design handover (GOAL.md §5). NOT part of the app: it is a document
   about the app, shown full-window without the app shell ("Spec" in the mockup
   switch above the window). Every value is read from the live stylesheet
   (:root and html.dark), so this page can't drift from base.css. */
const { h, icon, esc } = KF;

/* ---------- read tokens from the CSS ---------- */
function readTokens() {
  const light = {}, dark = {};
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch (e) { continue; }
    for (const r of rules) {
      if (!r.style || !r.selectorText) continue;
      const target = r.selectorText === ":root" ? light : r.selectorText === "html.dark" ? dark : null;
      if (!target) continue;
      for (let i = 0; i < r.style.length; i++) {
        const name = r.style[i];
        if (name.startsWith("--")) target[name] = r.style.getPropertyValue(name).trim();
      }
    }
  }
  const resolve = (val, theme, depth) => {
    if (!val || (depth || 0) > 6) return val;
    return val.replace(/var\((--[\w-]+)(?:,\s*([^)]+))?\)/g, (_, n, fb) => {
      const v = (theme === "dark" && dark[n] != null ? dark[n] : light[n]);
      return v != null ? resolve(v, theme, (depth || 0) + 1) : fb || "";
    });
  };
  return { light, dark, resolve, get: (n, theme) => resolve(theme === "dark" && dark[n] != null ? dark[n] : light[n], theme) };
}

const ROLE = {
  "--bg-chrome": "Title bar + icon rail", "--bg-view": "Main view surface", "--bg-panel": "Outer Kitchen panel", "--bg-card": "Inner Kitchen card",
  "--bg-well": "Inset well, code, previews", "--bg-raised": "Popover, menu, dialog, toast", "--bg-hover": "Hover fill", "--bg-active": "Pressed / active fill",
  "--bg-selected": "Selected row", "--bg-input": "Input field", "--bg-tooltip": "Tooltip", "--bg-backdrop": "Dialog scrim",
  "--border-subtle": "Dividers, panel edge", "--border": "Card + control edge", "--border-strong": "Hover edge, checkbox", "--border-input": "Input edge",
  "--text-1": "Primary text", "--text-2": "Labels, secondary", "--text-3": "Descriptions, meta", "--text-4": "Placeholder, captions", "--text-on-strong": "Text on graphite",
  "--accent": "Bronze accent fill", "--accent-hover": "Accent hover", "--accent-text": "Accent text", "--accent-bg": "Accent tint", "--accent-bg-hover": "Accent tint hover", "--accent-border": "Accent edge",
  "--focus": "Focus outline (2px, offset 2px)",
  "--success": "Success fill", "--success-text": "Success text", "--success-bg": "Success tint", "--success-border": "Success edge",
  "--warning": "Warning fill", "--warning-text": "Warning text", "--warning-bg": "Warning tint", "--warning-border": "Warning edge",
  "--danger": "Danger fill", "--danger-text": "Danger text", "--danger-bg": "Danger tint", "--danger-border": "Danger edge",
  "--info": "Info fill", "--info-text": "Info text", "--info-bg": "Info tint", "--info-border": "Info edge",
};

const SECTIONS = [
  ["overview", "Overview"], ["logo", "Logo"], ["color", "Colour"], ["semantic", "Semantic tokens"], ["categories", "Action categories"],
  ["type", "Typography"], ["space", "Spacing & radii"], ["elevation", "Elevation"], ["motion", "Motion"], ["icons", "Icons"],
  ["components", "Components"], ["patterns", "Dashboard & insights"], ["layout", "Window, sidebar & focus"], ["loading", "Start animation"],
];

KF.route("/design", (view) => {
  const T = readTokens();
  const root = KF.screen("design", view);
  const copy = (txt, label) => KF.copyText(txt, { toast: label ? `Copied ${label}` : undefined });

  const tokensCss = () => {
    const fmt = (obj) => Object.entries(obj).map(([k, v]) => `  ${k}: ${v};`).join("\n");
    return `/* KeyFlow design tokens: light (:root) and dark (html.dark) */\n:root {\n${fmt(T.light)}\n}\n\nhtml.dark {\n${fmt(T.dark)}\n}\n`;
  };
  const tokensJson = () => {
    const out = { light: {}, dark: {} };
    Object.keys(T.light).forEach((k) => { out.light[k] = T.get(k, "light"); out.dark[k] = T.get(k, "dark"); });
    return JSON.stringify(out, null, 2);
  };

  const themeSeg = KF.segmented({
    ariaLabel: "Theme", size: "sm", value: KF.theme.get(),
    options: [{ value: "light", label: "Light", icon: "sun" }, { value: "dark", label: "Dark", icon: "moon" }, { value: "system", label: "System", icon: "monitor" }],
    onChange: (v) => KF.theme.set(v),
  });
  const offTheme = KF.theme.onChange(() => themeSeg.setValue(KF.theme.get()));

  root.appendChild(KF.pageHead({
    title: h("span.dz-title", null, "KeyFlow redesign: design handover", h("span.badge.badge-outline.dz-notapp", null, "not part of the app")), icon: "palette",
    sub: "Exact tokens, assets and components for the Tauri + React rebuild · dqnamo Kitchen × Emil Kowalski",
    actions: [KF.btn("Back to the app", { icon: "arrow-left", variant: "ghost", onClick: () => KF.go("/dashboard") }), themeSeg,
      KF.btn("Copy CSS", { icon: "copy", onClick: () => copy(tokensCss(), "all tokens as CSS") }),
      KF.btn("tokens.json", { icon: "download", variant: "primary", onClick: () => KF.download("keyflow-tokens.json", tokensJson(), "application/json") })],
  }));

  const toc = h("nav.dz-toc", { "aria-label": "Sections" }, SECTIONS.map(([id, label], i) => h("a", { href: "#/design", "data-sec": id, onClick: (e) => { e.preventDefault(); const t = main.querySelector("#dz-" + id); t && t.scrollIntoView({ block: "start" }); t && t.focus({ preventScroll: true }); } }, h("span.n", null, String(i + 1).padStart(2, "0")), label)));
  const inner = h("div.dz-inner");
  const main = h("div.dz-main.scroll", null, inner);
  root.appendChild(h("div.dz-layout", null, toc, main));

  const section = (id, title, desc, ...content) => {
    const i = SECTIONS.findIndex((s) => s[0] === id);
    return h("section.dz-sec", { id: "dz-" + id, tabindex: "-1", "aria-labelledby": "dzh-" + id },
      h("div.dz-sec-head", null, h("span.n", null, String(i + 1).padStart(2, "0")), h("h2", { id: "dzh-" + id }, title), desc ? h("p", null, desc) : null),
      ...content);
  };
  const panel = (title, iconName, ...content) => h("div.panel", null, title ? h("div.panel-head", null, h("span.panel-title", { html: (iconName ? icon(iconName) : "") + esc(title) })) : null, ...content);
  const card = (...c) => h("div.card", null, ...c);

  // Scroll-spy for the TOC
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) KF.$$("a", toc).forEach((a) => a.setAttribute("aria-current", String(a.dataset.sec === en.target.id.slice(3)))); });
  }, { root: main, rootMargin: "0px 0px -70% 0px" });

  /* 01 Overview -------------------------------------------------------- */
  const principles = [
    ["layers", "Nested surfaces", "Outer panel r16 / p4 on gs-2 → inner card r12 with a 2px bottom border. That thicker bottom edge is the signature."],
    ["pointer", "Physical controls", "Buttons have a face over a firm edge. Hover dips 1px, press goes the full depth or scales to 0.97."],
    ["type", "Small, quiet type", "Inter 13px body, 12px controls, 10px captions. Hierarchy from weight and grey steps, not size."],
    ["zap", "Motion with a reason", "ease-out (0.23, 1, 0.32, 1), 120–220ms. Nothing animates when opened from the keyboard."],
  ];
  inner.appendChild(section("overview", "Overview", "What makes it look and feel like KeyFlow.",
    h("div.dz-hero", null,
      panel("Principles", "sparkles", card(h("div.card-body", null, h("div.dz-principles", null, principles.map(([ic, t, d]) => h("div.dz-principle", null, KF.iconEl(ic), h("div", null, h("b", null, t), d))))))),
      panel("Sources", "link", card(h("div.card-body", null,
        h("p.dz-note", { html: "<b>Look:</b> dqnamo Kitchen (Radix gray + bronze, tactile buttons, nested borders). <b>Motion & polish:</b> Emil Kowalski's design-engineering rules. <b>Product:</b> KeyFlow repo (<code class=\"inline\">src/models/action.ts</code>, stores, services)." }),
        h("p.dz-note", { html: "Everything on this page is read from the stylesheet at runtime, so values are exact. Click any swatch or table row to copy its value." }),
        h("div.row-flex", null, h("span.badge.badge-accent", null, "Light + dark"), h("span.badge", null, "1280 × 800 design size"), h("span.badge", null, "min 1024 wide")))))),
  ));

  /* 02 Logo ------------------------------------------------------------ */
  const logoTile = (variant, cls, title, sub) => h("div.card.dz-logo-tile", null,
    h("div", { class: "dz-logo-stage " + cls, html: KF.logo({ variant, size: 96 }) }),
    h("div.dz-logo-meta", null, h("div.t", null, h("b", null, title), h("span", null, sub)),
      KF.btn("", { icon: "copy", size: "sm", variant: "ghost", tip: "Copy SVG", onClick: () => copy(KF.logoSVG(variant), title + " SVG") }),
      KF.btn("", { icon: "download", size: "sm", variant: "ghost", tip: "Download .svg", onClick: () => KF.download(`keyflow-logo-${variant}.svg`, KF.logoSVG(variant), "image/svg+xml") })));
  const lockup = (variant, bg) => h("div.dz-lockup", { style: { background: bg }, html: KF.logoSVG(variant, { wordmark: true }).replace(/width="720" height="192"/, "") });
  const sizes = [16, 20, 24, 32, 48, 64, 128].map((s) => h("figure", null, h("div", { html: KF.logo({ size: s }) }), h("figcaption", null, s + "px")));
  const LC = KF.logoColors;
  inner.appendChild(section("logo", "Logo", "The old flame-on-a-key, redrawn as a Kitchen keycap with an ember flame.",
    panel("Marks", "sparkles", h("div.dz-logos", null,
      logoTile("light", "light", "Light", "On light surfaces"),
      logoTile("dark", "dark", "Dark", "On dark surfaces"),
      logoTile("transparent", "trans", "Transparent", "Flame only, no tile"),
      logoTile("mono", "mono", "Mono", "currentColor, 1 colour"))),
    panel("Lockups", "type", h("div.dz-lockups", null, card(lockup("light", "#fcfcfc")), card(lockup("dark", "#111111")))),
    panel("Sizes & colours", "fit", card(h("div.dz-sizes", null, sizes)),
      card(h("table.table.dz-table", null,
        h("thead", null, h("tr", null, h("th", null, "Part"), h("th", null, "Light"), h("th", null, "Dark"))),
        h("tbody", null, [["Keycap face", "face"], ["Face stroke", "faceStroke"], ["Keycap edge", "edge"], ["Flame top", "f1"], ["Flame middle", "f2"], ["Flame bottom", "f3"], ["Core top", "c1"], ["Core bottom", "c2"], ["Wordmark", "word"]].map(([n, k]) =>
          h("tr", { onClick: () => copy(LC.light[k] + " / " + LC.dark[k], n) }, h("td", null, n),
            h("td.val", { html: `<span class="sw" style="background:${LC.light[k]}"></span>${LC.light[k]}` }),
            h("td.val", { html: `<span class="sw" style="background:${LC.dark[k]}"></span>${LC.dark[k]}` }))))))),
    h("p.dz-note", { html: "Geometry (viewBox 64): edge <code class=\"inline\">rect 7,10 50×47 r14</code>, face <code class=\"inline\">rect 7.5,6.5 49×45 r13.5</code> → a 4.5px visible edge, like the tactile button. Flame is centred at x 32, y 14.5–46.5. Wordmark: Inter 600, −0.03em." }),
  ));

  /* 03 Colour ---------------------------------------------------------- */
  const swatch = (name, theme) => {
    const v = T.get(name, theme);
    return h("button", { type: "button", class: "dz-sw", "data-tip": name, onClick: () => copy(v, name + " " + v) },
      h("span.dz-sw-chip", { style: { background: v } }), h("span.dz-sw-hex", { html: `<b>${esc(name.replace(/^--\w+-/, ""))}</b> ${esc(v)}` }));
  };
  const ramp = (prefix, label, theme, sub) => h("div.dz-ramp", null,
    h("div.dz-ramp-label", null, h("b", null, label), h("span", null, sub)),
    Array.from({ length: 12 }, (_, i) => swatch(`--${prefix}-${i + 1}`, theme)));
  const statusRow = (theme) => h("div.dz-ramp", { style: "grid-template-columns:120px repeat(12,1fr)" },
    h("div.dz-ramp-label", null, h("b", null, "Status"), h("span", null, theme)),
    ["--gn-3", "--gn-9", "--gn-11", "--am-3", "--am-9", "--am-11", "--rd-3", "--rd-9", "--rd-11", "--bl-3", "--bl-9", "--bl-11"].map((n) => swatch(n, theme)));
  inner.appendChild(section("color", "Colour", "Radix gray (neutral) + Radix bronze (accent). Never pure black or white for chrome.",
    panel("Grayscale (Kitchen grayscale-1…12)", "palette", card(h("div.card-body.col-flex", { style: "gap:10px" }, ramp("gs", "Gray", "light", "light"), ramp("gs", "Gray", "dark", "dark")))),
    panel("Accent: bronze", "palette", card(h("div.card-body.col-flex", { style: "gap:10px" }, ramp("ac", "Bronze", "light", "light"), ramp("ac", "Bronze", "dark", "dark")))),
    panel("Status (state only, never decoration)", "palette", card(h("div.card-body.col-flex", { style: "gap:10px" }, statusRow("light"), statusRow("dark")))),
    h("p.dz-note", { html: "Usage: page/chrome <b>gs-2</b>, wells <b>gs-2</b>, hover <b>gs-3</b>, borders <b>gs-3/4</b>, captions <b>gs-9/10</b>, labels <b>gs-11</b>, text <b>gs-12</b>. Bronze is used sparingly: active rail icon + indicator, switch on, progress, the accent tactile button." }),
  ));

  /* 04 Semantic tokens ------------------------------------------------- */
  const semNames = Object.keys(T.light).filter((n) => /^--(bg-|border|text-\d|text-on|accent|focus|success|warning|danger|info)/.test(n));
  const valCell = (n, theme) => {
    const raw = theme === "dark" && T.dark[n] != null ? T.dark[n] : T.light[n];
    const v = T.get(n, theme);
    const ref = /var\(/.test(raw) ? `<span class="ref">${esc(raw.replace(/var\((--[\w-]+)\)/, "$1"))} · </span>` : "";
    return h("td.val", { html: `<span class="sw" style="background:${esc(v)}"></span>${ref}${esc(v)}` });
  };
  inner.appendChild(section("semantic", "Semantic tokens", "Components only use these. Dark is a second palette, not an inversion.",
    panel(null, null, card(h("table.table.table-hover.dz-table", null,
      h("thead", null, h("tr", null, h("th", null, "Token"), h("th", null, "Role"), h("th", null, "Light"), h("th", null, "Dark"))),
      h("tbody", null, semNames.map((n) => h("tr", { onClick: () => copy(`var(${n})`, n) }, h("td.tok", null, n), h("td.role", null, ROLE[n] || ""), valCell(n, "light"), valCell(n, "dark")))))))));

  /* 05 Action categories ---------------------------------------------- */
  inner.appendChild(section("categories", "Action categories", "From action.ts, desaturated ~12 % to sit in the warm palette. The only saturated colour besides accent and status.",
    panel(`${KF.categories.length} categories · ${KF.actions.length} action types`, "layers", h("div.dz-cats", null, KF.categories.map((c) =>
      h("div.dz-cat", { "data-cat": c.id }, h("span", { html: KF.catIcon(c.id) }),
        h("div.meta", null, h("b", null, c.label), h("span", null, `--cat-${c.id} · ${c.count} actions`)),
        h("span.pair", { "data-tip": `light ${T.get("--cat-" + c.id, "light")} · dark ${T.get("--cat-" + c.id, "dark")}` }, h("i", { style: { background: T.get("--cat-" + c.id, "light") } }), h("i", { style: { background: T.get("--cat-" + c.id, "dark") } })))))),
    panel("How category colour is applied", "info", card(h("div.card-body.col-flex", { style: "gap:12px" },
      h("div.row-flex", { style: "flex-wrap:wrap;gap:8px" }, KF.categories.slice(0, 9).map((c) => KF.frag(KF.catChip(c.id)))),
      h("div.row-flex", { style: "flex-wrap:wrap;gap:8px" }, KF.categories.map((c) => KF.frag(KF.catIcon(c.id, { solid: c.id === "control_flow" || c.id === "telegram" })))),
      h("p.dz-note", { html: "Set <code class=\"inline\">data-cat=\"file\"</code> on any element to get <code class=\"inline\">--c</code>. Tints are <code class=\"inline\">color-mix(in oklab, var(--c) 11–13%, var(--bg-card))</code>, text 72 % toward --text-1, so one token works in both themes." })))),
  ));

  /* 06 Typography ------------------------------------------------------ */
  const typeRows = [
    ["t-display", "--text-3xl", "Run anything, instantly", "32 / 38 · 600 · −0.022em"],
    ["t-h1", "--text-2xl", "Morning workspace", "24 / 32 · 600 · −0.022em"],
    ["t-h2", "--text-xl", "Triggers & actions", "20 / 28 · 600 · −0.022em"],
    ["t-h3", "--text-lg", "Page title", "16 / 24 · 600"],
    ["t-title", "--text-md", "Card and dialog titles", "14 / 20 · 500"],
    ["t-body", "--text-base", "Body text: open mail, chat and the sprint board side by side.", "13 / 20 · 400 · −0.011em"],
    ["t-label", "--text-sm", "Field label · button text", "12 / 16 · 500"],
    ["t-xs", "--text-xs", "Meta, timestamps, badges · 4 min ago", "11 / 14 · 400"],
    ["t-caps", "--text-tiny", "Section caption", "10 / 12 · 500 · caps +0.04em"],
    ["t-mono", "--font-mono", "Get-Date -Format 'yyyy-MM-dd'", "Cascadia Code → Consolas"],
  ];
  inner.appendChild(section("type", "Typography", "Inter everywhere (variable, embedded). Tabular numbers for every figure.",
    h("div.panel", null, h("div.dz-fonts", null,
      card(h("div.dz-font", null, h("div.big", null, "Aa"), h("div.nm", null, "Inter Variable"), h("div.st", null, "--font-sans · 400 500 600"))),
      card(h("div.dz-font", null, h("div.big", { style: "font-family:var(--font-mono)" }, "{x}"), h("div.nm", null, "Cascadia Code / Consolas"), h("div.st", null, "--font-mono · code, paths, IDs"))),
      card(h("div.dz-font", null, h("div.big.t-num", null, "1,264.5"), h("div.nm", null, "Inter · tabular-nums"), h("div.st", null, "font-variant-numeric: tabular-nums"))))),
    panel("Type scale", "type", card(typeRows.map(([cls, tok, sample, spec]) => h("div.dz-type-row", null, h("span.tok", null, "." + cls + "  " + tok), h("span", { class: cls }, sample), h("span.spec", null, spec))))),
  ));

  /* 07 Spacing & radii ------------------------------------------------- */
  const spaceNames = Object.keys(T.light).filter((n) => n.startsWith("--sp-"));
  const radiusNames = Object.keys(T.light).filter((n) => n.startsWith("--r-"));
  const sizeNames = ["--h-sm", "--h-md", "--h-lg", "--h-xl", "--titlebar-h", "--rail-w", "--nav-w-expanded"];
  inner.appendChild(section("space", "Spacing & radii", "4px grid. Inner radius = outer radius − padding (16 − 4 = 12).",
    panel("Spacing", "fit", card(h("div", { style: "padding:8px 0" }, spaceNames.map((n) => h("div.dz-space", { onClick: () => copy(`var(${n})`, n), style: "cursor:copy" }, h("span.tok", null, n), h("span.v", null, T.light[n]), h("span", null, h("span.bar", { style: { display: "block", width: T.light[n] } }))))))),
    panel("Radii", "circle", card(h("div.dz-radii", null, radiusNames.map((n) => h("div.dz-radius", null, h("div.box", { style: { borderRadius: T.light[n] } }), h("b", null, n), h("span", null, T.light[n])))))),
    panel("Control & window sizes", "maximize", card(h("table.table.dz-table", null, h("tbody", null, sizeNames.map((n) => h("tr", { onClick: () => copy(`var(${n})`, n) }, h("td.tok", null, n), h("td.val", null, T.light[n]), h("td.role", null, { "--h-sm": "Small buttons, inputs, segmented", "--h-md": "Default control height", "--h-lg": "Large buttons, tactile face", "--h-xl": "Large tactile (hero CTA)", "--titlebar-h": "Custom Tauri title bar", "--rail-w": "Collapsed sidebar = icon rail (38px rows, 18px icons)", "--nav-w-expanded": "Expanded sidebar (32px rows, 16px icons, sections, counts, engine card)" }[n]))))))),
  ));

  /* 08 Elevation ------------------------------------------------------- */
  const shadowNames = ["--sh-small", "--sh-card", "--sh-raised", "--sh-dialog", "--sh-well", "--sh-btn-secondary", "--sh-btn-primary", "--sh-inset-hi"];
  inner.appendChild(section("elevation", "Elevation", "Subtle, layered shadows; inset 1px highlights instead of big blurs.",
    panel(null, null, card(h("div.dz-shadows", null, shadowNames.map((n) => h("div.dz-shadow", { "data-tip": T.get(n, KF.theme.resolved()), onClick: () => copy(`var(${n})`, n), style: "cursor:copy" }, h("div.box", { style: { boxShadow: `var(${n})` } }), h("b", null, n)))))),
    panel("Shadow values", "layers", card(h("table.table.dz-table", null,
      h("thead", null, h("tr", null, h("th", null, "Token"), h("th", null, "Light"), h("th", null, "Dark"))),
      h("tbody", null, shadowNames.map((n) => h("tr", { onClick: () => copy(`var(${n})`, n) }, h("td.tok", null, n), h("td.val", { style: "white-space:normal" }, T.light[n]), h("td.val", { style: "white-space:normal" }, T.dark[n] || T.light[n]))))))),
  ));

  /* 09 Motion ---------------------------------------------------------- */
  const curves = [
    ["--ease-out", "ease-out", "Enter, exit, press, popovers, toasts. The default."],
    ["--ease-in-out", "ease-in-out", "Things moving on screen (graph pan, reorder)."],
    ["--ease-drawer", "drawer", "Sheets and side panels (iOS-like)."],
    ["--ease", "ease", "Colour and background hovers only."],
  ];
  const plot = (val) => {
    const m = /cubic-bezier\(([^)]+)\)/.exec(val);
    const p = m ? m[1].split(",").map(Number) : [0.25, 0.1, 0.25, 1];
    const X = (x) => 4 + x * 152, Y = (y) => 92 - y * 84;
    return `<svg class="plot" viewBox="0 0 160 96" preserveAspectRatio="none" aria-hidden="true"><path class="axis" d="M4 8V92H156"/><path class="handle" d="M${X(0)} ${Y(0)}L${X(p[0])} ${Y(p[1])}M${X(1)} ${Y(1)}L${X(p[2])} ${Y(p[3])}"/><path class="curve" d="M${X(0)} ${Y(0)}C${X(p[0])} ${Y(p[1])} ${X(p[2])} ${Y(p[3])} ${X(1)} ${Y(1)}"/><circle cx="${X(p[0])}" cy="${Y(p[1])}" r="2.5"/><circle cx="${X(p[2])}" cy="${Y(p[3])}" r="2.5"/></svg>`;
  };
  const curveCards = curves.map(([tok, name, use]) => {
    const val = T.light[tok];
    const ball = h("span.ball");
    const track = h("div.dz-track", null, ball);
    const play = () => {
      if (KF.reducedMotion()) { ball.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 200 }); return; }
      const w = track.clientWidth - 22;
      ball.animate([{ transform: "translateX(0)" }, { transform: `translateX(${w}px)` }], { duration: 700, easing: val, fill: "forwards" });
    };
    return card(h("div.dz-curve", null, h("div", { html: plot(val) }), h("div.row-flex", null, h("b.grow", null, name), KF.btn("", { icon: "play", size: "sm", variant: "ghost", tip: "Play (700 ms, slowed down to see the curve)", onClick: play })), h("code", null, `${tok}: ${val}`), track, h("span.use", null, use)));
  });
  const durRows = [
    ["--d-instant", "Keyboard-opened UI, command palette (no animation)"], ["--d-press", "Button press scale 0.97, tactile dip"], ["--d-fast", "Hover colours, tooltip, small state changes"],
    ["--d-pop", "Popover, menu, select, segmented thumb, switch knob"], ["--d-exit", "Exits are faster than entries"], ["--d-dialog", "Dialog enter (centred, scale 0.96 → 1)"],
    ["--d-move", "Tabs indicator, progress, on-screen movement"], ["--d-sidebar", "Sidebar width expand / collapse (pointer only; Ctrl+B is instant)"], ["--d-toast", "Toast slide-in (transition, interruptible)"], ["--stagger", "Between list items entering (decorative, never blocks)"],
  ];
  const rules = [
    [true, "Press feedback", "scale(0.97) on :active for every pressable; tactile face moves its full depth."],
    [true, "Origin-aware popovers", "Scale from the trigger corner (--origin); modals stay centred."],
    [true, "Transitions, not keyframes", "Toasts, thumbs and indicators retarget smoothly when interrupted."],
    [true, "Tooltips warm up once", "450 ms first delay, then neighbours open instantly for 400 ms."],
    [false, "No animation from the keyboard", "Ctrl+K palette, keyboard-opened menus and selection moves are instant."],
    [false, "Never ease-in, never scale(0)", "Start at scale(0.95–0.97) + opacity 0; ease-out always."],
    [false, "Nothing over 300 ms in UI", "Only the start animation may take longer; it's seen once per launch."],
    [false, "No hover motion on touch", "Hover transforms only under (hover: hover) and (pointer: fine)."],
  ];
  inner.appendChild(section("motion", "Motion", "Tasteful and restrained. prefers-reduced-motion keeps opacity, drops movement.",
    panel("Easing", "activity", h("div.dz-curves", null, curveCards)),
    panel("Durations", "timer", card(h("table.table.dz-table", null,
      h("thead", null, h("tr", null, h("th", null, "Token"), h("th", null, "Value"), h("th", null, "Use"))),
      h("tbody", null, durRows.map(([n, use]) => h("tr", { onClick: () => copy(`var(${n})`, n) }, h("td.tok", null, n), h("td.val", null, T.light[n]), h("td.role", null, use))))))),
    panel("Rules", "check-circle", card(h("div.dz-rules", null, rules.map(([ok, t, d]) => h("div", { class: "dz-rule " + (ok ? "yes" : "no") }, KF.iconEl(ok ? "check-circle" : "x-circle"), h("div", null, h("b", null, t), h("br"), d)))))),
  ));

  /* 10 Icons ----------------------------------------------------------- */
  const iconFilter = h("input.input.input-sm", { placeholder: "Filter icons", "aria-label": "Filter icons", style: "width:180px" });
  const iconGrid = h("div.dz-icons");
  const renderIcons = () => {
    const q = iconFilter.value.trim().toLowerCase();
    iconGrid.innerHTML = "";
    KF.iconNames.filter((n) => !q || n.includes(q)).forEach((n) => iconGrid.appendChild(h("button", { type: "button", class: "dz-icon", "aria-label": "Copy icon name " + n, onClick: () => copy(`KF.icon('${n}')`, n) }, KF.iconEl(n), h("span", null, n))));
  };
  iconFilter.addEventListener("input", renderIcons);
  renderIcons();
  inner.appendChild(section("icons", "Icons", `${KF.iconNames.length} hand-drawn icons · 24 grid · 1.5px stroke · round caps and joins.`,
    h("div.panel", null, h("div.panel-head", null, h("span.panel-title", { html: icon("star") + "Icon set" }), h("div.panel-actions", null, iconFilter)), h("div.card", null, iconGrid)),
    h("p.dz-note", { html: "Render with <code class=\"inline\">KF.icon(name, {size})</code>. Sizes: 12 in badges, 14 in buttons and rows, 18 in the icon rail, 16 default, 20–24 in empty states. Colour is always <code class=\"inline\">currentColor</code>." }),
  ));

  /* 11 Components ------------------------------------------------------ */
  const comp = (name, cls, ...demo) => h("div.dz-comp", null, h("div.lbl", null, h("b", null, name), h("code", null, cls)), h("div.dz-demo", null, ...demo));
  const st = (label, el) => h("div.dz-state", null, h("small", null, label), el);
  const withCls = (el, c) => { c.split(" ").forEach((x) => el.classList.add(x)); return el; };
  const loadingBtn = KF.btn("Saving", { icon: "save" }); loadingBtn.setLoading(true);
  const menuStatic = h("div.popover.static-pop", null, (() => {
    const m = h("div.menu");
    [["Run macro", "play", "Ctrl+R"], ["Duplicate", "copy", "Ctrl+D"], ["Rename", "pencil", "F2"]].forEach(([l, i, k], idx) => m.appendChild(h("div", { class: "menu-item", "data-highlighted": idx === 0 ? "" : null, html: icon(i) + `<span class="grow">${l}</span><span class="menu-kbd">${KF.kbd(k)}</span>` })));
    m.appendChild(h("div.menu-sep"));
    m.appendChild(h("div", { class: "menu-item is-danger", html: icon("trash") + '<span class="grow">Delete</span>' }));
    return m;
  })());
  const tipStatic = h("div.tooltip.static-tip", { html: "Run macro" + KF.kbd("Ctrl+R") });
  const toastStatic = (type, title, desc, ic) => h("div", { class: "toast static-toast toast-" + type, html: `<span class="toast-icon">${icon(ic)}</span><div class="toast-body"><div class="toast-title">${title}</div><div class="toast-desc">${desc}</div></div>` });
  const seg = KF.segmented({ ariaLabel: "View", value: "list", options: [{ value: "list", label: "List", icon: "list" }, { value: "graph", label: "Graph", icon: "workflow" }, { value: "code", label: "Code", icon: "code" }] });
  const tabs = KF.tabs({ ariaLabel: "Demo tabs", value: "actions", tabs: [{ value: "actions", label: "Actions", count: 9 }, { value: "triggers", label: "Triggers", count: 2 }, { value: "vars", label: "Variables" }] });
  const selectDemo = KF.select({ ariaLabel: "Shell", value: "powershell", width: 160, options: [{ value: "powershell", label: "PowerShell" }, { value: "cmd", label: "Command Prompt" }, { value: "pwsh", label: "PowerShell 7" }] });
  const rowDemo = h("div.list", { style: "width:320px", role: "listbox", "aria-label": "Row states" },
    h("div.row", { role: "option", tabindex: "0", html: KF.catIcon("clipboard", { size: "sm" }) + '<span class="row-title">Copy</span><span class="row-meta">default</span>' }),
    h("div.row.is-selected", { role: "option", "aria-selected": "true", tabindex: "-1", html: KF.catIcon("interface", { size: "sm" }) + '<span class="row-title">Type Text “%dateStr%”</span><span class="row-meta">selected</span>' }),
    h("div.row.is-running", { role: "option", tabindex: "-1", html: KF.catIcon("execute", { size: "sm" }) + '<span class="row-title">Execute Shell Script</span><span class="row-meta"><span class="spinner"></span>running</span>' }),
    h("div.row.is-disabled", { role: "option", "aria-disabled": "true", tabindex: "-1", html: KF.catIcon("file", { size: "sm" }) + '<span class="row-title">Move to Trash</span><span class="row-meta">disabled</span>' }));
  const metric = (label, val, color) => h("div.metric", { style: "width:160px" }, h("span.metric-label", null, label), h("div.metric-bar", { style: { "--mc": color } }, Array.from({ length: 10 }, (_, i) => h("i", { class: i < val ? "on" : "", style: { "--i": i } }))));

  inner.appendChild(section("components", "Components", "Every shared component in its states. All of it is live: hover, press and tab through.",
    panel("Buttons", "pointer", card(
      comp("Secondary (default)", ".btn", st("Default", KF.btn("Duplicate", { icon: "copy" })), st("Focus", withCls(KF.btn("Duplicate", { icon: "copy" }), "force-focus")), st("Pressed", KF.btn("Pinned", { icon: "pin", pressed: true })), st("Disabled", KF.btn("Duplicate", { icon: "copy", disabled: true })), st("Loading", loadingBtn)),
      comp("Primary · accent", ".btn-primary .btn-accent", st("Primary", KF.btn("Save macro", { variant: "primary", icon: "save" })), st("Accent", KF.btn("Import 9 macros", { variant: "accent", icon: "import" })), st("Disabled", KF.btn("Save macro", { variant: "primary", disabled: true }))),
      comp("Ghost · icon", ".btn-ghost .btn-icon", st("Ghost", KF.btn("Cancel", { variant: "ghost" })), st("Icon", KF.btn("", { icon: "more", tip: "More" })), st("Ghost icon", KF.btn("", { icon: "gear", variant: "ghost", tip: "Settings" })), st("Active", KF.btn("", { icon: "eye", variant: "ghost", tip: "Visible", pressed: true }))),
      comp("Danger", ".btn-danger .btn-danger-solid .btn-hold", st("Soft", KF.btn("Delete", { variant: "danger", icon: "trash" })), st("Solid", KF.btn("Delete macro", { variant: "danger-solid" })), st("Hold to confirm", KF.holdButton("Hold to delete", { onConfirm: () => KF.toast({ type: "success", title: "Deleted (demo)" }) }))),
      comp("Sizes", ".btn-sm · md · .btn-lg", KF.btn("Small", { size: "sm" }), KF.btn("Medium"), KF.btn("Large", { size: "lg" }), KF.btn("With shortcut", { kbd: "Ctrl+S" })),
      comp("Tactile (primary action)", ".tactile .tactile-face", st("Graphite", KF.tactile("Run macro", { icon: "play-solid", onClick: () => KF.toast({ title: "Tactile press" }) })), st("Accent", KF.tactile("Record", { icon: "record", variant: "accent" })), st("Danger", KF.tactile("Stop", { icon: "stop", variant: "danger" })), st("Light", KF.tactile("Step", { icon: "step-over", variant: "light" })), st("Disabled", KF.tactile("Run", { disabled: true }))),
      comp("Tactile sizes", ".tactile-sm · md · lg", KF.tactile("Small", { size: "sm" }), KF.tactile("Medium"), KF.tactile("Large", { size: "lg", icon: "play-solid" }), KF.tactile("", { icon: "play-solid", tip: "Run", size: "sm" })),
    )),
    panel("Inputs", "pencil", card(
      comp("Text input", ".input", st("Default", h("input.input", { placeholder: "Macro name", style: "width:180px", "aria-label": "Demo" })), st("Filled", h("input.input", { value: "Morning workspace", style: "width:180px", "aria-label": "Demo" })), st("Focus", h("input.input.force-focus-input", { value: "Ctrl+Alt+M", style: "width:140px", "aria-label": "Demo" })), st("Invalid", h("input.input", { value: "Ctrl+Alt+M", "aria-invalid": "true", style: "width:140px", "aria-label": "Demo" })), st("Disabled", h("input.input", { value: "Locked", disabled: true, style: "width:110px", "aria-label": "Demo" }))),
      comp("Field + icon", ".field .input-wrap", h("label.field", { style: "width:240px" }, h("span.field-label", null, "Search actions"), h("span.input-wrap", null, KF.iconEl("search"), h("input.input", { placeholder: "Type to filter 169 actions" }), h("span.input-trail", { html: KF.kbd("/") })), h("span.field-hint", null, "Matches name and description")),
        h("label.field", { style: "width:200px" }, h("span.field-label", null, "Hotkey"), h("input.input.input-mono", { value: "Ctrl+Alt+M", "aria-invalid": "true" }), h("span.field-error", null, "Already used by “Morning workspace”"))),
      comp("Select", ".select · KF.select", st("Native", h("select.select", { style: "width:160px", "aria-label": "Demo" }, h("option", null, "Left button"), h("option", null, "Right button"))), st("Custom", selectDemo), st("Small input", h("input.input.input-sm", { value: "1000", style: "width:90px", "aria-label": "Demo" }))),
      comp("Textarea", ".textarea", h("textarea.textarea.input-mono", { style: "width:420px", rows: 3, "aria-label": "Demo" }, "Get-Process node, vite -ErrorAction SilentlyContinue |\n  Stop-Process")),
      comp("Switch", ".switch[role=switch]", st("Off", KF.switch({ ariaLabel: "Off" })), st("On", KF.switch({ checked: true, ariaLabel: "On" })), st("Small", KF.switch({ checked: true, size: "sm", ariaLabel: "Small" })), st("Disabled", KF.switch({ checked: true, disabled: true, ariaLabel: "Disabled" })), st("Labelled", KF.switch({ label: "Launch at login", checked: true }))),
      comp("Checkbox · radio", ".checkbox .radio", KF.checkbox({ label: "Regex", checked: true }), KF.checkbox({ label: "Case sensitive" }), KF.checkbox({ label: "Some selected", indeterminate: true }), h("label.check-label", null, h("input.radio", { type: "radio", name: "dzr", checked: true }), "Single click"), h("label.check-label", null, h("input.radio", { type: "radio", name: "dzr" }), "Double click")),
      comp("Range", ".range", (() => { const r = h("input.range", { type: "range", min: 0, max: 100, value: 60, style: "width:220px;--fill:60%", "aria-label": "Volume" }); r.addEventListener("input", () => r.style.setProperty("--fill", r.value + "%")); return r; })()),
    )),
    panel("Selection", "list", card(
      comp("Segmented", ".seg · KF.segmented", seg, KF.segmented({ size: "sm", ariaLabel: "Range", value: "7d", options: [{ value: "24h", label: "24h" }, { value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }] })),
      comp("Tabs", ".tabs · KF.tabs", h("div", { style: "width:360px" }, tabs)),
      comp("List rows", ".row", rowDemo),
      comp("Menu", ".popover .menu", menuStatic, KF.btn("Open menu", { iconRight: "chevron-down", onClick: (e) => KF.menu(e.currentTarget, [{ label: "Run macro", icon: "play", kbd: "Ctrl+R" }, { label: "Duplicate", icon: "copy", kbd: "Ctrl+D" }, { label: "Rename", icon: "pencil", kbd: "F2" }, { sep: true }, { label: "Delete", icon: "trash", danger: true }]) })),
    )),
    panel("Status & labels", "tag", card(
      comp("Badges", ".badge", h("span.badge", null, "Neutral"), h("span.badge.badge-accent", null, "Favorite"), h("span.badge.badge-success", { html: icon("check") + "Success" }), h("span.badge.badge-warning", null, "Stub"), h("span.badge.badge-danger", null, "3 errors"), h("span.badge.badge-info", null, "New"), h("span.badge.badge-outline", null, "v0.9.0"), h("span.badge.badge-solid", null, "Beta")),
      comp("Dots", ".dot", h("span.row-flex", { html: '<span class="dot dot-success dot-pulse"></span><span class="t-sm">Engine connected</span>' }), h("span.row-flex", { html: '<span class="dot dot-warning"></span><span class="t-sm">Paused</span>' }), h("span.row-flex", { html: '<span class="dot dot-danger"></span><span class="t-sm">Failed</span>' }), h("span.row-flex", { html: '<span class="dot"></span><span class="t-sm">Disabled</span>' })),
      comp("Chips", ".chip", h("button.chip", { type: "button", "aria-pressed": "true" }, "All"), h("button.chip", { type: "button", "aria-pressed": "false" }, "Enabled"), h("button.chip", { type: "button", "aria-pressed": "false" }, "Has errors"), h("span.chip", { html: icon("command") + "Ctrl+Alt+M" + '<button class="chip-x" type="button" aria-label="Remove">' + icon("x", { size: 10 }) + "</button>" })),
      comp("Category", ".cat-chip .cat-icon .cat-dot .cat-bar", KF.frag(KF.catChip("file")), KF.frag(KF.catChip("telegram", { icon: true })), KF.frag(KF.catIcon("browser", { size: "sm" })), KF.frag(KF.catIcon("browser")), KF.frag(KF.catIcon("browser", { size: "lg" })), KF.frag(KF.catIcon("media", { solid: true })), h("span.cat-dot", { "data-cat": "web" }), h("span", { style: "display:flex;height:24px" }, h("span.cat-bar", { "data-cat": "variable" }))),
      comp("Keyboard", ".kbd", KF.frag(KF.kbd("Ctrl+Shift+U")), KF.frag(KF.kbd("Win+Alt+Left")), KF.frag(KF.kbd("F9")), KF.frag(KF.kbd("Esc"))),
      comp("Progress", ".progress .spinner .skeleton", h("div.progress", { style: "width:160px" }, h("span", { style: "--p:.62" })), h("div.progress.progress-success", { style: "width:120px" }, h("span", { style: "--p:1" })), h("div.progress.progress-indeterminate", { style: "width:120px" }, h("span")), h("span.spinner"), h("span.skeleton", { style: "width:120px;height:12px;display:block" })),
      comp("Metric bar", ".metric-bar (Kitchen MetricBar)", metric("Success", 9, "var(--success)"), metric("Speed", 5, "var(--warning)"), metric("Errors", 2, "var(--danger)")),
      comp("Sparkline", "KF.sparkline()", h("span", { html: KF.sparkline(KF.data.usage.map((d) => d.runs), { w: 180, h: 36 }) }), h("span", { html: KF.sparkline(KF.data.agentGraph.lossHistory, { w: 180, h: 36, stroke: "var(--cat-web)" }) })),
    )),
    panel("Surfaces & overlays", "layers", card(
      comp("Panel › card", ".panel .card", h("div.panel", { style: "width:300px" }, h("div.panel-head", null, h("span.panel-title", { html: icon("zap") + "Triggers" }), h("div.panel-actions", null, KF.btn("", { icon: "plus", size: "sm", variant: "ghost", tip: "Add trigger" }))), h("div.card", null, h("div.card-body", { html: `<div class="row-flex">${icon("command")}<span class="grow t-sm">Hotkey</span>${KF.kbd("Ctrl+Alt+M")}</div>` })), h("div.panel-foot", null, "Edge: 1px gs-4, bottom 2px")),
        h("div.well.well-pad", { style: "width:220px", html: '<span class="t-caps">Well</span><p class="t-sm t-muted" style="margin-top:4px">Inset area for previews, code and empty zones.</p>' })),
      comp("Tooltip", ".tooltip", tipStatic, KF.btn("Hover me", { tip: "Tooltips wait 450 ms, then neighbours open instantly", kbd: "Ctrl+R" }), KF.btn("And me", { tip: "Instant: the tooltip is already warm" })),
      comp("Toast", ".toast · KF.toast", toastStatic("success", "Build &amp; run tests finished", "6 actions in 8.42 s", "check-circle"),
        h("div.col-flex", null, KF.btn("Success toast", { size: "sm", onClick: () => KF.toast({ type: "success", title: "Morning workspace finished", description: "9 actions in 3.1 s" }) }), KF.btn("Error toast", { size: "sm", onClick: () => KF.toast({ type: "error", title: "Status page watchdog failed", description: "HTTP Request failed: 503 Service Unavailable", action: { label: "Debug", onClick: () => {} } }) }), KF.btn("Info toast", { size: "sm", onClick: () => KF.toast("Copied 3 actions") }))),
      comp("Dialog", ".dialog · KF.dialog / confirm", KF.btn("Open dialog", { icon: "external-link", onClick: () => KF.dialog({ title: "Rename macro", description: "Names show in the tray menu and the command palette.", content: h("label.field", null, h("span.field-label", null, "Name"), h("input.input", { value: "Morning workspace", autofocus: "" })), hint: KF.kbd("enter") + " to save", actions: [{ label: "Cancel" }, { label: "Save", variant: "primary", onClick: (c) => { c(); KF.toast({ type: "success", title: "Renamed" }); } }] }) }),
        KF.btn("Confirm (danger)", { variant: "danger", icon: "trash", onClick: async () => { const ok = await KF.confirm({ title: "Delete “Morning workspace”?", description: "The macro and its 9 actions go to History, where you can restore it for 30 days.", confirmLabel: "Delete", danger: true }); if (ok) KF.toast({ title: "Deleted (demo)", action: { label: "Undo" } }); } })),
      comp("Empty state", ".empty · KF.empty", h("div.well", { style: "width:100%" }, KF.empty({ icon: "zap", title: "No macros in this group", description: "Create one from scratch, start from a template or record your actions.", actions: [KF.btn("New macro", { icon: "plus", variant: "primary" }), KF.btn("Templates", { icon: "template" })] }))),
      comp("Table", ".table", h("div.card.card-flat", { style: "width:100%;overflow:hidden" }, h("table.table.table-hover", null,
        h("thead", null, h("tr", null, h("th", null, "Macro"), h("th", null, "Trigger"), h("th.num", null, "Runs"), h("th.num", null, "Avg"))),
        h("tbody", null, KF.data.macros.slice(1, 4).map((m) => h("tr", null, h("td.t-strong", null, m.name), h("td", { html: KF.kbd(m.triggers[0].config.keys || "") }), h("td.num", null, KF.fmt.num(m.runCount)), h("td.num", null, KF.fmt.ms(m.avgMs)))))))),
    )),
  ));

  /* 12 Dashboard & insights patterns ------------------------------------
     Rendered inside .scr-dashboard / .scr-insights wrappers, so the demos use the
     screens' real CSS and can't drift from it. */
  const pin = (name, ic, color, trig, meta, running) => h("article", { class: "card db-pin" + (running ? " is-running" : "") },
    h("div.db-pin-top", null, h("span.cat-icon.cat-icon-sm", { style: { "--c": color }, html: icon(ic) }), h("span.db-pin-name", null, name),
      h("button.db-play", { type: "button", "aria-label": running ? "Stop" : "Run", "data-tip": running ? "Stop" : "Run now", html: icon(running ? "stop" : "play-solid", { size: 14 }) })),
    h("div.db-pin-mid", null, h("span.db-pin-trig", { html: KF.kbd(trig) }), h("span.db-pin-group.t-trunc", null, "Productivity")),
    running
      ? h("div.db-pin-progress", null, h("div.db-pin-step", null, h("span.t-trunc", null, "Type Text"), h("span.db-pin-count", null, "3/9")), h("div.progress", null, h("span", { style: "--p:.33" })))
      : h("div.db-pin-meta", null, h("span.dot.dot-success"), h("span", null, meta)));
  const srow = (ic, tone, title, sub, trail) => h("div.db-srow", null, h("span", { class: "db-sicon is-" + tone, html: icon(ic, { size: 14 }) }),
    h("div.db-srow-text", null, h("div.db-srow-title", { html: title }), h("div.db-srow-sub", null, sub)), trail || null);
  inner.appendChild(section("patterns", "Dashboard & insights", "The dashboard shows four things only; everything analytical lives one click away on Insights.",
    panel("Dashboard order", "dashboard", card(h("div.card-body", null, h("table.table.dz-table", null, h("tbody", null, [
      ["1 · Key figures", "3 compact tiles: runs today, success rate (7 days), time saved (this week). 24px tabular numbers, delta with arrow. No charts."],
      ["2 · Pinned macros", "4 favourites as quick-run cards: name, trigger, last run, round play key. Run shows progress on the card (step n/total + bar), then the result for 2.6 s."],
      ["3 · Status", "Engine, armed triggers (switch pauses all, toast with Undo), Telegram. One 52px row each. Half width: sits beside Health (5 : 7) when they are neighbours, full width when alone."],
      ["4 · Health", "Macros with problems: last run failed (danger), missing path, no trigger (warning). Each has “Fix”, which opens #/macros/<id>. 4 shown, the rest behind “Show n more”."],
      ["Not here", "No activity feed, no 30-day chart, no log: those are on #/insights (tabs Usage · Log · Profiler). Fits 1280 × 800 without scrolling."],
      ["Editable", "Order, visibility, the 3 key figures and the pins are the user's: “Edit dashboard” in the header (see Edit mode below). Saved in localStorage['kf-dashboard']."],
    ].map(([a, b]) => h("tr", null, h("td.t-strong", null, a), h("td.role", null, b)))))))),
    panel("Key figure tile", "hash", h("div.scr-dashboard.dz-embed", null, h("div.db-kpis", null,
      h("div.card.card-solo.db-kpi", null, h("div.db-kpi-label", { html: icon("play", { size: 13 }) + "<span>Runs today</span>" }), h("div.db-kpi-row", null, h("span.db-kpi-value", null, "86"), h("span.db-kpi-delta.up", { html: icon("arrow-up", { size: 11 }) + "+12% vs yesterday" }))),
      h("div.card.card-solo.db-kpi", null, h("div.db-kpi-label", { html: icon("check-circle", { size: 13 }) + "<span>Success rate · 7 days</span>" }), h("div.db-kpi-row", null, h("span.db-kpi-value", { html: '97.4<span class="db-kpi-unit">%</span>' }), h("span.db-kpi-delta.down", { html: icon("arrow-down", { size: 11 }) + "−0.6 pts" }))),
      h("div.card.card-solo.db-kpi", null, h("div.db-kpi-label", { html: icon("timer", { size: 13 }) + "<span>Time saved · this week</span>" }), h("div.db-kpi-row", null, h("span.db-kpi-value", { html: '6.2<span class="db-kpi-unit">h</span>' }), h("span.db-kpi-delta.up", { html: icon("arrow-up", { size: 11 }) + "+8% vs last week" })))))),
    panel("Pinned macro card · idle and running", "pin", h("div.scr-dashboard.dz-embed", null, h("div.db-pins.dz-pins-2", null,
      pin("Uppercase selection", "type", "var(--cat-text)", "Ctrl+Shift+U", "Last run 4 min ago"),
      pin("Morning workspace", "window", "var(--cat-window)", "Ctrl+Alt+M", "", true)))),
    panel("Status and health rows", "activity", h("div.scr-dashboard.dz-embed.dz-rows", null,
      h("div.card", null, h("div.db-status-list", null,
        srow("cpu", "ok", 'Engine <span class="badge badge-success">Connected</span>', "keyflow-engine 0.9.0 (Rust) · Tauri 2"),
        srow("send", "warn", 'Telegram <span class="badge badge-warning">Not set up</span>', "No bot token · 2 macros need it", KF.btn("Set up", { size: "sm" })))),
      h("div.card", null, h("div.db-health-list", null,
        h("div.db-hrow", null, h("span.db-sicon.is-danger", { html: icon("alert-circle", { size: 14 }) }), h("div.db-srow-text", null, h("div.db-srow-title", { html: '<span class="t-trunc">Status page watchdog</span><span class="db-kind is-danger">Last run failed</span>' }), h("div.db-srow-sub", null, "2 h ago · HTTP Request failed: 503 Service Unavailable")), KF.btn("Fix", { size: "sm", iconRight: "arrow-right" })),
        h("div.db-hrow", null, h("span.db-sicon.is-warn", { html: icon("folder", { size: 14 }) }), h("div.db-srow-text", null, h("div.db-srow-title", { html: '<span class="t-trunc">Sort downloads</span><span class="db-kind is-warn">Missing path</span>' }), h("div.db-srow-sub", null, "Path not found: D:\\Archive")), KF.btn("Fix", { size: "sm", iconRight: "arrow-right" })))))),
    panel("Edit mode", "layout", card(h("div.card-body.col-flex", { style: "gap:14px" },
      h("div.scr-dashboard.dz-embed", null, h("div.db-wrap.is-editing.dz-edit-demo", null,
        h("div.db-w", null,
          h("div.db-ebar", null, h("span.db-grip", { html: icon("grip", { size: 14 }) }), h("span.db-ebar-title", null, h("span", { html: icon("hash", { size: 13 }) }), h("span", null, "Key figures"), h("span.db-ebar-meta", null, "3 of 3")), h("span.spacer"),
            KF.btn("Choose figures", { size: "sm", variant: "ghost", icon: "sliders" }), h("span.db-eye", { html: icon("eye", { size: 14 }) })),
          h("div.db-w-body", null, h("div.db-kpis", { style: "--n:3" }, ...[["play", "Runs today", "55", "−40% vs yesterday", "down"], ["alert-circle", "Errors today", "2", "−1 vs yesterday", "up"], ["zap", "Armed triggers", "24", "16 hotkeys · 4 timers", "flat"]].map(([ic, l, v, d, t]) =>
            h("div.card.card-solo.db-kpi", null, h("div.db-kpi-label", { html: icon(ic, { size: 13 }) + "<span>" + esc(l) + "</span>" }), h("div.db-kpi-row", null, h("span.db-kpi-value", null, v), h("span", { class: "db-kpi-delta " + t }, d))))))),
        h("div.db-w.is-hidden.is-lifted.dz-lift", null,
          h("div.db-ebar", null, h("span.db-grip", { html: icon("grip", { size: 14 }) }), h("span.db-ebar-title", null, h("span", { html: icon("activity", { size: 13 }) }), h("span", null, "Status"), h("span.badge.badge-outline", null, "Hidden")), h("span.spacer"), h("span.db-eye", { "aria-pressed": "false", html: icon("eye-off", { size: 14 }) })),
          h("div.db-w-body", null, h("div.card.dz-edit-ph", null, "Engine · Triggers · Telegram"))),
        h("div.dz-drop-demo"))),
      h("table.table.dz-table", null, h("tbody", null, [
        ["Enter", "“Edit dashboard” (ghost button in the header). Header becomes Reset · Cancel · Done; a quiet hint strip explains drag and Alt + arrows. Bars fade in 150 ms, opacity only."],
        ["Widget frame", "1px dashed border-strong, radius 16, padding 4 · bar 30px: handle (26px, grip) · icon + title + meta · tools · eye. The panel's own header steps aside (no double titles). Content is inert while editing, except the pins."],
        ["Reorder · pointer", "press the handle (pointer captured, 4px slop) → the widget lifts: solid accent border, sh-raised, scale(1.01), follows the pointer · a 2px bronze line shows where it lands (beside a half-width widget it turns vertical) · drop: everything glides to its place (FLIP, 220 ms --ease-out) · Esc or dropping outside glides it back (200 ms). No tilt, no bounce."],
        ["Reorder · keyboard", "focus a handle (Tab) · Alt+↑/← moves up, Alt+↓/→ moves down · instant (no animation from the keyboard) · announced: “Health moved to position 1 of 4”."],
        ["Hide", "eye toggle (aria-pressed) · hidden widgets stay in edit mode, dimmed to 42 % with a dotted frame and a “Hidden” badge; they are not rendered outside edit mode. All hidden → empty state with “Edit dashboard”."],
        ["Key figures", "“Choose figures” popover: up to 3 of 5 (Runs today · Success rate 7 days · Time saved this week · Errors today · Armed triggers), at least 1. Tiles share the row equally. Errors: fewer is green."],
        ["Pins", "× on a card unpins · “Edit pins” popover: search + checkbox list, up to 8 (rows of 4) · a dashed “Pin a macro” tile fills a gap in the last row."],
        ["Leave", "Done saves (toast) · Cancel or Esc discards · Reset restores the defaults in the draft (toast with Undo; Done keeps it). Persisted as {order, hidden, kpis, pins} in localStorage['kf-dashboard']."],
        ["Reduced motion", "no lift scale, no glide: widgets swap in place; opacity fades stay."],
      ].map(([a, b]) => h("tr", null, h("td.t-strong", null, a), h("td.role", null, b)))))))),
    panel("Insights: tabs instead of one long page", "chart", card(h("div.card-body.col-flex", { style: "gap:12px" },
      h("div", { style: "width:360px" }, KF.tabs({ ariaLabel: "Insights demo", value: "usage", tabs: [{ value: "usage", label: "Usage", icon: "chart" }, { value: "log", label: "Log", icon: "list", count: 64 }, { value: "profiler", label: "Profiler", icon: "gauge" }] })),
      h("p.dz-note", { html: "<b>Usage</b>: 4 small figures with sparklines + the 30-day bar chart (Runs / Errors / Time saved, hover or arrow keys). <b>Log</b>: filterable execution log, rows expand to a per-action waterfall. <b>Profiler</b>: slowest actions by average or worst case; a row opens the macros that use it. The tab is kept in the hash (<code class=\"inline\">#/insights?tab=log</code>); switching does not animate (frequent action)." })))),
  ));

  /* 13 Window, sidebar & focus ----------------------------------------- */
  // A live copy of the sidebar, built with the shell's own classes; data-sidebar on the .rail forces its state.
  const sbDemo = (state, interactive) => {
    let first = true;
    const nav = h("div.rail-nav", null, h("span.rail-indicator", { style: "opacity:1;transform:translateY(" + (state === "collapsed" ? 15 : 30) + "px)" }),
      ...[["s", "Workspace"], ["dashboard", "Dashboard", 1], ["zap", "Macros", 0, "26"], ["network", "Agent"], ["s", "Tools"], ["chart", "Insights"], ["flask", "Test window"], ["record", "Recorder"], ["template", "Templates"], ["import", "Import"], ["sp"], ["s", "App"], ["gear", "Settings", 0, null, true]].map(([ic, label, cur, count, dot]) => {
        if (ic === "s") { const el = h("div", { class: "rail-section" + (first ? " is-first" : "") }, h("span.rail-section-label", null, label)); first = false; return el; }
        if (ic === "sp") return h("div.rail-spacer");
        return h("span.rail-item", { "aria-current": cur ? "page" : null }, h("span", { style: "display:contents", html: icon(ic) }), h("span.rail-label", null, label), count ? h("span.rail-meta", null, count) : null, dot ? h("span.rail-dot", { "data-status": "ok" }) : null);
      }));
    const rail = h("div.rail.dz-sb", { "data-sidebar": state, role: "img", "aria-label": `Sidebar, ${state}` });
    const tog = h("button.rail-toggle", { type: "button", tabindex: interactive ? "0" : "-1", "aria-label": interactive ? "Toggle this demo sidebar" : null, html: icon(state === "collapsed" ? "sidebar-open" : "sidebar-close") });
    if (interactive) {
      rail.removeAttribute("role"); rail.removeAttribute("aria-label");
      tog.addEventListener("click", () => {
        const next = rail.getAttribute("data-sidebar") === "collapsed" ? "expanded" : "collapsed";
        rail.classList.toggle("dz-sb-anim", KF.lastInput() !== "keyboard" && !KF.reducedMotion());
        rail.setAttribute("data-sidebar", next);
        tog.innerHTML = icon(next === "collapsed" ? "sidebar-open" : "sidebar-close");
        KF.$(".rail-indicator", rail).style.transform = "translateY(" + (next === "collapsed" ? 15 : 30) + "px)";
      });
    }
    rail.append(h("div.rail-top", null, tog), nav,
      h("div.rail-engine", null, h("div", null, h("span.engine-card", null, h("span.dot.dot-success"), h("span.engine-card-text", null, h("span.engine-card-title", null, "Engine connected"), h("span.engine-card-sub", null, "v0.9.0 · 24 triggers armed"))))));
    return rail;
  };
  inner.appendChild(section("layout", "Window, sidebar & focus", "Desktop only. Designed at 1280 × 800, works from 1024 wide.",
    panel(null, null, card(h("div.card-body.col-flex", { style: "gap:12px" },
      h("div.dz-window", null, h("div.tb", { html: "Title bar · 36px · drag region · logo menu, crumb, search (Ctrl+K), engine pill, theme" }), h("div.wc", null, h("i"), h("i"), h("i")),
        h("div.sb.dz-sb-sketch", null, h("span.tg"), ...[["W"], [1, "on"], [1], [1], ["T"], [1], [1], [1], [1], [1]].map(([x, c]) => (x === "W" || x === "T" ? h("b") : h("i", { class: c || "" }, h("u")))), h("span.grow"), h("b"), h("i.st", null, h("u")), h("em")),
        h("div.vw", { html: "Main view · inset card<br>radius 12 · border gs-4 · bottom 2px · margin 0 8px 8px 0" }),
        h("div.rl", { html: "← Sidebar · 216px expanded / 54px collapsed" })),
      h("p.dz-note", { html: "Window controls are 46px wide (Windows 11 metrics); close turns <b>#c42b1c</b> on hover. Body min-width 1024px. Page header 52px, page padding 20px, toolbars 40px." })))),
    panel("Sidebar · expanded and collapsed", "sidebar", card(h("div.card-body", null,
      h("div.dz-sb-row", null,
        h("figure.dz-sb-fig", null, sbDemo("expanded"), h("figcaption", null, "Expanded · 216px · default")),
        h("figure.dz-sb-fig", null, sbDemo("collapsed"), h("figcaption", null, "Collapsed 54px rail")),
        h("figure.dz-sb-fig", null, sbDemo("expanded", true), h("figcaption", null, "Try it: press the toggle")),
        h("table.table.dz-table.dz-sb-table", null, h("tbody", null, [
          ["States", "expanded (default) · collapsed. Saved in localStorage['kf-sidebar']; applied before first paint (no flash) as &lt;html data-sidebar&gt;. API: <code class=\"inline\">KF.sidebar.get() / set(s) / toggle() / onChange(fn)</code>, event <code class=\"inline\">sidebar</code>."],
          ["Toggle", "28px ghost key at the top of the sidebar (sidebar-close / sidebar-open icon, aria-expanded) · <b>Ctrl+B</b> · tooltip with the shortcut in both states. In focus, full and spec layouts Ctrl+B does nothing."],
          ["Expanded", "sections WORKSPACE · TOOLS · APP (10px caps, text-4) · rows 32px, radius 8, 16px icon text-3, label 12/500 text-2 · counts right-aligned 11px text-4 tabular (Macros 26) · engine card at the bottom (border-subtle, bg-panel, status dot, “Engine connected / v0.9.0 · 24 triggers armed”, opens Settings → Engine)."],
          ["Collapsed", "the icon rail: rows 38 × 38, radius 10, 18px icons · sections become 20px dividers · labels, counts and engine card hidden · labels show as tooltips on the right (only in this state)."],
          ["Current", "aria-current=page · raised Kitchen card (bg-card, border, 2px bottom, sh-small) · bronze icon · 3 × 18px bronze indicator on the window edge (slides 240 ms, instant from the keyboard)."],
          ["Icons stay put", "every row is padded so the icon centre sits at x 27 in both states: expanding only reveals the labels to the right; nothing jumps sideways."],
          ["Motion", "pointer toggle: grid column width 220 ms --ease-out (--d-sidebar); rows, sections and icons resize with it; labels fade in 160 ms after a 60 ms delay, fade out in 90 ms; the edge indicator steps aside and returns in place. Ctrl+B and reduced motion: instant."],
          ["Keyboard", "one tab stop (roving tabindex) in both states · ↑ ↓ / Home / End move · Enter opens · Ctrl+1/2/3 jump to the main areas · Ctrl+, Settings."],
          ["Status dot", "on Settings, anchored to the icon: green connected · amber triggers paused · bronze pulsing while a macro runs (same state as the title-bar pill and the engine card)."],
        ].map(([a, b]) => h("tr", null, h("td.t-strong", null, a), h("td.role", { html: b }))))))))),
    panel("Focus layout · full-window editors", "focus", card(h("div.card-body.col-flex", { style: "gap:12px" },
      h("div.dz-window.dz-focus", null, h("div.tb", { html: "<b>KeyFlow</b> v0.9.0 │ ← Macros · <b>Morning workspace</b> · search · engine pill" }), h("div.wc", null, h("i"), h("i"), h("i")),
        h("div.vw", { html: "The editor gets the whole window under the title bar<br>sidebar hidden · margin 0 8px 8px · inset card as usual" })),
      h("table.table.dz-table", null, h("tbody", null, [
        ["Use", "<code class=\"inline\">KF.route(\"/macros/:id/edit\", render, { layout: \"focus\", title, nav: \"/macros\", back: \"/macros\", backLabel: \"Macros\" })</code>"],
        ["Stays", "the title bar as window chrome: drag region, window buttons, logo menu, crumb (route title), search, engine pill, theme."],
        ["Hidden", "the sidebar in either state. Its saved state is untouched: the next app route shows it exactly as before."],
        ["Back", "a ghost “← {backLabel}” button next to the logo (title bar). <code class=\"inline\">back</code>: path, <code class=\"inline\">(params, query) =&gt; path</code>, or <code class=\"inline\">false</code> to hide it (the screen brings its own). Default: the last non-focus app route. <code class=\"inline\">KF.exitFocus()</code> does the same from code (e.g. on Esc)."],
        ["Query", "<code class=\"inline\">KF.layout()</code> → 'app' | 'focus' | 'full' | 'spec' · <code class=\"inline\">KF.current().layout</code>."],
        ["Motion", "none beyond the normal 120 ms view fade: entering an editor is frequent."],
      ].map(([a, b]) => h("tr", null, h("td.t-strong", null, a), h("td.role", { html: b })))))))),
  ));

  /* 14 Start animation ------------------------------------------------- */
  inner.appendChild(section("loading", "Start animation", "The one place motion may be expressive: seen once per launch.",
    panel(null, null, card(h("div.card-body.col-flex", { style: "gap:12px" },
      h("p.dz-note", { html: "A checklist of real start-up steps (engine, macros, hotkeys, watchers, timers, OCR, NN) slides upward with <b>at most 3 rows visible</b>, the current one in focus, finished ones fading out above. The keycap logo resolves: edge first, then the face presses down onto it, then the ember flame grows from its base. Then the view hands off to the dashboard." }),
        h("table.table.dz-table", null, h("tbody", null, [
          ["Total length", "≈ 2.8 s incl. hand-off · click skips (short 360 ms hand-off) · any key skips instantly (no animation from the keyboard)"],
          ["Logo", "edge rises 10px→0 (60 ms, 420 ms) · face drops −11px, dips 1.6px, settles (150 ms, 380 ms) + contact shadow tightens · flame scale(0.7, 0.25)→(1.02, 1.06)→1 from its base (460 ms, 520 ms) · core 0.4→1 (640 ms, 360 ms)"],
          ["Wordmark", "letters blur 4px→0, translateY 6px→0, 28 ms stagger, 360–420 ms --ease-out (from 600 ms)"],
          ["Checklist", "from 760 ms · max 3 rows of 30px, opacity 1 / 0.5 / 0.2 · each step works 110–190 ms, next row after 56 ms · rows slide 300 ms --ease-drawer"],
          ["Check", "spinner arc 640 ms/turn → bronze disc pops 0.5→1.14→1 (260 ms) + tick draws (200 ms, +70 ms) · detail text fades in"],
          ["Hand-off", "“Ready” + core pulse, hold 260 ms · UI fades (180 ms) · logo flies to the title-bar mark (480 ms --ease-in-out) · sidebar (in its saved state, expanded by default) + dashboard rise in (420 ms, sections 45 ms stagger)"],
          ["Reduced motion", "one row at a time, cross-fading in place · logo static · hand-off is a 200 ms fade"],
        ].map(([a, b]) => h("tr", null, h("td.t-strong", null, a), h("td.role", null, b))))),
        h("div.row-flex", null, KF.tactile("Replay start animation", { icon: "sparkles", variant: "accent", size: "sm", onClick: () => KF.go("/loading?replay=1") }), h("span.t-xs.t-muted", null, "Steps live in KF.data.engine.startupSteps"))))),
  ));

  KF.$$(".dz-sec", inner).forEach((s) => spy.observe(s));
  return () => { spy.disconnect(); offTheme(); };
}, { title: "Design handover", layout: "spec" });
