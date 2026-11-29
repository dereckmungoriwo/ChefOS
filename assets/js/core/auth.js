/* =============================================================
   ChefOS auth + role access
   Load right after storage.js. On a protected page add
   data-auth="required" to <html> and the guard runs at once.
   Later this wraps Django sessions/tokens; the page code stays the same.
============================================================= */

const ChefAuth = (() => {
  'use strict';

  const SESSION_MS = 12 * 60 * 60 * 1000; // sign-in lasts 12 hours

  const ROLE_HOME = Object.freeze({
    manager: 'index.html',
    cashier: 'index.html',
    chef: 'kds.html'
  });

  // Which roles may open which page. Pages not listed are open.
  const PAGE_ACCESS = Object.freeze({
    'index.html':     ['manager', 'cashier'],
    'orders.html':    ['manager', 'cashier'],
    'kds.html':       ['manager', 'chef'],
    'inventory.html': ['manager'],
    'reports.html':   ['manager'],
    'settings.html':  ['manager', 'cashier', 'chef']   // everyone: change own password; managers get the rest
  });

  const LOGIN_PAGE = 'login.html';

  function currentPage() {
    return window.location.pathname.split('/').pop() || 'index.html';
  }

  /**
   * The signed-in user, or null when signed out, expired, or the account was
   * deactivated or deleted. Name and role always come from the current account
   * list, so a role change by a manager applies straight away.
   */
  function getUser() {
    const user = ChefStorage.getUser();
    if (!user || !user.role) return null;

    const age = Date.now() - new Date(user.loginTime).getTime();
    if (!(age < SESSION_MS)) {
      ChefStorage.clearUser();
      return null;
    }

    const accounts = ChefStorage.getUsers();
    if (!accounts) return user;                       // account list not created yet (first run)

    const account = accounts.find((u) => u.username === user.username);
    if (!account || account.active === false) {
      ChefStorage.clearUser();
      return null;
    }
    return { ...user, name: account.name, role: account.role };
  }

  function canAccess(role, page) {
    const allowed = PAGE_ACCESS[page];
    return !allowed || allowed.includes(role);
  }

  const getHomePage = (role) => ROLE_HOME[role] || LOGIN_PAGE;

  /** Where this user should be sent from `page`, or null if they may stay. */
  function getRedirectTarget(user, page) {
    if (!user) return LOGIN_PAGE;
    return canAccess(user.role, page) ? null : getHomePage(user.role);
  }

  function login(user) {
    return ChefStorage.saveUser({
      username: user.username,
      name: user.name,
      role: user.role,
      loginTime: new Date().toISOString(),
      sessionId: window.crypto?.randomUUID ? crypto.randomUUID() : String(Date.now())
    });
  }

  const logout = () => ChefStorage.clearUser();

  function guard() {
    const target = getRedirectTarget(getUser(), currentPage());
    if (target) {
      document.documentElement.style.visibility = 'hidden'; // no flash of the page
      window.location.replace(target);
    }
    return target;
  }

  if (document.documentElement.dataset.auth === 'required') guard();

  return { getUser, canAccess, getHomePage, getRedirectTarget, login, logout, guard, currentPage };
})();
