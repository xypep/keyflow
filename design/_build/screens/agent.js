/* #/agent: neural-network / RL agent editor.
   Graph canvas (typed nodes, ports, SVG edges, drag / pan / zoom), node palette
   (rail + flyout), property panel, training panel, screen-region capture preview
   and an agent toolbar driving a fake-but-alive DQN training simulation.
   Spec: NEURAL_NETWORK_AGENT_SPEC.md (sections 4, 5, 6, 11, Appendix B). */
const { h, esc } = KF;
const G = KF.data.agentGraph;
const SVGNS = "http://www.w3.org/2000/svg";
const sv = (tag, attrs) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs || {}) el.setAttribute(k, attrs[k]); return el; };
const rnd = Math.random;
const fmtN = (n) => KF.fmt && KF.fmt.num ? KF.fmt.num(n) : Number(n).toLocaleString("en-US");
const reduced = () => KF.reducedMotion() || document.documentElement.classList.contains("reduce-motion");

/* ---------------------------------------------------------------- constants */
const NODE_W = 172;
const PORT = {
  image: { label: "image", color: "var(--nn-input)" },
  float_arr: { label: "float[]", color: "var(--nn-training)" },
  float: { label: "float", color: "var(--nn-reward)" },
  int: { label: "int", color: "var(--cat-telegram)" },
  action: { label: "action", color: "var(--nn-action)" },
  config: { label: "config", color: "var(--gs-9)" },
  metrics: { label: "metrics", color: "var(--nn-monitor)" },
};
const HINT = {
  "image>float_arr": "Insert a Flatten node to turn an image into float[].",
  "float_arr>image": "A vector can't feed an image port. Connect before Flatten.",
  "float_arr>float": "Reduce the vector first, e.g. an Output Layer with size 1.",
  "float>float_arr": "Feed scalars through a Manual Input node to get float[].",
};
const TYPE_ICON = {
  screen_capture: "monitor", pixel_sampler: "target", ocr_reader: "text-cursor", manual_input: "pencil",
  normalize: "sliders", flatten: "layers", grayscale: "image", resize: "crop",
  dense_layer: "network", conv_layer: "layers", activation_fn: "activity", dropout_layer: "filter", output_layer: "brain",
  goal_node: "target", delta_reward: "star", binary_reward: "check-circle", custom_reward: "code",
  training_config: "gear", replay_buffer: "history", policy_node: "branch",
  action_space: "pointer", mouse_click: "mouse", mouse_move: "pointer", key_press: "keyboard",
  reward_chart: "chart", action_log: "list", loss_display: "activity", heatmap_overlay: "eye",
};
const OPT = {
  activation: [["relu", "ReLU"], ["leaky_relu", "Leaky ReLU"], ["tanh", "Tanh"], ["sigmoid", "Sigmoid"], ["softmax", "Softmax"], ["none", "None"]],
  optimizer: [["adam", "Adam"], ["sgd", "SGD"], ["rmsprop", "RMSprop"]],
  strategy: [["epsilon_greedy", "ε-greedy"], ["softmax", "Softmax"], ["greedy", "Greedy"]],
  init: [["he_normal", "He normal"], ["xavier", "Xavier"], ["zeros", "Zeros"]],
  norm: [["minmax", "Min–max"], ["zscore", "Z-score"], ["l2", "L2"]],
  interp: [["area", "Area"], ["bilinear", "Bilinear"], ["nearest", "Nearest"]],
  button: [["left", "Left"], ["right", "Right"], ["middle", "Middle"]],
  gray: [["luminance", "Luminance"], ["average", "Average"]],
};
const optLabel = (set, v) => { const o = OPT[set] && OPT[set].find((x) => x[0] === v); return o ? o[1] : String(v); };
const F = (k, label, type, def, extra) => Object.assign({ k, label, type, def }, extra || {});
const REGION = [F("x", "X", "int", 0, { unit: "px" }), F("y", "Y", "int", 0, { unit: "px" }), F("width", "Width", "int", 200, { unit: "px", min: 8 }), F("height", "Height", "int", 200, { unit: "px", min: 8 })];
const EPS = [F("epsilon_start", "ε start", "float", 1, { step: 0.05, min: 0, max: 1 }), F("epsilon_end", "ε end", "float", 0.1, { step: 0.01, min: 0, max: 1 }), F("epsilon_decay", "ε decay", "float", 0.995, { step: 0.001, min: 0.9, max: 1 })];
const SCHEMA = {
  screen_capture: [...REGION.map((f) => Object.assign({}, f, { def: f.k === "width" || f.k === "height" ? 400 : 0 })), F("interval_ms", "Interval", "int", 300, { unit: "ms", min: 16 })],
  pixel_sampler: [F("points", "Sample points", "int", 16, { min: 1, max: 256 })],
  ocr_reader: [...REGION, F("pattern", "Pattern", "text", "[0-9,.]+")],
  manual_input: [F("size", "Values", "int", 2, { min: 1 })],
  normalize: [F("method", "Method", "select", "minmax", { set: "norm" })],
  flatten: [],
  grayscale: [F("method", "Method", "select", "luminance", { set: "gray" })],
  resize: [F("width", "Width", "int", 84, { unit: "px", min: 8 }), F("height", "Height", "int", 84, { unit: "px", min: 8 }), F("interp", "Interpolation", "select", "area", { set: "interp" })],
  dense_layer: [F("neurons", "Neurons", "int", 128, { min: 1, max: 4096 }), F("activation", "Activation", "select", "relu", { set: "activation" }), F("init", "Initializer", "select", "he_normal", { set: "init" }), F("use_bias", "Use bias", "bool", true)],
  conv_layer: [F("filters", "Filters", "int", 32, { min: 1 }), F("kernel", "Kernel", "int", 3, { min: 1, max: 11 }), F("stride", "Stride", "int", 1, { min: 1 }), F("activation", "Activation", "select", "relu", { set: "activation" })],
  activation_fn: [F("activation", "Function", "select", "relu", { set: "activation" })],
  dropout_layer: [F("rate", "Rate", "float", 0.2, { step: 0.05, min: 0, max: 0.9 })],
  output_layer: [F("size", "Outputs", "int", 3, { min: 1, max: 64 }), F("activation", "Activation", "select", "none", { set: "activation" })],
  goal_node: [F("target", "Target", "float", 1000, { step: 10 })],
  delta_reward: [F("scale", "Scale", "float", 1, { step: 0.1 }), F("clip", "Clip at", "float", 10, { step: 1 })],
  binary_reward: [F("threshold", "Threshold", "float", 0.5, { step: 0.05 }), F("reward", "Reward", "float", 1, { step: 0.1 })],
  custom_reward: [F("expression", "Expression", "text", "delta * 0.01 - 0.001")],
  training_config: [F("lr", "Learning rate", "float", 0.001, { step: 0.0001, min: 0 }), F("gamma", "Discount γ", "float", 0.99, { step: 0.01, min: 0, max: 1 }), F("batch_size", "Batch size", "int", 32, { min: 1 }), F("optimizer", "Optimizer", "select", "adam", { set: "optimizer" }), ...EPS, F("action_cooldown_ms", "Action cooldown", "int", 100, { unit: "ms", min: 0 }), F("target_sync", "Target sync", "int", 1000, { unit: "steps", min: 1 })],
  replay_buffer: [F("capacity", "Capacity", "int", 10000, { min: 100, step: 1000 }), F("min_size", "Warm-up", "int", 1000, { min: 0, step: 100 }), F("prioritized", "Prioritized", "bool", false)],
  policy_node: [F("strategy", "Strategy", "select", "epsilon_greedy", { set: "strategy" }), ...EPS],
  action_space: [],
  mouse_click: [F("x", "X", "int", 200, { unit: "px" }), F("y", "Y", "int", 300, { unit: "px" }), F("button", "Button", "select", "left", { set: "button" })],
  mouse_move: [F("x", "X", "int", 200, { unit: "px" }), F("y", "Y", "int", 200, { unit: "px" })],
  key_press: [F("key", "Key", "text", "Space")],
  reward_chart: [F("window_size", "Window", "int", 100, { unit: "eps", min: 10 })],
  action_log: [F("max_rows", "Rows", "int", 50, { min: 5 })],
  loss_display: [F("smoothing", "Smoothing", "float", 0.9, { step: 0.05, min: 0, max: 0.99 })],
  heatmap_overlay: [F("opacity", "Opacity", "float", 0.5, { step: 0.05, min: 0, max: 1 })],
};
const NN_LAYERS = { dense_layer: 1, output_layer: 1, conv_layer: 1 };
const TRAINING_PRESETS = { batch: [16, 32, 64, 128] };

/* ------------------------------------------------- one-time graph preparation */
function fillDefaults(n) {
  (SCHEMA[n.type] || []).forEach((f) => { if (n.params[f.k] === undefined) n.params[f.k] = f.def; });
  if (n.type === "action_space" && !Array.isArray(n.params.actions)) n.params.actions = [];
  return n;
}
// Compact layout so the whole Cookie Clicker graph reads at ~90 % zoom in the canvas.
// Rows read left → right: observation, network + policy, reward + training.
const COOKIE_LAYOUT = { n1: [24, 24], n2: [228, 24], n3: [432, 24], n4: [636, 24], n5: [24, 160], n6: [228, 160], n7: [432, 160], n8: [636, 160], n10: [24, 324], n11: [228, 324], n12: [432, 324], n9: [636, 324], n14: [228, 440], n13: [432, 440] };
if (!G._agentPrepared) {
  G._agentPrepared = true;
  G.nodes.forEach((n) => { const p = COOKIE_LAYOUT[n.id]; if (p) n.position = { x: p[0], y: p[1] }; fillDefaults(n); });
  G.nodes.forEach((n) => { if (n.type === "action_space") n.params.actions = n.params.actions.map((a) => Object.assign({ id: KF.uid("act") }, a)); });
  G._cookie = JSON.parse(JSON.stringify({ nodes: G.nodes, edges: G.edges }));
}
const XOR_TEMPLATE = () => ({
  nodes: [
    { id: "x1", type: "manual_input", position: { x: 24, y: 60 }, params: { size: 2 } },
    { id: "x2", type: "dense_layer", position: { x: 228, y: 40 }, params: { neurons: 4, activation: "tanh" } },
    { id: "x3", type: "output_layer", position: { x: 432, y: 40 }, params: { size: 1, activation: "sigmoid" } },
    { id: "x4", type: "custom_reward", position: { x: 432, y: 220 }, params: { expression: "-(y - target)^2" } },
    { id: "x5", type: "training_config", position: { x: 228, y: 220 }, params: { lr: 0.05, gamma: 0, batch_size: 4, optimizer: "sgd", epsilon_start: 0, epsilon_end: 0, epsilon_decay: 1 } },
    { id: "x6", type: "goal_node", position: { x: 24, y: 220 }, params: { target: 0.01 } },
    { id: "x7", type: "loss_display", position: { x: 636, y: 60 }, params: {} },
  ].map(fillDefaults),
  edges: [{ id: "e-x1-x2", source: "x1", sourceHandle: "data", target: "x2", targetHandle: "input" }, { id: "e-x2-x3", source: "x2", sourceHandle: "output", target: "x3", targetHandle: "input" }],
});

/* ------------------------------------------------------------ module state */
const M = G.metrics;
const SIM = {
  status: G.status === "running" ? "paused" : G.status || "paused", // idle | compiling | running | paused
  timer: null, tickMs: 250, speed: 5, sps: 0, stepInEp: 120, epLen: 380, actionIdx: 0,
  cookies: 1284512, cps: 12.4, frames: 52310, autosave: true, stopAfter: 0,
  stream: { r: [], l: [] }, dom: null,
  weights: [
    { file: "cookie-clicker_ep148.keyflow-weights", ep: 148, at: Date.now() - 2 * 3600e3, size: 14.3, reward: 6.1 },
    { file: "cookie-clicker_ep120.keyflow-weights", ep: 120, at: Date.now() - 26 * 3600e3, size: 14.3, reward: 5.4 },
    { file: "cookie-clicker_ep60.keyflow-weights", ep: 60, at: Date.now() - 3 * 86400e3, size: 14.3, reward: 3.2 },
  ],
};
const UI = { selected: null, selectedEdge: null, tab: "node", pan: { x: 0, y: 0 }, zoom: 1, fitted: false, histKind: "reward" };
const CHART = { w: 132, h: 28, n: 36 };
function seedStream() {
  const r = G.rewardHistory.slice(-(CHART.n + 1)), l = G.lossHistory.slice(-(CHART.n + 1));
  SIM.stream.r = r.length ? r : []; SIM.stream.l = l.length ? l : [];
  SIM.dom = null;
}
if (!SIM.stream.r.length) seedStream();
M.reward = avg(G.rewardHistory.slice(-10));

function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; }
const node = (id) => G.nodes.find((n) => n.id === id);
const def = (type) => KF.nnDef(type) || { type, name: type, category: "processing", inputs: [], outputs: [] };
const slug = () => G.name.toLowerCase().replace(/ agent$/, "").replace(/[^a-z0-9]+/g, "-");
const trainingNode = () => G.nodes.find((n) => n.type === "training_config");
const policyNode = () => G.nodes.find((n) => n.type === "policy_node");
const epsCfg = () => (trainingNode() || policyNode() || { params: { epsilon_start: 1, epsilon_end: 0.1, epsilon_decay: 0.995 } }).params;
const rewardFn = (ep) => Math.log1p(ep / 16) * 3.1 - 0.8 + (rnd() - 0.5) * 1.8 * (0.45 + M.epsilon * 0.8);
const lossFn = (ep) => 0.9 * Math.exp(-ep / 40) + 0.028 + rnd() * 0.05;

