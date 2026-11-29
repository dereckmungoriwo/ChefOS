/* =============================================================
   ChefOS receipts
   ChefReceipt.build(order)  -> full HTML document (string)
   ChefReceipt.print(order)  -> prints through a hidden iframe
                                (no popup window, so no popup blockers)
   Everything inserted into the HTML is escaped first.
   Business name, address, phone and footer come from Settings.
============================================================= */

const ChefReceipt = (() => {
  'use strict';

  const { escapeHtml: esc, formatCurrency: money, shortOrderId } = ChefUtils;

  const STYLES = `
    body { font-family: 'Courier New', monospace; font-size: 13px; color: #000; max-width: 300px; margin: 0 auto; padding: 10px; }
    .center { text-align: center; }
    .logo { max-width: 160px; max-height: 70px; object-fit: contain; margin-bottom: 6px; }
    h1 { font-size: 18px; margin: 4px 0; }
    hr { border: 0; border-top: 1px dashed #000; margin: 10px 0; }
    .row { display: flex; justify-content: space-between; gap: 10px; margin: 3px 0; }
    .total { font-weight: bold; font-size: 15px; }
    @media print { body { padding: 0; } }`;

  function build(order, settings = ChefSettings.get()) {
    const when = new Date(order.fullTimestamp || order.orderTime || Date.now()).toLocaleString('en-ZA');
    const logo = settings.logo ? `<img class="logo" src="${esc(settings.logo)}" alt="">` : '';
    const lines = (order.items || []).map((item) => `
      <div class="row"><span>${esc(item.qty)}x ${esc(item.name)}</span><span>${money(item.price * item.qty)}</span></div>`).join('');

    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>Receipt #${esc(shortOrderId(order.id))}</title>
<style>${STYLES}</style></head>
<body>
  <div class="center">
    ${logo}
    <h1>${esc(settings.businessName || 'ChefOS Restaurant')}</h1>
    ${settings.address ? `<div>${esc(settings.address)}</div>` : ''}
    ${settings.phone ? `<div>Tel: ${esc(settings.phone)}</div>` : ''}
    <div>Order #${esc(shortOrderId(order.id))}</div>
    <div>Table: ${esc(order.table)}</div>
    <div>${esc(when)}</div>
  </div>
  <hr>
  ${lines}
  <hr>
  <div class="row total"><span>TOTAL</span><span>${money(order.total)}</span></div>
  <hr>
  <p class="center">${esc(settings.receiptFooter || 'Thank you for dining with us!')}</p>
</body></html>`;
  }

  function print(order) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';

    const cleanup = () => frame.remove();
    frame.addEventListener('load', () => {
      const win = frame.contentWindow;
      win.addEventListener('afterprint', cleanup);
      win.focus();
      win.print();
      setTimeout(cleanup, 60000); // safety net if afterprint never fires
    });

    frame.srcdoc = build(order);
    document.body.appendChild(frame);
  }

  return { build, print };
})();
