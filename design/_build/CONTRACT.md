# CONTRACT: building a screen against the KeyFlow kit

Read `BRIEF.md` first. This file is the exact API. Do **not** edit `base.css`, `kit.js`, `shell.html` or `build.py`; if you need something shared, ask the lead and build it locally in your screen file meanwhile.

## 1. Files, scope, build

- Your files: `screens/<name>.js` and `screens/<name>.css`. Nothing else.
- Scope every CSS rule under `.scr-<name>` (e.g. `.scr-macros .editor { … }`). No bare element selectors, no `:root` rules, no new hex colours: use tokens (section 3). The only exception is category colour through `data-cat` (section 5).
- `build.py` wraps each screen JS file in its own `(function(){ try { … } catch … })()`. Top-level `const`s are private to your file. `KF` is global.
- Build: `python design/_build/build.py` → `design/keyflow-mockup.html` (prints the size). Open it via `file://`.
- Check: Python Playwright at 1280 × 800, light **and** dark (`localStorage.setItem('kf-theme','dark')` then reload), no console errors. In Git Bash prefix commands with `MSYS_NO_PATHCONV=1` when you pass `/routes` as arguments.

## 2. Registering a route

```js
KF.route("/macros", (view, params, query) => {
  const root = KF.screen("macros", view);          // <div class="scr-macros page"> appended to #view
  root.appendChild(KF.pageHead({ title: "Macros", sub: "26 macros in 6 groups", icon: "zap", actions: [KF.btn("New", { icon: "plus" })] }));
  const body = KF.h("div.page-body.scroll");
  root.appendChild(body);
  const off = KF.on("run:step", (e) => { /* … */ });
  return () => off();                              // optional cleanup, runs before the next route renders
}, { title: "Macros", nav: "/macros" });
```

- `pattern`: `/macros/:id/graph` → `params.id`. Query string `#/loading?replay=1` → `query.replay === "1"`.
- `opts.title`: string or `(params) => string` (title bar crumb + document title). `opts.nav`: which rail item is current (defaults to the first path segment). `opts.layout: "focus"` is for full-window editors: the title bar stays, the sidebar is hidden, `#view` takes the whole body (see **2a**). `opts.layout: "full"` hides the sidebar and makes `#view` full-bleed (used by `/loading`). `opts.layout: "spec"` also hides the title bar: the page is a document about the app, not a screen of it (used by `/design`).
- Registering the same pattern again replaces the earlier one, which is how real screens replace the placeholders in `kit.js`.
- `#view` is `display:flex; flex-direction:column; overflow:hidden`. Make your own scroll areas (`.scroll`, `.page-body`).
- Routes: `/loading` (full layout), `/dashboard`, `/insights` (`?tab=usage|log|profiler`), `/macros`, `/macros/:id` (opens a macro; kit.js has a fallback that selects it and renders `/macros` until the macros screen registers the pattern), `/macros/:id/graph`, `/agent`, `/test`, `/recorder`, `/import`, `/settings`, `/templates`, `/history` (no rail item: History lives in the macro editor; the route keeps working, rail shows Macros), `/design` (spec layout, not part of the app). An empty hash goes to `/loading`.
- **Navigation (revision 3):** a collapsible sidebar (`KF.nav`, `KF.sidebar`). Sections WORKSPACE (Dashboard · Macros 26 · Agent) · TOOLS (Insights · Test window · Recorder · Templates · Import) · APP (Settings with the engine-status dot, pinned at the bottom) + the engine card. **Expanded** (default, `--nav-w-expanded` 216px): labels, section labels, counts, engine card. **Collapsed** (`--rail-w` 54px): the icon rail; section labels become dividers, labels show as tooltips. Toggle button at the top of the sidebar or **Ctrl+B**; saved in `localStorage['kf-sidebar']`. Screens never need to care: `#view` simply gets narrower or wider (listen to the `sidebar` event if you measure layout). Ctrl+1/2/3 jump to the main areas. The design handover is reached only through the **App | Spec** switch in the mockup strip *above* the window (`.stage`, outside the app), never from the rail, the app menu or Ctrl+K.


### 2a. Focus layout (full-window editors)

