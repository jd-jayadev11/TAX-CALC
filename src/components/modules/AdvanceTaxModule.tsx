import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  AdvanceTaxChallan,
  AdvanceTaxInput,
  FivePeriodTuple,
  QuarterlyIncomeMatrix,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import {
  AdvanceTaxSimulationResult,
  STATUTORY_PERIODS,
} from '../../engine/advanceTaxEngine';
import { formatINR } from '../../utils/formatters';

interface AdvanceTaxModuleProps {
  state: TaxInputState;
  comparison: TaxComparisonResult;
  simulation: AdvanceTaxSimulationResult;
  onUpdateAdvanceTax: (patch: Partial<AdvanceTaxInput>) => void;
  onUpdateChallans: (challans: AdvanceTaxChallan[]) => void;
}

const MATRIX_ROWS: {
  key: keyof QuarterlyIncomeMatrix;
  label: string;
  sectionTag: string;
  getHeadTotal: (s: TaxInputState, c: TaxComparisonResult) => number;
}[] = [
  {
    key: 'stcg111A',
    label: 'Equity STCG (20%)',
    sectionTag: 'SEC 196 (111A)',
    getHeadTotal: (s) => Math.max(0, s.capitalGains.stcg111A),
  },
  {
    key: 'ltcg112A',
    label: 'Equity LTCG (12.5%)',
    sectionTag: 'SEC 198 (112A)',
    getHeadTotal: (s) => Math.max(0, s.capitalGains.ltcg112A),
  },
  {
    key: 'otherCg',
    label: 'Other CG (Property / Debt / VDA)',
    sectionTag: 'SEC 112 / 50AA',
    getHeadTotal: (s, c) =>
      Math.max(0, s.capitalGains.debtAndOtherStcg) +
      Math.max(0, s.capitalGains.otherLtcg112) +
      Math.max(0, c.newRegime.specialBreakdown.realEstateLtcgTaxable) +
      Math.max(0, c.newRegime.specialBreakdown.cryptoTaxable),
  },
  {
    key: 'dividends',
    label: 'Gross Dividends',
    sectionTag: 'SEC 92 (56)',
    getHeadTotal: (s) => Math.max(0, s.otherSources.dividends),
  },
  {
    key: 'casualIncome',
    label: 'Lottery / Online Gaming (30%)',
    sectionTag: 'SEC 115BB / BBJ',
    getHeadTotal: (s) => Math.max(0, s.otherSources.lotteryAndGaming),
  },
];

const SIM_DATE_PRESETS = [
  { label: 'Q1 (15 Jun)', date: '2026-06-15' },
  { label: 'Q2 (15 Sep)', date: '2026-09-15' },
  { label: 'Q3 (15 Dec)', date: '2026-12-15' },
  { label: 'Q4 (15 Mar)', date: '2027-03-15' },
  { label: 'Post-Q4 (31 Mar)', date: '2027-03-31' },
  { label: 'ITR Filing (Jul)', date: '2027-07-15' },
];

