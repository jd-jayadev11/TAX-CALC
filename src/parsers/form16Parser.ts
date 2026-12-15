import { ExtractedFieldRow, ParsedImportPreview } from './types';

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  page: number;
}

export type Form16PdfParseOutcome =
  | { status: 'ok'; preview: ParsedImportPreview }
  | { status: 'needs-password'; incorrectPassword: boolean; fileName: string }
  | { status: 'error'; message: string };

interface ReconstructedLine {
  page: number;
  y: number;
  text: string;
}

/**
 * Reconstructs visual text lines from PDF.js text items sorted by Page -> Y (top-to-bottom) -> X (left-to-right).
 */
export function reconstructLinesFromPdfItems(items: PdfTextItem[]): ReconstructedLine[] {
  const cleaned = items
    .map((it) => ({ ...it, str: (it.str || '').replace(/\s+/g, ' ').trim() }))
    .filter((it) => it.str.length > 0);

  cleaned.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    // PDF Y increases upward, so higher Y is higher on page
    if (Math.abs(a.y - b.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: ReconstructedLine[] = [];
  for (const item of cleaned) {
    const last = lines[lines.length - 1];
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= 4.5) {
      last.text = `${last.text} ${item.str}`;
    } else {
      lines.push({ page: item.page, y: item.y, text: item.str });
    }
  }
  return lines;
}

function parseIndianNumberToken(raw: string): number | null {
  const sanitized = raw.replace(/[₹,\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(sanitized)) return null;
  const num = Math.round(Number(sanitized));
  if (!Number.isFinite(num) || Math.abs(num) > 10_00_00_00_000) return null;
  return num;
}

function extractAmountsFromText(text: string): number[] {
  // Match monetary numbers like 18,50,000.00 or 1850000 or 1,50,000 (avoid 4-digit years or short section numbers unless formatted with decimals/commas)
  const matches = text.match(/(?:₹\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{4,10}(?:\.\d{1,2})?\b/g);
  if (!matches) return [];
  const results: number[] = [];
  for (const m of matches) {
    const val = parseIndianNumberToken(m);
    if (val !== null && val > 0) {
      // Skip likely calendar years (2024..2028) when isolated without commas/decimals
      if (!m.includes(',') && !m.includes('.') && val >= 2020 && val <= 2030) continue;
      results.push(val);
    }
  }
  return results;
}

function findAnchorAmount(
  lines: ReconstructedLine[],
  patterns: RegExp[],
  pickStrategy: 'last' | 'max' = 'last',
): number {
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i].text;
    if (patterns.some((p) => p.test(lineText))) {
      // Check current line first, then peek 1 line below (for wrapped TRACES tables)
      let amounts = extractAmountsFromText(lineText);
      if (amounts.length === 0 && i + 1 < lines.length) {
        amounts = extractAmountsFromText(lines[i + 1].text);
      }
      if (amounts.length > 0) {
        return pickStrategy === 'max' ? Math.max(...amounts) : amounts[amounts.length - 1];
      }
    }
  }
  return 0;
}

function detectEmployerName(lines: ReconstructedLine[]): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    if (/name\s+and\s+address\s+of\s+the\s+employer/i.test(lines[i].text)) {
      const nextLine = lines[i + 1]?.text;
      if (nextLine && nextLine.length > 3 && !/name\s+and\s+address\s+of\s+the\s+employee/i.test(nextLine)) {
        return nextLine.slice(0, 48).trim();
      }
    }
  }
  return undefined;
}

/**
 * Pure deterministic Form 16 / Form 130 text-item extractor (100% testable in Node & browser).
 */
