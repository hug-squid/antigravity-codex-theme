// Google Antigravity 2.x 右上角「概览」浮窗增强器（方案 B：实用效率版）
// 职责：
// 1. 适度加宽「概览」浮窗并将顶部常用入口（代码审查/文件/终端/扩展插件）收拢为 2x2 紧凑宫格，自适应深/浅主题
// 2. 作用域精准汉化「交付工件」内置名称（实施方案/验收走查/学习提案等），支持 WeakMap 无损回滚与主题开关联动
// 3. 从 React Fiber 提取工件本地路径绑定 data-file-path 联动统一右键菜单；补全截断行完整悬停提示与运行中任务高亮
// 4. 显示分区折叠箭头并在 localStorage 中记忆折叠状态（严格零轮询，单次挂载恢复，禁止 transition: all）

(function __antigravityOverviewPanelEnhancer() {
  'use strict';

  const STYLE_ID = '__agy_overview_enhancer_style__';
  const GLOBAL_KEY = '__AGY_OVERVIEW_ENHANCER__';
  const STORAGE_KEY = '__agy_overview_collapsed_v1';

  const ARTIFACT_TITLE_MAP = {
    'Implementation Plan': '实施方案',
    'Walkthrough': '验收走查',
    'Learning Proposal': '学习提案',
    'Task': '任务清单',
    'Task List': '任务清单',
    'Research Summary': '调研摘要',
    'Design Spec': '设计说明',
    'Verification Report': '验收报告',
  };

  const SECTION_KEY_MAP = {
    '子智能体': 'subagents',
    'Subagents': 'subagents',
    '后台任务': 'tasks',
    'Background Tasks': 'tasks',
    '目标': 'goals',
    'Goals': 'goals',
    '交付工件': 'artifacts',
    'Artifacts': 'artifacts',
  };

  const FIBER_PROP_PATH_KEYS = ['uri', 'filePath', 'path', 'absolutePath', 'artifactUri', 'fileUri'];
  const POSIX_ABS_ROOT_RE = /^\/(?:Users|home|Volumes|Applications|Library|System|private|var|tmp|opt|etc|usr|srv|mnt|media|root|workspace|workspaces)(?:\/|$)/;

  function safeDecodeUriComponent(str) {
    const raw = String(str || '');
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw.replace(/%(?:[0-9a-fA-F]{2})+/g, function (m) {
        try {
          return decodeURIComponent(m);
        } catch {
          return m;
        }
      });
    }
  }

  function normalizeWinPath(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s || s.length > 500) return null;
    s = s.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!s || s.length > 500) return null;

    let isPosix = false;
    if (/^file:\/\//i.test(s)) {
      s = s.replace(/^file:\/\/(?:localhost)?/i, '');
      s = s.replace(/#L?\d+(?:-L?\d+)?$/i, '');
      s = safeDecodeUriComponent(s);
      if (/^\/[a-zA-Z]:(?:[\\/]|$)/.test(s)) {
        s = s.slice(1);
        if (s.length === 2) s += '\\';
      } else if (/^[a-zA-Z]:[\\/]/.test(s)) {
        // Keep Windows drive path (e.g. file://c:/...)
      } else if (/^\/[^/]/.test(s)) {
        isPosix = true;
      } else {
        return null;
      }
    } else {
      s = s.replace(/#L?\d+(?:-L?\d+)?$/i, '');
      if (/^\/[a-zA-Z]:[\\/]/.test(s)) {
        s = s.slice(1);
      } else if (POSIX_ABS_ROOT_RE.test(s)) {
        isPosix = true;
      }
    }

    if (isPosix) {
      s = s.replace(/^(\/.*?):\d+(?::\d+)?$/, '$1');
      if (!s || s.indexOf('\\') >= 0) return null;
      s = s.replace(/\/+/g, '/');
      if (s.length > 1 && s.endsWith('/')) s = s.replace(/\/+$/, '');
      return s.length > 1 && s.startsWith('/') ? s : null;
    }

    s = s.replace(/^([a-zA-Z]:[\\/].*?):\d+(?::\d+)?$/, '$1');
    s = s.replace(/\//g, '\\').replace(/\\\\+/g, '\\');
    if (!/^[a-zA-Z]:\\/.test(s)) return null;
    if (s.length > 3 && s.endsWith('\\')) {
      s = s.replace(/\\+$/, '');
    }
    return /^[a-zA-Z]:\\/.test(s) ? s : null;
  }

  function translateArtifactLabel(text) {
    if (typeof text !== 'string') return text;
    const trimmed = text.trim();
    if (!trimmed) return text;
    return Object.prototype.hasOwnProperty.call(ARTIFACT_TITLE_MAP, trimmed)
      ? ARTIFACT_TITLE_MAP[trimmed]
      : text;
  }

  function resolveSectionKey(text) {
    if (typeof text !== 'string') return null;
    const trimmed = text.trim();
    if (!trimmed) return null;
    return Object.prototype.hasOwnProperty.call(SECTION_KEY_MAP, trimmed)
      ? SECTION_KEY_MAP[trimmed]
      : null;
  }

  function extractArtifactPathFromFiber(el) {
    if (!el || typeof el !== 'object') return null;
    let keys;
    try {
      keys = Object.keys(el);
    } catch {
      return null;
    }
    let startFiber = null;
    for (let i = 0; i < keys.length; i++) {
      if (keys[i] && keys[i].indexOf('__reactFiber$') === 0) {
        try {
          startFiber = el[keys[i]];
        } catch {
          startFiber = null;
        }
        break;
      }
    }
    if (!startFiber) return null;

    let f = startFiber;
    for (let depth = 0; f && depth < 7; depth++, f = f.return) {
      if (typeof f.key === 'string') {
        const fromKey = normalizeWinPath(f.key);
        if (fromKey) return fromKey;
      }
      const mp = f.memoizedProps;
      if (mp && typeof mp === 'object') {
        for (let i = 0; i < FIBER_PROP_PATH_KEYS.length; i++) {
          const val = mp[FIBER_PROP_PATH_KEYS[i]];
          if (typeof val === 'string') {
            const fromProp = normalizeWinPath(val);
            if (fromProp) return fromProp;
          }
        }
      }
    }
    return null;
  }

  const originalArtifactLabels = new WeakMap();
  const touchedLabelEls = [];

  function trackTranslatedLabel(labelEl, origText) {
    if (!originalArtifactLabels.has(labelEl)) {
      originalArtifactLabels.set(labelEl, origText);
      touchedLabelEls.push(labelEl);
    }
  }

  function restoreAllArtifactLabels() {
    for (let i = touchedLabelEls.length - 1; i >= 0; i--) {
      const el = touchedLabelEls[i];
      if (!el || !originalArtifactLabels.has(el)) continue;
      try {
        el.textContent = originalArtifactLabels.get(el);
      } catch {}
    }
    touchedLabelEls.length = 0;
  }

  function isZhLocalizationEnabled(opts) {
    if (opts && typeof opts.i18nEnabled === 'boolean') return opts.i18nEnabled;
    try {
      if (typeof window !== 'undefined' && window.__AGY_ZH_API__ && typeof window.__AGY_ZH_API__.isEnabled === 'function') {
        return Boolean(window.__AGY_ZH_API__.isEnabled());
      }
    } catch {}
    return true;
  }

  function enhanceOverviewPanel(panelEl, opts) {
    if (!panelEl || typeof panelEl.querySelectorAll !== 'function') {
      return { ok: false, quickCount: 0, translatedArtifacts: 0, boundPaths: 0, runningTasks: 0, sectionButtons: 0 };
    }

    const i18nEnabled = isZhLocalizationEnabled(opts);
    let quickCount = 0;
    let translatedArtifacts = 0;
    let boundPaths = 0;
    let runningTasks = 0;
    let sectionButtons = 0;

    // 1. 顶部快捷入口 2x2 紧凑宫格
    const quickBtns = panelEl.querySelectorAll('[data-testid^="overview-panel-row-"]');
    if (quickBtns && quickBtns.length > 0) {
      quickCount = quickBtns.length;
      const gridParent = quickBtns[0].parentElement;
      if (gridParent && typeof gridParent.setAttribute === 'function') {
        gridParent.setAttribute('data-agy-ov-quickgrid', '1');
      }
    }

    // 2. 交付工件：作用域汉化 + Fiber 路径绑定（保留原有丰富摘要 title）
    const artifactRows = panelEl.querySelectorAll('[data-testid="artifact-row"]');
    for (let i = 0; i < artifactRows.length; i++) {
      const row = artifactRows[i];
      const labelEl = row.querySelector ? row.querySelector('.agy-hover-label') : null;
      if (labelEl) {
        const orig = originalArtifactLabels.has(labelEl)
          ? originalArtifactLabels.get(labelEl)
          : String(labelEl.textContent || '').trim();
        if (i18nEnabled) {
          const zh = translateArtifactLabel(orig);
          if (zh && zh !== orig) {
            trackTranslatedLabel(labelEl, orig);
            if (labelEl.textContent !== zh) {
              labelEl.textContent = zh;
            }
            translatedArtifacts++;
          }
        } else if (originalArtifactLabels.has(labelEl)) {
          labelEl.textContent = originalArtifactLabels.get(labelEl);
        }
        if (row.getAttribute && !row.getAttribute('title') && orig) {
          row.setAttribute('title', orig);
        }
      }

      if (row.getAttribute && row.setAttribute) {
        let fp = row.getAttribute('data-file-path');
        if (!fp) {
          fp = extractArtifactPathFromFiber(row);
          if (fp) {
            row.setAttribute('data-file-path', fp);
          }
        }
        if (fp) boundPaths++;
      }
    }

    // 3. 后台任务行：运行中高亮 + 完整 title 补齐
    const taskRows = panelEl.querySelectorAll('[data-testid="background-task-row"]');
    for (let i = 0; i < taskRows.length; i++) {
      const row = taskRows[i];
      const isRunning = Boolean(row.querySelector && row.querySelector('[data-testid="status-task-running"]'));
      if (isRunning) {
        row.setAttribute('data-agy-ov-running', '1');
        runningTasks++;
      } else if (row.getAttribute && row.getAttribute('data-agy-ov-running')) {
        row.removeAttribute('data-agy-ov-running');
      }
      const labelEl = row.querySelector ? row.querySelector('.agy-hover-label') : null;
      const labelText = labelEl ? String(labelEl.textContent || '').trim() : '';
      if (labelText && row.getAttribute && !row.getAttribute('title')) {
        row.setAttribute('title', labelText);
      }
    }

    // 4. 分区标题与其余列表项：识别分区折叠按钮 + 补齐截断 title
    const allButtons = panelEl.querySelectorAll('button');
    for (let i = 0; i < allButtons.length; i++) {
      const btn = allButtons[i];
      const tid = btn.getAttribute ? (btn.getAttribute('data-testid') || '') : '';
      if (
        tid.indexOf('overview-panel-row-') === 0 ||
        tid === 'artifact-row' ||
        tid === 'overview-panel-customize-trigger'
      ) {
        continue;
      }
      const labelEl = btn.querySelector ? btn.querySelector('.agy-hover-label') : null;
      if (!labelEl) continue;
      const txt = String(labelEl.textContent || '').trim();
      if (!txt) continue;

      const secKey = resolveSectionKey(txt);
      if (secKey) {
        btn.setAttribute('data-agy-ov-sec-btn', secKey);
        sectionButtons++;
      } else if (btn.getAttribute && !btn.getAttribute('title') && txt.length >= 12) {
        btn.setAttribute('title', txt);
      }
    }

    // Subagent / Goal 等 div[role="button"] 行同样补齐缺失的 title
    const roleBtns = panelEl.querySelectorAll('[role="button"]');
    for (let i = 0; i < roleBtns.length; i++) {
      const rb = roleBtns[i];
      if (rb.getAttribute && rb.getAttribute('data-testid') === 'background-task-row') continue;
      const labelEl = rb.querySelector ? rb.querySelector('.agy-hover-label') : null;
      const txt = labelEl ? String(labelEl.textContent || '').trim() : '';
      if (txt && rb.getAttribute && !rb.getAttribute('title')) {
        rb.setAttribute('title', txt);
      }
    }

    return {
      ok: true,
      quickCount,
      translatedArtifacts,
      boundPaths,
      runningTasks,
      sectionButtons,
    };
  }

  function buildOverviewCss() {
    return [
      '[data-testid="overview-panel-host-overlay"] {',
      '  width: min(372px, calc(100% - 16px)) !important;',
      '  max-width: calc(100% - 16px) !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] {',
      '  display: grid !important;',
      '  grid-template-columns: repeat(2, minmax(0, 1fr)) !important;',
      '  gap: 4px !important;',
      '  padding: 2px 6px 8px !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"] {',
      '  width: 100% !important;',
      '  min-width: 0 !important;',
      '  min-height: 32px !important;',
      '  padding: 6px 8px !important;',
      '  gap: 6px !important;',
      '  border-radius: 7px !important;',
      '  border: 1px solid rgba(128, 128, 128, 0.14) !important;',
      '  background: rgba(128, 128, 128, 0.06) !important;',
      '  transition: background-color 120ms ease, border-color 120ms ease !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"]:hover {',
      '  background: rgba(128, 128, 128, 0.14) !important;',
      '  border-color: rgba(128, 128, 128, 0.28) !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"]:only-child,',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"]:nth-child(3):last-child {',
      '  grid-column: 1 / -1 !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"] .agy-hover-label {',
      '  flex: 1 1 auto !important;',
      '  min-width: 0 !important;',
      '  font-size: 12.5px !important;',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"],',
      'html[data-ag-theme-mode="light"] [data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"] {',
      '  background: rgba(0, 0, 0, 0.03) !important;',
      '  border-color: rgba(0, 0, 0, 0.08) !important;',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"]:hover,',
      'html[data-ag-theme-mode="light"] [data-testid="overview-panel"] [data-agy-ov-quickgrid="1"] > [data-testid^="overview-panel-row-"]:hover {',
      '  background: rgba(0, 0, 0, 0.065) !important;',
      '  border-color: rgba(0, 0, 0, 0.15) !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-sec-btn] svg {',
      '  opacity: 0.45 !important;',
      '  transition: opacity 120ms ease, transform 150ms ease !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-sec-btn]:hover svg {',
      '  opacity: 0.95 !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-running="1"] {',
      '  background: rgba(59, 130, 246, 0.10) !important;',
      '  border-left: 2px solid rgba(59, 130, 246, 0.72) !important;',
      '  padding-left: 6px !important;',
      '}',
      '[data-testid="overview-panel"] [data-agy-ov-running="1"] [data-testid="status-task-running"] {',
      '  color: #60a5fa !important;',
      '  opacity: 1 !important;',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-testid="overview-panel"] [data-agy-ov-running="1"],',
      'html[data-ag-theme-mode="light"] [data-testid="overview-panel"] [data-agy-ov-running="1"] {',
      '  background: rgba(37, 99, 235, 0.08) !important;',
      '  border-left-color: rgba(37, 99, 235, 0.75) !important;',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-testid="overview-panel"] [data-agy-ov-running="1"] [data-testid="status-task-running"],',
      'html[data-ag-theme-mode="light"] [data-testid="overview-panel"] [data-agy-ov-running="1"] [data-testid="status-task-running"] {',
      '  color: #2563eb !important;',
      '}',
    ].join('\n');
  }

  // ==================== Browser Lifecycle ====================
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
        window[GLOBAL_KEY].destroy();
      }
    } catch {}

    let observer = null;
    let rafTimer = null;
    const syncedPanels = new WeakSet();

    function readCollapsedState() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        return {};
      }
    }

    function writeCollapsedState(next) {
      try {
        if (window.localStorage) {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        }
      } catch {}
    }

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;
      const host = document.head || document.documentElement;
      if (!host) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.setAttribute('data-agy-zh-skip', '1');
      style.textContent = buildOverviewCss();
      host.appendChild(style);
    }

    function applyCollapsedOnce(panelEl) {
      if (!panelEl || syncedPanels.has(panelEl)) return;
      syncedPanels.add(panelEl);
      const saved = readCollapsedState();
      const btns = panelEl.querySelectorAll('[data-agy-ov-sec-btn]');
      for (let i = 0; i < btns.length; i++) {
        const btn = btns[i];
        const key = btn.getAttribute('data-agy-ov-sec-btn');
        if (!key || typeof saved[key] !== 'boolean') continue;
        const isCurrentlyCollapsed = !btn.nextElementSibling;
        if (saved[key] !== isCurrentlyCollapsed) {
          try {
            btn.click();
          } catch {}
        }
      }
    }

    function isOverviewEnhanceEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function') return Boolean(wp.isEnabled('overviewPanel'));
      } catch {}
      return true;
    }

    function syncActiveOverviewPanel() {
      const panelEl = document.querySelector('[data-testid="overview-panel"]');
      if (!panelEl) return null;
      if (!isOverviewEnhanceEnabled()) {
        restoreAllArtifactLabels();
        try {
          const tagged = panelEl.querySelectorAll('[data-agy-ov-quickgrid], [data-agy-ov-running], [data-agy-ov-sec-btn]');
          for (let i = 0; i < tagged.length; i++) {
            tagged[i].removeAttribute('data-agy-ov-quickgrid');
            tagged[i].removeAttribute('data-agy-ov-running');
            tagged[i].removeAttribute('data-agy-ov-sec-btn');
          }
        } catch {}
        return null;
      }
      injectStyles();
      const stats = enhanceOverviewPanel(panelEl);
      applyCollapsedOnce(panelEl);
      return stats;
    }

    function scheduleSync() {
      if (rafTimer) return;
      const schedule = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame
        : function (fn) { return setTimeout(fn, 16); };
      rafTimer = schedule(function () {
        rafTimer = null;
        syncActiveOverviewPanel();
      });
    }

    function handleSectionClick(e) {
      if (!e || e.isTrusted === false) return;
      const target = e.target && e.target.closest
        ? e.target.closest('[data-testid="overview-panel"] [data-agy-ov-sec-btn]')
        : null;
      if (!target) return;
      const key = target.getAttribute('data-agy-ov-sec-btn');
      if (!key) return;
      const schedule = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame
        : function (fn) { return setTimeout(fn, 32); };
      schedule(function () {
        if (!target.isConnected) return;
        const collapsed = !target.nextElementSibling;
        const state = readCollapsedState();
        state[key] = collapsed;
        writeCollapsedState(state);
      });
    }

    function startObserver() {
      if (observer || typeof MutationObserver !== 'function') return;
      const root = document.body || document.documentElement;
      if (!root) return;
      observer = new MutationObserver(function (mutations) {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
            if (document.querySelector('[data-testid="overview-panel"]')) {
              scheduleSync();
              return;
            }
          }
        }
      });
      observer.observe(root, { childList: true, subtree: true });
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          scheduleSync();
        })
      : null;

    function destroy() {
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      try {
        if (observer) {
          observer.disconnect();
          observer = null;
        }
      } catch {}
      try {
        if (rafTimer) {
          if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafTimer);
          else clearTimeout(rafTimer);
          rafTimer = null;
        }
      } catch {}
      try {
        document.removeEventListener('click', handleSectionClick, true);
      } catch {}
      restoreAllArtifactLabels();
      try {
        const panelEl = document.querySelector('[data-testid="overview-panel"]');
        if (panelEl) {
          const tagged = panelEl.querySelectorAll('[data-agy-ov-quickgrid], [data-agy-ov-running], [data-agy-ov-sec-btn]');
          for (let i = 0; i < tagged.length; i++) {
            tagged[i].removeAttribute('data-agy-ov-quickgrid');
            tagged[i].removeAttribute('data-agy-ov-running');
            tagged[i].removeAttribute('data-agy-ov-sec-btn');
          }
        }
      } catch {}
      try {
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      } catch {}
      if (window[GLOBAL_KEY]) {
        delete window[GLOBAL_KEY];
      }
      return true;
    }

    injectStyles();
    document.addEventListener('click', handleSectionClick, true);
    startObserver();
    syncActiveOverviewPanel();

    window[GLOBAL_KEY] = {
      ARTIFACT_TITLE_MAP,
      SECTION_KEY_MAP,
      normalizeWinPath,
      translateArtifactLabel,
      resolveSectionKey,
      extractArtifactPathFromFiber,
      enhanceOverviewPanel,
      syncActiveOverviewPanel,
      destroy,
    };
  }

  // Node.js 单元测试导出
  if (
    typeof module !== 'undefined' &&
    module &&
    module.exports &&
    typeof process !== 'undefined' &&
    process.versions &&
    process.versions.node &&
    !process.versions.electron
  ) {
    module.exports = {
      STYLE_ID,
      STORAGE_KEY,
      ARTIFACT_TITLE_MAP,
      SECTION_KEY_MAP,
      normalizeWinPath,
      translateArtifactLabel,
      resolveSectionKey,
      extractArtifactPathFromFiber,
      enhanceOverviewPanel,
      buildOverviewCss,
    };
  }
})();
