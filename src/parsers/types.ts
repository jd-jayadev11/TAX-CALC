import {
  AdvanceTaxChallan,
  AgeBracket,
  ChallanRow,
  FivePeriodTuple,
  NavTabId,
  QuarterlyIncomeMatrix,
  ResidentialStatus,
  SourceComparisonSnapshot,
  TaxInputState,
  TcsRow,
  Tds1Row,
  Tds2Row,
} from '../engine/types';
import type { PdfSpatialProfile } from './pdfSpatialFingerprint';
import { deduplicatePreviewRowsAgainstExisting } from './reconciliationGraph';

export type ImportSourceType =
  | 'form16'
  | 'zerodha'
  | 'universal-broker'
  | 'ais'
  | 'itr-prefill'
  | 'prior-itr-cfl';

export type ImportMergeMode = 'replace' | 'add';

export type ImportTargetField =
  | 'salary.basicDa'
  | 'salary.perquisites'
  | 'salary.profitsInLieu'
  | 'salary.hraExempt'
  | 'salary.ltaExempt'
  | 'salary.professionalTax'
  | 'salary.employerNps'
  | 'salary.standardDeductionInfo'
  | 'deductions.sec123_80C'
  | 'deductions.selfNps80CCD1B'
  | 'deductions.healthSelfFamily'
  | 'deductions.educationLoan80E'
  | 'deductions.donations80G_100'
  | 'deductions.donations80G_50'
  | 'deductions.savings80TTA_TTBInfo'
  | 'capitalGains.stcg111A'
  | 'capitalGains.ltcg112A'
  | 'capitalGains.otherLtcg112'
  | 'capitalGains.debtAndOtherStcg'
  | 'capitalGains.stcl'
  | 'capitalGains.ltcl'
  | 'business.intradayNetPnl'
  | 'business.fnoNetPnl'
  | 'business.fnoExpenses'
  | 'business.fnoAbsoluteTurnover'
  | 'business.grossReceipts44ADA'
  | 'otherSources.savingsInterest'
  | 'otherSources.fdRdBondInterest'
  | 'otherSources.dividends'
  | 'otherSources.itRefundInterest'
  | 'taxesPaid.tdsSalary'
  | 'taxesPaid.tdsOther'
  | 'taxesPaid.tcsCollected'
  | 'taxesPaid.advanceTaxChallans'
  | 'taxesPaid.reliefUs89'
  | 'houseProperty.broughtForwardLoss';

export interface ExtractedFieldRow {
  id: string;
  source: ImportSourceType;
  category:
    | 'Profile'
    | 'Salary'
    | 'House Property'
    | 'Deductions'
    | 'Capital Gains'
    | 'Business & F&O'
    | 'Other Sources'
    | 'Taxes Paid'
    | 'Schedule CFL';
  label: string;
  sectionTag: string;
  targetField: ImportTargetField;
  amount: number;
  selected: boolean;
  /** Informational rows (like Form 16 Standard Deduction) are shown for verification without double-counting */
  informationalOnly?: boolean;
  meta?: string;
  /** Non-PII ITD SFT/TDS code key for unrecognized JSON entries awaiting user target mapping */
  unmappedCodeKey?: string;
}

export interface Schedule112APatch {
  isinCode?: string;
  shareName?: string;
  totalSaleValue?: number;
  totalCostValue?: number;
  fmv31Jan2018?: number;
}

export interface ParsedImportPreview {
  source: ImportSourceType;
  fileName: string;
  sourceTitle: string;
  detectedBroker?: string;
  fileHash?: string;
  containsMutualFunds?: boolean;
  entityLabel?: string;
  deductorTan?: string;
  assessmentYear?: string;
  parsedTradeCount?: number;
  skippedRowsCount?: number;
  caNotes?: string[];
  rows: ExtractedFieldRow[];
  quarterlyMatrixPatch?: Partial<QuarterlyIncomeMatrix>;
  profilePatch?: Partial<{
    residentialStatus: ResidentialStatus;
    ageBracket: AgeBracket;
  }>;
  challansPatch?: AdvanceTaxChallan[];
  tds1Patch?: Tds1Row;
  tds1RowsPatch?: Tds1Row[];
  tds2RowsPatch?: Tds2Row[];
  tcsRowsPatch?: TcsRow[];
  challanRowsPatch?: ChallanRow[];
  schedule112APatch?: Schedule112APatch;
  fnoAbsoluteTurnover?: number;
  auditWarning?: string | null;
  summaryNotes: string[];
  recommendedJumpTab: NavTabId;
  /** Structural zero-PII metadata used by the Self-Learning Parser Registry */
  meta?: {
    headerSignature?: string;
    rawHeaders?: string[];
    vendorTag?: string;
  };
  /** PDF anchor lines with all candidate numeric tokens found per targetField (Form 16 reverse-matching) */
  candidateLineMap?: Record<string, { anchorPhrase: string; numbers: number[] }>;
  /** Zero-PII 2D spatial layout fingerprint and numeric cell candidates for PDF self-learning */
  spatialProfile?: PdfSpatialProfile;
}

function appendUniqueNote(existing: string | undefined, note: string): string {
  if (!existing) return note;
  if (existing.includes(note)) return existing;
  return `${existing} · ${note}`;
}

