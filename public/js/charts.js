(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.PlanTracker = root.PlanTracker || {};
  root.PlanTracker.Charts = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderProgressRing(percent, size, strokeWidth, color) {
    const p = Math.min(100, Math.max(0, Math.round(Number(percent) || 0)));
    const s = size || 66;
    const sw = strokeWidth || 6.5;
    const r = (s - sw) / 2;
    const c = 2 * Math.PI * r;
    const offset = c - (p / 100) * c;
    const strokeColor = color || (p >= 100 ? 'var(--color-success)' : 'var(--color-primary)');
    const fontSize = Math.max(12, Math.round(s * 0.23));

    return (
      '<div class="progress-ring" style="width:' + s + 'px;height:' + s + 'px">' +
      '<svg viewBox="0 0 ' + s + ' ' + s + '" width="' + s + '" height="' + s + '" aria-label="进度 ' + p + '%">' +
      '<circle class="ring-track" cx="' + (s / 2) + '" cy="' + (s / 2) + '" r="' + r + '" stroke-width="' + sw + '" fill="none" />' +
      '<circle class="ring-fill" cx="' + (s / 2) + '" cy="' + (s / 2) + '" r="' + r + '" stroke-width="' + sw + '" fill="none" ' +
      'stroke="' + strokeColor + '" stroke-linecap="round" ' +
      'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" ' +
      'transform="rotate(-90 ' + (s / 2) + ' ' + (s / 2) + ')" />' +
      '</svg>' +
      '<span class="ring-label" style="font-size:' + fontSize + 'px">' + p + '<small>%</small></span>' +
      '</div>'
    );
  }

  function renderCategoryChart(categoryStats, activeCategoryId) {
    if (!Array.isArray(categoryStats) || categoryStats.length === 0) {
      return '<div class="chart-empty">暂无分类统计数据</div>';
    }
    return (
      '<div class="cat-chart-list">' +
      categoryStats
        .map(function (cat) {
          const isActive = activeCategoryId && activeCategoryId === cat.id;
          const overdueHtml =
            cat.overdueCount > 0
              ? '<span class="mini-badge badge-danger">' + cat.overdueCount + ' 逾期</span>'
              : '';
          return (
            '<button type="button" class="cat-chart-row' + (isActive ? ' is-active' : '') + '" ' +
            'data-action="chart-filter-category" data-category-id="' + escapeHtml(cat.id) + '" ' +
            'title="点击筛选「' + escapeHtml(cat.name) + '」分类">' +
            '<div class="cat-chart-head">' +
            '<span class="cat-chart-name">' +
            '<span class="color-dot" style="background:' + escapeHtml(cat.color) + '"></span>' +
            escapeHtml(cat.name) +
            '</span>' +
            '<span class="cat-chart-meta">' +
            overdueHtml +
            '<span class="cat-chart-count">' + cat.completedCount + '/' + cat.count + ' 完成</span>' +
            '<strong class="cat-chart-pct">' + cat.avgProgress + '%</strong>' +
            '</span>' +
            '</div>' +
            '<div class="progress-bar-track sm">' +
            '<div class="progress-bar-fill" style="width:' + cat.avgProgress + '%;background:' + escapeHtml(cat.color) + '"></div>' +
            '</div>' +
            '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  function renderActivityChart(dailyActivity, totalActivity14d) {
    const list = Array.isArray(dailyActivity) ? dailyActivity : [];
    if (list.length === 0) {
      return '<div class="chart-empty">暂无近 14 天推进记录</div>';
    }

    const width = 480;
    const height = 172;
    const padTop = 20;
    const padBottom = 30;
    const padLeft = 28;
    const padRight = 10;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;

    let maxCount = 1;
    let activeDays = 0;
    for (let i = 0; i < list.length; i++) {
      if (list[i].count > maxCount) maxCount = list[i].count;
      if (list[i].count > 0) activeDays++;
    }
    const yMax = Math.max(2, maxCount);
    const barSlot = chartW / list.length;
    const barWidth = Math.max(12, Math.min(20, barSlot * 0.52));

    const gridLines = [0, Math.ceil(yMax / 2), yMax];
    const gridSvg = gridLines
      .map(function (val) {
        const y = padTop + chartH - (val / yMax) * chartH;
        return (
          '<line class="chart-grid-line" x1="' + padLeft + '" y1="' + y.toFixed(1) + '" x2="' + (width - padRight) + '" y2="' + y.toFixed(1) + '" />' +
          '<text class="chart-axis-text" x="' + (padLeft - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + val + '</text>'
        );
      })
      .join('');

    const barsSvg = list
      .map(function (item, idx) {
        const xCenter = padLeft + idx * barSlot + barSlot / 2;
        const x = xCenter - barWidth / 2;
        const barH = item.count > 0 ? Math.max(8, (item.count / yMax) * chartH) : 3;
        const y = padTop + chartH - barH;
        const isToday = idx === list.length - 1;
        const cls = item.count === 0 ? 'activity-bar empty' : isToday ? 'activity-bar today' : 'activity-bar';
        const showLabel = idx % 2 === 1 || isToday;
        const label = isToday ? '今日' : item.shortLabel;

        return (
          '<g class="activity-bar-group">' +
          '<rect class="' + cls + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth.toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="5">' +
          '<title>' + escapeHtml(item.date) + '：推进 ' + item.count + ' 次（涉及 ' + item.planCount + ' 项计划）</title>' +
          '</rect>' +
          (item.count > 0
            ? '<text class="chart-val-text' + (isToday ? ' is-today' : '') + '" x="' + xCenter.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle">' + item.count + '</text>'
            : '') +
          (showLabel
            ? '<text class="chart-axis-text' + (isToday ? ' is-today' : '') + '" x="' + xCenter.toFixed(1) + '" y="' + (height - 8) + '" text-anchor="middle">' + escapeHtml(label) + '</text>'
            : '') +
          '</g>'
        );
      })
      .join('');

    return (
      '<div class="activity-chart-wrap">' +
      '<svg class="activity-svg" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="近 14 天推进活跃趋势">' +
      '<defs>' +
      '<linearGradient id="ptBarGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--color-primary)" stop-opacity="0.72" />' +
      '<stop offset="100%" stop-color="var(--color-primary)" stop-opacity="0.32" />' +
      '</linearGradient>' +
      '<linearGradient id="ptBarTodayGrad" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="var(--color-primary)" stop-opacity="1" />' +
      '<stop offset="100%" stop-color="var(--color-primary)" stop-opacity="0.75" />' +
      '</linearGradient>' +
      '</defs>' +
      gridSvg +
      barsSvg +
      '</svg>' +
      '<div class="activity-footer">' +
      '<span class="activity-stat-pill">近 14 天推进 <strong>' + (totalActivity14d || 0) + '</strong> 次</span>' +
      '<span class="activity-stat-pill">活跃天数 <strong>' + activeDays + ' / 14</strong> 天</span>' +
      '</div>' +
      '</div>'
    );
  }

  return {
    escapeHtml: escapeHtml,
    renderProgressRing: renderProgressRing,
    renderCategoryChart: renderCategoryChart,
    renderActivityChart: renderActivityChart
  };
});
