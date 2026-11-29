/* =============================================================
   ChefOS modal helper
   Markup: <div class="modal" id="x" role="dialog" aria-modal="true" aria-labelledby="..." hidden>
             <div class="modal-content"> ... <button data-modal-close>Close</button> ...
   Usage:  ChefModal.open(element)   ChefModal.close()
   Handles: Escape, click on the backdrop, [data-modal-close] buttons,
            keeping Tab inside the dialog, and returning focus afterwards.
============================================================= */

const ChefModal = (() => {
  'use strict';

  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  let active = null; // { el, trigger }

  function open(el, trigger = document.activeElement) {
    close();
    active = { el, trigger };
    el.hidden = false;
    document.body.classList.add('modal-open');
    (el.querySelector('[data-autofocus]') || el.querySelector(FOCUSABLE))?.focus();
  }

  function close() {
    if (!active) return;
    const { el, trigger } = active;
    active = null;
    el.hidden = true;
    document.body.classList.remove('modal-open');
    el.dispatchEvent(new CustomEvent('modal:close'));
    if (trigger && document.contains(trigger) && typeof trigger.focus === 'function') trigger.focus();
  }

  function trapTab(event) {
    const items = [...active.el.querySelectorAll(FOCUSABLE)].filter((node) => !node.hidden && node.offsetParent !== null || node === document.activeElement);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  document.addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      trapTab(event);
    }
  });

  document.addEventListener('click', (event) => {
    if (!active) return;
    if (event.target === active.el || event.target.closest('[data-modal-close]')) close();
  });

  return { open, close };
})();
