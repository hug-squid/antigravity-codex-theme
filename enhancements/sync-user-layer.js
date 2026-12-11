#!/usr/bin/env node
'use strict';

/**
 * Sync Slash/At Menu Optimizer & Skills/Plugins Chinese Localization
 * from the enhancements/ layer
 * into antigravity-codex-theme's upgrade-safe user/ directory.
 *
 * Pure Node.js, zero external dependencies, completely idempotent.
 * Never modifies codex-theme/core/* or Antigravity's app.asar.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PROJECT_ROOT = __dirname;
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const UI_DIR = path.join(PROJECT_ROOT, 'ui');

const HOME_DIR = os.homedir();
const CODEX_THEME_DIR = process.env.AG_CODEX_THEME_DIR
  ? path.resolve(process.env.AG_CODEX_THEME_DIR)
  : path.join(HOME_DIR, '.gemini', 'antigravity', 'codex-theme');
const CODEX_CORE_I18N = path.join(CODEX_THEME_DIR, 'core', 'i18n.json');
const CODEX_USER_DIR = path.join(CODEX_THEME_DIR, 'user');

const ZH_DICT_PATH = path.join(DATA_DIR, 'zh-dict.json');
const CMD_ZH_DICT_PATH = path.join(DATA_DIR, 'command-zh-dict.json');
const MP_ZH_DICT_PATH = path.join(DATA_DIR, 'marketplace-zh-dict.json');
const LIVE_CACHE_PATH = path.join(DATA_DIR, 'live-translate-cache.json');
const USER_OVERRIDE_SRC_PATH = path.join(DATA_DIR, 'i18n-override.json');
const MENTION_ENHANCER_PATH = path.join(UI_DIR, 'mention-menu-enhancer.js');
const FILE_CTX_ENHANCER_PATH = path.join(UI_DIR, 'file-link-context-menu.js');
const SIDEBAR_PROJ_VIEW_PATH = path.join(UI_DIR, 'sidebar-project-view.js');
const SCOPED_I18N_ENHANCER_PATH = path.join(UI_DIR, 'scoped-ui-i18n.js');
const OVERVIEW_ENHANCER_PATH = path.join(UI_DIR, 'overview-panel-enhancer.js');
const COMPOSER_EXPAND_PATH = path.join(UI_DIR, 'composer-expand-modal.js');
const WORKBENCH_SETTINGS_PATH = path.join(UI_DIR, 'workbench-settings-panel.js');
const SKILLS_SRC_DIR = path.join(PROJECT_ROOT, 'skills', 'save');
const SAVE_SKILL_MANAGED_MARKER = '<!-- managed-by: antigravity-codex-theme:save-skill -->';

const EXCLUDE_I18N_TOKENS = [
  '[data-mention-menu]',
  '[data-chat-mention-menu]',
  '[data-testid="chat-mention-menu"]',
  '[data-agy-menu-filter-bar="1"]',
  '[data-agy-native-tip-zh="1"]',
  '#__agy_menu_detail_popover__',
  '#__agy_file_ctx_menu__',
  '#__agy_file_ctx_toast__',
  '#__agy_pv_drop_dock__',
  '#__agy_pv_drag_badge__',
  '#__agy_pv_toast__',
  '#__agy_composer_backdrop__',
  '[data-agy-ce-header="1"]',
  '[data-agy-ce-toggle="1"]',
  '#__agy_workbench_settings_sec__',
];

const SINGLE_WORD_UI_ALLOWLIST = new Set([
  'Skill',
  'Skills',
  'Plugin',
  'Plugins',
  'Extension',
  'Extensions',
  'Installed',
  'Marketplace',
  'Enabled',
  'Disabled',
  'Enable',
  'Disable',
  'Install',
  'Uninstall',
  'Configure',
  'Reload',
  'Browse',
  'Discover',
  'Customizations',
  'Workflows',
  'Subagents',
  'Hooks',
  'Connectors',
  'Connector',
  'Rules',
  'Servers',
  'Tools',
  'Add',
  'Remove',
  'Search',
  'Updates',
  'Details',
  'Overview',
  'Category',
  'Categories',
  'Featured',
  'Official',
  'Partners',
  'Global',
  'Workspace',
  'Project',
  'research',
]);

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function getSkillRootDirs() {
  const dirs = [
    path.join(HOME_DIR, '.codex', 'skills'),
    path.join(HOME_DIR, '.claude', 'skills'),
    path.join(HOME_DIR, '.agents', 'skills'),
    path.join(HOME_DIR, '.gemini', 'antigravity', 'builtin', 'skills'),
    path.join(HOME_DIR, '.gemini', 'config', 'skills'),
      ];
  const pluginsRoot = path.join(HOME_DIR, '.gemini', 'config', 'plugins');
  if (fs.existsSync(pluginsRoot)) {
    try {
      for (const p of fs.readdirSync(pluginsRoot)) {
        const sd = path.join(pluginsRoot, p, 'skills');
        if (fs.existsSync(sd)) dirs.push(sd);
      }
    } catch {}
  }
  return dirs.filter((d) => fs.existsSync(d));
}

function parseSkillFrontmatter(raw) {
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fmMatch) return null;
  const fm = fmMatch[1];

  const nameMatch = fm.match(/^name:\s*(.+)$/m);
  const name = nameMatch ? nameMatch[1].trim().replace(/^["']|["']$/g, '') : '';

  const lines = fm.split(/\r?\n/);
  let desc = '';
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^description:\s*(.*)$/);
    if (!m) continue;
    let first = m[1].trim();
    if (first === '>' || first === '|' || first === '>-' || first === '|-') {
      const block = [];
      for (let j = i + 1; j < lines.length; j++) {
        if (/^[a-zA-Z0-9_-]+:\s*/.test(lines[j])) break;
        if (lines[j].trim()) block.push(lines[j].trim());
      }
      desc = block.join(' ').trim();
    } else {
      const parts = [first];
      const startedQuote = first.startsWith('"') || first.startsWith("'");
      const endsQuote = (first.endsWith('"') && first.length > 1) || (first.endsWith("'") && first.length > 1);
      if (!(startedQuote && endsQuote)) {
        for (let j = i + 1; j < lines.length; j++) {
          if (/^[a-zA-Z0-9_-]+:\s*/.test(lines[j])) break;
          if (/^\s+/.test(lines[j]) && lines[j].trim()) {
            parts.push(lines[j].trim());
          } else {
            break;
          }
        }
      }
      desc = parts.join(' ').trim().replace(/^["']|["']$/g, '').replace(/\s+/g, ' ');
    }
    break;
  }

  return { name, desc };
}

