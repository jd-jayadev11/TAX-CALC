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

function buildExistingEntityIndex(currentState: TaxInputState): {
  exactKeys: Set<string>;
  tanAmountKeys: Set<string>;
  isinAmountKeys: Set<string>;
  bsrAmountKeys: Set<string>;
  snapshotFieldAmounts: Map<string, Set<number>>;
} {
  const exactKeys = new Set<string>();
  const tanAmountKeys = new Set<string>();
  const isinAmountKeys = new Set<string>();
  const bsrAmountKeys = new Set<string>();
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
      if (tan.length >= 10) {
        tanAmountKeys.add(`${tan}::${Math.round(Math.abs(snap.tdsTotal))}`);
      }
    }
  }

  // 2. Index existing structured rows (tds1Rows, tds2Rows, tcsRows, challanRows, schedule112ARows)
  for (const r of currentState.taxesPaid.tds1Rows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tds = Math.round(Math.abs(Number(r.tdsDeducted) || 0));
    const inc = Math.round(Math.abs(Number(r.incomeChargeableSal) || 0));
    if (tan.length >= 10 && tds > 0) tanAmountKeys.add(`${tan}::${tds}`);
    if (tan.length >= 10 && inc > 0) tanAmountKeys.add(`${tan}::${inc}`);
    const k = buildEntityCoreKey(r.employerName || r.tan, tds);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.tds2Rows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tds = Math.round(Math.abs(Number(r.tdsDeducted) || 0));
    const gross = Math.round(Math.abs(Number(r.grossReceipt) || 0));
    if (tan.length >= 10 && tds > 0) tanAmountKeys.add(`${tan}::${tds}`);
    if (tan.length >= 10 && gross > 0) tanAmountKeys.add(`${tan}::${gross}`);
    const k = buildEntityCoreKey(r.deductorName || r.tan, tds);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.tcsRows ?? []) {
    const tan = normalizeAlphaNumUpper(r.tan);
    const tcs = Math.round(Math.abs(Number(r.totalTcs) || 0));
    const gross = Math.round(Math.abs(Number(r.grossAmt) || 0));
    if (tan.length >= 10 && tcs > 0) tanAmountKeys.add(`${tan}::${tcs}`);
    if (tan.length >= 10 && gross > 0) tanAmountKeys.add(`${tan}::${gross}`);
    const k = buildEntityCoreKey(r.collectorName || r.tan, tcs);
    if (k) exactKeys.add(k);
  }

  for (const r of currentState.taxesPaid.challanRows ?? []) {
    const bsr = normalizeAlphaNumUpper(r.bsrCode);
    const serial = normalizeAlphaNumUpper(r.serialNo);
    const amt = Math.round(Math.abs(Number(r.amount) || 0));
    if (bsr.length >= 6 && amt > 0) {
      bsrAmountKeys.add(`${bsr}::${amt}`);
      if (serial) bsrAmountKeys.add(`${bsr}::${serial}::${amt}`);
    }
  }

  for (const r of currentState.capitalGains.schedule112ARows ?? []) {
    const isin = normalizeAlphaNumUpper(r.isinCode);
    const sale = Math.round(Math.abs((Number(r.numShares) || 0) * (Number(r.salePricePerUnit) || 0)));
    const gain = Math.round(
      Math.abs(sale - (Number(r.costOfAcquisition) || 0)),
    );
    if (isin.length >= 10 && sale > 0) isinAmountKeys.add(`${isin}::${sale}`);
    if (isin.length >= 10 && gain > 0) isinAmountKeys.add(`${isin}::${gain}`);
    const k = buildEntityCoreKey(r.shareName || r.isinCode, gain > 0 ? gain : sale);
    if (k) exactKeys.add(k);
  }

  return { exactKeys, tanAmountKeys, isinAmountKeys, bsrAmountKeys, snapshotFieldAmounts };
}

