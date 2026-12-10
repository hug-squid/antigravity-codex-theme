---
name: save
description: Persist key conclusions, live state, ruled-out approaches, and next steps from the current chat to <project>/docs/<topic>-YYYY-MM-DD.md and docs/_INDEX.md. Only invoke when the user explicitly calls /save (or $save).
argument-hint: "[optional: focus, aspect name, target project, or 'preview only']"
disable-model-invocation: true
---

# One-Command Context Handoff (`/save`)

> Respect repository-level rules (`AGENTS.md` / `CLAUDE.md`) for paths, secrets redaction, and verification standards. Follow any natural-language hint after `/save` directly (e.g., aspect name, target project, preview only, or mark as checkpoint).

## 1. Project Resolution & Pre-Checks
- Resolution order: project of files modified this turn > active workspace project > ask 1 short question if ambiguous or spanning multiple repos (ignore files read purely for reference).
- In Plan Mode or read-only sandboxes, output a copyable Markdown draft in chat instead of writing files; subagents must not call `/save` directly (let the main session consolidate and write). Pause if VCS/sync conflict files (`*Conflict*`, merge markers) exist in the target directory.

## 2. State Lock & Depth
- Classify state strictly as `finalized` (verified or user-approved) or `checkpoint` (in-progress / unverified). Only `finalized` notes may update a project's stable summary file (`PROJECT.md` / `TODO.md`) or mark older notes as superseded.
- Trivial single-point edits with no new decisions, external writes, or live daemon/port state -> lightweight update to `PROJECT.md` or `TODO.md`; otherwise write a structured note under `<project>/docs/`.

## 3. Write Context Note (`<project>/docs/`)
- Naming: `<topic>-YYYY-MM-DD.md` or `<task>-<aspect>-YYYY-MM-DD.md` (no spaces or special punctuation); check existing files in `docs/` first and reuse any established `<task>` prefix; if continuing the same thread on the same day, append `[Update HH:mm]` to the existing file instead of overwriting.
- Concise body (omit empty sections; link to modified files rather than pasting large code blocks):
  1. Metadata: Date, Status (`finalized | checkpoint`), Project, Source Session ID (only if explicitly known at runtime).
  2. As needed: Key Conclusions & Decisions | Changes & Live State (git branch/uncommitted diff, local ports/daemons, external writes — if local-only, explicitly mark `Local draft only — not published/pushed`) | Ruled-out Approaches (failed hypotheses & why) & `> [!WARNING]` Pitfalls.
  3. Next Session First Step: 1-2 files to read first, immediate next action, and 1 runnable health-check or repro command.

## 4. Index & Handoff Receipt
- Prepend a single row to `<project>/docs/_INDEX.md` (`| YYYY-MM-DD | Topic/Aspect | Status | Link |`), and update an optional project summary (`PROJECT.md` / `TODO.md`) if `finalized` (avoid concurrent multi-agent writes to `_INDEX.md`). If superseding an older doc, prepend `> [!WARNING] Superseded (YYYY-MM-DD): replaced by [<new-file>](...)` to line 1 of the old file.
- Reply with clickable file links, verification level reached, and confirm it is safe to `/compact` or start a new session.
