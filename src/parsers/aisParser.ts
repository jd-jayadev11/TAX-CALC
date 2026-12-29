import { loadLearnedParsers } from './learnedParserRegistry';
import { ExtractedFieldRow, ImportTargetField, ParsedImportPreview } from './types';

interface UnmappedAisEntry {
  codeKey: string;
  amount: number;
}

interface AisAccumulator {
  grossSalary: number;
  savingsInterest: number;
  fdInterest: number;
  dividends: number;
  stcg111A: number;
  ltcg112A: number;
  freelance44ADA: number;
  tdsSalary: number;
  tdsOther: number;
  tcsCollected: number;
  hasVda194S: boolean;
  hasRent194I: boolean;
  sft004Count: number;
  assessmentYear?: string;
  matchedCodes: Set<string>;
  learnedBuckets: Map<string, { codeKey: string; targetField: ImportTargetField; amount: number }>;
  unmappedEntries: Map<string, UnmappedAisEntry>;
  learnedJsonCodes: Record<string, { codeKey: string; targetField: string }>;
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

function classifyAndAccumulateEntry(entry: Record<string, unknown>, acc: AisAccumulator): void {
  const codeRaw = String(
    entry.infoCode ??
      entry.informationCode ??
      entry.infoSubCat ??
      entry.code ??
      entry.section ??
      entry.sectionCode ??
      entry.infoCat ??
      entry.category ??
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
    'tdsAmount',
    'tds',
    'taxDeposited',
  ]);

  const codeKey =
    catRaw && subCatRaw
      ? `${catRaw}::${subCatRaw}`
      : codeRaw || catRaw || subCatRaw;

  // Check learned JSON code rules before built-in fallback heuristics
  const learnedRule =
    (codeKey && acc.learnedJsonCodes[codeKey]) ||
    (codeRaw && acc.learnedJsonCodes[codeRaw]) ||
    undefined;
  if (learnedRule) {
    const val = tdsAmount > 0 && learnedRule.targetField.startsWith('taxesPaid.')
      ? tdsAmount
      : amount > 0
        ? amount
        : tdsAmount;
    if (val > 0) {
      const bucketKey = `${learnedRule.codeKey}::${learnedRule.targetField}`;
      const existing = acc.learnedBuckets.get(bucketKey);
      acc.learnedBuckets.set(bucketKey, {
        codeKey: learnedRule.codeKey,
        targetField: learnedRule.targetField as ImportTargetField,
        amount: (existing?.amount ?? 0) + val,
      });
      acc.matchedCodes.add(learnedRule.codeKey);
    }
    return;
  }

  // SFT-004 / High-value MF or Purchase Alert — informational CA note only, never inflate income
  if (
    codeRaw.includes('SFT-004') ||
    codeRaw === 'SFT004' ||
    catRaw.includes('SFT-004') ||
    descRaw.includes('purchase of mutual fund') ||
    descRaw.includes('high-value purchase') ||
    descRaw.includes('purchase of units')
  ) {
    acc.sft004Count += 1;
    acc.matchedCodes.add('SFT-004');
    return;
  }

  // TDS-194S: Crypto / Virtual Digital Asset (VDA) 1% TDS
  if (
    codeRaw.includes('194S') ||
    catRaw.includes('194S') ||
    descRaw.includes('virtual digital asset') ||
    descRaw.includes('crypto')
  ) {
    const vdaTds = tdsAmount > 0 ? tdsAmount : descRaw.includes('tax deducted') ? amount : 0;
    if (vdaTds > 0) {
      acc.tdsOther += vdaTds;
    }
    acc.hasVda194S = true;
    acc.matchedCodes.add('TDS-194S');
    return;
  }

  // TDS-194I / 194-I: Rent Received TDS (excluding 194IB tenant TDS)
  if (
    (codeRaw.includes('194I') || codeRaw.includes('194-I') || catRaw.includes('194I')) &&
    !codeRaw.includes('194IB') &&
    !catRaw.includes('194IB')
  ) {
    const rentTds = tdsAmount > 0 ? tdsAmount : descRaw.includes('tax deducted') ? amount : 0;
    if (rentTds > 0) {
      acc.tdsOther += rentTds;
    }
    acc.hasRent194I = true;
    acc.matchedCodes.add('TDS-194I');
    return;
  }

  // SFT-016: Savings Bank Interest
  if (codeRaw.includes('SFT-016') || codeRaw === 'SFT016' || descRaw.includes('savings bank')) {
    if (amount > 0) {
      acc.savingsInterest += amount;
      acc.matchedCodes.add('SFT-016');
    }
    return;
  }

