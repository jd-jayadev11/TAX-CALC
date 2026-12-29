import type * as XLSXTypes from 'xlsx';
import { FivePeriodTuple } from '../engine/types';
import { getPeriodIndexForDate } from '../engine/advanceTaxEngine';
import { PdfTextItem, reconstructLinesFromPdfItems } from './form16Parser';
import { computeHeaderSignature, isParserRuleActive, loadLearnedParsers } from './learnedParserRegistry';
import { buildPdfSpatialProfile, lookupSpatialCellValue } from './pdfSpatialFingerprint';
import { ExtractedFieldRow, ParsedImportPreview, Schedule112APatch } from './types';

let cachedXlsxModule: typeof XLSXTypes | null = null;

async function loadXlsx(): Promise<typeof XLSXTypes> {
  if (!cachedXlsxModule) {
    cachedXlsxModule = await import('xlsx');
  }
  return cachedXlsxModule;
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
 * Inlined here to avoid statically bundling zerodhaParser (and xlsx) into the main chunk.
 */
function normalizeExcelDate(val: unknown): string | null {
  if (typeof val === 'number' && val > 25000 && val < 80000) {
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

function decodeCellAddress(addr: string): { r: number; c: number } | null {
  const m = addr.match(/^([A-Z]+)(\d+)$/i);
  if (!m) return null;
  let c = 0;
  const colStr = m[1].toUpperCase();
  for (let i = 0; i < colStr.length; i++) {
    c = c * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { r: Number(m[2]) - 1, c: c - 1 };
}

export type DetectedBrokerId =
  | 'zerodha'
  | 'groww'
  | 'upstox-angel-icici'
  | 'cams-kfintech'
  | 'unknown';

export interface GuidedPortalLink {
  id: string;
  label: string;
  url: string;
  steps: [string, string, string];
}

export const GUIDED_PORTAL_LINKS: GuidedPortalLink[] = [
  {
    id: 'zerodha',
    label: 'ZERODHA CONSOLE',
    url: 'https://console.zerodha.com/reports/taxpnl',
    steps: [
      'Open Console → Reports → Tax P&L',
      'Select FY 2026–27 & click Download Tax P&L (.xlsx)',
      'Drop the downloaded .xlsx file directly below',
    ],
  },
  {
    id: 'groww',
    label: 'GROWW REPORTS',
    url: 'https://groww.in/user/profile/reports',
    steps: [
      'Open Groww → Profile → Reports',
      'Download Capital Gains (Stocks & MF) or F&O Tax P&L (.xlsx)',
      'Drop the file below — auto-sniffer detects Groww instantly',
    ],
  },
  {
    id: 'cams',
    label: 'CAMS CG STATEMENT',
    url: 'https://www.camsonline.com/Investors/Statements/Capital-Gain&Capital-Loss-statement',
    steps: [
      'Select Capital Gain / Loss Statement for FY 2026–27',
      'Choose Excel (.xlsx) or unlocked PDF delivery to email',
      'Drop here for auto Equity / 50AA Debt / Gold classification',
    ],
  },
  {
    id: 'kfintech',
    label: 'KFINTECH',
    url: 'https://mfs.kfintech.com/investor/General/CapitalGainsStatement',
    steps: [
      'Open KFintech → Capital Gains Statement (FY 2026–27)',
      'Download Excel (.xlsx / .csv) or unlocked PDF report',
      'Drop below to bucket gains & 5-period Advance Tax dates',
    ],
  },
  {
    id: 'itd',
    label: 'ITD E-FILING PORTAL',
    url: 'https://eportal.incometax.gov.in/',
    steps: [
      'Login → Services → AIS (download JSON) or e-File → Pre-fill JSON',
      'Optionally download last year’s filed ITR-2/3 JSON for Schedule CFL',
      'Drop JSON in the ITD Bridge card below — zero credentials shared',
    ],
  },
];

export interface CustomColumnMapping {
  assetTypeCol: number; // -1 if fixed default
  defaultAssetType: 'equity-stcg' | 'equity-ltcg' | 'debt-50aa' | 'gold-other-ltcg' | 'fno' | 'intraday';
  dateOrBucketCol: number; // -1 if none
  netGainLossCol: number;
  quarterCol: number; // -1 if derived from date
}

export interface UnrecognizedSheetData {
  fileName: string;
  fileHash: string;
  sheetName: string;
  headers: string[];
  headerSignature?: string;
  sampleRows: string[][];
  matrix: unknown[][];
}

export type UniversalBrokerParseOutcome =
  | {
      status: 'ok';
      brokerId: Exclude<DetectedBrokerId, 'unknown'>;
      preview: ParsedImportPreview;
    }
  | {
      status: 'needs-mapping';
      unrecognized: UnrecognizedSheetData;
    }
  | {
      status: 'needs-password';
      incorrectPassword: boolean;
      fileName: string;
    }
  | {
      status: 'error';
      message: string;
    };

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.subtle) {
    const hashBuf = await cryptoObj.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hex if subtle is unavailable in legacy env
  const view = new Uint8Array(buffer);
  let h = 2166136261;
  for (let i = 0; i < view.length; i++) {
    h ^= view[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function toNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '').replace(/^\((.+)\)$/, '-$1');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function addAmountToDateBucket(tuple: FivePeriodTuple, isoDate: string | null, amount: number): void {
  if (amount <= 0) return;
  if (!isoDate) {
    tuple[2] += amount;
    return;
  }
  const idx = getPeriodIndexForDate(isoDate);
  const clamped: 0 | 1 | 2 | 3 | 4 = idx === 5 ? 4 : idx;
  tuple[clamped] += amount;
}

function parseQuarterBucketIndex(val: unknown): 0 | 1 | 2 | 3 | 4 | null {
  const s = String(val ?? '').toLowerCase().trim();
  if (!s) return null;
  if (s.includes('q1') || s.includes('apr') || s.includes('jun 15')) return 0;
  if (s.includes('q2') || s.includes('jul') || s.includes('sep 15')) return 1;
  if (s.includes('q3') || s.includes('oct') || s.includes('dec 15')) return 2;
  if (s.includes('q5') || s.includes('post') || s.includes('mar 16') || s.includes('16 mar')) return 4;
  if (s.includes('q4') || s.includes('jan') || s.includes('mar 15')) return 3;
  const iso = normalizeExcelDate(val);
  if (iso) {
    const idx = getPeriodIndexForDate(iso);
    return idx === 5 ? 4 : idx;
  }
  return null;
}

function sheetToMatrix(sheet: XLSXTypes.WorkSheet): unknown[][] {
  if (cachedXlsxModule) {
    return cachedXlsxModule.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: '',
    }) as unknown[][];
  }
  // Zero-dependency fallback for synchronous detectBrokerSignature calls (e.g., unit tests)
  const rows: unknown[][] = [];
  for (const [key, cell] of Object.entries(sheet)) {
    if (key.startsWith('!')) continue;
    const pos = decodeCellAddress(key);
    if (!pos) continue;
    if (!rows[pos.r]) rows[pos.r] = [];
    const val = (cell as { v?: unknown } | undefined)?.v;
    rows[pos.r][pos.c] = val !== undefined && val !== null ? val : '';
  }
  const maxCols = rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 0);
  return rows.map((r) => {
    const out = r ? [...r] : [];
    for (let i = 0; i < maxCols; i++) {
      if (out[i] === undefined) out[i] = '';
    }
    return out;
  });
}

const TRADE_HEADER_KEYWORDS = [
  'symbol',
  'scrip',
  'isin',
  'buy',
  'sell',
  'qty',
  'quantity',
  'pnl',
  'profit',
  'gain',
  'date',
  'type',
];

function findHeaderRow(matrix: unknown[][], keywords: string[], minHits = 2): number {
  let bestIdx = -1;
  let bestScore = 0;
  const limit = Math.min(matrix.length, 30);
  for (let i = 0; i < limit; i++) {
    const joined = matrix[i].map((c) => String(c ?? '').toLowerCase().trim()).join(' | ');
    const score = keywords.filter((kw) => joined.includes(kw)).length;
    if (score >= minHits && score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function findBestTradeHeaderRow(matrix: unknown[][]): number {
  const scored = findHeaderRow(matrix, TRADE_HEADER_KEYWORDS, 2);
  if (scored >= 0) return scored;
  const limit = Math.min(matrix.length, 30);
  for (let i = 0; i < limit; i++) {
    const nonEmpty = matrix[i].filter((c) => String(c ?? '').trim() !== '');
    if (nonEmpty.length >= 2) return i;
  }
  return 0;
}

function findCol(header: unknown[], patterns: RegExp[]): number {
  for (const p of patterns) {
    for (let i = 0; i < header.length; i++) {
      if (p.test(String(header[i] ?? '').trim())) return i;
    }
  }
  return -1;
}

/**
 * Classifies a Mutual Fund scheme name + acquisition date + sell date into exact TY 2026-27 tax bucket.
 * - Equity-Oriented (>=65%): >12m -> 112A (12.5% with Jan 31, 2018 FMV grandfathering), <=12m -> 111A (20%)
 * - Specified Debt MF (Sec 50AA): acquired >= 2023-04-01 -> Normal Slab (always STCG)
 * - Other Non-Equity / Gold / Silver / International FoFs: >24m -> Sec 112 (12.5% LTCG), <=24m -> Slab
 */
export function classifyMutualFundScheme(params: {
  schemeName: string;
  categoryHint?: string;
  buyIso: string | null;
  sellIso: string | null;
}): 'equity-stcg' | 'equity-ltcg' | 'debt-50aa' | 'other-non-equity-ltcg' | 'other-non-equity-stcg' {
  const combined = `${params.schemeName} ${params.categoryHint ?? ''}`.toLowerCase();

  const isGoldOrOverseas =
    /\b(gold|silver|commodity|overseas|international|global|nasdaq|s&p\s*500|us\s+equity|fof|fund\s+of\s+funds)\b/i.test(
      combined,
    );

  const isDebt =
    !isGoldOrOverseas &&
    /\b(debt|liquid|overnight|gilt|corporate\s*bond|short\s*duration|ultra\s*short|money\s*market|banking\s*&?\s*psu|dynamic\s*bond|credit\s*risk|floater|fixed\s*income|50aa|target\s*maturity|sdl)\b/i.test(
      combined,
    );

  const isExplicitEquity =
    !isDebt &&
    !isGoldOrOverseas &&
    (/\b(equity|nifty|sensex|flexi\s*cap|multi\s*cap|large\s*cap|mid\s*cap|small\s*cap|elss|tax\s*saver|bluechip|focused|value\s*fund|contra|arbitrage|balanced\s*advantage|aggressive\s*hybrid|index\s*fund|sectoral|thematic)\b/i.test(
      combined,
    ) ||
      !combined.includes('non-equity'));

  let holdingDays = 0;
  if (params.buyIso && params.sellIso) {
    holdingDays = Math.round((Date.parse(params.sellIso) - Date.parse(params.buyIso)) / (1000 * 60 * 60 * 24));
  } else if (/\b(long\s*term|ltcg)\b/i.test(params.categoryHint ?? '')) {
    holdingDays = 800;
  }

  if (isDebt) {
    // Sec 50AA: Specified Mutual Funds acquired on/after 1 Apr 2023 are ALWAYS Slab STCG
    if (!params.buyIso || params.buyIso >= '2023-04-01') {
      return 'debt-50aa';
    }
    return holdingDays > 730 ? 'other-non-equity-ltcg' : 'debt-50aa';
  }

  if (isGoldOrOverseas) {
    return holdingDays > 730 ? 'other-non-equity-ltcg' : 'other-non-equity-stcg';
  }

  if (isExplicitEquity) {
    return holdingDays > 365 ? 'equity-ltcg' : 'equity-stcg';
  }

  // Fallback for generic non-equity
  return holdingDays > 730 ? 'other-non-equity-ltcg' : 'debt-50aa';
}

/**
 * Applies Jan 31, 2018 statutory FMV Grandfathering u/s 55(2)(ac) / IT Act 2025 for Equity LTCG 112A.
 * Effective Cost = max(Actual Cost, min(FMV on 31-Jan-2018, Full Sale Value))
 */
export function computeGrandfatheredEquityLtcg(params: {
  buyIso: string | null;
  saleValue: number;
  purchaseCost: number;
  fmvJan31_2018: number;
  reportedGain: number;
}): number {
  if (
    params.buyIso &&
    params.buyIso < '2018-02-01' &&
    params.saleValue > 0 &&
    params.fmvJan31_2018 > 0
  ) {
    const steppedCost = Math.max(
      params.purchaseCost,
      Math.min(params.fmvJan31_2018, params.saleValue),
    );
    return Math.round(params.saleValue - steppedCost);
  }
  return Math.round(params.reportedGain);
}

/**
 * Instant (<30ms) Header Signature Auto-Detector across all sheets in a workbook.
 */
export function detectBrokerSignature(
  workbook: XLSXTypes.WorkBook,
  fileName = '',
): DetectedBrokerId {
  const lowerFile = fileName.toLowerCase();
  const sheetNamesLower = workbook.SheetNames.map((s) => s.toLowerCase());

  // Collect lightweight signature corpus from first 18 rows of each sheet
  let textCorpus = `${lowerFile} ${sheetNamesLower.join(' ')} `;
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rows = sheetToMatrix(sheet).slice(0, 18);
    for (const r of rows) {
      textCorpus += `${r.map((c) => String(c ?? '')).join(' ')} `;
    }
  }
  const corpus = textCorpus.toLowerCase();

  // 1. CAMS / KFintech / Kuvera Consolidated MF Capital Gains
  if (
    corpus.includes('cams') ||
    corpus.includes('kfintech') ||
    corpus.includes('karvy') ||
    corpus.includes('kuvera') ||
    (corpus.includes('folio') && corpus.includes('scheme') && (corpus.includes('redemption') || corpus.includes('capital gain') || corpus.includes('grandfather') || corpus.includes('31-jan-2018') || corpus.includes('fmv')))
  ) {
    return 'cams-kfintech';
  }

  // 2. Groww Reports
  if (
    corpus.includes('groww') ||
    (corpus.includes('stock name') && corpus.includes('realised p&l')) ||
    (sheetNamesLower.some((n) => n.includes('stocks') || n.includes('mutual fund')) &&
      corpus.includes('buy date') &&
      corpus.includes('sell date'))
  ) {
    return 'groww';
  }

  // 3. Explicit Zerodha Console / Coin by Zerodha (check before generic 'scrip name' fallback)
  if (
    corpus.includes('zerodha') ||
    corpus.includes('coin by zerodha') ||
    corpus.includes('console')
  ) {
    return 'zerodha';
  }

  // 4. Upstox / AngelOne / ICICI Direct / Dhan / HDFC Sky / Kotak / Motilal Oswal / 5paisa / INDmoney
  if (
    corpus.includes('upstox') ||
    corpus.includes('angelone') ||
    corpus.includes('angel one') ||
    corpus.includes('icici direct') ||
    corpus.includes('icicidirect') ||
    corpus.includes('dhan') ||
    corpus.includes('indmoney') ||
    corpus.includes('hdfc sky') ||
    corpus.includes('hdfc securities') ||
    corpus.includes('kotak securities') ||
    corpus.includes('kotak neo') ||
    corpus.includes('motilal oswal') ||
    corpus.includes('5paisa') ||
    (corpus.includes('scrip name') && (corpus.includes('short term') || corpus.includes('long term') || corpus.includes('speculative') || corpus.includes('realized')))
  ) {
    return 'upstox-angel-icici';
  }

  // 5. Generic Zerodha sheet-name heuristic
  if (
    sheetNamesLower.some((n) => n === 'equity' || n === 'f&o' || n === 'dividends' || n === 'mutual funds') &&
    (corpus.includes('entry date') || corpus.includes('exit date') || corpus.includes('taxable profit') || corpus.includes('realized p&l'))
  ) {
    return 'zerodha';
  }

  return 'unknown';
}

function resolveMultiBrokerDisplayName(workbook: XLSXTypes.WorkBook, fileName: string): string {
  const sample = `${fileName} ${workbook.SheetNames.join(' ')}`.toLowerCase();
  if (sample.includes('dhan')) return 'Dhan Tax P&L';
  if (sample.includes('indmoney')) return 'INDmoney Capital Gains';
  if (sample.includes('hdfc')) return 'HDFC Securities / Sky Tax P&L';
  if (sample.includes('kotak')) return 'Kotak Securities / Neo Tax P&L';
  if (sample.includes('motilal')) return 'Motilal Oswal Tax P&L';
  if (sample.includes('5paisa')) return '5paisa Tax P&L';
  if (sample.includes('upstox')) return 'Upstox Tax P&L';
  if (sample.includes('angel')) return 'AngelOne Tax P&L';
  if (sample.includes('icici')) return 'ICICI Direct Tax P&L';
  return 'Upstox / AngelOne / ICICI Direct Tax P&L';
}

function buildBrokerPreview(params: {
  fileName: string;
  fileHash: string;
  detectedBroker: string;
  containsMutualFunds: boolean;
  stcg111A: number;
  ltcg112A: number;
  otherLtcg112: number;
  debtMfStcg: number;
  stcl: number;
  ltcl: number;
  intradayNetPnl: number;
  fnoGrossPnl: number;
  fnoCharges: number;
  fnoAbsoluteTurnover: number;
  grossDividends: number;
  dividendTds: number;
  qStcg111A: FivePeriodTuple;
  qLtcg112A: FivePeriodTuple;
  qOtherCg: FivePeriodTuple;
  qDividends: FivePeriodTuple;
  parsedTradeCount?: number;
  skippedRowsCount?: number;
  caNotes?: string[];
  schedule112APatch?: Schedule112APatch;
  meta?: ParsedImportPreview['meta'];
  notes: string[];
}): ParsedImportPreview {
  const rows: ExtractedFieldRow[] = [];

  if (params.stcg111A > 0) {
    rows.push({
      id: 'ub-stcg-111a',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Listed Equity & Equity MF STCG (20%)',
      sectionTag: 'SEC 196 (111A)',
      targetField: 'capitalGains.stcg111A',
      amount: Math.round(params.stcg111A),
      selected: true,
      meta: `${params.detectedBroker} · Quarterly dates captured`,
    });
  }
  if (params.ltcg112A > 0) {
    rows.push({
      id: 'ub-ltcg-112a',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Listed Equity & Equity MF LTCG (12.5%)',
      sectionTag: 'SEC 198 (112A)',
      targetField: 'capitalGains.ltcg112A',
      amount: Math.round(params.ltcg112A),
      selected: true,
      meta: '₹1.25L annual exemption & Jan 31, 2018 grandfathering respected',
    });
  }
  if (params.otherLtcg112 > 0) {
    rows.push({
      id: 'ub-other-ltcg-112',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Gold / Overseas FoF / Non-Equity LTCG (>24m @ 12.5%)',
      sectionTag: 'SEC 197 (112)',
      targetField: 'capitalGains.otherLtcg112',
      amount: Math.round(params.otherLtcg112),
      selected: true,
      meta: `${params.detectedBroker} · Non-Equity >24 months`,
    });
  }
  if (params.debtMfStcg > 0) {
    rows.push({
      id: 'ub-debt-50aa',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Specified Debt MF (Sec 50AA) & Non-Equity STCG (Slab)',
      sectionTag: 'SEC 76 (50AA)',
      targetField: 'capitalGains.debtAndOtherStcg',
      amount: Math.round(params.debtMfStcg),
      selected: true,
      meta: 'Taxed at normal slab rates',
    });
  }
  if (params.stcl > 0) {
    rows.push({
      id: 'ub-stcl',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Realized Short-Term Capital Loss (STCL)',
      sectionTag: 'SEC 110 (70)',
      targetField: 'capitalGains.stcl',
      amount: Math.round(params.stcl),
      selected: true,
      meta: 'Offsets STCG first, then LTCG',
    });
  }
  if (params.ltcl > 0) {
    rows.push({
      id: 'ub-ltcl',
      source: 'universal-broker',
      category: 'Capital Gains',
      label: 'Realized Long-Term Capital Loss (LTCL)',
      sectionTag: 'SEC 110 (70)',
      targetField: 'capitalGains.ltcl',
      amount: Math.round(params.ltcl),
      selected: true,
      meta: 'Offsets LTCG only',
    });
  }
  if (params.intradayNetPnl !== 0) {
    rows.push({
      id: 'ub-intraday',
      source: 'universal-broker',
      category: 'Business & F&O',
      label: 'Intraday Equity Net P&L (Speculative)',
      sectionTag: 'SPECULATIVE · ITR-3',
      targetField: 'business.intradayNetPnl',
      amount: Math.round(params.intradayNetPnl),
      selected: true,
    });
  }
  if (params.fnoGrossPnl !== 0) {
    rows.push({
      id: 'ub-fno-pnl',
      source: 'universal-broker',
      category: 'Business & F&O',
      label: 'F&O Gross Realized P&L (Non-Speculative)',
      sectionTag: 'NON-SPECULATIVE · ITR-3',
      targetField: 'business.fnoNetPnl',
      amount: Math.round(params.fnoGrossPnl),
      selected: true,
    });
  }
  if (params.fnoCharges > 0) {
    rows.push({
      id: 'ub-fno-charges',
      source: 'universal-broker',
      category: 'Business & F&O',
      label: 'Trading Charges & Expenses (Brokerage/STT/Stamp/SEBI)',
      sectionTag: 'SEC 34 (37(1))',
      targetField: 'business.fnoExpenses',
      amount: Math.round(params.fnoCharges),
      selected: true,
    });
  }
  if (params.fnoAbsoluteTurnover > 0) {
    rows.push({
      id: 'ub-fno-turnover',
      source: 'universal-broker',
      category: 'Business & F&O',
      label: 'F&O Absolute Turnover (Sec 44AB Metric)',
      sectionTag: 'SEC 63 (44AB)',
      targetField: 'business.fnoAbsoluteTurnover',
      amount: Math.round(params.fnoAbsoluteTurnover),
      selected: true,
    });
  }
  if (params.grossDividends > 0) {
    rows.push({
      id: 'ub-dividends',
      source: 'universal-broker',
      category: 'Other Sources',
      label: 'Equity & Mutual Fund Dividends',
      sectionTag: 'SEC 92 (56)',
      targetField: 'otherSources.dividends',
      amount: Math.round(params.grossDividends),
      selected: true,
    });
  }
  if (params.dividendTds > 0) {
    rows.push({
      id: 'ub-div-tds',
      source: 'universal-broker',
      category: 'Taxes Paid',
      label: 'Dividend TDS Deducted',
      sectionTag: 'SEC 194',
      targetField: 'taxesPaid.tdsOther',
      amount: Math.round(params.dividendTds),
      selected: true,
    });
  }

  let auditWarning: string | null = null;
  const fnoNet = params.fnoGrossPnl - params.fnoCharges;
  if (params.fnoAbsoluteTurnover > 10_00_00_000) {
    auditWarning =
      'SEC 44AB TAX AUDIT MANDATORY: Digital F&O Absolute Turnover exceeds ₹10 Crore.';
  } else if (params.fnoAbsoluteTurnover > 0 && fnoNet < 0) {
    auditWarning =
      'SEC 44AB SCRUTINY NOTICE: F&O net loss declared. Maintain books & verify if Sec 44AB(e) audit applies.';
  }

  const autoCaNotes: string[] = [...(params.caNotes ?? [])];
  if (params.parsedTradeCount !== undefined && params.parsedTradeCount > 0) {
    autoCaNotes.unshift(
      `${params.detectedBroker}: parsed ${params.parsedTradeCount} trade/redemption row(s)${params.skippedRowsCount ? `, skipped ${params.skippedRowsCount} blank/zero row(s)` : ''}.`,
    );
  }
  if (params.stcl > 0 || params.ltcl > 0) {
    autoCaNotes.push(
      `Separated realized capital losses: STCL ₹${Math.round(params.stcl).toLocaleString('en-IN')}, LTCL ₹${Math.round(params.ltcl).toLocaleString('en-IN')}.`,
    );
  }
  if (auditWarning) {
    autoCaNotes.push(auditWarning);
  }

  return {
    source: 'universal-broker',
    fileName: params.fileName,
    sourceTitle: `${params.detectedBroker} Statement`,
    detectedBroker: params.detectedBroker,
    fileHash: params.fileHash,
    containsMutualFunds: params.containsMutualFunds,
    parsedTradeCount: params.parsedTradeCount,
    skippedRowsCount: params.skippedRowsCount,
    caNotes: autoCaNotes.length > 0 ? autoCaNotes : undefined,
    rows,
    quarterlyMatrixPatch: {
      stcg111A: params.qStcg111A,
      ltcg112A: params.qLtcg112A,
      otherCg: params.qOtherCg,
      dividends: params.qDividends,
    },
    schedule112APatch: params.schedule112APatch,
    fnoAbsoluteTurnover: params.fnoAbsoluteTurnover,
    auditWarning,
    summaryNotes: params.notes,
    meta: params.meta,
    recommendedJumpTab: 'capital-gains',
  };
}

function parseCamsOrKfintechWorkbook(
  workbook: XLSXTypes.WorkBook,
  fileName: string,
  fileHash: string,
): ParsedImportPreview {
  let stcg111A = 0;
  let ltcg112A = 0;
  let otherLtcg112 = 0;
  let debtMfStcg = 0;
  let stcl = 0;
  let ltcl = 0;
  let grandfatheredCount = 0;
  let parsedTradeCount = 0;
  let skippedRowsCount = 0;
  let ltcg112ASaleValue = 0;
  let ltcg112ACostValue = 0;
  let ltcg112AFmvValue = 0;
  const ltcg112ASchemes = new Set<string>();
  const ltcg112AIsins = new Set<string>();

  const qStcg111A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qLtcg112A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qOtherCg: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDividends: FivePeriodTuple = [0, 0, 0, 0, 0];

  const isKuvera = fileName.toLowerCase().includes('kuvera');
  const isKfintech =
    fileName.toLowerCase().includes('kfin') ||
    workbook.SheetNames.some((s) => s.toLowerCase().includes('kfin'));
  const brokerLabel = isKuvera
    ? 'Kuvera MF Capital Gains'
    : isKfintech
      ? 'KFintech Consolidated MF CG'
      : 'CAMS / KFintech Consolidated MF CG';

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToMatrix(sheet);
    const headerIdx = findHeaderRow(matrix, [
      'scheme',
      'folio',
      'redemption',
      'sell',
      'purchase',
      'buy',
      'gain',
      'stcg',
      'ltcg',
      'profit',
    ]);
    if (headerIdx < 0) continue;

    const header = matrix[headerIdx];
    const schemeCol = findCol(header, [/scheme/i, /fund\s*name/i, /security/i, /name/i]);
    const isinCol = findCol(header, [/\bisin\b/i]);
    const categoryCol = findCol(header, [/asset\s*class/i, /category/i, /scheme\s*type/i, /type/i]);
    const buyDateCol = findCol(header, [/purchase\s*date/i, /buy\s*date/i, /acq.*date/i]);
    const sellDateCol = findCol(header, [/redemption\s*date/i, /sell\s*date/i, /sale\s*date/i, /exit\s*date/i]);
    const saleValCol = findCol(header, [/sale\s*value/i, /redemption\s*amount/i, /sell\s*value/i, /proceeds/i]);
    const costValCol = findCol(header, [
      /purchase\s*cost/i,
      /purchase\s*value/i,
      /purchase\s*amount/i,
      /cost\s*of\s*acq/i,
      /buy\s*value/i,
      /cost/i,
    ]);
    const fmvCol = findCol(header, [/fmv/i, /31[-\s]*jan/i, /grandfath/i]);
    const stcgCol = findCol(header, [/short\s*term/i, /\bstcg\b/i]);
    const ltcgCol = findCol(header, [/long\s*term/i, /\bltcg\b/i]);
    const gainCol = findCol(header, [
      /net\s*gain/i,
      /capital\s*gain/i,
      /taxable\s*gain/i,
      /gain\/?loss/i,
      /profit/i,
      /\bgain\b/i,
    ]);

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      const schemeName = String(schemeCol >= 0 ? row[schemeCol] : row[0] ?? '').trim();
      const lowerScheme = schemeName.toLowerCase();
      if (!schemeName || lowerScheme.startsWith('total') || lowerScheme.startsWith('grand total')) {
        continue;
      }

      const categoryHint = categoryCol >= 0 ? String(row[categoryCol] ?? '') : '';
      const buyIso = buyDateCol >= 0 ? normalizeExcelDate(row[buyDateCol]) : null;
      const sellIso = sellDateCol >= 0 ? normalizeExcelDate(row[sellDateCol]) : null;
      const saleVal = saleValCol >= 0 ? toNumber(row[saleValCol]) : 0;
      const purchaseCost = costValCol >= 0 ? toNumber(row[costValCol]) : 0;
      const fmvJan31 = fmvCol >= 0 ? toNumber(row[fmvCol]) : 0;

      const explicitStcg = stcgCol >= 0 ? toNumber(row[stcgCol]) : 0;
      const explicitLtcg = ltcgCol >= 0 ? toNumber(row[ltcgCol]) : 0;
      const genericGain = gainCol >= 0 ? toNumber(row[gainCol]) : saleVal - purchaseCost;

      const rawGain =
        explicitStcg !== 0 || explicitLtcg !== 0
          ? explicitStcg + explicitLtcg
          : genericGain;
      if (rawGain === 0) {
        skippedRowsCount += 1;
        continue;
      }
      parsedTradeCount += 1;

      const bucket = classifyMutualFundScheme({
        schemeName,
        categoryHint: `${categoryHint} ${explicitLtcg !== 0 ? 'long term' : explicitStcg !== 0 ? 'short term' : ''}`,
        buyIso,
        sellIso,
      });

      let gain = Math.round(rawGain);
      if (bucket === 'equity-ltcg' && buyIso && buyIso < '2018-02-01' && fmvJan31 > 0 && saleVal > 0) {
        gain = computeGrandfatheredEquityLtcg({
          buyIso,
          saleValue: saleVal,
          purchaseCost,
          fmvJan31_2018: fmvJan31,
          reportedGain: rawGain,
        });
        grandfatheredCount += 1;
      }

      if (bucket === 'equity-stcg') {
        if (gain >= 0) {
          stcg111A += gain;
          addAmountToDateBucket(qStcg111A, sellIso, gain);
        } else {
          stcl += Math.abs(gain);
        }
      } else if (bucket === 'equity-ltcg') {
        if (gain >= 0) {
          ltcg112A += gain;
          addAmountToDateBucket(qLtcg112A, sellIso, gain);
          if (schemeName) ltcg112ASchemes.add(schemeName);
          if (isinCol >= 0) {
            const rawIsin = String(row[isinCol] ?? '').trim().toUpperCase();
            if (/^[A-Z]{2}[A-Z0-9]{10}$/.test(rawIsin)) ltcg112AIsins.add(rawIsin);
          }
          if (saleVal > 0) ltcg112ASaleValue += saleVal;
          if (purchaseCost > 0) ltcg112ACostValue += purchaseCost;
          if (fmvJan31 > 0) ltcg112AFmvValue += fmvJan31;
        } else {
          ltcl += Math.abs(gain);
        }
      } else if (bucket === 'other-non-equity-ltcg') {
        if (gain >= 0) {
          otherLtcg112 += gain;
          addAmountToDateBucket(qOtherCg, sellIso, gain);
        } else {
          ltcl += Math.abs(gain);
        }
      } else {
        // debt-50aa or other-non-equity-stcg -> Normal Slab
        if (gain >= 0) {
          debtMfStcg += gain;
          addAmountToDateBucket(qOtherCg, sellIso, gain);
        } else {
          stcl += Math.abs(gain);
        }
      }
    }
  }

  const notes = [
    `Auto-detected ${brokerLabel} statement locally.`,
    'Schemes auto-classified into Equity (111A/112A), Specified Debt MF (Sec 50AA Slab), and Gold/Overseas FoFs (>24m @ 12.5%).',
  ];
  if (grandfatheredCount > 0) {
    notes.push(
      `Applied Jan 31, 2018 FMV Grandfathering on ${grandfatheredCount} pre-2018 equity mutual fund redemption(s).`,
    );
  }

  const schedule112APatch: Schedule112APatch | undefined =
    ltcg112A > 0
      ? {
          isinCode: ltcg112AIsins.size === 1 ? Array.from(ltcg112AIsins)[0] : undefined,
          shareName:
            ltcg112ASchemes.size === 1
              ? Array.from(ltcg112ASchemes)[0]
              : 'CONSOLIDATED EQUITY LTCG',
          totalSaleValue: ltcg112ASaleValue > 0 ? Math.round(ltcg112ASaleValue) : undefined,
          totalCostValue: ltcg112ACostValue > 0 ? Math.round(ltcg112ACostValue) : undefined,
          fmv31Jan2018: ltcg112AFmvValue > 0 ? Math.round(ltcg112AFmvValue) : undefined,
        }
      : undefined;

  return buildBrokerPreview({
    fileName,
    fileHash,
    detectedBroker: brokerLabel,
    containsMutualFunds: true,
    stcg111A,
    ltcg112A,
    otherLtcg112,
    debtMfStcg,
    stcl,
    ltcl,
    intradayNetPnl: 0,
    fnoGrossPnl: 0,
    fnoCharges: 0,
    fnoAbsoluteTurnover: 0,
    grossDividends: 0,
    dividendTds: 0,
    qStcg111A,
    qLtcg112A,
    qOtherCg,
    qDividends,
    parsedTradeCount,
    skippedRowsCount,
    schedule112APatch,
    caNotes:
      grandfatheredCount > 0
        ? [`Jan 31, 2018 FMV grandfathering applied to ${grandfatheredCount} pre-2018 equity MF redemption(s).`]
        : undefined,
    notes,
  });
}

function parseGrowwOrMultiBrokerWorkbook(
  workbook: XLSXTypes.WorkBook,
  brokerId: 'groww' | 'upstox-angel-icici',
  fileName: string,
  fileHash: string,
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
  let containsMutualFunds = false;
  let parsedTradeCount = 0;
  let skippedRowsCount = 0;
  let ltcg112ASaleValue = 0;
  let ltcg112ACostValue = 0;
  let ltcg112AFmvValue = 0;
  const ltcg112AScrips = new Set<string>();
  const ltcg112AIsins = new Set<string>();

  const qStcg111A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qLtcg112A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qOtherCg: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDividends: FivePeriodTuple = [0, 0, 0, 0, 0];

  const brokerLabel =
    brokerId === 'groww'
      ? 'Groww Tax P&L / Capital Gains'
      : resolveMultiBrokerDisplayName(workbook, fileName);

  let chargesTableRead = false;
  const seenChargeKeys = new Set<string>();

  const normalizeChargeKey = (label: string): string | null => {
    const l = label.toLowerCase().trim();
    if (l.startsWith('total charges') || l.startsWith('total')) return null;
    if (/brokerage/.test(l)) return 'brokerage';
    if (/\bstt\b|securities\s*transaction\s*tax/.test(l)) return 'stt';
    if (/exchange/.test(l)) return 'exchange';
    if (/clearing/.test(l)) return 'clearing';
    if (/stamp/.test(l)) return 'stamp';
    if (/sebi/.test(l)) return 'sebi';
    if (/\bgst\b|igst|cgst|sgst/.test(l)) return 'gst';
    if (/ipft/.test(l)) return 'ipft';
    return null;
  };

  for (const sheetName of workbook.SheetNames) {
    const lowerSheet = sheetName.toLowerCase();
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToMatrix(sheet);
    if (matrix.length === 0) continue;

    const isFnoSheet = /f&o|fno|future|option|derivative/i.test(lowerSheet);
    const isMfSheet = /mutual|mf|scheme/i.test(lowerSheet);
    const isDivSheet = /dividend/i.test(lowerSheet);
    const isChargesOnlySheet = /\b(charge|expense|summary|ledger)\b/i.test(lowerSheet) && !isMfSheet && !isDivSheet;
    if (isMfSheet) containsMutualFunds = true;

    // Charges rows scan — restrict to F&O or dedicated charges sheets & deduplicate by normalized charge label
    if ((isFnoSheet || isChargesOnlySheet) && !chargesTableRead) {
      let sheetCharges = 0;
      for (const row of matrix) {
        const lbl = String(row[0] ?? row[1] ?? '').toLowerCase().trim();
        const key = normalizeChargeKey(lbl);
        if (key && !seenChargeKeys.has(key)) {
          const val = row.slice(1).map(toNumber).find((n) => n !== 0) ?? 0;
          if (val !== 0) {
            seenChargeKeys.add(key);
            sheetCharges += Math.abs(Math.round(val));
          }
        }
      }
      if (sheetCharges > 0) {
        fnoCharges += sheetCharges;
        chargesTableRead = true;
      }
    }

    const headerIdx = findHeaderRow(matrix, [
      'stock',
      'scrip',
      'symbol',
      'scheme',
      'contract',
      'p&l',
      'profit',
      'gain',
      'buy',
      'sell',
      'short term',
      'long term',
      'dividend',
    ]);
    if (headerIdx < 0) continue;
    const header = matrix[headerIdx];

    if (isDivSheet) {
      const symbolCol = findCol(header, [/symbol/i, /scrip/i, /stock/i, /company/i]);
      const dateCol = findCol(header, [/date/i]);
      const grossAmtCol = findCol(header, [/gross\s*dividend/i, /dividend\s*amount/i, /^amount$/i]);
      const netAmtCol = findCol(header, [/net\s*dividend/i]);
      const tdsCol = findCol(header, [/tds/i, /tax\s*deducted/i]);
      for (let r = headerIdx + 1; r < matrix.length; r++) {
        const row = matrix[r];
        const first = String((symbolCol >= 0 ? row[symbolCol] : row[0]) ?? '').toLowerCase().trim();
        if (!first || first.startsWith('total') || first.startsWith('grand total')) continue;
        const gross = grossAmtCol >= 0 ? Math.round(toNumber(row[grossAmtCol])) : 0;
        const net = netAmtCol >= 0 ? Math.round(toNumber(row[netAmtCol])) : 0;
        const tds = tdsCol >= 0 ? Math.round(toNumber(row[tdsCol])) : 0;
        const effectiveGross = gross > 0 ? gross : net > 0 ? net + Math.max(0, tds) : 0;
        if (effectiveGross > 0) {
          grossDividends += effectiveGross;
          addAmountToDateBucket(qDividends, dateCol >= 0 ? normalizeExcelDate(row[dateCol]) : null, effectiveGross);
        }
        if (tds > 0) dividendTds += tds;
      }
      continue;
    }

    const nameCol = findCol(header, [/scheme/i, /stock\s*name/i, /scrip/i, /symbol/i, /contract/i, /security/i]);
    const isinCol = findCol(header, [/\bisin\b/i]);
    const segCol = findCol(header, [/segment/i, /category/i, /asset\s*type/i, /type/i, /term/i]);
    const buyDateCol = findCol(header, [/buy\s*date/i, /entry\s*date/i, /purchase\s*date/i]);
    const sellDateCol = findCol(header, [/sell\s*date/i, /exit\s*date/i, /redemption\s*date/i, /trade\s*date/i]);
    const holdingDaysCol = findCol(header, [/holding\s*(?:period|days)/i, /days/i]);
    const buyValCol = findCol(header, [/buy\s*value/i, /purchase\s*value/i, /purchase\s*cost/i, /cost\s*of\s*acq/i]);
    const sellValCol = findCol(header, [/sell\s*value/i, /sale\s*value/i, /redemption\s*amount/i, /proceeds/i]);
    const fmvCol = findCol(header, [/fmv/i, /31[-\s]*jan/i, /grandfath/i]);
    const stcgCol = findCol(header, [/short\s*term/i, /\bstcg\b/i]);
    const ltcgCol = findCol(header, [/long\s*term/i, /\bltcg\b/i]);
    const intradayCol = findCol(header, [/intraday/i, /speculative/i]);
    const pnlCol = findCol(header, [/reali[sz]ed\s*p&?l/i, /net\s*p&?l/i, /taxable\s*profit/i, /net\s*gain/i, /profit/i, /p&l/i, /gain/i]);
    const chargesCol = findCol(header, [/charges/i, /brokerage/i]);

    for (let r = headerIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      const name = String(nameCol >= 0 ? row[nameCol] : row[0] ?? '').trim();
      const lowerName = name.toLowerCase();
      if (!name || lowerName.startsWith('total') || lowerName.startsWith('grand total')) continue;
      if (lowerName.includes('charges breakdown')) break;

      const segStr = segCol >= 0 ? String(row[segCol] ?? '').toLowerCase() : '';
      const buyIso = buyDateCol >= 0 ? normalizeExcelDate(row[buyDateCol]) : null;
      const sellIso = sellDateCol >= 0 ? normalizeExcelDate(row[sellDateCol]) : null;

      const buyVal = buyValCol >= 0 ? toNumber(row[buyValCol]) : 0;
      const sellVal = sellValCol >= 0 ? toNumber(row[sellValCol]) : 0;
      const fmvVal = fmvCol >= 0 ? toNumber(row[fmvCol]) : 0;
      const rawIsin = isinCol >= 0 ? String(row[isinCol] ?? '').trim().toUpperCase() : '';
      const explicitHoldingDays =
        holdingDaysCol >= 0
          ? Math.round(toNumber(String(row[holdingDaysCol] ?? '').replace(/[^\d.-]/g, '')))
          : 0;
      const computedHoldingDays =
        explicitHoldingDays > 0
          ? explicitHoldingDays
          : buyIso && sellIso
            ? Math.round((Date.parse(sellIso) - Date.parse(buyIso)) / (1000 * 60 * 60 * 24))
            : 0;

      const recordLtcg112AMeta = () => {
        if (name) ltcg112AScrips.add(name);
        if (/^[A-Z]{2}[A-Z0-9]{10}$/.test(rawIsin)) ltcg112AIsins.add(rawIsin);
        if (sellVal > 0) ltcg112ASaleValue += sellVal;
        if (buyVal > 0) ltcg112ACostValue += buyVal;
        if (fmvVal > 0) ltcg112AFmvValue += fmvVal;
      };

      if (isFnoSheet || segStr.includes('f&o') || segStr.includes('fno') || segStr.includes('future') || segStr.includes('option')) {
        const pnl =
          pnlCol >= 0
            ? Math.round(toNumber(row[pnlCol]))
            : buyValCol >= 0 && sellValCol >= 0
              ? Math.round(sellVal - buyVal)
              : 0;
        const ch = chargesCol >= 0 ? Math.abs(Math.round(toNumber(row[chargesCol]))) : 0;
        if (pnl !== 0) {
          fnoGrossPnl += pnl;
          fnoAbsoluteTurnover += Math.abs(pnl);
          parsedTradeCount += 1;
        } else {
          skippedRowsCount += 1;
        }
        if (ch > 0 && !chargesTableRead) fnoCharges += ch;
        continue;
      }

      // Check split columns (Upstox / AngelOne / ICICI Direct often have separate Intraday / STCG / LTCG columns)
      const intraVal = intradayCol >= 0 ? Math.round(toNumber(row[intradayCol])) : 0;
      const stVal = stcgCol >= 0 ? Math.round(toNumber(row[stcgCol])) : 0;
      const ltVal = ltcgCol >= 0 ? Math.round(toNumber(row[ltcgCol])) : 0;

      if (intraVal !== 0) intradayNetPnl += intraVal;
      if (stVal !== 0 || ltVal !== 0) {
        if (isMfSheet || segStr.includes('mutual') || segStr.includes('mf')) {
          containsMutualFunds = true;
          const bucket = classifyMutualFundScheme({
            schemeName: name,
            categoryHint: `${segStr} ${ltVal !== 0 ? 'long term' : 'short term'}`,
            buyIso,
            sellIso,
          });
          const g = stVal + ltVal;
          if (bucket === 'debt-50aa' || bucket === 'other-non-equity-stcg') {
            if (g > 0) {
              debtMfStcg += g;
              addAmountToDateBucket(qOtherCg, sellIso, g);
            } else stcl += Math.abs(g);
          } else if (bucket === 'other-non-equity-ltcg') {
            if (g > 0) {
              otherLtcg112 += g;
              addAmountToDateBucket(qOtherCg, sellIso, g);
            } else ltcl += Math.abs(g);
          } else if (bucket === 'equity-ltcg') {
            if (g > 0) {
              ltcg112A += g;
              addAmountToDateBucket(qLtcg112A, sellIso, g);
              recordLtcg112AMeta();
            } else ltcl += Math.abs(g);
          } else {
            if (g > 0) {
              stcg111A += g;
              addAmountToDateBucket(qStcg111A, sellIso, g);
            } else stcl += Math.abs(g);
          }
        } else {
          if (stVal > 0) {
            stcg111A += stVal;
            addAmountToDateBucket(qStcg111A, sellIso, stVal);
          } else if (stVal < 0) {
            stcl += Math.abs(stVal);
          }
          if (ltVal > 0) {
            ltcg112A += ltVal;
            addAmountToDateBucket(qLtcg112A, sellIso, ltVal);
            recordLtcg112AMeta();
          } else if (ltVal < 0) {
            ltcl += Math.abs(ltVal);
          }
        }
        continue;
      }

      // Single P&L column mode (Groww Stocks / MF sheets) — fall back to Sell Value - Buy Value when no single P&L column
      const rawPnl =
        pnlCol >= 0
          ? Math.round(toNumber(row[pnlCol]))
          : buyValCol >= 0 && sellValCol >= 0
            ? Math.round(sellVal - buyVal)
            : 0;
      const pnl = rawPnl !== 0 ? rawPnl : buyValCol >= 0 && sellValCol >= 0 && (sellVal > 0 || buyVal > 0) ? Math.round(sellVal - buyVal) : 0;
      if (pnl === 0) {
        skippedRowsCount += 1;
        continue;
      }
      parsedTradeCount += 1;

      const isGoldOrOverseas = /\b(gold|silver|commodity|overseas|international|global|nasdaq|s&p\s*500|us\s+equity|fof|fund\s+of\s+funds)\b/i.test(
        `${name} ${segStr}`,
      );

      if (segStr.includes('intraday') || segStr.includes('speculative') || (buyIso && sellIso && buyIso === sellIso && !isMfSheet)) {
        intradayNetPnl += pnl;
      } else if (isMfSheet || segStr.includes('mutual') || segStr.includes('mf') || segStr.includes('debt') || isGoldOrOverseas) {
        containsMutualFunds = true;
        const holdingHint =
          !buyIso && computedHoldingDays > 0
            ? isGoldOrOverseas
              ? computedHoldingDays > 730
                ? 'long term'
                : 'short term'
              : computedHoldingDays > 365
                ? 'long term'
                : 'short term'
            : '';
        const bucket = classifyMutualFundScheme({
          schemeName: name,
          categoryHint: `${segStr} ${holdingHint}`.trim(),
          buyIso,
          sellIso,
        });
        if (bucket === 'debt-50aa' || bucket === 'other-non-equity-stcg') {
          if (pnl > 0) {
            debtMfStcg += pnl;
            addAmountToDateBucket(qOtherCg, sellIso, pnl);
          } else stcl += Math.abs(pnl);
        } else if (bucket === 'other-non-equity-ltcg') {
          if (pnl > 0) {
            otherLtcg112 += pnl;
            addAmountToDateBucket(qOtherCg, sellIso, pnl);
          } else ltcl += Math.abs(pnl);
        } else if (bucket === 'equity-ltcg') {
          if (pnl > 0) {
            ltcg112A += pnl;
            addAmountToDateBucket(qLtcg112A, sellIso, pnl);
            recordLtcg112AMeta();
          } else ltcl += Math.abs(pnl);
        } else {
          if (pnl > 0) {
            stcg111A += pnl;
            addAmountToDateBucket(qStcg111A, sellIso, pnl);
          } else stcl += Math.abs(pnl);
        }
      } else {
        // Listed equity — respect explicit segment, holding days column, or buy/sell date diff (>365 equity)
        let isLong = segStr.includes('long') || segStr.includes('ltcg');
        if (!isLong && computedHoldingDays > 0) {
          isLong = computedHoldingDays > 365;
        }
        if (isLong) {
          if (pnl > 0) {
            ltcg112A += pnl;
            addAmountToDateBucket(qLtcg112A, sellIso, pnl);
            recordLtcg112AMeta();
          } else ltcl += Math.abs(pnl);
        } else {
          if (pnl > 0) {
            stcg111A += pnl;
            addAmountToDateBucket(qStcg111A, sellIso, pnl);
          } else stcl += Math.abs(pnl);
        }
      }
    }
  }

  const schedule112APatch: Schedule112APatch | undefined =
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

  return buildBrokerPreview({
    fileName,
    fileHash,
    detectedBroker: brokerLabel,
    containsMutualFunds,
    stcg111A,
    ltcg112A,
    otherLtcg112,
    debtMfStcg,
    stcl,
    ltcl,
    intradayNetPnl,
    fnoGrossPnl,
    fnoCharges,
    fnoAbsoluteTurnover,
    grossDividends,
    dividendTds,
    qStcg111A,
    qLtcg112A,
    qOtherCg,
    qDividends,
    parsedTradeCount,
    skippedRowsCount,
    schedule112APatch,
    notes: [
      `Auto-detected ${brokerLabel} format across ${workbook.SheetNames.length} sheet(s) (${parsedTradeCount} trade row(s)).`,
      'Realized Equity, Mutual Fund, Intraday, F&O P&L, and 5-period Advance Tax dates routed automatically.',
    ],
  });
}

/**
 * Main Universal Broker & Mutual Fund Auto-Sniffer entry point for .xlsx and .csv buffers.
 */
export async function parseUniversalBrokerBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<UniversalBrokerParseOutcome> {
  try {
    const fileHash = await sha256Hex(buffer);
    const XLSX = await loadXlsx();
    const wb = XLSX.read(buffer, { type: 'array' });
    if (!wb.SheetNames.length) {
      return { status: 'error', message: 'Workbook contains no readable sheets.' };
    }

    const brokerId = detectBrokerSignature(wb, fileName);

    if (brokerId === 'zerodha') {
      const { parseZerodhaWorkbook } = await import('./zerodhaParser');
      const zPreview = parseZerodhaWorkbook(wb, fileName);
      const hasMf = wb.SheetNames.some((s) => /mutual|mf/i.test(s));
      zPreview.detectedBroker = 'Zerodha Console';
      zPreview.fileHash = fileHash;
      zPreview.containsMutualFunds = hasMf;
      return { status: 'ok', brokerId: 'zerodha', preview: zPreview };
    }

    if (brokerId === 'cams-kfintech') {
      const preview = parseCamsOrKfintechWorkbook(wb, fileName, fileHash);
      if (preview.rows.length > 0) {
        return { status: 'ok', brokerId: 'cams-kfintech', preview };
      }
    }

    if (brokerId === 'groww' || brokerId === 'upstox-angel-icici') {
      const preview = parseGrowwOrMultiBrokerWorkbook(wb, brokerId, fileName, fileHash);
      if (preview.rows.length > 0) {
        return { status: 'ok', brokerId, preview };
      }
    }

    // Check raw Buy/Sell tradebooks with FIFO matching across sheets before falling back to Custom Mapper
    for (const sheetName of wb.SheetNames) {
      const sheetMatrix = sheetToMatrix(wb.Sheets[sheetName]).filter((row) =>
        row.some((c) => String(c ?? '').trim() !== ''),
      );
      if (sheetMatrix.length < 2) continue;
      const candidateHeaderIdx = findBestTradeHeaderRow(sheetMatrix);
      const fifoPreview = matchRawTradebookFifo(sheetMatrix, candidateHeaderIdx, fileName, fileHash);
      if (fifoPreview) {
        return { status: 'ok', brokerId: 'upstox-angel-icici', preview: fifoPreview };
      }
    }

    // Fallback: Universal 30-Second Custom Column Mapper
    const firstSheetName = wb.SheetNames[0];
    const matrix = sheetToMatrix(wb.Sheets[firstSheetName]).filter((row) =>
      row.some((c) => String(c ?? '').trim() !== ''),
    );
    if (matrix.length < 2) {
      return {
        status: 'error',
        message: 'File has fewer than 2 non-empty rows and cannot be mapped.',
      };
    }

    // Scan up to 30 rows and pick the row with the highest count of recognized trading/P&L keywords
    const headerRowIdx = findBestTradeHeaderRow(matrix);
    const headers = matrix[headerRowIdx].map((c, idx) => String(c ?? '').trim() || `Column ${idx + 1}`);
    const headerSignature = computeHeaderSignature(headers);
    const dataRows = matrix.slice(headerRowIdx + 1);
    const sampleRows = dataRows
      .slice(0, 5)
      .map((r) => headers.map((_, idx) => String(r[idx] ?? '').trim()));

    const unrecognized: UnrecognizedSheetData = {
      fileName,
      fileHash,
      sheetName: firstSheetName,
      headers,
      headerSignature,
      sampleRows,
      matrix: dataRows,
    };

    // Check Self-Learning Parser Registry before falling back to Custom Mapper
    if (headerSignature) {
      const learnedCandidate = loadLearnedParsers().sheets[headerSignature];
      const learnedSheet = learnedCandidate && isParserRuleActive(learnedCandidate) ? learnedCandidate : undefined;
      if (learnedSheet) {
        const findHeaderIdxByName = (name?: string) => {
          if (!name) return -1;
          const target = name.trim().toLowerCase();
          return headers.findIndex((h) => h.trim().toLowerCase() === target);
        };
        const pnlIdx = findHeaderIdxByName(learnedSheet.pnlCol);
        const assetIdx = findHeaderIdxByName(learnedSheet.assetCol);
        const dateIdx =
          findHeaderIdxByName(learnedSheet.sellDateCol) >= 0
            ? findHeaderIdxByName(learnedSheet.sellDateCol)
            : findHeaderIdxByName(learnedSheet.buyDateCol);
        if (pnlIdx >= 0) {
          const autoPreview = applyCustomColumnMapping(unrecognized, {
            assetTypeCol: assetIdx,
            defaultAssetType: 'equity-stcg',
            dateOrBucketCol: dateIdx,
            netGainLossCol: pnlIdx,
            quarterCol: -1,
          });
          autoPreview.caNotes = Array.from(
            new Set([
              ...(autoPreview.caNotes ?? []),
              'Auto-matched using learned broker column signature',
            ]),
          );
          autoPreview.detectedBroker = 'Learned Broker Statement';
          autoPreview.sourceTitle = 'Learned Broker Statement';
          autoPreview.meta = { headerSignature, rawHeaders: headers };
          return { status: 'ok', brokerId: 'upstox-angel-icici', preview: autoPreview };
        }
      }
    }

    return {
      status: 'needs-mapping',
      unrecognized,
    };
  } catch {
    return {
      status: 'error',
      message: 'Unable to read statement locally. Ensure it is a valid .xlsx, .xls, or .csv file.',
    };
  }
}

/**
 * Converts user-selected 4-dropdown Custom Column Mapper settings into a verified ParsedImportPreview.
 */
export function applyCustomColumnMapping(
  unrecognized: UnrecognizedSheetData,
  mapping: CustomColumnMapping,
): ParsedImportPreview {
  let stcg111A = 0;
  let ltcg112A = 0;
  let otherLtcg112 = 0;
  let debtMfStcg = 0;
  let stcl = 0;
  let ltcl = 0;
  let intradayNetPnl = 0;
  let fnoGrossPnl = 0;
  let fnoAbsoluteTurnover = 0;

  const qStcg111A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qLtcg112A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qOtherCg: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDividends: FivePeriodTuple = [0, 0, 0, 0, 0];

  for (const row of unrecognized.matrix) {
    const first = String(row[0] ?? '').toLowerCase().trim();
    if (first.startsWith('total') || first.startsWith('grand total')) continue;

    const gain = Math.round(toNumber(row[mapping.netGainLossCol]));
    if (gain === 0) continue;

    const assetRaw =
      mapping.assetTypeCol >= 0 ? String(row[mapping.assetTypeCol] ?? '').toLowerCase() : '';
    const dateOrBucketRaw =
      mapping.dateOrBucketCol >= 0 ? row[mapping.dateOrBucketCol] : null;
    const quarterRaw = mapping.quarterCol >= 0 ? row[mapping.quarterCol] : dateOrBucketRaw;

    const bucketIdx = parseQuarterBucketIndex(quarterRaw);
    const isoDate = normalizeExcelDate(dateOrBucketRaw);
    const bucketText = String(dateOrBucketRaw ?? '').toLowerCase();

    const addBucket = (tuple: FivePeriodTuple, amt: number) => {
      if (amt <= 0) return;
      if (bucketIdx !== null) {
        tuple[bucketIdx] += amt;
      } else {
        addAmountToDateBucket(tuple, isoDate, amt);
      }
    };

    // Determine bucket from mapped Asset Type column + Holding Bucket hints, falling back to defaultAssetType
    let target = mapping.defaultAssetType;
    if (assetRaw || bucketText) {
      const comb = `${assetRaw} ${bucketText}`;
      if (comb.includes('intraday') || comb.includes('speculative')) target = 'intraday';
      else if (comb.includes('f&o') || comb.includes('fno') || comb.includes('future') || comb.includes('option')) target = 'fno';
      else if (comb.includes('debt') || comb.includes('50aa') || comb.includes('slab')) target = 'debt-50aa';
      else if ((comb.includes('gold') || comb.includes('overseas') || comb.includes('fof')) && (comb.includes('long') || comb.includes('ltcg'))) {
        target = 'gold-other-ltcg';
      } else if (comb.includes('long') || comb.includes('ltcg') || comb.includes('112a')) {
        target = 'equity-ltcg';
      } else if (comb.includes('short') || comb.includes('stcg') || comb.includes('111a')) {
        target = 'equity-stcg';
      }
    }

    if (target === 'intraday') {
      intradayNetPnl += gain;
    } else if (target === 'fno') {
      fnoGrossPnl += gain;
      fnoAbsoluteTurnover += Math.abs(gain);
    } else if (target === 'debt-50aa') {
      if (gain > 0) {
        debtMfStcg += gain;
        addBucket(qOtherCg, gain);
      } else stcl += Math.abs(gain);
    } else if (target === 'gold-other-ltcg') {
      if (gain > 0) {
        otherLtcg112 += gain;
        addBucket(qOtherCg, gain);
      } else ltcl += Math.abs(gain);
    } else if (target === 'equity-ltcg') {
      if (gain > 0) {
        ltcg112A += gain;
        addBucket(qLtcg112A, gain);
      } else ltcl += Math.abs(gain);
    } else {
      if (gain > 0) {
        stcg111A += gain;
        addBucket(qStcg111A, gain);
      } else stcl += Math.abs(gain);
    }
  }

  return buildBrokerPreview({
    fileName: unrecognized.fileName,
    fileHash: unrecognized.fileHash,
    detectedBroker: 'Custom Mapped Broker Statement',
    containsMutualFunds: mapping.defaultAssetType === 'debt-50aa' || mapping.defaultAssetType === 'gold-other-ltcg',
    stcg111A,
    ltcg112A,
    otherLtcg112,
    debtMfStcg,
    stcl,
    ltcl,
    intradayNetPnl,
    fnoGrossPnl,
    fnoCharges: 0,
    fnoAbsoluteTurnover,
    grossDividends: 0,
    dividendTds: 0,
    qStcg111A,
    qLtcg112A,
    qOtherCg,
    qDividends,
    meta: {
      headerSignature: unrecognized.headerSignature || computeHeaderSignature(unrecognized.headers),
      rawHeaders: unrecognized.headers,
    },
    notes: [
      `Mapped ${unrecognized.matrix.length} rows locally using Custom 4-Column Mapper.`,
      'Verify every extracted line below before applying to your profile.',
    ],
  });
}

/**
 * Pure per-symbol FIFO matcher for raw broker tradebooks containing
 * Symbol/Scrip + Trade Type (BUY/SELL) + Quantity + Price/Rate + Trade Date without Realised P&L.
 */
export function matchRawTradebookFifo(
  matrix: unknown[][],
  headerIdx: number,
  fileName: string,
  fileHash = '',
): ParsedImportPreview | null {
  if (headerIdx < 0 || headerIdx >= matrix.length) return null;
  const header = matrix[headerIdx];

  const hasPnlCol =
    findCol(header, [
      /reali[sz]ed\s*p&?l/i,
      /net\s*p&?l/i,
      /taxable\s*profit/i,
      /net\s*gain/i,
      /\bprofit\s*\/?\s*loss\b/i,
      /\bp&l\b/i,
      /\bpnl\b/i,
    ]) >= 0;
  if (hasPnlCol) return null;

  const symbolCol = findCol(header, [/^symbol$/i, /symbol/i, /scrip/i, /security/i, /stock\s*name/i]);
  const isinCol = findCol(header, [/\bisin\b/i]);
  const typeCol = findCol(header, [/trade\s*type/i, /buy\s*\/?\s*sell/i, /action/i, /side/i, /^type$/i]);
  const qtyCol = findCol(header, [/^qty$/i, /quantity/i, /trade\s*qty/i, /\bqty\b/i, /units/i]);
  const priceCol = findCol(header, [/price/i, /\brate\b/i, /avg\s*price/i, /execution\s*price/i]);
  const dateCol = findCol(header, [/trade\s*date/i, /order\s*date/i, /execution\s*date/i, /date/i]);

  if (symbolCol < 0 || typeCol < 0 || qtyCol < 0 || priceCol < 0 || dateCol < 0) {
    return null;
  }

  interface RawTrade {
    order: number;
    symbol: string;
    isin?: string;
    side: 'BUY' | 'SELL';
    qty: number;
    price: number;
    isoDate: string;
  }

  const trades: RawTrade[] = [];
  let skippedRowsCount = 0;

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    const symbol = String(row[symbolCol] ?? '').trim().toUpperCase();
    const rawSide = String(row[typeCol] ?? '').trim().toUpperCase();
    const side: 'BUY' | 'SELL' | null =
      rawSide === 'BUY' || rawSide === 'B' || rawSide.startsWith('BUY')
        ? 'BUY'
        : rawSide === 'SELL' || rawSide === 'S' || rawSide.startsWith('SELL')
          ? 'SELL'
          : null;
    const qty = Math.abs(toNumber(row[qtyCol]));
    const price = Math.abs(toNumber(row[priceCol]));
    const isoDate = normalizeExcelDate(row[dateCol]);

    if (!symbol || !side || qty <= 0 || price <= 0 || !isoDate) {
      if (symbol || rawSide) skippedRowsCount += 1;
      continue;
    }

    const isin = isinCol >= 0 ? String(row[isinCol] ?? '').trim().toUpperCase() || undefined : undefined;
    trades.push({ order: r, symbol, isin, side, qty, price, isoDate });
  }

  if (trades.length === 0) return null;

  // Sort chronologically; on identical dates evaluate BUY before SELL so same-day intraday pairs match reliably
  trades.sort((a, b) => {
    if (a.isoDate !== b.isoDate) return a.isoDate.localeCompare(b.isoDate);
    if (a.side !== b.side) return a.side === 'BUY' ? -1 : 1;
    return a.order - b.order;
  });

  const buyQueues = new Map<string, Array<{ qty: number; price: number; isoDate: string; isin?: string }>>();
  let intradayNetPnl = 0;
  let intradayTurnover = 0;
  let stcg111A = 0;
  let ltcg112A = 0;
  let stcl = 0;
  let ltcl = 0;
  let matchedCount = 0;
  let ltcg112ASaleValue = 0;
  let ltcg112ACostValue = 0;
  const ltcgScrips = new Set<string>();
  const ltcgIsins = new Set<string>();
  const qStcg111A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qLtcg112A: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qOtherCg: FivePeriodTuple = [0, 0, 0, 0, 0];
  const qDividends: FivePeriodTuple = [0, 0, 0, 0, 0];

  for (const trade of trades) {
    let queue = buyQueues.get(trade.symbol);
    if (!queue) {
      queue = [];
      buyQueues.set(trade.symbol, queue);
    }

    if (trade.side === 'BUY') {
      queue.push({ qty: trade.qty, price: trade.price, isoDate: trade.isoDate, isin: trade.isin });
      continue;
    }

    let remaining = trade.qty;
    while (remaining > 1e-8 && queue.length > 0) {
      const lot = queue[0];
      const matchedQty = Math.min(remaining, lot.qty);
      const buyVal = matchedQty * lot.price;
      const sellVal = matchedQty * trade.price;
      const gain = sellVal - buyVal;

      if (lot.isoDate === trade.isoDate) {
        intradayTurnover += Math.abs(sellVal - buyVal);
        intradayNetPnl += gain;
      } else {
        const holdingDays = Math.round((Date.parse(trade.isoDate) - Date.parse(lot.isoDate)) / 86_400_000);
        if (holdingDays > 365) {
          ltcg112ASaleValue += sellVal;
          ltcg112ACostValue += buyVal;
          ltcgScrips.add(trade.symbol);
          if (lot.isin || trade.isin) ltcgIsins.add((lot.isin || trade.isin) as string);
          if (gain >= 0) {
            ltcg112A += gain;
            addAmountToDateBucket(qLtcg112A, trade.isoDate, gain);
          } else {
            ltcl += Math.abs(gain);
          }
        } else {
          if (gain >= 0) {
            stcg111A += gain;
            addAmountToDateBucket(qStcg111A, trade.isoDate, gain);
          } else {
            stcl += Math.abs(gain);
          }
        }
      }

      lot.qty -= matchedQty;
      remaining -= matchedQty;
      matchedCount += 1;
      if (lot.qty <= 1e-8) {
        queue.shift();
      }
    }
  }

  if (matchedCount === 0) return null;

  const roundedIntraday = Math.round(intradayNetPnl);
  const roundedTurnover = Math.round(intradayTurnover);
  const roundedStcg = Math.round(stcg111A);
  const roundedLtcg = Math.round(ltcg112A);
  const roundedStcl = Math.round(stcl);
  const roundedLtcl = Math.round(ltcl);

  const schedule112APatch: Schedule112APatch | undefined =
    ltcg112ASaleValue > 0
      ? {
          isinCode: ltcgIsins.size === 1 ? Array.from(ltcgIsins)[0] : undefined,
          shareName:
            ltcgScrips.size === 1
              ? Array.from(ltcgScrips)[0]
              : 'CONSOLIDATED EQUITY LTCG',
          totalSaleValue: Math.round(ltcg112ASaleValue),
          totalCostValue: Math.round(ltcg112ACostValue),
        }
      : undefined;

  const caNotes = ['Raw tradebook matched automatically using FIFO method.'];
  if (roundedTurnover > 0) {
    caNotes.push(`Same-day intraday turnover (Sec 44AB absolute P&L): ₹${roundedTurnover.toLocaleString('en-IN')}.`);
  }

  return buildBrokerPreview({
    fileName,
    fileHash,
    detectedBroker: 'Raw Tradebook (FIFO Matched)',
    containsMutualFunds: false,
    stcg111A: roundedStcg,
    ltcg112A: roundedLtcg,
    otherLtcg112: 0,
    debtMfStcg: 0,
    stcl: roundedStcl,
    ltcl: roundedLtcl,
    intradayNetPnl: roundedIntraday,
    fnoGrossPnl: 0,
    fnoCharges: 0,
    fnoAbsoluteTurnover: 0,
    grossDividends: 0,
    dividendTds: 0,
    qStcg111A: [
      Math.round(qStcg111A[0]),
      Math.round(qStcg111A[1]),
      Math.round(qStcg111A[2]),
      Math.round(qStcg111A[3]),
      Math.round(qStcg111A[4]),
    ],
    qLtcg112A: [
      Math.round(qLtcg112A[0]),
      Math.round(qLtcg112A[1]),
      Math.round(qLtcg112A[2]),
      Math.round(qLtcg112A[3]),
      Math.round(qLtcg112A[4]),
    ],
    qOtherCg,
    qDividends,
    parsedTradeCount: matchedCount,
    skippedRowsCount,
    schedule112APatch,
    caNotes,
    notes: [
      `Matched ${matchedCount} raw BUY/SELL trade pair(s) using chronological FIFO per symbol.`,
      'Same-day pairs routed to Intraday P&L; delivery sales (>365d LTCG 112A, <=365d STCG 111A) assigned to quarterly Advance Tax buckets.',
    ],
  });
}

/**
 * Pure reading-order CAMS / KFintech & Equity Broker PDF text-item extractor (testable directly in Node & browser).
 */
export function extractCamsKfintechFromTextItems(
  items: PdfTextItem[],
  fileName: string,
  fileHash = '',
): ParsedImportPreview {
  const reconstructedLines = reconstructLinesFromPdfItems(items);
  const fullText = reconstructedLines.map((l) => l.text).join(' ');
  const looksLikeMf = /\b(cams|kfintech|karvy|mutual\s*fund|folio|scheme|nav|50aa)\b/i.test(fullText);

  const extractLastAmountOnLine = (text: string): number | null => {
    const tokens = text.match(/\(\s*-?[0-9,]+(?:\.\d+)?\s*\)|-?[0-9]{1,3}(?:,[0-9]{2,3})+(?:\.\d+)?|-?[0-9]+(?:\.\d{1,2})/g);
    if (!tokens || tokens.length === 0) return null;
    for (let i = tokens.length - 1; i >= 0; i--) {
      const cleaned = tokens[i].trim();
      const val = toNumber(cleaned);
      if (val !== 0) return Math.round(val);
    }
    return null;
  };

  const extractLineAmount = (patterns: RegExp[], excludeLossLines = false): number => {
    for (const line of reconstructedLines) {
      if (excludeLossLines && /\bloss\b/i.test(line.text)) continue;
      if (patterns.some((re) => re.test(line.text))) {
        const amt = extractLastAmountOnLine(line.text);
        if (amt !== null) return amt;
      }
    }
    return 0;
  };

  let stcg111A = extractLineAmount(
    [
      /equity.*short\s*term/i,
      /short\s*term\s*capital\s*gain\s*(?:\(equity\)|equity|u\/s\s*111a)?/i,
      /\bstcg\s*(?:\(111a\)|u\/s\s*111a)\b/i,
    ],
    true,
  );
  let ltcg112A = extractLineAmount(
    [
      /equity.*long\s*term/i,
      /long\s*term\s*capital\s*gain\s*(?:\(equity\)|equity|u\/s\s*112a)?/i,
      /\bltcg\s*(?:\(112a\)|u\/s\s*112a)\b/i,
    ],
    true,
  );
  let debtMfStcg = extractLineAmount(
    [
      /debt.*(?:short\s*term|50aa|gain)/i,
      /non[-\s]*equity\s*short\s*term/i,
    ],
    true,
  );
  const otherLtcg112 = extractLineAmount(
    [
      /(?:gold|overseas|non[-\s]*equity).*long\s*term/i,
    ],
    true,
  );
  const explicitStcl = extractLineAmount([
    /short\s*term\s*capital\s*loss/i,
    /\bstcl\b/i,
  ]);
  const explicitLtcl = extractLineAmount([
    /long\s*term\s*capital\s*loss/i,
    /\bltcl\b/i,
  ]);

  // Equity Broker PDF P&L lines (Intraday / F&O / Dividends)
  const extractLineAmountFiltered = (patterns: RegExp[], exclude: RegExp): number => {
    for (const line of reconstructedLines) {
      if (exclude.test(line.text)) continue;
      if (patterns.some((re) => re.test(line.text))) {
        const amt = extractLastAmountOnLine(line.text);
        if (amt !== null) return amt;
      }
    }
    return 0;
  };
  const intradayNetPnl = extractLineAmountFiltered(
    [
      /intraday\s*(?:\/?\s*speculative)?\s*(?:net\s*)?(?:p&?l|pnl|profit|gain|income)/i,
      /speculative\s*(?:net\s*)?(?:p&?l|pnl|profit|gain|income)/i,
    ],
    /\b(?:charges|brokerage|stt|turnover|gst)\b/i,
  );
  const fnoGrossPnl = extractLineAmountFiltered(
    [
      /(?:f&o|fno|futures?\s*(?:&|and)?\s*options?|derivatives?)\s*(?:net\s*|gross\s*|reali[sz]ed\s*)?(?:p&?l|pnl|profit|gain|income)/i,
    ],
    /\b(?:charges|brokerage|stt|turnover|gst)\b/i,
  );
  let grossDividends = extractLineAmountFiltered(
    [
      /(?:total\s*|gross\s*)?dividend(?:s)?\s*(?:income|received|amount|total)?/i,
    ],
    /\b(?:tds|tax\s*deducted|reinvest|idcw)\b/i,
  );
  const dividendTds = extractLineAmount([
    /tds\s*(?:on|deducted\s*on)\s*dividend/i,
  ]);

  // 2D PDF spatial-grid fallback for active learned geometry rules when text anchor matching returns 0
  const spatialProfile = buildPdfSpatialProfile(items);
  const learnedPdfSpatial = loadLearnedParsers().pdfSpatial;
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

  if (stcg111A === 0) stcg111A = lookupSpatialFallback('capitalGains.stcg111A');
  if (ltcg112A === 0) ltcg112A = lookupSpatialFallback('capitalGains.ltcg112A');
  if (debtMfStcg === 0) debtMfStcg = lookupSpatialFallback('capitalGains.debtAndOtherStcg');
  if (grossDividends === 0) grossDividends = lookupSpatialFallback('otherSources.dividends');

  const totalStcl = (stcg111A < 0 ? Math.abs(stcg111A) : 0) + (debtMfStcg < 0 ? Math.abs(debtMfStcg) : 0) + Math.abs(explicitStcl);
  const totalLtcl = (ltcg112A < 0 ? Math.abs(ltcg112A) : 0) + (otherLtcg112 < 0 ? Math.abs(otherLtcg112) : 0) + Math.abs(explicitLtcl);
  const hasEquityBrokerExtras = intradayNetPnl !== 0 || fnoGrossPnl !== 0 || grossDividends > 0;
  const detectedBroker = !looksLikeMf && hasEquityBrokerExtras
    ? 'Broker Tax P&L PDF Statement'
    : 'CAMS / KFintech PDF Statement';

  const notes = [
    `Extracted summary Capital Gains / Broker P&L blocks from ${reconstructedLines.length} reading-order PDF line(s).`,
    'For exact quarter-wise 234C dates, prefer the Excel (.xlsx) export.',
  ];
  const caNotes: string[] = [];
  if (usedSpatialGeometry) {
    notes.push('Matched field via learned PDF table geometry');
    caNotes.push('Matched field via learned PDF table geometry');
  }

  const preview = buildBrokerPreview({
    fileName,
    fileHash,
    detectedBroker,
    containsMutualFunds: looksLikeMf || (!hasEquityBrokerExtras && (debtMfStcg !== 0 || otherLtcg112 !== 0)),
    stcg111A: Math.max(0, stcg111A),
    ltcg112A: Math.max(0, ltcg112A),
    otherLtcg112: Math.max(0, otherLtcg112),
    debtMfStcg: Math.max(0, debtMfStcg),
    stcl: totalStcl,
    ltcl: totalLtcl,
    intradayNetPnl,
    fnoGrossPnl,
    fnoCharges: 0,
    fnoAbsoluteTurnover: fnoGrossPnl !== 0 ? Math.abs(fnoGrossPnl) : 0,
    grossDividends: Math.max(0, grossDividends),
    dividendTds: Math.max(0, dividendTds),
    qStcg111A: [0, 0, Math.max(0, stcg111A), 0, 0],
    qLtcg112A: [0, 0, Math.max(0, ltcg112A), 0, 0],
    qOtherCg: [0, 0, Math.max(0, Math.max(0, debtMfStcg) + Math.max(0, otherLtcg112)), 0, 0],
    qDividends: [0, 0, Math.max(0, grossDividends), 0, 0],
    notes,
    caNotes: caNotes.length > 0 ? caNotes : undefined,
  });
  preview.spatialProfile = spatialProfile;
  return preview;
}

/**
 * Local PDF text parser for unlocked or password-protected Broker Tax P&L & CAMS/KFintech PDF statements.
 * Falls back automatically to on-device Tesseract.js OCR when fewer than 15 non-empty text items are present.
 */
export async function parseBrokerOrMutualFundPdfFile(
  file: File,
  password?: string,
  onOcrProgress?: (pct: number) => void,
): Promise<UniversalBrokerParseOutcome> {
  try {
    const buffer = await file.arrayBuffer();
    const fileHash = await sha256Hex(buffer);
    const [pdfjsLib, workerUrlModule] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlModule.default;

    const doc = await pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      password: password || undefined,
    }).promise;

    const allItems: PdfTextItem[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      for (const rawItem of tc.items) {
        if ('str' in rawItem && typeof rawItem.str === 'string') {
          const transform = rawItem.transform as number[] | undefined;
          allItems.push({
            str: rawItem.str,
            x: transform ? transform[4] : 0,
            y: transform ? transform[5] : 0,
            page: p,
          });
        }
      }
    }

    let finalItems = allItems;
    let ocrNote: string | null = null;
    const nonEmptyCount = allItems.filter((item) => item.str.trim().length > 0).length;
    if (nonEmptyCount < 15) {
      const { extractOcrTextItemsFromPdf, SCANNED_PDF_OCR_NOTE } = await import('./pdfOcrFallback');
      const ocrItems = await extractOcrTextItemsFromPdf(doc, onOcrProgress);
      if (ocrItems.length > 0) {
        finalItems = ocrItems;
        ocrNote = SCANNED_PDF_OCR_NOTE;
      }
    }

    const preview = extractCamsKfintechFromTextItems(finalItems, file.name, fileHash);
    if (ocrNote) {
      preview.caNotes = Array.from(new Set([...(preview.caNotes ?? []), ocrNote]));
    }
    return { status: 'ok', brokerId: 'cams-kfintech', preview };
  } catch (err: unknown) {
    const errorObj = err as { name?: string; code?: number };
    if (errorObj?.name === 'PasswordException') {
      return {
        status: 'needs-password',
        incorrectPassword: errorObj.code === 2,
        fileName: file.name,
      };
    }
    return {
      status: 'error',
      message: 'Unable to parse PDF statement. Ensure the Broker or CAMS/KFintech PDF is unlocked, or drop the .xlsx version.',
    };
  }
}

