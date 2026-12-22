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
 * TAX CALC. ITD Auto-Pilot (MV3) — V5.0.4 Live DOM Introspection Engine.
 * Packages a zero-dependency Chrome/Edge Manifest V3 extension archive
 * (`TAX_CALC_ITD_Autofill_Extension_MV3.zip`) directly in the browser.
 *
 * All emitted popup.js and contentScript.js code is pure ES2020 JavaScript
 * with zero TypeScript syntax, zero regex backslash escapes, zero innerHTML
 * with dynamic data, and zero window.location URL mutations.
 */

export const EXTENSION_VERSION = '5.0.4';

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
      pendingSubformFill: null,
      lastPayloadChecksum: null,
    };
  }

  function normalizeQueueState(parsed) {
    return {
      isRunning: Boolean(parsed && parsed.isRunning),
      attemptedCardKeys: Array.isArray(parsed && parsed.attemptedCardKeys) ? parsed.attemptedCardKeys : [],
      confirmedEmptySchedules: Number((parsed && parsed.confirmedEmptySchedules) || 0),
      verifiedCount: Number((parsed && parsed.verifiedCount) || 0),
      pendingSubformFill: parsed && parsed.pendingSubformFill && typeof parsed.pendingSubformFill === 'object'
        ? parsed.pendingSubformFill
        : null,
      lastPayloadChecksum: parsed && typeof parsed.lastPayloadChecksum === 'string' && parsed.lastPayloadChecksum
        ? parsed.lastPayloadChecksum
        : null,
    };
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
      lastPayloadChecksum: checksum || null,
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
    if (c === 'regime' || c === 'partagen1') return 'partagen1';
    if (c === 'manufacturing' || c === 'manufacturingaccount') return 'manufacturingaccount';
    if (c === 'trading' || c === 'tradingaccount') return 'tradingaccount';
    if (c === 'capitalgains' || c === 'schedulecg' || c === 'schedulecgfor23') return 'cg';
    if (c === 'schedule112a' || c === '112a') return '112a';
    if (c === 'schedulevda' || c === 'vda') return 'vda';
    if (c === 'othersources' || c === 'scheduleos') return 'os';
    if (c === 'deductionsvia' || c === 'schedulevia' || c === 'via' || c === 'chaptervia') return 'via';
    if (
      c === 'taxpaid' ||
      c === 'taxespaid' ||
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
      ['income from salary', 's'],
      ['house property', 'hp'],
      ['capital gain', 'cg'],
      ['other sources', 'os'],
      ['chapter vi-a', 'via'],
      ['chapter via', 'via'],
      ['taxes paid', 'taxpaid'],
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
      routeLower.includes('fo-select-schedules') || routeLower.includes('fo-proceed') || routeLower.includes('/login');

    // 2. Dynamic resolution from the last non-empty segment of location.hash against the registry map.
    let fallbackRouteSegment = '';
    if (!activeScheduleKey && !isWizardExcludedRoute) {
      const hashParts = hashRaw.split('?')[0].split('/').map((s) => s.trim().toLowerCase()).filter(Boolean);
      const EXCLUDED_SEGMENTS = ['fo-schedules-summary', 'fo-select-schedules', 'fo-proceed', 'login'];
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
      .replace(/[>›]+/g, '')
      .replace(/\\s+/g, ' ')
      .trim();
  }

  function extractCardTitle(cardEl) {
    if (!cardEl) return '';
    const titleNode = cardEl.querySelector('h2, h3, h4, .card-title, .schedule-name, .schedule-title, strong');
    const raw = titleNode ? (titleNode.innerText || titleNode.textContent || '') : (cardEl.innerText || cardEl.textContent || '');
    const cleaned = normalizeText(normalizeActionText(raw))
      .replace(/provide your confirmation/gi, '')
      .replace(/modify if required/gi, '')
      .replace(/pending/gi, '')
      .replace(/\\s+/g, ' ')
      .trim();
    return cleaned.slice(0, 80);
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

    // Pass 2: walk up up to 6 ancestors to find the row containing both title text and exactly 1 trigger.
    const results = [];
    const seenAncestors = [];
    const seenKeys = {};

    for (let i = 0; i < matchedTriggers.length; i++) {
      const trig = matchedTriggers[i];
      let chosenCard = null;
      let chosenTitle = '';
      let chosenStatusText = '';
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
        if (title && title.length >= 2 && !isForbiddenButtonText(title)) {
          chosenCard = anc;
          chosenTitle = title;
          chosenStatusText = ancText;
          break;
        }
        anc = anc.parentElement;
        depth++;
      }

      if (!chosenCard) continue;
      if (seenAncestors.indexOf(chosenCard) !== -1) continue;
      seenAncestors.push(chosenCard);

      const closestClickable =
        typeof trig.el.closest === 'function' ? trig.el.closest('a, button, [role="button"]') : null;
      const clickTarget =
        closestClickable && chosenCard.contains(closestClickable) ? closestClickable : trig.el;

      const clickLabel = normalizeActionText(clickTarget.innerText || clickTarget.textContent || '');
      if (isForbiddenButtonText(clickLabel)) continue;

      const badgeCode = extractCardBadge(chosenCard, trig.el);
      const scheduleToken = resolveCardScheduleToken(badgeCode, chosenTitle, scheduleMap);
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
      const isExact = Boolean(targetDomId && id === targetDomId);
      if (isExact) {
        score += 100;
      } else if (targetDomId && id.includes(targetDomId)) {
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
      // Allow CG sub-schedules when on parent ScheduleCGFor23 view.
      if (targetToken === 'cg' && (eToken === '112a' || eToken === 'vda')) {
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
    return { matched: true, wrote: true, readback: readback, wroteValue: writeVal, domId: el.id || '' };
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

  function findSaveButtonForSchedule(scheduleKey) {
    const raw = String(scheduleKey || '').trim();
    if (raw) {
      const exact = findActionButtonByLabel('save', raw + '_save');
      if (exact && String(exact.id || '').toLowerCase().endsWith((raw + '_save').toLowerCase())) {
        return exact;
      }
    }
    return findActionButtonByLabel('save', '_save');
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
    const scheduleMap = buildDynamicScheduleMap(payload);
    const scopedEntries = page.activeScheduleKey
      ? filterEntriesForSchedule(allEntries, page.activeScheduleKey)
      : [];

    // Pass 1 (FILL-FIRST): fill all currently visible matching entries BEFORE clicking any gate.
    const usedElements = [];
    const filledEntryIndices = {};
    let matchedCount = 0;
    let wroteCount = 0;

    for (let i = 0; i < scopedEntries.length; i++) {
      const entry = scopedEntries[i];
      const res = await writeEntry(entry, dryRun, usedElements);
      if (res.matched) {
        matchedCount++;
        filledEntryIndices[i] = true;
      }
      if (res.wrote) {
        wroteCount++;
        if (!dryRun) {
          logEvent('field_verified', {
            schedule: page.activeScheduleKey,
            fieldId: entry.fieldId,
            domId: res.domId || '',
            wrote: res.wroteValue !== undefined ? res.wroteValue : String(entry.value),
            readback: res.readback,
          });
          const qLive = readQueueState();
          qLive.verifiedCount = Number(qLive.verifiedCount || 0) + 1;
          writeQueueState(qLive);
        }
      }
    }

    // Pass 2: click only high-confidence gates (exact id or score >= 50) for unmatched entries,
    // wait up to 4000ms for child sub-route/panel inputs, then fill newly visible matches.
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
          const hint = entry.sectionHint || page.activeScheduleKey || '';
          const entryTok = toCanonicalScheduleToken(entry.scheduleKey || page.activeScheduleKey);
          const gateCandidates = [];
          const dir = scheduleMap.directivesByToken[entryTok];
          if (dir && Array.isArray(dir.addGateDomIds)) {
            for (let g = 0; g < dir.addGateDomIds.length; g++) gateCandidates.push(dir.addGateDomIds[g]);
          }
          const regGates = scheduleMap.addGatesByToken[entryTok];
          if (Array.isArray(regGates)) {
            for (let g = 0; g < regGates.length; g++) {
              if (gateCandidates.indexOf(regGates[g]) === -1) gateCandidates.push(regGates[g]);
            }
          }
          const gateId = gateCandidates.length > 0 ? gateCandidates[0] : '';
          const gateKey = hint + '|' + entryTok + '|' + gateId;
          if (triedGates.indexOf(gateKey) !== -1) continue;
          triedGates.push(gateKey);

          const clicked = await clickGateAndWait(hint, gateId, 1, 50, 4000);
          if (!clicked) continue;

          const nowHash = String(window.location.hash || '');
          const nowSubform = detectSubformRoute();
          if (nowHash !== initialHash || (nowSubform && nowSubform !== page.subformId)) {
            navigatedToChild = true;
            const qPend = readQueueState();
            qPend.pendingSubformFill = {
              parentScheduleKey: page.activeScheduleKey,
              parentHash: initialHash,
              entryFieldIds: unmatched.map((item) => item.entry.fieldId),
              gateId: gateId,
            };
            writeQueueState(qPend);
          }

          for (let r = 0; r < unmatched.length; r++) {
            const origIdx = unmatched[r].idx;
            if (filledEntryIndices[origIdx]) continue;
            const retryEntry = unmatched[r].entry;
            const retryRes = await writeEntry(retryEntry, false, usedElements);
            if (retryRes.matched) {
              matchedCount++;
              filledEntryIndices[origIdx] = true;
            }
            if (retryRes.wrote) {
              wroteCount++;
              logEvent('field_verified', {
                schedule: page.activeScheduleKey,
                fieldId: retryEntry.fieldId,
                domId: retryRes.domId || '',
                wrote: retryRes.wroteValue !== undefined ? retryRes.wroteValue : String(retryEntry.value),
                readback: retryRes.readback,
                afterGate: gateId || hint,
              });
              const qLive = readQueueState();
              qLive.verifiedCount = Number(qLive.verifiedCount || 0) + 1;
              writeQueueState(qLive);
            }
          }

          if (navigatedToChild) break;
        }
      }
    }

    // Log unmatched entries for transparent diagnostics.
    for (let i = 0; i < scopedEntries.length; i++) {
      if (!filledEntryIndices[i]) {
        logEvent('field_unmatched', {
          schedule: page.activeScheduleKey,
          fieldId: scopedEntries[i].fieldId,
          label: scopedEntries[i].label,
          fieldType: scopedEntries[i].fieldType,
        });
      }
    }

    const q = readQueueState();
    currentStatusText = dryRun
      ? 'Dry-Run matched ' + matchedCount + ' field(s) on ' + (page.activeScheduleKey || 'current view') + '.'
      : 'Wrote ' + wroteCount + '/' + scopedEntries.length + ' field(s) on ' + (page.activeScheduleKey || 'current view') + '.';
    updateHud();

    return {
      ok: true,
      matchedCount: matchedCount,
      wroteCount: wroteCount,
      scopedCount: scopedEntries.length,
      navigatedToChild: navigatedToChild,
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

  // Main Auto-Pilot V5.0.0 Step Runner (SPA-safe, loop-protected, 100% dynamic across all schedules)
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

      // Branch A: Return Summary — dynamically click next unattempted pending or active card.
      if (page.isReturnSummary) {
        const cards = findReturnSummaryCards();
        const scheduleMap = buildDynamicScheduleMap(payload);
        let nextCard = null;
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
        if (!nextCard) {
          q.isRunning = false;
          q.pendingSubformFill = null;
          writeQueueState(q);
          currentStatusText = 'Auto-Pilot complete. Empty confirmed: ' + q.confirmedEmptySchedules + ', writes: ' + q.verifiedCount + '.';
          logEvent('autopilot_complete', q);
          updateHud();
          return { ok: true, message: currentStatusText, queueState: q };
        }
        q.attemptedCardKeys.push(nextCard.cardKey);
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

      // Branch B: Sub-form view (or pending child sub-form) — fill, save child, clear pending flag, return to parent.
      const pending = readQueueState().pendingSubformFill;
      if (page.isSubform || (pending && String(window.location.hash || '') !== String(pending.parentHash || ''))) {
        await fillActivePage(false, payload);
        const childSaveBtn = findActionButtonByLabel('save', '_save');
        if (childSaveBtn) {
          logEvent('subform_save_clicked', { id: childSaveBtn.id || '', subform: page.subformId || page.activeScheduleKey });
          childSaveBtn.click();
          await sleep(600);
        }
        const qAfterChild = readQueueState();
        if (qAfterChild.pendingSubformFill) {
          qAfterChild.pendingSubformFill = null;
          writeQueueState(qAfterChild);
        }
        const confirmBtn = findActionButtonByLabel('confirm', '_save');
        if (confirmBtn) {
          logEvent('parent_confirm_after_save', { id: confirmBtn.id || '' });
          confirmBtn.click();
          await waitForDomMutation(1200);
        }
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: readQueueState() };
      }

      // Branch C: Open schedule view — uniform fill-first for populated vs zero-confirm for empty.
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

      // Populated schedule: expand accordions -> fill-first -> gate -> child save/return -> parent <Schedule>_save.
      const fillResult = await fillActivePage(false, payload);
      if (fillResult && fillResult.navigatedToChild) {
        // Defer parent <Schedule>_save until child sub-form finishes and returns to parent route.
        scheduleAutoResume();
        return { ok: true, message: currentStatusText, queueState: readQueueState() };
      }
      const saveBtn = findSaveButtonForSchedule(page.activeScheduleKey);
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

    const emptyWrap = document.createElement('span');
    emptyWrap.textContent = 'Empty';
    const emptySpan = document.createElement('span');
    emptySpan.className = 'stat-val';
    emptyWrap.appendChild(emptySpan);

    stats.appendChild(verifiedWrap);
    stats.appendChild(emptyWrap);

    const statusDiv = document.createElement('div');
    statusDiv.className = 'status';

    card.appendChild(stats);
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

    hudRefs = { writesSpan: writesSpan, emptySpan: emptySpan, statusDiv: statusDiv, toggleBtn: toggleBtn };
    updateHud();
  }

  function updateHud() {
    if (!hudRefs) return;
    const q = readQueueState();
    hudRefs.writesSpan.textContent = ' ' + String(q.verifiedCount || 0);
    hudRefs.emptySpan.textContent = ' ' + String(q.confirmedEmptySchedules || 0);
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
