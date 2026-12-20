import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import { calculateTaxes } from './taxEngine';
import {
  buildWhatIfScenario,
  computeCflLedgerSummary,
  computeEffectiveRateCurve,
  computeFamilyConsolidatedReport,
  computeGlobalAssetsSummary,
  computeReconciliationReport,
} from './stage6Engine';
import type { VaultProfile } from '../state/vault';

describe('Stage 6: Schedule FA/FSI/DTAA Form 67 & Schedule AL Engine', () => {
  it('caps Form 67 DTAA FTC at min(foreign tax paid, average Indian tax on foreign income) and flags Schedule FA', () => {
    const st = structuredClone(DEMO_PERSONAS.find((p) => p.id === 'tech-equity-28')!.state);
    st.foreignAssets = [
      {
        id: 'fa-1',
        country: 'United States',
        custodian: 'E*TRADE',
        assetType: 'rsu',
        description: 'US Tech RSUs',
        acquisitionDate: '2025-04-01',
        peakBalanceInr: 1_500_000,
        closingBalanceInr: 1_400_000,
        grossProceedsInr: 200_000,
      },
    ];
    st.foreignIncome = [
      {
        id: 'fi-1',
        country: 'United States',
        head: 'dividend',
        grossIncomeInr: 100_000,
        foreignTaxPaidInr: 25_000, // higher than avg Indian rate (~13%) -> must be capped!
        dtaaArticle: 'Art. 10 (25%)',
      },
    ];
    st.scheduleAL = {
      immovablePropertyCost: 12_000_000,
      jewelleryBullion: 800_000,
      vehiclesYachtsAircraft: 1_200_000,
      bankDepositsAndCash: 1_000_000,
      sharesAndSecurities: 4_000_000,
      insurancePolicies: 500_000,
      loansAndAdvancesGiven: 0,
      totalLiabilities: 6_500_000,
    };

    const res = calculateTaxes(st);
    const summary = computeGlobalAssetsSummary(st, res);

    assert.equal(summary.scheduleFaRequired, true);
    assert.equal(summary.form67Required, true);
    assert.equal(summary.forcesItr2Or3, true);
    assert.equal(summary.totalForeignAssetsPeakInr, 1_500_000);
    assert.ok(summary.totalDtaaCreditEligibleInr > 0);
    assert.ok(summary.totalDtaaCreditEligibleInr < 25_000, 'DTAA credit must be capped at Indian tax rate');
    assert.equal(summary.scheduleAlRequired, false); // ~28L < 1 Cr
    assert.equal(summary.scheduleAlGrossAssets, 19_500_000);
    assert.equal(summary.scheduleAlNetWorth, 13_000_000);
  });

  it('triggers mandatory Schedule AL when total taxable income exceeds Rs. 1 Crore', () => {
    const st = createEmptyTaxState();
    st.employers[0].basicDa = 12_500_000;
    const res = calculateTaxes(st);
    const summary = computeGlobalAssetsSummary(st, res);
    assert.equal(summary.scheduleAlRequired, true);
    assert.equal(summary.forcesItr2Or3, true);
  });
});