/**
 * Backward-compatible alias for CAMS / KFintech PDF parsing (now unified with Equity Broker PDFs).
 */
export async function parseCamsKfintechPdfFile(
  file: File,
  password?: string,
  onOcrProgress?: (pct: number) => void,
): Promise<UniversalBrokerParseOutcome> {
  return parseBrokerOrMutualFundPdfFile(file, password, onOcrProgress);
}

/**
 * Sample CAMS / KFintech Consolidated MF CG Workbook (tests Equity 111A, Grandfathered Pre-2018 112A, Sec 50AA Debt MF, and Gold FoF >24m 12.5%).
 */
export async function createSampleCamsKfintechPreview(): Promise<ParsedImportPreview> {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const rows = [
    ['CAMS Consolidated Mutual Fund Capital Gains Statement — FY 2026-27'],
    [
      'Folio No',
      'Scheme Name',
      'Asset Class',
      'Purchase Date',
      'Redemption Date',
      'Purchase Cost',
      'FMV 31-Jan-2018',
      'Sale Value',
      'Net Gain',
    ],
    [
      '1029384/12',
      'Parag Parikh Flexi Cap Fund Direct Growth',
      'Equity',
      '2026-01-15',
      '2026-08-22',
      3_00_000,
      0,
      3_72_000,
      72_000,
    ],
    [
      '1029384/14',
      'HDFC Top 100 Equity Fund Direct Growth',
      'Equity',
      '2016-06-10',
      '2026-11-12',
      2_00_000,
      3_20_000,
      5_40_000,
      3_40_000, // Grandfathered to 5,40,000 - 3,20,000 = 2,20,000!
    ],
    [
      '4481209/08',
      'ICICI Prudential Corporate Bond Debt Fund',
      'Debt',
      '2024-05-04',
      '2026-10-18',
      4_00_000,
      0,
      4_68_000,
      68_000, // Post-Apr 2023 -> Sec 50AA Slab!
    ],
    [
      '9921044/03',
      'SBI Gold Fund Direct Growth',
      'Gold FoF',
      '2023-07-01',
      '2027-01-20',
      2_50_000,
      0,
      3_95_000,
      1_45_000, // >24m Gold FoF -> Sec 112 (12.5%)!
    ],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'CAMS Capital Gains');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const outcome = await parseUniversalBrokerBuffer(buf, 'Sample_CAMS_Consolidated_MF_CG_FY26_27.xlsx');
  if (outcome.status === 'ok') return outcome.preview;
  throw new Error('Failed to generate sample CAMS preview');
}

/**
 * Sample Groww Multi-Sheet Workbook (Stocks CG + F&O Tax P&L).
 */
export async function createSampleGrowwPreview(): Promise<ParsedImportPreview> {
  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const stocks = [
    ['Groww Capital Gains Statement — Stocks'],
    ['Stock Name', 'ISIN', 'Buy Date', 'Sell Date', 'Realised P&L'],
    ['TATAMOTORS', 'INE155A01022', '2026-02-10', '2026-09-05', 84_000],
    ['BAJFINANCE', 'INE296A01024', '2023-04-18', '2026-11-28', 2_15_000],
  ];
  const fno = [
    ['Contract', 'Realised P&L', 'Charges'],
    ['NIFTY26SEP25200CE', 1_40_000, 4_200],
    ['BANKNIFTY26NOV53000PE', -55_000, 2_800],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(stocks), 'Stocks Capital Gains');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(fno), 'F&O Tax PnL');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const outcome = await parseUniversalBrokerBuffer(buf, 'Sample_Groww_TaxPnL_FY26_27.xlsx');
  if (outcome.status === 'ok') return outcome.preview;
  throw new Error('Failed to generate sample Groww preview');
}
