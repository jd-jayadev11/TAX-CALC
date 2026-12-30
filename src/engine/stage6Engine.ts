import {
  CflLedgerEntry,
  CflLossHead,
  ForeignAssetEntry,
  ForeignIncomeEntry,
  ScheduleALInput,
  TaxComparisonResult,
  TaxInputState,
  WhatIfScenario,
} from './types';
import { calculateTaxes } from './taxEngine';
import type { VaultProfile } from '../state/vault';

export const CURRENT_ASSESSMENT_YEAR_START = 2027; // TY 2026-27 => AY 2027-28

export interface DtaaIncomeBreakdownRow {
  entry: ForeignIncomeEntry;
  indianTaxOnForeignIncome: number;
  eligibleCredit: number;
  excessForeignTaxLost: number;
}

export interface GlobalAssetsComplianceSummary {
  scheduleFaRequired: boolean;
  totalForeignAssetsPeakInr: number;
  totalForeignAssetsClosingInr: number;
  totalForeignGrossProceedsInr: number;
  totalForeignIncomeInr: number;
  totalForeignTaxPaidInr: number;
  totalDtaaCreditEligibleInr: number;
  form67Required: boolean;
  dtaaRows: DtaaIncomeBreakdownRow[];
  scheduleAlRequired: boolean;
  scheduleAlGrossAssets: number;
  scheduleAlLiabilities: number;
  scheduleAlNetWorth: number;
  forcesItr2Or3: boolean;
}

/**
 * Computes Schedule FA, Schedule FSI / TR (Sec 159 / 90 DTAA Form 67 Foreign Tax Credit),
 * and Schedule AL (mandatory when Resident/individual Total Income > Rs. 1 Crore under IT Act 2025).
 */
export function computeGlobalAssetsSummary(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): GlobalAssetsComplianceSummary {
  const assets = state.foreignAssets ?? [];
  const incomeEntries = state.foreignIncome ?? [];
  const al: ScheduleALInput = state.scheduleAL ?? {
    immovablePropertyCost: 0,
    jewelleryBullion: 0,
    vehiclesYachtsAircraft: 0,
    bankDepositsAndCash: 0,
    sharesAndSecurities: 0,
    insurancePolicies: 0,
    loansAndAdvancesGiven: 0,
    totalLiabilities: 0,
  };

  const winning =
    comparison.recommendedRegime === 'old' ? comparison.oldRegime : comparison.newRegime;

  const isResident = state.profile.residentialStatus === 'resident';
  const totalForeignAssetsPeakInr = assets.reduce(
    (s, a) => s + Math.max(0, Number(a.peakBalanceInr) || 0),
    0,
  );
  const totalForeignAssetsClosingInr = assets.reduce(
    (s, a) => s + Math.max(0, Number(a.closingBalanceInr) || 0),
    0,
  );
  const totalForeignGrossProceedsInr = assets.reduce(
    (s, a) => s + Math.max(0, Number(a.grossProceedsInr) || 0),
    0,
  );

  // Average Indian tax rate on total taxable income for DTAA relief cap (Sec 90 / IT Act 2025 Sec 159)
  const averageIndianTaxRate =
    winning.totalTaxableIncome > 0
      ? Math.min(0.39, winning.totalTaxLiability / winning.totalTaxableIncome)
      : 0;

  let totalForeignIncomeInr = 0;
  let totalForeignTaxPaidInr = 0;
  let totalDtaaCreditEligibleInr = 0;

  const dtaaRows: DtaaIncomeBreakdownRow[] = incomeEntries.map((entry) => {
    const gross = Math.max(0, Number(entry.grossIncomeInr) || 0);
    const foreignPaid = Math.max(0, Number(entry.foreignTaxPaidInr) || 0);
    const indianTaxOnForeignIncome = Math.round(gross * averageIndianTaxRate);
    // Statutory Form 67 rule: FTC = lower of Foreign Tax Paid vs Indian Tax Doubly Taxed
    const eligibleCredit = isResident ? Math.min(foreignPaid, indianTaxOnForeignIncome) : 0;
    const excessForeignTaxLost = Math.max(0, foreignPaid - eligibleCredit);

    totalForeignIncomeInr += gross;
    totalForeignTaxPaidInr += foreignPaid;
    totalDtaaCreditEligibleInr += eligibleCredit;

    return {
      entry,
      indianTaxOnForeignIncome,
      eligibleCredit,
      excessForeignTaxLost,
    };
  });

  const scheduleAlGrossAssets =
    Math.max(0, al.immovablePropertyCost) +
    Math.max(0, al.jewelleryBullion) +
    Math.max(0, al.vehiclesYachtsAircraft) +
    Math.max(0, al.bankDepositsAndCash) +
    Math.max(0, al.sharesAndSecurities) +
    Math.max(0, al.insurancePolicies) +
    Math.max(0, al.loansAndAdvancesGiven);
  const scheduleAlLiabilities = Math.max(0, al.totalLiabilities);
  const scheduleAlNetWorth = scheduleAlGrossAssets - scheduleAlLiabilities;

  // Threshold raised from Rs 50L to Rs 1 Crore in recent Finance Act alignment
  const scheduleAlRequired = winning.totalTaxableIncome > 10_000_000;
  const scheduleFaRequired = isResident && (assets.length > 0 || incomeEntries.length > 0);
  const form67Required = isResident && totalDtaaCreditEligibleInr > 0;
  const forcesItr2Or3 = scheduleFaRequired || scheduleAlRequired;

  return {
    scheduleFaRequired,
    totalForeignAssetsPeakInr,
    totalForeignAssetsClosingInr,
    totalForeignGrossProceedsInr,
    totalForeignIncomeInr,
    totalForeignTaxPaidInr,
    totalDtaaCreditEligibleInr,
    form67Required,
    dtaaRows,
    scheduleAlRequired,
    scheduleAlGrossAssets,
    scheduleAlLiabilities,
    scheduleAlNetWorth,
    forcesItr2Or3,
  };
}

