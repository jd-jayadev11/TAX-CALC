import { ExtractedFieldRow, ParsedImportPreview } from './types';

interface AisAccumulator {
  savingsInterest: number;
  fdInterest: number;
  dividends: number;
  freelance44ADA: number;
  tdsSalary: number;
  tdsOther: number;
  matchedCodes: Set<string>;
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[₹,\s]/g, '');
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
      entry.code ??
      entry.section ??
      entry.sectionCode ??
      entry.category ??
      '',
  )
    .toUpperCase()
    .trim();

  const descRaw = String(
    entry.description ??
      entry.informationDescription ??
      entry.infoDesc ??
      entry.particulars ??
      entry.label ??
      '',
  )
    .toLowerCase()
    .trim();

  const amount = pickAmount(entry, [
    'derivedValue',
    'reportedValue',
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

  // TDS-192: Salary TDS
  if (codeRaw.includes('192') || descRaw.includes('salary')) {
    if (tdsAmount > 0) {
      acc.tdsSalary += tdsAmount;
      acc.matchedCodes.add('TDS-192');
    } else if (amount > 0 && (codeRaw.includes('TDS') || descRaw.includes('tax deducted'))) {
      acc.tdsSalary += amount;
      acc.matchedCodes.add('TDS-192');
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
      } else if (upperKey === 'TDS-192' || upperKey === 'TDSSALARY') {
        acc.tdsSalary += n;
        acc.matchedCodes.add('TDS-192');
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

  // Standard ITD AIS entry object check
  const hasEntryKeys =
    'infoCode' in obj ||
    'informationCode' in obj ||
    'sectionCode' in obj ||
    'section' in obj ||
    ('code' in obj && ('reportedValue' in obj || 'derivedValue' in obj || 'amount' in obj || 'tdsDeducted' in obj));

  if (hasEntryKeys) {
    classifyAndAccumulateEntry(obj, acc);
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
    savingsInterest: 0,
    fdInterest: 0,
    dividends: 0,
    freelance44ADA: 0,
    tdsSalary: 0,
    tdsOther: 0,
    matchedCodes: new Set<string>(),
  };

  walkAndCollectEntries(parsed, acc);

  const rows: ExtractedFieldRow[] = [];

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
      label: 'Non-Salary TDS (194 / 194A / 194J / 194IB)',
      sectionTag: 'AIS · TDS-194*',
      targetField: 'taxesPaid.tdsOther',
      amount: acc.tdsOther,
      selected: true,
    });
  }

  const codesList = Array.from(acc.matchedCodes);

  return {
    ok: true,
    preview: {
      source: 'ais',
      fileName,
      sourceTitle: 'Income Tax Portal AIS / TIS (.JSON)',
      rows,
      summaryNotes:
        rows.length > 0
          ? [
              `Matched ${codesList.length} AIS/TIS information codes: ${codesList.join(', ')}.`,
              'Review each row carefully to avoid double-counting Dividends already imported via Broker Tax P&L.',
            ]
          : [
              'No recognized SFT or TDS codes (SFT-005, SFT-015, SFT-016, TDS-192, TDS-194*) were found in this JSON.',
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