  // SFT-005 / 194A: FD / Deposit Interest
  if (
    codeRaw.includes('SFT-005') ||
    codeRaw === 'SFT005' ||
    codeRaw.includes('194A') ||
    descRaw.includes('interest from deposit') ||
    descRaw.includes('fixed deposit') ||
    descRaw.includes('term deposit')
  ) {
    if (amount > 0) {
      acc.fdInterest += amount;
      acc.matchedCodes.add(codeRaw.includes('194A') ? 'TDS-194A' : 'SFT-005');
    }
    if (tdsAmount > 0) {
      acc.tdsOther += tdsAmount;
      acc.matchedCodes.add('TDS-194A');
    }
    return;
  }

  // SFT-015 / TDS-194: Dividends
  if (
    codeRaw.includes('SFT-015') ||
    codeRaw === 'SFT015' ||
    codeRaw === 'TDS-194' ||
    codeRaw === '194' ||
    descRaw.includes('dividend')
  ) {
    if (amount > 0) {
      acc.dividends += amount;
      acc.matchedCodes.add(codeRaw.includes('194') ? 'TDS-194' : 'SFT-015');
    }
    if (tdsAmount > 0) {
      acc.tdsOther += tdsAmount;
      acc.matchedCodes.add('TDS-194');
    }
    return;
  }

  // SFT-017 / SFT-018 / Capital Gains (Equity STCG 111A & LTCG 112A)
  if (
    codeRaw.includes('SFT-017') ||
    codeRaw === 'SFT017' ||
    codeRaw.includes('SFT-018') ||
    codeRaw === 'SFT018' ||
    descRaw.includes('capital gain') ||
    descRaw.includes('sale of securities') ||
    descRaw.includes('units of mutual fund')
  ) {
    const isLongTerm =
      descRaw.includes('long term') ||
      descRaw.includes('ltcg') ||
      codeRaw.includes('112A') ||
      codeRaw.includes('SFT-018') ||
      codeRaw === 'SFT018';
    const isShortTerm =
      descRaw.includes('short term') || descRaw.includes('stcg') || codeRaw.includes('111A');
    if (amount > 0) {
      if (isLongTerm && !isShortTerm) {
        acc.ltcg112A += amount;
        acc.matchedCodes.add(codeRaw.includes('18') ? 'SFT-018' : 'SFT-017 (LTCG)');
      } else {
        acc.stcg111A += amount;
        acc.matchedCodes.add(codeRaw.includes('18') ? 'SFT-018 (STCG)' : 'SFT-017');
      }
    }
    return;
  }

  // TDS-192: Salary TDS & Gross Salary
  if (codeRaw.includes('192') || descRaw.includes('salary')) {
    if (tdsAmount > 0) {
      acc.tdsSalary += tdsAmount;
      acc.matchedCodes.add('TDS-192');
      if (amount > 0 && amount > tdsAmount) {
        acc.grossSalary += amount;
      }
    } else if (amount > 0 && (codeRaw.includes('TDS') || descRaw.includes('tax deducted'))) {
      acc.tdsSalary += amount;
      acc.matchedCodes.add('TDS-192');
    } else if (amount > 0 && descRaw.includes('gross salary')) {
      acc.grossSalary += amount;
      acc.matchedCodes.add('TDS-192');
    }
    return;
  }

  // TCS-206C: Tax Collected at Source
  if (codeRaw.includes('TCS') || codeRaw.includes('206C') || descRaw.includes('tax collected')) {
    const tcsVal = tdsAmount > 0 ? tdsAmount : amount;
    if (tcsVal > 0) {
      acc.tcsCollected += tcsVal;
      acc.matchedCodes.add('TCS-206C');
    }
    return;
  }

  // TDS-194J: Professional / Technical Fees -> 44ADA Freelance Receipts + Other TDS
  if (
    codeRaw.includes('194J') ||
    descRaw.includes('professional') ||
    descRaw.includes('technical') ||
    descRaw.includes('freelance')
  ) {
    if (amount > 0) {
      acc.freelance44ADA += amount;
      acc.matchedCodes.add('TDS-194J');
    }
    if (tdsAmount > 0) {
      acc.tdsOther += tdsAmount;
      acc.matchedCodes.add('TDS-194J');
    }
    return;
  }

  // TDS-194IB / other TDS sections
  if (codeRaw.includes('194IB') || codeRaw.startsWith('TDS-194') || codeRaw.startsWith('194')) {
    if (tdsAmount > 0) {
      acc.tdsOther += tdsAmount;
      acc.matchedCodes.add(codeRaw || 'TDS-194');
    } else if (amount > 0 && descRaw.includes('tax deducted')) {
      acc.tdsOther += amount;
      acc.matchedCodes.add(codeRaw || 'TDS-194');
    }
    return;
  }

