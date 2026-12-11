(function () {
  'use strict';

  const EFFORT_ZH_MAP = {
    minimal: '极低',
    low: '低',
    medium: '中',
    high: '高',
    extra: '超高',
    'extra high': '超高',
    extra_high: '超高',
    xhigh: '超高',
    max: '最高',
  };

  const RE_ASK_LEAD_REC = /^(\s*)[\(\uFF08\[]\s*Recommended\s*[\)\uFF09\]]\s*([\s\S]*)$/i;
  const RE_ASK_TRAIL_REC = /^([\s\S]*?)\s*[\(\uFF08\[]\s*Recommended\s*[\)\uFF09\]](\s*)$/i;
  const RE_COMPOUND_MODEL_EFFORT =
    /^([\s\S]*?\b(?:Gemini|Claude|GPT|Sonnet|Opus|Haiku|Flash|Pro|Neon|Carbon|Hydrogen|Argon|Orchestrator|o[134])\b[\s\S]*?\s+)(Extra High|XHigh|Minimal|Low|Medium|High|Max)(\s*)$/i;
  const RE_CJK_OR_ZH_PUNCT_START = /^[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/;

  const SKIP_TAGS = new Set(['CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SCRIPT', 'STYLE', 'SVG', 'NOSCRIPT']);

  function translateAskOptionText(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    if (!/recommended/i.test(raw)) return null;

    const mLead = raw.match(RE_ASK_LEAD_REC);
    if (mLead) {
      const lead = mLead[1] || '';
      const rest = mLead[2] || '';
      if (!rest) return lead + '（推荐）';
      if (RE_CJK_OR_ZH_PUNCT_START.test(rest)) {
        return lead + '（推荐）' + rest;
      }
      return lead + '（推荐） ' + rest;
    }

    const mTrail = raw.match(RE_ASK_TRAIL_REC);
    if (mTrail) {
      const prefix = mTrail[1] || '';
      const trail = mTrail[2] || '';
      if (!prefix) return '（推荐）' + trail;
      return prefix + '（推荐）' + trail;
    }

    return null;
  }

  function translateEffortText(raw, allowCompound) {
    if (typeof raw !== 'string' || !raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    const exactZh = Object.prototype.hasOwnProperty.call(EFFORT_ZH_MAP, trimmed.toLowerCase())
      ? EFFORT_ZH_MAP[trimmed.toLowerCase()]
      : null;
    if (exactZh) {
      return raw.replace(trimmed, () => exactZh);
    }

    if (allowCompound) {
      const mComp = raw.match(RE_COMPOUND_MODEL_EFFORT);
      if (mComp) {
        const effZh = EFFORT_ZH_MAP[mComp[2].toLowerCase()];
        if (effZh) {
          return mComp[1] + effZh + mComp[3];
        }
      }
    }

    return null;
  }

  function translateSkipText(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    const trimmed = raw.trim();
    if (trimmed !== 'Skip') return null;
    return raw.replace('Skip', '跳过');
  }

  function translateMoreOptionsAria(raw) {
    if (typeof raw !== 'string' || !raw) return null;
    const m = raw.trim().match(/^More options for\s+(.+)$/i);
    if (!m || !m[1]) return null;
    return '更多「' + m[1].trim() + '」选项';
  }

  function installBrowserRuntime() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    try {
      if (window.__AGY_SCOPED_I18N__ && typeof window.__AGY_SCOPED_I18N__.destroy === 'function') {
        window.__AGY_SCOPED_I18N__.destroy();
      }
    } catch {}

    const origTextMap = new WeakMap();
    const lastWrittenMap = new WeakMap();
    const touchedNodes = new Set();
    const origAriaMap = new WeakMap();
    const lastAriaMap = new WeakMap();
    const touchedAriaEls = new Set();

    let isApplying = false;
    let observer = null;
    let scanTimer = null;
    let destroyed = false;

    function isZhEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function' && !wp.isEnabled('scopedUiI18n')) {
          return false;
        }
        if (window.__AGY_ZH_API__ && typeof window.__AGY_ZH_API__.isEnabled === 'function') {
          return Boolean(window.__AGY_ZH_API__.isEnabled());
        }
      } catch {}
      return true;
    }

    function applyToTextNode(tn, translatorFn) {
      if (!tn || tn.nodeType !== 3) return false;
      const cur = tn.nodeValue || '';
      if (!cur || !cur.trim()) return false;

      let orig = cur;
      if (origTextMap.has(tn) && lastWrittenMap.get(tn) === cur) {
        orig = origTextMap.get(tn);
      } else {
        origTextMap.set(tn, cur);
      }

      const next = translatorFn(orig);
      if (typeof next !== 'string' || next === cur) return false;

      tn.nodeValue = next;
      lastWrittenMap.set(tn, next);
      touchedNodes.add(tn);
      return true;
    }

    function walkTextNodes(rootEl, fn, skipSelector) {
      if (!rootEl || rootEl.nodeType !== 1) return;
      const stack = [rootEl];
      while (stack.length > 0) {
        const cur = stack.pop();
        if (!cur) continue;
        if (cur.nodeType === 3) {
          fn(cur);
          continue;
        }
        if (cur.nodeType !== 1) continue;
        if (cur !== rootEl) {
          if (SKIP_TAGS.has(cur.tagName)) continue;
          if (cur.isContentEditable) continue;
          if (skipSelector && typeof cur.matches === 'function' && cur.matches(skipSelector)) continue;
        }
        const kids = cur.childNodes;
        if (kids && kids.length > 0) {
          for (let i = kids.length - 1; i >= 0; i--) {
            stack.push(kids[i]);
          }
        }
      }
    }

    function restoreAllTouched() {
      isApplying = true;
      try {
        touchedNodes.forEach((tn) => {
          if (!tn) return;
          const orig = origTextMap.get(tn);
          if (typeof orig === 'string' && tn.nodeValue !== orig) {
            try {
              tn.nodeValue = orig;
            } catch {}
          }
          lastWrittenMap.delete(tn);
        });
        touchedNodes.clear();
        touchedAriaEls.forEach((el) => {
          if (!el) return;
          const orig = origAriaMap.get(el);
          if (typeof orig === 'string' && el.getAttribute && el.getAttribute('aria-label') !== orig) {
            try {
              el.setAttribute('aria-label', orig);
            } catch {}
          }
          lastAriaMap.delete(el);
        });
        touchedAriaEls.clear();
      } finally {
        isApplying = false;
      }
    }

    function findAskCardRoots(root) {
      const cardRoots = new Set();
      const anchors = root.querySelectorAll(
        '[data-testid="ask-question-writein"], [data-testid="ask-question-option-text"]'
      );
      for (let i = 0; i < anchors.length; i++) {
        let cur = anchors[i].parentElement;
        let depth = 0;
        let bestCard = null;
        while (cur && cur.nodeType === 1 && depth < 7) {
          if (
            cur === document.body ||
            cur === document.documentElement ||
            cur.tagName === 'MAIN' ||
            (cur.getAttribute && cur.getAttribute('data-testid') === 'conversation-list-sidebar')
          ) {
            break;
          }
          if (typeof cur.querySelector === 'function') {
            if (cur.querySelector('[data-testid="input-send-button"], [data-testid="conversation-row-sidebar"]')) {
              break;
            }
            const btns = typeof cur.querySelectorAll === 'function' ? cur.querySelectorAll('button') : [];
            if (btns && btns.length > 0) {
              bestCard = cur;
            }
            if (
              cur.querySelector('[data-testid="ask-question-collapse-button"], [data-testid="ask-question-dismiss-button"]')
            ) {
              bestCard = cur;
              break;
            }
          }
          cur = cur.parentElement;
          depth++;
        }
        if (bestCard) cardRoots.add(bestCard);
      }
      return Array.from(cardRoots);
    }

    function scan(rootArg) {
      if (destroyed) return;
      const root = rootArg && typeof rootArg.querySelectorAll === 'function' ? rootArg : document;
      if (!root) return;

      if (!isZhEnabled()) {
        restoreAllTouched();
        return;
      }

      isApplying = true;
      try {
        // 1. Ask-Question option text & hover card: (Recommended) -> （推荐）
        const askOptionEls = root.querySelectorAll(
          '[data-testid="ask-question-option-text"], [data-testid="ask-question-option-hover-card"]'
        );
        for (let i = 0; i < askOptionEls.length; i++) {
          walkTextNodes(askOptionEls[i], (tn) => applyToTextNode(tn, translateAskOptionText));
        }

        // 2. Ask-Question card scoped Skip -> 跳过
        const askCards = findAskCardRoots(root);
        for (let i = 0; i < askCards.length; i++) {
          const btns = askCards[i].querySelectorAll('button');
          for (let j = 0; j < btns.length; j++) {
            walkTextNodes(btns[j], (tn) => applyToTextNode(tn, translateSkipText));
          }
        }

        // 3. Thinking effort submenu items ([data-effort])
        const effortEls = root.querySelectorAll('[data-effort]');
        for (let i = 0; i < effortEls.length; i++) {
          walkTextNodes(effortEls[i], (tn) => applyToTextNode(tn, (s) => translateEffortText(s, false)));
        }

        // 4. Grouped model rows ([data-model-base])
        const modelBaseEls = root.querySelectorAll('[data-model-base]');
        for (let i = 0; i < modelBaseEls.length; i++) {
          walkTextNodes(modelBaseEls[i], (tn) => applyToTextNode(tn, (s) => translateEffortText(s, true)));
        }

        // 5. Ungrouped rows (e.g. Orchestrator) inside model/effort menus
        const menus = root.querySelectorAll('[role="menu"], [role="listbox"]');
        for (let i = 0; i < menus.length; i++) {
          const menu = menus[i];
          if (!menu || typeof menu.querySelector !== 'function') continue;
          if (!menu.querySelector('[data-model-base], [data-effort]')) continue;
          const items = menu.querySelectorAll(
            '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"]'
          );
          for (let j = 0; j < items.length; j++) {
            walkTextNodes(items[j], (tn) => applyToTextNode(tn, (s) => translateEffortText(s, true)), '[role="tooltip"]');
          }
        }

        // 6. Model selector trigger button text (leaves data-model-label & aria-label intact)
        const triggerEls = root.querySelectorAll('[data-testid="model-selector-trigger"]');
        for (let i = 0; i < triggerEls.length; i++) {
          walkTextNodes(triggerEls[i], (tn) => applyToTextNode(tn, (s) => translateEffortText(s, true)));
        }

        // 7. Scoped aria-label ("More options for <Name>" -> "更多「<Name>」选项")
        const ariaBtns = root.querySelectorAll('button, [role="button"]');
        for (let i = 0; i < ariaBtns.length; i++) {
          const el = ariaBtns[i];
          if (!el || typeof el.getAttribute !== 'function' || typeof el.setAttribute !== 'function') continue;
          const curAria = el.getAttribute('aria-label');
          if (!curAria) continue;
          let origAria = curAria;
          if (origAriaMap.has(el) && lastAriaMap.get(el) === curAria) {
            origAria = origAriaMap.get(el);
          } else {
            origAriaMap.set(el, curAria);
          }
          const nextAria = translateMoreOptionsAria(origAria);
          if (nextAria && nextAria !== curAria) {
            el.setAttribute('aria-label', nextAria);
            lastAriaMap.set(el, nextAria);
            touchedAriaEls.add(el);
          }
        }
      } finally {
        isApplying = false;
      }
    }

    function scheduleScan() {
      if (destroyed || isApplying) return;
      if (scanTimer) clearTimeout(scanTimer);
      scanTimer = setTimeout(() => {
        scanTimer = null;
        if (!destroyed) scan(document);
      }, 40);
    }

    function start() {
      if (destroyed) return;
      scan(document);
      if (typeof MutationObserver === 'function' && document.body && !observer) {
        observer = new MutationObserver(() => {
          if (!isApplying) scheduleScan();
        });
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      }
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          scheduleScan();
        })
      : null;

    function destroy() {
      destroyed = true;
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      if (scanTimer) {
        clearTimeout(scanTimer);
        scanTimer = null;
      }
      if (observer) {
        try {
          observer.disconnect();
        } catch {}
        observer = null;
      }
      restoreAllTouched();
    }

    window.__AGY_SCOPED_I18N__ = {
      EFFORT_ZH_MAP,
      translateAskOptionText,
      translateEffortText,
      translateSkipText,
      translateMoreOptionsAria,
      scan,
      destroy,
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }
  }

  installBrowserRuntime();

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
      EFFORT_ZH_MAP,
      translateAskOptionText,
      translateEffortText,
      translateSkipText,
      translateMoreOptionsAria,
    };
  }
})();
