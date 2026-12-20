import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  AutofillRunReport,
  AutofillScheduleKey,
  clearAutofillHighlights,
  runDomAutofill,
  SignedAutofillPayload,
  undoDomAutofill,
  UndoSnapshotEntry,
} from '../extension/autofillEngine';
import { formatINR } from '../utils/formatters';

interface MockItdPortalSandboxProps {
  payload: SignedAutofillPayload;
}

interface Sec10Row {
  id: string;
  code: string;
  amount: string;
}

interface SandboxFormValues {
  optOutNewRegime: 'Yes' | 'No';
  salarySec17_1: string;
  perquisitesSec17_2: string;
  profitsSec17_3: string;
  profTax16_iii: string;
  hpGrossRent: string;
  hpMunicipalTax: string;
  hpInterest24b: string;
  bpGrossReceipts44ADA: string;
  bpDeemedProfit44ADA: string;
  bpDigitalTurnover44AD: string;
  bpCashTurnover44AD: string;
  bpFnoNetProfit: string;
  bpIntradayProfit: string;
  bpRegularProfit: string;
  cgStcg111A: string;
  cgLtcg112A: string;
  cgOtherLtcg112: string;
  cgCryptoVda: string;
  osSavingsInterest: string;
  osDepositInterest: string;
  osDividends: string;
  osFamilyPension: string;
  ded80C: string;
  ded80CCD1B: string;
  ded80CCD2: string;
  ded80D: string;
  ded80E: string;
  ded80TTA: string;
  ded80TTB: string;
  ded80G: string;
  tpTdsSalary: string;
  tpTdsOther: string;
  tpAdvanceTax: string;
}

const EMPTY_FORM: SandboxFormValues = {
  optOutNewRegime: 'No',
  salarySec17_1: '',
  perquisitesSec17_2: '',
  profitsSec17_3: '',
  profTax16_iii: '',
  hpGrossRent: '',
  hpMunicipalTax: '',
  hpInterest24b: '',
  bpGrossReceipts44ADA: '',
  bpDeemedProfit44ADA: '',
  bpDigitalTurnover44AD: '',
  bpCashTurnover44AD: '',
  bpFnoNetProfit: '',
  bpIntradayProfit: '',
  bpRegularProfit: '',
  cgStcg111A: '',
  cgLtcg112A: '',
  cgOtherLtcg112: '',
  cgCryptoVda: '',
  osSavingsInterest: '',
  osDepositInterest: '',
  osDividends: '',
  osFamilyPension: '',
  ded80C: '',
  ded80CCD1B: '',
  ded80CCD2: '',
  ded80D: '',
  ded80E: '',
  ded80TTA: '',
  ded80TTB: '',
  ded80G: '',
  tpTdsSalary: '',
  tpTdsOther: '',
  tpAdvanceTax: '',
};

