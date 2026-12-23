import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTaxes } from './taxEngine';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import {
  getLegacySalariedZero,
  getLegacyTechEquity28,
  getLegacyFreelancerFno45,
  getLegacyConsultant44ada24,
} from './legacyTestFixtures';
import { formatINR, formatINRCompact, numberToIndianWords } from '../utils/formatters';
import { buildDraftItrJson } from '../exporters/itrExporter';

test('Indian number formatting and words work accurately', () => {
  assert.equal(formatINR(12_75_000), '₹12,75,000');
  assert.equal(formatINR(1_05_25_500), '₹1,05,25,500');
  assert.equal(formatINRCompact(18_50_000), '₹18.5L');
  assert.equal(formatINRCompact(2_50_00_000), '₹2.5Cr');
  assert.equal(numberToIndianWords(18_50_000), 'EIGHTEEN LAKH FIFTY THOUSAND');
  assert.equal(numberToIndianWords(1_00_00_000), 'ONE CRORE');
});

test('₹12.75L Salaried Resident pays ₹0 tax in New Regime (₹75K Std Ded + Sec 156/87A)', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 12_75_000;
  const res = calculateTaxes(state);

  assert.equal(res.newRegime.standardDeduction, 75_000);
  assert.equal(res.newRegime.normalTaxableIncome, 12_00_000);
  assert.equal(res.newRegime.normalSlabTax, 60_000);
  assert.equal(res.newRegime.rebate87A, 60_000);
  assert.equal(res.newRegime.totalTaxLiability, 0);
  assert.equal(res.recommendedRegime, 'new');
  assert.equal(res.itr.form, 'ITR-1 (Sahaj)');
});

test('New Regime 87A Marginal Relief caps Normal Slab Tax at excess over ₹12L', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 12_85_000; // - 75k std ded = 12,10,000 taxable
  const res = calculateTaxes(state);

  assert.equal(res.newRegime.normalTaxableIncome, 12_10_000);
  // Raw slab tax = 60,000 + 15% of 10,000 = 61,500. Excess over 12L = 10,000.
  assert.equal(res.newRegime.normalSlabTax, 61_500);
  assert.equal(res.newRegime.marginalRelief87A, 51_500);
  assert.equal(res.newRegime.taxAfterRebate, 10_000);
  assert.equal(res.newRegime.healthEducationCess, 400);
  assert.equal(res.newRegime.totalTaxLiability, 10_400);
});

test('New Regime 87A does NOT rebate special-rate Capital Gains, Crypto, or Lottery', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 10_75_000; // Normal taxable = 10,00,000 -> normal tax 40,000 rebated to 0
  state.capitalGains.stcg111A = 1_00_000; // 20% = 20,000 (NOT rebated)
  state.capitalGains.cryptoSaleValue = 2_00_000;
  state.capitalGains.cryptoAcquisitionCost = 1_00_000; // 30% of 1L = 30,000 (NOT rebated)
  const res = calculateTaxes(state);

  assert.equal(res.newRegime.normalTaxableIncome, 10_00_000);
  assert.equal(res.newRegime.rebate87A, 40_000);
  assert.equal(res.newRegime.specialBreakdown.stcg111ATax, 20_000);
  assert.equal(res.newRegime.specialBreakdown.cryptoTax, 30_000);
  assert.equal(res.newRegime.taxAfterRebate, 50_000);
  assert.equal(res.newRegime.totalTaxLiability, 52_000); // 50,000 + 4% cess
});

test('NRI receives ZERO 87A rebate and ZERO unexhausted Basic Exemption shift', () => {
  const state = createEmptyTaxState();
  state.profile.residentialStatus = 'nri';
  state.employers[0].basicDa = 8_75_000; // Normal taxable = 8L -> New slab tax = 20,000
  state.capitalGains.stcg111A = 1_00_000;
  const res = calculateTaxes(state);

  assert.equal(res.newRegime.rebate87A, 0);
  assert.equal(res.newRegime.specialBreakdown.totalBelShiftApplied, 0);
  assert.equal(res.newRegime.taxAfterRebate, 40_000); // 20k normal + 20k 111A
  assert.equal(res.itr.form, 'ITR-2');
});

