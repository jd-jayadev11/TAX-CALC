import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createEmptyTaxState } from '../engine/presets';
import { extractForm16FromTextItems, PdfTextItem } from './form16Parser';
import { parseAisJsonText } from './aisParser';
import { parseItdItrJsonText } from './itrJsonParser';
import { parseZerodhaWorkbook } from './zerodhaParser';
import {
  extractCamsKfintechFromTextItems,
  parseUniversalBrokerBuffer,
} from './universalBrokerParser';
import {
  applyImportPreviewToTaxState,
  applySmartCrossSourceDeduplication,
} from './types';

describe('Import Upgrade Phase 1 — Form 16 Retirement, 16(ii), Guard & tds1Patch', () => {
  it('extracts Sec 10(10) gratuity, Sec 10(10AA) leave encashment, Sec 16(ii) entertainment, and tds1Patch', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 40, y: 780, str: 'Name and address of the Employer: ORBIT TECH PVT LTD' },
      { page: 1, x: 40, y: 750, str: 'TAN of the Deductor: BLRO12345K' },
      { page: 1, x: 40, y: 700, str: 'Total (Rs.)' },
      { page: 1, x: 320, y: 700, str: '22,00,000.00' },
      { page: 1, x: 460, y: 700, str: '2,95,000.00' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 460, y: 740, str: '22,00,000.00' },
      { page: 2, x: 40, y: 710, str: '2. (b) Death-cum-retirement gratuity under section 10(10)' },
      { page: 2, x: 320, y: 710, str: '2,00,000.00' },
      { page: 2, x: 460, y: 710, str: '1,50,000.00' },
      { page: 2, x: 40, y: 685, str: '2. (c) Cash equivalent of leave salary under section 10(10AA)' },
      { page: 2, x: 460, y: 685, str: '75,000.00' },
      { page: 2, x: 40, y: 655, str: '4. (b) Entertainment allowance under section 16(ii)' },
      { page: 2, x: 460, y: 655, str: '5,000.00' },
      { page: 2, x: 40, y: 630, str: '4. (c) Tax on employment under section 16(iii)' },
      { page: 2, x: 460, y: 630, str: '2,400.00' },
    ];

    const preview = extractForm16FromTextItems(items, 'Orbit_Form16.pdf');
    const retireRow = preview.rows.find((r) => r.id === 'f16-retire-exempt');
    const entRow = preview.rows.find((r) => r.id === 'f16-16ii');

    assert.equal(retireRow?.amount, 2_25_000);
    assert.equal(entRow?.amount, 5_000);
    assert.equal(entRow?.informationalOnly, true);
    assert.deepEqual(preview.tds1Patch, {
      tan: 'BLRO12345K',
      employerName: 'ORBIT TECH PVT LTD',
      incomeChargeableSal: 22_00_000,
      tdsDeducted: 2_95_000,
    });
    assert.equal(preview.tds1RowsPatch?.length, 1);

    const state = applyImportPreviewToTaxState(
      createEmptyTaxState(),
      preview,
      new Set(preview.rows.map((r) => r.id)),
      'replace',
    );
    assert.equal(state.taxesPaid.tds1Rows?.length, 1);
    assert.equal(state.taxesPaid.tds1Rows?.[0].tan, 'BLRO12345K');
  });

  it('guards against HRA/LTA exemption exceeding Gross Salary 17(1)', () => {
    const items: PdfTextItem[] = [
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 460, y: 740, str: '5,00,000.00' },
      { page: 2, x: 40, y: 710, str: '2. (e) House rent allowance under section 10(13A)' },
      { page: 2, x: 460, y: 710, str: '9,50,000.00' },
    ];
    const preview = extractForm16FromTextItems(items, 'Guarded_Form16.pdf');
    assert.equal(preview.rows.find((r) => r.id === 'f16-hra'), undefined);
    assert.ok(preview.caNotes?.some((n) => n.includes('exceeded Gross Salary')));
  });
});