function collectInstalledSkills() {
  const out = [];
  const seenMd = new Set();
  for (const dir of getSkillRootDirs()) {
    let subs = [];
    try {
      subs = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const sub of subs) {
      const mdPath = path.join(dir, sub, 'SKILL.md');
      const normPath = path.resolve(mdPath).toLowerCase();
      if (seenMd.has(normPath) || !fs.existsSync(mdPath)) continue;
      seenMd.add(normPath);
      try {
        const raw = fs.readFileSync(mdPath, 'utf8');
        const parsed = parseSkillFrontmatter(raw);
        if (!parsed) continue;
        out.push({
          folder: sub,
          name: parsed.name || sub,
          desc: parsed.desc || '',
        });
      } catch {}
    }
  }
  return out;
}

function isCleanI18nPair(en, zh) {
  if (typeof en !== 'string' || typeof zh !== 'string') return false;
  const k = en.trim();
  const v = zh.trim();
  if (!k || !v || k === v) return false;
  if (!/[A-Za-z]/.test(k)) return false;
  if (/[\u4e00-\u9fff]/.test(k)) return false;
  if (!/[\u4e00-\u9fff]/.test(v)) return false;
  if (/[\r\n]/.test(k)) return false;
  return true;
}

function isCleanLiveCachePair(en, zh) {
  if (!isCleanI18nPair(en, zh)) return false;
  if (en.length < 20 || !/\s/.test(en)) return false;
  if (/(?:添加(?:线性|条纹|上下文7)|描述法律引擎|Token）|Token（)/.test(zh)) return false;
  return true;
}

