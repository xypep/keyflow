/* ==========================================================================
   #/settings: General, Appearance, Engine, Hotkeys, Storage, Import/Export,
   Telegram, About. Every control writes to KF.data.settings (or the theme /
   html classes) so the rest of the mockup reacts.
   Section nav is a scroll-spy list (arrow keys move between sections).
   ========================================================================== */
const h = KF.h;
const D = KF.data;
const S = D.settings;
const SECTIONS = [
  ["general", "General", "sliders"], ["appearance", "Appearance", "palette"], ["engine", "Engine", "cpu"], ["hotkeys", "Hotkeys", "keyboard"],
  ["storage", "Storage", "folder"], ["importexport", "Import / Export", "import"], ["telegram", "Telegram", "send"], ["about", "About", "info"],
];
const APP_HOTKEYS = [
  { id: "palette", label: "Command palette", keys: "Ctrl+K" },
  { id: "toggle", label: "Show / hide KeyFlow", keys: "Ctrl+Alt+Space" },
  { id: "pause", label: "Pause all triggers", keys: "Ctrl+Alt+P" },
  { id: "stop", label: "Stop running macro", keys: "Ctrl+Alt+Esc" },
  { id: "record", label: "Start / stop recorder", keys: "Ctrl+Shift+R" },
  { id: "theme", label: "Toggle light / dark", keys: "Ctrl+Shift+L" },
];

// Settings the kit's sample data doesn't carry yet
Object.entries({ notifyOnError: true, hotkeysEnabled: true, trashOnlyDownloads: false, fileAssociation: true, telegramChatId: "" }).forEach(([k, v]) => { if (S[k] === undefined) S[k] = v; });

function applyDensity(v) { document.documentElement.dataset.density = v; }
function applyReduceMotion(v) { document.documentElement.classList.toggle("reduce-motion", !!v); }
applyDensity(S.density);
applyReduceMotion(S.reduceMotion);

