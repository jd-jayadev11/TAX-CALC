import type { SourceComparisonSnapshot, TaxInputState } from '../engine/types';
import type { ExtractedFieldRow, ParsedImportPreview } from './types';

const SKIP_NOTE = 'Skipped · Matched existing entry';
const TAN_REGEX = /\b[A-Z]{4}[0-9]{5}[A-Z]\b/i;
const ISIN_REGEX = /\bIN[A-Z0-9]{10}\b/i;
const BSR_REGEX = /\b\d{7}\b/;

function normalizeAlphaNumUpper(raw: string): string {
  return (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .trim();
}

function appendSkipNote(existing: string | undefined, note: string): string {
  if (!existing) return note;
  if (existing.includes(note)) return existing;
  return `${existing} · ${note}`;
}

/**
 * Deterministic entity-level fingerprint normalizing uppercased alphanumeric
 * name/ISIN/TAN + rounded integer rupee amount.
 */
export function buildEntityFingerprint(
  source: string,
  label: string,
  amount: number,
): string {
  const safeAmount = Math.round(Math.abs(Number(amount) || 0));
  const rawLabel = String(label || '').trim();
  const isin = rawLabel.match(ISIN_REGEX)?.[0];
  const tan = rawLabel.match(TAN_REGEX)?.[0];
  const bsr = rawLabel.match(BSR_REGEX)?.[0];
  const primaryId = isin || tan || bsr || rawLabel;
  const normSource = normalizeAlphaNumUpper(source);
  const normEntity = normalizeAlphaNumUpper(primaryId).slice(0, 40);
  return `${normSource}::${normEntity}::${safeAmount}`;
}

function buildEntityCoreKey(label: string, amount: number): string | null {
  const safeAmount = Math.round(Math.abs(Number(amount) || 0));
  if (safeAmount <= 0) return null;
  const rawLabel = String(label || '').trim();
  const isin = rawLabel.match(ISIN_REGEX)?.[0];
  const tan = rawLabel.match(TAN_REGEX)?.[0];
  const token = isin || tan || rawLabel;
  const normToken = normalizeAlphaNumUpper(token).slice(0, 32);
  if (normToken.length < 3) return null;
  return `${normToken}::${safeAmount}`;
}

function pushAmount(map: Map<string, number[]>, key: string, amount: number): void {
  if (!key || amount <= 0) return;
  let arr = map.get(key);
  if (!arr) {
    arr = [];
    map.set(key, arr);
  }
  arr.push(amount);
}

function findFuzzyAmountDiff(
  existingAmounts: number[] | undefined,
  target: number,
): number | null {
  if (!existingAmounts || existingAmounts.length === 0 || target <= 0) return null;
  const maxTolerance = Math.max(10, Math.round(target * 0.001));
  let bestDiff: number | null = null;
  for (const val of existingAmounts) {
    const diff = Math.abs(val - target);
    if (diff <= maxTolerance && (bestDiff === null || diff < bestDiff)) {
      bestDiff = diff;
    }
  }
  return bestDiff;
}

function buildExistingEntityIndex(currentState: TaxInputState): {
  exactKeys: Set<string>;
  tanAmountKeys: Set<string>;
  isinAmountKeys: Set<string>;
  bsrAmountKeys: Set<string>;
  tanAmounts: Map<string, number[]>;
  isinAmounts: Map<string, number[]>;
  bsrAmounts: Map<string, number[]>;
  snapshotFieldAmounts: Map<string, Set<number>>;
} {
  const exactKeys = new Set<string>();
  const tanAmountKeys = new Set<string>();
  const isinAmountKeys = new Set<string>();
  const bsrAmountKeys = new Set<string>();
  const tanAmounts = new Map<string, number[]>();
  const isinAmounts = new Map<string, number[]>();
  const bsrAmounts = new Map<string, number[]>();
  const snapshotFieldAmounts = new Map<string, Set<number>>();

  const addSnapVal = (field: string, val: number | undefined, sourceTag: string) => {
    const rounded = Math.round(Math.abs(Number(val) || 0));
    if (rounded <= 0) return;
    let bucket = snapshotFieldAmounts.get(field);
    if (!bucket) {
      bucket = new Set<number>();
      snapshotFieldAmounts.set(field, bucket);
    }
    bucket.add(rounded);
    exactKeys.add(buildEntityFingerprint(sourceTag, field, rounded));
  };

  // 1. Index already-applied reconciliation source snapshots (form16, broker, ais, itdPrefill)
  const recon = (currentState.reconciliation ?? {}) as Record<
    string,
    SourceComparisonSnapshot | undefined
  >;
  const reconEntries: Array<[string, SourceComparisonSnapshot | undefined]> = [
    ['form16', recon.form16],
    ['broker', recon.broker],
    ['ais', recon.ais],
    ['itdPrefill', recon.itdPrefill],
  ];

  for (const [src, snap] of reconEntries) {
    if (!snap) continue;
    addSnapVal('salary.basicDa', snap.grossSalary, src);
    addSnapVal('otherSources.dividends', snap.dividends, src);
    addSnapVal('otherSources.fdRdBondInterest', snap.interest, src);
    addSnapVal('otherSources.savingsInterest', snap.interest, src);
    addSnapVal('capitalGains.stcg111A', snap.stcg111A, src);
    addSnapVal('capitalGains.ltcg112A', snap.ltcg112A, src);
    addSnapVal('capitalGains.otherLtcg112', snap.otherLtcg112, src);
    addSnapVal('capitalGains.debtAndOtherStcg', snap.debtAndOtherStcg, src);
    addSnapVal('business.fnoNetPnl', snap.fnoNetPnl, src);
    addSnapVal('business.intradayNetPnl', snap.intradayNetPnl, src);
    addSnapVal('taxesPaid.tdsTotal', snap.tdsTotal, src);
    if (snap.deductorTan && snap.tdsTotal > 0) {
      const tan = normalizeAlphaNumUpper(snap.deductorTan);
      const rounded = Math.round(Math.abs(snap.tdsTotal));
      if (tan.length >= 10) {
        tanAmountKeys.add(`${tan}::${rounded}`);
        pushAmount(tanAmounts, tan, rounded);
      }
    }
  }

  // 2. Index existing structured rows (tds1Rows, tds2Rows, tcsRows, challanRows, schedule112ARows)
  for (const r of currentState.taxesPaid.tds1Rows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tds = Math.round(Math.abs(Number(r.tdsDeducted) || 0));
    const inc = Math.round(Math.abs(Number(r.incomeChargeableSal) || 0));
    if (tan.length >= 10 && tds > 0) {
      tanAmountKeys.add(`${tan}::${tds}`);
      pushAmount(tanAmounts, tan, tds);
    }
    if (tan.length >= 10 && inc > 0) {
      tanAmountKeys.add(`${tan}::${inc}`);
      pushAmount(tanAmounts, tan, inc);
    }
    const k = buildEntityCoreKey(r.employerName || r.tan, tds);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.tds2Rows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tds = Math.round(Math.abs(Number(r.tdsDeducted) || 0));
    const gross = Math.round(Math.abs(Number(r.grossReceipt) || 0));
    if (tan.length >= 10 && tds > 0) {
      tanAmountKeys.add(`${tan}::${tds}`);
      pushAmount(tanAmounts, tan, tds);
    }
    if (tan.length >= 10 && gross > 0) {
      tanAmountKeys.add(`${tan}::${gross}`);
      pushAmount(tanAmounts, tan, gross);
    }
    const k = buildEntityCoreKey(r.deductorName || r.tan, tds);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.tcsRows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tcs = Math.round(Math.abs(Number(r.totalTcs) || 0));
    const gross = Math.round(Math.abs(Number(r.grossAmt) || 0));
    if (tan.length >= 10 && tcs > 0) {
      tanAmountKeys.add(`${tan}::${tcs}`);
      pushAmount(tanAmounts, tan, tcs);
    }
    if (tan.length >= 10 && gross > 0) {
      tanAmountKeys.add(`${tan}::${gross}`);
      pushAmount(tanAmounts, tan, gross);
    }
    const k = buildEntityCoreKey(r.collectorName || r.tan, tcs);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.challanRows ?? []) {
    const bsr = normalizeAlphaNumUpper(r.bsrCode);
    const serial = normalizeAlphaNumUpper(r.serialNo);
    const amt = Math.round(Math.abs(Number(r.amount) || 0));
    if (bsr.length >= 6 && amt > 0) {
      bsrAmountKeys.add(`${bsr}::${amt}`);
      pushAmount(bsrAmounts, bsr, amt);
      if (serial) {
        bsrAmountKeys.add(`${bsr}::${serial}::${amt}`);
        pushAmount(bsrAmounts, `${bsr}::${serial}`, amt);
      }
    }
  }

  for (const r of currentState.capitalGains.schedule112ARows ?? []) {
    const isin = normalizeAlphaNumUpper(r.isinCode);
    const sale = Math.round(Math.abs((Number(r.numShares) || 0) * (Number(r.salePricePerUnit) || 0)));
    const gain = Math.round(
      Math.abs(sale - (Number(r.costOfAcquisition) || 0)),
    );
    if (isin.length >= 10 && sale > 0) {
      isinAmountKeys.add(`${isin}::${sale}`);
      pushAmount(isinAmounts, isin, sale);
    }
    if (isin.length >= 10 && gain > 0) {
      isinAmountKeys.add(`${isin}::${gain}`);
      pushAmount(isinAmounts, isin, gain);
    }
    const k = buildEntityCoreKey(r.shareName || r.isinCode, gain > 0 ? gain : sale);
    if (k) exactKeys.add(k);
  }

  return {
    exactKeys,
    tanAmountKeys,
    isinAmountKeys,
    bsrAmountKeys,
    tanAmounts,
    isinAmounts,
    bsrAmounts,
    snapshotFieldAmounts,
  };
}

function rowMatchesExistingEntity(
  row: ExtractedFieldRow,
  preview: ParsedImportPreview,
  index: ReturnType<typeof buildExistingEntityIndex>,
): { matched: boolean; roundingDiff: number } {
  const amt = Math.round(Math.abs(Number(row.amount) || 0));
  if (amt <= 0 || row.informationalOnly) return { matched: false, roundingDiff: 0 };

  const combinedText = `${row.label || ''} ${row.meta || ''} ${preview.deductorTan || ''} ${preview.entityLabel || ''}`;
  const isin = combinedText.match(ISIN_REGEX)?.[0];
  const tan = combinedText.match(TAN_REGEX)?.[0];
  const bsr = combinedText.match(BSR_REGEX)?.[0];

  // Strong identity matches: ISIN / TAN / BSR + exact or fuzzy (±₹10 / ±0.1%) rounded amount
  if (isin) {
    const normIsin = normalizeAlphaNumUpper(isin);
    if (index.isinAmountKeys.has(`${normIsin}::${amt}`)) {
      return { matched: true, roundingDiff: 0 };
    }
    const fuzzy = findFuzzyAmountDiff(index.isinAmounts.get(normIsin), amt);
    if (fuzzy !== null) {
      return { matched: true, roundingDiff: fuzzy };
    }
  }
  if (tan) {
    const normTan = normalizeAlphaNumUpper(tan);
    if (index.tanAmountKeys.has(`${normTan}::${amt}`)) {
      return { matched: true, roundingDiff: 0 };
    }
    const fuzzy = findFuzzyAmountDiff(index.tanAmounts.get(normTan), amt);
    if (fuzzy !== null) {
      return { matched: true, roundingDiff: fuzzy };
    }
  }
  if (bsr) {
    const normBsr = normalizeAlphaNumUpper(bsr);
    if (index.bsrAmountKeys.has(`${normBsr}::${amt}`)) {
      return { matched: true, roundingDiff: 0 };
    }
    const fuzzy = findFuzzyAmountDiff(index.bsrAmounts.get(normBsr), amt);
    if (fuzzy !== null) {
      return { matched: true, roundingDiff: fuzzy };
    }
  }

  // Patch-level cross-check for Schedule 112A & TDS/TCS/Challan rows
  if (
    row.targetField === 'capitalGains.ltcg112A' &&
    preview.schedule112APatch?.isinCode
  ) {
    const pIsin = normalizeAlphaNumUpper(preview.schedule112APatch.isinCode);
    const pSale = Math.round(Math.abs(preview.schedule112APatch.totalSaleValue ?? 0));
    if (pIsin) {
      const fAmt = findFuzzyAmountDiff(index.isinAmounts.get(pIsin), amt);
      if (fAmt !== null) return { matched: true, roundingDiff: fAmt };
      if (pSale > 0) {
        const fSale = findFuzzyAmountDiff(index.isinAmounts.get(pIsin), pSale);
        if (fSale !== null) return { matched: true, roundingDiff: fSale };
      }
    }
  }

  if (row.targetField === 'taxesPaid.tdsSalary' && (preview.tds1RowsPatch?.length ?? 0) > 0) {
    let maxDiff = 0;
    const allMatched = preview.tds1RowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTds = Math.round(Math.abs(p.tdsDeducted));
      if (pTan.length < 10 || pTds <= 0) return false;
      const diff = findFuzzyAmountDiff(index.tanAmounts.get(pTan), pTds);
      if (diff === null) return false;
      if (diff > maxDiff) maxDiff = diff;
      return true;
    });
    if (allMatched) return { matched: true, roundingDiff: maxDiff };
  }

  if (row.targetField === 'taxesPaid.tdsOther' && (preview.tds2RowsPatch?.length ?? 0) > 0) {
    let maxDiff = 0;
    const allMatched = preview.tds2RowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTds = Math.round(Math.abs(p.tdsDeducted));
      if (pTan.length < 10 || pTds <= 0) return false;
      const diff = findFuzzyAmountDiff(index.tanAmounts.get(pTan), pTds);
      if (diff === null) return false;
      if (diff > maxDiff) maxDiff = diff;
      return true;
    });
    if (allMatched) return { matched: true, roundingDiff: maxDiff };
  }

  if (row.targetField === 'taxesPaid.tcsCollected' && (preview.tcsRowsPatch?.length ?? 0) > 0) {
    let maxDiff = 0;
    const allMatched = preview.tcsRowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTcs = Math.round(Math.abs(p.totalTcs));
      if (pTan.length < 10 || pTcs <= 0) return false;
      const diff = findFuzzyAmountDiff(index.tanAmounts.get(pTan), pTcs);
      if (diff === null) return false;
      if (diff > maxDiff) maxDiff = diff;
      return true;
    });
    if (allMatched) return { matched: true, roundingDiff: maxDiff };
  }

  if (
    row.targetField === 'taxesPaid.advanceTaxChallans' &&
    (preview.challanRowsPatch?.length ?? 0) > 0
  ) {
    let maxDiff = 0;
    const allMatched = preview.challanRowsPatch!.every((p) => {
      const pBsr = normalizeAlphaNumUpper(p.bsrCode);
      const pSer = normalizeAlphaNumUpper(p.serialNo);
      const pAmt = Math.round(Math.abs(p.amount));
      if (!pBsr || pAmt <= 0) return false;
      const key = pSer ? `${pBsr}::${pSer}` : pBsr;
      const diff = findFuzzyAmountDiff(index.bsrAmounts.get(key), pAmt);
      if (diff === null) return false;
      if (diff > maxDiff) maxDiff = diff;
      return true;
    });
    if (allMatched) return { matched: true, roundingDiff: maxDiff };
  }

  // Exact entity name + amount fingerprint match
  const coreKey = buildEntityCoreKey(row.label, amt);
  if (coreKey && index.exactKeys.has(coreKey)) {
    return { matched: true, roundingDiff: 0 };
  }

  // Cross-source snapshot exact amount match (only when distinct source already holds exact same figure)
  const isSecondarySource =
    preview.source === 'ais' || preview.source === 'itr-prefill';
  if (isSecondarySource) {
    const existingAmounts = index.snapshotFieldAmounts.get(row.targetField);
    if (existingAmounts?.has(amt)) return { matched: true, roundingDiff: 0 };
    if (
      (row.targetField === 'taxesPaid.tdsSalary' || row.targetField === 'taxesPaid.tdsOther') &&
      index.snapshotFieldAmounts.get('taxesPaid.tdsTotal')?.has(amt)
    ) {
      return { matched: true, roundingDiff: 0 };
    }
  }

  return { matched: false, roundingDiff: 0 };
}

