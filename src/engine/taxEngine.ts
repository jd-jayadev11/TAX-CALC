import {
  AgeBracket,
  BreakevenAnalysis,
  DeductionItemResult,
  HeadBadges,
  HraExemptionBreakdown,
  ITRRecommendation,
  RealEstateTaxComparison,
  RegimeResult,
  ResidentialStatus,
  SlabRow,
  SpecialRateBreakdown,
  TaxComparisonResult,
  TaxInputState,
} from './types';

function roundTo10(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value) / 10) * 10;
}

function clampNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function computeHraBreakdown(state: TaxInputState): HraExemptionBreakdown {
  if (state.profile.entityType === 'huf') {
    return {
      actualHraReceived: 0,
      rentMinusTenPercentBasic: 0,
      metroPercentOfBasic: 0,
      exemptAmount: 0,
      totalBasicDa: 0,
    };
  }
  const totalBasicDa = state.employers.reduce((sum, e) => sum + clampNonNegative(e.basicDa), 0);
  const actualHraReceived = state.employers.reduce((sum, e) => sum + clampNonNegative(e.hraReceived), 0);
  const rentPaid = clampNonNegative(state.hra.annualRentPaid);

  const rentMinusTenPercentBasic = Math.max(0, Math.round(rentPaid - 0.1 * totalBasicDa));
  const metroPercentOfBasic = Math.round((state.hra.isMetro ? 0.5 : 0.4) * totalBasicDa);

  const exemptAmount =
    state.hra.enabled && actualHraReceived > 0 && rentPaid > 0
      ? Math.max(0, Math.min(actualHraReceived, rentMinusTenPercentBasic, metroPercentOfBasic))
      : 0;

  return {
    actualHraReceived,
    rentMinusTenPercentBasic,
    metroPercentOfBasic,
    exemptAmount,
    totalBasicDa,
  };
}

export function getBasicExemptionLimit(
  regime: 'new' | 'old',
  residentialStatus: ResidentialStatus,
  ageBracket: AgeBracket,
): number {
  if (regime === 'new') return 4_00_000;
  if (residentialStatus === 'nri') return 2_50_000;
  if (ageBracket === '80plus') return 5_00_000;
  if (ageBracket === '60to79') return 3_00_000;
  return 2_50_000;
}

interface SlabDef {
  from: number;
  to: number;
  rate: number;
  label: string;
}

function getSlabs(
  regime: 'new' | 'old',
  residentialStatus: ResidentialStatus,
  ageBracket: AgeBracket,
): SlabDef[] {
  if (regime === 'new') {
    return [
      { from: 0, to: 4_00_000, rate: 0, label: '₹0 – ₹4L' },
      { from: 4_00_000, to: 8_00_000, rate: 0.05, label: '₹4L – ₹8L' },
      { from: 8_00_000, to: 12_00_000, rate: 0.1, label: '₹8L – ₹12L' },
      { from: 12_00_000, to: 16_00_000, rate: 0.15, label: '₹12L – ₹16L' },
      { from: 16_00_000, to: 20_00_000, rate: 0.2, label: '₹16L – ₹20L' },
      { from: 20_00_000, to: 24_00_000, rate: 0.25, label: '₹20L – ₹24L' },
      { from: 24_00_000, to: Infinity, rate: 0.3, label: 'Above ₹24L' },
    ];
  }

  const bel = getBasicExemptionLimit('old', residentialStatus, ageBracket);
  if (bel === 5_00_000) {
    return [
      { from: 0, to: 5_00_000, rate: 0, label: '₹0 – ₹5L' },
      { from: 5_00_000, to: 10_00_000, rate: 0.2, label: '₹5L – ₹10L' },
      { from: 10_00_000, to: Infinity, rate: 0.3, label: 'Above ₹10L' },
    ];
  }
  if (bel === 3_00_000) {
    return [
      { from: 0, to: 3_00_000, rate: 0, label: '₹0 – ₹3L' },
      { from: 3_00_000, to: 5_00_000, rate: 0.05, label: '₹3L – ₹5L' },
      { from: 5_00_000, to: 10_00_000, rate: 0.2, label: '₹5L – ₹10L' },
      { from: 10_00_000, to: Infinity, rate: 0.3, label: 'Above ₹10L' },
    ];
  }
  return [
    { from: 0, to: 2_50_000, rate: 0, label: '₹0 – ₹2.5L' },
    { from: 2_50_000, to: 5_00_000, rate: 0.05, label: '₹2.5L – ₹5L' },
    { from: 5_00_000, to: 10_00_000, rate: 0.2, label: '₹5L – ₹10L' },
    { from: 10_00_000, to: Infinity, rate: 0.3, label: 'Above ₹10L' },
  ];
}

export function computeSlabTax(
  normalIncome: number,
  regime: 'new' | 'old',
  residentialStatus: ResidentialStatus,
  ageBracket: AgeBracket,
): { rows: SlabRow[]; total: number } {
  const slabs = getSlabs(regime, residentialStatus, ageBracket);
  const income = clampNonNegative(normalIncome);
  let total = 0;

  const rows: SlabRow[] = slabs.map((slab) => {
    const taxableInSlab = Math.max(0, Math.min(income, slab.to) - slab.from);
    const taxAmount = Math.round(taxableInSlab * slab.rate);
    total += taxAmount;
    return {
      rangeLabel: slab.label,
      ratePercent: Math.round(slab.rate * 100),
      taxableInSlab,
      taxAmount,
    };
  });

  return { rows, total };
}

interface SurchargeCalcInput {
  regime: 'new' | 'old';
  totalTaxableIncome: number;
  normalTaxableIncome: number;
  dividendIncome: number;
  specialCgIncome111A_112A_112: number;
  normalSlabTaxAfterRebate: number;
  specialCgTax111A_112A_112: number;
  cryptoAndLotteryTax: number;
  residentialStatus: ResidentialStatus;
  ageBracket: AgeBracket;
}

interface SurchargeCalcOutput {
  surchargeRateNormal: number;
  surchargeRateCapped: number;
  surchargeBeforeRelief: number;
  surchargeMarginalRelief: number;
  surcharge: number;
}

function getBaseSurchargeRate(income: number, regime: 'new' | 'old'): number {
  if (income <= 50_00_000) return 0;
  if (income <= 1_00_00_000) return 0.1;
  if (income <= 2_00_00_000) return 0.15;
  if (income <= 5_00_00_000) return 0.25;
  return regime === 'new' ? 0.25 : 0.37;
}

function computeRawSurcharge(
  regime: 'new' | 'old',
  totalIncome: number,
  normalIncome: number,
  dividendIncome: number,
  specialCgIncome: number,
  normalTax: number,
  specialCgTax: number,
  cryptoLotteryTax: number,
): {
  rateNormal: number;
  rateCapped: number;
  surcharge: number;
} {
  if (totalIncome <= 50_00_000) {
    return { rateNormal: 0, rateCapped: 0, surcharge: 0 };
  }

  // Capped-surcharge income bucket (max 15%): 111A, 112A, 112 CG + Dividend income
  const cappedDividendIncome = Math.min(clampNonNegative(dividendIncome), clampNonNegative(normalIncome));
  const totalCappedIncome = clampNonNegative(specialCgIncome) + cappedDividendIncome;
  const nonCappedIncome = Math.max(0, totalIncome - totalCappedIncome);

  let rateNormal: number;
  let rateCapped: number;

  if (totalIncome <= 1_00_00_000) {
    rateNormal = 0.1;
    rateCapped = 0.1;
  } else if (totalIncome <= 2_00_00_000) {
    rateNormal = 0.15;
    rateCapped = 0.15;
  } else {
    // Above 2 Crore: statutory proviso applies!
    // If non-capped income alone <= 2Cr, surcharge on non-capped is capped at 15% too!
    if (nonCappedIncome <= 2_00_00_000) {
      rateNormal = 0.15;
      rateCapped = 0.15;
    } else if (nonCappedIncome <= 5_00_00_000) {
      rateNormal = 0.25;
      rateCapped = 0.15;
    } else {
      rateNormal = regime === 'new' ? 0.25 : 0.37;
      rateCapped = 0.15;
    }
  }

  // Approximate dividend tax portion within normal tax proportionally for the 15% cap
  const dividendTaxPortion =
    normalIncome > 0 && cappedDividendIncome > 0
      ? normalTax * (cappedDividendIncome / normalIncome)
      : 0;
  const nonDividendNormalTax = Math.max(0, normalTax - dividendTaxPortion);

  const surchargeOnNonCapped = (nonDividendNormalTax + cryptoLotteryTax) * rateNormal;
  const surchargeOnCapped = (specialCgTax + dividendTaxPortion) * rateCapped;

  return {
    rateNormal,
    rateCapped,
    surcharge: Math.round(surchargeOnNonCapped + surchargeOnCapped),
  };
}

