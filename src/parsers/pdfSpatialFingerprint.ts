import type { PdfTextItem } from './form16Parser';

export interface SpatialCellCandidate {
  page: number;
  rowBucket: number; // 0..39 normalized vertical band
  colBucket: number; // 0..23 normalized horizontal band
  numericValue: number;
}

export interface SpatialAnchorCandidate {
  token: string;
  page: number;
  rowBucket: number;
  colBucket: number;
}

export interface PdfSpatialProfile {
  layoutSignature: string; // e.g. "sp1_a9f4c21e"
  pageCount: number;
  numericCells: SpatialCellCandidate[];
  anchors: SpatialAnchorCandidate[];
}

const STATIC_ANCHOR_PATTERNS: Array<{ token: string; re: RegExp }> = [
  { token: '17(1)', re: /\b17\s*\(\s*1\s*\)/i },
  { token: '17(2)', re: /\b17\s*\(\s*2\s*\)/i },
  { token: '10(13a)', re: /\b10\s*\(\s*13a\s*\)/i },
  { token: '16(iii)', re: /\b16\s*\(\s*iii\s*\)/i },
  { token: '80ccd(2)', re: /\b80\s*ccd\s*\(\s*2\s*\)/i },
  { token: '80c', re: /\b80c\b/i },
  { token: '80d', re: /\b80d\b/i },
  { token: '111a', re: /\b111a\b/i },
  { token: '112a', re: /\b112a\b/i },
  { token: 'tds', re: /\btds\b/i },
];

const MAX_PAGES_INDEXED = 6;
const MAX_STRUCTURAL_CELLS_PER_PAGE = 180;
const FALLBACK_MAX_X = 600;
const FALLBACK_MAX_Y = 850;
const ROW_BUCKETS = 40;
const COL_BUCKETS = 24;

function parseIndianSpatialNumber(raw: string): number | null {
  const trimmed = (raw || '').trim();
  if (!trimmed || !/\d/.test(trimmed)) return null;
  const sanitized = trimmed
    .replace(/^(?:rs\.?|inr)\s*/i, '')
    .replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '')
    .replace(/^\((.+)\)$/, '-$1');
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(sanitized)) return null;
  const num = Number(sanitized);
  if (!Number.isFinite(num) || Math.abs(num) > 10_00_00_00_000) return null;
  return Math.round(num);
}

/**
 * Deterministic 32-bit FNV-1a hex hash prefixed with "sp1_".
 */