function buildI18nOverride(coreDict, cmdDict, mpDict, zhDict, liveCache, userOverrideSrc) {
  const coreExact = new Set(Object.keys(coreDict || {}));
  const coreLowerMulti = new Set();
  for (const k of coreExact) {
    if (/\s/.test(k)) coreLowerMulti.add(k.toLowerCase());
  }

  const out = Object.create(null);
  const outLowerMulti = new Set();
  const stats = {
    marketplaceUiAndCats: 0,
    marketplacePluginDescs: 0,
    installedSkillsMatched: 0,
    installedSkillDescsAdded: 0,
    cmdDictEnAdded: 0,
    zhDictExactAdded: 0,
    liveCacheAdded: 0,
    userOverrideAdded: 0,
  };

  function tryAdd(rawKey, rawVal, counterKey, forceOverwrite = false) {
    if (!isCleanI18nPair(rawKey, rawVal)) return false;
    const k = rawKey.trim();
    const v = rawVal.trim();

    if (!forceOverwrite) {
      if (coreExact.has(k)) return false;
      if (/\s/.test(k) && coreLowerMulti.has(k.toLowerCase())) return false;
      if (Object.prototype.hasOwnProperty.call(out, k)) return false;
      if (/\s/.test(k) && outLowerMulti.has(k.toLowerCase())) return false;
    }

    out[k] = v;
    if (/\s/.test(k)) outLowerMulti.add(k.toLowerCase());
    if (counterKey && Object.prototype.hasOwnProperty.call(stats, counterKey)) {
      stats[counterKey]++;
    }
    return true;
  }

  // Layer 1: Marketplace categories, shelves, UI & 118 plugin descriptions
  for (const [k, v] of Object.entries((mpDict && mpDict.uiAndCategories) || {})) {
    tryAdd(k, v, 'marketplaceUiAndCats');
  }
  for (const [k, v] of Object.entries((mpDict && mpDict.pluginsByExactDesc) || {})) {
    tryAdd(k, v, 'marketplacePluginDescs');
  }

  // Layer 2: Installed SKILL.md full descriptions + command-zh-dict.json en -> zh pairs
  const byName = (cmdDict && cmdDict.byName) || {};
  const builtin = (cmdDict && cmdDict.builtin) || {};
  const byNameLower = Object.create(null);
  for (const [k, v] of Object.entries(byName)) {
    byNameLower[k.toLowerCase()] = v;
  }
  for (const [k, v] of Object.entries(builtin)) {
    byNameLower[k.toLowerCase()] = v;
  }

  const installedSkills = collectInstalledSkills();
  for (const sk of installedSkills) {
    const candidates = [
      sk.name,
      sk.folder,
      sk.folder.replace(/_/g, '-'),
      sk.name.replace(/_/g, '-'),
    ];
    let hit = null;
    for (const cand of candidates) {
      if (!cand) continue;
      hit = byName[cand] || builtin[cand] || byNameLower[cand.toLowerCase()] || null;
      if (hit && hit.zh) break;
    }
    if (hit && hit.zh) {
      stats.installedSkillsMatched++;
      if (sk.desc && sk.desc.length >= 6) {
        tryAdd(sk.desc, hit.zh, 'installedSkillDescsAdded');
      }
    }
  }

  for (const secName of ['builtin', 'byName', 'atMentions']) {
    const sec = (cmdDict && cmdDict[secName]) || {};
    for (const item of Object.values(sec)) {
      if (!item || typeof item.en !== 'string' || typeof item.zh !== 'string') continue;
      if (item.en.trim().length >= 6 && /\s/.test(item.en.trim())) {
        tryAdd(item.en, item.zh, 'cmdDictEnAdded');
      }
    }
  }

  // Layer 3: Missing clean UI strings from zh-dict.json exact
  const zhExact = (zhDict && zhDict.exact) || {};
  for (const [k, v] of Object.entries(zhExact)) {
    const trimmed = k.trim();
    const isMultiWord = /\s/.test(trimmed) && trimmed.length >= 4;
    const isAllowedSingle = !/\s/.test(trimmed) && SINGLE_WORD_UI_ALLOWLIST.has(trimmed);
    if (!isMultiWord && !isAllowedSingle) continue;
    tryAdd(trimmed, v, 'zhDictExactAdded');
  }

  // Layer 4: Sanitized live-translate-cache entries (strict quality filter)
  const liveEntries = (liveCache && liveCache.entries) || {};
  for (const [k, v] of Object.entries(liveEntries)) {
    if (!isCleanLiveCachePair(k.trim(), v)) continue;
    tryAdd(k, v, 'liveCacheAdded');
  }

  // Layer 5: User personal overrides (highest priority)
  const userOverrides = (userOverrideSrc && (userOverrideSrc.exact || userOverrideSrc)) || {};
  for (const [k, v] of Object.entries(userOverrides)) {
    if (k.startsWith('_')) continue;
    tryAdd(k, v, 'userOverrideAdded', true);
  }

  const ordered = {
    _comment:
      'Auto-generated by enhancements/sync-user-layer.js — merges Marketplace/Skills/Plugins & missing UI Chinese localizations on top of core/i18n.json.',
  };
  for (const k of Object.keys(out).sort((a, b) => a.localeCompare(b))) {
    ordered[k] = out[k];
  }

  return {
    overrideJson: ordered,
    totalOverrideKeys: Object.keys(out).length,
    installedSkillsTotal: installedSkills.length,
    stats,
  };
}

function compactCmdDictForRuntime(cmdDict) {
  if (!cmdDict || typeof cmdDict !== 'object') return {};
  const compactSection = (sec) => {
    if (!sec || typeof sec !== 'object' || Array.isArray(sec)) return sec || {};
    const out = {};
    for (const [k, v] of Object.entries(sec)) {
      if (!v || typeof v !== 'object') {
        out[k] = v;
        continue;
      }
      const entry = {};
      for (const [fk, fv] of Object.entries(v)) {
        if (fv === '' || fv === null || fv === undefined) continue;
        if (Array.isArray(fv) && fv.length === 0) continue;
        entry[fk] = fv;
      }
      out[k] = entry;
    }
    return out;
  };
  const compacted = {};
  if (cmdDict.categories) compacted.categories = cmdDict.categories;
  if (cmdDict.builtin) compacted.builtin = compactSection(cmdDict.builtin);
  if (cmdDict.byName) compacted.byName = compactSection(cmdDict.byName);
  if (cmdDict.atMentions) compacted.atMentions = compactSection(cmdDict.atMentions);
  return compacted;
}

