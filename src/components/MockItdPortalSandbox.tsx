import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Lock,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  AutofillRunReport,
  clearAutofillHighlights,
  runDomAutofill,
  SignedAutofillPayload,
  undoDomAutofill,
  UndoSnapshotEntry,
} from '../extension/legacyAutofillEngine';
import { formatINR } from '../utils/formatters';

interface MockItdPortalSandboxProps {
  payload: SignedAutofillPayload;
}

type PortalViewMode = 'ITR-2' | 'ITR-3';

type SandboxAccordionKey =
  | 'regime'
  | 'salary'
  | 'houseProperty'
  | 'manufacturing'
  | 'trading'
  | 'business'
  | 'capitalGains'
  | 'otherSources'
  | 'deductionsVIA'
  | 'taxesPaid';

type ConfirmableScheduleKey = 'manufacturing' | 'trading';

type Health80DBucketKey =
  | 'Sec80DSelfFamHIDtls'
  | 'Sec80DSelfFamSrCtznHIDtls'
  | 'Sec80DParentsHIDtls'
  | 'Sec80DParentsSrCtznHIDtls';

interface Sec10Row {
  id: string;
  code: string;
  amount: string;
}

interface ExtraEmployerRow {
  id: string;
  index: number;
  name: string;
  salarySec17_1: string;
  perquisitesSec17_2: string;
  profitsSec17_3: string;
  profTax16_iii: string;
}

interface ExtraPropertyRow {
  id: string;
  index: number;
  grossRent: string;
  municipalTax: string;
  interest24b: string;
}

interface Presumptive44ADARow {
  id: string;
  grossReceipt: string;
  deemedProfit: string;
}

interface Presumptive44ADRow {
  id: string;
  digitalTurnover: string;
  cashTurnover: string;
}

interface Schedule112ARow {
  id: string;
  isin: string;
  salePrice: string;
  costAcq: string;
}

interface ScheduleVDARow {
  id: string;
  consideration: string;
  costAcq: string;
}

interface Schedule80CRow {
  id: string;
  identificationNo: string;
  amount: string;
}

interface Schedule80DInsRow {
  id: string;
  insurer: string;
  amount: string;
}

interface ManufacturingFormValues {
  openingRawMat: string;
  purchases: string;
  directWages: string;
  closingRawMat: string;
}

