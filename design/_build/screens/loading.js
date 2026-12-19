/* ==========================================================================
   #/loading: the start animation (seen once per launch, so it may be expressive)
   Timeline (ms from route render, motion on):
     0     background glow + dot grid fade in (600)
     60    logo edge rises 10px → 0 (420, ease-out)
     200   key face drops onto the edge, dips 1.6px, settles (380), shadow tightens
     460   ember flame grows from its base, scaleY 0.25 → 1.05 → 1 (520)
     640   flame core ignites (360) · wordmark letters de-blur, 28ms stagger
     760   checklist: one row every ~120–190ms of "work" + 56ms gap, max 3 rows visible;
           rows slide up (300, --ease-drawer); each tick = fill pop (240) + check draw (200)
    ≈2060  "Ready" · hold 260
    ≈2320  hand-off: UI fades (180), logo flies to the title-bar mark (480, --ease-in-out),
           dashboard + sidebar fade/rise in underneath → total ≈ 2.8 s
   Skip: click → short hand-off (320) · any key → instant (no animation from the keyboard).
   Reduced motion: no movement; rows cross-fade, logo static, hand-off is a fade.
   ========================================================================== */
const h = KF.h;
const SVGNS = "http://www.w3.org/2000/svg";
const ROW_H = 30;
const VISIBLE = 3;
const WORK = { engine: 150, store: 190, hooks: 130, watchers: 170, timers: 110, ocr: 120, nn: 180, ready: 0 };
const GAP = 56;
const T_LIST = 760;
const HOLD = 260;
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const ROW_OPACITY = [1, 0.5, 0.2];

