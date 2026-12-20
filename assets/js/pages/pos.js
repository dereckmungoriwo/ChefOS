/* =============================================================
   ChefOS POS page (index.html)
   Replaces the old menu.js + cart.js + app.js.
   Needs: menuItems, ChefStorage, ChefAuth, ChefStock, ChefSettings, ChefUtils, ChefToast
============================================================= */

(() => {
  'use strict';

  const { escapeHtml, formatCurrency, debounce } = ChefUtils;

  const CATEGORIES = {
    breakfast: 'Breakfast',
    main: 'Main Course',
    salads: 'Salads',
    desserts: 'Desserts',
    drinks: 'Drinks'
  };
  const DEFAULT_CATEGORY = 'breakfast';
  const TAKEAWAY = 'Takeaway';

  const state = { category: DEFAULT_CATEGORY, query: '' };
  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    els.menu = document.getElementById('menu');
    els.cart = document.getElementById('cart');
    els.total = document.getElementById('total');
    els.tabs = Array.from(document.querySelectorAll('.category-tab'));
    els.search = document.getElementById('menuSearchInput');
    els.searchClear = document.getElementById('menuSearchClear');
    els.table = document.getElementById('tableNumber');
    els.placeOrder = document.getElementById('placeOrder');
    els.cartBar = document.getElementById('cartBar');
    els.cartBarCount = document.getElementById('cartBarCount');
    els.cartBarTotal = document.getElementById('cartBarTotal');
    els.cartClose = document.getElementById('cartClose');
    els.cartBackdrop = document.getElementById('cartBackdrop');

    if (!els.menu || !els.cart) {
      console.error('[POS] Required elements are missing from the page.');
      return;
    }

    bindEvents();
    renderAll();

    // Keep a second POS tab/terminal in sync (no polling needed).
    ChefStorage.onChange(['cart', 'stock'], renderAll);
  }

  /* ---------------------------------------------------------
     Stock rules
  --------------------------------------------------------- */

  /** How many of this dish the current stock could still make. */
  function getMaxServings(item, inventory) {
    const needs = Object.entries(item.ingredients || {}).filter(([, qty]) => qty > 0);
    if (needs.length === 0) return Infinity;
    return Math.min(...needs.map(([ingredient, qty]) => Math.floor((inventory[ingredient] ?? 0) / qty)));
  }

  function getCartQty(cart, id) {
    return cart.find((line) => line.id === id)?.qty ?? 0;
  }

  /* ---------------------------------------------------------
     Rendering
  --------------------------------------------------------- */

  function renderAll() {
    renderTabs();
    renderMenu();
    renderCart();
  }

  function renderTabs() {
    const searching = state.query !== '';
    els.tabs.forEach((tab) => {
      const active = !searching && tab.dataset.category === state.category;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = tab.dataset.category === state.category ? 0 : -1;
    });
    const activeTab = els.tabs.find((tab) => tab.dataset.category === state.category);
    if (activeTab) els.menu.setAttribute('aria-labelledby', activeTab.id);
  }

  function getVisibleItems() {
    if (state.query) {
      const q = state.query.toLowerCase();
      return menuItems.filter((item) =>
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    }
    return menuItems.filter((item) => item.category === CATEGORIES[state.category]);
  }

  function renderMenu() {
    const items = getVisibleItems();

    if (items.length === 0) {
      const message = state.query
        ? `No items match "<strong>${escapeHtml(state.query)}</strong>"`
        : 'No items available in this category';
      els.menu.innerHTML = `
        <div class="no-items-message">
          <i class="fas fa-${state.query ? 'search' : 'utensils'} fa-3x" aria-hidden="true"></i>
          <p>${message}</p>
        </div>`;
      return;
    }

    const inventory = ChefStock.getLevels();
    const cart = ChefStorage.getCart();

    els.menu.innerHTML = items.map((item) => {
      const max = getMaxServings(item, inventory);
      const inCart = getCartQty(cart, item.id);
      const soldOut = max <= 0;
      const maxedOut = !soldOut && inCart >= max;
      const disabled = soldOut || maxedOut;
      const label = soldOut ? 'Out of stock' : maxedOut ? 'Max in cart' : 'Add to cart';

      return `
        <article class="menu-item">
          <div class="menu-item-image">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" loading="lazy" decoding="async">
          </div>
          <div class="menu-item-content">
            <h3>${escapeHtml(item.name)}</h3>
            <p>${escapeHtml(item.description || '')}</p>
            <div class="price">${formatCurrency(item.price)}</div>
            <button type="button" data-action="add" data-id="${escapeHtml(item.id)}" ${disabled ? 'disabled' : ''}>
              <i class="fas fa-${disabled ? 'times' : 'plus'}" aria-hidden="true"></i> ${label}
            </button>
          </div>
        </article>`;
    }).join('');
  }

  function renderCart() {
    const cart = ChefStorage.getCart();

    if (cart.length === 0) {
      els.cart.innerHTML = `
        <div class="empty-cart-message">
          <i class="fas fa-shopping-cart fa-3x" aria-hidden="true"></i>
          <p>Your cart is empty</p>
          <small>Add items from the menu to get started</small>
        </div>`;
      els.total.textContent = `Total: ${formatCurrency(0)}`;
      renderCartBar(0, 0);
      return;
    }

    els.cart.innerHTML = cart.map((line) => `
      <div class="cart-row">
        <div class="item-info">
          <div class="item-name">${escapeHtml(line.name)}</div>
          <div class="item-price">${formatCurrency(line.price)} each</div>
        </div>
        <div class="qty-controls">
          <button type="button" class="qty-decrease" data-action="decrease" data-id="${escapeHtml(line.id)}"
                  aria-label="Remove one ${escapeHtml(line.name)}">-</button>
          <span class="qty">${line.qty}</span>
          <button type="button" class="qty-increase" data-action="increase" data-id="${escapeHtml(line.id)}"
                  aria-label="Add one ${escapeHtml(line.name)}">+</button>
        </div>
      </div>`).join('');

    const total = cart.reduce((sum, line) => sum + line.price * line.qty, 0);
    els.total.textContent = `Total: ${formatCurrency(total)}`;
    renderCartBar(cart.reduce((sum, line) => sum + line.qty, 0), total);
  }

  /* ---------------------------------------------------------
     Phones: the order slides up as a sheet (see pos.css, max-width 700px)
  --------------------------------------------------------- */

  /** Updates the floating "View order" bar. It only shows on phones, and only when the cart has something. */
  function renderCartBar(count, total) {
    if (!els.cartBar) return;
    els.cartBar.hidden = count === 0;
    els.cartBarCount.textContent = count;
    els.cartBarTotal.textContent = formatCurrency(total);
    els.cartBar.setAttribute('aria-label', count ? `View order: ${count} ${count === 1 ? 'item' : 'items'}, ${formatCurrency(total)}` : 'View order');
    if (count === 0) setCartOpen(false, { restoreFocus: false });   // nothing left to show
  }

  function setCartOpen(open, { restoreFocus = true } = {}) {
    if (!els.cartBar) return;
    const wasOpen = document.body.classList.contains('cart-open');
    document.body.classList.toggle('cart-open', open);
    els.cartBar.setAttribute('aria-expanded', String(open));
    if (open && !wasOpen) els.cartClose.focus();
    else if (!open && wasOpen && restoreFocus) els.cartBar.focus();
  }

  /* ---------------------------------------------------------
     Cart actions
  --------------------------------------------------------- */

  function changeQuantity(id, delta) {
    const item = menuItems.find((m) => m.id === id);
    if (!item) {
      console.error('[POS] Unknown menu item:', id);
      return;
    }

    const cart = ChefStorage.getCart();
    const line = cart.find((l) => l.id === id);

    if (delta > 0) {
      const max = getMaxServings(item, ChefStock.getLevels());
      if ((line?.qty ?? 0) + delta > max) {
        ChefToast.show(`Not enough stock for more ${item.name}.`, 'error');
        return;
      }
      if (line) line.qty += delta;
      else cart.push({ id: item.id, name: item.name, price: item.price, qty: delta });
      ChefToast.show(`${item.name} added`);
    } else if (line) {
      line.qty += delta;
      if (line.qty <= 0) cart.splice(cart.indexOf(line), 1);
    }

    ChefStorage.saveCart(cart);
    renderMenu();
    renderCart();
  }

  /* ---------------------------------------------------------
     Placing an order
  --------------------------------------------------------- */

  function placeOrder() {
    const cart = ChefStorage.getCart();
    if (cart.length === 0) {
      ChefToast.show('Cart is empty. Add items first.', 'error');
      return;
    }

    const rawTable = els.table.value.trim();
    if (rawTable !== '') {
      const n = Number(rawTable);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        ChefToast.show('Table number must be between 1 and 100.', 'error');
        els.table.focus();
        return;
      }
    }

    const items = cart.map(({ id, name, price, qty }) => ({ id, name, price: Number(price), qty: Number(qty) }));
    const now = new Date();
    const order = {
      id: `ORD${now.getTime()}`,
      items,
      total: items.reduce((sum, line) => sum + line.price * line.qty, 0),
      status: 'pending',               // the kitchen screen expects lowercase
      placedBy: ChefAuth.getUser()?.name || 'Unknown',   // who rang it up (staff report)
      table: rawTable || TAKEAWAY,
      timestamp: now.toLocaleString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
      fullTimestamp: now.toISOString(),
      orderTime: now.getTime()
    };

    if (!ChefStorage.addOrder(order)) {
      ChefToast.show('Could not save the order. Please try again.', 'error');
      return; // cart is kept so nothing is lost
    }

    // Stock is deducted ONCE, here, when the order is placed (see core/stock.js).
    const { alerts } = ChefStock.deductForOrder(order);
    ChefStorage.clearCart();
    els.table.value = '';
    renderAll();
    setCartOpen(false, { restoreFocus: false });

    ChefToast.show(`Order #${ChefUtils.shortOrderId(order.id)} sent to kitchen (${order.table}, ${formatCurrency(order.total)})`);
    announceStockAlerts(alerts);
  }

  function announceStockAlerts(alerts) {
    if (!ChefSettings.get().lowStockAlerts) return;     // switched off in Settings
    alerts.slice(0, 3).forEach(({ name, status }) => {
      ChefToast.show(status === 'out' ? `${name} is now out of stock` : `${name} is running low`, 'info');
    });
  }

  /* ---------------------------------------------------------
     Search and categories
  --------------------------------------------------------- */

  function selectCategory(category, { focus = false } = {}) {
    state.category = category;
    clearSearch({ render: false });
    renderTabs();
    renderMenu();
    if (focus) els.tabs.find((tab) => tab.dataset.category === category)?.focus();
  }

  function setQuery(query) {
    state.query = query.trim();
    els.searchClear.hidden = state.query === '';
    renderTabs();
    renderMenu();
  }

  function clearSearch({ render = true } = {}) {
    els.search.value = '';
    state.query = '';
    els.searchClear.hidden = true;
    if (render) {
      renderTabs();
      renderMenu();
    }
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */

  function bindEvents() {
    // One listener each for the menu and the cart (event delegation).
    els.menu.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action="add"]');
      if (button) changeQuantity(button.dataset.id, 1);
    });

    // "error" does not bubble, so listen in the capture phase for broken images.
    els.menu.addEventListener('error', (event) => {
      if (event.target.tagName !== 'IMG') return;
      event.target.parentElement.innerHTML =
        '<div class="item-image-placeholder"><i class="fas fa-utensils" aria-hidden="true"></i></div>';
    }, true);

    els.cart.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      changeQuantity(button.dataset.id, button.dataset.action === 'increase' ? 1 : -1);
    });

    els.tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectCategory(tab.dataset.category));
      tab.addEventListener('keydown', (event) => handleTabKeys(event, index));
    });

    els.search.addEventListener('input', debounce(() => setQuery(els.search.value), 150));
    els.search.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') clearSearch();
    });
    els.searchClear.addEventListener('click', () => {
      clearSearch();
      els.search.focus();
    });

    els.placeOrder.addEventListener('click', placeOrder);

    els.cartBar.addEventListener('click', () => setCartOpen(true));
    els.cartClose.addEventListener('click', () => setCartOpen(false));
    els.cartBackdrop.addEventListener('click', () => setCartOpen(false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && document.body.classList.contains('cart-open')) setCartOpen(false);
    });
    // Turning a tablet sideways (or resizing a window) leaves "sheet mode", so tidy up.
    window.matchMedia('(max-width: 700px)').addEventListener('change', (event) => {
      if (!event.matches) setCartOpen(false, { restoreFocus: false });
    });
    els.table.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') placeOrder();
    });
  }

  function handleTabKeys(event, index) {
    const last = els.tabs.length - 1;
    const targets = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowDown: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last
    };
    if (!(event.key in targets)) return;

    event.preventDefault();
    selectCategory(els.tabs[targets[event.key]].dataset.category, { focus: true });
  }
})();