function fnv1aHashHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `sp1_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Builds a strict zero-PII 2D spatial layout fingerprint from PDF text items.
 * Never retains raw text strings, names, PANs, or ISINs in the structural signature.
 */
export function buildPdfSpatialProfile(items: PdfTextItem[]): PdfSpatialProfile {
  const pageBounds = new Map<number, { maxX: number; maxY: number }>();
  const pageItems = new Map<number, PdfTextItem[]>();

  for (const item of items) {
    const p = item.page;
    if (!Number.isFinite(p) || p < 1 || p > MAX_PAGES_INDEXED) continue;
    const str = (item.str || '').trim();
    if (!str) continue;

    let bucket = pageItems.get(p);
    if (!bucket) {
      bucket = [];
      pageItems.set(p, bucket);
    }
    bucket.push(item);

    const bounds = pageBounds.get(p) ?? { maxX: 0, maxY: 0 };
    if (Number.isFinite(item.x) && item.x > bounds.maxX) bounds.maxX = item.x;
    if (Number.isFinite(item.y) && item.y > bounds.maxY) bounds.maxY = item.y;
    pageBounds.set(p, bounds);
  }

  const sortedPages = Array.from(pageItems.keys()).sort((a, b) => a - b);
  const pageFingerprints: string[] = [];
  const numericCells: SpatialCellCandidate[] = [];
  const anchors: SpatialAnchorCandidate[] = [];
  const seenAnchors = new Set<string>();

  for (const page of sortedPages) {
    const bounds = pageBounds.get(page);
    const maxX = bounds && bounds.maxX > 10 ? bounds.maxX : FALLBACK_MAX_X;
    const maxY = bounds && bounds.maxY > 10 ? bounds.maxY : FALLBACK_MAX_Y;
    const structuralSet = new Set<string>();

    for (const item of pageItems.get(page) ?? []) {
      const colBucket = Math.min(
        COL_BUCKETS - 1,
        Math.max(0, Math.floor((item.x / maxX) * COL_BUCKETS)),
      );
      const rowBucket = Math.min(
        ROW_BUCKETS - 1,
        Math.max(0, Math.floor((item.y / maxY) * ROW_BUCKETS)),
      );

      const parsed = parseIndianSpatialNumber(item.str);
      const kind: 'NUM' | 'LBL' = parsed !== null ? 'NUM' : 'LBL';

      if (structuralSet.size < MAX_STRUCTURAL_CELLS_PER_PAGE) {
        structuralSet.add(`${page}:${rowBucket}:${colBucket}:${kind}`);
      }

      if (parsed !== null && parsed > 0) {
        numericCells.push({
          page,
          rowBucket,
          colBucket,
          numericValue: parsed,
        });
      }

      for (const spec of STATIC_ANCHOR_PATTERNS) {
        if (spec.re.test(item.str)) {
          const anchorKey = `${spec.token}:${page}:${rowBucket}:${colBucket}`;
          if (!seenAnchors.has(anchorKey)) {
            seenAnchors.add(anchorKey);
            anchors.push({ token: spec.token, page, rowBucket, colBucket });
          }
        }
      }
    }

    const sortedTokens = Array.from(structuralSet).sort();
    pageFingerprints.push(sortedTokens.join('|'));
  }

  const layoutSignature =
    pageFingerprints.length > 0
      ? fnv1aHashHex(pageFingerprints.join('||'))
      : fnv1aHashHex('empty');

  return {
    layoutSignature,
    pageCount: sortedPages.length,
    numericCells,
    anchors,
  };
}

/**
 * Looks up a numeric cell value by relative static anchor offset first (immune to header/logo shifts),
 * then falls back to exact (page, rowBucket, colBucket) and +/- 1 rowBucket tolerance.
 */
export function lookupSpatialCellValue(
  profile: PdfSpatialProfile,
  target: {
    page: number;
    rowBucket: number;
    colBucket: number;
    anchorText?: string;
    dRow?: number;
    dCol?: number;
  },
): number | null {
  if (
    target.anchorText &&
    Number.isInteger(target.dRow) &&
    Number.isInteger(target.dCol) &&
    profile.anchors?.length
  ) {
    const matchingAnchors = profile.anchors.filter(
      (a) => a.page === target.page && a.token === target.anchorText,
    );
    for (const anchor of matchingAnchors) {
      const targetRow = anchor.rowBucket + (target.dRow as number);
      const targetCol = anchor.colBucket + (target.dCol as number);
      const anchoredCell = profile.numericCells.find(
        (c) =>
          c.page === target.page &&
          c.rowBucket === targetRow &&
          c.colBucket === targetCol,
      );
      if (anchoredCell) return anchoredCell.numericValue;
    }
  }

  const exact = profile.numericCells.find(
    (c) =>
      c.page === target.page &&
      c.rowBucket === target.rowBucket &&
      c.colBucket === target.colBucket,
  );
  if (exact) return exact.numericValue;

  const neighbor = profile.numericCells.find(
    (c) =>
      c.page === target.page &&
      c.colBucket === target.colBucket &&
      Math.abs(c.rowBucket - target.rowBucket) === 1,
  );
  return neighbor ? neighbor.numericValue : null;
}

/**
 * Reverse-matches a user-corrected numeric value back to a quantized spatial grid cell,
 * attaching the nearest static anchor on the same page for row-shift-immune extraction.
 */
export function findMatchingSpatialCell(
  profile: PdfSpatialProfile,
  editedValue: number,
): {
  page: number;
  rowBucket: number;
  colBucket: number;
  anchorText?: string;
  dRow?: number;
  dCol?: number;
} | null {
  const targetVal = Math.round(editedValue);
  if (!Number.isFinite(targetVal) || targetVal <= 0) return null;

  const matches = profile.numericCells.filter(
    (c) => Math.round(c.numericValue) === targetVal,
  );
  if (matches.length === 0 || matches.length > 2) return null;

  const picked = matches[0];
  const result: {
    page: number;
    rowBucket: number;
    colBucket: number;
    anchorText?: string;
    dRow?: number;
    dCol?: number;
  } = {
    page: picked.page,
    rowBucket: picked.rowBucket,
    colBucket: picked.colBucket,
  };

  const pageAnchors = (profile.anchors ?? []).filter((a) => a.page === picked.page);
  if (pageAnchors.length > 0) {
    let nearest = pageAnchors[0];
    let bestDist =
      Math.abs(picked.rowBucket - nearest.rowBucket) +
      Math.abs(picked.colBucket - nearest.colBucket);
    for (let i = 1; i < pageAnchors.length; i++) {
      const a = pageAnchors[i];
      const dist =
        Math.abs(picked.rowBucket - a.rowBucket) + Math.abs(picked.colBucket - a.colBucket);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = a;
      }
    }
    const dRow = picked.rowBucket - nearest.rowBucket;
    const dCol = picked.colBucket - nearest.colBucket;
    if (dRow >= -39 && dRow <= 39 && dCol >= -23 && dCol <= 23) {
      result.anchorText = nearest.token;
      result.dRow = dRow;
      result.dCol = dCol;
    }
  }

  return result;
}
