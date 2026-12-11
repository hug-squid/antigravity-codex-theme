/**
 * tests/enhancements-composer-expand.test.mjs
 * Tests for Frosted-Glass Expandable Composer Modal: geometry, 8-dir resize, Enter routing, and CSS hygiene.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const COMPOSER_PATH = path.join(ROOT, 'enhancements', 'ui', 'composer-expand-modal.js');

const require = createRequire(import.meta.url);
const ce = require(COMPOSER_PATH);

test('computeDefaultRect, clampRect, drag and 8-direction resize preserve bounds and anchors', () => {
  const def = ce.computeDefaultRect(1600, 1000);
  assert.deepEqual(def, { width: 1088, height: 640, left: 256, top: 180 });

  const clamped = ce.clampRect({ left: -100, top: 9999, width: 100, height: 9000 }, 1400, 900);
  assert.equal(clamped.left, 16);
  assert.equal(clamped.width, 420);
  assert.equal(clamped.height, 868);
  assert.equal(clamped.top, 16);

  const dragged = ce.computeDraggedRect({ left: 300, top: 200, width: 800, height: 500 }, -1500, 900, 1400, 900);
  assert.equal(dragged.top, 836);
  assert.equal(dragged.left, -720);

  const base = { left: 200, top: 150, width: 600, height: 400 };
  for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const r = ce.computeResizedRect(base, dir, -25, 30, 1400, 900);
    assert.ok(r.width >= ce.MIN_WIDTH);
    assert.ok(r.height >= ce.MIN_HEIGHT);
    if (!dir.includes('w')) assert.equal(r.left, base.left);
    if (!dir.includes('n')) assert.equal(r.top, base.top);
    if (dir.includes('w') && !dir.includes('e')) assert.equal(r.left + r.width, base.left + base.width);
    if (dir.includes('n') && !dir.includes('s')) assert.equal(r.top + r.height, base.top + base.height);
  }
});

test('decideEnterKeyAction routes Enter modes accurately and CSS passes hygiene checks', () => {
  assert.equal(ce.decideEnterKeyAction({ expanded: false, enterMode: 'enter_newline', key: 'Enter' }), 'passthrough');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_newline', key: 'Enter', isComposing: true }), 'passthrough');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_newline', key: 'Enter', menuOpen: true }), 'passthrough');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_newline', key: 'Enter' }), 'insert_newline');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_newline', key: 'Enter', ctrlKey: true }), 'send');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_newline', key: 'Enter', metaKey: true }), 'send');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_send', key: 'Enter' }), 'send_native');
  assert.equal(ce.decideEnterKeyAction({ expanded: true, enterMode: 'enter_send', key: 'Enter', shiftKey: true }), 'passthrough');

  assert.deepEqual(ce.normalizePrefs(null), { enterMode: 'enter_newline', customRect: null });
  assert.deepEqual(ce.countTextStats('line1\nline2'), { chars: 11, lines: 2 });

  const cmdToken = { type: 'INSERT_LINE_BREAK_COMMAND' };
  let dispatched = false;
  const mockEd = {
    __lexicalEditor: {
      _commands: new Map([[cmdToken, new Set()]]),
      dispatchCommand(c, payload) {
        dispatched = c === cmdToken && payload === false;
        return dispatched;
      },
    },
  };
  assert.equal(ce.dispatchLexicalLineBreak(mockEd), true);
  assert.equal(dispatched, true);
  let fallbackHit = false;
  assert.equal(ce.dispatchLexicalLineBreak({}, () => { fallbackHit = true; return true; }), true);
  assert.equal(fallbackHit, true);

  assert.equal(
    ce.isVisiblePopupElement({ style: { display: 'block' }, getBoundingClientRect: () => ({ width: 0, height: 0 }) }),
    false
  );
  assert.equal(
    ce.isVisiblePopupElement({ style: { display: 'block' }, getBoundingClientRect: () => ({ width: 240, height: 180 }) }),
    true
  );

  const css = ce.buildComposerExpandCss();
  assert.equal(/transition\s*:\s*all\b/i.test(css), false);
  assert.ok(css.includes('backdrop-filter'));
  assert.ok(css.includes('[data-agy-ce-resize="se"]::after'));
  assert.ok(css.includes('[data-base-ui-portal] > *'));
  assert.ok(css.includes('[data-floating-ui-portal] > *'));
  execFileSync(process.execPath, ['--check', COMPOSER_PATH], { stdio: 'pipe' });
});

test('resolveToggleMountAnchor supports empty-chat fallbacks and findComposerRoot works without .surface-composer', () => {
  const ctxParent = { id: 'ctx-parent' };
  const ctxCard = {
    querySelector: (sel) => (sel.includes('context-usage-indicator') ? { parentElement: ctxParent } : null),
  };
  assert.deepEqual(ce.resolveToggleMountAnchor(ctxCard), { container: ctxParent, refNode: null });

  const permParent = { id: 'perm-parent' };
  const permCard = {
    querySelector: (sel) => (sel.includes('permissions-selector-trigger') ? { parentElement: permParent } : null),
  };
  assert.deepEqual(ce.resolveToggleMountAnchor(permCard), { container: permParent, refNode: null });

  const sendParent = { id: 'send-parent' };
  const sendBtn = { id: 'send-btn', parentElement: sendParent };
  const noCtxCard = {
    querySelector: (sel) => (sel.includes('button[type="submit"]') ? sendBtn : null),
  };
  assert.deepEqual(ce.resolveToggleMountAnchor(noCtxCard), { container: sendParent, refNode: null });

  const footerRight = { tagName: 'DIV', id: 'footer-right' };
  const footerEl = { id: 'footer', children: [{ tagName: 'DIV', id: 'footer-left' }, footerRight] };
  const footerOnlyCard = {
    querySelector: (sel) => (sel === '.agy-composer-footer' ? footerEl : null),
  };
  assert.deepEqual(ce.resolveToggleMountAnchor(footerOnlyCard), { container: footerRight, refNode: null });

  const boxRoot = { id: 'agent-input-box' };
  assert.equal(ce.findComposerRoot({ closest: (s) => (s === '[data-testid="agent-input-box"]' ? boxRoot : null) }), boxRoot);
  const standaloneCard = { closest: () => null };
  assert.equal(ce.findComposerRoot(standaloneCard), standaloneCard);
});

test('isIgnoredMutationTarget skips self-owned nodes and toggle SVG stays idempotent', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(COMPOSER_PATH, 'utf8');
  assert.ok(src.includes('data-agy-ce-state'));
  assert.ok(src.includes("pointerEvents = 'none'"));

  const mk = (attrs, id = '') => ({
    nodeType: 1,
    id,
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    closest: () => null,
  });
  assert.equal(ce.isIgnoredMutationTarget(mk({ 'data-agy-ce-toggle': '1' })), true);
  assert.equal(ce.isIgnoredMutationTarget(mk({ 'data-agy-ce-header': '1' })), true);
  assert.equal(ce.isIgnoredMutationTarget(mk({ 'data-agy-ce-resize': 'se' })), true);
  assert.equal(ce.isIgnoredMutationTarget(mk({}, ce.BACKDROP_ID)), true);
  assert.equal(ce.isIgnoredMutationTarget(mk({ class: 'surface-composer' })), false);
});
