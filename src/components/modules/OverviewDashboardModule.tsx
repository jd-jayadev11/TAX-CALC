import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  Briefcase,
  CheckCircle2,
  Compass,
  GitCompareArrows,
  Globe2,
  Layers,
  Printer,
  Send,
  Trash2,
  TrendingUp,
  UploadCloud,
  Users,
} from 'lucide-react';
import { NavTabId, TaxComparisonResult, TaxInputState, WhatIfScenario } from '../../engine/types';
import {
  buildWhatIfScenario,
  computeCflLedgerSummary,
  computeEffectiveRateCurve,
  computeGlobalAssetsSummary,
  computeReconciliationReport,
} from '../../engine/stage6Engine';
import { formatINR, formatINRCompact } from '../../utils/formatters';
import { TaxCurvesChart } from '../charts/TaxCurvesChart';
import { EMPLOYER_CATEGORY_OPTIONS } from '../../engine/itdPortalOptions';

interface OverviewDashboardModuleProps {
  profileName: string;
  profileCount: number;
  state: TaxInputState;
  result: TaxComparisonResult;
  advisoryCount: number;
  onNavigateTab: (tab: NavTabId) => void;
  onSaveScenario: (scenario: WhatIfScenario) => void;
  onDeleteScenario: (id: string) => void;
  onPrintFamilyPacket: () => void;
  onUpdateProfile?: (patch: Partial<TaxInputState['profile']>) => void;
  isReadOnlySandbox?: boolean;
}