/**
 * Pure cross-source double-count guard: prevents AIS / ITD Prefill imports from
 * double-counting salary, salary TDS, dividends, or capital gains already imported
 * from authoritative primary sources (Form 16 / Broker Tax P&L).
 */
export function applySmartCrossSourceDeduplication(
  preview: ParsedImportPreview,
  currentState: TaxInputState,
): ParsedImportPreview {
  const hasSalaryInState =
    currentState.employers.some(
      (e) => e.basicDa > 0 || e.perquisites > 0 || e.profitsInLieu > 0,
    ) || (currentState.reconciliation?.form16?.grossSalary ?? 0) > 0;
  const hasSalaryTdsInState =
    currentState.taxesPaid.tdsSalary > 0 ||
    (currentState.reconciliation?.form16?.tdsTotal ?? 0) > 0;
  const hasBrokerDividends =
    (currentState.reconciliation?.broker?.dividends ?? 0) > 0 ||
    currentState.otherSources.dividends > 0;
  const hasBrokerStcg =
    (currentState.reconciliation?.broker?.stcg111A ?? 0) > 0 ||
    currentState.capitalGains.stcg111A > 0;
  const hasBrokerLtcg =
    (currentState.reconciliation?.broker?.ltcg112A ?? 0) > 0 ||
    currentState.capitalGains.ltcg112A > 0;

  const dedupNotes: string[] = [];
  const nextRows = preview.rows.map((row) => {
    const r = { ...row };
    if (preview.source === 'ais' || preview.source === 'itr-prefill') {
      if ((r.id === 'ais-salary' || r.id === 'itd-sal-gross') && hasSalaryInState && r.selected) {
        r.selected = false;
        r.meta = appendUniqueNote(r.meta, 'Auto-unchecked: Form 16 / salary already present');
        dedupNotes.push('Unchecked Gross Salary from AIS/Prefill because salary is already loaded.');
      }
      if ((r.id === 'ais-tds-192' || r.id === 'itd-tds-sal') && hasSalaryTdsInState && r.selected) {
        r.selected = false;
        r.meta = appendUniqueNote(r.meta, 'Auto-unchecked: Salary TDS already present');
        dedupNotes.push('Unchecked Salary TDS from AIS/Prefill because TDS u/s 192 is already loaded.');
      }
      if ((r.id === 'ais-dividends' || r.id === 'itd-div-194') && hasBrokerDividends && r.selected) {
        r.selected = false;
        r.meta = appendUniqueNote(r.meta, 'Auto-unchecked: Dividends already loaded');
        dedupNotes.push('Unchecked Dividends from AIS/Prefill to avoid double-counting Broker/existing dividends.');
      }
      if (r.id === 'ais-stcg-111a' && hasBrokerStcg && r.selected) {
        r.selected = false;
        r.meta = appendUniqueNote(r.meta, 'Auto-unchecked: STCG 111A already loaded');
        dedupNotes.push('Unchecked AIS SFT-017 STCG because Equity STCG is already loaded.');
      }
      if (r.id === 'ais-ltcg-112a' && hasBrokerLtcg && r.selected) {
        r.selected = false;
        r.meta = appendUniqueNote(r.meta, 'Auto-unchecked: LTCG 112A already loaded');
        dedupNotes.push('Unchecked AIS SFT-018 LTCG because Equity LTCG is already loaded.');
      }
    } else if (
      (preview.source === 'zerodha' || preview.source === 'universal-broker') &&
      (r.id === 'ub-dividends' || r.id === 'z-dividends') &&
      (currentState.reconciliation?.ais?.dividends ?? 0) > 0
    ) {
      r.meta = appendUniqueNote(
        r.meta,
        'Broker dividend statement takes priority over AIS SFT-015 — review if replacing',
      );
    }
    return r;
  });

  const baseResult: ParsedImportPreview =
    dedupNotes.length === 0
      ? {
          ...preview,
          rows: nextRows,
        }
      : {
          ...preview,
          rows: nextRows,
          caNotes: Array.from(new Set([...(preview.caNotes ?? []), ...dedupNotes])),
        };

  return deduplicatePreviewRowsAgainstExisting(baseResult, currentState);
}

function addTuples(a: FivePeriodTuple, b: FivePeriodTuple): FivePeriodTuple {
  return [
    Math.max(0, a[0] + b[0]),
    Math.max(0, a[1] + b[1]),
    Math.max(0, a[2] + b[2]),
    Math.max(0, a[3] + b[3]),
    Math.max(0, a[4] + b[4]),
  ];
}

function mergeNumber(current: number, incoming: number, mode: ImportMergeMode): number {
  return mode === 'add' ? current + incoming : incoming;
}

/**
 * Deterministically merges verified rows from Form 16, Zerodha Tax P&L, or AIS JSON
 * into the active TaxInputState in either 'replace' or 'add' mode.
 */
