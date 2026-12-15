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
        <div className="micro-label text-[var(--accent)]">HEAD 05 · SEC 56–59 (IT ACT 2025)</div>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Income from Other Sources
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Interest, dividends (15% surcharge cap), family pension auto-deduction, taxable gifts, and flat-30% lottery/online gaming winnings.
        </p>
      </div>

      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Interest, Dividends & Family Pension
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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
          <RupeeInput
            id="os-lottery"
            label="Lottery, Online Gaming & Horse Race Winnings"
            sectionTag="SEC 115BB / BBJ · 30%"
            hint="Flat 30% tax · No Basic Exemption shift · No Sec 156 (87A) rebate"
            value={otherSources.lotteryAndGaming}
            onChange={(v) => onUpdate({ lotteryAndGaming: v })}
          />
        </div>
      </section>

      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
          Computed Net Other Sources
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <div className="text-xs text-[var(--text-secondary)]">Normal Taxable (New)</div>
            <div className="mt-1 font-display text-base font-bold tabular-nums">
              {formatINR(result.newRegime.otherSourcesNormalNet)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-secondary)]">Normal Taxable (Old)</div>
            <div className="mt-1 font-display text-base font-bold tabular-nums">
              {formatINR(result.oldRegime.otherSourcesNormalNet)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-secondary)]">Lottery / Gaming</div>
            <div className="mt-1 font-display text-base font-bold tabular-nums">
              {formatINR(result.newRegime.lotteryIncome)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-secondary)]">Flat 30% Lottery Tax</div>
            <div className="mt-1 font-display text-base font-bold tabular-nums text-[var(--warning)]">
              {formatINR(result.newRegime.specialBreakdown.lotteryTax)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
