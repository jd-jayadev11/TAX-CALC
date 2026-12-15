import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTaxes } from './taxEngine';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import { formatINR, formatINRCompact, numberToIndianWords } from '../utils/formatters';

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

test('All 3 Demo Personas compute cleanly with valid ITR forms and consistent breakeven analysis', () => {
  for (const persona of DEMO_PERSONAS) {
    const res = calculateTaxes(persona.state);
    assert.ok(Number.isFinite(res.newRegime.totalTaxLiability));
    assert.ok(Number.isFinite(res.oldRegime.totalTaxLiability));
    assert.ok(res.itr.reasons.length > 0);
  }
  const salariedRes = calculateTaxes(DEMO_PERSONAS[0].state);
  assert.equal(salariedRes.newRegime.totalTaxLiability, 0);
  const techRes = calculateTaxes(DEMO_PERSONAS[1].state);
  assert.equal(techRes.itr.form, 'ITR-2');
  assert.equal(techRes.recommendedRegime, 'old');
  assert.ok(
    techRes.oldRegime.effectiveTaxRate < techRes.newRegime.effectiveTaxRate,
    'Winning Old Regime must have a lower effective tax rate than New Regime',
  );
  const freelancerRes = calculateTaxes(DEMO_PERSONAS[2].state);
  assert.equal(freelancerRes.itr.form, 'ITR-3');
});
