/* =============================================================
   ChefOS analytics (ChefAnalytics)
   Pure functions: orders in, numbers out. No DOM, no storage,
   so every calculation can be tested on its own.
   When Django is ready these become API endpoints; the page
   code that displays the results stays the same.
============================================================= */

const ChefAnalytics = (() => {
  'use strict';

  const DAY_MS = 86400000;
  const TAKEAWAY = 'Takeaway';
  const UNKNOWN_STAFF = 'Unknown';

  const RANGE_LABELS = Object.freeze({
    today: 'Today',
    '7d': 'Last 7 days',
    '30d': 'Last 30 days',
    year: 'This year',
    custom: 'Custom range'
  });

  /* ---------- dates ---------- */

  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

  /** key: today | 7d | 30d | year | custom (custom needs {start, end} Dates) */
  function getRange(key, now = new Date(), custom = null) {
    const today = startOfDay(now);
    let start;
    let end = now;

    switch (key) {
      case '7d':   start = addDays(today, -6); break;
      case '30d':  start = addDays(today, -29); break;
      case 'year': start = new Date(now.getFullYear(), 0, 1); break;
      case 'custom':
        if (!custom) throw new Error('A custom range needs start and end dates');
        start = startOfDay(custom.start);
        end = custom.end;
        break;
      default:     start = today; key = 'today';
    }
    return { key, label: RANGE_LABELS[key], start: startOfDay(start), end: endOfDay(end) };
  }

  /** The period of equal length straight before `range` (for "vs previous" figures). */
  function previousRange(range) {
    const length = daysBetween(range.start, range.end) + 1;
    return { start: addDays(range.start, -length), end: endOfDay(addDays(range.start, -1)) };
  }

  /* ---------- reading an order ---------- */

  function placedAt(order) {
    const iso = order.fullTimestamp ? new Date(order.fullTimestamp) : null;
    if (iso && !Number.isNaN(iso.getTime())) return iso;
    const ms = Number(order.orderTime);
    return Number.isFinite(ms) && ms > 0 ? new Date(ms) : null;
  }

  const getStatus = (order) => String(order.status || 'pending').toLowerCase();
  const lineTotal = (item) => (Number(item.price) || 0) * (Number(item.qty) || 0);
  const orderTotal = (order) => {
    const total = Number(order.total);
    return Number.isFinite(total) ? total : (order.items || []).reduce((sum, item) => sum + lineTotal(item), 0);
  };
  const itemCount = (order) => (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

  function filterOrders(orders, range, { completedOnly = false } = {}) {
    return orders.filter((order) => {
      const when = placedAt(order);
      if (!when || when < range.start || when > range.end) return false;
      return !completedOnly || getStatus(order) === 'completed';
    });
  }

  /* ---------- headline numbers ---------- */

  function summarize(orders) {
    const revenue = orders.reduce((sum, order) => sum + orderTotal(order), 0);
    return {
      revenue: round2(revenue),
      orders: orders.length,
      average: orders.length ? round2(revenue / orders.length) : 0,
      units: orders.reduce((sum, order) => sum + itemCount(order), 0)
    };
  }

  /** % change from previous to current. null when there is nothing to compare with. */
  function percentChange(current, previous) {
    if (!previous) return current ? null : 0;
    return round2(((current - previous) / previous) * 100);
  }

  /* ---------- revenue over time ---------- */

  const dayLabel = (d) => d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  const monthLabel = (d) => d.toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' });

  /** Revenue + order counts per hour (1 day), per day (up to ~3 months) or per month. */
  function revenueSeries(orders, range) {
    const days = daysBetween(range.start, range.end) + 1;
    let granularity;
    let labels;
    let indexOf;

    if (days <= 1) {
      granularity = 'hour';
      labels = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
      indexOf = (d) => d.getHours();
    } else if (days <= 92) {
      granularity = 'day';
      labels = Array.from({ length: days }, (_, i) => dayLabel(addDays(range.start, i)));
      indexOf = (d) => daysBetween(range.start, d);
    } else {
      granularity = 'month';
      const months = (range.end.getFullYear() - range.start.getFullYear()) * 12 + range.end.getMonth() - range.start.getMonth() + 1;
      labels = Array.from({ length: months }, (_, i) => monthLabel(new Date(range.start.getFullYear(), range.start.getMonth() + i, 1)));
      indexOf = (d) => (d.getFullYear() - range.start.getFullYear()) * 12 + d.getMonth() - range.start.getMonth();
    }

    const revenue = new Array(labels.length).fill(0);
    const counts = new Array(labels.length).fill(0);
    orders.forEach((order) => {
      const when = placedAt(order);
      const i = when ? indexOf(when) : -1;
      if (i >= 0 && i < labels.length) {
        revenue[i] += orderTotal(order);
        counts[i] += 1;
      }
    });

    return { granularity, labels, revenue: revenue.map(round2), orders: counts };
  }

  /* ---------- menu performance ---------- */

  /** Revenue per menu category, biggest first. */
  function categorySales(orders, menu = []) {
    const categoryById = new Map(menu.map((dish) => [dish.id, dish.category]));
    const categoryByName = new Map(menu.map((dish) => [dish.name, dish.category]));
    const totals = new Map();

    orders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const category = categoryById.get(item.id) || categoryByName.get(item.name) || 'Other';
        totals.set(category, (totals.get(category) || 0) + lineTotal(item));
      });
    });

    return [...totals.entries()]
      .map(([category, revenue]) => ({ category, revenue: round2(revenue) }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  function topItems(orders, limit = 5) {
    const sales = new Map();
    orders.forEach((order) => {
      (order.items || []).forEach((item) => {
        const key = item.id || item.name;
        const entry = sales.get(key) || { name: item.name || 'Unknown item', quantity: 0, revenue: 0 };
        entry.quantity += Number(item.qty) || 0;
        entry.revenue += lineTotal(item);
        sales.set(key, entry);
      });
    });

    return [...sales.values()]
      .map((entry) => ({ ...entry, revenue: round2(entry.revenue) }))
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
      .slice(0, limit);
  }

  /* ---------- tables, hours, staff ---------- */

  /** Dine-in tables ranked by orders. Takeaway is counted separately. */
  function tableStats(orders) {
    const counts = new Map();
    let takeaway = 0;

    orders.forEach((order) => {
      const table = String(order.table ?? '').trim();
      if (!table || table.toLowerCase() === TAKEAWAY.toLowerCase()) takeaway += 1;
      else counts.set(table, (counts.get(table) || 0) + 1);
    });

    const ranked = [...counts.entries()]
      .map(([table, count]) => ({ table, orders: count }))
      .sort((a, b) => b.orders - a.orders || a.table.localeCompare(b.table, undefined, { numeric: true }));

    return { ranked, busiest: ranked[0] || null, takeaway };
  }

  function peakHours(orders, limit = 3) {
    const counts = new Map();
    orders.forEach((order) => {
      const when = placedAt(order);
      if (when) counts.set(when.getHours(), (counts.get(when.getHours()) || 0) + 1);
    });

    return [...counts.entries()]
      .map(([hour, count]) => ({ hour: `${String(hour).padStart(2, '0')}:00`, orders: count }))
      .sort((a, b) => b.orders - a.orders || a.hour.localeCompare(b.hour))
      .slice(0, limit);
  }

  /** Orders and revenue per team member (orders placed before this feature show as "Unknown"). */
  function staffPerformance(orders) {
    const staff = new Map();
    orders.forEach((order) => {
      const name = String(order.placedBy || UNKNOWN_STAFF);
      const entry = staff.get(name) || { name, orders: 0, revenue: 0 };
      entry.orders += 1;
      entry.revenue += orderTotal(order);
      staff.set(name, entry);
    });

    return [...staff.values()]
      .map((s) => ({ ...s, revenue: round2(s.revenue), average: round2(s.revenue / s.orders) }))
      .sort((a, b) => b.revenue - a.revenue);
  }

  /* ---------- kitchen timing (from each order's status history) ---------- */

  function historyTime(order, status, { last = false } = {}) {
    const entries = (order.history || []).filter((e) => e.status === status);
    const entry = last ? entries[entries.length - 1] : entries[0];
    const time = entry ? Date.parse(entry.at) : NaN;
    return Number.isFinite(time) ? time : null;
  }

  const minutesBetween = (from, to) => (from !== null && to !== null && to >= from ? (to - from) / 60000 : null);

  /** Minutes from placed to ready (or to completed for older orders). null if unknown. */
  function kitchenMinutes(order) {
    const placed = placedAt(order);
    if (!placed) return null;
    const done = historyTime(order, 'ready', { last: true }) ?? (order.completedAt ? Date.parse(order.completedAt) : null);
    const minutes = minutesBetween(placed.getTime(), Number.isFinite(done) ? done : null);
    return minutes === null ? null : Math.round(minutes);
  }

  const average = (values) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);

  function kitchenStats(orders) {
    const waits = [];
    const cooks = [];
    const totals = [];

    orders.forEach((order) => {
      const placed = placedAt(order)?.getTime() ?? null;
      const started = historyTime(order, 'preparing');
      const ready = historyTime(order, 'ready', { last: true });

      const wait = minutesBetween(placed, started);
      const cook = minutesBetween(started, ready);
      const total = kitchenMinutes(order);

      if (wait !== null) waits.push(wait);
      if (cook !== null) cooks.push(cook);
      if (total !== null) totals.push(total);
    });

    return { measured: totals.length, avgWait: average(waits), avgCook: average(cooks), avgTotal: average(totals) };
  }

  /* ---------- CSV export ---------- */

  /** One CSV cell: quoted when needed, and neutralised if a spreadsheet could read it as a formula. */
  function csvCell(value) {
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function toCsv(orders, { currencyCode = 'ZAR' } = {}) {
    const header = ['Date', 'Time', 'Order ID', 'Table', 'Items', 'Item count', `Total (${currencyCode})`, 'Status', 'Placed by', 'Kitchen minutes'];
    const rows = [...orders]
      .sort((a, b) => (placedAt(a) || 0) - (placedAt(b) || 0))
      .map((order) => {
        const when = placedAt(order);
        const pad = (n) => String(n).padStart(2, '0');
        return [
          when ? `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` : '',
          when ? `${pad(when.getHours())}:${pad(when.getMinutes())}` : '',
          order.id,
          order.table,
          (order.items || []).map((item) => `${item.qty}x ${item.name}`).join('; '),
          itemCount(order),
          orderTotal(order).toFixed(2),
          getStatus(order),
          order.placedBy || UNKNOWN_STAFF,
          kitchenMinutes(order) ?? ''
        ];
      });

    return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
  }

  return {
    RANGE_LABELS, TAKEAWAY,
    getRange, previousRange, placedAt, filterOrders,
    summarize, percentChange, revenueSeries, categorySales, topItems,
    tableStats, peakHours, staffPerformance,
    kitchenMinutes, kitchenStats, toCsv, csvCell
  };
})();
