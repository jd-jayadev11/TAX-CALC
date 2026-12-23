import React from 'react';
import { Home, Plus, Trash2 } from 'lucide-react';
import { HousePropertyItem, PropertyType, TaxComparisonResult } from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';
import {
  LOAN_TAKEN_FROM_OPTIONS,
  PROP_CO_OWNED_OPTIONS,
  PROPERTY_OWNER_OPTIONS,
  PROPERTY_USAGE_OPTIONS,
  STATE_CODE_OPTIONS,
} from '../../engine/itdPortalOptions';

interface HousePropertyModuleProps {
  properties: HousePropertyItem[];
  result: TaxComparisonResult;
  onAddProperty: (type: PropertyType) => void;
  onUpdateProperty: (id: string, patch: Partial<HousePropertyItem>) => void;
  onRemoveProperty: (id: string) => void;
}

export function HousePropertyModule({
  properties,
  result,
  onAddProperty,
  onUpdateProperty,
  onRemoveProperty,
}: HousePropertyModuleProps) {
  const selfOccupiedCount = properties.filter((p) => p.type === 'self-occupied').length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2.5 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <div className="micro-label text-[var(--accent)]">HEAD 02 · SEC 22–27 (IT ACT 2025)</div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Income from House Property
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Up to 2 Self-Occupied properties at ₹0 NAV. Old Regime caps self-occupied interest & inter-head loss set-off at {formatINR(2_00_000)}; New Regime allows ₹0 inter-head loss set-off.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            disabled={selfOccupiedCount >= 2}
            onClick={() => onAddProperty('self-occupied')}
            className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Self-Occupied
          </button>
          <button
            type="button"
            onClick={() => onAddProperty('let-out')}
            className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-2 text-xs font-semibold leading-none text-[var(--accent-contrast)] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            Let-Out Property
          </button>
        </div>
      </div>

      {properties.length === 0 ? (
        <section className="theme-surface flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-[var(--border)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <Home className="h-8 w-8 text-[var(--text-secondary)]/50 mb-3" strokeWidth={1.5} />
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
            No Properties Added
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
            Add a self-occupied home with a housing loan (for Old Regime Sec 24(b) deduction up to ₹2 Lakh) or a let-out rental property (with automatic 30% standard maintenance u/s 24(a)).
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => onAddProperty('self-occupied')}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold leading-none text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
            >
              Add Self-Occupied Home
            </button>
            <button
              type="button"
              onClick={() => onAddProperty('let-out')}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 text-xs font-semibold leading-none text-[var(--accent-contrast)] hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              Add Let-Out Property
            </button>
          </div>
        </section>
      ) : (
        properties.map((prop, idx) => {
          const isLetOut = prop.type === 'let-out';
          const nav = isLetOut ? Math.max(0, prop.grossAnnualRent - prop.municipalTaxes) : 0;
          const stdMaint = Math.round(nav * 0.3);
          const propNetOld = isLetOut
            ? nav - stdMaint - prop.homeLoanInterest
            : -Math.min(2_00_000, prop.homeLoanInterest);
          const propNetNew = isLetOut ? nav - stdMaint - prop.homeLoanInterest : 0;

          return (
            <section
              key={prop.id}
              className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[var(--border)] pb-3.5 mb-5">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Property {idx + 1}
                    </h2>
                    <button
                      type="button"
                      onClick={() => onRemoveProperty(prop.id)}
                      aria-label={`Remove Property ${idx + 1}`}
                      className="sm:hidden inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      Remove
                    </button>
                  </div>
                  <div
                    role="group"
                    aria-label={`Property ${idx + 1} occupancy type`}
                    className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
                  >
                    <button
                      type="button"
                      disabled={prop.type !== 'self-occupied' && selfOccupiedCount >= 2}
                      onClick={() => onUpdateProperty(prop.id, { type: 'self-occupied' })}
                      className={`inline-flex min-h-[38px] items-center justify-center rounded px-2.5 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap disabled:opacity-40 ${
                        !isLetOut
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      SELF-OCCUPIED
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateProperty(prop.id, { type: 'let-out' })}
                      className={`inline-flex min-h-[38px] items-center justify-center rounded px-2.5 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                        isLetOut
                          ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      LET-OUT
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onRemoveProperty(prop.id)}
                  aria-label={`Remove Property ${idx + 1}`}
                  className="hidden sm:inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  Remove
                </button>
              </div>

              {isLetOut ? (
                <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-3">
                  <RupeeInput
                    id={`${prop.id}-rent`}
                    label="Gross Annual Rent Received"
                    sectionTag="SEC 23"
                    value={prop.grossAnnualRent}
                    onChange={(v) => onUpdateProperty(prop.id, { grossAnnualRent: v })}
                  />
                  <RupeeInput
                    id={`${prop.id}-muni`}
                    label="Municipal Taxes Paid"
                    sectionTag="PAID BASIS"
                    value={prop.municipalTaxes}
                    onChange={(v) => onUpdateProperty(prop.id, { municipalTaxes: v })}
                  />
                  <RupeeInput
                    id={`${prop.id}-interest`}
                    label="Home Loan Interest Paid"
                    sectionTag="SEC 24(b)"
                    hint="No upper cap for let-out properties"
                    value={prop.homeLoanInterest}
                    onChange={(v) => onUpdateProperty(prop.id, { homeLoanInterest: v })}
                  />
                </div>
              ) : (
                <div className="max-w-md">
                  <RupeeInput
                    id={`${prop.id}-so-interest`}
                    label="Home Loan Interest Paid (Self-Occupied)"
                    sectionTag="SEC 24(b) · OLD ONLY"
                    cap={2_00_000}
                    hint="Aggregate cap ₹2,00,000 across self-occupied homes in Old Regime; ₹0 in New Regime"
                    value={prop.homeLoanInterest}
                    onChange={(v) => onUpdateProperty(prop.id, { homeLoanInterest: v })}
                  />
                </div>
              )}

              {/* Verified AY 2026-27 ITD Portal Property Metadata (NO Aadhaar) */}
              <div className="mt-5 border-t border-[var(--border)] pt-4">
                <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
                  ITD Portal Property Details (Address, Owner, Tenant &amp; Loan u/s 24(b))
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor={`${prop.id}-addr`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Flat / Door / Building Address
                    </label>
                    <input
                      id={`${prop.id}-addr`}
                      type="text"
                      placeholder="12 MG Road"
                      value={prop.addrDetail ?? ''}
                      onChange={(e) => onUpdateProperty(prop.id, { addrDetail: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-city`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Town / City / District
                    </label>
                    <input
                      id={`${prop.id}-city`}
                      type="text"
                      placeholder="Chennai"
                      value={prop.city ?? ''}
                      onChange={(e) => onUpdateProperty(prop.id, { city: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-state`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      State
                    </label>
                    <select
                      id={`${prop.id}-state`}
                      value={prop.stateCode ?? ''}
                      onChange={(e) => onUpdateProperty(prop.id, { stateCode: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      <option value="">Select state</option>
                      {STATE_CODE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-country`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Country Code
                    </label>
                    <input
                      id={`${prop.id}-country`}
                      type="text"
                      placeholder="91-INDIA"
                      value={prop.countryCode ?? '91-INDIA'}
                      onChange={(e) => onUpdateProperty(prop.id, { countryCode: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-pin`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      PIN Code
                    </label>
                    <input
                      id={`${prop.id}-pin`}
                      type="text"
                      placeholder="600001"
                      value={prop.pinCode ?? ''}
                      onChange={(e) => onUpdateProperty(prop.id, { pinCode: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-owner`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Owner of Property
                    </label>
                    <select
                      id={`${prop.id}-owner`}
                      value={prop.propertyOwner ?? 'Self'}
                      onChange={(e) => onUpdateProperty(prop.id, { propertyOwner: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {PROPERTY_OWNER_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-coowned`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Co-Owned?
                    </label>
                    <select
                      id={`${prop.id}-coowned`}
                      value={prop.coOwned ?? 'No'}
                      onChange={(e) => onUpdateProperty(prop.id, { coOwned: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {PROP_CO_OWNED_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-share`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Owner Share %
                    </label>
                    <input
                      id={`${prop.id}-share`}
                      type="number"
                      min={0}
                      max={100}
                      value={prop.ownerSharePct ?? 100}
                      onChange={(e) =>
                        onUpdateProperty(prop.id, {
                          ownerSharePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-usage`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Property Usage (Portal)
                    </label>
                    <select
                      id={`${prop.id}-usage`}
                      value={prop.propertyType ?? (isLetOut ? 'Let Out' : 'Self Occupied')}
                      onChange={(e) => onUpdateProperty(prop.id, { propertyType: e.target.value })}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {PROPERTY_USAGE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isLetOut && (
                    <>
                      <RupeeInput
                        id={`${prop.id}-unrealized`}
                        label="Unrealised Rent"
                        sectionTag="SEC 23"
                        value={prop.rentNotRealized ?? 0}
                        onChange={(v) => onUpdateProperty(prop.id, { rentNotRealized: v })}
                      />
                      <RupeeInput
                        id={`${prop.id}-arrears`}
                        label="Arrears / Unrealised Rent Received"
                        sectionTag="SEC 25A"
                        value={prop.arrearsUnrealizedRentRcvd ?? 0}
                        onChange={(v) => onUpdateProperty(prop.id, { arrearsUnrealizedRentRcvd: v })}
                      />
                    </>
                  )}
                </div>

                {isLetOut && (
                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-[var(--border)] pt-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prop.id}-tenant-name`} className="text-[12px] font-medium text-[var(--text-primary)]">
                        Tenant Name
                      </label>
                      <input
                        id={`${prop.id}-tenant-name`}
                        type="text"
                        placeholder="Tenant Full Name"
                        value={prop.tenant?.name ?? ''}
                        onChange={(e) =>
                          onUpdateProperty(prop.id, {
                            tenant: {
                              name: e.target.value,
                              pan: prop.tenant?.pan ?? '',
                              panTan: prop.tenant?.panTan ?? '',
                            },
                          })
                        }
                        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prop.id}-tenant-pan`} className="text-[12px] font-medium text-[var(--text-primary)]">
                        Tenant PAN
                      </label>
                      <input
                        id={`${prop.id}-tenant-pan`}
                        type="text"
                        placeholder="ABCDE1234F"
                        value={prop.tenant?.pan ?? ''}
                        onChange={(e) =>
                          onUpdateProperty(prop.id, {
                            tenant: {
                              name: prop.tenant?.name ?? '',
                              pan: e.target.value.toUpperCase(),
                              panTan: prop.tenant?.panTan ?? '',
                            },
                          })
                        }
                        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`${prop.id}-tenant-pantan`} className="text-[12px] font-medium text-[var(--text-primary)]">
                        Tenant PAN / TAN (Optional)
                      </label>
                      <input
                        id={`${prop.id}-tenant-pantan`}
                        type="text"
                        placeholder="MUMT12345A"
                        value={prop.tenant?.panTan ?? ''}
                        onChange={(e) =>
                          onUpdateProperty(prop.id, {
                            tenant: {
                              name: prop.tenant?.name ?? '',
                              pan: prop.tenant?.pan ?? '',
                              panTan: e.target.value.toUpperCase(),
                            },
                          })
                        }
                        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                      />
                    </div>
                  </div>
                )}

                {/* Sec 24(b) Home Loan Subform Details */}
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-[var(--border)] pt-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-loan-from`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Loan Taken From
                    </label>
                    <select
                      id={`${prop.id}-loan-from`}
                      value={prop.loan24b?.loanTakenFrom ?? 'Bank'}
                      onChange={(e) =>
                        onUpdateProperty(prop.id, {
                          loan24b: {
                            loanTakenFrom: e.target.value,
                            bankOrInstnName: prop.loan24b?.bankOrInstnName ?? '',
                            loanAccountNo: prop.loan24b?.loanAccountNo ?? '',
                            sanctionDate: prop.loan24b?.sanctionDate ?? '',
                            totalLoanAmt: prop.loan24b?.totalLoanAmt ?? 0,
                            outstandingAmt: prop.loan24b?.outstandingAmt ?? 0,
                            interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                          },
                        })
                      }
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    >
                      {LOAN_TAKEN_FROM_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-loan-bank`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Bank / Institution Name
                    </label>
                    <input
                      id={`${prop.id}-loan-bank`}
                      type="text"
                      placeholder="HDFC BANK LTD"
                      value={prop.loan24b?.bankOrInstnName ?? ''}
                      onChange={(e) =>
                        onUpdateProperty(prop.id, {
                          loan24b: {
                            loanTakenFrom: prop.loan24b?.loanTakenFrom ?? 'Bank',
                            bankOrInstnName: e.target.value,
                            loanAccountNo: prop.loan24b?.loanAccountNo ?? '',
                            sanctionDate: prop.loan24b?.sanctionDate ?? '',
                            totalLoanAmt: prop.loan24b?.totalLoanAmt ?? 0,
                            outstandingAmt: prop.loan24b?.outstandingAmt ?? 0,
                            interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                          },
                        })
                      }
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-loan-acc`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Loan Account No.
                    </label>
                    <input
                      id={`${prop.id}-loan-acc`}
                      type="text"
                      placeholder="HL000123456"
                      value={prop.loan24b?.loanAccountNo ?? ''}
                      onChange={(e) =>
                        onUpdateProperty(prop.id, {
                          loan24b: {
                            loanTakenFrom: prop.loan24b?.loanTakenFrom ?? 'Bank',
                            bankOrInstnName: prop.loan24b?.bankOrInstnName ?? '',
                            loanAccountNo: e.target.value,
                            sanctionDate: prop.loan24b?.sanctionDate ?? '',
                            totalLoanAmt: prop.loan24b?.totalLoanAmt ?? 0,
                            outstandingAmt: prop.loan24b?.outstandingAmt ?? 0,
                            interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                          },
                        })
                      }
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${prop.id}-loan-date`} className="text-[12px] font-medium text-[var(--text-primary)]">
                      Sanction Date (DD-MMM-YYYY)
                    </label>
                    <input
                      id={`${prop.id}-loan-date`}
                      type="text"
                      placeholder="01-Apr-2022"
                      value={prop.loan24b?.sanctionDate ?? ''}
                      onChange={(e) =>
                        onUpdateProperty(prop.id, {
                          loan24b: {
                            loanTakenFrom: prop.loan24b?.loanTakenFrom ?? 'Bank',
                            bankOrInstnName: prop.loan24b?.bankOrInstnName ?? '',
                            loanAccountNo: prop.loan24b?.loanAccountNo ?? '',
                            sanctionDate: e.target.value,
                            totalLoanAmt: prop.loan24b?.totalLoanAmt ?? 0,
                            outstandingAmt: prop.loan24b?.outstandingAmt ?? 0,
                            interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                          },
                        })
                      }
                      className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)]"
                    />
                  </div>
                  <RupeeInput
                    id={`${prop.id}-loan-total`}
                    label="Total Loan Amount"
                    sectionTag="24(b)"
                    value={prop.loan24b?.totalLoanAmt ?? 0}
                    onChange={(v) =>
                      onUpdateProperty(prop.id, {
                        loan24b: {
                          loanTakenFrom: prop.loan24b?.loanTakenFrom ?? 'Bank',
                          bankOrInstnName: prop.loan24b?.bankOrInstnName ?? '',
                          loanAccountNo: prop.loan24b?.loanAccountNo ?? '',
                          sanctionDate: prop.loan24b?.sanctionDate ?? '',
                          totalLoanAmt: v,
                          outstandingAmt: prop.loan24b?.outstandingAmt ?? 0,
                          interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                        },
                      })
                    }
                  />
                  <RupeeInput
                    id={`${prop.id}-loan-out`}
                    label="Loan Outstanding (31-Mar)"
                    sectionTag="24(b)"
                    value={prop.loan24b?.outstandingAmt ?? 0}
                    onChange={(v) =>
                      onUpdateProperty(prop.id, {
                        loan24b: {
                          loanTakenFrom: prop.loan24b?.loanTakenFrom ?? 'Bank',
                          bankOrInstnName: prop.loan24b?.bankOrInstnName ?? '',
                          loanAccountNo: prop.loan24b?.loanAccountNo ?? '',
                          sanctionDate: prop.loan24b?.sanctionDate ?? '',
                          totalLoanAmt: prop.loan24b?.totalLoanAmt ?? 0,
                          outstandingAmt: v,
                          interestUs24B: prop.loan24b?.interestUs24B ?? prop.homeLoanInterest,
                        },
                      })
                    }
                  />
                </div>
              </div>

              {/* Property computation strip */}
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3.5 sm:grid-cols-4 text-xs">
                <div>
                  <span className="text-[var(--text-secondary)]">Net Annual Value</span>
                  <div className="mt-0.5 font-display font-bold tabular-nums">{formatINR(nav)}</div>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)]">30% Std Maint u/s 24(a)</span>
                  <div className="mt-0.5 font-display font-bold tabular-nums text-[var(--success)]">
                    −{formatINR(stdMaint)}
                  </div>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)]">Property Net (New)</span>
                  <div className="mt-0.5 font-display font-bold tabular-nums">
                    {formatINR(propNetNew)}
                  </div>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)]">Property Net (Old)</span>
                  <div className="mt-0.5 font-display font-bold tabular-nums">
                    {formatINR(propNetOld)}
                  </div>
                </div>
              </div>
            </section>
          );
        })
      )}

      {/* Aggregate Regime Treatment Summary */}
      {properties.length > 0 && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
          <div className="micro-label text-[10px] text-[var(--text-secondary)] mb-3">
            Aggregate Inter-Head Set-Off & Carry-Forward
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-[var(--text-secondary)]">New Regime Impact</div>
              <div className="mt-1 font-display text-base font-bold tabular-nums">
                {formatINR(result.newRegime.housePropertyNet)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--text-secondary)]">New Loss Carry-Fwd</div>
              <div className="mt-1 font-display text-base font-bold tabular-nums text-[var(--warning)]">
                {formatINR(result.newRegime.losses.housePropertyLossCarryForward)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--text-secondary)]">Old Regime Impact</div>
              <div className="mt-1 font-display text-base font-bold tabular-nums">
                {formatINR(result.oldRegime.housePropertyNet)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--text-secondary)]">Old Loss Carry-Fwd</div>
              <div className="mt-1 font-display text-base font-bold tabular-nums text-[var(--warning)]">
                {formatINR(result.oldRegime.losses.housePropertyLossCarryForward)}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
