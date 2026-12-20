/* =============================================================
   ChefOS ORDERS page (orders.html)
   Needs: ChefStorage, ChefAuth, ChefUtils, ChefToast, ChefModal, ChefReceipt
============================================================= */

(() => {
  'use strict';

  const {
    escapeHtml, formatCurrency, debounce, shortOrderId, formatDate, formatTime,
    ORDER_STATUSES: STATUSES, getOrderStatus: getStatus, getOrderDate
  } = ChefUtils;

  const STATUS_LABELS = { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', completed: 'Completed' };

  const state = { filter: 'all', query: '', openOrderId: null };
  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    els.list = document.getElementById('ordersList');
    els.empty = document.getElementById('ordersEmpty');
    els.emptyTitle = document.getElementById('emptyTitle');
    els.emptyText = document.getElementById('emptyText');
    els.summary = document.getElementById('ordersSummary');
    els.search = document.getElementById('orderSearch');
    els.filters = Array.from(document.querySelectorAll('.filter-btn'));
    els.modal = document.getElementById('orderModal');

    if (!els.list || !els.modal) {
      console.error('[Orders] Required elements are missing from the page.');
      return;
    }

    bindEvents();
    render();

    // Update when the kitchen screen or another tab changes an order (no polling).
    ChefStorage.onChange(['orders'], render);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) render();
    });
  }

  /* ---------------------------------------------------------
     Data helpers
  --------------------------------------------------------- */

  const countItems = (order) => (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

  function getAllOrders() {
    return ChefStorage.getOrders().sort((a, b) => getOrderDate(b) - getOrderDate(a));
  }

  function matchesQuery(order, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    return shortOrderId(order.id).toLowerCase().includes(q)
      || String(order.id).toLowerCase().includes(q)
      || String(order.table).toLowerCase().includes(q)
      || (order.items || []).some((item) => String(item.name).toLowerCase().includes(q));
  }

  const statusBadge = (status) =>
    `<span class="status-badge status-${status}">${STATUS_LABELS[status]}</span>`;

  /** Managers may complete any open order; everyone else only once it is Ready. */
  function canComplete(order) {
    const status = getStatus(order);
    if (status === 'completed') return false;
    return status === 'ready' || ChefAuth.getUser()?.role === 'manager';
  }

  const formatDateTime = (date) => `${formatDate(date)} ${formatTime(date)}`;

  /* ---------------------------------------------------------
     Rendering
  --------------------------------------------------------- */

  function render() {
    const all = getAllOrders();
    renderStats(all);

    const visible = all
      .filter((order) => state.filter === 'all' || getStatus(order) === state.filter)
      .filter((order) => matchesQuery(order, state.query));

    els.list.innerHTML = visible.map(rowHtml).join('');
    renderEmptyState(all.length, visible.length);
    els.summary.textContent = all.length === 0 ? '' : `Showing ${visible.length} of ${all.length} orders`;

    // Keep an open details dialog in step with the data (e.g. kitchen marked it Ready).
    if (state.openOrderId) {
      const open = all.find((o) => String(o.id) === state.openOrderId);
      if (open) fillModal(open);
      else ChefModal.close();
    }
  }

  function renderStats(orders) {
    const counts = { pending: 0, preparing: 0, ready: 0, completed: 0 };
    orders.forEach((order) => { counts[getStatus(order)] += 1; });
    STATUSES.forEach((status) => {
      document.getElementById(`count-${status}`).textContent = counts[status];
    });
  }

  function renderEmptyState(totalCount, visibleCount) {
    els.empty.hidden = visibleCount > 0;
    if (visibleCount > 0) return;

    if (totalCount === 0) {
      els.emptyTitle.textContent = 'No orders yet';
      els.emptyText.textContent = 'Orders appear here once they are sent from the POS.';
    } else {
      els.emptyTitle.textContent = 'No matching orders';
      els.emptyText.textContent = 'Try a different filter or search.';
    }
  }

  function rowHtml(order) {
    const status = getStatus(order);
    const id = escapeHtml(order.id);
    const label = `order ${escapeHtml(shortOrderId(order.id))}`;
    const items = countItems(order);

    return `
      <tr>
        <td class="order-id" data-label="Order">#${escapeHtml(shortOrderId(order.id))}</td>
        <td data-label="Table">${escapeHtml(order.table)}</td>
        <td data-label="Items">${items} ${items === 1 ? 'item' : 'items'}</td>
        <td data-label="Total">${formatCurrency(order.total)}</td>
        <td data-label="Time">${escapeHtml(formatDateTime(getOrderDate(order)))}</td>
        <td data-label="Status">${statusBadge(status)}</td>
        <td class="order-actions" data-label="Actions">
          <button type="button" class="action-btn action-view" data-action="view" data-id="${id}" aria-label="View ${label}">
            <i class="fas fa-eye" aria-hidden="true"></i> View
          </button>
          ${status === 'ready' ? `
          <button type="button" class="action-btn action-complete" data-action="complete" data-id="${id}" aria-label="Complete ${label}">
            <i class="fas fa-check" aria-hidden="true"></i> Complete
          </button>` : ''}
        </td>
      </tr>`;
  }

  /* ---------------------------------------------------------
     Details modal
  --------------------------------------------------------- */

  function findOrder(orderId) {
    return ChefStorage.getOrders().find((o) => String(o.id) === String(orderId)) || null;
  }

  function openDetails(orderId, trigger) {
    const order = findOrder(orderId);
    if (!order) {
      ChefToast.show('That order no longer exists.', 'error');
      render();
      return;
    }
    state.openOrderId = String(order.id);
    fillModal(order);
    ChefModal.open(els.modal, trigger);
  }

  function fillModal(order) {
    const status = getStatus(order);

    document.getElementById('modalOrderId').textContent = `#${shortOrderId(order.id)}`;
    document.getElementById('modalTable').textContent = order.table;
    document.getElementById('modalTime').textContent = getOrderDate(order).toLocaleString('en-ZA');
    document.getElementById('modalStatus').innerHTML = statusBadge(status);
    document.getElementById('modalTotal').textContent = formatCurrency(order.total);

    document.getElementById('modalItems').innerHTML = (order.items || []).map((item) => `
      <div class="modal-item">
        <span>${escapeHtml(item.qty)}x ${escapeHtml(item.name)}</span>
        <span>${formatCurrency(item.price * item.qty)}</span>
      </div>`).join('');

    const completeBtn = document.getElementById('markComplete');
    const hint = document.getElementById('modalHint');
    completeBtn.hidden = status === 'completed';
    completeBtn.disabled = !canComplete(order);

    hint.hidden = !(status !== 'completed' && completeBtn.disabled);
    hint.textContent = 'This order can be completed once the kitchen marks it Ready.';
  }

  /* ---------------------------------------------------------
     Actions
  --------------------------------------------------------- */

  function completeOrder(orderId) {
    const order = findOrder(orderId);
    if (!order) return;

    if (!canComplete(order)) {
      ChefToast.show('The kitchen must mark this order Ready first.', 'error');
      return;
    }

    const done = ChefStorage.updateOrderStatus(orderId, 'completed');
    if (!done) {
      ChefToast.show('Could not complete the order. Please try again.', 'error');
      return;
    }

    ChefToast.show(`Order #${shortOrderId(orderId)} marked as completed.`);
    ChefModal.close();
    render();
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */

  function bindEvents() {
    els.list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      if (button.dataset.action === 'view') openDetails(button.dataset.id, button);
      if (button.dataset.action === 'complete') completeOrder(button.dataset.id);
    });

    els.filters.forEach((button) => {
      button.addEventListener('click', () => {
        state.filter = button.dataset.filter;
        els.filters.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        render();
      });
    });

    els.search.addEventListener('input', debounce(() => {
      state.query = els.search.value.trim();
      render();
    }, 150));

    document.getElementById('markComplete').addEventListener('click', () => {
      if (state.openOrderId) completeOrder(state.openOrderId);
    });

    document.getElementById('printReceipt').addEventListener('click', () => {
      const order = state.openOrderId && findOrder(state.openOrderId);
      if (order) ChefReceipt.print(order);
    });

    els.modal.addEventListener('modal:close', () => { state.openOrderId = null; });
  }
})();
