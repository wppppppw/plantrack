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

test('Cloud offline pending queue deduplicates and merges remote updates by updatedAt', () => {
  const mem = {};
  const mockStore = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); }
  };

  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_local_newer' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_local_newer' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_remote_newer' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_equal_ts' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_invalid_ts' }, mockStore);
  Cloud.enqueuePendingOp({ entity: 'plan', action: 'upsert', id: 'p_offline_only' }, mockStore);
  const ops = Cloud.loadPendingOps(mockStore);
  assert.equal(ops.length, 5);

  // Add explicit delete ops with deterministic queuedAt timestamps
  ops.push(
    { entity: 'plan', action: 'delete', id: 'p_del_wins', queuedAt: '2026-12-09T12:00:00Z' },
    { entity: 'plan', action: 'delete', id: 'p_del_stale', queuedAt: '2026-12-09T10:00:00Z' }
  );

  const localPlans = [
    { id: 'p_local_newer', title: 'Local newer edit', updatedAt: '2026-12-09T12:30:00Z' },
    { id: 'p_remote_newer', title: 'Stale local edit', updatedAt: '2026-12-09T09:00:00Z' },
    { id: 'p_equal_ts', title: 'Local equal-ts edit', updatedAt: '2026-12-09T11:00:00Z' },
    { id: 'p_invalid_ts', title: 'Local unparseable ts', updatedAt: 'not-a-date' },
    { id: 'p_offline_only', title: 'Created offline', updatedAt: '2026-12-09T12:45:00Z' },
    { id: 'p_no_pending', title: 'Old local cached', updatedAt: '2026-12-09T08:00:00Z' }
  ];
  const remotePlans = [
    { id: 'p_local_newer', title: 'Older remote', updatedAt: '2026-12-09T10:00:00Z' },
    { id: 'p_remote_newer', title: 'Newer remote from phone', updatedAt: '2026-12-09T13:00:00Z' },
    { id: 'p_equal_ts', title: 'Remote equal-ts', updatedAt: '2026-12-09T11:00:00Z' },
    { id: 'p_invalid_ts', title: 'Valid remote ts', updatedAt: '2026-12-09T08:00:00Z' },
    { id: 'p_del_wins', title: 'Deleted offline', updatedAt: '2026-12-09T11:30:00Z' },
    { id: 'p_del_stale', title: 'Edited after delete queued', updatedAt: '2026-12-09T11:30:00Z' },
    { id: 'p_no_pending', title: 'Fresh remote from phone', updatedAt: '2026-12-09T12:00:00Z' }
  ];

  const merged = Cloud.mergePlansByUpdatedAt(localPlans, remotePlans, ops);

  // Local newer -> keeps local
  assert.equal(merged.find((p) => p.id === 'p_local_newer').title, 'Local newer edit');
  // Remote newer -> keeps remote instead of blindly overwriting with stale local pending
  assert.equal(merged.find((p) => p.id === 'p_remote_newer').title, 'Newer remote from phone');
  // Equal timestamps -> prefers local pending
  assert.equal(merged.find((p) => p.id === 'p_equal_ts').title, 'Local equal-ts edit');
  // Invalid local timestamp falls back to 0 -> valid remote wins
  assert.equal(merged.find((p) => p.id === 'p_invalid_ts').title, 'Valid remote ts');
  // Pending delete newer than remote -> deleted
  assert.equal(merged.find((p) => p.id === 'p_del_wins'), undefined);
  // Remote updated AFTER delete was queued -> preserved
  assert.equal(merged.find((p) => p.id === 'p_del_stale').title, 'Edited after delete queued');
  // Offline-created plan preserved
  assert.equal(merged.find((p) => p.id === 'p_offline_only').title, 'Created offline');
  // Non-pending remote authoritative
  assert.equal(merged.find((p) => p.id === 'p_no_pending').title, 'Fresh remote from phone');

  assert.equal(Cloud.parseTimestampMs('invalid'), 0);
  assert.equal(Cloud.parseTimestampMs(null), 0);
  assert.match(Cloud.translateAuthError(new Error('Invalid login credentials')), /邮箱或密码错误/);
});

