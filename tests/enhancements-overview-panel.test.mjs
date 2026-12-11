/**
 * tests/enhancements-overview-panel.test.mjs
 * Tests for Overview Panel Enhancer: 2x2 quick grid, artifact localization, fiber path extraction, and CSS hygiene.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OVERVIEW_PATH = path.join(ROOT, 'enhancements', 'ui', 'overview-panel-enhancer.js');

const require = createRequire(import.meta.url);
const ov = require(OVERVIEW_PATH);

function makeEl(tag, opts = {}) {
  const attrs = Object.assign({}, opts.attrs || {});
  const el = {
    tagName: String(tag || 'DIV').toUpperCase(),
    textContent: opts.textContent || '',
    parentElement: opts.parentElement || null,
    children: [],
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
    },
    setAttribute(k, v) {
      attrs[k] = String(v);
    },
    removeAttribute(k) {
      delete attrs[k];
    },
    querySelector(sel) {
      const list = el.querySelectorAll(sel);
      return list.length ? list[0] : null;
    },
    querySelectorAll(sel) {
      const out = [];
      const matches = (node, s) => {
        if (!node) return false;
        if (s === 'button') return node.tagName === 'BUTTON';
        if (s === '.agy-hover-label') return (node.getAttribute('class') || '').split(/\s+/).includes('agy-hover-label');
        if (s === '[data-testid^="overview-panel-row-"]') {
          return (node.getAttribute('data-testid') || '').startsWith('overview-panel-row-');
        }
        const m = s.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
        if (m) return node.getAttribute(m[1]) === m[2];
        const m2 = s.match(/^\[([a-zA-Z0-9_-]+)\]$/);
        if (m2) return node.getAttribute(m2[1]) !== null;
        return false;
      };
      const walk = (node) => {
        for (const c of node.children || []) {
          if (matches(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(el);
      return out;
    },
  };
  if (opts.fiber) el.__reactFiber$test = opts.fiber;
  return el;
}

function append(parent, child) {
  child.parentElement = parent;
  parent.children.push(child);
  return child;
}

test('translateArtifactLabel, resolveSectionKey and extractArtifactPathFromFiber work cleanly', () => {
  assert.equal(ov.translateArtifactLabel('Implementation Plan'), '实施方案');
  assert.equal(ov.translateArtifactLabel('Walkthrough'), '验收走查');
  assert.equal(ov.translateArtifactLabel('Learning Proposal'), '学习提案');
  assert.equal(ov.translateArtifactLabel('Custom.md'), 'Custom.md');
  assert.equal(ov.resolveSectionKey('后台任务'), 'tasks');
  assert.equal(ov.resolveSectionKey('Artifacts'), 'artifacts');
  assert.equal(ov.resolveSectionKey('Other'), null);

  const fiberRow = makeEl('BUTTON', {
    fiber: { key: null, return: { key: null, return: { key: 'file:///C:/work/my%20docs/plan.md' } } },
  });
  assert.equal(ov.extractArtifactPathFromFiber(fiberRow), 'C:\\work\\my docs\\plan.md');
  const macFiberRow = makeEl('BUTTON', {
    fiber: { key: null, return: { key: 'file:///Users/alice/my%20docs/plan.md' } },
  });
  assert.equal(ov.extractArtifactPathFromFiber(macFiberRow), '/Users/alice/my docs/plan.md');
  assert.equal(ov.normalizeWinPath('/Users/alice/app.js:42:8'), '/Users/alice/app.js');
  const encodedWinRow = makeEl('BUTTON', {
    fiber: { key: null, return: { key: 'file:///c%3A/work/brain/walkthrough.md' } },
  });
  assert.equal(ov.extractArtifactPathFromFiber(encodedWinRow), 'c:\\work\\brain\\walkthrough.md');
  assert.equal(
    ov.normalizeWinPath('file:///C%3A/work/%E6%96%87%E6%A1%A3/plan.md'),
    'C:\\work\\文档\\plan.md'
  );
  assert.equal(ov.normalizeWinPath('/c:/work/plan.md'), 'c:\\work\\plan.md');
  assert.equal(ov.extractArtifactPathFromFiber(makeEl('BUTTON', { fiber: { key: 'https://example.com' } })), null);
});

test('enhanceOverviewPanel tags quickgrid, localizes artifacts safely, binds fiber path and guards CSS', () => {
  const panel = makeEl('DIV', { attrs: { 'data-testid': 'overview-panel' } });
  const quickGroup = append(panel, makeEl('DIV'));
  for (const id of ['review', 'files', 'terminal', 'plugins']) {
    append(quickGroup, makeEl('BUTTON', { attrs: { 'data-testid': 'overview-panel-row-' + id } }));
  }

  const secBtn = append(panel, makeEl('BUTTON'));
  append(secBtn, makeEl('SPAN', { attrs: { class: 'agy-hover-label' }, textContent: '交付工件' }));

  const taskRow = append(panel, makeEl('DIV', { attrs: { 'data-testid': 'background-task-row', role: 'button' } }));
  append(taskRow, makeEl('SVG', { attrs: { 'data-testid': 'status-task-running' } }));
  append(taskRow, makeEl('SPAN', { attrs: { class: 'agy-hover-label' }, textContent: 'Background daemon worker' }));

  const artRow = append(panel, makeEl('BUTTON', {
    attrs: { 'data-testid': 'artifact-row', title: 'Summary text' },
    fiber: { key: null, return: { key: 'file:///C:/work/brain/walkthrough.md' } },
  }));
  const artLabel = append(artRow, makeEl('SPAN', { attrs: { class: 'agy-hover-label' }, textContent: 'Walkthrough' }));

  const res = ov.enhanceOverviewPanel(panel, { i18nEnabled: true });
  assert.equal(res.ok, true);
  assert.equal(res.quickCount, 4);
  assert.equal(res.translatedArtifacts, 1);
  assert.equal(res.boundPaths, 1);
  assert.equal(res.runningTasks, 1);
  assert.equal(res.sectionButtons, 1);

  assert.equal(quickGroup.getAttribute('data-agy-ov-quickgrid'), '1');
  assert.equal(artLabel.textContent, '验收走查');
  assert.equal(artRow.getAttribute('title'), 'Summary text');
  assert.equal(artRow.getAttribute('data-file-path'), 'C:\\work\\brain\\walkthrough.md');
  assert.equal(taskRow.getAttribute('data-agy-ov-running'), '1');
  assert.equal(taskRow.getAttribute('title'), 'Background daemon worker');

  ov.enhanceOverviewPanel(panel, { i18nEnabled: false });
  assert.equal(artLabel.textContent, 'Walkthrough');

  assert.equal(/transition\s*:\s*all\b/i.test(ov.buildOverviewCss()), false);
  execFileSync(process.execPath, ['--check', OVERVIEW_PATH], { stdio: 'pipe' });
});
