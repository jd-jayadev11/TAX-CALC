import { downloadZipArchive, ZipFileEntry } from '../utils/zipBuilder';

/**
 * Generates the complete, ready-to-unzip Manifest V3 Chrome/Edge Companion Extension
 * ("TAX CALC. Portal Autofill Bridge" v3.0.0) directly in browser memory — zero backend required.
 *
 * Security guarantees enforced in generated extension files:
 * - Zero `innerHTML` with dynamic data (strictly `document.createElement` + `textContent`)
 * - Strict `event.source === window && event.origin === window.location.origin` check on `postMessage`
 * - Dual FNV-1a + DJB2 checksum verification before accepting any clipboard, tab-sync, or message payload
 * - Minimal scoped `host_permissions` limited strictly to ITD e-Filing Portal + localhost/vercel sandbox
 * - Never clicks destructive/navigation buttons (Delete, Cancel, Back, Submit, Logout, E-Verify, Remove, Reset)
 */

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: 'TAX CALC. Portal Autofill Bridge',
    version: '3.0.0',
    description:
      '100% local, zero-server Hands-Free ITR Auto-Pilot (v3.0) with dynamic hash-route choreography, sub-schedule companion auto-fill, Auto-Save/Confirm loops, and live Shadow DOM telemetry dock for eportal.incometax.gov.in (Tax Year 2026-27).',
    permissions: ['activeTab', 'scripting', 'storage', 'clipboardRead'],
    host_permissions: [
      'https://*.incometax.gov.in/*',
      'https://eportal.incometax.gov.in/*',
      'http://localhost:*/*',
      'https://*.vercel.app/*',
    ],
    action: {
      default_title: 'TAX CALC. Autofill Bridge v3.0',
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
      width: 372px;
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
      font-variant-numeric: tabular-nums;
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
    <div class="tag">MV3 AUTO-PILOT v3.0</div>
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

  <button class="btn" id="btn-sync-tab" type="button">Sync from Open TAX CALC. Tab</button>
  <button class="btn" id="btn-clipboard" type="button">Load Payload from Clipboard</button>
  <button class="btn btn-primary" id="btn-autopilot" type="button" disabled>AUTO-FILL ACTIVE SCHEDULES</button>
  <button class="btn" id="btn-autofill" type="button" disabled>Autofill This Screen</button>
  <div class="btn-row">
    <button class="btn" id="btn-dryrun" type="button" disabled>Dry-Run Preview</button>
    <button class="btn" id="btn-undo" type="button" disabled>Undo Last Fill</button>
  </div>

  <div class="status" id="status-box">
    Open TAX CALC. → Filing Co-Pilot for zero-click sync, or load a signed payload from clipboard.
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

  const btnSyncTab = document.getElementById('btn-sync-tab');
  const btnClipboard = document.getElementById('btn-clipboard');
  const btnAutopilot = document.getElementById('btn-autopilot');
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
      return { ok: false, error: 'Payload is not a valid JSON object.' };
    }
    if (candidate.magic !== BRIDGE_MAGIC || candidate.version !== 1) {
      return { ok: false, error: 'Invalid TAX CALC. signature. Re-sync from Filing Co-Pilot.' };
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
      btnAutopilot.disabled = true;
      btnAutofill.disabled = true;
      btnDryrun.disabled = true;
      btnUndo.disabled = true;
      return;
    }
    elProfile.textContent = String(payload.profileName || 'SELF');
    elItr.textContent = String(payload.itrForm || 'ITR-1');
    elRegime.textContent = payload.regime === 'old' ? 'OLD REGIME' : 'NEW REGIME';
    elSchedules.textContent = String(payload.activeScheduleCount || 0) + ' active';
    btnAutopilot.disabled = false;
    btnAutofill.disabled = false;
    btnDryrun.disabled = false;
    btnUndo.disabled = false;
  }

  function saveVerifiedPayload(payload, sourceLabel) {
    chrome.storage.local.set({ [STORAGE_KEY]: payload }, () => {
      renderPayloadSummary(payload);
      setStatus(
        'Verified payload synced (' + sourceLabel + '). Ready for eportal.incometax.gov.in.',
        'ok',
      );
    });
  }

  function syncFromOpenTaxCalcTab(silentIfMissing) {
    if (!chrome.tabs || !chrome.scripting) return;
    chrome.tabs.query({}, (tabs) => {
      if (!tabs || !tabs.length) {
        if (!silentIfMissing) setStatus('No open browser tabs found.', 'warn');
        return;
      }
      let checkedCount = 0;
      let synced = false;
      const candidates = tabs.filter(
        (t) =>
          t.id &&
          typeof t.url === 'string' &&
          (t.url.startsWith('http://localhost:') ||
            t.url.includes('.vercel.app') ||
            t.url.includes('run.app')),
      );
      if (!candidates.length) {
        if (!silentIfMissing) {
          setStatus('No open TAX CALC. tab found. Use "Load Payload from Clipboard" instead.', 'warn');
        }
        return;
      }
      candidates.forEach((tab) => {
        chrome.scripting.executeScript(
          {
            target: { tabId: tab.id },
            func: () => {
              const node = document.getElementById('tax-calc-live-bridge-payload');
              return node ? node.textContent : null;
            },
          },
          (results) => {
            checkedCount++;
            if (synced || chrome.runtime.lastError) {
              if (!synced && checkedCount === candidates.length && !silentIfMissing) {
                setStatus('Open Filing Co-Pilot in TAX CALC. first, then click Sync.', 'warn');
              }
              return;
            }
            const raw = results && results[0] && results[0].result;
            if (raw) {
              try {
                const parsed = JSON.parse(raw);
                const checked = validatePayload(parsed);
                if (checked.ok) {
                  synced = true;
                  saveVerifiedPayload(checked.payload, 'Open TAX CALC. Tab');
                  return;
                }
              } catch {
                // Ignore malformed tag in unrelated tab
              }
            }
            if (!synced && checkedCount === candidates.length && !silentIfMissing) {
              setStatus('Open Filing Co-Pilot in TAX CALC. to expose live sync payload.', 'warn');
            }
          },
        );
      });
    });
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

  btnSyncTab.addEventListener('click', () => syncFromOpenTaxCalcTab(false));

  btnClipboard.addEventListener('click', async () => {
    try {
      const raw = await navigator.clipboard.readText();
      const parsed = JSON.parse(raw);
      const checked = validatePayload(parsed);
      if (!checked.ok) {
        setStatus(checked.error, 'warn');
        return;
      }
      saveVerifiedPayload(checked.payload, 'Clipboard');
    } catch {
      setStatus('Clipboard does not contain valid TAX CALC. signed JSON.', 'warn');
    }
  });

  btnDryrun.addEventListener('click', () => sendToActiveTab('TAX_CALC_DRY_RUN'));
  btnAutopilot.addEventListener('click', () => sendToActiveTab('TAX_CALC_AUTOPILOT'));
  btnAutofill.addEventListener('click', () => sendToActiveTab('TAX_CALC_AUTOFILL'));
  btnUndo.addEventListener('click', () => sendToActiveTab('TAX_CALC_UNDO'));

  chrome.storage.local.get([STORAGE_KEY], (res) => {
    if (res && res[STORAGE_KEY]) {
      const checked = validatePayload(res[STORAGE_KEY]);
      if (checked.ok) {
        renderPayloadSummary(checked.payload);
        setStatus('Signed payload ready. Checking open TAX CALC. tab for updates...', 'ok');
      }
    }
    syncFromOpenTaxCalcTab(true);
  });
})();
`;

const CONTENT_SCRIPT_JS = `(() => {
  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'taxCalcSignedPayload';
  const SELECTOR_MEMORY_KEY = 'taxCalcSelectorMemoryV2';
  const QUEUE_KEY = '__TAX_CALC_AUTOPILOT_V3__';
  const DOCK_HOST_ID = 'tax-calc-mv3-shadow-dock-host';
  const UNSAFE_BUTTON_WORDS = /\\b(delete|cancel|back|submit|remove|reset|logout|log out|proceed to e-verify|e-verify|verify return|preview return)\\b/i;

  let lastUndoSnapshot = [];
  let activePayload = null;
  let armedTapField = null;
  let dockMinimized = false;
  let autoSaveSubCards = true;
  let fieldStatusMap = {};
  let lastSummaryBanner = '';
  let dockPos = { right: 18, bottom: 18 };
  let selectorMemory = {};
  let isStepExecuting = false;
  let autoPilotAbortRequested = false;
  let autoPilotLog = [];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function normalize(str) {
    return String(str || '').toLowerCase().replace(/\\s+/g, ' ').trim();
  }

  function formatINR(num) {
    const rounded = Math.round(Number(num) || 0);
    return '₹' + rounded.toLocaleString('en-IN');
  }

  function parseNormalizedIntegerReadback(rawValue) {
    const cleaned = String(rawValue == null ? '' : rawValue).replace(/[₹,\\s]/g, '');
    if (!cleaned) return null;
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return null;
    return Math.round(num);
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

  function isItdPortalHost() {
    return typeof window !== 'undefined' && window.location.hostname.includes('incometax.gov.in');
  }

  function buildFieldSpecs(payload) {
    const s = (payload && payload.schedules) || {};
    const specs = [
      {
        id: 'regime-opt-out',
        sch: 'regime',
        kind: 'radio',
        label: 'Opt Out New Regime u/s 115BAC(6)',
        val: payload.optingOutNewRegime,
        dp: ['FilingStatus.OptOldRegimeCurrAY', 'OptOutNewTaxRegime', '115BAC'],
        k: ['optOutNewRegime'],
        l: ['opting out of new tax regime', '115bac(6)'],
      },
    ];

    if (s.salary && s.salary.active) {
      if (Number(s.salary.sec17_1) > 0)
        specs.push({ id: 'sal-17-1', sch: 'salary', kind: 'number', label: 'Salary u/s 17(1)', val: s.salary.sec17_1, dp: ['Salaries.Salary', 'Sec17_1'], k: ['salarySec17_1', 'salary', 'sec17_1'], l: ['17(1)', 'salary as per provisions'] });
      if (Number(s.salary.sec17_2) > 0)
        specs.push({ id: 'sal-17-2', sch: 'salary', kind: 'number', label: 'Perquisites u/s 17(2)', val: s.salary.sec17_2, dp: ['Salaries.ValueOfPerquisites', 'PerquisitesValue'], k: ['perquisitesSec17_2', 'perquisites', 'sec17_2'], l: ['17(2)', 'value of perquisites'] });
      if (Number(s.salary.sec17_3) > 0)
        specs.push({ id: 'sal-17-3', sch: 'salary', kind: 'number', label: 'Profits in Lieu u/s 17(3)', val: s.salary.sec17_3, dp: ['Salaries.ProfitsInLieuOfSalary'], k: ['profitsSec17_3', 'profitsInLieu', 'sec17_3'], l: ['17(3)', 'profits in lieu'] });
      if (Number(s.salary.hra10_13A) > 0)
        specs.push({ id: 'sal-hra-10-13a', sch: 'salary', kind: 'sec10', code: '10(13A)', label: 'HRA u/s 10(13A)', val: s.salary.hra10_13A, dp: ['AllwncExemptUs10Dtls.0.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'], k: ['sec10_13A'], l: ['10(13a)'] });
      if (Number(s.salary.lta10_5) > 0)
        specs.push({ id: 'sal-lta-10-5', sch: 'salary', kind: 'sec10', code: '10(5)', label: 'LTA u/s 10(5)', val: s.salary.lta10_5, dp: ['AllwncExemptUs10Dtls.1.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'], k: ['sec10_5'], l: ['10(5)'] });
      if (Number(s.salary.professionalTax16_iii) > 0)
        specs.push({ id: 'sal-pt-16-iii', sch: 'salary', kind: 'number', label: 'Professional Tax u/s 16(iii)', val: s.salary.professionalTax16_iii, dp: ['ProfessionalTaxUs16iii', 'TaxOnEmployment'], k: ['profTax16_iii', 'professionalTax', 'sec16_iii'], l: ['16(iii)', 'professional tax'] });
    }

    if (s.houseProperty && s.houseProperty.active) {
      if (Number(s.houseProperty.grossRent) > 0)
        specs.push({ id: 'hp-gross-rent', sch: 'houseProperty', kind: 'number', label: 'HP Gross Rent', val: s.houseProperty.grossRent, dp: ['PropertyDetails.0.GrossRentReceived', 'GrossRentReceived', 'AnnualOfLetableValue'], k: ['hpGrossRent', 'grossRentReceived'], l: ['annual value / gross rent', 'gross rent'] });
      if (Number(s.houseProperty.municipalTaxes) > 0)
        specs.push({ id: 'hp-muni-tax', sch: 'houseProperty', kind: 'number', label: 'Municipal Taxes', val: s.houseProperty.municipalTaxes, dp: ['PropertyDetails.0.TaxPaidlocalAuth', 'TaxPaidlocalAuth'], k: ['hpMunicipalTax', 'taxPaidLocalAuth'], l: ['municipal taxes', 'local authorities'] });
      if (Number(s.houseProperty.homeLoanInterest24b) > 0)
        specs.push({ id: 'hp-24b', sch: 'houseProperty', kind: 'number', label: '24(b) Home Loan Interest', val: s.houseProperty.homeLoanInterest24b, dp: ['PropertyDetails.0.InterestPayable', 'InterestPayable'], k: ['hpInterest24b', 'interestPayable24b'], l: ['24(b)', 'interest payable on borrowed capital'] });
    }

    if (s.business && s.business.active) {
      if (Number(s.business.grossReceipts44ADA) > 0)
        specs.push({ id: 'bp-44ada-gross', sch: 'business', kind: 'number', label: 'Gross Receipts u/s 44ADA', val: s.business.grossReceipts44ADA, dp: ['NatOfBus44ADA.GrsReceipt', 'PARTA_PL_Gr293.GrsReceipt', 'GrossReceipts'], k: ['bpGrossReceipts44ADA', 'grossReceipts44ADA', 'totalGrossReceipts44ADA'], l: ['gross receipts u/s 44ada', 'gross receipts 44ada'] });
      if (Number(s.business.deemedProfit44ADA) > 0)
        specs.push({ id: 'bp-44ada-profit', sch: 'business', kind: 'number', label: 'Presumptive Income u/s 44ADA', val: s.business.deemedProfit44ADA, dp: ['NatOfBus44ADA.PresumptiveInc44ADA', 'PresumptiveInc44ADA', 'TotPresumptiveInc44ADA'], k: ['bpDeemedProfit44ADA', 'deemedProfit44ADA', 'presumptiveIncome44ADA'], l: ['presumptive income u/s 44ada', 'deemed profit 44ada'] });
      if (Number(s.business.digitalTurnover44AD) > 0)
        specs.push({ id: 'bp-44ad-digital', sch: 'business', kind: 'number', label: '6% Digital Turnover 44AD', val: s.business.digitalTurnover44AD, dp: ['NatOfBus44AD.GrsTrnovrBank', 'PARTA_PL_Gr269.GrsTrnovrBank', 'GrsTrnovrBank'], k: ['bpDigitalTurnover44AD', 'digitalTurnover44AD', 'digitalReceipts44AD'], l: ['6% digital turnover 44ad', 'digital turnover u/s 44ad'] });
      if (Number(s.business.cashTurnover44AD) > 0)
        specs.push({ id: 'bp-44ad-cash', sch: 'business', kind: 'number', label: '8% Other Turnover 44AD', val: s.business.cashTurnover44AD, dp: ['NatOfBus44AD.GrsTrnovrAnyOthMode', 'PARTA_PL_Gr269.GrsTrnovrAnyOthMode', 'GrsTrnovrAnyOthMode'], k: ['bpCashTurnover44AD', 'cashTurnover44AD', 'cashReceipts44AD'], l: ['8% other turnover 44ad', 'cash turnover u/s 44ad'] });
      if (Number(s.business.fnoNetProfit) !== 0)
        specs.push({ id: 'bp-fno', sch: 'business', kind: 'number', label: 'F&O / Non-Speculative Profit', val: s.business.fnoNetProfit, dp: ['BusinessIncOthThanSpec', 'BusinessIncOthThanSpec.NetPLBusOthThanSpec'], k: ['bpFnoNetProfit', 'fnoNetProfit', 'nonSpeculativeProfit'], l: ['f&o / non-speculative profit', 'non-speculative business'] });
      if (Number(s.business.intradaySpeculativeProfit) !== 0)
        specs.push({ id: 'bp-intraday', sch: 'business', kind: 'number', label: 'Speculative / Intraday Profit', val: s.business.intradaySpeculativeProfit, dp: ['SpeculativeInc.NetPLFromSpecBus', 'NetPLFromSpecBus', 'SpeculativeInc', 'IntraDay', 'TurnOverSpecAct'], k: ['bpIntradayProfit', 'intradaySpeculativeProfit', 'speculativeProfit'], l: ['speculative activity / intraday', 'speculative business'] });
      if (Number(s.business.regularBooksProfit) !== 0)
        specs.push({ id: 'bp-regular', sch: 'business', kind: 'number', label: 'Regular Books Net Profit', val: s.business.regularBooksProfit, dp: ['ProfitBeforeTax', 'PresumptiveInc44AD'], k: ['bpRegularProfit', 'regularBooksProfit', 'profitBeforeTaxBP'], l: ['regular books net profit', 'profit before tax bp'] });
    }

    if (s.capitalGains && s.capitalGains.active) {
      if (Number(s.capitalGains.stcg111A) > 0)
        specs.push({ id: 'cg-111a', sch: 'capitalGains', kind: 'number', label: 'STCG u/s 111A (20%)', val: s.capitalGains.stcg111A, dp: ['ShortTermCapGainFor23.EquityMFonSTT', 'EquityMFonSTT', 'SaleOnOtherAssets'], k: ['cgStcg111A', 'stcg111A'], l: ['111a', 'short-term equity'] });
      if (Number(s.capitalGains.ltcg112A) > 0)
        specs.push({ id: 'cg-112a', sch: 'capitalGains', kind: 'number', label: 'LTCG u/s 112A (12.5%)', val: s.capitalGains.ltcg112A, dp: ['LongTermCapGain23.SaleOfEquityShareUs112A', 'SaleOfEquityShareUs112A', 'Schedule112ADtls.0.FullValueConsd', 'Schedule112ADtls'], k: ['cgLtcg112A', 'ltcg112A'], l: ['112a', 'long-term equity'] });
      const other112 = Number(s.capitalGains.otherLtcg112 || 0) + Number(s.capitalGains.realEstateLtcg || 0);
      if (other112 > 0)
        specs.push({ id: 'cg-112-other', sch: 'capitalGains', kind: 'number', label: 'Other LTCG u/s 112', val: other112, dp: ['LongTermCapGain23.SaleofLandBuildDtls', 'SaleofLandBuildDtls', 'Proviso112Applicable'], k: ['cgOtherLtcg112', 'otherLtcg112'], l: ['other ltcg u/s 112', 'property / gold ltcg'] });
      if (Number(s.capitalGains.debtOtherStcg) > 0)
        specs.push({ id: 'cg-debt', sch: 'capitalGains', kind: 'number', label: 'STCG Debt / Sec 50AA', val: s.capitalGains.debtOtherStcg, dp: ['ShortTermCapGainFor23.SaleOnOtherAssets', 'SaleOnOtherAssets'], k: ['cgDebtStcg', 'stcgOther50AA'], l: ['50aa', 'debt mf'] });
      if (Number(s.capitalGains.cryptoVda) > 0)
        specs.push({ id: 'cg-vda', sch: 'capitalGains', kind: 'number', label: 'VDA / Crypto u/s 115BBH', val: s.capitalGains.cryptoVda, dp: ['ScheduleVDADtls.0.ConsdRecv', 'ScheduleVDADtls.ConsdRecv', 'ScheduleVDADtls', 'CostAcq'], k: ['cgCryptoVda', 'vda115BBH'], l: ['115bbh', 'virtual digital assets'] });
      if (Number(s.capitalGains.exemptionsTotal) > 0)
        specs.push({ id: 'cg-exempt', sch: 'capitalGains', kind: 'number', label: 'CG Exemptions (54/54F/54EC)', val: s.capitalGains.exemptionsTotal, dp: ['DeducClaimDtlsUs54', 'DeducClaimDtlsUs54EC', 'DeducClaimDtlsUs54F'], k: ['cgExemptions', 'sec54Exemption'], l: ['sec 54', '54f', '54ec'] });
    }

    if (s.otherSources && s.otherSources.active) {
      if (Number(s.otherSources.savingsInterest) > 0)
        specs.push({ id: 'os-savings', sch: 'otherSources', kind: 'number', label: 'Savings Bank Interest', val: s.otherSources.savingsInterest, dp: ['IncOthThanOwnRaceHorse.InterestGross.FromSavBank', 'InterestGross.FromSavBank', 'SavBankInt'], k: ['osSavingsInterest', 'savingsBankInterest'], l: ['savings bank interest', 'saving bank'] });
      if (Number(s.otherSources.depositInterest) > 0)
        specs.push({ id: 'os-deposit', sch: 'otherSources', kind: 'number', label: 'Deposit Interest (FD/RD)', val: s.otherSources.depositInterest, dp: ['IncOthThanOwnRaceHorse.InterestGross.FromTermDeposit', 'InterestGross.FromTermDeposit', 'DepositInt'], k: ['osDepositInterest', 'depositInterest'], l: ['deposit interest', 'fd / rd'] });
      if (Number(s.otherSources.dividends) > 0)
        specs.push({ id: 'os-dividends', sch: 'otherSources', kind: 'number', label: 'Dividend Income', val: s.otherSources.dividends, dp: ['IncOthThanOwnRaceHorse.DividendGross', 'DividendGross', 'DividendIncOthThan222e'], k: ['osDividends', 'dividendIncome'], l: ['dividend income'] });
      if (Number(s.otherSources.familyPension) > 0)
        specs.push({ id: 'os-family-pension', sch: 'otherSources', kind: 'number', label: 'Family Pension', val: s.otherSources.familyPension, dp: ['IncOthThanOwnRaceHorse.FamilyPension', 'FamilyPension'], k: ['osFamilyPension', 'familyPension'], l: ['family pension'] });
      if (Number(s.otherSources.taxableGifts) > 0)
        specs.push({ id: 'os-gifts', sch: 'otherSources', kind: 'number', label: 'Taxable Gifts 56(2)(x)', val: s.otherSources.taxableGifts, dp: ['OthersIncDtls', 'Sec56_2_x'], k: ['osTaxableGifts', 'gifts56_2_x'], l: ['56(2)(x)', 'taxable gifts'] });
      if (Number(s.otherSources.lottery115BB) > 0)
        specs.push({ id: 'os-lottery', sch: 'otherSources', kind: 'number', label: 'Lottery / Gaming 115BB', val: s.otherSources.lottery115BB, dp: ['IncChargblSplRateOS.LotteryWinnings115BB', 'WinFromLotteries', 'OnlineGames115BBJ'], k: ['osLottery115BB', 'lottery115BB'], l: ['115bb', 'lottery'] });
    }

    if (s.deductionsVIA && s.deductionsVIA.active) {
      if (Number(s.deductionsVIA.sec80C) > 0)
        specs.push({ id: 'via-80c', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80C Investments', val: s.deductionsVIA.sec80C, dp: ['UsrDeductUndChapVIA.Section80C', 'Section80C'], k: ['ded80C', 'sec80C'], l: ['80c'] });
      if (Number(s.deductionsVIA.sec80CCD1B) > 0)
        specs.push({ id: 'via-80ccd1b', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80CCD(1B) NPS', val: s.deductionsVIA.sec80CCD1B, dp: ['UsrDeductUndChapVIA.Section80CCD1B', 'Section80CCD1B', 'PRANDtls'], k: ['ded80CCD1B', 'sec80CCD1B'], l: ['80ccd(1b)'] });
      if (Number(s.deductionsVIA.sec80CCD2) > 0)
        specs.push({ id: 'via-80ccd2', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80CCD(2) Emp NPS', val: s.deductionsVIA.sec80CCD2, dp: ['UsrDeductUndChapVIA.Section80CCD2', 'Section80CCD2', 'Section80CCDEmployer'], k: ['ded80CCD2', 'sec80CCD2'], l: ['80ccd(2)'] });
      if (Number(s.deductionsVIA.sec80D) > 0)
        specs.push({ id: 'via-80d', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80D Health', val: s.deductionsVIA.sec80D, dp: ['UsrDeductUndChapVIA.Section80D', 'Section80D', 'Sec80DSelfFamSrCtznHealth'], k: ['ded80D', 'sec80D'], l: ['80d'] });
      if (Number(s.deductionsVIA.sec80E) > 0)
        specs.push({ id: 'via-80e', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80E Edu Loan', val: s.deductionsVIA.sec80E, dp: ['UsrDeductUndChapVIA.Section80E', 'Section80E', 'Schedule80EDtls'], k: ['ded80E', 'sec80E'], l: ['80e'] });
      if (Number(s.deductionsVIA.sec80TTA) > 0)
        specs.push({ id: 'via-80tta', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80TTA Savings', val: s.deductionsVIA.sec80TTA, dp: ['UsrDeductUndChapVIA.Section80TTA', 'Section80TTA'], k: ['ded80TTA', 'sec80TTA'], l: ['80tta'] });
      if (Number(s.deductionsVIA.sec80TTB) > 0)
        specs.push({ id: 'via-80ttb', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80TTB Senior', val: s.deductionsVIA.sec80TTB, dp: ['UsrDeductUndChapVIA.Section80TTB', 'Section80TTB'], k: ['ded80TTB', 'sec80TTB'], l: ['80ttb'] });
      if (Number(s.deductionsVIA.sec80G) > 0)
        specs.push({ id: 'via-80g', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80G Donations', val: s.deductionsVIA.sec80G, dp: ['UsrDeductUndChapVIA.Section80G', 'Section80G'], k: ['ded80G', 'sec80G'], l: ['80g'] });
      if (Number(s.deductionsVIA.sec80GG) > 0)
        specs.push({ id: 'via-80gg', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80GG Rent', val: s.deductionsVIA.sec80GG, dp: ['UsrDeductUndChapVIA.Section80GG', 'Section80GG'], k: ['ded80GG', 'sec80GG'], l: ['80gg'] });
      if (Number(s.deductionsVIA.sec80U_DD) > 0)
        specs.push({ id: 'via-80udd', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80U / 80DD', val: s.deductionsVIA.sec80U_DD, dp: ['UsrDeductUndChapVIA.Section80U', 'UsrDeductUndChapVIA.Section80DD'], k: ['ded80U', 'ded80DD', 'sec80U_DD'], l: ['80u', '80dd'] });
    }

    if (s.taxesPaid && s.taxesPaid.active) {
      if (Number(s.taxesPaid.tdsSalary) > 0)
        specs.push({ id: 'tp-tds-sal', sch: 'taxesPaid', kind: 'number', label: 'TDS Salary (TDS1)', val: s.taxesPaid.tdsSalary, dp: ['TDSonSalary.0.TotalTDSSal', 'TotalTDSSal', 'IncChrgSal'], k: ['tpTdsSalary', 'tdsSalary'], l: ['tds on salary', 'schedule tds1'] });
      if (Number(s.taxesPaid.tdsOther) > 0)
        specs.push({ id: 'tp-tds-oth', sch: 'taxesPaid', kind: 'number', label: 'TDS Other (TDS2)', val: s.taxesPaid.tdsOther, dp: ['TDSOthThanSalaryDtls.0.AmtClaimed', 'TDSOthThanSalaryDtls'], k: ['tpTdsOther', 'tdsOther'], l: ['tds other than salary', 'tds2'] });
      if (Number(s.taxesPaid.tcs) > 0)
        specs.push({ id: 'tp-tcs', sch: 'taxesPaid', kind: 'number', label: 'TCS Collected', val: s.taxesPaid.tcs, dp: ['ScheduleTCS.TCS', 'ScheduleTCS'], k: ['tpTcs', 'tcsCollected'], l: ['schedule tcs', 'tax collected'] });
      if (Number(s.taxesPaid.advanceAndSelfAssessment) > 0)
        specs.push({ id: 'tp-adv', sch: 'taxesPaid', kind: 'number', label: 'Advance / SA Tax', val: s.taxesPaid.advanceAndSelfAssessment, dp: ['ScheduleIT.TaxPayment.0.Amt', 'TaxPayment.0.Amt', 'ScheduleIT'], k: ['tpAdvanceTax', 'advanceTaxPaid'], l: ['advance / self-assessment', 'challan 280'] });
    }

    return specs;
  }

  function isEditableInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (el.disabled || el.readOnly || el.type === 'hidden') return false;
    if (el.type === 'radio' || el.type === 'checkbox') return true;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden';
  }

  function isRadioChecked(el) {
    if (el.checked) return true;
    const matRadio = el.closest('mat-radio-button, .mdc-radio');
    return Boolean(
      matRadio &&
        (matRadio.classList.contains('mat-radio-checked') ||
          matRadio.classList.contains('mdc-radio--checked')),
    );
  }

  function clickRadioTarget(el) {
    const target = el.closest('mat-radio-button, .mdc-form-field, label') || el;
    target.click();
    if (!isRadioChecked(el)) el.click();
  }

  function setReactiveInputValue(el, rawValue) {
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    el.focus();
    el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    const trimmed = typeof rawValue === 'string' ? rawValue.trim() : String(rawValue);
    let str = trimmed;
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
      str = String(Math.round(rawValue));
    } else if (trimmed !== '') {
      const parsed = parseNormalizedIntegerReadback(trimmed);
      if (parsed !== null && /^[-+]?[₹,\\s\\d]+(\\.\\d+)?$/.test(trimmed)) {
        str = String(parsed);
      }
    }
    el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '0' }));
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(el, str);
    else el.value = str;
    if (typeof InputEvent !== 'undefined') {
      el.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: str }));
    } else {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: '0' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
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
    el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    return el.value === opt.value;
  }

  async function setMaterialSelectValue(triggerEl, code) {
    const targetNorm = normalize(code);
    triggerEl.click();
    const option = await new Promise((resolve) => {
      const findOption = () => {
        const options = Array.from(
          document.querySelectorAll('.cdk-overlay-container mat-option, .cdk-overlay-container [role="option"], [role="listbox"] [role="option"]'),
        );
        return options.find((opt) => normalize(opt.textContent).includes(targetNorm)) || null;
      };
      const immediate = findOption();
      if (immediate) return resolve(immediate);
      const observer = new MutationObserver(() => {
        const found = findOption();
        if (found) {
          observer.disconnect();
          resolve(found);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(findOption());
      }, 180);
    });
    if (!option) return false;
    option.click();
    await sleep(50);
    return true;
  }

  async function ensureScheduleExpanded(scheduleKey) {
    const section = document.querySelector('[data-itd-schedule="' + scheduleKey + '"]');
    if (!section) return { scope: document.body, schedulePresent: false };
    const toggle = section.querySelector('button[aria-expanded="false"], mat-expansion-panel-header[aria-expanded="false"]');
    if (toggle) {
      toggle.click();
      await sleep(50);
    }
    const editableInputs = Array.from(section.querySelectorAll('input')).filter(
      (el) => isEditableInput(el) && el.type !== 'radio',
    );
    if (editableInputs.length === 0 && scheduleKey !== 'regime') {
      const editBtn = Array.from(section.querySelectorAll('button')).find((btn) => {
        const txt = normalize(btn.textContent);
        if (!txt || UNSAFE_BUTTON_WORDS.test(txt)) return false;
        return txt === 'edit' || txt === 'edit details' || txt === 'add details';
      });
      if (editBtn) {
        editBtn.click();
        await new Promise((resolve) => {
          const observer = new MutationObserver(() => {
            if (Array.from(section.querySelectorAll('input')).some((el) => isEditableInput(el))) {
              observer.disconnect();
              resolve();
            }
          });
          observer.observe(section, { childList: true, subtree: true });
          setTimeout(() => {
            observer.disconnect();
            resolve();
          }, 150);
        });
      }
    }
    return { scope: section, schedulePresent: true };
  }

  async function waitForNewSec10Row(scope, prevCount) {
    return new Promise((resolve) => {
      const check = () => {
        const rows = scope.querySelectorAll('[data-itd-sec10-row]');
        return rows.length > prevCount ? rows[rows.length - 1] : null;
      };
      const immediate = check();
      if (immediate) return resolve(immediate);
      const observer = new MutationObserver(() => {
        const found = check();
        if (found) {
          observer.disconnect();
          resolve(found);
        }
      });
      observer.observe(scope, { childList: true, subtree: true });
      setTimeout(() => {
        observer.disconnect();
        resolve(check());
      }, 150);
    });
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
    const isDiff = mode === 'verified' && String(text || '').startsWith('UPDATED PREFILL');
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
    badge.style.background = isDiff ? 'rgba(217,119,6,0.16)' : mode === 'verified' ? 'rgba(5,150,105,0.14)' : mode === 'dry-run' ? 'rgba(37,99,235,0.12)' : 'rgba(220,38,38,0.12)';
    badge.style.color = isDiff ? '#d97706' : mode === 'verified' ? '#059669' : mode === 'dry-run' ? '#2563eb' : '#dc2626';
    const slot = host.querySelector('[data-itd-badge-slot]') || el.parentElement;
    if (slot) slot.appendChild(badge);
  }

  function normalizeSchemaAttr(raw) {
    return String(raw || '').toLowerCase().replace(/\\[\\d+\\]/g, '').replace(/\\.\\d+\\./g, '.').replace(/\\.\\d+$/g, '').trim();
  }

  // Tier-0 Exact CBDT JSON Schema dot-path resolver (name / id dot-paths incl. .0. array indices)
  function resolveBySchemaDotPath(scope, dotPathPatterns) {
    if (!dotPathPatterns || !dotPathPatterns.length) return null;
    const candidates = Array.from(scope.querySelectorAll('input')).filter(
      (el) => isEditableInput(el) && el.type !== 'radio' && el.type !== 'checkbox',
    );
    for (const pat of dotPathPatterns) {
      const rawPat = String(pat || '').toLowerCase().trim();
      const normPat = normalizeSchemaAttr(pat);
      if (!rawPat) continue;
      const exact = candidates.find((el) => {
        const n = String(el.getAttribute('name') || '').toLowerCase().trim();
        const id = String(el.getAttribute('id') || '').toLowerCase().trim();
        return n === rawPat || id === rawPat;
      });
      if (exact) return exact;
      const suffix = candidates.find((el) => {
        const nRaw = String(el.getAttribute('name') || '').toLowerCase().trim();
        const idRaw = String(el.getAttribute('id') || '').toLowerCase().trim();
        const nNorm = normalizeSchemaAttr(nRaw);
        const idNorm = normalizeSchemaAttr(idRaw);
        return (
          (nRaw && (nRaw.endsWith('.' + rawPat) || nRaw.endsWith(rawPat))) ||
          (idRaw && (idRaw.endsWith('.' + rawPat) || idRaw.endsWith(rawPat))) ||
          (nNorm && (nNorm === normPat || nNorm.endsWith('.' + normPat))) ||
          (idNorm && (idNorm === normPat || idNorm.endsWith('.' + normPat)))
        );
      });
      if (suffix) return suffix;
    }
    return null;
  }

  function rememberSelector(specId, el) {
    const key = el.getAttribute('name') || el.getAttribute('id') || el.getAttribute('formcontrolname');
    if (!specId || !key) return;
    selectorMemory[specId] = String(key);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ [SELECTOR_MEMORY_KEY]: selectorMemory });
      }
    } catch {
      // Ignore storage write errors on invalidated context
    }
  }

  function resolveInput(scope, tier1Keys, tier2Labels, schemaDotPaths, specId) {
    // Self-learning selector memory override from user Tap-to-Fill sessions
    if (specId && selectorMemory[specId]) {
      const memKey = String(selectorMemory[specId]).replace(/"/g, '\\\\"');
      const memHit =
        scope.querySelector('input[name="' + memKey + '"]') ||
        scope.querySelector('input[id="' + memKey + '"]') ||
        scope.querySelector('input[formcontrolname="' + memKey + '"]');
      if (isEditableInput(memHit) && memHit.type !== 'radio' && memHit.type !== 'checkbox') return memHit;
    }
    // Tier 0: Exact CBDT JSON Schema dot-path resolver
    const schemaHit = resolveBySchemaDotPath(scope, schemaDotPaths);
    if (schemaHit) return schemaHit;
    // Tier 1: Explicit Angular formcontrolname / data-itd-field / name / id / aria-label
    for (const key of tier1Keys) {
      const escaped = key.replace(/"/g, '\\\\"');
      const selectors = [
        'input[formcontrolname="' + escaped + '"]',
        'input[data-itd-field="' + escaped + '"]',
        'input[name="' + escaped + '"]',
        'input[id="' + escaped + '"]',
        'input[aria-label*="' + escaped + '" i]',
      ];
      for (const sel of selectors) {
        const hit = scope.querySelector(sel);
        if (isEditableInput(hit) && hit.type !== 'radio' && hit.type !== 'checkbox') return hit;
      }
    }
    // Tier 2: Bottom-Up smallest container row climber
    const containers = Array.from(
      scope.querySelectorAll('mat-form-field, [data-itd-row], .itd-field-row, tr, .form-group, .row, .card-body, label'),
    );
    for (const lbl of tier2Labels) {
      const needle = normalize(lbl);
      let best = null;
      for (const container of containers) {
        const text = normalize(container.textContent);
        if (!text.includes(needle)) continue;
        const inputs = Array.from(container.querySelectorAll('input')).filter(
          (el) => isEditableInput(el) && el.type !== 'radio' && el.type !== 'checkbox',
        );
        if (inputs.length === 1) {
          if (!best || text.length < best.len) {
            best = { input: inputs[0], len: text.length };
          }
        }
      }
      if (best) return best.input;
    }
    return null;
  }

  // ---- v3.0 True Hands-Free Live ITD Portal Auto-Pilot Choreographer ----
  const SCHEDULE_ROUTE_ORDER = ['salary', 'houseProperty', 'business', 'capitalGains', 'otherSources', 'deductionsVIA'];
  const SCHEDULE_ROUTE_HINTS = {
    salary: 'schedules',
    houseProperty: 'schedulehp',
    business: 'parta_pl',
    capitalGains: 'schedulecgfor23',
    otherSources: 'scheduleos',
    deductionsVIA: 'schedulevia',
  };

  function readQueueState() {
    try {
      const raw = window.sessionStorage.getItem(QUEUE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeQueueState(q) {
    try {
      if (!q) window.sessionStorage.removeItem(QUEUE_KEY);
      else window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(q));
    } catch {
      // Ignore sessionStorage restrictions
    }
  }

  function pushTelemetry(message) {
    const clean = String(message || '').trim();
    if (!clean) return;
    autoPilotLog.push(clean);
    if (autoPilotLog.length > 40) {
      autoPilotLog = autoPilotLog.slice(autoPilotLog.length - 40);
    }
    lastSummaryBanner = clean;
    const q = readQueueState();
    if (q && q.active) {
      q.log = autoPilotLog;
      q.updatedAt = Date.now();
      writeQueueState(q);
    }
    renderShadowDock();
  }

  function isExcludedChrome(el) {
    return Boolean(el && el.closest('app-header, app-navbar, app-footer, .modal.fade, #' + DOCK_HOST_ID));
  }

  function isBlacklistedAction(el) {
    if (!el) return true;
    if (el.closest('.deleteButtonDark, [class*="delete"], app-delete-confirmation-dialog')) return true;
    const cls = String(el.className || '');
    if (/deleteButtonDark|delete/i.test(cls)) return true;
    const txt = normalize(el.textContent || el.getAttribute('aria-label') || '');
    if (txt && UNSAFE_BUTTON_WORDS.test(txt)) return true;
    return false;
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isPortalLoaderVisible() {
    const loaders = Array.from(
      document.querySelectorAll('lib-loader, lib-loader-dialog, lib-loader-dialog2, app-loader, .spinner'),
    );
    return loaders.some((el) => isElementVisible(el));
  }

  async function waitForPortalIdle(timeoutMs) {
    const deadline = Date.now() + (timeoutMs || 6000);
    await sleep(160);
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      tryAutoConfirmSafeDialog();
      if (!isPortalLoaderVisible()) return true;
      await sleep(180);
    }
    return !isPortalLoaderVisible();
  }

  async function expandAllPanels() {
    const scope = document.querySelector('app-itr-online, main') || document.body;
    const expandLinks = Array.from(scope.querySelectorAll('a, button, span')).filter((el) => {
      if (isExcludedChrome(el) || isBlacklistedAction(el) || !isElementVisible(el)) return false;
      return /^expand\\s+all$/i.test(normalize(el.textContent));
    });
    if (expandLinks.length > 0) {
      for (const el of expandLinks) {
        el.click();
        await sleep(60);
      }
      await sleep(280);
    }
    const headers = Array.from(
      scope.querySelectorAll('mat-expansion-panel:not(.mat-expanded) mat-expansion-panel-header, [aria-expanded="false"]'),
    ).filter((h) => !isExcludedChrome(h) && !isBlacklistedAction(h) && isElementVisible(h));
    for (const h of headers) {
      h.click();
      await sleep(20);
    }
    if (headers.length > 0) await sleep(280);
  }

  function tryAutoConfirmSafeDialog() {
    const dialogs = Array.from(
      document.querySelectorAll('lib-custom-popup-dialog, lib-general-disclaimer-dialog, mat-dialog-container, [role="dialog"], .modal.show'),
    );
    for (const dlg of dialogs) {
      if (dlg.tagName === 'APP-DELETE-CONFIRMATION-DIALOG' || dlg.querySelector('app-delete-confirmation-dialog')) continue;
      if (!isElementVisible(dlg)) continue;
      const btns = Array.from(dlg.querySelectorAll('button')).filter((b) => !isBlacklistedAction(b) && !b.disabled && isElementVisible(b));
      const safeOk = btns.find((b) => {
        const t = normalize(b.textContent);
        return t === 'yes' || t === 'ok' || t === 'proceed' || t === 'skip the questions' || t === 'continue';
      });
      if (safeOk) {
        safeOk.click();
        return true;
      }
    }
    return false;
  }

  function getBaseHash(payload) {
    const h = String(window.location.hash || '');
    const m = h.match(/^(#\\/[^/]+\\/fo-itr[1-4][^/]*\\/)/i) || h.match(/^(#\\/.*\\/fo-itr[^/]*\\/)/i);
    if (m && m[1]) return m[1];
    const form = String((payload && payload.itrForm) || 'ITR-1').toUpperCase();
    const num = form.includes('3') ? '3' : form.includes('2') ? '2' : form.includes('4') ? '4' : '1';
    return '#/foreturns-ay26/fo-itr' + num + '-ay2026/';
  }

  function findActiveScheduleKeyFromRoute() {
    const href = String(window.location.href || '').toLowerCase();
    if (href.includes('fo-schedules-summary')) return 'summary';
    if (href.includes('parta_gen') || href.includes('personal_information')) return 'regime';
    for (const key of SCHEDULE_ROUTE_ORDER) {
      const hint = SCHEDULE_ROUTE_HINTS[key];
      if (href.includes(hint)) return key;
    }
    if (href.includes('itr3schedulebp')) return 'business';
    if (href.includes('schedule112a') || href.includes('schedulevda')) return 'capitalGains';
    if (href.includes('schedule80')) return 'deductionsVIA';
    return null;
  }

  function countActiveSchedules(payload) {
    if (!payload || !payload.schedules) return 0;
    return SCHEDULE_ROUTE_ORDER.filter((k) => Boolean(payload.schedules[k] && payload.schedules[k].active)).length;
  }

  async function navigateToRoute(payload, relRoute, tileHint) {
    const base = getBaseHash(payload);
    const targetHash = base + relRoute;
    const targetNorm = relRoute.toLowerCase();
    if (String(window.location.hash || '').toLowerCase() !== targetHash.toLowerCase()) {
      window.location.hash = targetHash;
      await sleep(360);
    }
    await waitForPortalIdle(5500);
    tryAutoConfirmSafeDialog();
    const curHash = String(window.location.hash || '').toLowerCase();
    if (relRoute !== 'fo-schedules-summary' && curHash.includes('fo-schedules-summary') && tileHint) {
      const cards = Array.from(document.querySelectorAll('main a, main button, app-itr-online a, app-itr-online button, .card, mat-card')).filter(
        (el) => !isExcludedChrome(el) && !isBlacklistedAction(el) && isElementVisible(el),
      );
      const hintLower = String(tileHint).toLowerCase();
      const hit = cards.find((el) => {
        const t = normalize(el.textContent);
        const h = String(el.getAttribute('href') || el.getAttribute('routerlink') || '').toLowerCase();
        return h.includes(hintLower) || h.includes(targetNorm) || t.includes(hintLower);
      });
      if (hit) {
        hit.click();
        await sleep(380);
        await waitForPortalIdle(5500);
        tryAutoConfirmSafeDialog();
      }
    }
  }

  async function clickSafeSubFormSaveButton(scope) {
    const root = scope || document.querySelector('app-itr-online, main') || document;
    const btns = Array.from(root.querySelectorAll('button')).filter(
      (b) => !isExcludedChrome(b) && !isBlacklistedAction(b) && !b.disabled && isElementVisible(b),
    );
    const saveBtn = btns.find((b) => {
      const t = normalize(b.textContent);
      return t === 'save' || t === 'add' || t === 'save details' || t === 'save & continue';
    });
    if (saveBtn) {
      saveBtn.click();
      await sleep(320);
      await waitForPortalIdle(4000);
      tryAutoConfirmSafeDialog();
      return true;
    }
    return false;
  }

  async function clickScheduleConfirmButton(scope) {
    const root = scope || document.querySelector('app-itr-online, main') || document;
    const btns = Array.from(root.querySelectorAll('button')).filter(
      (b) => !isExcludedChrome(b) && !isBlacklistedAction(b) && !b.disabled && isElementVisible(b),
    );
    const confirmBtn = btns.find((b) => normalize(b.textContent) === 'confirm');
    if (confirmBtn) {
      confirmBtn.click();
      await sleep(420);
      await waitForPortalIdle(4500);
      tryAutoConfirmSafeDialog();
      return true;
    }
    return false;
  }

  async function waitForSubPanelMount(timeoutMs) {
    return new Promise((resolve) => {
      const hasEditable = () =>
        Array.from(document.querySelectorAll('main input, app-itr-online input, input')).some(
          (el) => !isExcludedChrome(el) && isEditableInput(el) && el.type !== 'radio',
        );
      if (hasEditable()) return resolve(true);
      const obs = new MutationObserver(() => {
        tryAutoConfirmSafeDialog();
        if (hasEditable()) {
          obs.disconnect();
          resolve(true);
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        obs.disconnect();
        resolve(hasEditable());
      }, timeoutMs || 1500);
    });
  }

  async function clickGateButton(scope, matchText) {
    const root = scope || document.querySelector('app-itr-online, main') || document;
    const gates = Array.from(
      root.querySelectorAll('.iconEdit, .iconEdit_d, .addDetailsButton, .addDetailsButtonDark'),
    ).filter((b) => !isExcludedChrome(b) && !isBlacklistedAction(b) && isElementVisible(b));
    if (!gates.length) return false;
    let target = gates[0];
    if (matchText) {
      const needle = normalize(matchText);
      const contextual = gates.find((b) => {
        const container = b.closest('section, mat-expansion-panel, .card, tr, div');
        return Boolean(container && normalize(container.textContent).includes(needle));
      });
      if (contextual) target = contextual;
    }
    target.click();
    await waitForSubPanelMount(1800);
    await waitForPortalIdle(3000);
    return true;
  }

  async function fillSelectOptionByPatterns(scope, matchPatterns, preferFirstNonEmpty, containerHints) {
    const root = scope || document.querySelector('app-itr-online, main') || document;
    const nativeSelects = Array.from(root.querySelectorAll('select')).filter((s) => !isExcludedChrome(s) && !s.disabled && isElementVisible(s));
    const matSelects = Array.from(root.querySelectorAll('mat-select, [role="combobox"]')).filter((s) => !isExcludedChrome(s) && isElementVisible(s));
    const filterByHint = (list) => {
      if (!containerHints || !containerHints.length) return list;
      const hinted = list.filter((el) => {
        const ctx = normalize(
          (el.getAttribute('name') || '') +
            ' ' +
            (el.getAttribute('id') || '') +
            ' ' +
            (el.getAttribute('aria-label') || '') +
            ' ' +
            ((el.closest('mat-form-field, .form-group, .row, [data-itd-row], tr, label') || {}).textContent || ''),
        );
        return containerHints.some((h) => ctx.includes(normalize(h)));
      });
      return hinted.length ? hinted : list;
    };

    for (const sel of filterByHint(nativeSelects)) {
      if (sel.value && preferFirstNonEmpty && matchPatterns.length === 0) return true;
      for (const pat of matchPatterns) {
        if (setReactiveSelectValue(sel, pat)) return true;
      }
      if (preferFirstNonEmpty && !sel.value) {
        const firstValid = Array.from(sel.options).find((o) => String(o.value || '').trim() !== '' && !/select/i.test(String(o.textContent || '')));
        if (firstValid) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
          if (setter) setter.call(sel, firstValid.value);
          else sel.value = firstValid.value;
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          sel.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
          return true;
        }
      }
    }

    for (const ms of filterByHint(matSelects)) {
      for (const pat of matchPatterns) {
        if (await setMaterialSelectValue(ms, pat)) return true;
      }
      if (preferFirstNonEmpty) {
        const txt = normalize(ms.textContent);
        if (!txt || txt.includes('select')) {
          ms.click();
          await sleep(140);
          const firstOpt = Array.from(document.querySelectorAll('.cdk-overlay-container mat-option, .cdk-overlay-container [role="option"]')).find(
            (o) => {
              const t = normalize(o.textContent);
              return t && !t.includes('select');
            },
          );
          if (firstOpt) {
            firstOpt.click();
            await sleep(80);
            return true;
          }
        }
      }
    }
    return false;
  }

  async function ensureNatureOfBusiness(scope, payload) {
    await fillSelectOptionByPatterns(
      scope,
      ['14001', 'software', 'consultancy', 'professional', 'computer'],
      true,
      ['nature', 'business', 'profession', 'code', 'natofbus'],
    );
    const nameInput = resolveInput(
      scope,
      ['NameOfBusiness', 'TradeName', 'BusName', 'businessName'],
      ['name of business', 'trade name', 'business name', 'profession name'],
      ['NameOfBusiness', 'TradeName', 'NatOfBus44ADA.NameOfBusiness', 'NatOfBus44AD.NameOfBusiness'],
      'bp-biz-name',
    );
    if (nameInput && !String(nameInput.value || '').trim()) {
      setReactiveInputValue(nameInput, String((payload && payload.profileName) || 'SELF') + ' Consultancy');
      await sleep(50);
    }
  }

  async function ensurePropertyType(scope, hpType) {
    const isLetOut = String(hpType || '').toLowerCase().includes('let');
    const patterns = isLetOut ? ['let out', 'let-out', 'deemed let', 'l'] : ['self occupied', 'self-occupied', 's'];
    await fillSelectOptionByPatterns(scope, patterns, false, ['type of house', 'property type', 'occupancy', 'letout']);
  }

  async function ensureVdaDefaults(scope) {
    await fillSelectOptionByPatterns(scope, ['capital gain', 'capital gains', 'cg'], false, ['head', 'income head', 'nature']);
    const dateInputs = Array.from(scope.querySelectorAll('input')).filter((el) => {
      if (!isEditableInput(el) || String(el.value || '').trim() !== '') return false;
      const meta = normalize((el.type || '') + ' ' + (el.getAttribute('name') || '') + ' ' + (el.getAttribute('id') || '') + ' ' + (el.getAttribute('placeholder') || ''));
      return el.type === 'date' || meta.includes('date');
    });
    if (dateInputs[0]) {
      setReactiveInputValue(dateInputs[0], '2025-04-10');
      await sleep(40);
    }
    if (dateInputs[1]) {
      setReactiveInputValue(dateInputs[1], '2026-02-15');
      await sleep(40);
    }
  }

  async function ensure112APost2018(scope) {
    await fillSelectOptionByPatterns(
      scope,
      ['After 31st Jan 2018', 'after 31st jan 2018', 'after 31 jan 2018', 'on or after'],
      false,
      ['share', 'unit', 'acquired', 'type', '112a'],
    );
  }

  async function fillSaleCostPair(scope, saleVal, costVal, saleSpec, costSpec) {
    let filled = 0;
    const saleInput = resolveInput(scope, saleSpec.k, saleSpec.l, saleSpec.dp, saleSpec.id);
    if (saleInput) {
      const targetStr = String(Math.round(Number(saleVal) || 0));
      lastUndoSnapshot.push({ el: saleInput, kind: 'input', prev: saleInput.value });
      setReactiveInputValue(saleInput, targetStr);
      await sleep(60);
      if (String(parseNormalizedIntegerReadback(saleInput.value)) === targetStr) {
        decorate(saleInput, 'verified', 'FILLED: ' + formatINR(targetStr));
        fieldStatusMap[saleSpec.id] = 'verified';
        filled++;
      }
    }
    const costInput = resolveInput(scope, costSpec.k, costSpec.l, costSpec.dp, costSpec.id);
    if (costInput) {
      const costStr = String(Math.round(Number(costVal) || 0));
      lastUndoSnapshot.push({ el: costInput, kind: 'input', prev: costInput.value });
      setReactiveInputValue(costInput, costStr);
      await sleep(60);
      if (String(parseNormalizedIntegerReadback(costInput.value)) === costStr) {
        decorate(costInput, 'verified', 'FILLED: ' + formatINR(costStr));
        fieldStatusMap[costSpec.id] = 'verified';
        filled++;
      }
    }
    return filled;
  }

  function buildAutoPilotPlan(payload) {
    const s = (payload && payload.schedules) || {};
    const form = String((payload && payload.itrForm) || 'ITR-1').toUpperCase();
    const isItr2Or3 = form.includes('2') || form.includes('3');
    const plan = [];

    // A. Regime Selection
    plan.push({
      id: 'regime',
      label: 'Personal & 115BAC Regime',
      scheduleKey: 'regime',
      route: isItr2Or3 ? 'parta_gen' : 'personal_information',
      tileHint: 'general',
      kind: 'regime',
    });

    // B. Salary
    if (s.salary && s.salary.active) {
      plan.push({
        id: 'sal-main',
        label: 'Schedule S (Salary)',
        scheduleKey: 'salary',
        route: 'schedules',
        subRoute: 'schedules/schedules-salaries/0',
        tileHint: 'salary',
        kind: 'salary-main',
      });
      if (Number(s.salary.hra10_13A) > 0 || Number(s.salary.lta10_5) > 0) {
        plan.push({
          id: 'sal-sec10',
          label: 'Salary Sec 10 Allowances',
          scheduleKey: 'salary',
          route: 'schedules/schedules-allwncexemptus10-allwncexemptus10dtls/0',
          tileHint: 'salary',
          kind: 'salary-sec10',
        });
      }
      plan.push({
        id: 'sal-confirm',
        label: 'Confirm Schedule S',
        scheduleKey: 'salary',
        route: 'schedules',
        tileHint: 'salary',
        kind: 'confirm',
      });
    }

    // C. House Property
    if (s.houseProperty && s.houseProperty.active) {
      plan.push({
        id: 'hp-main',
        label: 'Schedule HP (House Property)',
        scheduleKey: 'houseProperty',
        route: 'schedulehp',
        subRoute: 'schedulehp/schedulehp-propertydetails/0',
        tileHint: 'house property',
        kind: 'hp',
      });
    }

    // D. Business, 44ADA, 44AD & F&O
    if (s.business && s.business.active) {
      if (Number(s.business.grossReceipts44ADA) > 0) {
        plan.push({
          id: 'bp-44ada',
          label: 'Part A P&L (Sec 44ADA)',
          scheduleKey: 'business',
          route: 'parta_pl/parta_pl-parta_pl_gr293',
          subRoute: 'parta_pl-natofbus44ada/0',
          tileHint: 'profit',
          kind: 'bp-44ada',
        });
      }
      if (Number(s.business.digitalTurnover44AD) > 0 || Number(s.business.cashTurnover44AD) > 0) {
        plan.push({
          id: 'bp-44ad',
          label: 'Part A P&L (Sec 44AD)',
          scheduleKey: 'business',
          route: 'parta_pl/parta_pl-parta_pl_gr269',
          tileHint: 'profit',
          kind: 'bp-44ad',
        });
      }
      const hasNoBooks =
        Number(s.business.fnoNetProfit) !== 0 ||
        Number(s.business.intradaySpeculativeProfit) !== 0 ||
        Number(s.business.regularBooksProfit) !== 0;
      if (hasNoBooks) {
        plan.push({
          id: 'bp-nobooks',
          label: 'Part A P&L (No-Books / F&O)',
          scheduleKey: 'business',
          route: 'parta_pl/parta_pl-nobooksofaccpl',
          tileHint: 'profit',
          kind: 'bp-nobooks',
        });
      }
      plan.push({
        id: 'pl-confirm',
        label: 'Confirm Part A P&L',
        scheduleKey: 'business',
        route: 'parta_pl',
        tileHint: 'profit',
        kind: 'confirm',
      });
      if (hasNoBooks) {
        plan.push({
          id: 'bp-sch',
          label: 'Schedule BP (F&O / Speculative)',
          scheduleKey: 'business',
          route: 'itr3schedulebp',
          tileHint: 'business',
          kind: 'bp-schedule',
        });
      }
    }

    // E. Capital Gains
    if (s.capitalGains && s.capitalGains.active) {
      if (Number(s.capitalGains.cryptoVda) > 0) {
        plan.push({
          id: 'cg-vda',
          label: 'Schedule VDA (Crypto)',
          scheduleKey: 'capitalGains',
          route: 'schedulevda',
          subRoute: 'schedulevda/schedulevda-schedulevdadtls/0',
          tileHint: 'vda',
          kind: 'cg-vda',
        });
      }
      if (Number(s.capitalGains.ltcg112A) > 0) {
        plan.push({
          id: 'cg-112a',
          label: 'Schedule 112A (Equity LTCG)',
          scheduleKey: 'capitalGains',
          route: 'schedule112a',
          subRoute: 'schedule112a/schedule112a-schedule112adtls/0',
          tileHint: '112a',
          kind: 'cg-112a',
        });
      }
      let needsCgConfirm = false;
      if (Number(s.capitalGains.stcg111A) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-111a',
          label: 'Schedule CG (STCG 111A)',
          scheduleKey: 'capitalGains',
          route: 'schedulecgfor23/schedulecgfor23-shorttermcapgainfor23-equitymfonstt/0',
          tileHint: 'capital gain',
          kind: 'cg-111a',
        });
      }
      if (Number(s.capitalGains.debtOtherStcg) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-debt',
          label: 'Schedule CG (Debt / 50AA)',
          scheduleKey: 'capitalGains',
          route: 'schedulecgfor23/schedulecgfor23-shorttermcapgainfor23-saleonotherassets',
          tileHint: 'capital gain',
          kind: 'cg-debt',
        });
      }
      if (Number(s.capitalGains.realEstateLtcg) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-re',
          label: 'Schedule CG (Real Estate)',
          scheduleKey: 'capitalGains',
          route: 'schedulecgfor23/longtermcapgain23-saleoflandbuild-saleoflandbuilddtls/0',
          tileHint: 'capital gain',
          kind: 'cg-re',
        });
      }
      if (Number(s.capitalGains.otherLtcg112) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-112',
          label: 'Schedule CG (Other LTCG 112)',
          scheduleKey: 'capitalGains',
          route: 'schedulecgfor23/schedulecgfor23-longtermcapgain23-proviso112applicable/0',
          tileHint: 'capital gain',
          kind: 'cg-112',
        });
      }
      if (needsCgConfirm) {
        plan.push({
          id: 'cg-confirm',
          label: 'Confirm Schedule CG',
          scheduleKey: 'capitalGains',
          route: 'schedulecgfor23',
          tileHint: 'capital gain',
          kind: 'confirm',
        });
      }
    }

    // F. Other Sources
    if (s.otherSources && s.otherSources.active) {
      const normalOs =
        Number(s.otherSources.savingsInterest || 0) +
        Number(s.otherSources.depositInterest || 0) +
        Number(s.otherSources.dividends || 0) +
        Number(s.otherSources.familyPension || 0) +
        Number(s.otherSources.taxableGifts || 0);
      if (normalOs > 0) {
        plan.push({
          id: 'os-normal',
          label: 'Schedule OS (Interest / Div)',
          scheduleKey: 'otherSources',
          route: 'scheduleos/scheduleos-scheduleos_gr5',
          tileHint: 'other sources',
          kind: 'os-normal',
        });
      }
      if (Number(s.otherSources.lottery115BB) > 0) {
        plan.push({
          id: 'os-lottery',
          label: 'Schedule OS (115BB / Gaming)',
          scheduleKey: 'otherSources',
          route: 'scheduleos/scheduleos-scheduleos_gr73',
          tileHint: 'other sources',
          kind: 'os-lottery',
        });
      }
      plan.push({
        id: 'os-confirm',
        label: 'Confirm Schedule OS',
        scheduleKey: 'otherSources',
        route: 'scheduleos',
        tileHint: 'other sources',
        kind: 'confirm',
      });
    }

    // G. Chapter VI-A Deductions
    if (s.deductionsVIA && s.deductionsVIA.active) {
      if (Number(s.deductionsVIA.sec80D) > 0) {
        plan.push({
          id: 'via-80d',
          label: 'Schedule 80D (Health)',
          scheduleKey: 'deductionsVIA',
          route: 'schedule80d',
          tileHint: '80d',
          kind: 'via-sub',
        });
      }
      if (Number(s.deductionsVIA.sec80E) > 0) {
        plan.push({
          id: 'via-80e',
          label: 'Schedule 80E (Edu Loan)',
          scheduleKey: 'deductionsVIA',
          route: 'schedule80e',
          tileHint: '80e',
          kind: 'via-sub',
        });
      }
      const hasMainVia =
        Number(s.deductionsVIA.sec80C || 0) > 0 ||
        Number(s.deductionsVIA.sec80CCD1B || 0) > 0 ||
        Number(s.deductionsVIA.sec80CCD2 || 0) > 0 ||
        Number(s.deductionsVIA.sec80TTA || 0) > 0 ||
        Number(s.deductionsVIA.sec80TTB || 0) > 0 ||
        Number(s.deductionsVIA.sec80GG || 0) > 0 ||
        Number(s.deductionsVIA.sec80U_DD || 0) > 0;
      if (hasMainVia) {
        plan.push({
          id: 'via-main',
          label: 'Schedule VI-A Deductions',
          scheduleKey: 'deductionsVIA',
          route: 'schedulevia',
          tileHint: 'via',
          kind: 'via-main',
        });
      }
    }

    // H. Return Summary
    plan.push({
      id: 'finish-summary',
      label: 'Return Summary',
      scheduleKey: 'summary',
      route: 'fo-schedules-summary',
      tileHint: 'summary',
      kind: 'finish',
    });

    return plan;
  }

  async function executeSingleAutoPilotStep(step, payload) {
    const scope = document.querySelector('app-itr-online, main') || document.body;
    const s = (payload && payload.schedules) || {};
    let filledHere = 0;

    if (step.kind === 'finish') {
      await navigateToRoute(payload, 'fo-schedules-summary', 'summary');
      return 0;
    }

    await navigateToRoute(payload, step.route, step.tileHint);
    await expandAllPanels();

    if (step.kind === 'confirm') {
      await clickScheduleConfirmButton(scope);
      return 0;
    }

    if (step.kind === 'regime') {
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'salary-main') {
      const opened = await clickGateButton(scope, 'salary');
      if (!opened && step.subRoute) {
        await navigateToRoute(payload, step.subRoute, 'salary');
        await expandAllPanels();
      }
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'salary-sec10') {
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'hp') {
      const opened = await clickGateButton(scope, 'house property');
      if (!opened && step.subRoute) {
        await navigateToRoute(payload, step.subRoute, 'house property');
        await expandAllPanels();
      }
      await ensurePropertyType(scope, s.houseProperty && s.houseProperty.type);
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      await navigateToRoute(payload, 'schedulehp', 'house property');
      await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'bp-44ada') {
      const opened = await clickGateButton(scope, '44ada');
      if (!opened && step.subRoute) {
        await navigateToRoute(payload, step.subRoute, 'profit');
        await expandAllPanels();
      }
      await ensureNatureOfBusiness(scope, payload);
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'bp-44ad') {
      await clickGateButton(scope, '44ad');
      await ensureNatureOfBusiness(scope, payload);
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'bp-nobooks' || step.kind === 'bp-schedule') {
      await expandAllPanels();
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      if (step.kind === 'bp-nobooks') await clickSafeSubFormSaveButton(scope);
      else await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-vda') {
      const opened = await clickGateButton(scope, 'vda');
      if (!opened && step.subRoute) {
        await navigateToRoute(payload, step.subRoute, 'vda');
        await expandAllPanels();
      }
      await ensureVdaDefaults(scope);
      const saleVda = Number(s.capitalGains.cryptoSaleValue || 0) > 0 ? Number(s.capitalGains.cryptoSaleValue) : Number(s.capitalGains.cryptoVda || 0);
      const costVda = Number(s.capitalGains.cryptoAcquisitionCost || 0);
      filledHere += await fillSaleCostPair(
        scope,
        saleVda,
        costVda,
        { id: 'cg-vda-sale', dp: ['ScheduleVDADtls.0.ConsdRecv', 'ScheduleVDADtls.ConsdRecv', 'ConsdRecv'], k: ['cgCryptoVda', 'consdRecv', 'saleValue'], l: ['consideration received', 'sale value', '115bbh'] },
        { id: 'cg-vda-cost', dp: ['ScheduleVDADtls.0.CostAcq', 'ScheduleVDADtls.CostAcq', 'CostAcq'], k: ['costAcq', 'acquisitionCost'], l: ['cost of acquisition', 'cost'] },
      );
      await clickSafeSubFormSaveButton(scope);
      await navigateToRoute(payload, 'schedulevda', 'vda');
      await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-112a') {
      const opened = await clickGateButton(scope, '112a');
      if (!opened && step.subRoute) {
        await navigateToRoute(payload, step.subRoute, '112a');
        await expandAllPanels();
      }
      await ensure112APost2018(scope);
      filledHere += await fillSaleCostPair(
        scope,
        Number(s.capitalGains.ltcg112A || 0),
        0,
        { id: 'cg-112a-sale', dp: ['Schedule112ADtls.0.FullValueConsd', 'FullValueConsd', 'SaleValue'], k: ['fullValueConsd', 'cgLtcg112A'], l: ['full value of consideration', 'sale price'] },
        { id: 'cg-112a-cost', dp: ['Schedule112ADtls.0.CostAcqWithoutIndex', 'CostAcqWithoutIndex', 'CostOfAcquisition'], k: ['costAcqWithoutIndex', 'costOfAcquisition'], l: ['cost of acquisition', 'purchase price'] },
      );
      await clickSafeSubFormSaveButton(scope);
      await navigateToRoute(payload, 'schedule112a', '112a');
      await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-111a') {
      filledHere += await fillSaleCostPair(
        scope,
        Number(s.capitalGains.stcg111A || 0),
        0,
        { id: 'cg-111a-sale', dp: ['ShortTermCapGainFor23.EquityMFonSTT.0.FullValueConsd', 'FullValueConsd', 'EquityMFonSTT'], k: ['cgStcg111A', 'fullValueConsd'], l: ['full value of consideration', '111a'] },
        { id: 'cg-111a-cost', dp: ['ShortTermCapGainFor23.EquityMFonSTT.0.CostOfAcq', 'CostOfAcq', 'CostAcq'], k: ['costOfAcq', 'costOfAcquisition'], l: ['cost of acquisition', 'cost'] },
      );
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-debt') {
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-re') {
      const saleRe = Number(s.capitalGains.realEstateSaleConsideration || 0) > 0 ? Number(s.capitalGains.realEstateSaleConsideration) : Number(s.capitalGains.realEstateLtcg || 0);
      const costRe = Number(s.capitalGains.realEstatePurchaseCost || 0);
      filledHere += await fillSaleCostPair(
        scope,
        saleRe,
        costRe,
        { id: 'cg-re-sale', dp: ['SaleofLandBuildDtls.0.FullValueConsd', 'FullValueConsd', 'SaleofLandBuildDtls'], k: ['fullValueConsd', 'saleConsideration'], l: ['full value of consideration', 'sale consideration'] },
        { id: 'cg-re-cost', dp: ['SaleofLandBuildDtls.0.CostOfAcq', 'CostOfAcq', 'IndexedCostOfAcq'], k: ['costOfAcq', 'indexedCost', 'purchaseCost'], l: ['cost of acquisition', 'indexed cost'] },
      );
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'cg-112') {
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      return filledHere;
    }

    if (step.kind === 'os-normal' || step.kind === 'os-lottery' || step.kind === 'via-sub') {
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickSafeSubFormSaveButton(scope);
      if (step.kind === 'via-sub') await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    if (step.kind === 'via-main') {
      const viaGroups = [
        { active: Number(s.deductionsVIA.sec80C || 0) > 0, hint: 'schedulevia_gr7', lbl: '80C' },
        { active: Number(s.deductionsVIA.sec80CCD1B || 0) > 0, hint: 'schedulevia_gr19', lbl: '80CCD(1B)' },
        { active: Number(s.deductionsVIA.sec80CCD2 || 0) > 0, hint: 'schedulevia_gr25', lbl: '80CCD(2)' },
        { active: Number(s.deductionsVIA.sec80TTA || 0) > 0, hint: 'schedulevia_gr141', lbl: '80TTA' },
        { active: Number(s.deductionsVIA.sec80TTB || 0) > 0, hint: 'schedulevia_gr147', lbl: '80TTB' },
      ];
      for (const grp of viaGroups) {
        if (!grp.active || autoPilotAbortRequested) continue;
        await clickGateButton(scope, grp.lbl);
        await expandAllPanels();
        const res = await executeFill(payload, false);
        filledHere += Number((res && res.verifiedCount) || 0);
        await clickSafeSubFormSaveButton(scope);
      }
      const res = await executeFill(payload, false);
      filledHere += Number((res && res.verifiedCount) || 0);
      await clickScheduleConfirmButton(scope);
      return filledHere;
    }

    return filledHere;
  }

  function stopAutoPilot(reason) {
    autoPilotAbortRequested = true;
    isStepExecuting = false;
    writeQueueState(null);
    pushTelemetry(reason || 'AUTO-PILOT STOPPED BY USER.');
  }

  async function runHandsFreeAutoPilot(payload) {
    if (isStepExecuting) return { ok: true, summary: 'Auto-Pilot is already running.' };
    if (!verifyPayload(payload)) return { ok: false, error: 'Payload signature or checksum invalid.' };
    activePayload = payload;
    autoPilotAbortRequested = false;

    let q = readQueueState();
    if (!q || !q.active || !Array.isArray(q.steps) || q.steps.length === 0) {
      const steps = buildAutoPilotPlan(payload);
      autoPilotLog = [];
      q = {
        active: true,
        stepIdx: 0,
        steps,
        fieldsFilled: 0,
        schedulesDone: [],
        log: [],
        startedAt: Date.now(),
        updatedAt: Date.now(),
        finishedSummary: '',
      };
      writeQueueState(q);
      pushTelemetry('Starting Hands-Free Auto-Pilot (' + steps.length + ' steps)...');
    } else {
      autoPilotLog = Array.isArray(q.log) ? q.log : [];
    }

    isStepExecuting = true;
    try {
      while (q && q.active && q.stepIdx < q.steps.length && !autoPilotAbortRequested) {
        const step = q.steps[q.stepIdx];
        pushTelemetry('[Step ' + (q.stepIdx + 1) + '/' + q.steps.length + '] Opening ' + step.label + '...');
        const filledCount = await executeSingleAutoPilotStep(step, payload);
        if (autoPilotAbortRequested) break;
        q.fieldsFilled = Number(q.fieldsFilled || 0) + Number(filledCount || 0);
        if (step.scheduleKey && step.scheduleKey !== 'summary' && !q.schedulesDone.includes(step.scheduleKey)) {
          q.schedulesDone.push(step.scheduleKey);
        }
        q.stepIdx += 1;
        q.updatedAt = Date.now();
        writeQueueState(q);
        await sleep(220);
      }

      if (!autoPilotAbortRequested && q && q.stepIdx >= q.steps.length) {
        const doneSummary =
          'AUTO-PILOT COMPLETE: ' +
          Number(q.fieldsFilled || 0) +
          ' Fields Filled Across ' +
          (q.schedulesDone ? q.schedulesDone.length : 0) +
          ' Schedules · Ready for Preview!';
        writeQueueState(null);
        pushTelemetry(doneSummary);
        return { ok: true, summary: doneSummary };
      }
      return { ok: true, summary: lastSummaryBanner };
    } finally {
      isStepExecuting = false;
    }
  }

  window.addEventListener('hashchange', () => {
    const q = readQueueState();
    if (q && q.active && !isStepExecuting && !autoPilotAbortRequested && activePayload) {
      setTimeout(() => runHandsFreeAutoPilot(activePayload), 350);
    }
  });

  // Tap-to-Fill cursor target mode: click any input box on the ITD page to inject exact integer value
  document.addEventListener(
    'click',
    (ev) => {
      if (!armedTapField) return;
      const host = document.getElementById(DOCK_HOST_ID);
      if (host && ev.composedPath && ev.composedPath().includes(host)) return;
      const target = ev.target;
      if (target && target.tagName === 'INPUT' && isEditableInput(target) && target.type !== 'radio') {
        ev.preventDefault();
        ev.stopPropagation();
        const f = armedTapField;
        const prevNum = parseNormalizedIntegerReadback(target.value);
        lastUndoSnapshot.push({ el: target, kind: 'input', prev: target.value });
        setReactiveInputValue(target, f.val);
        rememberSelector(f.id, target);
        const badgeTxt =
          prevNum !== null && prevNum !== 0 && String(prevNum) !== String(Math.round(Number(f.val)))
            ? 'UPDATED PREFILL: ' + formatINR(prevNum) + ' -> ' + formatINR(f.val)
            : 'TAP-FILLED: ' + formatINR(f.val);
        decorate(target, 'verified', badgeTxt);
        fieldStatusMap[f.id] = 'verified';
        lastSummaryBanner = 'Tap-Filled ' + f.label + ' = ' + formatINR(f.val) + ' (saved to memory)';
        armedTapField = null;
        document.body.style.cursor = '';
        renderShadowDock();
      }
    },
    true,
  );

  function renderShadowDock() {
    if (!activePayload) return;
    let host = document.getElementById(DOCK_HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = DOCK_HOST_ID;
      host.style.position = 'fixed';
      host.style.right = dockPos.right + 'px';
      host.style.bottom = dockPos.bottom + 'px';
      host.style.zIndex = '2147483647';
      document.body.appendChild(host);
    }
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    while (root.firstChild) root.removeChild(root.firstChild);

    const style = document.createElement('style');
    style.textContent =
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;}' +
      '.dock{width:336px;max-height:78vh;display:flex;flex-direction:column;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;box-shadow:0 18px 40px rgba(0,0,0,0.38);overflow:hidden;font-size:12px;}' +
      '.hdr{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;background:#111c33;border-bottom:1px solid #1e293b;cursor:move;user-select:none;}' +
      '.brand{font-size:10.5px;font-weight:800;letter-spacing:0.09em;color:#f8fafc;}' +
      '.hdr-btns{display:flex;gap:5px;}' +
      '.mini-btn{background:transparent;border:1px solid #475569;color:#cbd5e1;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:700;cursor:pointer;}' +
      '.body{padding:10px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;}' +
      '.meta{font-size:10.5px;color:#94a3b8;font-variant-numeric:tabular-nums;}' +
      '.actions{display:grid;grid-template-columns:1fr 1fr;gap:6px;}' +
      '.primary{grid-column:span 2;background:#0f766e;border:1px solid #14b8a6;color:#fff;padding:8px;border-radius:6px;font-size:10.5px;font-weight:800;letter-spacing:0.08em;cursor:pointer;text-transform:uppercase;}' +
      '.danger{grid-column:span 2;background:#b91c1c;border:1px solid #ef4444;color:#fff;padding:8px;border-radius:6px;font-size:10.5px;font-weight:800;letter-spacing:0.08em;cursor:pointer;text-transform:uppercase;}' +
      '.sec{background:#1e293b;border:1px solid #334155;color:#e2e8f0;padding:6px;border-radius:6px;font-size:10px;font-weight:700;letter-spacing:0.06em;cursor:pointer;text-transform:uppercase;}' +
      '.banner{padding:6px 8px;border-radius:6px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.35);color:#34d399;font-size:10.5px;font-weight:600;}' +
      '.arm{padding:6px 8px;border-radius:6px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.45);color:#fbbf24;font-size:10.5px;font-weight:700;}' +
      '.log{max-height:92px;overflow-y:auto;padding:6px 8px;border-radius:6px;background:#09101f;border:1px solid #1e293b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9.5px;line-height:1.45;color:#93c5fd;display:flex;flex-direction:column;gap:2px;}' +
      '.list{display:flex;flex-direction:column;gap:4px;max-height:200px;overflow-y:auto;padding-right:2px;}' +
      '.row{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:5px 6px;border-radius:5px;background:#162238;border:1px solid #24324c;}' +
      '.lbl{font-size:10.5px;color:#e2e8f0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
      '.val{font-size:10.5px;font-weight:700;color:#cbd5e1;font-variant-numeric:tabular-nums;}' +
      '.chip{border:1px solid #334155;background:#0f172a;color:#5eead4;border-radius:4px;padding:2px 6px;font-size:9.5px;font-weight:700;cursor:pointer;white-space:nowrap;}' +
      '.chip.done{background:rgba(16,185,129,0.18);border-color:rgba(16,185,129,0.5);color:#34d399;}';
    root.appendChild(style);

    const dock = document.createElement('div');
    dock.className = 'dock';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const title = document.createElement('div');
    title.className = 'brand';
    title.textContent = 'TAX CALC. AUTO-PILOT v3.0';
    const hdrBtns = document.createElement('div');
    hdrBtns.className = 'hdr-btns';
    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'mini-btn';
    minBtn.textContent = dockMinimized ? 'Expand' : 'Min';
    minBtn.addEventListener('click', () => {
      dockMinimized = !dockMinimized;
      renderShadowDock();
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mini-btn';
    closeBtn.textContent = 'Hide';
    closeBtn.addEventListener('click', () => {
      armedTapField = null;
      document.body.style.cursor = '';
      host.remove();
    });
    hdrBtns.appendChild(minBtn);
    hdrBtns.appendChild(closeBtn);
    hdr.appendChild(title);
    hdr.appendChild(hdrBtns);

    // Lightweight pointer drag
    hdr.addEventListener('mousedown', (downEv) => {
      if (downEv.target.tagName === 'BUTTON') return;
      const startX = downEv.clientX;
      const startY = downEv.clientY;
      const startRight = dockPos.right;
      const startBottom = dockPos.bottom;
      const onMove = (moveEv) => {
        dockPos.right = Math.max(8, startRight + (startX - moveEv.clientX));
        dockPos.bottom = Math.max(8, startBottom + (startY - moveEv.clientY));
        host.style.right = dockPos.right + 'px';
        host.style.bottom = dockPos.bottom + 'px';
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    dock.appendChild(hdr);

    if (!dockMinimized) {
      const body = document.createElement('div');
      body.className = 'body';

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent =
        String(activePayload.profileName || 'SELF') +
        ' · ' +
        String(activePayload.itrForm || 'ITR-1') +
        ' · ' +
        (activePayload.regime === 'old' ? 'OLD REGIME' : 'NEW REGIME');
      body.appendChild(meta);

      const actions = document.createElement('div');
      actions.className = 'actions';
      const qState = readQueueState();
      const autoPilotRunning = Boolean(isStepExecuting || (qState && qState.active));
      const activeCount = countActiveSchedules(activePayload);
      if (autoPilotRunning) {
        const stopBtn = document.createElement('button');
        stopBtn.type = 'button';
        stopBtn.className = 'danger';
        stopBtn.textContent = 'STOP AUTO-PILOT';
        stopBtn.addEventListener('click', () => {
          stopAutoPilot('AUTO-PILOT STOPPED BY USER.');
        });
        actions.appendChild(stopBtn);
      } else if (activeCount > 0) {
        const autoPilotBtn = document.createElement('button');
        autoPilotBtn.type = 'button';
        autoPilotBtn.className = 'primary';
        autoPilotBtn.textContent = 'AUTO-FILL ACTIVE SCHEDULES (' + activeCount + ')';
        autoPilotBtn.addEventListener('click', () => {
          runHandsFreeAutoPilot(activePayload);
        });
        actions.appendChild(autoPilotBtn);
      }
      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.className = activeCount > 0 || autoPilotRunning ? 'sec' : 'primary';
      fillBtn.textContent = 'Autofill Screen';
      fillBtn.addEventListener('click', () => {
        executeFill(activePayload, false);
      });
      const autoSaveBtn = document.createElement('button');
      autoSaveBtn.type = 'button';
      autoSaveBtn.className = 'sec';
      autoSaveBtn.textContent = 'Auto-Save Sub-Cards: ' + (autoSaveSubCards ? 'ON' : 'OFF');
      autoSaveBtn.addEventListener('click', () => {
        autoSaveSubCards = !autoSaveSubCards;
        renderShadowDock();
      });
      const dryBtn = document.createElement('button');
      dryBtn.type = 'button';
      dryBtn.className = 'sec';
      dryBtn.textContent = 'Dry-Run';
      dryBtn.addEventListener('click', () => {
        executeFill(activePayload, true);
      });
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'sec';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => {
        runUndo();
        lastSummaryBanner = 'Reverted last autofill cleanly.';
        renderShadowDock();
      });
      actions.appendChild(fillBtn);
      actions.appendChild(autoSaveBtn);
      actions.appendChild(dryBtn);
      actions.appendChild(undoBtn);
      body.appendChild(actions);

      if (armedTapField) {
        const arm = document.createElement('div');
        arm.className = 'arm';
        arm.textContent =
          'Click any input box on the ITD page to inject ' + formatINR(armedTapField.val) + ' (' + armedTapField.label + ')';
        body.appendChild(arm);
      } else if (lastSummaryBanner) {
        const banner = document.createElement('div');
        banner.className = 'banner';
        banner.textContent = lastSummaryBanner;
        body.appendChild(banner);
      }

      if (autoPilotLog.length > 0) {
        const logBox = document.createElement('div');
        logBox.className = 'log';
        autoPilotLog.slice(-10).forEach((entry) => {
          const line = document.createElement('div');
          line.textContent = entry;
          logBox.appendChild(line);
        });
        body.appendChild(logBox);
        logBox.scrollTop = logBox.scrollHeight;
      }

      const list = document.createElement('div');
      list.className = 'list';
      const specs = buildFieldSpecs(activePayload).filter((sp) => sp.kind === 'number' || sp.kind === 'sec10');
      specs.forEach((sp) => {
        const row = document.createElement('div');
        row.className = 'row';
        const lbl = document.createElement('div');
        lbl.className = 'lbl';
        lbl.textContent = sp.label;
        const val = document.createElement('div');
        val.className = 'val';
        val.textContent = formatINR(sp.val);
        const chip = document.createElement('button');
        chip.type = 'button';
        const isDone = fieldStatusMap[sp.id] === 'verified';
        chip.className = 'chip' + (isDone ? ' done' : '');
        chip.textContent = isDone ? 'VERIFIED' : 'Fill ->';
        chip.addEventListener('click', () => {
          armedTapField = sp;
          document.body.style.cursor = 'crosshair';
          renderShadowDock();
        });
        row.appendChild(lbl);
        row.appendChild(val);
        row.appendChild(chip);
        list.appendChild(row);
      });
      body.appendChild(list);
      dock.appendChild(body);
    }

    root.appendChild(dock);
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
    fieldStatusMap = {};
    clearDecorations();
  }

  async function executeFill(payload, dryRun) {
    activePayload = payload;
    clearDecorations();
    lastUndoSnapshot = [];
    fieldStatusMap = {};
    const specs = buildFieldSpecs(payload);
    const hasNamedSchedules = document.querySelector('[data-itd-schedule]') !== null;

    let verifiedOnScreen = 0;
    let queuedOtherScreens = 0;
    let errors = 0;
    let actionNeeded = 0;

    for (const spec of specs) {
      const { scope, schedulePresent } = await ensureScheduleExpanded(spec.sch);

      if (spec.kind === 'radio') {
        const targetVal = String(spec.val);
        const shortVal = targetVal.toLowerCase() === 'yes' ? 'y' : 'n';
        const radios = Array.from(scope.querySelectorAll('input[type="radio"]'));
        const radio = radios.find((r) => {
          const valLower = String(r.value || '').toLowerCase();
          const lbl = normalize(r.closest('mat-radio-button, label')?.textContent);
          return (
            valLower === targetVal.toLowerCase() ||
            valLower === shortVal ||
            lbl === targetVal.toLowerCase() ||
            lbl.startsWith(targetVal.toLowerCase() + ' ')
          );
        });
        if (!radio) {
          if (hasNamedSchedules && !schedulePresent) queuedOtherScreens++;
          else actionNeeded++;
          continue;
        }
        if (dryRun) {
          decorate(radio, 'dry-run', 'PREVIEW: ' + targetVal);
          verifiedOnScreen++;
          continue;
        }
        const prevChecked = radios.find((r) => isRadioChecked(r));
        if (prevChecked) lastUndoSnapshot.push({ el: prevChecked, kind: 'radio', prev: prevChecked.value });
        clickRadioTarget(radio);
        await sleep(60);
        if (isRadioChecked(radio)) {
          decorate(radio, 'verified', 'FILLED: ' + targetVal);
          fieldStatusMap[spec.id] = 'verified';
          verifiedOnScreen++;
        } else {
          decorate(radio, 'mismatch', 'VERIFY RADIO');
          errors++;
        }
        continue;
      }

      if (spec.kind === 'sec10' && spec.code) {
        const targetStr = String(Math.round(Number(spec.val)));
        const existingRows = Array.from(scope.querySelectorAll('[data-itd-sec10-row]'));
        let row = existingRows.find((r) => {
          const sel = r.querySelector('select');
          if (sel && sel.value === spec.code) return true;
          const ms = r.querySelector('mat-select, [role="combobox"]');
          return Boolean(ms && normalize(ms.textContent).includes(normalize(spec.code)));
        });
        if (!row && !dryRun) {
          const empty = existingRows.find((r) => {
            const sel = r.querySelector('select');
            if (sel && !sel.value) return true;
            const ms = r.querySelector('mat-select, [role="combobox"]');
            return Boolean(ms && !normalize(ms.textContent).includes('10('));
          });
          if (empty) row = empty;
          else {
            const addBtn = scope.querySelector('[data-itd-action="add-sec10"]');
            if (addBtn) {
              addBtn.click();
              row = await waitForNewSec10Row(scope, existingRows.length);
              await sleep(40);
            }
          }
        }
        if (dryRun) {
          const targetEl = row || scope.querySelector('[data-itd-action="add-sec10"]');
          if (targetEl) {
            decorate(targetEl, 'dry-run', 'PREVIEW: ' + spec.code + ' ' + formatINR(targetStr));
            verifiedOnScreen++;
          } else if (hasNamedSchedules && !schedulePresent) {
            queuedOtherScreens++;
          } else {
            actionNeeded++;
          }
          continue;
        }
        if (!row) {
          if (hasNamedSchedules && !schedulePresent) queuedOtherScreens++;
          else actionNeeded++;
          continue;
        }
        const sel = row.querySelector('select');
        const matSel = row.querySelector('mat-select, [role="combobox"]');
        const amt = row.querySelector('input');
        if ((!sel && !matSel) || !amt) {
          actionNeeded++;
          continue;
        }
        if (sel) lastUndoSnapshot.push({ el: sel, kind: 'select', prev: sel.value });
        lastUndoSnapshot.push({ el: amt, kind: 'input', prev: amt.value });
        const selOk = sel ? setReactiveSelectValue(sel, spec.code) : await setMaterialSelectValue(matSel, spec.code);
        await sleep(40);
        setReactiveInputValue(amt, targetStr);
        await sleep(60);
        const readbackNum = parseNormalizedIntegerReadback(amt.value);
        if (selOk && amt.value.trim() !== '' && String(readbackNum) === targetStr) {
          decorate(amt, 'verified', 'FILLED: ' + formatINR(targetStr));
          fieldStatusMap[spec.id] = 'verified';
          verifiedOnScreen++;
        } else {
          decorate(amt, 'mismatch', 'VERIFY ROW');
          errors++;
        }
        continue;
      }

      const targetStr = String(Math.round(Number(spec.val)));
      const input = resolveInput(scope, spec.k, spec.l, spec.dp, spec.id);
      if (!input) {
        if (hasNamedSchedules && !schedulePresent) queuedOtherScreens++;
        else actionNeeded++;
        continue;
      }
      if (dryRun) {
        decorate(input, 'dry-run', 'PREVIEW: ' + formatINR(targetStr));
        verifiedOnScreen++;
        await sleep(30);
        continue;
      }
      const prevRaw = input.value;
      const prevNum = parseNormalizedIntegerReadback(prevRaw);
      const isPrefillUpdate = prevNum !== null && prevNum !== 0 && String(prevNum) !== targetStr;
      lastUndoSnapshot.push({ el: input, kind: 'input', prev: prevRaw });
      setReactiveInputValue(input, targetStr);
      await sleep(60);
      const readbackNum = parseNormalizedIntegerReadback(input.value);
      if (input.value.trim() !== '' && String(readbackNum) === targetStr) {
        const badgeText = isPrefillUpdate
          ? 'UPDATED PREFILL: ' + formatINR(prevNum) + ' -> ' + formatINR(targetStr)
          : 'FILLED: ' + formatINR(targetStr);
        decorate(input, 'verified', badgeText);
        fieldStatusMap[spec.id] = 'verified';
        verifiedOnScreen++;
      } else {
        decorate(input, 'mismatch', 'MISMATCH');
        errors++;
      }
      await sleep(30);
    }

    lastSummaryBanner =
      'FILLED ON THIS SCREEN (' +
      verifiedOnScreen +
      ') · QUEUED OTHER (' +
      queuedOtherScreens +
      ') · ACTION (' +
      actionNeeded +
      ') · ERR (' +
      errors +
      ')';
    renderShadowDock();
    return { ok: true, summary: lastSummaryBanner, verifiedCount: verifiedOnScreen };
  }

  // Strict origin-scoped postMessage listener for zero-paste transfer from TAX CALC. web app
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!verifyPayload(data)) return;
    activePayload = data;
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: data });
    } catch {
      // Extension context may be invalidated during reload
    }
    lastSummaryBanner = 'Payload synced: ' + data.profileName + ' · ' + data.itrForm;
    renderShadowDock();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'TAX_CALC_UNDO') {
      runUndo();
      lastSummaryBanner = 'Last autofill reverted cleanly.';
      renderShadowDock();
      sendResponse({ ok: true, summary: lastSummaryBanner });
      return;
    }
    if (msg.type === 'TAX_CALC_AUTOPILOT') {
      if (!verifyPayload(msg.payload)) {
        sendResponse({ ok: false, error: 'Payload signature or checksum invalid.' });
        return;
      }
      runHandsFreeAutoPilot(msg.payload).then(sendResponse);
      return true;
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

  // Auto-mount Shadow DOM floating dock on live ITD portal when a verified payload is stored
  if (isItdPortalHost() && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get([STORAGE_KEY, SELECTOR_MEMORY_KEY], (res) => {
      if (res && res[SELECTOR_MEMORY_KEY] && typeof res[SELECTOR_MEMORY_KEY] === 'object') {
        selectorMemory = res[SELECTOR_MEMORY_KEY];
      }
      if (res && res[STORAGE_KEY] && verifyPayload(res[STORAGE_KEY])) {
        activePayload = res[STORAGE_KEY];
        const q = readQueueState();
        if (q && q.active && Array.isArray(q.steps)) {
          autoPilotLog = Array.isArray(q.log) ? q.log : [];
          lastSummaryBanner = 'Resuming Auto-Pilot (' + (q.stepIdx + 1) + '/' + q.steps.length + ')...';
          renderShadowDock();
          setTimeout(() => runHandsFreeAutoPilot(activePayload), 650);
        } else {
          lastSummaryBanner = 'Ready v3.0 — click AUTO-FILL ACTIVE SCHEDULES on Return Summary.';
          renderShadowDock();
        }
      }
    });
  }
})();
`;

const README_INSTALL_TXT = `====================================================================
TAX CALC. — PORTAL AUTOFILL BRIDGE v3.0 (CHROME / EDGE MANIFEST V3)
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

WHAT'S NEW IN v3.0 (TRUE HANDS-FREE AUTO-PILOT):
- ZERO MANUAL CLICKS FROM RETURN SUMMARY: Click AUTO-FILL ACTIVE
  SCHEDULES once on fo-schedules-summary to navigate Regime -> S -> HP
  -> P&L/44ADA/44AD/BP -> VDA/112A/CG -> OS -> 80D/80E/VI-A -> Summary.
- SALE & COST SUB-SCHEDULE AUTO-COMPUTATION: Feeds exact sale/cost pairs
  into Schedule CG (Real Estate), Schedule 112A, and Schedule VDA plus
  mandatory companion fields (14001 nature code, FY dates, After 31st Jan 2018).
- PORTAL LOADER & SAFE DIALOG GUARD: Waits for lib-loader/app-loader to
  settle and auto-dismisses safe Yes/OK/Proceed/Continue popups while
  strictly blacklisting Delete, Cancel, Logout, E-Verify, and Submit.
- LIVE TELEMETRY & EMERGENCY BRAKE: Watch real-time step progress inside
  the Shadow DOM dock with a red STOP AUTO-PILOT abort button.

PRIVACY & SECURITY:
- Zero external servers, zero analytics, zero API calls.
- Zero innerHTML sinks in popup.js and contentScript.js.
- All values are checksum-verified locally before touching any input.
- Read-only / auto-calculated ITD boxes are never overwritten.
- Destructive buttons (Delete, Cancel, Back, Logout, E-Verify, Submit) are never clicked.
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