function buildCustomJs(cmdDict, workbenchSettingsSrc, mentionEnhancerSrc, fileCtxEnhancerSrc, projViewSrc, scopedI18nSrc, overviewEnhancerSrc, composerExpandSrc) {
  // Replace JSON payload safely inside script (compacted for faster runtime load)
  const cmdJson = JSON.stringify(compactCmdDictForRuntime(cmdDict));
  return [
    '/*',
    ' * antigravity-codex-theme · User Custom JS (Auto-generated by enhancements/sync-user-layer.js)',
    ' * Integrates Antigravity slash (/) & @ mention menu Chinese enhancer, single-line layout,',
    ' * category filter bar, keyboard navigation sync, in-place native tooltip translation,',
    ' * scoped ask-question & thinking-effort localization,',
    ' * unified local file-link / external URL right-click menu,',
    ' * overview panel 2x2 quick grid & artifact enhancements,',
    ' * frosted-glass expandable composer modal,',
    ' * native Codex Settings Workbench Enhancements section,',
    ' * and Codex-native Sidebar Project Drag View + Activity View badge/drop sync.',
    ' */',
    '(function () {',
    "  'use strict';",
    '  try {',
    '    if (window.__AGY_WORKBENCH_SETTINGS__ && typeof window.__AGY_WORKBENCH_SETTINGS__.destroy === "function") {',
    '      window.__AGY_WORKBENCH_SETTINGS__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_MENU_ENHANCER__ && typeof window.__AGY_MENU_ENHANCER__.destroy === "function") {',
    '      window.__AGY_MENU_ENHANCER__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_FILE_CTX_ENHANCER__ && typeof window.__AGY_FILE_CTX_ENHANCER__.destroy === "function") {',
    '      window.__AGY_FILE_CTX_ENHANCER__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_PROJ_VIEW__ && typeof window.__AGY_PROJ_VIEW__.destroy === "function") {',
    '      window.__AGY_PROJ_VIEW__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_SCOPED_I18N__ && typeof window.__AGY_SCOPED_I18N__.destroy === "function") {',
    '      window.__AGY_SCOPED_I18N__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_OVERVIEW_ENHANCER__ && typeof window.__AGY_OVERVIEW_ENHANCER__.destroy === "function") {',
    '      window.__AGY_OVERVIEW_ENHANCER__.destroy();',
    '    }',
    '  } catch (e) {}',
    '  try {',
    '    if (window.__AGY_COMPOSER_EXPAND__ && typeof window.__AGY_COMPOSER_EXPAND__.destroy === "function") {',
    '      window.__AGY_COMPOSER_EXPAND__.destroy();',
    '    }',
    '  } catch (e) {}',
    '',
    '  window.__AGY_ZH_API__ = {',
    '    isEnabled: function () {',
    '      try {',
    '        return !(ctx && ctx.modules && ctx.modules.i18n === false);',
    '      } catch (e) {',
    '        return true;',
    '      }',
    '    }',
    '  };',
    '',
    '  window.__AGY_CMD_ZH_DICT__ = ' + cmdJson + ';',
    '',
    (workbenchSettingsSrc || '').trim(),
    '',
    mentionEnhancerSrc.trim(),
    '',
    (fileCtxEnhancerSrc || '').trim(),
    '',
    (projViewSrc || '').trim(),
    '',
    (scopedI18nSrc || '').trim(),
    '',
    (overviewEnhancerSrc || '').trim(),
    '',
    (composerExpandSrc || '').trim(),
    '',
    '  if (typeof ctx !== "undefined" && ctx && typeof ctx.onCleanup === "function") {',
    '    ctx.onCleanup(function () {',
    '      try {',
    '        if (window.__AGY_WORKBENCH_SETTINGS__ && typeof window.__AGY_WORKBENCH_SETTINGS__.destroy === "function") {',
    '          window.__AGY_WORKBENCH_SETTINGS__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_MENU_ENHANCER__ && typeof window.__AGY_MENU_ENHANCER__.destroy === "function") {',
    '          window.__AGY_MENU_ENHANCER__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_FILE_CTX_ENHANCER__ && typeof window.__AGY_FILE_CTX_ENHANCER__.destroy === "function") {',
    '          window.__AGY_FILE_CTX_ENHANCER__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_PROJ_VIEW__ && typeof window.__AGY_PROJ_VIEW__.destroy === "function") {',
    '          window.__AGY_PROJ_VIEW__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_SCOPED_I18N__ && typeof window.__AGY_SCOPED_I18N__.destroy === "function") {',
    '          window.__AGY_SCOPED_I18N__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_OVERVIEW_ENHANCER__ && typeof window.__AGY_OVERVIEW_ENHANCER__.destroy === "function") {',
    '          window.__AGY_OVERVIEW_ENHANCER__.destroy();',
    '        }',
    '      } catch (e) {}',
    '      try {',
    '        if (window.__AGY_COMPOSER_EXPAND__ && typeof window.__AGY_COMPOSER_EXPAND__.destroy === "function") {',
    '          window.__AGY_COMPOSER_EXPAND__.destroy();',
    '        }',
    '      } catch (e) {}',
    '    });',
    '  }',
    '})();',
    '',
  ].join('\n');
}