interface TradingFormValues {
  saleOfGoods: string;
  saleOfServices: string;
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

interface SandboxStateSnapshot {
  form: SandboxFormValues;
  manufacturing: ManufacturingFormValues;
  trading: TradingFormValues;
  sec10Rows: Sec10Row[];
  extraEmployers: ExtraEmployerRow[];
  extraProperties: ExtraPropertyRow[];
  bp44ADARows: Presumptive44ADARow[];
  bp44ADRows: Presumptive44ADRow[];
  rows112A: Schedule112ARow[];
  rowsVDA: ScheduleVDARow[];
  rows80C: Schedule80CRow[];
  rows80D: Record<Health80DBucketKey, Schedule80DInsRow[]>;
  confirmedSchedules: Record<ConfirmableScheduleKey, boolean>;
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

const EMPTY_MANUFACTURING: ManufacturingFormValues = {
  openingRawMat: '',
  purchases: '',
  directWages: '',
  closingRawMat: '',
};

const EMPTY_TRADING: TradingFormValues = {
  saleOfGoods: '',
  saleOfServices: '',
};

const EMPTY_80D_BUCKETS: Record<Health80DBucketKey, Schedule80DInsRow[]> = {
  Sec80DSelfFamHIDtls: [],
  Sec80DSelfFamSrCtznHIDtls: [],
  Sec80DParentsHIDtls: [],
  Sec80DParentsSrCtznHIDtls: [],
};

const INITIAL_CONFIRMED: Record<ConfirmableScheduleKey, boolean> = {
  manufacturing: false,
  trading: false,
};

const INITIAL_OPEN_SCHEDULES: Record<SandboxAccordionKey, boolean> = {
  regime: true,
  salary: true,
  houseProperty: false,
  manufacturing: false,
  trading: false,
  business: false,
  capitalGains: false,
  otherSources: false,
  deductionsVIA: false,
  taxesPaid: false,
};

// Exact gate DOM IDs from src/extension/itdSchemaRegistry.ts
const GATES = {
  salaryMulti: 'ScheduleS.Salaries_add_lbl',
  sec10: 'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
  houseProperty: 'ScheduleHP.PropertyDetails_add_lbl',
  bp44ADA: 'PARTA_PL.NatOfBus44ADA_add_lbl',
  bp44AD: 'PARTA_PL.NatOfBus44AD_add_lbl',
  schedule112A: 'Schedule112A.Schedule112ADtls_add_lbl',
  scheduleVDA: 'ScheduleVDA.ScheduleVDADtls_add_lbl',
  d80Self: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls_add_lbl',
  d80SelfSr: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.Sch80DInsDtls_add_lbl',
  d80Parents: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.Sch80DInsDtls_add_lbl',
  d80ParentsSr: 'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.Sch80DInsDtls_add_lbl',
} as const;

const HEALTH_80D_META: ReadonlyArray<{
  key: Health80DBucketKey;
  label: string;
  gateId: string;
  hint: string;
}> = [
  {
    key: 'Sec80DSelfFamHIDtls',
    label: 'Self & Family (Non-Senior <60)',
    gateId: GATES.d80Self,
    hint: 'Up to ₹25,000',
  },
  {
    key: 'Sec80DSelfFamSrCtznHIDtls',
    label: 'Self & Family (Senior 60+)',
    gateId: GATES.d80SelfSr,
    hint: 'Up to ₹50,000',
  },
  {
    key: 'Sec80DParentsHIDtls',
    label: 'Parents (Non-Senior <60)',
    gateId: GATES.d80Parents,
    hint: 'Up to ₹25,000',
  },
  {
    key: 'Sec80DParentsSrCtznHIDtls',
    label: 'Parents (Senior 60+)',
    gateId: GATES.d80ParentsSr,
    hint: 'Up to ₹50,000',
  },
];

const CBDT_SCHEMA_NAME_MAP: Partial<Record<keyof SandboxFormValues, string>> = {
  salarySec17_1: 'ScheduleS.Salaries.0.Salarys.Salary',
  perquisitesSec17_2: 'ScheduleS.Salaries.0.Salarys.ValueOfPerquisites',
  profitsSec17_3: 'ScheduleS.Salaries.0.Salarys.ProfitsinLieuOfSalary',
  profTax16_iii: 'ScheduleS.DeductionUs16.0.ProfessionalTaxUs16iii',
  hpGrossRent: 'ScheduleHP.PropertyDetails.0.Rentdetails.AnnualLetableValue',
  hpMunicipalTax: 'ScheduleHP.PropertyDetails.0.Rentdetails.LocalTaxes',
  hpInterest24b: 'ScheduleHP.PropertyDetails.0.Rentdetails.Section24B.Section24BDtls.InterestUs24B',
  bpGrossReceipts44ADA: 'NatOfBus44ADA.GrsReceipt',
  bpDeemedProfit44ADA: 'NatOfBus44ADA.PresumptiveInc44ADA',
  bpDigitalTurnover44AD: 'NatOfBus44AD.GrsTrnovrBank',
  bpCashTurnover44AD: 'NatOfBus44AD.GrsTrnovrAnyOthMode',
  bpFnoNetProfit: 'ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C',
  bpIntradayProfit: 'ITR3ScheduleBP.SpecBusinessInc.NetPLFrmSpecBus',
  bpRegularProfit: 'ITR3ScheduleBP.BusinessIncOthThanSpec.ProfBfrTaxPL',
  cgStcg111A: 'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.FullConsideration',
  cgLtcg112A: 'Schedule112A.Schedule112ADtls.SalePricePerShareUnit',
  cgOtherLtcg112:
    'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.FullValueConsdRecvUnUs50C',
  cgCryptoVda: 'ScheduleVDA.ScheduleVDADtls.ConsiderationReceived',
  osSavingsInterest: 'IncOthThanOwnRaceHorse.InterestGross.FromSavBank',
  osDepositInterest: 'IncOthThanOwnRaceHorse.InterestGross.FromTermDeposit',
  osDividends: 'IncOthThanOwnRaceHorse.DividendGross',
  osFamilyPension: 'IncOthThanOwnRaceHorse.FamilyPension',
  ded80C: 'ScheduleVIA.UsrDeductUndChapVIA.Section80C',
  ded80CCD1B: 'ScheduleVIA.UsrDeductUndChapVIA.Section80CCD1B',
  ded80CCD2: 'ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployer',
  ded80D: 'ScheduleVIA.UsrDeductUndChapVIA.Section80D',
  ded80E: 'ScheduleVIA.UsrDeductUndChapVIA.Section80E',
  ded80TTA: 'ScheduleVIA.UsrDeductUndChapVIA.Section80TTA',
  ded80TTB: 'ScheduleVIA.UsrDeductUndChapVIA.Section80TTB',
  ded80G: 'ScheduleVIA.UsrDeductUndChapVIA.Section80G',
  tpTdsSalary: 'ScheduleTDS1.TDSonSalary.TotalTDSSal',
  tpTdsOther: 'ScheduleTDS2.TDSOthThanSalaryDtls.TotTDSOnAmtPaid',
  tpAdvanceTax: 'ScheduleIT.TaxPayment.Amt',
};

const toNum = (s: string) => {
  const n = Number(String(s || '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

let seqCounter = 1;
const nextRowId = (prefix: string) => `${prefix}-${Date.now()}-${seqCounter++}`;

export function MockItdPortalSandbox({ payload }: MockItdPortalSandboxProps) {
  const sandboxRef = useRef<HTMLDivElement>(null);
  const [portalView, setPortalView] = useState<PortalViewMode>(() =>
    payload.itrForm === 'ITR-3' ? 'ITR-3' : 'ITR-2',
  );

  // Auto-sync sandbox view whenever payload.itrForm switches
  useEffect(() => {
    setPortalView(payload.itrForm === 'ITR-3' ? 'ITR-3' : 'ITR-2');
  }, [payload.itrForm]);

  const [form, setForm] = useState<SandboxFormValues>(EMPTY_FORM);
  const [manufacturing, setManufacturing] = useState<ManufacturingFormValues>(EMPTY_MANUFACTURING);
  const [trading, setTrading] = useState<TradingFormValues>(EMPTY_TRADING);
  const [sec10Rows, setSec10Rows] = useState<Sec10Row[]>([]);
  const [extraEmployers, setExtraEmployers] = useState<ExtraEmployerRow[]>([]);
  const [extraProperties, setExtraProperties] = useState<ExtraPropertyRow[]>([]);
  const [bp44ADARows, setBp44ADARows] = useState<Presumptive44ADARow[]>([]);
  const [bp44ADRows, setBp44ADRows] = useState<Presumptive44ADRow[]>([]);
  const [rows112A, setRows112A] = useState<Schedule112ARow[]>([]);
  const [rowsVDA, setRowsVDA] = useState<ScheduleVDARow[]>([]);
  const [rows80C, setRows80C] = useState<Schedule80CRow[]>([]);
  const [rows80D, setRows80D] =
    useState<Record<Health80DBucketKey, Schedule80DInsRow[]>>(EMPTY_80D_BUCKETS);
  const [confirmedSchedules, setConfirmedSchedules] =
    useState<Record<ConfirmableScheduleKey, boolean>>(INITIAL_CONFIRMED);
  const [openSchedules, setOpenSchedules] =
    useState<Record<SandboxAccordionKey, boolean>>(INITIAL_OPEN_SCHEDULES);

  const [isRunning, setIsRunning] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [report, setReport] = useState<AutofillRunReport | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoSnapshotEntry[]>([]);
  const [stateSnapshot, setStateSnapshot] = useState<SandboxStateSnapshot | null>(null);
  const [hudDismissed, setHudDismissed] = useState(false);

  const isItr3 = portalView === 'ITR-3';

  const getHp24bName = (index: number) =>
    isItr3
      ? `ScheduleHP.PropertyDetails.${index}.Rentdetails.Section24B`
      : `ScheduleHP.PropertyDetails.${index}.Rentdetails.Section24B.Section24BDtls.InterestUs24B`;

  const toggleSchedule = (key: SandboxAccordionKey) => {
    setOpenSchedules((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setField = (key: keyof SandboxFormValues, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setMfgField = (key: keyof ManufacturingFormValues, value: string) => {
    setManufacturing((prev) => ({ ...prev, [key]: value }));
    setConfirmedSchedules((prev) => (prev.manufacturing ? { ...prev, manufacturing: false } : prev));
  };

  const setTradingField = (key: keyof TradingFormValues, value: string) => {
    setTrading((prev) => ({ ...prev, [key]: value }));
    setConfirmedSchedules((prev) => (prev.trading ? { ...prev, trading: false } : prev));
  };

  const handleConfirmSchedule = (key: ConfirmableScheduleKey) => {
    setConfirmedSchedules((prev) => ({ ...prev, [key]: true }));
  };

  // Dynamic gate handlers
  const handleAddSec10Row = () => {
    setSec10Rows((prev) => [...prev, { id: nextRowId('sec10'), code: '', amount: '' }]);
  };

  const handleAddEmployerRow = () => {
    setExtraEmployers((prev) => [
      ...prev,
      {
        id: nextRowId('emp'),
        index: prev.length + 1,
        name: `Employer ${prev.length + 2}`,
        salarySec17_1: '',
        perquisitesSec17_2: '',
        profitsSec17_3: '',
        profTax16_iii: '',
      },
    ]);
  };

  const handleAddPropertyRow = () => {
    setExtraProperties((prev) => [
      ...prev,
      {
        id: nextRowId('prop'),
        index: prev.length + 1,
        grossRent: '',
        municipalTax: '',
        interest24b: '',
      },
    ]);
  };

  const handleAdd44ADARow = () => {
    setBp44ADARows((prev) => [
      ...prev,
      { id: nextRowId('44ada'), grossReceipt: '', deemedProfit: '' },
    ]);
  };

  const handleAdd44ADRow = () => {
    setBp44ADRows((prev) => [
      ...prev,
      { id: nextRowId('44ad'), digitalTurnover: '', cashTurnover: '' },
    ]);
  };

  const handleAdd112ARow = () => {
    setRows112A((prev) => [
      ...prev,
      { id: nextRowId('112a'), isin: '', salePrice: '', costAcq: '' },
    ]);
  };

  const handleAddVDARow = () => {
    setRowsVDA((prev) => [...prev, { id: nextRowId('vda'), consideration: '', costAcq: '' }]);
  };

  const handleAdd80CRow = () => {
    setRows80C((prev) => [...prev, { id: nextRowId('80c'), identificationNo: '', amount: '' }]);
  };

  const handleAdd80DRow = (bucket: Health80DBucketKey) => {
    setRows80D((prev) => ({
      ...prev,
      [bucket]: [...prev[bucket], { id: nextRowId(bucket), insurer: '', amount: '' }],
    }));
  };

  // Auto-computing ITD schedule totals (readOnly formula boxes — never mutated by autofill)
  const totals = useMemo(() => {
    const extraSalGross = extraEmployers.reduce(
      (s, e) => s + toNum(e.salarySec17_1) + toNum(e.perquisitesSec17_2) + toNum(e.profitsSec17_3),
      0,
    );
    const extraSalPT = extraEmployers.reduce((s, e) => s + toNum(e.profTax16_iii), 0);
    const grossSalary =
      toNum(form.salarySec17_1) +
      toNum(form.perquisitesSec17_2) +
      toNum(form.profitsSec17_3) +
      extraSalGross;
    const totalSec10 = sec10Rows.reduce((s, r) => s + toNum(r.amount), 0);
    const stdDed =
      grossSalary > 0 ? Math.min(grossSalary, form.optOutNewRegime === 'Yes' ? 50_000 : 75_000) : 0;
    const netSalary = Math.max(
      0,
      grossSalary - totalSec10 - stdDed - toNum(form.profTax16_iii) - extraSalPT,
    );

    const hpBaseNav = Math.max(0, toNum(form.hpGrossRent) - toNum(form.hpMunicipalTax));
    const hpBaseNet = hpBaseNav - Math.round(hpBaseNav * 0.3) - toNum(form.hpInterest24b);
    const extraHpInterest = extraProperties.reduce((s, p) => s + toNum(p.interest24b), 0);
    const extraHpNet = extraProperties.reduce((s, p) => {
      const nav = Math.max(0, toNum(p.grossRent) - toNum(p.municipalTax));
      return s + (nav - Math.round(nav * 0.3) - toNum(p.interest24b));
    }, 0);
    const totalHpInterest24b = toNum(form.hpInterest24b) + extraHpInterest;
    const netHp = hpBaseNet + extraHpNet;

    const costOfGoodsPrdcd =
      toNum(manufacturing.openingRawMat) +
      toNum(manufacturing.purchases) +
      toNum(manufacturing.directWages) -
      toNum(manufacturing.closingRawMat);

    const tradingGrossProfit =
      toNum(trading.saleOfGoods) + toNum(trading.saleOfServices) - costOfGoodsPrdcd;

    const dynamic44ADAProfit = bp44ADARows.reduce((s, r) => s + toNum(r.deemedProfit), 0);
    const dynamic44ADProfit = bp44ADRows.reduce(
      (s, r) =>
        s +
        Math.round(toNum(r.digitalTurnover) * 0.06) +
        Math.round(toNum(r.cashTurnover) * 0.08),
      0,
    );

    const netBusiness =
      toNum(form.bpDeemedProfit44ADA) +
      dynamic44ADAProfit +
      Math.round(toNum(form.bpDigitalTurnover44AD) * 0.06) +
      Math.round(toNum(form.bpCashTurnover44AD) * 0.08) +
      dynamic44ADProfit +
      toNum(form.bpFnoNetProfit) +
      toNum(form.bpIntradayProfit) +
      toNum(form.bpRegularProfit);

    const dynamic112A = rows112A.reduce(
      (s, r) => s + Math.max(0, toNum(r.salePrice) - toNum(r.costAcq)),
      0,
    );
    const dynamicVDA = rowsVDA.reduce((s, r) => s + toNum(r.consideration), 0);

    const totalCg =
      toNum(form.cgStcg111A) +
      (rows112A.length > 0 ? dynamic112A : toNum(form.cgLtcg112A)) +
      toNum(form.cgOtherLtcg112) +
      (rowsVDA.length > 0 ? dynamicVDA : toNum(form.cgCryptoVda));

    const totalOs =
      toNum(form.osSavingsInterest) +
      toNum(form.osDepositInterest) +
      toNum(form.osDividends) +
      toNum(form.osFamilyPension);

    const total80CFromSchedule = rows80C.reduce((s, r) => s + toNum(r.amount), 0);
    const total80DFromSchedule = HEALTH_80D_META.reduce(
      (sum, bucket) => sum + rows80D[bucket.key].reduce((s, r) => s + toNum(r.amount), 0),
      0,
    );

    const effective80C = isItr3 ? total80CFromSchedule : toNum(form.ded80C);
    const effective80D = isItr3 ? total80DFromSchedule : toNum(form.ded80D) + total80DFromSchedule;

    const totalVia =
      effective80C +
      toNum(form.ded80CCD1B) +
      toNum(form.ded80CCD2) +
      effective80D +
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
      totalHpInterest24b,
      netHp,
      costOfGoodsPrdcd,
      tradingGrossProfit,
      netBusiness,
      totalCg,
      totalOs,
      total80CFromSchedule,
      total80DFromSchedule,
      effective80C,
      effective80D,
      totalVia,
      totalTaxesPaid,
    };
  }, [
    form,
    manufacturing,
    trading,
    sec10Rows,
    extraEmployers,
    extraProperties,
    bp44ADARows,
    bp44ADRows,
    rows112A,
    rowsVDA,
    rows80C,
    rows80D,
    isItr3,
  ]);

  const captureSnapshot = (): SandboxStateSnapshot => ({
    form: { ...form },
    manufacturing: { ...manufacturing },
    trading: { ...trading },
    sec10Rows: sec10Rows.map((r) => ({ ...r })),
    extraEmployers: extraEmployers.map((r) => ({ ...r })),
    extraProperties: extraProperties.map((r) => ({ ...r })),
    bp44ADARows: bp44ADARows.map((r) => ({ ...r })),
    bp44ADRows: bp44ADRows.map((r) => ({ ...r })),
    rows112A: rows112A.map((r) => ({ ...r })),
    rowsVDA: rowsVDA.map((r) => ({ ...r })),
    rows80C: rows80C.map((r) => ({ ...r })),
    rows80D: {
      Sec80DSelfFamHIDtls: rows80D.Sec80DSelfFamHIDtls.map((r) => ({ ...r })),
      Sec80DSelfFamSrCtznHIDtls: rows80D.Sec80DSelfFamSrCtznHIDtls.map((r) => ({ ...r })),
      Sec80DParentsHIDtls: rows80D.Sec80DParentsHIDtls.map((r) => ({ ...r })),
      Sec80DParentsSrCtznHIDtls: rows80D.Sec80DParentsSrCtznHIDtls.map((r) => ({ ...r })),
    },
    confirmedSchedules: { ...confirmedSchedules },
  });

  const handleRunSimulation = async (dryRun: boolean) => {
    if (!sandboxRef.current || isRunning) return;
    setIsRunning(true);
    setHudDismissed(false);
    setProgressText(dryRun ? 'Scanning schedule DOM (Dry-Run)...' : 'Starting 35ms fluid autofill...');

    const preFillSnapshot = dryRun ? null : captureSnapshot();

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
        setStateSnapshot(preFillSnapshot);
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

    if (stateSnapshot) {
      setForm(stateSnapshot.form);
      setManufacturing(stateSnapshot.manufacturing);
      setTrading(stateSnapshot.trading);
      setSec10Rows(stateSnapshot.sec10Rows);
      setExtraEmployers(stateSnapshot.extraEmployers);
      setExtraProperties(stateSnapshot.extraProperties);
      setBp44ADARows(stateSnapshot.bp44ADARows);
      setBp44ADRows(stateSnapshot.bp44ADRows);
      setRows112A(stateSnapshot.rows112A);
      setRowsVDA(stateSnapshot.rowsVDA);
      setRows80C(stateSnapshot.rows80C);
      setRows80D(stateSnapshot.rows80D);
      setConfirmedSchedules(stateSnapshot.confirmedSchedules);
    } else {
      setManufacturing(EMPTY_MANUFACTURING);
      setTrading(EMPTY_TRADING);
      setConfirmedSchedules(INITIAL_CONFIRMED);
    }

    setUndoSnapshot([]);
    setStateSnapshot(null);
    setReport(null);
    setProgressText('');
  };

  const handleResetSandbox = () => {
    if (sandboxRef.current) {
      clearAutofillHighlights(sandboxRef.current);
    }
    setForm(EMPTY_FORM);
    setManufacturing(EMPTY_MANUFACTURING);
    setTrading(EMPTY_TRADING);
    setSec10Rows([]);
    setExtraEmployers([]);
    setExtraProperties([]);
    setBp44ADARows([]);
    setBp44ADRows([]);
    setRows112A([]);
    setRowsVDA([]);
    setRows80C([]);
    setRows80D(EMPTY_80D_BUCKETS);
    setConfirmedSchedules(INITIAL_CONFIRMED);
    setUndoSnapshot([]);
    setStateSnapshot(null);
    setReport(null);
    setProgressText('');
    setOpenSchedules(INITIAL_OPEN_SCHEDULES);
  };

  return (
    <div className="space-y-4">
      {/* Sandbox Action Bar */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="micro-label text-[10px] text-[var(--accent)]">
                SIMULATED eportal.incometax.gov.in FORM · REACT CONTROLLED INPUTS
              </div>
              <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
                Mock ITD Portal Autofill Sandbox
              </h3>
              <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                Mirrors live ITR-2 &amp; ITR-3 Angular schedules, exact <code>_add_lbl</code> gates,
                read-only formula locks, and empty-schedule confirmations.
              </p>
            </div>

            {/* ITR-2 / ITR-3 View Selector */}
            <div
              role="group"
              aria-label="Sandbox ITD Form Schema View"
              className="inline-flex shrink-0 self-start rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
            >
              {(['ITR-2', 'ITR-3'] as const).map((mode) => {
                const active = portalView === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`sandbox-view-${mode.toLowerCase()}`}
                    aria-pressed={active}
                    onClick={() => setPortalView(mode)}
                    className={`rounded-[var(--radius-control)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mode} VIEW
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleRunSimulation(false)}
              disabled={isRunning}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--accent-contrast)] uppercase whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-50 sm:flex-initial"
            >
              <Play className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              RUN LIVE AUTOFILL
            </button>
            <button
              type="button"
              onClick={() => void handleRunSimulation(true)}
              disabled={isRunning}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-2.5 py-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase whitespace-nowrap transition-colors hover:border-[var(--accent)] disabled:opacity-50 sm:flex-initial"
            >
              <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              DRY-RUN PREVIEW
            </button>
            <button
              type="button"
              onClick={handleUndoLastFill}
              disabled={isRunning || (!report && undoSnapshot.length === 0 && !stateSnapshot)}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase whitespace-nowrap transition-colors hover:border-[var(--warning)] disabled:opacity-40 sm:flex-initial"
            >
              <Undo2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              UNDO LAST FILL
            </button>
            <button
              type="button"
              onClick={handleResetSandbox}
              disabled={isRunning}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] px-2.5 py-2 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] uppercase whitespace-nowrap transition-colors hover:text-[var(--text-primary)] disabled:opacity-40 sm:flex-initial"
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
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2.5">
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
                  {report.confirmedEmptySchedules} Empty Confirmed · {report.errorCount} Errors
                  {report.queuedOtherScreens > 0
                    ? ` · ${report.queuedOtherScreens} Other Screens`
                    : ''}
                  {report.actionRequiredCount > 0
                    ? ` · ${report.actionRequiredCount} Action Required`
                    : ''}
                </div>
              </div>
            </div>

            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
              {report.mode === 'live' && (undoSnapshot.length > 0 || stateSnapshot) && (
                <button
                  type="button"
                  onClick={handleUndoLastFill}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-primary)] uppercase whitespace-nowrap hover:border-[var(--warning)] sm:flex-initial"
                >
                  <Undo2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  Undo Fill
                </button>
              )}
              <button
                type="button"
                onClick={() => setHudDismissed(true)}
                className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-[var(--radius-control)] px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider leading-none text-[var(--text-secondary)] uppercase whitespace-nowrap hover:text-[var(--text-primary)] sm:flex-initial"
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
        data-portal-view={portalView}
        className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-canvas)] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
          <div>
            <div className="font-display text-[11px] font-bold tracking-widest text-[var(--text-secondary)] uppercase">
              SIMULATED ITD E-FILING PORTAL · {portalView} SCHEMA ({payload.itrForm}) · AY 2027–28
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
          subtitle={
            isItr3
              ? 'Form 10-IEA Controlled (OptOut Locked)'
              : `Current: Opt-Out = ${form.optOutNewRegime}`
          }
          open={openSchedules.regime}
          onToggle={() => toggleSchedule('regime')}
        >
          <div data-itd-row="regime" className="flex flex-wrap items-center justify-between gap-3 py-1">
            <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
              Are you opting out of New Tax Regime u/s 115BAC(6)?
              {isItr3 && (
                <span className="ml-2 inline-flex items-center gap-1 rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-display text-[9.5px] font-bold tracking-wider text-[var(--warning)] uppercase">
                  <Lock className="h-2.5 w-2.5" strokeWidth={2} />
                  Form 10-IEA Read-Only
                </span>
              )}
            </div>
            <div className="flex items-center gap-4" data-itd-badge-slot="true">
              {(['Yes', 'No'] as const).map((opt) => (
                <label
                  key={opt}
                  className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)] ${
                    isItr3 ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name="PartA_GEN1.FilingStatus.OptOutNewTaxRegime"
                    value={opt}
                    checked={form.optOutNewRegime === opt}
                    disabled={isItr3}
                    onChange={() => setField('optOutNewRegime', opt)}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>{opt === 'Yes' ? 'Yes (Old Regime)' : 'No (Default New)'}</span>
                </label>
              ))}
            </div>
          </div>
        </SandboxAccordion>

        {/* Accordion 2: Schedule S (Salary + Multi-Employer Gate) */}
        <SandboxAccordion
          scheduleKey="salary"
          title="Schedule S — Income from Salary"
          subtitle={`Net Salary: ${formatINR(totals.netSalary)} · ${1 + extraEmployers.length} Employer(s)`}
          open={openSchedules.salary}
          onToggle={() => toggleSchedule('salary')}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              Employer 1 (Primary)
            </span>
            <GateButton
              gateId={GATES.salaryMulti}
              label="Add Employer"
              onClick={handleAddEmployerRow}
            />
          </div>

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

          {/* Dynamic Multi-Employer Rows */}
          {extraEmployers.length > 0 && (
            <div className="mt-3 space-y-2.5">
              {extraEmployers.map((emp) => (
                <div
                  key={emp.id}
                  data-itd-employer-row="true"
                  className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
                      Employer {emp.index + 1} (Dynamic Row · Index {emp.index})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExtraEmployers((prev) => prev.filter((item) => item.id !== emp.id))
                      }
                      aria-label={`Remove ${emp.name}`}
                      className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    <SchemaInputField
                      label="Salary u/s 17(1)"
                      name={`ScheduleS.Salaries.${emp.index}.Salarys.Salary`}
                      dataField={`salarySec17_1_${emp.index}`}
                      value={emp.salarySec17_1}
                      onChange={(val) =>
                        setExtraEmployers((prev) =>
                          prev.map((item) =>
                            item.id === emp.id ? { ...item, salarySec17_1: val } : item,
                          ),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Perquisites u/s 17(2)"
                      name={`ScheduleS.Salaries.${emp.index}.Salarys.ValueOfPerquisites`}
                      dataField={`perquisitesSec17_2_${emp.index}`}
                      value={emp.perquisitesSec17_2}
                      onChange={(val) =>
                        setExtraEmployers((prev) =>
                          prev.map((item) =>
                            item.id === emp.id ? { ...item, perquisitesSec17_2: val } : item,
                          ),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Profits in Lieu u/s 17(3)"
                      name={`ScheduleS.Salaries.${emp.index}.Salarys.ProfitsinLieuOfSalary`}
                      dataField={`profitsSec17_3_${emp.index}`}
                      value={emp.profitsSec17_3}
                      onChange={(val) =>
                        setExtraEmployers((prev) =>
                          prev.map((item) =>
                            item.id === emp.id ? { ...item, profitsSec17_3: val } : item,
                          ),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Professional Tax u/s 16(iii)"
                      name={`ScheduleS.DeductionUs16.${emp.index}.ProfessionalTaxUs16iii`}
                      dataField={`profTax16_iii_${emp.index}`}
                      value={emp.profTax16_iii}
                      onChange={(val) =>
                        setExtraEmployers((prev) =>
                          prev.map((item) =>
                            item.id === emp.id ? { ...item, profTax16_iii: val } : item,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Dynamic Allowances Exempt u/s 10 */}
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                Allowances Exempt u/s 10 (HRA 10(13A) / LTA 10(5))
              </div>
              <button
                type="button"
                id={GATES.sec10}
                data-itd-gate={GATES.sec10}
                data-itd-action="add-sec10"
                onClick={handleAddSec10Row}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase hover:border-[var(--accent)]"
              >
                <Plus className="h-3 w-3" strokeWidth={2} />
                Add Sec 10 Exemption
              </button>
            </div>

            {sec10Rows.length === 0 ? (
              <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                No Sec 10 exemption rows added yet. Gate <code>AllwncExemptUs10Dtls_add_lbl</code>{' '}
                mounts HRA 10(13A) or LTA 10(5) rows on demand.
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
                      onChange={(e) =>
                        setSec10Rows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, code: e.target.value } : r)),
                        )
                      }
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
                        onChange={(e) =>
                          setSec10Rows((prev) =>
                            prev.map((r) =>
                              r.id === row.id ? { ...r, amount: e.target.value } : r,
                            ),
                          )
                        }
                        className="w-[150px] rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-[12.5px] font-semibold tabular-nums text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => setSec10Rows((prev) => prev.filter((r) => r.id !== row.id))}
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

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <ReadOnlyTotalBox label="Auto: Standard Deduction 16(ia)" amount={totals.stdDed} />
            <ReadOnlyTotalBox label="Auto: Exempt u/s 10 Total" amount={totals.totalSec10} />
            <ReadOnlyTotalBox label="Auto: Net Taxable Salary" amount={totals.netSalary} highlight />
          </div>
        </SandboxAccordion>

        {/* Accordion 3: Schedule HP (Exact ITR-2 vs ITR-3 24(b) path + multi-property gate) */}
        <SandboxAccordion
          scheduleKey="houseProperty"
          title="Schedule HP — Income from House Property"
          subtitle={`Net HP: ${formatINR(totals.netHp)} · ${1 + extraProperties.length} Property(ies)`}
          open={openSchedules.houseProperty}
          onToggle={() => toggleSchedule('houseProperty')}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              Property 1 · 24(b) Schema:{' '}
              {isItr3 ? 'Rentdetails.Section24B' : 'Section24BDtls.InterestUs24B'}
            </span>
            <GateButton
              gateId={GATES.houseProperty}
              label="Add Property"
              onClick={handleAddPropertyRow}
            />
          </div>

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
              nameOverride={getHp24bName(0)}
              value={form.hpInterest24b}
              onChange={(v) => setField('hpInterest24b', v)}
            />
          </div>

          {extraProperties.length > 0 && (
            <div className="mt-3 space-y-2.5">
              {extraProperties.map((prop) => (
                <div
                  key={prop.id}
                  data-itd-property-row="true"
                  className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase">
                      Property {prop.index + 1} (Dynamic Row · Index {prop.index})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExtraProperties((prev) => prev.filter((item) => item.id !== prop.id))
                      }
                      aria-label={`Remove Property ${prop.index + 1}`}
                      className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    <SchemaInputField
                      label="Annual Value / Gross Rent"
                      name={`ScheduleHP.PropertyDetails.${prop.index}.Rentdetails.AnnualLetableValue`}
                      dataField={`hpGrossRent_${prop.index}`}
                      value={prop.grossRent}
                      onChange={(val) =>
                        setExtraProperties((prev) =>
                          prev.map((item) =>
                            item.id === prop.id ? { ...item, grossRent: val } : item,
                          ),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Municipal Taxes Paid"
                      name={`ScheduleHP.PropertyDetails.${prop.index}.Rentdetails.LocalTaxes`}
                      dataField={`hpMunicipalTax_${prop.index}`}
                      value={prop.municipalTax}
                      onChange={(val) =>
                        setExtraProperties((prev) =>
                          prev.map((item) =>
                            item.id === prop.id ? { ...item, municipalTax: val } : item,
                          ),
                        )
                      }
                    />
                    <SchemaInputField
                      label="24(b) Interest Payable"
                      name={getHp24bName(prop.index)}
                      dataField={`hpInterest24b_${prop.index}`}
                      value={prop.interest24b}
                      onChange={(val) =>
                        setExtraProperties((prev) =>
                          prev.map((item) =>
                            item.id === prop.id ? { ...item, interest24b: val } : item,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {isItr3 && (
              <ReadOnlyTotalBox
                label="Auto: TotalInterestUs24B (Locked)"
                name="ScheduleHP.PropertyDetails.Rentdetails.TotalInterestUs24B"
                amount={totals.totalHpInterest24b}
              />
            )}
            <ReadOnlyTotalBox
              label="Auto: Net Income / (Loss) from House Property"
              name="ScheduleHP.TotalIncomeChargeableUnHP"
              amount={totals.netHp}
              highlight
            />
          </div>
        </SandboxAccordion>

        {/* ITR-3 Exclusive: ManufacturingAccount (Empty-Schedule Confirm Simulation) */}
        {isItr3 && (
          <SandboxAccordion
            scheduleKey="manufacturing"
            title="ManufacturingAccount — Raw Material & Cost of Goods"
            subtitle={`COGP: ${formatINR(totals.costOfGoodsPrdcd)}`}
            statusBadge={confirmedSchedules.manufacturing ? 'CONFIRMED' : 'PENDING'}
            open={openSchedules.manufacturing}
            onToggle={() => toggleSchedule('manufacturing')}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SchemaInputField
                label="Opening Stock Raw Material"
                name="ManufacturingAccount.OpeningInventory.OpngStckRawMat"
                value={manufacturing.openingRawMat}
                onChange={(v) => setMfgField('openingRawMat', v)}
              />
              <SchemaInputField
                label="Purchases"
                name="ManufacturingAccount.OpeningInventory.Purchases"
                value={manufacturing.purchases}
                onChange={(v) => setMfgField('purchases', v)}
              />
              <SchemaInputField
                label="Direct Wages"
                name="ManufacturingAccount.OpeningInventory.DirectWages"
                value={manufacturing.directWages}
                onChange={(v) => setMfgField('directWages', v)}
              />
              <SchemaInputField
                label="Closing Stock Raw Material"
                name="ManufacturingAccount.ClosingStock.ClsngStckRawMaterial"
                value={manufacturing.closingRawMat}
                onChange={(v) => setMfgField('closingRawMat', v)}
              />
            </div>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                <ReadOnlyTotalBox
                  label="Auto: CostOfGoodsPrdcd"
                  name="ManufacturingAccount.CostOfGoodsPrdcd"
                  amount={totals.costOfGoodsPrdcd}
                  highlight
                />
              </div>
              <button
                type="button"
                data-itd-action="confirm-schedule"
                onClick={() => handleConfirmSchedule('manufacturing')}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-soft)] px-3.5 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--success)] uppercase whitespace-nowrap transition-opacity hover:opacity-90"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Confirm Schedule
              </button>
            </div>
          </SandboxAccordion>
        )}

        {/* ITR-3 Exclusive: TradingAccount (Empty-Schedule Confirm Simulation) */}
        {isItr3 && (
          <SandboxAccordion
            scheduleKey="trading"
            title="TradingAccount — Sales & Gross Profit"
            subtitle={`Gross Profit: ${formatINR(totals.tradingGrossProfit)}`}
            statusBadge={confirmedSchedules.trading ? 'CONFIRMED' : 'PENDING'}
            open={openSchedules.trading}
            onToggle={() => toggleSchedule('trading')}
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SchemaInputField
                label="Sale of Goods"
                name="TradingAccount.SaleOfGoods"
                value={trading.saleOfGoods}
                onChange={(v) => setTradingField('saleOfGoods', v)}
              />
              <SchemaInputField
                label="Sale of Services"
                name="TradingAccount.SaleOfServices"
                value={trading.saleOfServices}
                onChange={(v) => setTradingField('saleOfServices', v)}
              />
            </div>

            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1">
                <ReadOnlyTotalBox
                  label="Auto: GrossProfitFrmBusProf"
                  name="TradingAccount.GrossProfitFrmBusProf"
                  amount={totals.tradingGrossProfit}
                  highlight
                />
              </div>
              <button
                type="button"
                data-itd-action="confirm-schedule"
                onClick={() => handleConfirmSchedule('trading')}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--success)] bg-[var(--success-soft)] px-3.5 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--success)] uppercase whitespace-nowrap transition-opacity hover:opacity-90"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Confirm Schedule
              </button>
            </div>
          </SandboxAccordion>
        )}

        {/* Accordion 3B: Schedule BP / PARTA_PL (44ADA / 44AD Gates in ITR-3 view) */}
        <SandboxAccordion
          scheduleKey="business"
          title={
            isItr3
              ? 'PARTA_PL & ITR3ScheduleBP — Business, 44ADA/44AD & F&O'
              : 'Schedule BP / 44ADA / 44AD — Business & Profession'
          }
          subtitle={`Net BP/F&O: ${formatINR(totals.netBusiness)}`}
          open={openSchedules.business}
          onToggle={() => toggleSchedule('business')}
        >
          {isItr3 ? (
            <div className="space-y-3">
              {/* Dynamic 44ADA Gate Table */}
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                    PARTA_PL — Presumptive Profession u/s 44ADA
                  </span>
                  <GateButton
                    gateId={GATES.bp44ADA}
                    label="Add 44ADA Row"
                    onClick={handleAdd44ADARow}
                  />
                </div>
                {bp44ADARows.length === 0 ? (
                  <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                    No 44ADA rows mounted. Gate <code>PARTA_PL.NatOfBus44ADA_add_lbl</code> opens
                    the inputs on demand.
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {bp44ADARows.map((row) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                      >
                        <SchemaInputField
                          label="Gross Receipts u/s 44ADA"
                          name="PARTA_PL.PersumptiveInc44ADA.GrsReceipt"
                          dataField="bpGrossReceipts44ADA"
                          value={row.grossReceipt}
                          onChange={(val) =>
                            setBp44ADARows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, grossReceipt: val } : r)),
                            )
                          }
                        />
                        <SchemaInputField
                          label="Presumptive Income u/s 44ADA"
                          name="PARTA_PL.PersumptiveInc44ADA.PersumptiveInc44ADA"
                          dataField="bpDeemedProfit44ADA"
                          value={row.deemedProfit}
                          onChange={(val) =>
                            setBp44ADARows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, deemedProfit: val } : r)),
                            )
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBp44ADARows((prev) => prev.filter((r) => r.id !== row.id))
                          }
                          aria-label="Remove 44ADA row"
                          className="self-end rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Dynamic 44AD Gate Table */}
              <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                    PARTA_PL — Presumptive Business u/s 44AD
                  </span>
                  <GateButton
                    gateId={GATES.bp44AD}
                    label="Add 44AD Row"
                    onClick={handleAdd44ADRow}
                  />
                </div>
                {bp44ADRows.length === 0 ? (
                  <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                    No 44AD rows mounted. Gate <code>PARTA_PL.NatOfBus44AD_add_lbl</code> opens the
                    inputs on demand.
                  </div>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {bp44ADRows.map((row) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                      >
                        <SchemaInputField
                          label="6% Digital Turnover 44AD"
                          name="PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank"
                          dataField="bpDigitalTurnover44AD"
                          value={row.digitalTurnover}
                          onChange={(val) =>
                            setBp44ADRows((prev) =>
                              prev.map((r) =>
                                r.id === row.id ? { ...r, digitalTurnover: val } : r,
                              ),
                            )
                          }
                        />
                        <SchemaInputField
                          label="8% Other Turnover 44AD"
                          name="PARTA_PL.PersumptiveInc44AD.GrsTrnOverAnyOthMode"
                          dataField="bpCashTurnover44AD"
                          value={row.cashTurnover}
                          onChange={(val) =>
                            setBp44ADRows((prev) =>
                              prev.map((r) => (r.id === row.id ? { ...r, cashTurnover: val } : r)),
                            )
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBp44ADRows((prev) => prev.filter((r) => r.id !== row.id))
                          }
                          aria-label="Remove 44AD row"
                          className="self-end rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
            </div>
          ) : (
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
          )}

          <div className="mt-3">
            <ReadOnlyTotalBox
              label="Auto: Net Business / F&O Income"
              name="ITR3ScheduleBP.IncChrgUnHdProftGain"
              amount={totals.netBusiness}
              highlight
            />
          </div>
        </SandboxAccordion>

        {/* Accordion 4: Schedule CG / 112A Gate / VDA Gate */}
        <SandboxAccordion
          scheduleKey="capitalGains"
          title="Schedule CG / 112A / VDA — Capital Gains"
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
              label="Other LTCG u/s 112 (Property / Gold)"
              fieldKey="cgOtherLtcg112"
              value={form.cgOtherLtcg112}
              onChange={(v) => setField('cgOtherLtcg112', v)}
            />
          </div>

          {/* Schedule 112A Gate Sub-Table */}
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                Schedule 112A — Listed Equity Scrip-Wise (12.5%)
              </span>
              <GateButton
                gateId={GATES.schedule112A}
                label="Add 112A Scrip"
                onClick={handleAdd112ARow}
              />
            </div>
            {rows112A.length === 0 ? (
              <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                No Schedule 112A rows mounted. Gate <code>Schedule112ADtls_add_lbl</code> opens a
                scrip row automatically during autofill.
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                {rows112A.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-[1fr_1fr_1fr_auto]"
                  >
                    <SchemaInputField
                      label="ISIN Code"
                      name="Schedule112A.Schedule112ADtls.ISINCode"
                      placeholder="INE002A01018"
                      value={row.isin}
                      onChange={(val) =>
                        setRows112A((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, isin: val } : r)),
                        )
                      }
                    />
                    <SchemaInputField
                      label="LTCG u/s 112A Sale / Value"
                      name="Schedule112A.Schedule112ADtls.SalePricePerShareUnit"
                      dataField="cgLtcg112A"
                      value={row.salePrice}
                      onChange={(val) =>
                        setRows112A((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, salePrice: val } : r)),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Cost of Acquisition"
                      name="Schedule112A.Schedule112ADtls.AcquisitionCost"
                      value={row.costAcq}
                      onChange={(val) =>
                        setRows112A((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, costAcq: val } : r)),
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setRows112A((prev) => prev.filter((r) => r.id !== row.id))}
                      aria-label="Remove 112A scrip"
                      className="self-end rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Schedule VDA Gate Sub-Table */}
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                Schedule VDA — Virtual Digital Assets u/s 115BBH (30%)
              </span>
              <GateButton
                gateId={GATES.scheduleVDA}
                label="Add VDA Row"
                onClick={handleAddVDARow}
              />
            </div>
            {rowsVDA.length === 0 ? (
              <div className="mt-2 text-[11.5px] text-[var(--text-secondary)]">
                No Schedule VDA rows mounted. Gate <code>ScheduleVDADtls_add_lbl</code> opens a
                crypto transfer row automatically during autofill.
              </div>
            ) : (
              <div className="mt-2.5 space-y-2">
                {rowsVDA.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                  >
                    <SchemaInputField
                      label="VDA Consideration Received"
                      name="ScheduleVDA.ScheduleVDADtls.ConsiderationReceived"
                      dataField="cgCryptoVda"
                      value={row.consideration}
                      onChange={(val) =>
                        setRowsVDA((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, consideration: val } : r)),
                        )
                      }
                    />
                    <SchemaInputField
                      label="Cost of Acquisition"
                      name="ScheduleVDA.ScheduleVDADtls.CostOfAcquisition"
                      value={row.costAcq}
                      onChange={(val) =>
                        setRowsVDA((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, costAcq: val } : r)),
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setRowsVDA((prev) => prev.filter((r) => r.id !== row.id))}
                      aria-label="Remove VDA row"
                      className="self-end rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-3">
            <ReadOnlyTotalBox
              label="Auto: Total Schedule CG"
              name="ScheduleCGFor23.TotScheduleCGFor23"
              amount={totals.totalCg}
              highlight
            />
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
            <ReadOnlyTotalBox
              label="Auto: Total Income from Other Sources"
              name="ScheduleOS.TotOthSrcNoRaceHorse"
              amount={totals.totalOs}
              highlight
            />
          </div>
        </SandboxAccordion>

        {/* Accordion 6: Schedule VI-A (ITR-3 Schedule80C + 4-Bucket Schedule80D Gates) */}
        <SandboxAccordion
          scheduleKey="deductionsVIA"
          title="Schedule VI-A — Chapter VI-A Deductions"
          subtitle={`Total VI-A: ${formatINR(totals.totalVia)}`}
          open={openSchedules.deductionsVIA}
          onToggle={() => toggleSchedule('deductionsVIA')}
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {isItr3 ? (
              <>
                <ReadOnlyTotalBox
                  label="Auto: Section80C (Locked Roll-Up)"
                  name="ScheduleVIA.UsrDeductUndChapVIA.Section80C"
                  amount={totals.total80CFromSchedule}
                />
                <ReadOnlyTotalBox
                  label="Auto: Section80D (Locked Roll-Up)"
                  name="ScheduleVIA.UsrDeductUndChapVIA.Section80D"
                  amount={totals.total80DFromSchedule}
                />
              </>
            ) : (
              <>
                <SandboxInputRow
                  label="Sec 80C Investments"
                  fieldKey="ded80C"
                  value={form.ded80C}
                  onChange={(v) => setField('ded80C', v)}
                />
                <SandboxInputRow
                  label="Sec 80D Health Insurance"
                  fieldKey="ded80D"
                  value={form.ded80D}
                  onChange={(v) => setField('ded80D', v)}
                />
              </>
            )}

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

          {/* ITR-3 Schedule80C.Schedule80CDtls Sub-Section */}
          {isItr3 && (
            <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                  Schedule 80C — Schedule80CDtls (ITR-3 Source Table)
                </span>
                <button
                  type="button"
                  onClick={handleAdd80CRow}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase hover:border-[var(--accent)]"
                >
                  <Plus className="h-3 w-3" strokeWidth={2} />
                  Add 80C Policy
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-2">
                <SchemaInputField
                  label="Identification No (Policy / PPF / ELSS)"
                  name="Schedule80C.Schedule80CDtls.IdentificationNo"
                  placeholder="PPF-001"
                  value={rows80C[0]?.identificationNo ?? ''}
                  onChange={(val) =>
                    setRows80C((prev) =>
                      prev.length === 0
                        ? [{ id: nextRowId('80c'), identificationNo: val, amount: '' }]
                        : prev.map((r, i) => (i === 0 ? { ...r, identificationNo: val } : r)),
                    )
                  }
                />
                <SchemaInputField
                  label="Amount u/s 80C"
                  name="Schedule80C.Schedule80CDtls.Amount"
                  dataField="ded80C"
                  value={rows80C[0]?.amount ?? ''}
                  onChange={(val) =>
                    setRows80C((prev) =>
                      prev.length === 0
                        ? [{ id: nextRowId('80c'), identificationNo: '', amount: val }]
                        : prev.map((r, i) => (i === 0 ? { ...r, amount: val } : r)),
                    )
                  }
                />
              </div>
              {rows80C.slice(1).map((row) => (
                <div
                  key={row.id}
                  className="mt-2 grid grid-cols-1 gap-2 rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <SchemaInputField
                    label="Identification No"
                    name={`Schedule80C.Schedule80CDtls.${row.id}.IdentificationNo`}
                    placeholder="ELSS-002"
                    value={row.identificationNo}
                    onChange={(val) =>
                      setRows80C((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, identificationNo: val } : r)),
                      )
                    }
                  />
                  <SchemaInputField
                    label="Amount u/s 80C"
                    name={`Schedule80C.Schedule80CDtls.${row.id}.Amount`}
                    value={row.amount}
                    onChange={(val) =>
                      setRows80C((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, amount: val } : r)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setRows80C((prev) => prev.filter((r) => r.id !== row.id))}
                    aria-label="Remove 80C row"
                    className="self-end rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 4-Bucket Schedule80D Sub-Tables */}
          <div className="mt-3 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3">
            <div className="mb-2.5 font-display text-[10.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              Schedule 80D — 4-Bucket Health Insurance Sub-Tables
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {HEALTH_80D_META.map((bucket) => {
                const bucketRows = rows80D[bucket.key];
                return (
                  <div
                    key={bucket.key}
                    className="rounded border border-[var(--border)] bg-[var(--bg-surface)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                          {bucket.label}
                        </div>
                        <div className="text-[10.5px] text-[var(--text-secondary)]">{bucket.hint}</div>
                      </div>
                      <GateButton
                        gateId={bucket.gateId}
                        label="Add Policy"
                        onClick={() => handleAdd80DRow(bucket.key)}
                      />
                    </div>
                    {bucketRows.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {bucketRows.map((row) => (
                          <div
                            key={row.id}
                            className="flex items-end gap-2 border-t border-[var(--border)] pt-2"
                          >
                            <div className="flex-1">
                              <SchemaInputField
                                label="Health Insurance Amount"
                                name={`Schedule80D.Sec80DSelfFamSrCtznHealth.${bucket.key}.Sch80DInsDtls.HealthInsAmt`}
                                value={row.amount}
                                onChange={(val) =>
                                  setRows80D((prev) => ({
                                    ...prev,
                                    [bucket.key]: prev[bucket.key].map((r) =>
                                      r.id === row.id ? { ...r, amount: val } : r,
                                    ),
                                  }))
                                }
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setRows80D((prev) => ({
                                  ...prev,
                                  [bucket.key]: prev[bucket.key].filter((r) => r.id !== row.id),
                                }))
                              }
                              aria-label={`Remove ${bucket.label} policy`}
                              className="rounded p-2 text-[var(--text-secondary)] hover:text-[var(--warning)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-3">
            <ReadOnlyTotalBox
              label="Auto: Total Chapter VI-A Deductions"
              name="ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions"
              amount={totals.totalVia}
              highlight
            />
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
            <ReadOnlyTotalBox
              label="Auto: Total Tax Credits Verified"
              name="PartB_TTI.TaxPaid.TaxesPaid.TotalTaxesPaid"
              amount={totals.totalTaxesPaid}
              highlight
            />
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

function GateButton({
  gateId,
  label,
  onClick,
}: {
  gateId: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      id={gateId}
      data-itd-gate={gateId}
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase whitespace-nowrap transition-colors hover:border-[var(--accent)]"
    >
      <Plus className="h-3 w-3 shrink-0" strokeWidth={2} />
      {label}
    </button>
  );
}

function SandboxAccordion({
  scheduleKey,
  title,
  subtitle,
  statusBadge,
  open,
  onToggle,
  children,
}: {
  scheduleKey: SandboxAccordionKey;
  title: string;
  subtitle: string;
  statusBadge?: 'PENDING' | 'CONFIRMED';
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
        <span className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
          )}
          <span className="truncate font-display text-[11.5px] font-bold tracking-wide text-[var(--text-primary)]">
            {title}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {statusBadge && (
            <span
              data-testid={`status-badge-${scheduleKey}`}
              className={`rounded px-2 py-0.5 font-display text-[9.5px] font-bold tracking-wider uppercase ${
                statusBadge === 'CONFIRMED'
                  ? 'bg-[var(--success-soft)] text-[var(--success)]'
                  : 'bg-[var(--warning-soft)] text-[var(--warning)]'
              }`}
            >
              {statusBadge}
            </span>
          )}
          <span className="text-[11.5px] font-semibold tabular-nums text-[var(--text-secondary)]">
            {subtitle}
          </span>
        </span>
      </button>
      {open && <div className="border-t border-[var(--border)] p-3.5">{children}</div>}
    </section>
  );
}

function SandboxInputRow({
  label,
  fieldKey,
  nameOverride,
  value,
  onChange,
}: {
  label: string;
  fieldKey: keyof SandboxFormValues;
  nameOverride?: string;
  value: string;
  onChange: (val: string) => void;
}) {
  const schemaName = nameOverride ?? CBDT_SCHEMA_NAME_MAP[fieldKey] ?? fieldKey;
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

function SchemaInputField({
  label,
  name,
  dataField,
  placeholder = '0',
  value,
  onChange,
}: {
  label: string;
  name: string;
  dataField?: string;
  placeholder?: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div
      data-itd-row={name}
      className="flex flex-col justify-between gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-1" data-itd-badge-slot="true">
        <label htmlFor={name} className="text-[11px] font-medium text-[var(--text-secondary)]">
          {label}
        </label>
      </div>
      <input
        id={name}
        name={name}
        data-itd-field={dataField}
        type="text"
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-right text-[12.5px] font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
      />
    </div>
  );
}

function ReadOnlyTotalBox({
  label,
  name,
  amount,
  highlight,
}: {
  label: string;
  name?: string;
  amount: number;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
      <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
      <input
        id={name}
        name={name}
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
