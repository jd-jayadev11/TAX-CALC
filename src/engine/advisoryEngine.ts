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
          title: 'Restructure Special Allowance into 14% Employer NPS',
          potentialSaving: saving,
          savingLabel: `POTENTIAL SAVING: ${formatINR(saving)}`,
          summary: `Employer NPS is one of the only Chapter VI-A shelters allowed in the New Regime (up to 14% of Basic+DA = ${formatINR(maxNewNps)}). You have ${formatINR(npsGap)} of unused NPS headroom.`,
          actionSteps: [
            `Ask HR/Payroll to route ${formatINR(shiftable)} from taxable Special Allowance into Corporate NPS Tier-I.`,
            `Reduces New Regime taxable income without increasing CTC, saving ${formatINR(saving)} in tax + cess.`,
          ],
          ctaLabel: 'Open Salary Head',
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
        title: `Escape the ₹12L Marginal Relief Cliff (Save ${formatINR(taxOnCliff)})`,
        potentialSaving: taxOnCliff,
        savingLabel: `POTENTIAL SAVING: ${formatINR(taxOnCliff)}`,
        summary: `Your New Regime Normal Taxable Income is ${formatINR(newR.normalTaxableIncome)} — only ${formatINR(excessOver12L)} above ₹12,00,000. In this zone, the effective marginal tax rate is up to 100% of every rupee above ₹12L.`,
        actionSteps: [
          `Reduce normal taxable income by just ${formatINR(excessOver12L)} via Employer NPS u/s 124 (80CCD(2)) or eligible business expense.`,
          `Drops New Regime normal slab tax immediately to ₹0 via full Sec 156 (87A) rebate.`,
        ],
        ctaLabel: 'Optimize Salary / NPS',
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
          ? 'Because your property LTCG is ≤ ₹2 Crore, you qualify for the once-in-a-lifetime 2 residential houses reinvestment option.'
          : 'Reinvestment exemption under Sec 82 (54) is capped at ₹10 Crore.';
      cards.push({
        id: 'adv-sec82-85',
        priority: 'high',
        category: 'Capital Gains Exemption',
        sectionTag: 'SEC 82 (54) & SEC 85 (54EC)',
        title: 'Eliminate Real Estate LTCG Tax via House Reinvestment or 54EC Bonds',
        potentialSaving: reTaxWithCess,
        savingLabel: `POTENTIAL SAVING: ${formatINR(reTaxWithCess)}`,
        summary: `You have ${formatINR(taxableReLtcg)} of taxable property LTCG (tax + cess ~${formatINR(reTaxWithCess)}). Capital Gains exemptions reduce tax in BOTH New and Old Regimes.`,
        actionSteps: [
          `Invest gains in a residential house u/s 82 (54) or park in CGAS before ITR due date. ${twoHouseNote}`,
          `Or invest up to ₹50,00,000 in REC/PFC/IRFC/NHAI 5-year bonds u/s 85 (54EC) within 6 months of sale (can combine with Sec 82).`,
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
        title: 'Shelter Equity / Gold / Unlisted LTCG via Residential House Purchase',
        potentialSaving: nonHouseTaxWithCess,
        savingLabel: `POTENTIAL SAVING: ${formatINR(nonHouseTaxWithCess)}`,
        summary: `You owe ~${formatINR(nonHouseTaxWithCess)} on ${formatINR(taxableNonHouseLtcg)} of taxable Equity/Gold/Unlisted LTCG. Sec 86 (54F) grants proportionate exemption up to ₹10 Crore investment in a new residential house (if owning ≤ 1 house on transfer date).`,
        actionSteps: [
          'Model your Net Sale Consideration and Planned House Investment inside the interactive Sec 86 (54F) Studio.',
          'Remember: Purchase 1 yr before or 2 yrs after transfer, or construct within 3 yrs; deposit unutilized proceeds in CGAS before ITR due date.',
        ],
        ctaLabel: 'Simulate Sec 86 (54F)',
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
      title: `Harvest ${formatINR(headroom112A)} of Tax-Free Equity LTCG Before 31 March`,
      potentialSaving: futureTaxSaved,
      savingLabel: `FUTURE TAX SAVED: ${formatINR(futureTaxSaved)}`,
      summary: `Your unused annual ₹1,25,000 tax-free Equity LTCG quota is ${formatINR(headroom112A)}. It does not carry forward if unused before 31 March 2027.`,
      actionSteps: [
        `Book up to ${formatINR(headroom112A)} of unrealized long-term gains in listed equity or equity mutual funds and re-buy to step up your acquisition cost basis.`,
        `Locks in up to ${formatINR(futureTaxSaved)} in future 12.5% + 4% cess tax savings permanently.`,
      ],
      ctaLabel: 'Open Harvesting Meter',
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
      title: 'Offset Realized Equity Gains with Unrealized Portfolio Losses',
      potentialSaving: stcgTaxWithCess + ltcgTaxWithCess,
      savingLabel: `UP TO ${formatINR(stcgTaxWithCess + ltcgTaxWithCess)} SHELTERABLE`,
      summary: `You currently owe ${formatINR(stcgTaxWithCess)} on 20% STCG and ${formatINR(ltcgTaxWithCess)} on 12.5% Equity LTCG. Booking unrealized losses before 31 March immediately reduces this tax.`,
      actionSteps: [
        'Short-Term Capital Losses (STCL) offset 20% STCG first (saving 20.8% per rupee), then 12.5% LTCG.',
        'Long-Term Capital Losses (LTCL) offset LTCG only (saving 13% per rupee). Use the simulator in Capital Gains.',
      ],
      ctaLabel: 'Simulate Loss Harvesting',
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
        title: 'Elect 50% Statutory Presumptive Floor under Sec 44ADA',
        potentialSaving: saving,
        savingLabel: `POTENTIAL SAVING: ${formatINR(saving)}`,
        summary: `You declared ${biz.profitPercent44ADA}% profit on ${formatINR(biz.grossReceipts44ADA)} of professional receipts (≤ ₹75L limit). Lowering declared profit to the 50% presumptive floor (where actual net profit permits) cuts tax immediately.`,
        actionSteps: [
          `Reduces taxable professional income from ${formatINR(bestR.business44ADA)} to ${formatINR(Math.round(biz.grossReceipts44ADA * 0.5))}.`,
          'Also enables the single-installment Advance Tax option (100% by 15 March) if you have no F&O/regular business.',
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
        title: 'Check Eligibility to Switch Regular Books to Sec 44ADA (50% Presumptive)',
        potentialSaving: saving,
        savingLabel: `UP TO ${formatINR(saving)} SAVING`,
        summary: `If your ${formatINR(biz.regularBooksNetProfit)} regular business profit comes from a notified profession (tech consulting, design, engineering, medical, legal, CA) with gross receipts ≤ ₹75L, Sec 44ADA lets you declare 50% deemed profit with no books of accounts.`,
        actionSteps: [
          'Verify your gross professional receipts are ≤ ₹75 Lakh (with ≥ 95% digital receipts).',
          'Move gross receipts into the Sec 44ADA block to test 50% presumptive taxation & ITR-4 eligibility.',
        ],
        ctaLabel: 'Open Business Head',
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
        summary: `You need ${formatINR(comparison.breakeven.additionalDeductionNeeded)} of additional Old-Regime deductions to overtake New Regime, and you currently have ${formatINR(unusedTotal)} in unutilized Chapter VI-A limits.`,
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
        title: `Mandatory 2% Rent TDS (${formatINR(hraComp.annualTdsAt2Percent)}) via Form 26QC`,
        potentialSaving: 0,
        savingLabel: 'STATUTORY COMPLIANCE',
        summary: `Monthly rent per landlord (${formatINR(hraComp.effectiveMonthlyRentPerOwner)}) exceeds ₹50,000. You must deduct 2% TDS in March (or last tenancy month) and file Form 26QC within 30 days to avoid 1%–1.5%/month interest & late fees.`,
        actionSteps: [
          `Deduct ${formatINR(hraComp.annualTdsAt2Percent)} (2% of ${formatINR(hraComp.annualRent)}) and issue Form 16C to landlord.`,
          !hraComp.panValidFormat
            ? `Landlord PAN missing/invalid — Sec 206AA triggers 20% TDS (capped at last month's rent ${formatINR(hraComp.annualTdsWithoutPan20PercentCapped)}).`
            : 'Landlord PAN validated. If property has co-owners, toggle Co-Owner Split in HRA to re-check the ₹50,000/month per-owner limit.',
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
        title: 'Landlord PAN Mandatory for Annual Rent Above ₹1,00,000',
        potentialSaving: 0,
        savingLabel: 'COMPLIANCE ACTION',
        summary: `Annual rent of ${formatINR(hraComp.annualRent)} exceeds ₹1,00,000. Payroll/ITR verification requires a valid 10-character Landlord PAN and signed rent receipts.`,
        actionSteps: [
          'Enter and validate Landlord PAN (AAAAA9999A) inside the Salary → HRA Compliance panel.',
          'Generate and print 12-month or quarterly Rent Receipts directly from the HRA tool.',
        ],
        ctaLabel: 'Validate PAN & Receipts',
        jumpTab: 'salary',
      });
    }
  }

  // 9. LOSS CARRY-FORWARD & ON-TIME ITR FILING DEADLINE ADVISORIES
  const loss = bestR.losses;
  const cfItems: string[] = [];
  if (loss.intradaySpeculativeLossCarryForward > 0) {
    cfItems.push(
      `Speculative Intraday Loss: ${formatINR(loss.intradaySpeculativeLossCarryForward)} (4-year carry-forward; offsets future speculative profits only).`,
    );
  }
  if (loss.fnoLossCarryForward > 0) {
    cfItems.push(
      `F&O / Non-Speculative Business Loss: ${formatINR(loss.fnoLossCarryForward)} (8-year carry-forward; requires ${comparison.itr.form}).`,
    );
  }
  if (loss.stclCarryForward > 0 || loss.ltclCarryForward > 0) {
    cfItems.push(
      `Capital Losses: STCL ${formatINR(loss.stclCarryForward)} + LTCL ${formatINR(loss.ltclCarryForward)} (8-year carry-forward; requires ${comparison.itr.form}).`,
    );
  }
  if (loss.housePropertyLossCarryForward > 0) {
    cfItems.push(
      `Unabsorbed House Property Loss: ${formatINR(loss.housePropertyLossCarryForward)} (8-year carry-forward; offsets future HP income).`,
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
      title: `File ${comparison.itr.form} Before Statutory Due Date to Preserve ${formatINR(totalLossCF)} in Losses`,
      potentialSaving: Math.round(totalLossCF * 0.2),
      savingLabel: `LOSS SHIELD: ${formatINR(totalLossCF)}`,
      summary: `Filing a belated return forfeits carry-forward rights for Capital, F&O, and Speculative losses. File on time before ${isAuditLikely ? '31 Oct 2027 (Audit) / 31 Jul 2027 (Non-Audit)' : '31 July 2027'}.`,
      actionSteps: cfItems,
      ctaLabel: 'View Computation Sheet',
      jumpTab: 'computation',
    });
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