describe('Import Upgrade Phase 1 — Universal Broker & CAMS/KFintech PDF', () => {
  it('reconstructs CAMS/KFintech PDF reading order and extracts gains & losses without double-counting', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 420, y: 700, str: '1,25,000.00' },
      { page: 1, x: 40, y: 700, str: 'Equity Mutual Fund Short Term Capital Gain' },
      { page: 1, x: 40, y: 675, str: 'Equity Mutual Fund Long Term Capital Gain' },
      { page: 1, x: 420, y: 675, str: '2,40,000.00' },
      { page: 1, x: 40, y: 650, str: 'Debt Mutual Fund Short Term (50AA)' },
      { page: 1, x: 420, y: 650, str: '42,000.00' },
      { page: 1, x: 40, y: 625, str: 'Gold Fund Long Term Gain' },
      { page: 1, x: 420, y: 625, str: '60,000.00' },
      { page: 1, x: 40, y: 600, str: 'Equity Short Term Capital Loss' },
      { page: 1, x: 420, y: 600, str: '(12,345.00)' },
      { page: 1, x: 40, y: 575, str: 'Long Term Capital Loss' },
      { page: 1, x: 420, y: 575, str: '-18,500.00' },
    ];

    const preview = extractCamsKfintechFromTextItems(items, 'CAMS_Test.pdf', 'hash123');
    const byTarget = (t: string) => preview.rows.find((r) => r.targetField === t)?.amount ?? 0;

    assert.equal(byTarget('capitalGains.stcg111A'), 1_25_000);
    assert.equal(byTarget('capitalGains.ltcg112A'), 2_40_000);
    assert.equal(byTarget('capitalGains.debtAndOtherStcg'), 42_000);
    assert.equal(byTarget('capitalGains.otherLtcg112'), 60_000);
    assert.equal(byTarget('capitalGains.stcl'), 12_345);
    assert.equal(byTarget('capitalGains.ltcl'), 18_500);
  });

  it('deduplicates repeated charge rows, falls back to Sell-Buy, uses Holding Days, and emits schedule112APatch', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Groww Capital Gains Statement'],
        ['Stock Name', 'ISIN', 'Buy Value', 'Sell Value', 'Holding Days'],
        ['INFY', 'INE009A01021', 1_00_000, 1_85_000, 500],
      ]),
      'Stocks',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Contract', 'Realised P&L'],
        ['NIFTY26SEP25000CE', 50_000],
        ['Charges Breakdown', 'Amount'],
        ['Brokerage', 1_200],
        ['Brokerage (Duplicate)', 1_200],
        ['STT', 800],
        ['GST', 200],
      ]),
      'F&O',
    );
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const outcome = await parseUniversalBrokerBuffer(buf, 'Groww_Test.xlsx');
    assert.equal(outcome.status, 'ok');
    if (outcome.status !== 'ok') return;

    const ltcg = outcome.preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A')?.amount;
    const fnoCharges = outcome.preview.rows.find((r) => r.targetField === 'business.fnoExpenses')?.amount;
    assert.equal(ltcg, 85_000);
    assert.equal(fnoCharges, 2_200);
    assert.deepEqual(outcome.preview.schedule112APatch, {
      isinCode: 'INE009A01021',
      shareName: 'INFY',
      totalSaleValue: 1_85_000,
      totalCostValue: 1_00_000,
      fmv31Jan2018: undefined,
    });
  });

  it('zerodhaParser emits CONSOLIDATED EQUITY LTCG schedule112APatch for multiple scrips', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Buy Value', 'Sell Value', 'Taxable Profit'],
        ['TCS', 'INE467B01029', '2022-01-10', '2026-08-20', 2_00_000, 3_50_000, 1_50_000],
        ['INFY', 'INE009A01021', '2023-02-01', '2026-10-15', 1_00_000, 1_90_000, 90_000],
      ]),
      'Equity',
    );
    const preview = parseZerodhaWorkbook(wb, 'Zerodha_112A.xlsx');
    assert.equal(preview.schedule112APatch?.shareName, 'CONSOLIDATED EQUITY LTCG');
    assert.equal(preview.schedule112APatch?.totalSaleValue, 5_40_000);
    assert.equal(preview.schedule112APatch?.totalCostValue, 3_00_000);
  });
});

