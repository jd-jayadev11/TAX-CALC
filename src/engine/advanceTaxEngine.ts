import {
  FivePeriodTuple,
  RegimeResult,
  TaxComparisonResult,
  TaxInputState,
} from './types';

export interface StatutoryPeriodDef {
  index: 0 | 1 | 2 | 3 | 4;
  code: 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'POST-Q4';
  label: string;
  rangeLabel: string;
  dueDate: string; // YYYY-MM-DD
  dueDateDisplay: string;
  cumPercent: number; // 0.15, 0.45, 0.75, 1.0, 1.0
  safeHarborPercent: number | null; // 0.12, 0.36, null, null, null
  interestMonths: number; // 3, 3, 3, 1, 0
}

export const STATUTORY_PERIODS: StatutoryPeriodDef[] = [
  {
    index: 0,
    code: 'Q1',
    label: 'Q1 (Up to 15 Jun)',
    rangeLabel: 'Apr 1 – Jun 15, 2026',
    dueDate: '2026-06-15',
    dueDateDisplay: '15 Jun 2026',
    cumPercent: 0.15,
    safeHarborPercent: 0.12,
    interestMonths: 3,
  },
  {
    index: 1,
    code: 'Q2',
    label: 'Q2 (16 Jun – 15 Sep)',
    rangeLabel: 'Jun 16 – Sep 15, 2026',
    dueDate: '2026-09-15',
    dueDateDisplay: '15 Sep 2026',
    cumPercent: 0.45,
    safeHarborPercent: 0.36,
    interestMonths: 3,
  },
  {
    index: 2,
    code: 'Q3',
    label: 'Q3 (16 Sep – 15 Dec)',
    rangeLabel: 'Sep 16 – Dec 15, 2026',
    dueDate: '2026-12-15',
    dueDateDisplay: '15 Dec 2026',
    cumPercent: 0.75,
    safeHarborPercent: null,
    interestMonths: 3,
  },
  {
    index: 3,
    code: 'Q4',
    label: 'Q4 (16 Dec – 15 Mar)',
    rangeLabel: 'Dec 16, 2026 – Mar 15, 2027',
    dueDate: '2027-03-15',
    dueDateDisplay: '15 Mar 2027',
    cumPercent: 1.0,
    safeHarborPercent: null,
    interestMonths: 1,
  },
  {
    index: 4,
    code: 'POST-Q4',
    label: 'Post-Q4 (16 Mar – 31 Mar)',
    rangeLabel: 'Mar 16 – Mar 31, 2027',
    dueDate: '2027-03-31',
    dueDateDisplay: '31 Mar 2027',
    cumPercent: 1.0,
    safeHarborPercent: null,
    interestMonths: 0,
  },
];

export interface InstallmentRowResult {
  code: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  dueDate: string;
  dueDateDisplay: string;
  targetPercent: number; // e.g. 15, 45, 75, 100 (or 0 for presumptive Q1-Q3)
  safeHarborPercent: number | null;
  regularDueCumulative: number;
  provisoDueCumulative: number;
  totalRequiredCumulative: number;
  paidCumulative: number;
  safeHarborApplied: boolean;
  shortfall: number;
  roundedShortfall119A: number;
  monthsCharged: number;
  interest234C: number;
}

export interface NextInstallmentAction {
  status: 'exempt' | 'paid-up' | 'due-now' | 'post-year-self-assessment';
  dueDateDisplay: string;
  installmentLabel: string;
  requiredCumulative: number;
  paidSoFar: number;
  balanceNeededNow: number;
  message: string;
}

export interface AdvanceTaxSimulationResult {
  selectedRegime: 'new' | 'old';
  totalTaxLiability: number;
  totalTdsTcs: number;
  assessedTaxNetOfTds: number;

  // Exemptions & Special Rules
  isExempt: boolean;
  exemptReason: 'BELOW_10K' | 'SENIOR_NO_BUSINESS' | null;
  eligibleForPresumptiveSingleInstallment: boolean;
  presumptiveSingleInstallmentActive: boolean;

  // Tax split between regular vs event-driven (proviso) income
  regularAssessedTax: number;
  provisoAssessedTax: number;
  provisoTaxByPeriod: FivePeriodTuple;

