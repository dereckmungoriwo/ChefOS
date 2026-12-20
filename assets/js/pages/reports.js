/* =============================================================
   ChefOS INSIGHTS page (reports.html)
   Replaces the old inline script (which showed demo numbers).
   Every figure comes from real orders via core/analytics.js.
   Needs: ChefAnalytics, ChefStorage, ChefStock, ChefUtils, ChefToast, ChefModal
   Optional: Chart.js (charts are skipped if it cannot load)
============================================================= */

(() => {
  'use strict';

  const A = ChefAnalytics;
  const { escapeHtml, formatCurrency, formatDate, formatTime, shortOrderId, getOrderStatus } = ChefUtils;

  const SALES_ROW_LIMIT = 100;
  const CATEGORY_COLORS = ['#1e6f5c', '#28a085', '#ffc107', '#e74c3c', '#007bff', '#6f42c1', '#fd7e14', '#6c757d'];
  const STATUS_LABELS = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', completed: 'Completed' };

  const state = { rangeKey: 'today', custom: null, completedOnly: false, chartType: 'line' };
  const els = {};
  const charts = { revenue: null, category: null };

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    [
      'rangeSummary', 'rangeError', 'startDate', 'endDate', 'customRangeForm', 'completedOnly', 'exportBtn',
      'totalRevenue', 'revenueChange', 'totalOrders', 'ordersChange', 'averageOrder', 'averageChange', 'busiestTable', 'tableOrders',
      'revenueChartType', 'revenueChart', 'categoryChart', 'chartNote',
      'topItemsList', 'staffBody', 'kitchenStats', 'peakHours', 'popularTables', 'lowStockItems',
      'salesBody', 'salesEmpty', 'salesNote', 'exportModal', 'exportPeriod', 'exportCsv', 'exportPrint'
    ].forEach((id) => { els[id] = document.getElementById(id); });
    els.rangeButtons = Array.from(document.querySelectorAll('.range-btn'));

    if (!els.salesBody || !els.exportModal) {
      console.error('[Reports] Required elements are missing from the page.');
      return;
    }

    const chartsAvailable = typeof Chart !== 'undefined';
    document.querySelector('.charts-row').hidden = !chartsAvailable;
    els.chartNote.hidden = chartsAvailable;

    els.endDate.max = toInputValue(new Date());
    els.startDate.max = els.endDate.max;

    bindEvents();
    render();

    ChefStorage.onChange(['orders', 'stock'], render);          // POS/kitchen in another tab
    document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
    // Chart colours are read from the theme, so redraw when dark/light mode flips.
    let wasDark = document.body.classList.contains('dark-theme');
    new MutationObserver(() => {
      const isDark = document.body.classList.contains('dark-theme');
      if (isDark === wasDark) return;     // e.g. a dialog opened: nothing to redraw
      wasDark = isDark;
      renderCharts(lastView.orders, lastView.range);
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------------------------------------------------------
     Period handling
  --------------------------------------------------------- */

  const lastView = { orders: [], range: null };

  const pad = (n) => String(n).padStart(2, '0');
  const toInputValue = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  /** "2026-11-28" -> local Date (new Date("2026-11-28") would be UTC and shift the day). */
  function parseInputDate(value) {
    const [y, m, d] = String(value).split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return y && m && d && !Number.isNaN(date.getTime()) ? date : null;
  }

  const currentRange = () => A.getRange(state.rangeKey, new Date(), state.custom);
  const rangeOptions = () => ({ completedOnly: state.completedOnly });

  function selectPreset(key) {
    state.rangeKey = key;
    state.custom = null;
    showRangeError('');

    const range = currentRange();
    els.startDate.value = toInputValue(range.start);
    els.endDate.value = toInputValue(range.end);
    render();
  }

  function applyCustomRange(event) {
    event.preventDefault();
    const start = parseInputDate(els.startDate.value);
    const end = parseInputDate(els.endDate.value);

    if (!start || !end) return showRangeError('Please choose both a start and an end date.');
    if (start > end) return showRangeError('The start date must be on or before the end date.');
    if (end > new Date()) return showRangeError('The end date cannot be in the future.');

    showRangeError('');
    state.rangeKey = 'custom';
    state.custom = { start, end };
    render();
  }

  function showRangeError(message) {
    els.rangeError.textContent = message;
    els.rangeError.hidden = message === '';
  }

  /* ---------------------------------------------------------
     Render
  --------------------------------------------------------- */

  function render() {
    const range = currentRange();
    const all = ChefStorage.getOrders();
    const orders = A.filterOrders(all, range, rangeOptions());
    const previous = A.filterOrders(all, A.previousRange(range), rangeOptions());
    lastView.orders = orders;
    lastView.range = range;

    els.rangeButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(state.rangeKey !== 'custom' && btn.dataset.range === state.rangeKey)));
    if (!els.startDate.value) {
      els.startDate.value = toInputValue(range.start);
      els.endDate.value = toInputValue(range.end);
    }

    els.rangeSummary.textContent = `${range.label}: ${formatDate(range.start)} to ${formatDate(range.end)} · ${orders.length} ${orders.length === 1 ? 'order' : 'orders'}${state.completedOnly ? ' (completed only)' : ''}`;

    renderMetrics(orders, previous);
    renderCharts(orders, range);
    renderTopItems(orders);
    renderStaff(orders);
    renderKitchen(orders);
    renderSummaries(orders);
    renderSales(orders);
  }

  /* ---------- key numbers ---------- */

  function setChange(el, current, previous) {
    const change = A.percentChange(current, previous);
    el.className = 'metric-change';

    if (change === null) {
      el.textContent = 'No data in the previous period to compare';
    } else if (change === 0) {
      el.textContent = 'Same as the previous period';
    } else {
      const up = change > 0;
      el.classList.add(up ? 'is-up' : 'is-down');
      el.innerHTML = `<i class="fas fa-arrow-${up ? 'up' : 'down'}" aria-hidden="true"></i> <span class="visually-hidden">${up ? 'Up' : 'Down'}</span> ${Math.abs(change).toFixed(1)}% vs previous period`;
    }
  }

  function renderMetrics(orders, previous) {
    const now = A.summarize(orders);
    const before = A.summarize(previous);

    els.totalRevenue.textContent = formatCurrency(now.revenue);
    els.totalOrders.textContent = now.orders;
    els.averageOrder.textContent = formatCurrency(now.average);
    setChange(els.revenueChange, now.revenue, before.revenue);
    setChange(els.ordersChange, now.orders, before.orders);
    setChange(els.averageChange, now.average, before.average);

    const tables = A.tableStats(orders);
    els.busiestTable.textContent = tables.busiest ? `Table ${tables.busiest.table}` : 'N/A';
    const parts = [];
    if (tables.busiest) parts.push(`${tables.busiest.orders} ${tables.busiest.orders === 1 ? 'order' : 'orders'}`);
    if (tables.takeaway) parts.push(`${tables.takeaway} takeaway`);
    els.tableOrders.className = 'metric-change';
    els.tableOrders.textContent = parts.join(' · ') || 'No dine-in orders';
  }

  /* ---------- charts ---------- */

  function themeColors() {
    const css = getComputedStyle(document.body);
    const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    return { text: read('--dark', '#222'), grid: read('--gray-light', '#e5e7eb'), primary: read('--primary', '#1e6f5c') };
  }

  function renderCharts(orders, range) {
    if (typeof Chart === 'undefined' || !range) return;

    const colors = themeColors();
    Chart.defaults.color = colors.text;

    // --- revenue over time ---
    const series = A.revenueSeries(orders, range);
    charts.revenue?.destroy();
    charts.revenue = new Chart(els.revenueChart, {
      type: state.chartType,
      data: {
        labels: series.labels,
        datasets: [{
          label: 'Revenue',
          data: series.revenue,
          borderColor: colors.primary,
          backgroundColor: state.chartType === 'bar' ? colors.primary : `${colors.primary}33`,
          borderWidth: 2,
          fill: state.chartType === 'line',
          tension: 0.3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: (ctx) => `${formatCurrency(ctx.raw)} · ${series.orders[ctx.dataIndex]} orders` } }
        },
        scales: {
          x: { grid: { color: colors.grid }, ticks: { maxTicksLimit: 12 } },
          y: { beginAtZero: true, grid: { color: colors.grid }, ticks: { callback: (value) => formatCurrency(value) } }
        }
      }
    });
    const revenue = series.revenue.reduce((a, b) => a + b, 0);
    els.revenueChart.setAttribute('aria-label', `Revenue by ${series.granularity} for ${range.label.toLowerCase()}: ${formatCurrency(revenue)} from ${orders.length} orders`);

    // --- sales by category ---
    const categories = A.categorySales(orders, typeof menuItems !== 'undefined' ? menuItems : []);
    const total = categories.reduce((sum, c) => sum + c.revenue, 0);
    charts.category?.destroy();
    charts.category = new Chart(els.categoryChart, {
      type: 'doughnut',
      data: {
        labels: categories.length ? categories.map((c) => c.category) : ['No sales'],
        datasets: [{
          data: categories.length ? categories.map((c) => c.revenue) : [1],
          backgroundColor: categories.length ? CATEGORY_COLORS : [colors.grid],
          borderWidth: 1
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            enabled: categories.length > 0,
            callbacks: { label: (ctx) => `${ctx.label}: ${formatCurrency(ctx.raw)} (${total ? Math.round((ctx.raw / total) * 100) : 0}%)` }
          }
        }
      }
    });
    els.categoryChart.setAttribute('aria-label', categories.length
      ? `Revenue by category: ${categories.map((c) => `${c.category} ${formatCurrency(c.revenue)}`).join(', ')}`
      : 'No sales in this period');
  }

  /* ---------- top items ---------- */

  function renderTopItems(orders) {
    const items = A.topItems(orders, 5);
    if (items.length === 0) {
      els.topItemsList.innerHTML = '<li class="empty-state"><p>No sales in this period.</p></li>';
      return;
    }

    const max = Math.max(...items.map((i) => i.quantity));
    els.topItemsList.innerHTML = items.map((item, index) => `
      <li class="top-item">
        <span class="top-rank">${index + 1}</span>
        <div>
          <h4>${escapeHtml(item.name)}</h4>
          <p>${item.quantity} sold · ${formatCurrency(item.revenue)} revenue</p>
        </div>
        <progress class="top-bar-fill" max="100" value="${max ? Math.round((item.quantity / max) * 100) : 0}"
                  aria-label="${escapeHtml(item.name)} sales compared with the best seller"></progress>
      </li>`).join('');
  }

  /* ---------- staff + kitchen ---------- */

  function renderStaff(orders) {
    const staff = A.staffPerformance(orders);
    els.staffBody.innerHTML = staff.length
      ? staff.map((s) => `
          <tr>
            <td data-label="Team member">${escapeHtml(s.name)}</td>
            <td data-label="Orders">${s.orders}</td>
            <td data-label="Revenue">${formatCurrency(s.revenue)}</td>
            <td data-label="Average">${formatCurrency(s.average)}</td>
          </tr>`).join('')
      : '<tr><td colspan="4" class="mini-empty">No orders in this period.</td></tr>';
  }

  function renderKitchen(orders) {
    const k = A.kitchenStats(orders);
    const minutes = (value) => (value === null ? '—' : `${value} min`);

    els.kitchenStats.innerHTML = `
      <div class="kitchen-row"><dt>Wait before cooking starts</dt><dd>${minutes(k.avgWait)}</dd></div>
      <div class="kitchen-row"><dt>Cooking time</dt><dd>${minutes(k.avgCook)}</dd></div>
      <div class="kitchen-row"><dt>Order to ready</dt><dd>${minutes(k.avgTotal)}</dd></div>
      <p class="kitchen-note">${k.measured
        ? `Based on ${k.measured} ${k.measured === 1 ? 'order' : 'orders'} that went through the kitchen screen.`
        : 'Timings appear once orders move through the kitchen screen.'}</p>`;
  }

  /* ---------- small summaries ---------- */

  function renderSummaries(orders) {
    const row = (left, right, cls = '') => `<li><span class="${cls}">${escapeHtml(left)}</span><span class="mini-value">${escapeHtml(right)}</span></li>`;
    const empty = (text) => `<li class="mini-empty">${text}</li>`;

    const peaks = A.peakHours(orders);
    els.peakHours.innerHTML = peaks.length ? peaks.map((p) => row(p.hour, `${p.orders} ${p.orders === 1 ? 'order' : 'orders'}`)).join('') : empty('No data');

    const tables = A.tableStats(orders).ranked.slice(0, 3);
    els.popularTables.innerHTML = tables.length ? tables.map((t) => row(`Table ${t.table}`, `${t.orders} ${t.orders === 1 ? 'order' : 'orders'}`)).join('') : empty('No data');

    const attention = ChefStock.load()
      .filter((item) => ChefStock.getStatus(item) !== 'good')
      .sort((a, b) => a.currentStock - b.currentStock)
      .slice(0, 5);
    els.lowStockItems.innerHTML = attention.length
      ? attention.map((item) => {
          const status = ChefStock.getStatus(item);
          return row(item.name, status === 'out' ? 'Out of stock' : `${item.currentStock} ${item.unit} left`, status === 'out' ? 'is-out' : 'is-low');
        }).join('')
      : empty('All items well stocked');
  }

  /* ---------- sales table ---------- */

  const tableLabel = (table) => (/^\d+$/.test(String(table)) ? `Table ${table}` : String(table || 'Takeaway'));

  function renderSales(orders) {
    const sorted = [...orders].sort((a, b) => A.placedAt(b) - A.placedAt(a));
    const shown = sorted.slice(0, SALES_ROW_LIMIT);

    els.salesEmpty.hidden = sorted.length > 0;
    els.salesNote.textContent = sorted.length > shown.length
      ? `Showing the latest ${shown.length} of ${sorted.length} orders. Export to get them all.`
      : '';

    els.salesBody.innerHTML = shown.map((order) => {
      const when = A.placedAt(order);
      const status = getOrderStatus(order);
      const units = (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
      const kitchen = A.kitchenMinutes(order);

      return `
        <tr>
          <td data-label="Date">${escapeHtml(formatDate(when))}<span class="cell-sub">${escapeHtml(formatTime(when))}</span></td>
          <td data-label="Order">#${escapeHtml(shortOrderId(order.id))}</td>
          <td data-label="Table">${escapeHtml(tableLabel(order.table))}</td>
          <td data-label="Items">${units} ${units === 1 ? 'item' : 'items'}</td>
          <td data-label="Total"><strong>${formatCurrency(order.total)}</strong></td>
          <td data-label="Status"><span class="status-badge status-${status}">${STATUS_LABELS[status]}</span></td>
          <td data-label="Kitchen time">${kitchen === null ? '—' : `${kitchen} min`}</td>
        </tr>`;
    }).join('');
  }

  /* ---------------------------------------------------------
     Export
  --------------------------------------------------------- */

  function openExport() {
    els.exportPeriod.textContent = `${lastView.range.label} (${formatDate(lastView.range.start)} to ${formatDate(lastView.range.end)})`;
    ChefModal.open(els.exportModal, els.exportBtn);
  }

  function exportCsv() {
    if (lastView.orders.length === 0) {
      ChefModal.close();
      ChefToast.show('There are no orders to export for this period.', 'info');
      return;
    }

    const { start, end } = lastView.range;
    const filename = `chefos-sales-${toInputValue(start)}_to_${toInputValue(end)}.csv`;
    const blob = new Blob([A.toCsv(lastView.orders, { currencyCode: ChefUtils.getCurrency().code })], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    ChefModal.close();
    ChefToast.show(`Exported ${lastView.orders.length} orders.`);
  }

  function printReport() {
    ChefModal.close();
    setTimeout(() => window.print(), 50);   // let the dialog disappear first
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */

  function bindEvents() {
    els.rangeButtons.forEach((btn) => btn.addEventListener('click', () => selectPreset(btn.dataset.range)));
    els.customRangeForm.addEventListener('submit', applyCustomRange);

    els.completedOnly.addEventListener('change', () => {
      state.completedOnly = els.completedOnly.checked;
      render();
    });

    els.revenueChartType.addEventListener('change', () => {
      state.chartType = els.revenueChartType.value;
      renderCharts(lastView.orders, lastView.range);
    });

    els.exportBtn.addEventListener('click', openExport);
    els.exportCsv.addEventListener('click', exportCsv);
    els.exportPrint.addEventListener('click', printReport);
  }
})();
