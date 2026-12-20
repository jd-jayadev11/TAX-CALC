/**
 * Reliable Cross-Environment Print Utility (AI Studio Sandboxed Preview + Standalone Vercel/PWA).
 *
 * 1. Opens a clean dedicated print window (`window.open('', '_blank')`), injects Google Fonts
 *    (`Montserrat` + `Plus Jakarta Sans`), formal A4 white-paper CSS, and safely clones the
 *    target DOM node via `importNode` (zero raw HTML string interpolation of user input).
 * 2. Waits for `document.fonts.ready` before triggering `printWin.focus(); printWin.print();`.
 * 3. Automatically falls back to `document.body.setAttribute('data-print-target', target)` +
 *    native `window.print()` if popups are blocked or running as a standalone PWA.
 */

const PRINT_STYLESHEET = `
  @page {
    size: A4 portrait;
    margin: 12mm;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #FFFFFF !important;
    color: #09090B !important;
    font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 12px;
    line-height: 1.45;
  }
  :root {
    --bg-canvas: #FFFFFF;
    --bg-surface: #FFFFFF;
    --bg-elevated: #F4F4F5;
    --text-primary: #09090B;
    --text-secondary: #3F3F46;
    --border: #D4D4D8;
    --accent: #18181B;
    --accent-contrast: #FFFFFF;
    --accent-soft: #F4F4F5;
    --success: #15803D;
    --success-soft: #F0FDF4;
    --warning: #B45309;
    --warning-soft: #FFFBEB;
    --danger: #B91C1C;
    --danger-soft: #FEF2F2;
  }
  .font-display {
    font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
  }
  .micro-label {
    font-family: 'Montserrat', sans-serif;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }
  .tabular-nums, table, td, th {
    font-variant-numeric: tabular-nums;
  }
  .no-print {
    display: none !important;
  }
  .print-only {
    display: block !important;
  }
  .print-root-wrap {
    max-width: 100%;
    padding: 0;
    margin: 0;
  }
  .flex { display: flex; }
  .flex-col { flex-direction: column; }
  .flex-wrap { flex-wrap: wrap; }
  .items-baseline { align-items: baseline; }
  .items-center { align-items: center; }
  .items-start { align-items: flex-start; }
  .items-end { align-items: flex-end; }
  .justify-between { justify-content: space-between; }
  .gap-1 { gap: 4px; }
  .gap-1\\.5 { gap: 6px; }
  .gap-2 { gap: 8px; }
  .gap-3 { gap: 12px; }
  .gap-4 { gap: 16px; }
  .gap-5 { gap: 18px; }
  .gap-6 { gap: 20px; }
  .grid { display: grid; }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .md\\:grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .text-right { text-align: right; }
  .text-center { text-align: center; }
  .text-left { text-align: left; }
  .font-bold { font-weight: 700; }
  .font-extrabold { font-weight: 800; }
  .font-semibold { font-weight: 600; }
  .uppercase { text-transform: uppercase; }
  .text-xs { font-size: 11px; }
  .text-sm { font-size: 12px; }
  .text-base { font-size: 13px; }
  .text-lg { font-size: 15px; }
  .text-xl { font-size: 17px; }
  .mt-0\\.5 { margin-top: 2px; }
  .mt-1 { margin-top: 4px; }
  .mt-2 { margin-top: 8px; }
  .mt-3 { margin-top: 12px; }
  .mt-4 { margin-top: 14px; }
  .mb-2 { margin-bottom: 8px; }
  .mb-4 { margin-bottom: 14px; }
  .p-4 { padding: 12px; }
  .p-5 { padding: 14px; }
  .px-3 { padding-left: 10px; padding-right: 10px; }
  .px-4 { padding-left: 12px; padding-right: 12px; }
  .px-5 { padding-left: 14px; padding-right: 14px; }
  .py-2 { padding-top: 6px; padding-bottom: 6px; }
  .py-2\\.5 { padding-top: 7px; padding-bottom: 7px; }
  .py-3 { padding-top: 8px; padding-bottom: 8px; }
  .py-3\\.5 { padding-top: 9px; padding-bottom: 9px; }
  .pb-2 { padding-bottom: 6px; }
  .pb-3 { padding-bottom: 10px; }
  .pt-1 { padding-top: 4px; }
  .pt-2 { padding-top: 8px; }
  .pl-4 { padding-left: 12px; }
  .pl-5 { padding-left: 14px; }
  .pr-2 { padding-right: 6px; }
  .pr-3 { padding-right: 10px; }
  .pr-4 { padding-right: 12px; }
  .pr-5 { padding-right: 14px; }
  .border { border: 1px solid #D4D4D8; }
  .border-b { border-bottom: 1px solid #D4D4D8; }
  .border-b-2 { border-bottom: 2px solid #09090B; }
  .border-t { border-top: 1px solid #3F3F46; }
  .border-dashed { border-style: dashed; }
  .rounded, .rounded-\\[var\\(--radius-card\\)\\] { border-radius: 6px; }
  section {
    border: 1px solid #D4D4D8;
    border-radius: 6px;
    background: #FFFFFF;
    margin-bottom: 14px;
    break-inside: avoid;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    page-break-inside: auto;
  }
  tr {
    page-break-inside: avoid;
    break-inside: avoid;
    border-bottom: 1px solid #E4E4E7;
  }
  th, td {
    padding: 6px 10px;
  }
  thead tr {
    background: #F4F4F5;
    border-bottom: 1px solid #A1A1AA;
  }
  ul { list-style: none; padding: 0; margin: 4px 0 0 0; }
  svg { width: 14px; height: 14px; flex-shrink: 0; }
  .rent-receipt-card {
    border: 1px solid #18181B;
    border-radius: 4px;
    padding: 12px 14px;
    margin-bottom: 12px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .rent-receipts-print-root,
  .family-packet-print-root {
    display: block !important;
  }
  .p-3 { padding: 10px; }
  .p-8 { padding: 20px; }
  .pb-4 { padding-bottom: 12px; }
  .mt-5 { margin-top: 16px; }
  .bg-white { background: #FFFFFF; }
  .text-\\[24px\\] { font-size: 24px; }
  .text-\\[11px\\] { font-size: 11px; }
  .text-\\[9\\.5px\\] { font-size: 9.5px; }
`;

