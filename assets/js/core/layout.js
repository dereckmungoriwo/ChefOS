/* =============================================================
   ChefOS shared layout behaviour (every page with the sidebar)
   - Slide-in menu on tablets and phones
   - Dark / light theme
   - Live clock
   - Signed-in user in the top bar, role-based sidebar links and logout
   - Logo + business name in the sidebar (upload / remove, via core/branding.js)
   Each part quietly skips itself if its elements are not on the page.
============================================================= */

(() => {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    if (typeof ChefShell !== 'undefined') ChefShell.mount(); // sidebar + top bar first; the rest needs them
    initDrawer();
    initTheme();
    initClock();
    initUser();
    initBranding();
    initStockBadge();
    initCurrencyLabels();
  });

  /* ---------- slide-in menu (tablets and phones) ---------- */

  const DRAWER_MAX_WIDTH = 1024;   // keep in step with the breakpoint in global.css

  function initDrawer() {
    const toggle = document.getElementById('menuToggle');
    const sidebar = document.getElementById('sidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    if (!toggle || !sidebar || !backdrop) return;

    const isOpen = () => document.body.classList.contains('sidebar-open');

    function setOpen(open, { restoreFocus = true } = {}) {
      document.body.classList.toggle('sidebar-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) sidebar.querySelector('.nav-links a')?.focus();
      else if (restoreFocus) toggle.focus();
    }

    toggle.addEventListener('click', () => setOpen(!isOpen()));
    backdrop.addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isOpen()) setOpen(false);
    });
    sidebar.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false, { restoreFocus: false });   // leaving the page, or at least the menu
    });
    window.addEventListener('resize', () => {
      if (isOpen() && window.innerWidth > DRAWER_MAX_WIDTH) setOpen(false, { restoreFocus: false });
    });
  }

  /* ---------- theme ---------- */

  function initTheme() {
    const toggle = document.getElementById('themeToggle');
    const isDark = ChefStorage.getTheme() === 'dark';

    document.body.classList.toggle('dark-theme', isDark);
    if (!toggle) return;

    toggle.checked = isDark;
    toggle.addEventListener('change', () => {
      document.body.classList.toggle('dark-theme', toggle.checked);
      ChefStorage.saveTheme(toggle.checked ? 'dark' : 'light');
    });
  }

  /* ---------- clock ---------- */

  function initClock() {
    const clock = document.getElementById('clockText');
    if (!clock) return;

    const formatter = new Intl.DateTimeFormat('en-ZA', {
      weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });

    const tick = () => {
      const now = new Date();
      clock.textContent = formatter.format(now);
      clock.setAttribute('datetime', now.toISOString());
    };

    tick();
    setInterval(tick, 1000);
  }

  /* ---------- signed-in user ---------- */

  function initUser() {
    const user = ChefAuth.getUser();
    const nameEl = document.getElementById('userName');
    const roleEl = document.getElementById('userRole');
    const avatarEl = document.getElementById('userAvatar');

    const name = user?.name || user?.username || 'Guest';
    const role = user?.role || 'Not signed in';

    if (nameEl) nameEl.textContent = name;
    if (roleEl) roleEl.textContent = role.charAt(0).toUpperCase() + role.slice(1);
    if (avatarEl) avatarEl.textContent = ChefUtils.getInitials(name);

    // Hide sidebar links this role cannot open.
    if (user) {
      document.querySelectorAll('.nav-links a[href]').forEach((link) => {
        const page = link.getAttribute('href');
        if (!ChefAuth.canAccess(user.role, page)) link.closest('li')?.setAttribute('hidden', '');
      });
      document.querySelectorAll('.nav-section').forEach((section) => {
        if (!section.querySelector('.nav-links li:not([hidden])')) section.hidden = true;
      });
    }

    // Logout ends the session before going back to the login page.
    document.querySelectorAll('.logout-btn').forEach((btn) => {
      btn.addEventListener('click', () => ChefAuth.logout());
    });
  }

  /* ---------- low-stock badge on the Stock link ---------- */

  function initStockBadge() {
    if (typeof ChefStock === 'undefined') return;
    const link = document.querySelector('.nav-links a[href="inventory.html"]');
    if (!link || link.closest('li').hidden) return;

    const badge = document.createElement('span');
    badge.className = 'nav-badge';
    badge.hidden = true;
    link.appendChild(badge);

    const update = () => {
      const { low, out } = ChefStock.countAlerts();
      const total = low + out;
      badge.hidden = total === 0;
      badge.textContent = total;
      link.setAttribute('aria-label', total ? `ChefOS Stock, ${total} items need restocking` : 'ChefOS Stock');
    };

    update();
    ChefStorage.onChange(['stock'], update);               // other tabs
    window.addEventListener('chefos:stock-changed', update); // this tab
  }

  /* ---------- logo + business name ---------- */

  function initBranding() {
    const els = {
      logo: document.getElementById('brandLogo'),
      icon: document.getElementById('brandIcon'),
      name: document.getElementById('brandName'),
      actions: document.getElementById('brandActions'),
      uploadBtn: document.getElementById('logoUploadBtn'),
      removeBtn: document.getElementById('logoRemoveBtn'),
      input: document.getElementById('logoInput')
    };
    if (!els.logo || !els.name) return;

    function render() {
      const { logo, businessName } = ChefSettings.get();
      els.logo.hidden = !logo;
      if (logo) els.logo.src = logo;
      if (els.icon) els.icon.hidden = Boolean(logo);
      if (els.removeBtn) els.removeBtn.hidden = !logo;
      els.name.textContent = businessName || 'ChefOS POS';
    }

    render();
    ChefStorage.onChange(['settings'], render);                 // changed in another tab
    window.addEventListener('chefos:settings-changed', render); // changed on this page

    // Only managers can change the logo (the full controls are on the Settings page too).
    const canEdit = ChefAuth.getUser()?.role === 'manager';
    if (!els.actions || !canEdit) return;
    els.actions.hidden = false;

    els.uploadBtn.addEventListener('click', () => els.input.click());

    els.input.addEventListener('change', async () => {
      const file = els.input.files[0];
      els.input.value = ''; // lets the same file be picked again later
      if (!file) return;

      const result = await ChefBranding.setLogoFromFile(file);
      ChefToast.show(result.ok ? 'Logo updated.' : result.error, result.ok ? 'success' : 'error');
    });

    els.removeBtn.addEventListener('click', () => {
      ChefBranding.removeLogo();
      ChefToast.show('Logo removed.', 'info');
    });
  }

  /* ---------- currency symbol inside labels, e.g. "Cost per Unit (<span data-currency-symbol>)" ---------- */

  function initCurrencyLabels() {
    const update = () => {
      const { symbol } = ChefUtils.getCurrency();
      document.querySelectorAll('[data-currency-symbol]').forEach((el) => { el.textContent = symbol; });
    };
    update();
    window.addEventListener('chefos:settings-changed', update);
    ChefStorage.onChange(['settings'], update);
  }
})();
