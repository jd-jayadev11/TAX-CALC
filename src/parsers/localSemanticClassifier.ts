export type SemanticColumnRole =
  | 'pnlCol'
  | 'buyValueCol'
  | 'sellValueCol'
  | 'buyDateCol'
  | 'sellDateCol'
  | 'holdingDaysCol'
  | 'assetCol';

export interface SemanticMappingSuggestion {
  mapping: Partial<Record<SemanticColumnRole, string>>;
  confidenceByRole: Partial<Record<SemanticColumnRole, number>>;
  modelId: string;
}

export const SEMANTIC_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
export const SEMANTIC_SIMILARITY_THRESHOLD = 0.48;

export const SEMANTIC_ROLE_PROTOTYPES: Record<SemanticColumnRole, string[]> = {
  pnlCol: [
    'realized profit and loss',
    'net gain or loss',
    'capital gain amount',
    'profit loss rupees',
  ],
  buyValueCol: [
    'purchase value cost of acquisition',
    'buy amount total cost',
    'invested amount',
  ],
  sellValueCol: [
    'sale consideration sell value',
    'redemption amount proceeds',
    'sell total value',
  ],
  buyDateCol: [
    'purchase date acquisition date',
    'buy trade date',
    'date of investment',
  ],
  sellDateCol: [
    'sale date redemption date',
    'sell trade date',
    'exit date',
  ],
  holdingDaysCol: [
    'holding period days',
    'number of days held',
    'tenure days',
  ],
  assetCol: [
    'asset category equity debt mutual fund',
    'instrument type',
    'segment',
  ],
};

const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/i;
const TAN_RE = /\b[A-Z]{4}\d{5}[A-Z]\b/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const SIX_PLUS_DIGITS_RE = /\d{6,}/;
const HAS_ALPHA_RE = /[A-Za-z]/;

/**
 * Keeps only clean, non-PII header labels (<= 60 chars) containing alphabetical text.
 * Strips anything matching PAN, TAN, email, or 6+ consecutive digits.
 */
export function sanitizeSemanticHeaders(rawHeaders: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const raw of rawHeaders) {
    if (typeof raw !== 'string') continue;
    const normalized = raw.replace(/\s+/g, ' ').trim();
    if (!normalized || normalized.length > 60) continue;
    if (!HAS_ALPHA_RE.test(normalized)) continue;
    if (PAN_RE.test(normalized)) continue;
    if (TAN_RE.test(normalized)) continue;
    if (EMAIL_RE.test(normalized)) continue;
    if (SIX_PLUS_DIGITS_RE.test(normalized)) continue;
    // Also reject pure numbers/currency symbols mixed with punctuation and stray single letters
    const letterCount = (normalized.match(/[A-Za-z]/g) ?? []).length;
    if (letterCount < 2) continue;

    if (!seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }

  return clean;
}

/**
 * Cosine similarity between two L2-normalized embedding vectors.
 */
export function dotProduct(vecA: ArrayLike<number>, vecB: ArrayLike<number>): number {
  const len = Math.min(vecA.length, vecB.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += vecA[i] * vecB[i];
  }
  return sum;
}

/**
 * Assigns each SemanticColumnRole its highest-scoring distinct header if similarity >= threshold.
 * Uses global descending score greedy matching so two roles never claim the same header.
 */