function buildCustomCss() {
  return [
    '/*',
    ' * antigravity-codex-theme · User Custom CSS Overrides (Auto-generated by enhancements/sync-user-layer.js)',
    ' * Adapts the slash (/) & @ menu category filter bar cleanly to both codex-pure-white (light) and codex-dark.',
    ' */',
    '',
    'html[data-ag-preset="codex-pure-white"] [data-agy-menu-filter-bar="1"],',
    'html[data-ag-theme-mode="light"] [data-agy-menu-filter-bar="1"],',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) [data-agy-menu-filter-bar="1"] {',
    '  background: #fafafa !important;',
    '  border-bottom: 1px solid #e5e7eb !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] [data-agy-menu-filter-bar="1"] [data-agy-cat],',
    'html[data-ag-theme-mode="light"] [data-agy-menu-filter-bar="1"] [data-agy-cat],',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) [data-agy-menu-filter-bar="1"] [data-agy-cat] {',
    '  background: #ffffff !important;',
    '  border-color: #e4e4e7 !important;',
    '  color: #3f3f46 !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] [data-agy-menu-filter-bar="1"] [data-agy-cat]:hover,',
    'html[data-ag-theme-mode="light"] [data-agy-menu-filter-bar="1"] [data-agy-cat]:hover {',
    '  background: #f4f4f5 !important;',
    '  border-color: #d4d4d8 !important;',
    '  color: #18181b !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"],',
    'html[data-ag-theme-mode="light"] [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"],',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"] {',
    '  background: #18181b !important;',
    '  border-color: #18181b !important;',
    '  color: #ffffff !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] [data-agy-menu-filter-bar="1"],',
    'html[data-ag-preset="codex-dark"] [data-agy-menu-filter-bar="1"],',
    'body.dark [data-agy-menu-filter-bar="1"] {',
    '  background: rgba(24, 24, 27, 0.98) !important;',
    '  border-bottom: 1px solid rgba(255, 255, 255, 0.09) !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] [data-agy-menu-filter-bar="1"] [data-agy-cat],',
    'html[data-ag-preset="codex-dark"] [data-agy-menu-filter-bar="1"] [data-agy-cat],',
    'body.dark [data-agy-menu-filter-bar="1"] [data-agy-cat] {',
    '  background: rgba(39, 39, 42, 0.78) !important;',
    '  border-color: rgba(255, 255, 255, 0.12) !important;',
    '  color: #d4d4d8 !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"],',
    'html[data-ag-preset="codex-dark"] [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"],',
    'body.dark [data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"] {',
    '  background: rgba(59, 130, 246, 0.28) !important;',
    '  border-color: rgba(96, 165, 250, 0.78) !important;',
    '  color: #f8fafc !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] #__agy_file_ctx_menu__,',
    'html[data-ag-theme-mode="light"] #__agy_file_ctx_menu__,',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #__agy_file_ctx_menu__ {',
    '  background: #FFFFFF !important;',
    '  color: #171717 !important;',
    '  border: 1px solid rgba(0, 0, 0, 0.08) !important;',
    '  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.04) !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] #__agy_file_ctx_menu__ .agy-fctx-head,',
    'html[data-ag-theme-mode="light"] #__agy_file_ctx_menu__ .agy-fctx-head,',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #__agy_file_ctx_menu__ .agy-fctx-head {',
    '  border-bottom-color: rgba(0, 0, 0, 0.06) !important;',
    '  color: #676767 !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] #__agy_file_ctx_menu__ .agy-fctx-item:hover,',
    'html[data-ag-theme-mode="light"] #__agy_file_ctx_menu__ .agy-fctx-item:hover,',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #__agy_file_ctx_menu__ .agy-fctx-item:hover {',
    '  background: rgba(0, 0, 0, 0.05) !important;',
    '  color: #0D0D0D !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] #__agy_file_ctx_menu__ .agy-fctx-sep,',
    'html[data-ag-theme-mode="light"] #__agy_file_ctx_menu__ .agy-fctx-sep,',
    'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #__agy_file_ctx_menu__ .agy-fctx-sep {',
    '  background: rgba(0, 0, 0, 0.06) !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] #__agy_file_ctx_menu__,',
    'html[data-ag-preset="codex-dark"] #__agy_file_ctx_menu__,',
    'body.dark #__agy_file_ctx_menu__ {',
    '  background: #262626 !important;',
    '  color: #E8E8E8 !important;',
    '  border: 1px solid rgba(255, 255, 255, 0.09) !important;',
    '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.24) !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] #__agy_file_ctx_menu__ .agy-fctx-head,',
    'html[data-ag-preset="codex-dark"] #__agy_file_ctx_menu__ .agy-fctx-head,',
    'body.dark #__agy_file_ctx_menu__ .agy-fctx-head {',
    '  border-bottom-color: rgba(255, 255, 255, 0.07) !important;',
    '  color: #8E8E8E !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] #__agy_file_ctx_menu__ .agy-fctx-item:hover,',
    'html[data-ag-preset="codex-dark"] #__agy_file_ctx_menu__ .agy-fctx-item:hover,',
    'body.dark #__agy_file_ctx_menu__ .agy-fctx-item:hover {',
    '  background: rgba(255, 255, 255, 0.08) !important;',
    '  color: #FFFFFF !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] #__agy_file_ctx_menu__ .agy-fctx-sep,',
    'html[data-ag-preset="codex-dark"] #__agy_file_ctx_menu__ .agy-fctx-sep,',
    'body.dark #__agy_file_ctx_menu__ .agy-fctx-sep {',
    '  background: rgba(255, 255, 255, 0.07) !important;',
    '}',
    '',
    'html[data-ag-preset="codex-pure-white"] #__agy_file_ctx_toast__,',
    'html[data-ag-theme-mode="light"] #__agy_file_ctx_toast__ {',
    '  background: #171717 !important;',
    '  color: #FFFFFF !important;',
    '  border: 1px solid rgba(0, 0, 0, 0.08) !important;',
    '}',
    '',
    'html[data-ag-theme-mode="dark"] #__agy_file_ctx_toast__,',
    'html[data-ag-preset="codex-dark"] #__agy_file_ctx_toast__,',
    'body.dark #__agy_file_ctx_toast__ {',
    '  background: #262626 !important;',
    '  color: #E8E8E8 !important;',
    '  border: 1px solid rgba(255, 255, 255, 0.1) !important;',
    '}',
    '',
    '/* Model effort badge spacing */',
    '[data-model-base] > span.opacity-70 {',
    '  margin-left: 4px;',
    '  margin-right: 4px;',
    '}',
    '',
    '/* Native Sidebar In-Place Project Drag + Activity View Drop Dock */',
    'html[data-ag-preset="codex-pure-white"] #__agy_pv_drop_dock__,',
    'html[data-ag-theme-mode="light"] #__agy_pv_drop_dock__ {',
    '  background: #FFFFFF !important;',
    '  color: #171717 !important;',
    '  border-color: rgba(43, 127, 255, 0.35) !important;',
    '}',
    'html[data-ag-theme-mode="dark"] #__agy_pv_drop_dock__,',
    'html[data-ag-preset="codex-dark"] #__agy_pv_drop_dock__,',
    'body.dark #__agy_pv_drop_dock__ {',
    '  background: rgba(35, 35, 35, 0.98) !important;',
    '  color: #E8E8E8 !important;',
    '  border-color: rgba(96, 165, 250, 0.35) !important;',
    '}',
    '',
  ].join('\n');
}

