import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Home,
  Landmark,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import {
  CapitalGainsExemptionsInput,
  CapitalGainsHarvestingInput,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import {
  computeExemptionPreview,
  computeLossHarvestingPreview,
} from '../../engine/advisoryEngine';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';

interface CapitalGainsStudioSectionProps {
  state: TaxInputState;
  result: TaxComparisonResult;
  onUpdateExemptions: (
    updater: (prev: CapitalGainsExemptionsInput) => CapitalGainsExemptionsInput,
  ) => void;
  onUpdateHarvesting: (patch: Partial<CapitalGainsHarvestingInput>) => void;
  compactHeader?: boolean;
}

const SEC_86_CHECKLIST = [
  'Purchase residential house 1 year before or within 2 years after transfer date',
  'Or construct residential house in India within 3 years of transfer date',
  'Park unutilized net consideration in Capital Gains Account Scheme (CGAS) before ITR due date',
  '3-year lock-in on new house; cannot buy another house within 1 yr (or construct within 3 yrs)',
];

const TEN_CRORE = 10_00_00_000;
const FIFTY_LAKH = 50_00_000;
const LTCG_112A_LIMIT = 1_25_000;

export function CapitalGainsStudioSection({
  state,
  result,
  onUpdateExemptions,
  onUpdateHarvesting,
  compactHeader = false,
}: CapitalGainsStudioSectionProps) {
  const ex = state.capitalGains.exemptions;
  const harvest = state.capitalGains.harvesting;

  const bestRegime =
    result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
  const sp = bestRegime.specialBreakdown;

  const preview = useMemo(
    () => computeExemptionPreview(state, result),
    [state, result],
  );

  const lossPreview = useMemo(
    () => computeLossHarvestingPreview(state, result),
    [state, result],
  );

  const nonHouseLtcg = sp.exemptions.nonHouseLtcgBeforeExemptions;
  const realEstateLtcg = sp.exemptions.realEstateGainBeforeExemptions;

  // Slider ceilings
  const sec86SliderMax = Math.min(
    TEN_CRORE,
    Math.max(ex.sec86_54F.netSaleConsideration, ex.sec86_54F.plannedInvestment, 25_00_000),
  );
  const sec82SliderMax = Math.min(
    TEN_CRORE,
    Math.max(realEstateLtcg, ex.sec82_54.plannedInvestment, 25_00_000),
  );
  const sec85SliderMax = FIFTY_LAKH;

  // ₹1.25L 112A Harvesting Gauge calculations
  const headroom112A = sp.exemptions.ltcg112ARemainingTaxFreeHeadroom;
  const utilized112A = Math.max(0, LTCG_112A_LIMIT - headroom112A);
  const utilizedPercent = Math.min(100, Math.round((utilized112A / LTCG_112A_LIMIT) * 100));
  const futureHarvestTaxSaved = Math.round(headroom112A * 0.125 * 1.04);

  const anyExemptionApplied =
    sp.exemptions.totalExemptionsApplied > 0;

  return (
    <div className="flex flex-col gap-6">
      {/* PART A: INTERACTIVE CAPITAL GAINS EXEMPTION STUDIO */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4 mb-5">
          <div>
            <div className="flex items-center gap-2 micro-label text-[10px] text-[var(--accent)]">
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              CAPITAL GAINS EXEMPTION STUDIO · BOTH NEW &amp; OLD REGIMES
            </div>
            <h2
              className={`mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)] ${
                compactHeader ? 'text-lg' : 'text-xl'
              }`}
            >
              Sec 86 (54F), Sec 82 (54) &amp; Sec 85 (54EC) Reinvestment Simulators
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Unlike Chapter VI-A deductions, Capital Gains exemptions reduce taxable 12.5% LTCG in{' '}
              <strong className="text-[var(--text-primary)]">both New Regime and Old Regime</strong>.
              Toggle <strong className="text-[var(--text-primary)]">Apply to Computation</strong> to reflect savings live across your entire tax sheet.
            </p>
          </div>

          {anyExemptionApplied && (
            <div className="rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-soft)] px-3 py-2 text-right shrink-0">
              <div className="micro-label text-[9px] text-[var(--success)]">
                ACTIVE LTCG EXEMPTIONS
              </div>
              <div className="mt-0.5 font-display text-sm font-extrabold tabular-nums text-[var(--success)]">
                −{formatINR(sp.exemptions.totalExemptionsApplied)}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-5">
          {/* 1. SEC 86 (FORMERLY SEC 54F) — NON-HOUSE LTCG TO RESIDENTIAL HOUSE */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Building className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                  <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                    SEC 86 (FORMERLY SEC 54F) — Shares / MF / Gold / Plot to Residential House
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Eligible Non-House LTCG pool (Equity 112A + Gold/Unlisted 112):{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatINR(nonHouseLtcg)}
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {preview.sec86TaxSaved > 0 && (
                  <span className="rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-soft)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--success)] tabular-nums">
                    SAVES {formatINR(preview.sec86TaxSaved)} IN LTCG TAX
                  </span>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={ex.sec86_54F.applyToComputation}
                  onClick={() =>
                    onUpdateExemptions((prev) => ({
                      ...prev,
                      sec86_54F: {
                        ...prev.sec86_54F,
                        applyToComputation: !prev.sec86_54F.applyToComputation,
                      },
                    }))
                  }
                  className={`flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors ${
                    ex.sec86_54F.applyToComputation
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                  }`}
                >
                  {ex.sec86_54F.applyToComputation ? 'APPLIED LIVE' : 'APPLY TO COMPUTATION'}
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <RupeeInput
                id="ex-54f-sale"
                label="Net Sale Consideration (Eligible LTCG Assets)"
                sectionTag="SEC 86 (54F)"
                hint="Total net sale proceeds of equity/MF/gold/unlisted shares sold"
                value={ex.sec86_54F.netSaleConsideration}
                onChange={(v) =>
                  onUpdateExemptions((prev) => ({
                    ...prev,
                    sec86_54F: { ...prev.sec86_54F, netSaleConsideration: v },
                  }))
                }
              />
              <div>
                <RupeeInput
                  id="ex-54f-invest"
                  label="Planned Investment in New Residential House"
                  sectionTag="₹10 CR CAP"
                  cap={TEN_CRORE}
                  hint="Proportionate exemption if invested < Net Sale Consideration"
                  value={ex.sec86_54F.plannedInvestment}
                  onChange={(v) =>
                    onUpdateExemptions((prev) => ({
                      ...prev,
                      sec86_54F: { ...prev.sec86_54F, plannedInvestment: v },
                    }))
                  }
                />
                <input
                  type="range"
                  aria-label="Planned Sec 86 (54F) residential house investment slider"
                  min={0}
                  max={sec86SliderMax}
                  step={50_000}
                  value={Math.min(sec86SliderMax, ex.sec86_54F.plannedInvestment)}
                  onChange={(e) =>
                    onUpdateExemptions((prev) => ({
                      ...prev,
                      sec86_54F: { ...prev.sec86_54F, plannedInvestment: Number(e.target.value) },
                    }))
                  }
                  className="mt-2.5 w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ex.sec86_54F.ownsAtMostOneHouse}
                  onChange={(e) =>
                    onUpdateExemptions((prev) => ({
                      ...prev,
                      sec86_54F: { ...prev.sec86_54F, ownsAtMostOneHouse: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[var(--accent)] rounded"
                />
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Owns ≤ 1 Residential House on Transfer Date
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                <span className="text-[var(--text-secondary)]">
                  Eligible Investment:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {formatINR(preview.sec86EligibleInvestment)}
                  </strong>
                </span>
                <span className="text-[var(--text-secondary)]">
                  Exempt LTCG:{' '}
                  <strong className="text-[var(--accent)]">
                    {formatINR(preview.sec86ExemptGain)}
                  </strong>
                </span>
              </div>
            </div>

            {!ex.sec86_54F.ownsAtMostOneHouse && (
              <div className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>
                  Statutory Disqualification: Sec 86 (54F) is unavailable if you own more than 1 residential house (other than the new house) on the date of transfer.
                </span>
              </div>
            )}

            {/* Statutory Checklist */}
            <div className="mt-3.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 border-t border-[var(--border)] pt-3">
              {SEC_86_CHECKLIST.map((item) => (
                <div
                  key={item}
                  className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--text-secondary)]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                    strokeWidth={1.75}
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 2 & 3. SEC 82 (54) & SEC 85 (54EC) — REAL ESTATE PROPERTY LTCG */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* SEC 82 (54) */}
            <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 sm:p-5">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Home className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                      <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                        SEC 82 (FORMERLY SEC 54)
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Residential House LTCG → New Residential House
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ex.sec82_54.applyToComputation}
                    onClick={() =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec82_54: {
                          ...prev.sec82_54,
                          applyToComputation: !prev.sec82_54.applyToComputation,
                        },
                      }))
                    }
                    className={`rounded-[var(--radius-control)] border px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase transition-colors ${
                      ex.sec82_54.applyToComputation
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {ex.sec82_54.applyToComputation ? 'APPLIED LIVE' : 'APPLY'}
                  </button>
                </div>

                {preview.sec82TwoHouseEligible && (
                  <div className="mt-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2 text-[11px] font-bold text-[var(--accent)]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>ELIGIBLE FOR ONCE-IN-A-LIFETIME 2 RESIDENTIAL HOUSES OPTION (LTCG ≤ ₹2 CR)</span>
                  </div>
                )}

                <div className="mt-4">
                  <RupeeInput
                    id="ex-54-invest"
                    label="Cost of New Residential House in India"
                    sectionTag="₹10 CR CAP"
                    cap={TEN_CRORE}
                    hint={`Property LTCG pool: ${formatINR(realEstateLtcg)} · Exempt: ${formatINR(preview.sec82ExemptGain)}`}
                    value={ex.sec82_54.plannedInvestment}
                    onChange={(v) =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec82_54: { ...prev.sec82_54, plannedInvestment: v },
                      }))
                    }
                  />
                  <input
                    type="range"
                    aria-label="Planned Sec 82 (54) new house investment slider"
                    min={0}
                    max={sec82SliderMax}
                    step={50_000}
                    value={Math.min(sec82SliderMax, ex.sec82_54.plannedInvestment)}
                    onChange={(e) =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec82_54: { ...prev.sec82_54, plannedInvestment: Number(e.target.value) },
                      }))
                    }
                    className="mt-2.5 w-full accent-[var(--accent)] cursor-pointer"
                  />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Exempt LTCG:{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatINR(preview.sec82ExemptGain)}
                  </strong>
                </span>
                <span
                  className={`font-display text-[11px] font-bold tabular-nums ${
                    preview.sec82TaxSaved > 0 ? 'text-[var(--success)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  SAVES {formatINR(preview.sec82TaxSaved)} IN LTCG TAX
                </span>
              </div>
            </div>

            {/* SEC 85 (54EC) */}
            <div className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 sm:p-5">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Landmark className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                      <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                        SEC 85 (FORMERLY SEC 54EC)
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Land / Building LTCG → 5-Year Specified Bonds
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={ex.sec85_54EC.applyToComputation}
                    onClick={() =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec85_54EC: {
                          ...prev.sec85_54EC,
                          applyToComputation: !prev.sec85_54EC.applyToComputation,
                        },
                      }))
                    }
                    className={`rounded-[var(--radius-control)] border px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase transition-colors ${
                      ex.sec85_54EC.applyToComputation
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]'
                    }`}
                  >
                    {ex.sec85_54EC.applyToComputation ? 'APPLIED LIVE' : 'APPLY'}
                  </button>
                </div>

                <div className="mt-4">
                  <RupeeInput
                    id="ex-54ec-bonds"
                    label="REC / PFC / IRFC / NHAI Bond Investment"
                    sectionTag="₹50L STATUTORY CAP"
                    cap={FIFTY_LAKH}
                    hint="Invest within 6 months of sale · 5-year lock-in · Bond interest is taxable"
                    value={ex.sec85_54EC.plannedBondInvestment}
                    onChange={(v) =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec85_54EC: { ...prev.sec85_54EC, plannedBondInvestment: v },
                      }))
                    }
                  />
                  <input
                    type="range"
                    aria-label="Planned Sec 85 (54EC) specified bonds investment slider"
                    min={0}
                    max={sec85SliderMax}
                    step={50_000}
                    value={Math.min(sec85SliderMax, ex.sec85_54EC.plannedBondInvestment)}
                    onChange={(e) =>
                      onUpdateExemptions((prev) => ({
                        ...prev,
                        sec85_54EC: {
                          ...prev.sec85_54EC,
                          plannedBondInvestment: Number(e.target.value),
                        },
                      }))
                    }
                    className="mt-2.5 w-full accent-[var(--accent)] cursor-pointer"
                  />
                </div>

                <p className="mt-2.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  Can be combined with <strong className="text-[var(--text-primary)]">Sec 82 (54)</strong> on the same property sale without exceeding total Property LTCG (combined property exempt:{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatINR(preview.combinedPropertyExemptGain)}
                  </strong>
                  ).
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
                <span className="text-[var(--text-secondary)]">
                  Exempt LTCG:{' '}
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatINR(preview.sec85ExemptGain)}
                  </strong>
                </span>
                <span
                  className={`font-display text-[11px] font-bold tabular-nums ${
                    preview.sec85TaxSaved > 0 ? 'text-[var(--success)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  SAVES {formatINR(preview.sec85TaxSaved)} IN LTCG TAX
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PART B: ₹1.25L EQUITY LTCG TAX-GAIN & LOSS HARVESTING METER */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3.5 mb-5">
          <div className="micro-label text-[10px] text-[var(--accent)]">
            YEAR-END PORTFOLIO OPTIMIZER · BEFORE 31 MARCH 2027
          </div>
          <h2 className="mt-1 font-display text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
            ₹1.25L Equity LTCG Tax-Gain &amp; Tax-Loss Harvesting Meter
          </h2>
        </div>

        {/* 1. Annual Tax-Free LTCG Harvesting Gauge (Sec 198 / 112A) */}
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                Annual Tax-Free Equity LTCG Gauge · SEC 198 (112A)
              </div>
              <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Realized Net Equity LTCG:{' '}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatINR(sp.ltcg112ANetBeforeExemption)}
                </strong>{' '}
                · Annual Exemption Limit:{' '}
                <strong className="tabular-nums text-[var(--text-primary)]">₹1,25,000</strong>
              </div>
            </div>

            <div className="text-right">
              <div className="micro-label text-[9px] text-[var(--text-secondary)]">
                REMAINING TAX-FREE HEADROOM
              </div>
              <div
                className={`font-display text-lg font-extrabold tabular-nums ${
                  headroom112A > 0 ? 'text-[var(--success)]' : 'text-[var(--accent)]'
                }`}
              >
                {formatINR(headroom112A)}
              </div>
            </div>
          </div>

          {/* Segmented Horizontal Progress Bar (₹0 to ₹1,25,000 in 5 x ₹25k segments) */}
          <div className="mt-4">
            <div
              role="progressbar"
              aria-label="Annual ₹1,25,000 Equity LTCG exemption utilization"
              aria-valuenow={utilized112A}
              aria-valuemin={0}
              aria-valuemax={LTCG_112A_LIMIT}
              className="grid grid-cols-5 gap-1.5"
            >
              {[0, 1, 2, 3, 4].map((segIdx) => {
                const segStart = segIdx * 25_000;
                const segFill = Math.max(
                  0,
                  Math.min(100, ((utilized112A - segStart) / 25_000) * 100),
                );
                return (
                  <div
                    key={segIdx}
                    className="h-3 overflow-hidden rounded-sm border border-[var(--border)] bg-[var(--bg-surface)]"
                  >
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300"
                      style={{ width: `${segFill}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between text-[10px] font-semibold tabular-nums text-[var(--text-secondary)]">
              <span>₹0</span>
              <span>₹25K</span>
              <span>₹50K</span>
              <span>₹75K</span>
              <span>₹1.00L</span>
              <span>₹1.25L ({utilizedPercent}%)</span>
            </div>
          </div>

          {/* Exact Actionable Metric */}
          {headroom112A > 0 ? (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-soft)] px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-[var(--success)]">
              BOOK &amp; RE-BUY UP TO{' '}
              <span className="font-display font-extrabold tabular-nums">
                {formatINR(headroom112A)}
              </span>{' '}
              OF UNREALIZED EQUITY LTCG BEFORE 31 MARCH TO STEP UP COST BASIS TAX-FREE (SAVES UP TO{' '}
              <span className="font-display font-extrabold tabular-nums">
                {formatINR(futureHarvestTaxSaved)}
              </span>{' '}
              FUTURE TAX).
            </div>
          ) : (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              Full ₹1,25,000 annual tax-free Equity LTCG quota has been utilized for TY 2026–27. Any additional realized equity LTCG is taxed at 12.5% + cess (unless sheltered via Sec 86 / 54F or LTCL/STCL harvesting below).
            </div>
          )}
        </div>

        {/* 2. Unrealized Tax-Loss Harvesting Simulator */}
        <div className="mt-5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-[var(--accent)] shrink-0" strokeWidth={1.75} />
                <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  Unrealized Tax-Loss Harvesting Simulator · SEC 110 (70)
                </span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Statutory set-off priority: STCL offsets 20% STCG (111A) first, then slab STCG, then 12.5% LTCG. LTCL offsets LTCG only.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={harvest.applySimulatedLoss}
              onClick={() =>
                onUpdateHarvesting({ applySimulatedLoss: !harvest.applySimulatedLoss })
              }
              className={`rounded-[var(--radius-control)] border px-3 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors shrink-0 ${
                harvest.applySimulatedLoss
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)]'
              }`}
            >
              {harvest.applySimulatedLoss ? 'APPLIED TO TAX SHEET' : 'APPLY SIMULATED LOSSES'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <RupeeInput
              id="harvest-sim-stcl"
              label="Simulate Booking Unrealized STCL Before 31 March"
              sectionTag="OFFSETS 20% STCG FIRST"
              hint="Saves up to 20.8% per rupee against 111A STCG"
              value={harvest.simulatedStcl}
              onChange={(v) => onUpdateHarvesting({ simulatedStcl: v })}
            />
            <RupeeInput
              id="harvest-sim-ltcl"
              label="Simulate Booking Unrealized LTCL Before 31 March"
              sectionTag="OFFSETS LTCG ONLY"
              hint="Saves up to 13% per rupee against taxable 12.5% LTCG"
              value={harvest.simulatedLtcl}
              onChange={(v) => onUpdateHarvesting({ simulatedLtcl: v })}
            />
          </div>

          {/* Exact Set-Off & Tax Saved Summary */}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-[var(--border)] pt-4">
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                STCL → 20% STCG
              </div>
              <div className="mt-1 font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">
                {formatINR(lossPreview.stclUsedOn111A)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                STCL → LTCG / Slab
              </div>
              <div className="mt-1 font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">
                {formatINR(lossPreview.stclUsedOnLtcg + lossPreview.stclUsedOnDebt)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                LTCL → LTCG Pool
              </div>
              <div className="mt-1 font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">
                {formatINR(lossPreview.ltclUsedOnLtcg)}
              </div>
            </div>
            <div
              className={`rounded-[var(--radius-control)] border px-3 py-2.5 ${
                lossPreview.totalTaxSavedNow > 0
                  ? 'border-[var(--success)] bg-[var(--success-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg-surface)]'
              }`}
            >
              <div
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  lossPreview.totalTaxSavedNow > 0
                    ? 'text-[var(--success)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Immediate Tax Saved
              </div>
              <div
                className={`mt-1 font-display text-sm font-extrabold tabular-nums ${
                  lossPreview.totalTaxSavedNow > 0
                    ? 'text-[var(--success)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {formatINR(lossPreview.totalTaxSavedNow)}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
