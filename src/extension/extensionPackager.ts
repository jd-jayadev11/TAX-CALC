import type { SignedAutofillPayload } from './autofillEngine';
import { downloadZipArchive, type ZipFileEntry } from '../utils/zipBuilder';

/**
 * TAX CALC. ITD Auto-Pilot (MV3) — V5.0.4 Live DOM Introspection Engine.
 * Packages a zero-dependency Chrome/Edge Manifest V3 extension archive
 * (`TAX_CALC_ITD_Autofill_Extension_MV3.zip`) directly in the browser.
 *
 * All emitted popup.js and contentScript.js code is pure ES2020 JavaScript
 * with zero TypeScript syntax, zero regex backslash escapes, zero innerHTML
 * with dynamic data, and zero window.location URL mutations.
 */

export const EXTENSION_VERSION = '5.0.4';

/**
 * Pure ES2020 mirror of computePayloadChecksum() in src/extension/autofillEngine.ts.
 * Embedded verbatim into both popup.js and contentScript.js so key ordering and
 * dual FNV-1a + DJB2-XOR hashing can never drift.
 */
const CANONICAL_CHECKSUM_JS = `function computeChecksum(payload) {
    const obj = {
      magic: payload.magic,
      version: payload.version,
      profileName: payload.profileName,
      itrForm: payload.itrForm,
    };
    if (payload.formCode) obj.formCode = payload.formCode;
    obj.regime = payload.regime;
    obj.optingOutNewRegime = payload.optingOutNewRegime;
    obj.activeScheduleCount = payload.activeScheduleCount;
    if (payload.entries) obj.entries = payload.entries;
    if (payload.scheduleDirectives) obj.scheduleDirectives = payload.scheduleDirectives;
    if (payload.oracleAssertions) obj.oracleAssertions = payload.oracleAssertions;
    if (payload.employerRows) obj.employerRows = payload.employerRows;
    if (payload.propertyRows) obj.propertyRows = payload.propertyRows;
    if (payload.deduction80DBuckets) obj.deduction80DBuckets = payload.deduction80DBuckets;
    obj.schedules = payload.schedules;

    const canonical = JSON.stringify(obj);
    let fnv = 0x811c9dc5;
    let djb = 5381;
    for (let i = 0; i < canonical.length; i++) {
      const code = canonical.charCodeAt(i);
      fnv ^= code;
      fnv = Math.imul(fnv, 0x01000193) >>> 0;
      djb = (((djb << 5) + djb) ^ code) >>> 0;
    }
    return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
  }`;

const VALID_MV3_MATCH_PATTERNS = [
  'https://incometax.gov.in/*',
  'https://*.incometax.gov.in/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
  'https://*.run.app/*',
  'https://*.usercontent.goog/*',
  'https://*.web.app/*',
];

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: 'TAX CALC. Portal Autofill Bridge',
    version: EXTENSION_VERSION,
    description:
      'Live DOM Introspection Engine for deterministic TAX CALC. ITR-1/2/3/4 autofill on eportal.incometax.gov.in. Zero AI, zero network egress.',
    permissions: ['storage', 'activeTab', 'scripting'],
    host_permissions: VALID_MV3_MATCH_PATTERNS,
    action: {
      default_popup: 'popup.html',
      default_title: `TAX CALC. Auto-Pilot v${EXTENSION_VERSION}`,
    },
    content_scripts: [
      {
        matches: VALID_MV3_MATCH_PATTERNS,
        js: ['contentScript.js'],
        run_at: 'document_idle',
      },
    ],
    web_accessible_resources: [
      {
        resources: ['default_payload.json'],
        matches: VALID_MV3_MATCH_PATTERNS,
      },
    ],
  },
  null,
  2,
);