function computeSurchargeWithMarginalRelief(input: SurchargeCalcInput): SurchargeCalcOutput {
  const {
    regime,
    totalTaxableIncome,
    normalTaxableIncome,
    dividendIncome,
    specialCgIncome111A_112A_112,
    normalSlabTaxAfterRebate,
    specialCgTax111A_112A_112,
    cryptoAndLotteryTax,
    residentialStatus,
    ageBracket,
  } = input;

  const totalTax = normalSlabTaxAfterRebate + specialCgTax111A_112A_112 + cryptoAndLotteryTax;
  if (totalTaxableIncome <= 50_00_000 || totalTax <= 0) {
    return {
      surchargeRateNormal: 0,
      surchargeRateCapped: 0,
      surchargeBeforeRelief: 0,
      surchargeMarginalRelief: 0,
      surcharge: 0,
    };
  }

  const raw = computeRawSurcharge(
    regime,
    totalTaxableIncome,
    normalTaxableIncome,
    dividendIncome,
    specialCgIncome111A_112A_112,
    normalSlabTaxAfterRebate,
    specialCgTax111A_112A_112,
    cryptoAndLotteryTax,
  );

  // Determine the relevant surcharge threshold just below totalTaxableIncome
  const thresholds = [5_00_00_000, 2_00_00_000, 1_00_00_000, 50_00_000];
  const threshold = thresholds.find((t) => totalTaxableIncome > t) ?? 50_00_000;

  // Compute tax + surcharge if income were reduced to exactly `threshold`
  // Reduction is taken from highest-rate marginal income first (normal income, then crypto/lottery, then CG)
  const excessOverThreshold = totalTaxableIncome - threshold;
  let remainingReduction = excessOverThreshold;

  const reducedNormalIncome = Math.max(0, normalTaxableIncome - remainingReduction);
  const normalRemoved = normalTaxableIncome - reducedNormalIncome;
  remainingReduction -= normalRemoved;

  // Reduce special CG / crypto-lottery proportionally if normal income wasn't enough
  const otherSpecialTotal = Math.max(0, totalTaxableIncome - normalTaxableIncome);
  const specialScale =
    remainingReduction > 0 && otherSpecialTotal > 0
      ? Math.max(0, (otherSpecialTotal - remainingReduction) / otherSpecialTotal)
      : 1;

  const taxAtThresholdNormal = computeSlabTax(
    reducedNormalIncome,
    regime,
    residentialStatus,
    ageBracket,
  ).total;
  const taxAtThresholdSpecialCg = Math.round(specialCgTax111A_112A_112 * specialScale);
  const taxAtThresholdCryptoLottery = Math.round(cryptoAndLotteryTax * specialScale);
  const totalTaxAtThreshold =
    taxAtThresholdNormal + taxAtThresholdSpecialCg + taxAtThresholdCryptoLottery;

  const surchargeAtThreshold = computeRawSurcharge(
    regime,
    threshold,
    reducedNormalIncome,
    Math.min(dividendIncome, reducedNormalIncome),
    Math.round(specialCgIncome111A_112A_112 * specialScale),
    taxAtThresholdNormal,
    taxAtThresholdSpecialCg,
    taxAtThresholdCryptoLottery,
  ).surcharge;

  const maxAllowedTaxPlusSurcharge = totalTaxAtThreshold + surchargeAtThreshold + excessOverThreshold;
  const actualTaxPlusSurcharge = totalTax + raw.surcharge;

  let marginalRelief = 0;
  let finalSurcharge = raw.surcharge;

  if (actualTaxPlusSurcharge > maxAllowedTaxPlusSurcharge) {
    marginalRelief = Math.min(raw.surcharge, Math.round(actualTaxPlusSurcharge - maxAllowedTaxPlusSurcharge));
    finalSurcharge = Math.max(0, raw.surcharge - marginalRelief);
  }

  return {
    surchargeRateNormal: Math.round(raw.rateNormal * 100),
    surchargeRateCapped: Math.round(raw.rateCapped * 100),
    surchargeBeforeRelief: raw.surcharge,
    surchargeMarginalRelief: marginalRelief,
    surcharge: finalSurcharge,
  };
}

