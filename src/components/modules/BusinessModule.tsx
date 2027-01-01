import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Plus, Trash2 } from 'lucide-react';
import { BusinessInput, TaxComparisonResult, TaxInputState } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';
import {
  BUSINESS_CODE_AD_OPTIONS,
  BUSINESS_CODE_ADA_OPTIONS,
  BUSINESS_CODE_AE_OPTIONS,
  EXEMPT_INCOME_CATEGORY_OPTIONS,
  EXEMPT_INCOME_SUBCATEGORY_OPTIONS,
  OWNED_LEASED_HIRED_OPTIONS,
} from '../../engine/itdPortalOptions';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function isoToItdDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return '';
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return '';
  return `${m[3]}-${MONTHS_SHORT[monthIdx]}-${m[1]}`;
}

function itdDateToIso(itd: string): string {
  const m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(itd.trim());
  if (!m) return '';
  const idx = MONTHS_SHORT.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (idx < 0) return '';
  return `${m[3]}-${String(idx + 1).padStart(2, '0')}-${m[1]}`;
}

const AD_CODE_PRIORITY_OPTIONS: readonly string[] = [
  '09022-Retail sale of other goods in specialized stores',
  '09028-General trade / Retail sale of other products n.e.c',
  '21010-Futures & Options trading',
  '05001-Manufacturing',
];

const AD_CODE_DATALIST_OPTIONS: readonly string[] = [
  ...AD_CODE_PRIORITY_OPTIONS,
  ...BUSINESS_CODE_AD_OPTIONS.filter(
    (opt) => !AD_CODE_PRIORITY_OPTIONS.some((p) => p.slice(0, 5) === opt.slice(0, 5)),
  ),
];

const ADA_CODE_PRIORITY_OPTIONS: readonly string[] = [
  '14001-Software development',
  '16003-Tax consultancy',
  '16005-Financial consultancy',
  '16001-Legal profession',
  '16002-Accounting, book-keeping and auditing profession',
  '15001-Medical profession',
  '16004-Engineering and technical consultancy',
  '16006-Architectural profession',
  '16007-Interior decoration',
];

const ADA_CODE_DATALIST_OPTIONS: readonly string[] = [
  ...ADA_CODE_PRIORITY_OPTIONS,
  ...BUSINESS_CODE_ADA_OPTIONS.filter(
    (opt) => !ADA_CODE_PRIORITY_OPTIONS.some((p) => p.split('-')[0] === opt.split('-')[0]),
  ),
];

const AE_CODE_OPTIONS: readonly string[] = BUSINESS_CODE_AE_OPTIONS.some((o) => o.startsWith('11008'))
  ? BUSINESS_CODE_AE_OPTIONS
  : ['11008-Freight transport by road', ...BUSINESS_CODE_AE_OPTIONS];

interface BusinessModuleProps {
  business: BusinessInput;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<BusinessInput>) => void;
  form10IEA?: TaxInputState['profile']['form10IEA'];
  onUpdateProfile?: (patch: Partial<TaxInputState['profile']>) => void;
}

