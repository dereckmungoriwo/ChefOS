/* =============================================================
   ChefOS SETTINGS page (settings.html)
   Replaces the old inline script (placeholder cards, alert() and
   confirm() popups, and a backup that left out stock and users).
   Everyone sees: My Account, Appearance, Support.
   Managers also see: profile, currency + stock defaults,
   notifications, staff accounts, backup / restore / clear.
   Needs: ChefSettings, ChefUsers, ChefBackup, ChefBranding,
          ChefAuth, ChefStorage, ChefUtils, ChefToast, ChefModal
============================================================= */

(() => {
  'use strict';

  const { escapeHtml, formatDate, formatTime } = ChefUtils;

  const STALE_BACKUP_DAYS = 7;
  const RELOAD_DELAY_MS = 900;

  const state = { editUsername: null, resetUsername: null, pendingRestore: null };
  let isManager = false;

  document.addEventListener('DOMContentLoaded', init);

  const $ = (id) => document.getElementById(id);
  const roleLabel = (id) => ChefUsers.ROLES.find((r) => r.id === id)?.label || id;

  function init() {
    if (!$('passwordForm')) {
      console.error('[Settings] Required elements are missing from the page.');
      return;
    }

    isManager = ChefAuth.getUser()?.role === 'manager';
    document.querySelectorAll('[data-manager-only]').forEach((el) => { el.hidden = !isManager; });

    renderAccount();
    initAppearance();
    bindAccountEvents();

    if (!isManager) return;

    fillSelects();
    renderBusiness();
    renderRegional();
    renderNotifications();
    renderUsers();
    renderBackupInfo();
    bindManagerEvents();

    // Another tab changed settings or staff, or the sidebar logo buttons were used.
    window.addEventListener('chefos:settings-changed', () => { renderLogo(); renderBackupInfo(); });
    ChefStorage.onChange(['settings'], () => { renderLogo(); renderBackupInfo(); });
    ChefStorage.onChange(['users'], renderUsers);
  }

  /* ---------------------------------------------------------
     Small helpers
  --------------------------------------------------------- */

  function showError(id, message) {
    const el = $(id);
    el.textContent = message;
    el.hidden = message === '';
  }

  function downloadText(text, filename, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Shows a success toast, or an error toast when storage refused the save. Returns `ok`. */
  const saved = (ok, message) => {
    if (ok) ChefToast.show(message);
    else ChefToast.show('Could not save. Browser storage may be full or blocked.', 'error');
    return ok;
  };

  /* ---------------------------------------------------------
     Confirmation dialog (replaces confirm())
     Resolves true only when the person presses the confirm button.
  --------------------------------------------------------- */

  function askConfirm({ title, text, details = [], confirmLabel, typeToConfirm = '', trigger }) {
    const modal = $('confirmModal');
    const okBtn = $('confirmOkBtn');
    const typeGroup = $('confirmTypeGroup');
    const typeInput = $('confirmTypeInput');
    const detailsList = $('confirmDetails');

    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    detailsList.innerHTML = details.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    detailsList.hidden = details.length === 0;

    okBtn.textContent = confirmLabel;
    typeGroup.hidden = typeToConfirm === '';
    typeInput.value = '';
    if (typeToConfirm) $('confirmTypeLabel').textContent = `Type ${typeToConfirm} to confirm`;
    okBtn.disabled = typeToConfirm !== '';

    return new Promise((resolve) => {
      let settled = false;

      const finish = (answer) => {
        if (settled) return;
        settled = true;
        okBtn.removeEventListener('click', onOk);
        typeInput.removeEventListener('input', onType);
        modal.removeEventListener('modal:close', onClose);
        resolve(answer);
      };
      const onOk = () => { finish(true); ChefModal.close(); };
      const onClose = () => finish(false);                  // Cancel, Escape, the X or a click outside
      const onType = () => { okBtn.disabled = typeInput.value.trim().toUpperCase() !== typeToConfirm; };

      okBtn.addEventListener('click', onOk);
      typeInput.addEventListener('input', onType);
      modal.addEventListener('modal:close', onClose);
      ChefModal.open(modal, trigger);
    });
  }

  /* ---------------------------------------------------------
     My account + appearance (everyone)
  --------------------------------------------------------- */

  function renderAccount() {
    const user = ChefAuth.getUser();
    $('accountName').textContent = user?.name || '';
    $('accountUsername').textContent = user?.username || '';
    $('accountRole').textContent = user ? roleLabel(user.role) : '';
  }

  function submitPassword(event) {
    event.preventDefault();
    showError('passwordError', '');

    const current = $('currentPassword').value;
    const next = $('newPassword').value;
    const confirm = $('confirmPassword').value;

    if (!current || !next || !confirm) return showError('passwordError', 'Please fill in all three password boxes.');
    if (next !== confirm) return showError('passwordError', 'The new password and its confirmation do not match.');

    const result = ChefUsers.changeOwnPassword(current, next);
    if (!result.ok) {
      showError('passwordError', result.error);
      return;
    }

    $('passwordForm').reset();
    ChefToast.show('Password changed. Use it next time you sign in.');
  }

  function bindAccountEvents() {
    $('passwordForm').addEventListener('submit', submitPassword);
  }

  /** The page has its own dark-mode switch; it simply drives the sidebar one. */
  function initAppearance() {
    const main = $('themeToggleMain');
    const sync = () => { main.checked = document.body.classList.contains('dark-theme'); };

    sync();
    main.addEventListener('change', () => {
      const sidebarToggle = $('themeToggle');
      if (sidebarToggle) sidebarToggle.click();
    });
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  /* ---------------------------------------------------------
     Managers: profile + logo
  --------------------------------------------------------- */

  function fillSelects() {
    $('currencyCode').innerHTML = ChefUtils.CURRENCIES
      .map((c) => `<option value="${escapeHtml(c.code)}">${escapeHtml(c.label)}</option>`).join('');
    $('userRoleSelect').innerHTML = '<option value="">Select role</option>' + ChefUsers.ROLES
      .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.label)}</option>`).join('');
  }

  function renderLogo() {
    const { logo } = ChefSettings.get();
    $('logoPreview').hidden = !logo;
    if (logo) $('logoPreview').src = logo;
    $('logoPlaceholder').hidden = Boolean(logo);
    $('logoClearBtn').hidden = !logo;
  }

  function renderBusiness() {
    const s = ChefSettings.get();
    $('businessName').value = s.businessName;
    $('businessAddress').value = s.address;
    $('businessPhone').value = s.phone;
    $('receiptFooter').value = s.receiptFooter;
    renderLogo();
  }

  function submitBusiness(event) {
    event.preventDefault();
    showError('businessError', '');

    saved(ChefSettings.save({
      businessName: $('businessName').value,
      address: $('businessAddress').value,
      phone: $('businessPhone').value,
      receiptFooter: $('receiptFooter').value
    }), 'Business profile saved.');
  }

  async function chooseLogo() {
    const input = $('logoFile');
    const file = input.files[0];
    input.value = '';
    if (!file) return;

    const result = await ChefBranding.setLogoFromFile(file);
    ChefToast.show(result.ok ? 'Logo updated.' : result.error, result.ok ? 'success' : 'error');
    renderLogo();
  }

  /* ---------------------------------------------------------
     Managers: currency, stock default, notifications
  --------------------------------------------------------- */

  function renderCurrencyExample() {
    const chosen = ChefUtils.CURRENCIES.find((c) => c.code === $('currencyCode').value) || ChefUtils.CURRENCIES[0];
    $('currencyExample').textContent = `${chosen.symbol}1234.50`;
  }

  function renderRegional() {
    const s = ChefSettings.get();
    $('currencyCode').value = s.currencyCode;
    $('defaultMinStock').value = s.defaultMinStock;
    renderCurrencyExample();
  }

  function submitRegional(event) {
    event.preventDefault();
    showError('regionalError', '');

    const min = Number($('defaultMinStock').value);
    if ($('defaultMinStock').value === '' || !Number.isFinite(min) || min < 0 || min > ChefSettings.MAX_MIN_STOCK) {
      return showError('regionalError', `Enter a minimum stock between 0 and ${ChefSettings.MAX_MIN_STOCK}.`);
    }

    saved(ChefSettings.save({ currencyCode: $('currencyCode').value, defaultMinStock: min }), 'Currency and stock defaults saved.');
  }

  function renderNotifications() {
    const s = ChefSettings.get();
    $('optKdsSound').checked = s.kdsSound;
    $('optLowStock').checked = s.lowStockAlerts;
  }

  /* ---------------------------------------------------------
     Managers: staff accounts
  --------------------------------------------------------- */

  function renderUsers() {
    const me = ChefAuth.getUser()?.username;
    const users = ChefUsers.list();

    $('usersBody').innerHTML = users.map((user) => {
      const isMe = user.username === me;
      const username = escapeHtml(user.username);
      const name = escapeHtml(user.name);
      const toggleLabel = user.active ? 'Deactivate' : 'Activate';

      return `
        <tr>
          <td data-label="Name">${name}${isMe ? '<span class="you-tag">You</span>' : ''}</td>
          <td data-label="Username">${username}</td>
          <td data-label="Role"><span class="role-tag">${escapeHtml(roleLabel(user.role))}</span></td>
          <td data-label="Status"><span class="status-badge ${user.active ? 'user-active' : 'user-inactive'}">${user.active ? 'Active' : 'Deactivated'}</span></td>
          <td data-label="Actions">
            <div class="row-actions">
              <button type="button" class="icon-action act-edit" data-action="edit" data-username="${username}" title="Edit" aria-label="Edit ${name}"><i class="fas fa-user-pen" aria-hidden="true"></i></button>
              <button type="button" class="icon-action act-reset" data-action="reset" data-username="${username}" title="Reset password" aria-label="Reset password for ${name}"><i class="fas fa-key" aria-hidden="true"></i></button>
              <button type="button" class="icon-action act-toggle" data-action="toggle" data-username="${username}" ${isMe ? 'disabled' : ''} title="${isMe ? 'You cannot deactivate yourself' : toggleLabel}" aria-label="${toggleLabel} ${name}"><i class="fas ${user.active ? 'fa-user-slash' : 'fa-user-check'}" aria-hidden="true"></i></button>
              <button type="button" class="icon-action act-delete" data-action="delete" data-username="${username}" ${isMe ? 'disabled' : ''} title="${isMe ? 'You cannot delete yourself' : 'Delete'}" aria-label="Delete ${name}"><i class="fas fa-trash" aria-hidden="true"></i></button>
            </div>
          </td>
        </tr>`;
    }).join('');
  }

  function openUserForm(user, trigger) {
    $('userForm').reset();
    showError('userFormError', '');
    state.editUsername = user ? user.username : null;

    $('userModalTitle').textContent = user ? 'Edit user' : 'Add user';
    $('userUsername').readOnly = Boolean(user);
    $('userPasswordGroup').hidden = Boolean(user);       // passwords change through "Reset password"
    $('usernameHint').hidden = Boolean(user);

    if (user) {
      $('userFullName').value = user.name;
      $('userUsername').value = user.username;
      $('userRoleSelect').value = user.role;
    }
    ChefModal.open($('userModal'), trigger);
  }

  function submitUser(event) {
    event.preventDefault();
    showError('userFormError', '');

    const name = $('userFullName').value;
    const username = $('userUsername').value;
    const role = $('userRoleSelect').value;

    let result;
    if (state.editUsername) {
      result = ChefUsers.updateUser(state.editUsername, { name, role });
    } else {
      const password = $('userPassword').value;
      if (password !== $('userPasswordConfirm').value) return showError('userFormError', 'The two passwords do not match.');
      result = ChefUsers.addUser({ name, username, role, password });
    }

    if (!result.ok) return showError('userFormError', result.error);

    ChefModal.close();
    ChefToast.show(`${result.user.name} ${state.editUsername ? 'updated' : 'added'}.`);
    renderUsers();
    renderAccount();   // in case the person edited their own name or role
  }

  function openReset(user, trigger) {
    $('resetForm').reset();
    showError('resetError', '');
    state.resetUsername = user.username;
    $('resetUserName').textContent = user.name;
    ChefModal.open($('resetModal'), trigger);
  }

  function submitReset(event) {
    event.preventDefault();
    showError('resetError', '');

    const next = $('resetPassword').value;
    if (next !== $('resetPasswordConfirm').value) return showError('resetError', 'The two passwords do not match.');

    const result = ChefUsers.resetPassword(state.resetUsername, next);
    if (!result.ok) return showError('resetError', result.error);

    ChefModal.close();
    ChefToast.show('Password reset.');
  }

  function toggleActive(user) {
    const result = ChefUsers.setActive(user.username, !user.active);
    if (!result.ok) return ChefToast.show(result.error, 'error');
    ChefToast.show(`${user.name} ${result.user.active ? 'activated' : 'deactivated'}.`, 'info');
    renderUsers();
  }

  async function deleteUser(user, trigger) {
    const confirmed = await askConfirm({
      title: 'Delete account?',
      text: `${user.name} (${user.username}) will no longer be able to sign in. This cannot be undone. Their past orders are kept.`,
      confirmLabel: 'Delete account',
      trigger
    });
    if (!confirmed) return;

    const result = ChefUsers.removeUser(user.username);
    if (!result.ok) return ChefToast.show(result.error, 'error');
    ChefToast.show(`${user.name} deleted.`, 'info');
    renderUsers();
  }

  function handleUserAction(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const user = ChefUsers.list().find((u) => u.username === button.dataset.username);
    if (!user) {
      ChefToast.show('That account no longer exists.', 'error');
      return renderUsers();
    }

    const actions = { edit: openUserForm, reset: openReset, toggle: toggleActive, delete: deleteUser };
    actions[button.dataset.action]?.(user, button);
  }

  /* ---------------------------------------------------------
     Managers: backup, restore, clear
  --------------------------------------------------------- */

  function renderBackupInfo() {
    const { lastBackupAt } = ChefSettings.get();
    const el = $('lastBackup');
    el.classList.remove('is-warning');

    if (!lastBackupAt) {
      el.textContent = 'No backup has been made yet.';
      el.classList.add('is-warning');
      return;
    }

    const when = new Date(lastBackupAt);
    const days = Math.floor((Date.now() - when.getTime()) / 86400000);
    el.textContent = `Last backup: ${formatDate(when)} ${formatTime(when)}${days >= STALE_BACKUP_DAYS ? ` (${days} days ago)` : ''}`;
    if (days >= STALE_BACKUP_DAYS) el.classList.add('is-warning');
  }

  function makeBackup() {
    try {
      const snapshot = ChefBackup.create();
      downloadText(JSON.stringify(snapshot, null, 2), ChefBackup.fileName(), 'application/json');
      ChefSettings.save({ lastBackupAt: snapshot.exportedAt });
      renderBackupInfo();
      ChefToast.show('Backup downloaded. Keep the file somewhere safe.');
    } catch (err) {
      console.error('[Settings] Backup failed', err);
      ChefToast.show('Backup failed. Please try again.', 'error');
    }
  }

  function readFileText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  }

  async function chooseRestoreFile(event) {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    showError('restoreError', '');
    if (!file) return;

    let validated;
    try {
      validated = ChefBackup.parse(await readFileText(file), file.size);
    } catch (err) {
      return showError('restoreError', 'That file could not be read.');
    }
    if (!validated.ok) return showError('restoreError', validated.error);

    const { summary } = validated;
    const details = [];
    if (summary.exportedAt) details.push(`Backup made on ${formatDate(new Date(summary.exportedAt))} at ${formatTime(new Date(summary.exportedAt))}`);
    if (summary.orders !== null) details.push(`${summary.orders} orders`);
    if (summary.stock !== null) details.push(`${summary.stock} stock items`);
    if (summary.users !== null) details.push(`${summary.users} staff accounts (you may need to sign in again)`);
    if (summary.settings) details.push('Business settings');

    const confirmed = await askConfirm({
      title: 'Restore this backup?',
      text: 'This REPLACES the data listed below. What is on this device now will be lost, so download a backup first if you are unsure.',
      details,
      confirmLabel: 'Replace my data',
      typeToConfirm: 'RESTORE',
      trigger: $('restoreBtn')
    });
    if (!confirmed) return;

    const result = ChefBackup.restore(validated);
    if (!result.ok) return showError('restoreError', result.error);

    ChefToast.show('Backup restored. Reloading...');
    setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
  }

  async function clearData() {
    const confirmed = await askConfirm({
      title: 'Clear orders and reset stock?',
      text: 'This permanently deletes ALL orders and the current cart, and puts every stock item back to its starting amount (your own stock items and history are removed). Settings and staff accounts are kept. A backup is the only way to get this data back.',
      confirmLabel: 'Delete orders and reset stock',
      typeToConfirm: 'DELETE',
      trigger: $('clearBtn')
    });
    if (!confirmed) return;

    ChefBackup.clearOperationalData();
    ChefToast.show('Orders cleared and stock reset. Reloading...', 'info');
    setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
  }

  /* ---------------------------------------------------------
     Event wiring (managers)
  --------------------------------------------------------- */

  function bindManagerEvents() {
    $('businessForm').addEventListener('submit', submitBusiness);
    $('logoChooseBtn').addEventListener('click', () => $('logoFile').click());
    $('logoFile').addEventListener('change', chooseLogo);
    $('logoClearBtn').addEventListener('click', () => {
      ChefBranding.removeLogo();
      renderLogo();
      ChefToast.show('Logo removed.', 'info');
    });

    $('regionalForm').addEventListener('submit', submitRegional);
    $('currencyCode').addEventListener('change', renderCurrencyExample);

    $('optKdsSound').addEventListener('change', (e) => saved(ChefSettings.save({ kdsSound: e.target.checked }), `Kitchen sound ${e.target.checked ? 'on' : 'off'}.`));
    $('optLowStock').addEventListener('change', (e) => saved(ChefSettings.save({ lowStockAlerts: e.target.checked }), `Low-stock alerts ${e.target.checked ? 'on' : 'off'}.`));

    $('addUserBtn').addEventListener('click', () => openUserForm(null, $('addUserBtn')));
    $('usersBody').addEventListener('click', handleUserAction);
    $('userForm').addEventListener('submit', submitUser);
    $('resetForm').addEventListener('submit', submitReset);

    $('backupBtn').addEventListener('click', makeBackup);
    $('restoreBtn').addEventListener('click', () => $('restoreFile').click());
    $('restoreFile').addEventListener('change', chooseRestoreFile);
    $('clearBtn').addEventListener('click', clearData);
  }
})();
