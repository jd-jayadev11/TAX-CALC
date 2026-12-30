import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brain,
  CheckCircle2,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  Lock,
  Pencil,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { EntityType, NavTabId, TaxInputState } from '../../engine/types';
import { ImportedFileRecord } from '../../state/vault';
import { formatINR } from '../../utils/formatters';
import {
  applySmartCrossSourceDeduplication,
  auditImportPreviewAnomalies,
  ImportMergeMode,
  ImportTargetField,
  ParsedImportPreview,
} from '../../parsers/types';
import {
  computeHeaderSignature,
  getLearnedParserCount,
  loadLearnedParsers,
  recordLearnedForm16Anchor,
  recordLearnedJsonCode,
  recordLearnedPdfSpatialRule,
  recordLearnedSheetMapping,
  recordParserRuleOutcome,
  syncLearnedParsersWithCloud,
} from '../../parsers/learnedParserRegistry';
import { findMatchingSpatialCell } from '../../parsers/pdfSpatialFingerprint';
import type { SemanticMappingSuggestion } from '../../parsers/localSemanticClassifier';
import {
  createSampleForm16Preview,
  parseForm16PdfFile,
} from '../../parsers/form16Parser';
import {
  applyCustomColumnMapping,
  createSampleCamsKfintechPreview,
  createSampleGrowwPreview,
  CustomColumnMapping,
  GUIDED_PORTAL_LINKS,
  parseBrokerOrMutualFundPdfFile,
  parseUniversalBrokerBuffer,
  UnrecognizedSheetData,
} from '../../parsers/universalBrokerParser';
import {
  createSampleAisPreview,
  extractFirstSupportedFileFromZip,
  parseAisJsonText,
  parseAisOr26AsPdfFile,
  parseForm26AsText,
} from '../../parsers/aisParser';
import {
  createSampleItdPrefillAndCflPreview,
  parseItdItrJsonText,
} from '../../parsers/itrJsonParser';

interface ImportHubModuleProps {
  activeProfileName: string;
  entityType: EntityType;
  taxState: TaxInputState;
  importedFiles: ImportedFileRecord[];
  onApplyImport: (
    preview: ParsedImportPreview,
    selectedIds: Set<string>,
    mode: ImportMergeMode,
  ) => void;
  onRemoveImportedFile?: (hash: string) => void;
  undoableImportLabel?: string | null;
  onUndoLastImport?: () => void;
  onNavigateTab: (tab: NavTabId) => void;
  launchedFile?: File | null;
  onConsumedLaunchedFile?: () => void;
}