  // Installment Schedule (Q1–Q4)
  installments: InstallmentRowResult[];
  totalPaidByMarch15: number;
  totalPaidByMarch31: number;
  totalChallansEntered: number;

  // Sec 425 (234C) & Sec 424 (234B) Interest
  interest234C: number;
  met90PercentRuleFor234B: boolean;
  shortfall234B: number;
  monthsFor234B: number;
  interest234B: number;
  totalInterestPayable: number;

  // Next Installment Action Card
  nextAction: NextInstallmentAction;
}

function roundDownTo100(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount / 100) * 100;
}

function distributeAmountByTuple(totalTax: number, tuple: FivePeriodTuple): FivePeriodTuple {
  if (totalTax <= 0) return [0, 0, 0, 0, 0];
  const cleaned = tuple.map((v) => (Number.isFinite(v) && v > 0 ? v : 0)) as FivePeriodTuple;
  const sum = cleaned[0] + cleaned[1] + cleaned[2] + cleaned[3] + cleaned[4];
  if (sum <= 0) {
    // If user hasn't allocated a quarterly split yet, conservatively place in Q1
    return [totalTax, 0, 0, 0, 0];
  }
  const out: FivePeriodTuple = [0, 0, 0, 0, 0];
  let allocated = 0;
  for (let i = 0; i < 4; i++) {
    out[i] = Math.round((totalTax * cleaned[i]) / sum);
    allocated += out[i];
  }
  out[4] = Math.max(0, totalTax - allocated);
  // If Q5 had 0 weight, push rounding residue to the last non-zero bucket
  if (cleaned[4] === 0 && out[4] !== 0) {
    for (let i = 3; i >= 0; i--) {
      if (cleaned[i] > 0) {
        out[i] += out[4];
        out[4] = 0;
        break;
      }
    }
  }
  return out;
}

export function getPeriodIndexForDate(isoDate: string): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!isoDate) return 2;
  if (isoDate <= '2026-06-15') return 0;
  if (isoDate <= '2026-09-15') return 1;
  if (isoDate <= '2026-12-15') return 2;
  if (isoDate <= '2027-03-15') return 3;
  if (isoDate <= '2027-03-31') return 4;
  return 5; // Post-FY (April 1, 2027+)
}

