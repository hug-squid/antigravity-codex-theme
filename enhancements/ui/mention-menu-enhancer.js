// Google Antigravity 2.x `/` 命令与 `@` 上下文提及菜单增强器（F4 / F5 / F6）
// 职责：
// 1. F4：0ms 纯中文渲染（英文原文保存于 data-agy-orig-desc，不写会触发重复 tooltip 的 title），保留 /command 名称与 dir="rtl" 路径，失配项去抖动自动翻译并缓存
// 2. F5：注入作用域化 CSS，对齐 T3 清爽单行横向排版（flex-wrap: nowrap + 单行省略），不向 React option 内部插节点
// 3. F6：菜单内分类分组筛选栏（置于 div.overflow-y-auto 上方），阻止输入框失焦，支持过滤后键盘导航同步，并原地汉化 Antigravity 原生悬浮说明弹窗

(function __antigravityMentionMenuEnhancer() {
  'use strict';

  const STYLE_ID = '__agy_menu_enhancer_style__';
  const POPOVER_ID = '__agy_menu_detail_popover__';
  const CMD_CACHE_KEY = '__agy_opt_cmd_zh_v1__';
  const ZH_ENABLED_KEY = 'agy_zh_enabled';
  const MENU_SELECTOR = '[data-mention-menu][role="listbox"], [data-mention-menu], [data-chat-mention-menu], [data-testid="chat-mention-menu"]';
  const NATIVE_POPOVER_SELECTOR = [
    '[role="tooltip"]',
    '[data-radix-popper-content-wrapper]',
    '[data-floating-ui-portal]',
    '[data-slot*="tooltip"]',
    '[data-slot*="popover"]',
    '[data-slot*="hover-card"]',
    '[data-side]',
  ].join(', ');
  const PENDING_CAP = 120;
  const BATCH_SIZE = 20;
  const FLUSH_DEBOUNCE_MS = 320;
  const DETAIL_SHOW_DELAY_MS = 650;
  let detailShowDelayMs = DETAIL_SHOW_DELAY_MS;
  let showDetailForOption = function () { return false; };
  let hideDetailPopover = function () {
    try {
      if (typeof document !== 'undefined') {
        const legacy = document.getElementById(POPOVER_ID);
        if (legacy && legacy.parentNode) legacy.parentNode.removeChild(legacy);
      }
    } catch {}
  };
  function setDetailDelayMs(ms) {
    const n = Number(ms);
    if (Number.isFinite(n) && n >= 0) {
      detailShowDelayMs = n;
    }
    return detailShowDelayMs;
  }
  let translateNativePopover = function () { return false; };
  let scanNativePopovers = function () { return 0; };

  const NATIVE_POPOVER_META_ZH = Object.assign(Object.create(null), {
    'skill': '技能',
    'built-in': '内置',
    'builtin': '内置',
    'plugin': '插件',
    'plugins': '插件',
    'workflow': '工作流',
    'workflows': '工作流',
    'slash command': '斜杠命令',
    'command': '命令',
    'commands': '命令',
    'mcp server': 'MCP 服务器',
    'mcp': 'MCP',
    'description': '说明',
    'usage': '用法',
    'workspace': '工作区',
    'global': '全局',
    'project': '项目',
    'user': '用户',
    'extension': '扩展',
    'agent': '智能体',
    'preview': '预览版',
    'quota heavy': '高配额消耗',
    'preview & quota heavy': '预览版 · 高配额消耗',
    'preview · quota heavy': '预览版 · 高配额消耗',
  });

  const DEFAULT_CATEGORIES = [
    { id: 'builtin', label: '内置命令', en: 'Built-in', scope: 'slash' },
    { id: 'workflow', label: '工作流与代理', en: 'Workflows & Agents', scope: 'slash' },
    { id: 'code', label: '开发与架构', en: 'Code & Architecture', scope: 'slash' },
    { id: 'design', label: '设计与动效', en: 'Design & Motion', scope: 'slash' },
    { id: 'debug_test', label: '调试与测试', en: 'Debug & Test', scope: 'slash' },
    { id: 'git_ops', label: 'Git 与运维', en: 'Git & DevOps', scope: 'slash' },
    { id: 'cloud_infra', label: '云平台与集成', en: 'Cloud & Integrations', scope: 'slash' },
    { id: 'security', label: '安全与合规', en: 'Security', scope: 'slash' },
    { id: 'research', label: '调研与写作', en: 'Research & Docs', scope: 'slash' },
    { id: 'social', label: '社媒与达人', en: 'Social & Creators', scope: 'slash' },
    { id: 'commerce', label: '电商与数据', en: 'Commerce & Data', scope: 'slash' },
    { id: 'finance', label: '金融与行情', en: 'Finance', scope: 'slash' },
    { id: 'at_files', label: '文件与目录', en: 'Files & Folders', scope: 'at' },
    { id: 'at_code', label: '代码与符号', en: 'Code & Symbols', scope: 'at' },
    { id: 'at_conv', label: '对话与产物', en: 'Chats & Artifacts', scope: 'at' },
    { id: 'at_rules', label: '规则与技能', en: 'Rules & Skills', scope: 'at' },
    { id: 'at_tools', label: '终端与 MCP', en: 'Terminal & MCP', scope: 'at' },
    { id: 'at_web', label: '网页与文档', en: 'Web & Docs', scope: 'at' },
    { id: 'other', label: '其他', en: 'Other', scope: 'both' },
  ];

  const VALID_CATEGORY_IDS = new Set(DEFAULT_CATEGORIES.map((c) => c.id));

  const SLASH_ALIASES = {
    native_swarm: 'swarm',
    antigravity_guide: 'antigravity-guide',
  };

  const AT_ALIASES = {
    file: 'Files',
    files: 'Files',
    directory: 'Directories',
    directories: 'Directories',
    folder: 'Directories',
    folders: 'Directories',
    conversation: 'Conversation',
    conversations: 'Conversations',
    rules: 'Rules',
    rule: 'Rules',
    terminal: 'Terminal',
    terminals: 'Terminal',
    mcp: 'MCP Servers',
    plugins: 'Plugins',
    plugin: 'Plugins',
    drive: 'Search Google Drive',
    code: 'Code',
    web: 'Web',
    browser: 'Browser',
    docs: 'Docs',
    documents: 'Documents',
    artifact: 'Artifact',
    artifacts: 'Artifacts',
    git: 'Git',
    diff: 'Diff',
    changes: 'Changes',
    symbols: 'Symbols',
    symbol: 'Symbol',
    url: 'URL',
    urls: 'URLs',
    skills: 'Skills',
    workflows: 'Workflows',
    workspace: 'Workspace',
    images: 'Images',
  };

  const AT_CLIENT_DESC_FALLBACKS = {
    'browse plugins': { zh: '浏览可用插件', cat: 'at_rules' },
  };

  const AT_CONTAINER_LABELS = new Set([
    'files', 'file', 'folders', 'directories', 'code', 'symbols', 'diff', 'git',
    'conversation', 'conversations', 'past conversations', 'artifacts',
    'rules', 'skills', 'workflows', 'plugins', 'terminal', 'mcp', 'web', 'docs',
    'browser', 'images', 'workspace', 'open tabs', 'recent', 'drive', 'google drive',
  ]);

  function isPathLikeText(str) {
    if (typeof str !== 'string') return false;
    const s = str.trim();
    if (!s || s.length > 260) return false;
    if (/[，。、；：“”‘’（）【】《》]/.test(s)) return false;
    if (/^[A-Za-z]:[\\/]/.test(s)) return true;
    if (/^\\\\[^\\]+\\/.test(s)) return true;
    if (/^(?:\.\.?|~)(?:[\\/]|$)/.test(s)) return true;
    if (/[\u4e00-\u9fff]/.test(s)) return false;
    if (/^\/(?:[^/\s,;:!?()]+\/)+[^/\s,;:!?()]*$/.test(s)) return true;
    if (/^[^\s,;:!?()]+(?:\\[^\s,;:!?()]+)+$/.test(s)) return true;
    if (/^[^\s,;:!?()]+\/[^\s,;:!?()]+\/[^\s,;:!?()]*$/.test(s)) return true;
    if (/^[^\s,;:!?()]+\/[^\s,;:!?()]+$/.test(s)) {
      if (/^(?:https?:|ftp:)/i.test(s)) return false;
      if (/^\d+\/\d+$/.test(s)) return false;
      if (/^[A-Z0-9-]{1,6}\/[A-Z0-9-]{1,6}$/.test(s)) return false;
      if (!/\.[a-z0-9]{1,10}$/i.test(s) && /^[A-Za-z]+\/[A-Za-z]+$/.test(s)) return false;
      return true;
    }
    if (!/\s/.test(s) && /^[\w@.-]+\.[a-z0-9]{1,10}$/i.test(s)) {
      if (/^v?\d+(?:\.\d+)+(?:-[A-Za-z0-9.-]+)?$/i.test(s)) return false;
      if (/^[A-Z][A-Za-z0-9_-]*\.js$/.test(s) || /^(?:Socket\.io|ASP\.NET|VB\.NET)$/.test(s)) return false;
      return true;
    }
    return false;
  }

  function isValidCommandDescInput(key, text, opts) {
    if (opts && (opts.dir === 'rtl' || opts.isPath === true)) return false;
    if (typeof text !== 'string') return false;
    const trimmed = text.trim().replace(/\s+/g, ' ');
    if (!trimmed || trimmed.length < 4 || trimmed.length > 360) return false;
    if (trimmed.charAt(0) === '\u2026' || trimmed.startsWith('...')) return false;
    const firstCh = trimmed.charAt(0);
    if (firstCh === '/' || firstCh === '$' || firstCh === '@') return false;
    if (/^\/?(?:skill|技能)[：:]?$/i.test(trimmed)) return false;
    const cleanKey = typeof key === 'string'
      ? key.trim().replace(/^\/?(?:skill:)?/i, '').replace(/^@/, '').replace(/:$/, '')
      : '';
    if (cleanKey) {
      if (
        trimmed === cleanKey ||
        trimmed === '/' + cleanKey ||
        trimmed === '/skill:' + cleanKey ||
        trimmed === '$' + cleanKey ||
        trimmed === '@' + cleanKey
      ) {
        return false;
      }
    }
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
    if (/^https?:\/\//i.test(trimmed)) return false;
    if (isPathLikeText(trimmed)) return false;
    if (/^[a-z0-9_.:/@-]+$/i.test(trimmed) && !/\s/.test(trimmed)) return false;
    if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
    if (/[\u4e00-\u9fff]/.test(trimmed)) {
      if (/^[\u4e00-\u9fff]/.test(trimmed)) return false;
      if (/[。！？；]/.test(trimmed)) return false;
      if (/\s·\s/.test(trimmed)) return false;
      const cjkCount = (trimmed.match(/[\u4e00-\u9fff]/g) || []).length;
      const asciiLetters = (trimmed.match(/[A-Za-z]/g) || []).length;
      const asciiWords = (trimmed.match(/[A-Za-z]{2,}/g) || []).length;
      if (asciiWords < 3 || cjkCount * 4 > asciiLetters) return false;
    }
    return true;
  }

  function isPollutedCommandZhValue(val) {
    if (typeof val !== 'string') return true;
    const trimmed = val.trim();
    if (!trimmed) return true;
    if (!/[\u4e00-\u9fff]/.test(trimmed)) return true;
    const firstCh = trimmed.charAt(0);
    if (firstCh === '/' || firstCh === '$') return true;
    if (/^\/?(?:技能|skill)[：:]?$/i.test(trimmed)) return true;
    return false;
  }

  function extractZhEntry(rawVal, fallbackCat) {
    if (typeof rawVal === 'string') {
      return {
        zh: isPollutedCommandZhValue(rawVal) ? '' : rawVal.trim(),
        detail: '',
        en: '',
        cat: VALID_CATEGORY_IDS.has(fallbackCat) ? fallbackCat : '',
      };
    }
    if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
      const zh = typeof rawVal.zh === 'string' && !isPollutedCommandZhValue(rawVal.zh)
        ? rawVal.zh.trim()
        : '';
      const detail = typeof rawVal.detail === 'string' && !isPollutedCommandZhValue(rawVal.detail)
        ? rawVal.detail.trim()
        : '';
      const en = typeof rawVal.en === 'string' ? rawVal.en.trim() : '';
      const cat = typeof rawVal.cat === 'string' && VALID_CATEGORY_IDS.has(rawVal.cat)
        ? rawVal.cat
        : (VALID_CATEGORY_IDS.has(fallbackCat) ? fallbackCat : '');
      return { zh, detail, en, cat };
    }
    return { zh: '', detail: '', en: '', cat: VALID_CATEGORY_IDS.has(fallbackCat) ? fallbackCat : '' };
  }

  function resolveCategory(cleanKey, kind, dictObj) {
    const modeKind = kind === 'at' ? 'at' : 'slash';
    const k = String(cleanKey || '').trim().replace(/^\/?(?:skill:)?/i, '').replace(/^@/, '').replace(/:$/, '');
    const lower = k.toLowerCase();
    if (dictObj && typeof dictObj === 'object') {
      const sections = modeKind === 'at'
        ? [dictObj.atMentions, dictObj.byName, dictObj.builtin]
        : [dictObj.builtin, dictObj.byName, dictObj.atMentions];
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i];
        if (!sec || typeof sec !== 'object') continue;
        const direct = sec[k] || sec[lower];
        if (direct && typeof direct === 'object' && VALID_CATEGORY_IDS.has(direct.cat)) {
          return direct.cat;
        }
      }
    }
    if (modeKind === 'at') {
      if (/^(file|files|director|folder|browse|recent|open\s*tabs|image|workspace)/.test(lower)) return 'at_files';
      if (/^(code|symbol|diff|change|git)/.test(lower)) return 'at_code';
      if (/^(conversation|past|artifact|from\s)/.test(lower)) return 'at_conv';
      if (/^(rule|skill|workflow|plugin|custom)/.test(lower)) return 'at_rules';
      if (/^(terminal|mcp|drive|google\s*drive)/.test(lower)) return 'at_tools';
      if (/^(web|url|browser|doc)/.test(lower)) return 'at_web';
      return 'other';
    }
    if (/^(goal|compact|schedule|browser|plan|grill-me|teamwork|learn|boost|model|side|btw|clear|help|swarm|native_swarm)$/.test(lower)) return 'builtin';
    if (/^(automation|conversations|plugin|run-workflow|migrate-|agy-customizations|antigravity[-_]guide|ui-plugin-navigation|mcp-app-development|ask-matt|using-agent-skills|handoff|claude-handoff|wayfinder|wizard|teach|wait-what|loop-me|skill-)/.test(lower) || lower.startsWith('swarm_') || lower.startsWith('superpowers:')) return 'workflow';
    if (/^(code-|codebase-|api-and-interface-|domain-modeling|incremental-|constraint-|doubt-|spec-|source-driven-|implement$|improve-codebase-|triage$|to-spec$|to-tickets$|setup-|reverse-engineer-anything$|create-a-backend$|react-best-practices$|xcode-project-setup$)/.test(lower) || /^(build-web-apps:|build-macos-apps:|expo:)/.test(lower)) return 'code';
    if (/^(apple-design|emil-design-eng|design-taste-frontend|frontend-ui-engineering|gpt-taste|generative_ui|animation-|find-animation-|improve-animations|review-animations|pick-ui-library|redesign-screen|data2motion-lite|gpt-image-2|imagegen|visualize:|magicpath:|presentations:)/.test(lower) || /^(figma-|figma:|canva-|remotion:|hyperframes:|build-web-data-visualization:|game-studio:)/.test(lower)) return 'design';
    if (/^(debugging-|diagnosing-|a11y-|browser-testing-|chrome-devtools|cookie-debugging|memory-leak-|troubleshooting|tdd$|test-driven-|verification$|project-health-check|scaffold-|review-agent|migrate-to-shoehorn|web-perf|performance-|observability-|prototype$|debug-optimize-lcp)/.test(lower) || /^(sentry:|coderabbit:|plugin-eval:|test-android-apps:)/.test(lower)) return 'debug_test';
    if (/^(git-|resolving-merge-|permissioned-github|ci-cd-|shipping-|deprecation-|deployments-cicd)/.test(lower) || /^(circleci:|temporal:)/.test(lower)) return 'git_ops';
    if (/^(security-|client-side-security|botid$|auth$|access-protected-vercel-deployment)/.test(lower) || lower.startsWith('codex-security:')) return 'security';
    if (/^(xiaohongshu-|douyin-)/.test(lower)) return 'social';
    if (/^(ecommerce-)/.test(lower)) return 'commerce';
    if (/^(finance-|trading-)/.test(lower)) return 'finance';
    if (/^(research$|request-research$|last30days|documentation-|idea-refine|grilling|grill-with-docs|interview-me|planning-|to-questionnaire|human-writing|writing-|context-engineering|best-practices|plain-writing|search$)/.test(lower) || /^(documents:|pdf:|spreadsheets:|latex:|zotero:|template-creator:|life-science-research:|ngs-analysis:|boltz-api-cli:)/.test(lower)) return 'research';
    if (/^(cloudflare|cf-cli$|frameworks-on-cloudflare|workers-|wrangler|durable-objects|basin$|flagship$|gateway-workers|k2$|sandbox-|turnstile-|nextjs-on-cloudflare|agents-sdk|artifacts$|vercel-|ai-gateway|ai-sdk|build-agents|cdn-caching|chat-sdk|custom-metrics|daemons$|domains$|env-vars|eve$|flags-sdk|is-agentic|knowledge-update|marketplace$|microfrontends|offload-to-sandbox|queues$|routing-middleware|runtime-cache|workflow$|bootstrap$|firebase-|firestore-|extension-to-functions-|gemini-|genie-4-|lark-|notion-|openai-docs|create-statusline)/.test(lower) || /^(notion:|twilio-developer-kit:|mixpanel-headless:|computer-use:)/.test(lower)) return 'cloud_infra';
    return 'other';
  }

  const cmdZhState = {
    updatedAt: null,
    builtin: Object.create(null),
    byName: Object.create(null),
    atMentions: Object.create(null),
    cache: Object.create(null),
    categories: DEFAULT_CATEGORIES.slice(),
  };
  let curatedByName = Object.create(null);
  let enIndex = Object.create(null);
  let enPrefixList = [];

  function normalizeEnForLookup(str) {
    return String(str || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function stripEnPrefixTags(normStr) {
    return String(normStr || '')
      .replace(/^(?:\([^)]{2,40}\)|\[[^\]]{2,40}\])\s+/i, '')
      .trim();
  }

  function stripTrailingEllipsis(normStr) {
    return String(normStr || '').replace(/(?:\.\.\.|…)+$/, '').trim();
  }

  function formatNativePopoverZh(entry) {
    if (!entry || typeof entry !== 'object') return '';
    const zh = typeof entry.zh === 'string' ? entry.zh.trim() : '';
    if (!zh) return '';
    const detail = typeof entry.detail === 'string' ? entry.detail.trim() : '';
    if (detail && detail !== zh) {
      return zh + '\n' + detail;
    }
    return zh;
  }

  function rebuildEnIndex() {
    const idx = Object.create(null);
    const prefixSeen = new Set();
    const prefixes = [];
    const addSection = function (sec, allowOverwrite) {
      if (!sec || typeof sec !== 'object' || Array.isArray(sec)) return;
      const keys = Object.keys(sec);
      for (let i = 0; i < keys.length; i++) {
        const parsed = extractZhEntry(sec[keys[i]], '');
        if (!parsed.zh || !parsed.en) continue;
        const enKey = normalizeEnForLookup(parsed.en);
        if (!enKey) continue;
        if (allowOverwrite || !Object.prototype.hasOwnProperty.call(idx, enKey)) {
          idx[enKey] = parsed;
        }
        const stripped = stripEnPrefixTags(enKey);
        if (stripped && stripped.length >= 16 && (allowOverwrite || !Object.prototype.hasOwnProperty.call(idx, stripped))) {
          idx[stripped] = parsed;
        }
        const base = stripTrailingEllipsis(stripped || enKey);
        if (base.length >= 24 && !prefixSeen.has(base)) {
          prefixSeen.add(base);
          prefixes.push({ normEn: enKey, strippedEn: base, entry: parsed });
        }
      }
    };
    addSection(cmdZhState.atMentions, false);
    addSection(curatedByName, true);
    addSection(cmdZhState.builtin, true);
    prefixes.sort(function (a, b) { return b.strippedEn.length - a.strippedEn.length; });
    enIndex = idx;
    enPrefixList = prefixes;
  }

  function getCommandZhState() {
    return cmdZhState;
  }

  function sanitizeDictSection(section) {
    const out = Object.create(null);
    if (!section || typeof section !== 'object' || Array.isArray(section)) return out;
    const keys = Object.keys(section);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = section[k];
      if (typeof v === 'string') {
        if (!isPollutedCommandZhValue(v)) {
          out[k] = { zh: v.trim(), detail: '', en: '', cat: '' };
        }
      } else if (v && typeof v === 'object' && !Array.isArray(v)) {
        const zh = typeof v.zh === 'string' && !isPollutedCommandZhValue(v.zh) ? v.zh.trim() : '';
        const detail = typeof v.detail === 'string' && !isPollutedCommandZhValue(v.detail) ? v.detail.trim() : '';
        const en = typeof v.en === 'string' ? v.en.trim() : '';
        const cat = typeof v.cat === 'string' && VALID_CATEGORY_IDS.has(v.cat) ? v.cat : '';
        if (zh || detail || en || cat) {
          const entry = { zh, detail, en, cat };
          if (Array.isArray(v.aliases) && v.aliases.length > 0) {
            entry.aliases = v.aliases.slice();
          }
          out[k] = entry;
          if (Array.isArray(v.aliases)) {
            for (let a = 0; a < v.aliases.length; a++) {
              const alias = String(v.aliases[a] || '').trim();
              if (alias && !Object.prototype.hasOwnProperty.call(out, alias)) {
                out[alias] = entry;
              }
            }
          }
        }
      }
    }
    return out;
  }

  function sanitizeCacheSection(section) {
    const out = Object.create(null);
    if (!section || typeof section !== 'object' || Array.isArray(section)) return out;
    const keys = Object.keys(section);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = section[k];
      if (typeof v === 'string' && !isPollutedCommandZhValue(v)) {
        out[k] = v.trim();
      }
    }
    return out;
  }

  function saveCmdCacheToStorage() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload = {
        updatedAt: cmdZhState.updatedAt,
        builtin: cmdZhState.builtin,
        byName: cmdZhState.byName,
        atMentions: cmdZhState.atMentions,
        cache: cmdZhState.cache,
        categories: cmdZhState.categories,
      };
      window.localStorage.setItem(CMD_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore SecurityError or QuotaExceededError
    }
  }

  function extractCuratedSection(byNameSection, cacheSection) {
    if (!byNameSection || typeof byNameSection !== 'object' || Array.isArray(byNameSection)) return null;
    const cacheObj = (cacheSection && typeof cacheSection === 'object' && !Array.isArray(cacheSection)) ? cacheSection : null;
    const filtered = Object.create(null);
    const keys = Object.keys(byNameSection);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = byNameSection[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        filtered[k] = v;
      } else if (typeof v === 'string' && (!cacheObj || cacheObj[k] !== v)) {
        filtered[k] = v;
      }
    }
    return filtered;
  }

  function setCommandZhMap(payload, skipStorageSave) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.builtin) {
      cmdZhState.builtin = Object.assign(Object.create(null), cmdZhState.builtin, sanitizeDictSection(payload.builtin));
    }
    if (payload.curatedByName) {
      curatedByName = Object.assign(Object.create(null), curatedByName, sanitizeDictSection(payload.curatedByName));
    } else if (payload.byName) {
      const extractedCurated = extractCuratedSection(payload.byName, payload.cache);
      if (extractedCurated) {
        curatedByName = Object.assign(Object.create(null), curatedByName, sanitizeDictSection(extractedCurated));
      }
    }
    if (payload.byName) {
      cmdZhState.byName = Object.assign(Object.create(null), cmdZhState.byName, sanitizeDictSection(payload.byName));
    }
    if (payload.atMentions) {
      cmdZhState.atMentions = Object.assign(Object.create(null), cmdZhState.atMentions, sanitizeDictSection(payload.atMentions));
    }
    if (payload.cache) {
      cmdZhState.cache = Object.assign(Object.create(null), cmdZhState.cache, sanitizeCacheSection(payload.cache));
    }
    if (Array.isArray(payload.categories) && payload.categories.length > 0) {
      const validCats = payload.categories.filter((c) => c && typeof c.id === 'string' && c.label);
      if (validCats.length > 0) {
        cmdZhState.categories = validCats;
      }
    }
    if (typeof payload.updatedAt === 'string' || payload.updatedAt === null) {
      cmdZhState.updatedAt = payload.updatedAt;
    }
    rebuildEnIndex();
    if (!skipStorageSave) {
      saveCmdCacheToStorage();
    }
  }

  function findInDictSection(section, candidates) {
    if (!section || typeof section !== 'object') return null;
    const keys = Object.keys(section);
    let lowerLookup = null;
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (!cand) continue;
      if (Object.prototype.hasOwnProperty.call(section, cand)) {
        const parsed = extractZhEntry(section[cand], '');
        if (parsed.zh || parsed.detail || parsed.en || parsed.cat) return parsed;
      }
      if (!lowerLookup) {
        lowerLookup = new Map();
        for (let k = 0; k < keys.length; k++) {
          lowerLookup.set(keys[k].toLowerCase(), keys[k]);
        }
      }
      const ciKey = lowerLookup.get(String(cand).toLowerCase());
      if (ciKey) {
        const parsed = extractZhEntry(section[ciKey], '');
        if (parsed.zh || parsed.detail || parsed.en || parsed.cat) return parsed;
      }
    }
    return null;
  }

  function mergeDictHit(base, next) {
    if (!next) return base;
    if (!base) return next;
    return {
      zh: base.zh || next.zh || '',
      detail: base.detail || next.detail || '',
      en: base.en || next.en || '',
      cat: base.cat || next.cat || '',
    };
  }

  function lookupBilingualEntry(rawLabel, rawDesc, kind, opts) {
    const modeKind = kind === 'at' ? 'at' : 'slash';
    const label = String(rawLabel || '').trim();
    const desc = String(rawDesc || '').trim();
    const options = (opts && typeof opts === 'object') ? opts : {};

    if (
      options.dir === 'rtl' ||
      options.isPath === true ||
      (modeKind === 'at' && (isPathLikeText(desc) || (!desc && isPathLikeText(label))))
    ) {
      return {
        zh: '',
        detail: '',
        en: desc || label,
        cat: modeKind === 'at' ? 'at_files' : resolveCategory(label, 'slash', cmdZhState),
        isPath: true,
        shouldTranslate: false,
      };
    }

    const cleanSlash = label.replace(/^\/?(?:skill:)?/i, '').replace(/:$/, '');
    const cleanAt = label.replace(/^@/, '').replace(/:$/, '');
    const descHasCjk = /[\u4e00-\u9fff]/.test(desc);
    const descIsEchoed = Boolean(desc && (desc.charAt(0) === '/' || desc.charAt(0) === '$'));

    if (modeKind === 'at') {
      const cleanAtLower = cleanAt.toLowerCase();
      const isContainerLabel = AT_CONTAINER_LABELS.has(cleanAtLower);
      const aliasKey = AT_ALIASES[cleanAtLower] || '';
      const labelCandidates = [label, cleanAt, aliasKey, '@' + cleanAt];
      let labelHit = findInDictSection(cmdZhState.atMentions, labelCandidates);
      const cleanAtSlash = cleanAt.replace(/^\/?(?:skill:)?/i, '');
      const atSlashAlias = SLASH_ALIASES[cleanAtSlash.toLowerCase()] || '';
      const atColonTail = cleanAtSlash.includes(':') ? cleanAtSlash.split(':').pop() : '';
      const slashAlias = SLASH_ALIASES[cleanSlash.toLowerCase()] || '';
      const colonTail = cleanSlash.includes(':') ? cleanSlash.split(':').pop() : '';
      const skillCandidates = [
        label,
        cleanSlash,
        cleanSlash.toLowerCase(),
        cleanAtSlash,
        cleanAtSlash.toLowerCase(),
        slashAlias,
        atSlashAlias,
        colonTail,
        atColonTail,
      ];

      if ((!labelHit || !labelHit.zh) && !isContainerLabel) {
        const curatedLabelHit = findInDictSection(cmdZhState.builtin, skillCandidates)
          || findInDictSection(curatedByName, skillCandidates);
        if (curatedLabelHit && curatedLabelHit.zh) {
          labelHit = mergeDictHit(curatedLabelHit, labelHit);
        } else if (!labelHit) {
          labelHit = curatedLabelHit;
        }
      }

      const sameAsLabel = Boolean(
        desc && (desc.toLowerCase() === label.toLowerCase() || desc.toLowerCase() === cleanAtLower)
      );

      let descHit = null;
      let cacheHit = false;
      if (desc) {
        descHit = findInDictSection(cmdZhState.atMentions, [desc]);
        if (!descHit || !descHit.zh) {
          const builtinDescHit = findInDictSection(cmdZhState.builtin, [desc]);
          if (builtinDescHit && builtinDescHit.zh) {
            descHit = mergeDictHit(builtinDescHit, descHit);
          } else if (!descHit) {
            descHit = builtinDescHit;
          }
        }
        if ((!descHit || !descHit.zh) && !isContainerLabel) {
          let curatedSkillHit = findInDictSection(cmdZhState.builtin, skillCandidates)
            || findInDictSection(curatedByName, skillCandidates);
          if (!curatedSkillHit || !curatedSkillHit.zh) {
            const enHit = enIndex[desc.toLowerCase()];
            if (enHit && enHit.zh) {
              curatedSkillHit = mergeDictHit(curatedSkillHit, enHit);
            }
          }
          if (curatedSkillHit && curatedSkillHit.zh) {
            descHit = {
              zh: curatedSkillHit.zh,
              detail: curatedSkillHit.detail || (descHit && descHit.detail) || '',
              en: curatedSkillHit.en || (descHit && descHit.en) || desc,
              cat: curatedSkillHit.cat || (descHit && descHit.cat) || '',
            };
          }
        }
        if (!descHit || !descHit.zh) {
          const cacheVal = cmdZhState.cache['at:' + desc]
            || cmdZhState.cache[desc]
            || (sameAsLabel ? cmdZhState.cache['at:' + cleanAt] : '')
            || '';
          if (cacheVal && !isPollutedCommandZhValue(cacheVal)) {
            descHit = {
              zh: cacheVal.trim(),
              detail: (descHit && descHit.detail) || '',
              en: (descHit && descHit.en) || desc,
              cat: (descHit && descHit.cat) || '',
            };
            cacheHit = true;
          }
        }
      }

      const clientFallback = ((!descHit || !descHit.zh) && desc)
        ? AT_CLIENT_DESC_FALLBACKS[desc.toLowerCase()]
        : null;

      let hit = descHit;
      if ((!hit || !hit.zh) && (!desc || sameAsLabel)) {
        if (labelHit && labelHit.zh) {
          hit = mergeDictHit(labelHit, hit);
        } else {
          const labelCacheVal = (cleanAt ? (cmdZhState.cache['at:' + cleanAt] || cmdZhState.cache['at:' + cleanAtLower]) : '')
            || (aliasKey ? cmdZhState.cache['at:' + aliasKey] : '')
            || '';
          if (labelCacheVal && !isPollutedCommandZhValue(labelCacheVal)) {
            hit = {
              zh: labelCacheVal.trim(),
              detail: (hit && hit.detail) || (labelHit && labelHit.detail) || '',
              en: (hit && hit.en) || (labelHit && labelHit.en) || desc || label,
              cat: (hit && hit.cat) || (labelHit && labelHit.cat) || '',
            };
            cacheHit = true;
          } else if (!hit) {
            hit = labelHit;
          }
        }
      }
      if ((!hit || !hit.zh) && clientFallback) {
        hit = {
          zh: clientFallback.zh,
          detail: (hit && hit.detail) || '',
          en: (hit && hit.en) || desc,
          cat: (hit && hit.cat) || clientFallback.cat || '',
        };
      }

      const cat = (descHit && descHit.cat)
        || (hit && hit.cat)
        || (clientFallback && clientFallback.cat)
        || (labelHit && labelHit.cat)
        || resolveCategory(aliasKey || cleanAt, 'at', cmdZhState);
      const detail = (hit && hit.detail) || (descHit && descHit.detail) || (labelHit && labelHit.detail) || '';

      const canTranslateMixedAt = Boolean(
        descHasCjk &&
        !(hit && hit.zh) &&
        !cacheHit &&
        !sameAsLabel &&
        desc &&
        isValidCommandDescInput(label || desc, desc, options)
      );
      const en = desc || (hit && hit.en) || (labelHit && labelHit.en) || label;
      const zh = descHasCjk
        ? ((hit && hit.zh) || (canTranslateMixedAt ? '' : desc))
        : ((hit && hit.zh) || '');

      const shouldTranslate = Boolean(
        !zh &&
        !(hit && hit.zh) &&
        !cacheHit &&
        !sameAsLabel &&
        desc &&
        isValidCommandDescInput(label || desc, desc, options)
      );

      return {
        zh,
        detail,
        en: zh === en ? '' : en,
        cat,
        isPath: false,
        shouldTranslate,
      };
    }

    // modeKind === 'slash'
    const slashAlias = SLASH_ALIASES[cleanSlash.toLowerCase()] || '';
    const colonTail = cleanSlash.includes(':') ? cleanSlash.split(':').pop() : '';
    const slashCandidates = [label, cleanSlash, slashAlias, colonTail];

    let hit = findInDictSection(cmdZhState.builtin, slashCandidates);
    if (!hit || !hit.zh) {
      hit = mergeDictHit(hit, findInDictSection(cmdZhState.byName, slashCandidates));
    }
    if ((!hit || !hit.zh) && desc) {
      hit = mergeDictHit(hit, findInDictSection(cmdZhState.builtin, [desc]));
    }
    if ((!hit || !hit.zh) && desc) {
      const enHit = enIndex[desc.toLowerCase()];
      if (enHit && enHit.zh) {
        hit = mergeDictHit(hit, enHit);
      }
    }

    if (!hit || !hit.zh) {
      const cands = [label, cleanSlash, cleanSlash.toLowerCase(), slashAlias, desc];
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        if (!c) continue;
        const cv = cmdZhState.cache[c];
        if (cv && !isPollutedCommandZhValue(cv)) {
          hit = {
            zh: cv.trim(),
            detail: (hit && hit.detail) || '',
            en: (hit && hit.en) || '',
            cat: (hit && hit.cat) || '',
          };
          break;
        }
      }
    }

    const cat = (hit && hit.cat) || resolveCategory(slashAlias || cleanSlash, 'slash', cmdZhState);
    const detail = (hit && hit.detail) || '';

    if (descIsEchoed) {
      const zh = (hit && hit.zh) || '';
      const en = (hit && hit.en) || '';
      return { zh, detail, en: zh === en ? '' : en, cat, isPath: false, shouldTranslate: false };
    }

    const canTranslateMixedSlash = Boolean(
      descHasCjk &&
      !(hit && hit.zh) &&
      desc &&
      isValidCommandDescInput(cleanSlash || label || desc, desc, options)
    );
    if (descHasCjk && !canTranslateMixedSlash) {
      const zh = (hit && hit.zh) || desc;
      const en = (hit && hit.en) || (isValidCommandDescInput(cleanSlash || label || desc, desc, options) ? desc : '');
      return {
        zh,
        detail,
        en: zh === en ? '' : en,
        cat,
        isPath: false,
        shouldTranslate: false,
      };
    }

    const zh = (hit && hit.zh) || '';
    const en = desc || (hit && hit.en) || '';
    const shouldTranslate = Boolean(
      !zh &&
      desc &&
      isValidCommandDescInput(cleanSlash || label || desc, desc, options)
    );

    return {
      zh,
      detail,
      en: zh === en ? '' : en,
      cat,
      isPath: false,
      shouldTranslate,
    };
  }

  function buildBilingualDescription(zh, en, enabled) {
    const enStr = typeof en === 'string' ? en.trim() : '';
    const zhStr = typeof zh === 'string' ? zh.trim() : '';
    if (enabled === false) {
      return enStr;
    }
    if (zhStr) {
      return zhStr;
    }
    return enStr;
  }

  function classifyMenuItem(rawLabel, rawDesc, kind, opts) {
    const modeKind = kind === 'at' ? 'at' : 'slash';
    const options = (opts && typeof opts === 'object') ? opts : {};
    if (modeKind === 'at' && (options.isPath || options.dir === 'rtl' || isPathLikeText(rawDesc))) {
      return 'at_files';
    }
    if (options.entryCat && VALID_CATEGORY_IDS.has(options.entryCat)) {
      return options.entryCat;
    }
    const entry = lookupBilingualEntry(rawLabel, rawDesc, modeKind, options);
    if (entry && entry.cat && VALID_CATEGORY_IDS.has(entry.cat)) {
      if (modeKind === 'at' && entry.cat === 'other') {
        const sec = String(options.section || '').toLowerCase();
        const tr = String(options.trailing || '').toLowerCase();
        if (/^(recent|files|open tabs|images|workspace)/.test(sec)) return 'at_files';
        if (/^(past conversations|conversations|artifacts)/.test(sec) || /^from\s+(cli|ide|cider)/.test(tr)) return 'at_conv';
        if (/^(plugins|rules|skills|workflows)/.test(sec)) return 'at_rules';
      }
      return entry.cat;
    }
    return resolveCategory(rawLabel, modeKind, cmdZhState);
  }

  function detectMenuKind(menuEl, options) {
    try {
      let slashCount = 0;
      let atSignalCount = 0;
      if (menuEl && typeof menuEl.querySelector === 'function') {
        const footer = menuEl.querySelector('[data-testid="mention-menu-footer"]');
        const footerText = footer ? (footer.textContent || '') : '';
        if (/context\s*mentions|上下文提及/i.test(footerText)) {
          return 'at';
        }
        if (/commands\s*&\s*skills|命令与技能|斜杠命令/i.test(footerText)) {
          slashCount += 4;
        }
      }
      const opts = Array.isArray(options)
        ? options
        : (menuEl && typeof menuEl.querySelectorAll === 'function' ? Array.from(menuEl.querySelectorAll('[role="option"]')) : []);
      if (opts.length > 0) {
        for (let i = 0; i < opts.length; i++) {
          const opt = opts[i];
          const testId = opt.getAttribute ? opt.getAttribute('data-testid') : '';
          const isCategoryRow = testId === 'menu-category-row';
          if (isCategoryRow) atSignalCount += 2;
          const labelEl = opt.querySelector ? opt.querySelector('[data-testid="menu-option-label"]') : null;
          const label = labelEl ? (labelEl.textContent || '').trim() : '';
          const isSlashPrefixed = label.charAt(0) === '/';
          const descEl = opt.querySelector ? opt.querySelector('[data-testid="menu-option-description"]') : null;
          const isRtl = Boolean(descEl && descEl.getAttribute && descEl.getAttribute('dir') === 'rtl');
          const descText = descEl ? (descEl.getAttribute && descEl.getAttribute('data-agy-orig-desc') || descEl.textContent || '') : '';
          const isPathDesc = Boolean(descText && isPathLikeText(descText));

          if (!isSlashPrefixed && isRtl) {
            atSignalCount += 2;
          }
          if (isSlashPrefixed) {
            slashCount += 2;
          } else if (label) {
            const cleanAt = label.replace(/^@/, '').replace(/:$/, '').trim();
            const cleanAtLower = cleanAt.toLowerCase();
            const cleanSlash = label.replace(/^\/?(?:skill:)?/i, '').replace(/:$/, '').trim();
            const slashAlias = SLASH_ALIASES[cleanSlash.toLowerCase()] || '';
            const colonTail = cleanSlash.includes(':') ? cleanSlash.split(':').pop() : '';
            const atHit = Boolean(
              AT_CONTAINER_LABELS.has(cleanAtLower) ||
              AT_ALIASES[cleanAtLower] ||
              findInDictSection(cmdZhState.atMentions, [label, cleanAt])
            );
            const slashCands = [label, cleanSlash, cleanSlash.toLowerCase(), slashAlias, colonTail];
            const slashHit = (!isCategoryRow && !isRtl && !isPathDesc && !atHit)
              ? (findInDictSection(cmdZhState.builtin, slashCands) || findInDictSection(curatedByName, slashCands))
              : null;
            if (slashHit) {
              slashCount += 2;
            } else if (atHit || isPathDesc) {
              atSignalCount++;
            }
          }
        }
        if (atSignalCount > slashCount) return 'at';
      }
    } catch {}
    return 'slash';
  }

  function getCategoryMeta(catId) {
    for (let i = 0; i < cmdZhState.categories.length; i++) {
      if (cmdZhState.categories[i].id === catId) return cmdZhState.categories[i];
    }
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      if (DEFAULT_CATEGORIES[i].id === catId) return DEFAULT_CATEGORIES[i];
    }
    return { id: catId || 'other', label: catId || '其他', en: catId || 'Other', scope: 'both' };
  }

  function matchByNormalizedEn(normLow, strippedLow) {
    if (normLow && Object.prototype.hasOwnProperty.call(enIndex, normLow)) {
      return enIndex[normLow];
    }
    if (strippedLow && Object.prototype.hasOwnProperty.call(enIndex, strippedLow)) {
      return enIndex[strippedLow];
    }
    const target = stripTrailingEllipsis(strippedLow || normLow);
    if (!target || target.length < 24) return null;
    for (let i = 0; i < enPrefixList.length; i++) {
      const item = enPrefixList[i];
      const base = item.strippedEn;
      if (target.startsWith(base)) {
        const nextCh = target.charAt(base.length);
        if (!nextCh || /[\s.,;:!?()\-—/]/.test(nextCh)) {
          return item.entry;
        }
      } else if (base.startsWith(target)) {
        const nextCh = base.charAt(target.length);
        if (!nextCh || /[\s.,;:!?()\-—/]/.test(nextCh)) {
          return item.entry;
        }
      }
    }
    return null;
  }

  function lookupNativePopoverText(rawText, ctxLabel, activeMenuMap) {
    const norm = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!norm || norm.length < 2 || norm.length > 1800) return null;
    if (!/[A-Za-z]/.test(norm)) return null;
    if (isPathLikeText(norm)) return null;
    const firstCh = norm.charAt(0);
    if (firstCh === '/' || firstCh === '$' || firstCh === '@') return null;
    if (/^(?:https?:\/\/|wss?:\/\/|mailto:|file:\/\/)/i.test(norm) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      return null;
    }

    const low = norm.toLowerCase();
    const stripped = stripEnPrefixTags(low);
    const metaHit = NATIVE_POPOVER_META_ZH[low] || (stripped ? NATIVE_POPOVER_META_ZH[stripped] : '');
    if (metaHit) {
      return { zh: metaHit, detail: '', en: norm, text: metaHit, isMeta: true, shouldTranslate: false };
    }

    // 单个 slug/标识符（无空格且不在元标签中）不按描述翻译，防止把技能英文 ID 译掉
    if (!/\s/.test(norm)) return null;

    if (activeMenuMap && activeMenuMap.byDesc && activeMenuMap.byDesc.size > 0) {
      const directMenuHit = activeMenuMap.byDesc.get(low) || (stripped ? activeMenuMap.byDesc.get(stripped) : null);
      if (directMenuHit && directMenuHit.zh) {
        return {
          zh: directMenuHit.zh,
          detail: directMenuHit.detail || '',
          en: norm,
          text: formatNativePopoverZh(directMenuHit),
          cat: directMenuHit.catId || '',
          shouldTranslate: false,
        };
      }
      const targetMenu = stripTrailingEllipsis(stripped || low);
      if (targetMenu.length >= 20) {
        for (const [menuDescKey, menuEntry] of activeMenuMap.byDesc.entries()) {
          if (!menuEntry || !menuEntry.zh) continue;
          const baseKey = stripTrailingEllipsis(stripEnPrefixTags(menuDescKey));
          if (baseKey.length >= 20 && (targetMenu.startsWith(baseKey) || baseKey.startsWith(targetMenu))) {
            return {
              zh: menuEntry.zh,
              detail: menuEntry.detail || '',
              en: norm,
              text: formatNativePopoverZh(menuEntry),
              cat: menuEntry.catId || '',
              shouldTranslate: false,
            };
          }
        }
      }
    }

    const enHit = matchByNormalizedEn(low, stripped);
    if (enHit && enHit.zh) {
      return {
        zh: enHit.zh,
        detail: enHit.detail || '',
        en: norm,
        text: formatNativePopoverZh(enHit),
        cat: enHit.cat || '',
        shouldTranslate: false,
      };
    }

    // 已经是中文主导的混合文本（非已知英文/菜单原文），直接放行避免二次污染
    if (/[\u4e00-\u9fff]/.test(norm)) {
      if (/^[\u4e00-\u9fff]/.test(norm)) return null;
      const cjkCount = (norm.match(/[\u4e00-\u9fff]/g) || []).length;
      const asciiWords = (norm.match(/[A-Za-z]{2,}/g) || []).length;
      if (cjkCount >= 4 && asciiWords < 3) return null;
    }

    // 上下文命令名/技能名回退（仅用于句子型描述）
    const cleanCtx = String(ctxLabel || '').trim().replace(/^\/?(?:skill:)?/i, '').replace(/^@/, '').replace(/:$/, '');
    if (cleanCtx && norm.length >= 16 && /\s/.test(norm) && !AT_CONTAINER_LABELS.has(cleanCtx.toLowerCase())) {
      const ctxAlias = SLASH_ALIASES[cleanCtx.toLowerCase()] || '';
      const ctxTail = cleanCtx.includes(':') ? cleanCtx.split(':').pop() : '';
      const ctxHit = findInDictSection(cmdZhState.builtin, [ctxLabel, cleanCtx, ctxAlias, ctxTail])
        || findInDictSection(curatedByName, [ctxLabel, cleanCtx, cleanCtx.toLowerCase(), ctxAlias, ctxTail])
        || (activeMenuMap && activeMenuMap.byLabel && activeMenuMap.byLabel.get(cleanCtx.toLowerCase()));
      if (ctxHit && ctxHit.zh && ctxHit.zh !== norm) {
        return {
          zh: ctxHit.zh,
          detail: ctxHit.detail || '',
          en: norm,
          text: formatNativePopoverZh(ctxHit),
          cat: ctxHit.cat || ctxHit.catId || '',
          shouldTranslate: false,
        };
      }
    }

    const cacheVal = cmdZhState.cache[norm] || (stripped ? cmdZhState.cache[stripped] : '') || '';
    if (cacheVal && !isPollutedCommandZhValue(cacheVal)) {
      return { zh: cacheVal.trim(), detail: '', en: norm, text: cacheVal.trim(), cat: '', shouldTranslate: false };
    }

    if (((activeMenuMap && activeMenuMap.hasMenu) || cleanCtx) && isValidCommandDescInput(cleanCtx || norm, norm, {})) {
      return {
        zh: '',
        detail: '',
        en: norm,
        text: '',
        shouldTranslate: true,
        cacheKey: cleanCtx || norm,
      };
    }

    return null;
  }

  // ==================== React DOM 防崩护盾与安全文本写入 ====================
  const origNodeValMap = typeof WeakMap === 'function' ? new WeakMap() : null;
  const lastNodeValMap = typeof WeakMap === 'function' ? new WeakMap() : null;

  function installReactDomCrashShield() {
    try {
      const NodeCtor = (typeof window !== 'undefined' && window && window.Node)
        ? window.Node
        : (typeof Node !== 'undefined' ? Node : null);
      if (!NodeCtor || !NodeCtor.prototype || NodeCtor.prototype.__agyReactDomSafe__) {
        return false;
      }
      const proto = NodeCtor.prototype;
      const origRemoveChild = proto.removeChild;
      const origInsertBefore = proto.insertBefore;
      if (typeof origRemoveChild !== 'function' || typeof origInsertBefore !== 'function') {
        return false;
      }
      proto.__agyReactDomSafe__ = true;
      proto.removeChild = function agySafeRemoveChild(child) {
        if (child && child.parentNode !== this) {
          return child;
        }
        return origRemoveChild.call(this, child);
      };
      proto.insertBefore = function agySafeInsertBefore(newNode, referenceNode) {
        if (referenceNode && referenceNode.parentNode !== this) {
          return origInsertBefore.call(this, newNode, null);
        }
        return origInsertBefore.call(this, newNode, referenceNode);
      };
      return true;
    } catch {
      return false;
    }
  }

  function collectTextNodesInElement(el) {
    const out = [];
    if (!el) return out;
    const stack = [el];
    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur) continue;
      if (cur.nodeType === 3) {
        out.push(cur);
        continue;
      }
      const kids = cur.childNodes;
      if (kids && kids.length > 0) {
        for (let i = kids.length - 1; i >= 0; i--) {
          stack.push(kids[i]);
        }
      }
    }
    return out;
  }

  function setElementTextReactSafe(el, targetText) {
    if (!el) return false;
    const next = String(targetText == null ? '' : targetText);
    if ((el.textContent || '') === next) return false;

    const textNodes = collectTextNodesInElement(el);
    if (textNodes.length === 0) {
      if (el.childNodes && el.childNodes.length === 0 && typeof document !== 'undefined' && typeof document.createTextNode === 'function') {
        el.appendChild(document.createTextNode(next));
        return true;
      }
      return false;
    }

    let primaryIdx = -1;
    for (let i = 0; i < textNodes.length; i++) {
      const tn = textNodes[i];
      const curVal = tn.nodeValue || '';
      if (origNodeValMap && lastNodeValMap) {
        if (!origNodeValMap.has(tn) || (lastNodeValMap.has(tn) && curVal !== lastNodeValMap.get(tn))) {
          origNodeValMap.set(tn, curVal);
        }
      }
      if (primaryIdx === -1 && curVal.trim().length > 0) {
        primaryIdx = i;
      }
    }
    if (primaryIdx === -1) primaryIdx = 0;

    let changed = false;
    for (let i = 0; i < textNodes.length; i++) {
      const tn = textNodes[i];
      const desired = i === primaryIdx ? next : '';
      if (tn.nodeValue !== desired) {
        tn.nodeValue = desired;
        changed = true;
      }
      if (lastNodeValMap) {
        lastNodeValMap.set(tn, desired);
      }
    }
    return changed;
  }

  function restoreElementTextReactSafe(el, fallbackText) {
    if (!el) return false;
    const fallback = String(fallbackText == null ? '' : fallbackText);
    const textNodes = collectTextNodesInElement(el);
    if (textNodes.length > 0 && origNodeValMap && lastNodeValMap) {
      let allMatch = true;
      let joined = '';
      for (let i = 0; i < textNodes.length; i++) {
        const tn = textNodes[i];
        if (!origNodeValMap.has(tn) || (tn.nodeValue || '') !== (lastNodeValMap.get(tn) || '')) {
          allMatch = false;
          break;
        }
        joined += origNodeValMap.get(tn) || '';
      }
      if (allMatch && (!fallback || joined === fallback)) {
        let changed = false;
        for (let i = 0; i < textNodes.length; i++) {
          const tn = textNodes[i];
          const orig = origNodeValMap.get(tn) || '';
          if (tn.nodeValue !== orig) {
            tn.nodeValue = orig;
            changed = true;
          }
          lastNodeValMap.set(tn, orig);
        }
        return changed;
      }
    }
    return setElementTextReactSafe(el, fallback);
  }

  // ==================== Browser DOM Enhancer & Interactive Filter ====================
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__AGY_MENU_ENHANCER_INSTALLED__) {
    window.__AGY_MENU_ENHANCER_INSTALLED__ = true;
    installReactDomCrashShield();

    let cachedZhEnabled = null;
    const origDescMap = new WeakMap();
    const lastRenderedMap = new WeakMap();
    const lastDescLabelMap = new WeakMap();
    const origTrailMap = new WeakMap();
    const lastTrailMap = new WeakMap();
    const menuStateMap = new WeakMap();
    const optionDetailMap = new WeakMap();
    const enhancingSet = new WeakSet();
    const translatingPopups = new WeakSet();
    const nativeOrigTextMap = new WeakMap();
    const nativeLastTextMap = new WeakMap();
    const nativeOrigWhiteSpaceMap = new WeakMap();
    const extraCandidatePopovers = new Set();

    const pendingQueue = new Map();
    const inFlightKeys = new Set();
    const failedTranslateKeys = new Set();
    let flushTimer = null;
    let translateInFlight = false;
    let enhanceTimerId = null;
    let menuObserver = null;
    const scheduledMenus = new Set();
    let nativeScanTimer = null;
    let nativeFollowupTimer = null;
    let currentHoveredOpt = null;
    let activeMenuSnapshot = { hasMenu: false, byDesc: new Map(), byLabel: new Map() };

    function callBackend(action, payload) {
      try {
        const elec = require('electron');
        if (elec && elec.ipcRenderer && typeof elec.ipcRenderer.invoke === 'function') {
          return Promise.resolve(elec.ipcRenderer.invoke('agy-opt:invoke', { action, payload }))
            .catch(function (err) { return { ok: false, error: err && err.message ? err.message : String(err) }; });
        }
      } catch {}
      return Promise.resolve({ ok: false, error: 'IPC unavailable' });
    }

    function readZhEnabled() {
      try {
        if (window.__AGY_ZH_API__ && typeof window.__AGY_ZH_API__.isEnabled === 'function') {
          cachedZhEnabled = Boolean(window.__AGY_ZH_API__.isEnabled());
          return cachedZhEnabled;
        }
      } catch {}
      if (cachedZhEnabled !== null) return cachedZhEnabled;
      try {
        cachedZhEnabled = window.localStorage.getItem(ZH_ENABLED_KEY) !== '0';
      } catch {
        cachedZhEnabled = true;
      }
      return cachedZhEnabled;
    }

    function loadInitialDict() {
      let seeded = false;
      try {
        const preloaded = typeof __AGY_CMD_ZH_DICT__ !== 'undefined'
          ? __AGY_CMD_ZH_DICT__
          : (window.__AGY_CMD_ZH_DICT__ || null);
        if (preloaded && typeof preloaded === 'object') {
          setCommandZhMap(preloaded, true);
          seeded = true;
        }
      } catch {}

      if (!seeded) {
        try {
          const raw = window.localStorage.getItem(CMD_CACHE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              setCommandZhMap(parsed, true);
            }
          }
        } catch {
          // ignore invalid JSON or SecurityError
        }
      }

      callBackend('getCommandZhMap', {}).then(function (res) {
        if (res && res.ok) {
          setCommandZhMap(res, false);
          enhanceAll({ reason: 'dict-loaded' });
          scanNativePopovers({ reason: 'dict-loaded' });
        }
      }).catch(function () {});
    }

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;
      const host = document.head || document.documentElement;
      if (!host) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.setAttribute('data-agy-zh-skip', '1');
      style.textContent = [
        '[data-mention-menu],',
        '[data-chat-mention-menu],',
        '[data-testid="chat-mention-menu"] {',
        '  width: min(660px, 92vw) !important;',
        '  min-width: min(320px, 92vw) !important;',
        '  max-width: min(660px, 92vw) !important;',
        '  backdrop-filter: none !important;',
        '  -webkit-backdrop-filter: none !important;',
        '}',
        '[data-mention-menu] .overflow-y-auto,',
        '[data-chat-mention-menu] .overflow-y-auto,',
        '[data-testid="chat-mention-menu"] .overflow-y-auto {',
        '  max-height: 340px !important;',
        '  overflow-y: auto !important;',
        '  overflow-x: hidden !important;',
        '}',
        '[data-mention-menu] [role="option"],',
        '[data-chat-mention-menu] [role="option"],',
        '[data-testid="chat-mention-menu"] [role="option"],',
        '[data-mention-menu] [role="option"] > div,',
        '[data-chat-mention-menu] [role="option"] > div,',
        '[data-testid="chat-mention-menu"] [role="option"] > div {',
        '  display: flex !important;',
        '  flex-wrap: nowrap !important;',
        '  align-items: center !important;',
        '  gap: 8px !important;',
        '  min-width: 0 !important;',
        '}',
        '[data-mention-menu] [data-testid="menu-option-label"],',
        '[data-chat-mention-menu] [data-testid="menu-option-label"],',
        '[data-testid="chat-mention-menu"] [data-testid="menu-option-label"] {',
        '  order: 1 !important;',
        '  flex-shrink: 0 !important;',
        '  white-space: nowrap !important;',
        '}',
        '[data-mention-menu] [data-testid="menu-option-trailing-label"],',
        '[data-chat-mention-menu] [data-testid="menu-option-trailing-label"],',
        '[data-testid="chat-mention-menu"] [data-testid="menu-option-trailing-label"] {',
        '  order: 3 !important;',
        '  margin-left: auto !important;',
        '  flex-shrink: 0 !important;',
        '  white-space: nowrap !important;',
        '}',
        '[data-mention-menu] [data-testid="menu-option-description"],',
        '[data-chat-mention-menu] [data-testid="menu-option-description"],',
        '[data-testid="chat-mention-menu"] [data-testid="menu-option-description"],',
        '[data-mention-menu] [data-testid="menu-option-description"].truncate,',
        '[data-chat-mention-menu] [data-testid="menu-option-description"].truncate,',
        '[data-testid="chat-mention-menu"] [data-testid="menu-option-description"].truncate {',
        '  order: 2 !important;',
        '  flex: 1 1 auto !important;',
        '  min-width: 0 !important;',
        '  white-space: nowrap !important;',
        '  overflow: hidden !important;',
        '  text-overflow: ellipsis !important;',
        '  line-height: 1.4 !important;',
        '  margin-top: 0 !important;',
        '}',
        '[data-mention-menu] [data-testid="menu-option-description"][dir="rtl"],',
        '[data-chat-mention-menu] [data-testid="menu-option-description"][dir="rtl"],',
        '[data-testid="chat-mention-menu"] [data-testid="menu-option-description"][dir="rtl"] {',
        '  display: block !important;',
        '  direction: rtl !important;',
        '  text-align: left !important;',
        '  unicode-bidi: plaintext !important;',
        '  white-space: nowrap !important;',
        '  overflow: hidden !important;',
        '  text-overflow: ellipsis !important;',
        '}',
        '[data-mention-menu] [data-agy-filtered-out="1"],',
        '[data-chat-mention-menu] [data-agy-filtered-out="1"],',
        '[data-testid="chat-mention-menu"] [data-agy-filtered-out="1"] {',
        '  display: none !important;',
        '}',
        '[data-agy-menu-filter-bar="1"] {',
        '  display: flex !important;',
        '  flex-wrap: wrap !important;',
        '  align-items: center !important;',
        '  gap: 4px !important;',
        '  padding: 6px 8px !important;',
        '  border-bottom: 1px solid rgba(148, 163, 184, 0.2) !important;',
        '  background: rgba(24, 24, 27, 0.96) !important;',
        '}',
        '[data-agy-menu-filter-bar="1"] [data-agy-cat] {',
        '  appearance: none !important;',
        '  border: 1px solid rgba(148, 163, 184, 0.24) !important;',
        '  background: rgba(39, 39, 42, 0.72) !important;',
        '  color: #d4d4d8 !important;',
        '  border-radius: 999px !important;',
        '  padding: 2px 8px !important;',
        '  font-size: 11px !important;',
        '  line-height: 1.4 !important;',
        '  cursor: pointer !important;',
        '  white-space: nowrap !important;',
        '}',
        '[data-agy-menu-filter-bar="1"] [data-agy-cat][data-active="1"] {',
        '  background: rgba(37, 99, 235, 0.28) !important;',
        '  border-color: rgba(96, 165, 250, 0.75) !important;',
        '  color: #f8fafc !important;',
        '  font-weight: 600 !important;',
        '}',
        '#' + POPOVER_ID + ' {',
        '  display: none !important;',
        '}',
      ].join('\n');
      host.appendChild(style);
    }

    function scheduleTranslateFlush() {
      if (translateInFlight || flushTimer || pendingQueue.size === 0) return;
      flushTimer = setTimeout(flushTranslateQueue, FLUSH_DEBOUNCE_MS);
    }

    function flushTranslateQueue() {
      flushTimer = null;
      if (translateInFlight || pendingQueue.size === 0) return;
      const batch = [];
      const iter = pendingQueue.entries();
      let step = iter.next();
      while (!step.done && batch.length < BATCH_SIZE) {
        const entry = step.value;
        pendingQueue.delete(entry[0]);
        inFlightKeys.add(entry[0]);
        batch.push({ cacheKey: entry[0], item: entry[1] });
        step = iter.next();
      }
      if (batch.length === 0) return;

      translateInFlight = true;
      const payloadItems = batch.map((x) => x.item);
      const finish = function () {
        for (let i = 0; i < batch.length; i++) {
          inFlightKeys.delete(batch[i].cacheKey);
        }
        translateInFlight = false;
        if (pendingQueue.size > 0) {
          scheduleTranslateFlush();
        }
      };

      callBackend('translateCommandDescs', { items: payloadItems }).then(function (res) {
        try {
          if (res && res.ok && res.entries && typeof res.entries === 'object') {
            let updated = false;
            for (let i = 0; i < batch.length; i++) {
              const b = batch[i];
              const rawZh = res.entries[b.item.key] || res.entries[b.item.text];
              if (typeof rawZh === 'string' && !isPollutedCommandZhValue(rawZh)) {
                const zh = rawZh.trim();
                if (b.item.kind === 'at') {
                  cmdZhState.cache['at:' + b.item.text] = zh;
                } else {
                  const ck = String(b.item.key || '').replace(/^\/?(?:skill:)?/i, '').replace(/:$/, '');
                  if (ck) cmdZhState.cache[ck] = zh;
                  cmdZhState.cache[b.item.key] = zh;
                  if (ck && !cmdZhState.byName[ck]) {
                    cmdZhState.byName[ck] = {
                      zh,
                      en: b.item.text,
                      cat: resolveCategory(ck, 'slash', cmdZhState),
                    };
                  }
                }
                updated = true;
              } else {
                failedTranslateKeys.add(b.cacheKey);
              }
            }
            if (updated) {
              saveCmdCacheToStorage();
              enhanceAll({ reason: 'auto-translate' });
              scanNativePopovers({ reason: 'auto-translate' });
            }
          } else {
            for (let i = 0; i < batch.length; i++) {
              failedTranslateKeys.add(batch[i].cacheKey);
            }
          }
        } finally {
          finish();
        }
      }, function () {
        try {
          for (let i = 0; i < batch.length; i++) {
            failedTranslateKeys.add(batch[i].cacheKey);
          }
        } finally {
          finish();
        }
      });
    }

    function enqueueTranslation(key, text, kind, opts) {
      if (!readZhEnabled()) return;
      const modeKind = kind === 'at' ? 'at' : 'slash';
      const textTrimmed = String(text || '').trim();
      const cleanKey = modeKind === 'at'
        ? String(key || '').trim().replace(/^@/, '').replace(/:$/, '')
        : String(key || '').trim().replace(/^\/?(?:skill:)?/i, '').replace(/:$/, '');
      const cacheKey = modeKind === 'at' ? ('at:' + textTrimmed) : cleanKey;
      if (!cacheKey || failedTranslateKeys.has(cacheKey) || pendingQueue.has(cacheKey) || inFlightKeys.has(cacheKey)) return;
      if (pendingQueue.size >= PENDING_CAP) return;
      if (!isValidCommandDescInput(key, text, opts)) return;
      pendingQueue.set(cacheKey, {
        key: modeKind === 'at' ? cacheKey : String(key || text).trim(),
        text: textTrimmed,
        kind: modeKind,
      });
      scheduleTranslateFlush();
    }

    function getMenuState(menuEl) {
      let st = menuStateMap.get(menuEl);
      if (!st) {
        st = { activeCat: 'all', lastSig: '', lastOptsSig: '' };
        menuStateMap.set(menuEl, st);
      }
      return st;
    }

    function isOptionVisible(opt) {
      if (!opt || !opt.isConnected) return false;
      if (opt.hasAttribute('hidden')) return false;
      if (opt.getAttribute('data-agy-filtered-out') === '1') return false;
      if (opt.getAttribute('aria-hidden') === 'true') return false;
      return true;
    }

    function findScrollContainer(menuEl) {
      if (!menuEl || typeof menuEl.querySelector !== 'function') return null;
      const byClass = menuEl.querySelector('.overflow-y-auto');
      if (byClass) return byClass;
      const kids = menuEl.children || [];
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (ch.getAttribute && ch.getAttribute('data-agy-menu-filter-bar') === '1') continue;
        if (ch.querySelector && ch.querySelector('[role="option"]')) return ch;
      }
      return null;
    }

    function findActiveEditor() {
      try {
        const ae = document.activeElement;
        if (ae && ae !== document.body && ae !== document.documentElement) {
          if (ae.getAttribute && (ae.getAttribute('data-lexical-editor') === 'true' || ae.getAttribute('role') === 'textbox' || ae.isContentEditable)) {
            return ae;
          }
        }
        return document.querySelector('[data-lexical-editor="true"], [contenteditable="true"][role="textbox"]');
      } catch {
        return null;
      }
    }

    function syncActiveDescendant(targetOpt) {
      if (!targetOpt || !targetOpt.id) return;
      const ed = findActiveEditor();
      if (ed && typeof ed.setAttribute === 'function') {
        ed.setAttribute('aria-activedescendant', targetOpt.id);
      }
    }

    function updateFilterBarActivePill(bar, activeCat) {
      if (!bar || typeof bar.querySelectorAll !== 'function') return;
      const pills = bar.querySelectorAll('[data-agy-cat]');
      for (let i = 0; i < pills.length; i++) {
        const p = pills[i];
        const isActive = p.getAttribute('data-agy-cat') === activeCat;
        p.setAttribute('data-active', isActive ? '1' : '0');
        p.setAttribute('aria-selected', isActive ? 'true' : 'false');
      }
    }

    function applyCategoryFilter(menuEl) {
      if (!menuEl || !menuEl.isConnected) return;
      const st = getMenuState(menuEl);
      const options = Array.from(menuEl.querySelectorAll('[role="option"]'));
      const headers = Array.from(menuEl.querySelectorAll('[data-testid="menu-section-header"]'));
      const bar = Array.from(menuEl.children || []).find((ch) => ch.getAttribute && ch.getAttribute('data-agy-menu-filter-bar') === '1');

      if (st.activeCat !== 'all' && options.length > 0) {
        let matchCount = 0;
        for (let i = 0; i < options.length; i++) {
          if (options[i].getAttribute('data-agy-cat') === st.activeCat) matchCount++;
        }
        if (matchCount === 0) {
          st.activeCat = 'all';
          if (bar) updateFilterBarActivePill(bar, 'all');
        }
      }

      if (st.activeCat === 'all') {
        if (menuEl.getAttribute('data-agy-has-filter') !== '1') {
          return;
        }
        menuEl.setAttribute('data-agy-has-filter', '0');
        for (let i = 0; i < headers.length; i++) {
          if (headers[i].hasAttribute('data-agy-filtered-out')) headers[i].removeAttribute('data-agy-filtered-out');
          if (headers[i].hasAttribute('hidden')) headers[i].removeAttribute('hidden');
          headers[i].hidden = false;
        }
        let selected = null;
        for (let i = 0; i < options.length; i++) {
          const opt = options[i];
          if (opt.hasAttribute('data-agy-filtered-out')) opt.removeAttribute('data-agy-filtered-out');
          if (opt.hasAttribute('hidden')) opt.removeAttribute('hidden');
          opt.hidden = false;
          if (!selected && opt.getAttribute('aria-selected') === 'true') {
            selected = opt;
          }
        }
        if (!selected && options.length > 0) {
          options[0].setAttribute('aria-selected', 'true');
          syncActiveDescendant(options[0]);
        }
        return;
      }

      menuEl.setAttribute('data-agy-has-filter', '1');

      for (let i = 0; i < headers.length; i++) {
        headers[i].setAttribute('data-agy-filtered-out', '1');
        headers[i].setAttribute('hidden', '');
        headers[i].hidden = true;
      }

      const visible = [];
      let selectedVisible = null;
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        const match = opt.getAttribute('data-agy-cat') === st.activeCat;
        if (match) {
          opt.removeAttribute('data-agy-filtered-out');
          opt.removeAttribute('hidden');
          opt.hidden = false;
          visible.push(opt);
          if (!selectedVisible && opt.getAttribute('aria-selected') === 'true') {
            selectedVisible = opt;
          }
        } else {
          opt.setAttribute('data-agy-filtered-out', '1');
          opt.setAttribute('hidden', '');
          opt.hidden = true;
          if (opt.getAttribute('aria-selected') === 'true') {
            opt.setAttribute('aria-selected', 'false');
          }
        }
      }

      if (!selectedVisible && visible.length > 0) {
        visible[0].setAttribute('aria-selected', 'true');
        syncActiveDescendant(visible[0]);
        try {
          if (typeof visible[0].scrollIntoView === 'function') {
            visible[0].scrollIntoView({ block: 'nearest' });
          }
        } catch {}
      }
    }

    function ensureFilterBar(menuEl, scrollContainer, options, zhEnabled) {
      const st = getMenuState(menuEl);
      let bar = null;
      const directKids = menuEl.children || [];
      for (let i = 0; i < directKids.length; i++) {
        const ch = directKids[i];
        if (ch.getAttribute && ch.getAttribute('data-agy-menu-filter-bar') === '1') {
          if (!bar) bar = ch;
          else {
            try { ch.remove(); } catch {} // deduplicate stray bars safely
          }
        }
      }

      if (options.length === 0) {
        if (bar) {
          bar.setAttribute('hidden', '');
          bar.hidden = true;
        }
        return null;
      }

      if (!bar) {
        bar = document.createElement('div');
        bar.setAttribute('data-agy-menu-filter-bar', '1');
        bar.setAttribute('data-agy-zh-skip', '1');
        bar.setAttribute('role', 'tablist');
      } else {
        bar.removeAttribute('hidden');
        bar.hidden = false;
      }

      if (!bar.__agyBound) {
        bar.__agyBound = true;
        bar.addEventListener('pointerdown', function (e) {
          e.preventDefault();
        });
        bar.addEventListener('mousedown', function (e) {
          e.preventDefault();
        });
        bar.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          const btn = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-agy-cat]') : null;
          if (!btn) return;
          const catId = btn.getAttribute('data-agy-cat') || 'all';
          const curState = getMenuState(menuEl);
          curState.activeCat = catId;
          updateFilterBarActivePill(bar, catId);
          hideDetailPopover();
          enhancingSet.add(menuEl);
          try {
            applyCategoryFilter(menuEl);
          } finally {
            enhancingSet.delete(menuEl);
          }
        });
      }

      // Mount directly inside menuEl immediately before scrollContainer (only insert once to avoid fighting React Fiber children)
      let anchor = scrollContainer;
      while (anchor && anchor.parentNode !== menuEl) {
        anchor = anchor.parentNode;
      }
      if (anchor && anchor.parentNode === menuEl) {
        if (bar.parentNode !== menuEl) {
          try {
            menuEl.insertBefore(bar, anchor);
          } catch {}
        }
      } else if (bar.parentNode !== menuEl) {
        try {
          menuEl.insertBefore(bar, menuEl.firstChild || null);
        } catch {}
      }

      // Compute present category counts
      const counts = Object.create(null);
      for (let i = 0; i < options.length; i++) {
        const c = options[i].getAttribute('data-agy-cat') || 'other';
        counts[c] = (counts[c] || 0) + 1;
      }

      const orderedCats = [];
      const seenCat = new Set();
      for (let i = 0; i < cmdZhState.categories.length; i++) {
        const cid = cmdZhState.categories[i].id;
        if (counts[cid] > 0 && !seenCat.has(cid)) {
          seenCat.add(cid);
          orderedCats.push(cid);
        }
      }
      const extraKeys = Object.keys(counts);
      for (let i = 0; i < extraKeys.length; i++) {
        if (!seenCat.has(extraKeys[i])) {
          seenCat.add(extraKeys[i]);
          orderedCats.push(extraKeys[i]);
        }
      }

      if (st.activeCat !== 'all' && !counts[st.activeCat]) {
        st.activeCat = 'all';
      }

      const sig = [
        zhEnabled ? '1' : '0',
        String(options.length),
        orderedCats.map((cid) => cid + ':' + counts[cid]).join(','),
      ].join('|');

      if (st.lastSig !== sig) {
        st.lastSig = sig;
        bar.textContent = '';

        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.setAttribute('role', 'tab');
        allBtn.setAttribute('data-agy-zh-skip', '1');
        allBtn.setAttribute('data-agy-cat', 'all');
        allBtn.setAttribute('data-active', st.activeCat === 'all' ? '1' : '0');
        allBtn.setAttribute('aria-selected', st.activeCat === 'all' ? 'true' : 'false');
        allBtn.textContent = (zhEnabled ? '全部' : 'All') + ' (' + options.length + ')';
        bar.appendChild(allBtn);

        for (let i = 0; i < orderedCats.length; i++) {
          const cid = orderedCats[i];
          const meta = getCategoryMeta(cid);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('role', 'tab');
          btn.setAttribute('data-agy-zh-skip', '1');
          btn.setAttribute('data-agy-cat', cid);
          const isAct = st.activeCat === cid;
          btn.setAttribute('data-active', isAct ? '1' : '0');
          btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
          btn.textContent = (zhEnabled ? meta.label : meta.en) + ' (' + counts[cid] + ')';
          bar.appendChild(btn);
        }
      } else {
        updateFilterBarActivePill(bar, st.activeCat);
      }

      return bar;
    }

    function updateOptionCategoryBadge(_opt, rowHost) {
      // 不向 React 管理的 [role="option"] 内部插节点，防止 reconcile 冲突及卡死，同时保持 T3 单行清爽外观
      if (!rowHost || typeof rowHost.querySelector !== 'function') return;
      try {
        const existing = rowHost.querySelector('[data-agy-cat-badge="1"]');
        if (existing) existing.remove();
      } catch {}
    }

    function buildSectionMap(scrollContainer) {
      const map = new WeakMap();
      if (!scrollContainer || !scrollContainer.children) return map;
      let curSection = '';
      const kids = scrollContainer.children;
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (ch.getAttribute && ch.getAttribute('data-testid') === 'menu-section-header') {
          curSection = (ch.textContent || '').trim();
        } else if (curSection) {
          map.set(ch, curSection);
        }
      }
      return map;
    }

    function findPrecedingSectionText(opt, sectionMap) {
      if (sectionMap && sectionMap.has(opt)) return sectionMap.get(opt);
      return '';
    }

    function computeOptionsSignature(options, zhEnabled) {
      const len = options.length;
      if (len === 0) return (zhEnabled ? '1' : '0') + '|0';
      const first = options[0];
      const last = options[len - 1];
      const fLbl = first.querySelector && first.querySelector('[data-testid="menu-option-label"]');
      const lLbl = last.querySelector && last.querySelector('[data-testid="menu-option-label"]');
      const fDesc = first.querySelector && first.querySelector('[data-testid="menu-option-description"]');
      const lDesc = last.querySelector && last.querySelector('[data-testid="menu-option-description"]');
      return [
        zhEnabled ? '1' : '0',
        String(len),
        fLbl ? fLbl.textContent : '',
        fDesc ? fDesc.textContent : '',
        lLbl ? lLbl.textContent : '',
        lDesc ? lDesc.textContent : '',
      ].join('\u0001');
    }

    function isMentionEnhanceEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function') return Boolean(wp.isEnabled('mentionMenu'));
      } catch {}
      return true;
    }

    function enhanceMenu(menuEl, opts) {
      if (!menuEl || menuEl.nodeType !== 1 || !menuEl.isConnected) return;
      if (!isMentionEnhanceEnabled()) {
        try {
          const bars = menuEl.querySelectorAll('[data-agy-menu-filter-bar="1"]');
          for (let i = 0; i < bars.length; i++) {
            if (bars[i].parentNode) bars[i].parentNode.removeChild(bars[i]);
          }
          const filtered = menuEl.querySelectorAll('[data-agy-filtered-out="1"]');
          for (let i = 0; i < filtered.length; i++) {
            filtered[i].removeAttribute('data-agy-filtered-out');
            if (filtered[i].hasAttribute('hidden')) filtered[i].removeAttribute('hidden');
            filtered[i].hidden = false;
          }
          menuEl.removeAttribute('data-agy-has-filter');
          hideDetailPopover();
        } catch {}
        return;
      }
      if (enhancingSet.has(menuEl)) return;

      enhancingSet.add(menuEl);
      try {
        injectStyles();

        const zhEnabled = (opts && typeof opts.enabled === 'boolean') ? opts.enabled : readZhEnabled();
        if (opts && typeof opts.enabled === 'boolean') {
          cachedZhEnabled = opts.enabled;
        }

        const options = Array.from(menuEl.querySelectorAll('[role="option"]'));
        const st = getMenuState(menuEl);
        const optsSig = computeOptionsSignature(options, zhEnabled);
        if (opts && opts.reason === 'scheduled' && st.lastOptsSig === optsSig && options.length > 0) {
          return;
        }
        st.lastOptsSig = optsSig;

        const scrollContainer = findScrollContainer(menuEl);
        const sectionMap = buildSectionMap(scrollContainer);
        const kind = detectMenuKind(menuEl, options);
        if (menuEl.getAttribute('data-agy-menu-kind') !== kind) {
          menuEl.setAttribute('data-agy-menu-kind', kind);
        }

        for (let i = 0; i < options.length; i++) {
          const opt = options[i];
          const labelEl = opt.querySelector('[data-testid="menu-option-label"]');
          const descEl = opt.querySelector('[data-testid="menu-option-description"]');
          const trailEl = opt.querySelector('[data-testid="menu-option-trailing-label"]');
          const rowHost = (labelEl && labelEl.parentElement) || (descEl && descEl.parentElement) || opt.firstElementChild || opt;

          // NEVER modify [data-testid="menu-option-label"]
          const label = labelEl ? (labelEl.textContent || '').trim() : '';
          let trailing = '';

          if (trailEl) {
            const curTrail = trailEl.textContent || '';
            let origTrail;
            if (!origTrailMap.has(trailEl) || (lastTrailMap.has(trailEl) && curTrail !== lastTrailMap.get(trailEl))) {
              origTrail = curTrail;
              origTrailMap.set(trailEl, origTrail);
            } else {
              origTrail = origTrailMap.get(trailEl);
            }
            trailing = origTrail.trim();
            if (kind === 'at' && trailing) {
              const trailHit = findInDictSection(cmdZhState.atMentions, [trailing]);
              const targetTrail = (zhEnabled && trailHit && trailHit.zh) ? trailHit.zh : origTrail;
              if (zhEnabled && targetTrail !== origTrail) {
                setElementTextReactSafe(trailEl, targetTrail);
              } else {
                restoreElementTextReactSafe(trailEl, origTrail);
              }
              lastTrailMap.set(trailEl, targetTrail);
            } else if (!zhEnabled) {
              restoreElementTextReactSafe(trailEl, origTrail);
              lastTrailMap.set(trailEl, origTrail);
            }
          }

          let origDesc = '';
          let dirAttr = '';
          let isPath = false;
          let entry = null;

          if (descEl) {
            dirAttr = descEl.getAttribute('dir') || '';
            const curText = descEl.textContent || '';
            const prevRendered = lastRenderedMap.get(descEl);
            const prevLabel = lastDescLabelMap.get(descEl);
            const isPartialReactUpdateOverZh = Boolean(
              origDescMap.has(descEl) &&
              prevLabel === label &&
              prevRendered &&
              /^[\u4e00-\u9fff]/.test(prevRendered) &&
              curText.startsWith(prevRendered)
            );
            if (!origDescMap.has(descEl) || (curText !== prevRendered && !isPartialReactUpdateOverZh)) {
              origDesc = curText;
              origDescMap.set(descEl, origDesc);
              lastDescLabelMap.set(descEl, label);
              if (descEl.getAttribute('data-agy-orig-desc') !== origDesc) {
                descEl.setAttribute('data-agy-orig-desc', origDesc);
              }
            } else {
              origDesc = origDescMap.get(descEl) || '';
            }

            const isRtl = dirAttr === 'rtl';
            isPath = kind === 'at' && (isRtl || isPathLikeText(origDesc));
            if (descEl.hasAttribute('data-agy-saved-title')) {
              descEl.removeAttribute('data-agy-saved-title');
            }
            if (descEl.title) {
              descEl.title = '';
            }
            if (isRtl || isPath) {
              restoreElementTextReactSafe(descEl, origDesc);
              lastRenderedMap.set(descEl, origDesc);
            } else if (origDesc.trim()) {
              entry = lookupBilingualEntry(label, origDesc, kind, { dir: dirAttr });
              const targetText = zhEnabled
                ? buildBilingualDescription(entry.zh, origDesc, true)
                : origDesc;
              if (zhEnabled && targetText !== origDesc) {
                setElementTextReactSafe(descEl, targetText);
              } else {
                restoreElementTextReactSafe(descEl, origDesc);
              }
              lastRenderedMap.set(descEl, targetText);
              if (zhEnabled && !entry.zh && entry.shouldTranslate) {
                enqueueTranslation(label || origDesc, origDesc, kind, { dir: dirAttr, isPath });
              }
            } else {
              lastRenderedMap.set(descEl, origDesc);
            }
          }

          const sectionText = findPrecedingSectionText(opt, sectionMap);
          const catId = classifyMenuItem(label, origDesc, kind, {
            dir: dirAttr,
            isPath,
            trailing,
            section: sectionText,
            entryCat: entry && entry.cat,
          });
          if (opt.getAttribute('data-agy-cat') !== catId) {
            opt.setAttribute('data-agy-cat', catId);
          }
          const optInfo = {
            label,
            zh: (entry && entry.zh) || '',
            detail: (entry && entry.detail) || '',
            en: origDesc,
            catId,
            kind,
          };
          optionDetailMap.set(opt, optInfo);
          updateOptionCategoryBadge(opt, rowHost);
        }

        ensureFilterBar(menuEl, scrollContainer, options, zhEnabled);
        applyCategoryFilter(menuEl);
        bindMenuHoverAndVisibility(menuEl);
        rebuildActiveMenuSnapshot();
        hideDetailPopover();
        st.lastOptsSig = computeOptionsSignature(options, zhEnabled);
      } catch {
        // swallow unexpected DOM reconciliation race to never crash host React app
      } finally {
        try {
          if (menuObserver && typeof menuObserver.takeRecords === 'function') {
            menuObserver.takeRecords();
          }
        } catch {}
        enhancingSet.delete(menuEl);
      }
      scheduleScanNativePopovers(false);
    }

    function enhanceAll(opts) {
      const menus = document.querySelectorAll(MENU_SELECTOR);
      for (let i = 0; i < menus.length; i++) {
        enhanceMenu(menus[i], opts);
      }
    }

    function scheduleEnhance(menuEl) {
      if (menuEl && menuEl.nodeType === 1) {
        scheduledMenus.add(menuEl);
      }
      if (enhanceTimerId !== null) return;
      const runBatch = function () {
        enhanceTimerId = null;
        const list = Array.from(scheduledMenus);
        scheduledMenus.clear();
        if (list.length === 0) {
          enhanceAll({ reason: 'scheduled' });
          return;
        }
        for (let i = 0; i < list.length; i++) {
          if (list[i] && list[i].isConnected) {
            enhanceMenu(list[i], { reason: 'scheduled' });
          }
        }
      };
      enhanceTimerId = setTimeout(runBatch, 60);
    }

    function setZhEnabled(boolVal) {
      cachedZhEnabled = Boolean(boolVal);
      enhanceAll({ enabled: cachedZhEnabled, reason: 'setZhEnabled' });
      scanNativePopovers({ enabled: cachedZhEnabled, reason: 'setZhEnabled' });
      return cachedZhEnabled;
    }

    function isInsideFilterBarOrStyle(node) {
      let cur = node && node.nodeType === 1 ? node : (node && node.parentElement);
      let depth = 0;
      while (cur && depth < 16) {
        if (cur.id === STYLE_ID || cur.id === POPOVER_ID) return true;
        if (cur.getAttribute && (cur.getAttribute('data-agy-menu-filter-bar') === '1' || cur.getAttribute('data-agy-cat-badge') === '1')) {
          return true;
        }
        cur = cur.parentElement;
        depth++;
      }
      return false;
    }

    function hasAnyVisibleMenu() {
      const menus = document.querySelectorAll(MENU_SELECTOR);
      for (let i = 0; i < menus.length; i++) {
        if (menus[i] && menus[i].isConnected && isElementVisible(menus[i])) {
          return true;
        }
      }
      return false;
    }

    function findMenuRootFromNode(node) {
      let cur = node && node.nodeType === 1 ? node : (node && node.parentElement);
      let depth = 0;
      while (cur && depth < 64) {
        if (cur.matches && cur.matches(MENU_SELECTOR)) return cur;
        cur = cur.parentElement;
        depth++;
      }
      return null;
    }

    function isElementVisible(el) {
      let cur = el;
      let depth = 0;
      while (cur && cur.nodeType === 1 && depth < 32) {
        if (cur.hidden === true || (typeof cur.hasAttribute === 'function' && cur.hasAttribute('hidden'))) {
          return false;
        }
        if (typeof cur.getAttribute === 'function' && cur.getAttribute('aria-hidden') === 'true') {
          return false;
        }
        try {
          if (typeof window.getComputedStyle === 'function') {
            const cs = window.getComputedStyle(cur);
            if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) {
              return false;
            }
          }
        } catch {}
        cur = cur.parentElement;
        depth++;
      }
      return true;
    }

    const SKIP_POPOVER_TAGS = new Set([
      'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT',
      'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'SVG', 'PATH',
      'MATH', 'CANVAS', 'IFRAME', 'WEBVIEW', 'OBJECT', 'EMBED',
    ]);
    const SKIP_POPOVER_CLASS_RE = /\b(monaco-editor|view-lines|xterm|cm-editor|cm-content|katex|hljs|shiki|CodeMirror|ProseMirror|lexical-editor|composer-tiptap|chat-markdown|chat-markdown-codeblock|markdown-body|diff-line|code-block|material-symbols|material-icons|google-symbols|codicon)\b/i;

    function rebuildActiveMenuSnapshot() {
      const byDesc = new Map();
      const byLabel = new Map();
      let hasMenu = false;
      const menus = document.querySelectorAll(MENU_SELECTOR);
      for (let i = 0; i < menus.length; i++) {
        const m = menus[i];
        if (!m || !m.isConnected || !isElementVisible(m)) continue;
        hasMenu = true;
        const opts = m.querySelectorAll('[role="option"]');
        for (let j = 0; j < opts.length; j++) {
          const opt = opts[j];
          const info = optionDetailMap.get(opt);
          if (!info) continue;
          if (info.label) {
            const cleanLbl = info.label.replace(/^\/?(?:skill:)?/i, '').replace(/^@/, '').replace(/:$/, '').trim().toLowerCase();
            if (cleanLbl && info.zh) byLabel.set(cleanLbl, info);
          }
          if (info.en && info.zh) {
            const enLow = normalizeEnForLookup(info.en);
            if (enLow) byDesc.set(enLow, info);
            const enStripped = stripEnPrefixTags(enLow);
            if (enStripped) byDesc.set(enStripped, info);
          }
        }
      }
      activeMenuSnapshot = { hasMenu, byDesc, byLabel };
      return activeMenuSnapshot;
    }

    const UNSAFE_POPOVER_ROLES = new Set([
      'menu',
      'menubar',
      'menuitem',
      'menuitemcheckbox',
      'menuitemradio',
      'dialog',
      'alertdialog',
    ]);
    const UNSAFE_POPOVER_ROLE_SELECTOR =
      '[role="menu"], [role="menubar"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="dialog"], [role="alertdialog"]';

    function isUnsafeElementForNativePopover(el) {
      if (!el || el.nodeType !== 1) return true;
      if (el.id === POPOVER_ID || el.id === STYLE_ID) return true;
      if (SKIP_POPOVER_TAGS.has(el.tagName)) return true;
      if (el.isContentEditable) return true;
      const role = el.getAttribute && el.getAttribute('role');
      if (role && UNSAFE_POPOVER_ROLES.has(role)) return true;
      if (el.querySelector && el.querySelector(UNSAFE_POPOVER_ROLE_SELECTOR)) return true;
      const ce = el.getAttribute && el.getAttribute('contenteditable');
      if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
      if (el.getAttribute && el.getAttribute('data-lexical-editor') === 'true') return true;
      const cls = typeof el.className === 'string' ? el.className : '';
      if (cls && SKIP_POPOVER_CLASS_RE.test(cls)) return true;
      return false;
    }

    function isProtectedMenuSubtree(el) {
      if (!el || el.nodeType !== 1 || !el.getAttribute) return false;
      if (el.getAttribute('role') === 'option') return true;
      if (el.getAttribute('data-agy-menu-filter-bar') === '1') return true;
      const tid = el.getAttribute('data-testid');
      if (
        tid === 'menu-option-label' ||
        tid === 'menu-option-description' ||
        tid === 'menu-option-trailing-label' ||
        tid === 'mention-menu-footer' ||
        tid === 'menu-section-header'
      ) {
        return true;
      }
      const cls = typeof el.className === 'string' ? el.className : '';
      if (cls && /\boverflow-y-auto\b/.test(cls)) return true;
      return false;
    }

    function collectPopTextNodes(popEl) {
      const textNodes = [];
      const stack = [popEl];
      while (stack.length > 0) {
        const cur = stack.pop();
        if (!cur) continue;
        if (cur.nodeType === 3) {
          textNodes.push(cur);
          continue;
        }
        if (cur.nodeType !== 1) continue;
        if (cur !== popEl) {
          if (isUnsafeElementForNativePopover(cur)) continue;
          if (isProtectedMenuSubtree(cur)) continue;
          if (cur.getAttribute && cur.getAttribute('data-agy-zh-skip') === '1' && cur.getAttribute('data-agy-native-tip-zh') !== '1') {
            continue;
          }
        }
        const kids = cur.childNodes;
        if (kids && kids.length > 0) {
          for (let i = kids.length - 1; i >= 0; i--) {
            stack.push(kids[i]);
          }
        }
      }
      return textNodes;
    }

    function inferPopoverContextLabel(popEl, textNodes) {
      if (popEl && textNodes) {
        for (let i = 0; i < textNodes.length && i < 12; i++) {
          const val = String(textNodes[i].nodeValue || '').trim();
          if (!val || val.length > 80 || /\s{2,}/.test(val)) continue;
          const clean = val.replace(/^\/?(?:skill:)?/i, '').replace(/^@/, '').replace(/:$/, '').trim();
          if (!clean) continue;
          const lower = clean.toLowerCase();
          const alias = SLASH_ALIASES[lower] || '';
          if (
            findInDictSection(cmdZhState.builtin, [val, clean, alias]) ||
            findInDictSection(curatedByName, [val, clean, lower, alias]) ||
            (activeMenuSnapshot.byLabel && activeMenuSnapshot.byLabel.has(lower))
          ) {
            return clean;
          }
        }
      }

      if (currentHoveredOpt && currentHoveredOpt.isConnected && isOptionVisible(currentHoveredOpt)) {
        const lblEl = currentHoveredOpt.querySelector && currentHoveredOpt.querySelector('[data-testid="menu-option-label"]');
        const lbl = lblEl ? (lblEl.textContent || '').trim() : '';
        if (lbl) return lbl;
      }

      const menus = document.querySelectorAll(MENU_SELECTOR);
      for (let i = menus.length - 1; i >= 0; i--) {
        const m = menus[i];
        if (!m || !m.isConnected || !isElementVisible(m)) continue;
        const sel = m.querySelector('[role="option"][aria-selected="true"]');
        if (sel && isOptionVisible(sel)) {
          const lblEl = sel.querySelector('[data-testid="menu-option-label"]');
          const lbl = lblEl ? (lblEl.textContent || '').trim() : '';
          if (lbl) return lbl;
        }
      }
      return '';
    }

    function restoreWhiteSpaceForParent(parentEl) {
      if (!parentEl || !nativeOrigWhiteSpaceMap.has(parentEl)) return;
      const origWs = nativeOrigWhiteSpaceMap.get(parentEl);
      nativeOrigWhiteSpaceMap.delete(parentEl);
      try {
        if (parentEl.style && parentEl.style.whiteSpace === 'pre-line') {
          parentEl.style.whiteSpace = origWs;
        }
      } catch {}
    }

    translateNativePopover = function translateNativePopoverImpl(popEl, opts) {
      if (!popEl || popEl.nodeType !== 1 || !popEl.isConnected) return false;
      if (isUnsafeElementForNativePopover(popEl)) return false;
      if (translatingPopups.has(popEl)) return false;

      let ancestor = popEl.parentElement;
      let depth = 0;
      while (ancestor && depth < 16) {
        if (isUnsafeElementForNativePopover(ancestor)) return false;
        ancestor = ancestor.parentElement;
        depth++;
      }

      const fullText = (popEl.textContent || '').trim();
      if (!fullText || fullText.length > 3500) return false;
      if (popEl.childElementCount > 60) return false;

      const zhEnabled = (opts && typeof opts.enabled === 'boolean') ? opts.enabled : readZhEnabled();
      let changed = false;

      translatingPopups.add(popEl);
      try {
        const textNodes = collectPopTextNodes(popEl);
        if (!zhEnabled) {
          for (let i = 0; i < textNodes.length; i++) {
            const tn = textNodes[i];
            if (nativeOrigTextMap.has(tn)) {
              const origVal = nativeOrigTextMap.get(tn);
              if (tn.nodeValue !== origVal) {
                tn.nodeValue = origVal;
                changed = true;
              }
              nativeLastTextMap.set(tn, origVal);
              restoreWhiteSpaceForParent(tn.parentElement);
            }
          }
          if (popEl.getAttribute('data-agy-native-tip-zh') === '1') {
            popEl.removeAttribute('data-agy-native-tip-zh');
          }
          return changed;
        }

        const menuSnap = rebuildActiveMenuSnapshot();
        const ctxLabel = inferPopoverContextLabel(popEl, textNodes);
        let matchedAny = false;

        for (let i = 0; i < textNodes.length; i++) {
          const tn = textNodes[i];
          const curVal = tn.nodeValue || '';
          if (!curVal || !curVal.trim()) continue;

          let origVal;
          if (!nativeOrigTextMap.has(tn) || (nativeLastTextMap.has(tn) && curVal !== nativeLastTextMap.get(tn))) {
            origVal = curVal;
            nativeOrigTextMap.set(tn, origVal);
          } else {
            origVal = nativeOrigTextMap.get(tn) || '';
          }

          if (!origVal.trim()) continue;
          const hit = lookupNativePopoverText(origVal, ctxLabel, menuSnap);
          if (hit && hit.text) {
            matchedAny = true;
            const idx = origVal.indexOf(origVal.trim());
            const lead = idx >= 0 ? origVal.slice(0, idx) : '';
            const trail = idx >= 0 ? origVal.slice(idx + origVal.trim().length) : '';
            const targetVal = lead + hit.text + trail;
            if (tn.nodeValue !== targetVal) {
              tn.nodeValue = targetVal;
              changed = true;
            }
            nativeLastTextMap.set(tn, targetVal);
            if (hit.text.indexOf('\n') !== -1 && tn.parentElement) {
              const parentEl = tn.parentElement;
              try {
                if (parentEl.style && parentEl.style.whiteSpace !== 'pre-line' && parentEl.style.whiteSpace !== 'pre-wrap') {
                  if (!nativeOrigWhiteSpaceMap.has(parentEl)) {
                    nativeOrigWhiteSpaceMap.set(parentEl, parentEl.style.whiteSpace || '');
                  }
                  parentEl.style.whiteSpace = 'pre-line';
                }
              } catch {}
            }
          } else {
            if (hit && hit.shouldTranslate) {
              enqueueTranslation(hit.cacheKey || ctxLabel || origVal, hit.en, 'slash', {});
            }
            nativeLastTextMap.set(tn, curVal);
          }
        }
        if (matchedAny) {
          if (popEl.getAttribute('data-agy-native-tip-zh') !== '1') {
            popEl.setAttribute('data-agy-native-tip-zh', '1');
          }
        } else if (popEl.getAttribute('data-agy-native-tip-zh') === '1') {
          popEl.removeAttribute('data-agy-native-tip-zh');
        }
      } finally {
        try {
          if (menuObserver && typeof menuObserver.takeRecords === 'function') {
            menuObserver.takeRecords();
          }
        } catch {}
        translatingPopups.delete(popEl);
      }

      return changed;
    };

    function isStandaloneCompactPopover(el) {
      if (!el || el.nodeType !== 1 || !el.isConnected) return false;
      if (isUnsafeElementForNativePopover(el)) return false;
      if (el.matches && el.matches(MENU_SELECTOR)) return false;
      if (findMenuRootFromNode(el)) return false;
      if (!isElementVisible(el)) return false;
      const len = (el.textContent || '').trim().length;
      if (len < 8 || len > 2500) return false;
      if (el.childElementCount > 60) return false;
      try {
        if (typeof window.getComputedStyle === 'function') {
          const cs = window.getComputedStyle(el);
          if (cs) {
            if (cs.position === 'fixed' || cs.position === 'absolute') return true;
            const zi = parseInt(cs.zIndex, 10);
            if (Number.isFinite(zi) && zi >= 20) return true;
          }
        }
      } catch {}
      if (el.getAttribute && (el.getAttribute('role') === 'tooltip' || el.hasAttribute('data-side') || el.hasAttribute('data-radix-popper-content-wrapper'))) {
        return true;
      }
      return false;
    }

    scanNativePopovers = function scanNativePopoversImpl(opts) {
      let translatedCount = 0;
      try {
        const seen = new Set();

        const bySelector = document.querySelectorAll(NATIVE_POPOVER_SELECTOR);
        for (let i = 0; i < bySelector.length; i++) {
          const el = bySelector[i];
          if (!el || seen.has(el) || !el.isConnected) continue;
          seen.add(el);
          if (isElementVisible(el)) {
            if (translateNativePopover(el, opts)) translatedCount++;
          }
        }

        // 菜单内部若挂载了除列表/筛选条/页脚外的原生预览区块，也同步扫描
        const menus = document.querySelectorAll(MENU_SELECTOR);
        for (let i = 0; i < menus.length; i++) {
          const m = menus[i];
          if (!m || !m.isConnected || !isElementVisible(m)) continue;
          const kids = m.children || [];
          for (let k = 0; k < kids.length; k++) {
            const ch = kids[k];
            if (!ch || seen.has(ch) || isProtectedMenuSubtree(ch)) continue;
            if (ch.querySelector && ch.querySelector('[role="option"]')) continue;
            seen.add(ch);
            if (isElementVisible(ch) && translateNativePopover(ch, opts)) {
              translatedCount++;
            }
          }
        }

        for (const extra of Array.from(extraCandidatePopovers)) {
          if (!extra || !extra.isConnected) {
            extraCandidatePopovers.delete(extra);
            continue;
          }
          if (seen.has(extra)) continue;
          seen.add(extra);
          if (isElementVisible(extra) && translateNativePopover(extra, opts)) {
            translatedCount++;
          }
        }
      } catch {}

      return translatedCount;
    };

    function scheduleScanNativePopovers(withFollowup) {
      if (nativeScanTimer === null) {
        nativeScanTimer = setTimeout(function () {
          nativeScanTimer = null;
          scanNativePopovers({ reason: 'scheduled' });
        }, 35);
      }
      if (withFollowup) {
        if (nativeFollowupTimer !== null) {
          clearTimeout(nativeFollowupTimer);
        }
        nativeFollowupTimer = setTimeout(function () {
          nativeFollowupTimer = null;
          scanNativePopovers({ reason: 'followup' });
        }, 180);
      }
    }

    function bindMenuHoverAndVisibility(menuEl) {
      if (!menuEl || menuEl.__agyHoverBound) return;
      menuEl.__agyHoverBound = true;

      const onEnter = function (e) {
        const target = e && e.target;
        const opt = target && typeof target.closest === 'function' ? target.closest('[role="option"]') : null;
        if (!opt || !menuEl.contains(opt) || !isOptionVisible(opt)) return;
        currentHoveredOpt = opt;
        scheduleScanNativePopovers(true);
      };

      const onLeave = function (e) {
        const target = e && e.target;
        if (!target || (target.getAttribute && target.getAttribute('role') !== 'option')) return;
        const rel = e && e.relatedTarget;
        if (rel && (target === rel || (typeof target.contains === 'function' && target.contains(rel)))) {
          return;
        }
        if (currentHoveredOpt === target) {
          currentHoveredOpt = null;
        }
      };

      menuEl.addEventListener('pointerenter', onEnter, true);
      menuEl.addEventListener('mouseenter', onEnter, true);
      menuEl.addEventListener('pointerleave', onLeave, true);
      menuEl.addEventListener('mouseleave', onLeave, true);
    }

    function handleMenuKeyDown(e) {
      try {
        if (!e || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter' && e.key !== 'Tab')) return;
        const menus = document.querySelectorAll(MENU_SELECTOR);
        if (!menus || menus.length === 0) return;

        let activeMenu = null;
        for (let i = menus.length - 1; i >= 0; i--) {
          if (menus[i] && menus[i].isConnected && isElementVisible(menus[i])) {
            activeMenu = menus[i];
            break;
          }
        }
        if (!activeMenu) return;

        const st = getMenuState(activeMenu);
        if (!st || st.activeCat === 'all') {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            scheduleScanNativePopovers(true);
          }
          return;
        }

        const allOpts = Array.from(activeMenu.querySelectorAll('[role="option"]'));
        const visibleOpts = allOpts.filter(isOptionVisible);
        if (visibleOpts.length === 0) return;

        const curIdx = visibleOpts.findIndex((o) => o.getAttribute('aria-selected') === 'true');

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          const delta = e.key === 'ArrowDown' ? 1 : -1;
          const nextIdx = curIdx >= 0
            ? (curIdx + delta + visibleOpts.length) % visibleOpts.length
            : (delta > 0 ? 0 : visibleOpts.length - 1);

          enhancingSet.add(activeMenu);
          try {
            for (let i = 0; i < allOpts.length; i++) {
              allOpts[i].setAttribute('aria-selected', 'false');
            }
            const target = visibleOpts[nextIdx];
            target.setAttribute('aria-selected', 'true');
            syncActiveDescendant(target);
            try {
              if (typeof target.scrollIntoView === 'function') {
                target.scrollIntoView({ block: 'nearest' });
              }
            } catch {}
          } finally {
            enhancingSet.delete(activeMenu);
          }
          scheduleScanNativePopovers(true);
          return;
        }

        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          e.stopPropagation();
          const target = curIdx >= 0 ? visibleOpts[curIdx] : visibleOpts[0];
          if (target) {
            if (typeof target.click === 'function') {
              target.click();
            } else if (typeof MouseEvent === 'function') {
              target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            }
          }
        }
      } catch {}
    }

    function findNativePopoverOwner(node) {
      let cur = node && node.nodeType === 1 ? node : (node && node.parentElement);
      let depth = 0;
      while (cur && depth < 16) {
        if (cur.matches && cur.matches(NATIVE_POPOVER_SELECTOR)) return cur;
        cur = cur.parentElement;
        depth++;
      }
      return null;
    }

    function cleanupStaleNativePopoverTags() {
      try {
        const tagged = document.querySelectorAll('[data-agy-native-tip-zh="1"]');
        for (let i = 0; i < tagged.length; i++) {
          const el = tagged[i];
          if (!el || el.nodeType !== 1) continue;
          if (isUnsafeElementForNativePopover(el)) {
            el.removeAttribute('data-agy-native-tip-zh');
            continue;
          }
          // 若当前仍挂载着误标的普通提示气泡，移除后交由 scanNativePopovers 仅对命中的技能卡重新打标
          el.removeAttribute('data-agy-native-tip-zh');
        }
      } catch {}
    }

    function startEnhancer() {
      installReactDomCrashShield();
      injectStyles();
      hideDetailPopover();
      loadInitialDict();
      cleanupStaleNativePopoverTags();
      enhanceAll({ reason: 'boot' });
      scanNativePopovers({ reason: 'boot' });

      if (typeof MutationObserver === 'function') {
        menuObserver = new MutationObserver(function (mutations) {
          try {
            const menuVisible = hasAnyVisibleMenu();
            let sawPopoverMutation = false;

            for (let i = 0; i < mutations.length; i++) {
              const m = mutations[i];
              if (isInsideFilterBarOrStyle(m.target)) continue;
              const ownerMenu = findMenuRootFromNode(m.target);
              if (ownerMenu) {
                if (!enhancingSet.has(ownerMenu)) {
                  scheduleEnhance(ownerMenu);
                }
                const ownerPop = findNativePopoverOwner(m.target);
                if (ownerPop && ownerPop !== ownerMenu && !translatingPopups.has(ownerPop)) {
                  sawPopoverMutation = true;
                }
                continue;
              }

              const targetPop = findNativePopoverOwner(m.target);
              if (targetPop && !translatingPopups.has(targetPop)) {
                sawPopoverMutation = true;
              }

              if (m.type === 'childList') {
                for (let j = 0; j < m.addedNodes.length; j++) {
                  const added = m.addedNodes[j];
                  if (!added || added.nodeType !== 1 || isInsideFilterBarOrStyle(added)) continue;
                  const directMenu = findMenuRootFromNode(added);
                  if (directMenu) {
                    scheduleEnhance(directMenu);
                  } else if (typeof added.querySelectorAll === 'function') {
                    const nested = added.querySelectorAll(MENU_SELECTOR);
                    for (let k = 0; k < nested.length; k++) {
                      scheduleEnhance(nested[k]);
                    }
                  }

                  if ((added.matches && added.matches(NATIVE_POPOVER_SELECTOR)) || (added.querySelector && added.querySelector(NATIVE_POPOVER_SELECTOR))) {
                    sawPopoverMutation = true;
                  } else if (menuVisible && isStandaloneCompactPopover(added)) {
                    extraCandidatePopovers.add(added);
                    sawPopoverMutation = true;
                  }
                }
              }
            }

            if (sawPopoverMutation) {
              scheduleScanNativePopovers(false);
            }
          } catch {}
        });
        menuObserver.observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      }

      if (!window.__AGY_MENU_KEYBOUND__) {
        window.__AGY_MENU_KEYBOUND__ = true;
        document.addEventListener('keydown', handleMenuKeyDown, true);
      }

      if (!window.__AGY_MENU_STORAGEBOUND__) {
        window.__AGY_MENU_STORAGEBOUND__ = true;
        try {
          window.addEventListener('storage', handleStorageChange);
        } catch {}
      }
    }

    function handleStorageChange(ev) {
      if (!ev || ev.key === ZH_ENABLED_KEY) {
        cachedZhEnabled = null;
        const en = readZhEnabled();
        enhanceAll({ enabled: en, reason: 'storage' });
        scanNativePopovers({ enabled: en, reason: 'storage' });
      }
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          enhanceAll({ reason: 'prefs' });
        })
      : null;

    function destroyEnhancer() {
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      try {
        if (menuObserver && typeof menuObserver.disconnect === 'function') {
          menuObserver.disconnect();
        }
      } catch {}
      menuObserver = null;

      try {
        if (enhanceTimerId !== null) {
          clearTimeout(enhanceTimerId);
          enhanceTimerId = null;
        }
        if (flushTimer !== null) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }
        if (nativeScanTimer !== null) {
          clearTimeout(nativeScanTimer);
          nativeScanTimer = null;
        }
        if (nativeFollowupTimer !== null) {
          clearTimeout(nativeFollowupTimer);
          nativeFollowupTimer = null;
        }
      } catch {}
      scheduledMenus.clear();
      extraCandidatePopovers.clear();
      pendingQueue.clear();
      currentHoveredOpt = null;

      try {
        document.removeEventListener('DOMContentLoaded', startEnhancer);
      } catch {}

      try {
        document.removeEventListener('keydown', handleMenuKeyDown, true);
      } catch {}
      window.__AGY_MENU_KEYBOUND__ = false;

      try {
        window.removeEventListener('storage', handleStorageChange);
      } catch {}
      window.__AGY_MENU_STORAGEBOUND__ = false;

      try {
        const styleEl = document.getElementById(STYLE_ID);
        if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      } catch {}

      try {
        const bars = document.querySelectorAll('[data-agy-menu-filter-bar="1"]');
        for (let i = 0; i < bars.length; i++) {
          if (bars[i] && bars[i].parentNode) bars[i].parentNode.removeChild(bars[i]);
        }
        const filtered = document.querySelectorAll('[data-agy-filtered-out="1"]');
        for (let i = 0; i < filtered.length; i++) {
          filtered[i].removeAttribute('data-agy-filtered-out');
          if (filtered[i].hasAttribute('hidden')) filtered[i].removeAttribute('hidden');
          filtered[i].hidden = false;
        }
        const menus = document.querySelectorAll(MENU_SELECTOR);
        for (let i = 0; i < menus.length; i++) {
          menus[i].removeAttribute('data-agy-has-filter');
        }
      } catch {}

      hideDetailPopover();
      window.__AGY_MENU_ENHANCER_INSTALLED__ = false;
      if (window.__AGY_MENU_ENHANCER__) {
        delete window.__AGY_MENU_ENHANCER__;
      }
      return true;
    }

    window.__AGY_MENU_ENHANCER__ = {
      DETAIL_SHOW_DELAY_MS,
      enhanceMenu,
      enhanceAll,
      scheduleEnhance,
      setZhEnabled,
      setCommandZhMap,
      lookupBilingualEntry,
      lookupNativePopoverText,
      classifyMenuItem,
      detectMenuKind,
      getCommandZhState,
      translateNativePopover,
      scanNativePopovers,
      showDetailForOption,
      hideDetailPopover,
      setDetailDelayMs,
      setElementTextReactSafe,
      installReactDomCrashShield,
      destroy: destroyEnhancer,
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startEnhancer, { once: true });
    } else {
      startEnhancer();
    }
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
      DEFAULT_CATEGORIES,
      DETAIL_SHOW_DELAY_MS,
      isPathLikeText,
      isValidCommandDescInput,
      isPollutedCommandZhValue,
      resolveCategory,
      setCommandZhMap,
      getCommandZhState,
      lookupBilingualEntry,
      lookupNativePopoverText,
      buildBilingualDescription,
      classifyMenuItem,
      detectMenuKind,
      translateNativePopover,
      scanNativePopovers,
      showDetailForOption,
      hideDetailPopover,
      setDetailDelayMs,
      setElementTextReactSafe,
      installReactDomCrashShield,
    };
  }
})();