export function ImportHubModule({
  activeProfileName,
  entityType,
  taxState,
  importedFiles,
  onApplyImport,
  onRemoveImportedFile,
  undoableImportLabel = null,
  onUndoLastImport,
  onNavigateTab,
  launchedFile = null,
  onConsumedLaunchedFile,
}: ImportHubModuleProps) {
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mergeMode, setMergeMode] = useState<ImportMergeMode>('replace');
  const [busySource, setBusySource] = useState<'form16' | 'broker' | 'itd' | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [dragOverCard, setDragOverCard] = useState<'form16' | 'broker' | 'itd' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [appliedInfo, setAppliedInfo] = useState<{
    count: number;
    mode: ImportMergeMode;
    sourceTitle: string;
    jumpTab: NavTabId;
  } | null>(null);
  const [parserRuleCount, setParserRuleCount] = useState<number>(() => getLearnedParserCount());
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [editedRowIds, setEditedRowIds] = useState<Set<string>>(new Set());
  const [chosenUnmappedTargets, setChosenUnmappedTargets] = useState<Record<string, ImportTargetField>>({});

  useEffect(() => {
    let active = true;
    void syncLearnedParsersWithCloud().then((store) => {
      if (active) setParserRuleCount(getLearnedParserCount(store));
    });
    return () => {
      active = false;
    };
  }, []);

  // Encrypted Form 16, Broker/CAMS/KFintech CAS, or AIS/TIS/26AS PDF unlock state
  const [lockedPdfFile, setLockedPdfFile] = useState<File | null>(null);
  const [lockedPdfSource, setLockedPdfSource] = useState<'form16' | 'broker' | 'itd'>('form16');
  const [pdfPassword, setPdfPassword] = useState('');
  const [incorrectPassword, setIncorrectPassword] = useState(false);

  // Universal 30-Second Custom Column Mapper fallback state
  const [unrecognizedSheet, setUnrecognizedSheet] = useState<UnrecognizedSheetData | null>(null);
  const [colMapping, setColMapping] = useState<CustomColumnMapping>({
    assetTypeCol: -1,
    defaultAssetType: 'equity-stcg',
    dateOrBucketCol: -1,
    netGainLossCol: 0,
    quarterCol: -1,
  });
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticStatus, setSemanticStatus] = useState<string | null>(null);
  const [semanticSuggestion, setSemanticSuggestion] = useState<SemanticMappingSuggestion | null>(null);

  const form16InputRef = useRef<HTMLInputElement | null>(null);
  const brokerInputRef = useRef<HTMLInputElement | null>(null);
  const itdInputRef = useRef<HTMLInputElement | null>(null);

  const checkDuplicateGuard = (nextPreview: ParsedImportPreview): string | null => {
    if (nextPreview.fileHash) {
      const exactMatch = importedFiles.find((f) => f.hash === nextPreview.fileHash);
      if (exactMatch) {
        return `DUPLICATE STATEMENT DETECTED: "${exactMatch.fileName}" (${exactMatch.broker}) with the identical SHA-256 fingerprint was already imported into ${activeProfileName}. Switch to REPLACE or discard to avoid double-counting.`;
      }
    }
    if (nextPreview.containsMutualFunds) {
      const priorMf = importedFiles.find((f) => f.hasMutualFunds);
      if (priorMf) {
        return `MUTUAL FUND FOLIO OVERLAP CHECK: "${priorMf.fileName}" (${priorMf.broker}) already imported Mutual Fund gains into ${activeProfileName}. Uncheck overlapping MF rows before using ADD TO EXISTING to prevent double-counting Broker + CAMS/KFintech folios.`;
      }
    }
    return null;
  };

  const loadPreview = (rawPreview: ParsedImportPreview) => {
    const dedupedPreview = applySmartCrossSourceDeduplication(rawPreview, taxState);
    setPreview(dedupedPreview);
    setSelectedIds(new Set(dedupedPreview.rows.filter((r) => r.selected).map((r) => r.id)));
    setDuplicateWarning(checkDuplicateGuard(dedupedPreview));
    setErrorMsg(null);
    setAppliedInfo(null);
    setLockedPdfFile(null);
    setPdfPassword('');
    setIncorrectPassword(false);
    setUnrecognizedSheet(null);
    setSemanticStatus(null);
    setSemanticSuggestion(null);
    setEditedRowIds(new Set());
  };

  const routeToCard = (card: 'form16' | 'broker' | 'itd', file: File) => {
    if (card === 'form16') void processForm16File(file);
    else if (card === 'broker') void processBrokerPdfFile(file);
    else void processItdPdfFile(file);
  };

  const routeDroppedFileByContent = async (
    file: File,
    fallbackCard: 'form16' | 'broker' | 'itd',
  ) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      void processBrokerSheetFile(file);
      return;
    }
    if (lower.endsWith('.json') || lower.endsWith('.zip') || lower.endsWith('.txt')) {
      void processItdFile(file);
      return;
    }
    if (lower.endsWith('.csv')) {
      try {
        const sample = await file.slice(0, 2048).text();
        if (
          sample.includes('^') ||
          sample.includes('|') ||
          /part[-\s]*i\b|challan\s*280|form\s*26as/i.test(sample)
        ) {
          void processItdFile(file);
        } else {
          void processBrokerSheetFile(file);
        }
      } catch {
        void processBrokerSheetFile(file);
      }
      return;
    }
    if (lower.endsWith('.pdf')) {
      try {
        const [pdfjs, workerUrlModule] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrlModule.default;
        const arrayBuffer = await file.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
        const pdfDoc = await loadingTask.promise;
        try {
          const page = await pdfDoc.getPage(1);
          const textContent = await page.getTextContent();
          const page1Text = textContent.items
            .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
            .join(' ');
          if (/form\s*no\.?\s*16|section\s*17\s*\(\s*1\s*\)|certificate\s+under\s+section\s*203/i.test(page1Text)) {
            void processForm16File(file);
          } else if (/annual\s+information\s+statement|taxpayer\s+information\s+summary|form\s*26as|sft-\d+|tds-39[234]/i.test(page1Text)) {
            void processItdPdfFile(file);
          } else if (/cams|kfintech|karvy|mutual\s*fund|capital\s*gain|folio\s*no/i.test(page1Text)) {
            void processBrokerPdfFile(file);
          } else {
            routeToCard(fallbackCard, file);
          }
        } finally {
          await loadingTask.destroy().catch(() => undefined);
        }
      } catch (err: unknown) {
        const name = (err as { name?: string } | null)?.name;
        if (name === 'PasswordException') {
          routeToCard(fallbackCard, file);
          return;
        }
        routeToCard(fallbackCard, file);
      }
      return;
    }

    setErrorMsg(
      'Unsupported file format. Please drop a .PDF, .XLSX, .XLS, .CSV, .JSON, .ZIP, or .TXT file.',
    );
  };

  const makeDropHandlers = (card: 'form16' | 'broker' | 'itd') => ({
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragOverCard !== card) setDragOverCard(card);
    },
    onDragLeave: (e: React.DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setDragOverCard(null);
      }
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverCard(null);
      const file = e.dataTransfer.files?.[0];
      if (!file) return;
      void routeDroppedFileByContent(file, card);
    },
  });

  const processForm16File = async (file: File, password?: string) => {
    setBusySource('form16');
    setOcrProgress(null);
    setErrorMsg(null);
    setAppliedInfo(null);
    try {
      const outcome = await parseForm16PdfFile(file, password, (pct) => setOcrProgress(pct));
      if (outcome.status === 'ok') {
        loadPreview(outcome.preview);
      } else if (outcome.status === 'needs-password') {
        setLockedPdfFile(file);
        setLockedPdfSource('form16');
        setIncorrectPassword(outcome.incorrectPassword);
        setPreview(null);
      } else {
        setErrorMsg(outcome.message);
      }
    } finally {
      setOcrProgress(null);
      setBusySource(null);
    }
  };

  const handleForm16Upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processForm16File(file);
  };

  const processBrokerPdfFile = async (file: File, password?: string) => {
    setBusySource('broker');
    setOcrProgress(null);
    setErrorMsg(null);
    setAppliedInfo(null);
    setUnrecognizedSheet(null);
    try {
      const outcome = await parseBrokerOrMutualFundPdfFile(file, password, (pct) => setOcrProgress(pct));
      if (outcome.status === 'ok') {
        loadPreview(outcome.preview);
      } else if (outcome.status === 'needs-password') {
        setLockedPdfFile(file);
        setLockedPdfSource('broker');
        setIncorrectPassword(outcome.incorrectPassword);
        setPreview(null);
      } else if (outcome.status === 'error') {
        setErrorMsg(outcome.message);
      }
    } catch {
      setErrorMsg('Unable to read Broker/CAMS/KFintech PDF locally. Verify password or drop the .xlsx version.');
    } finally {
      setOcrProgress(null);
      setBusySource(null);
    }
  };

  const handleUnlockPdfSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockedPdfFile || !pdfPassword.trim()) return;
    if (lockedPdfSource === 'broker') {
      await processBrokerPdfFile(lockedPdfFile, pdfPassword.trim());
    } else if (lockedPdfSource === 'itd') {
      await processItdPdfFile(lockedPdfFile, pdfPassword.trim());
    } else {
      await processForm16File(lockedPdfFile, pdfPassword.trim());
    }
  };

  const processBrokerSheetFile = async (file: File) => {
    setBusySource('broker');
    setErrorMsg(null);
    setAppliedInfo(null);
    setUnrecognizedSheet(null);
    try {
      const outcome = await parseUniversalBrokerBuffer(await file.arrayBuffer(), file.name);

      if (outcome.status === 'ok') {
        loadPreview(outcome.preview);
      } else if (outcome.status === 'needs-mapping') {
        setPreview(null);
        setUnrecognizedSheet(outcome.unrecognized);
        setSemanticStatus(null);
        setSemanticSuggestion(null);
        const hdrs = outcome.unrecognized.headers;
        const guessGain = hdrs.findIndex((h) => /gain|profit|p&l|pnl|net/i.test(h));
        const guessDate = hdrs.findIndex((h) => /date|term|bucket|holding/i.test(h));
        const guessAsset = hdrs.findIndex((h) => /asset|type|category|segment|scheme/i.test(h));
        const guessQuarter = hdrs.findIndex((h) => /quarter|qtr|period/i.test(h));
        setColMapping({
          assetTypeCol: guessAsset,
          defaultAssetType: 'equity-stcg',
          dateOrBucketCol: guessDate,
          netGainLossCol: guessGain >= 0 ? guessGain : Math.max(0, hdrs.length - 1),
          quarterCol: guessQuarter,
        });
      } else if (outcome.status === 'needs-password') {
        setLockedPdfFile(file);
        setLockedPdfSource('broker');
        setIncorrectPassword(outcome.incorrectPassword);
        setPreview(null);
      } else {
        setErrorMsg(outcome.message);
      }
    } catch {
      setErrorMsg(
        'Unable to read statement locally. Ensure it is a valid .xlsx, .csv, or CAMS/KFintech .pdf file.',
      );
    } finally {
      setBusySource(null);
    }
  };

  const handleUniversalBrokerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      await processBrokerPdfFile(file);
      return;
    }
    await processBrokerSheetFile(file);
  };

  const handleDeepSmartRead = async () => {
    if (!unrecognizedSheet || semanticLoading) return;
    setSemanticLoading(true);
    setSemanticStatus('Loading on-device model (cached after first use)...');
    setSemanticSuggestion(null);
    try {
      const { suggestBrokerColumnMappingOnDevice } = await import(
        '../../parsers/localSemanticClassifier'
      );
      const suggestion = await suggestBrokerColumnMappingOnDevice(
        unrecognizedSheet.headers,
        (msg) => setSemanticStatus(msg),
      );
      setSemanticSuggestion(suggestion);

      const headers = unrecognizedSheet.headers;
      const findIdx = (label?: string) => (label ? headers.indexOf(label) : -1);

      const pnlIdx = findIdx(suggestion.mapping.pnlCol);
      const buyValIdx = findIdx(suggestion.mapping.buyValueCol);
      const sellValIdx = findIdx(suggestion.mapping.sellValueCol);
      const buyDateIdx = findIdx(suggestion.mapping.buyDateCol);
      const sellDateIdx = findIdx(suggestion.mapping.sellDateCol);
      const holdingIdx = findIdx(suggestion.mapping.holdingDaysCol);
      const assetIdx = findIdx(suggestion.mapping.assetCol);

      setColMapping((prev) => ({
        ...prev,
        netGainLossCol:
          pnlIdx >= 0
            ? pnlIdx
            : sellValIdx >= 0
              ? sellValIdx
              : buyValIdx >= 0
                ? buyValIdx
                : prev.netGainLossCol,
        dateOrBucketCol:
          sellDateIdx >= 0
            ? sellDateIdx
            : buyDateIdx >= 0
              ? buyDateIdx
              : holdingIdx >= 0
                ? holdingIdx
                : prev.dateOrBucketCol,
        assetTypeCol: assetIdx >= 0 ? assetIdx : prev.assetTypeCol,
      }));

      const matchedCount = Object.keys(suggestion.mapping).length;
      if (matchedCount > 0) {
        setSemanticStatus(
          `Auto-matched ${matchedCount} ${matchedCount === 1 ? 'column' : 'columns'} on device — review below and click Apply`,
        );
      } else {
        setSemanticStatus(
          'No confident semantic matches found — select your columns manually below.',
        );
      }
    } catch {
      setSemanticStatus(
        'Could not load the optional local model right now — select your columns manually below.',
      );
    } finally {
      setSemanticLoading(false);
    }
  };

  const handleApplyCustomMapper = () => {
    if (!unrecognizedSheet) return;
    const mappedPreview = applyCustomColumnMapping(unrecognizedSheet, colMapping);
    const sig = unrecognizedSheet.headerSignature || computeHeaderSignature(unrecognizedSheet.headers);
    if (sig) {
      const headers = unrecognizedSheet.headers;
      const sem = semanticSuggestion?.mapping;
      const store = recordLearnedSheetMapping({
        signature: sig,
        pnlCol: headers[colMapping.netGainLossCol],
        buyValueCol: sem?.buyValueCol,
        sellValueCol: sem?.sellValueCol,
        buyDateCol: sem?.buyDateCol,
        sellDateCol: colMapping.dateOrBucketCol >= 0 ? headers[colMapping.dateOrBucketCol] : sem?.sellDateCol,
        holdingDaysCol: sem?.holdingDaysCol,
        assetCol: colMapping.assetTypeCol >= 0 ? headers[colMapping.assetTypeCol] : sem?.assetCol,
      });
      setParserRuleCount(getLearnedParserCount(store));
      void syncLearnedParsersWithCloud().then((synced) => {
        setParserRuleCount(getLearnedParserCount(synced));
      });
    }
    setSemanticStatus(null);
    setSemanticSuggestion(null);
    loadPreview(mappedPreview);
  };

  const processItdPdfFile = async (file: File, password?: string) => {
    setBusySource('itd');
    setOcrProgress(null);
    setErrorMsg(null);
    setAppliedInfo(null);
    try {
      const outcome = await parseAisOr26AsPdfFile(file, password, (pct) => setOcrProgress(pct));
      if (outcome.status === 'ok') {
        loadPreview(outcome.preview);
      } else if (outcome.status === 'needs-password') {
        setLockedPdfFile(file);
        setLockedPdfSource('itd');
        setIncorrectPassword(outcome.incorrectPassword);
        setPreview(null);
      } else {
        setErrorMsg(outcome.message);
      }
    } catch {
      setErrorMsg('Unable to read AIS/TIS/Form 26AS PDF locally.');
    } finally {
      setOcrProgress(null);
      setBusySource(null);
    }
  };

  const processItdJsonText = (text: string, fileName: string): boolean => {
    const itdParsed = parseItdItrJsonText(text, fileName);
    if (itdParsed.ok) {
      loadPreview(itdParsed.preview);
      return true;
    }
    const aisParsed = parseAisJsonText(text, fileName);
    if (aisParsed.ok) {
      loadPreview(aisParsed.preview);
      return true;
    }
    return false;
  };

  const processItdFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      await processItdPdfFile(file);
      return;
    }

    setBusySource('itd');
    setErrorMsg(null);
    setAppliedInfo(null);
    try {
      if (lower.endsWith('.zip')) {
        const extracted = await extractFirstSupportedFileFromZip(await file.arrayBuffer());
        if (!extracted) {
          setErrorMsg('No supported .json, .pdf, .txt, or .csv file was found inside this .zip archive.');
          return;
        }
        const innerLower = extracted.name.toLowerCase();
        if (innerLower.endsWith('.pdf')) {
          const innerBuf = extracted.bytes.buffer.slice(
            extracted.bytes.byteOffset,
            extracted.bytes.byteOffset + extracted.bytes.byteLength,
          ) as ArrayBuffer;
          const innerPdf = new File([innerBuf], extracted.name, { type: 'application/pdf' });
          setBusySource(null);
          await processItdPdfFile(innerPdf);
          return;
        }
        const innerText = new TextDecoder().decode(extracted.bytes);
        if (innerLower.endsWith('.json')) {
          if (!processItdJsonText(innerText, extracted.name)) {
            setErrorMsg(`Unrecognized JSON structure inside ${extracted.name}.`);
          }
          return;
        }
        const txtParsed = parseForm26AsText(innerText, extracted.name);
        if (txtParsed.ok) {
          loadPreview(txtParsed.preview);
        } else {
          setErrorMsg(txtParsed.error);
        }
        return;
      }

      if (lower.endsWith('.txt') || lower.endsWith('.csv')) {
        const text = await file.text();
        const txtParsed = parseForm26AsText(text, file.name);
        if (txtParsed.ok) {
          loadPreview(txtParsed.preview);
        } else {
          setErrorMsg(txtParsed.error);
        }
        return;
      }

      const text = await file.text();
      if (!processItdJsonText(text, file.name)) {
        setErrorMsg(
          'Unrecognized ITD JSON structure. Drop an official AIS/TIS JSON, ITD Prefill JSON, or Prior-Year Filed ITR-2/ITR-3 JSON.',
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : undefined;
      setErrorMsg(msg || 'Unable to read ITD file locally.');
    } finally {
      setBusySource(null);
    }
  };

  const handleItdJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processItdFile(file);
  };

  // Consume OS PWA file_handlers / window.launchQueue files once into Verification Preview
  const lastConsumedLaunchedFileRef = useRef<File | null>(null);
  useEffect(() => {
    if (!launchedFile || lastConsumedLaunchedFileRef.current === launchedFile) return;
    lastConsumedLaunchedFileRef.current = launchedFile;
    onConsumedLaunchedFile?.();

    void routeDroppedFileByContent(launchedFile, 'form16');
  }, [launchedFile, onConsumedLaunchedFile]);

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const commitForm16RowEdit = (rowId: string) => {
    if (!preview) {
      setEditingRowId(null);
      return;
    }
    const parsedNum = Math.round(Number(editingValue.replace(/[₹,\s]/g, '')));
    setEditingRowId(null);
    if (!Number.isFinite(parsedNum) || parsedNum < 0) return;

    const targetRow = preview.rows.find((r) => r.id === rowId);
    if (!targetRow) return;

    const amountChanged = parsedNum !== targetRow.amount;
    if (amountChanged) {
      setEditedRowIds((prev) => {
        const next = new Set(prev);
        next.add(rowId);
        return next;
      });
    }

    setPreview({
      ...preview,
      rows: preview.rows.map((r) => (r.id === rowId ? { ...r, amount: parsedNum } : r)),
    });

    let shouldSyncAfterEdit = false;

    if (preview.source === 'form16') {
      const vendorTag = preview.meta?.vendorTag || 'GENERIC';
      const anchorKey = `${vendorTag}::${targetRow.targetField}`;
      const existingAnchor = loadLearnedParsers().form16Anchors[anchorKey];
      if (amountChanged && existingAnchor) {
        const demoted = recordParserRuleOutcome('form16Anchors', anchorKey, false);
        setParserRuleCount(getLearnedParserCount(demoted));
        shouldSyncAfterEdit = true;
      }

      if (preview.candidateLineMap) {
        const candidate = preview.candidateLineMap[targetRow.targetField];
        if (candidate && candidate.numbers.length > 0) {
          const firstVal = candidate.numbers[0];
          const lastVal = candidate.numbers[candidate.numbers.length - 1];
          let columnPick: 'first' | 'last' | null = null;
          if (parsedNum === firstVal) {
            columnPick = 'first';
          } else if (candidate.numbers.length > 1 && parsedNum === lastVal) {
            columnPick = 'last';
          }
          if (columnPick && (!existingAnchor || existingAnchor.columnPick !== columnPick || amountChanged)) {
            const store = recordLearnedForm16Anchor({
              vendorTag,
              anchorPhrase: candidate.anchorPhrase,
              targetField: targetRow.targetField,
              columnPick,
            });
            setParserRuleCount(getLearnedParserCount(store));
            shouldSyncAfterEdit = true;
          }
        }
      }
    }

    if (preview.spatialProfile && parsedNum > 0) {
      const spatialKey = `${preview.spatialProfile.layoutSignature}::${targetRow.targetField}`;
      const existingSpatial = loadLearnedParsers().pdfSpatial[spatialKey];
      if (amountChanged && existingSpatial) {
        const demoted = recordParserRuleOutcome('pdfSpatial', spatialKey, false);
        setParserRuleCount(getLearnedParserCount(demoted));
        shouldSyncAfterEdit = true;
      }
      const matchedCell = findMatchingSpatialCell(preview.spatialProfile, parsedNum);
      if (matchedCell) {
        const store = recordLearnedPdfSpatialRule(
          preview.spatialProfile.layoutSignature,
          targetRow.targetField,
          matchedCell,
        );
        setParserRuleCount(getLearnedParserCount(store));
        shouldSyncAfterEdit = true;
      }
    }

    if (shouldSyncAfterEdit) {
      void syncLearnedParsersWithCloud().then((synced) => {
        setParserRuleCount(getLearnedParserCount(synced));
      });
    }
  };

  const handleApply = () => {
    if (!preview) return;
    let shouldSyncParsers = false;
    const learnedStore = loadLearnedParsers();

    // Boost confidence for learned Form 16 anchor rules confirmed without edits
    if (preview.source === 'form16' && preview.meta?.vendorTag) {
      const vendorTag = preview.meta.vendorTag;
      const seenKeys = new Set<string>();
      for (const row of preview.rows) {
        if (!selectedIds.has(row.id) || row.informationalOnly || editedRowIds.has(row.id)) continue;
        const anchorKey = `${vendorTag}::${row.targetField}`;
        if (seenKeys.has(anchorKey)) continue;
        if (learnedStore.form16Anchors[anchorKey]) {
          seenKeys.add(anchorKey);
          const updated = recordParserRuleOutcome('form16Anchors', anchorKey, true);
          setParserRuleCount(getLearnedParserCount(updated));
          shouldSyncParsers = true;
        }
      }
    }

    // Boost confidence for learned broker sheet column signatures confirmed without edits
    if (
      (preview.source === 'universal-broker' || preview.source === 'zerodha') &&
      preview.meta?.headerSignature &&
      learnedStore.sheets[preview.meta.headerSignature]
    ) {
      const anyBrokerEdited = preview.rows.some(
        (r) => selectedIds.has(r.id) && !r.informationalOnly && editedRowIds.has(r.id),
      );
      const updated = recordParserRuleOutcome(
        'sheets',
        preview.meta.headerSignature,
        !anyBrokerEdited,
      );
      setParserRuleCount(getLearnedParserCount(updated));
      shouldSyncParsers = true;
    }

    // Boost confidence for learned 2D PDF spatial-grid rules confirmed without edits
    if (preview.spatialProfile) {
      const seenSpatialKeys = new Set<string>();
      for (const row of preview.rows) {
        if (!selectedIds.has(row.id) || row.informationalOnly || editedRowIds.has(row.id)) continue;
        const spatialKey = `${preview.spatialProfile.layoutSignature}::${row.targetField}`;
        if (seenSpatialKeys.has(spatialKey)) continue;
        if (learnedStore.pdfSpatial[spatialKey]) {
          seenSpatialKeys.add(spatialKey);
          const updated = recordParserRuleOutcome('pdfSpatial', spatialKey, true);
          setParserRuleCount(getLearnedParserCount(updated));
          shouldSyncParsers = true;
        }
      }
    }

    // Record newly mapped JSON codes and reinforce existing learned JSON codes
    for (const row of preview.rows) {
      if (!selectedIds.has(row.id) || row.informationalOnly) continue;
      if (row.unmappedCodeKey) {
        const chosenTarget = chosenUnmappedTargets[row.id];
        if (chosenTarget) {
          const store = recordLearnedJsonCode(row.unmappedCodeKey, chosenTarget);
          setParserRuleCount(getLearnedParserCount(store));
          shouldSyncParsers = true;
        }
      } else if (row.sectionTag?.startsWith('LEARNED · ')) {
        const codeKey = row.sectionTag.slice('LEARNED · '.length).trim();
        if (codeKey && learnedStore.jsonCodes[codeKey]) {
          const updated = recordParserRuleOutcome(
            'jsonCodes',
            codeKey,
            !editedRowIds.has(row.id),
          );
          setParserRuleCount(getLearnedParserCount(updated));
          shouldSyncParsers = true;
        }
      }
    }

    if (shouldSyncParsers) {
      void syncLearnedParsersWithCloud().then((synced) => {
        setParserRuleCount(getLearnedParserCount(synced));
      });
    }
    const actionableCount = preview.rows.filter(
      (r) => selectedIds.has(r.id) && !r.informationalOnly,
    ).length;
    onApplyImport(preview, selectedIds, mergeMode);
    setAppliedInfo({
      count: actionableCount,
      mode: mergeMode,
      sourceTitle: preview.sourceTitle,
      jumpTab: preview.recommendedJumpTab,
    });
  };

  const actionableSelectedCount = preview
    ? preview.rows.filter((r) => selectedIds.has(r.id) && !r.informationalOnly).length
    : 0;

  const previewAnomalies = preview ? auditImportPreviewAnomalies(preview) : [];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b border-[var(--border)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="micro-label text-[var(--accent)]">
            PRIVATE LOCAL IMPORT
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase leading-snug text-[var(--text-secondary)]">
              <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Parser Memory: {parserRuleCount} {parserRuleCount === 1 ? 'rule' : 'rules'}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--success)]/40 bg-[var(--success-soft)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase leading-snug text-[var(--success)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Private · Stays on Device</span>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <h1 className="font-display fluid-h1 font-extrabold tracking-tight text-[var(--text-primary)]">
            Import Tax Documents
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Drop your Form 16, broker P&amp;L, or ITD JSON to fill{' '}
            <strong className="text-[var(--text-primary)]">{activeProfileName}</strong> automatically.
          </p>
        </div>
      </div>

      {/* Guided 1-Click Portal Deep-Link Bar (Zero-Login Privacy Alternative) */}
      <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            QUICK DOWNLOAD LINKS — GET FILES FROM OFFICIAL PORTALS
          </div>
          <span className="text-[11px] text-[var(--text-secondary)]">
            Hover for steps
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {GUIDED_PORTAL_LINKS.map((portal) => (
            <div key={portal.id} className="group relative">
              <a
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
              >
                <span>{portal.label}</span>
                <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              </a>

              {/* Compact 3-Step Hover Tooltip (desktop hover/focus only to prevent mobile horizontal overflow) */}
              <div
                role="tooltip"
                className="pointer-events-none hidden md:group-hover:block md:group-focus-within:block absolute left-0 top-full z-30 mt-1.5 w-72 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-xl"
              >
                <div className="micro-label text-[9.5px] text-[var(--accent)] mb-1.5">
                  3-STEP DOWNLOAD PATH
                </div>
                <ol className="space-y-1 text-[11px] leading-snug text-[var(--text-primary)]">
                  {portal.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="font-display font-bold text-[var(--accent)]">{idx + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Already Imported Strip */}
      {importedFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2">
          <span className="micro-label text-[9.5px] text-[var(--text-secondary)] whitespace-nowrap">
            Already Imported into {activeProfileName}:
          </span>
          {importedFiles.map((file) => (
            <span
              key={file.hash}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
            >
              <span className="max-w-[180px] truncate">{file.fileName}</span>
              <span className="text-[10px] text-[var(--text-secondary)]">· {file.broker}</span>
              {file.hasMutualFunds && (
                <span className="rounded bg-[var(--accent-soft)] px-1 py-0.25 text-[9px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  MF
                </span>
              )}
              {onRemoveImportedFile && (
                <button
                  type="button"
                  onClick={() => onRemoveImportedFile(file.hash)}
                  aria-label={`Remove ${file.fileName} from imported list`}
                  className="ml-0.5 rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] transition-colors"
                >
                  <X className="h-3 w-3" strokeWidth={2} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {/* 3-Card Local Dropzone */}
      <div className="auto-grid-cards-3">
        {/* Card A: Form 16 PDF */}
        <section
          {...makeDropHandlers('form16')}
          className={`theme-surface min-w-0 flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 transition-colors ${
            dragOverCard === 'form16' ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)]/25' : ''
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileText className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <span className="micro-label text-[10px] text-[var(--text-secondary)] whitespace-nowrap">
                PDF
              </span>
            </div>
            <h2 className="mt-3 font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Form 16 Salary PDF
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Reads salary, exemptions, deductions, and TDS. Works with password-locked PDFs.
            </p>
            {entityType === 'huf' && (
              <p className="mt-2 text-[11px] font-semibold text-[var(--warning)]">
                Note: Salary rows are ignored for HUF entities.
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={busySource === 'form16'}
              onClick={() => form16InputRef.current?.click()}
              className="btn-adaptive flex w-full min-h-[54px] items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
            >
              <UploadCloud className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                {busySource === 'form16'
                  ? ocrProgress !== null
                    ? `Reading scanned PDF on device (${ocrProgress}%)...`
                    : 'Reading PDF...'
                  : 'Upload Form 16 PDF'}
              </span>
            </button>
            <input
              ref={form16InputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handleForm16Upload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => loadPreview(createSampleForm16Preview())}
              className="btn-adaptive w-full min-h-[36px] rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 font-display text-[10px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
            >
              Try Sample Form 16
            </button>
          </div>
        </section>

        {/* Card B: Universal Multi-Broker & CAMS/KFintech Auto-Sniffer */}
        <section
          {...makeDropHandlers('broker')}
          className={`theme-surface min-w-0 flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 transition-colors ${
            dragOverCard === 'broker' ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)]/25' : ''
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileSpreadsheet className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <span className="micro-label text-[10px] text-[var(--accent)] whitespace-nowrap">
                XLSX · CSV · PDF
              </span>
            </div>
            <h2 className="mt-3 font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Stocks &amp; Mutual Funds
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Supports Zerodha, Groww, Upstox, AngelOne, ICICI, Dhan, CAMS &amp; KFintech.
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={busySource === 'broker'}
              onClick={() => brokerInputRef.current?.click()}
              className="btn-adaptive flex w-full min-h-[54px] items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
            >
              <UploadCloud className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                {busySource === 'broker'
                  ? ocrProgress !== null
                    ? `Reading scanned PDF on device (${ocrProgress}%)...`
                    : 'Reading Statement...'
                  : 'Upload Broker / MF File'}
              </span>
            </button>
            <input
              ref={brokerInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleUniversalBrokerUpload}
              className="hidden"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const { createSampleZerodhaPreview } = await import('../../parsers/zerodhaParser');
                  loadPreview(createSampleZerodhaPreview());
                }}
                className="btn-adaptive inline-flex min-h-[36px] flex-1 min-w-[64px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 font-display text-[9.5px] font-bold tracking-wide uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
              >
                Zerodha
              </button>
              <button
                type="button"
                onClick={async () => loadPreview(await createSampleGrowwPreview())}
                className="btn-adaptive inline-flex min-h-[36px] flex-1 min-w-[60px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 font-display text-[9.5px] font-bold tracking-wide uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
              >
                Groww
              </button>
              <button
                type="button"
                onClick={async () => loadPreview(await createSampleCamsKfintechPreview())}
                className="btn-adaptive inline-flex min-h-[36px] flex-1 min-w-[60px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 font-display text-[9.5px] font-bold tracking-wide uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
              >
                CAMS
              </button>
            </div>
          </div>
        </section>

        {/* Card C: ITD AIS / TIS, Official Prefill & Prior-Year ITR Schedule CFL JSON */}
        <section
          {...makeDropHandlers('itd')}
          className={`theme-surface min-w-0 flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 transition-colors ${
            dragOverCard === 'itd' ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)]/25' : ''
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileJson className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <span className="micro-label text-[10px] text-[var(--accent)] whitespace-nowrap">
                JSON · PDF
              </span>
            </div>
            <h2 className="mt-3 font-display text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
              AIS, Prefill &amp; Past ITR
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Reads AIS/TIS interest &amp; dividends, Form 26AS TDS/Challans, and past losses (.JSON, .PDF, .ZIP, .TXT).
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={busySource === 'itd'}
              onClick={() => itdInputRef.current?.click()}
              className="btn-adaptive flex w-full min-h-[54px] items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
            >
              <UploadCloud className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                {busySource === 'itd'
                  ? ocrProgress !== null
                    ? `Reading scanned PDF on device (${ocrProgress}%)...`
                    : 'Reading File...'
                  : 'Upload AIS / 26AS / Prefill'}
              </span>
            </button>
            <input
              ref={itdInputRef}
              type="file"
              accept=".json,.pdf,.zip,.csv,.txt"
              onChange={handleItdJsonUpload}
              className="hidden"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => loadPreview(createSampleAisPreview())}
                className="btn-adaptive inline-flex min-h-[36px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 font-display text-[9.5px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
              >
                Sample AIS
              </button>
              <button
                type="button"
                onClick={() => loadPreview(createSampleItdPrefillAndCflPreview())}
                className="btn-adaptive inline-flex min-h-[36px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2 font-display text-[9.5px] font-bold tracking-wider uppercase text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
              >
                Sample Prefill
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Live On-Device OCR Progress Bar (shown only when a scanned PDF triggers fallback) */}
      {ocrProgress !== null && (
        <div
          role="status"
          aria-live="polite"
          className="theme-surface rounded-[var(--radius-control)] border border-[var(--accent)]/50 bg-[var(--accent-soft)]/35 px-4 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <span>Reading scanned PDF on device ({ocrProgress}%)...</span>
            <span className="font-display text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
              100% in browser RAM · Zero upload
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
            <div
              className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, ocrProgress))}%` }}
            />
          </div>
        </div>
      )}

      {/* Universal 30-Second Custom Column Mapper Fallback */}
      {unrecognizedSheet && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--accent)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <SlidersHorizontal className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
              <div className="min-w-0">
                <div className="micro-label text-[10px] text-[var(--accent)]">
                  COLUMN MATCHER · {unrecognizedSheet.fileName}
                </div>
                <h2 className="mt-0.5 font-display text-base font-extrabold text-[var(--text-primary)]">
                  Match Your Columns
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Detected {unrecognizedSheet.headers.length} columns and {unrecognizedSheet.matrix.length} rows on &ldquo;{unrecognizedSheet.sheetName}&rdquo;. Match the 4 dropdowns below.
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-1 shrink-0 max-w-xs">
              <button
                type="button"
                disabled={semanticLoading}
                onClick={() => void handleDeepSmartRead()}
                title="Runs a private local AI model in your browser to auto-match unusual column names (no data leaves your device)."
                className="btn-adaptive inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-wider text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{semanticLoading ? 'Reading Headers...' : 'Deep Smart Read (On-Device)'}</span>
              </button>
              <span className="text-[10.5px] leading-snug text-[var(--text-secondary)] sm:text-right">
                Private local model — only column names are checked, zero data leaves your device.
              </span>
            </div>
          </div>

          {semanticStatus && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)]/30 px-3 py-2 text-xs text-[var(--text-primary)]"
            >
              <span className="font-semibold">{semanticStatus}</span>
              {semanticSuggestion && Object.keys(semanticSuggestion.mapping).length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[10.5px] text-[var(--text-secondary)]">
                  {Object.entries(semanticSuggestion.mapping).map(([role, col]) => (
                    <span
                      key={role}
                      className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-medium text-[var(--text-primary)]"
                    >
                      {role.replace(/Col$/, '')}: {col}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                1. Asset Type Column
              </label>
              <select
                value={colMapping.assetTypeCol}
                onChange={(e) =>
                  setColMapping((m) => ({ ...m, assetTypeCol: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value={-1}>Use Default Category Below</option>
                {unrecognizedSheet.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
              <select
                aria-label="Default asset category"
                value={colMapping.defaultAssetType}
                onChange={(e) =>
                  setColMapping((m) => ({
                    ...m,
                    defaultAssetType: e.target.value as CustomColumnMapping['defaultAssetType'],
                  }))
                }
                className="mt-1.5 h-8 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-secondary)]"
              >
                <option value="equity-stcg">Fallback: Equity STCG (20%)</option>
                <option value="equity-ltcg">Fallback: Equity LTCG (12.5%)</option>
                <option value="debt-50aa">Fallback: Debt MF / Slab (50AA)</option>
                <option value="gold-other-ltcg">Fallback: Gold / FoF LTCG (12.5%)</option>
                <option value="fno">Fallback: F&amp;O Non-Speculative</option>
                <option value="intraday">Fallback: Intraday Speculative</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                2. Buy/Sell Date or Holding Bucket
              </label>
              <select
                value={colMapping.dateOrBucketCol}
                onChange={(e) =>
                  setColMapping((m) => ({ ...m, dateOrBucketCol: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value={-1}>Not present</option>
                {unrecognizedSheet.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                3. Net Gain / Loss Column
              </label>
              <select
                value={colMapping.netGainLossCol}
                onChange={(e) =>
                  setColMapping((m) => ({ ...m, netGainLossCol: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                {unrecognizedSheet.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                4. Quarter Column (Optional)
              </label>
              <select
                value={colMapping.quarterCol}
                onChange={(e) =>
                  setColMapping((m) => ({ ...m, quarterCol: Number(e.target.value) }))
                }
                className="mt-1 h-9 w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
              >
                <option value={-1}>Derive from Sell Date</option>
                {unrecognizedSheet.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Sample Data Preview */}
          <div className="mt-4 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  {unrecognizedSheet.headers.slice(0, 7).map((h, idx) => (
                    <th key={idx} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {unrecognizedSheet.sampleRows.slice(0, 3).map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.slice(0, 7).map((cell, cIdx) => (
                      <td key={cIdx} className="px-2.5 py-1.5 text-[var(--text-primary)] whitespace-nowrap">
                        {cell || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setUnrecognizedSheet(null);
                setSemanticStatus(null);
                setSemanticSuggestion(null);
              }}
              className="rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyCustomMapper}
              className="rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-1.5 font-display text-xs font-bold tracking-wider text-[var(--accent-contrast)]"
            >
              Extract &amp; Preview Rows
            </button>
          </div>
        </section>
      )}

      {/* Inline Password Unlock Prompt for Encrypted TRACES Form 16 PDFs */}
      {lockedPdfFile && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--warning)] bg-[var(--bg-surface)] p-5">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
            <div className="flex-1">
              <div className="micro-label text-[10px] text-[var(--warning)]">
                {lockedPdfSource === 'broker'
                  ? 'PASSWORD-PROTECTED BROKER / MF PDF'
                  : lockedPdfSource === 'itd'
                    ? 'PASSWORD-PROTECTED AIS / TIS / 26AS PDF'
                    : 'PASSWORD-PROTECTED TRACES PDF'}
              </div>
              <h3 className="mt-0.5 font-display text-sm font-bold text-[var(--text-primary)]">
                Unlock {lockedPdfFile.name} Locally
              </h3>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {lockedPdfSource === 'broker'
                  ? 'Enter the password set when downloading the CAMS/KFintech CAS or broker PDF statement. Password stays strictly in browser RAM.'
                  : lockedPdfSource === 'itd'
                    ? 'AIS/TIS/Form 26AS PDF passwords are typically your lowercase/uppercase PAN followed by DOB (DDMMYYYY). Password stays strictly in browser RAM.'
                    : 'TRACES Form 16 passwords are typically your first 5 letters of PAN followed by DOB (DDMMYYYY). Password stays strictly in browser RAM.'}
              </p>
              <form onSubmit={handleUnlockPdfSubmit} className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={pdfPassword}
                  onChange={(e) => setPdfPassword(e.target.value)}
                  placeholder="Enter PAN + DOB password"
                  className="w-64 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-xs font-bold tracking-wider text-[var(--accent-contrast)]"
                >
                  Unlock &amp; Extract
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLockedPdfFile(null);
                    setPdfPassword('');
                  }}
                  className="rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)]"
                >
                  Cancel
                </button>
              </form>
              {incorrectPassword && (
                <p className="mt-2 text-xs font-semibold text-[var(--danger)]">
                  Incorrect PDF password. Please check PAN/DOB casing and retry.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Error Banner */}
      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-card)] border border-[var(--danger)] bg-[var(--danger-soft)] p-4 text-xs font-medium text-[var(--danger)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Applied Success Banner */}
      {appliedInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--success)] bg-[var(--success-soft)] p-4">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[var(--success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              Applied {appliedInfo.count} verified field(s) from {appliedInfo.sourceTitle} ({appliedInfo.mode === 'add' ? 'Added to existing' : 'Replaced'}) into {activeProfileName}.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab(appliedInfo.jumpTab)}
              className="flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--success)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-white"
            >
              Inspect Values
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
            {onUndoLastImport && undoableImportLabel && (
              <button
                type="button"
                onClick={() => {
                  onUndoLastImport();
                  setAppliedInfo(null);
                }}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--bg-surface)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--success)] hover:bg-[var(--success)]/10 transition-colors"
              >
                <RotateCcw className="h-3 w-3 shrink-0" strokeWidth={2} />
                <span>Undo Import</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('advance-tax')}
              className="rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--bg-surface)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--success)]"
            >
              View Advance Tax
            </button>
          </div>
        </div>
      )}

      {/* Mandatory Verification Preview Table */}
      {preview && (
        <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--accent)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div>
              <div className="micro-label text-[10px] text-[var(--accent)]">
                REVIEW BEFORE APPLYING · {preview.detectedBroker ? `${preview.detectedBroker.toUpperCase()} · ` : ''}{preview.fileName}
              </div>
              <h2 className="mt-1 font-display text-base font-extrabold uppercase tracking-wide text-[var(--text-primary)]">
                Review Before Applying
              </h2>
              <div className="mt-1 flex flex-col gap-0.5 text-xs text-[var(--text-secondary)]">
                {preview.summaryNotes.map((note) => (
                  <span key={note}>{note}</span>
                ))}
              </div>
              {(preview.deductorTan || preview.assessmentYear || (preview.parsedTradeCount ?? 0) > 0 || (preview.skippedRowsCount ?? 0) > 0) && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                  {preview.deductorTan && <span>TAN: <strong className="text-[var(--text-primary)]">{preview.deductorTan}</strong></span>}
                  {preview.assessmentYear && <span>{preview.assessmentYear}</span>}
                  {(preview.parsedTradeCount ?? 0) > 0 && (
                    <span>Trades Parsed: <strong className="text-[var(--text-primary)]">{preview.parsedTradeCount}</strong></span>
                  )}
                  {(preview.skippedRowsCount ?? 0) > 0 && (
                    <span>Blank/Zero Skipped: <strong className="text-[var(--text-primary)]">{preview.skippedRowsCount}</strong></span>
                  )}
                </div>
              )}
            </div>

            {/* Replace vs Add Mode Toggle */}
            <div className="flex w-full sm:w-auto flex-col items-start sm:items-end gap-1.5">
              <span className="micro-label text-[9px] text-[var(--text-secondary)]">
                Apply Mode (Multi-Employer / Broker)
              </span>
              <div
                role="group"
                aria-label="Import merge mode"
                className="grid w-full sm:w-auto grid-flow-col auto-cols-fr rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setMergeMode('replace')}
                  aria-pressed={mergeMode === 'replace'}
                  className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-3 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                    mergeMode === 'replace'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  REPLACE
                </button>
                <button
                  type="button"
                  onClick={() => setMergeMode('add')}
                  aria-pressed={mergeMode === 'add'}
                  className={`inline-flex min-h-[38px] items-center justify-center rounded-md px-3 font-display text-[10px] font-bold tracking-wider leading-none text-center transition-colors whitespace-nowrap ${
                    mergeMode === 'add'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  ADD TO EXISTING
                </button>
              </div>
            </div>
          </div>

          {/* Duplicate / MF Overlap Guard Warning */}
          {duplicateWarning && (
            <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--warning)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{duplicateWarning}</span>
            </div>
          )}

          {/* Audit Warning if F&O 44AB scrutiny triggered */}
          {preview.auditWarning && (
            <div className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--warning)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{preview.auditWarning}</span>
            </div>
          )}

          {/* Cross-Field Smart Sanity Check Callout */}
          {previewAnomalies.length > 0 && (
            <div
              data-testid="import-anomaly-callout"
              role="alert"
              className="mt-4 rounded-[var(--radius-control)] border border-[var(--warning)]/60 bg-[var(--warning-soft)] px-3.5 py-3 text-xs text-[var(--warning)]"
            >
              <div className="flex items-center gap-2 font-display text-[11px] font-bold uppercase tracking-wider">
                <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Smart Sanity Check — Please Verify</span>
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 font-medium">
                {previewAnomalies.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Extracted Rows Table */}
          {preview.rows.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--text-secondary)]">
                    <th className="py-2 pr-3 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all extracted rows"
                        checked={preview.rows.every((r) => selectedIds.has(r.id))}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(new Set(preview.rows.map((r) => r.id)));
                          } else {
                            setSelectedIds(new Set());
                          }
                        }}
                        className="h-4 w-4 accent-[var(--accent)] rounded"
                      />
                    </th>
                    <th className="py-2 pr-3 micro-label text-[10px]">Head &amp; Field</th>
                    <th className="py-2 pr-3 micro-label text-[10px]">Statutory Anchor</th>
                    <th className="py-2 text-right micro-label text-[10px]">Extracted Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {preview.rows.map((row) => {
                    const checked = selectedIds.has(row.id);
                    const disabledByHuf =
                      entityType === 'huf' && row.targetField.startsWith('salary.');
                    return (
                      <tr
                        key={row.id}
                        className={`${
                          checked && !disabledByHuf ? 'bg-transparent' : 'opacity-55'
                        }`}
                      >
                        <td className="py-2.5 pr-3 align-top">
                          <input
                            type="checkbox"
                            checked={checked && !disabledByHuf}
                            disabled={disabledByHuf || row.informationalOnly}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Include ${row.label}`}
                            className="mt-0.5 h-4 w-4 accent-[var(--accent)] rounded"
                          />
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-[var(--text-primary)]">
                            {row.label}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {row.category}
                            {row.meta ? ` · ${row.meta}` : ''}
                            {disabledByHuf ? ' · Skipped (HUF cannot earn Salary)' : ''}
                          </div>
                          {row.unmappedCodeKey && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Map ITD code ${row.unmappedCodeKey}`}
                                value={chosenUnmappedTargets[row.id] ?? ''}
                                onChange={(e) => {
                                  const nextTarget = e.target.value as ImportTargetField | '';
                                  if (!nextTarget) {
                                    setChosenUnmappedTargets((prev) => {
                                      const copy = { ...prev };
                                      delete copy[row.id];
                                      return copy;
                                    });
                                    return;
                                  }
                                  setChosenUnmappedTargets((prev) => ({ ...prev, [row.id]: nextTarget }));
                                  setPreview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          rows: prev.rows.map((r) =>
                                            r.id === row.id ? { ...r, targetField: nextTarget } : r,
                                          ),
                                        }
                                      : prev,
                                  );
                                  setSelectedIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(row.id);
                                    return next;
                                  });
                                }}
                                className="h-7 rounded-[var(--radius-control)] border border-[var(--accent)]/50 bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)]"
                              >
                                <option value="">Choose field to learn &amp; import...</option>
                                <option value="salary.basicDa">Gross Salary (17(1))</option>
                                <option value="otherSources.savingsInterest">Savings Bank Interest</option>
                                <option value="otherSources.fdRdBondInterest">FD / Bond Interest</option>
                                <option value="otherSources.dividends">Dividends</option>
                                <option value="otherSources.itRefundInterest">IT Refund Interest (244A)</option>
                                <option value="business.grossReceipts44ADA">Professional Receipts (44ADA)</option>
                                <option value="capitalGains.stcg111A">Equity STCG (111A)</option>
                                <option value="capitalGains.ltcg112A">Equity LTCG (112A)</option>
                                <option value="taxesPaid.tdsSalary">Salary TDS (392 / 192)</option>
                                <option value="taxesPaid.tdsOther">Other TDS Credit</option>
                                <option value="taxesPaid.tcsCollected">TCS Collected (394 / 206C)</option>
                              </select>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                              {row.sectionTag}
                            </span>
                            {!checked && row.meta?.includes('Auto-unchecked') && (
                              <span className="inline-flex items-center rounded border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-[var(--warning)] whitespace-nowrap">
                                Skipped · Already Imported
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 text-right font-display text-sm font-bold tabular-nums whitespace-nowrap">
                          {preview.source === 'form16' && !row.informationalOnly && editingRowId === row.id ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label={`Edit amount for ${row.label}`}
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              onBlur={() => commitForm16RowEdit(row.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitForm16RowEdit(row.id);
                                if (e.key === 'Escape') setEditingRowId(null);
                              }}
                              className="w-28 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--bg-canvas)] px-2 py-0.5 text-right font-display text-sm font-bold tabular-nums text-[var(--text-primary)] focus:outline-none"
                            />
                          ) : preview.source === 'form16' && !row.informationalOnly ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRowId(row.id);
                                setEditingValue(String(row.amount));
                              }}
                              title="Click to adjust extracted value"
                              className="group/edit inline-flex items-center justify-end gap-1 rounded px-1 py-0.5 hover:bg-[var(--accent-soft)]/50 transition-colors"
                            >
                              <span
                                className={
                                  row.amount < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
                                }
                              >
                                {formatINR(row.amount)}
                              </span>
                              <Pencil className="h-3 w-3 text-[var(--text-secondary)] opacity-60 group-hover/edit:opacity-100 group-hover/edit:text-[var(--accent)]" strokeWidth={1.75} />
                            </button>
                          ) : (
                            <span
                              className={
                                row.amount < 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
                              }
                            >
                              {formatINR(row.amount)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4 text-xs text-[var(--text-secondary)]">
              No numeric rows were extracted from this document. Try the sample buttons above to test the verification table.
            </div>
          )}

          {/* Quarterly Distribution Preview Badge */}
          {preview.quarterlyMatrixPatch && (
            <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5">
              <div className="micro-label text-[10px] text-[var(--accent)] mb-2">
                Advance Tax Quarter-Wise Bucketing Captured (Sec 425 / 234C Proviso)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-[11px]">
                {['Q1 (Apr–Jun 15)', 'Q2 (Jun–Sep 15)', 'Q3 (Sep–Dec 15)', 'Q4 (Dec–Mar 15)', 'Post-Q4 (Mar 16–31)'].map(
                  (lbl, idx) => {
                    const qm = preview.quarterlyMatrixPatch!;
                    const periodSum =
                      (qm.stcg111A?.[idx] ?? 0) +
                      (qm.ltcg112A?.[idx] ?? 0) +
                      (qm.otherCg?.[idx] ?? 0) +
                      (qm.dividends?.[idx] ?? 0);
                    return (
                      <div
                        key={lbl}
                        className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-1.5"
                      >
                        <div className="text-[10px] font-semibold text-[var(--text-secondary)] truncate">
                          {lbl.split(' ')[0]}
                        </div>
                        <div className="mt-0.5 font-display text-xs font-bold tabular-nums text-[var(--text-primary)]">
                          {formatINR(periodSum)}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          )}

          {/* Footer Action Row */}
          <div className="mt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-[var(--border)] pt-4">
            <span className="text-xs text-[var(--text-secondary)]">
              <strong className="tabular-nums text-[var(--text-primary)]">
                {actionableSelectedCount}
              </strong>{' '}
              field(s) ready to {mergeMode === 'add' ? 'add to' : 'apply to'}{' '}
              <strong className="text-[var(--text-primary)]">{activeProfileName}</strong>.
            </span>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="btn-adaptive inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={actionableSelectedCount === 0}
                onClick={handleApply}
                className="btn-adaptive inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-xs font-bold tracking-wider text-[var(--accent-contrast)] disabled:opacity-40 transition-opacity"
              >
                Apply Data
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
