(function (root, factory) {
  const PT = root.PlanTracker || {};
  const api = factory(PT.Model, PT.Query, PT.Charts);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PlanTracker = root.PlanTracker || {};
  root.PlanTracker.Views = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Model, Query, Charts) {
  'use strict';

  const esc = Charts.escapeHtml;

  const ICONS = {
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    search: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>',
    chevronRight: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
    chevronLeft: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    download: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    alert: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>'
  };

  function buildCategoryMap(categories) {
    const map = {};
    (categories || []).forEach(function (c) {
      map[c.id] = c;
    });
    return map;
  }

  function getCategory(catMap, categoryId) {
    return catMap[categoryId] || { id: 'uncategorized', name: '未分类', color: '#64748b' };
  }

  function renderCategoryBadge(cat) {
    return (
      '<span class="cat-badge" style="--cat-color:' + esc(cat.color) + '">' +
      '<span class="color-dot" style="background:' + esc(cat.color) + '"></span>' +
      esc(cat.name) +
      '</span>'
    );
  }

  function renderPriorityBadge(priority) {
    const p = Model.PRIORITIES[priority] || Model.PRIORITIES.medium;
    return '<span class="prio-badge prio-' + esc(p.key) + '">' + esc(p.shortLabel) + '</span>';
  }

  function renderStatusBadge(status) {
    const s = Model.STATUSES[status] || Model.STATUSES.not_started;
    return '<span class="status-badge status-' + esc(s.key) + '">' + esc(s.label) + '</span>';
  }

  function renderRiskBadge(risk) {
    if (!risk) return '';
    return '<span class="risk-badge risk-' + esc(risk.level) + '">' + esc(risk.label) + '</span>';
  }

  function getLatestLog(plan) {
    if (!plan || !Array.isArray(plan.logs) || plan.logs.length === 0) return null;
    return plan.logs[plan.logs.length - 1];
  }

  function renderFilterChips(filters, catMap) {
    const chips = [];
    if (filters.keyword && filters.keyword.trim()) {
      chips.push({ key: 'keyword', label: '关键词: ' + filters.keyword.trim() });
    }
    if (filters.categoryId && filters.categoryId !== 'all') {
      const cat = getCategory(catMap, filters.categoryId);
      chips.push({ key: 'categoryId', label: '分类: ' + cat.name });
    }
    if (filters.status && filters.status !== 'all') {
      const st = Model.STATUSES[filters.status];
      chips.push({ key: 'status', label: '状态: ' + (st ? st.label : filters.status) });
    }
    if (filters.risk && filters.risk !== 'all') {
      const riskLabels = {
        alerts: '全部到期预警',
        overdue: '已逾期',
        due_today: '今日到期',
        due_soon: '3天内到期',
        soon_or_today: '今日及3天内到期',
        on_track: '正常推进',
        done: '已完成'
      };
      chips.push({ key: 'risk', label: '到期状态: ' + (riskLabels[filters.risk] || filters.risk) });
    }
    if (filters.priority && filters.priority !== 'all') {
      const pr = Model.PRIORITIES[filters.priority];
      chips.push({ key: 'priority', label: '优先级: ' + (pr ? pr.label : filters.priority) });
    }
    if (filters.progressBucket && filters.progressBucket !== 'all') {
      const bucketLabels = { '0': '0% 未启动', '1-49': '1%–49%', '50-99': '50%–99%', '100': '100% 满格' };
      chips.push({ key: 'progressBucket', label: '进度: ' + (bucketLabels[filters.progressBucket] || filters.progressBucket) });
    }
    if (filters.dateFrom || filters.dateTo) {
      chips.push({
        key: 'dateRange',
        label: '日期: ' + (filters.dateFrom || '不限') + ' ~ ' + (filters.dateTo || '不限')
      });
    }

    if (chips.length === 0) return '';
    return (
      '<div class="active-chips">' +
      chips
        .map(function (ch) {
          return (
            '<span class="filter-chip">' +
            esc(ch.label) +
            '<button type="button" class="chip-close" data-action="clear-single-filter" data-filter-key="' + esc(ch.key) + '" aria-label="移除筛选">&times;</button>' +
            '</span>'
          );
        })
        .join('') +
      '<button type="button" class="btn-link-sm" data-action="reset-filters">清空全部筛选</button>' +
      '</div>'
    );
  }

  function countAdvancedFilters(filters) {
    if (!filters) return 0;
    let n = 0;
    if (filters.priority && filters.priority !== 'all') n++;
    if (filters.progressBucket && filters.progressBucket !== 'all') n++;
    if (filters.dateFrom || filters.dateTo) n++;
    return n;
  }

  function countAllActiveFilters(filters) {
    if (!filters) return 0;
    let n = countAdvancedFilters(filters);
    if (filters.categoryId && filters.categoryId !== 'all') n++;
    if (filters.status && filters.status !== 'all') n++;
    if (filters.risk && filters.risk !== 'all') n++;
    return n;
  }

  function renderFilterBar(filters, categories, showDatePresets, showAdvanced) {
    const catOptions = (categories || [])
      .map(function (c) {
        return (
          '<option value="' + esc(c.id) + '"' + (filters.categoryId === c.id ? ' selected' : '') + '>' +
          esc(c.name) +
          '</option>'
        );
      })
      .join('');

    const advCount = countAdvancedFilters(filters);
    const totalFilterCount = countAllActiveFilters(filters);
    const advOpen = Boolean(showAdvanced || advCount > 0);
    const mobileExpanded = Boolean(showAdvanced);

    return (
      '<div class="filter-toolbar' + (mobileExpanded ? ' is-mobile-expanded' : '') + '">' +
      '<div class="filter-row-main">' +
      '<div class="search-box">' +
      '<span class="search-icon">' + ICONS.search + '</span>' +
      '<input type="search" id="query-keyword" class="search-input" placeholder="搜索计划或子任务…" value="' + esc(filters.keyword) + '" autocomplete="off" />' +
      '</div>' +
      '<select class="filter-select filter-primary-select" data-filter="categoryId" aria-label="按分类筛选">' +
      '<option value="all">全部分类</option>' +
      catOptions +
      '</select>' +
      '<select class="filter-select filter-primary-select" data-filter="status" aria-label="按状态筛选">' +
      '<option value="all"' + (filters.status === 'all' ? ' selected' : '') + '>全部状态</option>' +
      '<option value="not_started"' + (filters.status === 'not_started' ? ' selected' : '') + '>未开始</option>' +
      '<option value="in_progress"' + (filters.status === 'in_progress' ? ' selected' : '') + '>进行中</option>' +
      '<option value="completed"' + (filters.status === 'completed' ? ' selected' : '') + '>已完成</option>' +
      '<option value="paused"' + (filters.status === 'paused' ? ' selected' : '') + '>已暂停</option>' +
      '</select>' +
      '<select class="filter-select filter-primary-select" data-filter="risk" aria-label="按到期风险筛选">' +
      '<option value="all"' + (filters.risk === 'all' ? ' selected' : '') + '>全部到期状态</option>' +
      '<option value="alerts"' + (filters.risk === 'alerts' ? ' selected' : '') + '>全部预警 (逾期+3天内)</option>' +
      '<option value="overdue"' + (filters.risk === 'overdue' ? ' selected' : '') + '>已逾期</option>' +
      '<option value="due_today"' + (filters.risk === 'due_today' ? ' selected' : '') + '>今日到期</option>' +
      '<option value="soon_or_today"' + (filters.risk === 'soon_or_today' ? ' selected' : '') + '>今日及3天内到期</option>' +
      '<option value="due_soon"' + (filters.risk === 'due_soon' ? ' selected' : '') + '>1–3天内到期</option>' +
      '<option value="on_track"' + (filters.risk === 'on_track' ? ' selected' : '') + '>正常推进</option>' +
      '</select>' +
      '<button type="button" class="btn btn-secondary btn-filter-toggle' + (advOpen ? ' is-open' : '') + '" data-action="toggle-advanced-filters" aria-expanded="' + (advOpen ? 'true' : 'false') + '">' +
      '<span class="filter-toggle-desktop-label">高级筛选</span>' +
      '<span class="filter-toggle-mobile-label">筛选</span>' +
      (advCount > 0 ? '<span class="adv-count-badge adv-count-desktop">' + advCount + '</span>' : '') +
      (totalFilterCount > 0 ? '<span class="adv-count-badge adv-count-mobile">' + totalFilterCount + '</span>' : '') +
      '</button>' +
      '</div>' +
      '<div class="filter-row-sub"' + (advOpen ? '' : ' hidden') + '>' +
      '<select class="filter-select compact" data-filter="priority" aria-label="按优先级筛选">' +
      '<option value="all"' + (filters.priority === 'all' ? ' selected' : '') + '>全部优先级</option>' +
      '<option value="high"' + (filters.priority === 'high' ? ' selected' : '') + '>高优先级</option>' +
      '<option value="medium"' + (filters.priority === 'medium' ? ' selected' : '') + '>中优先级</option>' +
      '<option value="low"' + (filters.priority === 'low' ? ' selected' : '') + '>低优先级</option>' +
      '</select>' +
      '<select class="filter-select compact" data-filter="progressBucket" aria-label="按进度区间筛选">' +
      '<option value="all"' + (filters.progressBucket === 'all' ? ' selected' : '') + '>全部进度</option>' +
      '<option value="0"' + (filters.progressBucket === '0' ? ' selected' : '') + '>未启动 (0%)</option>' +
      '<option value="1-49"' + (filters.progressBucket === '1-49' ? ' selected' : '') + '>推进中 (1–49%)</option>' +
      '<option value="50-99"' + (filters.progressBucket === '50-99' ? ' selected' : '') + '>冲刺中 (50–99%)</option>' +
      '<option value="100"' + (filters.progressBucket === '100' ? ' selected' : '') + '>已完成 (100%)</option>' +
      '</select>' +
      '<div class="date-range-group">' +
      '<span class="date-range-label">时间段</span>' +
      '<input type="date" class="filter-date" data-filter="dateFrom" value="' + esc(filters.dateFrom) + '" aria-label="开始日期范围" />' +
      '<span class="date-range-sep">至</span>' +
      '<input type="date" class="filter-date" data-filter="dateTo" value="' + esc(filters.dateTo) + '" aria-label="结束日期范围" />' +
      '</div>' +
      (showDatePresets
        ? '<div class="preset-group">' +
          '<button type="button" class="btn-chip" data-action="date-preset" data-preset="today">今日</button>' +
          '<button type="button" class="btn-chip" data-action="date-preset" data-preset="week">本周</button>' +
          '<button type="button" class="btn-chip" data-action="date-preset" data-preset="month">本月</button>' +
          '</div>'
        : '') +
      '<div class="sort-group">' +
      '<span class="date-range-label">排序</span>' +
      '<select class="filter-select compact" data-filter="sortBy" aria-label="排序方式">' +
      '<option value="due_asc"' + (filters.sortBy === 'due_asc' ? ' selected' : '') + '>截止日最近优先</option>' +
      '<option value="priority_desc"' + (filters.sortBy === 'priority_desc' ? ' selected' : '') + '>优先级高到低</option>' +
      '<option value="progress_desc"' + (filters.sortBy === 'progress_desc' ? ' selected' : '') + '>进度高到低</option>' +
      '<option value="progress_asc"' + (filters.sortBy === 'progress_asc' ? ' selected' : '') + '>进度低到高</option>' +
      '<option value="updated_desc"' + (filters.sortBy === 'updated_desc' ? ' selected' : '') + '>最近更新优先</option>' +
      '<option value="code_asc"' + (filters.sortBy === 'code_asc' ? ' selected' : '') + '>计划编号顺序</option>' +
      '</select>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function renderQueryResultsHtml(filteredPlans, totalPlansCount, state, todayYmd) {
    const catMap = buildCategoryMap(state.categories);
    const chipsHtml = renderFilterChips(state.filters, catMap);

    if (filteredPlans.length === 0) {
      return (
        chipsHtml +
        '<div class="empty-state">' +
        '<div class="empty-icon">' + ICONS.search + '</div>' +
        '<h4>没有找到符合条件的计划</h4>' +
        '<p>' +
        (totalPlansCount === 0
          ? '当前还没有任何计划，点击右上角「新建计划」开启你的第一条进度追踪。'
          : '试试放宽筛选条件、更换关键词，或点击下方按钮重置筛选。') +
        '</p>' +
        (totalPlansCount === 0
          ? '<button type="button" class="btn btn-primary" data-action="open-create">' + ICONS.plus + ' 新建第一条计划</button>'
          : '<button type="button" class="btn btn-secondary" data-action="reset-filters">重置全部筛选</button>') +
        '</div>'
      );
    }

    const rowsHtml = filteredPlans
      .map(function (plan) {
        const cat = getCategory(catMap, plan.categoryId);
        const progress = Model.computeProgress(plan);
        const risk = Model.computeDueRisk(plan, todayYmd);
        const latestLog = getLatestLog(plan);
        const isMetric = plan.progressMode === 'metric';
        const stepLabel = isMetric ? '+' + plan.metric.step + ' ' + plan.metric.unit : '';

        return (
          '<article class="query-item' +
          (risk.level === 'overdue' ? ' is-overdue' : '') +
          (plan.status === 'completed' ? ' is-completed' : '') +
          (state.selectedPlanId === plan.id ? ' is-inspecting' : '') +
          '" data-plan-id="' + esc(plan.id) + '">' +
          '<div class="query-item-main" data-action="open-detail" data-plan-id="' + esc(plan.id) + '" role="button" tabindex="0">' +
          '<div class="query-item-top">' +
          '<span class="plan-code">' + esc(plan.code) + '</span>' +
          renderCategoryBadge(cat) +
          renderPriorityBadge(plan.priority) +
          renderStatusBadge(plan.status) +
          renderRiskBadge(risk) +
          '</div>' +
          '<h4 class="query-item-title">' + esc(plan.title) + '</h4>' +
          (plan.description ? '<p class="query-item-desc">' + esc(plan.description) + '</p>' : '') +
          '<div class="query-item-meta">' +
          '<span class="meta-item">' + ICONS.clock + ' ' + (plan.startDate ? esc(plan.startDate) : '未定') + ' → ' + (plan.endDate ? esc(plan.endDate) : '不限') + '</span>' +
          (latestLog
            ? '<span class="meta-log"><span class="meta-log-time">' + esc(Model.formatTimestamp(latestLog.timestamp).slice(5)) + '</span>' + esc(latestLog.summary) + '</span>'
            : '') +
          '</div>' +
          '</div>' +
          '<div class="query-item-progress">' +
          '<div class="progress-head-row">' +
          '<span class="progress-mode-text">' + esc(Model.getProgressDetailText(plan)) + '</span>' +
          '<strong class="progress-pct-text">' + progress + '%</strong>' +
          '</div>' +
          '<div class="progress-bar-track">' +
          '<div class="progress-bar-fill' + (progress >= 100 ? ' is-done' : '') + '" style="width:' + progress + '%;' + (progress < 100 ? 'background:' + esc(cat.color) : '') + '"></div>' +
          '</div>' +
          '<div class="query-item-actions">' +
          (isMetric
            ? '<button type="button" class="btn btn-xs btn-accent" data-action="quick-metric-inc" data-plan-id="' + esc(plan.id) + '" title="快捷打卡">' + esc(stepLabel) + '</button>'
            : '') +
          '<button type="button" class="btn btn-xs btn-ghost" data-action="open-detail" data-plan-id="' + esc(plan.id) + '">时间线 (' + (plan.logs ? plan.logs.length : 0) + ')</button>' +
          '<button type="button" class="btn btn-xs btn-ghost" data-action="open-edit" data-plan-id="' + esc(plan.id) + '">编辑</button>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');

    return (
      chipsHtml +
      '<div class="query-result-list">' +
      rowsHtml +
      '</div>'
    );
  }

  function renderDashboardView(state, todayYmd) {
    const analytics = Query.computeAnalytics(state.plans, state.categories, todayYmd);
    const filtered = Query.filterAndSortPlans(state.plans, state.filters, todayYmd);

    const alertParts = [];
    if (analytics.overdueCount > 0) alertParts.push('<strong class="alert-part">' + analytics.overdueCount + ' 项已逾期</strong>');
    if (analytics.dueTodayCount > 0) alertParts.push('<strong class="alert-part">' + analytics.dueTodayCount + ' 项今日到期</strong>');
    if (analytics.dueSoonCount > 0) alertParts.push('<span class="alert-part">' + analytics.dueSoonCount + ' 项 3 天内到期</span>');

    const alertBanner =
      analytics.overdueCount > 0 || analytics.dueTodayCount > 0
        ? '<div class="alert-banner">' +
          '<div class="alert-banner-text">' +
          '<span class="alert-icon">' + ICONS.alert + '</span>' +
          '<span>到期预警：' + alertParts.join(' · ') + '</span>' +
          '</div>' +
          '<button type="button" class="btn btn-xs btn-danger-soft" data-action="quick-filter-risk" data-risk="alerts">聚焦预警</button>' +
          '</div>'
        : '';

    return (
      '<div class="view-dashboard">' +
      alertBanner +
      '<section class="kpi-grid" aria-label="核心进度概览">' +
      '<div class="kpi-card kpi-ring-card" data-action="reset-filters" role="button" tabindex="0">' +
      Charts.renderProgressRing(analytics.avgProgress, 64, 6) +
      '<div class="kpi-body">' +
      '<span class="kpi-label">总体平均进度</span>' +
      '<div class="kpi-sub">已完成 <strong>' + analytics.completedCount + '</strong> / ' + analytics.totalPlans + ' 项计划</div>' +
      '<div class="kpi-sub-muted">子任务完成 ' + analytics.doneSubtasks + ' / ' + analytics.totalSubtasks + '</div>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-card kpi-stat-card' + (state.filters.status === 'in_progress' ? ' is-selected' : '') + '" data-action="quick-filter-status" data-status="in_progress" role="button" tabindex="0">' +
      '<span class="kpi-icon tone-primary" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg></span>' +
      '<span class="kpi-label">进行中</span>' +
      '<div class="kpi-value text-primary">' + analytics.inProgressCount + '</div>' +
      '<div class="kpi-sub-muted">未开始 ' + analytics.notStartedCount + ' · 暂停 ' + analytics.pausedCount + '</div>' +
      '</div>' +
      '<div class="kpi-card kpi-stat-card' + (state.filters.risk === 'overdue' ? ' is-selected' : '') + '" data-action="quick-filter-risk" data-risk="overdue" role="button" tabindex="0">' +
      '<span class="kpi-icon ' + (analytics.overdueCount > 0 ? 'tone-danger' : 'tone-success') + '" aria-hidden="true">' + ICONS.alert + '</span>' +
      '<span class="kpi-label">已逾期</span>' +
      '<div class="kpi-value ' + (analytics.overdueCount > 0 ? 'text-danger' : 'text-success') + '">' + analytics.overdueCount + '</div>' +
      '<div class="kpi-sub-muted">' + (analytics.overdueCount > 0 ? '点击定位逾期' : '暂无逾期') + '</div>' +
      '</div>' +
      '<div class="kpi-card kpi-stat-card' + (state.filters.risk === 'soon_or_today' ? ' is-selected' : '') + '" data-action="quick-filter-risk" data-risk="soon_or_today" role="button" tabindex="0">' +
      '<span class="kpi-icon tone-warning" aria-hidden="true">' + ICONS.clock + '</span>' +
      '<span class="kpi-label">3 天内到期</span>' +
      '<div class="kpi-value ' + (analytics.dueTodayCount + analytics.dueSoonCount > 0 ? 'text-warning' : 'text-muted') + '">' + (analytics.dueTodayCount + analytics.dueSoonCount) + '</div>' +
      '<div class="kpi-sub-muted">今日 ' + analytics.dueTodayCount + ' · 近3天 ' + analytics.dueSoonCount + '</div>' +
      '</div>' +
      '</section>' +
      '<section class="card query-console-card">' +
      '<div class="card-header query-console-head">' +
      '<div class="query-title-wrap">' +
      '<h3>计划进度</h3>' +
      '<span class="result-count-pill" id="query-result-count">命中 ' + filtered.length + ' / ' + state.plans.length + ' 条</span>' +
      '</div>' +
      '<div class="query-head-actions">' +
      '<button type="button" class="btn btn-xs btn-secondary" data-action="export-filtered-csv">' + ICONS.download + ' 导出 CSV</button>' +
      '</div>' +
      '</div>' +
      renderFilterBar(state.filters, state.categories, true, state.showAdvancedFilters) +
      '<div id="query-results-host">' +
      renderQueryResultsHtml(filtered, state.plans.length, state, todayYmd) +
      '</div>' +
      '</section>' +
      '<section class="charts-grid" aria-label="分类对比与推进趋势">' +
      '<div class="card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h3>各分类进度对比</h3>' +
      '<p class="card-subtitle">点击任意分类可立即联动筛选上方计划</p>' +
      '</div>' +
      '<button type="button" class="btn btn-xs btn-secondary" data-action="open-categories">管理分类</button>' +
      '</div>' +
      '<div id="category-chart-host">' +
      Charts.renderCategoryChart(analytics.categoryStats, state.filters.categoryId) +
      '</div>' +
      '</div>' +
      '<div class="card">' +
      '<div class="card-header">' +
      '<div>' +
      '<h3>近 14 天推进活跃趋势</h3>' +
      '<p class="card-subtitle">自动统计每日打卡、子任务勾选与进度日志</p>' +
      '</div>' +
      '</div>' +
      Charts.renderActivityChart(analytics.dailyActivity, analytics.totalActivity14d) +
      '</div>' +
      '</section>' +
      '</div>'
    );
  }

  function renderTableBodyHtml(filteredPlans, state, todayYmd) {
    const catMap = buildCategoryMap(state.categories);
    const expanded = state.expandedPlanIds || {};

    if (filteredPlans.length === 0) {
      return (
        '<tr><td colspan="7" class="table-empty-cell">' +
        '<div class="empty-state compact">' +
        '<h4>暂无匹配的计划记录</h4>' +
        '<p>调整筛选条件或新建一条计划。</p>' +
        '</div>' +
        '</td></tr>'
      );
    }

    return filteredPlans
      .map(function (plan) {
        const cat = getCategory(catMap, plan.categoryId);
        const progress = Model.computeProgress(plan);
        const risk = Model.computeDueRisk(plan, todayYmd);
        const hasSubtasks = Array.isArray(plan.subtasks) && plan.subtasks.length > 0;
        const isExpanded = Boolean(expanded[plan.id]);

        const statusOptions = Object.keys(Model.STATUSES)
          .map(function (k) {
            return (
              '<option value="' + k + '"' + (plan.status === k ? ' selected' : '') + '>' +
              Model.STATUSES[k].label +
              '</option>'
            );
          })
          .join('');

        let quickProgressCtrl = '';
        if (plan.progressMode === 'metric') {
          quickProgressCtrl =
            '<button type="button" class="btn btn-xs btn-accent" data-action="quick-metric-inc" data-plan-id="' + esc(plan.id) + '">+' + esc(plan.metric.step) + ' ' + esc(plan.metric.unit) + '</button>';
        } else if (plan.progressMode === 'manual') {
          quickProgressCtrl =
            '<input type="range" class="inline-range" min="0" max="100" step="5" value="' + progress + '" style="--fill:' + progress + '%;--fill-color:' + esc(progress >= 100 ? 'var(--color-success)' : cat.color) + '" data-action="inline-manual-range" data-plan-id="' + esc(plan.id) + '" aria-label="拖动调整进度百分比" />';
        }
        const isManualMode = plan.progressMode === 'manual';

        let mainRow =
          '<tr class="plan-row' +
          (risk.level === 'overdue' ? ' is-overdue' : '') +
          (plan.status === 'completed' ? ' is-completed' : '') +
          (state.selectedPlanId === plan.id ? ' is-inspecting' : '') +
          '" data-row-plan-id="' + esc(plan.id) + '">' +
          '<td class="col-code">' +
          '<div class="code-cell-inner">' +
          (hasSubtasks || plan.progressMode === 'subtasks'
            ? '<button type="button" class="expand-btn" data-action="toggle-expand" data-plan-id="' + esc(plan.id) + '" aria-label="展开或收起子任务">' +
              (isExpanded ? ICONS.chevronDown : ICONS.chevronRight) +
              '</button>'
            : '<span class="expand-spacer"></span>') +
          '<span class="plan-code">' + esc(plan.code) + '</span>' +
          '</div>' +
          '</td>' +
          '<td class="col-title">' +
          '<button type="button" class="table-title-btn" data-action="open-detail" data-plan-id="' + esc(plan.id) + '">' + esc(plan.title) + '</button>' +
          '<div class="table-title-sub">' + renderCategoryBadge(cat) + '<span class="mode-tag">' + esc(Model.PROGRESS_MODES[plan.progressMode].label) + '</span></div>' +
          '</td>' +
          '<td class="col-prio">' + renderPriorityBadge(plan.priority) + '</td>' +
          '<td class="col-dates">' +
          '<div class="date-span" title="' + esc((plan.startDate || '未定') + ' → ' + (plan.endDate || '不限')) + '">' + (plan.startDate ? esc(Model.formatShortDate(plan.startDate)) : '—') + ' → ' + (plan.endDate ? esc(Model.formatShortDate(plan.endDate)) : '不限') + '</div>' +
          '<div class="date-risk-wrap">' + renderRiskBadge(risk) + '</div>' +
          '</td>' +
          '<td class="col-progress">' +
          '<div class="table-prog-top">' +
          '<span class="progress-mode-text">' + esc(Model.getProgressDetailText(plan)) + '</span>' +
          '<strong>' + progress + '%</strong>' +
          '</div>' +
          (isManualMode
            ? ''
            : '<div class="progress-bar-track sm">' +
              '<div class="progress-bar-fill' + (progress >= 100 ? ' is-done' : '') + '" style="width:' + progress + '%;' + (progress < 100 ? 'background:' + esc(cat.color) : '') + '"></div>' +
              '</div>') +
          (quickProgressCtrl ? '<div class="table-prog-ctrl' + (isManualMode ? ' is-range' : '') + '">' + quickProgressCtrl + '</div>' : '') +
          '</td>' +
          '<td class="col-status">' +
          '<select class="inline-status-select status-' + esc(plan.status) + '" data-action="inline-status" data-plan-id="' + esc(plan.id) + '" aria-label="修改计划状态">' +
          statusOptions +
          '</select>' +
          '</td>' +
          '<td class="col-actions">' +
          '<div class="row-actions">' +
          '<button type="button" class="icon-btn" data-action="open-detail" data-plan-id="' + esc(plan.id) + '" title="查看详情与时间线">' + ICONS.clock + '</button>' +
          '<button type="button" class="icon-btn" data-action="duplicate-plan" data-plan-id="' + esc(plan.id) + '" title="复制计划">' + ICONS.copy + '</button>' +
          '<button type="button" class="icon-btn" data-action="open-edit" data-plan-id="' + esc(plan.id) + '" title="编辑计划">' + ICONS.edit + '</button>' +
          '<button type="button" class="icon-btn danger" data-action="delete-plan" data-plan-id="' + esc(plan.id) + '" title="删除计划">' + ICONS.trash + '</button>' +
          '</div>' +
          '</td>' +
          '</tr>';

        if (isExpanded) {
          const stList = (plan.subtasks || [])
            .map(function (st) {
              return (
                '<label class="inline-subtask-item' + (st.done ? ' is-done' : '') + '">' +
                '<input type="checkbox" data-action="toggle-subtask" data-plan-id="' + esc(plan.id) + '" data-subtask-id="' + esc(st.id) + '"' + (st.done ? ' checked' : '') + ' />' +
                '<span>' + esc(st.title) + '</span>' +
                '</label>'
              );
            })
            .join('');

          mainRow +=
            '<tr class="subtask-expand-row">' +
            '<td colspan="7">' +
            '<div class="subtask-expand-box">' +
            '<div class="subtask-expand-list">' +
            (stList || '<span class="muted-hint">暂无子任务，可在下方快速添加</span>') +
            '</div>' +
            '<form class="inline-add-subtask" data-action="inline-add-subtask" data-plan-id="' + esc(plan.id) + '">' +
            '<input type="text" class="inline-st-input" name="title" placeholder="+ 快速添加子任务并回车…" autocomplete="off" />' +
            '<button type="submit" class="btn btn-xs btn-secondary">添加</button>' +
            '</form>' +
            '</div>' +
            '</td>' +
            '</tr>';
        }
        return mainRow;
      })
      .join('');
  }

  function renderTableView(state, todayYmd) {
    const filtered = Query.filterAndSortPlans(state.plans, state.filters, todayYmd);
    const catMap = buildCategoryMap(state.categories);
    const sortBy = state.filters.sortBy || 'due_asc';

    const sortArrow = function (matchKeys) {
      if (matchKeys.indexOf(sortBy) === -1) return '<span class="sort-indicator muted">↕</span>';
      return '<span class="sort-indicator active">' + (sortBy.endsWith('_asc') ? '↑' : '↓') + '</span>';
    };

    return (
      '<div class="view-table">' +
      '<div class="card">' +
      '<div class="card-header">' +
      '<div class="query-title-wrap">' +
      '<h3>计划总表</h3>' +
      '<span class="result-count-pill" id="table-result-count">共 ' + filtered.length + ' 条</span>' +
      '</div>' +
      '<div class="query-head-actions">' +
      '<button type="button" class="btn btn-xs btn-ghost" data-action="expand-all-subtasks">展开/收起全部子任务</button>' +
      '<button type="button" class="btn btn-xs btn-secondary" data-action="export-filtered-csv">' + ICONS.download + ' 导出 CSV</button>' +
      '</div>' +
      '</div>' +
      renderFilterBar(state.filters, state.categories, false, state.showAdvancedFilters) +
      '<div id="table-chips-host">' + renderFilterChips(state.filters, catMap) + '</div>' +
      '<div class="table-scroll">' +
      '<table class="plan-table">' +
      '<thead>' +
      '<tr>' +
      '<th><button type="button" class="th-sort-btn" data-action="sort-column" data-col="code">编号 ' + sortArrow(['code_asc']) + '</button></th>' +
      '<th>计划与分类</th>' +
      '<th><button type="button" class="th-sort-btn" data-action="sort-column" data-col="priority">优先级 ' + sortArrow(['priority_desc']) + '</button></th>' +
      '<th><button type="button" class="th-sort-btn" data-action="sort-column" data-col="due">周期与到期状态 ' + sortArrow(['due_asc']) + '</button></th>' +
      '<th><button type="button" class="th-sort-btn" data-action="sort-column" data-col="progress">进度与快捷打卡 ' + sortArrow(['progress_desc', 'progress_asc']) + '</button></th>' +
      '<th>状态</th>' +
      '<th class="th-actions">操作</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody id="plan-table-tbody">' +
      renderTableBodyHtml(filtered, state, todayYmd) +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function renderCalendarView(state, todayYmd) {
    const catMap = buildCategoryMap(state.categories);
    const cal = Query.buildCalendarMonth(state.plans, state.calendarYear, state.calendarMonth, todayYmd);
    const selectedDate = state.selectedDate || todayYmd;
    const selectedCell = cal.cells.find(function (c) {
      return c.date === selectedDate;
    }) || { date: selectedDate, duePlans: [], activePlans: [] };

    const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    const cellsHtml = cal.cells
      .map(function (cell) {
        const allItems = cell.duePlans.concat(cell.activePlans);
        const visible = allItems.slice(0, 3);
        const moreCount = allItems.length - visible.length;
        const isSelected = cell.date === selectedDate;

        const pillsHtml = visible
          .map(function (p) {
            const cat = getCategory(catMap, p.categoryId);
            const isDueHere = p.endDate === cell.date;
            const risk = Model.computeDueRisk(p, todayYmd);
            return (
              '<div class="cal-pill' +
              (isDueHere ? ' is-due-day' : ' is-span-day') +
              (p.status === 'completed' ? ' is-done' : '') +
              (risk.level === 'overdue' && isDueHere ? ' is-overdue' : '') +
              '" style="--pill-color:' + esc(cat.color) + '" data-action="open-detail" data-plan-id="' + esc(p.id) + '" title="' + esc(p.code + ' ' + p.title) + '">' +
              (isDueHere ? '<span class="cal-pill-dot"></span>' : '') +
              '<span class="cal-pill-text">' + esc(p.title) + '</span>' +
              '</div>'
            );
          })
          .join('');

        return (
          '<div class="cal-cell' +
          (!cell.inCurrentMonth ? ' is-outside' : '') +
          (cell.isToday ? ' is-today' : '') +
          (isSelected ? ' is-selected' : '') +
          '" data-action="select-cal-date" data-date="' + esc(cell.date) + '">' +
          '<div class="cal-cell-top">' +
          '<span class="cal-day-num">' + cell.dayNumber + '</span>' +
          (cell.hasOverdue ? '<span class="cal-overdue-dot" title="存在逾期未完成计划"></span>' : '') +
          '</div>' +
          '<div class="cal-cell-items">' +
          pillsHtml +
          (moreCount > 0 ? '<div class="cal-more">+' + moreCount + ' 项</div>' : '') +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    const renderAgendaCard = function (p) {
      const cat = getCategory(catMap, p.categoryId);
      const progress = Model.computeProgress(p);
      const risk = Model.computeDueRisk(p, todayYmd);
      return (
        '<div class="agenda-item" data-action="open-detail" data-plan-id="' + esc(p.id) + '" role="button" tabindex="0">' +
        '<div class="agenda-item-head">' +
        '<span class="plan-code">' + esc(p.code) + '</span>' +
        renderCategoryBadge(cat) +
        renderRiskBadge(risk) +
        '</div>' +
        '<div class="agenda-item-title">' + esc(p.title) + '</div>' +
        '<div class="agenda-item-foot">' +
        '<div class="progress-bar-track sm"><div class="progress-bar-fill" style="width:' + progress + '%;background:' + esc(cat.color) + '"></div></div>' +
        '<span>' + progress + '%</span>' +
        '</div>' +
        '</div>'
      );
    };

    return (
      '<div class="view-calendar">' +
      '<div class="calendar-layout">' +
      '<div class="card calendar-main">' +
      '<div class="card-header cal-header">' +
      '<div class="cal-nav">' +
      '<button type="button" class="icon-btn" data-action="cal-prev-month" aria-label="上个月">' + ICONS.chevronLeft + '</button>' +
      '<h3>' + esc(cal.label) + '</h3>' +
      '<button type="button" class="icon-btn" data-action="cal-next-month" aria-label="下个月">' + ICONS.chevronRight + '</button>' +
      '<button type="button" class="btn btn-xs btn-secondary" data-action="cal-today">回到今日</button>' +
      '</div>' +
      '<div class="cal-legend">' +
      '<span><i class="legend-dot due"></i> 截止日</span>' +
      '<span><i class="legend-dot span"></i> 进行排期</span>' +
      '<span><i class="legend-dot overdue"></i> 逾期预警</span>' +
      '</div>' +
      '</div>' +
      '<div class="cal-weekdays">' +
      weekdays.map(function (w) { return '<div>' + w + '</div>'; }).join('') +
      '</div>' +
      '<div class="cal-grid">' + cellsHtml + '</div>' +
      '</div>' +
      '<aside class="card calendar-agenda">' +
      '<div class="card-header">' +
      '<div>' +
      '<h3>' + esc(selectedDate) + '</h3>' +
      '<p class="card-subtitle">当日日程与截止计划</p>' +
      '</div>' +
      '<button type="button" class="btn btn-xs btn-primary" data-action="create-on-date" data-date="' + esc(selectedDate) + '">' + ICONS.plus + ' 新建</button>' +
      '</div>' +
      '<div class="agenda-section">' +
      '<h4 class="agenda-group-title">当日截止 (' + selectedCell.duePlans.length + ')</h4>' +
      (selectedCell.duePlans.length > 0
        ? selectedCell.duePlans.map(renderAgendaCard).join('')
        : '<p class="agenda-empty">该日期没有截止计划</p>') +
      '</div>' +
      '<div class="agenda-section">' +
      '<h4 class="agenda-group-title">排期进行中 (' + selectedCell.activePlans.length + ')</h4>' +
      (selectedCell.activePlans.length > 0
        ? selectedCell.activePlans.map(renderAgendaCard).join('')
        : '<p class="agenda-empty">该日期没有跨日进行中的计划</p>') +
      '</div>' +
      '</aside>' +
      '</div>' +
      '</div>'
    );
  }

  function renderBoardView(state, todayYmd) {
    const catMap = buildCategoryMap(state.categories);
    const boardFilters = Object.assign({}, state.filters, { status: 'all' });
    const filtered = Query.filterAndSortPlans(state.plans, boardFilters, todayYmd);

    const columns = [
      { key: 'not_started', title: '未开始' },
      { key: 'in_progress', title: '进行中' },
      { key: 'completed', title: '已完成' },
      { key: 'paused', title: '已暂停' }
    ];

    const grouped = { not_started: [], in_progress: [], completed: [], paused: [] };
    filtered.forEach(function (p) {
      if (grouped[p.status]) grouped[p.status].push(p);
      else grouped.not_started.push(p);
    });

    const catOptions = (state.categories || [])
      .map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (state.filters.categoryId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>';
      })
      .join('');

    const colsHtml = columns
      .map(function (col) {
        const items = grouped[col.key];
        const cardsHtml =
          items.length > 0
            ? items
                .map(function (plan) {
                  const cat = getCategory(catMap, plan.categoryId);
                  const progress = Model.computeProgress(plan);
                  const risk = Model.computeDueRisk(plan, todayYmd);
                  const isMetric = plan.progressMode === 'metric';

                  return (
                    '<div class="kanban-card' + (risk.level === 'overdue' ? ' is-overdue' : '') + '" draggable="true" data-plan-id="' + esc(plan.id) + '">' +
                    '<div class="kanban-card-top">' +
                    '<span class="plan-code">' + esc(plan.code) + '</span>' +
                    renderPriorityBadge(plan.priority) +
                    '</div>' +
                    '<button type="button" class="kanban-title-btn" data-action="open-detail" data-plan-id="' + esc(plan.id) + '">' + esc(plan.title) + '</button>' +
                    '<div class="kanban-tags">' +
                    renderCategoryBadge(cat) +
                    renderRiskBadge(risk) +
                    '</div>' +
                    '<div class="kanban-prog">' +
                    '<div class="progress-head-row">' +
                    '<span class="progress-mode-text">' + esc(Model.getProgressDetailText(plan)) + '</span>' +
                    '<strong>' + progress + '%</strong>' +
                    '</div>' +
                    '<div class="progress-bar-track sm">' +
                    '<div class="progress-bar-fill' + (progress >= 100 ? ' is-done' : '') + '" style="width:' + progress + '%;' + (progress < 100 ? 'background:' + esc(cat.color) : '') + '"></div>' +
                    '</div>' +
                    '</div>' +
                    '<div class="kanban-card-foot">' +
                    '<span class="kanban-date">' + (plan.endDate ? '截止 ' + esc(Model.formatShortDate(plan.endDate)) : '未设截止日') + '</span>' +
                    (isMetric
                      ? '<button type="button" class="btn btn-xs btn-accent" data-action="quick-metric-inc" data-plan-id="' + esc(plan.id) + '">+' + esc(plan.metric.step) + ' ' + esc(plan.metric.unit) + '</button>'
                      : '<button type="button" class="btn btn-xs btn-ghost" data-action="open-detail" data-plan-id="' + esc(plan.id) + '">详情</button>') +
                    '</div>' +
                    '</div>'
                  );
                })
                .join('')
            : '<div class="kanban-empty">拖拽计划卡片到此列</div>';

        return (
          '<section class="kanban-col" data-status-col="' + col.key + '">' +
          '<header class="kanban-col-head">' +
          '<div class="kanban-col-title">' +
          '<span class="status-dot status-' + col.key + '"></span>' +
          '<h4>' + col.title + '</h4>' +
          '<span class="col-count">' + items.length + '</span>' +
          '</div>' +
          '<button type="button" class="icon-btn" data-action="create-with-status" data-status="' + col.key + '" title="在此状态新建计划">' + ICONS.plus + '</button>' +
          '</header>' +
          '<div class="kanban-col-body" data-drop-status="' + col.key + '">' +
          cardsHtml +
          '</div>' +
          '</section>'
        );
      })
      .join('');

    return (
      '<div class="view-board">' +
      '<div class="board-toolbar">' +
      '<div class="search-box compact">' +
      '<span class="search-icon">' + ICONS.search + '</span>' +
      '<input type="search" id="query-keyword" class="search-input" placeholder="搜索看板计划…" value="' + esc(state.filters.keyword) + '" autocomplete="off" />' +
      '</div>' +
      '<select class="filter-select compact" data-filter="categoryId">' +
      '<option value="all">全部分类</option>' +
      catOptions +
      '</select>' +
      '<span class="board-tip"><span class="board-tip-desktop">提示：直接拖动卡片到其他列即可变更状态并自动记录时间线日志</span><span class="board-tip-mobile">左右滑动切换状态列 · 点开卡片可修改状态</span></span>' +
      '</div>' +
      '<div class="kanban-grid" id="board-grid-host">' +
      colsHtml +
      '</div>' +
      '</div>'
    );
  }

  function renderDetailDrawer(plan, categories, todayYmd) {
    if (!plan) return '';
    const catMap = buildCategoryMap(categories);
    const cat = getCategory(catMap, plan.categoryId);
    const progress = Model.computeProgress(plan);
    const risk = Model.computeDueRisk(plan, todayYmd);

    const statusOptions = Object.keys(Model.STATUSES)
      .map(function (k) {
        return '<option value="' + k + '"' + (plan.status === k ? ' selected' : '') + '>' + Model.STATUSES[k].label + '</option>';
      })
      .join('');

    let progressWorkspaceHtml = '';
    if (plan.progressMode === 'subtasks') {
      const subtasksHtml = (plan.subtasks || [])
        .map(function (st) {
          return (
            '<div class="drawer-subtask-row' + (st.done ? ' is-done' : '') + '">' +
            '<label class="drawer-subtask-check">' +
            '<input type="checkbox" data-action="drawer-toggle-subtask" data-plan-id="' + esc(plan.id) + '" data-subtask-id="' + esc(st.id) + '"' + (st.done ? ' checked' : '') + ' />' +
            '<span>' + esc(st.title) + '</span>' +
            '</label>' +
            '<button type="button" class="icon-btn xs danger" data-action="drawer-remove-subtask" data-plan-id="' + esc(plan.id) + '" data-subtask-id="' + esc(st.id) + '" title="删除子任务">&times;</button>' +
            '</div>'
          );
        })
        .join('');

      progressWorkspaceHtml =
        '<div class="drawer-section">' +
        '<div class="drawer-section-head"><h4>子任务清单</h4><span class="muted-hint">' + esc(Model.getProgressDetailText(plan)) + '</span></div>' +
        '<div class="drawer-subtask-list">' +
        (subtasksHtml || '<p class="muted-hint">还没有子任务，立即添加一条吧。</p>') +
        '</div>' +
        '<form class="drawer-add-subtask" data-action="drawer-add-subtask" data-plan-id="' + esc(plan.id) + '">' +
        '<input type="text" name="title" placeholder="输入新的子任务标题…" autocomplete="off" required />' +
        '<button type="submit" class="btn btn-sm btn-secondary">添加子任务</button>' +
        '</form>' +
        '</div>';
    } else if (plan.progressMode === 'metric') {
      const m = Model.normalizeMetric(plan.metric);
      progressWorkspaceHtml =
        '<div class="drawer-section">' +
        '<div class="drawer-section-head"><h4>量化目标打卡</h4><span class="muted-hint">目标：' + esc(m.target + ' ' + m.unit) + '</span></div>' +
        '<div class="metric-panel">' +
        '<div class="metric-readout">' +
        '<strong>' + esc(m.current) + '</strong>' +
        '<span>/ ' + esc(m.target) + ' ' + esc(m.unit) + '</span>' +
        '</div>' +
        '<div class="metric-actions">' +
        '<button type="button" class="btn btn-primary" data-action="drawer-metric-inc" data-plan-id="' + esc(plan.id) + '">+' + esc(m.step) + ' ' + esc(m.unit) + ' 快捷打卡</button>' +
        '<form class="metric-custom-form" data-action="drawer-metric-set" data-plan-id="' + esc(plan.id) + '">' +
        '<input type="number" step="any" min="0" name="current" value="' + esc(m.current) + '" aria-label="设置当前数值" />' +
        '<button type="submit" class="btn btn-sm btn-secondary">更新数值</button>' +
        '</form>' +
        '</div>' +
        '</div>' +
        '</div>';
    } else {
      progressWorkspaceHtml =
        '<div class="drawer-section">' +
        '<div class="drawer-section-head"><h4>手动进度调节</h4><strong id="drawer-manual-val">' + progress + '%</strong></div>' +
        '<form class="manual-panel" data-action="drawer-manual-save" data-plan-id="' + esc(plan.id) + '">' +
        '<input type="range" id="drawer-manual-slider" name="percent" min="0" max="100" value="' + progress + '" />' +
        '<div class="manual-presets">' +
        [0, 25, 50, 75, 100]
          .map(function (v) {
            return '<button type="button" class="btn-chip" data-action="drawer-manual-preset" data-val="' + v + '">' + v + '%</button>';
          })
          .join('') +
        '<button type="submit" class="btn btn-sm btn-primary">应用进度</button>' +
        '</div>' +
        '</form>' +
        '</div>';
    }

    const logs = (plan.logs || []).slice().reverse();
    const logsHtml = logs
      .map(function (log) {
        const showDelta = log.fromProgress !== log.toProgress;
        return (
          '<div class="timeline-item type-' + esc(log.type) + '">' +
          '<div class="timeline-dot"></div>' +
          '<div class="timeline-content">' +
          '<div class="timeline-head">' +
          '<span class="timeline-summary">' + esc(log.summary) + '</span>' +
          (showDelta
            ? '<span class="timeline-delta">' + log.fromProgress + '% → ' + log.toProgress + '%</span>'
            : '') +
          '</div>' +
          (log.note ? '<div class="timeline-note">' + esc(log.note) + '</div>' : '') +
          '<div class="timeline-time">' + esc(Model.formatTimestamp(log.timestamp)) + '</div>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="drawer-header">' +
      '<div class="drawer-header-left">' +
      '<span class="plan-code">' + esc(plan.code) + '</span>' +
      renderCategoryBadge(cat) +
      renderPriorityBadge(plan.priority) +
      '</div>' +
      '<div class="drawer-header-actions">' +
      '<button type="button" class="icon-btn" data-action="duplicate-plan" data-plan-id="' + esc(plan.id) + '" title="复制此计划">' + ICONS.copy + '</button>' +
      '<button type="button" class="icon-btn" data-action="open-edit" data-plan-id="' + esc(plan.id) + '" title="编辑计划">' + ICONS.edit + '</button>' +
      '<button type="button" class="icon-btn danger" data-action="delete-plan" data-plan-id="' + esc(plan.id) + '" title="删除计划">' + ICONS.trash + '</button>' +
      '<button type="button" class="icon-btn" data-action="close-drawer" aria-label="关闭详情">' + ICONS.close + '</button>' +
      '</div>' +
      '</div>' +
      '<div class="drawer-body">' +
      '<div class="drawer-hero">' +
      '<div class="drawer-hero-info">' +
      '<h2>' + esc(plan.title) + '</h2>' +
      (plan.description ? '<p class="drawer-desc">' + esc(plan.description) + '</p>' : '') +
      '<div class="drawer-meta-row">' +
      '<select class="inline-status-select status-' + esc(plan.status) + '" data-action="inline-status" data-plan-id="' + esc(plan.id) + '">' +
      statusOptions +
      '</select>' +
      renderRiskBadge(risk) +
      '<span class="mode-tag">' + esc(Model.PROGRESS_MODES[plan.progressMode].label) + '</span>' +
      '</div>' +
      '<div class="drawer-dates">' +
      ICONS.clock + ' 周期：' + (plan.startDate ? esc(plan.startDate) : '未定') + ' → ' + (plan.endDate ? esc(plan.endDate) : '不限') +
      '</div>' +
      '</div>' +
      Charts.renderProgressRing(progress, 82, 7, progress >= 100 ? 'var(--color-success)' : cat.color) +
      '</div>' +
      '<div class="checkin-note-bar">' +
      '<input type="text" id="drawer-checkin-note" placeholder="可选：为接下来的打卡/勾选附上一句进度备注…" autocomplete="off" />' +
      '</div>' +
      progressWorkspaceHtml +
      '<div class="drawer-section">' +
      '<div class="drawer-section-head"><h4>进度变更时间线</h4><span class="muted-hint">共 ' + logs.length + ' 条记录</span></div>' +
      '<form class="drawer-note-form" data-action="drawer-add-note" data-plan-id="' + esc(plan.id) + '">' +
      '<input type="text" name="note" placeholder="记录一条阶段复盘或进展说明…" autocomplete="off" required />' +
      '<button type="submit" class="btn btn-sm btn-secondary">记一条笔记</button>' +
      '</form>' +
      '<div class="timeline-list">' +
      (logsHtml || '<p class="muted-hint">暂无变更日志</p>') +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  return {
    ICONS: ICONS,
    renderDashboardView: renderDashboardView,
    renderQueryResultsHtml: renderQueryResultsHtml,
    renderTableView: renderTableView,
    renderTableBodyHtml: renderTableBodyHtml,
    renderFilterChips: renderFilterChips,
    renderCalendarView: renderCalendarView,
    renderBoardView: renderBoardView,
    renderDetailDrawer: renderDetailDrawer
  };
});