test('Unexhausted Basic Exemption shifts to 111A/112/112A for Residents but NEVER to Crypto/Lottery', () => {
  const state = createEmptyTaxState();
  state.otherSources.savingsInterest = 1_00_000; // Normal taxable = 1L (BEL in New = 4L -> 3L shortfall)
  state.capitalGains.stcg111A = 2_00_000; // Absorbs 2L shortfall -> 0 tax
  state.capitalGains.ltcg112A = 3_00_000; // 1.25L exempt -> 1.75L above exempt -> 1L remaining shortfall -> 75k taxable @ 12.5% = 9,375
  state.capitalGains.cryptoSaleValue = 1_00_000;
  state.capitalGains.cryptoAcquisitionCost = 0; // Flat 30% = 30,000 (NO BEL shift)
  state.otherSources.lotteryAndGaming = 50_000; // Flat 30% = 15,000 (NO BEL shift)

  const res = calculateTaxes(state);
  assert.equal(res.newRegime.specialBreakdown.belShiftAppliedTo111A, 2_00_000);
  assert.equal(res.newRegime.specialBreakdown.belShiftAppliedTo112A, 1_00_000);
  assert.equal(res.newRegime.specialBreakdown.stcg111ATax, 0);
  assert.equal(res.newRegime.specialBreakdown.ltcg112ATax, 9_375);
  assert.equal(res.newRegime.specialBreakdown.cryptoTax, 30_000);
  assert.equal(res.newRegime.specialBreakdown.lotteryTax, 15_000);
});

test('Real Estate LTCG grandfathering (pre-23 July 2024, Resident) picks lower of 12.5% vs 20% indexed', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 15_00_000; // Exhausts BEL
  state.capitalGains.realEstate = {
    saleConsideration: 90_00_000,
    purchaseCost: 40_00_000, // Unindexed gain = 50L -> @12.5% = 6,25,000
    acquiredBeforeJuly23_2024: true,
    indexedCost: 70_00_000, // Indexed gain = 20L -> @20% = 4,00,000 (LOWER!)
  };

  const res = calculateTaxes(state);
  const comp = res.newRegime.specialBreakdown.realEstateComparison;
  assert.equal(comp.chosenMethod, '20-indexed');
  assert.equal(comp.taxAt12_5WithoutIndexation, 6_25_000);
  assert.equal(comp.taxAt20WithIndexation, 4_00_000);
  assert.equal(comp.taxSavedByGrandfathering, 2_25_000);
  assert.equal(res.newRegime.specialBreakdown.realEstateLtcgTax, 4_00_000);
});

test('HRA 3-rule statutory minimum applies ONLY in Old Regime', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 10_00_000;
  state.employers[0].hraReceived = 4_00_000;
  state.hra = { ...state.hra, enabled: true, annualRentPaid: 3_60_000, isMetro: true };
  // Rule 1: 4,00,000; Rule 2: 3,60,000 - 1,00,000 = 2,60,000; Rule 3: 50% of 10L = 5,00,000 -> min = 2,60,000

  const res = calculateTaxes(state);
  assert.equal(res.hraBreakdown.exemptAmount, 2_60_000);
  assert.equal(res.oldRegime.salaryExemptions, 2_60_000);
  assert.equal(res.newRegime.salaryExemptions, 0);
});

test('House Property Self-Occupied & Let-Out loss rules differ between Old and New Regimes', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 20_00_000;
  state.properties = [
    {
      id: 'p1',
      label: 'Self',
      type: 'self-occupied',
      grossAnnualRent: 0,
      municipalTaxes: 0,
      homeLoanInterest: 2_50_000, // Capped at 2L in Old, 0 in New
    },
    {
      id: 'p2',
      label: 'Let-out',
      type: 'let-out',
      grossAnnualRent: 2_00_000,
      municipalTaxes: 0, // NAV 2L, 30% std = 60k -> 1.4L - 2.4L int = -1,00,000
      homeLoanInterest: 2_40_000,
    },
  ];
  const res = calculateTaxes(state);
  // New Regime: Self-occupied = 0, Let-out = -1,00,000 -> inter-head set-off = 0, carry forward = 1,00,000
  assert.equal(res.newRegime.housePropertyNet, 0);
  assert.equal(res.newRegime.losses.housePropertyLossCarryForward, 1_00_000);

  // Old Regime: Self-occupied = -2,00,000, Let-out = -1,00,000 -> raw = -3,00,000 -> inter-head capped at 2,00,000, CF = 1,00,000
  assert.equal(res.oldRegime.housePropertyNet, -2_00_000);
  assert.equal(res.oldRegime.losses.housePropertyLossAdjusted, 2_00_000);
  assert.equal(res.oldRegime.losses.housePropertyLossCarryForward, 1_00_000);
});

