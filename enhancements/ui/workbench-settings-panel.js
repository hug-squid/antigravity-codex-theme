// Google Antigravity 2.x 工作台增强全局设置注入器（嵌入 系统设置 -> Codex 主题，零修改 core/）
// 职责：
// 1. 提供统一持久化偏好中心 window.__AGY_WORKBENCH_PREFS__（默认 6 项工作台增强全开，向后兼容）
// 2. 自动监听 #ag-settings-pane，在「插件版本与更新」分组上方注入与原生 .ag-s-* 完全一致的「工作台增强」设置组
// 3. 含 6 项总开关 + 毛玻璃大输入框子设置（弹窗内回车换行/发送分段切换、重置弹窗尺寸），改完即刻热生效

(function __antigravityWorkbenchSettingsPanel() {
  'use strict';

  const STORAGE_KEY = '__agy_workbench_prefs_v1';
  const COMPOSER_STORAGE_KEY = '__agy_composer_expand_prefs_v1';
  const SECTION_ID = '__agy_workbench_settings_sec__';
  const GLOBAL_PREFS_KEY = '__AGY_WORKBENCH_PREFS__';
  const GLOBAL_PANEL_KEY = '__AGY_WORKBENCH_SETTINGS__';

  const DEFAULT_PREFS = Object.freeze({
    composerExpand: true,
    sidebarProjectDrag: true,
    mentionMenu: true,
    fileContextMenu: true,
    overviewPanel: true,
    scopedUiI18n: true,
  });

  function normalizeWorkbenchPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return {
      composerExpand: src.composerExpand !== false,
      sidebarProjectDrag: src.sidebarProjectDrag !== false,
      mentionMenu: src.mentionMenu !== false,
      fileContextMenu: src.fileContextMenu !== false,
      overviewPanel: src.overviewPanel !== false,
      scopedUiI18n: src.scopedUiI18n !== false,
    };
  }

  function normalizeComposerSubPrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    let glassLevel = 65;
    if (src.glassLevel !== undefined && src.glassLevel !== null && src.glassLevel !== '') {
      const n = Math.round(Number(src.glassLevel));
      if (Number.isFinite(n)) glassLevel = Math.max(0, Math.min(100, n));
    }
    return {
      enterMode: src.enterMode === 'enter_send' ? 'enter_send' : 'enter_newline',
      customRect: src.customRect && typeof src.customRect === 'object' ? src.customRect : null,
      glassLevel,
    };
  }

  function escapeHtml(raw) {
    return String(raw == null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function buildSettingsSectionHtml(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const prefs = normalizeWorkbenchPrefs(o.prefs);
    const comp = normalizeComposerSubPrefs(o.composerPrefs);
    const zh = o.zh !== false;

    const t = zh
      ? {
          secTitle: '工作台增强',
          secHint: '独立增强层 · 改完即刻生效',
          savedBadge: '已保存',
          modComposer: '毛玻璃大输入框',
          modComposerDesc: '底部栏放大按钮与快捷键支持，展开居中毛玻璃编辑弹窗并支持八向拖拽缩放',
          enterLbl: '弹窗内回车按键',
          enterDesc: '仅在毛玻璃放大弹窗内生效，收起后恢复原生发送习惯',
          enterNewline: '回车换行',
          enterSend: '回车发送',
          resetLbl: '弹窗尺寸与位置',
          resetDesc: '恢复默认 68% × 64% 居中窗口尺寸，清除拖拽记忆',
          resetBtn: '重置弹窗尺寸',
          resetDone: '已重置',
          glassLbl: '毛玻璃效果',
          glassDesc: '调节大输入框背景模糊与通透度（0% 为纯实底，100% 为高通透）',
          modDrag: '左侧栏原地项目拖拽',
          modDragDesc: '直接拖对话到左侧项目文件夹标题即可跨项目归类（含撤销提示与动态视图同步）',
          modMention: '/ 与 @ 菜单分类筛选',
          modMentionDesc: '为 / 与 @ 浮层添加分类筛选胶囊、单行紧凑排版与悬浮中文说明卡',
          modFileCtx: '文件与网页链接右键菜单',
          modFileCtxDesc: '右键聊天中的本地路径或网页链接，快捷定位文件夹、浏览器打开或复制路径',
          modOverview: '概览面板快捷网格与产出物增强',
          modOverviewDesc: '右上角概览顶部 2×2 快捷宫格、产出物标签汉化与右键定位支持',
          modScoped: '提问卡片与思考强度局部汉化',
          modScopedDesc: '仅翻译提问卡片按钮与模型/思考强度徽标，不误伤正文或模型用量统计',
        }
      : {
          secTitle: 'Workbench Enhancements',
          secHint: 'User Layer · Applied Immediately',
          savedBadge: 'Saved',
          modComposer: 'Frosted-Glass Large Input Modal',
          modComposerDesc: 'Toolbar toggle & shortcut to expand composer into a draggable, 8-way resizable glass modal',
          enterLbl: 'Enter key inside modal',
          enterDesc: 'Applies only while the large modal is expanded; collapses back to native Enter behavior',
          enterNewline: 'Enter = Newline',
          enterSend: 'Enter = Send',
          resetLbl: 'Modal size & position',
          resetDesc: 'Restore default 68% x 64% centered geometry and clear saved drag state',
          resetBtn: 'Reset size',
          resetDone: 'Reset',
          glassLbl: 'Frosted glass effect',
          glassDesc: 'Adjust modal backdrop blur and translucency (0% solid, 100% max frost)',
          modDrag: 'In-Place Sidebar Project Drag',
          modDragDesc: 'Drag chats directly onto project folder headers in the left sidebar (with undo toast)',
          modMention: 'Slash (/) & @ Menu Category Filter',
          modMentionDesc: 'Category filter pills, compact single-line rows, and hover descriptions for / and @ menus',
          modFileCtx: 'File & Web Link Context Menu',
          modFileCtxDesc: 'Right-click local file paths or http(s) links in chat to reveal in Explorer/Finder or copy',
          modOverview: 'Overview Panel 2x2 Quick Grid & Artifacts',
          modOverviewDesc: 'Compact 2x2 quick actions grid, artifact localization, and right-click path binding',
          modScoped: 'Scoped Ask-Question & Effort Localization',
          modScopedDesc: 'Localizes interactive question buttons and model effort badges without altering prose',
        };

    const mkSwitchRow = (id, key, label, desc, checked, extraHtml) =>
      '<div class="ag-s-row">' +
      '<div class="ag-s-row-main">' +
      '<div class="ag-s-row-info">' +
      '<label class="ag-s-row-label" for="' + id + '">' + escapeHtml(label) + '</label>' +
      '<div class="ag-s-row-desc">' + escapeHtml(desc) + '</div>' +
      '</div>' +
      '<input id="' + id + '" type="checkbox" switch role="switch" class="ag-s-switch" data-agy-wb-mod="' +
      key +
      '" aria-label="' +
      escapeHtml(label) +
      '" ' +
      (checked ? 'checked' : '') +
      ' />' +
      '</div>' +
      (extraHtml || '') +
      '</div>';

    const composerSubHtml =
      '<div class="ag-s-sublist" data-agy-wb-sub="composer"' +
      (prefs.composerExpand ? '' : ' hidden') +
      '><div class="ag-s-sublist-rail">' +
      '<div class="ag-s-subitem"><div class="ag-s-row-main">' +
      '<div class="ag-s-row-info"><div class="ag-s-sub-label">' +
      escapeHtml(t.enterLbl) +
      '</div><div class="ag-s-sub-desc">' +
      escapeHtml(t.enterDesc) +
      '</div></div>' +
      '<div class="ag-s-seg" role="group" aria-label="' +
      escapeHtml(t.enterLbl) +
      '">' +
      '<button type="button" class="ag-s-seg-btn" data-agy-wb-enter="enter_newline" aria-pressed="' +
      (comp.enterMode !== 'enter_send' ? 'true' : 'false') +
      '">' +
      escapeHtml(t.enterNewline) +
      '</button>' +
      '<button type="button" class="ag-s-seg-btn" data-agy-wb-enter="enter_send" aria-pressed="' +
      (comp.enterMode === 'enter_send' ? 'true' : 'false') +
      '">' +
      escapeHtml(t.enterSend) +
      '</button>' +
      '</div></div></div>' +
      '<div class="ag-s-subitem"><div class="ag-s-row-main">' +
      '<div class="ag-s-row-info"><div class="ag-s-sub-label">' +
      escapeHtml(t.resetLbl) +
      '</div><div class="ag-s-sub-desc">' +
      escapeHtml(t.resetDesc) +
      '</div></div>' +
      '<div class="ag-s-row-actions">' +
      '<span class="ag-s-hot-badge" data-agy-wb-reset-badge="1" hidden>' +
      escapeHtml(t.resetDone) +
      '</span>' +
      '<button type="button" class="ag-s-inline-btn" data-agy-wb-reset="1">' +
      escapeHtml(t.resetBtn) +
      '</button>' +
      '</div></div></div>' +
      '<div class="ag-s-subitem"><div class="ag-s-row-main">' +
      '<div class="ag-s-row-info"><div class="ag-s-sub-label">' +
      escapeHtml(t.glassLbl) +
      '</div><div class="ag-s-sub-desc">' +
      escapeHtml(t.glassDesc) +
      '</div></div>' +
      '<div class="ag-s-row-actions" style="gap:10px">' +
      '<input type="range" min="0" max="100" step="5" value="' +
      comp.glassLevel +
      '" data-agy-wb-glass="1" aria-label="' +
      escapeHtml(t.glassLbl) +
      '" style="width:128px;cursor:pointer;accent-color:var(--ag-s-primary, #2B7FFF)" />' +
      '<span class="ag-s-summary-pill" data-agy-wb-glass-val="1" style="min-width:44px;text-align:center">' +
      comp.glassLevel +
      '%</span>' +
      '</div></div></div>' +
      '</div></div>';

    return (
      '<div class="ag-s-section-head">' +
      '<span class="ag-s-section-title">' +
      escapeHtml(t.secTitle) +
      '</span>' +
      '<span class="ag-s-section-hint">' +
      escapeHtml(t.secHint) +
      '</span>' +
      '<span class="ag-s-hot-badge" data-agy-wb-saved="1" style="margin-left:auto" hidden>' +
      escapeHtml(t.savedBadge) +
      '</span>' +
      '</div>' +
      '<div class="ag-s-card">' +
      mkSwitchRow('ag-s-wb-composer', 'composerExpand', t.modComposer, t.modComposerDesc, prefs.composerExpand, composerSubHtml) +
      mkSwitchRow('ag-s-wb-drag', 'sidebarProjectDrag', t.modDrag, t.modDragDesc, prefs.sidebarProjectDrag) +
      mkSwitchRow('ag-s-wb-mention', 'mentionMenu', t.modMention, t.modMentionDesc, prefs.mentionMenu) +
      mkSwitchRow('ag-s-wb-filectx', 'fileContextMenu', t.modFileCtx, t.modFileCtxDesc, prefs.fileContextMenu) +
      mkSwitchRow('ag-s-wb-overview', 'overviewPanel', t.modOverview, t.modOverviewDesc, prefs.overviewPanel) +
      mkSwitchRow('ag-s-wb-scoped', 'scopedUiI18n', t.modScoped, t.modScopedDesc, prefs.scopedUiI18n) +
      '</div>'
    );
  }

  // ==================== Browser Runtime ====================
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (window[GLOBAL_PANEL_KEY] && typeof window[GLOBAL_PANEL_KEY].destroy === 'function') {
        window[GLOBAL_PANEL_KEY].destroy();
      }
    } catch {}

    const listeners = new Set();
    let observer = null;
    let rafTimer = null;
    let savedTimer = null;
    let resetBadgeTimer = null;
    const bootTimers = [];

    function readPrefsFromStorage() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
        return raw ? normalizeWorkbenchPrefs(JSON.parse(raw)) : normalizeWorkbenchPrefs(null);
      } catch {
        return normalizeWorkbenchPrefs(null);
      }
    }

    function writePrefsToStorage(next) {
      const normalized = normalizeWorkbenchPrefs(next);
      try {
        if (window.localStorage) {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        }
      } catch {}
      return normalized;
    }

    function readComposerSubPrefs() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(COMPOSER_STORAGE_KEY) : null;
        return raw ? normalizeComposerSubPrefs(JSON.parse(raw)) : normalizeComposerSubPrefs(null);
      } catch {
        return normalizeComposerSubPrefs(null);
      }
    }

    function writeComposerSubPrefs(patch) {
      const merged = normalizeComposerSubPrefs(Object.assign({}, readComposerSubPrefs(), patch || {}));
      try {
        if (window.localStorage) {
          window.localStorage.setItem(COMPOSER_STORAGE_KEY, JSON.stringify(merged));
        }
      } catch {}
      notifyListeners(readPrefsFromStorage());
      return merged;
    }

    function notifyListeners(prefs) {
      const snapshot = normalizeWorkbenchPrefs(prefs);
      listeners.forEach(function (fn) {
        try {
          fn(snapshot);
        } catch {}
      });
    }

    function isZhMode() {
      try {
        if (window.__AGY_ZH_API__ && typeof window.__AGY_ZH_API__.isEnabled === 'function') {
          return Boolean(window.__AGY_ZH_API__.isEnabled());
        }
      } catch {}
      return true;
    }

    const prefsApi = {
      get: function () {
        return readPrefsFromStorage();
      },
      isEnabled: function (key) {
        const prefs = readPrefsFromStorage();
        return Object.prototype.hasOwnProperty.call(prefs, key) ? Boolean(prefs[key]) : true;
      },
      set: function (patch) {
        const next = writePrefsToStorage(Object.assign({}, readPrefsFromStorage(), patch || {}));
        notifyListeners(next);
        syncControlsInSection();
        return next;
      },
      subscribe: function (fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.add(fn);
        return function () {
          listeners.delete(fn);
        };
      },
      readComposerPrefs: readComposerSubPrefs,
      writeComposerPrefs: writeComposerSubPrefs,
    };
    window[GLOBAL_PREFS_KEY] = prefsApi;

    function flashSavedBadge(sec) {
      const badge = sec ? sec.querySelector('[data-agy-wb-saved="1"]') : null;
      if (!badge) return;
      badge.hidden = false;
      if (savedTimer) clearTimeout(savedTimer);
      savedTimer = setTimeout(function () {
        savedTimer = null;
        if (badge.isConnected) badge.hidden = true;
      }, 1500);
    }

    function syncControlsInSection() {
      const sec = document.getElementById(SECTION_ID);
      if (!sec) return;
      const prefs = readPrefsFromStorage();
      const comp = readComposerSubPrefs();
      const switches = sec.querySelectorAll('input[data-agy-wb-mod]');
      for (let i = 0; i < switches.length; i++) {
        const sw = switches[i];
        const key = sw.getAttribute('data-agy-wb-mod');
        if (key && Object.prototype.hasOwnProperty.call(prefs, key)) {
          sw.checked = Boolean(prefs[key]);
        }
      }
      const sub = sec.querySelector('[data-agy-wb-sub="composer"]');
      if (sub) sub.hidden = !prefs.composerExpand;
      const enterBtns = sec.querySelectorAll('[data-agy-wb-enter]');
      for (let i = 0; i < enterBtns.length; i++) {
        const b = enterBtns[i];
        const mode = b.getAttribute('data-agy-wb-enter');
        const active = mode === 'enter_send' ? comp.enterMode === 'enter_send' : comp.enterMode !== 'enter_send';
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      const glassSlider = sec.querySelector('input[data-agy-wb-glass="1"]');
      if (glassSlider) glassSlider.value = String(comp.glassLevel);
      const glassVal = sec.querySelector('[data-agy-wb-glass-val="1"]');
      if (glassVal) glassVal.textContent = comp.glassLevel + '%';
    }

    function bindSectionEvents(sec) {
      sec.oninput = function (ev) {
        const target = ev && ev.target;
        if (!target || !target.getAttribute || target.getAttribute('data-agy-wb-glass') !== '1') return;
        const nextLevel = normalizeComposerSubPrefs({ glassLevel: target.value }).glassLevel;
        const glassVal = sec.querySelector('[data-agy-wb-glass-val="1"]');
        if (glassVal) glassVal.textContent = nextLevel + '%';
        writeComposerSubPrefs({ glassLevel: nextLevel });
      };

      sec.onchange = function (ev) {
        const target = ev && ev.target;
        if (!target || !target.getAttribute) return;
        if (target.getAttribute('data-agy-wb-glass') === '1') {
          const nextLevel = normalizeComposerSubPrefs({ glassLevel: target.value }).glassLevel;
          writeComposerSubPrefs({ glassLevel: nextLevel });
          flashSavedBadge(sec);
          return;
        }
        const modKey = target.getAttribute('data-agy-wb-mod');
        if (!modKey) return;
        const patch = {};
        patch[modKey] = Boolean(target.checked);
        prefsApi.set(patch);
        flashSavedBadge(sec);
      };

      sec.onclick = function (ev) {
        const target = ev && ev.target && ev.target.closest ? ev.target.closest('button') : null;
        if (!target || !sec.contains(target)) return;
        const enterMode = target.getAttribute('data-agy-wb-enter');
        if (enterMode) {
          ev.preventDefault();
          writeComposerSubPrefs({ enterMode: enterMode === 'enter_send' ? 'enter_send' : 'enter_newline' });
          syncControlsInSection();
          flashSavedBadge(sec);
          return;
        }
        if (target.getAttribute('data-agy-wb-reset') === '1') {
          ev.preventDefault();
          writeComposerSubPrefs({ customRect: null });
          const resetBadge = sec.querySelector('[data-agy-wb-reset-badge="1"]');
          if (resetBadge) {
            resetBadge.hidden = false;
            if (resetBadgeTimer) clearTimeout(resetBadgeTimer);
            resetBadgeTimer = setTimeout(function () {
              resetBadgeTimer = null;
              if (resetBadge.isConnected) resetBadge.hidden = true;
            }, 1500);
          }
          flashSavedBadge(sec);
        }
      };
    }

    function mountIntoSettingsPane() {
      const pane = document.getElementById('ag-settings-pane');
      if (!pane) return false;
      const sectionsWrap = pane.querySelector('.ag-s-sections');
      if (!sectionsWrap) return false;
      if (document.getElementById(SECTION_ID)) {
        syncControlsInSection();
        return true;
      }

      const sec = document.createElement('div');
      sec.id = SECTION_ID;
      sec.setAttribute('data-agy-zh-skip', '1');
      sec.innerHTML = buildSettingsSectionHtml({
        prefs: readPrefsFromStorage(),
        composerPrefs: readComposerSubPrefs(),
        zh: isZhMode(),
      });
      bindSectionEvents(sec);

      const updBtn = sectionsWrap.querySelector('#ag-s-check-update');
      let updGroup = updBtn;
      while (updGroup && updGroup.parentElement !== sectionsWrap) {
        updGroup = updGroup.parentElement;
      }
      if (updGroup && updGroup.parentElement === sectionsWrap) {
        sectionsWrap.insertBefore(sec, updGroup);
      } else {
        sectionsWrap.appendChild(sec);
      }
      return true;
    }

    function scheduleMount() {
      if (rafTimer) return;
      const sched = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame
        : function (fn) { return setTimeout(fn, 16); };
      rafTimer = sched(function () {
        rafTimer = null;
        mountIntoSettingsPane();
      });
    }

    function isSelfOwnedNode(node) {
      if (!node) return true;
      const el = node.nodeType === 1 ? node : node.parentElement;
      if (!el) return false;
      if (el.id === SECTION_ID) return true;
      return Boolean(el.closest && el.closest('#' + SECTION_ID));
    }

    function startObserver() {
      if (observer || typeof MutationObserver !== 'function') return;
      const root = document.body || document.documentElement;
      if (!root) return;
      observer = new MutationObserver(function (mutations) {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type !== 'childList' || !m.addedNodes || m.addedNodes.length === 0) continue;
          if (isSelfOwnedNode(m.target)) continue;
          if (document.getElementById('ag-settings-pane') && !document.getElementById(SECTION_ID)) {
            scheduleMount();
            return;
          }
        }
      });
      observer.observe(root, { childList: true, subtree: true });
    }

    function handleStorageEvent(ev) {
      if (!ev || (ev.key !== STORAGE_KEY && ev.key !== COMPOSER_STORAGE_KEY)) return;
      syncControlsInSection();
      notifyListeners(readPrefsFromStorage());
    }

    function destroy() {
      try {
        if (observer) {
          observer.disconnect();
          observer = null;
        }
      } catch {}
      try {
        while (bootTimers.length) clearTimeout(bootTimers.pop());
      } catch {}
      try {
        if (rafTimer) {
          if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(rafTimer);
          else clearTimeout(rafTimer);
          rafTimer = null;
        }
      } catch {}
      if (savedTimer) { clearTimeout(savedTimer); savedTimer = null; }
      if (resetBadgeTimer) { clearTimeout(resetBadgeTimer); resetBadgeTimer = null; }
      try { window.removeEventListener('storage', handleStorageEvent); } catch {}
      try {
        const sec = document.getElementById(SECTION_ID);
        if (sec && sec.parentNode) sec.parentNode.removeChild(sec);
      } catch {}
      listeners.clear();
      if (window[GLOBAL_PREFS_KEY] === prefsApi) delete window[GLOBAL_PREFS_KEY];
      if (window[GLOBAL_PANEL_KEY]) delete window[GLOBAL_PANEL_KEY];
      return true;
    }

    mountIntoSettingsPane();
    bootTimers.push(setTimeout(mountIntoSettingsPane, 200));
    startObserver();
    window.addEventListener('storage', handleStorageEvent);

    window[GLOBAL_PANEL_KEY] = {
      SECTION_ID,
      mountIntoSettingsPane,
      syncControlsInSection,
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
      STORAGE_KEY,
      COMPOSER_STORAGE_KEY,
      SECTION_ID,
      GLOBAL_PREFS_KEY,
      DEFAULT_PREFS,
      normalizeWorkbenchPrefs,
      normalizeComposerSubPrefs,
      buildSettingsSectionHtml,
    };
  }
})();
