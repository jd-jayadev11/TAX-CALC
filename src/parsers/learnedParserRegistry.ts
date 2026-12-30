import type { ImportTargetField } from './types';

export const LEARNED_PARSERS_STORAGE_KEY = 'taxcalc_learned_parsers_v1';
const PENDING_PARSER_DELTA_KEY = 'taxcalc_learned_parsers_pending_v1';
const MAX_RULES_PER_BUCKET = 400;
const MAX_TOKEN_LENGTH = 120;

export type Form16VendorTag =
  | 'TRACES'
  | 'ADP'
  | 'WORKDAY'
  | 'DARWINBOX'
  | 'ZOHO_PAYROLL'
  | 'SAP'
  | 'GENERIC';

export interface LearnedSheetRule {
  signature: string;
  pnlCol?: string;
  buyValueCol?: string;
  sellValueCol?: string;
  buyDateCol?: string;
  sellDateCol?: string;
  holdingDaysCol?: string;
  assetCol?: string;
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedForm16AnchorRule {
  key: string;
  vendorTag: string;
  anchorPhrase: string;
  targetField: string;
  columnPick: 'first' | 'last';
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedJsonCodeRule {
  codeKey: string;
  targetField: string;
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedPdfSpatialRule {
  key: string; // e.g. "sp1_a9f4c21e::salary.hraExempt"
  layoutSignature: string;
  targetField: string;
  page: number;
  rowBucket: number;
  colBucket: number;
  anchorText?: string;
  dRow?: number;
  dCol?: number;
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedParserStoreV1 {
  version: '1.0.0';
  updatedAt: string;
  sheets: Record<string, LearnedSheetRule>;
  form16Anchors: Record<string, LearnedForm16AnchorRule>;
  jsonCodes: Record<string, LearnedJsonCodeRule>;
  pdfSpatial: Record<string, LearnedPdfSpatialRule>;
}

export const ALLOWED_LEARNED_TARGET_FIELDS: ReadonlySet<string> = new Set<ImportTargetField>([
  'salary.basicDa',
  'salary.perquisites',
  'salary.profitsInLieu',
  'salary.hraExempt',
  'salary.ltaExempt',
  'salary.professionalTax',
  'salary.employerNps',
  'deductions.sec123_80C',
  'deductions.selfNps80CCD1B',
  'deductions.healthSelfFamily',
  'deductions.educationLoan80E',
  'deductions.donations80G_100',
  'deductions.donations80G_50',
  'capitalGains.stcg111A',
  'capitalGains.ltcg112A',
  'capitalGains.otherLtcg112',
  'capitalGains.debtAndOtherStcg',
  'capitalGains.stcl',
  'capitalGains.ltcl',
  'business.intradayNetPnl',
  'business.fnoNetPnl',
  'business.fnoExpenses',
  'business.fnoAbsoluteTurnover',
  'business.grossReceipts44ADA',
  'otherSources.savingsInterest',
  'otherSources.fdRdBondInterest',
  'otherSources.dividends',
  'otherSources.itRefundInterest',
  'taxesPaid.tdsSalary',
  'taxesPaid.tdsOther',
  'taxesPaid.tcsCollected',
  'taxesPaid.advanceTaxChallans',
  'taxesPaid.reliefUs89',
  'houseProperty.broughtForwardLoss',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Strict PII patterns (case-insensitive check on normalized token)
const PAN_RE = /[A-Z]{5}[0-9]{4}[A-Z]/;
const TAN_RE = /[A-Z]{4}[0-9]{5}[A-Z]/;
const EMAIL_RE = /@/;
const LONG_DIGITS_RE = /\d{8,}/;

const ALLOWED_VENDORS = new Set<string>([
  'TRACES',
  'ADP',
  'WORKDAY',
  'DARWINBOX',
  'ZOHO_PAYROLL',
  'SAP',
  'GENERIC',
]);

// Pure in-memory fallback for non-browser / Node unit-test environments
let memoryStore: LearnedParserStoreV1 | null = null;
let memoryPendingDelta: LearnedParserStoreV1 | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function createEmptyLearnedParserStore(): LearnedParserStoreV1 {
  return {
    version: '1.0.0',
    updatedAt: new Date(0).toISOString(),
    sheets: {},
    form16Anchors: {},
    jsonCodes: {},
    pdfSpatial: {},
  };
}

/**
 * Returns true if the candidate string contains PAN, TAN, email, 8+ consecutive digits,
 * or prototype-pollution key tokens.
 */
export function containsPiiOrUnsafeToken(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  if (FORBIDDEN_KEYS.has(s.toLowerCase())) return true;
  if (EMAIL_RE.test(s)) return true;
  if (LONG_DIGITS_RE.test(s)) return true;
  const upper = s.toUpperCase();
  if (PAN_RE.test(upper)) return true;
  if (TAN_RE.test(upper)) return true;
  return false;
}

function sanitizeStructuralToken(raw: unknown, maxLen = MAX_TOKEN_LENGTH): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > maxLen) return undefined;
  if (containsPiiOrUnsafeToken(cleaned)) return undefined;
  return cleaned;
}

function sanitizeKey(raw: unknown, maxLen = 220): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > maxLen) return undefined;
  if (containsPiiOrUnsafeToken(cleaned)) return undefined;
  return cleaned;
}

function sanitizeHits(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(9999, Math.round(n));
}

function sanitizeFailures(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(9999, Math.round(n));
}

function sanitizeIsoTimestamp(raw: unknown, fallback?: string): string {
  if (typeof raw === 'string' && !Number.isNaN(Date.parse(raw))) {
    return new Date(raw).toISOString();
  }
  if (fallback && !Number.isNaN(Date.parse(fallback))) {
    return new Date(fallback).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Exponential time-decayed confidence score with 60-day half-life constant
 * and explicit failure penalty (-1.5 per failed outcome).
 */
export function computeEffectiveConfidence(
  rule: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string },
  nowMs = Date.now(),
): number {
  const refRaw = rule.lastSuccessAt || rule.updatedAt || new Date(nowMs).toISOString();
  const refTs = Date.parse(refRaw);
  const daysSinceSuccess = Math.max(
    0,
    (nowMs - (Number.isFinite(refTs) ? refTs : nowMs)) / 86400000,
  );
  const rawScore = rule.hits * Math.exp(-daysSinceSuccess / 60) - (rule.failures || 0) * 1.5;
  return Math.max(0, Number(rawScore.toFixed(3)));
}

/**
 * Returns false if a learned parser rule has decayed below threshold or accrued >= 3 failures.
 */
export function isParserRuleActive(
  rule: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string } | undefined,
  nowMs = Date.now(),
): boolean {
  if (!rule) return false;
  if ((rule.failures || 0) >= 3) return false;
  return computeEffectiveConfidence(rule, nowMs) >= 0.75;
}

function capBucketSize<T extends { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string }>(
  bucket: Record<string, T>,
): Record<string, T> {
  const entries = Object.entries(bucket);
  if (entries.length <= MAX_RULES_PER_BUCKET) return bucket;
  const nowMs = Date.now();
  entries.sort((a, b) => {
    const confDiff = computeEffectiveConfidence(b[1], nowMs) - computeEffectiveConfidence(a[1], nowMs);
    if (confDiff !== 0) return confDiff;
    return b[1].updatedAt.localeCompare(a[1].updatedAt);
  });
  return Object.fromEntries(entries.slice(0, MAX_RULES_PER_BUCKET));
}

/**
 * Deterministic structural header signature composed of sorted lowercase non-numeric header tokens.
 * Strips PII tokens and pure numbers so signatures remain identical across taxpayer statements.
 */
export function computeHeaderSignature(headers: unknown[]): string {
  const tokens = new Set<string>();
  for (const h of headers) {
    const raw = String(h ?? '').trim();
    if (!raw) continue;
    if (containsPiiOrUnsafeToken(raw)) continue;
    // Drop pure numeric / currency / date tokens
    const normalized = raw
      .toLowerCase()
      .replace(/[^a-z0-9&\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normalized) continue;
    if (/^\d+$/.test(normalized)) continue;
    if (!/[a-z]/.test(normalized)) continue;
    if (normalized.length > 48) continue;
    tokens.add(normalized);
  }
  if (tokens.size < 2) return '';
  return Array.from(tokens).sort().join('|').slice(0, 220);
}

function sanitizeSheetRule(raw: unknown): LearnedSheetRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const signature = sanitizeKey(obj.signature);
  if (!signature) return null;

  const updatedAt = sanitizeIsoTimestamp(obj.updatedAt);
  const rule: LearnedSheetRule = {
    signature,
    hits: sanitizeHits(obj.hits),
    failures: sanitizeFailures(obj.failures),
    updatedAt,
    lastSuccessAt: sanitizeIsoTimestamp(obj.lastSuccessAt, updatedAt),
  };

  const fields: Array<
    keyof Pick<
      LearnedSheetRule,
      'pnlCol' | 'buyValueCol' | 'sellValueCol' | 'buyDateCol' | 'sellDateCol' | 'holdingDaysCol' | 'assetCol'
    >
  > = ['pnlCol', 'buyValueCol', 'sellValueCol', 'buyDateCol', 'sellDateCol', 'holdingDaysCol', 'assetCol'];

  for (const f of fields) {
    const val = sanitizeStructuralToken(obj[f]);
    if (val) rule[f] = val;
  }

  // Require at least one mapped structural column
  if (
    !rule.pnlCol &&
    !rule.buyValueCol &&
    !rule.sellValueCol &&
    !rule.buyDateCol &&
    !rule.sellDateCol &&
    !rule.holdingDaysCol &&
    !rule.assetCol
  ) {
    return null;
  }
  return rule;
}

function sanitizeForm16AnchorRule(raw: unknown): LearnedForm16AnchorRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const vendorTag = sanitizeStructuralToken(obj.vendorTag, 32)?.toUpperCase();
  if (!vendorTag || !ALLOWED_VENDORS.has(vendorTag)) return null;
  const targetField = sanitizeStructuralToken(obj.targetField, 64);
  if (!targetField || !ALLOWED_LEARNED_TARGET_FIELDS.has(targetField)) return null;
  const anchorPhrase = sanitizeStructuralToken(obj.anchorPhrase, 120);
  if (!anchorPhrase) return null;
  const columnPick = obj.columnPick === 'first' || obj.columnPick === 'last' ? obj.columnPick : null;
  if (!columnPick) return null;

  const updatedAt = sanitizeIsoTimestamp(obj.updatedAt);
  const key = `${vendorTag}::${targetField}`;
  return {
    key,
    vendorTag,
    anchorPhrase,
    targetField,
    columnPick,
    hits: sanitizeHits(obj.hits),
    failures: sanitizeFailures(obj.failures),
    updatedAt,
    lastSuccessAt: sanitizeIsoTimestamp(obj.lastSuccessAt, updatedAt),
  };
}

function sanitizeJsonCodeRule(raw: unknown): LearnedJsonCodeRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const codeKey = sanitizeKey(obj.codeKey, 120);
  if (!codeKey) return null;
  const targetField = sanitizeStructuralToken(obj.targetField, 64);
  if (!targetField || !ALLOWED_LEARNED_TARGET_FIELDS.has(targetField)) return null;

