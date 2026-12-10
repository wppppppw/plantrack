(function (root) {
  'use strict';

  const PT = root.PlanTracker || {};
  const Model = PT.Model;
  const Query = PT.Query;
  const Storage = PT.Storage;
  const Charts = PT.Charts;
  const Views = PT.Views;
  const Cloud = PT.Cloud;

  const esc = Charts.escapeHtml;

  const VIEW_META = {
    dashboard: { title: '进度查询与总览', subtitle: '多维检索计划进度、监控逾期风险与 14 天推进趋势' },
    table: { title: '计划总表', subtitle: '结构化管理所有计划，支持行内展开子任务与快捷打卡' },
    calendar: { title: '日历日程', subtitle: '按月纵览起止排期与截止日，聚焦每日待办事项' },
    board: { title: '状态看板', subtitle: '拖拽卡片流转任务阶段，实时同步进度时间线' }
  };

  const appState = {
    plans: [],
    categories: [],
    theme: 'light',
    isDemoMode: true,
    activeView: 'dashboard',
    selectedPlanId: null,
    selectedDate: Model.formatLocalDate(new Date()),
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    expandedPlanIds: {},
    filters: Query.createDefaultFilters(),
    editingPlanId: null,
    modalSubtasks: [],
    draggedPlanId: null,
    isComposing: false,
    showAdvancedFilters: false,
    sidebarCollapsed: false,
    authMode: 'login',
    cloud: {
      user: null,
      status: 'offline', // offline | syncing | synced | pending | error
      realtimeStatus: 'CLOSED',
      lastSyncedAt: null,
      lastError: '',
      pendingCount: 0
    }
  };

  function getToday() {
    return Model.formatLocalDate(new Date());
  }

  function formatTimeShort(date) {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    return (
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0') +
      ':' +
      String(d.getSeconds()).padStart(2, '0')
    );
  }

  function persist() {
    Storage.saveState({
      theme: appState.theme,
      isDemoMode: appState.isDemoMode,
      categories: appState.categories,
      plans: appState.plans
    });
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', appState.theme);
    const btn = document.getElementById('theme-toggle-btn');
    if (btn) {
      const isDark = appState.theme === 'dark';
      btn.setAttribute('title', isDark ? '切换为浅色外观' : '切换为深色外观');
      btn.setAttribute('aria-label', isDark ? '切换为浅色外观' : '切换为深色外观');
      btn.innerHTML = isDark
        ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
        : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    }
  }

  let toastTimer = null;
  function showToast(message, type) {
    const el = document.getElementById('toast-container');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast show ' + (type || 'info');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2800);
  }

  function resetViewportScroll() {
    window.scrollTo(0, 0);
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }

  function findPlan(planId) {
    return (
      appState.plans.find(function (p) {
        return p.id === planId;
      }) || null
    );
  }

  function replacePlan(updatedPlan, skipCloudPush) {
    const idx = appState.plans.findIndex(function (p) {
      return p.id === updatedPlan.id;
    });
    if (idx !== -1) {
      appState.plans[idx] = updatedPlan;
      persist();
      if (!skipCloudPush) {
        cloudSyncPlanUpsert(updatedPlan);
      }
    }
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  /* ==================== Cloud Sync Layer ==================== */

  function isCloudSignedIn() {
    return Boolean(Cloud && appState.cloud.user && appState.cloud.user.id);
  }

  function renderCloudStatusUI() {
    const c = appState.cloud;
    const pill = document.getElementById('cloud-sync-pill');
    const sidebarCard = document.getElementById('sidebar-cloud-card');
    const authModal = document.getElementById('auth-modal');

    let dotClass = 'offline';
    let pillText = '云同步 · 未登录';
    let sideTitle = '未开启云端同步';
    let sideSub = '点击登录，实现手机电脑实时共用进度';

    if (c.user) {
      sideTitle = c.user.email || '已登录云端账号';
      if (c.status === 'syncing') {
        dotClass = 'syncing';
        pillText = '同步中…';
        sideSub = '正在与 Supabase 云端同步…';
      } else if (c.status === 'pending' || c.pendingCount > 0) {
        dotClass = 'pending';
        pillText = '待同步 (' + c.pendingCount + ')';
        sideSub = '离线修改已暂存本地，联网自动补传';
      } else if (c.status === 'error') {
        dotClass = 'error';
        pillText = '同步重试';
        sideSub = c.lastError || '网络异常，点击重试同步';
      } else {
        dotClass = 'synced';
        const rtLive = c.realtimeStatus === 'SUBSCRIBED';
        pillText = rtLive ? '已实时同步' : '云端已同步';
        sideSub = (rtLive ? '实时通道在线' : '已连接云端') + (c.lastSyncedAt ? ' · ' + formatTimeShort(c.lastSyncedAt) : '');
      }
    }

    if (pill) {
      pill.innerHTML = '<span class="sync-dot ' + dotClass + '"></span><span>' + esc(pillText) + '</span>';
      pill.setAttribute('data-sync-state', dotClass);
    }

    if (sidebarCard) {
      sidebarCard.innerHTML =
        '<div class="cloud-card-top">' +
        '<span class="sync-dot ' + dotClass + '"></span>' +
        '<strong class="cloud-card-title">' + esc(sideTitle) + '</strong>' +
        '</div>' +
        '<div class="cloud-card-sub">' + esc(sideSub) + '</div>';
    }

    if (authModal && authModal.classList.contains('is-open')) {
      renderAuthModalBody();
    }
  }

  function renderAuthModalBody() {
    const body = document.getElementById('auth-modal-body');
    if (!body) return;

    const c = appState.cloud;
    if (c.user) {
      const rtText =
        c.realtimeStatus === 'SUBSCRIBED'
          ? '实时推送在线（手机/电脑秒级互通）'
          : '正在连接实时通道…';
      body.innerHTML =
        '<div class="cloud-account-box">' +
        '<div class="cloud-account-email">' +
        '<span class="sync-dot ' + (c.status === 'error' ? 'error' : 'synced') + '"></span>' +
        '<div><strong>' + esc(c.user.email) + '</strong><div class="muted-hint">' + esc(rtText) + '</div></div>' +
        '</div>' +
        '<div class="cloud-meta-grid">' +
        '<div><span class="muted-hint">最近同步</span><strong>' + (c.lastSyncedAt ? esc(formatTimeShort(c.lastSyncedAt)) : '刚刚') + '</strong></div>' +
        '<div><span class="muted-hint">本地待传队列</span><strong>' + c.pendingCount + ' 条</strong></div>' +
        '</div>' +
        '</div>' +
        (c.lastError ? '<div class="auth-error-msg">' + esc(c.lastError) + '</div>' : '') +
        '<div class="btn-row">' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="cloud-sync-now">立即双向同步</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="cloud-push-all">将当前本地覆盖到云端</button>' +
        '</div>' +
        '<hr class="modal-divider" />' +
        '<div class="mobile-guide-box">' +
        '<h4>手机共同进度使用说明</h4>' +
        '<p>在手机浏览器打开同一网址并登录账号 <strong>' + esc(c.user.email) + '</strong>，即可与电脑实时同步全部计划、子任务、打卡与时间线。支持在手机 Safari / Chrome 点击「添加到主屏幕」作为独立 App 使用。</p>' +
        '</div>' +
        '<div class="modal-footer">' +
        '<button type="button" class="btn btn-danger-soft btn-sm" data-action="cloud-sign-out">退出云端登录</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-action="close-modal" data-modal-id="auth-modal">关闭</button>' +
        '</div>';
      return;
    }

    const isRegister = appState.authMode === 'register';
    body.innerHTML =
      '<p class="data-summary-box">手机和电脑登录同一个邮箱账号，即可通过 Supabase 云端数据库与实时订阅实现进度秒级互通；断网时仍可本地记录，联网自动补传。</p>' +
      '<div class="auth-tabs">' +
      '<button type="button" class="auth-tab' + (!isRegister ? ' is-active' : '') + '" data-action="switch-auth-mode" data-mode="login">登录已有账号</button>' +
      '<button type="button" class="auth-tab' + (isRegister ? ' is-active' : '') + '" data-action="switch-auth-mode" data-mode="register">注册新账号</button>' +
      '</div>' +
      '<form id="cloud-auth-form" class="auth-form">' +
      '<div class="form-group">' +
      '<label for="auth-email">邮箱账号</label>' +
      '<input type="email" id="auth-email" name="email" placeholder="例如：yourname@qq.com" required autocomplete="email" />' +
      '</div>' +
      '<div class="form-group">' +
      '<label for="auth-password">密码（至少 6 位）</label>' +
      '<input type="password" id="auth-password" name="password" placeholder="请输入 6 位以上密码" minlength="6" required autocomplete="' + (isRegister ? 'new-password' : 'current-password') + '" />' +
      '</div>' +
      '<div id="auth-form-error" class="auth-error-msg" hidden></div>' +
      '<div class="modal-footer compact">' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="close-modal" data-modal-id="auth-modal">暂不登录</button>' +
      '<button type="submit" class="btn btn-primary btn-sm" id="auth-submit-btn">' + (isRegister ? '注册并开启云同步' : '登录并同步进度') + '</button>' +
      '</div>' +
      '</form>';
  }

  function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (!modal) return;
    renderAuthModalBody();
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(function () {
      const emailInput = document.getElementById('auth-email');
      if (emailInput) emailInput.focus();
    }, 30);
  }

  async function cloudSyncPlanUpsert(plan) {
    if (!isCloudSignedIn()) return;
    appState.cloud.status = 'syncing';
    renderCloudStatusUI();
    try {
      await Cloud.upsertPlan(plan, appState.cloud.user.id);
      appState.cloud.status = 'synced';
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.lastError = '';
    } catch (e) {
      const ops = Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: plan.id });
      appState.cloud.pendingCount = ops.length;
      appState.cloud.status = 'pending';
      appState.cloud.lastError = '写入失败，已暂存本地等待重传';
    }
    renderCloudStatusUI();
  }

  async function cloudSyncPlanDelete(planId) {
    if (!isCloudSignedIn()) return;
    appState.cloud.status = 'syncing';
    renderCloudStatusUI();
    try {
      await Cloud.deletePlan(planId, appState.cloud.user.id);
      appState.cloud.status = 'synced';
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.lastError = '';
    } catch (e) {
      const ops = Cloud.enqueuePendingOp({ entity: 'plan', action: 'delete', id: planId });
      appState.cloud.pendingCount = ops.length;
      appState.cloud.status = 'pending';
      appState.cloud.lastError = '删除同步失败，已加入重传队列';
    }
    renderCloudStatusUI();
  }

  async function cloudSyncCategoryUpsert(cat, sortOrder) {
    if (!isCloudSignedIn()) return;
    try {
      await Cloud.upsertCategory(cat, sortOrder, appState.cloud.user.id);
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.status = 'synced';
    } catch (e) {
      const ops = Cloud.enqueuePendingOp({ entity: 'category', action: 'upsert', id: cat.id });
      appState.cloud.pendingCount = ops.length;
      appState.cloud.status = 'pending';
    }
    renderCloudStatusUI();
  }

  async function cloudSyncCategoryDelete(catId) {
    if (!isCloudSignedIn()) return;
    try {
      await Cloud.deleteCategory(catId, appState.cloud.user.id);
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.status = 'synced';
    } catch (e) {
      const ops = Cloud.enqueuePendingOp({ entity: 'category', action: 'delete', id: catId });
      appState.cloud.pendingCount = ops.length;
      appState.cloud.status = 'pending';
    }
    renderCloudStatusUI();
  }

  async function cloudSyncFullSnapshot(replaceRemote) {
    if (!isCloudSignedIn()) return;
    appState.cloud.status = 'syncing';
    renderCloudStatusUI();
    try {
      await Cloud.pushFullSnapshot(appState.categories, appState.plans, appState.cloud.user.id, replaceRemote);
      Cloud.savePendingOps([]);
      appState.cloud.pendingCount = 0;
      appState.cloud.status = 'synced';
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.lastError = '';
    } catch (e) {
      appState.cloud.status = 'error';
      appState.cloud.lastError = e.message || '全量同步失败';
    }
    renderCloudStatusUI();
  }

  function applyRealtimePlanPayload(payload) {
    if (!payload) return;
    const eventType = payload.eventType;
    let changed = false;

    if (eventType === 'DELETE') {
      const oldId = payload.old && payload.old.id;
      if (oldId) {
        const prevLen = appState.plans.length;
        appState.plans = appState.plans.filter(function (p) { return p.id !== oldId; });
        if (appState.selectedPlanId === oldId) appState.selectedPlanId = null;
        changed = appState.plans.length !== prevLen;
      }
    } else if (payload.new && payload.new.id) {
      const incoming = Cloud.rowToPlan(payload.new);
      const idx = appState.plans.findIndex(function (p) { return p.id === incoming.id; });
      if (idx === -1) {
        appState.plans.unshift(incoming);
        changed = true;
      } else {
        const localUpdated = appState.plans[idx].updatedAt || '';
        if (!localUpdated || incoming.updatedAt >= localUpdated) {
          appState.plans[idx] = incoming;
          changed = true;
        }
      }
    }

    if (changed) {
      appState.isDemoMode = false;
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.status = 'synced';
      persist();
      renderAllPreservingSearchFocus();
      renderCloudStatusUI();
    }
  }

  function applyRealtimeCategoryPayload(payload) {
    if (!payload) return;
    const eventType = payload.eventType;
    let changed = false;

    if (eventType === 'DELETE') {
      const oldId = payload.old && payload.old.id;
      if (oldId && appState.categories.length > 1) {
        appState.categories = appState.categories.filter(function (c) { return c.id !== oldId; });
        changed = true;
      }
    } else if (payload.new && payload.new.id) {
      const incoming = Cloud.rowToCategory(payload.new);
      const idx = appState.categories.findIndex(function (c) { return c.id === incoming.id; });
      if (idx === -1) {
        appState.categories.push(incoming);
      } else {
        appState.categories[idx] = incoming;
      }
      changed = true;
    }

    if (changed) {
      appState.cloud.lastSyncedAt = new Date();
      persist();
      renderAllPreservingSearchFocus();
      renderCloudStatusUI();
    }
  }

  async function syncWithCloud(isInitialBootstrap) {
    if (!isCloudSignedIn()) return;
    const userId = appState.cloud.user.id;
    appState.cloud.status = 'syncing';
    renderCloudStatusUI();

    try {
      // 1. Pull cloud truth first so stale offline ops never overwrite newer remote edits
      const remote = await Cloud.pullAll(userId);
      const remoteEmpty = remote.plans.length === 0 && remote.categories.length === 0;

      if (remoteEmpty && isInitialBootstrap) {
        // Brand-new cloud account: bootstrap cloud with current local categories & plans
        await Cloud.pushFullSnapshot(appState.categories, appState.plans, userId, false);
        Cloud.savePendingOps([]);
        appState.cloud.pendingCount = 0;
        appState.cloud.status = 'synced';
        appState.cloud.lastSyncedAt = new Date();
        appState.cloud.lastError = '';
        renderAllPreservingSearchFocus();
        renderCloudStatusUI();
        showToast('首次登录：已将当前计划同步到云端！', 'success');
        return;
      }

      // 2. Prune stale pending ops that lag behind remote updatedAt / queuedAt and write back
      const rawPendingOps = Cloud.loadPendingOps();
      const validPendingOps = Cloud.filterStalePendingOps(rawPendingOps, appState.plans, remote.plans);
      Cloud.savePendingOps(validPendingOps);

      // 3. Flush only the surviving valid pending ops
      const flushRes = await Cloud.flushPendingOps(userId, appState.categories, appState.plans);

      // 4. Merge categories & plans using validPendingOps (so just-flushed edits/deletes are not rolled back by step 1 snapshot) and persist
      if (remote.categories.length > 0) {
        const localCatById = {};
        appState.categories.forEach(function (c) { localCatById[c.id] = c; });
        const catPendingMap = {};
        validPendingOps.forEach(function (op) {
          if (op.entity === 'category') catPendingMap[op.id] = op;
        });
        const mergedCats = [];
        const seenCats = {};
        remote.categories.forEach(function (rc) {
          const pending = catPendingMap[rc.id];
          if (pending && pending.action === 'delete') {
            seenCats[rc.id] = true;
            return;
          }
          mergedCats.push(pending && pending.action === 'upsert' && localCatById[rc.id] ? localCatById[rc.id] : rc);
          seenCats[rc.id] = true;
        });
        Object.keys(catPendingMap).forEach(function (cid) {
          if (!seenCats[cid] && catPendingMap[cid].action === 'upsert' && localCatById[cid]) {
            mergedCats.push(localCatById[cid]);
          }
        });
        if (mergedCats.length > 0) {
          appState.categories = mergedCats;
        }
      }

      appState.plans = Cloud.mergePlansByUpdatedAt(appState.plans, remote.plans, validPendingOps);
      if (remote.plans.length > 0) {
        appState.isDemoMode = false;
      }

      persist();
      const remainingCount = flushRes.remaining;
      appState.cloud.status = remainingCount > 0 ? 'pending' : 'synced';
      appState.cloud.pendingCount = remainingCount;
      appState.cloud.lastSyncedAt = new Date();
      appState.cloud.lastError = '';
      renderAllPreservingSearchFocus();
      renderCloudStatusUI();
    } catch (e) {
      appState.cloud.status = 'error';
      appState.cloud.lastError = e.message || '同步失败，请稍后重试';
      renderCloudStatusUI();
    }
  }

  async function activateCloudSession(user, isFreshLogin) {
    appState.cloud.user = user;
    appState.cloud.pendingCount = Cloud ? Cloud.loadPendingOps().length : 0;
    renderCloudStatusUI();

    Cloud.subscribeRealtime(user.id, {
      onPlanChange: applyRealtimePlanPayload,
      onCategoryChange: applyRealtimeCategoryPayload,
      onStatus: function (st) {
        appState.cloud.realtimeStatus = st;
        renderCloudStatusUI();
      }
    });

    await syncWithCloud(Boolean(isFreshLogin));
  }

  function renderAllPreservingSearchFocus() {
    const active = document.activeElement;
    if (active && active.id === 'query-keyword') {
      renderHeaderAndNav();
      updateKeywordFilteredSectionOnly();
      renderDrawer();
    } else {
      renderAll();
    }
  }

  /* ==================== Core UI Rendering ==================== */

  function renderHeaderAndNav() {
    const meta = VIEW_META[appState.activeView] || VIEW_META.dashboard;
    const titleEl = document.getElementById('view-title');
    const subEl = document.getElementById('view-subtitle');
    if (titleEl) titleEl.textContent = meta.title;
    if (subEl) subEl.textContent = meta.subtitle;

    document.querySelectorAll('.nav-item[data-view], .mobile-nav-btn[data-view]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-view') === appState.activeView);
    });

    const analytics = Query.computeAnalytics(appState.plans, appState.categories, getToday());
    const alertBadge = document.getElementById('nav-alert-badge');
    if (alertBadge) {
      if (analytics.alertTotalCount > 0) {
        alertBadge.textContent = String(analytics.alertTotalCount);
        alertBadge.hidden = false;
      } else {
        alertBadge.hidden = true;
      }
    }

    const totalBadge = document.getElementById('nav-total-badge');
    if (totalBadge) {
      totalBadge.textContent = String(analytics.totalPlans);
    }

    const demoBar = document.getElementById('demo-mode-pill');
    if (demoBar) {
      demoBar.hidden = !appState.isDemoMode;
    }

    renderSidebarCategories();
    renderCloudStatusUI();
  }

  function renderSidebarCategories() {
    const host = document.getElementById('sidebar-categories-list');
    if (!host) return;
    const activeCat = appState.filters.categoryId || 'all';
    const counts = {};
    appState.plans.forEach(function (p) {
      counts[p.categoryId] = (counts[p.categoryId] || 0) + 1;
    });

    const items = [
      '<button type="button" class="nav-item nav-cat-item' + (activeCat === 'all' ? ' is-active' : '') + '" data-action="sidebar-filter-category" data-category-id="all">' +
      '<span class="color-dot all-dot"></span>' +
      '<span class="nav-item-text">全部分类</span>' +
      '<span class="nav-badge">' + appState.plans.length + '</span>' +
      '</button>'
    ];

    appState.categories.forEach(function (cat) {
      items.push(
        '<button type="button" class="nav-item nav-cat-item' + (activeCat === cat.id ? ' is-active' : '') + '" data-action="sidebar-filter-category" data-category-id="' + esc(cat.id) + '">' +
        '<span class="color-dot" style="background:' + esc(cat.color) + '"></span>' +
        '<span class="nav-item-text">' + esc(cat.name) + '</span>' +
        '<span class="nav-badge">' + (counts[cat.id] || 0) + '</span>' +
        '</button>'
      );
    });
    host.innerHTML = items.join('');
  }

  function renderMainView() {
    renderSidebarCategories();
    const host = document.getElementById('main-view-host');
    if (!host) return;
    const today = getToday();

    if (appState.activeView === 'dashboard') {
      host.innerHTML = Views.renderDashboardView(appState, today);
    } else if (appState.activeView === 'table') {
      host.innerHTML = Views.renderTableView(appState, today);
    } else if (appState.activeView === 'calendar') {
      host.innerHTML = Views.renderCalendarView(appState, today);
    } else if (appState.activeView === 'board') {
      host.innerHTML = Views.renderBoardView(appState, today);
    }
  }

  function updateKeywordFilteredSectionOnly() {
    const today = getToday();
    if (appState.activeView === 'dashboard') {
      const filtered = Query.filterAndSortPlans(appState.plans, appState.filters, today);
      const host = document.getElementById('query-results-host');
      const countEl = document.getElementById('query-result-count');
      if (host) host.innerHTML = Views.renderQueryResultsHtml(filtered, appState.plans.length, appState, today);
      if (countEl) countEl.textContent = '命中 ' + filtered.length + ' / ' + appState.plans.length + ' 条';
    } else if (appState.activeView === 'table') {
      const filtered = Query.filterAndSortPlans(appState.plans, appState.filters, today);
      const tbody = document.getElementById('plan-table-tbody');
      const countEl = document.getElementById('table-result-count');
      const chipsHost = document.getElementById('table-chips-host');
      const catMap = {};
      appState.categories.forEach(function (c) { catMap[c.id] = c; });
      if (tbody) tbody.innerHTML = Views.renderTableBodyHtml(filtered, appState, today);
      if (countEl) countEl.textContent = '共 ' + filtered.length + ' 条';
      if (chipsHost) chipsHost.innerHTML = Views.renderFilterChips(appState.filters, catMap);
    } else if (appState.activeView === 'board') {
      const boardInput = document.getElementById('query-keyword');
      const selStart = boardInput ? boardInput.selectionStart : null;
      renderMainView();
      const restored = document.getElementById('query-keyword');
      if (restored && selStart !== null) {
        restored.focus();
        restored.setSelectionRange(selStart, selStart);
      }
    }
  }

  function renderDrawer() {
    const backdrop = document.getElementById('drawer-backdrop');
    const panel = document.getElementById('detail-drawer');
    if (!backdrop || !panel) return;

    const plan = appState.selectedPlanId ? findPlan(appState.selectedPlanId) : null;
    if (!plan) {
      backdrop.classList.remove('is-open');
      panel.classList.remove('is-open');
      panel.setAttribute('aria-hidden', 'true');
      return;
    }

    panel.innerHTML = Views.renderDetailDrawer(plan, appState.categories, getToday());
    backdrop.classList.add('is-open');
    panel.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
  }

  function renderAll() {
    renderHeaderAndNav();
    renderMainView();
    renderDrawer();
  }

  function readDrawerCheckinNote() {
    const input = document.getElementById('drawer-checkin-note');
    return input ? input.value.trim() : '';
  }

  function openPlanModal(planId, prefill) {
    const modal = document.getElementById('plan-modal');
    const titleEl = document.getElementById('plan-modal-title');
    const form = document.getElementById('plan-form');
    if (!modal || !form) return;

    const existing = planId ? findPlan(planId) : null;
    appState.editingPlanId = existing ? existing.id : null;
    titleEl.textContent = existing ? '编辑计划 · ' + existing.code : '新建计划';

    const catSelect = form.elements.categoryId;
    catSelect.innerHTML = appState.categories
      .map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
      })
      .join('');

    const defaults = prefill || {};
    form.elements.title.value = existing ? existing.title : '';
    form.elements.description.value = existing ? existing.description : '';
    form.elements.categoryId.value = existing
      ? existing.categoryId
      : appState.categories[0]
      ? appState.categories[0].id
      : 'cat_study';
    form.elements.priority.value = existing ? existing.priority : 'medium';
    form.elements.status.value = existing ? existing.status : defaults.status || 'not_started';
    form.elements.startDate.value = existing ? existing.startDate : defaults.startDate || getToday();
    form.elements.endDate.value = existing ? existing.endDate : defaults.endDate || '';
    form.elements.progressMode.value = existing ? existing.progressMode : 'subtasks';

    const m = existing ? Model.normalizeMetric(existing.metric) : { current: 0, target: 30, unit: '天', step: 1 };
    form.elements.metricCurrent.value = String(m.current);
    form.elements.metricTarget.value = String(m.target);
    form.elements.metricUnit.value = m.unit;
    form.elements.metricStep.value = String(m.step);

    const mp = existing ? existing.manualProgress : 0;
    form.elements.manualProgress.value = String(mp);
    const mpLabel = document.getElementById('modal-manual-label');
    if (mpLabel) mpLabel.textContent = mp + '%';

    appState.modalSubtasks = existing
      ? existing.subtasks.map(function (s) { return Object.assign({}, s); })
      : [];
    renderModalSubtasks();
    syncModalProgressModeSections(form.elements.progressMode.value);

    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(function () {
      form.elements.title.focus();
    }, 30);
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function syncModalProgressModeSections(mode) {
    document.querySelectorAll('.mode-config-pane').forEach(function (el) {
      el.hidden = el.getAttribute('data-mode-pane') !== mode;
    });
  }

  function renderModalSubtasks() {
    const listEl = document.getElementById('modal-subtasks-list');
    if (!listEl) return;
    if (appState.modalSubtasks.length === 0) {
      listEl.innerHTML = '<div class="muted-hint">暂未添加子任务，可在下方输入并添加</div>';
      return;
    }
    listEl.innerHTML = appState.modalSubtasks
      .map(function (st, idx) {
        return (
          '<div class="modal-st-item">' +
          '<label class="modal-st-check">' +
          '<input type="checkbox" data-action="modal-st-toggle" data-idx="' + idx + '"' + (st.done ? ' checked' : '') + ' />' +
          '<span>' + esc(st.title) + '</span>' +
          '</label>' +
          '<button type="button" class="icon-btn xs danger" data-action="modal-st-remove" data-idx="' + idx + '" aria-label="删除子任务">&times;</button>' +
          '</div>'
        );
      })
      .join('');
  }

  function openCategoryModal() {
    const modal = document.getElementById('category-modal');
    if (!modal) return;
    renderCategoryManagerList();
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function renderCategoryManagerList() {
    const listEl = document.getElementById('category-manager-list');
    const swatchHost = document.getElementById('category-color-swatches');
    if (swatchHost && !swatchHost.dataset.ready) {
      swatchHost.innerHTML = Storage.CATEGORY_COLORS.map(function (color, i) {
        return (
          '<label class="color-swatch-opt">' +
          '<input type="radio" name="catColor" value="' + color + '"' + (i === 0 ? ' checked' : '') + ' />' +
          '<span style="background:' + color + '"></span>' +
          '</label>'
        );
      }).join('');
      swatchHost.dataset.ready = '1';
    }
    if (!listEl) return;
    listEl.innerHTML = appState.categories
      .map(function (cat) {
        const count = appState.plans.filter(function (p) { return p.categoryId === cat.id; }).length;
        return (
          '<div class="cat-manage-row">' +
          '<div class="cat-manage-info">' +
          '<span class="color-dot lg" style="background:' + esc(cat.color) + '"></span>' +
          '<strong>' + esc(cat.name) + '</strong>' +
          '<span class="muted-hint">(' + count + ' 项计划)</span>' +
          '</div>' +
          '<div class="cat-manage-actions">' +
          (appState.categories.length > 1
            ? '<button type="button" class="btn btn-xs btn-ghost danger" data-action="delete-category" data-category-id="' + esc(cat.id) + '">删除</button>'
            : '<span class="muted-hint">至少保留 1 个</span>') +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function openDataModal() {
    const modal = document.getElementById('data-modal');
    if (!modal) return;
    const summaryEl = document.getElementById('data-modal-summary');
    if (summaryEl) {
      summaryEl.textContent =
        '当前包含 ' +
        appState.plans.length +
        ' 条计划、' +
        appState.categories.length +
        ' 个分类' +
        (isCloudSignedIn() ? '（已开启 Supabase 实时云同步）' : '（当前为本地浏览器存储模式）') +
        '。建议定期导出 JSON 备份文件。';
    }
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
  }

  function applyDatePreset(preset) {
    const today = getToday();
    if (preset === 'today') {
      appState.filters.dateFrom = today;
      appState.filters.dateTo = today;
    } else if (preset === 'week') {
      const now = new Date();
      const weekday = (now.getDay() + 6) % 7;
      appState.filters.dateFrom = Model.addDays(today, -weekday);
      appState.filters.dateTo = Model.addDays(today, 6 - weekday);
    } else if (preset === 'month') {
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      appState.filters.dateFrom = Model.formatLocalDate(first);
      appState.filters.dateTo = Model.formatLocalDate(last);
    }
    renderMainView();
  }

  function handleActionClick(target, event) {
    const action = target.getAttribute('data-action');
    if (!action) return;

    if (action === 'open-auth-modal') {
      openAuthModal();
      return;
    }
    if (action === 'switch-auth-mode') {
      appState.authMode = target.getAttribute('data-mode') || 'login';
      renderAuthModalBody();
      return;
    }
    if (action === 'cloud-sync-now') {
      syncWithCloud(false).then(function () {
        if (appState.cloud.status === 'synced') showToast('双向同步完成', 'success');
      });
      return;
    }
    if (action === 'cloud-push-all') {
      if (!window.confirm('将用当前设备的计划和分类覆盖云端数据，确认继续吗？')) return;
      cloudSyncFullSnapshot(true).then(function () {
        if (appState.cloud.status === 'synced') showToast('已将当前本地数据同步覆盖到云端', 'success');
      });
      return;
    }
    if (action === 'cloud-sign-out') {
      Cloud.signOut().then(function () {
        appState.cloud.user = null;
        appState.cloud.status = 'offline';
        appState.cloud.realtimeStatus = 'CLOSED';
        appState.cloud.pendingCount = 0;
        appState.cloud.lastError = '';
        renderCloudStatusUI();
        closeModal('auth-modal');
        showToast('已退出云端登录（本地缓存已保留）');
      });
      return;
    }
    if (action === 'open-create') {
      openPlanModal(null);
      return;
    }
    if (action === 'create-on-date') {
      const date = target.getAttribute('data-date') || getToday();
      openPlanModal(null, { startDate: date, endDate: date });
      return;
    }
    if (action === 'create-with-status') {
      const st = target.getAttribute('data-status') || 'not_started';
      openPlanModal(null, { status: st });
      return;
    }
    if (action === 'open-edit') {
      event.stopPropagation();
      openPlanModal(target.getAttribute('data-plan-id'));
      return;
    }
    if (action === 'open-detail') {
      event.stopPropagation();
      appState.selectedPlanId = target.getAttribute('data-plan-id');
      renderAll();
      return;
    }
    if (action === 'close-drawer') {
      appState.selectedPlanId = null;
      renderAll();
      return;
    }
    if (action === 'toggle-desktop-sidebar') {
      appState.sidebarCollapsed = !appState.sidebarCollapsed;
      document.body.classList.toggle('sidebar-collapsed', appState.sidebarCollapsed);
      return;
    }
    if (action === 'open-shortcuts-modal') {
      const modal = document.getElementById('shortcuts-modal');
      if (modal) {
        modal.classList.add('is-open');
        modal.setAttribute('aria-hidden', 'false');
      }
      return;
    }
    if (action === 'toggle-advanced-filters') {
      appState.showAdvancedFilters = !appState.showAdvancedFilters;
      renderMainView();
      return;
    }
    if (action === 'sidebar-filter-category') {
      const catId = target.getAttribute('data-category-id') || 'all';
      appState.filters.categoryId = catId;
      if (appState.activeView === 'calendar') {
        appState.activeView = 'dashboard';
      }
      document.body.classList.remove('sidebar-open');
      renderHeaderAndNav();
      renderMainView();
      return;
    }
    if (action === 'sort-column') {
      const col = target.getAttribute('data-col');
      const cur = appState.filters.sortBy;
      if (col === 'progress') {
        appState.filters.sortBy = cur === 'progress_desc' ? 'progress_asc' : 'progress_desc';
      } else if (col === 'priority') {
        appState.filters.sortBy = cur === 'priority_desc' ? 'due_asc' : 'priority_desc';
      } else if (col === 'code') {
        appState.filters.sortBy = cur === 'code_asc' ? 'updated_desc' : 'code_asc';
      } else if (col === 'due') {
        appState.filters.sortBy = 'due_asc';
      }
      renderMainView();
      return;
    }
    if (action === 'close-modal') {
      closeModal(target.getAttribute('data-modal-id'));
      return;
    }
    if (action === 'open-categories') {
      openCategoryModal();
      return;
    }
    if (action === 'open-data-modal') {
      openDataModal();
      return;
    }
    if (action === 'toggle-theme') {
      appState.theme = appState.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      persist();
      return;
    }
    if (action === 'toggle-sidebar') {
      document.body.classList.toggle('sidebar-open');
      return;
    }
    if (action === 'close-sidebar') {
      document.body.classList.remove('sidebar-open');
      return;
    }
    if (action === 'quick-metric-inc') {
      event.stopPropagation();
      const plan = findPlan(target.getAttribute('data-plan-id'));
      if (!plan) return;
      const updated = Model.incrementMetric(plan, plan.metric.step, '');
      replacePlan(updated);
      renderAll();
      showToast('已打卡 +' + updated.metric.step + ' ' + updated.metric.unit + '（当前 ' + Model.computeProgress(updated) + '%）', 'success');
      return;
    }
    if (action === 'drawer-metric-inc') {
      const plan = findPlan(target.getAttribute('data-plan-id'));
      if (!plan) return;
      const note = readDrawerCheckinNote();
      const updated = Model.incrementMetric(plan, plan.metric.step, note);
      replacePlan(updated);
      renderAll();
      showToast('已记录打卡 +' + updated.metric.step + ' ' + updated.metric.unit, 'success');
      return;
    }
    if (action === 'drawer-manual-preset') {
      const val = target.getAttribute('data-val');
      const slider = document.getElementById('drawer-manual-slider');
      const label = document.getElementById('drawer-manual-val');
      if (slider) slider.value = val;
      if (label) label.textContent = val + '%';
      return;
    }
    if (action === 'drawer-remove-subtask') {
      const plan = findPlan(target.getAttribute('data-plan-id'));
      if (!plan) return;
      const updated = Model.removeSubtask(plan, target.getAttribute('data-subtask-id'));
      replacePlan(updated);
      renderAll();
      showToast('已移除子任务');
      return;
    }
    if (action === 'duplicate-plan') {
      event.stopPropagation();
      const plan = findPlan(target.getAttribute('data-plan-id'));
      if (!plan) return;
      const copy = Model.duplicatePlan(plan, appState.plans);
      appState.plans.unshift(copy);
      appState.isDemoMode = false;
      persist();
      cloudSyncPlanUpsert(copy);
      renderAll();
      showToast('已复制生成新计划 ' + copy.code, 'success');
      return;
    }
    if (action === 'delete-plan') {
      event.stopPropagation();
      const plan = findPlan(target.getAttribute('data-plan-id'));
      if (!plan) return;
      if (!window.confirm('确认删除计划「' + plan.code + ' ' + plan.title + '」吗？此操作不可撤销。')) {
        return;
      }
      appState.plans = appState.plans.filter(function (p) { return p.id !== plan.id; });
      if (appState.selectedPlanId === plan.id) appState.selectedPlanId = null;
      persist();
      cloudSyncPlanDelete(plan.id);
      renderAll();
      showToast('已删除计划 ' + plan.code);
      return;
    }
    if (action === 'toggle-expand') {
      const pid = target.getAttribute('data-plan-id');
      appState.expandedPlanIds[pid] = !appState.expandedPlanIds[pid];
      renderMainView();
      return;
    }
    if (action === 'expand-all-subtasks') {
      const plansWithSub = appState.plans.filter(function (p) {
        return p.progressMode === 'subtasks' || (p.subtasks && p.subtasks.length > 0);
      });
      const allOpen = plansWithSub.length > 0 && plansWithSub.every(function (p) { return appState.expandedPlanIds[p.id]; });
      plansWithSub.forEach(function (p) {
        appState.expandedPlanIds[p.id] = !allOpen;
      });
      renderMainView();
      return;
    }
    if (action === 'reset-filters') {
      appState.filters = Query.createDefaultFilters();
      renderMainView();
      return;
    }
    if (action === 'clear-single-filter') {
      const key = target.getAttribute('data-filter-key');
      if (key === 'dateRange') {
        appState.filters.dateFrom = '';
        appState.filters.dateTo = '';
      } else if (key === 'keyword') {
        appState.filters.keyword = '';
      } else if (key && appState.filters[key] !== undefined) {
        appState.filters[key] = 'all';
      }
      renderMainView();
      return;
    }
    if (action === 'quick-filter-risk') {
      const risk = target.getAttribute('data-risk');
      appState.filters.risk = appState.filters.risk === risk ? 'all' : risk;
      appState.filters.status = 'all';
      renderMainView();
      if (target.closest('.alert-banner')) {
        const consoleEl = document.querySelector('.query-console-card');
        if (consoleEl) consoleEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (action === 'quick-filter-status') {
      const status = target.getAttribute('data-status');
      appState.filters.status = appState.filters.status === status ? 'all' : status;
      appState.filters.risk = 'all';
      renderMainView();
      return;
    }
    if (action === 'chart-filter-category') {
      const catId = target.getAttribute('data-category-id');
      appState.filters.categoryId = appState.filters.categoryId === catId ? 'all' : catId;
      renderHeaderAndNav();
      renderMainView();
      const consoleEl = document.querySelector('.query-console-card');
      if (consoleEl) consoleEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (action === 'date-preset') {
      applyDatePreset(target.getAttribute('data-preset'));
      return;
    }
    if (action === 'select-cal-date') {
      appState.selectedDate = target.getAttribute('data-date');
      renderMainView();
      return;
    }
    if (action === 'cal-prev-month') {
      appState.calendarMonth--;
      if (appState.calendarMonth < 0) {
        appState.calendarMonth = 11;
        appState.calendarYear--;
      }
      renderMainView();
      return;
    }
    if (action === 'cal-next-month') {
      appState.calendarMonth++;
      if (appState.calendarMonth > 11) {
        appState.calendarMonth = 0;
        appState.calendarYear++;
      }
      renderMainView();
      return;
    }
    if (action === 'cal-today') {
      const now = new Date();
      appState.calendarYear = now.getFullYear();
      appState.calendarMonth = now.getMonth();
      appState.selectedDate = getToday();
      renderMainView();
      return;
    }
    if (action === 'export-filtered-csv') {
      const filtered = Query.filterAndSortPlans(appState.plans, appState.filters, getToday());
      const csv = Storage.exportPlansToCsv(filtered, appState.categories, getToday());
      triggerDownload('plantrack-query-' + getToday() + '.csv', csv, 'text/csv;charset=utf-8');
      showToast('已导出 ' + filtered.length + ' 条计划到 CSV', 'success');
      return;
    }
    if (action === 'export-all-csv') {
      const csv = Storage.exportPlansToCsv(appState.plans, appState.categories, getToday());
      triggerDownload('plantrack-all-' + getToday() + '.csv', csv, 'text/csv;charset=utf-8');
      showToast('已导出全部 ' + appState.plans.length + ' 条计划到 CSV', 'success');
      return;
    }
    if (action === 'export-json') {
      const json = Storage.exportToJson(appState);
      triggerDownload('plantrack-backup-' + getToday() + '.json', json, 'application/json;charset=utf-8');
      showToast('已下载 JSON 全量备份文件', 'success');
      return;
    }
    if (action === 'clear-demo') {
      const msg = isCloudSignedIn()
        ? '确认清空当前本地及云端的所有计划，进入纯净使用状态吗？'
        : '确认清空当前所有示例数据，进入纯净使用状态吗？';
      if (!window.confirm(msg)) return;
      appState.plans = [];
      appState.isDemoMode = false;
      appState.selectedPlanId = null;
      appState.filters = Query.createDefaultFilters();
      persist();
      if (isCloudSignedIn()) cloudSyncFullSnapshot(true);
      closeModal('data-modal');
      renderAll();
      showToast('已清空所有计划，现在可以新建自己的计划了！', 'success');
      return;
    }
    if (action === 'restore-demo') {
      if (!window.confirm('恢复演示数据将覆盖当前计划列表' + (isCloudSignedIn() ? '（并同步到云端）' : '') + '，是否继续？')) return;
      const seed = Storage.createDemoSeedData(getToday());
      appState.plans = seed.plans;
      appState.categories = seed.categories;
      appState.isDemoMode = true;
      appState.selectedPlanId = null;
      appState.filters = Query.createDefaultFilters();
      persist();
      if (isCloudSignedIn()) cloudSyncFullSnapshot(true);
      closeModal('data-modal');
      renderAll();
      showToast('已恢复 6 条动态演示计划', 'success');
      return;
    }
    if (action === 'modal-st-remove') {
      const idx = Number(target.getAttribute('data-idx'));
      appState.modalSubtasks.splice(idx, 1);
      renderModalSubtasks();
      return;
    }
    if (action === 'modal-st-add-btn') {
      const input = document.getElementById('modal-new-subtask-input');
      if (!input) return;
      const text = input.value.trim();
      if (!text) return;
      appState.modalSubtasks.push({ id: Model.generateId('st'), title: text, done: false });
      input.value = '';
      renderModalSubtasks();
      input.focus();
      return;
    }
    if (action === 'delete-category') {
      const catId = target.getAttribute('data-category-id');
      if (appState.categories.length <= 1) return;
      const fallback = appState.categories.find(function (c) { return c.id !== catId; });
      if (!window.confirm('删除该分类后，其下的计划将自动归入「' + fallback.name + '」，确认删除吗？')) return;
      appState.categories = appState.categories.filter(function (c) { return c.id !== catId; });
      const reassigned = [];
      appState.plans = appState.plans.map(function (p) {
        if (p.categoryId === catId) {
          const next = Model.clonePlan(p);
          next.categoryId = fallback.id;
          next.updatedAt = new Date().toISOString();
          reassigned.push(next);
          return next;
        }
        return p;
      });
      if (appState.filters.categoryId === catId) appState.filters.categoryId = 'all';
      persist();
      cloudSyncCategoryDelete(catId);
      reassigned.forEach(function (rp) { cloudSyncPlanUpsert(rp); });
      renderCategoryManagerList();
      renderAll();
      showToast('已删除分类并迁移关联计划');
    }
  }

  function bindGlobalEvents() {
    // Sidebar and Mobile Bottom Navigation
    document.querySelectorAll('.nav-item[data-view], .mobile-nav-btn[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const nextView = btn.getAttribute('data-view');
        const changed = nextView !== appState.activeView;
        appState.activeView = nextView;
        document.body.classList.remove('sidebar-open');
        renderHeaderAndNav();
        renderMainView();
        if (changed) resetViewportScroll();
      });
    });

    // Live fill update for inline manual-progress sliders
    document.addEventListener('input', function (event) {
      const el = event.target;
      if (el && el.classList && el.classList.contains('inline-range')) {
        el.style.setProperty('--fill', el.value + '%');
      }
    });

    // Global click delegation
    document.addEventListener('click', function (event) {
      const actionEl = event.target.closest('[data-action]');
      if (actionEl) {
        handleActionClick(actionEl, event);
        return;
      }
      const planRow = event.target.closest('tr.plan-row[data-row-plan-id]');
      if (planRow && !event.target.closest('button, select, input, label, a')) {
        appState.selectedPlanId = planRow.getAttribute('data-row-plan-id');
        renderAll();
      }
    });

    // Global change delegation
    document.addEventListener('change', function (event) {
      const el = event.target;
      const filterKey = el.getAttribute('data-filter');
      if (filterKey) {
        appState.filters[filterKey] = el.value;
        renderMainView();
        return;
      }

      const action = el.getAttribute('data-action');
      if (action === 'toggle-subtask') {
        const plan = findPlan(el.getAttribute('data-plan-id'));
        if (!plan) return;
        const updated = Model.toggleSubtask(plan, el.getAttribute('data-subtask-id'), '');
        replacePlan(updated);
        renderAll();
        return;
      }
      if (action === 'drawer-toggle-subtask') {
        const plan = findPlan(el.getAttribute('data-plan-id'));
        if (!plan) return;
        const updated = Model.toggleSubtask(plan, el.getAttribute('data-subtask-id'), readDrawerCheckinNote());
        replacePlan(updated);
        renderAll();
        return;
      }
      if (action === 'inline-status') {
        const plan = findPlan(el.getAttribute('data-plan-id'));
        if (!plan) return;
        const updated = Model.updateStatus(plan, el.value, '');
        replacePlan(updated);
        renderAll();
        showToast('状态已更新为「' + Model.STATUSES[updated.status].label + '」');
        return;
      }
      if (action === 'inline-manual-range') {
        const plan = findPlan(el.getAttribute('data-plan-id'));
        if (!plan) return;
        const updated = Model.setManualProgress(plan, Number(el.value), '');
        replacePlan(updated);
        renderAll();
        showToast('进度已更新为 ' + Model.computeProgress(updated) + '%');
        return;
      }
      if (action === 'modal-st-toggle') {
        const idx = Number(el.getAttribute('data-idx'));
        if (appState.modalSubtasks[idx]) {
          appState.modalSubtasks[idx].done = el.checked;
        }
        return;
      }
      if (el.id === 'plan-progress-mode') {
        syncModalProgressModeSections(el.value);
      }
    });

    // Live input listeners (with IME composition support)
    document.addEventListener('compositionstart', function (event) {
      if (event.target && event.target.id === 'query-keyword') {
        appState.isComposing = true;
      }
    });
    document.addEventListener('compositionend', function (event) {
      if (event.target && event.target.id === 'query-keyword') {
        appState.isComposing = false;
        appState.filters.keyword = event.target.value;
        updateKeywordFilteredSectionOnly();
      }
    });
    document.addEventListener('input', function (event) {
      const el = event.target;
      if (el.id === 'query-keyword') {
        if (appState.isComposing) return;
        appState.filters.keyword = el.value;
        updateKeywordFilteredSectionOnly();
        return;
      }
      if (el.id === 'modal-manual-range') {
        const label = document.getElementById('modal-manual-label');
        if (label) label.textContent = el.value + '%';
        return;
      }
      if (el.id === 'drawer-manual-slider') {
        const label = document.getElementById('drawer-manual-val');
        if (label) label.textContent = el.value + '%';
      }
    });

    // Submit delegation
    document.addEventListener('submit', function (event) {
      const form = event.target;

      if (form.id === 'cloud-auth-form') {
        event.preventDefault();
        const fd = new FormData(form);
        const email = String(fd.get('email') || '').trim();
        const password = String(fd.get('password') || '');
        const errEl = document.getElementById('auth-form-error');
        const btn = document.getElementById('auth-submit-btn');
        if (errEl) errEl.hidden = true;
        if (btn) {
          btn.disabled = true;
          btn.textContent = '连接云端中…';
        }

        const isReg = appState.authMode === 'register';
        const req = isReg ? Cloud.signUp(email, password) : Cloud.signIn(email, password);
        req
          .then(function (res) {
            if (!res.ok) {
              if (errEl) {
                errEl.textContent = res.error || '登录失败';
                errEl.hidden = false;
              }
              if (btn) {
                btn.disabled = false;
                btn.textContent = isReg ? '注册并开启云同步' : '登录并同步进度';
              }
              return;
            }
            if (res.session && res.session.user) {
              closeModal('auth-modal');
              showToast(isReg ? '注册成功，正在开启实时云同步…' : '登录成功，正在同步云端进度…', 'success');
              activateCloudSession(res.session.user, true);
            } else {
              if (errEl) {
                errEl.textContent = '注册已提交，请查收邮箱验证链接后再登录。';
                errEl.hidden = false;
              }
              if (btn) {
                btn.disabled = false;
                btn.textContent = '重新提交';
              }
            }
          })
          .catch(function (e) {
            if (errEl) {
              errEl.textContent = Cloud.translateAuthError(e);
              errEl.hidden = false;
            }
            if (btn) {
              btn.disabled = false;
              btn.textContent = isReg ? '注册并开启云同步' : '登录并同步进度';
            }
          });
        return;
      }

      if (form.id === 'plan-form') {
        event.preventDefault();
        const fd = new FormData(form);
        const title = String(fd.get('title') || '').trim();
        if (!title) {
          showToast('请填写计划标题', 'error');
          return;
        }
        const payload = {
          title: title,
          description: String(fd.get('description') || '').trim(),
          categoryId: String(fd.get('categoryId') || 'cat_study'),
          priority: String(fd.get('priority') || 'medium'),
          status: String(fd.get('status') || 'not_started'),
          startDate: String(fd.get('startDate') || ''),
          endDate: String(fd.get('endDate') || ''),
          progressMode: String(fd.get('progressMode') || 'subtasks'),
          subtasks: appState.modalSubtasks.slice(),
          metric: {
            current: Number(fd.get('metricCurrent') || 0),
            target: Number(fd.get('metricTarget') || 10),
            unit: String(fd.get('metricUnit') || '次').trim() || '次',
            step: Number(fd.get('metricStep') || 1)
          },
          manualProgress: Number(fd.get('manualProgress') || 0)
        };

        if (appState.editingPlanId) {
          const existing = findPlan(appState.editingPlanId);
          if (existing) {
            const updated = Model.updatePlanFields(existing, payload);
            replacePlan(updated);
            showToast('已保存计划 ' + updated.code, 'success');
          }
        } else {
          const created = Model.createPlan(payload, appState.plans);
          appState.plans.unshift(created);
          appState.isDemoMode = false;
          persist();
          cloudSyncPlanUpsert(created);
          showToast('已创建新计划 ' + created.code, 'success');
        }
        closeModal('plan-modal');
        renderAll();
        return;
      }

      if (form.id === 'category-form') {
        event.preventDefault();
        const fd = new FormData(form);
        const name = String(fd.get('catName') || '').trim();
        const color = String(fd.get('catColor') || Storage.CATEGORY_COLORS[0]);
        if (!name) return;
        const newCat = {
          id: Model.generateId('cat'),
          name: name,
          color: color
        };
        appState.categories.push(newCat);
        persist();
        cloudSyncCategoryUpsert(newCat, appState.categories.length - 1);
        form.reset();
        renderCategoryManagerList();
        renderAll();
        showToast('已新增分类「' + name + '」', 'success');
        return;
      }

      const action = form.getAttribute('data-action');
      if (action === 'inline-add-subtask' || action === 'drawer-add-subtask') {
        event.preventDefault();
        const plan = findPlan(form.getAttribute('data-plan-id'));
        const input = form.elements.title;
        if (!plan || !input || !input.value.trim()) return;
        const updated = Model.addSubtask(plan, input.value.trim());
        replacePlan(updated);
        renderAll();
        showToast('已添加子任务');
        return;
      }
      if (action === 'drawer-metric-set') {
        event.preventDefault();
        const plan = findPlan(form.getAttribute('data-plan-id'));
        const input = form.elements.current;
        if (!plan || !input) return;
        const updated = Model.setMetricCurrent(plan, Number(input.value), readDrawerCheckinNote());
        replacePlan(updated);
        renderAll();
        showToast('已更新量化进度为 ' + Model.computeProgress(updated) + '%', 'success');
        return;
      }
      if (action === 'drawer-manual-save') {
        event.preventDefault();
        const plan = findPlan(form.getAttribute('data-plan-id'));
        const input = form.elements.percent;
        if (!plan || !input) return;
        const updated = Model.setManualProgress(plan, Number(input.value), readDrawerCheckinNote());
        replacePlan(updated);
        renderAll();
        showToast('已更新进度为 ' + Model.computeProgress(updated) + '%', 'success');
        return;
      }
      if (action === 'drawer-add-note') {
        event.preventDefault();
        const plan = findPlan(form.getAttribute('data-plan-id'));
        const input = form.elements.note;
        if (!plan || !input || !input.value.trim()) return;
        const updated = Model.addProgressNote(plan, input.value.trim());
        replacePlan(updated);
        renderAll();
        showToast('已记录进度笔记', 'success');
      }
    });

    // Subtask Enter key inside plan modal
    const modalStInput = document.getElementById('modal-new-subtask-input');
    if (modalStInput) {
      modalStInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          const text = modalStInput.value.trim();
          if (!text) return;
          appState.modalSubtasks.push({ id: Model.generateId('st'), title: text, done: false });
          modalStInput.value = '';
          renderModalSubtasks();
        }
      });
    }

    // JSON import file picker
    const importInput = document.getElementById('json-import-file');
    if (importInput) {
      importInput.addEventListener('change', function () {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const modeEl = document.querySelector('input[name="importMode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';
        const reader = new FileReader();
        reader.onload = function () {
          const parsed = Storage.parseImportJson(String(reader.result || ''));
          if (!parsed.ok) {
            showToast(parsed.error, 'error');
            return;
          }
          if (mode === 'replace') {
            appState.categories = parsed.categories;
            appState.plans = parsed.plans;
            appState.isDemoMode = false;
            showToast('已覆盖导入 ' + parsed.plans.length + ' 条计划', 'success');
          } else {
            const merged = Storage.mergeImportedData(appState, parsed);
            appState.categories = merged.categories;
            appState.plans = merged.plans;
            appState.isDemoMode = false;
            showToast('已合并导入 ' + merged.addedCount + ' 条计划', 'success');
          }
          appState.selectedPlanId = null;
          persist();
          if (isCloudSignedIn()) cloudSyncFullSnapshot(mode === 'replace');
          closeModal('data-modal');
          renderAll();
        };
        reader.readAsText(file, 'utf-8');
        importInput.value = '';
      });
    }

    // Kanban Drag and Drop
    document.addEventListener('dragstart', function (event) {
      const card = event.target.closest('.kanban-card[draggable="true"]');
      if (!card) return;
      appState.draggedPlanId = card.getAttribute('data-plan-id');
      card.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', appState.draggedPlanId);
      }
    });
    document.addEventListener('dragend', function () {
      appState.draggedPlanId = null;
      document.querySelectorAll('.kanban-card.is-dragging').forEach(function (c) { c.classList.remove('is-dragging'); });
      document.querySelectorAll('.kanban-col-body.is-drag-over').forEach(function (c) { c.classList.remove('is-drag-over'); });
    });
    document.addEventListener('dragover', function (event) {
      const dropZone = event.target.closest('[data-drop-status]');
      if (!dropZone) return;
      event.preventDefault();
      document.querySelectorAll('.kanban-col-body.is-drag-over').forEach(function (c) {
        if (c !== dropZone) c.classList.remove('is-drag-over');
      });
      dropZone.classList.add('is-drag-over');
    });
    document.addEventListener('drop', function (event) {
      const dropZone = event.target.closest('[data-drop-status]');
      if (!dropZone) return;
      event.preventDefault();
      dropZone.classList.remove('is-drag-over');
      const pid = appState.draggedPlanId || (event.dataTransfer ? event.dataTransfer.getData('text/plain') : '');
      const nextStatus = dropZone.getAttribute('data-drop-status');
      const plan = findPlan(pid);
      if (!plan || !nextStatus || plan.status === nextStatus) return;
      const updated = Model.updateStatus(plan, nextStatus, '看板拖拽流转');
      replacePlan(updated);
      renderAll();
      showToast('已将 ' + updated.code + ' 移至「' + Model.STATUSES[nextStatus].label + '」', 'success');
    });

    // Auto re-sync when coming back online or returning to browser tab
    window.addEventListener('online', function () {
      if (isCloudSignedIn()) {
        syncWithCloud(false);
      }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && isCloudSignedIn()) {
        syncWithCloud(false);
      }
    });

    // Global keyboard shortcuts (N, /, B, 1-4, ?, Esc)
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeModal('plan-modal');
        closeModal('category-modal');
        closeModal('data-modal');
        closeModal('auth-modal');
        closeModal('shortcuts-modal');
        if (appState.selectedPlanId) {
          appState.selectedPlanId = null;
          renderAll();
        }
        return;
      }
      const tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
      const isEditingInput = tag === 'input' || tag === 'textarea' || tag === 'select' || (event.target && event.target.isContentEditable);
      if (isEditingInput || event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === '/') {
        const search = document.getElementById('query-keyword');
        if (search) {
          event.preventDefault();
          search.focus();
          search.select();
        }
      } else if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        openPlanModal(null);
      } else if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        appState.sidebarCollapsed = !appState.sidebarCollapsed;
        document.body.classList.toggle('sidebar-collapsed', appState.sidebarCollapsed);
      } else if (event.key === '?') {
        event.preventDefault();
        const modal = document.getElementById('shortcuts-modal');
        if (modal) {
          modal.classList.add('is-open');
          modal.setAttribute('aria-hidden', 'false');
        }
      } else if (event.key === '1' || event.key === '2' || event.key === '3' || event.key === '4') {
        const map = { '1': 'dashboard', '2': 'table', '3': 'calendar', '4': 'board' };
        const changed = appState.activeView !== map[event.key];
        appState.activeView = map[event.key];
        renderHeaderAndNav();
        renderMainView();
        if (changed) resetViewportScroll();
      }
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecureOrigin =
      window.location.protocol === 'https:' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isSecureOrigin) return;
    navigator.serviceWorker.register('./sw.js').catch(function () {
      // Non-fatal if SW registration fails
    });
  }

  function initCloud() {
    if (!Cloud || !Cloud.isSdkAvailable()) return;
    Cloud.getSession()
      .then(function (session) {
        if (session && session.user) {
          activateCloudSession(session.user, false);
        } else {
          renderCloudStatusUI();
        }
      })
      .catch(function () {
        renderCloudStatusUI();
      });
  }

  function init() {
    const loaded = Storage.loadState(null, getToday());
    appState.plans = loaded.plans;
    appState.categories = loaded.categories;
    appState.theme = loaded.theme;
    appState.isDemoMode = loaded.isDemoMode;

    applyTheme();
    bindGlobalEvents();
    renderAll();
    initCloud();
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