const POPUP_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TAX CALC. Auto-Pilot v${EXTENSION_VERSION}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 348px;
      background: #141413;
      color: #f4f1ea;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 12px;
      font-size: 12px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #302f2b;
      padding-bottom: 9px;
      margin-bottom: 10px;
    }
    .brand {
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #f4f1ea;
    }
    .badge {
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #141413;
      background: #d9a05b;
      padding: 2px 6px;
      border-radius: 3px;
    }
    .card {
      background: #1e1d1b;
      border: 1px solid #302f2b;
      border-radius: 6px;
      padding: 9px 10px;
      margin-bottom: 9px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
      gap: 8px;
    }
    .row:last-child { margin-bottom: 0; }
    .label {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: #9e998e;
    }
    .val {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      font-weight: 700;
      color: #f4f1ea;
      text-align: right;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 190px;
    }
    .val.ok { color: #6ee7b7; }
    .val.warn { color: #fbbf24; }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-bottom: 7px;
    }
    .grid-3 {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 6px;
      margin-bottom: 7px;
    }
    button {
      border: 1px solid #3a3934;
      background: #252421;
      color: #f4f1ea;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      padding: 7px 8px;
      border-radius: 5px;
      cursor: pointer;
    }
    button:hover { background: #31302c; }
    button.primary {
      background: #d9a05b;
      color: #141413;
      border-color: #d9a05b;
    }
    button.primary:hover { background: #e3ad6b; }
    button.danger {
      background: #3b1d1d;
      border-color: #7f1d1d;
      color: #fca5a5;
    }
    button.danger:hover { background: #4c2323; }
    button.full { width: 100%; margin-bottom: 7px; }
    .metrics {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-bottom: 9px;
    }
    .metric {
      background: #1a1917;
      border: 1px solid #2b2a26;
      border-radius: 5px;
      padding: 6px 8px;
    }
    .metric-label {
      font-size: 9px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #9e998e;
    }
    .metric-val {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 14px;
      font-weight: 800;
      color: #f4f1ea;
      margin-top: 1px;
    }
    #status {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: #d5d0c5;
      background: #1a1917;
      border: 1px solid #2b2a26;
      border-radius: 5px;
      padding: 7px 8px;
      min-height: 36px;
      word-break: break-word;
    }
    .foot {
      margin-top: 7px;
      font-size: 9px;
      color: #7d786e;
      text-align: center;
      letter-spacing: 0.04em;
    }
  </style>
</head>
<body>
  <div class="header">
    <span class="brand">TAX CALC. AUTO-PILOT</span>
    <span class="badge">V${EXTENSION_VERSION}</span>
  </div>

  <div class="card">
    <div class="row">
      <span class="label">Profile</span>
      <span class="val" id="profile-name">Not Loaded</span>
    </div>
    <div class="row">
      <span class="label">Form / Regime</span>
      <span class="val" id="form-regime">-</span>
    </div>
    <div class="row">
      <span class="label">Typed Entries</span>
      <span class="val" id="entry-count">0</span>
    </div>
    <div class="row">
      <span class="label">Integrity</span>
      <span class="val warn" id="checksum-state">Unsigned</span>
    </div>
  </div>

  <div class="metrics">
    <div class="metric">
      <div class="metric-label">CONFIRMED EMPTY</div>
      <div class="metric-val" id="empty-confirmed">0</div>
    </div>
    <div class="metric">
      <div class="metric-label">VERIFIED WRITES</div>
      <div class="metric-val" id="verified-count">0</div>
    </div>
  </div>

  <div class="grid-3">
    <button id="btn-sync">Sync Tab</button>
    <button id="btn-clipboard">Clipboard</button>
    <button id="btn-default">Bundled</button>
  </div>

  <button id="btn-autopilot" class="primary full">Start Auto-Pilot v${EXTENSION_VERSION}</button>

  <div class="grid-3">
    <button id="btn-dryrun">Dry-Run</button>
    <button id="btn-fill">Fill Page</button>
    <button id="btn-undo">Undo</button>
  </div>

  <div class="grid-2">
    <button id="btn-stop" class="danger">Stop Queue</button>
    <button id="btn-download-log">Download Log</button>
  </div>

  <div id="status">Ready. Sync a signed TAX CALC. payload or load bundled default_payload.json.</div>
  <div class="foot">100% Local MV3 Bridge &middot; Zero Network Egress &middot; Read-Only Formula Guard</div>

  <script src="popup.js"></script>
</body>
</html>`;

const POPUP_JS = `(() => {
  'use strict';

  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'TAX_CALC_ITD_PAYLOAD_V5';
  const EMPTY_CONFIRMED_LABEL = 'CONFIRMED EMPTY SCHEDULES';

  const profileNameEl = document.getElementById('profile-name');
  const formRegimeEl = document.getElementById('form-regime');
  const entryCountEl = document.getElementById('entry-count');
  const checksumStateEl = document.getElementById('checksum-state');
  const emptyConfirmedEl = document.getElementById('empty-confirmed');
  const verifiedCountEl = document.getElementById('verified-count');
  const statusEl = document.getElementById('status');

  function setStatus(msg) {
    if (statusEl) {
      statusEl.textContent = String(msg || '');
    }
  }

  ${CANONICAL_CHECKSUM_JS}

  function verifyPayload(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { ok: false, error: 'Payload is not a valid object.' };
    }
    if (candidate.magic !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridge magic.' };
    }
    if (candidate.bridgeVersion !== undefined && candidate.bridgeVersion !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridgeVersion.' };
    }
    if (typeof candidate.checksum !== 'string' || candidate.checksum.length !== 16) {
      return { ok: false, error: 'Missing 16-char checksum.' };
    }
    const expected = computeChecksum(candidate);
    if (expected !== candidate.checksum) {
      return { ok: false, error: 'Checksum mismatch (tampered or stale payload).' };
    }
    return { ok: true, payload: candidate };
  }

  function renderPayload(payload) {
    if (!payload) {
      profileNameEl.textContent = 'Not Loaded';
      formRegimeEl.textContent = '-';
      entryCountEl.textContent = '0';
      checksumStateEl.textContent = 'Unsigned';
      checksumStateEl.className = 'val warn';
      return;
    }
    profileNameEl.textContent = payload.profileName || 'Signed Profile';
    formRegimeEl.textContent = String(payload.itrForm || '-') + ' / ' + String(payload.regime || '').toUpperCase();
    entryCountEl.textContent = Array.isArray(payload.entries) ? String(payload.entries.length) : '0';
    checksumStateEl.textContent = 'Verified ' + String(payload.checksum || '').slice(0, 8);
    checksumStateEl.className = 'val ok';
  }

  function renderMetrics(metrics) {
    if (!metrics) return;
    if (emptyConfirmedEl) {
      emptyConfirmedEl.textContent = String(metrics.confirmedEmptySchedules || 0);
      emptyConfirmedEl.title = EMPTY_CONFIRMED_LABEL;
    }
    if (verifiedCountEl) {
      verifiedCountEl.textContent = String(metrics.verifiedCount || 0);
    }
  }

  function getActiveTab() {
    return new Promise((resolve) => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        resolve(tabs && tabs.length > 0 ? tabs[0] : null);
      });
    });
  }

  function sendTabMessage(tabId, message) {
    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, message, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message || 'Tab unreachable.' });
          return;
        }
        resolve(resp || { ok: false, error: 'No response from content script.' });
      });
    });
  }

  async function saveVerifiedPayload(payload) {
    await chrome.storage.local.set({ [STORAGE_KEY]: payload });
    renderPayload(payload);
  }

  async function loadBundledPayload() {
    try {
      const url = chrome.runtime.getURL('default_payload.json');
      const res = await fetch(url);
      if (!res.ok) {
        setStatus('No bundled default_payload.json found in this package.');
        return null;
      }
      const parsed = await res.json();
      const check = verifyPayload(parsed);
      if (!check.ok) {
        setStatus('Bundled payload rejected: ' + check.error);
        return null;
      }
      await saveVerifiedPayload(check.payload);
      setStatus('Loaded bundled signed payload for ' + check.payload.profileName + '.');
      return check.payload;
    } catch (err) {
      setStatus('Could not load bundled default_payload.json.');
      return null;
    }
  }

  async function refreshFromStorageAndTab() {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    if (stored && stored[STORAGE_KEY]) {
      const check = verifyPayload(stored[STORAGE_KEY]);
      if (check.ok) {
        renderPayload(check.payload);
      } else {
        setStatus('Stored payload failed integrity check.');
      }
    } else {
      await loadBundledPayload();
    }

    const tab = await getActiveTab();
    if (tab && tab.id) {
      const state = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_GET_STATE' });
      if (state && state.ok) {
        renderMetrics(state.queueState);
        if (state.statusText) setStatus(state.statusText);
      }
    }
  }

  async function runTabCommand(commandType, label) {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('No active browser tab found.');
      return;
    }
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const payload = stored ? stored[STORAGE_KEY] : null;
    const resp = await sendTabMessage(tab.id, { type: commandType, payload });
    if (!resp.ok) {
      setStatus(label + ' failed: ' + (resp.error || 'Unknown error.'));
      return;
    }
    if (resp.queueState) renderMetrics(resp.queueState);
    setStatus(resp.message || label + ' completed.');
  }

  function broadcastPayloadToItdTabs(payload) {
    return new Promise((resolve) => {
      chrome.tabs.query({ url: 'https://*.incometax.gov.in/*' }, (tabs) => {
        if (!tabs || tabs.length === 0) {
          resolve(0);
          return;
        }
        let sent = 0;
        let remaining = tabs.length;
        for (let i = 0; i < tabs.length; i++) {
          const t = tabs[i];
          if (!t || !t.id) {
            remaining--;
            if (remaining === 0) resolve(sent);
            continue;
          }
          chrome.tabs.sendMessage(t.id, { type: 'TAX_CALC_SYNC_PAYLOAD', payload }, () => {
            if (!chrome.runtime.lastError) {
              sent++;
            }
            remaining--;
            if (remaining === 0) resolve(sent);
          });
        }
      });
    });
  }

  function isItdPortalUrl(urlStr) {
    const u = String(urlStr || '').toLowerCase();
    return u.includes('incometax.gov.in');
  }

  function extractPayloadFromAllFrames(tabId) {
    return new Promise((resolve) => {
      if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        resolve({ ok: false, error: 'chrome.scripting permission unavailable.' });
        return;
      }
      chrome.scripting.executeScript(
        {
          target: { tabId: tabId, allFrames: true },
          world: 'MAIN',
          func: () => {
            try {
              if (window.TAX_CALC_LIVE_PAYLOAD) {
                return JSON.stringify(window.TAX_CALC_LIVE_PAYLOAD);
              }
              return window.localStorage.getItem('TAX_CALC_ITD_PAYLOAD_V5');
            } catch (e) {
              return null;
            }
          },
        },
        (results) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message || 'Could not inspect active tab frames.' });
            return;
          }
          if (!Array.isArray(results)) {
            resolve({ ok: false, error: 'No frames returned from active tab.' });
            return;
          }
          for (let i = 0; i < results.length; i++) {
            const rawStr = results[i] && results[i].result;
            if (typeof rawStr !== 'string' || !rawStr) continue;
            try {
              const parsed = JSON.parse(rawStr);
              const check = verifyPayload(parsed);
              if (check.ok) {
                resolve({ ok: true, payload: check.payload });
                return;
              }
            } catch (e) {
              // try next frame result
            }
          }
          resolve({ ok: false, error: 'No verified TAX CALC. payload found across tab frames.' });
        },
      );
    });
  }

  document.getElementById('btn-sync').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('No active browser tab found.');
      return;
    }

    // Mode 1: On eportal.incometax.gov.in — push stored unified payload to the ITD tab.
    if (isItdPortalUrl(tab.url)) {
      const stored = await chrome.storage.local.get(['TAX_CALC_ITD_PAYLOAD_V5']);
      const candidate = stored ? stored[STORAGE_KEY] : null;
      if (!candidate) {
        setStatus('No payload in storage yet. Click SYNC TAB on your TAX CALC. tab first.');
        return;
      }
      const check = verifyPayload(candidate);
      if (!check.ok) {
        setStatus('Stored payload failed check: ' + check.error);
        return;
      }
      renderPayload(check.payload);
      const sendResp = await sendTabMessage(tab.id, { type: 'TAX_CALC_SYNC_PAYLOAD', payload: check.payload });
      if (!sendResp.ok) {
        setStatus('Saved in storage, reload ITD tab if needed (' + (sendResp.error || 'no listener') + ').');
        return;
      }
      setStatus('Pushed live payload (' + check.payload.profileName + ' / ' + check.payload.itrForm + ') to ITD tab.');
      return;
    }

    // Mode 2: On TAX CALC. (localhost / *.run.app / *.scf.usercontent.goog) — scan allFrames.
    const frameCheck = await extractPayloadFromAllFrames(tab.id);
    if (!frameCheck.ok || !frameCheck.payload) {
      // Fallback: ask content script directly in case scripting returned empty.
      const fallback = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_PULL_PAGE_PAYLOAD' });
      if (!fallback || !fallback.ok || !fallback.payload) {
        setStatus(frameCheck.error || (fallback && fallback.error) || 'No signed TAX CALC. payload found.');
        return;
      }
      const checkFb = verifyPayload(fallback.payload);
      if (!checkFb.ok) {
        setStatus('Rejected payload: ' + checkFb.error);
        return;
      }
      await saveVerifiedPayload(checkFb.payload);
      const fbSent = await broadcastPayloadToItdTabs(checkFb.payload);
      setStatus('Synced ' + checkFb.payload.profileName + ' (' + checkFb.payload.itrForm + '). Broadcast to ' + fbSent + ' ITD tab(s).');
      return;
    }

    await saveVerifiedPayload(frameCheck.payload);
    const itdCount = await broadcastPayloadToItdTabs(frameCheck.payload);
    setStatus('Synced ' + frameCheck.payload.profileName + ' (' + frameCheck.payload.itrForm + '). Broadcast to ' + itdCount + ' ITD tab(s).');
  });

  document.getElementById('btn-clipboard').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      const parsed = JSON.parse(text);
      const check = verifyPayload(parsed);
      if (!check.ok) {
        setStatus('Clipboard rejected: ' + check.error);
        return;
      }
      await saveVerifiedPayload(check.payload);
      setStatus('Loaded clipboard payload: ' + check.payload.profileName + '.');
    } catch (err) {
      setStatus('Clipboard does not contain valid signed payload JSON.');
    }
  });

  document.getElementById('btn-default').addEventListener('click', async () => {
    await loadBundledPayload();
  });

  document.getElementById('btn-autopilot').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_START_AUTOPILOT', 'Auto-Pilot');
  });

  document.getElementById('btn-dryrun').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_DRY_RUN', 'Dry-Run');
  });

  document.getElementById('btn-fill').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_FILL_PAGE', 'Fill Page');
  });

  document.getElementById('btn-undo').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_UNDO', 'Undo');
  });

  document.getElementById('btn-stop').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_STOP_AUTOPILOT', 'Stop');
  });

  document.getElementById('btn-download-log').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('Open the ITD portal tab to export diagnostic log.');
      return;
    }
    const resp = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_EXPORT_LOG' });
    if (!resp || !resp.ok || !resp.logJson) {
      setStatus((resp && resp.error) || 'Could not collect diagnostic log.');
      return;
    }
    const blob = new Blob([resp.logJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = resp.filename || ('taxcalc-itd-autopilot-v5-log-' + Date.now() + '.json');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatus('Downloaded diagnostic JSON log.');
  });

  refreshFromStorageAndTab();
})();`;

const CONTENT_SCRIPT_JS = `(() => {
  'use strict';

  const ENGINE_VERSION = '${EXTENSION_VERSION}';
  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'TAX_CALC_ITD_PAYLOAD_V5';
  const QUEUE_KEY = 'TAX_CALC_AUTOPILOT_QUEUE_V5';
  const DIAG_LOG_KEY = 'TAX_CALC_DIAGNOSTIC_LOG_V5';
  const HUD_HOST_ID = 'tax-calc-autopilot-hud-v5';
  const EXCLUDED_HUD_IDS = [
    'tax-calc-autopilot-hud-v4',
    'tax-calc-autopilot-hud-v5',
    'tax-calc-mv3-shadow-dock-host',
  ];

  // Read-only calculated ITD portal fields — NEVER write to these.
  const READONLY_FORMULA_KEYS = [
    'NetSalary',
    'CostOfGoodsPrdcd',
    'GrossProfitFrmBusProf',
    'TotScheduleCGFor23',
    'TotalChapVIADeductions',
    'GrossTotalIncome',
    'RefundDue',
    'TotIncFromOS',
    'NetIncFromOS',
    'FullConsideration50C',
    'TotalDedn',
    'Total80C',
    'Total80D',
    'TotalAssets',
    'TotalLiabilities',
    'GrossTotIncome',
    'TotalIncome',
    'TotTaxPlusIntrstPay',
    'TotalTaxesPaid',
    'BalTaxPayable',
    'NetIncome',
    'IncomeChargeableUnderHeadSal',
    'IncomeChargeableUnderHeadHP',
    'TotalIncomeFromHP',
    'TotalCapitalGains',
    'TotalSTCG',
    'TotalLTCG',
    'TotDeduction',
    'NetProfit',
    'GrossReceipts',
    'GrossTurnover',
    'TotalTaxPayable',
    'NetTaxPayable',
    'TaxPayable',
    'TaxOnTotalIncome',
    'AggregateIncome',
    'TotIncUnderHeadBusProf',
    'TotalIncomeOS',
    'IncomeFromSal',
    'TotalAllowance',
    'DeductionUs16',
    'AnnualValue',
    'StandardDeduction',
    'TotalImmovable',
    'TotalMovable',
    'Balance',
  ];

  const FORBIDDEN_BUTTON_TERMS = [
    'delete',
    'cancel',
    'back',
    'submit',
    'remove',
    'reset',
    'logout',
    'log out',
    'proceed to e-verify',
    'e-verify',
    'verify return',
    'preview return',
    'proceed to verification',
    'download json',
    'add more schedules',
    'dashboard',
  ];

  const ACTIVE_EMPTY_ALLOWLIST = [
    'ManufacturingAccount',
    'TradingAccount',
    'PARTA_OI',
    'ScheduleCYLA',
    'ScheduleBFLA',
    'ScheduleCFL',
    'ScheduleSI',
    'PartB_TI',
    'PartB_TTI',
  ];

  const NESTED_ONE_ROW_ADD_GATES = [
    'TrnsfImmblPrprtyDtls_add_another',
    'ExemptionOrDednUs54Dtls_add_another',
  ];

  const SUBFORM_ROUTE_MARKERS = [
    'ScheduleOS.ScheduleOS_Gr1',
    'EquityMFonSTT.0',
    'ScheduleVDADtls.0',
    'Schedule112ADtls.0',
    'SaleofLandBuildDtls.0',
  ];

  const TAB_CHAR = String.fromCharCode(9);
  const LF_CHAR = String.fromCharCode(10);
  const CR_CHAR = String.fromCharCode(13);
  const NBSP_CHAR = String.fromCharCode(160);

  let activePayload = null;
  let lastUndoSnapshot = [];
  let executionTrace = [];
  let stepInFlight = false;
  let resumeTimer = null;
  let hudRefs = null;
  let currentStatusText = 'Ready.';

  function normalizeText(value) {
    let s = String(value === null || value === undefined ? '' : value);
    s = s.split(CR_CHAR).join(' ').split(LF_CHAR).join(' ').split(TAB_CHAR).join(' ').split(NBSP_CHAR).join(' ');
    return s.split(' ').filter(Boolean).join(' ').trim().toLowerCase();
  }

  function compactToken(value) {
    const lower = normalizeText(value);
    let out = '';
    for (let i = 0; i < lower.length; i++) {
      const ch = lower.charCodeAt(i);
      const isAlpha = ch >= 97 && ch <= 122;
      const isDigit = ch >= 48 && ch <= 57;
      if (isAlpha || isDigit) out += lower.charAt(i);
    }
    return out;
  }

  function stripNonNumericText(value) {
    const raw = String(value === null || value === undefined ? '' : value).trim();
    let out = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charAt(i);
      if ((ch >= '0' && ch <= '9') || ch === '.' || (ch === '-' && out.length === 0)) {
        out += ch;
      }
    }
    return out;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function loadTrace() {
    try {
      const raw = sessionStorage.getItem(DIAG_LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) executionTrace = parsed.slice(-400);
      }
    } catch (e) {
      // ignore storage errors
    }
  }

  function saveTrace() {
    try {
      sessionStorage.setItem(DIAG_LOG_KEY, JSON.stringify(executionTrace.slice(-400)));
    } catch (e) {
      // ignore quota errors
    }
  }

  function logEvent(eventType, detail) {
    const entry = {
      ts: new Date().toISOString(),
      url: String(window.location.href || ''),
      hash: String(window.location.hash || ''),
      event: eventType,
      detail: detail || null,
    };
    executionTrace.push(entry);
    if (executionTrace.length > 400) {
      executionTrace = executionTrace.slice(-400);
    }
    saveTrace();
  }

  function defaultQueueState() {
    return {
      isRunning: false,
      attemptedCardKeys: [],
      confirmedEmptySchedules: 0,
      verifiedCount: 0,
    };
  }

  function readQueueState() {
    try {
      const raw = sessionStorage.getItem(QUEUE_KEY);
      if (!raw) return defaultQueueState();
      const parsed = JSON.parse(raw);
      return {
        isRunning: Boolean(parsed && parsed.isRunning),
        attemptedCardKeys: Array.isArray(parsed && parsed.attemptedCardKeys) ? parsed.attemptedCardKeys : [],
        confirmedEmptySchedules: Number((parsed && parsed.confirmedEmptySchedules) || 0),
        verifiedCount: Number((parsed && parsed.verifiedCount) || 0),
      };
    } catch (e) {
      return defaultQueueState();
    }
  }

  function writeQueueState(next) {
    const clean = {
      isRunning: Boolean(next.isRunning),
      attemptedCardKeys: Array.isArray(next.attemptedCardKeys) ? next.attemptedCardKeys : [],
      confirmedEmptySchedules: Number(next.confirmedEmptySchedules || 0),
      verifiedCount: Number(next.verifiedCount || 0),
    };
    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(clean));
    } catch (e) {
      // ignore
    }
    updateHud();
    return clean;
  }

  ${CANONICAL_CHECKSUM_JS}

  function verifyPayload(candidate) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { ok: false, error: 'Payload is not an object.' };
    }
    if (candidate.magic !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid payload magic.' };
    }
    if (candidate.bridgeVersion !== undefined && candidate.bridgeVersion !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridgeVersion.' };
    }
    if (typeof candidate.checksum !== 'string' || candidate.checksum.length !== 16) {
      return { ok: false, error: 'Missing 16-char checksum.' };
    }
    if (computeChecksum(candidate) !== candidate.checksum) {
      return { ok: false, error: 'Checksum mismatch.' };
    }
    return { ok: true, payload: candidate };
  }

  async function ensurePayloadLoaded(overridePayload) {
    if (overridePayload) {
      const v = verifyPayload(overridePayload);
      if (v.ok) {
        activePayload = v.payload;
        try {
          await chrome.storage.local.set({ [STORAGE_KEY]: v.payload });
        } catch (e) {
          // ignore
        }
        return v.payload;
      }
      logEvent('payload_rejected', v.error);
      return null;
    }

    if (activePayload) {
      const v = verifyPayload(activePayload);
      if (v.ok) return v.payload;
      activePayload = null;
    }

    try {
      const stored = await chrome.storage.local.get(['TAX_CALC_ITD_PAYLOAD_V5']);
      if (stored && stored[STORAGE_KEY]) {
        const v = verifyPayload(stored[STORAGE_KEY]);
        if (v.ok) {
          activePayload = v.payload;
          return v.payload;
        }
      }
    } catch (e) {
      // ignore storage errors
    }

    // Fallback: try bundled default_payload.json via web_accessible_resources.
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
        const url = chrome.runtime.getURL('default_payload.json');
        const res = await fetch(url);
        if (res.ok) {
          const parsed = await res.json();
          const v = verifyPayload(parsed);
          if (v.ok) {
            activePayload = v.payload;
            try {
              await chrome.storage.local.set({ [STORAGE_KEY]: v.payload });
            } catch (e) {
              // ignore
            }
            logEvent('bundled_payload_loaded', { profile: v.payload.profileName, itrForm: v.payload.itrForm });
            return v.payload;
          }
          logEvent('bundled_payload_rejected', v.error);
        }
      }
    } catch (e) {
      // default_payload.json not bundled — ignore cleanly
    }

    return null;
  }

  function isInExcludedChrome(el) {
    if (!el || !el.closest) return false;
    for (let i = 0; i < EXCLUDED_HUD_IDS.length; i++) {
      if (el.closest('#' + EXCLUDED_HUD_IDS[i])) return true;
    }
    if (el.closest('nav')) return true;
    if (el.closest('.breadcrumb')) return true;
    if (el.closest('[aria-label]')) {
      const ariaHolder = el.closest('[aria-label]');
      if (ariaHolder && normalizeText(ariaHolder.getAttribute('aria-label')).includes('breadcrumb')) {
        return true;
      }
    }
    return false;
  }

  function isVisible(el) {
    if (!el || isInExcludedChrome(el)) return false;
    if (el.disabled) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isForbiddenButtonText(text) {
    const norm = normalizeText(text);
    if (!norm) return false;
    for (let i = 0; i < FORBIDDEN_BUTTON_TERMS.length; i++) {
      if (norm === FORBIDDEN_BUTTON_TERMS[i] || norm.includes(FORBIDDEN_BUTTON_TERMS[i])) {
        return true;
      }
    }
    return false;
  }

  function getButtonLabel(el) {
    if (!el) return '';
    if (el.tagName === 'INPUT') return normalizeText(el.value || el.getAttribute('aria-label') || '');
    return normalizeText(el.innerText || el.textContent || el.getAttribute('aria-label') || '');
  }

  function isSessionEnded() {
    const href = String(window.location.href || '').toLowerCase();
    if (href.includes('/login') || href.includes('session-timeout') || href.includes('sessionexpired')) {
      return true;
    }
    const bodyText = normalizeText(document.body ? document.body.innerText : '');
    if (
      bodyText.includes('session has expired') ||
      bodyText.includes('session timed out') ||
      bodyText.includes('please login again') ||
      bodyText.includes('please log in again')
    ) {
      return true;
    }
    const pwdInput = document.querySelector('input[type="password"]');
    if (pwdInput && isVisible(pwdInput)) {
      return true;
    }
    return false;
  }

  function isReadonlyFormulaField(el) {
    if (!el) return true;
    const tokens = [
      String(el.id || ''),
      String(el.name || ''),
      String(el.getAttribute('formcontrolname') || ''),
      String(el.getAttribute('data-itd-field') || ''),
    ];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!t) continue;
      const tCompact = compactToken(t);
      for (let j = 0; j < READONLY_FORMULA_KEYS.length; j++) {
        const key = READONLY_FORMULA_KEYS[j];
        if (t === key || t.includes('.' + key) || t.endsWith('_' + key) || tCompact === compactToken(key)) {
          return true;
        }
      }
    }
    return false;
  }

  function isPortalWebsiteHost() {
    const host = String(window.location.hostname || '').toLowerCase();
    return (
      host.includes('incometax.gov.in') ||
      document.querySelector('fo-schedules-summary') !== null ||
      document.querySelector('[data-itd-schedule]') !== null ||
      document.querySelector('mat-expansion-panel-header') !== null
    );
  }

  function detectSubformRoute() {
    const routeText = String(window.location.pathname || '') + ' ' + String(window.location.hash || '');
    for (let i = 0; i < SUBFORM_ROUTE_MARKERS.length; i++) {
      if (routeText.includes(SUBFORM_ROUTE_MARKERS[i])) {
        return SUBFORM_ROUTE_MARKERS[i];
      }
    }
    // Check visible sub-form save button ids when Angular omits sub-form from URL.
    const buttons = document.querySelectorAll('button, input[type="button"], input[type="submit"]');
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (!isVisible(b)) continue;
      const id = String(b.id || '');
      const lbl = getButtonLabel(b);
      if (lbl === 'save' && id.endsWith('_save')) {
        for (let j = 0; j < SUBFORM_ROUTE_MARKERS.length; j++) {
          const base = SUBFORM_ROUTE_MARKERS[j].split('.')[0];
          if (id.includes(base)) return id.replace('_save', '');
        }
        return id.replace('_save', '');
      }
    }
    return null;
  }

  function detectCurrentPage() {
    const urlText = String(window.location.pathname || '') + ' ' + String(window.location.hash || '');
    const summaryEl = document.querySelector('fo-schedules-summary');
    const visibleSummaryCards = findReturnSummaryCards();

    const isSummary =
      (summaryEl !== null && isVisible(summaryEl)) ||
      (visibleSummaryCards.length > 0 && !detectSubformRoute());

    const subformId = detectSubformRoute();

    // Detect active schedule key from data-itd-schedule, URL pathname/hash (skipping wizard routes), then headings.
    let activeScheduleKey = null;
    const explicitSections = document.querySelectorAll('[data-itd-schedule]');
    for (let i = 0; i < explicitSections.length; i++) {
      const sec = explicitSections[i];
      if (isVisible(sec)) {
        const key = sec.getAttribute('data-itd-schedule');
        if (key) {
          activeScheduleKey = key;
          break;
        }
      }
    }

    const routeLower = urlText.toLowerCase();
    const isWizardExcludedRoute =
      routeLower.includes('fo-select-schedules') || routeLower.includes('fo-proceed');

    if (!activeScheduleKey && !isWizardExcludedRoute && activePayload && Array.isArray(activePayload.scheduleDirectives)) {
      for (let i = 0; i < activePayload.scheduleDirectives.length; i++) {
        const dir = activePayload.scheduleDirectives[i];
        const names = [dir.angularRoute, dir.itdScheduleName, dir.scheduleKey];
        for (let j = 0; j < names.length; j++) {
          const token = String(names[j] || '').toLowerCase();
          if (token && token.length >= 4 && routeLower.includes(token)) {
            activeScheduleKey = dir.itdScheduleName || dir.scheduleKey;
            break;
          }
        }
        if (activeScheduleKey) break;
      }
    }

    if (!activeScheduleKey && !isWizardExcludedRoute) {
      const urlMap = [
        ['manufacturingaccount', 'ManufacturingAccount'],
        ['tradingaccount', 'TradingAccount'],
        ['parta_oi', 'PARTA_OI'],
        ['parta_pl', 'PARTA_PL'],
        ['parta_bs', 'PARTA_BS'],
        ['itr3schedulebp', 'ITR3ScheduleBP'],
        ['schedulecyla', 'ScheduleCYLA'],
        ['schedulebfla', 'ScheduleBFLA'],
        ['schedulecfl', 'ScheduleCFL'],
        ['schedulesi', 'ScheduleSI'],
        ['partb_ti', 'PartB_TI'],
        ['partb_tti', 'PartB_TTI'],
        ['scheduleos', 'ScheduleOS'],
        ['schedulecgfor23', 'ScheduleCGFor23'],
        ['schedule112a', 'Schedule112A'],
        ['schedulevda', 'ScheduleVDA'],
        ['schedulehp', 'ScheduleHP'],
        ['schedules', 'ScheduleS'],
        ['schedule80c', 'Schedule80C'],
        ['schedule80d', 'Schedule80D'],
        ['schedulevia', 'ScheduleVIA'],
        ['scheduletds1', 'ScheduleTDS1'],
        ['scheduletds2', 'ScheduleTDS2'],
        ['scheduleit', 'ScheduleIT'],
        ['scheduleal', 'ScheduleAL'],
      ];
      const segments = routeLower.split('/').join(' ').split('#').join(' ').split('?').join(' ').split(' ').filter(Boolean);
      for (let i = 0; i < urlMap.length; i++) {
        for (let s = 0; s < segments.length; s++) {
          if (segments[s] === urlMap[i][0] || segments[s].includes(urlMap[i][0])) {
            activeScheduleKey = urlMap[i][1];
            break;
          }
        }
        if (activeScheduleKey) break;
      }
    }

    if (!activeScheduleKey && !isWizardExcludedRoute) {
      const headings = document.querySelectorAll('h1, h2, h3, .page-title, .schedule-header');
      let headingBlob = '';
      for (let i = 0; i < headings.length; i++) {
        if (isVisible(headings[i])) {
          headingBlob += ' ' + normalizeText(headings[i].innerText || headings[i].textContent || '');
        }
      }
      if (headingBlob) {
        const map = [
          ['manufacturing account', 'ManufacturingAccount'],
          ['trading account', 'TradingAccount'],
          ['other information', 'PARTA_OI'],
          ['schedule cyla', 'ScheduleCYLA'],
          ['schedule bfla', 'ScheduleBFLA'],
          ['schedule cfl', 'ScheduleCFL'],
          ['schedule si', 'ScheduleSI'],
          ['part b-ti', 'PartB_TI'],
          ['part b - ti', 'PartB_TI'],
          ['part b-tti', 'PartB_TTI'],
          ['part b - tti', 'PartB_TTI'],
          ['schedule os', 'ScheduleOS'],
          ['other sources', 'ScheduleOS'],
          ['schedule cg', 'ScheduleCGFor23'],
          ['capital gain', 'ScheduleCGFor23'],
          ['schedule 112a', 'Schedule112A'],
          ['schedule vda', 'ScheduleVDA'],
          ['schedule hp', 'ScheduleHP'],
          ['house property', 'ScheduleHP'],
          ['schedule s', 'ScheduleS'],
          ['income from salary', 'ScheduleS'],
          ['profit and loss', 'PARTA_PL'],
          ['part a-pl', 'PARTA_PL'],
          ['part a - pl', 'PARTA_PL'],
          ['balance sheet', 'PARTA_BS'],
          ['schedule vi-a', 'ScheduleVIA'],
          ['schedule via', 'ScheduleVIA'],
          ['deductions under chapter', 'ScheduleVIA'],
          ['taxes paid', 'ScheduleIT'],
          ['schedule tds', 'ScheduleTDS1'],
          ['schedule al', 'ScheduleAL'],
        ];
        for (let i = 0; i < map.length; i++) {
          if (headingBlob.includes(map[i][0])) {
            activeScheduleKey = map[i][1];
            break;
          }
        }
      }
    }

    return {
      isReturnSummary: isSummary,
      isSubform: Boolean(subformId),
      subformId: subformId,
      activeScheduleKey: activeScheduleKey,
      summaryCardCount: visibleSummaryCards.length,
      url: String(window.location.href || ''),
      hash: String(window.location.hash || ''),
    };
  }

  function mapScheduleAlias(rawKey) {
    const k = String(rawKey || '').trim();
    const compact = compactToken(k);
    if (!compact) return '';
    if (compact === 'salary' || compact === 'schedules') return 'ScheduleS';
    if (compact === 'houseproperty' || compact === 'schedulehp') return 'ScheduleHP';
    if (compact === 'business' || compact === 'partapl' || compact === 'profitloss') return 'PARTA_PL';
    if (compact === 'capitalgains' || compact === 'schedulecg' || compact === 'schedulecgfor23') return 'ScheduleCGFor23';
    if (compact === 'schedule112a') return 'Schedule112A';
    if (compact === 'schedulevda') return 'ScheduleVDA';
    if (compact === 'othersources' || compact === 'scheduleos') return 'ScheduleOS';
    if (compact === 'deductionsvia' || compact === 'schedulevia' || compact === 'schedule80c' || compact === 'schedule80d') return 'ScheduleVIA';
    if (compact === 'taxespaid' || compact === 'scheduleit' || compact === 'scheduletds1' || compact === 'scheduletds2' || compact === 'scheduletcs') return 'ScheduleIT';
    if (compact === 'manufacturingaccount') return 'ManufacturingAccount';
    if (compact === 'tradingaccount') return 'TradingAccount';
    if (compact === 'partaoi') return 'PARTA_OI';
    if (compact === 'schedulecyla') return 'ScheduleCYLA';
    if (compact === 'schedulebfla') return 'ScheduleBFLA';
    if (compact === 'schedulecfl') return 'ScheduleCFL';
    if (compact === 'schedulesi') return 'ScheduleSI';
    if (compact === 'partbti') return 'PartB_TI';
    if (compact === 'partbtti') return 'PartB_TTI';
    if (compact === 'scheduleal') return 'ScheduleAL';
    return k;
  }

  function extractCardTitle(cardEl) {
    if (!cardEl) return '';
    const titleNode = cardEl.querySelector('h2, h3, h4, .card-title, .schedule-name, .schedule-title, strong');
    const raw = titleNode ? (titleNode.innerText || titleNode.textContent || '') : (cardEl.innerText || cardEl.textContent || '');
    const cleaned = normalizeText(raw)
      .replace('provide your confirmation', '')
      .replace('modify if required', '')
      .replace('pending', '')
      .trim();
    return cleaned.slice(0, 80);
  }

  // 1. Live Return Summary Card Discovery (zero hardcoded step lists)
  function findReturnSummaryCards() {
    const scopeRoot = document.querySelector('fo-schedules-summary') || document.body;
    if (!scopeRoot) return [];

    const candidates = scopeRoot.querySelectorAll(
      'mat-card, .schedule-card, .summary-card, [role="button"], button, a, div[tabindex="0"], section > div'
    );

    const results = [];
    const seenKeys = [];
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!isVisible(el)) continue;
      // Avoid large outer container divs wrapping many cards.
      if (el.children && el.children.length > 14) continue;
      const text = normalizeText(el.innerText || el.textContent || '');
      if (!text || text.length < 4 || text.length > 260) continue;

      if (isForbiddenButtonText(text)) continue;

      const hasPendingStatus =
        text.includes('provide your confirmation') ||
        text.includes('modify if required');

      if (!hasPendingStatus) continue;

      const alreadyDone =
        (text.includes('confirmed') && !text.includes('provide your confirmation')) ||
        text.includes('completed');
      if (alreadyDone) continue;

      const title = extractCardTitle(el);
      if (!title || isForbiddenButtonText(title)) continue;

      const cardKey = compactToken(title);
      if (!cardKey || seenKeys.indexOf(cardKey) !== -1) continue;
      seenKeys.push(cardKey);

      results.push({ el: el, title: title, cardKey: cardKey, statusText: text });
    }
    return results;
  }

  // 2. Accordion Expander (strictly excludes <mat-select>)
  async function expandAllAccordions() {
    let clicked = 0;
    const buttons = document.querySelectorAll('button, a[role="button"], [role="button"]');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn)) continue;
      if (btn.tagName === 'MAT-SELECT' || btn.closest('mat-select')) continue;
      const lbl = getButtonLabel(btn);
      if (lbl === 'expand all') {
        btn.click();
        clicked++;
        logEvent('accordion_expand_all', { label: lbl, id: btn.id || '' });
        await sleep(500);
        return clicked;
      }
    }

    const headers = document.querySelectorAll('mat-expansion-panel-header[aria-expanded="false"]');
    for (let i = 0; i < headers.length; i++) {
      const hdr = headers[i];
      if (!isVisible(hdr)) continue;
      // Never touch mat-select dropdowns during accordion expansion.
      if (hdr.tagName === 'MAT-SELECT' || hdr.closest('mat-select')) continue;
      hdr.click();
      clicked++;
      logEvent('accordion_header_clicked', { id: hdr.id || '', text: normalizeText(hdr.innerText || hdr.textContent || '') });
      await sleep(180);
    }

    const showDetailsButtons = document.querySelectorAll('.show-content');
    for (let i = 0; i < showDetailsButtons.length; i++) {
      const btn = showDetailsButtons[i];
      if (!isVisible(btn)) continue;
      if (btn.tagName === 'MAT-SELECT' || btn.closest('mat-select')) continue;
      const lbl = getButtonLabel(btn);
      if (lbl.startsWith('show details')) {
        btn.click();
        clicked++;
        logEvent('accordion_show_details_clicked', { id: btn.id || '', label: lbl });
        await sleep(180);
      }
    }

    if (clicked > 0) await sleep(350);
    return clicked;
  }

  function waitForDomMutation(timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      let timer = null;
      const observer = new MutationObserver(() => {
        if (done) return;
        done = true;
        observer.disconnect();
        if (timer) clearTimeout(timer);
        setTimeout(() => resolve(true), 120);
      });
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true, attributes: true });
      }
      timer = setTimeout(() => {
        if (done) return;
        done = true;
        observer.disconnect();
        resolve(false);
      }, timeoutMs || 1500);
    });
  }

  function nearestSectionText(el) {
    let cur = el;
    for (let depth = 0; depth < 6 && cur; depth++) {
      const heading = cur.querySelector && cur.querySelector('h2, h3, h4, h5, mat-panel-title, .section-title, legend');
      if (heading) {
        const txt = normalizeText(heading.innerText || heading.textContent || '');
        if (txt) return txt;
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function isRowZeroMountedForGate(gateId) {
    const base = String(gateId || '')
      .replace('_add_another', '')
      .replace('_edit', '')
      .replace('_add', '');
    if (!base) return false;
    const inputs = document.querySelectorAll('input, mat-select, select');
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      if (!isVisible(el)) continue;
      const id = String(el.id || '');
      const name = String(el.getAttribute('name') || '');
      if (id.includes(base + '.0') || name.includes(base + '.0') || id.includes(base + '_0')) {
        return true;
      }
    }
    return false;
  }

  // 3. Section-Targeted Gate Clicker
  async function clickGateAndWait(sectionHint, addGateDomId, rowCountHint) {
    const targetDomId = String(addGateDomId || '').trim();
    const hintNorm = normalizeText(sectionHint || '');
    const hintTokens = hintNorm.split(' ').filter((t) => t.length >= 3);

    // Guard against redundant nested "+ Add Another" clicks when row .0 already exists for 1-row payloads.
    if (targetDomId) {
      for (let i = 0; i < NESTED_ONE_ROW_ADD_GATES.length; i++) {
        if (targetDomId.includes(NESTED_ONE_ROW_ADD_GATES[i]) && (rowCountHint || 1) <= 1) {
          if (isRowZeroMountedForGate(targetDomId)) {
            logEvent('gate_skipped_nested_row0', { targetDomId: targetDomId });
            return false;
          }
        }
      }
    }

    const buttons = document.querySelectorAll(
      'button, input[type="button"], a[role="button"], label[id$="_add_lbl"], label[id$="_lbl"], a[id$="_add_lbl"], a[id$="_lbl"]'
    );
    let bestBtn = null;
    let bestScore = 0;

    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn)) continue;
      if (btn.tagName === 'MAT-SELECT' || btn.closest('mat-select')) continue;
      const id = String(btn.id || '');
      const lbl = getButtonLabel(btn);
      if (isForbiddenButtonText(lbl)) continue;

      const isGateAction =
        lbl === 'edit' ||
        lbl === 'add' ||
        lbl === '+ add' ||
        lbl === 'add another' ||
        lbl === '+ add another' ||
        lbl === 'add details' ||
        id.endsWith('_edit') ||
        id.endsWith('_add_another') ||
        id.endsWith('_add') ||
        id.endsWith('_add_lbl') ||
        id.endsWith('_lbl');

      if (!isGateAction) continue;

      // Never click nested sub-table add_another when row .0 is mounted and payload has 1 row.
      let skipNested = false;
      for (let j = 0; j < NESTED_ONE_ROW_ADD_GATES.length; j++) {
        if (id.includes(NESTED_ONE_ROW_ADD_GATES[j]) && (rowCountHint || 1) <= 1 && isRowZeroMountedForGate(id)) {
          skipNested = true;
          break;
        }
      }
      if (skipNested) continue;

      let score = 0;
      if (targetDomId && (id === targetDomId || id.includes(targetDomId))) {
        score += 100;
      }

      const secTxt = nearestSectionText(btn);
      const idLower = id.toLowerCase();
      for (let k = 0; k < hintTokens.length; k++) {
        const tok = hintTokens[k];
        if (idLower.includes(tok)) score += 12;
        if (secTxt.includes(tok)) score += 6;
      }

      if (score > bestScore) {
        bestScore = score;
        bestBtn = btn;
      }
    }

    if (!bestBtn || bestScore < 6) {
      return false;
    }

    logEvent('gate_clicked', {
      id: bestBtn.id || '',
      label: getButtonLabel(bestBtn),
      sectionHint: sectionHint || '',
      targetDomId: targetDomId,
      score: bestScore,
    });
    bestBtn.scrollIntoView({ block: 'center' });
    bestBtn.click();
    await waitForDomMutation(1500);
    await sleep(250);
    return true;
  }

  function getUnifiedEntries(payload) {
    const out = [];
    if (payload && Array.isArray(payload.entries)) {
      for (let i = 0; i < payload.entries.length; i++) {
        const e = payload.entries[i];
        if (!e) continue;
        const scheduleVal = mapScheduleAlias(e.schedule || e.scheduleKey || '');
        out.push({
          fieldId: String(e.fieldId || e.itdFieldKey || ''),
          label: String(e.label || ''),
          value: e.value,
          fieldType: String(e.fieldType || 'currency').toLowerCase(),
          sectionHint: String(e.sectionHint || ''),
          scheduleKey: scheduleVal,
        });
      }
    }

    // Minimal fallback mapping only for schedules that have zero typed entries in payload.entries.
    const hasFor = (key) => {
      const target = mapScheduleAlias(key);
      for (let i = 0; i < out.length; i++) {
        if (out[i].scheduleKey === target) return true;
      }
      return false;
    };

    const s = payload && payload.schedules ? payload.schedules : {};
    if (s.salary && s.salary.active && !hasFor('ScheduleS')) {
      out.push({ fieldId: 'Salaries', label: 'Salary sec 17(1)', value: s.salary.sec17_1, fieldType: 'currency', sectionHint: 'ScheduleS', scheduleKey: 'ScheduleS' });
      if (s.salary.sec17_2) out.push({ fieldId: 'PerquisitesValue', label: 'Perquisites sec 17(2)', value: s.salary.sec17_2, fieldType: 'currency', sectionHint: 'ScheduleS', scheduleKey: 'ScheduleS' });
      if (s.salary.sec17_3) out.push({ fieldId: 'ProfitsinSalary', label: 'Profits in lieu 17(3)', value: s.salary.sec17_3, fieldType: 'currency', sectionHint: 'ScheduleS', scheduleKey: 'ScheduleS' });
      if (s.salary.professionalTax16_iii) out.push({ fieldId: 'TaxPaidonEmployment', label: 'Professional tax u/s 16(iii)', value: s.salary.professionalTax16_iii, fieldType: 'currency', sectionHint: 'ScheduleS', scheduleKey: 'ScheduleS' });
    }
    if (s.houseProperty && s.houseProperty.active && !hasFor('ScheduleHP')) {
      if (s.houseProperty.grossRent) out.push({ fieldId: 'AnnualLetableValue', label: 'Gross Rent Received', value: s.houseProperty.grossRent, fieldType: 'currency', sectionHint: 'ScheduleHP', scheduleKey: 'ScheduleHP' });
      if (s.houseProperty.municipalTaxes) out.push({ fieldId: 'TotalUnrealizedAndTax', label: 'Municipal Taxes Paid', value: s.houseProperty.municipalTaxes, fieldType: 'currency', sectionHint: 'ScheduleHP', scheduleKey: 'ScheduleHP' });
      if (s.houseProperty.homeLoanInterest24b) out.push({ fieldId: 'IntOnBorwCap', label: 'Home Loan Interest u/s 24(b)', value: s.houseProperty.homeLoanInterest24b, fieldType: 'currency', sectionHint: 'ScheduleHP', scheduleKey: 'ScheduleHP' });
    }
    if (s.deductionsVIA && s.deductionsVIA.active && !hasFor('ScheduleVIA')) {
      if (s.deductionsVIA.sec80C) out.push({ fieldId: 'Section80C', label: 'Section 80C', value: s.deductionsVIA.sec80C, fieldType: 'currency', sectionHint: 'ScheduleVIA', scheduleKey: 'ScheduleVIA' });
      if (s.deductionsVIA.sec80CCD1B) out.push({ fieldId: 'Section80CCC', label: 'Section 80CCD(1B)', value: s.deductionsVIA.sec80CCD1B, fieldType: 'currency', sectionHint: 'ScheduleVIA', scheduleKey: 'ScheduleVIA' });
      if (s.deductionsVIA.sec80CCD2) out.push({ fieldId: 'Section80CCDEmployer', label: 'Section 80CCD(2)', value: s.deductionsVIA.sec80CCD2, fieldType: 'currency', sectionHint: 'ScheduleVIA', scheduleKey: 'ScheduleVIA' });
      if (s.deductionsVIA.sec80D) out.push({ fieldId: 'Section80D', label: 'Section 80D', value: s.deductionsVIA.sec80D, fieldType: 'currency', sectionHint: 'ScheduleVIA', scheduleKey: 'ScheduleVIA' });
    }
    return out;
  }

  function filterEntriesForSchedule(entries, activeScheduleKey) {
    const target = mapScheduleAlias(activeScheduleKey);
    if (!target) return [];
    const matched = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const eKey = mapScheduleAlias(e.scheduleKey);
      if (eKey === target) {
        matched.push(e);
        continue;
      }
      // Allow CG sub-schedules when on parent ScheduleCGFor23 view.
      if (target === 'ScheduleCGFor23' && (eKey === 'Schedule112A' || eKey === 'ScheduleVDA')) {
        matched.push(e);
        continue;
      }
      // Allow TDS/TCS entries when on Taxes Paid view.
      if (target === 'ScheduleIT' && (eKey === 'ScheduleTDS1' || eKey === 'ScheduleTDS2' || eKey === 'ScheduleTCS')) {
        matched.push(e);
      }
    }
    return matched;
  }

  function isNonNumericInputMetadata(el) {
    const blob = normalizeText(
      String(el.placeholder || '') + ' ' +
      String(el.id || '') + ' ' +
      String(el.name || '') + ' ' +
      String(el.getAttribute('formcontrolname') || '')
    );
    const blocked = ['dd-mmm-yyyy', 'date', 'isin', 'tan', 'bsr', 'challan', 'name', 'address', 'pincode', 'pin code', 'description'];
    for (let i = 0; i < blocked.length; i++) {
      if (blob.includes(blocked[i])) return true;
    }
    return false;
  }

  function isSafeEditableInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (!isVisible(el)) return false;
    if (el.readOnly || el.disabled) return false;
    const type = String(el.type || 'text').toLowerCase();
    if (type === 'hidden' || type === 'file' || type === 'checkbox' || type === 'radio' || type === 'button' || type === 'submit') {
      return false;
    }
    if (isReadonlyFormulaField(el)) return false;
    return true;
  }

  function setNativeInputValue(inputEl, rawValue) {
    const prevValue = String(inputEl.value || '');
    const proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
    const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    inputEl.focus();
    if (setter && setter.set) {
      setter.set.call(inputEl, String(rawValue));
    } else {
      inputEl.value = String(rawValue);
    }
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    inputEl.blur();
    return prevValue;
  }

  function findInputLabelText(el) {
    const id = el.id ? String(el.id) : '';
    if (id) {
      const explicitLabel = document.querySelector('label[for="' + id + '"]');
      if (explicitLabel) return normalizeText(explicitLabel.innerText || explicitLabel.textContent || '');
    }
    const matField = el.closest('mat-form-field');
    if (matField) {
      const matLabel = matField.querySelector('mat-label, label');
      if (matLabel) return normalizeText(matLabel.innerText || matLabel.textContent || '');
    }
    const parentRow = el.closest('tr, .form-group, .field-row');
    if (parentRow) {
      const lbl = parentRow.querySelector('label, th, td');
      if (lbl) return normalizeText(lbl.innerText || lbl.textContent || '');
    }
    return normalizeText(el.getAttribute('aria-label') || el.placeholder || '');
  }

  function matchScoreForElement(el, entry) {
    const id = String(el.id || '');
    const name = String(el.getAttribute('name') || '');
    const fcn = String(el.getAttribute('formcontrolname') || '');
    const dataField = String(el.getAttribute('data-itd-field') || '');
    const targetId = String(entry.fieldId || '');
    const targetCompact = compactToken(targetId);

    if (targetId) {
      if (id === targetId || name === targetId || fcn === targetId || dataField === targetId) return 100;
      if (id.endsWith('.' + targetId) || id.endsWith('_' + targetId) || name.endsWith('.' + targetId)) return 92;
      if (targetCompact && (compactToken(id) === targetCompact || compactToken(name) === targetCompact || compactToken(fcn) === targetCompact)) {
        return 86;
      }
      if (targetCompact && (compactToken(id).includes(targetCompact) || compactToken(fcn).includes(targetCompact))) {
        return 62;
      }
    }

    const labelNorm = findInputLabelText(el);
    const entryLabelNorm = normalizeText(entry.label || '');
    if (entryLabelNorm && labelNorm) {
      if (labelNorm === entryLabelNorm) return 70;
      if (labelNorm.includes(entryLabelNorm) || entryLabelNorm.includes(labelNorm)) return 48;
      const eTokens = entryLabelNorm.split(' ').filter((t) => t.length >= 4);
      let hits = 0;
      for (let i = 0; i < eTokens.length; i++) {
        if (labelNorm.includes(eTokens[i])) hits++;
      }
      if (eTokens.length > 0 && hits >= Math.min(2, eTokens.length)) {
        return 25 + hits * 8;
      }
    }
    return 0;
  }

  function findBestInputForEntry(entry, usedElements) {
    const inputs = document.querySelectorAll('input');
    let bestEl = null;
    let bestScore = 0;
    const fType = entry.fieldType;

    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      if (usedElements.indexOf(el) !== -1) continue;
      if (!isSafeEditableInput(el)) continue;

      const typeAttr = String(el.type || 'text').toLowerCase();
      const phLower = normalizeText(el.placeholder || '');
      const idLower = String(el.id || '').toLowerCase();
      const nameLower = String(el.name || '').toLowerCase();

      if (fType === 'currency' || fType === 'number') {
        if (typeAttr !== 'number' && typeAttr !== 'text') continue;
        if (isNonNumericInputMetadata(el)) continue;
      } else if (fType === 'date') {
        const looksDate = phLower.includes('yyyy') || phLower.includes('dd-') || idLower.includes('date') || nameLower.includes('date') || typeAttr === 'date';
        if (!looksDate) continue;
      } else if (fType === 'text') {
        const scoreCheck = matchScoreForElement(el, entry);
        if (scoreCheck < 62) continue;
      }

      const score = matchScoreForElement(el, entry);
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }

    if (!bestEl || bestScore < (fType === 'text' ? 62 : 28)) return null;
    return { el: bestEl, score: bestScore };
  }

  async function writeMatSelectEntry(entry, dryRun) {
    const selects = document.querySelectorAll('mat-select');
    let bestSelect = null;
    let bestScore = 0;

    for (let i = 0; i < selects.length; i++) {
      const sel = selects[i];
      if (!isVisible(sel)) continue;
      const id = String(sel.id || '');
      let score = matchScoreForElement(sel, entry);
      if (id.endsWith('_select') && entry.fieldId && compactToken(id).includes(compactToken(entry.fieldId))) {
        score += 30;
      }
      if (score > bestScore) {
        bestScore = score;
        bestSelect = sel;
      }
    }

    if (!bestSelect || bestScore < 40) return { matched: false, wrote: false };
    if (dryRun) return { matched: true, wrote: true, readback: String(entry.value) };

    bestSelect.scrollIntoView({ block: 'center' });
    bestSelect.click();
    await sleep(250);

    const targetNorm = normalizeText(entry.value);
    const options = document.querySelectorAll('.cdk-overlay-container mat-option');
    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      if (!isVisible(opt)) continue;
      const optText = normalizeText(opt.innerText || opt.textContent || '');
      if (optText && (optText === targetNorm || optText.includes(targetNorm))) {
        opt.click();
        await sleep(250);
        logEvent('mat_select_written', { fieldId: entry.fieldId, value: entry.value, selected: optText });
        return { matched: true, wrote: true, readback: optText };
      }
    }

    // Close overlay cleanly if no matching option was found.
    document.body.click();
    await sleep(150);
    logEvent('mat_select_option_missing', { fieldId: entry.fieldId, value: entry.value });
    return { matched: true, wrote: false };
  }

  async function writeEntry(entry, dryRun, usedElements) {
    if (entry.value === undefined || entry.value === null || entry.value === '') {
      return { matched: false, wrote: false };
    }
    if (entry.fieldType === 'select') {
      return writeMatSelectEntry(entry, dryRun);
    }

    const found = findBestInputForEntry(entry, usedElements);
    if (!found) return { matched: false, wrote: false };

    const el = found.el;
    usedElements.push(el);

    let writeVal = String(entry.value);
    if (entry.fieldType === 'currency' || entry.fieldType === 'number') {
      const cleaned = stripNonNumericText(writeVal);
      if (!cleaned) return { matched: false, wrote: false };
      writeVal = cleaned;
    }

    if (dryRun) {
      el.style.outline = '2px solid #d9a05b';
      return { matched: true, wrote: true, readback: writeVal };
    }

    const prev = setNativeInputValue(el, writeVal);
    lastUndoSnapshot.push({ el: el, prev: prev });
    const readback = String(el.value || '');
    logEvent('input_written', {
      fieldId: entry.fieldId,
      fieldType: entry.fieldType,
      domId: el.id || '',
      domName: el.name || '',
      wrote: writeVal,
      readback: readback,
    });
    return { matched: true, wrote: true, readback: readback };
  }

  function findActionButtonByLabel(exactLabel, idSuffix) {
    const buttons = document.querySelectorAll('button, input[type="button"], input[type="submit"]');
    let fallback = null;
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn)) continue;
      if (btn.disabled) continue;
      const lbl = getButtonLabel(btn);
      const id = String(btn.id || '');
      if (isForbiddenButtonText(lbl)) continue;
      if (lbl === exactLabel) {
        if (idSuffix && id.endsWith(idSuffix)) return btn;
        fallback = btn;
      }
    }
    return fallback;
  }

  async function zeroFillBlankNumericInputs() {
    let filled = 0;
    const inputs = document.querySelectorAll('input');
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      if (!isSafeEditableInput(el)) continue;
      const typeAttr = String(el.type || 'text').toLowerCase();
      if (typeAttr !== 'number' && typeAttr !== 'text') continue;
      if (isNonNumericInputMetadata(el)) continue;
      if (String(el.value || '').trim() !== '') continue;
      const prev = setNativeInputValue(el, '0');
      lastUndoSnapshot.push({ el: el, prev: prev });
      filled++;
      logEvent('empty_schedule_zero_fill', { domId: el.id || '', domName: el.name || '' });
    }
    return filled;
  }

  function snapshotVisibleInputs() {
    const out = [];
    const nodes = document.querySelectorAll('input, mat-select, select');
    for (let i = 0; i < nodes.length && out.length < 180; i++) {
      const el = nodes[i];
      if (!isVisible(el)) continue;
      out.push({
        tag: el.tagName,
        type: el.type || '',
        id: el.id || '',
        name: el.getAttribute('name') || '',
        formcontrolname: el.getAttribute('formcontrolname') || '',
        placeholder: el.getAttribute('placeholder') || '',
        readOnly: Boolean(el.readOnly),
        disabled: Boolean(el.disabled),
        isFormula: isReadonlyFormulaField(el),
      });
    }
    return out;
  }

  function snapshotVisibleButtons() {
    const out = [];
    const nodes = document.querySelectorAll('button, input[type="button"], input[type="submit"], mat-expansion-panel-header');
    for (let i = 0; i < nodes.length && out.length < 140; i++) {
      const el = nodes[i];
      if (!isVisible(el)) continue;
      out.push({
        tag: el.tagName,
        id: el.id || '',
        label: getButtonLabel(el),
        ariaExpanded: el.getAttribute('aria-expanded') || '',
        disabled: Boolean(el.disabled),
      });
    }
    return out;
  }

  function buildDiagnosticReportJson() {
    return JSON.stringify(
      {
        version: ENGINE_VERSION,
        timestamp: new Date().toISOString(),
        pageDetection: detectCurrentPage(),
        queueState: readQueueState(),
        payloadSummary: activePayload
          ? {
              profileName: activePayload.profileName,
              itrForm: activePayload.itrForm,
              regime: activePayload.regime,
              entryCount: Array.isArray(activePayload.entries) ? activePayload.entries.length : 0,
              checksum: activePayload.checksum,
            }
          : null,
        visibleInputsSnapshot: snapshotVisibleInputs(),
        visibleButtonsSnapshot: snapshotVisibleButtons(),
        executionTrace: executionTrace,
      },
      null,
      2,
    );
  }

  function triggerDownloadLog() {
    const json = buildDiagnosticReportJson();
    const filename = 'taxcalc-itd-autopilot-v5-log-' + Date.now() + '.json';
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    currentStatusText = 'Diagnostic JSON exported (' + filename + ').';
    updateHud();
    return { ok: true, filename: filename, logJson: json };
  }

  async function fillActivePage(dryRun, overridePayload) {
    if (isSessionEnded()) {
      const q = readQueueState();
      q.isRunning = false;
      writeQueueState(q);
      currentStatusText = 'Halted: ITD login or session timeout detected.';
      updateHud();
      return { ok: false, error: currentStatusText, queueState: q };
    }

    const payload = await ensurePayloadLoaded(overridePayload);
    if (!payload) {
      currentStatusText = 'No valid signed payload loaded.';
      updateHud();
      return { ok: false, error: currentStatusText };
    }

    const page = detectCurrentPage();
    logEvent('fill_active_page_start', { dryRun: dryRun, page: page });

    if (!dryRun) {
      await expandAllAccordions();
    }

    const allEntries = getUnifiedEntries(payload);
    const scopedEntries = page.activeScheduleKey
      ? filterEntriesForSchedule(allEntries, page.activeScheduleKey)
      : [];

    // Trigger section-targeted edit/add gates for unmounted controls on populated schedules.
    if (!dryRun && scopedEntries.length > 0) {
      const triedGates = [];
      for (let i = 0; i < scopedEntries.length; i++) {
        const entry = scopedEntries[i];
        const hint = entry.sectionHint || '';
        const gateKey = hint + '|' + entry.scheduleKey;
        if (!hint || triedGates.indexOf(gateKey) !== -1) continue;
        if (!findBestInputForEntry(entry, []) && entry.fieldType !== 'select') {
          triedGates.push(gateKey);
          const matchingDir = Array.isArray(payload.scheduleDirectives)
            ? payload.scheduleDirectives.find((d) => mapScheduleAlias(d.itdScheduleName) === mapScheduleAlias(entry.scheduleKey))
            : null;
          const gateId = matchingDir && Array.isArray(matchingDir.addGateDomIds) && matchingDir.addGateDomIds.length > 0
            ? matchingDir.addGateDomIds[0]
            : '';
          await clickGateAndWait(hint, gateId, 1);
        }
      }
    }

    const usedElements = [];
    let matchedCount = 0;
    let wroteCount = 0;

    for (let i = 0; i < scopedEntries.length; i++) {
      const res = await writeEntry(scopedEntries[i], dryRun, usedElements);
      if (res.matched) matchedCount++;
      if (res.wrote) wroteCount++;
    }

    const q = readQueueState();
    if (!dryRun && wroteCount > 0) {
      q.verifiedCount = Number(q.verifiedCount || 0) + wroteCount;
      writeQueueState(q);
    }

    currentStatusText = dryRun
      ? 'Dry-Run matched ' + matchedCount + ' field(s) on ' + (page.activeScheduleKey || 'current view') + '.'
      : 'Wrote ' + wroteCount + '/' + scopedEntries.length + ' field(s) on ' + (page.activeScheduleKey || 'current view') + '.';
    updateHud();

    return {
      ok: true,
      matchedCount: matchedCount,
      wroteCount: wroteCount,
      scopedCount: scopedEntries.length,
      queueState: q,
      message: currentStatusText,
    };
  }

  function isActiveEmptyScheduleKey(scheduleKey) {
    const target = compactToken(scheduleKey);
    for (let i = 0; i < ACTIVE_EMPTY_ALLOWLIST.length; i++) {
      if (compactToken(ACTIVE_EMPTY_ALLOWLIST[i]) === target) return true;
    }
    return false;
  }

  // Main Auto-Pilot V5.0.0 Step Runner (SPA-safe, loop-protected)
  async function runAutoPilotStep(overridePayload) {
    if (stepInFlight) return { ok: true, message: 'Step already running.' };
    if (isSessionEnded()) {
      const halted = readQueueState();
      halted.isRunning = false;
      writeQueueState(halted);
      logEvent('session_timeout_kill_switch', { href: window.location.href });
      currentStatusText = 'Kill-switch halted: ITD login/session timeout detected.';
      updateHud();
      return { ok: false, error: currentStatusText, queueState: halted };
    }

    const q = readQueueState();
    if (!q.isRunning) return { ok: true, message: 'Auto-Pilot paused.', queueState: q };

    const payload = await ensurePayloadLoaded(overridePayload);
    if (!payload) {
      q.isRunning = false;
      writeQueueState(q);
      currentStatusText = 'Stopped: No signed payload available.';
      updateHud();
      return { ok: false, error: currentStatusText, queueState: q };
    }

    stepInFlight = true;
    try {
      const page = detectCurrentPage();
      logEvent('autopilot_step', { page: page, queueState: q });

      // Branch A: Return Summary — discover next unattempted pending card directly from DOM.
      if (page.isReturnSummary) {
        const cards = findReturnSummaryCards();
        let nextCard = null;
        for (let i = 0; i < cards.length; i++) {
          if (q.attemptedCardKeys.indexOf(cards[i].cardKey) === -1) {
            nextCard = cards[i];
            break;
          }
        }
        if (!nextCard) {
          q.isRunning = false;
          writeQueueState(q);
          currentStatusText = 'Auto-Pilot complete. Empty confirmed: ' + q.confirmedEmptySchedules + ', writes: ' + q.verifiedCount + '.';
          logEvent('autopilot_complete', q);
          updateHud();
          return { ok: true, message: currentStatusText, queueState: q };
        }
        q.attemptedCardKeys.push(nextCard.cardKey);
        writeQueueState(q);
        currentStatusText = 'Opening schedule: ' + nextCard.title;
        logEvent('summary_card_clicked', { title: nextCard.title, cardKey: nextCard.cardKey });
        nextCard.el.scrollIntoView({ block: 'center' });
        nextCard.el.click();
        await waitForDomMutation(1500);
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: q };
      }

      // Branch B: Sub-form view — fill scoped entries, click bottom Save, wait 600ms, then Confirm parent.
      if (page.isSubform) {
        await fillActivePage(false, payload);
        const saveBtn = findActionButtonByLabel('save', '_save');
        if (saveBtn) {
          logEvent('subform_save_clicked', { id: saveBtn.id || '', subform: page.subformId });
          saveBtn.click();
          await sleep(600);
          const confirmBtn = findActionButtonByLabel('confirm', '_save');
          if (confirmBtn) {
            logEvent('parent_confirm_after_save', { id: confirmBtn.id || '' });
            confirmBtn.click();
            await waitForDomMutation(1200);
          }
        }
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: readQueueState() };
      }

      // Branch C: Open schedule view — populated vs active-empty.
      const allEntries = getUnifiedEntries(payload);
      const scopedEntries = page.activeScheduleKey
        ? filterEntriesForSchedule(allEntries, page.activeScheduleKey)
        : [];
      const nonZeroEntries = scopedEntries.filter((e) => {
        if (e.value === null || e.value === undefined || e.value === '') return false;
        if (e.fieldType === 'currency' || e.fieldType === 'number') return Number(e.value) !== 0;
        return true;
      });

      const forceEmpty =
        (page.activeScheduleKey && isActiveEmptyScheduleKey(page.activeScheduleKey) && nonZeroEntries.length === 0) ||
        (page.activeScheduleKey && nonZeroEntries.length === 0);

      if (forceEmpty) {
        // Active-empty schedule: NEVER click Edit or + Add Another.
        await zeroFillBlankNumericInputs();
        await sleep(300);
        const confirmBtn = findActionButtonByLabel('confirm', '_save');
        if (confirmBtn) {
          logEvent('empty_schedule_confirm_clicked', { schedule: page.activeScheduleKey, id: confirmBtn.id || '' });
          confirmBtn.click();
          const updated = readQueueState();
          updated.confirmedEmptySchedules = Number(updated.confirmedEmptySchedules || 0) + 1;
          writeQueueState(updated);
          currentStatusText = 'Confirmed empty schedule: ' + page.activeScheduleKey + ' (' + updated.confirmedEmptySchedules + ').';
          await waitForDomMutation(1200);
          scheduleAutoResume();
          return { ok: true, message: currentStatusText, queueState: updated };
        }
        currentStatusText = 'Empty schedule ready (Confirm button not enabled): ' + page.activeScheduleKey;
        updateHud();
        return { ok: true, message: currentStatusText, queueState: readQueueState() };
      }

      // Populated schedule: expand accordions, target gates, write strictly scoped entries.
      await fillActivePage(false, payload);
      const saveBtn = findActionButtonByLabel('save', '_save');
      if (saveBtn) {
        logEvent('schedule_save_clicked', { id: saveBtn.id || '', schedule: page.activeScheduleKey });
        saveBtn.click();
        await sleep(600);
      }
      const confirmBtn = findActionButtonByLabel('confirm', '_save');
      if (confirmBtn) {
        logEvent('schedule_confirm_clicked', { id: confirmBtn.id || '', schedule: page.activeScheduleKey });
        confirmBtn.click();
        await waitForDomMutation(1200);
      }
      scheduleAutoResume();
      return { ok: true, message: currentStatusText, queueState: readQueueState() };
    } finally {
      stepInFlight = false;
    }
  }

  function undoLastWrites() {
    let restored = 0;
    while (lastUndoSnapshot.length > 0) {
      const item = lastUndoSnapshot.pop();
      if (item && item.el && item.el.isConnected) {
        setNativeInputValue(item.el, item.prev);
        restored++;
      }
    }
    currentStatusText = 'Undid ' + restored + ' input write(s).';
    updateHud();
    return { ok: true, message: currentStatusText, restored: restored };
  }

  function scheduleAutoResume() {
    if (resumeTimer) clearTimeout(resumeTimer);
    resumeTimer = setTimeout(() => {
      const q = readQueueState();
      if (!q.isRunning) return;
      if (isSessionEnded()) {
        q.isRunning = false;
        writeQueueState(q);
        currentStatusText = 'Session ended — Auto-Pilot halted.';
        updateHud();
        return;
      }
      runAutoPilotStep();
    }, 500);
  }

  function createHud() {
    if (document.getElementById(HUD_HOST_ID)) return;
    if (!isPortalWebsiteHost()) return;

    const host = document.createElement('div');
    host.id = HUD_HOST_ID;
    host.style.position = 'fixed';
    host.style.right = '14px';
    host.style.bottom = '14px';
    host.style.zIndex = '2147483640';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent =
      '.panel{width:304px;background:#141413;color:#f4f1ea;border:1px solid #3c3a34;border-radius:8px;padding:10px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,0.45);font-size:11px;}' +
      '.hdr{display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:1px solid #2e2c27;padding-bottom:6px;margin-bottom:7px;}' +
      '.title{font-weight:800;letter-spacing:0.06em;font-size:10px;color:#d9a05b;text-transform:uppercase;}' +
      '.logbtn{border:1px solid #4c4940;background:#262521;color:#f4f1ea;font-size:9px;font-weight:700;letter-spacing:0.05em;padding:3px 6px;border-radius:4px;cursor:pointer;text-transform:uppercase;}' +
      '.logbtn:hover{background:#34322d;}' +
      '.stats{display:flex;justify-content:space-between;font-family:ui-monospace,Menlo,monospace;font-size:10px;color:#cfc9bc;margin-bottom:6px;}' +
      '.status{background:#1c1b18;border:1px solid #2e2c27;border-radius:4px;padding:5px 6px;font-size:10px;color:#e7e2d7;min-height:28px;margin-bottom:7px;word-break:break-word;}' +
      '.btns{display:flex;gap:5px;}' +
      '.btn{flex:1;border:1px solid #3c3a34;background:#24231f;color:#f4f1ea;font-size:9px;font-weight:700;padding:5px 4px;border-radius:4px;cursor:pointer;text-transform:uppercase;}' +
      '.btn.start{background:#d9a05b;color:#141413;border-color:#d9a05b;}' +
      '.btn.stop{background:#3b1d1d;color:#fca5a5;border-color:#7f1d1d;}';
    shadow.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'panel';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = 'TAX CALC. AUTO-PILOT V${EXTENSION_VERSION}';
    const logBtn = document.createElement('button');
    logBtn.className = 'logbtn';
    logBtn.textContent = 'DOWNLOAD LOG';
    logBtn.addEventListener('click', () => triggerDownloadLog());
    hdr.appendChild(title);
    hdr.appendChild(logBtn);

    const stats = document.createElement('div');
    stats.className = 'stats';
    const writesSpan = document.createElement('span');
    const emptySpan = document.createElement('span');
    stats.appendChild(writesSpan);
    stats.appendChild(emptySpan);

    const statusDiv = document.createElement('div');
    statusDiv.className = 'status';

    const btns = document.createElement('div');
    btns.className = 'btns';

    const startBtn = document.createElement('button');
    startBtn.className = 'btn start';
    startBtn.textContent = 'START';
    startBtn.addEventListener('click', async () => {
      await ensurePayloadLoaded();
      const q = readQueueState();
      q.isRunning = true;
      writeQueueState(q);
      currentStatusText = 'Auto-Pilot V${EXTENSION_VERSION} running...';
      updateHud();
      await runAutoPilotStep();
    });

    const dryBtn = document.createElement('button');
    dryBtn.className = 'btn';
    dryBtn.textContent = 'DRY-RUN';
    dryBtn.addEventListener('click', () => fillActivePage(true));

    const undoBtn = document.createElement('button');
    undoBtn.className = 'btn';
    undoBtn.textContent = 'UNDO';
    undoBtn.addEventListener('click', () => undoLastWrites());

    const stopBtn = document.createElement('button');
    stopBtn.className = 'btn stop';
    stopBtn.textContent = 'STOP';
    stopBtn.addEventListener('click', () => {
      const q = readQueueState();
      q.isRunning = false;
      writeQueueState(q);
      currentStatusText = 'Auto-Pilot stopped.';
      updateHud();
    });

    btns.appendChild(startBtn);
    btns.appendChild(dryBtn);
    btns.appendChild(undoBtn);
    btns.appendChild(stopBtn);

    panel.appendChild(hdr);
    panel.appendChild(stats);
    panel.appendChild(statusDiv);
    panel.appendChild(btns);
    shadow.appendChild(panel);
    document.body.appendChild(host);

    hudRefs = { writesSpan: writesSpan, emptySpan: emptySpan, statusDiv: statusDiv };
    updateHud();
  }

  function updateHud() {
    if (!hudRefs) return;
    const q = readQueueState();
    hudRefs.writesSpan.textContent = 'WRITES: ' + String(q.verifiedCount || 0);
    hudRefs.emptySpan.textContent = 'EMPTY OK: ' + String(q.confirmedEmptySchedules || 0);
    hudRefs.statusDiv.textContent = currentStatusText;
  }

  function extractPagePayload() {
    try {
      const direct = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
      if (direct && direct.includes(BRIDGE_MAGIC)) {
        const parsed = JSON.parse(direct);
        const v = verifyPayload(parsed);
        if (v.ok) return v.payload;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k === STORAGE_KEY) continue;
        const val = localStorage.getItem(k);
        if (val && val.includes(BRIDGE_MAGIC)) {
          try {
            const parsed = JSON.parse(val);
            const v = verifyPayload(parsed);
            if (v.ok) return v.payload;
          } catch (inner) {
            // continue scanning
          }
        }
      }
      const el = document.querySelector('#tax-calc-live-bridge-payload, #tax-calc-signed-payload, [data-tax-calc-payload]');
      if (el) {
        const raw = el.getAttribute('data-tax-calc-payload') || el.textContent || '';
        if (raw && raw.includes(BRIDGE_MAGIC)) {
          const parsed = JSON.parse(raw);
          const v = verifyPayload(parsed);
          if (v.ok) return v.payload;
        }
      }
    } catch (e) {
      // ignore
    }
    return activePayload;
  }

  // Strict same-origin window postMessage bridge from TAX CALC. web app.
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'TAX_CALC_SYNC_PAYLOAD' && data.payload) {
      const v = verifyPayload(data.payload);
      if (!v.ok) {
        logEvent('postmessage_rejected', v.error);
        return;
      }
      activePayload = v.payload;
      try {
        await chrome.storage.local.set({ [STORAGE_KEY]: v.payload });
      } catch (e) {
        // ignore
      }
      currentStatusText = 'Synced signed payload: ' + v.payload.profileName;
      updateHud();
    }
  });

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (!message || typeof message !== 'object') return false;

      if (message.type === 'TAX_CALC_V5_GET_STATE') {
        sendResponse({
          ok: true,
          queueState: readQueueState(),
          pageDetection: detectCurrentPage(),
          statusText: currentStatusText,
        });
        return false;
      }

      if (message.type === 'TAX_CALC_V5_PULL_PAGE_PAYLOAD') {
        const found = extractPagePayload();
        if (!found) {
          sendResponse({ ok: false, error: 'No signed TAX CALC. payload found on this page.' });
        } else {
          sendResponse({ ok: true, payload: found });
        }
        return false;
      }

      if (message.type === 'TAX_CALC_SYNC_PAYLOAD' && message.payload) {
        const v = verifyPayload(message.payload);
        if (!v.ok) {
          logEvent('runtime_sync_rejected', v.error);
          sendResponse({ ok: false, error: v.error });
          return false;
        }
        activePayload = v.payload;
        try {
          chrome.storage.local.set({ [STORAGE_KEY]: v.payload });
        } catch (e) {
          // ignore
        }
        currentStatusText = 'Synced live payload: ' + v.payload.profileName + ' (' + v.payload.itrForm + ')';
        updateHud();
        logEvent('runtime_sync_accepted', { profile: v.payload.profileName, itrForm: v.payload.itrForm });
        sendResponse({ ok: true, message: currentStatusText, queueState: readQueueState() });
        return false;
      }

      if (message.type === 'TAX_CALC_V5_START_AUTOPILOT') {
        const q = readQueueState();
        q.isRunning = true;
        q.attemptedCardKeys = [];
        writeQueueState(q);
        createHud();
        ensurePayloadLoaded(message.payload)
          .then((loaded) => runAutoPilotStep(loaded || message.payload))
          .then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TAX_CALC_V5_STOP_AUTOPILOT') {
        const q = readQueueState();
        q.isRunning = false;
        writeQueueState(q);
        currentStatusText = 'Auto-Pilot stopped.';
        updateHud();
        sendResponse({ ok: true, message: currentStatusText, queueState: q });
        return false;
      }

      if (message.type === 'TAX_CALC_V5_DRY_RUN') {
        createHud();
        ensurePayloadLoaded(message.payload)
          .then((loaded) => fillActivePage(true, loaded || message.payload))
          .then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TAX_CALC_V5_FILL_PAGE') {
        createHud();
        ensurePayloadLoaded(message.payload)
          .then((loaded) => fillActivePage(false, loaded || message.payload))
          .then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TAX_CALC_V5_UNDO') {
        sendResponse(undoLastWrites());
        return false;
      }

      if (message.type === 'TAX_CALC_V5_EXPORT_LOG') {
        sendResponse({
          ok: true,
          filename: 'taxcalc-itd-autopilot-v5-log-' + Date.now() + '.json',
          logJson: buildDiagnosticReportJson(),
        });
        return false;
      }

      return false;
    });
  }

  // Live storage sync: update activePayload immediately whenever popup updates TAX_CALC_ITD_PAYLOAD_V5.
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      const change = changes && changes[STORAGE_KEY];
      if (!change || !change.newValue) return;
      const v = verifyPayload(change.newValue);
      if (!v.ok) {
        logEvent('storage_change_rejected', v.error);
        return;
      }
      activePayload = v.payload;
      currentStatusText = 'Payload updated: ' + v.payload.profileName + ' (' + v.payload.itrForm + ')';
      logEvent('storage_change_synced', { profile: v.payload.profileName, itrForm: v.payload.itrForm });
      updateHud();
    });
  }

  // SPA Route-Change Auto-Resume (MutationObserver + popstate + hashchange; zero URL mutations).
  function attachSpaObservers() {
    window.addEventListener('popstate', scheduleAutoResume);
    window.addEventListener('hashchange', scheduleAutoResume);
    if (document.body) {
      const obs = new MutationObserver(() => {
        const q = readQueueState();
        if (q.isRunning && !stepInFlight) {
          scheduleAutoResume();
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  loadTrace();
  ensurePayloadLoaded().then(() => {
    createHud();
    attachSpaObservers();
    const q = readQueueState();
    if (q.isRunning) {
      scheduleAutoResume();
    }
  });
})();`;

const README_INSTALL_TXT = `TAX CALC. ITD AUTO-PILOT (MV3) — VERSION ${EXTENSION_VERSION}
=================================================
Live DOM Introspection Engine for eportal.incometax.gov.in

HOW TO INSTALL (Chrome / Edge):
1. Unzip TAX_CALC_ITD_Autofill_Extension_MV3.zip into a local folder.
2. Open chrome://extensions (or edge://extensions).
3. Enable "Developer mode" (top right).
4. Click "Load unpacked" and select the unzipped folder.

HOW TO USE:
1. Open TAX CALC. (localhost, *.run.app, *.web.app, or AI Studio preview iframe) and click "SYNC TAB" — works from any tab via MAIN-world frame sync without copying to clipboard.
2. Log into eportal.incometax.gov.in and navigate to the ITR Return Summary (open ITD tabs receive the live payload automatically).
3. Open the extension popup (or floating HUD: TAX CALC. AUTO-PILOT V${EXTENSION_VERSION}).
4. Click "Dry-Run" to inspect matched fields, then "Start Auto-Pilot v${EXTENSION_VERSION}".
5. Click "DOWNLOAD LOG" anytime to export the JSON diagnostic trace.

SAFETY GUARANTEES:
- 100% local execution, zero telemetry, zero external network requests.
- Verifies bridgeVersion TAX_CALC_ITD_BRIDGE_V1 and 16-char FNV-1a/DJB2 checksum.
- Never modifies window.location.hash, window.location.href, or history state.
- Immediately halts if the ITD login screen or session-timeout banner appears.
- Never writes to readOnly, disabled, hidden, file, or formula-computed fields.
- Never clicks destructive actions (Delete, Cancel, Back, Submit, Logout, E-Verify).
`;

export function buildExtensionPackageFiles(payload?: SignedAutofillPayload): ZipFileEntry[] {
  const files: ZipFileEntry[] = [
    { path: 'manifest.json', content: MANIFEST_JSON },
    { path: 'popup.html', content: POPUP_HTML },
    { path: 'popup.js', content: POPUP_JS },
    { path: 'contentScript.js', content: CONTENT_SCRIPT_JS },
    { path: 'README_INSTALL.txt', content: README_INSTALL_TXT },
  ];

  if (payload) {
    files.push({
      path: 'default_payload.json',
      content: JSON.stringify(payload, null, 2),
    });
  }

  return files;
}

export function downloadChromeExtensionZip(payload?: SignedAutofillPayload): void {
  const entries = buildExtensionPackageFiles(payload);
  downloadZipArchive('TAX_CALC_ITD_Autofill_Extension_MV3.zip', entries);
}
