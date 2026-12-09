(function (root, factory) {
  let Model;
  if (typeof module !== 'undefined' && module.exports) {
    Model = require('./model.js');
  } else {
    Model = root.PlanTracker && root.PlanTracker.Model;
  }
  const api = factory(Model);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PlanTracker = root.PlanTracker || {};
  root.PlanTracker.Query = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Model) {
  'use strict';

  function createDefaultFilters() {
    return {
      keyword: '',
      categoryId: 'all',
      status: 'all',
      risk: 'all',
      priority: 'all',
      progressBucket: 'all',
      dateFrom: '',
      dateTo: '',
      sortBy: 'due_asc'
    };
  }

  function hasActiveFilters(filters) {
    if (!filters) return false;
    return (
      Boolean(filters.keyword && filters.keyword.trim()) ||
      (filters.categoryId && filters.categoryId !== 'all') ||
      (filters.status && filters.status !== 'all') ||
      (filters.risk && filters.risk !== 'all') ||
      (filters.priority && filters.priority !== 'all') ||
      (filters.progressBucket && filters.progressBucket !== 'all') ||
      Boolean(filters.dateFrom) ||
      Boolean(filters.dateTo)
    );
  }

  function matchesProgressBucket(progress, bucket) {
    if (!bucket || bucket === 'all') return true;
    if (bucket === '0') return progress === 0;
    if (bucket === '1-49') return progress >= 1 && progress <= 49;
    if (bucket === '50-99') return progress >= 50 && progress <= 99;
    if (bucket === '100') return progress === 100;
    return true;
  }

  function matchesDateRange(plan, dateFrom, dateTo) {
    const hasFrom = Model.isValidYmd(dateFrom);
    const hasTo = Model.isValidYmd(dateTo);
    if (!hasFrom && !hasTo) return true;

    const pStart = Model.isValidYmd(plan.startDate) ? plan.startDate : plan.endDate;
    const pEnd = Model.isValidYmd(plan.endDate) ? plan.endDate : plan.startDate;
    if (!pStart && !pEnd) return false;

    const rangeStart = pStart || pEnd;
    const rangeEnd = pEnd || pStart;

    if (hasFrom && rangeEnd < dateFrom) return false;
    if (hasTo && rangeStart > dateTo) return false;
    return true;
  }

  function matchesKeyword(plan, keyword) {
    const q = String(keyword || '').trim().toLowerCase();
    if (!q) return true;
    if ((plan.code || '').toLowerCase().indexOf(q) !== -1) return true;
    if ((plan.title || '').toLowerCase().indexOf(q) !== -1) return true;
    if ((plan.description || '').toLowerCase().indexOf(q) !== -1) return true;
    if (Array.isArray(plan.subtasks)) {
      for (let i = 0; i < plan.subtasks.length; i++) {
        if ((plan.subtasks[i].title || '').toLowerCase().indexOf(q) !== -1) {
          return true;
        }
      }
    }
    return false;
  }

  function matchesRisk(riskObj, riskFilter) {
    if (!riskFilter || riskFilter === 'all') return true;
    if (riskFilter === 'alerts') {
      return riskObj.level === 'overdue' || riskObj.level === 'due_today' || riskObj.level === 'due_soon';
    }
    if (riskFilter === 'soon_or_today') {
      return riskObj.level === 'due_today' || riskObj.level === 'due_soon';
    }
    return riskObj.level === riskFilter;
  }

  function filterAndSortPlans(plans, filters, todayYmd) {
    const today = Model.isValidYmd(todayYmd) ? todayYmd : Model.formatLocalDate(new Date());
    const f = Object.assign(createDefaultFilters(), filters || {});
    const list = Array.isArray(plans) ? plans : [];

    const enriched = [];
    for (let i = 0; i < list.length; i++) {
      const plan = list[i];
      const progress = Model.computeProgress(plan);
      const risk = Model.computeDueRisk(plan, today);

      if (!matchesKeyword(plan, f.keyword)) continue;
      if (f.categoryId !== 'all' && plan.categoryId !== f.categoryId) continue;
      if (f.status !== 'all' && plan.status !== f.status) continue;
      if (!matchesRisk(risk, f.risk)) continue;
      if (f.priority !== 'all' && plan.priority !== f.priority) continue;
      if (!matchesProgressBucket(progress, f.progressBucket)) continue;
      if (!matchesDateRange(plan, f.dateFrom, f.dateTo)) continue;

      enriched.push({
        plan: plan,
        progress: progress,
        risk: risk
      });
    }

    const sortBy = f.sortBy || 'due_asc';
    enriched.sort(function (a, b) {
      if (sortBy === 'due_asc') {
        const aDone = a.plan.status === 'completed' ? 1 : 0;
        const bDone = b.plan.status === 'completed' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const aEnd = a.plan.endDate || '9999-12-31';
        const bEnd = b.plan.endDate || '9999-12-31';
        if (aEnd !== bEnd) return aEnd < bEnd ? -1 : 1;
        return a.plan.code.localeCompare(b.plan.code);
      }
      if (sortBy === 'priority_desc') {
        const aOrd = (Model.PRIORITIES[a.plan.priority] || Model.PRIORITIES.medium).order;
        const bOrd = (Model.PRIORITIES[b.plan.priority] || Model.PRIORITIES.medium).order;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return (a.plan.endDate || '9999-12-31').localeCompare(b.plan.endDate || '9999-12-31');
      }
      if (sortBy === 'progress_desc') {
        if (b.progress !== a.progress) return b.progress - a.progress;
        return a.plan.code.localeCompare(b.plan.code);
      }
      if (sortBy === 'progress_asc') {
        if (a.progress !== b.progress) return a.progress - b.progress;
        return a.plan.code.localeCompare(b.plan.code);
      }
      if (sortBy === 'updated_desc') {
        const aTs = a.plan.updatedAt || '';
        const bTs = b.plan.updatedAt || '';
        if (bTs !== aTs) return bTs < aTs ? -1 : 1;
        return a.plan.code.localeCompare(b.plan.code);
      }
      return a.plan.code.localeCompare(b.plan.code);
    });

    return enriched.map(function (item) {
      return item.plan;
    });
  }

  function computeAnalytics(plans, categories, todayYmd) {
    const today = Model.isValidYmd(todayYmd) ? todayYmd : Model.formatLocalDate(new Date());
    const list = Array.isArray(plans) ? plans : [];
    const cats = Array.isArray(categories) ? categories : [];

    let totalProgressSum = 0;
    let notStartedCount = 0;
    let inProgressCount = 0;
    let completedCount = 0;
    let pausedCount = 0;
    let overdueCount = 0;
    let dueTodayCount = 0;
    let dueSoonCount = 0;
    let totalSubtasks = 0;
    let doneSubtasks = 0;

    const catMap = {};
    for (let c = 0; c < cats.length; c++) {
      catMap[cats[c].id] = {
        id: cats[c].id,
        name: cats[c].name,
        color: cats[c].color,
        count: 0,
        completedCount: 0,
        overdueCount: 0,
        progressSum: 0,
        avgProgress: 0
      };
    }

    const dailyMap = {};
    const dailyDays = [];
    for (let d = 13; d >= 0; d--) {
      const ymd = Model.addDays(today, -d);
      const entry = {
        date: ymd,
        shortLabel: ymd.slice(5),
        count: 0,
        planIds: {}
      };
      dailyMap[ymd] = entry;
      dailyDays.push(entry);
    }

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const progress = Model.computeProgress(p);
      const risk = Model.computeDueRisk(p, today);
      totalProgressSum += progress;

      if (p.status === 'not_started') notStartedCount++;
      else if (p.status === 'in_progress') inProgressCount++;
      else if (p.status === 'completed') completedCount++;
      else if (p.status === 'paused') pausedCount++;

      if (risk.level === 'overdue') overdueCount++;
      else if (risk.level === 'due_today') dueTodayCount++;
      else if (risk.level === 'due_soon') dueSoonCount++;

      if (Array.isArray(p.subtasks)) {
        totalSubtasks += p.subtasks.length;
        for (let s = 0; s < p.subtasks.length; s++) {
          if (p.subtasks[s] && p.subtasks[s].done) doneSubtasks++;
        }
      }

      if (!catMap[p.categoryId]) {
        catMap[p.categoryId] = {
          id: p.categoryId || 'uncategorized',
          name: '未分类',
          color: '#64748b',
          count: 0,
          completedCount: 0,
          overdueCount: 0,
          progressSum: 0,
          avgProgress: 0
        };
      }
      const bucket = catMap[p.categoryId];
      bucket.count++;
      bucket.progressSum += progress;
      if (p.status === 'completed') bucket.completedCount++;
      if (risk.level === 'overdue') bucket.overdueCount++;

      if (Array.isArray(p.logs)) {
        for (let l = 0; l < p.logs.length; l++) {
          const log = p.logs[l];
          if (!log || !log.date || !dailyMap[log.date]) continue;
          if (log.type === 'created') continue;
          dailyMap[log.date].count++;
          dailyMap[log.date].planIds[p.id] = true;
        }
      }
    }

    const categoryStats = Object.keys(catMap)
      .map(function (key) {
        const item = catMap[key];
        item.avgProgress = item.count > 0 ? Math.round(item.progressSum / item.count) : 0;
        return item;
      })
      .filter(function (item) {
        return item.count > 0 || cats.some(function (c) { return c.id === item.id; });
      });

    const dailyActivity = dailyDays.map(function (entry) {
      return {
        date: entry.date,
        shortLabel: entry.shortLabel,
        count: entry.count,
        planCount: Object.keys(entry.planIds).length
      };
    });

    const totalPlans = list.length;
    const avgProgress = totalPlans > 0 ? Math.round(totalProgressSum / totalPlans) : 0;
    const totalActivity14d = dailyActivity.reduce(function (sum, item) {
      return sum + item.count;
    }, 0);

    return {
      totalPlans: totalPlans,
      avgProgress: avgProgress,
      notStartedCount: notStartedCount,
      inProgressCount: inProgressCount,
      completedCount: completedCount,
      pausedCount: pausedCount,
      overdueCount: overdueCount,
      dueTodayCount: dueTodayCount,
      dueSoonCount: dueSoonCount,
      alertTotalCount: overdueCount + dueTodayCount + dueSoonCount,
      totalSubtasks: totalSubtasks,
      doneSubtasks: doneSubtasks,
      categoryStats: categoryStats,
      dailyActivity: dailyActivity,
      totalActivity14d: totalActivity14d
    };
  }

  function buildCalendarMonth(plans, year, monthIndex0, todayYmd) {
    const today = Model.isValidYmd(todayYmd) ? todayYmd : Model.formatLocalDate(new Date());
    const firstOfMonth = new Date(year, monthIndex0, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    const gridStart = new Date(year, monthIndex0, 1 - startWeekday);
    const list = Array.isArray(plans) ? plans : [];

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const ymd = Model.formatLocalDate(d);
      const duePlans = [];
      const activePlans = [];

      for (let pIdx = 0; pIdx < list.length; pIdx++) {
        const p = list[pIdx];
        if (p.endDate === ymd) {
          duePlans.push(p);
        } else if (
          Model.isValidYmd(p.startDate) &&
          Model.isValidYmd(p.endDate) &&
          p.startDate <= ymd &&
          p.endDate >= ymd
        ) {
          activePlans.push(p);
        } else if (p.startDate === ymd && !p.endDate) {
          activePlans.push(p);
        }
      }

      const hasOverdue = duePlans.some(function (p) {
        return Model.computeDueRisk(p, today).level === 'overdue';
      });

      cells.push({
        date: ymd,
        dayNumber: d.getDate(),
        inCurrentMonth: d.getMonth() === monthIndex0,
        isToday: ymd === today,
        duePlans: duePlans,
        activePlans: activePlans,
        hasOverdue: hasOverdue
      });
    }

    return {
      year: year,
      monthIndex0: monthIndex0,
      label: year + '年' + String(monthIndex0 + 1).padStart(2, '0') + '月',
      cells: cells
    };
  }

  return {
    createDefaultFilters: createDefaultFilters,
    hasActiveFilters: hasActiveFilters,
    filterAndSortPlans: filterAndSortPlans,
    computeAnalytics: computeAnalytics,
    buildCalendarMonth: buildCalendarMonth
  };
});