export function assignSemanticColumnRoles(
  headers: string[],
  headerVectors: ArrayLike<number>[],
  prototypeVectorsByRole: Record<SemanticColumnRole, ArrayLike<number>[]>,
  threshold = SEMANTIC_SIMILARITY_THRESHOLD,
): {
  mapping: Partial<Record<SemanticColumnRole, string>>;
  confidenceByRole: Partial<Record<SemanticColumnRole, number>>;
} {
  const roles = Object.keys(SEMANTIC_ROLE_PROTOTYPES) as SemanticColumnRole[];
  const candidates: Array<{ role: SemanticColumnRole; header: string; score: number }> = [];

  for (const role of roles) {
    const protoVecs = prototypeVectorsByRole[role] ?? [];
    if (protoVecs.length === 0) continue;
    for (let hIdx = 0; hIdx < headers.length; hIdx++) {
      const hVec = headerVectors[hIdx];
      if (!hVec) continue;
      let bestScore = -1;
      for (const pVec of protoVecs) {
        const sim = dotProduct(hVec, pVec);
        if (sim > bestScore) bestScore = sim;
      }
      if (bestScore >= threshold) {
        candidates.push({
          role,
          header: headers[hIdx],
          score: Number(bestScore.toFixed(4)),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const mapping: Partial<Record<SemanticColumnRole, string>> = {};
  const confidenceByRole: Partial<Record<SemanticColumnRole, number>> = {};
  const usedHeaders = new Set<string>();
  const assignedRoles = new Set<SemanticColumnRole>();

  for (const cand of candidates) {
    if (assignedRoles.has(cand.role) || usedHeaders.has(cand.header)) continue;
    mapping[cand.role] = cand.header;
    confidenceByRole[cand.role] = cand.score;
    assignedRoles.add(cand.role);
    usedHeaders.add(cand.header);
  }

  return { mapping, confidenceByRole };
}

type FeatureExtractionOutput = {
  tolist: () => number[][];
};

type FeatureExtractorFn = (
  texts: string[],
  options?: { pooling?: 'mean' | 'cls' | 'none'; normalize?: boolean },
) => Promise<FeatureExtractionOutput>;

let extractorPromise: Promise<FeatureExtractorFn> | null = null;
let prototypeCachePromise: Promise<Record<SemanticColumnRole, number[][]>> | null = null;

async function getOrCreateExtractor(onStatus?: (msg: string) => void): Promise<FeatureExtractorFn> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      onStatus?.('Loading on-device model (cached after first use)...');
      // Strict lazy-load: @huggingface/transformers is NEVER imported at module top-level.
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;

      const extractor = await pipeline('feature-extraction', SEMANTIC_MODEL_ID, {
        dtype: 'q8',
        progress_callback: (info: { status?: string; progress?: number }) => {
          if (info?.status === 'progress' && typeof info.progress === 'number') {
            onStatus?.(
              `Loading on-device model (${Math.round(info.progress)}%, cached after first use)...`,
            );
          } else if (info?.status === 'ready') {
            onStatus?.('On-device model ready — matching column names...');
          }
        },
      });

      return extractor as unknown as FeatureExtractorFn;
    })().catch((err) => {
      extractorPromise = null;
      throw err;
    });
  }
  return extractorPromise;
}

async function getPrototypeVectors(
  extractor: FeatureExtractorFn,
): Promise<Record<SemanticColumnRole, number[][]>> {
  if (!prototypeCachePromise) {
    prototypeCachePromise = (async () => {
      const roles = Object.keys(SEMANTIC_ROLE_PROTOTYPES) as SemanticColumnRole[];
      const flatPhrases: string[] = [];
      const slices: Array<{ role: SemanticColumnRole; start: number; count: number }> = [];

      for (const role of roles) {
        const phrases = SEMANTIC_ROLE_PROTOTYPES[role];
        slices.push({ role, start: flatPhrases.length, count: phrases.length });
        flatPhrases.push(...phrases);
      }

      const output = await extractor(flatPhrases, { pooling: 'mean', normalize: true });
      const vectors = output.tolist();

      const byRole = {} as Record<SemanticColumnRole, number[][]>;
      for (const slice of slices) {
        byRole[slice.role] = vectors.slice(slice.start, slice.start + slice.count);
      }
      return byRole;
    })().catch((err) => {
      prototypeCachePromise = null;
      throw err;
    });
  }
  return prototypeCachePromise;
}

/**
 * Classifies sanitized spreadsheet column headers on-device using Xenova/all-MiniLM-L6-v2.
 * Never receives trade rows, rupee amounts, or PII.
 */
export async function suggestBrokerColumnMappingOnDevice(
  rawHeaders: string[],
  onStatus?: (msg: string) => void,
): Promise<SemanticMappingSuggestion> {
  const sanitizedHeaders = sanitizeSemanticHeaders(rawHeaders);
  if (sanitizedHeaders.length === 0) {
    return {
      mapping: {},
      confidenceByRole: {},
      modelId: SEMANTIC_MODEL_ID,
    };
  }

  const extractor = await getOrCreateExtractor(onStatus);
  onStatus?.('Comparing headers locally in your browser...');

  const [headerOut, prototypeVectorsByRole] = await Promise.all([
    extractor(sanitizedHeaders, { pooling: 'mean', normalize: true }),
    getPrototypeVectors(extractor),
  ]);
  const headerVectors = headerOut.tolist();

  const { mapping, confidenceByRole } = assignSemanticColumnRoles(
    sanitizedHeaders,
    headerVectors,
    prototypeVectorsByRole,
    SEMANTIC_SIMILARITY_THRESHOLD,
  );

  return {
    mapping,
    confidenceByRole,
    modelId: SEMANTIC_MODEL_ID,
  };
}
