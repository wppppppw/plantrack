'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Model = require('../public/js/model.js');
const Query = require('../public/js/query.js');
const Storage = require('../public/js/storage.js');

test('Model.computeProgress handles subtasks, metric, and manual modes accurately', () => {
  assert.equal(Model.computeProgress({ progressMode: 'subtasks', subtasks: [] }), 0);
  assert.equal(
    Model.computeProgress({
      progressMode: 'subtasks',
      subtasks: [
        { id: '1', title: 'A', done: true },
        { id: '2', title: 'B', done: false },
        { id: '3', title: 'C', done: true }
      ]
    }),
    67
  );

  assert.equal(
    Model.computeProgress({ progressMode: 'metric', metric: { current: 18, target: 30, unit: '天', step: 1 } }),
    60
  );
  assert.equal(
    Model.computeProgress({ progressMode: 'metric', metric: { current: 45, target: 30, unit: '天', step: 1 } }),
    100
  );
  assert.equal(
    Model.computeProgress({ progressMode: 'metric', metric: { current: 5, target: 0, unit: '次', step: 1 } }),
    0
  );

  assert.equal(Model.computeProgress({ progressMode: 'manual', manualProgress: 135 }), 100);
  assert.equal(Model.computeProgress({ progressMode: 'manual', manualProgress: -10 }), 0);
  assert.equal(Model.computeProgress({ progressMode: 'manual', manualProgress: 42 }), 42);
});

test('Model subtask toggles sync status and record chronological logs', () => {
  const plan = Model.createPlan(
    {
      title: '期末复习',
      progressMode: 'subtasks',
      subtasks: [
        { id: 's1', title: '第一章', done: false },
        { id: 's2', title: '第二章', done: false }
      ]
    },
    [],
    new Date(2026, 11, 9, 10, 0, 0)
  );
  assert.equal(plan.code, 'PLN-001');
  assert.equal(plan.status, 'not_started');
  assert.equal(plan.logs.length, 1);

  const afterOne = Model.toggleSubtask(plan, 's1', '状态不错', new Date(2026, 11, 9, 11, 0, 0));
  assert.equal(Model.computeProgress(afterOne), 50);
  assert.equal(afterOne.status, 'in_progress');
  assert.equal(afterOne.logs.length, 2);
  assert.equal(afterOne.logs[1].fromProgress, 0);
  assert.equal(afterOne.logs[1].toProgress, 50);
  assert.equal(afterOne.logs[1].note, '状态不错');

  const afterTwo = Model.toggleSubtask(afterOne, 's2', '', new Date(2026, 11, 9, 12, 0, 0));
  assert.equal(Model.computeProgress(afterTwo), 100);
  assert.equal(afterTwo.status, 'completed');

  const afterUncheck = Model.toggleSubtask(afterTwo, 's1', '需要二刷', new Date(2026, 11, 9, 13, 0, 0));
  assert.equal(Model.computeProgress(afterUncheck), 50);
  assert.equal(afterUncheck.status, 'in_progress');
});

test('Model metric increment and manual progress update work with auto status sync', () => {
  const metricPlan = Model.createPlan(
    {
      title: '英语打卡',
      progressMode: 'metric',
      metric: { current: 9, target: 10, unit: '天', step: 1 }
    },
    []
  );
  assert.equal(metricPlan.status, 'in_progress');
  assert.equal(Model.computeProgress(metricPlan), 90);

  const doneMetric = Model.incrementMetric(metricPlan, 1, '圆满达成');
  assert.equal(doneMetric.metric.current, 10);
  assert.equal(Model.computeProgress(doneMetric), 100);
  assert.equal(doneMetric.status, 'completed');
  assert.match(doneMetric.logs[doneMetric.logs.length - 1].summary, /\+1 天/);

  const manualPlan = Model.createPlan({ title: '调研报告', progressMode: 'manual', manualProgress: 0 }, [metricPlan]);
  assert.equal(manualPlan.code, 'PLN-002');
  const updatedManual = Model.setManualProgress(manualPlan, 100, '已提交终稿');
  assert.equal(updatedManual.status, 'completed');
  assert.equal(Model.computeProgress(updatedManual), 100);
});