  const updatedAt = sanitizeIsoTimestamp(obj.updatedAt);
  return {
    codeKey,
    targetField,
    hits: sanitizeHits(obj.hits),
    failures: sanitizeFailures(obj.failures),
    updatedAt,
    lastSuccessAt: sanitizeIsoTimestamp(obj.lastSuccessAt, updatedAt),
  };
}

const SPATIAL_SIG_RE = /^sp1_[0-9a-f]{8}$/;

function sanitizePdfSpatialRule(raw: unknown): LearnedPdfSpatialRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const layoutSignature = typeof obj.layoutSignature === 'string' ? obj.layoutSignature.trim() : '';
  if (!SPATIAL_SIG_RE.test(layoutSignature)) return null;
  const targetField = sanitizeStructuralToken(obj.targetField, 64);
  if (!targetField || !ALLOWED_LEARNED_TARGET_FIELDS.has(targetField)) return null;

  const page = Number(obj.page);
  const rowBucket = Number(obj.rowBucket);
  const colBucket = Number(obj.colBucket);
  if (!Number.isInteger(page) || page < 1 || page > 6) return null;
  if (!Number.isInteger(rowBucket) || rowBucket < 0 || rowBucket > 39) return null;
  if (!Number.isInteger(colBucket) || colBucket < 0 || colBucket > 23) return null;

  const updatedAt = sanitizeIsoTimestamp(obj.updatedAt);
  const key = `${layoutSignature}::${targetField}`;
  const rule: LearnedPdfSpatialRule = {
    key,
    layoutSignature,
    targetField,
    page,
    rowBucket,
    colBucket,
    hits: sanitizeHits(obj.hits),
    failures: sanitizeFailures(obj.failures),
    updatedAt,
    lastSuccessAt: sanitizeIsoTimestamp(obj.lastSuccessAt, updatedAt),
  };

  const anchorText = sanitizeStructuralToken(obj.anchorText, 32);
  const dRow = Number(obj.dRow);
  const dCol = Number(obj.dCol);
  if (
    anchorText &&
    Number.isInteger(dRow) &&
    dRow >= -39 &&
    dRow <= 39 &&
    Number.isInteger(dCol) &&
    dCol >= -23 &&
    dCol <= 23
  ) {
    rule.anchorText = anchorText;
    rule.dRow = dRow;
    rule.dCol = dCol;
  }

  return rule;
}

