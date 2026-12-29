import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState } from '../engine/presets';
import { applyImportPreviewToTaxState, ParsedImportPreview } from './types';

describe('Import Upgrade Phase 2 — Complete End-to-End Field Hydration', () => {
  it('hydrates itRefundInterest, reliefUs89, and dividendsQuarterly in both replace and add modes', () => {
    const preview: ParsedImportPreview = {
      source: 'ais',
      fileName: 'AIS_P2.json',
      sourceTitle: 'AIS Test',
      rows: [
        {
          id: 'r-itr-int',
          source: 'ais',
          category: 'Other Sources',
          label: 'IT Refund Interest',
          sectionTag: '244A',
          targetField: 'otherSources.itRefundInterest',
          amount: 4_500,
          selected: true,
        },
        {
          id: 'r-relief-89',
          source: 'ais',
          category: 'Taxes Paid',
          label: 'Relief u/s 89',
          sectionTag: 'SEC 89',
          targetField: 'taxesPaid.reliefUs89',
          amount: 12_000,
          selected: true,
        },
        {
          id: 'r-div',
          source: 'ais',
          category: 'Other Sources',
          label: 'Dividends',
          sectionTag: 'SFT-015',
          targetField: 'otherSources.dividends',
          amount: 25_000,
          selected: true,
        },
      ],
      quarterlyMatrixPatch: {
        dividends: [5_000, 7_000, 6_000, 4_000, 3_000],
      },
      summaryNotes: [],
      recommendedJumpTab: 'other-sources',
    };

    const ids = new Set(preview.rows.map((r) => r.id));
    const replaced = applyImportPreviewToTaxState(createEmptyTaxState(), preview, ids, 'replace');
    assert.equal(replaced.otherSources.itRefundInterest, 4_500);
    assert.equal(replaced.taxesPaid.reliefUs89, 12_000);
    assert.equal(replaced.otherSources.dividends, 25_000);
    assert.deepEqual(replaced.otherSources.dividendsQuarterly, {
      q1: 5_000,
      q2: 7_000,
      q3: 6_000,
      q4: 4_000,
      q5: 3_000,
    });

    const added = applyImportPreviewToTaxState(replaced, preview, ids, 'add');
    assert.equal(added.otherSources.itRefundInterest, 9_000);
    assert.equal(added.taxesPaid.reliefUs89, 24_000);
    assert.equal(added.otherSources.dividends, 50_000);
    assert.deepEqual(added.otherSources.dividendsQuarterly, {
      q1: 10_000,
      q2: 14_000,
      q3: 12_000,
      q4: 8_000,
      q5: 6_000,
    });
  });

  it('synthesizes Form 16 tds1Rows when tds1Patch is omitted and syncs fallback salary & TDS amounts', () => {
    const preview: ParsedImportPreview = {
      source: 'form16',
      fileName: 'Sample_Form16.pdf',
      sourceTitle: 'Form 16',
      entityLabel: 'ACME INDIA PVT LTD',
      deductorTan: 'blra99999z',
      rows: [
        {
          id: 'f16-basic',
          source: 'form16',
          category: 'Salary',
          label: 'Salary 17(1)',
          sectionTag: '17(1)',
          targetField: 'salary.basicDa',
          amount: 18_00_000,
          selected: true,
        },
        {
          id: 'f16-tds',
          source: 'form16',
          category: 'Taxes Paid',
          label: 'TDS on Salary',
          sectionTag: '192',
          targetField: 'taxesPaid.tdsSalary',
          amount: 2_10_000,
          selected: true,
        },
      ],
      summaryNotes: [],
      recommendedJumpTab: 'salary',
    };

    const ids = new Set(preview.rows.map((r) => r.id));
    const s1 = applyImportPreviewToTaxState(createEmptyTaxState(), preview, ids, 'replace');
    assert.deepEqual(s1.taxesPaid.tds1Rows, [
      {
        tan: 'BLRA99999Z',
        employerName: 'ACME INDIA PVT LTD',
        incomeChargeableSal: 18_00_000,
        tdsDeducted: 2_10_000,
      },
    ]);

    // Adding the same Form 16 again deduplicates by TAN + TDS deducted
    const s2 = applyImportPreviewToTaxState(s1, preview, ids, 'add');
    assert.equal(s2.taxesPaid.tds1Rows?.length, 1);
  });

  it('syncs legacy tdsDeductorTan/Name and challan BSR/Date/Serial from structured rows', () => {
    const preview: ParsedImportPreview = {
      source: 'itr-prefill',
      fileName: 'Prefill.json',
      sourceTitle: 'ITD Prefill',
      rows: [
        {
          id: 'tds-oth',
          source: 'itr-prefill',
          category: 'Taxes Paid',
          label: 'TDS Other',
          sectionTag: '194A',
          targetField: 'taxesPaid.tdsOther',
          amount: 15_000,
          selected: true,
        },
        {
          id: 'ch-row',
          source: 'itr-prefill',
          category: 'Taxes Paid',
          label: 'Advance Tax',
          sectionTag: 'CHALLAN',
          targetField: 'taxesPaid.advanceTaxChallans',
          amount: 50_000,
          selected: true,
        },
      ],
      tds2RowsPatch: [
        {
          tan: 'MUMH12345B',
          deductorName: 'HDFC BANK LTD',
          tdsSection: '194A',
          grossReceipt: 1_50_000,
          deductedYr: '2026',
          broughtFwdTds: 0,
          tdsDeducted: 15_000,
          tdsClaimed: 15_000,
          headOfIncome: 'Other Sources',
        },
      ],
      challanRowsPatch: [
        { bsrCode: '0510308', depositDate: '15-Jun-2026', serialNo: '1001', amount: 20_000 },
        { bsrCode: '0510309', depositDate: '15-Sep-2026', serialNo: '2042', amount: 30_000 },
      ],
      summaryNotes: [],
      recommendedJumpTab: 'advance-tax',
    };

    const s = applyImportPreviewToTaxState(
      createEmptyTaxState(),
      preview,
      new Set(['tds-oth', 'ch-row']),
      'replace',
    );
    assert.equal(s.taxesPaid.tdsDeductorTan, 'MUMH12345B');
    assert.equal(s.taxesPaid.tdsDeductorName, 'HDFC BANK LTD');
    assert.equal(s.taxesPaid.challanBsrCode, '0510309');
    assert.equal(s.taxesPaid.challanDepositDate, '15-Sep-2026');
    assert.equal(s.taxesPaid.challanSerialNo, '2042');
  });
});