function computeRegime(
  state: TaxInputState,
  regime: 'new' | 'old',
  hraBreakdown: HraExemptionBreakdown,
  extraOldChapter6ADeduction = 0,
): RegimeResult {
  const isHuf = state.profile.entityType === 'huf';
  const residentialStatus = state.profile.residentialStatus;
  // HUF always uses standard <60 Old Regime basic exemption (₹2,50,000) and cannot earn Salary
  const ageBracket: AgeBracket = isHuf ? 'under60' : state.profile.ageBracket;
  const isResident = residentialStatus === 'resident';
  const basicExemptionLimit = getBasicExemptionLimit(regime, residentialStatus, ageBracket);

  // =========================================================
  // HEAD 1: SALARY (Disabled for HUF Entities)
  // =========================================================
  const totalBasicDa = isHuf
    ? 0
    : state.employers.reduce((s, e) => s + clampNonNegative(e.basicDa), 0);
  const totalHraReceived = isHuf
    ? 0
    : state.employers.reduce((s, e) => s + clampNonNegative(e.hraReceived), 0);
  const totalLtaExemptClaimed = isHuf
    ? 0
    : state.employers.reduce(
        (s, e) => s + Math.min(clampNonNegative(e.ltaExempt), clampNonNegative(e.ltaReceived)),
        0,
      );
  const totalEmployerNps = isHuf
    ? 0
    : state.employers.reduce((s, e) => s + clampNonNegative(e.employerNps), 0);
  const totalProfessionalTaxClaimed = isHuf
    ? 0
    : state.employers.reduce((s, e) => s + clampNonNegative(e.professionalTax), 0);

  const grossSalary = isHuf
    ? 0
    : state.employers.reduce(
        (sum, e) =>
          sum +
          clampNonNegative(e.basicDa) +
          clampNonNegative(e.hraReceived) +
          clampNonNegative(e.ltaReceived) +
          clampNonNegative(e.specialAllowances) +
          clampNonNegative(e.perquisites) +
          clampNonNegative(e.profitsInLieu) +
          clampNonNegative(e.employerNps),
        0,
      );

  const hraExempt = regime === 'old' ? hraBreakdown.exemptAmount : 0;
  const ltaExempt = regime === 'old' ? totalLtaExemptClaimed : 0;
  const salaryExemptions = hraExempt + ltaExempt;

  const salaryAfterExemptions = Math.max(0, grossSalary - salaryExemptions);
  const standardDeductionCap = regime === 'new' ? 75_000 : 50_000;
  const standardDeduction = Math.min(standardDeductionCap, salaryAfterExemptions);
  const professionalTaxDeduction =
    regime === 'old' ? Math.min(5_000, totalProfessionalTaxClaimed, Math.max(0, salaryAfterExemptions - standardDeduction)) : 0;

  const netSalary = Math.max(0, salaryAfterExemptions - standardDeduction - professionalTaxDeduction);

  // =========================================================
  // HEAD 2: HOUSE PROPERTY
  // =========================================================
  let selfOccupiedInterestSum = 0;
  let selfOccupiedCount = 0;
  let letOutNetSum = 0;

  for (const prop of state.properties) {
    if (prop.type === 'self-occupied') {
      selfOccupiedCount += 1;
      // Up to 2 self-occupied properties eligible at ₹0 NAV
      if (selfOccupiedCount <= 2) {
        selfOccupiedInterestSum += clampNonNegative(prop.homeLoanInterest);
      }
    } else {
      const nav = Math.max(
        0,
        clampNonNegative(prop.grossAnnualRent) - clampNonNegative(prop.municipalTaxes),
      );
      const stdMaint = Math.round(nav * 0.3);
      const propNet = nav - stdMaint - clampNonNegative(prop.homeLoanInterest);
      letOutNetSum += propNet;
    }
  }

  const selfOccupiedNet =
    regime === 'old' ? -Math.min(2_00_000, selfOccupiedInterestSum) : 0;

  const housePropertyRaw = selfOccupiedNet + letOutNetSum;
  let housePropertyNet = 0;
  let housePropertyLossAdjusted = 0;
  let housePropertyLossCarryForward = 0;

  if (housePropertyRaw >= 0) {
    housePropertyNet = housePropertyRaw;
  } else {
    const absLoss = -housePropertyRaw;
    if (regime === 'new') {
      // Zero inter-head set-off in New Regime
      housePropertyNet = 0;
      housePropertyLossAdjusted = 0;
      housePropertyLossCarryForward = absLoss;
    } else {
      housePropertyLossAdjusted = Math.min(2_00_000, absLoss);
      housePropertyLossCarryForward = Math.max(0, absLoss - housePropertyLossAdjusted);
      housePropertyNet = -housePropertyLossAdjusted;
    }
  }

  // =========================================================
  // HEAD 3: BUSINESS, PROFESSION & F&O
  // =========================================================
  const pct44ADA = Math.max(50, Math.min(100, state.business.profitPercent44ADA || 50));
  const business44ADA = Math.round(clampNonNegative(state.business.grossReceipts44ADA) * (pct44ADA / 100));
  const business44AD = Math.round(
    clampNonNegative(state.business.digitalReceipts44AD) * 0.06 +
      clampNonNegative(state.business.cashReceipts44AD) * 0.08,
  );
  const businessFnoNet =
    (Number.isFinite(state.business.fnoNetPnl) ? state.business.fnoNetPnl : 0) -
    clampNonNegative(state.business.fnoExpenses);
  const rawIntraday = Number.isFinite(state.business.intradayNetPnl)
    ? state.business.intradayNetPnl
    : 0;
  const businessIntradayNet = Math.max(0, rawIntraday);
  const intradaySpeculativeLossCarryForward = rawIntraday < 0 ? -rawIntraday : 0;
  const businessRegularNet = Number.isFinite(state.business.regularBooksNetProfit)
    ? state.business.regularBooksNetProfit
    : 0;

  // Non-speculative business net before inter-head
  const nonSpecBusinessRaw = business44ADA + business44AD + businessFnoNet + businessRegularNet;

  // =========================================================
  // HEAD 4: CAPITAL GAINS (Intra-head Loss Set-Off First)
  // =========================================================
  const cg = state.capitalGains;
  let remDebtStcg = clampNonNegative(cg.debtAndOtherStcg);
  let rem111A = clampNonNegative(cg.stcg111A);
  let remOther112 = clampNonNegative(cg.otherLtcg112);

  const reSale = clampNonNegative(cg.realEstate.saleConsideration);
  const rePurchase = clampNonNegative(cg.realEstate.purchaseCost);
  const reIndexedCost = clampNonNegative(cg.realEstate.indexedCost);
  const reUnindexedGainRaw = Math.max(0, reSale - rePurchase);
  const reIndexedGainRaw = Math.max(0, reSale - reIndexedCost);
  let remRealEstate = reUnindexedGainRaw;

  let rem112A = clampNonNegative(cg.ltcg112A);
  const cryptoTaxable = Math.max(
    0,
    clampNonNegative(cg.cryptoSaleValue) - clampNonNegative(cg.cryptoAcquisitionCost),
  );

  // Optional Unrealized Tax-Loss Harvesting Simulator
  const simStcl = cg.harvesting?.applySimulatedLoss
    ? clampNonNegative(cg.harvesting.simulatedStcl)
    : 0;
  const simLtcl = cg.harvesting?.applySimulatedLoss
    ? clampNonNegative(cg.harvesting.simulatedLtcl)
    : 0;

  // LTCL offsets ONLY LTCG (112 non-equity first, then real estate, then 112A)
  let remLtcl = clampNonNegative(cg.ltcl) + simLtcl;
  let ltclAdjusted = 0;

  const ltclOnOther112 = Math.min(remLtcl, remOther112);
  remOther112 -= ltclOnOther112;
  remLtcl -= ltclOnOther112;
  ltclAdjusted += ltclOnOther112;

  const ltclOnRe = Math.min(remLtcl, remRealEstate);
  remRealEstate -= ltclOnRe;
  remLtcl -= ltclOnRe;
  ltclAdjusted += ltclOnRe;

  const ltclOn112A = Math.min(remLtcl, rem112A);
  rem112A -= ltclOn112A;
  remLtcl -= ltclOn112A;
  ltclAdjusted += ltclOn112A;

  const ltclCarryForward = remLtcl;
  const simulatedLtclApplied = Math.min(simLtcl, Math.max(0, ltclAdjusted - clampNonNegative(cg.ltcl)));

  // STCL statutory priority: 20% STCG (111A) first, then slab STCG, then 12.5% LTCG (other 112, real estate, 112A)
  let remStcl = clampNonNegative(cg.stcl) + simStcl;
  let stclAdjusted = 0;

  const stclOn111A = Math.min(remStcl, rem111A);
  rem111A -= stclOn111A;
  remStcl -= stclOn111A;
  stclAdjusted += stclOn111A;

  const stclOnDebt = Math.min(remStcl, remDebtStcg);
  remDebtStcg -= stclOnDebt;
  remStcl -= stclOnDebt;
  stclAdjusted += stclOnDebt;

  const stclOnOther112 = Math.min(remStcl, remOther112);
  remOther112 -= stclOnOther112;
  remStcl -= stclOnOther112;
  stclAdjusted += stclOnOther112;

  const stclOnRe = Math.min(remStcl, remRealEstate);
  remRealEstate -= stclOnRe;
  remStcl -= stclOnRe;
  stclAdjusted += stclOnRe;

  const stclOn112A = Math.min(remStcl, rem112A);
  rem112A -= stclOn112A;
  remStcl -= stclOn112A;
  stclAdjusted += stclOn112A;

  const stclCarryForward = remStcl;
  const simulatedStclApplied = Math.min(simStcl, Math.max(0, stclAdjusted - clampNonNegative(cg.stcl)));

  // =========================================================
  // HEAD 5: OTHER SOURCES
  // =========================================================
  const os = state.otherSources;
  const famPensionRaw = clampNonNegative(os.familyPension);
  const familyPensionDeduction =
    famPensionRaw > 0
      ? Math.round(Math.min(famPensionRaw / 3, regime === 'new' ? 25_000 : 15_000))
      : 0;
  const familyPensionNet = Math.max(0, famPensionRaw - familyPensionDeduction);

  const otherSourcesNormalNet =
    clampNonNegative(os.savingsInterest) +
    clampNonNegative(os.fdRdBondInterest) +
    clampNonNegative(os.itRefundInterest ?? 0) +
    clampNonNegative(os.dividends) +
    familyPensionNet +
    clampNonNegative(os.taxableGifts);
  const lotteryIncome = clampNonNegative(os.lotteryAndGaming);

  // =========================================================
  // INTER-HEAD NON-SPECULATIVE BUSINESS / F&O LOSS SET-OFF
  // Statutory Rule (Sec 71(2A)): Business/F&O loss CANNOT offset Salary, Crypto, or Lottery!
  // =========================================================
  let businessTotalNet = 0;
  let fnoLossAdjusted = 0;
  let fnoLossCarryForward = 0;

  let adjHousePropertyNet = housePropertyNet;
  let adjOtherSourcesNormal = otherSourcesNormalNet;
  let adjDebtStcg = remDebtStcg;
  let adj111A = rem111A;
  let adjOther112 = remOther112;
  let adjRealEstate = remRealEstate;
  let adj112A = rem112A;

  if (nonSpecBusinessRaw >= 0) {
    businessTotalNet = nonSpecBusinessRaw + businessIntradayNet;
    if (businessFnoNet < 0) {
      fnoLossAdjusted = -businessFnoNet;
    }
  } else {
    // Non-speculative business net loss
    let remBizLoss = -nonSpecBusinessRaw;
    let absorbedIntraAndInter = 0;

    // 1. Offset positive intraday (speculative) profit
    const onIntraday = Math.min(remBizLoss, businessIntradayNet);
    const remIntraday = businessIntradayNet - onIntraday;
    remBizLoss -= onIntraday;
    absorbedIntraAndInter += onIntraday;

    // 2. Offset positive House Property income
    if (adjHousePropertyNet > 0 && remBizLoss > 0) {
      const onHp = Math.min(remBizLoss, adjHousePropertyNet);
      adjHousePropertyNet -= onHp;
      remBizLoss -= onHp;
      absorbedIntraAndInter += onHp;
    }

    // 3. Offset normal Other Sources
    if (adjOtherSourcesNormal > 0 && remBizLoss > 0) {
      const onOs = Math.min(remBizLoss, adjOtherSourcesNormal);
      adjOtherSourcesNormal -= onOs;
      remBizLoss -= onOs;
      absorbedIntraAndInter += onOs;
    }

    // 4. Offset Debt MF / Non-equity STCG (slab)
    if (adjDebtStcg > 0 && remBizLoss > 0) {
      const onDebt = Math.min(remBizLoss, adjDebtStcg);
      adjDebtStcg -= onDebt;
      remBizLoss -= onDebt;
      absorbedIntraAndInter += onDebt;
    }

    // 5. Offset Special Capital Gains (highest rate first: 111A -> other 112 -> real estate -> 112A)
    if (adj111A > 0 && remBizLoss > 0) {
      const on111A = Math.min(remBizLoss, adj111A);
      adj111A -= on111A;
      remBizLoss -= on111A;
      absorbedIntraAndInter += on111A;
    }
    if (adjOther112 > 0 && remBizLoss > 0) {
      const on112 = Math.min(remBizLoss, adjOther112);
      adjOther112 -= on112;
      remBizLoss -= on112;
      absorbedIntraAndInter += on112;
    }
    if (adjRealEstate > 0 && remBizLoss > 0) {
      const onRe = Math.min(remBizLoss, adjRealEstate);
      adjRealEstate -= onRe;
      remBizLoss -= onRe;
      absorbedIntraAndInter += onRe;
    }
    if (adj112A > 0 && remBizLoss > 0) {
      const on112A = Math.min(remBizLoss, adj112A);
      adj112A -= on112A;
      remBizLoss -= on112A;
      absorbedIntraAndInter += on112A;
    }

    businessTotalNet = remIntraday; // Any remaining intraday profit if biz loss was smaller
    // Track how much of business/F&O loss was adjusted intra-head + inter-head
    const intraBusinessPositive =
      business44ADA + business44AD + Math.max(0, businessRegularNet);
    const totalLossOrigin =
      (businessFnoNet < 0 ? -businessFnoNet : 0) +
      (businessRegularNet < 0 ? -businessRegularNet : 0);
    fnoLossAdjusted = Math.min(totalLossOrigin, intraBusinessPositive + absorbedIntraAndInter);
    fnoLossCarryForward = remBizLoss;
  }

  // Normal income pool before Chapter VI-A
  // Note: adjHousePropertyNet can be negative in Old Regime (up to -₹2L), which offsets Salary/Normal income.
  const normalIncomeBeforeChapter6A = Math.max(
    0,
    netSalary + adjHousePropertyNet + businessTotalNet + adjDebtStcg + adjOtherSourcesNormal,
  );

  // If Old Regime HP loss exceeded normal income, allow remaining HP loss to offset special CG
  let excessHpLoss = Math.max(
    0,
    -(netSalary + adjHousePropertyNet + businessTotalNet + adjDebtStcg + adjOtherSourcesNormal),
  );
  if (excessHpLoss > 0) {
    const hpOn111A = Math.min(excessHpLoss, adj111A);
    adj111A -= hpOn111A;
    excessHpLoss -= hpOn111A;

    const hpOn112 = Math.min(excessHpLoss, adjOther112);
    adjOther112 -= hpOn112;
    excessHpLoss -= hpOn112;

    const hpOnRe = Math.min(excessHpLoss, adjRealEstate);
    adjRealEstate -= hpOnRe;
    excessHpLoss -= hpOnRe;

    const hpOn112A = Math.min(excessHpLoss, adj112A);
    adj112A -= hpOn112A;
    excessHpLoss -= hpOn112A;

    if (excessHpLoss > 0) {
      housePropertyLossCarryForward += excessHpLoss;
      housePropertyLossAdjusted = Math.max(0, housePropertyLossAdjusted - excessHpLoss);
    }
  }

  // =========================================================
  // CAPITAL GAINS EXEMPTIONS — BOTH NEW & OLD REGIMES
  // SEC 82 (54), SEC 85 (54EC), SEC 86 (54F)
  // =========================================================
  const realEstateGainBeforeExemptions = adjRealEstate;
  const nonHouseLtcgBeforeExemptions = adjOther112 + adj112A;

  const ex = cg.exemptions;
  let sec82_54Applied = 0;
  let sec85_54ECApplied = 0;
  let sec86_54FApplied = 0;

  // 1. Sec 82 (54): Residential House LTCG reinvested in Residential House (₹10 Cr cap)
  if (ex?.sec82_54?.applyToComputation && adjRealEstate > 0) {
    sec82_54Applied = Math.min(
      adjRealEstate,
      clampNonNegative(ex.sec82_54.plannedInvestment),
      10_00_00_000,
    );
    adjRealEstate = Math.max(0, adjRealEstate - sec82_54Applied);
  }

  // 2. Sec 85 (54EC): Remaining Land/Building LTCG invested in Specified 5-Yr Bonds (₹50L cap)
  if (ex?.sec85_54EC?.applyToComputation && adjRealEstate > 0) {
    sec85_54ECApplied = Math.min(
      adjRealEstate,
      clampNonNegative(ex.sec85_54EC.plannedBondInvestment),
      50_00_000,
    );
    adjRealEstate = Math.max(0, adjRealEstate - sec85_54ECApplied);
  }

  // 3. Sec 86 (54F): Shares / MF / Gold / Plot LTCG reinvested in Residential House (₹10 Cr cap)
  if (
    ex?.sec86_54F?.applyToComputation &&
    ex.sec86_54F.ownsAtMostOneHouse &&
    nonHouseLtcgBeforeExemptions > 0
  ) {
    const netSale = clampNonNegative(ex.sec86_54F.netSaleConsideration);
    if (netSale > 0) {
      const eligibleInv = Math.min(
        clampNonNegative(ex.sec86_54F.plannedInvestment),
        netSale,
        10_00_00_000,
      );
      sec86_54FApplied = Math.min(
        nonHouseLtcgBeforeExemptions,
        Math.round(nonHouseLtcgBeforeExemptions * (eligibleInv / netSale)),
      );
      // Apply against non-equity 112 LTCG first (no ₹1.25L exemption), then 112A Equity LTCG
      const onOther112 = Math.min(sec86_54FApplied, adjOther112);
      adjOther112 = Math.max(0, adjOther112 - onOther112);
      const on112A = Math.min(sec86_54FApplied - onOther112, adj112A);
      adj112A = Math.max(0, adj112A - on112A);
    }
  }

  const totalExemptionsApplied = sec82_54Applied + sec85_54ECApplied + sec86_54FApplied;
  const ltcg112ARemainingTaxFreeHeadroom = Math.max(0, 1_25_000 - adj112A);

  const capitalGainsSpecialIncome = adj111A + adj112A + adjRealEstate + adjOther112 + cryptoTaxable;
  const capitalGainsTotalNet = adjDebtStcg + capitalGainsSpecialIncome;
  const otherSourcesTotalNet = adjOtherSourcesNormal + lotteryIncome;

  const grossTotalIncome =
    normalIncomeBeforeChapter6A + capitalGainsSpecialIncome + lotteryIncome;

  // =========================================================
  // CHAPTER VI-A DEDUCTIONS (IT ACT 2025 + 1961 EQUIVALENTS)
  // =========================================================
  const ded = state.deductions;
  const deductionItems: DeductionItemResult[] = [];

  // 1. Employer NPS 80CCD(2) - BOTH REGIMES
  const npsPct = regime === 'new' ? 0.14 : ded.isGovtEmployeeForNps ? 0.14 : 0.1;
  const npsCap = Math.round(totalBasicDa * npsPct);
  const npsAllowed = Math.min(totalEmployerNps, npsCap);
  deductionItems.push({
    code: 'SEC 124 (80CCD(2))',
    label: `Employer NPS (${Math.round(npsPct * 100)}% of Basic+DA)`,
    claimed: totalEmployerNps,
    allowed: npsAllowed,
    cap: npsCap,
    regimeScope: 'both',
  });

  // 2. Agnipath 80CCH - BOTH REGIMES
  const agnipathAllowed = clampNonNegative(ded.agnipath80CCH);
  deductionItems.push({
    code: 'SEC 125 (80CCH)',
    label: 'Agnipath Corpus Fund',
    claimed: agnipathAllowed,
    allowed: agnipathAllowed,
    cap: null,
    regimeScope: 'both',
  });

  // OLD REGIME ONLY DEDUCTIONS
  const isOld = regime === 'old';

  // 3. Sec 123 (80C)
  const c80Claimed = clampNonNegative(ded.sec123_80C);
  deductionItems.push({
    code: 'SEC 123 (80C)',
    label: 'EPF, PPF, ELSS, LIC, Tuition',
    claimed: c80Claimed,
    allowed: isOld ? Math.min(1_50_000, c80Claimed) : 0,
    cap: 1_50_000,
    regimeScope: 'old-only',
  });

  // 4. Self NPS 80CCD(1B)
  const nps1bClaimed = clampNonNegative(ded.selfNps80CCD1B);
  deductionItems.push({
    code: 'SEC 124 (80CCD(1B))',
    label: 'Additional Self NPS Contribution',
    claimed: nps1bClaimed,
    allowed: isOld ? Math.min(50_000, nps1bClaimed) : 0,
    cap: 50_000,
    regimeScope: 'old-only',
  });

  // 5. Health Insurance 80D
  const self80DCap = ageBracket === 'under60' ? 25_000 : 50_000;
  const parents80DCap = ded.healthParentsAreSenior ? 50_000 : 25_000;
  const selfHealthClaimed =
    clampNonNegative(ded.healthSelfFamily) + Math.min(5_000, clampNonNegative(ded.healthSelfPreventive));
  const parentsHealthClaimed = clampNonNegative(ded.healthParents);
  const total80DClaimed = selfHealthClaimed + parentsHealthClaimed;
  const total80DAllowed = isOld
    ? Math.min(self80DCap, selfHealthClaimed) + Math.min(parents80DCap, parentsHealthClaimed)
    : 0;
  deductionItems.push({
    code: 'SEC 126 (80D)',
    label: 'Health Insurance (Self + Parents)',
    claimed: total80DClaimed,
    allowed: total80DAllowed,
    cap: self80DCap + parents80DCap,
    regimeScope: 'old-only',
  });

  // 6. Savings / Deposit Interest 80TTA or 80TTB (auto-derived from Other Sources)
  const isResidentSenior = isResident && ageBracket !== 'under60';
  const interest80TTClaimed = isResidentSenior
    ? clampNonNegative(os.savingsInterest) + clampNonNegative(os.fdRdBondInterest)
    : clampNonNegative(os.savingsInterest);
  const interest80TTCap = isResidentSenior ? 50_000 : 10_000;
  const interest80TTAllowed = isOld ? Math.min(interest80TTCap, interest80TTClaimed) : 0;
  deductionItems.push({
    code: isResidentSenior ? 'SEC 137 (80TTB)' : 'SEC 137 (80TTA)',
    label: isResidentSenior ? 'Senior Deposit Interest' : 'Savings Bank Interest',
    claimed: interest80TTClaimed,
    allowed: interest80TTAllowed,
    cap: interest80TTCap,
    regimeScope: 'old-only',
  });

  // 7. Education Loan Interest 80E
  const eduClaimed = clampNonNegative(ded.educationLoan80E);
  deductionItems.push({
    code: 'SEC 129 (80E)',
    label: 'Education Loan Interest',
    claimed: eduClaimed,
    allowed: isOld ? eduClaimed : 0,
    cap: null,
    regimeScope: 'old-only',
  });

  // 8. Extra Home/EV Loan Interest 80EEA / 80EEB
  const eeaClaimed = clampNonNegative(ded.homeLoanExtra80EEA_EEB);
  deductionItems.push({
    code: 'SEC 130 (80EEA/EEB)',
    label: 'Affordable Home / EV Loan Interest',
    claimed: eeaClaimed,
    allowed: isOld ? Math.min(1_50_000, eeaClaimed) : 0,
    cap: 1_50_000,
    regimeScope: 'old-only',
  });

  // 9. Disability 80U / 80DD
  const disabilityClaimed = clampNonNegative(ded.disability80U_80DD);
  deductionItems.push({
    code: 'SEC 127 (80U/80DD)',
    label: 'Disability Deduction',
    claimed: disabilityClaimed,
    allowed: isOld ? Math.min(1_25_000, disabilityClaimed) : 0,
    cap: 1_25_000,
    regimeScope: 'old-only',
  });

  // 10. Rent without HRA 80GG
  const ggClaimed = clampNonNegative(ded.rentWithoutHra80GG);
  const ggEligible = isOld && totalHraReceived === 0;
  const ggCap = Math.min(60_000, Math.round(normalIncomeBeforeChapter6A * 0.25));
  deductionItems.push({
    code: 'SEC 135 (80GG)',
    label: 'Rent Paid (No HRA Received)',
    claimed: ggClaimed,
    allowed: ggEligible ? Math.min(ggCap, ggClaimed) : 0,
    cap: 60_000,
    regimeScope: 'old-only',
  });

  // 11. Donations 80G (100% + 50% buckets)
  const g100 = clampNonNegative(ded.donations80G_100);
  const g50 = clampNonNegative(ded.donations80G_50);
  const gTotalClaimed = g100 + g50;
  const gAllowed = isOld ? g100 + Math.round(g50 * 0.5) : 0;
  deductionItems.push({
    code: 'SEC 133 (80G)',
    label: 'Charitable Donations (100% & 50%)',
    claimed: gTotalClaimed,
    allowed: gAllowed,
    cap: null,
    regimeScope: 'old-only',
  });

  const rawChapter6ASum =
    deductionItems.reduce((sum, item) => sum + item.allowed, 0) +
    (isOld ? clampNonNegative(extraOldChapter6ADeduction) : 0);

  // Chapter VI-A deductions cannot exceed normal income (cannot reduce special-rate CG/Crypto/Lottery)
  const totalChapter6ADeductions = Math.min(normalIncomeBeforeChapter6A, rawChapter6ASum);

  const rawNormalTaxable = Math.max(0, normalIncomeBeforeChapter6A - totalChapter6ADeductions);
  const specialTaxableIncomeRaw = capitalGainsSpecialIncome + lotteryIncome;

  // Section 288A Rounding to nearest ₹10
  const normalTaxableIncome = roundTo10(rawNormalTaxable);
  const specialTaxableIncome = roundTo10(specialTaxableIncomeRaw);
  const totalTaxableIncome = roundTo10(rawNormalTaxable + specialTaxableIncomeRaw);

  // =========================================================
  // NORMAL SLAB TAX
  // =========================================================
  const slabCalc = computeSlabTax(normalTaxableIncome, regime, residentialStatus, ageBracket);
  const normalSlabTax = slabCalc.total;

  // =========================================================
  // UNEXHAUSTED BASIC EXEMPTION SHIFT (RESIDENTS ONLY)
  // Applied against 111A (20%), then 112 (12.5%), then 112A above ₹1.25L (12.5%)
  // NEVER applied against Crypto (115BBH) or Lottery (115BB/BBJ)
  // =========================================================
  let remainingBelShortfall =
    isResident && normalTaxableIncome < basicExemptionLimit
      ? basicExemptionLimit - normalTaxableIncome
      : 0;

  // 1. Shift to STCG 111A (20%)
  const belShiftAppliedTo111A = Math.min(remainingBelShortfall, adj111A);
  remainingBelShortfall -= belShiftAppliedTo111A;
  const stcg111ATaxable = Math.max(0, adj111A - belShiftAppliedTo111A);
  const stcg111ATax = Math.round(stcg111ATaxable * 0.2);

  // 2. Shift to Other LTCG 112 (12.5%) & Real Estate LTCG
  const belShiftToOther112 = Math.min(remainingBelShortfall, adjOther112);
  remainingBelShortfall -= belShiftToOther112;
  const otherLtcg112Taxable = Math.max(0, adjOther112 - belShiftToOther112);
  const otherLtcg112Tax = Math.round(otherLtcg112Taxable * 0.125);

  const belShiftToRe = Math.min(remainingBelShortfall, adjRealEstate);
  remainingBelShortfall -= belShiftToRe;
  const realEstateLtcgTaxable = Math.max(0, adjRealEstate - belShiftToRe);
  const belShiftAppliedTo112 = belShiftToOther112 + belShiftToRe;

  // Real Estate Grandfathering Comparison (Acquired before 23 July 2024, Resident)
  const reGrandfatherEligible =
    isResident && cg.realEstate.acquiredBeforeJuly23_2024 && reSale > 0 && realEstateLtcgTaxable > 0;
  const taxAt12_5WithoutIndexation = Math.round(realEstateLtcgTaxable * 0.125);

  // Scale indexed gain proportionally if loss/BEL reduced unindexed gain
  const reScale = reUnindexedGainRaw > 0 ? realEstateLtcgTaxable / reUnindexedGainRaw : 0;
  const effectiveIndexedGain = Math.round(reIndexedGainRaw * reScale);
  const taxAt20WithIndexation = reGrandfatherEligible ? Math.round(effectiveIndexedGain * 0.2) : taxAt12_5WithoutIndexation;

  const useIndexedOption =
    reGrandfatherEligible && taxAt20WithIndexation < taxAt12_5WithoutIndexation;
  const realEstateLtcgTax = useIndexedOption
    ? taxAt20WithIndexation
    : taxAt12_5WithoutIndexation;

  const realEstateComparison: RealEstateTaxComparison = {
    unindexedGain: realEstateLtcgTaxable,
    indexedGain: effectiveIndexedGain,
    taxAt12_5WithoutIndexation,
    taxAt20WithIndexation: reGrandfatherEligible ? taxAt20WithIndexation : Math.round(reIndexedGainRaw * 0.2),
    grandfatheringApplicable: reGrandfatherEligible,
    chosenMethod: useIndexedOption ? '20-indexed' : '12.5-unindexed',
    effectiveTax: realEstateLtcgTax,
    taxSavedByGrandfathering: useIndexedOption
      ? taxAt12_5WithoutIndexation - taxAt20WithIndexation
      : 0,
  };

  // 3. Shift to LTCG 112A Equity (12.5% above ₹1,25,000 exemption)
  // Statutory CBDT order: Apply BEL shortfall against 112A gain exceeding ₹1,25,000 so ₹1.25L exemption isn't wasted
  const ltcg112AExemptionUsed = Math.min(1_25_000, adj112A);
  const ltcg112AAboveExempt = Math.max(0, adj112A - ltcg112AExemptionUsed);
  const belShiftAppliedTo112A = Math.min(remainingBelShortfall, ltcg112AAboveExempt);
  remainingBelShortfall -= belShiftAppliedTo112A;
  const ltcg112ATaxable = Math.max(0, ltcg112AAboveExempt - belShiftAppliedTo112A);
  const ltcg112ATax = Math.round(ltcg112ATaxable * 0.125);

  // 4. Crypto (115BBH) & Lottery (115BB / 115BBJ) - Flat 30%, ZERO BEL shift
  const cryptoTax = Math.round(cryptoTaxable * 0.3);
  const lotteryTax = Math.round(lotteryIncome * 0.3);

  const totalSpecialTax =
    stcg111ATax + ltcg112ATax + realEstateLtcgTax + otherLtcg112Tax + cryptoTax + lotteryTax;

  const specialBreakdown: SpecialRateBreakdown = {
    stcg111ATaxable,
    stcg111ATax,
    ltcg112ANetBeforeExemption: adj112A,
    ltcg112AExemptionUsed,
    ltcg112ATaxable,
    ltcg112ATax,
    realEstateLtcgTaxable,
    realEstateLtcgTax,
    realEstateComparison,
    otherLtcg112Taxable,
    otherLtcg112Tax,
    cryptoTaxable,
    cryptoTax,
    lotteryTaxable: lotteryIncome,
    lotteryTax,
    belShiftAppliedTo111A,
    belShiftAppliedTo112,
    belShiftAppliedTo112A,
    totalBelShiftApplied: belShiftAppliedTo111A + belShiftAppliedTo112 + belShiftAppliedTo112A,
    totalSpecialIncome: specialTaxableIncomeRaw,
    totalSpecialTax,
    exemptions: {
      realEstateGainBeforeExemptions,
      nonHouseLtcgBeforeExemptions,
      sec82_54Applied,
      sec85_54ECApplied,
      sec86_54FApplied,
      totalExemptionsApplied,
      ltcg112ARemainingTaxFreeHeadroom,
      simulatedStclApplied,
      simulatedLtclApplied,
    },
  };

  const taxBeforeRebate = normalSlabTax + totalSpecialTax;

  // =========================================================
  // SECTION 156 (87A) REBATE & MARGINAL RELIEF (RESIDENTS ONLY)
  // =========================================================
  let rebate87A = 0;
  let marginalRelief87A = 0;
  let normalTaxAfterRebate = normalSlabTax;
  let specialCgTaxAfterRebate =
    stcg111ATax + ltcg112ATax + realEstateLtcgTax + otherLtcg112Tax;

  if (isResident) {
    if (regime === 'new') {
      // New Regime (TY 2026-27): Rebate up to ₹60,000 if Normal Taxable Income <= ₹12,00,000
      // Applies to Normal Slab Tax ONLY (not special-rate CG, Crypto, or Lottery)
      if (normalTaxableIncome <= 12_00_000) {
        rebate87A = Math.min(normalSlabTax, 60_000);
        normalTaxAfterRebate = Math.max(0, normalSlabTax - rebate87A);
      } else {
        // Marginal relief: Normal Slab Tax cannot exceed (Normal Taxable Income - ₹12,00,000)
        const excessOver12L = normalTaxableIncome - 12_00_000;
        if (normalSlabTax > excessOver12L) {
          marginalRelief87A = normalSlabTax - excessOver12L;
          normalTaxAfterRebate = excessOver12L;
        }
      }
    } else {
      // Old Regime: Rebate up to ₹12,500 if Total Taxable Income <= ₹5,00,000
      // Eligible against Normal Slab Tax + 111A + 112 (excludes 112A Equity LTCG, Crypto, Lottery)
      if (totalTaxableIncome <= 5_00_000) {
        const eligibleTaxForOld87A =
          normalSlabTax + stcg111ATax + realEstateLtcgTax + otherLtcg112Tax;
        rebate87A = Math.min(12_500, eligibleTaxForOld87A);
        const rebateUsedOnNormal = Math.min(rebate87A, normalSlabTax);
        normalTaxAfterRebate = Math.max(0, normalSlabTax - rebateUsedOnNormal);
        const rebateRemainingForCg = rebate87A - rebateUsedOnNormal;
        specialCgTaxAfterRebate = Math.max(0, specialCgTaxAfterRebate - rebateRemainingForCg);
      }
    }
  }

  const taxAfterRebate = Math.max(0, taxBeforeRebate - rebate87A - marginalRelief87A);

  // =========================================================
  // SURCHARGE + 15% CAP + SURCHARGE MARGINAL RELIEF
  // =========================================================
  const surchargeResult = computeSurchargeWithMarginalRelief({
    regime,
    totalTaxableIncome,
    normalTaxableIncome,
    dividendIncome: clampNonNegative(os.dividends),
    specialCgIncome111A_112A_112: adj111A + adj112A + adjRealEstate + adjOther112,
    normalSlabTaxAfterRebate: normalTaxAfterRebate,
    specialCgTax111A_112A_112: specialCgTaxAfterRebate,
    cryptoAndLotteryTax: cryptoTax + lotteryTax,
    residentialStatus,
    ageBracket,
  });

  // =========================================================
  // 4% HEALTH & EDUCATION CESS + SECTION 288B ROUNDING
  // =========================================================
  const taxPlusSurcharge = taxAfterRebate + surchargeResult.surcharge;
  const healthEducationCess = Math.round(taxPlusSurcharge * 0.04);
  const totalTaxLiability = roundTo10(taxPlusSurcharge + healthEducationCess);

  const totalTaxesPaid =
    clampNonNegative(state.taxesPaid.tdsSalary) +
    clampNonNegative(state.taxesPaid.tdsOther) +
    clampNonNegative(state.taxesPaid.tcsCollected) +
    clampNonNegative(state.taxesPaid.advanceAndSelfAssessmentTax);

  const commonGrossIncome =
    grossSalary +
    Math.max(0, letOutNetSum) +
    businessTotalNet +
    capitalGainsTotalNet +
    (clampNonNegative(os.savingsInterest) +
      clampNonNegative(os.fdRdBondInterest) +
      clampNonNegative(os.itRefundInterest ?? 0) +
      clampNonNegative(os.dividends) +
      famPensionRaw +
      clampNonNegative(os.taxableGifts) +
      lotteryIncome);

  const netTaxPayable = roundTo10(totalTaxLiability - totalTaxesPaid);
  const effectiveTaxRate =
    commonGrossIncome > 0 ? (totalTaxLiability / commonGrossIncome) * 100 : 0;

  const totalAllDeductionsAndExemptions =
    salaryExemptions +
    standardDeduction +
    professionalTaxDeduction +
    familyPensionDeduction +
    totalChapter6ADeductions +
    (housePropertyLossAdjusted > 0 ? housePropertyLossAdjusted : 0);

  return {
    regime,
    basicExemptionLimit,
    grossSalary,
    salaryExemptions,
    standardDeduction,
    professionalTaxDeduction,
    netSalary,
    housePropertyNet: adjHousePropertyNet,
    housePropertyRaw,
    business44ADA,
    business44AD,
    businessFnoNet,
    businessIntradayNet,
    businessRegularNet,
    businessTotalNet,
    capitalGainsSlabIncome: adjDebtStcg,
    capitalGainsSpecialIncome,
    capitalGainsTotalNet,
    otherSourcesNormalNet: adjOtherSourcesNormal,
    familyPensionDeduction,
    lotteryIncome,
    otherSourcesTotalNet,
    grossTotalIncome,
    commonGrossIncome,
    deductionItems,
    totalChapter6ADeductions,
    totalAllDeductionsAndExemptions,
    normalTaxableIncome,
    specialTaxableIncome,
    totalTaxableIncome,
    slabBreakdown: slabCalc.rows,
    normalSlabTax,
    specialBreakdown,
    taxBeforeRebate,
    rebate87A,
    marginalRelief87A,
    taxAfterRebate,
    surchargeRateNormal: surchargeResult.surchargeRateNormal,
    surchargeRateCapped: surchargeResult.surchargeRateCapped,
    surchargeBeforeRelief: surchargeResult.surchargeBeforeRelief,
    surchargeMarginalRelief: surchargeResult.surchargeMarginalRelief,
    surcharge: surchargeResult.surcharge,
    healthEducationCess,
    totalTaxLiability,
    totalTaxesPaid,
    netTaxPayable,
    effectiveTaxRate,
    losses: {
      housePropertyLossAdjusted,
      housePropertyLossCarryForward,
      fnoLossAdjusted,
      fnoLossCarryForward,
      intradaySpeculativeLossCarryForward,
      stclAdjusted,
      stclCarryForward,
      ltclAdjusted,
      ltclCarryForward,
    },
  };
}

