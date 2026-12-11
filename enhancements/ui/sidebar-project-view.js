// Google Antigravity 2.x 默认侧栏「原地项目拖拽」+ 动态视图双向拖拽与角标同步
// 职责：
// 1. 直接在 Antigravity 默认原生左侧栏支持拖拽对话到任意项目文件夹（或底部浮出的「未归类/还原」投放条），松手即写入 Redux trajectorySummaries 实时归入目标项目
// 2. 在动态视图（#ag-activity-view）拖拽卡片时顶部自动弹出项目投放条，并将卡片上的项目角标与本地迁移结果双向实时同步
// 3. 零 app.asar 修改、零 core/ 改动、零官方数据库篡改，支持热重载 destroy() 彻底卸载

(function __antigravitySidebarProjectView() {
  'use strict';

  const STORAGE_KEY = '__agy_proj_view_state_v1__';
  const STANDALONE_ID = '__standalone__';
  const RESTORE_TARGET_ID = '__restore__';
  const DROP_DOCK_ID = '__agy_pv_drop_dock__';
  const DRAG_BADGE_ID = '__agy_pv_drag_badge__';
  const TOAST_ID = '__agy_pv_toast__';
  const STYLE_ID = '__agy_pv_style__';
  const DROP_HOVER_ATTR = 'data-agy-pv-drop-hover';
  const DROP_READY_ATTR = 'data-agy-pv-drop-ready';
  const LEGACY_OPEN_ATTR = 'data-agy-proj-view-open';
  const LEGACY_DOM_IDS = [
    '__agy_proj_view_toggle_btn__',
    '__agy_proj_view__',
    '__agy_pv_ctx_menu__',
  ];
  const INSTALLED_FLAG = '__AGY_PROJ_VIEW_INSTALLED__';
  const GLOBAL_KEY = '__AGY_PROJ_VIEW__';

  function createEmptyViewState() {
    return {
      version: 1,
      overrides: Object.create(null),
      originals: Object.create(null),
    };
  }

  function normalizeProjId(raw) {
    const s = typeof raw === 'string' ? raw.trim() : '';
    if (!s || s === 'outside-of-project' || s === STANDALONE_ID) return STANDALONE_ID;
    return s;
  }

  function toReduxProjectId(pid) {
    const norm = normalizeProjId(pid);
    return norm === STANDALONE_ID ? 'outside-of-project' : norm;
  }

  function normalizeViewState(raw) {
    const base = createEmptyViewState();
    if (!raw || typeof raw !== 'object') return base;
    if (raw.overrides && typeof raw.overrides === 'object') {
      for (const cid of Object.keys(raw.overrides)) {
        const val = raw.overrides[cid];
        if (typeof val === 'string' && val.trim()) {
          base.overrides[String(cid).trim()] = normalizeProjId(val);
        }
      }
    }
    if (raw.originals && typeof raw.originals === 'object') {
      for (const cid of Object.keys(raw.originals)) {
        const val = raw.originals[cid];
        if (typeof val === 'string' && val.trim()) {
          base.originals[String(cid).trim()] = normalizeProjId(val);
        }
      }
    }
    return base;
  }

  function setProjectOverrideInState(state, cascadeId, targetProjectId, nativeProjectId) {
    const next = normalizeViewState(state);
    const cid = typeof cascadeId === 'string' ? cascadeId.trim() : '';
    if (!cid) return next;

    const target = normalizeProjId(targetProjectId);
    const orig = normalizeProjId(next.originals[cid] || nativeProjectId);

    if (!targetProjectId || target === orig) {
      delete next.overrides[cid];
      delete next.originals[cid];
    } else {
      next.overrides[cid] = target;
      next.originals[cid] = orig;
    }
    return next;
  }

  function computeReduxPatches(summaries, overrides, originals) {
    const patches = [];
    let originalsUpdated = false;
    if (!summaries || typeof summaries !== 'object' || !overrides || typeof overrides !== 'object') {
      return { patches, originalsUpdated };
    }

    const keys = Object.keys(overrides);
    for (let i = 0; i < keys.length; i++) {
      const cid = keys[i];
      const summary = summaries[cid];
      if (!summary || typeof summary !== 'object') continue;

      const target = normalizeProjId(overrides[cid]);
      const current = normalizeProjId(
        summary.trajectoryMetadata && summary.trajectoryMetadata.projectId
      );
      if (originals && !originals[cid] && current !== target) {
        originals[cid] = current;
        originalsUpdated = true;
      }
      if (current === target) continue;

      patches.push({
        cascadeId: cid,
        targetProjectId: target,
        reduxProjectId: toReduxProjectId(target),
      });
    }
    return { patches, originalsUpdated };
  }

  function lookupProjectName(projectNameById, pid) {
    if (!pid) return '';
    if (pid === STANDALONE_ID) return '未归类';
    if (!projectNameById) return '';
    if (typeof projectNameById.get === 'function') {
      return projectNameById.get(pid) || '';
    }
    return Object.prototype.hasOwnProperty.call(projectNameById, pid)
      ? projectNameById[pid] || ''
      : '';
  }

  function isExcludedSidebarSectionId(rawId) {
    if (!rawId) return true;
    if (
      rawId === 'pinned' ||
      rawId === 'section-coordinator' ||
      rawId === 'all' ||
      rawId === 'main-section-header' ||
      rawId.indexOf('pinned-folder:') === 0 ||
      rawId.indexOf('convgroup:') === 0 ||
      rawId.indexOf('status-') === 0 ||
      rawId.indexOf('location-') === 0
    ) {
      return true;
    }
    return false;
  }

  function pointInRect(x, y, r) {
    return Boolean(
      r &&
      r.width > 0 &&
      r.height > 0 &&
      x >= r.left &&
      x <= r.right &&
      y >= r.top &&
      y <= r.bottom
    );
  }

  function resolveNativeDropTarget(point, dragInfo, projectNameById, rootDoc) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !dragInfo || !rootDoc) {
      return null;
    }
    const x = point.x;
    const y = point.y;
    const effPid = normalizeProjId(dragInfo.effectiveProjectId);

    // 1. 若投放条可见（动态视图拖拽卡片时），优先按芯片几何矩形命中
    const dock = typeof rootDoc.getElementById === 'function' ? rootDoc.getElementById(DROP_DOCK_ID) : null;
    if (dock && (!dock.style || dock.style.display !== 'none') && typeof dock.querySelectorAll === 'function') {
      const chips = dock.querySelectorAll('[data-agy-pv-dock-pid]');
      for (let i = 0; i < chips.length; i++) {
        const chip = chips[i];
        const cr = chip && typeof chip.getBoundingClientRect === 'function' ? chip.getBoundingClientRect() : null;
        if (!pointInRect(x, y, cr)) continue;
        const rawPid = chip.getAttribute('data-agy-pv-dock-pid') || '';
        const pname = chip.getAttribute('data-agy-pv-dock-pname') || '';
        if (rawPid === RESTORE_TARGET_ID) {
          return {
            el: chip,
            projectId: RESTORE_TARGET_ID,
            projectName: pname || '默认归属',
            isDock: true,
          };
        }
        const normPid = normalizeProjId(rawPid);
        if (rawPid && (dragInfo.inAv || normPid !== effPid)) {
          return {
            el: chip,
            projectId: normPid,
            projectName: pname || lookupProjectName(projectNameById, normPid) || normPid,
            isDock: true,
          };
        }
      }
    }

    if (dragInfo.inAv) return null;

    // 2. 默认原生侧栏内几何矩形命中（完全免疫拖拽时容器 pointer-events: none 与 pointer-drag-shield）
    if (typeof rootDoc.querySelector === 'function') {
      const listEl = rootDoc.querySelector('[data-testid="conversation-list-sidebar"]');
      if (listEl && typeof listEl.getBoundingClientRect === 'function') {
        const lr = listEl.getBoundingClientRect();
        if (lr && lr.width > 0 && lr.height > 0 && !pointInRect(x, y, lr)) {
          return null;
        }
      }
    }

    const secHeaders = Object.create(null);
    const secBounds = Object.create(null);

    if (typeof rootDoc.querySelectorAll === 'function') {
      const hdrNodes = rootDoc.querySelectorAll('[data-sidebar-section-drop-id]');
      for (let i = 0; i < hdrNodes.length; i++) {
        const hdr = hdrNodes[i];
        if (!hdr || typeof hdr.getAttribute !== 'function') continue;
        const rawSec = String(hdr.getAttribute('data-sidebar-section-drop-id') || '').trim();
        if (isExcludedSidebarSectionId(rawSec)) continue;
        const targetPid = rawSec === 'standalone' || rawSec === 'outside-of-project'
          ? STANDALONE_ID
          : rawSec;
        const mappedName = lookupProjectName(projectNameById, targetPid);
        if (!mappedName) continue;

        if (!secHeaders[targetPid]) secHeaders[targetPid] = hdr;
        const hr = typeof hdr.getBoundingClientRect === 'function' ? hdr.getBoundingClientRect() : null;
        if (hr && hr.width > 0 && hr.height > 0) {
          if (pointInRect(x, y, hr)) {
            if (targetPid === effPid) return null;
            return {
              el: secHeaders[targetPid],
              projectId: targetPid,
              projectName: mappedName,
              isNativeHeader: true,
            };
          }
          const b = secBounds[targetPid] || { left: hr.left, right: hr.right, top: hr.top, bottom: hr.bottom };
          b.left = Math.min(b.left, hr.left);
          b.right = Math.max(b.right, hr.right);
          b.top = Math.min(b.top, hr.top);
          b.bottom = Math.max(b.bottom, hr.bottom);
          secBounds[targetPid] = b;
        }
      }

      const rowNodes = rootDoc.querySelectorAll('[data-sidebar-row-id][data-sidebar-section-id]');
      for (let i = 0; i < rowNodes.length; i++) {
        const row = rowNodes[i];
        if (!row || typeof row.getAttribute !== 'function') continue;
        const secId = String(row.getAttribute('data-sidebar-section-id') || '').trim();
        if (isExcludedSidebarSectionId(secId)) continue;
        const targetPid = secId === 'standalone' || secId === 'outside-of-project'
          ? STANDALONE_ID
          : secId;
        const mappedName = lookupProjectName(projectNameById, targetPid);
        if (!mappedName) continue;

        const rr = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect() : null;
        if (!rr || rr.width <= 0 || rr.height <= 0) continue;

        if (pointInRect(x, y, rr)) {
          if (targetPid === effPid) return null;
          return {
            el: secHeaders[targetPid] || row,
            projectId: targetPid,
            projectName: mappedName,
            isNativeRow: true,
          };
        }

        if (secBounds[targetPid]) {
          secBounds[targetPid].left = Math.min(secBounds[targetPid].left, rr.left);
          secBounds[targetPid].right = Math.max(secBounds[targetPid].right, rr.right);
          secBounds[targetPid].top = Math.min(secBounds[targetPid].top, rr.top);
          secBounds[targetPid].bottom = Math.max(secBounds[targetPid].bottom, rr.bottom);
        }
      }

      // 3. 展开项目文件夹内部的微隙兜底命中
      const secIds = Object.keys(secBounds);
      for (let i = 0; i < secIds.length; i++) {
        const pid = secIds[i];
        if (pid === effPid) continue;
        const b = secBounds[pid];
        if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) {
          const mappedName = lookupProjectName(projectNameById, pid);
          if (mappedName) {
            return {
              el: secHeaders[pid],
              projectId: pid,
              projectName: mappedName,
              isNativeRow: true,
            };
          }
        }
      }
    }

    return null;
  }

  // ==================== Browser Runtime & UI ====================
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].destroy === 'function') {
        window[GLOBAL_KEY].destroy();
      }
    } catch {}

    window[INSTALLED_FLAG] = true;

    let state = loadState();
    let cachedStore = null;
    let cachedPms = null;
    let storeUnsub = null;
    let isSyncingRedux = false;
    let reduxSyncQueued = false;

    let dropDockEl = null;
    let dragBadgeEl = null;
    let toastEl = null;

    let guardTimer = null;
    let toastTimer = null;
    let dragState = null; // { cascadeId, title, nativeProjectId, effectiveProjectId, startX, startY, active, inAv }
    let hoveredDropEl = null;
    let hoveredDropInfo = null; // { projectId, projectName, isDock, isNativeHeader, isNativeRow }

    function cleanupLegacyNodes() {
      if (document.documentElement) {
        try { document.documentElement.removeAttribute(LEGACY_OPEN_ATTR); } catch {}
      }
      for (let i = 0; i < LEGACY_DOM_IDS.length; i++) {
        try {
          const el = document.getElementById(LEGACY_DOM_IDS[i]);
          if (el && el.parentNode) el.parentNode.removeChild(el);
        } catch {}
      }
    }

    function loadState() {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return createEmptyViewState();
        return normalizeViewState(JSON.parse(raw));
      } catch {
        return createEmptyViewState();
      }
    }

    function saveState(nextState) {
      state = normalizeViewState(nextState);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {}
      return state;
    }

    function walkFibersForContext() {
      const anchors = [
        document.querySelector('[data-testid="conversation-list-sidebar"]'),
        document.querySelector('[data-testid="conversation-row-sidebar"]'),
        document.querySelector('[data-testid="sidebar-search-button"]'),
        document.body,
      ];
      for (let a = 0; a < anchors.length; a++) {
        const el = anchors[a];
        if (!el) continue;
        let fk = '';
        try {
          fk = Object.keys(el).find(
            (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
          );
        } catch {}
        if (!fk || !el[fk]) continue;
        let f = el[fk];
        for (let i = 0; i < 240 && f; i++, f = f.return) {
          const v = f.memoizedProps && f.memoizedProps.value;
          if (!v || typeof v !== 'object') continue;
          if (!cachedStore && v.store && typeof v.store.getState === 'function') {
            cachedStore = v.store;
          }
          if (!cachedPms && v.core && v.core.projectManagementService) {
            cachedPms = v.core.projectManagementService;
          }
          if (cachedStore && cachedPms) return;
        }
      }
    }

    function ensureStoreSubscription() {
      if (!cachedStore || !cachedPms) {
        walkFibersForContext();
      }
      if (!storeUnsub && cachedStore && typeof cachedStore.subscribe === 'function') {
        try {
          storeUnsub = cachedStore.subscribe(function () {
            if (!isSyncingRedux && Object.keys(state.overrides || {}).length > 0 && !reduxSyncQueued) {
              reduxSyncQueued = true;
              setTimeout(function () {
                reduxSyncQueued = false;
                syncReduxOverrides();
              }, 0);
            }
            syncActivityViewBadges();
          });
        } catch {}
      }
    }

    function readProjectsFromRuntime(st) {
      const result = [];
      const seen = Object.create(null);

      function addProj(id, name, archived, coordinator) {
        const pid = typeof id === 'string' ? id.trim() : '';
        const pname = (typeof name === 'string' ? name.trim() : '') || pid;
        if (
          !pid ||
          pid === 'outside-of-project' ||
          pid === 'default-cli-project' ||
          pid === STANDALONE_ID ||
          /^swarm\//i.test(pname) ||
          seen[pid]
        ) {
          return;
        }
        seen[pid] = true;
        result.push({
          id: pid,
          name: pname,
          archived: Boolean(archived),
          coordinator: Boolean(coordinator),
        });
      }

      const headers = document.querySelectorAll('[data-testid="project-header-container"]');
      for (let i = 0; i < headers.length; i++) {
        const hdr = headers[i];
        const link = hdr.querySelector('a[href*="project="]');
        const href = link ? link.getAttribute('href') || '' : '';
        const m = href.match(/[?&]project=([^&#]+)/);
        let pid = '';
        if (m && m[1]) {
          pid = m[1];
          try { pid = decodeURIComponent(pid); } catch {}
        } else {
          const parentDrop = hdr.parentElement && hdr.parentElement.getAttribute('data-sidebar-section-drop-id');
          if (parentDrop && !isExcludedSidebarSectionId(parentDrop)) pid = parentDrop;
        }
        if (!pid) continue;
        const labelEl = hdr.querySelector('[data-testid="project-header"]');
        const name = labelEl && labelEl.textContent ? labelEl.textContent.trim() : pid;
        addProj(pid, name, false, false);
      }

      const sp = st && st.sidebarProjects && Array.isArray(st.sidebarProjects.projects)
        ? st.sidebarProjects.projects
        : [];
      for (let i = 0; i < sp.length; i++) {
        if (sp[i] && sp[i].id) addProj(sp[i].id, sp[i].name, sp[i].archived, sp[i].coordinator);
      }

      if (cachedPms && cachedPms.projectsStateProvider && typeof cachedPms.projectsStateProvider.getState === 'function') {
        try {
          const raw = cachedPms.projectsStateProvider.getState();
          if (Array.isArray(raw)) {
            for (let i = 0; i < raw.length; i++) {
              const p = raw[i] && raw[i].project;
              if (p && p.id) addProj(p.id, p.name, p.archived, p.coordinator);
            }
          }
        } catch {}
      }

      return result.filter(function (p) { return !p.archived && !p.coordinator; });
    }

    function getLiveSnapshot() {
      ensureStoreSubscription();
      const st = cachedStore && typeof cachedStore.getState === 'function' ? cachedStore.getState() || {} : {};
      const ts = st.trajectorySummaries || {};
      const summaries = ts.summaries || {};
      const projects = readProjectsFromRuntime(st);
      const nameById = Object.create(null);
      for (let i = 0; i < projects.length; i++) {
        nameById[projects[i].id] = projects[i].name;
      }
      return {
        hasStore: Boolean(cachedStore),
        projects,
        projectNameById: nameById,
        summaries,
      };
    }

    function dispatchProjectAnnotation(cascadeId, targetProjectId) {
      if (!cachedStore || typeof cachedStore.dispatch !== 'function' || !cascadeId) return false;
      isSyncingRedux = true;
      try {
        cachedStore.dispatch({
          type: 'trajectorySummaries/applyOptimisticAnnotation',
          payload: {
            cascadeId,
            annotations: { projectId: toReduxProjectId(targetProjectId) },
          },
        });
        return true;
      } catch {
        return false;
      } finally {
        isSyncingRedux = false;
      }
    }

    function syncReduxOverrides() {
      ensureStoreSubscription();
      if (!cachedStore) return 0;
      const st = cachedStore.getState ? cachedStore.getState() || {} : {};
      const summaries = st.trajectorySummaries && st.trajectorySummaries.summaries;
      if (!summaries) return 0;

      const res = computeReduxPatches(summaries, state.overrides, state.originals);
      if (res.originalsUpdated) {
        saveState(state);
      }
      if (res.patches.length === 0) return 0;

      let applied = 0;
      for (let i = 0; i < res.patches.length; i++) {
        if (dispatchProjectAnnotation(res.patches[i].cascadeId, res.patches[i].targetProjectId)) {
          applied++;
        }
      }
      return applied;
    }

    const ICON_SPECS = {
      folder: [
        { tag: 'path', d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' },
      ],
      folderOff: [
        { tag: 'path', d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' },
        { tag: 'path', d: 'M9 13h6' },
      ],
      rotateCcw: [
        { tag: 'path', d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' },
        { tag: 'path', d: 'M3 3v5h5' },
      ],
    };

    function createSvgIcon(name, cls, size) {
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      const px = String(size || 13);
      svg.setAttribute('class', cls || 'agy-pv-ico');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('width', px);
      svg.setAttribute('height', px);
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.7');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const specs = ICON_SPECS[name] || [];
      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];
        const el = document.createElementNS(svgNs, spec.tag);
        for (const k in spec) {
          if (k !== 'tag' && Object.prototype.hasOwnProperty.call(spec, k)) {
            el.setAttribute(k, spec[k]);
          }
        }
        svg.appendChild(el);
      }
      return svg;
    }

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return;
      const host = document.head || document.documentElement;
      if (!host) return;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.setAttribute('data-agy-zh-skip', '1');
      style.textContent = [
        '[' + DROP_READY_ATTR + '="1"] {',
        '  outline: 1px dashed rgba(44, 103, 197, 0.38) !important;',
        '  outline-offset: -1px !important;',
        '  border-radius: 7px !important;',
        '}',
        '[' + DROP_HOVER_ATTR + '="1"] {',
        '  outline: 1.5px solid #2C67C5 !important;',
        '  outline-offset: -1px !important;',
        '  border-radius: 7px !important;',
        '  background-color: rgba(44, 103, 197, 0.16) !important;',
        '}',
        '#' + DROP_DOCK_ID + ' {',
        '  position: fixed;',
        '  z-index: 2147483640;',
        '  display: none;',
        '  padding: 8px 10px;',
        '  border-radius: 10px;',
        '  background: rgba(35, 35, 35, 0.98);',
        '  color: #E8E8E8;',
        '  border: 1px solid rgba(44, 103, 197, 0.55);',
        '  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);',
        '  font: 12px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
        '}',
        '#' + DROP_DOCK_ID + ' .agy-pv-dock-title {',
        '  font-size: 11px;',
        '  font-weight: 600;',
        '  color: #8DB8FF;',
        '  margin-bottom: 6px;',
        '}',
        '#' + DROP_DOCK_ID + ' .agy-pv-dock-chips {',
        '  display: flex;',
        '  flex-wrap: wrap;',
        '  gap: 5px;',
        '}',
        '#' + DROP_DOCK_ID + ' .agy-pv-dock-chip {',
        '  display: inline-flex;',
        '  align-items: center;',
        '  gap: 5px;',
        '  padding: 5px 9px;',
        '  border-radius: 7px;',
        '  background: rgba(255, 255, 255, 0.06);',
        '  border: 1px solid rgba(255, 255, 255, 0.1);',
        '  font-size: 11.5px;',
        '  color: #E5E5E5;',
        '  user-select: none;',
        '  transition: background-color 100ms ease, border-color 100ms ease;',
        '}',
        '#' + DRAG_BADGE_ID + ' {',
        '  position: fixed;',
        '  z-index: 2147483645;',
        '  display: none;',
        '  pointer-events: none;',
        '  max-width: 280px;',
        '  padding: 5px 10px;',
        '  border-radius: 7px;',
        '  background: #262626;',
        '  color: #E8E8E8;',
        '  border: 1px solid rgba(255, 255, 255, 0.14);',
        '  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);',
        '  font: 12px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
        '  white-space: nowrap;',
        '  overflow: hidden;',
        '  text-overflow: ellipsis;',
        '}',
        '#' + DRAG_BADGE_ID + '[data-ready="1"] {',
        '  background: #2C67C5;',
        '  border-color: #2C67C5;',
        '  color: #FFFFFF;',
        '}',
        '#' + TOAST_ID + ' {',
        '  position: fixed;',
        '  right: 16px;',
        '  bottom: 16px;',
        '  z-index: 2147483646;',
        '  display: none;',
        '  align-items: center;',
        '  gap: 10px;',
        '  max-width: min(400px, 88vw);',
        '  padding: 7px 12px;',
        '  border-radius: 8px;',
        '  background: #262626;',
        '  color: #E8E8E8;',
        '  border: 1px solid rgba(255, 255, 255, 0.12);',
        '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);',
        '  font: 12px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;',
        '}',
        '#' + TOAST_ID + ' .agy-pv-toast-msg {',
        '  overflow: hidden;',
        '  text-overflow: ellipsis;',
        '  white-space: nowrap;',
        '}',
        '#' + TOAST_ID + ' .agy-pv-toast-undo {',
        '  flex-shrink: 0;',
        '  border: none;',
        '  border-radius: 5px;',
        '  padding: 2px 8px;',
        '  background: rgba(44, 103, 197, 0.28);',
        '  color: #93C5FD;',
        '  font: 500 11.5px/1.4 inherit;',
        '  cursor: pointer;',
        '}',
        '#' + TOAST_ID + ' .agy-pv-toast-undo:hover {',
        '  background: rgba(44, 103, 197, 0.45);',
        '  color: #FFFFFF;',
        '}',
        '/* Light theme (Codex Pure White) */',
        'html[data-ag-preset="codex-pure-white"] [' + DROP_READY_ATTR + '="1"],',
        'html[data-ag-theme-mode="light"] [' + DROP_READY_ATTR + '="1"] {',
        '  outline-color: rgba(43, 127, 255, 0.35) !important;',
        '}',
        'html[data-ag-preset="codex-pure-white"] [' + DROP_HOVER_ATTR + '="1"],',
        'html[data-ag-theme-mode="light"] [' + DROP_HOVER_ATTR + '="1"] {',
        '  outline-color: #2B7FFF !important;',
        '  background-color: rgba(43, 127, 255, 0.12) !important;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + DROP_DOCK_ID + ',',
        'html[data-ag-theme-mode="light"] #' + DROP_DOCK_ID + ' {',
        '  background: #FFFFFF;',
        '  color: #171717;',
        '  border-color: rgba(43, 127, 255, 0.35);',
        '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + DROP_DOCK_ID + ' .agy-pv-dock-title,',
        'html[data-ag-theme-mode="light"] #' + DROP_DOCK_ID + ' .agy-pv-dock-title {',
        '  color: #2B7FFF;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + DROP_DOCK_ID + ' .agy-pv-dock-chip,',
        'html[data-ag-theme-mode="light"] #' + DROP_DOCK_ID + ' .agy-pv-dock-chip {',
        '  background: #F4F4F4;',
        '  border-color: rgba(0, 0, 0, 0.08);',
        '  color: #171717;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + DRAG_BADGE_ID + ',',
        'html[data-ag-theme-mode="light"] #' + DRAG_BADGE_ID + ' {',
        '  background: #FFFFFF;',
        '  color: #171717;',
        '  border-color: rgba(0, 0, 0, 0.1);',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + DRAG_BADGE_ID + '[data-ready="1"],',
        'html[data-ag-theme-mode="light"] #' + DRAG_BADGE_ID + '[data-ready="1"] {',
        '  background: #2B7FFF;',
        '  border-color: #2B7FFF;',
        '  color: #FFFFFF;',
        '}',
        'html[data-ag-preset="codex-pure-white"] #' + TOAST_ID + ',',
        'html[data-ag-theme-mode="light"] #' + TOAST_ID + ' {',
        '  background: #171717;',
        '  color: #FFFFFF;',
        '}',
      ].join('\n');
      host.appendChild(style);
    }

    function showToast(msg, onUndo) {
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
      while (toastEl.firstChild) toastEl.removeChild(toastEl.firstChild);

      const msgEl = document.createElement('span');
      msgEl.className = 'agy-pv-toast-msg';
      msgEl.textContent = String(msg);
      toastEl.appendChild(msgEl);

      if (typeof onUndo === 'function') {
        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'agy-pv-toast-undo';
        undoBtn.textContent = '撤销';
        undoBtn.onclick = function (ev) {
          ev.stopPropagation();
          if (toastEl) toastEl.style.display = 'none';
          if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
          onUndo();
        };
        toastEl.appendChild(undoBtn);
      }

      toastEl.style.display = 'flex';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (toastEl) toastEl.style.display = 'none';
        toastTimer = null;
      }, 3600);
    }

    function syncActivityViewBadges() {
      const av = document.getElementById('ag-activity-view');
      if (!av || !av.isConnected) return;
      const cards = av.querySelectorAll('.ag-av-card[data-cascade-id]');
      if (!cards || cards.length === 0) return;

      ensureStoreSubscription();
      const st = cachedStore && typeof cachedStore.getState === 'function' ? cachedStore.getState() || {} : {};
      const summaries = st.trajectorySummaries && st.trajectorySummaries.summaries ? st.trajectorySummaries.summaries : {};
      const projects = readProjectsFromRuntime(st);
      const projNames = Object.create(null);
      for (let i = 0; i < projects.length; i++) {
        projNames[projects[i].id] = projects[i].name;
      }

      const overrides = state.overrides || {};
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const cid = card.getAttribute('data-cascade-id') || '';
        if (!cid) continue;
        const targetPid = overrides[cid];
        const s = summaries[cid];
        const livePid = targetPid || (s && s.trajectoryMetadata ? normalizeProjId(s.trajectoryMetadata.projectId) : '');
        if (!livePid) continue;

        if (!targetPid && !card.hasAttribute('data-agy-pv-synced')) continue;

        const targetLabel = livePid === STANDALONE_ID ? '项目外' : (projNames[livePid] || '');
        if (!targetLabel) continue;

        const top = card.querySelector('.ag-av-card-top');
        if (!top) continue;
        let wsEl = top.querySelector('.ag-av-workspace');
        if (!wsEl) {
          wsEl = document.createElement('span');
          wsEl.className = 'ag-av-workspace';
          const titleEl = top.querySelector('.ag-av-title');
          if (titleEl && titleEl.nextSibling) top.insertBefore(wsEl, titleEl.nextSibling);
          else top.appendChild(wsEl);
        }
        if (wsEl.textContent !== targetLabel) {
          wsEl.textContent = targetLabel;
        }
        if (targetPid) card.setAttribute('data-agy-pv-synced', '1');
        else card.removeAttribute('data-agy-pv-synced');
      }
    }

    function ensureDropDockEl() {
      injectStyles();
      if (dropDockEl && dropDockEl.isConnected) return dropDockEl;
      let el = document.getElementById(DROP_DOCK_ID);
      if (!el) {
        el = document.createElement('div');
        el.id = DROP_DOCK_ID;
        el.setAttribute('data-agy-zh-skip', '1');
        (document.body || document.documentElement).appendChild(el);
      }
      dropDockEl = el;
      return dropDockEl;
    }

    function appendDockChip(parent, pid, pname, iconName) {
      const chip = document.createElement('div');
      chip.className = 'agy-pv-dock-chip';
      chip.setAttribute('data-agy-pv-dock-pid', pid);
      chip.setAttribute('data-agy-pv-dock-pname', pname);
      chip.appendChild(createSvgIcon(iconName, 'agy-pv-ico', 12));
      const span = document.createElement('span');
      span.textContent = pname;
      chip.appendChild(span);
      parent.appendChild(chip);
    }

    function showDropDockForActivityView() {
      const snap = getLiveSnapshot();
      const dock = ensureDropDockEl();
      while (dock.firstChild) dock.removeChild(dock.firstChild);

      const title = document.createElement('div');
      title.className = 'agy-pv-dock-title';
      title.textContent = '拖到下方项目松手归入';
      dock.appendChild(title);

      const chips = document.createElement('div');
      chips.className = 'agy-pv-dock-chips';
      for (let i = 0; i < snap.projects.length; i++) {
        appendDockChip(chips, snap.projects[i].id, snap.projects[i].name, 'folder');
      }
      appendDockChip(chips, STANDALONE_ID, '未归类', 'folderOff');
      dock.appendChild(chips);

      const av = document.getElementById('ag-activity-view');
      const r = av ? av.getBoundingClientRect() : { left: 8, top: 80, width: 244 };
      dock.style.left = Math.round(r.left + 8) + 'px';
      dock.style.top = Math.round(r.top + 6) + 'px';
      dock.style.bottom = 'auto';
      dock.style.width = Math.round(Math.max(200, r.width - 16)) + 'px';
      dock.style.display = 'block';
    }

    function markNativeDropReadyTargets(effPid, projectNameById) {
      try {
        const hdrNodes = document.querySelectorAll('[data-sidebar-section-drop-id]');
        for (let i = 0; i < hdrNodes.length; i++) {
          const hdr = hdrNodes[i];
          const rawSec = String(hdr.getAttribute('data-sidebar-section-drop-id') || '').trim();
          if (isExcludedSidebarSectionId(rawSec)) continue;
          const pid = rawSec === 'standalone' || rawSec === 'outside-of-project' ? STANDALONE_ID : rawSec;
          if (pid === effPid || !lookupProjectName(projectNameById, pid)) continue;
          hdr.setAttribute(DROP_READY_ATTR, '1');
        }
      } catch {}
    }

    function hideDropDock() {
      if (dropDockEl) dropDockEl.style.display = 'none';
    }

    function ensureDragBadge() {
      injectStyles();
      if (dragBadgeEl && dragBadgeEl.isConnected) return dragBadgeEl;
      let el = document.getElementById(DRAG_BADGE_ID);
      if (!el) {
        el = document.createElement('div');
        el.id = DRAG_BADGE_ID;
        el.setAttribute('data-agy-zh-skip', '1');
        (document.body || document.documentElement).appendChild(el);
      }
      dragBadgeEl = el;
      return dragBadgeEl;
    }

    function clearDropHover() {
      if (hoveredDropEl) {
        try { hoveredDropEl.removeAttribute(DROP_HOVER_ATTR); } catch {}
      }
      const leftovers = document.querySelectorAll('[' + DROP_HOVER_ATTR + '="1"]');
      for (let i = 0; i < leftovers.length; i++) {
        try { leftovers[i].removeAttribute(DROP_HOVER_ATTR); } catch {}
      }
      const readyEls = document.querySelectorAll('[' + DROP_READY_ATTR + '="1"]');
      for (let i = 0; i < readyEls.length; i++) {
        try { readyEls[i].removeAttribute(DROP_READY_ATTR); } catch {}
      }
      hoveredDropEl = null;
      hoveredDropInfo = null;
    }

    function hideDragBadge() {
      if (dragBadgeEl) {
        dragBadgeEl.style.display = 'none';
        dragBadgeEl.removeAttribute('data-ready');
      }
    }

    function cancelDrag() {
      dragState = null;
      clearDropHover();
      hideDragBadge();
      hideDropDock();
    }

    function expandNativeProjectIfCollapsed(projectId) {
      if (!projectId || projectId === STANDALONE_ID) return;
      try {
        const escaped = String(projectId).replace(/"/g, '\\"');
        const secEl = document.querySelector(
          '[data-sidebar-section-drop-id="' + escaped + '"][data-sidebar-section-collapsed="true"]'
        );
        if (!secEl) return;
        const headerBtn = secEl.querySelector('[data-testid="project-header"]') || secEl.querySelector('button');
        if (headerBtn && typeof headerBtn.click === 'function') {
          headerBtn.click();
        }
      } catch {}
    }

    function commitConversationMove(cid, nativeProjectId, targetProjectId, targetProjectName, opts) {
      if (!cid) return false;
      ensureStoreSubscription();
      const options = opts && typeof opts === 'object' ? opts : {};
      const snap = getLiveSnapshot();
      const summary = snap.summaries[cid];
      const currentPid = summary && summary.trajectoryMetadata
        ? normalizeProjId(summary.trajectoryMetadata.projectId)
        : normalizeProjId(nativeProjectId);
      const prevEffPid = normalizeProjId(state.overrides[cid] || currentPid);

      let finalTargetId = targetProjectId;
      let finalTargetName = targetProjectName;
      const recordedOrig = (state.originals && state.originals[cid]) || currentPid;

      if (targetProjectId === RESTORE_TARGET_ID) {
        finalTargetId = recordedOrig;
        finalTargetName = lookupProjectName(snap.projectNameById, recordedOrig) || '默认归属';
      } else {
        finalTargetId = normalizeProjId(targetProjectId);
        if (!finalTargetName) {
          finalTargetName = lookupProjectName(snap.projectNameById, finalTargetId) || finalTargetId;
        }
      }

      saveState(setProjectOverrideInState(state, cid, finalTargetId, recordedOrig));
      dispatchProjectAnnotation(cid, finalTargetId);
      syncActivityViewBadges();

      if (options.expandTarget !== false) {
        setTimeout(function () {
          expandNativeProjectIfCollapsed(finalTargetId);
        }, 60);
      }

      if (!options.silent) {
        const msg = targetProjectId === RESTORE_TARGET_ID
          ? '已还原至「' + finalTargetName + '」'
          : finalTargetId === STANDALONE_ID
            ? '已移出至「未归类」'
            : '已移入「' + finalTargetName + '」';
        showToast(msg, options.allowUndo === false ? null : function () {
          commitConversationMove(cid, recordedOrig, prevEffPid, '', {
            silent: true,
            allowUndo: false,
            expandTarget: true,
          });
          showToast('已撤销上次移动', null);
        });
      }
      return true;
    }

    function extractNativeRowTitle(nativeRow, cid, st) {
      const summaries = st && st.trajectorySummaries && st.trajectorySummaries.summaries ? st.trajectorySummaries.summaries : null;
      const s = summaries ? summaries[cid] : null;
      const fromRedux = s ? String((s.annotations && s.annotations.title) || s.summary || '').trim() : '';
      if (fromRedux) return fromRedux;
      const span = nativeRow.querySelector('span');
      const txt = span && span.textContent ? span.textContent.trim() : '';
      return txt || cid;
    }

    function isDragEnabled() {
      try {
        const wp = window.__AGY_WORKBENCH_PREFS__;
        if (wp && typeof wp.isEnabled === 'function') return Boolean(wp.isEnabled('sidebarProjectDrag'));
      } catch {}
      return true;
    }

    function handlePointerDown(e) {
      if (!isDragEnabled() || !e || e.button !== 0) return;
      const target = e.target && e.target.nodeType === 1 ? e.target : (e.target && e.target.parentElement);
      if (!target || !target.closest) return;
      if (
        target.closest('#' + DROP_DOCK_ID) ||
        target.closest('#' + TOAST_ID) ||
        target.closest('[data-no-drag]') ||
        target.closest('[data-testid="conversation-archive-button"]') ||
        target.closest('[data-testid="conversation-kebab"]') ||
        target.closest('[data-testid="project-header"]') ||
        target.closest('.ag-av-card-action-btn') ||
        target.closest('input, textarea, [contenteditable="true"]')
      ) {
        return;
      }

      const nativeRow = target.closest('[data-testid="conversation-list-sidebar"] [data-sidebar-row-id]');
      if (nativeRow) {
        const cid = nativeRow.getAttribute('data-sidebar-row-id') || '';
        if (!cid) return;
        ensureStoreSubscription();
        const st = cachedStore && typeof cachedStore.getState === 'function' ? cachedStore.getState() || {} : {};
        const s = st.trajectorySummaries && st.trajectorySummaries.summaries ? st.trajectorySummaries.summaries[cid] : null;
        const reduxPid = normalizeProjId(s && s.trajectoryMetadata && s.trajectoryMetadata.projectId);
        const secId = String(nativeRow.getAttribute('data-sidebar-section-id') || '').trim();
        const sectionPid = !isExcludedSidebarSectionId(secId)
          ? (secId === 'standalone' ? STANDALONE_ID : secId)
          : '';
        const effPid = state.overrides[cid]
          ? normalizeProjId(state.overrides[cid])
          : (sectionPid || reduxPid);
        const nativePid = (state.originals && state.originals[cid]) || effPid;
        const title = extractNativeRowTitle(nativeRow, cid, st);
        dragState = {
          cascadeId: cid,
          title,
          nativeProjectId: nativePid,
          effectiveProjectId: effPid,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
          inAv: false,
        };
        return;
      }

      const avCard = target.closest('.ag-av-card[data-cascade-id]');
      if (avCard) {
        const cid = avCard.getAttribute('data-cascade-id') || '';
        if (!cid) return;
        const titleEl = avCard.querySelector('.ag-av-title');
        const title = (titleEl && titleEl.textContent ? titleEl.textContent.trim() : '') || cid;
        ensureStoreSubscription();
        const st = cachedStore && typeof cachedStore.getState === 'function' ? cachedStore.getState() || {} : {};
        const s = st.trajectorySummaries && st.trajectorySummaries.summaries ? st.trajectorySummaries.summaries[cid] : null;
        const reduxPid = normalizeProjId(s && s.trajectoryMetadata && s.trajectoryMetadata.projectId);
        const nativePid = (state.originals && state.originals[cid]) || reduxPid;
        const effPid = state.overrides[cid] ? normalizeProjId(state.overrides[cid]) : reduxPid;
        dragState = {
          cascadeId: cid,
          title,
          nativeProjectId: nativePid,
          effectiveProjectId: effPid,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
          inAv: true,
        };
      }
    }

    function handlePointerMove(e) {
      if (!dragState) return;
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      const snap = getLiveSnapshot();
      if (!dragState.active) {
        if (dx * dx + dy * dy < 36) return;
        dragState.active = true;
        if (dragState.inAv) showDropDockForActivityView();
        else markNativeDropReadyTargets(normalizeProjId(dragState.effectiveProjectId), snap.projectNameById);
      } else if (!dragState.inAv) {
        markNativeDropReadyTargets(normalizeProjId(dragState.effectiveProjectId), snap.projectNameById);
      }

      const target = resolveNativeDropTarget(
        { x: e.clientX, y: e.clientY },
        dragState,
        snap.projectNameById,
        document
      );

      if (hoveredDropEl && (!target || target.el !== hoveredDropEl)) {
        try { hoveredDropEl.removeAttribute(DROP_HOVER_ATTR); } catch {}
        hoveredDropEl = null;
        hoveredDropInfo = null;
      }
      if (target && target.el) {
        hoveredDropEl = target.el;
        hoveredDropInfo = target;
        try { hoveredDropEl.setAttribute(DROP_HOVER_ATTR, '1'); } catch {}
      }

      const nativeShieldActive = !dragState.inAv && Boolean(document.querySelector('[data-testid="pointer-drag-shield"]'));
      if (!target && nativeShieldActive) {
        hideDragBadge();
        return;
      }

      const badge = ensureDragBadge();
      if (target) {
        badge.setAttribute('data-ready', '1');
        if (target.projectId === RESTORE_TARGET_ID) {
          badge.textContent = '松手' + target.projectName;
        } else if (target.projectId === STANDALONE_ID) {
          badge.textContent = '松手移出至「未归类」';
        } else {
          badge.textContent = '松手移入「' + target.projectName + '」';
        }
      } else {
        badge.removeAttribute('data-ready');
        badge.textContent = (dragState.inAv ? '拖到顶部项目栏松手归入 · ' : '拖到目标项目松手移入 · ') + dragState.title;
      }
      badge.style.display = 'block';
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 800;
      badge.style.left = Math.max(8, Math.min(vw - (badge.offsetWidth || 190) - 8, e.clientX + 14)) + 'px';
      badge.style.top = Math.max(8, Math.min(vh - (badge.offsetHeight || 28) - 8, e.clientY + 14)) + 'px';
    }

    function handlePointerUp() {
      if (!dragState) return;
      const wasActive = dragState.active;
      const dragged = {
        cascadeId: dragState.cascadeId,
        nativeProjectId: dragState.nativeProjectId,
      };
      const targetInfo = hoveredDropInfo ? {
        projectId: hoveredDropInfo.projectId,
        projectName: hoveredDropInfo.projectName,
        isNativeHeader: Boolean(hoveredDropInfo.isNativeHeader),
      } : null;
      cancelDrag();

      if (wasActive && targetInfo && targetInfo.projectId) {
        setTimeout(function () {
          commitConversationMove(
            dragged.cascadeId,
            dragged.nativeProjectId,
            targetInfo.projectId,
            targetInfo.projectName,
            { expandTarget: true }
          );
        }, 20);
      }
    }

    function handleKeyDown(e) {
      if (e && e.key === 'Escape') {
        cancelDrag();
      }
    }

    const unsubWorkbenchPrefs = (window.__AGY_WORKBENCH_PREFS__ && typeof window.__AGY_WORKBENCH_PREFS__.subscribe === 'function')
      ? window.__AGY_WORKBENCH_PREFS__.subscribe(function () {
          if (!isDragEnabled()) cancelDrag();
        })
      : null;

    function destroy() {
      if (typeof unsubWorkbenchPrefs === 'function') {
        try { unsubWorkbenchPrefs(); } catch {}
      }
      if (guardTimer !== null) { clearInterval(guardTimer); guardTimer = null; }
      if (toastTimer !== null) { clearTimeout(toastTimer); toastTimer = null; }
      if (typeof storeUnsub === 'function') {
        try { storeUnsub(); } catch {}
        storeUnsub = null;
      }
      try {
        window.removeEventListener('pointerdown', handlePointerDown, true);
        window.removeEventListener('pointermove', handlePointerMove, true);
        window.removeEventListener('pointerup', handlePointerUp, true);
        window.removeEventListener('pointercancel', cancelDrag, true);
        window.removeEventListener('resize', cancelDrag);
        window.removeEventListener('blur', cancelDrag);
        document.removeEventListener('keydown', handleKeyDown, true);
      } catch {}

      cancelDrag();
      cleanupLegacyNodes();

      const ids = [DROP_DOCK_ID, DRAG_BADGE_ID, TOAST_ID, STYLE_ID];
      for (let i = 0; i < ids.length; i++) {
        try {
          const el = document.getElementById(ids[i]);
          if (el && el.parentNode) el.parentNode.removeChild(el);
        } catch {}
      }
      dropDockEl = null;
      dragBadgeEl = null;
      toastEl = null;

      window[INSTALLED_FLAG] = false;
      if (window[GLOBAL_KEY]) {
        delete window[GLOBAL_KEY];
      }
      return true;
    }

    cleanupLegacyNodes();
    injectStyles();

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('pointermove', handlePointerMove, true);
    window.addEventListener('pointerup', handlePointerUp, true);
    window.addEventListener('pointercancel', cancelDrag, true);
    window.addEventListener('resize', cancelDrag);
    window.addEventListener('blur', cancelDrag);
    document.addEventListener('keydown', handleKeyDown, true);

    ensureStoreSubscription();
    syncReduxOverrides();
    syncActivityViewBadges();

    guardTimer = setInterval(function () {
      cleanupLegacyNodes();
      syncReduxOverrides();
      syncActivityViewBadges();
    }, 1500);

    window[GLOBAL_KEY] = {
      STORAGE_KEY,
      STANDALONE_ID,
      RESTORE_TARGET_ID,
      getState: function () { return normalizeViewState(state); },
      getSnapshot: getLiveSnapshot,
      moveConversation: function (cascadeId, targetProjectId, targetProjectName, opts) {
        return commitConversationMove(cascadeId, '', targetProjectId, targetProjectName, opts);
      },
      syncReduxOverrides,
      syncActivityViewBadges,
      destroy,
    };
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
      STORAGE_KEY,
      STANDALONE_ID,
      RESTORE_TARGET_ID,
      DROP_DOCK_ID,
      DRAG_BADGE_ID,
      TOAST_ID,
      STYLE_ID,
      normalizeProjId,
      toReduxProjectId,
      normalizeViewState,
      setProjectOverrideInState,
      computeReduxPatches,
      resolveNativeDropTarget,
    };
  }
})();
