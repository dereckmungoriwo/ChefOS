/* =============================================================
   ChefOS staff accounts (ChefUsers)
   Sign-in checks, password changes and user management rules.
   Passwords are never stored in plain text (see core/crypto.js).

   Prototype note: these checks run in the browser, so they stop
   honest mistakes but not a determined person with access to the
   device. Django will enforce the same rules on the server.
   Needs: ChefStorage, ChefCrypto, ChefAuth
============================================================= */

const ChefUsers = (() => {
  'use strict';

  const ROLES = Object.freeze([
    { id: 'manager', label: 'Manager' },
    { id: 'cashier', label: 'Cashier' },
    { id: 'chef',    label: 'Chef' }
  ]);

  const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,29}$/;
  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 128;
  const MAX_NAME_LENGTH = 60;

  const nowIso = () => new Date().toISOString();
  const fail = (error) => ({ ok: false, error });
  const publicView = ({ passwordHash, ...rest }) => rest;       // never hand the hash to the screen
  const findUser = (users, username) => users.find((u) => u.username === String(username ?? '').trim().toLowerCase());
  const isRole = (role) => ROLES.some((r) => r.id === role);
  const activeManagers = (users) => users.filter((u) => u.active && u.role === 'manager');

  let dummyHash = null;   // lets "unknown user" take as long as "wrong password"

  /** A short message describing why the password is too weak, or '' if it is fine. */
  function passwordProblem(password) {
    const text = String(password ?? '');
    if (text.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
    if (text.length > MAX_PASSWORD_LENGTH) return `Password must be at most ${MAX_PASSWORD_LENGTH} characters.`;
    if (!/[A-Za-z]/.test(text) || !/\d/.test(text)) return 'Password needs at least one letter and one number.';
    return '';
  }

  /** All accounts. Creates the starting accounts from DEMO_USERS the first time. */
  function load() {
    const existing = ChefStorage.getUsers();
    if (existing) return existing;
    if (typeof DEMO_USERS === 'undefined') return [];

    const users = DEMO_USERS.map((demo) => ({
      username: demo.username,
      name: demo.name,
      role: demo.role,
      active: true,
      createdAt: nowIso(),
      passwordChangedAt: null,
      passwordHash: ChefCrypto.hashPassword(demo.password)
    }));
    ChefStorage.saveUsers(users);
    return users;
  }

  const list = () => load().map(publicView);

  function requireManager() {
    return ChefAuth.getUser()?.role === 'manager' ? null : fail('Only managers can do that.');
  }

  /* ---------- signing in ---------- */

  /** { ok: true, user } or { ok: false, error: 'invalid' | 'disabled' } */
  function authenticate(username, password) {
    const user = findUser(load(), username);
    if (!user && !dummyHash) dummyHash = ChefCrypto.hashPassword('not-a-real-user');

    const passwordOk = ChefCrypto.verifyPassword(String(password ?? ''), user ? user.passwordHash : dummyHash);
    if (!user || !passwordOk) return { ok: false, error: 'invalid' };
    if (!user.active) return { ok: false, error: 'disabled' };
    return { ok: true, user: publicView(user) };
  }

  /** Demo accounts whose password has NOT been changed yet (shown on the login page while testing). */
  function getDemoHints() {
    if (typeof DEMO_USERS === 'undefined') return [];
    const users = load();
    return DEMO_USERS.filter((demo) => {
      const user = findUser(users, demo.username);
      return user && user.active && ChefCrypto.verifyPassword(demo.password, user.passwordHash);
    }).map(({ username, password, role }) => ({ username, password, role }));
  }

  /* ---------- my own password ---------- */

  function changeOwnPassword(current, next) {
    const actor = ChefAuth.getUser();
    if (!actor) return fail('You are not signed in.');

    const users = load();
    const user = findUser(users, actor.username);
    if (!user) return fail('Your account could not be found.');

    if (!ChefCrypto.verifyPassword(String(current ?? ''), user.passwordHash)) return fail('Your current password is not correct.');
    const problem = passwordProblem(next);
    if (problem) return fail(problem);
    if (current === next) return fail('The new password must be different from your current one.');

    user.passwordHash = ChefCrypto.hashPassword(next);
    user.passwordChangedAt = nowIso();
    return ChefStorage.saveUsers(users) ? { ok: true } : fail('Could not save. Browser storage may be full or blocked.');
  }

  /* ---------- managing other accounts (managers only) ---------- */

  function addUser({ name, username, role, password }) {
    const denied = requireManager();
    if (denied) return denied;

    const cleanName = String(name ?? '').trim();
    const cleanUsername = String(username ?? '').trim().toLowerCase();
    if (!cleanName) return fail('Please enter the person\'s name.');
    if (cleanName.length > MAX_NAME_LENGTH) return fail(`Name must be at most ${MAX_NAME_LENGTH} characters.`);
    if (!USERNAME_PATTERN.test(cleanUsername)) return fail('Username must be 3 to 30 characters: letters, numbers, dot, dash or underscore.');
    if (!isRole(role)) return fail('Please choose a role.');
    const problem = passwordProblem(password);
    if (problem) return fail(problem);

    const users = load();
    if (findUser(users, cleanUsername)) return fail(`The username "${cleanUsername}" is already taken.`);

    const user = {
      username: cleanUsername, name: cleanName, role, active: true,
      createdAt: nowIso(), passwordChangedAt: nowIso(), passwordHash: ChefCrypto.hashPassword(password)
    };
    users.push(user);
    return ChefStorage.saveUsers(users) ? { ok: true, user: publicView(user) } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function updateUser(username, { name, role }) {
    const denied = requireManager();
    if (denied) return denied;

    const users = load();
    const user = findUser(users, username);
    if (!user) return fail('That account no longer exists.');

    const cleanName = String(name ?? '').trim();
    if (!cleanName) return fail('Please enter the person\'s name.');
    if (cleanName.length > MAX_NAME_LENGTH) return fail(`Name must be at most ${MAX_NAME_LENGTH} characters.`);
    if (!isRole(role)) return fail('Please choose a role.');

    if (user.role === 'manager' && role !== 'manager' && user.active && activeManagers(users).length <= 1) {
      return fail('There must always be at least one active manager.');
    }

    user.name = cleanName;
    user.role = role;
    return ChefStorage.saveUsers(users) ? { ok: true, user: publicView(user) } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function resetPassword(username, next) {
    const denied = requireManager();
    if (denied) return denied;

    const users = load();
    const user = findUser(users, username);
    if (!user) return fail('That account no longer exists.');
    const problem = passwordProblem(next);
    if (problem) return fail(problem);

    user.passwordHash = ChefCrypto.hashPassword(next);
    user.passwordChangedAt = nowIso();
    return ChefStorage.saveUsers(users) ? { ok: true } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function setActive(username, active) {
    const denied = requireManager();
    if (denied) return denied;

    const users = load();
    const user = findUser(users, username);
    if (!user) return fail('That account no longer exists.');
    if (!active && user.username === ChefAuth.getUser()?.username) return fail('You cannot deactivate your own account.');
    if (!active && user.role === 'manager' && user.active && activeManagers(users).length <= 1) {
      return fail('There must always be at least one active manager.');
    }

    user.active = Boolean(active);
    return ChefStorage.saveUsers(users) ? { ok: true, user: publicView(user) } : fail('Could not save. Browser storage may be full or blocked.');
  }

  function removeUser(username) {
    const denied = requireManager();
    if (denied) return denied;

    const users = load();
    const user = findUser(users, username);
    if (!user) return fail('That account no longer exists.');
    if (user.username === ChefAuth.getUser()?.username) return fail('You cannot delete your own account.');
    if (user.role === 'manager' && user.active && activeManagers(users).length <= 1) {
      return fail('There must always be at least one active manager.');
    }

    return ChefStorage.saveUsers(users.filter((u) => u !== user)) ? { ok: true } : fail('Could not save. Browser storage may be full or blocked.');
  }

  return {
    ROLES, USERNAME_PATTERN, MIN_PASSWORD_LENGTH,
    passwordProblem, load, list, authenticate, getDemoHints,
    changeOwnPassword, addUser, updateUser, resetPassword, setActive, removeUser
  };
})();