function computeBreakeven(
  state: TaxInputState,
  newRegime: RegimeResult,
  oldRegime: RegimeResult,
  hraBreakdown: HraExemptionBreakdown,
): BreakevenAnalysis {
  // Current Old-Regime-only benefits (HRA, LTA, PT, Old-only Ch VI-A, HP self-occupied/loss set-off)
  const oldOnlyChapter6A = oldRegime.deductionItems
    .filter((d) => d.regimeScope === 'old-only')
    .reduce((sum, d) => sum + d.allowed, 0);
  const currentOldOnlyDeductions =
    oldRegime.salaryExemptions +
    oldRegime.professionalTaxDeduction +
    oldOnlyChapter6A +
    oldRegime.losses.housePropertyLossAdjusted;

  if (newRegime.grossTotalIncome === 0 && oldRegime.grossTotalIncome === 0) {
    return {
      status: 'equal',
      currentOldOnlyDeductions: 0,
      additionalDeductionNeeded: 0,
      surplusDeductionAboveBreakeven: 0,
      breakevenTargetDeductions: 0,
      progressPercent: 0,
      summaryText: 'Enter income details to compute regime breakeven threshold.',
    };
  }

  if (oldRegime.totalTaxLiability === newRegime.totalTaxLiability) {
    return {
      status: 'equal',
      currentOldOnlyDeductions,
      additionalDeductionNeeded: 0,
      surplusDeductionAboveBreakeven: 0,
      breakevenTargetDeductions: currentOldOnlyDeductions,
      progressPercent: 100,
      summaryText:
        newRegime.totalTaxLiability === 0
          ? 'Both regimes yield ₹0 tax liability at your current income.'
          : 'Both regimes yield identical tax liability at current deductions.',
    };
  }

  // Case 1: New Regime is currently better (or equal) -> how much MORE Old-Regime deduction is needed?
  if (newRegime.totalTaxLiability < oldRegime.totalTaxLiability) {
    const maxPossibleExtra = oldRegime.normalTaxableIncome;
    if (maxPossibleExtra <= 0) {
      return {
        status: 'new-wins-unreachable',
        currentOldOnlyDeductions,
        additionalDeductionNeeded: 0,
        surplusDeductionAboveBreakeven: 0,
        breakevenTargetDeductions: currentOldOnlyDeductions,
        progressPercent: 0,
        summaryText:
          'New Regime wins unconditionally—even zeroing out normal income in Old Regime cannot match New Regime tax.',
      };
    }

    const bestPossibleOld = computeRegime(state, 'old', hraBreakdown, maxPossibleExtra);
    if (bestPossibleOld.totalTaxLiability >= newRegime.totalTaxLiability) {
      return {
        status: 'new-wins-unreachable',
        currentOldOnlyDeductions,
        additionalDeductionNeeded: 0,
        surplusDeductionAboveBreakeven: 0,
        breakevenTargetDeductions: currentOldOnlyDeductions + maxPossibleExtra,
        progressPercent: 100,
        summaryText:
          'New Regime cannot be beaten by Chapter VI-A deductions alone at this income structure.',
      };
    }

    // Binary search for minimal additional deduction where Old tax < New tax
    let low = 0;
    let high = maxPossibleExtra;
    while (high - low > 100) {
      const mid = Math.floor((low + high) / 2);
      const testOld = computeRegime(state, 'old', hraBreakdown, mid);
      if (testOld.totalTaxLiability < newRegime.totalTaxLiability) {
        high = mid;
      } else {
        low = mid;
      }
    }
    const additionalNeeded = Math.ceil(high / 100) * 100;
    const breakevenTarget = currentOldOnlyDeductions + additionalNeeded;
    const progressPercent =
      breakevenTarget > 0
        ? Math.min(99, Math.round((currentOldOnlyDeductions / breakevenTarget) * 100))
        : 0;

    return {
      status: 'new-wins-achievable',
      currentOldOnlyDeductions,
      additionalDeductionNeeded: additionalNeeded,
      surplusDeductionAboveBreakeven: 0,
      breakevenTargetDeductions: breakevenTarget,
      progressPercent,
      summaryText: `Need additional Old-Regime deductions to overtake New Regime.`,
    };
  }

  // Case 2: Old Regime already beats New Regime -> compute how much surplus deduction above breakeven
  // Test removing Old-only deductions gradually via a synthetic state with reduced Old Ch VI-A
  let low = 0;
  let high = currentOldOnlyDeductions;
  if (high > 0) {
    // Approximate surplus using marginal reduction on normal income (adding negative deduction via a copy)
    const oldStateNoExtra: TaxInputState = {
      ...state,
      hra: { ...state.hra, enabled: false },
      employers: state.employers.map((e) => ({ ...e, ltaExempt: 0, professionalTax: 0 })),
      properties: state.properties.map((p) =>
        p.type === 'self-occupied' ? { ...p, homeLoanInterest: 0 } : p,
      ),
      deductions: {
        ...state.deductions,
        sec123_80C: 0,
        selfNps80CCD1B: 0,
        healthSelfFamily: 0,
        healthSelfPreventive: 0,
        healthParents: 0,
        educationLoan80E: 0,
        homeLoanExtra80EEA_EEB: 0,
        disability80U_80DD: 0,
        rentWithoutHra80GG: 0,
        donations80G_100: 0,
        donations80G_50: 0,
      },
    };
    const zeroHra = computeHraBreakdown(oldStateNoExtra);
    const oldZeroDeductions = computeRegime(oldStateNoExtra, 'old', zeroHra, 0);
    if (oldZeroDeductions.totalTaxLiability <= newRegime.totalTaxLiability) {
      low = 0;
    } else {
      let lo = 0;
      let hi = currentOldOnlyDeductions;
      while (hi - lo > 100) {
        const mid = Math.floor((lo + hi) / 2);
        const testOld = computeRegime(oldStateNoExtra, 'old', zeroHra, mid);
        if (testOld.totalTaxLiability < newRegime.totalTaxLiability) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      low = Math.ceil(hi / 100) * 100;
    }
  }

  const surplus = Math.max(0, currentOldOnlyDeductions - low);
  return {
    status: 'old-already-wins',
    currentOldOnlyDeductions,
    additionalDeductionNeeded: 0,
    surplusDeductionAboveBreakeven: surplus,
    breakevenTargetDeductions: low,
    progressPercent: 100,
    summaryText: `Old Regime beats New Regime beyond the breakeven deduction threshold.`,
  };
}

export function determineITRForm(
  state: TaxInputState,
  newRegime: RegimeResult,
  oldRegime: RegimeResult,
): ITRRecommendation {
  const reasons: string[] = [];
  const biz = state.business;
  const cg = state.capitalGains;

  const hasFno = biz.fnoNetPnl !== 0 || biz.fnoExpenses > 0;
  const hasIntraday = biz.intradayNetPnl !== 0;
  const hasRegularBooks = biz.regularBooksNetProfit !== 0;
  const hasPresumptive =
    biz.grossReceipts44ADA > 0 || biz.digitalReceipts44AD > 0 || biz.cashReceipts44AD > 0;

  const hasCapitalGains =
    cg.stcg111A > 0 ||
    cg.ltcg112A > 0 ||
    cg.realEstate.saleConsideration > 0 ||
    cg.otherLtcg112 > 0 ||
    cg.debtAndOtherStcg > 0 ||
    cg.cryptoSaleValue > 0 ||
    cg.stcl > 0 ||
    cg.ltcl > 0;

  const hasOnlySmall112A =
    cg.ltcg112A > 0 &&
    cg.ltcg112A <= 1_25_000 &&
    cg.stcg111A === 0 &&
    cg.realEstate.saleConsideration === 0 &&
    cg.otherLtcg112 === 0 &&
    cg.debtAndOtherStcg === 0 &&
    cg.cryptoSaleValue === 0 &&
    cg.stcl === 0 &&
    cg.ltcl === 0;

  const totalIncomeForEligibility = Math.min(
    newRegime.totalTaxableIncome,
    oldRegime.totalTaxableIncome,
  );
  const isNri = state.profile.residentialStatus === 'nri';
  const isHuf = state.profile.entityType === 'huf';
  const propertyCount = state.properties.length;
  const hasLottery = state.otherSources.lotteryAndGaming > 0;
  const exceeds44ADACap = biz.grossReceipts44ADA > 75_00_000;
  const exceeds44ADCap = biz.digitalReceipts44AD + biz.cashReceipts44AD > 3_00_00_000;
  const hasForeignDisclosure =
    !isNri &&
    ((state.foreignAssets?.length ?? 0) > 0 || (state.foreignIncome?.length ?? 0) > 0);
  const hasUnadjustedCflLoss =
    state.cflLedger?.some((c) => c.originalLoss - c.setOffPreviously > 0) ?? false;

  // ITR-3: F&O, Intraday, Regular Business Books, or Presumptive + disqualifiers
  if (hasFno || hasIntraday || hasRegularBooks) {
    if (hasFno) reasons.push('Includes F&O (Non-Speculative Business) trading activity');
    if (hasIntraday) reasons.push('Includes Intraday Equity (Speculative Business) P&L');
    if (hasRegularBooks) reasons.push('Includes Regular Business / Profession books of accounts');
    if (hasCapitalGains) reasons.push('Also reports Capital Gains / Virtual Digital Assets');
    if (hasForeignDisclosure) reasons.push('Foreign assets / income requires Schedule FA / FSI');
    if (hasUnadjustedCflLoss) reasons.push('Brought-forward losses require Schedule CFL');
    return { form: 'ITR-3', reasons };
  }

  if (hasPresumptive) {
    const disqualifiesItr4 =
      isNri ||
      totalIncomeForEligibility > 50_00_000 ||
      exceeds44ADACap ||
      exceeds44ADCap ||
      propertyCount > 1 ||
      (hasCapitalGains && !hasOnlySmall112A) ||
      hasLottery ||
      hasForeignDisclosure ||
      hasUnadjustedCflLoss;

    if (disqualifiesItr4) {
      reasons.push('Presumptive business/profession income (44ADA / 44AD)');
      if (isNri) reasons.push('Non-Resident (NRI) status is ineligible for ITR-4');
      if (totalIncomeForEligibility > 50_00_000)
        reasons.push('Total taxable income exceeds ₹50 Lakh limit for ITR-4');
      if (exceeds44ADACap)
        reasons.push('Sec 44ADA gross receipts exceed ₹75 Lakh presumptive limit');
      if (exceeds44ADCap)
        reasons.push('Sec 44AD total turnover exceeds ₹3 Crore presumptive limit');
      if (propertyCount > 1) reasons.push('More than one House Property');
      if (hasCapitalGains && !hasOnlySmall112A)
        reasons.push('Capital Gains / VDA beyond ₹1.25L Sec 112A exemption');
      if (hasLottery) reasons.push('Lottery / Online Gaming special income');
      if (hasForeignDisclosure)
        reasons.push('Schedule FA / FSI foreign asset or income disclosure required');
      if (hasUnadjustedCflLoss)
        reasons.push('Brought-forward losses require Schedule CFL');
      return { form: 'ITR-3', reasons };
    }

    reasons.push('Presumptive income under Sec 44ADA / 44AD with total income ≤ ₹50 Lakh');
    if (hasOnlySmall112A) reasons.push('Equity LTCG u/s 112A ≤ ₹1.25 Lakh permitted in ITR-4');
    return { form: 'ITR-4 (Sugam)', reasons };
  }

  // ITR-2 vs ITR-1 (HUFs are never eligible for ITR-1 Sahaj)
  const disqualifiesItr1 =
    isHuf ||
    isNri ||
    totalIncomeForEligibility > 50_00_000 ||
    propertyCount > 1 ||
    (hasCapitalGains && !hasOnlySmall112A) ||
    hasLottery ||
    hasForeignDisclosure ||
    hasUnadjustedCflLoss;

  if (disqualifiesItr1) {
    if (isHuf) reasons.push('HUF entities are ineligible for ITR-1 and must file ITR-2 (when no business income)');
    if (isNri) reasons.push('Non-Resident (NRI) taxpayers must file ITR-2 (when no business income)');
    if (totalIncomeForEligibility > 50_00_000)
      reasons.push('Total taxable income exceeds ₹50 Lakh limit for ITR-1');
    if (propertyCount > 1) reasons.push('More than one House Property');
    if (hasCapitalGains && !hasOnlySmall112A)
      reasons.push('Capital Gains (STCG / LTCG / Real Estate / Crypto VDA)');
    if (hasLottery) reasons.push('Lottery / Online Gaming / Horse Race winnings');
    if (hasForeignDisclosure)
      reasons.push('Schedule FA / FSI foreign asset or income disclosure required');
    if (hasUnadjustedCflLoss)
      reasons.push('Brought-forward losses require Schedule CFL');
    return { form: 'ITR-2', reasons };
  }

  reasons.push('Resident individual with Salary, up to 1 House Property, and Other Sources ≤ ₹50 Lakh');
  if (hasOnlySmall112A) {
    reasons.push('Listed Equity LTCG u/s 112A ≤ ₹1.25 Lakh is eligible under ITR-1');
  }
  return { form: 'ITR-1 (Sahaj)', reasons };
}

export function calculateTaxes(
  state: TaxInputState,
  options?: { skipBreakeven?: boolean },
): TaxComparisonResult {
  const hraBreakdown = computeHraBreakdown(state);
  const newRegime = computeRegime(state, 'new', hraBreakdown, 0);
  const oldRegime = computeRegime(state, 'old', hraBreakdown, 0);

  let recommendedRegime: 'new' | 'old' | 'equal' = 'equal';
  let taxSavings = 0;

  if (newRegime.totalTaxLiability < oldRegime.totalTaxLiability) {
    recommendedRegime = 'new';
    taxSavings = oldRegime.totalTaxLiability - newRegime.totalTaxLiability;
  } else if (oldRegime.totalTaxLiability < newRegime.totalTaxLiability) {
    recommendedRegime = 'old';
    taxSavings = newRegime.totalTaxLiability - oldRegime.totalTaxLiability;
  }

  const breakeven: BreakevenAnalysis = options?.skipBreakeven
    ? {
        status: 'equal',
        currentOldOnlyDeductions: 0,
        additionalDeductionNeeded: 0,
        surplusDeductionAboveBreakeven: 0,
        breakevenTargetDeductions: 0,
        progressPercent: 0,
        summaryText: '',
      }
    : computeBreakeven(state, newRegime, oldRegime, hraBreakdown);
  const itr = determineITRForm(state, newRegime, oldRegime);

  const headBadges: HeadBadges = {
    salary: newRegime.grossSalary,
    houseProperty: oldRegime.housePropertyRaw,
    business:
      newRegime.business44ADA +
      newRegime.business44AD +
      newRegime.businessFnoNet +
      newRegime.businessIntradayNet +
      newRegime.businessRegularNet,
    capitalGains: newRegime.capitalGainsTotalNet,
    otherSources: newRegime.otherSourcesTotalNet,
    deductionsOld: oldRegime.totalChapter6ADeductions,
    taxesPaid: newRegime.totalTaxesPaid,
  };

  return {
    newRegime,
    oldRegime,
    recommendedRegime,
    taxSavings,
    hraBreakdown,
    breakeven,
    itr,
    headBadges,
  };
}
