import React from 'react';
import {
  AgeBracket,
  DeductionsInput,
  EntityType,
  ResidentialStatus,
  TaxComparisonResult,
} from '../../engine/types';
import { RupeeInput } from '../RupeeInput';
import { formatINR } from '../../utils/formatters';

interface DeductionsModuleProps {
  entityType: EntityType;
  deductions: DeductionsInput;
  residentialStatus: ResidentialStatus;
  ageBracket: AgeBracket;
  hasHraReceived: boolean;
  totalEmployerNps: number;
  totalBasicDa: number;
  result: TaxComparisonResult;
  onUpdate: (patch: Partial<DeductionsInput>) => void;
}

export function DeductionsModule({
  entityType,
  deductions,
  residentialStatus,
  ageBracket,
  hasHraReceived,
  totalEmployerNps,
  totalBasicDa,
  result,
  onUpdate,
}: DeductionsModuleProps) {
  const isHuf = entityType === 'huf';
  const isResidentSenior = !isHuf && residentialStatus === 'resident' && ageBracket !== 'under60';
  const self80DCap = isHuf || ageBracket === 'under60' ? 25_000 : 50_000;
  const parents80DCap = deductions.healthParentsAreSenior ? 50_000 : 25_000;

  const newNpsItem = result.newRegime.deductionItems.find((d) =>
    d.code.includes('80CCD(2)'),
  );
  const oldNpsItem = result.oldRegime.deductionItems.find((d) =>
    d.code.includes('80CCD(2)'),
  );
  const old80TTItem = result.oldRegime.deductionItems.find(
    (d) => d.code.includes('80TTA') || d.code.includes('80TTB'),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-[var(--border)] pb-4">
        <div className="micro-label text-[var(--accent)]">CHAPTER VI-A · IT ACT 2025 (SEC 123–138)</div>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Deductions &amp; Tax Shelters
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Dual-labeled with Income Tax Act, 2025 sections and familiar 1961 Act equivalents. Total allowed: {formatINR(result.newRegime.totalChapter6ADeductions)} (New) · {formatINR(result.oldRegime.totalChapter6ADeductions)} (Old).
        </p>
      </div>

      {/* GROUP 1: BOTH REGIMES */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Eligible Under Both Regimes
              </h2>
              <span className="micro-label text-[10px] text-[var(--success)]">
                · NEW + OLD REGIME
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Employer NPS u/s 124 (80CCD(2)) is auto-imported from Salary and capped by Basic+DA percentage.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Employer NPS Contribution
              </span>
              <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                SEC 124 (80CCD(2))
              </span>
            </div>

            {isHuf ? (
              <div className="mt-3 rounded border border-[var(--warning)] bg-[var(--warning-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--warning)]">
                HUF ENTITY CANNOT EARN SALARY — Employer NPS u/s 80CCD(2) is statutorily disabled for HUF profiles.
              </div>
            ) : (
              <>
                <div className="mt-2 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)]">New Regime (14% cap)</span>
                    <div className="mt-0.5 font-display text-sm font-bold tabular-nums text-[var(--success)]">
                      {formatINR(newNpsItem?.allowed ?? 0)}
                    </div>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">
                      Old Regime ({deductions.isGovtEmployeeForNps ? '14%' : '10%'} cap)
                    </span>
                    <div className="mt-0.5 font-display text-sm font-bold tabular-nums">
                      {formatINR(oldNpsItem?.allowed ?? 0)}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                  Claimed from Salary: <strong className="tabular-nums">{formatINR(totalEmployerNps)}</strong>{' '}
                  (Basic+DA: <span className="tabular-nums">{formatINR(totalBasicDa)}</span>)
                </p>

                <label className="mt-3 flex items-center gap-2 cursor-pointer select-none border-t border-[var(--border)] pt-2.5">
                  <input
                    type="checkbox"
                    checked={deductions.isGovtEmployeeForNps}
                    onChange={(e) => onUpdate({ isGovtEmployeeForNps: e.target.checked })}
                    className="h-4 w-4 accent-[var(--accent)] rounded"
                  />
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    Central / State Govt Employee (14% cap in Old Regime)
                  </span>
                </label>
              </>
            )}
          </div>

          <RupeeInput
            id="ded-80cch"
            label="Agnipath Scheme Contribution"
            sectionTag="SEC 125 (80CCH)"
            disabled={isHuf}
            hint={isHuf ? 'Individual Agniveer corpus only' : 'Allowed in both New and Old Regimes'}
            value={isHuf ? 0 : deductions.agnipath80CCH}
            onChange={(v) => onUpdate({ agnipath80CCH: v })}
          />
        </div>
      </section>

      {/* GROUP 2: OLD REGIME ONLY */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Old Regime Deductions
              </h2>
              <span className="micro-label text-[10px] text-[var(--warning)]">
                · OLD REGIME ONLY
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Automatically zeroed in New Regime while fully applied in Old Regime comparison.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
          <RupeeInput
            id="ded-80c"
            label="EPF, PPF, ELSS, LIC, Home Loan Principal, Tuition"
            sectionTag="SEC 123 (80C)"
            cap={1_50_000}
            hint="Statutory ceiling ₹1,50,000"
            value={deductions.sec123_80C}
            onChange={(v) => onUpdate({ sec123_80C: v })}
          />
          <RupeeInput
            id="ded-80ccd1b"
            label="Self NPS Tier-I Additional Contribution"
            sectionTag="SEC 124 (80CCD(1B))"
            cap={50_000}
            hint="Over and above ₹1.5L Sec 123 (80C) limit"
            value={deductions.selfNps80CCD1B}
            onChange={(v) => onUpdate({ selfNps80CCD1B: v })}
          />

          {/* 80D Health Insurance block */}
          <RupeeInput
            id="ded-80d-self"
            label={`Health Insurance — Self & Family (Cap ${formatINR(self80DCap)})`}
            sectionTag="SEC 126 (80D)"
            cap={self80DCap}
            hint={ageBracket === 'under60' ? '₹25,000 limit for age < 60' : '₹50,000 senior citizen limit'}
            value={deductions.healthSelfFamily}
            onChange={(v) => onUpdate({ healthSelfFamily: v })}
          />
          <RupeeInput
            id="ded-80d-prev"
            label="Preventive Health Checkup (Within Self Cap)"
            sectionTag="80D · MAX ₹5K"
            cap={5_000}
            hint="Sub-limit ₹5,000 inside overall self 80D ceiling"
            value={deductions.healthSelfPreventive}
            onChange={(v) => onUpdate({ healthSelfPreventive: v })}
          />

          <div className="flex flex-col gap-2">
            <RupeeInput
              id="ded-80d-parents"
              label={`Health Insurance — Parents (Cap ${formatINR(parents80DCap)})`}
              sectionTag="SEC 126 (80D)"
              cap={parents80DCap}
              value={deductions.healthParents}
              onChange={(v) => onUpdate({ healthParents: v })}
            />
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deductions.healthParentsAreSenior}
                onChange={(e) => onUpdate({ healthParentsAreSenior: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)] rounded"
              />
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Parents are Senior Citizens (60+ yrs — raises cap to ₹50,000)
              </span>
            </label>
          </div>

          {/* Auto 80TTA / 80TTB readout */}
          <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5 self-start">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                {isResidentSenior ? 'Senior Deposit Interest' : 'Savings Bank Interest'}
              </span>
              <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                {isResidentSenior ? 'SEC 137 (80TTB)' : 'SEC 137 (80TTA)'}
              </span>
            </div>
            <div className="mt-1.5 font-display text-base font-bold tabular-nums text-[var(--accent)]">
              {formatINR(old80TTItem?.allowed ?? 0)}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Auto-computed from Other Sources (Cap {formatINR(isResidentSenior ? 50_000 : 10_000)}).
            </p>
          </div>

          <RupeeInput
            id="ded-80e"
            label="Education Loan Interest"
            sectionTag="SEC 129 (80E)"
            hint="No upper cap (valid up to 8 assessment years)"
            value={deductions.educationLoan80E}
            onChange={(v) => onUpdate({ educationLoan80E: v })}
          />
          <RupeeInput
            id="ded-80eea"
            label="Additional Affordable Home / EV Loan Interest"
            sectionTag="80EEA / 80EEB"
            cap={1_50_000}
            value={deductions.homeLoanExtra80EEA_EEB}
            onChange={(v) => onUpdate({ homeLoanExtra80EEA_EEB: v })}
          />
          <RupeeInput
            id="ded-80u"
            label="Disability Deduction (Self or Dependent)"
            sectionTag="SEC 127 (80U / 80DD)"
            cap={1_25_000}
            hint="₹75,000 (40–79% disability) or ₹1,25,000 (≥ 80% severe)"
            value={deductions.disability80U_80DD}
            onChange={(v) => onUpdate({ disability80U_80DD: v })}
          />
          <RupeeInput
            id="ded-80gg"
            label="Rent Paid Without HRA"
            sectionTag="SEC 135 (80GG)"
            cap={60_000}
            disabled={hasHraReceived}
            hint={
              hasHraReceived
                ? 'Disabled because HRA is reported in Salary'
                : 'Capped at ₹5,000/month (₹60,000/yr) or 25% of adjusted income'
            }
            value={deductions.rentWithoutHra80GG}
            onChange={(v) => onUpdate({ rentWithoutHra80GG: v })}
          />
          <RupeeInput
            id="ded-80g-100"
            label="Donations — 100% Deduction Eligible"
            sectionTag="SEC 133 (80G · 100%)"
            hint="PMNRF, PM CARES, National Defence Fund, etc."
            value={deductions.donations80G_100}
            onChange={(v) => onUpdate({ donations80G_100: v })}
          />
          <RupeeInput
            id="ded-80g-50"
            label="Donations — 50% Deduction Eligible (Enter Gross)"
            sectionTag="SEC 133 (80G · 50%)"
            hint={`50% deductible amount applied: ${formatINR(Math.round(deductions.donations80G_50 * 0.5))}`}
            value={deductions.donations80G_50}
            onChange={(v) => onUpdate({ donations80G_50: v })}
          />
        </div>
      </section>
    </div>
  );
}
