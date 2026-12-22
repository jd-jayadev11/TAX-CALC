import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import { calculateTaxes } from './taxEngine';
import { extractForm16FromTextItems, PdfTextItem } from '../parsers/form16Parser';
import { parseAisJsonText } from '../parsers/aisParser';
import { normalizeExcelDate, parseZerodhaWorkbook } from '../parsers/zerodhaParser';
import {
  detectBrokerSignature,
  parseCamsKfintechPdfFile,
  parseUniversalBrokerBuffer,
} from '../parsers/universalBrokerParser';
import { applyImportPreviewToTaxState } from '../parsers/types';
import {
  getScheduleEntry,
  getSchemaForForm,
  isReadonlyFormulaKey,
} from '../extension/itdSchemaRegistry';
import {
  buildSignedAutofillPayload,
  computePayloadChecksum,
  verifySignedPayload,
} from '../extension/autofillEngine';
import { buildExtensionPackageFiles } from '../extension/extensionPackager';

describe('Stage 7 — Upgraded Form 16 TRACES Extraction & Mapping', () => {
  it('extracts Sec 17(3), LTA 10(5), TAN, AY, 80E, 80G, 80TTA and handles 2-line wrapped rows + Nil cells', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 40, y: 780, str: 'Name and address of the Employer' },
      { page: 1, x: 40, y: 765, str: 'ACME FINTECH SOLUTIONS PVT LTD' },
      { page: 1, x: 40, y: 740, str: 'TAN of the Deductor: BLRA12345B' },
      { page: 1, x: 40, y: 720, str: 'Assessment Year 2027-28' },
      { page: 1, x: 40, y: 680, str: 'Total Tax Deducted / Remitted' },
      { page: 1, x: 420, y: 680, str: '2,84,500.00' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 420, y: 740, str: '20,00,000.00' },
      { page: 2, x: 40, y: 710, str: '1. (b) Value of perquisites under section 17(2)' },
      { page: 2, x: 420, y: 710, str: 'Nil' },
      { page: 2, x: 40, y: 680, str: '1. (c) Profits in lieu of salary under section 17(3)' },
      { page: 2, x: 40, y: 666, str: '(Severance & joining compensation)' },
      { page: 2, x: 420, y: 652, str: '1,25,000.00' },
      { page: 2, x: 40, y: 620, str: '2. (a) Travel concession or assistance under section 10(5)' },
      { page: 2, x: 420, y: 620, str: '40,000.00' },
      { page: 2, x: 40, y: 595, str: '2. (e) House rent allowance under section 10(13A)' },
      { page: 2, x: 420, y: 595, str: '2,40,000.00' },
      { page: 2, x: 40, y: 565, str: '10. (a) Section 80C' },
      { page: 2, x: 420, y: 565, str: '1,50,000.00' },
      { page: 2, x: 40, y: 540, str: '10. (f) Interest on loan taken for higher education under section 80E' },
      { page: 2, x: 420, y: 540, str: '65,000.00' },
      { page: 2, x: 40, y: 515, str: '10. (g) Donations to certain funds under section 80G' },
      { page: 2, x: 420, y: 515, str: '30,000.00' },
      { page: 2, x: 40, y: 490, str: '10. (h) Interest on deposits in savings account under section 80TTA' },
      { page: 2, x: 420, y: 490, str: '10,000.00' },
    ];

    const preview = extractForm16FromTextItems(items, 'Acme_Form16.pdf');
    assert.equal(preview.deductorTan, 'BLRA12345B');
    assert.equal(preview.assessmentYear, 'AY 2027-28');
    assert.ok(preview.caNotes && preview.caNotes.some((n) => n.includes('BLRA12345B')));

    const allIds = new Set(preview.rows.map((r) => r.id));
    const merged = applyImportPreviewToTaxState(createEmptyTaxState(), preview, allIds, 'replace');

    assert.equal(merged.employers[0].profitsInLieu, 1_25_000);
    assert.equal(merged.employers[0].ltaExempt, 40_000);
    assert.equal(merged.employers[0].hraReceived, 2_40_000);
    assert.equal(
      merged.employers[0].basicDa + merged.employers[0].hraReceived + merged.employers[0].ltaExempt,
      20_00_000,
    );
    assert.equal(merged.employers[0].perquisites, 0);
    assert.equal(merged.deductions.educationLoan80E, 65_000);
    assert.equal(merged.deductions.donations80G_50, 30_000);
    assert.equal(merged.reconciliation?.form16?.deductorTan, 'BLRA12345B');
    assert.equal(merged.reconciliation?.form16?.sec10Exempt, 2_80_000);
    assert.ok(preview.rows.find((r) => r.id === 'f16-80tta-ttb')?.informationalOnly);
  });
});