export function calculateAdvanceTax(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): AdvanceTaxSimulationResult {
  const adv = state.advanceTax;
  const selectedRegimeName: 'new' | 'old' =
    adv.regimeOverride === 'new'
      ? 'new'
      : adv.regimeOverride === 'old'
        ? 'old'
        : comparison.recommendedRegime === 'old'
          ? 'old'
          : 'new';

  const regime: RegimeResult =
    selectedRegimeName === 'old' ? comparison.oldRegime : comparison.newRegime;

  const totalTaxLiability = regime.totalTaxLiability;
  const totalTdsTcs =
    Math.max(0, state.taxesPaid.tdsSalary) +
    Math.max(0, state.taxesPaid.tdsOther) +
    Math.max(0, state.taxesPaid.tcsCollected);

  const assessedTaxNetOfTds = Math.max(0, totalTaxLiability - totalTdsTcs);

  // Check business income presence
  const biz = state.business;
  const hasPresumptiveOnly =
    (biz.grossReceipts44ADA > 0 || biz.digitalReceipts44AD > 0 || biz.cashReceipts44AD > 0) &&
    biz.fnoNetPnl === 0 &&
    biz.fnoExpenses === 0 &&
    biz.intradayNetPnl === 0 &&
    biz.regularBooksNetProfit === 0;

  const hasAnyBusinessActivity =
    biz.grossReceipts44ADA > 0 ||
    biz.digitalReceipts44AD > 0 ||
    biz.cashReceipts44AD > 0 ||
    biz.fnoNetPnl !== 0 ||
    biz.fnoExpenses > 0 ||
    biz.intradayNetPnl !== 0 ||
    biz.regularBooksNetProfit !== 0;

  const isSeniorExempt =
    state.profile.entityType === 'individual' &&
    state.profile.residentialStatus === 'resident' &&
    state.profile.ageBracket !== 'under60' &&
    !hasAnyBusinessActivity;

  let isExempt = false;
  let exemptReason: 'BELOW_10K' | 'SENIOR_NO_BUSINESS' | null = null;

  if (isSeniorExempt) {
    isExempt = true;
    exemptReason = 'SENIOR_NO_BUSINESS';
  } else if (assessedTaxNetOfTds < 10_000) {
    isExempt = true;
    exemptReason = 'BELOW_10K';
  }

  const presumptiveSingleInstallmentActive =
    hasPresumptiveOnly && adv.usePresumptiveSingleInstallment;

  // Compute tax attributable to Proviso buckets (CG, Dividends, Casual Income) including surcharge & cess
  const grossTaxMultiplier =
    regime.taxAfterRebate > 0 ? regime.totalTaxLiability / regime.taxAfterRebate : 1.04;

  const sp = regime.specialBreakdown;
  const stcg111ATaxFull = Math.round(sp.stcg111ATax * grossTaxMultiplier);
  const ltcg112ATaxFull = Math.round(sp.ltcg112ATax * grossTaxMultiplier);

  // Estimate marginal rate on normal slab for Debt MF STCG & Dividends
  const normalEffectiveRate =
    regime.normalTaxableIncome > 0
      ? Math.max(0, regime.normalSlabTax - regime.rebate87A - regime.marginalRelief87A) /
        regime.normalTaxableIncome
      : 0;

  const debtStcgTaxEst = Math.round(regime.capitalGainsSlabIncome * normalEffectiveRate);
  const otherCgTaxFull = Math.round(
    (sp.realEstateLtcgTax + sp.otherLtcg112Tax + sp.cryptoTax + debtStcgTaxEst) * grossTaxMultiplier,
  );
  const dividendTaxFull = Math.round(
    Math.max(0, state.otherSources.dividends) * normalEffectiveRate * grossTaxMultiplier,
  );
  const casualTaxFull = Math.round(sp.lotteryTax * grossTaxMultiplier);

  const rawProvisoTotal =
    stcg111ATaxFull + ltcg112ATaxFull + otherCgTaxFull + dividendTaxFull + casualTaxFull;

  // Scale down proviso tax if TDS/TCS already reduced assessed tax below rawProvisoTotal
  const provisoScale =
    rawProvisoTotal > 0 && rawProvisoTotal > assessedTaxNetOfTds
      ? assessedTaxNetOfTds / rawProvisoTotal
      : 1;

  const qm = adv.quarterlyMatrix;
  const dist111A = distributeAmountByTuple(Math.round(stcg111ATaxFull * provisoScale), qm.stcg111A);
  const dist112A = distributeAmountByTuple(Math.round(ltcg112ATaxFull * provisoScale), qm.ltcg112A);
  const distOtherCg = distributeAmountByTuple(Math.round(otherCgTaxFull * provisoScale), qm.otherCg);
  const distDiv = distributeAmountByTuple(Math.round(dividendTaxFull * provisoScale), qm.dividends);
  const distCasual = distributeAmountByTuple(Math.round(casualTaxFull * provisoScale), qm.casualIncome);

  const provisoTaxByPeriod: FivePeriodTuple = [
    dist111A[0] + dist112A[0] + distOtherCg[0] + distDiv[0] + distCasual[0],
    dist111A[1] + dist112A[1] + distOtherCg[1] + distDiv[1] + distCasual[1],
    dist111A[2] + dist112A[2] + distOtherCg[2] + distDiv[2] + distCasual[2],
    dist111A[3] + dist112A[3] + distOtherCg[3] + distDiv[3] + distCasual[3],
    dist111A[4] + dist112A[4] + distOtherCg[4] + distDiv[4] + distCasual[4],
  ];

  const provisoAssessedTax =
    provisoTaxByPeriod[0] +
    provisoTaxByPeriod[1] +
    provisoTaxByPeriod[2] +
    provisoTaxByPeriod[3] +
    provisoTaxByPeriod[4];

  const regularAssessedTax = Math.max(0, assessedTaxNetOfTds - provisoAssessedTax);

  // Sum Challan 280 payments by cutoff dates
  const validChallans = adv.challans.filter((c) => Number.isFinite(c.amount) && c.amount > 0);
  const totalChallansEntered = validChallans.reduce((s, c) => s + c.amount, 0);

  const paidUpToDate = (cutoffIso: string) =>
    validChallans
      .filter((c) => c.date && c.date <= cutoffIso)
      .reduce((s, c) => s + c.amount, 0);

  const totalPaidByMarch15 = paidUpToDate('2027-03-15');
  const totalPaidByMarch31 = paidUpToDate('2027-03-31');

  // Compute Q1–Q4 Installments and Sec 425 (234C) Interest
  const installments: InstallmentRowResult[] = [];
  let cumulativeProvisoAccrued = 0;
  let totalInterest234C = 0;

  for (let i = 0; i < 4; i++) {
    const period = STATUTORY_PERIODS[i];
    cumulativeProvisoAccrued += provisoTaxByPeriod[i];

    const targetRatio = presumptiveSingleInstallmentActive
      ? i === 3
        ? 1.0
        : 0
      : period.cumPercent;

    const safeHarborRatio = presumptiveSingleInstallmentActive
      ? null
      : period.safeHarborPercent;

    const regularDueCumulative = Math.round(regularAssessedTax * targetRatio);
    // Statutory Sec 234C proviso: Only proviso tax accrued up to installment date enters that installment's required cumulative basis!
    const provisoDueCumulative = Math.round(cumulativeProvisoAccrued * targetRatio);
    const totalRequiredCumulative = regularDueCumulative + provisoDueCumulative;

    const paidCumulative = paidUpToDate(period.dueDate);

    // Safe-harbor tolerance check (Q1 >= 12% of cumulative due basis; Q2 >= 36% of cumulative due basis)
    const cumulativeBasisForSafeHarbor = regularAssessedTax + cumulativeProvisoAccrued;
    const safeHarborThreshold =
      safeHarborRatio !== null ? Math.round(cumulativeBasisForSafeHarbor * safeHarborRatio) : null;

    const safeHarborApplied =
      !isExempt &&
      safeHarborThreshold !== null &&
      totalRequiredCumulative > 0 &&
      paidCumulative < totalRequiredCumulative &&
      paidCumulative >= safeHarborThreshold;

    const rawShortfall =
      isExempt || safeHarborApplied
        ? 0
        : Math.max(0, totalRequiredCumulative - paidCumulative);

    const roundedShortfall119A = roundDownTo100(rawShortfall);
    const interest234C = Math.round(roundedShortfall119A * 0.01 * period.interestMonths);
    totalInterest234C += interest234C;

    installments.push({
      code: period.code as 'Q1' | 'Q2' | 'Q3' | 'Q4',
      dueDate: period.dueDate,
      dueDateDisplay: period.dueDateDisplay,
      targetPercent: Math.round(targetRatio * 100),
      safeHarborPercent: safeHarborRatio !== null ? Math.round(safeHarborRatio * 100) : null,
      regularDueCumulative,
      provisoDueCumulative,
      totalRequiredCumulative,
      paidCumulative,
      safeHarborApplied,
      shortfall: rawShortfall,
      roundedShortfall119A,
      monthsCharged: period.interestMonths,
      interest234C,
    });
  }

  // Sec 424 (234B) Default Interest (Paid by March 31 < 90% of Assessed Tax)
  const met90PercentRuleFor234B =
    isExempt || totalPaidByMarch31 >= Math.round(assessedTaxNetOfTds * 0.9);
  const shortfall234B = met90PercentRuleFor234B
    ? 0
    : roundDownTo100(Math.max(0, assessedTaxNetOfTds - totalPaidByMarch31));
  const monthsFor234B = Math.max(1, Math.min(12, Math.round(adv.monthsAfterMarchFor234B || 4)));
  const interest234B = isExempt || met90PercentRuleFor234B
    ? 0
    : Math.round(shortfall234B * 0.01 * monthsFor234B);

  const totalInterestPayable = totalInterest234C + interest234B;

  // Next Installment Action Card based on simulationDate
  const simDate = adv.simulationDate || '2026-12-15';
  const paidBySimDate = paidUpToDate(simDate);
  let nextAction: NextInstallmentAction;

  if (isExempt) {
    nextAction = {
      status: 'exempt',
      dueDateDisplay: 'Not Required',
      installmentLabel: exemptReason === 'SENIOR_NO_BUSINESS' ? 'Senior Citizen Exempt' : 'Below ₹10,000 Threshold',
      requiredCumulative: 0,
      paidSoFar: paidBySimDate,
      balanceNeededNow: 0,
      message:
        exemptReason === 'SENIOR_NO_BUSINESS'
          ? 'Resident Senior Citizens (60+) with zero Business/Profession/F&O income are statutorily exempt from Advance Tax u/s 404 (207).'
          : 'Assessed tax net of TDS/TCS is below ₹10,000. No Advance Tax installments or 234B/234C interest apply.',
    };
  } else {
    const periodIdx = getPeriodIndexForDate(simDate);
    if (periodIdx <= 3) {
      // Find next active installment (for presumptive single-installment, jump straight to Q4 Mar 15)
      const activeIdx = presumptiveSingleInstallmentActive ? 3 : periodIdx;
      const targetInst = installments[activeIdx];
      const balance = Math.max(0, targetInst.totalRequiredCumulative - paidBySimDate);

      nextAction = {
        status: balance === 0 ? 'paid-up' : 'due-now',
        dueDateDisplay: targetInst.dueDateDisplay,
        installmentLabel: `${targetInst.code} Installment (${targetInst.targetPercent}%)`,
        requiredCumulative: targetInst.totalRequiredCumulative,
        paidSoFar: paidBySimDate,
        balanceNeededNow: balance,
        message:
          balance === 0
            ? `Your cumulative Challan 280 deposits cover the ${targetInst.code} (${targetInst.dueDateDisplay}) requirement.`
            : `Deposit Challan 280 (Minor Head 100 — Advance Tax) on or before ${targetInst.dueDateDisplay} to prevent Sec 425 (234C) deferment interest.`,
      };
    } else if (periodIdx === 4) {
      // Between Mar 16 and Mar 31: pay remaining 100% including Post-Q4 CG/Div to avoid 234B
      const balance = Math.max(0, assessedTaxNetOfTds - paidBySimDate);
      nextAction = {
        status: balance === 0 ? 'paid-up' : 'due-now',
        dueDateDisplay: '31 Mar 2027',
        installmentLabel: 'Final FY Closure (Post-Q4 / 234B Shield)',
        requiredCumulative: assessedTaxNetOfTds,
        paidSoFar: paidBySimDate,
        balanceNeededNow: balance,
        message:
          balance === 0
            ? '100% of assessed tax is settled before 31 March 2027. Protected against Sec 424 (234B) interest.'
            : 'Deposit remaining balance by 31 March 2027 to cover Post-Q4 gains and stay ≥ 90% paid against Sec 424 (234B) interest.',
      };
    } else {
      const balance = Math.max(0, assessedTaxNetOfTds + totalInterestPayable - totalChallansEntered);
      nextAction = {
        status: 'post-year-self-assessment',
        dueDateDisplay: '31 Jul 2027 (ITR Due Date)',
        installmentLabel: 'Self-Assessment Tax (Challan 280 · Code 300)',
        requiredCumulative: assessedTaxNetOfTds + totalInterestPayable,
        paidSoFar: totalChallansEntered,
        balanceNeededNow: balance,
        message:
          balance === 0
            ? 'Assessed tax and statutory interest are fully covered.'
            : 'Tax Year 2026–27 has closed. Settle remaining tax plus Sec 424/425 interest via Self-Assessment Tax (Minor Head 300).',
      };
    }
  }

  return {
    selectedRegime: selectedRegimeName,
    totalTaxLiability,
    totalTdsTcs,
    assessedTaxNetOfTds,
    isExempt,
    exemptReason,
    eligibleForPresumptiveSingleInstallment: hasPresumptiveOnly,
    presumptiveSingleInstallmentActive,
    regularAssessedTax,
    provisoAssessedTax,
    provisoTaxByPeriod,
    installments,
    totalPaidByMarch15,
    totalPaidByMarch31,
    totalChallansEntered,
    interest234C: totalInterest234C,
    met90PercentRuleFor234B,
    shortfall234B,
    monthsFor234B,
    interest234B,
    totalInterestPayable,
    nextAction,
  };
}
