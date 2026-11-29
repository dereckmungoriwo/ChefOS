/* =============================================================
   ChefOS KITCHEN DISPLAY (kds.html)
   Replaces the old kitchen.js.
   Flow: pending -> preparing -> ready -> completed
   Needs: ChefStorage, ChefUtils, ChefToast
============================================================= */

(() => {
  'use strict';

  const { escapeHtml, shortOrderId, getOrderStatus, getOrderDate, minutesSince } = ChefUtils;

  const WARN_AFTER_MIN = 10;     // card gets a yellow outline
  const LATE_AFTER_MIN = 20;     // card gets a red outline
  const TIMER_REFRESH_MS = 30000;

  const COLUMNS = ['pending', 'preparing', 'ready'];

  // What the main button does in each column, and where "back" goes.
  const FLOW = {
    pending:   { next: 'preparing', label: 'Start Preparing', icon: 'fa-play',      done: 'started',    btn: 'btn-start' },
    preparing: { next: 'ready',     label: 'Mark Ready',      icon: 'fa-check',     done: 'is ready',   btn: 'btn-primary', prev: 'pending',   backLabel: 'Back to New' },
    ready:     { next: 'completed', label: 'Complete Order',  icon: 'fa-thumbs-up', done: 'completed',  btn: 'btn-success', prev: 'preparing', backLabel: 'Back to Preparing' }
  };

  const EMPTY_TEXT = {
    pending: 'No new orders',
    preparing: 'Nothing in preparation',
    ready: 'Nothing waiting for pickup'
  };

  const els = { lists: {}, counts: {} };
  const seenOrderIds = new Set();   // lets us spot genuinely new orders
  let firstRender = true;
  let audioCtx = null;

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    COLUMNS.forEach((status) => {
      els.lists[status] = document.getElementById(`list-${status}`);
      els.counts[status] = document.getElementById(`count-${status}`);
    });
    els.sound = document.getElementById('soundToggle');

    if (COLUMNS.some((status) => !els.lists[status])) {
      console.error('[KDS] Required elements are missing from the page.');
      return;
    }

    bindEvents();
    renderSoundToggle();
    render();

    setInterval(updateTimers, TIMER_REFRESH_MS);

    // Orders placed or changed in another tab appear instantly (no polling).
    ChefStorage.onChange(['orders'], render);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { render(); }
    });
  }

  /* ---------------------------------------------------------
     Rendering
  --------------------------------------------------------- */

  function getActiveOrders() {
    return ChefStorage.getOrders()
      .filter((order) => getOrderStatus(order) !== 'completed')
      .sort((a, b) => getOrderDate(a) - getOrderDate(b));   // oldest first: cook in the order received
  }

  function render() {
    const orders = getActiveOrders();

    COLUMNS.forEach((status) => {
      const inColumn = orders.filter((order) => getOrderStatus(order) === status);
      els.counts[status].textContent = inColumn.length;
      els.lists[status].innerHTML = inColumn.length
        ? inColumn.map((order) => cardHtml(order, status)).join('')
        : `<p class="kds-empty">${EMPTY_TEXT[status]}</p>`;
    });

    announceNewOrders(orders);
    updateTimers();
  }

  function cardHtml(order, status) {
    const flow = FLOW[status];
    const id = escapeHtml(order.id);
    const shortId = escapeHtml(shortOrderId(order.id));
    const placed = getOrderDate(order);

    const items = (order.items || []).map((item) => `
      <li><span class="kds-qty">${escapeHtml(item.qty)}x</span><span>${escapeHtml(item.name)}</span></li>`).join('');

    const back = flow.prev
      ? `<button type="button" class="btn btn-secondary kds-back" data-action="back" data-id="${id}"
                 aria-label="${flow.backLabel} for order ${shortId}" title="${flow.backLabel}">
           <i class="fas fa-rotate-left" aria-hidden="true"></i>
         </button>`
      : '';

    // Kitchen staff do not need prices, so none are shown here.
    return `
      <article class="kds-card" data-id="${id}">
        <div class="kds-card-head">
          <span class="kds-order-id">#${shortId}</span>
          <span class="kds-table"><i class="fas fa-chair" aria-hidden="true"></i> ${escapeHtml(order.table || 'Takeaway')}</span>
        </div>
        <div class="kds-meta">
          <span>Placed ${escapeHtml(placed.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false }))}</span>
          <span class="kds-elapsed" data-since="${placed.getTime()}"></span>
        </div>
        <ul class="kds-items">${items}</ul>
        <div class="kds-actions">
          ${back}
          <button type="button" class="btn ${flow.btn} kds-advance" data-action="advance" data-id="${id}">
            <i class="fas ${flow.icon}" aria-hidden="true"></i> ${flow.label}
          </button>
        </div>
      </article>`;
  }

  /** Refreshes "12 min" labels and the yellow/red outline without redrawing the board. */
  function updateTimers() {
    document.querySelectorAll('.kds-elapsed[data-since]').forEach((el) => {
      const minutes = minutesSince(new Date(Number(el.dataset.since)));
      el.textContent = formatElapsed(minutes);

      const card = el.closest('.kds-card');
      card.classList.toggle('is-late', minutes >= LATE_AFTER_MIN);
      card.classList.toggle('is-warning', minutes >= WARN_AFTER_MIN && minutes < LATE_AFTER_MIN);
    });
  }

  function formatElapsed(minutes) {
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} min`;
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  }

  /* ---------------------------------------------------------
     Actions
  --------------------------------------------------------- */

  function moveOrder(orderId, direction) {
    const order = ChefStorage.getOrders().find((o) => String(o.id) === String(orderId));
    if (!order) {
      ChefToast.show('That order no longer exists.', 'error');
      render();
      return;
    }

    const flow = FLOW[getOrderStatus(order)];
    const target = direction === 'back' ? flow?.prev : flow?.next;
    if (!target) return;   // e.g. a double tap on an order that has already moved

    if (!ChefStorage.updateOrderStatus(orderId, target)) {
      ChefToast.show('Could not update the order. Please try again.', 'error');
      return;
    }

    const label = `Order #${shortOrderId(orderId)}`;
    if (direction === 'back') ChefToast.show(`${label} moved back.`, 'info');
    else ChefToast.show(`${label} ${flow.done}.`, target === 'preparing' ? 'info' : 'success');

    render();
  }

  /* ---------------------------------------------------------
     New order alert (toast + optional beep)
  --------------------------------------------------------- */

  function announceNewOrders(orders) {
    const fresh = orders.filter((o) => !seenOrderIds.has(String(o.id)) && getOrderStatus(o) === 'pending');
    orders.forEach((o) => seenOrderIds.add(String(o.id)));

    if (firstRender) {            // do not beep for orders that were already waiting
      firstRender = false;
      return;
    }
    if (fresh.length === 0) return;

    ChefToast.show(fresh.length === 1 ? `New order #${shortOrderId(fresh[0].id)}` : `${fresh.length} new orders`, 'info');
    if (isSoundOn()) beep();
  }

  const isSoundOn = () => ChefStorage.getSettings().kdsSound !== false;

  // Browsers only allow sound after the user has touched the page once.
  function unlockAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  }

  function beep() {
    if (!audioCtx || audioCtx.state !== 'running') return;

    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 800;
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);

    oscillator.connect(gain);
    gain.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.5);
  }

  function renderSoundToggle() {
    const on = isSoundOn();
    els.sound.setAttribute('aria-pressed', String(on));
    els.sound.querySelector('i').className = `fas ${on ? 'fa-volume-up' : 'fa-volume-mute'}`;
    els.sound.querySelector('span').textContent = on ? 'Sound on' : 'Sound off';
  }

  /* ---------------------------------------------------------
     Event wiring
  --------------------------------------------------------- */

  function bindEvents() {
    document.querySelector('.kds-columns').addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (button) moveOrder(button.dataset.id, button.dataset.action);
    });

    els.sound.addEventListener('click', () => {
      ChefStorage.saveSettings({ kdsSound: !isSoundOn() });
      renderSoundToggle();
      unlockAudio();
      if (isSoundOn()) beep();     // short preview so the cook knows it works
    });

    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
  }
})();