  // Surface unrecognized non-zero AIS/TDS codes so the user can map & teach them once
  const unrecognizedAmt = amount > 0 ? amount : tdsAmount;
  if (codeKey && unrecognizedAmt > 0) {
    const prev = acc.unmappedEntries.get(codeKey);
    acc.unmappedEntries.set(codeKey, {
      codeKey,
      amount: (prev?.amount ?? 0) + unrecognizedAmt,
    });
  }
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
    'tdsDeducted' in obj;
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
      } else if (upperKey === 'GROSSSALARY') {
        acc.grossSalary += n;
        acc.matchedCodes.add('TDS-192');
      } else if (upperKey === 'TDS-192' || upperKey === 'TDSSALARY') {
        acc.tdsSalary += n;
        acc.matchedCodes.add('TDS-192');
      } else if (upperKey === 'TCS-206C' || upperKey === 'TCSCOLLECTED') {
        acc.tcsCollected += n;
        acc.matchedCodes.add('TCS-206C');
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

/**
 * Pure parser for Income Tax Portal AIS / TIS JSON files with resilient fallback matching.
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

  const acc: AisAccumulator = {
    grossSalary: 0,
    savingsInterest: 0,
    fdInterest: 0,
    dividends: 0,
    stcg111A: 0,
    ltcg112A: 0,
    freelance44ADA: 0,
    tdsSalary: 0,
    tdsOther: 0,
    tcsCollected: 0,
    hasVda194S: false,
    hasRent194I: false,
    sft004Count: 0,
    matchedCodes: new Set<string>(),
    learnedBuckets: new Map(),
    unmappedEntries: new Map(),
    learnedJsonCodes: loadLearnedParsers().jsonCodes,
  };

  walkAndCollectEntries(parsed, acc);

  const rows: ExtractedFieldRow[] = [];

  if (acc.grossSalary > 0) {
    rows.push({
      id: 'ais-salary',
      source: 'ais',
      category: 'Salary',
      label: 'Gross Salary Reported in AIS (TDS-192)',
      sectionTag: 'AIS · TDS-192',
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
      label: 'Fixed Deposit / Term Deposit Interest',
      sectionTag: 'AIS · SFT-005 / 194A',
      targetField: 'otherSources.fdRdBondInterest',
      amount: acc.fdInterest,
      selected: true,
    });
  }

  if (acc.dividends > 0) {
    rows.push({
      id: 'ais-dividends',
      source: 'ais',
      category: 'Other Sources',
      label: 'Gross Dividends Reported in AIS',
      sectionTag: 'AIS · SFT-015 / 194',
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
      label: 'Professional / Technical Receipts (44ADA)',
      sectionTag: 'AIS · TDS-194J',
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
      label: 'Salary TDS (Section 192)',
      sectionTag: 'AIS · TDS-192',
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
      label: 'Non-Salary TDS (194 / 194A / 194I / 194J / 194S / 194IB)',
      sectionTag: 'AIS · TDS-194*',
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
      label: 'Tax Collected at Source (TCS u/s 206C)',
      sectionTag: 'AIS · TCS-206C',
      targetField: 'taxesPaid.tcsCollected',
      amount: acc.tcsCollected,
      selected: true,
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
    caNotes.push(`AIS/TIS matched codes: ${codesList.join(', ')}${acc.assessmentYear ? ` (${acc.assessmentYear})` : ''}.`);
  }
  if (acc.hasVda194S) {
    caNotes.push('Detected Sec 194S Crypto/VDA 1% TDS — report exact VDA sale consideration and cost of acquisition in Schedule VDA (flat 30% tax).');
  }
  if (acc.hasRent194I) {
    caNotes.push('Detected Sec 194I Rent Received TDS — verify rental income under House Property (Let-Out) or Business Income.');
  }
  if (acc.sft004Count > 0) {
    caNotes.push(
      `Informational alert: ${acc.sft004Count} SFT-004 / high-value mutual fund purchase entry detected — NOT added to taxable income (verify source of funds).`,
    );
  }
  if (acc.dividends > 0) {
    caNotes.push('Cross-check AIS SFT-015 dividends against Broker Tax P&L to avoid double-counting.');
  }
  if (acc.stcg111A > 0 || acc.ltcg112A > 0) {
    caNotes.push('AIS SFT-017/018 may reflect gross sale values — reconcile against Broker realized gain statements.');
  }

  return {
    ok: true,
    preview: {
      source: 'ais',
      fileName,
      sourceTitle: 'Income Tax Portal AIS / TIS (.JSON)',
      assessmentYear: acc.assessmentYear,
      caNotes: caNotes.length > 0 ? caNotes : undefined,
      rows,
      summaryNotes:
        rows.length > 0
          ? [
              `Matched ${codesList.length} AIS/TIS information codes: ${codesList.join(', ')}.`,
              'Review each row carefully to avoid double-counting Dividends or Capital Gains already imported via Broker Tax P&L.',
            ]
          : acc.sft004Count > 0
            ? [
                `Detected ${acc.sft004Count} informational SFT-004 / high-value purchase alert(s) only (no taxable income inflated).`,
              ]
            : [
                'No recognized SFT or TDS codes (SFT-004, SFT-005, SFT-015, SFT-016, SFT-017, SFT-018, TDS-192, TDS-194*, TCS-206C) were found in this JSON.',
              ],
      recommendedJumpTab: 'other-sources',
    },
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
