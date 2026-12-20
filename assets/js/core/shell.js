/* =============================================================
   ChefOS page shell: ONE place for the sidebar and top bar.
   A page only needs:
     <aside class="sidebar" id="sidebar"></aside>
     <header class="top-bar" id="topbar"
             data-title="Page title" data-motto="Short tagline"></header>
   layout.js calls ChefShell.mount() before wiring theme/clock/user/logo.
============================================================= */

const ChefShell = (() => {
  'use strict';

  const NAV = [
    { heading: 'Menu', links: [
      { href: 'index.html',  icon: 'fa-cash-register', label: 'POS' },
      { href: 'orders.html', icon: 'fa-list',          label: 'Orders' },
      { href: 'kds.html',    icon: 'fa-fire-burner',   label: 'ChefOS Line' }
    ] },
    { heading: 'Management', links: [
      { href: 'inventory.html', icon: 'fa-boxes',     label: 'ChefOS Stock' },
      { href: 'reports.html',   icon: 'fa-chart-bar', label: 'ChefOS Insights' },
      { href: 'settings.html',  icon: 'fa-cog',       label: 'Settings' }
    ] }
  ];

  const SUPPORT = {
    email: 'dereck.mungoriwo@outlook.com',
    whatsappUrl: 'https://wa.me/27717184048',
    whatsappLabel: '+27 71 718 4048'
  };

  // All values above are fixed constants in this file, never user data.
  function sidebarHtml() {
    const sections = NAV.map((section) => `
      <div class="nav-section">
        <h2>${section.heading}</h2>
        <ul class="nav-links">
          ${section.links.map((l) => `<li><a href="${l.href}"><i class="fas ${l.icon}" aria-hidden="true"></i> ${l.label}</a></li>`).join('')}
        </ul>
      </div>`).join('');

    return `
      <div class="sidebar-header">
        <div class="brand">
          <img id="brandLogo" class="brand-logo" alt="Restaurant logo" hidden />
          <i id="brandIcon" class="fas fa-utensils brand-icon" aria-hidden="true"></i>
          <span id="brandName" class="brand-name">ChefOS POS</span>
        </div>
        <div class="brand-actions" id="brandActions" hidden>
          <button type="button" id="logoUploadBtn" class="icon-btn" title="Upload logo" aria-label="Upload logo">
            <i class="fas fa-camera" aria-hidden="true"></i>
          </button>
          <button type="button" id="logoRemoveBtn" class="icon-btn" title="Remove logo" aria-label="Remove logo" hidden>
            <i class="fas fa-trash" aria-hidden="true"></i>
          </button>
          <input type="file" id="logoInput" accept="image/png,image/jpeg,image/webp" hidden />
        </div>
      </div>

      <nav class="sidebar-nav" aria-label="Primary">${sections}</nav>

      <div class="sidebar-panel">
        <div class="theme-toggle">
          <span id="themeLabel"><i class="fas fa-moon" aria-hidden="true"></i> Dark Mode</span>
          <label class="toggle-switch">
            <input type="checkbox" id="themeToggle" aria-labelledby="themeLabel" />
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>

      <div class="sidebar-panel help-center">
        <h2><i class="fas fa-life-ring" aria-hidden="true"></i> Help Center</h2>
        <div class="contact-info">
          <a href="mailto:${SUPPORT.email}"><i class="fas fa-envelope" aria-hidden="true"></i> ${SUPPORT.email}</a>
          <a href="${SUPPORT.whatsappUrl}" target="_blank" rel="noopener noreferrer"><i class="fab fa-whatsapp" aria-hidden="true"></i> ${SUPPORT.whatsappLabel}</a>
          <div><i class="fas fa-clock" aria-hidden="true"></i> 24/7 Support</div>
        </div>
      </div>

      <a href="login.html" class="logout-btn"><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Logout</a>`;
  }

  function topbarHtml() {
    return `
      <button type="button" class="menu-toggle" id="menuToggle" aria-label="Open menu" aria-expanded="false" aria-controls="sidebar">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
          <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>
        </svg>
      </button>
      <div class="header-left">
        <h1 class="app-title" id="pageTitle"></h1>
        <p class="header-motto" id="pageMotto"></p>
      </div>
      <div class="header-center">
        <div class="time-display">
          <svg class="clock-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none"/>
            <path d="M12 7v6l4 2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <time id="clockText">Loading time...</time>
        </div>
      </div>
      <div class="header-right">
        <div class="user-info">
          <div class="user-avatar" id="userAvatar" aria-hidden="true">?</div>
          <div class="user-meta">
            <div class="user-name" id="userName">Guest</div>
            <div class="user-role" id="userRole">Not signed in</div>
          </div>
        </div>
      </div>`;
  }

  function mount() {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) {
      sidebar.innerHTML = sidebarHtml();
      const page = ChefAuth.currentPage();
      sidebar.querySelectorAll('.nav-links a').forEach((link) => {
        const isHere = link.getAttribute('href') === page;
        link.classList.toggle('active', isHere);
        if (isHere) link.setAttribute('aria-current', 'page');
      });
    }

    // Dark backdrop behind the slide-in menu on tablets and phones (see global.css).
    if (sidebar && !document.getElementById('sidebarBackdrop')) {
      const backdrop = document.createElement('div');
      backdrop.className = 'sidebar-backdrop';
      backdrop.id = 'sidebarBackdrop';
      sidebar.parentNode.insertBefore(backdrop, sidebar.nextSibling);
    }

    const topbar = document.getElementById('topbar');
    if (topbar) {
      topbar.innerHTML = topbarHtml();
      document.getElementById('pageTitle').textContent = topbar.dataset.title || 'ChefOS';
      document.getElementById('pageMotto').textContent = topbar.dataset.motto || '';
    }
  }

  return { mount };
})();
