import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Printer,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  HraCalculatorInput,
  RentPaymentMode,
  RentReceiptFrequency,
  TaxInputState,
} from '../engine/types';
import { evaluateHraCompliance } from '../engine/advisoryEngine';
import { formatINR } from '../utils/formatters';
import { printDocument } from '../utils/printDocument';

interface HraRentReceiptGeneratorProps {
  state: TaxInputState;
  onUpdateHra: (patch: Partial<HraCalculatorInput>) => void;
}

const PAYMENT_MODES: RentPaymentMode[] = ['UPI', 'Bank Transfer', 'Cheque', 'Cash'];

interface ReceiptPeriod {
  number: string;
  periodLabel: string;
  receiptDate: string;
  amount: number;
}

const MONTHLY_PERIODS = [
  { num: 'RR-01', label: '01 Apr 2026 to 30 Apr 2026', date: '01 May 2026' },
  { num: 'RR-02', label: '01 May 2026 to 31 May 2026', date: '01 Jun 2026' },
  { num: 'RR-03', label: '01 Jun 2026 to 30 Jun 2026', date: '01 Jul 2026' },
  { num: 'RR-04', label: '01 Jul 2026 to 31 Jul 2026', date: '01 Aug 2026' },
  { num: 'RR-05', label: '01 Aug 2026 to 31 Aug 2026', date: '01 Sep 2026' },
  { num: 'RR-06', label: '01 Sep 2026 to 30 Sep 2026', date: '01 Oct 2026' },
  { num: 'RR-07', label: '01 Oct 2026 to 31 Oct 2026', date: '01 Nov 2026' },
  { num: 'RR-08', label: '01 Nov 2026 to 30 Nov 2026', date: '01 Dec 2026' },
  { num: 'RR-09', label: '01 Dec 2026 to 31 Dec 2026', date: '01 Jan 2027' },
  { num: 'RR-10', label: '01 Jan 2027 to 31 Jan 2027', date: '01 Feb 2027' },
  { num: 'RR-11', label: '01 Feb 2027 to 28 Feb 2027', date: '01 Mar 2027' },
  { num: 'RR-12', label: '01 Mar 2027 to 31 Mar 2027', date: '31 Mar 2027' },
];

const QUARTERLY_PERIODS = [
  { num: 'RR-Q1', label: '01 Apr 2026 to 30 Jun 2026 (Q1)', date: '30 Jun 2026' },
  { num: 'RR-Q2', label: '01 Jul 2026 to 30 Sep 2026 (Q2)', date: '30 Sep 2026' },
  { num: 'RR-Q3', label: '01 Oct 2026 to 31 Dec 2026 (Q3)', date: '31 Dec 2026' },
  { num: 'RR-Q4', label: '01 Jan 2027 to 31 Mar 2027 (Q4)', date: '31 Mar 2027' },
];

