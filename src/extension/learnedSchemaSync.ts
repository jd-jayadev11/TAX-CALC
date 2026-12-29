import {
  applyLearnedSchemaOverlay,
  createEmptyLearnedSchemaStore,
  getLearnedSchemaCounts,
  type LearnedSchemaStoreV5,
  loadLearnedSchemaFromLocalStorage,
  mergeLearnedSchemaStores,
  saveLearnedSchemaToLocalStorage,
} from './itdSchemaRegistry';

const SCHEMA_SYNC_PATH = '/api/schema-sync';

let cachedStore: LearnedSchemaStoreV5 = createEmptyLearnedSchemaStore();
let initialized = false;

declare global {
  interface Window {
    __TAXCALC_GET_LEARNED_SCHEMA__?: () => LearnedSchemaStoreV5;
    __TAXCALC_INGEST_LEARNED_SCHEMA__?: (incomingStore: unknown) => LearnedSchemaStoreV5;
  }
}

function countsChanged(prev: LearnedSchemaStoreV5, next: LearnedSchemaStoreV5): boolean {
  const a = getLearnedSchemaCounts(prev);
  const b = getLearnedSchemaCounts(next);
  return (
    a.fields !== b.fields ||
    a.options !== b.options ||
    a.gates !== b.gates ||
    a.formulaIds !== b.formulaIds
  );
}

export function getCurrentLearnedSchemaStore(): LearnedSchemaStoreV5 {
  if (!initialized && typeof window !== 'undefined') {
    cachedStore = loadLearnedSchemaFromLocalStorage();
    initialized = true;
  }
  return cachedStore;
}

function commitStore(next: LearnedSchemaStoreV5): void {
  cachedStore = next;
  saveLearnedSchemaToLocalStorage(next);
  applyLearnedSchemaOverlay(next);
}

async function postDeltaToGlobalSync(delta: unknown): Promise<void> {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  try {
    const res = await window.fetch(SCHEMA_SYNC_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delta }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { ok?: boolean; store?: unknown };
    if (data && data.ok && data.store) {
      const merged = mergeLearnedSchemaStores(cachedStore, data.store);
      commitStore(merged);
    }
  } catch {
    // Offline or endpoint unavailable — local store remains active
  }
}

function ingestLearnedSchema(incomingStore: unknown): LearnedSchemaStoreV5 {
  const prev = getCurrentLearnedSchemaStore();
  const merged = mergeLearnedSchemaStores(prev, incomingStore);
  const changed = countsChanged(prev, merged) || merged.updatedAt !== prev.updatedAt;
  commitStore(merged);
  if (changed) {
    void postDeltaToGlobalSync(incomingStore);
  }
  return merged;
}

async function pullGlobalLearnedSchema(): Promise<void> {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  try {
    const res = await window.fetch(SCHEMA_SYNC_PATH, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return;
    const data = (await res.json()) as { ok?: boolean; store?: unknown };
    if (data && data.ok && data.store) {
      const merged = mergeLearnedSchemaStores(getCurrentLearnedSchemaStore(), data.store);
      commitStore(merged);
    }
  } catch {
    // Offline or endpoint unavailable — keep local store
  }
}

export function initLearnedSchemaSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  cachedStore = loadLearnedSchemaFromLocalStorage();
  initialized = true;
  applyLearnedSchemaOverlay(cachedStore);

  window.__TAXCALC_GET_LEARNED_SCHEMA__ = () => getCurrentLearnedSchemaStore();
  window.__TAXCALC_INGEST_LEARNED_SCHEMA__ = (incomingStore: unknown) =>
    ingestLearnedSchema(incomingStore);

  const onMessage = (event: MessageEvent) => {
    const payload = event.data;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const msg = payload as { type?: unknown; store?: unknown; delta?: unknown };
    if (msg.type === 'TAXCALC_LEARNED_SCHEMA_PUSH' && (msg.store || msg.delta)) {
      ingestLearnedSchema(msg.store ?? msg.delta);
    }
  };

  window.addEventListener('message', onMessage);
  void pullGlobalLearnedSchema();

  return () => {
    window.removeEventListener('message', onMessage);
  };
}
