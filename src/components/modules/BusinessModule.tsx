import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { BusinessInput, TaxComparisonResult } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';

interface BusinessModuleProps {
  business: BusinessInput;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<BusinessInput>) => void;
}

export function BusinessModule({ business, result, onUpdate }: BusinessModuleProps) {
  const newRes = result.newRegime;
  const isItr4 = result.itr.form === 'ITR-4 (Sugam)';
  const isItr3 = result.itr.form === 'ITR-3';
  const upgradeReason =
    result.itr.reasons.find(
      (r) => !r.toLowerCase().startsWith('presumptive business/profession income'),
    ) ?? result.itr.reasons[0];

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">HEAD 03 · PGBP · SEC 28–44ADA</div>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Business, Profession & F&O
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Presumptive taxation (44ADA / 44AD), Non-Speculative F&O trading, Speculative Intraday Equity, and Regular Books.
        </p>

        {/* Live ITR Form Eligibility Pill */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {isItr4 ? (
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--success)]/40 bg-[var(--success-soft)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--success)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>RECOMMENDED: ITR-4 (SUGAM)</span>
            </div>
          ) : isItr3 ? (
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--warning)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>
                UPGRADED TO ITR-3{upgradeReason ? ` · ${upgradeReason}` : ''}
              </span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
              <span>RECOMMENDED: {result.itr.form.toUpperCase()}</span>
            </div>
          )}
        </div>
      </div>

      {/* ITD Portal Business Identity Metadata (PartA_GEN2.NatOfBus) */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            ITD Business Identity (Nature of Business)
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Mandatory portal metadata for Save &amp; Confirm in ITR-3 / ITR-4 (PartA_GEN2.NatOfBus).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="biz-itd-code" className="text-[13px] font-medium text-[var(--text-primary)]">
              Business Code
            </label>
            <input
              id="biz-itd-code"
              type="text"
              placeholder="14001"
              value={business.businessCode ?? ''}
              onChange={(e) => onUpdate({ businessCode: e.target.value })}
              className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
            <span className="text-[11px] text-[var(--text-secondary)]">14001 IT/Consultancy · 13010 Trading</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="biz-itd-trade-name" className="text-[13px] font-medium text-[var(--text-primary)]">
              Trade Name
            </label>
            <input
              id="biz-itd-trade-name"
              type="text"
              placeholder="SELF CONSULTANCY"
              value={business.tradeName ?? ''}
              onChange={(e) => onUpdate({ tradeName: e.target.value })}
              className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
            <span className="text-[11px] text-[var(--text-secondary)]">Registered trade or self name</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="biz-itd-desc" className="text-[13px] font-medium text-[var(--text-primary)]">
              Business Description
            </label>
            <input
              id="biz-itd-desc"
              type="text"
              placeholder="IT and Financial Consultancy"
              value={business.businessDescription ?? ''}
              onChange={(e) => onUpdate({ businessDescription: e.target.value })}
              className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
            />
            <span className="text-[11px] text-[var(--text-secondary)]">Short nature of activity</span>
          </div>
        </div>
      </section>

      {/* 44ADA Presumptive Profession */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Sec 44ADA · Presumptive Profession
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Consultants, engineers, doctors, CAs, designers, freelancers (gross receipts up to ₹75 Lakh).
            </p>
          </div>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
            Taxable Profit: {formatINR(newRes.business44ADA)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <RupeeInput
              id="biz-44ada-gross"
              label="Gross Professional Receipts"
              sectionTag="SEC 44ADA"
              hint="Minimum 50% deemed taxable profit"
              value={business.grossReceipts44ADA}
              onChange={(v) => onUpdate({ grossReceipts44ADA: v })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="biz-44ada-pct"
              className="text-[13px] font-medium text-[var(--text-primary)]"
            >
              Declared Profit % (≥ 50%)
            </label>
            <div className="flex items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
              <input
                id="biz-44ada-pct"
                type="number"
                min={50}
                max={100}
                step={1}
                value={business.profitPercent44ADA}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  onUpdate({
                    profitPercent44ADA: Number.isFinite(num) ? Math.max(50, Math.min(100, num)) : 50,
                  });
                }}
                className="w-full bg-transparent py-2.5 text-[15px] font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none"
              />
              <span className="font-display text-xs font-bold text-[var(--text-secondary)]">%</span>
            </div>
            <span className="text-[11px] text-[var(--text-secondary)]">Statutory floor is 50%</span>
          </div>
        </div>
      </section>

      {/* 44AD Presumptive Business */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Sec 44AD · Presumptive Business
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              6% deemed profit on digital/banking receipts · 8% deemed profit on cash/other turnover.
            </p>
          </div>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
            Taxable Profit: {formatINR(newRes.business44AD)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="biz-44ad-digital"
            label="Digital / Banking Turnover (6%)"
            sectionTag="6% DEEMED"
            value={business.digitalReceipts44AD}
            onChange={(v) => onUpdate({ digitalReceipts44AD: v })}
          />
          <RupeeInput
            id="biz-44ad-cash"
            label="Cash / Non-Digital Turnover (8%)"
            sectionTag="8% DEEMED"
            value={business.cashReceipts44AD}
            onChange={(v) => onUpdate({ cashReceipts44AD: v })}
          />
        </div>
      </section>

      {/* F&O Trading & Intraday Speculative */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            F&O Trading, Intraday Equity & Regular Books
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Prefix with a minus sign (−) for net losses. F&O loss offsets non-salary heads; Intraday loss is strictly isolated.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <RupeeInput
            id="biz-fno-pnl"
            label="F&O Trading Net P&L (Non-Speculative)"
            sectionTag="SEC 43(5)"
            allowNegative
            hint="Use negative (−) for loss. Sets off against non-salary heads only."
            value={business.fnoNetPnl}
            onChange={(v) => onUpdate({ fnoNetPnl: v })}
          />
          <RupeeInput
            id="biz-fno-exp"
            label="F&O Deductible Brokerage, STT & Charges"
            sectionTag="EXPENSES"
            hint="Deducted directly from F&O P&L"
            value={business.fnoExpenses}
            onChange={(v) => onUpdate({ fnoExpenses: v })}
          />
          <RupeeInput
            id="biz-intraday"
            label="Intraday Equity Net P&L (Speculative)"
            sectionTag="SPECULATIVE"
            allowNegative
            hint="Profit taxed at slab; loss isolated for 4-year carry-forward"
            value={business.intradayNetPnl}
            onChange={(v) => onUpdate({ intradayNetPnl: v })}
          />
          <RupeeInput
            id="biz-regular"
            label="Regular Business Books Net Profit / (Loss)"
            sectionTag="AUDITED / REGULAR"
            allowNegative
            hint="Net profit as per Profit & Loss account"
            value={business.regularBooksNetProfit}
            onChange={(v) => onUpdate({ regularBooksNetProfit: v })}
          />
          <RupeeInput
            id="biz-fno-turnover"
            label="F&O Absolute Turnover (Sec 44AB Audit Check)"
            sectionTag="SEC 63 (44AB)"
            hint="Sum of |Profit| + |Loss| per contract (auto-filled by Zerodha P&L import)"
            value={business.fnoAbsoluteTurnover}
            onChange={(v) => onUpdate({ fnoAbsoluteTurnover: v })}
          />
        </div>

        {/* Sec 44AB Tax Audit Scrutiny Banner */}
        {business.fnoAbsoluteTurnover > 0 && (
          <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                SEC 44AB F&amp;O TAX AUDIT MONITOR
              </span>
              <span className="font-display text-xs font-bold tabular-nums text-[var(--text-primary)]">
                Turnover: {formatINR(business.fnoAbsoluteTurnover)}
              </span>
            </div>
            <p
              className={`mt-1 text-[11px] font-medium ${
                business.fnoAbsoluteTurnover > 10_00_00_000 ||
                business.fnoNetPnl - business.fnoExpenses < 0
                  ? 'text-[var(--warning)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {business.fnoAbsoluteTurnover > 10_00_00_000
                ? 'Audit Required: Digital F&O Absolute Turnover exceeds ₹10 Crore limit u/s 44AB(a).'
                : business.fnoNetPnl - business.fnoExpenses < 0
                  ? 'Scrutiny Flag: Net F&O loss declared. Maintain books u/s 44AA and verify Sec 44AB(e) audit applicability.'
                  : 'Within ₹10 Crore digital F&O turnover threshold (95%+ banking/electronic transactions).'}
            </p>
          </div>
        )}

        {/* Loss isolation & carry-forward statutory alerts */}
        {(newRes.losses.intradaySpeculativeLossCarryForward > 0 ||
          newRes.losses.fnoLossCarryForward > 0 ||
          newRes.losses.fnoLossAdjusted > 0) && (
          <div className="mt-5 flex flex-col gap-2 border-t border-[var(--border)] pt-4">
            {newRes.losses.fnoLossAdjusted > 0 && (
              <div className="flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                <span>
                  Non-Speculative Business/F&amp;O loss of{' '}
                  <strong className="tabular-nums">{formatINR(newRes.losses.fnoLossAdjusted)}</strong>{' '}
                  has been adjusted against non-salary income heads (Salary excluded u/s 71(2A)).
                </span>
              </div>
            )}
            {newRes.losses.fnoLossCarryForward > 0 && (
              <div className="flex items-start gap-2.5 text-xs text-[var(--warning)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
                <span>
                  Unabsorbed Non-Speculative Business/F&amp;O loss of{' '}
                  <strong className="tabular-nums">{formatINR(newRes.losses.fnoLossCarryForward)}</strong>{' '}
                  flagged for 8-year carry-forward (file ITR before due date).
                </span>
              </div>
            )}
            {newRes.losses.intradaySpeculativeLossCarryForward > 0 && (
              <div className="flex items-start gap-2.5 text-xs text-[var(--warning)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>
                  Speculative Intraday loss of{' '}
                  <strong className="tabular-nums">
                    {formatINR(newRes.losses.intradaySpeculativeLossCarryForward)}
                  </strong>{' '}
                  cannot offset F&amp;O, Salary, or other heads — isolated for 4-year carry-forward against future speculative profits.
                </span>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
