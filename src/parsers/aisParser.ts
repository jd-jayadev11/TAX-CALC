import { ChallanRow } from '../engine/types';
import { PdfTextItem } from './form16Parser';
import { isParserRuleActive, LearnedJsonCodeRule, loadLearnedParsers } from './learnedParserRegistry';
import { ExtractedFieldRow, ImportTargetField, ParsedImportPreview } from './types';

export type AisPdfParseOutcome =
  | { status: 'ok'; preview: ParsedImportPreview }
  | { status: 'needs-password'; incorrectPassword: boolean; fileName: string }
  | { status: 'error'; message: string };

export type ItdCategoryBucket =
  | 'sft004-info'
  | 'it-refund-244a'
  | 'epf-192a'
  | 'winnings-194b'
  | 'vda-393-194s'
  | 'property-194ia-sft012'
  | 'rent-393-194i'
  | 'freelance-393-194j-h'
  | 'mf-income-393-194k'
  | 'dividend-393-194'
  | 'savings-interest-sft016'
  | 'interest-393-194a'
  | 'capital-gains-sft'
  | 'salary-392-192'
  | 'tcs-394-206c'
  | 'other-tds-194'
  | 'unrecognized';

export interface ItdCodeClassification {
  bucket: ItdCategoryBucket;
  tag: string;
  normalizedCode: string;
  isLongTerm?: boolean;
  isShortTerm?: boolean;
}

export interface AisChildDetailRow {
  rawText: string;
  status: 'active' | 'inactive' | 'duplicate' | 'modified' | 'deleted' | 'unknown';
  grossAmount: number;
  tdsOrTcsAmount: number;
  hasExplicitTaxCol: boolean;
}

export interface AssembledAisBlock {
  page: number;
  code: string;
  normalizedCodeKey: string;
  description: string;
  summaryCount: number;
  summaryGrossAmount: number;
  childRows: AisChildDetailRow[];
  /** Effective gross income/transaction amount (summary preferred over child sum to prevent double-counting) */
  grossAmount: number;
  /** Effective TDS/TCS summed across Active/Modified child rows (or Form 26AS row value) */
  tdsOrTcsAmount: number;
  sawChildTaxCol: boolean;
  isForm26AsRow: boolean;
  form26AsPart: 'unknown' | 'part1' | 'part3' | 'part4';
}

export interface AssembledAisDocument {
  blocks: AssembledAisBlock[];
  challanRows: ChallanRow[];
  challanTotal: number;
  assessmentYear?: string;
  totalLines: number;
}

interface UnmappedAisEntry {
  codeKey: string;
  displayCode: string;
  amount: number;
  meta: string;
}

interface AisAccumulator {
  grossSalary: number;
  savingsInterest: number;
  fdInterest: number;
  itRefundInterest: number;
  dividends: number;
  stcg111A: number;
  ltcg112A: number;
  freelance44ADA: number;
  tdsSalary: number;
  tdsOther: number;
  tcsCollected: number;
  challanTotal: number;
  challanRows: ChallanRow[];
  hasVda194S: boolean;
  hasRent194I: boolean;
  rent194IAmount: number;
  hasProperty194IA: boolean;
  property194IAAmount: number;
  hasWinnings194B: boolean;
  hasEpf192A: boolean;
  sft004Count: number;
  assessmentYear?: string;
  matchedCodes: Set<string>;
  learnedBuckets: Map<string, { codeKey: string; targetField: ImportTargetField; amount: number }>;
  unmappedEntries: Map<string, UnmappedAisEntry>;
  learnedJsonCodes: Record<string, LearnedJsonCodeRule>;
}

function createAisAccumulator(): AisAccumulator {
  return {
    grossSalary: 0,
    savingsInterest: 0,
    fdInterest: 0,
    itRefundInterest: 0,
    dividends: 0,
    stcg111A: 0,
    ltcg112A: 0,
    freelance44ADA: 0,
    tdsSalary: 0,
    tdsOther: 0,
    tcsCollected: 0,
    challanTotal: 0,
    challanRows: [],
    hasVda194S: false,
    hasRent194I: false,
    rent194IAmount: 0,
    hasProperty194IA: false,
    property194IAAmount: 0,
    hasWinnings194B: false,
    hasEpf192A: false,
    sft004Count: 0,
    matchedCodes: new Set<string>(),
    learnedBuckets: new Map(),
    unmappedEntries: new Map(),
    learnedJsonCodes: loadLearnedParsers().jsonCodes,
  };
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const cleaned = v
      .replace(/(?:\u20B9|\u00E2\u201A\u00B9|rs\.?|inr|[,\s])+/gi, '')
      .replace(/^\((.+)\)$/, '-$1');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function pickAmount(obj: Record<string, unknown>, keys: string[]): number {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
      const n = toNum(obj[k]);
      if (n !== 0) return Math.round(n);
    }
  }
  return 0;
}

