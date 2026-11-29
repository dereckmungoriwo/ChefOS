/* =============================================================
   ChefOS shared helpers (currency reads the saved setting)
============================================================= */

const ChefUtils = (() => {
  'use strict';

  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** Always run user or API text through this before putting it in innerHTML. */
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
  }

  /* ---------- currency (chosen on the Settings page) ---------- */

  const CURRENCIES = Object.freeze([
    { code: 'ZAR', symbol: 'R',   label: 'South African Rand (R)' },
    { code: 'USD', symbol: '$',   label: 'US Dollar ($)' },
    { code: 'EUR', symbol: '€',   label: 'Euro (€)' },
    { code: 'GBP', symbol: '£',   label: 'British Pound (£)' },
    { code: 'BWP', symbol: 'P',   label: 'Botswana Pula (P)' },
    { code: 'NAD', symbol: 'N$',  label: 'Namibian Dollar (N$)' },
    { code: 'ZMW', symbol: 'ZK',  label: 'Zambian Kwacha (ZK)' },
    { code: 'KES', symbol: 'KSh', label: 'Kenyan Shilling (KSh)' },
    { code: 'NGN', symbol: '₦',   label: 'Nigerian Naira (₦)' }
  ]);

  let currency = null;   // cached so tables with hundreds of prices do not re-read storage each time

  function getCurrency() {
    if (!currency) {
      const saved = typeof ChefStorage !== 'undefined' ? ChefStorage.getSettings().currencyCode : null;
      currency = CURRENCIES.find((c) => c.code === saved) || CURRENCIES[0];
    }
    return currency;
  }

  const forgetCurrency = () => { currency = null; };
  window.addEventListener('chefos:settings-changed', forgetCurrency);   // changed on this page
  window.addEventListener('storage', (event) => { if (event.key === 'chefos_settings') forgetCurrency(); });   // changed in another tab

  /** 65 -> "R65.00" (the symbol follows the currency set in Settings) */
  function formatCurrency(amount) {
    return `${getCurrency().symbol}${(Number(amount) || 0).toFixed(2)}`;
  }

  /** Delays fn until the caller has stopped firing for `wait` ms. */
  function debounce(fn, wait = 150) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  /** "ORD1767225600123" -> "600123" (what staff see and say out loud) */
  function shortOrderId(id) {
    return String(id ?? '').slice(-6);
  }

  const ORDER_STATUSES = Object.freeze(['pending', 'preparing', 'ready', 'completed']);

  /** Always one of ORDER_STATUSES, whatever is stored on the order. */
  function getOrderStatus(order) {
    const status = String(order?.status || 'pending').toLowerCase();
    return ORDER_STATUSES.includes(status) ? status : 'pending';
  }

  /** When the order was placed. */
  function getOrderDate(order) {
    return new Date(order.fullTimestamp || order.orderTime || Date.now());
  }

  /** Whole minutes since `date` (never negative). */
  function minutesSince(date) {
    return Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  }

  /** "Dereck Mungoriwo" -> "DM" */
  function getInitials(name) {
    const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  const DATE_FORMAT = new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: 'short', year: 'numeric' });
  const TIME_FORMAT = new Intl.DateTimeFormat('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });

  /** 27 Nov 2026 */
  const formatDate = (date) => DATE_FORMAT.format(date);

  /** 14:05 */
  const formatTime = (date) => TIME_FORMAT.format(date);

  return {
    escapeHtml, formatCurrency, getCurrency, CURRENCIES, debounce, getInitials, shortOrderId, formatDate, formatTime,
    ORDER_STATUSES, getOrderStatus, getOrderDate, minutesSince
  };
})();
