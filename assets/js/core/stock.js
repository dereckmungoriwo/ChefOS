/* =============================================================
   ChefOS stock (ChefStock)
   The ONE place that knows the rules for ingredient stock.
   The POS deducts through it, the Stock page edits through it,
   and every page's sidebar badge reads from it.

   Item shape:
     { id, name, category, unit, currentStock, minStock,
       supplier, cost, notes, lastUpdated, history: [...] }
   "id" doubles as the ingredient key used in menuItems recipes
   (e.g. "beef_patty"), so recipes and stock always line up.

   Needs: ChefStorage, ChefUtils. Optional globals used for the
   first-time setup only: menuItems, DEFAULT_INVENTORY.
============================================================= */

const ChefStock = (() => {
  'use strict';

  const { shortOrderId } = ChefUtils;

  const CATEGORIES = Object.freeze([
    { id: 'ingredients', label: 'Ingredients' },
    { id: 'breakfast',   label: 'Breakfast' },
    { id: 'main',        label: 'Main Course' },
    { id: 'salads',      label: 'Salads' },
    { id: 'desserts',    label: 'Desserts' },
    { id: 'beverages',   label: 'Beverages' },
    { id: 'dairy',       label: 'Dairy' },
    { id: 'produce',     label: 'Produce' },
    { id: 'meat',        label: 'Meat & Poultry' },
    { id: 'seafood',     label: 'Seafood' }
  ]);

  const UNITS = Object.freeze(['kg', 'g', 'lbs', 'oz', 'L', 'ml', 'pcs', 'box', 'bottle', 'can']);

  const DEFAULT_LEVEL = 20;        // stock for a menu ingredient that has no starting value
  const HISTORY_LIMIT = 100;       // newest entries kept per item

  // Starting category for each ingredient key (anything else becomes "ingredients").
  const CATEGORY_BY_KEY = Object.freeze({
    milk: 'dairy', butter: 'dairy', cheese: 'dairy', cream: 'dairy', cream_cheese: 'dairy',
    mascarpone: 'dairy', yogurt: 'dairy', feta: 'dairy', mozzarella: 'dairy', parmesan: 'dairy', eggs: 'breakfast',
    bacon: 'meat', ham: 'meat', beef: 'meat', beef_patty: 'meat', chicken: 'meat', ribeye: 'meat', ribs: 'meat',
    salmon: 'seafood', fish: 'seafood',
    avocado: 'produce', tomato: 'produce', vegetables: 'produce', lettuce: 'produce', lemon: 'produce',
    potato: 'produce', carrots: 'produce', berries: 'produce', apples: 'produce', oranges: 'produce',
    basil: 'produce', olives: 'produce',
    coffee: 'beverages', tea: 'beverages', cola: 'beverages', water: 'beverages', ice: 'beverages',
    chocolate: 'desserts', ice_cream: 'desserts', graham_cracker: 'desserts', ladyfingers: 'desserts', pastry: 'desserts'
  });

  /* ---------- small helpers ---------- */

  const nowIso = () => new Date().toISOString();
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const toNumber = (v, fallback = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : fallback);
  const isCategory = (id) => CATEGORIES.some((c) => c.id === id);

  /** "Beef Patty!" -> "beef_patty" */
  function slugify(name) {
    return String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  }

  /** "beef_patty" -> "Beef Patty" */
  function titleCase(key) {
    return String(key).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }

  const fail = (error) => ({ ok: false, error });

  function pushHistory(item, entry) {
    item.history = [...(item.history || []), { date: nowIso(), ...entry }].slice(-HISTORY_LIMIT);
  }

  /** Tell other code on this page (e.g. the sidebar badge) that stock changed. */
  function commit(items) {
    const ok = ChefStorage.saveStock(items);
    if (ok) window.dispatchEvent(new CustomEvent('chefos:stock-changed'));
    return ok;
  }

  /* ---------- first-time setup / migration ---------- */

  function seedItem(key, stock) {
    return {
      id: key,
      name: titleCase(key),
      category: CATEGORY_BY_KEY[key] || 'ingredients',
      unit: 'pcs',
      currentStock: stock,
      minStock: Math.max(1, Math.round(stock * 0.25)),
      supplier: '',
      cost: 0,
      notes: '',
      lastUpdated: nowIso(),
      history: []
    };
  }

  function convertLegacyItem(old, usedIds) {
    let id = slugify(old.name) || 'item';
    for (let n = 2; usedIds.has(id); n += 1) id = `${slugify(old.name) || 'item'}_${n}`;
    usedIds.add(id);

    return {
      id,
      name: String(old.name || titleCase(id)),
      category: isCategory(old.category) ? old.category : 'ingredients',
      unit: UNITS.includes(old.unit) ? old.unit : 'pcs',
      currentStock: toNumber(old.currentStock),
      minStock: toNumber(old.minStock),
      supplier: String(old.supplier || ''),
      cost: toNumber(old.cost),
      notes: String(old.notes || ''),
      lastUpdated: old.lastUpdated || nowIso(),
      history: Array.isArray(old.history) ? old.history.slice(-HISTORY_LIMIT) : []
    };
  }

  function menuIngredientKeys() {
    if (typeof menuItems === 'undefined') return [];
    return menuItems.flatMap((dish) => Object.keys(dish.ingredients || {}));
  }

  /** Builds the starting list from old data (if any) plus the menu's recipes. */
  function buildInitialStock() {
    const legacy = ChefStorage.getLegacyStock();
    const levels = {
      ...(typeof DEFAULT_INVENTORY !== 'undefined' ? DEFAULT_INVENTORY : {}),
      ...(legacy.map || {})
    };

    const usedIds = new Set();
    const items = (legacy.detailed || []).map((old) => convertLegacyItem(old, usedIds));

    [...new Set([...menuIngredientKeys(), ...Object.keys(levels)])].forEach((key) => {
      if (!usedIds.has(key)) {
        usedIds.add(key);
        items.push(seedItem(key, toNumber(levels[key], DEFAULT_LEVEL)));
      }
    });
    return items;
  }

  /** All stock items. Creates the list on first use. */
  function load() {
    const existing = ChefStorage.getStock();
    if (existing) return existing;

    // A page that has neither the menu nor the defaults cannot set things up properly.
    // Wait for one that does (POS or Stock page) rather than saving an empty list.
    if (typeof menuItems === 'undefined' && typeof DEFAULT_INVENTORY === 'undefined') return [];

    const items = buildInitialStock();
    if (ChefStorage.saveStock(items)) ChefStorage.clearLegacyStock();   // never delete the old data unless the new copy is saved
    return items;
  }

  /* ---------- reading ---------- */

  /** 'out' | 'low' | 'good' */
  function getStatus(item) {
    if (item.currentStock <= 0) return 'out';
    if (item.currentStock <= item.minStock) return 'low';
    return 'good';
  }

  /** { ingredientKey: unitsInStock } for fast checks on the POS. */
  function getLevels() {
    return Object.fromEntries(load().map((item) => [item.id, item.currentStock]));
  }

  function countAlerts() {
    const counts = { low: 0, out: 0 };
    load().forEach((item) => {
      const status = getStatus(item);
      if (status !== 'good') counts[status] += 1;
    });
    return counts;
  }

  /** Names of menu dishes that use this ingredient. */
  function getUsedBy(id) {
    if (typeof menuItems === 'undefined') return [];
    return menuItems.filter((dish) => id in (dish.ingredients || {})).map((dish) => dish.name);
  }

  /* ---------- editing ---------- */

  function cleanFields(data) {
    return {
      category: isCategory(data.category) ? data.category : 'ingredients',
      unit: UNITS.includes(data.unit) ? data.unit : 'pcs',
      currentStock: round2(Math.max(0, toNumber(data.currentStock))),
      minStock: round2(Math.max(0, toNumber(data.minStock))),
      supplier: String(data.supplier ?? '').trim(),
      cost: round2(Math.max(0, toNumber(data.cost))),
      notes: String(data.notes ?? '').trim()
    };
  }

  function addItem(data) {
    const name = String(data.name ?? '').trim();
    const id = slugify(name);
    if (!id) return fail('Please enter an item name.');

    const items = load();
    if (items.some((item) => item.id === id)) return fail(`"${name}" already exists in stock.`);

    const item = { id, name, ...cleanFields(data), lastUpdated: nowIso(), history: [] };
    pushHistory(item, { action: 'created', quantity: item.currentStock, oldStock: 0, newStock: item.currentStock, notes: 'Item created' });

    items.push(item);
    return commit(items) ? { ok: true, item } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function updateItem(id, data) {
    const items = load();
    const item = items.find((i) => i.id === id);
    if (!item) return fail('That item no longer exists.');

    const name = String(data.name ?? '').trim();
    if (!name) return fail('Please enter an item name.');
    const clash = slugify(name);
    if (clash !== id && items.some((i) => i.id === clash)) return fail(`"${name}" already exists in stock.`);

    const oldStock = item.currentStock;
    Object.assign(item, { name }, cleanFields(data), { lastUpdated: nowIso() });

    if (item.currentStock !== oldStock) {
      pushHistory(item, { action: 'adjustment', quantity: round2(item.currentStock - oldStock), oldStock, newStock: item.currentStock, notes: 'Edited manually' });
    }
    return commit(items) ? { ok: true, item } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function removeItem(id) {
    const items = load();
    if (!items.some((i) => i.id === id)) return fail('That item no longer exists.');
    return commit(items.filter((i) => i.id !== id)) ? { ok: true } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function restock(id, quantity, notes = '') {
    const qty = toNumber(quantity, NaN);
    if (!(qty > 0)) return fail('Enter a quantity greater than zero.');

    const items = load();
    const item = items.find((i) => i.id === id);
    if (!item) return fail('That item no longer exists.');

    const oldStock = item.currentStock;
    item.currentStock = round2(oldStock + qty);
    item.lastUpdated = nowIso();
    pushHistory(item, { action: 'restock', quantity: qty, oldStock, newStock: item.currentStock, notes: String(notes).trim() });

    return commit(items) ? { ok: true, item } : fail('Could not save. Browser storage may be full or blocked.');
  }

  /**
   * Takes an order's ingredients out of stock (called once, when the POS places the order).
   * Returns { ok, alerts } where alerts lists items that just became low or out.
   */
  function deductForOrder(order, menu = typeof menuItems !== 'undefined' ? menuItems : []) {
    const usage = {};
    (order.items || []).forEach((line) => {
      const recipe = menu.find((dish) => dish.id === line.id);
      Object.entries(recipe?.ingredients || {}).forEach(([key, perDish]) => {
        usage[key] = (usage[key] || 0) + perDish * line.qty;
      });
    });

    const items = load();
    const alerts = [];

    Object.entries(usage).forEach(([key, quantity]) => {
      const item = items.find((i) => i.id === key);
      if (!item) {
        console.warn(`[ChefStock] "${key}" is used by a recipe but is not in stock.`);
        return;
      }
      const before = getStatus(item);
      const oldStock = item.currentStock;

      item.currentStock = Math.max(0, round2(oldStock - quantity));
      item.lastUpdated = nowIso();
      pushHistory(item, { action: 'sale_deduction', quantity, oldStock, newStock: item.currentStock, notes: `Order #${shortOrderId(order.id)}` });

      const after = getStatus(item);
      if (after !== 'good' && after !== before) alerts.push({ name: item.name, status: after });
    });

    return { ok: commit(items), alerts };
  }

  return {
    CATEGORIES, UNITS,
    slugify, getStatus, getLevels, countAlerts, getUsedBy,
    load, addItem, updateItem, removeItem, restock, deductForOrder
  };
})();
