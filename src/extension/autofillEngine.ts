import { TaxComparisonResult, TaxInputState } from '../engine/types';
import { formatINR } from '../utils/formatters';

export const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1' as const;

export interface SignedAutofillPayload {
  magic: typeof BRIDGE_MAGIC;
  version: 1;
  timestamp: string;
  profileName: string;
  itrForm: string;
  regime: 'new' | 'old';
  optingOutNewRegime: 'Yes' | 'No';
  checksum: string;
  activeScheduleCount: number;
  schedules: {
    salary: {
      active: boolean;
      sec17_1: number;
      sec17_2: number;
      sec17_3: number;
      hra10_13A: number;
      lta10_5: number;
      stdDeduction16_ia: number;
      professionalTax16_iii: number;
      netSalary: number;
    };
    houseProperty: {
      active: boolean;
      type: 'self-occupied' | 'let-out';
      grossRent: number;
      municipalTaxes: number;
      homeLoanInterest24b: number;
      netHp: number;
    };
    capitalGains: {
      active: boolean;
      stcg111A: number;
      ltcg112A: number;
      realEstateLtcg: number;
      otherLtcg112: number;
      debtOtherStcg: number;
      cryptoVda: number;
      exemptionsTotal: number;
    };
    otherSources: {
      active: boolean;
      savingsInterest: number;
      depositInterest: number;
      dividends: number;
      familyPension: number;
      taxableGifts: number;
      lottery115BB: number;
    };
    deductionsVIA: {
      active: boolean;
      sec80C: number;
      sec80CCD1B: number;
      sec80CCD2: number;
      sec80D: number;
      sec80E: number;
      sec80TTA: number;
      sec80TTB: number;
      sec80G: number;
      sec80GG: number;
      sec80U_DD: number;
      totalVIA: number;
    };
    taxesPaid: {
      active: boolean;
      tdsSalary: number;
      tdsOther: number;
      tcs: number;
      advanceAndSelfAssessment: number;
      totalTaxesPaid: number;
    };
    reconciliation: {
      grossTotalIncome: number;
      totalTaxableIncome: number;
      totalTaxLiability: number;
      netTaxPayable: number;
      refundDue: number;
    };
  };
}

export interface ItdMirrorField {
  id: string;
  itdLabel: string;
  sectionTag: string;
  rawValue: string;
  displayValue: string;
  isNumeric: boolean;
  mandatory?: boolean;
  helperNote?: string;
}

export interface ItdMirrorStep {
  stepNumber: number;
  id: string;
  title: string;
  portalPath: string;
  fields: ItdMirrorField[];
}

export type AutofillScheduleKey =
  | 'regime'
  | 'salary'
  | 'houseProperty'
  | 'capitalGains'
  | 'otherSources'
  | 'deductionsVIA'
  | 'taxesPaid';

export interface AutofillEntryResult {
  id: string;
  scheduleKey: AutofillScheduleKey;
  label: string;
  targetValue: string;
  readbackValue: string;
  status: 'verified' | 'dry-run-match' | 'action-required' | 'mismatch';
  tier: 'Tier 1 (Key)' | 'Tier 2 (Label)' | 'Dropdown+Input' | 'Radio' | 'Unresolved';
  message: string;
}

export interface UndoSnapshotEntry {
  element: HTMLElement;
  kind: 'input' | 'radio' | 'select';
  previousValue: string;
  previousChecked?: boolean;
}

export interface AutofillRunReport {
  mode: 'live' | 'dry-run';
  verifiedCount: number;
  totalTargetCount: number;
  errorCount: number;
  actionRequiredCount: number;
  entries: AutofillEntryResult[];
  actionRequired: AutofillEntryResult[];
  undoSnapshot: UndoSnapshotEntry[];
}

/**
 * Deterministic 64-bit (16 hex char) integrity checksum combining FNV-1a and DJB2-XOR.
 * Runs synchronously in <0.1ms in Node, Browser, and Chrome Extension MV3 content scripts.
 */
export function computePayloadChecksum(
  payload: Omit<SignedAutofillPayload, 'checksum'>,
): string {
  const canonical = JSON.stringify({
    magic: payload.magic,
    version: payload.version,
    profileName: payload.profileName,
    itrForm: payload.itrForm,
    regime: payload.regime,
    optingOutNewRegime: payload.optingOutNewRegime,
    activeScheduleCount: payload.activeScheduleCount,
    schedules: payload.schedules,
  });

  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 0x01000193) >>> 0;
    djb = (((djb << 5) + djb) ^ code) >>> 0;
  }

  return `${fnv.toString(16).padStart(8, '0')}${djb.toString(16).padStart(8, '0')}`;
}

export function verifySignedPayload(
  candidate: unknown,
): { ok: true; payload: SignedAutofillPayload } | { ok: false; error: string } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, error: 'Payload is not a valid JSON object.' };
  }
  const obj = candidate as Record<string, unknown>;
  if (obj.magic !== BRIDGE_MAGIC || obj.version !== 1) {
    return { ok: false, error: 'Unrecognized bridge signature. Copy fresh payload from TAX CALC.' };
  }
  if (typeof obj.checksum !== 'string' || obj.checksum.length !== 16) {
    return { ok: false, error: 'Missing or malformed integrity checksum.' };
  }
  if (!obj.schedules || typeof obj.schedules !== 'object') {
    return { ok: false, error: 'Missing schedule payload data.' };
  }

  const typed = obj as unknown as SignedAutofillPayload;
  const { checksum, ...rest } = typed;
  const expected = computePayloadChecksum(rest);
  if (checksum !== expected) {
    return {
      ok: false,
      error: 'Checksum mismatch — payload was modified or truncated in transit.',
    };
  }
  return { ok: true, payload: typed };
}

function findAllowedDeduction(
  result: TaxComparisonResult,
  winKey: 'new' | 'old',
  matchFn: (code: string) => boolean,
): number {
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  return Math.round(
    win.deductionItems
      .filter((d) => matchFn(d.code.toUpperCase()))
      .reduce((s, d) => s + d.allowed, 0),
  );
}

/**
 * Builds the signed, checksummed JSON bundle for 1-click clipboard copy, postMessage broadcast,
 * and Chrome/Edge Extension autofill execution.
 */
