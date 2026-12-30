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

interface UnmappedAisEntry {
  codeKey: string;
  amount: number;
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
    const cleaned = v.replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '').replace(/^\((.+)\)$/, '-$1');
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
 * - SFT codes (SFT-004, SFT-005, SFT-015, SFT-016, SFT-017, SFT-018) & descriptions
 */
export function classifyItdCodeOrDescription(codeRaw: string, descRaw: string): ItdCodeClassification {
  const code = String(codeRaw || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const codeCompact = code.replace(/\s+/g, '');
  const desc = String(descRaw || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const combinedUpper = `${code} ${desc.toUpperCase()}`;

  const tableSNo = extractTable393SNo(code) ?? extractTable393SNo(combinedUpper);
  const tableBase = tableSNo ? tableSNo.replace(/\(.*\)$/, '') : null;
  const has393Context = /\b393\s*\(\s*1\s*\)/.test(combinedUpper) || /\bTABLE\s*[:\s-]*S\.?\s*NO\.?/.test(combinedUpper);

  // 1. SFT-004 / High-value purchase alert (must stay before capital gains)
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

  // 6. Rent Received (194I excluding 194IB / 393(1)[Table: S.No. 2])
  const is194IB = /\b194[-\s]*IB\b/.test(combinedUpper);
  if (
    !is194IB &&
    (/\b(?:TDS[-\s]*)?194[-\s]*I\b/.test(combinedUpper) || (has393Context && tableBase === '2'))
  ) {
    return {
      bucket: 'rent-393-194i',
      tag: 'AIS · TDS-393(1) / 194I',
      normalizedCode: code || 'TDS-194I',
    };
  }

  // 7. Professional / Technical / Commission / Brokerage Fees
  // (194J, 194H, 393(1)[Table: S.No. 1], 393(1)[Table: S.No. 6(iii)])
  // Check Table S.No. 6(iii) BEFORE base Table S.No. 6 (interest)!
  if (
    /\b(?:TDS[-\s]*)?194(?:J|H)\b/.test(combinedUpper) ||
    (has393Context && (tableBase === '1' || tableSNo === '6(III)')) ||
    desc.includes('commission or brokerage') ||
    desc.includes('fees for professional') ||
    desc.includes('professional or technical') ||
    desc.includes('technical services') ||
    desc.includes('freelance')
  ) {
    return {
      bucket: 'freelance-393-194j-h',
      tag: 'AIS · TDS-393(1) / 194J-H',
      normalizedCode: code || 'TDS-194J',
    };
  }

  // 8. Mutual Fund Income Distribution (194K / 393(1)[Table: S.No. 4])
  // Check BEFORE capital gains because description contains "units of mutual funds"
  if (
    /\b(?:TDS[-\s]*)?194K\b/.test(combinedUpper) ||
    (has393Context && tableBase === '4') ||
    desc.includes('income received in respect of units of mutual fund') ||
    desc.includes('income in respect of units of mutual fund') ||
    desc.includes('income from units of mutual fund')
  ) {
    return {
      bucket: 'mf-income-393-194k',
      tag: 'AIS · TDS-393(1) / 194K',
      normalizedCode: code || 'TDS-194K',
    };
  }

  // 9. Dividends (TDS-393(1)[Table: S.No. 7], TDS-194, SFT-015)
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

  // 10. Savings Bank Interest (SFT-016)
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

  // 11. Interest on Securities / Bonds / FD / Deposits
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

  // 12. Capital Gains (SFT-017 / SFT-018)
  if (
    codeCompact.includes('SFT-017') ||
    codeCompact === 'SFT017' ||
    codeCompact.includes('SFT-018') ||
    codeCompact === 'SFT018' ||
    desc.includes('capital gain') ||
    desc.includes('sale of securities') ||
    desc.includes('units of mutual fund')
  ) {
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

  // 13. Salary (TDS-392 / TDS-192)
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

  // 14. TCS (TCS-394 / TCS-206C)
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

  // 15. Other TDS Sections (194IB, 194IA, 194C, generic TDS-194*)
  if (
    is194IB ||
    codeCompact.includes('194IA') ||
    codeCompact.includes('194C') ||
    codeCompact.startsWith('TDS-194') ||
    codeCompact.startsWith('194')
  ) {
    return {
      bucket: 'other-tds-194',
      tag: 'AIS · TDS-194*',
      normalizedCode: code || 'TDS-194*',
    };
  }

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

  const val =
    tdsAmount > 0 && matchedRule.targetField.startsWith('taxesPaid.')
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
  return true;
}

function applyClassificationToAccumulator(
  cls: ItdCodeClassification,
  codeKey: string,
  descLower: string,
  amount: number,
  tdsAmount: number,
  acc: AisAccumulator,
): void {
  const track = (fallback: string) => {
    if (fallback) acc.matchedCodes.add(fallback);
  };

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
      const epfTds = tdsAmount > 0 ? tdsAmount : descLower.includes('tax deducted') ? amount : 0;
      if (epfTds > 0) {
        acc.tdsSalary += epfTds;
      }
      acc.hasEpf192A = true;
      track(cls.normalizedCode || 'TDS-192A');
      return;
    }

    case 'winnings-194b': {
      const winTds = tdsAmount > 0 ? tdsAmount : descLower.includes('tax deducted') ? amount : 0;
      if (winTds > 0) {
        acc.tdsOther += winTds;
      }
      acc.hasWinnings194B = true;
      track(cls.normalizedCode || 'TDS-194B');
      return;
    }

    case 'vda-393-194s': {
      const vdaTds = tdsAmount > 0 ? tdsAmount : descLower.includes('tax deducted') ? amount : 0;
      if (vdaTds > 0) {
        acc.tdsOther += vdaTds;
      }
      acc.hasVda194S = true;
      track(cls.normalizedCode || 'TDS-194S');
      return;
    }

    case 'rent-393-194i': {
      const rentTds = tdsAmount > 0 ? tdsAmount : descLower.includes('tax deducted') ? amount : 0;
      if (rentTds > 0) {
        acc.tdsOther += rentTds;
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
      if (amount > 0) {
        acc.fdInterest += amount;
        track(cls.normalizedCode || 'TDS-194A');
      }
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track(cls.normalizedCode || 'TDS-194A');
      }
      return;

    case 'mf-income-393-194k':
    case 'dividend-393-194':
      if (amount > 0) {
        acc.dividends += amount;
        track(cls.normalizedCode || (cls.bucket === 'mf-income-393-194k' ? 'TDS-194K' : 'SFT-015'));
      }
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track(cls.normalizedCode || (cls.bucket === 'mf-income-393-194k' ? 'TDS-194K' : 'TDS-194'));
      }
      return;

    case 'freelance-393-194j-h':
      if (amount > 0) {
        acc.freelance44ADA += amount;
        track(cls.normalizedCode || 'TDS-194J');
      }
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track(cls.normalizedCode || 'TDS-194J');
      }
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
      if (tdsAmount > 0) {
        acc.tdsSalary += tdsAmount;
        track(cls.normalizedCode || 'TDS-392 / 192');
        if (amount > 0 && amount > tdsAmount) {
          acc.grossSalary += amount;
        }
      } else if (amount > 0 && descLower.includes('tax deducted')) {
        acc.tdsSalary += amount;
        track(cls.normalizedCode || 'TDS-392 / 192');
      } else if (amount > 0) {
        acc.grossSalary += amount;
        track(cls.normalizedCode || 'TDS-392 / 192');
      }
      return;

    case 'tcs-394-206c': {
      const tcsVal = tdsAmount > 0 ? tdsAmount : amount;
      if (tcsVal > 0) {
        acc.tcsCollected += tcsVal;
        track(cls.normalizedCode || 'TCS-394 / 206C');
      }
      return;
    }

    case 'other-tds-194':
      if (tdsAmount > 0) {
        acc.tdsOther += tdsAmount;
        track(cls.normalizedCode || 'TDS-194*');
      } else if (amount > 0 && descLower.includes('tax deducted')) {
        acc.tdsOther += amount;
        track(cls.normalizedCode || 'TDS-194*');
      }
      return;

    case 'unrecognized': {
      const unrecognizedAmt = amount > 0 ? amount : tdsAmount;
      if (codeKey && unrecognizedAmt > 0) {
        const prev = acc.unmappedEntries.get(codeKey);
        acc.unmappedEntries.set(codeKey, {
          codeKey,
          amount: (prev?.amount ?? 0) + unrecognizedAmt,
        });
      }
    }
  }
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

  // Check learned JSON code rules before built-in dual-act classification
  if (tryApplyLearnedRule([codeKey, codeRaw, catRaw], amount, tdsAmount, acc)) {
    return;
  }

  const cls = classifyItdCodeOrDescription(codeRaw || catRaw, descRaw);
  applyClassificationToAccumulator(cls, codeKey, descRaw, amount, tdsAmount, acc);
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
      sectionTag: `LEARNED · ${bucket.codeKey.slice(0, 24)}`,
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
      label: `Unrecognized Code (${unmapped.codeKey})`,
      sectionTag: 'UNMAPPED CODE',
      targetField: 'otherSources.fdRdBondInterest',
      amount: unmapped.amount,
      selected: false,
      meta: `Unmapped ITD Code: ${unmapped.codeKey}`,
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
    caNotes.push(
      'Detected Sec 393(1) / 194I Rent Received TDS — verify rental income under House Property (Let-Out) or Business Income.',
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
// PDF / TEXT PARSING HELPERS (DYNAMIC X-COLUMNS + SUMMARY-VS-DETAIL GUARD)
// ============================================================================

interface SpatialPdfLine {
  page: number;
  y: number;
  items: PdfTextItem[];
  text: string;
}

interface PageColumnLayout {
  codeX?: number;
  descX?: number;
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

const AIS_CODE_START_RE =
  /^(?:(?:TDS|TCS)[-\s]*\d{3}(?:[A-Z]{1,2})?(?:\s*\(\s*\d+\s*\)\s*(?:\[\s*Table\s*:\s*S\.?\s*No\.?\s*\d+(?:\s*\(\s*[ivx]+\s*\))?\s*\])?)?|SFT[-\s]*\d{3}(?:\([A-Z]\))?)/i;

const AIS_CODE_EXACT_RE =
  /(?:TDS|TCS)[-\s]*\d{3}(?:[A-Z]{1,2})?(?:\s*\(\s*\d+\s*\)\s*(?:\[\s*Table\s*:\s*S\.?\s*No\.?\s*\d+(?:\s*\(\s*[ivx]+\s*\))?\s*\])?)?|SFT[-\s]*\d{3}(?:\([A-Z]\))?/i;

function reconstructSpatialLines(items: PdfTextItem[]): SpatialPdfLine[] {
  const cleaned = items
    .map((it) => ({ ...it, str: (it.str || '').replace(/\s+/g, ' ').trim() }))
    .filter((it) => it.str.length > 0);

  cleaned.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    if (Math.abs(a.y - b.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: SpatialPdfLine[] = [];
  for (const item of cleaned) {
    const last = lines[lines.length - 1];
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= 4.5) {
      last.items.push(item);
      last.text = `${last.text} ${item.str}`;
    } else {
      lines.push({ page: item.page, y: item.y, items: [item], text: item.str });
    }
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

function extractLastPositiveAmount(text: string, allowSmallIntegers = false): number {
  const normalized = stripSectionCitations(text).replace(/,\s+(?=\d)/g, ',');
  const pattern = allowSmallIntegers
    ? /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{1,10}(?:\.\d{1,2})?\b/gi
    : /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{3,10}(?:\.\d{1,2})?\b/gi;
  const matches = normalized.match(pattern);
  if (!matches) return 0;
  for (let i = matches.length - 1; i >= 0; i--) {
    const raw = matches[i];
    const val = Math.round(toNum(raw.replace(/^(?:rs\.?|inr)\s*/i, '')));
    if (val <= 0) continue;
    if (!/(?:\u20B9|[,.]|rs|inr)/i.test(raw) && val >= 2020 && val <= 2030) continue;
    if (/^\d{7}$/.test(raw.trim()) && new RegExp(`bsr\\D{0,6}${raw.trim()}`, 'i').test(normalized)) continue;
    return val;
  }
  return 0;
}

function parseItemNumericToken(item: PdfTextItem, lineText: string): NumericToken | null {
  const cleaned = item.str
    .replace(/(?:\u20B9|\u00E2\u201A\u00B9|rs\.?|inr|\s)+/gi, '')
    .replace(/^\((.+)\)$/, '-$1');
  if (!/^\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?$|^\d{1,10}(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const val = Math.round(toNum(cleaned));
  if (!Number.isFinite(val) || val < 0) return null;
  const isFormatted = /[,.\u20B9]|rs|inr/i.test(item.str);
  if (!isFormatted && val >= 2020 && val <= 2030) return null;
  if (/^\d{7}$/.test(cleaned) && new RegExp(`bsr\\D{0,6}${cleaned}`, 'i').test(lineText)) return null;
  return { val, x: item.x, raw: item.str, isFormatted };
}

function isNonHeaderDataOrTitleLine(text: string): boolean {
  const trimmed = text.trim();
  if (/^part\s*[-–]?\s*(?:i{1,3}|iv|v|vi|vii|[a-z]|\d)\b/i.test(trimmed)) return true;
  if (AIS_CODE_START_RE.test(trimmed)) return true;
  if (/\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(trimmed)) return true;
  if (/\d{1,3}(?:,\d{2,3})+|\d+\.\d{2}/.test(trimmed)) return true;
  return false;
}

function detectSummaryHeaderLayout(line: SpatialPdfLine): PageColumnLayout | null {
  if (isNonHeaderDataOrTitleLine(line.text)) return null;
  const lower = line.text.toLowerCase();
  const hasCount = /\bcount\b/.test(lower);
  const hasAmount = /\bamount\b/.test(lower);
  const hasCode = /information\s*code|\binfo\s*code\b|\bsr\.?\s*no/.test(lower);
  const hasDesc = /information\s*description|\bdescription\b/.test(lower);
  if (!(hasCount && hasAmount) && !(hasCode && hasAmount && hasDesc)) return null;

  const layout: PageColumnLayout = {};
  for (const it of line.items) {
    const s = it.str.toLowerCase();
    if (layout.codeX === undefined && /information\s*code|\binfo\s*code\b|^code$/.test(s)) {
      layout.codeX = it.x;
    } else if (layout.descX === undefined && /description/.test(s)) {
      layout.descX = it.x;
    } else if (layout.countX === undefined && /\bcount\b/.test(s)) {
      layout.countX = it.x;
    } else if (layout.amountX === undefined && /\bamount\b/.test(s) && !/deduct|collect/.test(s)) {
      layout.amountX = it.x;
    }
  }
  return layout.amountX !== undefined || layout.countX !== undefined ? layout : null;
}

function detectDetailHeaderLayout(line: SpatialPdfLine): PageColumnLayout | null {
  if (isNonHeaderDataOrTitleLine(line.text)) return null;
  const lower = line.text.toLowerCase();
  const hasStatus = /\bstatus\b/.test(lower);
  const hasTaxCol = /tax\s*deducted|tax\s*collected|\btds\s*deducted|\btcs\s*collected/.test(lower);
  const hasAmtCol = /amount\s*paid|amount\s*credited|gross\s*amount|transaction\s*amount|\bamount\b/.test(lower);
  const hasContextCol = /\bdate\b|deductor|collector|information\s*source|particulars|quarter|reported/.test(lower);
  const isValidHeader = (hasTaxCol && (hasAmtCol || hasStatus || hasContextCol)) || (hasStatus && hasAmtCol);
  if (!isValidHeader) return null;

  const layout: PageColumnLayout = {};
  for (const it of line.items) {
    const s = it.str.toLowerCase();
    if (layout.statusX === undefined && /\bstatus\b/.test(s)) {
      layout.statusX = it.x;
    } else if (
      layout.tdsX === undefined &&
      /tax\s*deduct|tax\s*collect|tds\s*deduct|tcs\s*collect|^tds$|^tcs$/.test(s)
    ) {
      layout.tdsX = it.x;
    } else if (
      layout.amountX === undefined &&
      /amount\s*paid|amount\s*credit|gross\s*amount|transaction\s*amount|^amount$/.test(s) &&
      !/deduct|collect/.test(s)
    ) {
      layout.amountX = it.x;
    }
  }
  return layout.amountX !== undefined || layout.tdsX !== undefined || layout.statusX !== undefined
    ? layout
    : null;
}

function pickSummaryAmountFromLine(
  line: SpatialPdfLine,
  layout: PageColumnLayout | null,
  stripCodeText: string,
): { found: boolean; amount: number; descriptionPart: string } {
  const tokens: NumericToken[] = [];
  let descParts: string[] = [];
  let hitNumericZone = false;

  for (const it of line.items) {
    const tok = parseItemNumericToken(it, line.text);
    const inCountOrAmtZone =
      layout !== null &&
      ((layout.countX !== undefined && Math.abs(it.x - layout.countX) < 55) ||
        (layout.amountX !== undefined && Math.abs(it.x - layout.amountX) < 55));

    if (tok && inCountOrAmtZone) {
      tokens.push(tok);
      hitNumericZone = true;
      continue;
    }
    if (!hitNumericZone) {
      descParts.push(it.str);
    }
  }

  // Dynamic X-coordinate resolution when summary header coordinates are known
  if (layout && layout.amountX !== undefined && tokens.length > 0) {
    const amtCandidates = tokens.filter((t) => {
      const dAmt = Math.abs(t.x - layout.amountX!);
      const dCnt = layout.countX !== undefined ? Math.abs(t.x - layout.countX) : Infinity;
      return dAmt < 55 && dAmt <= dCnt;
    });
    if (amtCandidates.length > 0) {
      amtCandidates.sort((a, b) => Math.abs(a.x - layout.amountX!) - Math.abs(b.x - layout.amountX!));
      const cleanDesc = descParts.join(' ').replace(stripCodeText, '').trim();
      return { found: true, amount: amtCandidates[0].val, descriptionPart: cleanDesc };
    }
  }

  // Fallback when no header X-coords exist (single-item lines or text exports)
  const sanitized = stripSectionCitations(stripCodeText ? line.text.replace(stripCodeText, ' ') : line.text)
    .replace(/,\s+(?=\d)/g, ',')
    .trim();
  const tailMatch = sanitized.match(
    /^(.*?)\s+(\d{1,5})\s+(?:(?:\u20B9|rs\.?|inr)\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,10}(?:\.\d{1,2})?)\s*$/i,
  );
  if (tailMatch) {
    const descBefore = tailMatch[1].trim();
    const rawAmt = tailMatch[3];
    const amt = Math.round(toNum(rawAmt));
    const isIsolatedYear = !/[,.\u20B9]/.test(rawAmt) && amt >= 2020 && amt <= 2030;
    if (amt >= 0 && !isIsolatedYear) {
      return { found: true, amount: amt, descriptionPart: descBefore };
    }
  }

  return { found: false, amount: 0, descriptionPart: stripCodeText ? line.text.replace(stripCodeText, '').trim() : line.text };
}

function pickDetailAmountsFromLine(
  line: SpatialPdfLine,
  layout: PageColumnLayout | null,
): { grossAmount: number; taxAmount: number; hasExplicitTaxCol: boolean } {
  // 1. Dynamic X-coordinate matching (never swaps even for 1-digit dividend or 0 TDS)
  if (layout && (layout.amountX !== undefined || layout.tdsX !== undefined)) {
    let grossAmount = 0;
    let taxAmount = 0;
    let foundGross = false;
    let foundTax = false;

    for (const it of line.items) {
      const tok = parseItemNumericToken(it, line.text);
      if (!tok) continue;
      const dAmt = layout.amountX !== undefined ? Math.abs(it.x - layout.amountX) : Infinity;
      const dTds = layout.tdsX !== undefined ? Math.abs(it.x - layout.tdsX) : Infinity;

      if (dTds < 55 && dTds < dAmt) {
        taxAmount = tok.val;
        foundTax = true;
      } else if (dAmt < 55 && dAmt <= dTds) {
        grossAmount = tok.val;
        foundGross = true;
      }
    }

    if (foundGross || foundTax) {
      return { grossAmount, taxAmount, hasExplicitTaxCol: foundTax };
    }
  }

  // 2. Fallback: extract trailing numeric columns after status token (Active) or right end of line
  const statusMatch = line.text.match(/\bactive\b(.*)$/i);
  const tailSource = (statusMatch ? statusMatch[1] : line.text)
    .replace(/\b\d{2}[-/]\d{2}[-/]\d{4}\b/g, ' ')
    .replace(/,\s+(?=\d)/g, ',');

  const nums: number[] = [];
  const matches = tailSource.match(
    /(?:(?:\u20B9|rs\.?|inr)\s*)?\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\b\d{1,10}(?:\.\d{1,2})?\b/gi,
  );
  if (matches) {
    for (const raw of matches) {
      const clean = raw.replace(/^(?:rs\.?|inr)\s*/i, '');
      const val = Math.round(toNum(clean));
      if (!/[,.\u20B9]/.test(clean) && val >= 2020 && val <= 2030) continue;
      nums.push(val);
    }
  }

  if (nums.length >= 2) {
    return {
      grossAmount: nums[nums.length - 2],
      taxAmount: nums[nums.length - 1],
      hasExplicitTaxCol: true,
    };
  }
  if (nums.length === 1) {
    return { grossAmount: nums[0], taxAmount: 0, hasExplicitTaxCol: false };
  }
  return { grossAmount: 0, taxAmount: 0, hasExplicitTaxCol: false };
}

/**
 * Pure spatial & reading-order parser for AIS PDF, TIS PDF, and Form 26AS PDF text items.
 * Supports BOTH Income Tax Act, 2025 (TY 2026-27) and Income Tax Act, 1961 (Legacy AYs)
 * with dynamic X-column headers, wrapped descriptions, and zero summary/detail double-counting.
 */
export function extractAisOr26AsFromTextItems(
  items: PdfTextItem[],
  fileName = 'AIS_26AS.pdf',
): ParsedImportPreview {
  const lines = reconstructSpatialLines(items);
  const acc = createAisAccumulator();

  let currentPart: 'unknown' | 'part1' | 'part3' | 'part4' = 'unknown';
  let summaryLayout: PageColumnLayout | null = null;
  let detailLayout: PageColumnLayout | null = null;
  let lastPage = -1;

  interface ActiveAisSection {
    codeKey: string;
    code: string;
    cls: ItdCodeClassification;
    hasSummaryAmount: boolean;
  }

  let pendingSummary: { code: string; descParts: string[]; page: number } | null = null;
  const sectionState: { active: ActiveAisSection | null } = { active: null };

  const summaryHandledCodes = new Set<string>();
  const tcsSectionStates = new Map<
    string,
    { summaryGross: number; childTaxSum: number; sawChildTax: boolean; fromPart3: boolean }
  >();

  const finalizeSummary = (code: string, desc: string, amount: number): void => {
    const cleanCode = code.replace(/\s+/g, ' ').trim().toUpperCase();
    const cleanDesc = desc.replace(/\s+/g, ' ').trim();
    const codeKey = cleanCode || cleanDesc.slice(0, 48).toUpperCase();

    // Check learned JSON code rules first
    const learnedApplied = tryApplyLearnedRule([codeKey, cleanCode], amount, 0, acc);
    const cls = classifyItdCodeOrDescription(cleanCode, cleanDesc);

    sectionState.active = {
      codeKey,
      code: cleanCode,
      cls,
      hasSummaryAmount: amount > 0,
    };
    summaryHandledCodes.add(codeKey);

    if (learnedApplied) return;

    if (cls.bucket === 'tcs-394-206c') {
      // Hold TCS summary amount separately: in AIS PDFs, summary shows gross transaction value,
      // while child Active rows carry the actual TAX COLLECTED column.
      const prev = tcsSectionStates.get(codeKey) ?? {
        summaryGross: 0,
        childTaxSum: 0,
        sawChildTax: false,
        fromPart3: false,
      };
      prev.summaryGross += amount;
      if (currentPart === 'part3') prev.fromPart3 = true;
      tcsSectionStates.set(codeKey, prev);
      acc.matchedCodes.add(cls.normalizedCode || 'TCS-394 / 206C');
      return;
    }

    if (amount > 0) {
      applyClassificationToAccumulator(cls, codeKey, cleanDesc.toLowerCase(), amount, 0, acc);
    } else if (cls.bucket === 'vda-393-194s') {
      acc.hasVda194S = true;
      acc.matchedCodes.add(cls.normalizedCode || 'TDS-194S');
    } else if (cls.bucket === 'rent-393-194i') {
      acc.hasRent194I = true;
      acc.matchedCodes.add(cls.normalizedCode || 'TDS-194I');
    } else if (cls.bucket === 'winnings-194b') {
      acc.hasWinnings194B = true;
      acc.matchedCodes.add(cls.normalizedCode || 'TDS-194B');
    } else if (cls.bucket === 'epf-192a') {
      acc.hasEpf192A = true;
      acc.matchedCodes.add(cls.normalizedCode || 'TDS-192A');
    } else if (cls.bucket === 'sft004-info') {
      acc.sft004Count += 1;
      acc.matchedCodes.add('SFT-004');
    }
  };

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;
    const lower = text.toLowerCase();

    if (line.page !== lastPage) {
      summaryLayout = null;
      detailLayout = null;
      lastPage = line.page;
    }

    if (!acc.assessmentYear) {
      const ayMatch = text.match(/assessment\s*year[^\d]{0,10}(\d{4}\s*[-–]\s*\d{2,4})/i);
      if (ayMatch) {
        acc.assessmentYear = `AY ${ayMatch[1].replace(/\s+/g, '')}`;
      } else {
        const tyMatch = text.match(/(?:tax|financial)\s*year[^\d]{0,10}(\d{4})\s*[-–]\s*(\d{2,4})/i);
        if (tyMatch) {
          const startYr = Number(tyMatch[1]);
          if (Number.isFinite(startYr) && startYr >= 2015 && startYr <= 2040) {
            acc.assessmentYear = `AY ${startYr + 1}-${String((startYr + 2) % 100).padStart(2, '0')}`;
          }
        }
      }
    }

    // Form 26AS Part boundaries (check BEFORE dynamic table header detection)
    if (/\bpart\s*[-–]?\s*i\b(?!\s*i)/i.test(text) && /tds|tax\s*deducted/i.test(text)) {
      currentPart = 'part1';
      sectionState.active = null;
      pendingSummary = null;
      continue;
    }
    if (/\bpart\s*[-–]?\s*iii\b/i.test(text) || /part\s*[-–]?\s*6\b.*tcs/i.test(text)) {
      currentPart = 'part3';
      sectionState.active = null;
      pendingSummary = null;
      continue;
    }
    if (/\bpart\s*[-–]?\s*iv\b/i.test(text) || /part\s*[-–]?\s*3\b.*advance|tax\s*paid/i.test(text)) {
      currentPart = 'part4';
      sectionState.active = null;
      pendingSummary = null;
      continue;
    }
    if (/\bpart\s*[-–]?\s*v\b/i.test(text) || /\bpart\s*[-–]?\s*ii\b/i.test(text)) {
      currentPart = 'unknown';
      sectionState.active = null;
      pendingSummary = null;
      continue;
    }

    // Dynamic table column-header detection per page
    const maybeSummaryHeader = detectSummaryHeaderLayout(line);
    if (maybeSummaryHeader) {
      summaryLayout = maybeSummaryHeader;
      pendingSummary = null;
      continue;
    }
    const maybeDetailHeader = detectDetailHeaderLayout(line);
    if (maybeDetailHeader) {
      detailLayout = maybeDetailHeader;
      pendingSummary = null;
      continue;
    }

    // Ignore major AIS section divider titles
    if (/^(?:part\s+[a-z]\b|tds\/tcs\s+information|sft\s+information|payment\s+of\s+taxes|demand\s+and\s+refund)/i.test(lower) && !AIS_CODE_START_RE.test(text)) {
      pendingSummary = null;
      continue;
    }

    // A. Detect AIS Summary Header Row starting with TDS-* / TCS-* / SFT-* code
    const codeStartMatch = text.match(AIS_CODE_START_RE);
    if (codeStartMatch) {
      pendingSummary = null;
      const codeToken = codeStartMatch[0].trim();
      const restOfLine = text.slice(codeStartMatch[0].length).trim();

      // If this line has an explicit "Active"/"Inactive"/"Duplicate" status, treat as detail row rather than summary
      if (/\b(?:active|inactive|duplicate)\b/i.test(restOfLine) && /\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(restOfLine)) {
        // Fall through to detail row handling below
      } else {
        const picked = pickSummaryAmountFromLine(line, summaryLayout, codeToken);
        if (picked.found) {
          finalizeSummary(codeToken, picked.descriptionPart || restOfLine, picked.amount);
          continue;
        }
        // Special single-value line (e.g. "SFT-015 Dividend Income 21,000.00" with no COUNT column)
        const singleAmt = !summaryLayout?.countX ? extractLastPositiveAmount(restOfLine) : 0;
        if (singleAmt > 0 && /[,.\u20B9]|rs|inr/i.test(restOfLine)) {
          finalizeSummary(codeToken, restOfLine, singleAmt);
          continue;
        }
        // Otherwise buffer wrapped multi-line description until numeric summary columns arrive
        pendingSummary = {
          code: codeToken,
          descParts: restOfLine ? [restOfLine] : [],
          page: line.page,
        };
        continue;
      }
    }

    // B. Handle continuation lines for a wrapped AIS summary description
    if (pendingSummary) {
      const looksLikeChildDetail =
        /\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(text) || /\b(?:active|inactive|duplicate)\b/i.test(text);
      if (looksLikeChildDetail) {
        finalizeSummary(pendingSummary.code, pendingSummary.descParts.join(' '), 0);
        pendingSummary = null;
      } else {
        const picked = pickSummaryAmountFromLine(line, summaryLayout, '');
        if (picked.found) {
          const fullDesc = [...pendingSummary.descParts, picked.descriptionPart].filter(Boolean).join(' ');
          finalizeSummary(pendingSummary.code, fullDesc, picked.amount);
          pendingSummary = null;
          continue;
        }
        if (pendingSummary.descParts.length < 4) {
          pendingSummary.descParts.push(text);
          continue;
        }
        pendingSummary = null;
      }
    }

    // C. Handle AIS child transaction detail rows under an active summary section
    const currentSection = sectionState.active;
    const isDetailCandidate =
      currentSection !== null &&
      summaryHandledCodes.has(currentSection.codeKey) &&
      (/\b(?:active|inactive|duplicate|under\s*feedback)\b/i.test(text) ||
        /\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(text));

    if (isDetailCandidate && currentSection) {
      // Skip excluded AIS rows completely
      if (/\b(?:inactive|duplicate)\b/i.test(text)) {
        continue;
      }
      const { grossAmount, taxAmount, hasExplicitTaxCol } = pickDetailAmountsFromLine(line, detailLayout);
      const { cls, codeKey, hasSummaryAmount } = currentSection;

      if (cls.bucket === 'tcs-394-206c') {
        const st = tcsSectionStates.get(codeKey) ?? {
          summaryGross: 0,
          childTaxSum: 0,
          sawChildTax: false,
          fromPart3: currentPart === 'part3',
        };
        if (hasExplicitTaxCol) {
          st.sawChildTax = true;
          if (taxAmount > 0) st.childTaxSum += taxAmount;
        }
        tcsSectionStates.set(codeKey, st);
        continue;
      }

      // Prevent double-counting gross income when summary header already supplied it;
      // ALWAYS scan Active child rows for non-zero TDS deducted!
      if (!hasSummaryAmount && grossAmount > 0) {
        applyClassificationToAccumulator(cls, codeKey, lower, grossAmount, 0, acc);
      }
      if (taxAmount > 0) {
        if (cls.bucket === 'salary-392-192' || cls.bucket === 'epf-192a') {
          acc.tdsSalary += taxAmount;
        } else {
          acc.tdsOther += taxAmount;
        }
        acc.matchedCodes.add(cls.normalizedCode || codeKey);
      }
      continue;
    }

    // D. Standalone description-based lines (TIS PDFs & Form 26AS PDFs)
    if (AIS_CODE_EXACT_RE.test(text) && /\b\d{2}[-/]\d{2}[-/]\d{4}\b/.test(text)) {
      if (/\b(?:inactive|duplicate)\b/i.test(text)) continue;
    }

    // Interest on Income Tax Refund (Section 244A)
    if (/interest\s+(?:from|on)\s+income\s+tax\s+refund|section\s*244a/i.test(text)) {
      const amt = extractLastPositiveAmount(text, true);
      if (amt > 0) {
        acc.itRefundInterest += amt;
        acc.matchedCodes.add('SEC-244A');
      }
      continue;
    }

    // SFT Interest & Dividends (AIS / TIS PDFs without leading code token)
    if (/interest\s+from\s+savings\s+bank|sft[-\s]*016/i.test(text)) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.savingsInterest += amt;
        acc.matchedCodes.add('SFT-016');
      }
      continue;
    }
    if (/interest\s+from\s+deposit|fixed\s+deposit\s+interest|sft[-\s]*005/i.test(text)) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.fdInterest += amt;
        acc.matchedCodes.add('SFT-005');
      }
      continue;
    }
    if ((/\bdividend\b/i.test(text) || /sft[-\s]*015/i.test(text)) && !/\b194\b|tds|tax\s*deducted/i.test(text)) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.dividends += amt;
        acc.matchedCodes.add('SFT-015');
      }
      continue;
    }

    // Form 26AS Part III TCS (206C / 394)
    if (/\b(?:206c|394)\b/i.test(text) || (currentPart === 'part3' && /tcs|tax\s*collected|total/i.test(text))) {
      if (/^(?:sr\.?|s\.?\s*no)/i.test(lower)) continue;
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.tcsCollected += amt;
        acc.matchedCodes.add(/\b394\b/.test(text) ? 'TCS-394' : 'TCS-206C');
      }
      continue;
    }

    // Form 26AS Part IV / Challan 280 Advance or Self-Assessment Tax
    const isChallanLine =
      /challan\s*280|minor\s*head\s*(?:100|300)|\b(?:100|300)\b.*\d{7}/i.test(text) ||
      (currentPart === 'part4' && (/\b\d{7}\b/.test(text) || /advance\s*tax|self[\s-]*assessment/i.test(text)));
    if (isChallanLine) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        const bsrMatch = text.match(/\b(\d{7})\b/);
        const dateMatch = text.match(/\b(\d{2})[-/](\d{2})[-/](\d{4})\b/);
        acc.challanTotal += amt;
        acc.challanRows.push({
          bsrCode: bsrMatch ? bsrMatch[1] : '',
          depositDate: dateMatch ? `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}` : '',
          serialNo: '',
          amount: amt,
        });
        acc.matchedCodes.add('CHALLAN-280');
      }
      continue;
    }

    // Form 26AS Part I TDS Section 192 / 392 (Salary) and 192A (EPF)
    if (/\b192a\b/i.test(text)) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.tdsSalary += amt;
        acc.hasEpf192A = true;
        acc.matchedCodes.add('TDS-192A');
      }
      continue;
    }
    if (/\b(?:192|392)\b/.test(text)) {
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.tdsSalary += amt;
        acc.matchedCodes.add(/\b392\b/.test(text) ? 'TDS-392' : 'TDS-192');
      }
      continue;
    }

    // Form 26AS Part I Non-Salary TDS sections
    const tdsSectionMatch = text.toUpperCase().match(/\b(194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|S)?|193)\b/);
    if (tdsSectionMatch) {
      const sec = tdsSectionMatch[1];
      const amt = extractLastPositiveAmount(text);
      if (amt > 0) {
        acc.tdsOther += amt;
        acc.matchedCodes.add(`TDS-${sec}`);
        if (sec === '194S') acc.hasVda194S = true;
        if (sec === '194I') acc.hasRent194I = true;
        if (sec === '194B' || sec === '194BA' || sec === '194BB') acc.hasWinnings194B = true;
      }
    }
  }

  // Finalize TCS sections collected during AIS summary-vs-detail scanning
  for (const st of tcsSectionStates.values()) {
    if (st.sawChildTax) {
      acc.tcsCollected += st.childTaxSum;
    } else if (st.summaryGross > 0 && (st.fromPart3 || st.summaryGross < 50000)) {
      // Only fallback if no child Active detail rows existed at all
      acc.tcsCollected += st.summaryGross;
    }
  }

  return buildRowsAndNotesFromAccumulator(
    acc,
    fileName,
    'AIS / TIS / Form 26AS (.PDF)',
    [
      `Extracted ${acc.matchedCodes.size} statutory section(s) from ${lines.length} spatial PDF line(s).`,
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

    if (currentPart === 'part1' || /\b(?:192A?|392|393|193|194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|S)?)\b/.test(joinedUpper)) {
      if (/\b192A\b/.test(joinedUpper)) {
        acc.tdsSalary += lastAmt;
        acc.hasEpf192A = true;
        acc.matchedCodes.add('TDS-192A');
      } else if (/\b(?:192|392)\b/.test(joinedUpper)) {
        acc.tdsSalary += lastAmt;
        acc.matchedCodes.add(/\b392\b/.test(joinedUpper) ? 'TDS-392' : 'TDS-192');
      } else {
        const secMatch = joinedUpper.match(/\b(194(?:IA|IB|BA|BB|A|B|C|H|I|J|K|S)?|193|393)\b/);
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