function formatInrShort(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/**
 * Normalizes any ITD code string into a compact, zero-PII rule key:
 * e.g. "TDS-393(1) [Table: S.No. 7]" -> "TDS-393(1)[TABLE:S.NO.7]"
 */
export function normalizeCodeKey(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-')
    .trim();
}

function extractTable393SNo(text: string): string | null {
  const m =
    text.match(/393\s*\(\s*1\s*\)\s*\[?\s*TABLE\s*[:\s-]*S\.?\s*NO\.?\s*([0-9]+(?:\s*\(\s*[IVX]+\s*\))?)/i) ||
    text.match(/\bTABLE\s*[:\s-]*S\.?\s*NO\.?\s*([0-9]+(?:\s*\(\s*[IVX]+\s*\))?)/i);
  if (!m) return null;
  return m[1].replace(/\s+/g, '').toUpperCase();
}

/**
 * Unified Dual-Act Classifier supporting BOTH:
 * - Income Tax Act, 2025 (TY 2026-27): TDS-392, TDS-393(1)[Table: S.No. 1..9], TCS-394
 * - Income Tax Act, 1961 (Legacy AYs): TDS-192, TDS-192A, TDS-193, TDS-194*, TCS-206C
 * - SFT codes (SFT-004, SFT-005, SFT-012, SFT-015, SFT-016, SFT-017, SFT-018) & descriptions
 */
export function classifyItdCodeOrDescription(codeRaw: string, descRaw: string): ItdCodeClassification {
  const code = String(codeRaw || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const codeCompact = normalizeCodeKey(code);
  const desc = String(descRaw || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const combinedUpper = `${code} ${desc.toUpperCase()}`;

  const tableSNo = extractTable393SNo(code) ?? extractTable393SNo(combinedUpper);
  const tableBase = tableSNo ? tableSNo.replace(/\(.*\)$/, '') : null;
  const has393Context = /\b393\s*\(\s*1\s*\)/.test(combinedUpper) || /\bTABLE\s*[:\s-]*S\.?\s*NO\.?/.test(combinedUpper);

  // 1. SFT-004 / High-value mutual fund purchase alert (MUST stay before MF income & capital gains)
  if (
    codeCompact.includes('SFT-004') ||
    codeCompact === 'SFT004' ||
    desc.includes('purchase of mutual fund') ||
    desc.includes('high-value purchase') ||
    desc.includes('purchase of units')
  ) {
    return { bucket: 'sft004-info', tag: 'SFT-004', normalizedCode: 'SFT-004' };
  }

  // 2. Interest on Income Tax Refund (Section 244A) — check before generic interest
  if (
    desc.includes('interest from income tax refund') ||
    desc.includes('interest on income tax refund') ||
    desc.includes('income tax refund') ||
    desc.includes('interest on refund') ||
    desc.includes('section 244a') ||
    /\b244A\b/.test(combinedUpper)
  ) {
    return { bucket: 'it-refund-244a', tag: 'AIS · SEC 244A', normalizedCode: code || 'SEC-244A' };
  }

  // 3. EPF Premature Taxable Withdrawal (192A / 393(1)[Table: S.No. 3]) — check before 192/392
  if (
    /\b(?:TDS[-\s]*)?192A\b/.test(combinedUpper) ||
    (has393Context && tableBase === '3') ||
    desc.includes('premature withdrawal') ||
    desc.includes('accumulated balance due to an employee') ||
    (desc.includes('provident fund') && desc.includes('withdrawal'))
  ) {
    return {
      bucket: 'epf-192a',
      tag: 'AIS · TDS-393(1) / 192A',
      normalizedCode: code || 'TDS-192A',
    };
  }

  // 4. Winnings from Lottery / Crossword / Online Games (194B / 194BA / 393(1)[Table: S.No. 9])
  if (
    /\b(?:TDS[-\s]*)?194(?:BA|BB|B)\b/.test(combinedUpper) ||
    (has393Context && tableBase === '9') ||
    desc.includes('winnings from lottery') ||
    desc.includes('lottery') ||
    desc.includes('crossword puzzle') ||
    desc.includes('online game') ||
    desc.includes('horse race')
  ) {
    return {
      bucket: 'winnings-194b',
      tag: 'AIS · TDS-393(1) / 194B-BA',
      normalizedCode: code || 'TDS-194B',
    };
  }

  // 5. Crypto / Virtual Digital Assets (194S / 393(1)[Table: S.No. 8])
  if (
    /\b(?:TDS[-\s]*)?194S\b/.test(combinedUpper) ||
    (has393Context && tableBase === '8') ||
    desc.includes('virtual digital asset') ||
    desc.includes('crypto')
  ) {
    return {
      bucket: 'vda-393-194s',
      tag: 'AIS · TDS-393(1) / 194S',
      normalizedCode: code || 'TDS-194S',
    };
  }

  // 6. Property Sale / Purchase (TDS-194IA / SFT-012)
  if (
    /\b(?:TDS[-\s]*)?194[-\s]*IA\b/.test(combinedUpper) ||
    codeCompact.includes('SFT-012') ||
    codeCompact === 'SFT012' ||
    desc.includes('transfer of certain immovable property') ||
    desc.includes('purchase of immovable property') ||
    desc.includes('sale of immovable property')
  ) {
    return {
      bucket: 'property-194ia-sft012',
      tag: 'AIS · TDS-194IA / SFT-012',
      normalizedCode: code || 'TDS-194IA',
    };
  }

  // 7. Rent Received (194I excluding 194IB / 393(1)[Table: S.No. 2])
  const is194IB = /\b194[-\s]*IB\b/.test(combinedUpper);
  if (
    !is194IB &&
    (/\b(?:TDS[-\s]*)?194[-\s]*I\b/.test(combinedUpper) ||
      (has393Context && tableBase === '2') ||
      desc.includes('rent received'))
  ) {
    return {
      bucket: 'rent-393-194i',
      tag: 'AIS · TDS-393(1) / 194I',
      normalizedCode: code || 'TDS-194I',
    };
  }

  // 8. Professional / Technical / Commission / Brokerage / Contractor / E-Commerce Receipts
  // (194J, 194H, 194C, 194O, 393(1)[Table: S.No. 1], 393(1)[Table: S.No. 6(iii)])
  // Check Table S.No. 6(iii) BEFORE base Table S.No. 6 (interest)!
  if (
    /\b(?:TDS[-\s]*)?194(?:J|H|C|O)\b/.test(combinedUpper) ||
    (has393Context && (tableBase === '1' || tableSNo === '6(III)')) ||
    desc.includes('commission or brokerage') ||
    desc.includes('fees for professional') ||
    desc.includes('professional or technical') ||
    desc.includes('technical services') ||
    desc.includes('freelance') ||
    desc.includes('payment to contractor') ||
    desc.includes('e-commerce operator')
  ) {
    return {
      bucket: 'freelance-393-194j-h',
      tag: 'AIS · TDS-393(1) / 194J-H',
      normalizedCode: code || 'TDS-194J',
    };
  }

  // 9. Capital Gains Securities / Mutual Funds under SFT (SFT-017 / SFT-018)
  // Check BEFORE general "units of mutual fund" dividend bucket when clearly SFT-017/018 or sale of securities
  const isSftCapGains =
    codeCompact.includes('SFT-017') ||
    codeCompact === 'SFT017' ||
    codeCompact.includes('SFT-018') ||
    codeCompact === 'SFT018' ||
    desc.includes('capital gain') ||
    desc.includes('sale of securities') ||
    (codeCompact.startsWith('SFT') && desc.includes('units of mutual fund'));

  if (isSftCapGains) {
    const isLongTerm =
      desc.includes('long term') ||
      desc.includes('ltcg') ||
      codeCompact.includes('112A') ||
      codeCompact.includes('SFT-018') ||
      codeCompact === 'SFT018';
    const isShortTerm =
      desc.includes('short term') || desc.includes('stcg') || codeCompact.includes('111A');
    return {
      bucket: 'capital-gains-sft',
      tag: isLongTerm && !isShortTerm ? 'AIS · SFT-018' : 'AIS · SFT-017',
      normalizedCode: code || (isLongTerm && !isShortTerm ? 'SFT-018' : 'SFT-017'),
      isLongTerm,
      isShortTerm,
    };
  }

  // 10. Mutual Fund Income Distribution (194K / 393(1)[Table: S.No. 4])
  if (
    /\b(?:TDS[-\s]*)?194K\b/.test(combinedUpper) ||
    (has393Context && tableBase === '4') ||
    desc.includes('income received in respect of units of mutual fund') ||
    desc.includes('income in respect of units of mutual fund') ||
    desc.includes('income from units of mutual fund') ||
    desc.includes('units of mutual fund')
  ) {
    return {
      bucket: 'mf-income-393-194k',
      tag: 'AIS · TDS-393(1) / 194K',
      normalizedCode: code || 'TDS-194K',
    };
  }

  // 11. Dividends (TDS-393(1)[Table: S.No. 7], TDS-194, SFT-015)
  const isStandalone194 =
    codeCompact === 'TDS-194' ||
    codeCompact === '194' ||
    /\bTDS[-\s]*194\b(?![A-Z])/.test(code);
  if (
    codeCompact.includes('SFT-015') ||
    codeCompact === 'SFT015' ||
    isStandalone194 ||
    (has393Context && tableBase === '7') ||
    desc.includes('dividend received') ||
    desc.includes('dividend')
  ) {
    return {
      bucket: 'dividend-393-194',
      tag: 'AIS · TDS-393(1) / 194',
      normalizedCode: code || 'SFT-015',
    };
  }

  // 12. Savings Bank Interest (SFT-016)
  if (
    codeCompact.includes('SFT-016') ||
    codeCompact === 'SFT016' ||
    desc.includes('interest from savings bank') ||
    desc.includes('savings bank')
  ) {
    return {
      bucket: 'savings-interest-sft016',
      tag: 'AIS · SFT-016',
      normalizedCode: code || 'SFT-016',
    };
  }

  // 13. Interest on Securities / Bonds / FD / Deposits
  // (TDS-393(1)[Table: S.No. 5], TDS-393(1)[Table: S.No. 6], TDS-193, TDS-194A, SFT-005)
  if (
    codeCompact.includes('SFT-005') ||
    codeCompact === 'SFT005' ||
    /\b(?:TDS[-\s]*)?193\b/.test(code) ||
    /\b(?:TDS[-\s]*)?194A\b/.test(combinedUpper) ||
    (has393Context && (tableBase === '5' || tableBase === '6')) ||
    desc.includes('interest received on securities') ||
    desc.includes('interest on securities') ||
    desc.includes('interest from deposit') ||
    desc.includes('interest other than interest on securities') ||
    desc.includes('fixed deposit') ||
    desc.includes('term deposit')
  ) {
    return {
      bucket: 'interest-393-194a',
      tag: 'AIS · TDS-393(1) / 194A',
      normalizedCode: code || 'TDS-194A',
    };
  }

  // 14. Salary (TDS-392 / TDS-192)
  if (
    codeCompact.includes('TDS-392') ||
    codeCompact === '392' ||
    /\bTDS[-\s]*392\b/.test(code) ||
    codeCompact.includes('TDS-192') ||
    codeCompact === '192' ||
    /\bTDS[-\s]*192\b/.test(code) ||
    desc.includes('salary received') ||
    desc.includes('gross salary') ||
    desc.includes('salary')
  ) {
    return {
      bucket: 'salary-392-192',
      tag: 'AIS · TDS-392 / 192',
      normalizedCode: code || 'TDS-392 / 192',
    };
  }

  // 15. TCS (TCS-394 / TCS-206C)
  if (
    codeCompact.includes('TCS-394') ||
    codeCompact === '394' ||
    /\bTCS[-\s]*394\b/.test(code) ||
    codeCompact.includes('TCS-206C') ||
    codeCompact.includes('206C') ||
    codeCompact.startsWith('TCS') ||
    desc.includes('tax collected at source') ||
    desc.includes('tax collected')
  ) {
    return {
      bucket: 'tcs-394-206c',
      tag: 'AIS · TCS-394 / 206C',
      normalizedCode: code || 'TCS-394 / 206C',
    };
  }

  // 16. Known residual 194* credit sections (e.g., 194IB tenant rent TDS)
  if (is194IB) {
    return {
      bucket: 'other-tds-194',
      tag: 'AIS · TDS-194IB',
      normalizedCode: code || 'TDS-194IB',
    };
  }

  // 17. Unrecognized / new unseen ITD code -> surfaced for self-learning
  return {
    bucket: 'unrecognized',
    tag: 'UNMAPPED CODE',
    normalizedCode: code,
  };
}

function tryApplyLearnedRule(
  codeKeys: string[],
  grossAmount: number,
  tdsAmount: number,
  acc: AisAccumulator,
  isTcsHint = false,
): boolean {
  let matchedRule: LearnedJsonCodeRule | undefined;
  for (const k of codeKeys) {
    if (!k) continue;
    const candidate = acc.learnedJsonCodes[k];
    if (candidate && isParserRuleActive(candidate)) {
      matchedRule = candidate;
      break;
    }
  }
  if (!matchedRule) return false;

  const targetIsTaxPaid = matchedRule.targetField.startsWith('taxesPaid.');
  const val =
    targetIsTaxPaid && tdsAmount > 0
      ? tdsAmount
      : grossAmount > 0
        ? grossAmount
        : tdsAmount;

  if (val > 0) {
    const bucketKey = `${matchedRule.codeKey}::${matchedRule.targetField}`;
    const existing = acc.learnedBuckets.get(bucketKey);
    acc.learnedBuckets.set(bucketKey, {
      codeKey: matchedRule.codeKey,
      targetField: matchedRule.targetField as ImportTargetField,
      amount: (existing?.amount ?? 0) + val,
    });
    acc.matchedCodes.add(matchedRule.codeKey);
  }

  // If the learned rule maps the gross amount to an income field, still capture any accompanying TDS/TCS credit
  if (!targetIsTaxPaid && tdsAmount > 0) {
    if (isTcsHint) acc.tcsCollected += tdsAmount;
    else acc.tdsOther += tdsAmount;
  }
  return true;
}

function applyClassificationToAccumulator(
  cls: ItdCodeClassification,
  codeKey: string,
  displayCode: string,
  descLower: string,
  amount: number,
  tdsAmount: number,
  acc: AisAccumulator,
  opts?: { isForm26AsRow?: boolean; sawChildTaxCol?: boolean },
): void {
  const track = (fallback: string) => {
    if (fallback) acc.matchedCodes.add(fallback);
  };
  const is26As = opts?.isForm26AsRow === true;

  switch (cls.bucket) {
    case 'sft004-info':
      acc.sft004Count += 1;
      track('SFT-004');
      return;

    case 'it-refund-244a':
      if (amount > 0) {
        acc.itRefundInterest += amount;
        track('SEC-244A');
      }
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track('SEC-244A');
      }
      return;

    case 'epf-192a': {
      const epfTds = tdsAmount > 0 ? tdsAmount : is26As || descLower.includes('tax deducted') ? amount : 0;
      if (epfTds > 0) acc.tdsSalary += epfTds;
      acc.hasEpf192A = true;
      track(cls.normalizedCode || 'TDS-192A');
      return;
    }

    case 'winnings-194b': {
      const winTds = tdsAmount > 0 ? tdsAmount : is26As || descLower.includes('tax deducted') ? amount : 0;
      if (winTds > 0) acc.tdsOther += winTds;
      acc.hasWinnings194B = true;
      track(cls.normalizedCode || 'TDS-194B');
      return;
    }

    case 'vda-393-194s': {
      const vdaTds = tdsAmount > 0 ? tdsAmount : is26As || descLower.includes('tax deducted') ? amount : 0;
      if (vdaTds > 0) acc.tdsOther += vdaTds;
      acc.hasVda194S = true;
      track(cls.normalizedCode || 'TDS-194S');
      return;
    }

    case 'property-194ia-sft012': {
      const propTds = tdsAmount > 0 ? tdsAmount : is26As || descLower.includes('tax deducted') ? amount : 0;
      if (propTds > 0) acc.tdsOther += propTds;
      if (!is26As && amount > 0 && !descLower.includes('tax deducted')) {
        acc.property194IAAmount += amount;
      }
      acc.hasProperty194IA = true;
      track(cls.normalizedCode || 'TDS-194IA');
      return;
    }

    case 'rent-393-194i': {
      const rentTds = tdsAmount > 0 ? tdsAmount : is26As || descLower.includes('tax deducted') ? amount : 0;
      if (rentTds > 0) acc.tdsOther += rentTds;
      if (!is26As && amount > 0 && !descLower.includes('tax deducted')) {
        acc.rent194IAmount += amount;
      }
      acc.hasRent194I = true;
      track(cls.normalizedCode || 'TDS-194I');
      return;
    }

    case 'savings-interest-sft016':
      if (amount > 0) {
        acc.savingsInterest += amount;
        track('SFT-016');
      }
      return;

    case 'interest-393-194a':
      if (is26As) {
        const credit = tdsAmount > 0 ? tdsAmount : amount;
        if (credit > 0) acc.tdsOther += credit;
      } else {
        if (amount > 0) acc.fdInterest += amount;
        if (tdsAmount > 0) acc.tdsOther += tdsAmount;
      }
      track(cls.normalizedCode || 'TDS-194A');
      return;

    case 'mf-income-393-194k':
    case 'dividend-393-194':
      if (is26As) {
        const credit = tdsAmount > 0 ? tdsAmount : amount;
        if (credit > 0) acc.tdsOther += credit;
      } else {
        if (amount > 0) acc.dividends += amount;
        if (tdsAmount > 0) acc.tdsOther += tdsAmount;
      }
      track(cls.normalizedCode || (cls.bucket === 'mf-income-393-194k' ? 'TDS-194K' : 'SFT-015'));
      return;

    case 'freelance-393-194j-h':
      if (is26As) {
        const credit = tdsAmount > 0 ? tdsAmount : amount;
        if (credit > 0) acc.tdsOther += credit;
      } else {
        if (amount > 0) acc.freelance44ADA += amount;
        if (tdsAmount > 0) acc.tdsOther += tdsAmount;
      }
      track(cls.normalizedCode || 'TDS-194J');
      return;

    case 'capital-gains-sft':
      if (amount > 0) {
        if (cls.isLongTerm && !cls.isShortTerm) {
          acc.ltcg112A += amount;
          track(cls.normalizedCode.includes('18') ? 'SFT-018' : 'SFT-017 (LTCG)');
        } else {
          acc.stcg111A += amount;
          track(cls.normalizedCode.includes('18') ? 'SFT-018 (STCG)' : 'SFT-017');
        }
      }
      return;

    case 'salary-392-192':
      if (is26As) {
        const salTds = tdsAmount > 0 ? tdsAmount : amount;
        if (salTds > 0) acc.tdsSalary += salTds;
        track(cls.normalizedCode || 'TDS-392 / 192');
      } else if (tdsAmount > 0) {
        acc.tdsSalary += tdsAmount;
        if (amount > 0 && amount > tdsAmount) {
          acc.grossSalary += amount;
        }
        track(cls.normalizedCode || 'TDS-392 / 192');
      } else if (amount > 0 && descLower.includes('tax deducted')) {
        acc.tdsSalary += amount;
        track(cls.normalizedCode || 'TDS-392 / 192');
      } else if (amount > 0) {
        acc.grossSalary += amount;
        track(cls.normalizedCode || 'TDS-392 / 192');
      }
      return;

    case 'tcs-394-206c': {
      let tcsVal = 0;
      if (opts?.sawChildTaxCol) {
        tcsVal = tdsAmount;
      } else if (tdsAmount > 0) {
        tcsVal = tdsAmount;
      } else if (is26As || amount < 50000) {
        tcsVal = amount;
      }
      if (tcsVal > 0) {
        acc.tcsCollected += tcsVal;
      }
      track(cls.normalizedCode || 'TCS-394 / 206C');
      return;
    }

    case 'other-tds-194':
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track(cls.normalizedCode || 'TDS-194*');
      } else if (amount > 0 && (is26As || descLower.includes('tax deducted'))) {
        acc.tdsOther += amount;
        track(cls.normalizedCode || 'TDS-194*');
      }
      return;

    case 'unrecognized': {
      const unrecognizedAmt = amount > 0 ? amount : tdsAmount;
      if (codeKey && unrecognizedAmt > 0) {
        const prev = acc.unmappedEntries.get(codeKey);
        const shownCode = displayCode || codeKey;
        acc.unmappedEntries.set(codeKey, {
          codeKey,
          displayCode: shownCode,
          amount: (prev?.amount ?? 0) + unrecognizedAmt,
          meta: `New ITD Code (${shownCode}) — pick field to teach parser`,
        });
      }
    }
  }
}

/**
 * STAGE 2: Dual-Act Semantic & Learned Brain Classifier for an assembled PDF/Text block.
 */
export function classifyAisBlock(
  block: AssembledAisBlock,
  acc?: AisAccumulator,
): { cls: ItdCodeClassification; codeKey: string; learnedTargetField?: ImportTargetField } {
  const targetAcc = acc ?? createAisAccumulator();
  const codeKey = block.normalizedCodeKey || normalizeCodeKey(block.code);
  const rawUpperCode = block.code.replace(/\s+/g, ' ').trim().toUpperCase();
  const isTcsHint = /\bTCS\b|\b206C\b|\b394\b/i.test(block.code) || block.form26AsPart === 'part3';

  const lookupKeys = [codeKey, rawUpperCode].filter(Boolean);
  let learnedTargetField: ImportTargetField | undefined;
  for (const k of lookupKeys) {
    const rule = targetAcc.learnedJsonCodes[k];
    if (rule && isParserRuleActive(rule)) {
      learnedTargetField = rule.targetField as ImportTargetField;
      break;
    }
  }

  const cls = classifyItdCodeOrDescription(block.code, block.description);

  if (acc) {
    if (
      !tryApplyLearnedRule(lookupKeys, block.grossAmount, block.tdsOrTcsAmount, acc, isTcsHint)
    ) {
      applyClassificationToAccumulator(
        cls,
        codeKey,
        block.code || codeKey,
        block.description.toLowerCase(),
        block.grossAmount,
        block.tdsOrTcsAmount,
        acc,
        {
          isForm26AsRow: block.isForm26AsRow,
          sawChildTaxCol: block.sawChildTaxCol,
        },
      );
    }
  }

  return { cls, codeKey, learnedTargetField };
}

function classifyAndAccumulateEntry(entry: Record<string, unknown>, acc: AisAccumulator): void {
  const codeRaw = String(
    entry.infoCode ??
      entry.informationCode ??
      entry.code ??
      entry.section ??
      entry.sectionCode ??
      entry.infoCat ??
      entry.category ??
      entry.infoSubCat ??
      '',
  )
    .toUpperCase()
    .trim();

  const catRaw = String(entry.infoCat ?? '').toUpperCase().trim();
  const subCatRaw = String(entry.infoSubCat ?? '').toLowerCase().trim();

  const descRaw = String(
    entry.description ??
      entry.informationDescription ??
      entry.infoDesc ??
      entry.particulars ??
      entry.label ??
      subCatRaw ??
      '',
  )
    .toLowerCase()
    .trim();

  const amount = pickAmount(entry, [
    'derivedValue',
    'tsAmt',
    'tisAmount',
    'reportedValue',
    'repAmt',
    'aisAmount',
    'reportedAmount',
    'grossAmount',
    'amountPaid',
    'amount',
    'value',
    'totalAmount',
  ]);

  const tdsAmount = pickAmount(entry, [
    'tdsDeducted',
    'taxDeducted',
    'taxCollected',
    'tcsCollected',
    'tcsAmount',
    'tcs',
    'tdsAmount',
    'tds',
    'taxDeposited',
  ]);

  const codeKey =
    catRaw && subCatRaw
      ? `${catRaw}::${subCatRaw}`
      : codeRaw || catRaw || subCatRaw;

  const compactKey = normalizeCodeKey(codeRaw || catRaw);
  const isTcsHint = /\bTCS\b|\b206C\b|\b394\b/i.test(codeRaw || catRaw);

  // Check learned JSON code rules before built-in dual-act classification
  if (tryApplyLearnedRule([codeKey, codeRaw, compactKey, catRaw], amount, tdsAmount, acc, isTcsHint)) {
    return;
  }

  const cls = classifyItdCodeOrDescription(codeRaw || catRaw, descRaw);
  applyClassificationToAccumulator(cls, codeKey, codeRaw || catRaw, descRaw, amount, tdsAmount, acc);
}

function walkAndCollectEntries(node: unknown, acc: AisAccumulator): void {
  if (!node || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (const item of node) {
      walkAndCollectEntries(item, acc);
    }
    return;
  }

  const obj = node as Record<string, unknown>;

  if (!acc.assessmentYear && typeof obj.assessmentYear === 'string' && obj.assessmentYear.trim()) {
    acc.assessmentYear = `AY ${obj.assessmentYear.replace(/^AY\s*/i, '').trim()}`;
  }

  // Standard ITD AIS entry object check (check before direct key-value fallback to avoid double-counting)
  const hasAmountHint =
    'reportedValue' in obj ||
    'derivedValue' in obj ||
    'tsAmt' in obj ||
    'tisAmount' in obj ||
    'repAmt' in obj ||
    'aisAmount' in obj ||
    'amount' in obj ||
    'tdsDeducted' in obj ||
    'taxDeducted' in obj ||
    'taxCollected' in obj ||
    'tcsCollected' in obj;
  const hasEntryKeys =
    'infoCode' in obj ||
    'informationCode' in obj ||
    'sectionCode' in obj ||
    'section' in obj ||
    'infoSubCat' in obj ||
    ('infoCat' in obj && hasAmountHint) ||
    ('code' in obj && hasAmountHint);

  if (hasEntryKeys) {
    classifyAndAccumulateEntry(obj, acc);
    return;
  }

  // Direct key-value fallback map (e.g., { "SFT-005": 42000, "SFT-016": 12400 })
  for (const [key, val] of Object.entries(obj)) {
    const upperKey = key.toUpperCase();
    if (typeof val === 'number' || typeof val === 'string') {
      const n = Math.round(toNum(val));
      if (n <= 0) continue;
      if (upperKey === 'SFT-016' || upperKey === 'SFT016' || upperKey === 'SAVINGSINTEREST') {
        acc.savingsInterest += n;
        acc.matchedCodes.add('SFT-016');
      } else if (upperKey === 'SFT-005' || upperKey === 'SFT005' || upperKey === 'FDINTEREST') {
        acc.fdInterest += n;
        acc.matchedCodes.add('SFT-005');
      } else if (upperKey === 'SFT-015' || upperKey === 'SFT015' || upperKey === 'DIVIDENDS') {
        acc.dividends += n;
        acc.matchedCodes.add('SFT-015');
      } else if (upperKey === 'SFT-017' || upperKey === 'SFT017' || upperKey === 'STCG111A') {
        acc.stcg111A += n;
        acc.matchedCodes.add('SFT-017');
      } else if (upperKey === 'SFT-018' || upperKey === 'SFT018' || upperKey === 'LTCG112A') {
        acc.ltcg112A += n;
        acc.matchedCodes.add('SFT-018');
      } else if (upperKey === 'ITREFUNDINTEREST' || upperKey === '244A') {
        acc.itRefundInterest += n;
        acc.matchedCodes.add('SEC-244A');
      } else if (upperKey === 'GROSSSALARY') {
        acc.grossSalary += n;
        acc.matchedCodes.add('TDS-392 / 192');
      } else if (upperKey === 'TDS-392' || upperKey === 'TDS-192' || upperKey === 'TDSSALARY') {
        acc.tdsSalary += n;
        acc.matchedCodes.add(upperKey === 'TDS-392' ? 'TDS-392' : 'TDS-192');
      } else if (upperKey === 'TCS-394' || upperKey === 'TCS-206C' || upperKey === 'TCSCOLLECTED') {
        acc.tcsCollected += n;
        acc.matchedCodes.add(upperKey === 'TCS-394' ? 'TCS-394' : 'TCS-206C');
      } else if (
        upperKey === 'TDS-194' ||
        upperKey === 'TDS-194A' ||
        upperKey === 'TDS-194J' ||
        upperKey === 'TDS-194IB' ||
        upperKey === 'TDSOTHER'
      ) {
        acc.tdsOther += n;
        acc.matchedCodes.add(upperKey);
      }
    }
  }

  // Recurse into nested arrays/objects (such as aisSummary, sftInfo, tdsTcsInfo, informationCategory)
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      walkAndCollectEntries(val, acc);
    }
  }
}