test('Model.computeDueRisk derives overdue, due_today, due_soon, on_track, and done', () => {
  const today = '2026-12-09';
  assert.equal(Model.diffDays(today, '2026-12-07'), -2);
  assert.equal(Model.addDays(today, 3), '2026-12-12');

  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '2026-12-07' }, today).level, 'overdue');
  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '2026-12-07' }, today).label, '已逾期 2 天');
  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '2026-12-09' }, today).level, 'due_today');
  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '2026-12-12' }, today).level, 'due_soon');
  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '2026-12-20' }, today).level, 'on_track');
  assert.equal(Model.computeDueRisk({ status: 'completed', endDate: '2026-12-01' }, today).level, 'done');
  assert.equal(Model.computeDueRisk({ status: 'in_progress', endDate: '' }, today).level, 'no_due_date');
});

test('Model.duplicatePlan resets progress and increments plan code safely', () => {
  const seed = Storage.createDemoSeedData('2026-12-09');
  const source = seed.plans[0]; // PLN-001 with completed subtasks
  const copy = Model.duplicatePlan(source, seed.plans);

  assert.equal(copy.code, 'PLN-007');
  assert.equal(copy.status, 'not_started');
  assert.equal(Model.computeProgress(copy), 0);
  assert.equal(copy.subtasks.length, source.subtasks.length);
  assert.ok(copy.subtasks.every((s) => s.done === false));
  assert.equal(copy.metric.current, 0);
  assert.equal(copy.logs.length, 1);
  assert.match(copy.logs[0].summary, /PLN-001/);
});

test('Query.filterAndSortPlans supports multi-dimensional search including subtask keywords', () => {
  const today = '2026-12-09';
  const seed = Storage.createDemoSeedData(today);

  // Search by plan code
  const byCode = Query.filterAndSortPlans(seed.plans, { keyword: 'pln-003' }, today);
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].code, 'PLN-003');

  // Search by subtask content
  const bySubtask = Query.filterAndSortPlans(seed.plans, { keyword: '思维导图' }, today);
  assert.equal(bySubtask.length, 1);
  assert.equal(bySubtask[0].code, 'PLN-001');

  // Filter by overdue risk
  const overdue = Query.filterAndSortPlans(seed.plans, { risk: 'overdue' }, today);
  assert.equal(overdue.length, 1);
  assert.equal(overdue[0].code, 'PLN-004');

  // Filter by all alerts (overdue + due_today + due_soon)
  const alerts = Query.filterAndSortPlans(seed.plans, { risk: 'alerts' }, today);
  assert.equal(alerts.length, 3);

  // Filter by progress bucket 100%
  const full = Query.filterAndSortPlans(seed.plans, { progressBucket: '100' }, today);
  assert.equal(full.length, 1);
  assert.equal(full[0].code, 'PLN-005');

  // Sort by progress descending
  const sortedDesc = Query.filterAndSortPlans(seed.plans, { sortBy: 'progress_desc' }, today);
  assert.equal(Model.computeProgress(sortedDesc[0]), 100);
  assert.equal(Model.computeProgress(sortedDesc[sortedDesc.length - 1]), 0);
});

test('Query.computeAnalytics and buildCalendarMonth aggregate KPIs, trends, and calendar grid', () => {
  const today = '2026-12-09';
  const seed = Storage.createDemoSeedData(today);
  const analytics = Query.computeAnalytics(seed.plans, seed.categories, today);

  assert.equal(analytics.totalPlans, 6);
  assert.equal(analytics.completedCount, 1);
  assert.equal(analytics.overdueCount, 1);
  assert.equal(analytics.dueTodayCount, 1);
  assert.equal(analytics.dueSoonCount, 1);
  assert.equal(analytics.dailyActivity.length, 14);
  assert.equal(analytics.dailyActivity[13].date, today);
  assert.ok(analytics.totalActivity14d > 0);

  const cal = Query.buildCalendarMonth(seed.plans, 2026, 11, today);
  assert.equal(cal.cells.length, 42);
  const todayCell = cal.cells.find((c) => c.date === today);
  assert.ok(todayCell);
  assert.equal(todayCell.isToday, true);
  assert.ok(todayCell.duePlans.some((p) => p.code === 'PLN-002'));
});