/**
 * Strictly validates and strips PII/unsafe fields from any local or remote parser rule store.
 */
export function sanitizeLearnedParserStore(raw: unknown): LearnedParserStoreV1 {
  const empty = createEmptyLearnedParserStore();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return empty;
  const obj = raw as Record<string, unknown>;

  const sheets: Record<string, LearnedSheetRule> = {};
  if (obj.sheets && typeof obj.sheets === 'object' && !Array.isArray(obj.sheets)) {
    for (const [k, v] of Object.entries(obj.sheets as Record<string, unknown>)) {
      if (containsPiiOrUnsafeToken(k)) continue;
      const rule = sanitizeSheetRule(v);
      if (rule && !containsPiiOrUnsafeToken(rule.signature)) {
        sheets[rule.signature] = rule;
      }
    }
  }

  const form16Anchors: Record<string, LearnedForm16AnchorRule> = {};
  if (obj.form16Anchors && typeof obj.form16Anchors === 'object' && !Array.isArray(obj.form16Anchors)) {
    for (const [k, v] of Object.entries(obj.form16Anchors as Record<string, unknown>)) {
      if (containsPiiOrUnsafeToken(k)) continue;
      const rule = sanitizeForm16AnchorRule(v);
      if (rule) {
        form16Anchors[rule.key] = rule;
      }
    }
  }

  const jsonCodes: Record<string, LearnedJsonCodeRule> = {};
  if (obj.jsonCodes && typeof obj.jsonCodes === 'object' && !Array.isArray(obj.jsonCodes)) {
    for (const [k, v] of Object.entries(obj.jsonCodes as Record<string, unknown>)) {
      if (containsPiiOrUnsafeToken(k)) continue;
      const rule = sanitizeJsonCodeRule(v);
      if (rule) {
        jsonCodes[rule.codeKey] = rule;
      }
    }
  }

  const pdfSpatial: Record<string, LearnedPdfSpatialRule> = {};
  if (obj.pdfSpatial && typeof obj.pdfSpatial === 'object' && !Array.isArray(obj.pdfSpatial)) {
    for (const [k, v] of Object.entries(obj.pdfSpatial as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k.trim().toLowerCase())) continue;
      const rule = sanitizePdfSpatialRule(v);
      if (rule) {
        pdfSpatial[rule.key] = rule;
      }
    }
  }

  return {
    version: '1.0.0',
    updatedAt: typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? new Date(obj.updatedAt).toISOString()
      : empty.updatedAt,
    sheets: capBucketSize(sheets),
    form16Anchors: capBucketSize(form16Anchors),
    jsonCodes: capBucketSize(jsonCodes),
    pdfSpatial: capBucketSize(pdfSpatial),
  };
}

