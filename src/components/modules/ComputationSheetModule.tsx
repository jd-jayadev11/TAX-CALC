import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardCopy,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import { AdvanceTaxSimulationResult } from '../../engine/advanceTaxEngine';
import { generateAuditChecklist } from '../../engine/checklistEngine';
import { computeReconciliationReport } from '../../engine/stage6Engine';
import { TaxComparisonResult, TaxInputState } from '../../engine/types';
import {
  buildDraftItrJson,
  buildSchedule112AAndAdvanceTaxCsv,
  downloadTextFile,
  formatShortItrLabel,
  resolveItrFormKey,
} from '../../exporters/itrExporter';
import { formatINR, formatPercent } from '../../utils/formatters';
import { printDocument } from '../../utils/printDocument';

interface ComputationSheetModuleProps {
  profileName: string;
  state: TaxInputState;
  result: TaxComparisonResult;
  advanceTaxResult: AdvanceTaxSimulationResult;
  checklistDone: Record<string, boolean>;
  onToggleChecklistItem: (itemId: string) => void;
  isReadOnlySandbox?: boolean;
}

export function ComputationSheetModule({
  profileName,
  state,
  result,
  advanceTaxResult,
  checklistDone,
  onToggleChecklistItem,
  isReadOnlySandbox = false,
}: ComputationSheetModuleProps) {
  const { newRegime: n, oldRegime: o, itr } = result;
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [copiedCaNotes, setCopiedCaNotes] = useState(false);

  const checklistItems = useMemo(
    () => generateAuditChecklist(state, result),
    [state, result],
  );
  const reconReport = useMemo(
    () => computeReconciliationReport(state, result),
    [state, result],
  );
  const sourceNotes = useMemo(() => {
    const recon = state.reconciliation ?? {};
    const list: string[] = [];
    if (recon.form16) {
      list.push(
        `Form 16: ${recon.form16.sourceLabel}${recon.form16.deductorTan ? ` (TAN ${recon.form16.deductorTan})` : ''}`,
      );
      if (recon.form16.caNotes) list.push(...recon.form16.caNotes);
    }
    if (recon.broker) {
      list.push(
        `Broker P&L: ${recon.broker.sourceLabel}${recon.broker.parsedTradeCount ? ` · ${recon.broker.parsedTradeCount} trade(s)` : ''}`,
      );
      if (recon.broker.caNotes) list.push(...recon.broker.caNotes);
    }
    if (recon.ais) {
      list.push(`AIS / TIS: ${recon.ais.sourceLabel}`);
      if (recon.ais.caNotes) list.push(...recon.ais.caNotes);
    }
    for (const row of reconReport.rows.filter((r) => r.status === 'mismatch')) {
      list.push(`Variance — ${row.label} (${row.sectionTag}): max diff ${formatINR(row.maxDiff)}`);
    }
    return list;
  }, [reconReport.rows, state.reconciliation]);

  const handleCopyCaPack = async () => {
    const lines = [
      `TAX CALC. — CA HANDOFF SUMMARY (${profileName}) · TY 2026–27 / AY 2027–28`,
      `Recommended Form: ${itr.form} | Best Regime: ${result.recommendedRegime.toUpperCase()}`,
      `GTI: New ${formatINR(n.grossTotalIncome)} / Old ${formatINR(o.grossTotalIncome)}`,
      `Total Tax Liability: New ${formatINR(n.totalTaxLiability)} / Old ${formatINR(o.totalTaxLiability)}`,
      `Net Payable / (Refund): New ${formatINR(n.netTaxPayable)} / Old ${formatINR(o.netTaxPayable)}`,
      `Reconciliation: ${reconReport.readySourcesCount}/3 sources · ${reconReport.mismatchCount} mismatch(es)`,
    ];
    if (sourceNotes.length > 0) {
      lines.push('', 'Filing & Reconciliation Notes:');
      for (const note of sourceNotes) lines.push(`- ${note}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedCaNotes(true);
      window.setTimeout(() => setCopiedCaNotes(false), 2500);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const checkedCount = useMemo(
    () => checklistItems.filter((item) => Boolean(checklistDone[item.id])).length,
    [checklistItems, checklistDone],
  );
  const readinessPct =
    checklistItems.length > 0 ? Math.round((checkedCount / checklistItems.length) * 100) : 100;

  const formKey = resolveItrFormKey(itr.form);
  const shortForm = formatShortItrLabel(formKey);
  const slugProfile =
    profileName
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'Profile';

  const handleExportDraftItrJson = () => {
    const payload = buildDraftItrJson(state, result, profileName);
    const filename = `TAX_CALC_Draft_${formKey}_${slugProfile}_TY2026_27.json`;
    downloadTextFile(filename, JSON.stringify(payload, null, 2), 'application/json');
    setExportNotice(`Exported ${filename}`);
    window.setTimeout(() => setExportNotice(null), 3500);
  };

  const handleExport112ACsv = () => {
    const csv = buildSchedule112AAndAdvanceTaxCsv(state, result, advanceTaxResult);
    const filename = `TAX_CALC_Schedule112A_AdvTax_${slugProfile}_TY2026_27.csv`;
    downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
    setExportNotice(`Exported ${filename}`);
    window.setTimeout(() => setExportNotice(null), 3500);
  };

  const handlePrintComputation = () => {
    printDocument(
      'computation-sheet-print-root',
      `TAX CALC. — Computation Sheet (${profileName}) TY 2026–27`,
      'computation',
    );
  };

  const statusLabel =
    state.profile.entityType === 'huf'
      ? `HUF (${state.profile.residentialStatus === 'resident' ? 'Resident' : 'NRI'})`
      : state.profile.residentialStatus === 'resident'
        ? 'Resident Individual'
        : 'Non-Resident (NRI)';
  const ageLabel =
    state.profile.entityType === 'huf'
      ? 'HUF Standard Slab (<60)'
      : state.profile.ageBracket === '80plus'
        ? 'Super Senior (80+ yrs)'
        : state.profile.ageBracket === '60to79'
          ? 'Senior Citizen (60–79 yrs)'
          : 'Below 60 yrs';

  const summaryRows: Array<{
    label: string;
    sub?: string;
    newVal: number;
    oldVal: number;
    bold?: boolean;
    highlight?: boolean;
    isNegativeDisplay?: boolean;
  }> = [
    { label: 'Gross Salary', newVal: n.grossSalary, oldVal: o.grossSalary },
    {
      label: 'Less: Salary Exemptions (HRA / LTA)',
      newVal: -n.salaryExemptions,
      oldVal: -o.salaryExemptions,
    },
    {
      label: 'Less: Standard Deduction & Professional Tax',
      newVal: -(n.standardDeduction + n.professionalTaxDeduction),
      oldVal: -(o.standardDeduction + o.professionalTaxDeduction),
    },
    { label: '1. Net Income from Salary', newVal: n.netSalary, oldVal: o.netSalary, bold: true },
    { label: '2. Income / (Loss) from House Property', newVal: n.housePropertyNet, oldVal: o.housePropertyNet },
    { label: '3. Profits & Gains of Business / Profession / F&O', newVal: n.businessTotalNet, oldVal: o.businessTotalNet },
    {
      label: '4. Capital Gains (Slab + Special + Crypto VDA)',
      newVal: n.capitalGainsTotalNet,
      oldVal: o.capitalGainsTotalNet,
    },
    {
      label: '5. Income from Other Sources (incl. Lottery)',
      newVal: n.otherSourcesTotalNet,
      oldVal: o.otherSourcesTotalNet,
    },
    {
      label: 'Gross Total Income (GTI)',
      newVal: n.grossTotalIncome,
      oldVal: o.grossTotalIncome,
      bold: true,
    },
    {
      label: 'Less: Chapter VI-A Deductions (IT Act 2025)',
      newVal: -n.totalChapter6ADeductions,
      oldVal: -o.totalChapter6ADeductions,
    },
    {
      label: 'Total Taxable Income (Rounded u/s 288A)',
      sub: `Normal: ${formatINR(n.normalTaxableIncome)} (New) · ${formatINR(o.normalTaxableIncome)} (Old)`,
      newVal: n.totalTaxableIncome,
      oldVal: o.totalTaxableIncome,
      bold: true,
      highlight: true,
    },
    { label: 'Tax on Normal Slab Income', newVal: n.normalSlabTax, oldVal: o.normalSlabTax },
    {
      label: 'Tax on Special-Rate Income (111A / 112A / 112 / 115BBH / 115BB)',
      newVal: n.specialBreakdown.totalSpecialTax,
      oldVal: o.specialBreakdown.totalSpecialTax,
    },
    {
      label: 'Less: Rebate u/s 156 (87A)',
      newVal: -n.rebate87A,
      oldVal: -o.rebate87A,
    },
    {
      label: 'Less: Marginal Relief u/s 156 (87A)',
      newVal: -n.marginalRelief87A,
      oldVal: -o.marginalRelief87A,
    },
    {
      label: 'Tax After Rebate & Relief',
      newVal: n.taxAfterRebate,
      oldVal: o.taxAfterRebate,
      bold: true,
    },
    {
      label: 'Add: Surcharge (Net of Marginal Relief)',
      sub:
        n.surchargeRateNormal > 0 || o.surchargeRateNormal > 0
          ? `Normal rate: ${n.surchargeRateNormal}% (New) / ${o.surchargeRateNormal}% (Old) · CG & Dividend capped at 15%`
          : undefined,
      newVal: n.surcharge,
      oldVal: o.surcharge,
    },
    {
      label: 'Add: Health & Education Cess @ 4%',
      newVal: n.healthEducationCess,
      oldVal: o.healthEducationCess,
    },
    {
      label: 'Total Tax Liability (Rounded u/s 288B)',
      newVal: n.totalTaxLiability,
      oldVal: o.totalTaxLiability,
      bold: true,
      highlight: true,
    },
    {
      label: 'Less: Taxes Already Paid (TDS / TCS / Advance Tax)',
      newVal: -n.totalTaxesPaid,
      oldVal: -o.totalTaxesPaid,
    },
    {
      label: 'Net Tax Payable / (Refund Due)',
      newVal: n.netTaxPayable,
      oldVal: o.netTaxPayable,
      bold: true,
    },
  ];

  const hasAnyCarryForward =
    n.losses.housePropertyLossCarryForward > 0 ||
    o.losses.housePropertyLossCarryForward > 0 ||
    n.losses.fnoLossCarryForward > 0 ||
    n.losses.intradaySpeculativeLossCarryForward > 0 ||
    n.losses.stclCarryForward > 0 ||
    n.losses.ltclCarryForward > 0;

  return (
    <div id="computation-sheet-print-root" className="print-container flex flex-col gap-6">
      {/* Print-only Formal Header */}
      <div className="hidden print-only border-b border-black pb-3 mb-2">
        <div className="flex items-baseline justify-between">
          <div className="font-display text-xl font-extrabold">TAX CALC.</div>
          <div className="text-xs font-semibold">
            COMPUTATION OF TOTAL INCOME · TAX YEAR 2026–27 (IT ACT, 2025)
          </div>
        </div>
        <div className="mt-1 text-xs">
          Assessee: {profileName} · Status: {statusLabel} · {ageLabel} · Recommended Form: {itr.form}
        </div>
      </div>

      {/* Screen Header */}
      <div className="no-print flex flex-col gap-2.5 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="micro-label text-[var(--accent)]">SCHEDULE · TY 2026–27 · IT ACT 2025</div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Complete Tax Computation Sheet
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {profileName} · {statusLabel} · {ageLabel} · Side-by-side New vs Old Regime schedule.
          </p>
        </div>

        <button
          type="button"
          onClick={handlePrintComputation}
          className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold leading-none text-[var(--accent-contrast)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Printer className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          Print Computation
        </button>
      </div>

      {/* Screen-Only Outbound Official ITD ITR JSON & Schedule 112A CSV Export Bridge */}
      <section className="no-print theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="micro-label text-[10px] text-[var(--accent)]">
              OUTBOUND OFFICIAL ITD BRIDGE · 100% LOCAL EXPORT
            </div>
            <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Download structured draft schedules mapped to ITD Offline Utility keys (<code className="font-mono text-[11px]">ScheduleS</code>, <code className="font-mono text-[11px]">ScheduleCGFor23</code>, <code className="font-mono text-[11px]">Schedule112A</code>, <code className="font-mono text-[11px]">PartB-TTI</code>) for CA review.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
            <button
              type="button"
              onClick={handleExportDraftItrJson}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 font-display text-[10px] font-bold uppercase tracking-wider leading-none text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors whitespace-nowrap"
            >
              <FileJson className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              Export Draft {shortForm} JSON
            </button>

            <button
              type="button"
              onClick={handleExport112ACsv}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 font-display text-[10px] font-bold uppercase tracking-wider leading-none text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              112A CSV
            </button>

            <button
              type="button"
              onClick={handleCopyCaPack}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 font-display text-[10px] font-bold uppercase tracking-wider leading-none text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
            >
              {copiedCaNotes ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" strokeWidth={2} />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              )}
              {copiedCaNotes ? 'Copied' : 'Copy CA Notes'}
            </button>
          </div>
        </div>

        {exportNotice && (
          <div className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>{exportNotice}</span>
          </div>
        )}
      </section>

      {/* Recommended ITR Form Card */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent)]">
              <FileText className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                Recommended Return Form
              </div>
              <div className="mt-0.5 font-display text-xl font-extrabold text-[var(--text-primary)]">
                {itr.form}
              </div>
              <ul className="mt-2 flex flex-col gap-1">
                {itr.reasons.map((r) => (
                  <li key={r} className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 text-right">
            <div>
              <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                New Effective Rate
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                {formatPercent(n.effectiveTaxRate)}
              </div>
            </div>
            <div>
              <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                Old Effective Rate
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-[var(--text-primary)]">
                {formatPercent(o.effectiveTaxRate)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Side-by-Side Line-by-Line Schedule */}
      <section className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Part A — Statement of Total Income & Tax Liability
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)]">
                <th className="py-3 pl-5 pr-3 micro-label text-[10px] text-[var(--text-secondary)]">
                  Particulars
                </th>
                <th className="py-3 px-3 text-right micro-label text-[10px] text-[var(--text-secondary)] whitespace-nowrap">
                  New Regime (Default)
                </th>
                <th className="py-3 pl-3 pr-5 text-right micro-label text-[10px] text-[var(--text-secondary)] whitespace-nowrap">
                  Old Regime
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {summaryRows.map((row) => (
                <tr
                  key={row.label}
                  className={
                    row.highlight
                      ? 'bg-[var(--accent-soft)]/60'
                      : 'hover:bg-[var(--bg-canvas)]/60 transition-colors'
                  }
                >
                  <td className="py-2.5 pl-5 pr-3">
                    <div
                      className={
                        row.bold
                          ? 'font-semibold text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }
                    >
                      {row.label}
                    </div>
                    {row.sub && (
                      <div className="mt-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {row.sub}
                      </div>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right tabular-nums whitespace-nowrap ${
                      row.bold
                        ? 'font-display font-bold text-[var(--text-primary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatINR(row.newVal)}
                  </td>
                  <td
                    className={`py-2.5 pl-3 pr-5 text-right tabular-nums whitespace-nowrap ${
                      row.bold
                        ? 'font-display font-bold text-[var(--text-primary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {formatINR(row.oldVal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Part B: Slab-by-Slab Breakdown (Side by Side) */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {[
          { title: 'New Regime Slab Schedule', rows: n.slabBreakdown, total: n.normalSlabTax },
          { title: 'Old Regime Slab Schedule', rows: o.slabBreakdown, total: o.normalSlabTax },
        ].map((slabTable) => (
          <div
            key={slabTable.title}
            className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]"
          >
            <div className="border-b border-[var(--border)] px-4 py-3">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                {slabTable.title}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[340px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                    <th className="py-2 pl-4 pr-2 text-left font-semibold">Slab</th>
                    <th className="py-2 px-2 text-right font-semibold">Rate</th>
                    <th className="py-2 px-2 text-right font-semibold">Taxable</th>
                    <th className="py-2 pl-2 pr-4 text-right font-semibold">Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {slabTable.rows.map((r) => (
                    <tr key={r.rangeLabel}>
                      <td className="py-2 pl-4 pr-2 text-[var(--text-secondary)] whitespace-nowrap">{r.rangeLabel}</td>
                      <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{r.ratePercent}%</td>
                      <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">{formatINR(r.taxableInSlab)}</td>
                      <td className="py-2 pl-2 pr-4 text-right font-semibold tabular-nums whitespace-nowrap">
                        {formatINR(r.taxAmount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--bg-canvas)] font-bold">
                    <td colSpan={3} className="py-2.5 pl-4 pr-2 text-[var(--text-primary)]">
                      Normal Slab Tax
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right font-display tabular-nums whitespace-nowrap">
                      {formatINR(slabTable.total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      {/* Part C: Special-Rate Tax Block (only when special income exists) */}
      {(n.specialBreakdown.totalSpecialIncome > 0 || o.specialBreakdown.totalSpecialIncome > 0) && (
        <section className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Part C — Special-Rate Income Schedule
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-3 text-left font-semibold">Special Income Head</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Rate</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Tax (New)</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">Tax (Old)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                <tr>
                  <td className="py-2.5 pl-5 pr-3">Equity STCG — Sec 111A</td>
                  <td className="py-2.5 px-3 text-right">20%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.stcg111ATax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.stcg111ATax)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3">
                    Equity LTCG — Sec 112A (after ₹1.25L exemption)
                  </td>
                  <td className="py-2.5 px-3 text-right">12.5%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.ltcg112ATax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.ltcg112ATax)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3">
                    Real Estate LTCG — Sec 112 (
                    {n.specialBreakdown.realEstateComparison.chosenMethod === '20-indexed'
                      ? '20% Indexed Elected'
                      : '12.5% Unindexed'}
                    )
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {n.specialBreakdown.realEstateComparison.chosenMethod === '20-indexed'
                      ? '20%'
                      : '12.5%'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.realEstateLtcgTax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.realEstateLtcgTax)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3">Gold / Unlisted / Overseas LTCG — Sec 112</td>
                  <td className="py-2.5 px-3 text-right">12.5%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.otherLtcg112Tax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.otherLtcg112Tax)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3">Crypto / VDA Gains — Sec 115BBH</td>
                  <td className="py-2.5 px-3 text-right">30%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.cryptoTax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.cryptoTax)}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pl-5 pr-3">Lottery / Online Gaming — Sec 115BB/BBJ</td>
                  <td className="py-2.5 px-3 text-right">30%</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">
                    {formatINR(n.specialBreakdown.lotteryTax)}
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                    {formatINR(o.specialBreakdown.lotteryTax)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Part D: Loss Carry-Forward Schedule (if any) */}
      {hasAnyCarryForward && (
        <section className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
          <div className="border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Part D — Losses Carried Forward to Future Tax Years
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  <th className="py-2.5 pl-5 pr-3 text-left font-semibold">Loss Category</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Carry-Fwd Limit</th>
                  <th className="py-2.5 px-3 text-right font-semibold">New Regime</th>
                  <th className="py-2.5 pl-3 pr-5 text-right font-semibold">Old Regime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(n.losses.housePropertyLossCarryForward > 0 ||
                  o.losses.housePropertyLossCarryForward > 0) && (
                  <tr>
                    <td className="py-2.5 pl-5 pr-3">House Property Loss</td>
                    <td className="py-2.5 px-3 text-right">8 Years</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatINR(n.losses.housePropertyLossCarryForward)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                      {formatINR(o.losses.housePropertyLossCarryForward)}
                    </td>
                  </tr>
                )}
                {n.losses.fnoLossCarryForward > 0 && (
                  <tr>
                    <td className="py-2.5 pl-5 pr-3">F&O / Non-Speculative Business Loss</td>
                    <td className="py-2.5 px-3 text-right">8 Years</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatINR(n.losses.fnoLossCarryForward)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                      {formatINR(o.losses.fnoLossCarryForward)}
                    </td>
                  </tr>
                )}
                {n.losses.intradaySpeculativeLossCarryForward > 0 && (
                  <tr>
                    <td className="py-2.5 pl-5 pr-3">Intraday Speculative Loss (Isolated)</td>
                    <td className="py-2.5 px-3 text-right">4 Years</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatINR(n.losses.intradaySpeculativeLossCarryForward)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                      {formatINR(o.losses.intradaySpeculativeLossCarryForward)}
                    </td>
                  </tr>
                )}
                {n.losses.stclCarryForward > 0 && (
                  <tr>
                    <td className="py-2.5 pl-5 pr-3">Short-Term Capital Loss (STCL)</td>
                    <td className="py-2.5 px-3 text-right">8 Years</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatINR(n.losses.stclCarryForward)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                      {formatINR(o.losses.stclCarryForward)}
                    </td>
                  </tr>
                )}
                {n.losses.ltclCarryForward > 0 && (
                  <tr>
                    <td className="py-2.5 pl-5 pr-3">Long-Term Capital Loss (LTCL)</td>
                    <td className="py-2.5 px-3 text-right">8 Years</td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      {formatINR(n.losses.ltclCarryForward)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right tabular-nums">
                      {formatINR(o.losses.ltclCarryForward)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {/* Part E: Dynamic Audit-Proof Statutory Document & Compliance Checklist */}
      <section className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
        <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
            <div>
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Part E — Audit-Proof Statutory Document &amp; Filing Checklist
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Auto-generated strictly from active claims in this computation. Check off proofs as you archive them.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <div className="font-display text-xs font-extrabold tabular-nums text-[var(--text-primary)]">
                {readinessPct}% READY
              </div>
              <div className="text-[10px] font-medium tabular-nums text-[var(--text-secondary)]">
                {checkedCount} / {checklistItems.length} verified
              </div>
            </div>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${readinessPct}%`,
                  backgroundColor: readinessPct === 100 ? 'var(--success)' : 'var(--accent)',
                }}
              />
            </div>
          </div>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {checklistItems.map((item) => {
            const done = Boolean(checklistDone[item.id]);
            return (
              <label
                key={item.id}
                className={`flex items-start gap-3 px-5 py-3.5 transition-colors ${
                  isReadOnlySandbox ? 'cursor-default' : 'cursor-pointer hover:bg-[var(--bg-canvas)]/60'
                }`}
              >
                <input
                  type="checkbox"
                  checked={done}
                  disabled={isReadOnlySandbox}
                  onChange={() => onToggleChecklistItem(item.id)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)] rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[9.5px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      {item.sectionTag}
                    </span>
                    <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                      · {item.category}
                    </span>
                    {item.critical && !done && (
                      <span className="inline-flex items-center gap-1 font-display text-[9px] font-bold uppercase tracking-wider text-[var(--warning)]">
                        <ShieldAlert className="h-3 w-3" strokeWidth={1.75} />
                        STATUTORY PROOF
                      </span>
                    )}
                  </div>
                  <div
                    className={`mt-0.5 text-xs font-semibold ${
                      done
                        ? 'line-through text-[var(--text-secondary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {item.title}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {item.detail}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* Part F: Printable CA Handoff & Reconciliation Notes */}
      {sourceNotes.length > 0 && (
        <section className="theme-surface overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Part F — CA Handoff &amp; Reconciliation Notes
            </h2>
            <span className="font-display text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap">
              {reconReport.readySourcesCount}/3 Sources · {reconReport.mismatchCount} Mismatch(es)
            </span>
          </div>
          <ul className="divide-y divide-[var(--border)] px-5 py-2 text-xs text-[var(--text-secondary)]">
            {sourceNotes.map((note) => (
              <li key={note} className="py-2 leading-relaxed">
                • {note}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
