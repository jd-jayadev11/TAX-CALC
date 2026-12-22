import {
  AdvanceTaxChallan,
  AgeBracket,
  FivePeriodTuple,
  NavTabId,
  QuarterlyIncomeMatrix,
  ResidentialStatus,
  SourceComparisonSnapshot,
  TaxInputState,
} from '../engine/types';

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
  | 'taxesPaid.tdsSalary'
  | 'taxesPaid.tdsOther'
  | 'taxesPaid.tcsCollected'
  | 'taxesPaid.advanceTaxChallans'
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
  fnoAbsoluteTurnover?: number;
  auditWarning?: string | null;
  summaryNotes: string[];
  recommendedJumpTab: NavTabId;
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
