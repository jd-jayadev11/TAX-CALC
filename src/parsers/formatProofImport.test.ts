import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  extractCamsKfintechFromTextItems,
  matchRawTradebookFifo,
  parseUniversalBrokerBuffer,
} from './universalBrokerParser';
import { parseZerodhaWorkbook } from './zerodhaParser';
import {
  extractAisOr26AsFromTextItems,
  extractFirstSupportedFileFromZip,
  parseForm26AsText,
} from './aisParser';

test('Card 2: scans up to 30 rows with client metadata and picks highest-scoring header row', async () => {
  const wb = XLSX.utils.book_new();
  const metadataRows = Array.from({ length: 14 }, (_, i) => [
    `Client Report Line ${i + 1}`,
    `Value ${i + 1}`,
  ]);
  const sheetRows = [
    ...metadataRows,
    ['Symbol', 'ISIN', 'Trade Type', 'Quantity', 'Price', 'Trade Date'],
    ['INFY', 'INE009A01021', 'BUY', 10, 1500, '2024-01-10'],
    ['INFY', 'INE009A01021', 'SELL', 10, 1900, '2026-06-20'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(wb, ws, 'RawTrades');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const outcome = await parseUniversalBrokerBuffer(buf, 'Broker_Metadata_Tradebook.xlsx');
  assert.equal(outcome.status, 'ok');
  if (outcome.status === 'ok') {
    const ltcg = outcome.preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A');
    assert.equal(ltcg?.amount, 4000);
    assert.ok(
      outcome.preview.caNotes?.some((n) => n.includes('Raw tradebook matched automatically using FIFO method.')),
    );
  }
});

test('Card 2: Zerodha header scanner handles 15+ metadata rows accurately', () => {
  const wb = XLSX.utils.book_new();
  const meta = Array.from({ length: 16 }, (_, i) => [`Zerodha Client Metadata ${i + 1}`]);
  const eqRows = [
    ...meta,
    ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Buy Value', 'Sell Value', 'Realized P&L'],
    ['TCS', 'INE467B01029', '2026-01-05', '2026-07-10', 100000, 118000, 18000],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eqRows), 'Equity');
  const preview = parseZerodhaWorkbook(wb, 'Zerodha_Meta.xlsx');
  const stcg = preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A');
  assert.equal(stcg?.amount, 18000);
});

test('Card 2: matchRawTradebookFifo separates Intraday, STCG 111A, and LTCG 112A with schedule112APatch and buckets', () => {
  const matrix: unknown[][] = [
    ['Symbol', 'ISIN', 'Trade Type', 'Quantity', 'Price', 'Trade Date'],
    // Same-day intraday trade: profit 1,000, turnover 1,000
    ['SBIN', 'INE062A01020', 'BUY', 10, 800, '2026-07-01'],
    ['SBIN', 'INE062A01020', 'SELL', 10, 900, '2026-07-01'],
    // STCG delivery <= 365 days: buy 2026-04-10, sell 2026-08-20 (Q2 = p2 index 1), profit 5,000
    ['RELIANCE', 'INE002A01018', 'BUY', 10, 2500, '2026-04-10'],
    ['RELIANCE', 'INE002A01018', 'SELL', 10, 3000, '2026-08-20'],
    // LTCG delivery > 365 days: buy 2024-03-01, sell 2026-10-15 (Q3 = p3 index 2), sale 45,000, cost 30,000, gain 15,000
    ['HDFCBANK', 'INE040A01034', 'BUY', 20, 1500, '2024-03-01'],
    ['HDFCBANK', 'INE040A01034', 'SELL', 20, 2250, '2026-10-15'],
  ];

  const preview = matchRawTradebookFifo(matrix, 0, 'Raw_Tradebook.csv');
  assert.ok(preview);
  assert.equal(preview.rows.find((r) => r.targetField === 'business.intradayNetPnl')?.amount, 1000);
  assert.equal(preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A')?.amount, 5000);
  assert.equal(preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A')?.amount, 15000);
  assert.equal(preview.schedule112APatch?.totalSaleValue, 45000);
  assert.equal(preview.schedule112APatch?.totalCostValue, 30000);
  assert.equal(preview.quarterlyMatrixPatch?.stcg111A?.[1], 5000);
  assert.equal(preview.quarterlyMatrixPatch?.ltcg112A?.[2], 15000);
  assert.ok(
    preview.caNotes?.includes('Raw tradebook matched automatically using FIFO method.'),
  );
});

test('Card 2: unified broker PDF parser extracts Intraday, F&O, Dividends (skipping TDS line), and CG', () => {
  const preview = extractCamsKfintechFromTextItems(
    [
      { page: 1, x: 40, y: 760, str: 'Broker Tax P&L Annual Summary' },
      { page: 1, x: 40, y: 730, str: 'Short Term Capital Gain (111A) 22,500.00' },
      { page: 1, x: 40, y: 700, str: 'Long Term Capital Gain (112A) 1,40,000.00' },
      { page: 1, x: 40, y: 670, str: 'Intraday / Speculative P&L 14,200.00' },
      { page: 1, x: 40, y: 640, str: 'F&O Realized P&L 35,000.00' },
      { page: 1, x: 40, y: 610, str: 'Gross Dividend Received 18,500.00' },
      { page: 1, x: 40, y: 580, str: 'TDS on Dividend 1,850.00' },
    ],
    'Zerodha_TaxPnL.pdf',
  );

  assert.equal(preview.detectedBroker, 'Broker Tax P&L PDF Statement');
  assert.equal(preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A')?.amount, 22500);
  assert.equal(preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A')?.amount, 140000);
  assert.equal(preview.rows.find((r) => r.targetField === 'business.intradayNetPnl')?.amount, 14200);
  assert.equal(preview.rows.find((r) => r.targetField === 'business.fnoNetPnl')?.amount, 35000);
  assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount, 18500);
});

test('Card 3: extractAisOr26AsFromTextItems extracts SFT, TDS 192/194*, TCS 206C, and Part IV Challan 280', () => {
  const preview = extractAisOr26AsFromTextItems(
    [
      { page: 1, x: 40, y: 780, str: 'Assessment Year 2027-28' },
      { page: 1, x: 40, y: 750, str: 'Interest from savings bank 12,400.00' },
      { page: 1, x: 40, y: 720, str: 'Interest from deposit 64,000.00' },
      { page: 1, x: 40, y: 690, str: 'SFT-015 Dividend Income 21,000.00' },
      { page: 1, x: 40, y: 650, str: 'PART-I Details of Tax Deducted at Source' },
      { page: 1, x: 40, y: 620, str: 'ACME PVT LTD 192 2,10,000.00' },
      { page: 1, x: 40, y: 590, str: 'HDFC BANK 194A 6,400.00' },
      { page: 1, x: 40, y: 560, str: 'CLIENT CORP 194J 15,000.00' },
      { page: 1, x: 40, y: 530, str: 'EXCHANGE 194S 1,200.00' },
      { page: 1, x: 40, y: 490, str: 'PART-III Details of Tax Collected at Source' },
      { page: 1, x: 40, y: 460, str: 'AUTO DEALER 206C 11,000.00' },
      { page: 1, x: 40, y: 420, str: 'PART-IV Details of Tax Paid (Challan 280)' },
      { page: 1, x: 40, y: 390, str: '100 0510308 15-09-2026 25,000.00' },
    ],
    'Form26AS_AIS.pdf',
  );

  assert.equal(preview.source, 'ais');
  assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.savingsInterest')?.amount, 12400);
  assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.fdRdBondInterest')?.amount, 64000);
  assert.equal(preview.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount, 21000);
  assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 210000);
  assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tdsOther')?.amount, 22600);
  assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 11000);
  assert.equal(preview.rows.find((r) => r.targetField === 'taxesPaid.advanceTaxChallans')?.amount, 25000);
  assert.equal(preview.challanRowsPatch?.[0].bsrCode, '0510308');
  assert.equal(preview.challanRowsPatch?.[0].depositDate, '2026-09-15');
});

test('Card 3: parseForm26AsText parses TRACES caret-delimited Part I, III, and IV rows', () => {
  const txt = [
    'Assessment Year^2027-28',
    'PART-I - Details of Tax Deducted at Source',
    '1^EMPLOYER^192^2026-06-30^180000^180000',
    '2^BANK^194A^2026-09-30^4500^4500',
    'PART-III - Details of Tax Collected at Source',
    '1^TRAVEL^206C^2026-08-15^9000',
    'PART-IV - Details of Tax Paid',
    '1^100^0510308^15-12-2026^12345^30000',
  ].join('\n');

  const res = parseForm26AsText(txt, 'TRACES_26AS.txt');
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 180000);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tdsOther')?.amount, 4500);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.tcsCollected')?.amount, 9000);
    assert.equal(res.preview.rows.find((r) => r.targetField === 'taxesPaid.advanceTaxChallans')?.amount, 30000);
    assert.equal(res.preview.challanRowsPatch?.[0].bsrCode, '0510308');
    assert.equal(res.preview.challanRowsPatch?.[0].depositDate, '2026-12-15');
  }
});

