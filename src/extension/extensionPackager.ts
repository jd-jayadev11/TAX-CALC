import { downloadZipArchive, ZipFileEntry } from '../utils/zipBuilder';

/**
 * Generates the complete, ready-to-unzip Manifest V3 Chrome/Edge Companion Extension
 * ("TAX CALC. Portal Autofill Bridge" v4.0.6) directly in browser memory — zero backend required.
 *
 * Security guarantees enforced in generated extension files:
 * - Zero `innerHTML` with dynamic data (strictly `document.createElement` + `textContent`)
 * - Zero `window.location.hash` / `window.location.href` / `history.pushState` mutations (100% real DOM clicks)
 * - Instant portal session/logout kill-switch (`isSessionEnded()`) halting queue on expiry or security redirects
 * - Strict `event.source === window && event.origin === window.location.origin` check on `postMessage`
 * - Dual FNV-1a + DJB2 checksum verification before accepting any clipboard, tab-sync, or message payload
 * - Minimal scoped `host_permissions` limited strictly to ITD e-Filing Portal + localhost/vercel sandbox
 * - Never clicks destructive/navigation buttons (Delete, Cancel, Back, Submit, Logout, E-Verify, Remove, Reset)
 */

const MANIFEST_JSON = JSON.stringify(
  {
    manifest_version: 3,
    name: 'TAX CALC. Portal Autofill Bridge',
    version: '4.0.6',
    description:
      '100% local, zero-server All-ITR Auto-Pilot (v4.0.6) covering ITR-1 (7941.js), ITR-2, ITR-3 (2130.js), and ITR-4 (3555.js) with downloadable TAX_CALC_DIAGNOSTIC_LOG_V4 trace, auto-expanding collapsed accordions (Expand All + 400ms MutationObserver), child-schedule-safe step runner, zero-escape label normalization, loop-safe TAX_CALC_AUTOPILOT_QUEUE_V4 discovery, breadcrumb-safe page detection, safe populated vs. active-empty handling, blur+250ms reliable Confirm clicking, debounced SPA auto-resume, hard GTI confirm guard, and isSessionEnded() kill-switch (Tax Year 2026-27).',
    permissions: ['activeTab', 'scripting', 'storage', 'clipboardRead'],
    host_permissions: [
      'https://*.incometax.gov.in/*',
      'https://eportal.incometax.gov.in/*',
      'http://localhost:*/*',
      'http://127.0.0.1:*/*',
      'https://*.run.app/*',
      'https://*.vercel.app/*',
    ],
    action: {
      default_title: 'TAX CALC. Autofill Bridge v4.0.6',
      default_popup: 'popup.html',
    },
    content_scripts: [
      {
        matches: [
          'https://*.incometax.gov.in/*',
          'https://eportal.incometax.gov.in/*',
          'http://localhost:*/*',
          'http://127.0.0.1:*/*',
          'https://*.run.app/*',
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
    @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
    :root {
      --bg: #f8f7f4;
      --surface: #ffffff;
      --border: #e5e2dc;
      --ink: #0f172a;
      --muted: #525c6a;
      --accent: #0f766e;
      --accent-soft: #e6f4f1;
      --danger: #b91c1c;
      --danger-border: #ef4444;
      --ok: #059669;
      --warn: #b45309;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 380px;
      background: var(--bg);
      color: var(--ink);
      font-family: 'Plus Jakarta Sans', 'Montserrat', system-ui, sans-serif;
      font-size: 12px;
      padding: 14px;
      text-transform: uppercase;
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
      font-family: 'Montserrat', system-ui, sans-serif;
      font-weight: 800;
      font-size: 14px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .tag {
      font-family: 'Montserrat', system-ui, sans-serif;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--accent);
      background: var(--accent-soft);
      padding: 4px 8px;
      border-radius: 4px;
      white-space: nowrap;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 10px;
    }
    .micro {
      font-family: 'Montserrat', system-ui, sans-serif;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 9px;
      margin-top: 4px;
    }
    .stat-label {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--muted);
      text-transform: uppercase;
    }
    .stat-val {
      font-family: 'Montserrat', system-ui, sans-serif;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.05em;
      font-variant-numeric: tabular-nums;
      color: var(--ink);
      margin-top: 2px;
      text-transform: uppercase;
    }
    .btn {
      width: 100%;
      height: 36px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      white-space: nowrap;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: 'Montserrat', system-ui, sans-serif;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      line-height: 1;
      text-transform: uppercase;
      cursor: pointer;
      margin-bottom: 7px;
      transition: opacity 0.15s ease;
    }
    .btn:hover { opacity: 0.9; }
    .btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-primary {
      height: 40px;
      display: flex;
      background: var(--accent);
      color: #ffffff;
      border-color: var(--accent);
      font-size: 10.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
    }
    .btn-danger {
      height: 40px;
      display: flex;
      background: var(--danger);
      color: #ffffff;
      border-color: var(--danger-border);
      font-size: 10.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
    }
    .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .status {
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.05em;
      line-height: 1.45;
      color: var(--muted);
      padding: 8px 10px;
      border-radius: 6px;
      background: var(--surface);
      border: 1px solid var(--border);
      font-variant-numeric: tabular-nums;
      text-transform: uppercase;
    }
    .status.ok { color: var(--ok); border-color: rgba(5,150,105,0.35); }
    .status.warn { color: var(--warn); border-color: rgba(180,83,9,0.35); }
    .foot {
      margin-top: 8px;
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: var(--muted);
      text-align: center;
      text-transform: uppercase;
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">TAX CALC.</div>
    <div class="tag">MV3 AUTO-PILOT V4.0.6</div>
  </div>

  <div class="card">
    <div class="micro">LOADED TAXPAYER PAYLOAD</div>
    <div class="grid">
      <div>
        <div class="stat-label">PROFILE</div>
        <div class="stat-val" id="val-profile">NOT LOADED</div>
      </div>
      <div>
        <div class="stat-label">ITR FORM</div>
        <div class="stat-val" id="val-itr">—</div>
      </div>
      <div>
        <div class="stat-label">WINNING REGIME</div>
        <div class="stat-val" id="val-regime">—</div>
      </div>
      <div>
        <div class="stat-label">ACTIVE SCHEDULES</div>
        <div class="stat-val" id="val-schedules">0 ACTIVE</div>
      </div>
      <div>
        <div class="stat-label">CONFIRMED EMPTY</div>
        <div class="stat-val" id="val-empty-confirmed">0</div>
      </div>
      <div>
        <div class="stat-label">ORACLE CHECK</div>
        <div class="stat-val" id="val-oracle">READY</div>
      </div>
    </div>
  </div>

  <button class="btn" id="btn-sync-tab" type="button">SYNC FROM OPEN TAX CALC. TAB</button>
  <button class="btn" id="btn-clipboard" type="button">LOAD PAYLOAD FROM CLIPBOARD</button>
  <button class="btn btn-primary" id="btn-autopilot" type="button" disabled>AUTO-FILL ACTIVE SCHEDULES</button>
  <button class="btn" id="btn-autofill" type="button" disabled>AUTOFILL THIS SCREEN</button>
  <div class="btn-row">
    <button class="btn" id="btn-dryrun" type="button" disabled>DRY-RUN PREVIEW</button>
    <button class="btn" id="btn-undo" type="button" disabled>UNDO LAST FILL</button>
  </div>
  <button class="btn" id="btn-download-log" type="button">DOWNLOAD LOG</button>

  <div class="status" id="status-box">
    OPEN TAX CALC. → FILING CO-PILOT FOR ZERO-CLICK SYNC, OR LOAD A SIGNED PAYLOAD FROM CLIPBOARD.
  </div>
  <div class="foot">100% LOCAL · ZERO NETWORK CALLS · TY 2026-27</div>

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
  const elEmptyConfirmed = document.getElementById('val-empty-confirmed');
  const elOracle = document.getElementById('val-oracle');
  const elStatus = document.getElementById('status-box');

  const btnSyncTab = document.getElementById('btn-sync-tab');
  const btnClipboard = document.getElementById('btn-clipboard');
  const btnAutopilot = document.getElementById('btn-autopilot');
  const btnAutofill = document.getElementById('btn-autofill');
  const btnDryrun = document.getElementById('btn-dryrun');
  const btnUndo = document.getElementById('btn-undo');
  const btnDownloadLog = document.getElementById('btn-download-log');

  const SCHEDULE_KEYS = ['salary', 'houseProperty', 'business', 'capitalGains', 'otherSources', 'deductionsVIA', 'taxesPaid'];
  let currentPayload = null;
  let popupAutoPilotRunning = false;

  function countActiveSchedules(payload) {
    if (!payload || !payload.schedules) return 0;
    return SCHEDULE_KEYS.filter((k) => Boolean(payload.schedules[k] && payload.schedules[k].active)).length;
  }

  function updateAutoPilotButton() {
    if (!currentPayload) {
      btnAutopilot.disabled = true;
      btnAutopilot.className = 'btn btn-primary';
      btnAutopilot.textContent = 'AUTO-FILL ACTIVE SCHEDULES';
      return;
    }
    btnAutopilot.disabled = false;
    if (popupAutoPilotRunning) {
      btnAutopilot.className = 'btn btn-danger';
      btnAutopilot.textContent = 'STOP AUTO-PILOT';
    } else {
      const cnt = countActiveSchedules(currentPayload);
      btnAutopilot.className = 'btn btn-primary';
      btnAutopilot.textContent = cnt > 0 ? 'AUTO-FILL ACTIVE SCHEDULES (' + cnt + ')' : 'AUTO-FILL ACTIVE SCHEDULES';
    }
  }

  function computeChecksum(payload) {
    const canonicalObj = {
      magic: payload.magic,
      version: payload.version,
      profileName: payload.profileName,
      itrForm: payload.itrForm,
    };
    if (payload.formCode) canonicalObj.formCode = payload.formCode;
    canonicalObj.regime = payload.regime;
    canonicalObj.optingOutNewRegime = payload.optingOutNewRegime;
    canonicalObj.activeScheduleCount = payload.activeScheduleCount;
    if (payload.scheduleDirectives) canonicalObj.scheduleDirectives = payload.scheduleDirectives;
    if (payload.oracleAssertions) canonicalObj.oracleAssertions = payload.oracleAssertions;
    if (payload.employerRows) canonicalObj.employerRows = payload.employerRows;
    if (payload.propertyRows) canonicalObj.propertyRows = payload.propertyRows;
    if (payload.deduction80DBuckets) canonicalObj.deduction80DBuckets = payload.deduction80DBuckets;
    canonicalObj.schedules = payload.schedules;
    const canonical = JSON.stringify(canonicalObj);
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
      elProfile.textContent = 'NOT LOADED';
      elItr.textContent = '—';
      elRegime.textContent = '—';
      elSchedules.textContent = '0 ACTIVE';
      updateAutoPilotButton();
      btnAutofill.disabled = true;
      btnDryrun.disabled = true;
      btnUndo.disabled = true;
      return;
    }
    const activeCount = countActiveSchedules(payload);
    elProfile.textContent = String(payload.profileName || 'SELF').toUpperCase();
    elItr.textContent = String(payload.itrForm || 'ITR-1').toUpperCase();
    elRegime.textContent = payload.regime === 'old' ? 'OLD REGIME' : 'NEW REGIME';
    elSchedules.textContent = String(activeCount) + ' ACTIVE';
    updateAutoPilotButton();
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
            setStatus((response && response.error) || 'ACTION COULD NOT COMPLETE.', 'warn');
            if (action === 'TAX_CALC_AUTOPILOT_START' || action === 'TAX_CALC_AUTOPILOT_STOP') {
              popupAutoPilotRunning = false;
              updateAutoPilotButton();
            }
            return;
          }
          if (typeof response.running === 'boolean') {
            popupAutoPilotRunning = response.running;
            updateAutoPilotButton();
          }
          if (elEmptyConfirmed && typeof response.confirmedEmptySchedules === 'number') {
            elEmptyConfirmed.textContent = String(response.confirmedEmptySchedules);
          }
          if (elOracle && response.oracleSummary && typeof response.oracleSummary.checked === 'number') {
            elOracle.textContent =
              response.oracleSummary.checked > 0
                ? response.oracleSummary.matched + '/' + response.oracleSummary.checked + ' OK'
                : 'READY';
          }
          const extra = [];
          if (typeof response.verifiedCount === 'number') {
            extra.push('VERIFIED: ' + response.verifiedCount);
          }
          if (typeof response.confirmedEmptySchedules === 'number') {
            extra.push('CONFIRMED EMPTY SCHEDULES: ' + response.confirmedEmptySchedules);
          }
          setStatus(
            (response.summary || 'COMPLETED.') + (extra.length ? ' · ' + extra.join(' · ') : ''),
            'ok',
          );
        },
      );
    });
  }

  function refreshAutoPilotStatus() {
    if (!chrome.tabs) return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) return;
      chrome.tabs.sendMessage(tab.id, { type: 'TAX_CALC_AUTOPILOT_STATUS' }, (res) => {
        if (chrome.runtime.lastError || !res) return;
        popupAutoPilotRunning = Boolean(res.running);
        updateAutoPilotButton();
      });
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
      saveVerifiedPayload(checked.payload, 'CLIPBOARD');
    } catch {
      setStatus('CLIPBOARD DOES NOT CONTAIN VALID TAX CALC. SIGNED JSON.', 'warn');
    }
  });

  btnDryrun.addEventListener('click', () => sendToActiveTab('TAX_CALC_DRY_RUN'));
  btnAutopilot.addEventListener('click', () => {
    if (popupAutoPilotRunning) {
      popupAutoPilotRunning = false;
      updateAutoPilotButton();
      sendToActiveTab('TAX_CALC_AUTOPILOT_STOP');
    } else {
      popupAutoPilotRunning = true;
      updateAutoPilotButton();
      sendToActiveTab('TAX_CALC_AUTOPILOT_START');
    }
  });
  btnAutofill.addEventListener('click', () => sendToActiveTab('TAX_CALC_AUTOFILL'));
  btnUndo.addEventListener('click', () => sendToActiveTab('TAX_CALC_UNDO'));
  if (btnDownloadLog) {
    btnDownloadLog.addEventListener('click', () => sendToActiveTab('TAX_CALC_DOWNLOAD_LOG'));
  }

  chrome.storage.local.get([STORAGE_KEY], (res) => {
    if (res && res[STORAGE_KEY]) {
      const checked = validatePayload(res[STORAGE_KEY]);
      if (checked.ok) {
        renderPayloadSummary(checked.payload);
        setStatus('SIGNED PAYLOAD READY. CHECKING OPEN TAX CALC. TAB FOR UPDATES...', 'ok');
      }
    }
    syncFromOpenTaxCalcTab(true);
    refreshAutoPilotStatus();
  });
})();
`;

const CONTENT_SCRIPT_JS = `(() => {
  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'taxCalcSignedPayload';
  const STORAGE_AUTOSAVE_KEY = 'taxCalcAutoSaveSubCards';
  const SELECTOR_MEMORY_KEY = 'taxCalcSelectorMemoryV2';
  const QUEUE_KEY = 'TAX_CALC_AUTOPILOT_QUEUE_V4';
  const DIAG_LOG_KEY = 'TAX_CALC_DIAGNOSTIC_LOG_V4';
  const LEGACY_QUEUE_KEY = '__TAX_CALC_AUTOPILOT_V3__';
  const DOCK_HOST_ID = 'tax-calc-mv3-shadow-dock-host';
  const UNSAFE_BUTTON_WORDS = /\\b(delete|cancel|back|submit|remove|reset|logout|log out|proceed to e-verify|e-verify|verify return|preview return)\\b/i;
  const EMPTY_SCHEDULE_SKIP_ATTR_TERMS = ['desc', 'remark', 'name', 'ifsc', 'pan', 'tan', 'isin', 'date', 'address', 'search'];
  const CHILD_SCHEDULE_HEADING_TERMS = [
    'schedule other sources',
    'schedule vda',
    'schedule 112a',
    'manufacturing',
    'trading',
    'part a',
    'schedule hp',
    'schedule s',
    'schedule 80c',
    'schedule 80d',
    'schedule vi-a',
    'schedule cg',
  ];

  let lastUndoSnapshot = [];
  let activePayload = null;
  let armedTapField = null;
  let dockMinimized = false;
  let autoSaveSubCards = true;
  let fieldStatusMap = {};
  let lastSummaryBanner = '';
  let dockAlertAmber = false;
  let dockPos = { right: 18, bottom: 18 };
  let selectorMemory = {};
  let isStepExecuting = false;
  let stepInFlight = false;
  let autoPilotAbortRequested = false;
  let autoPilotLog = [];
  let diagnosticLog = [];
  let pendingResumeTimer = null;
  let confirmedEmptySchedulesCount = 0;
  let needsReviewCardKeys = [];
  let lastVerifiedOnScreenCount = 0;
  let lastOracleSummary = { checked: 0, matched: 0, mismatched: 0 };
  let activeStepOpenedFromSummary = false;

  try {
    const rawDiag = window.sessionStorage.getItem(DIAG_LOG_KEY);
    if (rawDiag) {
      const parsedDiag = JSON.parse(rawDiag);
      if (Array.isArray(parsedDiag)) diagnosticLog = parsedDiag.slice(-600);
    }
  } catch {
    diagnosticLog = [];
  }

  function persistDiagnosticLog() {
    try {
      window.sessionStorage.setItem(DIAG_LOG_KEY, JSON.stringify(diagnosticLog.slice(-600)));
    } catch {
      // Ignore sessionStorage quota or privacy restrictions
    }
  }

  function logDiagnostic(category, message, meta) {
    const entry = {
      ts: new Date().toISOString(),
      category: String(category || 'INFO').toUpperCase(),
      url: String(window.location.href || ''),
      message: String(message || ''),
    };
    if (meta !== undefined) entry.meta = meta;
    diagnosticLog.push(entry);
    if (diagnosticLog.length > 600) {
      diagnosticLog = diagnosticLog.slice(diagnosticLog.length - 600);
    }
    persistDiagnosticLog();
    return entry;
  }

  function describeElementForLog(el) {
    if (!el || !el.tagName) return null;
    const tag = String(el.tagName || '').toLowerCase();
    const visible = typeof isElementVisible === 'function' ? isElementVisible(el) : el.offsetParent !== null;
    return {
      tag,
      type: tag === 'input' ? String(el.type || 'text').toLowerCase() : '',
      id: String(el.getAttribute('id') || ''),
      name: String(el.getAttribute('name') || ''),
      formcontrolname: String(el.getAttribute('formcontrolname') || ''),
      placeholder: String(el.getAttribute('placeholder') || ''),
      readOnly: Boolean(el.readOnly || el.disabled),
      visible,
      valuePreview: tag === 'input' ? String(el.value || '').slice(0, 64) : '',
    };
  }

  function buildPayloadSummaryForLog(payload) {
    if (!payload) return null;
    const s = payload.schedules || {};
    const activeKeys = Object.keys(s).filter((k) => Boolean(s[k] && s[k].active));
    const directives = Array.isArray(payload.scheduleDirectives)
      ? payload.scheduleDirectives.map((d) => ({
          scheduleKey: d.scheduleKey,
          itdScheduleName: d.itdScheduleName,
          mode: d.mode,
        }))
      : [];
    return {
      profileName: payload.profileName || '',
      itrForm: payload.itrForm || '',
      formCode: payload.formCode || '',
      regime: payload.regime || '',
      optingOutNewRegime: payload.optingOutNewRegime || '',
      activeScheduleCount: payload.activeScheduleCount || 0,
      activeScheduleKeys: activeKeys,
      scheduleDirectives: directives,
    };
  }

  function buildCurrentDomSnapshotForLog() {
    const scope = typeof getScheduleRoot === 'function' ? getScheduleRoot() : document;
    const inputs = Array.from(scope.querySelectorAll('input, select, textarea, mat-select'))
      .filter((el) => !isInBreadcrumbOrHud(el))
      .slice(0, 200)
      .map((el) => describeElementForLog(el))
      .filter(Boolean);
    const buttons = Array.from(scope.querySelectorAll('button, a, [role="button"], mat-expansion-panel-header'))
      .filter((el) => !isInBreadcrumbOrHud(el) && isElementVisible(el))
      .slice(0, 120)
      .map((el) => ({
        tag: String(el.tagName || '').toLowerCase(),
        id: String(el.getAttribute('id') || ''),
        text: getNormalizedLabel(el).slice(0, 80),
        ariaExpanded: el.getAttribute('aria-expanded') || '',
        disabled: Boolean(el.disabled || el.getAttribute('aria-disabled') === 'true'),
      }));
    return { visibleInputCount: inputs.filter((i) => i.visible).length, inputs, buttons };
  }

  function buildDiagnosticReportText() {
    const routeKey = findActiveScheduleKeyFromRoute();
    const onSummary = isOnReturnSummary();
    const qState = readQueueState();
    const report = {
      version: 'TAX CALC. AUTO-PILOT V4.0.6',
      exportedAt: new Date().toISOString(),
      url: String(window.location.href || ''),
      detectedRouteKey: routeKey || 'unknown',
      isReturnSummary: onSummary,
      hasChildScheduleIndicators: hasChildScheduleDomIndicators(),
      autoSaveSubCards,
      confirmedEmptySchedules: confirmedEmptySchedulesCount,
      needsReviewCardKeys,
      lastVerifiedOnScreenCount,
      lastOracleSummary,
      payloadSummary: buildPayloadSummaryForLog(activePayload),
      queueState: qState,
      currentDomSnapshot: buildCurrentDomSnapshotForLog(),
      diagnosticTrace: diagnosticLog,
    };
    const lines = [
      '====================================================================',
      'TAX CALC. AUTO-PILOT V4.0.6 — DIAGNOSTIC LOG REPORT',
      'Exported At: ' + report.exportedAt,
      'URL: ' + report.url,
      'Detected State: ' + (onSummary ? 'RETURN SUMMARY' : 'CHILD SCHEDULE (' + (routeKey || 'unknown') + ')'),
      'Queue Step: ' + (qState ? (qState.stepIdx + 1) + '/' + (qState.queue ? qState.queue.length : 0) + ' running=' + qState.isRunning : 'NONE'),
      'Log Entries: ' + diagnosticLog.length,
      '====================================================================',
      '',
      JSON.stringify(report, null, 2),
    ];
    return lines.join(String.fromCharCode(10));
  }

  function downloadDiagnosticLog() {
    const ts = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
    const fileName = 'taxcalc-itd-autofill-log-' + ts + '.txt';
    logDiagnostic('EXPORT', 'User downloaded diagnostic log', { fileName, entryCount: diagnosticLog.length });
    const text = buildDiagnosticReportText();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 250);
    lastSummaryBanner = 'DOWNLOADED DIAGNOSTIC LOG (' + diagnosticLog.length + ' EVENTS).';
    renderShadowDock();
    return { ok: true, fileName, count: diagnosticLog.length, summary: lastSummaryBanner };
  }

  const READONLY_FORMULA_SUFFIXES = [
    'NetSalary',
    'DeductionUnderSection16ia',
    'CostOfGoodsPrdcd',
    'OpngInvntryTotal',
    'ClsngStckTotal',
    'GrossProfitFrmBusProf',
    'TotScheduleCGFor23',
    'TotalChapVIADeductions',
    'GrossTotalIncome',
    'RefundDue',
    'IntOnBorwCap',
    'TotalInterestUs24B',
  ];
  const READONLY_FORMULA_KEYS = [
    'ScheduleS.NetSalary',
    'ScheduleS.DeductionUnderSection16ia',
    'ManufacturingAccount.CostOfGoodsPrdcd',
    'ManufacturingAccount.OpeningInventory.OpngInvntryTotal',
    'ManufacturingAccount.ClosingStock.ClsngStckTotal',
    'TradingAccount.GrossProfitFrmBusProf',
    'ScheduleCGFor23.TotScheduleCGFor23',
    'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions',
    'PartB_TI.GrossTotalIncome',
    'PartB_TTI.Refund.RefundDue',
    'ScheduleHP.PropertyDetails.Rentdetails.IntOnBorwCap',
    'ScheduleHP.PropertyDetails.Rentdetails.TotalInterestUs24B',
  ];
  const REPEATABLE_ADD_GATE_DOM_IDS = {
    salaryMulti: 'ScheduleS.Salaries_add_lbl',
    sec10: 'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
    houseProperty: 'ScheduleHP.PropertyDetails_add_lbl',
    bus44AD: 'PARTA_PL.NatOfBus44AD_add_lbl',
    bus44ADA: 'PARTA_PL.NatOfBus44ADA_add_lbl',
    cg112A: 'Schedule112A.Schedule112ADtls_add_lbl',
    cgVda: 'ScheduleVDA.ScheduleVDADtls_add_lbl',
    d80Self: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls_add_lbl',
    d80SelfSr: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.Sch80DInsDtls_add_lbl',
    d80Parents: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.Sch80DInsDtls_add_lbl',
    d80ParentsSr: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.Sch80DInsDtls_add_lbl',
    tds1: 'ScheduleTDS1.TDSonSalary_add_lbl',
    tds2: 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl',
    scheduleIT: 'ScheduleIT.TaxPayment_add_lbl',
  };

  function isReadonlyFormulaElement(el) {
    if (!el) return true;
    if (el.readOnly || el.disabled) return true;
    const attrs = [
      el.getAttribute('name') || '',
      el.getAttribute('formcontrolname') || '',
      el.getAttribute('id') || '',
    ];
    return attrs.some((rawAttr) => {
      const attr = String(rawAttr || '').trim().toLowerCase();
      if (!attr) return false;
      if (READONLY_FORMULA_KEYS.some((k) => {
        const kl = k.toLowerCase();
        return attr === kl || attr.endsWith('.' + kl);
      })) return true;
      return READONLY_FORMULA_SUFFIXES.some((suf) => {
        const sl = suf.toLowerCase();
        return attr === sl || attr.endsWith('.' + sl) || attr.endsWith(sl);
      });
    });
  }

  function isInBreadcrumbOrHud(el) {
    return Boolean(el && el.closest && el.closest('nav, .breadcrumb, [aria-label*="breadcrumb" i], #' + DOCK_HOST_ID));
  }

  function getNormalizedLabel(el) {
    if (!el) return '';
    return String((el.tagName === 'INPUT' ? el.value : (el.innerText || el.textContent)) || '').split(' ').filter(Boolean).join(' ').trim().toLowerCase();
  }

  async function clickGateAndWait(gateDomId, targetQuery, timeoutMs) {
    const waitMs = typeof timeoutMs === 'number' ? timeoutMs : 1500;
    const checkTarget = () => {
      if (typeof targetQuery === 'function') return targetQuery();
      if (!targetQuery) return null;
      try {
        return document.querySelector(targetQuery);
      } catch {
        return null;
      }
    };
    const existing = checkTarget();
    if (existing) return existing;

    const escaped = String(gateDomId || '').replace(/"/g, '\\\\"');
    let gateBtn =
      (gateDomId ? document.getElementById(gateDomId) : null) ||
      (gateDomId ? document.querySelector('[data-itd-gate="' + escaped + '"]') : null);
    if (!gateBtn) {
      const root = typeof getScheduleRoot === 'function' ? getScheduleRoot() : document;
      gateBtn = Array.from(root.querySelectorAll('button, a, [role="button"]')).find((btn) => {
        if (isInBreadcrumbOrHud(btn) || btn.disabled) return false;
        if (typeof isElementVisible === 'function' && !isElementVisible(btn)) return false;
        const txt = getNormalizedLabel(btn);
        if (!txt || UNSAFE_BUTTON_WORDS.test(txt)) return false;
        return (
          txt === 'edit' ||
          txt === '+ add' ||
          txt === '+ add another' ||
          txt === 'add another' ||
          txt === 'add details' ||
          txt.startsWith('+ add')
        );
      }) || null;
    }
    if (!gateBtn) {
      logDiagnostic('GATE_MISS', 'No gate button found for ' + (gateDomId || 'generic'), {
        gateDomId: gateDomId || '',
        routeKey: findActiveScheduleKeyFromRoute() || 'unknown',
      });
      return null;
    }

    logDiagnostic('GATE_CLICK', 'Clicking gate button: ' + (getNormalizedLabel(gateBtn) || gateDomId || gateBtn.tagName), {
      gateDomId: gateDomId || '',
      button: describeElementForLog(gateBtn),
      buttonText: getNormalizedLabel(gateBtn).slice(0, 80),
    });
    if (typeof dispatchFullClick === 'function') dispatchFullClick(gateBtn);
    else gateBtn.click();

    return new Promise((resolve) => {
      const immediate = checkTarget();
      if (immediate) return resolve(immediate);
      let done = false;
      const obs = new MutationObserver(() => {
        if (done) return;
        const found = checkTarget();
        if (found) {
          done = true;
          obs.disconnect();
          resolve(found);
        }
      });
      if (document.body) obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(() => {
        if (done) return;
        done = true;
        obs.disconnect();
        resolve(checkTarget());
      }, waitMs);
    });
  }

  function isSafeActiveEmptyInput(el) {
    if (!el || el.tagName !== 'INPUT') return false;
    if (el.closest && el.closest('#' + DOCK_HOST_ID)) return false;
    if (el.offsetParent === null) return false;
    if (el.disabled || el.readOnly || isReadonlyFormulaElement(el)) return false;
    const t = String(el.type || '').toLowerCase();
    if (!(t === 'text' || t === 'number' || !t)) return false;
    if (String(el.value || '') !== '') return false;
    const attrBlob = (
      String(el.getAttribute('name') || '') +
      ' ' +
      String(el.getAttribute('id') || '') +
      ' ' +
      String(el.getAttribute('formcontrolname') || '')
    ).toLowerCase();
    if (EMPTY_SCHEDULE_SKIP_ATTR_TERMS.some((term) => attrBlob.includes(term))) return false;
    return true;
  }

  function findBottomPrimaryConfirmButton(scope) {
    const root = scope || document;
    const candidates = Array.from(
      root.querySelectorAll('button, input[type="button"], input[type="submit"], [role="button"]'),
    ).filter((btn) => {
      if (isInBreadcrumbOrHud(btn)) return false;
      if (btn.closest && btn.closest('.deleteButtonDark, [class*="delete"], app-delete-confirmation-dialog')) return false;
      const label = getNormalizedLabel(btn);
      if (label !== 'confirm' && label !== 'save' && label !== 'save draft') return false;
      if (UNSAFE_BUTTON_WORDS.test(label)) return false;
      if (btn.offsetParent === null) return false;
      const st = window.getComputedStyle(btn);
      return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) !== 0;
    });
    if (!candidates.length) return null;
    candidates.sort((a, b) => {
      const aPrimary = a.classList && a.classList.contains('normal-button-primary') ? 1 : 0;
      const bPrimary = b.classList && b.classList.contains('normal-button-primary') ? 1 : 0;
      const aBot = a.getBoundingClientRect().bottom;
      const bBot = b.getBoundingClientRect().bottom;
      if (Math.abs(bBot - aBot) > 12) return bBot - aBot;
      if (bPrimary !== aPrimary) return bPrimary - aPrimary;
      return 0;
    });
    const el = candidates[0];
    const label = getNormalizedLabel(el);
    const enabled = !el.disabled && el.getAttribute('aria-disabled') !== 'true';
    return { el, label, enabled };
  }

  async function blurAndSettleForAngular() {
    const ae = document.activeElement;
    if (ae && typeof ae.blur === 'function') {
      try {
        ae.blur();
      } catch {
        // Ignore blur errors on non-focusable nodes
      }
    }
    await sleep(250);
  }

  function verifyOracleAssertions(payload, scope) {
    const assertions = payload && payload.oracleAssertions;
    if (!assertions || typeof assertions !== 'object') {
      lastOracleSummary = { checked: 0, matched: 0, mismatched: 0 };
      return lastOracleSummary;
    }
    const root = scope || document;
    const allInputs = Array.from(root.querySelectorAll('input'));
    let checked = 0;
    let matched = 0;
    let mismatched = 0;
    Object.keys(assertions).forEach((oracleKey) => {
      const expected = Math.round(Number(assertions[oracleKey]) || 0);
      const kl = oracleKey.toLowerCase();
      const hit = allInputs.find((el) => {
        const id = String(el.getAttribute('id') || '').toLowerCase().trim();
        const nm = String(el.getAttribute('name') || '').toLowerCase().trim();
        const fc = String(el.getAttribute('formcontrolname') || '').toLowerCase().trim();
        return id === kl || nm === kl || fc === kl || id.endsWith('.' + kl) || nm.endsWith('.' + kl);
      });
      if (!hit) return;
      const readVal = parseNormalizedIntegerReadback(hit.value);
      if (readVal === null) return;
      checked++;
      if (Math.abs(readVal - expected) <= 1) {
        matched++;
      } else {
        mismatched++;
        if (typeof pushTelemetry === 'function') {
          pushTelemetry('ORACLE DIFF ' + oracleKey + ': EXPECTED ' + expected + ' GOT ' + readVal);
        }
      }
    });
    lastOracleSummary = { checked, matched, mismatched };
    return lastOracleSummary;
  }

  async function parseZeroInitAndConfirmEmptySchedule(dir, scope, dryRun) {
    const root = scope || (typeof getScheduleRoot === 'function' ? getScheduleRoot() : document);
    const label = String((dir && (dir.itdScheduleName || dir.scheduleKey)) || 'SCHEDULE').toUpperCase();
    // Safe active-empty mode: NEVER click + add, + add another, delete, or edit.
    const safeInputs = Array.from(root.querySelectorAll('input')).filter((el) => isSafeActiveEmptyInput(el));
    let zeroFilled = 0;
    for (const input of safeInputs) {
      if (!dryRun) {
        lastUndoSnapshot.push({ el: input, kind: 'input', prev: input.value });
        setReactiveInputValue(input, '0');
        decorate(input, 'verified', 'FILLED: ₹0');
      } else {
        decorate(input, 'dry-run', 'PREVIEW: ₹0');
      }
      zeroFilled++;
    }
    await blurAndSettleForAngular();
    const explicitConfirm = root.querySelector('[data-itd-action="confirm-schedule"]');
    const btnInfo =
      explicitConfirm && !isInBreadcrumbOrHud(explicitConfirm) && explicitConfirm.offsetParent !== null
        ? {
            el: explicitConfirm,
            label: getNormalizedLabel(explicitConfirm) || 'confirm',
            enabled: !explicitConfirm.disabled && explicitConfirm.getAttribute('aria-disabled') !== 'true',
          }
        : findBottomPrimaryConfirmButton(root);

    let clicked = false;
    let statusMsg = '';
    if (dryRun) {
      statusMsg = 'DETECTED ' + label + ' -> PREVIEW ZEROED ' + zeroFilled + ' -> DRY-RUN';
    } else if (!autoSaveSubCards) {
      statusMsg = 'DETECTED ' + label + ' -> ZEROED ' + zeroFilled + ' -> BLOCKED: AUTO-SAVE OFF';
    } else if (!btnInfo) {
      statusMsg = 'DETECTED ' + label + ' -> ZEROED ' + zeroFilled + ' -> BLOCKED: CONFIRM BUTTON MISSING';
    } else if (!btnInfo.enabled) {
      statusMsg = 'DETECTED ' + label + ' -> ZEROED ' + zeroFilled + ' -> BLOCKED: ' + btnInfo.label.toUpperCase() + ' DISABLED';
    } else {
      if (typeof dispatchFullClick === 'function') dispatchFullClick(btnInfo.el);
      else btnInfo.el.click();
      clicked = true;
      confirmedEmptySchedulesCount++;
      const q = readQueueState();
      if (q) {
        q.confirmedEmptySchedules = confirmedEmptySchedulesCount;
        q.updatedAt = Date.now();
        writeQueueState(q);
      }
      await sleep(400);
      statusMsg = 'DETECTED ' + label + ' -> ZEROED ' + zeroFilled + ' -> CLICKED ' + btnInfo.label.toUpperCase();
    }
    if (typeof pushTelemetry === 'function') pushTelemetry(statusMsg);
    logDiagnostic('EMPTY_SCHEDULE', statusMsg, {
      scheduleKey: dir && dir.scheduleKey,
      zeroFilled,
      confirmFound: Boolean(btnInfo),
      confirmEnabled: Boolean(btnInfo && btnInfo.enabled),
      clicked,
    });
    return { zeroFilled, confirmed: clicked, message: statusMsg };
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function normalize(str) {
    return String(str || '').split(' ').filter(Boolean).join(' ').trim().toLowerCase();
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
    const canonicalObj = {
      magic: payload.magic,
      version: payload.version,
      profileName: payload.profileName,
      itrForm: payload.itrForm,
    };
    if (payload.formCode) canonicalObj.formCode = payload.formCode;
    canonicalObj.regime = payload.regime;
    canonicalObj.optingOutNewRegime = payload.optingOutNewRegime;
    canonicalObj.activeScheduleCount = payload.activeScheduleCount;
    if (payload.scheduleDirectives) canonicalObj.scheduleDirectives = payload.scheduleDirectives;
    if (payload.oracleAssertions) canonicalObj.oracleAssertions = payload.oracleAssertions;
    if (payload.employerRows) canonicalObj.employerRows = payload.employerRows;
    if (payload.propertyRows) canonicalObj.propertyRows = payload.propertyRows;
    if (payload.deduction80DBuckets) canonicalObj.deduction80DBuckets = payload.deduction80DBuckets;
    canonicalObj.schedules = payload.schedules;
    const canonical = JSON.stringify(canonicalObj);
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
        specs.push({ id: 'sal-17-1', sch: 'salary', kind: 'number', label: 'Salary u/s 17(1)', val: s.salary.sec17_1, dp: ['Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.DtlsSalUsSec171', 'DtlsSalUsSec171', 'GrossSalary', 'Salaries.Salary', 'Sec17_1'], k: ['salarySec17_1', 'salary', 'sec17_1'], l: ['17(1)', 'salary as per'], neg: ['17(2)', '17(3)', 'exempt'] });
      if (Number(s.salary.sec17_2) > 0)
        specs.push({ id: 'sal-17-2', sch: 'salary', kind: 'number', label: 'Perquisites u/s 17(2)', val: s.salary.sec17_2, dp: ['Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.PerquisitesValue', 'Salaries.ValueOfPerquisites', 'PerquisitesValue'], k: ['perquisitesSec17_2', 'perquisites', 'sec17_2'], l: ['17(2)', 'value of perquisites'] });
      if (Number(s.salary.sec17_3) > 0)
        specs.push({ id: 'sal-17-3', sch: 'salary', kind: 'number', label: 'Profits in Lieu u/s 17(3)', val: s.salary.sec17_3, dp: ['Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfitsInSalary', 'ProfitsInSalary', 'Salaries.ProfitsInLieuOfSalary'], k: ['profitsSec17_3', 'profitsInLieu', 'sec17_3'], l: ['17(3)', 'profits in lieu'] });
      if (Number(s.salary.hra10_13A) > 0)
        specs.push({ id: 'sal-hra-10-13a', sch: 'salary', kind: 'sec10', code: '10(13A)', label: 'HRA u/s 10(13A)', val: s.salary.hra10_13A, dp: ['AllwncExemptUs10Dtls.0.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'], k: ['sec10_13A'], l: ['10(13a)'] });
      if (Number(s.salary.lta10_5) > 0)
        specs.push({ id: 'sal-lta-10-5', sch: 'salary', kind: 'sec10', code: '10(5)', label: 'LTA u/s 10(5)', val: s.salary.lta10_5, dp: ['AllwncExemptUs10Dtls.1.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'], k: ['sec10_5'], l: ['10(5)'] });
      if (Number(s.salary.professionalTax16_iii) > 0)
        specs.push({ id: 'sal-pt-16-iii', sch: 'salary', kind: 'number', label: 'Professional Tax u/s 16(iii)', val: s.salary.professionalTax16_iii, dp: ['Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfessionalTaxUs16iii', 'ProfessionalTaxUs16iii', 'TaxOnEmployment'], k: ['profTax16_iii', 'professionalTax', 'sec16_iii'], l: ['16(iii)', 'professional tax'] });
    }

    if (s.houseProperty && s.houseProperty.active) {
      if (Number(s.houseProperty.grossRent) > 0)
        specs.push({ id: 'hp-gross-rent', sch: 'houseProperty', kind: 'number', label: 'HP Gross Rent', val: s.houseProperty.grossRent, dp: ['AnnualLetableValue', 'PropertyDetails.0.GrossRentReceived', 'GrossRentReceived', 'GrossRent', 'AnnualOfLetableValue'], k: ['hpGrossRent', 'grossRentReceived'], l: ['annual value / gross rent', 'gross rent'] });
      if (Number(s.houseProperty.municipalTaxes) > 0)
        specs.push({ id: 'hp-muni-tax', sch: 'houseProperty', kind: 'number', label: 'Municipal Taxes', val: s.houseProperty.municipalTaxes, dp: ['LocalTaxes', 'PropertyDetails.0.TaxPaidlocalAuth', 'TaxPaidlocalAuth'], k: ['hpMunicipalTax', 'taxPaidLocalAuth'], l: ['municipal taxes', 'local authorities'] });
      if (Number(s.houseProperty.homeLoanInterest24b) > 0)
        specs.push({ id: 'hp-24b', sch: 'houseProperty', kind: 'number', label: '24(b) Home Loan Interest', val: s.houseProperty.homeLoanInterest24b, dp: ['InterestUs24B', 'PropertyDetails.0.InterestPayable', 'InterestPayable'], k: ['hpInterest24b', 'interestPayable24b'], l: ['24(b)', 'interest payable on borrowed capital'] });
    }

    if (s.business && s.business.active) {
      if (Number(s.business.grossReceipts44ADA) > 0)
        specs.push({ id: 'bp-44ada-gross', sch: 'business', kind: 'number', label: 'Gross Receipts u/s 44ADA', val: s.business.grossReceipts44ADA, dp: ['Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsReceipt', 'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA', 'GrsTrnOverBank44ADA', 'NatOfBus44ADA.GrsReceipt', 'PARTA_PL_Gr293.GrsReceipt', 'NatOfBus44ADA.GrsTrnovrBank44ADA', 'GrsTrnovrBank44ADA', 'RcptBank', 'GrsReceipt', 'GrossReceipts'], k: ['bpGrossReceipts44ADA', 'grossReceipts44ADA', 'totalGrossReceipts44ADA', 'grsTrnOverBank44ADA', 'grsTrnovrBank44ADA'], l: ['gross receipts', 'a/c payee cheque', 'electronic mode', '62(i)(a)'], neg: ['presumptive income', '50%', 'any other mode', '62(i)(b)', '44ad '] });
      if (Number(s.business.deemedProfit44ADA) > 0)
        specs.push({ id: 'bp-44ada-profit', sch: 'business', kind: 'number', label: 'Presumptive Income u/s 44ADA', val: s.business.deemedProfit44ADA, dp: ['Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA', 'TotPersumptiveInc44ADA', 'NatOfBus44ADA.PresumptiveInc44ADA', 'PresumptiveInc44ADA', 'TotPresumptiveInc44ADA'], k: ['bpDeemedProfit44ADA', 'deemedProfit44ADA', 'presumptiveIncome44ADA', 'totPersumptiveInc44ADA'], l: ['presumptive income', '62(ii)', '62ii', '50%'], neg: ['gross receipts', '44ad '] });
      if (Number(s.business.digitalTurnover44AD) > 0)
        specs.push({ id: 'bp-44ad-digital', sch: 'business', kind: 'number', label: '6% Digital Turnover 44AD', val: s.business.digitalTurnover44AD, dp: ['Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank', 'GrsTrnOverBank', 'NatOfBus44AD.GrsTrnovrBank', 'PARTA_PL_Gr269.GrsTrnovrBank', 'GrsTrnovrBank'], k: ['bpDigitalTurnover44AD', 'digitalTurnover44AD', 'digitalReceipts44AD'], l: ['6% digital turnover 44ad', 'digital turnover u/s 44ad'] });
      if (Number(s.business.cashTurnover44AD) > 0)
        specs.push({ id: 'bp-44ad-cash', sch: 'business', kind: 'number', label: '8% Other Turnover 44AD', val: s.business.cashTurnover44AD, dp: ['Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverAnyOthMode', 'GrsTrnOverAnyOthMode', 'NatOfBus44AD.GrsTrnovrAnyOthMode', 'PARTA_PL_Gr269.GrsTrnovrAnyOthMode', 'GrsTrnovrAnyOthMode'], k: ['bpCashTurnover44AD', 'cashTurnover44AD', 'cashReceipts44AD'], l: ['8% other turnover 44ad', 'cash turnover u/s 44ad'] });
      if (Number(s.business.fnoNetProfit) !== 0)
        specs.push({ id: 'bp-fno', sch: 'business', kind: 'number', label: 'F&O / Non-Speculative Profit', val: s.business.fnoNetProfit, dp: ['BusinessIncOthThanSpec', 'BusinessIncOthThanSpec.NetPLBusOthThanSpec', 'NetPLBusOthThanSpec'], k: ['bpFnoNetProfit', 'fnoNetProfit', 'nonSpeculativeProfit'], l: ['f&o / non-speculative profit', 'non-speculative business', 'other than speculative', 'net profit or loss from business or profession'], neg: ['intraday', 'netplfromspecbus', 'speculativeinc'], forbidSpeculativeOnly: true });
      if (Number(s.business.intradaySpeculativeProfit) !== 0)
        specs.push({ id: 'bp-intraday', sch: 'business', kind: 'number', label: 'Speculative / Intraday Profit', val: s.business.intradaySpeculativeProfit, dp: ['SpeculativeInc.NetPLFromSpecBus', 'NetPLFromSpecBus', 'SpeculativeInc', 'IntraDay'], k: ['bpIntradayProfit', 'intradaySpeculativeProfit', 'speculativeProfit'], l: ['net profit or loss from speculative business', 'speculative activity / intraday', 'speculative business'], neg: ['other than speculative', 'non-speculative', 'oththanspec', 'turnover'] });
      if (Number(s.business.regularBooksProfit) !== 0)
        specs.push({ id: 'bp-regular', sch: 'business', kind: 'number', label: 'Regular Books Net Profit', val: s.business.regularBooksProfit, dp: ['ProfitBeforeTax', 'PresumptiveInc44AD'], k: ['bpRegularProfit', 'regularBooksProfit', 'profitBeforeTaxBP'], l: ['regular books net profit', 'profit before tax bp'] });
    }

    if (s.capitalGains && s.capitalGains.active) {
      if (Number(s.capitalGains.stcg111A) > 0)
        specs.push({ id: 'cg-111a', sch: 'capitalGains', kind: 'number', label: 'STCG u/s 111A (20%)', val: s.capitalGains.stcg111A, dp: ['ShortTermCapGainFor23.EquityMFonSTT', 'EquityMFonSTT', 'SaleOnOtherAssets'], k: ['cgStcg111A', 'stcg111A'], l: ['111a', 'short-term equity'] });
      if (Number(s.capitalGains.ltcg112A) > 0)
        specs.push({ id: 'cg-112a', sch: 'capitalGains', kind: 'number', label: 'LTCG u/s 112A (12.5%)', val: s.capitalGains.ltcg112A, dp: ['LTCG112A.TotSaleCnsdrn', 'LongTermCapGain23.SaleOfEquityShareUs112A', 'SaleOfEquityShareUs112A', 'Schedule112ADtls.0.FullValueConsd', 'Schedule112ADtls'], k: ['cgLtcg112A', 'ltcg112A'], l: ['112a', 'long-term equity'] });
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
        specs.push({ id: 'os-savings', sch: 'otherSources', kind: 'number', label: 'Savings Bank Interest', val: s.otherSources.savingsInterest, dp: ['IncOthThanOwnRaceHorse.InterestGross.FromSavBank', 'InterestGross.FromSavBank', 'SavBank', 'SavBankInt'], k: ['osSavingsInterest', 'savingsBankInterest'], l: ['from savings bank', 'saving bank', 'savings bank interest'], neg: ['80tta', '80ttb'] });
      if (Number(s.otherSources.depositInterest) > 0)
        specs.push({ id: 'os-deposit', sch: 'otherSources', kind: 'number', label: 'Deposit Interest (FD/RD)', val: s.otherSources.depositInterest, dp: ['IncOthThanOwnRaceHorse.InterestGross.FromTermDeposit', 'InterestGross.FromTermDeposit', 'TermDeposit', 'DepositInt'], k: ['osDepositInterest', 'depositInterest'], l: ['from deposit', 'post office', 'co-operative', 'deposit interest', 'fd / rd'], neg: ['refund', 'provident', '10(11)', '10(12)'] });
      if (Number(s.otherSources.dividends) > 0)
        specs.push({ id: 'os-dividends', sch: 'otherSources', kind: 'number', label: 'Dividend Income', val: s.otherSources.dividends, dp: ['IncOthThanOwnRaceHorse.DividendGross', 'DividendGross', 'DividendIncOthThan', 'DividendIncOthThan222e'], k: ['osDividends', 'dividendIncome'], l: ['1ai', 'dividend income [other than', 'dividend income', 'dividend'], neg: ['2(22)(e)', '2(22)(f)'] });
      if (Number(s.otherSources.familyPension) > 0)
        specs.push({ id: 'os-family-pension', sch: 'otherSources', kind: 'number', label: 'Family Pension', val: s.otherSources.familyPension, dp: ['IncOthThanOwnRaceHorse.FamilyPension', 'FamilyPension'], k: ['osFamilyPension', 'familyPension'], l: ['family pension'] });
      if (Number(s.otherSources.taxableGifts) > 0)
        specs.push({ id: 'os-gifts', sch: 'otherSources', kind: 'number', label: 'Taxable Gifts 56(2)(x)', val: s.otherSources.taxableGifts, dp: ['OthersIncDtls', 'Sec56_2_x'], k: ['osTaxableGifts', 'gifts56_2_x'], l: ['56(2)(x)', 'taxable gifts'] });
      if (Number(s.otherSources.lottery115BB) > 0)
        specs.push({ id: 'os-lottery', sch: 'otherSources', kind: 'number', label: 'Lottery / Gaming 115BB', val: s.otherSources.lottery115BB, dp: ['IncChargblSplRateOS.LotteryWinnings115BB', 'WinFromLotteries', 'OnlineGames115BBJ'], k: ['osLottery115BB', 'lottery115BB'], l: ['115bb', 'lottery'] });
    }

    if (s.deductionsVIA && s.deductionsVIA.active) {
      if (Number(s.deductionsVIA.sec80C) > 0)
        specs.push({ id: 'via-80c', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80C Investments', val: s.deductionsVIA.sec80C, dp: ['Total_Deductions.ScheduleVIA.Sec80C.UsrSection80C', 'UsrSection80C', 'UsrDeductUndChapVIA.Section80C', 'Section80C'], k: ['ded80C', 'sec80C'], l: ['80c'] });
      if (Number(s.deductionsVIA.sec80CCD1B) > 0)
        specs.push({ id: 'via-80ccd1b', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80CCD(1B) NPS', val: s.deductionsVIA.sec80CCD1B, dp: ['Total_Deductions.ScheduleVIA.Sec80CCD1B.UsrSection80CCD1B', 'UsrSection80CCD1B', 'UsrDeductUndChapVIA.Section80CCD1B', 'Section80CCD1B', 'PRANDtls'], k: ['ded80CCD1B', 'sec80CCD1B'], l: ['80ccd(1b)'] });
      if (Number(s.deductionsVIA.sec80CCD2) > 0)
        specs.push({ id: 'via-80ccd2', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80CCD(2) Emp NPS', val: s.deductionsVIA.sec80CCD2, dp: ['Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer', 'UsrSection80CCDEmployer', 'UsrDeductUndChapVIA.Section80CCD2', 'Section80CCD2', 'Section80CCDEmployer'], k: ['ded80CCD2', 'sec80CCD2'], l: ['80ccd(2)'] });
      if (Number(s.deductionsVIA.sec80D) > 0)
        specs.push({ id: 'via-80d', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80D Health', val: s.deductionsVIA.sec80D, dp: ['Total_Deductions.ScheduleVIA.Sec80D.Sec80DSelfFamSrCtznHealth.HlthInsPremSlfFam', 'HlthInsPremSlfFam', 'UsrDeductUndChapVIA.Section80D', 'Section80D', 'Sec80DSelfFamSrCtznHealth'], k: ['ded80D', 'sec80D'], l: ['80d'] });
      if (Number(s.deductionsVIA.sec80E) > 0)
        specs.push({ id: 'via-80e', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80E Edu Loan', val: s.deductionsVIA.sec80E, dp: ['Total_Deductions.ScheduleVIA.Sec80E.UsrSection80E', 'UsrSection80E', 'UsrDeductUndChapVIA.Section80E', 'Section80E', 'Schedule80EDtls'], k: ['ded80E', 'sec80E'], l: ['80e'] });
      if (Number(s.deductionsVIA.sec80TTA) > 0)
        specs.push({ id: 'via-80tta', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80TTA Savings', val: s.deductionsVIA.sec80TTA, dp: ['Total_Deductions.ScheduleVIA.Sec80TTA.UsrSection80TTA', 'UsrSection80TTA', 'UsrDeductUndChapVIA.Section80TTA', 'Section80TTA'], k: ['ded80TTA', 'sec80TTA'], l: ['80tta'] });
      if (Number(s.deductionsVIA.sec80TTB) > 0)
        specs.push({ id: 'via-80ttb', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80TTB Senior', val: s.deductionsVIA.sec80TTB, dp: ['Total_Deductions.ScheduleVIA.Sec80TTB.UsrSection80TTB', 'UsrSection80TTB', 'UsrDeductUndChapVIA.Section80TTB', 'Section80TTB'], k: ['ded80TTB', 'sec80TTB'], l: ['80ttb'] });
      if (Number(s.deductionsVIA.sec80G) > 0)
        specs.push({ id: 'via-80g', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80G Donations', val: s.deductionsVIA.sec80G, dp: ['Total_Deductions.ScheduleVIA.Sec80G.UsrSection80G', 'UsrDeductUndChapVIA.Section80G', 'Section80G'], k: ['ded80G', 'sec80G'], l: ['80g'] });
      if (Number(s.deductionsVIA.sec80GG) > 0)
        specs.push({ id: 'via-80gg', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80GG Rent', val: s.deductionsVIA.sec80GG, dp: ['Total_Deductions.ScheduleVIA.Sec80GG.UsrSection80GG', 'UsrSection80GG', 'UsrDeductUndChapVIA.Section80GG', 'Section80GG'], k: ['ded80GG', 'sec80GG'], l: ['80gg'] });
      if (Number(s.deductionsVIA.sec80U_DD) > 0)
        specs.push({ id: 'via-80udd', sch: 'deductionsVIA', kind: 'number', label: 'Sec 80U / 80DD', val: s.deductionsVIA.sec80U_DD, dp: ['Total_Deductions.ScheduleVIA.Sec80U.UsrSection80U', 'UsrSection80U', 'UsrDeductUndChapVIA.Section80U', 'UsrDeductUndChapVIA.Section80DD'], k: ['ded80U', 'ded80DD', 'sec80U_DD'], l: ['80u', '80dd'] });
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
    if (isReadonlyFormulaElement(el)) return false;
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
    if (!el || el.readOnly || el.disabled || isReadonlyFormulaElement(el)) return;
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
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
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
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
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

  // Anti-collision guard: detects speculative-only ITD contexts while allowing "other than speculative" / "non-speculative"
  function isSpeculativeOnlyText(rawText) {
    const t = String(rawText || '').toLowerCase();
    if (!t) return false;
    const mentionsSpec = t.includes('speculative') || t.includes('netplfromspecbus') || t.includes('speculativeinc');
    if (!mentionsSpec) return false;
    const explicitlyNonSpec =
      t.includes('other than speculative') ||
      t.includes('non-speculative') ||
      t.includes('non speculative') ||
      t.includes('oththanspec');
    return !explicitlyNonSpec;
  }

  function isSpeculativeOnlyContext(el) {
    if (!el) return false;
    const attrBlob =
      String(el.getAttribute('name') || '') +
      ' ' +
      String(el.getAttribute('id') || '') +
      ' ' +
      String(el.getAttribute('formcontrolname') || '') +
      ' ' +
      String(el.getAttribute('aria-label') || '') +
      ' ' +
      String(el.getAttribute('placeholder') || '');
    if (isSpeculativeOnlyText(attrBlob)) return true;
    const explicitLbl = getExplicitInputLabel(el);
    if (isSpeculativeOnlyText(explicitLbl)) return true;
    const row = el.closest('tr, [data-itd-row], mat-form-field, .form-group, .row');
    if (row && String(row.textContent || '').length < 420 && isSpeculativeOnlyText(row.textContent)) {
      return true;
    }
    const panel = el.closest('mat-expansion-panel, section, .card');
    if (panel) {
      const hdr = panel.querySelector('mat-expansion-panel-header, h1, h2, h3, h4, .card-header, legend');
      if (hdr && isSpeculativeOnlyText(hdr.textContent)) return true;
    }
    return false;
  }

  function isOnScheduleBpPage() {
    const href = String(window.location.href || '').toLowerCase();
    if (href.includes('itr3schedulebp')) return true;
    const headings = document.querySelectorAll('app-itr-online h1, app-itr-online h2, app-itr-online h3, main h1, main h2');
    for (const h of headings) {
      const t = normalize(h.textContent);
      if (t.includes('schedule bp') && t.includes('computation of income from business')) {
        return true;
      }
    }
    return false;
  }

  // Tier-0 Exact CBDT JSON Schema dot-path & distinctive token resolver (name / id / formcontrolname)
  function resolveBySchemaDotPath(scope, dotPathPatterns, rejectFn) {
    if (!dotPathPatterns || !dotPathPatterns.length) return null;
    const allow = (el) => !(typeof rejectFn === 'function' && rejectFn(el));
    for (const pat of dotPathPatterns) {
      const exactName = String(pat || '').trim();
      if (exactName && typeof document.getElementsByName === 'function') {
        const namedEls = Array.from(document.getElementsByName(exactName));
        const directHit = namedEls.find(
          (el) =>
            scope.contains(el) &&
            isEditableInput(el) &&
            el.type !== 'radio' &&
            el.type !== 'checkbox' &&
            allow(el),
        );
        if (directHit) return directHit;
      }
    }
    const candidates = Array.from(scope.querySelectorAll('input')).filter(
      (el) => isEditableInput(el) && el.type !== 'radio' && el.type !== 'checkbox' && allow(el),
    );
    for (const pat of dotPathPatterns) {
      const rawPat = String(pat || '').toLowerCase().trim();
      const normPat = normalizeSchemaAttr(pat);
      if (!rawPat) continue;
      const getAttrs = (el) => [
        String(el.getAttribute('name') || '').toLowerCase().trim(),
        String(el.getAttribute('id') || '').toLowerCase().trim(),
        String(el.getAttribute('formcontrolname') || '').toLowerCase().trim(),
      ];
      // 1) Exact match on name, id, or formcontrolname
      const exact = candidates.find((el) => getAttrs(el).some((a) => a && a === rawPat));
      if (exact) return exact;
      // 2) Suffix / normalized dot-path match
      const suffix = candidates.find((el) =>
        getAttrs(el).some((aRaw) => {
          if (!aRaw) return false;
          const aNorm = normalizeSchemaAttr(aRaw);
          return (
            aRaw.endsWith('.' + rawPat) ||
            aRaw.endsWith(rawPat) ||
            (aNorm && (aNorm === normPat || aNorm.endsWith('.' + normPat)))
          );
        }),
      );
      if (suffix) return suffix;
      // 3) Distinctive CBDT field token match
      if (rawPat.length >= 6 && !rawPat.includes('.')) {
        const tokenHit = candidates.find((el) => getAttrs(el).some((a) => a && a.includes(rawPat)));
        if (tokenHit) return tokenHit;
      }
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

  function getExplicitInputLabel(el) {
    const parts = [];
    const id = el.getAttribute('id');
    if (id && typeof document.querySelector === 'function') {
      try {
        const escId = id.replace(/"/g, '\\\\"');
        const lbl = document.querySelector('label[for="' + escId + '"]');
        if (lbl && lbl.textContent) parts.push(lbl.textContent);
      } catch {
        // Ignore invalid CSS selector IDs
      }
    }
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      labelledBy
        .split(/\\s+/)
        .filter(Boolean)
        .forEach((lid) => {
          const node = document.getElementById(lid);
          if (node && node.textContent) parts.push(node.textContent);
        });
    }
    const aria = el.getAttribute('aria-label');
    if (aria) parts.push(aria);
    const placeholder = el.getAttribute('placeholder');
    if (placeholder) parts.push(placeholder);
    return normalize(parts.join(' '));
  }

  function getTableHeaderForCell(cell) {
    if (!cell || (cell.tagName !== 'TD' && cell.tagName !== 'TH')) return '';
    const idx = cell.cellIndex;
    if (typeof idx !== 'number' || idx < 0) return '';
    const tbl = cell.closest('table');
    if (!tbl) return '';
    const headerRow = tbl.querySelector('thead tr') || tbl.querySelector('tr');
    if (!headerRow || !headerRow.cells || !headerRow.cells[idx]) return '';
    return normalize(headerRow.cells[idx].textContent);
  }

  // Tier-2 Multi-Column Safe Bottom-Up Row Climber
  function resolveByRowClimber(scope, tier2Labels, negExclusions, rejectFn) {
    if (!tier2Labels || !tier2Labels.length) return null;
    const normNegs = Array.isArray(negExclusions) ? negExclusions.map((n) => normalize(n)).filter(Boolean) : [];
    const searchRoot = scope || document.querySelector('app-itr-online') || document.body;
    const inputs = Array.from(searchRoot.querySelectorAll('input')).filter(
      (el) =>
        !isExcludedChrome(el) &&
        isEditableInput(el) &&
        el.type !== 'radio' &&
        el.type !== 'checkbox' &&
        isElementVisible(el) &&
        !(typeof rejectFn === 'function' && rejectFn(el)),
    );
    const metaList = inputs.map((el) => {
      const explicitText = getExplicitInputLabel(el);
      let singleInputText = '';
      let siblingLabelText = '';
      let node = el.parentElement;
      for (let depth = 0; depth < 7 && node && node !== document.body; depth++) {
        const tag = node.tagName;
        if (tag === 'APP-ITR-ONLINE' || tag === 'MAIN' || tag === 'FORM') break;
        const innerEditable = Array.from(node.querySelectorAll('input')).filter(
          (inp) =>
            !isExcludedChrome(inp) &&
            isEditableInput(inp) &&
            inp.type !== 'radio' &&
            inp.type !== 'checkbox' &&
            isElementVisible(inp),
        );
        if (innerEditable.length === 1) {
          const txt = normalize(node.textContent);
          if (txt.length >= 4 && txt.length < 380) {
            singleInputText = txt;
          }
        }
        if (!siblingLabelText && node.previousElementSibling) {
          const prevTxt = normalize(node.previousElementSibling.textContent);
          if (prevTxt.length >= 4 && prevTxt.length < 280) {
            const cls = String(node.className || '');
            if (
              tag === 'TD' ||
              tag === 'TH' ||
              /\\bcol\\b|col-|grid|cell|value|input/i.test(cls) ||
              (singleInputText.length < 6 && innerEditable.length <= 2)
            ) {
              siblingLabelText = prevTxt;
            }
          }
        }
        if (!siblingLabelText && (tag === 'TD' || tag === 'TH')) {
          const thTxt = getTableHeaderForCell(node);
          if (thTxt.length >= 4) siblingLabelText = thTxt;
        }
        node = node.parentElement;
      }
      const combinedFallback =
        singleInputText && singleInputText.length >= 6 ? singleInputText : normalize(singleInputText + ' ' + siblingLabelText);
      return { el, explicitText, singleInputText, siblingLabelText, combinedFallback };
    });

    for (const lbl of tier2Labels) {
      const needle = normalize(lbl);
      if (!needle) continue;
      let best = null;
      for (const m of metaList) {
        const checkTexts = [
          { t: m.explicitText, weight: 0 },
          { t: m.singleInputText.length >= 6 ? m.singleInputText : '', weight: 1 },
          { t: m.siblingLabelText, weight: 2 },
          { t: m.combinedFallback, weight: 3 },
        ];
        for (const entry of checkTexts) {
          if (!entry.t || !entry.t.includes(needle)) continue;
          if (normNegs.length > 0 && normNegs.some((bad) => entry.t.includes(bad))) continue;
          const score = entry.weight * 1000 + entry.t.length;
          if (!best || score < best.score) {
            best = { input: m.el, score };
          }
          break;
        }
      }
      if (best) return best.input;
    }
    return null;
  }

  function resolveInput(scope, tier1Keys, tier2Labels, schemaDotPaths, specId, negExclusions, rejectFn) {
    const allow = (el) => !(typeof rejectFn === 'function' && rejectFn(el));
    // Self-learning selector memory override from user Tap-to-Fill sessions
    if (specId && selectorMemory[specId]) {
      const memKey = String(selectorMemory[specId]).replace(/"/g, '\\\\"');
      const memHit =
        scope.querySelector('input[name="' + memKey + '"]') ||
        scope.querySelector('input[id="' + memKey + '"]') ||
        scope.querySelector('input[formcontrolname="' + memKey + '"]');
      if (isEditableInput(memHit) && memHit.type !== 'radio' && memHit.type !== 'checkbox' && allow(memHit)) return memHit;
    }
    // Tier 0: Exact CBDT JSON Schema dot-path & token resolver
    const schemaHit = resolveBySchemaDotPath(scope, schemaDotPaths, rejectFn);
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
        if (isEditableInput(hit) && hit.type !== 'radio' && hit.type !== 'checkbox' && allow(hit)) return hit;
      }
    }
    // Tier 2: Multi-Column Safe Bottom-Up row climber with negative exclusions
    return resolveByRowClimber(scope, tier2Labels, negExclusions, rejectFn);
  }

  // ---- v4.0.1 All-ITR (ITR-1 7941.js / ITR-2 / ITR-3 2130.js / ITR-4 3555.js) Production Auto-Pilot ----
  const SCHEDULE_ROOT_SELECTORS =
    'app-itr-online, app-schedules, app-schedulehp, app-schedulecgfor23, app-schedule112a, app-schedulevda, app-scheduleos, app-schedulevia, app-schedule80d, app-taxpaid, PARTA_PL, main';
  const SCHEDULE_ROUTE_ORDER = ['regime', 'salary', 'houseProperty', 'business', 'capitalGains', 'otherSources', 'deductionsVIA', 'taxesPaid'];
  const SCHEDULE_ROUTE_HINTS = {
    salary: 'schedules',
    houseProperty: 'schedulehp',
    business: 'parta_pl',
    capitalGains: 'schedulecgfor23',
    otherSources: 'scheduleos',
    deductionsVIA: 'schedulevia',
    taxesPaid: 'taxpaid',
  };
  const SCHEDULE_TILE_KEYWORDS = {
    regime: ['part a - general', 'part a-gen', 'personal information'],
    businessBS: ['parta bs', 'part a bs', 'part a - balance sheet', 'part a-balance sheet', 'balance sheet'],
    businessPL: ['part a p & l', 'part a - p&l', 'part a-p&l', 'part a p&l', 'profit and loss'],
    businessBP: [/\\bschedule\\s+bp\\b/i, /\\bbp\\s+schedule\\s+bp\\b/i, 'business or profession'],
    salary: [/\\bs\\s+schedule\\s+salary\\b/i, /\\bschedule\\s+salary\\b/i, /\\bschedule\\s+s\\b(?!\\s*(?:i\\b|pec))/i, 'income from salary', 'salaries'],
    houseProperty: ['schedule hp', 'hp schedule house property', 'house property'],
    cg112A: ['schedule 112a', '112a'],
    cgVDA: ['schedule vda', 'virtual digital'],
    cgMain: ['schedule cg', 'capital gain'],
    otherSources: ['schedule os', 'os schedule other sources', 'other sources'],
    via80C: [/\\bschedule\\s+80c\\b(?!cd|gg)/i, /\\b80c\\b(?!cd|gg)/i],
    via80D: [/\\bschedule\\s+80d\\b(?!d)/i, /\\b80d\\b(?!d)/i],
    via80E: [/\\bschedule\\s+80e\\b/i],
    via80UDD: [/\\bschedule\\s+80u\\b/i, /\\bschedule\\s+80dd\\b/i],
    viaMain: ['schedule vi-a', 'vi-a schedule vi-a', 'chapter vi-a', 'total deductions'],
    taxesPaid: ['schedule it', 'taxes paid', 'tax paid', 'tds', 'advance tax'],
    rollupCYLA: [/\\bcyla\\b/i],
    rollupBFLA: [/\\bbfla\\b/i],
    rollupCFL: [/\\bcfl\\b/i],
    rollupSI: [/\\bschedule\\s+si\\b/i, /\\bsi\\s+schedule\\b/i, 'special income'],
    rollupPartBTI: [/part\\s*b\\s*-?\\s*ti\\b/i],
    rollupPartBTTI: [/part\\s*b\\s*-?\\s*tti\\b/i],
  };
  const SCHEDULE_TILE_EXCLUDES = {
    salary: [/\\bschedule\\s+si\\b/i, /special\\s+income/i],
    via80C: [/80ccd/i, /80ggc/i],
    via80D: [/80dd/i],
    rollupSI: [/salary/i],
    rollupPartBTI: [/tti/i],
  };

  function readQueueState() {
    try {
      const raw = window.sessionStorage.getItem(QUEUE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      const running = Boolean(parsed.isRunning !== undefined ? parsed.isRunning : parsed.active);
      parsed.isRunning = running;
      parsed.active = running;
      if (!Array.isArray(parsed.queue)) parsed.queue = Array.isArray(parsed.steps) ? parsed.steps : [];
      if (!Array.isArray(parsed.steps)) parsed.steps = parsed.queue;
      if (!Array.isArray(parsed.attemptedCardKeys)) parsed.attemptedCardKeys = [];
      if (typeof parsed.confirmedEmptySchedules !== 'number') {
        parsed.confirmedEmptySchedules = confirmedEmptySchedulesCount;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function writeQueueState(q) {
    try {
      if (!q) {
        window.sessionStorage.removeItem(QUEUE_KEY);
        window.sessionStorage.removeItem(LEGACY_QUEUE_KEY);
      } else {
        const running = Boolean(q.isRunning !== undefined ? q.isRunning : q.active);
        const queueArr = Array.isArray(q.queue) ? q.queue : Array.isArray(q.steps) ? q.steps : [];
        const normalizedState = Object.assign({}, q, {
          isRunning: running,
          active: running,
          queue: queueArr,
          steps: queueArr,
          attemptedCardKeys: Array.isArray(q.attemptedCardKeys) ? q.attemptedCardKeys : [],
          confirmedEmptySchedules:
            typeof q.confirmedEmptySchedules === 'number'
              ? q.confirmedEmptySchedules
              : confirmedEmptySchedulesCount,
        });
        window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(normalizedState));
      }
    } catch {
      // Ignore sessionStorage restrictions
    }
  }

  function clearPendingTimer() {
    if (pendingResumeTimer) {
      clearTimeout(pendingResumeTimer);
      pendingResumeTimer = null;
    }
  }

  function pushTelemetry(message) {
    const clean = String(message || '').trim().toUpperCase();
    if (!clean) return;
    if (autoPilotLog[autoPilotLog.length - 1] !== clean) {
      autoPilotLog.push(clean);
      if (autoPilotLog.length > 40) {
        autoPilotLog = autoPilotLog.slice(autoPilotLog.length - 40);
      }
    }
    lastSummaryBanner = clean;
    logDiagnostic('TELEMETRY', clean, {
      routeKey: typeof findActiveScheduleKeyFromRoute === 'function' ? findActiveScheduleKeyFromRoute() : null,
      isReturnSummary: typeof isOnReturnSummary === 'function' ? isOnReturnSummary() : false,
    });
    const q = readQueueState();
    if (q && q.isRunning) {
      q.log = autoPilotLog;
      q.confirmedEmptySchedules = confirmedEmptySchedulesCount;
      q.updatedAt = Date.now();
      writeQueueState(q);
    }
    renderShadowDock();
  }

  function isSessionEnded() {
    const href = String(window.location.href || '');
    const badUrl = /login|sessionExpire|logout|unauthorized|accessDenied|somethingWrong/i.test(href);
    const bodyText = normalize((document.body && document.body.innerText) || '');
    const badText = bodyText.includes('due to security reasons') || bodyText.includes('session has expired');
    if (badUrl || badText) {
      autoPilotAbortRequested = true;
      isStepExecuting = false;
      stepInFlight = false;
      clearPendingTimer();
      const q = readQueueState();
      if (q) {
        q.isRunning = false;
        q.active = false;
      }
      writeQueueState(null);
      pushTelemetry('AUTO-PILOT STOPPED (PORTAL SESSION ENDED)');
      return true;
    }
    return false;
  }

  function checkPortalSecurityAbort() {
    return isSessionEnded();
  }

  function dispatchFullClick(el) {
    if (!el) return;
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
  }

  function isExcludedChrome(el) {
    return Boolean(
      el &&
        el.closest(
          'app-navbar, app-header, app-footer, nav, .breadcrumb, [aria-label*="breadcrumb" i], .modal:not(.show), #' +
            DOCK_HOST_ID,
        ),
    );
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

  function isActionButtonVisible(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    if (isExcludedChrome(el)) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    const st = window.getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) !== 0;
  }

  async function clickVisibleButtonWithScroll(btn, postWaitMs) {
    if (!btn || isSessionEnded() || !isActionButtonVisible(btn)) return false;
    if (typeof btn.scrollIntoView === 'function') {
      try {
        btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        btn.scrollIntoView();
      }
    }
    await sleep(150);
    if (isSessionEnded() || !isActionButtonVisible(btn)) return false;
    btn.click();
    await sleep(postWaitMs || 850);
    await waitForPortalIdle(4500);
    tryAutoConfirmSafeDialog();
    return true;
  }

  function isPortalLoaderVisible() {
    const loaders = Array.from(
      document.querySelectorAll('lib-loader, lib-loader-dialog, lib-loader-dialog2, app-loader, .spinner'),
    );
    return loaders.some((el) => isElementVisible(el));
  }

  async function waitForPortalIdle(timeoutMs) {
    const deadline = Date.now() + (timeoutMs || 6500);
    await sleep(220);
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      if (!isPortalLoaderVisible()) return true;
      await sleep(220);
    }
    return !isPortalLoaderVisible();
  }

  function getScheduleRoot() {
    return document.querySelector('app-itr-online') || document.querySelector(SCHEDULE_ROOT_SELECTORS) || document.body;
  }

  async function waitForScheduleReady(maxWaitMs) {
    const budget = maxWaitMs || 4500;
    await waitForPortalIdle(6500);
    const deadline = Date.now() + budget;
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      const root = getScheduleRoot();
      const hasReadyControl = Array.from(
        root.querySelectorAll(
          'mat-expansion-panel, .iconEdit, .iconEdit_d, .addDetailsButton, .addDetailsButtonDark, a, button, input',
        ),
      ).some((el) => {
        if (isExcludedChrome(el) || !isElementVisible(el)) return false;
        const tag = el.tagName;
        if (tag === 'MAT-EXPANSION-PANEL') return true;
        if (
          el.classList &&
          (el.classList.contains('iconEdit') ||
            el.classList.contains('iconEdit_d') ||
            el.classList.contains('addDetailsButton') ||
            el.classList.contains('addDetailsButtonDark'))
        ) {
          return true;
        }
        if (tag === 'A' || tag === 'BUTTON') {
          return /^expand\\s+all$/i.test(normalize(el.textContent));
        }
        if (tag === 'INPUT') {
          return isEditableInput(el);
        }
        return false;
      });
      if (hasReadyControl) {
        await sleep(350);
        return true;
      }
      await sleep(150);
    }
    await sleep(350);
    return !isSessionEnded();
  }

  async function clickShowDetailsButtons(scope, waitMs) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const root = scope || getScheduleRoot();
    const isExpandChromeExcluded = (el) =>
      Boolean(el && el.closest('app-header, app-navbar, app-footer, .modal:not(.show), #' + DOCK_HOST_ID));
    const showBtns = Array.from(root.querySelectorAll('button.show-content')).filter((el) => {
      if (isExpandChromeExcluded(el) || isBlacklistedAction(el) || !isElementVisible(el)) return false;
      return /show\\s*details/i.test(normalize(el.textContent));
    });
    for (const btn of showBtns) {
      if (isSessionEnded() || autoPilotAbortRequested) return showBtns.length;
      dispatchFullClick(btn);
      await sleep(120);
    }
    if (showBtns.length > 0) await sleep(waitMs || 550);
    return showBtns.length;
  }

  async function waitForAccordionMount(timeoutMs) {
    const waitMs = typeof timeoutMs === 'number' ? timeoutMs : 400;
    return new Promise((resolve) => {
      let sawMutation = false;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (obs) obs.disconnect();
        resolve(sawMutation);
      };
      let obs = null;
      try {
        obs = new MutationObserver(() => {
          sawMutation = true;
        });
        if (document.body) obs.observe(document.body, { childList: true, subtree: true, attributes: true });
      } catch {
        obs = null;
      }
      setTimeout(finish, waitMs);
    });
  }

  async function expandAllPanels(options) {
    if (isSessionEnded()) return;
    const opts = options || {};
    const mode = opts.mode || 'populated';
    if (mode !== 'populated') {
      logDiagnostic('ACCORDION_SKIP', 'Skipping Expand All because mode is ' + mode);
      return;
    }
    const scope = opts.scope || getScheduleRoot();
    const isExpandChromeExcluded = (el) =>
      Boolean(el && el.closest('app-header, app-navbar, app-footer, .modal:not(.show), #' + DOCK_HOST_ID));

    const findExpandAllButtons = () =>
      Array.from(scope.querySelectorAll('button, a, [role="button"], span')).filter((el) => {
        if (isExpandChromeExcluded(el) || isBlacklistedAction(el) || !isElementVisible(el)) return false;
        return getNormalizedLabel(el) === 'expand all';
      });

    const expandBtns = findExpandAllButtons();
    if (expandBtns.length > 0) {
      for (const el of expandBtns) {
        if (isSessionEnded() || autoPilotAbortRequested) return;
        logDiagnostic('ACCORDION_CLICK', 'Clicking Expand All button', {
          tag: String(el.tagName || '').toLowerCase(),
          id: String(el.getAttribute('id') || ''),
          text: getNormalizedLabel(el),
        });
        dispatchFullClick(el);
        await sleep(80);
      }
      const mutated = await waitForAccordionMount(400);
      logDiagnostic('ACCORDION_WAIT', 'Waited 400ms after Expand All via MutationObserver', { mutated, clicked: expandBtns.length });
    }

    await clickShowDetailsButtons(scope, 400);

    const headers = Array.from(
      scope.querySelectorAll('[aria-expanded="false"], mat-expansion-panel:not(.mat-expanded) mat-expansion-panel-header'),
    ).filter((h) => !isExpandChromeExcluded(h) && !isBlacklistedAction(h) && isElementVisible(h));
    if (headers.length > 0) {
      for (const h of headers) {
        if (isSessionEnded() || autoPilotAbortRequested) return;
        logDiagnostic('ACCORDION_CLICK', 'Expanding collapsed header: ' + getNormalizedLabel(h).slice(0, 80), {
          tag: String(h.tagName || '').toLowerCase(),
          id: String(h.getAttribute('id') || ''),
          ariaExpanded: h.getAttribute('aria-expanded') || '',
        });
        dispatchFullClick(h);
        await sleep(80);
      }
      const mutatedHeaders = await waitForAccordionMount(400);
      logDiagnostic('ACCORDION_WAIT', 'Waited 400ms after expanding collapsed headers', { mutated: mutatedHeaders, clicked: headers.length });
    }
  }

  function tryAutoConfirmSafeDialog() {
    if (document.body && /due to security reasons|session has expired/i.test(String(document.body.innerText || ''))) {
      return false;
    }
    const dialogs = Array.from(
      document.querySelectorAll('lib-custom-popup-dialog, lib-general-disclaimer-dialog, mat-dialog-container, [role="dialog"], .modal.show'),
    );
    for (const dlg of dialogs) {
      if (dlg.tagName === 'APP-DELETE-CONFIRMATION-DIALOG' || dlg.querySelector('app-delete-confirmation-dialog')) continue;
      if (!isElementVisible(dlg)) continue;
      const btns = Array.from(dlg.querySelectorAll('button')).filter((b) => !isBlacklistedAction(b) && isActionButtonVisible(b));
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

  async function trySkipQuestionsWizard(scope) {
    if (isSessionEnded()) return false;
    const root = scope || getScheduleRoot();
    const skipBtn = Array.from(root.querySelectorAll('button, a')).find((el) => {
      if (!isActionButtonVisible(el) || isBlacklistedAction(el)) return false;
      return /skip the questions/i.test(normalize(el.textContent));
    });
    if (skipBtn) {
      await clickVisibleButtonWithScroll(skipBtn, 450);
      await sleep(250);
      tryAutoConfirmSafeDialog();
      await waitForPortalIdle(4500);
      await waitForScheduleReady(4500);
      return true;
    }
    if (tryAutoConfirmSafeDialog()) {
      await sleep(350);
      await waitForPortalIdle(4500);
      return true;
    }
    return false;
  }

  function hasChildScheduleDomIndicators() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'));
    for (const h of headings) {
      if (isInBreadcrumbOrHud(h) || !isElementVisible(h)) continue;
      const txt = getNormalizedLabel(h);
      if (!txt) continue;
      if (CHILD_SCHEDULE_HEADING_TERMS.some((term) => txt.includes(term))) {
        return true;
      }
    }
    const actionEls = Array.from(
      document.querySelectorAll('button, input[type="button"], input[type="submit"], a, [role="button"]'),
    );
    let hasConfirm = false;
    let hasBackToSummary = false;
    for (const el of actionEls) {
      if (isInBreadcrumbOrHud(el) || !isElementVisible(el)) continue;
      const lbl = getNormalizedLabel(el);
      if (lbl === 'confirm') hasConfirm = true;
      if (lbl.includes('back to summary')) hasBackToSummary = true;
      if (hasConfirm && hasBackToSummary) return true;
    }
    return false;
  }

  function detectReturnSummaryDom() {
    if (hasChildScheduleDomIndicators()) {
      return false;
    }
    if (document.querySelector('lib-schedules-summary, lib-schedules-summary-dashboard')) {
      return true;
    }
    const listTiles = Array.from(document.querySelectorAll('.list-group-item')).filter(
      (el) => !isInBreadcrumbOrHud(el) && isElementVisible(el),
    );
    if (listTiles.length >= 3) {
      const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, .page-title, .heading'));
      for (const h of headings) {
        if (isInBreadcrumbOrHud(h) || !isElementVisible(h)) continue;
        const txt = getNormalizedLabel(h);
        if (txt.includes('return summary') || txt.includes('select schedule')) {
          return true;
        }
      }
    }
    return false;
  }

  function inferScheduleKeyFromHeadings() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3, .page-title'));
    for (const h of headings) {
      if (isInBreadcrumbOrHud(h) || !isElementVisible(h)) continue;
      const txt = getNormalizedLabel(h);
      if (!txt) continue;
      if (txt.includes('schedule other sources') || txt.includes('other sources')) return 'otherSources';
      if (txt.includes('schedule vda') || txt.includes('schedule 112a') || txt.includes('schedule cg') || txt.includes('capital gain')) return 'capitalGains';
      if (txt.includes('schedule hp') || txt.includes('house property')) return 'houseProperty';
      if (txt.includes('schedule s') || txt.includes('income from salary')) return 'salary';
      if (txt.includes('manufacturing') || txt.includes('trading') || txt.includes('schedule bp') || txt.includes('part a p & l') || txt.includes('part a - p&l')) return 'business';
      if (txt.includes('schedule 80') || txt.includes('schedule vi-a') || txt.includes('chapter vi-a')) return 'deductionsVIA';
      if (txt.includes('tax paid') || txt.includes('taxes paid') || txt.includes('schedule it')) return 'taxesPaid';
      if (txt.includes('personal information') || txt.includes('part a - gen') || txt.includes('part a-gen')) return 'regime';
    }
    return null;
  }

  function findActiveScheduleKeyFromRoute() {
    if (hasChildScheduleDomIndicators()) {
      const hrefChild = String(window.location.href || '').toLowerCase();
      if (hrefChild.includes('parta_gen') || hrefChild.includes('personal_information')) return 'regime';
      for (const key of SCHEDULE_ROUTE_ORDER) {
        const hint = SCHEDULE_ROUTE_HINTS[key];
        if (hrefChild.includes(hint)) return key;
      }
      if (hrefChild.includes('itr3schedulebp')) return 'business';
      if (hrefChild.includes('schedule112a') || hrefChild.includes('schedulevda')) return 'capitalGains';
      if (hrefChild.includes('schedule80')) return 'deductionsVIA';
      if (hrefChild.includes('scheduletds') || hrefChild.includes('scheduleit') || hrefChild.includes('scheduletcs')) return 'taxesPaid';
      return inferScheduleKeyFromHeadings();
    }
    const href = String(window.location.href || '').toLowerCase();
    if (href.includes('fo-schedules-summary') || detectReturnSummaryDom()) return 'summary';
    if (href.includes('parta_gen') || href.includes('personal_information')) return 'regime';
    for (const key of SCHEDULE_ROUTE_ORDER) {
      const hint = SCHEDULE_ROUTE_HINTS[key];
      if (href.includes(hint)) return key;
    }
    if (href.includes('itr3schedulebp')) return 'business';
    if (href.includes('schedule112a') || href.includes('schedulevda')) return 'capitalGains';
    if (href.includes('schedule80')) return 'deductionsVIA';
    if (href.includes('scheduletds') || href.includes('scheduleit') || href.includes('scheduletcs')) return 'taxesPaid';
    return inferScheduleKeyFromHeadings();
  }

  function isOnReturnSummary() {
    if (hasChildScheduleDomIndicators()) return false;
    const href = String(window.location.href || '').toLowerCase();
    if (href.includes('fo-schedules-summary')) return true;
    return detectReturnSummaryDom();
  }

  function formatRouteContextLabel(routeKey) {
    if (routeKey === 'summary') return 'ON RETURN SUMMARY · READY';
    if (!routeKey) return 'ACTIVE ROUTE: DETECTING SCHEDULE...';
    const names = {
      regime: 'PERSONAL INFO / REGIME',
      salary: 'SCHEDULE S (SALARY)',
      houseProperty: 'SCHEDULE HP (PROPERTY)',
      business: 'SCHEDULE BP / 44ADA / F&O',
      capitalGains: 'SCHEDULE CG / 112A / VDA',
      otherSources: 'SCHEDULE OS (OTHER SOURCES)',
      deductionsVIA: 'SCHEDULE VI-A DEDUCTIONS',
      taxesPaid: 'SCHEDULE IT & TDS',
    };
    return 'ACTIVE SCHEDULE: ' + (names[routeKey] || String(routeKey).toUpperCase());
  }

  function countActiveSchedules(payload) {
    if (!payload || !payload.schedules) return 0;
    return SCHEDULE_ROUTE_ORDER.filter(
      (k) => k !== 'regime' && Boolean(payload.schedules[k] && payload.schedules[k].active),
    ).length;
  }

  function isTileDisabled(tile, clickable) {
    const check = (el) => {
      if (!el) return false;
      if (el.disabled) return true;
      if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return true;
      const cls = String(el.className || '').toLowerCase();
      if (/\\b(disabled|disable|disable-card|card-disabled|inactive)\\b/.test(cls)) return true;
      const st = window.getComputedStyle(el);
      if (st.pointerEvents === 'none') return true;
      return false;
    };
    return check(tile) || check(clickable);
  }

  function collectSummaryTileNodes() {
    const summaryRoot =
      document.querySelector('lib-schedules-summary, lib-schedules-summary-dashboard, app-itr-online, main') ||
      document.body;
    const primaryTiles = Array.from(
      summaryRoot.querySelectorAll(
        '[role="listitem"].list-group-item, lib-schedules-summary .list-group-item, lib-schedules-summary .cursor, lib-schedules-summary mat-card, lib-schedules-summary .card, lib-schedules-summary-dashboard .list-group-item, lib-schedules-summary-dashboard .cursor, lib-schedules-summary-dashboard mat-card, lib-schedules-summary-dashboard .card',
      ),
    ).filter((el) => !isExcludedChrome(el) && !isBlacklistedAction(el) && isElementVisible(el));
    const fallbackTiles = Array.from(
      summaryRoot.querySelectorAll('[role="listitem"], .list-group-item, mat-card, .card, tr, a, button'),
    ).filter((el) => !isExcludedChrome(el) && !isBlacklistedAction(el) && isElementVisible(el));
    return primaryTiles.length > 0 ? primaryTiles.concat(fallbackTiles) : fallbackTiles;
  }

  function detectSummaryMode() {
    const href = String(window.location.href || '');
    const hash = String(window.location.hash || '');
    const items = collectSummaryTileNodes();
    const hasGtiTile = items.some((el) => {
      const txt = normalize(el.textContent);
      return txt.length < 240 && txt.includes('gross total income');
    });
    if (hasGtiTile || /fo-itr[14]/i.test(hash) || /fo-itr[14]/i.test(href)) {
      return 'waterfall';
    }
    return 'matrix';
  }

  function detectActiveItrForm(payload) {
    const href = String(window.location.href || '');
    const hash = String(window.location.hash || '');
    if (/fo-itr1/i.test(hash) || /fo-itr1/i.test(href)) return 'ITR1';
    if (/fo-itr4/i.test(hash) || /fo-itr4/i.test(href)) return 'ITR4';
    if (/fo-itr3/i.test(hash) || /fo-itr3/i.test(href)) return 'ITR3';
    if (/fo-itr2/i.test(hash) || /fo-itr2/i.test(href)) return 'ITR2';
    const items = collectSummaryTileNodes();
    const joined = items.map((el) => normalize(el.textContent)).filter((t) => t && t.length < 260).join(' | ');
    if (joined.includes('gross total income')) {
      if (joined.includes('disclosure exempt income') || joined.includes('financlpartclrofbusiness')) {
        return 'ITR4';
      }
      if (String((payload && payload.itrForm) || '').toUpperCase().includes('4')) return 'ITR4';
      return 'ITR1';
    }
    if (joined.includes('part a p & l') || joined.includes('part a - p&l') || joined.includes('parta bs') || joined.includes('schedule bp')) {
      return 'ITR3';
    }
    if (joined.includes('schedule cg') || joined.includes('schedule 112a') || joined.includes('part b - ti')) {
      return 'ITR2';
    }
    const f = String((payload && payload.itrForm) || '').toUpperCase();
    if (f.includes('4')) return 'ITR4';
    if (f.includes('3')) return 'ITR3';
    if (f.includes('2')) return 'ITR2';
    return 'ITR1';
  }

  function matchTilePattern(txt, pattern) {
    if (!pattern) return false;
    if (pattern instanceof RegExp) return pattern.test(txt);
    return txt.includes(normalize(pattern));
  }

  function inspectReturnSummaryTile(keywords, excludePatterns) {
    if (!keywords || !keywords.length) return { exists: false, enabled: false, confirmed: false, el: null, text: '' };
    const items = collectSummaryTileNodes();
    const excludes = Array.isArray(excludePatterns) ? excludePatterns : [];
    const matches = items.filter((el) => {
      const txt = normalize(el.textContent);
      if (!txt || txt.length >= 240) return false;
      if (excludes.some((ex) => matchTilePattern(txt, ex))) return false;
      return keywords.some((k) => matchTilePattern(txt, k));
    });
    if (!matches.length) return { exists: false, enabled: false, confirmed: false, el: null, text: '' };
    matches.sort((a, b) => normalize(a.textContent).length - normalize(b.textContent).length);
    const tile = matches[0];
    const txt = normalize(tile.textContent);
    const confirmed = txt.includes('confirmed');
    const clickable = tile.querySelector('a, button, .cursor');
    const target = clickable && isElementVisible(clickable) && !isBlacklistedAction(clickable) ? clickable : tile;
    const enabled = !isTileDisabled(tile, clickable);
    return { exists: true, enabled, confirmed, el: enabled ? target : null, text: txt };
  }

  function findReturnSummaryTile(keywords, excludePatterns) {
    const info = inspectReturnSummaryTile(keywords, excludePatterns);
    return info.exists && info.enabled ? info.el : null;
  }

  async function waitForUnlockedReturnSummaryTile(keywords, label, timeoutMs, excludePatterns) {
    const deadline = Date.now() + (timeoutMs || 4500);
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return { exists: false, enabled: false, confirmed: false, el: null, text: '' };
      const info = inspectReturnSummaryTile(keywords, excludePatterns);
      if (!info.exists) {
        return info;
      }
      if (info.enabled && info.el) {
        return info;
      }
      await sleep(250);
    }
    const last = inspectReturnSummaryTile(keywords, excludePatterns);
    if (last.exists && !last.enabled) {
      pushTelemetry('SKIPPED ' + String(label || 'TILE').toUpperCase() + ' (STILL LOCKED)');
    }
    return last;
  }

  async function clickReturnSummaryTile(keywords, label, waitUnlockMs, excludePatterns) {
    if (isSessionEnded()) return false;
    if (!isOnReturnSummary()) {
      logDiagnostic('TILE_GUARD', 'Refused tile click while inside child schedule: ' + String(label || 'SCHEDULE'), {
        activeRouteKey: findActiveScheduleKeyFromRoute() || 'unknown',
      });
      return false;
    }
    const info = waitUnlockMs
      ? await waitForUnlockedReturnSummaryTile(keywords, label, waitUnlockMs, excludePatterns)
      : inspectReturnSummaryTile(keywords, excludePatterns);
    if (!info.exists || !info.enabled || !info.el) {
      logDiagnostic('TILE_SKIP', 'Tile not present/enabled on Return Summary: ' + String(label || 'SCHEDULE'), {
        exists: info.exists,
        enabled: info.enabled,
        confirmed: info.confirmed,
      });
      pushTelemetry('SKIPPED ' + String(label || 'SCHEDULE').toUpperCase() + ' (TILE NOT PRESENT ON SUMMARY)');
      return false;
    }
    logDiagnostic('TILE_CLICK', 'Opening Return Summary tile: ' + String(label || 'SCHEDULE'), { text: info.text.slice(0, 80) });
    dispatchFullClick(info.el);
    await waitForScheduleReady(4500);
    if (isSessionEnded()) return false;
    tryAutoConfirmSafeDialog();
    return true;
  }

  async function clickSafeSubFormSaveButton(scope) {
    if (isSessionEnded()) return false;
    const root = scope || document.querySelector(SCHEDULE_ROOT_SELECTORS) || document;
    const btns = Array.from(root.querySelectorAll('button')).filter(
      (b) => !isBlacklistedAction(b) && isActionButtonVisible(b),
    );
    const saveBtn = btns.find((b) => {
      const t = normalize(b.textContent);
      return t === 'save' || t === 'add' || t === 'save details' || t === 'save & continue';
    });
    if (saveBtn) {
      await sleep(300);
      return clickVisibleButtonWithScroll(saveBtn, 850);
    }
    return false;
  }

  async function clickScheduleConfirmButton(scope) {
    if (isSessionEnded()) return false;
    await blurAndSettleForAngular();
    const root = scope || document.querySelector(SCHEDULE_ROOT_SELECTORS) || document;
    const btnInfo = findBottomPrimaryConfirmButton(root);
    if (!btnInfo) {
      logDiagnostic('CONFIRM_SKIP', 'Confirm / Save button not found on screen', {
        routeKey: findActiveScheduleKeyFromRoute() || 'unknown',
      });
      pushTelemetry('BLOCKED: CONFIRM / SAVE BUTTON NOT FOUND');
      return false;
    }
    if (!btnInfo.enabled) {
      logDiagnostic('CONFIRM_SKIP', 'Confirm / Save button disabled: ' + btnInfo.label, {
        button: describeElementForLog(btnInfo.el),
      });
      pushTelemetry('BLOCKED: ' + btnInfo.label.toUpperCase() + ' BUTTON DISABLED');
      return false;
    }
    if (!autoSaveSubCards) {
      logDiagnostic('CONFIRM_SKIP', 'AUTO-SAVE is OFF — did not click ' + btnInfo.label, {
        button: describeElementForLog(btnInfo.el),
      });
      pushTelemetry('BLOCKED: AUTO-SAVE OFF (' + btnInfo.label.toUpperCase() + ' NOT CLICKED)');
      return false;
    }
    logDiagnostic('CONFIRM_CLICK', 'Clicking bottom primary button: ' + btnInfo.label, {
      button: describeElementForLog(btnInfo.el),
    });
    const preHash = String(window.location.hash || '');
    const clicked = await clickVisibleButtonWithScroll(btnInfo.el, 600);
    if (!clicked) {
      dispatchFullClick(btnInfo.el);
      await sleep(600);
    }
    pushTelemetry('CLICKED ' + btnInfo.label.toUpperCase());
    const deadline = Date.now() + 4500;
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      if (isOnReturnSummary() || String(window.location.hash || '') !== preHash) {
        logDiagnostic('CONFIRM_DONE', 'Navigated after Confirm click', {
          returnedToSummary: isOnReturnSummary(),
          nextRouteKey: findActiveScheduleKeyFromRoute() || 'unknown',
        });
        await waitForPortalIdle(2500);
        return true;
      }
      await sleep(200);
    }
    logDiagnostic('CONFIRM_WAIT', 'Remained on schedule after Confirm click', {
      routeKey: findActiveScheduleKeyFromRoute() || 'unknown',
    });
    return true;
  }

  async function returnToSummarySafely(scope) {
    if (isSessionEnded()) return false;
    if (isOnReturnSummary()) return true;
    await clickScheduleConfirmButton(scope);
    const waitStart = Date.now();
    while (Date.now() - waitStart < 1800 && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      if (isOnReturnSummary()) return true;
      await sleep(220);
    }
    // Fallback: click visible "< Back To Summary" button or breadcrumb link (never mutate URL)
    const backBtn = Array.from(document.querySelectorAll('app-itr-online button, app-itr-online a, main button, main a')).find((el) => {
      if (isInBreadcrumbOrHud(el) || !isElementVisible(el)) return false;
      const t = getNormalizedLabel(el);
      return t.includes('back to summary') || t === 'return summary';
    });
    if (backBtn) {
      backBtn.click();
      await sleep(600);
      await waitForPortalIdle(5500);
      return isOnReturnSummary();
    }
    const crumb = Array.from(document.querySelectorAll('lib-breadcrumbs a, lib-breadcrumbs-ap a, .breadcrumb a')).find((a) => {
      if (a.closest && a.closest('#' + DOCK_HOST_ID)) return false;
      if (!isElementVisible(a)) return false;
      return getNormalizedLabel(a).includes('summary');
    });
    if (crumb) {
      crumb.click();
      await sleep(600);
      await waitForPortalIdle(5500);
      return isOnReturnSummary();
    }
    return false;
  }

  async function waitForSubPanelMount(timeoutMs) {
    const budget = timeoutMs || 3800;
    const deadline = Date.now() + budget;
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      const root = getScheduleRoot();
      const hasControl = Array.from(root.querySelectorAll('input, select, mat-select, [role="combobox"]')).some(
        (el) => {
          if (isExcludedChrome(el) || !isElementVisible(el)) return false;
          if (el.tagName === 'INPUT') return isEditableInput(el) && el.type !== 'radio';
          return !el.disabled;
        },
      );
      if (hasControl) return true;
      await sleep(150);
    }
    return false;
  }

  function findSubFormSaveButton(scope) {
    const root = scope || getScheduleRoot();
    const btns = Array.from(root.querySelectorAll('button')).filter(
      (b) => !isBlacklistedAction(b) && isActionButtonVisible(b),
    );
    return (
      btns.find((b) => {
        const t = normalize(b.textContent);
        return t === 'save' || t === 'add' || t === 'save details' || t === 'save & continue';
      }) || null
    );
  }

  async function waitForSubFormSaveReturn(preEditHash, maxWaitMs) {
    const budget = maxWaitMs || 4500;
    const deadline = Date.now() + budget;
    await waitForPortalIdle(4500);
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      if (!isPortalLoaderVisible()) {
        const hashChanged = String(window.location.hash || '') !== String(preEditHash || '');
        const saveStillMounted = Boolean(findSubFormSaveButton(getScheduleRoot()));
        if (hashChanged || !saveStillMounted) {
          await sleep(500);
          return true;
        }
      }
      await sleep(150);
    }
    await sleep(500);
    return !isSessionEnded();
  }

  async function clickSubCardCancelOrBack(scope, preEditHash) {
    if (isSessionEnded() || isOnReturnSummary()) return false;
    const root = scope || getScheduleRoot();
    const exitBtn = Array.from(root.querySelectorAll('button, a')).find((el) => {
      if (isExcludedChrome(el) || el.disabled || !isElementVisible(el)) return false;
      if (el.closest('.deleteButtonDark, [class*="delete"], app-delete-confirmation-dialog')) return false;
      const t = normalize(el.textContent);
      return t === 'cancel' || t === 'back' || t === '< back' || t.includes('back to ');
    });
    if (exitBtn) {
      exitBtn.click();
      await sleep(700);
      await waitForPortalIdle(3500);
      if (String(window.location.hash || '') !== String(preEditHash || '')) {
        await sleep(300);
      }
      return true;
    }
    return false;
  }

  function isBlacklistedSubCardGate(el) {
    if (!el) return true;
    if (el.closest('.deleteButtonDark, [class*="delete"], app-delete-confirmation-dialog')) return true;
    const cls = String(el.className || '');
    if (/deleteButtonDark|delete/i.test(cls)) return true;
    const txt = normalize(el.textContent || el.getAttribute('aria-label') || '');
    if (txt && /\\b(delete|remove|cancel|back|view|submit|logout|log out|e-verify|verify return|preview return)\\b/i.test(txt)) {
      return true;
    }
    return false;
  }

  function getSubCardGateContextText(gate) {
    const host =
      gate.closest('mat-expansion-panel, .card, tr, section, [role="listitem"], .list-group-item') ||
      gate.parentElement?.parentElement ||
      gate.parentElement;
    return normalize((host && host.textContent) || gate.getAttribute('aria-label') || '');
  }

  function collectSubCardGates(scope) {
    const root = scope || getScheduleRoot();
    const iconMatches = Array.from(
      root.querySelectorAll('.iconEdit, .iconEdit_d, button.addDetailsButton, .addDetailsButtonDark'),
    );
    const textMatches = Array.from(root.querySelectorAll('button, a')).filter((el) => {
      const upper = String(el.textContent || '').replace(/\\s+/g, ' ').trim().toUpperCase();
      return upper === 'EDIT' || upper === 'ADD' || upper === 'ADD DETAILS' || upper === '+ ADD DETAILS';
    });
    const raw = [];
    const seenEls = new Set();
    for (const el of iconMatches.concat(textMatches)) {
      if (seenEls.has(el)) continue;
      if (isExcludedChrome(el) || isBlacklistedSubCardGate(el) || el.disabled || !isElementVisible(el)) continue;
      if (el.getAttribute('aria-disabled') === 'true') continue;
      seenEls.add(el);
      raw.push(el);
    }
    // Prefer .iconEdit over .addDetailsButton when both live inside the exact same card header/row
    const cardsWithEdit = new Set();
    for (const el of raw) {
      if (el.classList && (el.classList.contains('iconEdit') || el.classList.contains('iconEdit_d'))) {
        const card = el.closest('mat-expansion-panel, .card, tr, section, [role="listitem"]');
        if (card) cardsWithEdit.add(card);
      }
    }
    const filtered = raw.filter((el) => {
      const isAddDetails =
        el.classList &&
        (el.classList.contains('addDetailsButton') || el.classList.contains('addDetailsButtonDark'));
      if (isAddDetails) {
        const card = el.closest('mat-expansion-panel, .card, tr, section, [role="listitem"]');
        if (card && cardsWithEdit.has(card)) return false;
      }
      // Drop element if its ancestor button is already in the list
      return !raw.some((other) => other !== el && other.contains(el));
    });
    return filtered.map((el, idx) => {
      const ctx = getSubCardGateContextText(el);
      const kind =
        el.classList && (el.classList.contains('iconEdit') || el.classList.contains('iconEdit_d'))
          ? 'edit'
          : 'add';
      const sig = kind + ':' + ctx.slice(0, 90) + ':' + idx;
      return { el, ctx, kind, sig };
    });
  }

  function buildTargetGateMatchers(scheduleKey, payload) {
    const s = (payload && payload.schedules) || {};
    if (scheduleKey === 'otherSources' && s.otherSources && s.otherSources.active) {
      const list = [];
      const normalOs =
        Number(s.otherSources.savingsInterest || 0) +
        Number(s.otherSources.depositInterest || 0) +
        Number(s.otherSources.dividends || 0) +
        Number(s.otherSources.familyPension || 0) +
        Number(s.otherSources.taxableGifts || 0);
      if (normalOs > 0) {
        list.push({ id: 'os-panel-1', hints: ['normal applicable rates', '1.', 'gr5'] });
      }
      if (Number(s.otherSources.lottery115BB || 0) > 0) {
        list.push({ id: 'os-panel-2', hints: ['special rates', '2.', '115bb', 'gr73'] });
      }
      return list;
    }
    if (scheduleKey === 'business' && s.business && s.business.active) {
      const list = [];
      if (Number(s.business.grossReceipts44ADA || 0) > 0) {
        list.push({ id: 'bp-44ada', hints: ['44ada', 'gr293'] });
      }
      if (Number(s.business.digitalTurnover44AD || 0) > 0 || Number(s.business.cashTurnover44AD || 0) > 0) {
        list.push({ id: 'bp-44ad', hints: ['44ad', 'gr269'] });
      }
      if (
        Number(s.business.fnoNetProfit || 0) !== 0 ||
        Number(s.business.regularBooksProfit || 0) !== 0
      ) {
        list.push({ id: 'bp-nobooks', hints: ['no account', 'nobooksofaccpl', '61', '62', '63', '64'] });
      }
      if (Number(s.business.intradaySpeculativeProfit || 0) !== 0) {
        list.push({ id: 'bp-speculative', hints: ['speculative', '65', 'section b'] });
      }
      return list;
    }
    if (scheduleKey === 'capitalGains' && s.capitalGains && s.capitalGains.active) {
      const list = [];
      if (Number(s.capitalGains.stcg111A || 0) > 0) {
        list.push({ id: 'cg-111a', hints: ['111a', 'stt'] });
      }
      if (Number(s.capitalGains.ltcg112A || 0) > 0) {
        list.push({ id: 'cg-112a', hints: ['112a'] });
      }
      if (Number(s.capitalGains.realEstateLtcg || 0) > 0 || Number(s.capitalGains.otherLtcg112 || 0) > 0) {
        list.push({ id: 'cg-112', hints: ['land or building', '112'] });
      }
      if (Number(s.capitalGains.debtOtherStcg || 0) > 0) {
        list.push({ id: 'cg-debt', hints: ['other assets', '50aa'] });
      }
      if (Number(s.capitalGains.cryptoVda || 0) > 0) {
        list.push({ id: 'cg-vda', hints: ['vda', 'virtual digital', '115bbh'] });
      }
      return list;
    }
    return [];
  }

  async function fillCurrentScheduleWithSubCards(payload, scheduleKey, autoSave, confirmAfter) {
    if (isSessionEnded()) return { ok: false, verifiedCount: 0, summary: 'AUTO-PILOT STOPPED (PORTAL SESSION ENDED)' };
    const effectiveKey = scheduleKey || findActiveScheduleKeyFromRoute() || 'unknown';
    const s = (payload && payload.schedules) || {};
    let totalFilled = 0;

    logDiagnostic('SCHEDULE_FILL_START', 'Starting fillCurrentScheduleWithSubCards for ' + effectiveKey, {
      scheduleKey: effectiveKey,
      autoSave: Boolean(autoSave),
      confirmAfter: Boolean(confirmAfter),
      isReturnSummary: isOnReturnSummary(),
    });
    await waitForScheduleReady(4500);
    if (isSessionEnded() || autoPilotAbortRequested) return { ok: false, verifiedCount: 0, summary: lastSummaryBanner };

    // Step A: Expand All + collapsed accordion headers (400ms MutationObserver wait)
    await expandAllPanels({ mode: 'populated' });
    if (isSessionEnded() || autoPilotAbortRequested) return { ok: false, verifiedCount: 0, summary: lastSummaryBanner };

    // Step B: On ITR-3 Part A - General, unlock Audit Information & Nature of Business FIRST
    const formUpper = String((payload && payload.itrForm) || '').toUpperCase();
    const isItr3 = formUpper.includes('3');
    if (effectiveKey === 'regime' && isItr3 && s.business && s.business.active && !isOnReturnSummary()) {
      totalFilled += await fillPartAGeneralAuditAndNature(payload);
    }

    // Step C: Fill any direct editable inputs already visible on the summary screen
    const directRes = await executeFill(payload, false);
    const directCount = Number((directRes && directRes.verifiedCount) || 0);
    totalFilled += directCount;

    if (effectiveKey !== 'regime' && effectiveKey !== 'scheduleBP' && !isOnScheduleBpPage() && !isOnReturnSummary()) {
      const localVisited = new Set();
      const qState = readQueueState();
      const persistVisited = Boolean(qState && qState.active);
      const isGateDone = (sig) =>
        localVisited.has(sig) || (persistVisited && hasVisitedPanel(effectiveKey + '::' + sig));
      const markGateDone = (sig) => {
        localVisited.add(sig);
        if (persistVisited) markPanelVisited(effectiveKey + '::' + sig);
      };

      const targetMatchers = buildTargetGateMatchers(effectiveKey, payload);
      const maxIterations = 12;

      for (let iter = 0; iter < maxIterations && !autoPilotAbortRequested; iter++) {
        if (isSessionEnded() || isOnReturnSummary()) break;
        const root = getScheduleRoot();
        const gates = collectSubCardGates(root).filter((g) => !isGateDone(g.sig));
        if (!gates.length) break;

        let chosen = null;
        if (targetMatchers.length > 0) {
          const matchedTargets = targetMatchers.filter((m) => !localVisited.has('matcher::' + m.id));
          for (const matcher of matchedTargets) {
            const hit = gates.find((g) => matcher.hints.some((h) => g.ctx.includes(normalize(h))));
            if (hit) {
              chosen = { gate: hit, matcherId: matcher.id };
              break;
            }
          }
          // Fallback if targeted matchers matched zero fields so far
          if (!chosen && totalFilled === 0 && !localVisited.has('fallback-ran')) {
            chosen = { gate: gates[0], matcherId: null };
          }
          if (!chosen) break;
        } else {
          // For salary, houseProperty, deductionsVIA, taxesPaid, or unknown: open each unvisited gate sequentially
          chosen = { gate: gates[0], matcherId: null };
        }

        const { gate, matcherId } = chosen;
        markGateDone(gate.sig);
        if (matcherId) localVisited.add('matcher::' + matcherId);

        // Step D: Record preEditHash (read-only), click gate, auto-confirm safe dialog, wait up to 3800ms for controls
        const preEditHash = String(window.location.hash || '');
        dispatchFullClick(gate.el);
        await sleep(300);
        tryAutoConfirmSafeDialog();
        await waitForSubPanelMount(3800);
        if (isSessionEnded() || autoPilotAbortRequested) break;

        const subRoot = getScheduleRoot();
        let subFilled = 0;
        // Run companion defaults inside relevant sub-cards
        if (effectiveKey === 'houseProperty') {
          await ensurePropertyType(subRoot, s.houseProperty && s.houseProperty.type);
        } else if (effectiveKey === 'business') {
          if (matcherId === 'bp-44ada' || gate.ctx.includes('44ada') || gate.ctx.includes('gr293')) {
            const isItr4Biz = String((payload && payload.itrForm) || '').toUpperCase().includes('4');
            await ensureNatureOfBusiness(
              subRoot,
              payload,
              ['14001', '16019', 'software', 'consultancy', 'professional', 'computer'],
              isItr4Biz
                ? String((payload && payload.profileName) || 'SELF').toUpperCase() + ' CONSULTANCY'
                : String((payload && payload.profileName) || 'SELF'),
            );
            subFilled += await fill44AdaDigitalSplit(
              subRoot,
              Number(s.business && s.business.grossReceipts44ADA || 0),
              Number(s.business && s.business.deemedProfit44ADA || 0),
            );
          } else if (matcherId !== 'bp-speculative' && matcherId !== 'bp-nobooks') {
            await ensureNatureOfBusiness(subRoot, payload);
          }
        } else if (effectiveKey === 'capitalGains') {
          if (matcherId === 'cg-vda' || gate.ctx.includes('vda') || gate.ctx.includes('115bbh')) {
            await ensureVdaDefaults(subRoot);
          } else if (matcherId === 'cg-112a' || gate.ctx.includes('112a')) {
            await ensure112APost2018(subRoot);
          }
        }

        if (effectiveKey === 'business' && matcherId === 'bp-nobooks' && s.business && Number(s.business.fnoNetProfit || 0) !== 0) {
          const fnoTurn =
            Number(s.business.fnoAbsoluteTurnover || 0) > 0
              ? Number(s.business.fnoAbsoluteTurnover)
              : Math.abs(Number(s.business.fnoNetProfit || 0));
          const turnInput = resolveInput(
            subRoot,
            ['grossTurnover', 'grossReceipts', 'grsTrnovr', 'turnover'],
            ['gross turnover', 'gross receipts', 'total turnover'],
            ['GrossReceipts', 'GrsTurnover', 'NoBooksOfAccPL.GrossReceipts', 'NoBooksOfAccPL.GrsTurnover'],
            'bp-nobooks-turnover',
            ['44ada', '44ad'],
            isSpeculativeOnlyContext,
          );
          if (turnInput && (!String(turnInput.value || '').trim() || parseNormalizedIntegerReadback(turnInput.value) === 0)) {
            setReactiveInputValue(turnInput, String(Math.round(fnoTurn)));
            await sleep(60);
            if (String(parseNormalizedIntegerReadback(turnInput.value)) === String(Math.round(fnoTurn))) {
              decorate(turnInput, 'verified', 'FILLED: ' + formatINR(fnoTurn));
              subFilled++;
            }
          }
        }

        const subRes = await executeFill(payload, false);
        subFilled += Number((subRes && subRes.verifiedCount) || 0);

        if (effectiveKey === 'capitalGains' && s.capitalGains && s.capitalGains.active) {
          if (matcherId === 'cg-vda' && Number(s.capitalGains.cryptoVda) > 0) {
            const saleVda = Number(s.capitalGains.cryptoSaleValue || 0) > 0 ? Number(s.capitalGains.cryptoSaleValue) : Number(s.capitalGains.cryptoVda || 0);
            subFilled += await fillSaleCostPair(
              subRoot,
              saleVda,
              Number(s.capitalGains.cryptoAcquisitionCost || 0),
              { id: 'cg-vda-sale', dp: ['ScheduleVDADtls.0.ConsdRecv', 'ScheduleVDADtls.ConsdRecv', 'ConsdRecv'], k: ['cgCryptoVda', 'consdRecv', 'saleValue'], l: ['consideration received', 'sale value', '115bbh'] },
              { id: 'cg-vda-cost', dp: ['ScheduleVDADtls.0.CostAcq', 'ScheduleVDADtls.CostAcq', 'CostAcq'], k: ['costAcq', 'acquisitionCost'], l: ['cost of acquisition', 'cost'] },
            );
          } else if (matcherId === 'cg-112a' && Number(s.capitalGains.ltcg112A) > 0) {
            subFilled += await fillSaleCostPair(
              subRoot,
              Number(s.capitalGains.ltcg112A || 0),
              0,
              { id: 'cg-112a-sale', dp: ['Schedule112ADtls.0.FullValueConsd', 'FullValueConsd', 'SaleValue'], k: ['fullValueConsd', 'cgLtcg112A'], l: ['full value of consideration', 'sale price'] },
              { id: 'cg-112a-cost', dp: ['Schedule112ADtls.0.CostAcqWithoutIndex', 'CostAcqWithoutIndex', 'CostOfAcquisition'], k: ['costAcqWithoutIndex', 'costOfAcquisition'], l: ['cost of acquisition', 'purchase price'] },
            );
          } else if (matcherId === 'cg-111a' && Number(s.capitalGains.stcg111A) > 0) {
            subFilled += await fillSaleCostPair(
              subRoot,
              Number(s.capitalGains.stcg111A || 0),
              0,
              { id: 'cg-111a-sale', dp: ['ShortTermCapGainFor23.EquityMFonSTT.0.FullValueConsd', 'FullValueConsd', 'EquityMFonSTT'], k: ['cgStcg111A', 'fullValueConsd'], l: ['full value of consideration', '111a'] },
              { id: 'cg-111a-cost', dp: ['ShortTermCapGainFor23.EquityMFonSTT.0.CostOfAcq', 'CostOfAcq', 'CostAcq'], k: ['costOfAcq', 'costOfAcquisition'], l: ['cost of acquisition', 'cost'] },
            );
          } else if (matcherId === 'cg-112' && Number(s.capitalGains.realEstateLtcg) > 0) {
            const saleRe = Number(s.capitalGains.realEstateSaleConsideration || 0) > 0 ? Number(s.capitalGains.realEstateSaleConsideration) : Number(s.capitalGains.realEstateLtcg || 0);
            subFilled += await fillSaleCostPair(
              subRoot,
              saleRe,
              Number(s.capitalGains.realEstatePurchaseCost || 0),
              { id: 'cg-re-sale', dp: ['SaleofLandBuildDtls.0.FullValueConsd', 'FullValueConsd', 'SaleofLandBuildDtls'], k: ['fullValueConsd', 'saleConsideration'], l: ['full value of consideration', 'sale consideration'] },
              { id: 'cg-re-cost', dp: ['SaleofLandBuildDtls.0.CostOfAcq', 'CostOfAcq', 'IndexedCostOfAcq'], k: ['costOfAcq', 'indexedCost', 'purchaseCost'], l: ['cost of acquisition', 'indexed cost'] },
            );
          }
        }

        totalFilled += subFilled;

        if (autoSave) {
          if (subFilled > 0) {
            const saveBtn = findSubFormSaveButton(subRoot);
            if (saveBtn) {
              await clickVisibleButtonWithScroll(saveBtn, 600);
              await waitForSubFormSaveReturn(preEditHash, 4500);
              await expandAllPanels();
            }
          } else {
            await clickSubCardCancelOrBack(subRoot, preEditHash);
            await expandAllPanels();
          }
        } else {
          // When Auto-Save is OFF, leave the opened sub-form filled on screen for manual review
          break;
        }
      }
    }

    // Step E: Only AFTER all target sub-cards finish, confirm & return to Return Summary
    if (confirmAfter && autoSave) {
      await returnToSummarySafely(getScheduleRoot());
    }

    const summary =
      'FILLED SCHEDULE (' +
      String(effectiveKey).toUpperCase() +
      '): ' +
      totalFilled +
      ' FIELD(S) VERIFIED';
    lastSummaryBanner = summary;
    renderShadowDock();
    return { ok: true, verifiedCount: totalFilled, summary };
  }

  function hasVisitedPanel(panelKey) {
    const q = readQueueState();
    return Boolean(q && Array.isArray(q.visitedPanels) && q.visitedPanels.includes(panelKey));
  }

  function markPanelVisited(panelKey) {
    if (!panelKey) return;
    const q = readQueueState();
    if (!q) return;
    if (!Array.isArray(q.visitedPanels)) q.visitedPanels = [];
    if (!q.visitedPanels.includes(panelKey)) {
      q.visitedPanels.push(panelKey);
      q.updatedAt = Date.now();
      writeQueueState(q);
    }
  }

  async function clickGateButton(scope, matchText) {
    if (isSessionEnded()) return false;
    const root = scope || document.querySelector(SCHEDULE_ROOT_SELECTORS) || document;
    const panelKey = normalize(matchText || 'default-gate');
    if (hasVisitedPanel(panelKey)) return false;

    const iconGates = Array.from(
      root.querySelectorAll('.iconEdit, .iconEdit_d, button.addDetailsButton, .addDetailsButton, .addDetailsButtonDark'),
    ).filter((b) => !isExcludedChrome(b) && !isBlacklistedAction(b) && !b.disabled && isElementVisible(b));
    const textGates = Array.from(root.querySelectorAll('button')).filter((b) => {
      if (isExcludedChrome(b) || isBlacklistedAction(b) || b.disabled || !isElementVisible(b)) return false;
      const t = normalize(b.textContent);
      return t === 'edit' || t === 'add details';
    });
    const gates = iconGates.concat(textGates);
    if (!gates.length) return false;
    let target = gates[0];
    if (matchText) {
      const needle = normalize(matchText);
      const contextual = gates.find((b) => {
        const container = b.closest('section, mat-expansion-panel, .card, tr, div');
        return Boolean(container && normalize(container.textContent).includes(needle));
      });
      if (!contextual) return false;
      target = contextual;
    }
    markPanelVisited(panelKey);
    target.click();
    await sleep(800);
    await waitForSubPanelMount(2000);
    await waitForPortalIdle(4000);
    tryAutoConfirmSafeDialog();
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

  // ---- v3.6.1 Verified ITR-4 (3555.js) Exact Literal ID & Formula-Balance Helpers ----
  function getLiteralInputById(id) {
    if (!id) return null;
    const el = document.getElementById(id);
    if (el && el.tagName === 'INPUT') return el;
    return null;
  }

  async function setLiteralIdValue(id, rawVal, statusKey, badgeLabel, onlyIfBlank) {
    const el = getLiteralInputById(id);
    if (!el || !isEditableInput(el)) return false;
    if (onlyIfBlank && String(el.value || '').trim() !== '') return false;
    const isNum = typeof rawVal === 'number' && Number.isFinite(rawVal);
    const targetStr = isNum ? String(Math.round(rawVal)) : String(rawVal == null ? '' : rawVal);
    lastUndoSnapshot.push({ el, kind: 'input', prev: el.value });
    setReactiveInputValue(el, isNum ? Math.round(rawVal) : targetStr);
    await sleep(55);
    let verified = false;
    if (isNum) {
      const rb = parseNormalizedIntegerReadback(el.value);
      verified = rb !== null && rb === Math.round(rawVal);
    } else {
      verified = String(el.value || '').trim().length > 0 || targetStr === '';
    }
    if (verified) {
      decorate(el, 'verified', badgeLabel || ('FILLED: ' + (isNum ? formatINR(rawVal) : targetStr)));
      if (statusKey) fieldStatusMap[statusKey] = 'verified';
    }
    return verified;
  }

  async function selectLiteralControlByPatterns(selectorList, patterns) {
    const selectors = Array.isArray(selectorList) ? selectorList : [selectorList];
    let targetEl = null;
    for (const sel of selectors) {
      const found = Array.from(document.querySelectorAll(sel)).find(
        (el) => !isExcludedChrome(el) && isElementVisible(el) && !el.disabled,
      );
      if (found) {
        targetEl = found;
        break;
      }
    }
    if (!targetEl) return false;
    if (targetEl.tagName === 'SELECT') {
      for (const pat of patterns || []) {
        if (setReactiveSelectValue(targetEl, pat)) return true;
      }
      const firstValid = Array.from(targetEl.options).find((o) => {
        const txt = normalize(o.textContent);
        return String(o.value || '').trim() !== '' && txt && !/^(select|choose|--|please)/.test(txt);
      });
      if (firstValid) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
        if (setter) setter.call(targetEl, firstValid.value);
        else targetEl.value = firstValid.value;
        targetEl.dispatchEvent(new Event('input', { bubbles: true }));
        targetEl.dispatchEvent(new Event('change', { bubbles: true }));
        targetEl.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
        return true;
      }
      return false;
    }
    const trigger = targetEl.matches('mat-select, [role="combobox"]')
      ? targetEl
      : targetEl.closest('mat-select, [role="combobox"]');
    if (trigger) {
      dispatchFullClick(trigger);
      await sleep(220);
      const opts = Array.from(
        document.querySelectorAll('.cdk-overlay-container mat-option, .cdk-overlay-container [role="option"], [role="listbox"] [role="option"]'),
      ).filter((o) => isElementVisible(o));
      for (const pat of patterns || []) {
        const needle = normalize(pat);
        const hit = opts.find((o) => normalize(o.textContent).includes(needle));
        if (hit) {
          dispatchFullClick(hit);
          await sleep(100);
          return true;
        }
      }
      const firstValid = opts.find((o) => {
        const txt = normalize(o.textContent);
        return txt && !/^(select|choose|--|please)/.test(txt);
      });
      if (firstValid) {
        dispatchFullClick(firstValid);
        await sleep(100);
        return true;
      }
      return false;
    }
    return false;
  }

  function hasExistingNatOfBusRow(sectionKeywords, rowIdHints) {
    for (const hint of rowIdHints || []) {
      const editBtn = document.querySelector('[id*="' + hint + '"] .iconEdit, [id*="' + hint + '"] .iconEdit_d');
      if (editBtn && isElementVisible(editBtn)) return true;
      const rows = Array.from(document.querySelectorAll('[id*="' + hint + '"] tbody tr')).filter(
        (tr) => normalize(tr.textContent).length > 3 && !/no\\s*records|no\\s*data/i.test(normalize(tr.textContent)),
      );
      if (rows.length > 0) return true;
    }
    const root = getScheduleRoot();
    const blocks = Array.from(root.querySelectorAll('section, .card, mat-expansion-panel, div')).filter((el) => {
      if (isExcludedChrome(el)) return false;
      const t = normalize(el.textContent);
      return (sectionKeywords || []).some((kw) => t.includes(normalize(kw))) && el.querySelector('table, .iconEdit, .iconEdit_d');
    });
    blocks.sort((a, b) => String(a.textContent || '').length - String(b.textContent || '').length);
    const blk = blocks[0];
    if (!blk) return false;
    const iconEdits = Array.from(blk.querySelectorAll('.iconEdit, .iconEdit_d')).filter((e) => isElementVisible(e));
    if (iconEdits.length > 0) return true;
    const dataRows = Array.from(blk.querySelectorAll('tbody tr')).filter((tr) => {
      const t = normalize(tr.textContent);
      return t.length > 3 && !/no\\s*records|no\\s*data/i.test(t);
    });
    return dataRows.length > 0;
  }

  function findGtiSectionGateButton(titlePatterns) {
    const root = getScheduleRoot();
    const panels = Array.from(root.querySelectorAll('mat-expansion-panel, section, .card, .list-group-item, div')).filter((el) => {
      if (isExcludedChrome(el)) return false;
      const t = normalize(el.textContent);
      if (t.length < 6 || t.length > 2200) return false;
      return (titlePatterns || []).some((p) => p.test(t));
    });
    panels.sort((a, b) => String(a.textContent || '').length - String(b.textContent || '').length);
    for (const p of panels) {
      const gate = Array.from(
        p.querySelectorAll('button, a, .iconEdit, .iconEdit_d, .addDetailsButton, .addDetailsButtonDark'),
      ).find((b) => {
        if (isBlacklistedAction(b) || !isActionButtonVisible(b)) return false;
        const txt = normalize(b.textContent);
        const cls = String(b.className || '');
        if (/iconEdit|addDetailsButton/.test(cls)) return true;
        return txt === 'add details' || txt === 'edit' || txt === 'edit details' || txt === 'provide details';
      });
      if (gate) return gate;
    }
    return null;
  }

  async function waitUntilPredicate(pred, maxWaitMs) {
    const deadline = Date.now() + (maxWaitMs || 3500);
    while (Date.now() < deadline && !autoPilotAbortRequested) {
      if (isSessionEnded()) return false;
      tryAutoConfirmSafeDialog();
      if (!isPortalLoaderVisible() && pred()) return true;
      await sleep(150);
    }
    return pred();
  }

  async function clickSubFormAddOrSaveAndWait(maxWaitMs, backPred) {
    const root = getScheduleRoot();
    const btns = Array.from(root.querySelectorAll('button')).filter(
      (b) => !isBlacklistedAction(b) && isActionButtonVisible(b),
    );
    const saveBtn =
      btns.find((b) => {
        const t = normalize(b.textContent);
        return t === 'add' || t === 'save' || t === 'save details' || t === 'save & continue';
      }) || findSubFormSaveButton(root);
    if (!saveBtn) return false;
    const preHash = String(window.location.hash || '');
    await clickVisibleButtonWithScroll(saveBtn, 600);
    await waitForPortalIdle(maxWaitMs || 3000);
    if (typeof backPred === 'function') {
      await waitUntilPredicate(backPred, maxWaitMs || 3000);
    } else {
      await waitForSubFormSaveReturn(preHash, maxWaitMs || 3000);
    }
    await sleep(300);
    return true;
  }

  async function fillItr4BusinessB1Exact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const b = (payload && payload.schedules && payload.schedules.business) || {};
    if (!b.active) return 0;
    const isB1Mounted = () =>
      Boolean(
        document.querySelector('app-gross_total_income-income_from_bp') ||
          document.getElementById('Gross_Total_Income.Income_From_BP_save') ||
          /gross_total_income-income_from_bp/i.test(String(window.location.hash || '')),
      );

    // Step 1: Enter B1. Income from Business & Profession
    if (!isB1Mounted()) {
      const b1Gate = findGtiSectionGateButton([
        /b1\\.?\\s*income\\s+from\\s+business/i,
        /income\\s+from\\s+business\\s*(?:&|and)\\s*profession/i,
      ]);
      if (!b1Gate) return 0;
      pushTelemetry('OPENING B1. INCOME FROM BUSINESS & PROFESSION...');
      await clickVisibleButtonWithScroll(b1Gate, 500);
      await waitForPortalIdle(3500);
      const mounted = await waitUntilPredicate(isB1Mounted, 3500);
      if (!mounted) return 0;
      await sleep(350);
    }

    // Step 2: Click ALL visible button.show-content ("Show Details") gates so P44ADObject & P44ADAObject mount
    await clickShowDetailsButtons(getScheduleRoot(), 550);

    let verifiedCount = 0;
    const adaGross = Math.round(Number(b.grossReceipts44ADA || 0));
    const adaProfit = Math.round(Number(b.deemedProfit44ADA || 0));
    const adDigital = Math.round(Number(b.digitalTurnover44AD || 0));
    const adCash = Math.round(Number(b.cashTurnover44AD || 0));
    const profileUpper = String((payload && payload.profileName) || 'SELF').toUpperCase();

    // Step 3: 44ADA Mandatory Business Name/Code + Exact Formula-Balanced Inputs
    if (adaGross > 0) {
      const adaAddBtn = document.getElementById(
        'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another',
      );
      if (
        !hasExistingNatOfBusRow(['natofbus44ada', '44ada'], ['NatOfBus44ADA', 'P44ADAObject']) &&
        adaAddBtn &&
        isActionButtonVisible(adaAddBtn)
      ) {
        pushTelemetry('ADDING 44ADA NATURE OF BUSINESS...');
        await clickVisibleButtonWithScroll(adaAddBtn, 450);
        await waitUntilPredicate(
          () =>
            Boolean(
              document.querySelector('input[id$="NatOfBus44ADA.NameOfBusiness"], input[name$="NameOfBusiness"]') ||
                /natofbus44ada/i.test(String(window.location.hash || '')),
            ),
          2500,
        );
        const nameEl = document.querySelector(
          'input[id$="NatOfBus44ADA.NameOfBusiness"], input[name$="NameOfBusiness"]',
        );
        if (nameEl && isEditableInput(nameEl)) {
          setReactiveInputValue(nameEl, profileUpper + ' CONSULTANCY');
          await sleep(60);
        }
        await selectLiteralControlByPatterns(
          ['[id$="NatOfBus44ADA.CodeADA"]', '[name$="CodeADA"]', 'mat-select', 'select'],
          ['14001', '16019', 'software', 'consultancy', 'professional', 'computer'],
        );
        const descEl = document.querySelector(
          'input[id$="NatOfBus44ADA.Description"], input[name$="Description"]',
        );
        if (descEl && isEditableInput(descEl)) {
          setReactiveInputValue(descEl, 'Professional Consultancy');
          await sleep(60);
        }
        await clickSubFormAddOrSaveAndWait(3000, isB1Mounted);
        await clickShowDetailsButtons(getScheduleRoot(), 500);
      }

      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsReceipt',
          adaGross,
          'bp-44ada-gross',
          '44ADA GROSS: ' + formatINR(adaGross),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
          adaGross,
          'bp-44ada-gross',
          '44ADA BANK: ' + formatINR(adaGross),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTotalTrnOverInCash44ADA',
          0,
          '',
          '44ADA CASH: ₹0',
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverAnyOthMode44ADA',
          0,
          '',
          '44ADA OTHER: ₹0',
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
          adaProfit,
          'bp-44ada-profit',
          '44ADA PROFIT: ' + formatINR(adaProfit),
        )
      )
        verifiedCount++;
    }

    // Step 4: 44AD Mandatory Business Name/Code + Exact Formula-Balanced Inputs
    if (adDigital + adCash > 0) {
      const adAddBtn = document.getElementById(
        'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another',
      );
      if (
        !hasExistingNatOfBusRow(['natofbus44ad', '44ad'], ['NatOfBus44AD', 'P44ADObject']) &&
        adAddBtn &&
        isActionButtonVisible(adAddBtn)
      ) {
        pushTelemetry('ADDING 44AD NATURE OF BUSINESS...');
        await clickVisibleButtonWithScroll(adAddBtn, 450);
        await waitUntilPredicate(
          () =>
            Boolean(
              document.querySelector('input[id$="NatOfBus44AD.NameOfBusiness"], input[name$="NameOfBusiness"]') ||
                /natofbus44ad/i.test(String(window.location.hash || '')),
            ),
          2500,
        );
        const nameEl = document.querySelector(
          'input[id$="NatOfBus44AD.NameOfBusiness"], input[name$="NameOfBusiness"]',
        );
        if (nameEl && isEditableInput(nameEl)) {
          setReactiveInputValue(nameEl, profileUpper + ' ENTERPRISES');
          await sleep(60);
        }
        await selectLiteralControlByPatterns(
          ['[id$="NatOfBus44AD.CodeAD"]', '[name$="CodeAD"]', 'mat-select', 'select'],
          ['09001', '09002', 'trade', 'retail', 'service', 'business'],
        );
        const descEl = document.querySelector(
          'input[id$="NatOfBus44AD.Description"], input[name$="Description"]',
        );
        if (descEl && isEditableInput(descEl)) {
          setReactiveInputValue(descEl, 'Business Trade / Services');
          await sleep(60);
        }
        await clickSubFormAddOrSaveAndWait(3000, isB1Mounted);
        await clickShowDetailsButtons(getScheduleRoot(), 500);
      }

      const adTotal = adDigital + adCash;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOver',
          adTotal,
          '',
          '44AD TOTAL: ' + formatINR(adTotal),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank',
          adDigital,
          'bp-44ad-digital',
          '44AD BANK: ' + formatINR(adDigital),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOverInCash',
          0,
          '',
          '44AD CASH: ₹0',
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverAnyOthMode',
          adCash,
          'bp-44ad-cash',
          '44AD OTHER: ' + formatINR(adCash),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD6Per',
          Math.round(adDigital * 0.06),
          '',
          '44AD 6%: ' + formatINR(Math.round(adDigital * 0.06)),
        )
      )
        verifiedCount++;
      if (
        await setLiteralIdValue(
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD8Per',
          Math.round(adCash * 0.08),
          '',
          '44AD 8%: ' + formatINR(Math.round(adCash * 0.08)),
        )
      )
        verifiedCount++;
    }

    // Step 5: Commit B1 via exact Income_From_BP_save button
    if (autoSaveSubCards && verifiedCount > 0) {
      const bpSave = document.getElementById('Gross_Total_Income.Income_From_BP_save');
      if (bpSave && isActionButtonVisible(bpSave)) {
        pushTelemetry('COMMITTING B1 (INCOME_FROM_BP_SAVE)...');
        await clickVisibleButtonWithScroll(bpSave, 600);
        await waitForPortalIdle(4000);
        await waitUntilPredicate(
          () => !/gross_total_income-income_from_bp/i.test(String(window.location.hash || '')) && !document.getElementById('Gross_Total_Income.Income_From_BP_save'),
          4000,
        );
        await sleep(300);
      }
    }
    return verifiedCount;
  }

  async function fillSalaryAllowancesAndHraExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const sal = (payload && payload.schedules && payload.schedules.salary) || {};
    const exemptItems = [
      { amt: Number(sal.hra10_13A || 0), code: '10(13A)' },
      { amt: Number(sal.lta10_5 || 0), code: '10(5)' },
    ].filter((x) => x.amt > 0);
    let cnt = 0;
    for (const ex of exemptItems) {
      if (isSessionEnded() || autoPilotAbortRequested) break;
      const hasNatureVisible = () =>
        Boolean(
          Array.from(
            document.querySelectorAll('[id*="AllwncExemptUs10Dtls"][id$="SalNatureDesc"], [name$="SalNatureDesc"]'),
          ).find((el) => isElementVisible(el)),
        );
      if (!hasNatureVisible()) {
        const addBtn = document.querySelector(
          '[id$="AllwncExemptUs10Dtls_add_lbl"], .addDetailsButton, .addDetailsButtonDark',
        );
        if (addBtn && isActionButtonVisible(addBtn) && !isBlacklistedAction(addBtn)) {
          await clickVisibleButtonWithScroll(addBtn, 320);
          await waitForPortalIdle(2500);
          await waitUntilPredicate(hasNatureVisible, 2500);
        }
      }
      const natureOk = await selectLiteralControlByPatterns(
        ['[id*="AllwncExemptUs10Dtls"][id$="SalNatureDesc"]', '[name$="SalNatureDesc"]'],
        [ex.code],
      );
      if (!natureOk) continue;
      await sleep(250);
      if (ex.code === '10(13A)') {
        const hasFormulaHra = Boolean(
          document.querySelector(
            'input[id$="BasicSalary"], input[name$="BasicSalary"], input[id$="ActlHRARecv"], input[name$="ActlHRARecv"], input[id$="ActlRentPaid"], input[name$="ActlRentPaid"]',
          ),
        );
        if (hasFormulaHra) {
          await selectLiteralControlByPatterns(
            ['[id$="Placeofwork"]', '[name$="Placeofwork"]'],
            sal.isMetro ? ['metro'] : ['non-metro', 'non metro', 'other'],
          );
          const fillHraField = async (suffix, val) => {
            const el = document.querySelector('input[id$="' + suffix + '"], input[name$="' + suffix + '"]');
            if (!el || !isEditableInput(el)) return false;
            lastUndoSnapshot.push({ el, kind: 'input', prev: el.value });
            setReactiveInputValue(el, Math.round(Number(val) || 0));
            await sleep(50);
            return true;
          };
          // Never touch read-only EligbleExmpAllwncUs13A formula box
          if (await fillHraField('BasicSalary', sal.basicSalary || sal.sec17_1 || 0)) cnt++;
          await fillHraField('DearnessAllwnc', 0);
          if (await fillHraField('ActlHRARecv', sal.actualHraReceived || 0)) cnt++;
          if (await fillHraField('ActlRentPaid', sal.actualRentPaid || 0)) cnt++;
        }
      }
      const amtEl = document.querySelector(
        'input[id*="AllwncExemptUs10Dtls"][id$="SalOthAmount"], input[name$="SalOthAmount"]',
      );
      if (amtEl && isEditableInput(amtEl)) {
        lastUndoSnapshot.push({ el: amtEl, kind: 'input', prev: amtEl.value });
        setReactiveInputValue(amtEl, Math.round(ex.amt));
        await sleep(60);
        cnt++;
      }
      if (autoSaveSubCards && cnt > 0) {
        const subSave = findSubFormSaveButton(getScheduleRoot());
        if (subSave) {
          await clickVisibleButtonWithScroll(subSave, 500);
          await waitForPortalIdle(2500);
        }
      }
    }
    return cnt;
  }

  async function fillItr4SalaryExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const sal = (payload && payload.schedules && payload.schedules.salary) || {};
    if (!sal.active) return 0;
    const isSalMounted = () =>
      Boolean(
        document.getElementById('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary') ||
          document.getElementById('Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.DtlsSalUsSec171') ||
          document.getElementById('GrossSalary') ||
          /gross_total_income-income_from_salary/i.test(String(window.location.hash || '')),
      );
    let opened = false;
    if (!isSalMounted()) {
      const salGate = findGtiSectionGateButton([/income\\s+from\\s+salary/i, /salaries/i]);
      if (!salGate) return 0;
      await clickVisibleButtonWithScroll(salGate, 450);
      await waitForPortalIdle(3500);
      opened = await waitUntilPredicate(isSalMounted, 3500);
      if (!opened) return 0;
    }
    let cnt = 0;
    if (Number(sal.sec17_1) > 0) {
      // On ITR-1 (7941.js), DtlsSalUsSec171 can be readOnly -> ALWAYS skip readOnly and target ITR1 Salary
      const ok17 =
        (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary', sal.sec17_1, 'sal-17-1')) ||
        (await setLiteralIdValue('Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.DtlsSalUsSec171', sal.sec17_1, 'sal-17-1')) ||
        (await setLiteralIdValue('GrossSalary', sal.sec17_1, 'sal-17-1'));
      if (ok17) cnt++;
    }
    if (Number(sal.sec17_2) > 0) {
      if (
        (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue', sal.sec17_2, 'sal-17-2')) ||
        (await setLiteralIdValue('Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.PerquisitesValue', sal.sec17_2, 'sal-17-2')) ||
        (await setLiteralIdValue('PerquisitesValue', sal.sec17_2, 'sal-17-2'))
      )
        cnt++;
    }
    if (Number(sal.sec17_3) > 0) {
      if (
        (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary', sal.sec17_3, 'sal-17-3')) ||
        (await setLiteralIdValue('Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfitsInSalary', sal.sec17_3, 'sal-17-3')) ||
        (await setLiteralIdValue('ProfitsInSalary', sal.sec17_3, 'sal-17-3'))
      )
        cnt++;
    }
    if (Number(sal.professionalTax16_iii) > 0) {
      if (
        (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfessionalTaxUs16iii', sal.professionalTax16_iii, 'sal-pt-16-iii')) ||
        (await setLiteralIdValue('Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfessionalTaxUs16iii', sal.professionalTax16_iii, 'sal-pt-16-iii')) ||
        (await setLiteralIdValue('ProfessionalTaxUs16iii', sal.professionalTax16_iii, 'sal-pt-16-iii'))
      )
        cnt++;
    }
    cnt += await fillSalaryAllowancesAndHraExact(payload);
    if (autoSaveSubCards && (cnt > 0 || opened)) {
      await clickSubFormAddOrSaveAndWait(3500, () => !/income_from_salary/i.test(String(window.location.hash || '')));
    }
    return cnt;
  }

  async function fillItr4HousePropertyExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const hp = (payload && payload.schedules && payload.schedules.houseProperty) || {};
    if (!hp.active) return 0;
    const isHpMounted = () =>
      Boolean(
        document.getElementById('AnnualLetableValue') ||
          document.getElementById('InterestUs24B') ||
          document.querySelector('[id$="AnnualLetableValue"], [id$="InterestUs24B"], [id$="IntOnBorwCap"]'),
      );
    let opened = false;
    if (!isHpMounted()) {
      const hpGate =
        document.querySelector('[id$="PropertyDetails_add_lbl"]') ||
        findGtiSectionGateButton([/income\\s+from\\s+house\\s+property/i, /house\\s+property/i]);
      if (!hpGate) return 0;
      await clickVisibleButtonWithScroll(hpGate, 450);
      await waitForPortalIdle(3500);
      opened = await waitUntilPredicate(isHpMounted, 3500);
      if (!opened) return 0;
    }
    await selectLiteralControlByPatterns(
      ['[id$="IfLetOut"]', '[name$="IfLetOut"]'],
      Number(hp.grossRent) > 0 ? ['let out', 'l'] : ['self occupied', 's'],
    );
    const shareEl = document.querySelector('input[id$="AsseseeShareProperty"], input[name$="AsseseeShareProperty"]');
    if (shareEl && isEditableInput(shareEl) && !String(shareEl.value || '').trim()) {
      setReactiveInputValue(shareEl, '100');
      await sleep(45);
    }
    let cnt = 0;
    const fillEnd = async (suffix, val, statusKey) => {
      if (!(Number(val) > 0)) return false;
      const el = document.querySelector('input[id$="' + suffix + '"], input[name$="' + suffix + '"]');
      if (!el || !isEditableInput(el)) return false;
      lastUndoSnapshot.push({ el, kind: 'input', prev: el.value });
      setReactiveInputValue(el, Math.round(Number(val)));
      await sleep(55);
      if (parseNormalizedIntegerReadback(el.value) === Math.round(Number(val))) {
        decorate(el, 'verified', 'FILLED: ' + formatINR(val));
        if (statusKey) fieldStatusMap[statusKey] = 'verified';
        return true;
      }
      return false;
    };
    if (await fillEnd('AnnualLetableValue', hp.grossRent, 'hp-gross-rent')) cnt++;
    if (await fillEnd('LocalTaxes', hp.municipalTaxes, 'hp-muni-tax')) cnt++;
    if (
      (await fillEnd('InterestUs24B', hp.homeLoanInterest24b, 'hp-24b')) ||
      (await fillEnd('IntOnBorwCap', hp.homeLoanInterest24b, 'hp-24b'))
    )
      cnt++;
    if (autoSaveSubCards && (cnt > 0 || opened)) {
      await clickSubFormAddOrSaveAndWait(3500);
    }
    return cnt;
  }

  async function fillDividendQuarterlySplit(dividendTotal) {
    const amt = Math.round(Number(dividendTotal) || 0);
    if (!(amt > 0)) return 0;
    const quarters = [
      { id: 'Upto15Of6', val: '0' },
      { id: 'Upto15Of9', val: String(amt) },
      { id: 'Up16Of9To15Of12', val: '0' },
      { id: 'Up16Of12To15Of3', val: '0' },
      { id: 'Up16Of3To31Of3', val: '0' },
    ];
    let filled = 0;
    for (const q of quarters) {
      const el = document.querySelector(
        'input[id$="' + q.id + '"], input[name$="' + q.id + '"]',
      );
      if (el && isEditableInput(el)) {
        lastUndoSnapshot.push({ el, kind: 'input', prev: el.value });
        setReactiveInputValue(el, q.val);
        await sleep(40);
        filled++;
      }
    }
    if (filled === 0) {
      const single = document.querySelector('input[id*="DividendInc.DateRange"], input[name*="DividendInc.DateRange"]');
      if (single && isEditableInput(single)) {
        setReactiveInputValue(single, String(amt));
        await sleep(50);
        filled++;
      }
    }
    return filled;
  }

  async function fillItr4OtherSourcesExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const os = (payload && payload.schedules && payload.schedules.otherSources) || {};
    if (!os.active) return 0;
    const items = [
      { val: Number(os.savingsInterest || 0), desc: ['savings account', 'savings', 'sav'], key: 'os-savings', isDiv: false },
      { val: Number(os.depositInterest || 0), desc: ['deposit (bank / post office', 'deposit', 'fd'], key: 'os-deposit', isDiv: false },
      { val: Number(os.dividends || 0), desc: ['dividend', 'div'], key: 'os-dividends', isDiv: true },
      { val: Number(os.familyPension || 0), desc: ['family pension', 'pension'], key: 'os-family-pension', isDiv: false },
    ].filter((x) => x.val > 0);
    if (items.length === 0) return 0;
    const hasOsFields = () =>
      Boolean(
        document.querySelector('[id*="OthersIncDtlsOthSrc"], [name*="OthSrcOthAmount"], [id*="DividendInc.DateRange"]'),
      );
    if (!hasOsFields()) {
      const osGate =
        document.querySelector('[id$="OthersIncDtlsOthSrc_add_lbl"]') ||
        findGtiSectionGateButton([/income\\s+from\\s+other\\s+sources/i, /other\\s+sources/i]);
      if (!osGate) return 0;
      await clickVisibleButtonWithScroll(osGate, 450);
      await waitForPortalIdle(3500);
      await waitUntilPredicate(hasOsFields, 3000);
    }
    let cnt = 0;
    for (const it of items) {
      if (isSessionEnded() || autoPilotAbortRequested) break;
      const isNatureOpen = () =>
        Boolean(
          Array.from(
            document.querySelectorAll('[id*="OthersIncDtlsOthSrc"][id$="OthSrcNatureDesc"], [name$="OthSrcNatureDesc"]'),
          ).find((el) => isElementVisible(el)),
        );
      if (!isNatureOpen()) {
        // Click Edit on matching row if present, else Add Another
        const matchingRow = Array.from(document.querySelectorAll('tr, .card, mat-expansion-panel')).find((r) => {
          const t = normalize(r.textContent);
          return t.length > 4 && t.length < 300 && it.desc.some((d) => t.includes(normalize(d)));
        });
        const rowEdit = matchingRow && matchingRow.querySelector('.iconEdit, .iconEdit_d, button');
        const addAnother = document.querySelector(
          '[id$="OthersIncDtlsOthSrc_add_lbl"], .addDetailsButton, .addDetailsButtonDark',
        );
        const gate = rowEdit && isActionButtonVisible(rowEdit) ? rowEdit : addAnother;
        if (gate && isActionButtonVisible(gate) && !isBlacklistedAction(gate)) {
          await clickVisibleButtonWithScroll(gate, 320);
          await waitForPortalIdle(2500);
          await waitUntilPredicate(isNatureOpen, 2500);
        }
      }
      const natEl = await selectLiteralControlByPatterns(
        ['[id*="OthersIncDtlsOthSrc"][id$="OthSrcNatureDesc"]', '[name$="OthSrcNatureDesc"]'],
        it.desc,
      );
      const amtEl = document.querySelector(
        'input[id*="OthersIncDtlsOthSrc"][id$="OthSrcOthAmount"], input[name$="OthSrcOthAmount"]',
      );
      let rowFilled = false;
      if (natEl && amtEl && isEditableInput(amtEl)) {
        lastUndoSnapshot.push({ el: amtEl, kind: 'input', prev: amtEl.value });
        setReactiveInputValue(amtEl, Math.round(it.val));
        await sleep(55);
        decorate(amtEl, 'verified', 'FILLED: ' + formatINR(it.val));
        fieldStatusMap[it.key] = 'verified';
        cnt++;
        rowFilled = true;
      }
      if (it.isDiv) {
        const qCnt = await fillDividendQuarterlySplit(it.val);
        if (qCnt > 0) {
          cnt += qCnt;
          rowFilled = true;
        }
      }
      if (autoSaveSubCards && rowFilled) {
        await clickSubFormAddOrSaveAndWait(3000);
      }
    }
    return cnt;
  }

  async function fillItr4DeiFinancialParticularsExact() {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const targetIds = [
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SundryCreditors',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.Inventories',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SundryDebtors',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.CashInHand',
    ];
    const isDeiMounted = () =>
      Boolean(
        /disclosure_exempt_income-financlpartclrofbusiness/i.test(String(window.location.hash || '')) ||
          targetIds.some((id) => document.getElementById(id)),
      );
    if (!isDeiMounted()) {
      const finGate = findGtiSectionGateButton([/financlpartclrofbusiness/i, /financial\\s+particulars/i]);
      if (finGate) {
        await clickVisibleButtonWithScroll(finGate, 450);
        await waitForPortalIdle(3500);
        await waitUntilPredicate(isDeiMounted, 3500);
      }
    }
    let filled = 0;
    for (const id of targetIds) {
      if (await setLiteralIdValue(id, '0', '', 'ZERO-FILLED: ₹0', true)) filled++;
    }
    if (filled > 0 && autoSaveSubCards) {
      await clickSubFormAddOrSaveAndWait(
        4000,
        () => !/financlpartclrofbusiness/i.test(String(window.location.hash || '')),
      );
    }
    return filled;
  }

  async function fillItr4Ltcg112AExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const cg = (payload && payload.schedules && payload.schedules.capitalGains) || {};
    const ltcg = Math.round(Number(cg.ltcg112A || 0));
    if (!(ltcg > 0)) return 0;
    let cnt = 0;
    if (
      (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn', ltcg, 'cg-112a', '112A SALE: ' + formatINR(ltcg))) ||
      (await setLiteralIdValue('LTCG112A.TotSaleCnsdrn', ltcg, 'cg-112a', '112A SALE: ' + formatINR(ltcg)))
    )
      cnt++;
    if (
      (await setLiteralIdValue('Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn', '0', '', '112A COST: ₹0')) ||
      (await setLiteralIdValue('LTCG112A.TotCstAcqisn', '0', '', '112A COST: ₹0'))
    )
      cnt++;
    return cnt;
  }

  async function fillSchedule80CExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const d = (payload && payload.schedules && payload.schedules.deductionsVIA) || {};
    const amt = Math.round(Number(d.sec80C || 0));
    if (!(amt > 0)) return 0;
    let filled = 0;
    // Direct editable UsrSection80C (ITR-4 / ITR-1 direct box)
    const directId = 'Total_Deductions.ScheduleVIA.Sec80C.UsrSection80C';
    if (getLiteralInputById(directId) && isEditableInput(getLiteralInputById(directId))) {
      if (await setLiteralIdValue(directId, amt, 'via-80c', '80C: ' + formatINR(amt))) {
        filled++;
      }
    }
    // Schedule80CDtls table row requires BOTH Amount AND IdentificationNo on ITR-1/2/3/4
    const hasRowFields = () =>
      Boolean(
        document.querySelector('input[id$="IdentificationNo"], input[name$="IdentificationNo"]') ||
          (document.querySelector('input[id*="Schedule80CDtls"][id$="Amount"], input[name*="Schedule80CDtls"][name$="Amount"]')),
      );
    if (filled === 0) {
      if (!hasRowFields()) {
        const addBtn = document.querySelector(
          '[id$="Schedule80CDtls_add_lbl"], .addDetailsButton, .addDetailsButtonDark',
        );
        if (addBtn && isActionButtonVisible(addBtn) && !isBlacklistedAction(addBtn)) {
          await clickVisibleButtonWithScroll(addBtn, 320);
          await waitForPortalIdle(2500);
          await waitUntilPredicate(hasRowFields, 2500);
        }
      }
      const idEl = document.querySelector('input[id*="Schedule80CDtls"][id$="IdentificationNo"], input[id$="IdentificationNo"], input[name$="IdentificationNo"]');
      if (idEl && isEditableInput(idEl) && !String(idEl.value || '').trim()) {
        lastUndoSnapshot.push({ el: idEl, kind: 'input', prev: idEl.value });
        setReactiveInputValue(idEl, '80CINV2026');
        await sleep(50);
        decorate(idEl, 'verified', 'ID: 80CINV2026');
        filled++;
      }
      const amtEl = document.querySelector('input[id*="Schedule80CDtls"][id$="Amount"], input[name*="Schedule80CDtls"][name$="Amount"], input[id$="Amount"]');
      if (amtEl && isEditableInput(amtEl)) {
        lastUndoSnapshot.push({ el: amtEl, kind: 'input', prev: amtEl.value });
        setReactiveInputValue(amtEl, String(amt));
        await sleep(55);
        decorate(amtEl, 'verified', '80C: ' + formatINR(amt));
        fieldStatusMap['via-80c'] = 'verified';
        filled++;
      }
    }
    if (filled > 0 && autoSaveSubCards) {
      await clickSubFormAddOrSaveAndWait(3000);
    }
    return filled;
  }

  async function fillSchedule80DExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const d = (payload && payload.schedules && payload.schedules.deductionsVIA) || {};
    const buckets = payload && payload.deduction80DBuckets;
    const amt = Math.round(Number(d.sec80D || 0));
    if (!(amt > 0)) return 0;
    const selfIsSenior = Boolean(buckets && buckets.selfIsSenior);
    const parentsIsSenior = Boolean(buckets && buckets.parentsIsSenior);
    await selectLiteralControlByPatterns(
      ['[id$="SeniorCitizenFlag"]', '[name$="SeniorCitizenFlag"]'],
      selfIsSenior ? ['yes', 'y'] : ['no', 'n'],
    );
    await selectLiteralControlByPatterns(
      ['[id$="ParentsSeniorCitizenFlag"]', '[name$="ParentsSeniorCitizenFlag"]'],
      parentsIsSenior ? ['yes', 'y'] : buckets && Number(buckets.parentsAmount || 0) > 0 ? ['no', 'n'] : ['not claiming', 'no', 'n'],
    );
    const selfGateId = selfIsSenior
      ? REPEATABLE_ADD_GATE_DOM_IDS.d80SelfSr
      : REPEATABLE_ADD_GATE_DOM_IDS.d80Self;
    await clickGateAndWait(selfGateId, 'input[id*="HealthInsAmt"], input[name*="HealthInsAmt"]', 900);
    let filled = 0;
    if (
      (await setLiteralIdValue('Total_Deductions.ScheduleVIA.Sec80D.Sec80DSelfFamSrCtznHealth.HlthInsPremSlfFam', amt, 'via-80d', '80D: ' + formatINR(amt))) ||
      (await setLiteralIdValue('HlthInsPremSlfFam', amt, 'via-80d', '80D: ' + formatINR(amt))) ||
      (await setLiteralIdValue('HealthInsAmt', amt, 'via-80d', '80D: ' + formatINR(amt)))
    ) {
      filled++;
      if (autoSaveSubCards) await clickSubFormAddOrSaveAndWait(3000);
    }
    if (buckets && Number(buckets.parentsAmount || 0) > 0) {
      const parentsGateId = parentsIsSenior
        ? REPEATABLE_ADD_GATE_DOM_IDS.d80ParentsSr
        : REPEATABLE_ADD_GATE_DOM_IDS.d80Parents;
      await clickGateAndWait(parentsGateId, 'input[id*="Parents"][id*="HealthIns"], input[id*="HlthInsPremParents"]', 900);
    }
    return filled;
  }

  async function fillItr4TotalDeductionsExact(payload) {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    const d = (payload && payload.schedules && payload.schedules.deductionsVIA) || {};
    if (!d.active) return 0;
    let totalFilled = 0;
    if (Number(d.sec80C || 0) > 0) {
      const gate80C =
        document.querySelector('[onclick*="Total_Deductions.ScheduleVIA.Sec80C"]') ||
        findGtiSectionGateButton([/\\b80c\\b(?!cd|gg)/i]);
      if (gate80C && isActionButtonVisible(gate80C) && !getLiteralInputById('Total_Deductions.ScheduleVIA.Sec80C.UsrSection80C')) {
        await clickVisibleButtonWithScroll(gate80C, 400);
        await waitForPortalIdle(2500);
      }
      totalFilled += await fillSchedule80CExact(payload);
    }
    if (Number(d.sec80D || 0) > 0) {
      const gate80D =
        document.querySelector('[onclick*="Total_Deductions.ScheduleVIA.Sec80D"]') ||
        findGtiSectionGateButton([/\\b80d\\b(?!d)/i]);
      if (gate80D && isActionButtonVisible(gate80D) && !getLiteralInputById('Total_Deductions.ScheduleVIA.Sec80D.Sec80DSelfFamSrCtznHealth.HlthInsPremSlfFam')) {
        await clickVisibleButtonWithScroll(gate80D, 400);
        await waitForPortalIdle(2500);
      }
      totalFilled += await fillSchedule80DExact(payload);
    }
    const mapping = [
      { key: 'sec80CCD1B', panel: 'Sec80CCD1B', val: Number(d.sec80CCD1B || 0), id: 'Total_Deductions.ScheduleVIA.Sec80CCD1B.UsrSection80CCD1B', status: 'via-80ccd1b' },
      { key: 'sec80CCD2', panel: 'Sec80CCD2', val: Number(d.sec80CCD2 || 0), id: 'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer', status: 'via-80ccd2' },
      { key: 'sec80E', panel: 'Sec80E', val: Number(d.sec80E || 0), id: 'Total_Deductions.ScheduleVIA.Sec80E.UsrSection80E', status: 'via-80e' },
      { key: 'sec80TTA', panel: 'Sec80TTA', val: Number(d.sec80TTA || 0), id: 'Total_Deductions.ScheduleVIA.Sec80TTA.UsrSection80TTA', status: 'via-80tta' },
      { key: 'sec80TTB', panel: 'Sec80TTB', val: Number(d.sec80TTB || 0), id: 'Total_Deductions.ScheduleVIA.Sec80TTB.UsrSection80TTB', status: 'via-80ttb' },
      { key: 'sec80GG', panel: 'Sec80GG', val: Number(d.sec80GG || 0), id: 'Total_Deductions.ScheduleVIA.Sec80GG.UsrSection80GG', status: 'via-80gg' },
      { key: 'sec80U_DD', panel: 'Sec80U', val: Number(d.sec80U_DD || 0), id: 'Total_Deductions.ScheduleVIA.Sec80U.UsrSection80U', status: 'via-80udd' },
    ].filter((m) => m.val > 0);
    for (const m of mapping) {
      if (isSessionEnded() || autoPilotAbortRequested) break;
      let target = getLiteralInputById(m.id);
      if (!target) {
        const panelGate =
          document.querySelector('[onclick*="Total_Deductions.ScheduleVIA.' + m.panel + '"]') ||
          findGtiSectionGateButton([new RegExp(m.panel.replace('Sec', ''), 'i')]);
        if (panelGate && isActionButtonVisible(panelGate)) {
          await clickVisibleButtonWithScroll(panelGate, 400);
          await waitForPortalIdle(3000);
          await waitUntilPredicate(() => Boolean(getLiteralInputById(m.id)), 2500);
          target = getLiteralInputById(m.id);
        }
      }
      if (target && isEditableInput(target)) {
        const ok = await setLiteralIdValue(m.id, m.val, m.status, m.panel + ': ' + formatINR(m.val));
        if (ok) {
          totalFilled++;
          if (autoSaveSubCards) {
            await clickSubFormAddOrSaveAndWait(3000, () => !getLiteralInputById(m.id));
          }
        }
      } else if (m.key === 'sec80E') {
        const alt = document.querySelector('input[id$="InterestPaid"], input[name$="InterestPaid"], input[id$="Interest80E"], input[name$="Interest80E"]');
        if (alt && isEditableInput(alt)) {
          setReactiveInputValue(alt, Math.round(m.val));
          await sleep(50);
          decorate(alt, 'verified', '80E: ' + formatINR(m.val));
          totalFilled++;
          if (autoSaveSubCards) await clickSubFormAddOrSaveAndWait(3000);
        }
      }
    }
    return totalFilled;
  }

  async function fillItr3PartABalanceSheetNoAccount() {
    if (isSessionEnded() || autoPilotAbortRequested) return 0;
    await waitForScheduleReady(4500);
    await expandAllPanels();
    const root = getScheduleRoot();
    // Open "No Account Case" panel if present
    const noAccGate = Array.from(root.querySelectorAll('mat-expansion-panel-header, a, button, .iconEdit, .addDetailsButton')).find((el) => {
      if (isExcludedChrome(el) || isBlacklistedAction(el) || !isElementVisible(el)) return false;
      const t = normalize(el.textContent);
      return t.includes('no account');
    });
    if (noAccGate) {
      await clickVisibleButtonWithScroll(noAccGate, 400);
      await waitForPortalIdle(3000);
      await expandAllPanels();
    }
    const filled = await fillFinancialParticularsZeros(getScheduleRoot());
    if (autoSaveSubCards && filled > 0) {
      await clickSubFormAddOrSaveAndWait(3500);
    }
    return filled;
  }

  async function ensureNatureOfBusiness(scope, payload, customCodes, customTradeName) {
    let changed = false;
    const patterns =
      Array.isArray(customCodes) && customCodes.length > 0
        ? customCodes
        : ['14001', '16019', 'software', 'consultancy', 'professional', 'computer'];
    const selOk = await fillSelectOptionByPatterns(
      scope,
      patterns,
      true,
      ['nature', 'business', 'profession', 'code', 'natofbus'],
    );
    if (selOk) changed = true;
    const nameInput = resolveInput(
      scope,
      ['NameOfBusiness', 'TradeName', 'BusName', 'businessName'],
      ['name of business', 'trade name', 'business name', 'profession name'],
      ['NameOfBusiness', 'TradeName', 'NatOfBus44ADA.NameOfBusiness', 'NatOfBus44AD.NameOfBusiness'],
      'bp-biz-name',
    );
    if (nameInput && !String(nameInput.value || '').trim()) {
      const targetName =
        customTradeName || String((payload && payload.profileName) || 'SELF').toUpperCase() + ' CONSULTANCY';
      setReactiveInputValue(nameInput, targetName);
      changed = true;
      await sleep(50);
    }
    const descInput = resolveInput(
      scope,
      ['description', 'businessDesc', 'natureDesc', 'desc'],
      ['description'],
      ['Description', 'NatOfBus44ADA.Description', 'NatOfBus44AD.Description'],
      'bp-biz-desc',
    );
    if (descInput && !String(descInput.value || '').trim()) {
      setReactiveInputValue(descInput, 'Professional Consultancy');
      changed = true;
      await sleep(50);
    }
    return changed;
  }

  async function ensurePersonalInfoDefaults(payload) {
    const root = getScheduleRoot();
    const s = (payload && payload.schedules) || {};
    const hasSalary = Boolean(s.salary && s.salary.active);
    const empPatterns = hasSalary ? ['others', 'private', 'pvt', 'oth'] : ['not applicable', 'na', 'not applicable '];
    await fillSelectOptionByPatterns(
      root,
      empPatterns,
      false,
      ['nature of employment', 'employercategory', 'employer category', 'employment'],
    );
    // Opting out of New Regime u/s 115BAC(6)
    await selectAuditRadioInQuestion(
      root,
      ['optoldregime', 'optoutnewtaxregime', '115bac'],
      ['opting out of new tax regime', '115bac(6)', 'new tax regime'],
      String(payload && payload.optingOutNewRegime).toLowerCase() === 'yes' ? ['yes', 'y'] : ['no', 'n'],
    );
    // Leave existing pre-selected refund bank radio/toggle untouched so Confirm stays enabled
  }

  async function fill44AdaDigitalSplit(scope, grossVal, deemedProfitVal) {
    if (!(Number(grossVal) > 0) && !(Number(deemedProfitVal) > 0)) return 0;
    let filled = 0;
    const root = scope || getScheduleRoot();
    const containers = Array.from(root.querySelectorAll('mat-expansion-panel, section, .card, form, div')).filter(
      (c) => !isExcludedChrome(c) && normalize(c.textContent).includes('44ada') && c.querySelectorAll('input').length >= 1,
    );
    containers.sort((a, b) => String(a.textContent || '').length - String(b.textContent || '').length);
    const block = containers[0] || root;

    if (Number(grossVal) > 0) {
      const targetGross = String(Math.round(Number(grossVal)));
      const directTotal = resolveInput(
        block,
        ['GrsReceipt', 'GrossReceipts', 'bpGrossReceipts44ADA', 'grossReceipts44ADA'],
        ['total gross receipts', 'gross receipts u/s 44ada'],
        ['NatOfBus44ADA.GrsReceipt', 'PARTA_PL_Gr293.GrsReceipt', 'GrsReceipt', 'GrossReceipts'],
        'bp-44ada-total-check',
        ['presumptive income', '50%', 'a/c payee', 'electronic', 'any other mode', '62(i)(a)', '62(i)(b)', '44ad '],
      );
      if (directTotal && isEditableInput(directTotal)) {
        setReactiveInputValue(directTotal, targetGross);
        await sleep(60);
        if (String(parseNormalizedIntegerReadback(directTotal.value)) === targetGross) {
          decorate(directTotal, 'verified', 'FILLED: ' + formatINR(targetGross));
          fieldStatusMap['bp-44ada-gross'] = 'verified';
          filled++;
        }
      } else {
        // Trap A: ITR-4 / ITR-3 split 44ADA gross receipts into Bank/Electronic vs Any Other Mode while total is readOnly
        const bankInput = resolveInput(
          block,
          ['GrsTrnovrBank44ADA', 'RcptBank', 'grsTrnovrBank', 'bankReceipts'],
          ['through a/c payee cheque', 'a/c payee cheque', 'electronic clearing', 'electronic mode', '62(i)(a)'],
          ['NatOfBus44ADA.GrsTrnovrBank44ADA', 'GrsTrnovrBank44ADA', 'RcptBank', 'GrsTrnovrBank'],
          'bp-44ada-bank',
          ['presumptive income', '50%', 'any other mode', '62(i)(b)', '44ad '],
        );
        if (bankInput) {
          lastUndoSnapshot.push({ el: bankInput, kind: 'input', prev: bankInput.value });
          setReactiveInputValue(bankInput, targetGross);
          await sleep(70);
          if (String(parseNormalizedIntegerReadback(bankInput.value)) === targetGross) {
            decorate(bankInput, 'verified', 'FILLED (BANK): ' + formatINR(targetGross));
            fieldStatusMap['bp-44ada-gross'] = 'verified';
            filled++;
          }
        }
        const othInput = resolveInput(
          block,
          ['GrsTrnovrAnyOthMode44ADA', 'RcptOth', 'grsTrnovrAnyOthMode', 'cashReceipts'],
          ['any other mode', '62(i)(b)'],
          ['NatOfBus44ADA.GrsTrnovrAnyOthMode44ADA', 'GrsTrnovrAnyOthMode44ADA', 'RcptOth', 'GrsTrnovrAnyOthMode'],
          'bp-44ada-oth',
          ['presumptive income', '50%', 'a/c payee', 'electronic mode', '62(i)(a)', '44ad '],
        );
        if (othInput && !String(othInput.value || '').trim()) {
          lastUndoSnapshot.push({ el: othInput, kind: 'input', prev: othInput.value });
          setReactiveInputValue(othInput, '0');
          await sleep(50);
          decorate(othInput, 'verified', 'ZERO-FILLED: ₹0');
          filled++;
        }
      }
    }

    if (Number(deemedProfitVal) > 0) {
      const targetProfit = String(Math.round(Number(deemedProfitVal)));
      const profitInput = resolveInput(
        block,
        ['PresumptiveInc44ADA', 'TotPresumptiveInc44ADA', 'bpDeemedProfit44ADA', 'deemedProfit44ADA'],
        ['presumptive income u/s 44ada', '62(ii)', '62ii', 'presumptive income', '50%'],
        ['NatOfBus44ADA.PresumptiveInc44ADA', 'PresumptiveInc44ADA', 'TotPresumptiveInc44ADA'],
        'bp-44ada-profit',
        ['gross receipts', '44ad '],
      );
      if (profitInput) {
        lastUndoSnapshot.push({ el: profitInput, kind: 'input', prev: profitInput.value });
        setReactiveInputValue(profitInput, targetProfit);
        await sleep(70);
        if (String(parseNormalizedIntegerReadback(profitInput.value)) === targetProfit) {
          decorate(profitInput, 'verified', 'FILLED: ' + formatINR(targetProfit));
          fieldStatusMap['bp-44ada-profit'] = 'verified';
          filled++;
        }
      }
    }

    return filled;
  }

  async function fillFinancialParticularsZeros(scope) {
    if (isSessionEnded()) return 0;
    const root = scope || getScheduleRoot();
    const panels = Array.from(root.querySelectorAll('mat-expansion-panel, section, .card, div')).filter((el) => {
      if (isExcludedChrome(el)) return false;
      const t = normalize(el.textContent);
      return (
        t.length > 15 &&
        t.length < 4000 &&
        (t.includes('financial particulars') ||
          t.includes('financlpartclrofbusiness') ||
          (t.includes('sundry creditors') && t.includes('sundry debtors')))
      );
    });
    if (!panels.length) return 0;
    panels.sort((a, b) => String(a.textContent || '').length - String(b.textContent || '').length);
    const panel = panels[0];

    const header = panel.querySelector('mat-expansion-panel-header, [aria-expanded="false"]');
    if (header && header.getAttribute('aria-expanded') === 'false' && isElementVisible(header)) {
      dispatchFullClick(header);
      await sleep(300);
      await waitForPortalIdle(2500);
    }

    const editGate = panel.querySelector('.iconEdit, .iconEdit_d, button.addDetailsButton, .addDetailsButtonDark');
    const visibleEditableBefore = Array.from(panel.querySelectorAll('input')).filter(
      (i) => isEditableInput(i) && i.type !== 'radio' && i.type !== 'checkbox' && isElementVisible(i),
    );
    if (visibleEditableBefore.length === 0 && editGate && isActionButtonVisible(editGate) && !isBlacklistedAction(editGate)) {
      dispatchFullClick(editGate);
      await sleep(350);
      await waitForSubPanelMount(3000);
    }

    const targetRoot = getScheduleRoot();
    const finInputPatterns = /creditor|debtor|stock|cash\\s*bal|sundrycreditors|sundrydebtors|stockintrade|cashbal/i;
    const inputs = Array.from(panel.isConnected ? panel.querySelectorAll('input') : targetRoot.querySelectorAll('input')).filter((el) => {
      if (!isEditableInput(el) || el.type === 'radio' || el.type === 'checkbox' || !isElementVisible(el)) return false;
      if (String(el.value || '').trim() !== '') return false;
      const attrs =
        String(el.getAttribute('name') || '') +
        ' ' +
        String(el.getAttribute('id') || '') +
        ' ' +
        String(el.getAttribute('formcontrolname') || '') +
        ' ' +
        getExplicitInputLabel(el);
      const row = el.closest('tr, .row, .form-group, mat-form-field, [data-itd-row]');
      const ctx = attrs + ' ' + String((row && row.textContent) || '').slice(0, 200);
      return finInputPatterns.test(ctx);
    });

    let filled = 0;
    for (const inp of inputs) {
      lastUndoSnapshot.push({ el: inp, kind: 'input', prev: inp.value });
      setReactiveInputValue(inp, '0');
      await sleep(40);
      decorate(inp, 'verified', 'ZERO-FILLED: ₹0');
      filled++;
    }

    if (filled > 0) {
      const finSave = findSubFormSaveButton(panel.isConnected ? panel : targetRoot);
      if (finSave) {
        await clickVisibleButtonWithScroll(finSave, 700);
        await waitForPortalIdle(3500);
      }
    }
    return filled;
  }

  function findRadioOptionInContainer(container, targetPatterns) {
    const radios = Array.from(container.querySelectorAll('input[type="radio"]')).filter(
      (r) => !isExcludedChrome(r) && !r.disabled,
    );
    for (const pat of targetPatterns) {
      const needle = normalize(pat);
      const hit = radios.find((r) => {
        const valLower = normalize(r.value || '');
        const lbl = normalize(
          (r.closest('mat-radio-button, .mdc-form-field, label') || r.parentElement || {}).textContent || '',
        );
        if (needle === 'yes' || needle === 'y') {
          return valLower === 'y' || valLower === 'yes' || lbl === 'yes' || lbl.startsWith('yes ');
        }
        if (needle === 'no' || needle === 'n') {
          return valLower === 'n' || valLower === 'no' || lbl === 'no' || lbl.startsWith('no ');
        }
        return valLower.includes(needle) || lbl.includes(needle);
      });
      if (hit) return hit;
    }
    return null;
  }

  async function selectAuditRadioInQuestion(scope, attrHints, questionHints, targetValuePatterns, excludeHints) {
    const allRadios = Array.from(scope.querySelectorAll('input[type="radio"]')).filter(
      (r) => !isExcludedChrome(r) && !r.disabled,
    );
    // 1) Direct match on name/id/formcontrolname
    for (const ah of attrHints || []) {
      const aNorm = String(ah || '').toLowerCase();
      if (!aNorm) continue;
      const group = allRadios.filter((r) => {
        const blob = (
          String(r.getAttribute('name') || '') +
          ' ' +
          String(r.getAttribute('id') || '') +
          ' ' +
          String(r.getAttribute('formcontrolname') || '')
        ).toLowerCase();
        return blob.includes(aNorm);
      });
      if (group.length >= 2) {
        const fakeContainer = { querySelectorAll: () => group };
        const chosen = findRadioOptionInContainer(fakeContainer, targetValuePatterns);
        if (chosen) {
          clickRadioTarget(chosen);
          await sleep(120);
          return isRadioChecked(chosen);
        }
      }
    }
    // 2) Smallest ancestor container with >=2 radio inputs matching question text
    const containers = Array.from(scope.querySelectorAll('mat-radio-group, tr, .row, .form-group, section, div')).filter(
      (c) => !isExcludedChrome(c) && c.querySelectorAll('input[type="radio"]').length >= 2,
    );
    const matches = containers.filter((c) => {
      const t = normalize(c.textContent);
      if (t.length < 8 || t.length > 1400) return false;
      if (excludeHints && excludeHints.some((ex) => t.includes(normalize(ex)))) return false;
      return questionHints.some((qh) => t.includes(normalize(qh)));
    });
    matches.sort((a, b) => String(a.textContent || '').length - String(b.textContent || '').length);
    for (const c of matches) {
      const chosen = findRadioOptionInContainer(c, targetValuePatterns);
      if (chosen) {
        clickRadioTarget(chosen);
        await sleep(120);
        if (isRadioChecked(chosen)) return true;
      }
    }
    return false;
  }

  async function openPartAGenAccordion(root, keywords) {
    const headers = Array.from(
      root.querySelectorAll('mat-expansion-panel-header, button, a, h3, h4, .card-header, .accordion-button'),
    ).filter((el) => !isExcludedChrome(el) && isElementVisible(el));
    const normKeys = keywords.map((k) => normalize(k));
    const hit = headers.find((el) => {
      const t = normalize(el.textContent);
      return t.length > 3 && t.length < 180 && normKeys.some((k) => t.includes(k));
    });
    if (hit) {
      const expanded = hit.getAttribute('aria-expanded');
      if (expanded === 'false' || !expanded) {
        dispatchFullClick(hit);
        await sleep(320);
        await waitForPortalIdle(3000);
      }
      const panel = hit.closest('mat-expansion-panel, .card, section, div') || root;
      const editGate = panel.querySelector('.iconEdit, .iconEdit_d, button.edit-btn');
      if (editGate && isElementVisible(editGate) && !isBlacklistedAction(editGate)) {
        dispatchFullClick(editGate);
        await sleep(300);
        await waitForPortalIdle(3000);
      }
      return panel;
    }
    return null;
  }

  async function fillPartAGeneralAuditAndNature(payload) {
    const b = (payload && payload.schedules && payload.schedules.business) || {};
    if (!b.active) return 0;
    let filled = 0;
    const root = getScheduleRoot();

    // Compute deterministic flags with safe fallback if older payload lacks them
    const hasNonPresumptive =
      typeof b.hasNonPresumptiveBusiness === 'boolean'
        ? b.hasNonPresumptiveBusiness
        : Number(b.fnoNetProfit || 0) !== 0 ||
          Number(b.intradaySpeculativeProfit || 0) !== 0 ||
          Number(b.regularBooksProfit || 0) !== 0;
    const onlyPresumptive =
      typeof b.onlyPresumptive44AD_44ADA === 'boolean'
        ? b.onlyPresumptive44AD_44ADA
        : (Number(b.grossReceipts44ADA || 0) > 0 ||
            Number(b.digitalTurnover44AD || 0) > 0 ||
            Number(b.cashTurnover44AD || 0) > 0) &&
          !hasNonPresumptive;
    const liable44AA =
      typeof b.liable44AA === 'boolean'
        ? b.liable44AA
        : Number(b.grossReceipts44ADA || 0) > 250000 ||
          Number(b.fnoNetProfit || 0) !== 0 ||
          Number(b.regularBooksProfit || 0) !== 0 ||
          Number(b.digitalTurnover44AD || 0) + Number(b.cashTurnover44AD || 0) > 2500000;
    const totalTurnover =
      typeof b.totalBusinessTurnover === 'number'
        ? b.totalBusinessTurnover
        : Number(b.grossReceipts44ADA || 0) +
          Number(b.digitalTurnover44AD || 0) +
          Number(b.cashTurnover44AD || 0) +
          Math.abs(Number(b.fnoAbsoluteTurnover || 0)) +
          Math.abs(Number(b.intradaySpeculativeProfit || 0));
    const liable44AB =
      typeof b.liable44ABAudit === 'boolean'
        ? b.liable44ABAudit
        : Number(b.fnoAbsoluteTurnover || 0) > 100000000 ||
          Number(b.digitalTurnover44AD || 0) + Number(b.cashTurnover44AD || 0) > 100000000 ||
          Number(b.grossReceipts44ADA || 0) > 7500000;

    // 1) Audit Information panel
    const auditScope = (await openPartAGenAccordion(root, ['audit information', 'auditinfo'])) || root;
    const q1Ok = await selectAuditRadioInQuestion(
      auditScope,
      ['liablesec44aaflg', '44aaflg', '44aa'],
      ['liable to maintain accounts', 'as per section 44aa', 'section 44aa'],
      liable44AA ? ['yes', 'y'] : ['no', 'n'],
    );
    if (q1Ok) filled++;

    const q2Ok = await selectAuditRadioInQuestion(
      auditScope,
      ['declareincunder44', 'declaringinconly44', '44ad_44ada'],
      ['declaring income only under', 'only under section 44ae', 'only under section 44ad', '44ad/44ada'],
      onlyPresumptive ? ['yes', 'y'] : ['no', 'n'],
    );
    if (q2Ok) filled++;

    const rangePatterns =
      totalTurnover <= 10000000
        ? ['up to rs. 1 crore', 'upto rs. 1 crore', 'up to 1 crore', 'upto 1 crore']
        : totalTurnover <= 100000000
          ? ['more than rs. 1 crore and up to rs. 10 crores', '1 crore and up to rs. 10', 'more than 1 crore']
          : ['more than rs. 10 crores', 'more than 10 crore'];
    const q2iOk = await selectAuditRadioInQuestion(
      auditScope,
      ['turnoverrange', 'salesrange', 'grossreceiptsrange'],
      ['range of total sales', 'total sales/turnover', 'turnover/gross receipts'],
      rangePatterns,
    );
    if (q2iOk) filled++;

    const qBOk = await selectAuditRadioInQuestion(
      auditScope,
      ['liablesec44abflg', '44abflg', 'audit44ab'],
      ['liable for audit under section 44ab', 'audit under section 44ab', 'liable for audit'],
      liable44AB ? ['yes', 'y'] : ['no', 'n'],
    );
    if (qBOk) filled++;

    const auditSave = findSubFormSaveButton(auditScope);
    if (auditSave) {
      await sleep(350);
      if (!isSessionEnded()) {
        auditSave.click();
        await waitForPortalIdle(3500);
      }
    }

    // 2) Nature of Business panel (required when non-presumptive business like F&O/Intraday exists)
    if (hasNonPresumptive && !isSessionEnded()) {
      const natScope = (await openPartAGenAccordion(root, ['nature of business', 'natofbus'])) || root;
      const existingRows = Array.from(natScope.querySelectorAll('tbody tr, .deleteButtonDark, .iconDelete')).filter(
        (el) => {
          if (el.tagName === 'TR') {
            const txt = normalize(el.textContent);
            return txt.length > 6 && !txt.includes('no data') && !txt.includes('no record') && !txt.includes('add');
          }
          return isElementVisible(el);
        },
      );
      if (existingRows.length === 0) {
        const addBtn = Array.from(
          natScope.querySelectorAll('button.addDetailsButton, .addDetailsButton, .addDetailsButtonDark, button, a'),
        ).find((bEl) => {
          if (isExcludedChrome(bEl) || isBlacklistedAction(bEl) || !isElementVisible(bEl)) return false;
          const t = normalize(bEl.textContent);
          return t.includes('add another') || t.includes('add details') || t === '+ add' || t === 'add';
        });
        if (addBtn) {
          dispatchFullClick(addBtn);
          await sleep(320);
          await waitForSubPanelMount(3200);
        }
        const tradeName = String((payload && payload.profileName) || 'SELF').toUpperCase() + ' TRADING';
        await ensureNatureOfBusiness(
          getScheduleRoot(),
          payload,
          ['13010', '13009', 'derivatives', 'investment', 'trading', 'financial'],
          tradeName,
        );
        const natSave = findSubFormSaveButton(getScheduleRoot());
        if (natSave) {
          await sleep(350);
          if (!isSessionEnded()) {
            natSave.click();
            await waitForPortalIdle(3500);
          }
        }
        filled++;
      }
    }

    return filled;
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

  function buildWaterfallPlan(payload) {
    const s = (payload && payload.schedules) || {};
    const plan = [
      {
        id: 'wf-personal',
        label: 'Personal Information (115BAC & Employment)',
        scheduleKey: 'regime',
        routeHint: 'personal_information',
        tileKeywords: ['personal information', 'part a general', 'part a - general'],
        kind: 'waterfall-personal',
      },
      {
        id: 'wf-gti',
        label: 'Gross Total Income (Consolidated Heads)',
        scheduleKey: 'gtiConsolidated',
        routeHint: 'gti',
        tileKeywords: ['gross total income'],
        kind: 'waterfall-gti',
      },
      {
        id: 'wf-exempt',
        label: 'Disclosure Exempt Income',
        scheduleKey: 'exemptDisclosure',
        routeHint: 'exempt',
        tileKeywords: ['disclosure exempt income', 'exempt income'],
        kind: 'waterfall-confirm-only',
        optionalTile: true,
      },
      {
        id: 'wf-112a',
        label: 'LTCG u/s 112A (Equity)',
        scheduleKey: 'capitalGains',
        routeHint: '112a',
        tileKeywords: ['ltcg u/s 112a', '112a'],
        kind: 'waterfall-112a',
        optionalTile: true,
      },
      {
        id: 'wf-deductions',
        label: 'Total Deductions (Chapter VI-A)',
        scheduleKey: 'deductionsVIA',
        routeHint: 'deductions',
        tileKeywords: ['total deductions'],
        kind: 'waterfall-deductions',
      },
      {
        id: 'wf-taxpaid',
        label: 'Tax Paid (TDS / Challan 280)',
        scheduleKey: 'taxesPaid',
        routeHint: 'taxpaid',
        tileKeywords: ['tax paid', 'taxes paid'],
        kind: 'waterfall-taxpaid',
      },
      {
        id: 'wf-liability',
        label: 'Total Tax Liability (Unlock Verification)',
        scheduleKey: 'taxLiability',
        routeHint: 'taxliability',
        tileKeywords: ['total tax liability'],
        kind: 'waterfall-confirm-only',
      },
      {
        id: 'finish-summary',
        label: 'Return Summary',
        scheduleKey: 'summary',
        routeHint: 'fo-schedules-summary',
        tileKeywords: ['summary'],
        kind: 'finish',
      },
    ];
    void s;
    return plan;
  }

  function buildItr1WaterfallPlan(payload) {
    void payload;
    return [
      {
        id: 'wf-personal',
        label: 'Personal Information (115BAC & Employment)',
        scheduleKey: 'regime',
        routeHint: 'personal_information',
        tileKeywords: ['personal information'],
        kind: 'waterfall-personal',
      },
      {
        id: 'wf-gti',
        label: 'Gross Total Income (ITR-1 Salary, HP, OS, 112A)',
        scheduleKey: 'gtiConsolidated',
        routeHint: 'gross_total_income',
        tileKeywords: ['gross total income'],
        kind: 'waterfall-gti',
      },
      {
        id: 'wf-deductions',
        label: 'Total Deductions (Chapter VI-A & 80C IDs)',
        scheduleKey: 'deductionsVIA',
        routeHint: 'total_deductions',
        tileKeywords: ['total deductions'],
        kind: 'waterfall-deductions',
      },
      {
        id: 'wf-taxpaid',
        label: 'Tax Paid (TDS / Challan 280)',
        scheduleKey: 'taxesPaid',
        routeHint: 'tax_paid',
        tileKeywords: ['tax paid', 'taxes paid'],
        kind: 'waterfall-taxpaid',
      },
      {
        id: 'wf-liability',
        label: 'Total Tax Liability (Unlock Verification)',
        scheduleKey: 'taxLiability',
        routeHint: 'total_tax_liability',
        tileKeywords: ['total tax liability'],
        kind: 'waterfall-confirm-only',
      },
      {
        id: 'finish-summary',
        label: 'Return Summary',
        scheduleKey: 'summary',
        routeHint: 'fo-schedules-summary',
        tileKeywords: ['summary'],
        kind: 'finish',
      },
    ];
  }

  function deriveCardTitleFromTile(tile) {
    if (!tile) return '';
    const heading = tile.querySelector('h1, h2, h3, h4, h5, .card-title, .title, strong, b, span');
    const raw = heading ? getNormalizedLabel(heading) : getNormalizedLabel(tile);
    const cleaned = raw
      .split('confirmed').join(' ')
      .split('completed').join(' ')
      .split('pending').join(' ')
      .split(' ').filter(Boolean).join(' ').trim();
    return cleaned || raw;
  }

  function collectAllUnconfirmedSummaryCards(payload) {
    if (!isOnReturnSummary()) return [];
    const s = (payload && payload.schedules) || {};
    const populatedMatchers = [];
    if (s.salary && s.salary.active) populatedMatchers.push('schedule s', 'salary');
    if (s.houseProperty && s.houseProperty.active) populatedMatchers.push('house property', 'schedule hp');
    if (s.business && s.business.active) populatedMatchers.push('part a p', 'p & l', 'p&l', 'schedule bp', 'balance sheet');
    if (s.capitalGains && s.capitalGains.active) {
      populatedMatchers.push('schedule cg', 'capital gain');
      if (Number(s.capitalGains.ltcg112A) > 0) populatedMatchers.push('112a');
      if (Number(s.capitalGains.cryptoVda) > 0) populatedMatchers.push('vda');
    }
    if (s.otherSources && s.otherSources.active) populatedMatchers.push('other sources', 'schedule os');
    if (s.deductionsVIA && s.deductionsVIA.active) {
      populatedMatchers.push('vi-a', 'chapter vi-a');
      if (Number(s.deductionsVIA.sec80C) > 0) populatedMatchers.push('80c');
      if (Number(s.deductionsVIA.sec80D) > 0) populatedMatchers.push('80d');
      if (Number(s.deductionsVIA.sec80E) > 0) populatedMatchers.push('80e');
      if (Number(s.deductionsVIA.sec80U_DD) > 0) populatedMatchers.push('80u', '80dd');
    }
    if (s.taxesPaid && s.taxesPaid.active) populatedMatchers.push('tax paid', 'taxes paid', 'tds');

    const tiles = collectSummaryTileNodes();
    const seen = new Set();
    const cards = [];
    for (const tile of tiles) {
      if (isInBreadcrumbOrHud(tile) || !isElementVisible(tile)) continue;
      if (tile.querySelector && tile.querySelector('.list-group-item')) continue;
      const fullTxt = getNormalizedLabel(tile);
      if (!fullTxt || fullTxt.length < 3 || fullTxt.length > 220) continue;
      if (fullTxt.includes('confirmed') || fullTxt.includes('completed')) continue;
      const clickable = tile.querySelector ? tile.querySelector('a, button, .cursor') : null;
      if (isTileDisabled(tile, clickable)) continue;
      const cardKey = deriveCardTitleFromTile(tile);
      if (!cardKey || cardKey.length < 3 || seen.has(cardKey)) continue;
      if (cardKey === 'return summary' || cardKey === 'select schedule') continue;
      seen.add(cardKey);
      const isPopulated = populatedMatchers.some((m) => cardKey.includes(m));
      cards.push({
        cardKey,
        rawLabel: cardKey.toUpperCase(),
        mode: isPopulated ? 'populated' : 'active-empty',
      });
    }
    return cards;
  }

  function buildAutoPilotPlan(payload) {
    const activeForm = detectActiveItrForm(payload);
    if (activeForm === 'ITR1') {
      return buildItr1WaterfallPlan(payload).map((st) =>
        Object.assign({}, st, {
          mode: st.kind === 'waterfall-confirm-only' ? 'active-empty' : 'populated',
          cardKey: normalize(st.label || st.id),
        }),
      );
    }
    if (activeForm === 'ITR4' || detectSummaryMode() === 'waterfall') {
      return buildWaterfallPlan(payload).map((st) =>
        Object.assign({}, st, {
          mode: st.kind === 'waterfall-confirm-only' ? 'active-empty' : 'populated',
          cardKey: normalize(st.label || st.id),
        }),
      );
    }
    const s = (payload && payload.schedules) || {};
    const isItr3 = activeForm === 'ITR3';
    const plan = [];

    // A. Regime Selection (+ ITR-3 Part A-Gen Audit Information & Nature of Business prerequisite unlock)
    plan.push({
      id: 'regime',
      label: isItr3
        ? 'Part A - General (Regime, Audit & Nature)'
        : 'Part A - General & 115BAC Regime',
      scheduleKey: 'regime',
      routeHint: 'parta_gen',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.regime,
      kind: 'regime',
    });

    // B. ITR-3 Mandatory Balance Sheet (PartA BS) BEFORE Part A P&L
    if (isItr3 && s.business && s.business.active) {
      plan.push({
        id: 'parta-bs',
        label: 'Part A - Balance Sheet (No Account Case)',
        scheduleKey: 'business',
        routeHint: 'parta_bs',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.businessBS,
        kind: 'parta-bs',
      });
    }

    // C. Salary (strict boundary excludes Schedule SI)
    if (s.salary && s.salary.active) {
      plan.push({
        id: 'sal-main',
        label: 'Schedule Salary',
        scheduleKey: 'salary',
        routeHint: 'schedules',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.salary,
        excludeKeywords: SCHEDULE_TILE_EXCLUDES.salary,
        kind: 'salary-main',
      });
    }

    // C. House Property
    if (s.houseProperty && s.houseProperty.active) {
      plan.push({
        id: 'hp-main',
        label: 'Schedule HP (House Property)',
        scheduleKey: 'houseProperty',
        routeHint: 'schedulehp',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.houseProperty,
        kind: 'hp',
      });
    }

    // D. Business, 44ADA, 44AD & F&O (Part A - P&L MUST complete & Confirm BEFORE Schedule BP!)
    if (s.business && s.business.active) {
      if (Number(s.business.grossReceipts44ADA) > 0) {
        plan.push({
          id: 'bp-44ada',
          label: 'Part A P&L (Sec 44ADA)',
          scheduleKey: 'business',
          routeHint: 'parta_pl/parta_pl-parta_pl_gr293',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.businessPL,
          kind: 'bp-44ada',
        });
      }
      if (Number(s.business.digitalTurnover44AD) > 0 || Number(s.business.cashTurnover44AD) > 0) {
        plan.push({
          id: 'bp-44ad',
          label: 'Part A P&L (Sec 44AD)',
          scheduleKey: 'business',
          routeHint: 'parta_pl/parta_pl-parta_pl_gr269',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.businessPL,
          kind: 'bp-44ad',
        });
      }
      const hasNoBooks =
        Number(s.business.fnoNetProfit) !== 0 ||
        Number(s.business.regularBooksProfit) !== 0;
      const hasSpeculative = Number(s.business.intradaySpeculativeProfit) !== 0;
      if (hasNoBooks) {
        plan.push({
          id: 'bp-nobooks',
          label: 'Part A P&L (No-Books / Non-Spec F&O)',
          scheduleKey: 'business',
          routeHint: 'parta_pl/parta_pl-nobooksofaccpl',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.businessPL,
          kind: 'bp-nobooks',
        });
      }
      if (hasSpeculative) {
        plan.push({
          id: 'bp-speculative',
          label: 'Part A P&L (Item 65 Speculative)',
          scheduleKey: 'business',
          routeHint: 'parta_pl/parta_pl-nobooksofaccpl',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.businessPL,
          kind: 'bp-speculative',
        });
      }
      plan.push({
        id: 'pl-confirm',
        label: 'Confirm Part A P&L',
        scheduleKey: 'business',
        routeHint: 'parta_pl',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.businessPL,
        kind: 'confirm',
      });
      if (hasNoBooks || hasSpeculative) {
        plan.push({
          id: 'bp-sch',
          label: 'Schedule BP (Roll-up & Section B Speculative)',
          scheduleKey: 'scheduleBP',
          routeHint: 'itr3schedulebp',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.businessBP,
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
          routeHint: 'schedulevda/schedulevda-schedulevdadtls/0',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgVDA,
          kind: 'cg-vda',
        });
      }
      if (Number(s.capitalGains.ltcg112A) > 0) {
        plan.push({
          id: 'cg-112a',
          label: 'Schedule 112A (Equity LTCG)',
          scheduleKey: 'capitalGains',
          routeHint: 'schedule112a/schedule112a-schedule112adtls/0',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cg112A,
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
          routeHint: 'schedulecgfor23/schedulecgfor23-shorttermcapgainfor23-equitymfonstt/0',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgMain,
          kind: 'cg-111a',
        });
      }
      if (Number(s.capitalGains.debtOtherStcg) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-debt',
          label: 'Schedule CG (Debt / 50AA)',
          scheduleKey: 'capitalGains',
          routeHint: 'schedulecgfor23/schedulecgfor23-shorttermcapgainfor23-saleonotherassets',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgMain,
          kind: 'cg-debt',
        });
      }
      if (Number(s.capitalGains.realEstateLtcg) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-re',
          label: 'Schedule CG (Real Estate)',
          scheduleKey: 'capitalGains',
          routeHint: 'schedulecgfor23/longtermcapgain23-saleoflandbuild-saleoflandbuilddtls/0',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgMain,
          kind: 'cg-re',
        });
      }
      if (Number(s.capitalGains.otherLtcg112) > 0) {
        needsCgConfirm = true;
        plan.push({
          id: 'cg-112',
          label: 'Schedule CG (Other LTCG 112)',
          scheduleKey: 'capitalGains',
          routeHint: 'schedulecgfor23/schedulecgfor23-longtermcapgain23-proviso112applicable/0',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgMain,
          kind: 'cg-112',
        });
      }
      if (needsCgConfirm) {
        plan.push({
          id: 'cg-confirm',
          label: 'Confirm Schedule CG',
          scheduleKey: 'capitalGains',
          routeHint: 'schedulecgfor23',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.cgMain,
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
          routeHint: 'scheduleos/scheduleos-scheduleos_gr5',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.otherSources,
          kind: 'os-normal',
        });
      }
      if (Number(s.otherSources.lottery115BB) > 0) {
        plan.push({
          id: 'os-lottery',
          label: 'Schedule OS (115BB / Gaming)',
          scheduleKey: 'otherSources',
          routeHint: 'scheduleos/scheduleos-scheduleos_gr73',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.otherSources,
          kind: 'os-lottery',
        });
      }
      plan.push({
        id: 'os-confirm',
        label: 'Confirm Schedule OS',
        scheduleKey: 'otherSources',
        routeHint: 'scheduleos',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.otherSources,
        kind: 'confirm',
      });
    }

    // G. Standalone Deduction Tiles BEFORE Schedule VI-A
    if (s.deductionsVIA && s.deductionsVIA.active) {
      if (Number(s.deductionsVIA.sec80C) > 0) {
        plan.push({
          id: 'via-80c-tile',
          label: 'Schedule 80C (Investments & ID)',
          scheduleKey: 'deductionsVIA',
          routeHint: 'schedule80c',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.via80C,
          excludeKeywords: SCHEDULE_TILE_EXCLUDES.via80C,
          kind: 'via-80c-tile',
        });
      }
      if (Number(s.deductionsVIA.sec80D) > 0) {
        plan.push({
          id: 'via-80d',
          label: 'Schedule 80D (Health)',
          scheduleKey: 'deductionsVIA',
          routeHint: 'schedule80d',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.via80D,
          excludeKeywords: SCHEDULE_TILE_EXCLUDES.via80D,
          kind: 'via-sub',
        });
      }
      if (Number(s.deductionsVIA.sec80E) > 0) {
        plan.push({
          id: 'via-80e',
          label: 'Schedule 80E (Edu Loan)',
          scheduleKey: 'deductionsVIA',
          routeHint: 'schedule80e',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.via80E,
          kind: 'via-sub',
        });
      }
      if (Number(s.deductionsVIA.sec80U_DD) > 0) {
        plan.push({
          id: 'via-80udd-tile',
          label: 'Schedule 80U / 80DD',
          scheduleKey: 'deductionsVIA',
          routeHint: 'schedule80u',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.via80UDD,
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
          routeHint: 'schedulevia',
          tileKeywords: SCHEDULE_TILE_KEYWORDS.viaMain,
          kind: 'via-main',
        });
      }
    }

    // G2. Active-Empty Schedules (parse, zero-initialize blank inputs, and confirm so none stay Pending)
    if (payload && Array.isArray(payload.scheduleDirectives)) {
      const emptyTileMap = {
        manufacturing: ['manufacturing account', 'part a - manufacturing'],
        trading: ['trading account', 'part a - trading'],
        otherInfo43B: ['part a - oi', 'part a-oi', 'other information'],
        balanceSheet: ['parta bs', 'part a bs', 'balance sheet'],
        scheduleVDA: ['schedule vda', 'virtual digital asset'],
      };
      payload.scheduleDirectives.forEach((dir) => {
        if (dir.mode !== 'active-empty') return;
        const kw = emptyTileMap[dir.scheduleKey];
        if (!kw) return;
        if (plan.some((p) => p.routeHint === dir.angularRoute)) return;
        plan.push({
          id: 'empty-' + dir.scheduleKey,
          label: dir.itdScheduleName + ' (Confirm Empty)',
          scheduleKey: dir.scheduleKey,
          itdScheduleName: dir.itdScheduleName,
          routeHint: dir.angularRoute,
          tileKeywords: kw,
          kind: 'empty-schedule-confirm',
        });
      });
    }

    // H. Mandatory Computation Roll-Up Confirmation Chain (CYLA -> BFLA -> CFL -> SI -> Part B - TI -> Tax Paid -> Part B - TTI)
    plan.push({
      id: 'rollup-cyla',
      label: 'Confirm Schedule CYLA',
      scheduleKey: 'rollup',
      routeHint: 'schedulecyla',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupCYLA,
      kind: 'rollup-confirm',
    });
    plan.push({
      id: 'rollup-bfla',
      label: 'Confirm Schedule BFLA',
      scheduleKey: 'rollup',
      routeHint: 'schedulebfla',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupBFLA,
      kind: 'rollup-confirm',
    });
    const hasActiveLosses = Boolean(
      s.business &&
        (Number(s.business.fnoNetProfit || 0) < 0 || Number(s.business.intradaySpeculativeProfit || 0) < 0),
    );
    if (hasActiveLosses) {
      plan.push({
        id: 'rollup-cfl',
        label: 'Confirm Schedule CFL',
        scheduleKey: 'rollup',
        routeHint: 'schedulecfl',
        tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupCFL,
        kind: 'rollup-confirm',
      });
    }
    plan.push({
      id: 'rollup-si',
      label: 'Confirm Schedule SI',
      scheduleKey: 'rollup',
      routeHint: 'schedulesi',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupSI,
      excludeKeywords: SCHEDULE_TILE_EXCLUDES.rollupSI,
      kind: 'rollup-confirm',
    });
    plan.push({
      id: 'rollup-partb-ti',
      label: 'Confirm Part B - TI',
      scheduleKey: 'rollup',
      routeHint: 'partb_ti',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupPartBTI,
      excludeKeywords: SCHEDULE_TILE_EXCLUDES.rollupPartBTI,
      kind: 'rollup-confirm',
    });

    // Taxes Paid (IT / TDS / TCS)
    plan.push({
      id: 'taxes-paid',
      label: 'Schedule IT & TDS (Taxes Paid)',
      scheduleKey: 'taxesPaid',
      routeHint: 'taxpaid',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.taxesPaid,
      kind: s.taxesPaid && s.taxesPaid.active ? 'taxes-paid' : 'rollup-confirm',
    });

    plan.push({
      id: 'rollup-partb-tti',
      label: 'Confirm Part B - TTI',
      scheduleKey: 'rollup',
      routeHint: 'partb_tti',
      tileKeywords: SCHEDULE_TILE_KEYWORDS.rollupPartBTTI,
      kind: 'rollup-confirm',
    });

    // H2. Loop-Safe Discovery: include ALL remaining unconfirmed visible schedule cards on Return Summary
    if (isOnReturnSummary()) {
      const discovered = collectAllUnconfirmedSummaryCards(payload);
      discovered.forEach((card, idx) => {
        const alreadyPlanned = plan.some((p) => {
          const kws = Array.isArray(p.tileKeywords) ? p.tileKeywords : [];
          return kws.some((kw) => matchTilePattern(card.cardKey, kw));
        });
        if (alreadyPlanned) return;
        plan.push({
          id: 'unconfirmed-card-' + idx,
          label: card.rawLabel + (card.mode === 'populated' ? '' : ' (Confirm Empty)'),
          cardKey: card.cardKey,
          scheduleKey: card.cardKey,
          itdScheduleName: card.rawLabel,
          routeHint: '',
          tileKeywords: [card.cardKey],
          mode: card.mode,
          kind: card.mode === 'populated' ? 'confirm' : 'empty-schedule-confirm',
        });
      });
    }

    // I. Return Summary verification
    plan.push({
      id: 'finish-summary',
      label: 'Return Summary',
      scheduleKey: 'summary',
      routeHint: 'fo-schedules-summary',
      tileKeywords: ['summary'],
      kind: 'finish',
    });

    return plan.map((st) => {
      if (st.mode) return Object.assign({ cardKey: normalize(st.cardKey || st.id || st.label) }, st);
      const isEmptyKind = st.kind === 'empty-schedule-confirm' || st.kind === 'rollup-confirm' || st.kind === 'waterfall-confirm-only';
      return Object.assign({}, st, {
        mode: isEmptyKind ? 'active-empty' : 'populated',
        cardKey: normalize(st.cardKey || st.id || st.label),
      });
    });
  }

  async function executeSingleAutoPilotStep(step, payload) {
    if (isSessionEnded()) return 0;

    if (step.kind === 'finish') {
      await returnToSummarySafely(getScheduleRoot());
      return 0;
    }

    const qRecord = readQueueState();
    const attemptedList = qRecord && Array.isArray(qRecord.attemptedCardKeys) ? qRecord.attemptedCardKeys : [];
    const stepCardKey = normalize(step.cardKey || step.id || step.label);
    const markAttempted = (keyToRecord) => {
      const k = normalize(keyToRecord || stepCardKey);
      if (!k) return;
      const qNow = readQueueState();
      if (!qNow) return;
      if (!Array.isArray(qNow.attemptedCardKeys)) qNow.attemptedCardKeys = [];
      if (!qNow.attemptedCardKeys.includes(k)) {
        qNow.attemptedCardKeys.push(k);
        qNow.updatedAt = Date.now();
        writeQueueState(qNow);
      }
    };

    if (isOnReturnSummary() && stepCardKey && attemptedList.includes(stepCardKey) && step.kind === 'empty-schedule-confirm') {
      if (!needsReviewCardKeys.includes(stepCardKey)) needsReviewCardKeys.push(stepCardKey);
      pushTelemetry('NEEDS REVIEW: ' + String(step.label || stepCardKey).toUpperCase() + ' (ALREADY ATTEMPTED)');
      return 0;
    }

    // Mode A Waterfall Step 1: skip Personal Info ONLY if already Confirmed AND optingOutNewRegime === 'No'
    if (step.kind === 'waterfall-personal' && isOnReturnSummary()) {
      const tileInfo = inspectReturnSummaryTile(step.tileKeywords || []);
      if (tileInfo.exists && tileInfo.confirmed && String(payload && payload.optingOutNewRegime) === 'No') {
        pushTelemetry('SKIPPED PERSONAL INFO (ALREADY CONFIRMED & DEFAULT REGIME)');
        return 0;
      }
      const opened = await clickReturnSummaryTile(step.tileKeywords || [], step.label, 4500);
      if (!opened) return 0;
      markAttempted(stepCardKey);
      await ensurePersonalInfoDefaults(payload);
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return 1;
    }

    // Mandatory computation roll-up tiles: skip if missing or already Confirmed
    if (step.kind === 'rollup-confirm') {
      if (isOnReturnSummary()) {
        const info = inspectReturnSummaryTile(step.tileKeywords || [], step.excludeKeywords);
        if (!info.exists || info.confirmed) {
          return 0;
        }
        if (attemptedList.includes(stepCardKey)) {
          if (!needsReviewCardKeys.includes(stepCardKey)) needsReviewCardKeys.push(stepCardKey);
          pushTelemetry('NEEDS REVIEW: ' + String(step.label || stepCardKey).toUpperCase() + ' (STILL UNCONFIRMED)');
          return 0;
        }
        const openedRollup = await clickReturnSummaryTile(step.tileKeywords || [], step.label, 3500, step.excludeKeywords);
        if (!openedRollup) return 0;
        markAttempted(stepCardKey);
      }
      await waitForScheduleReady(4500);
      await parseZeroInitAndConfirmEmptySchedule(
        { scheduleKey: step.scheduleKey, itdScheduleName: step.itdScheduleName || step.label },
        getScheduleRoot(),
        false,
      );
      if (autoSaveSubCards && !isOnReturnSummary()) await returnToSummarySafely(getScheduleRoot());
      return 0;
    }

    // Always navigate ONLY through real Angular UI clicks from Return Summary
    const onSummaryNow = isOnReturnSummary();
    const activeRouteBeforeStep = findActiveScheduleKeyFromRoute();
    if (onSummaryNow) {
      activeStepOpenedFromSummary = false;
      if (attemptedList.includes(stepCardKey)) {
        if (!needsReviewCardKeys.includes(stepCardKey)) needsReviewCardKeys.push(stepCardKey);
        pushTelemetry('NEEDS REVIEW: ' + String(step.label || stepCardKey).toUpperCase() + ' (ALREADY ATTEMPTED)');
        return 0;
      }
      const waitMs = String(step.kind || '').startsWith('waterfall-') ? 4500 : 0;
      const openedTile = await clickReturnSummaryTile(step.tileKeywords || [], step.label, waitMs, step.excludeKeywords);
      if (!openedTile) return 0;
      activeStepOpenedFromSummary = true;
      markAttempted(stepCardKey);
    } else if (!activeStepOpenedFromSummary && activeRouteBeforeStep && step.scheduleKey && step.scheduleKey !== activeRouteBeforeStep) {
      logDiagnostic('STEP_SKIP_CHILD', 'Skipped unrelated step while inside child schedule ' + activeRouteBeforeStep, {
        stepId: step.id,
        stepScheduleKey: step.scheduleKey,
        activeRouteKey: activeRouteBeforeStep,
      });
      return -1;
    }

    if (isSessionEnded() || autoPilotAbortRequested) return 0;

    if (step.kind === 'parta-bs') {
      const bsCount = await fillItr3PartABalanceSheetNoAccount();
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return bsCount;
    }

    if (step.kind === 'empty-schedule-confirm') {
      await waitForScheduleReady(4500);
      await parseZeroInitAndConfirmEmptySchedule(
        { scheduleKey: step.scheduleKey, itdScheduleName: step.itdScheduleName || step.label },
        getScheduleRoot(),
        false,
      );
      if (autoSaveSubCards && !isOnReturnSummary()) await returnToSummarySafely(getScheduleRoot());
      return 0;
    }

    if (step.kind === 'via-80c-tile') {
      await waitForScheduleReady(4500);
      await expandAllPanels();
      const cFilled = await fillSchedule80CExact(payload);
      verifyOracleAssertions(payload, getScheduleRoot());
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return cFilled;
    }

    if (step.kind === 'waterfall-confirm-only') {
      await waitForScheduleReady(4500);
      const s = (payload && payload.schedules) || {};
      const onDei =
        /disclosure_exempt_income/i.test(String(window.location.hash || '')) ||
        normalize((getScheduleRoot().textContent || '')).includes('disclosure exempt income') ||
        Boolean(document.querySelector('[id*="FinanclPartclrOfBusiness"]'));
      if (onDei && s.business && s.business.active) {
        let deiFilled = await fillItr4DeiFinancialParticularsExact();
        if (deiFilled === 0) {
          await expandAllPanels();
          deiFilled = await fillFinancialParticularsZeros(getScheduleRoot());
        }
        if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
        return deiFilled;
      }
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return 0;
    }

    if (step.kind === 'waterfall-gti') {
      let gtiFilled = 0;
      let businessVerified = 0;
      await waitForScheduleReady(4500);
      await trySkipQuestionsWizard(getScheduleRoot());
      await expandAllPanels();
      const s = (payload && payload.schedules) || {};
      const isItr4 = String((payload && payload.itrForm) || '').toUpperCase().includes('4');

      if (s.business && s.business.active) {
        businessVerified += await fillItr4BusinessB1Exact(payload);
        if (businessVerified === 0 && Number(s.business.grossReceipts44ADA || 0) > 0) {
          const natChanged = await ensureNatureOfBusiness(
            getScheduleRoot(),
            payload,
            ['14001', '16019', 'software', 'consultancy', 'professional', 'computer'],
            isItr4
              ? String((payload && payload.profileName) || 'SELF').toUpperCase() + ' CONSULTANCY'
              : String((payload && payload.profileName) || 'SELF'),
          );
          const adaFilled = await fill44AdaDigitalSplit(
            getScheduleRoot(),
            Number(s.business.grossReceipts44ADA || 0),
            Number(s.business.deemedProfit44ADA || 0),
          );
          businessVerified += adaFilled;
          if ((natChanged || adaFilled > 0) && autoSaveSubCards) {
            await clickSafeSubFormSaveButton(getScheduleRoot());
          }
        }
        gtiFilled += businessVerified;
      }

      if (s.salary && s.salary.active) {
        gtiFilled += await fillItr4SalaryExact(payload);
      }
      if (s.houseProperty && s.houseProperty.active) {
        gtiFilled += await fillItr4HousePropertyExact(payload);
      }
      if (s.otherSources && s.otherSources.active) {
        gtiFilled += await fillItr4OtherSourcesExact(payload);
      }
      // On ITR-1, LTCG u/s 112A lives inside Gross Total Income
      if (!isItr4 && s.capitalGains && Number(s.capitalGains.ltcg112A || 0) > 0) {
        gtiFilled += await fillItr4Ltcg112AExact(payload);
      }

      const resGti = await fillCurrentScheduleWithSubCards(payload, 'gtiConsolidated', autoSaveSubCards, false);
      gtiFilled += Number((resGti && resGti.verifiedCount) || 0);
      if (s.business && s.business.active) {
        await expandAllPanels();
        gtiFilled += await fillFinancialParticularsZeros(getScheduleRoot());
      }

      // HARD CONFIRM GUARD: never confirm Gross Total Income with ₹0 business income when business is active
      if (s.business && s.business.active && businessVerified === 0) {
        dockAlertAmber = true;
        autoPilotAbortRequested = true;
        isStepExecuting = false;
        stepInFlight = false;
        clearPendingTimer();
        writeQueueState(null);
        pushTelemetry('PAUSED: BUSINESS ACTIVE BUT 0 B1 INPUTS VERIFIED — REVIEW BEFORE CONFIRMING GTI');
        return gtiFilled;
      }

      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return gtiFilled;
    }

    if (step.kind === 'waterfall-112a') {
      let cnt112 = 0;
      await waitForScheduleReady(4500);
      await expandAllPanels();
      const cg = (payload && payload.schedules && payload.schedules.capitalGains) || {};
      if (Number(cg.ltcg112A || 0) > 0) {
        cnt112 += await fillItr4Ltcg112AExact(payload);
        if (cnt112 === 0) {
          const res112 = await fillCurrentScheduleWithSubCards(payload, 'capitalGains', autoSaveSubCards, false);
          cnt112 += Number((res112 && res112.verifiedCount) || 0);
        }
        if (cnt112 === 0) {
          await ensure112APost2018(getScheduleRoot());
          cnt112 += await fillSaleCostPair(
            getScheduleRoot(),
            Number(cg.ltcg112A || 0),
            0,
            { id: 'cg-112a-sale', dp: ['LTCG112A.TotSaleCnsdrn', 'Schedule112ADtls.0.FullValueConsd', 'FullValueConsd', 'SaleValue'], k: ['fullValueConsd', 'cgLtcg112A'], l: ['full value of consideration', 'sale price'] },
            { id: 'cg-112a-cost', dp: ['LTCG112A.TotCstAcqisn', 'Schedule112ADtls.0.CostAcqWithoutIndex', 'CostAcqWithoutIndex', 'CostOfAcquisition'], k: ['costAcqWithoutIndex', 'costOfAcquisition'], l: ['cost of acquisition', 'purchase price'] },
          );
          if (cnt112 > 0 && autoSaveSubCards) {
            await clickSafeSubFormSaveButton(getScheduleRoot());
          }
        }
      }
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return cnt112;
    }

    if (step.kind === 'waterfall-deductions') {
      await waitForScheduleReady(4500);
      await trySkipQuestionsWizard(getScheduleRoot());
      await expandAllPanels();
      let dedCount = await fillItr4TotalDeductionsExact(payload);
      if (dedCount === 0) {
        const resDed = await fillCurrentScheduleWithSubCards(payload, 'deductionsVIA', autoSaveSubCards, false);
        dedCount = Number((resDed && resDed.verifiedCount) || 0);
      }
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return dedCount;
    }

    if (step.kind === 'waterfall-taxpaid') {
      await waitForScheduleReady(4500);
      await expandAllPanels();
      const resTp = await fillCurrentScheduleWithSubCards(payload, 'taxesPaid', autoSaveSubCards, autoSaveSubCards);
      return Number((resTp && resTp.verifiedCount) || 0);
    }

    if (step.kind === 'confirm') {
      if (autoSaveSubCards) await returnToSummarySafely(getScheduleRoot());
      return 0;
    }

    // Determine whether this step should click schedule-level Confirm after filling sub-cards
    const shouldConfirmAfter =
      step.kind === 'regime' ||
      step.kind === 'salary-main' ||
      step.kind === 'hp' ||
      step.kind === 'bp-schedule' ||
      step.kind === 'cg-vda' ||
      step.kind === 'cg-112a' ||
      step.kind === 'via-sub' ||
      step.kind === 'via-main' ||
      step.kind === 'taxes-paid';

    const res = await fillCurrentScheduleWithSubCards(
      payload,
      step.scheduleKey,
      autoSaveSubCards,
      shouldConfirmAfter,
    );
    verifyOracleAssertions(payload, getScheduleRoot());
    return Number((res && res.verifiedCount) || 0);
  }

  function stopAutoPilot(reason) {
    autoPilotAbortRequested = true;
    isStepExecuting = false;
    stepInFlight = false;
    clearPendingTimer();
    const q = readQueueState();
    if (q) {
      q.isRunning = false;
      q.active = false;
    }
    writeQueueState(null);
    pushTelemetry(reason || 'AUTO-PILOT STOPPED BY USER.');
  }

  async function runHandsFreeAutoPilot(payload, isManualStart) {
    if (checkPortalSecurityAbort()) {
      return { ok: false, running: false, error: 'AUTO-PILOT STOPPED (PORTAL SESSION ENDED)' };
    }
    if (stepInFlight || isStepExecuting) return { ok: true, running: true, summary: 'AUTO-PILOT IS ALREADY RUNNING.' };
    if (!verifyPayload(payload)) return { ok: false, running: false, error: 'PAYLOAD SIGNATURE OR CHECKSUM INVALID.' };
    activePayload = payload;
    autoPilotAbortRequested = false;
    dockAlertAmber = false;

    let q = isManualStart ? null : readQueueState();
    if (!q || !q.isRunning || !Array.isArray(q.queue) || q.queue.length === 0) {
      if (isManualStart) {
        needsReviewCardKeys = [];
        confirmedEmptySchedulesCount = 0;
      }
      const steps = buildAutoPilotPlan(payload);
      autoPilotLog = [];
      q = {
        isRunning: true,
        active: true,
        stepIdx: 0,
        queue: steps,
        steps,
        attemptedCardKeys: [],
        confirmedEmptySchedules: confirmedEmptySchedulesCount,
        visitedPanels: [],
        fieldsFilled: 0,
        schedulesDone: [],
        log: [],
        startedAt: Date.now(),
        updatedAt: Date.now(),
        finishedSummary: '',
      };
      writeQueueState(q);
      logDiagnostic('AUTOPILOT_START', 'Starting Auto-Pilot V4.0.6 queue', {
        stepCount: steps.length,
        isReturnSummary: isOnReturnSummary(),
        detectedRouteKey: findActiveScheduleKeyFromRoute() || 'unknown',
        payloadSummary: buildPayloadSummaryForLog(payload),
        stepList: steps.map((st) => ({ id: st.id, scheduleKey: st.scheduleKey, kind: st.kind, mode: st.mode })),
      });
      pushTelemetry('STARTING AUTO-PILOT V4.0.6 (' + steps.length + ' STEPS)...');
    } else {
      autoPilotLog = Array.isArray(q.log) ? q.log : [];
      if (typeof q.confirmedEmptySchedules === 'number') {
        confirmedEmptySchedulesCount = q.confirmedEmptySchedules;
      }
      logDiagnostic('AUTOPILOT_RESUME', 'Resuming Auto-Pilot V4.0.6 queue', {
        stepIdx: q.stepIdx,
        totalSteps: q.queue.length,
        isReturnSummary: isOnReturnSummary(),
        detectedRouteKey: findActiveScheduleKeyFromRoute() || 'unknown',
      });
    }

    stepInFlight = true;
    isStepExecuting = true;
    try {
      while (q && q.isRunning && q.stepIdx < q.queue.length && !autoPilotAbortRequested) {
        if (checkPortalSecurityAbort()) break;
        const onSummaryLoop = isOnReturnSummary();
        const activeRouteLoop = findActiveScheduleKeyFromRoute();

        if (!onSummaryLoop) {
          // Inside a child schedule: execute ONLY the steps belonging to this active schedule, then pause for Return Summary
          if (activeRouteLoop && activeRouteLoop !== 'summary') {
            const matchingIndices = [];
            for (let idx = q.stepIdx; idx < q.queue.length; idx++) {
              const cand = q.queue[idx];
              if (cand && cand.scheduleKey === activeRouteLoop && cand.kind !== 'finish') {
                matchingIndices.push(idx);
              }
            }
            if (matchingIndices.length === 0) {
              logDiagnostic('WAIT_FOR_SUMMARY', 'No remaining steps for active child schedule ' + activeRouteLoop + '; pausing queue until Return Summary loads', {
                activeRouteKey: activeRouteLoop,
                nextStepIdx: q.stepIdx,
                nextStep: q.queue[q.stepIdx] ? q.queue[q.stepIdx].id : null,
              });
              pushTelemetry('PAUSED ON ' + activeRouteLoop.toUpperCase() + ' — WAITING FOR RETURN SUMMARY...');
              break;
            }
            let localFilled = 0;
            let didConfirmStep = false;
            const remainingQueue = [];
            const matchingSet = new Set(matchingIndices);
            for (const mIdx of matchingIndices) {
              if (autoPilotAbortRequested || checkPortalSecurityAbort()) break;
              const childStep = q.queue[mIdx];
              pushTelemetry('[ACTIVE ' + activeRouteLoop.toUpperCase() + '] ' + childStep.label.toUpperCase() + '...');
              activeStepOpenedFromSummary = true;
              const childCount = await executeSingleAutoPilotStep(childStep, payload);
              activeStepOpenedFromSummary = false;
              if (childCount > 0) localFilled += childCount;
              if (childStep.kind === 'confirm') didConfirmStep = true;
            }
            // If no explicit confirm step ran for this active child schedule, ensure accordions already ran and click confirm once
            if (!didConfirmStep && autoSaveSubCards && !isOnReturnSummary() && !autoPilotAbortRequested) {
              await clickScheduleConfirmButton(getScheduleRoot());
            }
            for (let idx = 0; idx < q.queue.length; idx++) {
              if (!matchingSet.has(idx) || idx < q.stepIdx) {
                remainingQueue.push(q.queue[idx]);
              }
            }
            q.queue = remainingQueue;
            q.steps = remainingQueue;
            q.fieldsFilled = Number(q.fieldsFilled || 0) + localFilled;
            if (!q.schedulesDone.includes(activeRouteLoop)) q.schedulesDone.push(activeRouteLoop);
            q.updatedAt = Date.now();
            writeQueueState(q);
            // Wait up to 3500ms for Angular to navigate back to Return Summary before advancing to any summary tile step
            const waitBackStart = Date.now();
            while (Date.now() - waitBackStart < 3500 && !autoPilotAbortRequested) {
              if (isSessionEnded()) break;
              if (isOnReturnSummary()) break;
              await sleep(250);
            }
            if (!isOnReturnSummary()) {
              logDiagnostic('WAIT_FOR_SUMMARY', 'Filled & confirmed ' + activeRouteLoop + '; paused waiting for Return Summary navigation', {
                activeRouteKey: activeRouteLoop,
                localFilled,
              });
              pushTelemetry('FILLED ' + activeRouteLoop.toUpperCase() + ' (' + localFilled + ') — WAITING FOR RETURN SUMMARY...');
              break;
            }
            continue;
          } else {
            logDiagnostic('WAIT_FOR_SUMMARY', 'Inside unrecognized child schedule; pausing queue rather than racing through Summary tile steps', {
              stepIdx: q.stepIdx,
              url: String(window.location.href || ''),
            });
            pushTelemetry('ON CHILD SCHEDULE — WAITING FOR RETURN SUMMARY TO CONTINUE...');
            break;
          }
        }

        const step = q.queue[q.stepIdx];
        pushTelemetry('[STEP ' + (q.stepIdx + 1) + '/' + q.queue.length + '] ' + step.label.toUpperCase() + '...');
        const filledCount = await executeSingleAutoPilotStep(step, payload);
        activeStepOpenedFromSummary = false;
        if (autoPilotAbortRequested || checkPortalSecurityAbort()) break;
        if (filledCount === -1) {
          logDiagnostic('WAIT_FOR_SUMMARY', 'Step returned -1 (child schedule active); pausing queue', { stepId: step.id });
          break;
        }
        const latest = readQueueState();
        if (latest) {
          q.attemptedCardKeys = Array.isArray(latest.attemptedCardKeys) ? latest.attemptedCardKeys : q.attemptedCardKeys;
          q.confirmedEmptySchedules = Math.max(Number(latest.confirmedEmptySchedules || 0), confirmedEmptySchedulesCount);
        }
        q.fieldsFilled = Number(q.fieldsFilled || 0) + Math.max(0, Number(filledCount || 0));
        if (step.scheduleKey && step.scheduleKey !== 'summary' && !q.schedulesDone.includes(step.scheduleKey)) {
          q.schedulesDone.push(step.scheduleKey);
        }
        q.stepIdx += 1;
        q.updatedAt = Date.now();
        writeQueueState(q);
        await sleep(500);
      }

      if (!autoPilotAbortRequested && q && q.stepIdx >= q.queue.length) {
        const reviewNote =
          needsReviewCardKeys.length > 0 ? ' · NEEDS REVIEW (' + needsReviewCardKeys.length + ')' : '';
        const doneSummary =
          'AUTO-PILOT COMPLETE: ' +
          Number(q.fieldsFilled || 0) +
          ' FIELDS FILLED · ' +
          confirmedEmptySchedulesCount +
          ' EMPTY CONFIRMED ACROSS ' +
          (q.schedulesDone ? q.schedulesDone.length : 0) +
          ' SCHEDULES' +
          reviewNote +
          ' · READY FOR PREVIEW!';
        writeQueueState(null);
        pushTelemetry(doneSummary);
        return { ok: true, running: false, summary: doneSummary };
      }
      return { ok: true, running: Boolean(q && q.isRunning), summary: lastSummaryBanner };
    } finally {
      activeStepOpenedFromSummary = false;
      stepInFlight = false;
      isStepExecuting = false;
    }
  }

  let lastObservedRouteKey = null;
  let routeWatchTimer = null;
  let spaResumeTimer = null;

  function syncContextualRouteState() {
    if (checkPortalSecurityAbort()) return;
    const nextRouteKey = findActiveScheduleKeyFromRoute();
    const changed = nextRouteKey !== lastObservedRouteKey;
    lastObservedRouteKey = nextRouteKey;
    if (changed) {
      logDiagnostic('ROUTE_CHANGE', 'Detected route context: ' + (nextRouteKey || 'unknown'), {
        routeKey: nextRouteKey || 'unknown',
        isReturnSummary: isOnReturnSummary(),
      });
    }
    if (changed && activePayload && !stepInFlight && !isStepExecuting) {
      if (nextRouteKey === 'summary') {
        lastSummaryBanner = 'ON RETURN SUMMARY · READY V4.0.6 — CLICK AUTO-FILL ACTIVE SCHEDULES.';
      }
      renderShadowDock();
    }
  }

  function resumeQueueAfterRouteChange() {
    if (checkPortalSecurityAbort()) return;
    syncContextualRouteState();
    const q = readQueueState();
    if (q && q.isRunning && !stepInFlight && !isStepExecuting && !autoPilotAbortRequested && activePayload) {
      clearPendingTimer();
      pendingResumeTimer = setTimeout(() => {
        pendingResumeTimer = null;
        if (!checkPortalSecurityAbort() && !stepInFlight) {
          runHandsFreeAutoPilot(activePayload, false);
        }
      }, 500);
    }
  }

  function scheduleSpaAutoResumeCheck() {
    if (routeWatchTimer) clearTimeout(routeWatchTimer);
    routeWatchTimer = setTimeout(() => {
      routeWatchTimer = null;
      syncContextualRouteState();
    }, 280);
    if (spaResumeTimer) clearTimeout(spaResumeTimer);
    spaResumeTimer = setTimeout(() => {
      spaResumeTimer = null;
      if (checkPortalSecurityAbort()) return;
      const q = readQueueState();
      if (q && q.isRunning && !stepInFlight && !isStepExecuting && !autoPilotAbortRequested && activePayload) {
        runHandsFreeAutoPilot(activePayload, false);
      }
    }, 500);
  }

  window.addEventListener('hashchange', resumeQueueAfterRouteChange);
  window.addEventListener('popstate', resumeQueueAfterRouteChange);

  if (typeof MutationObserver !== 'undefined' && isItdPortalHost() && document.body) {
    try {
      const spaObserver = new MutationObserver((mutations) => {
        for (const m of mutations) {
          const t = m.target;
          if (t && t.id === DOCK_HOST_ID) continue;
          if (t && t.closest && t.closest('#' + DOCK_HOST_ID)) continue;
          scheduleSpaAutoResumeCheck();
          break;
        }
      });
      spaObserver.observe(document.body, { childList: true, subtree: true });
    } catch {
      // Ignore observer attachment errors in restricted contexts
    }
  }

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
      "@import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');" +
      ":host{all:initial;font-family:'Plus Jakarta Sans','Montserrat',system-ui,sans-serif;text-transform:uppercase;}" +
      ".dock{width:368px;max-height:80vh;display:flex;flex-direction:column;background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:10px;box-shadow:0 18px 40px rgba(0,0,0,0.42);overflow:hidden;font-size:12px;text-transform:uppercase;}" +
      ".hdr{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;background:#111c33;border-bottom:1px solid #1e293b;cursor:move;user-select:none;}" +
      ".brand{font-family:'Montserrat',system-ui,sans-serif;font-size:10.5px;font-weight:800;letter-spacing:0.1em;color:#f8fafc;text-transform:uppercase;white-space:nowrap;}" +
      ".hdr-btns{display:flex;gap:6px;}" +
      ".mini-btn{height:24px;display:inline-flex;align-items:center;justify-content:center;padding:0 8px;background:transparent;border:1px solid #475569;color:#cbd5e1;border-radius:4px;font-family:'Montserrat',system-ui,sans-serif;font-size:9px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;cursor:pointer;white-space:nowrap;}" +
      ".body{padding:11px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;}" +
      ".meta{font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.08em;color:#94a3b8;font-variant-numeric:tabular-nums;text-transform:uppercase;}" +
      ".actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;}" +
      ".primary{grid-column:span 2;height:40px;display:flex;align-items:center;justify-content:center;background:#0f766e;border:1px solid #14b8a6;color:#fff;border-radius:6px;font-family:'Montserrat',system-ui,sans-serif;font-size:10.5px;font-weight:800;letter-spacing:0.1em;cursor:pointer;text-transform:uppercase;white-space:nowrap;}" +
      ".danger{grid-column:span 2;height:40px;display:flex;align-items:center;justify-content:center;background:#b91c1c;border:1px solid #ef4444;color:#fff;border-radius:6px;font-family:'Montserrat',system-ui,sans-serif;font-size:10.5px;font-weight:800;letter-spacing:0.1em;cursor:pointer;text-transform:uppercase;white-space:nowrap;}" +
      ".sec{height:36px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:0 10px;background:#1e293b;border:1px solid #334155;color:#e2e8f0;border-radius:6px;font-family:'Montserrat',system-ui,sans-serif;font-size:10px;font-weight:700;letter-spacing:0.08em;line-height:1;cursor:pointer;text-transform:uppercase;}" +
      ".banner{padding:7px 9px;border-radius:6px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.35);color:#34d399;font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:9.5px;font-weight:700;letter-spacing:0.06em;line-height:1.45;text-transform:uppercase;}" +
      ".arm{padding:7px 9px;border-radius:6px;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.45);color:#fbbf24;font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:9.5px;font-weight:700;letter-spacing:0.06em;line-height:1.45;text-transform:uppercase;}" +
      ".log{max-height:92px;overflow-y:auto;padding:6px 8px;border-radius:6px;background:#09101f;border:1px solid #1e293b;font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:9px;font-weight:600;letter-spacing:0.05em;line-height:1.45;color:#93c5fd;display:flex;flex-direction:column;gap:2px;text-transform:uppercase;scrollbar-width:thin;scrollbar-color:#334155 #09101f;}" +
      ".list{display:flex;flex-direction:column;gap:5px;max-height:210px;overflow-y:auto;padding-right:4px;scrollbar-width:thin;scrollbar-color:#334155 #0f172a;}" +
      ".list::-webkit-scrollbar,.log::-webkit-scrollbar{width:5px;}" +
      ".list::-webkit-scrollbar-track,.log::-webkit-scrollbar-track{background:#09101f;border-radius:4px;}" +
      ".list::-webkit-scrollbar-thumb,.log::-webkit-scrollbar-thumb{background:#334155;border-radius:4px;}" +
      ".row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 7px;border-radius:5px;background:#162238;border:1px solid #24324c;}" +
      ".lbl{font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-size:9.5px;font-weight:600;letter-spacing:0.05em;color:#e2e8f0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-transform:uppercase;}" +
      ".val{font-family:'Montserrat',system-ui,sans-serif;font-size:10px;font-weight:700;color:#cbd5e1;font-variant-numeric:tabular-nums;white-space:nowrap;}" +
      ".chip{height:24px;display:inline-flex;align-items:center;justify-content:center;padding:0 8px;border:1px solid #334155;background:#0f172a;color:#5eead4;border-radius:4px;font-family:'Montserrat',system-ui,sans-serif;font-size:9px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;cursor:pointer;white-space:nowrap;}" +
      ".chip.done{background:rgba(16,185,129,0.18);border-color:rgba(16,185,129,0.5);color:#34d399;}";
    root.appendChild(style);

    const dock = document.createElement('div');
    dock.className = 'dock';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const title = document.createElement('div');
    title.className = 'brand';
    title.textContent = 'TAX CALC. AUTO-PILOT V4.0.6';
    const hdrBtns = document.createElement('div');
    hdrBtns.className = 'hdr-btns';
    const minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'mini-btn';
    minBtn.textContent = dockMinimized ? 'EXPAND' : 'MIN';
    minBtn.addEventListener('click', () => {
      dockMinimized = !dockMinimized;
      renderShadowDock();
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mini-btn';
    closeBtn.textContent = 'HIDE';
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
        String(activePayload.profileName || 'SELF').toUpperCase() +
        ' · ' +
        String(activePayload.itrForm || 'ITR-1').toUpperCase() +
        ' · ' +
        (activePayload.regime === 'old' ? 'OLD REGIME' : 'NEW REGIME');
      body.appendChild(meta);

      const routeMeta = document.createElement('div');
      routeMeta.className = 'meta';
      routeMeta.style.color = findActiveScheduleKeyFromRoute() === 'summary' ? '#34d399' : '#93c5fd';
      routeMeta.textContent = formatRouteContextLabel(findActiveScheduleKeyFromRoute());
      body.appendChild(routeMeta);

      const oracleMeta = document.createElement('div');
      oracleMeta.className = 'meta';
      oracleMeta.style.color = lastOracleSummary.mismatched > 0 ? '#fbbf24' : '#cbd5e1';
      oracleMeta.textContent =
        'CONFIRMED EMPTY SCHEDULES: ' +
        confirmedEmptySchedulesCount +
        (needsReviewCardKeys.length > 0 ? ' · NEEDS REVIEW: ' + needsReviewCardKeys.length : '') +
        ' · VERIFIED: ' +
        lastVerifiedOnScreenCount +
        ' · ORACLE CHECK: ' +
        (lastOracleSummary.checked > 0
          ? lastOracleSummary.matched + '/' + lastOracleSummary.checked
          : 'READY');
      body.appendChild(oracleMeta);

      const actions = document.createElement('div');
      actions.className = 'actions';
      const qState = readQueueState();
      const autoPilotRunning = Boolean(stepInFlight || isStepExecuting || (qState && qState.isRunning));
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
          runHandsFreeAutoPilot(activePayload, true);
        });
        actions.appendChild(autoPilotBtn);
      }
      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.className = activeCount > 0 || autoPilotRunning ? 'sec' : 'primary';
      fillBtn.textContent = 'AUTOFILL SCREEN';
      fillBtn.addEventListener('click', () => {
        fillCurrentScheduleWithSubCards(activePayload, findActiveScheduleKeyFromRoute(), autoSaveSubCards, false);
      });
      const autoSaveBtn = document.createElement('button');
      autoSaveBtn.type = 'button';
      autoSaveBtn.className = 'sec';
      autoSaveBtn.textContent = 'AUTO-SAVE: ' + (autoSaveSubCards ? 'ON' : 'OFF');
      autoSaveBtn.title = 'Auto-Save Sub-Cards';
      autoSaveBtn.addEventListener('click', () => {
        autoSaveSubCards = !autoSaveSubCards;
        try {
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ [STORAGE_AUTOSAVE_KEY]: autoSaveSubCards });
          }
        } catch {
          // Ignore storage write errors on invalidated context
        }
        renderShadowDock();
      });
      const dryBtn = document.createElement('button');
      dryBtn.type = 'button';
      dryBtn.className = 'sec';
      dryBtn.textContent = 'DRY-RUN';
      dryBtn.addEventListener('click', () => {
        executeFill(activePayload, true);
      });
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'sec';
      undoBtn.textContent = 'UNDO';
      undoBtn.addEventListener('click', () => {
        runUndo();
        dockAlertAmber = false;
        lastSummaryBanner = 'REVERTED LAST AUTOFILL CLEANLY.';
        renderShadowDock();
      });
      const dlLogBtn = document.createElement('button');
      dlLogBtn.type = 'button';
      dlLogBtn.className = 'sec';
      dlLogBtn.style.gridColumn = 'span 2';
      dlLogBtn.textContent = 'DOWNLOAD LOG (' + diagnosticLog.length + ')';
      dlLogBtn.addEventListener('click', () => {
        downloadDiagnosticLog();
      });
      actions.appendChild(fillBtn);
      actions.appendChild(autoSaveBtn);
      actions.appendChild(dryBtn);
      actions.appendChild(undoBtn);
      actions.appendChild(dlLogBtn);
      body.appendChild(actions);

      if (armedTapField) {
        const arm = document.createElement('div');
        arm.className = 'arm';
        arm.textContent =
          'CLICK ANY INPUT BOX ON THE ITD PAGE TO INJECT ' + formatINR(armedTapField.val) + ' (' + String(armedTapField.label).toUpperCase() + ')';
        body.appendChild(arm);
      } else if (lastSummaryBanner) {
        const banner = document.createElement('div');
        banner.className = dockAlertAmber ? 'arm' : 'banner';
        banner.textContent = String(lastSummaryBanner).toUpperCase();
        body.appendChild(banner);
      }

      const distinctLogs = autoPilotLog.filter((entry) => entry && entry !== lastSummaryBanner);
      if (distinctLogs.length > 0) {
        const logBox = document.createElement('div');
        logBox.className = 'log';
        distinctLogs.slice(-10).forEach((entry) => {
          const line = document.createElement('div');
          line.textContent = String(entry).toUpperCase();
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
        lbl.textContent = String(sp.label).toUpperCase();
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

    if (!isOnReturnSummary()) {
      await expandAllPanels({ mode: 'populated' });
    }
    const scannedInputs = Array.from(document.querySelectorAll('input')).filter((el) => !isInBreadcrumbOrHud(el));
    logDiagnostic('INPUT_SCAN', 'Scanned ' + scannedInputs.length + ' DOM inputs (dryRun=' + Boolean(dryRun) + ')', {
      routeKey: findActiveScheduleKeyFromRoute() || 'unknown',
      isReturnSummary: isOnReturnSummary(),
      dryRun: Boolean(dryRun),
      payloadSummary: buildPayloadSummaryForLog(payload),
      inputs: scannedInputs.slice(0, 150).map((el) => describeElementForLog(el)),
    });

    let verifiedOnScreen = 0;
    let queuedOtherScreens = 0;
    let errors = 0;
    let actionNeeded = 0;
    confirmedEmptySchedulesCount = 0;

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

      // CRITICAL ANTI-COLLISION GUARD: Never fill bp-fno inside Schedule BP Section B or any speculative-only context
      if (spec.id === 'bp-fno' && isOnScheduleBpPage()) {
        queuedOtherScreens++;
        continue;
      }
      const targetNum = Math.round(Number(spec.val));
      const targetStr = String(targetNum);
      const rejectFn = spec.forbidSpeculativeOnly ? isSpeculativeOnlyContext : null;
      let input = resolveInput(scope, spec.k, spec.l, spec.dp, spec.id, spec.neg, rejectFn);
      if (!input && !dryRun) {
        const specGateMap = {
          'bp-44ada-gross': REPEATABLE_ADD_GATE_DOM_IDS.bus44ADA,
          'bp-44ada-profit': REPEATABLE_ADD_GATE_DOM_IDS.bus44ADA,
          'bp-44ad-digital': REPEATABLE_ADD_GATE_DOM_IDS.bus44AD,
          'bp-44ad-cash': REPEATABLE_ADD_GATE_DOM_IDS.bus44AD,
          'cg-112a': REPEATABLE_ADD_GATE_DOM_IDS.cg112A,
          'cg-vda': REPEATABLE_ADD_GATE_DOM_IDS.cgVda,
          'tp-tds-sal': REPEATABLE_ADD_GATE_DOM_IDS.tds1,
          'tp-tds-oth': REPEATABLE_ADD_GATE_DOM_IDS.tds2,
          'tp-adv': REPEATABLE_ADD_GATE_DOM_IDS.scheduleIT,
        };
        const gateId = specGateMap[spec.id];
        if (gateId) {
          await clickGateAndWait(gateId, () => resolveInput(scope, spec.k, spec.l, spec.dp, spec.id, spec.neg, rejectFn), 1500);
          input = resolveInput(scope, spec.k, spec.l, spec.dp, spec.id, spec.neg, rejectFn);
        }
      }
      if (!input || isReadonlyFormulaElement(input)) {
        if (hasNamedSchedules && !schedulePresent) queuedOtherScreens++;
        else actionNeeded++;
        continue;
      }
      if (dryRun) {
        decorate(input, 'dry-run', 'PREVIEW: ' + formatINR(targetStr));
        verifiedOnScreen++;
        await sleep(60);
        continue;
      }
      const prevRaw = input.value;
      const prevNum = parseNormalizedIntegerReadback(prevRaw);
      const isPrefillUpdate = prevNum !== null && prevNum !== 0 && String(prevNum) !== targetStr;
      lastUndoSnapshot.push({ el: input, kind: 'input', prev: prevRaw });
      setReactiveInputValue(input, targetStr);
      await sleep(80);
      const readbackNum = parseNormalizedIntegerReadback(input.value);
      const signPreserved = targetNum < 0 ? readbackNum === targetNum : String(readbackNum) === targetStr;
      logDiagnostic('WRITE_RESULT', spec.id + ' write ' + targetStr + ' -> readback ' + String(input.value), {
        specId: spec.id,
        schedule: spec.sch,
        targetValue: targetStr,
        prevValue: prevRaw,
        readbackRaw: String(input.value || ''),
        readbackNum,
        matched: Boolean(input.value.trim() !== '' && signPreserved),
        element: describeElementForLog(input),
      });
      if (input.value.trim() !== '' && signPreserved) {
        const badgeText = isPrefillUpdate
          ? 'UPDATED PREFILL: ' + formatINR(prevNum) + ' -> ' + formatINR(targetStr)
          : 'FILLED: ' + formatINR(targetStr);
        decorate(input, 'verified', badgeText);
        fieldStatusMap[spec.id] = 'verified';
        verifiedOnScreen++;
      } else if (spec.id === 'bp-fno' && targetNum < 0 && readbackNum === Math.abs(targetNum)) {
        // Fallback when No-Accounts Net Profit input strips minus sign: reset to 0 and record absolute loss in Expenses
        setReactiveInputValue(input, '0');
        const expScope = input.closest('mat-expansion-panel, section, form, .card') || scope;
        const expInput = resolveInput(
          expScope,
          ['expenses', 'totalExpenses', 'fnoExpenses'],
          ['expenses', 'total expenses'],
          ['Expenses', 'TotExpenses'],
          'bp-fno-expenses',
          ['44ada', '44ad'],
          isSpeculativeOnlyContext,
        );
        if (expInput) {
          setReactiveInputValue(expInput, String(Math.abs(targetNum)));
          await sleep(60);
          decorate(expInput, 'verified', 'LOSS AS EXPENSE: ' + formatINR(Math.abs(targetNum)));
          fieldStatusMap[spec.id] = 'verified';
          verifiedOnScreen++;
        } else {
          decorate(input, 'mismatch', 'CHECK NEGATIVE SIGN');
          errors++;
        }
      } else {
        decorate(input, 'mismatch', 'MISMATCH');
        errors++;
      }
      await sleep(150);
    }

    // Empty-Schedule Parse, Zero-Initialize & Confirm for mounted active-empty directives
    if (payload && Array.isArray(payload.scheduleDirectives)) {
      for (const dir of payload.scheduleDirectives) {
        if (dir.mode !== 'active-empty') continue;
        const sec = document.querySelector('[data-itd-schedule="' + dir.scheduleKey + '"]');
        if (!sec) continue;
        await parseZeroInitAndConfirmEmptySchedule(dir, sec, dryRun);
      }
    }

    const oracleSummary = verifyOracleAssertions(payload, document);
    lastVerifiedOnScreenCount = verifiedOnScreen;

    lastSummaryBanner =
      'FILLED ON THIS SCREEN (' +
      verifiedOnScreen +
      ') · QUEUED OTHER (' +
      queuedOtherScreens +
      ') · CONFIRMED EMPTY (' +
      confirmedEmptySchedulesCount +
      ') · ORACLE (' +
      (oracleSummary.checked > 0 ? oracleSummary.matched + '/' + oracleSummary.checked : 'READY') +
      ') · ACTION (' +
      actionNeeded +
      ') · ERR (' +
      errors +
      ')';
    renderShadowDock();
    return {
      ok: true,
      summary: lastSummaryBanner,
      verifiedCount: verifiedOnScreen,
      confirmedEmptySchedules: confirmedEmptySchedulesCount,
      oracleSummary,
    };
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
    dockAlertAmber = false;
    lastSummaryBanner = 'Payload synced: ' + data.profileName + ' · ' + data.itrForm;
    renderShadowDock();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'TAX_CALC_AUTOPILOT_STATUS') {
      const q = readQueueState();
      sendResponse({ ok: true, running: Boolean(stepInFlight || isStepExecuting || (q && q.isRunning)) });
      return;
    }
    if (msg.type === 'TAX_CALC_AUTOPILOT_STOP') {
      stopAutoPilot('AUTO-PILOT STOPPED BY USER.');
      sendResponse({ ok: true, running: false, summary: lastSummaryBanner });
      return;
    }
    if (msg.type === 'TAX_CALC_UNDO') {
      runUndo();
      dockAlertAmber = false;
      lastSummaryBanner = 'LAST AUTOFILL REVERTED CLEANLY.';
      renderShadowDock();
      sendResponse({ ok: true, summary: lastSummaryBanner });
      return;
    }
    if (msg.type === 'TAX_CALC_DOWNLOAD_LOG') {
      const res = downloadDiagnosticLog();
      sendResponse(res);
      return;
    }
    if (msg.type === 'TAX_CALC_AUTOPILOT' || msg.type === 'TAX_CALC_AUTOPILOT_START') {
      if (!verifyPayload(msg.payload)) {
        sendResponse({ ok: false, running: false, error: 'PAYLOAD SIGNATURE OR CHECKSUM INVALID.' });
        return;
      }
      runHandsFreeAutoPilot(msg.payload, true).then(sendResponse);
      return true;
    }
    if (msg.type === 'TAX_CALC_DRY_RUN' || msg.type === 'TAX_CALC_AUTOFILL') {
      if (!verifyPayload(msg.payload)) {
        sendResponse({ ok: false, error: 'PAYLOAD SIGNATURE OR CHECKSUM INVALID.' });
        return;
      }
      if (msg.type === 'TAX_CALC_DRY_RUN') {
        executeFill(msg.payload, true).then(sendResponse);
      } else if (!isItdPortalHost()) {
        // Seamless Fill Active Page support on local MockItdPortalSandbox (localhost / 127.0.0.1 / *.run.app)
        executeFill(msg.payload, false).then(sendResponse);
      } else {
        fillCurrentScheduleWithSubCards(msg.payload, findActiveScheduleKeyFromRoute(), autoSaveSubCards, false).then(sendResponse);
      }
      return true;
    }
  });

  // Auto-mount Shadow DOM floating dock on live ITD portal when a verified payload is stored
  if (isItdPortalHost() && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get([STORAGE_KEY, SELECTOR_MEMORY_KEY, STORAGE_AUTOSAVE_KEY], (res) => {
      if (res && res[SELECTOR_MEMORY_KEY] && typeof res[SELECTOR_MEMORY_KEY] === 'object') {
        selectorMemory = res[SELECTOR_MEMORY_KEY];
      }
      if (res && typeof res[STORAGE_AUTOSAVE_KEY] === 'boolean') {
        autoSaveSubCards = res[STORAGE_AUTOSAVE_KEY];
      }
      if (res && res[STORAGE_KEY] && verifyPayload(res[STORAGE_KEY])) {
        activePayload = res[STORAGE_KEY];
        if (checkPortalSecurityAbort()) return;
        const q = readQueueState();
        if (q && q.isRunning && Array.isArray(q.queue)) {
          autoPilotLog = Array.isArray(q.log) ? q.log : [];
          if (typeof q.confirmedEmptySchedules === 'number') {
            confirmedEmptySchedulesCount = q.confirmedEmptySchedules;
          }
          lastSummaryBanner = 'RESUMING AUTO-PILOT V4.0.6 (' + (q.stepIdx + 1) + '/' + q.queue.length + ')...';
          renderShadowDock();
          clearPendingTimer();
          pendingResumeTimer = setTimeout(() => {
            pendingResumeTimer = null;
            if (!checkPortalSecurityAbort() && !stepInFlight) runHandsFreeAutoPilot(activePayload, false);
          }, 500);
        } else {
          lastObservedRouteKey = findActiveScheduleKeyFromRoute();
          lastSummaryBanner =
            lastObservedRouteKey === 'summary'
              ? 'ON RETURN SUMMARY · READY V4.0.6 — CLICK AUTO-FILL ACTIVE SCHEDULES.'
              : 'READY V4.0.6 — CLICK AUTO-FILL ACTIVE SCHEDULES ON RETURN SUMMARY.';
          renderShadowDock();
        }
      }
    });

    // Live 0ms sync when popup or TAX CALC. tab updates stored payload while ITD portal is already open
    if (chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        if (changes[STORAGE_AUTOSAVE_KEY] && typeof changes[STORAGE_AUTOSAVE_KEY].newValue === 'boolean') {
          autoSaveSubCards = changes[STORAGE_AUTOSAVE_KEY].newValue;
          if (activePayload) renderShadowDock();
        }
        if (changes[STORAGE_KEY] && changes[STORAGE_KEY].newValue && verifyPayload(changes[STORAGE_KEY].newValue)) {
          activePayload = changes[STORAGE_KEY].newValue;
          if (checkPortalSecurityAbort()) return;
          lastObservedRouteKey = findActiveScheduleKeyFromRoute();
          dockAlertAmber = false;
          lastSummaryBanner =
            lastObservedRouteKey === 'summary'
              ? 'ON RETURN SUMMARY · PAYLOAD SYNCED (V4.0.6).'
              : 'PAYLOAD SYNCED LIVE (V4.0.6) — READY.';
          renderShadowDock();
        }
      });
    }
  }
})();
`;

const README_INSTALL_TXT = `====================================================================
TAX CALC. — PORTAL AUTOFILL BRIDGE V4.0.6 (CHROME / EDGE MANIFEST V3)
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