describe('Stage 7 — Upgraded Zerodha & Universal Broker Parsers', () => {
  it('separates STCL/LTCL, handles parenthesized negatives, and routes Gold FoF >24m to Sec 112', () => {
    const wb = XLSX.utils.book_new();
    const eqRows = [
      ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Category', 'Taxable Profit'],
      ['TCS', 'INE467B01029', '2026-04-01', '2026-08-10', 'Short Term STCG', 80_000],
      ['WIPRO', 'INE075A01022', '2026-05-01', '2026-09-10', 'Short Term STCG', '(22,500.00)'],
      ['INFY', 'INE009A01021', '2023-02-01', '2026-10-12', 'Long Term LTCG', 1_50_000],
      ['SBIN', 'INE062A01020', '2023-03-01', '2026-11-15', 'Long Term LTCG', -35_000],
      ['ZERO_ROW', 'INE000A00001', '2026-05-01', '2026-06-01', 'Short Term STCG', 0],
    ];
    const mfRows = [
      ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Category', 'Taxable Profit'],
      ['Nippon India Gold Savings FoF', 'INF204K01XX1', '2023-05-01', '2026-10-01', 'Long Term LTCG', 92_000],
      ['HDFC Corporate Bond Debt MF', 'INF179K01YY2', '2024-06-01', '2026-11-01', 'Debt 50AA', 41_000],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eqRows), 'Equity');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mfRows), 'Mutual Funds');

    const preview = parseZerodhaWorkbook(wb, 'Zerodha_Loss_Test.xlsx');
    const byTarget = (t: string) => preview.rows.find((r) => r.targetField === t)?.amount ?? 0;

    assert.equal(byTarget('capitalGains.stcg111A'), 80_000);
    assert.equal(byTarget('capitalGains.stcl'), 22_500);
    assert.equal(byTarget('capitalGains.ltcg112A'), 1_50_000);
    assert.equal(byTarget('capitalGains.ltcl'), 35_000);
    assert.equal(byTarget('capitalGains.otherLtcg112'), 92_000);
    assert.equal(byTarget('capitalGains.debtAndOtherStcg'), 41_000);
    assert.equal(preview.parsedTradeCount, 6);
    assert.equal(preview.skippedRowsCount, 1);
    assert.ok(preview.caNotes?.some((n) => n.includes('6 distinct ISINs')));
  });

  it('detects new broker signatures and prevents cross-sheet charge double-counting', async () => {
    const makeWb = (title: string) => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.aoa_to_sheet([[title], ['Scrip Name', 'Short Term', 'Long Term'], ['TCS', 10_000, 0]]),
        'Summary',
      );
      return wb;
    };

    assert.equal(detectBrokerSignature(makeWb('Dhan Tax P&L'), 'Dhan_FY26.xlsx'), 'upstox-angel-icici');
    assert.equal(detectBrokerSignature(makeWb('INDmoney Capital Gains'), 'INDmoney.xlsx'), 'upstox-angel-icici');
    assert.equal(detectBrokerSignature(makeWb('Kuvera Capital Gains'), 'kuvera_cg.csv'), 'cams-kfintech');
    assert.equal(detectBrokerSignature(makeWb('Coin by Zerodha'), 'coin_mf.xlsx'), 'zerodha');
    assert.equal(detectBrokerSignature(makeWb('Kotak Neo Report'), 'kotak.xlsx'), 'upstox-angel-icici');
    assert.equal(detectBrokerSignature(makeWb('HDFC Sky Tax P&L'), 'hdfc_sky.xlsx'), 'upstox-angel-icici');
    assert.equal(detectBrokerSignature(makeWb('Motilal Oswal Report'), 'motilal.xlsx'), 'upstox-angel-icici');
    assert.equal(detectBrokerSignature(makeWb('5paisa Tax P&L'), '5paisa.xlsx'), 'upstox-angel-icici');

    // Cross-sheet charge de-duplication check (Equity sheet mentions brokerage row, F&O sheet holds real charges table)
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Dhan Tax P&L Report'],
        ['Scrip Name', 'Buy Date', 'Sell Date', 'Realised P&L'],
        ['INFY', '2026-01-10', '2026-08-10', 55_000],
        ['Brokerage', 999],
      ]),
      'Equity',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Contract', 'Realised P&L', 'Charges'],
        ['NIFTY26SEP25000CE', 80_000, 1_500],
        ['Charges Breakdown', 'Amount'],
        ['Brokerage', 2_000],
        ['STT', 1_000],
      ]),
      'F&O',
    );
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const outcome = await parseUniversalBrokerBuffer(buf, 'Dhan_MultiSheet_FY26_27.xlsx');
    assert.equal(outcome.status, 'ok');
    if (outcome.status === 'ok') {
      assert.equal(outcome.preview.detectedBroker, 'Dhan Tax P&L');
      const fnoExp = outcome.preview.rows.find((r) => r.targetField === 'business.fnoExpenses')?.amount ?? 0;
      assert.equal(fnoExp, 3_000, 'Must read F&O charges table once without adding Equity brokerage or row charges');
    }

    assert.equal(parseCamsKfintechPdfFile.length, 2); // (file, password?)
  });
});