export function HraRentReceiptGenerator({
  state,
  onUpdateHra,
}: HraRentReceiptGeneratorProps) {
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const hra = state.hra;

  const compliance = useMemo(() => evaluateHraCompliance(state), [state]);

  const receipts: ReceiptPeriod[] = useMemo(() => {
    const annual = Math.max(0, hra.annualRentPaid);
    if (hra.receiptFrequency === 'quarterly') {
      const qAmt = Math.round(annual / 4);
      return QUARTERLY_PERIODS.map((p, idx) => ({
        number: p.num,
        periodLabel: p.label,
        receiptDate: p.date,
        amount: idx === 3 ? Math.max(0, annual - qAmt * 3) : qAmt,
      }));
    }
    const mAmt = Math.round(annual / 12);
    return MONTHLY_PERIODS.map((p, idx) => ({
      number: p.num,
      periodLabel: p.label,
      receiptDate: p.date,
      amount: idx === 11 ? Math.max(0, annual - mAmt * 11) : mAmt,
    }));
  }, [hra.annualRentPaid, hra.receiptFrequency]);

  const handlePrintReceipts = () => {
    printDocument(
      'hra-rent-receipts-print-root',
      'TAX CALC. — House Rent Receipts FY 2026–27',
      'rent-receipts',
    );
  };

  const tenantDisplay = hra.tenantName.trim() || '[Tenant Name]';
  const landlordDisplay = hra.landlordName.trim() || '[Landlord Name]';
  const panDisplay = hra.landlordPan.trim().toUpperCase() || '[Landlord PAN]';
  const addressDisplay = hra.propertyAddress.trim() || '[Rental Property Address]';
  const show194IBSection = compliance.monthlyRent > 50_000;

  return (
    <div className="mt-5 flex flex-col gap-4 border-t border-[var(--border)] pt-5">
      {/* Compliance Trigger 1: Annual Rent > ₹1,00,000 => Landlord PAN Mandatory */}
      {compliance.panRequired && (
        <div
          className={`rounded-[var(--radius-control)] border p-4 ${
            compliance.panValidFormat
              ? 'border-[var(--success)] bg-[var(--success-soft)]'
              : 'border-[var(--warning)] bg-[var(--warning-soft)]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              {compliance.panValidFormat ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                  strokeWidth={1.75}
                />
              ) : (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"
                  strokeWidth={1.75}
                />
              )}
              <div>
                <div
                  className={`font-display text-xs font-extrabold uppercase tracking-wider ${
                    compliance.panValidFormat ? 'text-[var(--success)]' : 'text-[var(--warning)]'
                  }`}
                >
                  {compliance.panValidFormat
                    ? 'LANDLORD PAN VALIDATED FOR HRA CLAIM'
                    : 'LANDLORD PAN MANDATORY FOR HRA CLAIM (ANNUAL RENT > ₹1,00,000)'}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-primary)]">
                  Annual rent is{' '}
                  <strong className="tabular-nums">{formatINR(compliance.annualRent)}</strong> (
                  <span className="tabular-nums">{formatINR(compliance.monthlyRent)}</span>/month).
                  Employer payroll &amp; ITR require Landlord Name and valid 10-character PAN (format{' '}
                  <code className="font-mono text-[11px]">AAAAA9999A</code>).
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hra-landlord-name"
                className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]"
              >
                Landlord Full Name
              </label>
              <input
                id="hra-landlord-name"
                type="text"
                placeholder="e.g., Rajesh Kumar Sharma"
                value={hra.landlordName}
                onChange={(e) => onUpdateHra({ landlordName: e.target.value })}
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hra-landlord-pan"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-primary)]"
                >
                  Landlord PAN
                </label>
                {compliance.panProvided && (
                  <span
                    className={`font-display text-[10px] font-bold tracking-wider uppercase ${
                      compliance.panValidFormat ? 'text-[var(--success)]' : 'text-[var(--danger)]'
                    }`}
                  >
                    {compliance.panValidFormat ? 'VALID FORMAT' : 'INVALID FORMAT'}
                  </span>
                )}
              </div>
              <input
                id="hra-landlord-pan"
                type="text"
                maxLength={10}
                placeholder="ABCDE1234F"
                value={hra.landlordPan}
                onChange={(e) =>
                  onUpdateHra({ landlordPan: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })
                }
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 font-mono text-sm uppercase tracking-wider text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Compliance Trigger 2: Monthly Rent > ₹50,000 => Sec 393(1) Sl. 2(i) (194-IB) 2% Rent TDS */}
      {show194IBSection && (
        <div
          className={`rounded-[var(--radius-control)] border p-4 ${
            compliance.tds194IBTriggered
              ? 'border-[var(--danger)] bg-[var(--danger-soft)]'
              : 'border-[var(--success)] bg-[var(--success-soft)]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {compliance.tds194IBTriggered ? (
              <ShieldAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]"
                strokeWidth={1.75}
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                strokeWidth={1.75}
              />
            )}
            <div className="min-w-0 flex-1">
              <div
                className={`font-display text-xs font-extrabold uppercase tracking-wider ${
                  compliance.tds194IBTriggered ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                }`}
              >
                {compliance.tds194IBTriggered
                  ? 'SEC 393(1) SL. 2(i) (194-IB) RENT TDS ALERT — DEDUCT 2% TDS'
                  : 'CO-OWNER SPLIT APPLIED — PER-OWNER RENT ≤ ₹50,000/MO (NO 194-IB TDS)'}
              </div>

              {compliance.tds194IBTriggered ? (
                <div className="mt-1.5 flex flex-col gap-1.5 text-xs text-[var(--text-primary)]">
                  <p>
                    Effective monthly rent per landlord is{' '}
                    <strong className="tabular-nums">
                      {formatINR(compliance.effectiveMonthlyRentPerOwner)}
                    </strong>{' '}
                    (&gt; ₹50,000/month). Deduct{' '}
                    <strong className="font-display text-sm tabular-nums text-[var(--danger)]">
                      {formatINR(compliance.annualTdsAt2Percent)}
                    </strong>{' '}
                    (2% of annual rent {formatINR(compliance.annualRent)}) in March (or last month of tenancy) and deposit via <strong>Form 26QC</strong> within 30 days, then issue <strong>Form 16C</strong>.
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    <strong className="text-[var(--danger)]">Warning (Sec 206AA):</strong> If Landlord PAN is absent/invalid, TDS rate jumps to <strong>20%</strong>, statutorily capped at last month&apos;s rent (
                    <strong className="tabular-nums">
                      {formatINR(compliance.annualTdsWithoutPan20PercentCapped)}
                    </strong>
                    ).
                  </p>
                </div>
              ) : (
                <p className="mt-1 text-xs text-[var(--text-primary)]">
                  Split across <strong>{hra.coOwnerCount} co-owners</strong>, rent per co-owner is{' '}
                  <strong className="tabular-nums">
                    {formatINR(compliance.effectiveMonthlyRentPerOwner)}/month
                  </strong>{' '}
                  (≤ ₹50,000 threshold). Ensure separate rent payments and co-owner PAN records match the lease deed.
                </p>
              )}

              {/* Co-Owner Split Toggle */}
              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-3">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hra.coOwnerSplit}
                    onChange={(e) => onUpdateHra({ coOwnerSplit: e.target.checked })}
                    className="h-4 w-4 accent-[var(--accent)] rounded"
                  />
                  <Users className="h-3.5 w-3.5 text-[var(--text-primary)]" strokeWidth={1.75} />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Co-Owner Split Toggle (Property owned jointly)
                  </span>
                </label>

                {hra.coOwnerSplit && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Co-Owners:
                    </span>
                    {[2, 3, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => onUpdateHra({ coOwnerCount: count })}
                        aria-pressed={hra.coOwnerCount === count}
                        className={`rounded px-2 py-0.5 font-display text-[11px] font-bold tabular-nums border transition-colors ${
                          hra.coOwnerCount === count
                            ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-contrast)]'
                            : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Zero-Server Printable 12-Month Rent Receipt Generator */}
      <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)]">
        <button
          type="button"
          onClick={() => setGeneratorOpen((v) => !v)}
          aria-expanded={generatorOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
            <div>
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Printable 12-Month / Quarterly Rent Receipt Generator
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                100% client-side formal HRA proof pack with ₹1 revenue stamp box &amp; landlord signature block.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-display text-[10px] font-bold tracking-wider text-[var(--accent)]">
              {generatorOpen ? 'HIDE' : 'OPEN TOOL'}
            </span>
            {generatorOpen ? (
              <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            )}
          </div>
        </button>

        {generatorOpen && (
          <div className="border-t border-[var(--border)] p-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="rr-tenant"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Tenant Name
                </label>
                <input
                  id="rr-tenant"
                  type="text"
                  placeholder="e.g., Ananya Verma"
                  value={hra.tenantName}
                  onChange={(e) => onUpdateHra({ tenantName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="rr-landlord"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Landlord Name
                </label>
                <input
                  id="rr-landlord"
                  type="text"
                  placeholder="e.g., Rajesh Kumar Sharma"
                  value={hra.landlordName}
                  onChange={(e) => onUpdateHra({ landlordName: e.target.value })}
                  className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="rr-pan"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Landlord PAN (Mandatory if &gt; ₹1L/yr)
                </label>
                <input
                  id="rr-pan"
                  type="text"
                  maxLength={10}
                  placeholder="ABCDE1234F"
                  value={hra.landlordPan}
                  onChange={(e) =>
                    onUpdateHra({
                      landlordPan: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                    })
                  }
                  className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 font-mono text-sm uppercase tracking-wider text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="rr-mode"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Payment Mode
                </label>
                <select
                  id="rr-mode"
                  value={hra.paymentMode}
                  onChange={(e) => onUpdateHra({ paymentMode: e.target.value as RentPaymentMode })}
                  className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="rr-address"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Rental Property Address
                </label>
                <input
                  id="rr-address"
                  type="text"
                  placeholder="Flat 402, Indiranagar 100ft Road, Bengaluru - 560038"
                  value={hra.propertyAddress}
                  onChange={(e) => onUpdateHra({ propertyAddress: e.target.value })}
                  className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            {/* Frequency Toggle + Print Action */}
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-[var(--border)] pt-4">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
                <div
                  role="group"
                  aria-label="Receipt frequency"
                  className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-0.5"
                >
                  {(
                    [
                      { id: 'monthly', label: '12 MONTHLY' },
                      { id: 'quarterly', label: '4 QUARTERLY' },
                    ] as { id: RentReceiptFrequency; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateHra({ receiptFrequency: opt.id })}
                      aria-pressed={hra.receiptFrequency === opt.id}
                      className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-2.5 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                        hra.receiptFrequency === opt.id
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                  FY 2026–27 · {formatINR(compliance.monthlyRent)}/mo
                </span>
              </div>

              <button
                type="button"
                disabled={hra.annualRentPaid <= 0}
                onClick={handlePrintReceipts}
                className="inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-[11px] font-bold tracking-wider leading-none uppercase text-[var(--accent-contrast)] transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                Print {hra.receiptFrequency === 'monthly' ? '12' : '4'} Rent Receipts
              </button>
            </div>

            {/* Live Compact Preview of Receipt #1 */}
            {receipts.length > 0 && hra.annualRentPaid > 0 && (
              <div className="mt-4 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
                  <span className="font-display text-[11px] font-extrabold tracking-widest uppercase text-[var(--text-primary)]">
                    LIVE PREVIEW · RECEIPT {receipts[0].number} OF {receipts.length}
                  </span>
                  <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                    Date: {receipts[0].receiptDate}
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
                  Received sum of{' '}
                  <strong className="font-display tabular-nums">
                    {formatINR(receipts[0].amount)}
                  </strong>{' '}
                  from <strong>{tenantDisplay}</strong> towards residential house rent for property
                  situated at <strong>{addressDisplay}</strong> for the period{' '}
                  <strong>{receipts[0].periodLabel}</strong> via <strong>{hra.paymentMode}</strong>.
                </p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3 pt-2">
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    <div>
                      Landlord: <strong className="text-[var(--text-primary)]">{landlordDisplay}</strong>
                    </div>
                    <div>
                      PAN:{' '}
                      <strong className="font-mono text-[var(--text-primary)]">{panDisplay}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div
                      className={`border px-2.5 py-1.5 text-center text-[9px] font-bold uppercase tracking-wider leading-tight ${
                        hra.paymentMode === 'Cash' && receipts[0].amount > 5_000
                          ? 'border-[var(--warning)] text-[var(--warning)]'
                          : 'border-[var(--border)] text-[var(--text-secondary)]'
                      }`}
                    >
                      AFFIX ₹1 REVENUE STAMP
                      <br />
                      IF CASH &gt; ₹5,000
                    </div>
                    <div className="border-t border-[var(--border)] pt-1 text-[10px] text-[var(--text-secondary)] min-w-[110px] text-center">
                      Landlord Signature
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dedicated Print-Only Portal mounted directly on document.body */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="hra-rent-receipts-print-root" className="rent-receipts-print-root" aria-hidden="true">
            <div className="mb-4 border-b-2 border-black pb-2 flex items-baseline justify-between">
              <div>
                <div className="font-display text-base font-extrabold tracking-tight uppercase">
                  HOUSE RENT RECEIPTS — FINANCIAL YEAR 2026–27
                </div>
                <div className="text-xs text-zinc-700">
                  Generated locally via TAX CALC. · Sec 10(13A) / Income Tax Act, 2025 HRA Proof Pack
                </div>
              </div>
              <div className="text-right text-xs font-semibold tabular-nums">
                Annual Rent: {formatINR(hra.annualRentPaid)} ({hra.receiptFrequency === 'monthly' ? '12 Monthly' : '4 Quarterly'})
              </div>
            </div>

            <div className="flex flex-col gap-4">
              {receipts.map((rec) => (
                <div
                  key={rec.number}
                  className="rent-receipt-card rounded border border-zinc-800 p-4"
                >
                  <div className="flex items-center justify-between border-b border-zinc-300 pb-2">
                    <div className="font-display text-xs font-extrabold tracking-widest uppercase">
                      RENT RECEIPT · {rec.number}
                    </div>
                    <div className="text-xs font-semibold tabular-nums">
                      Date: {rec.receiptDate}
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-zinc-900">
                    Received with thanks a sum of{' '}
                    <strong className="font-display text-sm tabular-nums">
                      {formatINR(rec.amount)}
                    </strong>{' '}
                    from <strong>{tenantDisplay}</strong> towards rent of the residential property
                    located at <strong>{addressDisplay}</strong> for the period{' '}
                    <strong>{rec.periodLabel}</strong> paid via <strong>{hra.paymentMode}</strong>.
                  </p>

                  <div className="mt-4 flex items-end justify-between gap-4 pt-2">
                    <div className="text-xs text-zinc-800 space-y-0.5">
                      <div>
                        <strong>Landlord Name:</strong> {landlordDisplay}
                      </div>
                      <div>
                        <strong>Landlord PAN:</strong>{' '}
                        <span className="font-mono uppercase">{panDisplay}</span>
                      </div>
                      <div>
                        <strong>Payment Mode:</strong> {hra.paymentMode}
                      </div>
                    </div>

                    <div className="flex items-end gap-5">
                      <div className="border border-dashed border-zinc-700 px-3 py-2 text-center text-[9px] font-bold uppercase tracking-wider leading-tight text-zinc-800">
                        AFFIX ₹1 REVENUE STAMP
                        <br />
                        IF CASH &gt; ₹5,000
                      </div>
                      <div className="min-w-[140px] border-t border-zinc-800 pt-1 text-center text-[10px] font-semibold text-zinc-800">
                        Signature of Landlord
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
