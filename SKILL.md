---
name: antigravity-codex-theme
description: Deploy, selectively install, relaunch with CDP opt-in (Antigravity 2.33.0+), diagnose, configure, or troubleshoot antigravity-codex-theme (Codex pure-white/charcoal-dark theme, Chinese UI localization, 4-state session status indicator, expandable L1/L2 usage panels, and per-turn footer stats) on macOS, Windows, and Linux.
---

# Agent Operations Guide: antigravity-codex-theme (Workbench Enhanced Fork)

Follow this guide when a user asks you to install, selectively install specific modules, update for Antigravity `2.33.0+`, verify, customize, troubleshoot, rollback, or uninstall **`antigravity-codex-theme`** (`https://github.com/hug-squid/antigravity-codex-theme`).

> **Platform & Node.js Alignment**:
> - Minimum Node.js version: **`>= 22.13.0`** (aligned with `package.json`, required for built-in `node:sqlite`).
> - Supported Antigravity versions: **`2.30.x` – `2.39.0+`** (includes single-icon M1/M2 `--remote-debugging-port=0` opt-in relaunch for `2.33.0+`).
> - Real-device verified platforms: **macOS, Windows, and Linux desktops** with Antigravity **`2.31.0` / `2.32.1` / `2.33.0` / `2.34.0` / `2.35.2` / `2.36.0` / `2.37.0` / `2.38.0` / `2.39.0`** (covering macOS `LaunchAgent`, Windows `schtasks` + `.lnk`, and Linux `systemd --user` + `.desktop`), plus GitHub Actions CI (`ubuntu-latest`) for syntax checks and unit tests.

## 1. Key Paths & Service Identifiers

| Item | Path / Identifier |
| :--- | :--- |
| Deployed runtime directory | `~/.gemini/antigravity/codex-theme` |
| Service wrapper script | `~/.gemini/antigravity/scripts/antigravity-codex-daemon.mjs` |
| macOS LaunchAgent | `com.antigravity.codex-theme` (`~/Library/LaunchAgents/com.antigravity.codex-theme.plist`) |
| macOS daemon logs | `/tmp/antigravity-codex-daemon.log`, `/tmp/antigravity-codex-daemon.err` |
| Linux systemd user unit | `antigravity-codex-theme.service` (`~/.config/systemd/user/antigravity-codex-theme.service`) |
| Windows autostart | Scheduled Task `AntigravityCodexThemeDaemon` / `AntigravityCodexThemeDaemon.vbs` |
| User hot-reload config | `~/.gemini/antigravity/codex-theme/user/config.json` |

## 2. Selectable Core Modules

Users can install all features or only the modules they request:

| Feature ID | Config Keys | Purpose |
| :--- | :--- | :--- |
| `theme` | `modules.theme` | Codex pure-white light & charcoal-dark themes (`00-base.css`, `10-light-codex.css`, `20-dark-codex.css`, `20-theme-sync.js`, including Swarm iframe sync) |
| `i18n` | `modules.i18n` | 2,400+ Chinese UI & Electron native right-click context menu localization entries (`core/i18n.json`, `60-i18n-engine.js`, preserving English model names & project/branch/group names) |
| `metrics` | `modules.metrics`, `modules.quota`, `modules.quotaSidebar`, `modules.sshRemote` | 4-state session status indicator (`会话状态`), L1/L2 expandable usage panels, Ink 5h/7d model quota display with live refresh & passive sync, split-screen multi-conversation stats, Side Question pane, and opt-in in-memory SSH Remote telemetry via `sshHosts` |
| `fixes` | `modules.deadlockHealer`, `modules.zoomShortcuts` | Settings modal router deadlock fix & `Cmd/Ctrl + -/=/0` zoom shortcuts (`10-guards.js`) |
| `suggest` | `modules.promptSuggestions` | Opt-in (default `false`) Claude Code-style Ghost Text + `Tab`/`→` prompt suggestions via on-demand background `agy` worker with strict `--settings` tool lockdown and 12m idle sleep (`prompt-suggest.mjs`, `70-prompt-suggestions.js`, `40-prompt-suggestions.css`) |
| `activity` | `modules.activityView` | Opt-in (default `false`) Codex-style Sidebar Activity View (`⌥⌘U` / `Ctrl+Alt+U`) with 5-state attention grouping, daily timeline, 2-line read-only SQLite previews, and filters (`activity-previews.mjs`, `65-activity-view.js`, `38-activity-view.css`) |
| `analytics` | `modules.usageAnalytics` | Standalone Usage & Analytics multi-chart dashboard in Settings (default `true`, local & configured SSH host) with trends, speed curve, 7×24 & 26w heatmaps, 4 distribution donuts, and paginated per-request trace logs (`usage-analytics.mjs`, `68-usage-analytics.js`, `42-usage-analytics.css`) |

## 3. Standard & Selective Workflows

