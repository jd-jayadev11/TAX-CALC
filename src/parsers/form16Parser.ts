import { Tds1Row } from '../engine/types';
import { Form16VendorTag, isParserRuleActive, loadLearnedParsers } from './learnedParserRegistry';
import { buildPdfSpatialProfile, lookupSpatialCellValue } from './pdfSpatialFingerprint';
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
  const sanitized = raw
    .replace(/^(?:rs\.?|inr)\s*/i, '')
    .replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '')
    .replace(/^\((.+)\)$/, '-$1');
  if (!/^-?\d+(\.\d{1,2})?$/.test(sanitized)) return null;
  const num = Math.round(Number(sanitized));
  if (!Number.isFinite(num) || Math.abs(num) > 10_00_00_00_000) return null;
  return num;
}

function extractAmountsFromText(text: string): number[] {
  // Ignore plain Nil/NA placeholders early
  if (/\b(?:nil|n\/a|na)\b/i.test(text) && !/\d{2,}/.test(text)) return [];
  // Normalize spaced Indian commas produced by some PDF generators (e.g. "1, 50, 000.00")
  const normalized = text.replace(/,\s+(?=\d)/g, ',');
  // Match monetary numbers including Indian comma formatting, decimals, Rs./INR prefixes, and optional parenthesized negatives
  const matches = normalized.match(
    /\(\s*(?:(?:\u20B9|\u00E2\u201A\u00B9)\s*|rs\.?\s*|inr\s*)?(?:\d{1,3}(?:,\d{2,3})+|\d{4,10})(?:\.\d{1,2})?\s*\)|(?:(?:\u20B9|\u00E2\u201A\u00B9)\s*|rs\.?\s*|inr\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{4,10}(?:\.\d{1,2})?\b/gi,
  );
  if (!matches) return [];
  const results: number[] = [];
  for (const m of matches) {
    const val = parseIndianNumberToken(m);
    if (val !== null && val > 0) {
      // Skip likely calendar years (2020..2030) when isolated without commas/decimals/currency symbol
      if (!/(?:\u20B9|\u00E2\u201A\u00B9|[,.]|rs|inr)/i.test(m) && val >= 2020 && val <= 2030) continue;
      results.push(val);
    }
  }
  return results;
}

interface AnchorMatchResult {
  amount: number;
  anchorPhrase: string;
  numbers: number[];
}

function findAnchorWithCandidates(
  lines: ReconstructedLine[],
  patterns: RegExp[],
  pickStrategy: 'last' | 'max' | 'first' = 'last',
  lookaheadLines = 2,
  columnHint?: 'first' | 'last',
): AnchorMatchResult {
  const effectiveStrategy = columnHint ?? pickStrategy;
  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i].text;
    if (patterns.some((p) => p.test(lineText))) {
      let amounts = extractAmountsFromText(lineText);
      if (amounts.length === 0) {
        for (let offset = 1; offset <= lookaheadLines && i + offset < lines.length; offset++) {
          const peekText = lines[i + offset].text;
          if (/^\d{1,2}\s*\.\s*\([a-z0-9]+\)/i.test(peekText)) break;
          const nextAmounts = extractAmountsFromText(peekText);
          if (nextAmounts.length > 0) {
            amounts = nextAmounts;
            break;
          }
        }
      }
      if (amounts.length > 0) {
        const anchorPhrase = lineText
          .replace(/[\d,]+(?:\.\d+)?/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
        const amount =
          effectiveStrategy === 'max'
            ? Math.max(...amounts)
            : effectiveStrategy === 'first'
              ? amounts[0]
              : amounts[amounts.length - 1];
        return { amount, anchorPhrase, numbers: amounts };
      }
    }
  }
  return { amount: 0, anchorPhrase: '', numbers: [] };
}

function detectPayrollVendorTag(lines: ReconstructedLine[]): Form16VendorTag {
  const sample = lines
    .slice(0, 40)
    .concat(lines.slice(-25))
    .map((l) => l.text.toLowerCase())
    .join(' ');
  if (sample.includes('darwinbox')) return 'DARWINBOX';
  if (sample.includes('zoho payroll') || sample.includes('zoho.com/payroll')) return 'ZOHO_PAYROLL';
  if (sample.includes('workday')) return 'WORKDAY';
  if (sample.includes('adp') || sample.includes('automatic data processing')) return 'ADP';
  if (sample.includes('sap ') || sample.includes('successfactors')) return 'SAP';
  if (sample.includes('traces') || sample.includes('tdscpc') || sample.includes('form no. 16')) return 'TRACES';
  return 'GENERIC';
}

