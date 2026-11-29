/* =============================================================
   ChefOS storage layer
   The ONLY file that touches localStorage. Every page goes
   through ChefStorage, so moving to the Django API later means
   rewriting this one file, not every page.
============================================================= */

const ChefStorage = (() => {
  'use strict';

  const KEYS = Object.freeze({
    cart: 'chefos_cart',
    stock: 'chefos_stock',
    // Old keys, only read once by ChefStock to migrate, then removed:
    legacyInventoryMap: 'chefos_inventory',
    legacyInventoryDetailed: 'chefos_inventory_detailed',
    legacyProcessedOrders: 'chefos_processed_orders',
    orders: 'chefos_orders',
    legacyCompletedOrders: 'chefos_completed_orders',   // old archive, merged by getOrders()
    user: 'chefos_user',
    settings: 'chefos_settings',
    users: 'chefos_users',
    theme: 'chefos_theme'
  });

  /* ---------- low-level helpers ---------- */

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (err) {
      console.error(`[ChefStorage] Could not read "${key}"`, err);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.error(`[ChefStorage] Could not save "${key}"`, err);
      return false;
    }
  }

  /* ---------- cart ---------- */

  const getCart = () => read(KEYS.cart, []);
  const saveCart = (cart) => write(KEYS.cart, cart);
  const clearCart = () => write(KEYS.cart, []);

  /* ---------- stock (one list of ingredient items) ----------
     Rules and seeding live in core/stock.js; this is only raw access. */

  const getStock = () => read(KEYS.stock, null);   // null = never created
  const saveStock = (items) => write(KEYS.stock, items);

  /** What the two old stock systems left behind (null when absent). */
  function getLegacyStock() {
    const detailed = read(KEYS.legacyInventoryDetailed, null);
    const map = read(KEYS.legacyInventoryMap, null);
    return {
      detailed: Array.isArray(detailed) ? detailed : null,
      map: map && typeof map === 'object' && !Array.isArray(map) ? map : null
    };
  }

  function clearLegacyStock() {
    [KEYS.legacyInventoryMap, KEYS.legacyInventoryDetailed, KEYS.legacyProcessedOrders].forEach((key) => {
      try { localStorage.removeItem(key); } catch (err) { console.error(`[ChefStorage] Could not remove "${key}"`, err); }
    });
  }

  /* ---------- orders ----------
     ONE list holds every order. Its "status" says where it is:
     pending -> preparing -> ready -> completed.
     The old separate "completed orders" list is merged in once. */

  function mergeLegacyOrders(orders) {
    const legacy = read(KEYS.legacyCompletedOrders, []);
    if (!Array.isArray(legacy) || legacy.length === 0) return orders;

    const known = new Set(orders.map((o) => String(o.id)));
    legacy.forEach((order) => {
      if (!known.has(String(order.id))) orders.push({ ...order, status: 'completed' });
    });
    if (write(KEYS.orders, orders)) {
      try { localStorage.removeItem(KEYS.legacyCompletedOrders); } catch (err) { /* ignore */ }
    }
    return orders;
  }

  const getOrders = () => mergeLegacyOrders(read(KEYS.orders, []));
  const saveOrders = (orders) => write(KEYS.orders, orders);

  function addOrder(order) {
    const orders = getOrders();
    orders.push(order);
    return saveOrders(orders);
  }

  /** Sets one order's status. Returns the updated order, or null if not found / not saved. */
  function updateOrderStatus(orderId, status) {
    const orders = getOrders();
    const order = orders.find((o) => String(o.id) === String(orderId));
    if (!order) return null;

    const at = new Date().toISOString();
    order.status = status;
    order.history = [...(order.history || []), { status, at }];   // audit trail (prep time reports)
    if (status === 'completed') order.completedAt = at;
    return saveOrders(orders) ? order : null;
  }

  /* ---------- user / settings / theme ---------- */

  const getUser = () => read(KEYS.user, null);
  const saveUser = (user) => write(KEYS.user, user);
  const clearUser = () => {
    try { localStorage.removeItem(KEYS.user); } catch (err) { console.error('[ChefStorage] Could not clear user', err); }
  };

  const getSettings = () => read(KEYS.settings, {});

  /** Merges `patch` into the saved settings. Pages in THIS tab hear about it through an event. */
  function saveSettings(patch) {
    const ok = write(KEYS.settings, { ...getSettings(), ...patch });
    if (ok) window.dispatchEvent(new CustomEvent('chefos:settings-changed'));
    return ok;
  }

  /* ---------- staff accounts (rules live in core/users.js) ---------- */

  const getUsers = () => read(KEYS.users, null);   // null = never created
  const saveUsers = (users) => write(KEYS.users, users);

  const getTheme = () => read(KEYS.theme, 'light');
  const saveTheme = (theme) => write(KEYS.theme, theme);

  /* ---------- bulk access for backup, restore and reset (core/backup.js) ---------- */

  const DATA_KEYS = Object.freeze(['orders', 'stock', 'settings', 'users']);
  // Everything a restore or reset may touch, including old formats that must not come back.
  const RELATED_KEYS = Object.freeze([
    KEYS.orders, KEYS.legacyCompletedOrders, KEYS.stock, KEYS.legacyInventoryMap,
    KEYS.legacyInventoryDetailed, KEYS.legacyProcessedOrders, KEYS.settings, KEYS.users, KEYS.cart
  ]);

  const readRaw = (key) => { try { return localStorage.getItem(key); } catch (err) { return null; } };

  /** Replaces the given data sets in one step. If anything fails, everything is put back. */
  function replaceData(values) {
    const before = Object.fromEntries(RELATED_KEYS.map((key) => [key, readRaw(key)]));
    try {
      Object.entries(values).forEach(([name, value]) => {
        if (!DATA_KEYS.includes(name)) throw new Error(`Unknown data set "${name}"`);
        localStorage.setItem(KEYS[name], JSON.stringify(value));
      });
      if ('orders' in values) localStorage.removeItem(KEYS.legacyCompletedOrders);   // old archive would be merged back in
      if ('stock' in values) [KEYS.legacyInventoryMap, KEYS.legacyInventoryDetailed, KEYS.legacyProcessedOrders].forEach((k) => localStorage.removeItem(k));
      window.dispatchEvent(new CustomEvent('chefos:settings-changed'));
      return true;
    } catch (err) {
      console.error('[ChefStorage] Bulk save failed, restoring the previous data', err);
      Object.entries(before).forEach(([key, raw]) => {
        try { raw === null ? localStorage.removeItem(key) : localStorage.setItem(key, raw); } catch (e) { /* nothing more we can do */ }
      });
      return false;
    }
  }

  /** Deletes orders, stock and the cart (including old formats). Settings and staff stay. */
  function clearOperationalData() {
    [KEYS.orders, KEYS.legacyCompletedOrders, KEYS.stock, KEYS.legacyInventoryMap,
      KEYS.legacyInventoryDetailed, KEYS.legacyProcessedOrders, KEYS.cart].forEach((key) => {
      try { localStorage.removeItem(key); } catch (err) { console.error(`[ChefStorage] Could not remove "${key}"`, err); }
    });
    window.dispatchEvent(new CustomEvent('chefos:stock-changed'));
  }

  /* ---------- cross-tab updates ----------
     The browser fires "storage" only in OTHER tabs, so this keeps
     two POS terminals in sync without polling. */

  function onChange(keyNames, callback) {
    const watched = keyNames.map((name) => KEYS[name]);
    window.addEventListener('storage', (event) => {
      if (watched.includes(event.key)) callback(event.key);
    });
  }

  return {
    KEYS,
    getCart, saveCart, clearCart,
    getStock, saveStock, getLegacyStock, clearLegacyStock,
    getOrders, saveOrders, addOrder, updateOrderStatus,
    getUser, saveUser, clearUser,
    getUsers, saveUsers,
    DATA_KEYS, replaceData, clearOperationalData,
    getSettings, saveSettings,
    getTheme, saveTheme,
    onChange
  };
})();