function buildRowsAndNotesFromAccumulator(
  acc: AisAccumulator,
  fileName: string,
  sourceTitle: string,
  extraNotes: string[],
  defaultFallbackNote: string,
): ParsedImportPreview {
  const rows: ExtractedFieldRow[] = [];

  if (acc.grossSalary > 0) {
    rows.push({
      id: 'ais-salary',
      source: 'ais',
      category: 'Salary',
      label: 'Gross Salary Reported in AIS (TDS-392 / 192)',
      sectionTag: 'AIS · TDS-392 / 192',
      targetField: 'salary.basicDa',
      amount: acc.grossSalary,
      selected: false,
      meta: 'Unchecked by default so Form 16 stays primary; still reconciled automatically',
    });
  }

  if (acc.savingsInterest > 0) {
    rows.push({
      id: 'ais-savings',
      source: 'ais',
      category: 'Other Sources',
      label: 'Savings Bank Interest',
      sectionTag: 'AIS · SFT-016',
      targetField: 'otherSources.savingsInterest',
      amount: acc.savingsInterest,
      selected: true,
      meta: 'Eligible for 80TTA / 80TTB under Old Regime',
    });
  }

  if (acc.fdInterest > 0) {
    rows.push({
      id: 'ais-fd',
      source: 'ais',
      category: 'Other Sources',
      label: 'Interest on Securities / Bonds / FD / Deposits',
      sectionTag: 'AIS · TDS-393(1) / 194A',
      targetField: 'otherSources.fdRdBondInterest',
      amount: acc.fdInterest,
      selected: true,
    });
  }

  if (acc.itRefundInterest > 0) {
    rows.push({
      id: 'ais-it-refund',
      source: 'ais',
      category: 'Other Sources',
      label: 'Interest on Income Tax Refund (Sec 244A)',
      sectionTag: 'AIS · SEC 244A',
      targetField: 'otherSources.itRefundInterest',
      amount: acc.itRefundInterest,
      selected: true,
    });
  }

  if (acc.dividends > 0) {
    rows.push({
      id: 'ais-dividends',
      source: 'ais',
      category: 'Other Sources',
      label: 'Gross Dividends / MF Income Distribution',
      sectionTag: 'AIS · TDS-393(1) / 194',
      targetField: 'otherSources.dividends',
      amount: acc.dividends,
      selected: true,
    });
  }

  if (acc.freelance44ADA > 0) {
    rows.push({
      id: 'ais-194j',
      source: 'ais',
      category: 'Business & F&O',
      label: 'Professional / Technical / Commission Receipts (44ADA)',
      sectionTag: 'AIS · TDS-393(1) / 194J-H',
      targetField: 'business.grossReceipts44ADA',
      amount: acc.freelance44ADA,
      selected: true,
      meta: 'Mapped to Presumptive Profession (50% profit default)',
    });
  }

  if (acc.tdsSalary > 0) {
    rows.push({
      id: 'ais-tds-192',
      source: 'ais',
      category: 'Taxes Paid',
      label: 'Salary TDS (Section 392 / 192)',
      sectionTag: 'AIS · TDS-392 / 192',
      targetField: 'taxesPaid.tdsSalary',
      amount: acc.tdsSalary,
      selected: true,
    });
  }

  if (acc.tdsOther > 0) {
    rows.push({
      id: 'ais-tds-other',
      source: 'ais',
      category: 'Taxes Paid',
      label: 'Non-Salary TDS (393(1) / 194*)',
      sectionTag: 'AIS · TDS-393(1) / 194*',
      targetField: 'taxesPaid.tdsOther',
      amount: acc.tdsOther,
      selected: true,
    });
  }

  if (acc.stcg111A > 0) {
    rows.push({
      id: 'ais-stcg-111a',
      source: 'ais',
      category: 'Capital Gains',
      label: 'Equity STCG Reported in AIS (SFT-017)',
      sectionTag: 'AIS · SFT-017',
      targetField: 'capitalGains.stcg111A',
      amount: acc.stcg111A,
      selected: true,
      meta: 'Cross-checked against Broker Tax P&L in AIS Reconcile',
    });
  }

  if (acc.ltcg112A > 0) {
    rows.push({
      id: 'ais-ltcg-112a',
      source: 'ais',
      category: 'Capital Gains',
      label: 'Equity LTCG Reported in AIS (SFT-018)',
      sectionTag: 'AIS · SFT-018',
      targetField: 'capitalGains.ltcg112A',
      amount: acc.ltcg112A,
      selected: true,
      meta: 'Verify Jan 31, 2018 grandfathering vs Broker P&L',
    });
  }

  if (acc.tcsCollected > 0) {
    rows.push({
      id: 'ais-tcs-206c',
      source: 'ais',
      category: 'Taxes Paid',
      label: 'Tax Collected at Source (TCS u/s 394 / 206C)',
      sectionTag: 'AIS · TCS-394 / 206C',
      targetField: 'taxesPaid.tcsCollected',
      amount: acc.tcsCollected,
      selected: true,
    });
  }

  if (acc.challanTotal > 0) {
    rows.push({
      id: 'ais-challans-part4',
      source: 'ais',
      category: 'Taxes Paid',
      label: 'Advance / Self-Assessment Tax Challans (Part IV / 280)',
      sectionTag: '26AS · PART IV',
      targetField: 'taxesPaid.advanceTaxChallans',
      amount: acc.challanTotal,
      selected: true,
      meta: acc.challanRows.length > 0 ? `${acc.challanRows.length} challan row(s) extracted` : undefined,
    });
  }

  for (const [bKey, bucket] of acc.learnedBuckets.entries()) {
    rows.push({
      id: `ais-learned-${bKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      source: 'ais',
      category: bucket.targetField.startsWith('taxesPaid.')
        ? 'Taxes Paid'
        : bucket.targetField.startsWith('capitalGains.')
          ? 'Capital Gains'
          : bucket.targetField.startsWith('business.')
            ? 'Business & F&O'
            : bucket.targetField.startsWith('salary.')
              ? 'Salary'
              : bucket.targetField.startsWith('deductions.')
                ? 'Deductions'
                : 'Other Sources',
      label: `Learned ITD Code (${bucket.codeKey})`,
      sectionTag: `LEARNED · ${bucket.codeKey}`,
      targetField: bucket.targetField,
      amount: bucket.amount,
      selected: true,
      meta: `Auto-mapped using learned rule → ${bucket.targetField}`,
    });
  }

  for (const unmapped of acc.unmappedEntries.values()) {
    rows.push({
      id: `ais-unmapped-${unmapped.codeKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      source: 'ais',
      category: 'Other Sources',
      label: `Unrecognized Code (${unmapped.displayCode})`,
      sectionTag: 'UNMAPPED CODE',
      targetField: 'otherSources.fdRdBondInterest',
      amount: unmapped.amount,
      selected: false,
      meta: unmapped.meta,
      unmappedCodeKey: unmapped.codeKey,
    });
  }

  const codesList = Array.from(acc.matchedCodes);
  const caNotes: string[] = [];
  if (acc.learnedBuckets.size > 0) {
    caNotes.push(`Auto-mapped ${acc.learnedBuckets.size} AIS/TIS code(s) using learned parser memory.`);
  }
  if (codesList.length > 0) {
    caNotes.push(`${sourceTitle} matched codes: ${codesList.join(', ')}${acc.assessmentYear ? ` (${acc.assessmentYear})` : ''}.`);
  }
  if (acc.hasVda194S) {
    caNotes.push(
      'Detected Sec 393(1) / 194S Crypto/VDA 1% TDS — report exact VDA sale consideration and cost of acquisition in Schedule VDA (flat 30% tax).',
    );
  }
  if (acc.hasRent194I) {
    const rentSuffix =
      acc.rent194IAmount > 0 ? ` (${formatInrShort(acc.rent194IAmount)} gross rent detected)` : '';
    caNotes.push(
      `Detected Sec 393(1) / 194I Rent Received TDS${rentSuffix} — verify rental income under House Property (Let-Out) with municipal tax & loan interest context.`,
    );
  }
  if (acc.hasProperty194IA) {
    const propSuffix =
      acc.property194IAAmount > 0
        ? ` (${formatInrShort(acc.property194IAAmount)} gross property consideration detected)`
        : '';
    caNotes.push(
      `Detected Sec 194IA / SFT-012 Immovable Property Transaction${propSuffix} — verify Capital Gains (sale) or source of funds (purchase) separately.`,
    );
  }
  if (acc.hasWinnings194B) {
    caNotes.push(
      'Detected Winnings from Lottery / Crossword / Online Games (Sec 194B / 194BA / 393(1)[Table: S.No. 9]) — report under Schedule OS 115BB / 115BBJ (flat 30% tax).',
    );
  }
  if (acc.hasEpf192A) {
    caNotes.push(
      'Detected EPF Premature Taxable Withdrawal (Sec 192A / 393(1)[Table: S.No. 3]) — TDS credit added to Salary TDS; verify taxable withdrawal amount.',
    );
  }
  if (acc.sft004Count > 0) {
    caNotes.push(
      `Informational alert: ${acc.sft004Count} SFT-004 / high-value mutual fund purchase entry detected — NOT added to taxable income (verify source of funds).`,
    );
  }
  if (acc.dividends > 0) {
    caNotes.push('Cross-check AIS dividends / MF distributions against Broker Tax P&L to avoid double-counting.');
  }
  if (acc.stcg111A > 0 || acc.ltcg112A > 0) {
    caNotes.push('AIS SFT-017/018 may reflect gross sale values — reconcile against Broker realized gain statements.');
  }

  return {
    source: 'ais',
    fileName,
    sourceTitle,
    assessmentYear: acc.assessmentYear,
    caNotes: caNotes.length > 0 ? caNotes : undefined,
    challanRowsPatch: acc.challanRows.length > 0 ? acc.challanRows : undefined,
    rows,
    summaryNotes:
      rows.length > 0
        ? extraNotes
        : acc.sft004Count > 0
          ? [
              `Detected ${acc.sft004Count} informational SFT-004 / high-value purchase alert(s) only (no taxable income inflated).`,
            ]
          : [defaultFallbackNote],
    recommendedJumpTab:
      acc.tdsSalary > 0 || acc.tdsOther > 0 || acc.tcsCollected > 0 || acc.challanTotal > 0
        ? 'taxes-paid'
        : 'other-sources',
  };
}

/**
 * Pure parser for Income Tax Portal AIS / TIS JSON files (1961 Act & 2025 Act) with resilient fallback matching.
 */
export function parseAisJsonText(
  jsonText: string,
  fileName = 'AIS_TIS.json',
): { ok: true; preview: ParsedImportPreview } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON syntax. Please upload the raw AIS / TIS .json file downloaded from the Income Tax Portal.',
    };
  }

  const acc = createAisAccumulator();
  walkAndCollectEntries(parsed, acc);

  const codesList = Array.from(acc.matchedCodes);
  return {
    ok: true,
    preview: buildRowsAndNotesFromAccumulator(
      acc,
      fileName,
      'Income Tax Portal AIS / TIS (.JSON)',
      [
        `Matched ${codesList.length} AIS/TIS information codes: ${codesList.join(', ')}.`,
        'Review each row carefully to avoid double-counting Dividends or Capital Gains already imported via Broker Tax P&L.',
      ],
      'No recognized SFT or TDS/TCS codes (1961 Act or 2025 Act) were found in this JSON.',
    ),
  };
}

