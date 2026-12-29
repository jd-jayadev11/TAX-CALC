import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  __resetLearnedParsersMemoryForTests,
  computeHeaderSignature,
  containsPiiOrUnsafeToken,
  createEmptyLearnedParserStore,
  getLearnedParserCount,
  loadLearnedParsers,
  mergeLearnedParserStores,
  recordLearnedForm16Anchor,
  recordLearnedJsonCode,
  recordLearnedSheetMapping,
  sanitizeLearnedParserStore,
} from './learnedParserRegistry';
import { extractForm16FromTextItems, PdfTextItem } from './form16Parser';
import { parseUniversalBrokerBuffer } from './universalBrokerParser';
import { parseAisJsonText } from './aisParser';
import { parseItdItrJsonText } from './itrJsonParser';

beforeEach(() => {
  __resetLearnedParsersMemoryForTests();
});

describe('Self-Learning Parser Registry — PII Sanitizer & Consensus', () => {
  it('rejects PAN, TAN, emails, 8+ digit strings, and prototype-pollution keys', () => {
    assert.equal(containsPiiOrUnsafeToken('ABCDE1234F'), true);
    assert.equal(containsPiiOrUnsafeToken('BLRA12345K'), true);
    assert.equal(containsPiiOrUnsafeToken('user@example.com'), true);
    assert.equal(containsPiiOrUnsafeToken('98765432'), true);
    assert.equal(containsPiiOrUnsafeToken('__proto__'), true);
    assert.equal(containsPiiOrUnsafeToken('constructor'), true);
    assert.equal(containsPiiOrUnsafeToken('Net Realised Gain'), false);

    const sanitized = sanitizeLearnedParserStore({
      sheets: {
        badPan: { signature: 'ABCDE1234F|gain', pnlCol: 'Gain', hits: 5 },
        good: { signature: 'instrument|profit|trade date', pnlCol: 'Profit', hits: 2 },
      },
      form16Anchors: {
        badEmail: {
          vendorTag: 'ADP',
          anchorPhrase: 'mail me@corp.in',
          targetField: 'salary.basicDa',
          columnPick: 'first',
          hits: 3,
        },
        badField: {
          vendorTag: 'ADP',
          anchorPhrase: 'Salary',
          targetField: 'profile.pan',
          columnPick: 'first',
          hits: 3,
        },
      },
      jsonCodes: {
        badTan: { codeKey: 'BLRA12345K', targetField: 'taxesPaid.tdsOther', hits: 4 },
        goodCode: { codeKey: 'SFT-099::custom bond interest', targetField: 'otherSources.fdRdBondInterest', hits: 2 },
      },
    });

    assert.equal(Object.keys(sanitized.sheets).length, 1);
    assert.equal(Object.keys(sanitized.form16Anchors).length, 0);
    assert.equal(Object.keys(sanitized.jsonCodes).length, 1);
  });

  it('requires hits >= 2 on client sync while accumulating consensus hits on server merge', () => {
    let server = createEmptyLearnedParserStore();
    const user1Delta = {
      version: '1.0.0',
      updatedAt: new Date().toISOString(),
      sheets: {},
      form16Anchors: {},
      jsonCodes: {
        'SFT-088': { codeKey: 'SFT-088', targetField: 'otherSources.fdRdBondInterest', hits: 1, updatedAt: new Date().toISOString() },
      },
    };

    // After 1st user: server has hits=1, client ignores it
    server = mergeLearnedParserStores(server, user1Delta, { mode: 'server' });
    assert.equal(server.jsonCodes['SFT-088'].hits, 1);
    const clientAfterOne = mergeLearnedParserStores(createEmptyLearnedParserStore(), server, { mode: 'client', minRemoteHits: 2 });
    assert.equal(getLearnedParserCount(clientAfterOne), 0);

    // After 2nd user: server accumulates hits=2, client adopts it!
    server = mergeLearnedParserStores(server, user1Delta, { mode: 'server' });
    assert.equal(server.jsonCodes['SFT-088'].hits, 2);
    const clientAfterTwo = mergeLearnedParserStores(createEmptyLearnedParserStore(), server, { mode: 'client', minRemoteHits: 2 });
    assert.equal(clientAfterTwo.jsonCodes['SFT-088']?.targetField, 'otherSources.fdRdBondInterest');
  });
});