test('F&O loss cannot offset Salary, and Intraday loss is strictly isolated for 4-year carry forward', () => {
  const state = createEmptyTaxState();
  state.employers[0].basicDa = 15_00_000;
  state.otherSources.fdRdBondInterest = 1_00_000;
  state.business.fnoNetPnl = -2_50_000;
  state.business.intradayNetPnl = -80_000;

  const res = calculateTaxes(state);
  // F&O loss of 2.5L offsets FD interest of 1L, CANNOT offset Salary -> 1.5L carried forward
  assert.equal(res.newRegime.otherSourcesNormalNet, 0);
  assert.equal(res.newRegime.losses.fnoLossAdjusted, 1_00_000);
  assert.equal(res.newRegime.losses.fnoLossCarryForward, 1_50_000);
  assert.equal(res.newRegime.losses.intradaySpeculativeLossCarryForward, 80_000);
  assert.equal(res.newRegime.normalTaxableIncome, 14_25_000); // 15L - 75k std ded
  assert.equal(res.itr.form, 'ITR-3');
});

test('Surcharge 15% cap on Special Capital Gains & Dividends + Surcharge Marginal Relief at ₹50L/₹2Cr/₹5Cr', () => {
  // Marginal relief test just above ₹50L
  const mrState = createEmptyTaxState();
  mrState.employers[0].basicDa = 51_75_000; // Normal taxable = 51,00,000
  const mrRes = calculateTaxes(mrState);
  assert.equal(mrRes.newRegime.normalTaxableIncome, 51_00_000);
  assert.equal(mrRes.newRegime.surchargeRateNormal, 10);
  assert.ok(mrRes.newRegime.surchargeMarginalRelief > 0, 'Should grant surcharge marginal relief at ₹51L');

  // Above ₹5Cr test: New Regime caps surcharge at 25%, Old Regime at 37%, Special CG capped at 15%
  const hniState = createEmptyTaxState();
  hniState.employers[0].basicDa = 6_00_75_000; // > 5Cr normal
  hniState.capitalGains.ltcg112A = 1_01_25_000; // 1Cr taxable LTCG
  const hniRes = calculateTaxes(hniState);
  assert.equal(hniRes.newRegime.surchargeRateNormal, 25);
  assert.equal(hniRes.newRegime.surchargeRateCapped, 15);
  assert.equal(hniRes.oldRegime.surchargeRateNormal, 37);
  assert.equal(hniRes.oldRegime.surchargeRateCapped, 15);
});

test('All 4 Demo Personas compute cleanly with valid ITR forms and consistent breakeven analysis', () => {
  assert.equal(DEMO_PERSONAS.length, 4);
  for (const persona of DEMO_PERSONAS) {
    const res = calculateTaxes(persona.state);
    assert.ok(Number.isFinite(res.newRegime.totalTaxLiability));
    assert.ok(Number.isFinite(res.oldRegime.totalTaxLiability));
    assert.ok(res.itr.reasons.length > 0);
  }
  assert.equal(calculateTaxes(DEMO_PERSONAS[0].state).itr.form, 'ITR-1 (Sahaj)');
  assert.equal(calculateTaxes(DEMO_PERSONAS[1].state).itr.form, 'ITR-2');
  assert.equal(calculateTaxes(DEMO_PERSONAS[2].state).itr.form, 'ITR-3');
  assert.equal(calculateTaxes(DEMO_PERSONAS[3].state).itr.form, 'ITR-4 (Sugam)');

  const salariedRes = calculateTaxes(getLegacySalariedZero().state);
  assert.equal(salariedRes.newRegime.totalTaxLiability, 0);
  const techRes = calculateTaxes(getLegacyTechEquity28().state);
  assert.equal(techRes.itr.form, 'ITR-2');
  assert.equal(techRes.recommendedRegime, 'old');
  assert.ok(
    techRes.oldRegime.effectiveTaxRate < techRes.newRegime.effectiveTaxRate,
    'Winning Old Regime must have a lower effective tax rate than New Regime',
  );
  const freelancerRes = calculateTaxes(getLegacyFreelancerFno45().state);
  assert.equal(freelancerRes.itr.form, 'ITR-3');
  const consultantRes = calculateTaxes(getLegacyConsultant44ada24().state);
  assert.equal(consultantRes.itr.form, 'ITR-4 (Sugam)');
  assert.equal(consultantRes.newRegime.totalTaxLiability, 0);
});