function detectEmployerName(lines: ReconstructedLine[]): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].text.match(/name\s+and\s+address\s+of\s+the\s+employer\s*[:\-]?\s*(.*)$/i);
    if (match) {
      const inline = (match[1] || '').trim();
      if (inline.length > 3 && !/name\s+and\s+address\s+of\s+the\s+employee|pan\s+of|tan\s+of/i.test(inline)) {
        return inline.slice(0, 64).trim();
      }
      const nextLine = lines[i + 1]?.text;
      if (nextLine && nextLine.length > 3 && !/name\s+and\s+address\s+of\s+the\s+employee/i.test(nextLine)) {
        const maybeLine2 = lines[i + 2]?.text;
        const combined =
          maybeLine2 &&
          !/name\s+and\s+address\s+of\s+the\s+employee|pan\s+of|tan\s+of|cit\s*\(tds\)|assessment\s+year/i.test(maybeLine2) &&
          maybeLine2.length <= 40
            ? `${nextLine} ${maybeLine2}`
            : nextLine;
        return combined.slice(0, 64).trim();
      }
    }
  }
  return undefined;
}

function detectDeductorTan(lines: ReconstructedLine[]): string | undefined {
  // Indian TAN format: 4 letters + 5 digits + 1 letter (e.g. BLRM12345A)
  const tanRe = /\b([A-Z]{4}\d{5}[A-Z])\b/;
  for (let i = 0; i < lines.length; i++) {
    if (/\btan\b/i.test(lines[i].text)) {
      const m = lines[i].text.toUpperCase().match(tanRe);
      if (m) return m[1];
      const nextM = lines[i + 1]?.text.toUpperCase().match(tanRe);
      if (nextM) return nextM[1];
    }
  }
  for (const line of lines) {
    const m = line.text.toUpperCase().match(tanRe);
    if (m) return m[1];
  }
  return undefined;
}

