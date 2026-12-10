<div align="center">

<h1>antigravity-codex-theme (Workbench Enhanced Fork)</h1>

<p><strong>Enhanced community fork of <code>antigravity-codex-theme</code> adding in-place native sidebar project drag-and-drop, Slash (/) &amp; Mention (@) workbench menus, slim file-link explorer actions, Radix menu i18n isolation fixes, and extended Chinese localization — with zero edits to upstream <code>core/</code></strong></p>

<p>
  <a href="./README.md">English</a> ·
  <a href="./README_zh.md">简体中文</a> ·
  <a href="./CHANGELOG.md">Changelog</a> ·
  <a href="#fork-enhancements">Fork Enhancements</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#testing--ci">Testing &amp; CI</a>
</p>

<p>
  <a href="https://github.com/hug-squid/antigravity-codex-theme/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/hug-squid/antigravity-codex-theme/ci.yml?branch=main&label=CI&labelColor=363636&logo=githubactions&logoColor=white" alt="CI"></a>
  <img src="https://img.shields.io/static/v1?label=version&message=v1.5.9&color=2B7FFF&labelColor=363636" alt="version v1.5.9">
  <a href="#quick-start"><img src="https://img.shields.io/static/v1?label=CLI%20INSTALL&message=v1.5.9&color=2B7FFF&labelColor=181818&logo=gnubash&logoColor=white" alt="CLI Install"></a>
  <img src="https://img.shields.io/static/v1?label=Antigravity&message=2.30.x%20~%202.39.0%2B&color=0D9488&labelColor=363636" alt="Antigravity 2.30.x ~ 2.39.0+">
  <img src="https://img.shields.io/static/v1?label=Node.js&message=%3E%3D%2022.13.0&color=339933&labelColor=363636&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13.0">
  <img src="https://img.shields.io/static/v1?label=core%2F%20Modifications&message=0%20(Clean%20User%20Layer)&color=6366F1&labelColor=363636" alt="Zero Core Edits">
  <a href="LICENSE"><img src="https://img.shields.io/static/v1?label=license&message=MIT&color=10B981&labelColor=363636" alt="MIT License"></a>
</p>

<p>
  零修改安装包，通过本地 CDP 注入，覆盖 42 个独立模块与 262 项单元测试。
</p>

</div>

Built as 42 modules with 262 `node:test` unit tests (247 upstream + 15 fork enhancement tests).

> **Upstream Attribution & Fork Policy**: This repository is an actively maintained fork of [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme) under the **MIT License**. All upstream files under `core/` remain **100% unmodified** (`verifyCoreIntegrity` passes with zero drift), allowing conflict-free rebasing against upstream releases. All fork innovations live cleanly inside [`enhancements/`](./enhancements/) and compile into the upgrade-safe `user/` runtime layer.

---

## Why This Fork Exists

While upstream `antigravity-codex-theme` provides best-in-class Codex themes, live token telemetry, quota tracking, usage analytics, and base Chinese UI localization for Google Antigravity (`2.30.x` – `2.39.0+`), heavy daily multi-project agent orchestration surfaced several desktop workflow bottlenecks that upstream flags or Electron sandbox boundaries did not resolve out of the box:

1. **Cross-project conversation organization in the default sidebar**: Upstream's official `moveConversationToProject` command is gated behind a custom flag and cloud-only (`backendType === 2`) checks, leaving local workspace users unable to drag conversations between project folders directly inside the default sidebar.
2. **React drag shield & `pointer-events: none` hit-testing**: During native sidebar drag operations, Antigravity renders a full-screen `[data-testid="pointer-drag-shield"]` overlay and sets `pointer-events: none` on list items, causing standard `elementsFromPoint()` drop detection to fail silently.
3. **Radix popover i18n collateral exclusion**: Blanket tagging of Radix popovers (`[data-agy-native-tip-zh="1"]`) caused newly expanded submenus (such as **Customize Sidebar → Filters / Subtitle / Decorations**) to be excluded from the general `60-i18n-engine.js` pass.
4. **In-chat local file navigation**: Markdown file links and code spans inside agent responses lacked a clean, native right-click context menu to reveal files directly in the OS file explorer or copy normalized full/parent paths.

This fork solves all four systematically via isolated, unit-tested client modules and an idempotent build pipeline (`enhancements/sync-user-layer.js`).

---

## Fork Enhancements

![](assets/enhancements-showcase.png)

