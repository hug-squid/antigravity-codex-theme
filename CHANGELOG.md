# Changelog

All notable enhancements added in this maintained fork of [`nkjDSLcvanv/antigravity-codex-theme`](https://github.com/nkjDSLcvanv/antigravity-codex-theme) are documented here. Upstream `core/` remains unmodified (`v1.5.9`).

## [1.5.9-enh.3] - 2026-12-10

### Added & Improved
- **Frosted-Glass Expandable Composer Modal (`enhancements/ui/composer-expand-modal.js`)**:
  - Adds an expand/collapse button next to `[data-testid="context-usage-indicator"]` plus `Ctrl/Cmd+Shift+E` & `Esc` shortcuts to promote the live Lexical composer in place into a centered frosted-glass modal (`68% × 64%` default) preserving all `@`/`/` menus, attachments, and model/permission controls.
  - Supports free header drag, double-click 68%↔90% toggle, 8-direction edge/corner resizing, `localStorage` geometry persistence with one-click reset, and a modal-scoped Enter key mode pill (defaults to `Enter` newline + `Ctrl/Cmd+Enter` send via Lexical `INSERT_LINE_BREAK_COMMAND`, toggleable to `Enter` send).
- **Overview Panel Enhancer (`enhancements/ui/overview-panel-enhancer.js`)**:
  - Widens the floating Overview panel overlay (`min(372px, calc(100% - 16px))`) and compacts the top quick actions (`Code Review` / `Files` / `Terminal` / `Extensions`) into a clean 2×2 grid adaptive to light and dark themes.
  - Translates built-in artifact titles (`Implementation Plan` → `实施方案`, `Walkthrough` → `验收走查`, `Learning Proposal` → `学习提案`, `Task` / `Task List` → `任务清单`, etc.) inside `[data-testid="overview-panel"]` with WeakMap rollback on toggle/cleanup.
  - Resolves each artifact row's local `.md` path via React fiber keys (`data-file-path`) for right-click Explorer reveal/copy, adds hover `title` tooltips on truncated task/goal/subagent rows without overwriting artifact summaries, highlights running background tasks, makes section collapse chevrons visible, and persists collapse state in `localStorage`.
- **Unified Context-Aware Local File & Web Link Right-Click Menu (`enhancements/ui/file-link-context-menu.js`)**:
  - Fixed URL scheme false matching where `https://...` / `http://...` links were misparsed as fake `s:\...` / `p:\...` Windows drive paths, eliminating bogus Explorer actions on web URLs and inline code blocks.
  - Added unified web-link actions (`在外部浏览器中打开`, `复制链接地址`, optional `复制链接文字`, optional `复制选中文本`) across both bare URLs and titled external hyperlinks (`<a>`), stripping Antigravity accessibility suffixes such as `(opens in external browser)` / `（在新窗口中打开）`, plus React fiber key fallback on `[data-testid="artifact-row"]`.
  - Preserved native Antigravity menus on internal app routes (`/c/...`, `/?project=...`), prose paragraphs, non-file schemes, editors, and `Shift+Right-Click`.

## [1.5.9-enh.2] - 2026-12-10

### Added
- **Scoped Ask-Question & Thinking-Effort Localization (`enhancements/ui/scoped-ui-i18n.js`)**:
  - Translates `(Recommended)` (`→ （推荐）`), `Skip` (`→ 跳过`), and `Other (write your answer)` strictly inside Antigravity question cards (`[data-testid="ask-question-*"]`).
  - Translates model thinking-effort labels (`Minimal` / `Low` / `Medium` / `High` / `Extra High` / `Max`) inside `[data-effort]`, `[data-model-base]`, model menus, and `[data-testid="model-selector-trigger"]` while preserving `data-model-label` and `aria-label` untouched for telemetry/quota compatibility.
  - Translates remaining toolbar/menu `aria-label` strings (`More options for <Name>`, `Application Menu`, `Maximize Pane`, `Table options`, `Connection is secure. View site information`) with WeakMap rollback on disable.
- **Runtime Payload Compaction & Model Effort Badge Spacing (`enhancements/sync-user-layer.js`)**:
  - Added `compactCmdDictForRuntime()` to strip metadata/empty fields before embedding command dictionary JSON into `user/custom.js`, plus clean spacing for effort tags in `[data-model-base]` rows.
- **Showcase Visual & Expanded Unit Tests (`assets/enhancements-showcase.png`, `tests/enhancements-scoped-i18n.test.mjs`)**:
  - Added 4 `node:test` suites verifying scoped localization guards and WeakMap restoration, bringing combined unit tests to 262 (`247` upstream + `15` fork enhancements).

## [1.5.9-enh.1] - 2026-12-09

### Added
- **In-Place Native Sidebar Project Drag-and-Drop (`enhancements/ui/sidebar-project-view.js`)**:
  - Added geometric `getBoundingClientRect()` hit-testing across `[data-sidebar-section-drop-id]` headers and `[data-sidebar-row-id][data-sidebar-section-id]` rows so cross-project dragging works seamlessly even while React activates `[data-testid="pointer-drag-shield"]` and `pointer-events: none`.
  - Dispatches optimistic Redux updates (`trajectorySummaries/applyOptimisticAnnotation`) on `pointerup` without blocking event propagation, auto-expands collapsed destination folders, shows a 3.6s Undo toast, preserves true native origins across chained moves, and persists state in `localStorage` with stream re-sync.
  - Synchronizes bidirectionally with Codex **Activity View** (`#ag-activity-view`) card drag and project badges.
- **Slash (`/`) & Mention (`@`) Workbench Enhancer (`enhancements/ui/mention-menu-enhancer.js`)**:
  - Added a 19-category filter bar, single-line scannable menu layout, dark/light adaptive CSS, and hover detail popover.
- **Slim Monochrome Local File-Link Context Menu (`enhancements/ui/file-link-context-menu.js`)**:
  - Added right-click menu on local file links, code spans, and `[data-path]` elements supporting OS explorer reveal (`window.electronNative.revealInFilePicker`) and path/parent-folder copying while guarding `contentEditable`, `TEXTAREA`, and `.monaco-editor`.
- **Extended Localization & Idempotent Compiler (`enhancements/sync-user-layer.js`, `enhancements/data/`)**:
  - Added 735+ curated dictionary entries covering Customize Sidebar options, Marketplace categories/plugins, and Slash/Mention commands.
- **Automated Test Suites & GitHub Actions CI**:
  - Added `tests/enhancements-sidebar-project-view.test.mjs`, `tests/enhancements-file-link-menu.test.mjs`, and `tests/enhancements-mention-menu.test.mjs`, plus `check:enhancements` and `sync:enhancements` scripts.

### Fixed
- **Radix Menu & Customize Sidebar Localization Exclusion Bug**:
  - Isolated Radix `[role="menu"]`, `[role="menubar"]`, `[role="menuitem*"]`, and `[role="dialog"]` popovers from `translateNativePopover()`, and only tagged `data-agy-native-tip-zh="1"` when native popover lookups actually matched—preventing `selectors.excludeI18n` from suppressing general i18n on newly expanded dropdown menus.
- **UI Ergonomics**:
  - Removed intermediate hidden toggle buttons and distracting bottom native-sidebar drop docks in favor of direct drag-onto-folder-header behavior.
