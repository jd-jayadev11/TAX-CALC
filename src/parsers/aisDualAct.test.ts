import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyItdCodeOrDescription,
  extractAisOr26AsFromTextItems,
  parseAisJsonText,
  parseForm26AsText,
} from './aisParser';
import {
  __resetLearnedParsersMemoryForTests,
  recordLearnedJsonCode,
} from './learnedParserRegistry';

describe('Dual-Act AIS Classifier (Income Tax Act, 2025 + 1961)', () => {
  it('classifies all 2025 Act TDS/TCS codes accurately', () => {
    assert.equal(classifyItdCodeOrDescription('TDS-392', 'Salary received').bucket, 'salary-392-192');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 1]', 'Fees for professional services').bucket, 'freelance-393-194j-h');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 2]', 'Rent').bucket, 'rent-393-194i');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 3]', 'EPF withdrawal').bucket, 'epf-192a');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 4(i)]', 'Income received in respect of units of mutual funds').bucket, 'mf-income-393-194k');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 5]', 'Interest received on securities').bucket, 'interest-393-194a');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 6]', 'Interest other than interest on securities').bucket, 'interest-393-194a');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 6(iii)]', 'Commission or brokerage').bucket, 'freelance-393-194j-h');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 7]', 'Dividend received').bucket, 'dividend-393-194');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 8]', 'Payment on transfer of virtual digital asset').bucket, 'vda-393-194s');
    assert.equal(classifyItdCodeOrDescription('TDS-393(1)[Table: S.No. 9]', 'Winnings from online game').bucket, 'winnings-194b');
    assert.equal(classifyItdCodeOrDescription('TCS-394', 'Tax collected at source').bucket, 'tcs-394-206c');
  });

  it('classifies all 1961 Act TDS/TCS, SFT, and Sec 244A codes accurately', () => {
    assert.equal(classifyItdCodeOrDescription('TDS-192', 'Salary').bucket, 'salary-392-192');
    assert.equal(classifyItdCodeOrDescription('TDS-192A', 'Premature withdrawal from EPF').bucket, 'epf-192a');
    assert.equal(classifyItdCodeOrDescription('TDS-193', 'Interest on securities').bucket, 'interest-393-194a');
    assert.equal(classifyItdCodeOrDescription('TDS-194', 'Dividend').bucket, 'dividend-393-194');
    assert.equal(classifyItdCodeOrDescription('TDS-194A', 'Interest from deposit').bucket, 'interest-393-194a');
    assert.equal(classifyItdCodeOrDescription('TDS-194B', 'Lottery winnings').bucket, 'winnings-194b');
    assert.equal(classifyItdCodeOrDescription('TDS-194BA', 'Online gaming winnings').bucket, 'winnings-194b');
    assert.equal(classifyItdCodeOrDescription('TDS-194H', 'Commission or brokerage').bucket, 'freelance-393-194j-h');
    assert.equal(classifyItdCodeOrDescription('TDS-194I', 'Rent received').bucket, 'rent-393-194i');
    assert.equal(classifyItdCodeOrDescription('TDS-194IB', 'Rent by individual').bucket, 'other-tds-194');
    assert.equal(classifyItdCodeOrDescription('TDS-194J', 'Professional fees').bucket, 'freelance-393-194j-h');
    assert.equal(classifyItdCodeOrDescription('TDS-194K', 'Mutual fund income distribution').bucket, 'mf-income-393-194k');
    assert.equal(classifyItdCodeOrDescription('TDS-194S', 'Virtual digital asset').bucket, 'vda-393-194s');
    assert.equal(classifyItdCodeOrDescription('TCS-206C', 'Tax collected at source').bucket, 'tcs-394-206c');
    assert.equal(classifyItdCodeOrDescription('SFT-004', 'Purchase of mutual fund units').bucket, 'sft004-info');
    assert.equal(classifyItdCodeOrDescription('SFT-005', 'Fixed deposit interest').bucket, 'interest-393-194a');
    assert.equal(classifyItdCodeOrDescription('SFT-015', 'Dividend received').bucket, 'dividend-393-194');
    assert.equal(classifyItdCodeOrDescription('SFT-016', 'Interest from savings bank').bucket, 'savings-interest-sft016');
    assert.equal(classifyItdCodeOrDescription('SFT-017', 'Sale of securities (short term)').bucket, 'capital-gains-sft');
    assert.equal(classifyItdCodeOrDescription('SFT-018', 'Sale of securities (long term)').bucket, 'capital-gains-sft');
    assert.equal(classifyItdCodeOrDescription('', 'Interest from income tax refund (Section 244A)').bucket, 'it-refund-244a');
    assert.equal(classifyItdCodeOrDescription('TDS-999Z', 'New future category').bucket, 'unrecognized');
  });
});