function updateUserConfig(configPath) {
  const cfg = readJsonSafe(configPath, {});
  if (!cfg.modules || typeof cfg.modules !== 'object') cfg.modules = {};
  cfg.modules.i18n = true;
  cfg.modules.customCss = true;
  cfg.modules.customJs = true;

  if (!cfg.selectors || typeof cfg.selectors !== 'object') cfg.selectors = {};
  const rawExcl = typeof cfg.selectors.excludeI18n === 'string' ? cfg.selectors.excludeI18n : '';
  const tokens = rawExcl
    .split(',')
    .map((s) => s.trim())
    .filter((tok) => Boolean(tok) && !tok.startsWith('#__agy_proj_') && !tok.startsWith('#__agy_pv_'));
  for (const tok of EXCLUDE_I18N_TOKENS) {
    if (!tokens.includes(tok)) tokens.push(tok);
  }
  cfg.selectors.excludeI18n = tokens.join(', ');
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  return cfg;
}

function hasExternalCustomSaveSkill(homeDir) {
  const skillsJsonPath = path.join(homeDir, '.gemini', 'config', 'skills.json');
  const cfg = readJsonSafe(skillsJsonPath, null);
  const entries = cfg && Array.isArray(cfg.entries) ? cfg.entries : [];
  const defaultGlobalDir = path.resolve(path.join(homeDir, '.gemini', 'config', 'skills'));
  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string') continue;
    const baseDir = path.resolve(entry.path.replace(/^~(?=$|[\\/])/, homeDir));
    if (baseDir === defaultGlobalDir) continue;
    const exclude = Array.isArray(entry.exclude) ? entry.exclude : [];
    const includeOnly = Array.isArray(entry.include_only) ? entry.include_only : null;
    if (exclude.includes('save')) continue;
    if (includeOnly && !includeOnly.includes('save')) continue;
    const candidate = path.join(baseDir, 'save', 'SKILL.md');
    if (fs.existsSync(candidate)) {
      const content = fs.readFileSync(candidate, 'utf8');
      if (!content.includes(SAVE_SKILL_MANAGED_MARKER)) {
        return candidate;
      }
    }
  }
  return null;
}

