// Google Antigravity 2.x 聊天输入框毛玻璃放大弹窗增强器
// 职责：
// 1. 在聊天输入框底部工具栏右侧（上下文圆环旁）挂载「放大/缩小」按钮，支持 Ctrl/Cmd+Shift+E 切换与 Esc 收起
// 2. 放大后原地将真实 Lexical 输入容器提升为居中毛玻璃浮窗（默认 68% x 64%），完整保留 @ / 图片附件 与模型切换能力
// 3. 支持顶部栏自由拖拽、8 方向边框/角点自由缩放、双击切换大屏，并将尺寸/位置记忆在 localStorage（支持一键重置）
// 4. 仅在放大弹窗内生效自定义回车模式：默认 Enter 换行 + Ctrl/Cmd+Enter 发送，可一键切换 Enter 发送，并记住偏好

(function __antigravityComposerExpandModal() {
  'use strict';

  const STYLE_ID = '__agy_composer_expand_style__';
  const BACKDROP_ID = '__agy_composer_backdrop__';
  const GLOBAL_KEY = '__AGY_COMPOSER_EXPAND__';
  const STORAGE_KEY = '__agy_composer_expand_prefs_v1';

  const DEFAULT_WIDTH_RATIO = 0.68;
  const DEFAULT_HEIGHT_RATIO = 0.64;
  const DEFAULT_GLASS_LEVEL = 65;
  const MIN_WIDTH = 420;
  const MIN_HEIGHT = 280;
  const VIEWPORT_MARGIN = 16;
  const IS_MAC = typeof navigator !== 'undefined' && /Mac|Darwin/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
  const TOGGLE_KEY_LABEL = IS_MAC ? '⌘⇧E' : 'Ctrl+Shift+E';
  const SEND_KEY_LABEL = IS_MAC ? '⌘+Enter' : 'Ctrl+Enter';

  const RESIZE_DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

  function computeDefaultRect(vw, vh) {
    const safeVw = Math.max(240, Number(vw) || 1280);
    const safeVh = Math.max(200, Number(vh) || 800);
    const availW = Math.max(240, safeVw - VIEWPORT_MARGIN * 2);
    const availH = Math.max(200, safeVh - VIEWPORT_MARGIN * 2);
    const minW = Math.min(MIN_WIDTH, availW);
    const minH = Math.min(MIN_HEIGHT, availH);
    const width = Math.round(Math.max(minW, Math.min(availW, safeVw * DEFAULT_WIDTH_RATIO)));
    const height = Math.round(Math.max(minH, Math.min(availH, safeVh * DEFAULT_HEIGHT_RATIO)));
    const left = Math.round((safeVw - width) / 2);
    const top = Math.round((safeVh - height) / 2);
    return { left, top, width, height };
  }

  function clampNum(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function clampRect(rect, vw, vh) {
    const safeVw = Math.max(240, Number(vw) || 1280);
    const safeVh = Math.max(200, Number(vh) || 800);
    if (!rect || typeof rect !== 'object') {
      return computeDefaultRect(safeVw, safeVh);
    }
    const availW = Math.max(240, safeVw - VIEWPORT_MARGIN * 2);
    const availH = Math.max(200, safeVh - VIEWPORT_MARGIN * 2);
    const minW = Math.min(MIN_WIDTH, availW);
    const minH = Math.min(MIN_HEIGHT, availH);
    const rawW = Number(rect.width);
    const rawH = Number(rect.height);
    const width = Math.round(clampNum(Number.isFinite(rawW) ? rawW : safeVw * DEFAULT_WIDTH_RATIO, minW, availW));
    const height = Math.round(clampNum(Number.isFinite(rawH) ? rawH : safeVh * DEFAULT_HEIGHT_RATIO, minH, availH));
    const maxLeft = Math.max(VIEWPORT_MARGIN, safeVw - width - VIEWPORT_MARGIN);
    const maxTop = Math.max(VIEWPORT_MARGIN, safeVh - height - VIEWPORT_MARGIN);
    const rawL = Number(rect.left);
    const rawT = Number(rect.top);
    const left = Math.round(clampNum(Number.isFinite(rawL) ? rawL : (safeVw - width) / 2, VIEWPORT_MARGIN, maxLeft));
    const top = Math.round(clampNum(Number.isFinite(rawT) ? rawT : (safeVh - height) / 2, VIEWPORT_MARGIN, maxTop));
    return { left, top, width, height };
  }

  function computeResizedRect(startRect, dir, dx, dy, vw, vh) {
    const safeVw = Math.max(240, Number(vw) || 1280);
    const safeVh = Math.max(200, Number(vh) || 800);
    const availW = Math.max(240, safeVw - VIEWPORT_MARGIN * 2);
    const availH = Math.max(200, safeVh - VIEWPORT_MARGIN * 2);
    const minW = Math.min(MIN_WIDTH, availW);
    const minH = Math.min(MIN_HEIGHT, availH);

    let left = Number(startRect.left) || VIEWPORT_MARGIN;
    let top = Number(startRect.top) || VIEWPORT_MARGIN;
    let width = Number(startRect.width) || minW;
    let height = Number(startRect.height) || minH;
    const right = left + width;
    const bottom = top + height;
    const d = String(dir || '');

    if (d.indexOf('e') !== -1) {
      const maxW = Math.max(minW, safeVw - VIEWPORT_MARGIN - left);
      width = Math.round(clampNum(width + dx, minW, maxW));
    }
    if (d.indexOf('w') !== -1) {
      const maxLeft = right - minW;
      left = Math.round(clampNum(left + dx, VIEWPORT_MARGIN, maxLeft));
      width = Math.round(right - left);
    }
    if (d.indexOf('s') !== -1) {
      const maxH = Math.max(minH, safeVh - VIEWPORT_MARGIN - top);
      height = Math.round(clampNum(height + dy, minH, maxH));
    }
    if (d.indexOf('n') !== -1) {
      const maxTop = bottom - minH;
      top = Math.round(clampNum(top + dy, VIEWPORT_MARGIN, maxTop));
      height = Math.round(bottom - top);
    }
    return { left, top, width, height };
  }

  function computeDraggedRect(startRect, dx, dy, vw, vh) {
    const safeVw = Math.max(240, Number(vw) || 1280);
    const safeVh = Math.max(200, Number(vh) || 800);
    const width = Math.round(Number(startRect.width) || MIN_WIDTH);
    const height = Math.round(Number(startRect.height) || MIN_HEIGHT);
    const minLeft = Math.min(VIEWPORT_MARGIN, 80 - width);
    const maxLeft = Math.max(minLeft, safeVw - 80);
    const maxTop = Math.max(8, safeVh - 64);
    const left = Math.round(clampNum((Number(startRect.left) || 0) + dx, minLeft, maxLeft));
    const top = Math.round(clampNum((Number(startRect.top) || 0) + dy, 8, maxTop));
    return { left, top, width, height };
  }

  function normalizeGlassLevel(val) {
    if (val === undefined || val === null || val === '') return DEFAULT_GLASS_LEVEL;
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return DEFAULT_GLASS_LEVEL;
    return clampNum(n, 0, 100);
  }

  function computeGlassVars(level) {
    const lvl = normalizeGlassLevel(level);
    const r = lvl / 100;
    return {
      level: lvl,
      modalBlur: Math.round(r * 34) + 'px',
      backdropBlur: Math.round(r * 16) + 'px',
      saturate: Math.round(100 + r * 100) + '%',
      bdSaturate: Math.round(100 + r * 65) + '%',
      darkAlpha: Number((0.98 - r * 0.30).toFixed(2)),
      lightAlpha: Number((0.99 - r * 0.27).toFixed(2)),
      bdDarkAlpha: Number((0.42 + r * 0.18).toFixed(2)),
      bdLightAlpha: Number((0.44 + r * 0.18).toFixed(2)),
    };
  }

  function normalizePrefs(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const enterMode = obj.enterMode === 'enter_send' ? 'enter_send' : 'enter_newline';
    const glassLevel = normalizeGlassLevel(obj.glassLevel);
    let customRect = null;
    if (obj.customRect && typeof obj.customRect === 'object') {
      const { left, top, width, height } = obj.customRect;
      if (
        Number.isFinite(Number(left)) &&
        Number.isFinite(Number(top)) &&
        Number.isFinite(Number(width)) &&
        Number.isFinite(Number(height)) &&
        Number(width) >= 240 &&
        Number(height) >= 200
      ) {
        customRect = {
          left: Math.round(Number(left)),
          top: Math.round(Number(top)),
          width: Math.round(Number(width)),
          height: Math.round(Number(height)),
        };
      }
    }
    return { enterMode, customRect, glassLevel };
  }

  function countTextStats(text) {
    const clean = String(text || '').replace(/\u200b/g, '');
    if (!clean) return { chars: 0, lines: 1 };
    const normalized = clean.replace(/\r\n/g, '\n');
    return {
      chars: normalized.length,
      lines: Math.max(1, normalized.split('\n').length),
    };
  }

  function decideEnterKeyAction(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (!o.expanded || o.isComposing || o.menuOpen || o.key !== 'Enter') {
      return 'passthrough';
    }
    const mode = o.enterMode === 'enter_send' ? 'enter_send' : 'enter_newline';
    const hasSendMod = Boolean(o.ctrlKey || o.metaKey) && !o.altKey;
    const plainEnter = !o.shiftKey && !o.ctrlKey && !o.metaKey && !o.altKey;

    if (mode === 'enter_newline') {
      if (plainEnter) return 'insert_newline';
      if (hasSendMod) return 'send';
      return 'passthrough';
    }
    if (plainEnter) return 'send_native';
    if (hasSendMod) return 'send';
    return 'passthrough';
  }

  function findLexicalCommand(lex, typeName) {
    if (!lex || !lex._commands || typeof lex._commands.keys !== 'function') return null;
    try {
      const iter = lex._commands.keys();
      let step = iter.next();
      while (!step.done) {
        const k = step.value;
        if (k && k.type === typeName) return k;
        step = iter.next();
      }
    } catch {}
    return null;
  }

  function dispatchLexicalLineBreak(ed, dispatchFallback) {
    if (!ed) return false;
    const lex = ed.__lexicalEditor;
    const cmd = findLexicalCommand(lex, 'INSERT_LINE_BREAK_COMMAND');
    if (cmd && typeof lex.dispatchCommand === 'function') {
      try {
        if (lex.dispatchCommand(cmd, false)) return true;
      } catch {}
    }
    if (typeof dispatchFallback === 'function') {
      return Boolean(dispatchFallback(ed));
    }
    return false;
  }

  function isVisiblePopupElement(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    if (el.style) {
      if (el.style.display === 'none' || el.style.visibility === 'hidden') return false;
    }
    try {
      const r = el.getBoundingClientRect();
      if (!r || !(r.width > 0 && r.height > 0)) return false;
    } catch {
      return false;
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      try {
        const cs = window.getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
      } catch {}
    }
    return true;
  }

  function isIgnoredMutationTarget(node) {
    if (!node) return true;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return false;
    if (el.id === BACKDROP_ID) return true;
    if (typeof el.getAttribute === 'function') {
      if (
        el.getAttribute('data-agy-ce-toggle') === '1' ||
        el.getAttribute('data-agy-ce-header') === '1' ||
        el.getAttribute('data-agy-ce-resize')
      ) {
        return true;
      }
    }
    if (typeof el.closest === 'function') {
      if (el.closest('[data-agy-ce-toggle="1"], [data-agy-ce-header="1"], [data-agy-ce-resize], #' + BACKDROP_ID)) {
        return true;
      }
    }
    return false;
  }

  function findComposerRoot(card) {
    if (!card) return null;
    if (typeof card.closest === 'function') {
      return card.closest('.surface-composer') || card.closest('[data-testid="agent-input-box"]') || card;
    }
    return card;
  }

  function resolveToggleMountAnchor(card) {
    if (!card || typeof card.querySelector !== 'function') return null;
    return { container: card, refNode: null };
  }

  function buildComposerExpandCss() {
    return [
      '@keyframes agyCeFadeIn { from { opacity: 0; } to { opacity: 1; } }',
      '@keyframes agyCePopIn { from { opacity: 0; transform: scale(0.975); } to { opacity: 1; transform: scale(1); } }',
      '#' + BACKDROP_ID + ' {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 2147483590;',
      '  background: rgba(10, 12, 16, var(--agy-ce-bd-dark-alpha, 0.54));',
      '  backdrop-filter: blur(var(--agy-ce-bd-blur, 10px)) saturate(var(--agy-ce-bd-sat, 142%));',
      '  -webkit-backdrop-filter: blur(var(--agy-ce-bd-blur, 10px)) saturate(var(--agy-ce-bd-sat, 142%));',
      '  display: none;',
      '  animation: agyCeFadeIn 130ms ease-out;',
      '}',
      'html[data-ag-preset="codex-pure-white"] #' + BACKDROP_ID + ',',
      'html[data-ag-theme-mode="light"] #' + BACKDROP_ID + ',',
      'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + BACKDROP_ID + ' {',
      '  background: rgba(244, 246, 250, var(--agy-ce-bd-light-alpha, 0.56));',
      '}',
      '[data-testid="conversation-view"]:has([data-agy-composer-expanded="1"]),',
      '.agy-sheet:has([data-agy-composer-expanded="1"]),',
      '.relative.z-10:has([data-agy-composer-expanded="1"]),',
      '[data-testid="subagent-tab-composer"]:has([data-agy-composer-expanded="1"]) {',
      '  isolation: auto !important;',
      '  z-index: auto !important;',
      '}',
      '[data-testid="agent-input-box"][data-agy-composer-placeholder="1"] {',
      '  min-height: var(--agy-ce-placeholder-h, 108px) !important;',
      '}',
      '[data-radix-popper-content-wrapper],',
      '[data-base-ui-portal] > *,',
      '[data-base-ui-portal] [data-side],',
      '[data-floating-ui-portal] > *,',
      '[data-mention-menu], [data-chat-mention-menu], [data-testid="chat-mention-menu"] {',
      '  z-index: 2147483640 !important;',
      '}',
      '[data-agy-composer-expanded="1"] {',
      '  position: fixed !important;',
      '  z-index: 2147483600 !important;',
      '  margin: 0 !important;',
      '  padding: 1px !important;',
      '  display: flex !important;',
      '  flex-direction: column !important;',
      '  border-radius: 16px !important;',
      '  background: rgba(24, 26, 32, var(--agy-ce-dark-alpha, 0.79)) !important;',
      '  border: 1px solid rgba(255, 255, 255, 0.14) !important;',
      '  backdrop-filter: blur(var(--agy-ce-modal-blur, 22px)) saturate(var(--agy-ce-modal-sat, 165%)) !important;',
      '  -webkit-backdrop-filter: blur(var(--agy-ce-modal-blur, 22px)) saturate(var(--agy-ce-modal-sat, 165%)) !important;',
      '  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(255, 255, 255, 0.06) inset !important;',
      '  overflow: hidden !important;',
      '  animation: agyCePopIn 140ms cubic-bezier(0.16, 1, 0.3, 1);',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-agy-composer-expanded="1"],',
      'html[data-ag-theme-mode="light"] [data-agy-composer-expanded="1"],',
      'html:not([data-ag-theme-mode="dark"]) body:not(.dark) [data-agy-composer-expanded="1"] {',
      '  background: rgba(255, 255, 255, var(--agy-ce-light-alpha, 0.81)) !important;',
      '  border: 1px solid rgba(15, 23, 42, 0.12) !important;',
      '  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.18), 0 0 0 1px rgba(255, 255, 255, 0.72) inset !important;',
      '}',
      '[data-agy-composer-expanded="1"] > .surface-composer-card {',
      '  flex: 1 1 auto !important;',
      '  min-height: 0 !important;',
      '  width: 100% !important;',
      '  display: flex !important;',
      '  flex-direction: column !important;',
      '  background: transparent !important;',
      '  padding: 0 0 6px !important;',
      '  border-radius: inherit !important;',
      '}',
      '[data-agy-composer-expanded="1"] .surface-composer-card > div:has([data-lexical-editor="true"]),',
      '[data-agy-composer-expanded="1"] div:has(> [data-lexical-editor="true"]),',
      '[data-agy-composer-expanded="1"] div:has(> div > [data-lexical-editor="true"]),',
      '[data-agy-composer-expanded="1"] div:has(> div > div > [data-lexical-editor="true"]) {',
      '  flex: 1 1 auto !important;',
      '  min-height: 0 !important;',
      '  display: flex !important;',
      '  flex-direction: column !important;',
      '}',
      '[data-agy-composer-expanded="1"] [data-lexical-editor="true"] {',
      '  flex: 1 1 0% !important;',
      '  height: 100% !important;',
      '  min-height: 160px !important;',
      '  max-height: none !important;',
      '  overflow-y: auto !important;',
      '  padding: 14px 18px !important;',
      '  font-size: 14px !important;',
      '  line-height: 1.65 !important;',
      '  transition: none !important;',
      '}',
      '[data-agy-composer-expanded="1"] .agy-composer-footer {',
      '  flex-shrink: 0 !important;',
      '  padding: 6px 10px 10px !important;',
      '  border-top: 1px solid rgba(255, 255, 255, 0.08) !important;',
      '}',
      'html[data-ag-preset="codex-pure-white"] [data-agy-composer-expanded="1"] .agy-composer-footer,',
      'html[data-ag-theme-mode="light"] [data-agy-composer-expanded="1"] .agy-composer-footer {',
      '  border-top-color: rgba(15, 23, 42, 0.08) !important;',
      '}',
      '[data-agy-composer-expanded="1"] .ag-live-metrics-pill {',
      '  margin-left: 10px !important;',
      '  margin-bottom: 6px !important;',
      '}',
      '[data-agy-ce-header="1"] {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  height: 40px;',
      '  padding: 0 12px 0 14px;',
      '  border-bottom: 1px solid rgba(255, 255, 255, 0.09);',
      '  background: rgba(255, 255, 255, 0.03);',
      '  cursor: grab;',
      '  user-select: none;',
      '  flex-shrink: 0;',
      '  font: 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
      '}',
      '[data-agy-ce-header="1"]:active { cursor: grabbing; }',
      'html[data-ag-preset="codex-pure-white"] [data-agy-ce-header="1"],',
      'html[data-ag-theme-mode="light"] [data-agy-ce-header="1"],',
      'html:not([data-ag-theme-mode="dark"]) body:not(.dark) [data-agy-ce-header="1"] {',
      '  border-bottom-color: rgba(15, 23, 42, 0.08);',
      '  background: rgba(15, 23, 42, 0.03);',
      '}',
      '.agy-ce-left, .agy-ce-right { display: flex; align-items: center; gap: 8px; min-width: 0; }',
      '.agy-ce-title { font-size: 12.5px; font-weight: 600; color: #f4f4f5; white-space: nowrap; }',
      '.agy-ce-stats { font-size: 11px; color: #a1a1aa; white-space: nowrap; }',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-title,',
      'html[data-ag-theme-mode="light"] .agy-ce-title { color: #18181b; }',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-stats,',
      'html[data-ag-theme-mode="light"] .agy-ce-stats { color: #71717a; }',
      '.agy-ce-pill {',
      '  display: inline-flex; align-items: center; gap: 5px; height: 25px; padding: 0 9px;',
      '  border-radius: 999px; border: 1px solid rgba(96, 165, 250, 0.35);',
      '  background: rgba(59, 130, 246, 0.14); color: #93c5fd;',
      '  font-size: 11.5px; font-weight: 500; cursor: pointer; white-space: nowrap;',
      '  transition: background-color 120ms ease, border-color 120ms ease;',
      '}',
      '.agy-ce-pill:hover { background: rgba(59, 130, 246, 0.24); border-color: rgba(96, 165, 250, 0.55); }',
      '.agy-ce-pill[data-mode="enter_send"] {',
      '  border-color: rgba(161, 161, 170, 0.32); background: rgba(161, 161, 170, 0.12); color: #d4d4d8;',
      '}',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-pill,',
      'html[data-ag-theme-mode="light"] .agy-ce-pill {',
      '  border-color: rgba(37, 99, 235, 0.3); background: rgba(37, 99, 235, 0.08); color: #1d4ed8;',
      '}',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-pill[data-mode="enter_send"],',
      'html[data-ag-theme-mode="light"] .agy-ce-pill[data-mode="enter_send"] {',
      '  border-color: rgba(15, 23, 42, 0.16); background: rgba(15, 23, 42, 0.05); color: #3f3f46;',
      '}',
      '.agy-ce-hdr-btn {',
      '  display: inline-flex; align-items: center; justify-content: center; height: 25px; padding: 0 8px;',
      '  border-radius: 6px; border: 1px solid transparent; background: transparent;',
      '  color: #a1a1aa; font-size: 11.5px; cursor: pointer;',
      '  transition: background-color 120ms ease, color 120ms ease;',
      '}',
      '.agy-ce-hdr-btn:hover { background: rgba(255, 255, 255, 0.08); color: #ffffff; }',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-hdr-btn,',
      'html[data-ag-theme-mode="light"] .agy-ce-hdr-btn { color: #52525b; }',
      'html[data-ag-preset="codex-pure-white"] .agy-ce-hdr-btn:hover,',
      'html[data-ag-theme-mode="light"] .agy-ce-hdr-btn:hover { background: rgba(15, 23, 42, 0.06); color: #18181b; }',
      '[data-agy-ce-resize] { position: absolute; z-index: 20; touch-action: none; }',
      '[data-agy-ce-resize="n"] { top: 0; left: 14px; right: 14px; height: 8px; cursor: ns-resize; }',
      '[data-agy-ce-resize="s"] { bottom: 0; left: 14px; right: 14px; height: 5px; cursor: ns-resize; }',
      '[data-agy-ce-resize="e"] { right: 0; top: 14px; bottom: 14px; width: 8px; cursor: ew-resize; }',
      '[data-agy-ce-resize="w"] { left: 0; top: 14px; bottom: 14px; width: 8px; cursor: ew-resize; }',
      '[data-agy-ce-resize="nw"] { top: 0; left: 0; width: 14px; height: 14px; cursor: nwse-resize; }',
      '[data-agy-ce-resize="ne"] { top: 0; right: 0; width: 14px; height: 14px; cursor: nesw-resize; }',
      '[data-agy-ce-resize="sw"] { bottom: 0; left: 0; width: 14px; height: 14px; cursor: nesw-resize; }',
      '[data-agy-ce-resize="se"] { bottom: 0; right: 0; width: 14px; height: 14px; cursor: nwse-resize; }',
      '[data-agy-ce-resize="se"]::after {',
      '  content: ""; position: absolute; right: 4px; bottom: 4px; width: 7px; height: 7px;',
      '  border-right: 1.5px solid rgba(161, 161, 170, 0.55); border-bottom: 1.5px solid rgba(161, 161, 170, 0.55);',
      '  border-bottom-right-radius: 2px; pointer-events: none;',
      '}',
      '[data-agy-ce-card-host="1"] { position: relative !important; }',
      '[data-agy-ce-card-host="1"]:not(:has([data-agy-ce-header="1"])) [data-lexical-editor="true"] { padding-right: 34px !important; }',
      '[data-agy-ce-toggle="1"] {',
      '  position: absolute !important;',
      '  top: 7px !important;',
      '  right: 8px !important;',
      '  z-index: 6 !important;',
      '  opacity: 0.62;',
      '  transition: background-color 120ms ease, color 120ms ease, opacity 120ms ease;',
      '}',
      '[data-agy-ce-toggle="1"]:hover { opacity: 1; }',
      '[data-agy-composer-expanded="1"] [data-agy-ce-toggle="1"] { display: none !important; }',
    ].join('\n');
  }

  // ==================== Browser Runtime ====================
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
        window[GLOBAL_KEY].destroy();
      }
    } catch {}

    let observer = null;
    let rafTimer = null;
    let expandedComposer = null;
    let headerEl = null;
    let statsEl = null;
    let enterBtnEl = null;
    let resizeHandles = [];
    let activeBoxEl = null;
    let dragCleanup = null;
    let isSynthesizingEnter = false;
    let editorUpdateUnsub = null;
    let suppressNextBackdropClick = false;
    const bootTimers = [];

    function readPrefs() {
      try {
        const raw = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
        return raw ? normalizePrefs(JSON.parse(raw)) : normalizePrefs(null);
      } catch {
        return normalizePrefs(null);
      }
    }

    function isComposerExpandEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function') return Boolean(wp.isEnabled('composerExpand'));
      } catch {}
      return true;
    }

    function writePrefs(next) {
      try {
        if (window.localStorage) {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizePrefs(next)));
        }
      } catch {}
      try {
        if (window.__AGY_WORKBENCH_SETTINGS__ && typeof window.__AGY_WORKBENCH_SETTINGS__.syncControlsInSection === 'function') {
          window.__AGY_WORKBENCH_SETTINGS__.syncControlsInSection();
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
      style.textContent = buildComposerExpandCss();
      host.appendChild(style);
    }

    function ensureBackdrop() {
      let bd = document.getElementById(BACKDROP_ID);
      if (!bd) {
        bd = document.createElement('div');
        bd.id = BACKDROP_ID;
        bd.setAttribute('data-agy-zh-skip', '1');
        bd.onpointerdown = function () {
          const ed = expandedComposer ? expandedComposer.querySelector('[data-lexical-editor="true"]') : null;
          suppressNextBackdropClick = isEscapePopupOpen(ed);
        };
        bd.onclick = function () {
          if (suppressNextBackdropClick) {
            suppressNextBackdropClick = false;
            return;
          }
          collapseComposer();
        };
        (document.body || document.documentElement).appendChild(bd);
      }
      return bd;
    }

    function createToggleIcon(isShrink) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('width', '15');
      svg.setAttribute('height', '15');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.75');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.pointerEvents = 'none';
      const paths = isShrink
        ? ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7']
        : ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'];
      for (let i = 0; i < paths.length; i++) {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', paths[i]);
        svg.appendChild(p);
      }
      return svg;
    }

    function updateButtonAppearance(btn, isExpanded) {
      if (!btn) return false;
      const nextState = isExpanded ? '1' : '0';
      if (btn.getAttribute('data-agy-ce-state') === nextState && btn.firstChild) {
        return false;
      }
      btn.setAttribute('data-agy-ce-state', nextState);
      while (btn.firstChild) btn.removeChild(btn.firstChild);
      btn.appendChild(createToggleIcon(isExpanded));
      btn.setAttribute('aria-label', isExpanded ? '缩小输入框 (' + TOGGLE_KEY_LABEL + ')' : '放大输入框 (' + TOGGLE_KEY_LABEL + ')');
      btn.setAttribute('title', isExpanded ? '缩小输入框 (' + TOGGLE_KEY_LABEL + ' / Esc)' : '放大至毛玻璃编辑弹窗 (' + TOGGLE_KEY_LABEL + ')');
      return true;
    }

    function findComposerCards() {
      const cards = Array.prototype.slice.call(document.querySelectorAll('.surface-composer-card'));
      if (cards.length > 0) return cards;
      const seen = new Set();
      const out = [];
      const editors = document.querySelectorAll('[data-lexical-editor="true"]');
      for (let i = 0; i < editors.length; i++) {
        const ed = editors[i];
        if (!ed || (ed.closest && (ed.closest('[data-agy-ce-header="1"]') || ed.closest('[role="dialog"]')))) continue;
        const card = (ed.closest && (ed.closest('.surface-composer-card') || ed.closest('[data-testid="agent-input-box"]') || ed.closest('form'))) || ed.parentElement;
        if (card && !seen.has(card)) {
          seen.add(card);
          out.push(card);
        }
      }
      return out;
    }

    function syncToggleButtons() {
      if (!isComposerExpandEnabled()) {
        if (expandedComposer) collapseComposer();
        const existing = document.querySelectorAll('[data-agy-ce-toggle="1"]');
        for (let i = 0; i < existing.length; i++) {
          if (existing[i].parentNode) existing[i].parentNode.removeChild(existing[i]);
        }
        const hosts = document.querySelectorAll('[data-agy-ce-card-host="1"]');
        for (let i = 0; i < hosts.length; i++) {
          hosts[i].removeAttribute('data-agy-ce-card-host');
        }
        return;
      }
      const cards = findComposerCards();
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const anchor = resolveToggleMountAnchor(card);
        if (!anchor || !anchor.container) continue;
        if (card.getAttribute && card.getAttribute('data-agy-ce-card-host') !== '1') {
          card.setAttribute('data-agy-ce-card-host', '1');
        }
        const composer = findComposerRoot(card);
        const isExp = Boolean(composer && composer === expandedComposer);
        let btn = card.querySelector('[data-agy-ce-toggle="1"]') || anchor.container.querySelector('[data-agy-ce-toggle="1"]');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('data-agy-ce-toggle', '1');
          btn.setAttribute('data-agy-zh-skip', '1');
          btn.className = 'agy-button agy-button-icon-lg inline-flex items-center justify-center h-7 w-7 rounded-lg bg-transparent text-secondary-foreground hover:text-foreground hover:bg-secondary/60 cursor-pointer border-none outline-none';
          btn.onclick = function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            const curCard = btn.closest('[data-agy-ce-card-host="1"]') || btn.closest('.surface-composer-card') || btn.closest('[data-testid="agent-input-box"]') || btn.closest('form') || card;
            const targetComp = findComposerRoot(curCard);
            if (targetComp === expandedComposer) collapseComposer();
            else if (targetComp) expandComposer(targetComp);
          };
          updateButtonAppearance(btn, isExp);
          anchor.container.appendChild(btn);
        } else {
          updateButtonAppearance(btn, isExp);
          if (btn.parentElement !== anchor.container) {
            anchor.container.appendChild(btn);
          }
        }
      }
    }

    function applyModalRect(composer, rect) {
      if (!composer || !rect) return;
      composer.style.left = rect.left + 'px';
      composer.style.top = rect.top + 'px';
      composer.style.width = rect.width + 'px';
      composer.style.height = rect.height + 'px';
    }

    function updateEnterPill(prefs) {
      if (!enterBtnEl) return;
      const mode = prefs.enterMode === 'enter_send' ? 'enter_send' : 'enter_newline';
      enterBtnEl.setAttribute('data-mode', mode);
      enterBtnEl.textContent = mode === 'enter_newline'
        ? '回车：换行 · ' + SEND_KEY_LABEL + ' 发送'
        : '回车：发送 · Shift+Enter 换行';
      enterBtnEl.title = '点击切换回车按键行为（仅在当前放大弹窗内生效，缩小后恢复原版）';
    }

    function refreshEditorStats() {
      if (!statsEl || !expandedComposer) return;
      const ed = expandedComposer.querySelector('[data-lexical-editor="true"]');
      const hasAnyText = Boolean(ed && (ed.textContent || '').replace(/\u200b/g, ''));
      const txt = !hasAnyText ? '' : (ed.innerText || ed.textContent || '').replace(/\n$/, '');
      const st = countTextStats(txt);
      statsEl.textContent = st.chars + ' 字 · ' + st.lines + ' 行';
    }

    function startPointerTracking(onMove, onUp) {
      if (dragCleanup) {
        dragCleanup();
        dragCleanup = null;
      }
      const handleMove = function (ev) {
        onMove(ev);
      };
      const handleUp = function (ev) {
        cleanup();
        onUp(ev);
      };
      const cleanup = function () {
        document.removeEventListener('pointermove', handleMove, true);
        document.removeEventListener('pointerup', handleUp, true);
        document.removeEventListener('pointercancel', handleUp, true);
        dragCleanup = null;
      };
      dragCleanup = cleanup;
      document.addEventListener('pointermove', handleMove, true);
      document.addEventListener('pointerup', handleUp, true);
      document.addEventListener('pointercancel', handleUp, true);
    }

    function getCurrentComposerRect(composer) {
      const r = composer.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        top: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    }

    function mountModalChrome(composer) {
      const card = composer.querySelector('.surface-composer-card') || composer;
      if (!card) return;
      const prefs = readPrefs();

      headerEl = document.createElement('div');
      headerEl.setAttribute('data-agy-ce-header', '1');
      headerEl.setAttribute('data-agy-zh-skip', '1');

      const leftDiv = document.createElement('div');
      leftDiv.className = 'agy-ce-left';
      const titleSpan = document.createElement('span');
      titleSpan.className = 'agy-ce-title';
      titleSpan.textContent = '长文本编辑';
      statsEl = document.createElement('span');
      statsEl.className = 'agy-ce-stats';
      leftDiv.appendChild(titleSpan);
      leftDiv.appendChild(statsEl);

      const rightDiv = document.createElement('div');
      rightDiv.className = 'agy-ce-right';

      enterBtnEl = document.createElement('button');
      enterBtnEl.type = 'button';
      enterBtnEl.className = 'agy-ce-pill';
      enterBtnEl.setAttribute('data-agy-ce-action', 'toggle-enter');
      updateEnterPill(prefs);
      enterBtnEl.onclick = function (ev) {
        ev.stopPropagation();
        const cur = readPrefs();
        cur.enterMode = cur.enterMode === 'enter_newline' ? 'enter_send' : 'enter_newline';
        writePrefs(cur);
        updateEnterPill(cur);
      };

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'agy-ce-hdr-btn';
      resetBtn.setAttribute('data-agy-ce-action', 'reset-rect');
      resetBtn.textContent = '重置大小';
      resetBtn.title = '恢复默认 68% x 64% 居中弹窗';
      resetBtn.onclick = function (ev) {
        ev.stopPropagation();
        const cur = readPrefs();
        cur.customRect = null;
        writePrefs(cur);
        applyModalRect(composer, computeDefaultRect(window.innerWidth, window.innerHeight));
      };

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'agy-ce-hdr-btn';
      closeBtn.setAttribute('data-agy-ce-action', 'collapse');
      closeBtn.textContent = '收起';
      closeBtn.title = '收起至底部工具栏 (Esc / ' + TOGGLE_KEY_LABEL + ')';
      closeBtn.onclick = function (ev) {
        ev.stopPropagation();
        collapseComposer();
      };

      rightDiv.appendChild(enterBtnEl);
      rightDiv.appendChild(resetBtn);
      rightDiv.appendChild(closeBtn);
      headerEl.appendChild(leftDiv);
      headerEl.appendChild(rightDiv);

      headerEl.onpointerdown = function (ev) {
        if (ev.button !== 0 || (ev.target && ev.target.closest('button'))) return;
        ev.preventDefault();
        const startX = ev.clientX;
        const startY = ev.clientY;
        const startRect = getCurrentComposerRect(composer);
        let latest = startRect;
        startPointerTracking(
          function (moveEv) {
            latest = computeDraggedRect(startRect, moveEv.clientX - startX, moveEv.clientY - startY, window.innerWidth, window.innerHeight);
            applyModalRect(composer, latest);
          },
          function () {
            const cur = readPrefs();
            cur.customRect = latest;
            writePrefs(cur);
          }
        );
      };

      headerEl.ondblclick = function (ev) {
        if (ev.target && ev.target.closest('button')) return;
        const curRect = getCurrentComposerRect(composer);
        const defRect = computeDefaultRect(window.innerWidth, window.innerHeight);
        const isNearlyMax = curRect.width >= window.innerWidth * 0.85 && curRect.height >= window.innerHeight * 0.8;
        const next = isNearlyMax
          ? defRect
          : {
              width: Math.round(window.innerWidth * 0.9),
              height: Math.round(window.innerHeight * 0.86),
              left: Math.round(window.innerWidth * 0.05),
              top: Math.round(window.innerHeight * 0.07),
            };
        applyModalRect(composer, next);
        const p = readPrefs();
        p.customRect = isNearlyMax ? null : next;
        writePrefs(p);
      };

      card.insertBefore(headerEl, card.firstChild);

      resizeHandles = [];
      for (let i = 0; i < RESIZE_DIRS.length; i++) {
        const dir = RESIZE_DIRS[i];
        const handle = document.createElement('div');
        handle.setAttribute('data-agy-ce-resize', dir);
        handle.setAttribute('data-agy-zh-skip', '1');
        handle.onpointerdown = function (ev) {
          if (ev.button !== 0) return;
          ev.preventDefault();
          ev.stopPropagation();
          const startX = ev.clientX;
          const startY = ev.clientY;
          const startRect = getCurrentComposerRect(composer);
          let latest = startRect;
          startPointerTracking(
            function (moveEv) {
              latest = computeResizedRect(startRect, dir, moveEv.clientX - startX, moveEv.clientY - startY, window.innerWidth, window.innerHeight);
              applyModalRect(composer, latest);
            },
            function () {
              const cur = readPrefs();
              cur.customRect = latest;
              writePrefs(cur);
            }
          );
        };
        composer.appendChild(handle);
        resizeHandles.push(handle);
      }

      const ed = composer.querySelector('[data-lexical-editor="true"]');
      if (ed && ed.__lexicalEditor && typeof ed.__lexicalEditor.registerUpdateListener === 'function') {
        editorUpdateUnsub = ed.__lexicalEditor.registerUpdateListener(refreshEditorStats);
      }
      refreshEditorStats();
    }

    function unmountModalChrome() {
      if (dragCleanup) {
        dragCleanup();
        dragCleanup = null;
      }
      if (typeof editorUpdateUnsub === 'function') {
        try { editorUpdateUnsub(); } catch {}
        editorUpdateUnsub = null;
      }
      if (headerEl && headerEl.parentNode) headerEl.parentNode.removeChild(headerEl);
      for (let i = 0; i < resizeHandles.length; i++) {
        const h = resizeHandles[i];
        if (h && h.parentNode) h.parentNode.removeChild(h);
      }
      resizeHandles = [];
      headerEl = null;
      statsEl = null;
      enterBtnEl = null;
    }

    function applyGlassVars(level) {
      const rootEl = document.documentElement;
      if (!rootEl || !rootEl.style) return;
      const g = computeGlassVars(level);
      rootEl.style.setProperty('--agy-ce-modal-blur', g.modalBlur);
      rootEl.style.setProperty('--agy-ce-bd-blur', g.backdropBlur);
      rootEl.style.setProperty('--agy-ce-modal-sat', g.saturate);
      rootEl.style.setProperty('--agy-ce-bd-sat', g.bdSaturate);
      rootEl.style.setProperty('--agy-ce-dark-alpha', String(g.darkAlpha));
      rootEl.style.setProperty('--agy-ce-light-alpha', String(g.lightAlpha));
      rootEl.style.setProperty('--agy-ce-bd-dark-alpha', String(g.bdDarkAlpha));
      rootEl.style.setProperty('--agy-ce-bd-light-alpha', String(g.bdLightAlpha));
    }

    function expandComposer(composer) {
      if (!composer || !composer.isConnected) return false;
      if (expandedComposer && expandedComposer !== composer) {
        collapseComposer();
      }
      if (expandedComposer === composer) return true;

      injectStyles();
      const prefs = readPrefs();
      applyGlassVars(prefs.glassLevel);
      const box = composer.closest('[data-testid="agent-input-box"]') || composer.parentElement;
      if (box) {
        const bh = Math.max(80, Math.round(box.getBoundingClientRect().height || 108));
        box.style.setProperty('--agy-ce-placeholder-h', bh + 'px');
        box.setAttribute('data-agy-composer-placeholder', '1');
        activeBoxEl = box;
      }

      const bd = ensureBackdrop();
      bd.style.display = 'block';

      expandedComposer = composer;
      composer.setAttribute('data-agy-composer-expanded', '1');

      const targetRect = prefs.customRect
        ? clampRect(prefs.customRect, window.innerWidth, window.innerHeight)
        : computeDefaultRect(window.innerWidth, window.innerHeight);
      applyModalRect(composer, targetRect);
      mountModalChrome(composer);
      syncToggleButtons();

      const ed = composer.querySelector('[data-lexical-editor="true"]');
      if (ed && typeof ed.focus === 'function') {
        setTimeout(function () {
          if (expandedComposer === composer && ed.isConnected) ed.focus();
        }, 20);
      }
      return true;
    }

    function collapseComposer() {
      const prev = expandedComposer;
      if (!prev) {
        const bd = document.getElementById(BACKDROP_ID);
        if (bd) bd.style.display = 'none';
        return false;
      }
      unmountModalChrome();
      expandedComposer = null;
      prev.removeAttribute('data-agy-composer-expanded');
      prev.style.left = '';
      prev.style.top = '';
      prev.style.width = '';
      prev.style.height = '';

      if (activeBoxEl) {
        activeBoxEl.removeAttribute('data-agy-composer-placeholder');
        activeBoxEl.style.removeProperty('--agy-ce-placeholder-h');
        activeBoxEl = null;
      }
      const bd = document.getElementById(BACKDROP_ID);
      if (bd) bd.style.display = 'none';

      syncToggleButtons();
      const ed = prev.querySelector('[data-lexical-editor="true"]');
      if (ed && ed.isConnected && typeof ed.focus === 'function') {
        try { ed.focus(); } catch {}
      }
      return true;
    }

    function isMentionMenuOpen(editorEl) {
      if (editorEl && editorEl.getAttribute && editorEl.getAttribute('aria-expanded') === 'true') return true;
      const mentionSels = ['[data-mention-menu]', '[data-chat-mention-menu]', '[data-testid="chat-mention-menu"]'];
      for (let i = 0; i < mentionSels.length; i++) {
        const list = document.querySelectorAll(mentionSels[i]);
        for (let j = 0; j < list.length; j++) {
          if (isVisiblePopupElement(list[j])) return true;
        }
      }
      const listboxes = document.querySelectorAll('[role="listbox"]');
      for (let i = 0; i < listboxes.length; i++) {
        const lb = listboxes[i];
        if (isVisiblePopupElement(lb) && (lb.textContent || '').trim().length > 0) return true;
      }
      return false;
    }

    function isEscapePopupOpen(editorEl) {
      if (isMentionMenuOpen(editorEl)) return true;
      const escSels = [
        '[data-radix-popper-content-wrapper]',
        '[data-base-ui-portal] [role="menu"]',
        '[data-base-ui-portal] [role="dialog"]',
        '[data-base-ui-portal] [role="listbox"]',
        '[data-base-ui-portal] [data-side]',
        '[data-floating-ui-portal] [role]',
        '#__agy_file_ctx_menu__',
      ];
      for (let i = 0; i < escSels.length; i++) {
        const list = document.querySelectorAll(escSels[i]);
        for (let j = 0; j < list.length; j++) {
          if (isVisiblePopupElement(list[j])) return true;
        }
      }
      return false;
    }

    function insertLineBreakIntoLexical(ed) {
      if (!ed) return false;
      try {
        if (typeof ed.focus === 'function') ed.focus();
      } catch {}
      return dispatchLexicalLineBreak(ed, function (targetEd) {
        isSynthesizingEnter = true;
        try {
          const syn = new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            shiftKey: true,
            bubbles: true,
            cancelable: true,
          });
          targetEd.dispatchEvent(syn);
          return true;
        } catch {
          return false;
        } finally {
          isSynthesizingEnter = false;
        }
      });
    }

    function triggerSendFromExpanded(composer, ed) {
      if (!composer) return;
      const submitBtn = composer.querySelector(
        'button[type="submit"]:not([disabled]), button[aria-label*="发送"]:not([disabled]), button[aria-label*="Send"]:not([disabled])'
      );
      if (submitBtn && submitBtn.offsetParent !== null) {
        submitBtn.click();
        setTimeout(function () {
          if (expandedComposer === composer) collapseComposer();
        }, 60);
        return;
      }
      if (!ed) return;
      isSynthesizingEnter = true;
      try {
        const syn = new KeyboardEvent('keydown', {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        });
        ed.dispatchEvent(syn);
      } finally {
        isSynthesizingEnter = false;
      }
      const hasContent = Boolean((ed.innerText || ed.textContent || '').trim());
      if (hasContent) {
        setTimeout(function () {
          if (expandedComposer === composer) collapseComposer();
        }, 80);
      }
    }

    function findTargetComposer() {
      if (expandedComposer && expandedComposer.isConnected) return expandedComposer;
      const active = document.activeElement;
      if (active && active.closest) {
        const comp = active.closest('.surface-composer') || active.closest('[data-testid="agent-input-box"]');
        if (comp) return comp;
      }
      const list = document.querySelectorAll('.surface-composer, [data-testid="agent-input-box"]');
      for (let i = 0; i < list.length; i++) {
        if (!list[i].closest('[data-testid="subagent-tab-composer"]')) return list[i];
      }
      if (list[0]) return list[0];
      const cards = findComposerCards();
      return cards.length ? findComposerRoot(cards[0]) : null;
    }

    function handleKeyDown(e) {
      if (!e || isSynthesizingEnter) return;

      const isModShiftE = (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'E' || e.key === 'e');
      if (isModShiftE) {
        if (!isComposerExpandEnabled()) return;
        e.preventDefault();
        e.stopPropagation();
        if (expandedComposer) {
          collapseComposer();
        } else {
          const target = findTargetComposer();
          if (target) expandComposer(target);
        }
        return;
      }

      if (!expandedComposer || !expandedComposer.isConnected) return;

      const ed = expandedComposer.querySelector('[data-lexical-editor="true"]');
      if (e.key === 'Escape' && !e.isComposing) {
        if (!isEscapePopupOpen(ed)) {
          e.preventDefault();
          e.stopPropagation();
          collapseComposer();
        }
        return;
      }

      if (e.key === 'Enter' && ed && (e.target === ed || ed.contains(e.target))) {
        const prefs = readPrefs();
        const action = decideEnterKeyAction({
          expanded: true,
          enterMode: prefs.enterMode,
          key: e.key,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          isComposing: e.isComposing,
          menuOpen: isMentionMenuOpen(ed),
        });
        if (action === 'insert_newline') {
          e.preventDefault();
          e.stopImmediatePropagation();
          insertLineBreakIntoLexical(ed);
          setTimeout(refreshEditorStats, 0);
        } else if (action === 'send') {
          e.preventDefault();
          e.stopImmediatePropagation();
          triggerSendFromExpanded(expandedComposer, ed);
        } else if (action === 'send_native') {
          const hasContent = Boolean((ed.innerText || ed.textContent || '').trim());
          if (hasContent && !e.defaultPrevented) {
            setTimeout(function () {
              if (expandedComposer) collapseComposer();
            }, 80);
          }
        }
      }
    }

    function handleDocumentClick(e) {
      if (!expandedComposer || !e || !e.target || !e.target.closest) return;
      const sendBtn = e.target.closest('button[type="submit"], button[aria-label*="发送"], button[aria-label*="Send"]');
      if (sendBtn && expandedComposer.contains(sendBtn) && !sendBtn.disabled) {
        setTimeout(function () {
          if (expandedComposer) collapseComposer();
        }, 80);
      }
    }

    function handleWindowResize() {
      if (!expandedComposer || !expandedComposer.isConnected) return;
      const prefs = readPrefs();
      const targetRect = prefs.customRect
        ? clampRect(prefs.customRect, window.innerWidth, window.innerHeight)
        : computeDefaultRect(window.innerWidth, window.innerHeight);
      applyModalRect(expandedComposer, targetRect);
    }

    function scheduleSync() {
      if (rafTimer) return;
      const sched = typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame
        : function (fn) { return setTimeout(fn, 16); };
      rafTimer = sched(function () {
        rafTimer = null;
        syncToggleButtons();
        if (expandedComposer && !expandedComposer.isConnected) {
          collapseComposer();
        }
      });
    }

    function startObserver() {
      if (observer || typeof MutationObserver !== 'function') return;
      const root = document.body || document.documentElement;
      if (!root) return;
      observer = new MutationObserver(function (mutations) {
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type !== 'childList' || !m.addedNodes || m.addedNodes.length === 0) continue;
          if (isIgnoredMutationTarget(m.target)) continue;
          let hasExternalNode = false;
          for (let j = 0; j < m.addedNodes.length; j++) {
            if (!isIgnoredMutationTarget(m.addedNodes[j])) {
              hasExternalNode = true;
              break;
            }
          }
          if (hasExternalNode) {
            scheduleSync();
            return;
          }
        }
      });
      observer.observe(root, { childList: true, subtree: true });
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          const curPrefs = readPrefs();
          applyGlassVars(curPrefs.glassLevel);
          if (!isComposerExpandEnabled()) {
            collapseComposer();
          } else if (enterBtnEl) {
            updateEnterPill(curPrefs);
          }
          syncToggleButtons();
        })
      : null;

    function destroy() {
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      collapseComposer();
      try {
        if (observer) { observer.disconnect(); observer = null; }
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
      try { window.removeEventListener('keydown', handleKeyDown, true); } catch {}
      try { document.removeEventListener('click', handleDocumentClick, true); } catch {}
      try { window.removeEventListener('resize', handleWindowResize); } catch {}
      try {
        const btns = document.querySelectorAll('[data-agy-ce-toggle="1"]');
        for (let i = 0; i < btns.length; i++) {
          if (btns[i].parentNode) btns[i].parentNode.removeChild(btns[i]);
        }
        const hosts = document.querySelectorAll('[data-agy-ce-card-host="1"]');
        for (let i = 0; i < hosts.length; i++) {
          hosts[i].removeAttribute('data-agy-ce-card-host');
        }
      } catch {}
      try {
        const bd = document.getElementById(BACKDROP_ID);
        if (bd && bd.parentNode) bd.parentNode.removeChild(bd);
      } catch {}
      try {
        const st = document.getElementById(STYLE_ID);
        if (st && st.parentNode) st.parentNode.removeChild(st);
      } catch {}
      try {
        const rootEl = document.documentElement;
        if (rootEl && rootEl.style) {
          for (const prop of [
            '--agy-ce-modal-blur', '--agy-ce-bd-blur', '--agy-ce-modal-sat', '--agy-ce-bd-sat',
            '--agy-ce-dark-alpha', '--agy-ce-light-alpha', '--agy-ce-bd-dark-alpha', '--agy-ce-bd-light-alpha'
          ]) {
            rootEl.style.removeProperty(prop);
          }
        }
      } catch {}
      if (window[GLOBAL_KEY]) delete window[GLOBAL_KEY];
      return true;
    }

    injectStyles();
    applyGlassVars(readPrefs().glassLevel);
    syncToggleButtons();
    bootTimers.push(setTimeout(syncToggleButtons, 300), setTimeout(syncToggleButtons, 1200));
    startObserver();
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('click', handleDocumentClick, true);
    window.addEventListener('resize', handleWindowResize);

    window[GLOBAL_KEY] = {
      computeDefaultRect,
      clampRect,
      computeResizedRect,
      computeDraggedRect,
      normalizePrefs,
      countTextStats,
      decideEnterKeyAction,
      findLexicalCommand,
      dispatchLexicalLineBreak,
      isVisiblePopupElement,
      expandComposer,
      collapseComposer,
      syncToggleButtons,
      isExpanded: function () { return Boolean(expandedComposer); },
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
      BACKDROP_ID,
      STORAGE_KEY,
      DEFAULT_WIDTH_RATIO,
      DEFAULT_HEIGHT_RATIO,
      DEFAULT_GLASS_LEVEL,
      MIN_WIDTH,
      MIN_HEIGHT,
      computeDefaultRect,
      clampRect,
      computeResizedRect,
      computeDraggedRect,
      normalizeGlassLevel,
      computeGlassVars,
      normalizePrefs,
      countTextStats,
      decideEnterKeyAction,
      findLexicalCommand,
      dispatchLexicalLineBreak,
      isVisiblePopupElement,
      isIgnoredMutationTarget,
      resolveToggleMountAnchor,
      findComposerRoot,
      buildComposerExpandCss,
    };
  }
})();
