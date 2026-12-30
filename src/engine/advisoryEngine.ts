import {
  NavTabId,
  TaxComparisonResult,
  TaxInputState,
} from './types';
import { calculateTaxes } from './taxEngine';
import { formatINR } from '../utils/formatters';

export type AdvisoryPriority = 'high' | 'medium' | 'info';

export interface AdvisoryCard {
  id: string;
  priority: AdvisoryPriority;
  category:
    | 'Salary Arbitrage'
    | 'Marginal Relief Cliff'
    | 'Capital Gains Exemption'
    | 'Tax Harvesting'
    | 'Business & Profession'
    | 'Regime Optimization'
    | 'HRA & TDS Compliance'
    | 'Loss Carry-Forward';
  sectionTag: string;
  title: string;
  potentialSaving: number;
  savingLabel: string;
  summary: string;
  actionSteps: string[];
  ctaLabel: string;
  jumpTab: NavTabId;
}

export interface SmartAdvisoryReport {
  cards: AdvisoryCard[];
  opportunityCount: number;
  totalPotentialSavings: number;
}

export interface ExemptionPreviewMetrics {
  sec86EligibleInvestment: number;
  sec86ExemptGain: number;
  sec86TaxSaved: number;
  sec82ExemptGain: number;
  sec82TaxSaved: number;
  sec82TwoHouseEligible: boolean;
  sec85ExemptGain: number;
  sec85TaxSaved: number;
  combinedPropertyExemptGain: number;
  combinedPropertyTaxSaved: number;
}

export interface LossHarvestingPreview {
  stclUsedOn111A: number;
  stclUsedOnDebt: number;
  stclUsedOnLtcg: number;
  ltclUsedOnLtcg: number;
  totalTaxSavedNow: number;
}