### 1. In-Place Native Sidebar Project Drag-and-Drop & Activity View Sync
Implemented in [`enhancements/ui/sidebar-project-view.js`](./enhancements/ui/sidebar-project-view.js):

- **Geometric Rect Hit-Testing (`resolveNativeDropTarget`)**: Uses live `getBoundingClientRect()` geometry against `[data-testid="conversation-list-sidebar"]`, project headers (`[data-sidebar-section-drop-id]`), and expanded child rows (`[data-sidebar-row-id][data-sidebar-section-id]`), completely immune to React's drag-time `pointer-events: none` and `[data-testid="pointer-drag-shield"]`.
- **Safe Redux Optimistic Dispatch**: On `pointerup`, schedules an optimistic Redux action (`trajectorySummaries/applyOptimisticAnnotation` with `{ cascadeId, annotations: { projectId } }`) via `setTimeout(..., 20)` without calling `stopPropagation()`, ensuring React cleanly tears down its drag shield.
- **Guardrails & Ergonomics**:
  - Excludes non-project sections (`pinned`, `pinned-folder:*`, `convgroup:*`, `status-*`, `location-*`) and same-project drags so native reordering continues untouched.
  - Auto-expands collapsed target project folders upon drop, renders dashed target cues (`data-agy-pv-drop-ready="1"`), blue hover highlights (`data-agy-pv-drop-hover="1"`), and a floating drop indicator badge (`Move into "..."`).
  - Displays a 3.6s non-intrusive toast with **one-click Undo**, tracks true native origins (`originals`) across chained moves, and persists local state in `localStorage` with idempotent Redux stream re-sync (`computeReduxPatches`).
  - Synchronizes bidirectionally with Codex **Activity View** (`#ag-activity-view`) card dragging and workspace project badges.

### 2. Slash (`/`) & Mention (`@`) Workbench Menu Enhancer + Radix Menu Isolation
Implemented in [`enhancements/ui/mention-menu-enhancer.js`](./enhancements/ui/mention-menu-enhancer.js):

- **19-Category Filter Bar & Single-Line Scannable Layout**: Injects a theme-aware category pill strip above Antigravity's `/` and `@` menus (adapts to both `codex-pure-white` and `codex-dark` via `user/custom.css`).
- **Hover Detail Popover**: Shows localized skill/workflow usage descriptions after a short hover delay without racing keyboard navigation.
- **Radix Menu & Dialog Isolation (`isUnsafeElementForNativePopover`)**: Explicitly skips `[role="menu"]`, `[role="menubar"]`, `[role="menuitem"]`, `[role="menuitemcheckbox"]`, `[role="menuitemradio"]`, `[role="dialog"]`, and `[role="alertdialog"]`, and only applies `data-agy-native-tip-zh="1"` when native popover dictionaries actually match—preventing `excludeI18n` from blocking dynamic dropdowns like **Customize Sidebar**.

### 3. Slim Monochrome Local File-Link Context Menu
Implemented in [`enhancements/ui/file-link-context-menu.js`](./enhancements/ui/file-link-context-menu.js):

- Right-click any local file anchor (`file:///...`), inline `<code>` path, or `[data-path]` element in chat responses to open a Codex-styled monochrome context menu (`#FFFFFF` light / `#262626` dark, `13px` stroke SVGs):
  - **Reveal / Open in Local Folder**: Invokes `window.electronNative.revealInFilePicker(fileUrl)` with lossless hash/line-suffix stripping (`#L10-L20`, `:42:8`).
  - **Copy Full Path** & **Copy Parent Folder Path** with inline toast feedback.
- Strictly guards editable surfaces (`contentEditable`, `INPUT`, `TEXTAREA`, `.monaco-editor`, `[data-lexical-editor]`) so normal text editing is never intercepted.

### 4. Extended Localization Pack & Idempotent Compiler
Implemented in [`enhancements/sync-user-layer.js`](./enhancements/sync-user-layer.js) and [`enhancements/data/`](./enhancements/data/):

- Merges 730+ non-conflicting localization overrides (`marketplace-zh-dict.json`, `command-zh-dict.json`, `zh-dict.json`, plus any locally installed `SKILL.md` descriptions) on top of upstream `core/i18n.json` (`2,470` entries) into `user/i18n.override.json` (`3,200+` total merged entries out of the box).
- Compacts runtime command dictionary payloads (`compactCmdDictForRuntime`), generates `user/custom.js` and `user/custom.css`, and maintains `selectors.excludeI18n` in `user/config.json` with a compile-time `new Function(...)` check before writing.