export function buildSignedAutofillPayload(
  state: TaxInputState,
  result: TaxComparisonResult,
  profileName: string,
): SignedAutofillPayload {
  const winKey: 'new' | 'old' = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  const sp = win.specialBreakdown;

  const sec17_1 = Math.round(
    state.employers.reduce(
      (s, e) => s + e.basicDa + e.hraReceived + e.ltaReceived + e.specialAllowances,
      0,
    ),
  );
  const sec17_2 = Math.round(state.employers.reduce((s, e) => s + e.perquisites, 0));
  const sec17_3 = Math.round(state.employers.reduce((s, e) => s + e.profitsInLieu, 0));
  const hra10_13A = winKey === 'old' ? Math.round(result.hraBreakdown.exemptAmount) : 0;
  const lta10_5 =
    winKey === 'old'
      ? Math.round(state.employers.reduce((s, e) => s + Math.min(e.ltaReceived, e.ltaExempt), 0))
      : 0;

  const isHuf = state.profile.entityType === 'huf';
  const salaryActive = !isHuf && win.grossSalary > 0;

  const grossRent = Math.round(state.properties.reduce((s, p) => s + p.grossAnnualRent, 0));
  const municipalTaxes = Math.round(state.properties.reduce((s, p) => s + p.municipalTaxes, 0));
  const homeLoanInterest24b = Math.round(
    state.properties.reduce((s, p) => s + p.homeLoanInterest, 0),
  );
  const hpType: 'self-occupied' | 'let-out' = state.properties.some((p) => p.type === 'let-out')
    ? 'let-out'
    : 'self-occupied';
  const hpActive =
    state.properties.length > 0 &&
    (grossRent > 0 || homeLoanInterest24b > 0 || win.housePropertyNet !== 0);

  const cgActive =
    sp.stcg111ATaxable > 0 ||
    sp.ltcg112ANetBeforeExemption > 0 ||
    sp.realEstateLtcgTaxable > 0 ||
    sp.otherLtcg112Taxable > 0 ||
    win.capitalGainsSlabIncome > 0 ||
    sp.cryptoTaxable > 0;

  const osActive =
    state.otherSources.savingsInterest > 0 ||
    state.otherSources.fdRdBondInterest > 0 ||
    state.otherSources.dividends > 0 ||
    state.otherSources.familyPension > 0 ||
    state.otherSources.taxableGifts > 0 ||
    state.otherSources.lotteryAndGaming > 0;

  const sec80C = findAllowedDeduction(result, winKey, (c) => c.includes('80C)') || c === '80C');
  const sec80CCD1B = findAllowedDeduction(result, winKey, (c) => c.includes('80CCD(1B)'));
  const sec80CCD2 = findAllowedDeduction(result, winKey, (c) => c.includes('80CCD(2)'));
  const sec80D = findAllowedDeduction(result, winKey, (c) => c.includes('80D'));
  const sec80E = findAllowedDeduction(result, winKey, (c) => c.includes('80E)') || c.includes('(80E)'));
  const sec80TTA = findAllowedDeduction(result, winKey, (c) => c.includes('80TTA'));
  const sec80TTB = findAllowedDeduction(result, winKey, (c) => c.includes('80TTB'));
  const sec80G = findAllowedDeduction(result, winKey, (c) => c.includes('80G)') || c.includes('(80G)'));
  const sec80GG = findAllowedDeduction(result, winKey, (c) => c.includes('80GG'));
  const sec80U_DD = findAllowedDeduction(result, winKey, (c) => c.includes('80U') || c.includes('80DD'));
  const viaActive = win.totalChapter6ADeductions > 0;

  const tdsSalary = Math.round(state.taxesPaid.tdsSalary);
  const tdsOther = Math.round(state.taxesPaid.tdsOther);
  const tcs = Math.round(state.taxesPaid.tcsCollected);
  const advanceAndSelfAssessment = Math.round(state.taxesPaid.advanceAndSelfAssessmentTax);
  const taxesPaidActive = win.totalTaxesPaid > 0;

  const activeScheduleCount = [
    salaryActive,
    hpActive,
    cgActive,
    osActive,
    viaActive,
    taxesPaidActive,
  ].filter(Boolean).length;

  const unsigned: Omit<SignedAutofillPayload, 'checksum'> = {
    magic: BRIDGE_MAGIC,
    version: 1,
    timestamp: new Date().toISOString(),
    profileName: profileName.trim() || 'SELF',
    itrForm: result.itr.form,
    regime: winKey,
    optingOutNewRegime: winKey === 'old' ? 'Yes' : 'No',
    activeScheduleCount,
    schedules: {
      salary: {
        active: salaryActive,
        sec17_1: isHuf ? 0 : sec17_1,
        sec17_2: isHuf ? 0 : sec17_2,
        sec17_3: isHuf ? 0 : sec17_3,
        hra10_13A: isHuf ? 0 : hra10_13A,
        lta10_5: isHuf ? 0 : lta10_5,
        stdDeduction16_ia: Math.round(win.standardDeduction),
        professionalTax16_iii: Math.round(win.professionalTaxDeduction),
        netSalary: Math.round(win.netSalary),
      },
      houseProperty: {
        active: hpActive,
        type: hpType,
        grossRent,
        municipalTaxes,
        homeLoanInterest24b,
        netHp: Math.round(win.housePropertyNet),
      },
      capitalGains: {
        active: cgActive,
        stcg111A: Math.round(sp.stcg111ATaxable),
        ltcg112A: Math.round(sp.ltcg112ANetBeforeExemption),
        realEstateLtcg: Math.round(sp.realEstateLtcgTaxable),
        otherLtcg112: Math.round(sp.otherLtcg112Taxable),
        debtOtherStcg: Math.round(win.capitalGainsSlabIncome),
        cryptoVda: Math.round(sp.cryptoTaxable),
        exemptionsTotal: Math.round(sp.exemptions.totalExemptionsApplied),
      },
      otherSources: {
        active: osActive,
        savingsInterest: Math.round(state.otherSources.savingsInterest),
        depositInterest: Math.round(state.otherSources.fdRdBondInterest),
        dividends: Math.round(state.otherSources.dividends),
        familyPension: Math.round(state.otherSources.familyPension),
        taxableGifts: Math.round(state.otherSources.taxableGifts),
        lottery115BB: Math.round(state.otherSources.lotteryAndGaming),
      },
      deductionsVIA: {
        active: viaActive,
        sec80C,
        sec80CCD1B,
        sec80CCD2,
        sec80D,
        sec80E,
        sec80TTA,
        sec80TTB,
        sec80G,
        sec80GG,
        sec80U_DD,
        totalVIA: Math.round(win.totalChapter6ADeductions),
      },
      taxesPaid: {
        active: taxesPaidActive,
        tdsSalary,
        tdsOther,
        tcs,
        advanceAndSelfAssessment,
        totalTaxesPaid: Math.round(win.totalTaxesPaid),
      },
      reconciliation: {
        grossTotalIncome: Math.round(win.grossTotalIncome),
        totalTaxableIncome: Math.round(win.totalTaxableIncome),
        totalTaxLiability: Math.round(win.totalTaxLiability),
        netTaxPayable: Math.round(Math.max(0, win.netTaxPayable)),
        refundDue: Math.round(Math.max(0, -win.netTaxPayable)),
      },
    },
  };

  return {
    ...unsigned,
    checksum: computePayloadChecksum(unsigned),
  };
}

function numericRow(
  id: string,
  itdLabel: string,
  sectionTag: string,
  amount: number,
  helperNote?: string,
): ItdMirrorField {
  const rounded = Math.round(amount);
  return {
    id,
    itdLabel,
    sectionTag,
    rawValue: String(rounded),
    displayValue: formatINR(rounded),
    isNumeric: true,
    helperNote,
  };
}

/**
 * Generates the exact 5-step Online ITD Portal Screen Mirror for `eportal.incometax.gov.in`.
 * Only includes active non-zero schedules + mandatory confirmation rows.
 */
