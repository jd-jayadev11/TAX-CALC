import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { VaultProfile } from '../state/vault';
import { computeFamilyConsolidatedReport } from '../engine/stage6Engine';
import { formatINR } from '../utils/formatters';

interface PrintableFamilyPacketProps {
  profiles: VaultProfile[];
}

/**
 * Dedicated A4 print-only Executive Family Tax Packet container.
 * Hidden on screen; isolated cleanly when printing with `body.print-mode-family-packet`.
 */
export function PrintableFamilyPacket({ profiles }: PrintableFamilyPacketProps) {
  const report = useMemo(() => computeFamilyConsolidatedReport(profiles), [profiles]);
  const generatedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div id="family-packet-print-root" className="family-packet-print-root" aria-hidden="true">
      <div className="p-8 font-body text-[#111827] bg-white">
        <div className="flex items-start justify-between border-b-2 border-[#111827] pb-4">
          <div>
            <div className="font-display text-[24px] font-extrabold tracking-tight">TAX CALC.</div>
            <div className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#4B5563]">
              Executive Family &amp; HUF Tax Packet · TY 2026–27 (AY 2027–28)
            </div>
          </div>
          <div className="text-right text-[11px] text-[#4B5563]">
            <div>Income-tax Act, 2025</div>
            <div>Generated: {generatedDate}</div>
            <div>{report.members.length} Profile(s) Consolidated</div>
          </div>
        </div>

        {/* Household Summary KPIs */}
        <div className="mt-5 grid grid-cols-4 gap-3">
          <div className="border border-[#D1D5DB] p-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#6B7280]">
              Combined Gross Income
            </div>
            <div className="mt-1 font-display text-[15px] font-extrabold tabular-nums">
              {formatINR(report.totalGrossIncome)}
            </div>
          </div>
          <div className="border border-[#D1D5DB] p-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#6B7280]">
              Optimal Total Tax
            </div>
            <div className="mt-1 font-display text-[15px] font-extrabold tabular-nums">
              {formatINR(report.totalRecommendedTax)}
            </div>
          </div>
          <div className="border border-[#D1D5DB] p-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#6B7280]">
              Regime Savings
            </div>
            <div className="mt-1 font-display text-[15px] font-extrabold text-[#15803D] tabular-nums">
              {formatINR(report.totalFamilySavings)}
            </div>
          </div>
          <div className="border border-[#D1D5DB] p-3">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#6B7280]">
              {report.totalNetPayable < 0 ? 'Net Refund' : 'Net Payable'}
            </div>
            <div className="mt-1 font-display text-[15px] font-extrabold tabular-nums">
              {formatINR(Math.abs(report.totalNetPayable))}
            </div>
          </div>
        </div>

        {/* Member Table */}
        <h2 className="mt-6 font-display text-[12px] font-extrabold uppercase tracking-wider text-[#111827]">
          1. Member-by-Member Regime &amp; Tax Summary
        </h2>
        <table className="mt-2 w-full border-collapse text-[11px] tabular-nums">
          <thead>
            <tr className="bg-[#F3F4F6] text-left">
              <th className="border border-[#D1D5DB] px-2.5 py-2">Profile</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2">Entity / Form</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">GTI</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">New Tax</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">Old Tax</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-center">Winner</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">DTAA FTC</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">Paid</th>
              <th className="border border-[#D1D5DB] px-2.5 py-2 text-right">Net Due/(Ref)</th>
            </tr>
          </thead>
          <tbody>
            {report.members.map((m) => (
              <tr key={m.profileId}>
                <td className="border border-[#D1D5DB] px-2.5 py-2 font-bold">
                  {m.name}
                  {m.hasScheduleFA ? ' [FA]' : ''}
                  {m.hasScheduleAL ? ' [AL]' : ''}
                </td>
                <td className="border border-[#D1D5DB] px-2.5 py-2">
                  {m.entityType.toUpperCase()} · {m.itrForm.split(' ')[0]}
                </td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right">{formatINR(m.grossTotalIncome)}</td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right">{formatINR(m.newTax)}</td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right">{formatINR(m.oldTax)}</td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-center uppercase font-bold">
                  {m.recommendedRegime}
                </td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right">{formatINR(m.dtaaCredit)}</td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right">{formatINR(m.taxesPaid)}</td>
                <td className="border border-[#D1D5DB] px-2.5 py-2 text-right font-bold">
                  {m.netPayable < 0 ? `(${formatINR(Math.abs(m.netPayable))})` : formatINR(m.netPayable)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Advisory Summary */}
        {report.tips.length > 0 && (
          <>
            <h2 className="mt-6 font-display text-[12px] font-extrabold uppercase tracking-wider text-[#111827]">
              2. Tax-Splitting &amp; Optimization Notes
            </h2>
            <div className="mt-2 space-y-2">
              {report.tips.map((tip) => (
                <div key={tip.id} className="border border-[#D1D5DB] p-2.5 text-[11px]">
                  <div className="flex items-center justify-between font-bold">
                    <span>{tip.title}</span>
                    <span>Est. Impact: {formatINR(tip.estimatedBenefit)}</span>
                  </div>
                  <div className="mt-0.5 text-[#374151]">{tip.detail}</div>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="mt-8 border-t border-[#D1D5DB] pt-3 text-[9.5px] text-[#6B7280]">
          Prepared 100% locally in browser memory via TAX CALC. Deterministic Engine. Zero data uploaded to external servers. Verify disclosures against official Form 16, AIS/TIS, Form 26AS, and Form 67 before filing on eportal.incometax.gov.in.
        </div>
      </div>
    </div>,
    document.body,
  );
}