```js
KF.route("/macros/:id/edit", (view, params, query) => {
  const root = KF.screen("macros", view);           // same as any route
  // … the editor fills #view (flex column, overflow hidden) …
  const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) KF.exitFocus(); }; // optional
  document.addEventListener("keydown", onKey);
  return () => document.removeEventListener("keydown", onKey);
}, {
  layout: "focus",
  title: (p) => KF.macro(p.id) ? KF.macro(p.id).name : "Macro",   // title-bar crumb
  nav: "/macros",
  back: (params, query) => "/macros/" + params.id,                  // or a path string, or false
  backLabel: "Macros",                                              // text on the title-bar Back button
});
// enter it from anywhere: KF.go("/macros/" + id + "/edit")
```

- **Shown:** the title bar as window chrome (drag region, logo/app menu, version, crumb = `opts.title`, search, engine pill, theme, window buttons) plus a ghost **“← {backLabel}”** button right after the version (`#btn-focus-back`). `#view` is the usual inset card with an 8px margin on the left, right and bottom; nothing else.
- **Hidden:** the sidebar in either state (`.app[data-layout="focus"] > .body > .rail`). The saved sidebar state is not touched, so leaving the route shows it exactly as before. Ctrl+B does nothing in focus.
- **`back`:** a path, `(params, query) => path`, or `false` to hide the title-bar button (then the screen brings its own). Default: the last non-focus app route (e.g. `/macros` or `/dashboard`, wherever the user came from). `backLabel` defaults to “Back”.
- **`KF.exitFocus()`:** leaves the focus route the same way as the button (use it for Esc or a “Close editor” button). `KF.layout()` → `'app' | 'focus' | 'full' | 'spec'`; `KF.current().layout` too.
- **Motion:** none beyond the normal 120 ms `.view-enter` fade (entering an editor is frequent). Don't animate the sidebar away yourself.
- The Spec switch above the window remembers focus routes as app routes (Spec → App returns to the editor).

## 3. Tokens (CSS custom properties; exact values on `#/design`)

| Group | Tokens |
|---|---|
| Gray (Radix) | `--gs-1` … `--gs-12`, `--white` |
| Bronze accent | `--ac-1` … `--ac-12` |
| Status primitives | `--rd-2/3/6/9/10/11`, `--gn-2/3/6/9/10/11`, `--am-2/3/6/9/10/11`, `--bl-2/3/6/9/10/11` |
| Surfaces | `--bg-chrome`, `--bg-view`, `--bg-panel`, `--bg-card`, `--bg-well`, `--bg-raised`, `--bg-hover`, `--bg-active`, `--bg-selected`, `--bg-input`, `--bg-tooltip`, `--bg-backdrop` |
| Borders | `--border-subtle`, `--border`, `--border-strong`, `--border-input` |
| Text | `--text-1` (primary) … `--text-4` (placeholder), `--text-on-strong` |
| Accent | `--accent`, `--accent-hover`, `--accent-text`, `--accent-bg`, `--accent-bg-hover`, `--accent-border`, `--focus` |
| Status | `--success`, `--success-text`, `--success-bg`, `--success-border`; same for `--warning-*`, `--danger-*`, `--info-*` |
| Categories | `--cat-clipboard`, `--cat-interface`, `--cat-control_flow`, `--cat-execute`, `--cat-file`, `--cat-system`, `--cat-notification`, `--cat-variable`, `--cat-web`, `--cat-text`, `--cat-prompt`, `--cat-image`, `--cat-window`, `--cat-media`, `--cat-browser`, `--cat-image_manip`, `--cat-telegram` |
| NN categories | `--nn-input`, `--nn-processing`, `--nn-neural_network`, `--nn-reward`, `--nn-training`, `--nn-action`, `--nn-monitor` |
| Type | `--font-sans`, `--font-mono`; sizes `--text-tiny` 10, `--text-xs` 11, `--text-sm` 12, `--text-base` 13, `--text-md` 14, `--text-lg` 16, `--text-xl` 20, `--text-2xl` 24, `--text-3xl` 32 (each has `--lh-*`); `--fw-regular/medium/semibold`; `--tracking-tight/display/caps` |
| Spacing | `--sp-0_5` 2, `--sp-1` 4, `--sp-1_5` 6, `--sp-2` 8, `--sp-2_5` 10, `--sp-3` 12, `--sp-4` 16, `--sp-5` 20, `--sp-6` 24, `--sp-8` 32, `--sp-10` 40, `--sp-12` 48, `--sp-16` 64 |
| Radii | `--r-xs` 4, `--r-sm` 6, `--r-md` 8, `--r-lg` 10, `--r-xl` 12, `--r-2xl` 16, `--r-full` |
| Sizes | `--h-sm` 24, `--h-md` 28, `--h-lg` 32, `--h-xl` 40, `--titlebar-h` 36, `--rail-w` 54 (collapsed sidebar; `--sidebar-w` is a deprecated alias, now 54), `--nav-w-expanded` 216 (expanded sidebar), `--stage-h` 40 (mockup strip above the window; not an app token) |
| Shadows | `--sh-small`, `--sh-card`, `--sh-raised`, `--sh-dialog`, `--sh-inset-hi`, `--sh-well`, `--sh-btn-secondary(-active)`, `--sh-btn-primary(-active)` |
| Motion | `--ease-out` (default), `--ease-in-out` (on-screen movement), `--ease-drawer`, `--ease` (colour hovers); `--d-instant` 0, `--d-press` 120, `--d-fast` 150, `--d-pop` 180, `--d-exit` 120, `--d-dialog` 220, `--d-move` 240, `--d-toast` 280, `--d-sidebar` 220 (sidebar width), `--stagger` 40ms |

