/* =============================================================
   ChefOS backup and restore (ChefBackup)
   A backup is one JSON file with orders, stock, settings and
   staff accounts. Restoring REPLACES those data sets, so every
   file is checked completely before anything is changed.

   Needs: ChefStorage, ChefSettings, ChefUsers, ChefCrypto
============================================================= */

const ChefBackup = (() => {
  'use strict';

  const SYSTEM = 'ChefOS POS';
  const VERSION = 1;
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const MAX_ORDERS = 200000;
  const MAX_STOCK_ITEMS = 5000;
  const MAX_USERS = 200;
  const STOCK_ID_PATTERN = /^[a-z0-9_]{1,60}$/;

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
  const fail = (error) => ({ ok: false, error });

  /* ---------- making a backup ---------- */

  function create() {
    return {
      system: SYSTEM,
      version: VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        orders: ChefStorage.getOrders(),
        stock: ChefStorage.getStock() || [],
        settings: ChefStorage.getSettings(),
        users: ChefUsers.load()
      }
    };
  }

  function fileName(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `chefos-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
  }

  /* ---------- checking a file ---------- */

  function checkOrders(orders) {
    if (!Array.isArray(orders)) return 'The orders section is not a list.';
    if (orders.length > MAX_ORDERS) return `Too many orders (limit ${MAX_ORDERS}).`;

    for (let i = 0; i < orders.length; i += 1) {
      const o = orders[i];
      const valid = isObject(o)
        && (typeof o.id === 'string' || isNumber(o.id))
        && isNumber(Number(o.total))
        && Array.isArray(o.items)
        && o.items.every((item) => isObject(item) && typeof item.name === 'string' && isNumber(Number(item.price)) && isNumber(Number(item.qty)));
      if (!valid) return `Order ${i + 1} in the file is not valid.`;
    }
    return '';
  }

  function checkStock(stock) {
    if (!Array.isArray(stock)) return 'The stock section is not a list.';
    if (stock.length > MAX_STOCK_ITEMS) return `Too many stock items (limit ${MAX_STOCK_ITEMS}).`;

    const seen = new Set();
    for (let i = 0; i < stock.length; i += 1) {
      const item = stock[i];
      const valid = isObject(item)
        && typeof item.id === 'string' && STOCK_ID_PATTERN.test(item.id) && !seen.has(item.id)
        && typeof item.name === 'string' && item.name.trim() !== '' && item.name.length <= 80
        && isNumber(item.currentStock) && item.currentStock >= 0
        && isNumber(item.minStock) && item.minStock >= 0;
      if (!valid) return `Stock item ${i + 1} in the file is not valid.`;
      seen.add(item.id);
    }
    return '';
  }

  function checkUsers(users) {
    if (!Array.isArray(users)) return 'The staff section is not a list.';
    if (users.length > MAX_USERS) return `Too many accounts (limit ${MAX_USERS}).`;

    const seen = new Set();
    for (let i = 0; i < users.length; i += 1) {
      const u = users[i];
      const valid = isObject(u)
        && typeof u.username === 'string' && ChefUsers.USERNAME_PATTERN.test(u.username) && !seen.has(u.username)
        && typeof u.name === 'string' && u.name.trim() !== '' && u.name.length <= 60
        && ChefUsers.ROLES.some((r) => r.id === u.role)
        && typeof u.active === 'boolean'
        && ChefCrypto.isValidHash(u.passwordHash);
      if (!valid) return `Staff account ${i + 1} in the file is not valid.`;
      seen.add(u.username);
    }
    if (users.length > 0 && !users.some((u) => u.active && u.role === 'manager')) {
      return 'The file has no active manager account, so nobody could manage the system after restoring.';
    }
    return '';
  }

  /**
   * Checks a parsed backup completely.
   * Returns { ok: true, summary, clean } where `clean` is exactly what will be written,
   * or { ok: false, error }.
   */
  function validate(snapshot) {
    if (!isObject(snapshot) || snapshot.system !== SYSTEM) return fail('This is not a ChefOS backup file.');
    if (snapshot.version !== VERSION) return fail('This backup was made by a different version of ChefOS and cannot be restored here.');
    if (!isObject(snapshot.data)) return fail('The backup file has no data in it.');

    const { orders, stock, settings, users } = snapshot.data;
    const clean = {};

    if (orders !== undefined) {
      const problem = checkOrders(orders);
      if (problem) return fail(problem);
      clean.orders = orders;
    }
    if (stock !== undefined) {
      const problem = checkStock(stock);
      if (problem) return fail(problem);
      if (stock.length > 0) clean.stock = stock;          // an empty list would leave the POS with nothing to sell
    }
    if (users !== undefined) {
      const problem = checkUsers(users);
      if (problem) return fail(problem);
      if (users.length > 0) clean.users = users;          // never restore "no accounts": nobody could sign in
    }
    if (settings !== undefined) {
      if (!isObject(settings)) return fail('The settings section is not valid.');
      clean.settings = ChefSettings.sanitize(settings);   // unknown or invalid settings are dropped
    }

    if (Object.keys(clean).length === 0) return fail('The backup file does not contain anything to restore.');

    return {
      ok: true,
      clean,
      summary: {
        exportedAt: typeof snapshot.exportedAt === 'string' ? snapshot.exportedAt : null,
        orders: clean.orders ? clean.orders.length : null,
        stock: clean.stock ? clean.stock.length : null,
        users: clean.users ? clean.users.length : null,
        settings: Boolean(clean.settings)
      }
    };
  }

  /** Text from a file -> checked backup. Never throws. */
  function parse(text, sizeInBytes = text.length) {
    if (sizeInBytes > MAX_FILE_BYTES) return fail('That file is too large to be a ChefOS backup.');
    let snapshot;
    try {
      snapshot = JSON.parse(text);
    } catch (err) {
      return fail('That file is not a valid backup (it could not be read as JSON).');
    }
    return validate(snapshot);
  }

  /* ---------- restoring ---------- */

  /** Writes a validated backup. If anything goes wrong the old data is put back. */
  function restore(validated) {
    if (!validated?.ok) return fail(validated?.error || 'Nothing to restore.');
    return ChefStorage.replaceData(validated.clean)
      ? { ok: true }
      : fail('Restoring failed and your previous data was kept. Browser storage may be full.');
  }

  /** Deletes orders, stock and the cart. Settings and staff accounts stay. */
  const clearOperationalData = () => ChefStorage.clearOperationalData();

  return { MAX_FILE_BYTES, create, fileName, validate, parse, restore, clearOperationalData };
})();