/* --------------------------------------------------------- shapes & params */
function outShape(id, seen) {
  seen = seen || new Set();
  const n = node(id);
  if (!n || seen.has(id)) return null;
  seen.add(id);
  const e = G.edges.find((x) => x.target === id);
  const up = e ? outShape(e.source, seen) : null;
  const p = n.params;
  switch (n.type) {
    case "screen_capture": return [p.height, p.width, 3];
    case "grayscale": return up ? [up[0], up[1], 1] : null;
    case "resize": return [p.height, p.width, up ? up[2] || 1 : 1];
    case "flatten": case "normalize": return up ? [up.reduce((a, b) => a * b, 1)] : null;
    case "dense_layer": return [p.neurons];
    case "output_layer": return [p.size];
    case "dropout_layer": case "activation_fn": return up;
    case "pixel_sampler": return [p.points];
    case "manual_input": return [p.size];
    case "ocr_reader": return [1];
    default: return null;
  }
}
function paramCount(n) {
  if (n.type !== "dense_layer" && n.type !== "output_layer") return null;
  const e = G.edges.find((x) => x.target === n.id);
  const up = e ? outShape(e.source) : null;
  if (!up) return null;
  const inN = up.reduce((a, b) => a * b, 1);
  const out = n.type === "dense_layer" ? n.params.neurons : n.params.size;
  return inN * out + out;
}
const totalParams = () => G.nodes.reduce((s, n) => s + (paramCount(n) || 0), 0);
const fmtShape = (sh) => (sh ? "[" + sh.join(" × ") + "]" : "—");
const fmtParams = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + " M" : n >= 1e3 ? (n / 1e3).toFixed(1) + " k" : String(n));

function summary(n) {
  const p = n.params;
  switch (n.type) {
    case "screen_capture": return `${p.width}×${p.height} · ${p.interval_ms} ms`;
    case "pixel_sampler": return `${p.points} points`;
    case "ocr_reader": return `${p.width}×${p.height} at ${p.x}, ${p.y}`;
    case "manual_input": return `${p.size} values`;
    case "normalize": return optLabel("norm", p.method);
    case "flatten": { const sh = outShape(n.id); return sh ? `${fmtN(sh[0])} values` : "not connected"; }
    case "grayscale": return `1 channel · ${optLabel("gray", p.method).toLowerCase()}`;
    case "resize": return `${p.width}×${p.height} · ${optLabel("interp", p.interp).toLowerCase()}`;
    case "dense_layer": return `${p.neurons} units · ${optLabel("activation", p.activation)}`;
    case "conv_layer": return `${p.filters} × ${p.kernel}×${p.kernel} · s${p.stride}`;
    case "activation_fn": return optLabel("activation", p.activation);
    case "dropout_layer": return `rate ${p.rate}`;
    case "output_layer": return `${p.size} output${p.size === 1 ? "" : "s"} · ${optLabel("activation", p.activation)}`;
    case "goal_node": return `target ${p.target}`;
    case "delta_reward": return `Δ score × ${p.scale}`;
    case "binary_reward": return `> ${p.threshold} → ${p.reward}`;
    case "custom_reward": return p.expression;
    case "training_config": return `${optLabel("optimizer", p.optimizer)} · lr ${p.lr} · γ ${p.gamma}`;
    case "replay_buffer": return `${fmtN(p.capacity)} transitions`;
    case "policy_node": return `${optLabel("strategy", p.strategy)} · ε ${M.epsilon.toFixed(2)}`;
    case "action_space": return `${p.actions.length} action${p.actions.length === 1 ? "" : "s"}`;
    case "mouse_click": return `${optLabel("button", p.button)} at ${p.x}, ${p.y}`;
    case "mouse_move": return `to ${p.x}, ${p.y}`;
    case "key_press": return p.key;
    case "reward_chart": return `last ${p.window_size} episodes`;
    case "action_log": return `${p.max_rows} rows`;
    case "loss_display": return `smoothing ${p.smoothing}`;
    case "heatmap_overlay": return `opacity ${p.opacity}`;
    default: return "";
  }
}
const actionLabel = (a) => (a.type === "noop" ? "No-op" : a.type === "key_press" ? `Key ${a.key || "Space"}` : `${a.type === "mouse_move" ? "Move" : "Click"} ${a.x}, ${a.y}`);

