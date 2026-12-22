import React from 'react';
import { TaxComparisonResult, TaxesPaidInput } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';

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
          </div>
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
