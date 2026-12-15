import { downloadZipArchive, ZipFileEntry } from '../utils/zipBuilder';

/**
 * Generates the complete, ready-to-unzip Manifest V3 Chrome/Edge Companion Extension
 * ("TAX CALC. Portal Autofill Bridge") directly in browser memory — zero backend required.
 *
 * Security guarantees enforced in generated extension files:
 * - Zero `innerHTML` with dynamic data (strictly `document.createElement` + `textContent`)
 * - Strict `event.source === window && event.origin === window.location.origin` check on `postMessage`
 * - Dual FNV-1a + DJB2 checksum verification before accepting any clipboard or message payload
 * - Minimal scoped `host_permissions` limited strictly to ITD e-Filing Portal + localhost/vercel sandbox
 */

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: 'TAX CALC. Portal Autofill Bridge',
    version: '1.0.0',
    description:
      '100% local, zero-server ITR schedule autofill bridge for eportal.incometax.gov.in (Tax Year 2026-27).',
    permissions: ['activeTab', 'scripting', 'storage', 'clipboardRead'],
    host_permissions: [
      'https://*.incometax.gov.in/*',
      'https://eportal.incometax.gov.in/*',
      'http://localhost:*/*',
      'https://*.vercel.app/*',
    ],
    action: {
      default_title: 'TAX CALC. Autofill Bridge',
      default_popup: 'popup.html',
    },
    content_scripts: [
      {
        matches: [
          'https://*.incometax.gov.in/*',
          'https://eportal.incometax.gov.in/*',
          'http://localhost:*/*',
          'https://*.vercel.app/*',
        ],
        js: ['contentScript.js'],
        run_at: 'document_idle',
      },
    ],
  },
  null,
  2,
);

