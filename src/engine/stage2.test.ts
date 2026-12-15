import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState } from './presets';
import { calculateTaxes } from './taxEngine';
import { calculateAdvanceTax } from './advanceTaxEngine';
import {
  addVaultProfile,
  createDefaultVault,
  deleteVaultProfile,
  parseVaultImportJson,
  renameVaultProfile,
  serializeVaultForExport,
} from '../state/vault';
import { applyImportPreviewToTaxState } from '../parsers/types';
import { createSampleForm16Preview } from '../parsers/form16Parser';
import { createSampleZerodhaPreview } from '../parsers/zerodhaParser';
import { createSampleAisPreview, parseAisJsonText } from '../parsers/aisParser';

describe('Stage 2 — HUF Entity Rules & Family Vault', () => {
  it('enforces HUF statutory rules: <60 Old slab, Salary/80CCD(2) zeroed, 80C/80D/80G/CG active, ITR-2', () => {
    const s = createEmptyTaxState();
    s.profile.entityType = 'huf';
    s.profile.ageBracket = '60to79'; // Must be ignored for HUF
    s.employers[0].basicDa = 12_00_000;
    s.employers[0].employerNps = 1_00_000;
    s.otherSources.fdRdBondInterest = 6_00_000;
    s.capitalGains.ltcg112A = 2_25_000;
    s.deductions.sec123_80C = 1_50_000;
    s.deductions.healthSelfFamily = 25_000;
    s.deductions.donations80G_100 = 25_000;

    const res = calculateTaxes(s);
    assert.equal(res.newRegime.grossSalary, 0);
    assert.equal(res.oldRegime.grossSalary, 0);
    assert.equal(res.oldRegime.basicExemptionLimit, 2_50_000);
    assert.equal(res.newRegime.totalChapter6ADeductions, 0);
    assert.equal(res.oldRegime.totalChapter6ADeductions, 2_00_000);
    assert.equal(res.itr.form, 'ITR-2');
  });

  it('supports Vault CRUD and offline JSON export/restore round-trip', () => {
    let vault = createDefaultVault();
    assert.equal(vault.profiles.length, 4);
    assert.equal(vault.profiles[3].entityType, 'huf');

    vault = addVaultProfile(vault, 'Sharma HUF', 'huf');
    assert.equal(vault.profiles.length, 5);
    const addedId = vault.activeProfileId;

    vault = renameVaultProfile(vault, addedId, 'Verma HUF');
    assert.equal(vault.profiles.find((p) => p.id === addedId)?.name, 'VERMA HUF');

    const exported = serializeVaultForExport(vault);
    const restored = parseVaultImportJson(exported);
    assert.equal(restored.ok, true);
    if (restored.ok) {
      assert.equal(restored.vault.profiles.length, 5);
      assert.equal(restored.vault.profiles.find((p) => p.id === addedId)?.name, 'VERMA HUF');
    }

    vault = deleteVaultProfile(vault, addedId);
    assert.equal(vault.profiles.length, 4);
  });
});

describe('Stage 2 — Zero-AI Local Parsers (Form 16, Zerodha XLSX, AIS JSON)', () => {
  it('parses Form 16 coordinate items and applies in Replace & Add (multi-employer) modes', () => {
    const preview = createSampleForm16Preview();
    assert.ok(preview.rows.length >= 9);
    const allIds = new Set(preview.rows.map((r) => r.id));

    const empty = createEmptyTaxState();
    const afterFirst = applyImportPreviewToTaxState(empty, preview, allIds, 'replace');
    assert.equal(afterFirst.employers.length, 1);
    assert.equal(afterFirst.employers[0].basicDa + afterFirst.employers[0].hraReceived, 24_60_000);
    assert.equal(afterFirst.employers[0].perquisites, 1_80_000);
    assert.equal(afterFirst.taxesPaid.tdsSalary, 3_12_500);
    assert.equal(afterFirst.deductions.sec123_80C, 1_50_000);

    // Job switch: Add second employer Form 16
    const afterSecond = applyImportPreviewToTaxState(afterFirst, preview, allIds, 'add');
    assert.equal(afterSecond.employers.length, 2);
    assert.equal(afterSecond.taxesPaid.tdsSalary, 6_25_000);
  });

  it('parses Zerodha multi-sheet XLSX workbook with quarterly dates and 44AB F&O turnover', () => {
    const preview = createSampleZerodhaPreview();
    assert.ok(preview.quarterlyMatrixPatch);
    assert.equal(preview.fnoAbsoluteTurnover, 2_10_000 + 85_000 + 1_95_000 + 42_000);

    const allIds = new Set(preview.rows.map((r) => r.id));
    const merged = applyImportPreviewToTaxState(createEmptyTaxState(), preview, allIds, 'replace');

    assert.equal(merged.capitalGains.stcg111A, 2_40_000);
    assert.equal(merged.capitalGains.ltcg112A, 4_25_000);
    assert.equal(merged.capitalGains.debtAndOtherStcg, 62_000);
    assert.equal(merged.business.intradayNetPnl, 26_500);
    assert.equal(merged.business.fnoNetPnl, 2_78_000);
    assert.equal(merged.business.fnoExpenses, 36_500);
    assert.equal(merged.business.fnoAbsoluteTurnover, 5_32_000);
    assert.equal(merged.otherSources.dividends, 60_000);
    assert.equal(merged.taxesPaid.tdsOther, 6_000);
    // Verify quarterly date bucketing: STCG 95k in Q2 (Aug 20) + 145k in Q3 (Nov 18)
    assert.deepEqual(merged.advanceTax.quarterlyMatrix.stcg111A, [0, 95_000, 1_45_000, 0, 0]);
  });

  it('parses ITD AIS/TIS JSON (standard schema + resilient fallback keys)', () => {
    const sample = createSampleAisPreview();
    const allIds = new Set(sample.rows.map((r) => r.id));
    const merged = applyImportPreviewToTaxState(createEmptyTaxState(), sample, allIds, 'replace');

    assert.equal(merged.otherSources.savingsInterest, 18_400);
    assert.equal(merged.otherSources.fdRdBondInterest, 94_000);
    assert.equal(merged.otherSources.dividends, 48_000);
    assert.equal(merged.business.grossReceipts44ADA, 4_20_000);
    assert.equal(merged.taxesPaid.tdsSalary, 1_85_000);
    assert.equal(merged.taxesPaid.tdsOther, 9_400 + 4_800 + 42_000 + 12_500);

    // Fallback direct-key JSON
    const fallback = parseAisJsonText(JSON.stringify({ 'SFT-016': 12_000, 'SFT-005': 50_000, 'TDS-194A': 5_000 }));
    assert.equal(fallback.ok, true);
    if (fallback.ok) {
      assert.equal(fallback.preview.rows.length, 3);
    }
  });
});