export function buildItdMirrorSteps(
  state: TaxInputState,
  result: TaxComparisonResult,
  profileName: string,
): ItdMirrorStep[] {
  const payload = buildSignedAutofillPayload(state, result, profileName);
  const { salary, houseProperty, capitalGains, otherSources, deductionsVIA, taxesPaid, reconciliation } =
    payload.schedules;

  // Step 1: Personal & Regime Selection (Mandatory confirmations)
  const step1Fields: ItdMirrorField[] = [
    {
      id: 's1-itr-form',
      itdLabel: 'Select ITR Form Applicable (Rule 12)',
      sectionTag: 'ITR Selection',
      rawValue: payload.itrForm,
      displayValue: payload.itrForm,
      isNumeric: false,
      mandatory: true,
    },
    {
      id: 's1-opt-out',
      itdLabel: 'Are you opting out of New Tax Regime u/s 115BAC(6)?',
      sectionTag: 'MANDATORY TOGGLE',
      rawValue: payload.optingOutNewRegime,
      displayValue:
        payload.optingOutNewRegime === 'Yes'
          ? 'Yes (Switch to Old Regime)'
          : 'No (Continue Default New Regime)',
      isNumeric: false,
      mandatory: true,
      helperNote:
        payload.optingOutNewRegime === 'Yes'
          ? 'Old Regime saves you more tax — explicitly click YES on Portal Step 1.'
          : 'Default New Regime wins — leave toggle on NO.',
    },
    {
      id: 's1-status',
      itdLabel: 'Filing Status & Residential Category',
      sectionTag: 'Personal Info',
      rawValue: `${state.profile.entityType === 'huf' ? 'HUF' : 'Individual'} · ${state.profile.residentialStatus === 'nri' ? 'Non-Resident (NRI)' : 'Resident (ROR)'}`,
      displayValue: `${state.profile.entityType === 'huf' ? 'HUF' : 'Individual'} · ${state.profile.residentialStatus === 'nri' ? 'NRI' : 'Resident'}`,
      isNumeric: false,
      mandatory: true,
    },
  ];

  // Step 2: Gross Total Income [Salary, HP, CG, OS] — Active non-zero fields only
  const step2Fields: ItdMirrorField[] = [];
  if (salary.active) {
    if (salary.sec17_1 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-1', 'Salary as per provisions contained in Sec 17(1)', 'Schedule S · 17(1)', salary.sec17_1),
      );
    if (salary.sec17_2 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-2', 'Value of Perquisites as per Sec 17(2)', 'Schedule S · 17(2)', salary.sec17_2),
      );
    if (salary.sec17_3 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-3', 'Profits in lieu of Salary as per Sec 17(3)', 'Schedule S · 17(3)', salary.sec17_3),
      );
    if (salary.hra10_13A > 0)
      step2Fields.push(
        numericRow(
          's2-sal-hra',
          'Exempt Allowances — Sec 10(13A) House Rent Allowance',
          'Schedule S · 10(13A)',
          salary.hra10_13A,
          'Click "+ Add Another" under Allowances Exempt u/s 10 and pick 10(13A).',
        ),
      );
    if (salary.lta10_5 > 0)
      step2Fields.push(
        numericRow(
          's2-sal-lta',
          'Exempt Allowances — Sec 10(5) Leave Travel Assistance',
          'Schedule S · 10(5)',
          salary.lta10_5,
        ),
      );
    if (salary.stdDeduction16_ia > 0)
      step2Fields.push(
        numericRow(
          's2-sal-std',
          'Standard Deduction u/s 16(ia) [IT Act 2025: Sec 19(a)]',
          'Schedule S · 16(ia)',
          salary.stdDeduction16_ia,
          'Auto-populated by portal — verify figure matches.',
        ),
      );
    if (salary.professionalTax16_iii > 0)
      step2Fields.push(
        numericRow(
          's2-sal-pt',
          'Tax on Employment / Professional Tax u/s 16(iii)',
          'Schedule S · 16(iii)',
          salary.professionalTax16_iii,
        ),
      );
  }

  if (houseProperty.active) {
    if (houseProperty.grossRent > 0)
      step2Fields.push(
        numericRow(
          's2-hp-rent',
          'Annual Value / Gross Rent Received (Let-Out Property)',
          'Schedule HP · 23(1)',
          houseProperty.grossRent,
        ),
      );
    if (houseProperty.municipalTaxes > 0)
      step2Fields.push(
        numericRow(
          's2-hp-muni',
          'Tax Paid to Local Authorities (Municipal Taxes)',
          'Schedule HP',
          houseProperty.municipalTaxes,
        ),
      );
    if (houseProperty.homeLoanInterest24b > 0)
      step2Fields.push(
        numericRow(
          's2-hp-24b',
          'Interest Payable on Borrowed Capital u/s 24(b)',
          'Schedule HP · 24(b)',
          houseProperty.homeLoanInterest24b,
        ),
      );
  }

  if (capitalGains.active) {
    if (capitalGains.stcg111A > 0)
      step2Fields.push(
        numericRow(
          's2-cg-111a',
          'Short-Term Capital Gains on Listed Equity u/s 111A (20%)',
          'Schedule CG · 111A',
          capitalGains.stcg111A,
        ),
      );
    if (capitalGains.ltcg112A > 0)
      step2Fields.push(
        numericRow(
          's2-cg-112a',
          'Long-Term Capital Gains on Listed Equity u/s 112A (12.5% above ₹1.25L)',
          'Schedule 112A',
          capitalGains.ltcg112A,
        ),
      );
    if (capitalGains.realEstateLtcg > 0)
      step2Fields.push(
        numericRow(
          's2-cg-re',
          'Long-Term Capital Gains on Land / Building u/s 112',
          'Schedule CG · 112',
          capitalGains.realEstateLtcg,
        ),
      );
    if (capitalGains.otherLtcg112 > 0)
      step2Fields.push(
        numericRow(
          's2-cg-other112',
          'Other Long-Term Capital Gains (Gold / Unlisted / Overseas)',
          'Schedule CG · 112',
          capitalGains.otherLtcg112,
        ),
      );
    if (capitalGains.debtOtherStcg > 0)
      step2Fields.push(
        numericRow(
          's2-cg-debt',
          'Short-Term Capital Gains (Debt MF / Sec 50AA / Other Assets)',
          'Schedule CG · Slab',
          capitalGains.debtOtherStcg,
        ),
      );
    if (capitalGains.cryptoVda > 0)
      step2Fields.push(
        numericRow(
          's2-cg-vda',
          'Income from Transfer of Virtual Digital Assets u/s 115BBH (30%)',
          'Schedule VDA',
          capitalGains.cryptoVda,
        ),
      );
    if (capitalGains.exemptionsTotal > 0)
      step2Fields.push(
        numericRow(
          's2-cg-exempt',
          'Capital Gains Exemptions Claimed (Sec 54 / 54EC / 54F)',
          'Schedule CG · Ded.',
          capitalGains.exemptionsTotal,
        ),
      );
  }

  if (otherSources.active) {
    if (otherSources.savingsInterest > 0)
      step2Fields.push(
        numericRow('s2-os-sav', 'Interest from Saving Bank Account', 'Schedule OS · 1(b)(i)', otherSources.savingsInterest),
      );
    if (otherSources.depositInterest > 0)
      step2Fields.push(
        numericRow(
          's2-os-fd',
          'Interest from Deposit (Bank / Post Office / Co-op FD)',
          'Schedule OS · 1(b)(ii)',
          otherSources.depositInterest,
        ),
      );
    if (otherSources.dividends > 0)
      step2Fields.push(
        numericRow('s2-os-div', 'Dividend Income (Indian Shares / Mutual Funds)', 'Schedule OS · 1(a)', otherSources.dividends),
      );
    if (otherSources.familyPension > 0)
      step2Fields.push(
        numericRow('s2-os-fp', 'Family Pension Received u/s 57(iia)', 'Schedule OS', otherSources.familyPension),
      );
    if (otherSources.taxableGifts > 0)
      step2Fields.push(
        numericRow('s2-os-gift', 'Taxable Gifts & Miscellaneous Income', 'Schedule OS · 56(2)(x)', otherSources.taxableGifts),
      );
    if (otherSources.lottery115BB > 0)
      step2Fields.push(
        numericRow('s2-os-lot', 'Winnings from Lotteries / Online Gaming (30% Flat)', 'Schedule OS · 115BB', otherSources.lottery115BB),
      );
  }

  // Step 3: Total Deductions [VI-A]
  const step3Fields: ItdMirrorField[] = [];
  if (deductionsVIA.sec80C > 0)
    step3Fields.push(numericRow('s3-80c', '80C — LIC, PPF, EPF, ELSS, Home Loan Principal', 'Sec 123 (80C)', deductionsVIA.sec80C));
  if (deductionsVIA.sec80CCD1B > 0)
    step3Fields.push(numericRow('s3-80ccd1b', '80CCD(1B) — Additional Self NPS Contribution', 'Sec 124 (80CCD(1B))', deductionsVIA.sec80CCD1B));
  if (deductionsVIA.sec80CCD2 > 0)
    step3Fields.push(numericRow('s3-80ccd2', '80CCD(2) — Employer Contribution to NPS', 'Sec 124 (80CCD(2))', deductionsVIA.sec80CCD2));
  if (deductionsVIA.sec80D > 0)
    step3Fields.push(numericRow('s3-80d', '80D — Health Insurance Premium & Preventive Checkup', 'Sec 126 (80D)', deductionsVIA.sec80D));
  if (deductionsVIA.sec80E > 0)
    step3Fields.push(numericRow('s3-80e', '80E — Interest on Higher Education Loan', 'Sec 129 (80E)', deductionsVIA.sec80E));
  if (deductionsVIA.sec80TTA > 0)
    step3Fields.push(numericRow('s3-80tta', '80TTA — Interest on Savings Bank (<60)', 'Sec 137 (80TTA)', deductionsVIA.sec80TTA));
  if (deductionsVIA.sec80TTB > 0)
    step3Fields.push(numericRow('s3-80ttb', '80TTB — Interest on Deposits (Senior Citizen)', 'Sec 137 (80TTB)', deductionsVIA.sec80TTB));
  if (deductionsVIA.sec80G > 0)
    step3Fields.push(numericRow('s3-80g', '80G — Donations to Eligible Funds & Charities', 'Sec 133 (80G)', deductionsVIA.sec80G));
  if (deductionsVIA.sec80GG > 0)
    step3Fields.push(numericRow('s3-80gg', '80GG — Rent Paid without HRA', 'Sec 134 (80GG)', deductionsVIA.sec80GG));
  if (deductionsVIA.sec80U_DD > 0)
    step3Fields.push(numericRow('s3-80udd', '80DD / 80U — Specified Disability Deduction', 'Sec 127/128', deductionsVIA.sec80U_DD));
  if (step3Fields.length === 0) {
    step3Fields.push({
      id: 's3-none',
      itdLabel: 'Confirm Zero Chapter VI-A Deductions (Skip Schedule VI-A)',
      sectionTag: payload.regime === 'new' ? 'NEW REGIME' : 'NONE',
      rawValue: '0',
      displayValue: '₹0 (Click Continue)',
      isNumeric: true,
      mandatory: true,
    });
  }

  // Step 4: Taxes Paid [TDS/TCS/Challan 280]
  const step4Fields: ItdMirrorField[] = [];
  if (taxesPaid.tdsSalary > 0)
    step4Fields.push(numericRow('s4-tds-sal', 'Total TDS Deducted on Salary (Schedule TDS1)', 'Form 16 / 26AS', taxesPaid.tdsSalary));
  if (taxesPaid.tdsOther > 0)
    step4Fields.push(numericRow('s4-tds-oth', 'Total TDS Other Than Salary (Schedule TDS2)', 'Form 16A / AIS', taxesPaid.tdsOther));
  if (taxesPaid.tcs > 0)
    step4Fields.push(numericRow('s4-tcs', 'Total Tax Collected at Source (Schedule TCS)', 'Form 27D', taxesPaid.tcs));
  if (taxesPaid.advanceAndSelfAssessment > 0)
    step4Fields.push(numericRow('s4-adv', 'Advance Tax & Self-Assessment Tax Paid (Schedule IT)', 'Challan 280', taxesPaid.advanceAndSelfAssessment));
  step4Fields.push(
    numericRow('s4-total', 'Total Taxes Paid Credit (Verify Portal Total Matches)', 'PartB-TTI · 10', taxesPaid.totalTaxesPaid),
  );

  // Step 5: Final Tax Liability Reconciliation
  const step5Fields: ItdMirrorField[] = [
    numericRow('s5-gti', 'Gross Total Income (Part B-TI)', 'Check Total', reconciliation.grossTotalIncome),
    numericRow('s5-ti', 'Total Taxable Income (Rounded u/s 288A)', 'Part B-TI · 11', reconciliation.totalTaxableIncome),
    numericRow('s5-tax', 'Gross Tax Liability (Incl. Surcharge & 4% Cess)', 'Part B-TTI · 7', reconciliation.totalTaxLiability),
    reconciliation.netTaxPayable > 0
      ? numericRow(
          's5-balance',
          'Net Self-Assessment Tax Payable (Pay via e-Pay Tax Challan 280)',
          'PAYABLE',
          reconciliation.netTaxPayable,
        )
      : numericRow(
          's5-refund',
          'Net Refund Due to Nominated Primary Bank Account',
          'REFUND',
          reconciliation.refundDue,
        ),
  ];

  return [
    {
      stepNumber: 1,
      id: 'step-1-personal',
      title: '1. Personal & Regime Selection',
      portalPath: 'e-File → Income Tax Returns → File ITR → Personal Information',
      fields: step1Fields,
    },
    {
      stepNumber: 2,
      id: 'step-2-gti',
      title: '2. Gross Total Income [Salary, HP, CG, OS]',
      portalPath: 'Schedule S · Schedule HP · Schedule CG/112A · Schedule OS',
      fields: step2Fields.length > 0 ? step2Fields : [numericRow('s2-zero', 'Gross Total Income', 'Part B-TI', 0)],
    },
    {
      stepNumber: 3,
      id: 'step-3-via',
      title: '3. Total Deductions [Schedule VI-A]',
      portalPath: 'Schedule VI-A → Chapter VI-A Deductions',
      fields: step3Fields,
    },
    {
      stepNumber: 4,
      id: 'step-4-taxes',
      title: '4. Taxes Paid [TDS / TCS / Challan 280]',
      portalPath: 'Schedule TDS1 · Schedule TDS2 · Schedule TCS · Schedule IT',
      fields: step4Fields,
    },
    {
      stepNumber: 5,
      id: 'step-5-reconcile',
      title: '5. Final Tax Liability Reconciliation',
      portalPath: 'Total Tax Liability → Preview & Proceed to Verification',
      fields: step5Fields,
    },
  ];
}