async function buildTestZip(entries: Array<{ name: string; content: string; deflate?: boolean }>): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const rawBytes = enc.encode(entry.content);
    let dataBytes = rawBytes;
    let method = 0;

    if (entry.deflate && typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      void writer.write(rawBytes);
      void writer.close();
      dataBytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      method = 8;
    }

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lfhView = new DataView(lfh.buffer);
    lfhView.setUint32(0, 0x04034b50, true);
    lfhView.setUint16(4, 20, true);
    lfhView.setUint16(8, method, true);
    lfhView.setUint32(18, dataBytes.length, true);
    lfhView.setUint32(22, rawBytes.length, true);
    lfhView.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdhView = new DataView(cdh.buffer);
    cdhView.setUint32(0, 0x02014b50, true);
    cdhView.setUint16(6, 20, true);
    cdhView.setUint16(10, method, true);
    cdhView.setUint32(20, dataBytes.length, true);
    cdhView.setUint32(24, rawBytes.length, true);
    cdhView.setUint16(28, nameBytes.length, true);
    cdhView.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, dataBytes);
    cdParts.push(cdh);
    offset += lfh.length + dataBytes.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out.buffer;
}

test('Card 3: extractFirstSupportedFileFromZip extracts deflated JSON over lower-priority TXT', async () => {
  const payloadJson = JSON.stringify({ 'SFT-016': 15000 });
  const zipBuf = await buildTestZip([
    { name: 'readme.txt', content: 'ignored note', deflate: false },
    { name: 'nested/AIS_Summary.json', content: payloadJson, deflate: true },
  ]);

  const extracted = await extractFirstSupportedFileFromZip(zipBuf);
  assert.ok(extracted);
  assert.equal(extracted.name, 'nested/AIS_Summary.json');
  assert.equal(new TextDecoder().decode(extracted.bytes), payloadJson);
});