export function extractForm16FromTextItems(
  items: PdfTextItem[],
  fileName = 'Form16.pdf',
): ParsedImportPreview {
  const lines = reconstructLinesFromPdfItems(items);
  const employerName = detectEmployerName(lines);

  const salary17_1 = findAnchorAmount(lines, [
    /salary\s+as\s+per\s+provisions\s+contained\s+in\s+section\s*17\s*\(\s*1\s*\)/i,
    /gross\s+salary\s*.*17\s*\(\s*1\s*\)/i,
    /1\s*\.\s*\(a\)\s*salary/i,
  ]);

  const perquisites17_2 = findAnchorAmount(lines, [
    /value\s+of\s+perquisites\s+under\s+section\s*17\s*\(\s*2\s*\)/i,
    /perquisites.*17\s*\(\s*2\s*\)/i,
  ]);

  const hraSec10 = findAnchorAmount(lines, [
    /house\s+rent\s+allowance\s+under\s+section\s*10\s*\(\s*13a\s*\)/i,
    /allowances\s+to\s+the\s+extent\s+exempt.*10\s*\(\s*13a\s*\)/i,
    /hra\s*.*10\s*\(\s*13a\s*\)/i,
    /total\s+amount\s+of\s+exemption\s+claimed\s+under\s+section\s*10/i,
  ]);

  const standardDeduction = findAnchorAmount(lines, [
    /standard\s+deduction\s+under\s+section\s*16\s*\(\s*ia\s*\)/i,
    /standard\s+deduction/i,
  ]);

  const professionalTax = findAnchorAmount(lines, [
    /tax\s+on\s+employment\s+under\s+section\s*16\s*\(\s*iii\s*\)/i,
    /professional\s+tax/i,
  ]);

  const sec80C = findAnchorAmount(lines, [
    /deduction\s+in\s+respect\s+of\s+life\s+insurance.*80c/i,
    /section\s*80c\b(?!cd)/i,
    /sec\s*123\s*\(\s*80c\s*\)/i,
  ]);

  const sec80CCD1B = findAnchorAmount(lines, [
    /80ccd\s*\(\s*1b\s*\)/i,
    /additional\s+contribution\s+to\s+nps/i,
  ]);

  const sec80CCD2 = findAnchorAmount(lines, [
    /80ccd\s*\(\s*2\s*\)/i,
    /employer.*contribution.*nps/i,
  ]);

  const sec80D = findAnchorAmount(lines, [
    /section\s*80d\b/i,
    /health\s+insurance\s+premia.*80d/i,
  ]);

  const tdsSalary = findAnchorAmount(
    lines,
    [
      /total\s*\(\s*rs\.?\s*\).*tax\s+deposited/i,
      /total\s+tax\s+deducted\s*(?:and|\/)\s*(?:deposited|remitted)/i,
      /amount\s+of\s+tax\s+deducted\s+at\s+source/i,
      /total\s+amount\s+of\s+tax\s+deposited\/remitted/i,
      /net\s+tax\s+payable.*tds/i,
    ],
    'max',
  );

  const rows: ExtractedFieldRow[] = [];

  if (salary17_1 > 0) {
    rows.push({
      id: 'f16-17-1',
      source: 'form16',
      category: 'Salary',
      label: 'Gross Salary u/s 17(1)',
      sectionTag: 'PART B · SEC 17(1)',
      targetField: 'salary.basicDa',
      amount: salary17_1,
      selected: true,
      meta: employerName ? `Employer: ${employerName}` : 'Mapped to Salary Basic/DA',
    });
  }

  if (perquisites17_2 > 0) {
    rows.push({
      id: 'f16-17-2',
      source: 'form16',
      category: 'Salary',
      label: 'Perquisites u/s 17(2)',
      sectionTag: 'PART B · SEC 17(2)',
      targetField: 'salary.perquisites',
      amount: perquisites17_2,
      selected: true,
      meta: 'RSUs / Employer Perquisites',
    });
  }

  if (hraSec10 > 0) {
    rows.push({
      id: 'f16-hra',
      source: 'form16',
      category: 'Salary',
      label: 'HRA / Section 10 Exemption',
      sectionTag: 'PART B · SEC 10(13A)',
      targetField: 'salary.hraExempt',
      amount: hraSec10,
      selected: true,
      meta: 'Old Regime exemption preserved automatically',
    });
  }

  if (standardDeduction > 0) {
    rows.push({
      id: 'f16-std',
      source: 'form16',
      category: 'Salary',
      label: 'Standard Deduction (Auto-Applied by Engine)',
      sectionTag: 'PART B · SEC 19(1) / 16(ia)',
      targetField: 'salary.standardDeductionInfo',
      amount: standardDeduction,
      selected: true,
      informationalOnly: true,
      meta: 'Engine applies ₹75,000 (New) / ₹50,000 (Old) automatically',
    });
  }

  if (professionalTax > 0) {
    rows.push({
      id: 'f16-pt',
      source: 'form16',
      category: 'Salary',
      label: 'Professional Tax (Tax on Employment)',
      sectionTag: 'PART B · SEC 16(iii)',
      targetField: 'salary.professionalTax',
      amount: professionalTax,
      selected: true,
    });
  }

  if (sec80CCD2 > 0) {
    rows.push({
      id: 'f16-80ccd2',
      source: 'form16',
      category: 'Deductions',
      label: 'Employer NPS Contribution',
      sectionTag: 'SEC 124 (80CCD(2))',
      targetField: 'salary.employerNps',
      amount: sec80CCD2,
      selected: true,
      meta: 'Allowed in Both New (14%) & Old Regimes',
    });
  }

  if (sec80C > 0) {
    rows.push({
      id: 'f16-80c',
      source: 'form16',
      category: 'Deductions',
      label: 'Chapter VI-A 80C Investments',
      sectionTag: 'SEC 123 (80C)',
      targetField: 'deductions.sec123_80C',
      amount: sec80C,
      selected: true,
    });
  }

  if (sec80CCD1B > 0) {
    rows.push({
      id: 'f16-80ccd1b',
      source: 'form16',
      category: 'Deductions',
      label: 'Self NPS Contribution',
      sectionTag: 'SEC 124 (80CCD(1B))',
      targetField: 'deductions.selfNps80CCD1B',
      amount: sec80CCD1B,
      selected: true,
    });
  }

  if (sec80D > 0) {
    rows.push({
      id: 'f16-80d',
      source: 'form16',
      category: 'Deductions',
      label: 'Health Insurance Premium',
      sectionTag: 'SEC 126 (80D)',
      targetField: 'deductions.healthSelfFamily',
      amount: sec80D,
      selected: true,
    });
  }

  if (tdsSalary > 0) {
    rows.push({
      id: 'f16-tds',
      source: 'form16',
      category: 'Taxes Paid',
      label: 'Total Tax Deducted / Remitted (Salary TDS)',
      sectionTag: 'PART A · SEC 192',
      targetField: 'taxesPaid.tdsSalary',
      amount: tdsSalary,
      selected: true,
    });
  }

  return {
    source: 'form16',
    fileName,
    sourceTitle: 'Form 16 / Form 130 TRACES Certificate',
    entityLabel: employerName || 'Form 16 Employer',
    rows,
    summaryNotes:
      rows.length > 0
        ? [
            `Extracted ${rows.length} statutory fields locally from ${lines.length} PDF text lines.`,
            'Use "ADD TO EXISTING" if combining multiple employer Form 16s from a job switch.',
          ]
        : [
            'No standard Form 16 Part A/B numeric anchors were detected in this PDF.',
            'Ensure this is a digital text-based TRACES Form 16 PDF (not a flattened image scan).',
          ],
    recommendedJumpTab: 'salary',
  };
}

