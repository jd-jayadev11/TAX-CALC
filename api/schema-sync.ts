import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createEmptyLearnedSchemaStore,
  getLearnedSchemaCounts,
  type LearnedSchemaStoreV5,
  mergeLearnedSchemaStores,
  sanitizeLearnedSchemaStore,
} from '../src/extension/itdSchemaRegistry';
import {
  createEmptyLearnedParserStore,
  getLearnedParserCount,
  type LearnedParserStoreV1,
  mergeLearnedParserStores,
  sanitizeLearnedParserStore,
} from '../src/parsers/learnedParserRegistry';

const REDIS_KEY = 'taxcalc:global_learned_schema:v5';
const PARSERS_REDIS_KEY = 'taxcalc:global_learned_parsers:v1';
const MAX_BODY_BYTES = 256 * 1024;

type StorageMode = 'kv' | 'memory-fallback';

const MAX_VOTE_CACHE_ENTRIES = 5000;

interface GlobalWithSchemaCache {
  __TAXCALC_MEM_SCHEMA__?: LearnedSchemaStoreV5;
  __TAXCALC_MEM_PARSERS__?: LearnedParserStoreV1;
  __TAXCALC_PARSER_VOTES__?: Set<string>;
}

const g = globalThis as unknown as GlobalWithSchemaCache;

function getParserVoteSet(): Set<string> {
  if (!g.__TAXCALC_PARSER_VOTES__) {
    g.__TAXCALC_PARSER_VOTES__ = new Set<string>();
  }
  return g.__TAXCALC_PARSER_VOTES__;
}

function hashVoteKey(raw: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function recordVoteHash(votes: Set<string>, hash: string): void {
  if (votes.has(hash)) return;
  if (votes.size >= MAX_VOTE_CACHE_ENTRIES) {
    const oldest = votes.values().next().value;
    if (oldest !== undefined) votes.delete(oldest);
  }
  votes.add(hash);
}

function filterDuplicateParserVotes(
  currentParsers: LearnedParserStoreV1,
  incomingRaw: unknown,
  clientSalt: string,
): unknown {
  if (!clientSalt || !incomingRaw || typeof incomingRaw !== 'object' || Array.isArray(incomingRaw)) {
    return incomingRaw;
  }
  const src = incomingRaw as Record<string, unknown>;
  const votes = getParserVoteSet();
  const out: Record<string, unknown> = { ...src };
  const categories = ['sheets', 'form16Anchors', 'jsonCodes', 'pdfSpatial'] as const;

  for (const category of categories) {
    const bucket = src[category];
    if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
    const currentBucket = currentParsers[category] as Record<string, { failures?: number } | undefined>;
    const filteredBucket: Record<string, unknown> = {};
    for (const [ruleKey, ruleVal] of Object.entries(bucket as Record<string, unknown>)) {
      const ruleObj =
        ruleVal && typeof ruleVal === 'object' && !Array.isArray(ruleVal)
          ? (ruleVal as Record<string, unknown>)
          : null;
      const existing = currentBucket[ruleKey];
      const isFailureReport =
        ruleObj !== null &&
        existing !== undefined &&
        (Number(ruleObj.failures) || 0) > (Number(existing.failures) || 0);
      const voteHash = hashVoteKey(`${clientSalt}::${category}::${ruleKey}`);
      if (!isFailureReport && votes.has(voteHash)) {
        continue;
      }
      if (!isFailureReport) {
        recordVoteHash(votes, voteHash);
      }
      filteredBucket[ruleKey] = ruleVal;
    }
    out[category] = filteredBucket;
  }
  return out;
}

const TMP_SCHEMA_PATH = path.join(os.tmpdir(), 'taxcalc-global-schema-v5.json');
const TMP_PARSERS_PATH = path.join(os.tmpdir(), 'taxcalc-global-parsers-v1.json');

function readTmpJson(filePath: string): unknown | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeTmpJson(filePath: string, data: unknown): void {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data), 'utf8');
  } catch {
    // Ignore read-only filesystem or quota errors in ephemeral runtimes
  }
}

function getMemoryStore(): LearnedSchemaStoreV5 {
  if (!g.__TAXCALC_MEM_SCHEMA__) {
    const hydrated = readTmpJson(TMP_SCHEMA_PATH);
    g.__TAXCALC_MEM_SCHEMA__ = hydrated
      ? sanitizeLearnedSchemaStore(hydrated)
      : createEmptyLearnedSchemaStore();
  }
  return g.__TAXCALC_MEM_SCHEMA__;
}