// ============================================================================
// STRICT 3-TIER DETERMINISTIC DOM AUTOFILL ENGINE (Angular / React Compatible)
// ============================================================================

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeLabel(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

function isEditableVisibleInput(el: Element | null): el is HTMLInputElement {
  if (!el || el.tagName !== 'INPUT') return false;
  const input = el as HTMLInputElement;
  if (input.disabled || input.readOnly) return false;
  if (input.type === 'hidden') return false;
  if (typeof window !== 'undefined') {
    const style = window.getComputedStyle(input);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

/**
 * Sets value on an Angular Reactive Form or React controlled `<input>` using the native
 * HTMLInputElement prototype setter and dispatches bubbling input/change/blur events.
 */
export function setReactiveInputValue(el: HTMLInputElement, rawValue: number | string): void {
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  el.focus();
  const formatted =
    typeof rawValue === 'number' ? String(Math.round(rawValue)) : String(rawValue);
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(el, formatted);
  } else {
    el.value = formatted;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

export function setReactiveSelectValue(el: HTMLSelectElement, code: string): boolean {
  const targetNorm = normalizeLabel(code);
  const matchingOption = Array.from(el.options).find(
    (opt) =>
      normalizeLabel(opt.value) === targetNorm ||
      normalizeLabel(opt.textContent ?? '').includes(targetNorm),
  );
  if (!matchingOption) return false;

  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(el, matchingOption.value);
  } else {
    el.value = matchingOption.value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
  return el.value === matchingOption.value;
}

function resolveTargetInput(
  scopeRoot: HTMLElement,
  tier1Keys: string[],
  tier2Labels: string[],
): { input: HTMLInputElement; tier: 'Tier 1 (Key)' | 'Tier 2 (Label)' } | null {
  // Tier 1: Explicit formcontrolname / data-itd-field / id / name dictionary keys
  for (const key of tier1Keys) {
    const escaped = key.replace(/"/g, '\\"');
    const selectors = [
      `input[formcontrolname="${escaped}"]`,
      `input[data-itd-field="${escaped}"]`,
      `input[name="${escaped}"]`,
      `input[id="${escaped}"]`,
    ];
    for (const sel of selectors) {
      const candidate = scopeRoot.querySelector(sel);
      if (isEditableVisibleInput(candidate)) {
        return { input: candidate, tier: 'Tier 1 (Key)' };
      }
    }
  }

  // Tier 2: Exact normalized statutory label text matched to visible non-readonly input in same row
  const rows = Array.from(
    scopeRoot.querySelectorAll('[data-itd-row], .itd-field-row, tr, label'),
  );
  for (const labelNeedle of tier2Labels) {
    const normNeedle = normalizeLabel(labelNeedle);
    for (const row of rows) {
      const rowText = normalizeLabel(row.textContent ?? '');
      if (!rowText.includes(normNeedle)) continue;
      const inputs = Array.from(row.querySelectorAll('input')).filter(isEditableVisibleInput);
      if (inputs.length === 1) {
        return { input: inputs[0], tier: 'Tier 2 (Label)' };
      }
    }
  }

  return null;
}

export function clearAutofillHighlights(containerRoot: HTMLElement): void {
  const badges = containerRoot.querySelectorAll('[data-tc-autofill-badge="true"]');
  badges.forEach((b) => b.remove());

  const highlighted = containerRoot.querySelectorAll<HTMLElement>('[data-tc-autofill-state]');
  highlighted.forEach((el) => {
    el.removeAttribute('data-tc-autofill-state');
    el.style.outline = '';
    el.style.outlineOffset = '';
    el.style.boxShadow = '';
  });
}

function decorateElement(
  el: HTMLElement,
  mode: 'verified' | 'dry-run' | 'mismatch',
  badgeText: string,
): void {
  el.setAttribute('data-tc-autofill-state', mode);
  if (mode === 'verified') {
    el.style.outline = '2px solid #059669';
    el.style.outlineOffset = '1px';
    el.style.boxShadow = '0 0 0 3px rgba(5, 150, 105, 0.16)';
  } else if (mode === 'dry-run') {
    el.style.outline = '2px dashed #2563eb';
    el.style.outlineOffset = '1px';
    el.style.boxShadow = '0 0 0 3px rgba(37, 99, 235, 0.14)';
  } else {
    el.style.outline = '2px solid #dc2626';
    el.style.outlineOffset = '1px';
  }

  const host = el.closest('[data-itd-row]') ?? el.parentElement;
  if (!host) return;
  const existing = host.querySelector('[data-tc-autofill-badge="true"]');
  if (existing) existing.remove();

  const badge = document.createElement('span');
  badge.setAttribute('data-tc-autofill-badge', 'true');
  badge.textContent = badgeText;
  badge.style.display = 'inline-flex';
  badge.style.alignItems = 'center';
  badge.style.marginLeft = '8px';
  badge.style.padding = '2px 7px';
  badge.style.borderRadius = '4px';
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '700';
  badge.style.letterSpacing = '0.06em';
  badge.style.fontFamily = "'Montserrat', sans-serif";
  badge.style.fontVariantNumeric = 'tabular-nums';
  badge.style.whiteSpace = 'nowrap';
  if (mode === 'verified') {
    badge.style.background = 'rgba(5, 150, 105, 0.14)';
    badge.style.color = '#059669';
    badge.style.border = '1px solid rgba(5, 150, 105, 0.45)';
  } else if (mode === 'dry-run') {
    badge.style.background = 'rgba(37, 99, 235, 0.12)';
    badge.style.color = '#2563eb';
    badge.style.border = '1px solid rgba(37, 99, 235, 0.4)';
  } else {
    badge.style.background = 'rgba(220, 38, 38, 0.12)';
    badge.style.color = '#dc2626';
    badge.style.border = '1px solid rgba(220, 38, 38, 0.4)';
  }

  const badgeSlot = host.querySelector('[data-itd-badge-slot]') ?? el.parentElement;
  badgeSlot?.appendChild(badge);
}

interface InternalFieldSpec {
  id: string;
  scheduleKey: AutofillScheduleKey;
  label: string;
  kind: 'radio' | 'number' | 'sec10-exemption';
  value: number | string;
  exemptionCode?: '10(13A)' | '10(5)';
  tier1Keys: string[];
  tier2Labels: string[];
}

function buildFieldSpecsFromPayload(payload: SignedAutofillPayload): InternalFieldSpec[] {
  const { salary, houseProperty, capitalGains, otherSources, deductionsVIA, taxesPaid } =
    payload.schedules;
  const specs: InternalFieldSpec[] = [
    {
      id: 'regime-opt-out',
      scheduleKey: 'regime',
      label: 'Opting out of New Tax Regime u/s 115BAC(6)',
      kind: 'radio',
      value: payload.optingOutNewRegime,
      tier1Keys: ['optOutNewRegime'],
      tier2Labels: ['opting out of new tax regime', '115bac(6)'],
    },
  ];

  if (salary.active) {
    if (salary.sec17_1 > 0)
      specs.push({
        id: 'sal-17-1',
        scheduleKey: 'salary',
        label: 'Salary u/s 17(1)',
        kind: 'number',
        value: salary.sec17_1,
        tier1Keys: ['salarySec17_1', 'salary', 'sec17_1'],
        tier2Labels: ['17(1)', 'salary as per provisions'],
      });
    if (salary.sec17_2 > 0)
      specs.push({
        id: 'sal-17-2',
        scheduleKey: 'salary',
        label: 'Perquisites u/s 17(2)',
        kind: 'number',
        value: salary.sec17_2,
        tier1Keys: ['perquisitesSec17_2', 'perquisites', 'sec17_2'],
        tier2Labels: ['17(2)', 'value of perquisites'],
      });
    if (salary.sec17_3 > 0)
      specs.push({
        id: 'sal-17-3',
        scheduleKey: 'salary',
        label: 'Profits in Lieu u/s 17(3)',
        kind: 'number',
        value: salary.sec17_3,
        tier1Keys: ['profitsSec17_3', 'profitsInLieu', 'sec17_3'],
        tier2Labels: ['17(3)', 'profits in lieu'],
      });
    if (salary.hra10_13A > 0)
      specs.push({
        id: 'sal-hra-10-13a',
        scheduleKey: 'salary',
        label: 'HRA Exemption u/s 10(13A)',
        kind: 'sec10-exemption',
        exemptionCode: '10(13A)',
        value: salary.hra10_13A,
        tier1Keys: ['sec10_13A'],
        tier2Labels: ['10(13A)'],
      });
    if (salary.lta10_5 > 0)
      specs.push({
        id: 'sal-lta-10-5',
        scheduleKey: 'salary',
        label: 'LTA Exemption u/s 10(5)',
        kind: 'sec10-exemption',
        exemptionCode: '10(5)',
        value: salary.lta10_5,
        tier1Keys: ['sec10_5'],
        tier2Labels: ['10(5)'],
      });
    if (salary.professionalTax16_iii > 0)
      specs.push({
        id: 'sal-pt-16-iii',
        scheduleKey: 'salary',
        label: 'Professional Tax u/s 16(iii)',
        kind: 'number',
        value: salary.professionalTax16_iii,
        tier1Keys: ['profTax16_iii', 'professionalTax', 'sec16_iii'],
        tier2Labels: ['16(iii)', 'professional tax'],
      });
  }

  if (houseProperty.active) {
    if (houseProperty.grossRent > 0)
      specs.push({
        id: 'hp-gross-rent',
        scheduleKey: 'houseProperty',
        label: 'Annual Value / Gross Rent',
        kind: 'number',
        value: houseProperty.grossRent,
        tier1Keys: ['hpGrossRent', 'grossRentReceived'],
        tier2Labels: ['annual value / gross rent', 'gross rent'],
      });
    if (houseProperty.municipalTaxes > 0)
      specs.push({
        id: 'hp-muni-tax',
        scheduleKey: 'houseProperty',
        label: 'Municipal Taxes Paid',
        kind: 'number',
        value: houseProperty.municipalTaxes,
        tier1Keys: ['hpMunicipalTax', 'taxPaidLocalAuth'],
        tier2Labels: ['municipal taxes', 'local authorities'],
      });
    if (houseProperty.homeLoanInterest24b > 0)
      specs.push({
        id: 'hp-24b',
        scheduleKey: 'houseProperty',
        label: '24(b) Home Loan Interest',
        kind: 'number',
        value: houseProperty.homeLoanInterest24b,
        tier1Keys: ['hpInterest24b', 'interestPayable24b'],
        tier2Labels: ['24(b)', 'interest payable on borrowed capital'],
      });
  }

  if (capitalGains.active) {
    if (capitalGains.stcg111A > 0)
      specs.push({
        id: 'cg-111a',
        scheduleKey: 'capitalGains',
        label: 'STCG u/s 111A (20% Equity)',
        kind: 'number',
        value: capitalGains.stcg111A,
        tier1Keys: ['cgStcg111A', 'stcg111A'],
        tier2Labels: ['111a', 'short-term equity'],
      });
    if (capitalGains.ltcg112A > 0)
      specs.push({
        id: 'cg-112a',
        scheduleKey: 'capitalGains',
        label: 'LTCG u/s 112A (12.5% Listed Equity)',
        kind: 'number',
        value: capitalGains.ltcg112A,
        tier1Keys: ['cgLtcg112A', 'ltcg112A'],
        tier2Labels: ['112a', 'long-term equity'],
      });
    if (capitalGains.otherLtcg112 + capitalGains.realEstateLtcg > 0)
      specs.push({
        id: 'cg-112-other',
        scheduleKey: 'capitalGains',
        label: 'Other LTCG u/s 112 (Property/Gold)',
        kind: 'number',
        value: capitalGains.otherLtcg112 + capitalGains.realEstateLtcg,
        tier1Keys: ['cgOtherLtcg112', 'otherLtcg112'],
        tier2Labels: ['other ltcg u/s 112', 'property / gold ltcg'],
      });
    if (capitalGains.cryptoVda > 0)
      specs.push({
        id: 'cg-vda',
        scheduleKey: 'capitalGains',
        label: 'VDA / Crypto u/s 115BBH (30%)',
        kind: 'number',
        value: capitalGains.cryptoVda,
        tier1Keys: ['cgCryptoVda', 'vda115BBH'],
        tier2Labels: ['115bbh', 'virtual digital assets'],
      });
  }

  if (otherSources.active) {
    if (otherSources.savingsInterest > 0)
      specs.push({
        id: 'os-savings',
        scheduleKey: 'otherSources',
        label: 'Savings Bank Interest',
        kind: 'number',
        value: otherSources.savingsInterest,
        tier1Keys: ['osSavingsInterest', 'savingsBankInterest'],
        tier2Labels: ['savings bank interest', 'saving bank'],
      });
    if (otherSources.depositInterest > 0)
      specs.push({
        id: 'os-deposit',
        scheduleKey: 'otherSources',
        label: 'Deposit Interest (FD / RD / Bond)',
        kind: 'number',
        value: otherSources.depositInterest,
        tier1Keys: ['osDepositInterest', 'depositInterest'],
        tier2Labels: ['deposit interest', 'fd / rd'],
      });
    if (otherSources.dividends > 0)
      specs.push({
        id: 'os-dividends',
        scheduleKey: 'otherSources',
        label: 'Dividend Income',
        kind: 'number',
        value: otherSources.dividends,
        tier1Keys: ['osDividends', 'dividendIncome'],
        tier2Labels: ['dividend income'],
      });
    if (otherSources.familyPension > 0)
      specs.push({
        id: 'os-family-pension',
        scheduleKey: 'otherSources',
        label: 'Family Pension',
        kind: 'number',
        value: otherSources.familyPension,
        tier1Keys: ['osFamilyPension', 'familyPension'],
        tier2Labels: ['family pension'],
      });
  }

  if (deductionsVIA.active) {
    if (deductionsVIA.sec80C > 0)
      specs.push({
        id: 'via-80c',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80C Investments',
        kind: 'number',
        value: deductionsVIA.sec80C,
        tier1Keys: ['ded80C', 'sec80C'],
        tier2Labels: ['80c'],
      });
    if (deductionsVIA.sec80CCD1B > 0)
      specs.push({
        id: 'via-80ccd1b',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80CCD(1B) Self NPS',
        kind: 'number',
        value: deductionsVIA.sec80CCD1B,
        tier1Keys: ['ded80CCD1B', 'sec80CCD1B'],
        tier2Labels: ['80ccd(1b)'],
      });
    if (deductionsVIA.sec80CCD2 > 0)
      specs.push({
        id: 'via-80ccd2',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80CCD(2) Employer NPS',
        kind: 'number',
        value: deductionsVIA.sec80CCD2,
        tier1Keys: ['ded80CCD2', 'sec80CCD2'],
        tier2Labels: ['80ccd(2)'],
      });
    if (deductionsVIA.sec80D > 0)
      specs.push({
        id: 'via-80d',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80D Health Insurance',
        kind: 'number',
        value: deductionsVIA.sec80D,
        tier1Keys: ['ded80D', 'sec80D'],
        tier2Labels: ['80d'],
      });
    if (deductionsVIA.sec80E > 0)
      specs.push({
        id: 'via-80e',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80E Education Loan',
        kind: 'number',
        value: deductionsVIA.sec80E,
        tier1Keys: ['ded80E', 'sec80E'],
        tier2Labels: ['80e'],
      });
    if (deductionsVIA.sec80TTA > 0)
      specs.push({
        id: 'via-80tta',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80TTA Savings Interest',
        kind: 'number',
        value: deductionsVIA.sec80TTA,
        tier1Keys: ['ded80TTA', 'sec80TTA'],
        tier2Labels: ['80tta'],
      });
    if (deductionsVIA.sec80TTB > 0)
      specs.push({
        id: 'via-80ttb',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80TTB Senior Interest',
        kind: 'number',
        value: deductionsVIA.sec80TTB,
        tier1Keys: ['ded80TTB', 'sec80TTB'],
        tier2Labels: ['80ttb'],
      });
    if (deductionsVIA.sec80G > 0)
      specs.push({
        id: 'via-80g',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80G Donations',
        kind: 'number',
        value: deductionsVIA.sec80G,
        tier1Keys: ['ded80G', 'sec80G'],
        tier2Labels: ['80g'],
      });
  }

  if (taxesPaid.active) {
    if (taxesPaid.tdsSalary > 0)
      specs.push({
        id: 'tp-tds-sal',
        scheduleKey: 'taxesPaid',
        label: 'TDS on Salary (Schedule TDS1)',
        kind: 'number',
        value: taxesPaid.tdsSalary,
        tier1Keys: ['tpTdsSalary', 'tdsSalary'],
        tier2Labels: ['tds on salary', 'schedule tds1'],
      });
    if (taxesPaid.tdsOther > 0)
      specs.push({
        id: 'tp-tds-oth',
        scheduleKey: 'taxesPaid',
        label: 'TDS Other Than Salary (TDS2)',
        kind: 'number',
        value: taxesPaid.tdsOther,
        tier1Keys: ['tpTdsOther', 'tdsOther'],
        tier2Labels: ['tds other than salary', 'tds2'],
      });
    if (taxesPaid.advanceAndSelfAssessment > 0)
      specs.push({
        id: 'tp-adv',
        scheduleKey: 'taxesPaid',
        label: 'Advance / Self-Assessment Tax',
        kind: 'number',
        value: taxesPaid.advanceAndSelfAssessment,
        tier1Keys: ['tpAdvanceTax', 'advanceTaxPaid'],
        tier2Labels: ['advance / self-assessment', 'challan 280'],
      });
  }

  return specs;
}

async function ensureScheduleExpanded(
  containerRoot: HTMLElement,
  scheduleKey: AutofillScheduleKey,
): Promise<HTMLElement> {
  const section = containerRoot.querySelector<HTMLElement>(
    `[data-itd-schedule="${scheduleKey}"]`,
  );
  if (!section) return containerRoot;

  const toggleBtn = section.querySelector<HTMLButtonElement>(
    'button[aria-expanded="false"]',
  );
  if (toggleBtn) {
    toggleBtn.click();
    await sleep(40);
  }
  return section;
}

async function waitForNewSec10Row(
  scopeRoot: HTMLElement,
  previousCount: number,
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const check = () => {
      const rows = scopeRoot.querySelectorAll<HTMLElement>('[data-itd-sec10-row]');
      if (rows.length > previousCount) {
        return rows[rows.length - 1];
      }
      return null;
    };
    const immediate = check();
    if (immediate) {
      resolve(immediate);
      return;
    }

    const observer = new MutationObserver(() => {
      const found = check();
      if (found) {
        observer.disconnect();
        resolve(found);
      }
    });
    observer.observe(scopeRoot, { childList: true, subtree: true });

    setTimeout(() => {
      observer.disconnect();
      resolve(check());
    }, 120);
  });
}

/**
 * Executes the sequential 35ms fluid 3-Tier DOM Autofill Engine on either the
 * In-App Mock ITD Portal Sandbox OR live ITD e-Filing schedule panels.
 */
export async function runDomAutofill(
  containerRoot: HTMLElement,
  payload: SignedAutofillPayload,
  options?: {
    dryRun?: boolean;
    stepDelayMs?: number;
    onProgress?: (entry: AutofillEntryResult, done: number, total: number) => void;
  },
): Promise<AutofillRunReport> {
  const dryRun = Boolean(options?.dryRun);
  const stepDelayMs = options?.stepDelayMs ?? 35;

  clearAutofillHighlights(containerRoot);

  const specs = buildFieldSpecsFromPayload(payload);
  const entries: AutofillEntryResult[] = [];
  const undoSnapshot: UndoSnapshotEntry[] = [];

  for (let idx = 0; idx < specs.length; idx++) {
    const spec = specs[idx];
    const scope = await ensureScheduleExpanded(containerRoot, spec.scheduleKey);

    if (spec.kind === 'radio') {
      const targetVal = String(spec.value);
      const radios = Array.from(
        scope.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      );
      const targetRadio = radios.find(
        (r) => r.value.toLowerCase() === targetVal.toLowerCase(),
      );
      if (!targetRadio) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetVal,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          message: 'Regime opt-out radio control not visible on active screen.',
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      if (dryRun) {
        decorateElement(targetRadio, 'dry-run', `PREVIEW: ${targetVal}`);
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetVal,
          readbackValue: targetRadio.checked ? targetVal : 'Unchecked',
          status: 'dry-run-match',
          tier: 'Radio',
          message: `Matched Regime radio "${targetVal}" (Dry-Run — no change applied).`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        await sleep(stepDelayMs);
        continue;
      }

      const prevCheckedRadio = radios.find((r) => r.checked);
      if (prevCheckedRadio) {
        undoSnapshot.push({
          element: prevCheckedRadio,
          kind: 'radio',
          previousValue: prevCheckedRadio.value,
          previousChecked: true,
        });
      }

      targetRadio.click();
      await sleep(50);

      const verified = targetRadio.checked;
      decorateElement(
        targetRadio,
        verified ? 'verified' : 'mismatch',
        verified ? `FILLED: ${targetVal}` : 'VERIFY RADIO',
      );
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetVal,
        readbackValue: verified ? targetVal : 'Unchecked',
        status: verified ? 'verified' : 'mismatch',
        tier: 'Radio',
        message: verified
          ? `Verified Regime Opt-Out = ${targetVal}.`
          : 'Radio toggle did not persist after click.',
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    if (spec.kind === 'sec10-exemption' && spec.exemptionCode) {
      const targetStr = String(Math.round(Number(spec.value)));
      const existingRows = Array.from(
        scope.querySelectorAll<HTMLElement>('[data-itd-sec10-row]'),
      );
      let row = existingRows.find((r) => {
        const sel = r.querySelector<HTMLSelectElement>('select');
        return sel && sel.value === spec.exemptionCode;
      });

      if (!row && !dryRun) {
        const emptyRow = existingRows.find((r) => {
          const sel = r.querySelector<HTMLSelectElement>('select');
          return sel && (!sel.value || sel.value === '');
        });
        if (emptyRow) {
          row = emptyRow;
        } else {
          const addBtn = scope.querySelector<HTMLButtonElement>(
            '[data-itd-action="add-sec10"]',
          );
          if (addBtn) {
            addBtn.click();
            row = (await waitForNewSec10Row(scope, existingRows.length)) ?? undefined;
            await sleep(40);
          }
        }
      }

      if (dryRun) {
        const addBtn = scope.querySelector<HTMLElement>('[data-itd-action="add-sec10"]');
        const targetEl = row ?? addBtn;
        if (targetEl) {
          decorateElement(
            targetEl,
            'dry-run',
            `PREVIEW: ${spec.exemptionCode} · ${formatINR(Number(targetStr))}`,
          );
          const entry: AutofillEntryResult = {
            id: spec.id,
            scheduleKey: spec.scheduleKey,
            label: spec.label,
            targetValue: targetStr,
            readbackValue: 'Preview',
            status: 'dry-run-match',
            tier: 'Dropdown+Input',
            message: `Will select ${spec.exemptionCode} and enter ${formatINR(Number(targetStr))}.`,
          };
          entries.push(entry);
          options?.onProgress?.(entry, idx + 1, specs.length);
          await sleep(stepDelayMs);
          continue;
        }
      }

      if (!row) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetStr,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          message: `Click "+ Add Another" under Sec 10 Exemptions, pick ${spec.exemptionCode}, and enter ${targetStr}.`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      const selectEl = row.querySelector<HTMLSelectElement>('select');
      const amountEl = row.querySelector<HTMLInputElement>('input');
      if (!selectEl || !amountEl) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetStr,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          message: `Sec 10 row missing dropdown or amount box for ${spec.exemptionCode}.`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      undoSnapshot.push({
        element: selectEl,
        kind: 'select',
        previousValue: selectEl.value,
      });
      undoSnapshot.push({
        element: amountEl,
        kind: 'input',
        previousValue: amountEl.value,
      });

      const selectedOk = setReactiveSelectValue(selectEl, spec.exemptionCode);
      await sleep(40);
      setReactiveInputValue(amountEl, targetStr);
      await sleep(50);

      const readback = amountEl.value.replace(/[^0-9.-]/g, '');
      const verified = selectedOk && selectEl.value === spec.exemptionCode && readback === targetStr;
      decorateElement(
        amountEl,
        verified ? 'verified' : 'mismatch',
        verified ? `FILLED: ${formatINR(Number(targetStr))}` : 'VERIFY ROW',
      );
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: readback,
        status: verified ? 'verified' : 'mismatch',
        tier: 'Dropdown+Input',
        message: verified
          ? `Selected ${spec.exemptionCode} & verified ${formatINR(Number(targetStr))}.`
          : `Expected ${spec.exemptionCode} = ${targetStr}, readback "${readback}".`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    // Standard Numeric Field — 3-Tier Deterministic Resolver
    const targetStr = String(Math.round(Number(spec.value)));
    const resolved = resolveTargetInput(scope, spec.tier1Keys, spec.tier2Labels);
    if (!resolved) {
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: '',
        status: 'action-required',
        tier: 'Unresolved',
        message: `Open matching ITD schedule or fill ${formatINR(Number(targetStr))} manually.`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      continue;
    }

    if (dryRun) {
      decorateElement(resolved.input, 'dry-run', `PREVIEW: ${formatINR(Number(targetStr))}`);
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: resolved.input.value || '0',
        status: 'dry-run-match',
        tier: resolved.tier,
        message: `Matched via ${resolved.tier} (Dry-Run).`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    undoSnapshot.push({
      element: resolved.input,
      kind: 'input',
      previousValue: resolved.input.value,
    });

    setReactiveInputValue(resolved.input, targetStr);
    await sleep(50);

    const readback = resolved.input.value.replace(/[^0-9.-]/g, '');
    const verified = readback === targetStr;
    decorateElement(
      resolved.input,
      verified ? 'verified' : 'mismatch',
      verified ? `FILLED: ${formatINR(Number(targetStr))}` : 'MISMATCH',
    );
    const entry: AutofillEntryResult = {
      id: spec.id,
      scheduleKey: spec.scheduleKey,
      label: spec.label,
      targetValue: targetStr,
      readbackValue: readback,
      status: verified ? 'verified' : 'mismatch',
      tier: resolved.tier,
      message: verified
        ? `Verified readback ${formatINR(Number(targetStr))} via ${resolved.tier}.`
        : `Readback "${readback}" did not match target "${targetStr}".`,
    };
    entries.push(entry);
    options?.onProgress?.(entry, idx + 1, specs.length);
    await sleep(stepDelayMs);
  }

  const verifiedCount = entries.filter(
    (e) => e.status === 'verified' || e.status === 'dry-run-match',
  ).length;
  const errorCount = entries.filter((e) => e.status === 'mismatch').length;
  const actionRequired = entries.filter(
    (e) => e.status === 'action-required' || e.status === 'mismatch',
  );

  return {
    mode: dryRun ? 'dry-run' : 'live',
    verifiedCount,
    totalTargetCount: entries.length,
    errorCount,
    actionRequiredCount: actionRequired.length,
    entries,
    actionRequired,
    undoSnapshot,
  };
}

export function undoDomAutofill(
  containerRoot: HTMLElement,
  snapshot: UndoSnapshotEntry[],
): void {
  for (let i = snapshot.length - 1; i >= 0; i--) {
    const item = snapshot[i];
    if (!item.element.isConnected) continue;
    if (item.kind === 'input') {
      setReactiveInputValue(item.element as HTMLInputElement, item.previousValue);
    } else if (item.kind === 'select') {
      setReactiveSelectValue(item.element as HTMLSelectElement, item.previousValue);
    } else if (item.kind === 'radio' && item.previousChecked) {
      (item.element as HTMLInputElement).click();
    }
  }
  clearAutofillHighlights(containerRoot);
}
