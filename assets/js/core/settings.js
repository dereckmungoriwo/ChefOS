/* =============================================================
   ChefOS settings (ChefSettings)
   Defaults and validation for everything saved on the Settings
   page. Anything invalid is dropped, so a bad value (typed by
   hand or inside a restored backup) can never break a page.
   Needs: ChefStorage, ChefUtils
============================================================= */

const ChefSettings = (() => {
  'use strict';

  const DEFAULTS = Object.freeze({
    businessName: '',
    address: '',
    phone: '',
    receiptFooter: 'Thank you for dining with us!',
    currencyCode: 'ZAR',
    defaultMinStock: 5,        // prefilled "minimum stock" for new stock items
    lowStockAlerts: true,      // toast on the POS when an order makes an ingredient low
    kdsSound: true,            // beep on the kitchen screen for new orders
    logo: null,
    lastBackupAt: null
  });

  const TEXT_LIMITS = Object.freeze({ businessName: 60, address: 120, phone: 30, receiptFooter: 120 });
  const LOGO_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  const MAX_LOGO_CHARS = 700000;
  const MAX_MIN_STOCK = 100000;

  /** Keeps only known settings with valid values. */
  function sanitize(input) {
    const source = input && typeof input === 'object' ? input : {};
    const clean = {};

    Object.entries(TEXT_LIMITS).forEach(([key, limit]) => {
      if (typeof source[key] === 'string') clean[key] = source[key].trim().slice(0, limit);
    });

    if (ChefUtils.CURRENCIES.some((c) => c.code === source.currencyCode)) clean.currencyCode = source.currencyCode;

    const min = Number(source.defaultMinStock);
    if (source.defaultMinStock !== '' && source.defaultMinStock !== null && Number.isFinite(min) && min >= 0 && min <= MAX_MIN_STOCK) {
      clean.defaultMinStock = Math.round(min * 100) / 100;
    }

    ['lowStockAlerts', 'kdsSound'].forEach((key) => {
      if (typeof source[key] === 'boolean') clean[key] = source[key];
    });

    if (source.logo === null) clean.logo = null;
    else if (typeof source.logo === 'string' && source.logo.length <= MAX_LOGO_CHARS && LOGO_PATTERN.test(source.logo)) clean.logo = source.logo;

    if (source.lastBackupAt === null) clean.lastBackupAt = null;
    else if (typeof source.lastBackupAt === 'string' && !Number.isNaN(Date.parse(source.lastBackupAt))) clean.lastBackupAt = source.lastBackupAt;

    return clean;
  }

  /** Saved settings with defaults filled in. */
  const get = () => ({ ...DEFAULTS, ...sanitize(ChefStorage.getSettings()) });

  /** Saves the valid parts of `patch`. Returns false if storage failed. */
  const save = (patch) => ChefStorage.saveSettings(sanitize(patch));

  return { DEFAULTS, TEXT_LIMITS, MAX_MIN_STOCK, sanitize, get, save };
})();
