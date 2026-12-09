/**
 * tests/enhancements-sidebar-project-view.test.mjs
 * Tests for in-place native sidebar project drag-and-drop & Activity View sync.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MOD_PATH = path.join(ROOT, 'enhancements', 'ui', 'sidebar-project-view.js');
const SYNC_PATH = path.join(ROOT, 'enhancements', 'sync-user-layer.js');

const require = createRequire(import.meta.url);
const pv = require(MOD_PATH);

function makeFakeEl(attrs, rect, children) {
  const map = Object.assign(Object.create(null), attrs || {});
  return {
    style: { display: 'block' },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : null;
    },
    getBoundingClientRect() {
      return rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    },
    querySelectorAll(sel) {
      const m = sel.match(/^\[([^\]]+)\]$/);
      if (!m || !Array.isArray(children)) return [];
      return children.filter((c) => c.getAttribute(m[1]) != null);
    },
  };
}

test('normalizeViewState migrates legacy fields cleanly', () => {
  const stLegacy = pv.normalizeViewState({
    open: true,
    collapsed: { p1: true },
    overrides: { c1: 'p2', c2: 'outside-of-project' },
  });
  assert.equal(stLegacy.version, 1);
  assert.equal(stLegacy.open, undefined);
  assert.equal(stLegacy.overrides.c1, 'p2');
  assert.equal(stLegacy.overrides.c2, pv.STANDALONE_ID);
  assert.deepEqual(Object.keys(stLegacy.originals), []);
});

test('setProjectOverrideInState tracks chained moves and reverts to native origin', () => {
  let st = pv.normalizeViewState({});
  st = pv.setProjectOverrideInState(st, 'c1', 'p2', 'p1');
  assert.equal(st.overrides.c1, 'p2');
  assert.equal(st.originals.c1, 'p1');

  st = pv.setProjectOverrideInState(st, 'c1', 'p3', 'p2');
  assert.equal(st.overrides.c1, 'p3');
  assert.equal(st.originals.c1, 'p1');

  st = pv.setProjectOverrideInState(st, 'c1', 'p1', 'p3');
  assert.equal(Object.prototype.hasOwnProperty.call(st.overrides, 'c1'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(st.originals, 'c1'), false);

  st = pv.setProjectOverrideInState(st, 'c2', pv.STANDALONE_ID, 'p1');
  assert.equal(st.overrides.c2, pv.STANDALONE_ID);
  assert.equal(pv.toReduxProjectId(pv.STANDALONE_ID), 'outside-of-project');
});

test('computeReduxPatches generates minimal idempotent Redux optimistic patches', () => {
  const summaries = {
    c1: { trajectoryMetadata: { projectId: 'p1' } },
    c2: { trajectoryMetadata: { projectId: 'p3' } },
    c3: { trajectoryMetadata: { projectId: 'p1' } },
  };
  const originals = {};
  const overrides = {
    c1: 'p2',
    c2: pv.STANDALONE_ID,
    c3: 'p1',
    missing_cid: 'p2',
  };
  const patchRes = pv.computeReduxPatches(summaries, overrides, originals);
  assert.equal(patchRes.originalsUpdated, true);
  assert.equal(originals.c1, 'p1');
  assert.equal(originals.c2, 'p3');
  assert.deepEqual(patchRes.patches, [
    { cascadeId: 'c1', targetProjectId: 'p2', reduxProjectId: 'p2' },
    { cascadeId: 'c2', targetProjectId: pv.STANDALONE_ID, reduxProjectId: 'outside-of-project' },
  ]);
});

test('resolveNativeDropTarget resolves rects under pointer-events:none and enforces exclusions', () => {
  const names = { p1: 'Project Alpha', p2: 'Project Beta' };
  const listEl = makeFakeEl(
    { 'data-testid': 'conversation-list-sidebar' },
    { left: 0, top: 100, right: 280, bottom: 700, width: 280, height: 600 }
  );
  const pinnedHdr = makeFakeEl(
    { 'data-sidebar-section-drop-id': 'pinned' },
    { left: 8, top: 110, right: 272, bottom: 134, width: 264, height: 24 }
  );
  const p1Hdr = makeFakeEl(
    { 'data-sidebar-section-drop-id': 'p1' },
    { left: 8, top: 150, right: 272, bottom: 186, width: 264, height: 36 }
  );
  const p2Hdr = makeFakeEl(
    { 'data-sidebar-section-drop-id': 'p2' },
    { left: 8, top: 200, right: 272, bottom: 236, width: 264, height: 36 }
  );
  const p2Row = makeFakeEl(
    { 'data-sidebar-row-id': 'c99', 'data-sidebar-section-id': 'p2' },
    { left: 12, top: 240, right: 272, bottom: 272, width: 260, height: 32 }
  );
  const dockChipP2 = makeFakeEl(
    { 'data-agy-pv-dock-pid': 'p2', 'data-agy-pv-dock-pname': 'Project Beta' },
    { left: 100, top: 20, right: 190, bottom: 48, width: 90, height: 28 }
  );
  const dockEl = makeFakeEl(
    { id: pv.DROP_DOCK_ID },
    { left: 8, top: 8, right: 260, bottom: 60, width: 252, height: 52 },
    [dockChipP2]
  );

  const fakeDoc = {
    getElementById(id) {
      return id === pv.DROP_DOCK_ID ? dockEl : null;
    },
    querySelector(sel) {
      return sel === '[data-testid="conversation-list-sidebar"]' ? listEl : null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-sidebar-section-drop-id]') return [pinnedHdr, p1Hdr, p2Hdr];
      if (sel === '[data-sidebar-row-id][data-sidebar-section-id]') return [p2Row];
      return [];
    },
  };

  const dragFromP1 = { cascadeId: 'c1', effectiveProjectId: 'p1', inAv: false };
  dockEl.style.display = 'none';

  const hitHdr = pv.resolveNativeDropTarget({ x: 50, y: 218 }, dragFromP1, names, fakeDoc);
  assert.ok(hitHdr && hitHdr.projectId === 'p2' && hitHdr.projectName === 'Project Beta' && hitHdr.isNativeHeader);

  const hitRow = pv.resolveNativeDropTarget({ x: 50, y: 256 }, dragFromP1, names, fakeDoc);
  assert.ok(hitRow && hitRow.projectId === 'p2' && hitRow.el === p2Hdr && hitRow.isNativeRow);

  const hitGap = pv.resolveNativeDropTarget({ x: 50, y: 238 }, dragFromP1, names, fakeDoc);
  assert.ok(hitGap && hitGap.projectId === 'p2' && hitGap.el === p2Hdr);

  assert.equal(pv.resolveNativeDropTarget({ x: 350, y: 218 }, dragFromP1, names, fakeDoc), null);
  assert.equal(pv.resolveNativeDropTarget({ x: 50, y: 168 }, dragFromP1, names, fakeDoc), null);
  assert.equal(pv.resolveNativeDropTarget({ x: 50, y: 120 }, dragFromP1, names, fakeDoc), null);

  dockEl.style.display = 'block';
  const hitAvDock = pv.resolveNativeDropTarget(
    { x: 130, y: 34 },
    { cascadeId: 'c1', effectiveProjectId: 'p1', inAv: true },
    names,
    fakeDoc
  );
  assert.ok(hitAvDock && hitAvDock.projectId === 'p2' && hitAvDock.isDock);
});

test('sidebar-project-view and sync-user-layer pass syntax check and wiring invariants', () => {
  execFileSync(process.execPath, ['--check', MOD_PATH], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', SYNC_PATH], { stdio: 'pipe' });
  const syncSrc = fs.readFileSync(SYNC_PATH, 'utf8');
  assert.ok(syncSrc.includes('sidebar-project-view.js'));
  assert.ok(syncSrc.includes('__AGY_PROJ_VIEW__'));
  assert.equal(syncSrc.includes('__agy_proj_view_toggle_btn__'), false);
  assert.equal(syncSrc.includes('#__agy_proj_view__'), false);
});