export interface CflComputedRow {
  entry: CflLedgerEntry;
  remainingLoss: number;
  maxCarryForwardYears: number;
  expiryAssessmentYear: string;
  yearsLeft: number;
  isExpired: boolean;
  setOffRule: string;
}

export interface CflLedgerSummary {
  rows: CflComputedRow[];
  totalEligibleRemaining: number;
  totalExpiringThisYear: number;
  totalExpired: number;
  byHead: Record<CflLossHead, number>;
}

function parseAyStartYear(ay: string): number {
  const m = String(ay || '').match(/(\d{4})/);
  return m ? Number(m[1]) : CURRENT_ASSESSMENT_YEAR_START - 1;
}

export function getCflMetaForHead(head: CflLossHead): {
  label: string;
  maxYears: number;
  setOffRule: string;
} {
  switch (head) {
    case 'house-property':
      return {
        label: 'House Property Loss',
        maxYears: 8,
        setOffRule: 'HP income only (Old & New)',
      };
    case 'stcl':
      return {
        label: 'Short-Term Capital Loss (STCL)',
        maxYears: 8,
        setOffRule: 'Offsets STCG & LTCG',
      };
    case 'ltcl':
      return {
        label: 'Long-Term Capital Loss (LTCL)',
        maxYears: 8,
        setOffRule: 'Offsets LTCG only',
      };
    case 'business-non-spec':
      return {
        label: 'F&O / Business Loss (Non-Spec.)',
        maxYears: 8,
        setOffRule: 'Business profits only (not Salary)',
      };
    case 'speculative':
      return {
        label: 'Intraday Equity (Speculative)',
        maxYears: 4,
        setOffRule: 'Speculative profits only',
      };
  }
}

