// Google Antigravity 2.x 聊天/界面本地文件链接与外部网页链接统一右键菜单增强器
// 职责：
// 1. 识别聊天区/界面中的 file:// 链接、本地盘符路径、data-path / React Props，以及 http(s):// 外部网页链接（含纯文本与带标题超链接）
// 2. 右键弹出深/浅自适应统一上下文菜单：本地文件支持资源管理器定位与路径复制；网页链接支持外部浏览器打开、复制链接与复制链接文字
// 3. 严格边界隔离：不把 https:// 误判为盘符路径，不劫持站内链接/正文段落/编辑器；Shift+右键保留原生菜单；支持热重载 destroy()

(function __antigravityFileLinkContextMenu() {
  'use strict';

  const MENU_ID = '__agy_file_ctx_menu__';
  const TOAST_ID = '__agy_file_ctx_toast__';
  const STYLE_ID = '__agy_file_ctx_style__';
  const INSTALLED_FLAG = '__AGY_FILE_CTX_INSTALLED__';
  const GLOBAL_KEY = '__AGY_FILE_CTX_ENHANCER__';

  const ATTR_CANDIDATES = ['href', 'data-path', 'data-file-path', 'data-uri', 'title', 'aria-label'];
  const REACT_PROP_KEY_RE = /^(href|uri|url|path|filePath|fullPath|localPath|targetPath)$/i;
  const FILE_URL_TEXT_RE = /(file:\/\/\/[^\s"'<>|*?`]+)/i;
  const WIN_PATH_TEXT_RE = /(?:^|[^\w:/\\])([a-zA-Z]:(?:\\|\/(?!\/))[^\r\n"'<>|*?`]+)/;
  const POSIX_ABS_ROOT_RE = /^\/(?:Users|home|Volumes|Applications|Library|System|private|var|tmp|opt|etc|usr|srv|mnt|media|root|workspace|workspaces)(?:\/|$)/;
  const POSIX_PATH_TEXT_RE = /(?:^|[^\w:/\\])(\/(?:Users|home|Volumes|Applications|Library|System|private|var|tmp|opt|etc|usr|srv|mnt|media|root|workspace|workspaces)\/[^\r\n"'<>|*?`]+)/;
  const IS_MAC_CLIENT = typeof navigator !== 'undefined' && /Mac|Darwin/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
  const IS_WIN_CLIENT = typeof navigator !== 'undefined' && /Win/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
  const SIMPLE_TRAILING_PUNCT_RE = /[。，；：）】》」、,;\s]+$/;
  const A11Y_EXTERNAL_SUFFIX_RE = /\s*(?:\(opens in external browser\)|[（(]在新窗口中打开[）)])\s*$/i;
  const BLOCK_CONTAINER_TAGS = {
    P: 1, LI: 1, TD: 1, TH: 1, TR: 1, TABLE: 1, TBODY: 1, THEAD: 1,
    DIV: 1, SECTION: 1, ARTICLE: 1, UL: 1, OL: 1, PRE: 1, BLOCKQUOTE: 1,
    NAV: 1, ASIDE: 1, MAIN: 1, HEADER: 1, FOOTER: 1,
  };
  const INLINE_TEXT_TAGS = {
    CODE: 1, SPAN: 1, KBD: 1, SAMP: 1, A: 1, STRONG: 1, EM: 1,
    B: 1, I: 1, SMALL: 1, MARK: 1, BUTTON: 1,
  };

  function stripTrailingAdjacentPunct(text) {
    let s = String(text || '');
    let changed = true;
    while (changed) {
      changed = false;
      const next = s.replace(SIMPLE_TRAILING_PUNCT_RE, '');
      if (next !== s) {
        s = next;
        changed = true;
      }
      const last = s.charAt(s.length - 1);
      if (last === ')' || last === ']' || last === '}') {
        const open = last === ')' ? '(' : (last === ']' ? '[' : '{');
        let openCount = 0;
        let closeCount = 0;
        for (let i = 0; i < s.length; i++) {
          if (s.charAt(i) === open) openCount++;
          else if (s.charAt(i) === last) closeCount++;
        }
        if (closeCount > openCount) {
          s = s.slice(0, -1);
          changed = true;
        }
      }
    }
    return s;
  }

  function finalizeWinPath(rawWin) {
    let s = stripTrailingAdjacentPunct(rawWin);
    s = s.replace(/^([a-zA-Z]:[\\/].*?):\d+(?::\d+)?$/, '$1');
    s = stripTrailingAdjacentPunct(s);
    s = s.replace(/\//g, '\\').replace(/\\\\+/g, '\\');

    if (!/^[a-zA-Z]:\\/.test(s)) return null;
    if (s.length > 3 && s.endsWith('\\')) {
      s = s.replace(/\\+$/, '');
    }
    if (!/^[a-zA-Z]:\\/.test(s)) return null;
    return s;
  }

  function finalizePosixPath(rawPosix) {
    let s = stripTrailingAdjacentPunct(rawPosix);
    s = s.replace(/^(\/.*?):\d+(?::\d+)?$/, '$1');
    s = stripTrailingAdjacentPunct(s);
    if (!s || s.indexOf('\\') >= 0) return null;
    s = s.replace(/\/+/g, '/');
    if (s.length > 1 && s.endsWith('/')) {
      s = s.replace(/\/+$/, '');
    }
    if (s.length <= 1 || !s.startsWith('/')) return null;
    return s;
  }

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

  function normalizeClientWinPath(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    if (!s || s.length > 500) return null;

    s = s.replace(/^["'`]+|["'`]+$/g, '').trim();
    if (!s || s.length > 500) return null;

    if (/^file:\/\//i.test(s)) {
      s = s.replace(/^file:\/\/(?:localhost)?/i, '');
      // Strip #L123 or #L123-L145 before decoding so literal %23 in filenames survives.
      s = s.replace(/#L?\d+(?:-L?\d+)?$/i, '');
      // Decode percent-encoding (including %3A in file:///c%3A/...) before OS branch detection.
      s = safeDecodeUriComponent(s);
      if (/^\/[a-zA-Z]:(?:[\\/]|$)/.test(s)) {
        s = s.slice(1);
        if (s.length === 2) s += '\\';
        return finalizeWinPath(s);
      }
      if (/^[a-zA-Z]:[\\/]/.test(s)) {
        return finalizeWinPath(s);
      }
      if (/^\/[^/]/.test(s) || s === '/') {
        return finalizePosixPath(s);
      }
      return null;
    }

    s = s.replace(/#L?\d+(?:-L?\d+)?$/i, '');
    if (/^[a-zA-Z]:[\\/]/.test(s)) {
      return finalizeWinPath(s);
    }
    if (/^\/[a-zA-Z]:[\\/]/.test(s)) {
      return finalizeWinPath(s.slice(1));
    }
    if (POSIX_ABS_ROOT_RE.test(s)) {
      return finalizePosixPath(s);
    }
    return null;
  }

  function winPathToFileUrl(winPath) {
    const normalized = normalizeClientWinPath(winPath);
    if (!normalized) return null;
    if (normalized.startsWith('/')) {
      const segments = normalized.split('/').filter(Boolean);
      if (segments.length === 0) return 'file:///';
      return 'file:///' + segments.map(encodeURIComponent).join('/');
    }
    const drive = normalized.slice(0, 2);
    const rest = normalized.slice(3);
    const segments = rest ? rest.split('\\').filter(Boolean) : [];
    if (segments.length === 0) {
      return 'file:///' + drive + '/';
    }
    return 'file:///' + drive + '/' + segments.map(encodeURIComponent).join('/');
  }

  function getParentDirPath(winPath) {
    const normalized = normalizeClientWinPath(winPath);
    if (!normalized) return null;
    if (normalized.startsWith('/')) {
      if (normalized === '/') return '/';
      const trimmed = normalized.replace(/\/+$/, '');
      const lastSep = trimmed.lastIndexOf('/');
      if (lastSep <= 0) return '/';
      return trimmed.slice(0, lastSep);
    }
    const driveRoot = normalized.slice(0, 2) + '\\';
    if (normalized.length <= 3) return driveRoot;
    const trimmed = normalized.replace(/\\+$/, '');
    const lastSep = trimmed.lastIndexOf('\\');
    if (lastSep <= 2) return driveRoot;
    return trimmed.slice(0, lastSep);
  }

  function isEditorElement(el) {
    if (!el) return false;
    if (el.getAttribute && el.getAttribute('data-lexical-editor') === 'true') return true;
    if (el.isContentEditable) return true;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    if (/\b(monaco-editor|xterm|cm-editor)\b/i.test(cls)) return true;
    return false;
  }

  function isInsideEditor(startNode) {
    let cur = startNode && startNode.nodeType === 1 ? startNode : (startNode && startNode.parentElement);
    for (let depth = 0; cur && depth < 8; depth++, cur = cur.parentElement) {
      if (isEditorElement(cur)) return true;
    }
    return false;
  }

  function stripA11yExternalSuffix(text) {
    return String(text || '').replace(A11Y_EXTERNAL_SUFFIX_RE, '').trim();
  }

  function normalizeExternalUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = stripA11yExternalSuffix(raw);
    if (!s || s.length > 2048) return null;
    s = s.replace(/^["'`]+|["'`]+$/g, '').trim();
    s = stripA11yExternalSuffix(s);
    s = stripTrailingAdjacentPunct(s);
    if (!s || s.length > 2048 || /[\s\r\n]/.test(s)) return null;
    if (!/^https?:\/\//i.test(s)) return null;
    try {
      const parsed = new URL(s);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const host = parsed.hostname || '';
      if (!(host === 'localhost' || host.indexOf('.') > 0 || host.indexOf(':') >= 0)) return null;
      return s;
    } catch {
      return null;
    }
  }

  function formatUrlHeader(url) {
    const normalized = normalizeExternalUrl(url);
    if (!normalized) return String(url || '');
    try {
      const parsed = new URL(normalized);
      const pathname = parsed.pathname || '/';
      if (pathname === '/' && !parsed.search && !parsed.hash) {
        return parsed.host;
      }
      const cleanPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '';
      return parsed.host + cleanPath;
    } catch {
      return normalized;
    }
  }

  function cleanLinkLabel(rawText, url) {
    const label = stripA11yExternalSuffix(String(rawText || '').replace(/\s+/g, ' '));
    if (!label) return '';
    const normUrl = normalizeExternalUrl(url) || String(url || '').trim();
    if (label === normUrl) return '';
    if (label.replace(/\/+$/, '') === normUrl.replace(/\/+$/, '')) return '';
    return label;
  }

  function extractTargetFromStandaloneText(txt) {
    if (!txt || typeof txt !== 'string') return null;
    let cleaned = stripA11yExternalSuffix(txt);
    cleaned = cleaned.replace(/^["'`]+|["'`]+$/g, '').trim();
    cleaned = stripA11yExternalSuffix(cleaned);
    if (!cleaned || cleaned.length >= 500 || /[\r\n]/.test(cleaned)) return null;

    if (/^file:\/\//i.test(cleaned)) {
      const p = normalizeClientWinPath(cleaned);
      return p ? { kind: 'file', path: p } : null;
    }
    if (/^https?:\/\//i.test(cleaned)) {
      const u = normalizeExternalUrl(cleaned);
      return u ? { kind: 'url', url: u, label: '' } : null;
    }
    if (/^[a-zA-Z]:(?:\\|\/(?!\/))/.test(cleaned) || POSIX_ABS_ROOT_RE.test(cleaned)) {
      const p = normalizeClientWinPath(cleaned);
      return p ? { kind: 'file', path: p } : null;
    }
    return null;
  }

  function extractFromTextSnippet(txt) {
    if (!txt || typeof txt !== 'string') return null;
    const trimmed = txt.trim();
    if (!trimmed || trimmed.length >= 360 || /[\r\n]/.test(trimmed)) return null;

    const urlMatch = trimmed.match(FILE_URL_TEXT_RE);
    if (urlMatch) {
      const p = normalizeClientWinPath(urlMatch[1]);
      if (p) return p;
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) return null;
    const winMatch = trimmed.match(WIN_PATH_TEXT_RE);
    if (winMatch && winMatch[1]) {
      const p = normalizeClientWinPath(winMatch[1]);
      if (p) return p;
    }
    const posixMatch = trimmed.match(POSIX_PATH_TEXT_RE);
    if (posixMatch && posixMatch[1]) {
      const p = normalizeClientWinPath(posixMatch[1]);
      if (p) return p;
    }
    return null;
  }

  function extractFromReactProps(el) {
    if (!el || typeof el !== 'object') return null;
    let keys;
    try {
      keys = Object.keys(el);
    } catch {
      return null;
    }
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!k || k.indexOf('__reactProps$') !== 0) continue;
      let props;
      try {
        props = el[k];
      } catch {
        props = null;
      }
      if (!props || typeof props !== 'object') continue;
      let propKeys;
      try {
        propKeys = Object.keys(props);
      } catch {
        continue;
      }
      for (let j = 0; j < propKeys.length; j++) {
        const pk = propKeys[j];
        if (!REACT_PROP_KEY_RE.test(pk)) continue;
        const val = props[pk];
        if (typeof val === 'string') {
          const p = normalizeClientWinPath(val);
          if (p) return p;
        }
      }
    }
    return null;
  }

  function extractFromReactFiberKey(el) {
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
    for (let hop = 0; f && hop < 7; hop++, f = f.return) {
      if (typeof f.key === 'string') {
        const p = normalizeClientWinPath(f.key);
        if (p) return p;
      }
    }
    return null;
  }

  function extractContextTarget(startNode, selectionTextOverride) {
    if (!startNode) return null;
    if (isInsideEditor(startNode)) return null;
    let cur = startNode.nodeType === 1 ? startNode : startNode.parentElement;
    for (let depth = 0; cur && depth < 6; depth++, cur = cur.parentElement) {
      if (cur.id === MENU_ID) return null;
      if (isEditorElement(cur)) return null;

      const tag = cur.tagName ? String(cur.tagName).toUpperCase() : '';
      if (tag === 'A') {
        const href = cur.getAttribute ? cur.getAttribute('href') : null;
        if (href) {
          const fileP = normalizeClientWinPath(href);
          if (fileP) return { kind: 'file', path: fileP };
          const extUrl = normalizeExternalUrl(href);
          if (extUrl) {
            return { kind: 'url', url: extUrl, label: cleanLinkLabel(cur.textContent, extUrl) };
          }
          return null;
        }
      }

      if (cur.getAttribute) {
        for (let i = 0; i < ATTR_CANDIDATES.length; i++) {
          const val = cur.getAttribute(ATTR_CANDIDATES[i]);
          if (val) {
            const p = normalizeClientWinPath(val);
            if (p) return { kind: 'file', path: p };
          }
        }
      }

      if (depth < 4) {
        const fromProps = extractFromReactProps(cur);
        if (fromProps) return { kind: 'file', path: fromProps };
        if ((cur.getAttribute && cur.getAttribute('data-testid') === 'artifact-row') || depth <= 2) {
          const fromFiberKey = extractFromReactFiberKey(cur);
          if (fromFiberKey) return { kind: 'file', path: fromFiberKey };
        }
      }

      const allowTextCheck = (depth === 0 || (depth <= 1 && INLINE_TEXT_TAGS[tag])) && !(depth > 0 && BLOCK_CONTAINER_TAGS[tag]);
      if (allowTextCheck && typeof cur.textContent === 'string') {
        const target = extractTargetFromStandaloneText(cur.textContent);
        if (target) return target;
      }
    }

    let selText = typeof selectionTextOverride === 'string' ? selectionTextOverride : '';
    if (!selText && typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      try {
        const sel = window.getSelection();
        if (sel) {
          if (sel.anchorNode && isInsideEditor(sel.anchorNode)) return null;
          selText = sel.toString();
        }
      } catch {}
    }
    if (selText) {
      const target = extractTargetFromStandaloneText(selText);
      if (target) return target;
    }
    return null;
  }

  function extractLocalPathFromNode(startNode, selectionTextOverride) {
    const target = extractContextTarget(startNode, selectionTextOverride);
    return target && target.kind === 'file' ? target.path : null;
  }

  function openExternalUrl(url) {
    const normalized = normalizeExternalUrl(url);
    if (!normalized) {
      return Promise.resolve({ ok: false, error: '无效的网页链接', url });
    }
    try {
      const nativeApi = typeof window !== 'undefined' ? window.electronNative : null;
      if (nativeApi && typeof nativeApi.openExternal === 'function') {
        return Promise.resolve(nativeApi.openExternal(normalized))
          .then(function () {
            return { ok: true, url: normalized };
          })
          .catch(function (err) {
            return {
              ok: false,
              error: err && err.message ? err.message : String(err || '未知错误'),
              url: normalized,
            };
          });
      }
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(normalized, '_blank', 'noopener,noreferrer');
        return Promise.resolve({ ok: true, url: normalized });
      }
      return Promise.resolve({ ok: false, error: '外部浏览器打开能力不可用', url: normalized });
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: err && err.message ? err.message : String(err || '未知错误'),
        url: normalized,
      });
    }
  }

  function revealPath(winPath) {
    const fileUrl = winPathToFileUrl(winPath);
    if (!fileUrl) {
      return Promise.resolve({ ok: false, error: '无效的本地文件路径' });
    }
    try {
      const nativeApi = typeof window !== 'undefined' ? window.electronNative : null;
      if (!nativeApi || typeof nativeApi.revealInFilePicker !== 'function') {
        return Promise.resolve({ ok: false, error: 'window.electronNative.revealInFilePicker 不可用', fileUrl, winPath });
      }
      return Promise.resolve(nativeApi.revealInFilePicker(fileUrl))
        .then(function () {
          return { ok: true, fileUrl, winPath: normalizeClientWinPath(winPath) };
        })
        .catch(function (err) {
          return {
            ok: false,
            error: err && err.message ? err.message : String(err || '未知错误'),
            fileUrl,
            winPath,
          };
        });
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: err && err.message ? err.message : String(err || '未知错误'),
        fileUrl,
        winPath,
      });
    }
  }

  // ==================== Browser UI & Lifecycle ====================
  let mountedApi = null;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
        window[GLOBAL_KEY].destroy();
      }
    } catch {}

    window[INSTALLED_FLAG] = true;

    let menuEl = null;
    let toastEl = null;
    let toastTimer = null;

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;
      const host = document.head || document.documentElement;
      if (!host) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.setAttribute('data-agy-zh-skip', '1');
      style.textContent = [
        '@keyframes agyFctxIn {',
        '  from { opacity: 0; transform: scale(0.98); }',
        '  to { opacity: 1; transform: scale(1); }',
        '}',
        '#' + MENU_ID + ' {',
        '  position: fixed;',
        '  z-index: 2147483647;',
        '  min-width: 172px;',
        '  max-width: 248px;',
        '  padding: 4px;',
        '  border-radius: 9px;',
        '  background: #262626;',
        '  color: #E8E8E8;',
        '  border: 1px solid rgba(255, 255, 255, 0.09);',
        '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.24);',
        '  font: 12px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
        '  display: none;',
        '  user-select: none;',
        '  transform-origin: top left;',
        '  animation: agyFctxIn 90ms cubic-bezier(0.16, 1, 0.3, 1);',
        '}',
        '#' + MENU_ID + ' .agy-fctx-head {',
        '  padding: 3px 8px 4px;',
        '  margin-bottom: 3px;',
        '  border-bottom: 1px solid rgba(255, 255, 255, 0.07);',
        '  font-size: 11px;',
        '  font-weight: 400;',
        '  color: #8E8E8E;',
        '  white-space: nowrap;',
        '  overflow: hidden;',
        '  text-overflow: ellipsis;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-item {',
        '  display: flex;',
        '  align-items: center;',
        '  gap: 7px;',
        '  width: 100%;',
        '  height: 27px;',
        '  padding: 0 8px;',
        '  border: none;',
        '  border-radius: 6px;',
        '  background: transparent;',
        '  color: inherit;',
        '  font-family: inherit;',
        '  font-size: 12px;',
        '  font-weight: 400;',
        '  line-height: 1;',
        '  text-align: left;',
        '  cursor: pointer;',
        '  transition: background-color 80ms ease, color 80ms ease;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-item:hover {',
        '  background: rgba(255, 255, 255, 0.08);',
        '  color: #FFFFFF;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-ico {',
        '  width: 13px;',
        '  height: 13px;',
        '  flex-shrink: 0;',
        '  opacity: 0.72;',
        '  transition: opacity 80ms ease;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-item:hover .agy-fctx-ico {',
        '  opacity: 0.96;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-label {',
        '  white-space: nowrap;',
        '  overflow: hidden;',
        '  text-overflow: ellipsis;',
        '}',
        '#' + MENU_ID + ' .agy-fctx-sep {',
        '  height: 1px;',
        '  margin: 3px 6px;',
        '  background: rgba(255, 255, 255, 0.07);',
        '}',
        '#' + TOAST_ID + ' {',
        '  position: fixed;',
        '  right: 18px;',
        '  bottom: 18px;',
        '  z-index: 2147483647;',
        '  max-width: min(460px, 86vw);',
        '  padding: 6px 10px;',
        '  border-radius: 7px;',
        '  background: #262626;',
        '  color: #E8E8E8;',
        '  border: 1px solid rgba(255, 255, 255, 0.1);',
        '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);',
        '  font: 11.5px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
        '  display: none;',
        '  white-space: nowrap;',
        '  overflow: hidden;',
        '  text-overflow: ellipsis;',
        '  pointer-events: none;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + MENU_ID + ',',
        'html[data-ag-theme-mode="light"] #' + MENU_ID + ',',
        'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + MENU_ID + ' {',
        '  background: #FFFFFF;',
        '  color: #171717;',
        '  border-color: rgba(0, 0, 0, 0.08);',
        '  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.04);',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + MENU_ID + ' .agy-fctx-head,',
        'html[data-ag-theme-mode="light"] #' + MENU_ID + ' .agy-fctx-head,',
        'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + MENU_ID + ' .agy-fctx-head {',
        '  border-bottom-color: rgba(0, 0, 0, 0.06);',
        '  color: #676767;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + MENU_ID + ' .agy-fctx-item:hover,',
        'html[data-ag-theme-mode="light"] #' + MENU_ID + ' .agy-fctx-item:hover,',
        'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + MENU_ID + ' .agy-fctx-item:hover {',
        '  background: rgba(0, 0, 0, 0.05);',
        '  color: #0D0D0D;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + MENU_ID + ' .agy-fctx-sep,',
        'html[data-ag-theme-mode="light"] #' + MENU_ID + ' .agy-fctx-sep,',
        'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + MENU_ID + ' .agy-fctx-sep {',
        '  background: rgba(0, 0, 0, 0.06);',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + TOAST_ID + ',',
        'html[data-ag-theme-mode="light"] #' + TOAST_ID + ',',
        'html:not([data-ag-theme-mode="dark"]) body:not(.dark) #' + TOAST_ID + ' {',
        '  background: #171717;',
        '  color: #FFFFFF;',
        '  border-color: rgba(0, 0, 0, 0.08);',
        '}',
      ].join('\n');
      host.appendChild(style);
    }

    function showToast(msg) {
      if (!msg) return;
      injectStyles();
      if (!toastEl || !toastEl.isConnected) {
        toastEl = document.getElementById(TOAST_ID);
        if (!toastEl) {
          toastEl = document.createElement('div');
          toastEl.id = TOAST_ID;
          toastEl.setAttribute('data-agy-zh-skip', '1');
          (document.body || document.documentElement).appendChild(toastEl);
        }
      }
      toastEl.textContent = String(msg);
      toastEl.style.display = 'block';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (toastEl) toastEl.style.display = 'none';
        toastTimer = null;
      }, 2200);
    }

    function copyText(text) {
      const value = String(text || '');
      if (!value) return Promise.resolve(false);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(value).then(
          function () { return true; },
          function () { return fallbackCopy(value); }
        );
      }
      return Promise.resolve(fallbackCopy(value));
    }

    function fallbackCopy(value) {
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
        (document.body || document.documentElement).appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        if (ta.parentNode) ta.parentNode.removeChild(ta);
        return Boolean(ok);
      } catch {
        return false;
      }
    }

    function closeMenu() {
      if (menuEl) menuEl.style.display = 'none';
    }

    function ensureMenuEl() {
      injectStyles();
      if (menuEl && menuEl.isConnected) return menuEl;
      let el = document.getElementById(MENU_ID);
      if (!el) {
        el = document.createElement('div');
        el.id = MENU_ID;
        el.setAttribute('role', 'menu');
        el.setAttribute('data-agy-zh-skip', '1');
        (document.body || document.documentElement).appendChild(el);
      }
      menuEl = el;
      return menuEl;
    }

    const ICON_SPECS = {
      folderOpen: [
        { tag: 'path', d: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2' },
      ],
      copy: [
        { tag: 'rect', width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2' },
        { tag: 'path', d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' },
      ],
      folder: [
        { tag: 'path', d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' },
      ],
      fileText: [
        { tag: 'path', d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' },
        { tag: 'path', d: 'M14 2v4a2 2 0 0 0 2 2h4' },
        { tag: 'path', d: 'M10 9H8' },
        { tag: 'path', d: 'M16 13H8' },
        { tag: 'path', d: 'M16 17H8' },
      ],
      externalLink: [
        { tag: 'path', d: 'M15 3h6v6' },
        { tag: 'path', d: 'M10 14 21 3' },
        { tag: 'path', d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' },
      ],
    };

    function createSvgIcon(name) {
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('class', 'agy-fctx-ico');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', '13');
      svg.setAttribute('height', '13');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.6');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const shapes = ICON_SPECS[name] || [];
      for (let i = 0; i < shapes.length; i++) {
        const spec = shapes[i];
        const el = document.createElementNS(svgNs, spec.tag);
        for (const key in spec) {
          if (key !== 'tag' && Object.prototype.hasOwnProperty.call(spec, key)) {
            el.setAttribute(key, spec[key]);
          }
        }
        svg.appendChild(el);
      }
      return svg;
    }

    function showMenu(x, y, targetOrWinPath, selectionText) {
      const target = typeof targetOrWinPath === 'string'
        ? { kind: 'file', path: targetOrWinPath }
        : targetOrWinPath;
      if (!target || (target.kind !== 'file' && target.kind !== 'url')) return;

      const menu = ensureMenuEl();
      while (menu.firstChild) menu.removeChild(menu.firstChild);

      const head = document.createElement('div');
      head.className = 'agy-fctx-head';
      menu.appendChild(head);

      function addItem(iconName, label, onClick) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'agy-fctx-item';
        btn.setAttribute('role', 'menuitem');
        btn.appendChild(createSvgIcon(iconName));
        const span = document.createElement('span');
        span.className = 'agy-fctx-label';
        span.textContent = label;
        btn.appendChild(span);
        btn.onclick = function (ev) {
          ev.stopPropagation();
          closeMenu();
          onClick();
        };
        menu.appendChild(btn);
      }

      const rawTrimmedSel = typeof selectionText === 'string' ? selectionText.trim() : '';

      if (target.kind === 'file') {
        const winPath = target.path;
        const parts = winPath.split(/[\\/]/).filter(Boolean);
        const shortName = parts.length ? parts[parts.length - 1] : winPath;
        const parentDir = getParentDirPath(winPath);

        head.textContent = shortName;
        head.title = winPath;

        const revealLabel = IS_MAC_CLIENT
          ? '在访达中显示'
          : (/^[a-zA-Z]:/.test(winPath) || IS_WIN_CLIENT ? '在资源管理器中显示' : '在文件管理器中显示');
        addItem('folderOpen', revealLabel, function () {
          revealPath(winPath).then(function (res) {
            if (!res || !res.ok) {
              showToast('定位失败: ' + ((res && res.error) || '未知错误'));
            }
          });
        });

        addItem('copy', '复制完整路径', function () {
          copyText(winPath).then(function (ok) {
            showToast(ok ? '已复制路径: ' + winPath : '复制失败');
          });
        });

        if (parentDir && parentDir !== winPath) {
          addItem('folder', '复制所在目录', function () {
            copyText(parentDir).then(function (ok) {
              showToast(ok ? '已复制目录: ' + parentDir : '复制失败');
            });
          });
        }

        if (rawTrimmedSel && rawTrimmedSel !== winPath) {
          const sep = document.createElement('div');
          sep.className = 'agy-fctx-sep';
          menu.appendChild(sep);
          addItem('fileText', '复制选中文本', function () {
            copyText(rawTrimmedSel).then(function (ok) {
              showToast(ok ? '已复制选中文本' : '复制失败');
            });
          });
        }
      } else {
        const extUrl = target.url;
        const linkLabel = typeof target.label === 'string' ? target.label.trim() : '';
        head.textContent = formatUrlHeader(extUrl);
        head.title = extUrl;

        addItem('externalLink', '在外部浏览器中打开', function () {
          openExternalUrl(extUrl).then(function (res) {
            if (!res || !res.ok) {
              showToast('打开失败: ' + ((res && res.error) || '未知错误'));
            }
          });
        });

        addItem('copy', '复制链接地址', function () {
          copyText(extUrl).then(function (ok) {
            showToast(ok ? '已复制链接: ' + extUrl : '复制失败');
          });
        });

        if (linkLabel) {
          addItem('fileText', '复制链接文字', function () {
            copyText(linkLabel).then(function (ok) {
              showToast(ok ? '已复制链接文字' : '复制失败');
            });
          });
        }

        const cleanSel = stripA11yExternalSuffix(rawTrimmedSel);
        if (
          rawTrimmedSel &&
          cleanSel &&
          cleanSel !== extUrl &&
          cleanSel.replace(/\/+$/, '') !== extUrl.replace(/\/+$/, '') &&
          cleanSel !== linkLabel
        ) {
          const sep = document.createElement('div');
          sep.className = 'agy-fctx-sep';
          menu.appendChild(sep);
          addItem('fileText', '复制选中文本', function () {
            copyText(rawTrimmedSel).then(function (ok) {
              showToast(ok ? '已复制选中文本' : '复制失败');
            });
          });
        }
      }

      menu.style.display = 'block';
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      const mw = menu.offsetWidth || 200;
      const mh = menu.offsetHeight || 120;
      menu.style.left = Math.max(8, Math.min(vw - mw - 8, x)) + 'px';
      menu.style.top = Math.max(8, Math.min(vh - mh - 8, y)) + 'px';
    }

    function isFileCtxEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function') return Boolean(wp.isEnabled('fileContextMenu'));
      } catch {}
      return true;
    }

    function handleContextMenu(e) {
      if (!isFileCtxEnabled() || !e || e.shiftKey) {
        closeMenu();
        return;
      }
      const target = extractContextTarget(e.target);
      if (!target) {
        closeMenu();
        return;
      }
      let selText = '';
      try {
        const sel = window.getSelection ? window.getSelection() : null;
        selText = sel ? sel.toString() : '';
      } catch {}
      e.preventDefault();
      e.stopPropagation();
      showMenu(e.clientX, e.clientY, target, selText);
    }

    function handleMouseDown(e) {
      if (menuEl && menuEl.style.display === 'block') {
        if (!e || !menuEl.contains(e.target)) {
          closeMenu();
        }
      }
    }

    function handleKeyDown(e) {
      if (e && e.key === 'Escape') {
        closeMenu();
      }
    }

    function handleWindowDismiss() {
      closeMenu();
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          if (!isFileCtxEnabled()) closeMenu();
        })
      : null;

    function destroy() {
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      try {
        document.removeEventListener('contextmenu', handleContextMenu, true);
      } catch {}
      try {
        document.removeEventListener('mousedown', handleMouseDown, true);
      } catch {}
      try {
        document.removeEventListener('keydown', handleKeyDown, true);
      } catch {}
      try {
        window.removeEventListener('resize', handleWindowDismiss);
        window.removeEventListener('blur', handleWindowDismiss);
      } catch {}
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      try {
        if (menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
        const orphanMenu = document.getElementById(MENU_ID);
        if (orphanMenu && orphanMenu.parentNode) orphanMenu.parentNode.removeChild(orphanMenu);
      } catch {}
      try {
        if (toastEl && toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
        const orphanToast = document.getElementById(TOAST_ID);
        if (orphanToast && orphanToast.parentNode) orphanToast.parentNode.removeChild(orphanToast);
      } catch {}
      try {
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      } catch {}
      menuEl = null;
      toastEl = null;
      window[INSTALLED_FLAG] = false;
      if (window[GLOBAL_KEY]) {
        delete window[GLOBAL_KEY];
      }
      return true;
    }

    injectStyles();
    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleWindowDismiss);
    window.addEventListener('blur', handleWindowDismiss);

    mountedApi = {
      normalizeClientWinPath,
      normalizeExternalUrl,
      formatUrlHeader,
      winPathToFileUrl,
      getParentDirPath,
      extractContextTarget,
      extractLocalPathFromNode,
      revealPath,
      openExternalUrl,
      showMenu,
      closeMenu,
      destroy,
    };
    window[GLOBAL_KEY] = mountedApi;
  }

  // Node.js 单元测试导出（在 Electron renderer/preload 中绝不触发）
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
      MENU_ID,
      TOAST_ID,
      STYLE_ID,
      normalizeClientWinPath,
      normalizeExternalUrl,
      formatUrlHeader,
      winPathToFileUrl,
      getParentDirPath,
      extractContextTarget,
      extractLocalPathFromNode,
      revealPath,
      openExternalUrl,
    };
  }
})();
