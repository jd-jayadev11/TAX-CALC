import { CANONICAL_CHECKSUM_FN_SOURCE, type SignedAutofillPayload } from './autofillEngine';
import { getSchemaForForm, type ItrFormCode } from './itdSchemaRegistry';
import { downloadZipArchive, type ZipFileEntry } from '../utils/zipBuilder';

const ALL_FORM_CODES: readonly ItrFormCode[] = ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4'];

const SERIALIZED_SCHEMA_REGISTRY = JSON.stringify(
  ALL_FORM_CODES.flatMap((form) =>
    getSchemaForForm(form).map((entry) => ({
      form,
      scheduleKey: entry.scheduleKey,
      itdScheduleName: entry.itdScheduleName,
      angularRoute: entry.angularRoute,
      addGateDomIds: [...entry.addGateDomIds],
      readonlyFormulaKeys: [...entry.readonlyFormulaKeys],
    })),
  ),
);

const SERIALIZED_READONLY_PATHS_BY_FORM = JSON.stringify(
  Object.fromEntries(
    ALL_FORM_CODES.map((form) => {
      const set = new Set<string>();
      for (const entry of getSchemaForForm(form)) {
        for (const k of entry.readonlyFormulaKeys) {
          set.add(k);
          set.add(k.toLowerCase());
        }
      }
      return [form, Array.from(set)];
    }),
  ),
);

/**
 * TAX CALC. ITD Auto-Pilot (MV3) — V5.1.0 Live DOM Introspection Engine.
 * Packages a zero-dependency Chrome/Edge Manifest V3 extension archive
 * (`TAX_CALC_ITD_Autofill_Extension_MV3.zip`) directly in the browser.
 *
 * All emitted popup.js and contentScript.js code is pure ES2020 JavaScript
 * with zero TypeScript syntax, zero regex backslash escapes, zero innerHTML
 * with dynamic data, and zero window.location URL mutations.
 */