describe('Stage 6: Schedule CFL Ledger, Effective Rate Curve & Reconciliation', () => {
  it('accurately computes 4-year speculative vs 8-year STCL expiry in AY 2027-28', () => {
    const st = createEmptyTaxState();
    st.cflLedger = [
      { id: '1', assessmentYear: 'AY 2022-23', head: 'speculative', originalLoss: 50_000, setOffPreviously: 10_000 }, // expired after AY 2026-27
      { id: '2', assessmentYear: 'AY 2023-24', head: 'speculative', originalLoss: 80_000, setOffPreviously: 0 }, // expires AY 2027-28 (final year)
      { id: '3', assessmentYear: 'AY 2024-25', head: 'stcl', originalLoss: 120_000, setOffPreviously: 20_000 }, // valid 5 years left
    ];

    const cfl = computeCflLedgerSummary(st);
    assert.equal(cfl.totalExpired, 40_000);
    assert.equal(cfl.totalExpiringThisYear, 80_000);
    assert.equal(cfl.totalEligibleRemaining, 180_000);
  });

  it('computes effective tax rate curve from Rs. 0 to Rs. 1 Cr and detects 87A cliff', () => {
    const st = createEmptyTaxState();
    const res = calculateTaxes(st);
    const curve = computeEffectiveRateCurve(st, res);

    assert.equal(curve.points[0].income, 0);
    assert.equal(curve.points[curve.points.length - 1].income, 10_000_000);
    const p1275 = curve.points.find((p) => p.income === 1_275_000)!;
    assert.equal(p1275.newTax, 0);
    assert.equal(p1275.newEffectiveRate, 0);
    assert.ok(curve.cliffs.some((c) => c.label.includes('87A')));
  });

  it('flags AIS vs Form 16 variance above Rs. 100 as mismatch and rounding <= Rs. 100 as minor-diff', () => {
    const st = createEmptyTaxState();
    st.employers[0].basicDa = 1_500_000;
    st.otherSources.dividends = 20_000;
    st.taxesPaid.tdsSalary = 150_000;
    st.reconciliation = {
      form16: {
        sourceLabel: 'Form 16',
        capturedAt: '2026-12-01',
        grossSalary: 1_500_040, // ₹40 rounding -> minor-diff
        dividends: 0,
        interest: 0,
        stcg111A: 0,
        ltcg112A: 0,
        tdsTotal: 150_000,
      },
      ais: {
        sourceLabel: 'AIS',
        capturedAt: '2026-12-01',
        grossSalary: 1_500_000,
        dividends: 28_500, // ₹8,500 mismatch
        interest: 0,
        stcg111A: 0,
        ltcg112A: 0,
        tdsTotal: 150_000,
      },
    };

    const res = calculateTaxes(st);
    const report = computeReconciliationReport(st, res);
    assert.equal(report.readySourcesCount, 2);
    assert.equal(report.mismatchCount, 1);
    const divRow = report.rows.find((r) => r.key === 'dividends')!;
    assert.equal(divRow.status, 'mismatch');
    assert.equal(divRow.maxDiff, 8_500);
    const salRow = report.rows.find((r) => r.key === 'grossSalary')!;
    assert.equal(salRow.status, 'minor-diff');
  });
});

describe('Stage 6: Family Consolidated Optimizer & What-If Scenarios', () => {
  it('consolidates multiple vault profiles and surfaces splitting tips + builds scenario snapshots', () => {
    const selfState = structuredClone(DEMO_PERSONAS.find((p) => p.id === 'tech-equity-28')!.state);
    const spouseState = createEmptyTaxState();
    spouseState.employers[0].basicDa = 800_000;

    const profiles: VaultProfile[] = [
      {
        id: 'p-self',
        name: 'SELF',
        entityType: 'individual',
        activePersonaId: 'tech-equity-28',
        taxState: selfState,
        updatedAt: '2026-12-01',
      },
      {
        id: 'p-spouse',
        name: 'SPOUSE',
        entityType: 'individual',
        activePersonaId: null,
        taxState: spouseState,
        updatedAt: '2026-12-01',
      },
    ];

    const family = computeFamilyConsolidatedReport(profiles);
    assert.equal(family.members.length, 2);
    assert.ok(family.totalGrossIncome > 3_000_000);
    assert.ok(family.totalFamilySavings > 0);
    assert.ok(family.tips.some((t) => t.id === 'family-ltcg-112a'));
    assert.ok(family.tips.some((t) => t.id === 'family-bracket-arbitrage'));
    assert.ok(family.tips.some((t) => t.id === 'family-huf-create'));

    const res = calculateTaxes(selfState);
    const snap = buildWhatIfScenario('Baseline', res);
    assert.equal(snap.name, 'Baseline');
    assert.equal(snap.bestTaxLiability, Math.min(res.newRegime.totalTaxLiability, res.oldRegime.totalTaxLiability));
  });
});