const POPUP_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>TAX CALC. Portal Autofill Bridge</title>
  <style>
    :root {
      --bg: #f8f7f4;
      --surface: #ffffff;
      --border: #e5e2dc;
      --ink: #0f172a;
      --muted: #525c6a;
      --accent: #0f766e;
      --accent-soft: #e6f4f1;
      --ok: #059669;
      --warn: #b45309;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 360px;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 13px;
      padding: 14px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }
    .brand {
      font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif;
      font-weight: 800;
      font-size: 15px;
      letter-spacing: 0.04em;
    }
    .tag {
      font-family: 'Montserrat', sans-serif;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--accent);
      background: var(--accent-soft);
      padding: 3px 7px;
      border-radius: 4px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
    }
    .micro {
      font-family: 'Montserrat', sans-serif;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 6px;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-top: 6px;
    }
    .stat-label { font-size: 11px; color: var(--muted); }
    .stat-val {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
      margin-top: 2px;
    }
    .btn {
      width: 100%;
      padding: 9px 12px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: 'Montserrat', sans-serif;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      cursor: pointer;
      margin-bottom: 7px;
      transition: opacity 0.15s ease;
    }
    .btn:hover { opacity: 0.9; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-primary {
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
    }
    .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .status {
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--muted);
      padding: 8px 10px;
      border-radius: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .status.ok { color: var(--ok); border-color: rgba(5,150,105,0.35); }
    .status.warn { color: var(--warn); border-color: rgba(180,83,9,0.35); }
    .foot {
      margin-top: 8px;
      font-size: 10.5px;
      color: var(--muted);
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">TAX CALC.</div>
    <div class="tag">MV3 BRIDGE · LOCAL</div>
  </div>

  <div class="card">
    <div class="micro">Loaded Taxpayer Payload</div>
    <div class="grid">
      <div>
        <div class="stat-label">Profile</div>
        <div class="stat-val" id="val-profile">Not Loaded</div>
      </div>
      <div>
        <div class="stat-label">ITR Form</div>
        <div class="stat-val" id="val-itr">—</div>
      </div>
      <div>
        <div class="stat-label">Winning Regime</div>
        <div class="stat-val" id="val-regime">—</div>
      </div>
      <div>
        <div class="stat-label">Active Schedules</div>
        <div class="stat-val" id="val-schedules">0</div>
      </div>
    </div>
  </div>

  <button class="btn" id="btn-clipboard" type="button">Load Payload from Clipboard</button>
  <button class="btn btn-primary" id="btn-autofill" type="button" disabled>Autofill Current Screen</button>
  <div class="btn-row">
    <button class="btn" id="btn-dryrun" type="button" disabled>Dry-Run Preview</button>
    <button class="btn" id="btn-undo" type="button" disabled>Undo Last Fill</button>
  </div>

  <div class="status" id="status-box">
    Copy a signed payload in TAX CALC. → Filing Co-Pilot, or click "Load Payload from Clipboard".
  </div>
  <div class="foot">100% Local · Zero Network Calls · TY 2026-27</div>

  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `(() => {
  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'taxCalcSignedPayload';

  const elProfile = document.getElementById('val-profile');
  const elItr = document.getElementById('val-itr');
  const elRegime = document.getElementById('val-regime');
  const elSchedules = document.getElementById('val-schedules');
  const elStatus = document.getElementById('status-box');

  const btnClipboard = document.getElementById('btn-clipboard');
  const btnAutofill = document.getElementById('btn-autofill');
  const btnDryrun = document.getElementById('btn-dryrun');
  const btnUndo = document.getElementById('btn-undo');

  let currentPayload = null;

  function computeChecksum(payload) {
    const canonical = JSON.stringify({
      magic: payload.magic,
      version: payload.version,
      profileName: payload.profileName,
      itrForm: payload.itrForm,
      regime: payload.regime,
      optingOutNewRegime: payload.optingOutNewRegime,
      activeScheduleCount: payload.activeScheduleCount,
      schedules: payload.schedules,
    });
    let fnv = 0x811c9dc5;
    let djb = 5381;
    for (let i = 0; i < canonical.length; i++) {
      const code = canonical.charCodeAt(i);
      fnv ^= code;
      fnv = Math.imul(fnv, 0x01000193) >>> 0;
      djb = (((djb << 5) + djb) ^ code) >>> 0;
    }
    return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
  }

  function validatePayload(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { ok: false, error: 'Clipboard does not contain a valid JSON payload.' };
    }
    if (candidate.magic !== BRIDGE_MAGIC || candidate.version !== 1) {
      return { ok: false, error: 'Invalid TAX CALC. signature. Re-copy from Filing Co-Pilot.' };
    }
    const expected = computeChecksum(candidate);
    if (candidate.checksum !== expected) {
      return { ok: false, error: 'Checksum verification failed — payload was altered.' };
    }
    return { ok: true, payload: candidate };
  }

  function setStatus(text, tone) {
    elStatus.textContent = text;
    elStatus.className = 'status' + (tone ? ' ' + tone : '');
  }

  function renderPayloadSummary(payload) {
    currentPayload = payload;
    if (!payload) {
      elProfile.textContent = 'Not Loaded';
      elItr.textContent = '—';
      elRegime.textContent = '—';
      elSchedules.textContent = '0';
      btnAutofill.disabled = true;
      btnDryrun.disabled = true;
      btnUndo.disabled = true;
      return;
    }
    elProfile.textContent = String(payload.profileName || 'SELF');
    elItr.textContent = String(payload.itrForm || 'ITR-1');
    elRegime.textContent = payload.regime === 'old' ? 'OLD REGIME' : 'NEW REGIME';
    elSchedules.textContent = String(payload.activeScheduleCount || 0) + ' active';
    btnAutofill.disabled = false;
    btnDryrun.disabled = false;
    btnUndo.disabled = false;
  }

  function sendToActiveTab(action) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        setStatus('No active browser tab found.', 'warn');
        return;
      }
      chrome.tabs.sendMessage(
        tab.id,
        { type: action, payload: currentPayload },
        (response) => {
          if (chrome.runtime.lastError) {
            setStatus(
              'Open eportal.incometax.gov.in (or TAX CALC. Sandbox) before running autofill.',
              'warn',
            );
            return;
          }
          if (!response || !response.ok) {
            setStatus((response && response.error) || 'Action could not complete.', 'warn');
            return;
          }
          setStatus(response.summary || 'Completed.', 'ok');
        },
      );
    });
  }

  btnClipboard.addEventListener('click', async () => {
    try {
      const raw = await navigator.clipboard.readText();
      const parsed = JSON.parse(raw);
      const checked = validatePayload(parsed);
      if (!checked.ok) {
        setStatus(checked.error, 'warn');
        return;
      }
      chrome.storage.local.set({ [STORAGE_KEY]: checked.payload }, () => {
        renderPayloadSummary(checked.payload);
        setStatus('Verified signed payload loaded from clipboard.', 'ok');
      });
    } catch {
      setStatus('Clipboard does not contain valid TAX CALC. signed JSON.', 'warn');
    }
  });

  btnDryrun.addEventListener('click', () => sendToActiveTab('TAX_CALC_DRY_RUN'));
  btnAutofill.addEventListener('click', () => sendToActiveTab('TAX_CALC_AUTOFILL'));
  btnUndo.addEventListener('click', () => sendToActiveTab('TAX_CALC_UNDO'));

  chrome.storage.local.get([STORAGE_KEY], (res) => {
    if (res && res[STORAGE_KEY]) {
      const checked = validatePayload(res[STORAGE_KEY]);
      if (checked.ok) {
        renderPayloadSummary(checked.payload);
        setStatus('Signed payload ready. Open an ITD schedule screen and click Autofill.', 'ok');
      }
    }
  });
})();
`;

const CONTENT_SCRIPT_JS = `(() => {
  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'taxCalcSignedPayload';
  const HUD_ID = 'tax-calc-mv3-verification-hud';

  let lastUndoSnapshot = [];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function normalize(str) {
    return String(str || '').toLowerCase().replace(/\\s+/g, ' ').trim();
  }

  function formatINR(num) {
    const rounded = Math.round(Number(num) || 0);
    return '₹' + rounded.toLocaleString('en-IN');
  }

  function computeChecksum(payload) {
    const canonical = JSON.stringify({
      magic: payload.magic,
      version: payload.version,
      profileName: payload.profileName,
      itrForm: payload.itrForm,
      regime: payload.regime,
      optingOutNewRegime: payload.optingOutNewRegime,
      activeScheduleCount: payload.activeScheduleCount,
      schedules: payload.schedules,
    });
    let fnv = 0x811c9dc5;
    let djb = 5381;
    for (let i = 0; i < canonical.length; i++) {
      const code = canonical.charCodeAt(i);
      fnv ^= code;
      fnv = Math.imul(fnv, 0x01000193) >>> 0;
      djb = (((djb << 5) + djb) ^ code) >>> 0;
    }
    return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
  }

  function verifyPayload(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
    if (candidate.magic !== BRIDGE_MAGIC || candidate.version !== 1) return false;
    return candidate.checksum === computeChecksum(candidate);
  }

  // Strict origin-scoped postMessage listener for zero-paste transfer from TAX CALC. web app
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!verifyPayload(data)) return;
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: data });
      showFloatingHud('PAYLOAD SYNCED', data.profileName + ' · ' + data.itrForm + ' ready in extension.', [], false);
    } catch {
      // Extension context may be invalidated during reload
    }
  });

  function isEditableInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (el.disabled || el.readOnly || el.type === 'hidden') return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }

  function setReactiveInputValue(el, rawValue) {
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.focus();
    const str = String(Math.round(Number(rawValue) || 0));
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(el, str);
    else el.value = str;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function setReactiveSelectValue(el, code) {
    const needle = normalize(code);
    const opt = Array.from(el.options).find(
      (o) => normalize(o.value) === needle || normalize(o.textContent).includes(needle),
    );
    if (!opt) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
    if (setter) setter.call(el, opt.value);
    else el.value = opt.value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return el.value === opt.value;
  }

  function clearDecorations() {
    document.querySelectorAll('[data-tc-autofill-badge="true"]').forEach((n) => n.remove());
    document.querySelectorAll('[data-tc-autofill-state]').forEach((el) => {
      el.removeAttribute('data-tc-autofill-state');
      el.style.outline = '';
      el.style.outlineOffset = '';
      el.style.boxShadow = '';
    });
  }

  function decorate(el, mode, text) {
    el.setAttribute('data-tc-autofill-state', mode);
    el.style.outline = mode === 'verified' ? '2px solid #059669' : mode === 'dry-run' ? '2px dashed #2563eb' : '2px solid #dc2626';
    el.style.outlineOffset = '1px';
    const host = el.closest('[data-itd-row]') || el.parentElement;
    if (!host) return;
    const old = host.querySelector('[data-tc-autofill-badge="true"]');
    if (old) old.remove();
    const badge = document.createElement('span');
    badge.setAttribute('data-tc-autofill-badge', 'true');
    badge.textContent = text;
    badge.style.display = 'inline-block';
    badge.style.marginLeft = '8px';
    badge.style.padding = '2px 6px';
    badge.style.borderRadius = '4px';
    badge.style.fontSize = '10px';
    badge.style.fontWeight = '700';
    badge.style.fontFamily = 'sans-serif';
    badge.style.background = mode === 'verified' ? 'rgba(5,150,105,0.14)' : 'rgba(37,99,235,0.12)';
    badge.style.color = mode === 'verified' ? '#059669' : '#2563eb';
    const slot = host.querySelector('[data-itd-badge-slot]') || el.parentElement;
    if (slot) slot.appendChild(badge);
  }

  function resolveInput(scope, tier1Keys, tier2Labels) {
    for (const key of tier1Keys) {
      const escaped = key.replace(/"/g, '\\\\"');
      const selectors = [
        'input[formcontrolname="' + escaped + '"]',
        'input[data-itd-field="' + escaped + '"]',
        'input[name="' + escaped + '"]',
        'input[id="' + escaped + '"]',
      ];
      for (const sel of selectors) {
        const hit = scope.querySelector(sel);
        if (isEditableInput(hit)) return hit;
      }
    }
    const rows = Array.from(scope.querySelectorAll('[data-itd-row], .itd-field-row, tr, label'));
    for (const lbl of tier2Labels) {
      const needle = normalize(lbl);
      for (const row of rows) {
        if (!normalize(row.textContent).includes(needle)) continue;
        const inputs = Array.from(row.querySelectorAll('input')).filter(isEditableInput);
        if (inputs.length === 1) return inputs[0];
      }
    }
    return null;
  }

  function showFloatingHud(title, summaryText, actionItems, allowUndo) {
    const existing = document.getElementById(HUD_ID);
    if (existing) existing.remove();

    const hud = document.createElement('div');
    hud.id = HUD_ID;
    hud.style.position = 'fixed';
    hud.style.right = '18px';
    hud.style.bottom = '18px';
    hud.style.zIndex = '2147483647';
    hud.style.width = '320px';
    hud.style.background = '#0f172a';
    hud.style.color = '#f8fafc';
    hud.style.border = '1px solid #334155';
    hud.style.borderRadius = '10px';
    hud.style.padding = '12px 14px';
    hud.style.boxShadow = '0 16px 36px rgba(0,0,0,0.28)';
    hud.style.fontFamily = 'sans-serif';
    hud.style.fontSize = '12px';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '6px';

    const titleEl = document.createElement('strong');
    titleEl.textContent = 'TAX CALC. · ' + title;
    titleEl.style.fontSize = '11px';
    titleEl.style.letterSpacing = '0.08em';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    closeBtn.style.background = 'transparent';
    closeBtn.style.border = '1px solid #475569';
    closeBtn.style.color = '#cbd5e1';
    closeBtn.style.borderRadius = '4px';
    closeBtn.style.padding = '2px 6px';
    closeBtn.style.fontSize = '10px';
    closeBtn.style.cursor = 'pointer';
    closeBtn.addEventListener('click', () => hud.remove());

    header.appendChild(titleEl);
    header.appendChild(closeBtn);
    hud.appendChild(header);

    const summaryEl = document.createElement('div');
    summaryEl.textContent = summaryText;
    summaryEl.style.color = '#34d399';
    summaryEl.style.fontWeight = '600';
    summaryEl.style.marginBottom = actionItems.length ? '8px' : '0';
    hud.appendChild(summaryEl);

    if (actionItems.length) {
      const list = document.createElement('ul');
      list.style.paddingLeft = '16px';
      list.style.color = '#fbbf24';
      list.style.fontSize = '11px';
      list.style.marginBottom = '8px';
      actionItems.slice(0, 5).forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        list.appendChild(li);
      });
      hud.appendChild(list);
    }

    if (allowUndo) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.textContent = 'Undo Fill';
      undoBtn.style.marginTop = '8px';
      undoBtn.style.background = '#1e293b';
      undoBtn.style.color = '#f8fafc';
      undoBtn.style.border = '1px solid #475569';
      undoBtn.style.borderRadius = '5px';
      undoBtn.style.padding = '5px 10px';
      undoBtn.style.fontSize = '11px';
      undoBtn.style.fontWeight = '700';
      undoBtn.style.cursor = 'pointer';
      undoBtn.addEventListener('click', () => {
        runUndo();
        hud.remove();
      });
      hud.appendChild(undoBtn);
    }

    document.body.appendChild(hud);
  }

  function runUndo() {
    for (let i = lastUndoSnapshot.length - 1; i >= 0; i--) {
      const snap = lastUndoSnapshot[i];
      if (!snap.el || !snap.el.isConnected) continue;
      if (snap.kind === 'input') setReactiveInputValue(snap.el, snap.prev);
      else if (snap.kind === 'select') setReactiveSelectValue(snap.el, snap.prev);
      else if (snap.kind === 'radio') snap.el.click();
    }
    lastUndoSnapshot = [];
    clearDecorations();
  }

  async function executeFill(payload, dryRun) {
    clearDecorations();
    lastUndoSnapshot = [];
    const s = payload.schedules || {};
    const fields = [
      { sch: 'salary', val: s.salary?.sec17_1, k: ['salarySec17_1', 'salary'], l: ['17(1)'] },
      { sch: 'salary', val: s.salary?.sec17_2, k: ['perquisitesSec17_2'], l: ['17(2)'] },
      { sch: 'salary', val: s.salary?.sec17_3, k: ['profitsSec17_3'], l: ['17(3)'] },
      { sch: 'salary', val: s.salary?.professionalTax16_iii, k: ['profTax16_iii'], l: ['16(iii)'] },
      { sch: 'houseProperty', val: s.houseProperty?.grossRent, k: ['hpGrossRent'], l: ['annual value / gross rent'] },
      { sch: 'houseProperty', val: s.houseProperty?.municipalTaxes, k: ['hpMunicipalTax'], l: ['municipal taxes'] },
      { sch: 'houseProperty', val: s.houseProperty?.homeLoanInterest24b, k: ['hpInterest24b'], l: ['24(b)'] },
      { sch: 'capitalGains', val: s.capitalGains?.stcg111A, k: ['cgStcg111A'], l: ['111a'] },
      { sch: 'capitalGains', val: s.capitalGains?.ltcg112A, k: ['cgLtcg112A'], l: ['112a'] },
      { sch: 'otherSources', val: s.otherSources?.savingsInterest, k: ['osSavingsInterest'], l: ['savings bank interest'] },
      { sch: 'otherSources', val: s.otherSources?.depositInterest, k: ['osDepositInterest'], l: ['deposit interest'] },
      { sch: 'otherSources', val: s.otherSources?.dividends, k: ['osDividends'], l: ['dividend income'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80C, k: ['ded80C'], l: ['80c'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80CCD1B, k: ['ded80CCD1B'], l: ['80ccd(1b)'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80CCD2, k: ['ded80CCD2'], l: ['80ccd(2)'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80D, k: ['ded80D'], l: ['80d'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80TTA, k: ['ded80TTA'], l: ['80tta'] },
      { sch: 'deductionsVIA', val: s.deductionsVIA?.sec80TTB, k: ['ded80TTB'], l: ['80ttb'] },
      { sch: 'taxesPaid', val: s.taxesPaid?.tdsSalary, k: ['tpTdsSalary'], l: ['tds on salary'] },
      { sch: 'taxesPaid', val: s.taxesPaid?.tdsOther, k: ['tpTdsOther'], l: ['tds other than salary'] },
      { sch: 'taxesPaid', val: s.taxesPaid?.advanceAndSelfAssessment, k: ['tpAdvanceTax'], l: ['advance / self-assessment'] },
    ].filter((f) => Number(f.val) > 0);

    let verified = 0;
    let errors = 0;
    const actions = [];

    for (const f of fields) {
      const scope = document.querySelector('[data-itd-schedule="' + f.sch + '"]') || document.body;
      const expandBtn = scope.querySelector('button[aria-expanded="false"]');
      if (expandBtn) {
        expandBtn.click();
        await sleep(35);
      }
      const input = resolveInput(scope, f.k, f.l);
      if (!input) {
        actions.push(f.l[0].toUpperCase() + ': ' + formatINR(f.val));
        continue;
      }
      if (dryRun) {
        decorate(input, 'dry-run', 'PREVIEW: ' + formatINR(f.val));
        verified++;
        await sleep(35);
        continue;
      }
      lastUndoSnapshot.push({ el: input, kind: 'input', prev: input.value });
      setReactiveInputValue(input, f.val);
      await sleep(50);
      const readback = input.value.replace(/[^0-9.-]/g, '');
      if (readback === String(Math.round(Number(f.val)))) {
        decorate(input, 'verified', 'FILLED: ' + formatINR(f.val));
        verified++;
      } else {
        decorate(input, 'mismatch', 'MISMATCH');
        errors++;
        actions.push('Verify ' + f.l[0].toUpperCase() + ' (' + formatINR(f.val) + ')');
      }
      await sleep(35);
    }

    const summary =
      verified + '/' + fields.length + ' Fields ' + (dryRun ? 'Matched (Dry-Run)' : 'Verified') + ' · ' + errors + ' Errors';
    showFloatingHud(
      dryRun ? 'DRY-RUN PREVIEW' : 'VERIFICATION SUMMARY',
      summary,
      actions,
      !dryRun && lastUndoSnapshot.length > 0,
    );
    return { ok: true, summary };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'TAX_CALC_UNDO') {
      runUndo();
      sendResponse({ ok: true, summary: 'Last autofill reverted cleanly.' });
      return;
    }
    if (msg.type === 'TAX_CALC_DRY_RUN' || msg.type === 'TAX_CALC_AUTOFILL') {
      if (!verifyPayload(msg.payload)) {
        sendResponse({ ok: false, error: 'Payload signature or checksum invalid.' });
        return;
      }
      executeFill(msg.payload, msg.type === 'TAX_CALC_DRY_RUN').then(sendResponse);
      return true;
    }
  });
})();
`;

const README_INSTALL_TXT = `====================================================================
TAX CALC. — PORTAL AUTOFILL BRIDGE (CHROME / EDGE MANIFEST V3)
Tax Year 2026-27 (Income Tax Act, 2025)
100% Local · Zero Network Requests · Zero Telemetry
====================================================================

3-STEP INSTALLATION GUIDE:

1. UNZIP THIS FOLDER
   Extract "TAX_CALC_ITD_Autofill_Extension_MV3.zip" to a permanent
   folder on your computer (e.g. Documents/tax-calc-itd-autofill).

2. ENABLE DEVELOPER MODE IN CHROME / EDGE / BRAVE
   - Open chrome://extensions (or edge://extensions) in a new tab.
   - Toggle ON "Developer mode" in the top-right corner.

3. LOAD UNPACKED EXTENSION
   - Click "Load unpacked" in the top-left corner.
   - Select the extracted "tax-calc-itd-autofill" folder containing
     manifest.json.
   - Pin "TAX CALC. Portal Autofill Bridge" to your browser toolbar.

HOW TO USE:
1. In TAX CALC. -> FILING CO-PILOT -> Mode 3 (Extension Bridge),
   click "COPY SIGNED AUTOFILL PAYLOAD".
2. Open https://eportal.incometax.gov.in (or test immediately on
   the In-App Mock ITD Portal Sandbox inside TAX CALC.).
3. Open the extension popup, click "LOAD PAYLOAD FROM CLIPBOARD",
   run "DRY-RUN PREVIEW" to inspect matched fields, then click
   "AUTOFILL CURRENT SCREEN".
4. Review the floating Verification Summary HUD and click "Undo Fill"
   at any time if you want to revert values.

PRIVACY & SECURITY:
- Zero external servers, zero analytics, zero API calls.
- All values are checksum-verified locally before touching any input.
- Read-only / auto-calculated ITD boxes are never overwritten.
`;

export function buildExtensionPackageFiles(): ZipFileEntry[] {
  const root = 'tax-calc-itd-autofill';
  return [
    { path: `${root}/manifest.json`, content: MANIFEST_JSON },
    { path: `${root}/popup.html`, content: POPUP_HTML },
    { path: `${root}/popup.js`, content: POPUP_JS },
    { path: `${root}/contentScript.js`, content: CONTENT_SCRIPT_JS },
    { path: `${root}/README_INSTALL.txt`, content: README_INSTALL_TXT },
  ];
}

export function downloadChromeExtensionZip(): void {
  downloadZipArchive(
    'TAX_CALC_ITD_Autofill_Extension_MV3.zip',
    buildExtensionPackageFiles(),
  );
}