describe('Dual-Act AIS JSON Parser', () => {
  it('parses mixed 2025 Act + 1961 Act JSON with refund interest, winnings, EPF, TCS, and learned override', () => {
    __resetLearnedParsersMemoryForTests();
    recordLearnedJsonCode('SFT-088', 'otherSources.fdRdBondInterest');

    const payload = {
      taxYear: '2026-27',
      assessmentYear: '2027-28',
      aisSummary: {
        tdsTcsInfo: [
          { infoCode: 'TDS-392', description: 'Salary received', reportedValue: 18_00_000, tdsDeducted: 2_10_000 },
          { infoCode: 'TDS-393(1)[Table: S.No. 4]', description: 'Income received in respect of units of mutual funds', reportedValue: 12_500, tdsDeducted: 1_250 },
          { infoCode: 'TDS-393(1)[Table: S.No. 6(iii)]', description: 'Commission or brokerage', reportedValue: 50_000, tdsDeducted: 2_500 },
          { infoCode: 'TDS-393(1)[Table: S.No. 7]', description: 'Dividend received', reportedValue: 8_000, tdsDeducted: 800 },
          { infoCode: 'TDS-393(1)[Table: S.No. 9]', description: 'Winnings from online games', reportedValue: 20_000, tdsDeducted: 6_000 },
          { infoCode: 'TDS-192A', description: 'EPF premature withdrawal', reportedValue: 1_00_000, tdsDeducted: 10_000 },
          { infoCode: 'TDS-194', description: 'Dividend', reportedValue: 4_000, tdsDeducted: 400 },
          { infoCode: 'TCS-394', description: 'Tax collected at source', reportedValue: 15_000, taxCollected: 15 },
          { infoCode: 'SFT-016', description: 'Interest from savings bank', reportedValue: 9_200 },
          { infoCode: 'SEC-244A', description: 'Interest from income tax refund', reportedValue: 1_850 },
          { infoCode: 'SFT-088', description: 'Learned custom interest', reportedValue: 3_300 },
          { infoCode: 'TDS-998X', description: 'Unknown future levy', reportedValue: 7_700 },
        ],
      },
    };

    const res = parseAisJsonText(JSON.stringify(payload), 'Mixed_DualAct_AIS.json');
    assert.equal(res.ok, true);
    if (!res.ok) return;

    const salaryRow = res.preview.rows.find((r) => r.targetField === 'salary.basicDa');
    assert.equal(salaryRow?.amount, 18_00_000);
    assert.equal(salaryRow?.selected, false);

    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 2_20_000); // 210k + 10k EPF
    assert.equal(res.preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount, 24_500); // 12.5k MF + 8k + 4k
    assert.equal(res.preview.rows.find((r) => r.targetField === 'business.grossReceipts44ADA')?.amount, 50_000);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'otherSources.savingsInterest')?.amount, 9_200);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'otherSources.itRefundInterest')?.amount, 1_850);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsOther')?.amount, 10_950); // 1250 + 2500 + 800 + 6000 + 400
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 15);
    assert.equal(res.preview.rows.find((r) => r.sectionTag === 'LEARNED · SFT-088')?.amount, 3_300);

    const unmapped = res.preview.rows.find((r) => r.unmappedCodeKey === 'TDS-998X');
    assert.ok(unmapped);
    assert.equal(unmapped?.selected, false);
    assert.equal(unmapped?.amount, 7_700);

    assert.ok(res.preview.caNotes?.some((n) => n.includes('115BB / 115BBJ')));
    assert.ok(res.preview.caNotes?.some((n) => n.includes('192A')));
  });
});

