import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import {
  EmployerSalary,
  EntityType,
  HraCalculatorInput,
  HraExemptionBreakdown,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { HraRentReceiptGenerator } from '../HraRentReceiptGenerator';
import { formatINR } from '../../utils/formatters';
import { EMPLOYER_CATEGORY_OPTIONS, SEC10_ALLOWANCE_OPTIONS } from '../../engine/itdPortalOptions';

interface SalaryModuleProps {
  state: TaxInputState;
  entityType: EntityType;
  employers: EmployerSalary[];
  hra: HraCalculatorInput;
  hraBreakdown: HraExemptionBreakdown;
  result: TaxComparisonResult;
  onUpdateEmployer: (id: string, patch: Partial<EmployerSalary>) => void;
  onAddEmployer: () => void;
  onRemoveEmployer: (id: string) => void;
  onUpdateHra: (patch: Partial<HraCalculatorInput>) => void;
  employerCategory?: string;
  onUpdateProfile?: (patch: Partial<TaxInputState['profile']>) => void;
}

export function SalaryModule({
  state,
  entityType,
  employers,
  hra,
  hraBreakdown,
  result,
  onUpdateEmployer,
  onAddEmployer,
  onRemoveEmployer,
  onUpdateHra,
  employerCategory = 'Others',
  onUpdateProfile,
}: SalaryModuleProps) {
  const [hraOpen, setHraOpen] = useState(hra.enabled);
  const isHuf = entityType === 'huf';

  useEffect(() => {
    if (hra.enabled && hra.annualRentPaid > 0) {
      setHraOpen(true);
    }
  }, [hra.enabled, hra.annualRentPaid]);

  const toggleHraPanel = () => {
    if (isHuf) return;
    const nextOpen = !hraOpen;
    setHraOpen(nextOpen);
    if (nextOpen && !hra.enabled) {
      onUpdateHra({ enabled: true });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Module Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <div className="micro-label text-[var(--accent)]">SALARY INCOME</div>
          <h1 className="fluid-h1 mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)]">
            Salary &amp; HRA
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Standard deduction is applied automatically: {formatINR(75_000)} (New) · {formatINR(50_000)} (Old).
          </p>
        </div>

        {!isHuf && (
          <button
            type="button"
            onClick={onAddEmployer}
            className="btn-adaptive inline-flex min-h-[40px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Add Employer
          </button>
        )}
      </div>

      {/* HUF Statutory Lock Banner */}
      {isHuf && (
        <section className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--warning-soft)] p-4">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
          <div>
            <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--warning)]">
              Salary Not Applicable for HUF
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
              HUF profiles cannot earn salary.
            </p>
          </div>
        </section>
      )}

      {/* Employer Blocks */}
      {!isHuf &&
        employers.map((emp, index) => {
          const empGross =
            emp.basicDa +
            emp.hraReceived +
            emp.ltaReceived +
            emp.specialAllowances +
            emp.perquisites +
            emp.profitsInLieu +
            emp.employerNps;

          return (
            <section
              key={emp.id}
              className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5"
            >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5 mb-5">
              <div className="flex items-baseline gap-3 min-w-0">
                <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)] truncate">
                  {index === 0 ? 'Primary Employer' : `Employer ${index + 1} (Previous / Secondary)`}
                </h2>
                <span className="text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                  Gross {formatINR(empGross)}
                </span>
              </div>

              {employers.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveEmployer(emp.id)}
                  aria-label={`Remove ${emp.label}`}
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Remove
                </button>
              )}
            </div>

            {index === 0 && onUpdateProfile && (
              <div className="mb-5 flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/50 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="profile-employer-cat"
                    className="text-xs font-medium text-[var(--text-primary)]"
                  >
                    Nature of Employment
                  </label>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    ITD PORTAL
                  </span>
                </div>
                <select
                  id="profile-employer-cat"
                  value={employerCategory}
                  disabled={isHuf}
                  onChange={(e) => onUpdateProfile({ employerCategory: e.target.value })}
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-50"
                >
                  {EMPLOYER_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="auto-grid-fields-2">
              <RupeeInput
                id={`${emp.id}-basic`}
                label="Basic Salary + Dearness Allowance"
                sectionTag="SEC 17(1)"
                hint="Used for HRA & NPS limits"
                value={emp.basicDa}
                onChange={(v) => onUpdateEmployer(emp.id, { basicDa: v })}
              />
              <RupeeInput
                id={`${emp.id}-hra`}
                label="House Rent Allowance (HRA) Received"
                sectionTag="SEC 10(13A)"
                hint="Tax-free portion applies in Old Regime"
                value={emp.hraReceived}
                onChange={(v) => onUpdateEmployer(emp.id, { hraReceived: v })}
              />
              <RupeeInput
                id={`${emp.id}-special`}
                label="Special, Bonus & Other Allowances"
                sectionTag="TAXABLE"
                hint="Bonus, special, and conveyance pay"
                value={emp.specialAllowances}
                onChange={(v) => onUpdateEmployer(emp.id, { specialAllowances: v })}
              />
              <RupeeInput
                id={`${emp.id}-perq`}
                label="Value of Perquisites (ESOPs, Car, Housing)"
                sectionTag="SEC 17(2)"
                hint="RSUs, ESOPs, company car, etc."
                value={emp.perquisites}
                onChange={(v) => onUpdateEmployer(emp.id, { perquisites: v })}
              />
              <RupeeInput
                id={`${emp.id}-lta-rec`}
                label="Leave Travel Allowance (LTA) Received"
                sectionTag="SEC 10(5)"
                value={emp.ltaReceived}
                onChange={(v) => onUpdateEmployer(emp.id, { ltaReceived: v })}
              />
              <RupeeInput
                id={`${emp.id}-lta-exempt`}
                label="Exempt LTA Claimed (Old Regime Only)"
                sectionTag="OLD ONLY"
                cap={emp.ltaReceived > 0 ? emp.ltaReceived : null}
                hint="Up to LTA received"
                value={emp.ltaExempt}
                onChange={(v) => onUpdateEmployer(emp.id, { ltaExempt: v })}
              />
              <RupeeInput
                id={`${emp.id}-profits`}
                label="Profits in Lieu of Salary"
                sectionTag="SEC 17(3)"
                hint="Joining bonus or notice pay"
                value={emp.profitsInLieu}
                onChange={(v) => onUpdateEmployer(emp.id, { profitsInLieu: v })}
              />
              <RupeeInput
                id={`${emp.id}-nps`}
                label="Employer NPS Contribution"
                sectionTag="80CCD(2)"
                hint="Up to 14% Basic (New) / 10% (Old)"
                value={emp.employerNps}
                onChange={(v) => onUpdateEmployer(emp.id, { employerNps: v })}
              />
              <RupeeInput
                id={`${emp.id}-pt`}
                label="Professional Tax Paid"
                sectionTag="SEC 16(iii) · OLD"
                cap={2_500}
                hint="Deducted on payslip (max ₹2,500)"
                value={emp.professionalTax}
                onChange={(v) => onUpdateEmployer(emp.id, { professionalTax: v })}
              />
            </div>

            {/* Verified AY 2026-27 Sec 10 Exempt Allowance Rows */}
            <div className="mt-5 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                  Exempt Allowances u/s 10 (ITD Portal Dropdown)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const prev = emp.sec10Allowances ?? [];
                    onUpdateEmployer(emp.id, {
                      sec10Allowances: [
                        ...prev,
                        { natureDesc: SEC10_ALLOWANCE_OPTIONS[9] ?? '', amount: 0 },
                      ],
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.75} />
                  Add Sec 10 Allowance
                </button>
              </div>
              {(emp.sec10Allowances ?? []).length > 0 && (
                <div className="flex flex-col gap-3">
                  {(emp.sec10Allowances ?? []).map((row, rowIdx) => (
                    <div
                      key={`${emp.id}-sec10-${rowIdx}`}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3 sm:p-3.5"
                    >
                      <div className="sm:col-span-7 flex flex-col min-w-0">
                        <div className="flex items-center justify-between gap-2 min-h-[18px] mb-1.5">
                          <label
                            htmlFor={`${emp.id}-sec10-nature-${rowIdx}`}
                            className="min-w-0 truncate text-[11px] font-medium leading-none text-[var(--text-secondary)]"
                          >
                            Nature of Allowance
                          </label>
                          <span className="micro-label shrink-0 text-[10px] leading-none text-[var(--text-secondary)]">
                            SEC 10
                          </span>
                        </div>
                        <select
                          id={`${emp.id}-sec10-nature-${rowIdx}`}
                          value={row.natureDesc}
                          onChange={(e) => {
                            const next = (emp.sec10Allowances ?? []).map((it, idx) =>
                              idx === rowIdx ? { ...it, natureDesc: e.target.value } : it,
                            );
                            onUpdateEmployer(emp.id, { sec10Allowances: next });
                          }}
                          className="h-[40px] min-h-[40px] w-full truncate rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 pr-8 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                        >
                          {SEC10_ALLOWANCE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-4 min-w-0">
                        <RupeeInput
                          id={`${emp.id}-sec10-amt-${rowIdx}`}
                          label="Exempt Amount"
                          sectionTag="SEC 10"
                          compact
                          value={row.amount}
                          onChange={(v) => {
                            const next = (emp.sec10Allowances ?? []).map((it, idx) =>
                              idx === rowIdx ? { ...it, amount: v } : it,
                            );
                            onUpdateEmployer(emp.id, { sec10Allowances: next });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          aria-label={`Remove Sec 10 allowance row ${rowIdx + 1}`}
                          onClick={() => {
                            const next = (emp.sec10Allowances ?? []).filter((_, idx) => idx !== rowIdx);
                            onUpdateEmployer(emp.id, { sec10Allowances: next });
                          }}
                          className="h-[40px] w-[40px] shrink-0 self-end inline-flex items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)] hover:border-[var(--danger)]/40 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        );
      })}

      {/* Live Inline Expandable HRA Exemption Calculator */}
      {!isHuf && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={toggleHraPanel}
            aria-expanded={hraOpen}
            className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
          >
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Live HRA Exemption Calculator
              </span>
              <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                · OLD REGIME ONLY
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Calculates tax-free HRA automatically for Old Regime.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="font-display text-sm font-bold tabular-nums text-[var(--accent)]">
              {formatINR(hraBreakdown.exemptAmount)}
            </span>
            {hraOpen ? (
              <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
            )}
          </div>
        </button>

        {hraOpen && (
          <div className="border-t border-[var(--border)] px-5 py-5">
            <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hra.enabled}
                  onChange={(e) => onUpdateHra({ enabled: e.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)] rounded"
                />
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  Apply HRA Exemption in Old Regime
                </span>
              </label>

              <div
                role="group"
                aria-label="City category for HRA"
                className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => onUpdateHra({ isMetro: true })}
                  aria-pressed={hra.isMetro}
                  className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-3 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                    hra.isMetro
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  METRO (50%)
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateHra({ isMetro: false })}
                  aria-pressed={!hra.isMetro}
                  className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-3 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                    !hra.isMetro
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  NON-METRO (40%)
                </button>
              </div>
            </div>

            <div className="max-w-md mb-5">
              <RupeeInput
                id="hra-annual-rent"
                label="Total Annual Rent Paid"
                sectionTag="FY 2026–27"
                hint="Metro cities: Delhi, Mumbai, Kolkata, Chennai"
                value={hra.annualRentPaid}
                onChange={(v) => onUpdateHra({ annualRentPaid: v, enabled: true })}
              />
            </div>

            {/* 3-Rule Statutory Minimum Readout */}
            <div className="border-t border-[var(--border)] pt-4">
              <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-2.5">
                Statutory 3-Rule Minimum (Least of the Three)
              </div>
              <div className="auto-grid-cards-3">
                {[
                  {
                    label: '1. Actual HRA Received',
                    amount: hraBreakdown.actualHraReceived,
                  },
                  {
                    label: '2. Rent Paid − 10% of Basic+DA',
                    amount: hraBreakdown.rentMinusTenPercentBasic,
                  },
                  {
                    label: `3. ${hra.isMetro ? '50% (Metro)' : '40% (Non-Metro)'} of Basic+DA`,
                    amount: hraBreakdown.metroPercentOfBasic,
                  },
                ].map((rule) => {
                  const isMin =
                    hra.enabled &&
                    hraBreakdown.exemptAmount > 0 &&
                    rule.amount === hraBreakdown.exemptAmount;
                  return (
                    <div
                      key={rule.label}
                      className={`rounded-[var(--radius-control)] border px-3.5 py-2.5 ${
                        isMin
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <div className="text-[11px] text-[var(--text-secondary)]">{rule.label}</div>
                      <div className="mt-1 font-display text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {formatINR(rule.amount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Stage 3: HRA Compliance (>₹1L PAN, >₹50k/mo 194-IB 2% TDS, Co-Owner Split) & Printable Rent Receipts */}
            <HraRentReceiptGenerator state={state} onUpdateHra={onUpdateHra} />
          </div>
        )}
      </section>
      )}

      {/* Auto Standard Deduction & Net Salary Strip */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
          Computed Net Salary Summary
        </div>
        <div className="auto-grid-kpi-4">
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Gross Salary</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.newRegime.grossSalary)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">New Std Deduction</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums text-[var(--success)]">
              −{formatINR(result.newRegime.standardDeduction)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">New Net Salary</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.newRegime.netSalary)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[var(--text-secondary)]">Old Net Salary</div>
            <div className="fluid-kpi-num mt-1 font-display font-bold tabular-nums">
              {formatINR(result.oldRegime.netSalary)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