test('v3.4.0 ITR-4/ITR-3 eligibility respects min winning taxable income, turnover caps, Schedule FA & CFL', () => {
  // Pure 44AD <= ₹50L recommends ITR-4 (Sugam)
  const adState = createEmptyTaxState();
  adState.business.digitalReceipts44AD = 40_00_000; // 6% = 2.4L
  const adRes = calculateTaxes(adState);
  assert.equal(adRes.itr.form, 'ITR-4 (Sugam)');

  // 44ADA > ₹75L upgrades to ITR-3
  const capState = createEmptyTaxState();
  capState.business.grossReceipts44ADA = 80_00_000;
  const capRes = calculateTaxes(capState);
  assert.equal(capRes.itr.form, 'ITR-3');
  assert.ok(capRes.itr.reasons.some((r) => r.includes('₹75 Lakh')));

  // 44AD > ₹3Cr upgrades to ITR-3
  const adCapState = createEmptyTaxState();
  adCapState.business.digitalReceipts44AD = 3_10_00_000;
  const adCapRes = calculateTaxes(adCapState);
  assert.equal(adCapRes.itr.form, 'ITR-3');
  assert.ok(adCapRes.itr.reasons.some((r) => r.includes('₹3 Crore')));

  // Salaried + Schedule FA upgrades ITR-1 to ITR-2
  const faState = createEmptyTaxState();
  faState.employers[0].basicDa = 12_00_000;
  faState.foreignAssets = [
    {
      id: 'fa-1',
      country: 'United States',
      custodian: 'Morgan Stanley',
      assetType: 'rsu',
      description: 'US Tech RSUs',
      acquisitionDate: '2025-05-01',
      peakBalanceInr: 18_00_000,
      closingBalanceInr: 15_00_000,
      grossProceedsInr: 0,
    },
  ];
  const faRes = calculateTaxes(faState);
  assert.equal(faRes.itr.form, 'ITR-2');
  assert.ok(faRes.itr.reasons.some((r) => r.includes('Schedule FA')));

  // Salaried + unadjusted CFL loss upgrades ITR-1 to ITR-2
  const cflState = createEmptyTaxState();
  cflState.employers[0].basicDa = 12_00_000;
  cflState.cflLedger = [
    {
      id: 'cfl-1',
      assessmentYear: 'AY 2025-26',
      head: 'stcl',
      originalLoss: 1_20_000,
      setOffPreviously: 20_000,
    },
  ];
  const cflRes = calculateTaxes(cflState);
  assert.equal(cflRes.itr.form, 'ITR-2');
  assert.ok(cflRes.itr.reasons.some((r) => r.includes('Schedule CFL')));

  // Winning/min taxable income <= ₹50L qualifies even when losing regime exceeds ₹50L
  const minCapState = createEmptyTaxState();
  minCapState.employers[0].basicDa = 46_00_000;
  minCapState.employers[0].hraReceived = 10_00_000;
  minCapState.hra = { ...minCapState.hra, enabled: true, annualRentPaid: 10_00_000, isMetro: true };
  minCapState.deductions.sec123_80C = 1_50_000;
  const minCapRes = calculateTaxes(minCapState);
  assert.ok(minCapRes.oldRegime.totalTaxableIncome <= 50_00_000);
  assert.ok(minCapRes.newRegime.totalTaxableIncome > 50_00_000);
  assert.equal(minCapRes.itr.form, 'ITR-1 (Sahaj)');
});