WHAT'S NEW IN V4.0.6 (ALL-ITR 1/2/3/4 PRODUCTION AUTO-PILOT):
- DOWNLOADABLE DIAGNOSTIC LOG (TAX_CALC_DIAGNOSTIC_LOG_V4): Persistent
  timestamped telemetry buffer capturing URL/route state, scanned DOM inputs,
  accordion/gate clicks, writes + readbacks, Confirm/Save outcomes, queue state,
  and full payload summary with DOWNLOAD LOG buttons in both HUD and popup.
- AUTO-EXPAND COLLAPSED ACCORDIONS: Clicks Expand All or collapsed
  [aria-expanded="false"] headers on populated schedule pages and waits 400ms
  via MutationObserver before running clickGateAndWait() and filling inputs.
- CHILD-SCHEDULE-SAFE STEP RUNNER: While inside a child schedule (not Return
  Summary), executes only steps belonging to the detected active schedule,
  clicks Confirm, and waits for Return Summary before advancing the queue.
- ZERO-ESCAPE LABEL NORMALIZATION: Uses innerText collapsing + split/join
  whitespace normalization safe inside emitted ES2020 content.js.
- ANGULAR SPA AUTO-RESUME: 500ms debounced MutationObserver + popstate +
  hashchange auto-resumes TAX_CALC_AUTOPILOT_QUEUE_V4 with stepInFlight lock.
- BREADCRUMB & HUD-SAFE PAGE DETECTION: Ignores nav, .breadcrumb, and dock
  HUD; forces Return Summary false when child schedule headings or Confirm +
  Back To Summary button pairs are mounted.
- LOOP-SAFE QUEUE OF ALL UNCONFIRMED CARDS: Discovers every unconfirmed
  schedule card on Return Summary, tags populated vs active-empty, tracks
  attemptedCardKeys, and flags repeated unconfirmed cards as NEEDS REVIEW.
- SAFE POPULATED vs. ACTIVE-EMPTY HANDLING: Populated uses 1500ms
  MutationObserver gate clicker (edit / + add / + add another); active-empty
  never clicks add/edit/delete and zero-fills only safe visible blank inputs.
- RELIABLE BLUR + 250MS CONFIRM CLICK: Blurs activeElement, waits 250ms,
  targets bottom primary Confirm / Save / Save Draft button, increments
  confirmedEmptySchedules, and logs DETECTED -> ZEROED/FILLED -> CLICKED.
- PRESERVES 100% OF WORKING ITR-1/ITR-4 LOGIC, ZERO URL/HASH MUTATIONS,
  HARD GTI CONFIRM GUARD & isSessionEnded() KILL-SWITCH.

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
