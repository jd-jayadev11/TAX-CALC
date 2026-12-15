import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState } from './presets';
import { calculateTaxes } from './taxEngine';
import {
  computeExemptionPreview,
  computeLossHarvestingPreview,
  evaluateHraCompliance,
  generateSmartAdvisory,
  isValidPanFormat,
} from './advisoryEngine';

describe('Stage 3 — Capital Gains Exemption Studio (BOTH New & Old Regimes)', () => {
  it('Sec 86 (54F): enforces proportionate formula, ₹10 Cr cap, and house-ownership condition in BOTH regimes', () => {
    const state = createEmptyTaxState();
    state.employers[0].basicDa = 15_00_000;
    state.capitalGains.ltcg112A = 20_00_000; // ₹20L Equity LTCG
    state.capitalGains.exemptions.sec86_54F = {
      applyToComputation: true,
      netSaleConsideration: 50_00_000, // ₹50L net sale
      plannedInvestment: 25_00_000, // 50% reinvested => ₹10L exempt LTCG
      ownsAtMostOneHouse: true,
    };

    const withEx = calculateTaxes(state);
    assert.equal(withEx.newRegime.specialBreakdown.exemptions.sec86_54FApplied, 10_00_000);
    assert.equal(withEx.oldRegime.specialBreakdown.exemptions.sec86_54FApplied, 10_00_000);
    // Remaining 112A = ₹10L -> minus ₹1.25L annual exemption = ₹8.75L taxable @ 12.5%
    assert.equal(withEx.newRegime.specialBreakdown.ltcg112ATaxable, 8_75_000);
    assert.equal(withEx.oldRegime.specialBreakdown.ltcg112ATaxable, 8_75_000);

    // Baseline without Sec 86
    const baseState = structuredClone(state);
    baseState.capitalGains.exemptions.sec86_54F.applyToComputation = false;
    const withoutEx = calculateTaxes(baseState);
    assert.ok(
      withEx.newRegime.totalTaxLiability < withoutEx.newRegime.totalTaxLiability,
      'Sec 86 (54F) must reduce New Regime tax',
    );
    assert.ok(
      withEx.oldRegime.totalTaxLiability < withoutEx.oldRegime.totalTaxLiability,
      'Sec 86 (54F) must reduce Old Regime tax',
    );

    // Disqualified when owns > 1 house
    const disqState = structuredClone(state);
    disqState.capitalGains.exemptions.sec86_54F.ownsAtMostOneHouse = false;
    const disqRes = calculateTaxes(disqState);
    assert.equal(disqRes.newRegime.specialBreakdown.exemptions.sec86_54FApplied, 0);

    // ₹10 Cr cap on eligible investment
    const capState = createEmptyTaxState();
    capState.capitalGains.otherLtcg112 = 12_00_00_000; // ₹12 Cr gain
    capState.capitalGains.exemptions.sec86_54F = {
      applyToComputation: true,
      netSaleConsideration: 20_00_00_000, // ₹20 Cr net sale
      plannedInvestment: 18_00_00_000, // ₹18 Cr planned => capped at ₹10 Cr (50%)
      ownsAtMostOneHouse: true,
    };
    const capRes = calculateTaxes(capState);
    const capPreview = computeExemptionPreview(capState, capRes);
    assert.equal(capPreview.sec86EligibleInvestment, 10_00_00_000);
    assert.equal(capRes.newRegime.specialBreakdown.exemptions.sec86_54FApplied, 6_00_00_000);
  });

  it('Sec 82 (54) & Sec 85 (54EC): combines cleanly up to Property LTCG, enforces ₹50L bond cap & ≤₹2Cr 2-house badge', () => {
    const state = createEmptyTaxState();
    state.employers[0].basicDa = 16_00_000;
    state.capitalGains.realEstate.saleConsideration = 2_00_00_000;
    state.capitalGains.realEstate.purchaseCost = 1_00_00_000; // ₹1 Cr Property LTCG (<= ₹2 Cr)
    state.capitalGains.exemptions.sec82_54 = {
      applyToComputation: true,
      plannedInvestment: 60_00_000, // ₹60L in new house
    };
    state.capitalGains.exemptions.sec85_54EC = {
      applyToComputation: true,
      plannedBondInvestment: 70_00_000, // Trying ₹70L -> capped at ₹50L, then capped at remaining ₹40L gain
    };

    const res = calculateTaxes(state);
    assert.equal(res.newRegime.specialBreakdown.exemptions.sec82_54Applied, 60_00_000);
    assert.equal(res.newRegime.specialBreakdown.exemptions.sec85_54ECApplied, 40_00_000);
    assert.equal(res.newRegime.specialBreakdown.realEstateLtcgTaxable, 0);
    assert.equal(res.oldRegime.specialBreakdown.realEstateLtcgTaxable, 0);

    const preview = computeExemptionPreview(state, res);
    assert.equal(preview.sec82TwoHouseEligible, true);

    // Property LTCG > ₹2 Cr loses 2-house badge
    const highRe = structuredClone(state);
    highRe.capitalGains.realEstate.saleConsideration = 4_00_00_000;
    highRe.capitalGains.realEstate.purchaseCost = 1_50_00_000; // ₹2.5 Cr LTCG
    const highRes = calculateTaxes(highRe);
    const highPreview = computeExemptionPreview(highRe, highRes);
    assert.equal(highPreview.sec82TwoHouseEligible, false);
  });
});