function writeManagedSkillFile(dstPath, content) {
  if (fs.existsSync(dstPath)) {
    const existing = fs.readFileSync(dstPath, 'utf8');
    if (!existing.includes(SAVE_SKILL_MANAGED_MARKER)) {
      return { path: dstPath, status: 'preserved_existing_custom' };
    }
    if (existing === content) {
      return { path: dstPath, status: 'unchanged' };
    }
    fs.writeFileSync(dstPath, content, 'utf8');
    return { path: dstPath, status: 'updated' };
  }
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.writeFileSync(dstPath, content, 'utf8');
  return { path: dstPath, status: 'installed' };
}

function installCompanionSaveSkill({
  homeDir = HOME_DIR,
  codexThemeDir = CODEX_THEME_DIR,
  useIsolatedTestTarget = Boolean(process.env.AG_CODEX_THEME_DIR) && !process.env.AG_SKILLS_TARGET_DIR,
  lang = 'zh',
  skip = false,
} = {}) {
  if (skip) {
    return { ok: true, status: 'skipped', reason: 'flag' };
  }
  const tplName = lang === 'en' ? 'SKILL.md' : 'SKILL.zh.md';
  const srcPath = path.join(SKILLS_SRC_DIR, tplName);
  if (!fs.existsSync(srcPath)) {
    return { ok: false, status: 'missing_source', srcPath };
  }
  const raw = fs.readFileSync(srcPath, 'utf8').trimEnd();
  const payload = raw + '\n\n' + SAVE_SKILL_MANAGED_MARKER + '\n';

  if (useIsolatedTestTarget) {
    const isolatedRoot = process.env.AG_SKILLS_TARGET_DIR
      ? path.resolve(process.env.AG_SKILLS_TARGET_DIR)
      : path.join(codexThemeDir, '_skills');
    const dstPath = path.join(isolatedRoot, 'save', 'SKILL.md');
    const res = writeManagedSkillFile(dstPath, payload);
    return { ok: true, status: res.status, lang, primaryPath: res.path, targets: [res] };
  }

  const extCustom = hasExternalCustomSaveSkill(homeDir);
  if (extCustom) {
    return { ok: true, status: 'preserved_external_custom', lang, primaryPath: extCustom, targets: [] };
  }

  const primaryPath = path.join(homeDir, '.gemini', 'config', 'skills', 'save', 'SKILL.md');
  const targets = [writeManagedSkillFile(primaryPath, payload)];
  for (const agentDir of ['.codex', '.claude']) {
    const rootDir = path.join(homeDir, agentDir);
    if (fs.existsSync(rootDir)) {
      targets.push(writeManagedSkillFile(path.join(rootDir, 'skills', 'save', 'SKILL.md'), payload));
    }
  }
  return {
    ok: true,
    status: targets[0].status,
    lang,
    primaryPath: targets[0].path,
    targets,
  };
}