Motion rules (Emil): animate only `transform`/`opacity`; UI ≤ 300 ms; ease-out for enter/exit; never `ease-in`, never `scale(0)` (start at 0.95–0.97 + opacity 0); nothing animates when opened from the keyboard (`KF.lastInput() === "keyboard"`); hover motion only under `@media (hover: hover) and (pointer: fine)`; add a `@media (prefers-reduced-motion: reduce)` block for every movement you add (keep opacity, drop transforms). `html.reduce-motion` (Settings toggle) kills all motion.

## 4. CSS classes (base.css)

**Type:** `.t-display .t-h1 .t-h2 .t-h3 .t-title .t-body .t-sm .t-xs .t-label .t-caps .t-mono .t-num .t-muted .t-faint .t-strong .t-accent .t-success .t-danger .t-warning .t-trunc .sr-only`
**Layout helpers:** `.row-flex .col-flex .grow .spacer .divider .divider-v`
**Icons:** `.icon` (16) `.icon-xs` 12 `.icon-sm` 14 `.icon-lg` 20 `.icon-xl` 24

**Buttons:** `.btn` (= secondary) + `.btn-primary .btn-accent .btn-ghost .btn-danger .btn-danger-solid`; sizes `.btn-sm .btn-lg`; `.btn-icon` (square), `.btn-block`, `.btn-group`; states `:disabled`/`[aria-disabled=true]`, `[aria-pressed=true]`/`.is-active`, `[aria-expanded=true]`/`.is-open`, `[data-loading=true]`; label wrapper `.btn-label`. Hold-to-confirm: `.btn-hold` + `.hold-fill`, `[data-holding=true]`.
**Tactile (Kitchen TactileButton):** `button.tactile > span.tactile-face`; variants `.tactile-accent .tactile-danger .tactile-light` (default graphite); sizes `.tactile-sm .tactile-lg`; `.tactile-icon`; `[data-pressed=true]` forces pressed. One per view, for its main action.
**Forms:** `.field .field-label .field-hint .field-error .field-row`; `.input .input-sm .input-lg .input-mono .textarea .select` (`[aria-invalid=true]`, `:disabled`, `[readonly]`); `.input-wrap` (> `.icon` leading, > `.input-trail` trailing); `.select-trigger .select-value`; `button.switch[role=switch][aria-checked]` (+ `.switch-sm`, `.switch-label`); `input.checkbox`, `input.radio`, `.check-label`; `input.range` (set `--fill: 60%`).
**Segmented:** `.seg > .seg-thumb + .seg-item[aria-checked]` (`.seg-sm .seg-block`). **Tabs:** `.tabs > .tab[aria-selected] (.count) + .tabs-indicator`. Prefer the JS builders.
**Badges & labels:** `.badge` + `.badge-accent .badge-success .badge-warning .badge-danger .badge-info .badge-outline .badge-solid`; `.dot` + `.dot-success .dot-warning .dot-danger .dot-info .dot-accent .dot-pulse`; `.chip` (`button.chip[aria-pressed]`, `.chip-x`); `.kbd .kbd-group .kbd-plain`.
**Category:** any element with `data-cat="<category>"` gets `--c`; `data-nn="<nn category>"` likewise. `.cat-chip` (`.has-icon`), `.cat-icon` (`.cat-icon-sm` 18, default 24, `.cat-icon-lg` 32, `.cat-icon-solid`), `.cat-dot`, `.cat-bar` (3px stripe). Use `color-mix(in oklab, var(--c) N%, var(--bg-card))` for your own tints.
**Surfaces:** `.panel` (outer, r16, p4) `> .panel-head (.panel-title, .panel-actions) > .card (+ .card) > .panel-foot`; `.card .card-body .card-pad .card-flat .card-head .card-solo .card-link` (`[aria-selected=true]`/`.is-selected`); `.well .well-pad`, `.group-hover`; `.code`, `code.inline`.
**Data:** `.stat .stat-label .stat-value .stat-delta(.up/.down)`; `.metric .metric-label .metric-bar > i(.on, style --i)` (set `--mc` colour); `.progress > span` (style `--p: 0..1`, `.progress-success`, `.progress-indeterminate`); `.spinner`; `.skeleton`; `.table .table-hover` (`td.num`).
**Lists:** `.list .list-section .row` (`.row-title .row-sub .row-meta .row-stack .row-actions .row-lg`), states `[aria-selected=true]`/`[aria-current=page]`/`.is-selected`, `.is-disabled`, `.is-running` (accent stripe). Rows are interactive when `button.row`, `a.row`, `[role=option]`, `[role=treeitem]` or `[tabindex]`. Drag: `.drag-handle .is-dragging .drop-line`.
**Overlays (normally via JS):** `.popover` (`[data-state]`, `--origin`), `.menu .menu-item(.is-danger, [data-highlighted]) .menu-label .menu-sep .menu-kbd .menu-check`, `.tooltip`, `.dialog-backdrop > .dialog > .dialog-card (.dialog-head .dialog-title .dialog-desc .dialog-body) + .dialog-foot (.foot-hint)`, `.dialog-lg .dialog-xl`, `.toaster > .toast(.toast-success/error/warning/info)`.
**Scroll:** `.scroll .scroll-y .scroll-x .scroll-fade`. **Empty:** `.empty .empty-art .empty-title .empty-desc .empty-actions`.
**Page scaffold:** `.page .page-head .page-title .page-sub .page-actions .page-body .toolbar`. **Motion helpers:** `.stagger` (children with `style="--i:n"` rise in 40 ms apart), `.view-enter`; keyframes `kf-spin kf-fade kf-rise kf-pulse kf-grow-y kf-shimmer kf-indeterminate`.
**Shell (don't restyle):** `.stage` (mockup strip, outside the app), `.app[data-layout="app|focus|full|spec"]`, `html[data-sidebar="expanded|collapsed"]`, `.app.is-sb-anim` (only while the width animates), `.titlebar #btn-focus-back .titlebar-back`, `.rail` (`#sidebar`) `.rail-top .rail-toggle (#btn-sidebar) .rail-nav .rail-section(.is-first) .rail-section-label .rail-item .rail-label .rail-meta .rail-indicator .rail-sep .rail-spacer .rail-dot .rail-engine .engine-card(-title/-sub)`, `#view .engine-pill(.is-running/.is-paused) .cmdk*`. Rail items also carry `.nav-item` and the Macros count is `.rail-meta.nav-meta`, so `document.querySelector('.nav-item[data-nav="/macros"] .nav-meta')` works again. `data-sidebar="expanded|collapsed"` on a single `.rail` forces that look on it (used by the handover demos).
**Density:** `html[data-density="compact"]` is a global rule in base.css (controls 26/30px, rows 28px, tighter table cells, menu items, page head/body and card padding, smaller rail items). Screens may add their own compact rules on top.

## 5. KF API (kit.js)

**DOM & utils**
- `KF.h(tag, attrs?, ...children) → Element`. `tag` may be `"button.btn.btn-sm#id"`. attrs: `class`, `style` (string|object, `--vars` ok), `dataset`, `html`, `text`, `on<Event>` (fn), booleans, any attribute. String children are text (never HTML); wrap HTML with `KF.frag(html)`.
- `KF.frag(html) → DocumentFragment` (alias `KF.raw`), `KF.esc(str)`, `KF.$(sel, root?)`, `KF.$$(sel, root?) → Array`, `KF.uid(prefix?)`, `KF.clamp(v,a,b)`.
- `KF.on(evt, fn) → off()`, `KF.off(evt, fn)`, `KF.emit(evt, data)`. Built-in events: `route`, `theme`, `run:start {macro}`, `run:step {macro, action, index, status:'running'|'done'|'error'}`, `run:done {macro, run}`, `triggers:pause {paused}` (emit it to pause/resume all triggers; the shell updates the title-bar pill, the rail dot and the engine card and sets `KF.state.triggersPaused`), `sidebar {state:'expanded'|'collapsed'}`.
- `KF.lastInput() → 'keyboard'|'pointer'`, `KF.reducedMotion() → bool`.
- `KF.fmt.num(n) .pct(f, digits) .ms(ms) .duration(ms) .ago(ts) .time(ts) .hm(ts) .date(ts) .dateTime(ts) .bytes(b)`.
- `KF.copyText(text, {toast}) → Promise<bool>`, `KF.download(filename, text, mime)`.

**Icons & logo**
- `KF.icon(name, {size=16, class, label, stroke}) → SVG string`; `KF.iconEl(name, opts) → SVGElement`; `KF.iconNames`. Category, trigger and area aliases also work: `control_flow, interface, execute, file, system, notification, web, text, window, media, browser, image_manip, telegram, settings, macros, agent, test, recorder, templates, graph, design, close, hotkey, typed_string, app_focus, file_watch, window_watch, clipboard_changed, script, execute_macro, telegram_message`.
- `KF.logo({size=24, variant:'auto'|'light'|'dark'|'transparent'|'mono', class, decorative}) → SVG string` (`auto` follows the theme and re-renders on switch). `KF.logoSVG(variant, {wordmark}) → standalone SVG file text`. `KF.logoColors`. The SVG has `.logo-edge`, `.logo-face`, `.logo-flame`, `.logo-core` parts for animating (the loading screen).

**Controls (return elements)**
- `KF.btn(label, {variant:'secondary'|'primary'|'accent'|'ghost'|'danger'|'danger-solid', size:'sm'|'md'|'lg', icon, iconRight, onClick, tip, kbd, ariaLabel, pressed, disabled, class})`; empty label → icon button (give `tip` or `ariaLabel`). Returned button has `.setLoading(bool)`.
- `KF.tactile(label, {variant:'graphite'|'accent'|'danger'|'light', size:'sm'|'md'|'lg', icon, iconRight, onClick, tip, kbd, ariaLabel, disabled})`.
- `KF.holdButton(label, {icon, duration=1200, onConfirm, size, tip})`.
- `KF.switch({checked, onChange(bool), label, ariaLabel, size:'sm', disabled})` → button (`.checked`, `.setChecked(v, silent)`); with `label` returns a `<label>` whose `.switch` is the button.
- `KF.checkbox({checked, indeterminate, label, ariaLabel, onChange(bool), disabled})` → `<label>` with `.input`.
- `KF.segmented({options:[{value,label,icon,tip}], value, onChange(v), size:'sm', block, ariaLabel})` → el (`.value`, `.setValue(v)`).
- `KF.tabs({tabs:[{value,label,icon,count}], value, onChange(v), ariaLabel})` → el (`.value`, `.setValue(v)`).
- `KF.select({options:[{value,label,icon}], value, onChange(v), placeholder, size:'sm', width, ariaLabel, keepOthers})` → button (`.value`, `.setValue(v)`). Works inside a popover (its menu nests, see `KF.popover`).
- `KF.empty({icon, title, description, actions:[Node]})`, `KF.pageHead({title, sub, icon, actions:[Node]})`, `KF.screen(name, view)`.
- `KF.sparkline(values, {w=120, h=32, stroke, fill=true, strokeWidth, min, max}) → SVG string`.
- `KF.kbd('Ctrl+Shift+U') → HTML string`. `KF.catChip(category, {icon, label}) → HTML`, `KF.catIcon(category, {size:'sm'|'lg', solid, icon, title}) → HTML`.

**Overlays**
- `KF.popover(anchor, content(Node|html), {placement:'bottom-start'|'bottom-end'|'bottom'|'top-start'|'top-end'|'right-start'|'left-start', offset=6, width, class, role, focus=true, keepOthers, onClose}) → {el, close(returnFocus), reposition}`. Origin-aware, flips, outside click + Esc close. `KF.closePopovers()`. **Nesting:** when the anchor sits inside an open popover, `keepOthers` defaults to `true` and the new popover becomes its child: clicks in the child don't close the parent, Esc closes only the child, closing the parent closes the child. Pass `keepOthers: false` to force the old behaviour.
- `KF.menu(anchor, items, {placement, width, keepOthers}) → popover api`. `items`: `{label, icon, kbd, danger, disabled, checked, onSelect}` | `{sep:true}` | `{heading:'…'}`. Arrow keys, Home/End, type-ahead.
- Tooltips: put `data-tip="Text"` (+ `data-tip-kbd="Ctrl+R"`, `data-tip-side="top|bottom|left|right"`) on any element; or `KF.tooltip(el, text, {kbd, side})`. `data-tip-when="collapsed"` shows the tip only while the sidebar is collapsed (used by the sidebar rows).
- `KF.dialog({title, description, content(Node|html), actions:[{label, variant, icon, onClick(close), autofocus, tactile}], size:'md'|'lg'|'xl', hint(html), dismissable=true, onClose, class}) → {el, body, close}`. `class` adds classes to the `.dialog` element (scope your styles, e.g. `class: "mc-dlg"` → `.dialog.mc-dlg …`). Focus trap, Esc, backdrop.
- `KF.confirm({title, description, content, confirmLabel, cancelLabel, danger}) → Promise<bool>`; `KF.prompt({title, description, label, value, placeholder, confirmLabel}) → Promise<string|null>`.
- `KF.toast(title | {title, description, type:'success'|'error'|'warning'|'info', icon, action:{label,onClick}, duration=4000}) → {dismiss, el}`.
- `KF.openCommand()` (Ctrl+K palette), `KF.themeMenu(anchor)`.

**Theme:** `KF.theme.get() → 'light'|'dark'|'system'`, `.resolved() → 'light'|'dark'`, `.set(t)`, `.toggle()`, `.onChange(fn) → off`. Stored in `localStorage['kf-theme']`. Shortcut Ctrl+Shift+L.

**Router:** `KF.route(pattern, render, opts)` (opts: `title, nav, layout: 'app'|'focus'|'full'|'spec', back, backLabel`), `KF.go(path, {replace})`, `KF.current() → {path, params, pattern, layout}`, `KF.layout()`, `KF.exitFocus()`, `KF.routes()`, `KF.nav` (sidebar definition: `{path, label, icon, kbd?, count?: () => number, status?}` | `{section:'Workspace'}` | `{divider:true}` | `{spacer:true}`).

**Sidebar:** `KF.sidebar.get() → 'expanded'|'collapsed'`, `.set(state, {animate})` (animate defaults to pointer input without reduced motion; keyboard is instant), `.toggle({animate})`, `.onChange(fn) → off` (event `sidebar`). Stored in `localStorage['kf-sidebar']`, default expanded, applied before first paint as `html[data-sidebar]`. Shortcut Ctrl+B (app layout only).

**Domain helpers**
- `KF.categories: [{id, label, icon, color, count}]` (17, action.ts order), `KF.cat(id)`.
- `KF.actions: [{type, name, category, description}]` (all 169 from `ACTION_REGISTRY`), `KF.actionMeta(type)`, `KF.actionsByCategory(cat)`.
- `KF.describeAction(action) → string` (param summary), `KF.describeCondition(cond)`, `KF.triggerTypes: [{type, label, icon, description}]`, `KF.triggerType(t)`, `KF.describeTrigger(trigger) → {label, detail, icon, keys}`.
- `KF.nnNodeDefs: [{type, name, category, inputs:[[id,name,portType]], outputs:[…]}]` (28, from agentStore), `KF.nnDef(type)`, `KF.nnCategories: [{id, label, color, icon}]`.
- `KF.macro(id)`, `KF.group(id)`, `KF.macrosIn(groupId)`, `KF.walkActions(list, fn(action, depth, parent))`, `KF.countActions(macro)`, `KF.newAction(type)`.
- `KF.state = {selectedGroupId, selectedMacroId, running}`: shared selection; screens may add keys.
- `KF.runMacro(id, {stepMs=320, onStep(action, index, status), onDone(run), failAt, toast=true}) → {macro, cancel()}`: fake run over every action incl. nested ones, emits the `run:*` events, pushes a run into `KF.data.runs`, updates the title-bar engine pill and toasts the result.

## 6. Data shapes (`KF.data`)

```ts
groups:   { id, name, color /* 'var(--cat-x)' */, icon, enabled, expanded }[]                 // 6
macros:   { id, name, groupId, enabled, favorite?, description,
            triggers: { id, type /* see KF.triggerTypes */, enabled, config: { keys?, text?, at?, days?, interval?, label?, path?, events?, title?, app? } }[],
            actions:  Action[], variables: { name, value }[], appScope: { mode, apps },
            runCount, successRate /*0..1*/, avgMs, lastRun, updatedAt, createdAt }[]        // 26
Action:   { id, type /* action.ts ActionType */, params: {…}, children?: Action[], thenActions?: Action[], elseActions?: Action[] }
runs:     { id, macroId, macroName, timestamp, durationMs, status: 'success'|'error'|'cancelled',
            triggerType, triggerLabel, error?, actionTimings: { actionId, actionType, durationMs, status }[] }[]   // newest first
usage:    { date: 'YYYY-MM-DD', runs, errors, savedMin }[]                                   // 30 days, oldest first
variables:{ name, value, scope, type: 'text'|'number'|'path'|'json'|'secret' }[]
snapshots:{ id, macroId, timestamp, label, auto, diff: { op: 'added'|'removed'|'modified', actionType, summary, before?, after? }[] }[]
templates:{ id, name, category: 'Text'|'Files'|'Windows'|'Productivity'|'System', icon, description, trigger, actions: ActionType[], uses, dangerous? }[]
agentTemplates: { id, name, description, nodes }[]
agentGraph: { name, status, nodes: { id, type, position:{x,y}, params }[], edges: { id, source, sourceHandle, target, targetHandle }[],
              metrics: { episode, step, reward, cumulative_reward, loss, epsilon }, rewardHistory: number[], lossHistory: number[], epsilonHistory: number[] }
recording: { startedAt, events: { t /*ms*/, kind: 'app'|'key'|'text'|'mouse'|'wait', label, actionType, params }[] }
importPreview: { fileName, path, sizeBytes, format, schemaVersion, exportedAt, exportedBy, variables, trashAfterImport,
                 groups: { name, status, macros: { name, triggers: string[], actions, status: 'new'|'conflict'|'warning'|'unsupported', note? }[] }[],
                 hotkeyConflicts: { keys, existing }[] }
settings: { autoLaunch, minimizeToTray, closeToTray, macroSavePath, devToolsOpen, telegramBotToken, trashKeyflowAfterImport,
            actionDelayMs, defaultShell, recorderIgnoreMouseMoves, snapshotsKeep, jsEngine, language, reduceMotion, density }
engine:   { version, engine, runtime, status, armedTriggers, missingPaths: string[] /* paths the engine can't reach; dashboard health */, startupSteps: { id, label, detail }[] }
```

Data is mutable in-memory state: mutate it and re-render your screen. Nothing persists except the theme (`kf-theme`), the sidebar state (`kf-sidebar`) and the dashboard layout (`kf-dashboard`: `{order, hidden, kpis, pins}`, owned by `screens/dashboard.js`).

## 7. Quality bar per screen

Visible focus on everything (`:focus-visible` is global), keyboard operation (arrow keys in lists, Enter/Space, Esc), `aria-*` for custom widgets, reduced motion, English UI text, no console errors, light + dark at 1280 × 800, nothing breaks at 1024 wide.