export function BusinessModule({
  business,
  result,
  onUpdate,
  form10IEA,
  onUpdateProfile,
}: BusinessModuleProps) {
  const newRes = result.newRegime;
  const safeForm10IEA: NonNullable<TaxInputState['profile']['form10IEA']> = {
    filedEarlierAY: form10IEA?.filedEarlierAY ?? 'N',
    earlierAY: form10IEA?.earlierAY ?? '',
    earlierAckNo: form10IEA?.earlierAckNo ?? '',
    filedCurrAY: form10IEA?.filedCurrAY ?? 'N',
    currAYDate: form10IEA?.currAYDate ?? '',
    currAYAckNo: form10IEA?.currAYAckNo ?? '',
  };
  const isItr4 = result.itr.form === 'ITR-4 (Sugam)';
  const isItr3 = result.itr.form === 'ITR-3';
  const upgradeReason =
    result.itr.reasons.find(
      (r) => !r.toLowerCase().startsWith('presumptive business/profession income'),
    ) ?? result.itr.reasons[0];

  const has44AEData =
    (business.goodsCarriages44AE?.length ?? 0) > 0 ||
    Boolean(business.meta44AE?.nameOfBusiness || business.meta44AE?.description);
  const bpInit = business.businessParticulars;
  const hasDeiData =
    Boolean(
      bpInit &&
        Object.values(bpInit).some((v) => typeof v === 'number' && v !== 0),
    ) ||
    (business.gstTurnovers?.length ?? 0) > 0 ||
    (business.exemptIncomeRows?.length ?? 0) > 0;

  const [is44AEOpen, setIs44AEOpen] = useState(has44AEData);
  const [isDeiOpen, setIsDeiOpen] = useState(hasDeiData);

  const bankReceipts44ADA = Math.max(
    0,
    business.grossReceipts44ADA -
      (business.cashReceipts44ADA ?? 0) -
      (business.otherModeReceipts44ADA ?? 0),
  );
  const show10IeaDetails =
    safeForm10IEA.filedCurrAY === 'Y' || (isItr4 && result.recommendedRegime === 'old');
  const aeTotalPresumptive = (business.goodsCarriages44AE ?? []).reduce(
    (sum, item) => sum + (Number(item.presumptiveIncome) || 0),
    0,
  );
  const aeDefaultCode =
    AE_CODE_OPTIONS.find((o) => o.startsWith('11008')) ?? '11008';

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">BUSINESS &amp; FREELANCE</div>
        <h1 className="fluid-h1 mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)]">
          Freelance, Business &amp; F&amp;O
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Presumptive freelance (44ADA), small business (44AD), F&amp;O trading, and intraday stocks.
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

        <div className="auto-grid-cards-3">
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

      {/* Form 10-IEA Regime Election Metadata (ITD Portal — ITR-4 / ITR-3) */}
      {onUpdateProfile && (isItr4 || isItr3) && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <div className="border-b border-[var(--border)] pb-3 mb-4">
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {isItr4
                ? 'Form 10-IEA (Tax Regime Option for ITR-4)'
                : 'Form 10-IEA Regime Election Metadata (ITD Portal)'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Required for business/profession filers opting out of or re-entering the New Tax Regime (AY 2026–27).
            </p>
          </div>

          <div className="auto-grid-fields-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-10iea-earlier" className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Form 10-IEA (Earlier AY)
              </label>
              <select
                id="profile-10iea-earlier"
                value={safeForm10IEA.filedEarlierAY}
                onChange={(e) =>
                  onUpdateProfile({
                    form10IEA: {
                      ...safeForm10IEA,
                      filedEarlierAY:
                        e.target.value === 'Y'
                          ? 'Y'
                          : e.target.value === 'NA'
                            ? 'NA'
                            : 'N',
                    },
                  })
                }
                className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              >
                <option value="N">No (N)</option>
                <option value="Y">Yes (Y)</option>
                <option value="NA">Not Applicable (NA)</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="profile-10iea-curr" className="text-[12.5px] font-medium text-[var(--text-primary)]">
                Form 10-IEA (Current AY)
              </label>
              <select
                id="profile-10iea-curr"
                value={safeForm10IEA.filedCurrAY}
                onChange={(e) =>
                  onUpdateProfile({
                    form10IEA: {
                      ...safeForm10IEA,
                      filedCurrAY: e.target.value === 'Y' ? 'Y' : 'N',
                    },
                  })
                }
                className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
              >
                <option value="N">No (N)</option>
                <option value="Y">Yes (Y)</option>
              </select>
            </div>
            {show10IeaDetails && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="profile-10iea-date" className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    10-IEA Filing Date (DD-MMM-YYYY)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="profile-10iea-date"
                      type="text"
                      placeholder="15-Jul-2026"
                      value={safeForm10IEA.currAYDate}
                      onChange={(e) =>
                        onUpdateProfile({
                          form10IEA: {
                            ...safeForm10IEA,
                            currAYDate: e.target.value,
                          },
                        })
                      }
                      className="h-[40px] min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                    <input
                      id="profile-10iea-date-picker"
                      type="date"
                      aria-label="Pick Form 10-IEA filing date"
                      value={itdDateToIso(safeForm10IEA.currAYDate)}
                      onChange={(e) => {
                        const formatted = isoToItdDate(e.target.value);
                        if (formatted) {
                          onUpdateProfile({
                            form10IEA: {
                              ...safeForm10IEA,
                              currAYDate: formatted,
                            },
                          });
                        }
                      }}
                      className="h-[40px] w-[140px] shrink-0 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="profile-10iea-ack" className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    10-IEA Acknowledgement No. (15 digits)
                  </label>
                  <input
                    id="profile-10iea-ack"
                    type="text"
                    inputMode="numeric"
                    maxLength={15}
                    placeholder="123456789012345"
                    value={safeForm10IEA.currAYAckNo}
                    onChange={(e) =>
                      onUpdateProfile({
                        form10IEA: {
                          ...safeForm10IEA,
                          currAYAckNo: e.target.value.replace(/\D/g, '').slice(0, 15),
                        },
                      })
                    }
                    className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>
              </>
            )}
          </div>
          {isItr4 && result.recommendedRegime === 'old' && safeForm10IEA.filedCurrAY !== 'Y' && (
            <p className="mt-3 text-[11px] font-medium text-[var(--warning)]">
              Old Tax Regime is currently active/recommended — Form 10-IEA filing date and acknowledgement number are required to opt out of New Regime on the ITD portal.
            </p>
          )}
        </section>
      )}

      {/* 44ADA Presumptive Profession */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Sec 44ADA · Presumptive Profession
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              For doctors, engineers, CAs, designers &amp; freelancers (receipts up to ₹75 Lakh).
            </p>
          </div>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
            Taxable Profit: {formatINR(newRes.business44ADA)}
          </span>
        </div>

        <div className="auto-grid-fields-2">
          <div>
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
          {isItr4 && (
            <>
              <RupeeInput
                id="biz-44ada-cash"
                label="44ADA Cash Receipts"
                sectionTag="ITR-4"
                value={business.cashReceipts44ADA ?? 0}
                onChange={(v) => onUpdate({ cashReceipts44ADA: v })}
              />
              <RupeeInput
                id="biz-44ada-other"
                label="44ADA Any Other Mode Receipts"
                sectionTag="ITR-4"
                value={business.otherModeReceipts44ADA ?? 0}
                onChange={(v) => onUpdate({ otherModeReceipts44ADA: v })}
              />
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[var(--text-primary)]">
                    Computed Bank / Digital Receipts
                  </span>
                  <span className="micro-label text-[10px] text-[var(--accent)]">AUTO · ITR-4</span>
                </div>
                <div
                  id="biz-44ada-bank-computed"
                  className="flex h-[40px] items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 text-sm font-bold tabular-nums text-[var(--text-primary)]"
                >
                  <span>{formatINR(bankReceipts44ADA)}</span>
                  <span className="text-[10px] font-normal text-[var(--text-secondary)]">
                    max(0, gross − cash − other)
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ada-code" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44ADA Profession Code (ITD Portal)
                </label>
                <input
                  id="biz-44ada-code"
                  type="text"
                  list="itd-44ada-code-options"
                  placeholder="14001-Software development"
                  value={business.meta44ADA?.codeADA ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44ADA: {
                        nameOfBusiness: business.meta44ADA?.nameOfBusiness ?? business.tradeName ?? '',
                        codeADA: e.target.value,
                        description: business.meta44ADA?.description ?? business.businessDescription ?? '',
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
                <datalist id="itd-44ada-code-options">
                  {ADA_CODE_DATALIST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ada-name" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44ADA Practice / Trade Name
                </label>
                <input
                  id="biz-44ada-name"
                  type="text"
                  placeholder="Profession name"
                  value={business.meta44ADA?.nameOfBusiness ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44ADA: {
                        nameOfBusiness: e.target.value,
                        codeADA: business.meta44ADA?.codeADA ?? '',
                        description: business.meta44ADA?.description ?? '',
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ada-desc" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44ADA Profession Description
                </label>
                <input
                  id="biz-44ada-desc"
                  type="text"
                  placeholder="Short description"
                  value={business.meta44ADA?.description ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44ADA: {
                        nameOfBusiness: business.meta44ADA?.nameOfBusiness ?? '',
                        codeADA: business.meta44ADA?.codeADA ?? '',
                        description: e.target.value,
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
              </div>
            </>
          )}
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
              6% profit on digital receipts · 8% profit on cash receipts.
            </p>
          </div>
          <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
            Taxable Profit: {formatINR(newRes.business44AD)}
          </span>
        </div>

        <div className="auto-grid-fields-2">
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
          {isItr4 && (
            <>
              <RupeeInput
                id="biz-44ad-other"
                label="44AD Any Other Mode Receipts"
                sectionTag="ITR-4"
                value={business.otherModeReceipts44AD ?? 0}
                onChange={(v) => onUpdate({ otherModeReceipts44AD: v })}
              />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ad-code" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44AD Nature of Business Code (5-digit)
                </label>
                <input
                  id="biz-44ad-code"
                  type="text"
                  list="itd-44ad-code-options"
                  placeholder="09028-General trade"
                  value={business.meta44AD?.codeAD ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44AD: {
                        nameOfBusiness: business.meta44AD?.nameOfBusiness ?? '',
                        codeAD: e.target.value,
                        description: business.meta44AD?.description ?? '',
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-medium tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
                <datalist id="itd-44ad-code-options">
                  {AD_CODE_DATALIST_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Quick-select or type any 5-digit ITD code (e.g. 09022, 09028, 21010, 05001)
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ad-name" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44AD Trade / Business Name
                </label>
                <input
                  id="biz-44ad-name"
                  type="text"
                  placeholder="Trade name"
                  value={business.meta44AD?.nameOfBusiness ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44AD: {
                        nameOfBusiness: e.target.value,
                        codeAD: business.meta44AD?.codeAD ?? '',
                        description: business.meta44AD?.description ?? '',
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="biz-44ad-desc" className="text-[12px] font-medium text-[var(--text-primary)]">
                  44AD Business Description
                </label>
                <input
                  id="biz-44ad-desc"
                  type="text"
                  placeholder="Short description"
                  value={business.meta44AD?.description ?? ''}
                  onChange={(e) =>
                    onUpdate({
                      meta44AD: {
                        nameOfBusiness: business.meta44AD?.nameOfBusiness ?? '',
                        codeAD: business.meta44AD?.codeAD ?? '',
                        description: e.target.value,
                      },
                    })
                  }
                  className="h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                />
              </div>
            </>
          )}
        </div>
      </section>

      {/* Sec 44AE Goods Carriages (ITR-4, Collapsible) */}
      {isItr4 && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <div className={`flex flex-wrap items-center justify-between gap-2 ${is44AEOpen ? 'border-b border-[var(--border)] pb-3 mb-4' : ''}`}>
            <button
              type="button"
              aria-expanded={is44AEOpen}
              onClick={() => setIs44AEOpen((v) => !v)}
              className="flex items-center gap-2.5 text-left group focus:outline-none"
            >
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${is44AEOpen ? 'rotate-0' : '-rotate-90'}`}
                strokeWidth={2}
              />
              <div>
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                  Sec 44AE · Goods Carriages (ITR-4)
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Plying, hiring or leasing goods carriages (up to 10 vehicles).
                </p>
              </div>
            </button>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                {(business.goodsCarriages44AE ?? []).length} vehicle{(business.goodsCarriages44AE ?? []).length === 1 ? '' : 's'}
                {aeTotalPresumptive > 0 ? ` · ${formatINR(aeTotalPresumptive)}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIs44AEOpen(true);
                  onUpdate({
                    meta44AE: {
                      nameOfBusiness: business.meta44AE?.nameOfBusiness ?? '',
                      codeAE: business.meta44AE?.codeAE || aeDefaultCode,
                      description: business.meta44AE?.description ?? '',
                    },
                    goodsCarriages44AE: [
                      ...(business.goodsCarriages44AE ?? []),
                      {
                        regNumber: '',
                        ownedLeasedHired: 'Owned',
                        tonnageMt: '',
                        holdingPeriodMonths: '12',
                        presumptiveIncome: 0,
                      },
                    ],
                  });
                }}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
              >
                <Plus className="h-3 w-3" strokeWidth={1.75} />
                Add Vehicle
              </button>
            </div>
          </div>

          {is44AEOpen && (
            <>
              <div className="mb-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4 flex flex-col min-w-0">
                  <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                    <label htmlFor="biz-44ae-code" className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">
                      44AE Business Code
                    </label>
                    <span className="micro-label shrink-0 text-[10px] leading-none text-[var(--text-secondary)]">44AE</span>
                  </div>
                  <select
                    id="biz-44ae-code"
                    value={business.meta44AE?.codeAE || aeDefaultCode}
                    onChange={(e) =>
                      onUpdate({
                        meta44AE: {
                          nameOfBusiness: business.meta44AE?.nameOfBusiness ?? '',
                          codeAE: e.target.value,
                          description: business.meta44AE?.description ?? '',
                        },
                      })
                    }
                    className="h-[40px] min-h-[40px] w-full truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 pr-8 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                  >
                    {AE_CODE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4 flex flex-col min-w-0">
                  <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                    <label htmlFor="biz-44ae-name" className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">
                      44AE Trade Name
                    </label>
                  </div>
                  <input
                    id="biz-44ae-name"
                    type="text"
                    placeholder="Transport Trade Name"
                    value={business.meta44AE?.nameOfBusiness ?? ''}
                    onChange={(e) =>
                      onUpdate({
                        meta44AE: {
                          nameOfBusiness: e.target.value,
                          codeAE: business.meta44AE?.codeAE || aeDefaultCode,
                          description: business.meta44AE?.description ?? '',
                        },
                      })
                    }
                    className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>
                <div className="sm:col-span-4 flex flex-col min-w-0">
                  <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                    <label htmlFor="biz-44ae-desc" className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">
                      44AE Description
                    </label>
                  </div>
                  <input
                    id="biz-44ae-desc"
                    type="text"
                    placeholder="Short description"
                    value={business.meta44AE?.description ?? ''}
                    onChange={(e) =>
                      onUpdate({
                        meta44AE: {
                          nameOfBusiness: business.meta44AE?.nameOfBusiness ?? '',
                          codeAE: business.meta44AE?.codeAE || aeDefaultCode,
                          description: e.target.value,
                        },
                      })
                    }
                    className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>
              </div>

              {(business.goodsCarriages44AE ?? []).map((veh, vIdx) => (
                <div
                  key={`ae-veh-${vIdx}`}
                  className="mt-3 grid grid-cols-2 sm:grid-cols-12 gap-3 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 sm:p-3.5"
                >
                  <div className="col-span-1 sm:col-span-3 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Reg No.</label>
                      <span className="micro-label shrink-0 text-[10px] leading-none text-[var(--text-secondary)]">44AE</span>
                    </div>
                    <input
                      type="text"
                      placeholder="TN01AB1234"
                      value={veh.regNumber}
                      onChange={(e) => {
                        const next = (business.goodsCarriages44AE ?? []).map((x, idx) =>
                          idx === vIdx ? { ...x, regNumber: e.target.value.toUpperCase() } : x,
                        );
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Ownership</label>
                    </div>
                    <select
                      value={veh.ownedLeasedHired}
                      onChange={(e) => {
                        const next = (business.goodsCarriages44AE ?? []).map((x, idx) =>
                          idx === vIdx ? { ...x, ownedLeasedHired: e.target.value } : x,
                        );
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 pr-6 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {OWNED_LEASED_HIRED_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-1 sm:col-span-2 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Tonnage (MT)</label>
                    </div>
                    <input
                      type="text"
                      placeholder="10"
                      value={veh.tonnageMt}
                      onChange={(e) => {
                        const next = (business.goodsCarriages44AE ?? []).map((x, idx) =>
                          idx === vIdx ? { ...x, tonnageMt: e.target.value } : x,
                        );
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Months</label>
                    </div>
                    <input
                      type="text"
                      placeholder="12"
                      value={veh.holdingPeriodMonths}
                      onChange={(e) => {
                        const next = (business.goodsCarriages44AE ?? []).map((x, idx) =>
                          idx === vIdx ? { ...x, holdingPeriodMonths: e.target.value } : x,
                        );
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-2 min-w-0">
                    <RupeeInput
                      id={`ae-veh-inc-${vIdx}`}
                      label="Income"
                      compact
                      value={veh.presumptiveIncome}
                      onChange={(v) => {
                        const next = (business.goodsCarriages44AE ?? []).map((x, idx) =>
                          idx === vIdx ? { ...x, presumptiveIncome: v } : x,
                        );
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove vehicle ${vIdx + 1}`}
                      onClick={() => {
                        const next = (business.goodsCarriages44AE ?? []).filter((_, idx) => idx !== vIdx);
                        onUpdate({ goodsCarriages44AE: next });
                      }}
                      className="h-[40px] w-[40px] shrink-0 self-end inline-flex items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger)]/40 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      {/* ITR-4 Disclosure & Exempt Income (DEI): E11-E24b + GST Turnovers + Exempt Income (Collapsible) */}
      {isItr4 && (() => {
        const bp = business.businessParticulars ?? {
          ownCapital: 0,
          securedLoans: 0,
          unsecuredLoans: 0,
          advances: 0,
          sundryCreditors: 0,
          otherLiabilities: 0,
          fixedAssets: 0,
          investments: 0,
          inventories: 0,
          sundryDebtors: 0,
          bankBalance: 0,
          cashInHand: 0,
          loansAndAdvances: 0,
          otherAssets: 0,
        };
        const e17 =
          bp.ownCapital +
          bp.securedLoans +
          bp.unsecuredLoans +
          bp.advances +
          bp.sundryCreditors +
          bp.otherLiabilities;
        const e25 =
          bp.fixedAssets +
          bp.investments +
          bp.inventories +
          bp.sundryDebtors +
          bp.bankBalance +
          bp.cashInHand +
          bp.loansAndAdvances +
          bp.otherAssets;
        const isUnbalanced = e17 !== e25;
        const updateBp = (patch: Partial<typeof bp>) =>
          onUpdate({ businessParticulars: { ...bp, ...patch } });

        return (
          <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
            <div className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${isDeiOpen ? 'border-b border-[var(--border)] pb-3 mb-4' : ''}`}>
              <button
                type="button"
                aria-expanded={isDeiOpen}
                onClick={() => setIsDeiOpen((v) => !v)}
                className="flex min-w-0 items-center gap-2.5 text-left group focus:outline-none"
              >
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${isDeiOpen ? 'rotate-0' : '-rotate-90'}`}
                  strokeWidth={2}
                />
                <div className="min-w-0">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                    DEI · Financial Particulars (E11–E24b) &amp; GSTIN
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Year-end balance sheet as on 31 March (E17 must equal E25).
                  </p>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-3 text-xs font-bold tabular-nums">
                <span className="text-[var(--text-primary)]">E17: {formatINR(e17)}</span>
                <span className={isUnbalanced ? 'text-[var(--warning)]' : 'text-[var(--success)]'}>
                  E25: {formatINR(e25)}
                </span>
              </div>
            </div>

            {isDeiOpen && (
              <>
                {isUnbalanced && (
                  <div className="mb-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-3 py-2 text-xs font-medium text-[var(--warning)]">
                    <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>
                      DEI balance mismatch: Sources (E17 = {formatINR(e17)}) must equal Assets (E25 = {formatINR(e25)}) — difference {formatINR(Math.abs(e17 - e25))}.
                    </span>
                  </div>
                )}

                <div className="mb-5">
                  <div className="micro-label mb-2.5 text-[10px] text-[var(--text-secondary)]">
                    Liabilities &amp; Capital (E11–E16)
                  </div>
                  <div className="auto-grid-fields-2">
                    <RupeeInput id="dei-e11" label="E11 · Own Capital" sectionTag="SRC" value={bp.ownCapital} onChange={(v) => updateBp({ ownCapital: v })} />
                    <RupeeInput id="dei-e12" label="E12 · Secured Loans" sectionTag="SRC" value={bp.securedLoans} onChange={(v) => updateBp({ securedLoans: v })} />
                    <RupeeInput id="dei-e13" label="E13 · Unsecured Loans" sectionTag="SRC" value={bp.unsecuredLoans} onChange={(v) => updateBp({ unsecuredLoans: v })} />
                    <RupeeInput id="dei-e14" label="E14 · Advances" sectionTag="SRC" value={bp.advances} onChange={(v) => updateBp({ advances: v })} />
                    <RupeeInput id="dei-e15" label="E15 · Sundry Creditors" sectionTag="SRC" value={bp.sundryCreditors} onChange={(v) => updateBp({ sundryCreditors: v })} />
                    <RupeeInput id="dei-e16" label="E16 · Other Liabilities" sectionTag="SRC" value={bp.otherLiabilities} onChange={(v) => updateBp({ otherLiabilities: v })} />
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Total Capital &amp; Liabilities (E17 · Read-only)</span>
                    <span id="dei-total-e17" className="font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">{formatINR(e17)}</span>
                  </div>
                </div>

                <div className="mb-4 border-t border-[var(--border)] pt-4">
                  <div className="micro-label mb-2.5 text-[10px] text-[var(--text-secondary)]">
                    Assets (E18–E24b)
                  </div>
                  <div className="auto-grid-fields-2">
                    <RupeeInput id="dei-e18" label="E18 · Fixed Assets" sectionTag="ASSET" value={bp.fixedAssets} onChange={(v) => updateBp({ fixedAssets: v })} />
                    <RupeeInput id="dei-e19" label="E19 · Investments" sectionTag="ASSET" value={bp.investments} onChange={(v) => updateBp({ investments: v })} />
                    <RupeeInput id="dei-e20" label="E20 · Inventories" sectionTag="ASSET" value={bp.inventories} onChange={(v) => updateBp({ inventories: v })} />
                    <RupeeInput id="dei-e21" label="E21 · Sundry Debtors" sectionTag="ASSET" value={bp.sundryDebtors} onChange={(v) => updateBp({ sundryDebtors: v })} />
                    <RupeeInput id="dei-e22" label="E22 · Balance with Banks" sectionTag="ASSET" value={bp.bankBalance} onChange={(v) => updateBp({ bankBalance: v })} />
                    <RupeeInput id="dei-e23" label="E23 · Cash-in-Hand" sectionTag="ASSET" value={bp.cashInHand} onChange={(v) => updateBp({ cashInHand: v })} />
                    <RupeeInput id="dei-e23b" label="E24a · Loans & Advances" sectionTag="ASSET" value={bp.loansAndAdvances} onChange={(v) => updateBp({ loansAndAdvances: v })} />
                    <RupeeInput id="dei-e24" label="E24b · Other Assets" sectionTag="ASSET" value={bp.otherAssets} onChange={(v) => updateBp({ otherAssets: v })} />
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-[var(--text-secondary)]">Total Assets (E25 · Read-only)</span>
                    <span
                      id="dei-total-e25"
                      className={`font-display text-sm font-bold tabular-nums ${isUnbalanced ? 'text-[var(--warning)]' : 'text-[var(--success)]'}`}
                    >
                      {formatINR(e25)}
                    </span>
                  </div>
                </div>

                {/* GSTIN Turnovers */}
                <div className="border-t border-[var(--border)] pt-4 mb-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="micro-label text-[10px] text-[var(--text-secondary)]">GSTIN &amp; Turnover Details</div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      gstTurnovers: [...(business.gstTurnovers ?? []), { gstinNo: '', turnover: 0 }],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.75} />
                  Add GSTIN
                </button>
              </div>
              {(business.gstTurnovers ?? []).map((g, gIdx) => (
                <div key={`gst-${gIdx}`} className="mb-2 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 sm:p-3.5">
                  <div className="sm:col-span-6 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">GSTIN (15 chars)</label>
                      <span className="micro-label shrink-0 text-[10px] leading-none text-[var(--text-secondary)]">GST</span>
                    </div>
                    <input
                      type="text"
                      placeholder="33ABCDE1234F1Z5"
                      value={g.gstinNo}
                      onChange={(e) => {
                        const next = (business.gstTurnovers ?? []).map((x, idx) =>
                          idx === gIdx ? { ...x, gstinNo: e.target.value.toUpperCase() } : x,
                        );
                        onUpdate({ gstTurnovers: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="sm:col-span-5 min-w-0">
                    <RupeeInput
                      id={`gst-to-${gIdx}`}
                      label="Annual Turnover"
                      sectionTag="GST"
                      compact
                      value={g.turnover}
                      onChange={(v) => {
                        const next = (business.gstTurnovers ?? []).map((x, idx) =>
                          idx === gIdx ? { ...x, turnover: v } : x,
                        );
                        onUpdate({ gstTurnovers: next });
                      }}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove GSTIN ${gIdx + 1}`}
                      onClick={() =>
                        onUpdate({ gstTurnovers: (business.gstTurnovers ?? []).filter((_, idx) => idx !== gIdx) })
                      }
                      className="h-[40px] w-[40px] shrink-0 self-end inline-flex items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger)]/40 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Exempt Income Rows (Sec 10) */}
            <div className="border-t border-[var(--border)] pt-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="micro-label text-[10px] text-[var(--text-secondary)]">Exempt Income Rows (ITD Portal Dropdown)</div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      exemptIncomeRows: [
                        ...(business.exemptIncomeRows ?? []),
                        {
                          category: EXEMPT_INCOME_CATEGORY_OPTIONS[0] ?? '',
                          subCategory: EXEMPT_INCOME_SUBCATEGORY_OPTIONS[0] ?? '',
                          amount: 0,
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.75} />
                  Add Exempt Income
                </button>
              </div>
              {(business.exemptIncomeRows ?? []).map((ex, eIdx) => (
                <div key={`exempt-${eIdx}`} className="mb-2 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 sm:p-3.5">
                  <div className="sm:col-span-4 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Category</label>
                    </div>
                    <select
                      value={ex.category}
                      onChange={(e) => {
                        const next = (business.exemptIncomeRows ?? []).map((x, idx) =>
                          idx === eIdx ? { ...x, category: e.target.value } : x,
                        );
                        onUpdate({ exemptIncomeRows: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 pr-8 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {EXEMPT_INCOME_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4 flex flex-col min-w-0">
                    <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                      <label className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]">Sub-Category</label>
                    </div>
                    <select
                      value={ex.subCategory}
                      onChange={(e) => {
                        const next = (business.exemptIncomeRows ?? []).map((x, idx) =>
                          idx === eIdx ? { ...x, subCategory: e.target.value } : x,
                        );
                        onUpdate({ exemptIncomeRows: next });
                      }}
                      className="h-[40px] min-h-[40px] w-full truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 pr-8 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {EXEMPT_INCOME_SUBCATEGORY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-3 min-w-0">
                    <RupeeInput
                      id={`exempt-amt-${eIdx}`}
                      label="Amount"
                      sectionTag="EXEMPT"
                      compact
                      value={ex.amount}
                      onChange={(v) => {
                        const next = (business.exemptIncomeRows ?? []).map((x, idx) =>
                          idx === eIdx ? { ...x, amount: v } : x,
                        );
                        onUpdate({ exemptIncomeRows: next });
                      }}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      aria-label={`Remove exempt income ${eIdx + 1}`}
                      onClick={() =>
                        onUpdate({ exemptIncomeRows: (business.exemptIncomeRows ?? []).filter((_, idx) => idx !== eIdx) })
                      }
                      className="h-[40px] w-[40px] shrink-0 self-end inline-flex items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger)]/40 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
              </>
            )}
          </section>
        );
      })()}

      {/* F&O Trading & Intraday Speculative */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="border-b border-[var(--border)] pb-3 mb-4">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            F&O Trading, Intraday Equity & Regular Books
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Use a minus sign (−) for losses. F&amp;O losses offset non-salary income; intraday losses carry forward separately.
          </p>
        </div>

        <div className="auto-grid-fields-2">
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
