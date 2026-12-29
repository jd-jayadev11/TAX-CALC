import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileJson,
  FlaskConical,
  Layers,
  Puzzle,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { TaxComparisonResult, TaxInputState } from '../../engine/types';
import { buildDraftItrJson, resolveItrFormKey } from '../../exporters/itrExporter';
import {
  createSampleOfficialItdPrefillJson,
  mergeTaxCalcIntoItdPrefill,
  PrefillMergeResult,
  runLiveFilingReadinessCheck,
  validateDraftItrJsonIntegrity,
} from '../../exporters/prefillMerger';
import {
  buildItdMirrorSteps,
  buildSignedAutofillPayload as buildLegacySignedAutofillPayload,
} from '../../extension/legacyAutofillEngine';
import {
  buildSignedAutofillPayload as buildV52AutofillPayload,
  convertLegacyEntriesToV5,
} from '../../extension/autofillEngine';
import {
  downloadItdExtensionZip,
  EXTENSION_VERSION,
} from '../../extension/extensionPackager';
import { getCurrentLearnedSchemaStore } from '../../extension/learnedSchemaSync';
import { formatINR } from '../../utils/formatters';
import { EMPLOYER_CATEGORY_OPTIONS } from '../../engine/itdPortalOptions';
import { MockItdPortalSandbox } from '../MockItdPortalSandbox';

interface FilingCopilotModuleProps {
  profileName: string;
  state: TaxInputState;
  result: TaxComparisonResult;
  onUpdateProfile?: (patch: Partial<TaxInputState['profile']>) => void;
}

