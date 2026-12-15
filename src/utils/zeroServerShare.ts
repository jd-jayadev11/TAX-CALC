import { TaxInputState } from '../engine/types';
import { createEmptyTaxState } from '../engine/presets';
import { sanitizeTaxState } from '../state/vault';

const PBKDF2_ITERATIONS = 100_000;
const MAX_DECOMPRESSED_BYTES = 256 * 1024; // 256 KB safety limit against malformed URL payloads

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Recursively strips default/zero values from state against an empty template
 * to keep shared URL hashes compact and readable.
 */
export function extractSparseDelta(current: unknown, defaults: unknown): unknown {
  if (current === defaults) return undefined;

  if (Array.isArray(current)) {
    if (
      Array.isArray(defaults) &&
      current.length === defaults.length &&
      JSON.stringify(current) === JSON.stringify(defaults)
    ) {
      return undefined;
    }
    return current;
  }

  if (isPlainObject(current) && isPlainObject(defaults)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(current)) {
      const diff = extractSparseDelta(current[key], defaults[key]);
      if (diff !== undefined) {
        out[key] = diff;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }

  return current;
}

function deepMergeWithDefaults(defaults: unknown, delta: unknown): unknown {
  if (delta === undefined || delta === null) return defaults;
  if (Array.isArray(delta)) return delta;
  if (isPlainObject(defaults) && isPlainObject(delta)) {
    const out: Record<string, unknown> = { ...defaults };
    for (const key of Object.keys(delta)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key] = deepMergeWithDefaults(defaults[key], delta[key]);
    }
    return out;
  }
  return delta;
}

async function compressBytes(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);

  const writePromise = (async () => {
    await writer.write(copy);
    await writer.close();
  })();

  const readPromise = (async () => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const ch of chunks) {
      merged.set(ch, offset);
      offset += ch.byteLength;
    }
    return merged;
  })();

  const [, merged] = await Promise.all([writePromise, readPromise]);
  return merged;
}

async function decompressBytes(input: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);

  const writePromise = (async () => {
    await writer.write(copy);
    await writer.close();
  })().catch(() => {
    // Expected if reader cancels on oversized payload
  });

  const readPromise = (async () => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_DECOMPRESSED_BYTES) {
        await reader.cancel();
        throw new Error('Shared link payload exceeds safe size limit.');
      }
      chunks.push(value);
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const ch of chunks) {
      merged.set(ch, offset);
      offset += ch.byteLength;
    }
    return merged;
  })();

  const merged = await readPromise;
  await writePromise;
  return merged;
}

async function deriveAes256Key(pin: string, salt: Uint8Array): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }
  const pinBytes = new TextEncoder().encode(pin);
  const baseKey = await subtle.importKey('raw', pinBytes, 'PBKDF2', false, ['deriveKey']);
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export function isValidSharePin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin.trim());
}

/**
 * Encodes an active profile into a zero-server URL `#hash`:
 * - Without PIN: `#tc1.plain.<deflate-b64url>`
 * - With 4–6 digit PIN: `#tc1.enc.<saltB64>.<ivB64>.<aes256gcmCipherB64>`
 */
export async function encodeProfileToShareHash(params: {
  profileName: string;
  taxState: TaxInputState;
  pin?: string;
}): Promise<string> {
  const empty = createEmptyTaxState();
  const delta = extractSparseDelta(params.taxState, empty) ?? {};
  const envelope = {
    v: 1,
    n: (params.profileName || 'SHARED PROFILE').slice(0, 40),
    s: delta,
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(envelope));
  const compressed = await compressBytes(jsonBytes);

  const trimmedPin = params.pin?.trim() ?? '';
  if (!trimmedPin) {
    return `#tc1.plain.${bytesToBase64Url(compressed)}`;
  }

  if (!isValidSharePin(trimmedPin)) {
    throw new Error('PIN must be 4 to 6 digits.');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAes256Key(trimmedPin, salt);
  const compressedCopy = new Uint8Array(compressed.byteLength);
  compressedCopy.set(compressed);
  const cipherBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    compressedCopy,
  );
  const cipherBytes = new Uint8Array(cipherBuf);

  return `#tc1.enc.${bytesToBase64Url(salt)}.${bytesToBase64Url(iv)}.${bytesToBase64Url(cipherBytes)}`;
}

export type ShareHashKind = 'none' | 'plain' | 'encrypted';

export function inspectShareHash(hash: string): ShareHashKind {
  const h = (hash || '').trim();
  if (h.startsWith('#tc1.plain.')) return 'plain';
  if (h.startsWith('#tc1.enc.')) return 'encrypted';
  return 'none';
}

function hydrateEnvelope(jsonBytes: Uint8Array): { profileName: string; taxState: TaxInputState } {
  const raw = JSON.parse(new TextDecoder().decode(jsonBytes)) as {
    v?: number;
    n?: string;
    s?: unknown;
  };
  if (!raw || typeof raw !== 'object') {
    throw new Error('Malformed shared payload.');
  }
  const empty = createEmptyTaxState();
  const merged = deepMergeWithDefaults(empty, raw.s);
  const sanitized = sanitizeTaxState(merged);
  const profileName =
    typeof raw.n === 'string' && raw.n.trim() ? raw.n.trim().slice(0, 40) : 'SHARED CA PROFILE';
  return { profileName, taxState: sanitized };
}

export async function decodePlainShareHash(
  hash: string,
): Promise<{ ok: true; profileName: string; taxState: TaxInputState } | { ok: false; error: string }> {
  try {
    if (!hash.startsWith('#tc1.plain.')) {
      return { ok: false, error: 'Not a plaintext TAX CALC. share link.' };
    }
    const payloadB64 = hash.slice('#tc1.plain.'.length);
    const compressed = base64UrlToBytes(payloadB64);
    const jsonBytes = await decompressBytes(compressed);
    const hydrated = hydrateEnvelope(jsonBytes);
    return { ok: true, ...hydrated };
  } catch {
    return { ok: false, error: 'Shared link is corrupted or incomplete.' };
  }
}

export async function unlockEncryptedShareHash(
  hash: string,
  pin: string,
): Promise<{ ok: true; profileName: string; taxState: TaxInputState } | { ok: false; error: string }> {
  try {
    if (!hash.startsWith('#tc1.enc.')) {
      return { ok: false, error: 'Not an encrypted TAX CALC. share link.' };
    }
    const parts = hash.slice('#tc1.enc.'.length).split('.');
    if (parts.length !== 3) {
      return { ok: false, error: 'Encrypted share link is incomplete.' };
    }
    const salt = base64UrlToBytes(parts[0]);
    const iv = base64UrlToBytes(parts[1]);
    const cipherBytes = base64UrlToBytes(parts[2]);

    const key = await deriveAes256Key(pin.trim(), salt);
    const ivCopy = new Uint8Array(iv.byteLength);
    ivCopy.set(iv);
    const cipherCopy = new Uint8Array(cipherBytes.byteLength);
    cipherCopy.set(cipherBytes);

    const decryptedBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      key,
      cipherCopy,
    );
    const jsonBytes = await decompressBytes(new Uint8Array(decryptedBuf));
    const hydrated = hydrateEnvelope(jsonBytes);
    return { ok: true, ...hydrated };
  } catch {
    return { ok: false, error: 'Incorrect PIN or corrupted encrypted share link.' };
  }
}