/**
 * Browser-only PDF reader using pdfjs-dist loaded dynamically so Node unit tests remain pure.
 * Supports password-protected TRACES PDFs (e.g., PAN+DOB).
 */
export async function parseForm16PdfFile(
  file: File,
  password?: string,
): Promise<Form16PdfParseOutcome> {
  try {
    const [pdfjs, workerUrlModule] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);

    pdfjs.GlobalWorkerOptions.workerSrc = workerUrlModule.default;

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      password: password || undefined,
    });

    const pdfDoc = await loadingTask.promise;
    const allItems: PdfTextItem[] = [];

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      for (const rawItem of textContent.items) {
        if ('str' in rawItem && typeof rawItem.str === 'string') {
          const transform = rawItem.transform as number[] | undefined;
          allItems.push({
            str: rawItem.str,
            x: transform ? transform[4] : 0,
            y: transform ? transform[5] : 0,
            page: pageNum,
          });
        }
      }
    }

    const preview = extractForm16FromTextItems(allItems, file.name);
    return { status: 'ok', preview };
  } catch (err: unknown) {
    const errorObj = err as { name?: string; code?: number; message?: string };
    if (errorObj?.name === 'PasswordException') {
      // pdfjs PasswordResponses: NEED_PASSWORD = 1, INCORRECT_PASSWORD = 2
      return {
        status: 'needs-password',
        incorrectPassword: errorObj.code === 2,
        fileName: file.name,
      };
    }
    return {
      status: 'error',
      message:
        errorObj?.message || 'Unable to read PDF file locally. Verify it is a valid Form 16 PDF.',
    };
  }
}

