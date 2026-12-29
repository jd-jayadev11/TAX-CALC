import type { PdfTextItem } from './form16Parser';

export const SCANNED_PDF_MIN_TEXT_ITEMS = 15;
export const SCANNED_PDF_MAX_OCR_PAGES = 6;
export const SCANNED_PDF_OCR_SCALE = 2.0;
export const SCANNED_PDF_OCR_NOTE = 'Scanned PDF read via on-device OCR';

export interface OcrBbox {
  x0: number;
  y0: number;
  x1?: number;
  y1?: number;
}

export interface OcrWordLike {
  text?: string;
  bbox?: OcrBbox;
}

export interface OcrLineLike {
  text?: string;
  bbox?: OcrBbox;
  words?: OcrWordLike[];
}

export interface OcrPageDataLike {
  lines?: OcrLineLike[];
  words?: OcrWordLike[];
}

/**
 * Returns true when PDF.js native text extraction yielded too few items,
 * indicating a scanned / image-only PDF that should fall back to on-device OCR.
 */
export function shouldUseOcrFallback(items: Pick<PdfTextItem, 'str'>[]): boolean {
  const nonEmptyCount = items.filter((item) => (item.str || '').trim().length > 0).length;
  return nonEmptyCount < SCANNED_PDF_MIN_TEXT_ITEMS;
}

/**
 * Converts Tesseract.js OCR output coordinates (origin top-left, scaled by `scale`)
 * into unscaled PDF coordinate space (origin bottom-left, higher Y = higher on page)
 * expected by `reconstructLinesFromPdfItems`.
 */
export function convertOcrPageToPdfItems(
  data: OcrPageDataLike | null | undefined,
  pageNum: number,
  viewportHeight: number,
  scale: number = SCANNED_PDF_OCR_SCALE,
): PdfTextItem[] {
  if (!data) return [];
  const safeScale = scale > 0 ? scale : 1;
  const toPdfX = (x0: number) => x0 / safeScale;
  const toPdfY = (y0: number) => (viewportHeight - y0) / safeScale;

  const items: PdfTextItem[] = [];

  if (Array.isArray(data.lines) && data.lines.length > 0) {
    for (const line of data.lines) {
      const linePdfY =
        line?.bbox && Number.isFinite(line.bbox.y0) ? toPdfY(line.bbox.y0) : null;

      if (Array.isArray(line?.words) && line.words.length > 0) {
        for (const word of line.words) {
          const text = (word?.text || '').replace(/\s+/g, ' ').trim();
          if (!text || !word?.bbox) continue;
          const x = toPdfX(word.bbox.x0);
          // Use the line baseline Y so slightly skewed scan words remain grouped together
          const y = linePdfY !== null ? linePdfY : toPdfY(word.bbox.y0);
          items.push({ str: text, x, y, page: pageNum });
        }
      } else {
        const text = (line?.text || '').replace(/\s+/g, ' ').trim();
        if (!text || !line?.bbox) continue;
        items.push({
          str: text,
          x: toPdfX(line.bbox.x0),
          y: linePdfY !== null ? linePdfY : toPdfY(line.bbox.y0),
          page: pageNum,
        });
      }
    }
    if (items.length > 0) return items;
  }

  if (Array.isArray(data.words) && data.words.length > 0) {
    for (const word of data.words) {
      const text = (word?.text || '').replace(/\s+/g, ' ').trim();
      if (!text || !word?.bbox) continue;
      items.push({
        str: text,
        x: toPdfX(word.bbox.x0),
        y: toPdfY(word.bbox.y0),
        page: pageNum,
      });
    }
  }

  return items;
}

/**
 * Dynamically loads tesseract.js only when a scanned image PDF is encountered,
 * renders up to the first 6 pages to an offscreen canvas at 2.0x scale,
 * extracts bounding-box text items 100% locally in browser RAM, and frees memory in `finally`.
 */
export async function extractOcrTextItemsFromPdf(
  pdfDoc: any,
  onProgress?: (pct: number) => void,
): Promise<PdfTextItem[]> {
  if (typeof document === 'undefined' || !pdfDoc) {
    return [];
  }

  const totalPages = Math.min(Number(pdfDoc.numPages) || 0, SCANNED_PDF_MAX_OCR_PAGES);
  if (totalPages <= 0) return [];

  const emitProgress = (pct: number) => {
    if (!onProgress) return;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    onProgress(clamped);
  };

  emitProgress(2);

  let currentPageIndex = 0;
  let lastPct = 2;
  const reportSafe = (pct: number) => {
    const clamped = Math.max(lastPct, Math.min(100, Math.round(pct)));
    lastPct = clamped;
    emitProgress(clamped);
  };

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text' && Number.isFinite(message.progress)) {
        const pageSlice = 90 / totalPages;
        const pct = 5 + currentPageIndex * pageSlice + message.progress * pageSlice;
        reportSafe(pct);
      } else if (message.status === 'loading language traineddata' || message.status === 'initializing api') {
        reportSafe(Math.min(5, Math.max(lastPct, Math.round((message.progress || 0) * 5))));
      }
    },
  });

  const canvas = document.createElement('canvas');
  const allOcrItems: PdfTextItem[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      currentPageIndex = pageNum - 1;
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: SCANNED_PDF_OCR_SCALE });

      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      // pdfjs-dist v6 accepts `{ canvas, viewport }` directly (and falls back cleanly via canvasContext if null).
      await page.render({
        canvas,
        viewport,
      }).promise;

      const result = await worker.recognize(canvas);
      const pageItems = convertOcrPageToPdfItems(
        result?.data as OcrPageDataLike | undefined,
        pageNum,
        viewport.height,
        SCANNED_PDF_OCR_SCALE,
      );
      allOcrItems.push(...pageItems);

      const pageSlice = 90 / totalPages;
      reportSafe(5 + pageNum * pageSlice);
    }

    reportSafe(100);
    return allOcrItems;
  } finally {
    // Release canvas backing store memory and terminate OCR worker unconditionally.
    canvas.width = 0;
    canvas.height = 0;
    await worker.terminate().catch(() => undefined);
  }
}