### 5. Scoped Ask-Question & Thinking-Effort Localization
Implemented in [`enhancements/ui/scoped-ui-i18n.js`](./enhancements/ui/scoped-ui-i18n.js):

- Translates `(Recommended)` (`→ （推荐）`), `Skip` (`→ 跳过`), and `Other (write your answer)` strictly inside Antigravity's interactive question prompt cards (`[data-testid="ask-question-*"]`).
- Translates model effort labels (`Minimal` / `Low` / `Medium` / `High` / `Extra High` / `Max` → `极低` / `低` / `中` / `高` / `超高` / `最高`) strictly within `[data-effort]`, `[data-model-base]`, model menus, and `[data-testid="model-selector-trigger"]`—while preserving `data-model-label` and `aria-label` untouched so telemetry/quota matching stays 100% accurate and bare prose words elsewhere never get altered.
- Localizes dynamic plugin/pane `aria-label` controls (`More options for <Name>`, `Application Menu`, `Maximize Pane`, `Table options`) with clean WeakMap restoration when switching back to English.

### 6. Bonus Companion Skill: `/save` (Lightweight Context Handoff)
Provided in [`enhancements/skills/save/`](./enhancements/skills/save/) ([`SKILL.md`](./enhancements/skills/save/SKILL.md) / [`SKILL.zh.md`](./enhancements/skills/save/SKILL.zh.md)):

- Optional, cross-platform (`Windows` / `macOS` / `Linux`) manual skill for **Antigravity**, **Claude Code**, and **Codex CLI** with zero edits to `core/`.
- Before running `/compact` or opening a new chat, invoke `/save` (with optional natural-language hints) to persist key conclusions, live state, ruled-out paths, and a concrete **"Next Session First Step"** into `<project>/docs/<topic>-YYYY-MM-DD.md` and `docs/_INDEX.md`.
- Enforces `finalized` vs `checkpoint` status separation so work-in-progress notes never pollute stable project baselines.

---

## Architecture

```mermaid
flowchart LR
  subgraph Upstream["Upstream Base (Untouched core/)"]
    C1["core/i18n.json<br/>Base Dictionary"]
    C2["core/runtime/*.js<br/>Theme, Telemetry, Analytics, i18n Engine"]
    C3["core/daemon.mjs<br/>CDP Hot-Injector"]
  end

  subgraph Fork["Fork Enhancements (enhancements/)"]
    D1["data/*.json<br/>UI, Menu &amp; Marketplace Dictionaries"]
    U1["ui/sidebar-project-view.js"]
    U2["ui/mention-menu-enhancer.js"]
    U3["ui/file-link-context-menu.js"]
    U4["ui/scoped-ui-i18n.js"]
    S1["sync-user-layer.js<br/>Idempotent Builder"]
  end

  subgraph Runtime["~/.gemini/antigravity/codex-theme/user/"]
    O1["user/i18n.override.json"]
    O2["user/custom.js &amp; custom.css"]
    O3["user/config.json (excludeI18n + modules)"]
  end

  C1 --> S1
  D1 --> S1
  U1 --> S1
  U2 --> S1
  U3 --> S1
  U4 --> S1
  S1 --> O1
  S1 --> O2
  S1 --> O3
  O1 --> C3
  O2 --> C3
  O3 --> C3
  C2 --> C3
```

---

## Quick Start

> **Prerequisites**: **Node.js >= 22.13.0** and Google Antigravity (`2.30.x` – `2.39.0+`, macOS / Windows / Linux).

```bash
# 1. Clone this repository
git clone https://github.com/hug-squid/antigravity-codex-theme.git
cd antigravity-codex-theme

# 2. Install base upstream runtime into ~/.gemini/antigravity/codex-theme
node install.mjs install

# 3. Build and sync fork enhancements into the upgrade-safe user/ layer
npm run sync:enhancements

# 4. Hot-inject into running Antigravity & verify health
node --disable-warning=ExperimentalWarning install.mjs verify
node --disable-warning=ExperimentalWarning install.mjs doctor
```

<details>
<summary>Using a custom theme directory or reverting enhancements</summary>