/**
 * Built-in deterministic sample Form 16 dataset for testing the verification workflow.
 */
export function createSampleForm16Preview(): ParsedImportPreview {
  const sampleItems: PdfTextItem[] = [
    { page: 1, x: 40, y: 780, str: 'FORM NO. 16 — PART A & PART B (TRACES CERTIFICATE)' },
    { page: 1, x: 40, y: 750, str: 'Name and address of the Employer' },
    { page: 1, x: 40, y: 735, str: 'MERIDIAN SYSTEMS INDIA PVT LTD' },
    { page: 1, x: 40, y: 690, str: 'Total Tax Deducted / Remitted' },
    { page: 1, x: 420, y: 690, str: '3,12,500.00' },
    { page: 2, x: 40, y: 740, str: '1. (a) Salary as per provisions contained in section 17(1)' },
    { page: 2, x: 420, y: 740, str: '24,60,000.00' },
    { page: 2, x: 40, y: 715, str: '1. (b) Value of perquisites under section 17(2)' },
    { page: 2, x: 420, y: 715, str: '1,80,000.00' },
    { page: 2, x: 40, y: 685, str: '2. (e) House rent allowance under section 10(13A)' },
    { page: 2, x: 420, y: 685, str: '3,60,000.00' },
    { page: 2, x: 40, y: 655, str: '4. (a) Standard deduction under section 16(ia)' },
    { page: 2, x: 420, y: 655, str: '75,000.00' },
    { page: 2, x: 40, y: 630, str: '4. (c) Tax on employment under section 16(iii)' },
    { page: 2, x: 420, y: 630, str: '2,400.00' },
    { page: 2, x: 40, y: 590, str: '10. (a) Deduction in respect of life insurance premia under section 80C' },
    { page: 2, x: 420, y: 590, str: '1,50,000.00' },
    { page: 2, x: 40, y: 565, str: '10. (c) Additional contribution to NPS under section 80CCD(1B)' },
    { page: 2, x: 420, y: 565, str: '50,000.00' },
    { page: 2, x: 40, y: 540, str: '10. (d) Employer contribution to NPS under section 80CCD(2)' },
    { page: 2, x: 420, y: 540, str: '1,40,000.00' },
    { page: 2, x: 40, y: 515, str: '10. (e) Health insurance premia under section 80D' },
    { page: 2, x: 420, y: 515, str: '25,000.00' },
  ];

  return extractForm16FromTextItems(sampleItems, 'Sample_TRACES_Form16_TY2026_27.pdf');
}
