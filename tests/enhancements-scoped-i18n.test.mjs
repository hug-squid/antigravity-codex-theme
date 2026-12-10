/**
 * tests/enhancements-scoped-i18n.test.mjs
 * Tests for scoped ask-question, model thinking-effort & aria-label localization.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SCOPED_PATH = path.join(ROOT, 'enhancements', 'ui', 'scoped-ui-i18n.js');
const SYNC_PATH = path.join(ROOT, 'enhancements', 'sync-user-layer.js');
const MP_DICT_PATH = path.join(ROOT, 'enhancements', 'data', 'marketplace-zh-dict.json');

const require = createRequire(import.meta.url);
const mod = require(SCOPED_PATH);

function makeEl(tag, attrs = {}, text = '') {
  const attrMap = Object.assign(Object.create(null), attrs);
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    isConnected: true,
    isContentEditable: false,
    parentElement: null,
    childNodes: [],
    getAttribute(n) {
      return Object.prototype.hasOwnProperty.call(attrMap, n) ? attrMap[n] : null;
    },
    setAttribute(n, v) {
      attrMap[n] = String(v);
    },
    matches(sel) {
      return sel.split(',').some((part) => {
        const s = part.trim();
        const mAttr = s.match(/^\[([a-z0-9_-]+)(?:="([^"]*)")?\]$/i);
        if (!mAttr) return el.tagName.toLowerCase() === s.toLowerCase();
        const val = el.getAttribute(mAttr[1]);
        if (mAttr[2] === undefined) return val !== null;
        return val === mAttr[2];
      });
    },
    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.childNodes) {
          if (c.nodeType === 1) {
            if (c.matches(sel)) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  };
  if (text) {
    el.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: el });
  }
  return el;
}

test('translateAskOptionText handles leading and trailing Recommended tags', () => {
  assert.equal(mod.translateAskOptionText('(Recommended) 全局安装'), '（推荐）全局安装');
  assert.equal(mod.translateAskOptionText('(Recommended) Install globally'), '（推荐） Install globally');
  assert.equal(mod.translateAskOptionText('Option A (Recommended)'), 'Option A（推荐）');
  assert.equal(mod.translateAskOptionText('Normal option text'), null);
});

test('translateEffortText and translateMoreOptionsAria enforce scoped guards', () => {
  assert.equal(mod.translateEffortText('Minimal', false), '极低');
  assert.equal(mod.translateEffortText('Low', false), '低');
  assert.equal(mod.translateEffortText('Medium', false), '中');
  assert.equal(mod.translateEffortText('High', false), '高');
  assert.equal(mod.translateEffortText('Extra High', false), '超高');
  assert.equal(mod.translateEffortText('XHigh', false), '超高');
  assert.equal(mod.translateEffortText('Max', false), '最高');
  assert.equal(mod.translateEffortText(' Gemini 4 Neon High', true), ' Gemini 4 Neon 高');
  assert.equal(mod.translateEffortText('High priority task', true), null);
  assert.equal(mod.translateEffortText('Low latency mode', true), null);
  assert.equal(mod.translateMoreOptionsAria('More options for Canva'), '更多「Canva」选项');
  assert.equal(mod.translateMoreOptionsAria('Application Menu'), null);
});

test('scoped-ui-i18n translates ask-question, efforts, and aria-labels without touching unrelated words', () => {
  let enabled = true;
  const doc = makeEl('html');
  const body = makeEl('body');
  doc.appendChild(body);
  doc.body = body;
  doc.documentElement = doc;
  doc.readyState = 'complete';
  doc.addEventListener = () => {};

  const askCard = makeEl('div');
  askCard.appendChild(makeEl('button', { 'data-testid': 'ask-question-collapse-button' }, 'v'));
  const askOpt = makeEl('div', { 'data-testid': 'ask-question-option-text' }, '(Recommended) Install globally');
  const askHover = makeEl('div', { 'data-testid': 'ask-question-option-hover-card' }, '(Recommended) Install globally');
  const askSkipBtn = makeEl('button', {}, 'Skip');
  askCard.appendChild(askOpt);
  askCard.appendChild(askHover);
  askCard.appendChild(askSkipBtn);
  body.appendChild(askCard);

  const modelMenu = makeEl('div', { role: 'menu' });
  const opusRow = makeEl('div', { role: 'menuitem', 'data-model-base': 'Claude Opus 5.5' });
  opusRow.appendChild(makeEl('span', {}, 'Claude Opus 5.5'));
  const opusEff = makeEl('span', {}, 'Medium');
  opusRow.appendChild(opusEff);
  const orchRow = makeEl('div', { role: 'menuitem' });
  const orchSpan = makeEl('span', {}, 'Orchestrator Gemini 4 Neon High');
  orchRow.appendChild(orchSpan);
  modelMenu.appendChild(opusRow);
  modelMenu.appendChild(orchRow);
  body.appendChild(modelMenu);

  const effortSub = makeEl('div', { role: 'menu' });
  const effLow = makeEl('div', { role: 'menuitemradio', 'data-effort': 'low' }, 'Low');
  const effMed = makeEl('div', { role: 'menuitemradio', 'data-effort': 'medium' }, 'Medium');
  const effHigh = makeEl('div', { role: 'menuitemradio', 'data-effort': 'high' }, 'High');
  effortSub.appendChild(effLow);
  effortSub.appendChild(effMed);
  effortSub.appendChild(effHigh);
  body.appendChild(effortSub);

  const trig = makeEl('button', {
    'data-testid': 'model-selector-trigger',
    'data-model-label': 'Orchestrator Gemini 4 Neon High',
  });
  const trigSpan = makeEl('span', {}, ' Gemini 4 Neon High');
  trig.appendChild(makeEl('span', {}, 'Orchestrator'));
  trig.appendChild(trigSpan);
  body.appendChild(trig);

  const canvaMoreBtn = makeEl('button', { 'aria-label': 'More options for Canva' }, '...');
  const unrelatedDiv = makeEl('div', {}, 'High');
  const unrelatedSkipBtn = makeEl('button', {}, 'Skip');
  body.appendChild(canvaMoreBtn);
  body.appendChild(unrelatedDiv);
  body.appendChild(unrelatedSkipBtn);

  const win = {
    document: doc,
    __AGY_ZH_API__: { isEnabled: () => enabled },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
  };
  win.window = win;

  vm.runInNewContext(fs.readFileSync(SCOPED_PATH, 'utf8'), {
    window: win,
    document: doc,
    MutationObserver: win.MutationObserver,
    setTimeout,
    clearTimeout,
    console,
  });

  assert.equal(askOpt.childNodes[0].nodeValue, '（推荐） Install globally');
  assert.equal(askHover.childNodes[0].nodeValue, '（推荐） Install globally');
  assert.equal(askSkipBtn.childNodes[0].nodeValue, '跳过');
  assert.equal(opusEff.childNodes[0].nodeValue, '中');
  assert.equal(orchSpan.childNodes[0].nodeValue, 'Orchestrator Gemini 4 Neon 高');
  assert.equal(effLow.childNodes[0].nodeValue, '低');
  assert.equal(effMed.childNodes[0].nodeValue, '中');
  assert.equal(effHigh.childNodes[0].nodeValue, '高');
  assert.equal(trigSpan.childNodes[0].nodeValue, ' Gemini 4 Neon 高');
  assert.equal(trig.getAttribute('data-model-label'), 'Orchestrator Gemini 4 Neon High');
  assert.equal(canvaMoreBtn.getAttribute('aria-label'), '更多「Canva」选项');
  assert.equal(unrelatedDiv.childNodes[0].nodeValue, 'High');
  assert.equal(unrelatedSkipBtn.childNodes[0].nodeValue, 'Skip');

  enabled = false;
  win.__AGY_SCOPED_I18N__.scan(doc);
  assert.equal(askOpt.childNodes[0].nodeValue, '(Recommended) Install globally');
  assert.equal(effHigh.childNodes[0].nodeValue, 'High');
  assert.equal(trigSpan.childNodes[0].nodeValue, ' Gemini 4 Neon High');
  assert.equal(canvaMoreBtn.getAttribute('aria-label'), 'More options for Canva');
  win.__AGY_SCOPED_I18N__.destroy();
});

test('marketplace dict entries, syntax checks and sync-user-layer wiring pass', () => {
  const mpDict = JSON.parse(fs.readFileSync(MP_DICT_PATH, 'utf8'));
  assert.equal(mpDict.uiAndCategories['Other (write your answer)'], '其他（填写你的回答）');
  assert.equal(mpDict.uiAndCategories['Application Menu'], '应用菜单');
  assert.equal(mpDict.uiAndCategories['Maximize Pane'], '最大化窗格');
  assert.equal(mpDict.uiAndCategories['Table options'], '表格选项');
  assert.ok(mpDict.uiAndCategories['Controls how much time and quota the model spends reasoning before responding. Higher effort improves accuracy on hard problems, at the cost of slower responses and higher quota use.']);

  execFileSync(process.execPath, ['--check', SCOPED_PATH], { stdio: 'pipe' });
  execFileSync(process.execPath, ['--check', SYNC_PATH], { stdio: 'pipe' });
  const syncSrc = fs.readFileSync(SYNC_PATH, 'utf8');
  assert.ok(syncSrc.includes('scoped-ui-i18n.js'));
  assert.ok(syncSrc.includes('__AGY_SCOPED_I18N__'));
});