describe('Stage 2 — Fluid Advance Tax & Interest Engine (Sec 424/234B & 425/234C)', () => {
  it('auto-waives Advance Tax for Resident Senior Citizen (60+) with zero business income', () => {
    const s = createEmptyTaxState();
    s.profile.ageBracket = '60to79';
    s.otherSources.fdRdBondInterest = 18_00_000;
    const comp = calculateTaxes(s);
    const adv = calculateAdvanceTax(s, comp);

    assert.equal(adv.isExempt, true);
    assert.equal(adv.exemptReason, 'SENIOR_NO_BUSINESS');
    assert.equal(adv.interest234B, 0);
    assert.equal(adv.interest234C, 0);
  });

  it('auto-waives Advance Tax when Net Assessed Tax < ₹10,000', () => {
    const s = createEmptyTaxState();
    s.employers[0].basicDa = 16_00_000;
    const comp = calculateTaxes(s);
    s.taxesPaid.tdsSalary = comp.newRegime.totalTaxLiability - 8_000;
    const adv = calculateAdvanceTax(s, calculateTaxes(s));

    assert.equal(adv.isExempt, true);
    assert.equal(adv.exemptReason, 'BELOW_10K');
    assert.equal(adv.totalInterestPayable, 0);
  });

  it('enforces Sec 425 (234C) First Proviso: Q3 Capital Gains trigger zero Q1/Q2 shortfall', () => {
    const s = createEmptyTaxState();
    s.capitalGains.stcg111A = 10_00_000; // All realized in Q3
    s.advanceTax.quarterlyMatrix.stcg111A = [0, 0, 10_00_000, 0, 0];
    const comp = calculateTaxes(s);
    const adv = calculateAdvanceTax(s, comp);

    assert.equal(adv.installments[0].totalRequiredCumulative, 0);
    assert.equal(adv.installments[0].interest234C, 0);
    assert.equal(adv.installments[1].totalRequiredCumulative, 0);
    assert.equal(adv.installments[1].interest234C, 0);
    assert.ok(adv.installments[2].totalRequiredCumulative > 0);
  });

  it('applies Q1 (12%) and Q2 (36%) safe-harbor tolerances and Rule 119A rounding', () => {
    const s = createEmptyTaxState();
    s.otherSources.fdRdBondInterest = 20_00_000;
    const comp = calculateTaxes(s);
    const totalTax = comp.newRegime.totalTaxLiability;

    // Pay 12.5% by Q1 (between 12% safe-harbor and 15% target) and 37% cumulative by Q2 (between 36% and 45%)
    const q1Pay = Math.ceil(totalTax * 0.125);
    const q2Add = Math.ceil(totalTax * 0.37) - q1Pay;
    const q3Add = Math.ceil(totalTax * 0.75) - q1Pay - q2Add;
    const q4Add = totalTax - q1Pay - q2Add - q3Add;

    s.advanceTax.challans = [
      { id: 'c1', date: '2026-06-15', amount: q1Pay, note: 'Q1' },
      { id: 'c2', date: '2026-09-15', amount: q2Add, note: 'Q2' },
      { id: 'c3', date: '2026-12-15', amount: q3Add, note: 'Q3' },
      { id: 'c4', date: '2027-03-15', amount: q4Add, note: 'Q4' },
    ];

    const adv = calculateAdvanceTax(s, comp);
    assert.equal(adv.installments[0].safeHarborApplied, true);
    assert.equal(adv.installments[0].interest234C, 0);
    assert.equal(adv.installments[1].safeHarborApplied, true);
    assert.equal(adv.installments[1].interest234C, 0);
    assert.equal(adv.interest234C, 0);
    assert.equal(adv.interest234B, 0);
    assert.equal(adv.met90PercentRuleFor234B, true);
  });

  it('supports Presumptive 44AD/44ADA single installment (100% by 15 March)', () => {
    const s = createEmptyTaxState();
    s.business.grossReceipts44ADA = 40_00_000;
    s.advanceTax.usePresumptiveSingleInstallment = true;
    const comp = calculateTaxes(s);
    const adv = calculateAdvanceTax(s, comp);

    assert.equal(adv.eligibleForPresumptiveSingleInstallment, true);
    assert.equal(adv.presumptiveSingleInstallmentActive, true);
    assert.equal(adv.installments[0].totalRequiredCumulative, 0);
    assert.equal(adv.installments[1].totalRequiredCumulative, 0);
    assert.equal(adv.installments[2].totalRequiredCumulative, 0);
    assert.equal(adv.installments[3].targetPercent, 100);
    assert.equal(adv.installments[3].totalRequiredCumulative, adv.assessedTaxNetOfTds);
  });
});