export interface HraComplianceResult {
  annualRent: number;
  monthlyRent: number;
  effectiveMonthlyRentPerOwner: number;
  panRequired: boolean;
  panProvided: boolean;
  panValidFormat: boolean;
  tds194IBTriggered: boolean;
  annualTdsAt2Percent: number;
  annualTdsWithoutPan20PercentCapped: number;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function isValidPanFormat(pan: string): boolean {
  return PAN_REGEX.test((pan || '').trim().toUpperCase());
}

/**
 * Evaluates statutory HRA compliance rules:
 * - Annual rent > ₹1,00,000 => Landlord PAN mandatory
 * - Monthly rent > ₹50,000 (per co-owner) => Sec 393(1) Sl. 2(i) (194-IB) 2% Rent TDS via Form 26QC
 */
export function evaluateHraCompliance(state: TaxInputState): HraComplianceResult {
  const annualRent = Math.max(0, state.hra.annualRentPaid || 0);
  const monthlyRent = Math.round(annualRent / 12);
  const owners =
    state.hra.coOwnerSplit && state.hra.coOwnerCount >= 2
      ? Math.min(6, Math.round(state.hra.coOwnerCount))
      : 1;
  const effectiveMonthlyRentPerOwner = Math.round(monthlyRent / owners);

  const panTrimmed = (state.hra.landlordPan || '').trim().toUpperCase();
  const panRequired = annualRent > 1_00_000;
  const panProvided = panTrimmed.length > 0;
  const panValidFormat = panProvided && isValidPanFormat(panTrimmed);

  const tds194IBTriggered = effectiveMonthlyRentPerOwner > 50_000;
  const annualTdsAt2Percent = tds194IBTriggered ? Math.round(annualRent * 0.02) : 0;
  // Sec 206AA: 20% TDS if PAN absent, statutorily capped at last month's rent
  const annualTdsWithoutPan20PercentCapped = tds194IBTriggered
    ? Math.min(monthlyRent, Math.round(annualRent * 0.2))
    : 0;

  return {
    annualRent,
    monthlyRent,
    effectiveMonthlyRentPerOwner,
    panRequired,
    panProvided,
    panValidFormat,
    tds194IBTriggered,
    annualTdsAt2Percent,
    annualTdsWithoutPan20PercentCapped,
  };
}

/**
 * Pure deterministic preview of Sec 86 (54F), Sec 82 (54), and Sec 85 (54EC) tax savings
 * even while sliders are explored before toggling APPLY TO COMPUTATION.
 */
export function computeExemptionPreview(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): ExemptionPreviewMetrics {
  const bestRegimeKey = comparison.recommendedRegime === 'old' ? 'old' : 'new';
  const bestRegime =
    bestRegimeKey === 'old' ? comparison.oldRegime : comparison.newRegime;
  const ex = state.capitalGains.exemptions;
  const sp = bestRegime.specialBreakdown;

  // Baseline state with ALL 3 exemptions switched OFF so marginal savings are always accurate
  const baseNoExState = structuredClone(state);
  baseNoExState.capitalGains.exemptions.sec86_54F.applyToComputation = false;
  baseNoExState.capitalGains.exemptions.sec82_54.applyToComputation = false;
  baseNoExState.capitalGains.exemptions.sec85_54EC.applyToComputation = false;
  const baseComp = calculateTaxes(baseNoExState);
  const baseTax =
    bestRegimeKey === 'old'
      ? baseComp.oldRegime.totalTaxLiability
      : baseComp.newRegime.totalTaxLiability;

  const nonHouseGain = sp.exemptions.nonHouseLtcgBeforeExemptions;
  const reGain = sp.exemptions.realEstateGainBeforeExemptions;

  // 1. Sec 86 (54F) preview
  const netSale54F = Math.max(0, ex.sec86_54F.netSaleConsideration);
  const sec86EligibleInvestment =
    ex.sec86_54F.ownsAtMostOneHouse && netSale54F > 0
      ? Math.min(Math.max(0, ex.sec86_54F.plannedInvestment), netSale54F, 10_00_00_000)
      : 0;
  const sec86ExemptGain =
    netSale54F > 0 && sec86EligibleInvestment > 0 && nonHouseGain > 0
      ? Math.min(nonHouseGain, Math.round(nonHouseGain * (sec86EligibleInvestment / netSale54F)))
      : 0;

  let sec86TaxSaved = 0;
  if (sec86ExemptGain > 0) {
    const test54F = structuredClone(baseNoExState);
    test54F.capitalGains.exemptions.sec86_54F.applyToComputation = true;
    const res54F = calculateTaxes(test54F);
    const tax54F =
      bestRegimeKey === 'old'
        ? res54F.oldRegime.totalTaxLiability
        : res54F.newRegime.totalTaxLiability;
    sec86TaxSaved = Math.max(0, baseTax - tax54F);
  }

  // 2. Sec 82 (54) preview
  const sec82ExemptGain =
    reGain > 0
      ? Math.min(reGain, Math.max(0, ex.sec82_54.plannedInvestment), 10_00_00_000)
      : 0;
  const sec82TwoHouseEligible = reGain > 0 && reGain <= 2_00_00_000;

  let sec82TaxSaved = 0;
  if (sec82ExemptGain > 0) {
    const test54 = structuredClone(baseNoExState);
    test54.capitalGains.exemptions.sec82_54.applyToComputation = true;
    const res54 = calculateTaxes(test54);
    const tax54 =
      bestRegimeKey === 'old'
        ? res54.oldRegime.totalTaxLiability
        : res54.newRegime.totalTaxLiability;
    sec82TaxSaved = Math.max(0, baseTax - tax54);
  }

  // 3. Sec 85 (54EC) preview (capped at ₹50L & remaining property gain if Sec 82 is active)
  const reGainRemainingFor54EC = ex.sec82_54.applyToComputation
    ? Math.max(0, reGain - sec82ExemptGain)
    : reGain;
  const sec85ExemptGain =
    reGainRemainingFor54EC > 0
      ? Math.min(
          reGainRemainingFor54EC,
          Math.max(0, ex.sec85_54EC.plannedBondInvestment),
          50_00_000,
        )
      : 0;

  let sec85TaxSaved = 0;
  if (sec85ExemptGain > 0) {
    const test54EC = structuredClone(baseNoExState);
    test54EC.capitalGains.exemptions.sec82_54.applyToComputation = ex.sec82_54.applyToComputation;
    test54EC.capitalGains.exemptions.sec85_54EC.applyToComputation = true;
    const resWith54EC = calculateTaxes(test54EC);
    const taxWith54EC =
      bestRegimeKey === 'old'
        ? resWith54EC.oldRegime.totalTaxLiability
        : resWith54EC.newRegime.totalTaxLiability;

    const baselineFor54EC = ex.sec82_54.applyToComputation ? baseTax - sec82TaxSaved : baseTax;
    sec85TaxSaved = Math.max(0, baselineFor54EC - taxWith54EC);
  }

  // Combined Sec 82 + Sec 85 preview
  const combinedPropertyExemptGain = Math.min(reGain, sec82ExemptGain + sec85ExemptGain);
  let combinedPropertyTaxSaved = 0;
  if (combinedPropertyExemptGain > 0) {
    const testBoth = structuredClone(baseNoExState);
    testBoth.capitalGains.exemptions.sec82_54.applyToComputation = sec82ExemptGain > 0;
    testBoth.capitalGains.exemptions.sec85_54EC.applyToComputation = sec85ExemptGain > 0;
    const resBoth = calculateTaxes(testBoth);
    const taxBoth =
      bestRegimeKey === 'old'
        ? resBoth.oldRegime.totalTaxLiability
        : resBoth.newRegime.totalTaxLiability;
    combinedPropertyTaxSaved = Math.max(0, baseTax - taxBoth);
  }

  return {
    sec86EligibleInvestment,
    sec86ExemptGain,
    sec86TaxSaved,
    sec82ExemptGain,
    sec82TaxSaved,
    sec82TwoHouseEligible,
    sec85ExemptGain,
    sec85TaxSaved,
    combinedPropertyExemptGain,
    combinedPropertyTaxSaved,
  };
}

/**
 * Pure deterministic Tax-Loss Harvesting Simulator enforcing statutory priority:
 * STCL offsets 20% STCG first, then slab STCG, then 12.5% LTCG; LTCL offsets LTCG only.
 */
export function computeLossHarvestingPreview(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): LossHarvestingPreview {
  const bestRegimeKey = comparison.recommendedRegime === 'old' ? 'old' : 'new';
  const simStcl = Math.max(0, state.capitalGains.harvesting.simulatedStcl);
  const simLtcl = Math.max(0, state.capitalGains.harvesting.simulatedLtcl);

  // Baseline without simulated harvesting
  const baseState = structuredClone(state);
  baseState.capitalGains.harvesting.applySimulatedLoss = false;
  const baseComp = calculateTaxes(baseState);
  const baseRegime = bestRegimeKey === 'old' ? baseComp.oldRegime : baseComp.newRegime;

  if (simStcl === 0 && simLtcl === 0) {
    return {
      stclUsedOn111A: 0,
      stclUsedOnDebt: 0,
      stclUsedOnLtcg: 0,
      ltclUsedOnLtcg: 0,
      totalTaxSavedNow: 0,
    };
  }

  // Compute exact set-off trace on remaining gains from baseRegime
  let rem111A = baseRegime.specialBreakdown.stcg111ATaxable;
  let remDebt = baseRegime.capitalGainsSlabIncome;
  let remLtcgPool =
    baseRegime.specialBreakdown.otherLtcg112Taxable +
    baseRegime.specialBreakdown.realEstateLtcgTaxable +
    baseRegime.specialBreakdown.ltcg112ANetBeforeExemption;

  // LTCL offsets LTCG only
  const ltclUsedOnLtcg = Math.min(simLtcl, remLtcgPool);
  remLtcgPool -= ltclUsedOnLtcg;

  // STCL offsets 20% STCG (111A) first, then debt STCG, then LTCG
  let remStcl = simStcl;
  const stclUsedOn111A = Math.min(remStcl, rem111A);
  rem111A -= stclUsedOn111A;
  remStcl -= stclUsedOn111A;

  const stclUsedOnDebt = Math.min(remStcl, remDebt);
  remDebt -= stclUsedOnDebt;
  remStcl -= stclUsedOnDebt;

  const stclUsedOnLtcg = Math.min(remStcl, remLtcgPool);

  // Run exact counterfactual tax computation
  const simState = structuredClone(state);
  simState.capitalGains.harvesting.applySimulatedLoss = true;
  const simComp = calculateTaxes(simState);
  const simRegime = bestRegimeKey === 'old' ? simComp.oldRegime : simComp.newRegime;

  const totalTaxSavedNow = Math.max(
    0,
    baseRegime.totalTaxLiability - simRegime.totalTaxLiability,
  );

  return {
    stclUsedOn111A,
    stclUsedOnDebt,
    stclUsedOnLtcg,
    ltclUsedOnLtcg,
    totalTaxSavedNow,
  };
}

/**
 * Multi-Variable Cliff & Counterfactual Tax Optimizer (100% pure deterministic):
 * 1. New Regime ₹12,00,000 Sec 87A Cliff Solver using available Employer NPS headroom.
 * 2. Old Regime Break-Even Deduction Solver via binary search over 0..₹5,00,000.
 */
export function computeCliffAndCounterfactualMoves(
  state: TaxInputState,
  baseResult: TaxComparisonResult,
): AdvisoryCard[] {
  const discoveries: AdvisoryCard[] = [];
  const isHuf = state.profile.entityType === 'huf';
  const isResident = state.profile.residentialStatus === 'resident';
  const newRegime = baseResult.newRegime;
  const oldRegime = baseResult.oldRegime;

  const shiftSalaryToEmployerNps = (
    base: TaxInputState,
    amount: number,
  ): { simState: TaxInputState; shifted: number } => {
    const simState = structuredClone(base);
    let remToShift = Math.max(0, Math.round(amount));
    const shiftFrom = (
      field:
        | 'specialAllowances'
        | 'perquisites'
        | 'hraReceived'
        | 'profitsInLieu'
        | 'basicDa',
    ) => {
      for (const emp of simState.employers) {
        if (remToShift <= 0) break;
        const avail = Math.max(0, emp[field] || 0);
        const cut = Math.min(avail, remToShift);
        if (cut > 0) {
          emp[field] = avail - cut;
          remToShift -= cut;
        }
      }
    };
    shiftFrom('specialAllowances');
    shiftFrom('perquisites');
    shiftFrom('hraReceived');
    shiftFrom('profitsInLieu');
    shiftFrom('basicDa');
    const shifted = Math.max(0, Math.round(amount) - remToShift);
    if (shifted > 0 && simState.employers[0]) {
      simState.employers[0].employerNps = (simState.employers[0].employerNps || 0) + shifted;
    }
    return { simState, shifted };
  };

  // 1. New Regime ₹12,00,000 Sec 87A Cliff Solver (12L < taxableIncome <= 13.5L)
  if (
    !isHuf &&
    isResident &&
    newRegime.normalTaxableIncome > 12_00_000 &&
    newRegime.normalTaxableIncome <= 13_50_000
  ) {
    const gapToCliff = Math.round(newRegime.normalTaxableIncome - 12_00_000);
    const basicAndDa = state.employers.reduce((sum, e) => sum + Math.max(0, e.basicDa), 0);
    const employerNps80CCD2 = state.employers.reduce(
      (sum, e) => sum + Math.max(0, e.employerNps),
      0,
    );
    const maxNps80CCD2 = Math.round(
      basicAndDa * (state.deductions.isGovtEmployeeForNps ? 0.14 : 0.10),
    );
    const remainingNpsHeadroom = Math.max(0, maxNps80CCD2 - employerNps80CCD2);

    if (remainingNpsHeadroom >= gapToCliff && gapToCliff > 0 && state.employers[0]) {
      const { simState, shifted } = shiftSalaryToEmployerNps(state, gapToCliff);
      if (shifted === gapToCliff) {
        const simRes = calculateTaxes(simState);
        const potentialSaving = Math.max(
          0,
          newRegime.totalTaxLiability - simRes.newRegime.totalTaxLiability,
        );
        if (potentialSaving > 0) {
          discoveries.push({
            id: 'adv-cliff-nps-counterfactual',
            priority: 'high',
            category: 'Marginal Relief Cliff',
            sectionTag: 'SEC 156 (87A) · COUNTERFACTUAL CLIFF SOLVER',
            title: `Shift +${formatINR(gapToCliff)} to Employer NPS to Hit ₹12L & Save ${formatINR(potentialSaving)}`,
            potentialSaving,
            savingLabel: `EXACT MOVE: +${formatINR(gapToCliff)} → SAVE ${formatINR(potentialSaving)}`,
            summary: `Your New Regime taxable income (${formatINR(newRegime.normalTaxableIncome)}) sits ${formatINR(gapToCliff)} above the ₹12,00,000 Section 87A cliff. You have ${formatINR(remainingNpsHeadroom)} of Employer NPS headroom left to restructure salary and drop cleanly to ₹12,00,000.`,
            actionSteps: [
              `Shift ${formatINR(gapToCliff)} from taxable salary/allowances into Employer NPS (80CCD(2)) (within your ${formatINR(maxNps80CCD2)} cap) to keep CTC unchanged.`,
              `Triggers full Section 87A rebate in New Regime and cuts tax by ${formatINR(potentialSaving)}.`,
            ],
            ctaLabel: 'Open Salary & NPS',
            jumpTab: 'salary',
          });
        }
      }
    }
  }

  // 1b. Surcharge Marginal-Relief Cliff Solver (₹50L / ₹1Cr / ₹2Cr)
  if (!isHuf && state.employers.length > 0) {
    const activeRegimeKey = baseResult.recommendedRegime === 'old' ? 'old' : 'new';
    const activeSummary = activeRegimeKey === 'old' ? oldRegime : newRegime;
    const ti = activeSummary.totalTaxableIncome;
    const surchargeZones: Array<{ min: number; max: number; rateLabel: string }> = [
      { min: 50_00_000, max: 52_50_000, rateLabel: '10%' },
      { min: 1_00_00_000, max: 1_04_00_000, rateLabel: '15%' },
      { min: 2_00_00_000, max: 2_08_00_000, rateLabel: '25%' },
    ];
    const matchedZone = surchargeZones.find((z) => ti > z.min && ti <= z.max);
    if (matchedZone) {
      const gapToCliff = Math.round(ti - matchedZone.min);
      const basicAndDa = state.employers.reduce((sum, e) => sum + Math.max(0, e.basicDa), 0);
      const currentEmpNps = state.employers.reduce((sum, e) => sum + Math.max(0, e.employerNps), 0);
      const npsPct =
        activeRegimeKey === 'new'
          ? 0.14
          : state.deductions.isGovtEmployeeForNps
            ? 0.14
            : 0.10;
      const maxNps = Math.round(basicAndDa * npsPct);
      const remainingNpsHeadroom = Math.max(0, maxNps - currentEmpNps);
      const shiftTarget = Math.min(gapToCliff, remainingNpsHeadroom);

      if (shiftTarget > 0) {
        const { simState, shifted } = shiftSalaryToEmployerNps(state, shiftTarget);
        if (shifted > 0) {
          const simRes = calculateTaxes(simState);
          const afterSummary =
            activeRegimeKey === 'old' ? simRes.oldRegime : simRes.newRegime;
          const potentialSaving = Math.max(
            0,
            activeSummary.totalTaxLiability - afterSummary.totalTaxLiability,
          );
          if (potentialSaving > 0) {
            const fullDrop = shifted >= gapToCliff;
            discoveries.push({
              id: 'adv-surcharge-cliff-solver',
              priority: 'high',
              category: 'Marginal Relief Cliff',
              sectionTag: `SURCHARGE ${matchedZone.rateLabel} CLIFF · SEC 124 (80CCD(2))`,
              title: fullDrop
                ? `Shift +${formatINR(shifted)} to Employer NPS to Clear ${formatINR(matchedZone.min)} Surcharge Cliff`
                : `Shift +${formatINR(shifted)} to Employer NPS to Cushion ${matchedZone.rateLabel} Surcharge Jump`,
              potentialSaving,
              savingLabel: `EXACT MOVE: +${formatINR(shifted)} → SAVE ${formatINR(potentialSaving)}`,
              summary: `Your ${activeRegimeKey === 'old' ? 'Old' : 'New'} Regime taxable income (${formatINR(ti)}) sits ${formatINR(gapToCliff)} inside the ${matchedZone.rateLabel} surcharge marginal-relief zone above ${formatINR(matchedZone.min)}.`,
              actionSteps: [
                fullDrop
                  ? `Restructure ${formatINR(shifted)} from taxable salary into Employer NPS (80CCD(2)) to drop cleanly to ${formatINR(matchedZone.min)} and eliminate the ${matchedZone.rateLabel} surcharge jump.`
                  : `Use your full remaining ${formatINR(shifted)} Employer NPS headroom to trim the marginal-relief surcharge band and save ${formatINR(potentialSaving)}.`,
                `Projected tax savings: ${formatINR(potentialSaving)} (${activeRegimeKey === 'old' ? 'Old' : 'New'} Regime).`,
              ],
              ctaLabel: 'Open Salary & NPS',
              jumpTab: 'salary',
            });
          }
        }
      }
    }
  }

  // 2. Old Regime Break-Even Deduction Solver (binary search 0..5,00,000) + greedy allocation recipe
  if (
    baseResult.recommendedRegime === 'new' &&
    oldRegime.totalTaxLiability > newRegime.totalTaxLiability
  ) {
    const evalExtra = (extra: number): number => {
      const sim = structuredClone(state);
      sim.deductions.educationLoan80E = (sim.deductions.educationLoan80E || 0) + extra;
      const res = calculateTaxes(sim);
      return res.oldRegime.totalTaxLiability - res.newRegime.totalTaxLiability;
    };

    const maxSearch = 5_00_000;
    if (evalExtra(maxSearch) <= 0) {
      let lo = 0;
      let hi = maxSearch;
      for (let i = 0; i < 20; i++) {
        const mid = Math.floor((lo + hi) / 2);
        if (evalExtra(mid) <= 0) {
          hi = mid;
        } else {
          lo = mid + 1;
        }
      }
      const breakevenExtra = Math.max(0, hi);
      if (breakevenExtra > 0 && breakevenExtra <= maxSearch) {
        const gapTax = Math.max(0, oldRegime.totalTaxLiability - newRegime.totalTaxLiability);

        const isSelfSenior =
          state.profile.ageBracket === '60to79' || state.profile.ageBracket === '80plus';
        const cap80C = 1_50_000;
        const cap80CCD1B = 50_000;
        const cap80DSelf = isSelfSenior ? 50_000 : 25_000;
        const cap80DParents = state.deductions.healthParentsAreSenior ? 50_000 : 25_000;

        const used80C = Math.min(cap80C, Math.max(0, state.deductions.sec123_80C || 0));
        const used80CCD1B = Math.min(
          cap80CCD1B,
          Math.max(0, state.deductions.selfNps80CCD1B || 0),
        );
        const used80DSelf = Math.min(
          cap80DSelf,
          Math.max(0, state.deductions.healthSelfFamily || 0) +
            Math.min(5_000, Math.max(0, state.deductions.healthSelfPreventive || 0)),
        );
        const used80DParents = Math.min(
          cap80DParents,
          Math.max(0, state.deductions.healthParents || 0),
        );

        const buckets: Array<{ label: string; remaining: number }> = [
          { label: '80C', remaining: Math.max(0, cap80C - used80C) },
          { label: '80CCD(1B)', remaining: Math.max(0, cap80CCD1B - used80CCD1B) },
          { label: '80D Self', remaining: Math.max(0, cap80DSelf - used80DSelf) },
          { label: '80D Parents', remaining: Math.max(0, cap80DParents - used80DParents) },
        ];
        const totalRemainingCap = buckets.reduce((sum, b) => sum + b.remaining, 0);

        let remTarget = breakevenExtra;
        const allocationParts: string[] = [];
        for (const b of buckets) {
          if (remTarget <= 0 || b.remaining <= 0) continue;
          const alloc = Math.min(b.remaining, remTarget);
          allocationParts.push(`${formatINR(alloc)} in ${b.label}`);
          remTarget -= alloc;
        }
        const canCover = remTarget === 0;

        discoveries.push({
          id: 'adv-old-breakeven-solver',
          priority: canCover && breakevenExtra <= 1_00_000 ? 'medium' : 'info',
          category: 'Regime Optimization',
          sectionTag: 'COUNTERFACTUAL BREAK-EVEN SOLVER',
          title: `Need +${formatINR(breakevenExtra)} Old-Regime Deductions to Beat New`,
          potentialSaving: gapTax,
          savingLabel: `BREAK-EVEN TARGET: +${formatINR(breakevenExtra)}`,
          summary: `New Regime currently saves ${formatINR(gapTax)}. Adding at least ${formatINR(breakevenExtra)} in extra Old-Regime deductions makes Old Regime cheaper.`,
          actionSteps: canCover
            ? [
                `Deploy ${allocationParts.join(' + ')} to reach the ${formatINR(breakevenExtra)} break-even target within your remaining statutory limits.`,
                `Total unused standard headroom across 80C / 80CCD(1B) / 80D: ${formatINR(totalRemainingCap)}.`,
              ]
            : [
                `Remaining headroom across 80C, 80CCD(1B), and 80D is ${formatINR(totalRemainingCap)}, which falls short of the ${formatINR(breakevenExtra)} break-even target.`,
                'Unless you have uncapped deductions (like 80E education loan interest or 80G donations), staying on the New Regime is optimal.',
              ],
          ctaLabel: 'Compare Deductions',
          jumpTab: 'deductions',
        });
      }
    }
  }

  return discoveries;
}

/**
 * Deterministic Smart CA Advisory Engine (100% Zero-AI, <1ms synchronous).
 * Evaluates 10+ statutory conditions and returns ranked, rupee-quantified Action Cards.
 */
export function generateSmartAdvisory(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): SmartAdvisoryReport {
  const cards: AdvisoryCard[] = [];
  const isHuf = state.profile.entityType === 'huf';
  const isResident = state.profile.residentialStatus === 'resident';
  const newR = comparison.newRegime;
  const oldR = comparison.oldRegime;
  const bestRegimeKey = comparison.recommendedRegime === 'old' ? 'old' : 'new';
  const bestR = bestRegimeKey === 'old' ? oldR : newR;

  // 1. EMPLOYER NPS ARBITRAGE (SEC 124 / 80CCD(2)) — WORKS IN NEW REGIME!
  if (!isHuf) {
    const totalBasicDa = state.employers.reduce((s, e) => s + Math.max(0, e.basicDa), 0);
    const totalEmpNps = state.employers.reduce((s, e) => s + Math.max(0, e.employerNps), 0);
    const totalSpecial = state.employers.reduce((s, e) => s + Math.max(0, e.specialAllowances), 0);
    const maxNewNps = Math.round(totalBasicDa * 0.14);
    const npsGap = Math.max(0, maxNewNps - totalEmpNps);

    if (totalBasicDa > 0 && npsGap >= 5_000 && newR.normalTaxableIncome > 4_00_000) {
      // Simulate restructuring Special Allowance (or CTC) into Employer NPS up to 14% Basic+DA
      const simState = structuredClone(state);
      const shiftable = totalSpecial > 0 ? Math.min(npsGap, totalSpecial) : npsGap;
      if (simState.employers[0]) {
        simState.employers[0].employerNps += shiftable;
        if (totalSpecial > 0) {
          // Reduce special allowance proportionally to keep gross CTC constant
          let rem = shiftable;
          for (const emp of simState.employers) {
            const cut = Math.min(emp.specialAllowances, rem);
            emp.specialAllowances -= cut;
            rem -= cut;
          }
        }
      }
      const simRes = calculateTaxes(simState);
      const saving = Math.max(0, newR.totalTaxLiability - simRes.newRegime.totalTaxLiability);
      if (saving > 0) {
        cards.push({
          id: 'adv-nps-80ccd2',
          priority: 'high',
          category: 'Salary Arbitrage',
          sectionTag: 'SEC 124 (80CCD(2)) · NEW REGIME',
          title: 'Shift Special Allowance to Employer NPS (14%)',
          potentialSaving: saving,
          savingLabel: `POTENTIAL SAVING: ${formatINR(saving)}`,
          summary: `Employer NPS is allowed in the New Regime up to 14% of Basic+DA (${formatINR(maxNewNps)}). You still have ${formatINR(npsGap)} of unused limit.`,
          actionSteps: [
            `Ask payroll to move ${formatINR(shiftable)} from Special Allowance into Corporate NPS.`,
            `Lowers New Regime taxable income without raising CTC, saving ${formatINR(saving)}.`,
          ],
          ctaLabel: 'Open Salary',
          jumpTab: 'salary',
        });
      }
    }
  }

  // 2. MARGINAL RELIEF CLIFF ARBITRAGE (₹12,00,010 – ₹12,75,000 NEW REGIME)
  if (
    isResident &&
    newR.normalTaxableIncome > 12_00_000 &&
    newR.normalTaxableIncome <= 12_75_000 &&
    newR.normalSlabTax > 0
  ) {
    const excessOver12L = newR.normalTaxableIncome - 12_00_000;
    const taxOnCliff = Math.round(
      Math.max(0, newR.normalSlabTax - newR.rebate87A - newR.marginalRelief87A) * 1.04,
    );
    if (taxOnCliff > 0) {
      cards.push({
        id: 'adv-marginal-cliff',
        priority: 'high',
        category: 'Marginal Relief Cliff',
        sectionTag: 'SEC 156 (87A) · 100% CLIFF ZONE',
        title: `Lower Income Below ₹12L to Save ${formatINR(taxOnCliff)}`,
        potentialSaving: taxOnCliff,
        savingLabel: `POTENTIAL SAVING: ${formatINR(taxOnCliff)}`,
        summary: `Your taxable income (${formatINR(newR.normalTaxableIncome)}) is just ${formatINR(excessOver12L)} above ₹12,00,000. Above this point, extra rupees can be taxed up to 100%.`,
        actionSteps: [
          `Trim taxable income by ${formatINR(excessOver12L)} via Employer NPS or business expenses.`,
          `Drops New Regime normal tax straight to ₹0 under Section 87A.`,
        ],
        ctaLabel: 'Open Salary / NPS',
        jumpTab: isHuf ? 'business' : 'salary',
      });
    }
  }

  // 3. SECTION 86 (54F) / SECTION 82 (54) / SECTION 85 (54EC) LTCG EXEMPTION OPPORTUNITY
  const taxableReLtcg = bestR.specialBreakdown.realEstateLtcgTaxable;
  const taxableNonHouseLtcg =
    bestR.specialBreakdown.otherLtcg112Taxable + bestR.specialBreakdown.ltcg112ATaxable;

  if (taxableReLtcg > 0) {
    const reTaxWithCess = Math.round(bestR.specialBreakdown.realEstateLtcgTax * 1.04);
    if (reTaxWithCess > 0) {
      const twoHouseNote =
        taxableReLtcg <= 2_00_00_000
          ? 'Since your gain is ≤ ₹2 Cr, you can reinvest in up to 2 homes once.'
          : 'Reinvestment exemption under Section 54 is capped at ₹10 Cr.';
      cards.push({
        id: 'adv-sec82-85',
        priority: 'high',
        category: 'Capital Gains Exemption',
        sectionTag: 'SEC 82 (54) & SEC 85 (54EC)',
        title: 'Save Property Gains Tax via New Home or 54EC Bonds',
        potentialSaving: reTaxWithCess,
        savingLabel: `POTENTIAL SAVING: ${formatINR(reTaxWithCess)}`,
        summary: `You have ${formatINR(taxableReLtcg)} of taxable property gains (~${formatINR(reTaxWithCess)} tax). These exemptions work in both regimes.`,
        actionSteps: [
          `Reinvest gains in a house (Sec 54) or park in CGAS before filing. ${twoHouseNote}`,
          `Or invest up to ₹50 Lakh in 54EC bonds within 6 months of sale.`,
        ],
        ctaLabel: 'Open Exemption Studio',
        jumpTab: 'capital-gains',
      });
    }
  }

  if (taxableNonHouseLtcg > 0) {
    const nonHouseTaxWithCess = Math.round(
      (bestR.specialBreakdown.otherLtcg112Tax + bestR.specialBreakdown.ltcg112ATax) * 1.04,
    );
    if (nonHouseTaxWithCess > 0) {
      cards.push({
        id: 'adv-sec86-54f',
        priority: 'high',
        category: 'Capital Gains Exemption',
        sectionTag: 'SEC 86 (54F) · BOTH REGIMES',
        title: 'Save Equity, Gold & Unlisted LTCG Tax via Home Purchase',
        potentialSaving: nonHouseTaxWithCess,
        savingLabel: `POTENTIAL SAVING: ${formatINR(nonHouseTaxWithCess)}`,
        summary: `You owe ~${formatINR(nonHouseTaxWithCess)} on ${formatINR(taxableNonHouseLtcg)} of long-term gains. Section 54F shields gains up to ₹10 Cr if you buy a home and own at most one house.`,
        actionSteps: [
          'Enter your sale proceeds and planned home budget in the 54F Studio.',
          'Buy 1 yr before or 2 yrs after sale (3 yrs to build); use CGAS before filing.',
        ],
        ctaLabel: 'Try 54F Exemption',
        jumpTab: 'capital-gains',
      });
    }
  }

  // 4. ₹1.25L EQUITY LTCG TAX-GAIN HARVESTING REMINDER (SEC 198 / 112A)
  const headroom112A = bestR.specialBreakdown.exemptions.ltcg112ARemainingTaxFreeHeadroom;
  if (headroom112A > 0 && (bestR.grossTotalIncome > 0 || state.capitalGains.ltcg112A > 0)) {
    const futureTaxSaved = Math.round(headroom112A * 0.125 * 1.04);
    cards.push({
      id: 'adv-112a-harvest',
      priority: headroom112A >= 50_000 ? 'medium' : 'info',
      category: 'Tax Harvesting',
      sectionTag: 'SEC 198 (112A) · ANNUAL ₹1.25L',
      title: `Book ${formatINR(headroom112A)} of Tax-Free Equity Gains Before 31 March`,
      potentialSaving: futureTaxSaved,
      savingLabel: `FUTURE TAX SAVED: ${formatINR(futureTaxSaved)}`,
      summary: `You have ${formatINR(headroom112A)} left in your ₹1.25 Lakh yearly tax-free equity LTCG limit. Any unused limit expires on 31 March 2027.`,
      actionSteps: [
        `Sell and re-buy up to ${formatINR(headroom112A)} of long-term equity gains to raise your cost price.`,
        `Saves up to ${formatINR(futureTaxSaved)} in future capital gains tax permanently.`,
      ],
      ctaLabel: 'Open Gain Harvester',
      jumpTab: 'capital-gains',
    });
  }

  // 5. UNREALIZED TAX-LOSS HARVESTING OPPORTUNITY
  const currentCgTax =
    bestR.specialBreakdown.stcg111ATax + bestR.specialBreakdown.ltcg112ATax;
  if (currentCgTax > 0) {
    const stcgTaxWithCess = Math.round(bestR.specialBreakdown.stcg111ATax * 1.04);
    const ltcgTaxWithCess = Math.round(bestR.specialBreakdown.ltcg112ATax * 1.04);
    cards.push({
      id: 'adv-loss-harvest',
      priority: stcgTaxWithCess > 10_000 ? 'medium' : 'info',
      category: 'Tax Harvesting',
      sectionTag: 'SEC 110 (70) · LOSS HARVEST',
      title: 'Offset Equity Gains with Unrealized Portfolio Losses',
      potentialSaving: stcgTaxWithCess + ltcgTaxWithCess,
      savingLabel: `UP TO ${formatINR(stcgTaxWithCess + ltcgTaxWithCess)} SHELTERABLE`,
      summary: `You owe ${formatINR(stcgTaxWithCess)} on short-term and ${formatINR(ltcgTaxWithCess)} on long-term equity gains. Booking losses before 31 March cuts this tax directly.`,
      actionSteps: [
        'Short-term losses cancel 20% STCG first, then 12.5% LTCG.',
        'Long-term losses cancel LTCG only. Test amounts in Capital Gains.',
      ],
      ctaLabel: 'Test Loss Harvesting',
      jumpTab: 'capital-gains',
    });
  }

  // 6. PRESUMPTIVE 44ADA SWITCH / OPTIMIZATION ALERT
  const biz = state.business;
  if (
    biz.grossReceipts44ADA > 0 &&
    biz.grossReceipts44ADA <= 75_00_000 &&
    biz.profitPercent44ADA > 50
  ) {
    const sim44 = structuredClone(state);
    sim44.business.profitPercent44ADA = 50;
    const res44 = calculateTaxes(sim44);
    const bestSim = Math.min(res44.newRegime.totalTaxLiability, res44.oldRegime.totalTaxLiability);
    const saving = Math.max(0, bestR.totalTaxLiability - bestSim);
    if (saving > 0) {
      cards.push({
        id: 'adv-44ada-50',
        priority: 'high',
        category: 'Business & Profession',
        sectionTag: 'SEC 58 (44ADA) · 50% PRESUMPTIVE',
        title: 'Use the 50% Profit Option Under Section 44ADA',
        potentialSaving: saving,
        savingLabel: `POTENTIAL SAVING: ${formatINR(saving)}`,
        summary: `You entered ${biz.profitPercent44ADA}% profit on ${formatINR(biz.grossReceipts44ADA)} of freelance receipts (within ₹75L). Declaring 50% profit lowers your tax right away.`,
        actionSteps: [
          `Lowers taxable profit from ${formatINR(bestR.business44ADA)} to ${formatINR(Math.round(biz.grossReceipts44ADA * 0.5))}.`,
          'Also lets you pay advance tax in one installment by 15 March.',
        ],
        ctaLabel: 'Review Business & 44ADA',
        jumpTab: 'business',
      });
    }
  } else if (
    biz.regularBooksNetProfit > 0 &&
    biz.grossReceipts44ADA === 0 &&
    biz.regularBooksNetProfit <= 75_00_000 &&
    biz.fnoNetPnl === 0 &&
    biz.intradayNetPnl === 0
  ) {
    // If regular books profit is declared without 44ADA, show advisory on 50% presumptive option if professional receipts qualify
    const sim44 = structuredClone(state);
    sim44.business.grossReceipts44ADA = biz.regularBooksNetProfit;
    sim44.business.profitPercent44ADA = 50;
    sim44.business.regularBooksNetProfit = 0;
    const res44 = calculateTaxes(sim44);
    const bestSim = Math.min(res44.newRegime.totalTaxLiability, res44.oldRegime.totalTaxLiability);
    const saving = Math.max(0, bestR.totalTaxLiability - bestSim);
    if (saving > 0) {
      cards.push({
        id: 'adv-44ada-switch',
        priority: 'medium',
        category: 'Business & Profession',
        sectionTag: 'SEC 58 (44ADA) · PRESUMPTIVE CHECK',
        title: 'Check If You Qualify for 50% Freelance Tax (44ADA)',
        potentialSaving: saving,
        savingLabel: `UP TO ${formatINR(saving)} SAVING`,
        summary: `If your ${formatINR(biz.regularBooksNetProfit)} profit is from tech, design, medical, legal, or CA work with receipts ≤ ₹75L, you may declare 50% profit under 44ADA.`,
        actionSteps: [
          'Check that gross receipts are ≤ ₹75 Lakh (95%+ received digitally).',
          'Move receipts into the 44ADA section to check ITR-4 eligibility.',
        ],
        ctaLabel: 'Open Business',
        jumpTab: 'business',
      });
    }
  }

  // 7. REGIME FLIP PROXIMITY ALERT (OLD WITHIN ₹75,000 OF BEATING NEW)
  const oldGap = oldR.totalTaxLiability - newR.totalTaxLiability;
  if (
    comparison.recommendedRegime === 'new' &&
    oldGap > 0 &&
    oldGap <= 75_000 &&
    comparison.breakeven.status === 'new-wins-achievable'
  ) {
    const unused80C = Math.max(0, 1_50_000 - state.deductions.sec123_80C);
    const unused80CCD1B = Math.max(0, 50_000 - state.deductions.selfNps80CCD1B);
    const self80DCap = isHuf || state.profile.ageBracket === 'under60' ? 25_000 : 50_000;
    const unused80DSelf = Math.max(
      0,
      self80DCap - (state.deductions.healthSelfFamily + Math.min(5_000, state.deductions.healthSelfPreventive)),
    );
    const parentsCap = state.deductions.healthParentsAreSenior ? 50_000 : 25_000;
    const unused80DParents = Math.max(0, parentsCap - state.deductions.healthParents);

    const unusedTotal = unused80C + unused80CCD1B + unused80DSelf + unused80DParents;
    const buckets: string[] = [];
    if (unused80C > 0) buckets.push(`Sec 123 (80C): ${formatINR(unused80C)} unused`);
    if (unused80CCD1B > 0) buckets.push(`Sec 124 (80CCD(1B)) Self NPS: ${formatINR(unused80CCD1B)} unused`);
    if (unused80DSelf > 0) buckets.push(`Sec 126 (80D) Self Health: ${formatINR(unused80DSelf)} unused`);
    if (unused80DParents > 0) {
      buckets.push(
        `Sec 126 (80D) ${state.deductions.healthParentsAreSenior ? 'Senior ' : ''}Parents Health: ${formatINR(unused80DParents)} unused`,
      );
    }

    if (buckets.length > 0) {
      cards.push({
        id: 'adv-regime-flip',
        priority: unusedTotal >= comparison.breakeven.additionalDeductionNeeded ? 'high' : 'medium',
        category: 'Regime Optimization',
        sectionTag: 'NEW VS OLD BREAKEVEN',
        title: `Old Regime Is Within ${formatINR(oldGap)} of Beating New Regime`,
        potentialSaving: Math.min(oldGap, Math.round(unusedTotal * 0.312)),
        savingLabel: `NEED ${formatINR(comparison.breakeven.additionalDeductionNeeded)} DEDUCTIONS`,
        summary: `Adding ${formatINR(comparison.breakeven.additionalDeductionNeeded)} more in Old-Regime deductions flips the winner. You have ${formatINR(unusedTotal)} of unused limits left.`,
        actionSteps: buckets,
        ctaLabel: 'Explore Deductions',
        jumpTab: 'deductions',
      });
    }
  }

  // 8. HRA COMPLIANCE & SEC 393(1) SL. 2(i) (194-IB) RENT TDS ALERT
  if (!isHuf && state.hra.enabled && state.hra.annualRentPaid > 1_00_000) {
    const hraComp = evaluateHraCompliance(state);
    if (hraComp.tds194IBTriggered) {
      cards.push({
        id: 'adv-hra-194ib',
        priority: 'high',
        category: 'HRA & TDS Compliance',
        sectionTag: 'SEC 393(1) SL. 2(i) (194-IB)',
        title: `Deduct 2% Rent TDS (${formatINR(hraComp.annualTdsAt2Percent)}) via Form 26QC`,
        potentialSaving: 0,
        savingLabel: 'COMPLIANCE ACTION',
        summary: `Monthly rent per owner (${formatINR(hraComp.effectiveMonthlyRentPerOwner)}) exceeds ₹50,000. Deduct 2% TDS in March (or last month) and file Form 26QC within 30 days.`,
        actionSteps: [
          `Deduct ${formatINR(hraComp.annualTdsAt2Percent)} (2% of ${formatINR(hraComp.annualRent)}) and give Form 16C to your landlord.`,
          !hraComp.panValidFormat
            ? `Without a valid Landlord PAN, TDS jumps to 20% (capped at ${formatINR(hraComp.annualTdsWithoutPan20PercentCapped)}).`
            : 'Landlord PAN is valid. Turn on Co-Owner Split in HRA if there are multiple owners.',
        ],
        ctaLabel: 'Open HRA & Receipts',
        jumpTab: 'salary',
      });
    } else if (hraComp.panRequired && !hraComp.panValidFormat) {
      cards.push({
        id: 'adv-hra-pan',
        priority: 'medium',
        category: 'HRA & TDS Compliance',
        sectionTag: 'CBDT CIRCULAR · HRA PROOF',
        title: 'Landlord PAN Required for Rent Above ₹1 Lakh/Year',
        potentialSaving: 0,
        savingLabel: 'COMPLIANCE ACTION',
        summary: `Your annual rent (${formatINR(hraComp.annualRent)}) exceeds ₹1,00,000. Keep a valid 10-character Landlord PAN and signed rent receipts.`,
        actionSteps: [
          'Add your landlord’s PAN under Salary → HRA.',
          'Print ready-to-sign rent receipts directly from the HRA tool.',
        ],
        ctaLabel: 'Add Landlord PAN',
        jumpTab: 'salary',
      });
    }
  }

  // 9. LOSS CARRY-FORWARD & ON-TIME ITR FILING DEADLINE ADVISORIES
  const loss = bestR.losses;
  const cfItems: string[] = [];
  if (loss.intradaySpeculativeLossCarryForward > 0) {
    cfItems.push(
      `Intraday Loss: ${formatINR(loss.intradaySpeculativeLossCarryForward)} (carry forward 4 yrs for intraday profits).`,
    );
  }
  if (loss.fnoLossCarryForward > 0) {
    cfItems.push(
      `F&O / Business Loss: ${formatINR(loss.fnoLossCarryForward)} (carry forward 8 yrs; file ${comparison.itr.form}).`,
    );
  }
  if (loss.stclCarryForward > 0 || loss.ltclCarryForward > 0) {
    cfItems.push(
      `Capital Losses: STCL ${formatINR(loss.stclCarryForward)} + LTCL ${formatINR(loss.ltclCarryForward)} (carry forward 8 yrs).`,
    );
  }
  if (loss.housePropertyLossCarryForward > 0) {
    cfItems.push(
      `House Property Loss: ${formatINR(loss.housePropertyLossCarryForward)} (carry forward 8 yrs).`,
    );
  }

  if (cfItems.length > 0) {
    const totalLossCF =
      loss.intradaySpeculativeLossCarryForward +
      loss.fnoLossCarryForward +
      loss.stclCarryForward +
      loss.ltclCarryForward +
      loss.housePropertyLossCarryForward;
    const isAuditLikely =
      state.business.fnoAbsoluteTurnover > 10_00_00_000 ||
      (state.business.fnoAbsoluteTurnover > 0 && state.business.fnoNetPnl - state.business.fnoExpenses < 0);
    cards.push({
      id: 'adv-loss-cf',
      priority: 'medium',
      category: 'Loss Carry-Forward',
      sectionTag: `SEC 139(3) · ${comparison.itr.form}`,
      title: `File ${comparison.itr.form} on Time to Carry Forward ${formatINR(totalLossCF)} in Losses`,
      potentialSaving: Math.round(totalLossCF * 0.2),
      savingLabel: `LOSS SHIELD: ${formatINR(totalLossCF)}`,
      summary: `Late filing cancels carry-forward for capital, F&O, and intraday losses. File before ${isAuditLikely ? '31 Oct 2027 (Audit) / 31 Jul 2027 (Non-Audit)' : '31 July 2027'}.`,
      actionSteps: cfItems,
      ctaLabel: 'View Tax Summary',
      jumpTab: 'computation',
    });
  }

  // Merge top discoveries from the Multi-Variable Cliff & Counterfactual Optimizer
  const counterfactualCards = computeCliffAndCounterfactualMoves(state, comparison);
  const existingIds = new Set(cards.map((c) => c.id));
  for (const cfCard of counterfactualCards) {
    if (!existingIds.has(cfCard.id)) {
      cards.push(cfCard);
      existingIds.add(cfCard.id);
    }
  }

  // Sort cards: high priority first, then by potentialSaving descending
  const priorityOrder: Record<AdvisoryPriority, number> = { high: 0, medium: 1, info: 2 };
  cards.sort((a, b) => {
    if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    }
    return b.potentialSaving - a.potentialSaving;
  });

  const totalPotentialSavings = cards.reduce((s, c) => s + c.potentialSaving, 0);

  return {
    cards,
    opportunityCount: cards.length,
    totalPotentialSavings,
  };
}