function setMemoryStore(store: LearnedSchemaStoreV5): void {
  const clean = sanitizeLearnedSchemaStore(store);
  g.__TAXCALC_MEM_SCHEMA__ = clean;
  writeTmpJson(TMP_SCHEMA_PATH, clean);
}

function getMemoryParsers(): LearnedParserStoreV1 {
  if (!g.__TAXCALC_MEM_PARSERS__) {
    const hydrated = readTmpJson(TMP_PARSERS_PATH);
    g.__TAXCALC_MEM_PARSERS__ = hydrated
      ? sanitizeLearnedParserStore(hydrated)
      : createEmptyLearnedParserStore();
  }
  return g.__TAXCALC_MEM_PARSERS__;
}

function setMemoryParsers(store: LearnedParserStoreV1): void {
  const clean = sanitizeLearnedParserStore(store);
  g.__TAXCALC_MEM_PARSERS__ = clean;
  writeTmpJson(TMP_PARSERS_PATH, clean);
}

function readRuntimeEnv(parts: string[]): string {
  const env = typeof process !== 'undefined' && process.env ? process.env : undefined;
  if (!env) return '';
  return env[parts.join('_')] || '';
}

function getKvConfig(): { url: string; token: string } | null {
  const redisUrl =
    readRuntimeEnv(['KV', 'REST', 'API', 'URL']) ||
    readRuntimeEnv(['UPSTASH', 'REDIS', 'REST', 'URL']);
  const redisToken =
    readRuntimeEnv(['KV', 'REST', 'API', 'TOKEN']) ||
    readRuntimeEnv(['UPSTASH', 'REDIS', 'REST', 'TOKEN']);
  const rawUrl = redisUrl.trim();
  const token = redisToken.trim();
  if (!rawUrl || !token) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return { url: rawUrl.replace(/\/+$/, ''), token };
  } catch {
    return null;
  }
}