describe('Self-Learning Parser Integration — All 3 Cards', () => {
  it('Card 2: auto-matches previously unknown broker sheet after learned header signature is recorded', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Custom Desk', 'Closed On', 'Bucket Type', 'Desk Outcome'],
        ['ALPHA', '2026-08-20', 'Short Term', 42_000],
        ['BETA', '2026-11-10', 'Long Term', 95_000],
      ]),
      'Sheet1',
    );
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    // First import: unrecognized -> falls back to Custom Mapper
    const first = await parseUniversalBrokerBuffer(buf, 'MysteryBroker.xlsx');
    assert.equal(first.status, 'needs-mapping');
    if (first.status !== 'needs-mapping') return;

    const sig = computeHeaderSignature(first.unrecognized.headers);
    assert.ok(sig.length > 0);
    recordLearnedSheetMapping({
      signature: sig,
      pnlCol: 'Desk Outcome',
      assetCol: 'Bucket Type',
      sellDateCol: 'Closed On',
    });

    // Second import: automatically recognized via learned signature!
    const second = await parseUniversalBrokerBuffer(buf, 'MysteryBroker.xlsx');
    assert.equal(second.status, 'ok');
    if (second.status !== 'ok') return;
    assert.equal(second.preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A')?.amount, 42_000);
    assert.equal(second.preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A')?.amount, 95_000);
    assert.ok(second.preview.caNotes?.some((n) => n.includes('learned broker column signature')));
  });

  it('Card 1: detects ADP vendor tag, records candidateLineMap, and applies learned first vs last column pick', () => {
    const items: PdfTextItem[] = [
      { page: 1, x: 40, y: 780, str: 'Generated by ADP India Payroll Portal' },
      { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
      { page: 2, x: 300, y: 740, str: '19,50,000.00' },
      { page: 2, x: 460, y: 740, str: '12,00,000.00' },
    ];

    const first = extractForm16FromTextItems(items, 'ADP_Form16.pdf');
    assert.equal(first.meta?.vendorTag, 'ADP');
    assert.deepEqual(first.candidateLineMap?.['salary.basicDa']?.numbers, [19_50_000, 12_00_000]);
    assert.equal(first.rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 12_00_000);

    // Teach parser that ADP puts primary 17(1) salary in the FIRST column
    recordLearnedForm16Anchor({
      vendorTag: 'ADP',
      anchorPhrase: first.candidateLineMap!['salary.basicDa'].anchorPhrase,
      targetField: 'salary.basicDa',
      columnPick: 'first',
    });

    const second = extractForm16FromTextItems(items, 'ADP_Form16.pdf');
    assert.equal(second.rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 19_50_000);
  });

  it('Card 3: surfaces unknown AIS & TDS2 codes as unmapped selectable rows and auto-maps them once learned', () => {
    const aisJson = JSON.stringify({
      aisEntries: [
        { infoCat: 'SFT-099', infoSubCat: 'Sovereign Gold Bond Interest', repAmt: 11_500 },
      ],
    });
    const aisFirst = parseAisJsonText(aisJson, 'AIS_Unknown.json');
    assert.equal(aisFirst.ok, true);
    if (!aisFirst.ok) return;
    const unmappedAis = aisFirst.preview.rows.find((r) => r.unmappedCodeKey === 'SFT-099::sovereign gold bond interest');
    assert.ok(unmappedAis);
    assert.equal(unmappedAis?.selected, false);
    assert.equal(unmappedAis?.amount, 11_500);

    recordLearnedJsonCode('SFT-099::sovereign gold bond interest', 'otherSources.fdRdBondInterest');
    const aisSecond = parseAisJsonText(aisJson, 'AIS_Unknown.json');
    assert.equal(aisSecond.ok, true);
    if (!aisSecond.ok) return;
    const mappedAis = aisSecond.preview.rows.find((r) => r.targetField === 'otherSources.fdRdBondInterest');
    assert.equal(mappedAis?.selected, true);
    assert.equal(mappedAis?.amount, 11_500);

    // ITD JSON Schedule TDS2 unknown section
    const itdJson = JSON.stringify({
      ITR: {
        ITR2: {
          ScheduleTDS2: {
            TDSonOthThanSal: [
              { Section: '194LB', GrossAmount: 80_000, TotTDSOnAmtPaid: 4_000 },
            ],
          },
        },
      },
    });
    const itdFirst = parseItdItrJsonText(itdJson, 'ITD_Unknown.json');
    assert.equal(itdFirst.ok, true);
    if (!itdFirst.ok) return;
    const unmappedTds = itdFirst.preview.rows.find((r) => r.unmappedCodeKey === '194LB');
    assert.ok(unmappedTds);
    assert.equal(unmappedTds?.selected, false);

    recordLearnedJsonCode('194LB', 'otherSources.fdRdBondInterest');
    const itdSecond = parseItdItrJsonText(itdJson, 'ITD_Unknown.json');
    assert.equal(itdSecond.ok, true);
    if (!itdSecond.ok) return;
    assert.equal(itdSecond.preview.rows.find((r) => r.unmappedCodeKey === '194LB'), undefined);
    assert.equal(itdSecond.preview.rows.find((r) => r.sectionTag === 'LEARNED · 194LB')?.amount, 80_000);
    assert.ok(getLearnedParserCount(loadLearnedParsers()) >= 2);
  });
});
