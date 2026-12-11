/**
 * tests/enhancements-mention-menu.test.mjs
 * Tests for mention-menu-enhancer guards, dictionary hygiene, and isolated sync-user-layer build.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENH_DIR = path.join(ROOT, 'enhancements');
const MENTION_PATH = path.join(ENH_DIR, 'ui', 'mention-menu-enhancer.js');
const SYNC_PATH = path.join(ENH_DIR, 'sync-user-layer.js');

const require = createRequire(import.meta.url);
const mme = require(MENTION_PATH);

test('enhancement JS files pass node --check syntax verification', () => {
  for (const rel of [
    'enhancements/sync-user-layer.js',
    'enhancements/ui/mention-menu-enhancer.js',
    'enhancements/ui/file-link-context-menu.js',
    'enhancements/ui/sidebar-project-view.js',
  ]) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
});

test('sanitized dictionaries parse cleanly and exclude local paths or credential tokens', () => {
  const forbiddenRe = /C:\\\\Users\\\\|192\.168\.|ghp_[0-9A-Za-z]{10,}|sk-[0-9A-Za-z]{10,}|AIza[0-9A-Za-z_-]{10,}/i;
  for (const file of ['zh-dict.json', 'marketplace-zh-dict.json', 'command-zh-dict.json']) {
    const raw = fs.readFileSync(path.join(ENH_DIR, 'data', file), 'utf8');
    const parsed = JSON.parse(raw);
    assert.ok(parsed && typeof parsed === 'object', `${file} must parse as JSON object`);
    assert.equal(forbiddenRe.test(raw), false, `${file} must not contain local paths or credential tokens`);
  }
});

test('mention-menu-enhancer rejects Radix menus/dialogs and avoids tagging unmatched plain tooltips', () => {
  function makeStubEl(tag, attrs = {}, text = '') {
    const attrMap = Object.assign(Object.create(null), attrs);
    const el = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      id: attrMap.id || '',
      className: attrMap.class || '',
      isConnected: true,
      isContentEditable: false,
      style: {},
      parentElement: null,
      childNodes: [],
      childElementCount: 0,
      textContent: text,
      getAttribute(n) {
        return Object.prototype.hasOwnProperty.call(attrMap, n) ? attrMap[n] : null;
      },
      setAttribute(n, v) {
        attrMap[n] = String(v);
      },
      removeAttribute(n) {
        delete attrMap[n];
      },
      hasAttribute(n) {
        return Object.prototype.hasOwnProperty.call(attrMap, n);
      },
      querySelector(sel) {
        if (sel.includes('[role="menu"]')) {
          return this.childNodes.find((c) => c.nodeType === 1 && c.getAttribute('role') === 'menu') || null;
        }
        return null;
      },
      querySelectorAll() {
        return [];
      },
      appendChild(child) {
        child.parentElement = this;
        this.childNodes.push(child);
        if (child.nodeType === 1) this.childElementCount++;
        return child;
      },
    };
    if (text) {
      el.childNodes.push({ nodeType: 3, nodeValue: text, parentElement: el });
    }
    return el;
  }

  const fakeDoc = {
    readyState: 'complete',
    head: makeStubEl('head'),
    body: makeStubEl('body'),
    documentElement: makeStubEl('html'),
    getElementById: () => null,
    createElement: (tag) => makeStubEl(tag),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  const sandboxWindow = {
    document: fakeDoc,
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: () => {},
    removeEventListener: () => {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    __AGY_ZH_API__: { isEnabled: () => true },
    __AGY_CMD_ZH_DICT__: JSON.parse(fs.readFileSync(path.join(ENH_DIR, 'data', 'command-zh-dict.json'), 'utf8')),
  };
  sandboxWindow.window = sandboxWindow;
  sandboxWindow.document = fakeDoc;

  const code = fs.readFileSync(MENTION_PATH, 'utf8');
  vm.runInNewContext(code, {
    window: sandboxWindow,
    document: fakeDoc,
    localStorage: sandboxWindow.localStorage,
    MutationObserver: sandboxWindow.MutationObserver,
    setTimeout,
    clearTimeout,
    setInterval: sandboxWindow.setInterval,
    clearInterval: sandboxWindow.clearInterval,
    Node: function () {},
    HTMLElement: function () {},
    Element: function () {},
    console,
  });

  const api = sandboxWindow.__AGY_MENU_ENHANCER__;
  assert.ok(api && typeof api.translateNativePopover === 'function');

  try {
    const sbWrapper = makeStubEl('div', { 'data-radix-popper-content-wrapper': '' });
    const sbMenu = makeStubEl('div', { role: 'menu', 'data-testid': 'customize-sidebar-menu' });
    const sbItem = makeStubEl('div', { role: 'menuitem' }, 'Filters');
    sbMenu.appendChild(sbItem);
    sbWrapper.appendChild(sbMenu);

    assert.equal(api.translateNativePopover(sbWrapper, { reason: 'test' }), false);
    assert.equal(api.translateNativePopover(sbMenu, { reason: 'test' }), false);
    assert.equal(sbWrapper.getAttribute('data-agy-native-tip-zh'), null);
    assert.equal(sbMenu.getAttribute('data-agy-native-tip-zh'), null);

    const plainTip = makeStubEl('div', { role: 'tooltip' }, 'Unmatched Plain Tooltip Label');
    assert.equal(api.translateNativePopover(plainTip, { reason: 'test' }), false);
    assert.equal(plainTip.getAttribute('data-agy-native-tip-zh'), null);

    // Pure export helper check
    assert.equal(mme.isPathLikeText('C:/foo/bar.ts'), true);
    assert.equal(mme.isPathLikeText('Optimize layout performance'), false);
  } finally {
    api.destroy();
  }
});

test('sync-user-layer builds valid user/ artifacts inside an isolated AG_CODEX_THEME_DIR', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-codex-sync-test-'));
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-codex-home-test-'));
  try {
    const tmpCore = path.join(tmpDir, 'core');
    fs.mkdirSync(tmpCore, { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'core', 'i18n.json'), path.join(tmpCore, 'i18n.json'));

    const out = execFileSync(process.execPath, [SYNC_PATH], {
      env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome, AG_CODEX_THEME_DIR: tmpDir },
      encoding: 'utf8',
    });
    const summary = JSON.parse(out);
    assert.equal(summary.ok, true);
    assert.ok(summary.overrideCount >= 700, `Expected >= 700 override keys, got ${summary.overrideCount}`);
    assert.equal(summary.excludeI18nCount, 15);

    const customJsPath = path.join(tmpDir, 'user', 'custom.js');
    const customCssPath = path.join(tmpDir, 'user', 'custom.css');
    const overridePath = path.join(tmpDir, 'user', 'i18n.override.json');
    const configPath = path.join(tmpDir, 'user', 'config.json');

    assert.ok(fs.existsSync(customJsPath));
    assert.ok(fs.existsSync(customCssPath));
    assert.ok(fs.existsSync(overridePath));
    assert.ok(fs.existsSync(configPath));

    execFileSync(process.execPath, ['--check', customJsPath], { stdio: 'pipe' });

    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    assert.equal(cfg.modules.i18n, true);
    assert.equal(cfg.modules.customCss, true);
    assert.equal(cfg.modules.customJs, true);
    assert.ok(cfg.selectors.excludeI18n.includes('[data-agy-native-tip-zh="1"]'));
    assert.ok(cfg.selectors.excludeI18n.includes('#__agy_composer_backdrop__'));
    assert.ok(cfg.selectors.excludeI18n.includes('#__agy_workbench_settings_sec__'));

    assert.equal(summary.saveSkill.ok, true);
    assert.equal(summary.saveSkill.status, 'installed');
    assert.ok(fs.existsSync(summary.saveSkill.primaryPath));
    const installedSkillMd = fs.readFileSync(summary.saveSkill.primaryPath, 'utf8');
    assert.ok(installedSkillMd.includes('name: save'));
    assert.ok(installedSkillMd.includes('managed-by: antigravity-codex-theme:save-skill'));

    // Replace with custom unmanaged content and confirm re-sync preserves it without overwriting
    fs.writeFileSync(summary.saveSkill.primaryPath, '---\nname: save\n---\n# My Custom Save\n', 'utf8');
    const out2 = execFileSync(process.execPath, [SYNC_PATH], {
      env: { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome, AG_CODEX_THEME_DIR: tmpDir },
      encoding: 'utf8',
    });
    const summary2 = JSON.parse(out2);
    assert.equal(summary2.saveSkill.status, 'preserved_existing_custom');
    assert.ok(fs.readFileSync(summary.saveSkill.primaryPath, 'utf8').includes('# My Custom Save'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});