const CBDT_SCHEMA_NAME_MAP: Partial<Record<keyof SandboxFormValues, string>> = {
  salarySec17_1: 'Salaries.Salary',
  perquisitesSec17_2: 'Salaries.ValueOfPerquisites',
  profitsSec17_3: 'Salaries.ProfitsInLieuOfSalary',
  profTax16_iii: 'TaxOnEmployment',
  hpGrossRent: 'PropertyDetails.0.GrossRentReceived',
  hpMunicipalTax: 'PropertyDetails.0.TaxPaidlocalAuth',
  hpInterest24b: 'PropertyDetails.0.InterestPayable',
  bpGrossReceipts44ADA: 'NatOfBus44ADA.GrsReceipt',
  bpDeemedProfit44ADA: 'NatOfBus44ADA.PresumptiveInc44ADA',
  bpDigitalTurnover44AD: 'NatOfBus44AD.GrsTrnovrBank',
  bpCashTurnover44AD: 'NatOfBus44AD.GrsTrnovrAnyOthMode',
  bpFnoNetProfit: 'BusinessIncOthThanSpec',
  bpIntradayProfit: 'SpeculativeInc.NetPLFromSpecBus',
  bpRegularProfit: 'ProfitBeforeTax',
  cgStcg111A: 'ShortTermCapGainFor23.EquityMFonSTT',
  cgLtcg112A: 'LongTermCapGain23.SaleOfEquityShareUs112A',
  cgOtherLtcg112: 'LongTermCapGain23.SaleofLandBuildDtls',
  cgCryptoVda: 'ScheduleVDADtls.0.ConsdRecv',
  osSavingsInterest: 'IncOthThanOwnRaceHorse.InterestGross.FromSavBank',
  osDepositInterest: 'IncOthThanOwnRaceHorse.InterestGross.FromTermDeposit',
  osDividends: 'IncOthThanOwnRaceHorse.DividendGross',
  osFamilyPension: 'IncOthThanOwnRaceHorse.FamilyPension',
  ded80C: 'UsrDeductUndChapVIA.Section80C',
  ded80CCD1B: 'UsrDeductUndChapVIA.Section80CCD1B',
  ded80CCD2: 'UsrDeductUndChapVIA.Section80CCD2',
  ded80D: 'UsrDeductUndChapVIA.Section80D',
  ded80E: 'UsrDeductUndChapVIA.Section80E',
  ded80TTA: 'UsrDeductUndChapVIA.Section80TTA',
  ded80TTB: 'UsrDeductUndChapVIA.Section80TTB',
  ded80G: 'UsrDeductUndChapVIA.Section80G',
  tpTdsSalary: 'TDSonSalary.0.TotalTDSSal',
  tpTdsOther: 'TDSOthThanSalaryDtls.0.AmtClaimed',
  tpAdvanceTax: 'ScheduleIT.TaxPayment.0.Amt',
};