export const EXTENSION_VERSION = '5.1.0';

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
  <title>Tax Calc Auto-Pilot v${EXTENSION_VERSION}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 340px;
      background: #111214;
      color: #f3f4f6;
      font-family: "Plus Jakarta Sans", "Montserrat", system-ui, -apple-system, sans-serif;
      padding: 16px;
      font-size: 13px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
    }
    .brand {
      font-family: "Montserrat", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: #f9fafb;
    }
    .version-pill {
      font-family: "Plus Jakarta Sans", "Montserrat", system-ui, -apple-system, sans-serif;
      font-size: 11px;
      font-weight: 600;
      color: #d1d5db;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.08);
      padding: 2px 8px;
      border-radius: 999px;
      font-variant-numeric: tabular-nums;
    }
    .status-card {
      background: #181a1e;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 12px;
    }
    .profile-meta {
      min-width: 0;
      font-size: 13px;
      font-weight: 600;
      color: #f3f4f6;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .integrity-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .integrity-badge.ok { color: #22c55e; }
    .integrity-badge.warn { color: #f59e0b; }
    .integrity-badge.err { color: #ef4444; }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: currentColor;
      flex-shrink: 0;
    }
    .metrics-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-top: 10px;
      border-top: 1px solid rgba(255, 255, 255, 0.06);
    }
    .metric {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
    }
    .metric-label {
      font-size: 11px;
      font-weight: 500;
      color: #9ca3af;
    }
    .metric-val {
      font-family: "Montserrat", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      font-size: 17px;
      font-weight: 600;
      color: #f9fafb;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }
    button {
      font-family: "Plus Jakarta Sans", "Montserrat", system-ui, -apple-system, sans-serif;
      border: 1px solid rgba(255, 255, 255, 0.08);
      background: #181a1e;
      color: #e5e7eb;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
    }
    button:hover {
      background: #22252b;
      border-color: rgba(255, 255, 255, 0.16);
    }
    button.primary {
      width: 100%;
      height: 40px;
      border-radius: 10px;
      border-color: transparent;
      background: #e8b068;
      color: #111214;
      font-size: 13.5px;
      font-weight: 600;
      margin-bottom: 10px;
    }
    button.primary:hover {
      background: #efb973;
      border-color: transparent;
    }
    button.primary.running {
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid rgba(239, 68, 68, 0.38);
      color: #f87171;
    }
    button.primary.running:hover {
      background: rgba(239, 68, 68, 0.22);
    }
    .secondary-row {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .secondary-row button {
      height: 34px;
      border-radius: 9px;
      font-size: 12px;
      font-weight: 500;
      padding: 0 8px;
      white-space: nowrap;
    }
    #status {
      font-size: 12px;
      line-height: 1.45;
      color: #9ca3af;
      word-break: break-word;
      min-height: 18px;
    }
    #status.warn { color: #f59e0b; }
    #status.err { color: #f87171; }
  </style>
</head>
<body>
  <div class="header">
    <h1 class="brand">Tax Calc Auto-Pilot</h1>
    <span class="version-pill">v${EXTENSION_VERSION}</span>
  </div>

  <div class="status-card">
    <div class="card-top">
      <div class="profile-meta" id="profile-summary">No profile synced</div>
      <div class="integrity-badge warn" id="checksum-state">
        <span class="dot"></span>
        <span id="checksum-label">Not synced</span>
      </div>
    </div>
    <div class="metrics-row">
      <div class="metric">
        <span class="metric-label">Entries</span>
        <span class="metric-val" id="entry-count">0</span>
      </div>
      <div class="metric">
        <span class="metric-label">Verified</span>
        <span class="metric-val" id="verified-count">0</span>
      </div>
      <div class="metric">
        <span class="metric-label">Empty</span>
        <span class="metric-val" id="empty-confirmed">0</span>
      </div>
    </div>
  </div>

  <button id="btn-autopilot" class="primary">Start Auto-Pilot</button>

  <div class="secondary-row">
    <button id="btn-sync">Sync tab</button>
    <button id="btn-dryrun">Dry-run</button>
    <button id="btn-download-log">Export log</button>
  </div>

  <div id="status">Open Tax Calc and click Sync tab.</div>

  <script src="popup.js"></script>
</body>
</html>`;

const POPUP_JS = `(() => {
  'use strict';

  const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1';
  const STORAGE_KEY = 'TAX_CALC_ITD_PAYLOAD_V5';

  const profileSummaryEl = document.getElementById('profile-summary');
  const checksumStateEl = document.getElementById('checksum-state');
  const checksumLabelEl = document.getElementById('checksum-label');
  const entryCountEl = document.getElementById('entry-count');
  const verifiedCountEl = document.getElementById('verified-count');
  const emptyConfirmedEl = document.getElementById('empty-confirmed');
  const autopilotBtn = document.getElementById('btn-autopilot');
  const statusEl = document.getElementById('status');

  let isQueueRunning = false;

  function setStatus(msg, tone) {
    if (!statusEl) return;
    statusEl.textContent = String(msg || '');
    statusEl.className = tone === 'err' ? 'err' : tone === 'warn' ? 'warn' : '';
  }

  function setRunningState(running) {
    isQueueRunning = Boolean(running);
    if (!autopilotBtn) return;
    if (isQueueRunning) {
      autopilotBtn.textContent = 'Stop Auto-Pilot';
      autopilotBtn.className = 'primary running';
    } else {
      autopilotBtn.textContent = 'Start Auto-Pilot';
      autopilotBtn.className = 'primary';
    }
  }

  ${CANONICAL_CHECKSUM_FN_SOURCE}

  function unwrapPayloadInput(candidate) {
    if (typeof candidate === 'string') {
      const rawStr = candidate.trim();
      if (!rawStr) return { ok: false, error: 'Empty payload string.' };
      try {
        return { ok: true, rawJson: rawStr, parsed: JSON.parse(rawStr) };
      } catch (e) {
        return { ok: false, error: 'Invalid payload JSON.' };
      }
    }
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      if (typeof candidate.rawJson === 'string') {
        const rawStr = candidate.rawJson.trim();
        if (!rawStr) return { ok: false, error: 'Empty rawJson wrapper.' };
        try {
          return { ok: true, rawJson: rawStr, parsed: JSON.parse(rawStr) };
        } catch (e) {
          return { ok: false, error: 'Corrupt rawJson wrapper.' };
        }
      }
      return { ok: true, rawJson: JSON.stringify(candidate), parsed: candidate };
    }
    return { ok: false, error: 'Payload is not a valid object.' };
  }

  function verifyPayload(candidate) {
    const unwrapped = unwrapPayloadInput(candidate);
    if (!unwrapped.ok) return unwrapped;
    const payload = unwrapped.parsed;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'Payload is not a valid object.' };
    }
    if (payload.magic !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridge magic.' };
    }
    if (payload.bridgeVersion !== undefined && payload.bridgeVersion !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridgeVersion.' };
    }
    if (typeof payload.checksum !== 'string' || payload.checksum.length !== 16) {
      return { ok: false, error: 'Missing 16-char checksum.' };
    }
    const actual = computePayloadChecksum(payload);
    if (actual !== payload.checksum) {
      return {
        ok: false,
        error: 'Checksum mismatch: got ' + actual.slice(0, 8) + ', expected ' + payload.checksum.slice(0, 8),
      };
    }
    return { ok: true, payload: payload, rawJson: unwrapped.rawJson };
  }

  function formatRegimeLabel(regime) {
    const r = String(regime || '').toLowerCase();
    if (r === 'old') return 'Old';
    if (r === 'new') return 'New';
    return r ? r.charAt(0).toUpperCase() + r.slice(1) : '-';
  }

  function renderPayload(payload, badgeText, badgeTone) {
    if (!payload) {
      if (profileSummaryEl) profileSummaryEl.textContent = 'No profile synced';
      if (entryCountEl) entryCountEl.textContent = '0';
      if (checksumStateEl) checksumStateEl.className = 'integrity-badge ' + (badgeTone || 'warn');
      if (checksumLabelEl) checksumLabelEl.textContent = badgeText || 'Not synced';
      return;
    }
    const name = String(payload.profileName || 'Profile');
    const form = String(payload.formCode || payload.itrForm || 'ITR');
    const regime = formatRegimeLabel(payload.regime);
    if (profileSummaryEl) {
      profileSummaryEl.textContent = name + ' · ' + form + ' · ' + regime;
    }
    if (entryCountEl) {
      entryCountEl.textContent = Array.isArray(payload.entries) ? String(payload.entries.length) : '0';
    }
    if (checksumStateEl) checksumStateEl.className = 'integrity-badge ' + (badgeTone || 'ok');
    if (checksumLabelEl) checksumLabelEl.textContent = badgeText || 'Verified';
  }

  function renderMetrics(metrics) {
    if (!metrics) return;
    if (verifiedCountEl) {
      verifiedCountEl.textContent = String(metrics.verifiedCount || 0);
    }
    if (emptyConfirmedEl) {
      emptyConfirmedEl.textContent = String(metrics.confirmedEmptySchedules || 0);
    }
    setRunningState(Boolean(metrics.isRunning));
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

  async function saveVerifiedWrapper(rawJson, payload, source) {
    const wrapper = {
      rawJson: rawJson,
      syncedAt: Date.now(),
      source: source || 'sync-tab',
    };
    await chrome.storage.local.set({ [STORAGE_KEY]: wrapper });
    renderPayload(payload, 'Verified', 'ok');
    return wrapper;
  }

  async function loadBundledPayloadIfPresent() {
    try {
      const url = chrome.runtime.getURL('default_payload.json');
      const res = await fetch(url);
      if (!res.ok) return null;
      const rawJson = await res.text();
      const check = verifyPayload(rawJson);
      if (!check.ok) {
        setStatus('Bundled payload failed check: ' + check.error, 'err');
        return null;
      }
      await saveVerifiedWrapper(check.rawJson, check.payload, 'bundled');
      setStatus('Loaded bundled payload for ' + check.payload.profileName + '.', '');
      return check;
    } catch (e) {
      return null;
    }
  }

  function isItdPortalUrl(urlStr) {
    return String(urlStr || '').toLowerCase().includes('incometax.gov.in');
  }

  function writeRawJsonToTabLocalStorage(tabId, rawJson) {
    return new Promise((resolve) => {
      if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        resolve(false);
        return;
      }
      try {
        chrome.scripting.executeScript(
          {
            target: { tabId: tabId },
            func: (key, value) => {
              try {
                window.localStorage.setItem(key, value);
                return true;
              } catch (e) {
                return false;
              }
            },
            args: [STORAGE_KEY, rawJson],
          },
          () => {
            if (chrome.runtime.lastError) {
              resolve(false);
              return;
            }
            resolve(true);
          },
        );
      } catch (e) {
        resolve(false);
      }
    });
  }

  function broadcastRawJsonToItdTabs(rawJson) {
    return new Promise((resolve) => {
      chrome.tabs.query(
        { url: ['https://incometax.gov.in/*', 'https://*.incometax.gov.in/*'] },
        (tabs) => {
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
            writeRawJsonToTabLocalStorage(t.id, rawJson);
            chrome.tabs.sendMessage(
              t.id,
              { type: 'TAX_CALC_LOAD_SIGNED_PAYLOAD', rawJson: rawJson },
              () => {
                if (!chrome.runtime.lastError) {
                  sent++;
                }
                remaining--;
                if (remaining === 0) resolve(sent);
              },
            );
          }
        },
      );
    });
  }

  function extractRawJsonFromAllFrames(tabId) {
    return new Promise((resolve) => {
      if (!chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        resolve({ ok: false, error: 'Scripting permission unavailable.' });
        return;
      }
      chrome.scripting.executeScript(
        {
          target: { tabId: tabId, allFrames: true },
          world: 'MAIN',
          func: (key) => {
            try {
              const stored = window.localStorage.getItem(key);
              if (stored && typeof stored === 'string') return stored;
              if (window.TAX_CALC_LIVE_PAYLOAD) {
                return JSON.stringify(window.TAX_CALC_LIVE_PAYLOAD);
              }
              return null;
            } catch (e) {
              return null;
            }
          },
          args: [STORAGE_KEY],
        },
        (results) => {
          if (chrome.runtime.lastError) {
            resolve({
              ok: false,
              error: chrome.runtime.lastError.message || 'Could not inspect tab frames.',
            });
            return;
          }
          if (!Array.isArray(results)) {
            resolve({ ok: false, error: 'No frames returned from active tab.' });
            return;
          }
          let lastError = '';
          for (let i = 0; i < results.length; i++) {
            const rawStr = results[i] && results[i].result;
            if (typeof rawStr !== 'string' || !rawStr.trim()) continue;
            const check = verifyPayload(rawStr);
            if (check.ok) {
              resolve({ ok: true, payload: check.payload, rawJson: check.rawJson });
              return;
            }
            lastError = check.error;
          }
          resolve({
            ok: false,
            error: lastError || 'No signed payload found on this tab.',
          });
        },
      );
    });
  }

  async function refreshFromStorageAndTab() {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const entry = stored ? stored[STORAGE_KEY] : null;
    if (entry) {
      const check = verifyPayload(entry);
      if (check.ok) {
        renderPayload(check.payload, 'Verified', 'ok');
        setStatus('Ready to run on eportal.incometax.gov.in.', '');
      } else {
        renderPayload(null, 'Invalid', 'err');
        setStatus(check.error, 'err');
      }
    } else {
      const bundled = await loadBundledPayloadIfPresent();
      if (!bundled) {
        renderPayload(null, 'Not synced', 'warn');
        setStatus('Open Tax Calc and click Sync tab.', '');
      }
    }

    const tab = await getActiveTab();
    if (tab && tab.id) {
      const state = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_GET_STATE' });
      if (state && state.ok) {
        renderMetrics(state.queueState);
        if (state.statusText && entry && state.statusText !== 'Ready.') {
          const lower = String(state.statusText).toLowerCase();
          const tone = lower.includes('mismatch') || lower.includes('failed') || lower.includes('halted')
            ? 'err'
            : lower.includes('no signed payload') || lower.includes('stopped')
              ? 'warn'
              : '';
          setStatus(state.statusText, tone);
        }
      }
    }
  }

  async function runTabCommand(commandType, label) {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('No active browser tab found.', 'warn');
      return;
    }
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const rawEntry = stored ? stored[STORAGE_KEY] : null;
    let rawJson = null;
    if (rawEntry) {
      const check = verifyPayload(rawEntry);
      if (check.ok) {
        rawJson = check.rawJson;
      } else if (commandType !== 'TAX_CALC_V5_STOP_AUTOPILOT') {
        setStatus(check.error, 'err');
        return;
      }
    }
    const resp = await sendTabMessage(tab.id, { type: commandType, rawJson: rawJson });
    if (!resp.ok) {
      setStatus(label + ' failed: ' + (resp.error || 'Unknown error.'), 'err');
      return;
    }
    if (resp.queueState) renderMetrics(resp.queueState);
    setStatus(resp.message || label + ' completed.', '');
  }

  document.getElementById('btn-sync').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('No active browser tab found.', 'warn');
      return;
    }

    // On ITD portal tab: read chrome.storage.local FIRST (never prefer stale ITD localStorage).
    if (isItdPortalUrl(tab.url)) {
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      const candidate = stored ? stored[STORAGE_KEY] : null;
      if (!candidate) {
        setStatus('Open Tax Calc and click Sync tab.', 'warn');
        return;
      }
      const check = verifyPayload(candidate);
      if (!check.ok) {
        renderPayload(null, 'Invalid', 'err');
        setStatus(check.error, 'err');
        return;
      }
      renderPayload(check.payload, 'Verified', 'ok');
      await writeRawJsonToTabLocalStorage(tab.id, check.rawJson);
      const sendResp = await sendTabMessage(tab.id, {
        type: 'TAX_CALC_LOAD_SIGNED_PAYLOAD',
        rawJson: check.rawJson,
      });
      if (!sendResp.ok) {
        setStatus('Saved in storage. Reload ITD tab to connect.', 'warn');
        return;
      }
      if (sendResp.queueState) renderMetrics(sendResp.queueState);
      setStatus('Synced ' + check.payload.profileName + ' to ITD tab.', '');
      return;
    }

    // On Tax Calc tab: read raw JSON directly from active tab frames and verify without mutating.
    const frameCheck = await extractRawJsonFromAllFrames(tab.id);
    if (!frameCheck.ok || !frameCheck.rawJson) {
      const fallback = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_PULL_PAGE_PAYLOAD' });
      if (!fallback || !fallback.ok || (!fallback.rawJson && !fallback.payload)) {
        const msg = (frameCheck && frameCheck.error) || (fallback && fallback.error) || 'No signed payload found on this tab.';
        setStatus(msg, msg.includes('Checksum mismatch') ? 'err' : 'warn');
        return;
      }
      const fbCheck = verifyPayload(fallback.rawJson || fallback.payload);
      if (!fbCheck.ok) {
        setStatus(fbCheck.error, 'err');
        return;
      }
      await saveVerifiedWrapper(fbCheck.rawJson, fbCheck.payload, 'sync-tab');
      const fbCount = await broadcastRawJsonToItdTabs(fbCheck.rawJson);
      setStatus(
        fbCount > 0
          ? 'Synced ' + fbCheck.payload.profileName + ' to ' + fbCount + ' ITD tab(s).'
          : 'Synced ' + fbCheck.payload.profileName + '. Open ITD portal to start.',
        '',
      );
      return;
    }

    await saveVerifiedWrapper(frameCheck.rawJson, frameCheck.payload, 'sync-tab');
    const itdCount = await broadcastRawJsonToItdTabs(frameCheck.rawJson);
    setStatus(
      itdCount > 0
        ? 'Synced ' + frameCheck.payload.profileName + ' to ' + itdCount + ' ITD tab(s).'
        : 'Synced ' + frameCheck.payload.profileName + '. Open ITD portal to start.',
      '',
    );
  });

  autopilotBtn.addEventListener('click', () => {
    if (isQueueRunning) {
      runTabCommand('TAX_CALC_V5_STOP_AUTOPILOT', 'Stop');
    } else {
      runTabCommand('TAX_CALC_V5_START_AUTOPILOT', 'Auto-Pilot');
    }
  });

  document.getElementById('btn-dryrun').addEventListener('click', () => {
    runTabCommand('TAX_CALC_V5_DRY_RUN', 'Dry-run');
  });

  document.getElementById('btn-download-log').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
      setStatus('Open the ITD portal tab to export logs.', 'warn');
      return;
    }
    const resp = await sendTabMessage(tab.id, { type: 'TAX_CALC_V5_EXPORT_LOG' });
    if (!resp || !resp.ok || !resp.logJson) {
      setStatus((resp && resp.error) || 'Could not export diagnostic log.', 'warn');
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
    setStatus('Exported diagnostic JSON log.', '');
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

  // Dynamic schema registry embedded directly from src/extension/itdSchemaRegistry.ts (all 4 ITR forms).
  const SCHEMA_REGISTRY = ${SERIALIZED_SCHEMA_REGISTRY};
  const READONLY_PATHS_BY_FORM = ${SERIALIZED_READONLY_PATHS_BY_FORM};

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
    'PARTA_BS',
    'PARTA_OI',
    'ScheduleCYLA',
    'ScheduleBFLA',
    'ScheduleCFL',
    'ScheduleSI',
    'ScheduleEI',
    'ScheduleSPI',
    'SchedulePTI',
    'ScheduleIF',
    'Schedule5A',
    'ScheduleFSI',
    'ScheduleTR',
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
    'PARTA_PL_Gr269',
    'PARTA_PL_Gr293',
    'PARTA_PL_Gr309',
    'NoBooksOfAccPL',
    'Sch80DInsDtls',
    'Schedule80CDtls',
    // Verified AY 2026-27 ITR-1 & ITR-4 subform markers (21 total)
    'AllwncExemptUs10Dtls',
    'PropertyDetails.0',
    'ScheduleUs24BDtls',
    'OthersIncDtlsOthSrc',
    'Income_From_BP',
    'NatOfBus44AD',
    'NatOfBus44ADA',
    'NatOfBus44AE',
    'GoodsDtlsUs44AE',
    'FinanclPartclrOfBusiness',
    'TurnoverGrsRcptForGSTIN',
    'ExemptUs10Dtls',
    'ExemptIncAgriOthUs10Dtls',
    'personal_information-contact',
    'Sec80CCD2',
    'TDSonSalary',
    'TDSonOthThanSal',
    'TDS3Details',
    'ScheduleTCS',
    'TaxPayment',
    'LTCG112A',
    'Income_From_Salary',
    'Income_From_HP',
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

  const MAX_TRACE_ENTRIES = 800;

  function redactValueForLog(value) {
    if (value === null || value === undefined || value === '') {
      return { redacted: true, present: false, length: 0 };
    }
    const s = String(value);
    return { redacted: true, present: true, length: s.length };
  }

  function loadTrace() {
    try {
      const raw = sessionStorage.getItem(DIAG_LOG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) executionTrace = parsed.slice(-MAX_TRACE_ENTRIES);
      }
    } catch (e) {
      // ignore storage errors
    }
  }

  function saveTrace() {
    try {
      sessionStorage.setItem(DIAG_LOG_KEY, JSON.stringify(executionTrace.slice(-MAX_TRACE_ENTRIES)));
    } catch (e) {
      // Quota fallback: keep most recent entries including recent snapshots.
      try {
        sessionStorage.setItem(DIAG_LOG_KEY, JSON.stringify(executionTrace.slice(-250)));
      } catch (e2) {
        // ignore quota errors
      }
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
    if (executionTrace.length > MAX_TRACE_ENTRIES) {
      executionTrace = executionTrace.slice(-MAX_TRACE_ENTRIES);
    }
    saveTrace();
  }

  function defaultQueueState() {
    return {
      isRunning: false,
      attemptedCardKeys: [],
      confirmedEmptySchedules: 0,
      verifiedCount: 0,
      pendingSubformFill: null,
      pendingSubformStack: [],
      lastPayloadChecksum: null,
      visitedSchedules: [],
      savedVerifiedSchedules: [],
      blockedSchedules: [],
      fieldsMatchedCount: 0,
      fieldsWrittenCount: 0,
      fieldsReadbackVerifiedCount: 0,
      fieldsFailedCount: 0,
      childSubformsPending: [],
      childSubformsCompleted: [],
      completedChildFieldIds: [],
      verifiedChildRecords: [],
      healedErrorSignatures: [],
      priorityScheduleTokens: [],
      skippedSchedules: [],
      runOutcome: 'idle',
    };
  }

  function normalizeQueueState(parsed) {
    const rawStack = Array.isArray(parsed && parsed.pendingSubformStack) ? parsed.pendingSubformStack.filter((x) => x && typeof x === 'object') : [];
    const legacyPending = parsed && parsed.pendingSubformFill && typeof parsed.pendingSubformFill === 'object'
      ? parsed.pendingSubformFill
      : null;
    const stack = rawStack.length > 0 ? rawStack : (legacyPending ? [legacyPending] : []);
    return {
      isRunning: Boolean(parsed && parsed.isRunning),
      attemptedCardKeys: Array.isArray(parsed && parsed.attemptedCardKeys) ? parsed.attemptedCardKeys : [],
      confirmedEmptySchedules: Number((parsed && parsed.confirmedEmptySchedules) || 0),
      verifiedCount: Number((parsed && parsed.verifiedCount) || 0),
      pendingSubformFill: legacyPending || (stack.length > 0 ? stack[stack.length - 1] : null),
      pendingSubformStack: stack,
      lastPayloadChecksum: parsed && typeof parsed.lastPayloadChecksum === 'string' && parsed.lastPayloadChecksum
        ? parsed.lastPayloadChecksum
        : null,
      visitedSchedules: Array.isArray(parsed && parsed.visitedSchedules) ? parsed.visitedSchedules : [],
      savedVerifiedSchedules: Array.isArray(parsed && parsed.savedVerifiedSchedules) ? parsed.savedVerifiedSchedules : [],
      blockedSchedules: Array.isArray(parsed && parsed.blockedSchedules) ? parsed.blockedSchedules : [],
      fieldsMatchedCount: Number((parsed && parsed.fieldsMatchedCount) || 0),
      fieldsWrittenCount: Number((parsed && parsed.fieldsWrittenCount) || 0),
      fieldsReadbackVerifiedCount: Number((parsed && parsed.fieldsReadbackVerifiedCount) || 0),
      fieldsFailedCount: Number((parsed && parsed.fieldsFailedCount) || 0),
      childSubformsPending: Array.isArray(parsed && parsed.childSubformsPending) ? parsed.childSubformsPending : [],
      childSubformsCompleted: Array.isArray(parsed && parsed.childSubformsCompleted) ? parsed.childSubformsCompleted : [],
      completedChildFieldIds: Array.isArray(parsed && parsed.completedChildFieldIds) ? parsed.completedChildFieldIds : [],
      verifiedChildRecords: Array.isArray(parsed && parsed.verifiedChildRecords) ? parsed.verifiedChildRecords : [],
      healedErrorSignatures: Array.isArray(parsed && parsed.healedErrorSignatures) ? parsed.healedErrorSignatures : [],
      priorityScheduleTokens: Array.isArray(parsed && parsed.priorityScheduleTokens) ? parsed.priorityScheduleTokens : [],
      skippedSchedules: Array.isArray(parsed && parsed.skippedSchedules) ? parsed.skippedSchedules : [],
      runOutcome: parsed && typeof parsed.runOutcome === 'string' && parsed.runOutcome ? parsed.runOutcome : 'idle',
    };
  }

  function addUniqueString(arr, val) {
    const out = Array.isArray(arr) ? arr.slice() : [];
    const s = String(val || '').trim();
    if (s && out.indexOf(s) === -1) out.push(s);
    return out;
  }

  function removeString(arr, val) {
    const s = String(val || '').trim();
    if (!Array.isArray(arr)) return [];
    return arr.filter((item) => item !== s);
  }

  function recordVisitedSchedule(q, scheduleKey) {
    if (!scheduleKey) return q;
    q.visitedSchedules = addUniqueString(q.visitedSchedules, scheduleKey);
    return q;
  }

  function recordBlockedSchedule(q, info) {
    const key = String((info && info.scheduleKey) || 'unknown');
    const existing = Array.isArray(q.blockedSchedules) ? q.blockedSchedules : [];
    const filtered = existing.filter((b) => b && b.scheduleKey !== key);
    filtered.push({
      scheduleKey: key,
      parentScheduleKey: info && info.parentScheduleKey ? String(info.parentScheduleKey) : null,
      reason: String((info && info.reason) || 'blocked'),
      scopedCount: Number((info && info.scopedCount) || 0),
      matchedCount: Number((info && info.matchedCount) || 0),
      wroteCount: Number((info && info.wroteCount) || 0),
      readbackVerifiedCount: Number((info && info.readbackVerifiedCount) || 0),
      unmatchedCount: Number((info && info.unmatchedCount) || 0),
      verificationFailedCount: Number((info && info.verificationFailedCount) || 0),
      ts: new Date().toISOString(),
    });
    q.blockedSchedules = filtered;
    q.savedVerifiedSchedules = removeString(q.savedVerifiedSchedules, key);
    return q;
  }

  function recordSavedVerifiedSchedule(q, scheduleKey) {
    const key = String(scheduleKey || '').trim();
    if (!key) return q;
    q.savedVerifiedSchedules = addUniqueString(q.savedVerifiedSchedules, key);
    q.blockedSchedules = (Array.isArray(q.blockedSchedules) ? q.blockedSchedules : []).filter(
      (b) => b && b.scheduleKey !== key,
    );
    return q;
  }

  function readQueueState() {
    try {
      const raw = sessionStorage.getItem(QUEUE_KEY);
      if (!raw) return defaultQueueState();
      return normalizeQueueState(JSON.parse(raw));
    } catch (e) {
      return defaultQueueState();
    }
  }

  function persistQueueToChromeStorage(clean) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && typeof chrome.storage.local.set === 'function') {
        const obj = {};
        obj[QUEUE_KEY] = clean;
        const p = chrome.storage.local.set(obj);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) {
      // ignore storage errors
    }
  }

  async function hydrateQueueStateFromStorage() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && typeof chrome.storage.local.get === 'function') {
        const stored = await chrome.storage.local.get(QUEUE_KEY);
        const parsed = stored && stored[QUEUE_KEY];
        if (parsed && typeof parsed === 'object') {
          const clean = normalizeQueueState(parsed);
          try {
            sessionStorage.setItem(QUEUE_KEY, JSON.stringify(clean));
          } catch (e) {
            // ignore
          }
          return clean;
        }
      }
    } catch (e) {
      // ignore storage errors
    }
    return readQueueState();
  }

  function writeQueueState(next) {
    const clean = normalizeQueueState(next);
    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(clean));
    } catch (e) {
      // ignore
    }
    persistQueueToChromeStorage(clean);
    updateHud();
    return clean;
  }

  function resetQueueForNewRun(checksum, isRunning) {
    return writeQueueState({
      isRunning: Boolean(isRunning),
      attemptedCardKeys: [],
      confirmedEmptySchedules: 0,
      verifiedCount: 0,
      pendingSubformFill: null,
      pendingSubformStack: [],
      lastPayloadChecksum: checksum || null,
      visitedSchedules: [],
      savedVerifiedSchedules: [],
      blockedSchedules: [],
      fieldsMatchedCount: 0,
      fieldsWrittenCount: 0,
      fieldsReadbackVerifiedCount: 0,
      fieldsFailedCount: 0,
      childSubformsPending: [],
      childSubformsCompleted: [],
      completedChildFieldIds: [],
      verifiedChildRecords: [],
      healedErrorSignatures: [],
      priorityScheduleTokens: [],
      skippedSchedules: [],
      runOutcome: isRunning ? 'running' : 'idle',
    });
  }

  function syncQueueChecksumIfChanged(newChecksum) {
    if (!newChecksum || typeof newChecksum !== 'string') return;
    const q = readQueueState();
    if (q.lastPayloadChecksum && q.lastPayloadChecksum !== newChecksum) {
      logEvent('queue_reset_checksum_changed', {
        prev: q.lastPayloadChecksum.slice(0, 8),
        next: newChecksum.slice(0, 8),
      });
      resetQueueForNewRun(newChecksum, false);
    } else if (!q.lastPayloadChecksum) {
      q.lastPayloadChecksum = newChecksum;
      writeQueueState(q);
    }
  }

  ${CANONICAL_CHECKSUM_FN_SOURCE}

  function unwrapPayloadInput(candidate) {
    if (typeof candidate === 'string') {
      const rawStr = candidate.trim();
      if (!rawStr) return { ok: false, error: 'Empty payload string.' };
      try {
        return { ok: true, rawJson: rawStr, parsed: JSON.parse(rawStr) };
      } catch (e) {
        return { ok: false, error: 'Invalid payload JSON.' };
      }
    }
    if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
      if (typeof candidate.rawJson === 'string') {
        const rawStr = candidate.rawJson.trim();
        if (!rawStr) return { ok: false, error: 'Empty rawJson wrapper.' };
        try {
          return { ok: true, rawJson: rawStr, parsed: JSON.parse(rawStr) };
        } catch (e) {
          return { ok: false, error: 'Corrupt rawJson wrapper.' };
        }
      }
      return { ok: true, rawJson: JSON.stringify(candidate), parsed: candidate };
    }
    return { ok: false, error: 'Payload is not an object.' };
  }

  function verifyPayload(candidate) {
    const unwrapped = unwrapPayloadInput(candidate);
    if (!unwrapped.ok) return unwrapped;
    const payload = unwrapped.parsed;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: 'Payload is not an object.' };
    }
    if (payload.magic !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid payload magic.' };
    }
    if (payload.bridgeVersion !== undefined && payload.bridgeVersion !== BRIDGE_MAGIC) {
      return { ok: false, error: 'Invalid bridgeVersion.' };
    }
    if (typeof payload.checksum !== 'string' || payload.checksum.length !== 16) {
      return { ok: false, error: 'Missing 16-char checksum.' };
    }
    const actual = computePayloadChecksum(payload);
    if (actual !== payload.checksum) {
      return {
        ok: false,
        error: 'Checksum mismatch: got ' + actual.slice(0, 8) + ', expected ' + payload.checksum.slice(0, 8),
      };
    }
    return { ok: true, payload: payload, rawJson: unwrapped.rawJson };
  }

  async function saveVerifiedWrapper(rawJson, source) {
    try {
      await chrome.storage.local.set({
        [STORAGE_KEY]: {
          rawJson: rawJson,
          syncedAt: Date.now(),
          source: source || 'content-script',
        },
      });
    } catch (e) {
      // ignore storage errors
    }
  }

  async function ensurePayloadLoaded(overrideCandidate) {
    if (overrideCandidate) {
      const v = verifyPayload(overrideCandidate);
      if (v.ok) {
        activePayload = v.payload;
        syncQueueChecksumIfChanged(v.payload.checksum);
        await saveVerifiedWrapper(v.rawJson, 'override');
        return v.payload;
      }
      logEvent('payload_rejected', v.error);
      currentStatusText = v.error;
      updateHud();
      return null;
    }

    if (activePayload) {
      const v = verifyPayload(activePayload);
      if (v.ok) return v.payload;
      activePayload = null;
    }

    // Always prefer chrome.storage.local wrapper over page localStorage.
    try {
      const stored = await chrome.storage.local.get(STORAGE_KEY);
      if (stored && stored[STORAGE_KEY]) {
        const v = verifyPayload(stored[STORAGE_KEY]);
        if (v.ok) {
          activePayload = v.payload;
          syncQueueChecksumIfChanged(v.payload.checksum);
          return v.payload;
        }
        logEvent('storage_payload_rejected', v.error);
        currentStatusText = v.error;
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
          const rawJson = await res.text();
          const v = verifyPayload(rawJson);
          if (v.ok) {
            activePayload = v.payload;
            syncQueueChecksumIfChanged(v.payload.checksum);
            await saveVerifiedWrapper(v.rawJson, 'bundled');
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

  function isRenderedForDiagnostics(el) {
    if (!el || isInExcludedChrome(el)) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function isVisible(el) {
    if (!isRenderedForDiagnostics(el)) return false;
    if (el.disabled) return false;
    return true;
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
    const activeForm = activePayload && activePayload.itrForm ? String(activePayload.itrForm) : '';
    const formPaths = activeForm && Array.isArray(READONLY_PATHS_BY_FORM[activeForm])
      ? READONLY_PATHS_BY_FORM[activeForm]
      : [];
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (!t) continue;
      const tLower = t.toLowerCase();
      const tCompact = compactToken(t);
      if (formPaths.length > 0 && (formPaths.indexOf(t) !== -1 || formPaths.indexOf(tLower) !== -1)) {
        return true;
      }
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

  function getChildSaveTokenFromMarker(marker) {
    const raw = String(marker || '').trim();
    if (!raw) return '';
    const parts = raw.split('.').filter(Boolean);
    if (parts.length === 0) return '';
    // For markers like 'ScheduleOS.ScheduleOS_Gr1', use the child-specific segment ('ScheduleOS_Gr1'),
    // NEVER the shared parent prefix ('ScheduleOS'). For indexed markers like 'SaleofLandBuildDtls.0',
    // strip the trailing numeric row index and use 'SaleofLandBuildDtls'.
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!/^\\d+$/.test(parts[i])) {
        return parts[i];
      }
    }
    return '';
  }

  function isChildSaveIdForMarker(buttonId, marker) {
    const id = String(buttonId || '').trim();
    if (!id || !id.toLowerCase().endsWith('_save')) return false;
    const childToken = getChildSaveTokenFromMarker(marker);
    if (!childToken) return false;
    const saveBase = id.slice(0, -5); // strip '_save'
    const saveBaseNoIdx = saveBase.replace(/\\.\\d+$/, '');
    const tokLower = childToken.toLowerCase();
    const baseLower = saveBaseNoIdx.toLowerCase();
    const markerLower = String(marker || '').toLowerCase();
    return (
      baseLower === tokLower ||
      baseLower.endsWith('.' + tokLower) ||
      baseLower.endsWith('_' + tokLower) ||
      baseLower === markerLower ||
      baseLower.endsWith('.' + markerLower)
    );
  }

  function detectSubformRoute() {
    const routeText = String(window.location.pathname || '') + ' ' + String(window.location.hash || '');
    for (let i = 0; i < SUBFORM_ROUTE_MARKERS.length; i++) {
      if (routeText.includes(SUBFORM_ROUTE_MARKERS[i])) {
        return SUBFORM_ROUTE_MARKERS[i];
      }
    }
    // Check visible child-specific save button ids ONLY (never match shared parent prefixes like ScheduleOS).
    const buttons = document.querySelectorAll('button, input[type="button"], input[type="submit"]');
    for (let i = 0; i < buttons.length; i++) {
      const b = buttons[i];
      if (!isVisible(b)) continue;
      const id = String(b.id || '');
      const lbl = getButtonLabel(b);
      if (lbl === 'save' && id.toLowerCase().endsWith('_save')) {
        for (let j = 0; j < SUBFORM_ROUTE_MARKERS.length; j++) {
          if (isChildSaveIdForMarker(id, SUBFORM_ROUTE_MARKERS[j])) {
            return id.slice(0, -5);
          }
        }
      }
    }
    return null;
  }

  // Dynamic schedule tokens & collision-safe matching across ALL ITR-1/2/3/4 schedules.
  const SHORT_SCHEDULE_TOKENS = ['s', 'hp', 'bp', 'cg', 'os', 'if', 'si', 'tr', 'al', 'fa', 'ei', '5a'];
  const CHAPTER_VIA_CHILDREN = [
    '80c', '80d', '80g', '80gga', '80ggc',
    '80ccc', '80ccd', '80dd', '80ddb', '80e',
    '80ee', '80eea', '80eeb', '80gg', '80tta', '80ttb', '80u',
  ];

  function toCanonicalScheduleToken(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (s.includes('.')) s = s.split('.')[0];
    const c = compactToken(s);
    if (!c) return '';

    // Exact semantic aliases
    if (c === 'salary' || c === 'schedules') return 's';
    if (c === 'houseproperty' || c === 'schedulehp') return 'hp';
    if (c === 'business' || c === 'businessbp' || c === 'itr3schedulebp' || c === 'schedulebp' || c === 'grosstotalincomeincomefrombp') return 'bp';
    if (c === 'profitloss' || c === 'partapl' || c === 'schedulepartapl') return 'partapl';
    if (c === 'balancesheet' || c === 'partabs' || c === 'schedulepartabs') return 'partabs';
    if (c === 'otherinfo43b' || c === 'partaoi' || c === 'schedulepartaoi') return 'partaoi';
    if (
      c === 'regime' ||
      c === 'partagen1' ||
      c === 'partagen2' ||
      c === 'partagen' ||
      c === 'partageneral' ||
      c === 'partageneralinformation' ||
      c === 'personalinformation' ||
      c === 'personalinfo' ||
      c === 'pinfo'
    ) return 'partagen1';
    if (c === 'grosstotalincome' || c === 'gti') return 'grosstotalincome';
    if (c === 'disclosureexemptincome' || c === 'dei') return 'dei';
    if (c === 'totaltaxliability' || c === 'partbtti' || c === 'taxliab') return 'partbtti';
    if (c === 'partbti') return 'partbti';
    if (c === 'manufacturing' || c === 'manufacturingaccount') return 'manufacturingaccount';
    if (c === 'trading' || c === 'tradingaccount') return 'tradingaccount';
    if (c === 'capitalgains' || c === 'schedulecg' || c === 'schedulecgfor23') return 'cg';
    if (c === 'schedule112a' || c === 'ltcg112a' || c === '112a') return '112a';
    if (c === 'schedulevda' || c === 'vda') return 'vda';
    if (c === 'othersources' || c === 'scheduleos') return 'os';
    if (c === 'deductionsvia' || c === 'schedulevia' || c === 'totaldeductions' || c === 'tot' || c === 'totdeduct' || c === 'via' || c === 'chaptervia') return 'via';
    if (
      c === 'taxpaid' ||
      c === 'taxespaid' ||
      c === 'tp' ||
      c === 'scheduletcs' ||
      c === 'scheduleit' ||
      c.startsWith('scheduletds') ||
      c.startsWith('tds')
    ) return 'taxpaid';
    if (c === 'scheduleal' || c === 'al') return 'al';
    if (c === 'schedulefa' || c === 'fa') return 'fa';
    if (c === 'schedulefsi' || c === 'fsi') return 'fsi';
    if (c === 'scheduletr' || c === 'tr') return 'tr';
    if (c === 'scheduleesop' || c === 'esop') return 'esop';
    if (c === 'schedulespi' || c === 'spi') return 'spi';
    if (c === 'schedulesi' || c === 'si') return 'si';
    if (c === 'scheduleei' || c === 'ei') return 'ei';
    if (c === 'schedulepti' || c === 'pti') return 'pti';
    if (c === 'scheduleif' || c === 'if') return 'if';
    if (c === 'schedule5a' || c === '5a') return '5a';

    // Strip leading ITR form prefix + "schedule" prefix dynamically for any future/optional schedule.
    let stripped = c.replace(/^itr\\d+/, '').replace(/^schedule/, '').replace(/^sch/, '');
    if (stripped.startsWith('cgfor')) stripped = 'cg';
    return stripped || c;
  }

  function isShortScheduleToken(token) {
    return SHORT_SCHEDULE_TOKENS.indexOf(token) !== -1 || token.length <= 2;
  }

  function escapeRegExp(str) {
    return String(str || '').replace(/[.*+?^$|()[\\]{}\\\\]/g, '\\\\$&');
  }

  function buildDynamicScheduleMap(payload) {
    const routeToKey = {};
    const tokenToKey = {};
    const knownTokens = {};
    const activeTokens = {};
    const addGatesByToken = {};
    const directivesByToken = {};

    const registerItem = (itdName, logicalKey, route, gates, preferOverride) => {
      const displayKey = String(itdName || logicalKey || '').trim();
      if (!displayKey) return;
      const tok = toCanonicalScheduleToken(itdName || logicalKey);
      if (tok) {
        knownTokens[tok] = true;
        if (!tokenToKey[tok] || preferOverride) tokenToKey[tok] = displayKey;
        if (Array.isArray(gates) && gates.length > 0) {
          if (!addGatesByToken[tok]) addGatesByToken[tok] = [];
          for (let g = 0; g < gates.length; g++) {
            if (addGatesByToken[tok].indexOf(gates[g]) === -1) addGatesByToken[tok].push(gates[g]);
          }
        }
      }
      const routeCandidates = [route, itdName, logicalKey];
      for (let i = 0; i < routeCandidates.length; i++) {
        const rawR = String(routeCandidates[i] || '').trim().toLowerCase();
        if (!rawR) continue;
        // Skip shared aggregate routes like gross_total_income so they don't overwrite specific schedules.
        if (rawR === 'gross_total_income' || rawR === 'total_deductions') continue;
        if (!routeToKey[rawR] || preferOverride) routeToKey[rawR] = displayKey;
        const rc = compactToken(rawR);
        if (rc && (!routeToKey[rc] || preferOverride)) routeToKey[rc] = displayKey;
      }
    };

    const activeForm = payload && payload.itrForm ? String(payload.itrForm) : '';
    const registry = Array.isArray(SCHEMA_REGISTRY) ? SCHEMA_REGISTRY : [];

    // Register all other forms first, then active form last so active form wins on route/key conflicts.
    for (let i = 0; i < registry.length; i++) {
      const item = registry[i];
      if (!item || (activeForm && item.form === activeForm)) continue;
      registerItem(item.itdScheduleName, item.scheduleKey, item.angularRoute, item.addGateDomIds, false);
    }
    if (activeForm) {
      for (let i = 0; i < registry.length; i++) {
        const item = registry[i];
        if (!item || item.form !== activeForm) continue;
        registerItem(item.itdScheduleName, item.scheduleKey, item.angularRoute, item.addGateDomIds, true);
      }
    }

    // Seed well-known optional ITD schedules not yet enumerated in the form's base registry.
    const optionalExtras = [
      ['Schedule80G', 'schedule80g', 'schedule80g'],
      ['Schedule80GGA', 'schedule80gga', 'schedule80gga'],
      ['Schedule80GGC', 'schedule80ggc', 'schedule80ggc'],
      ['ScheduleFSI', 'schedulefsi', 'schedulefsi'],
      ['ScheduleTR', 'scheduletr', 'scheduletr'],
      ['ScheduleESOP', 'scheduleesop', 'scheduleesop'],
      ['ScheduleSPI', 'schedulespi', 'schedulespi'],
      ['ScheduleSI', 'schedulesi', 'schedulesi'],
      ['ScheduleEI', 'scheduleei', 'scheduleei'],
      ['SchedulePTI', 'schedulepti', 'schedulepti'],
      ['ScheduleIF', 'scheduleif', 'scheduleif'],
      ['Schedule5A', 'schedule5a', 'schedule5a'],
      ['ScheduleCYLA', 'schedulecyla', 'schedulecyla'],
      ['ScheduleBFLA', 'schedulebfla', 'schedulebfla'],
      ['ScheduleCFL', 'schedulecfl', 'schedulecfl'],
      ['PartB_TI', 'partb_ti', 'partb_ti'],
      ['PartB_TTI', 'partb_tti', 'partb_tti'],
      ['Disclosure_Exempt_Income', 'dei', 'disclosure_exempt_income'],
      ['LTCG112A', '112a', 'ltcg112a'],
      ['Tax_Paid', 'taxesPaid', 'tax_paid'],
    ];
    for (let i = 0; i < optionalExtras.length; i++) {
      registerItem(optionalExtras[i][0], optionalExtras[i][1], optionalExtras[i][2], [], false);
    }

    // Merge payload.scheduleDirectives dynamically.
    if (payload && Array.isArray(payload.scheduleDirectives)) {
      for (let i = 0; i < payload.scheduleDirectives.length; i++) {
        const dir = payload.scheduleDirectives[i];
        if (!dir) continue;
        registerItem(dir.itdScheduleName, dir.scheduleKey, dir.angularRoute, dir.addGateDomIds, true);
        const dTok = toCanonicalScheduleToken(dir.itdScheduleName || dir.scheduleKey);
        if (dTok) {
          directivesByToken[dTok] = dir;
          if (dir.mode === 'populated') {
            activeTokens[dTok] = true;
            if (CHAPTER_VIA_CHILDREN.indexOf(dTok) !== -1) activeTokens['via'] = true;
          }
        }
      }
    }

    // Collect active schedule tokens directly from every non-empty entry in getUnifiedEntries(payload).
    if (payload) {
      const entries = getUnifiedEntries(payload);
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e) continue;
        if (e.value === null || e.value === undefined || e.value === '') continue;
        if ((e.fieldType === 'currency' || e.fieldType === 'number') && Number(e.value) === 0) continue;
        const rootFromField = e.fieldId && e.fieldId.includes('.') ? e.fieldId.split('.')[0] : '';
        const tok = toCanonicalScheduleToken(e.scheduleKey || rootFromField);
        if (tok) {
          knownTokens[tok] = true;
          activeTokens[tok] = true;
          if (!tokenToKey[tok]) {
            tokenToKey[tok] = String(e.scheduleKey || rootFromField || tok);
          }
          // Link Chapter VI-A child schedules to parent VI-A card as well.
          if (CHAPTER_VIA_CHILDREN.indexOf(tok) !== -1) {
            knownTokens['via'] = true;
            activeTokens['via'] = true;
          }
          // Link CG child schedules (112A, VDA) to parent CG card.
          if (tok === '112a' || tok === 'vda') {
            knownTokens['cg'] = true;
            activeTokens['cg'] = true;
          }
          // Link ITR-1/ITR-4 Gross Total Income aggregate card.
          if (tok === 's' || tok === 'hp' || tok === 'bp' || tok === 'os' || tok === 'ei' || tok === '112a') {
            knownTokens['grosstotalincome'] = true;
            activeTokens['grosstotalincome'] = true;
          }
          // Link ITR-4 Disclosure & Exempt Income entries.
          if (
            tok === 'dei' ||
            String(e.fieldId || '').includes('FinanclPartclrOfBusiness') ||
            String(e.fieldId || '').includes('TurnoverGrsRcptForGSTINObj') ||
            String(e.fieldId || '').includes('ExemptUs10Dtls')
          ) {
            knownTokens['dei'] = true;
            activeTokens['dei'] = true;
          }
        }
      }
    }

    return {
      routeToKey: routeToKey,
      tokenToKey: tokenToKey,
      knownTokens: knownTokens,
      activeTokens: activeTokens,
      addGatesByToken: addGatesByToken,
      directivesByToken: directivesByToken,
    };
  }

  function resolveCardScheduleToken(badgeCode, title, scheduleMap) {
    const map = scheduleMap || buildDynamicScheduleMap(activePayload);
    const badgeNorm = normalizeText(badgeCode || '');
    const titleNorm = normalizeText(title || '');

    // 1. Exact normalized equality against badge code (safe even for short tokens like al, fa, bp, s, hp, if).
    if (badgeNorm) {
      const badgeStripped = badgeNorm.replace(/^schedule\\s+/i, '').trim();
      const badgeTok = toCanonicalScheduleToken(badgeStripped);
      if (badgeTok && (map.knownTokens[badgeTok] || isShortScheduleToken(badgeTok))) {
        return badgeTok;
      }
    }

    // 2. Explicit multi-word schedule headings (checked longest/most-specific first).
    const phrases = [
      ['part a general - personal information', 'partagen1'],
      ['part a - general information', 'partagen1'],
      ['part a-general information', 'partagen1'],
      ['part a - gen', 'partagen1'],
      ['part a-gen', 'partagen1'],
      ['part a gen', 'partagen1'],
      ['parta-gen', 'partagen1'],
      ['parta gen', 'partagen1'],
      ['personal information', 'partagen1'],
      ['general information', 'partagen1'],
      ['disclosure exempt income', 'dei'],
      ['ltcg u/s 112a', '112a'],
      ['verify your tax liability details', 'partbtti'],
      ['manufacturing account', 'manufacturingaccount'],
      ['trading account', 'tradingaccount'],
      ['other information', 'partaoi'],
      ['balance sheet', 'partabs'],
      ['part a - p & l', 'partapl'],
      ['part a-p&l', 'partapl'],
      ['p & l', 'partapl'],
      ['profit and loss', 'partapl'],
      ['part a - pl', 'partapl'],
      ['part a-pl', 'partapl'],
      ['part b - ti', 'partbti'],
      ['part b-ti', 'partbti'],
      ['part b - tti', 'partbtti'],
      ['part b-tti', 'partbtti'],
      ['total tax liability', 'partbtti'],
      ['gross total income', 'grosstotalincome'],
      ['total deductions', 'via'],
      ['income from salary', 's'],
      ['house property', 'hp'],
      ['capital gain', 'cg'],
      ['other sources', 'os'],
      ['chapter vi-a', 'via'],
      ['chapter via', 'via'],
      ['taxes paid', 'taxpaid'],
      ['tax paid', 'taxpaid'],
      ['assets and liabilities', 'al'],
      ['foreign assets', 'fa'],
      ['foreign source income', 'fsi'],
      ['tax relief', 'tr'],
      ['exempt income', 'ei'],
      ['special income', 'si'],
      ['partnership firm', 'if'],
      ['carry forward', 'cfl'],
      ['brought forward', 'bfla'],
      ['current year loss', 'cyla'],
    ];
    for (let i = 0; i < phrases.length; i++) {
      if (titleNorm.includes(phrases[i][0])) return phrases[i][1];
    }

    // 3. Explicit "vi-a" standalone token.
    if (/\\bvi-?a\\b/i.test(titleNorm)) return 'via';

    // 4. Word-boundary "schedule <token>" match across all known + short tokens (never raw substring match!).
    const allTokens = Object.keys(map.knownTokens);
    for (let i = 0; i < SHORT_SCHEDULE_TOKENS.length; i++) {
      if (allTokens.indexOf(SHORT_SCHEDULE_TOKENS[i]) === -1) allTokens.push(SHORT_SCHEDULE_TOKENS[i]);
    }
    // Sort longer tokens first so "80gga" matches before "80g", "112a" before "112".
    allTokens.sort((a, b) => b.length - a.length);

    for (let i = 0; i < allTokens.length; i++) {
      const tok = allTokens[i];
      if (!tok) continue;
      const re = new RegExp('\\\\bschedule\\\\s+' + escapeRegExp(tok) + '\\\\b', 'i');
      if (re.test(titleNorm)) return tok;
    }

    // 5. Multi-char (>=4) non-short tokens via strict word boundary on title text.
    for (let i = 0; i < allTokens.length; i++) {
      const tok = allTokens[i];
      if (!tok || tok.length < 4 || isShortScheduleToken(tok)) continue;
      const re = new RegExp('\\\\b' + escapeRegExp(tok) + '\\\\b', 'i');
      if (re.test(titleNorm)) return tok;
    }

    return '';
  }

  function detectCurrentPage() {
    const hashRaw = String(window.location.hash || '');
    const pathRaw = String(window.location.pathname || '');
    const hashLower = hashRaw.toLowerCase();
    const pathLower = pathRaw.toLowerCase();
    const urlText = pathRaw + ' ' + hashRaw;
    const summaryEl = document.querySelector('fo-schedules-summary');
    const visibleSummaryCards = findReturnSummaryCards();

    let hasReturnSummaryHeading = false;
    const headingCandidates = document.querySelectorAll('h1, h2, h3, [role="heading"]');
    for (let i = 0; i < headingCandidates.length; i++) {
      const h = headingCandidates[i];
      if (!isVisible(h)) continue;
      if (normalizeText(h.innerText || h.textContent || '') === 'return summary') {
        hasReturnSummaryHeading = true;
        break;
      }
    }

    const isSummary =
      hashLower.includes('fo-schedules-summary') ||
      pathLower.includes('fo-schedules-summary') ||
      hasReturnSummaryHeading ||
      (summaryEl !== null && isVisible(summaryEl)) ||
      (visibleSummaryCards.length > 0 && !detectSubformRoute());

    if (isSummary) {
      return {
        isReturnSummary: true,
        isSubform: false,
        subformId: null,
        activeScheduleKey: null,
        summaryCardCount: visibleSummaryCards.length,
        url: String(window.location.href || ''),
        hash: hashRaw,
      };
    }

    const subformId = detectSubformRoute();
    const scheduleMap = buildDynamicScheduleMap(activePayload);

    // 1. Explicit data-itd-schedule attribute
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
      routeLower.includes('fo-select-schedules') ||
      routeLower.includes('fo-proceed') ||
      routeLower.includes('/login') ||
      routeLower.includes('/dashboard') ||
      routeLower.includes('fileincometaxreturn');

    // 2. Dynamic resolution from the last non-empty segment of location.hash against the registry map.
    let fallbackRouteSegment = '';
    if (!activeScheduleKey && !isWizardExcludedRoute) {
      const hashParts = hashRaw.split('?')[0].split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const EXCLUDED_SEGMENTS = ['fo-schedules-summary', 'fo-select-schedules', 'fo-proceed', 'login', 'dashboard', 'fileincometaxreturn'];
      for (let i = hashParts.length - 1; i >= 0; i--) {
        const seg = hashParts[i];
        if (!seg || seg === '#') continue;
        if (EXCLUDED_SEGMENTS.indexOf(seg) !== -1) continue;
        if (/^fo-itr\\d+/i.test(seg) || /^foreturns/i.test(seg)) continue;
        fallbackRouteSegment = seg;
        break;
      }

      if (fallbackRouteSegment) {
        const segCompact = compactToken(fallbackRouteSegment);
        const segTok = toCanonicalScheduleToken(fallbackRouteSegment);
        if (scheduleMap.routeToKey[fallbackRouteSegment]) {
          activeScheduleKey = scheduleMap.routeToKey[fallbackRouteSegment];
        } else if (scheduleMap.routeToKey[segCompact]) {
          activeScheduleKey = scheduleMap.routeToKey[segCompact];
        } else if (segTok && scheduleMap.tokenToKey[segTok]) {
          activeScheduleKey = scheduleMap.tokenToKey[segTok];
        }
      }
    }

    // 3. Heading fallback using collision-safe token matching.
    if (!activeScheduleKey && !isWizardExcludedRoute) {
      const headings = document.querySelectorAll('h1, h2, h3, .page-title, .schedule-header');
      let headingBlob = '';
      for (let i = 0; i < headings.length; i++) {
        if (isVisible(headings[i])) {
          headingBlob += ' ' + normalizeText(headings[i].innerText || headings[i].textContent || '');
        }
      }
      if (headingBlob) {
        const tok = resolveCardScheduleToken('', headingBlob, scheduleMap);
        if (tok && scheduleMap.tokenToKey[tok]) {
          activeScheduleKey = scheduleMap.tokenToKey[tok];
        } else if (tok) {
          activeScheduleKey = tok;
        }
      }
    }

    // 4. Final fallback: cleaned hash segment itself for brand-new portal schedules (never blindly ScheduleS).
    if (!activeScheduleKey && !isWizardExcludedRoute && fallbackRouteSegment) {
      activeScheduleKey = fallbackRouteSegment;
    }

    return {
      isReturnSummary: false,
      isSubform: Boolean(subformId),
      subformId: subformId,
      activeScheduleKey: activeScheduleKey,
      summaryCardCount: visibleSummaryCards.length,
      url: String(window.location.href || ''),
      hash: hashRaw,
    };
  }

  function mapScheduleAlias(rawKey) {
    const k = String(rawKey || '').trim();
    const compact = compactToken(k);
    if (!compact) return '';
    if (compact === 'salary' || compact === 'schedules') return 'ScheduleS';
    if (compact === 'houseproperty' || compact === 'schedulehp') return 'ScheduleHP';
    if (compact === 'business' || compact === 'businessbp' || compact === 'itr3schedulebp' || compact === 'schedulebp') return 'ITR3ScheduleBP';
    if (compact === 'partapl' || compact === 'profitloss') return 'PARTA_PL';
    if (compact === 'partabs' || compact === 'balancesheet') return 'PARTA_BS';
    if (compact === 'capitalgains' || compact === 'schedulecg' || compact === 'schedulecgfor23') return 'ScheduleCGFor23';
    if (compact === 'schedule112a') return 'Schedule112A';
    if (compact === 'schedulevda') return 'ScheduleVDA';
    if (compact === 'othersources' || compact === 'scheduleos') return 'ScheduleOS';
    if (compact === 'deductionsvia' || compact === 'schedulevia') return 'ScheduleVIA';
    if (compact === 'schedule80c') return 'Schedule80C';
    if (compact === 'schedule80d') return 'Schedule80D';
    if (compact === 'schedule80g') return 'Schedule80G';
    if (compact === 'schedule80gga') return 'Schedule80GGA';
    if (compact === 'schedule80ggc') return 'Schedule80GGC';
    if (compact === 'taxespaid' || compact === 'taxpaid' || compact === 'scheduleit' || compact === 'scheduletds1' || compact === 'scheduletds2' || compact === 'scheduletcs') return 'TaxPaid';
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
    if (compact === 'schedulefa') return 'ScheduleFA';
    return k;
  }

  function normalizeActionText(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/\\b(chevron_right|keyboard_arrow_right|navigate_next)\\b/gi, '')
      .replace(/[>›→▸»]+/g, '')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function isPlaceholderCardTitle(text) {
    const s = String(text || '').trim();
    if (!s || s.length < 2) return true;
    // Currency / numeric / dash-only placeholders (e.g. "₹ 0", "₹ 40,008", "rs. 0", "0", "-")
    if (/^(?:₹|rs\\.?|inr|\\$)?\\s*[\\d,.\\s-]+$/i.test(s)) return true;
    // Bare PAN identifier (e.g. "AIIPJ6450F")
    if (/^[a-z]{5}\\d{4}[a-z]$/i.test(s)) return true;
    // Action / status-only strings
    if (/^(provide your confirmation|modify if required|confirmed|pending|mandatory|done|view|edit)$/i.test(s)) return true;
    return false;
  }

  function cleanCardTitleText(raw) {
    return normalizeText(normalizeActionText(raw))
      .replace(/provide your confirmation/gi, '')
      .replace(/modify if required/gi, '')
      .replace(/\\(mandatory\\)/gi, '')
      .replace(/\\bmandatory\\b/gi, '')
      .replace(/\\bconfirmed\\b/gi, '')
      .replace(/\\bpending\\b/gi, '')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  function extractCardTitle(cardEl) {
    if (!cardEl) return '';
    const titleNodes = cardEl.querySelectorAll('h2, h3, h4, .card-title, .schedule-name, .schedule-title, strong');
    for (let i = 0; i < titleNodes.length; i++) {
      const candidate = cleanCardTitleText(titleNodes[i].innerText || titleNodes[i].textContent || '');
      if (candidate && !isPlaceholderCardTitle(candidate) && !isForbiddenButtonText(candidate)) {
        return candidate;
      }
    }
    const fallback = cleanCardTitleText(cardEl.innerText || cardEl.textContent || '');
    if (fallback && !isPlaceholderCardTitle(fallback)) {
      return fallback;
    }
    return '';
  }

  function extractCardBadge(cardEl, triggerEl) {
    if (!cardEl) return '';
    const badgeEl = cardEl.querySelector('.badge, .schedule-badge, .schedule-code, mat-chip, .code, [class*="badge"]');
    if (badgeEl && (!triggerEl || !triggerEl.contains(badgeEl))) {
      return normalizeText(badgeEl.innerText || badgeEl.textContent || '');
    }
    return '';
  }

  function isCardActiveInPayload(card, payload) {
    if (!card || !payload) return false;
    const scheduleMap = buildDynamicScheduleMap(payload);
    const tok = card.scheduleToken || resolveCardScheduleToken(card.badgeCode || '', card.title || '', scheduleMap);
    if (!tok) return false;
    return Boolean(scheduleMap.activeTokens[tok]);
  }

  // 1. Live Return Summary Card Discovery (handles non-button Angular triggers + dynamic badge/token matching)
  function findReturnSummaryCards() {
    const scopeRoot = document.querySelector('fo-schedules-summary') || document.body;
    if (!scopeRoot) return [];

    const ACTION_RE = /^(provide your confirmation|modify if required)$/i;
    const CONFIRM_RE = /provide your confirmation/i;
    const nodes = scopeRoot.querySelectorAll('a, button, span, div, p, label');
    const scheduleMap = buildDynamicScheduleMap(activePayload);

    // Pass 1: find visible, innermost nodes whose normalized text matches the card action trigger.
    const matchedTriggers = [];
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!isVisible(el)) continue;
      const actionText = normalizeActionText(el.innerText || el.textContent || '');
      if (!ACTION_RE.test(actionText)) continue;
      if (isForbiddenButtonText(actionText)) continue;

      let hasMatchingDescendant = false;
      const descendants = el.querySelectorAll('a, button, span, div, p, label');
      for (let d = 0; d < descendants.length; d++) {
        const child = descendants[d];
        if (child === el) continue;
        const childText = normalizeActionText(child.innerText || child.textContent || '');
        if (ACTION_RE.test(childText)) {
          hasMatchingDescendant = true;
          break;
        }
      }
      if (hasMatchingDescendant) continue;

      matchedTriggers.push({ el: el, actionText: actionText });
    }

    // Pass 2: anchor on the full card row (.list-group-item / [role="listitem"] / mat-card) when possible,
    // otherwise walk up up to 6 ancestors while refusing placeholder-only wrappers ("₹ 0", bare PANs).
    const results = [];
    const seenAncestors = [];
    const seenKeys = {};

    for (let i = 0; i < matchedTriggers.length; i++) {
      const trig = matchedTriggers[i];
      let chosenCard = null;
      let chosenTitle = '';
      let chosenStatusText = '';

      const rowContainer =
        typeof trig.el.closest === 'function'
          ? trig.el.closest('.list-group-item, [role="listitem"], mat-card')
          : null;
      if (rowContainer && rowContainer !== document.body && rowContainer !== document.documentElement) {
        let rowTriggerCount = 0;
        for (let t = 0; t < matchedTriggers.length; t++) {
          if (rowContainer.contains(matchedTriggers[t].el)) rowTriggerCount++;
        }
        const rowText = normalizeActionText(rowContainer.innerText || rowContainer.textContent || '');
        const rowTitle = extractCardTitle(rowContainer);
        if (rowTriggerCount === 1 && rowTitle && !isForbiddenButtonText(rowTitle)) {
          chosenCard = rowContainer;
          chosenTitle = rowTitle;
          chosenStatusText = rowText;
        }
      }

      if (!chosenCard) {
        let anc = trig.el.parentElement;
        let depth = 0;

        while (anc && anc !== document.body && anc !== document.documentElement && depth < 6) {
          let triggerCount = 0;
          for (let t = 0; t < matchedTriggers.length; t++) {
            if (anc.contains(matchedTriggers[t].el)) triggerCount++;
          }
          if (triggerCount > 1) break;

          const ancText = normalizeActionText(anc.innerText || anc.textContent || '');
          if (isForbiddenButtonText(ancText)) break;

          const title = extractCardTitle(anc);
          if (title && title.length >= 2 && !isPlaceholderCardTitle(title) && !isForbiddenButtonText(title)) {
            chosenCard = anc;
            chosenTitle = title;
            chosenStatusText = ancText;
            break;
          }
          anc = anc.parentElement;
          depth++;
        }
      }

      if (!chosenCard) continue;
      if (
        (typeof chosenCard.matches === 'function' && chosenCard.matches('.disabled-schedule-selection-item, .grayOn')) ||
        (typeof chosenCard.closest === 'function' && chosenCard.closest('.disabled-schedule-selection-item, .grayOn')) ||
        (typeof trig.el.closest === 'function' && trig.el.closest('.disabled-schedule-selection-item, .grayOn'))
      ) {
        continue;
      }
      if (seenAncestors.indexOf(chosenCard) !== -1) continue;
      seenAncestors.push(chosenCard);

      const closestClickable =
        typeof trig.el.closest === 'function' ? trig.el.closest('a, button, [role="button"]') : null;
      const clickTarget =
        closestClickable && chosenCard.contains(closestClickable) ? closestClickable : trig.el;

      const clickLabel = normalizeActionText(clickTarget.innerText || clickTarget.textContent || '');
      if (isForbiddenButtonText(clickLabel)) continue;

      const badgeCode = extractCardBadge(chosenCard, trig.el);
      const scheduleToken =
        resolveCardScheduleToken(badgeCode, chosenTitle, scheduleMap) ||
        resolveCardScheduleToken(badgeCode, chosenStatusText, scheduleMap);
      const resolvedScheduleKey = scheduleToken ? (scheduleMap.tokenToKey[scheduleToken] || scheduleToken) : '';

      const baseKey = compactToken(chosenTitle);
      if (!baseKey) continue;
      const count = (seenKeys[baseKey] || 0) + 1;
      seenKeys[baseKey] = count;
      const cardKey = count > 1 ? baseKey + '_' + count : baseKey;

      results.push({
        el: chosenCard,
        clickTarget: clickTarget,
        title: chosenTitle,
        badgeCode: badgeCode,
        scheduleToken: scheduleToken,
        resolvedScheduleKey: resolvedScheduleKey,
        cardKey: cardKey,
        statusText: chosenStatusText,
        actionText: trig.actionText,
        needsConfirmation: CONFIRM_RE.test(trig.actionText),
      });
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

  async function waitForChildInputs(timeoutMs, prevCount, prevHash) {
    const deadline = Date.now() + (timeoutMs || 4000);
    while (Date.now() < deadline) {
      await sleep(150);
      if (String(window.location.hash || '') !== prevHash) return true;
      const curCount = document.querySelectorAll('input, mat-select, select').length;
      if (curCount > prevCount) return true;
    }
    return false;
  }

  // 3. Section-Targeted Gate Clicker (strict high-confidence threshold: exact id or score >= 50)
  async function clickGateAndWait(sectionHint, addGateDomId, rowCountHint, minScoreOverride, waitTimeoutMs) {
    const targetDomId = String(addGateDomId || '').trim();
    const minScore = typeof minScoreOverride === 'number' ? minScoreOverride : 50;
    const waitMs = typeof waitTimeoutMs === 'number' ? waitTimeoutMs : 4000;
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
    let exactIdMatch = false;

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
      const altAddAnotherId = targetDomId && targetDomId.endsWith('_add_lbl')
        ? targetDomId.slice(0, -8) + '_add_another'
        : '';
      const isExact = Boolean(targetDomId && (id === targetDomId || (altAddAnotherId && id === altAddAnotherId)));
      if (isExact) {
        score += 100;
      } else if (targetDomId && (id.includes(targetDomId) || (altAddAnotherId && id.includes(altAddAnotherId)))) {
        score += 80;
      }

      const secTxt = nearestSectionText(btn);
      const idLower = id.toLowerCase();
      for (let k = 0; k < hintTokens.length; k++) {
        const tok = hintTokens[k];
        if (idLower.includes(tok)) score += 12;
        if (secTxt.includes(tok)) score += 6;
      }

      if (score > bestScore || (isExact && !exactIdMatch)) {
        bestScore = score;
        bestBtn = btn;
        exactIdMatch = isExact;
      }
    }

    if (!bestBtn || (!exactIdMatch && bestScore < minScore)) {
      return false;
    }

    const prevCount = document.querySelectorAll('input, mat-select, select').length;
    const prevHash = String(window.location.hash || '');

    logEvent('gate_clicked', {
      id: bestBtn.id || '',
      label: getButtonLabel(bestBtn),
      sectionHint: sectionHint || '',
      targetDomId: targetDomId,
      score: bestScore,
      exactIdMatch: exactIdMatch,
    });
    if (typeof bestBtn.scrollIntoView === 'function') bestBtn.scrollIntoView({ block: 'center' });
    bestBtn.click();
    await waitForChildInputs(waitMs, prevCount, prevHash);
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
          parentGateDomId: String(e.parentGateDomId || ''),
          addGateDomId: String(e.addGateDomId || ''),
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
    const targetToken = toCanonicalScheduleToken(activeScheduleKey);
    const targetAlias = mapScheduleAlias(activeScheduleKey);
    if (!targetToken && !targetAlias) return [];
    const matched = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e) continue;
      const eRoot = e.fieldId && e.fieldId.includes('.') ? e.fieldId.split('.')[0] : '';
      const eToken = toCanonicalScheduleToken(e.scheduleKey || eRoot);
      const eAlias = mapScheduleAlias(e.scheduleKey || eRoot);

      if ((targetToken && eToken === targetToken) || (targetAlias && eAlias === targetAlias)) {
        matched.push(e);
        continue;
      }
      // Allow ITR-1/ITR-4 Gross Total Income aggregate entries.
      if (targetToken === 'grosstotalincome' && (eToken === 's' || eToken === 'hp' || eToken === 'bp' || eToken === 'os' || eToken === 'ei' || eToken === '112a')) {
        matched.push(e);
        continue;
      }
      // Allow ITR-4 Disclosure & Exempt Income entries.
      if (
        targetToken === 'dei' &&
        (eToken === 'dei' ||
          String(e.fieldId || '').includes('FinanclPartclrOfBusiness') ||
          String(e.fieldId || '').includes('TurnoverGrsRcptForGSTINObj') ||
          String(e.fieldId || '').includes('ExemptUs10Dtls'))
      ) {
        matched.push(e);
        continue;
      }
      // Allow CG sub-schedules when on parent ScheduleCGFor23 view.
      if (targetToken === 'cg' && (eToken === '112a' || eToken === 'vda')) {
        matched.push(e);
        continue;
      }
      // Allow standalone LTCG112A view.
      if (targetToken === '112a' && eToken === '112a') {
        matched.push(e);
        continue;
      }
      // Allow Chapter VI-A child schedules (80C, 80D, 80G, 80GGA, 80GGC, etc.) on parent VI-A view.
      if (targetToken === 'via' && CHAPTER_VIA_CHILDREN.indexOf(eToken) !== -1) {
        matched.push(e);
        continue;
      }
      // Allow TDS/TCS/IT entries when on Taxes Paid view.
      if (targetToken === 'taxpaid' && eToken === 'taxpaid') {
        matched.push(e);
        continue;
      }
      // Allow Total Tax Liability / Part B TTI entries (Section 89 relief).
      if (targetToken === 'partbtti' && (eToken === 'partbtti' || String(e.fieldId || '').includes('Section89'))) {
        matched.push(e);
        continue;
      }
      // Allow PartA_GEN2 entries on Part A - General Information view.
      if (targetToken === 'partagen1' && (eToken === 'partagen1' || eRoot.toLowerCase() === 'parta_gen2')) {
        matched.push(e);
        continue;
      }
      // Cross-schedule alias resilience on child subforms (PARTA_PL_Gr293, PARTA_PL_Gr269, Sch80DInsDtls, Schedule80CDtls).
      const activeKeyLower = String(activeScheduleKey || '').toLowerCase();
      const activeCompact = compactToken(activeScheduleKey || '');
      const hashLower = String((window.location && window.location.hash) || '').toLowerCase();
      const gateTokens = [
        e.parentGateDomId ? String(e.parentGateDomId).toLowerCase() : '',
        e.addGateDomId ? String(e.addGateDomId).toLowerCase() : '',
      ];
      let matchedByGate = false;
      const childMarkers = ['parta_pl_gr293', 'parta_pl_gr269', 'parta_pl_gr309', 'nobooksofaccpl', 'sch80dinsdtls', 'schedule80cdtls'];
      for (let m = 0; m < childMarkers.length; m++) {
        const mk = childMarkers[m];
        const mkCompact = compactToken(mk);
        if (activeKeyLower.includes(mk) || activeCompact.includes(mkCompact) || hashLower.includes(mk)) {
          for (let g = 0; g < gateTokens.length; g++) {
            if (gateTokens[g] && (gateTokens[g].includes(mk) || compactToken(gateTokens[g]).includes(mkCompact))) {
              matchedByGate = true;
              break;
            }
          }
          if (matchedByGate) break;
        }
      }
      if (!matchedByGate && activeKeyLower) {
        const keyParts = activeKeyLower.split(/[./-]/).filter((p) => p && p.length >= 6);
        for (let kp = 0; kp < keyParts.length; kp++) {
          const part = keyParts[kp];
          for (let g = 0; g < gateTokens.length; g++) {
            if (gateTokens[g] && gateTokens[g].includes(part)) {
              matchedByGate = true;
              break;
            }
          }
          if (matchedByGate) break;
        }
      }
      if (matchedByGate) {
        matched.push(e);
      }
    }
    return matched;
  }

  const GENERIC_LEAF_KEYS = [
    'amount', 'value', 'total', 'balance', 'date', 'name', 'code',
    'description', 'address', 'pincode', 'remarks', 'type', 'head',
    'status', 'percent', 'percentage', 'share', 'cost', 'price',
    'gross', 'net', 'tax', 'profit', 'loss', 'income', 'deduction',
    'exempt', 'count', 'number', 'id',
  ];

  const NON_NUMERIC_META_TERMS = [
    'dd-mmm-yyyy', 'dd/mm/yyyy', 'date', 'dob', 'isin', 'tan', 'pan',
    'aadhaar', 'aadhar', 'ifsc', 'bsr', 'challan', 'name', 'address',
    'pincode', 'pin code', 'description', 'email', 'phone', 'mobile',
    'trade name', 'nature of business', 'city', 'country', 'state',
  ];

  const MONTH_MAP = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  };

  function stripLabelPunctuation(value) {
    return normalizeText(value)
      .replace(/[*:]+$/g, '')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, 120);
  }

  function getAccessibleLabelText(el) {
    if (!el || !el.getAttribute) return '';
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) return stripLabelPunctuation(ariaLabel);
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy && typeof document.getElementById === 'function') {
      const ids = String(labelledBy).split(' ').filter(Boolean);
      const parts = [];
      for (let i = 0; i < ids.length; i++) {
        const ref = document.getElementById(ids[i]);
        if (ref) {
          const txt = stripLabelPunctuation(ref.innerText || ref.textContent || '');
          if (txt) parts.push(txt);
        }
      }
      if (parts.length > 0) return parts.join(' ').slice(0, 120);
    }
    const titleAttr = el.getAttribute('title');
    if (titleAttr) return stripLabelPunctuation(titleAttr);
    return '';
  }

  function getAssociatedLabelText(el) {
    if (!el) return '';
    const id = el.id ? String(el.id) : '';
    if (id && typeof document.querySelector === 'function') {
      const explicitLabel = document.querySelector('label[for="' + id + '"]');
      if (explicitLabel) {
        const txt = stripLabelPunctuation(explicitLabel.innerText || explicitLabel.textContent || '');
        if (txt) return txt;
      }
    }
    if (el.closest) {
      const matField = el.closest('mat-form-field');
      if (matField && matField.querySelector) {
        const matLabel = matField.querySelector('mat-label, label');
        if (matLabel) {
          const txt = stripLabelPunctuation(matLabel.innerText || matLabel.textContent || '');
          if (txt) return txt;
        }
      }
      const wrapLabel = el.closest('label');
      if (wrapLabel) {
        const txt = stripLabelPunctuation(wrapLabel.innerText || wrapLabel.textContent || '');
        if (txt) return txt;
      }
      const parentRow = el.closest('tr, .form-group, .field-row');
      if (parentRow && parentRow.querySelector) {
        const lbl = parentRow.querySelector('label, th, td');
        if (lbl && lbl !== el && (!lbl.contains || !lbl.contains(el))) {
          const txt = stripLabelPunctuation(lbl.innerText || lbl.textContent || '');
          if (txt) return txt;
        }
      }
    }
    return '';
  }

  function getContainerLabelText(el) {
    if (!el || !el.closest) return '';
    const container = el.closest('.form-group, .field-row, mat-form-field, tr');
    if (!container || !container.querySelector) return '';
    const lbl = container.querySelector('mat-label, label, th, .field-label, .form-label');
    if (lbl && lbl !== el && (!lbl.contains || !lbl.contains(el))) {
      return stripLabelPunctuation(lbl.innerText || lbl.textContent || '');
    }
    return '';
  }

  function isNonNumericInputMetadata(el, extraLabelBlob) {
    const rawBlob = normalizeText(
      String((el && el.placeholder) || (el && el.getAttribute && el.getAttribute('placeholder')) || '') + ' ' +
      String((el && el.id) || '') + ' ' +
      String((el && el.name) || (el && el.getAttribute && el.getAttribute('name')) || '') + ' ' +
      String((el && el.getAttribute && el.getAttribute('formcontrolname')) || '') + ' ' +
      String(extraLabelBlob || '')
    );
    // Do NOT reject numeric quarterly dividend buckets (DateRange.*) or ownership % (PercentageShare).
    const blob = rawBlob
      .replace(/daterange|date range/gi, ' ')
      .replace(/percentageshare|percentage share/gi, ' ');
    for (let i = 0; i < NON_NUMERIC_META_TERMS.length; i++) {
      const term = NON_NUMERIC_META_TERMS[i];
      if (term.indexOf(' ') !== -1 || term.indexOf('-') !== -1 || term.indexOf('/') !== -1) {
        if (blob.includes(term)) return true;
      } else {
        const re = new RegExp('\\\\b' + escapeRegExp(term) + '\\\\b', 'i');
        if (re.test(blob)) return true;
      }
    }
    return false;
  }

  function isSafeEditableControl(el) {
    if (!el) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && tag !== 'MAT-SELECT') return false;
    if (!isVisible(el)) return false;
    if (el.readOnly || el.disabled) return false;
    if (tag === 'INPUT') {
      const type = String(el.type || 'text').toLowerCase();
      if (type === 'hidden' || type === 'file' || type === 'checkbox' || type === 'button' || type === 'submit' || type === 'password') {
        return false;
      }
    }
    if (isReadonlyFormulaField(el)) return false;
    return true;
  }

  function isSafeEditableInput(el) {
    if (!el || String(el.tagName || '').toUpperCase() !== 'INPUT') return false;
    return isSafeEditableControl(el);
  }

  function setNativeInputValue(inputEl, rawValue) {
    const prevValue = String(inputEl.value || '');
    const nextValue = String(rawValue);
    const proto = String(inputEl.tagName || '').toUpperCase() === 'TEXTAREA'
      ? (window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype)
      : (window.HTMLInputElement && window.HTMLInputElement.prototype);
    const setter = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    const canDispatch = typeof inputEl.dispatchEvent === 'function';

    if (typeof inputEl.focus === 'function') inputEl.focus();
    if (canDispatch && typeof FocusEvent === 'function') {
      inputEl.dispatchEvent(new FocusEvent('focus', { bubbles: false }));
    }
    if (canDispatch && typeof KeyboardEvent === 'function') {
      inputEl.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true }));
    }
    if (setter && setter.set) {
      setter.set.call(inputEl, nextValue);
    } else {
      inputEl.value = nextValue;
    }
    if (canDispatch) {
      if (typeof InputEvent === 'function') {
        inputEl.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: nextValue,
        }));
      } else if (typeof Event === 'function') {
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (typeof KeyboardEvent === 'function') {
        inputEl.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true }));
      }
      if (typeof Event === 'function') {
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (typeof inputEl.blur === 'function') inputEl.blur();
    if (canDispatch && typeof FocusEvent === 'function') {
      inputEl.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
      inputEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    }
    return prevValue;
  }

  function findInputLabelText(el) {
    return (
      getAssociatedLabelText(el) ||
      getAccessibleLabelText(el) ||
      stripLabelPunctuation((el && el.getAttribute && el.getAttribute('placeholder')) || (el && el.placeholder) || '')
    );
  }

  function normalizeIndexedPath(rawPath) {
    return String(rawPath || '')
      .trim()
      .toLowerCase()
      .replace(/\\.\\d+(?=\\.|$)/g, '.n')
      .replace(/_\\d+(?=_|$|\\.)/g, '_n');
  }

  function extractRelativeSegments(rawPath, count) {
    const norm = normalizeIndexedPath(rawPath);
    const parts = norm.split('.').filter(Boolean);
    if (parts.length < count) return '';
    return parts.slice(parts.length - count).join('.');
  }

  function extractControlScheduleToken(el, scheduleMap) {
    if (!el) return '';
    const attrs = [
      String(el.id || ''),
      String((el.getAttribute && el.getAttribute('name')) || el.name || ''),
      String((el.getAttribute && el.getAttribute('formcontrolname')) || ''),
      String((el.getAttribute && el.getAttribute('data-itd-field')) || ''),
    ];
    for (let i = 0; i < attrs.length; i++) {
      const val = attrs[i].trim();
      if (!val) continue;
      if (val.includes('.')) {
        const root = val.split('.')[0];
        const tok = toCanonicalScheduleToken(root);
        if (tok && ((scheduleMap && scheduleMap.knownTokens && scheduleMap.knownTokens[tok]) || root.toLowerCase().startsWith('schedule') || root.toLowerCase().startsWith('parta') || root.toLowerCase().startsWith('partb') || root.toLowerCase().startsWith('itr'))) {
          return tok;
        }
      }
    }
    if (el.closest) {
      const sec = el.closest('[data-itd-schedule]');
      if (sec && sec.getAttribute) {
        const secVal = sec.getAttribute('data-itd-schedule');
        if (secVal) return toCanonicalScheduleToken(secVal);
      }
    }
    return '';
  }

  function areScheduleTokensCompatible(entryTok, controlTok) {
    // Fail closed when schedule metadata is missing on either side.
    if (!entryTok || !controlTok) return false;
    if (entryTok === controlTok) return true;
    if (entryTok === 'cg' && (controlTok === '112a' || controlTok === 'vda')) return true;
    if (controlTok === 'cg' && (entryTok === '112a' || entryTok === 'vda')) return true;
    if (entryTok === 'via' && CHAPTER_VIA_CHILDREN.indexOf(controlTok) !== -1) return true;
    if (controlTok === 'via' && CHAPTER_VIA_CHILDREN.indexOf(entryTok) !== -1) return true;
    if (entryTok === 'taxpaid' && controlTok === 'taxpaid') return true;
    return false;
  }

  function getControlMeta(el, domRef, scheduleMap) {
    const tag = String(el.tagName || '').toUpperCase();
    const type = String(el.type || (el.getAttribute && el.getAttribute('type')) || (tag === 'INPUT' ? 'text' : '')).toLowerCase();
    const id = String(el.id || '');
    const name = String((el.getAttribute && el.getAttribute('name')) || el.name || '');
    const formcontrolname = String((el.getAttribute && el.getAttribute('formcontrolname')) || '');
    const dataField = String((el.getAttribute && el.getAttribute('data-itd-field')) || '');
    const placeholder = String((el.getAttribute && el.getAttribute('placeholder')) || el.placeholder || '');
    const associatedLabel = getAssociatedLabelText(el);
    const accessibleLabel = getAccessibleLabelText(el);
    const containerLabel = getContainerLabelText(el);
    const sectionContext = nearestSectionText(el);
    const disabled = Boolean(el.disabled);
    const readOnly = Boolean(el.readOnly);
    const visible = isRenderedForDiagnostics(el);
    const isFormula = isReadonlyFormulaField(el);
    const scheduleToken = extractControlScheduleToken(el, scheduleMap);

    return {
      domRef: domRef || '',
      tag: tag,
      type: type,
      id: id,
      name: name,
      formcontrolname: formcontrolname,
      dataField: dataField,
      placeholder: placeholder,
      associatedLabel: associatedLabel,
      accessibleLabel: accessibleLabel,
      containerLabel: containerLabel,
      sectionContext: sectionContext,
      disabled: disabled,
      readOnly: readOnly,
      visible: visible,
      isFormula: isFormula,
      scheduleToken: scheduleToken,
      value: String(el.value || ''),
    };
  }

  function toRedactedControlSummary(meta) {
    if (!meta) return null;
    return {
      domRef: meta.domRef || '',
      tag: meta.tag,
      type: meta.type,
      id: meta.id,
      name: meta.name,
      formcontrolname: meta.formcontrolname,
      placeholder: meta.placeholder,
      associatedLabel: meta.associatedLabel,
      accessibleLabel: meta.accessibleLabel,
      disabled: meta.disabled,
      readOnly: meta.readOnly,
      visible: meta.visible,
      containerLabel: meta.containerLabel,
      sectionContext: meta.sectionContext,
      isFormula: meta.isFormula,
    };
  }

  function captureLiveScheduleDomSnapshot(scheduleKey, scheduleMap) {
    const nodes = document.querySelectorAll('input, select, textarea, mat-select, [contenteditable="true"]');
    const controls = [];
    const metaByEl = new WeakMap();
    const map = scheduleMap || buildDynamicScheduleMap(activePayload);

    for (let i = 0; i < nodes.length && controls.length < 200; i++) {
      const el = nodes[i];
      if (!isRenderedForDiagnostics(el)) continue;
      const domRef = 'dom-' + controls.length;
      const meta = getControlMeta(el, domRef, map);
      metaByEl.set(el, meta);
      controls.push(toRedactedControlSummary(meta));
    }

    return {
      snapshot: {
        scheduleKey: scheduleKey || null,
        controlCount: controls.length,
        controls: controls,
      },
      metaByEl: metaByEl,
    };
  }

  function checkSemanticTypeCompatibility(meta, entry) {
    const tag = meta.tag;
    const typeAttr = meta.type;
    const fType = String(entry.fieldType || 'currency').toLowerCase();
    const entryBlob = normalizeText(String(entry.fieldId || '') + ' ' + String(entry.label || ''));
    const ctrlBlob = normalizeText(
      meta.id + ' ' + meta.name + ' ' + meta.formcontrolname + ' ' + meta.placeholder + ' ' + meta.associatedLabel + ' ' + meta.accessibleLabel
    );

    if (fType === 'radio') {
      if (tag !== 'INPUT' || typeAttr !== 'radio') {
        return { ok: false, reason: 'rejected_type_mismatch:expected_radio' };
      }
      return { ok: true, reason: null };
    }

    if (fType === 'select') {
      if (tag !== 'MAT-SELECT' && tag !== 'SELECT') {
        return { ok: false, reason: 'rejected_type_mismatch:expected_select' };
      }
      return { ok: true, reason: null };
    }

    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
      return { ok: false, reason: 'rejected_type_mismatch:expected_input' };
    }

    if (typeAttr === 'hidden' || typeAttr === 'file' || typeAttr === 'checkbox' || typeAttr === 'radio' || typeAttr === 'button' || typeAttr === 'submit' || typeAttr === 'password') {
      return { ok: false, reason: 'rejected_unsupported_input_type' };
    }

    if (entryBlob.includes('isin')) {
      if (typeAttr === 'number') return { ok: false, reason: 'rejected_type_mismatch:isin_cannot_be_number' };
      if (/\\b(amount|price|shares|qty|quantity|date|cost|fmv|consideration)\\b/i.test(ctrlBlob) && !ctrlBlob.includes('isin')) {
        return { ok: false, reason: 'rejected_semantic_mismatch:isin_vs_numeric' };
      }
    }

    if (fType === 'date') {
      if (typeAttr === 'number') return { ok: false, reason: 'rejected_type_mismatch:date_cannot_be_number' };
      const hasDateSignal =
        typeAttr === 'date' ||
        meta.placeholder.toLowerCase().includes('yyyy') ||
        meta.placeholder.toLowerCase().includes('dd-') ||
        meta.placeholder.toLowerCase().includes('dd/') ||
        /\\b(date|dob)\\b/i.test(ctrlBlob);
      if (!hasDateSignal) return { ok: false, reason: 'rejected_type_mismatch:missing_date_signal' };
      if (/\\b(amount|consideration|cost|salary|profit|loss|receipt|turnover)\\b/i.test(ctrlBlob) && !/\\b(date|dob)\\b/i.test(ctrlBlob)) {
        return { ok: false, reason: 'rejected_semantic_mismatch:date_vs_amount' };
      }
      return { ok: true, reason: null };
    }

    if (fType === 'currency' || fType === 'number') {
      if (typeAttr !== 'number' && typeAttr !== 'text' && typeAttr !== '') {
        return { ok: false, reason: 'rejected_type_mismatch:non_numeric_input_type' };
      }
      const fakeEl = {
        placeholder: meta.placeholder,
        id: meta.id,
        name: meta.name,
        getAttribute: (n) => (n === 'formcontrolname' ? meta.formcontrolname : null),
      };
      if (isNonNumericInputMetadata(fakeEl, meta.associatedLabel + ' ' + meta.accessibleLabel)) {
        return { ok: false, reason: 'rejected_semantic_mismatch:numeric_vs_non_numeric_meta' };
      }
      return { ok: true, reason: null };
    }

    if (fType === 'text') {
      if (typeAttr === 'number' || typeAttr === 'date') {
        return { ok: false, reason: 'rejected_type_mismatch:text_vs_' + typeAttr };
      }
      if (/\\b(pan|tan|isin|pincode|pin code|bsr|challan|address|name|trade name)\\b/i.test(entryBlob)) {
        if (/\\b(date|dob)\\b/i.test(ctrlBlob) && !/\\b(name|address|code|pan|tan|isin|bsr|pin)\\b/i.test(ctrlBlob)) {
          return { ok: false, reason: 'rejected_semantic_mismatch:text_vs_date' };
        }
      }
      return { ok: true, reason: null };
    }

    return { ok: true, reason: null };
  }

  function scoreControlMatch(meta, entry) {
    const targetId = String(entry.fieldId || '').trim();
    const entryType = String(entry.fieldType || 'currency').toLowerCase();
    const entryValStr = String(entry.value === null || entry.value === undefined ? '' : entry.value).trim();
    const targetNormPath = normalizeIndexedPath(targetId);
    const targetCompact = compactToken(targetId);
    const targetParts = targetId.split('.').filter(Boolean);
    const targetLeaf = targetParts.length > 0 ? targetParts[targetParts.length - 1] : '';
    const targetLeafLower = targetLeaf.toLowerCase();
    const entryLabelNorm = stripLabelPunctuation(entry.label || '');

    if (targetId && entryType === 'radio') {
      const radioIdTarget = targetId + '.' + entryValStr;
      if (meta.tag === 'INPUT' && meta.type === 'radio') {
        if (meta.id && meta.id === radioIdTarget) return { score: 100, strategy: 'exact_radio_id' };
        if (meta.name && meta.name === targetId && String(meta.value || '').toUpperCase() === entryValStr.toUpperCase()) {
          return { score: 99, strategy: 'exact_radio_name_value' };
        }
        if (meta.id && meta.id === targetId && String(meta.value || '').toUpperCase() === entryValStr.toUpperCase()) {
          return { score: 98, strategy: 'exact_radio_id_value' };
        }
      }
      return { score: 0, strategy: 'none' };
    }

    if (targetId) {
      if (meta.id && meta.id === targetId) return { score: 100, strategy: 'exact_id' };
      if (entryType === 'select' && meta.id && (meta.id === targetId + '_select' || meta.id + '_select' === targetId)) {
        return { score: 99, strategy: 'exact_mat_select_suffix' };
      }
      if (meta.name && meta.name === targetId) return { score: 99, strategy: 'exact_name' };
      if (meta.formcontrolname && meta.formcontrolname === targetId) return { score: 98, strategy: 'exact_formcontrolname' };
      if (meta.dataField && meta.dataField === targetId) return { score: 97, strategy: 'exact_data_field' };

      const idNormPath = normalizeIndexedPath(meta.id);
      const nameNormPath = normalizeIndexedPath(meta.name);
      if (targetNormPath && (idNormPath === targetNormPath || nameNormPath === targetNormPath)) {
        return { score: 95, strategy: 'exact_indexed_path' };
      }

      if (targetParts.length >= 2) {
        const rel2 = extractRelativeSegments(targetId, 2);
        if (rel2 && (idNormPath.endsWith('.' + rel2) || nameNormPath.endsWith('.' + rel2))) {
          return { score: 92, strategy: 'exact_relative_path' };
        }
      }

      if (targetCompact && (
        (meta.id && compactToken(meta.id) === targetCompact) ||
        (meta.name && compactToken(meta.name) === targetCompact) ||
        (meta.formcontrolname && compactToken(meta.formcontrolname) === targetCompact) ||
        (meta.dataField && compactToken(meta.dataField) === targetCompact)
      )) {
        return { score: 88, strategy: 'exact_compact_id' };
      }

      if (targetLeaf && targetLeaf.length >= 6 && GENERIC_LEAF_KEYS.indexOf(targetLeafLower) === -1) {
        const elIdLeaf = meta.id.includes('.') ? meta.id.split('.').pop().toLowerCase() : meta.id.toLowerCase();
        const elNameLeaf = meta.name.includes('.') ? meta.name.split('.').pop().toLowerCase() : meta.name.toLowerCase();
        const elFcnLeaf = meta.formcontrolname.toLowerCase();
        if (
          elIdLeaf === targetLeafLower ||
          elNameLeaf === targetLeafLower ||
          elFcnLeaf === targetLeafLower
        ) {
          return { score: 84, strategy: 'exact_leaf_key' };
        }
      }
    }

    if (entryLabelNorm && entryLabelNorm.length >= 4) {
      if (meta.associatedLabel && meta.associatedLabel === entryLabelNorm) {
        return { score: 75, strategy: 'exact_label' };
      }
      if (meta.accessibleLabel && meta.accessibleLabel === entryLabelNorm) {
        return { score: 72, strategy: 'exact_accessible_label' };
      }
    }

    return { score: 0, strategy: 'none' };
  }

  function resolveStrictControlForEntry(entry, usedElements, metaByEl, scheduleMap) {
    const map = scheduleMap || buildDynamicScheduleMap(activePayload);
    const fType = String(entry.fieldType || 'currency').toLowerCase();
    const selector = fType === 'select'
      ? 'mat-select, select'
      : (fType === 'radio' ? 'input[type="radio"]' : 'input, textarea');
    const nodes = document.querySelectorAll(selector);
    const entryRoot = entry.fieldId && entry.fieldId.includes('.') ? entry.fieldId.split('.')[0] : '';
    const entryTok = toCanonicalScheduleToken(entry.scheduleKey || entryRoot);

    const eligible = [];
    const rejected = [];

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!isRenderedForDiagnostics(el)) continue;
      const meta = (metaByEl && metaByEl.get(el)) || getControlMeta(el, 'dom-' + i, map);
      const match = scoreControlMatch(meta, entry);
      if (match.score <= 0) continue;

      if (meta.isFormula) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_formula' });
        continue;
      }
      if (meta.disabled) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_disabled' });
        continue;
      }
      if (meta.readOnly) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_readonly' });
        continue;
      }
      const targetIdStr = String(entry.fieldId || '').trim();
      const hasFullFieldPathIdentity =
        targetIdStr.includes('.') &&
        (match.strategy === 'exact_id' ||
          match.strategy === 'exact_mat_select_suffix' ||
          match.strategy === 'exact_radio_id' ||
          match.strategy === 'exact_radio_name_value' ||
          match.strategy === 'exact_name' ||
          match.strategy === 'exact_formcontrolname' ||
          match.strategy === 'exact_data_field' ||
          match.strategy === 'exact_indexed_path' ||
          match.strategy === 'exact_compact_id');
      if (!meta.scheduleToken) {
        // Missing control schedule metadata may ONLY be accepted when an exact full field-path
        // identity establishes the schedule. Leaf-key, label, and relative-path matches fail closed.
        const fullPathMatchesEntryTok =
          hasFullFieldPathIdentity &&
          Boolean(entryTok) &&
          areScheduleTokensCompatible(entryTok, toCanonicalScheduleToken(targetIdStr.split('.')[0]));
        if (!fullPathMatchesEntryTok) {
          rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_missing_schedule_metadata' });
          continue;
        }
      } else if (!entryTok) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_missing_schedule_metadata' });
        continue;
      } else if (!areScheduleTokensCompatible(entryTok, meta.scheduleToken)) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_schedule_mismatch' });
        continue;
      }
      const sem = checkSemanticTypeCompatibility(meta, entry);
      if (!sem.ok) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: sem.reason });
        continue;
      }
      if (usedElements && usedElements.indexOf(el) !== -1) {
        rejected.push({ meta: meta, score: match.score, strategy: match.strategy, reason: 'rejected_already_assigned' });
        continue;
      }

      eligible.push({ el: el, meta: meta, score: match.score, strategy: match.strategy });
    }

    eligible.sort((a, b) => b.score - a.score);
    rejected.sort((a, b) => b.score - a.score);

    const topCandidates = eligible.slice(0, 3).map((c) => ({
      domRef: c.meta.domRef,
      id: c.meta.id,
      name: c.meta.name,
      formcontrolname: c.meta.formcontrolname,
      strategy: c.strategy,
      score: c.score,
    }));

    if (eligible.length === 0) {
      const topRej = rejected.length > 0 ? rejected[0] : null;
      return {
        matched: false,
        el: null,
        meta: null,
        strategy: 'none',
        confidence: topRej ? topRej.score : 0,
        rejectionReason: topRej ? topRej.reason : 'no_matching_control',
        candidateCount: 0,
        rejectedCount: rejected.length,
        topCandidates: rejected.slice(0, 3).map((r) => ({
          domRef: r.meta.domRef,
          id: r.meta.id,
          name: r.meta.name,
          strategy: r.strategy,
          score: r.score,
          reason: r.reason,
        })),
      };
    }

    // Strict ambiguity guard: reject ties at the top confidence score.
    if (eligible.length >= 2 && eligible[0].score === eligible[1].score) {
      return {
        matched: false,
        el: null,
        meta: null,
        strategy: 'rejected_ambiguous',
        confidence: eligible[0].score,
        rejectionReason: 'rejected_ambiguous:tied_candidates',
        candidateCount: eligible.length,
        rejectedCount: rejected.length,
        topCandidates: topCandidates,
      };
    }

    // Require high-confidence unique match (no loose partial matching exists in scoreControlMatch).
    const winner = eligible[0];
    return {
      matched: true,
      el: winner.el,
      meta: winner.meta,
      strategy: winner.strategy,
      confidence: winner.score,
      rejectionReason: null,
      candidateCount: eligible.length,
      rejectedCount: rejected.length,
      topCandidates: topCandidates,
    };
  }

  function findBestInputForEntry(entry, usedElements, metaByEl, scheduleMap) {
    const res = resolveStrictControlForEntry(entry, usedElements, metaByEl, scheduleMap);
    if (!res.matched) return null;
    return { el: res.el, score: res.confidence, strategy: res.strategy, meta: res.meta };
  }

  function normalizeCalendarDate(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const iso = s.match(/^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})$/);
    if (iso) {
      return iso[1] + '-' + iso[2].padStart(2, '0') + '-' + iso[3].padStart(2, '0');
    }
    const dmyNum = s.match(/^(\\d{1,2})[-/](\\d{1,2})[-/](\\d{4})$/);
    if (dmyNum) {
      return dmyNum[3] + '-' + dmyNum[2].padStart(2, '0') + '-' + dmyNum[1].padStart(2, '0');
    }
    const dmyMon = s.match(/^(\\d{1,2})[\\s/-]+([a-zA-Z]{3})[a-zA-Z]*[\\s/-]+(\\d{4})$/);
    if (dmyMon) {
      const m = MONTH_MAP[dmyMon[2].toLowerCase()];
      if (m) return dmyMon[3] + '-' + m + '-' + dmyMon[1].padStart(2, '0');
    }
    return normalizeText(s);
  }

  function verifyReadbackValue(intendedValue, readbackValue, fieldType) {
    const fType = String(fieldType || 'currency').toLowerCase();
    const expStr = String(intendedValue === null || intendedValue === undefined ? '' : intendedValue).trim();
    const actStr = String(readbackValue === null || readbackValue === undefined ? '' : readbackValue).trim();

    if (!expStr) return { ok: false, reason: 'empty_expected_value' };
    if (!actStr) return { ok: false, reason: 'empty_readback' };

    if (fType === 'currency' || fType === 'number') {
      const expClean = stripNonNumericText(expStr);
      const actClean = stripNonNumericText(actStr);
      if (!expClean || !actClean) return { ok: false, reason: 'non_numeric_readback' };
      const expNum = Number(expClean);
      const actNum = Number(actClean);
      if (!Number.isFinite(expNum) || !Number.isFinite(actNum)) {
        return { ok: false, reason: 'invalid_number_readback' };
      }
      if (Math.abs(expNum - actNum) <= 0.005) {
        return { ok: true, reason: null };
      }
      return { ok: false, reason: 'numeric_value_mismatch', recalculated: true };
    }

    if (fType === 'date') {
      const expDate = normalizeCalendarDate(expStr);
      const actDate = normalizeCalendarDate(actStr);
      if (expDate && actDate && expDate === actDate) return { ok: true, reason: null };
      return { ok: false, reason: 'date_value_mismatch' };
    }

    if (fType === 'radio') {
      if (actStr.toUpperCase() === expStr.toUpperCase()) return { ok: true, reason: null };
      return { ok: false, reason: 'radio_value_mismatch' };
    }

    if (fType === 'select') {
      const expNorm = normalizeText(expStr);
      const actNorm = normalizeText(actStr);
      if (
        actNorm === expNorm ||
        actNorm.startsWith(expNorm + ' -') ||
        actNorm.startsWith(expNorm + '-') ||
        actNorm.startsWith(expNorm + ' ') ||
        (expNorm.length >= 2 && actNorm.includes(expNorm))
      ) {
        return { ok: true, reason: null };
      }
      return { ok: false, reason: 'select_value_mismatch' };
    }

    // Text comparison (exact trimmed case-insensitive).
    if (expStr.toUpperCase() === actStr.toUpperCase()) return { ok: true, reason: null };
    return { ok: false, reason: 'text_value_mismatch' };
  }

  function matchSelectOptionExactOrCode(optText, optValue, targetNorm) {
    if (optValue && normalizeText(optValue) === targetNorm) return true;
    if (optText === targetNorm) return true;
    if (
      optText.startsWith(targetNorm + ' -') ||
      optText.startsWith(targetNorm + '-') ||
      optText.startsWith(targetNorm + ' ')
    ) {
      return true;
    }
    return false;
  }

  function pickUniqueSelectOption(candidates, targetNorm) {
    // 1) Exact normalized text or value
    const exact = candidates.filter((c) => c.optText === targetNorm || (c.optVal && normalizeText(c.optVal) === targetNorm));
    if (exact.length === 1) return { match: exact[0], reason: null };
    if (exact.length > 1) return { match: null, reason: 'rejected_ambiguous_select_option' };
    // 2) Code-prefix match ("29" -> "29-Tamil Nadu", "14001" -> "14001-Software development")
    const prefix = candidates.filter((c) => matchSelectOptionExactOrCode(c.optText, c.optVal, targetNorm));
    if (prefix.length === 1) return { match: prefix[0], reason: null };
    if (prefix.length > 1) return { match: null, reason: 'rejected_ambiguous_select_option' };
    // 3) Single unambiguous token-contains fallback (for EmployerCategory_select, TDSSection_select, etc.)
    const contains = candidates.filter((c) => targetNorm.length >= 2 && c.optText.includes(targetNorm));
    if (contains.length === 1) return { match: contains[0], reason: null };
    if (contains.length > 1) return { match: null, reason: 'rejected_ambiguous_select_option' };
    return { match: null, reason: 'select_option_missing' };
  }

  function readControlCurrentValue(el) {
    if (!el) return '';
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'INPUT' && String(el.type || '').toLowerCase() === 'radio') {
      return el.checked ? String(el.value || 'true') : '';
    }
    if (tag === 'SELECT') {
      const idx = typeof el.selectedIndex === 'number' ? el.selectedIndex : -1;
      if (idx >= 0 && el.options && el.options[idx]) {
        return String(el.options[idx].text || el.options[idx].textContent || el.value || '');
      }
      return String(el.value || '');
    }
    if (tag === 'MAT-SELECT') {
      return String(el.innerText || el.textContent || '');
    }
    return String(el.value || '');
  }

  async function writeSelectElement(selEl, entry, dryRun) {
    const tag = String(selEl.tagName || '').toUpperCase();
    const targetNorm = normalizeText(entry.value);
    if (!targetNorm) return { wrote: false, readback: '', reason: 'empty_target_value' };

    if (dryRun) {
      return { wrote: false, readback: '', dryRun: true, reason: null };
    }

    if (tag === 'SELECT') {
      const options = selEl.options || [];
      const candidates = [];
      for (let i = 0; i < options.length; i++) {
        const opt = options[i];
        candidates.push({
          opt: opt,
          optVal: String(opt.value || ''),
          optText: normalizeText(opt.text || opt.textContent || ''),
        });
      }
      const picked = pickUniqueSelectOption(candidates, targetNorm);
      if (!picked.match) {
        return { wrote: false, readback: readControlCurrentValue(selEl), reason: picked.reason };
      }
      selEl.value = picked.match.optVal;
      if (typeof selEl.dispatchEvent === 'function') {
        if (typeof Event === 'function') {
          selEl.dispatchEvent(new Event('input', { bubbles: true }));
          selEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (typeof FocusEvent === 'function') {
          selEl.dispatchEvent(new FocusEvent('blur', { bubbles: false }));
          selEl.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        }
      }
      return { wrote: true, wroteValue: String(entry.value), readback: picked.match.optText || picked.match.optVal, reason: null };
    }

    // Angular Material <mat-select>
    if (typeof selEl.scrollIntoView === 'function') selEl.scrollIntoView({ block: 'center' });
    selEl.click();
    await sleep(250);

    const options = document.querySelectorAll('.cdk-overlay-container mat-option');
    const candidates = [];
    for (let i = 0; i < options.length; i++) {
      const opt = options[i];
      if (!isVisible(opt)) continue;
      candidates.push({
        opt: opt,
        optVal: opt.getAttribute ? (opt.getAttribute('value') || '') : '',
        optText: normalizeText(opt.innerText || opt.textContent || ''),
      });
    }
    const picked = pickUniqueSelectOption(candidates, targetNorm);

    if (picked.match) {
      picked.match.opt.click();
      await sleep(250);
      return {
        wrote: true,
        wroteValue: String(entry.value),
        readback: readControlCurrentValue(selEl) || picked.match.optText,
        reason: null,
      };
    }

    // Close overlay cleanly if missing or ambiguous.
    if (document.body && typeof document.body.click === 'function') document.body.click();
    await sleep(150);
    return {
      wrote: false,
      readback: readControlCurrentValue(selEl),
      reason: picked.reason === 'select_option_missing' ? 'mat_select_option_missing' : picked.reason,
    };
  }

  async function writeEntry(entry, dryRun, usedElements, metaByEl, scheduleMap) {
    if (entry.value === undefined || entry.value === null || entry.value === '') {
      return { matched: false, wrote: false, readbackVerified: false, rejectionReason: 'empty_payload_value', strategy: 'none', confidence: 0 };
    }

    const resolution = resolveStrictControlForEntry(entry, usedElements, metaByEl, scheduleMap);
    if (!resolution.matched || !resolution.el) {
      return {
        matched: false,
        wrote: false,
        readbackVerified: false,
        strategy: resolution.strategy,
        confidence: resolution.confidence,
        rejectionReason: resolution.rejectionReason,
        candidateCount: resolution.candidateCount,
        topCandidates: resolution.topCandidates,
        selectedControl: null,
      };
    }

    const el = resolution.el;
    const meta = resolution.meta;
    usedElements.push(el);
    const controlSummary = toRedactedControlSummary(meta);

    if (entry.fieldType === 'radio') {
      if (dryRun) {
        return {
          matched: true,
          wrote: false,
          readbackVerified: false,
          strategy: resolution.strategy,
          confidence: resolution.confidence,
          selectedControl: controlSummary,
          domId: meta.id,
          domRef: meta.domRef,
          dryRun: true,
        };
      }
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
      const lblEl = meta.id ? document.getElementById(meta.id + '_lbl') : null;
      if (typeof el.click === 'function') el.click();
      if (!el.checked && lblEl && typeof lblEl.click === 'function') lblEl.click();
      await sleep(250);
      const isChecked = Boolean(el.checked);
      return {
        matched: true,
        wrote: true,
        readbackVerified: isChecked,
        verificationError: isChecked ? null : 'radio_not_checked_after_click',
        strategy: resolution.strategy,
        confidence: resolution.confidence,
        selectedControl: controlSummary,
        domId: meta.id,
        domRef: meta.domRef,
        wroteValue: String(entry.value),
        readback: isChecked ? String(el.value || entry.value) : '',
        el: el,
      };
    }

    if (entry.fieldType === 'select') {
      const selRes = await writeSelectElement(el, entry, dryRun);
      if (dryRun) {
        return {
          matched: true,
          wrote: false,
          readbackVerified: false,
          strategy: resolution.strategy,
          confidence: resolution.confidence,
          selectedControl: controlSummary,
          domId: meta.id,
          domRef: meta.domRef,
          dryRun: true,
        };
      }
      if (!selRes.wrote) {
        return {
          matched: true,
          wrote: false,
          readbackVerified: false,
          strategy: resolution.strategy,
          confidence: resolution.confidence,
          rejectionReason: selRes.reason,
          selectedControl: controlSummary,
          domId: meta.id,
          domRef: meta.domRef,
          verificationError: selRes.reason,
        };
      }
      const check = verifyReadbackValue(selRes.wroteValue, selRes.readback, 'select');
      return {
        matched: true,
        wrote: true,
        readbackVerified: check.ok,
        verificationError: check.reason,
        strategy: resolution.strategy,
        confidence: resolution.confidence,
        selectedControl: controlSummary,
        domId: meta.id,
        domRef: meta.domRef,
        wroteValue: selRes.wroteValue,
        readback: selRes.readback,
        el: el,
      };
    }

    let writeVal = String(entry.value);
    if (entry.fieldType === 'currency' || entry.fieldType === 'number') {
      const cleaned = stripNonNumericText(writeVal);
      if (!cleaned) {
        return {
          matched: true,
          wrote: false,
          readbackVerified: false,
          strategy: resolution.strategy,
          confidence: resolution.confidence,
          rejectionReason: 'invalid_numeric_payload_value',
          selectedControl: controlSummary,
          domId: meta.id,
          domRef: meta.domRef,
        };
      }
      writeVal = cleaned;
    }

    if (dryRun) {
      if (el.style) el.style.outline = '2px solid #d9a05b';
      return {
        matched: true,
        wrote: false,
        readbackVerified: false,
        strategy: resolution.strategy,
        confidence: resolution.confidence,
        selectedControl: controlSummary,
        domId: meta.id,
        domRef: meta.domRef,
        dryRun: true,
      };
    }

    const prev = setNativeInputValue(el, writeVal);
    lastUndoSnapshot.push({ el: el, prev: prev });
    const readback = readControlCurrentValue(el);
    const check = verifyReadbackValue(writeVal, readback, entry.fieldType);

    return {
      matched: true,
      wrote: true,
      readbackVerified: check.ok,
      verificationError: check.reason,
      strategy: resolution.strategy,
      confidence: resolution.confidence,
      selectedControl: controlSummary,
      domId: meta.id,
      domRef: meta.domRef,
      wroteValue: writeVal,
      readback: readback,
      el: el,
    };
  }

  function findActionButtonByLabel(exactLabel, idSuffix) {
    const buttons = document.querySelectorAll('button, input[type="button"], input[type="submit"]');
    const suffixLower = idSuffix ? String(idSuffix).toLowerCase() : '';
    let fallback = null;
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn)) continue;
      if (btn.disabled) continue;
      const lbl = getButtonLabel(btn);
      const id = String(btn.id || '');
      const idLower = id.toLowerCase();
      if (isForbiddenButtonText(lbl)) continue;
      if (lbl === exactLabel || (suffixLower && idLower.endsWith(suffixLower))) {
        if (suffixLower && idLower.endsWith(suffixLower)) return btn;
        if (!fallback) fallback = btn;
      }
    }
    return fallback;
  }

  function buildExactSaveIdTargets(rawKey) {
    const raw = String(rawKey || '').trim();
    if (!raw) return [];
    const targets = [];
    const addTarget = (val) => {
      const v = String(val || '').trim().toLowerCase();
      if (v && targets.indexOf(v) === -1) targets.push(v);
    };
    addTarget(raw);
    const noIdx = raw.replace(/\\.\\d+$/, '');
    addTarget(noIdx);
    const parts = raw.split('.').filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!/^\\d+$/.test(parts[i])) {
        addTarget(parts[i]);
        break;
      }
    }
    return targets;
  }

  function buttonIdMatchesExactSaveTarget(buttonId, targetLower) {
    const idLower = String(buttonId || '').trim().toLowerCase();
    if (!idLower.endsWith('_save') || !targetLower) return false;
    const baseLower = idLower.slice(0, -5).replace(/\\.\\d+$/, '');
    return (
      baseLower === targetLower ||
      baseLower.endsWith('.' + targetLower) ||
      baseLower.endsWith('_' + targetLower)
    );
  }

  function findSaveButtonResolution(scheduleKey) {
    const raw = String(scheduleKey || '').trim();
    if (!raw) {
      return { btn: null, reason: 'save_target_identity_missing', matchCount: 0, candidateIds: [] };
    }
    const targets = buildExactSaveIdTargets(raw);
    const targetTok = toCanonicalScheduleToken(raw);
    const buttons = document.querySelectorAll('button, input[type="button"], input[type="submit"]');
    const exactMatches = [];
    const scopedLabelMatches = [];

    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn) || btn.disabled) continue;
      const lbl = getButtonLabel(btn);
      if (isForbiddenButtonText(lbl)) continue;
      const id = String(btn.id || '').trim();
      const idLower = id.toLowerCase();

      // 1. Exact schedule- or child-subform-specific *_save id match (never generic '_save').
      let matchedExact = false;
      for (let t = 0; t < targets.length; t++) {
        if (buttonIdMatchesExactSaveTarget(id, targets[t])) {
          matchedExact = true;
          break;
        }
      }
      if (matchedExact) {
        if (exactMatches.indexOf(btn) === -1) exactMatches.push(btn);
        continue;
      }

      // 2. Label 'save' ONLY when strictly scoped inside a matching [data-itd-schedule] container
      //    and NOT carrying a conflicting explicit *_save id for another schedule/subform.
      if (lbl === 'save' && btn.closest) {
        const sec = btn.closest('[data-itd-schedule]');
        const secAttr = sec && sec.getAttribute ? String(sec.getAttribute('data-itd-schedule') || '').trim() : '';
        if (secAttr) {
          const secTok = toCanonicalScheduleToken(secAttr);
          const secLower = secAttr.toLowerCase();
          const sameIdentity = secLower === raw.toLowerCase() || (Boolean(targetTok) && secTok === targetTok);
          if (sameIdentity) {
            if (idLower.endsWith('_save')) {
              const idBaseTok = toCanonicalScheduleToken(id.slice(0, -5).replace(/\\.\\d+$/, ''));
              if (idBaseTok && targetTok && idBaseTok !== targetTok) continue;
              if (targets.indexOf(id.slice(0, -5).replace(/\\.\\d+$/, '').toLowerCase()) === -1) continue;
            }
            if (scopedLabelMatches.indexOf(btn) === -1) scopedLabelMatches.push(btn);
          }
        }
      }
    }

    if (exactMatches.length === 1) {
      return { btn: exactMatches[0], reason: null, matchCount: 1, candidateIds: [String(exactMatches[0].id || '')] };
    }
    if (exactMatches.length > 1) {
      return {
        btn: null,
        reason: 'save_button_ambiguous',
        matchCount: exactMatches.length,
        candidateIds: exactMatches.map((b) => String(b.id || '')),
      };
    }
    if (scopedLabelMatches.length === 1) {
      return {
        btn: scopedLabelMatches[0],
        reason: null,
        matchCount: 1,
        candidateIds: [String(scopedLabelMatches[0].id || '')],
      };
    }
    if (scopedLabelMatches.length > 1) {
      return {
        btn: null,
        reason: 'save_button_ambiguous',
        matchCount: scopedLabelMatches.length,
        candidateIds: scopedLabelMatches.map((b) => String(b.id || '')),
      };
    }
    return { btn: null, reason: 'save_button_not_found', matchCount: 0, candidateIds: [] };
  }

  function findSaveButtonForSchedule(scheduleKey) {
    return findSaveButtonResolution(scheduleKey).btn;
  }

  function findExplicitSaveConfirmationBanner() {
    const nodes = document.querySelectorAll('.snack-bar-container, mat-snack-bar-container, [role="alert"], .toast, .alert-success, .success-message');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (!isRenderedForDiagnostics(el)) continue;
      const txt = normalizeText(el.innerText || el.textContent || '');
      if (
        txt.includes('saved successfully') ||
        txt.includes('changes saved') ||
        txt.includes('details saved') ||
        txt.includes('data saved')
      ) {
        return txt.slice(0, 100);
      }
    }
    return '';
  }

  function isControlMountedInBody(el) {
    if (!el || el.isConnected === false) return false;
    if (document.body && typeof document.body.contains === 'function') {
      return document.body.contains(el);
    }
    return el.isConnected === true;
  }

  function isControlCompatibleWithRecord(el, rec, scheduleMap) {
    if (!el || !rec) return false;
    const fieldId = String(rec.fieldId || '').trim();
    const entryRoot = fieldId.includes('.') ? fieldId.split('.')[0] : '';
    const entryTok = toCanonicalScheduleToken(rec.scheduleKey || entryRoot);
    const ctrlTok = extractControlScheduleToken(el, scheduleMap);

    if (ctrlTok) {
      return Boolean(entryTok) && areScheduleTokensCompatible(entryTok, ctrlTok);
    }
    // When control schedule metadata is missing, allow ONLY if an explicit attribute on the
    // control establishes the exact full dot-delimited field path matching entryTok.
    if (!fieldId.includes('.') || !entryTok) return false;
    const normTarget = normalizeIndexedPath(fieldId);
    const compactTarget = compactToken(fieldId);
    const attrs = [
      String(el.id || ''),
      String((el.getAttribute && el.getAttribute('name')) || el.name || ''),
      String((el.getAttribute && el.getAttribute('formcontrolname')) || ''),
      String((el.getAttribute && el.getAttribute('data-itd-field')) || ''),
    ];
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i].trim();
      if (!a) continue;
      if (a === fieldId || normalizeIndexedPath(a) === normTarget || compactToken(a) === compactTarget) {
        return areScheduleTokensCompatible(entryTok, toCanonicalScheduleToken(fieldId.split('.')[0]));
      }
    }
    return false;
  }

  function verifyPersistedRecordsInDom(matchedRecords, scheduleMap) {
    const map = scheduleMap || buildDynamicScheduleMap(activePayload);
    let verifiedCount = 0;
    let failedCount = 0;
    let missingCount = 0;
    let recalculatedCount = 0;
    let ambiguousCount = 0;
    const failures = [];
    const records = Array.isArray(matchedRecords) ? matchedRecords : [];

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      if (!rec) {
        failedCount++;
        missingCount++;
        failures.push({ fieldId: '', domId: '', reason: 'post_save_control_missing' });
        continue;
      }
      if (rec.missingControlIdentity) {
        missingCount++;
        failedCount++;
        failures.push({ fieldId: rec.fieldId || '', domId: '', reason: 'missing_matched_control_identity' });
        continue;
      }

      let liveEl = null;
      if (rec.domId && typeof document.getElementById === 'function') {
        const byId = document.getElementById(rec.domId);
        if (byId && isControlMountedInBody(byId)) {
          if (!isControlCompatibleWithRecord(byId, rec, map)) {
            failedCount++;
            failures.push({ fieldId: rec.fieldId, domId: rec.domId, reason: 'post_save_control_schedule_mismatch' });
            continue;
          }
          liveEl = byId;
        }
      }
      if (!liveEl && rec.el && isControlMountedInBody(rec.el)) {
        if (!isControlCompatibleWithRecord(rec.el, rec, map)) {
          failedCount++;
          failures.push({ fieldId: rec.fieldId, domId: rec.domId || '', reason: 'post_save_control_schedule_mismatch' });
          continue;
        }
        liveEl = rec.el;
      }
      if (!liveEl && rec.name) {
        const byName = document.querySelectorAll('input, textarea, select, mat-select');
        const eligibleNameMatches = [];
        let incompatibleNameMatches = 0;
        for (let j = 0; j < byName.length; j++) {
          const cand = byName[j];
          if (!isControlMountedInBody(cand)) continue;
          const candName = String((cand.getAttribute && cand.getAttribute('name')) || cand.name || '');
          if (candName !== rec.name) continue;
          if (isControlCompatibleWithRecord(cand, rec, map)) {
            eligibleNameMatches.push(cand);
          } else {
            incompatibleNameMatches++;
          }
        }
        if (eligibleNameMatches.length > 1) {
          ambiguousCount++;
          failedCount++;
          failures.push({
            fieldId: rec.fieldId,
            domId: rec.domId || '',
            name: rec.name,
            reason: 'post_save_control_ambiguous',
            candidateCount: eligibleNameMatches.length,
          });
          continue;
        }
        if (eligibleNameMatches.length === 1) {
          liveEl = eligibleNameMatches[0];
        } else if (incompatibleNameMatches > 0) {
          failedCount++;
          failures.push({
            fieldId: rec.fieldId,
            domId: rec.domId || '',
            name: rec.name,
            reason: 'post_save_control_schedule_mismatch',
          });
          continue;
        }
      }
      if (!liveEl) {
        missingCount++;
        failedCount++;
        failures.push({ fieldId: rec.fieldId, domId: rec.domId || '', reason: 'post_save_control_missing' });
        continue;
      }
      const liveVal = readControlCurrentValue(liveEl);
      const check = verifyReadbackValue(rec.expectedValue, liveVal, rec.fieldType);
      if (check.ok) {
        verifiedCount++;
      } else {
        failedCount++;
        if (check.recalculated) recalculatedCount++;
        failures.push({
          fieldId: rec.fieldId,
          domId: rec.domId || '',
          reason: check.recalculated ? 'post_save_value_recalculated_or_mismatch' : check.reason,
          expectedMeta: redactValueForLog(rec.expectedValue),
          actualMeta: redactValueForLog(liveVal),
        });
      }
    }

    return {
      ok: records.length > 0 && failedCount === 0 && verifiedCount === records.length,
      verifiedCount: verifiedCount,
      failedCount: failedCount,
      missingCount: missingCount,
      recalculatedCount: recalculatedCount,
      ambiguousCount: ambiguousCount,
      failures: failures,
    };
  }

  function findUniqueChildReopenTrigger(childKey) {
    const childToken = getChildSaveTokenFromMarker(childKey);
    if (!childToken) return null;
    const tokLower = childToken.toLowerCase();
    const candidates = document.querySelectorAll('button, a, [role="button"]');
    const matches = [];
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!isVisible(el) || el.disabled) continue;
      const lbl = getButtonLabel(el);
      const idLower = String(el.id || '').toLowerCase();
      // Strictly exclude Add/Create/Delete/Save/Submit triggers so we never create duplicate rows.
      if (isForbiddenButtonText(lbl)) continue;
      if (lbl === 'add' || lbl.includes('add another') || lbl === 'save' || lbl === 'confirm') continue;
      if (idLower.includes('add') || idLower.includes('delete') || idLower.includes('remove') || idLower.includes('_save')) continue;
      const isEditLike =
        lbl === 'edit' ||
        lbl === 'view' ||
        lbl === 'modify' ||
        idLower.includes('edit') ||
        idLower.includes('view') ||
        idLower.includes('modify');
      if (isEditLike && idLower.includes(tokLower)) {
        matches.push(el);
      }
    }
    return matches.length === 1 ? matches[0] : null;
  }

  async function tryReopenChildAndVerify(childKey, childRecords, scheduleMap) {
    const records = Array.isArray(childRecords) ? childRecords : [];
    if (records.length === 0) {
      return { ok: false, mode: 'no_child_records', verifiedCount: 0, failedCount: 0, missingCount: 0, recalculatedCount: 0, ambiguousCount: 0, failures: [] };
    }
    const inlineCheck = verifyPersistedRecordsInDom(records, scheduleMap);
    if (inlineCheck.ok) {
      return {
        ok: true,
        mode: 'inline_persisted_readback',
        verifiedCount: inlineCheck.verifiedCount,
        failedCount: inlineCheck.failedCount,
        missingCount: inlineCheck.missingCount,
        recalculatedCount: inlineCheck.recalculatedCount,
        ambiguousCount: inlineCheck.ambiguousCount,
        failures: inlineCheck.failures,
      };
    }
    // If any control is ALREADY mounted and failed value/ambiguity/schedule check, fail immediately
    // rather than trying to click a reopen trigger.
    const hasNonMissingFailure = inlineCheck.failures.some(
      (f) => f && f.reason !== 'post_save_control_missing',
    );
    if (hasNonMissingFailure) {
      return {
        ok: false,
        mode: 'inline_readback_failed',
        verifiedCount: inlineCheck.verifiedCount,
        failedCount: inlineCheck.failedCount,
        missingCount: inlineCheck.missingCount,
        recalculatedCount: inlineCheck.recalculatedCount,
        ambiguousCount: inlineCheck.ambiguousCount,
        failures: inlineCheck.failures,
      };
    }
    const reopenTrigger = findUniqueChildReopenTrigger(childKey);
    if (!reopenTrigger) {
      return {
        ok: false,
        mode: 'reopen_trigger_unavailable',
        verifiedCount: inlineCheck.verifiedCount,
        failedCount: inlineCheck.failedCount,
        missingCount: inlineCheck.missingCount,
        recalculatedCount: inlineCheck.recalculatedCount,
        ambiguousCount: inlineCheck.ambiguousCount,
        failures: inlineCheck.failures,
      };
    }
    logEvent('child_reopen_for_verification', { schedule: childKey, id: reopenTrigger.id || '' });
    reopenTrigger.click();
    await waitForDomMutation(2000);
    const snap = captureLiveScheduleDomSnapshot(childKey, scheduleMap);
    logEvent('schedule_dom_snapshot', snap.snapshot);
    const reopenedCheck = verifyPersistedRecordsInDom(records, scheduleMap);
    return {
      ok: reopenedCheck.ok,
      mode: reopenedCheck.ok ? 'reopened_persisted_readback' : 'reopened_readback_failed',
      verifiedCount: reopenedCheck.verifiedCount,
      failedCount: reopenedCheck.failedCount,
      missingCount: reopenedCheck.missingCount,
      recalculatedCount: reopenedCheck.recalculatedCount,
      ambiguousCount: reopenedCheck.ambiguousCount,
      failures: reopenedCheck.failures,
    };
  }

  function verifyPostSaveState(matchedRecords, preSaveHash, scheduleMap) {
    const nowHash = String(window.location.hash || '');
    const nowPage = detectCurrentPage();
    const banner = findExplicitSaveConfirmationBanner();
    if (nowHash !== preSaveHash || nowPage.isReturnSummary) {
      return {
        ok: Boolean(banner),
        navigatedAway: true,
        confirmationBanner: banner,
        verifiedCount: 0,
        failedCount: 0,
        missingCount: 0,
        recalculatedCount: 0,
        ambiguousCount: 0,
        failures: [],
      };
    }

    const records = Array.isArray(matchedRecords) ? matchedRecords : [];
    const domCheck = verifyPersistedRecordsInDom(records, scheduleMap);
    // When records exist, require EVERY control to pass readback (banner cannot override wiped/recalculated values).
    // When no records exist, fail closed unless an explicit portal confirmation banner is visible.
    const ok = records.length > 0 ? domCheck.ok : Boolean(banner);

    return {
      ok: ok,
      navigatedAway: false,
      confirmationBanner: banner,
      verifiedCount: domCheck.verifiedCount,
      failedCount: domCheck.failedCount,
      missingCount: domCheck.missingCount,
      recalculatedCount: domCheck.recalculatedCount,
      ambiguousCount: domCheck.ambiguousCount,
      failures: domCheck.failures,
    };
  }

  async function zeroFillBlankNumericInputs() {
    let filled = 0;
    const inputs = document.querySelectorAll('input');
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      if (!isSafeEditableInput(el)) continue;
      const typeAttr = String(el.type || 'text').toLowerCase();
      if (typeAttr !== 'number' && typeAttr !== 'text') continue;
      if (isNonNumericInputMetadata(el, getAssociatedLabelText(el) + ' ' + getAccessibleLabelText(el))) continue;
      if (String(el.value || '').trim() !== '') continue;
      const prev = setNativeInputValue(el, '0');
      lastUndoSnapshot.push({ el: el, prev: prev });
      filled++;
      logEvent('empty_schedule_zero_fill', { domId: el.id || '', domName: el.name || '' });
    }
    return filled;
  }

  function snapshotVisibleInputs() {
    const captured = captureLiveScheduleDomSnapshot(detectCurrentPage().activeScheduleKey || null);
    return captured.snapshot.controls;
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
    const q = readQueueState();
    const liveDomSnapshotsCount = executionTrace.filter((t) => t && t.event === 'schedule_dom_snapshot').length;
    return JSON.stringify(
      {
        version: ENGINE_VERSION,
        timestamp: new Date().toISOString(),
        summary: {
          runOutcome: q.runOutcome,
          schedulesVisited: q.visitedSchedules.length,
          schedulesSavedAndVerified: q.savedVerifiedSchedules.length,
          schedulesBlocked: q.blockedSchedules.length,
          schedulesSkipped: q.skippedSchedules.length,
          emptySchedulesConfirmed: q.confirmedEmptySchedules,
          fieldsMatched: q.fieldsMatchedCount,
          fieldsWritten: q.fieldsWrittenCount,
          fieldsReadbackVerified: q.fieldsReadbackVerifiedCount,
          fieldsFailed: q.fieldsFailedCount,
          childSubformsPending: q.childSubformsPending.length,
          childSubformsCompleted: q.childSubformsCompleted.length,
          liveDomSnapshotsCount: liveDomSnapshotsCount,
          visitedSchedules: q.visitedSchedules,
          savedVerifiedSchedules: q.savedVerifiedSchedules,
          blockedSchedules: q.blockedSchedules,
          skippedSchedules: q.skippedSchedules,
          healedErrorSignatures: q.healedErrorSignatures,
          priorityScheduleTokens: q.priorityScheduleTokens,
        },
        pageDetection: detectCurrentPage(),
        queueState: q,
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

  function isPopulatedEntry(e) {
    if (!e) return false;
    if (e.value === null || e.value === undefined || e.value === '') return false;
    if (e.fieldType === 'currency' || e.fieldType === 'number') return Number(e.value) !== 0;
    return true;
  }

  async function fillActivePage(dryRun, overridePayload) {
    if (isSessionEnded()) {
      const q = readQueueState();
      q.isRunning = false;
      q.runOutcome = 'halted';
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
    logEvent('fill_active_page_start', { dryRun: Boolean(dryRun), page: page });

    if (!dryRun) {
      await expandAllAccordions();
    }

    const allEntries = getUnifiedEntries(payload);
    const scheduleMap = buildDynamicScheduleMap(payload);

    // Capture live DOM snapshot AFTER accordions expand and BEFORE matching begins.
    const liveCapture = captureLiveScheduleDomSnapshot(page.activeScheduleKey, scheduleMap);
    const metaByEl = liveCapture.metaByEl;
    logEvent('schedule_dom_snapshot', liveCapture.snapshot);

    const qStart = readQueueState();
    const completedChildSet = Array.isArray(qStart.completedChildFieldIds) ? qStart.completedChildFieldIds : [];
    const pendingSubform = qStart.pendingSubformFill;
    const isInPendingChild = Boolean(
      pendingSubform &&
      (page.isSubform || String(window.location.hash || '') !== String(pendingSubform.parentHash || ''))
    );

    let rawScopedEntries = [];
    if (isInPendingChild && Array.isArray(pendingSubform.entryFieldIds) && pendingSubform.entryFieldIds.length > 0) {
      rawScopedEntries = allEntries.filter((e) => e && e.fieldId && pendingSubform.entryFieldIds.indexOf(e.fieldId) !== -1);
    } else if (isInPendingChild && pendingSubform.parentScheduleKey) {
      rawScopedEntries = filterEntriesForSchedule(allEntries, pendingSubform.parentScheduleKey);
    } else if (page.activeScheduleKey) {
      rawScopedEntries = filterEntriesForSchedule(allEntries, page.activeScheduleKey);
    }
    // Skip entries that were already completed inside a child subform for this parent schedule.
    const scopedEntries = rawScopedEntries.filter((e) => {
      if (!e || !e.fieldId) return true;
      return completedChildSet.indexOf(e.fieldId) === -1;
    });
    const requiredEntries = scopedEntries.filter(isPopulatedEntry);

    const usedElements = [];
    const filledEntryIndices = {};
    const verifiedEntryIndices = {};
    const matchedRecords = [];
    const diagnostics = [];
    let matchedCount = 0;
    let wroteCount = 0;
    let readbackVerifiedCount = 0;
    let verificationFailedCount = 0;

    const recordAttempt = async (entry, origIdx, activeMetaMap, afterGate) => {
      const res = await writeEntry(entry, dryRun, usedElements, activeMetaMap, scheduleMap);
      const diag = {
        scheduleKey: page.activeScheduleKey || null,
        fieldId: entry.fieldId,
        label: entry.label,
        fieldType: entry.fieldType,
        matched: Boolean(res.matched),
        selectedControl: res.selectedControl || null,
        matchStrategy: res.strategy || 'none',
        confidence: Number(res.confidence || 0),
        rejectionReason: res.rejectionReason || null,
        written: Boolean(res.wrote),
        readbackVerified: Boolean(res.readbackVerified),
        verificationError: res.verificationError || null,
        afterGate: afterGate || null,
      };
      diagnostics.push(diag);

      if (!res.matched && res.rejectionReason === 'rejected_disabled') {
        filledEntryIndices[origIdx] = true;
        verifiedEntryIndices[origIdx] = true;
        readbackVerifiedCount++;
        diag.rejectionReason = 'skipped_disabled_by_portal';
        logEvent('field_skipped_disabled_by_portal', {
          schedule: page.activeScheduleKey,
          fieldId: entry.fieldId,
          label: entry.label,
          fieldType: entry.fieldType,
          afterGate: afterGate || null,
        });
        return res;
      }

      if (res.matched) {
        matchedCount++;
        filledEntryIndices[origIdx] = true;
        logEvent('field_matched', {
          schedule: page.activeScheduleKey,
          fieldId: entry.fieldId,
          label: entry.label,
          fieldType: entry.fieldType,
          domRef: res.domRef || '',
          domId: res.domId || '',
          matchStrategy: res.strategy,
          confidence: res.confidence,
          selectedControl: res.selectedControl || null,
          afterGate: afterGate || null,
        });
      }

      if (res.wrote && !dryRun) {
        wroteCount++;
        logEvent('field_written', {
          schedule: page.activeScheduleKey,
          fieldId: entry.fieldId,
          fieldType: entry.fieldType,
          domRef: res.domRef || '',
          domId: res.domId || '',
          matchStrategy: res.strategy,
          valueMeta: redactValueForLog(res.wroteValue),
          afterGate: afterGate || null,
        });

        if (res.readbackVerified) {
          readbackVerifiedCount++;
          verifiedEntryIndices[origIdx] = true;
          matchedRecords.push({
            fieldId: entry.fieldId,
            fieldType: entry.fieldType,
            domId: res.domId || '',
            domRef: res.domRef || '',
            name: res.selectedControl ? res.selectedControl.name : '',
            expectedValue: res.wroteValue,
            el: res.el || null,
          });
          logEvent('field_readback_verified', {
            schedule: page.activeScheduleKey,
            fieldId: entry.fieldId,
            fieldType: entry.fieldType,
            domRef: res.domRef || '',
            domId: res.domId || '',
            matchStrategy: res.strategy,
            valueMeta: redactValueForLog(res.wroteValue),
            afterGate: afterGate || null,
          });
        } else {
          verificationFailedCount++;
          logEvent('schedule_verification_failed', {
            schedule: page.activeScheduleKey,
            stage: 'readback',
            fieldId: entry.fieldId,
            fieldType: entry.fieldType,
            domRef: res.domRef || '',
            domId: res.domId || '',
            reason: res.verificationError || 'readback_mismatch',
            expectedMeta: redactValueForLog(res.wroteValue),
            actualMeta: redactValueForLog(res.readback),
            afterGate: afterGate || null,
          });
        }
      } else if (res.matched && !res.wrote && !dryRun) {
        verificationFailedCount++;
        logEvent('schedule_verification_failed', {
          schedule: page.activeScheduleKey,
          stage: 'write',
          fieldId: entry.fieldId,
          fieldType: entry.fieldType,
          domRef: res.domRef || '',
          domId: res.domId || '',
          reason: res.verificationError || res.rejectionReason || 'write_failed',
          afterGate: afterGate || null,
        });
      }
      return res;
    };

    // Pass 1 (FILL-FIRST): strictly match, write, and readback-verify visible controls BEFORE clicking any gate.
    for (let i = 0; i < scopedEntries.length; i++) {
      await recordAttempt(scopedEntries[i], i, metaByEl, null);
    }

    // Pass 2: click only high-confidence gates (exact id or score >= 50) for unmatched entries,
    // wait up to 4000ms for child sub-route/panel inputs, capture fresh snapshot, then retry unmatched.
    let navigatedToChild = false;
    if (!dryRun && scopedEntries.length > 0) {
      const initialHash = String(window.location.hash || '');
      const unmatched = [];
      for (let i = 0; i < scopedEntries.length; i++) {
        if (!filledEntryIndices[i]) unmatched.push({ idx: i, entry: scopedEntries[i] });
      }
      if (unmatched.length > 0) {
        const triedGates = [];
        for (let u = 0; u < unmatched.length; u++) {
          const entry = unmatched[u].entry;
          const origUIdx = unmatched[u].idx;
          if (filledEntryIndices[origUIdx]) continue;
          const hint = entry.sectionHint || page.activeScheduleKey || '';
          const entryTok = toCanonicalScheduleToken(entry.scheduleKey || page.activeScheduleKey);
          const gateSequence = [];
          if (entry.parentGateDomId) gateSequence.push(String(entry.parentGateDomId));
          if (entry.addGateDomId && gateSequence.indexOf(String(entry.addGateDomId)) === -1) {
            gateSequence.push(String(entry.addGateDomId));
          }
          if (gateSequence.length === 0) {
            const dir = scheduleMap.directivesByToken[entryTok];
            if (dir && Array.isArray(dir.addGateDomIds)) {
              for (let g = 0; g < dir.addGateDomIds.length; g++) {
                if (gateSequence.indexOf(dir.addGateDomIds[g]) === -1) gateSequence.push(dir.addGateDomIds[g]);
              }
            }
            const regGates = scheduleMap.addGatesByToken[entryTok];
            if (Array.isArray(regGates)) {
              for (let g = 0; g < regGates.length; g++) {
                if (gateSequence.indexOf(regGates[g]) === -1) gateSequence.push(regGates[g]);
              }
            }
          }

          for (let gs = 0; gs < gateSequence.length; gs++) {
            if (filledEntryIndices[origUIdx]) break;
            let gateId = gateSequence[gs];
            // Edit-vs-add rule: if PropertyDetails.0_edit exists and is visible, prefer it over PropertyDetails_add_another.
            if (gateId.endsWith('PropertyDetails_add_another')) {
              const editCandidateId = gateId.replace(/PropertyDetails_add_another$/, 'PropertyDetails.0_edit');
              const editCandidateEl = document.getElementById(editCandidateId);
              if (editCandidateEl && isVisible(editCandidateEl)) {
                gateId = editCandidateId;
              }
            }
            const gateKey = hint + '|' + entryTok + '|' + gateId;
            if (triedGates.indexOf(gateKey) !== -1) continue;
            triedGates.push(gateKey);

            const clicked = await clickGateAndWait(hint, gateId, 1, 50, 4000);
            if (!clicked) continue;

            const nowHash = String(window.location.hash || '');
            const nowSubform = detectSubformRoute();
            const postGateCapture = captureLiveScheduleDomSnapshot(nowSubform || page.activeScheduleKey, scheduleMap);
            logEvent('schedule_dom_snapshot', postGateCapture.snapshot);

            if (nowHash !== initialHash || (nowSubform && nowSubform !== page.subformId)) {
              navigatedToChild = true;
              const childKey = String(nowSubform || gateId || nowHash);
              const qPend = readQueueState();
              const newPendingFrame = {
                parentScheduleKey: page.activeScheduleKey,
                parentHash: initialHash,
                childKey: childKey,
                entryFieldIds: unmatched.filter((item) => !filledEntryIndices[item.idx]).map((item) => item.entry.fieldId),
                gateId: gateId,
                childGateId: gs + 1 < gateSequence.length ? gateSequence[gs + 1] : '',
              };
              const nextStack = Array.isArray(qPend.pendingSubformStack) ? qPend.pendingSubformStack.slice() : [];
              nextStack.push(newPendingFrame);
              qPend.pendingSubformStack = nextStack;
              qPend.pendingSubformFill = newPendingFrame;
              qPend.childSubformsPending = addUniqueString(qPend.childSubformsPending, childKey);
              writeQueueState(qPend);
              break;
            }

            for (let r = 0; r < unmatched.length; r++) {
              const origIdx = unmatched[r].idx;
              if (filledEntryIndices[origIdx]) continue;
              await recordAttempt(unmatched[r].entry, origIdx, postGateCapture.metaByEl, gateId || hint);
            }
          }
          if (navigatedToChild) break;
        }
      }
    }

    // Emit explicit field_unmatched events with diagnostic metadata for every unresolved entry.
    let unmatchedCount = 0;
    for (let i = 0; i < scopedEntries.length; i++) {
      if (!filledEntryIndices[i]) {
        unmatchedCount++;
        const lastDiag = diagnostics.filter((d) => d.fieldId === scopedEntries[i].fieldId).pop() || null;
        logEvent('field_unmatched', {
          schedule: page.activeScheduleKey,
          fieldId: scopedEntries[i].fieldId,
          label: scopedEntries[i].label,
          fieldType: scopedEntries[i].fieldType,
          matchStrategy: lastDiag ? lastDiag.matchStrategy : 'none',
          rejectionReason: lastDiag ? lastDiag.rejectionReason : 'no_matching_control',
          selectedControl: lastDiag ? lastDiag.selectedControl : null,
          written: false,
          readbackVerified: false,
        });
      }
    }

    const q = readQueueState();
    if (!dryRun) {
      q.fieldsMatchedCount = Number(q.fieldsMatchedCount || 0) + matchedCount;
      q.fieldsWrittenCount = Number(q.fieldsWrittenCount || 0) + wroteCount;
      q.fieldsReadbackVerifiedCount = Number(q.fieldsReadbackVerifiedCount || 0) + readbackVerifiedCount;
      q.fieldsFailedCount = Number(q.fieldsFailedCount || 0) + verificationFailedCount;
      // Only increment verifiedCount on real readback verification (never solely on write).
      q.verifiedCount = Number(q.verifiedCount || 0) + readbackVerifiedCount;
      writeQueueState(q);
    }

    let status = 'verified';
    if (dryRun) {
      status = 'dry_run';
    } else if (navigatedToChild) {
      status = 'child_pending';
    } else if (scopedEntries.length === 0) {
      status = 'empty';
    } else if (wroteCount === 0) {
      status = 'blocked_zero_writes';
    } else if (verificationFailedCount > 0) {
      status = 'verification_failed';
    } else if (unmatchedCount > 0 || readbackVerifiedCount < requiredEntries.length) {
      status = 'blocked_unmatched';
    }

    currentStatusText = dryRun
      ? 'Dry-Run matched ' + matchedCount + '/' + scopedEntries.length + ' field(s) on ' + (page.activeScheduleKey || 'current view') + '.'
      : status === 'child_pending'
        ? 'Opened child subform for ' + (page.activeScheduleKey || 'current view') + '.'
        : 'Verified ' + readbackVerifiedCount + '/' + requiredEntries.length + ' (wrote ' + wroteCount + ', unmatched ' + unmatchedCount + ') on ' + (page.activeScheduleKey || 'current view') + '.';
    updateHud();

    return {
      ok: true,
      scheduleKey: page.activeScheduleKey || null,
      matchedCount: matchedCount,
      wroteCount: wroteCount,
      readbackVerifiedCount: readbackVerifiedCount,
      verificationFailedCount: verificationFailedCount,
      unmatchedCount: unmatchedCount,
      scopedCount: scopedEntries.length,
      requiredCount: requiredEntries.length,
      navigatedToChild: navigatedToChild,
      status: status,
      matchedRecords: matchedRecords,
      diagnostics: diagnostics,
      queueState: readQueueState(),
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

  const PORTAL_VALIDATION_RE = /\\b(please\\s+(select|enter|provide|fill|verify)|mandatory|required|cannot\\s+be\\s+(empty|blank)|invalid|mismatch|not\\s+allowed)\\b/i;

  function isRedErrorStyle(el) {
    if (!el || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') return false;
    try {
      const cs = window.getComputedStyle(el);
      const col = String((cs && cs.color) || '').toLowerCase().trim();
      if (!col) return false;
      if (col === 'red' || col === '#dc3545' || col === '#d32f2f' || col === '#b91c1c' || col === '#f44336' || col === '#e53935') {
        return true;
      }
      const m = col.match(/rgba?\\((\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/);
      if (m) {
        const r = Number(m[1]);
        const g = Number(m[2]);
        const b = Number(m[3]);
        return r >= 170 && g <= 90 && b <= 90;
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  function scanOnScreenBlockers(scheduleKey) {
    const banners = [];
    const seenBannerText = {};
    const primaryBannerNodes = document.querySelectorAll('.alert-danger, .error-message, .mat-error, [role="alert"], .invalid-feedback');
    const extraNodes = document.querySelectorAll('span, div, p, small, label');
    const inspectBannerNode = (el, requireRed) => {
      if (!el || isInExcludedChrome(el)) return;
      if (!isVisible(el)) return;
      if (requireRed && !isRedErrorStyle(el)) return;
      const rawTxt = String(el.innerText || el.textContent || '').trim();
      if (!rawTxt || rawTxt.length > 400) return;
      const norm = normalizeText(rawTxt);
      if (!norm) return;
      if (
        norm.includes('saved successfully') ||
        norm.includes('changes saved') ||
        norm.includes('details saved') ||
        norm.includes('data saved')
      ) return;
      if (!PORTAL_VALIDATION_RE.test(norm)) return;
      if (seenBannerText[norm]) return;
      seenBannerText[norm] = true;
      banners.push({ el: el, text: rawTxt, normalized: norm });
    };
    for (let i = 0; i < primaryBannerNodes.length; i++) {
      inspectBannerNode(primaryBannerNodes[i], false);
    }
    for (let i = 0; i < extraNodes.length && banners.length < 12; i++) {
      inspectBannerNode(extraNodes[i], true);
    }

    const blankMandatoryControls = [];
    const controlNodes = document.querySelectorAll('input, select, mat-select');
    for (let i = 0; i < controlNodes.length; i++) {
      const ctrl = controlNodes[i];
      if (!isSafeEditableControl(ctrl)) continue;
      if (isReadonlyFormulaField(ctrl)) continue;
      const curVal = normalizeText(readControlCurrentValue(ctrl));
      const isEmpty = !curVal || curVal === 'select' || curVal === '--select--' || curVal === 'select option';
      if (!isEmpty) continue;
      const hasReqAttr =
        Boolean(ctrl.required) ||
        String((ctrl.getAttribute && ctrl.getAttribute('required')) || '').toLowerCase() === 'true' ||
        (ctrl.hasAttribute && ctrl.hasAttribute('required')) ||
        String((ctrl.getAttribute && ctrl.getAttribute('aria-required')) || '').toLowerCase() === 'true';
      const lblRaw = String(findInputLabelText(ctrl) || getContainerLabelText(ctrl) || '').trim();
      let rawUnstrippedLabel = '';
      if (ctrl.id && typeof document.querySelector === 'function') {
        const expLbl = document.querySelector('label[for="' + String(ctrl.id) + '"]');
        if (expLbl) rawUnstrippedLabel = String(expLbl.innerText || expLbl.textContent || '');
      }
      if (!rawUnstrippedLabel && ctrl.closest) {
        const mField = ctrl.closest('mat-form-field, .form-group, .field-row, label');
        if (mField && mField.querySelector) {
          const lEl = String(mField.tagName || '').toUpperCase() === 'LABEL' ? mField : mField.querySelector('mat-label, label, .field-label, .form-label');
          if (lEl) rawUnstrippedLabel = String(lEl.innerText || lEl.textContent || '');
        }
      }
      const lblEndsWithStar = /\\*\\s*$/.test(String(rawUnstrippedLabel || lblRaw).trim());
      if (hasReqAttr || lblEndsWithStar) {
        blankMandatoryControls.push({ el: ctrl, label: lblRaw, id: String(ctrl.id || '') });
      }
    }

    const unopenedGates = [];
    const gateNodes = document.querySelectorAll('mat-expansion-panel-header[aria-expanded="false"], .show-content, button, a, label, span');
    for (let i = 0; i < gateNodes.length; i++) {
      const g = gateNodes[i];
      if (!isVisible(g) || isInExcludedChrome(g)) continue;
      const gid = String(g.id || '');
      const gidLower = gid.toLowerCase();
      const isAccordion = String(g.tagName || '').toUpperCase() === 'MAT-EXPANSION-PANEL-HEADER' && String((g.getAttribute && g.getAttribute('aria-expanded')) || '') === 'false';
      const isShowContent = g.className && String(g.className).includes('show-content');
      const isAddOrEdit = gidLower.endsWith('_add_another') || gidLower.endsWith('_add_lbl') || gidLower.endsWith('_edit');
      if (isAccordion || isShowContent || isAddOrEdit) {
        unopenedGates.push({ el: g, id: gid, type: isAccordion ? 'accordion' : (isShowContent ? 'show_content' : 'gate') });
      }
    }

    const saveRes = findSaveButtonResolution(scheduleKey || '');
    const saveButtonState = saveRes.btn ? 'enabled' : (saveRes.reason === 'save_button_disabled' ? 'disabled' : 'missing');

    return {
      banners: banners,
      blankMandatoryControls: blankMandatoryControls,
      unopenedGates: unopenedGates,
      saveButtonState: saveButtonState,
      saveButton: saveRes.btn || null,
    };
  }

  function findPortalValidationError() {
    const scan = scanOnScreenBlockers('');
    return scan.banners.length > 0 ? scan.banners[0].text : '';
  }

  function findBackButtonForSchedule(scheduleKey) {
    const hashLower = String(window.location.hash || '').toLowerCase();
    if (hashLower.includes('fo-schedules-summary') || hashLower.includes('/dashboard')) return null;
    const curPage = detectCurrentPage();
    if (curPage && curPage.isReturnSummary) return null;
    const raw = String(scheduleKey || '').trim();
    const targets = buildExactSaveIdTargets(raw);
    const buttons = document.querySelectorAll('button, input[type="button"], a[role="button"], a');
    let exactIdFallback = null;
    let labelFallback = null;
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      if (!isVisible(btn) || btn.disabled || isInExcludedChrome(btn)) continue;
      const idLower = String(btn.id || '').trim().toLowerCase();
      const lbl = getButtonLabel(btn);
      if (idLower.endsWith('_back')) {
        const base = idLower.slice(0, -5).replace(/\\.\\d+$/, '');
        for (let t = 0; t < targets.length; t++) {
          const tgt = targets[t];
          if (base === tgt || base.endsWith('.' + tgt) || compactToken(base) === compactToken(tgt)) {
            return btn;
          }
        }
        if (!exactIdFallback) exactIdFallback = btn;
      }
      if (!labelFallback && (lbl === 'back' || lbl === 'back to summary')) {
        labelFallback = btn;
      }
    }
    return exactIdFallback || labelFallback || null;
  }

  function recordSkippedSchedule(q, info) {
    const key = String((info && info.scheduleKey) || 'unknown');
    const existing = Array.isArray(q.skippedSchedules) ? q.skippedSchedules : [];
    const filtered = existing.filter((s) => s && s.scheduleKey !== key);
    const entry = {
      scheduleKey: key,
      reason: String((info && info.reason) || 'unresolvable'),
    };
    if (info && info.portalMessage) entry.portalMessage = String(info.portalMessage);
    filtered.push(entry);
    q.skippedSchedules = filtered;
    q.blockedSchedules = (Array.isArray(q.blockedSchedules) ? q.blockedSchedules : []).filter((b) => b && b.scheduleKey !== key);
    return q;
  }

  function removePriorityToken(arr, tok) {
    const t = String(tok || '').trim();
    if (!Array.isArray(arr)) return [];
    return arr.filter((x) => x !== t);
  }

  function findEntryForMandatoryControl(ctrl, allEntries, scheduleKey) {
    const cid = String(ctrl.id || '').trim();
    const cname = String(ctrl.name || '').trim();
    const clbl = normalizeText(findInputLabelText(ctrl) || getContainerLabelText(ctrl) || '');
    const ctrlLeaf = cid ? cid.split('.').pop().toLowerCase() : (cname ? cname.split('.').pop().toLowerCase() : '');
    const ctrlWords = clbl.split(' ').filter((w) => w.length >= 3 && ['the', 'and', 'for', 'from', 'with', 'enter', 'select', 'please', 'required'].indexOf(w) === -1);
    const curTok = toCanonicalScheduleToken(scheduleKey || '');

    for (let i = 0; i < allEntries.length; i++) {
      const e = allEntries[i];
      if (!e || !e.fieldId) continue;
      const fid = String(e.fieldId);
      const fidLeaf = fid.split('.').pop().toLowerCase();
      if (cid && (fid === cid || fid.toLowerCase() === cid.toLowerCase())) return e;
      if (cname && (fid === cname || fid.toLowerCase() === cname.toLowerCase())) return e;
      if (ctrlLeaf && fidLeaf && ctrlLeaf === fidLeaf && ctrlLeaf.length >= 4 && GENERIC_LEAF_KEYS.indexOf(ctrlLeaf) === -1) {
        return e;
      }
    }

    let best = null;
    let bestScore = 0;
    for (let i = 0; i < allEntries.length; i++) {
      const e = allEntries[i];
      if (!e) continue;
      const eLbl = normalizeText(e.label || '');
      const eWords = eLbl.split(' ').filter((w) => w.length >= 3);
      let overlap = 0;
      for (let w = 0; w < ctrlWords.length; w++) {
        if (eWords.indexOf(ctrlWords[w]) !== -1) overlap++;
      }
      if (overlap >= 2) {
        let score = overlap * 10;
        const eTok = toCanonicalScheduleToken(e.scheduleKey || (e.fieldId && e.fieldId.includes('.') ? e.fieldId.split('.')[0] : ''));
        if (curTok && eTok === curTok) score += 5;
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
    }
    if (best) return best;

    if (ctrlLeaf && ctrlLeaf.length >= 4) {
      for (let i = 0; i < allEntries.length; i++) {
        const e = allEntries[i];
        if (!e || !e.fieldId) continue;
        const fLeaf = String(e.fieldId).split('.').pop().toLowerCase();
        if (fLeaf === ctrlLeaf || compactToken(fLeaf) === compactToken(ctrlLeaf)) {
          return e;
        }
      }
    }
    return null;
  }

  async function fillMatchingEntriesByPrefix(entries, prefixes, dryRun) {
    let wrote = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e || !e.fieldId) continue;
      const fid = String(e.fieldId);
      let hit = false;
      for (let p = 0; p < prefixes.length; p++) {
        if (fid === prefixes[p] || fid.includes(prefixes[p])) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      let ctrl = document.getElementById(fid) || document.querySelector('[name="' + fid.replace(/"/g, '') + '"]');
      if (!ctrl) {
        const leaf = fid.split('.').pop();
        if (leaf) {
          const allCtrls = document.querySelectorAll('input, select, mat-select');
          for (let c = 0; c < allCtrls.length; c++) {
            const el = allCtrls[c];
            if (!isSafeEditableControl(el)) continue;
            if (String(el.id || '').endsWith(leaf) || String(el.name || '').endsWith(leaf)) {
              ctrl = el;
              break;
            }
          }
        }
      }
      if (!ctrl || !isSafeEditableControl(ctrl)) continue;
      const tag = String(ctrl.tagName || '').toUpperCase();
      if (tag === 'SELECT' || tag === 'MAT-SELECT' || e.fieldType === 'select') {
        const sr = await writeSelectElement(ctrl, e, dryRun);
        if (sr && sr.wrote) wrote++;
      } else {
        setNativeInputValue(ctrl, e.value);
        wrote++;
      }
    }
    return wrote;
  }

  async function attemptSelfHealFromValidationError(errorText, payload) {
    const curPage = detectCurrentPage();
    return attemptUniversalOnScreenRecovery(payload, {
      scheduleKey: (curPage.isSubform && curPage.subformId) || curPage.activeScheduleKey || 'unknown',
      reason: 'portal_validation_error',
      bannerText: errorText,
      isChild: curPage.isSubform,
      retrySave: true,
    });
  }

  async function attemptUniversalOnScreenRecovery(payload, stageInfo) {
    const info = stageInfo || {};
    const scheduleKey = String(info.scheduleKey || (detectCurrentPage().activeScheduleKey) || 'unknown');
    const preScan = scanOnScreenBlockers(scheduleKey);
    const bannerText = String(info.bannerText || (preScan.banners.length > 0 ? preScan.banners[0].text : '') || '').trim();
    const currentHash = String((window.location && window.location.hash) || '');
    const sigReason = normalizeText(bannerText || info.reason || 'blocker');
    const signature = currentHash + '|' + sigReason;

    const q = readQueueState();
    const seenSigs = Array.isArray(q.healedErrorSignatures) ? q.healedErrorSignatures : [];
    if (seenSigs.indexOf(signature) !== -1) {
      logEvent('self_heal_skipped_already_attempted', { schedule: scheduleKey, signature: signature, bannerText: bannerText });
      return { recovered: false, reason: 'already_attempted', bannerText: bannerText };
    }
    q.healedErrorSignatures = addUniqueString(seenSigs, signature);
    writeQueueState(q);

    if (bannerText) {
      logEvent('portal_validation_error_detected', { schedule: scheduleKey, message: bannerText, isChild: Boolean(info.isChild) });
    }

    const scheduleMap = buildDynamicScheduleMap(payload);
    const curPage = detectCurrentPage();
    const curTok = toCanonicalScheduleToken(scheduleKey);
    const curParentTok = toCanonicalScheduleToken(curPage.activeScheduleKey || '');
    const curHashCompact = compactToken((window.location && window.location.hash) || '');
    const bannerNorm = normalizeText(bannerText);
    const isInPlaceBusinessCodeError =
      (bannerNorm.includes('44ada') || bannerNorm.includes('44ad')) && bannerNorm.includes('business code');

    // Action 1: Cross-schedule prerequisite redirect
    if (bannerText && !isInPlaceBusinessCodeError) {
      const targetTok = resolveCardScheduleToken('', bannerText, scheduleMap);
      const targetCompact = compactToken(targetTok);
      const isSameOrParent =
        !targetTok ||
        targetTok === curTok ||
        (curParentTok && targetTok === curParentTok) ||
        (targetCompact && (compactToken(curTok).includes(targetCompact) || (info.isChild && curHashCompact.includes(targetCompact))));
      if (targetTok && !isSameOrParent) {
        const qRedir = readQueueState();
        qRedir.priorityScheduleTokens = addUniqueString(qRedir.priorityScheduleTokens, targetTok);
        const keyForTok = scheduleMap.tokenToKey[targetTok] || '';
        const keyCompact = compactToken(keyForTok);
        qRedir.attemptedCardKeys = (Array.isArray(qRedir.attemptedCardKeys) ? qRedir.attemptedCardKeys : []).filter((ck) => {
          const c = compactToken(ck);
          if (targetCompact && (c === targetCompact || c.includes(targetCompact))) return false;
          if (keyCompact && (c === keyCompact || c.includes(keyCompact))) return false;
          if (targetTok === 'partagen1' && (c.includes('partagen') || c.includes('generalinfo') || c.includes('personalinfo'))) return false;
          return true;
        });
        writeQueueState(qRedir);
        logEvent('self_heal_cross_schedule_redirect', { from: scheduleKey, toToken: targetTok, bannerText: bannerText });
        const backBtn = findBackButtonForSchedule(scheduleKey);
        if (backBtn && typeof backBtn.click === 'function') {
          backBtn.click();
          await waitForDomMutation(1200);
        }
        return { recovered: false, redirected: true, toToken: targetTok, reason: 'cross_schedule_redirect', bannerText: bannerText };
      }
    }

    // Action 2: Targeted gate + semantic error-to-payload resolution
    const allEntries = getUnifiedEntries(payload);
    let wroteDuringHeal = 0;

    if (bannerNorm.includes('44ada') && bannerNorm.includes('business code')) {
      const gate44ADA =
        document.getElementById('PARTA_PL.NatOfBus44ADA_add_another') ||
        document.getElementById('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another') ||
        document.getElementById('PARTA_PL.NatOfBus44ADA_add_lbl');
      if (gate44ADA && typeof gate44ADA.click === 'function') {
        gate44ADA.click();
        await waitForDomMutation(800);
      }
      const codeEntries = allEntries.filter((e) => e && String(e.fieldId || '').includes('NatOfBus44ADA.0.Code'));
      const healEntries = codeEntries.length > 0
        ? allEntries
        : allEntries.concat([{
            fieldId: 'PARTA_PL.NatOfBus44ADA.0.Code',
            label: '44ADA Business Code',
            value: '14001',
            fieldType: 'select',
            sectionHint: 'PARTA_PL',
            scheduleKey: 'profitLoss',
          }]);
      wroteDuringHeal += await fillMatchingEntriesByPrefix(
        healEntries,
        ['NatOfBus44ADA.0.Code', 'NatOfBus44ADA.0.TradeName1', 'NatOfBus44ADA.0.Description'],
        false,
      );
      const nestedSave = findSaveButtonForSchedule('NatOfBus44ADA');
      if (nestedSave && nestedSave.id && nestedSave.id !== (preScan.saveButton && preScan.saveButton.id)) {
        nestedSave.click();
        await sleep(300);
      }
    }

    if (bannerNorm.includes('44ad') && !bannerNorm.includes('44ada') && bannerNorm.includes('business code')) {
      const gate44AD =
        document.getElementById('PARTA_PL.NatOfBus44AD_add_another') ||
        document.getElementById('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another') ||
        document.getElementById('PARTA_PL.NatOfBus44AD_add_lbl');
      if (gate44AD && typeof gate44AD.click === 'function') {
        gate44AD.click();
        await waitForDomMutation(800);
      }
      const codeEntries = allEntries.filter((e) => e && String(e.fieldId || '').includes('NatOfBus44AD.0.Code'));
      const healEntries = codeEntries.length > 0
        ? allEntries
        : allEntries.concat([{
            fieldId: 'PARTA_PL.NatOfBus44AD.0.Code',
            label: '44AD Business Code',
            value: '09028',
            fieldType: 'select',
            sectionHint: 'PARTA_PL',
            scheduleKey: 'profitLoss',
          }]);
      wroteDuringHeal += await fillMatchingEntriesByPrefix(
        healEntries,
        ['NatOfBus44AD.0.Code', 'NatOfBus44AD.0.TradeName1', 'NatOfBus44AD.0.Description'],
        false,
      );
      const nestedSave = findSaveButtonForSchedule('NatOfBus44AD');
      if (nestedSave && nestedSave.id && nestedSave.id !== (preScan.saveButton && preScan.saveButton.id)) {
        nestedSave.click();
        await sleep(300);
      }
    }

    if (bannerNorm.includes('nature of business')) {
      wroteDuringHeal += await fillMatchingEntriesByPrefix(
        allEntries,
        ['PartA_GEN2.NatOfBus.NatureOfBusiness.1.Code', 'PartA_GEN2.NatOfBus.NatureOfBusiness.1.TradeName1', 'PartA_GEN2.NatOfBus.NatureOfBusiness.1.Description'],
        false,
      );
    }

    const gateCandidates = [
      ['44ada', 'PARTA_PL.NatOfBus44ADA_add_another'],
      ['44ad', 'PARTA_PL.NatOfBus44AD_add_another'],
      ['80c', 'Schedule80C.Schedule80CDtls_add_lbl'],
      ['80d', 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls_add_lbl'],
      ['land', 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls_add_lbl'],
      ['buyer', 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls_add_another'],
      ['112a', 'Schedule112A.Schedule112ADtls_add_lbl'],
      ['vda', 'ScheduleVDA.ScheduleVDADtls_add_lbl'],
      ['salary', 'ScheduleTDS1.TDSonSalary_add_lbl'],
      ['tds', 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl'],
      ['advance tax', 'ScheduleIT.TaxPayment_add_lbl'],
    ];
    if (Array.isArray(info.unmatchedEntries)) {
      for (let u = 0; u < info.unmatchedEntries.length; u++) {
        const ue = info.unmatchedEntries[u];
        const gid = ue && (ue.addGateDomId || ue.parentGateDomId);
        if (gid) {
          const gel = document.getElementById(gid);
          if (gel && isVisible(gel) && typeof gel.click === 'function') {
            gel.click();
            await waitForDomMutation(600);
          }
        }
      }
    }
    for (let g = 0; g < gateCandidates.length; g++) {
      if (bannerNorm.includes(gateCandidates[g][0]) && wroteDuringHeal === 0) {
        const gel = document.getElementById(gateCandidates[g][1]);
        if (gel && isVisible(gel) && typeof gel.click === 'function') {
          gel.click();
          await waitForDomMutation(600);
        }
      }
    }

    await expandAllAccordions();
    const freshScan = scanOnScreenBlockers(scheduleKey);
    for (let i = 0; i < freshScan.blankMandatoryControls.length; i++) {
      const item = freshScan.blankMandatoryControls[i];
      const ctrl = item.el;
      if (!ctrl || !isSafeEditableControl(ctrl)) continue;
      const matched = findEntryForMandatoryControl(ctrl, allEntries, scheduleKey);
      if (matched) {
        const tag = String(ctrl.tagName || '').toUpperCase();
        if (tag === 'SELECT' || tag === 'MAT-SELECT' || matched.fieldType === 'select') {
          const sr = await writeSelectElement(ctrl, matched, false);
          if (sr && sr.wrote) wroteDuringHeal++;
        } else {
          setNativeInputValue(ctrl, matched.value);
          wroteDuringHeal++;
        }
      } else {
        const tag = String(ctrl.tagName || '').toUpperCase();
        const type = String(ctrl.type || 'text').toLowerCase();
        if (tag === 'INPUT' && (type === 'number' || type === 'tel' || !isNonNumericInputMetadata(ctrl, item.label))) {
          setNativeInputValue(ctrl, '0');
          wroteDuringHeal++;
        }
      }
    }

    // Action 3: Retry Save & re-verify
    const retrySaveBtn = findSaveButtonForSchedule(scheduleKey);
    if (info.retrySave !== false && retrySaveBtn && (wroteDuringHeal > 0 || bannerText)) {
      retrySaveBtn.click();
      await sleep(600);
      const afterScan = scanOnScreenBlockers(scheduleKey);
      if (afterScan.banners.length === 0) {
        const qHealed = readQueueState();
        qHealed.blockedSchedules = (Array.isArray(qHealed.blockedSchedules) ? qHealed.blockedSchedules : []).filter((b) => b && b.scheduleKey !== scheduleKey);
        writeQueueState(qHealed);
        logEvent('self_heal_succeeded', { schedule: scheduleKey, wroteDuringHeal: wroteDuringHeal, originalBanner: bannerText });
        return { recovered: true, wroteDuringHeal: wroteDuringHeal, bannerText: '' };
      }
      return { recovered: false, reason: 'banner_persisted', bannerText: afterScan.banners[0].text, wroteDuringHeal: wroteDuringHeal };
    }

    const postScan = scanOnScreenBlockers(scheduleKey);
    if (wroteDuringHeal > 0 && postScan.banners.length === 0 && info.retrySave === false) {
      logEvent('self_heal_succeeded', { schedule: scheduleKey, wroteDuringHeal: wroteDuringHeal, originalBanner: bannerText });
      return { recovered: true, wroteDuringHeal: wroteDuringHeal, bannerText: '' };
    }
    return {
      recovered: false,
      reason: postScan.banners.length > 0 ? 'banner_persisted' : 'unresolvable_on_screen',
      bannerText: postScan.banners.length > 0 ? postScan.banners[0].text : bannerText,
      wroteDuringHeal: wroteDuringHeal,
    };
  }

  async function skipOrBlockSchedule(qTarget, scheduleKey, reason, portalMessage, meta, stageName) {
    const backBtn = findBackButtonForSchedule(scheduleKey);
    if (backBtn && typeof backBtn.click === 'function') {
      recordSkippedSchedule(qTarget, { scheduleKey: scheduleKey, reason: reason, portalMessage: portalMessage || '' });
      qTarget.pendingSubformFill = null;
      qTarget.childSubformsPending = removeString(qTarget.childSubformsPending, scheduleKey);
      qTarget.isRunning = true;
      qTarget.runOutcome = 'running';
      writeQueueState(qTarget);
      logEvent('schedule_skipped_best_effort', {
        scheduleKey: scheduleKey,
        reason: reason,
        portalMessage: portalMessage || '',
      });
      currentStatusText = 'Skipped ' + scheduleKey + ': ' + (portalMessage || reason) + '. Continuing...';
      updateHud();
      backBtn.click();
      await waitForDomMutation(1000);
      scheduleAutoResume();
      return { ok: false, skipped: true, message: currentStatusText, queueState: qTarget };
    }

    qTarget.isRunning = false;
    qTarget.runOutcome = 'incomplete_blocked';
    recordBlockedSchedule(qTarget, Object.assign({ scheduleKey: scheduleKey, reason: reason }, meta || {}));
    writeQueueState(qTarget);
    logEvent('schedule_verification_failed', {
      schedule: scheduleKey,
      stage: stageName || reason,
      reason: reason,
      portalMessage: portalMessage || '',
    });
    currentStatusText = portalMessage
      ? ('Blocked: ' + portalMessage)
      : ('Blocked ' + scheduleKey + ': ' + reason + '.');
    updateHud();
    return { ok: false, blocked: true, message: currentStatusText, queueState: qTarget };
  }

  // Main Auto-Pilot V5.1.0 Step Runner (strict pre-save & post-save verification, self-healing & top-to-bottom best-effort flow)
  async function runAutoPilotStep(overridePayload) {
    if (stepInFlight) return { ok: true, message: 'Step already running.' };
    if (isSessionEnded()) {
      const halted = readQueueState();
      halted.isRunning = false;
      halted.runOutcome = 'halted';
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
      q.runOutcome = 'halted';
      writeQueueState(q);
      currentStatusText = 'Stopped: No signed payload available.';
      updateHud();
      return { ok: false, error: currentStatusText, queueState: q };
    }

    stepInFlight = true;
    try {
      const page = detectCurrentPage();
      logEvent('autopilot_step', { page: page, queueState: q });

      // Branch A: Return Summary — exact top-to-bottom DOM order (with cross-schedule priority override).
      if (page.isReturnSummary) {
        const cards = findReturnSummaryCards();
        const scheduleMap = buildDynamicScheduleMap(payload);
        let nextCard = null;
        let consumedPriorityTok = '';

        const prioTokens = Array.isArray(q.priorityScheduleTokens) ? q.priorityScheduleTokens : [];
        for (let p = 0; p < prioTokens.length; p++) {
          const pTok = prioTokens[p];
          for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            if (q.attemptedCardKeys.indexOf(card.cardKey) !== -1) continue;
            const tok = card.scheduleToken || resolveCardScheduleToken(card.badgeCode || '', card.title || '', scheduleMap);
            if (tok === pTok) {
              nextCard = card;
              consumedPriorityTok = pTok;
              break;
            }
          }
          if (nextCard) break;
        }

        if (!nextCard) {
          for (let i = 0; i < cards.length; i++) {
            const card = cards[i];
            if (q.attemptedCardKeys.indexOf(card.cardKey) !== -1) continue;
            const tok = card.scheduleToken || resolveCardScheduleToken(card.badgeCode || '', card.title || '', scheduleMap);
            const isActive = Boolean(tok && scheduleMap.activeTokens[tok]);
            if (card.needsConfirmation || isActive) {
              nextCard = card;
              break;
            }
          }
        }
        if (!nextCard) {
          q.isRunning = false;
          const hasUnresolved =
            q.blockedSchedules.length > 0 ||
            q.fieldsFailedCount > 0 ||
            Boolean(q.pendingSubformFill) ||
            q.childSubformsPending.length > 0;
          if (hasUnresolved) {
            q.runOutcome = 'incomplete_blocked';
            writeQueueState(q);
            currentStatusText =
              'Auto-Pilot incomplete: ' +
              q.savedVerifiedSchedules.length + ' verified, ' +
              q.blockedSchedules.length + ' blocked, ' +
              q.confirmedEmptySchedules + ' empty.';
            logEvent('autopilot_incomplete', { summary: q });
            updateHud();
            return { ok: false, incomplete: true, message: currentStatusText, queueState: q };
          }
          if (q.skippedSchedules.length > 0) {
            q.runOutcome = 'completed_with_skips';
            writeQueueState(q);
            currentStatusText =
              'Auto-Pilot finished: ' +
              q.savedVerifiedSchedules.length + ' saved, ' +
              q.confirmedEmptySchedules + ' empty confirmed, ' +
              q.skippedSchedules.length + ' skipped';
            logEvent('autopilot_completed_with_skips', q);
            updateHud();
            return { ok: true, message: currentStatusText, queueState: q };
          }
          q.runOutcome = 'complete';
          writeQueueState(q);
          currentStatusText =
            'Auto-Pilot complete: ' +
            q.savedVerifiedSchedules.length + ' saved & verified, ' +
            q.confirmedEmptySchedules + ' empty confirmed, ' +
            q.fieldsReadbackVerifiedCount + ' readback verified.';
          logEvent('autopilot_complete', q);
          updateHud();
          return { ok: true, message: currentStatusText, queueState: q };
        }
        if (consumedPriorityTok) {
          q.priorityScheduleTokens = removePriorityToken(q.priorityScheduleTokens, consumedPriorityTok);
        }
        q.attemptedCardKeys.push(nextCard.cardKey);
        q.runOutcome = 'running';
        writeQueueState(q);
        currentStatusText = 'Opening schedule: ' + nextCard.title;
        const clickEl = nextCard.clickTarget || nextCard.el;
        logEvent('summary_card_clicked', {
          title: nextCard.title,
          cardKey: nextCard.cardKey,
          scheduleToken: nextCard.scheduleToken || '',
          needsConfirmation: Boolean(nextCard.needsConfirmation),
          actionText: nextCard.actionText || '',
          clickTag: clickEl && clickEl.tagName ? String(clickEl.tagName) : '',
        });
        if (clickEl && typeof clickEl.scrollIntoView === 'function') {
          clickEl.scrollIntoView({ block: 'center' });
        }
        if (clickEl && typeof clickEl.click === 'function') {
          clickEl.click();
        }
        await waitForDomMutation(1500);
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: q };
      }

      // Guard against non-filing portal pages (dashboard, select-schedules, proceed).
      if (!page.isSubform && !page.activeScheduleKey) {
        const qPaused = readQueueState();
        qPaused.isRunning = false;
        qPaused.runOutcome = 'paused';
        writeQueueState(qPaused);
        logEvent('autopilot_paused_outside_return', { url: page.url, hash: page.hash });
        currentStatusText = 'Paused: outside the ITR return pages. Open the Return Summary and click Start.';
        updateHud();
        return { ok: false, paused: true, message: currentStatusText, queueState: qPaused };
      }

      // Branch B: Sub-form view (or pending child sub-form) — verify before saving child, then prove persistence before completing.
      const pending = readQueueState().pendingSubformFill;
      if (page.isSubform || (pending && String(window.location.hash || '') !== String(pending.parentHash || ''))) {
        const childKey = String((pending && pending.childKey) || page.subformId || page.activeScheduleKey || 'subform');
        const parentKey = String((pending && pending.parentScheduleKey) || '');
        const qVis = readQueueState();
        recordVisitedSchedule(qVis, childKey);
        writeQueueState(qVis);

        // Prevent re-saving already-completed child subforms when no portal validation error is visible.
        if (
          page.isSubform &&
          !pending &&
          Array.isArray(qVis.childSubformsCompleted) &&
          qVis.childSubformsCompleted.indexOf(childKey) !== -1 &&
          !findPortalValidationError()
        ) {
          const backBtn = findBackButtonForSchedule(childKey);
          if (backBtn && typeof backBtn.click === 'function') {
            logEvent('child_already_completed_back_clicked', { schedule: childKey, id: backBtn.id || '' });
            currentStatusText = 'Child subform ' + childKey + ' already completed — returning.';
            updateHud();
            backBtn.click();
            await waitForDomMutation(1000);
            scheduleAutoResume();
            return { ok: true, alreadyCompleted: true, message: currentStatusText, queueState: readQueueState() };
          }
        }

        let childFill = await fillActivePage(false, payload);
        if (
          childFill.scopedCount > 0 &&
          (childFill.wroteCount === 0 ||
            childFill.unmatchedCount > 0 ||
            childFill.verificationFailedCount > 0 ||
            childFill.readbackVerifiedCount < childFill.requiredCount)
        ) {
          const healRes = await attemptUniversalOnScreenRecovery(payload, {
            scheduleKey: childKey,
            reason: childFill.wroteCount === 0 ? 'child_zero_writes' : 'child_unmatched_or_failed',
            isChild: true,
            retrySave: false,
            unmatchedEntries: filterEntriesForSchedule(getUnifiedEntries(payload), childKey),
          });
          if (healRes.redirected) {
            scheduleAutoResume();
            return { ok: true, redirected: true, message: 'Redirected to prerequisite schedule.', queueState: readQueueState() };
          }
          if (healRes.recovered) {
            childFill = await fillActivePage(false, payload);
          }
          if (
            childFill.scopedCount > 0 &&
            (childFill.wroteCount === 0 ||
              childFill.unmatchedCount > 0 ||
              childFill.verificationFailedCount > 0 ||
              childFill.readbackVerifiedCount < childFill.requiredCount)
          ) {
            const qBlocked = readQueueState();
            const skipRes = await skipOrBlockSchedule(
              qBlocked,
              childKey,
              childFill.wroteCount === 0 ? 'child_zero_writes' : 'child_unmatched_or_failed',
              healRes.bannerText || '',
              {
                parentScheduleKey: parentKey || null,
                scopedCount: childFill.scopedCount,
                matchedCount: childFill.matchedCount,
                wroteCount: childFill.wroteCount,
                readbackVerifiedCount: childFill.readbackVerifiedCount,
                unmatchedCount: childFill.unmatchedCount,
                verificationFailedCount: childFill.verificationFailedCount,
              },
              'child_pre_save',
            );
            return Object.assign({}, skipRes, { fillResult: childFill });
          }
        }

        const childSaveTarget = String((pending && pending.childKey) || page.subformId || '');
        const childSaveRes = findSaveButtonResolution(childSaveTarget);
        const childSaveBtn = childSaveRes.btn;
        if (!childSaveBtn) {
          const failReason = childSaveRes.reason === 'save_button_ambiguous' ? 'child_save_button_ambiguous' : 'child_save_button_missing';
          const qNoSave = readQueueState();
          const skipRes = await skipOrBlockSchedule(
            qNoSave,
            childKey,
            failReason,
            '',
            {
              parentScheduleKey: parentKey || null,
              scopedCount: childFill.scopedCount,
              matchedCount: childFill.matchedCount,
              wroteCount: childFill.wroteCount,
              readbackVerifiedCount: childFill.readbackVerifiedCount,
              unmatchedCount: childFill.unmatchedCount,
              verificationFailedCount: childFill.verificationFailedCount,
            },
            childSaveRes.reason === 'save_button_ambiguous' ? 'child_save_ambiguous' : 'child_save_missing',
          );
          return Object.assign({}, skipRes, { fillResult: childFill });
        }

        const preChildSaveHash = String(window.location.hash || '');
        const childRecords = Array.isArray(childFill.matchedRecords) ? childFill.matchedRecords : [];
        logEvent('schedule_save_started', {
          schedule: childKey,
          id: childSaveBtn.id || '',
          isChild: true,
          requiredCount: childFill.requiredCount,
          readbackVerifiedCount: childFill.readbackVerifiedCount,
        });
        childSaveBtn.click();
        await sleep(600);

        const childValError = findPortalValidationError();
        if (childValError) {
          const healRes = await attemptSelfHealFromValidationError(childValError, payload);
          if (healRes.redirected) {
            scheduleAutoResume();
            return { ok: true, redirected: true, message: 'Redirected to prerequisite schedule.', queueState: readQueueState() };
          }
          if (!healRes.recovered) {
            const qErr = readQueueState();
            return await skipOrBlockSchedule(
              qErr,
              childKey,
              'portal_validation_error',
              healRes.bannerText || childValError,
              {
                parentScheduleKey: parentKey || null,
                scopedCount: childFill.scopedCount,
                matchedCount: childFill.matchedCount,
                wroteCount: childFill.wroteCount,
                readbackVerifiedCount: childFill.readbackVerifiedCount,
                unmatchedCount: childFill.unmatchedCount,
                verificationFailedCount: 1,
              },
              'child_portal_validation_error',
            );
          }
        }

        const qAfterChild = readQueueState();
        const nowAfterChildHash = String(window.location.hash || '');
        const returnedToParent = Boolean(pending && nowAfterChildHash === String(pending.parentHash || ''));
        const bannerAfterChild = findExplicitSaveConfirmationBanner();
        const childScheduleMap = buildDynamicScheduleMap(payload);

        let childVerified = false;
        let childVerificationMode = '';
        let childPostCheck = null;

        if (nowAfterChildHash === preChildSaveHash && !returnedToParent) {
          // Always verify every child record against its expected value, even if a confirmation banner appeared.
          childPostCheck = verifyPostSaveState(childRecords, preChildSaveHash, childScheduleMap);
          if (childPostCheck.ok) {
            childVerified = true;
            childVerificationMode = childPostCheck.confirmationBanner ? 'portal_confirmation_and_readback' : 'post_save_readback';
          }
        } else {
          // Route changed (including returning to parent). A confirmation banner NEVER bypasses
          // independent field value verification: verify inline if controls remain mounted, or
          // use the unique Edit/View reopen trigger if navigation detached them.
          const reopenCheck = await tryReopenChildAndVerify(childKey, childRecords, childScheduleMap);
          childPostCheck = {
            ok: reopenCheck.ok,
            navigatedAway: true,
            confirmationBanner: bannerAfterChild,
            verifiedCount: reopenCheck.verifiedCount,
            failedCount: reopenCheck.failedCount,
            missingCount: reopenCheck.missingCount,
            recalculatedCount: reopenCheck.recalculatedCount,
            ambiguousCount: reopenCheck.ambiguousCount,
            failures: reopenCheck.failures,
          };
          if (reopenCheck.ok) {
            childVerified = true;
            childVerificationMode = bannerAfterChild
              ? ('portal_confirmation_and_' + reopenCheck.mode)
              : reopenCheck.mode;
          }
        }

        if (!childVerified) {
          const failReason = bannerAfterChild
            ? 'child_post_save_verification_failed_despite_banner'
            : (returnedToParent
                ? 'child_returned_without_confirmation_or_readback'
                : (nowAfterChildHash === preChildSaveHash ? 'child_post_save_verification_failed' : 'child_navigated_without_confirmation_or_readback'));
          // Fail closed: DO NOT add child fields to completedChildFieldIds, DO NOT clear pendingSubformFill,
          // and DO NOT move childKey to childSubformsCompleted.
          qAfterChild.isRunning = false;
          qAfterChild.runOutcome = 'incomplete_blocked';
          if (qAfterChild.pendingSubformFill && typeof qAfterChild.pendingSubformFill === 'object') {
            qAfterChild.pendingSubformFill = Object.assign({}, qAfterChild.pendingSubformFill, {
              verificationPending: true,
              lastVerificationError: failReason,
            });
          } else {
            qAfterChild.pendingSubformFill = {
              parentScheduleKey: parentKey || null,
              parentHash: pending ? String(pending.parentHash || '') : '',
              childKey: childKey,
              entryFieldIds: childRecords.map((r) => r.fieldId),
              gateId: pending ? String(pending.gateId || '') : '',
              verificationPending: true,
              lastVerificationError: failReason,
            };
          }
          qAfterChild.childSubformsPending = addUniqueString(qAfterChild.childSubformsPending, childKey);
          recordBlockedSchedule(qAfterChild, {
            scheduleKey: childKey,
            parentScheduleKey: parentKey || null,
            reason: failReason,
            scopedCount: childFill.scopedCount,
            matchedCount: childFill.matchedCount,
            wroteCount: childFill.wroteCount,
            readbackVerifiedCount: childPostCheck ? childPostCheck.verifiedCount : 0,
            unmatchedCount: childFill.unmatchedCount,
            verificationFailedCount: childPostCheck ? childPostCheck.failedCount : 0,
          });
          writeQueueState(qAfterChild);
          logEvent('schedule_verification_failed', {
            schedule: childKey,
            stage: nowAfterChildHash === preChildSaveHash && !returnedToParent ? 'child_post_save_readback' : 'child_post_save_unverified',
            reason: failReason,
            bannerPresent: Boolean(bannerAfterChild),
            returnedToParent: returnedToParent,
            failures: childPostCheck ? childPostCheck.failures : [],
          });
          currentStatusText = 'Child verification failed on ' + childKey + ' (' + failReason + ').';
          updateHud();
          return { ok: false, blocked: true, message: currentStatusText, queueState: qAfterChild, postSaveCheck: childPostCheck };
        }

        const completedFieldIds = Array.isArray(qAfterChild.completedChildFieldIds) ? qAfterChild.completedChildFieldIds.slice() : [];
        const storedRecords = Array.isArray(qAfterChild.verifiedChildRecords) ? qAfterChild.verifiedChildRecords.slice() : [];
        for (let r = 0; r < childRecords.length; r++) {
          const rec = childRecords[r];
          if (completedFieldIds.indexOf(rec.fieldId) === -1) {
            completedFieldIds.push(rec.fieldId);
          }
          // Store ONLY structural control identity (never raw tax values) for later parent post-save verification.
          const existingIdx = storedRecords.findIndex((sr) => sr && sr.fieldId === rec.fieldId);
          const identityEntry = {
            fieldId: rec.fieldId,
            fieldType: rec.fieldType || '',
            domId: rec.domId || '',
            name: rec.name || '',
            scheduleKey: rec.scheduleKey || parentKey || childKey,
            parentScheduleKey: parentKey || null,
            childKey: childKey,
          };
          if (existingIdx >= 0) {
            storedRecords[existingIdx] = identityEntry;
          } else {
            storedRecords.push(identityEntry);
          }
        }
        qAfterChild.completedChildFieldIds = completedFieldIds;
        qAfterChild.verifiedChildRecords = storedRecords;
        qAfterChild.childSubformsPending = removeString(qAfterChild.childSubformsPending, childKey);
        qAfterChild.childSubformsCompleted = addUniqueString(qAfterChild.childSubformsCompleted, childKey);
        const curStack = Array.isArray(qAfterChild.pendingSubformStack) ? qAfterChild.pendingSubformStack.slice() : [];
        if (curStack.length > 0) curStack.pop();
        qAfterChild.pendingSubformStack = curStack;
        qAfterChild.pendingSubformFill = curStack.length > 0 ? curStack[curStack.length - 1] : null;
        qAfterChild.blockedSchedules = (Array.isArray(qAfterChild.blockedSchedules) ? qAfterChild.blockedSchedules : []).filter(
          (b) => b && b.scheduleKey !== childKey,
        );
        logEvent('schedule_save_confirmed', {
          schedule: childKey,
          isChild: true,
          returnedToParent: returnedToParent,
          bannerPresent: Boolean(bannerAfterChild),
          verificationMode: childVerificationMode,
          verifiedCount: childPostCheck ? childPostCheck.verifiedCount : 0,
        });
        writeQueueState(qAfterChild);
        currentStatusText = 'Saved & verified child subform ' + childKey + '.';
        updateHud();

        // CRITICAL SAVE-ORDER RULE: NEVER click parent Confirm while any pending child subform
        // or uncompleted parent entries remain for this parent schedule.
        const parentEntriesRemaining = parentKey
          ? filterEntriesForSchedule(getUnifiedEntries(payload), parentKey).filter(
              (e) => e && e.fieldId && completedFieldIds.indexOf(e.fieldId) === -1 && isPopulatedEntry(e),
            )
          : [];
        const canConfirmParent =
          curStack.length === 0 &&
          qAfterChild.childSubformsPending.length === 0 &&
          parentEntriesRemaining.length === 0;
        const confirmBtn = canConfirmParent ? findActionButtonByLabel('confirm', '') : null;
        if (confirmBtn && confirmBtn !== childSaveBtn) {
          logEvent('parent_confirm_after_save', { id: confirmBtn.id || '' });
          confirmBtn.click();
          await waitForDomMutation(1200);
        }
        scheduleAutoResume();
        return { ok: true, savedAndVerified: true, message: currentStatusText, queueState: readQueueState(), fillResult: childFill, postSaveCheck: childPostCheck };
      }

      // Branch C: Open schedule view — strict separation between genuinely empty vs populated schedules.
      const scheduleKey = page.activeScheduleKey || 'unknown';
      const qVis = readQueueState();
      recordVisitedSchedule(qVis, scheduleKey);
      writeQueueState(qVis);

      // If an unverified child subform is retained for this parent, fail closed without skipping entries or saving parent.
      const retainedChild = qVis.pendingSubformFill;
      if (
        retainedChild &&
        retainedChild.verificationPending &&
        String(retainedChild.parentScheduleKey || '') === String(scheduleKey)
      ) {
        const qHold = readQueueState();
        qHold.isRunning = false;
        qHold.runOutcome = 'incomplete_blocked';
        recordBlockedSchedule(qHold, {
          scheduleKey: scheduleKey,
          reason: 'parent_blocked_unresolved_child_verification',
          scopedCount: 0,
          matchedCount: 0,
          wroteCount: 0,
          readbackVerifiedCount: 0,
          unmatchedCount: Array.isArray(retainedChild.entryFieldIds) ? retainedChild.entryFieldIds.length : 0,
          verificationFailedCount: 1,
        });
        writeQueueState(qHold);
        logEvent('schedule_verification_failed', {
          schedule: scheduleKey,
          stage: 'parent_resume_unresolved_child',
          childKey: retainedChild.childKey || '',
          reason: 'parent_blocked_unresolved_child_verification',
        });
        currentStatusText = 'Blocked ' + scheduleKey + ': unresolved child subform verification (' + (retainedChild.childKey || '') + ').';
        updateHud();
        return { ok: false, blocked: true, message: currentStatusText, queueState: qHold };
      }

      const scheduleMap = buildDynamicScheduleMap(payload);
      const scheduleTok = toCanonicalScheduleToken(scheduleKey);
      const directive = scheduleMap.directivesByToken[scheduleTok] || null;
      const completedChildIds = Array.isArray(qVis.completedChildFieldIds) ? qVis.completedChildFieldIds : [];

      const allEntries = getUnifiedEntries(payload);
      const rawScopedEntries = page.activeScheduleKey
        ? filterEntriesForSchedule(allEntries, page.activeScheduleKey)
        : [];
      const remainingEntries = rawScopedEntries.filter((e) => !e || !e.fieldId || completedChildIds.indexOf(e.fieldId) === -1);
      const nonZeroEntries = remainingEntries.filter(isPopulatedEntry);
      const allCompletedViaChild =
        rawScopedEntries.length > 0 &&
        remainingEntries.length === 0 &&
        rawScopedEntries.every((e) => completedChildIds.indexOf(e.fieldId) !== -1);

      if (allCompletedViaChild) {
        const hasBlockedChildOrParent = (Array.isArray(qVis.blockedSchedules) ? qVis.blockedSchedules : []).some(
          (b) => b && (b.scheduleKey === scheduleKey || b.parentScheduleKey === scheduleKey),
        );
        if (hasBlockedChildOrParent) {
          const qStillBlocked = readQueueState();
          qStillBlocked.isRunning = false;
          qStillBlocked.runOutcome = 'incomplete_blocked';
          writeQueueState(qStillBlocked);
          logEvent('schedule_verification_failed', {
            schedule: scheduleKey,
            stage: 'parent_pre_save_after_child',
            reason: 'parent_or_child_still_blocked',
          });
          currentStatusText = 'Blocked ' + scheduleKey + ': unresolved blocked status prevents parent completion.';
          updateHud();
          return { ok: false, blocked: true, message: currentStatusText, queueState: qStillBlocked };
        }

        const parentSaveRes = findSaveButtonResolution(page.activeScheduleKey);
        const parentSave = parentSaveRes.btn;
        if (!parentSave) {
          const failReason = parentSaveRes.reason === 'save_button_ambiguous'
            ? 'parent_save_button_ambiguous_after_child'
            : 'parent_save_button_missing_after_child';
          const qNoSave = readQueueState();
          qNoSave.isRunning = false;
          qNoSave.runOutcome = 'incomplete_blocked';
          recordBlockedSchedule(qNoSave, {
            scheduleKey: scheduleKey,
            reason: failReason,
            scopedCount: rawScopedEntries.length,
            matchedCount: 0,
            wroteCount: 0,
            readbackVerifiedCount: 0,
            unmatchedCount: 0,
            verificationFailedCount: 1,
          });
          writeQueueState(qNoSave);
          logEvent('schedule_verification_failed', {
            schedule: scheduleKey,
            stage: parentSaveRes.reason === 'save_button_ambiguous' ? 'parent_save_ambiguous_after_child' : 'parent_save_missing_after_child',
            reason: failReason,
            candidateCount: parentSaveRes.matchCount,
            candidateIds: parentSaveRes.candidateIds,
          });
          currentStatusText = 'Blocked ' + scheduleKey + ': ' + failReason + '.';
          updateHud();
          return { ok: false, blocked: true, message: currentStatusText, queueState: qNoSave };
        }

        const preParentSaveHash = String(window.location.hash || '');
        logEvent('schedule_save_started', { schedule: scheduleKey, id: parentSave.id || '', completedViaChild: true });
        parentSave.click();
        await sleep(600);
        const nowHashAfterParent = String(window.location.hash || '');
        const banner = findExplicitSaveConfirmationBanner();
        const qAfterParent = readQueueState();
        const anyBlockedNow = (Array.isArray(qAfterParent.blockedSchedules) ? qAfterParent.blockedSchedules : []).some(
          (b) => b && (b.scheduleKey === scheduleKey || b.parentScheduleKey === scheduleKey),
        );

        // A confirmation banner NEVER alone proves parent persistence.
        // Build verification records ONLY from reliable matched control identities recorded during
        // child/parent execution (NEVER fabricate domId: e.fieldId).
        const knownIdentities = Array.isArray(qAfterParent.verifiedChildRecords) ? qAfterParent.verifiedChildRecords : [];
        const parentRecords = rawScopedEntries.map((e) => {
          const idMeta = knownIdentities.find((rec) => rec && rec.fieldId === e.fieldId) || null;
          if (!idMeta || (!idMeta.domId && !idMeta.name)) {
            return {
              fieldId: e.fieldId,
              scheduleKey: e.scheduleKey || scheduleKey,
              fieldType: e.fieldType,
              domId: '',
              name: '',
              expectedValue: e.value,
              el: null,
              childKey: idMeta && idMeta.childKey ? idMeta.childKey : '',
              missingControlIdentity: true,
            };
          }
          return {
            fieldId: e.fieldId,
            scheduleKey: idMeta.scheduleKey || e.scheduleKey || scheduleKey,
            fieldType: e.fieldType || idMeta.fieldType,
            domId: idMeta.domId || '',
            name: idMeta.name || '',
            expectedValue: e.value,
            el: null,
            childKey: idMeta.childKey || '',
            missingControlIdentity: false,
          };
        });

        let parentVerifiedCount = 0;
        let parentFailedCount = 0;
        const parentFailures = [];
        let parentVerificationMode = '';

        const inlineParentCheck = verifyPersistedRecordsInDom(parentRecords, scheduleMap);
        if (inlineParentCheck.ok) {
          parentVerifiedCount = inlineParentCheck.verifiedCount;
          parentFailedCount = 0;
          parentVerificationMode = banner ? 'portal_confirmation_and_inline_readback_after_child' : 'parent_persisted_readback_after_child';
        } else {
          // If controls are missing (not wiped/ambiguous/identity-missing), try unique Edit/View reopen per childKey.
          const missingIdentities = inlineParentCheck.failures.filter((f) => f && f.reason === 'missing_matched_control_identity');
          const valueOrAmbiguousFailures = inlineParentCheck.failures.filter(
            (f) => f && f.reason !== 'post_save_control_missing' && f.reason !== 'missing_matched_control_identity',
          );
          if (missingIdentities.length > 0 || valueOrAmbiguousFailures.length > 0) {
            parentVerifiedCount = inlineParentCheck.verifiedCount;
            parentFailedCount = inlineParentCheck.failedCount;
            for (let f = 0; f < inlineParentCheck.failures.length; f++) parentFailures.push(inlineParentCheck.failures[f]);
          } else {
            // Group missing records by childKey and verify each via unique Edit/View reopen where feasible.
            const recordsByChild = {};
            const ungrouped = [];
            for (let r = 0; r < parentRecords.length; r++) {
              const rec = parentRecords[r];
              if (rec.childKey) {
                if (!recordsByChild[rec.childKey]) recordsByChild[rec.childKey] = [];
                recordsByChild[rec.childKey].push(rec);
              } else {
                ungrouped.push(rec);
              }
            }
            let totalVerified = 0;
            let totalFailed = 0;
            const childKeys = Object.keys(recordsByChild);
            for (let ck = 0; ck < childKeys.length; ck++) {
              const cKey = childKeys[ck];
              const cCheck = await tryReopenChildAndVerify(cKey, recordsByChild[cKey], scheduleMap);
              totalVerified += cCheck.verifiedCount;
              totalFailed += cCheck.failedCount;
              if (!cCheck.ok) {
                for (let f = 0; f < cCheck.failures.length; f++) parentFailures.push(cCheck.failures[f]);
              }
            }
            if (ungrouped.length > 0) {
              const uCheck = verifyPersistedRecordsInDom(ungrouped, scheduleMap);
              totalVerified += uCheck.verifiedCount;
              totalFailed += uCheck.failedCount;
              for (let f = 0; f < uCheck.failures.length; f++) parentFailures.push(uCheck.failures[f]);
            }
            parentVerifiedCount = totalVerified;
            parentFailedCount = totalFailed;
            if (totalFailed === 0 && totalVerified === parentRecords.length && parentRecords.length > 0) {
              parentVerificationMode = banner
                ? 'portal_confirmation_and_reopened_readback_after_child'
                : 'reopened_persisted_readback_after_child';
            }
          }
        }

        const missingEvidence = [];
        if (anyBlockedNow) missingEvidence.push('unresolved_blocked_state');
        if (parentFailures.some((f) => f && f.reason === 'missing_matched_control_identity')) missingEvidence.push('matched_control_identity');
        if (parentFailures.some((f) => f && f.reason === 'post_save_control_missing')) missingEvidence.push('persisted_dom_controls');
        if (parentFailures.some((f) => f && f.reason === 'post_save_control_schedule_mismatch')) missingEvidence.push('compatible_schedule_control');
        if (parentFailures.some((f) => f && f.reason === 'post_save_control_ambiguous')) missingEvidence.push('unambiguous_control_readback');
        if (parentFailures.some((f) => f && (f.reason === 'post_save_value_recalculated_or_mismatch' || f.reason === 'readback_mismatch'))) missingEvidence.push('matching_persisted_values');
        if (!banner && nowHashAfterParent !== preParentSaveHash) missingEvidence.push('portal_save_confirmation_banner');

        const parentVerified =
          !anyBlockedNow &&
          parentRecords.length > 0 &&
          parentFailedCount === 0 &&
          parentVerifiedCount === parentRecords.length;

        if (!parentVerified) {
          const failReason = anyBlockedNow
            ? 'parent_or_child_still_blocked'
            : (banner
                ? 'parent_post_save_verification_failed_despite_banner'
                : (nowHashAfterParent !== preParentSaveHash
                    ? 'parent_navigated_without_persisted_verification_after_child'
                    : 'parent_save_unconfirmed_after_child'));
          qAfterParent.isRunning = false;
          qAfterParent.runOutcome = 'incomplete_blocked';
          recordBlockedSchedule(qAfterParent, {
            scheduleKey: scheduleKey,
            reason: failReason,
            scopedCount: rawScopedEntries.length,
            matchedCount: 0,
            wroteCount: 0,
            readbackVerifiedCount: parentVerifiedCount,
            unmatchedCount: 0,
            verificationFailedCount: parentFailedCount,
          });
          writeQueueState(qAfterParent);
          logEvent('schedule_verification_failed', {
            schedule: scheduleKey,
            stage: 'parent_post_save_after_child',
            reason: failReason,
            bannerPresent: Boolean(banner),
            navigatedAway: nowHashAfterParent !== preParentSaveHash,
            missingEvidence: missingEvidence,
            failures: parentFailures,
          });
          currentStatusText = 'Blocked ' + scheduleKey + ': parent Save could not be verified (' + failReason + ').';
          updateHud();
          return { ok: false, blocked: true, message: currentStatusText, queueState: qAfterParent, missingEvidence: missingEvidence };
        }

        recordSavedVerifiedSchedule(qAfterParent, scheduleKey);
        writeQueueState(qAfterParent);
        logEvent('schedule_save_confirmed', {
          schedule: scheduleKey,
          bannerPresent: Boolean(banner),
          verificationMode: parentVerificationMode,
          verifiedCount: parentVerifiedCount,
        });
        const confirmBtn = findActionButtonByLabel('confirm', '');
        if (confirmBtn && confirmBtn !== parentSave) {
          confirmBtn.click();
          await waitForDomMutation(1200);
        }
        scheduleAutoResume();
        return { ok: true, savedAndVerified: true, message: 'Completed parent schedule via child subforms: ' + scheduleKey, queueState: qAfterParent };
      }

      const isDirectivePopulated = Boolean(directive && directive.mode === 'populated');
      const isTokenActiveInPayload = Boolean(scheduleTok && scheduleMap.activeTokens[scheduleTok]);
      const isAllowlistedEmpty = Boolean(page.activeScheduleKey && isActiveEmptyScheduleKey(page.activeScheduleKey));
      const isEmptySchedule =
        page.activeScheduleKey &&
        nonZeroEntries.length === 0 &&
        !isDirectivePopulated &&
        !isTokenActiveInPayload &&
        (isAllowlistedEmpty || rawScopedEntries.length === 0);

      if (isEmptySchedule) {
        // Only zero-fill blank numeric inputs when this schedule is explicitly allowlisted as requiring zeros.
        if (isAllowlistedEmpty) {
          await zeroFillBlankNumericInputs();
          await sleep(300);
        }
        const confirmBtn = findActionButtonByLabel('confirm', '');
        const emptySaveBtn = !confirmBtn ? findSaveButtonResolution(page.activeScheduleKey).btn : null;
        const actionBtn = confirmBtn || emptySaveBtn;
        if (actionBtn) {
          logEvent('empty_schedule_confirm_clicked', {
            schedule: page.activeScheduleKey,
            id: actionBtn.id || '',
            action: confirmBtn ? 'confirm' : 'save',
            zeroFilled: isAllowlistedEmpty,
          });
          actionBtn.click();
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

      // Populated schedule: expand -> snapshot DOM -> strict match/write/readback -> self-heal once -> save -> post-save verify.
      let fillResult = await fillActivePage(false, payload);
      if (fillResult && fillResult.navigatedToChild) {
        // Defer parent <Schedule>_save until child sub-form finishes and returns to parent route.
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: readQueueState(), fillResult: fillResult };
      }

      if (fillResult.scopedCount > 0 && fillResult.wroteCount === 0) {
        const healRes = await attemptUniversalOnScreenRecovery(payload, {
          scheduleKey: scheduleKey,
          reason: 'zero_writes_on_populated_schedule',
          retrySave: false,
          unmatchedEntries: remainingEntries,
        });
        if (healRes.redirected) {
          scheduleAutoResume();
          return { ok: true, redirected: true, message: 'Redirected to prerequisite schedule.', queueState: readQueueState() };
        }
        if (healRes.recovered) {
          fillResult = await fillActivePage(false, payload);
        }
        if (fillResult.scopedCount > 0 && fillResult.wroteCount === 0) {
          const qBlocked = readQueueState();
          const skipRes = await skipOrBlockSchedule(
            qBlocked,
            scheduleKey,
            'zero_writes_on_populated_schedule',
            healRes.bannerText || '',
            {
              scopedCount: fillResult.scopedCount,
              matchedCount: fillResult.matchedCount,
              wroteCount: 0,
              readbackVerifiedCount: 0,
              unmatchedCount: fillResult.unmatchedCount,
              verificationFailedCount: fillResult.verificationFailedCount,
            },
            'pre_save_zero_writes',
          );
          return Object.assign({}, skipRes, { fillResult: fillResult });
        }
      }

      if (
        fillResult.unmatchedCount > 0 ||
        fillResult.verificationFailedCount > 0 ||
        fillResult.readbackVerifiedCount < fillResult.requiredCount
      ) {
        const healRes = await attemptUniversalOnScreenRecovery(payload, {
          scheduleKey: scheduleKey,
          reason: fillResult.verificationFailedCount > 0 ? 'readback_verification_failed' : 'partial_unmatched_fields',
          retrySave: false,
          unmatchedEntries: remainingEntries,
        });
        if (healRes.redirected) {
          scheduleAutoResume();
          return { ok: true, redirected: true, message: 'Redirected to prerequisite schedule.', queueState: readQueueState() };
        }
        if (healRes.recovered) {
          fillResult = await fillActivePage(false, payload);
        }
        if (
          fillResult.unmatchedCount > 0 ||
          fillResult.verificationFailedCount > 0 ||
          fillResult.readbackVerifiedCount < fillResult.requiredCount
        ) {
          const qPartial = readQueueState();
          const skipRes = await skipOrBlockSchedule(
            qPartial,
            scheduleKey,
            fillResult.verificationFailedCount > 0 ? 'readback_verification_failed' : 'partial_unmatched_fields',
            healRes.bannerText || '',
            {
              scopedCount: fillResult.scopedCount,
              matchedCount: fillResult.matchedCount,
              wroteCount: fillResult.wroteCount,
              readbackVerifiedCount: fillResult.readbackVerifiedCount,
              unmatchedCount: fillResult.unmatchedCount,
              verificationFailedCount: fillResult.verificationFailedCount,
            },
            'pre_save_incomplete',
          );
          return Object.assign({}, skipRes, { fillResult: fillResult });
        }
      }

      const saveBtnRes = findSaveButtonResolution(page.activeScheduleKey);
      const saveBtn = saveBtnRes.btn;
      if (!saveBtn) {
        const failReason = saveBtnRes.reason || 'save_button_not_found';
        const qNoSave = readQueueState();
        const skipRes = await skipOrBlockSchedule(
          qNoSave,
          scheduleKey,
          failReason,
          '',
          {
            scopedCount: fillResult.scopedCount,
            matchedCount: fillResult.matchedCount,
            wroteCount: fillResult.wroteCount,
            readbackVerifiedCount: fillResult.readbackVerifiedCount,
            unmatchedCount: fillResult.unmatchedCount,
            verificationFailedCount: fillResult.verificationFailedCount,
          },
          failReason === 'save_button_ambiguous' ? 'save_button_ambiguous' : 'save_button_missing',
        );
        return Object.assign({}, skipRes, { fillResult: fillResult });
      }

      const preSaveHash = String(window.location.hash || '');
      logEvent('schedule_save_started', {
        schedule: scheduleKey,
        id: saveBtn.id || '',
        requiredCount: fillResult.requiredCount,
        readbackVerifiedCount: fillResult.readbackVerifiedCount,
      });
      saveBtn.click();
      await sleep(600);

      const postSaveScan = scanOnScreenBlockers(scheduleKey);
      if (postSaveScan.banners.length > 0) {
        const bannerMsg = postSaveScan.banners[0].text;
        const healRes = await attemptUniversalOnScreenRecovery(payload, {
          scheduleKey: scheduleKey,
          reason: 'portal_validation_error',
          bannerText: bannerMsg,
          isChild: false,
          retrySave: true,
        });
        if (healRes.redirected) {
          scheduleAutoResume();
          return { ok: true, redirected: true, message: 'Redirected to prerequisite schedule.', queueState: readQueueState() };
        }
        if (!healRes.recovered) {
          const qErr = readQueueState();
          return await skipOrBlockSchedule(
            qErr,
            scheduleKey,
            'portal_validation_error',
            healRes.bannerText || bannerMsg,
            {
              scopedCount: fillResult.scopedCount,
              matchedCount: fillResult.matchedCount,
              wroteCount: fillResult.wroteCount,
              readbackVerifiedCount: fillResult.readbackVerifiedCount,
              unmatchedCount: fillResult.unmatchedCount,
              verificationFailedCount: 1,
            },
            'post_save_validation_error',
          );
        }
      }

      let postSave = verifyPostSaveState(fillResult.matchedRecords, preSaveHash);
      let postSaveMode = postSave.navigatedAway ? 'portal_confirmation_after_navigation' : 'post_save_readback';
      if (!postSave.ok && postSave.navigatedAway) {
        const nowAfterSavePage = detectCurrentPage();
        if (nowAfterSavePage.isReturnSummary) {
          const expectedTok = toCanonicalScheduleToken(scheduleKey);
          const findSavedCard = () => {
            const summaryCards = findReturnSummaryCards();
            for (let ci = 0; ci < summaryCards.length; ci++) {
              const c = summaryCards[ci];
              const cTok = c.scheduleToken || resolveCardScheduleToken(c.badgeCode || '', c.title || '', scheduleMap);
              if (expectedTok && cTok === expectedTok) return c;
            }
            return null;
          };
          let summaryCard = findSavedCard();
          if (summaryCard && summaryCard.needsConfirmation) {
            await waitForDomMutation(800);
            summaryCard = findSavedCard();
          }
          if (summaryCard && !summaryCard.needsConfirmation) {
            postSave = Object.assign({}, postSave, {
              ok: true,
              verifiedCount: fillResult.readbackVerifiedCount,
              failedCount: 0,
            });
            postSaveMode = 'returned_to_summary_confirmed';
          }
        }
      }
      if (!postSave.ok) {
        const failReason = postSave.navigatedAway
          ? 'navigated_away_without_post_save_verification'
          : (postSave.recalculatedCount > 0 ? 'post_save_value_recalculated_or_mismatch' : 'post_save_readback_failed');
        const qPostFail = readQueueState();
        const skipRes = await skipOrBlockSchedule(
          qPostFail,
          scheduleKey,
          failReason,
          '',
          {
            scopedCount: fillResult.scopedCount,
            matchedCount: fillResult.matchedCount,
            wroteCount: fillResult.wroteCount,
            readbackVerifiedCount: postSave.verifiedCount,
            unmatchedCount: fillResult.unmatchedCount,
            verificationFailedCount: postSave.failedCount,
          },
          'post_save',
        );
        return Object.assign({}, skipRes, { fillResult: fillResult, postSaveCheck: postSave });
      }

      const qVerified = readQueueState();
      recordSavedVerifiedSchedule(qVerified, scheduleKey);
      writeQueueState(qVerified);
      logEvent('schedule_save_confirmed', {
        schedule: scheduleKey,
        verificationMode: postSaveMode,
        verifiedCount: postSave.verifiedCount,
      });
      currentStatusText = 'Saved & verified ' + scheduleKey + ' (' + fillResult.readbackVerifiedCount + '/' + fillResult.requiredCount + ').';
      updateHud();

      const confirmBtn = findActionButtonByLabel('confirm', '');
      if (confirmBtn && confirmBtn !== saveBtn) {
        logEvent('schedule_confirm_clicked', { id: confirmBtn.id || '', schedule: page.activeScheduleKey });
        confirmBtn.click();
        await waitForDomMutation(1200);
      }
      scheduleAutoResume();
      return { ok: true, savedAndVerified: true, message: currentStatusText, queueState: readQueueState(), fillResult: fillResult, postSaveCheck: postSave };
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
    host.style.right = '16px';
    host.style.bottom = '16px';
    host.style.zIndex = '2147483640';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent =
      '.panel{width:300px;background:#111214;color:#f3f4f6;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:14px 16px;font-family:"Plus Jakarta Sans","Montserrat",system-ui,-apple-system,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,0.48);font-size:12px;}' +
      '.hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;}' +
      '.title{font-family:"Montserrat","Plus Jakarta Sans",system-ui,-apple-system,sans-serif;font-weight:600;font-size:13.5px;letter-spacing:-0.01em;color:#f9fafb;}' +
      '.logbtn{border:1px solid rgba(255,255,255,0.08);background:#181a1e;color:#d1d5db;font-size:11px;font-weight:500;padding:4px 9px;border-radius:7px;cursor:pointer;}' +
      '.logbtn:hover{background:#22252b;color:#f9fafb;}' +
      '.card{background:#181a1e;border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:10px 12px;margin-bottom:10px;}' +
      '.stats{display:flex;gap:18px;margin-bottom:6px;font-size:12px;color:#9ca3af;font-variant-numeric:tabular-nums;}' +
      '.stat-val{font-family:"Montserrat","Plus Jakarta Sans",system-ui,-apple-system,sans-serif;font-weight:600;color:#f9fafb;margin-left:4px;}' +
      '.status{font-size:11.5px;line-height:1.4;color:#d1d5db;word-break:break-word;}' +
      '.btns{display:flex;gap:8px;}' +
      '.btn{flex:1;height:34px;border:1px solid rgba(255,255,255,0.08);background:#181a1e;color:#e5e7eb;font-size:12px;font-weight:600;border-radius:9px;cursor:pointer;font-family:"Plus Jakarta Sans","Montserrat",system-ui,-apple-system,sans-serif;}' +
      '.btn:hover{background:#22252b;}' +
      '.btn.start{background:#e8b068;color:#111214;border-color:transparent;}' +
      '.btn.start:hover{background:#efb973;}' +
      '.btn.stop{background:rgba(239,68,68,0.14);color:#f87171;border-color:rgba(239,68,68,0.38);}';
    shadow.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'panel';

    const hdr = document.createElement('div');
    hdr.className = 'hdr';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = 'Auto-Pilot v${EXTENSION_VERSION}';
    const logBtn = document.createElement('button');
    logBtn.className = 'logbtn';
    logBtn.textContent = 'Log';
    logBtn.addEventListener('click', () => triggerDownloadLog());
    hdr.appendChild(title);
    hdr.appendChild(logBtn);

    const card = document.createElement('div');
    card.className = 'card';

    const stats = document.createElement('div');
    stats.className = 'stats';

    const verifiedWrap = document.createElement('span');
    verifiedWrap.textContent = 'Verified';
    const writesSpan = document.createElement('span');
    writesSpan.className = 'stat-val';
    verifiedWrap.appendChild(writesSpan);

    const blockedWrap = document.createElement('span');
    blockedWrap.textContent = 'Blocked';
    const blockedSpan = document.createElement('span');
    blockedSpan.className = 'stat-val';
    blockedWrap.appendChild(blockedSpan);

    const emptyWrap = document.createElement('span');
    emptyWrap.textContent = 'Empty';
    const emptySpan = document.createElement('span');
    emptySpan.className = 'stat-val';
    emptyWrap.appendChild(emptySpan);

    stats.appendChild(verifiedWrap);
    stats.appendChild(blockedWrap);
    stats.appendChild(emptyWrap);

    const subStats = document.createElement('div');
    subStats.className = 'stats';
    subStats.style.fontSize = '11px';
    subStats.style.marginBottom = '6px';

    const statusDiv = document.createElement('div');
    statusDiv.className = 'status';

    card.appendChild(stats);
    card.appendChild(subStats);
    card.appendChild(statusDiv);

    const btns = document.createElement('div');
    btns.className = 'btns';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn start';
    toggleBtn.textContent = 'Start';
    toggleBtn.addEventListener('click', async () => {
      const q = readQueueState();
      if (q.isRunning) {
        q.isRunning = false;
        q.runOutcome = 'paused';
        writeQueueState(q);
        currentStatusText = 'Auto-Pilot paused.';
        updateHud();
        return;
      }
      const loaded = await ensurePayloadLoaded();
      if (!loaded) {
        currentStatusText = 'Open Tax Calc and click Sync tab.';
        updateHud();
        return;
      }
      resetQueueForNewRun(loaded.checksum, true);
      currentStatusText = 'Running Auto-Pilot v${EXTENSION_VERSION}...';
      updateHud();
      await runAutoPilotStep(loaded);
    });

    const dryBtn = document.createElement('button');
    dryBtn.className = 'btn';
    dryBtn.textContent = 'Dry-run';
    dryBtn.addEventListener('click', () => fillActivePage(true));

    btns.appendChild(toggleBtn);
    btns.appendChild(dryBtn);

    panel.appendChild(hdr);
    panel.appendChild(card);
    panel.appendChild(btns);
    shadow.appendChild(panel);
    document.body.appendChild(host);

    hudRefs = {
      writesSpan: writesSpan,
      blockedSpan: blockedSpan,
      emptySpan: emptySpan,
      subStats: subStats,
      statusDiv: statusDiv,
      toggleBtn: toggleBtn,
    };
    updateHud();
  }

  function updateHud() {
    if (!hudRefs) return;
    const q = readQueueState();
    hudRefs.writesSpan.textContent = ' ' + String(q.verifiedCount || 0);
    if (hudRefs.blockedSpan) {
      hudRefs.blockedSpan.textContent = ' ' + String(Array.isArray(q.blockedSchedules) ? q.blockedSchedules.length : 0);
    }
    hudRefs.emptySpan.textContent = ' ' + String(q.confirmedEmptySchedules || 0);
    if (hudRefs.subStats) {
      hudRefs.subStats.textContent =
        'Visited ' + String(Array.isArray(q.visitedSchedules) ? q.visitedSchedules.length : 0) +
        ' · Saved ' + String(Array.isArray(q.savedVerifiedSchedules) ? q.savedVerifiedSchedules.length : 0) +
        ' · M/W/F ' + String(q.fieldsMatchedCount || 0) + '/' + String(q.fieldsWrittenCount || 0) + '/' + String(q.fieldsFailedCount || 0) +
        ' · Sub ' + String(Array.isArray(q.childSubformsPending) ? q.childSubformsPending.length : 0) + 'p/' + String(Array.isArray(q.childSubformsCompleted) ? q.childSubformsCompleted.length : 0) + 'd';
    }
    hudRefs.statusDiv.textContent = currentStatusText;
    if (hudRefs.toggleBtn) {
      if (q.isRunning) {
        hudRefs.toggleBtn.textContent = 'Stop';
        hudRefs.toggleBtn.className = 'btn stop';
      } else {
        hudRefs.toggleBtn.textContent = 'Start';
        hudRefs.toggleBtn.className = 'btn start';
      }
    }
  }

  function extractPagePayloadRaw() {
    try {
      const direct = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
      if (direct && direct.includes(BRIDGE_MAGIC)) {
        const v = verifyPayload(direct);
        if (v.ok) return { rawJson: v.rawJson, payload: v.payload };
      }
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || k === STORAGE_KEY) continue;
        const val = localStorage.getItem(k);
        if (val && val.includes(BRIDGE_MAGIC)) {
          const v = verifyPayload(val);
          if (v.ok) return { rawJson: v.rawJson, payload: v.payload };
        }
      }
      const el = document.querySelector('#tax-calc-live-bridge-payload, #tax-calc-signed-payload, [data-tax-calc-payload]');
      if (el) {
        const raw = el.getAttribute('data-tax-calc-payload') || el.textContent || '';
        if (raw && raw.includes(BRIDGE_MAGIC)) {
          const v = verifyPayload(raw);
          if (v.ok) return { rawJson: v.rawJson, payload: v.payload };
        }
      }
    } catch (e) {
      // ignore
    }
    if (activePayload) {
      const v = verifyPayload(activePayload);
      if (v.ok) return { rawJson: v.rawJson, payload: v.payload };
    }
    return null;
  }

  // Strict same-origin window postMessage bridge from TAX CALC. web app.
  window.addEventListener('message', async (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'TAX_CALC_SYNC_PAYLOAD' && (data.rawJson || data.payload)) {
      const v = verifyPayload(data.rawJson || data.payload);
      if (!v.ok) {
        logEvent('postmessage_rejected', v.error);
        return;
      }
      activePayload = v.payload;
      syncQueueChecksumIfChanged(v.payload.checksum);
      await saveVerifiedWrapper(v.rawJson, 'postmessage');
      currentStatusText = 'Synced ' + v.payload.profileName + ' (' + v.payload.itrForm + ').';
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
        const found = extractPagePayloadRaw();
        if (!found) {
          sendResponse({ ok: false, error: 'No signed payload found on this page.' });
        } else {
          sendResponse({ ok: true, rawJson: found.rawJson, payload: found.payload });
        }
        return false;
      }

      if (
        (message.type === 'TAX_CALC_LOAD_SIGNED_PAYLOAD' || message.type === 'TAX_CALC_SYNC_PAYLOAD') &&
        (message.rawJson || message.payload)
      ) {
        const v = verifyPayload(message.rawJson || message.payload);
        if (!v.ok) {
          logEvent('runtime_sync_rejected', v.error);
          currentStatusText = v.error;
          updateHud();
          sendResponse({ ok: false, error: v.error });
          return false;
        }
        activePayload = v.payload;
        syncQueueChecksumIfChanged(v.payload.checksum);
        saveVerifiedWrapper(v.rawJson, 'sync-tab');
        currentStatusText = 'Synced ' + v.payload.profileName + ' (' + v.payload.itrForm + ').';
        updateHud();
        logEvent('runtime_sync_accepted', { profile: v.payload.profileName, itrForm: v.payload.itrForm });
        sendResponse({ ok: true, message: currentStatusText, queueState: readQueueState() });
        return false;
      }

      if (message.type === 'TAX_CALC_V5_START_AUTOPILOT') {
        const incoming = message.rawJson || message.payload;
        createHud();
        ensurePayloadLoaded(incoming)
          .then((loaded) => {
            const p = loaded || null;
            const q = readQueueState();
            if (!q.isRunning || (p && p.checksum && q.lastPayloadChecksum !== p.checksum)) {
              resetQueueForNewRun(p && p.checksum ? p.checksum : null, true);
            }
            return runAutoPilotStep(loaded || incoming);
          })
          .then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TAX_CALC_V5_STOP_AUTOPILOT') {
        const q = readQueueState();
        q.isRunning = false;
        writeQueueState(q);
        currentStatusText = 'Auto-Pilot paused.';
        updateHud();
        sendResponse({ ok: true, message: currentStatusText, queueState: q });
        return false;
      }

      if (message.type === 'TAX_CALC_V5_DRY_RUN') {
        const incoming = message.rawJson || message.payload;
        createHud();
        ensurePayloadLoaded(incoming)
          .then((loaded) => fillActivePage(true, loaded || incoming))
          .then((res) => sendResponse(res));
        return true;
      }

      if (message.type === 'TAX_CALC_V5_FILL_PAGE') {
        const incoming = message.rawJson || message.payload;
        createHud();
        ensurePayloadLoaded(incoming)
          .then((loaded) => fillActivePage(false, loaded || incoming))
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
        currentStatusText = v.error;
        updateHud();
        return;
      }
      activePayload = v.payload;
      syncQueueChecksumIfChanged(v.payload.checksum);
      currentStatusText = 'Synced ' + v.payload.profileName + ' (' + v.payload.itrForm + ').';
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
  hydrateQueueStateFromStorage()
    .then(() => ensurePayloadLoaded())
    .then(() => {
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
1. Open TAX CALC. and click "Sync tab" in the extension popup.
2. Log into eportal.incometax.gov.in and navigate to the ITR Return Summary.
3. Click "Dry-run" to preview matched fields, then "Start Auto-Pilot".
4. Click "Export log" (or "Log" in the floating HUD) anytime to download the diagnostic JSON trace.

SAFETY GUARANTEES:
- 100% local execution, zero telemetry, zero external network requests.
- Shared recursive key-sorted canonical JSON + dual FNV-1a/DJB2 16-char checksum.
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