export function computeCflLedgerSummary(state: TaxInputState): CflLedgerSummary {
  const entries = state.cflLedger ?? [];
  const byHead: Record<CflLossHead, number> = {
    'house-property': 0,
    stcl: 0,
    ltcl: 0,
    'business-non-spec': 0,
    speculative: 0,
  };

  let totalEligibleRemaining = 0;
  let totalExpiringThisYear = 0;
  let totalExpired = 0;

  const rows: CflComputedRow[] = entries.map((entry) => {
    const meta = getCflMetaForHead(entry.head);
    const remainingLoss = Math.max(
      0,
      Math.round((Number(entry.originalLoss) || 0) - (Number(entry.setOffPreviously) || 0)),
    );
    const startYear = parseAyStartYear(entry.assessmentYear);
    const expiryStart = startYear + meta.maxYears;
    const expiryAssessmentYear = `AY ${expiryStart}-${String((expiryStart + 1) % 100).padStart(2, '0')}`;
    const yearsLeft = expiryStart - CURRENT_ASSESSMENT_YEAR_START;
    const isExpired = yearsLeft < 0;

    if (isExpired) {
      totalExpired += remainingLoss;
    } else {
      totalEligibleRemaining += remainingLoss;
      byHead[entry.head] += remainingLoss;
      if (yearsLeft === 0) totalExpiringThisYear += remainingLoss;
    }

    return {
      entry,
      remainingLoss,
      maxCarryForwardYears: meta.maxYears,
      expiryAssessmentYear,
      yearsLeft,
      isExpired,
      setOffRule: meta.setOffRule,
    };
  });

  return {
    rows,
    totalEligibleRemaining,
    totalExpiringThisYear,
    totalExpired,
    byHead,
  };
}

export interface RateCurvePoint {
  income: number;
  label: string;
  newTax: number;
  oldTax: number;
  newEffectiveRate: number;
  oldEffectiveRate: number;
}

export interface CliffMarker {
  income: number;
  label: string;
  detail: string;
}

export interface EffectiveRateCurveResult {
  points: RateCurvePoint[];
  crossoverIncome: number | null;
  currentGrossIncome: number;
  cliffs: CliffMarker[];
}

/**
 * Generates New vs Old effective tax rate curve from Rs. 0 to Rs. 1 Cr
 * holding the user's current deductions ratio/shape constant so the curve feels personalized.
 */
