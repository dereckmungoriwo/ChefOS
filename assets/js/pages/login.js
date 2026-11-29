/* =============================================================
   ChefOS LOGIN page (login.html)
   Replaces the old inline script and the unused login.js.
   Needs: ChefAuth, ChefUsers (accounts are stored with hashed passwords)

   DEMO_MODE: lists the demo accounts under the form. Set it to
   false before showing the app to real users.
============================================================= */

(() => {
  'use strict';

  const DEMO_MODE = true;
  const MIN_PASSWORD_LENGTH = 4;

  const BTN_IDLE = '<i class="fas fa-sign-in-alt" aria-hidden="true"></i> Login';
  const BTN_BUSY = '<i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Logging in...';

  const els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    els.form = document.getElementById('loginForm');
    els.username = document.getElementById('username');
    els.password = document.getElementById('password');
    els.toggle = document.getElementById('passwordToggle');
    els.button = document.getElementById('loginBtn');
    els.formError = document.getElementById('formError');

    // Already signed in: go straight to this role's home page.
    const user = ChefAuth.getUser();
    if (user) {
      window.location.replace(ChefAuth.getHomePage(user.role));
      return;
    }

    const year = document.getElementById('year');
    if (year) year.textContent = new Date().getFullYear();

    bindEvents();
    if (DEMO_MODE) renderDemoAccounts();
    els.username.focus();
  }

  /* ---------- validation ---------- */

  function validateUsername() {
    const ok = els.username.value.trim() !== '';
    setFieldError(els.username, ok ? '' : 'Username is required');
    return ok;
  }

  function validatePassword() {
    const value = els.password.value;
    let message = '';
    if (!value) message = 'Password is required';
    else if (value.length < MIN_PASSWORD_LENGTH) message = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
    setFieldError(els.password, message);
    return message === '';
  }

  function setFieldError(input, message) {
    const errorEl = document.getElementById(`${input.id}-error`);
    input.classList.toggle('is-invalid', message !== '');
    input.setAttribute('aria-invalid', String(message !== ''));
    errorEl.textContent = message;
    errorEl.hidden = message === '';
  }

  function showFormError(message) {
    els.formError.textContent = message;
    els.formError.hidden = message === '';
  }

  /* ---------- sign in ---------- */

  function setBusy(busy) {
    els.button.disabled = busy;
    els.button.innerHTML = busy ? BTN_BUSY : BTN_IDLE;
  }

  function handleSubmit(event) {
    event.preventDefault();
    showFormError('');

    // Run both checks so every problem is shown at once.
    const valid = [validateUsername(), validatePassword()].every(Boolean);
    if (!valid) {
      els.form.querySelector('[aria-invalid="true"]')?.focus();
      return;
    }

    setBusy(true);
    const result = ChefUsers.authenticate(els.username.value.trim(), els.password.value);

    if (!result.ok) {
      setBusy(false);
      els.password.value = '';
      showFormError(result.error === 'disabled'
        ? 'This account has been deactivated. Please ask a manager.'
        : 'Incorrect username or password.');
      els.password.focus();
      return;
    }
    const account = result.user;

    if (!ChefAuth.login(account)) {
      setBusy(false);
      showFormError('Could not start your session. Check that browser storage is allowed.');
      return;
    }

    window.location.replace(ChefAuth.getHomePage(account.role));
  }

  /* ---------- password show/hide ---------- */

  function togglePassword() {
    const show = els.password.type === 'password';
    els.password.type = show ? 'text' : 'password';
    els.toggle.setAttribute('aria-pressed', String(show));
    els.toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    els.toggle.firstElementChild.className = show ? 'fas fa-eye-slash' : 'fas fa-eye';
  }

  /* ---------- demo accounts ---------- */

  function renderDemoAccounts() {
    const box = document.getElementById('demoAccounts');
    const list = document.getElementById('demoList');
    if (!box || !list) return;

    // Only accounts that still use their starting password are listed.
    const hints = ChefUsers.getDemoHints();
    hints.forEach((account) => {
      const item = document.createElement('li');

      const label = document.createElement('span');
      label.textContent = `${account.username} / ${account.password} (${account.role})`;

      const useBtn = document.createElement('button');
      useBtn.type = 'button';
      useBtn.className = 'demo-use-btn';
      useBtn.textContent = 'Use';
      useBtn.addEventListener('click', () => {
        els.username.value = account.username;
        els.password.value = account.password;
        setFieldError(els.username, '');
        setFieldError(els.password, '');
        showFormError('');
        els.button.focus();
      });

      item.append(label, useBtn);
      list.appendChild(item);
    });

    box.hidden = hints.length === 0;
  }

  /* ---------- wiring ---------- */

  function bindEvents() {
    els.form.addEventListener('submit', handleSubmit);
    els.toggle.addEventListener('click', togglePassword);

    // Validate when leaving a field, and clear the message as soon as it is fixed.
    els.username.addEventListener('blur', validateUsername);
    els.password.addEventListener('blur', validatePassword);
    els.username.addEventListener('input', () => {
      if (els.username.classList.contains('is-invalid')) validateUsername();
      showFormError('');
    });
    els.password.addEventListener('input', () => {
      if (els.password.classList.contains('is-invalid')) validatePassword();
      showFormError('');
    });
  }
})();