describe('Dual-Act AIS / TIS PDF Geometry & Summary-vs-Detail Guard', () => {
  it('handles dynamic X headers, wrapped 393(1) descriptions, small amounts, zero TDS, Inactive/Duplicate skipping, and TCS-394 override', () => {
    const items = [
      // Header row for summary table
      { page: 1, x: 40, y: 780, str: 'Tax Year 2026-27' },
      { page: 1, x: 40, y: 750, str: 'Information Code' },
      { page: 1, x: 160, y: 750, str: 'Information Description' },
      { page: 1, x: 390, y: 750, str: 'Count' },
      { page: 1, x: 470, y: 750, str: 'Amount' },

      // Summary row: TDS-392 with 6 count and 3,22,310 amount
      { page: 1, x: 40, y: 720, str: 'TDS-392' },
      { page: 1, x: 160, y: 720, str: 'Salary received' },
      { page: 1, x: 390, y: 720, str: '6' },
      { page: 1, x: 470, y: 720, str: '3,22,310' },

      // Detail table headers under TDS-392
      { page: 1, x: 40, y: 695, str: 'Date' },
      { page: 1, x: 140, y: 695, str: 'Deductor' },
      { page: 1, x: 300, y: 695, str: 'Status' },
      { page: 1, x: 400, y: 695, str: 'Amount Paid/Credited' },
      { page: 1, x: 500, y: 695, str: 'Tax Deducted' },

      // Active detail rows (should NOT double-count 50,000 into grossSalary; only extract non-zero Tax Deducted)
      { page: 1, x: 40, y: 675, str: '01/04/2026' },
      { page: 1, x: 140, y: 675, str: 'ACME LTD' },
      { page: 1, x: 300, y: 675, str: 'Active' },
      { page: 1, x: 400, y: 675, str: '50,000' },
      { page: 1, x: 500, y: 675, str: '0' },

      { page: 1, x: 40, y: 655, str: '01/05/2026' },
      { page: 1, x: 140, y: 655, str: 'ACME LTD' },
      { page: 1, x: 300, y: 655, str: 'Active' },
      { page: 1, x: 400, y: 655, str: '50,000' },
      { page: 1, x: 500, y: 655, str: '4,500' },

      // Inactive and Duplicate rows must be completely ignored
      { page: 1, x: 40, y: 635, str: '01/06/2026' },
      { page: 1, x: 140, y: 635, str: 'ACME LTD' },
      { page: 1, x: 300, y: 635, str: 'Inactive' },
      { page: 1, x: 400, y: 635, str: '50,000' },
      { page: 1, x: 500, y: 635, str: '9,999' },

      { page: 1, x: 40, y: 615, str: '01/07/2026' },
      { page: 1, x: 140, y: 615, str: 'ACME LTD' },
      { page: 1, x: 300, y: 615, str: 'Duplicate' },
      { page: 1, x: 400, y: 615, str: '50,000' },
      { page: 1, x: 500, y: 615, str: '8,888' },

      // Wrapped multi-line summary row with embedded section citations & small 2-3 digit amount
      { page: 1, x: 40, y: 580, str: 'TDS-393(1)[Table: S.No. 4]' },
      { page: 1, x: 160, y: 580, str: 'Income received in respect of units' },
      { page: 1, x: 160, y: 565, str: 'of mutual funds (Section 393(1) [Table: S.No. 4(i)])' },
      { page: 1, x: 390, y: 565, str: '2' },
      { page: 1, x: 470, y: 565, str: '157' },

      // Small 2-digit dividend summary row
      { page: 1, x: 40, y: 535, str: 'TDS-393(1)[Table: S.No. 7]' },
      { page: 1, x: 160, y: 535, str: 'Dividend received' },
      { page: 1, x: 390, y: 535, str: '1' },
      { page: 1, x: 470, y: 535, str: '45' },

      // Small child row under dividend with 0 TDS
      { page: 1, x: 40, y: 515, str: '15/06/2026' },
      { page: 1, x: 140, y: 515, str: 'INFY LTD' },
      { page: 1, x: 300, y: 515, str: 'Active' },
      { page: 1, x: 400, y: 515, str: '45' },
      { page: 1, x: 500, y: 515, str: '0' },

      // TCS-394 summary shows gross 15,000, while Active child row carries actual taxCollected = 15
      { page: 1, x: 40, y: 480, str: 'TCS-394' },
      { page: 1, x: 160, y: 480, str: 'Tax collected at source' },
      { page: 1, x: 390, y: 480, str: '1' },
      { page: 1, x: 470, y: 480, str: '15,000' },

      { page: 1, x: 40, y: 460, str: '10/08/2026' },
      { page: 1, x: 140, y: 460, str: 'FOREX BANK' },
      { page: 1, x: 300, y: 460, str: 'Active' },
      { page: 1, x: 400, y: 460, str: '15,000' },
      { page: 1, x: 500, y: 460, str: '15' },

      // Interest on Income Tax Refund (Section 244A)
      { page: 1, x: 40, y: 430, str: 'Interest from income tax refund (Section 244A) 164' },
    ];

    const preview = extractAisOr26AsFromTextItems(items, 'AIS_TY2026_27.pdf');
    assert.equal(preview.assessmentYear, 'AY 2027-28');

    const salaryRow = preview.rows.find((r) => r.targetField === 'salary.basicDa');
    assert.equal(salaryRow?.amount, 3_22_310);
    assert.equal(salaryRow?.selected, false);

    assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 4_500);
    assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount, 202); // 157 + 45, zero double-count
    assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 15);
    assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.itRefundInterest')?.amount, 164);
  });

  it('preserves Form 26AS Part III TCS-394 rows >= 50,000 when no child detail rows exist', () => {
    const items = [
      { page: 1, x: 40, y: 780, str: 'PART-III Details of Tax Collected at Source' },
      { page: 1, x: 40, y: 750, str: 'TCS-394 OVERSEAS TOUR PACKAGE 65,000.00' },
    ];
    const preview = extractAisOr26AsFromTextItems(items, 'Form26AS_2027.pdf');
    assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 65_000);
  });
});

describe('Dual-Act TRACES Form 26AS Text Parser', () => {
  it('parses 2025 Act (392, 393, 394) alongside 1961 Act (192A, 193, 194K, 194BA) rows', () => {
    const txt = [
      'Assessment Year^2027-28',
      'PART-I - Details of Tax Deducted at Source',
      '1^EMPLOYER^392^2026-06-30^180000^180000',
      '2^EPFO^192A^2026-07-15^50000^5000',
      '3^BOND CORP^193^2026-08-01^20000^2000',
      '4^MF HOUSE^194K^2026-08-15^15000^1500',
      '5^GAME APP^194BA^2026-09-01^10000^3000',
      '6^TECH LTD^393^2026-09-10^40000^4000',
      'PART-III - Details of Tax Collected at Source',
      '1^TRAVEL^394^2026-10-01^12000',
    ].join('\n');

    const res = parseForm26AsText(txt, 'TRACES_DualAct.txt');
    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 185_000);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsOther')?.amount, 10_500);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 12_000);
  });
});