test('Storage JSON backup/import merge and CSV UTF-8 BOM escaping work reliably', () => {
  const today = '2026-12-09';
  const seed = Storage.createDemoSeedData(today);

  // Mock localStorage
  const mem = {};
  const mockStore = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); }
  };
  assert.equal(Storage.saveState(seed, mockStore), true);
  const reloaded = Storage.loadState(mockStore, today);
  assert.equal(reloaded.plans.length, 6);
  assert.equal(reloaded.categories.length, 4);

  // JSON export & invalid check
  const exportedJson = Storage.exportToJson(seed);
  const parsedOk = Storage.parseImportJson(exportedJson);
  assert.equal(parsedOk.ok, true);
  assert.equal(parsedOk.plans.length, 6);

  const parsedBad = Storage.parseImportJson('{bad json');
  assert.equal(parsedBad.ok, false);

  // Merge import resolves code collisions cleanly
  const merged = Storage.mergeImportedData(seed, parsedOk);
  assert.equal(merged.plans.length, 12);
  const uniqueCodes = new Set(merged.plans.map((p) => p.code));
  assert.equal(uniqueCodes.size, 12);

  // CSV export includes UTF-8 BOM and properly escapes commas/quotes/newlines
  const trickyPlan = Model.createPlan({
    code: 'PLN-099',
    title: '含逗号,与"双引号"的计划',
    description: '第一行\n第二行',
    categoryId: 'cat_study'
  });
  const csv = Storage.exportPlansToCsv([trickyPlan], seed.categories, today);
  assert.ok(csv.startsWith('\uFEFF计划编号,计划标题'));
  assert.ok(csv.includes('"含逗号,与""双引号""的计划"'));
  assert.ok(csv.includes('"第一行\n第二行"'));
});

const Cloud = require('../public/js/cloud.js');

test('Cloud row mapping round-trips plans and categories accurately', () => {
  const seed = Storage.createDemoSeedData('2026-12-09');
  const userId = '00000000-0000-0000-0000-000000000001';
  const origPlan = seed.plans[0];
  const row = Cloud.planToRow(origPlan, userId);
  assert.equal(row.user_id, userId);
  assert.equal(row.category_id, origPlan.categoryId);
  assert.equal(row.progress_mode, origPlan.progressMode);

  const restored = Cloud.rowToPlan(row);
  assert.equal(restored.id, origPlan.id);
  assert.equal(restored.code, origPlan.code);
  assert.equal(restored.title, origPlan.title);
  assert.equal(restored.subtasks.length, origPlan.subtasks.length);
  assert.equal(restored.logs.length, origPlan.logs.length);

  const catRow = Cloud.categoryToRow(seed.categories[0], 0, userId);
  assert.equal(catRow.sort_order, 0);
  const restoredCat = Cloud.rowToCategory(catRow);
  assert.deepEqual(restoredCat, seed.categories[0]);
});

test('Cloud offline pending queue deduplicates and merges remote updates safely', () => {
  const mem = {};
  const mockStore = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); }
  };

  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p1' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p1' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'delete', id: 'p2' }, mockStore);
  const ops = Cloud.loadPendingOps(mockStore);
  assert.equal(ops.length, 2);

  const localPlans = [
    { id: 'p1', title: 'Local offline edit' },
    { id: 'p3', title: 'Old local' }
  ];
  const remotePlans = [
    { id: 'p1', title: 'Stale remote' },
    { id: 'p2', title: 'Deleted offline' },
    { id: 'p3', title: 'Fresh remote from phone' }
  ];
  const merged = Cloud.mergePlansByUpdatedAt(localPlans, remotePlans, ops);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((p) => p.id === 'p1').title, 'Local offline edit');
  assert.equal(merged.find((p) => p.id === 'p3').title, 'Fresh remote from phone');
  assert.equal(merged.find((p) => p.id === 'p2'), undefined);

  assert.match(Cloud.translateAuthError(new Error('Invalid login credentials')), /邮箱或密码错误/);
});