describe('Stage 7 — Automated ITR-2 & ITR-3 Autofill Schema, Payload & Extension Parity', () => {
  it('verifies ITR-2 and ITR-3 registry entries, readonly guards, and schema directives', () => {
    const itr2Schema = getSchemaForForm('ITR-2');
    const itr3Schema = getSchemaForForm('ITR-3');

    assert.ok(itr2Schema.some((s) => s.itdScheduleName === 'ScheduleCGFor23'));
    assert.ok(!itr2Schema.some((s) => s.itdScheduleName === 'ManufacturingAccount'));
    assert.ok(itr3Schema.some((s) => s.itdScheduleName === 'ManufacturingAccount'));
    assert.ok(itr3Schema.some((s) => s.itdScheduleName === 'TradingAccount'));
    assert.ok(getScheduleEntry('ITR-3', 'profitLoss'));
    assert.equal(isReadonlyFormulaKey('ITR-2', 'Schedule80C.Total80C'), true);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'ScheduleAL.TotalAssets'), true);
  });

  it('builds valid signed payloads and verifies checksum parity with MV3 extension packager across DEMO_PERSONAS', () => {
    const files = buildExtensionPackageFiles();
    const contentJs = files.find((f) => f.path.endsWith('contentScript.js'))?.content ?? '';
    const popupJs = files.find((f) => f.path.endsWith('popup.js'))?.content ?? '';
    assert.ok(contentJs.includes('clickGateAndWait'));
    assert.ok(contentJs.includes('READONLY_FORMULA_KEYS'));
    assert.ok(popupJs.includes('TAX_CALC_LOAD_SIGNED_PAYLOAD'));

    for (const persona of DEMO_PERSONAS) {
      const result = calculateTaxes(persona.state);
      const payload = buildSignedAutofillPayload(persona.state, result, persona.label);
      const check = verifySignedPayload(payload);
      assert.equal(check.ok, true, `Payload verification failed for persona ${persona.id}`);
      assert.equal(payload.checksum, computePayloadChecksum(payload));
      assert.ok(payload.scheduleDirectives && payload.scheduleDirectives.length > 0);
      assert.equal(typeof payload.oracleAssertions, 'object');
      assert.ok(payload.oracleAssertions !== null);
    }
  });
});