export function AdvanceTaxModule({
  state,
  comparison,
  simulation,
  onUpdateAdvanceTax,
  onUpdateChallans,
}: AdvanceTaxModuleProps) {
  const adv = state.advanceTax;

  const updateMatrixCell = (
    rowKey: keyof QuarterlyIncomeMatrix,
    periodIdx: number,
    rawVal: string,
  ) => {
    const cleaned = rawVal.replace(/[^0-9]/g, '');
    const num = cleaned ? Math.min(100_00_00_00_000, Number(cleaned)) : 0;
    const prevTuple = [...adv.quarterlyMatrix[rowKey]] as FivePeriodTuple;
    prevTuple[periodIdx] = Number.isFinite(num) ? num : 0;
    onUpdateAdvanceTax({
      quarterlyMatrix: {
        ...adv.quarterlyMatrix,
        [rowKey]: prevTuple,
      },
    });
  };

  const applyMatrixPreset = (mode: 'equal' | 'q3' | 'q4') => {
    const nextMatrix: QuarterlyIncomeMatrix = {
      stcg111A: [0, 0, 0, 0, 0],
      ltcg112A: [0, 0, 0, 0, 0],
      otherCg: [0, 0, 0, 0, 0],
      dividends: [0, 0, 0, 0, 0],
      casualIncome: [0, 0, 0, 0, 0],
    };

    for (const row of MATRIX_ROWS) {
      const total = row.getHeadTotal(state, comparison);
      if (total <= 0) continue;
      if (mode === 'equal') {
        const q = Math.floor(total / 4);
        nextMatrix[row.key] = [q, q, q, total - q * 3, 0];
      } else if (mode === 'q3') {
        nextMatrix[row.key] = [0, 0, total, 0, 0];
      } else {
        nextMatrix[row.key] = [0, 0, 0, total, 0];
      }
    }

    onUpdateAdvanceTax({ quarterlyMatrix: nextMatrix });
  };

  const handleAddChallan = (presetAmount?: number, presetDate?: string, presetNote?: string) => {
    const nextChallan: AdvanceTaxChallan = {
      id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: presetDate || adv.simulationDate || '2026-12-15',
      amount: presetAmount ?? 0,
      note: presetNote || 'Challan 280 · Minor Head 100',
    };
    onUpdateChallans([...adv.challans, nextChallan]);
  };

  const handleUpdateChallan = (id: string, patch: Partial<AdvanceTaxChallan>) => {
    onUpdateChallans(adv.challans.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleRemoveChallan = (id: string) => {
    onUpdateChallans(adv.challans.filter((c) => c.id !== id));
  };

  const nextAct = simulation.nextAction;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <div className="micro-label text-[var(--accent)]">
            SECTIONS 404–408 · SEC 424 (234B) &amp; SEC 425 (234C)
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Fluid Advance Tax &amp; Interest Simulator
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quarter-aware Capital Gains &amp; Dividends proviso, Q1/Q2 safe-harbor waivers (12% / 36%), Rule 119A rounding, and Challan 280 ledger.
          </p>
        </div>

        {/* Regime Selector for Advance Tax Simulation */}
        <div
          role="group"
          aria-label="Advance tax calculation regime"
          className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-0.5 shrink-0"
        >
          {(
            [
              { id: 'recommended', label: 'OPTIMAL' },
              { id: 'new', label: 'NEW' },
              { id: 'old', label: 'OLD' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onUpdateAdvanceTax({ regimeOverride: opt.id })}
              aria-pressed={adv.regimeOverride === opt.id}
              className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-3 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                adv.regimeOverride === opt.id
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Statutory Exemption Banners */}
      {simulation.isExempt && (
        <section className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--success)] bg-[var(--success-soft)] p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--success)]" strokeWidth={1.75} />
          <div>
            <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--success)]">
              {simulation.exemptReason === 'SENIOR_NO_BUSINESS'
                ? 'SENIOR CITIZEN EXEMPT FROM ADVANCE TAX'
                : 'ADVANCE TAX WAIVED · NET ASSESSED TAX < ₹10,000'}
            </div>
            <p className="mt-1 text-xs text-[var(--text-primary)]">
              {nextAct.message}
            </p>
          </div>
        </section>
      )}

      {/* Next Installment Action Card + Key KPIs */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--accent)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
              <span className="micro-label text-[10px] text-[var(--accent)]">
                NEXT INSTALLMENT ACTION CARD · {simulation.selectedRegime.toUpperCase()} REGIME
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-lg font-extrabold text-[var(--text-primary)]">
              {nextAct.installmentLabel}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {nextAct.message}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start sm:items-end">
            <span className="micro-label text-[10px] text-[var(--text-secondary)] whitespace-nowrap">
              Balance Needed ({nextAct.dueDateDisplay})
            </span>
            <div
              className={`mt-1 font-display text-3xl font-extrabold tabular-nums tracking-tight ${
                nextAct.balanceNeededNow === 0
                  ? 'text-[var(--success)]'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {formatINR(nextAct.balanceNeededNow)}
            </div>
            {nextAct.balanceNeededNow > 0 && !simulation.isExempt && (
              <button
                type="button"
                onClick={() =>
                  handleAddChallan(
                    nextAct.balanceNeededNow,
                    adv.simulationDate,
                    `${nextAct.installmentLabel} Settlement`,
                  )
                }
                className="mt-2 flex items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--accent-contrast)] hover:opacity-90 transition-opacity"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Record Exact Challan 280
              </button>
            )}
          </div>
        </div>

        {/* KPI Row */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-5">
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Total Tax Liability</div>
            <div className="mt-0.5 font-display text-sm font-bold tabular-nums">
              {formatINR(simulation.totalTaxLiability)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Less TDS / TCS</div>
            <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-[var(--success)]">
              −{formatINR(simulation.totalTdsTcs)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Net Assessed Tax</div>
            <div className="mt-0.5 font-display text-sm font-bold tabular-nums">
              {formatINR(simulation.assessedTaxNetOfTds)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Sec 425 (234C) Int.</div>
            <div
              className={`mt-0.5 font-display text-sm font-bold tabular-nums ${
                simulation.interest234C > 0 ? 'text-[var(--warning)]' : 'text-[var(--success)]'
              }`}
            >
              {formatINR(simulation.interest234C)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-secondary)]">Sec 424 (234B) Int.</div>
            <div
              className={`mt-0.5 font-display text-sm font-bold tabular-nums ${
                simulation.interest234B > 0 ? 'text-[var(--danger)]' : 'text-[var(--success)]'
              }`}
            >
              {formatINR(simulation.interest234B)}
            </div>
          </div>
        </div>

        {/* Simulation Date Bar & Presumptive Toggle */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="micro-label text-[10px] text-[var(--text-secondary)] mr-1">
              Simulate As-Of:
            </span>
            {SIM_DATE_PRESETS.map((preset) => (
              <button
                key={preset.date}
                type="button"
                onClick={() => onUpdateAdvanceTax({ simulationDate: preset.date })}
                className={`rounded border px-2 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
                  adv.simulationDate === preset.date
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {preset.label}
              </button>
            ))}
            <input
              type="date"
              aria-label="Simulation date"
              value={adv.simulationDate}
              onChange={(e) => onUpdateAdvanceTax({ simulationDate: e.target.value })}
              className="rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-semibold tabular-nums text-[var(--text-primary)]"
            />
          </div>

          {simulation.eligibleForPresumptiveSingleInstallment && (
            <label className="flex items-center gap-2 cursor-pointer select-none rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1.5">
              <input
                type="checkbox"
                checked={adv.usePresumptiveSingleInstallment}
                onChange={(e) =>
                  onUpdateAdvanceTax({ usePresumptiveSingleInstallment: e.target.checked })
                }
                className="h-4 w-4 accent-[var(--accent)] rounded"
              />
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Sec 44AD/44ADA Single Installment (100% by 15 Mar)
              </span>
            </label>
          )}
        </div>
      </section>

      {/* Installment Schedule Table (Q1 - Q4) */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Statutory Installment Schedule &amp; Sec 425 (234C) Interest
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Regular tax split: {formatINR(simulation.regularAssessedTax)} · Event-driven Proviso tax (CG/Dividends/Casual): {formatINR(simulation.provisoAssessedTax)}.
            </p>
          </div>
          <span className="micro-label text-[10px] text-[var(--text-secondary)]">
            1% / MONTH · RULE 119A FLOOR ₹100
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="py-2 pr-3 micro-label text-[10px]">Installment</th>
                <th className="py-2 pr-3 text-right micro-label text-[10px]">Target %</th>
                <th className="py-2 pr-3 text-right micro-label text-[10px]">Required Cum.</th>
                <th className="py-2 pr-3 text-right micro-label text-[10px]">Paid Cum.</th>
                <th className="py-2 pr-3 text-right micro-label text-[10px]">Shortfall (119A)</th>
                <th className="py-2 text-right micro-label text-[10px]">234C Interest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {simulation.installments.map((row) => (
                <tr key={row.code}>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-xs font-bold text-[var(--text-primary)]">
                        {row.code}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        {row.dueDateDisplay}
                      </span>
                    </div>
                    {row.safeHarborApplied && (
                      <div className="mt-0.5 font-display text-[9px] font-bold tracking-wider text-[var(--success)]">
                        {row.safeHarborPercent}% SAFE HARBOR WAIVER APPLIED
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums">
                    {row.targetPercent}%
                    {row.safeHarborPercent !== null && (
                      <div className="text-[10px] font-normal text-[var(--text-secondary)]">
                        min {row.safeHarborPercent}%
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums">
                    {formatINR(row.totalRequiredCumulative)}
                    {row.provisoDueCumulative > 0 && (
                      <div className="text-[10px] font-normal text-[var(--text-secondary)]">
                        incl. {formatINR(row.provisoDueCumulative)} CG/Div
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums text-[var(--success)]">
                    {formatINR(row.paidCumulative)}
                  </td>
                  <td className="py-3 pr-3 text-right font-semibold tabular-nums">
                    {row.roundedShortfall119A > 0 ? (
                      <span className="text-[var(--warning)]">
                        {formatINR(row.roundedShortfall119A)}
                      </span>
                    ) : (
                      <span className="text-[var(--text-secondary)]">₹0</span>
                    )}
                  </td>
                  <td className="py-3 text-right font-display text-sm font-bold tabular-nums">
                    {row.interest234C > 0 ? (
                      <span className="text-[var(--warning)]">
                        {formatINR(row.interest234C)}
                        <span className="ml-1 text-[10px] font-normal text-[var(--text-secondary)]">
                          ({row.monthsCharged}m)
                        </span>
                      </span>
                    ) : (
                      <span className="text-[var(--success)]">₹0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5-Period Quarter-Aware Capital Gains, Dividends & Casual Matrix */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              5-Period Capital Gains, Dividends &amp; Casual Income Matrix
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Enforces Sec 425 (234C) First Proviso: gains/dividends realized in later quarters never trigger retrospective shortfall interest on earlier installments.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyMatrixPreset('equal')}
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              Split Q1–Q4 Equally
            </button>
            <button
              type="button"
              onClick={() => applyMatrixPreset('q3')}
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              All in Q3
            </button>
            <button
              type="button"
              onClick={() => applyMatrixPreset('q4')}
              className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
            >
              All in Q4
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                <th className="py-2 pr-3 micro-label text-[10px]">Event Income Bucket</th>
                {STATUTORY_PERIODS.map((p) => (
                  <th key={p.code} className="py-2 px-1.5 text-right micro-label text-[9.5px]">
                    <div>{p.code}</div>
                    <div className="font-normal normal-case tracking-normal text-[10px]">
                      {p.dueDateDisplay.replace(' 2026', '').replace(' 2027', '')}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {MATRIX_ROWS.map((row) => {
                const tuple = adv.quarterlyMatrix[row.key];
                const headTotal = row.getHeadTotal(state, comparison);
                const allocatedSum = tuple.reduce((s, v) => s + v, 0);
                return (
                  <tr key={row.key}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-[var(--text-primary)]">{row.label}</div>
                      <div className="text-[10px] text-[var(--text-secondary)] tabular-nums">
                        {row.sectionTag} · Head Total {formatINR(headTotal)}
                        {headTotal > 0 && allocatedSum === 0 ? ' (Unallocated → Q1)' : ''}
                      </div>
                    </td>
                    {tuple.map((val, idx) => (
                      <td key={idx} className="py-2 px-1.5">
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`${row.label} ${STATUTORY_PERIODS[idx].code}`}
                          value={val === 0 ? '' : val.toLocaleString('en-IN')}
                          placeholder="0"
                          onChange={(e) => updateMatrixCell(row.key, idx, e.target.value)}
                          className="w-full min-w-[82px] rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-1.5 text-right text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Challan 280 Payment Ledger + Sec 424 (234B) Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Challan 280 Ledger */}
        <section className="lg:col-span-3 theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Challan 280 Payment Ledger
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Synced automatically with Taxes Paid → Advance &amp; Self-Assessment Tax.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAddChallan()}
              className="flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add Challan
            </button>
          </div>

          {adv.challans.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--text-secondary)]">
              No Challan 280 deposits logged yet. Click &ldquo;Add Challan&rdquo; or use the Action Card above to record a deposit.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {adv.challans.map((ch, idx) => (
                <div
                  key={ch.id}
                  className="grid grid-cols-1 gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 sm:grid-cols-12 sm:items-center"
                >
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-0.5">
                      Deposit Date
                    </label>
                    <input
                      type="date"
                      value={ch.date}
                      onChange={(e) => handleUpdateChallan(ch.id, { date: e.target.value })}
                      className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-semibold tabular-nums text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-0.5">
                      Amount (₹)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label={`Challan ${idx + 1} amount`}
                      value={ch.amount === 0 ? '' : ch.amount.toLocaleString('en-IN')}
                      placeholder="0"
                      onChange={(e) => {
                        const num = Number(e.target.value.replace(/[^0-9]/g, '')) || 0;
                        handleUpdateChallan(ch.id, { amount: num });
                      }}
                      className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-right text-xs font-semibold tabular-nums text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-semibold text-[var(--text-secondary)] mb-0.5">
                      BSR / Note
                    </label>
                    <input
                      type="text"
                      value={ch.note}
                      onChange={(e) => handleUpdateChallan(ch.id, { note: e.target.value })}
                      placeholder="Q1 / Q2..."
                      className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-4">
                    <button
                      type="button"
                      onClick={() => handleRemoveChallan(ch.id)}
                      aria-label={`Remove challan ${idx + 1}`}
                      className="rounded p-1.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
            <span className="text-[var(--text-secondary)]">Total Challan 280 Deposits</span>
            <span className="font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">
              {formatINR(simulation.totalChallansEntered)}
            </span>
          </div>
        </section>

        {/* Sec 424 (234B) 90% Threshold Panel */}
        <section className="lg:col-span-2 theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div>
            <div className="micro-label text-[10px] text-[var(--text-secondary)]">
              SEC 424 (234B) · 90% THRESHOLD TEST
            </div>
            <h2 className="mt-1 font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Default in Advance Tax
            </h2>

            <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              {simulation.met90PercentRuleFor234B ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" strokeWidth={1.75} />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" strokeWidth={1.75} />
              )}
              <div className="text-xs">
                <div className="font-semibold text-[var(--text-primary)]">
                  {simulation.met90PercentRuleFor234B
                    ? 'Protected (≥ 90% Paid by 31 Mar or Exempt)'
                    : 'Below 90% Threshold by 31 Mar 2027'}
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                  Paid by 31 Mar: <strong className="tabular-nums">{formatINR(simulation.totalPaidByMarch31)}</strong> · 90% Target:{' '}
                  <strong className="tabular-nums">
                    {formatINR(Math.round(simulation.assessedTaxNetOfTds * 0.9))}
                  </strong>
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="months-234b" className="font-medium text-[var(--text-primary)]">
                  Filing Delay Months (Apr–Filing)
                </label>
                <span className="font-display font-bold tabular-nums text-[var(--accent)]">
                  {simulation.monthsFor234B} mo ({simulation.monthsFor234B}%)
                </span>
              </div>
              <input
                id="months-234b"
                type="range"
                min={1}
                max={12}
                value={simulation.monthsFor234B}
                onChange={(e) =>
                  onUpdateAdvanceTax({ monthsAfterMarchFor234B: Number(e.target.value) })
                }
                className="mt-2 w-full accent-[var(--accent)]"
              />
              <div className="flex justify-between text-[10px] text-[var(--text-secondary)]">
                <span>Apr (1m)</span>
                <span>Jul Due Date (4m)</span>
                <span>Mar (12m)</span>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-[var(--border)] pt-4 flex flex-col gap-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">234B Shortfall (119A)</span>
              <span className="font-semibold tabular-nums">{formatINR(simulation.shortfall234B)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Sec 424 (234B) Interest</span>
              <span className="font-display font-bold tabular-nums text-[var(--danger)]">
                {formatINR(simulation.interest234B)}
              </span>
            </div>
            <div className="flex justify-between border-t border-[var(--border)] pt-2">
              <span className="font-semibold text-[var(--text-primary)]">
                Total Interest (234B + 234C)
              </span>
              <span className="font-display text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                {formatINR(simulation.totalInterestPayable)}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