const toNum = (s: string) => {
  const n = Number(String(s || '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export function MockItdPortalSandbox({ payload }: MockItdPortalSandboxProps) {
  const sandboxRef = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState<SandboxFormValues>(EMPTY_FORM);
  const [sec10Rows, setSec10Rows] = useState<Sec10Row[]>([]);
  const [openSchedules, setOpenSchedules] = useState<Record<AutofillScheduleKey, boolean>>({
    regime: true,
    salary: true,
    houseProperty: false,
    business: false,
    capitalGains: false,
    otherSources: false,
    deductionsVIA: false,
    taxesPaid: false,
  });

  const [isRunning, setIsRunning] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [report, setReport] = useState<AutofillRunReport | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshotEntry[]>([]);
  const [hudDismissed, setHudDismissed] = useState(false);

  const toggleSchedule = (key: AutofillScheduleKey) => {
    setOpenSchedules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setField = (key: keyof SandboxFormValues, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddSec10Row = () => {
    setSec10Rows((prev) => [
      ...prev,
      { id: `sec10-${Date.now()}-${prev.length}`, code: '', amount: '' },
    ]);
  };

  const handleUpdateSec10Row = (id: string, patch: Partial<Sec10Row>) => {
    setSec10Rows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRemoveSec10Row = (id: string) => {
    setSec10Rows((prev) => prev.filter((r) => r.id !== id));
  };

  // Auto-computing ITD schedule totals (readOnly boxes — proves React reactive events fired!)
  const totals = useMemo(() => {
    const grossSalary =
      toNum(form.salarySec17_1) + toNum(form.perquisitesSec17_2) + toNum(form.profitsSec17_3);
    const totalSec10 = sec10Rows.reduce((s, r) => s + toNum(r.amount), 0);
    const stdDed =
      grossSalary > 0 ? Math.min(grossSalary, form.optOutNewRegime === 'Yes' ? 50_000 : 75_000) : 0;
    const netSalary = Math.max(
      0,
      grossSalary - totalSec10 - stdDed - toNum(form.profTax16_iii),
    );

    const nav = Math.max(0, toNum(form.hpGrossRent) - toNum(form.hpMunicipalTax));
    const netHp = nav - Math.round(nav * 0.3) - toNum(form.hpInterest24b);

    const netBusiness =
      toNum(form.bpDeemedProfit44ADA) +
      Math.round(toNum(form.bpDigitalTurnover44AD) * 0.06) +
      Math.round(toNum(form.bpCashTurnover44AD) * 0.08) +
      toNum(form.bpFnoNetProfit) +
      toNum(form.bpIntradayProfit) +
      toNum(form.bpRegularProfit);

    const totalCg =
      toNum(form.cgStcg111A) +
      toNum(form.cgLtcg112A) +
      toNum(form.cgOtherLtcg112) +
      toNum(form.cgCryptoVda);

    const totalOs =
      toNum(form.osSavingsInterest) +
      toNum(form.osDepositInterest) +
      toNum(form.osDividends) +
      toNum(form.osFamilyPension);

    const totalVia =
      toNum(form.ded80C) +
      toNum(form.ded80CCD1B) +
      toNum(form.ded80CCD2) +
      toNum(form.ded80D) +
      toNum(form.ded80E) +
      toNum(form.ded80TTA) +
      toNum(form.ded80TTB) +
      toNum(form.ded80G);

    const totalTaxesPaid =
      toNum(form.tpTdsSalary) + toNum(form.tpTdsOther) + toNum(form.tpAdvanceTax);

    return {
      grossSalary,
      totalSec10,
      stdDed,
      netSalary,
      netHp,
      netBusiness,
      totalCg,
      totalOs,
      totalVia,
      totalTaxesPaid,
    };
  }, [form, sec10Rows]);

  const handleRunSimulation = async (dryRun: boolean) => {
    if (!sandboxRef.current || isRunning) return;
    setIsRunning(true);
    setHudDismissed(false);
    setProgressText(dryRun ? 'Scanning schedule DOM (Dry-Run)...' : 'Starting 35ms fluid autofill...');

    try {
      const resultReport = await runDomAutofill(sandboxRef.current, payload, {
        dryRun,
        stepDelayMs: 35,
        onProgress: (entry, done, total) => {
          setProgressText(`${dryRun ? 'Previewing' : 'Verifying'} ${done}/${total}: ${entry.label}`);
        },
      });
      setReport(resultReport);
      if (!dryRun) {
        setUndoSnapshot(resultReport.undoSnapshot);
      }
      setProgressText('');
    } finally {
      setIsRunning(false);
    }
  };

  const handleUndoLastFill = () => {
    if (!sandboxRef.current) return;
    if (undoSnapshot.length > 0) {
      undoDomAutofill(sandboxRef.current, undoSnapshot);
    } else {
      clearAutofillHighlights(sandboxRef.current);
    }
    setUndoSnapshot([]);
    setReport(null);
    setProgressText('');
  };

  const handleResetSandbox = () => {
    if (sandboxRef.current) {
      clearAutofillHighlights(sandboxRef.current);
    }
    setForm(EMPTY_FORM);
    setSec10Rows([]);
    setUndoSnapshot([]);
    setReport(null);
    setProgressText('');
    setOpenSchedules({
      regime: true,
      salary: true,
      houseProperty: false,
      business: false,
      capitalGains: false,
      otherSources: false,
      deductionsVIA: false,
      taxesPaid: false,
    });
  };

  return (
    <div className="space-y-4">
      {/* Sandbox Action Bar */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3">
          <div className="min-w-0">
            <div className="micro-label text-[10px] text-[var(--accent)]">
              SIMULATED eportal.incometax.gov.in FORM · REACT CONTROLLED INPUTS
            </div>
            <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
              Mock ITD Portal Autofill Sandbox
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              Controlled inputs below reject non-reactive DOM writes and auto-compute live schedule totals.
              Test both the in-app engine AND your unpacked Chrome/Edge Extension here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full">
            <button
              type="button"
              onClick={() => void handleRunSimulation(false)}
              disabled={isRunning}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3.5 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--accent-contrast)] uppercase whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              RUN LIVE AUTOFILL SIMULATION
            </button>
            <button
              type="button"
              onClick={() => void handleRunSimulation(true)}
              disabled={isRunning}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase whitespace-nowrap transition-colors hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              DRY-RUN PREVIEW
            </button>
            <button
              type="button"
              onClick={handleUndoLastFill}
              disabled={isRunning || (!report && undoSnapshot.length === 0)}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase whitespace-nowrap transition-colors hover:border-[var(--warning)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              UNDO LAST FILL
            </button>
            <button
              type="button"
              onClick={handleResetSandbox}
              disabled={isRunning}
              className="inline-flex flex-1 sm:flex-initial min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] px-3 py-2 font-display text-[10.5px] font-bold tracking-wider leading-none text-[var(--text-secondary)] uppercase whitespace-nowrap transition-colors hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              RESET
            </button>
          </div>
        </div>

        {progressText && (
          <div className="mt-3 flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-[12px] font-semibold text-[var(--accent)]">
            <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span className="tabular-nums">{progressText}</span>
          </div>
        )}
      </div>

      {/* Floating / Sticky ACTION REQUIRED & VERIFICATION SUMMARY HUD */}
      {report && !hudDismissed && (
        <div
          role="status"
          data-testid="autofill-verification-hud"
          className="rounded-[var(--radius-card)] border-2 border-[var(--success)] bg-[var(--bg-surface)] p-4 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--success)]" strokeWidth={1.75} />
              <div className="min-w-0">
                <div className="micro-label text-[10px] text-[var(--success)]">
                  {report.mode === 'dry-run'
                    ? 'DRY-RUN PREVIEW SUMMARY'
                    : 'ACTION REQUIRED / VERIFICATION SUMMARY HUD'}
                </div>
                <div className="mt-0.5 font-display text-[14px] font-extrabold text-[var(--text-primary)] tabular-nums">
                  {report.verifiedOnScreen}/{report.totalTargetCount}{' '}
                  {report.mode === 'dry-run' ? 'Fields Matched' : 'Verified On Screen'} ·{' '}
                  {report.errorCount} Errors
                  {report.queuedOtherScreens > 0
                    ? ` · ${report.queuedOtherScreens} Other Screens`
                    : ''}
                  {report.actionRequiredCount > 0
                    ? ` · ${report.actionRequiredCount} Action Required`
                    : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
              {report.mode === 'live' && undoSnapshot.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoLastFill}
                  className="inline-flex flex-1 sm:flex-initial min-h-[38px] items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase hover:border-[var(--warning)] whitespace-nowrap"
                >
                  <Undo2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  Undo Fill
                </button>
              )}
              <button
                type="button"
                onClick={() => setHudDismissed(true)}
                className="inline-flex flex-1 sm:flex-initial min-h-[38px] items-center justify-center rounded-[var(--radius-control)] px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] uppercase hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                Hide
              </button>
            </div>
          </div>

          {report.actionRequired.length > 0 && (
            <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-2.5">
              <div className="mb-1 flex items-center gap-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--warning)] uppercase">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                Manual Action Items
              </div>
              <ul className="space-y-1 text-[12px] text-[var(--text-primary)]">
                {report.actionRequired.map((item) => (
                  <li key={item.id}>
                    <strong>{item.label}:</strong> {item.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Simulated ITD Portal Collapsible Schedule Form */}
      <div
        ref={sandboxRef}
        data-testid="mock-itd-portal-form"
        className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <div className="font-display text-[11px] font-bold tracking-widest text-[var(--text-secondary)] uppercase">
              SIMULATED ITD E-FILING PORTAL · {payload.itrForm} · AY 2027–28
            </div>
            <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              Profile: <strong className="text-[var(--text-primary)]">{payload.profileName}</strong>{' '}
              · Target Regime:{' '}
              <strong className="text-[var(--accent)]">
                {payload.regime === 'old' ? 'OLD REGIME (OPT OUT = YES)' : 'NEW REGIME (OPT OUT = NO)'}
              </strong>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] tabular-nums">
            <span className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold">
              Net Salary: <strong className="text-[var(--accent)]">{formatINR(totals.netSalary)}</strong>
            </span>
            <span className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold">
              Total VI-A: <strong className="text-[var(--accent)]">{formatINR(totals.totalVia)}</strong>
            </span>
            <span className="rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-semibold">
              Taxes Paid: <strong className="text-[var(--accent)]">{formatINR(totals.totalTaxesPaid)}</strong>
            </span>
          </div>
        </div>

        {/* Accordion 1: Regime Selection */}
        <SandboxAccordion
          scheduleKey="regime"
          title="Part A — General Information & New Regime Opt-Out"
          subtitle={`Current: Opt-Out = ${form.optOutNewRegime}`}
          open={openSchedules.regime}
          onToggle={() => toggleSchedule('regime')}
        >
          <div data-itd-row="regime" className="flex flex-wrap items-center justify-between gap-3 py-1">
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Are you opting out of New Tax Regime u/s 115BAC(6)?
            </div>
            <div className="flex items-center gap-4" data-itd-badge-slot="true">
              {(['Yes', 'No'] as const).map((opt) => (
                <label
                  key={opt}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]"
                >
                  <input
                    type="radio"
                    name="optOutNewRegime"
                    value={opt}
                    checked={form.optOutNewRegime === opt}
                    onChange={() => setField('optOutNewRegime', opt)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>{opt === 'Yes' ? 'Yes (Old Regime)' : 'No (Default New)'}</span>
                </label>
              ))}
            </div>
          </div>
        </SandboxAccordion>

        {/* Accordion 2: Schedule S (Salary) */}
        <SandboxAccordion
          scheduleKey="salary"
          title="Schedule S — Income from Salary"
          subtitle={`Net Salary: ${formatINR(totals.netSalary)}`}
          open={openSchedules.salary}
          onToggle={() => toggleSchedule('salary')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="Salary as per Sec 17(1)"
              fieldKey="salarySec17_1"
              value={form.salarySec17_1}
              onChange={(v) => setField('salarySec17_1', v)}
            />
            <SandboxInputRow
              label="Value of Perquisites u/s 17(2)"
              fieldKey="perquisitesSec17_2"
              value={form.perquisitesSec17_2}
              onChange={(v) => setField('perquisitesSec17_2', v)}
            />
            <SandboxInputRow
              label="Profits in Lieu of Salary u/s 17(3)"
              fieldKey="profitsSec17_3"
              value={form.profitsSec17_3}
              onChange={(v) => setField('profitsSec17_3', v)}
            />
            <SandboxInputRow
              label="Professional Tax u/s 16(iii)"
              fieldKey="profTax16_iii"
              value={form.profTax16_iii}
              onChange={(v) => setField('profTax16_iii', v)}
            />
          </div>

          {/* Dynamic Allowances Exempt u/s 10 */}
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                Allowances Exempt u/s 10 (Dynamic Dropdown Rows)
              </div>
              <button
                type="button"
                data-itd-action="add-sec10"
                onClick={handleAddSec10Row}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase hover:border-[var(--accent)]"
              >
                <Plus className="h-3 w-3" strokeWidth={2} />
                + Add Sec 10 Exemption
              </button>
            </div>

            {sec10Rows.length === 0 ? (
              <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                No Sec 10 exemption rows added yet. Autofill will automatically click "+ Add Sec 10 Exemption"
                when Old Regime HRA 10(13A) or LTA 10(5) is active.
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                {sec10Rows.map((row) => (
                  <div
                    key={row.id}
                    data-itd-sec10-row="true"
                    data-itd-row="sec10"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <select
                      aria-label="Section 10 Exemption Code"
                      value={row.code}
                      onChange={(e) => handleUpdateSec10Row(row.id, { code: e.target.value })}
                      className="min-w-[210px] flex-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)]"
                    >
                      <option value="">-- Select Sec 10 Nature --</option>
                      <option value="10(13A)">10(13A) — House Rent Allowance (HRA)</option>
                      <option value="10(5)">10(5) — Leave Travel Assistance (LTA)</option>
                    </select>
                    <div className="flex items-center gap-1.5" data-itd-badge-slot="true">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Section 10 Exempt Amount"
                        placeholder="0"
                        value={row.amount}
                        onChange={(e) => handleUpdateSec10Row(row.id, { amount: e.target.value })}
                        className="w-[150px] rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-[12.5px] font-semibold tabular-nums text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveSec10Row(row.id)}
                        aria-label="Remove exemption row"
                        className="rounded p-1.5 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Read-only portal auto-computed boxes */}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <ReadOnlyTotalBox label="Auto: Standard Deduction 16(ia)" amount={totals.stdDed} />
            <ReadOnlyTotalBox label="Auto: Exempt u/s 10 Total" amount={totals.totalSec10} />
            <ReadOnlyTotalBox label="Auto: Net Taxable Salary" amount={totals.netSalary} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 3: Schedule HP */}
        <SandboxAccordion
          scheduleKey="houseProperty"
          title="Schedule HP — Income from House Property"
          subtitle={`Net HP: ${formatINR(totals.netHp)}`}
          open={openSchedules.houseProperty}
          onToggle={() => toggleSchedule('houseProperty')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="Annual Value / Gross Rent"
              fieldKey="hpGrossRent"
              value={form.hpGrossRent}
              onChange={(v) => setField('hpGrossRent', v)}
            />
            <SandboxInputRow
              label="Municipal Taxes Paid"
              fieldKey="hpMunicipalTax"
              value={form.hpMunicipalTax}
              onChange={(v) => setField('hpMunicipalTax', v)}
            />
            <SandboxInputRow
              label="24(b) Interest Payable"
              fieldKey="hpInterest24b"
              value={form.hpInterest24b}
              onChange={(v) => setField('hpInterest24b', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Net Income / (Loss) from House Property" amount={totals.netHp} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 3B: Schedule BP / 44ADA / 44AD */}
        <SandboxAccordion
          scheduleKey="business"
          title="Schedule BP / 44ADA / 44AD — Business & Profession"
          subtitle={`Net BP/F&O: ${formatINR(totals.netBusiness)}`}
          open={openSchedules.business}
          onToggle={() => toggleSchedule('business')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="Gross Receipts u/s 44ADA"
              fieldKey="bpGrossReceipts44ADA"
              value={form.bpGrossReceipts44ADA}
              onChange={(v) => setField('bpGrossReceipts44ADA', v)}
            />
            <SandboxInputRow
              label="Presumptive Income u/s 44ADA"
              fieldKey="bpDeemedProfit44ADA"
              value={form.bpDeemedProfit44ADA}
              onChange={(v) => setField('bpDeemedProfit44ADA', v)}
            />
            <SandboxInputRow
              label="6% Digital Turnover 44AD"
              fieldKey="bpDigitalTurnover44AD"
              value={form.bpDigitalTurnover44AD}
              onChange={(v) => setField('bpDigitalTurnover44AD', v)}
            />
            <SandboxInputRow
              label="8% Other Turnover 44AD"
              fieldKey="bpCashTurnover44AD"
              value={form.bpCashTurnover44AD}
              onChange={(v) => setField('bpCashTurnover44AD', v)}
            />
            <SandboxInputRow
              label="F&O / Non-Speculative Profit"
              fieldKey="bpFnoNetProfit"
              value={form.bpFnoNetProfit}
              onChange={(v) => setField('bpFnoNetProfit', v)}
            />
            <SandboxInputRow
              label="Speculative Activity / Intraday"
              fieldKey="bpIntradayProfit"
              value={form.bpIntradayProfit}
              onChange={(v) => setField('bpIntradayProfit', v)}
            />
            <SandboxInputRow
              label="Regular Books Net Profit"
              fieldKey="bpRegularProfit"
              value={form.bpRegularProfit}
              onChange={(v) => setField('bpRegularProfit', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Net Business / F&O Income" amount={totals.netBusiness} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 4: Schedule CG */}
        <SandboxAccordion
          scheduleKey="capitalGains"
          title="Schedule CG / 112A — Capital Gains"
          subtitle={`Total CG: ${formatINR(totals.totalCg)}`}
          open={openSchedules.capitalGains}
          onToggle={() => toggleSchedule('capitalGains')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="STCG u/s 111A (20% Equity)"
              fieldKey="cgStcg111A"
              value={form.cgStcg111A}
              onChange={(v) => setField('cgStcg111A', v)}
            />
            <SandboxInputRow
              label="LTCG u/s 112A (12.5% Listed Equity)"
              fieldKey="cgLtcg112A"
              value={form.cgLtcg112A}
              onChange={(v) => setField('cgLtcg112A', v)}
            />
            <SandboxInputRow
              label="Other LTCG u/s 112 (Property / Gold)"
              fieldKey="cgOtherLtcg112"
              value={form.cgOtherLtcg112}
              onChange={(v) => setField('cgOtherLtcg112', v)}
            />
            <SandboxInputRow
              label="Virtual Digital Assets u/s 115BBH (30%)"
              fieldKey="cgCryptoVda"
              value={form.cgCryptoVda}
              onChange={(v) => setField('cgCryptoVda', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Total Schedule CG" amount={totals.totalCg} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 5: Schedule OS */}
        <SandboxAccordion
          scheduleKey="otherSources"
          title="Schedule OS — Income from Other Sources"
          subtitle={`Total OS: ${formatINR(totals.totalOs)}`}
          open={openSchedules.otherSources}
          onToggle={() => toggleSchedule('otherSources')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="Savings Bank Interest"
              fieldKey="osSavingsInterest"
              value={form.osSavingsInterest}
              onChange={(v) => setField('osSavingsInterest', v)}
            />
            <SandboxInputRow
              label="Deposit Interest (FD / RD)"
              fieldKey="osDepositInterest"
              value={form.osDepositInterest}
              onChange={(v) => setField('osDepositInterest', v)}
            />
            <SandboxInputRow
              label="Dividend Income"
              fieldKey="osDividends"
              value={form.osDividends}
              onChange={(v) => setField('osDividends', v)}
            />
            <SandboxInputRow
              label="Family Pension"
              fieldKey="osFamilyPension"
              value={form.osFamilyPension}
              onChange={(v) => setField('osFamilyPension', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Total Income from Other Sources" amount={totals.totalOs} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 6: Schedule VI-A */}
        <SandboxAccordion
          scheduleKey="deductionsVIA"
          title="Schedule VI-A — Chapter VI-A Deductions"
          subtitle={`Total VI-A: ${formatINR(totals.totalVia)}`}
          open={openSchedules.deductionsVIA}
          onToggle={() => toggleSchedule('deductionsVIA')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="Sec 80C Investments"
              fieldKey="ded80C"
              value={form.ded80C}
              onChange={(v) => setField('ded80C', v)}
            />
            <SandboxInputRow
              label="Sec 80CCD(1B) Self NPS"
              fieldKey="ded80CCD1B"
              value={form.ded80CCD1B}
              onChange={(v) => setField('ded80CCD1B', v)}
            />
            <SandboxInputRow
              label="Sec 80CCD(2) Employer NPS"
              fieldKey="ded80CCD2"
              value={form.ded80CCD2}
              onChange={(v) => setField('ded80CCD2', v)}
            />
            <SandboxInputRow
              label="Sec 80D Health Insurance"
              fieldKey="ded80D"
              value={form.ded80D}
              onChange={(v) => setField('ded80D', v)}
            />
            <SandboxInputRow
              label="Sec 80E Education Loan"
              fieldKey="ded80E"
              value={form.ded80E}
              onChange={(v) => setField('ded80E', v)}
            />
            <SandboxInputRow
              label="Sec 80TTA Savings Interest"
              fieldKey="ded80TTA"
              value={form.ded80TTA}
              onChange={(v) => setField('ded80TTA', v)}
            />
            <SandboxInputRow
              label="Sec 80TTB Senior Interest"
              fieldKey="ded80TTB"
              value={form.ded80TTB}
              onChange={(v) => setField('ded80TTB', v)}
            />
            <SandboxInputRow
              label="Sec 80G Donations"
              fieldKey="ded80G"
              value={form.ded80G}
              onChange={(v) => setField('ded80G', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Total Chapter VI-A Deductions" amount={totals.totalVia} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 7: Schedule Taxes Paid */}
        <SandboxAccordion
          scheduleKey="taxesPaid"
          title="Schedule TDS1 / TDS2 / IT — Taxes Paid"
          subtitle={`Total Credits: ${formatINR(totals.totalTaxesPaid)}`}
          open={openSchedules.taxesPaid}
          onToggle={() => toggleSchedule('taxesPaid')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <SandboxInputRow
              label="TDS on Salary (Schedule TDS1)"
              fieldKey="tpTdsSalary"
              value={form.tpTdsSalary}
              onChange={(v) => setField('tpTdsSalary', v)}
            />
            <SandboxInputRow
              label="TDS Other Than Salary (TDS2)"
              fieldKey="tpTdsOther"
              value={form.tpTdsOther}
              onChange={(v) => setField('tpTdsOther', v)}
            />
            <SandboxInputRow
              label="Advance / Self-Assessment Tax"
              fieldKey="tpAdvanceTax"
              value={form.tpAdvanceTax}
              onChange={(v) => setField('tpAdvanceTax', v)}
            />
          </div>
          <div className="mt-3">
            <ReadOnlyTotalBox label="Auto: Total Tax Credits Verified" amount={totals.totalTaxesPaid} highlight />
          </div>
        </SandboxAccordion>
      </div>

      {/* Real-Time VERIFIED MATCH Audit Ledger */}
      {report && (
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="micro-label text-[10px] text-[var(--text-secondary)]">
                POST-WRITE 60MS READBACK VERIFICATION
              </div>
              <h4 className="font-display text-[13.5px] font-bold text-[var(--text-primary)]">
                Autofill Audit Ledger ({report.entries.length} Targeted Fields)
              </h4>
            </div>
            <span className="rounded bg-[var(--accent-soft)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase tabular-nums">
              {report.verifiedCount}/{report.totalTargetCount} VERIFIED MATCH
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border)] font-display text-[10px] tracking-wider text-[var(--text-secondary)] uppercase">
                  <th className="py-2 pr-3">Portal Field</th>
                  <th className="py-2 pr-3">Resolver Tier</th>
                  <th className="py-2 pr-3 text-right">Target</th>
                  <th className="py-2 pr-3 text-right">Readback</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {report.entries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{e.label}</td>
                    <td className="py-2 pr-3 text-[11px] text-[var(--text-secondary)]">{e.tier}</td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                      {/^\d+$/.test(e.targetValue) ? formatINR(Number(e.targetValue)) : e.targetValue}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {/^\d+$/.test(e.readbackValue)
                        ? formatINR(Number(e.readbackValue))
                        : e.readbackValue || '—'}
                    </td>
                    <td className="py-2 text-right">
                      <span
                        className={`inline-block rounded px-2 py-0.5 font-display text-[9.5px] font-bold tracking-wider uppercase ${
                          e.status === 'verified' && e.prefillUpdated
                            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                            : e.status === 'verified'
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : e.status === 'dry-run-match'
                                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                                : 'bg-[var(--warning-soft)] text-[var(--warning)]'
                        }`}
                      >
                        {e.status === 'verified' && e.prefillUpdated
                          ? `UPDATED PREFILL (${e.previousPrefillValue ? formatINR(Number(e.previousPrefillValue)) : 'Old'})`
                          : e.status === 'verified'
                            ? 'VERIFIED MATCH'
                            : e.status === 'dry-run-match'
                              ? 'DRY-RUN MATCH'
                              : e.status === 'mismatch'
                                ? 'MISMATCH'
                                : 'ACTION NEEDED'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function SandboxAccordion({
  scheduleKey,
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  scheduleKey: AutofillScheduleKey;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      data-itd-schedule={scheduleKey}
      className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)]"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
      >
        <span className="flex items-center gap-2">
          {open ? (
            <ChevronDown className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
          )}
          <span className="font-display text-[11.5px] font-bold tracking-wide text-[var(--text-primary)]">
            {title}
          </span>
        </span>
        <span className="text-[11.5px] font-semibold tabular-nums text-[var(--text-secondary)]">
          {subtitle}
        </span>
      </button>
      {open && <div className="border-t border-[var(--border)] p-3.5">{children}</div>}
    </section>
  );
}

function SandboxInputRow({
  label,
  fieldKey,
  value,
  onChange,
}: {
  label: string;
  fieldKey: keyof SandboxFormValues;
  value: string;
  onChange: (val: string) => void;
}) {
  const schemaName = CBDT_SCHEMA_NAME_MAP[fieldKey] ?? fieldKey;
  return (
    <div
      data-itd-row={fieldKey}
      className="flex flex-col justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5" data-itd-badge-slot="true">
        <label
          htmlFor={`sandbox-${fieldKey}`}
          className="text-[11.5px] font-medium text-[var(--text-secondary)]"
        >
          {label}
        </label>
      </div>
      <input
        id={`sandbox-${fieldKey}`}
        name={schemaName}
        data-itd-field={fieldKey}
        type="text"
        inputMode="numeric"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-[13px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
      />
    </div>
  );
}

function ReadOnlyTotalBox({
  label,
  amount,
  highlight,
}: {
  label: string;
  amount: number;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
      <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
      <input
        type="text"
        readOnly
        aria-label={label}
        value={formatINR(amount)}
        className={`w-[125px] bg-transparent text-right font-display text-[12.5px] font-bold tabular-nums focus:outline-none ${
          highlight ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
        }`}
      />
    </div>
  );
}
