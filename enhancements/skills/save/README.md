# `/save` — Lightweight Context Handoff Skill (EN / ZH)

> **Optional companion skill** bundled with `antigravity-codex-theme` (Fork). It does not touch `core/` and works independently across **Google Antigravity**, **Claude Code**, and **Codex CLI** on Windows, macOS, and Linux.

---

## Why Use `/save`?

- **Prevent long-session amnesia**: Persist decisions, data definitions, modified files, and running daemons/ports into `<project>/docs/` before running `/compact` or switching threads.
- **Keep project baselines clean**: Strictly separates `finalized` outcomes from `checkpoint` notes so half-finished debugging never overwrites stable project summaries.
- **Avoid repeating failed paths**: Captures ruled-out approaches and `> [!WARNING]` pitfalls, plus a concrete **"First Step Next Session"** with 1–2 files to read and 1 runnable health-check command.
- **Zero-subcommand ergonomics**: Call `/save` directly or follow it with natural language (e.g., `/save focus on auth debugging`, `/save preview only`, `/save 重点记一下踩坑`).

---

## Files in This Folder

| File | Language | Purpose |
|---|---|---|
| [`SKILL.md`](./SKILL.md) | English (Default) | Ready-to-install skill definition for Antigravity, Claude Code, and Codex CLI |
| [`SKILL.zh.md`](./SKILL.zh.md) | 简体中文 | Generic Chinese edition (copy as `SKILL.md` when installing) |

---

## Quick Installation

Copy the skill folder to your agent's local skills directory (replace `~/.gemini/...` with `%USERPROFILE%\...` on Windows PowerShell):

### 1. Google Antigravity
- Auto-installed by `npm run sync:enhancements` into **`~/.gemini/config/skills/save/SKILL.md`** (Antigravity's official global skills discovery directory; existing custom `/save` files without the managed marker are never overwritten).
- Or copy manually: put `SKILL.md` (English) or rename `SKILL.zh.md` to `SKILL.md` (Chinese) inside `~/.gemini/config/skills/save/`.

### 2. Claude Code
```bash
mkdir -p ~/.claude/skills/save
cp enhancements/skills/save/SKILL.md ~/.claude/skills/save/SKILL.md
# For Chinese edition:
# cp enhancements/skills/save/SKILL.zh.md ~/.claude/skills/save/SKILL.md
```

### 3. Codex CLI
```bash
mkdir -p ~/.codex/skills/save
cp enhancements/skills/save/SKILL.md ~/.codex/skills/save/SKILL.md
# For Chinese edition:
# cp enhancements/skills/save/SKILL.zh.md ~/.codex/skills/save/SKILL.md
```

*(Windows PowerShell example)*
```powershell
New-Item -ItemType Directory -Force "$HOME\.codex\skills\save" | Out-Null
Copy-Item ".\enhancements\skills\save\SKILL.md" "$HOME\.codex\skills\save\SKILL.md"
```

---

## Usage Examples

- **Auto mode**:
  `/save`
- **Scoped aspect / debugging handoff**:
  `/save focus on composer modal keybindings and CDP tests`
- **Dry-run preview without touching disk**:
  `/save preview only, do not write files yet`
- **Mark incomplete work safely (中文示例)**:
  `/save 标为未完成断点，先存本地别改 README`
