import React from 'react';
import { TaxComparisonResult, TaxesPaidInput } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { Plus, Trash2 } from 'lucide-react';
import { formatINR } from '../../utils/formatters';
import {
  DEDUCTED_YEAR_SHORT_OPTIONS,
  HEAD_OF_INCOME_SHORT_OPTIONS,
  TDS_SECTION_SHORT_CODES,
} from '../../engine/itdPortalOptions';

interface TaxesPaidModuleProps {
  taxesPaid: TaxesPaidInput;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<TaxesPaidInput>) => void;
}

export function TaxesPaidModule({
  taxesPaid,
  result,
  onUpdate,
}: TaxesPaidModuleProps) {
  const newNet = result.newRegime.netTaxPayable;
  const oldNet = result.oldRegime.netTaxPayable;

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">PREPAID TAXES · FORM 26AS / AIS</div>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Taxes Paid (TDS, TCS & Advance Tax)
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Enter taxes already deducted or deposited to compute exact Net Tax Payable or Refund Due under both regimes.
        </p>
      </div>

      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="tax-tds-salary"
            label="TDS on Salary (Form 16 Part A)"
            sectionTag="SEC 192"
            value={taxesPaid.tdsSalary}
            onChange={(v) => onUpdate({ tdsSalary: v })}
          />
          <RupeeInput
            id="tax-tds-other"
            label="TDS on Interest, Dividends, Rent & Freelance"
            sectionTag="FORM 16A / AIS"
            value={taxesPaid.tdsOther}
            onChange={(v) => onUpdate({ tdsOther: v })}
          />
          <RupeeInput
            id="tax-tcs"
            label="TCS Collected (LRS, Foreign Travel, Car)"
            sectionTag="SEC 206C"
            value={taxesPaid.tcsCollected}
            onChange={(v) => onUpdate({ tcsCollected: v })}
          />
          <RupeeInput
            id="tax-adv"
            label="Advance Tax & Self-Assessment Tax Paid"
            sectionTag="CHALLAN 280"
            value={taxesPaid.advanceAndSelfAssessmentTax}
            onChange={(v) => onUpdate({ advanceAndSelfAssessmentTax: v })}
          />
        </div>

        {/* Schedule TDS2 & Schedule IT Mandatory Portal Metadata */}
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
            Schedule TDS2 &amp; Challan 280 Metadata (ITD Portal Save &amp; Confirm)
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tax-tds-tan" className="text-[13px] font-medium text-[var(--text-primary)]">
                Deductor TAN (TDS2)
              </label>
              <input
                id="tax-tds-tan"
                type="text"
                placeholder="MUMR12345A"
                value={taxesPaid.tdsDeductorTan ?? ''}
                onChange={(e) => onUpdate({ tdsDeductorTan: e.target.value.toUpperCase() })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">10-character deductor TAN</span>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="tax-tds-name" className="text-[13px] font-medium text-[var(--text-primary)]">
                Deductor Name (TDS2)
              </label>
              <input
                id="tax-tds-name"
                type="text"
                placeholder="HDFC BANK LTD"
                value={taxesPaid.tdsDeductorName ?? ''}
                onChange={(e) => onUpdate({ tdsDeductorName: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">Bank, broker, or client name as in Form 26AS</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tax-challan-bsr" className="text-[13px] font-medium text-[var(--text-primary)]">
                Challan BSR Code
              </label>
              <input
                id="tax-challan-bsr"
                type="text"
                placeholder="0510002"
                value={taxesPaid.challanBsrCode ?? ''}
                onChange={(e) => onUpdate({ challanBsrCode: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">7-digit bank branch code</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tax-challan-date" className="text-[13px] font-medium text-[var(--text-primary)]">
                Deposit Date
              </label>
              <input
                id="tax-challan-date"
                type="text"
                placeholder="15-Mar-2026"
                value={taxesPaid.challanDepositDate ?? ''}
                onChange={(e) => onUpdate({ challanDepositDate: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">Format: DD-MMM-YYYY</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tax-challan-sno" className="text-[13px] font-medium text-[var(--text-primary)]">
                Challan Serial No.
              </label>
              <input
                id="tax-challan-sno"
                type="text"
                placeholder="04821"
                value={taxesPaid.challanSerialNo ?? ''}
                onChange={(e) => onUpdate({ challanSerialNo: e.target.value })}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              />
              <span className="text-[11px] text-[var(--text-secondary)]">5-digit challan serial number</span>
            </div>
            <RupeeInput
              id="tax-relief-89"
              label="Relief u/s 89 (Salary Arrears)"
              sectionTag="SEC 89"
              hint="Defaults to 0 if Form 10E not applicable"
              value={taxesPaid.reliefUs89 ?? 0}
              onChange={(v) => onUpdate({ reliefUs89: v })}
            />
          </div>
        </div>
      </section>

      {/* Structured AY 2026-27 TDS1 / TDS2 / TDS3 (NO Aadhaar) / TCS / Challan Rows */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 flex flex-col gap-5">
        <div className="border-b border-[var(--border)] pb-3">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            Structured Tax Paid Rows (ITR-1 / ITR-4 Autofill)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Add exact Form 26AS / AIS line items for TDS1, TDS2, TDS3 (PAN only), TCS, and Challan 280.
          </p>
        </div>

        {/* TDS1 Rows */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">TDS1 · Salary (Sec 192)</span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tds1Rows: [
                    ...(taxesPaid.tds1Rows ?? []),
                    { tan: '', employerName: '', incomeChargeableSal: 0, tdsDeducted: 0 },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Plus className="h-3 w-3" strokeWidth={1.75} /> Add TDS1
            </button>
          </div>
          {(taxesPaid.tds1Rows ?? []).map((row, idx) => (
            <div key={`tds1-${idx}`} className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">TAN</label>
                <input type="text" value={row.tan} onChange={(e) => onUpdate({ tds1Rows: (taxesPaid.tds1Rows ?? []).map((x, i) => i === idx ? { ...x, tan: e.target.value.toUpperCase() } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Employer Name</label>
                <input type="text" value={row.employerName} onChange={(e) => onUpdate({ tds1Rows: (taxesPaid.tds1Rows ?? []).map((x, i) => i === idx ? { ...x, employerName: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-3">
                <RupeeInput id={`tds1-inc-${idx}`} label="Salary" sectionTag="TDS1" value={row.incomeChargeableSal} onChange={(v) => onUpdate({ tds1Rows: (taxesPaid.tds1Rows ?? []).map((x, i) => i === idx ? { ...x, incomeChargeableSal: v } : x) })} />
              </div>
              <div className="sm:col-span-3">
                <RupeeInput id={`tds1-amt-${idx}`} label="TDS Deducted" sectionTag="TDS1" value={row.tdsDeducted} onChange={(v) => onUpdate({ tds1Rows: (taxesPaid.tds1Rows ?? []).map((x, i) => i === idx ? { ...x, tdsDeducted: v } : x) })} />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button type="button" aria-label={`Remove TDS1 row ${idx + 1}`} onClick={() => onUpdate({ tds1Rows: (taxesPaid.tds1Rows ?? []).filter((_, i) => i !== idx) })} className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>

        {/* TDS2 Rows */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">TDS2 · Other than Salary</span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tds2Rows: [
                    ...(taxesPaid.tds2Rows ?? []),
                    {
                      tan: '',
                      deductorName: '',
                      tdsSection: TDS_SECTION_SHORT_CODES[0] ?? '194A',
                      grossReceipt: 0,
                      deductedYr: DEDUCTED_YEAR_SHORT_OPTIONS[0] ?? '2025-26',
                      broughtFwdTds: 0,
                      tdsDeducted: 0,
                      tdsClaimed: 0,
                      headOfIncome: HEAD_OF_INCOME_SHORT_OPTIONS[2] ?? 'Other Sources',
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Plus className="h-3 w-3" strokeWidth={1.75} /> Add TDS2
            </button>
          </div>
          {(taxesPaid.tds2Rows ?? []).map((row, idx) => (
            <div key={`tds2-${idx}`} className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">TAN</label>
                <input type="text" value={row.tan} onChange={(e) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, tan: e.target.value.toUpperCase() } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Deductor Name</label>
                <input type="text" value={row.deductorName} onChange={(e) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, deductorName: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Section</label>
                <select value={row.tdsSection} onChange={(e) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, tdsSection: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs">
                  {TDS_SECTION_SHORT_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Year</label>
                <select value={row.deductedYr} onChange={(e) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, deductedYr: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs">
                  {DEDUCTED_YEAR_SHORT_OPTIONS.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Head</label>
                <select value={row.headOfIncome} onChange={(e) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, headOfIncome: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs">
                  {HEAD_OF_INCOME_SHORT_OPTIONS.map((h) => <option key={h || 'blank'} value={h}>{h || 'Select'}</option>)}
                </select>
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button type="button" aria-label={`Remove TDS2 row ${idx + 1}`} onClick={() => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).filter((_, i) => i !== idx) })} className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              <div className="sm:col-span-4">
                <RupeeInput id={`tds2-gr-${idx}`} label="Gross Receipt" sectionTag="TDS2" value={row.grossReceipt} onChange={(v) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, grossReceipt: v } : x) })} />
              </div>
              <div className="sm:col-span-4">
                <RupeeInput id={`tds2-ded-${idx}`} label="TDS Deducted" sectionTag="TDS2" value={row.tdsDeducted} onChange={(v) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, tdsDeducted: v } : x) })} />
              </div>
              <div className="sm:col-span-4">
                <RupeeInput id={`tds2-clm-${idx}`} label="TDS Claimed" sectionTag="TDS2" value={row.tdsClaimed} onChange={(v) => onUpdate({ tds2Rows: (taxesPaid.tds2Rows ?? []).map((x, i) => i === idx ? { ...x, tdsClaimed: v } : x) })} />
              </div>
            </div>
          ))}
        </div>

        {/* TDS3 Rows (NO Aadhaar) */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">TDS3 · Form 16C / 26QC (Tenant PAN Only)</span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tds3Rows: [
                    ...(taxesPaid.tds3Rows ?? []),
                    {
                      panOfTenant: '',
                      nameOfTenant: '',
                      tdsSection: '194IB',
                      grossReceipt: 0,
                      deductedYr: DEDUCTED_YEAR_SHORT_OPTIONS[0] ?? '2025-26',
                      broughtFwdTds: 0,
                      tdsDeducted: 0,
                      tdsClaimed: 0,
                      headOfIncome: 'House Property',
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Plus className="h-3 w-3" strokeWidth={1.75} /> Add TDS3
            </button>
          </div>
          {(taxesPaid.tds3Rows ?? []).map((row, idx) => (
            <div key={`tds3-${idx}`} className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Tenant PAN</label>
                <input type="text" value={row.panOfTenant} onChange={(e) => onUpdate({ tds3Rows: (taxesPaid.tds3Rows ?? []).map((x, i) => i === idx ? { ...x, panOfTenant: e.target.value.toUpperCase() } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Tenant Name</label>
                <input type="text" value={row.nameOfTenant} onChange={(e) => onUpdate({ tds3Rows: (taxesPaid.tds3Rows ?? []).map((x, i) => i === idx ? { ...x, nameOfTenant: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-3">
                <RupeeInput id={`tds3-ded-${idx}`} label="TDS Deducted" sectionTag="TDS3" value={row.tdsDeducted} onChange={(v) => onUpdate({ tds3Rows: (taxesPaid.tds3Rows ?? []).map((x, i) => i === idx ? { ...x, tdsDeducted: v } : x) })} />
              </div>
              <div className="sm:col-span-3">
                <RupeeInput id={`tds3-clm-${idx}`} label="TDS Claimed" sectionTag="TDS3" value={row.tdsClaimed} onChange={(v) => onUpdate({ tds3Rows: (taxesPaid.tds3Rows ?? []).map((x, i) => i === idx ? { ...x, tdsClaimed: v } : x) })} />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button type="button" aria-label={`Remove TDS3 row ${idx + 1}`} onClick={() => onUpdate({ tds3Rows: (taxesPaid.tds3Rows ?? []).filter((_, i) => i !== idx) })} className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>

        {/* TCS Rows */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">TCS · Tax Collected at Source</span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  tcsRows: [
                    ...(taxesPaid.tcsRows ?? []),
                    {
                      tan: '',
                      collectorName: '',
                      grossAmt: 0,
                      collectedYr: DEDUCTED_YEAR_SHORT_OPTIONS[0] ?? '2025-26',
                      totalTcs: 0,
                      tcsClaimed: 0,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Plus className="h-3 w-3" strokeWidth={1.75} /> Add TCS
            </button>
          </div>
          {(taxesPaid.tcsRows ?? []).map((row, idx) => (
            <div key={`tcs-${idx}`} className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">TAN</label>
                <input type="text" value={row.tan} onChange={(e) => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).map((x, i) => i === idx ? { ...x, tan: e.target.value.toUpperCase() } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Collector Name</label>
                <input type="text" value={row.collectorName} onChange={(e) => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).map((x, i) => i === idx ? { ...x, collectorName: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Year</label>
                <select value={row.collectedYr} onChange={(e) => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).map((x, i) => i === idx ? { ...x, collectedYr: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs">
                  {DEDUCTED_YEAR_SHORT_OPTIONS.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <RupeeInput id={`tcs-tot-${idx}`} label="Total TCS" sectionTag="TCS" value={row.totalTcs} onChange={(v) => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).map((x, i) => i === idx ? { ...x, totalTcs: v } : x) })} />
              </div>
              <div className="sm:col-span-2">
                <RupeeInput id={`tcs-clm-${idx}`} label="Claimed" sectionTag="TCS" value={row.tcsClaimed} onChange={(v) => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).map((x, i) => i === idx ? { ...x, tcsClaimed: v } : x) })} />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button type="button" aria-label={`Remove TCS row ${idx + 1}`} onClick={() => onUpdate({ tcsRows: (taxesPaid.tcsRows ?? []).filter((_, i) => i !== idx) })} className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>

        {/* Challan 280 Rows */}
        <div className="border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="micro-label text-[10px] text-[var(--text-secondary)]">Challan 280 · Advance &amp; Self-Assessment Tax</span>
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  challanRows: [
                    ...(taxesPaid.challanRows ?? []),
                    { bsrCode: '', depositDate: '', serialNo: '', amount: 0 },
                  ],
                })
              }
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)]"
            >
              <Plus className="h-3 w-3" strokeWidth={1.75} /> Add Challan
            </button>
          </div>
          {(taxesPaid.challanRows ?? []).map((row, idx) => (
            <div key={`ch-${idx}`} className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-12 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">BSR Code</label>
                <input type="text" placeholder="0510002" value={row.bsrCode} onChange={(e) => onUpdate({ challanRows: (taxesPaid.challanRows ?? []).map((x, i) => i === idx ? { ...x, bsrCode: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Deposit Date (DD-MMM-YYYY)</label>
                <input type="text" placeholder="15-Mar-2026" value={row.depositDate} onChange={(e) => onUpdate({ challanRows: (taxesPaid.challanRows ?? []).map((x, i) => i === idx ? { ...x, depositDate: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-2 flex flex-col gap-1">
                <label className="text-[11px] text-[var(--text-secondary)]">Serial No.</label>
                <input type="text" placeholder="04821" value={row.serialNo} onChange={(e) => onUpdate({ challanRows: (taxesPaid.challanRows ?? []).map((x, i) => i === idx ? { ...x, serialNo: e.target.value } : x) })} className="w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs tabular-nums" />
              </div>
              <div className="sm:col-span-4">
                <RupeeInput id={`ch-amt-${idx}`} label="Amount" sectionTag="IT" value={row.amount} onChange={(v) => onUpdate({ challanRows: (taxesPaid.challanRows ?? []).map((x, i) => i === idx ? { ...x, amount: v } : x) })} />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button type="button" aria-label={`Remove Challan row ${idx + 1}`} onClick={() => onUpdate({ challanRows: (taxesPaid.challanRows ?? []).filter((_, i) => i !== idx) })} className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Net Payable vs Refund Reconciliation */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3.5">
          Final Settlement Position (After {formatINR(result.newRegime.totalTaxesPaid)} Paid)
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {[
            { title: 'New Regime (Default)', liability: result.newRegime.totalTaxLiability, net: newNet },
            { title: 'Old Regime', liability: result.oldRegime.totalTaxLiability, net: oldNet },
          ].map((item) => {
            const isRefund = item.net < 0;
            const isSettled = item.net === 0;
            return (
              <div
                key={item.title}
                className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4"
              >
                <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                  {item.title}
                </div>
                <div className="mt-2 flex items-baseline justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Total Tax Liability</span>
                  <span className="font-semibold tabular-nums">{formatINR(item.liability)}</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Less: Prepaid Taxes</span>
                  <span className="font-semibold tabular-nums text-[var(--success)]">
                    −{formatINR(result.newRegime.totalTaxesPaid)}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between border-t border-[var(--border)] pt-2.5">
                  <span className="micro-label text-[10px] text-[var(--text-primary)]">
                    {isRefund ? 'REFUND DUE' : isSettled ? 'SETTLED' : 'NET TAX PAYABLE'}
                  </span>
                  <span
                    className={`font-display text-lg font-extrabold tabular-nums ${
                      isRefund
                        ? 'text-[var(--success)]'
                        : isSettled
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--warning)]'
                    }`}
                  >
                    {formatINR(Math.abs(item.net))}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