describe('Stage 7 — Regression Tests: Edge-Case Parsers & Add-Mode Reconciliation Merge', () => {
  it('aisParser extracts SFT-017/018, TDS-192 gross salary, TCS-206C, handles parenthesized negatives, and avoids double-counting', () => {
    const sampleAis = JSON.stringify({
      assessmentYear: '2027-28',
      aisSummary: [
        { infoCode: 'TDS-192', description: 'Salary', reportedValue: '24,00,000', tdsDeducted: '3,20,000' },
        { infoCode: 'SFT-017', description: 'Short Term Capital Gain Equity', reportedValue: '85,000' },
        { infoCode: 'SFT-018', description: 'Long Term Capital Gain 112A', reportedValue: '1,60,000' },
        { infoCode: 'TCS-206C', description: 'Tax Collected at Source', tdsDeducted: '12,500' },
        { infoCode: 'SFT-015', description: 'Dividend received', reportedValue: '18,000' },
        { infoCode: 'SFT-015', description: 'Dividend reversal', reportedValue: '(2,000)' },
      ],
    });

    const parsed = parseAisJsonText(sampleAis, 'AIS_FY26_27.json');
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const byTarget = (t: string) => parsed.preview.rows.find((r) => r.targetField === t);
    assert.equal(parsed.preview.assessmentYear, 'AY 2027-28');
    assert.equal(byTarget('capitalGains.stcg111A')?.amount, 85_000);
    assert.equal(byTarget('capitalGains.ltcg112A')?.amount, 1_60_000);
    assert.equal(byTarget('taxesPaid.tdsSalary')?.amount, 3_20_000);
    assert.equal(byTarget('taxesPaid.tcsCollected')?.amount, 12_500);
    assert.equal(byTarget('otherSources.dividends')?.amount, 18_000);
    const grossRow = parsed.preview.rows.find((r) => r.id.includes('salary-gross') || r.label.toLowerCase().includes('gross salary'));
    assert.equal(grossRow?.amount, 24_00_000);
    assert.equal(grossRow?.selected, false, 'TDS-192 gross salary should default unchecked so Form 16 stays primary');
  });

  it('form16Parser picks TDS column on dual-column Part A Total (Rs.) row and parses inline employer name + Rs./spaced commas', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 40, y: 780, str: 'Name and address of the Employer: ZENITH LABS PVT LTD' },
      { page: 1, x: 40, y: 740, str: 'TAN of the Deductor: MUMZ99887C' },
      { page: 1, x: 40, y: 690, str: 'Total (Rs.)' },
      { page: 1, x: 300, y: 690, str: 'Rs. 18, 50,000.00' },
      { page: 1, x: 460, y: 690, str: 'INR 2,15,400.00' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 420, y: 740, str: 'Rs. 18, 50,000.00' },
    ];

    const preview = extractForm16FromTextItems(items, 'Zenith_Form16.pdf');
    assert.equal(preview.deductorTan, 'MUMZ99887C');
    assert.ok(preview.entityLabel?.includes('ZENITH LABS'));
    const tdsRow = preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary');
    assert.equal(tdsRow?.amount, 2_15_400, 'Must pick last column (TDS) instead of gross salary paid');
  });

  it('zerodhaParser parses DD-MMM-YYYY dates, prioritizes Gross Dividend, grosses up Net+TDS, and handles blank column A', () => {
    assert.equal(normalizeExcelDate('15-Aug-2026'), '2026-08-15');
    assert.equal(normalizeExcelDate('03 Sep 2026'), '2026-09-03');

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['', 'Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Category', 'Taxable Profit'],
        ['', 'TCS', 'INE467B01029', '01-Apr-2026', '15-Aug-2026', 'Short Term STCG', 50_000],
      ]),
      'Equity',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['', 'Symbol', 'Ex-Date', 'Net Dividend', 'Gross Dividend', 'TDS'],
        ['', 'INFY', '10-Jun-2026', 9_000, 10_000, 1_000],
        ['', 'HDFCBANK', '12-Jul-2026', 4_500, 0, 500],
      ]),
      'Dividends',
    );

    const preview = parseZerodhaWorkbook(wb, 'Zerodha_Div_BlankColA.xlsx');
    const stcg = preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A')?.amount ?? 0;
    const div = preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount ?? 0;
    assert.equal(stcg, 50_000);
    assert.equal(div, 15_000, 'Expected Gross 10,000 + grossed-up (4,500 + 500)');
  });

  it('universalBrokerParser prioritizes Dividend Amount over Dividend Type with DD-MMM-YYYY dates', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Upstox Tax P&L'],
        ['Symbol', 'Dividend Type', 'Ex-Date', 'Dividend Amount', 'TDS'],
        ['RELIANCE', 'Final Dividend', '20-Aug-2026', 7_500, 750],
      ]),
      'Dividends',
    );
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const outcome = await parseUniversalBrokerBuffer(buf, 'Upstox_Div.xlsx');
    assert.equal(outcome.status, 'ok');
    if (outcome.status !== 'ok') return;
    const div = outcome.preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount ?? 0;
    assert.equal(div, 7_500);
  });

  it('applyImportPreviewToTaxState sums form16 reconciliation snapshots in add mode instead of overwriting', () => {
    const itemsA: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'TAN of the Deductor: BLRA11111A' },
      { page: 1, x: 40, y: 700, str: 'Total (Rs.)' },
      { page: 1, x: 300, y: 700, str: '10,00,000.00' },
      { page: 1, x: 460, y: 700, str: '1,00,000.00' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 420, y: 740, str: '10,00,000.00' },
    ];
    const itemsB: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'TAN of the Deductor: MUMB22222B' },
      { page: 1, x: 40, y: 700, str: 'Total (Rs.)' },
      { page: 1, x: 300, y: 700, str: '8,00,000.00' },
      { page: 1, x: 460, y: 700, str: '80,000.00' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 420, y: 740, str: '8,00,000.00' },
    ];

    const pA = extractForm16FromTextItems(itemsA, 'EmpA_Form16.pdf');
    const pB = extractForm16FromTextItems(itemsB, 'EmpB_Form16.pdf');
    const s1 = applyImportPreviewToTaxState(
      createEmptyTaxState(),
      pA,
      new Set(pA.rows.map((r) => r.id)),
      'replace',
    );
    const s2 = applyImportPreviewToTaxState(
      s1,
      pB,
      new Set(pB.rows.map((r) => r.id)),
      'add',
    );

    assert.equal(s2.reconciliation?.form16?.grossSalary, 18_00_000);
    assert.equal(s2.reconciliation?.form16?.tdsTotal, 1_80_000);
    assert.ok(s2.reconciliation?.form16?.deductorTan?.includes('BLRA11111A'));
    assert.ok(s2.reconciliation?.form16?.deductorTan?.includes('MUMB22222B'));
    assert.ok(Boolean(s2.reconciliation?.form16?.sourceLabel));
    assert.ok(s2.reconciliation?.form16?.caNotes?.some((n) => n.includes('BLRA11111A')));
    assert.ok(s2.reconciliation?.form16?.caNotes?.some((n) => n.includes('MUMB22222B')));
  });
});