function detectAssessmentYear(lines: ReconstructedLine[]): string | undefined {
  const ayRe = /assessment\s*year[^\d]{0,12}(\d{4}\s*[-–]\s*\d{2,4})/i;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].text.match(ayRe);
    if (m) return `AY ${m[1].replace(/\s+/g, '')}`;
    if (/assessment\s*year/i.test(lines[i].text)) {
      const nextM = lines[i + 1]?.text.match(/\b(\d{4}\s*[-–]\s*\d{2,4})\b/);
      if (nextM) return `AY ${nextM[1].replace(/\s+/g, '')}`;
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
  const deductorTan = detectDeductorTan(lines);
  const assessmentYear = detectAssessmentYear(lines);
  const vendorTag = detectPayrollVendorTag(lines);
  const learnedParserStore = loadLearnedParsers();
  const learnedAnchors = learnedParserStore.form16Anchors;
  const learnedPdfSpatial = learnedParserStore.pdfSpatial;
  const spatialProfile = buildPdfSpatialProfile(items);
  const candidateLineMap: Record<string, { anchorPhrase: string; numbers: number[] }> = {};

  const pick = (
    targetField: string,
    patterns: RegExp[],
    pickStrategy: 'last' | 'max' | 'first' = 'last',
    lookaheadLines = 2,
    defaultColumnHint?: 'first' | 'last',
  ): number => {
    const learnedRule = learnedAnchors[`${vendorTag}::${targetField}`];
    const hint = learnedRule && isParserRuleActive(learnedRule) ? learnedRule.columnPick : defaultColumnHint;
    const res = findAnchorWithCandidates(lines, patterns, pickStrategy, lookaheadLines, hint);
    if (res.numbers.length > 0 && res.anchorPhrase) {
      candidateLineMap[targetField] = {
        anchorPhrase: res.anchorPhrase,
        numbers: res.numbers,
      };
    }
    return res.amount;
  };

  let salary17_1 = pick('salary.basicDa', [
    /salary\s+as\s+per\s+provisions\s+contained\s+in\s+section\s*17\s*\(\s*1\s*\)/i,
    /gross\s+salary\s*.*17\s*\(\s*1\s*\)/i,
    /1\s*\.\s*\(a\)\s*salary/i,
  ]);

  const perquisites17_2 = pick('salary.perquisites', [
    /value\s+of\s+perquisites\s+under\s+section\s*17\s*\(\s*2\s*\)/i,
    /perquisites.*17\s*\(\s*2\s*\)/i,
  ]);

  const profitsInLieu17_3 = pick('salary.profitsInLieu', [
    /profits\s+in\s+lieu\s+of\s+salary\s+under\s+section\s*17\s*\(\s*3\s*\)/i,
    /profits?\s+in\s+lieu.*17\s*\(\s*3\s*\)/i,
  ]);

  const ltaSec10Raw = pick(
    'salary.ltaExempt',
    [
      /travel\s+concession\s+or\s+assistance\s+under\s+section\s*10\s*\(\s*5\s*\)/i,
      /leave\s+travel\s+(?:allowance|concession).*10\s*\(\s*5\s*\)/i,
      /\blta\b.*10\s*\(\s*5\s*\)/i,
    ],
    'last',
    2,
    'last',
  );

  let hraSec10Raw = pick(
    'salary.hraExempt',
    [
      /house\s+rent\s+allowance\s+under\s+section\s*10\s*\(\s*13a\s*\)/i,
      /allowances\s+to\s+the\s+extent\s+exempt.*10\s*\(\s*13a\s*\)/i,
      /hra\s*.*10\s*\(\s*13a\s*\)/i,
      /total\s+amount\s+of\s+exemption\s+claimed\s+under\s+section\s*10/i,
    ],
    'last',
    2,
    'last',
  );

  const gratuityExemptRaw = pick(
    'salary.ltaExempt',
    [
      /death[-\s]*cum[-\s]*retirement\s+gratuity.*10\s*\(\s*10\s*\)/i,
      /gratuity.*section\s*10\s*\(\s*10\s*\)/i,
      /10\s*\(\s*10\s*\)(?!\s*a)/i,
    ],
    'last',
    2,
    'last',
  );

  const leaveEncashExemptRaw = pick(
    'salary.ltaExempt',
    [
      /cash\s+equivalent\s+of\s+leave.*10\s*\(\s*10aa\s*\)/i,
      /leave\s+encashment.*10\s*\(\s*10aa\s*\)/i,
      /10\s*\(\s*10aa\s*\)/i,
    ],
    'last',
    2,
    'last',
  );

  const standardDeduction = pick('salary.standardDeductionInfo', [
    /standard\s+deduction\s+under\s+section\s*16\s*\(\s*ia\s*\)/i,
    /standard\s+deduction/i,
  ]);

  const entertainmentAllowance = pick('salary.standardDeductionInfo', [
    /entertainment\s+allowance\s+under\s+section\s*16\s*\(\s*ii\s*\)/i,
    /entertainment\s+allowance/i,
  ]);

  let professionalTax = pick('salary.professionalTax', [
    /tax\s+on\s+employment\s+under\s+section\s*16\s*\(\s*iii\s*\)/i,
    /professional\s+tax/i,
  ]);

  let sec80C = pick('deductions.sec123_80C', [
    /deduction\s+in\s+respect\s+of\s+life\s+insurance.*80c/i,
    /section\s*80c\b(?!cd)/i,
    /sec\s*123\s*\(\s*80c\s*\)/i,
  ]);

  const sec80CCD1B = pick('deductions.selfNps80CCD1B', [
    /80ccd\s*\(\s*1b\s*\)/i,
    /additional\s+contribution\s+to\s+nps/i,
  ]);

  let sec80CCD2 = pick('salary.employerNps', [
    /80ccd\s*\(\s*2\s*\)/i,
    /employer.*contribution.*nps/i,
  ]);

  let sec80D = pick('deductions.healthSelfFamily', [
    /section\s*80d\b/i,
    /health\s+insurance\s+premia.*80d/i,
  ]);

  const sec80E = pick('deductions.educationLoan80E', [
    /interest\s+on\s+loan\s+taken\s+for\s+higher\s+education.*80e/i,
    /section\s*80e\b(?!ea|eb)/i,
  ]);

  const sec80G = pick('deductions.donations80G_50', [
    /donations\s+to\s+certain\s+funds.*80g/i,
    /section\s*80g\b(?!g|ga|gc)/i,
  ]);

  const sec80TTA = pick('deductions.savings80TTA_TTBInfo', [
    /section\s*80tta\b/i,
    /interest\s+on\s+deposits\s+in\s+savings\s+account.*80tta/i,
  ]);

  const sec80TTB = pick('deductions.savings80TTA_TTBInfo', [
    /section\s*80ttb\b/i,
    /interest\s+on\s+deposits.*senior.*80ttb/i,
  ]);

  // Use 'last' instead of 'max' so dual-column TRACES Part A "Total (Rs.) <Paid> <TaxDeducted>" rows pick TDS, not gross salary.
  let tdsSalary = pick(
    'taxesPaid.tdsSalary',
    [
      /total\s*\(\s*rs\.?\s*\).*tax\s+deposited/i,
      /total\s+tax\s+deducted\s*(?:and|\/)\s*(?:deposited|remitted)/i,
      /amount\s+of\s+tax\s+deducted\s+at\s+source/i,
      /total\s+amount\s+of\s+tax\s+deposited\/remitted/i,
      /total\s*\(\s*rs\.?\s*\)/i,
      /net\s+tax\s+payable.*tds/i,
    ],
    'last',
  );

  // Statutory ratio self-correction for multi-number PDF lines (e.g. [Gross | Exempt | Taxable])
  const exemptionGuardWarnings: string[] = [];
  const pickValidSmallerCandidate = (
    candidates: number[] | undefined,
    currentVal: number,
    maxAllowed: number,
  ): number | null => {
    if (!candidates || candidates.length < 2) return null;
    const valid = candidates.filter((n) => n > 0 && n < currentVal && n <= maxAllowed);
    if (valid.length === 0) return null;
    return Math.max(...valid);
  };

  if (salary17_1 > 0 && hraSec10Raw > salary17_1 * 0.55) {
    const correctedHra = pickValidSmallerCandidate(
      candidateLineMap['salary.hraExempt']?.numbers,
      hraSec10Raw,
      salary17_1 * 0.55,
    );
    if (correctedHra !== null) {
      hraSec10Raw = correctedHra;
      exemptionGuardWarnings.push('Auto-corrected HRA column shift');
    }
  }

  if (professionalTax > 2500) {
    const correctedPt = pickValidSmallerCandidate(
      candidateLineMap['salary.professionalTax']?.numbers,
      professionalTax,
      2500,
    );
    if (correctedPt !== null) {
      professionalTax = correctedPt;
      exemptionGuardWarnings.push('Auto-corrected Professional Tax column shift');
    }
  }

  if (salary17_1 > 0 && tdsSalary > salary17_1 * 0.42) {
    const correctedTds = pickValidSmallerCandidate(
      candidateLineMap['taxesPaid.tdsSalary']?.numbers,
      tdsSalary,
      salary17_1 * 0.42,
    );
    if (correctedTds !== null) {
      tdsSalary = correctedTds;
      exemptionGuardWarnings.push('Auto-corrected Salary TDS column shift');
    }
  }

  // 2D PDF spatial-grid fallback for active learned geometry rules when anchor extraction returns 0
  let usedSpatialGeometry = false;
  const lookupSpatialFallback = (targetField: string): number => {
    const rule = learnedPdfSpatial[`${spatialProfile.layoutSignature}::${targetField}`];
    if (!rule || !isParserRuleActive(rule)) return 0;
    const val = lookupSpatialCellValue(spatialProfile, rule);
    if (val !== null && val > 0) {
      usedSpatialGeometry = true;
      return val;
    }
    return 0;
  };

  if (salary17_1 === 0) salary17_1 = lookupSpatialFallback('salary.basicDa');
  if (hraSec10Raw === 0) hraSec10Raw = lookupSpatialFallback('salary.hraExempt');
  if (professionalTax === 0) professionalTax = lookupSpatialFallback('salary.professionalTax');
  if (sec80C === 0) sec80C = lookupSpatialFallback('deductions.sec123_80C');
  if (sec80D === 0) sec80D = lookupSpatialFallback('deductions.healthSelfFamily');
  if (sec80CCD2 === 0) sec80CCD2 = lookupSpatialFallback('salary.employerNps');
  if (tdsSalary === 0) tdsSalary = lookupSpatialFallback('taxesPaid.tdsSalary');

  // Guard against multi-column overflow: never let Sec 10 exemptions exceed Gross Salary 17(1)
  let ltaSec10 = ltaSec10Raw;
  if (salary17_1 > 0 && ltaSec10 > salary17_1) {
    ltaSec10 = 0;
    exemptionGuardWarnings.push(
      'Skipped LTA u/s 10(5) line because extracted amount exceeded Gross Salary u/s 17(1) — please verify manually.',
    );
  }
  let hraSec10 = hraSec10Raw;
  if (salary17_1 > 0 && hraSec10 > salary17_1) {
    hraSec10 = 0;
    exemptionGuardWarnings.push(
      'Skipped HRA u/s 10(13A) line because extracted amount exceeded Gross Salary u/s 17(1) — please verify manually.',
    );
  }
  const gratuityOrLeaveRaw = gratuityExemptRaw + leaveEncashExemptRaw;
  const gratuityOrLeaveExempt =
    salary17_1 > 0 && gratuityOrLeaveRaw > salary17_1 ? 0 : gratuityOrLeaveRaw;
  if (salary17_1 > 0 && gratuityOrLeaveRaw > salary17_1) {
    exemptionGuardWarnings.push(
      'Skipped Gratuity/Leave Encashment exemption u/s 10(10)/10(10AA) because amount exceeded Gross Salary — verify manually.',
    );
  }

  // Avoid double-counting if Form 16 only reported total Sec 10 exemption line
  const effectiveHraSec10 =
    ltaSec10 > 0 && hraSec10 > ltaSec10 && !lines.some((l) => /10\s*\(\s*13a\s*\)/i.test(l.text))
      ? Math.max(0, hraSec10 - ltaSec10)
      : hraSec10;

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

  if (profitsInLieu17_3 > 0) {
    rows.push({
      id: 'f16-17-3',
      source: 'form16',
      category: 'Salary',
      label: 'Profits in Lieu of Salary u/s 17(3)',
      sectionTag: 'PART B · SEC 17(3)',
      targetField: 'salary.profitsInLieu',
      amount: profitsInLieu17_3,
      selected: true,
      meta: 'Severance / joining bonus / compensation',
    });
  }

  if (effectiveHraSec10 > 0) {
    rows.push({
      id: 'f16-hra',
      source: 'form16',
      category: 'Salary',
      label: 'HRA / Section 10 Exemption',
      sectionTag: 'PART B · SEC 10(13A)',
      targetField: 'salary.hraExempt',
      amount: effectiveHraSec10,
      selected: true,
      meta: 'Old Regime exemption preserved automatically',
    });
  }

  if (ltaSec10 > 0) {
    rows.push({
      id: 'f16-lta',
      source: 'form16',
      category: 'Salary',
      label: 'Leave Travel Allowance (LTA) Exemption',
      sectionTag: 'PART B · SEC 10(5)',
      targetField: 'salary.ltaExempt',
      amount: ltaSec10,
      selected: true,
      meta: 'Old Regime exemption preserved automatically',
    });
  }

  if (gratuityOrLeaveExempt > 0) {
    rows.push({
      id: 'f16-retire-exempt',
      source: 'form16',
      category: 'Salary',
      label: 'Gratuity / Leave Encashment Exemption',
      sectionTag: 'PART B · SEC 10(10) / 10(10AA)',
      targetField: 'salary.ltaExempt',
      amount: gratuityOrLeaveExempt,
      selected: true,
      meta: 'Retirement exemption preserved under Section 10',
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

  if (entertainmentAllowance > 0) {
    rows.push({
      id: 'f16-16ii',
      source: 'form16',
      category: 'Salary',
      label: 'Entertainment Allowance (Govt. Employees Only)',
      sectionTag: 'PART B · SEC 16(ii)',
      targetField: 'salary.standardDeductionInfo',
      amount: entertainmentAllowance,
      selected: true,
      informationalOnly: true,
      meta: 'Deductible u/s 16(ii) only for Central/State Govt. employees (max ₹5,000)',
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

  if (sec80E > 0) {
    rows.push({
      id: 'f16-80e',
      source: 'form16',
      category: 'Deductions',
      label: 'Education Loan Interest',
      sectionTag: 'SEC 80E',
      targetField: 'deductions.educationLoan80E',
      amount: sec80E,
      selected: true,
      meta: 'Old Regime only · no upper cap',
    });
  }

  if (sec80G > 0) {
    rows.push({
      id: 'f16-80g',
      source: 'form16',
      category: 'Deductions',
      label: 'Eligible Donations u/s 80G',
      sectionTag: 'SEC 80G',
      targetField: 'deductions.donations80G_50',
      amount: sec80G,
      selected: true,
      meta: 'Defaulted to 50% bucket; adjust to 100% if notified fund',
    });
  }

  if (sec80TTA > 0 || sec80TTB > 0) {
    rows.push({
      id: 'f16-80tta-ttb',
      source: 'form16',
      category: 'Deductions',
      label: sec80TTB > 0 ? 'Savings/FD Interest Deduction (Auto-Computed)' : 'Savings Interest Deduction (Auto-Computed)',
      sectionTag: sec80TTB > 0 ? 'SEC 80TTB' : 'SEC 80TTA',
      targetField: 'deductions.savings80TTA_TTBInfo',
      amount: sec80TTB > 0 ? sec80TTB : sec80TTA,
      selected: true,
      informationalOnly: true,
      meta: 'Engine auto-calculates 80TTA/80TTB from Other Sources interest',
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
      meta: deductorTan ? `Deductor TAN: ${deductorTan}` : undefined,
    });
  }

  const caNotes: string[] = [...exemptionGuardWarnings];
  if (usedSpatialGeometry) {
    caNotes.push('Matched field via learned PDF table geometry');
  }
  if (employerName || deductorTan) {
    caNotes.push(
      `Form 16 Deductor: ${employerName || 'Employer'}${deductorTan ? ` (TAN: ${deductorTan})` : ''}${assessmentYear ? ` · ${assessmentYear}` : ''}.`,
    );
  }
  if (gratuityOrLeaveExempt > 0) {
    caNotes.push(
      `Extracted Gratuity / Leave Encashment exemption u/s 10(10)/10(10AA): ₹${gratuityOrLeaveExempt.toLocaleString('en-IN')}.`,
    );
  }
  if (entertainmentAllowance > 0) {
    caNotes.push(
      `Detected Entertainment Allowance u/s 16(ii): ₹${entertainmentAllowance.toLocaleString('en-IN')} (eligible only for Govt. employees under Old Regime).`,
    );
  }
  if (sec80G > 0) {
    caNotes.push('Verify Form 16 Sec 80G donations split (50% vs 100%) against Form 10BE certificates.');
  }
  if (profitsInLieu17_3 > 0) {
    caNotes.push('Includes Sec 17(3) profits in lieu of salary — check severance/bonus exemptions if applicable.');
  }

  const tds1Patch: Tds1Row | undefined =
    salary17_1 > 0 || tdsSalary > 0
      ? {
          tan: deductorTan || '',
          employerName: employerName || 'Employer',
          incomeChargeableSal: salary17_1,
          tdsDeducted: tdsSalary,
        }
      : undefined;

  return {
    source: 'form16',
    fileName,
    sourceTitle: 'Form 16 / Form 130 TRACES Certificate',
    entityLabel: employerName || 'Form 16 Employer',
    deductorTan,
    assessmentYear,
    caNotes: caNotes.length > 0 ? caNotes : undefined,
    tds1Patch,
    tds1RowsPatch: tds1Patch ? [tds1Patch] : undefined,
    rows,
    summaryNotes:
      rows.length > 0
        ? [
            `Extracted ${rows.length} statutory fields locally from ${lines.length} PDF text lines${deductorTan ? ` (TAN ${deductorTan})` : ''}.`,
            'Use "ADD TO EXISTING" if combining multiple employer Form 16s from a job switch.',
          ]
        : [
            'No standard Form 16 Part A/B numeric anchors were detected in this PDF.',
            'Ensure this is a digital text-based TRACES Form 16 PDF (not a flattened image scan).',
          ],
    recommendedJumpTab: 'salary',
    meta: { vendorTag },
    candidateLineMap: Object.keys(candidateLineMap).length > 0 ? candidateLineMap : undefined,
    spatialProfile,
  };
}

/**
 * Browser-only PDF reader using pdfjs-dist loaded dynamically so Node unit tests remain pure.
 * Supports password-protected TRACES PDFs (e.g., PAN+DOB).
 */
export async function parseForm16PdfFile(
  file: File,
  password?: string,
  onOcrProgress?: (pct: number) => void,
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

    let finalItems = allItems;
    let ocrNote: string | null = null;
    const nonEmptyCount = allItems.filter((item) => item.str.trim().length > 0).length;
    if (nonEmptyCount < 15) {
      const { extractOcrTextItemsFromPdf, SCANNED_PDF_OCR_NOTE } = await import('./pdfOcrFallback');
      const ocrItems = await extractOcrTextItemsFromPdf(pdfDoc, onOcrProgress);
      if (ocrItems.length > 0) {
        finalItems = ocrItems;
        ocrNote = SCANNED_PDF_OCR_NOTE;
      }
    }

    const preview = extractForm16FromTextItems(finalItems, file.name);
    if (ocrNote) {
      preview.caNotes = Array.from(new Set([...(preview.caNotes ?? []), ocrNote]));
    }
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