### Fast Sparse Clone (Recommended for AI Agents — skips `assets/` screenshots & `tests/`)
```bash
git clone --depth=1 --filter=blob:none --sparse https://github.com/hug-squid/antigravity-codex-theme.git
cd antigravity-codex-theme
git sparse-checkout set core user enhancements package.json
```
If the user requests only specific modules without even downloading unused `core/` files, run `git sparse-checkout set --no-cone ...` with only the needed files (for an existing clone, run `node install.mjs sparse-paths --only <features>` to list exact paths).

### Install Core + Fork Enhancements (macOS / Windows / Linux, zero edits to `core/`)
```bash
# 1. Install core features (or add --only i18n,metrics etc.)
node install.mjs install

# 2. Build & sync the 6 workbench enhancements + extended Chinese i18n into user/
npm run sync:enhancements

# Check for or apply SHA-256 verified core updates (preserves user/ config)
node install.mjs update --check
node install.mjs update
```
`npm run sync:enhancements` is pure Node.js (macOS / Windows / Linux), auto-installs the companion `/save` skill into `~/.gemini/config/skills/save/SKILL.md` (preserving any existing user-customized `/save`, pass `--save-lang=en` for English or `--skip-save-skill` to opt out), and bundles 6 isolated client modules under `enhancements/ui/` without touching `core/`:
1. **In-Place Sidebar Project Drag-and-Drop & Activity View Sync** (`sidebar-project-view.js`): Drag chats directly between project folders in the default sidebar with auto-expand, undo toast, and Activity View sync.
2. **Slash (`/`) & `@` Menu Filter Bar + Radix Isolation** (`mention-menu-enhancer.js`): 19-category pill bar, hover details, and Radix dropdown i18n isolation fix.
3. **File & URL Right-Click Menu** (`file-link-context-menu.js`): Right-click local file paths (`C:\...` on Windows, `/Users/...` / `/home/...` on macOS/Linux, `file:///...`) or external `http(s)://` links in chat to reveal in Finder/Explorer, open in browser, or copy paths/labels.
4. **Overview Panel 2×2 Quick Grid & Artifact Localization** (`overview-panel-enhancer.js`): Compact 2×2 top grid, scoped artifact labels, and artifact right-click reveal support.
5. **Frosted-Glass Expandable Composer Modal** (`composer-expand-modal.js`): Expand the chat input (`Cmd/Ctrl + Shift + E` or the expand icon next to the context ring / Send button) into a draggable/resizable frosted-glass modal that defaults to `Enter = newline` and `Cmd/Ctrl + Enter = send`.
6. **Scoped Ask-Question & Thinking-Effort Localization** (`scoped-ui-i18n.js`): Localized `(Recommended)` / `Skip` and model effort badges (`Low`/`Medium`/`High`) strictly inside menus without altering prose or model telemetry matching.
- **Companion `/save` skill** (`enhancements/skills/save/`): Cross-platform EN/ZH context handoff skill auto-installed to `~/.gemini/config/skills/save/SKILL.md` (and `~/.codex` / `~/.claude` if present without an existing custom `/save`). Note: Antigravity discovers new skills when starting a new conversation or after restarting Antigravity.
Optional flags:
- `--only theme,i18n,metrics,fixes,suggest,activity,analytics`: enable only the specified feature groups (`suggest` and `activity` are opt-in and off by default unless listed)
- `--without <features>`: exclude specific feature groups
- `--minimal`: prune excluded feature files inside `~/.gemini/antigravity/codex-theme/core` and rebuild its manifest
- `--with-launcher`: (macOS only) optionally create `~/Applications/Antigravity (Codex Theme).app`; by default macOS uses single-icon mode (`single-icon-m2-relay`) with no duplicate app icon
- `--sync-user`: overwrite `user/*` files from repository defaults
- `--channel stable|insiders`: restrict to one Antigravity channel

### Antigravity `2.33.0+` CDP Opt-In Relaunch & Anti-Self-Termination Rule
Antigravity `2.33.0+` no longer opens `DevToolsActivePort` by default unless launched with `--remote-debugging-port=0`.
- **Single-icon M2 cold-start relay (`cdpAutoRelaunch: true`)**: On macOS (and post-update restarts on Windows/Linux), the background daemon automatically relaunches a freshly opened Antigravity process with `--remote-debugging-port=0` during its first `12s` (`25s` for `--updated`), while **strictly exempting** any already-running session past that window.
- **When `install` or `doctor` reports `"cdpStatus": "missing_opt_in_flag"`**:
  - **Case A (Agent running inside Antigravity itself)**: **NEVER run `relaunch --force`** during an active turn (it would terminate your own Antigravity host window; running without `--force` is also safely blocked with exit code `2` by the 15s `.db-wal` active-conversation guard). Tell the user the update is deployed and ask them to quit and reopen Antigravity once after the reply completes (M2 will attach `--remote-debugging-port=0` automatically), or run `node ~/.gemini/antigravity/codex-theme/install.mjs relaunch` from an external terminal.
  - **Case B (Agent running in an external terminal such as iTerm2 / Claude Code / Codex / Windows Terminal with no active Antigravity turn)**: Run `node ~/.gemini/antigravity/codex-theme/install.mjs relaunch` directly to restart Antigravity with `--remote-debugging-port=0` and verify live injection.