KF.route("/loading", (view, params, query) => {
  const replay = query.replay === "1";
  // Opened again without ?replay (e.g. history): the app is already running.
  // (The shell may render this route twice on first load: hash set + hashchange; that just restarts it.)
  if (!replay && KF.state.kfLoadingDone) { KF.go("/dashboard", { replace: true }); return; }

  const reduced = KF.reducedMotion();
  const steps = KF.data.engine.startupSteps;
  const timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  let handing = false, done = 0, rows = [];

  // The title-bar mark is the logo's landing spot: hide it while we play.
  const brand = document.getElementById("brand-logo");
  if (brand) brand.style.opacity = "0";
  const restoreBrand = () => { if (brand) brand.style.opacity = ""; };

  const root = KF.screen("loading", view);
  root.classList.add(reduced ? "is-reduced" : "is-motion");

  const glow = h("div.ld-glow", { "aria-hidden": "true" });
  const grid = h("div.ld-grid", { "aria-hidden": "true" });
  const shadow = h("div.ld-shadow", { "aria-hidden": "true" });
  const logoWrap = h("div.ld-logo", { html: KF.logo({ size: 88, variant: KF.theme.resolved(), decorative: true }) });
  const word = h("h1.ld-word", { "aria-label": "KeyFlow" }, "KeyFlow".split("").map((c, i) => h("span", { "aria-hidden": "true", style: { "--i": i } }, c)));
  const ver = h("p.ld-ver", null, `Version ${KF.data.engine.version}`, h("span.ld-sep", { "aria-hidden": "true" }, "·"), KF.data.engine.runtime);
  const list = h("div.ld-list", { "aria-hidden": "true" });
  const bar = h("span");
  const progress = h("div.ld-progress", { "aria-hidden": "true" }, bar);
  const status = h("p.sr-only", { role: "status", "aria-live": "polite" }, "Starting KeyFlow");
  const hint = h("p.ld-hint", null, "Click or press any key to skip");

  root.append(grid, glow,
    h("div.ld-center", null, h("div.ld-mark", null, shadow, logoWrap), word, ver, list, progress),
    hint, status);

  /* ---- logo parts: group the face with its highlight, the edge with its rim ---- */
  let svg, parts;
  function prepLogo() {
    svg = logoWrap.querySelector("svg");
    const edge = svg.querySelector(".logo-edge"), face = svg.querySelector(".logo-face");
    const ge = document.createElementNS(SVGNS, "g"), gf = document.createElementNS(SVGNS, "g");
    ge.setAttribute("class", "ld-edge"); gf.setAttribute("class", "ld-face");
    edge.before(ge); ge.append(edge, ge.nextElementSibling);
    face.before(gf); gf.append(face, gf.nextElementSibling);
    parts = { edge: ge, face: gf, flame: svg.querySelector(".logo-flame"), core: svg.querySelector(".logo-core") };
    [parts.flame, parts.core].forEach((p) => { p.style.transformBox = "fill-box"; p.style.transformOrigin = "50% 100%"; });
  }
  prepLogo();

  /* ---- 1. logo resolves ---- */
  const anims = [];
  const anim = (el, kf, o) => { const a = el.animate(kf, Object.assign({ fill: "both", easing: EASE_OUT }, o)); anims.push(a); return a; };
  if (!reduced) {
    anim(glow, [{ opacity: 0, transform: "scale(0.85)" }, { opacity: 1, transform: "none" }], { duration: 900 });
    anim(grid, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
    anim(parts.edge, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 60 });
    anim(parts.face, [
      { opacity: 0, transform: "translateY(-11px)", easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
      { opacity: 1, transform: "translateY(1.6px)", offset: 0.55, easing: EASE_OUT },
      { opacity: 1, transform: "none" },
    ], { duration: 380, delay: 150 });
    anim(shadow, [{ opacity: 0, transform: "scaleX(0.55)" }, { opacity: 0.55, transform: "scaleX(0.8)", offset: 0.55 }, { opacity: 1, transform: "none" }], { duration: 420, delay: 150 });
    anim(parts.flame, [
      { opacity: 0, transform: "scale(0.7, 0.25)" },
      { opacity: 1, transform: "scale(1.02, 1.06)", offset: 0.62 },
      { opacity: 1, transform: "none" },
    ], { duration: 520, delay: 460 });
    anim(parts.core, [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: 640 });
    later(600, () => root.classList.add("is-word"));
    later(T_LIST - 40, () => root.classList.add("is-list"));
    later(1000, () => root.classList.add("is-hint"));
  } else {
    root.classList.add("is-word", "is-list", "is-hint");
  }

  /* ---- 2. checklist ---- */
  function checkSVG() {
    return `<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="ld-ring" cx="8" cy="8" r="6.75"/><circle class="ld-arc" cx="8" cy="8" r="6.75" pathLength="100"/><circle class="ld-fill" cx="8" cy="8" r="8"/><path class="ld-tick" d="M4.9 8.2l2.1 2.1 4.2-4.5" pathLength="10"/></svg>`;
  }
  function place() {
    const n = rows.length;
    rows.forEach((r, i) => {
      const d = n - 1 - i; // 0 = current (bottom)
      if (reduced) { r.style.transform = "none"; r.style.opacity = d === 0 ? 1 : 0; if (d > 0 && !r._gone) { r._gone = true; r.dataset.gone = "true"; setTimeout(() => r.remove(), 300); } return; }
      r.style.transform = `translateY(${(VISIBLE - 1 - Math.min(d, VISIBLE)) * ROW_H}px)`;
      r.style.opacity = d < VISIBLE ? ROW_OPACITY[d] : 0;
      if (d >= VISIBLE && !r._gone) { r._gone = true; setTimeout(() => r.remove(), 420); }
    });
  }
  function addRow(step) {
    const isReady = step.id === "ready";
    const r = h("div.ld-row", { dataset: { state: isReady ? "done" : "running", step: step.id } },
      h("span.ld-check", { html: checkSVG() }),
      h("span.ld-label", null, step.label),
      step.detail ? h("span.ld-detail", null, step.detail) : null);
    r.style.transform = reduced ? "none" : `translateY(${VISIBLE * ROW_H}px)`;
    r.style.opacity = "0";
    list.appendChild(r);
    r.getBoundingClientRect(); // commit start position so the slide is a transition (interruptible)
    rows.push(r);
    place();
    status.textContent = isReady ? "KeyFlow is ready" : step.label + "…";
    return r;
  }
  function tick(r) {
    r.dataset.state = "done";
    done++;
    bar.style.transform = `scaleX(${done / steps.length})`;
  }
  function runStep(i, t) {
    if (i >= steps.length) { later(t + HOLD, () => handoff("auto")); return; }
    const step = steps[i];
    later(t, () => {
      const r = addRow(step);
      if (step.id === "ready") { tick(r); root.classList.add("is-ready"); if (!reduced) pulseCore(); }
    });
    const work = WORK[step.id] != null ? WORK[step.id] : 140;
    if (step.id !== "ready") later(t + work, () => tick(rows[rows.length - 1]));
    runStep(i + 1, t + work + GAP);
  }
  function pulseCore() {
    anim(parts.core, [{ transform: "none", filter: "brightness(1)" }, { transform: "scale(1.12)", filter: "brightness(1.15)", offset: 0.4 }, { transform: "none", filter: "brightness(1)" }], { duration: 420, fill: "none" });
    anim(glow, [{ opacity: 1 }, { opacity: 1.0, transform: "scale(1.06)", offset: 0.4 }, { opacity: 1, transform: "none" }], { duration: 520, fill: "none" });
  }
  runStep(0, T_LIST);

  /* ---- 3. hand-off to the dashboard ---- */
  function handoff(mode) {
    if (handing) return;
    handing = true;
    KF.state.kfLoadingDone = true;
    timers.forEach(clearTimeout);
    detach();
    const instant = mode === "key";
    KF.state.kfHandoff = !instant;
    if (instant) { restoreBrand(); KF.go("/dashboard", { replace: true }); return; }
    if (reduced) {
      root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease", fill: "forwards" }).onfinish = () => { restoreBrand(); KF.go("/dashboard", { replace: true }); };
      return;
    }
    const quick = mode === "pointer";
    const fadeMs = quick ? 140 : 180;
    [word, ver, list, progress, hint, grid].forEach((el) => el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0, transform: "translateY(-4px)" }], { duration: fadeMs, easing: EASE_OUT, fill: "forwards" }));
    glow.animate([{ opacity: getComputedStyle(glow).opacity }, { opacity: 0 }], { duration: 300, easing: EASE_OUT, fill: "forwards" });
    shadow.animate([{ opacity: getComputedStyle(shadow).opacity }, { opacity: 0 }], { duration: 160, fill: "forwards" });

    const target = brand && brand.querySelector("svg");
    const from = svg.getBoundingClientRect();
    if (!target || !from.width) { restoreBrand(); KF.go("/dashboard", { replace: true }); return; }
    anims.forEach((a) => a.finish());
    const to = target.getBoundingClientRect();
    // Fly a copy above everything (the view clips, and it is about to be replaced).
    const ghost = svg.cloneNode(true);
    ghost.classList.add("ld-ghost");
    Object.assign(ghost.style, { position: "fixed", left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px", zIndex: 60, pointerEvents: "none", margin: 0 });
    document.body.appendChild(ghost);
    svg.style.visibility = "hidden";
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const s = to.width / from.width;
    const dur = quick ? 360 : 480;
    const fly = ghost.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }], { duration: dur, easing: EASE_IN_OUT, fill: "forwards" });
    // Swap the view underneath while the mark is in the air.
    setTimeout(() => KF.go("/dashboard", { replace: true }), Math.round(dur * 0.38));
    fly.onfinish = () => {
      restoreBrand();
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, fill: "forwards" }).onfinish = () => ghost.remove();
    };
  }

  /* ---- skip: any key (instant) or click (short hand-off) ---- */
  const armedAt = performance.now();
  const onKey = (e) => {
    if (["Shift", "Control", "Alt", "Meta"].includes(e.key) || performance.now() - armedAt < 200) return;
    handoff("key");
  };
  const onPointer = (e) => { if (e.button === 0 && performance.now() - armedAt > 200) handoff("pointer"); };
  document.addEventListener("keydown", onKey, true);
  root.addEventListener("pointerdown", onPointer);
  function detach() { document.removeEventListener("keydown", onKey, true); root.removeEventListener("pointerdown", onPointer); }

  // Theme switched mid-animation (Ctrl+Shift+L): redraw the mark in its final state.
  const offTheme = KF.on("theme", () => {
    anims.forEach((a) => a.cancel());
    logoWrap.innerHTML = KF.logo({ size: 88, variant: KF.theme.resolved(), decorative: true });
    prepLogo();
  });

  return () => {
    timers.forEach(clearTimeout);
    detach();
    offTheme();
    if (!handing) restoreBrand();
  };
}, { title: "Starting KeyFlow", layout: "full", nav: "/dashboard" });