test('Cloud.pushFullSnapshot upserts before diff-deleting stale rows and preserves data on error', async () => {
  function createCleanMockSupabase(initialDb, failOn) {
    const db = {
      plan_categories: initialDb.plan_categories.map((r) => ({ ...r })),
      plans: initialDb.plans.map((r) => ({ ...r }))
    };
    const opsLog = [];

    return {
      db,
      opsLog,
      from(table) {
        return {
          async upsert(rows) {
            opsLog.push({ op: 'upsert', table, ids: rows.map((r) => r.id) });
            if (failOn && failOn.op === 'upsert' && failOn.table === table) {
              return { error: { message: 'simulated upsert failure' } };
            }
            for (const row of rows) {
              const idx = db[table].findIndex((r) => r.user_id === row.user_id && r.id === row.id);
              if (idx === -1) db[table].push({ ...row });
              else db[table][idx] = { ...row };
            }
            return { error: null };
          },
          select() {
            return {
              async eq(col, val) {
                opsLog.push({ op: 'select', table });
                if (failOn && failOn.op === 'select' && failOn.table === table) {
                  return { data: null, error: { message: 'simulated select failure' } };
                }
                return { data: db[table].filter((r) => r[col] === val).map((r) => ({ id: r.id })), error: null };
              }
            };
          },
          delete() {
            return {
              eq(col, val) {
                return {
                  then(onFulfilled, onRejected) {
                    return Promise.resolve()
                      .then(() => {
                        opsLog.push({ op: 'delete_all', table });
                        if (failOn && failOn.op === 'delete_all' && failOn.table === table) {
                          return { error: { message: 'simulated clear failure' } };
                        }
                        db[table] = db[table].filter((r) => r[col] !== val);
                        return { error: null };
                      })
                      .then(onFulfilled, onRejected);
                  },
                  async in(inCol, ids) {
                    opsLog.push({ op: 'delete_in', table, ids: ids.slice() });
                    if (failOn && failOn.op === 'delete_in' && failOn.table === table) {
                      return { error: { message: 'simulated diff delete failure' } };
                    }
                    const idSet = new Set(ids);
                    db[table] = db[table].filter((r) => !(r[col] === val && idSet.has(r[inCol])));
                    return { error: null };
                  }
                };
              }
            };
          }
        };
      }
    };
  }

  const userId = 'u1';
  const initialDb = {
    plan_categories: [
      { user_id: userId, id: 'cat_keep', name: 'Old Keep', color: '#111111' },
      { user_id: userId, id: 'cat_stale', name: 'Stale Cat', color: '#222222' }
    ],
    plans: [
      { user_id: userId, id: 'p_keep', code: 'PLN-001', title: 'Old Keep', category_id: 'cat_keep' },
      { user_id: userId, id: 'p_stale', code: 'PLN-002', title: 'Stale Plan', category_id: 'cat_stale' }
    ]
  };

  // Case 1: replaceRemote=true upserts first, then deletes ONLY stale diff IDs
  const mock1 = createCleanMockSupabase(initialDb);
  await Cloud.pushFullSnapshot(
    [{ id: 'cat_keep', name: 'Updated Keep', color: '#0071e3' }, { id: 'cat_new', name: 'New Cat', color: '#30d158' }],
    [{ id: 'p_keep', code: 'PLN-001', title: 'Updated Keep', categoryId: 'cat_keep' }, { id: 'p_new', code: 'PLN-003', title: 'New Plan', categoryId: 'cat_new' }],
    userId,
    true,
    mock1
  );
  assert.equal(mock1.opsLog[0].op, 'upsert');
  assert.equal(mock1.opsLog[1].op, 'upsert');
  assert.deepEqual(mock1.opsLog.filter((x) => x.op === 'delete_all'), []);
  assert.deepEqual(mock1.db.plans.map((r) => r.id).sort(), ['p_keep', 'p_new']);
  assert.deepEqual(mock1.db.plan_categories.map((r) => r.id).sort(), ['cat_keep', 'cat_new']);

  // Case 2: Upsert fails mid-flight -> throws clear error AND existing remote records remain intact
  const mock2 = createCleanMockSupabase(initialDb, { op: 'upsert', table: 'plans' });
  await assert.rejects(
    () => Cloud.pushFullSnapshot([{ id: 'cat_keep', name: 'Updated', color: '#0071e3' }], [{ id: 'p_new', code: 'PLN-003', title: 'New', categoryId: 'cat_keep' }], userId, true, mock2),
    /上传计划快照失败/
  );
  assert.deepEqual(mock2.db.plans.map((r) => r.id).sort(), ['p_keep', 'p_stale']);

  // Case 3: Diff delete fails -> throws clear error AND newly upserted records are preserved
  const mock3 = createCleanMockSupabase(initialDb, { op: 'delete_in', table: 'plans' });
  await assert.rejects(
    () => Cloud.pushFullSnapshot([{ id: 'cat_keep', name: 'Updated', color: '#0071e3' }], [{ id: 'p_new', code: 'PLN-003', title: 'New', categoryId: 'cat_keep' }], userId, true, mock3),
    /清理远端多余旧记录失败/
  );
  assert.ok(mock3.db.plans.some((r) => r.id === 'p_new'));

  // Case 4: Empty snapshot with replaceRemote=true cleanly empties remote table
  const mock4 = createCleanMockSupabase(initialDb);
  await Cloud.pushFullSnapshot([{ id: 'cat_keep', name: 'Keep', color: '#0071e3' }], [], userId, true, mock4);
  assert.equal(mock4.db.plans.length, 0);
  assert.deepEqual(mock4.db.plan_categories.map((r) => r.id), ['cat_keep']);
});