/**
 * Sample Income Tax Portal AIS/TIS JSON payload for instant local verification testing.
 */
export function createSampleAisPreview(): ParsedImportPreview {
  const samplePayload = {
    assessmentYear: '2027-28',
    taxYear: '2026-27',
    aisSummary: {
      sftInfo: [
        {
          infoCode: 'SFT-016',
          description: 'Interest from Savings Bank',
          reportedValue: 18_400,
          derivedValue: 18_400,
        },
        {
          infoCode: 'SFT-005',
          description: 'Interest from Deposit (Fixed Deposit / Term Deposit)',
          reportedValue: 94_000,
          derivedValue: 94_000,
          tdsDeducted: 9_400,
        },
        {
          infoCode: 'SFT-015',
          description: 'Dividend Income',
          reportedValue: 48_000,
          derivedValue: 48_000,
          tdsDeducted: 4_800,
        },
      ],
      tdsTcsInfo: [
        {
          infoCode: 'TDS-192',
          description: 'Salary TDS',
          reportedValue: 16_00_000,
          tdsDeducted: 1_85_000,
        },
        {
          infoCode: 'TDS-194J',
          description: 'Fees for professional or technical services',
          reportedValue: 4_20_000,
          tdsDeducted: 42_000,
        },
        {
          infoCode: 'TDS-194IB',
          description: 'Rent TDS credit',
          tdsDeducted: 12_500,
        },
      ],
    },
  };

  const parsed = parseAisJsonText(JSON.stringify(samplePayload), 'Sample_ITD_AIS_TY2026_27.json');
  if (!parsed.ok) {
    throw new Error(parsed.error);
  }
  return parsed.preview;
}

