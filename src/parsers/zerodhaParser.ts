import * as XLSX from 'xlsx';
import { FivePeriodTuple } from '../engine/types';
import { getPeriodIndexForDate } from '../engine/advanceTaxEngine';
import { ExtractedFieldRow, ParsedImportPreview } from './types';

function toNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '').replace(/^\((.+)\)$/, '-$1');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const MONTH_NAME_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

/**
 * Normalizes Excel serial dates, YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, or DD-MMM-YYYY into YYYY-MM-DD.
 */
export function normalizeExcelDate(val: unknown): string | null {
  if (typeof val === 'number' && val > 25000 && val < 80000) {
    // Excel serial date (1900 epoch)
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'string') {
    const s = val.trim();
    const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
    }
    const dmyTextMatch = s.match(/^(\d{1,2})[-\s/]([a-zA-Z]{3,9})[-\s/,]+(\d{4})/);
    if (dmyTextMatch) {
      const month = MONTH_NAME_MAP[dmyTextMatch[2].slice(0, 3).toLowerCase()];
      if (month) {
        return `${dmyTextMatch[3]}-${month}-${dmyTextMatch[1].padStart(2, '0')}`;
      }
    }
    const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
      return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }
  }
  return null;
}

function addAmountToDateBucket(tuple: FivePeriodTuple, isoDate: string | null, amount: number): void {
  if (amount <= 0) return;
  if (!isoDate) {
    tuple[2] += amount; // Conservative default Q3 if broker sheet omitted date
    return;
  }
  const idx = getPeriodIndexForDate(isoDate);
  const clamped: 0 | 1 | 2 | 3 | 4 = idx === 5 ? 4 : idx;
  tuple[clamped] += amount;
}

function sheetToMatrix(sheet: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' }) as unknown[][];
}

