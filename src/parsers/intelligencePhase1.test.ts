import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  __resetLearnedParsersMemoryForTests,
  computeEffectiveConfidence,
  createEmptyLearnedParserStore,
  isParserRuleActive,
  loadLearnedParsers,
  mergeLearnedParserStores,
  recordLearnedForm16Anchor,
  recordLearnedJsonCode,
  recordParserRuleOutcome,
  sanitizeLearnedParserStore,
} from './learnedParserRegistry';
import {
  createEmptyLearnedSchemaStore,
  isExtensionRuleActive,
  mergeLearnedSchemaStores,
  recordExtensionRuleOutcome,
  sanitizeLearnedSchemaStore,
} from '../extension/itdSchemaRegistry';
import { extractForm16FromTextItems, PdfTextItem } from './form16Parser';
import { auditImportPreviewAnomalies, ParsedImportPreview } from './types';
import { parseAisJsonText } from './aisParser';

beforeEach(() => {
  __resetLearnedParsersMemoryForTests();
});

describe('Intelligence Upgrade Phase 1 — Time-Decayed Confidence & Auto-Demotion', () => {
  it('computes 60-day exponential half-life decay and failure penalties accurately', () => {
    const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
    const nowIso = new Date(nowMs).toISOString();
    const sixtyDaysAgo = new Date(nowMs - 60 * 86400000).toISOString();

    assert.equal(computeEffectiveConfidence({ hits: 2, failures: 0, updatedAt: nowIso }, nowMs), 2);
    assert.equal(
      computeEffectiveConfidence({ hits: 2, failures: 0, updatedAt: sixtyDaysAgo }, nowMs),
      Number((2 * Math.exp(-1)).toFixed(3)),
    );
    assert.equal(computeEffectiveConfidence({ hits: 2, failures: 1, updatedAt: nowIso }, nowMs), 0.5);
    assert.equal(computeEffectiveConfidence({ hits: 1, failures: 2, updatedAt: nowIso }, nowMs), 0);
  });

  it('auto-retires rules with failures >= 3 or confidence < 0.75 and defaults legacy rules safely', () => {
    const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
    const nowIso = new Date(nowMs).toISOString();
    const staleIso = new Date(nowMs - 180 * 86400000).toISOString();

    const sanitized = sanitizeLearnedParserStore({
      jsonCodes: {
        'SFT-099': { codeKey: 'SFT-099', targetField: 'otherSources.fdRdBondInterest', hits: 2, updatedAt: nowIso },
      },
    });
    assert.equal(sanitized.jsonCodes['SFT-099'].failures, 0);
    assert.equal(sanitized.jsonCodes['SFT-099'].lastSuccessAt, nowIso);

    assert.equal(isParserRuleActive({ hits: 2, failures: 0, updatedAt: nowIso }, nowMs), true);
    assert.equal(isParserRuleActive({ hits: 10, failures: 3, updatedAt: nowIso }, nowMs), false);
    assert.equal(isParserRuleActive({ hits: 2, failures: 1, updatedAt: nowIso }, nowMs), false);
    assert.equal(isParserRuleActive({ hits: 2, failures: 0, updatedAt: staleIso }, nowMs), false);

    assert.equal(isExtensionRuleActive({ hits: 2, failures: 0, updatedAt: nowIso }, nowMs), true);
    assert.equal(isExtensionRuleActive({ hits: 5, failures: 3, updatedAt: nowIso }, nowMs), false);
  });

  it('recordParserRuleOutcome and recordExtensionRuleOutcome reinforce success and demote failures', () => {
    recordLearnedJsonCode('SFT-099::custom', 'otherSources.fdRdBondInterest');
    recordParserRuleOutcome('jsonCodes', 'SFT-099::custom', true);
    assert.equal(loadLearnedParsers().jsonCodes['SFT-099::custom'].hits, 2);
    assert.equal(loadLearnedParsers().jsonCodes['SFT-099::custom'].failures, 0);

    recordParserRuleOutcome('jsonCodes', 'SFT-099::custom', false);
    assert.equal(loadLearnedParsers().jsonCodes['SFT-099::custom'].failures, 1);

    const extBase = sanitizeLearnedSchemaStore({
      fields: {
        'Salary::basic': { domId: 'Salary.Basic', hits: 2, updatedAt: new Date().toISOString() },
      },
    });
    const extAfterOk = recordExtensionRuleOutcome('fields', 'Salary::basic', true, extBase);
    assert.equal(extAfterOk.fields['Salary::basic'].hits, 3);
    const extAfterFail = recordExtensionRuleOutcome('fields', 'Salary::basic', false, extAfterOk);
    assert.equal(extAfterFail.fields['Salary::basic'].failures, 1);
  });

  it('client merge requires confidence >= 1.5 and server merge prunes failures >= 4 or confidence < 0.25', () => {
    const nowMs = Date.parse('2026-12-29T00:00:00.000Z');
    const nowIso = new Date(nowMs).toISOString();
    const veryOldIso = new Date(nowMs - 240 * 86400000).toISOString();

    const remote = {
      version: '1.0.0' as const,
      updatedAt: nowIso,
      sheets: {},
      form16Anchors: {},
      jsonCodes: {
        strong: { codeKey: 'strong', targetField: 'otherSources.dividends', hits: 2, failures: 0, updatedAt: nowIso, lastSuccessAt: nowIso },
        weak: { codeKey: 'weak', targetField: 'otherSources.dividends', hits: 1, failures: 0, updatedAt: nowIso, lastSuccessAt: nowIso },
        broken: { codeKey: 'broken', targetField: 'otherSources.dividends', hits: 10, failures: 4, updatedAt: nowIso, lastSuccessAt: nowIso },
        stale: { codeKey: 'stale', targetField: 'otherSources.dividends', hits: 2, failures: 0, updatedAt: veryOldIso, lastSuccessAt: veryOldIso },
      },
    };

    const clientMerged = mergeLearnedParserStores(createEmptyLearnedParserStore(), remote, {
      mode: 'client',
      minConfidence: 1.5,
      nowMs,
    });
    assert.deepEqual(Object.keys(clientMerged.jsonCodes), ['strong']);

    const serverMerged = mergeLearnedParserStores(createEmptyLearnedParserStore(), remote, {
      mode: 'server',
      pruneOnMerge: true,
      nowMs,
    });
    assert.equal(Boolean(serverMerged.jsonCodes.strong), true);
    assert.equal(Boolean(serverMerged.jsonCodes.weak), true);
    assert.equal(Boolean(serverMerged.jsonCodes.broken), false);
    assert.equal(Boolean(serverMerged.jsonCodes.stale), false);

    const extServerMerged = mergeLearnedSchemaStores(
      createEmptyLearnedSchemaStore(),
      {
        fields: {
          keep: { domId: 'ITR.Keep', hits: 3, failures: 0, updatedAt: nowIso },
          dropFail: { domId: 'ITR.DropFail', hits: 10, failures: 4, updatedAt: nowIso },
          dropStale: { domId: 'ITR.DropStale', hits: 2, failures: 0, updatedAt: veryOldIso },
        },
      },
      { pruneOnMerge: true, nowMs },
    );
    assert.deepEqual(Object.keys(extServerMerged.fields), ['keep']);
  });

  it('skips demoted learned rules automatically in form16Parser and aisParser', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 40, y: 780, str: 'Generated by ADP India Payroll' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 300, y: 740, str: '19,50,000.00' },
      { page: 2, x: 460, y: 740, str: '12,00,000.00' },
    ];
    recordLearnedForm16Anchor({
      vendorTag: 'ADP',
      anchorPhrase: 'Salary as per provisions contained in section',
      targetField: 'salary.basicDa',
      columnPick: 'first',
    });
    assert.equal(extractForm16FromTextItems(items).rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 19_50_000);

    // Demote rule via 1 failure (hits=1, failures=1 => conf=0 < 0.75)
    recordParserRuleOutcome('form16Anchors', 'ADP::salary.basicDa', false);
    assert.equal(extractForm16FromTextItems(items).rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 12_00_000);

    // AIS demoted JSON code falls back to unmapped
    const aisJson = JSON.stringify({
      aisEntries: [{ infoCat: 'SFT-099', infoSubCat: 'Custom Bond Yield', repAmt: 9_000 }],
    });
    recordLearnedJsonCode('SFT-099::custom bond yield', 'otherSources.fdRdBondInterest');
    recordParserRuleOutcome('jsonCodes', 'SFT-099::custom bond yield', false);
    const parsed = parseAisJsonText(aisJson, 'AIS.json');
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.ok(parsed.preview.rows.some((r) => r.unmappedCodeKey === 'SFT-099::custom bond yield'));
    }
  });
});