// ============================================================================
// STAGE 1: 2D SPATIAL BLOCK ASSEMBLER (DYNAMIC X/Y CLUSTERING + MULTI-LINE)
// ============================================================================

interface SpatialPdfLine {
  page: number;
  y: number;
  items: PdfTextItem[];
  text: string;
}

interface PageColumnBounds {
  codeMaxX: number;
  descMaxX: number;
  countX?: number;
  amountX?: number;
  tdsX?: number;
  statusX?: number;
}

interface NumericToken {
  val: number;
  x: number;
  raw: string;
  isFormatted: boolean;
}

const PREFIXED_ITD_CODE_RE =
  /\b(?:TDS|TCS|SFT)[-\s]?\d+(?:[A-Z]{0,2})(?:\(\d+\))?(?:\s*\[Table:\s*S\.?No\.?\s*[\w()./-]+\])?/i;

const STANDALONE_SECTION_RE =
  /\b(?:192A|192|193|194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|O|S)?|206C(?:\(\w+\))?|392|393\(\d+\)|394)\b/i;

const TABLE_WRAP_FRAGMENT_RE =
  /^\s*\[\s*Table\s*:\s*S\.?\s*No\.?\s*[\w()./-]+\s*\]/i;

const CHILD_DATE_RE =
  /\b\d{2}[-/]\d{2}[-/]\d{4}\b|\b\d{2}[-/\s](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/\s]\d{4}\b/i;

const CHILD_STATUS_RE = /\b(?:active|inactive|duplicate|modified|deleted)\b/i;

const PAGE_FOOTER_HEADER_RE =
  /^(?:page\s+\d+(?:\s+of\s+\d+)?|generated\s+on|downloaded\s+on|computer\s+generated|disclaimer|note\s*:|annual\s+information\s+statement|taxpayer\s+information\s+summary|part\s+[a-z]\b|tds\/tcs\s+information|sft\s+information|payment\s+of\s+taxes|demand\s+and\s+refund)/i;

function detectTopDownPageOrientation(items: PdfTextItem[]): Map<number, boolean> {
  const pageStats = new Map<number, { headerY?: number; footerY?: number }>();
  for (const it of items) {
    const s = (it.str || '').trim();
    if (!s) continue;
    let st = pageStats.get(it.page);
    if (!st) {
      st = {};
      pageStats.set(it.page, st);
    }
    if (
      st.headerY === undefined &&
      /\b(?:PART[-\s]*[ABIV]|ANNUAL\s+INFORMATION|TAXPAYER\s+INFORMATION|INFORMATION\s+CODE)\b/i.test(s)
    ) {
      st.headerY = it.y;
    }
    if (st.footerY === undefined && /\bpage\s+\d+(?:\s+of\s+\d+)?\b/i.test(s)) {
      st.footerY = it.y;
    }
  }
  const topDownByPage = new Map<number, boolean>();
  for (const [page, st] of pageStats.entries()) {
    // In top-down coordinate systems (e.g. OCR/canvas), header Y < footer Y
    topDownByPage.set(page, st.headerY !== undefined && st.footerY !== undefined && st.headerY < st.footerY);
  }
  return topDownByPage;
}

function reconstructSpatialLines(items: PdfTextItem[]): SpatialPdfLine[] {
  const cleaned = items
    .map((it) => ({ ...it, str: (it.str || '').replace(/\s+/g, ' ').trim() }))
    .filter((it) => it.str.length > 0);

  const topDownByPage = detectTopDownPageOrientation(cleaned);

  cleaned.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    if (Math.abs(a.y - b.y) > 4.5) {
      const topDown = topDownByPage.get(a.page) === true;
      return topDown ? a.y - b.y : b.y - a.y;
    }
    return a.x - b.x;
  });

  const lines: SpatialPdfLine[] = [];
  for (const item of cleaned) {
    const last = lines[lines.length - 1];
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= 4.5) {
      last.items.push(item);
    } else {
      lines.push({ page: item.page, y: item.y, items: [item], text: '' });
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
  }
  return lines;
}

function stripSectionCitations(text: string): string {
  return text
    .replace(/\(\s*(?:sec(?:tion)?\.?|table)\b[^)]*\)/gi, ' ')
    .replace(/\[\s*table\s*:[^\]]*\]/gi, ' ')
    .replace(/\b393\s*\(\s*1\s*\)/gi, ' ')
    .replace(/\b206C\s*\([^)]*\)/gi, ' ')
    .replace(/\bS\.?\s*No\.?\s*\d+(?:\([ivx]+\))?/gi, ' ');
}

function isIsolatedYearToken(val: number, raw: string): boolean {
  return !/[,.\u20B9]|rs|inr/i.test(raw) && val >= 2020 && val <= 2030;
}

