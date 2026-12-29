import React from 'react';
import { Plus, Scale, ShieldAlert, Trash2 } from 'lucide-react';
import {
  CapitalGainsExemptionsInput,
  CapitalGainsHarvestingInput,
  CapitalGainsInput,
  ResidentialStatus,
  Schedule112ARow,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';
import {
  buildCapitalGainsPatchFrom112ARows,
  computeSchedule112ARowMetrics,
  summarizeSchedule112ARows,
} from '../../utils/schedule112A';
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

function create112ARowId(): string {
  return `s112a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
  const rows112A = capitalGains.schedule112ARows ?? [];
  const totals112A = summarizeSchedule112ARows(rows112A);

  const handleAdd112ARow = () => {
    if (rows112A.length === 0) {
      const hasExistingScalar =
        Boolean(capitalGains.isinCode?.trim()) ||
        Boolean(capitalGains.shareName?.trim()) ||
        (capitalGains.noOfShares ?? 0) > 0 ||
        (capitalGains.salePricePerUnit ?? 0) > 0 ||
        (capitalGains.costOfAcquisition112A ?? 0) > 0 ||
        (capitalGains.fmv31Jan2018 ?? 0) > 0;

      const firstRow: Schedule112ARow = hasExistingScalar
        ? {
            id: create112ARowId(),
            isinCode: (capitalGains.isinCode ?? '').toUpperCase(),
            shareName: capitalGains.shareName ?? '',
            numShares: Math.max(0, capitalGains.noOfShares ?? 0),
            salePricePerUnit: Math.max(0, capitalGains.salePricePerUnit ?? 0),
            costOfAcquisition: Math.max(0, capitalGains.costOfAcquisition112A ?? 0),
            fmv31Jan2018: Math.max(0, capitalGains.fmv31Jan2018 ?? 0),
          }
        : {
            id: create112ARowId(),
            isinCode: '',
            shareName: '',
            numShares: 0,
            salePricePerUnit: 0,
            costOfAcquisition: 0,
            fmv31Jan2018: 0,
          };

      onUpdate(buildCapitalGainsPatchFrom112ARows([firstRow]));
      return;
    }

    const nextRow: Schedule112ARow = {
      id: create112ARowId(),
      isinCode: '',
      shareName: '',
      numShares: 0,
      salePricePerUnit: 0,
      costOfAcquisition: 0,
      fmv31Jan2018: 0,
    };
    onUpdate(buildCapitalGainsPatchFrom112ARows([...rows112A, nextRow]));
  };

  const handleUpdate112ARow = (id: string, patch: Partial<Schedule112ARow>) => {
    const nextRows = rows112A.map((row) =>
      row.id === id ? { ...row, ...patch } : row,
    );
    onUpdate(buildCapitalGainsPatchFrom112ARows(nextRows));
  };

  const handleRemove112ARow = (id: string) => {
    const nextRows = rows112A.filter((row) => row.id !== id);
    onUpdate(buildCapitalGainsPatchFrom112ARows(nextRows));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">INVESTMENT GAINS</div>
        <h1 className="fluid-h1 mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)]">
          Stocks, Mutual Funds, Property &amp; Crypto
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Equity STCG (20%), Equity LTCG (12.5% above ₹1.25L), Property sale, Debt funds, and Crypto (30%).
        </p>
      </div>

      {/* Listed Equity & Equity Mutual Funds */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6">
        <div className="border-b border-[var(--border)] pb-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Listed Equity Shares &amp; Equity Mutual Funds
          </h2>
        </div>

        <div className="auto-grid-fields-2 gap-4">
          <RupeeInput
            id="cg-111a"
            label="Short-Term Gains (≤ 12 Months)"
            sectionTag="SEC 111A · 20%"
            hint={`Taxed @ 20% · Tax (New): ${formatINR(sp.stcg111ATax)}`}
            value={capitalGains.stcg111A}
            onChange={(v) => onUpdate({ stcg111A: v })}
          />
          <RupeeInput
            id="cg-112a"
            label="Long-Term Gains (> 12 Months)"
            sectionTag="SEC 112A · 12.5%"
            hint={
              rows112A.length > 0
                ? `Synced from ${rows112A.length} sale${rows112A.length === 1 ? '' : 's'} · Taxable: ${formatINR(sp.ltcg112ATaxable)} · Tax: ${formatINR(sp.ltcg112ATax)}`
                : `₹1,25,000 exempt · Taxable: ${formatINR(sp.ltcg112ATaxable)} · Tax: ${formatINR(sp.ltcg112ATax)}`
            }
            value={capitalGains.ltcg112A}
            onChange={(v) => onUpdate({ ltcg112A: v })}
          />
        </div>

        {/* Multi-Scrip Schedule 112A Section */}
        <div className="border-t border-[var(--border)] pt-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                LONG-TERM EQUITY SALES (SEC 112A)
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Optional: add each stock or mutual fund sold for exact Schedule 112A totals.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAdd112ARow}
              data-testid="add-112a-sale-btn"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Sale
            </button>
          </div>

          {rows112A.length === 0 ? (
            <div className="space-y-4">
              <p className="text-xs text-[var(--text-secondary)]">
                Click <span className="font-semibold text-[var(--text-primary)]">+ Add Sale</span> to itemize multiple stocks or funds, or enter a single summary below.
              </p>

              <div className="space-y-4">
                {/* Row 1: ISIN Code | Stock or Mutual Fund Name */}
                <div className="auto-grid-fields-2 items-end gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 min-h-[20px]">
                      <label htmlFor="cg-112a-isin" className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                        ISIN Code
                      </label>
                    </div>
                    <input
                      id="cg-112a-isin"
                      type="text"
                      placeholder="INE002A01018"
                      value={capitalGains.isinCode ?? ''}
                      onChange={(e) => onUpdate({ isinCode: e.target.value.toUpperCase() })}
                      className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 min-h-[20px]">
                      <label htmlFor="cg-112a-share-name" className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                        Stock or Mutual Fund Name
                      </label>
                    </div>
                    <input
                      id="cg-112a-share-name"
                      type="text"
                      placeholder="RELIANCE INDUSTRIES LTD"
                      value={capitalGains.shareName ?? ''}
                      onChange={(e) => onUpdate({ shareName: e.target.value })}
                      className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                </div>

                {/* Row 2: Units Sold | Sale Price per Unit */}
                <div className="auto-grid-fields-2 items-end gap-4">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 min-h-[20px]">
                      <label htmlFor="cg-112a-qty" className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                        Units Sold
                      </label>
                      <span className="micro-label shrink-0 whitespace-nowrap text-[10px] text-[var(--text-secondary)]">
                        QTY
                      </span>
                    </div>
                    <input
                      id="cg-112a-qty"
                      type="number"
                      min={0}
                      value={capitalGains.noOfShares ?? 0}
                      onChange={(e) => {
                        const qty = Math.max(0, Math.round(Number(e.target.value) || 0));
                        onUpdate({ noOfShares: qty });
                      }}
                      className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                    <div className="flex min-h-[15px] items-center">
                      <span className="text-[11px] leading-snug text-[var(--text-secondary)] tabular-nums">
                        Sale Value: {formatINR((capitalGains.noOfShares ?? 0) * (capitalGains.salePricePerUnit ?? 0))}
                      </span>
                    </div>
                  </div>
                  <RupeeInput
                    id="cg-112a-sale-price"
                    label="Sale Price per Unit"
                    sectionTag="112A UNIT"
                    hint="Selling price per share or unit"
                    value={capitalGains.salePricePerUnit ?? 0}
                    onChange={(v) => onUpdate({ salePricePerUnit: v })}
                  />
                </div>

                {/* Row 3: Total Buy Cost | 31-Jan-2018 Price */}
                <div className="auto-grid-fields-2 items-end gap-4">
                  <RupeeInput
                    id="cg-112a-cost"
                    label="Total Buy Cost"
                    sectionTag="TOTAL COST"
                    value={capitalGains.costOfAcquisition112A ?? 0}
                    onChange={(v) => onUpdate({ costOfAcquisition112A: v })}
                  />
                  <RupeeInput
                    id="cg-112a-fmv"
                    label="31-Jan-2018 Price"
                    sectionTag="OPTIONAL"
                    value={capitalGains.fmv31Jan2018 ?? 0}
                    onChange={(v) => onUpdate({ fmv31Jan2018: v })}
                  />
                </div>

                {/* Row 4: Total Sale Value | Total Buy Cost (112A) */}
                <div className="auto-grid-fields-2 items-end gap-4">
                  <RupeeInput
                    id="cg-112a-tot-sale"
                    label="Total Sale Value"
                    sectionTag="ITR-1 / 4"
                    hint="Used for exempt LTCG up to ₹1.25L"
                    value={capitalGains.ltcg112ATotalSaleConsideration ?? 0}
                    onChange={(v) => onUpdate({ ltcg112ATotalSaleConsideration: v })}
                  />
                  <RupeeInput
                    id="cg-112a-tot-cost"
                    label="Total Buy Cost (112A)"
                    sectionTag="ITR-1 / 4"
                    hint="Used for exempt LTCG up to ₹1.25L"
                    value={capitalGains.ltcg112ATotalCostOfAcquisition ?? 0}
                    onChange={(v) => onUpdate({ ltcg112ATotalCostOfAcquisition: v })}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {rows112A.map((row, idx) => {
                const metrics = computeSchedule112ARowMetrics(row);
                const isPrimary = idx === 0;
                const isinId = isPrimary ? 'cg-112a-isin' : `cg-112a-isin-${idx}`;
                const nameId = isPrimary ? 'cg-112a-share-name' : `cg-112a-share-name-${idx}`;
                const qtyId = isPrimary ? 'cg-112a-qty' : `cg-112a-qty-${idx}`;
                const priceId = isPrimary ? 'cg-112a-sale-price' : `cg-112a-sale-price-${idx}`;
                const costId = isPrimary ? 'cg-112a-cost' : `cg-112a-cost-${idx}`;
                const fmvId = isPrimary ? 'cg-112a-fmv' : `cg-112a-fmv-${idx}`;

                return (
                  <div
                    key={row.id}
                    data-testid={`s112a-row-${idx}`}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg-canvas)]/70 p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)]/70 pb-3">
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                          Sale #{idx + 1}
                        </span>
                        <span
                          data-testid={`s112a-row-metrics-${idx}`}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                            metrics.gain < 0
                              ? 'border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]'
                              : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          Sale: {formatINR(metrics.saleValue)} · Net Gain: {formatINR(metrics.gain)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove112ARow(row.id)}
                        aria-label={`Remove Sale ${idx + 1}`}
                        data-testid={`remove-112a-row-${idx}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] transition hover:border-[var(--danger)]/40 hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>

                    <div className="space-y-4">
                      {/* Row 1: ISIN Code | Stock or Mutual Fund Name */}
                      <div className="auto-grid-fields-2 items-end gap-4">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 min-h-[20px]">
                            <label htmlFor={isinId} className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                              ISIN Code
                            </label>
                          </div>
                          <input
                            id={isinId}
                            type="text"
                            placeholder="INE002A01018"
                            value={row.isinCode}
                            onChange={(e) =>
                              handleUpdate112ARow(row.id, {
                                isinCode: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 min-h-[20px]">
                            <label htmlFor={nameId} className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                              Stock or Mutual Fund Name
                            </label>
                          </div>
                          <input
                            id={nameId}
                            type="text"
                            placeholder="RELIANCE INDUSTRIES LTD"
                            value={row.shareName}
                            onChange={(e) =>
                              handleUpdate112ARow(row.id, { shareName: e.target.value })
                            }
                            className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                          />
                        </div>
                      </div>

                      {/* Row 2: Units Sold | Sale Price per Unit */}
                      <div className="auto-grid-fields-2 items-end gap-4">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 min-h-[20px]">
                            <label htmlFor={qtyId} className="min-w-0 text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                              Units Sold
                            </label>
                            <span className="micro-label shrink-0 whitespace-nowrap text-[10px] text-[var(--text-secondary)]">
                              QTY
                            </span>
                          </div>
                          <input
                            id={qtyId}
                            type="number"
                            min={0}
                            value={row.numShares}
                            onChange={(e) =>
                              handleUpdate112ARow(row.id, {
                                numShares: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-[15px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                          />
                          <div className="flex min-h-[15px] items-center">
                            <span className="text-[11px] leading-snug text-[var(--text-secondary)] tabular-nums">
                              Sale Value: {formatINR(metrics.saleValue)}
                            </span>
                          </div>
                        </div>
                        <RupeeInput
                          id={priceId}
                          label="Sale Price per Unit"
                          sectionTag="112A UNIT"
                          hint="Selling price per share or unit"
                          value={row.salePricePerUnit}
                          onChange={(v) =>
                            handleUpdate112ARow(row.id, { salePricePerUnit: v })
                          }
                        />
                      </div>

                      {/* Row 3: Total Buy Cost | 31-Jan-2018 Price */}
                      <div className="auto-grid-fields-2 items-end gap-4">
                        <RupeeInput
                          id={costId}
                          label="Total Buy Cost"
                          sectionTag="TOTAL COST"
                          hint="Actual purchase cost"
                          value={row.costOfAcquisition}
                          onChange={(v) =>
                            handleUpdate112ARow(row.id, { costOfAcquisition: v })
                          }
                        />
                        <RupeeInput
                          id={fmvId}
                          label="31-Jan-2018 Price"
                          sectionTag="OPTIONAL"
                          hint={
                            row.fmv31Jan2018 > 0
                              ? `Effective cost: ${formatINR(metrics.effectiveCost)}`
                              : 'Only for pre-Feb 2018 purchases'
                          }
                          value={row.fmv31Jan2018}
                          onChange={(v) =>
                            handleUpdate112ARow(row.id, { fmv31Jan2018: v })
                          }
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Auto-calculated 112A Totals Strip */}
              <div
                data-testid="s112a-totals-strip"
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)]/25 p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-6 flex-1 min-w-[220px]">
                  <div>
                    <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                      TOTAL SALE VALUE
                    </div>
                    <div
                      data-testid="s112a-total-sale"
                      className="mt-0.5 font-display text-base font-bold tabular-nums text-[var(--text-primary)]"
                    >
                      {formatINR(totals112A.totalSaleValue)}
                    </div>
                  </div>
                  <div>
                    <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                      TOTAL BUY COST
                    </div>
                    <div
                      data-testid="s112a-total-cost"
                      className="mt-0.5 font-display text-base font-bold tabular-nums text-[var(--text-primary)]"
                    >
                      {formatINR(totals112A.totalEffectiveCost)}
                    </div>
                  </div>
                  <div>
                    <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                      NET 112A GAIN
                    </div>
                    <div
                      data-testid="s112a-net-gain"
                      className={`mt-0.5 font-display text-base font-bold tabular-nums ${
                        totals112A.netGain < 0
                          ? 'text-[var(--danger)]'
                          : 'text-[var(--accent)]'
                      }`}
                    >
                      {formatINR(totals112A.netGain)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAdd112ARow}
                  data-testid="add-another-112a-sale-btn"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent-soft)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Another Sale
                </button>
              </div>
            </div>
          )}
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

        <div className="auto-grid-fields-2">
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
                Bought before 23 July 2024 (Compare 12.5% vs 20% with indexation)
              </span>
              <p className="text-xs text-[var(--text-secondary)]">
                {isResident
                  ? 'We automatically pick whichever option gives you lower tax.'
                  : 'Available for Indian residents only.'}
              </p>
            </div>
          </label>

          {isResident && capitalGains.realEstate.acquiredBeforeJuly23_2024 && (
            <div className="mt-4 auto-grid-fields-2 items-start">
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

        {/* Real Estate Transfer & Buyer Metadata (SaleofLandBuildDtls / TrnsfImmblPrprtyDtls) */}
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
            Property Transfer &amp; Buyer Metadata (ITD Portal Mandatory)
          </div>
          <div className="auto-grid-fields-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-re-purchase-date" className="text-[13px] font-medium text-[var(--text-primary)]">
                Purchase Date (DD-MMM-YYYY)
              </label>
              <input
                id="cg-re-purchase-date"
                type="text"
                placeholder="10-Jun-2019"
                value={capitalGains.realEstate.propertyPurchaseDate ?? ''}
                onChange={(e) => onUpdateRealEstate({ propertyPurchaseDate: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-re-sale-date" className="text-[13px] font-medium text-[var(--text-primary)]">
                Sale Date (DD-MMM-YYYY)
              </label>
              <input
                id="cg-re-sale-date"
                type="text"
                placeholder="18-Nov-2025"
                value={capitalGains.realEstate.propertySaleDate ?? ''}
                onChange={(e) => onUpdateRealEstate({ propertySaleDate: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <RupeeInput
              id="cg-re-stamp-duty"
              label="Stamp Duty Valuation (Sec 50C)"
              sectionTag="SDV"
              value={capitalGains.realEstate.propertyStampDutyValue ?? 0}
              onChange={(v) => onUpdateRealEstate({ propertyStampDutyValue: v })}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-re-buyer-name" className="text-[13px] font-medium text-[var(--text-primary)]">
                Buyer Name
              </label>
              <input
                id="cg-re-buyer-name"
                type="text"
                placeholder="RAHUL SHARMA"
                value={capitalGains.realEstate.propertyBuyerName ?? ''}
                onChange={(e) => onUpdateRealEstate({ propertyBuyerName: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-re-buyer-share" className="text-[13px] font-medium text-[var(--text-primary)]">
                Buyer Share %
              </label>
              <input
                id="cg-re-buyer-share"
                type="number"
                min={0}
                max={100}
                value={capitalGains.realEstate.propertyBuyerSharePct ?? 100}
                onChange={(e) => {
                  const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                  onUpdateRealEstate({ propertyBuyerSharePct: pct });
                }}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-re-buyer-state" className="text-[13px] font-medium text-[var(--text-primary)]">
                State Code &amp; PIN Code
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="cg-re-buyer-state"
                  type="text"
                  placeholder="29"
                  aria-label="Property buyer state code"
                  value={capitalGains.realEstate.propertyBuyerStateCode ?? ''}
                  onChange={(e) => onUpdateRealEstate({ propertyBuyerStateCode: e.target.value })}
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
                <input
                  id="cg-re-buyer-pin"
                  type="text"
                  placeholder="600001"
                  aria-label="Property buyer PIN code"
                  value={capitalGains.realEstate.propertyBuyerPinCode ?? ''}
                  onChange={(e) => onUpdateRealEstate({ propertyBuyerPinCode: e.target.value })}
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-3">
              <label htmlFor="cg-re-buyer-addr" className="text-[13px] font-medium text-[var(--text-primary)]">
                Property Address
              </label>
              <input
                id="cg-re-buyer-addr"
                type="text"
                placeholder="12 MG ROAD CHENNAI"
                value={capitalGains.realEstate.propertyBuyerAddress ?? ''}
                onChange={(e) => onUpdateRealEstate({ propertyBuyerAddress: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Gold, Unlisted, Debt MF & Crypto VDA */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Other Capital Assets & Crypto / VDA
          </h2>
        </div>

        <div className="auto-grid-fields-2">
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

        {/* Schedule VDA Mandatory Portal Metadata */}
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
            Schedule VDA Transaction Metadata (ITD Portal Mandatory)
          </div>
          <div className="auto-grid-fields-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-vda-acq-date" className="text-[13px] font-medium text-[var(--text-primary)]">
                Date of Acquisition (DD-MMM-YYYY)
              </label>
              <input
                id="cg-vda-acq-date"
                type="text"
                placeholder="15-May-2024"
                value={capitalGains.vdaDateOfAcquisition ?? ''}
                onChange={(e) => onUpdate({ vdaDateOfAcquisition: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-vda-transfer-date" className="text-[13px] font-medium text-[var(--text-primary)]">
                Date of Transfer (DD-MMM-YYYY)
              </label>
              <input
                id="cg-vda-transfer-date"
                type="text"
                placeholder="20-Feb-2026"
                value={capitalGains.vdaDateOfTransfer ?? ''}
                onChange={(e) => onUpdate({ vdaDateOfTransfer: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cg-vda-head" className="text-[13px] font-medium text-[var(--text-primary)]">
                Head of Income
              </label>
              <select
                id="cg-vda-head"
                value={capitalGains.vdaIncomeHead ?? 'Capital Gain'}
                onChange={(e) =>
                  onUpdate({
                    vdaIncomeHead: e.target.value === 'Business Income' ? 'Business Income' : 'Capital Gain',
                  })
                }
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              >
                <option value="Capital Gain">Capital Gain</option>
                <option value="Business Income">Business Income</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Intra-Head Capital Loss Set-Off */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Intra-Head Capital Loss Set-Off (Current / Brought Forward)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Short-term losses offset both STCG &amp; LTCG. Long-term losses offset LTCG only.
          </p>
        </div>

        <div className="auto-grid-fields-2">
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
