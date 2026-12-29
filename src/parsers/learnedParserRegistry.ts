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
  updatedAt: string;
}

export interface LearnedForm16AnchorRule {
  key: string;
  vendorTag: string;
  anchorPhrase: string;
  targetField: string;
  columnPick: 'first' | 'last';
  hits: number;
  updatedAt: string;
}

export interface LearnedJsonCodeRule {
  codeKey: string;
  targetField: string;
  hits: number;
  updatedAt: string;
}

export interface LearnedParserStoreV1 {
  version: '1.0.0';
  updatedAt: string;
  sheets: Record<string, LearnedSheetRule>;
  form16Anchors: Record<string, LearnedForm16AnchorRule>;
  jsonCodes: Record<string, LearnedJsonCodeRule>;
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

function sanitizeIsoTimestamp(raw: unknown): string {
  if (typeof raw === 'string' && !Number.isNaN(Date.parse(raw))) {
    return new Date(raw).toISOString();
  }
  return new Date().toISOString();
}

function capBucketSize<T extends { hits: number; updatedAt: string }>(
  bucket: Record<string, T>,
): Record<string, T> {
  const entries = Object.entries(bucket);
  if (entries.length <= MAX_RULES_PER_BUCKET) return bucket;
  entries.sort((a, b) => {
    if (b[1].hits !== a[1].hits) return b[1].hits - a[1].hits;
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

  const rule: LearnedSheetRule = {
    signature,
    hits: sanitizeHits(obj.hits),
    updatedAt: sanitizeIsoTimestamp(obj.updatedAt),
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

  const key = `${vendorTag}::${targetField}`;
  return {
    key,
    vendorTag,
    anchorPhrase,
    targetField,
    columnPick,
    hits: sanitizeHits(obj.hits),
    updatedAt: sanitizeIsoTimestamp(obj.updatedAt),
  };
}

function sanitizeJsonCodeRule(raw: unknown): LearnedJsonCodeRule | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const codeKey = sanitizeKey(obj.codeKey, 120);
  if (!codeKey) return null;
  const targetField = sanitizeStructuralToken(obj.targetField, 64);
  if (!targetField || !ALLOWED_LEARNED_TARGET_FIELDS.has(targetField)) return null;

  return {
    codeKey,
    targetField,
    hits: sanitizeHits(obj.hits),
    updatedAt: sanitizeIsoTimestamp(obj.updatedAt),
  };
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

  return {
    version: '1.0.0',
    updatedAt: typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? new Date(obj.updatedAt).toISOString()
      : empty.updatedAt,
    sheets: capBucketSize(sheets),
    form16Anchors: capBucketSize(form16Anchors),
    jsonCodes: capBucketSize(jsonCodes),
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

/**
 * Consensus merger used both on the server (to accumulate independent user confirmations)
 * and on the client (adopting only remote rules meeting minRemoteHits >= 2).
 */
export function mergeLearnedParserStores(
  baseRaw: LearnedParserStoreV1,
  incomingRaw: unknown,
  options?: { mode?: 'server' | 'client'; minRemoteHits?: number },
): LearnedParserStoreV1 {
  const mode = options?.mode ?? 'client';
  const minRemoteHits = options?.minRemoteHits ?? (mode === 'client' ? 2 : 1);

  const base = sanitizeLearnedParserStore(baseRaw);
  const incoming = sanitizeLearnedParserStore(incomingRaw);
  const now = new Date().toISOString();

  const sheets: Record<string, LearnedSheetRule> = { ...base.sheets };
  for (const [sig, inc] of Object.entries(incoming.sheets)) {
    if (inc.hits < minRemoteHits) continue;
    const existing = sheets[sig];
    if (!existing) {
      sheets[sig] = { ...inc };
    } else if (sheetMappingEquals(existing, inc)) {
      sheets[sig] = {
        ...existing,
        hits:
          mode === 'server'
            ? Math.min(9999, existing.hits + 1)
            : Math.max(existing.hits, inc.hits),
        updatedAt: inc.updatedAt > existing.updatedAt ? inc.updatedAt : existing.updatedAt,
      };
    } else if (inc.hits > existing.hits) {
      sheets[sig] = { ...inc };
    }
  }

  const form16Anchors: Record<string, LearnedForm16AnchorRule> = { ...base.form16Anchors };
  for (const [key, inc] of Object.entries(incoming.form16Anchors)) {
    if (inc.hits < minRemoteHits) continue;
    const existing = form16Anchors[key];
    if (!existing) {
      form16Anchors[key] = { ...inc };
    } else if (existing.columnPick === inc.columnPick) {
      form16Anchors[key] = {
        ...existing,
        hits:
          mode === 'server'
            ? Math.min(9999, existing.hits + 1)
            : Math.max(existing.hits, inc.hits),
        updatedAt: inc.updatedAt > existing.updatedAt ? inc.updatedAt : existing.updatedAt,
      };
    } else if (inc.hits > existing.hits) {
      form16Anchors[key] = { ...inc };
    }
  }

  const jsonCodes: Record<string, LearnedJsonCodeRule> = { ...base.jsonCodes };
  for (const [codeKey, inc] of Object.entries(incoming.jsonCodes)) {
    if (inc.hits < minRemoteHits) continue;
    const existing = jsonCodes[codeKey];
    if (!existing) {
      jsonCodes[codeKey] = { ...inc };
    } else if (existing.targetField === inc.targetField) {
      jsonCodes[codeKey] = {
        ...existing,
        hits:
          mode === 'server'
            ? Math.min(9999, existing.hits + 1)
            : Math.max(existing.hits, inc.hits),
        updatedAt: inc.updatedAt > existing.updatedAt ? inc.updatedAt : existing.updatedAt,
      };
    } else if (inc.hits > existing.hits) {
      jsonCodes[codeKey] = { ...inc };
    }
  }

  return {
    version: '1.0.0',
    updatedAt: now,
    sheets: capBucketSize(sheets),
    form16Anchors: capBucketSize(form16Anchors),
    jsonCodes: capBucketSize(jsonCodes),
  };
}

export function getLearnedParserCount(store?: LearnedParserStoreV1): number {
  const s = store ?? loadLearnedParsers();
  return (
    Object.keys(s.sheets).length +
    Object.keys(s.form16Anchors).length +
    Object.keys(s.jsonCodes).length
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
    updatedAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.sheets[candidate.signature];
  const nextRule: LearnedSheetRule = existing && sheetMappingEquals(existing, candidate)
    ? { ...existing, hits: Math.min(9999, existing.hits + 1), updatedAt: now }
    : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    sheets: capBucketSize({ ...current.sheets, [candidate.signature]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.sheets[candidate.signature] = { ...candidate, hits: 1, updatedAt: now };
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
    updatedAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.form16Anchors[candidate.key];
  const nextRule: LearnedForm16AnchorRule =
    existing && existing.columnPick === candidate.columnPick
      ? { ...existing, hits: Math.min(9999, existing.hits + 1), updatedAt: now }
      : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    form16Anchors: capBucketSize({ ...current.form16Anchors, [candidate.key]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.form16Anchors[candidate.key] = { ...candidate, hits: 1, updatedAt: now };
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
    updatedAt: now,
  });
  const current = loadLearnedParsers();
  if (!candidate) return current;

  const existing = current.jsonCodes[candidate.codeKey];
  const nextRule: LearnedJsonCodeRule =
    existing && existing.targetField === candidate.targetField
      ? { ...existing, hits: Math.min(9999, existing.hits + 1), updatedAt: now }
      : candidate;

  const nextStore: LearnedParserStoreV1 = {
    ...current,
    updatedAt: now,
    jsonCodes: capBucketSize({ ...current.jsonCodes, [candidate.codeKey]: nextRule }),
  };
  saveLearnedParsers(nextStore);

  const pending = loadPendingDelta();
  pending.updatedAt = now;
  pending.jsonCodes[candidate.codeKey] = { ...candidate, hits: 1, updatedAt: now };
  savePendingDelta(pending);
  return nextStore;
}

/**
 * Syncs newly learned structural rules with `/api/schema-sync` and merges back
 * only remote consensus rules with `hits >= 2`.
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
          body: JSON.stringify({ parserDelta: pending }),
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
      minRemoteHits: 2,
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