function sheetMappingEquals(a: LearnedSheetRule, b: LearnedSheetRule): boolean {
  return (
    a.pnlCol === b.pnlCol &&
    a.buyValueCol === b.buyValueCol &&
    a.sellValueCol === b.sellValueCol &&
    a.buyDateCol === b.buyDateCol &&
    a.sellDateCol === b.sellDateCol &&
    a.holdingDaysCol === b.holdingDaysCol &&
    a.assetCol === b.assetCol
  );
}

function pruneStaleBucket<T extends { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string }>(
  bucket: Record<string, T>,
  nowMs: number,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, rule] of Object.entries(bucket)) {
    if ((rule.failures || 0) >= 4) continue;
    if (computeEffectiveConfidence(rule, nowMs) < 0.25) continue;
    out[k] = rule;
  }
  return out;
}

function mergeSameRuleStats<T extends { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string }>(
  existing: T,
  inc: T,
  mode: 'server' | 'client',
): T {
  const existingFail = existing.failures || 0;
  const incFail = inc.failures || 0;
  const isFailureReport = incFail > existingFail;
  const nextFailures =
    mode === 'server'
      ? Math.min(9999, Math.max(existingFail, incFail))
      : Math.max(existingFail, incFail);
  const nextHits =
    mode === 'server'
      ? isFailureReport
        ? existing.hits
        : Math.min(9999, existing.hits + 1)
      : Math.max(existing.hits, inc.hits);
  const exLast = existing.lastSuccessAt || existing.updatedAt;
  const incLast = inc.lastSuccessAt || inc.updatedAt;
  return {
    ...existing,
    hits: nextHits,
    failures: nextFailures,
    updatedAt: inc.updatedAt > existing.updatedAt ? inc.updatedAt : existing.updatedAt,
    lastSuccessAt: isFailureReport
      ? exLast
      : incLast > exLast
        ? incLast
        : exLast,
  };
}