function findHeaderRowIndex(rows: unknown[][], keywords: string[]): number {
  let bestIdx = -1;
  let bestScore = 0;
  const limit = Math.min(rows.length, 30);
  for (let i = 0; i < limit; i++) {
    const joined = rows[i]
      .map((cell) => String(cell ?? '').toLowerCase().trim())
      .join(' | ');
    const score = keywords.filter((kw) => joined.includes(kw)).length;
    if (score >= 2 && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function findColumnIndex(headerRow: unknown[], patterns: RegExp[]): number {
  for (const p of patterns) {
    for (let i = 0; i < headerRow.length; i++) {
      const label = String(headerRow[i] ?? '').trim();
      if (p.test(label)) return i;
    }
  }
  return -1;
}

/**
 * Pure SheetJS parser for Zerodha Console / Indian Broker Tax P&L multi-sheet workbooks.
 */
export function parseZerodhaWorkbook(
  workbook: XLSX.WorkBook,
  fileName = 'Zerodha_Tax_PnL.xlsx',
): ParsedImportPreview {
  let stcg111A = 0;
  let ltcg112A = 0;
  let otherLtcg112 = 0;
  let debtMfStcg = 0;
  let stcl = 0;
  let ltcl = 0;
  let intradayNetPnl = 0;
  let fnoGrossPnl = 0;
  let fnoCharges = 0;
  let fnoAbsoluteTurnover = 0;
  let grossDividends = 0;
  let dividendTds = 0;
  let parsedTradeCount = 0;
  let skippedRowsCount = 0;
  const distinctIsins = new Set<string>();
  const ltcg112AScrips = new Set<string>();
  const ltcg112AIsins = new Set<string>();
  let ltcg112ASaleValue = 0;
  let ltcg112ACostValue = 0;
  let ltcg112AFmvValue = 0;

  const qStcg111A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qLtcg112A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDebtCg: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDividends: FivePeriodTuple = [0, 0, 0, 0, 0];

  const sheetsDetected: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const lowerName = sheetName.toLowerCase();
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToMatrix(sheet);
    if (matrix.length === 0) continue;

    // 1. Dividends Sheet
    if (lowerName.includes('dividend')) {
      sheetsDetected.push(sheetName);
      const headerIdx = findHeaderRowIndex(matrix, ['symbol', 'dividend', 'net', 'date', 'tds', 'amount']);
      if (headerIdx >= 0) {
        const header = matrix[headerIdx];
        const symbolCol = findColumnIndex(header, [/symbol/i, /scrip/i, /stock/i, /company/i]);
        const dateCol = findColumnIndex(header, [/date/i, /ex[-\s]*date/i]);
        const grossDivCol = findColumnIndex(header, [/gross\s*dividend/i, /dividend\s*amount/i, /^amount$/i]);
        const netDivCol = findColumnIndex(header, [/net\s*dividend/i]);
        const tdsCol = findColumnIndex(header, [/tds/i, /tax\s*deducted/i]);

        for (let r = headerIdx + 1; r < matrix.length; r++) {
          const row = matrix[r];
          const labelCell = String((symbolCol >= 0 ? row[symbolCol] : row[0]) ?? '').toLowerCase().trim();
          if (labelCell.startsWith('total') || labelCell.startsWith('grand total')) continue;
          const grossAmt = grossDivCol >= 0 ? toNumber(row[grossDivCol]) : 0;
          const netAmt = netDivCol >= 0 ? toNumber(row[netDivCol]) : 0;
          const tdsAmt = tdsCol >= 0 ? toNumber(row[tdsCol]) : 0;
          // Sec 56 requires reporting GROSS dividend (before TDS)
          const effectiveGross = grossAmt > 0 ? grossAmt : netAmt > 0 ? netAmt + Math.max(0, tdsAmt) : 0;
          const iso = dateCol >= 0 ? normalizeExcelDate(row[dateCol]) : null;
          if (effectiveGross > 0) {
            grossDividends += Math.round(effectiveGross);
            addAmountToDateBucket(qDividends, iso, Math.round(effectiveGross));
          }
          if (tdsAmt > 0) {
            dividendTds += Math.round(tdsAmt);
          }
        }
      }
      continue;
    }

    // 2. F&O / Futures & Options Sheet
    if (
      lowerName.includes('f&o') ||
      lowerName.includes('fno') ||
      lowerName.includes('future') ||
      lowerName.includes('option')
    ) {
      sheetsDetected.push(sheetName);
      // Extract charges table if present on the same sheet
      for (const row of matrix) {
        const label = String(row[0] ?? row[1] ?? '').toLowerCase().trim();
        if (
          /^(brokerage|exchange\s+transaction|clearing\s+charges|stt|securities\s+transaction\s+tax|stamp\s+duty|sebi\s+turnover|gst|ipft|other\s+charges)/i.test(
            label,
          )
        ) {
          const amt = row.slice(1).map(toNumber).find((n) => n !== 0) ?? 0;
          fnoCharges += Math.abs(Math.round(amt));
        }
      }

      const headerIdx = findHeaderRowIndex(matrix, ['symbol', 'profit', 'p&l', 'buy', 'sell', 'realized', 'pnl']);
      if (headerIdx >= 0) {
        const header = matrix[headerIdx];
        const pnlCol = findColumnIndex(header, [/realized\s*p&?l/i, /net\s*p&?l/i, /profit/i, /p&l/i, /pnl/i]);
        const turnoverCol = findColumnIndex(header, [/turnover/i, /44ab/i]);

        for (let r = headerIdx + 1; r < matrix.length; r++) {
          const row = matrix[r];
          const firstCell = String(row[0] ?? '').toLowerCase().trim();
          if (firstCell.includes('charges breakdown') || firstCell === 'charges') break;
          if (
            !firstCell ||
            firstCell.startsWith('total') ||
            /^(brokerage|exchange\s+transaction|clearing\s+charges|stt|securities\s+transaction\s+tax|stamp\s+duty|sebi\s+turnover|gst|ipft|other\s+charges)/i.test(
              firstCell,
            )
          ) {
            continue;
          }
          const pnl = pnlCol >= 0 ? toNumber(row[pnlCol]) : 0;
          if (pnl !== 0) {
            fnoGrossPnl += Math.round(pnl);
            // Sec 44AB Guidance Note: F&O Absolute Turnover = Sum of |Positive P&L| + |Negative P&L| per contract
            const explicitTurnover = turnoverCol >= 0 ? Math.abs(toNumber(row[turnoverCol])) : 0;
            fnoAbsoluteTurnover += Math.round(explicitTurnover > 0 ? explicitTurnover : Math.abs(pnl));
            parsedTradeCount += 1;
          } else {
            skippedRowsCount += 1;
          }
        }
      }
      continue;
    }

    // 3. Equity / Mutual Funds / Tradewise CG & Intraday Sheet
    if (
      lowerName.includes('equity') ||
      lowerName.includes('mutual') ||
      lowerName.includes('mf') ||
      lowerName.includes('capital') ||
      lowerName.includes('tradewise') ||
      lowerName.includes('pnl') ||
      lowerName.includes('p&l')
    ) {
      sheetsDetected.push(sheetName);
      const isMfSheet = lowerName.includes('mutual') || lowerName.includes('mf');

      // Also scan for Zerodha summary block labels (e.g. "Intraday/Speculative Profit")
      let sectionMode: 'unknown' | 'intraday' | 'stcg' | 'ltcg' | 'debt' = isMfSheet ? 'debt' : 'unknown';

      const headerIdx = findHeaderRowIndex(matrix, [
        'symbol',
        'isin',
        'sell',
        'exit',
        'profit',
        'p&l',
        'gain',
        'type',
        'category',
      ]);

      if (headerIdx >= 0) {
        const header = matrix[headerIdx];
        const nameCol = findColumnIndex(header, [/symbol/i, /scrip/i, /scheme/i, /stock/i, /security/i]);
        const isinCol = findColumnIndex(header, [/\bisin\b/i]);
        const typeCol = findColumnIndex(header, [/category/i, /type/i, /term/i, /segment/i, /classification/i]);
        const dateCol = findColumnIndex(header, [/exit\s*date/i, /sell\s*date/i, /trade\s*date/i, /date/i]);
        const pnlCol = findColumnIndex(header, [/taxable\s*profit/i, /realized\s*p&?l/i, /profit/i, /gain/i, /p&l/i, /pnl/i]);
        const buyDateCol = findColumnIndex(header, [/entry\s*date/i, /buy\s*date/i]);
        const saleValCol = findColumnIndex(header, [/sell\s*value/i, /sale\s*value/i, /exit\s*value/i, /redemption\s*amount/i, /proceeds/i]);
        const buyValCol = findColumnIndex(header, [/buy\s*value/i, /purchase\s*value/i, /entry\s*value/i, /purchase\s*cost/i, /cost\s*of\s*acq/i]);
        const fmvCol = findColumnIndex(header, [/fmv/i, /31[-\s]*jan/i, /grandfath/i]);

        for (let r = 0; r < matrix.length; r++) {
          const row = matrix[r];
          const rowText = row.map((c) => String(c ?? '')).join(' ').toLowerCase();
          const pnl = r > headerIdx && pnlCol >= 0 ? Math.round(toNumber(row[pnlCol])) : 0;

          // Detect Zerodha sub-section dividers inside a single Equity sheet (header-like rows without ISIN/dates or P&L)
          const hasIsinOrDate =
            (isinCol >= 0 && /^[A-Z]{2}[A-Z0-9]{10}$/i.test(String(row[isinCol] ?? '').trim())) ||
            (dateCol >= 0 && normalizeExcelDate(row[dateCol]) !== null);
          if (pnl === 0 && !hasIsinOrDate) {
            if (rowText.includes('intraday') && rowText.includes('speculative')) {
              sectionMode = 'intraday';
              continue;
            }
            if (rowText.includes('short term') || rowText.includes('stcg')) {
              sectionMode = isMfSheet && rowText.includes('debt') ? 'debt' : 'stcg';
              continue;
            }
            if (rowText.includes('long term') || rowText.includes('ltcg')) {
              sectionMode = 'ltcg';
              continue;
            }
            if (rowText.includes('debt') && (rowText.includes('mutual') || rowText.includes('50aa'))) {
              sectionMode = 'debt';
              continue;
            }
          }

          if (r <= headerIdx) continue;
          const firstCell = String((nameCol >= 0 ? row[nameCol] : row[0]) ?? '').toLowerCase().trim();
          if (!firstCell || firstCell.startsWith('total') || firstCell.startsWith('grand total')) continue;
          if (pnl === 0) {
            skippedRowsCount += 1;
            continue;
          }

          parsedTradeCount += 1;
          if (isinCol >= 0) {
            const isin = String(row[isinCol] ?? '').trim().toUpperCase();
            if (/^[A-Z]{2}[A-Z0-9]{10}$/.test(isin)) distinctIsins.add(isin);
          }

          const sellIso = dateCol >= 0 ? normalizeExcelDate(row[dateCol]) : null;
          const buyIso = buyDateCol >= 0 ? normalizeExcelDate(row[buyDateCol]) : null;
          const typeStr = typeCol >= 0 ? String(row[typeCol] ?? '').toLowerCase() : '';
          const combinedDesc = `${firstCell} ${typeStr}`;
          const isGoldOrOverseas =
            isMfSheet &&
            /\b(gold|silver|commodity|overseas|international|global|nasdaq|s&p\s*500|us\s+equity|fof|fund\s+of\s+funds)\b/i.test(
              combinedDesc,
            );

          let holdingDays = 0;
          if (buyIso && sellIso) {
            holdingDays = Math.round((Date.parse(sellIso) - Date.parse(buyIso)) / (1000 * 60 * 60 * 24));
          } else if (typeStr.includes('ltcg') || typeStr.includes('long')) {
            holdingDays = 800;
          }

          // Determine classification priority: explicit column -> section header -> holding period
          let bucket: 'intraday' | 'stcg' | 'ltcg' | 'other-ltcg' | 'debt' = 'stcg';
          if (typeStr.includes('intraday') || typeStr.includes('speculative')) {
            bucket = 'intraday';
          } else if (isGoldOrOverseas) {
            bucket = holdingDays > 730 ? 'other-ltcg' : 'debt';
          } else if (typeStr.includes('debt') || typeStr.includes('50aa') || typeStr.includes('slab')) {
            bucket = 'debt';
          } else if (typeStr.includes('ltcg') || typeStr.includes('long')) {
            bucket = 'ltcg';
          } else if (typeStr.includes('stcg') || typeStr.includes('short')) {
            bucket = isMfSheet && firstCell.includes('debt') ? 'debt' : 'stcg';
          } else if (sectionMode !== 'unknown') {
            bucket = sectionMode;
          } else if (buyIso && sellIso) {
            if (buyIso === sellIso && !isMfSheet) {
              bucket = 'intraday';
            } else {
              bucket = holdingDays > 365 ? 'ltcg' : 'stcg';
            }
          }

          if (bucket === 'intraday') {
            intradayNetPnl += pnl;
          } else if (bucket === 'debt') {
            if (pnl > 0) {
              debtMfStcg += pnl;
              addAmountToDateBucket(qDebtCg, sellIso, pnl);
            } else {
              stcl += Math.abs(pnl);
            }
          } else if (bucket === 'other-ltcg') {
            if (pnl > 0) {
              otherLtcg112 += pnl;
              addAmountToDateBucket(qDebtCg, sellIso, pnl);
            } else {
              ltcl += Math.abs(pnl);
            }
          } else if (bucket === 'ltcg') {
            if (pnl > 0) {
              ltcg112A += pnl;
              addAmountToDateBucket(qLtcg112A, sellIso, pnl);
              const rawName = String((nameCol >= 0 ? row[nameCol] : row[0]) ?? '').trim();
              if (rawName) ltcg112AScrips.add(rawName);
              if (isinCol >= 0) {
                const rawIsin = String(row[isinCol] ?? '').trim().toUpperCase();
                if (/^[A-Z]{2}[A-Z0-9]{10}$/.test(rawIsin)) ltcg112AIsins.add(rawIsin);
              }
              if (saleValCol >= 0) ltcg112ASaleValue += Math.max(0, toNumber(row[saleValCol]));
              if (buyValCol >= 0) ltcg112ACostValue += Math.max(0, toNumber(row[buyValCol]));
              if (fmvCol >= 0) ltcg112AFmvValue += Math.max(0, toNumber(row[fmvCol]));
            } else {
              ltcl += Math.abs(pnl);
            }
          } else {
            if (pnl > 0) {
              stcg111A += pnl;
              addAmountToDateBucket(qStcg111A, sellIso, pnl);
            } else {
              stcl += Math.abs(pnl);
            }
          }
        }
      }
    }
  }

  const rows: ExtractedFieldRow[] = [];

  if (stcg111A > 0) {
    rows.push({
      id: 'z-stcg-111a',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Listed Equity & Equity MF STCG (20%)',
      sectionTag: 'SEC 196 (111A)',
      targetField: 'capitalGains.stcg111A',
      amount: Math.max(0, stcg111A),
      selected: true,
      meta: 'Quarter-wise sell dates captured for Advance Tax 234C proviso',
    });
  }

  if (ltcg112A > 0) {
    rows.push({
      id: 'z-ltcg-112a',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Listed Equity & Equity MF LTCG (12.5%)',
      sectionTag: 'SEC 198 (112A)',
      targetField: 'capitalGains.ltcg112A',
      amount: Math.max(0, ltcg112A),
      selected: true,
      meta: '₹1.25L exemption applied automatically by engine',
    });
  }

  if (otherLtcg112 > 0) {
    rows.push({
      id: 'z-other-ltcg-112',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Gold / Overseas FoF / Non-Equity LTCG (>24m @ 12.5%)',
      sectionTag: 'SEC 197 (112)',
      targetField: 'capitalGains.otherLtcg112',
      amount: Math.max(0, otherLtcg112),
      selected: true,
    });
  }

  if (debtMfStcg > 0) {
    rows.push({
      id: 'z-debt-mf',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Debt Mutual Funds / Non-Equity Gains (Slab)',
      sectionTag: 'SEC 76 (50AA)',
      targetField: 'capitalGains.debtAndOtherStcg',
      amount: Math.max(0, debtMfStcg),
      selected: true,
    });
  }

  if (stcl > 0) {
    rows.push({
      id: 'z-stcl',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Realized Short-Term Capital Loss (STCL)',
      sectionTag: 'SEC 110 (70)',
      targetField: 'capitalGains.stcl',
      amount: Math.round(stcl),
      selected: true,
      meta: 'Offsets STCG first, then LTCG',
    });
  }

  if (ltcl > 0) {
    rows.push({
      id: 'z-ltcl',
      source: 'zerodha',
      category: 'Capital Gains',
      label: 'Realized Long-Term Capital Loss (LTCL)',
      sectionTag: 'SEC 110 (70)',
      targetField: 'capitalGains.ltcl',
      amount: Math.round(ltcl),
      selected: true,
      meta: 'Offsets LTCG only',
    });
  }

  if (intradayNetPnl !== 0) {
    rows.push({
      id: 'z-intraday',
      source: 'zerodha',
      category: 'Business & F&O',
      label: 'Intraday Equity Net P&L (Speculative Business)',
      sectionTag: 'SPECULATIVE · ITR-3',
      targetField: 'business.intradayNetPnl',
      amount: intradayNetPnl,
      selected: true,
    });
  }

  if (fnoGrossPnl !== 0) {
    rows.push({
      id: 'z-fno-pnl',
      source: 'zerodha',
      category: 'Business & F&O',
      label: 'F&O Gross Realized P&L (Non-Speculative)',
      sectionTag: 'NON-SPECULATIVE · ITR-3',
      targetField: 'business.fnoNetPnl',
      amount: fnoGrossPnl,
      selected: true,
    });
  }

  if (fnoCharges > 0) {
    rows.push({
      id: 'z-fno-charges',
      source: 'zerodha',
      category: 'Business & F&O',
      label: 'Eligible F&O Trading Charges (Brokerage/STT/Stamp/SEBI)',
      sectionTag: 'SEC 34 (37(1))',
      targetField: 'business.fnoExpenses',
      amount: fnoCharges,
      selected: true,
      meta: 'Deducted from F&O Gross P&L',
    });
  }

  if (fnoAbsoluteTurnover > 0) {
    rows.push({
      id: 'z-fno-turnover',
      source: 'zerodha',
      category: 'Business & F&O',
      label: 'F&O Absolute Turnover (Sec 44AB Audit Metric)',
      sectionTag: 'SEC 63 (44AB)',
      targetField: 'business.fnoAbsoluteTurnover',
      amount: fnoAbsoluteTurnover,
      selected: true,
      meta: 'Sum of |Profit| + |Loss| across F&O contracts',
    });
  }

  if (grossDividends > 0) {
    rows.push({
      id: 'z-dividends',
      source: 'zerodha',
      category: 'Other Sources',
      label: 'Equity & MF Gross Dividends',
      sectionTag: 'SEC 92 (56)',
      targetField: 'otherSources.dividends',
      amount: grossDividends,
      selected: true,
      meta: 'Quarterly dividend dates synced to Advance Tax matrix',
    });
  }

  if (dividendTds > 0) {
    rows.push({
      id: 'z-div-tds',
      source: 'zerodha',
      category: 'Taxes Paid',
      label: 'Dividend TDS Deducted',
      sectionTag: 'SEC 194',
      targetField: 'taxesPaid.tdsOther',
      amount: dividendTds,
      selected: true,
    });
  }

  // Sec 44AB Tax Audit scrutiny flag
  let auditWarning: string | null = null;
  const fnoNetAfterCharges = fnoGrossPnl - fnoCharges;
  if (fnoAbsoluteTurnover > 10_00_00_000) {
    auditWarning =
      'SEC 44AB TAX AUDIT MANDATORY: Digital F&O Absolute Turnover exceeds ₹10 Crore threshold.';
  } else if (fnoAbsoluteTurnover > 0 && fnoNetAfterCharges < 0) {
    auditWarning =
      'SEC 44AB SCRUTINY NOTICE: F&O net loss declared. Maintain books & verify if 44AB(e) audit applies (when total income exceeds Basic Exemption Limit & prior 44AD opt-out applies).';
  } else if (fnoAbsoluteTurnover > 2_00_00_000 && fnoNetAfterCharges < fnoAbsoluteTurnover * 0.06) {
    auditWarning =
      'SEC 44AB CHECK: F&O profit is below 6% of turnover. Verify 95% digital banking condition for ₹10 Cr audit limit.';
  }

  const caNotes: string[] = [
    `Zerodha workbook parsed ${parsedTradeCount} trade row(s) across ${sheetsDetected.length} sheet(s)${distinctIsins.size > 0 ? ` (${distinctIsins.size} distinct ISINs for Schedule 112A)` : ''}.`,
  ];
  if (stcl > 0 || ltcl > 0) {
    caNotes.push(
      `Separated realized capital losses: STCL ₹${stcl.toLocaleString('en-IN')}, LTCL ₹${ltcl.toLocaleString('en-IN')}. Verify Schedule CFL carry-forward.`,
    );
  }
  if (skippedRowsCount > 0) {
    caNotes.push(`Skipped ${skippedRowsCount} zero/blank row(s).`);
  }
  if (auditWarning) {
    caNotes.push(auditWarning);
  }

  const schedule112APatch =
    ltcg112A > 0
      ? {
          isinCode: ltcg112AIsins.size === 1 ? Array.from(ltcg112AIsins)[0] : undefined,
          shareName:
            ltcg112AScrips.size === 1
              ? Array.from(ltcg112AScrips)[0]
              : 'CONSOLIDATED EQUITY LTCG',
          totalSaleValue: ltcg112ASaleValue > 0 ? Math.round(ltcg112ASaleValue) : undefined,
          totalCostValue: ltcg112ACostValue > 0 ? Math.round(ltcg112ACostValue) : undefined,
          fmv31Jan2018: ltcg112AFmvValue > 0 ? Math.round(ltcg112AFmvValue) : undefined,
        }
      : undefined;

  return {
    source: 'zerodha',
    fileName,
    sourceTitle: 'Zerodha Console / Broker Tax P&L (.XLSX)',
    detectedBroker: 'Zerodha Console',
    parsedTradeCount,
    skippedRowsCount,
    caNotes,
    rows,
    quarterlyMatrixPatch: {
      stcg111A: qStcg111A,
      ltcg112A: qLtcg112A,
      otherCg: qDebtCg,
      dividends: qDividends,
    },
    schedule112APatch,
    fnoAbsoluteTurnover,
    auditWarning,
    summaryNotes:
      rows.length > 0
        ? [
            `Parsed ${parsedTradeCount} trade row(s) across ${sheetsDetected.length} workbook sheet(s): ${sheetsDetected.join(', ')}.`,
            'Sell dates & dividend dates were automatically bucketed into the 5 statutory Advance Tax periods.',
          ]
        : [
            'No recognizable Equity, Mutual Fund, F&O, or Dividend columns were found in this workbook.',
            'Expected standard Zerodha Console Tax P&L sheets (Equity, Mutual Funds, F&O, Dividends).',
          ],
    recommendedJumpTab: 'capital-gains',
  };
}

export function parseZerodhaXlsxBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): ParsedImportPreview {
  const wb = XLSX.read(buffer, { type: 'array' });
  return parseZerodhaWorkbook(wb, fileName);
}

/**
 * Generates an authentic in-memory multi-sheet Zerodha Console workbook and parses it
 * through the exact same production SheetJS parser pipeline.
 */
export function createSampleZerodhaPreview(): ParsedImportPreview {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Equity (Intraday + STCG + LTCG across different quarters)
  const equityRows = [
    ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Category', 'Taxable Profit'],
    ['HDFCBANK', 'INE040A01034', '2026-05-12', '2026-05-12', 'Intraday Speculative', 38_500],
    ['RELIANCE', 'INE002A01018', '2026-07-08', '2026-07-08', 'Intraday Speculative', -12_000],
    ['TCS', 'INE467B01029', '2026-01-10', '2026-08-20', 'Short Term STCG', 95_000],
    ['INFY', 'INE009A01021', '2026-04-02', '2026-11-18', 'Short Term STCG', 1_45_000],
    ['ICICIBANK', 'INE090A01021', '2023-05-14', '2026-10-25', 'Long Term LTCG', 2_40_000],
    ['LT', 'INE018A01030', '2022-09-01', '2027-02-10', 'Long Term LTCG', 1_85_000],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(equityRows), 'Equity');

  // Sheet 2: Mutual Funds (Debt MF 50AA)
  const mfRows = [
    ['Symbol', 'Entry Date', 'Exit Date', 'Category', 'Taxable Profit'],
    ['HDFC Corporate Bond Debt MF', '2024-06-10', '2026-11-05', 'Debt 50AA', 62_000],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mfRows), 'Mutual Funds');

  // Sheet 3: F&O (Options & Futures + Charges)
  const fnoRows = [
    ['Symbol', 'Realized P&L'],
    ['NIFTY26JUN24500CE', 2_10_000],
    ['BANKNIFTY26AUG52000PE', -85_000],
    ['NIFTY26OCT25000FUT', 1_95_000],
    ['FINNIFTY26DEC23500CE', -42_000],
    [''],
    ['Charges Breakdown', 'Amount'],
    ['Brokerage', 14_200],
    ['Exchange Transaction Charges', 6_800],
    ['Clearing Charges', 1_200],
    ['STT', 11_400],
    ['Stamp Duty', 2_100],
    ['SEBI Turnover Fees', 800],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(fnoRows), 'F&O');

  // Sheet 4: Dividends
  const divRows = [
    ['Symbol', 'Ex-Date', 'Gross Dividend', 'TDS'],
    ['ITC', '2026-06-05', 18_500, 1_850],
    ['INFY', '2026-10-29', 26_000, 2_600],
    ['COALINDIA', '2027-02-14', 15_500, 1_550],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(divRows), 'Dividends');

  return parseZerodhaWorkbook(wb, 'Sample_Zerodha_Console_TaxPnL_TY2026_27.xlsx');
}
