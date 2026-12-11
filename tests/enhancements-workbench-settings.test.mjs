/**
 * tests/enhancements-workbench-settings.test.mjs
 * Tests for Workbench Settings Panel integration: preference normalization, bilingual HTML rendering, and syntax checks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PANEL_PATH = path.join(ROOT, 'enhancements', 'ui', 'workbench-settings-panel.js');

const require = createRequire(import.meta.url);
const wb = require(PANEL_PATH);

test('normalizeWorkbenchPrefs defaults all 6 enhancements to enabled unless strictly false', () => {
  assert.deepEqual(wb.normalizeWorkbenchPrefs(null), {
    composerExpand: true,
    sidebarProjectDrag: true,
    mentionMenu: true,
    fileContextMenu: true,
    overviewPanel: true,
    scopedUiI18n: true,
  });

  assert.deepEqual(wb.normalizeWorkbenchPrefs({ composerExpand: false, mentionMenu: 0, fileContextMenu: false }), {
    composerExpand: false,
    sidebarProjectDrag: true,
    mentionMenu: true,
    fileContextMenu: false,
    overviewPanel: true,
    scopedUiI18n: true,
  });

  assert.deepEqual(wb.normalizeComposerSubPrefs(null), { enterMode: 'enter_newline', customRect: null, glassLevel: 65 });
  assert.deepEqual(wb.normalizeComposerSubPrefs({ enterMode: 'enter_send', customRect: { width: 900 }, glassLevel: 120 }), {
    enterMode: 'enter_send',
    customRect: { width: 900 },
    glassLevel: 100,
  });
  assert.equal(wb.normalizeComposerSubPrefs({ glassLevel: -5 }).glassLevel, 0);
});

test('buildSettingsSectionHtml renders native Codex section controls in ZH and EN', () => {
  const zhHtml = wb.buildSettingsSectionHtml({
    prefs: { composerExpand: true, fileContextMenu: false },
    composerPrefs: { enterMode: 'enter_newline' },
    zh: true,
  });
  assert.ok(zhHtml.includes('工作台增强'));
  assert.ok(zhHtml.includes('毛玻璃大输入框'));
  assert.ok(zhHtml.includes('data-agy-wb-mod="composerExpand"'));
  assert.ok(zhHtml.includes('data-agy-wb-mod="fileContextMenu"'));
  assert.ok(zhHtml.includes('data-agy-wb-enter="enter_newline" aria-pressed="true"'));
  assert.ok(zhHtml.includes('data-agy-wb-reset="1"'));
  assert.ok(zhHtml.includes('data-agy-wb-glass="1"'));
  assert.ok(zhHtml.includes('65%'));
  assert.ok(!zhHtml.includes('data-agy-wb-sub="composer" hidden'));

  const offHtml = wb.buildSettingsSectionHtml({
    prefs: { composerExpand: false },
    composerPrefs: { enterMode: 'enter_send' },
    zh: false,
  });
  assert.ok(offHtml.includes('Workbench Enhancements'));
  assert.ok(offHtml.includes('data-agy-wb-sub="composer" hidden'));
  assert.ok(offHtml.includes('data-agy-wb-enter="enter_send" aria-pressed="true"'));

  execFileSync(process.execPath, ['--check', PANEL_PATH], { stdio: 'pipe' });
});