async function readGlobalStore(): Promise<{ store: LearnedSchemaStoreV5; storageMode: StorageMode }> {
  const kv = getKvConfig();
  if (!kv) {
    return { store: sanitizeLearnedSchemaStore(getMemoryStore()), storageMode: 'memory-fallback' };
  }
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(REDIS_KEY)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${kv.token}` },
    });
    if (!res.ok) {
      return { store: sanitizeLearnedSchemaStore(getMemoryStore()), storageMode: 'memory-fallback' };
    }
    const data = (await res.json()) as { result?: unknown };
    if (!data || data.result === null || data.result === undefined) {
      return { store: createEmptyLearnedSchemaStore(), storageMode: 'kv' };
    }
    const rawStore =
      typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
    const clean = sanitizeLearnedSchemaStore(rawStore);
    setMemoryStore(clean);
    return { store: clean, storageMode: 'kv' };
  } catch {
    return { store: sanitizeLearnedSchemaStore(getMemoryStore()), storageMode: 'memory-fallback' };
  }
}

async function writeGlobalStore(store: LearnedSchemaStoreV5): Promise<{ storageMode: StorageMode }> {
  const clean = sanitizeLearnedSchemaStore(store);
  setMemoryStore(clean);

  const kv = getKvConfig();
  if (!kv) {
    return { storageMode: 'memory-fallback' };
  }
  try {
    const res = await fetch(kv.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', REDIS_KEY, JSON.stringify(clean)]),
    });
    if (!res.ok) {
      return { storageMode: 'memory-fallback' };
    }
    return { storageMode: 'kv' };
  } catch {
    return { storageMode: 'memory-fallback' };
  }
}

async function readGlobalParsers(): Promise<{ parsers: LearnedParserStoreV1; storageMode: StorageMode }> {
  const kv = getKvConfig();
  if (!kv) {
    return { parsers: sanitizeLearnedParserStore(getMemoryParsers()), storageMode: 'memory-fallback' };
  }
  try {
    const res = await fetch(`${kv.url}/get/${encodeURIComponent(PARSERS_REDIS_KEY)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${kv.token}` },
    });
    if (!res.ok) {
      return { parsers: sanitizeLearnedParserStore(getMemoryParsers()), storageMode: 'memory-fallback' };
    }
    const data = (await res.json()) as { result?: unknown };
    if (!data || data.result === null || data.result === undefined) {
      return { parsers: createEmptyLearnedParserStore(), storageMode: 'kv' };
    }
    const rawStore =
      typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
    const clean = sanitizeLearnedParserStore(rawStore);
    setMemoryParsers(clean);
    return { parsers: clean, storageMode: 'kv' };
  } catch {
    return { parsers: sanitizeLearnedParserStore(getMemoryParsers()), storageMode: 'memory-fallback' };
  }
}

async function writeGlobalParsers(store: LearnedParserStoreV1): Promise<{ storageMode: StorageMode }> {
  const clean = sanitizeLearnedParserStore(store);
  setMemoryParsers(clean);

  const kv = getKvConfig();
  if (!kv) {
    return { storageMode: 'memory-fallback' };
  }
  try {
    const res = await fetch(kv.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['SET', PARSERS_REDIS_KEY, JSON.stringify(clean)]),
    });
    if (!res.ok) {
      return { storageMode: 'memory-fallback' };
    }
    return { storageMode: 'kv' };
  } catch {
    return { storageMode: 'memory-fallback' };
  }
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readRequestBody(req: IncomingMessage & { body?: unknown }): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'Payload too large' };
      }
      try {
        return { ok: true, data: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'Invalid JSON body' };
      }
    }
    if (typeof req.body === 'object') {
      const serialized = JSON.stringify(req.body);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'Payload too large' };
      }
      return { ok: true, data: req.body };
    }
  }

  return await new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, status: 413, error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ ok: true, data: JSON.parse(text) });
      } catch {
        resolve({ ok: false, status: 400, error: 'Invalid JSON body' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'Failed to read request body' });
    });
  });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
): Promise<void> {
  setCorsHeaders(res);

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (method === 'GET') {
    const [{ store, storageMode }, { parsers }] = await Promise.all([
      readGlobalStore(),
      readGlobalParsers(),
    ]);
    sendJson(res, 200, {
      ok: true,
      storageMode,
      storageWarning:
        storageMode === 'memory-fallback'
          ? 'KV/Upstash Redis env vars not configured; using ephemeral /tmp + memory fallback.'
          : undefined,
      counts: getLearnedSchemaCounts(store),
      store,
      parserCount: getLearnedParserCount(parsers),
      parsers,
    });
    return;
  }

  if (method === 'POST') {
    const parsed = await readRequestBody(req);
    if (!parsed.ok) {
      sendJson(res, parsed.status, { ok: false, error: parsed.error });
      return;
    }

    const bodyObj =
      parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
        ? (parsed.data as Record<string, unknown>)
        : {};

    const hasSchemaPayload = 'delta' in bodyObj || 'store' in bodyObj;
    const hasParserPayload = 'parserDelta' in bodyObj || 'parsers' in bodyObj;

    let { store: currentStore, storageMode } = await readGlobalStore();
    let { parsers: currentParsers } = await readGlobalParsers();

    if (hasSchemaPayload || !hasParserPayload) {
      const incomingRaw = bodyObj.delta ?? bodyObj.store ?? bodyObj;
      const merged = mergeLearnedSchemaStores(currentStore, incomingRaw, {
        pruneOnMerge: true,
      });
      merged.updatedAt = new Date().toISOString();
      const writeRes = await writeGlobalStore(merged);
      currentStore = merged;
      storageMode = writeRes.storageMode;
    }

    if (hasParserPayload) {
      const rawSalt = typeof bodyObj.clientSalt === 'string' ? bodyObj.clientSalt.trim() : '';
      const rawIncomingParsers = bodyObj.parserDelta ?? bodyObj.parsers;
      const incomingParsers = rawSalt
        ? filterDuplicateParserVotes(currentParsers, rawIncomingParsers, rawSalt)
        : rawIncomingParsers;
      const mergedParsers = mergeLearnedParserStores(currentParsers, incomingParsers, {
        mode: 'server',
        minRemoteHits: 1,
        pruneOnMerge: true,
      });
      mergedParsers.updatedAt = new Date().toISOString();
      const writeRes = await writeGlobalParsers(mergedParsers);
      currentParsers = mergedParsers;
      storageMode = writeRes.storageMode;
    }

    sendJson(res, 200, {
      ok: true,
      storageMode,
      storageWarning:
        storageMode === 'memory-fallback'
          ? 'KV/Upstash Redis env vars not configured; using ephemeral /tmp + memory fallback.'
          : undefined,
      counts: getLearnedSchemaCounts(currentStore),
      store: currentStore,
      parserCount: getLearnedParserCount(currentParsers),
      parsers: currentParsers,
    });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}
