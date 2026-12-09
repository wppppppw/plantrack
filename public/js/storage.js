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
  root.PlanTracker.Storage = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Model) {
  'use strict';

  const STORAGE_KEY = 'plantrack_state_v1';
  const SCHEMA_VERSION = 1;

  const CATEGORY_COLORS = [
    '#4f46e5', // Indigo
    '#0d9488', // Teal
    '#d97706', // Amber
    '#e11d48', // Rose
    '#2563eb', // Blue
    '#7c3aed', // Violet
    '#059669', // Emerald
    '#ea580c'  // Orange
  ];

  const DEFAULT_CATEGORIES = [
    { id: 'cat_study', name: '学习成长', color: '#4f46e5' },
    { id: 'cat_work', name: '工作项目', color: '#0d9488' },
    { id: 'cat_habit', name: '日常习惯', color: '#d97706' },
    { id: 'cat_life', name: '生活事务', color: '#e11d48' }
  ];

  function makeSeedTimestamp(ymd, hour, minute) {
    return ymd + 'T' + String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00';
  }

  function createDemoSeedData(todayYmd) {
    const today = Model.isValidYmd(todayYmd) ? todayYmd : Model.formatLocalDate(new Date());
    const d = function (offset) {
      return Model.addDays(today, offset);
    };

    const categories = DEFAULT_CATEGORIES.map(function (c) {
      return Object.assign({}, c);
    });

    const plans = [
      {
        id: 'demo_pln_1',
        code: 'PLN-001',
        title: '核心课程期末与实战复盘',
        description: '按模块拆解复习，确保理论知识点和代码实验全部闭环。',
        categoryId: 'cat_study',
        priority: 'high',
        status: 'in_progress',
        startDate: d(-8),
        endDate: d(2),
        progressMode: 'subtasks',
        subtasks: [
          { id: 'st_d1_1', title: '梳理全书知识思维导图', done: true },
          { id: 'st_d1_2', title: '复盘近 3 次实验代码与错题', done: true },
          { id: 'st_d1_3', title: '完成两套综合模拟真题', done: true },
          { id: 'st_d1_4', title: '整理高频考点速记卡片', done: false }
        ],
        metric: { current: 3, target: 4, unit: '模块', step: 1 },
        manualProgress: 75,
        logs: [
          {
            id: 'log_d1_1',
            timestamp: makeSeedTimestamp(d(-8), 10, 0),
            date: d(-8),
            type: 'created',
            summary: '创建计划（子任务汇总，初始进度 0%）',
            note: '',
            fromProgress: 0,
            toProgress: 0
          },
          {
            id: 'log_d1_2',
            timestamp: makeSeedTimestamp(d(-5), 20, 15),
            date: d(-5),
            type: 'subtask',
            summary: '完成子任务「梳理全书知识思维导图」',
            note: '核心章节框架已经打通',
            fromProgress: 0,
            toProgress: 25
          },
          {
            id: 'log_d1_3',
            timestamp: makeSeedTimestamp(d(-2), 19, 40),
            date: d(-2),
            type: 'subtask',
            summary: '完成子任务「复盘近 3 次实验代码与错题」',
            note: '',
            fromProgress: 25,
            toProgress: 50
          },
          {
            id: 'log_d1_4',
            timestamp: makeSeedTimestamp(d(-1), 21, 10),
            date: d(-1),
            type: 'subtask',
            summary: '完成子任务「完成两套综合模拟真题」',
            note: '客观题正确率稳定在 90% 以上',
            fromProgress: 50,
            toProgress: 75
          }
        ],
        createdAt: makeSeedTimestamp(d(-8), 10, 0),
        updatedAt: makeSeedTimestamp(d(-1), 21, 10)
      },
      {
        id: 'demo_pln_2',
        code: 'PLN-002',
        title: '个人作品集网站改版上线',
        description: '重构首页视觉、补充项目案例页，完成移动端响应式适配并部署上线。',
        categoryId: 'cat_work',
        priority: 'high',
        status: 'in_progress',
        startDate: d(-10),
        endDate: d(0),
        progressMode: 'subtasks',
        subtasks: [
          { id: 'st_d2_1', title: '确认视觉规范与信息架构', done: true },
          { id: 'st_d2_2', title: '完成首页与项目列表开发', done: true },
          { id: 'st_d2_3', title: '补充 3 个精选项目案例文案', done: false },
          { id: 'st_d2_4', title: '移动端兼容性测试与发布', done: false }
        ],
        metric: { current: 2, target: 4, unit: '阶段', step: 1 },
        manualProgress: 50,
        logs: [
          {
            id: 'log_d2_1',
            timestamp: makeSeedTimestamp(d(-10), 9, 30),
            date: d(-10),
            type: 'created',
            summary: '创建计划（子任务汇总，初始进度 0%）',
            note: '',
            fromProgress: 0,
            toProgress: 0
          },
          {
            id: 'log_d2_2',
            timestamp: makeSeedTimestamp(d(-6), 16, 20),
            date: d(-6),
            type: 'subtask',
            summary: '完成子任务「确认视觉规范与信息架构」',
            note: '',
            fromProgress: 0,
            toProgress: 25
          },
          {
            id: 'log_d2_3',
            timestamp: makeSeedTimestamp(d(-3), 18, 5),
            date: d(-3),
            type: 'subtask',
            summary: '完成子任务「完成首页与项目列表开发」',
            note: '深浅色主题切换效果很顺滑',
            fromProgress: 25,
            toProgress: 50
          }
        ],
        createdAt: makeSeedTimestamp(d(-10), 9, 30),
        updatedAt: makeSeedTimestamp(d(-3), 18, 5)
      },
      {
        id: 'demo_pln_3',
        code: 'PLN-003',
        title: '每日英语高频词打卡 30 天',
        description: '利用碎片时间每天完成 1 轮核心词汇记忆与复习，使用 +1 快捷按钮记录每天进度。',
        categoryId: 'cat_habit',
        priority: 'medium',
        status: 'in_progress',
        startDate: d(-17),
        endDate: d(12),
        progressMode: 'metric',
        subtasks: [],
        metric: { current: 18, target: 30, unit: '天', step: 1 },
        manualProgress: 60,
        logs: [
          {
            id: 'log_d3_1',
            timestamp: makeSeedTimestamp(d(-12), 8, 15),
            date: d(-12),
            type: 'progress',
            summary: '量化更新 +1 天（11 → 12 / 30 天）',
            note: '早起通勤完成',
            fromProgress: 37,
            toProgress: 40
          },
          {
            id: 'log_d3_2',
            timestamp: makeSeedTimestamp(d(-9), 8, 25),
            date: d(-9),
            type: 'progress',
            summary: '量化更新 +1 天（13 → 14 / 30 天）',
            note: '',
            fromProgress: 43,
            toProgress: 47
          },
          {
            id: 'log_d3_3',
            timestamp: makeSeedTimestamp(d(-6), 22, 10),
            date: d(-6),
            type: 'progress',
            summary: '量化更新 +1 天（14 → 15 / 30 天）',
            note: '',
            fromProgress: 47,
            toProgress: 50
          },
          {
            id: 'log_d3_4',
            timestamp: makeSeedTimestamp(d(-4), 8, 30),
            date: d(-4),
            type: 'progress',
            summary: '量化更新 +1 天（15 → 16 / 30 天）',
            note: '复习旧词耗时更短了',
            fromProgress: 50,
            toProgress: 53
          },
          {
            id: 'log_d3_5',
            timestamp: makeSeedTimestamp(d(-2), 8, 20),
            date: d(-2),
            type: 'progress',
            summary: '量化更新 +1 天（16 → 17 / 30 天）',
            note: '',
            fromProgress: 53,
            toProgress: 57
          },
          {
            id: 'log_d3_6',
            timestamp: makeSeedTimestamp(d(0), 8, 45),
            date: d(0),
            type: 'progress',
            summary: '量化更新 +1 天（17 → 18 / 30 天）',
            note: '今日份已打卡完成！',
            fromProgress: 57,
            toProgress: 60
          }
        ],
        createdAt: makeSeedTimestamp(d(-17), 8, 0),
        updatedAt: makeSeedTimestamp(d(0), 8, 45)
      },
      {
        id: 'demo_pln_4',
        code: 'PLN-004',
        title: '月度精读计划：《设计心理学》',
        description: '按页数推进阅读，记录每章核心摘录与产品启发。',
        categoryId: 'cat_study',
        priority: 'medium',
        status: 'in_progress',
        startDate: d(-14),
        endDate: d(-2),
        progressMode: 'metric',
        subtasks: [],
        metric: { current: 210, target: 320, unit: '页', step: 20 },
        manualProgress: 66,
        logs: [
          {
            id: 'log_d4_1',
            timestamp: makeSeedTimestamp(d(-11), 21, 0),
            date: d(-11),
            type: 'progress',
            summary: '量化更新 +40 页（80 → 120 / 320 页）',
            note: '读完示能与意符章节',
            fromProgress: 25,
            toProgress: 38
          },
          {
            id: 'log_d4_2',
            timestamp: makeSeedTimestamp(d(-4), 22, 30),
            date: d(-4),
            type: 'progress',
            summary: '量化更新 +50 页（160 → 210 / 320 页）',
            note: '已逾期，周末集中读完最后两章',
            fromProgress: 50,
            toProgress: 66
          }
        ],
        createdAt: makeSeedTimestamp(d(-14), 20, 0),
        updatedAt: makeSeedTimestamp(d(-4), 22, 30)
      },
      {
        id: 'demo_pln_5',
        code: 'PLN-005',
        title: '年度体检预约与健康档案整理',
        description: '对比体检套餐、完成预约，并将去年报告归档到云盘。',
        categoryId: 'cat_life',
        priority: 'low',
        status: 'completed',
        startDate: d(-9),
        endDate: d(-3),
        progressMode: 'manual',
        subtasks: [],
        metric: { current: 1, target: 1, unit: '次', step: 1 },
        manualProgress: 100,
        logs: [
          {
            id: 'log_d5_1',
            timestamp: makeSeedTimestamp(d(-9), 12, 0),
            date: d(-9),
            type: 'created',
            summary: '创建计划（手动百分比，初始进度 20%）',
            note: '',
            fromProgress: 0,
            toProgress: 20
          },
          {
            id: 'log_d5_2',
            timestamp: makeSeedTimestamp(d(-3), 15, 30),
            date: d(-3),
            type: 'progress',
            summary: '手动调整进度：20% → 100%',
            note: '已完成预约并整理好电子报告',
            fromProgress: 20,
            toProgress: 100
          }
        ],
        createdAt: makeSeedTimestamp(d(-9), 12, 0),
        updatedAt: makeSeedTimestamp(d(-3), 15, 30)
      },
      {
        id: 'demo_pln_6',
        code: 'PLN-006',
        title: '下月自动化效率脚本调研',
        description: '调研本地工作流自动化工具，规划下一阶段的效率提升方向。',
        categoryId: 'cat_work',
        priority: 'low',
        status: 'not_started',
        startDate: d(1),
        endDate: d(14),
        progressMode: 'manual',
        subtasks: [],
        metric: { current: 0, target: 10, unit: '小时', step: 1 },
        manualProgress: 0,
        logs: [
          {
            id: 'log_d6_1',
            timestamp: makeSeedTimestamp(d(-1), 14, 0),
            date: d(-1),
            type: 'created',
            summary: '创建计划（手动百分比，初始进度 0%）',
            note: '',
            fromProgress: 0,
            toProgress: 0
          }
        ],
        createdAt: makeSeedTimestamp(d(-1), 14, 0),
        updatedAt: makeSeedTimestamp(d(-1), 14, 0)
      }
    ];

    return {
      version: SCHEMA_VERSION,
      theme: 'light',
      isDemoMode: true,
      categories: categories,
      plans: plans
    };
  }

  function sanitizeCategory(cat, index) {
    return {
      id: cat && typeof cat.id === 'string' && cat.id.trim() ? cat.id.trim() : Model.generateId('cat'),
      name: cat && typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : '分类 ' + (index + 1),
      color:
        cat && typeof cat.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(cat.color.trim())
          ? cat.color.trim()
          : CATEGORY_COLORS[index % CATEGORY_COLORS.length]
    };
  }

  function sanitizePlan(raw, fallbackCategoryId, existing) {
    if (!raw || typeof raw !== 'object') return null;
    const progressMode = Model.PROGRESS_MODES[raw.progressMode] ? raw.progressMode : 'subtasks';
    const status = Model.STATUSES[raw.status] ? raw.status : 'not_started';
    const priority = Model.PRIORITIES[raw.priority] ? raw.priority : 'medium';
    const logs = Array.isArray(raw.logs)
      ? raw.logs
          .filter(function (l) {
            return l && typeof l === 'object';
          })
          .map(function (l) {
            return Model.makeLog(l);
          })
      : [];

    return {
      id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : Model.generateId('pln'),
      code:
        typeof raw.code === 'string' && raw.code.trim()
          ? raw.code.trim().toUpperCase()
          : Model.generateNextCode(existing || []),
      title: String(raw.title || '未命名计划').trim() || '未命名计划',
      description: String(raw.description || '').trim(),
      categoryId:
        typeof raw.categoryId === 'string' && raw.categoryId.trim()
          ? raw.categoryId.trim()
          : fallbackCategoryId,
      priority: priority,
      status: status,
      startDate: Model.isValidYmd(raw.startDate) ? raw.startDate : '',
      endDate: Model.isValidYmd(raw.endDate) ? raw.endDate : '',
      progressMode: progressMode,
      subtasks: Model.normalizeSubtasks(raw.subtasks),
      metric: Model.normalizeMetric(raw.metric),
      manualProgress: Model.clampPercent(raw.manualProgress),
      logs: logs,
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString()
    };
  }

  function loadState(storageBackend, todayYmd) {
    const store = storageBackend || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) {
      return createDemoSeedData(todayYmd);
    }
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createDemoSeedData(todayYmd);
        store.setItem(STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return createDemoSeedData(todayYmd);
      }
      const categories =
        Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories.map(sanitizeCategory)
          : DEFAULT_CATEGORIES.map(function (c) {
              return Object.assign({}, c);
            });
      const fallbackCatId = categories[0].id;
      const plans = [];
      if (Array.isArray(parsed.plans)) {
        for (let i = 0; i < parsed.plans.length; i++) {
          const clean = sanitizePlan(parsed.plans[i], fallbackCatId, plans);
          if (clean) plans.push(clean);
        }
      }
      return {
        version: SCHEMA_VERSION,
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        isDemoMode: Boolean(parsed.isDemoMode),
        categories: categories,
        plans: plans
      };
    } catch (e) {
      return createDemoSeedData(todayYmd);
    }
  }

  function saveState(state, storageBackend) {
    const store = storageBackend || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return false;
    try {
      const payload = {
        version: SCHEMA_VERSION,
        theme: state.theme === 'dark' ? 'dark' : 'light',
        isDemoMode: Boolean(state.isDemoMode),
        categories: state.categories || [],
        plans: state.plans || []
      };
      store.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (e) {
      return false;
    }
  }

  function exportToJson(state) {
    const payload = {
      app: 'PlanTrack',
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      categories: state.categories || [],
      plans: state.plans || []
    };
    return JSON.stringify(payload, null, 2);
  }

  function parseImportJson(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      return { ok: false, error: 'JSON 格式无效，请检查文件内容是否完整。' };
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.plans)) {
      return { ok: false, error: '缺少有效的 plans 数组字段，无法识别为 PlanTrack 备份文件。' };
    }
    const categories =
      Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories.map(sanitizeCategory)
        : DEFAULT_CATEGORIES.map(function (c) {
            return Object.assign({}, c);
          });
    const fallbackCatId = categories[0].id;
    const plans = [];
    for (let i = 0; i < parsed.plans.length; i++) {
      const clean = sanitizePlan(parsed.plans[i], fallbackCatId, plans);
      if (clean) plans.push(clean);
    }
    return {
      ok: true,
      categories: categories,
      plans: plans
    };
  }

  function mergeImportedData(currentState, imported) {
    const catById = {};
    const mergedCategories = (currentState.categories || []).map(function (c) {
      const copy = Object.assign({}, c);
      catById[copy.id] = copy;
      return copy;
    });
    for (let i = 0; i < imported.categories.length; i++) {
      const c = imported.categories[i];
      if (!catById[c.id]) {
        const copy = Object.assign({}, c);
        catById[copy.id] = copy;
        mergedCategories.push(copy);
      }
    }

    const existingPlans = (currentState.plans || []).slice();
    const codeSet = {};
    const idSet = {};
    for (let j = 0; j < existingPlans.length; j++) {
      codeSet[existingPlans[j].code] = true;
      idSet[existingPlans[j].id] = true;
    }

    let addedCount = 0;
    for (let k = 0; k < imported.plans.length; k++) {
      const item = Model.clonePlan(imported.plans[k]);
      if (idSet[item.id]) {
        item.id = Model.generateId('pln');
      }
      if (codeSet[item.code]) {
        item.code = Model.generateNextCode(existingPlans);
      }
      if (!catById[item.categoryId] && mergedCategories.length > 0) {
        item.categoryId = mergedCategories[0].id;
      }
      existingPlans.push(item);
      codeSet[item.code] = true;
      idSet[item.id] = true;
      addedCount++;
    }

    return {
      categories: mergedCategories,
      plans: existingPlans,
      addedCount: addedCount
    };
  }

  function escapeCsvCell(value) {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportPlansToCsv(plans, categories, todayYmd) {
    const today = Model.isValidYmd(todayYmd) ? todayYmd : Model.formatLocalDate(new Date());
    const catMap = {};
    (categories || []).forEach(function (c) {
      catMap[c.id] = c.name;
    });

    const headers = [
      '计划编号',
      '计划标题',
      '分类',
      '优先级',
      '状态',
      '进度模式',
      '进度(%)',
      '进度详情',
      '开始日期',
      '截止日期',
      '到期风险',
      '说明备注',
      '最近更新'
    ];

    const rows = [headers.map(escapeCsvCell).join(',')];
    const list = Array.isArray(plans) ? plans : [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const progress = Model.computeProgress(p);
      const risk = Model.computeDueRisk(p, today);
      const cols = [
        p.code,
        p.title,
        catMap[p.categoryId] || '未分类',
        (Model.PRIORITIES[p.priority] || Model.PRIORITIES.medium).label,
        (Model.STATUSES[p.status] || Model.STATUSES.not_started).label,
        (Model.PROGRESS_MODES[p.progressMode] || Model.PROGRESS_MODES.manual).label,
        progress + '%',
        Model.getProgressDetailText(p),
        p.startDate || '',
        p.endDate || '',
        risk.label,
        p.description || '',
        Model.formatTimestamp(p.updatedAt)
      ];
      rows.push(cols.map(escapeCsvCell).join(','));
    }

    return '\uFEFF' + rows.join('\r\n');
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    CATEGORY_COLORS: CATEGORY_COLORS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    createDemoSeedData: createDemoSeedData,
    loadState: loadState,
    saveState: saveState,
    exportToJson: exportToJson,
    parseImportJson: parseImportJson,
    mergeImportedData: mergeImportedData,
    escapeCsvCell: escapeCsvCell,
    exportPlansToCsv: exportPlansToCsv
  };
});