export function OverviewDashboardModule({
  profileName,
  profileCount,
  state,
  result,
  advisoryCount,
  onNavigateTab,
  onSaveScenario,
  onDeleteScenario,
  onPrintFamilyPacket,
  onUpdateProfile,
  isReadOnlySandbox = false,
}: OverviewDashboardModuleProps) {
  const [scenarioName, setScenarioName] = useState('');
  const [showCurve, setShowCurve] = useState(true);

  const win = result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
  const globalSummary = useMemo(() => computeGlobalAssetsSummary(state, result), [state, result]);
  const cflSummary = useMemo(() => computeCflLedgerSummary(state), [state]);
  const reconReport = useMemo(() => computeReconciliationReport(state, result), [state, result]);
  const curve = useMemo(() => computeEffectiveRateCurve(state, result), [state, result]);

  const savedScenarios = state.savedScenarios ?? [];
  const effectivePayableAfterDtaa = Math.max(
    0,
    win.totalTaxLiability - globalSummary.totalDtaaCreditEligibleInr,
  );
  const netDueOrRefund = effectivePayableAfterDtaa - win.totalTaxesPaid;
  const hasIncome = win.grossTotalIncome > 0;
  const monthlyNetTakeHome = Math.round(
    Math.max(0, win.grossTotalIncome - effectivePayableAfterDtaa) / 12,
  );
  const prepaidCoveragePct =
    effectivePayableAfterDtaa > 0
      ? Math.min(999, Math.round((win.totalTaxesPaid / effectivePayableAfterDtaa) * 100))
      : win.totalTaxesPaid > 0
        ? 100
        : 0;
  const entityLabel = state.profile.entityType === 'huf' ? 'HUF' : 'INDIVIDUAL';
  const residentLabel = state.profile.residentialStatus === 'nri' ? 'NRI' : 'RESIDENT';
  const shortFormCode = result.itr.form.split(' ')[0];

  const quickStartSteps = [
    {
      id: 'import',
      label: 'Import Data',
      detail: hasIncome ? 'Data loaded' : 'PDF / AIS / CSV',
      done: hasIncome || reconReport.readySourcesCount > 0,
      tab: 'import' as NavTabId,
      icon: UploadCloud,
    },
    {
      id: 'heads',
      label: 'Review Heads',
      detail: `GTI ${formatINRCompact(win.grossTotalIncome)}`,
      done: hasIncome,
      tab: 'salary' as NavTabId,
      icon: Briefcase,
    },
    {
      id: 'recon',
      label: 'Reconcile AIS',
      detail:
        reconReport.mismatchCount > 0
          ? `${reconReport.mismatchCount} mismatch(es)`
          : `${reconReport.matchedCount} matched`,
      done: reconReport.readySourcesCount > 0 && reconReport.mismatchCount === 0,
      tab: 'reconciliation' as NavTabId,
      icon: GitCompareArrows,
    },
    {
      id: 'global',
      label: 'Global & CFL',
      detail: globalSummary.scheduleAlRequired
        ? 'AL Required'
        : globalSummary.scheduleFaRequired
          ? 'FA Active'
          : cflSummary.totalEligibleRemaining > 0
            ? `${formatINRCompact(cflSummary.totalEligibleRemaining)} CFL`
            : 'Ready',
      done: globalSummary.scheduleFaRequired || globalSummary.scheduleAlRequired || cflSummary.rows.length > 0,
      tab: 'global-assets' as NavTabId,
      icon: Globe2,
    },
    {
      id: 'file',
      label: 'File & Packet',
      detail: result.itr.form.split(' ')[0],
      done: false,
      tab: 'filing-copilot' as NavTabId,
      icon: Send,
    },
  ];

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (savedScenarios.length >= 3) return;
    const defaultLabel =
      savedScenarios.length === 0
        ? 'Baseline Plan'
        : savedScenarios.length === 1
          ? 'With Deductions'
          : 'Optimized Case';
    onSaveScenario(buildWhatIfScenario(scenarioName || defaultLabel, result));
    setScenarioName('');
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Executive Header */}
      <div className="flex flex-col gap-1.5 border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[10px] text-[var(--accent)]">
          {entityLabel} · {residentLabel} · FORM {shortFormCode} · {profileName.toUpperCase()} · LOCAL VAULT
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Tax Command Overview
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Real-time regime verdict, global compliance alerts, reconciliation status, and What-If planning in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrintFamilyPacket}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)] transition-colors whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              Family Packet
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('filing-copilot')}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              Launch Co-Pilot
            </button>
          </div>
        </div>
      </div>

      {/* Compact ITD Portal Filing Profile (Employer Category & ITR-4 Form 10-IEA) */}
      {onUpdateProfile && (
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
            ITD Portal Personal Information · AY 2026–27
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="profile-employer-cat" className="text-[12px] font-medium text-[var(--text-primary)]">
                Nature of Employment
              </label>
              <select
                id="profile-employer-cat"
                value={state.profile.employerCategory ?? 'Others'}
                onChange={(e) => onUpdateProfile({ employerCategory: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              >
                {EMPLOYER_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            {shortFormCode === 'ITR-4' && (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="profile-10iea-earlier" className="text-[12px] font-medium text-[var(--text-primary)]">
                    Form 10-IEA (Earlier AY)
                  </label>
                  <select
                    id="profile-10iea-earlier"
                    value={state.profile.form10IEA?.filedEarlierAY ?? 'N'}
                    onChange={(e) =>
                      onUpdateProfile({
                        form10IEA: {
                          filedEarlierAY: e.target.value === 'Y' ? 'Y' : 'N',
                          earlierAY: state.profile.form10IEA?.earlierAY ?? '',
                          earlierAckNo: state.profile.form10IEA?.earlierAckNo ?? '',
                          filedCurrAY: state.profile.form10IEA?.filedCurrAY ?? 'N',
                          currAYDate: state.profile.form10IEA?.currAYDate ?? '',
                          currAYAckNo: state.profile.form10IEA?.currAYAckNo ?? '',
                        },
                      })
                    }
                    className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <option value="N">No</option>
                    <option value="Y">Yes</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="profile-10iea-curr" className="text-[12px] font-medium text-[var(--text-primary)]">
                    Form 10-IEA (Current AY)
                  </label>
                  <select
                    id="profile-10iea-curr"
                    value={state.profile.form10IEA?.filedCurrAY ?? 'N'}
                    onChange={(e) =>
                      onUpdateProfile({
                        form10IEA: {
                          filedEarlierAY: state.profile.form10IEA?.filedEarlierAY ?? 'N',
                          earlierAY: state.profile.form10IEA?.earlierAY ?? '',
                          earlierAckNo: state.profile.form10IEA?.earlierAckNo ?? '',
                          filedCurrAY: e.target.value === 'Y' ? 'Y' : 'N',
                          currAYDate: state.profile.form10IEA?.currAYDate ?? '',
                          currAYAckNo: state.profile.form10IEA?.currAYAckNo ?? '',
                        },
                      })
                    }
                    className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]"
                  >
                    <option value="N">No</option>
                    <option value="Y">Yes</option>
                  </select>
                </div>
                {state.profile.form10IEA?.filedCurrAY === 'Y' && (
                  <>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="profile-10iea-date" className="text-[12px] font-medium text-[var(--text-primary)]">
                        10-IEA Filing Date (DD-MMM-YYYY)
                      </label>
                      <input
                        id="profile-10iea-date"
                        type="text"
                        placeholder="15-Jul-2026"
                        value={state.profile.form10IEA?.currAYDate ?? ''}
                        onChange={(e) =>
                          onUpdateProfile({
                            form10IEA: {
                              ...state.profile.form10IEA!,
                              currAYDate: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--text-primary)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="profile-10iea-ack" className="text-[12px] font-medium text-[var(--text-primary)]">
                        10-IEA Acknowledgement No.
                      </label>
                      <input
                        id="profile-10iea-ack"
                        type="text"
                        placeholder="123456789012345"
                        value={state.profile.form10IEA?.currAYAckNo ?? ''}
                        onChange={(e) =>
                          onUpdateProfile({
                            form10IEA: {
                              ...state.profile.form10IEA!,
                              currAYAckNo: e.target.value,
                            },
                          })
                        }
                        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs tabular-nums text-[var(--text-primary)]"
                      />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        {(() => {
          const full = formatINR(effectivePayableAfterDtaa);
          const isExtreme = Math.abs(effectivePayableAfterDtaa) >= 1_00_00_00_000;
          const display = isExtreme ? formatINRCompact(effectivePayableAfterDtaa) : full;
          const sizeClass = !isExtreme && full.length >= 13 ? 'text-[15px] sm:text-[17px] leading-snug' : 'text-[18px] sm:text-[22px]';
          return (
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:p-4 flex flex-col justify-between">
              <div className="micro-label min-h-[26px] flex items-center text-[10px] text-[var(--text-secondary)]">
                Recommended Tax ({result.recommendedRegime === 'old' ? 'Old' : 'New'})
              </div>
              <div
                title={full}
                className={`mt-1 min-w-0 font-display font-extrabold text-[var(--text-primary)] tabular-nums whitespace-nowrap truncate ${sizeClass}`}
              >
                {display}
              </div>
              <div className="mt-1 text-[11px] sm:text-[11.5px] text-[var(--text-secondary)] tabular-nums truncate">
                {globalSummary.totalDtaaCreditEligibleInr > 0
                  ? `After ${formatINR(globalSummary.totalDtaaCreditEligibleInr)} DTAA FTC`
                  : `On GTI ${formatINRCompact(win.grossTotalIncome)}`}
              </div>
            </div>
          );
        })()}

        <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:p-4 flex flex-col justify-between">
          <div className="micro-label min-h-[26px] flex items-center text-[10px] text-[var(--text-secondary)]">
            Effective Tax Rate
          </div>
          <div className="mt-1 min-w-0 font-display text-[18px] sm:text-[22px] font-extrabold text-[var(--text-primary)] tabular-nums whitespace-nowrap truncate">
            {win.grossTotalIncome > 0
              ? `${((effectivePayableAfterDtaa / win.grossTotalIncome) * 100).toFixed(2)}%`
              : '0.00%'}
          </div>
          <div
            title={`Monthly Net Take-Home ${formatINR(monthlyNetTakeHome)}/mo`}
            className="mt-1 text-[11px] sm:text-[11.5px] text-[var(--text-secondary)] tabular-nums truncate"
          >
            Take-home{' '}
            {Math.abs(monthlyNetTakeHome) >= 1_00_00_00_000
              ? formatINRCompact(monthlyNetTakeHome)
              : formatINR(monthlyNetTakeHome)}
            /mo
          </div>
        </div>

        {(() => {
          const full = formatINR(result.taxSavings);
          const isExtreme = Math.abs(result.taxSavings) >= 1_00_00_00_000;
          const display = isExtreme ? formatINRCompact(result.taxSavings) : full;
          const sizeClass = !isExtreme && full.length >= 13 ? 'text-[15px] sm:text-[17px] leading-snug' : 'text-[18px] sm:text-[22px]';
          return (
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 sm:p-4 flex flex-col justify-between">
              <div className="micro-label min-h-[26px] flex items-center text-[10px] text-[var(--accent)]">
                Best Regime Savings
              </div>
              <div
                title={full}
                className={`mt-1 min-w-0 font-display font-extrabold text-[var(--accent)] tabular-nums whitespace-nowrap truncate ${sizeClass}`}
              >
                {display}
              </div>
              <div className="mt-1 text-[11px] sm:text-[11.5px] font-semibold text-[var(--text-primary)] truncate">
                {result.recommendedRegime === 'equal'
                  ? 'Both regimes equal'
                  : result.recommendedRegime === 'old'
                    ? 'Old Regime wins'
                    : 'New Regime wins'}
              </div>
            </div>
          );
        })()}

        {(() => {
          const absVal = Math.abs(netDueOrRefund);
          const full = formatINR(absVal);
          const isExtreme = absVal >= 1_00_00_00_000;
          const display = isExtreme ? formatINRCompact(absVal) : full;
          const sizeClass = !isExtreme && full.length >= 13 ? 'text-[15px] sm:text-[17px] leading-snug' : 'text-[18px] sm:text-[22px]';
          return (
            <div className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 sm:p-4 flex flex-col justify-between">
              <div className="micro-label min-h-[26px] flex items-center text-[10px] text-[var(--text-secondary)]">
                {netDueOrRefund < 0 ? 'Expected Refund' : 'Net Payable'}
              </div>
              <div
                title={full}
                className={`mt-1 min-w-0 font-display font-extrabold tabular-nums whitespace-nowrap truncate ${sizeClass} ${
                  netDueOrRefund < 0
                    ? 'text-[var(--success)]'
                    : netDueOrRefund > 0
                      ? 'text-[var(--warning)]'
                      : 'text-[var(--text-primary)]'
                }`}
              >
                {display}
              </div>
              <div className="mt-1 text-[11px] sm:text-[11.5px] text-[var(--text-secondary)] tabular-nums truncate">
                Prepaid {prepaidCoveragePct}% ({formatINRCompact(win.totalTaxesPaid)})
              </div>
            </div>
          );
        })()}
      </div>

      {/* Guided Quick-Start Workflow Strip */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="micro-label text-[10px] text-[var(--text-secondary)]">
            Guided Filing Workflow · 5 Steps
          </span>
          <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums">
            {quickStartSteps.filter((s) => s.done).length}/5 Ready
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {(() => {
            const nextActionIdx = quickStartSteps.findIndex((s) => !s.done);
            return quickStartSteps.map((step, idx) => {
              const Icon = step.icon;
              const isNext = idx === nextActionIdx;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => onNavigateTab(step.tab)}
                  className={`group flex flex-col justify-between gap-2 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                    isNext
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)]'
                      : step.done
                        ? 'border-[var(--success)]/35 bg-[var(--bg-canvas)] hover:border-[var(--success)]'
                        : 'border-[var(--border)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded border ${
                        step.done
                          ? 'border-[var(--success)]/40 bg-[var(--success-soft)]'
                          : isNext
                            ? 'border-[var(--accent)]/40 bg-[var(--bg-surface)]'
                            : 'border-[var(--border)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${step.done ? 'text-[var(--success)]' : 'text-[var(--accent)]'}`}
                        strokeWidth={1.75}
                      />
                    </span>
                    {step.done ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--success)]" strokeWidth={2} />
                    ) : isNext ? (
                      <span className="inline-flex items-center gap-0.5 font-display text-[9.5px] font-extrabold tracking-wider text-[var(--accent)] uppercase">
                        0{idx + 1}
                        <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
                      </span>
                    ) : (
                      <span className="font-display text-[10px] font-bold text-[var(--text-secondary)]">
                        0{idx + 1}
                      </span>
                    )}
                  </div>
                  <div>
                    <div
                      className={`font-display text-[11px] font-bold ${
                        isNext ? 'text-[var(--accent)]' : 'text-[var(--text-primary)] group-hover:text-[var(--accent)]'
                      }`}
                    >
                      {step.label}
                    </div>
                    <div className="mt-0.5 text-[10.5px] text-[var(--text-secondary)] truncate tabular-nums">
                      {step.detail}
                    </div>
                  </div>
                </button>
              );
            });
          })()}
        </div>
      </div>

      {/* Compliance Alerts Row (only shown when triggered) */}
      {(globalSummary.scheduleAlRequired ||
        globalSummary.scheduleFaRequired ||
        reconReport.mismatchCount > 0 ||
        cflSummary.totalExpiringThisYear > 0) && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {globalSummary.scheduleAlRequired && (
            <button
              type="button"
              onClick={() => onNavigateTab('global-assets')}
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-3 text-left"
            >
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
              <div className="text-[12px]">
                <div className="font-display text-[10.5px] font-bold text-[var(--warning)] uppercase">
                  Schedule AL Mandatory (&gt;₹1 Cr Income)
                </div>
                <p className="text-[var(--text-primary)]">
                  Declare domestic assets &amp; liabilities in Global &amp; CFL before generating your return.
                </p>
              </div>
            </button>
          )}
          {reconReport.mismatchCount > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('reconciliation')}
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--danger)]/40 bg-[var(--danger-soft)] p-3 text-left"
            >
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[var(--danger)]" strokeWidth={1.75} />
              <div className="text-[12px]">
                <div className="font-display text-[10.5px] font-bold text-[var(--danger)] uppercase">
                  {reconReport.mismatchCount} AIS / Form 16 Mismatch(es)
                </div>
                <p className="text-[var(--text-primary)]">
                  Resolve variances before filing to avoid automated Sec 143(1) adjustments.
                </p>
              </div>
            </button>
          )}
          {globalSummary.scheduleFaRequired && (
            <button
              type="button"
              onClick={() => onNavigateTab('global-assets')}
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-left"
            >
              <Globe2 className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
              <div className="text-[12px]">
                <div className="font-display text-[10.5px] font-bold text-[var(--accent)] uppercase">
                  Schedule FA Active · DTAA FTC {formatINR(globalSummary.totalDtaaCreditEligibleInr)}
                </div>
                <p className="text-[var(--text-primary)]">
                  Foreign assets/RSUs require ITR-2/3 disclosure{globalSummary.form67Required ? ' and Form 67 filing.' : '.'}
                </p>
              </div>
            </button>
          )}
          {cflSummary.totalExpiringThisYear > 0 && (
            <button
              type="button"
              onClick={() => onNavigateTab('global-assets')}
              className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-3 text-left"
            >
              <Layers className="h-4 w-4 mt-0.5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
              <div className="text-[12px]">
                <div className="font-display text-[10.5px] font-bold text-[var(--warning)] uppercase">
                  CFL Loss Expiring This Year
                </div>
                <p className="text-[var(--text-primary)]">
                  {formatINR(cflSummary.totalExpiringThisYear)} in carried-forward loss expires after AY 2027–28.
                </p>
              </div>
            </button>
          )}
        </div>
      )}

      {/* Interactive Rate Curve Section */}
      <div className="space-y-2">
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={() => setShowCurve((v) => !v)}
            className="text-[11px] font-display font-bold tracking-wider text-[var(--text-secondary)] uppercase hover:text-[var(--accent)] transition-colors"
          >
            {showCurve ? 'Hide Rate Curve' : 'Show Rate Curve'}
          </button>
        </div>
        {showCurve && (
          <TaxCurvesChart curve={curve} recommendedRegime={result.recommendedRegime} />
        )}
      </div>

      {/* What-If Scenario Snapshots (up to 3) */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3">
          <div>
            <div className="micro-label text-[10px] text-[var(--accent)]">
              WHAT-IF SCENARIO LAB · MAX 3 SNAPSHOTS
            </div>
            <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
              Side-by-Side Scenario Comparison
            </h3>
          </div>

          <form onSubmit={handleSaveSnapshot} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              placeholder={isReadOnlySandbox ? 'Read-only sandbox preview' : 'e.g. Max NPS + 80D'}
              maxLength={28}
              disabled={isReadOnlySandbox || savedScenarios.length >= 3}
              className="min-h-[38px] w-full sm:w-64 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-[12px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isReadOnlySandbox || savedScenarios.length >= 3}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
            >
              <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Save Snapshot ({savedScenarios.length}/3)
            </button>
          </form>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {/* Live Current Card */}
          {(() => {
            const full = formatINR(win.totalTaxLiability);
            const isExtreme = Math.abs(win.totalTaxLiability) >= 1_00_00_00_000;
            const display = isExtreme ? formatINRCompact(win.totalTaxLiability) : full;
            const sizeClass = !isExtreme && full.length >= 13 ? 'text-[16px] leading-snug' : 'text-[19px]';
            return (
              <div className="min-w-0 overflow-hidden rounded-[var(--radius-control)] border-2 border-[var(--accent)] bg-[var(--accent-soft)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[10.5px] font-extrabold tracking-wider text-[var(--accent)] uppercase">
                    Live Current
                  </span>
                  <span className="font-display text-[9.5px] font-bold text-[var(--text-primary)] uppercase">
                    {result.recommendedRegime === 'old' ? 'OLD' : 'NEW'}
                  </span>
                </div>
                <div
                  title={full}
                  className={`mt-2 min-w-0 font-display font-extrabold text-[var(--text-primary)] tabular-nums whitespace-nowrap truncate ${sizeClass}`}
                >
                  {display}
                </div>
                <div className="mt-1.5 space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                  <div>GTI: {formatINRCompact(win.grossTotalIncome)}</div>
                  <div>Old Ch VI-A: {formatINRCompact(result.oldRegime.totalChapter6ADeductions)}</div>
                  <div>Eff. Rate: {win.effectiveTaxRate.toFixed(2)}%</div>
                </div>
              </div>
            );
          })()}

          {savedScenarios.map((scen) => {
            const delta = win.totalTaxLiability - scen.bestTaxLiability;
            return (
              <div
                key={scen.id}
                className="flex flex-col justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-display text-[11px] font-bold text-[var(--text-primary)] truncate">
                      {scen.name}
                    </span>
                    {!isReadOnlySandbox && (
                      <button
                        type="button"
                        aria-label={`Delete scenario ${scen.name}`}
                        onClick={() => onDeleteScenario(scen.id)}
                        className="text-[var(--text-secondary)] hover:text-[var(--danger)] transition-colors shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                  <div className="mt-2 font-display text-[19px] font-extrabold text-[var(--text-primary)] tabular-nums">
                    {formatINR(scen.bestTaxLiability)}
                  </div>
                  <div className="mt-1.5 space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <div>GTI: {formatINRCompact(scen.grossTotalIncome)}</div>
                    <div>Old Ch VI-A: {formatINRCompact(scen.totalDeductionsOld)}</div>
                    <div>Eff. Rate: {scen.effectiveTaxRate.toFixed(2)}%</div>
                  </div>
                </div>
                <div
                  className={`mt-2.5 text-[11px] font-bold tabular-nums ${
                    delta < 0
                      ? 'text-[var(--success)]'
                      : delta > 0
                        ? 'text-[var(--warning)]'
                        : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {delta === 0
                    ? 'Same as Live'
                    : delta < 0
                      ? `Live saves ${formatINR(Math.abs(delta))}`
                      : `Live costs +${formatINR(delta)}`}
                </div>
              </div>
            );
          })}

          {savedScenarios.length === 0 && (
            <div className="md:col-span-1 xl:col-span-3 flex items-center justify-center rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] p-4 text-center text-[12px] text-[var(--text-secondary)]">
              Save your current inputs, tweak deductions or salary/capital gains, then save again to compare up to 3 What-If scenarios side by side.
            </div>
          )}
        </div>
      </div>

      {/* Quick-Jump Command Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            tab: 'global-assets' as NavTabId,
            title: 'Global Assets, AL & CFL',
            desc: 'Schedule FA/FSI (US RSUs + Form 67 DTAA), Schedule AL (>₹1Cr) & 8-year Loss Ledger.',
            meta: `${(state.foreignAssets ?? []).length} FA · ${cflSummary.rows.length} CFL`,
            icon: Globe2,
          },
          {
            tab: 'reconciliation' as NavTabId,
            title: 'AIS vs Form 16 Match',
            desc: 'Compare Entered Data against Form 16, AIS/TIS, and Broker statements side by side.',
            meta: reconReport.mismatchCount > 0 ? `${reconReport.mismatchCount} Alert` : `${reconReport.readySourcesCount} Source(s)`,
            icon: GitCompareArrows,
          },
          {
            tab: 'family-hub' as NavTabId,
            title: 'Family & HUF Optimizer',
            desc: `Consolidated taxes across ${profileCount} vault profile(s), splitting tips & Executive Packet.`,
            meta: `${profileCount} Profile(s)`,
            icon: Users,
          },
          {
            tab: 'capital-gains' as NavTabId,
            title: 'Capital Gains & Harvesting',
            desc: 'Sec 82/54, 86/54F, 85/54EC exemption studio and ₹1.25L 112A harvest meter.',
            meta: formatINRCompact(result.headBadges.capitalGains),
            icon: TrendingUp,
          },
          {
            tab: 'advisory' as NavTabId,
            title: 'Smart CA Advisory',
            desc: 'Deterministic rupee-impact recommendations tailored to your active profile.',
            meta: `${advisoryCount} Active Tip(s)`,
            icon: Compass,
          },
          {
            tab: 'import' as NavTabId,
            title: 'Zero-AI Import Hub',
            desc: 'Drop Form 16 PDF, Broker XLSX/CSV, AIS JSON, or Prefill ITR JSON locally.',
            meta: '100% Local',
            icon: UploadCloud,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.tab}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className="group flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 text-left transition-colors hover:border-[var(--accent)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Icon className="h-4.5 w-4.5 text-[var(--accent)]" strokeWidth={1.75} />
                  <span className="font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase tabular-nums">
                    {card.meta}
                  </span>
                </div>
                <div className="mt-2.5 font-display text-[13px] font-extrabold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                  {card.title}
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                  {card.desc}
                </p>
              </div>
              <div className="mt-3 inline-flex items-center gap-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
                Open Module
                <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" strokeWidth={2} />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