/**
 * Consensus merger used both on the server (to accumulate independent user confirmations
 * and prune stale/failing rules) and on the client (adopting only remote rules with
 * time-decayed effective confidence >= 1.5).
 */
export function mergeLearnedParserStores(
  baseRaw: LearnedParserStoreV1,
  incomingRaw: unknown,
  options?: {
    mode?: 'server' | 'client';
    minRemoteHits?: number;
    minConfidence?: number;
    pruneOnMerge?: boolean;
    nowMs?: number;
  },
): LearnedParserStoreV1 {
  const mode = options?.mode ?? 'client';
  const nowMs = options?.nowMs ?? Date.now();
  const minRemoteHits = options?.minRemoteHits ?? (mode === 'client' ? 1 : 1);
  const minConfidence = options?.minConfidence ?? (mode === 'client' ? 1.5 : 0);
  const pruneOnMerge = options?.pruneOnMerge ?? mode === 'server';

  const base = sanitizeLearnedParserStore(baseRaw);
  const incoming = sanitizeLearnedParserStore(incomingRaw);
  const now = new Date(nowMs).toISOString();

  const shouldAcceptIncoming = (inc: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string }): boolean => {
    if (inc.hits < minRemoteHits) return false;
    if (mode === 'client' && (inc.failures || 0) >= 3) return false;
    if (minConfidence > 0 && computeEffectiveConfidence(inc, nowMs) < minConfidence) return false;
    return true;
  };

  let sheets: Record<string, LearnedSheetRule> = { ...base.sheets };
  for (const [sig, inc] of Object.entries(incoming.sheets)) {
    const existing = sheets[sig];
    if (!shouldAcceptIncoming(inc)) {
      if (mode === 'server' && existing && sheetMappingEquals(existing, inc) && (inc.failures || 0) > (existing.failures || 0)) {
        sheets[sig] = mergeSameRuleStats(existing, inc, mode);
      }
      continue;
    }
    if (!existing) {
      sheets[sig] = { ...inc };
    } else if (sheetMappingEquals(existing, inc)) {
      sheets[sig] = mergeSameRuleStats(existing, inc, mode);
    } else if (computeEffectiveConfidence(inc, nowMs) > computeEffectiveConfidence(existing, nowMs)) {
      sheets[sig] = { ...inc };
    }
  }

  let form16Anchors: Record<string, LearnedForm16AnchorRule> = { ...base.form16Anchors };
  for (const [key, inc] of Object.entries(incoming.form16Anchors)) {
    const existing = form16Anchors[key];
    if (!shouldAcceptIncoming(inc)) {
      if (mode === 'server' && existing && existing.columnPick === inc.columnPick && (inc.failures || 0) > (existing.failures || 0)) {
        form16Anchors[key] = mergeSameRuleStats(existing, inc, mode);
      }
      continue;
    }
    if (!existing) {
      form16Anchors[key] = { ...inc };
    } else if (existing.columnPick === inc.columnPick) {
      form16Anchors[key] = mergeSameRuleStats(existing, inc, mode);
    } else if (computeEffectiveConfidence(inc, nowMs) > computeEffectiveConfidence(existing, nowMs)) {
      form16Anchors[key] = { ...inc };
    }
  }

  let jsonCodes: Record<string, LearnedJsonCodeRule> = { ...base.jsonCodes };
  for (const [codeKey, inc] of Object.entries(incoming.jsonCodes)) {
    const existing = jsonCodes[codeKey];
    if (!shouldAcceptIncoming(inc)) {
      if (mode === 'server' && existing && existing.targetField === inc.targetField && (inc.failures || 0) > (existing.failures || 0)) {
        jsonCodes[codeKey] = mergeSameRuleStats(existing, inc, mode);
      }
      continue;
    }
    if (!existing) {
      jsonCodes[codeKey] = { ...inc };
    } else if (existing.targetField === inc.targetField) {
      jsonCodes[codeKey] = mergeSameRuleStats(existing, inc, mode);
    } else if (computeEffectiveConfidence(inc, nowMs) > computeEffectiveConfidence(existing, nowMs)) {
      jsonCodes[codeKey] = { ...inc };
    }
  }

  let pdfSpatial: Record<string, LearnedPdfSpatialRule> = { ...base.pdfSpatial };
  for (const [key, inc] of Object.entries(incoming.pdfSpatial)) {
    const existing = pdfSpatial[key];
    const sameCell =
      existing &&
      existing.page === inc.page &&
      existing.rowBucket === inc.rowBucket &&
      existing.colBucket === inc.colBucket;
    if (!shouldAcceptIncoming(inc)) {
      if (mode === 'server' && sameCell && (inc.failures || 0) > (existing.failures || 0)) {
        pdfSpatial[key] = mergeSameRuleStats(existing, inc, mode);
      }
      continue;
    }
    if (!existing) {
      pdfSpatial[key] = { ...inc };
    } else if (sameCell) {
      pdfSpatial[key] = mergeSameRuleStats(existing, inc, mode);
    } else if (computeEffectiveConfidence(inc, nowMs) > computeEffectiveConfidence(existing, nowMs)) {
      pdfSpatial[key] = { ...inc };
    }
  }

  if (pruneOnMerge) {
    sheets = pruneStaleBucket(sheets, nowMs);
    form16Anchors = pruneStaleBucket(form16Anchors, nowMs);
    jsonCodes = pruneStaleBucket(jsonCodes, nowMs);
    pdfSpatial = pruneStaleBucket(pdfSpatial, nowMs);
  }

  return {
    version: '1.0.0',
    updatedAt: now,
    sheets: capBucketSize(sheets),
    form16Anchors: capBucketSize(form16Anchors),
    jsonCodes: capBucketSize(jsonCodes),
    pdfSpatial: capBucketSize(pdfSpatial),
  };
}

