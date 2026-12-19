# Brief: the KeyFlow redesign mockup (one clickable HTML)

## Goal
Produce **one single HTML file**, `design/keyflow-mockup.html`. The user opens it in a browser and clicks through every screen of the redesigned KeyFlow app. The file also serves as the **design handover** that `GOAL.md`, section 5, asks for:
- exact tokens (colours, fonts, spacing, radii, shadows, motion);
- the screens;
- the assets: the logo in light, dark and transparent versions, icons, and the loading animation.

It is not production code; the real app is React + Tauri later. Do **not** commit anything.

## Product
KeyFlow is a Windows automation tool in the style of Keyboard Maestro or Power Automate. It has groups, macros, triggers, 170 action types in categories, a debugger, a test window, a recorder, a dashboard with analytics, snapshots, templates, import/export, and a neural-network agent editor.

Read the repo for real features, labels and data shapes:
- `INDEX.md`, `ROADMAP.md`, `TODO.md`, `GOAL.md`;
- `src/models/action.ts`, which has the action types, categories and colours;
- `src/components/**`, the current UI, as a feature reference only;
- `src/styles/theme.ts`, the current light macOS theme, which is being **replaced**;
- `nn-agent-mockup.html` and `NEURAL_NETWORK_AGENT_SPEC.md`, for the NN editor;
- `2026-03-28_KeyFlow-dashboard-mockup-design/mockups/widget_05_*` and `widget_06_*`, for the start-animation idea.

The old design is discarded. Keep its *ideas*, not its look.

## Look (required)
Combine two skills:
1. `C:\Users\User\.claude\skills\reference-to-design-system\`, its "Bundled style: dqnamo Kitchen" section. Read `styles/dqnamo-kitchen/KITCHEN.md`; use `components.md` only via grep.
   - The look is a warm Radix gray scale, a bronze accent, tactile controls with depth, small quiet type and thin nested borders.
   - Provide light and dark themes.
2. `C:\Users\User\.claude\skills\emil-design-eng\SKILL.md`. Read it completely and apply its polish, motion and detail rules: whether to animate at all, curves and durations, origin-aware popovers, press feedback, interruptibility, tabular numbers and hit areas.

Motion must be **tasteful and restrained**. The one exception is the **loading screen**: the user wants a satisfying, memorable start animation. In it, a checklist of start-up steps slides upward with at most 3 visible, and the logo resolves.

Action categories keep distinct colours, taken from `action.ts` and toned to fit the palette. They are the only saturated colour besides the accent and the status colours.

KeyFlow is a desktop app, so the mockup shows an **app window**: a custom Tauri title bar with drag area and min/max/close. It is designed for 1280 × 800, works from 1024 wide, and needs no mobile layout.

## Technical frame (fixed: everyone builds against it)
- Everything ends up inlined in one file: no external requests, no CDN, no web fonts from the net.
- Inter is embedded at build time from `C:\Users\User\.claude\skills\reference-to-design-system\styles\sprout-sunny\vendor\inter\InterVariable.woff2`, and the build script base64-inlines it. In source files, reference it as `url("__INTER__")`.
- Use plain HTML/CSS/vanilla JS, with no framework and no libraries.
- Source layout under `design/_build/`:
  - `base.css`: tokens (`:root` light + `.dark`), reset, typography, shared components.
  - `kit.js`: `KF` namespace. It holds the hash router (`KF.route(path, renderFn)`), helpers `h`/`esc`, icons (`KF.icon(name)`, inline SVG, Lucide-style 1.5px stroke, hand-written, no files), toast, popover/menu, segmented, switch, dialog, tooltip, tactile button, the theme toggle, and the sample data (`KF.data`: groups, macros, actions, runs, variables, snapshots, templates, an agent graph).
  - `shell.html`: the window frame, title bar, sidebar nav and `<main id="view">`. It contains the markers `/*__CSS__*/`, `/*__JS__*/` and `/*__SCREENS__*/`.
  - `screens/<name>.css` and `screens/<name>.js`: one pair per screen agent. Each JS file calls `KF.route(...)` for its routes and scopes its CSS under `.scr-<name>`.
  - `build.py`: concatenates everything into `design/keyflow-mockup.html` and inlines the font.
- Routes:
  - `#/loading`, the start; it auto-advances to the dashboard and can be replayed from the menu;
  - `#/dashboard`;
  - `#/macros`, groups, macro list and the sequential editor with the action list;
  - `#/macros/<id>/graph`, the node-graph view;
  - `#/agent`, the NN agent editor;
  - `#/test`, the test window;
  - `#/recorder`;
  - `#/import`, the `.keyflow` import preview;
  - `#/settings`;
  - `#/templates`;
  - `#/history`, snapshots and diff;
  - `#/design`, the **handover page**: every token as a table with exact values, type scale, spacing, radii, shadows, motion tokens, the logo light/dark/transparent, the icon set, and all components in their states.
- Everything is clickable with local state: select, add or reorder actions, toggle and rename macros, switch themes, and run a macro (a fake run with step highlighting and a toast), plus the debugger step/continue.
- Required in every screen: visible focus, keyboard operation, `aria-*` where needed, and `prefers-reduced-motion`.
- UI text is in English.

## Quality
Every agent screenshots its routes in light and dark at 1280 × 800 with Python Playwright and looks at them. There must be no console errors. Fix what looks off.