function rowMatchesExistingEntity(
  row: ExtractedFieldRow,
  preview: ParsedImportPreview,
  index: ReturnType<typeof buildExistingEntityIndex>,
): boolean {
  const amt = Math.round(Math.abs(Number(row.amount) || 0));
  if (amt <= 0 || row.informationalOnly) return false;

  const combinedText = `${row.label || ''} ${row.meta || ''} ${preview.deductorTan || ''} ${preview.entityLabel || ''}`;
  const isin = combinedText.match(ISIN_REGEX)?.[0];
  const tan = combinedText.match(TAN_REGEX)?.[0];
  const bsr = combinedText.match(BSR_REGEX)?.[0];

  // Strong identity matches: ISIN / TAN / BSR + exact rounded amount
  if (isin && index.isinAmountKeys.has(`${normalizeAlphaNumUpper(isin)}::${amt}`)) {
    return true;
  }
  if (tan && index.tanAmountKeys.has(`${normalizeAlphaNumUpper(tan)}::${amt}`)) {
    return true;
  }
  if (bsr && index.bsrAmountKeys.has(`${normalizeAlphaNumUpper(bsr)}::${amt}`)) {
    return true;
  }

  // Patch-level cross-check for Schedule 112A & TDS/TCS/Challan rows
  if (
    row.targetField === 'capitalGains.ltcg112A' &&
    preview.schedule112APatch?.isinCode
  ) {
    const pIsin = normalizeAlphaNumUpper(preview.schedule112APatch.isinCode);
    const pSale = Math.round(Math.abs(preview.schedule112APatch.totalSaleValue ?? 0));
    if (
      pIsin &&
      (index.isinAmountKeys.has(`${pIsin}::${amt}`) ||
        (pSale > 0 && index.isinAmountKeys.has(`${pIsin}::${pSale}`)))
    ) {
      return true;
    }
  }

  if (row.targetField === 'taxesPaid.tdsSalary' && (preview.tds1RowsPatch?.length ?? 0) > 0) {
    const allMatched = preview.tds1RowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTds = Math.round(Math.abs(p.tdsDeducted));
      return pTan.length >= 10 && pTds > 0 && index.tanAmountKeys.has(`${pTan}::${pTds}`);
    });
    if (allMatched) return true;
  }

  if (row.targetField === 'taxesPaid.tdsOther' && (preview.tds2RowsPatch?.length ?? 0) > 0) {
    const allMatched = preview.tds2RowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTds = Math.round(Math.abs(p.tdsDeducted));
      return pTan.length >= 10 && pTds > 0 && index.tanAmountKeys.has(`${pTan}::${pTds}`);
    });
    if (allMatched) return true;
  }

  if (row.targetField === 'taxesPaid.tcsCollected' && (preview.tcsRowsPatch?.length ?? 0) > 0) {
    const allMatched = preview.tcsRowsPatch!.every((p) => {
      const pTan = normalizeAlphaNumUpper(p.tan);
      const pTcs = Math.round(Math.abs(p.totalTcs));
      return pTan.length >= 10 && pTcs > 0 && index.tanAmountKeys.has(`${pTan}::${pTcs}`);
    });
    if (allMatched) return true;
  }

  if (
    row.targetField === 'taxesPaid.advanceTaxChallans' &&
    (preview.challanRowsPatch?.length ?? 0) > 0
  ) {
    const allMatched = preview.challanRowsPatch!.every((p) => {
      const pBsr = normalizeAlphaNumUpper(p.bsrCode);
      const pSer = normalizeAlphaNumUpper(p.serialNo);
      const pAmt = Math.round(Math.abs(p.amount));
      if (!pBsr || pAmt <= 0) return false;
      return pSer
        ? index.bsrAmountKeys.has(`${pBsr}::${pSer}::${pAmt}`)
        : index.bsrAmountKeys.has(`${pBsr}::${pAmt}`);
    });
    if (allMatched) return true;
  }

  // Exact entity name + amount fingerprint match
  const coreKey = buildEntityCoreKey(row.label, amt);
  if (coreKey && index.exactKeys.has(coreKey)) {
    return true;
  }

  // Cross-source snapshot exact amount match (only when distinct source already holds exact same figure)
  const isSecondarySource =
    preview.source === 'ais' || preview.source === 'itr-prefill';
  if (isSecondarySource) {
    const existingAmounts = index.snapshotFieldAmounts.get(row.targetField);
    if (existingAmounts?.has(amt)) return true;
    if (
      (row.targetField === 'taxesPaid.tdsSalary' || row.targetField === 'taxesPaid.tdsOther') &&
      index.snapshotFieldAmounts.get('taxesPaid.tdsTotal')?.has(amt)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Cross-checks incoming parsed preview rows against already-applied reconciliation
 * sources (`form16`, `broker`, `ais`, `itdPrefill`) and existing structured rows
 * (`tds1Rows`, `tds2Rows`, `tcsRows`, `challanRows`, `schedule112ARows`).
 * Marks exact duplicates `selected: false` while leaving distinct brokers/accounts intact.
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
    if (!rowMatchesExistingEntity(row, preview, index)) return row;
    matchedNotes.push(`Skipped duplicate "${row.label}" (matched existing entry).`);
    return {
      ...row,
      selected: false,
      meta: appendSkipNote(row.meta, SKIP_NOTE),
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