export function computeEffectiveRateCurve(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): EffectiveRateCurveResult {
  const incomeSet = new Set<number>([
    1_275_000,
    1_300_000,
    1_350_000,
    5_000_000,
    5_050_000,
    5_200_000,
    10_000_000,
  ]);
  for (let inc = 0; inc <= 10_000_000; inc += 200_000) {
    incomeSet.add(inc);
  }
  const sampleIncomes = Array.from(incomeSet).sort((a, b) => a - b);

  // Deep-clone once into a reusable template with non-salary heads zeroed out
  const baseTemplate = structuredClone(state);
  const baseEmployerNps = baseTemplate.employers.reduce((s, e) => s + e.employerNps, 0);
  const baseProfTax =
    state.employers.length > 0 ? Math.min(2500, state.employers[0].professionalTax) : 0;

  baseTemplate.properties = [];
  baseTemplate.business = {
    grossReceipts44ADA: 0,
    profitPercent44ADA: 50,
    digitalReceipts44AD: 0,
    cashReceipts44AD: 0,
    fnoNetPnl: 0,
    fnoExpenses: 0,
    fnoAbsoluteTurnover: 0,
    intradayNetPnl: 0,
    regularBooksNetProfit: 0,
  };
  baseTemplate.capitalGains = {
    ...baseTemplate.capitalGains,
    stcg111A: 0,
    ltcg112A: 0,
    realEstate: {
      saleConsideration: 0,
      purchaseCost: 0,
      acquiredBeforeJuly23_2024: false,
      indexedCost: 0,
    },
    otherLtcg112: 0,
    debtAndOtherStcg: 0,
    cryptoSaleValue: 0,
    cryptoAcquisitionCost: 0,
    stcl: 0,
    ltcl: 0,
  };
  baseTemplate.otherSources = {
    savingsInterest: 0,
    fdRdBondInterest: 0,
    dividends: 0,
    familyPension: 0,
    taxableGifts: 0,
    lotteryAndGaming: 0,
  };

  // Keep user's current deduction choices intact (80C, 80D, NPS, HRA, etc.) while scaling primary salary
  const points: RateCurvePoint[] = sampleIncomes.map((inc) => {
    const simState: TaxInputState = {
      ...baseTemplate,
      employers: [
        {
          id: 'curve-emp',
          label: 'Simulated',
          basicDa: Math.round(inc * 0.5),
          hraReceived: Math.round(inc * 0.2),
          ltaReceived: 0,
          ltaExempt: 0,
          specialAllowances: Math.round(inc * 0.3),
          perquisites: 0,
          profitsInLieu: 0,
          employerNps: baseEmployerNps,
          professionalTax: baseProfTax,
        },
      ],
    };

    const res = calculateTaxes(simState, { skipBreakeven: true });
    const label =
      inc === 0
        ? '₹0'
        : inc >= 10_000_000
          ? '₹1Cr'
          : `₹${(inc / 100_000).toFixed(inc % 100_000 === 0 ? 0 : 2)}L`;

    return {
      income: inc,
      label,
      newTax: res.newRegime.totalTaxLiability,
      oldTax: res.oldRegime.totalTaxLiability,
      newEffectiveRate: inc > 0 ? Number(((res.newRegime.totalTaxLiability / inc) * 100).toFixed(2)) : 0,
      oldEffectiveRate: inc > 0 ? Number(((res.oldRegime.totalTaxLiability / inc) * 100).toFixed(2)) : 0,
    };
  });

  let crossoverIncome: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const prevDiff = points[i - 1].newTax - points[i - 1].oldTax;
    const currDiff = points[i].newTax - points[i].oldTax;
    if ((prevDiff < 0 && currDiff >= 0) || (prevDiff > 0 && currDiff <= 0)) {
      crossoverIncome = points[i].income;
      break;
    }
  }

  return {
    points,
    crossoverIncome,
    currentGrossIncome: Math.max(
      comparison.newRegime.grossTotalIncome,
      comparison.oldRegime.grossTotalIncome,
    ),
    cliffs: [
      {
        income: 1_275_000,
        label: '87A Cliff',
        detail: '₹12.75L salaried: ₹0 New Regime tax (₹75K Std Ded + Sec 156)',
      },
      {
        income: 5_000_000,
        label: '10% Surch.',
        detail: '₹50L threshold: Surcharge activates (marginal relief cushions jump)',
      },
      {
        income: 10_000_000,
        label: '15% + AL',
        detail: '₹1Cr threshold: 15% Surcharge & mandatory Schedule AL',
      },
    ],
  };
}

export type ReconStatus = 'matched' | 'minor-diff' | 'mismatch' | 'single-source' | 'empty';

export interface ReconciliationRow {
  key: 'grossSalary' | 'dividends' | 'interest' | 'stcg111A' | 'ltcg112A' | 'tdsTotal';
  label: string;
  sectionTag: string;
  entered: number;
  form16: number | null;
  ais: number | null;
  broker: number | null;
  maxDiff: number;
  status: ReconStatus;
  hint: string;
}

export interface ReconciliationReport {
  rows: ReconciliationRow[];
  mismatchCount: number;
  matchedCount: number;
  readySourcesCount: number;
}