export function getLearnedParserCount(store?: LearnedParserStoreV1): number {
  const s = store ?? loadLearnedParsers();
  return (
    Object.keys(s.sheets).length +
    Object.keys(s.form16Anchors).length +
    Object.keys(s.jsonCodes).length +
    Object.keys(s.pdfSpatial).length
  );
}

export function loadLearnedParsers(): LearnedParserStoreV1 {
  if (!hasLocalStorage()) {
    return memoryStore ? sanitizeLearnedParserStore(memoryStore) : createEmptyLearnedParserStore();
  }
  try {
    const raw = window.localStorage.getItem(LEARNED_PARSERS_STORAGE_KEY);
    if (!raw) return createEmptyLearnedParserStore();
    return sanitizeLearnedParserStore(JSON.parse(raw));
  } catch {
    return createEmptyLearnedParserStore();
  }
}

export function saveLearnedParsers(store: LearnedParserStoreV1): void {
  const clean = sanitizeLearnedParserStore(store);
  memoryStore = clean;
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(LEARNED_PARSERS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function loadPendingDelta(): LearnedParserStoreV1 {
  if (!hasLocalStorage()) {
    return memoryPendingDelta
      ? sanitizeLearnedParserStore(memoryPendingDelta)
      : createEmptyLearnedParserStore();
  }
  try {
    const raw = window.localStorage.getItem(PENDING_PARSER_DELTA_KEY);
    if (!raw) return createEmptyLearnedParserStore();
    return sanitizeLearnedParserStore(JSON.parse(raw));
  } catch {
    return createEmptyLearnedParserStore();
  }
}

function savePendingDelta(delta: LearnedParserStoreV1 | null): void {
  memoryPendingDelta = delta ? sanitizeLearnedParserStore(delta) : null;
  if (!hasLocalStorage()) return;
  try {
    if (!delta || getLearnedParserCount(delta) === 0) {
      window.localStorage.removeItem(PENDING_PARSER_DELTA_KEY);
    } else {
      window.localStorage.setItem(PENDING_PARSER_DELTA_KEY, JSON.stringify(sanitizeLearnedParserStore(delta)));
    }
  } catch {
    // Ignore storage errors
  }
}

export function recordLearnedSheetMapping(params: {
  signature: string;
  pnlCol?: string;
  buyValueCol?: string;
  sellValueCol?: string;
  buyDateCol?: string;
  sellDateCol?: string;
  holdingDaysCol?: string;
  assetCol?: string;
}): LearnedParserStoreV1 {
  const now = new Date().toISOString();
  const candidate = sanitizeSheetRule({
    ...params,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.sheets[candidate.signature];
  const nextRule: LearnedSheetRule = existing && sheetMappingEquals(existing, candidate)
    ? {
        ...existing,
        hits: Math.min(9999, existing.hits + 1),
        failures: existing.failures || 0,
        updatedAt: now,
        lastSuccessAt: now,
      }
    : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    sheets: capBucketSize({ ...current.sheets, [candidate.signature]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.sheets[candidate.signature] = {
    ...candidate,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  };
  savePendingDelta(pending);
  return nextStore;
}

export function recordLearnedForm16Anchor(params: {
  vendorTag: string;
  anchorPhrase: string;
  targetField: string;
  columnPick: 'first' | 'last';
}): LearnedParserStoreV1 {
  const now = new Date().toISOString();
  const candidate = sanitizeForm16AnchorRule({
    ...params,
    key: `${params.vendorTag}::${params.targetField}`,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.form16Anchors[candidate.key];
  const nextRule: LearnedForm16AnchorRule =
    existing && existing.columnPick === candidate.columnPick
      ? {
          ...existing,
          hits: Math.min(9999, existing.hits + 1),
          failures: existing.failures || 0,
          updatedAt: now,
          lastSuccessAt: now,
        }
      : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    form16Anchors: capBucketSize({ ...current.form16Anchors, [candidate.key]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.form16Anchors[candidate.key] = {
    ...candidate,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  };
  savePendingDelta(pending);
  return nextStore;
}

export function recordLearnedJsonCode(
  codeKey: string,
  targetField: string,
): LearnedParserStoreV1 {
  const now = new Date().toISOString();
  const candidate = sanitizeJsonCodeRule({
    codeKey,
    targetField,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.jsonCodes[candidate.codeKey];
  const nextRule: LearnedJsonCodeRule =
    existing && existing.targetField === candidate.targetField
      ? {
          ...existing,
          hits: Math.min(9999, existing.hits + 1),
          failures: existing.failures || 0,
          updatedAt: now,
          lastSuccessAt: now,
        }
      : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    jsonCodes: capBucketSize({ ...current.jsonCodes, [candidate.codeKey]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.jsonCodes[candidate.codeKey] = {
    ...candidate,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  };
  savePendingDelta(pending);
  return nextStore;
}

/**
 * Records a quantized 2D PDF spatial-grid cell rule (zero PII — only coordinates & target path).
 */
export function recordLearnedPdfSpatialRule(
  layoutSignature: string,
  targetField: string,
  cell: {
    page: number;
    rowBucket: number;
    colBucket: number;
    anchorText?: string;
    dRow?: number;
    dCol?: number;
  },
): LearnedParserStoreV1 {
  const now = new Date().toISOString();
  const candidate = sanitizePdfSpatialRule({
    key: `${layoutSignature}::${targetField}`,
    layoutSignature,
    targetField,
    page: cell.page,
    rowBucket: cell.rowBucket,
    colBucket: cell.colBucket,
    anchorText: cell.anchorText,
    dRow: cell.dRow,
    dCol: cell.dCol,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.pdfSpatial[candidate.key];
  const sameCell =
    existing &&
    existing.page === candidate.page &&
    existing.rowBucket === candidate.rowBucket &&
    existing.colBucket === candidate.colBucket;
  const nextRule: LearnedPdfSpatialRule = sameCell
    ? {
        ...existing,
        hits: Math.min(9999, existing.hits + 1),
        failures: existing.failures || 0,
        updatedAt: now,
        lastSuccessAt: now,
      }
    : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    pdfSpatial: capBucketSize({ ...current.pdfSpatial, [candidate.key]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.pdfSpatial[candidate.key] = {
    ...candidate,
    hits: 1,
    failures: 0,
    updatedAt: now,
    lastSuccessAt: now,
  };
  savePendingDelta(pending);
  return nextStore;
}

/**
 * Records a user verification outcome on an existing learned rule:
 * - succeeded=true refreshes lastSuccessAt and increments hits
 * - succeeded=false increments failures and triggers auto-demotion once thresholds are breached
 */
export function recordParserRuleOutcome(
  category: 'sheets' | 'form16Anchors' | 'jsonCodes' | 'pdfSpatial',
  key: string,
  succeeded: boolean,
): LearnedParserStoreV1 {
  const current = loadLearnedParsers();
  const bucket = current[category] as Record<
    string,
    LearnedSheetRule | LearnedForm16AnchorRule | LearnedJsonCodeRule | LearnedPdfSpatialRule
  >;
  const existing = bucket[key];
  if (!existing) return current;

  const now = new Date().toISOString();
  const updated = succeeded
    ? {
        ...existing,
        hits: Math.min(9999, existing.hits + 1),
        updatedAt: now,
        lastSuccessAt: now,
      }
    : {
        ...existing,
        failures: Math.min(9999, (existing.failures || 0) + 1),
        updatedAt: now,
      };

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    [category]: {
      ...current[category],
      [key]: updated,
    },
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  (pending[category] as Record<string, typeof updated>)[key] = { ...updated };
  savePendingDelta(pending);
  return nextStore;
}

const CLIENT_SALT_STORAGE_KEY = 'taxcalc_client_salt_v1';

/**
 * Generates or retrieves a random non-PII 16-char hex salt for quorum vote deduplication.
 */
export function getOrCreateClientSalt(): string {
  if (hasLocalStorage()) {
    try {
      const existing = window.localStorage.getItem(CLIENT_SALT_STORAGE_KEY);
      if (existing && /^[0-9a-f]{16}$/i.test(existing)) return existing.toLowerCase();
    } catch {
      // ignore storage read errors
    }
  }

  let salt = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      salt = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback below
  }
  if (salt.length !== 16) {
    salt = `${Math.random().toString(16).slice(2)}${Math.random().toString(16).slice(2)}`
      .replace(/[^0-9a-f]/gi, '')
      .padEnd(16, '0')
      .slice(0, 16)
      .toLowerCase();
  }

  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(CLIENT_SALT_STORAGE_KEY, salt);
    } catch {
      // ignore storage write errors
    }
  }
  return salt;
}

/**
 * Syncs newly learned structural rules with `/api/schema-sync` and merges back
 * only remote consensus rules with effective time-decayed confidence >= 1.5.
 */
export async function syncLearnedParsersWithCloud(): Promise<LearnedParserStoreV1> {
  const local = loadLearnedParsers();
  if (typeof fetch !== 'function') return local;

  const pending = loadPendingDelta();
  const hasPending = getLearnedParserCount(pending) > 0;

  try {
    const res = hasPending
      ? await fetch('/api/schema-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ parserDelta: pending, clientSalt: getOrCreateClientSalt() }),
        })
      : await fetch('/api/schema-sync', {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });

    if (!res.ok) return local;
    const data = (await res.json()) as { ok?: boolean; parsers?: unknown };
    if (!data?.ok || !data.parsers) return local;

    if (hasPending) {
      savePendingDelta(null);
    }

    const merged = mergeLearnedParserStores(local, data.parsers, {
      mode: 'client',
      minConfidence: 1.5,
    });
    saveLearnedParsers(merged);
    return merged;
  } catch {
    return local;
  }
}

/** Test-only helper to clear in-memory fallback store */
export function __resetLearnedParsersMemoryForTests(): void {
  memoryStore = null;
  memoryPendingDelta = null;
}
