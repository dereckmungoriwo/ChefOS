/* =============================================================
   ChefOS STOCK page (inventory.html)
   Replaces the old inline script and the broken inventory.js.
   All stock rules live in core/stock.js; this file is the screen.
   Needs: ChefStock, ChefStorage, ChefSettings, ChefUtils, ChefToast, ChefModal
============================================================= */

(() => {
  'use strict';

  const { escapeHtml, formatCurrency, debounce, formatDate, formatTime } = ChefUtils;

  const STATUS_LABELS = { good: 'Good', low: 'Low', out: 'Out' };
  const STATUS_ORDER = { out: 0, low: 1, good: 2 };    // sickest items first
  const BAR_FULL_AT = 3;                               // bar is full at 3x the minimum stock

  const ACTION_LABELS = {
    created: 'Created',
    restock: 'Restocked',
    adjustment: 'Adjusted',
    sale_deduction: 'Used in order'
  };

  const state = { search: '', category: 'all', level: 'all', editId: null, restockId: null, deleteId: null };
  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    [
      'inventoryList', 'inventoryEmpty', 'emptyTitle', 'emptyText', 'inventorySummary',
      'searchInput', 'categoryFilter', 'stockFilter', 'addItemBtn', 'needsRestockBtn',
      'statTotal', 'statLow', 'statOut', 'statValue',
      'itemModal', 'itemModalTitle', 'itemForm', 'itemFormError',
      'restockModal', 'restockForm', 'restockFormError',
      'historyModal', 'historyTitle', 'historyBody',
      'deleteModal', 'deleteText', 'confirmDeleteBtn'
    ].forEach((id) => { els[id] = document.getElementById(id); });

    if (!els.inventoryList || !els.itemModal) {
      console.error('[Stock] Required elements are missing from the page.');
      return;
    }

    fillSelects();
    bindEvents();
    ChefStock.load();      // first visit: creates the stock list from the menu's recipes
    render();

    ChefStorage.onChange(['stock'], render);   // another tab changed stock (e.g. the POS)
  }

  /* ---------------------------------------------------------
     Page setup
  --------------------------------------------------------- */

  function fillSelects() {
    const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;

    els.categoryFilter.innerHTML = option('all', 'All Categories') + ChefStock.CATEGORIES.map((c) => option(c.id, c.label)).join('');
    document.getElementById('itemCategory').innerHTML = option('', 'Select category') + ChefStock.CATEGORIES.map((c) => option(c.id, c.label)).join('');
    document.getElementById('itemUnit').innerHTML = ChefStock.UNITS.map((u) => option(u, u)).join('');
  }

  const categoryLabel = (id) => ChefStock.CATEGORIES.find((c) => c.id === id)?.label || id;

  /* ---------------------------------------------------------
     Rendering
  --------------------------------------------------------- */

  function getVisibleItems(items) {
    const q = state.search.toLowerCase();

    return items
      .filter((item) => !q || item.name.toLowerCase().includes(q) || (item.supplier || '').toLowerCase().includes(q))
      .filter((item) => state.category === 'all' || item.category === state.category)
      .filter((item) => {
        const status = ChefStock.getStatus(item);
        if (state.level === 'all') return true;
        if (state.level === 'attention') return status !== 'good';
        return status === state.level;
      })
      .sort((a, b) => STATUS_ORDER[ChefStock.getStatus(a)] - STATUS_ORDER[ChefStock.getStatus(b)] || a.name.localeCompare(b.name));
  }

  function render() {
    const items = ChefStock.load();
    renderStats(items);

    const visible = getVisibleItems(items);
    els.inventoryList.innerHTML = visible.map(rowHtml).join('');
    renderEmptyState(items.length, visible.length);
    els.inventorySummary.textContent = items.length ? `Showing ${visible.length} of ${items.length} items` : '';

    const attentionOn = state.level === 'attention';
    els.needsRestockBtn.setAttribute('aria-pressed', String(attentionOn));
  }

  function renderStats(items) {
    let low = 0;
    let out = 0;
    let value = 0;
    items.forEach((item) => {
      const status = ChefStock.getStatus(item);
      if (status === 'low') low += 1;
      if (status === 'out') out += 1;
      value += item.currentStock * (item.cost || 0);
    });

    els.statTotal.textContent = items.length;
    els.statLow.textContent = low;
    els.statOut.textContent = out;
    els.statValue.textContent = formatCurrency(value);
  }

  function renderEmptyState(total, visible) {
    els.inventoryEmpty.hidden = visible > 0;
    if (visible > 0) return;

    if (total === 0) {
      els.emptyTitle.textContent = 'No stock items';
      els.emptyText.textContent = 'Add items to start tracking your inventory.';
    } else {
      els.emptyTitle.textContent = 'No matching items';
      els.emptyText.textContent = 'Try a different search or filter.';
    }
  }

  function rowHtml(item) {
    const status = ChefStock.getStatus(item);
    const id = escapeHtml(item.id);
    const name = escapeHtml(item.name);
    const unit = escapeHtml(item.unit);
    const updated = new Date(item.lastUpdated);
    const percent = Math.min(100, Math.round((item.currentStock / Math.max(item.minStock * BAR_FULL_AT, 1)) * 100));

    return `
      <tr>
        <td data-label="Item">
          <span class="item-name">${name}</span>
          ${item.supplier ? `<span class="item-supplier"><i class="fas fa-truck" aria-hidden="true"></i> ${escapeHtml(item.supplier)}</span>` : ''}
        </td>
        <td data-label="Category"><span class="category-tag">${escapeHtml(categoryLabel(item.category))}</span></td>
        <td data-label="Current stock">
          <div class="stock-level">
            <progress class="stock-bar is-${status}" max="100" value="${percent}" aria-label="${name} stock level"></progress>
            <span>${item.currentStock} ${unit}</span>
          </div>
        </td>
        <td class="col-min" data-label="Minimum">${item.minStock} ${unit}</td>
        <td data-label="Status"><span class="status-badge stock-${status}">${STATUS_LABELS[status]}</span></td>
        <td class="col-updated" data-label="Last updated">${escapeHtml(formatDate(updated))}<br><span class="updated-time">${escapeHtml(formatTime(updated))}</span></td>
        <td data-label="Actions">
          <div class="row-actions">
            <button type="button" class="icon-action act-edit" data-action="edit" data-id="${id}" title="Edit" aria-label="Edit ${name}"><i class="fas fa-edit" aria-hidden="true"></i></button>
            <button type="button" class="icon-action act-restock" data-action="restock" data-id="${id}" title="Restock" aria-label="Restock ${name}"><i class="fas fa-truck" aria-hidden="true"></i></button>
            <button type="button" class="icon-action act-history" data-action="history" data-id="${id}" title="History" aria-label="History of ${name}"><i class="fas fa-clock-rotate-left" aria-hidden="true"></i></button>
            <button type="button" class="icon-action act-delete" data-action="delete" data-id="${id}" title="Delete" aria-label="Delete ${name}"><i class="fas fa-trash" aria-hidden="true"></i></button>
          </div>
        </td>
      </tr>`;
  }

  /* ---------------------------------------------------------
     Add / edit
  --------------------------------------------------------- */

  const findItem = (id) => ChefStock.load().find((item) => item.id === id) || null;

  function showFormError(el, message) {
    el.textContent = message;
    el.hidden = message === '';
  }

  function openItemForm(item, trigger) {
    const field = (id) => document.getElementById(id);

    els.itemForm.reset();
    showFormError(els.itemFormError, '');
    state.editId = item ? item.id : null;
    els.itemModalTitle.textContent = item ? 'Edit Item' : 'Add New Item';

    if (!item) field('minStock').value = ChefSettings.get().defaultMinStock;   // from Settings

    if (item) {
      field('itemName').value = item.name;
      field('itemCategory').value = item.category;
      field('itemUnit').value = item.unit;
      field('currentStock').value = item.currentStock;
      field('minStock').value = item.minStock;
      field('supplier').value = item.supplier || '';
      field('cost').value = item.cost || '';
      field('itemNotes').value = item.notes || '';
    }
    ChefModal.open(els.itemModal, trigger);
  }

  function readItemForm() {
    const value = (id) => document.getElementById(id).value;
    return {
      name: value('itemName'),
      category: value('itemCategory'),
      unit: value('itemUnit'),
      currentStock: value('currentStock'),
      minStock: value('minStock'),
      supplier: value('supplier'),
      cost: value('cost'),
      notes: value('itemNotes')
    };
  }

  function submitItemForm(event) {
    event.preventDefault();
    if (!els.itemForm.checkValidity()) {
      els.itemForm.reportValidity();
      return;
    }

    const data = readItemForm();
    const result = state.editId ? ChefStock.updateItem(state.editId, data) : ChefStock.addItem(data);

    if (!result.ok) {
      showFormError(els.itemFormError, result.error);
      return;
    }

    ChefModal.close();
    ChefToast.show(`"${result.item.name}" ${state.editId ? 'updated' : 'added'}.`);
    render();
  }

  /* ---------------------------------------------------------
     Restock
  --------------------------------------------------------- */

  function openRestock(item, trigger) {
    els.restockForm.reset();
    showFormError(els.restockFormError, '');
    state.restockId = item.id;

    document.getElementById('restockItemName').textContent = item.name;
    document.getElementById('restockCurrent').textContent = `${item.currentStock} ${item.unit}`;
    document.getElementById('restockMin').textContent = `${item.minStock} ${item.unit}`;
    ChefModal.open(els.restockModal, trigger);
  }

  function submitRestock(event) {
    event.preventDefault();
    if (!els.restockForm.checkValidity()) {
      els.restockForm.reportValidity();
      return;
    }

    const result = ChefStock.restock(
      state.restockId,
      document.getElementById('restockQuantity').value,
      document.getElementById('restockNotes').value
    );
    if (!result.ok) {
      showFormError(els.restockFormError, result.error);
      return;
    }

    ChefModal.close();
    ChefToast.show(`Restocked "${result.item.name}". Now ${result.item.currentStock} ${result.item.unit}.`);
    render();
  }

  /* ---------------------------------------------------------
     History
  --------------------------------------------------------- */

  function openHistory(item, trigger) {
    els.historyTitle.textContent = `${item.name} history`;

    const entries = [...(item.history || [])].reverse();
    els.historyBody.innerHTML = entries.length === 0
      ? '<p class="inventory-empty">No history yet.</p>'
      : `<ul class="history-list">${entries.map((entry) => {
          const change = Number(entry.newStock) - Number(entry.oldStock);
          const when = new Date(entry.date);
          return `
            <li class="history-row">
              <span class="history-action">${escapeHtml(ACTION_LABELS[entry.action] || entry.action)}</span>
              <span class="history-change ${change >= 0 ? 'is-up' : 'is-down'}">${change >= 0 ? '+' : ''}${Math.round(change * 100) / 100} ${escapeHtml(item.unit)}</span>
              <span class="history-meta">${escapeHtml(formatDate(when))} ${escapeHtml(formatTime(when))} · ${escapeHtml(entry.oldStock)} → ${escapeHtml(entry.newStock)}${entry.notes ? ` · ${escapeHtml(entry.notes)}` : ''}</span>
            </li>`;
        }).join('')}</ul>`;

    ChefModal.open(els.historyModal, trigger);
  }

  /* ---------------------------------------------------------
     Delete
  --------------------------------------------------------- */

  function openDelete(item, trigger) {
    state.deleteId = item.id;
    const usedBy = ChefStock.getUsedBy(item.id);

    els.deleteText.textContent = usedBy.length
      ? `"${item.name}" is used by ${usedBy.join(', ')}. If you delete it, those dishes will show as out of stock on the POS.`
      : `"${item.name}" will be removed from stock, including its history. This cannot be undone.`;

    ChefModal.open(els.deleteModal, trigger);
  }

  function confirmDelete() {
    const item = findItem(state.deleteId);
    const result = ChefStock.removeItem(state.deleteId);
    ChefModal.close();

    if (result.ok) ChefToast.show(`"${item?.name ?? 'Item'}" deleted.`, 'info');
    else ChefToast.show(result.error, 'error');
    render();
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */

  function bindEvents() {
    els.inventoryList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;

      const item = findItem(button.dataset.id);
      if (!item) {
        ChefToast.show('That item no longer exists.', 'error');
        render();
        return;
      }

      const actions = { edit: openItemForm, restock: openRestock, history: openHistory, delete: openDelete };
      actions[button.dataset.action]?.(item, button);
    });

    els.addItemBtn.addEventListener('click', () => openItemForm(null, els.addItemBtn));
    els.itemForm.addEventListener('submit', submitItemForm);
    els.restockForm.addEventListener('submit', submitRestock);
    els.confirmDeleteBtn.addEventListener('click', confirmDelete);

    els.searchInput.addEventListener('input', debounce(() => {
      state.search = els.searchInput.value.trim();
      render();
    }, 150));

    els.categoryFilter.addEventListener('change', () => {
      state.category = els.categoryFilter.value;
      render();
    });

    els.stockFilter.addEventListener('change', () => {
      state.level = els.stockFilter.value;
      render();
    });

    // Quick toggle for "show me what needs ordering".
    els.needsRestockBtn.addEventListener('click', () => {
      state.level = state.level === 'attention' ? 'all' : 'attention';
      els.stockFilter.value = state.level;
      render();
    });
  }
})();