export function computeReconciliationReport(
  state: TaxInputState,
  comparison: TaxComparisonResult,
): ReconciliationReport {
  const recon = state.reconciliation ?? {};
  const enteredSalary = comparison.newRegime.grossSalary;
  const enteredDiv = state.otherSources.dividends;
  const enteredInt = state.otherSources.savingsInterest + state.otherSources.fdRdBondInterest;
  const enteredStcg = state.capitalGains.stcg111A;
  const enteredLtcg = state.capitalGains.ltcg112A;
  const enteredTds = state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther + state.taxesPaid.tcsCollected;

  const specs: Array<{
    key: ReconciliationRow['key'];
    label: string;
    sectionTag: string;
    entered: number;
    form16: number | null;
    ais: number | null;
    broker: number | null;
  }> = [
    {
      key: 'grossSalary',
      label: 'Gross Salary',
      sectionTag: 'Sec 15–17',
      entered: enteredSalary,
      form16: recon.form16 ? recon.form16.grossSalary : null,
      ais: recon.ais ? recon.ais.grossSalary : null,
      broker: null,
    },
    {
      key: 'dividends',
      label: 'Dividend Income',
      sectionTag: 'OS · 234C',
      entered: enteredDiv,
      form16: null,
      ais: recon.ais ? recon.ais.dividends : null,
      broker: recon.broker ? recon.broker.dividends : null,
    },
    {
      key: 'interest',
      label: 'Savings + FD/Bond Interest',
      sectionTag: 'OS · 80TTA/B',
      entered: enteredInt,
      form16: null,
      ais: recon.ais ? recon.ais.interest : null,
      broker: null,
    },
    {
      key: 'stcg111A',
      label: 'Equity STCG (20%)',
      sectionTag: 'Sec 111A',
      entered: enteredStcg,
      form16: null,
      ais: recon.ais ? recon.ais.stcg111A : null,
      broker: recon.broker ? recon.broker.stcg111A : null,
    },
    {
      key: 'ltcg112A',
      label: 'Equity LTCG (12.5%)',
      sectionTag: 'Sec 112A',
      entered: enteredLtcg,
      form16: null,
      ais: recon.ais ? recon.ais.ltcg112A : null,
      broker: recon.broker ? recon.broker.ltcg112A : null,
    },
    {
      key: 'tdsTotal',
      label: 'Total TDS / TCS Credits',
      sectionTag: 'Form 26AS / AIS',
      entered: enteredTds,
      form16: recon.form16 ? recon.form16.tdsTotal : null,
      ais: recon.ais ? recon.ais.tdsTotal : null,
      broker: null,
    },
  ];

  let mismatchCount = 0;
  let matchedCount = 0;

  const rows: ReconciliationRow[] = specs.map((s) => {
    const compared = [s.form16, s.ais, s.broker].filter((v): v is number => v !== null);
    if (compared.length === 0) {
      return {
        ...s,
        maxDiff: 0,
        status: s.entered > 0 ? 'single-source' : 'empty',
        hint:
          s.entered > 0
            ? 'Import Form 16 / AIS / Broker or enter reference figure to verify.'
            : 'No entries reported.',
      };
    }

    const diffs = compared.map((v) => Math.abs(s.entered - v));
    const maxDiff = Math.max(...diffs);

    let status: ReconStatus = 'matched';
    let hint = 'All reported sources align within ₹0.';

    if (maxDiff === 0) {
      status = 'matched';
      matchedCount += 1;
    } else if (maxDiff <= 100) {
      status = 'minor-diff';
      matchedCount += 1;
      hint = `Rounding variance of ₹${Math.round(maxDiff)} across sources (acceptable).`;
    } else {
      status = 'mismatch';
      mismatchCount += 1;
      hint = `Variance of ₹${Math.round(maxDiff).toLocaleString('en-IN')} detected — check AIS feedback or update entered figure before filing to avoid Sec 143(1) notice.`;
    }

    return { ...s, maxDiff, status, hint };
  });

  const readySourcesCount = [recon.form16, recon.ais, recon.broker].filter(Boolean).length;

  return { rows, mismatchCount, matchedCount, readySourcesCount };
}

export interface FamilyMemberSummary {
  profileId: string;
  name: string;
  entityType: 'individual' | 'huf';
  ageBracket: string;
  recommendedRegime: 'new' | 'old' | 'equal';
  itrForm: string;
  grossTotalIncome: number;
  newTax: number;
  oldTax: number;
  bestTax: number;
  savingsVsOther: number;
  taxesPaid: number;
  netPayable: number;
  effectiveRate: number;
  dtaaCredit: number;
  ltcg112AHeadroom: number;
  hasScheduleFA: boolean;
  hasScheduleAL: boolean;
}

