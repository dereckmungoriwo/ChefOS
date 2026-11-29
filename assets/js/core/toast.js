/* =============================================================
   ChefOS toast notifications (replaces alert/confirm popups)
   Usage: ChefToast.show('Order sent', 'success')
   Types: success | error | info
   Styles live in global.css (.toast-container, .toast).
============================================================= */

const ChefToast = (() => {
  'use strict';

  const ICONS = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle' };
  const DURATION_MS = 3000;

  function getContainer() {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      container.setAttribute('role', 'status');
      container.setAttribute('aria-live', 'polite');
      document.body.appendChild(container);
    }
    return container;
  }

  function show(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${ICONS[type] ? type : 'info'}`;

    const icon = document.createElement('i');
    icon.className = `fas ${ICONS[type] || ICONS.info}`;
    icon.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.textContent = message; // textContent: safe even if message contains HTML

    toast.append(icon, text);
    getContainer().appendChild(toast);

    requestAnimationFrame(() => toast.classList.add('show'));

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, DURATION_MS);
  }

  return { show };
})();
