import React from 'react';
import { OtherSourcesInput, TaxComparisonResult } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';

interface OtherSourcesModuleProps {
  otherSources: OtherSourcesInput;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<OtherSourcesInput>) => void;
}

export function OtherSourcesModule({
  otherSources,
  result,
  onUpdate,
}: OtherSourcesModuleProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">OTHER INCOME</div>
        <h1 className="fluid-h1 mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)]">
          Interest, Dividends &amp; Other Income
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Savings/FD interest, dividends, family pension, gifts above ₹50K, and lottery/gaming winnings.
        </p>
      </div>

      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Interest, Dividends & Family Pension
          </h2>
        </div>

        <div className="auto-grid-fields-2">
          <RupeeInput
            id="os-savings"
            label="Savings Bank Account Interest"
            sectionTag="80TTA / 80TTB"
            hint="Auto-eligible for 80TTA (₹10K) or Senior 80TTB (₹50K) in Old Regime"
            value={otherSources.savingsInterest}
            onChange={(v) => onUpdate({ savingsInterest: v })}
          />
          <RupeeInput
            id="os-fd"
            label="FD, RD, Corporate Bond & Debenture Interest"
            sectionTag="SLAB RATE"
            hint="Resident seniors (60+) get 80TTB up to ₹50K in Old Regime"
            value={otherSources.fdRdBondInterest}
            onChange={(v) => onUpdate({ fdRdBondInterest: v })}
          />
          <RupeeInput
            id="os-it-refund-int"
            label="Interest from Income Tax Refund (Sec 244A)"
            sectionTag="SCHEDULE OS"
            hint={`Total Interest: ${formatINR((otherSources.savingsInterest ?? 0) + (otherSources.fdRdBondInterest ?? 0) + (otherSources.itRefundInterest ?? 0))}`}
            value={otherSources.itRefundInterest ?? 0}
            onChange={(v) => onUpdate({ itRefundInterest: v })}
          />
          <RupeeInput
            id="os-dividends"
            label="Dividends from Shares & Mutual Funds"
            sectionTag="MAX 15% SURCHARGE"
            hint="Taxed at slab rate; surcharge capped at 15% even above ₹2Cr"
            value={otherSources.dividends}
            onChange={(v) => onUpdate({ dividends: v })}
          />
          <RupeeInput
            id="os-fampension"
            label="Family Pension Received (Gross)"
            sectionTag="SEC 57(iia)"
            hint={`Auto deduction: ${formatINR(result.newRegime.familyPensionDeduction)} (New, max ₹25K) · ${formatINR(result.oldRegime.familyPensionDeduction)} (Old, max ₹15K)`}
            value={otherSources.familyPension}
            onChange={(v) => onUpdate({ familyPension: v })}
          />
          <RupeeInput
            id="os-gifts"
            label="Taxable Gifts (> ₹50,000 Aggregate)"
            sectionTag="SEC 56(2)(x)"
            hint="Non-relative cash/property gifts exceeding ₹50,000 in the year"
            value={otherSources.taxableGifts}
            onChange={(v) => onUpdate({ taxableGifts: v })}
          />
          <div className="border-t border-[var(--border)] pt-4 sm:col-span-2">
            <RupeeInput
              id="os-lottery"
              label="Lottery, Online Gaming & Horse Race Winnings"
              sectionTag="SEC 115BB / BBJ · 30%"
              hint="Flat 30% tax · No Basic Exemption shift · No Sec 156 (87A) rebate"
              value={otherSources.lotteryAndGaming}
              onChange={(v) => onUpdate({ lotteryAndGaming: v })}
            />
          </div>
        </div>

        {/* Quarterly Dividend Breakup (Schedule OS / Advance Tax Q1–Q5) */}
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">
              Dividend Split by Quarter (For Advance Tax)
            </span>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
              Sum:{' '}
              {formatINR(
                (otherSources.dividendsQuarterly?.q1 ?? 0) +
                  (otherSources.dividendsQuarterly?.q2 ?? 0) +
                  (otherSources.dividendsQuarterly?.q3 ?? 0) +
                  (otherSources.dividendsQuarterly?.q4 ?? 0) +
                  (otherSources.dividendsQuarterly?.q5 ?? 0),
              )}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {(
              [
                { key: 'q1', label: 'Q1 (Upto 15 Jun)' },
                { key: 'q2', label: 'Q2 (16 Jun–15 Sep)' },
                { key: 'q3', label: 'Q3 (16 Sep–15 Dec)' },
                { key: 'q4', label: 'Q4 (16 Dec–15 Mar)' },
                { key: 'q5', label: 'Q5 (16–31 Mar)' },
              ] as const
            ).map((q) => {
              const cur = otherSources.dividendsQuarterly ?? { q1: 0, q2: 0, q3: 0, q4: 0, q5: 0 };
              return (
                <div key={q.key} className="flex flex-col gap-1">
                  <label htmlFor={`os-div-${q.key}`} className="text-[11px] font-medium text-[var(--text-secondary)]">
                    {q.label}
                  </label>
                  <input
                    id={`os-div-${q.key}`}
                    type="number"
                    min={0}
                    value={cur[q.key]}
                    onChange={(e) => {
                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                      onUpdate({ dividendsQuarterly: { ...cur, [q.key]: val } });
                    }}
                    className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
          Computed Net Other Sources
        </div>
        <div className="auto-grid-kpi-4">
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Normal Taxable (New)</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.newRegime.otherSourcesNormalNet)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Normal Taxable (Old)</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.oldRegime.otherSourcesNormalNet)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Lottery / Gaming</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.newRegime.lotteryIncome)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Flat 30% Lottery Tax</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums text-[var(--warning)]">
              {formatINR(result.newRegime.specialBreakdown.lotteryTax)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