/**
 * Cross-checks incoming parsed preview rows against already-applied reconciliation
 * sources (`form16`, `broker`, `ais`, `itdPrefill`) and existing structured rows
 * (`tds1Rows`, `tds2Rows`, `tcsRows`, `challanRows`, `schedule112ARows`).
 * Marks exact or fuzzy (±₹10 / ±0.1%) duplicates `selected: false` while leaving distinct brokers/accounts intact.
 */
export function deduplicatePreviewRowsAgainstExisting(
  preview: ParsedImportPreview,
  currentState: TaxInputState,
): ParsedImportPreview {
  const index = buildExistingEntityIndex(currentState);
  if (
    index.exactKeys.size === 0 &&
    index.tanAmountKeys.size === 0 &&
    index.isinAmountKeys.size === 0 &&
    index.bsrAmountKeys.size === 0 &&
    index.snapshotFieldAmounts.size === 0
  ) {
    return preview;
  }

  const matchedNotes: string[] = [];
  const nextRows = preview.rows.map((row) => {
    if (!row.selected || row.informationalOnly) return row;
    const match = rowMatchesExistingEntity(row, preview, index);
    if (!match.matched) return row;
    const note =
      match.roundingDiff > 0
        ? `Skipped · Matched existing entry (±₹${match.roundingDiff} rounding)`
        : SKIP_NOTE;
    matchedNotes.push(
      match.roundingDiff > 0
        ? `Skipped duplicate "${row.label}" (matched existing entry within ±₹${match.roundingDiff}).`
        : `Skipped duplicate "${row.label}" (matched existing entry).`,
    );
    return {
      ...row,
      selected: false,
      meta: appendSkipNote(row.meta, note),
    };
  });

  if (matchedNotes.length === 0) {
    return preview;
  }

  return {
    ...preview,
    rows: nextRows,
    caNotes: Array.from(new Set([...(preview.caNotes ?? []), ...matchedNotes])),
  };
}
