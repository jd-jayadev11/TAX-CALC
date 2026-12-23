import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createEmptyTaxState } from './presets';
import { getLegacyTechEquity28, getLegacyFreelancerFno45 } from './legacyTestFixtures';
import { calculateTaxes } from './taxEngine';
import { calculateAdvanceTax } from './advanceTaxEngine';
import { generateAuditChecklist } from './checklistEngine';
import {
  applyCustomColumnMapping,
  classifyMutualFundScheme,
  computeGrandfatheredEquityLtcg,
  detectBrokerSignature,
  parseUniversalBrokerBuffer,
} from '../parsers/universalBrokerParser';
import { parseItdItrJsonText } from '../parsers/itrJsonParser';
import { applyImportPreviewToTaxState } from '../parsers/types';
import {
  buildDraftItrJson,
  buildSchedule112AAndAdvanceTaxCsv,
} from '../exporters/itrExporter';
import {
  decodePlainShareHash,
  encodeProfileToShareHash,
  inspectShareHash,
  unlockEncryptedShareHash,
} from '../utils/zeroServerShare';

function buildWorkbook(sheets: Record<string, unknown[][]>): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return wb;
}

function buildWorkbookArrayBuffer(sheets: Record<string, unknown[][]>): ArrayBuffer {
  const wb = buildWorkbook(sheets);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

// ---------------------------------------------------------------------------
// 1. Universal Multi-Broker & MF Auto-Sniffer + Grandfathering + Sec 50AA
// ---------------------------------------------------------------------------
test('Universal Auto-Sniffer: detects Groww, Upstox/AngelOne, and CAMS/KFintech signatures', () => {
  const growwWb = buildWorkbook({
    'Stocks Capital Gains': [['Groww Invest Tech', 'Stock Name', 'Buy Date', 'Sell Date', 'Realised P&L']],
    'Mutual Fund Capital Gains': [['Scheme Name', 'Purchase Date', 'Redemption Date']],
  });
  assert.equal(detectBrokerSignature(growwWb, 'Groww_CG_2026_27.xlsx'), 'groww');

  const angelWb = buildWorkbook({
    'Realized P&L': [['Angel One Limited', 'Scrip Name', 'Short Term', 'Long Term', 'Realized Gain']],
  });
  assert.equal(detectBrokerSignature(angelWb, 'AngelOne_TaxPnL.xlsx'), 'upstox-angel-icici');

  const camsWb = buildWorkbook({
    'Capital Gains': [['CAMS Consolidated Account Statement', 'Folio No', 'Scheme Name', 'Redemption Date']],
  });
  assert.equal(detectBrokerSignature(camsWb, 'CAMS_MF_CG.xlsx'), 'cams-kfintech');
});

test('CAMS/KFintech MF Classification: Equity (>=65%), Sec 50AA Debt post-Apr 2023, and Gold/FoF >24m', () => {
  // Equity-Oriented MF held > 12 months => Sec 112A
  assert.equal(
    classifyMutualFundScheme({
      schemeName: 'Parag Parikh Flexi Cap Fund Direct Growth',
      buyIso: '2022-04-10',
      sellIso: '2026-08-15',
    }),
    'equity-ltcg',
  );
  // Equity-Oriented MF held <= 12 months => Sec 111A
  assert.equal(
    classifyMutualFundScheme({
      schemeName: 'HDFC Nifty 50 Index Fund Direct',
      buyIso: '2026-01-10',
      sellIso: '2026-08-15',
    }),
    'equity-stcg',
  );
  // Specified Debt MF acquired on/after 1 Apr 2023 => Sec 50AA Slab even if held > 36m
  assert.equal(
    classifyMutualFundScheme({
      schemeName: 'ICICI Prudential Liquid Debt Fund Direct',
      buyIso: '2023-06-15',
      sellIso: '2026-10-10',
    }),
    'debt-50aa',
  );
  // Gold / Overseas FoF held > 24 months => Other LTCG Sec 112 @ 12.5%
  assert.equal(
    classifyMutualFundScheme({
      schemeName: 'Nippon India Gold ETF FoF Direct',
      buyIso: '2023-05-01',
      sellIso: '2026-09-20',
    }),
    'other-non-equity-ltcg',
  );
});

test('Jan 31, 2018 FMV Grandfathering u/s 112A caps effective cost cleanly', () => {
  // Bought before 31 Jan 2018 at ₹1,00,000; FMV on 31 Jan 2018 = ₹2,20,000; Sold for ₹3,00,000 => Gain = ₹80,000
  const grandfathered = computeGrandfatheredEquityLtcg({
    buyIso: '2016-05-10',
    purchaseCost: 100_000,
    saleValue: 300_000,
    fmvJan31_2018: 220_000,
    reportedGain: 200_000,
  });
  assert.equal(grandfathered, 80_000);

  // If sale value (₹1,80,000) is lower than FMV (₹2,20,000), effective cost = max(100k, min(220k, 180k)) = ₹1,80,000 => ₹0 gain
  const capped = computeGrandfatheredEquityLtcg({
    buyIso: '2016-05-10',
    purchaseCost: 100_000,
    saleValue: 180_000,
    fmvJan31_2018: 220_000,
    reportedGain: 80_000,
  });
  assert.equal(capped, 0);
});

test('Universal Broker Parser: parses CAMS workbook with Equity 112A grandfathering, Sec 50AA Debt, and Gold >24m + 5-period quarters', async () => {
  const buf = buildWorkbookArrayBuffer({
    'CAMS Capital Gains': [
      ['CAMS Consolidated Capital Gains Statement FY 2026-27'],
      ['Folio No', 'Scheme Name', 'Purchase Date', 'Sale Date', 'Purchase Value', 'Sale Value', 'FMV 31-Jan-2018', 'Gain'],
      ['10123', 'HDFC Flexi Cap Equity Fund', '2017-02-10', '2026-07-15', 100000, 350000, 200000, 250000],
      ['10124', 'SBI Liquid Debt Fund', '2023-09-01', '2026-10-10', 200000, 245000, 0, 45000],
      ['10125', 'Kotak Gold Fund FoF', '2023-05-01', '2027-01-20', 300000, 420000, 0, 120000],
    ],
  });

  const outcome = await parseUniversalBrokerBuffer(buf, 'CAMS_CG_2026_27.xlsx');
  assert.equal(outcome.status, 'ok');
  if (outcome.status === 'ok') {
    assert.equal(outcome.brokerId, 'cams-kfintech');
    assert.equal(outcome.preview.containsMutualFunds, true);
    assert.ok(outcome.preview.fileHash && outcome.preview.fileHash.length === 64);

    const ltcg112A = outcome.preview.rows.find((i) => i.targetField === 'capitalGains.ltcg112A');
    const debtStcg = outcome.preview.rows.find((i) => i.targetField === 'capitalGains.debtAndOtherStcg');
    const goldLtcg = outcome.preview.rows.find((i) => i.targetField === 'capitalGains.otherLtcg112');

    // Grandfathered gain: 350,000 - max(100,000, min(200,000, 350,000)) = 150,000
    assert.equal(ltcg112A?.amount, 150_000);
    // Sec 50AA debt post-Apr 2023 => slab
    assert.equal(debtStcg?.amount, 45_000);
    // Gold FoF > 24m => 12.5% otherLtcg112
    assert.equal(goldLtcg?.amount, 120_000);
    // Quarterly routing: Jul 15 => Q2 (index 1)
    assert.equal(outcome.preview.quarterlyMatrixPatch?.ltcg112A?.[1], 150_000);
  }
});

test('Custom Column Mapper fallback maps unknown broker CSV cleanly in 4 dropdowns', () => {
  const headers = ['Instrument', 'Holding Bucket', 'Realized Profit', 'Period'];
  const matrix = [
    ['INFY Equity', 'Short Term Equity', '42000', 'Q1'],
    ['TCS Equity', 'Long Term Equity', '185000', 'Q3'],
    ['SGB Gold', 'Long Term Gold', '35000', 'Q4'],
  ];
  const preview = applyCustomColumnMapping(
    {
      fileName: 'Custom_Boutique_Broker.csv',
      fileHash: 'abc123',
      sheetName: 'Sheet1',
      headers,
      sampleRows: matrix.map((r) => r.map(String)),
      matrix,
    },
    {
      assetTypeCol: 0,
      defaultAssetType: 'equity-stcg',
      dateOrBucketCol: 1,
      netGainLossCol: 2,
      quarterCol: 3,
    },
  );

  assert.equal(preview.rows.find((i) => i.targetField === 'capitalGains.stcg111A')?.amount, 42_000);
  assert.equal(preview.rows.find((i) => i.targetField === 'capitalGains.ltcg112A')?.amount, 185_000);
  assert.equal(preview.rows.find((i) => i.targetField === 'capitalGains.otherLtcg112')?.amount, 35_000);
  assert.equal(preview.quarterlyMatrixPatch?.stcg111A?.[0], 42_000);
  assert.equal(preview.quarterlyMatrixPatch?.ltcg112A?.[2], 185_000);
});

// ---------------------------------------------------------------------------
// 2. Bidirectional Official ITD ITR JSON Bridge (Prefill + Schedule CFL + Exporters)
// ---------------------------------------------------------------------------
test('ITD Prefill & Prior-Year Schedule CFL JSON parser extracts TDS, TCS, Challan 280, and Carry-Forward Losses', () => {
  const itdJson = JSON.stringify({
    ITR: {
      ITR2: {
        PersonalInfo: { Status: 'I', ResidentialStatus: 'RES' },
        TDSonSalaries: {
          TDSonSalary: [{ IncChrgSal: 1_800_000, TotalTDSSal: 210_000 }],
        },
        TDSonOthThanSals: {
          TDSonOthThanSal: [
            { DeductorName: 'HDFC Bank', Section: '194A', GrossAmount: 72_000, TDSClaimed: 7_200 },
            { DeductorName: 'TCS Ltd', Section: '194', GrossAmount: 28_000, TDSClaimed: 2_800 },
            { DeductorName: 'Acme Corp', Section: '194JB', GrossAmount: 500_000, TDSClaimed: 50_000 },
          ],
        },
        ScheduleTCS: {
          TCS: [{ AmtTCSClaimedThisYear: 15_000 }],
        },
        TaxPayments: {
          TaxPayment: [
            { DateDep: '2026-09-14', Amt: 40_000, BSRCode: '0510002', ChallanNo: '99112' },
          ],
        },
        ScheduleCFL: {
          TotalLossSetOff: {
            LossSummaryDetail: {
              TotalHPPTILossCF: 80_000,
              TotalLossFromBus: 120_000,
              TotalLossFromSpecBus: 15_000,
              TotalSTCGIdLoss: 65_000,
              TotalLTCGLoss: 90_000,
            },
          },
        },
      },
    },
  });

  const parsed = parseItdItrJsonText(itdJson, 'ITD_Prefill_CFL.json');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const preview = parsed.preview;
  assert.ok(preview.source === 'itr-prefill' || preview.source === 'prior-itr-cfl');

  const selected = new Set<string>(preview.rows.map((i) => i.id));
  const merged = applyImportPreviewToTaxState(createEmptyTaxState(), preview, selected, 'replace');

  assert.equal(merged.taxesPaid.tdsSalary, 210_000);
  assert.equal(merged.taxesPaid.tdsOther, 60_000);
  assert.equal(merged.taxesPaid.tcsCollected, 15_000);
  assert.equal(merged.taxesPaid.advanceAndSelfAssessmentTax, 40_000);
  assert.equal(merged.advanceTax.challans.length, 1);
  assert.equal(merged.advanceTax.challans[0].date, '2026-09-14');
  assert.equal(merged.otherSources.fdRdBondInterest, 72_000);
  assert.equal(merged.otherSources.dividends, 28_000);
  assert.equal(merged.business.grossReceipts44ADA, 500_000);
  assert.equal(merged.capitalGains.stcl, 65_000);
  assert.equal(merged.capitalGains.ltcl, 90_000);
  assert.equal(merged.business.fnoNetPnl, -120_000);
  assert.equal(merged.business.intradayNetPnl, -15_000);
});

test('Outbound Draft ITR-1/ITR-2 JSON & Schedule 112A CSV Exporter produce official keys & neutralize CSV formulas', () => {
  const persona = structuredClone(getLegacyTechEquity28().state); // ₹28L Tech + Equity (ITR-2)
  const result = calculateTaxes(persona);
  const adv = calculateAdvanceTax(persona, result);

  const draft = buildDraftItrJson(persona, result, '=HYPERLINK("http://evil")');
  const itrRoot = (draft.ITR as Record<string, Record<string, unknown>>).ITR2;
  assert.ok(itrRoot, 'Expected ITR2 root for Equity CG profile');
  assert.ok(itrRoot.PersonalInfo);
  assert.ok(itrRoot.ScheduleS);
  assert.ok(itrRoot.ScheduleCGFor23);
  assert.ok(itrRoot.Schedule112A);
  assert.ok(itrRoot['PartB-TI']);
  assert.ok(itrRoot['PartB-TTI']);

  // Verify CSV output + formula-injection neutralization
  persona.advanceTax.challans = [{ id: 'c1', date: '2026-09-10', amount: 50000, note: '=SUM(A1:A2)' }];
  const csv = buildSchedule112AAndAdvanceTaxCsv(persona, result, adv);
  assert.match(csv, /SECTION 1: CAPITAL GAINS & SCHEDULE 112A SUMMARY/);
  assert.match(csv, /SECTION 3: ADVANCE TAX INSTALLMENTS/);
  assert.ok(!csv.includes(',=SUM('), 'CSV formula cells must be neutralized');
});

// ---------------------------------------------------------------------------
// 3. Zero-Server AES-256-GCM Encrypted `#hash` CA Share Link
// ---------------------------------------------------------------------------
test('Zero-Server Share Link: plain deflate-raw round-trip & AES-256-GCM PIN encryption/decryption + wrong PIN rejection', async () => {
  const original = structuredClone(getLegacyTechEquity28().state);

  // A. Plaintext compressed #tc1.plain.*
  const plainHash = await encodeProfileToShareHash({
    profileName: 'SELF TECH EQUITY',
    taxState: original,
  });
  assert.equal(inspectShareHash(plainHash), 'plain');
  assert.ok(plainHash.length < 1800, `Expected compact sparse hash, got ${plainHash.length} chars`);

  const decodedPlain = await decodePlainShareHash(plainHash);
  assert.equal(decodedPlain.ok, true);
  if (decodedPlain.ok) {
    assert.equal(decodedPlain.profileName, 'SELF TECH EQUITY');
    assert.equal(decodedPlain.taxState.employers[0].basicDa, original.employers[0].basicDa);
    assert.equal(decodedPlain.taxState.capitalGains.ltcg112A, original.capitalGains.ltcg112A);
  }

  // B. PIN-locked AES-256-GCM #tc1.enc.*
  const encHash = await encodeProfileToShareHash({
    profileName: 'CLIENT CA REVIEW',
    taxState: original,
    pin: '482910',
  });
  assert.equal(inspectShareHash(encHash), 'encrypted');
  assert.equal(encHash.split('.').length, 5); // #tc1 . enc . salt . iv . ciphertext

  const unlocked = await unlockEncryptedShareHash(encHash, '482910');
  assert.equal(unlocked.ok, true);
  if (unlocked.ok) {
    assert.equal(unlocked.profileName, 'CLIENT CA REVIEW');
    assert.equal(unlocked.taxState.capitalGains.stcg111A, original.capitalGains.stcg111A);
    assert.equal(unlocked.taxState.taxesPaid.tdsSalary, original.taxesPaid.tdsSalary);
  }

  // C. Wrong PIN must fail cleanly without throwing
  const wrongPin = await unlockEncryptedShareHash(encHash, '999999');
  assert.equal(wrongPin.ok, false);
});

// ---------------------------------------------------------------------------
// 4. Dynamic Audit-Proof Statutory Document & Compliance Checklist
// ---------------------------------------------------------------------------
test('Dynamic Audit-Proof Checklist triggers Form 16, HRA 194-IB, CGAS 54F, 54EC, and Form 10-IEA strictly when relevant', () => {
  const state = structuredClone(getLegacyTechEquity28().state);
  state.hra.enabled = true;
  state.hra.annualRentPaid = 720_000; // ₹60k/mo => triggers PAN + 194-IB Form 26QC
  state.capitalGains.exemptions.sec86_54F.applyToComputation = true;
  state.capitalGains.exemptions.sec86_54F.netSaleConsideration = 2_000_000;
  state.capitalGains.exemptions.sec86_54F.plannedInvestment = 1_500_000;
  state.capitalGains.exemptions.sec86_54F.ownsAtMostOneHouse = true;
  state.capitalGains.realEstate.saleConsideration = 8_000_000;
  state.capitalGains.realEstate.purchaseCost = 5_000_000;
  state.capitalGains.exemptions.sec85_54EC.applyToComputation = true;
  state.capitalGains.exemptions.sec85_54EC.plannedBondInvestment = 1_000_000;

  const result = calculateTaxes(state);
  const items = generateAuditChecklist(state, result);
  const ids = new Set(items.map((i) => i.id));

  assert.ok(ids.has('chk-form16-ais'));
  assert.ok(ids.has('chk-hra-pan-receipts'));
  assert.ok(ids.has('chk-hra-194ib'));
  assert.ok(ids.has('chk-cg-statements'));
  assert.ok(ids.has('chk-cgas-54-54f'));
  assert.ok(ids.has('chk-54ec-bonds'));

  // Verify Form 10-IEA triggers for Business/F&O profile opting into Old Regime
  const biz = structuredClone(getLegacyFreelancerFno45().state);
  biz.deductions.sec123_80C = 150_000;
  biz.deductions.healthSelfFamily = 50_000;
  biz.deductions.healthParents = 50_000;
  biz.deductions.selfNps80CCD1B = 50_000;
  biz.deductions.donations80G_100 = 800_000; // pushes Old Regime ahead of New Regime
  const bizResult = calculateTaxes(biz);
  assert.equal(bizResult.recommendedRegime, 'old');
  const bizChecklist = generateAuditChecklist(biz, bizResult);
  assert.ok(bizChecklist.some((i) => i.id === 'chk-form-10iea'));
  assert.ok(bizChecklist.some((i) => i.id === 'chk-80g'));
});