KF.route("/settings", (view, params, query) => {
  const root = KF.screen("settings", view);
  const offs = [];
  let saveT = null;
  const savedEl = h("span.st-saved", { role: "status", "aria-live": "polite" });
  function saved(text) {
    savedEl.innerHTML = KF.icon("check", { size: 12 }) + KF.esc(text || "Saved");
    savedEl.dataset.on = "true";
    clearTimeout(saveT); saveT = setTimeout(() => (savedEl.dataset.on = "false"), 1400);
  }
  root.appendChild(KF.pageHead({ title: "Settings", sub: "Changes apply immediately and are saved to %APPDATA%\\KeyFlow\\settings.json", icon: "gear",
    actions: [savedEl, KF.btn("Reset to defaults", { size: "sm", variant: "ghost", icon: "undo", onClick: () => resetAll() })] }));

  const nav = h("nav.st-nav", { "aria-label": "Settings sections" });
  const main = h("div.st-main.scroll");
  root.appendChild(h("div.st-layout", null, nav, main));
  const inner = h("div.st-inner");
  main.appendChild(inner);

  /* ---- builders ---- */
  const section = (id, title, desc, ...cards) => h("section.st-sec", { id: "st-" + id, "aria-labelledby": "st-h-" + id, tabindex: "-1" },
    h("div.st-sec-head", null, h("h2.st-sec-title", { id: "st-h-" + id }, title), desc ? h("p.st-sec-desc", null, desc) : null),
    h("div.panel", null, ...cards));
  const card = (...rows) => h("div.card.st-card", null, ...rows);
  /** row(label, hint, control, {id, stack}) */
  const row = (label, hint, control, o) => {
    o = o || {};
    const lid = KF.uid("st-l");
    if (control && control.getAttribute && !control.getAttribute("aria-label") && !control.getAttribute("aria-labelledby") && (control.matches("button, input, select") )) control.setAttribute("aria-labelledby", lid);
    return h("div", { class: "st-row" + (o.stack ? " is-stack" : "") },
      h("div.st-row-text", null, h("div.st-row-label", { id: lid }, label, o.badge || null), hint ? h("div.st-row-hint", null, hint) : null),
      h("div.st-row-control", null, control));
  };
  const sw = (key, o) => KF.switch(Object.assign({ checked: !!S[key], onChange: (v) => { S[key] = v; o && o.after && o.after(v); saved(); } }, o));

  /* ---- General ---- */
  inner.appendChild(section("general", "General", "How KeyFlow starts and where it lives while running.",
    card(
      row("Launch at startup", "Start KeyFlow when you sign in to Windows.", sw("autoLaunch")),
      row("Minimise to tray", "Keep running in the system tray when minimised.", sw("minimizeToTray")),
      row("Close to tray", "Closing the window keeps triggers armed instead of quitting.", sw("closeToTray")),
      row("Language", null, KF.select({ options: ["English", "Deutsch"].map((v) => ({ value: v, label: v })), value: S.language, width: 180, ariaLabel: "Language", onChange: (v) => { S.language = v; saved(v === "Deutsch" ? "Saved · restart to apply" : "Saved"); } })),
      row("Notify on failed runs", "Show a Windows notification when a macro fails.", sw("notifyOnError")))));

  /* ---- Appearance ---- */
  const themeSeg = KF.segmented({ options: [{ value: "light", label: "Light", icon: "sun" }, { value: "dark", label: "Dark", icon: "moon" }, { value: "system", label: "System", icon: "monitor" }], value: KF.theme.get(), ariaLabel: "Theme", onChange: (v) => { KF.theme.set(v); saved(); } });
  offs.push(KF.theme.onChange(() => themeSeg.setValue(KF.theme.get())));
  const densitySeg = KF.segmented({ options: [{ value: "comfortable", label: "Comfortable" }, { value: "compact", label: "Compact" }], value: S.density, ariaLabel: "Density", onChange: (v) => { S.density = v; applyDensity(v); saved(); } });
  const preview = h("div.st-preview", { "aria-hidden": "true" },
    h("div.st-pv-win", null, h("div.st-pv-bar", null, h("i"), h("i"), h("i")), h("div.st-pv-body", null, h("div.st-pv-side", null, h("b"), h("i"), h("i"), h("i")), h("div.st-pv-main", null, h("div.st-pv-card"), h("div.st-pv-card"), h("div.st-pv-row"), h("div.st-pv-row")))),
    h("div.st-pv-caption", null, "Preview"));
  inner.appendChild(section("appearance", "Appearance", "Warm gray with a bronze accent, in light and dark.",
    card(
      row("Theme", "Follows Windows when set to System.", themeSeg),
      row("Reduce motion", "Turns off every animation, including the start animation. Windows’ own setting is respected either way.", sw("reduceMotion", { after: applyReduceMotion })),
      row("Density", "Compact tightens rows in lists and tables.", densitySeg),
      h("div.st-row.is-preview", null, preview))));

  /* ---- Engine ---- */
  const E = D.engine;
  const engineState = h("span.st-engine-state", { html: `<span class="dot dot-success dot-pulse"></span>Running` });
  const restartBtn = KF.btn("Restart engine", { icon: "refresh", size: "sm" });
  restartBtn.addEventListener("click", () => {
    restartBtn.setLoading(true); restartBtn.disabled = true;
    engineState.innerHTML = `<span class="dot dot-warning"></span>Restarting…`;
    setTimeout(() => { restartBtn.setLoading(false); restartBtn.disabled = false; engineState.innerHTML = `<span class="dot dot-success dot-pulse"></span>Running`; KF.toast({ type: "success", title: "Engine restarted", description: `${E.armedTriggers} triggers re-armed in 212 ms` }); }, 1100);
  });
  const delay = h("input.range", { type: "range", min: "0", max: "500", step: "10", value: String(S.actionDelayMs), "aria-label": "Delay between actions", style: { "--fill": (S.actionDelayMs / 5) + "%" } });
  const delayOut = h("output.st-num", null, S.actionDelayMs + " ms");
  delay.addEventListener("input", () => { S.actionDelayMs = +delay.value; delay.style.setProperty("--fill", (S.actionDelayMs / 5) + "%"); delayOut.textContent = S.actionDelayMs + " ms"; });
  delay.addEventListener("change", () => saved());
  inner.appendChild(section("engine", "Engine", "The Rust engine runs triggers and actions outside the window.",
    card(h("div.st-engine", null,
      h("span.st-engine-icon", { html: KF.icon("cpu", { size: 18 }) }),
      h("div.st-engine-text", null, h("div.t-strong", null, E.engine), h("div.t-xs.t-muted", null, `${E.runtime} · ${E.armedTriggers} triggers armed · pid 14820`)),
      engineState, restartBtn)),
    card(
      row("Delay between actions", "Adds a pause after every action. Useful for slow apps.", h("div.st-range", null, delay, delayOut)),
      row("Default shell", "Used by Execute Shell Script when a macro doesn’t pick one.", KF.select({ options: [{ value: "powershell", label: "PowerShell 5.1" }, { value: "pwsh", label: "PowerShell 7" }, { value: "cmd", label: "Command Prompt" }, { value: "bash", label: "Git Bash" }], value: S.defaultShell, width: 180, ariaLabel: "Default shell", onChange: (v) => { S.defaultShell = v; saved(); } })),
      row("JavaScript engine", "Runs Execute JavaScript actions.", KF.select({ options: [{ value: "rquickjs", label: "QuickJS (rquickjs)" }, { value: "boa", label: "Boa" }], value: S.jsEngine, width: 180, ariaLabel: "JavaScript engine", onChange: (v) => { S.jsEngine = v; saved(); } })),
      row("Recorder ignores mouse moves", "Only clicks, scrolls and keys become actions.", sw("recorderIgnoreMouseMoves")),
      row("Developer tools", "Open the WebView inspector on start.", sw("devToolsOpen")))));

  /* ---- Hotkeys ---- */
  const used = {};
  D.macros.forEach((m) => m.triggers.forEach((t) => { if (t.type === "hotkey" && t.config.keys) used[norm(t.config.keys)] = m.name; }));
  function norm(k) { return String(k).toLowerCase().split("+").map((s) => s.trim()).sort().join("+"); }
  const hkRows = h("div.st-hk-list", { role: "list" });
  const hotkeys = (KF.state.appHotkeys = KF.state.appHotkeys || APP_HOTKEYS.map((x) => Object.assign({}, x)));
  let recording = null;
  function drawHotkeys() {
    hkRows.innerHTML = "";
    hotkeys.forEach((hk) => {
      const clash = used[norm(hk.keys)] || hotkeys.find((o) => o !== hk && norm(o.keys) === norm(hk.keys) && o.label);
      const isRec = recording === hk.id;
      const btn = h("button.st-hk-keys", { type: "button", "aria-label": `${hk.label}: ${hk.keys}. Press to record a new shortcut.`, dataset: { rec: isRec ? "true" : "false" },
        html: isRec ? `<span class="st-hk-rec"><span class="dot dot-danger dot-pulse"></span>Press keys…</span>` : KF.kbd(hk.keys) });
      btn.addEventListener("click", () => { recording = isRec ? null : hk.id; drawHotkeys(); const b = hkRows.querySelector(`[data-hk="${hk.id}"] .st-hk-keys`); b && b.focus(); });
      btn.addEventListener("keydown", (e) => {
        if (recording !== hk.id) return;
        e.preventDefault(); e.stopPropagation();
        if (e.key === "Escape" && !e.ctrlKey && !e.altKey) { recording = null; drawHotkeys(); focusHk(hk.id); return; }
        if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
        const parts = [];
        if (e.ctrlKey) parts.push("Ctrl"); if (e.altKey) parts.push("Alt"); if (e.shiftKey) parts.push("Shift"); if (e.metaKey) parts.push("Win");
        const k = e.key.length === 1 ? e.key.toUpperCase() : e.key === " " ? "Space" : e.key === "Escape" ? "Esc" : e.key;
        if (!parts.length && !/^F\d+$/.test(k)) { KF.toast({ type: "warning", title: "Add a modifier", description: "Use Ctrl, Alt, Shift or Win with a key (or an F-key)." }); return; }
        parts.push(k);
        hk.keys = parts.join("+"); recording = null; drawHotkeys(); focusHk(hk.id); saved();
      });
      btn.addEventListener("blur", () => { if (recording === hk.id) setTimeout(() => { const f = document.activeElement; if (f && f.closest && f.closest(`[data-hk="${hk.id}"]`)) return; if (recording === hk.id) { recording = null; drawHotkeys(); } }, 120); });
      const reset = KF.btn("", { icon: "undo", size: "sm", variant: "ghost", tip: "Reset to default", ariaLabel: `Reset ${hk.label}` });
      const def = APP_HOTKEYS.find((x) => x.id === hk.id);
      reset.disabled = def.keys === hk.keys;
      reset.addEventListener("click", () => { hk.keys = def.keys; drawHotkeys(); saved(); });
      hkRows.appendChild(h("div.st-hk-row", { role: "listitem", dataset: { hk: hk.id } },
        h("span.st-hk-label", null, hk.label),
        clash ? h("span.badge.badge-warning", { html: KF.icon("alert-triangle") + "Also used by " + KF.esc(typeof clash === "string" ? clash : clash.label) }) : null,
        h("span.spacer"), btn, reset));
    });
  }
  function focusHk(id) { const b = hkRows.querySelector(`[data-hk="${id}"] .st-hk-keys`); b && b.focus(); }
  drawHotkeys();
  inner.appendChild(section("hotkeys", "Hotkeys", "Global shortcuts for KeyFlow itself. Macro hotkeys live on each macro.",
    card(h("div.st-hk-head", null, h("span.t-xs.t-muted", null, "Click a shortcut, then press the new keys. Esc cancels."), h("span.spacer"), sw("hotkeysEnabled", { label: "Enabled" }))),
    card(hkRows)));

  /* ---- Storage ---- */
  const appdata = "%APPDATA%\\KeyFlow";
  const pathInput = h("input.input.input-mono", { value: S.macroSavePath, readonly: true, "aria-label": "Macro save location" });
  const sizes = [["macros.json", D.macros.length + " macros", 48213], ["runs.db", D.runs.length + " runs · 7 days", 1288490], ["snapshots/", D.snapshots.length + " snapshots", 342016], ["agents/", "1 graph · weights", 2621440]];
  const totalBytes = sizes.reduce((n, s) => n + s[2], 0);
  const storageBar = h("div.st-bar", { "aria-hidden": "true" }, sizes.map((s, i) => h("i", { style: { flexGrow: s[2], "--k": i } })));
  const clearBtn = KF.holdButton("Clear run history", { icon: "trash", size: "sm", onConfirm: () => {
    const old = D.runs.splice(0, D.runs.length);
    KF.toast({ title: "Run history cleared", description: `${old.length} runs removed`, icon: "trash", action: { label: "Undo", onClick: () => { D.runs.push(...old); KF.toast({ type: "success", title: "Run history restored" }); } } });
  } });
  inner.appendChild(section("storage", "Storage", "Everything stays on this PC.",
    card(
      row("Data folder", null, h("div.st-path", null, h("code.inline", null, appdata), KF.btn("", { icon: "copy", size: "sm", variant: "ghost", tip: "Copy path", ariaLabel: "Copy data folder path", onClick: () => KF.copyText(appdata, { toast: "Path copied" }) }), KF.btn("Open", { icon: "external-link", size: "sm", onClick: () => KF.toast({ title: "Opened in Explorer", description: "C:\\Users\\alex\\AppData\\Roaming\\KeyFlow" }) }))),
      row("Macro save location", "Where macro files are written.", h("div.st-path.is-wide", null, pathInput, KF.btn("Change…", { size: "sm", onClick: async () => { const v = await KF.prompt({ title: "Macro save location", label: "Folder", value: S.macroSavePath, confirmLabel: "Use folder" }); if (v) { S.macroSavePath = v; pathInput.value = v; saved(); } } }))),
      row("Schema version", "Version of the on-disk format. Older files are migrated on load.", h("span.st-schema", null, h("span.badge.badge-outline.t-mono", null, "schemaVersion: 2"), h("span.badge.badge-success", { html: KF.icon("check") + "Up to date" })))),
    card(
      h("div.st-usage", null,
        h("div.st-usage-top", null, h("span.t-strong", null, KF.fmt.bytes(totalBytes)), h("span.t-xs.t-muted", null, "used on disk")),
        storageBar,
        h("div.st-usage-legend", null, sizes.map((s, i) => h("div.st-leg", null, h("i", { style: { "--k": i } }), h("span.t-mono", null, s[0]), h("span.t-xs.t-faint", null, s[1]), h("span.st-num", null, KF.fmt.bytes(s[2])))))),
      row("Keep snapshots", "Older snapshots per macro are pruned automatically.", KF.select({ options: [10, 25, 50, 100].map((v) => ({ value: v, label: v + " per macro" })), value: S.snapshotsKeep, width: 160, ariaLabel: "Snapshots to keep", onChange: (v) => { S.snapshotsKeep = v; saved(); } })),
      row("Run history", "Hold to clear the execution log. You can undo for a few seconds.", clearBtn))));

  /* ---- Import / Export ---- */
  inner.appendChild(section("importexport", "Import / Export", ".keyflow files open in an import preview, never directly.",
    card(
      row("Move .keyflow file to Recycle Bin after import", "Only after a successful import. Restorable from the Recycle Bin.", sw("trashKeyflowAfterImport", { after: (v) => (D.importPreview.trashAfterImport = v) })),
      row("Only for files in Downloads", "Leave files elsewhere (e.g. a shared folder) where they are.", sw("trashOnlyDownloads")),
      row("Always show the preview", "Imported macros can run shell scripts, so the preview can’t be skipped.", KF.switch({ checked: true, disabled: true, ariaLabel: "Always show the preview (required)" }), { badge: h("span.badge.badge-outline", { html: KF.icon("lock") + "Required" }) }),
      row("Associate .keyflow files", "Double-click a .keyflow file to open it in KeyFlow.", sw("fileAssociation"))),
    card(h("div.st-io", null,
      KF.btn("Import…", { icon: "import", onClick: () => KF.go("/import") }),
      KF.btn("Export all macros", { icon: "upload", onClick: () => { KF.download("keyflow-export.keyflow.json", JSON.stringify({ schemaVersion: 2, exportedAt: new Date().toISOString(), groups: D.groups, macros: D.macros }, null, 2), "application/json"); KF.toast({ type: "success", title: "Exported " + D.macros.length + " macros", description: "keyflow-export.keyflow.json" }); } }),
      KF.btn("Export for Keyboard Maestro", { icon: "keyboard", variant: "ghost", onClick: () => KF.toast({ title: "Keyboard Maestro export", description: "Mockup: writes a .kmmacros file with the supported actions." }) })))));

  /* ---- Telegram ---- */
  const tokenInput = h("input.input.input-mono", { type: "password", value: S.telegramBotToken || "", placeholder: "123456789:AA…", "aria-label": "Bot token", autocomplete: "off", spellcheck: "false" });
  const eye = KF.btn("", { icon: "eye", size: "sm", variant: "ghost", tip: "Show token", ariaLabel: "Show token" });
  eye.addEventListener("click", () => { const show = tokenInput.type === "password"; tokenInput.type = show ? "text" : "password"; eye.innerHTML = `<span class="btn-label">${KF.icon(show ? "eye-off" : "eye")}</span>`; eye.setAttribute("aria-label", show ? "Hide token" : "Show token"); eye.dataset.tip = show ? "Hide token" : "Show token"; });
  const tokenErr = h("div.field-error", { hidden: true });
  const chatInput = h("input.input.input-mono", { value: S.telegramChatId || "", placeholder: "-1001234567890", "aria-label": "Chat ID" });
  chatInput.addEventListener("change", () => { S.telegramChatId = chatInput.value.trim(); saved(); });
  const tgState = h("span.st-tg-state");
  const setTg = () => { tgState.innerHTML = S.telegramBotToken ? `<span class="dot dot-success"></span>Connected as <b>@keyflow_alex_bot</b>` : `<span class="dot"></span>Not connected`; };
  setTg();
  tokenInput.addEventListener("input", () => { tokenInput.removeAttribute("aria-invalid"); tokenErr.hidden = true; });
  const testBtn = KF.btn("Test connection", { icon: "send", size: "sm" });
  testBtn.addEventListener("click", () => {
    const v = tokenInput.value.trim();
    if (!/^\d{6,12}:[\w-]{30,}$/.test(v)) { tokenInput.setAttribute("aria-invalid", "true"); tokenErr.textContent = v ? "That doesn’t look like a bot token (digits, a colon, then 35 characters)." : "Paste the token from @BotFather first."; tokenErr.hidden = false; tokenInput.focus(); return; }
    testBtn.setLoading(true);
    setTimeout(() => { testBtn.setLoading(false); S.telegramBotToken = v; setTg(); KF.toast({ type: "success", title: "Telegram connected", description: "Test message sent to your chat." }); saved(); }, 900);
  });
  inner.appendChild(section("telegram", "Telegram", "Trigger macros from a bot and send results back.",
    card(
      h("div.st-row.is-stack", null,
        h("div.st-row-text", null, h("div.st-row-label", null, "Bot token"), h("div.st-row-hint", null, "Stored encrypted with Windows DPAPI. Never leaves this PC.")),
        h("div.st-token", null, h("div.input-wrap.grow", null, tokenInput, h("div.input-trail", null, eye)), testBtn), tokenErr),
      row("Chat ID", "Messages from other chats are ignored.", h("div.st-chat", null, chatInput)),
      h("div.st-row", null, tgState)),
    card(h("details.st-help", null,
      h("summary", null, KF.iconEl("chevron-right", { size: 14 }), "Getting your bot token and chat ID"),
      h("ol", null,
        h("li", null, "Open Telegram and message ", h("code.inline", null, "@BotFather"), ", send ", h("code.inline", null, "/newbot"), " and follow the steps."),
        h("li", null, "Copy the token it replies with and paste it above."),
        h("li", null, "Send any message to your new bot, then open ", h("code.inline", null, "api.telegram.org/bot<token>/getUpdates"), " to read the chat id."),
        h("li", null, "Paste the chat id and press Test connection."))))));

  /* ---- About ---- */
  const updBtn = KF.btn("Check for updates", { icon: "refresh", size: "sm" });
  updBtn.addEventListener("click", () => { updBtn.setLoading(true); setTimeout(() => { updBtn.setLoading(false); KF.toast({ type: "success", title: "You’re up to date", description: `KeyFlow ${E.version} is the latest version.` }); }, 900); });
  inner.appendChild(section("about", "About", null,
    card(h("div.st-about", null,
      h("span.st-about-logo", { html: KF.logo({ size: 56, decorative: true }) }),
      h("div.st-about-text", null,
        h("div.st-about-name", null, "KeyFlow"),
        h("div.t-sm.t-muted", null, `Version ${E.version} · ${E.runtime} · ${E.engine}`),
        h("div.st-about-actions", null, updBtn,
          KF.btn("Replay start animation", { icon: "sparkles", size: "sm", variant: "ghost", onClick: () => KF.go("/loading?replay=1") }),
          KF.btn("Source on GitHub", { icon: "external-link", size: "sm", variant: "ghost", onClick: () => KF.toast({ title: "Opens github.com/xypep/keyflow", description: "Mockup: links open in your browser." }) }))))),
    card(h("dl.st-facts", null, [["Data", appdata], ["Schema", "v2"], ["Actions", KF.actions.length + " types in " + KF.categories.length + " categories"], ["Licence", "MIT · third-party notices in About → Licences"]].map(([a, b]) => h("div", null, h("dt", null, a), h("dd", null, b)))))));

  /* ---- section nav + scroll spy ---- */
  const links = SECTIONS.map(([id, label, icon], i) => {
    const a = h("a.st-nav-item", { href: "#/settings?s=" + id, dataset: { s: id }, tabindex: i === 0 ? "0" : "-1" }, KF.iconEl(icon, { size: 14 }), h("span", null, label));
    a.addEventListener("click", (e) => { e.preventDefault(); go(id, true); });
    a.addEventListener("keydown", (e) => {
      const j = e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? SECTIONS.length - 1 : null;
      if (j == null || j < 0 || j >= SECTIONS.length) return;
      e.preventDefault(); links[j].focus(); go(SECTIONS[j][0], false);
    });
    return a;
  });
  links.forEach((l) => nav.appendChild(l));
  function setCurrent(id) { links.forEach((l) => { const on = l.dataset.s === id; on ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current"); l.tabIndex = on ? 0 : -1; }); }
  let lock = false;
  function go(id, focus) {
    const t = inner.querySelector("#st-" + id);
    if (!t) return;
    lock = true; setCurrent(id);
    main.scrollTo({ top: t.offsetTop - 16, behavior: "instant" });
    if (focus) t.focus({ preventScroll: true });
    setTimeout(() => (lock = false), 60);
  }
  main.addEventListener("scroll", () => {
    if (lock) return;
    const y = main.scrollTop + 80;
    let cur = SECTIONS[0][0];
    SECTIONS.forEach(([id]) => { const s = inner.querySelector("#st-" + id); if (s && s.offsetTop <= y) cur = id; });
    if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) cur = SECTIONS[SECTIONS.length - 1][0];
    setCurrent(cur);
  }, { passive: true });
  setCurrent(SECTIONS[0][0]);
  if (query.s) requestAnimationFrame(() => go(query.s, false));

  function resetAll() {
    KF.confirm({ title: "Reset all settings?", description: "Theme, engine and import options go back to their defaults. Macros are not touched.", confirmLabel: "Reset" }).then((ok) => {
      if (!ok) return;
      Object.assign(S, { autoLaunch: true, minimizeToTray: true, closeToTray: true, actionDelayMs: 0, defaultShell: "powershell", recorderIgnoreMouseMoves: true, snapshotsKeep: 50, jsEngine: "rquickjs", language: "English", reduceMotion: false, density: "comfortable", trashKeyflowAfterImport: true, devToolsOpen: false, notifyOnError: true, hotkeysEnabled: true, trashOnlyDownloads: false, fileAssociation: true });
      D.importPreview.trashAfterImport = true;
      KF.state.appHotkeys = null;
      applyDensity(S.density); applyReduceMotion(false);
      KF.toast({ type: "success", title: "Settings reset" });
      KF.go("/settings");
    });
  }

  return () => { offs.forEach((f) => f()); clearTimeout(saveT); };
}, { title: "Settings", nav: "/settings" });