test('buildDraftItrJson emits exact ITR1, ITR2, ITR3, and ITR4 root envelopes with statutory schedules', () => {
  // ITR1
  const itr1State = getLegacySalariedZero().state;
  const itr1Json = buildDraftItrJson(itr1State, calculateTaxes(itr1State), 'Salaried') as {
    ITR: Record<string, Record<string, unknown>>;
  };
  assert.ok(itr1Json.ITR.ITR1);
  assert.equal(itr1Json.ITR.ITR2, undefined);

  // ITR2 with ScheduleFA + ScheduleFSI + ScheduleTR1 + ScheduleAL
  const itr2State = structuredClone(getLegacyTechEquity28().state);
  itr2State.foreignAssets = [
    {
      id: 'fa-1',
      country: 'US',
      custodian: 'Fidelity',
      assetType: 'rsu',
      description: 'RSUs',
      acquisitionDate: '2025-04-01',
      peakBalanceInr: 12_00_000,
      closingBalanceInr: 10_00_000,
      grossProceedsInr: 0,
    },
  ];
  itr2State.foreignIncome = [
    {
      id: 'fi-1',
      country: 'US',
      head: 'dividend',
      grossIncomeInr: 1_00_000,
      foreignTaxPaidInr: 25_000,
      dtaaArticle: 'Art 10',
    },
  ];
  itr2State.scheduleAL = {
    immovablePropertyCost: 1_50_00_000,
    jewelleryBullion: 5_00_000,
    vehiclesYachtsAircraft: 10_00_000,
    bankDepositsAndCash: 20_00_000,
    sharesAndSecurities: 40_00_000,
    insurancePolicies: 5_00_000,
    loansAndAdvancesGiven: 0,
    totalLiabilities: 30_00_000,
  };
  const itr2Json = buildDraftItrJson(itr2State, calculateTaxes(itr2State), 'Tech') as {
    ITR: Record<string, Record<string, unknown>>;
  };
  assert.ok(itr2Json.ITR.ITR2);
  assert.ok(itr2Json.ITR.ITR2.ScheduleFA);
  assert.ok(itr2Json.ITR.ITR2.ScheduleFSI);
  assert.ok(itr2Json.ITR.ITR2.ScheduleTR1);
  assert.ok(itr2Json.ITR.ITR2.ScheduleAL);
  assert.ok(itr2Json.ITR.ITR2.ScheduleVDA);
  assert.ok(itr2Json.ITR.ITR2.ScheduleCFL);
  const tti2 = itr2Json.ITR.ITR2['PartB-TTI'] as { TaxPayableOnTI: { Section90Relief: number } };
  assert.ok(tti2.TaxPayableOnTI.Section90Relief > 0);

  // ITR3 with PARTA_PL & ITR3ScheduleBP
  const itr3State = getLegacyFreelancerFno45().state;
  const itr3Json = buildDraftItrJson(itr3State, calculateTaxes(itr3State), 'Freelancer') as {
    ITR: Record<string, Record<string, unknown>>;
  };
  assert.ok(itr3Json.ITR.ITR3);
  assert.ok(itr3Json.ITR.ITR3.PARTA_PL);
  assert.ok(itr3Json.ITR.ITR3.ITR3ScheduleBP);
  assert.ok(itr3Json.ITR.ITR3.ScheduleVDA);
  const cg3 = itr3Json.ITR.ITR3.ScheduleCGFor23 as {
    LongTermCapGain23: { RealEstateSaleConsideration: number; RealEstatePurchaseCost: number };
  };
  assert.equal(cg3.LongTermCapGain23.RealEstateSaleConsideration, 85_00_000);
  assert.equal(cg3.LongTermCapGain23.RealEstatePurchaseCost, 45_00_000);

  // ITR4 with ScheduleBPForITR4
  const itr4State = getLegacyConsultant44ada24().state;
  const itr4Json = buildDraftItrJson(itr4State, calculateTaxes(itr4State), 'Consultant') as {
    ITR: Record<string, Record<string, unknown>>;
  };
  assert.ok(itr4Json.ITR.ITR4);
  const bp4 = itr4Json.ITR.ITR4.ScheduleBPForITR4 as {
    PersumptiveInc44ADA: { GrsReceipt: number; TotPersumptiveInc44ADA: number };
    NetProfitFromBusiness: number;
  };
  assert.equal(bp4.PersumptiveInc44ADA.GrsReceipt, 24_00_000);
  assert.equal(bp4.PersumptiveInc44ADA.TotPersumptiveInc44ADA, 12_00_000);
  assert.equal(bp4.NetProfitFromBusiness, 12_00_000);
});