test('Cloud.filterStalePendingOps prunes outdated upserts/deletes before flushing', () => {
  const pendingOps = [
    { entity: 'plan', action: 'upsert', id: 'p_local_newer', queuedAt: '2026-12-09T12:31:00Z' },
    { entity: 'plan', action: 'upsert', id: 'p_remote_newer', queuedAt: '2026-12-09T09:05:00Z' },
    { entity: 'plan', action: 'upsert', id: 'p_equal_ts', queuedAt: '2026-12-09T11:05:00Z' },
    { entity: 'plan', action: 'upsert', id: 'p_offline_new', queuedAt: '2026-12-09T12:40:00Z' },
    { entity: 'plan', action: 'delete', id: 'p_del_valid', queuedAt: '2026-12-09T12:00:00Z' },
    { entity: 'plan', action: 'delete', id: 'p_del_stale', queuedAt: '2026-12-09T10:00:00Z' },
    { entity: 'plan', action: 'delete', id: 'p_del_already_gone', queuedAt: '2026-12-09T12:00:00Z' },
    { entity: 'category', action: 'upsert', id: 'cat_custom', queuedAt: '2026-12-09T12:00:00Z' }
  ];

  const localPlans = [
    { id: 'p_local_newer', title: 'Local newer', updatedAt: '2026-12-09T12:30:00Z' },
    { id: 'p_remote_newer', title: 'Local stale', updatedAt: '2026-12-09T09:00:00Z' },
    { id: 'p_equal_ts', title: 'Local equal', updatedAt: '2026-12-09T11:00:00Z' },
    { id: 'p_offline_new', title: 'Created offline', updatedAt: '2026-12-09T12:40:00Z' }
  ];

  const remotePlans = [
    { id: 'p_local_newer', title: 'Remote older', updatedAt: '2026-12-09T10:00:00Z' },
    { id: 'p_remote_newer', title: 'Remote newer', updatedAt: '2026-12-09T13:00:00Z' },
    { id: 'p_equal_ts', title: 'Remote equal', updatedAt: '2026-12-09T11:00:00Z' },
    { id: 'p_del_valid', title: 'Remote older than delete', updatedAt: '2026-12-09T11:00:00Z' },
    { id: 'p_del_stale', title: 'Remote edited after delete', updatedAt: '2026-12-09T11:30:00Z' }
  ];

  const valid = Cloud.filterStalePendingOps(pendingOps, localPlans, remotePlans);
  const keptIds = valid.map((op) => op.id);

  assert.deepEqual(keptIds, ['p_local_newer', 'p_equal_ts', 'p_offline_new', 'p_del_valid', 'cat_custom']);

  // Verify subsequent merge using validPendingOps preserves freshly flushed local plans & deletes
  const merged = Cloud.mergePlansByUpdatedAt(localPlans, remotePlans, valid);
  assert.equal(merged.find((p) => p.id === 'p_local_newer').title, 'Local newer');
  assert.equal(merged.find((p) => p.id === 'p_remote_newer').title, 'Remote newer');
  assert.equal(merged.find((p) => p.id === 'p_equal_ts').title, 'Local equal');
  assert.equal(merged.find((p) => p.id === 'p_offline_new').title, 'Created offline');
  assert.equal(merged.find((p) => p.id === 'p_del_valid'), undefined);
  assert.equal(merged.find((p) => p.id === 'p_del_stale').title, 'Remote edited after delete');
});
