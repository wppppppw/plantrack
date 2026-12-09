(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PlanTracker = root.PlanTracker || {};
  root.PlanTracker.Model = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const PRIORITIES = {
    high: { key: 'high', label: '高优先级', shortLabel: '高', order: 1 },
    medium: { key: 'medium', label: '中优先级', shortLabel: '中', order: 2 },
    low: { key: 'low', label: '低优先级', shortLabel: '低', order: 3 }
  };

  const STATUSES = {
    not_started: { key: 'not_started', label: '未开始', order: 1 },
    in_progress: { key: 'in_progress', label: '进行中', order: 2 },
    completed: { key: 'completed', label: '已完成', order: 3 },
    paused: { key: 'paused', label: '已暂停', order: 4 }
  };

  const PROGRESS_MODES = {
    subtasks: { key: 'subtasks', label: '子任务汇总' },
    metric: { key: 'metric', label: '量化目标' },
    manual: { key: 'manual', label: '手动百分比' }
  };

  function generateId(prefix) {
    const p = prefix || 'id';
    return p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatLocalDate(date) {
    const d = date instanceof Date ? date : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function isValidYmd(str) {
    return typeof str === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(str);
  }

  function parseYmdParts(ymd) {
    if (!isValidYmd(ymd)) return null;
    const parts = ymd.split('-').map(Number);
    return { y: parts[0], m: parts[1], d: parts[2] };
  }

  function addDays(ymd, offsetDays) {
    const parts = parseYmdParts(ymd);
    if (!parts) return formatLocalDate(new Date());
    const d = new Date(parts.y, parts.m - 1, parts.d + Number(offsetDays || 0));
    return formatLocalDate(d);
  }

  function diffDays(fromYmd, toYmd) {
    const a = parseYmdParts(fromYmd);
    const b = parseYmdParts(toYmd);
    if (!a || !b) return null;
    const utcA = Date.UTC(a.y, a.m - 1, a.d);
    const utcB = Date.UTC(b.y, b.m - 1, b.d);
    return Math.round((utcB - utcA) / 86400000);
  }

  function formatTimestamp(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString);
    return (
      d.getFullYear() +
      '-' +
      pad2(d.getMonth() + 1) +
      '-' +
      pad2(d.getDate()) +
      ' ' +
      pad2(d.getHours()) +
      ':' +
      pad2(d.getMinutes())
    );
  }

  function formatShortDate(ymd) {
    const p = parseYmdParts(ymd);
    if (!p) return '—';
    return pad2(p.m) + '/' + pad2(p.d);
  }

  function roundNumber(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return 0;
    return Math.round(num * 100) / 100;
  }

  function clampPercent(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Math.min(100, Math.max(0, Math.round(num)));
  }

  function generateNextCode(plans) {
    let maxNum = 0;
    const list = Array.isArray(plans) ? plans : [];
    for (let i = 0; i < list.length; i++) {
      const code = list[i] && typeof list[i].code === 'string' ? list[i].code : '';
      const match = /^PLN-(\d+)$/i.exec(code.trim());
      if (match) {
        const val = parseInt(match[1], 10);
        if (val > maxNum) maxNum = val;
      }
    }
    return 'PLN-' + String(maxNum + 1).padStart(3, '0');
  }

  function normalizeSubtasks(subtasks) {
    if (!Array.isArray(subtasks)) return [];
    return subtasks
      .filter(function (st) {
        return st && typeof st.title === 'string' && st.title.trim().length > 0;
      })
      .map(function (st) {
        return {
          id: st.id || generateId('st'),
          title: st.title.trim(),
          done: Boolean(st.done)
        };
      });
  }

  function normalizeMetric(metric) {
    const m = metric && typeof metric === 'object' ? metric : {};
    const target = roundNumber(m.target);
    const current = roundNumber(m.current);
    const step = roundNumber(m.step);
    return {
      current: current >= 0 ? current : 0,
      target: target > 0 ? target : 10,
      unit: typeof m.unit === 'string' && m.unit.trim() ? m.unit.trim() : '次',
      step: step > 0 ? step : 1
    };
  }

  function computeProgress(plan) {
    if (!plan || typeof plan !== 'object') return 0;
    if (plan.progressMode === 'subtasks') {
      const list = Array.isArray(plan.subtasks) ? plan.subtasks : [];
      if (list.length === 0) return 0;
      let done = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].done) done++;
      }
      return clampPercent((done / list.length) * 100);
    }
    if (plan.progressMode === 'metric') {
      const m = plan.metric || {};
      const target = Number(m.target) || 0;
      const current = Number(m.current) || 0;
      if (target <= 0) return 0;
      return clampPercent((current / target) * 100);
    }
    return clampPercent(plan.manualProgress);
  }

  function getProgressDetailText(plan) {
    if (!plan) return '';
    if (plan.progressMode === 'subtasks') {
      const list = Array.isArray(plan.subtasks) ? plan.subtasks : [];
      const done = list.filter(function (s) {
        return s && s.done;
      }).length;
      return done + ' / ' + list.length + ' 子任务';
    }
    if (plan.progressMode === 'metric') {
      const m = normalizeMetric(plan.metric);
      return m.current + ' / ' + m.target + ' ' + m.unit;
    }
    return computeProgress(plan) + '%（手动）';
  }

  function computeDueRisk(plan, todayYmd) {
    const today = isValidYmd(todayYmd) ? todayYmd : formatLocalDate(new Date());
    if (!plan) {
      return { level: 'no_due_date', label: '未设截止日', daysDiff: null, isAlert: false };
    }
    if (plan.status === 'completed') {
      return { level: 'done', label: '已完成', daysDiff: null, isAlert: false };
    }
    if (!isValidYmd(plan.endDate)) {
      return { level: 'no_due_date', label: '未设截止日', daysDiff: null, isAlert: false };
    }
    const diff = diffDays(today, plan.endDate);
    if (diff < 0) {
      return {
        level: 'overdue',
        label: '已逾期 ' + Math.abs(diff) + ' 天',
        daysDiff: diff,
        isAlert: true
      };
    }
    if (diff === 0) {
      return { level: 'due_today', label: '今日到期', daysDiff: 0, isAlert: true };
    }
    if (diff <= 3) {
      return {
        level: 'due_soon',
        label: diff + ' 天后到期',
        daysDiff: diff,
        isAlert: true
      };
    }
    return {
      level: 'on_track',
      label: '剩余 ' + diff + ' 天',
      daysDiff: diff,
      isAlert: false
    };
  }

  function makeLog(opts, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const timestamp = opts.timestamp || tsDate.toISOString();
    const date = isValidYmd(opts.date) ? opts.date : formatLocalDate(tsDate);
    return {
      id: opts.id || generateId('log'),
      timestamp: timestamp,
      date: date,
      type: opts.type || 'progress',
      summary: String(opts.summary || '').trim(),
      note: String(opts.note || '').trim(),
      fromProgress: clampPercent(opts.fromProgress),
      toProgress: clampPercent(opts.toProgress)
    };
  }

  function clonePlan(plan) {
    return JSON.parse(JSON.stringify(plan));
  }

  function syncStatusWithProgress(currentStatus, nextProgress, isDoneCondition) {
    if (currentStatus === 'paused') {
      if (isDoneCondition || nextProgress >= 100) return 'completed';
      return 'paused';
    }
    if (isDoneCondition || nextProgress >= 100) {
      return 'completed';
    }
    if (nextProgress > 0) {
      return 'in_progress';
    }
    if (currentStatus === 'completed') {
      return 'not_started';
    }
    return currentStatus;
  }

  function createPlan(input, existingPlans, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const iso = tsDate.toISOString();
    const progressMode = PROGRESS_MODES[input.progressMode] ? input.progressMode : 'subtasks';
    const subtasks = normalizeSubtasks(input.subtasks);
    const metric = normalizeMetric(input.metric);
    const manualProgress = clampPercent(input.manualProgress);
    const priority = PRIORITIES[input.priority] ? input.priority : 'medium';

    let status = STATUSES[input.status] ? input.status : 'not_started';
    const plan = {
      id: input.id || generateId('pln'),
      code:
        typeof input.code === 'string' && input.code.trim()
          ? input.code.trim().toUpperCase()
          : generateNextCode(existingPlans),
      title: String(input.title || '未命名计划').trim() || '未命名计划',
      description: String(input.description || '').trim(),
      categoryId: String(input.categoryId || 'cat_study'),
      priority: priority,
      status: status,
      startDate: isValidYmd(input.startDate) ? input.startDate : formatLocalDate(tsDate),
      endDate: isValidYmd(input.endDate) ? input.endDate : '',
      progressMode: progressMode,
      subtasks: subtasks,
      metric: metric,
      manualProgress: manualProgress,
      logs: Array.isArray(input.logs) ? input.logs.slice() : [],
      createdAt: input.createdAt || iso,
      updatedAt: input.updatedAt || iso
    };

    const initialProgress = computeProgress(plan);
    if (!input.status) {
      plan.status = syncStatusWithProgress('not_started', initialProgress, initialProgress >= 100);
    }
    if (plan.logs.length === 0) {
      plan.logs.push(
        makeLog(
          {
            type: 'created',
            summary: '创建计划（' + PROGRESS_MODES[plan.progressMode].label + '，初始进度 ' + initialProgress + '%）',
            note: '',
            fromProgress: 0,
            toProgress: initialProgress
          },
          tsDate
        )
      );
    }
    return plan;
  }

  function updatePlanFields(plan, patch, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevProgress = computeProgress(plan);
    const prevStatus = plan.status;

    if (typeof patch.title === 'string' && patch.title.trim()) {
      next.title = patch.title.trim();
    }
    if (typeof patch.description === 'string') {
      next.description = patch.description.trim();
    }
    if (typeof patch.categoryId === 'string' && patch.categoryId.trim()) {
      next.categoryId = patch.categoryId.trim();
    }
    if (patch.priority && PRIORITIES[patch.priority]) {
      next.priority = patch.priority;
    }
    if (patch.status && STATUSES[patch.status]) {
      next.status = patch.status;
    }
    if (patch.startDate !== undefined) {
      next.startDate = isValidYmd(patch.startDate) ? patch.startDate : '';
    }
    if (patch.endDate !== undefined) {
      next.endDate = isValidYmd(patch.endDate) ? patch.endDate : '';
    }
    if (patch.progressMode && PROGRESS_MODES[patch.progressMode]) {
      next.progressMode = patch.progressMode;
    }
    if (patch.subtasks !== undefined) {
      next.subtasks = normalizeSubtasks(patch.subtasks);
    }
    if (patch.metric !== undefined) {
      next.metric = normalizeMetric(patch.metric);
    }
    if (patch.manualProgress !== undefined) {
      next.manualProgress = clampPercent(patch.manualProgress);
    }

    const nextProgress = computeProgress(next);
    if (!patch.status && nextProgress !== prevProgress) {
      next.status = syncStatusWithProgress(next.status, nextProgress, nextProgress >= 100);
    }
    if (next.status === 'completed' && next.progressMode === 'manual' && next.manualProgress < 100) {
      next.manualProgress = 100;
    }

    const finalProgress = computeProgress(next);
    const changes = [];
    if (finalProgress !== prevProgress) {
      changes.push('进度 ' + prevProgress + '% → ' + finalProgress + '%');
    }
    if (next.status !== prevStatus) {
      changes.push('状态 ' + STATUSES[prevStatus].label + ' → ' + STATUSES[next.status].label);
    }
    if (changes.length > 0) {
      next.logs.push(
        makeLog(
          {
            type: finalProgress !== prevProgress ? 'progress' : 'status',
            summary: '编辑更新：' + changes.join('，'),
            note: patch.logNote || '',
            fromProgress: prevProgress,
            toProgress: finalProgress
          },
          tsDate
        )
      );
    }
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function toggleSubtask(plan, subtaskId, note, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevProgress = computeProgress(plan);
    const target = next.subtasks.find(function (s) {
      return s.id === subtaskId;
    });
    if (!target) return next;

    target.done = !target.done;
    const nextProgress = computeProgress(next);
    const allDone =
      next.subtasks.length > 0 &&
      next.subtasks.every(function (s) {
        return s.done;
      });

    if (next.progressMode === 'subtasks') {
      next.status = syncStatusWithProgress(next.status, nextProgress, allDone);
    }
    next.logs.push(
      makeLog(
        {
          type: 'subtask',
          summary: (target.done ? '完成子任务' : '取消完成子任务') + '「' + target.title + '」',
          note: note || '',
          fromProgress: prevProgress,
          toProgress: nextProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function addSubtask(plan, title, now) {
    const clean = String(title || '').trim();
    if (!clean) return clonePlan(plan);
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevProgress = computeProgress(plan);
    next.subtasks.push({
      id: generateId('st'),
      title: clean,
      done: false
    });
    const nextProgress = computeProgress(next);
    if (next.progressMode === 'subtasks' && next.status === 'completed' && nextProgress < 100) {
      next.status = 'in_progress';
    }
    next.logs.push(
      makeLog(
        {
          type: 'subtask',
          summary: '新增子任务「' + clean + '」',
          note: '',
          fromProgress: prevProgress,
          toProgress: nextProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function removeSubtask(plan, subtaskId, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevProgress = computeProgress(plan);
    const idx = next.subtasks.findIndex(function (s) {
      return s.id === subtaskId;
    });
    if (idx === -1) return next;
    const removed = next.subtasks.splice(idx, 1)[0];
    const nextProgress = computeProgress(next);
    const allDone =
      next.subtasks.length > 0 &&
      next.subtasks.every(function (s) {
        return s.done;
      });
    if (next.progressMode === 'subtasks') {
      next.status = syncStatusWithProgress(next.status, nextProgress, allDone);
    }
    next.logs.push(
      makeLog(
        {
          type: 'subtask',
          summary: '移除子任务「' + removed.title + '」',
          note: '',
          fromProgress: prevProgress,
          toProgress: nextProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function setMetricCurrent(plan, newCurrent, note, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    next.metric = normalizeMetric(next.metric);
    const prevVal = next.metric.current;
    const prevProgress = computeProgress(plan);
    const sanitized = Math.max(0, roundNumber(newCurrent));
    if (sanitized === prevVal && !String(note || '').trim()) {
      return next;
    }
    next.metric.current = sanitized;
    const diff = roundNumber(sanitized - prevVal);
    const nextProgress = computeProgress(next);

    if (next.progressMode === 'metric') {
      next.status = syncStatusWithProgress(
        next.status,
        nextProgress,
        next.metric.current >= next.metric.target
      );
    }
    const signStr = diff > 0 ? '+' + diff : String(diff);
    next.logs.push(
      makeLog(
        {
          type: 'progress',
          summary:
            '量化更新 ' +
            signStr +
            ' ' +
            next.metric.unit +
            '（' +
            prevVal +
            ' → ' +
            sanitized +
            ' / ' +
            next.metric.target +
            ' ' +
            next.metric.unit +
            '）',
          note: note || '',
          fromProgress: prevProgress,
          toProgress: nextProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function incrementMetric(plan, delta, note, now) {
    const m = normalizeMetric(plan.metric);
    const step = delta === undefined || delta === null ? m.step : Number(delta);
    const nextVal = Math.max(0, roundNumber(m.current + (Number.isFinite(step) ? step : m.step)));
    return setMetricCurrent(plan, nextVal, note, now);
  }

  function setManualProgress(plan, percent, note, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevProgress = computeProgress(plan);
    const clamped = clampPercent(percent);
    if (clamped === prevProgress && !String(note || '').trim()) {
      return next;
    }
    next.manualProgress = clamped;
    if (next.progressMode === 'manual') {
      next.status = syncStatusWithProgress(next.status, clamped, clamped >= 100);
    }
    next.logs.push(
      makeLog(
        {
          type: 'progress',
          summary: '手动调整进度：' + prevProgress + '% → ' + clamped + '%',
          note: note || '',
          fromProgress: prevProgress,
          toProgress: clamped
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function updateStatus(plan, nextStatus, note, now) {
    if (!STATUSES[nextStatus]) return clonePlan(plan);
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const prevStatus = next.status;
    const prevProgress = computeProgress(next);
    if (prevStatus === nextStatus && !String(note || '').trim()) {
      return next;
    }
    next.status = nextStatus;
    if (nextStatus === 'completed' && next.progressMode === 'manual' && next.manualProgress < 100) {
      next.manualProgress = 100;
    }
    const nextProgress = computeProgress(next);
    next.logs.push(
      makeLog(
        {
          type: 'status',
          summary: '状态变更：' + STATUSES[prevStatus].label + ' → ' + STATUSES[nextStatus].label,
          note: note || '',
          fromProgress: prevProgress,
          toProgress: nextProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function addProgressNote(plan, note, now) {
    const clean = String(note || '').trim();
    if (!clean) return clonePlan(plan);
    const tsDate = now instanceof Date ? now : new Date();
    const next = clonePlan(plan);
    const currentProgress = computeProgress(next);
    next.logs.push(
      makeLog(
        {
          type: 'note',
          summary: '记录进度复盘笔记',
          note: clean,
          fromProgress: currentProgress,
          toProgress: currentProgress
        },
        tsDate
      )
    );
    next.updatedAt = tsDate.toISOString();
    return next;
  }

  function duplicatePlan(plan, existingPlans, now) {
    const tsDate = now instanceof Date ? now : new Date();
    const nextCode = generateNextCode(existingPlans);
    const clonedSubtasks = (plan.subtasks || []).map(function (st) {
      return {
        id: generateId('st'),
        title: st.title,
        done: false
      };
    });
    const m = normalizeMetric(plan.metric);
    const copy = createPlan(
      {
        code: nextCode,
        title: plan.title + ' (副本)',
        description: plan.description,
        categoryId: plan.categoryId,
        priority: plan.priority,
        status: 'not_started',
        startDate: formatLocalDate(tsDate),
        endDate: plan.endDate,
        progressMode: plan.progressMode,
        subtasks: clonedSubtasks,
        metric: {
          current: 0,
          target: m.target,
          unit: m.unit,
          step: m.step
        },
        manualProgress: 0,
        logs: [
          makeLog(
            {
              type: 'created',
              summary: '由 ' + plan.code + ' 复制创建（进度已归零）',
              note: '',
              fromProgress: 0,
              toProgress: 0
            },
            tsDate
          )
        ]
      },
      existingPlans,
      tsDate
    );
    return copy;
  }

  return {
    PRIORITIES: PRIORITIES,
    STATUSES: STATUSES,
    PROGRESS_MODES: PROGRESS_MODES,
    generateId: generateId,
    formatLocalDate: formatLocalDate,
    isValidYmd: isValidYmd,
    addDays: addDays,
    diffDays: diffDays,
    formatTimestamp: formatTimestamp,
    formatShortDate: formatShortDate,
    roundNumber: roundNumber,
    clampPercent: clampPercent,
    generateNextCode: generateNextCode,
    normalizeSubtasks: normalizeSubtasks,
    normalizeMetric: normalizeMetric,
    computeProgress: computeProgress,
    getProgressDetailText: getProgressDetailText,
    computeDueRisk: computeDueRisk,
    makeLog: makeLog,
    clonePlan: clonePlan,
    createPlan: createPlan,
    updatePlanFields: updatePlanFields,
    toggleSubtask: toggleSubtask,
    addSubtask: addSubtask,
    removeSubtask: removeSubtask,
    setMetricCurrent: setMetricCurrent,
    incrementMetric: incrementMetric,
    setManualProgress: setManualProgress,
    updateStatus: updateStatus,
    addProgressNote: addProgressNote,
    duplicatePlan: duplicatePlan
  };
});