/* ============================================================== the route */
KF.route("/agent", (view) => {
  const root = KF.screen("agent", view);
  const offs = [];
  const listen = (target, evt, fn, opts) => { target.addEventListener(evt, fn, opts); offs.push(() => target.removeEventListener(evt, fn, opts)); };

  /* ---------------- page head ---------------- */
  const subEl = h("span");
  const tplBtn = KF.btn("Templates", { icon: "template", iconRight: "chevron-down", size: "sm", variant: "ghost", onClick: () => openTemplates(tplBtn) });
  tplBtn.setAttribute("aria-haspopup", "menu");
  const head = KF.pageHead({ title: "Agent", icon: "network", sub: " ", actions: [tplBtn] });
  const subSlot = head.querySelector(".page-sub");
  subSlot.textContent = ""; subSlot.appendChild(subEl);
  root.appendChild(head);
  const refreshSub = () => { subEl.textContent = `${G.name} · ${G.nodes.length} nodes · ${G.edges.length} links · ${fmtParams(totalParams())} parameters`; };

  /* ---------------- agent toolbar ---------------- */
  const mainBtn = KF.tactile("Resume", { variant: "accent", size: "sm", icon: "play-solid", class: "ag-main", onClick: () => toggleTraining() });
  mainBtn.setAttribute("data-tip", "Start / pause training");
  mainBtn.setAttribute("data-tip-kbd", "Space");
  const resetBtn = KF.btn("Reset", { icon: "refresh", size: "sm", variant: "ghost", onClick: () => resetTraining(), tip: "Clear metrics, buffer and weights" });
  const statusEl = h("div.ag-status", { role: "status", "aria-live": "polite" });
  const stat = (key, label, tip, swatch) => {
    const val = h("span.ag-stat-val.t-num", { id: "ag-" + key });
    const el = h("div", { class: "ag-stat ag-stat-" + key, "data-tip": tip },
      h("span.ag-stat-label", null, swatch ? h("i", { class: "ag-swatch ag-swatch-" + swatch, "aria-hidden": "true" }) : null, label), val);
    return { el, val };
  };
  const S = {
    ep: stat("ep", "Episode", "Episodes completed"),
    step: stat("step", "Step", "Environment steps"),
    reward: stat("reward", "Reward", "Mean reward, last 10 episodes", "reward"),
    loss: stat("loss", "Loss", "Training loss (Huber)", "loss"),
    eps: stat("eps", "ε", "Exploration rate"),
    sps: stat("sps", "Steps/s", "Simulation throughput"),
  };
  // live chart (streams left on every tick; transform-only)
  const chartSvg = sv("svg", { class: "ag-live", width: CHART.w, height: CHART.h, viewBox: `0 0 ${CHART.w} ${CHART.h}`, "aria-hidden": "true" });
  const clipId = KF.uid("agclip"), gradId = KF.uid("aggrad");
  chartSvg.innerHTML = `<defs><clipPath id="${clipId}"><rect x="0" y="0" width="${CHART.w}" height="${CHART.h}"/></clipPath>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <line class="ag-live-base" x1="0" x2="${CHART.w}" y1="${CHART.h - 0.5}" y2="${CHART.h - 0.5}"/>
    <g clip-path="url(#${clipId})"><g class="ag-live-move"><path class="ag-live-area" fill="url(#${gradId})"/><path class="ag-live-loss"/><path class="ag-live-reward"/></g></g>`;
  const chartWrap = h("div.ag-live-wrap", { "data-tip": "Reward (bronze) and loss (grey), live", role: "img", "aria-label": "Live reward and loss chart" }, chartSvg, h("span.ag-live-empty", null, "No data yet"));
  const loadBtn = KF.btn("Load", { icon: "upload", size: "sm", onClick: () => loadWeights(), tip: "Load weights (.keyflow-weights)" });
  const saveBtn = KF.btn("Save weights", { icon: "save", size: "sm", onClick: () => saveWeights(), tip: "Save weights", kbd: "Ctrl+Shift+S" });
  const toolbar = h("div.toolbar.ag-bar", { role: "toolbar", "aria-label": "Training" },
    mainBtn, resetBtn, h("span.divider-v"), statusEl, h("span.divider-v"),
    h("div.ag-stats", null, S.ep.el, S.step.el, S.reward.el, S.loss.el, S.eps.el, S.sps.el), chartWrap,
    h("span.spacer.grow"), loadBtn, saveBtn);
  root.appendChild(toolbar);

  /* ---------------- body: rail | canvas | inspector ---------------- */
  const rail = h("nav.ag-rail", { "aria-label": "Node palette" });
  const canvas = h("div.ag-canvas", { tabindex: "0", role: "application", "aria-label": "Agent graph canvas. Drag to pan, wheel to zoom, plus and minus keys to zoom, 0 to fit." });
  const world = h("div.ag-world");
  // A large SVG offset by -OFF so edges keep hit-testing anywhere around the nodes.
  const OFF = 3000;
  const edgeSvg = sv("svg", { class: "ag-edges", width: OFF * 2, height: OFF * 2, style: `left:${-OFF}px;top:${-OFF}px`, "aria-label": "Connections" });
  const edgeRoot = sv("g", { transform: `translate(${OFF} ${OFF})` });
  const edgeLayer = sv("g", {}), tempPath = sv("path", { class: "ag-temp", d: "" });
  edgeRoot.append(edgeLayer, tempPath); edgeSvg.appendChild(edgeRoot);
  const nodeLayer = h("div.ag-nodes", { role: "group", "aria-label": "Nodes" });
  world.appendChild(nodeLayer); world.appendChild(edgeSvg); // nodes first in tab order; CSS stacks edges beneath
  const zoomLabel = h("button.ag-zoom-val.t-num", { type: "button", "data-tip": "Reset zoom to 100 %", onClick: () => setZoom(1, null, true) }, "100%");
  const zoomCtl = h("div.ag-zoom", { role: "group", "aria-label": "Zoom" },
    KF.btn("", { icon: "minus", size: "sm", variant: "ghost", tip: "Zoom out", kbd: "-", onClick: () => setZoom(UI.zoom / 1.2, null, true) }), zoomLabel,
    KF.btn("", { icon: "plus", size: "sm", variant: "ghost", tip: "Zoom in", kbd: "+", onClick: () => setZoom(UI.zoom * 1.2, null, true) }),
    h("span.ag-zoom-sep"), KF.btn("", { icon: "fit", size: "sm", variant: "ghost", tip: "Fit graph", kbd: "0", onClick: () => fitView(true) }));
  const legend = h("div.ag-legend", { "aria-label": "Port types" }, Object.keys(PORT).filter((k) => k !== "int").map((k) => h("span.ag-legend-item", null, h("i.ag-pdot", { style: { "--pc": PORT[k].color } }), PORT[k].label)));
  const hintEl = h("div.ag-hint", { role: "status", "aria-live": "polite" });
  canvas.append(world, legend, zoomCtl, hintEl);
  const flyout = h("div.ag-fly", { "data-state": "closed", role: "dialog", "aria-label": "Add node" });
  const inspector = h("aside.ag-insp", { "aria-label": "Inspector" });
  const editor = h("div.ag-editor", null, rail, h("div.ag-stage", null, canvas, flyout), inspector);
  root.appendChild(editor);

  /* ================================================================ palette */
  const railBtns = {};
  const searchRailBtn = h("button.ag-rail-btn", { type: "button", "data-tip": "Search nodes", "data-tip-side": "right", "data-tip-kbd": "Ctrl+F", "aria-label": "Search nodes", "aria-expanded": "false", onClick: () => openFly(null, true) }, KF.iconEl("search"));
  rail.appendChild(searchRailBtn);
  rail.appendChild(h("span.ag-rail-sep"));
  KF.nnCategories.forEach((c) => {
    const b = h("button.ag-rail-btn", { type: "button", "data-nn": c.id, "data-tip": c.label, "data-tip-side": "right", "aria-label": c.label + " nodes", "aria-expanded": "false", onClick: () => (FLY.open && FLY.cat === c.id ? closeFly() : openFly(c.id)) },
      h("span.ag-rail-ic", { html: KF.icon(c.icon) }));
    railBtns[c.id] = b;
    rail.appendChild(b);
  });
  const FLY = { open: false, cat: null, q: "", collapsed: {} };
  const flySearch = h("input.input.input-sm", { type: "search", placeholder: "Search 28 nodes…", "aria-label": "Search nodes", autocomplete: "off" });
  const flyList = h("div.ag-fly-list.scroll.scroll-y");
  flyout.append(
    h("div.ag-fly-head", null, h("div.input-wrap.grow", null, KF.iconEl("search"), flySearch), KF.btn("", { icon: "x", size: "sm", variant: "ghost", ariaLabel: "Close palette", onClick: () => closeFly(true) })),
    flyList,
    h("div.ag-fly-foot", null, "Drag onto the canvas, or press ", h("span.kbd", null, "Enter"), " to add"));
  flySearch.addEventListener("input", () => { FLY.q = flySearch.value.trim().toLowerCase(); renderFly(); });
  flySearch.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); const f = flyList.querySelector(".ag-pal-item"); f && f.focus(); }
    if (e.key === "Enter") { const f = flyList.querySelector(".ag-pal-item"); if (f) { e.preventDefault(); addNodeAtCenter(f.dataset.type); } }
  });
  flyout.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.stopPropagation(); closeFly(true); }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.target.classList.contains("ag-pal-item")) {
      e.preventDefault();
      const items = KF.$$(".ag-pal-item", flyList); const i = items.indexOf(e.target);
      const n = items[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (n) n.focus(); else if (e.key === "ArrowUp") flySearch.focus();
    }
  });
  function renderFly() {
    flyList.replaceChildren();
    let shown = 0;
    KF.nnCategories.forEach((c) => {
      const defs = KF.nnNodeDefs.filter((d) => d.category === c.id && (!FLY.q || d.name.toLowerCase().includes(FLY.q) || d.type.includes(FLY.q)));
      if (!defs.length) return;
      shown += defs.length;
      const open = FLY.q ? true : !FLY.collapsed[c.id];
      const items = h("div.ag-pal-items", { id: "agpal-" + c.id, hidden: !open });
      defs.forEach((d) => {
        const ports = h("span.ag-pal-ports", { "aria-hidden": "true" }, d.inputs.map((p) => h("i.ag-pdot", { style: { "--pc": PORT[p[2]].color } })), d.inputs.length && d.outputs.length ? h("span.ag-pal-arrow", { html: KF.icon("arrow-right", { size: 10 }) }) : null, d.outputs.map((p) => h("i.ag-pdot.is-on", { style: { "--pc": PORT[p[2]].color } })));
        const it = h("button.ag-pal-item", { type: "button", "data-type": d.type, "data-nn": d.category, "aria-label": `Add ${d.name}` },
          h("span.ag-pal-ic", { html: KF.icon(TYPE_ICON[d.type] || "dot") }), h("span.ag-pal-name", null, d.name), ports, h("span.ag-pal-grip", { html: KF.icon("grip", { size: 12 }) }));
        it.addEventListener("pointerdown", (e) => startPaletteDrag(e, d.type, it));
        it.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addNodeAtCenter(d.type); } });
        items.appendChild(it);
      });
      const hd = h("button.ag-pal-cat", { type: "button", "data-nn": c.id, "aria-expanded": String(open), "aria-controls": "agpal-" + c.id, onClick: () => { FLY.collapsed[c.id] = open; renderFly(); const b = flyList.querySelector(`.ag-pal-cat[data-nn="${c.id}"]`); b && b.focus(); } },
        h("span.ag-pal-chev", { html: KF.icon("chevron-right", { size: 12 }) }), h("i.ag-cat-sq"), c.label, h("span.ag-pal-count.t-num", null, String(defs.length)));
      flyList.append(h("div.ag-pal-sec", { "data-cat": c.id }, hd, items));
    });
    if (!shown) flyList.appendChild(h("div.ag-pal-empty", null, h("span.t-strong", null, "No nodes match"), h("span", null, `Nothing called “${FLY.q}”.`)));
  }
  function openFly(cat, focusSearch) {
    const kb = KF.lastInput() === "keyboard";
    FLY.cat = cat;
    FLY.q = ""; flySearch.value = "";
    if (cat) { FLY.collapsed = {}; KF.nnCategories.forEach((c) => (FLY.collapsed[c.id] = c.id !== cat)); }
    else FLY.collapsed = {};
    renderFly();
    Object.entries(railBtns).forEach(([id, b]) => b.setAttribute("aria-expanded", id === cat ? "true" : "false"));
    searchRailBtn.setAttribute("aria-expanded", String(!cat));
    const anchor = cat ? railBtns[cat] : searchRailBtn;
    const top = Math.max(8, Math.min(anchor.offsetTop - 8, editor.clientHeight - 420));
    flyout.style.top = top + "px";
    flyout.style.setProperty("--oy", (anchor.offsetTop - top + 14) + "px");
    flyout.toggleAttribute("data-instant", kb || reduced());
    FLY.open = true;
    flyout.dataset.state = "open";
    if (focusSearch || kb) requestAnimationFrame(() => { if (focusSearch) flySearch.focus(); else { const f = flyList.querySelector(".ag-pal-item"); f && f.focus(); } });
  }
  function closeFly(returnFocus) {
    if (!FLY.open) return;
    FLY.open = false;
    flyout.toggleAttribute("data-instant", KF.lastInput() === "keyboard");
    flyout.dataset.state = "closed";
    const b = FLY.cat ? railBtns[FLY.cat] : searchRailBtn;
    KF.$$(".ag-rail-btn", rail).forEach((x) => x.setAttribute("aria-expanded", "false"));
    if (returnFocus && b) b.focus();
  }
  listen(document, "pointerdown", (e) => { if (FLY.open && !flyout.contains(e.target) && !rail.contains(e.target) && !DRAG.palette) closeFly(false); }, true);

  /* ============================================================ view (pan/zoom) */
  function applyView(animate) {
    world.classList.toggle("is-animating", !!animate && !reduced() && KF.lastInput() !== "keyboard");
    world.style.transform = `translate(${UI.pan.x}px, ${UI.pan.y}px) scale(${UI.zoom})`;
    const g = 20 * UI.zoom;
    canvas.style.backgroundSize = `${g}px ${g}px`;
    canvas.style.backgroundPosition = `${UI.pan.x}px ${UI.pan.y}px`;
    zoomLabel.textContent = Math.round(UI.zoom * 100) + "%";
    if (animate) setTimeout(() => world.classList.remove("is-animating"), 260);
  }
  function setZoom(z, at, animate) {
    z = KF.clamp(z, 0.35, 1.8);
    const r = canvas.getBoundingClientRect();
    const cx = at ? at.x - r.left : r.width / 2, cy = at ? at.y - r.top : r.height / 2;
    const wx = (cx - UI.pan.x) / UI.zoom, wy = (cy - UI.pan.y) / UI.zoom;
    UI.zoom = z;
    UI.pan.x = cx - wx * z; UI.pan.y = cy - wy * z;
    applyView(animate);
  }
  function bounds() {
    if (!G.nodes.length) return { x: 0, y: 0, w: 400, h: 300 };
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    G.nodes.forEach((n) => { const el = nodeEls[n.id]; const hh = el ? el.offsetHeight : 90; x1 = Math.min(x1, n.position.x); y1 = Math.min(y1, n.position.y); x2 = Math.max(x2, n.position.x + NODE_W); y2 = Math.max(y2, n.position.y + hh); });
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function fitView(animate) {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const b = bounds(), pad = 40, padB = 56;
    const z = KF.clamp(Math.min((r.width - pad * 2) / b.w, (r.height - pad - padB) / b.h), 0.35, 1.1);
    UI.zoom = z;
    UI.pan.x = (r.width - b.w * z) / 2 - b.x * z;
    UI.pan.y = pad + (r.height - pad - padB - b.h * z) / 2 - b.y * z;
    applyView(animate);
  }
  const toWorld = (cx, cy) => { const r = canvas.getBoundingClientRect(); return { x: (cx - r.left - UI.pan.x) / UI.zoom, y: (cy - r.top - UI.pan.y) / UI.zoom }; };
  listen(canvas, "wheel", (e) => {
    e.preventDefault();
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) setZoom(UI.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), { x: e.clientX, y: e.clientY });
    else { UI.pan.x -= e.deltaX; applyView(); }
  }, { passive: false });

  /* ================================================================== nodes */
  const nodeEls = {};
  const portOffsets = {};
  function renderNode(n) {
    const d = def(n.type);
    const rows = Math.max(d.inputs.length, d.outputs.length);
    const portRows = h("div.ag-ports");
    for (let i = 0; i < rows; i++) {
      const pi = d.inputs[i], po = d.outputs[i];
      portRows.appendChild(h("div.ag-prow", null,
        pi ? h("span.ag-plabel.ag-plabel-in", null, h("span", { class: "ag-port ag-port-in", "data-port": pi[0], "data-ptype": pi[2], style: { "--pc": PORT[pi[2]].color }, "data-tip": `${pi[1]} · ${PORT[pi[2]].label}`, "data-tip-side": "left" }), pi[1]) : h("span"),
        po ? h("span.ag-plabel.ag-plabel-out", null, po[1], h("span", { class: "ag-port ag-port-out", "data-port": po[0], "data-ptype": po[2], style: { "--pc": PORT[po[2]].color }, "data-tip": `${po[1]} · ${PORT[po[2]].label}`, "data-tip-side": "right" })) : null));
    }
    const extra = [];
    if (NN_LAYERS[n.type]) {
      const count = n.type === "output_layer" ? KF.clamp(n.params.size, 1, 12) : 14;
      extra.push(h("div.ag-act", { "aria-hidden": "true" }, Array.from({ length: count }, () => h("i", null, h("b")))));
    }
    if (n.type === "action_space") {
      extra.push(h("div.ag-acts", null, n.params.actions.map((a, i) => h("div.ag-acts-row", { "data-i": i }, h("i.ag-acts-dot"), h("span.ag-acts-idx.t-num", null, "A" + i), h("span.t-trunc", null, actionLabel(a))))));
    }
    if (n.type === "reward_chart") extra.push(h("div.ag-spark", { "aria-hidden": "true" }));
    const live = n.type === "screen_capture" || n.type === "ocr_reader" ? h("span.ag-node-live", { "aria-hidden": "true" }, h("i.dot.dot-success")) : null;
    const el = h("div", {
      class: "ag-node", "data-nn": d.category, "data-id": n.id, "data-type": n.type, tabindex: "0", role: "button",
      "aria-pressed": String(UI.selected === n.id), "aria-label": `${d.name}, ${summary(n)}`,
      style: { transform: `translate(${n.position.x}px, ${n.position.y}px)` },
    },
      h("div.ag-node-head", null, h("span.ag-node-ic", { html: KF.icon(TYPE_ICON[n.type] || "dot") }), h("span.ag-node-name.t-trunc", null, n.label || d.name), live, h("span.ag-node-id.t-num", null, n.id)),
      rows ? portRows : null,
      h("div.ag-node-sum.t-trunc", null, summary(n)),
      extra);
    const old = nodeEls[n.id];
    if (old) old.replaceWith(el); else nodeLayer.appendChild(el);
    nodeEls[n.id] = el;
    measurePorts(n.id);
    if (n.type === "reward_chart") drawNodeSpark();
    return el;
  }
  function measurePorts(id) {
    const el = nodeEls[id];
    const map = { in: {}, out: {} };
    KF.$$(".ag-port", el).forEach((p) => {
      let x = p.offsetWidth / 2, y = p.offsetHeight / 2, c = p;
      while (c && c !== el) { x += c.offsetLeft; y += c.offsetTop; c = c.offsetParent; }
      map[p.classList.contains("ag-port-in") ? "in" : "out"][p.dataset.port] = { x, y };
    });
    portOffsets[id] = map;
  }
  function renderAllNodes() {
    nodeLayer.replaceChildren();
    Object.keys(nodeEls).forEach((k) => delete nodeEls[k]);
    G.nodes.forEach(renderNode);
    syncPortConnected();
  }
  function updateNodeText(n) {
    const el = nodeEls[n.id];
    if (!el) return;
    const s = el.querySelector(".ag-node-sum");
    if (s) s.textContent = summary(n);
    el.setAttribute("aria-label", `${def(n.type).name}, ${summary(n)}`);
  }
  function syncPortConnected() {
    KF.$$(".ag-port", nodeLayer).forEach((p) => {
      const id = p.closest(".ag-node").dataset.id;
      const on = p.classList.contains("ag-port-in") ? G.edges.some((e) => e.target === id && e.targetHandle === p.dataset.port) : G.edges.some((e) => e.source === id && e.sourceHandle === p.dataset.port);
      p.classList.toggle("is-on", on);
    });
  }

  /* ================================================================== edges */
  const edgeEls = {};
  const portPos = (id, dir, port) => { const n = node(id); const o = portOffsets[id] && portOffsets[id][dir][port]; if (!n || !o) return null; return { x: n.position.x + o.x, y: n.position.y + o.y }; };
  const curve = (a, b) => { const dx = Math.max(36, Math.abs(b.x - a.x) * 0.5); return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`; };
  // Forward links are bezier curves; links that run backwards or straight down
  // wrap around through the gap between the two nodes with rounded corners.
  function rounded(pts, r) {
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py] = pts[i - 1], [cx, cy] = pts[i], [nx, ny] = pts[i + 1];
      const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
      if (!l1 || !l2) continue;
      const r1 = Math.min(r, l1 / 2, l2 / 2);
      d += ` L${cx - ((cx - px) / l1) * r1},${cy - ((cy - py) / l1) * r1} Q${cx},${cy} ${cx + ((nx - cx) / l2) * r1},${cy + ((ny - cy) / l2) * r1}`;
    }
    const last = pts[pts.length - 1];
    return d + ` L${last[0]},${last[1]}`;
  }
  function edgePath(e, a, b) {
    if (b.x >= a.x + 6) return curve(a, b);
    const s = node(e.source), t = node(e.target);
    const sh = nodeEls[s.id] ? nodeEls[s.id].offsetHeight : 90, th = nodeEls[t.id] ? nodeEls[t.id].offsetHeight : 90;
    const sTop = s.position.y, sBot = sTop + sh, tTop = t.position.y, tBot = tTop + th;
    let mid;
    if (tTop >= sBot + 12) mid = (sBot + tTop) / 2;
    else if (sTop >= tBot + 12) mid = (tBot + sTop) / 2;
    else mid = Math.max(sBot, tBot) + 20;
    const ox = a.x + 16, ix = b.x - 16;
    return rounded([[a.x, a.y], [ox, a.y], [ox, mid], [ix, mid], [ix, b.y], [b.x, b.y]], 10);
  }
  function edgeType(e) { const d = def(node(e.source).type); const p = d.outputs.find((x) => x[0] === e.sourceHandle); return p ? p[2] : "float_arr"; }
  function renderEdge(e) {
    const a = portPos(e.source, "out", e.sourceHandle), b = portPos(e.target, "in", e.targetHandle);
    let g = edgeEls[e.id];
    if (!a || !b) { if (g) { g.remove(); delete edgeEls[e.id]; } return; }
    const d = edgePath(e, a, b);
    if (!g) {
      const t = edgeType(e);
      g = sv("g", { class: "ag-edge", "data-id": e.id, tabindex: "0", role: "button", style: `--pc:${PORT[t].color}` });
      g.setAttribute("aria-label", `Link ${def(node(e.source).type).name} to ${def(node(e.target).type).name}. Delete to remove.`);
      g.append(sv("path", { class: "ag-edge-hit" }), sv("path", { class: "ag-edge-line" }), sv("path", { class: "ag-edge-flow" }));
      edgeLayer.appendChild(g);
      edgeEls[e.id] = g;
    }
    g.classList.toggle("is-selected", UI.selectedEdge === e.id);
    g.querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
  }
  function renderEdges(onlyNode) {
    G.edges.forEach((e) => { if (!onlyNode || e.source === onlyNode || e.target === onlyNode) renderEdge(e); });
    Object.keys(edgeEls).forEach((id) => { if (!G.edges.find((e) => e.id === id)) { edgeEls[id].remove(); delete edgeEls[id]; } });
  }

  /* ============================================================== selection */
  function select(id, opts) {
    opts = opts || {};
    UI.selected = id; UI.selectedEdge = null;
    Object.entries(nodeEls).forEach(([k, el]) => el.setAttribute("aria-pressed", String(k === id)));
    Object.entries(edgeEls).forEach(([k, g]) => g.classList.remove("is-selected"));
    if (id && UI.tab !== "node" && !opts.keepTab) setTab("node"); else renderInspector();
  }
  function selectEdge(id) {
    UI.selectedEdge = id;
    Object.entries(edgeEls).forEach(([k, g]) => g.classList.toggle("is-selected", k === id));
    if (id) { UI.selected = null; Object.values(nodeEls).forEach((el) => el.setAttribute("aria-pressed", "false")); renderInspector(); }
  }
  function ensureVisible(n) {
    const r = canvas.getBoundingClientRect(), el = nodeEls[n.id];
    const x = n.position.x * UI.zoom + UI.pan.x, y = n.position.y * UI.zoom + UI.pan.y, w = NODE_W * UI.zoom, hh = (el ? el.offsetHeight : 90) * UI.zoom;
    let moved = false;
    if (x < 16) { UI.pan.x += 16 - x; moved = true; } else if (x + w > r.width - 16) { UI.pan.x -= x + w - r.width + 16; moved = true; }
    if (y < 16) { UI.pan.y += 16 - y; moved = true; } else if (y + hh > r.height - 56) { UI.pan.y -= y + hh - r.height + 56; moved = true; }
    if (moved) applyView(false);
  }

  /* ========================================================= pointer: canvas */
  const DRAG = { mode: null, palette: false };
  listen(canvas, "pointerdown", (e) => {
    if (DRAG.mode || (e.button !== 0 && e.button !== 1)) return; // multi-touch / extra buttons ignored
    if (e.target.closest(".ag-zoom, .ag-legend")) return;
    const outPort = e.target.closest(".ag-port-out");
    const inPort = e.target.closest(".ag-port-in");
    const nEl = e.target.closest(".ag-node");
    const eEl = e.target.closest(".ag-edge");
    canvas.setPointerCapture(e.pointerId);
    DRAG.start = { x: e.clientX, y: e.clientY }; DRAG.moved = false; DRAG.pid = e.pointerId;
    if (e.button === 1 || (!nEl && !eEl)) {
      e.preventDefault();
      DRAG.mode = "pan"; DRAG.pan0 = { x: UI.pan.x, y: UI.pan.y };
      canvas.classList.add("is-panning");
      if (e.button === 0) { select(null); selectEdge(null); renderInspector(); }
      return;
    }
    if (outPort || (inPort && G.edges.some((x) => x.target === nEl.dataset.id && x.targetHandle === inPort.dataset.port))) {
      e.preventDefault();
      let from;
      if (outPort) from = { id: nEl.dataset.id, port: outPort.dataset.port, type: outPort.dataset.ptype };
      else { // pick up an existing link from its input end
        const ex = G.edges.find((x) => x.target === nEl.dataset.id && x.targetHandle === inPort.dataset.port);
        G.edges = G.edges.filter((x) => x !== ex); renderEdges(); syncPortConnected();
        from = { id: ex.source, port: ex.sourceHandle, type: edgeType(ex), detached: ex };
      }
      DRAG.mode = "link"; DRAG.from = from;
      canvas.classList.add("is-linking");
      const a = portPos(from.id, "out", from.port);
      tempPath.setAttribute("d", curve(a, toWorld(e.clientX, e.clientY)));
      tempPath.style.setProperty("--pc", PORT[from.type].color);
      markTargets(from);
      return;
    }
    if (eEl) { selectEdge(eEl.dataset.id); eEl.focus({ preventScroll: true }); DRAG.mode = null; return; }
    if (nEl) {
      const id = nEl.dataset.id, n = node(id);
      if (UI.selected !== id) select(id);
      nEl.focus({ preventScroll: true });
      DRAG.mode = "node"; DRAG.id = id; DRAG.p0 = { x: n.position.x, y: n.position.y };
    }
  });
  listen(canvas, "pointermove", (e) => {
    if (!DRAG.mode || e.pointerId !== DRAG.pid) return;
    const dx = e.clientX - DRAG.start.x, dy = e.clientY - DRAG.start.y;
    if (!DRAG.moved && Math.hypot(dx, dy) < 3) return;
    DRAG.moved = true;
    if (DRAG.mode === "pan") { UI.pan.x = DRAG.pan0.x + dx; UI.pan.y = DRAG.pan0.y + dy; applyView(); }
    else if (DRAG.mode === "node") {
      const n = node(DRAG.id), el = nodeEls[DRAG.id];
      n.position.x = Math.round(DRAG.p0.x + dx / UI.zoom); n.position.y = Math.round(DRAG.p0.y + dy / UI.zoom);
      el.classList.add("is-dragging");
      el.style.transform = `translate(${n.position.x}px, ${n.position.y}px)`;
      renderEdges(DRAG.id);
    } else if (DRAG.mode === "link") {
      const a = portPos(DRAG.from.id, "out", DRAG.from.port);
      const tgt = linkTarget(e);
      let b = toWorld(e.clientX, e.clientY);
      KF.$$(".ag-port-in.is-hover", nodeLayer).forEach((p) => p.classList.remove("is-hover"));
      tempPath.classList.remove("is-bad");
      hint(null);
      if (tgt) {
        tgt.port.classList.add("is-hover");
        const pp = portPos(tgt.id, "in", tgt.port.dataset.port);
        if (pp) b = pp;
        if (!tgt.ok) { tempPath.classList.add("is-bad"); hint(tgt.why, true); }
      }
      tempPath.setAttribute("d", curve(a, b));
    }
  });
  const endDrag = (e) => {
    if (!DRAG.mode || (e && e.pointerId !== DRAG.pid)) return;
    if (DRAG.mode === "node") {
      const n = node(DRAG.id), el = nodeEls[DRAG.id];
      if (el) el.classList.remove("is-dragging");
      if (DRAG.moved) { n.position.x = Math.round(n.position.x / 4) * 4; n.position.y = Math.round(n.position.y / 4) * 4; el.style.transform = `translate(${n.position.x}px, ${n.position.y}px)`; renderEdges(DRAG.id); }
    } else if (DRAG.mode === "link") {
      const tgt = e && e.type === "pointerup" ? linkTarget(e) : null;
      tempPath.setAttribute("d", ""); tempPath.classList.remove("is-bad");
      canvas.classList.remove("is-linking");
      KF.$$(".ag-port-in", nodeLayer).forEach((p) => p.classList.remove("is-hover", "is-valid", "is-invalid"));
      hint(null);
      if (tgt && tgt.ok) connect(DRAG.from, tgt.id, tgt.port.dataset.port);
      else if (tgt && !tgt.ok) KF.toast({ title: "Can't connect these ports", description: tgt.why, type: "warning" });
      else if (DRAG.from.detached) {
        const gone = DRAG.from.detached;
        refreshSub(); renderInspector(); G.nodes.forEach(updateNodeText);
        KF.toast({ title: "Link removed", type: "info", duration: 4000, action: { label: "Undo", onClick: () => { G.edges.push(gone); renderEdges(); syncPortConnected(); refreshSub(); G.nodes.forEach(updateNodeText); } } });
      }
    } else if (DRAG.mode === "pan") canvas.classList.remove("is-panning");
    DRAG.mode = null;
  };
  listen(canvas, "pointerup", endDrag);
  listen(canvas, "pointercancel", endDrag);
  listen(canvas, "dblclick", (e) => {
    const nEl = e.target.closest(".ag-node");
    if (nEl && nEl.dataset.type === "reward_chart") { setTab("training"); return; }
    if (nEl && (nEl.dataset.type === "screen_capture" || nEl.dataset.type === "ocr_reader")) { setTab("observe"); return; }
    if (!nEl && !e.target.closest(".ag-edge, .ag-zoom")) openFly(null, true);
  });

  function linkTarget(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const port = el && el.closest && (el.closest(".ag-port-in") || (el.closest(".ag-plabel-in") && el.closest(".ag-plabel-in").querySelector(".ag-port-in")));
    if (!port) return null;
    const id = port.closest(".ag-node").dataset.id;
    const from = DRAG.from;
    if (id === from.id) return { id, port, ok: false, why: "A node can't feed itself." };
    const t = port.dataset.ptype;
    if (t !== from.type) return { id, port, ok: false, why: HINT[from.type + ">" + t] || `${PORT[from.type].label} can't connect to ${PORT[t].label}.` };
    return { id, port, ok: true };
  }
  function markTargets(from) {
    KF.$$(".ag-port-in", nodeLayer).forEach((p) => {
      const ok = p.dataset.ptype === from.type && p.closest(".ag-node").dataset.id !== from.id;
      p.classList.toggle("is-valid", ok); p.classList.toggle("is-invalid", !ok);
    });
  }
  function connect(from, toId, toPort) {
    const replaced = G.edges.find((x) => x.target === toId && x.targetHandle === toPort);
    G.edges = G.edges.filter((x) => x !== replaced);
    const e = { id: `e-${from.id}-${toId}-${KF.uid("l")}`, source: from.id, sourceHandle: from.port, target: toId, targetHandle: toPort };
    G.edges.push(e);
    renderEdges(); syncPortConnected(); refreshSub();
    G.nodes.forEach(updateNodeText);
    renderInspector();
    if (!reduced() && edgeEls[e.id]) edgeEls[e.id].querySelector(".ag-edge-line").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    hint(`Linked ${def(node(from.id).type).name} → ${def(node(toId).type).name}`);
  }
  let hintT = null;
  function hint(text, bad) {
    clearTimeout(hintT);
    if (!text) { hintEl.dataset.state = "closed"; return; }
    hintEl.textContent = text;
    hintEl.classList.toggle("is-bad", !!bad);
    hintEl.dataset.state = "open";
    if (!bad) hintT = setTimeout(() => (hintEl.dataset.state = "closed"), 1800);
  }

  /* =================================================== palette drag & add */
  function startPaletteDrag(e, type, item) {
    if (e.button !== 0 || DRAG.mode) return;
    const start = { x: e.clientX, y: e.clientY };
    let ghost = null;
    item.setPointerCapture(e.pointerId);
    const move = (ev) => {
      if (!ghost && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
      if (!ghost) {
        DRAG.palette = true;
        const d = def(type);
        ghost = h("div.ag-ghost", { "data-nn": d.category, "aria-hidden": "true" }, h("span.ag-node-ic", { html: KF.icon(TYPE_ICON[type] || "dot") }), d.name);
        root.appendChild(ghost);
        flyout.classList.add("is-dragging");
      }
      ghost.style.transform = `translate(${ev.clientX + 10}px, ${ev.clientY + 8}px)`;
      const r = canvas.getBoundingClientRect();
      const over = ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom && !flyout.contains(document.elementFromPoint(ev.clientX, ev.clientY));
      ghost.classList.toggle("is-over", over);
      canvas.classList.toggle("is-drop", over);
    };
    const up = (ev) => {
      item.removeEventListener("pointermove", move); item.removeEventListener("pointerup", up); item.removeEventListener("pointercancel", up);
      if (!ghost) { if (ev.type === "pointerup") addNodeAtCenter(type); return; }
      const over = ghost.classList.contains("is-over") && ev.type === "pointerup";
      ghost.remove(); canvas.classList.remove("is-drop"); flyout.classList.remove("is-dragging");
      DRAG.palette = false;
      if (over) { const w = toWorld(ev.clientX, ev.clientY); addNode(type, { x: w.x - 24, y: w.y - 14 }); closeFly(false); }
    };
    item.addEventListener("pointermove", move); item.addEventListener("pointerup", up); item.addEventListener("pointercancel", up);
  }
  function freeSpot(x, y) {
    let tries = 0;
    while (tries++ < 20 && G.nodes.some((n) => Math.abs(n.position.x - x) < 40 && Math.abs(n.position.y - y) < 40)) { x += 24; y += 24; }
    return { x, y };
  }
  function addNodeAtCenter(type) {
    const r = canvas.getBoundingClientRect();
    const w = toWorld(r.left + r.width / 2, r.top + r.height / 2);
    addNode(type, freeSpot(Math.round(w.x - NODE_W / 2), Math.round(w.y - 40)));
    if (KF.lastInput() === "keyboard") closeFly(false);
  }
  function addNode(type, pos) {
    const d = def(type);
    let i = G.nodes.length + 1; while (node("n" + i)) i++;
    const n = fillDefaults({ id: "n" + i, type, position: { x: Math.round(pos.x / 4) * 4, y: Math.round(pos.y / 4) * 4 }, params: {} });
    if (type === "action_space") n.params.actions = [{ id: KF.uid("act"), type: "mouse_click", x: 200, y: 300, button: "left" }, { id: KF.uid("act"), type: "noop" }];
    G.nodes.push(n);
    const el = renderNode(n);
    syncPortConnected(); refreshSub();
    select(n.id);
    ensureVisible(n);
    if (KF.lastInput() !== "keyboard" && !reduced()) {
      const t = `translate(${n.position.x}px, ${n.position.y}px)`;
      el.animate([{ opacity: 0, transform: t + " scale(0.96)" }, { opacity: 1, transform: t }], { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    }
    el.focus({ preventScroll: true });
    hint(`${d.name} added`);
  }
  function deleteNode(id) {
    const n = node(id); if (!n) return;
    const idx = G.nodes.indexOf(n);
    const lost = G.edges.filter((e) => e.source === id || e.target === id);
    G.nodes.splice(idx, 1);
    G.edges = G.edges.filter((e) => !lost.includes(e));
    nodeEls[id].remove(); delete nodeEls[id];
    renderEdges(); syncPortConnected(); refreshSub();
    G.nodes.forEach(updateNodeText);
    select(null);
    canvas.focus({ preventScroll: true });
    KF.toast({ title: `${def(n.type).name} deleted`, description: lost.length ? `${lost.length} link${lost.length > 1 ? "s" : ""} removed with it.` : undefined, type: "info", duration: 5000,
      action: { label: "Undo", onClick: () => { G.nodes.splice(idx, 0, n); G.edges.push(...lost); renderNode(n); renderEdges(); syncPortConnected(); refreshSub(); G.nodes.forEach(updateNodeText); select(n.id); } } });
  }
  function duplicateNode(id) {
    const n = node(id); if (!n) return;
    const copy = JSON.parse(JSON.stringify(n.params));
    let i = G.nodes.length + 1; while (node("n" + i)) i++;
    const nn = { id: "n" + i, type: n.type, label: n.label, position: freeSpot(n.position.x + 24, n.position.y + 24), params: copy };
    G.nodes.push(nn); const el = renderNode(nn); syncPortConnected(); refreshSub(); select(nn.id); ensureVisible(nn); el.focus({ preventScroll: true });
    hint(`Duplicated ${def(n.type).name}`);
  }
  function deleteEdge(id) {
    const e = G.edges.find((x) => x.id === id); if (!e) return;
    G.edges = G.edges.filter((x) => x !== e);
    renderEdges(); syncPortConnected(); refreshSub(); G.nodes.forEach(updateNodeText);
    selectEdge(null); renderInspector(); canvas.focus({ preventScroll: true });
    KF.toast({ title: "Link removed", type: "info", duration: 4000, action: { label: "Undo", onClick: () => { G.edges.push(e); renderEdges(); syncPortConnected(); refreshSub(); G.nodes.forEach(updateNodeText); } } });
  }

  /* ======================================================= keyboard: canvas */
  listen(canvas, "keydown", (e) => {
    const nEl = e.target.closest && e.target.closest(".ag-node");
    const eEl = e.target.closest && e.target.closest(".ag-edge");
    if (nEl) {
      const n = node(nEl.dataset.id);
      const step = e.shiftKey ? 32 : 8;
      const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (mv) { e.preventDefault(); n.position.x += mv[0]; n.position.y += mv[1]; nEl.style.transform = `translate(${n.position.x}px, ${n.position.y}px)`; renderEdges(n.id); ensureVisible(n); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteNode(n.id); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); duplicateNode(n.id); return; }
      if (e.key === "Escape") { e.preventDefault(); select(null); canvas.focus({ preventScroll: true }); return; }
      if (e.key === "Enter") { e.preventDefault(); const f = inspector.querySelector("input, .btn, button"); f && f.focus(); return; }
      if (e.key === "Tab") return;
    }
    if (eEl) {
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteEdge(eEl.dataset.id); return; }
      if (e.key === "Escape") { e.preventDefault(); selectEdge(null); canvas.focus({ preventScroll: true }); return; }
    }
    if (e.target === canvas) {
      const pan = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
      if (pan) { e.preventDefault(); UI.pan.x += pan[0]; UI.pan.y += pan[1]; applyView(); return; }
      if (e.key === "Escape") { select(null); selectEdge(null); renderInspector(); }
    }
    if (!e.ctrlKey && !e.metaKey && (e.key === "+" || e.key === "=")) { e.preventDefault(); setZoom(UI.zoom * 1.2); }
    if (!e.ctrlKey && !e.metaKey && (e.key === "-" || e.key === "_")) { e.preventDefault(); setZoom(UI.zoom / 1.2); }
    if (!e.ctrlKey && !e.metaKey && e.key === "0") { e.preventDefault(); fitView(false); }
  });
  listen(canvas, "focusin", (e) => {
    const nEl = e.target.closest && e.target.closest(".ag-node");
    if (nEl && UI.selected !== nEl.dataset.id && !DRAG.mode) { select(nEl.dataset.id, { keepTab: KF.lastInput() !== "keyboard" ? false : true }); ensureVisible(node(nEl.dataset.id)); }
    const eEl = e.target.closest && e.target.closest(".ag-edge");
    if (eEl && UI.selectedEdge !== eEl.dataset.id) selectEdge(eEl.dataset.id);
  });

  /* ============================================================ inspector */
  const tabs = KF.tabs({ tabs: [{ value: "node", label: "Node" }, { value: "training", label: "Training" }, { value: "observe", label: "Observation" }], value: UI.tab, ariaLabel: "Inspector", onChange: (v) => { UI.tab = v; renderInspector(); } });
  const inspBody = h("div.ag-insp-body.scroll.scroll-y", { role: "tabpanel" });
  inspector.append(h("div.ag-insp-tabs", null, tabs), inspBody);
  function setTab(v) { UI.tab = v; tabs.setValue(v); renderInspector(); }
  let inspCleanup = null;
  function renderInspector() {
    if (inspCleanup) { inspCleanup(); inspCleanup = null; }
    const keepScroll = inspBody.dataset.tab === UI.tab ? inspBody.scrollTop : 0;
    inspBody.dataset.tab = UI.tab;
    inspBody.replaceChildren();
    if (UI.tab === "node") renderNodePanel();
    else if (UI.tab === "training") renderTrainingPanel();
    else renderObservePanel();
    inspBody.scrollTop = keepScroll;
  }
  const panel = (title, iconName, content, actions) => h("section.panel.ag-panel", null,
    h("div.panel-head", null, h("div.panel-title", { html: (iconName ? KF.icon(iconName) : "") + esc(title) }), actions ? h("div.panel-actions", null, actions) : null),
    content);
  function fieldControl(n, f, onChange) {
    const v = n.params[f.k];
    const changed = (val) => { n.params[f.k] = val; updateNodeText(n); refreshSub(); onChange && onChange(val); if (n.type === "screen_capture" || n.type === "ocr_reader") drawPreview(); };
    if (f.type === "select") return KF.select({ size: "sm", width: 124, value: v, ariaLabel: f.label, options: OPT[f.set].map((o) => ({ value: o[0], label: o[1] })), onChange: changed });
    if (f.type === "bool") return KF.switch({ size: "sm", checked: !!v, ariaLabel: f.label, onChange: changed });
    if (f.type === "text") { const i = h("input.input.input-sm.input-mono", { value: v, "aria-label": f.label, spellcheck: "false" }); i.addEventListener("input", () => changed(i.value)); return i; }
    const i = numInput(v, f, (num) => changed(num), f.label + (f.unit ? ` (${f.unit})` : ""));
    return f.unit ? h("div.ag-unit", null, i, h("span.ag-unit-s", null, f.unit)) : i;
  }
  /* Text input with inputmode instead of type=number: always shows "0.001" (no locale comma),
     ArrowUp/Down step (Shift ×10), invalid values flag aria-invalid and are not applied. */
  function numInput(value, f, onValid, label, cls) {
    const dec = f.type === "float" ? Math.max(0, ((String(f.step || 1).split(".")[1]) || "").length) : 0;
    const i = h("input", { class: "input input-sm t-num ag-num" + (cls ? " " + cls : ""), type: "text", inputmode: f.type === "float" ? "decimal" : "numeric", value: String(value), "aria-label": label, autocomplete: "off", spellcheck: "false" });
    const parse = () => { const t = i.value.trim().replace(",", "."); return f.type === "int" ? (/^-?\d+$/.test(t) ? parseInt(t, 10) : NaN) : (/^-?\d*\.?\d+$/.test(t) ? parseFloat(t) : NaN); };
    const ok = (num) => !isNaN(num) && (f.min == null || num >= f.min) && (f.max == null || num <= f.max);
    i.addEventListener("input", () => { const num = parse(); i.setAttribute("aria-invalid", String(!ok(num))); if (ok(num)) onValid(num); });
    i.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      let num = parse(); if (isNaN(num)) num = Number(value) || 0;
      num += (e.key === "ArrowUp" ? 1 : -1) * (f.step || 1) * (e.shiftKey ? 10 : 1);
      num = KF.clamp(+num.toFixed(Math.max(dec, 0)), f.min == null ? -Infinity : f.min, f.max == null ? Infinity : f.max);
      i.value = String(num); i.removeAttribute("aria-invalid"); value = num; onValid(num);
    });
    i.addEventListener("change", () => { const num = parse(); if (ok(num)) value = num; i.value = String(value); i.removeAttribute("aria-invalid"); });
    return i;
  }
  const frow = (label, control, hintText) => h("div.ag-frow", null, h("span.ag-flabel", { "data-tip": hintText || null }, label), control);
  function renderNodePanel() {
    if (UI.selectedEdge) {
      const e = G.edges.find((x) => x.id === UI.selectedEdge);
      if (e) {
        const t = edgeType(e);
        inspBody.append(panel("Link", "link", h("div.card.ag-card", null,
          frow("From", h("span.ag-fval", null, def(node(e.source).type).name, h("span.t-faint", null, " · " + e.sourceHandle))),
          frow("To", h("span.ag-fval", null, def(node(e.target).type).name, h("span.t-faint", null, " · " + e.targetHandle))),
          frow("Type", h("span.ag-ptype", null, h("i.ag-pdot.is-on", { style: { "--pc": PORT[t].color } }), PORT[t].label)),
          frow("Shape", h("span.ag-fval.t-num", null, fmtShape(outShape(e.source)))),
          h("div.ag-card-foot", null, KF.btn("Delete link", { size: "sm", variant: "danger", icon: "trash", onClick: () => deleteEdge(e.id) }), h("span.ag-kbd-hint", { html: KF.kbd("Delete") })))));
        return;
      }
    }
    const n = UI.selected && node(UI.selected);
    if (!n) {
      inspBody.append(h("div.ag-empty", null,
        KF.empty({ icon: "pointer", title: "No node selected", description: "Click a node to edit its layer sizes, activations and ports. Drag from an output port to link nodes.",
          actions: [KF.btn("Add node", { icon: "plus", size: "sm", onClick: () => openFly(null, true) })] }),
        h("div.ag-shortcuts", null,
          [["Space", "Start / pause"], ["Delete", "Remove selection"], ["Ctrl+D", "Duplicate"], ["Arrows", "Nudge node"], ["0", "Fit graph"], ["Ctrl+F", "Search nodes"]].map(([k, l]) =>
            h("div.ag-sc", null, h("span", null, l), h("span", { html: k === "Arrows" ? KF.kbd("←") + KF.kbd("→") : KF.kbd(k) }))))));
      return;
    }
    const d = def(n.type);
    const cat = KF.nnCategories.find((c) => c.id === d.category);
    const nameIn = h("input.ag-name-in", { value: n.label || d.name, "aria-label": "Node label", spellcheck: "false" });
    nameIn.addEventListener("input", () => { n.label = nameIn.value.trim() && nameIn.value.trim() !== d.name ? nameIn.value.trim() : undefined; const t = nodeEls[n.id].querySelector(".ag-node-name"); t.textContent = n.label || d.name; });
    nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); nodeEls[n.id].focus(); } });
    const headCard = h("div.ag-node-card", { "data-nn": d.category },
      h("span.ag-node-ic.ag-node-ic-lg", { html: KF.icon(TYPE_ICON[n.type] || "dot") }),
      h("div.ag-node-card-t", null, nameIn, h("div.ag-node-card-sub", null, h("span.t-mono", null, n.type), h("span.ag-dotsep"), h("span", null, cat ? cat.label : d.category), h("span.ag-dotsep"), h("span.t-mono", null, n.id))));
    inspBody.append(headCard);

    // parameters
    const fields = SCHEMA[n.type] || [];
    if (n.type === "action_space") inspBody.append(actionsPanel(n));
    else if (fields.length) {
      const card = h("div.card.ag-card");
      fields.forEach((f) => card.appendChild(frow(f.label, fieldControl(n, f, () => { if (NN_LAYERS[n.type]) { renderNode(n); renderEdges(n.id); renderRuntime(); G.nodes.forEach(updateNodeText); nodeEls[n.id].setAttribute("aria-pressed", "true"); } }))));
      if (SIM.status === "running" && (n.type === "training_config" || n.type === "policy_node")) card.appendChild(h("div.ag-card-note", { html: KF.icon("info", { size: 12 }) + "Applies from the next episode." }));
      inspBody.append(panel("Parameters", "sliders", card));
    } else inspBody.append(panel("Parameters", "sliders", h("div.card.ag-card.ag-card-quiet", null, h("p.ag-quiet", null, "This node has no settings. It converts its input shape: ", h("span.t-mono", null, fmtShape(outShape(n.id)))))));

    // ports
    const portCard = h("div.card.ag-card");
    const pr = (p, dir) => {
      const link = dir === "in" ? G.edges.find((e) => e.target === n.id && e.targetHandle === p[0]) : G.edges.filter((e) => e.source === n.id && e.sourceHandle === p[0]);
      const other = dir === "in" ? (link ? def(node(link.source).type).name : null) : link.length ? link.map((l) => def(node(l.target).type).name).join(", ") : null;
      return h("div.ag-prow-i", null, h("span.ag-pdir", { html: KF.icon(dir === "in" ? "arrow-right" : "arrow-right", { size: 12 }) }),
        h("span.ag-ptype", null, h("i", { class: "ag-pdot" + (other ? " is-on" : ""), style: { "--pc": PORT[p[2]].color } }), p[1], h("span.t-faint.t-mono", null, PORT[p[2]].label)),
        h("span.ag-plink.t-trunc", { class: other ? "" : "is-none" }, other || "not linked"));
    };
    if (!d.inputs.length && !d.outputs.length) portCard.appendChild(h("p.ag-quiet", null, "No ports. Action nodes are triggered by the Action Space."));
    if (d.inputs.length) { portCard.appendChild(h("div.ag-sub", null, "Inputs")); d.inputs.forEach((p) => portCard.appendChild(pr(p, "in"))); }
    if (d.outputs.length) { portCard.appendChild(h("div.ag-sub", null, "Outputs")); d.outputs.forEach((p) => portCard.appendChild(pr(p, "out"))); }
    inspBody.append(panel("Ports", "link", portCard));

    // runtime
    const rt = h("div.card.ag-card");
    function renderRuntime() {
      rt.replaceChildren(...[
        frow("Output shape", h("span.ag-fval.t-num", null, fmtShape(outShape(n.id)))),
        paramCount(n) != null ? frow("Parameters", h("span.ag-fval.t-num", null, fmtN(paramCount(n)))) : null,
        NN_LAYERS[n.type] ? frow("Mean activation", h("span.ag-fval.t-num", { id: "ag-meanact" }, SIM.status === "idle" ? "—" : (0.3 + rnd() * 0.2).toFixed(3))) : null].filter(Boolean));
    }
    renderRuntime();
    if (outShape(n.id) || NN_LAYERS[n.type]) inspBody.append(panel("Runtime", "gauge", rt));
    if (n.type === "screen_capture" || n.type === "ocr_reader") inspBody.append(h("div.ag-jump", null, KF.btn("Open capture preview", { size: "sm", icon: "eye", iconRight: "arrow-right", variant: "ghost", onClick: () => setTab("observe") })));

    inspBody.append(h("div.ag-node-actions", null,
      KF.btn("Duplicate", { size: "sm", icon: "copy", onClick: () => duplicateNode(n.id), tip: "Duplicate node", kbd: "Ctrl+D" }),
      KF.btn("Delete", { size: "sm", icon: "trash", variant: "danger", onClick: () => deleteNode(n.id), tip: "Delete node", kbd: "Delete" })));
  }
  function actionsPanel(n) {
    const card = h("div.card.ag-card");
    const draw = () => {
      card.replaceChildren();
      n.params.actions.forEach((a, i) => {
        const coords = a.type === "noop" ? h("span.t-faint", null, "does nothing") : h("span.ag-xy", null,
          ...["x", "y"].map((k) => numInput(a[k], { type: "int", min: 0, max: 2000 }, (v) => { a[k] = v; refreshActNode(); drawPreview(); if (obs && obs.place) obs.place(); }, `A${i} ${k}`, "ag-num-xs")));
        card.appendChild(h("div.ag-act-row", null, h("span.ag-acts-idx.t-num", null, "A" + i), h("span.ag-act-type", null, a.type === "noop" ? "No-op" : a.type === "key_press" ? "Key" : "Click"), coords,
          KF.btn("", { icon: "x", size: "sm", variant: "ghost", ariaLabel: `Remove action A${i}`, onClick: () => { n.params.actions.splice(i, 1); refreshActNode(); draw(); } })));
      });
      if (!n.params.actions.length) card.appendChild(h("p.ag-quiet", null, "No actions. The policy needs at least two."));
      const ol = G.nodes.find((x) => x.type === "output_layer");
      if (ol && ol.params.size !== n.params.actions.length) card.appendChild(h("div.ag-card-note.is-warn", { html: KF.icon("alert-triangle", { size: 12 }) + `Output Layer has ${ol.params.size} outputs for ${n.params.actions.length} actions.` }));
    };
    const refreshActNode = () => { renderNode(n); renderEdges(n.id); nodeEls[n.id].setAttribute("aria-pressed", "true"); refreshSub(); };
    draw();
    const add = KF.btn("Add", { size: "sm", variant: "ghost", icon: "plus", onClick: () => KF.menu(add, [
      { label: "Mouse click", icon: "mouse", onSelect: () => { n.params.actions.push({ id: KF.uid("act"), type: "mouse_click", x: 300, y: 260, button: "left" }); refreshActNode(); draw(); } },
      { label: "Key press", icon: "keyboard", onSelect: () => { n.params.actions.push({ id: KF.uid("act"), type: "key_press", key: "Space" }); refreshActNode(); draw(); } },
      { label: "No-op", icon: "circle", onSelect: () => { n.params.actions.push({ id: KF.uid("act"), type: "noop" }); refreshActNode(); draw(); } },
    ], { placement: "bottom-end" }) });
    return panel("Actions", "pointer", card, add);
  }

  /* -------- training panel -------- */
  let histSvgEl = null, histFoot = null;
  function renderTrainingPanel() {
    const tn = trainingNode();
    // live metrics
    const seg = KF.segmented({ size: "sm", value: UI.histKind, ariaLabel: "Metric", options: [{ value: "reward", label: "Reward" }, { value: "loss", label: "Loss" }, { value: "eps", label: "ε" }], onChange: (v) => { UI.histKind = v; drawHist(); } });
    histSvgEl = h("div.ag-hist", { role: "img" });
    histFoot = h("div.ag-hist-foot.t-num");
    inspBody.append(panel("Episodes", "chart", h("div.card.ag-card", null, h("div.ag-hist-head", null, seg), histSvgEl, histFoot)));
    drawHist();
    if (!tn) {
      inspBody.append(panel("Hyper-parameters", "sliders", h("div.card.ag-card", null, KF.empty({ icon: "gear", title: "No Training Config", description: "Add a Training Config node to set learning rate, γ and batch size.", actions: [KF.btn("Add Training Config", { size: "sm", icon: "plus", onClick: () => addNodeAtCenter("training_config") })] }))));
    } else {
      const p = tn.params;
      const card = h("div.card.ag-card");
      card.append(frow("Algorithm", h("span.badge.badge-accent", null, "DQN · double")));
      const S2 = SCHEMA.training_config;
      const fld = (k) => S2.find((f) => f.k === k);
      card.append(frow("Learning rate", fieldControl(tn, fld("lr")), "Step size of the optimizer"));
      card.append(frow("Discount γ", fieldControl(tn, fld("gamma")), "How much future reward counts"));
      const bs = KF.segmented({ size: "sm", value: TRAINING_PRESETS.batch.includes(p.batch_size) ? p.batch_size : 32, ariaLabel: "Batch size", options: TRAINING_PRESETS.batch.map((b) => ({ value: b, label: String(b) })), onChange: (v) => { p.batch_size = v; updateNodeText(tn); } });
      card.append(frow("Batch size", bs));
      card.append(frow("Optimizer", fieldControl(tn, fld("optimizer"))));
      card.append(h("div.ag-sub", null, "Exploration"));
      ["epsilon_start", "epsilon_end", "epsilon_decay"].forEach((k) => card.append(frow(fld(k).label, fieldControl(tn, fld(k)))));
      card.append(h("div.ag-sub", null, "Environment"));
      card.append(frow("Action cooldown", fieldControl(tn, fld("action_cooldown_ms"))));
      card.append(frow("Target sync", fieldControl(tn, fld("target_sync")), "Copy online → target network every N steps"));
      const rb = G.nodes.find((x) => x.type === "replay_buffer");
      if (rb) card.append(frow("Replay capacity", fieldControl(rb, SCHEMA.replay_buffer[0])));
      if (SIM.status === "running") card.append(h("div.ag-card-note", { html: KF.icon("info", { size: 12 }) + "Changes apply from the next episode." }));
      inspBody.append(panel("Hyper-parameters", "sliders", card, KF.btn("", { icon: "eye", size: "sm", variant: "ghost", tip: "Show node on canvas", onClick: () => { select(tn.id, { keepTab: true }); ensureVisible(tn); nodeEls[tn.id].focus({ preventScroll: true }); } })));
    }
    // run controls
    const speedVal = h("span.ag-fval.t-num", null, SIM.speed + " fps");
    const range = h("input.range", { type: "range", min: 1, max: 10, step: 1, value: SIM.speed, "aria-label": "Simulation speed", style: { "--fill": ((SIM.speed - 1) / 9) * 100 + "%" } });
    range.addEventListener("input", () => { SIM.speed = +range.value; range.style.setProperty("--fill", ((SIM.speed - 1) / 9) * 100 + "%"); speedVal.textContent = SIM.speed + " fps"; });
    const stopIn = numInput(SIM.stopAfter || 0, { type: "int", min: 0, step: 50 }, (v) => (SIM.stopAfter = v), "Stop after episodes (0 = never)");
    inspBody.append(panel("Run", "play", h("div.card.ag-card", null,
      h("div.ag-frow.ag-frow-stack", null, h("div.ag-frow-top", null, h("span.ag-flabel", null, "Speed"), speedVal), range),
      frow("Auto-save weights", KF.switch({ size: "sm", checked: SIM.autosave, ariaLabel: "Auto-save weights every 25 episodes", onChange: (v) => (SIM.autosave = v) }), "Every 25 episodes"),
      frow("Stop after", h("div.ag-unit", null, stopIn, h("span.ag-unit-s", null, "eps"))),
      h("div.ag-card-foot", null, h("span.t-faint", null, `${fmtParams(totalParams())} parameters · replay ${fmtN(Math.min(M.step, (G.nodes.find((x) => x.type === "replay_buffer") || { params: { capacity: 10000 } }).params.capacity))} filled`)))));
  }
  function drawHist() {
    if (!histSvgEl || !histSvgEl.isConnected) return;
    const kind = UI.histKind;
    const vals = (kind === "reward" ? G.rewardHistory : kind === "loss" ? G.lossHistory : G.epsilonHistory).slice(-120);
    const W = 236, H = 88;
    if (!vals.length) { histSvgEl.innerHTML = `<div class="ag-hist-empty">No episodes yet. Start training to fill this chart.</div>`; histFoot.textContent = ""; return; }
    const mn = kind === "eps" ? 0 : Math.min(...vals), mx = kind === "eps" ? 1 : Math.max(...vals);
    const y = (v) => H - 4 - ((v - mn) / (mx - mn || 1)) * (H - 10);
    const dx = W / Math.max(1, vals.length - 1);
    const pts = vals.map((v, i) => `${(i * dx).toFixed(1)},${y(v).toFixed(1)}`);
    // moving average for reward
    const ma = kind === "reward" ? vals.map((_, i) => avg(vals.slice(Math.max(0, i - 9), i + 1))) : null;
    const color = kind === "reward" ? "var(--accent)" : kind === "loss" ? "var(--text-3)" : "var(--nn-training)";
    histSvgEl.innerHTML = `<svg width="100%" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      ${[0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${W}" y1="${(H * f).toFixed(1)}" y2="${(H * f).toFixed(1)}" class="ag-grid-line"/>`).join("")}
      <polyline points="${pts.join(" ")}" fill="none" stroke="${color}" stroke-width="1" vector-effect="non-scaling-stroke" opacity="${ma ? 0.35 : 1}"/>
      ${ma ? `<polyline points="${ma.map((v, i) => `${(i * dx).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="1.75" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ""}
    </svg>`;
    histSvgEl.setAttribute("aria-label", `${kind} over the last ${vals.length} episodes`);
    const last = vals[vals.length - 1];
    histFoot.replaceChildren(h("span", null, `Last ${vals.length} episodes`), h("span.spacer.grow"),
      h("span", null, kind === "reward" ? `avg ${fmtSigned(avg(vals.slice(-10)))}` : kind === "loss" ? `now ${last.toFixed(4)}` : `ε ${last.toFixed(2)}`),
      h("span.t-faint", null, kind === "reward" ? ` · best ${fmtSigned(Math.max(...vals))}` : kind === "loss" ? ` · min ${Math.min(...vals).toFixed(4)}` : ""));
  }
  const fmtSigned = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2);

  /* -------- observation panel (screen-region capture preview) -------- */
  const SCR = { w: 640, h: 400 };
  let obs = null;
  function renderObservePanel() {
    const cap = G.nodes.find((n) => n.type === "screen_capture");
    const ocr = G.nodes.find((n) => n.type === "ocr_reader");
    if (!cap) {
      inspBody.append(panel("Screen region", "monitor", h("div.card.ag-card", null, KF.empty({ icon: "monitor", title: "No Screen Capture node", description: "The agent observes the screen through a Screen Capture node.", actions: [KF.btn("Add Screen Capture", { size: "sm", icon: "plus", onClick: () => addNodeAtCenter("screen_capture") })] }))));
      obs = null; return;
    }
    const frame = h("span.ag-frame.t-num");
    const live = h("span.badge.ag-live-badge", null, h("i.dot"), h("span", null, "Idle"));
    const screen = h("div.ag-screen", { "aria-label": "Captured window preview" });
    screen.innerHTML = sceneSVG();
    const region = h("div.ag-region", { tabindex: "0", role: "group", "aria-label": "Capture region. Arrow keys move, Shift + arrows resize.", "data-tip": "Drag to move · corner to resize" },
      h("span.ag-region-tag", null, "Capture"), h("span.ag-region-handle", { "aria-hidden": "true" }));
    const ocrBox = ocr ? h("div.ag-region.ag-region-ocr", { "aria-hidden": "true" }, h("span.ag-region-tag", null, "OCR")) : null;
    const targets = h("div.ag-targets", { "aria-hidden": "true" });
    screen.append(targets, region); if (ocrBox) screen.append(ocrBox);
    const fields = h("div.ag-xywh");
    const fieldEls = {};
    ["x", "y", "width", "height"].forEach((k) => {
      const i = numInput(cap.params[k], { type: "int", min: k === "width" || k === "height" ? 8 : 0, max: k === "x" || k === "width" ? SCR.w : SCR.h, step: 10 }, (v) => { cap.params[k] = v; clampRegion(cap); place(); updateNodeText(cap); drawPreview(); }, "Capture " + k);
      fieldEls[k] = i;
      fields.append(h("label.ag-xywh-f", null, h("span", null, { x: "X", y: "Y", width: "W", height: "H" }[k]), i));
    });
    const intervalSel = KF.segmented({ size: "sm", block: true, value: [100, 300, 500, 1000].includes(cap.params.interval_ms) ? cap.params.interval_ms : 300, ariaLabel: "Capture interval", options: [100, 300, 500, 1000].map((v) => ({ value: v, label: v + " ms" })), onChange: (v) => { cap.params.interval_ms = v; updateNodeText(cap); } });
    inspBody.append(panel("Screen region", "monitor", h("div.card.ag-card.ag-card-tight", null,
      h("div.ag-screen-head", null, h("span.ag-win", null, h("span.ag-win-ic", { html: KF.icon("cookie", { size: 12 }) }), "Cookie Clicker — Edge"), h("span.spacer.grow"), live),
      h("div.ag-screen-wrap", null, screen),
      fields,
      h("div.ag-frow.ag-frow-stack.ag-interval", null, h("span.ag-flabel", null, "Capture interval"), intervalSel),
      h("div.ag-card-foot", null, frame, h("span.spacer.grow"), KF.checkbox({ checked: UI.showTargets !== false, label: "Targets", onChange: (v) => { UI.showTargets = v; place(); } })))));
    const canvasEl = h("canvas.ag-input", { width: 84, height: 84, "aria-label": "Model input preview, 84 by 84 grayscale" });
    const ocrVal = h("span.ag-ocr-val.t-num"), ocrDelta = h("span.ag-ocr-delta.t-num");
    const resize = G.nodes.find((n) => n.type === "resize");
    inspBody.append(panel("Model input", "eye", h("div.card.ag-card.ag-card-tight", null,
      h("div.ag-input-row", null, h("div.ag-input-frame", null, canvasEl),
        h("div.ag-input-meta", null,
          h("div.ag-im", null, h("span.ag-im-l", null, "Tensor"), h("span.t-num", null, resize ? `${resize.params.width}×${resize.params.height}×1` : "—")),
          h("div.ag-im", null, h("span.ag-im-l", null, "Values"), h("span.t-num", null, fmtN(outShape((G.nodes.find((n) => n.type === "flatten") || {}).id) ? outShape(G.nodes.find((n) => n.type === "flatten").id)[0] : 0))),
          ocr ? h("div.ag-im", null, h("span.ag-im-l", null, "OCR score"), ocrVal) : null,
          ocr ? h("div.ag-im", null, h("span.ag-im-l", null, "Δ reward"), ocrDelta) : null)))));

    obs = { cap, ocr, screen, region, ocrBox, targets, fieldEls, frame, live, canvasEl, ocrVal, ocrDelta };
    // region drag / resize (pointer capture, clamped, damped at the edges)
    region.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      region.setPointerCapture(e.pointerId);
      const resizing = e.target.classList.contains("ag-region-handle");
      const sc = screen.getBoundingClientRect().width / SCR.w;
      const p0 = { x: cap.params.x, y: cap.params.y, w: cap.params.width, h: cap.params.height }, s0 = { x: e.clientX, y: e.clientY };
      region.classList.add("is-active");
      const mv = (ev) => {
        const dx = (ev.clientX - s0.x) / sc, dy = (ev.clientY - s0.y) / sc;
        if (resizing) { cap.params.width = Math.round(p0.w + dx); cap.params.height = Math.round(p0.h + dy); }
        else { cap.params.x = Math.round(p0.x + dx); cap.params.y = Math.round(p0.y + dy); }
        clampRegion(cap); place(); syncFields(); updateNodeText(cap); drawPreview();
      };
      const up = () => { region.classList.remove("is-active"); region.removeEventListener("pointermove", mv); region.removeEventListener("pointerup", up); region.removeEventListener("pointercancel", up); };
      region.addEventListener("pointermove", mv); region.addEventListener("pointerup", up); region.addEventListener("pointercancel", up);
    });
    region.addEventListener("keydown", (e) => {
      const st = 10; const d = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (!d) return;
      e.preventDefault();
      if (e.shiftKey) { cap.params.width += d[0]; cap.params.height += d[1]; } else { cap.params.x += d[0]; cap.params.y += d[1]; }
      clampRegion(cap); place(); syncFields(); updateNodeText(cap); drawPreview();
    });
    function syncFields() { ["x", "y", "width", "height"].forEach((k) => { if (document.activeElement !== fieldEls[k]) fieldEls[k].value = cap.params[k]; }); }
    function place() {
      const pct = (v, t) => (v / t) * 100 + "%";
      Object.assign(region.style, { left: pct(cap.params.x, SCR.w), top: pct(cap.params.y, SCR.h), width: pct(cap.params.width, SCR.w), height: pct(cap.params.height, SCR.h) });
      if (ocrBox) Object.assign(ocrBox.style, { left: pct(ocr.params.x, SCR.w), top: pct(ocr.params.y, SCR.h), width: pct(ocr.params.width, SCR.w), height: pct(ocr.params.height, SCR.h) });
      targets.replaceChildren();
      const as = G.nodes.find((n) => n.type === "action_space");
      if (as && UI.showTargets !== false) as.params.actions.forEach((a, i) => { if (a.x == null) return; targets.appendChild(h("span.ag-target", { "data-i": i, style: { left: pct(a.x, SCR.w), top: pct(a.y, SCR.h) } }, h("b", null, "A" + i))); });
    }
    obs.place = place;
    place(); updateObserve(); drawPreview();
  }
  function clampRegion(n) {
    const p = n.params;
    p.width = KF.clamp(p.width, 8, SCR.w); p.height = KF.clamp(p.height, 8, SCR.h);
    p.x = KF.clamp(p.x, 0, SCR.w - p.width); p.y = KF.clamp(p.y, 0, SCR.h - p.height);
  }
  function sceneSVG() {
    // Faux game window, drawn with tokens only (no raster assets).
    const store = ["Cursor", "Grandma", "Farm", "Mine", "Factory", "Bank"];
    return `<svg viewBox="0 0 ${SCR.w} ${SCR.h}" preserveAspectRatio="none" aria-hidden="true" class="ag-scene">
      <rect width="${SCR.w}" height="${SCR.h}" class="sc-bg"/>
      <rect x="440" y="0" width="200" height="${SCR.h}" class="sc-col"/>
      <text x="24" y="38" class="sc-score">1,284,512 cookies</text>
      <text x="24" y="60" class="sc-sub">per second: 12.4</text>
      <circle cx="210" cy="255" r="104" class="sc-glow"/>
      <circle cx="210" cy="255" r="88" class="sc-cookie"/>
      ${[[180, 220, 9], [238, 236, 7], [205, 290, 10], [250, 285, 6], [172, 268, 6], [222, 200, 5]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" class="sc-chip"/>`).join("")}
      <rect x="330" y="182" width="40" height="40" rx="8" class="sc-up"/>
      <text x="350" y="207" class="sc-up-t" text-anchor="middle">★</text>
      <text x="456" y="34" class="sc-h">Store</text>
      ${store.map((s, i) => `<rect x="452" y="${50 + i * 56}" width="176" height="46" rx="8" class="sc-item"/><text x="468" y="${78 + i * 56}" class="sc-item-t">${s}</text><text x="612" y="${78 + i * 56}" class="sc-item-n" text-anchor="end">${[24, 12, 8, 3, 1, 0][i]}</text>`).join("")}
    </svg>`;
  }
  function drawPreview() {
    if (!obs || !obs.canvasEl.isConnected) return;
    const ctx = obs.canvasEl.getContext("2d", { willReadFrequently: true });
    const cs = getComputedStyle(root);
    const col = (n) => cs.getPropertyValue(n).trim() || "#888";
    const p = obs.cap.params;
    const sx = 84 / p.width, sy = 84 / p.height;
    ctx.save();
    ctx.fillStyle = col("--gs-2"); ctx.fillRect(0, 0, 84, 84);
    ctx.setTransform(sx, 0, 0, sy, -p.x * sx, -p.y * sy);
    ctx.fillStyle = col("--gs-4"); ctx.fillRect(440, 0, 200, SCR.h);
    const jitter = SIM.status === "running" ? (rnd() - 0.5) * 4 : 0;
    ctx.fillStyle = col("--ac-5"); ctx.beginPath(); ctx.arc(210, 255, 104 + jitter, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col("--ac-9"); ctx.beginPath(); ctx.arc(210, 255, 88, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col("--ac-11"); [[180, 220, 9], [238, 236, 7], [205, 290, 10], [250, 285, 6], [172, 268, 6]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = col("--gs-11"); ctx.fillRect(24, 22, 180, 18); ctx.fillRect(24, 50, 110, 10);
    ctx.fillStyle = col("--ac-7"); ctx.fillRect(330, 182, 40, 40);
    ctx.fillStyle = col("--gs-1"); for (let i = 0; i < 6; i++) ctx.fillRect(452, 50 + i * 56, 176, 46);
    ctx.restore();
    // grayscale + a touch of sensor noise while running
    const img = ctx.getImageData(0, 0, 84, 84), d = img.data, noise = SIM.status === "running" ? 10 : 0;
    for (let i = 0; i < d.length; i += 4) { let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; if (noise) g += (rnd() - 0.5) * noise; d[i] = d[i + 1] = d[i + 2] = g; }
    ctx.putImageData(img, 0, 0);
  }
  function updateObserve(newFrame) {
    if (!obs || !obs.screen.isConnected) return;
    const running = SIM.status === "running";
    obs.live.className = "badge ag-live-badge" + (running ? " badge-success" : "");
    obs.live.replaceChildren(h("i", { class: "dot" + (running ? " dot-success dot-pulse" : SIM.status === "paused" ? " dot-warning" : "") }), h("span", null, running ? "Live" : SIM.status === "paused" ? "Paused" : "Idle"));
    obs.frame.textContent = `Frame ${fmtN(SIM.frames)} · ${obs.cap.params.interval_ms} ms`;
    if (obs.ocr) { obs.ocrVal.textContent = fmtN(Math.round(SIM.cookies)); obs.ocrDelta.textContent = (SIM.lastDelta >= 0 ? "+" : "") + (SIM.lastDelta || 0).toFixed(1); }
    const sc = obs.screen.querySelector(".sc-score"); if (sc) sc.textContent = fmtN(Math.round(SIM.cookies)) + " cookies";
    if (newFrame) {
      drawPreview();
      const t = obs.targets.querySelector(`.ag-target[data-i="${SIM.actionIdx}"]`);
      if (t && !reduced()) t.animate([{ transform: "translate(-50%, -50%) scale(0.85)", opacity: 0.6 }, { transform: "translate(-50%, -50%) scale(1)", opacity: 1 }], { duration: 220, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    }
  }

  /* ============================================================ simulation */
  function setStatus(s) {
    SIM.status = s;
    G.status = s === "running" ? "training" : s;
    const cfg = {
      idle: ["Idle", "", "Start training", "play-solid"],
      compiling: ["Compiling", "", "Compiling…", "loader"],
      running: ["Training", "dot-success dot-pulse", "Pause", "pause"],
      paused: ["Paused", "dot-warning", "Resume", "play-solid"],
    }[s];
    statusEl.replaceChildren(s === "compiling" ? h("span.spinner.ag-spin", { "aria-hidden": "true" }) : h("i", { class: "dot " + cfg[1] }), h("span", null, cfg[0]));
    statusEl.dataset.status = s;
    const face = mainBtn.querySelector(".tactile-face");
    const content = [KF.iconEl(cfg[3]), h("span", null, cfg[2])];
    face.replaceChildren(...content);
    if (KF.lastInput() !== "keyboard" && !reduced()) content.forEach((c) => c.animate([{ opacity: 0, filter: "blur(2px)" }, { opacity: 1, filter: "blur(0)" }], { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }));
    mainBtn.disabled = s === "compiling";
    mainBtn.setAttribute("aria-label", cfg[2] + " training");
    resetBtn.disabled = s === "compiling" || (s === "idle" && M.episode === 0);
    root.classList.toggle("is-running", s === "running");
    canvas.classList.toggle("is-running", s === "running");
    canvas.classList.toggle("is-trained", s !== "idle");
    if (s !== "running") SIM.sps = 0;
    updateStats(); updateObserve();
  }
  function toggleTraining() {
    if (SIM.status === "running") { pauseTraining(); return; }
    if (SIM.status === "paused") { resumeTraining(); return; }
    if (SIM.status === "idle") startTraining();
  }
  function validate() {
    const problems = [];
    const need = (t, msg) => { if (!G.nodes.some((n) => n.type === t)) problems.push(msg); };
    need("output_layer", "Add an Output Layer");
    need("policy_node", "Add a Policy node");
    need("action_space", "Add an Action Space");
    const ol = G.nodes.find((n) => n.type === "output_layer");
    if (ol && !G.edges.some((e) => e.target === ol.id)) problems.push("Link something into the Output Layer");
    const as = G.nodes.find((n) => n.type === "action_space");
    if (as && !G.edges.some((e) => e.target === as.id)) problems.push("Link the Policy to the Action Space");
    return problems;
  }
  function startTraining() {
    const problems = validate();
    if (problems.length) { KF.toast({ title: "Graph can't be compiled", description: problems.slice(0, 2).join(" · ") + (problems.length > 2 ? ` (+${problems.length - 2})` : ""), type: "error" }); return; }
    setStatus("compiling");
    // pipeline nodes acknowledge, one after the other (40 ms stagger)
    const order = G.nodes.slice().sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
    if (!reduced()) order.forEach((n, i) => { const el = nodeEls[n.id]; if (el) setTimeout(() => { el.classList.add("is-ok"); setTimeout(() => el.classList.remove("is-ok"), 520); }, i * 40); });
    const tc = epsCfg();
    if (M.episode === 0) M.epsilon = tc.epsilon_start;
    setTimeout(() => { if (SIM.status !== "compiling") return; setStatus("running"); startTimer(); KF.toast({ title: "Training started", description: `${G.nodes.length} nodes compiled · ${fmtParams(totalParams())} parameters`, type: "success", duration: 2600 }); }, 700 + order.length * 20);
  }
  function pauseTraining() { stopTimer(); setStatus("paused"); }
  function resumeTraining() { setStatus("running"); startTimer(); }
  async function resetTraining() {
    const ok = await KF.confirm({ title: "Reset training?", description: "Clears all metrics, the replay buffer and the learned weights. Saved weight files stay on disk.", confirmLabel: "Reset", danger: true });
    if (!ok) return;
    stopTimer();
    Object.assign(M, { episode: 0, step: 0, reward: 0, cumulative_reward: 0, loss: 0, epsilon: epsCfg().epsilon_start });
    G.rewardHistory = []; G.lossHistory = []; G.epsilonHistory = [];
    SIM.stream.r = []; SIM.stream.l = []; SIM.dom = null; SIM.stepInEp = 0; SIM.frames = 0;
    setStatus("idle");
    drawStream(false); drawHist(); drawNodeSpark(); updateActivations(true);
    KF.toast({ title: "Training reset", type: "info", duration: 2600 });
  }
  function startTimer() { stopTimer(); SIM.timer = setInterval(tick, SIM.tickMs); }
  function stopTimer() { if (SIM.timer) clearInterval(SIM.timer); SIM.timer = null; }
  function tick() {
    if (document.hidden) return;
    const target = SIM.speed * 36 + (rnd() - 0.5) * 18;
    SIM.sps = SIM.sps ? SIM.sps + (target - SIM.sps) * 0.35 : target * 0.6;
    const steps = SIM.sps * SIM.tickMs / 1000;
    M.step += Math.round(steps);
    SIM.stepInEp += steps;
    const capN = G.nodes.find((n) => n.type === "screen_capture");
    SIM.frames += Math.max(1, Math.round(SIM.tickMs / (capN ? capN.params.interval_ms : 300)));
    const r = rewardFn(M.episode), l = lossFn(M.episode);
    M.loss = l;
    SIM.stream.r.push(r); SIM.stream.l.push(l);
    while (SIM.stream.r.length > CHART.n + 1) SIM.stream.r.shift();
    while (SIM.stream.l.length > CHART.n + 1) SIM.stream.l.shift();
    // policy step: exploit mostly the cookie, explore with ε
    const as = G.nodes.find((n) => n.type === "action_space");
    const nA = as ? Math.max(1, as.params.actions.length) : 3;
    SIM.actionIdx = rnd() < M.epsilon ? Math.floor(rnd() * nA) : rnd() < 0.82 ? 0 : Math.min(1, nA - 1);
    const delta = SIM.actionIdx === 0 ? 1 + rnd() * 2 : SIM.actionIdx === 1 ? (rnd() < 0.3 ? 14 : -2) : 0;
    SIM.lastDelta = delta + SIM.cps * SIM.tickMs / 1000;
    SIM.cookies += SIM.lastDelta * (SIM.sps / 10);
    if (SIM.stepInEp >= SIM.epLen) {
      SIM.stepInEp -= SIM.epLen;
      M.episode++;
      const c = epsCfg();
      M.epsilon = Math.max(c.epsilon_end, M.epsilon * c.epsilon_decay);
      const epR = avg(SIM.stream.r.slice(-8));
      G.rewardHistory.push(+epR.toFixed(3)); G.lossHistory.push(+l.toFixed(4)); G.epsilonHistory.push(+M.epsilon.toFixed(3));
      [G.rewardHistory, G.lossHistory, G.epsilonHistory].forEach((a) => { while (a.length > 240) a.shift(); });
      M.cumulative_reward += epR;
      drawHist(); drawNodeSpark();
      const pn = policyNode(); if (pn) updateNodeText(pn);
      if (SIM.autosave && M.episode % 25 === 0) { SIM.weights.unshift({ file: `${slug()}_ep${M.episode}.keyflow-weights`, ep: M.episode, at: Date.now(), size: +(totalParams() * 4 / 1048576).toFixed(1), reward: +epR.toFixed(1), auto: true }); KF.toast({ title: "Weights auto-saved", description: `Episode ${M.episode}`, type: "info", icon: "save", duration: 2200 }); }
      if (SIM.stopAfter && M.episode >= SIM.stopAfter) { pauseTraining(); KF.toast({ title: `Stopped after ${SIM.stopAfter} episodes`, type: "success" }); }
    }
    M.reward = avg(G.rewardHistory.slice(-10).concat(SIM.stream.r.slice(-4)));
    updateStats(); drawStream(true); updateActivations(); updateObserve(true);
  }
  function updateStats() {
    S.ep.val.textContent = fmtN(M.episode);
    S.step.val.textContent = fmtN(M.step);
    S.reward.val.textContent = M.episode || G.rewardHistory.length ? fmtSigned(M.reward) : "—";
    S.loss.val.textContent = M.loss ? M.loss.toFixed(4) : "—";
    S.eps.val.textContent = M.epsilon.toFixed(2);
    S.sps.val.textContent = SIM.status === "running" ? String(Math.round(SIM.sps)) : "0";
    const pn = policyNode(); if (pn && SIM.status !== "running") updateNodeText(pn);
  }
  function drawStream(animate) {
    let r = SIM.stream.r, l = SIM.stream.l;
    chartWrap.classList.toggle("is-empty", r.length < 2);
    const move = chartSvg.querySelector(".ag-live-move");
    const [pr, pa, pl] = ["ag-live-reward", "ag-live-area", "ag-live-loss"].map((c) => chartSvg.querySelector("." + c));
    if (r.length < 2) { [pr, pa, pl].forEach((p) => p.setAttribute("d", "")); return; }
    const dx = CHART.w / (CHART.n - 1);
    const lerpDom = (key, arr) => {
      const mn = Math.min(...arr), mx = Math.max(...arr);
      if (!SIM.dom) SIM.dom = {};
      const d = SIM.dom[key];
      SIM.dom[key] = d && animate ? { mn: d.mn + (mn - d.mn) * 0.2, mx: d.mx + (mx - d.mx) * 0.2 } : { mn, mx };
      return SIM.dom[key];
    };
    const ema = (arr, k) => { let m = arr[0]; return arr.map((v) => (m = m + (v - m) * k)); };
    r = ema(r, 0.45); l = ema(l, 0.5);
    const dr = lerpDom("r", r), dl = lerpDom("l", l);
    const off = CHART.n + 1 - r.length; // right-align when the stream is still short
    const pts = (arr, d, top, bot) => arr.map((v, i) => [((i + off) * dx).toFixed(1), (top + (1 - (v - d.mn) / (d.mx - d.mn || 1)) * (bot - top)).toFixed(1)]);
    const R = pts(r, dr, 3, CHART.h - 4), L = pts(l, dl, 6, CHART.h - 3);
    const line = (P) => "M" + P.map((p) => p.join(",")).join(" L");
    pr.setAttribute("d", line(R)); pl.setAttribute("d", line(L));
    pa.setAttribute("d", line(R) + ` L${R[R.length - 1][0]},${CHART.h} L${R[0][0]},${CHART.h} Z`);
    if (move.getAnimations) move.getAnimations().forEach((a) => a.cancel());
    const shift = r.length > CHART.n ? dx : 0;
    if (animate && !reduced() && shift) move.animate([{ transform: "translateX(0)" }, { transform: `translateX(${-shift}px)` }], { duration: SIM.tickMs, easing: "linear", fill: "forwards" });
    else move.style.transform = shift ? `translateX(${-shift}px)` : "";
  }
  function updateActivations(clear) {
    const running = SIM.status === "running";
    KF.$$(".ag-act", nodeLayer).forEach((wrap) => {
      KF.$$("i > b", wrap).forEach((b, i) => {
        const fresh = !b.style.transform || b.style.transform === "scaleY(0.08)";
        const v = clear || SIM.status === "idle" ? 0.08 : running || fresh ? 0.12 + rnd() * 0.88 : null; // paused: frozen snapshot
        if (v != null) b.style.transform = `scaleY(${v.toFixed(2)})`;
      });
    });
    KF.$$(".ag-acts-row", nodeLayer).forEach((row) => row.classList.toggle("is-active", running && +row.dataset.i === SIM.actionIdx));
    const ma = document.getElementById("ag-meanact"); if (ma && running) ma.textContent = (0.3 + rnd() * 0.2).toFixed(3);
  }
  function drawNodeSpark() {
    const el = nodeLayer.querySelector(".ag-spark");
    if (!el) return;
    const raw = G.rewardHistory.slice(-64);
    const vals = raw.map((_, i) => avg(raw.slice(Math.max(0, i - 4), i + 1))).slice(4); // 5-episode moving average
    el.innerHTML = vals.length > 1 ? KF.sparkline(vals, { w: NODE_W - 20, h: 34, stroke: "var(--nn-monitor)" }) + `<span class="ag-spark-cap t-num">avg ${fmtSigned(avg(raw.slice(-10)))} · ${raw.length} episodes</span>` : `<span class="ag-spark-cap">No episodes yet</span>`;
  }

  /* ======================================================= weights & templates */
  function saveWeights() {
    saveBtn.setLoading(true);
    setTimeout(() => {
      saveBtn.setLoading(false);
      const file = `${slug()}_ep${M.episode}.keyflow-weights`;
      SIM.weights = SIM.weights.filter((w) => w.file !== file);
      SIM.weights.unshift({ file, ep: M.episode, at: Date.now(), size: +(totalParams() * 4 / 1048576).toFixed(1) || 0.1, reward: +M.reward.toFixed(1) });
      KF.toast({ title: "Weights saved", description: `${file} · ${(totalParams() * 4 / 1048576).toFixed(1)} MB`, type: "success" });
    }, 650);
  }
  function loadWeights() {
    let pick = SIM.weights[0] && SIM.weights[0].file;
    const list = h("div.scr-agent", null, h("div.ag-wlist", { role: "radiogroup", "aria-label": "Weight files" }, SIM.weights.map((w, i) => {
      const r = h("input.radio", { type: "radio", name: "agw", value: w.file, checked: i === 0, "aria-label": w.file });
      r.addEventListener("change", () => (pick = w.file));
      return h("label.ag-w", null, r,
        h("span.ag-w-main", null, h("span.ag-w-file.t-mono.t-trunc", null, w.file), h("span.ag-w-sub", null, `Episode ${w.ep} · ${KF.fmt.ago ? KF.fmt.ago(w.at) : ""} · ${w.size} MB${w.auto ? " · auto-saved" : ""}`)),
        h("span.ag-w-r.t-num", null, fmtSigned(w.reward)));
    })), h("p.ag-w-note", null, "Loading replaces the network weights and resumes from that episode. Metrics after it are dropped."));
    KF.dialog({ title: "Load weights", description: "Pick a .keyflow-weights file from the agent folder.", content: list, hint: `<span class="t-mono">%APPDATA%/KeyFlow/agents/${slug()}/</span>`,
      actions: [{ label: "Cancel" }, { label: "Browse…", variant: "ghost", icon: "folder", onClick: (c) => { c(); KF.toast({ title: "File picker isn't part of the mockup", type: "info" }); } }, { label: "Load", variant: "primary", icon: "upload", onClick: (c) => {
        const w = SIM.weights.find((x) => x.file === pick); c();
        if (!w) return;
        stopTimer();
        const keep = Math.max(1, Math.round(G.rewardHistory.length * Math.min(1, w.ep / Math.max(1, M.episode))));
        G.rewardHistory = G.rewardHistory.slice(0, keep); G.lossHistory = G.lossHistory.slice(0, keep); G.epsilonHistory = G.epsilonHistory.slice(0, keep);
        M.episode = w.ep; M.step = w.ep * SIM.epLen; M.epsilon = Math.max(epsCfg().epsilon_end, Math.pow(epsCfg().epsilon_decay, w.ep) * epsCfg().epsilon_start); M.reward = w.reward;
        seedStream(); setStatus("paused"); drawStream(false); drawHist(); drawNodeSpark();
        KF.toast({ title: "Weights loaded", description: `${w.file} · resume when ready`, type: "success" });
      } }] });
  }
  function openTemplates(anchor) {
    const load = async (id) => {
      const nonEmpty = G.nodes.length > 0;
      if (nonEmpty && !(await KF.confirm({ title: "Replace the current graph?", description: `Loading a template replaces all ${G.nodes.length} nodes and resets training. Save weights first if you need them.`, confirmLabel: "Replace graph" }))) return;
      stopTimer();
      const t = id === "at-xor" ? XOR_TEMPLATE() : JSON.parse(JSON.stringify(G._cookie));
      G.nodes = t.nodes; G.edges = t.edges;
      G.name = id === "at-xor" ? "XOR Classifier" : "Cookie Clicker Agent";
      Object.assign(M, { episode: 0, step: 0, reward: 0, cumulative_reward: 0, loss: 0, epsilon: epsCfg().epsilon_start });
      G.rewardHistory = []; G.lossHistory = []; G.epsilonHistory = []; SIM.stream.r = []; SIM.stream.l = []; SIM.dom = null; SIM.stepInEp = 0;
      UI.selected = null; UI.selectedEdge = null;
      Object.keys(edgeEls).forEach((k) => { edgeEls[k].remove(); delete edgeEls[k]; });
      renderAllNodes(); renderEdges(); refreshSub(); setStatus("idle"); drawStream(false); renderInspector();
      requestAnimationFrame(() => fitView(true));
      KF.toast({ title: `${G.name} loaded`, description: `${G.nodes.length} nodes · press Space to train`, type: "success" });
    };
    KF.menu(anchor, [{ heading: "Load template" },
      ...KF.data.agentTemplates.map((t) => ({ label: t.name, icon: t.id === "at-xor" ? "split" : "cookie", checked: G.name.startsWith(t.name.split(" ")[0]), onSelect: () => load(t.id) })),
      { label: "Pathfinding Agent", icon: "compass", disabled: true },
      { sep: true },
      { label: "Fit graph to view", icon: "fit", kbd: "0", onSelect: () => fitView(true) },
    ], { placement: "bottom-end", width: 228 });
  }

  /* ============================================================ global keys */
  const typing = (t) => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  listen(document, "keydown", (e) => {
    if (document.querySelector(".dialog-backdrop")) return;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "s") { e.preventDefault(); saveWeights(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); openFly(null, true); return; }
    if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey && !typing(e.target) && !(e.target.closest && e.target.closest("button, a, [role=tab], [role=radio], [role=switch], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], .popover"))) {
      e.preventDefault(); if (!e.repeat) toggleTraining();
    }
  });

  /* ================================================================== mount */
  renderAllNodes();
  refreshSub();
  setStatus(SIM.status);
  drawStream(false);
  renderInspector();
  updateActivations();
  requestAnimationFrame(() => {
    G.nodes.forEach((n) => measurePorts(n.id)); // fonts / layout settled
    renderEdges();
    fitView(false);
    // canvas resizes with the window: keep the graph framed until the user pans
    const ro = new ResizeObserver(() => { if (!UI.userMoved) fitView(false); });
    ro.observe(canvas);
    offs.push(() => ro.disconnect());
  });
  const markMoved = () => (UI.userMoved = true);
  listen(canvas, "wheel", markMoved, { passive: true });
  listen(canvas, "pointerdown", markMoved);
  if (SIM.status === "running") startTimer();
  offs.push(KF.on("theme", () => { drawPreview(); }));

  return () => {
    stopTimer();
    if (SIM.status === "running") { SIM.status = "paused"; G.status = "paused"; } // nothing trains in the background of a mockup
    offs.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
    if (inspCleanup) inspCleanup();
  };
}, { title: "Agent editor", nav: "/agent" });