describe('Import Upgrade Phase 1 — AIS, ITD Prefill Structured Rows & Deduplication', () => {
  it('aisParser handles infoCat/infoSubCat/tsAmt/repAmt, 194S VDA, 194I Rent, and SFT-004 alert only', () => {
    const payload = JSON.stringify({
      aisEntries: [
        { infoCat: 'SFT-016', infoSubCat: 'Savings Bank Interest', tsAmt: 14_000, repAmt: 14_000 },
        { infoCat: 'TDS-194S', infoSubCat: 'Transfer of Virtual Digital Asset', tdsDeducted: 3_500 },
        { infoCat: 'TDS-194I', infoSubCat: 'Rent Received', tdsDeducted: 12_000 },
        { infoCat: 'SFT-004', infoSubCat: 'Purchase of Mutual Fund Units', repAmt: 5_00_000 },
      ],
    });
    const parsed = parseAisJsonText(payload, 'AIS_VDA_Test.json');
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.preview.rows.find((r) => r.targetField === 'otherSources.savingsInterest')?.amount, 14_000);
    assert.equal(parsed.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsOther')?.amount, 15_500);
    assert.equal(parsed.preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A'), undefined);
    assert.ok(parsed.preview.caNotes?.some((n) => n.includes('Schedule VDA')));
    assert.ok(parsed.preview.caNotes?.some((n) => n.includes('194I')));
    assert.ok(parsed.preview.caNotes?.some((n) => n.includes('SFT-004')));
  });

  it('itrJsonParser populates structured TDS1/TDS2/TCS/Challan rows and deduplicates in add mode', () => {
    const json = JSON.stringify({
      ITR: {
        ITR2: {
          ScheduleTDS1: {
            TDSonSalary: [
              {
                EmployerOrDeductorOrCollectDetl: { TAN: 'BLRA11111A', EmployerOrDeductorOrCollecterName: 'Acme Corp' },
                IncChrgSal: 15_00_000,
                TotalTDSSal: 1_50_000,
              },
            ],
          },
          ScheduleTDS2: {
            TDSonOthThanSal: [
              {
                DeductorTANAddDtls: { TAN: 'MUMV22222B', DeductorName: 'CoinX Exchange' },
                Section: '194S',
                GrossAmount: 2_00_000,
                TotTDSOnAmtPaid: 2_000,
                DeductedYr: '2026',
              },
              {
                DeductorTANAddDtls: { TAN: 'DELR33333C', DeductorName: 'Metro Office Ltd' },
                Section: '194I',
                GrossAmount: 3_00_000,
                TotTDSOnAmtPaid: 30_000,
                DeductedYr: '2026',
              },
            ],
          },
          ScheduleTCS: {
            TCS: [
              {
                EmployerOrDeductorOrCollectDetl: { TAN: 'MUMT44444D', EmployerOrDeductorOrCollecterName: 'AutoDealer' },
                GrossAmount: 10_00_000,
                TotalTCS: 10_000,
                AmtTCSClaimedThisYear: 10_000,
              },
            ],
          },
          ScheduleIT: {
            TaxPayment: [
              { BSRCode: '0510308', DateDep: '2026-09-14', SrlNoOfChaln: '48120', Amt: 40_000 },
            ],
          },
        },
      },
    });

    const parsed = parseItdItrJsonText(json, 'ITD_Structured.json');
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    assert.equal(parsed.preview.tds1RowsPatch?.[0].tan, 'BLRA11111A');
    assert.equal(parsed.preview.tds2RowsPatch?.length, 2);
    assert.equal(parsed.preview.tcsRowsPatch?.[0].tan, 'MUMT44444D');
    assert.equal(parsed.preview.challanRowsPatch?.[0].depositDate, '14-Sep-2026');
    assert.ok(parsed.preview.caNotes?.some((n) => n.includes('194S')));

    const allIds = new Set(parsed.preview.rows.map((r) => r.id));
    const s1 = applyImportPreviewToTaxState(createEmptyTaxState(), parsed.preview, allIds, 'replace');
    const s2 = applyImportPreviewToTaxState(s1, parsed.preview, allIds, 'add');

    assert.equal(s2.taxesPaid.tds1Rows?.length, 1);
    assert.equal(s2.taxesPaid.tds2Rows?.length, 2);
    assert.equal(s2.taxesPaid.tcsRows?.length, 1);
    assert.equal(s2.taxesPaid.challanRows?.length, 1);
  });

  it('applySmartCrossSourceDeduplication unchecks duplicate AIS rows when Form 16 & Broker data exist', () => {
    const state = createEmptyTaxState();
    state.employers[0].basicDa = 20_00_000;
    state.taxesPaid.tdsSalary = 2_50_000;
    state.otherSources.dividends = 40_000;
    state.capitalGains.stcg111A = 80_000;
    state.capitalGains.ltcg112A = 1_50_000;

    const ais = parseAisJsonText(
      JSON.stringify({
        aisSummary: [
          { infoCode: 'TDS-192', description: 'Salary', reportedValue: 20_00_000, tdsDeducted: 2_50_000 },
          { infoCode: 'SFT-015', description: 'Dividend', reportedValue: 40_000 },
          { infoCode: 'SFT-016', description: 'Savings Bank Interest', reportedValue: 18_000 },
          { infoCode: 'SFT-017', description: 'Short Term Capital Gain Equity', reportedValue: 80_000 },
          { infoCode: 'SFT-018', description: 'Long Term Capital Gain 112A', reportedValue: 1_50_000 },
        ],
      }),
      'AIS_Dedup.json',
    );
    assert.equal(ais.ok, true);
    if (!ais.ok) return;

    const deduped = applySmartCrossSourceDeduplication(ais.preview, state);
    assert.equal(deduped.rows.find((r) => r.id === 'ais-tds-192')?.selected, false);
    assert.equal(deduped.rows.find((r) => r.id === 'ais-dividends')?.selected, false);
    assert.equal(deduped.rows.find((r) => r.id === 'ais-stcg-111a')?.selected, false);
    assert.equal(deduped.rows.find((r) => r.id === 'ais-ltcg-112a')?.selected, false);
    assert.equal(deduped.rows.find((r) => r.id === 'ais-savings')?.selected, true);
    assert.ok(deduped.caNotes && deduped.caNotes.length > 0);
  });
});
