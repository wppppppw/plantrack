(function (root, factory) {
  let Model;
  if (typeof module !== 'undefined' && module.exports) {
    Model = require('./model.js');
  } else {
    Model = root.PlanTracker && root.PlanTracker.Model;
  }
  const api = factory(Model, root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PlanTracker = root.PlanTracker || {};
  root.PlanTracker.Cloud = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Model, root) {
  'use strict';

  // Public Supabase project endpoint and publishable key only (strictly protected by Postgres RLS)
  const SUPABASE_URL = 'https://xccrejwgxtifuatdhtae.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ULdEpNAGxtmmvGt0raMiSg__Pj470Zi';
  const PENDING_QUEUE_KEY = 'plantrack_pending_ops_v1';

  let client = null;
  let realtimeChannel = null;

  function isSdkAvailable() {
    return Boolean(root && root.supabase && typeof root.supabase.createClient === 'function');
  }

  function getClient() {
    if (client) return client;
    if (!isSdkAvailable()) return null;
    client = root.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    return client;
  }

  function translateAuthError(err) {
    const raw = err && err.message ? String(err.message) : String(err || '未知错误');
    const lower = raw.toLowerCase();
    if (lower.indexOf('invalid login credentials') !== -1) {
      return '邮箱或密码错误，请检查后重试。';
    }
    if (lower.indexOf('user already registered') !== -1) {
      return '该邮箱已注册，请直接切换到「登录」选项卡登录。';
    }
    if (lower.indexOf('password should be at least') !== -1) {
      return '密码长度至少需要 6 位。';
    }
    if (lower.indexOf('unable to validate email') !== -1 || lower.indexOf('invalid email') !== -1) {
      return '请输入有效的邮箱格式（如 name@example.com）。';
    }
    if (lower.indexOf('failed to fetch') !== -1 || lower.indexOf('network') !== -1) {
      return '无法连接云端服务器，请检查网络；离线期间本地记录不会丢失。';
    }
    return raw;
  }

  function planToRow(plan, userId) {
    return {
      user_id: userId,
      id: plan.id,
      code: plan.code,
      title: plan.title,
      description: plan.description || '',
      category_id: plan.categoryId,
      priority: plan.priority || 'medium',
      status: plan.status || 'not_started',
      start_date: plan.startDate || '',
      end_date: plan.endDate || '',
      progress_mode: plan.progressMode || 'subtasks',
      subtasks: Array.isArray(plan.subtasks) ? plan.subtasks : [],
      metric: Model.normalizeMetric(plan.metric),
      manual_progress: Model.clampPercent(plan.manualProgress),
      logs: Array.isArray(plan.logs) ? plan.logs : [],
      created_at: plan.createdAt || new Date().toISOString(),
      updated_at: plan.updatedAt || new Date().toISOString()
    };
  }

  function rowToPlan(row) {
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      description: row.description || '',
      categoryId: row.category_id,
      priority: row.priority || 'medium',
      status: row.status || 'not_started',
      startDate: row.start_date || '',
      endDate: row.end_date || '',
      progressMode: row.progress_mode || 'subtasks',
      subtasks: Model.normalizeSubtasks(row.subtasks),
      metric: Model.normalizeMetric(row.metric),
      manualProgress: Model.clampPercent(row.manual_progress),
      logs: Array.isArray(row.logs) ? row.logs : [],
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || new Date().toISOString()
    };
  }

  function categoryToRow(cat, sortOrder, userId) {
    return {
      user_id: userId,
      id: cat.id,
      name: cat.name,
      color: cat.color || '#4f46e5',
      sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
      updated_at: new Date().toISOString()
    };
  }

  function rowToCategory(row) {
    return {
      id: row.id,
      name: row.name,
      color: row.color || '#4f46e5'
    };
  }

  function loadPendingOps(storageBackend) {
    const store = storageBackend || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return [];
    try {
      const raw = store.getItem(PENDING_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function savePendingOps(ops, storageBackend) {
    const store = storageBackend || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return;
    try {
      store.setItem(PENDING_QUEUE_KEY, JSON.stringify(ops || []));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function enqueuePendingOp(op, storageBackend) {
    const ops = loadPendingOps(storageBackend);
    // Deduplicate consecutive ops targeting the exact same entity
    const filtered = ops.filter(function (existing) {
      return !(existing.entity === op.entity && existing.id === op.id);
    });
    filtered.push(Object.assign({ queuedAt: new Date().toISOString() }, op));
    savePendingOps(filtered, storageBackend);
    return filtered;
  }

  function mergePlansByUpdatedAt(localPlans, remotePlans, pendingOps) {
    const pendingPlanMap = {};
    (pendingOps || []).forEach(function (op) {
      if (op.entity === 'plan') pendingPlanMap[op.id] = op;
    });

    const localById = {};
    (localPlans || []).forEach(function (p) {
      localById[p.id] = p;
    });

    const merged = [];
    const seen = {};

    (remotePlans || []).forEach(function (rp) {
      const pending = pendingPlanMap[rp.id];
      if (pending && pending.action === 'delete') {
        seen[rp.id] = true;
        return;
      }
      if (pending && pending.action === 'upsert' && localById[rp.id]) {
        merged.push(localById[rp.id]);
      } else {
        merged.push(rp);
      }
      seen[rp.id] = true;
    });

    Object.keys(pendingPlanMap).forEach(function (id) {
      const op = pendingPlanMap[id];
      if (!seen[id] && op.action === 'upsert' && localById[id]) {
        merged.unshift(localById[id]);
      }
    });

    return merged;
  }

  async function getSession() {
    const sb = getClient();
    if (!sb) return null;
    const res = await sb.auth.getSession();
    return res && res.data ? res.data.session : null;
  }

  async function signUp(email, password) {
    const sb = getClient();
    if (!sb) return { ok: false, error: '云端 SDK 未加载' };
    const res = await sb.auth.signUp({ email: email.trim(), password: password });
    if (res.error) return { ok: false, error: translateAuthError(res.error) };
    return {
      ok: true,
      session: res.data ? res.data.session : null,
      user: res.data ? res.data.user : null
    };
  }

  async function signIn(email, password) {
    const sb = getClient();
    if (!sb) return { ok: false, error: '云端 SDK 未加载' };
    const res = await sb.auth.signInWithPassword({ email: email.trim(), password: password });
    if (res.error) return { ok: false, error: translateAuthError(res.error) };
    return {
      ok: true,
      session: res.data ? res.data.session : null,
      user: res.data ? res.data.user : null
    };
  }

  async function signOut() {
    unsubscribeRealtime();
    const sb = getClient();
    if (!sb) return { ok: true };
    const res = await sb.auth.signOut();
    if (res.error) return { ok: false, error: translateAuthError(res.error) };
    savePendingOps([]);
    return { ok: true };
  }

  async function pullAll(userId) {
    const sb = getClient();
    if (!sb || !userId) throw new Error('未登录云端账号');

    const catRes = await sb
      .from('plan_categories')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true });
    if (catRes.error) throw new Error(catRes.error.message);

    const planRes = await sb
      .from('plans')
      .select('*')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (planRes.error) throw new Error(planRes.error.message);

    return {
      categories: (catRes.data || []).map(rowToCategory),
      plans: (planRes.data || []).map(rowToPlan)
    };
  }

  async function upsertPlan(plan, userId) {
    const sb = getClient();
    if (!sb || !userId) return;
    const res = await sb.from('plans').upsert(planToRow(plan, userId), { onConflict: 'user_id,id' });
    if (res.error) throw new Error(res.error.message);
  }

  async function deletePlan(planId, userId) {
    const sb = getClient();
    if (!sb || !userId) return;
    const res = await sb.from('plans').delete().eq('user_id', userId).eq('id', planId);
    if (res.error) throw new Error(res.error.message);
  }

  async function upsertCategory(cat, sortOrder, userId) {
    const sb = getClient();
    if (!sb || !userId) return;
    const res = await sb
      .from('plan_categories')
      .upsert(categoryToRow(cat, sortOrder, userId), { onConflict: 'user_id,id' });
    if (res.error) throw new Error(res.error.message);
  }

  async function deleteCategory(catId, userId) {
    const sb = getClient();
    if (!sb || !userId) return;
    const res = await sb.from('plan_categories').delete().eq('user_id', userId).eq('id', catId);
    if (res.error) throw new Error(res.error.message);
  }

  async function pushFullSnapshot(categories, plans, userId, replaceRemote) {
    const sb = getClient();
    if (!sb || !userId) throw new Error('未登录云端账号');

    if (replaceRemote) {
      const delP = await sb.from('plans').delete().eq('user_id', userId);
      if (delP.error) throw new Error(delP.error.message);
      const delC = await sb.from('plan_categories').delete().eq('user_id', userId);
      if (delC.error) throw new Error(delC.error.message);
    }

    if (Array.isArray(categories) && categories.length > 0) {
      const catRows = categories.map(function (c, idx) {
        return categoryToRow(c, idx, userId);
      });
      const cRes = await sb.from('plan_categories').upsert(catRows, { onConflict: 'user_id,id' });
      if (cRes.error) throw new Error(cRes.error.message);
    }

    if (Array.isArray(plans) && plans.length > 0) {
      const planRows = plans.map(function (p) {
        return planToRow(p, userId);
      });
      const pRes = await sb.from('plans').upsert(planRows, { onConflict: 'user_id,id' });
      if (pRes.error) throw new Error(pRes.error.message);
    }
  }

  async function flushPendingOps(userId, currentCategories, currentPlans) {
    const ops = loadPendingOps();
    if (ops.length === 0) return { flushed: 0, remaining: 0 };

    const remaining = [];
    let flushed = 0;

    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      try {
        if (op.entity === 'plan') {
          if (op.action === 'delete') {
            await deletePlan(op.id, userId);
          } else {
            const p = (currentPlans || []).find(function (item) { return item.id === op.id; });
            if (p) await upsertPlan(p, userId);
          }
        } else if (op.entity === 'category') {
          if (op.action === 'delete') {
            await deleteCategory(op.id, userId);
          } else {
            const idx = (currentCategories || []).findIndex(function (item) { return item.id === op.id; });
            if (idx !== -1) await upsertCategory(currentCategories[idx], idx, userId);
          }
        }
        flushed++;
      } catch (e) {
        remaining.push(op);
      }
    }

    savePendingOps(remaining);
    return { flushed: flushed, remaining: remaining.length };
  }

  function subscribeRealtime(userId, handlers) {
    unsubscribeRealtime();
    const sb = getClient();
    if (!sb || !userId) return null;

    realtimeChannel = sb
      .channel('plantrack-realtime-' + userId)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'plans', filter: 'user_id=eq.' + userId },
        function (payload) {
          if (handlers && typeof handlers.onPlanChange === 'function') {
            handlers.onPlanChange(payload);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'plan_categories', filter: 'user_id=eq.' + userId },
        function (payload) {
          if (handlers && typeof handlers.onCategoryChange === 'function') {
            handlers.onCategoryChange(payload);
          }
        }
      )
      .subscribe(function (status) {
        if (handlers && typeof handlers.onStatus === 'function') {
          handlers.onStatus(status);
        }
      });

    return realtimeChannel;
  }

  function unsubscribeRealtime() {
    if (realtimeChannel && client) {
      try {
        client.removeChannel(realtimeChannel);
      } catch (e) {
        // Ignore cleanup errors
      }
    }
    realtimeChannel = null;
  }

  function onAuthStateChange(callback) {
    const sb = getClient();
    if (!sb) return null;
    return sb.auth.onAuthStateChange(callback);
  }

  return {
    SUPABASE_URL: SUPABASE_URL,
    isSdkAvailable: isSdkAvailable,
    translateAuthError: translateAuthError,
    planToRow: planToRow,
    rowToPlan: rowToPlan,
    categoryToRow: categoryToRow,
    rowToCategory: rowToCategory,
    loadPendingOps: loadPendingOps,
    savePendingOps: savePendingOps,
    enqueuePendingOp: enqueuePendingOp,
    mergePlansByUpdatedAt: mergePlansByUpdatedAt,
    getSession: getSession,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    pullAll: pullAll,
    upsertPlan: upsertPlan,
    deletePlan: deletePlan,
    upsertCategory: upsertCategory,
    deleteCategory: deleteCategory,
    pushFullSnapshot: pushFullSnapshot,
    flushPendingOps: flushPendingOps,
    subscribeRealtime: subscribeRealtime,
    unsubscribeRealtime: unsubscribeRealtime,
    onAuthStateChange: onAuthStateChange
  };
});