describe('Intelligence Upgrade Phase 1 — Form 16 Ratio Self-Correction & Anomaly Auditor', () => {
  it('auto-corrects HRA, Professional Tax, and TDS column shifts using candidateLineMap', () => {
    const items: PdfTextItem[] = [
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 420, y: 740, str: '10,00,000.00' },
      { page: 2, x: 40, y: 710, str: '2. (e) House rent allowance under section 10(13A)' },
      { page: 2, x: 300, y: 710, str: '2,40,000.00' },
      { page: 2, x: 460, y: 710, str: '7,60,000.00' },
      { page: 2, x: 40, y: 680, str: '4. (c) Tax on employment under section 16(iii)' },
      { page: 2, x: 300, y: 680, str: '2,400.00' },
      { page: 2, x: 460, y: 680, str: '77,400.00' },
      { page: 1, x: 40, y: 650, str: 'Total Tax Deducted / Remitted' },
      { page: 1, x: 300, y: 650, str: '1,20,000.00' },
      { page: 1, x: 460, y: 650, str: '8,80,000.00' },
    ];

    const preview = extractForm16FromTextItems(items, 'ShiftedForm16.pdf');
    assert.equal(preview.rows.find((r) => r.targetField === 'salary.hraExempt')?.amount, 2_40_000);
    assert.equal(preview.rows.find((r) => r.targetField === 'salary.professionalTax')?.amount, 2_400);
    assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 1_20_000);
    assert.ok(preview.caNotes?.some((n) => n.includes('Auto-corrected HRA column shift')));
    assert.ok(preview.caNotes?.some((n) => n.includes('Auto-corrected Professional Tax column shift')));
    assert.ok(preview.caNotes?.some((n) => n.includes('Auto-corrected Salary TDS column shift')));
  });

  it('auditImportPreviewAnomalies flags all 5 deterministic cross-field anomalies and passes clean previews', () => {
    const clean: ParsedImportPreview = {
      source: 'form16',
      fileName: 'clean.pdf',
      sourceTitle: 'Form 16',
      rows: [
        { id: '1', source: 'form16', category: 'Salary', label: 'Gross', sectionTag: '17(1)', targetField: 'salary.basicDa', amount: 20_00_000, selected: true },
        { id: '2', source: 'form16', category: 'Salary', label: 'HRA', sectionTag: '10(13A)', targetField: 'salary.hraExempt', amount: 3_00_000, selected: true },
        { id: '3', source: 'form16', category: 'Taxes Paid', label: 'TDS', sectionTag: '192', targetField: 'taxesPaid.tdsSalary', amount: 2_50_000, selected: true },
      ],
      summaryNotes: [],
      recommendedJumpTab: 'salary',
    };
    assert.deepEqual(auditImportPreviewAnomalies(clean), []);

    const noisy: ParsedImportPreview = {
      source: 'ais',
      fileName: 'noisy.json',
      sourceTitle: 'AIS',
      schedule112APatch: { totalSaleValue: 1_00_000, totalCostValue: 1_50_000 },
      rows: [
        { id: '1', source: 'ais', category: 'Salary', label: 'Gross', sectionTag: '17(1)', targetField: 'salary.basicDa', amount: 10_00_000, selected: true },
        { id: '2', source: 'ais', category: 'Taxes Paid', label: 'TDS Sal', sectionTag: '192', targetField: 'taxesPaid.tdsSalary', amount: 5_00_000, selected: true },
        { id: '3', source: 'ais', category: 'Salary', label: 'HRA', sectionTag: '10(13A)', targetField: 'salary.hraExempt', amount: 6_00_000, selected: true },
        { id: '4', source: 'ais', category: 'Capital Gains', label: 'LTCG', sectionTag: '112A', targetField: 'capitalGains.ltcg112A', amount: 50_000, selected: true },
        { id: '5', source: 'ais', category: 'Business & F&O', label: '44ADA', sectionTag: '44ADA', targetField: 'business.grossReceipts44ADA', amount: 2_00_000, selected: true },
        { id: '6', source: 'ais', category: 'Business & F&O', label: 'F&O', sectionTag: 'FNO', targetField: 'business.fnoNetPnl', amount: 3_00_000, selected: true },
        { id: '7', source: 'ais', category: 'Taxes Paid', label: 'TDS Other', sectionTag: '194', targetField: 'taxesPaid.tdsOther', amount: 2_50_000, selected: true },
      ],
      summaryNotes: [],
      recommendedJumpTab: 'ais-match',
    };
    const warnings = auditImportPreviewAnomalies(noisy);
    assert.equal(warnings.length, 5);
  });
});