export interface FamilySplittingTip {
  id: string;
  title: string;
  estimatedBenefit: number;
  detail: string;
  targetProfileName: string;
}

export interface FamilyConsolidatedReport {
  members: FamilyMemberSummary[];
  totalGrossIncome: number;
  totalNewTax: number;
  totalOldTax: number;
  totalRecommendedTax: number;
  totalFamilySavings: number;
  totalTaxesPaid: number;
  totalNetPayable: number;
  totalDtaaCredit: number;
  combinedEffectiveRate: number;
  tips: FamilySplittingTip[];
}

export function computeFamilyConsolidatedReport(
  profiles: VaultProfile[],
): FamilyConsolidatedReport {
  const members: FamilyMemberSummary[] = profiles.map((p) => {
    const res = calculateTaxes(p.taxState);
    const globalSummary = computeGlobalAssetsSummary(p.taxState, res);
    const win = res.recommendedRegime === 'old' ? res.oldRegime : res.newRegime;
    const bestTax = Math.max(0, win.totalTaxLiability - globalSummary.totalDtaaCreditEligibleInr);

    return {
      profileId: p.id,
      name: p.name,
      entityType: p.entityType,
      ageBracket:
        p.entityType === 'huf'
          ? 'HUF'
          : p.taxState.profile.ageBracket === '80plus'
            ? '80+'
            : p.taxState.profile.ageBracket === '60to79'
              ? '60–79'
              : '< 60',
      recommendedRegime: res.recommendedRegime,
      itrForm: res.itr.form,
      grossTotalIncome: win.grossTotalIncome,
      newTax: res.newRegime.totalTaxLiability,
      oldTax: res.oldRegime.totalTaxLiability,
      bestTax,
      savingsVsOther: res.taxSavings,
      taxesPaid: win.totalTaxesPaid,
      netPayable: bestTax - win.totalTaxesPaid,
      effectiveRate: win.grossTotalIncome > 0 ? (bestTax / win.grossTotalIncome) * 100 : 0,
      dtaaCredit: globalSummary.totalDtaaCreditEligibleInr,
      ltcg112AHeadroom: win.specialBreakdown.exemptions.ltcg112ARemainingTaxFreeHeadroom,
      hasScheduleFA: globalSummary.scheduleFaRequired,
      hasScheduleAL: globalSummary.scheduleAlRequired,
    };
  });

  const totalGrossIncome = members.reduce((s, m) => s + m.grossTotalIncome, 0);
  const totalNewTax = members.reduce((s, m) => s + m.newTax, 0);
  const totalOldTax = members.reduce((s, m) => s + m.oldTax, 0);
  const totalRecommendedTax = members.reduce((s, m) => s + m.bestTax, 0);
  const totalFamilySavings = members.reduce((s, m) => s + m.savingsVsOther, 0);
  const totalTaxesPaid = members.reduce((s, m) => s + m.taxesPaid, 0);
  const totalNetPayable = members.reduce((s, m) => s + m.netPayable, 0);
  const totalDtaaCredit = members.reduce((s, m) => s + m.dtaaCredit, 0);
  const combinedEffectiveRate =
    totalGrossIncome > 0 ? (totalRecommendedTax / totalGrossIncome) * 100 : 0;

  const tips: FamilySplittingTip[] = [];

  // Tip 1: Unused ₹1.25L 112A exemption across family members
  const idleLtcgMembers = members.filter((m) => m.ltcg112AHeadroom >= 25_000);
  if (idleLtcgMembers.length > 0) {
    const totalIdle = idleLtcgMembers.reduce((s, m) => s + m.ltcg112AHeadroom, 0);
    tips.push({
      id: 'family-ltcg-112a',
      title: 'Harvest Idle ₹1.25L Equity LTCG Exemption',
      estimatedBenefit: Math.round(totalIdle * 0.125),
      targetProfileName: idleLtcgMembers.map((m) => m.name).join(', '),
      detail: `${idleLtcgMembers.length} vault profile(s) have ₹${Math.round(totalIdle).toLocaleString('en-IN')} combined tax-free Sec 112A headroom remaining for TY 2026–27.`,
    });
  }

  // Tip 2: Under-used ₹12L New Regime 87A headroom in non-earning spouse/adult child/HUF
  const lowIncomeMembers = members.filter(
    (m) => m.grossTotalIncome < 1_000_000 && (m.name.toLowerCase().includes('spouse') || m.entityType === 'huf' || m.ageBracket === '60–79' || m.ageBracket === '80+'),
  );
  if (lowIncomeMembers.length > 0 && members.some((m) => m.grossTotalIncome > 1_800_000)) {
    tips.push({
      id: 'family-bracket-arbitrage',
      title: 'Lower-Bracket Family Allocation Opportunity',
      estimatedBenefit: Math.round(
        Math.min(400_000, 1_200_000 - lowIncomeMembers[0].grossTotalIncome) * 0.25,
      ),
      targetProfileName: lowIncomeMembers[0].name,
      detail: `${lowIncomeMembers[0].name} sits below the ₹12L New Regime zero-tax zone while another member is in a higher slab. Consider routing fresh investments/gifts (subject to clubbing rules) or HUF rental/dividend corpus.`,
    });
  }

  // Tip 3: Senior parent Sec 80TTB / 80D health insurance tip
  const seniorMembers = members.filter((m) => m.ageBracket === '60–79' || m.ageBracket === '80+');
  if (seniorMembers.length > 0) {
    tips.push({
      id: 'family-senior-80d',
      title: 'Senior Citizen Medical & 80TTB Benefit',
      estimatedBenefit: 15_000,
      targetProfileName: seniorMembers.map((m) => m.name).join(', '),
      detail: 'Verify senior FD/savings interest uses ₹50,000 Sec 80TTB (Old) and health insurance/preventive checkup up to ₹50,000 u/s 80D for parents.',
    });
  }

  // Tip 4: HUF presence tip
  if (!profiles.some((p) => p.entityType === 'huf') && totalGrossIncome > 3_000_000) {
    tips.push({
      id: 'family-huf-create',
      title: 'Evaluate Creating a Separate HUF Entity',
      estimatedBenefit: 60_000,
      targetProfileName: 'Household',
      detail: 'With combined family income above ₹30L, a separate HUF PAN unlocks an independent basic exemption, ₹1.5L 80C, ₹25K–₹50K 80D, and ₹1.25L 112A exemption for ancestral/gifted corpus.',
    });
  }

  return {
    members,
    totalGrossIncome,
    totalNewTax,
    totalOldTax,
    totalRecommendedTax,
    totalFamilySavings,
    totalTaxesPaid,
    totalNetPayable,
    totalDtaaCredit,
    combinedEffectiveRate,
    tips,
  };
}

export function buildWhatIfScenario(
  name: string,
  comparison: TaxComparisonResult,
): WhatIfScenario {
  const win =
    comparison.recommendedRegime === 'old' ? comparison.oldRegime : comparison.newRegime;
  return {
    id: `scen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Saved Scenario',
    savedAt: new Date().toISOString(),
    recommendedRegime: comparison.recommendedRegime,
    newTaxLiability: comparison.newRegime.totalTaxLiability,
    oldTaxLiability: comparison.oldRegime.totalTaxLiability,
    bestTaxLiability: win.totalTaxLiability,
    effectiveTaxRate: win.effectiveTaxRate,
    grossTotalIncome: win.grossTotalIncome,
    totalDeductionsOld: comparison.oldRegime.totalChapter6ADeductions,
    netTaxPayable: win.netTaxPayable,
  };
}