export type PrintTarget = 'computation' | 'rent-receipts' | 'family-packet';

function fallbackNativePrint(target: PrintTarget) {
  document.body.setAttribute('data-print-target', target);
  if (target === 'rent-receipts') {
    document.body.classList.add('print-mode-receipts');
  } else if (target === 'family-packet') {
    document.body.classList.add('print-mode-family-packet');
  }
  const cleanup = () => {
    document.body.removeAttribute('data-print-target');
    document.body.classList.remove('print-mode-receipts');
    document.body.classList.remove('print-mode-family-packet');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  window.setTimeout(cleanup, 1800);
}

export function printDocument(
  elementId: string,
  docTitle: string,
  target: PrintTarget = 'computation',
): void {
  const sourceEl = document.getElementById(elementId);
  if (!sourceEl) {
    fallbackNativePrint(target);
    return;
  }

  let printWin: Window | null = null;
  try {
    printWin = window.open('', '_blank', 'width=960,height=780');
  } catch {
    printWin = null;
  }

  if (!printWin || !printWin.document) {
    fallbackNativePrint(target);
    return;
  }

  try {
    const doc = printWin.document;
    doc.open();
    doc.write('<!doctype html><html lang="en"><head><meta charset="UTF-8" /></head><body></body></html>');
    doc.close();

    doc.title = docTitle;

    // Load Google Fonts Montserrat & Plus Jakarta Sans cleanly
    const fontLink = doc.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href =
      'https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
    doc.head.appendChild(fontLink);

    const styleEl = doc.createElement('style');
    styleEl.textContent = PRINT_STYLESHEET;
    doc.head.appendChild(styleEl);

    // Clone target element safely via DOM importNode (zero unescaped HTML string concatenation)
    const wrapper = doc.createElement('div');
    wrapper.className = 'print-root-wrap';
    const cloned = doc.importNode(sourceEl, true);

    // Strip interactive screen-only controls inside the clone
    cloned.querySelectorAll('.no-print').forEach((node) => node.remove());
    cloned.querySelectorAll('.hidden.print-only').forEach((node) => {
      node.classList.remove('hidden');
    });
    // Ensure hidden rent-receipts container renders in popup
    if (cloned instanceof HTMLElement) {
      cloned.style.display = 'block';
    }

    wrapper.appendChild(cloned);
    doc.body.appendChild(wrapper);

    const triggerPrint = () => {
      try {
        printWin!.focus();
        printWin!.print();
      } catch {
        // Ignore if popup was closed early
      }
    };

    printWin.addEventListener('afterprint', () => {
      try {
        printWin!.close();
      } catch {
        // Ignore
      }
    });

    if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
      Promise.race([
        doc.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 1200)),
      ]).then(() => {
        window.setTimeout(triggerPrint, 120);
      });
    } else {
      window.setTimeout(triggerPrint, 350);
    }
  } catch {
    try {
      printWin.close();
    } catch {
      // Ignore
    }
    fallbackNativePrint(target);
  }
}
