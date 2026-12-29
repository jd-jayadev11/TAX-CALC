import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertOcrPageToPdfItems,
  SCANNED_PDF_MIN_TEXT_ITEMS,
  SCANNED_PDF_OCR_NOTE,
  shouldUseOcrFallback,
} from './pdfOcrFallback';
import {
  extractForm16FromTextItems,
  reconstructLinesFromPdfItems,
} from './form16Parser';
import { extractCamsKfintechFromTextItems } from './universalBrokerParser';

test('shouldUseOcrFallback triggers only when non-empty text items are below 15', () => {
  assert.equal(SCANNED_PDF_MIN_TEXT_ITEMS, 15);
  assert.equal(shouldUseOcrFallback([]), true);

  const fourteen = Array.from({ length: 14 }, (_, i) => ({ str: `token${i}` }));
  assert.equal(shouldUseOcrFallback(fourteen), true);

  const fourteenPlusBlank = [
    ...fourteen,
    { str: '   ' },
    { str: '\n' },
  ];
  assert.equal(shouldUseOcrFallback(fourteenPlusBlank), true);

  const fifteen = Array.from({ length: 15 }, (_, i) => ({ str: `token${i}` }));
  assert.equal(shouldUseOcrFallback(fifteen), false);
});

test('convertOcrPageToPdfItems inverts Y, unscales 2.0x coordinates, and keeps skewed line words grouped', () => {
  const viewportHeight = 1600; // e.g. 800pt PDF page at 2.0x scale
  const items = convertOcrPageToPdfItems(
    {
      lines: [
        {
          text: 'TOP HEADER LINE',
          bbox: { x0: 80, y0: 100 },
          words: [
            { text: 'TOP', bbox: { x0: 80, y0: 100 } },
            { text: 'HEADER', bbox: { x0: 160, y0: 112 } }, // slightly skewed scan baseline
            { text: '   ', bbox: { x0: 240, y0: 104 } },
          ],
        },
        {
          text: 'LOWER ROW 50,000.00',
          bbox: { x0: 80, y0: 400 },
          words: [], // exercises line.text fallback
        },
      ],
    },
    1,
    viewportHeight,
    2.0,
  );

  assert.equal(items.length, 3);
  assert.equal(items[0].x, 40);
  assert.equal(items[0].y, 750);
  // Word on skewed scan baseline still inherits line baseline Y so line reconstruction groups them
  assert.equal(items[1].y, 750);
  assert.equal(items[2].str, 'LOWER ROW 50,000.00');
  assert.equal(items[2].y, 600);

  const reconstructed = reconstructLinesFromPdfItems(items);
  assert.equal(reconstructed.length, 2);
  assert.equal(reconstructed[0].text, 'TOP HEADER');
  assert.equal(reconstructed[1].text, 'LOWER ROW 50,000.00');
});

test('convertOcrPageToPdfItems falls back to flat words array and handles null input', () => {
  assert.deepEqual(convertOcrPageToPdfItems(null, 1, 1000, 2), []);

  const items = convertOcrPageToPdfItems(
    {
      words: [
        { text: 'Alpha', bbox: { x0: 40, y0: 200 } },
        { text: 'Beta', bbox: { x0: 120, y0: 202 } },
      ],
    },
    2,
    1000,
    2,
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].page, 2);
  assert.equal(items[0].y, 400);
  assert.equal(items[1].y, 399);
});

test('OCR-converted Form 16 items flow directly into extractForm16FromTextItems', () => {
  const viewportHeight = 1600;
  const ocrItems = convertOcrPageToPdfItems(
    {
      lines: [
        {
          text: 'FORM NO. 16 TRACES',
          bbox: { x0: 80, y0: 80 },
          words: [],
        },
        {
          text: 'Total Tax Deducted / Remitted 2,15,000.00',
          bbox: { x0: 80, y0: 200 },
          words: [
            { text: 'Total Tax Deducted / Remitted', bbox: { x0: 80, y0: 200 } },
            { text: '2,15,000.00', bbox: { x0: 840, y0: 204 } },
          ],
        },
        {
          text: '1. (a) Salary as per provisions contained in section 17(1) 18,00,000.00',
          bbox: { x0: 80, y0: 300 },
          words: [
            { text: '1. (a) Salary as per provisions contained in section 17(1)', bbox: { x0: 80, y0: 300 } },
            { text: '18,00,000.00', bbox: { x0: 840, y0: 306 } },
          ],
        },
      ],
    },
    1,
    viewportHeight,
    2.0,
  );

  const preview = extractForm16FromTextItems(ocrItems, 'Scanned_Form16.pdf');
  const salaryRow = preview.rows.find((r) => r.targetField === 'salary.basicDa');
  const tdsRow = preview.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary');

  assert.equal(salaryRow?.amount, 1800000);
  assert.equal(tdsRow?.amount, 215000);
  assert.equal(SCANNED_PDF_OCR_NOTE, 'Scanned PDF read via on-device OCR');
});

test('OCR-converted CAMS items flow directly into extractCamsKfintechFromTextItems', () => {
  const ocrItems = convertOcrPageToPdfItems(
    {
      lines: [
        {
          text: 'Equity Short Term Capital Gain 42,500.00',
          bbox: { x0: 80, y0: 200 },
          words: [
            { text: 'Equity Short Term Capital Gain', bbox: { x0: 80, y0: 200 } },
            { text: '42,500.00', bbox: { x0: 840, y0: 204 } },
          ],
        },
        {
          text: 'Equity Long Term Capital Gain 1,85,000.00',
          bbox: { x0: 80, y0: 280 },
          words: [
            { text: 'Equity Long Term Capital Gain', bbox: { x0: 80, y0: 280 } },
            { text: '1,85,000.00', bbox: { x0: 840, y0: 286 } },
          ],
        },
      ],
    },
    1,
    1600,
    2.0,
  );

  const preview = extractCamsKfintechFromTextItems(ocrItems, 'Scanned_CAMS.pdf', 'hash123');
  const stcg = preview.rows.find((r) => r.targetField === 'capitalGains.stcg111A');
  const ltcg = preview.rows.find((r) => r.targetField === 'capitalGains.ltcg112A');

  assert.equal(stcg?.amount, 42500);
  assert.equal(ltcg?.amount, 185000);
});
