import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createEmptyLearnedSchemaStore,
  getLearnedSchemaCounts,
  type LearnedSchemaStoreV5,
  mergeLearnedSchemaStores,
  sanitizeLearnedSchemaStore,
} from '../src/extension/itdSchemaRegistry';

const REDIS_KEY = 'taxcalc:global_learned_schema:v5';
const MAX_BODY_BYTES = 256 * 1024;

type StorageMode = 'kv' | 'memory-fallback';

interface GlobalWithSchemaCache {
  __TAXCALC_MEM_SCHEMA__?: LearnedSchemaStoreV5;
}

const g = globalThis as unknown as GlobalWithSchemaCache;

function getMemoryStore(): LearnedSchemaStoreV5 {
  if (!g.__TAXCALC_MEM_SCHEMA__) {
    g.__TAXCALC_MEM_SCHEMA__ = createEmptyLearnedSchemaStore();
  }
  return g.__TAXCALC_MEM_SCHEMA__;
}

function setMemoryStore(store: LearnedSchemaStoreV5): void {
  g.__TAXCALC_MEM_SCHEMA__ = sanitizeLearnedSchemaStore(store);
}

function getKvConfig(): { url: string; token: string } | null {
  const rawUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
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
    const { store, storageMode } = await readGlobalStore();
    sendJson(res, 200, {
      ok: true,
      storageMode,
      counts: getLearnedSchemaCounts(store),
      store,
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
    const incomingRaw = bodyObj.delta ?? bodyObj.store ?? bodyObj;
    const { store: current } = await readGlobalStore();
    const merged = mergeLearnedSchemaStores(current, incomingRaw);
    merged.updatedAt = new Date().toISOString();

    const { storageMode } = await writeGlobalStore(merged);
    sendJson(res, 200, {
      ok: true,
      storageMode,
      counts: getLearnedSchemaCounts(merged),
      store: merged,
    });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Method not allowed' });
}