describe('Stage 3 — ₹1.25L 112A Harvesting Gauge & Tax-Loss Harvesting Priority', () => {
  it('computes exact remaining ₹1.25L tax-free Equity LTCG headroom', () => {
    const state = createEmptyTaxState();
    state.capitalGains.ltcg112A = 45_000;
    const res = calculateTaxes(state);
    assert.equal(
      res.newRegime.specialBreakdown.exemptions.ltcg112ARemainingTaxFreeHeadroom,
      80_000,
    );

    const fullState = createEmptyTaxState();
    fullState.capitalGains.ltcg112A = 2_00_000;
    const fullRes = calculateTaxes(fullState);
    assert.equal(
      fullRes.newRegime.specialBreakdown.exemptions.ltcg112ARemainingTaxFreeHeadroom,
      0,
    );
  });

  it('enforces statutory loss-harvesting priority: STCL offsets 20% 111A first, then LTCG; LTCL offsets LTCG only', () => {
    const state = createEmptyTaxState();
    state.employers[0].basicDa = 16_00_000;
    state.capitalGains.stcg111A = 1_00_000; // 20%
    state.capitalGains.ltcg112A = 3_25_000; // ₹2L taxable @ 12.5% after ₹1.25L exemption
    state.capitalGains.harvesting = {
      applySimulatedLoss: false,
      simulatedStcl: 1_50_000, // Should wipe ₹1L 111A first, then ₹50k LTCG
      simulatedLtcl: 1_00_000, // Should offset ₹1L LTCG only
    };

    const baseRes = calculateTaxes(state);
    const preview = computeLossHarvestingPreview(state, baseRes);
    assert.equal(preview.stclUsedOn111A, 1_00_000);
    assert.equal(preview.stclUsedOnLtcg, 50_000);
    assert.equal(preview.ltclUsedOnLtcg, 1_00_000);
    // Tax saved: ₹1L*20% + ₹1.5L*12.5% = ₹20,000 + ₹18,750 = ₹38,750 * 1.04 = ₹40,300
    assert.equal(preview.totalTaxSavedNow, 40_300);

    // Live apply reduces both New & Old regime taxes
    const liveState = structuredClone(state);
    liveState.capitalGains.harvesting.applySimulatedLoss = true;
    const liveRes = calculateTaxes(liveState);
    assert.equal(
      baseRes.newRegime.totalTaxLiability - liveRes.newRegime.totalTaxLiability,
      40_300,
    );
  });
});

describe('Stage 3 — HRA Compliance Engine (PAN > ₹1L & Sec 194-IB > ₹50k/mo)', () => {
  it('validates PAN format and triggers Sec 194-IB 2% TDS + Co-Owner Split waiver', () => {
    assert.equal(isValidPanFormat('ABCDE1234F'), true);
    assert.equal(isValidPanFormat('abcde1234f'), true);
    assert.equal(isValidPanFormat('12345ABCDE'), false);

    const state = createEmptyTaxState();
    state.hra.enabled = true;
    state.hra.annualRentPaid = 7_80_000; // ₹65,000 / month (> ₹50,000)
    state.hra.landlordPan = '';
    state.hra.coOwnerSplit = false;

    const comp1 = evaluateHraCompliance(state);
    assert.equal(comp1.panRequired, true);
    assert.equal(comp1.panValidFormat, false);
    assert.equal(comp1.tds194IBTriggered, true);
    assert.equal(comp1.annualTdsAt2Percent, 15_600); // 2% of ₹7,80,000
    assert.equal(comp1.annualTdsWithoutPan20PercentCapped, 65_000); // capped at last month's rent

    // Enable Co-Owner Split with 2 co-owners => ₹32,500/mo each <= ₹50,000 => No 194-IB TDS
    state.hra.coOwnerSplit = true;
    state.hra.coOwnerCount = 2;
    state.hra.landlordPan = 'ABCDE1234F';
    const comp2 = evaluateHraCompliance(state);
    assert.equal(comp2.panValidFormat, true);
    assert.equal(comp2.effectiveMonthlyRentPerOwner, 32_500);
    assert.equal(comp2.tds194IBTriggered, false);
    assert.equal(comp2.annualTdsAt2Percent, 0);
  });
});

describe('Stage 3 — Deterministic Smart CA Advisory Engine', () => {
  it('detects Employer NPS 80CCD(2) New Regime arbitrage & Marginal Relief Cliff (₹12L–₹12.75L)', () => {
    const state = createEmptyTaxState();
    state.employers[0].basicDa = 8_00_000;
    state.employers[0].specialAllowances = 5_10_000; // Gross = ₹13.10L -> Std Ded ₹75k -> Normal Taxable = ₹12,35,000 (Cliff!)
    const res = calculateTaxes(state);
    const advisory = generateSmartAdvisory(state, res);

    assert.ok(
      advisory.cards.some((c) => c.id === 'adv-nps-80ccd2' && c.potentialSaving > 0),
      'Should flag Employer NPS 80CCD(2) New Regime arbitrage',
    );
    assert.ok(
      advisory.cards.some((c) => c.id === 'adv-marginal-cliff' && c.potentialSaving > 0),
      'Should flag ₹12L–₹12.75L Marginal Relief Cliff arbitrage',
    );
  });

  it('detects 44ADA 50% presumptive floor & Loss Carry-Forward ITR deadline advisories', () => {
    const state = createEmptyTaxState();
    state.business.grossReceipts44ADA = 40_00_000;
    state.business.profitPercent44ADA = 65; // Above 50% presumptive floor
    state.capitalGains.stcl = 1_20_000; // Unabsorbed STCL -> carry forward
    const res = calculateTaxes(state);
    const advisory = generateSmartAdvisory(state, res);

    assert.ok(
      advisory.cards.some((c) => c.id === 'adv-44ada-50' && c.potentialSaving > 0),
      'Should flag Sec 44ADA 50% presumptive floor saving',
    );
    assert.ok(
      advisory.cards.some((c) => c.id === 'adv-loss-cf'),
      'Should flag on-time ITR filing for loss carry-forward',
    );
  });
});