type CopilotMode = 'mirror' | 'merger' | 'extension' | 'sandbox';
type RuleFilter = 'all' | 'action-needed' | 'passed';

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function downloadJsonFile(filename: string, obj: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function FilingCopilotModule({
  profileName,
  state,
  result,
  onUpdateProfile,
}: FilingCopilotModuleProps) {
  const [mode, setMode] = useState<CopilotMode>('mirror');

  // Mode 1: Online ITD Screen Mirror progress state
  const [copiedIds, setCopiedIds] = useState<Record<string, boolean>>({});
  const [lastCopiedId, setLastCopiedId] = useState<string | null>(null);

  // Mode 2: Prefill-JSON Merger & 25-Rule Pre-Validator state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mergeResult, setMergeResult] = useState<PrefillMergeResult | null>(null);
  const [mergeError, setMergeError] = useState<string | null>(null);
  const [ruleFilter, setRuleFilter] = useState<RuleFilter>('all');

  // Mode 3: Extension Bridge feedback state
  const [bridgeFeedback, setBridgeFeedback] = useState<string | null>(null);
  const [showReadinessDrawer, setShowReadinessDrawer] = useState(false);

  const signedPayload = useMemo(
    () => buildLegacySignedAutofillPayload(state, result, profileName),
    [state, result, profileName],
  );

  const v52Payload = useMemo(() => {
    const formRaw = String(result.itr.form || 'ITR-1').replace(/[^0-9]/g, '');
    const itrType = (formRaw === '2' ? 'ITR2' : formRaw === '3' ? 'ITR3' : formRaw === '4' ? 'ITR4' : 'ITR1') as 'ITR1' | 'ITR2' | 'ITR3' | 'ITR4';
    const regime = result.recommendedRegime === 'old' ? 'OLD' : 'NEW';
    return buildV52AutofillPayload({
      itrType,
      assessmentYear: '2026-27',
      regime,
      appState: { ...state, regime },
      ...(itrType !== 'ITR1' ? { extraEntries: convertLegacyEntriesToV5(signedPayload.entries) } : {}),
    });
  }, [state, result, signedPayload]);

  useEffect(() => {
    try {
      const win = window as unknown as {
        __TAXCALC_GET_PAYLOAD__?: () => typeof v52Payload;
      };
      win.__TAXCALC_GET_PAYLOAD__ = () => v52Payload;
      const v52Json = JSON.stringify(v52Payload);
      window.localStorage.setItem('TAX_CALC_ITD_PAYLOAD_V5', JSON.stringify(signedPayload));
      window.localStorage.setItem('taxcalc_autofill_payload_v5', v52Json);
      window.sessionStorage.setItem('taxcalc_autofill_payload_v5', v52Json);
    } catch {
      // Ignore storage errors
    }
  }, [signedPayload, v52Payload]);

  const liveReadiness = useMemo(
    () => runLiveFilingReadinessCheck(state, result),
    [state, result],
  );

  const draftJson = useMemo(
    () => buildDraftItrJson(state, result, profileName),
    [state, result, profileName],
  );

  const draftIntegrity = useMemo(
    () => validateDraftItrJsonIntegrity(draftJson, state, result),
    [draftJson, state, result],
  );

  const targetFormKey = resolveItrFormKey(result.itr.form);
  const actionableRules = useMemo(
    () => liveReadiness.rules.filter((r) => r.status === 'action-needed'),
    [liveReadiness],
  );

  const safeLiveBridgeJson = useMemo(
    () => JSON.stringify(signedPayload).replace(/</g, '\\u003c'),
    [signedPayload],
  );

  const mirrorSteps = useMemo(
    () => buildItdMirrorSteps(state, result, profileName),
    [state, result, profileName],
  );

  const allMirrorFieldIds = useMemo(
    () => mirrorSteps.flatMap((step) => step.fields.map((f) => f.id)),
    [mirrorSteps],
  );
  const copiedCount = allMirrorFieldIds.filter((id) => copiedIds[id]).length;
  const progressPercent =
    allMirrorFieldIds.length > 0
      ? Math.round((copiedCount / allMirrorFieldIds.length) * 100)
      : 0;

  const handleCopyMirrorField = async (fieldId: string, rawValue: string) => {
    await copyTextSafe(rawValue);
    setCopiedIds((prev) => ({ ...prev, [fieldId]: true }));
    setLastCopiedId(fieldId);
    setTimeout(() => {
      setLastCopiedId((cur) => (cur === fieldId ? null : cur));
    }, 1400);
  };

  const handleProcessPrefillText = (text: string, fileName: string) => {
    setMergeError(null);
    const merged = mergeTaxCalcIntoItdPrefill(text, fileName, state, result);
    if (!merged.ok) {
      setMergeResult(null);
      setMergeError(merged.error);
      return;
    }
    setMergeResult(merged);
  };

  const handlePrefillFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleProcessPrefillText(String(reader.result ?? ''), file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadSamplePrefill = () => {
    const sampleJson = createSampleOfficialItdPrefillJson(state.profile.entityType);
    handleProcessPrefillText(sampleJson, 'ITD_Official_Prefill_AY2027_28_Sample.json');
  };

  const handleCopySignedPayload = async () => {
    const jsonText = JSON.stringify(v52Payload, null, 2);
    await copyTextSafe(jsonText);
    // Scoped same-origin postMessage broadcast for installed Chrome/Edge MV3 companion extension
    if (typeof window !== 'undefined' && typeof window.postMessage === 'function') {
      window.postMessage(v52Payload, window.location.origin);
    }
    setBridgeFeedback(
      `v${EXTENSION_VERSION} payload copied to clipboard & synced (Checksum: ${v52Payload.signature.checksum}).`,
    );
  };

  const handleDownloadExtension = () => {
    downloadItdExtensionZip(v52Payload, undefined, getCurrentLearnedSchemaStore());
    setBridgeFeedback(
      `Downloaded taxcalc-itd-autopilot-v${EXTENSION_VERSION}.zip with live ${v52Payload.itrType} payload — unzip and reload via chrome://extensions -> Load Unpacked.`,
    );
  };

  const filteredRules = useMemo(() => {
    if (!mergeResult) return [];
    if (ruleFilter === 'all') return mergeResult.rules;
    return mergeResult.rules.filter((r) => r.status === ruleFilter);
  }, [mergeResult, ruleFilter]);

  const winKey = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;

  return (
    <div className="space-y-5 max-w-full overflow-x-hidden">
      {/* Zero-Click Tab Sync Payload Bridge for TAX CALC. Companion Extension v5.0.3 */}
      <script
        type="application/json"
        id="tax-calc-live-bridge-payload"
        dangerouslySetInnerHTML={{ __html: safeLiveBridgeJson }}
      />
      {/* Module Hero Header */}
      <div className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="micro-label text-[10px] text-[var(--accent)]">
              ZERO-SERVER ITD FILING COMMAND CENTER · TY 2026–27 (AY 2027–28)
            </div>
            <h2 className="mt-1 font-display text-[20px] font-extrabold tracking-tight text-[var(--text-primary)]">
              ITD Portal Filing Co-Pilot
            </h2>
            <p className="mt-1 max-w-[68ch] text-[13px] text-[var(--text-secondary)]">
              File directly on <span className="font-semibold text-[var(--text-primary)]">eportal.incometax.gov.in</span>{' '}
              with 1-click comma-free integer copy, surgical Prefill-JSON merging with 25 statutory rules,
              or the local Manifest V3 Chrome/Edge Autofill Extension.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 tabular-nums">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">TARGET FORM</div>
              <div className="font-display text-[13px] font-extrabold text-[var(--accent)]">
                {result.itr.form}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 tabular-nums">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">WINNING REGIME</div>
              <div className="font-display text-[13px] font-extrabold text-[var(--text-primary)]">
                {winKey === 'old' ? 'OLD REGIME' : 'NEW REGIME'}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 tabular-nums">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">
                {win.netTaxPayable > 0 ? 'NET PAYABLE' : 'REFUND / NIL'}
              </div>
              <div className="font-display text-[13px] font-extrabold text-[var(--text-primary)]">
                {formatINR(Math.abs(win.netTaxPayable))}
              </div>
            </div>
          </div>
        </div>

        {/* 4-Mode Segmented Switcher */}
        <div
          role="tablist"
          aria-label="Filing Co-Pilot Modes"
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-4"
        >
          {(
            [
              {
                id: 'mirror',
                label: '1. Online ITD Mirror',
                sub: '5-Step 1-Click Raw Copy',
                icon: Layers,
              },
              {
                id: 'merger',
                label: '2. Prefill Merger',
                sub: '25-Rule Pre-Validator',
                icon: FileJson,
              },
              {
                id: 'extension',
                label: '3. Chrome Extension',
                sub: 'MV3 ZIP + Signed Bridge',
                icon: Puzzle,
              },
              {
                id: 'sandbox',
                label: '4. Autofill Sandbox',
                sub: 'Live Mock ITD Portal',
                icon: FlaskConical,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(tab.id)}
                className={`flex items-center gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/50 hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`}
                  strokeWidth={1.75}
                />
                <div className="min-w-0">
                  <div className="font-display text-[11px] font-bold tracking-wide uppercase truncate">
                    {tab.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">{tab.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Pre-Filing Readiness & Draft JSON Integrity Strip (visible across all modes) */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {liveReadiness.actionNeededCount === 0 && draftIntegrity.ok ? (
              <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-[var(--success)]" strokeWidth={1.85} />
            ) : (
              <AlertTriangle
                className="h-4.5 w-4.5 shrink-0 text-[var(--warning)]"
                strokeWidth={1.85}
              />
            )}
            <div className="min-w-0">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">
                LIVE PRE-FILING CHECK &amp; {targetFormKey} JSON INTEGRITY
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] tabular-nums">
                <span className="font-semibold text-[var(--success)]">
                  {liveReadiness.passedCount} Passed
                </span>
                <span
                  className={`font-semibold ${
                    liveReadiness.actionNeededCount > 0
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {liveReadiness.actionNeededCount} Action Needed
                </span>
                <span
                  className={`font-semibold ${
                    draftIntegrity.ok ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                  }`}
                >
                  JSON {draftIntegrity.passedCount}/{draftIntegrity.checks.length}{' '}
                  {draftIntegrity.ok ? 'Balanced' : 'Mismatch'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                downloadJsonFile(
                  `TAX_CALC_Draft_${targetFormKey}_AY2027_28.json`,
                  draftJson,
                )
              }
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              DRAFT JSON
            </button>
            <button
              type="button"
              aria-expanded={showReadinessDrawer}
              onClick={() => setShowReadinessDrawer((prev) => !prev)}
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/45 bg-[var(--accent-soft)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--accent)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
            >
              {showReadinessDrawer ? (
                <>
                  HIDE CHECKS
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                </>
              ) : (
                <>
                  VIEW CHECKS
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                </>
              )}
            </button>
          </div>
        </div>

        {showReadinessDrawer && (
          <div className="border-t border-[var(--border)] bg-[var(--bg-canvas)] px-4 py-3.5 space-y-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Actionable Statutory Reminders */}
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="micro-label text-[9.5px] text-[var(--text-secondary)] whitespace-nowrap">
                    STATUTORY CHECKS
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('merger')}
                    className="font-display text-[9.5px] font-bold tracking-wider text-[var(--accent)] uppercase hover:underline whitespace-nowrap shrink-0"
                  >
                    FULL AUDIT →
                  </button>
                </div>

                {actionableRules.length === 0 && liveReadiness.extraAlerts.length === 0 ? (
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-[var(--success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>No state-level statutory blockers detected. Verify PAN/IFSC/TAN in Mode 2.</span>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {liveReadiness.extraAlerts.map((alert) => (
                      <li
                        key={alert.id}
                        className="rounded border border-[var(--warning)]/40 bg-[var(--warning-soft)]/50 px-2.5 py-2 text-[11.5px]"
                      >
                        <div className="font-semibold text-[var(--text-primary)]">
                          {alert.title}{' '}
                          <span className="text-[10px] font-bold text-[var(--warning)] uppercase">
                            · {alert.sectionRef}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[var(--text-secondary)]">{alert.message}</div>
                      </li>
                    ))}
                    {actionableRules.map((rule) => (
                      <li
                        key={rule.id}
                        className="rounded border border-[var(--warning)]/40 bg-[var(--warning-soft)]/50 px-2.5 py-2 text-[11.5px]"
                      >
                        <div className="font-semibold text-[var(--text-primary)]">
                          #{String(rule.ruleNumber).padStart(2, '0')} {rule.title}
                        </div>
                        <div className="mt-0.5 text-[var(--text-secondary)]">{rule.message}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Draft JSON Arithmetic Integrity Checks */}
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3">
                <div className="micro-label text-[9.5px] text-[var(--text-secondary)] mb-2">
                  {targetFormKey} DRAFT JSON SUM-BALANCE CHECKS
                </div>
                <ul className="space-y-2">
                  {draftIntegrity.checks.map((chk) => (
                    <li
                      key={chk.id}
                      className="flex items-start gap-2 text-[11.5px]"
                    >
                      {chk.ok ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" strokeWidth={2} />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" strokeWidth={2} />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)]">{chk.label}</div>
                        <div className="text-[var(--text-secondary)]">{chk.detail}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Not-applicable checks and identity/bank rules (PAN, IFSC, TAN, BSR — {liveReadiness.naCount}{' '}
              total) are skipped here. Load an official ITD Prefill <span className="font-mono">.json</span> in Mode 2 to run the full 25-rule audit.
            </p>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* MODE 1: SIDE-BY-SIDE ONLINE ITD SCREEN MIRROR                      */}
      {/* ================================================================= */}
      {mode === 'mirror' && (
        <div className="space-y-4">
          {/* Progress Header */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                  E-FILING PROGRESS TRACKER
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span className="font-display text-[18px] font-extrabold text-[var(--accent)] tabular-nums">
                    {progressPercent}% Filed
                  </span>
                  <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                    ({copiedCount} of {allMirrorFieldIds.length} active portal boxes copied)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <a
                  href="https://eportal.incometax.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  OPEN ITD PORTAL
                </a>
                <button
                  type="button"
                  onClick={() => setCopiedIds({})}
                  className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] uppercase hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  RESET PROGRESS
                </button>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* 5 Exact ITD Portal Steps */}
          {mirrorSteps.map((step, stepIdx) => {
            const stepCopied = step.fields.filter((f) => copiedIds[f.id]).length;
            const stepDone = stepCopied === step.fields.length && step.fields.length > 0;
            const show10IeaQuickEdit =
              targetFormKey === 'ITR3' ||
              targetFormKey === 'ITR4' ||
              state.business.grossReceipts44ADA > 0 ||
              state.business.digitalReceipts44AD > 0 ||
              state.business.cashReceipts44AD > 0 ||
              state.business.fnoNetPnl !== 0 ||
              state.business.intradayNetPnl !== 0 ||
              state.business.regularBooksNetProfit !== 0;
            const safeForm10IEA: NonNullable<TaxInputState['profile']['form10IEA']> = {
              filedEarlierAY: state.profile.form10IEA?.filedEarlierAY ?? 'N',
              earlierAY: state.profile.form10IEA?.earlierAY ?? '',
              earlierAckNo: state.profile.form10IEA?.earlierAckNo ?? '',
              filedCurrAY: state.profile.form10IEA?.filedCurrAY ?? 'N',
              currAYDate: state.profile.form10IEA?.currAYDate ?? '',
              currAYAckNo: state.profile.form10IEA?.currAYAckNo ?? '',
            };
            return (
              <section
                key={step.id}
                className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-4 py-3">
                  <div>
                    <div className="font-display text-[12.5px] font-extrabold text-[var(--text-primary)]">
                      {step.title}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">{step.portalPath}</div>
                  </div>
                  <span
                    className={`rounded px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase tabular-nums ${
                      stepDone
                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border)]'
                    }`}
                  >
                    {stepDone ? 'STEP COMPLETE' : `${stepCopied}/${step.fields.length} COPIED`}
                  </span>
                </div>

                {stepIdx === 0 && onUpdateProfile && (
                  <div className="border-b border-[var(--border)] bg-[var(--bg-canvas)]/70 px-4 py-3">
                    <div className="micro-label text-[10px] text-[var(--accent)] mb-2">
                      Portal Personal &amp; 10-IEA Quick-Edit Bar
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="copilot-employer-cat" className="text-[11.5px] font-medium text-[var(--text-primary)]">
                          Nature of Employment
                        </label>
                        <select
                          id="copilot-employer-cat"
                          value={state.profile.employerCategory ?? 'Others'}
                          disabled={state.profile.entityType === 'huf'}
                          onChange={(e) => onUpdateProfile({ employerCategory: e.target.value })}
                          className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
                        >
                          {EMPLOYER_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      {show10IeaQuickEdit && (
                        <>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="copilot-10iea-earlier" className="text-[11.5px] font-medium text-[var(--text-primary)]">
                              10-IEA (Earlier AY)
                            </label>
                            <select
                              id="copilot-10iea-earlier"
                              value={safeForm10IEA.filedEarlierAY}
                              onChange={(e) =>
                                onUpdateProfile({
                                  form10IEA: {
                                    ...safeForm10IEA,
                                    filedEarlierAY: e.target.value === 'Y' ? 'Y' : 'N',
                                  },
                                })
                              }
                              className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                            >
                              <option value="N">No</option>
                              <option value="Y">Yes</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="copilot-10iea-curr" className="text-[11.5px] font-medium text-[var(--text-primary)]">
                              10-IEA (Current AY)
                            </label>
                            <select
                              id="copilot-10iea-curr"
                              value={safeForm10IEA.filedCurrAY}
                              onChange={(e) =>
                                onUpdateProfile({
                                  form10IEA: {
                                    ...safeForm10IEA,
                                    filedCurrAY: e.target.value === 'Y' ? 'Y' : 'N',
                                  },
                                })
                              }
                              className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                            >
                              <option value="N">No</option>
                              <option value="Y">Yes</option>
                            </select>
                          </div>
                          {safeForm10IEA.filedCurrAY === 'Y' && (
                            <>
                              <div className="flex flex-col gap-1">
                                <label htmlFor="copilot-10iea-date" className="text-[11.5px] font-medium text-[var(--text-primary)]">
                                  10-IEA Filing Date
                                </label>
                                <input
                                  id="copilot-10iea-date"
                                  type="text"
                                  placeholder="15-Jul-2026"
                                  value={safeForm10IEA.currAYDate}
                                  onChange={(e) =>
                                    onUpdateProfile({
                                      form10IEA: {
                                        ...safeForm10IEA,
                                        currAYDate: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label htmlFor="copilot-10iea-ack" className="text-[11.5px] font-medium text-[var(--text-primary)]">
                                  10-IEA Ack No.
                                </label>
                                <input
                                  id="copilot-10iea-ack"
                                  type="text"
                                  placeholder="123456789012345"
                                  value={safeForm10IEA.currAYAckNo}
                                  onChange={(e) =>
                                    onUpdateProfile({
                                      form10IEA: {
                                        ...safeForm10IEA,
                                        currAYAckNo: e.target.value,
                                      },
                                    })
                                  }
                                  className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                />
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="divide-y divide-[var(--border)]">
                  {step.fields.map((field) => {
                    const isDone = Boolean(copiedIds[field.id]);
                    const justCopied = lastCopiedId === field.id;
                    return (
                      <div
                        key={field.id}
                        className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors ${
                          isDone ? 'bg-[var(--success-soft)]/35' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-display text-[9.5px] font-bold tracking-wider text-[var(--accent)] uppercase">
                              {field.sectionTag}
                            </span>
                            <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                              {field.itdLabel}
                            </span>
                          </div>
                          {field.helperNote && (
                            <p className="mt-1 text-[11.5px] text-[var(--text-secondary)]">
                              {field.helperNote}
                            </p>
                          )}
                        </div>

                        <div className="flex w-full sm:w-auto items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-left sm:text-right tabular-nums">
                            <div className="font-display text-[14px] font-extrabold text-[var(--text-primary)]">
                              {field.displayValue}
                            </div>
                            {field.isNumeric && (
                              <div className="text-[10.5px] text-[var(--text-secondary)]">
                                Raw: {field.rawValue}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => void handleCopyMirrorField(field.id, field.rawValue)}
                            className={`inline-flex min-h-[42px] min-w-[144px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border px-3 py-2 font-display text-[10px] font-bold tracking-wider leading-none uppercase whitespace-nowrap transition-colors ${
                              isDone
                                ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                                : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                            }`}
                          >
                            {isDone ? (
                              <>
                                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                                {justCopied ? 'COPIED!' : 'COPIED / DONE'}
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                                {field.isNumeric ? 'COPY RAW INTEGER' : 'COPY VALUE'}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: OFFICIAL PREFILL-JSON MERGER & 25-RULE PRE-VALIDATOR      */}
      {/* ================================================================= */}
      {mode === 'merger' && (
        <div className="space-y-4">
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
              <div className="min-w-0">
                <div className="micro-label text-[10px] text-[var(--accent)]">
                  SURGICAL PREFILL MERGER · PRESERVES PERSONAL, BANK &amp; TAN ARRAYS
                </div>
                <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
                  Drop Official ITD Portal Prefill JSON
                </h3>
                <p className="mt-1 max-w-[66ch] text-[12.5px] text-[var(--text-secondary)]">
                  Download your pre-filled JSON from e-Filing Portal → Offline Utility, then merge
                  TAX CALC.&apos;s winning regime and schedules into it locally while running all 25 statutory
                  pre-validation rules.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handlePrefillFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--accent-contrast)] uppercase hover:opacity-90 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  LOAD PREFILL .JSON
                </button>
                <button
                  type="button"
                  onClick={handleLoadSamplePrefill}
                  className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
                >
                  <FileCheck2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  LOAD SAMPLE PREFILL
                </button>
              </div>
            </div>

            {mergeError && (
              <div className="mt-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] p-3 text-[12.5px] font-medium text-[var(--warning)]">
                <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>{mergeError}</span>
              </div>
            )}
          </div>

          {mergeResult && (
            <>
              {/* Preserved vs Merged Summary + Export CTA */}
              <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[var(--border)] pb-4">
                  <div className="min-w-0">
                    <div className="micro-label text-[10px] text-[var(--success)]">
                      MERGE READY · {mergeResult.targetItrForm} · {mergeResult.fileName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[12.5px] tabular-nums">
                      <span className="font-semibold text-[var(--success)]">
                        {mergeResult.passedCount} Passed
                      </span>
                      <span className="font-semibold text-[var(--warning)]">
                        {mergeResult.actionNeededCount} Action Needed
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {mergeResult.naCount} N/A (25 Rules Total)
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      downloadJsonFile(
                        `TAX_CALC_Merged_${mergeResult.targetItrForm}_AY2027_28.json`,
                        mergeResult.mergedJson,
                      )
                    }
                    className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--accent-contrast)] uppercase hover:opacity-90 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    DOWNLOAD MERGED ITD JSON
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="micro-label text-[10px] text-[var(--success)]">
                      PRESERVED UNTOUCHED FROM PORTAL PREFILL
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {mergeResult.preservedSections.map((sec) => (
                        <span
                          key={sec}
                          className="rounded border border-[var(--success)]/35 bg-[var(--success-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--success)]"
                        >
                          {sec}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="micro-label text-[10px] text-[var(--accent)]">
                      SURGICALLY MERGED FROM TAX CALC.
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {mergeResult.mergedSections.map((sec) => (
                        <span
                          key={sec}
                          className="rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent)]"
                        >
                          {sec}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* 25-Rule Statutory Pre-Validator Table */}
              <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
                <div className="mb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div>
                    <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                      INCOME-TAX ACT 2025 &amp; CBDT SCHEMA AUDIT
                    </div>
                    <h4 className="font-display text-[14px] font-extrabold text-[var(--text-primary)]">
                      25-Rule Statutory Pre-Validation Check
                    </h4>
                  </div>

                  <div
                    role="group"
                    aria-label="Validation rule filter"
                    className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
                  >
                    {(
                      [
                        { id: 'all', label: `ALL (${mergeResult.rules.length})` },
                        { id: 'action-needed', label: `ACTION (${mergeResult.actionNeededCount})` },
                        { id: 'passed', label: `PASSED (${mergeResult.passedCount})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRuleFilter(f.id)}
                        className={`inline-flex min-h-[38px] items-center justify-center rounded px-2.5 font-display text-[10px] font-bold tracking-wider leading-none text-center uppercase whitespace-nowrap transition-colors ${
                          ruleFilter === f.id
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-[var(--border)]">
                  {filteredRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="flex flex-wrap items-start justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-[10.5px] font-extrabold text-[var(--text-secondary)] tabular-nums">
                            #{String(rule.ruleNumber).padStart(2, '0')}
                          </span>
                          <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                            {rule.title}
                          </span>
                          <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                            {rule.sectionRef}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                          {rule.message}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-display text-[9.5px] font-bold tracking-wider uppercase ${
                          rule.status === 'passed'
                            ? 'bg-[var(--success-soft)] text-[var(--success)]'
                            : rule.status === 'action-needed'
                              ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {rule.status === 'passed'
                          ? 'PASSED'
                          : rule.status === 'action-needed'
                            ? 'ACTION NEEDED'
                            : 'N/A'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 3: CHROME / EDGE COMPANION EXTENSION BRIDGE & PACKAGER       */}
      {/* ================================================================= */}
      {mode === 'extension' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Card A: Signed Payload Bridge */}
            <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              <div>
                <div className="micro-label text-[10px] text-[var(--accent)]">
                  STEP 1 · CHECKSUMMED BRIDGE BUNDLE
                </div>
                <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
                  Copy Signed Autofill Payload
                </h3>
                <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                  Copies the checksum-verified <code className="font-semibold">TAX_CALC_ITD_BRIDGE_V1</code>{' '}
                  bundle to your clipboard and broadcasts locally via origin-scoped{' '}
                  <code className="font-semibold">window.postMessage</code> for instant zero-paste sync.
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 text-[11.5px] tabular-nums">
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">PROFILE</div>
                    <div className="font-bold text-[var(--text-primary)]">{signedPayload.profileName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">ACTIVE SCHEDULES</div>
                    <div className="font-bold text-[var(--accent)]">
                      {signedPayload.activeScheduleCount} Schedules
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">OPT OUT NEW REGIME</div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {signedPayload.optingOutNewRegime}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-secondary)]">INTEGRITY CHECKSUM</div>
                    <div className="font-mono text-[11px] font-bold text-[var(--success)]">
                      {signedPayload.checksum}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleCopySignedPayload()}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2.5 font-display text-[11px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase hover:opacity-90"
              >
                <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} />
                COPY SIGNED AUTOFILL PAYLOAD
              </button>
            </div>

            {/* Card B: Download Manifest V3 Extension ZIP (collapsed helper on mobile/standalone PWA) */}
            <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
              {/* Mobile/Tablet Collapsed Helper (<1024px) */}
              <details className="lg:hidden">
                <summary className="cursor-pointer list-none font-display text-[12px] font-bold tracking-wider text-[var(--accent)] uppercase min-h-[40px] flex items-center justify-between gap-2">
                  <span>Desktop Companion Extension v{EXTENSION_VERSION} (.ZIP)</span>
                  <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Tap to expand</span>
                </summary>
                <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3">
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Chrome/Edge Manifest V3 extensions require a desktop browser. On mobile, use{' '}
                    <strong className="text-[var(--text-primary)]">Mode 1 (1-Click Raw Copy)</strong> or{' '}
                    <strong className="text-[var(--text-primary)]">Mode 2 (Prefill Merger)</strong> directly.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadExtension}
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2.5 font-display text-[11px] font-bold tracking-wider text-[var(--accent)] uppercase"
                  >
                    <Download className="h-4 w-4" strokeWidth={1.75} />
                    DOWNLOAD EXTENSION (.ZIP)
                  </button>
                </div>
              </details>

              {/* Desktop Full Card (lg+) */}
              <div className="hidden lg:flex lg:flex-col lg:justify-between lg:h-full">
                <div>
                  <div className="micro-label text-[10px] text-[var(--accent)]">
                    STEP 2 · MANIFEST V3 EXTENSION v{EXTENSION_VERSION}
                  </div>
                  <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
                    Download Chrome / Edge Extension (.ZIP)
                  </h3>
                  <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                    Hands-free Auto-Pilot v{EXTENSION_VERSION} with Live DOM Introspection for{' '}
                    <strong className="text-[var(--text-primary)]">ITR-1/2/3/4</strong>, MAIN-world iframe SYNC TAB,
                    strict schedule &amp; field-type writing, two-step Save/Confirm orchestration,
                    and zero URL-tampering session kill-switch.
                  </p>

                  <ol className="mt-3 space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 text-[12px] text-[var(--text-primary)]">
                    <li>
                      <strong>1.</strong> Unzip <span className="font-mono text-[11px]">TAX_CALC_ITD_Autofill_Extension_MV3.zip</span>.
                    </li>
                    <li>
                      <strong>2.</strong> Open <span className="font-mono text-[11px]">chrome://extensions</span> (or{' '}
                      <span className="font-mono text-[11px]">edge://extensions</span>) &amp; enable{' '}
                      <strong>Developer mode</strong>.
                    </li>
                    <li>
                      <strong>3.</strong> Click <strong>Load unpacked</strong> &amp; select the extracted folder.
                    </li>
                  </ol>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadExtension}
                  className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2.5 font-display text-[11px] font-bold tracking-wider text-[var(--accent)] uppercase hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
                >
                  <Download className="h-4 w-4" strokeWidth={1.75} />
                  DOWNLOAD CHROME / EDGE EXTENSION (.ZIP)
                </button>
              </div>
            </div>
          </div>

          {bridgeFeedback && (
            <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--success)]/45 bg-[var(--success-soft)] px-4 py-3 text-[12.5px] font-semibold text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{bridgeFeedback}</span>
            </div>
          )}

          {/* Pre-Launch Portal Checklist for Safe Live Auto-Pilot */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
            <div className="micro-label text-[10px] text-[var(--text-secondary)]">
              PRE-LAUNCH PORTAL CHECKLIST (LIVE ITD AUTO-PILOT V{EXTENSION_VERSION})
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-3 text-[12px]">
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <div className="font-display text-[10.5px] font-extrabold text-[var(--accent)] uppercase">
                  1. Start Screen
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">
                  Log in on <span className="font-semibold text-[var(--text-primary)]">eportal.incometax.gov.in</span>,
                  open your draft {result.itr.form}, and stop on <strong className="text-[var(--text-primary)]">Return Summary</strong> before launching Auto-Pilot.
                </p>
              </div>
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <div className="font-display text-[10.5px] font-extrabold text-[var(--accent)] uppercase">
                  2. Regime Check
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">
                  {signedPayload.optingOutNewRegime === 'Yes' ? (
                    <>
                      Opting into <strong className="text-[var(--text-primary)]">Old Regime</strong>.
                      If Business/F&amp;O applies, file <strong className="text-[var(--text-primary)]">Form 10-IEA</strong> first so the acknowledgement number is ready.
                    </>
                  ) : (
                    <>
                      Filing under default <strong className="text-[var(--text-primary)]">New Regime</strong> (no Form 10-IEA required). Confirm Auto-Pilot reads{' '}
                      <span className="font-mono text-[11px]">{signedPayload.checksum}</span>.
                    </>
                  )}
                </p>
              </div>
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <div className="font-display text-[10.5px] font-extrabold text-[var(--accent)] uppercase">
                  3. Safe Session Loop
                </div>
                <p className="mt-1 text-[var(--text-secondary)]">
                  Keep the ITD tab active while Auto-Pilot clicks SPA tiles. It never mutates URL hashes and halts immediately if the portal session expires.
                </p>
              </div>
            </div>
          </div>

          {/* Direct Launch Banner to Test Autofill Sandbox */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center gap-3 min-w-0">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
              <div className="min-w-0">
                <div className="font-display text-[13px] font-bold text-[var(--text-primary)]">
                  Verify Autofill Accuracy Before Opening the Live Portal
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">
                  Test payload mapping, Sec 10(13A) dropdown selection, readback verification,
                  and one-click Undo directly on our in-app Mock ITD Portal Sandbox.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMode('sandbox')}
              className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--accent-contrast)] uppercase hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <FlaskConical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              OPEN AUTOFILL SANDBOX
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SANDBOX VIEW: LIVE MOCK ITD PORTAL AUTOFILL SANDBOX               */}
      {/* ================================================================= */}
      {mode === 'sandbox' && <MockItdPortalSandbox payload={signedPayload} />}
    </div>
  );
}