function main() {
  if (!fs.existsSync(CODEX_THEME_DIR) || !fs.existsSync(CODEX_CORE_I18N)) {
    console.error('[sync-user-layer] Codex theme directory not found:', CODEX_THEME_DIR);
    process.exit(1);
  }
  fs.mkdirSync(CODEX_USER_DIR, { recursive: true });

  const argv = process.argv.slice(2);
  const skipSaveSkill = argv.includes('--skip-save-skill');
  const saveLang = argv.includes('--save-lang=en') ? 'en' : 'zh';

  const coreDict = readJsonSafe(CODEX_CORE_I18N, {});
  const cmdDict = readJsonSafe(CMD_ZH_DICT_PATH, {});
  const mpDict = readJsonSafe(MP_ZH_DICT_PATH, {});
  const zhDict = readJsonSafe(ZH_DICT_PATH, {});
  const liveCache = readJsonSafe(LIVE_CACHE_PATH, {});
  const userOverrideSrc = readJsonSafe(USER_OVERRIDE_SRC_PATH, {});
  const mentionEnhancerSrc = fs.readFileSync(MENTION_ENHANCER_PATH, 'utf8');
  const fileCtxEnhancerSrc = fs.readFileSync(FILE_CTX_ENHANCER_PATH, 'utf8');
  const projViewSrc = fs.readFileSync(SIDEBAR_PROJ_VIEW_PATH, 'utf8');
  const scopedI18nSrc = fs.readFileSync(SCOPED_I18N_ENHANCER_PATH, 'utf8');
  const overviewEnhancerSrc = fs.readFileSync(OVERVIEW_ENHANCER_PATH, 'utf8');
  const composerExpandSrc = fs.readFileSync(COMPOSER_EXPAND_PATH, 'utf8');
  const workbenchSettingsSrc = fs.readFileSync(WORKBENCH_SETTINGS_PATH, 'utf8');

  const i18nResult = buildI18nOverride(coreDict, cmdDict, mpDict, zhDict, liveCache, userOverrideSrc);
  const overridePath = path.join(CODEX_USER_DIR, 'i18n.override.json');
  fs.writeFileSync(overridePath, JSON.stringify(i18nResult.overrideJson, null, 2) + '\n', 'utf8');

  const customJsText = buildCustomJs(
    cmdDict,
    workbenchSettingsSrc,
    mentionEnhancerSrc,
    fileCtxEnhancerSrc,
    projViewSrc,
    scopedI18nSrc,
    overviewEnhancerSrc,
    composerExpandSrc
  );
  // Compile check before writing
  new Function('ctx', 'themeCtx', customJsText);
  const customJsPath = path.join(CODEX_USER_DIR, 'custom.js');
  fs.writeFileSync(customJsPath, customJsText, 'utf8');

  const customCssPath = path.join(CODEX_USER_DIR, 'custom.css');
  fs.writeFileSync(customCssPath, buildCustomCss(), 'utf8');

  const configPath = path.join(CODEX_USER_DIR, 'config.json');
  const updatedCfg = updateUserConfig(configPath);
  const saveSkillRes = installCompanionSaveSkill({
    lang: saveLang,
    skip: skipSaveSkill,
  });

  const summary = {
    ok: true,
    codexThemeDir: CODEX_THEME_DIR,
    baseDictCount: Object.keys(coreDict).length,
    overrideCount: i18nResult.totalOverrideKeys,
    mergedTotalExpected: Object.keys(coreDict).length + i18nResult.totalOverrideKeys,
    installedSkillsTotal: i18nResult.installedSkillsTotal,
    stats: i18nResult.stats,
    customJsBytes: Buffer.byteLength(customJsText, 'utf8'),
    excludeI18nCount: updatedCfg.selectors.excludeI18n.split(',').length,
    saveSkill: saveSkillRes,
    quickGuide: {
      whatItIs:
        'Codex pure-white/charcoal-dark themes, extended Chinese UI localization, live token/quota analytics, plus 6 zero-core-edit workbench enhancements and auto-installed /save handoff skill.',
      howToUse: [
        'Sidebar Project Drag: drag any conversation directly onto a left-sidebar project header to move it (toast Undo supported).',
        'Slash (/) & Mention (@) Menus: filter skills/workflows via the top 19-category pills and hover for localized descriptions.',
        'File & Web Link Context Menu: right-click local paths (Reveal in Finder/Explorer) or http(s) links in chat (Shift+Right-Click keeps native menu).',
        'Frosted-Glass Large Input Modal: click the expand icon beside the context ring or Send button, or press Cmd/Ctrl+Shift+E (Enter inserts newline, Cmd/Ctrl+Enter sends, Esc collapses).',
        'Overview Panel: compact 2x2 top quick grid, scoped artifact labels, and artifact right-click path reveal.',
        '/save Context Handoff Skill: type /save (optionally followed by notes) before /compact or opening a new chat to persist conclusions and next steps into <project>/docs/.',
        'Toggle & Presets: open Settings -> Codex Theme (设置 -> Codex 主题) anytime to switch presets or modules.',
      ],
      settingsEntry: 'Settings -> Codex Theme (设置 -> Codex 主题)',
      optionalSkill: '/save auto-installed to ~/.gemini/config/skills/save/SKILL.md (supports --save-lang=en or --skip-save-skill)',
      uninstall: 'node ~/.gemini/antigravity/codex-theme/install.mjs uninstall',
    },
  };
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}
module.exports = { main, parseSkillFrontmatter, collectInstalledSkills, buildI18nOverride, installCompanionSaveSkill };