export function applyImportPreviewToTaxState(
  current: TaxInputState,
  preview: ParsedImportPreview,
  selectedIds: Set<string>,
  mode: ImportMergeMode,
): TaxInputState {
  const next: TaxInputState = structuredClone(current);
  const selectedRows = preview.rows.filter(
    (r) => selectedIds.has(r.id) && !r.informationalOnly,
  );

  const isHuf = next.profile.entityType === 'huf';

  // Aggregate salary rows separately so multi-employer Form 16 imports in 'add' mode
  // cleanly append a second employer card instead of blurring employers together.
  const salaryPatch = {
    basicDa: 0,
    perquisites: 0,
    profitsInLieu: 0,
    hraExempt: 0,
    ltaExempt: 0,
    professionalTax: 0,
    employerNps: 0,
    hasSalaryData: false,
  };

  for (const row of selectedRows) {
    const val = row.amount;
    switch (row.targetField) {
      case 'salary.basicDa':
        salaryPatch.basicDa += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.perquisites':
        salaryPatch.perquisites += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.profitsInLieu':
        salaryPatch.profitsInLieu += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.hraExempt':
        salaryPatch.hraExempt += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.ltaExempt':
        salaryPatch.ltaExempt += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.professionalTax':
        salaryPatch.professionalTax += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'salary.employerNps':
        salaryPatch.employerNps += val;
        salaryPatch.hasSalaryData = true;
        break;
      case 'deductions.sec123_80C':
        next.deductions.sec123_80C = Math.max(
          0,
          mergeNumber(next.deductions.sec123_80C, val, mode),
        );
        break;
      case 'deductions.selfNps80CCD1B':
        next.deductions.selfNps80CCD1B = Math.max(
          0,
          mergeNumber(next.deductions.selfNps80CCD1B, val, mode),
        );
        break;
      case 'deductions.healthSelfFamily':
        next.deductions.healthSelfFamily = Math.max(
          0,
          mergeNumber(next.deductions.healthSelfFamily, val, mode),
        );
        break;
      case 'deductions.educationLoan80E':
        next.deductions.educationLoan80E = Math.max(
          0,
          mergeNumber(next.deductions.educationLoan80E, val, mode),
        );
        break;
      case 'deductions.donations80G_100':
        next.deductions.donations80G_100 = Math.max(
          0,
          mergeNumber(next.deductions.donations80G_100, val, mode),
        );
        break;
      case 'deductions.donations80G_50':
        next.deductions.donations80G_50 = Math.max(
          0,
          mergeNumber(next.deductions.donations80G_50, val, mode),
        );
        break;
      case 'deductions.savings80TTA_TTBInfo':
        break;
      case 'capitalGains.stcg111A':
        next.capitalGains.stcg111A = Math.max(
          0,
          mergeNumber(next.capitalGains.stcg111A, val, mode),
        );
        break;
      case 'capitalGains.ltcg112A':
        next.capitalGains.ltcg112A = Math.max(
          0,
          mergeNumber(next.capitalGains.ltcg112A, val, mode),
        );
        break;
      case 'capitalGains.otherLtcg112':
        next.capitalGains.otherLtcg112 = Math.max(
          0,
          mergeNumber(next.capitalGains.otherLtcg112, val, mode),
        );
        break;
      case 'capitalGains.debtAndOtherStcg':
        next.capitalGains.debtAndOtherStcg = Math.max(
          0,
          mergeNumber(next.capitalGains.debtAndOtherStcg, val, mode),
        );
        break;
      case 'capitalGains.stcl':
        next.capitalGains.stcl = Math.max(
          0,
          mergeNumber(next.capitalGains.stcl, Math.abs(val), mode),
        );
        break;
      case 'capitalGains.ltcl':
        next.capitalGains.ltcl = Math.max(
          0,
          mergeNumber(next.capitalGains.ltcl, Math.abs(val), mode),
        );
        break;
      case 'business.intradayNetPnl':
        next.business.intradayNetPnl = mergeNumber(
          next.business.intradayNetPnl,
          val,
          mode,
        );
        break;
      case 'business.fnoNetPnl':
        next.business.fnoNetPnl = mergeNumber(next.business.fnoNetPnl, val, mode);
        break;
      case 'business.fnoExpenses':
        next.business.fnoExpenses = Math.max(
          0,
          mergeNumber(next.business.fnoExpenses, val, mode),
        );
        break;
      case 'business.fnoAbsoluteTurnover':
        next.business.fnoAbsoluteTurnover = Math.max(
          0,
          mergeNumber(next.business.fnoAbsoluteTurnover, val, mode),
        );
        break;
      case 'business.grossReceipts44ADA':
        next.business.grossReceipts44ADA = Math.max(
          0,
          mergeNumber(next.business.grossReceipts44ADA, val, mode),
        );
        break;
      case 'otherSources.savingsInterest':
        next.otherSources.savingsInterest = Math.max(
          0,
          mergeNumber(next.otherSources.savingsInterest, val, mode),
        );
        break;
      case 'otherSources.fdRdBondInterest':
        next.otherSources.fdRdBondInterest = Math.max(
          0,
          mergeNumber(next.otherSources.fdRdBondInterest, val, mode),
        );
        break;
      case 'otherSources.dividends':
        next.otherSources.dividends = Math.max(
          0,
          mergeNumber(next.otherSources.dividends, val, mode),
        );
        break;
      case 'otherSources.itRefundInterest':
        next.otherSources.itRefundInterest = Math.max(
          0,
          mergeNumber(next.otherSources.itRefundInterest ?? 0, val, mode),
        );
        break;
      case 'taxesPaid.tdsSalary':
        next.taxesPaid.tdsSalary = Math.max(
          0,
          mergeNumber(next.taxesPaid.tdsSalary, val, mode),
        );
        break;
      case 'taxesPaid.tdsOther':
        next.taxesPaid.tdsOther = Math.max(
          0,
          mergeNumber(next.taxesPaid.tdsOther, val, mode),
        );
        break;
      case 'taxesPaid.tcsCollected':
        next.taxesPaid.tcsCollected = Math.max(
          0,
          mergeNumber(next.taxesPaid.tcsCollected, val, mode),
        );
        break;
      case 'taxesPaid.advanceTaxChallans':
        // Handled cleanly via preview.challansPatch below (or direct fallback if no challansPatch)
        if (!preview.challansPatch || preview.challansPatch.length === 0) {
          next.taxesPaid.advanceAndSelfAssessmentTax = Math.max(
            0,
            mergeNumber(next.taxesPaid.advanceAndSelfAssessmentTax, val, mode),
          );
        }
        break;
      case 'taxesPaid.reliefUs89':
        next.taxesPaid.reliefUs89 = Math.max(
          0,
          mergeNumber(next.taxesPaid.reliefUs89 ?? 0, val, mode),
        );
        break;
      case 'houseProperty.broughtForwardLoss': {
        const bfLoss = Math.abs(Math.round(val));
        if (bfLoss > 0) {
          const existingIdx = next.properties.findIndex((p) => p.id === 'prop-bf-cfl');
          if (existingIdx >= 0) {
            next.properties[existingIdx] = {
              ...next.properties[existingIdx],
              homeLoanInterest:
                mode === 'add'
                  ? next.properties[existingIdx].homeLoanInterest + bfLoss
                  : bfLoss,
            };
          } else {
            next.properties.push({
              id: 'prop-bf-cfl',
              label: 'Brought-Forward HP Loss (Schedule CFL)',
              type: 'let-out',
              grossAnnualRent: 0,
              municipalTaxes: 0,
              homeLoanInterest: bfLoss,
            });
          }
        }
        break;
      }
      case 'salary.standardDeductionInfo':
        break;
    }
  }

  // Apply optional profilePatch (from ITD Prefill JSON)
  if (preview.profilePatch) {
    if (preview.profilePatch.residentialStatus) {
      next.profile.residentialStatus = preview.profilePatch.residentialStatus;
    }
    if (preview.profilePatch.ageBracket && !isHuf) {
      next.profile.ageBracket = preview.profilePatch.ageBracket;
    }
  }

  // Apply Challan 280 Advance Tax Ledger patch if selected
  if (
    preview.challansPatch &&
    preview.challansPatch.length > 0 &&
    selectedRows.some((r) => r.targetField === 'taxesPaid.advanceTaxChallans')
  ) {
    const incomingChallans = preview.challansPatch.map((c, idx) => ({
      ...c,
      id: `ch-imp-${Date.now()}-${idx}`,
    }));
    next.advanceTax.challans =
      mode === 'add'
        ? [...next.advanceTax.challans, ...incomingChallans]
        : incomingChallans;
    next.taxesPaid.advanceAndSelfAssessmentTax = next.advanceTax.challans.reduce(
      (sum, c) => sum + Math.max(0, c.amount),
      0,
    );
  }

  // Merge structured TDS1 / TDS2 / TCS / Challan 280 rows for ITD portal autofill
  const dedupeAppend = <T,>(
    existing: T[] | undefined,
    incoming: T[],
    keyFn: (item: T) => string,
  ): T[] => {
    if (mode !== 'add') return incoming.map((item) => ({ ...item }));
    const merged = [...(existing ?? [])];
    const seen = new Set(merged.map(keyFn));
    for (const item of incoming) {
      const k = keyFn(item);
      if (!seen.has(k)) {
        seen.add(k);
        merged.push({ ...item });
      }
    }
    return merged;
  };

  const hasTdsSalarySelected = selectedRows.some((r) => r.targetField === 'taxesPaid.tdsSalary');
  const selectedTdsSalaryAmount = selectedRows
    .filter((r) => r.targetField === 'taxesPaid.tdsSalary')
    .reduce((sum, r) => sum + r.amount, 0);
  const fallbackSalaryIncome = Math.max(
    0,
    salaryPatch.basicDa + salaryPatch.perquisites + salaryPatch.profitsInLieu,
  );

  const rawIncomingTds1Rows: Tds1Row[] =
    preview.tds1RowsPatch && preview.tds1RowsPatch.length > 0
      ? preview.tds1RowsPatch
      : preview.tds1Patch
        ? [preview.tds1Patch]
        : [];
  const incomingTds1Rows: Tds1Row[] =
    rawIncomingTds1Rows.length > 0
      ? rawIncomingTds1Rows.map((row) => ({
          ...row,
          tan: (row.tan || preview.deductorTan || '').trim().toUpperCase(),
          employerName: row.employerName || preview.entityLabel || 'Employer (Form 16)',
          incomeChargeableSal:
            row.incomeChargeableSal > 0
              ? Math.round(row.incomeChargeableSal)
              : Math.round(fallbackSalaryIncome),
          tdsDeducted:
            row.tdsDeducted > 0
              ? Math.round(row.tdsDeducted)
              : Math.round(
                  hasTdsSalarySelected ? selectedTdsSalaryAmount : next.taxesPaid.tdsSalary,
                ),
        }))
      : hasTdsSalarySelected && (preview.source === 'form16' || Boolean(preview.deductorTan))
        ? [
            {
              tan: (preview.deductorTan || '').trim().toUpperCase(),
              employerName: preview.entityLabel || preview.sourceTitle || 'Employer (Form 16)',
              incomeChargeableSal: Math.round(fallbackSalaryIncome),
              tdsDeducted: Math.round(selectedTdsSalaryAmount),
            },
          ]
        : [];

  if (incomingTds1Rows.length > 0 && (salaryPatch.hasSalaryData || hasTdsSalarySelected)) {
    next.taxesPaid.tds1Rows = dedupeAppend(
      next.taxesPaid.tds1Rows,
      incomingTds1Rows,
      (r) =>
        `${(r.tan || '').trim().toUpperCase()}|${
          r.tdsDeducted > 0 ? Math.round(r.tdsDeducted) : Math.round(r.incomeChargeableSal)
        }`,
    );
  }

  if (
    preview.tds2RowsPatch &&
    preview.tds2RowsPatch.length > 0 &&
    selectedRows.some(
      (r) =>
        r.targetField === 'taxesPaid.tdsOther' ||
        r.targetField === 'otherSources.fdRdBondInterest' ||
        r.targetField === 'otherSources.dividends' ||
        r.targetField === 'business.grossReceipts44ADA',
    )
  ) {
    next.taxesPaid.tds2Rows = dedupeAppend(
      next.taxesPaid.tds2Rows,
      preview.tds2RowsPatch,
      (r) =>
        `${(r.tan || '').trim().toUpperCase()}|${(r.tdsSection || '').trim().toUpperCase()}|${Math.round(r.tdsDeducted)}`,
    );
    const firstTds2 = next.taxesPaid.tds2Rows[0];
    if (firstTds2) {
      if (firstTds2.tan) next.taxesPaid.tdsDeductorTan = firstTds2.tan;
      if (firstTds2.deductorName) next.taxesPaid.tdsDeductorName = firstTds2.deductorName;
    }
  }

  if (
    preview.tcsRowsPatch &&
    preview.tcsRowsPatch.length > 0 &&
    selectedRows.some((r) => r.targetField === 'taxesPaid.tcsCollected')
  ) {
    next.taxesPaid.tcsRows = dedupeAppend(
      next.taxesPaid.tcsRows,
      preview.tcsRowsPatch,
      (r) => `${(r.tan || '').trim().toUpperCase()}|${Math.round(r.totalTcs)}`,
    );
  }

  if (
    preview.challanRowsPatch &&
    preview.challanRowsPatch.length > 0 &&
    selectedRows.some((r) => r.targetField === 'taxesPaid.advanceTaxChallans')
  ) {
    next.taxesPaid.challanRows = dedupeAppend(
      next.taxesPaid.challanRows,
      preview.challanRowsPatch,
      (r) =>
        `${(r.bsrCode || '').trim()}|${(r.serialNo || '').trim()}|${(r.depositDate || '').trim()}`,
    );
    const latestChallan = next.taxesPaid.challanRows[next.taxesPaid.challanRows.length - 1];
    if (latestChallan) {
      if (latestChallan.bsrCode) next.taxesPaid.challanBsrCode = latestChallan.bsrCode;
      if (latestChallan.depositDate) next.taxesPaid.challanDepositDate = latestChallan.depositDate;
      if (latestChallan.serialNo) next.taxesPaid.challanSerialNo = latestChallan.serialNo;
    }
  }

  // Merge Schedule 112A consolidated metadata when LTCG 112A is selected
  if (
    preview.schedule112APatch &&
    selectedRows.some((r) => r.targetField === 'capitalGains.ltcg112A')
  ) {
    const p = preview.schedule112APatch;
    if (mode === 'add') {
      const prevName = next.capitalGains.shareName?.trim();
      const nextName = p.shareName?.trim();
      if (prevName && nextName && prevName !== nextName) {
        next.capitalGains.shareName = 'CONSOLIDATED EQUITY LTCG';
        next.capitalGains.isinCode = '';
      } else if (nextName) {
        next.capitalGains.shareName = nextName;
        if (p.isinCode) next.capitalGains.isinCode = p.isinCode;
      }
      if (p.totalSaleValue !== undefined) {
        next.capitalGains.ltcg112ATotalSaleConsideration =
          (next.capitalGains.ltcg112ATotalSaleConsideration ?? 0) + Math.round(p.totalSaleValue);
      }
      if (p.totalCostValue !== undefined) {
        next.capitalGains.ltcg112ATotalCostOfAcquisition =
          (next.capitalGains.ltcg112ATotalCostOfAcquisition ?? 0) + Math.round(p.totalCostValue);
      }
      if (p.fmv31Jan2018 !== undefined) {
        next.capitalGains.fmv31Jan2018 =
          (next.capitalGains.fmv31Jan2018 ?? 0) + Math.round(p.fmv31Jan2018);
      }
    } else {
      if (p.isinCode !== undefined) next.capitalGains.isinCode = p.isinCode;
      if (p.shareName !== undefined) next.capitalGains.shareName = p.shareName;
      if (p.totalSaleValue !== undefined) {
        next.capitalGains.ltcg112ATotalSaleConsideration = Math.round(p.totalSaleValue);
      }
      if (p.totalCostValue !== undefined) {
        next.capitalGains.ltcg112ATotalCostOfAcquisition = Math.round(p.totalCostValue);
      }
      if (p.fmv31Jan2018 !== undefined) {
        next.capitalGains.fmv31Jan2018 = Math.round(p.fmv31Jan2018);
      }
    }

    if (!next.capitalGains.schedule112ARows || next.capitalGains.schedule112ARows.length === 0) {
      const saleTotal = Math.round(next.capitalGains.ltcg112ATotalSaleConsideration ?? p.totalSaleValue ?? 0);
      const costTotal = Math.round(next.capitalGains.ltcg112ATotalCostOfAcquisition ?? p.totalCostValue ?? 0);
      const fmvTotal = Math.round(next.capitalGains.fmv31Jan2018 ?? p.fmv31Jan2018 ?? 0);
      if (saleTotal > 0 || costTotal > 0 || next.capitalGains.shareName || next.capitalGains.isinCode) {
        next.capitalGains.schedule112ARows = [
          {
            id: `s112a-import-${Date.now()}`,
            isinCode: (next.capitalGains.isinCode ?? '').toUpperCase(),
            shareName: next.capitalGains.shareName ?? 'CONSOLIDATED EQUITY LTCG',
            numShares: saleTotal > 0 ? 1 : 0,
            salePricePerUnit: saleTotal,
            costOfAcquisition: costTotal,
            fmv31Jan2018: fmvTotal,
          },
        ];
      }
    }
  }

  // Apply Salary fields (respecting HUF restriction)
  if (salaryPatch.hasSalaryData && !isHuf) {
    const employerLabel =
      preview.entityLabel ||
      (mode === 'add' ? `Employer ${next.employers.length + 1} (Form 16)` : 'Employer 1 (Form 16)');

    const existingPrimary = next.employers[0];
    const primaryHasData =
      existingPrimary &&
      (existingPrimary.basicDa > 0 ||
        existingPrimary.perquisites > 0 ||
        existingPrimary.specialAllowances > 0 ||
        existingPrimary.hraReceived > 0);

    // Split Gross 17(1) into Basic/DA vs exempt HRA/LTA allowances if Form 16 reported Sec 10 exemptions
    const basicNetOfExempt = Math.max(
      0,
      salaryPatch.basicDa - salaryPatch.hraExempt - salaryPatch.ltaExempt,
    );

    if (mode === 'add' && primaryHasData) {
      next.employers.push({
        id: `emp-imp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: employerLabel,
        basicDa: basicNetOfExempt,
        hraReceived: salaryPatch.hraExempt,
        ltaReceived: salaryPatch.ltaExempt,
        ltaExempt: salaryPatch.ltaExempt,
        specialAllowances: 0,
        perquisites: salaryPatch.perquisites,
        profitsInLieu: salaryPatch.profitsInLieu,
        employerNps: salaryPatch.employerNps,
        professionalTax: salaryPatch.professionalTax,
      });
    } else {
      const targetEmp = next.employers[0] ?? {
        id: 'emp-1',
        label: employerLabel,
        basicDa: 0,
        hraReceived: 0,
        ltaReceived: 0,
        ltaExempt: 0,
        specialAllowances: 0,
        perquisites: 0,
        profitsInLieu: 0,
        employerNps: 0,
        professionalTax: 0,
      };
      next.employers = [
        {
          ...targetEmp,
          label: employerLabel,
          basicDa: basicNetOfExempt,
          hraReceived: salaryPatch.hraExempt,
          ltaReceived: salaryPatch.ltaExempt,
          ltaExempt: salaryPatch.ltaExempt,
          specialAllowances: 0,
          perquisites: salaryPatch.perquisites,
          profitsInLieu: salaryPatch.profitsInLieu,
          employerNps: salaryPatch.employerNps,
          professionalTax: salaryPatch.professionalTax,
        },
      ];
    }

    // If Form 16 had Sec 10 HRA exemption, enable HRA calculator with matching rent so Old Regime preserves the exact exemption
    if (salaryPatch.hraExempt > 0) {
      const totalBasicNow = next.employers.reduce((s, e) => s + e.basicDa, 0);
      const totalHraNow = next.employers.reduce((s, e) => s + e.hraReceived, 0);
      next.hra.enabled = true;
      next.hra.isMetro = true;
      // Set annual rent = totalHraNow + 10% of totalBasicNow so min(actualHRA, rent-10%Basic, 50%Basic) yields totalHraNow
      next.hra.annualRentPaid = Math.round(totalHraNow + totalBasicNow * 0.1);
    }
  }

  // Apply 5-period quarterly matrix patch if matching capital gains / dividends rows were selected
  if (preview.quarterlyMatrixPatch) {
    const selectedTargets = new Set(selectedRows.map((r) => r.targetField));
    const patch = preview.quarterlyMatrixPatch;
    const qm = next.advanceTax.quarterlyMatrix;

    if (patch.stcg111A && selectedTargets.has('capitalGains.stcg111A')) {
      qm.stcg111A =
        mode === 'add' ? addTuples(qm.stcg111A, patch.stcg111A) : [...patch.stcg111A];
    }
    if (patch.ltcg112A && selectedTargets.has('capitalGains.ltcg112A')) {
      qm.ltcg112A =
        mode === 'add' ? addTuples(qm.ltcg112A, patch.ltcg112A) : [...patch.ltcg112A];
    }
    if (
      patch.otherCg &&
      (selectedTargets.has('capitalGains.debtAndOtherStcg') ||
        selectedTargets.has('capitalGains.otherLtcg112'))
    ) {
      qm.otherCg =
        mode === 'add' ? addTuples(qm.otherCg, patch.otherCg) : [...patch.otherCg];
    }
    if (patch.dividends && selectedTargets.has('otherSources.dividends')) {
      qm.dividends =
        mode === 'add' ? addTuples(qm.dividends, patch.dividends) : [...patch.dividends];
      const prevDivQ = next.otherSources.dividendsQuarterly;
      next.otherSources.dividendsQuarterly =
        mode === 'add' && prevDivQ
          ? {
              q1: Math.max(0, prevDivQ.q1 + patch.dividends[0]),
              q2: Math.max(0, prevDivQ.q2 + patch.dividends[1]),
              q3: Math.max(0, prevDivQ.q3 + patch.dividends[2]),
              q4: Math.max(0, prevDivQ.q4 + patch.dividends[3]),
              q5: Math.max(0, prevDivQ.q5 + patch.dividends[4]),
            }
          : {
              q1: Math.max(0, patch.dividends[0]),
              q2: Math.max(0, patch.dividends[1]),
              q3: Math.max(0, patch.dividends[2]),
              q4: Math.max(0, patch.dividends[3]),
              q5: Math.max(0, patch.dividends[4]),
            };
    }
  }

  // Auto-record import source snapshot for AIS vs Form 16 vs Broker Reconciliation Matrix
  if (selectedRows.length > 0) {
    const sumByTarget = (field: ImportTargetField) =>
      selectedRows
        .filter((r) => r.targetField === field && !r.informationalOnly)
        .reduce((s, r) => s + r.amount, 0);

    const snapshot: SourceComparisonSnapshot = {
      sourceLabel: preview.detectedBroker || preview.sourceTitle,
      capturedAt: new Date().toISOString(),
      grossSalary:
        sumByTarget('salary.basicDa') +
        sumByTarget('salary.perquisites') +
        sumByTarget('salary.profitsInLieu'),
      dividends: sumByTarget('otherSources.dividends'),
      interest: sumByTarget('otherSources.savingsInterest') + sumByTarget('otherSources.fdRdBondInterest'),
      stcg111A: sumByTarget('capitalGains.stcg111A'),
      ltcg112A: sumByTarget('capitalGains.ltcg112A'),
      tdsTotal:
        sumByTarget('taxesPaid.tdsSalary') +
        sumByTarget('taxesPaid.tdsOther') +
        sumByTarget('taxesPaid.tcsCollected'),
      deductorTan: preview.deductorTan,
      assessmentYear: preview.assessmentYear,
      otherLtcg112: sumByTarget('capitalGains.otherLtcg112'),
      debtAndOtherStcg: sumByTarget('capitalGains.debtAndOtherStcg'),
      stcl: sumByTarget('capitalGains.stcl'),
      ltcl: sumByTarget('capitalGains.ltcl'),
      fnoNetPnl: sumByTarget('business.fnoNetPnl'),
      intradayNetPnl: sumByTarget('business.intradayNetPnl'),
      sec10Exempt: sumByTarget('salary.hraExempt') + sumByTarget('salary.ltaExempt'),
      parsedTradeCount: preview.parsedTradeCount,
      skippedRowsCount: preview.skippedRowsCount,
      caNotes: preview.caNotes,
    };

    const mergeSnapshots = (
      prev: SourceComparisonSnapshot | undefined,
      incoming: SourceComparisonSnapshot,
    ): SourceComparisonSnapshot => {
      if (!prev || mode !== 'add') return incoming;
      const mergedNotes = Array.from(new Set([...(prev.caNotes ?? []), ...(incoming.caNotes ?? [])]));
      const mergedLabel =
        prev.sourceLabel && !prev.sourceLabel.includes(incoming.sourceLabel)
          ? `${prev.sourceLabel} + ${incoming.sourceLabel}`
          : prev.sourceLabel || incoming.sourceLabel;
      const mergedTan =
        prev.deductorTan && incoming.deductorTan && prev.deductorTan !== incoming.deductorTan
          ? `${prev.deductorTan}, ${incoming.deductorTan}`
          : incoming.deductorTan ?? prev.deductorTan;
      return {
        sourceLabel: mergedLabel,
        capturedAt: incoming.capturedAt,
        grossSalary: prev.grossSalary + incoming.grossSalary,
        dividends: prev.dividends + incoming.dividends,
        interest: prev.interest + incoming.interest,
        stcg111A: prev.stcg111A + incoming.stcg111A,
        ltcg112A: prev.ltcg112A + incoming.ltcg112A,
        tdsTotal: prev.tdsTotal + incoming.tdsTotal,
        deductorTan: mergedTan,
        assessmentYear: incoming.assessmentYear ?? prev.assessmentYear,
        otherLtcg112: (prev.otherLtcg112 ?? 0) + (incoming.otherLtcg112 ?? 0),
        debtAndOtherStcg: (prev.debtAndOtherStcg ?? 0) + (incoming.debtAndOtherStcg ?? 0),
        stcl: (prev.stcl ?? 0) + (incoming.stcl ?? 0),
        ltcl: (prev.ltcl ?? 0) + (incoming.ltcl ?? 0),
        fnoNetPnl: (prev.fnoNetPnl ?? 0) + (incoming.fnoNetPnl ?? 0),
        intradayNetPnl: (prev.intradayNetPnl ?? 0) + (incoming.intradayNetPnl ?? 0),
        sec10Exempt: (prev.sec10Exempt ?? 0) + (incoming.sec10Exempt ?? 0),
        parsedTradeCount: (prev.parsedTradeCount ?? 0) + (incoming.parsedTradeCount ?? 0) || undefined,
        skippedRowsCount: (prev.skippedRowsCount ?? 0) + (incoming.skippedRowsCount ?? 0) || undefined,
        caNotes: mergedNotes.length > 0 ? mergedNotes : undefined,
      };
    };

    const existingRecon = next.reconciliation ?? {};
    if (preview.source === 'form16') {
      next.reconciliation = { ...existingRecon, form16: mergeSnapshots(existingRecon.form16, snapshot) };
    } else if (preview.source === 'ais' || preview.source === 'itr-prefill') {
      next.reconciliation = { ...existingRecon, ais: mergeSnapshots(existingRecon.ais, snapshot) };
    } else if (preview.source === 'zerodha' || preview.source === 'universal-broker') {
      next.reconciliation = { ...existingRecon, broker: mergeSnapshots(existingRecon.broker, snapshot) };
    }
  }

  return next;
}

/**
 * Deterministic cross-field sanity auditor executed before rendering the Import
 * Verification Preview table. Flags unusual ratios in plain English without mutating data.
 */
export function auditImportPreviewAnomalies(preview: ParsedImportPreview): string[] {
  const warnings: string[] = [];
  const totals = new Map<string, number>();

  for (const row of preview.rows) {
    if (row.informationalOnly) continue;
    const amt = Number(row.amount) || 0;
    if (amt <= 0) continue;
    totals.set(row.targetField, (totals.get(row.targetField) ?? 0) + amt);
  }

  const get = (...fields: ImportTargetField[]): number =>
    fields.reduce((acc, f) => acc + (totals.get(f) ?? 0), 0);

  const grossSalary = get('salary.basicDa', 'salary.perquisites', 'salary.profitsInLieu');
  const tdsSalary = get('taxesPaid.tdsSalary');
  const hraExempt = get('salary.hraExempt');
  const ltcg112A = get('capitalGains.ltcg112A');
  const totalSale112A = preview.schedule112APatch?.totalSaleValue ?? 0;
  const totalCost112A = preview.schedule112APatch?.totalCostValue ?? 0;
  const grossReceipts44ADA = get('business.grossReceipts44ADA');
  const businessProfit = get('business.fnoNetPnl', 'business.intradayNetPnl');
  const tdsOther = get('taxesPaid.tdsOther');
  const otherPlusBiz = get(
    'otherSources.savingsInterest',
    'otherSources.fdRdBondInterest',
    'otherSources.dividends',
    'otherSources.itRefundInterest',
    'business.grossReceipts44ADA',
    'business.fnoNetPnl',
    'business.intradayNetPnl',
  );

  if (grossSalary > 0 && tdsSalary > grossSalary * 0.4) {
    warnings.push(
      'TDS on Salary exceeds 40% of Gross Salary — check if Gross Salary and TDS were swapped or shifted by a decimal.',
    );
  }

  if (grossSalary > 0 && hraExempt > grossSalary * 0.5) {
    warnings.push(
      'HRA Exempt exceeds 50% of Gross Salary — please verify your metro/basic salary split.',
    );
  }

  if (ltcg112A > 0 && totalSale112A > 0 && totalCost112A > 0 && totalSale112A < totalCost112A) {
    warnings.push(
      'Positive LTCG 112A gain reported while Total Sale Value is less than Total Buy Cost — please verify buy and sell totals.',
    );
  }

  if (grossReceipts44ADA > 0 && businessProfit > grossReceipts44ADA) {
    warnings.push(
      'Business profit exceeds 100% of Gross Receipts (44ADA) — check turnover vs profit columns.',
    );
  }

  if (otherPlusBiz > 0 && tdsOther > otherPlusBiz * 0.35) {
    warnings.push(
      'TDS Other exceeds 35% of Other Sources + Business income — informational check (could be property sale 194-IA or crypto 194S TDS).',
    );
  }

  return warnings;
}