- Set `AG_CODEX_THEME_DIR=/path/to/codex-theme` when running `npm run sync:enhancements` to target a non-default installation directory.
- To return to stock upstream behavior without removing the base theme, reset `user/custom.js`, `user/custom.css`, and `user/i18n.override.json` or run `node install.mjs install --sync-user`.
- To uninstall completely and restore Antigravity's native UI: `node install.mjs uninstall`.

</details>

---

## Testing & CI

Every PR and push to `main` runs syntax checks across both upstream `core/` and `enhancements/`, followed by the combined `node:test` suite:

```bash
# Validate upstream runtime + core/ ESM syntax
npm run check

# Validate fork enhancement JS modules
npm run check:enhancements

# Run all upstream + fork enhancement unit & hygiene tests
npm test

# Run only fork enhancement test suites
node --disable-warning=ExperimentalWarning --test tests/enhancements-*.test.mjs
```

New enhancement test coverage includes:
- [`tests/enhancements-sidebar-project-view.test.mjs`](./tests/enhancements-sidebar-project-view.test.mjs): Rect hit-testing under `pointer-events: none`, chained moves & origin preservation, `computeReduxPatches`, section exclusions, and wiring checks.
- [`tests/enhancements-file-link-menu.test.mjs`](./tests/enhancements-file-link-menu.test.mjs): Windows/POSIX path normalization, `file:///` roundtrips with CJK/spaces/hashes, DOM/React-props extraction, and Monaco/`contentEditable` exclusion guards.
- [`tests/enhancements-mention-menu.test.mjs`](./tests/enhancements-mention-menu.test.mjs): Radix `[role="menu"]` / tooltip isolation, dictionary schema & hygiene validation, and isolated end-to-end `sync-user-layer.js` build verification.
- [`tests/enhancements-scoped-i18n.test.mjs`](./tests/enhancements-scoped-i18n.test.mjs): `(Recommended)`, `Skip`, model effort (`Low`/`Medium`/`High`/`Extra High`), `More options for ...` localization, scope guards, and disable restoration.

<details>
<summary>Repository Layout &amp; Module Structure (core/ 42 模块与 262 项单元测试)</summary>

| Command | Purpose |
| :--- | :--- |
| `npm run check` / `npm test` | 校验全部 `.mjs` 与拼接后的前端脚本语法，运行 262 项 `node:test` 单元测试 |
| `npm run check:enhancements` | Validate syntax of all scripts under `enhancements/` |
| `npm run sync:enhancements` | Compile and sync fork enhancements into `~/.gemini/antigravity/codex-theme/user/` |

```text
antigravity-codex-theme/
├── core/           # Untouched upstream daemon, runtime modules, styles, i18n.json & manifest.json
├── enhancements/   # Fork workbench UI modules, extended dictionaries & sync-user-layer.js
├── tests/          # 262 项 node:test 单元测试 (247 upstream + 15 fork enhancement suites)
├── user/           # Default user config/custom templates
├── install.mjs     # Upstream CLI installer, updater, relaunch & doctor
├── SKILL.md        # AI Agent installation guide
└── LICENSE         # MIT License
```

</details>

---

## Upstream Base Features Preserved

All features from [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme) (`v1.5.9`) remain 100% intact:

- **Codex Light & Dark Themes** (`codex-pure-white` / `codex-dark`) + local font discovery (`global` or split `ui` / `chat` / `code`).
- **Model Quota Display** (`5h` / `7d` pools in sidebar & telemetry footer, 6×6 style matrix, paused `5h` state).
- **Usage & Analytics Dashboard** (local & optional SSH Remote metrics, `tok/s` trend charts, 7×24 & 26-week heatmaps, paginated request logs).
- **Live Session Status & Per-Turn Telemetry** (4-state LED dot, split-pane tracking, multi-model turn breakdown).
- **Optional Activity View (`Ctrl+Alt+U` / `Opt+Cmd+U`) & Prompt Suggestions (`agy`)**.
- **Embedded Settings → Codex Theme Panel & Hot-Update CLI (`install.mjs`)**.

> For full upstream module tables and contributor acknowledgments, see [`README_zh.md`](./README_zh.md) and the upstream repository [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme).

---

## License

Licensed under the [MIT License](./LICENSE). Upstream copyright belongs to Antigravity Codex Theme Contributors (`nkjDSLcvanv/antigravity-codex-theme`); fork enhancements in `enhancements/` and `tests/enhancements-*.test.mjs` are also released under the MIT License.