### Diagnose Environment & Live Injection
```bash
node --disable-warning=ExperimentalWarning install.mjs doctor
```
Verify in JSON output:
- `ok === true` (returns `false` with `remediation` when `cdpStatus === "missing_opt_in_flag"`)
- `node.tier` shows `FULL (>= 22.13.0, ...)`
- `coreIntegrity.clean === true`
- `liveWindow.reachable === true` and `liveWindow.state.hasStyle === true` (`#ag-codex-theme`); when `theme` is enabled, `preset` is `"codex-pure-white"` or `"codex-dark"`; when `i18n` is enabled, `dictCount >= 1800`; when `metrics` is enabled in an active chat, `pillMounted === true`

### Safe-Mode Troubleshooting
```bash
node --disable-warning=ExperimentalWarning install.mjs verify --safe-mode
```
If `--safe-mode` works cleanly, inspect `~/.gemini/antigravity/codex-theme/user/` rather than `core/`.

### Configuration Tweaks (Embedded Settings UI or Hot-Reloaded `user/config.json`)
Users can toggle modules, pick prompt-suggestion models, edit `sshHosts`, trigger manual reload, and check/apply plugin updates visually inside Antigravity under **Settings → Codex Theme** (`设置 → Codex 主题`), or edit `~/.gemini/antigravity/codex-theme/user/config.json`:
- **Toggle individual modules**: `"modules": { "theme": true, "i18n": true, "metrics": true, "quota": true, "quotaSidebar": true, "usageAnalytics": true, "activityView": false, "sshRemote": false, "promptSuggestions": false, "deadlockHealer": true, "zoomShortcuts": true, "cdpAutoRelaunch": true }`
- **Enable opt-in prompt suggestions** (zero overhead / no `agy` process when disabled): set `"modules": { "promptSuggestions": true }` (optional `"promptSuggestionModel": "gemini-3.8-flash-low"`)
- **Enable opt-in SSH Remote telemetry** (reads remote SQLite via read-only `python3` over `ssh`, strips all conversation text remotely, zero local `.db` copy): set `"modules": { "sshRemote": true }` and `"sshHosts": ["your-ssh-host"]`
- **Switch status bar density**: `"telemetryLayout": "detailed"` (`"compact"` is default)
- **Switch cache metric mode**: `"telemetryCacheMode": "step"` (`"session"` is default)
- **Disable entire plugin cleanly**: `"enabled": false`

### Rollback / Uninstall
```bash
node install.mjs rollback
node install.mjs uninstall
```
`uninstall` stops the daemon, removes autostart registrations and managed CDP launchers, and restores original English UI and native styling while preserving `~/.gemini/antigravity/codex-theme/user/`, `backups/`, `core.prev/`, and `"remote-debugging-port"` in `argv.json`.

## 4. Mandatory Post-Install User Onboarding Summary
Immediately after installation and `doctor` verification succeed, you **MUST** reply to the user in their language (Chinese or English) with a concise, scannable onboarding guide covering:
1. **What it is**: Codex light/dark theme, extended Chinese localization, live token/quota/analytics telemetry, plus 6 zero-core-edit workbench enhancements (and note the daemon runs quietly in the background via LaunchAgent / Scheduled Task / systemd).
2. **How to use the main features**:
   - **Sidebar Project Drag**: Drag any chat directly onto a project folder header in the left sidebar to move it (click Undo in the toast if needed).
   - **`/` & `@` Menu Filter**: Type `/` or `@` in chat to filter skills/workflows by category pills or hover for descriptions.
   - **File & Web Link Context Menu**: Right-click local file paths (`Reveal in Finder` on macOS / `Reveal in Explorer` on Windows) or web links in chat (`Shift + Right-Click` keeps the native menu).
   - **Frosted-Glass Large Input Modal**: Click the expand icon next to the context ring or Send button, or press `⌘⇧E` (macOS) / `Ctrl+Shift+E` (Windows/Linux); inside the modal `Enter` inserts a newline and `⌘/Ctrl + Enter` sends (toggleable on the top bar), drag header or resize edges/corners, press `Esc` to collapse.
   - **Overview Panel, `/save` Skill & Settings**: Quick 2×2 top grid + artifact right-click reveal; type `/save` before `/compact` or opening a new chat to persist conclusions and next steps to `<project>/docs/` (open a new conversation or restart Antigravity once if `/save` does not appear immediately in the `/` list); open **Settings → Codex Theme** (`设置 → Codex 主题`) to switch light/dark presets or toggle any module (including opt-in Activity View `⌥⌘U` / `Ctrl+Alt+U` and Ghost Text).
3. **First-time restart tip (only if `cdpStatus === "missing_opt_in_flag"`)**: Ask the user to quit (`⌘Q` on macOS) and reopen Antigravity once so the background relay attaches `--remote-debugging-port=0` automatically.
4. **Uninstall / Restore anytime**: `node ~/.gemini/antigravity/codex-theme/install.mjs uninstall`

## 5. Verification Checklist (For Maintainers / Contributors)
After editing any file under `core/`, always regenerate `core/manifest.json` before running checks or tests:
```bash
node install.mjs build-manifest
npm run check
npm test
```
