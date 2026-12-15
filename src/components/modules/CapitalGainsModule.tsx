import React from 'react';
import { Scale, ShieldAlert } from 'lucide-react';
import {
  CapitalGainsExemptionsInput,
  CapitalGainsHarvestingInput,
  CapitalGainsInput,
  ResidentialStatus,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';
import { CapitalGainsStudioSection } from './CapitalGainsStudioSection';

interface CapitalGainsModuleProps {
  state: TaxInputState;
  capitalGains: CapitalGainsInput;
  residentialStatus: ResidentialStatus;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<CapitalGainsInput>) => void;
  onUpdateRealEstate: (patch: Partial<CapitalGainsInput['realEstate']>) => void;
  onUpdateExemptions: (
    updater: (prev: CapitalGainsExemptionsInput) => CapitalGainsExemptionsInput,
  ) => void;
  onUpdateHarvesting: (patch: Partial<CapitalGainsHarvestingInput>) => void;
}

export function CapitalGainsModule({
  state,
  capitalGains,
  residentialStatus,
  result,
  onUpdate,
  onUpdateRealEstate,
  onUpdateExemptions,
  onUpdateHarvesting,
}: CapitalGainsModuleProps) {
  const sp = result.newRegime.specialBreakdown;
  const reComp = sp.realEstateComparison;
  const isResident = residentialStatus === 'resident';

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">HEAD 04 · SEC 45–55 · SPECIAL RATES</div>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Capital Gains & Virtual Digital Assets
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Listed Equity STCG @ 20% (111A), Equity LTCG @ 12.5% above ₹1.25L (112A), Real Estate grandfathering comparator, Debt MF at slab, and Crypto VDA @ flat 30%.
        </p>
      </div>

      {/* Listed Equity & Equity Mutual Funds */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Listed Equity Shares & Equity Mutual Funds
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="cg-111a"
            label="Short-Term Capital Gains (≤ 12 Months)"
            sectionTag="SEC 111A · 20%"
            hint={`Taxed @ 20% · Computed tax (New): ${formatINR(sp.stcg111ATax)}`}
            value={capitalGains.stcg111A}
            onChange={(v) => onUpdate({ stcg111A: v })}
          />
          <RupeeInput
            id="cg-112a"
            label="Long-Term Capital Gains (> 12 Months)"
            sectionTag="SEC 112A · 12.5%"
            hint={`₹1,25,000 exempt · Taxable: ${formatINR(sp.ltcg112ATaxable)} · Tax: ${formatINR(sp.ltcg112ATax)}`}
            value={capitalGains.ltcg112A}
            onChange={(v) => onUpdate({ ltcg112A: v })}
          />
        </div>
      </section>

      {/* Real Estate / Land / Building LTCG with Grandfathering */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Real Estate / Land / Building LTCG (&gt; 24 Months)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              12.5% without indexation, or lower of 12.5% vs 20% with indexation for Residents on pre-23 July 2024 assets.
            </p>
          </div>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
            Tax: {formatINR(sp.realEstateLtcgTax)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="cg-re-sale"
            label="Net Sale Consideration"
            sectionTag="SEC 112"
            hint="Sale value less transfer expenses"
            value={capitalGains.realEstate.saleConsideration}
            onChange={(v) => onUpdateRealEstate({ saleConsideration: v })}
          />
          <RupeeInput
            id="cg-re-cost"
            label="Actual Cost of Acquisition + Improvement"
            sectionTag="UNINDEXED"
            hint="Original cost without CII indexation"
            value={capitalGains.realEstate.purchaseCost}
            onChange={(v) => onUpdateRealEstate({ purchaseCost: v })}
          />
        </div>

        {/* Pre-23 July 2024 Resident Grandfathering Toggle */}
        <div className="mt-4 border-t border-[var(--border)] pt-4">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={!isResident}
              checked={isResident && capitalGains.realEstate.acquiredBeforeJuly23_2024}
              onChange={(e) =>
                onUpdateRealEstate({ acquiredBeforeJuly23_2024: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 accent-[var(--accent)] rounded"
            />
            <div>
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Acquired before 23 July 2024 (Resident Grandfathering Option)
              </span>
              <p className="text-xs text-[var(--text-secondary)]">
                {isResident
                  ? 'Enter CII Indexed Cost below—engine automatically selects the lower tax between 12.5% without indexation and 20% with indexation.'
                  : 'Available only to Resident Individuals & HUFs (switch status to Resident to compare).'}
              </p>
            </div>
          </label>

          {isResident && capitalGains.realEstate.acquiredBeforeJuly23_2024 && (
            <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 items-start">
              <RupeeInput
                id="cg-re-indexed"
                label="Indexed Cost of Acquisition (CII Adjusted)"
                sectionTag="20% OPTION"
                value={capitalGains.realEstate.indexedCost}
                onChange={(v) => onUpdateRealEstate({ indexedCost: v })}
              />

              {capitalGains.realEstate.saleConsideration > 0 && (
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-center gap-1.5 micro-label text-[10px] text-[var(--accent)]">
                    <Scale className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Auto-Selected Lower Tax Option
                  </div>
                  <div className="mt-2.5 flex flex-col gap-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">12.5% without indexation</span>
                      <span
                        className={`tabular-nums font-semibold ${
                          reComp.chosenMethod === '12.5-unindexed'
                            ? 'text-[var(--success)]'
                            : 'line-through text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatINR(reComp.taxAt12_5WithoutIndexation)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">20% with indexation</span>
                      <span
                        className={`tabular-nums font-semibold ${
                          reComp.chosenMethod === '20-indexed'
                            ? 'text-[var(--success)]'
                            : 'line-through text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatINR(reComp.taxAt20WithIndexation)}
                      </span>
                    </div>
                    {reComp.taxSavedByGrandfathering > 0 && (
                      <div className="mt-1 border-t border-[var(--border)] pt-1.5 font-display text-[11px] font-bold text-[var(--success)]">
                        GRANDFATHERING SAVES {formatINR(reComp.taxSavedByGrandfathering)}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Gold, Unlisted, Debt MF & Crypto VDA */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Other Capital Assets & Crypto / VDA
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="cg-other-112"
            label="Gold, Unlisted & Overseas Shares LTCG (> 24m)"
            sectionTag="SEC 112 · 12.5%"
            hint={`Tax @ 12.5% without indexation: ${formatINR(sp.otherLtcg112Tax)}`}
            value={capitalGains.otherLtcg112}
            onChange={(v) => onUpdate({ otherLtcg112: v })}
          />
          <RupeeInput
            id="cg-debt-50aa"
            label="Debt Mutual Funds (50AA) & Non-Equity STCG"
            sectionTag="SLAB RATE"
            hint="Added to Normal Income and taxed at slab rate"
            value={capitalGains.debtAndOtherStcg}
            onChange={(v) => onUpdate({ debtAndOtherStcg: v })}
          />
          <RupeeInput
            id="cg-crypto-sale"
            label="Crypto / VDA Sale Value"
            sectionTag="SEC 115BBH · 30%"
            hint="Zero expense deduction except acquisition cost"
            value={capitalGains.cryptoSaleValue}
            onChange={(v) => onUpdate({ cryptoSaleValue: v })}
          />
          <RupeeInput
            id="cg-crypto-cost"
            label="Crypto / VDA Cost of Acquisition"
            sectionTag="NO LOSS SET-OFF"
            hint={`Net VDA gain: ${formatINR(sp.cryptoTaxable)} · Flat 30% tax: ${formatINR(sp.cryptoTax)}`}
            value={capitalGains.cryptoAcquisitionCost}
            onChange={(v) => onUpdate({ cryptoAcquisitionCost: v })}
          />
        </div>
      </section>

      {/* Intra-Head Capital Loss Set-Off */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Intra-Head Capital Loss Set-Off (Current / Brought Forward)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            STCL offsets both STCG and LTCG; LTCL offsets ONLY LTCG. Neither can offset Crypto VDA gains.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="cg-stcl"
            label="Short-Term Capital Loss (STCL)"
            sectionTag="OFFSETS STCG & LTCG"
            hint={
              result.newRegime.losses.stclCarryForward > 0
                ? `Carry forward (8 yrs): ${formatINR(result.newRegime.losses.stclCarryForward)}`
                : undefined
            }
            value={capitalGains.stcl}
            onChange={(v) => onUpdate({ stcl: v })}
          />
          <RupeeInput
            id="cg-ltcl"
            label="Long-Term Capital Loss (LTCL)"
            sectionTag="OFFSETS LTCG ONLY"
            hint={
              result.newRegime.losses.ltclCarryForward > 0
                ? `Carry forward (8 yrs): ${formatINR(result.newRegime.losses.ltclCarryForward)}`
                : undefined
            }
            value={capitalGains.ltcl}
            onChange={(v) => onUpdate({ ltcl: v })}
          />
        </div>

        {sp.totalBelShiftApplied > 0 && (
          <div className="mt-4 flex items-start gap-2.5 border-t border-[var(--border)] pt-3.5 text-xs text-[var(--success)]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              Unexhausted Basic Exemption Shift applied (Resident):{' '}
              <strong className="tabular-nums">{formatINR(sp.totalBelShiftApplied)}</strong> reduced
              taxable Capital Gains in New Regime before applying special rates.
            </span>
          </div>
        )}
      </section>

      {/* Stage 3: Interactive Capital Gains Exemption Studio & ₹1.25L Harvesting Meter */}
      <CapitalGainsStudioSection
        state={state}
        result={result}
        onUpdateExemptions={onUpdateExemptions}
        onUpdateHarvesting={onUpdateHarvesting}
      />
    </div>
  );
}