function parseNumericToken(raw: string, contextLine: string): number | null {
  const cleaned = raw
    .replace(/(?:\u20B9|\u00E2\u201A\u00B9|rs\.?|inr|\s)+/gi, '')
    .replace(/^\((.+)\)$/, '-$1');
  if (!/^\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?$|^\d{1,10}(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const val = Math.round(toNum(cleaned));
  if (!Number.isFinite(val) || val < 0) return null;
  if (isIsolatedYearToken(val, raw)) return null;
  if (/^\d{7}$/.test(cleaned) && new RegExp(`bsr\\D{0,6}${cleaned}`, 'i').test(contextLine)) {
    return null;
  }
  return val;
}

function parseItemNumericToken(item: PdfTextItem, lineText: string): NumericToken | null {
  const val = parseNumericToken(item.str, lineText);
  if (val === null) return null;
  const isFormatted = /[,.\u20B9]|rs|inr/i.test(item.str);
  return { val, x: item.x, raw: item.str, isFormatted };
}

function extractLastPositiveAmount(text: string, allowSmallIntegers = false): number {
  const normalized = stripSectionCitations(text).replace(/,\s+(?=\d)/g, ',');
  const pattern = allowSmallIntegers
    ? /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{1,10}(?:\.\d{1,2})?\b/gi
    : /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{3,10}(?:\.\d{1,2})?\b/gi;
  const matches = normalized.match(pattern);
  if (!matches) return 0;
  for (let i = matches.length - 1; i >= 0; i--) {
    const raw = matches[i];
    const val = parseNumericToken(raw, normalized);
    if (val !== null && val > 0) return val;
  }
  return 0;
}

function isNonHeaderDataOrTitleLine(text: string): boolean {
  const trimmed = text.trim();
  if (/^part\s*[-–]?\s*(?:i{1,3}|iv|v|vi|vii|[a-z]|\d)\b/i.test(trimmed)) return true;
  if (new RegExp(`^${PREFIXED_ITD_CODE_RE.source}`, 'i').test(trimmed)) return true;
  if (CHILD_DATE_RE.test(trimmed)) return true;
  if (/\d{1,3}(?:,\d{2,3})+|\d+\.\d{2}/.test(trimmed)) return true;
  return false;
}

function detectColumnHeaders(line: SpatialPdfLine): Partial<PageColumnBounds> | null {
  if (isNonHeaderDataOrTitleLine(line.text)) return null;
  const lower = line.text.toLowerCase();

  const hasCount = /\bcount\b/.test(lower);
  const hasAmount = /\bamount\b/.test(lower);
  const hasCode = /information\s*code|\binfo\s*code\b|\bsr\.?\s*no/.test(lower);
  const hasDesc = /information\s*description|\bdescription\b/.test(lower);
  const hasStatus = /\bstatus\b/.test(lower);
  const hasTaxCol = /tax\s*deducted|tax\s*collected|\btds\s*deducted|\btcs\s*collected/.test(lower);
  const hasAmtCol = /amount\s*paid|amount\s*credited|gross\s*amount|transaction\s*amount|\bamount\b/.test(lower);
  const hasContextCol = /\bdate\b|deductor|collector|information\s*source|particulars|quarter|reported/.test(lower);

  const isSummaryHeader = (hasCount && hasAmount) || (hasCode && hasAmount && hasDesc);
  const isDetailHeader = (hasTaxCol && (hasAmtCol || hasStatus || hasContextCol)) || (hasStatus && hasAmtCol);
  if (!isSummaryHeader && !isDetailHeader) return null;

  const detected: Partial<PageColumnBounds> = {};
  let descX: number | undefined;

  for (const it of line.items) {
    const s = it.str.toLowerCase();
    if (descX === undefined && /description/.test(s)) {
      descX = it.x;
    } else if (detected.countX === undefined && /\bcount\b/.test(s)) {
      detected.countX = it.x;
    } else if (detected.statusX === undefined && /\bstatus\b/.test(s)) {
      detected.statusX = it.x;
    } else if (
      detected.tdsX === undefined &&
      /tax\s*deduct|tax\s*collect|tds\s*deduct|tcs\s*collect|^tds$|^tcs$/.test(s)
    ) {
      detected.tdsX = it.x;
    } else if (
      detected.amountX === undefined &&
      /amount\s*paid|amount\s*credit|gross\s*amount|transaction\s*amount|\bamount\b/.test(s) &&
      !/deduct|collect/.test(s)
    ) {
      detected.amountX = it.x;
    }
  }

  if (descX !== undefined) {
    detected.codeMaxX = Math.max(90, descX - 5);
  }
  const rightAnchor = detected.countX ?? detected.amountX;
  if (isSummaryHeader && rightAnchor !== undefined) {
    detected.descMaxX = Math.max(240, rightAnchor - 5);
  }
  return detected;
}

function defaultColumnBounds(): PageColumnBounds {
  return { codeMaxX: 165, descMaxX: 415 };
}

function extractSummaryNumbersAndText(
  line: SpatialPdfLine,
  bounds: PageColumnBounds,
  codeTokenToStrip: string,
): { found: boolean; count: number; amount: number; descriptionPart: string } {
  const rightThreshold = Math.min(bounds.descMaxX, 380);
  const countAndAmtTokens: NumericToken[] = [];
  const textParts: string[] = [];

  for (const it of line.items) {
    const tok = parseItemNumericToken(it, line.text);
    const inHeaderZone =
      (bounds.countX !== undefined && Math.abs(it.x - bounds.countX) < 55) ||
      (bounds.amountX !== undefined && Math.abs(it.x - bounds.amountX) < 55);

    if (tok && (inHeaderZone || (line.items.length > 1 && it.x >= rightThreshold))) {
      countAndAmtTokens.push(tok);
      continue;
    }
    textParts.push(it.str);
  }

  const descCleaned = textParts
    .join(' ')
    .replace(codeTokenToStrip, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Dynamic X-header match first (prevents swapping Count with 1–2 digit Amounts!)
  if (countAndAmtTokens.length > 0 && (bounds.amountX !== undefined || bounds.countX !== undefined)) {
    let pickedAmt: NumericToken | undefined;
    let pickedCount: NumericToken | undefined;

    if (bounds.amountX !== undefined) {
      const amtCands = countAndAmtTokens.filter((t) => {
        const dAmt = Math.abs(t.x - bounds.amountX!);
        const dCnt = bounds.countX !== undefined ? Math.abs(t.x - bounds.countX) : Infinity;
        return dAmt < 55 && dAmt <= dCnt;
      });
      if (amtCands.length > 0) {
        amtCands.sort((a, b) => Math.abs(a.x - bounds.amountX!) - Math.abs(b.x - bounds.amountX!));
        pickedAmt = amtCands[0];
      }
    }
    if (bounds.countX !== undefined) {
      const cntCands = countAndAmtTokens.filter((t) => {
        if (t === pickedAmt) return false;
        const dCnt = Math.abs(t.x - bounds.countX!);
        return dCnt < 55;
      });
      if (cntCands.length > 0) {
        cntCands.sort((a, b) => Math.abs(a.x - bounds.countX!) - Math.abs(b.x - bounds.countX!));
        pickedCount = cntCands[0];
      }
    }

    if (pickedAmt) {
      return {
        found: true,
        count: pickedCount?.val ?? 0,
        amount: pickedAmt.val,
        descriptionPart: descCleaned,
      };
    }
  }

  // Fallback for right-side numeric cluster without explicit summary headers
  if (countAndAmtTokens.length >= 2) {
    const last = countAndAmtTokens[countAndAmtTokens.length - 1];
    const secondLast = countAndAmtTokens[countAndAmtTokens.length - 2];
    return {
      found: true,
      count: secondLast.val,
      amount: last.val,
      descriptionPart: descCleaned,
    };
  }
  if (countAndAmtTokens.length === 1 && countAndAmtTokens[0].isFormatted) {
    return {
      found: true,
      count: 0,
      amount: countAndAmtTokens[0].val,
      descriptionPart: descCleaned,
    };
  }

  // Fallback for single-item lines (e.g. text-flattened summary rows or continuation lines)
  const sanitized = stripSectionCitations(
    codeTokenToStrip ? line.text.replace(codeTokenToStrip, ' ') : line.text,
  )
    .replace(/,\s+(?=\d)/g, ',')
    .trim();

  const pairMatch = sanitized.match(
    /^(.*?)\s+(\d{1,5})\s+(?:(?:\u20B9|rs\.?|inr)\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,10}(?:\.\d{1,2})?)\s*$/i,
  );
  if (pairMatch) {
    const countVal = Math.round(toNum(pairMatch[2]));
    const amtVal = parseNumericToken(pairMatch[3], sanitized);
    if (amtVal !== null && amtVal >= 0 && !isIsolatedYearToken(countVal, pairMatch[2])) {
      return {
        found: true,
        count: countVal,
        amount: amtVal,
        descriptionPart: pairMatch[1].trim(),
      };
    }
  }

  // Single formatted amount fallback (e.g. "SFT-015 Dividend Income 21,000.00")
  if (!bounds.countX && /[,.\u20B9]|rs|inr/i.test(sanitized)) {
    const amt = extractLastPositiveAmount(sanitized);
    if (amt > 0) {
      return {
        found: true,
        count: 0,
        amount: amt,
        descriptionPart: sanitized,
      };
    }
  }

  return { found: false, count: 0, amount: 0, descriptionPart: descCleaned };
}

function extractChildDetailRow(
  line: SpatialPdfLine,
  bounds: PageColumnBounds,
): AisChildDetailRow {
  const lower = line.text.toLowerCase();
  let status: AisChildDetailRow['status'] = 'unknown';
  if (/\b(?:inactive)\b/.test(lower)) status = 'inactive';
  else if (/\b(?:duplicate)\b/.test(lower)) status = 'duplicate';
  else if (/\b(?:deleted)\b/.test(lower)) status = 'deleted';
  else if (/\b(?:modified)\b/.test(lower)) status = 'modified';
  else if (/\b(?:active)\b/.test(lower)) status = 'active';

  // Skip parsing numbers on excluded rows
  if (status === 'inactive' || status === 'duplicate' || status === 'deleted') {
    return { rawText: line.text, status, grossAmount: 0, tdsOrTcsAmount: 0, hasExplicitTaxCol: false };
  }

  // 1. Dynamic X-coordinate matching ONLY when detail tax column header (tdsX) is known
  if (bounds.tdsX !== undefined) {
    let grossAmount = 0;
    let tdsOrTcsAmount = 0;
    let foundGross = false;
    let foundTax = false;

    for (const it of line.items) {
      const tok = parseItemNumericToken(it, line.text);
      if (!tok) continue;
      const dAmt = bounds.amountX !== undefined ? Math.abs(it.x - bounds.amountX) : Infinity;
      const dTds = Math.abs(it.x - bounds.tdsX);

      if (dTds < 55 && dTds < dAmt) {
        tdsOrTcsAmount = tok.val;
        foundTax = true;
      } else if (dAmt < 55 && dAmt <= dTds) {
        grossAmount = tok.val;
        foundGross = true;
      }
    }

    if (foundGross || foundTax) {
      return {
        rawText: line.text,
        status,
        grossAmount,
        tdsOrTcsAmount,
        hasExplicitTaxCol: foundTax,
      };
    }
  }

  // 2. Spatial right-side numeric clustering (x >= 380)
  const rightTokens: NumericToken[] = [];
  for (const it of line.items) {
    if (it.x < 380) continue;
    const tok = parseItemNumericToken(it, line.text);
    if (tok) rightTokens.push(tok);
  }
  if (rightTokens.length >= 2) {
    return {
      rawText: line.text,
      status,
      grossAmount: rightTokens[rightTokens.length - 2].val,
      tdsOrTcsAmount: rightTokens[rightTokens.length - 1].val,
      hasExplicitTaxCol: true,
    };
  }
  if (rightTokens.length === 1) {
    return {
      rawText: line.text,
      status,
      grossAmount: rightTokens[0].val,
      tdsOrTcsAmount: 0,
      hasExplicitTaxCol: false,
    };
  }

  // 3. Fallback for single-item lines: trailing numbers after status keyword
  const statusSplit = line.text.match(/\b(?:active|modified)\b(.*)$/i);
  const tailSource = (statusSplit ? statusSplit[1] : line.text)
    .replace(CHILD_DATE_RE, ' ')
    .replace(/,\s+(?=\d)/g, ',');

  const nums: number[] = [];
  const matches = tailSource.match(
    /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{1,10}(?:\.\d{1,2})?\b/gi,
  );
  if (matches) {
    for (const raw of matches) {
      const val = parseNumericToken(raw, tailSource);
      if (val !== null) nums.push(val);
    }
  }

  if (nums.length >= 2) {
    return {
      rawText: line.text,
      status,
      grossAmount: nums[nums.length - 2],
      tdsOrTcsAmount: nums[nums.length - 1],
      hasExplicitTaxCol: true,
    };
  }
  if (nums.length === 1) {
    return {
      rawText: line.text,
      status,
      grossAmount: nums[0],
      tdsOrTcsAmount: 0,
      hasExplicitTaxCol: false,
    };
  }
  return { rawText: line.text, status, grossAmount: 0, tdsOrTcsAmount: 0, hasExplicitTaxCol: false };
}

function detectSummaryBlockStart(
  line: SpatialPdfLine,
  currentPart: 'unknown' | 'part1' | 'part3' | 'part4',
): { code: string; isForm26AsRow: boolean } | null {
  const text = line.text.trim();

  // Never treat a wrapped "[Table: S.No. X]" continuation line as a new code start
  if (TABLE_WRAP_FRAGMENT_RE.test(text) || /^\(\s*sec(?:tion)?/i.test(text)) {
    return null;
  }

  // 1. Explicit TDS/TCS/SFT code anywhere in the left region (x < 220)
  const leftItems = line.items.filter((it) => it.x < 220);
  const leftText = leftItems.map((it) => it.str).join(' ').trim();
  const prefixedMatch = leftText.match(PREFIXED_ITD_CODE_RE);
  if (prefixedMatch) {
    return {
      code: prefixedMatch[0].replace(/\s+/g, ' ').trim(),
      isForm26AsRow: currentPart === 'part1' || currentPart === 'part3',
    };
  }

  // 2. Standalone section code (192, 192A, 193, 194*, 206C, 392, 393(1), 394)
  // Avoid false triggers on prose sentences mentioning "(Section 244A)" or "(Section 393(1) ...)"
  const strippedLeft = stripSectionCitations(leftText);
  const standaloneInLeft = strippedLeft.match(STANDALONE_SECTION_RE);
  if (standaloneInLeft && !CHILD_DATE_RE.test(text) && !CHILD_STATUS_RE.test(text)) {
    // Require either Form 26AS Part I/III context OR the standalone code token is its own short item
    const rawCode = standaloneInLeft[0].replace(/\s+/g, '').toUpperCase();
    const looksLike26AsPartRow = currentPart === 'part1' || currentPart === 'part3';
    const isShortCodeCell = leftItems.some((it) =>
      new RegExp(`^${STANDALONE_SECTION_RE.source}$`, 'i').test(it.str.trim()),
    );
    if (looksLike26AsPartRow || isShortCodeCell) {
      const prefix = /^206C|^394/.test(rawCode) ? 'TCS-' : 'TDS-';
      return {
        code: `${prefix}${rawCode}`,
        isForm26AsRow: looksLike26AsPartRow,
      };
    }
  }

  return null;
}

function finalizeAssembledBlock(block: AssembledAisBlock): AssembledAisBlock {
  let childGrossSum = 0;
  let childTaxSum = 0;
  let sawChildTaxCol = false;

  for (const child of block.childRows) {
    if (child.status === 'inactive' || child.status === 'duplicate' || child.status === 'deleted') {
      continue;
    }
    childGrossSum += child.grossAmount;
    if (child.hasExplicitTaxCol) {
      sawChildTaxCol = true;
      if (child.tdsOrTcsAmount > 0) {
        childTaxSum += child.tdsOrTcsAmount;
      }
    } else if (child.tdsOrTcsAmount > 0) {
      childTaxSum += child.tdsOrTcsAmount;
    }
  }

  // Zero Double-Counting Rule:
  // Use summaryGrossAmount when present (never add childGrossSum on top);
  // fallback to childGrossSum only when summaryGrossAmount === 0 (e.g. Form 26AS child-only sections).
  const grossAmount = block.summaryGrossAmount > 0 ? block.summaryGrossAmount : childGrossSum;
  const tdsOrTcsAmount = childTaxSum;

  return {
    ...block,
    normalizedCodeKey: normalizeCodeKey(block.code),
    grossAmount,
    tdsOrTcsAmount,
    sawChildTaxCol,
  };
}

/**
 * STAGE 1: 2D Spatial Block Assembler over PDF text items.
 * Dynamically detects page orientation and column X-bounds, stitches multi-line wrapped
 * summaries (including TDS-393(1) + [Table: S.No. X]), attaches Active child detail rows,
 * skips Inactive/Duplicate/Deleted rows, and prevents gross-vs-TDS swapping & double-counting.
 */
export function assembleAisDocumentBlocks(items: PdfTextItem[]): AssembledAisDocument {
  const lines = reconstructSpatialLines(items);
  const blocks: AssembledAisBlock[] = [];
  const challanRows: ChallanRow[] = [];
  let challanTotal = 0;
  let assessmentYear: string | undefined;

  let currentPart: 'unknown' | 'part1' | 'part3' | 'part4' = 'unknown';
  let pageBounds: PageColumnBounds = defaultColumnBounds();
  let lastPage = -1;
  let activeBlock: AssembledAisBlock | null = null;

  const flushActiveBlock = (): void => {
    if (!activeBlock) return;
    blocks.push(finalizeAssembledBlock(activeBlock));
    activeBlock = null;
  };

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;
    const lower = text.toLowerCase();

    if (line.page !== lastPage) {
      pageBounds = defaultColumnBounds();
      lastPage = line.page;
    }

    if (!assessmentYear) {
      const ayMatch = text.match(/assessment\s*year[^\d]{0,10}(\d{4}\s*[-–]\s*\d{2,4})/i);
      if (ayMatch) {
        assessmentYear = `AY ${ayMatch[1].replace(/\s+/g, '')}`;
      } else {
        const tyMatch = text.match(/(?:tax|financial)\s*year[^\d]{0,10}(\d{4})\s*[-–]\s*(\d{2,4})/i);
        if (tyMatch) {
          const startYr = Number(tyMatch[1]);
          if (Number.isFinite(startYr) && startYr >= 2015 && startYr <= 2040) {
            assessmentYear = `AY ${startYr + 1}-${String((startYr + 2) % 100).padStart(2, '0')}`;
          }
        }
      }
    }

    // 1. Form 26AS Part boundaries (checked BEFORE column headers and block starts)
    if (/\bpart\s*[-–]?\s*i\b(?!\s*i)/i.test(text) && /tds|tax\s*deducted/i.test(text)) {
      flushActiveBlock();
      currentPart = 'part1';
      continue;
    }
    if (/\bpart\s*[-–]?\s*iii\b/i.test(text) || /part\s*[-–]?\s*6\b.*tcs/i.test(text)) {
      flushActiveBlock();
      currentPart = 'part3';
      continue;
    }
    if (/\bpart\s*[-–]?\s*iv\b/i.test(text) || /part\s*[-–]?\s*3\b.*advance|tax\s*paid/i.test(text)) {
      flushActiveBlock();
      currentPart = 'part4';
      continue;
    }
    if (/\bpart\s*[-–]?\s*v\b/i.test(text) || /\bpart\s*[-–]?\s*ii\b/i.test(text)) {
      flushActiveBlock();
      currentPart = 'unknown';
      continue;
    }

    // 2. Dynamic column header detection per page
    const detectedHeaders = detectColumnHeaders(line);
    if (detectedHeaders) {
      pageBounds = {
        ...pageBounds,
        ...detectedHeaders,
      };
      continue;
    }

    // 3. Skip page headers, footers, and section dividers
    if (
      PAGE_FOOTER_HEADER_RE.test(lower) &&
      !PREFIXED_ITD_CODE_RE.test(text) &&
      !/interest\s+(?:from|on)\s+/i.test(lower)
    ) {
      continue;
    }

    // 4. Form 26AS Part IV Challan 280 rows
    const isChallanLine =
      /challan\s*280|minor\s*head\s*(?:100|300)|\b(?:100|300)\b.*\d{7}/i.test(text) ||
      (currentPart === 'part4' &&
        (/\b\d{7}\b/.test(text) || /advance\s*tax|self[\s-]*assessment/i.test(text)));
    if (isChallanLine) {
      flushActiveBlock();
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        const bsrMatch = text.match(/\b(\d{7})\b/);
        const dateMatch = text.match(/\b(\d{2})[-/](\d{2})[-/](\d{4})\b/);
        challanTotal += amt;
        challanRows.push({
          bsrCode: bsrMatch ? bsrMatch[1] : '',
          depositDate: dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : '',
          serialNo: '',
          amount: amt,
        });
      }
      continue;
    }

    // 5. Child detail row check (date or Active/Inactive/Duplicate/Modified/Deleted status)
    const isChildRow = CHILD_DATE_RE.test(text) || CHILD_STATUS_RE.test(text);
    if (isChildRow && activeBlock) {
      const child = extractChildDetailRow(line, pageBounds);
      activeBlock.childRows.push(child);
      continue;
    }

    // 6. Summary Block Start check (TDS-* / TCS-* / SFT-* or standalone section codes)
    const blockStart = detectSummaryBlockStart(line, currentPart);
    if (blockStart && !isChildRow) {
      flushActiveBlock();
      const summary = extractSummaryNumbersAndText(line, pageBounds, blockStart.code);
      activeBlock = {
        page: line.page,
        code: blockStart.code,
        normalizedCodeKey: normalizeCodeKey(blockStart.code),
        description: summary.descriptionPart,
        summaryCount: summary.count,
        summaryGrossAmount: summary.found ? summary.amount : 0,
        childRows: [],
        grossAmount: 0,
        tdsOrTcsAmount: 0,
        sawChildTaxCol: false,
        isForm26AsRow: blockStart.isForm26AsRow,
        form26AsPart: currentPart,
      };
      // For single-line Form 26AS rows with amount already captured, flush immediately
      if (blockStart.isForm26AsRow && summary.found) {
        flushActiveBlock();
      }
      continue;
    }

    // 7. Standalone TIS / description-only lines (no code token, e.g. SFT-016, 244A, FD interest, Dividend)
    const isStandaloneDescLine =
      /interest\s+(?:from|on)\s+income\s+tax\s+refund|section\s*244a/i.test(text) ||
      /interest\s+from\s+savings\s+bank/i.test(text) ||
      /interest\s+from\s+deposit|fixed\s+deposit\s+interest/i.test(text) ||
      (/\bdividend\b/i.test(text) &&
        !activeBlock &&
        !/\b194\b|tds|tax\s*deducted/i.test(text));
    if (isStandaloneDescLine && !isChildRow) {
      flushActiveBlock();
      const allowSmall = /244a|income\s+tax\s+refund/i.test(text);
      const amt = extractLastPositiveAmount(text, allowSmall);
      if (amt > 0) {
        blocks.push(
          finalizeAssembledBlock({
            page: line.page,
            code: '',
            normalizedCodeKey: '',
            description: text,
            summaryCount: 0,
            summaryGrossAmount: amt,
            childRows: [],
            grossAmount: amt,
            tdsOrTcsAmount: 0,
            sawChildTaxCol: false,
            isForm26AsRow: false,
            form26AsPart: currentPart,
          }),
        );
      }
      continue;
    }

    // 8. Wrapped summary continuation line (stitch onto activeBlock!)
    if (activeBlock && activeBlock.childRows.length === 0) {
      // Stitch wrapped "[Table: S.No. X]" directly onto activeBlock.code (e.g. "TDS-393(1)" + "[Table: S.No. 7]")
      const tableWrap = text.match(/\[\s*Table\s*:\s*S\.?\s*No\.?\s*[\w()./-]+\s*\]/i);
      if (tableWrap && !/\[Table:/i.test(activeBlock.code) && /\b393\s*\(\s*1\s*\)/i.test(activeBlock.code)) {
        activeBlock.code = `${activeBlock.code}${tableWrap[0].replace(/\s+/g, ' ').trim()}`;
        activeBlock.normalizedCodeKey = normalizeCodeKey(activeBlock.code);
      }

      const contSummary = extractSummaryNumbersAndText(line, pageBounds, tableWrap?.[0] ?? '');
      if (contSummary.descriptionPart) {
        activeBlock.description = `${activeBlock.description} ${contSummary.descriptionPart}`
          .replace(/\s+/g, ' ')
          .trim();
      }
      if (contSummary.found && activeBlock.summaryGrossAmount === 0) {
        activeBlock.summaryCount = contSummary.count;
        activeBlock.summaryGrossAmount = contSummary.amount;
      }
      continue;
    }

    // 9. Stray child row outside explicit block with excluded status
    if (isChildRow) {
      continue;
    }
  }

  flushActiveBlock();

  return {
    blocks,
    challanRows,
    challanTotal,
    assessmentYear,
    totalLines: lines.length,
  };
}

/**
 * Pure 3-Stage parser for AIS PDF, TIS PDF, and Form 26AS PDF text items.
 * Supports BOTH Income Tax Act, 2025 (TY 2026-27) and Income Tax Act, 1961 (Legacy AYs).
 */
export function extractAisOr26AsFromTextItems(
  items: PdfTextItem[],
  fileName = 'AIS_26AS.pdf',
): ParsedImportPreview {
  const assembled = assembleAisDocumentBlocks(items);
  const acc = createAisAccumulator();
  acc.assessmentYear = assembled.assessmentYear;
  acc.challanRows = assembled.challanRows;
  acc.challanTotal = assembled.challanTotal;
  if (assembled.challanTotal > 0) {
    acc.matchedCodes.add('CHALLAN-280');
  }

  for (const block of assembled.blocks) {
    classifyAisBlock(block, acc);
  }

  return buildRowsAndNotesFromAccumulator(
    acc,
    fileName,
    'AIS / TIS / Form 26AS (.PDF)',
    [
      `Assembled ${assembled.blocks.length} spatial block(s) across ${assembled.totalLines} PDF line(s) (${acc.matchedCodes.size} statutory section(s) matched).`,
      'Cross-source overlap protection automatically unchecks duplicate Form 16 / Broker entries.',
    ],
    'No recognized AIS/TIS or Form 26AS TDS/TCS/SFT/Challan sections were detected in this document.',
  );
}

/**
 * Browser-only PDF reader for AIS PDF, TIS PDF, and Form 26AS PDF (digital, password-locked, or scanned via OCR).
 */
export async function parseAisOr26AsPdfFile(
  file: File,
  password?: string,
  onOcrProgress?: (pct: number) => void,
): Promise<AisPdfParseOutcome> {
  try {
    const [pdfjs, workerUrlModule] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrlModule.default;

    const arrayBuffer = await file.arrayBuffer();
    const pdfDoc = await pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      password: password || undefined,
    }).promise;

    const allItems: PdfTextItem[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const tc = await page.getTextContent();
      for (const rawItem of tc.items) {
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

    const preview = extractAisOr26AsFromTextItems(finalItems, file.name);
    if (ocrNote) {
      preview.caNotes = Array.from(new Set([...(preview.caNotes ?? []), ocrNote]));
    }
    return { status: 'ok', preview };
  } catch (err: unknown) {
    const errorObj = err as { name?: string; code?: number; message?: string };
    if (errorObj?.name === 'PasswordException') {
      return {
        status: 'needs-password',
        incorrectPassword: errorObj.code === 2,
        fileName: file.name,
      };
    }
    return {
      status: 'error',
      message:
        errorObj?.message || 'Unable to parse AIS/TIS/26AS PDF locally. Verify password or drop the JSON version.',
    };
  }
}

/**
 * Pure parser for TRACES Form 26AS caret (`^`) or pipe (`|`) delimited `.txt` / `.csv` files.
 */
export function parseForm26AsText(
  text: string,
  fileName = 'Form26AS.txt',
): { ok: true; preview: ParsedImportPreview } | { ok: false; error: string } {
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length === 0) {
    return { ok: false, error: 'The Form 26AS text file is empty.' };
  }

  const acc = createAisAccumulator();
  let currentPart: 'unknown' | 'part1' | 'part3' | 'part4' = 'unknown';

  const splitRow = (line: string): string[] => {
    const delim = line.includes('^') ? '^' : line.includes('|') ? '|' : ',';
    return line.split(delim).map((cell) => cell.replace(/^"|"$/g, '').trim());
  };

  for (const line of rawLines) {
    const upper = line.toUpperCase();

    if (!acc.assessmentYear) {
      const ayMatch = line.match(/assessment\s*year[^\d]{0,8}(\d{4}\s*[-–]\s*\d{2,4})/i);
      if (ayMatch) acc.assessmentYear = `AY ${ayMatch[1].replace(/\s+/g, '')}`;
    }

    if (/PART[-\s]*I\b(?!\s*I)/.test(upper) || /TAX\s*DEDUCTED\s*AT\s*SOURCE/.test(upper)) {
      currentPart = 'part1';
      continue;
    }
    if (/PART[-\s]*III\b/.test(upper) || /TAX\s*COLLECTED\s*AT\s*SOURCE/.test(upper)) {
      currentPart = 'part3';
      continue;
    }
    if (/PART[-\s]*IV\b/.test(upper) || /DETAILS\s*OF\s*TAX\s*PAID/.test(upper)) {
      currentPart = 'part4';
      continue;
    }
    if (/PART[-\s]*V\b|PART[-\s]*VI\b|PART[-\s]*VII\b/.test(upper)) {
      currentPart = 'unknown';
      continue;
    }

    const cells = splitRow(line);
    if (cells.length < 3) continue;
    const joinedUpper = cells.join(' ').toUpperCase();
    if (/^(?:SR\.?\s*NO|S\.?\s*NO|BSR\s*CODE|SECTION|TOTAL\b)/i.test(cells[0])) continue;

    let lastAmt = 0;
    for (let i = cells.length - 1; i >= 0; i--) {
      const cell = cells[i];
      if (/^\d{7}$/.test(cell)) continue;
      const n = Math.round(toNum(cell));
      if (n > 0) {
        lastAmt = n;
        break;
      }
    }
    if (lastAmt <= 0) continue;

    if (
      currentPart === 'part4' ||
      (/\b(?:100|300)\b/.test(cells.slice(0, 4).join(' ')) && cells.some((c) => /^\d{7}$/.test(c)))
    ) {
      const bsrCell = cells.find((c) => /^\d{7}$/.test(c)) ?? '';
      const dateCell = cells.find((c) => /\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2}/.test(c)) ?? '';
      let isoDate = '';
      const dmy = dateCell.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
      if (dmy) isoDate = `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(dateCell)) isoDate = dateCell;
      acc.challanTotal += lastAmt;
      acc.challanRows.push({
        bsrCode: bsrCell,
        depositDate: isoDate,
        serialNo: '',
        amount: lastAmt,
      });
      acc.matchedCodes.add('CHALLAN-280');
      continue;
    }

    if (currentPart === 'part3' || /\b(?:206C|394)\b/.test(joinedUpper)) {
      acc.tcsCollected += lastAmt;
      acc.matchedCodes.add(/\b394\b/.test(joinedUpper) ? 'TCS-394' : 'TCS-206C');
      continue;
    }

    if (currentPart === 'part1' || /\b(?:192A?|392|393|193|194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|O|S)?)\b/.test(joinedUpper)) {
      if (/\b192A\b/.test(joinedUpper)) {
        acc.tdsSalary += lastAmt;
        acc.hasEpf192A = true;
        acc.matchedCodes.add('TDS-192A');
      } else if (/\b(?:192|392)\b/.test(joinedUpper)) {
        acc.tdsSalary += lastAmt;
        acc.matchedCodes.add(/\b392\b/.test(joinedUpper) ? 'TDS-392' : 'TDS-192');
      } else {
        const secMatch = joinedUpper.match(/\b(194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|O|S)?|193|393)\b/);
        acc.tdsOther += lastAmt;
        acc.matchedCodes.add(secMatch ? `TDS-${secMatch[1]}` : 'TDS-194*');
      }
    }
  }

  const preview = buildRowsAndNotesFromAccumulator(
    acc,
    fileName,
    'TRACES Form 26AS (.TXT / .CSV)',
    [
      `Parsed ${rawLines.length} TRACES Form 26AS line(s) locally.`,
      'Cross-source overlap protection automatically unchecks duplicate Form 16 / Broker entries.',
    ],
    'No Part I (TDS), Part III (TCS), or Part IV (Challan 280) rows found in this Form 26AS text file.',
  );
  if (preview.rows.length === 0) {
    return {
      ok: false,
      error: 'No Part I (TDS), Part III (TCS), or Part IV (Challan 280) rows found in this Form 26AS text file.',
    };
  }
  return { ok: true, preview };
}

/**
 * Extracts the first supported `.json` (preferred), `.pdf`, `.txt`, or `.csv` file from a `.zip` archive
 * 100% in browser memory using native `DecompressionStream('deflate-raw')` (zero external ZIP library).
 */
export async function extractFirstSupportedFileFromZip(
  arrayBuffer: ArrayBuffer,
): Promise<{ name: string; bytes: Uint8Array } | null> {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 22) return null;

  const decoder = new TextDecoder();

  interface ZipEntry {
    name: string;
    compression: number;
    compressedSize: number;
    localHeaderOffset: number;
  }

  const entries: ZipEntry[] = [];

  // Locate End of Central Directory (0x06054b50) for reliable handling even when bit-3 data descriptors are used
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset >= 0) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    let cdOffset = view.getUint32(eocdOffset + 16, true);
    for (let i = 0; i < totalEntries && cdOffset + 46 <= bytes.length; i++) {
      if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compression = view.getUint16(cdOffset + 10, true);
      const compressedSize = view.getUint32(cdOffset + 20, true);
      const nameLen = view.getUint16(cdOffset + 28, true);
      const extraLen = view.getUint16(cdOffset + 30, true);
      const commentLen = view.getUint16(cdOffset + 32, true);
      const localHeaderOffset = view.getUint32(cdOffset + 42, true);
      const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
      if (!name.endsWith('/') && !name.includes('__MACOSX/')) {
        entries.push({ name, compression, compressedSize, localHeaderOffset });
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
  } else if (view.getUint32(0, true) === 0x04034b50) {
    // Fallback: parse first local file header directly
    const compression = view.getUint16(8, true);
    const compressedSize = view.getUint32(18, true);
    const nameLen = view.getUint16(26, true);
    const name = decoder.decode(bytes.subarray(30, 30 + nameLen));
    entries.push({ name, compression, compressedSize, localHeaderOffset: 0 });
  }

  const rankEntry = (name: string): number => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.json')) return 1;
    if (lower.endsWith('.pdf')) return 2;
    if (lower.endsWith('.txt') || lower.endsWith('.csv')) return 3;
    return 99;
  };

  const candidates = entries
    .filter((e) => rankEntry(e.name) < 99)
    .sort((a, b) => rankEntry(a.name) - rankEntry(b.name));

  if (candidates.length === 0) return null;
  const chosen = candidates[0];

  const lfh = chosen.localHeaderOffset;
  if (lfh + 30 > bytes.length || view.getUint32(lfh, true) !== 0x04034b50) {
    return null;
  }
  const localNameLen = view.getUint16(lfh + 26, true);
  const localExtraLen = view.getUint16(lfh + 28, true);
  const dataStart = lfh + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + chosen.compressedSize;
  if (dataEnd > bytes.length) return null;

  const compressed = bytes.subarray(dataStart, dataEnd);

  if (chosen.compression === 0) {
    return { name: chosen.name, bytes: compressed.slice() };
  }

  if (chosen.compression === 8) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Browser does not support native ZIP decompression. Please unzip the file and upload it directly.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    void writer.write(compressed.slice());
    void writer.close();
    const outBuffer = await new Response(ds.readable).arrayBuffer();
    return { name: chosen.name, bytes: new Uint8Array(outBuffer) };
  }

  return null;
}
