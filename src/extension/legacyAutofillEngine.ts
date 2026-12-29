import { TaxComparisonResult, TaxInputState } from '../engine/types';
import { formatINR } from '../utils/formatters';
import {
  getSchemaForForm,
  getScheduleEntry,
  isReadonlyFormulaKey,
  type ItdScheduleKey,
  type ItrFormCode,
} from './legacyItdSchemaRegistry';

export const BRIDGE_MAGIC = 'TAX_CALC_ITD_BRIDGE_V1' as const;

export type ScheduleDirectiveMode = 'populated' | 'active-empty';

export interface ScheduleDirective {
  scheduleKey: ItdScheduleKey;
  itdScheduleName: string;
  angularRoute: string;
  mode: ScheduleDirectiveMode;
  confirmRequired: boolean;
  addGateDomIds: readonly string[];
}

export interface MultiEmployerRow {
  index: number;
  label: string;
  sec17_1: number;
  sec17_2: number;
  sec17_3: number;
  professionalTax16_iii: number;
}

export interface MultiPropertyRow {
  index: number;
  label: string;
  type: 'self-occupied' | 'let-out';
  grossRent: number;
  municipalTaxes: number;
  homeLoanInterest24b: number;
}

export interface Deduction80DBucketSplit {
  selfIsSenior: boolean;
  selfBucketKey: 'Sec80DSelfFamHIDtls' | 'Sec80DSelfFamSrCtznHIDtls';
  selfAmount: number;
  selfPreventive: number;
  parentsIsSenior: boolean;
  parentsBucketKey: 'Sec80DParentsHIDtls' | 'Sec80DParentsSrCtznHIDtls';
  parentsAmount: number;
}

export function normalizeItrFormCode(rawForm: string): ItrFormCode {
  const upper = String(rawForm ?? '').toUpperCase().replace(/[\s_-]+/g, '');
  if (upper.startsWith('ITR4')) return 'ITR-4';
  if (upper.startsWith('ITR3')) return 'ITR-3';
  if (upper.startsWith('ITR2')) return 'ITR-2';
  return 'ITR-1';
}

export type SignedAutofillFieldType = 'currency' | 'number' | 'date' | 'text' | 'select' | 'radio';

export interface SignedAutofillEntry {
  fieldId: string;
  label: string;
  value: string | number;
  fieldType: SignedAutofillFieldType;
  sectionHint: string;
  scheduleKey: ItdScheduleKey;
  addGateDomId?: string;
  parentGateDomId?: string;
}

export interface SignedAutofillPayload {
  magic: typeof BRIDGE_MAGIC;
  bridgeVersion?: typeof BRIDGE_MAGIC;
  version: 1;
  assessmentYear?: string;
  timestamp: string;
  profileName: string;
  itrForm: string;
  formCode?: ItrFormCode;
  regime: 'new' | 'old';
  optingOutNewRegime: 'Yes' | 'No';
  checksum: string;
  activeScheduleCount: number;
  entries?: SignedAutofillEntry[];
  scheduleDirectives?: ScheduleDirective[];
  oracleAssertions?: Record<string, number>;
  employerRows?: MultiEmployerRow[];
  propertyRows?: MultiPropertyRow[];
  deduction80DBuckets?: Deduction80DBucketSplit;
  schedules: {
    salary: {
      active: boolean;
      sec17_1: number;
      sec17_2: number;
      sec17_3: number;
      hra10_13A: number;
      lta10_5: number;
      stdDeduction16_ia: number;
      professionalTax16_iii: number;
      netSalary: number;
      basicSalary: number;
      actualHraReceived: number;
      actualRentPaid: number;
      isMetro: boolean;
    };
    houseProperty: {
      active: boolean;
      type: 'self-occupied' | 'let-out';
      grossRent: number;
      municipalTaxes: number;
      homeLoanInterest24b: number;
      netHp: number;
    };
    business: {
      active: boolean;
      grossReceipts44ADA: number;
      deemedProfit44ADA: number;
      digitalTurnover44AD: number;
      cashTurnover44AD: number;
      deemedProfit44AD: number;
      fnoNetProfit: number;
      fnoAbsoluteTurnover: number;
      intradaySpeculativeProfit: number;
      regularBooksProfit: number;
      netBusinessIncome: number;
      hasNonPresumptiveBusiness: boolean;
      onlyPresumptive44AD_44ADA: boolean;
      liable44AA: boolean;
      totalBusinessTurnover: number;
      liable44ABAudit: boolean;
    };
    capitalGains: {
      active: boolean;
      stcg111A: number;
      ltcg112A: number;
      realEstateLtcg: number;
      realEstateSaleConsideration: number;
      realEstatePurchaseCost: number;
      otherLtcg112: number;
      debtOtherStcg: number;
      cryptoVda: number;
      cryptoSaleValue: number;
      cryptoAcquisitionCost: number;
      exemptionsTotal: number;
    };
    otherSources: {
      active: boolean;
      savingsInterest: number;
      depositInterest: number;
      dividends: number;
      familyPension: number;
      taxableGifts: number;
      lottery115BB: number;
    };
    deductionsVIA: {
      active: boolean;
      sec80C: number;
      sec80CCD1B: number;
      sec80CCD2: number;
      sec80D: number;
      sec80E: number;
      sec80TTA: number;
      sec80TTB: number;
      sec80G: number;
      sec80GG: number;
      sec80U_DD: number;
      totalVIA: number;
    };
    taxesPaid: {
      active: boolean;
      tdsSalary: number;
      tdsOther: number;
      tcs: number;
      advanceAndSelfAssessment: number;
      totalTaxesPaid: number;
    };
    reconciliation: {
      grossTotalIncome: number;
      totalTaxableIncome: number;
      totalTaxLiability: number;
      netTaxPayable: number;
      refundDue: number;
    };
  };
}

export interface ItdMirrorField {
  id: string;
  itdLabel: string;
  sectionTag: string;
  rawValue: string;
  displayValue: string;
  isNumeric: boolean;
  mandatory?: boolean;
  helperNote?: string;
}

export interface ItdMirrorStep {
  stepNumber: number;
  id: string;
  title: string;
  portalPath: string;
  fields: ItdMirrorField[];
}

export type AutofillScheduleKey =
  | 'regime'
  | 'salary'
  | 'houseProperty'
  | 'business'
  | 'capitalGains'
  | 'otherSources'
  | 'deductionsVIA'
  | 'taxesPaid';

export interface AutofillEntryResult {
  id: string;
  scheduleKey: AutofillScheduleKey;
  label: string;
  targetValue: string;
  readbackValue: string;
  status: 'verified' | 'dry-run-match' | 'action-required' | 'mismatch';
  tier: 'Tier 0 (Schema)' | 'Memory' | 'Tier 1 (Key)' | 'Tier 2 (Label)' | 'Dropdown+Input' | 'Radio' | 'Unresolved';
  message: string;
  onActiveScreen?: boolean;
  prefillUpdated?: boolean;
  previousPrefillValue?: string;
}

export interface UndoSnapshotEntry {
  element: HTMLElement;
  kind: 'input' | 'radio' | 'select';
  previousValue: string;
  previousChecked?: boolean;
}

export interface AutofillRunReport {
  mode: 'live' | 'dry-run';
  verifiedCount: number;
  verifiedOnScreen: number;
  queuedOtherScreens: number;
  confirmedEmptySchedules: number;
  totalTargetCount: number;
  errorCount: number;
  actionRequiredCount: number;
  entries: AutofillEntryResult[];
  actionRequired: AutofillEntryResult[];
  undoSnapshot: UndoSnapshotEntry[];
}

/**
 * Recursively strips undefined object properties and normalizes non-finite numbers to null
 * and -0 to 0 so JSON.parse(JSON.stringify(x)) and chrome.storage.local preserve exact values.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null as unknown as T;
    if (Object.is(value, -0)) return 0 as unknown as T;
    return value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((el) => (el === undefined ? null : stripUndefinedDeep(el))) as unknown as T;
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const v = src[k];
    if (v === undefined) continue;
    out[k] = stripUndefinedDeep(v);
  }
  return out as T;
}

/**
 * Deterministic recursive key-sorted canonical JSON serializer for integrity hashing.
 * Skips `checksum` and any property whose value is `undefined`. Normalizes non-finite
 * numbers to `null` and `-0` to `0`.
 */
export function canonicalJsonForChecksum(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  const t = typeof value;
  if (t === 'number') {
    if (!Number.isFinite(value as number)) return 'null';
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (t === 'boolean' || t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    const items: string[] = [];
    for (let i = 0; i < value.length; i++) {
      const el = value[i];
      items.push(canonicalJsonForChecksum(el === undefined ? null : el));
    }
    return '[' + items.join(',') + ']';
  }
  if (t === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === 'checksum' || obj[k] === undefined) continue;
      parts.push(JSON.stringify(k) + ':' + canonicalJsonForChecksum(obj[k]));
    }
    return '{' + parts.join(',') + '}';
  }
  return 'null';
}

/**
 * Deterministic 64-bit (16 hex char) integrity checksum combining FNV-1a and DJB2-XOR.
 * Runs synchronously in <0.1ms in Node, Browser, and Chrome Extension MV3 content scripts.
 */
export function computePayloadChecksum(
  payload: Omit<SignedAutofillPayload, 'checksum'> | SignedAutofillPayload,
): string {
  const canonical = canonicalJsonForChecksum(payload);
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < canonical.length; i++) {
    const code = canonical.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 0x01000193) >>> 0;
    djb = (((djb << 5) + djb) ^ code) >>> 0;
  }
  return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
}

/**
 * Pure ES2020 JavaScript source embedded verbatim into both popup.js and contentScript.js.
 * Single source of truth so canonical serialization and hashing can never drift.
 */
export const CANONICAL_CHECKSUM_FN_SOURCE = `function canonicalJsonForChecksum(value) {
    if (value === null || value === undefined) return 'null';
    const t = typeof value;
    if (t === 'number') {
      if (!Number.isFinite(value)) return 'null';
      return JSON.stringify(Object.is(value, -0) ? 0 : value);
    }
    if (t === 'boolean' || t === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) {
      const items = [];
      for (let i = 0; i < value.length; i++) {
        const el = value[i];
        items.push(canonicalJsonForChecksum(el === undefined ? null : el));
      }
      return '[' + items.join(',') + ']';
    }
    if (t === 'object') {
      const keys = Object.keys(value).sort();
      const parts = [];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'checksum' || value[k] === undefined) continue;
        parts.push(JSON.stringify(k) + ':' + canonicalJsonForChecksum(value[k]));
      }
      return '{' + parts.join(',') + '}';
    }
    return 'null';
  }

  function computePayloadChecksum(payload) {
    const canonical = canonicalJsonForChecksum(payload);
    let fnv = 0x811c9dc5;
    let djb = 5381;
    for (let i = 0; i < canonical.length; i++) {
      const code = canonical.charCodeAt(i);
      fnv ^= code;
      fnv = Math.imul(fnv, 0x01000193) >>> 0;
      djb = (((djb << 5) + djb) ^ code) >>> 0;
    }
    return fnv.toString(16).padStart(8, '0') + djb.toString(16).padStart(8, '0');
  }

  function computeChecksum(payload) {
    return computePayloadChecksum(payload);
  }`;

export function verifySignedPayload(
  candidate: unknown,
): { ok: true; payload: SignedAutofillPayload } | { ok: false; error: string } {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return { ok: false, error: 'Payload is not a valid JSON object.' };
  }
  const obj = candidate as Record<string, unknown>;
  if (obj.magic !== BRIDGE_MAGIC || obj.version !== 1) {
    return { ok: false, error: 'Unrecognized bridge signature. Copy fresh payload from TAX CALC.' };
  }
  if (typeof obj.checksum !== 'string' || obj.checksum.length !== 16) {
    return { ok: false, error: 'Missing or malformed integrity checksum.' };
  }
  if (!obj.schedules || typeof obj.schedules !== 'object') {
    return { ok: false, error: 'Missing schedule payload data.' };
  }

  const typed = obj as unknown as SignedAutofillPayload;
  const actual = computePayloadChecksum(typed);
  if (actual !== typed.checksum) {
    return {
      ok: false,
      error: `Checksum mismatch: got ${actual.slice(0, 8)}, expected ${typed.checksum.slice(0, 8)}`,
    };
  }
  return { ok: true, payload: typed };
}

function findAllowedDeduction(
  result: TaxComparisonResult,
  winKey: 'new' | 'old',
  matchFn: (code: string) => boolean,
): number {
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  return Math.round(
    win.deductionItems
      .filter((d) => matchFn(d.code.toUpperCase()))
      .reduce((s, d) => s + d.allowed, 0),
  );
}

/**
 * Builds the signed, checksummed JSON bundle for 1-click clipboard copy, postMessage broadcast,
 * and Chrome/Edge Extension autofill execution.
 */
export function buildSignedAutofillPayload(
  state: TaxInputState,
  result: TaxComparisonResult,
  profileName: string,
): SignedAutofillPayload {
  const winKey: 'new' | 'old' = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  const sp = win.specialBreakdown;

  const sec17_1 = Math.round(
    state.employers.reduce(
      (s, e) => s + e.basicDa + e.hraReceived + e.ltaReceived + e.specialAllowances,
      0,
    ),
  );
  const sec17_2 = Math.round(state.employers.reduce((s, e) => s + e.perquisites, 0));
  const sec17_3 = Math.round(state.employers.reduce((s, e) => s + e.profitsInLieu, 0));
  const hra10_13A = winKey === 'old' ? Math.round(result.hraBreakdown.exemptAmount) : 0;
  const lta10_5 =
    winKey === 'old'
      ? Math.round(state.employers.reduce((s, e) => s + Math.min(e.ltaReceived, e.ltaExempt), 0))
      : 0;

  const isHuf = state.profile.entityType === 'huf';
  const salaryActive = !isHuf && win.grossSalary > 0;
  const basicSalary = isHuf
    ? 0
    : Math.round(state.employers.reduce((s, e) => s + (Number(e.basicDa) || 0), 0));
  const actualHraReceived = isHuf
    ? 0
    : Math.round(state.employers.reduce((s, e) => s + (Number(e.hraReceived) || 0), 0));
  const actualRentPaid =
    isHuf || !state.hra.enabled ? 0 : Math.round(Number(state.hra.annualRentPaid) || 0);
  const isMetro = Boolean(!isHuf && state.hra.enabled && state.hra.isMetro);

  const grossRent = Math.round(state.properties.reduce((s, p) => s + p.grossAnnualRent, 0));
  const municipalTaxes = Math.round(state.properties.reduce((s, p) => s + p.municipalTaxes, 0));
  const homeLoanInterest24b = Math.round(
    state.properties.reduce((s, p) => s + p.homeLoanInterest, 0),
  );
  const hpType: 'self-occupied' | 'let-out' = state.properties.some((p) => p.type === 'let-out')
    ? 'let-out'
    : 'self-occupied';
  const hpActive =
    state.properties.length > 0 &&
    (grossRent > 0 || homeLoanInterest24b > 0 || win.housePropertyNet !== 0);

  const grossReceipts44ADA = Math.round(state.business.grossReceipts44ADA);
  const deemedProfit44ADA = Math.round(win.business44ADA);
  const digitalTurnover44AD = Math.round(state.business.digitalReceipts44AD);
  const cashTurnover44AD = Math.round(state.business.cashReceipts44AD);
  const deemedProfit44AD = Math.round(win.business44AD);
  const fnoNetProfit = Math.round(win.businessFnoNet);
  const fnoAbsoluteTurnover = Math.round(state.business.fnoAbsoluteTurnover);
  const intradaySpeculativeProfit = Math.round(state.business.intradayNetPnl);
  const regularBooksProfit = Math.round(win.businessRegularNet);
  const netBusinessIncome = Math.round(win.businessTotalNet);
  const hasNonPresumptiveBusiness = Boolean(
    state.business.fnoNetPnl !== 0 ||
      state.business.fnoExpenses > 0 ||
      state.business.intradayNetPnl !== 0 ||
      state.business.regularBooksNetProfit !== 0,
  );
  const hasAnyPresumptive =
    grossReceipts44ADA > 0 || digitalTurnover44AD > 0 || cashTurnover44AD > 0;
  const onlyPresumptive44AD_44ADA = Boolean(hasAnyPresumptive && !hasNonPresumptiveBusiness);
  const liable44AA = Boolean(
    grossReceipts44ADA > 2_50_000 ||
      state.business.fnoNetPnl !== 0 ||
      state.business.regularBooksNetProfit !== 0 ||
      digitalTurnover44AD + cashTurnover44AD > 25_00_000,
  );
  const totalBusinessTurnover = Math.round(
    grossReceipts44ADA +
      digitalTurnover44AD +
      cashTurnover44AD +
      Math.abs(state.business.fnoAbsoluteTurnover) +
      Math.abs(state.business.intradayNetPnl),
  );
  const liable44ABAudit = Boolean(
    state.business.fnoAbsoluteTurnover > 10_00_00_000 ||
      digitalTurnover44AD + cashTurnover44AD > 10_00_00_000 ||
      grossReceipts44ADA > 75_00_000,
  );
  const businessActive =
    grossReceipts44ADA > 0 ||
    digitalTurnover44AD > 0 ||
    cashTurnover44AD > 0 ||
    deemedProfit44ADA > 0 ||
    deemedProfit44AD > 0 ||
    fnoNetProfit !== 0 ||
    intradaySpeculativeProfit !== 0 ||
    regularBooksProfit !== 0 ||
    netBusinessIncome !== 0;

  const cgActive =
    sp.stcg111ATaxable > 0 ||
    sp.ltcg112ANetBeforeExemption > 0 ||
    sp.realEstateLtcgTaxable > 0 ||
    sp.otherLtcg112Taxable > 0 ||
    win.capitalGainsSlabIncome > 0 ||
    sp.cryptoTaxable > 0;

  const osActive =
    state.otherSources.savingsInterest > 0 ||
    state.otherSources.fdRdBondInterest > 0 ||
    state.otherSources.dividends > 0 ||
    state.otherSources.familyPension > 0 ||
    state.otherSources.taxableGifts > 0 ||
    state.otherSources.lotteryAndGaming > 0;

  const sec80C = findAllowedDeduction(result, winKey, (c) => c.includes('80C)') || c === '80C');
  const sec80CCD1B = findAllowedDeduction(result, winKey, (c) => c.includes('80CCD(1B)'));
  const sec80CCD2 = findAllowedDeduction(result, winKey, (c) => c.includes('80CCD(2)'));
  const sec80D = findAllowedDeduction(result, winKey, (c) => c.includes('80D'));
  const sec80E = findAllowedDeduction(result, winKey, (c) => c.includes('80E)') || c.includes('(80E)'));
  const sec80TTA = findAllowedDeduction(result, winKey, (c) => c.includes('80TTA'));
  const sec80TTB = findAllowedDeduction(result, winKey, (c) => c.includes('80TTB'));
  const sec80G = findAllowedDeduction(result, winKey, (c) => c.includes('80G)') || c.includes('(80G)'));
  const sec80GG = findAllowedDeduction(result, winKey, (c) => c.includes('80GG'));
  const sec80EEA = findAllowedDeduction(result, winKey, (c) => c.includes('80EEA') || c.includes('80EEB'));
  const sec80DD = findAllowedDeduction(result, winKey, (c) => c.includes('80DD') && !c.includes('80DDB'));
  const sec80U = findAllowedDeduction(result, winKey, (c) => c.includes('80U'));
  const sec80U_DD = findAllowedDeduction(result, winKey, (c) => c.includes('80U') || c.includes('80DD'));
  const viaActive = win.totalChapter6ADeductions > 0;

  const tdsSalary = Math.round(state.taxesPaid.tdsSalary);
  const tdsOther = Math.round(state.taxesPaid.tdsOther);
  const tcs = Math.round(state.taxesPaid.tcsCollected);
  const advanceAndSelfAssessment = Math.round(state.taxesPaid.advanceAndSelfAssessmentTax);
  const taxesPaidActive = win.totalTaxesPaid > 0;

  const activeScheduleCount = [
    salaryActive,
    hpActive,
    businessActive,
    cgActive,
    osActive,
    viaActive,
    taxesPaidActive,
  ].filter(Boolean).length;

  const formCode = normalizeItrFormCode(result.itr.form);
  const schemaEntries = getSchemaForForm(formCode);

  const employerRows: MultiEmployerRow[] = isHuf
    ? []
    : state.employers.map((e, index) => ({
        index,
        label: e.label || `Employer ${index + 1}`,
        sec17_1: Math.round(e.basicDa + e.hraReceived + e.ltaReceived + e.specialAllowances),
        sec17_2: Math.round(e.perquisites),
        sec17_3: Math.round(e.profitsInLieu),
        professionalTax16_iii: Math.round(e.professionalTax),
      }));

  const propertyRows: MultiPropertyRow[] = state.properties.map((p, index) => ({
    index,
    label: p.label || `Property ${index + 1}`,
    type: p.type,
    grossRent: Math.round(p.grossAnnualRent),
    municipalTaxes: Math.round(p.municipalTaxes),
    homeLoanInterest24b: Math.round(p.homeLoanInterest),
  }));

  const selfIsSenior = state.profile.ageBracket !== 'under60';
  const parentsIsSenior = Boolean(state.deductions.healthParentsAreSenior);
  const deduction80DBuckets: Deduction80DBucketSplit = {
    selfIsSenior,
    selfBucketKey: selfIsSenior ? 'Sec80DSelfFamSrCtznHIDtls' : 'Sec80DSelfFamHIDtls',
    selfAmount: winKey === 'old' ? Math.round(state.deductions.healthSelfFamily) : 0,
    selfPreventive: winKey === 'old' ? Math.round(state.deductions.healthSelfPreventive) : 0,
    parentsIsSenior,
    parentsBucketKey: parentsIsSenior ? 'Sec80DParentsSrCtznHIDtls' : 'Sec80DParentsHIDtls',
    parentsAmount: winKey === 'old' ? Math.round(state.deductions.healthParents) : 0,
  };

  const hasProfitLoss =
    grossReceipts44ADA > 0 ||
    digitalTurnover44AD > 0 ||
    cashTurnover44AD > 0 ||
    regularBooksProfit !== 0;
  const hasForeignAssets =
    (state.foreignAssets?.length ?? 0) > 0 || (state.foreignIncome?.length ?? 0) > 0;
  const hasScheduleAL = Boolean(
    state.scheduleAL &&
      Object.values(state.scheduleAL).some((v) => Number(v) > 0),
  );

  const populatedMap: Record<ItdScheduleKey, boolean> = {
    regime: true,
    salary: salaryActive,
    houseProperty: hpActive,
    manufacturing: false,
    trading: false,
    profitLoss: hasProfitLoss,
    balanceSheet: false,
    otherInfo43B: false,
    businessBP: businessActive,
    capitalGains: cgActive,
    schedule112A: sp.ltcg112ANetBeforeExemption > 0,
    scheduleVDA: state.capitalGains.cryptoSaleValue > 0 || sp.cryptoTaxable > 0,
    otherSources: osActive,
    schedule80C: sec80C > 0,
    schedule80D: sec80D > 0,
    schedule80G: sec80G > 0,
    schedule80GGA: false,
    schedule80GGC: false,
    deductionsVIA: viaActive,
    scheduleFSI: (state.foreignIncome?.length ?? 0) > 0,
    scheduleTR: (state.foreignIncome?.some((fi) => Number(fi.foreignTaxPaidInr) > 0) ?? false),
    scheduleFA: hasForeignAssets,
    scheduleAL: hasScheduleAL,
    scheduleSPI: false,
    scheduleSI: false,
    scheduleEI: false,
    schedulePTI: false,
    scheduleIF: false,
    schedule5A: false,
    scheduleCYLA: false,
    scheduleBFLA: false,
    scheduleCFL: (state.cflLedger?.length ?? 0) > 0,
    dei: Boolean(
      (state.business.gstTurnovers?.length ?? 0) > 0 ||
        (state.business.exemptIncomeRows?.length ?? 0) > 0 ||
        (state.business.businessParticulars &&
          Object.values(state.business.businessParticulars).some((v) => Number(v) > 0)),
    ),
    taxesPaid: taxesPaidActive,
    partB_TTI: Number(state.taxesPaid.reliefUs89 ?? 0) > 0,
  };

  // Emit directive for every schedule in the registry — never omit active-empty schedules
  const scheduleDirectives: ScheduleDirective[] = schemaEntries.map((entry) => ({
    scheduleKey: entry.scheduleKey,
    itdScheduleName: entry.itdScheduleName,
    angularRoute: entry.angularRoute,
    mode: populatedMap[entry.scheduleKey] ? 'populated' : 'active-empty',
    confirmRequired: entry.allowEmptyConfirm,
    addGateDomIds: entry.addGateDomIds,
  }));

  const oracleAssertions: Record<string, number> = {
    'ScheduleS.NetSalary': Math.round(win.netSalary),
    'ScheduleS.DeductionUnderSection16ia': Math.round(win.standardDeduction),
    'ScheduleCGFor23.TotScheduleCGFor23': Math.round(win.capitalGainsTotalNet),
    'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions': Math.round(win.totalChapter6ADeductions),
    'PartB_TI.GrossTotalIncome': Math.round(win.grossTotalIncome),
    'PartB_TI.TotalIncome': Math.round(win.totalTaxableIncome),
    'PartB_TTI.ComputationOfTaxLiability.GrossTaxLiability': Math.round(win.totalTaxLiability),
    'PartB_TTI.Refund.RefundDue': Math.round(Math.max(0, -win.netTaxPayable)),
    'PartB_TTI.AmountPayable.BalTaxPayable': Math.round(Math.max(0, win.netTaxPayable)),
  };
  if (formCode === 'ITR-3') {
    oracleAssertions['ManufacturingAccount.OpeningInventory.OpngInvntryTotal'] = 0;
    oracleAssertions['ManufacturingAccount.ClosingStock.ClsngStckTotal'] = 0;
    oracleAssertions['ManufacturingAccount.CostOfGoodsPrdcd'] = 0;
    oracleAssertions['TradingAccount.GrossProfitFrmBusProf'] = 0;
  }

  const entries: SignedAutofillEntry[] = [];
  const pushEntry = (
    fieldId: string,
    label: string,
    value: string | number,
    fieldType: SignedAutofillFieldType,
    sectionHint: string,
    scheduleKey: ItdScheduleKey,
    addGateDomId?: string,
    parentGateDomId?: string,
  ) => {
    if (isReadonlyFormulaKey(formCode, fieldId)) return;
    const entry: SignedAutofillEntry = { fieldId, label, value, fieldType, sectionHint, scheduleKey };
    if (addGateDomId) entry.addGateDomId = addGateDomId;
    if (parentGateDomId) entry.parentGateDomId = parentGateDomId;
    entries.push(entry);
  };

  const formatItdDate = (raw: string | undefined): string => {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dmyMon = s.match(/^(\d{1,2})[\s/-]+([A-Za-z]{3})[A-Za-z]*[\s/-]+(\d{4})$/);
    if (dmyMon) {
      const mIdx = months.findIndex((m) => m.toLowerCase() === dmyMon[2].toLowerCase());
      if (mIdx >= 0) return `${dmyMon[1].padStart(2, '0')}-${months[mIdx]}-${dmyMon[3]}`;
    }
    const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (iso) {
      const mIdx = Number(iso[2]) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${iso[3].padStart(2, '0')}-${months[mIdx]}-${iso[1]}`;
    }
    const dmyNum = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyNum) {
      const mIdx = Number(dmyNum[2]) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${dmyNum[1].padStart(2, '0')}-${months[mIdx]}-${dmyNum[3]}`;
    }
    return s;
  };

  const bizCode = (state.business.businessCode ?? '').trim();
  const bizTradeName = (state.business.tradeName ?? '').trim();
  const bizDesc = (state.business.businessDescription ?? '').trim();
  const savInt = Math.round(Number(state.otherSources.savingsInterest ?? 0));
  const fdInt = Math.round(Number(state.otherSources.fdRdBondInterest ?? 0));
  const itRefundInt = Math.round(Number(state.otherSources.itRefundInterest ?? 0));
  const divTotal = Math.round(Number(state.otherSources.dividends ?? 0));
  const famPension = Math.round(Number(state.otherSources.familyPension ?? 0));
  const divQ = state.otherSources.dividendsQuarterly ?? {
    q1: state.advanceTax?.quarterlyMatrix?.dividends?.[0] ?? 0,
    q2: state.advanceTax?.quarterlyMatrix?.dividends?.[1] ?? 0,
    q3: state.advanceTax?.quarterlyMatrix?.dividends?.[2] ?? 0,
    q4: state.advanceTax?.quarterlyMatrix?.dividends?.[3] ?? 0,
    q5: state.advanceTax?.quarterlyMatrix?.dividends?.[4] ?? 0,
  };

  // Legacy ITR-2 / ITR-3 emissions (kept intact — strictly gated away from ITR-1 / ITR-4).
  if (formCode === 'ITR-2' || formCode === 'ITR-3') {
    if (bizCode) {
      pushEntry('PartA_GEN2.NatOfBus.NatureOfBusiness.1.Code', 'Nature of Business Code', bizCode, 'select', 'PartA_GEN2.NatOfBus', 'regime');
    }
    if (bizTradeName) {
      pushEntry('PartA_GEN2.NatOfBus.NatureOfBusiness.1.TradeName1', 'Business Trade Name', bizTradeName, 'text', 'PartA_GEN2.NatOfBus', 'regime');
    }
    if (bizDesc) {
      pushEntry('PartA_GEN2.NatOfBus.NatureOfBusiness.1.Description', 'Nature of Business Description', bizDesc, 'text', 'PartA_GEN2.NatOfBus', 'regime');
    }

    if (sp.stcg111ATaxable > 0) {
      pushEntry('ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.FullConsideration', 'STCG u/s 111A Full Consideration', Math.round(sp.stcg111ATaxable), 'currency', 'EquityMFonSTT', 'capitalGains');
    }

    const isinCode = (state.capitalGains.isinCode ?? '').trim();
    const shareName = (state.capitalGains.shareName ?? '').trim();
    const noOfShares = Math.round(Number(state.capitalGains.noOfShares ?? 0));
    const salePricePerUnit = Math.round(Number(state.capitalGains.salePricePerUnit ?? 0));
    const costOfAcq112A = Math.round(Number(state.capitalGains.costOfAcquisition112A ?? 0));
    const fmv31Jan2018 = Math.round(Number(state.capitalGains.fmv31Jan2018 ?? 0));
    if (isinCode) pushEntry('Schedule112A.Schedule112ADtls.0.ISINCode', '112A ISIN Code', isinCode, 'text', 'Schedule112A.Schedule112ADtls', 'schedule112A');
    if (shareName) pushEntry('Schedule112A.Schedule112ADtls.0.ShareName', '112A Share Name', shareName, 'text', 'Schedule112A.Schedule112ADtls', 'schedule112A');
    if (noOfShares > 0) pushEntry('Schedule112A.Schedule112ADtls.0.NoOfShares', '112A No. of Shares', noOfShares, 'currency', 'Schedule112A.Schedule112ADtls', 'schedule112A');
    if (salePricePerUnit > 0) pushEntry('Schedule112A.Schedule112ADtls.0.SalePricePerUnit', '112A Sale Price Per Unit', salePricePerUnit, 'currency', 'Schedule112A.Schedule112ADtls', 'schedule112A');
    if (costOfAcq112A > 0) pushEntry('Schedule112A.Schedule112ADtls.0.CostOfAcq', '112A Cost of Acquisition', costOfAcq112A, 'currency', 'Schedule112A.Schedule112ADtls', 'schedule112A');
    if (fmv31Jan2018 > 0) pushEntry('Schedule112A.Schedule112ADtls.0.FairMktValue31Jan2018', '112A FMV as on 31-Jan-2018', fmv31Jan2018, 'currency', 'Schedule112A.Schedule112ADtls', 'schedule112A');

    const vdaAcqDate = (state.capitalGains.vdaDateOfAcquisition ?? '').trim();
    const vdaTransferDate = (state.capitalGains.vdaDateOfTransfer ?? '').trim();
    const vdaHead = state.capitalGains.vdaIncomeHead ?? 'Capital Gain';
    const vdaCost = Math.round(Number(state.capitalGains.cryptoAcquisitionCost ?? 0));
    const vdaSale = Math.round(Number(state.capitalGains.cryptoSaleValue ?? 0));
    if (vdaSale > 0 || vdaCost > 0 || vdaAcqDate || vdaTransferDate) {
      if (vdaAcqDate) pushEntry('ScheduleVDA.ScheduleVDADtls.0.DateofAcquisition_input', 'VDA Date of Acquisition', vdaAcqDate, 'date', 'ScheduleVDA.ScheduleVDADtls', 'scheduleVDA');
      if (vdaTransferDate) pushEntry('ScheduleVDA.ScheduleVDADtls.0.DateofTransfer_input', 'VDA Date of Transfer', vdaTransferDate, 'date', 'ScheduleVDA.ScheduleVDADtls', 'scheduleVDA');
      pushEntry('ScheduleVDA.ScheduleVDADtls.0.HeadOfIncome', 'VDA Head of Income', vdaHead, 'select', 'ScheduleVDA.ScheduleVDADtls', 'scheduleVDA');
      pushEntry('ScheduleVDA.ScheduleVDADtls.0.CostofAcquisition', 'VDA Cost of Acquisition', vdaCost, 'currency', 'ScheduleVDA.ScheduleVDADtls', 'scheduleVDA');
      pushEntry('ScheduleVDA.ScheduleVDADtls.0.SaleConsideration', 'VDA Sale Consideration', vdaSale, 'currency', 'ScheduleVDA.ScheduleVDADtls', 'scheduleVDA');
    }

    const re = state.capitalGains.realEstate;
    const reSale = Math.round(Number(re.saleConsideration ?? 0));
    const reCost = Math.round(
      re.acquiredBeforeJuly23_2024 && sp.realEstateComparison.chosenMethod === '20-indexed'
        ? re.indexedCost
        : re.purchaseCost,
    );
    const rePurchaseDate = (re.propertyPurchaseDate ?? '').trim();
    const reSaleDate = (re.propertySaleDate ?? '').trim();
    const reSdv = Math.round(Number(re.propertyStampDutyValue ?? 0));
    const reBuyerName = (re.propertyBuyerName ?? '').trim();
    const reBuyerSharePct = Number(re.propertyBuyerSharePct ?? 100);
    const reBuyerAddr = (re.propertyBuyerAddress ?? '').trim();
    const reBuyerState = (re.propertyBuyerStateCode ?? '').trim();
    const reBuyerPin = (re.propertyBuyerPinCode ?? '').trim();
    const cgLandGate = 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls_add_lbl';
    const cgBuyerGate = 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls_add_lbl';
    if (reSale > 0 || reSdv > 0 || reBuyerName || rePurchaseDate || reSaleDate) {
      if (rePurchaseDate) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.DateofPurchase_input', 'Property Date of Purchase', rePurchaseDate, 'date', 'SaleofLandBuildDtls', 'capitalGains', cgLandGate);
      if (reSaleDate) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.DateofSale_input', 'Property Date of Sale', reSaleDate, 'date', 'SaleofLandBuildDtls', 'capitalGains', cgLandGate);
      if (reSale > 0) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration', 'Property Full Consideration', reSale, 'currency', 'SaleofLandBuildDtls', 'capitalGains', cgLandGate);
      if (reSdv > 0) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.PropertyValuation', 'Property Stamp Duty Valuation', reSdv, 'currency', 'SaleofLandBuildDtls', 'capitalGains', cgLandGate);
      if (reCost > 0) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.DeductSec48.AquisitCost', 'Property Cost of Acquisition', reCost, 'currency', 'SaleofLandBuildDtls', 'capitalGains', cgLandGate);
      if (reBuyerName) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.NameOfBuyer', 'Property Buyer Name', reBuyerName, 'text', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
      pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.PercentageShare', 'Property Buyer Share %', reBuyerSharePct, 'currency', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
      if (reSale > 0 || reSdv > 0) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.Amount', 'Property Transfer Amount', reSale > 0 ? reSale : reSdv, 'currency', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
      if (reBuyerAddr) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.AddressOfProperty', 'Property Address', reBuyerAddr, 'text', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
      if (reBuyerState) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.StateCode', 'Property State Code', reBuyerState, 'select', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
      if (reBuyerPin) pushEntry('ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.PinCode', 'Property PIN Code', reBuyerPin, 'text', 'SaleofLandBuildDtls', 'capitalGains', cgBuyerGate, cgLandGate);
    }

    if (savInt > 0) pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.SavBank', 'Savings Bank Interest', savInt, 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
    if (fdInt > 0) pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.TermDeposit', 'FD / Term Deposit Interest', fdInt, 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
    if (itRefundInt > 0) pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.IntrstFrmIncmTaxRefund', 'IT Refund Interest (Sec 244A)', itRefundInt, 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
    if (divTotal > 0) {
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendGross', 'Gross Dividend Income', divTotal, 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of6', 'Dividend Q1 (Upto 15 Jun)', Math.round(divQ.q1 ?? 0), 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of9', 'Dividend Q2 (16 Jun–15 Sep)', Math.round(divQ.q2 ?? 0), 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of9To15Of12', 'Dividend Q3 (16 Sep–15 Dec)', Math.round(divQ.q3 ?? 0), 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of12To15Of3', 'Dividend Q4 (16 Dec–15 Mar)', Math.round(divQ.q4 ?? 0), 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
      pushEntry('ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of3To31Of3', 'Dividend Q5 (16–31 Mar)', Math.round(divQ.q5 ?? 0), 'currency', 'ScheduleOS.ScheduleOS_Gr1', 'otherSources');
    }

    const tdsTan = (state.taxesPaid.tdsDeductorTan ?? '').trim();
    const tdsName = (state.taxesPaid.tdsDeductorName ?? '').trim();
    const challanBsr = (state.taxesPaid.challanBsrCode ?? '').trim();
    const challanDate = (state.taxesPaid.challanDepositDate ?? '').trim();
    const challanSerial = (state.taxesPaid.challanSerialNo ?? '').trim();
    if (tdsTan) pushEntry('ScheduleTDS2.TDSOthThanSalaryDtls.0.TANOfDeductor', 'TDS2 Deductor TAN', tdsTan, 'text', 'ScheduleTDS2', 'taxesPaid', 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl');
    if (tdsName) pushEntry('ScheduleTDS2.TDSOthThanSalaryDtls.0.DeductorName', 'TDS2 Deductor Name', tdsName, 'text', 'ScheduleTDS2', 'taxesPaid', 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl');
    if (tdsOther > 0) pushEntry('ScheduleTDS2.TDSOthThanSalaryDtls.0.TotTDSOnAmtPaid', 'TDS2 Total TDS Deducted', tdsOther, 'currency', 'ScheduleTDS2', 'taxesPaid', 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl');
    if (tcs > 0) pushEntry('ScheduleTCS.TCS.0.AmtTCSClaimedThisYear', 'TCS Claimed This Year', tcs, 'currency', 'ScheduleTCS', 'taxesPaid', 'ScheduleTCS.TCS_add_lbl');
    if (challanBsr) pushEntry('ScheduleIT.TaxPayment.0.BSRCode', 'Challan 280 BSR Code', challanBsr, 'text', 'ScheduleIT', 'taxesPaid', 'ScheduleIT.TaxPayment_add_lbl');
    if (challanDate) pushEntry('ScheduleIT.TaxPayment.0.DateDep', 'Challan 280 Deposit Date', challanDate, 'date', 'ScheduleIT', 'taxesPaid', 'ScheduleIT.TaxPayment_add_lbl');
    if (challanSerial) pushEntry('ScheduleIT.TaxPayment.0.SrlNoOfChaln', 'Challan 280 Serial No.', challanSerial, 'text', 'ScheduleIT', 'taxesPaid', 'ScheduleIT.TaxPayment_add_lbl');
    if (advanceAndSelfAssessment > 0) pushEntry('ScheduleIT.TaxPayment.0.Amt', 'Challan 280 Amount', advanceAndSelfAssessment, 'currency', 'ScheduleIT', 'taxesPaid', 'ScheduleIT.TaxPayment_add_lbl');
  }

  // Helper: emit verified AY 2026-27 House Property entries (zero Aadhaar)
  const emitVerifiedHpEntries = (hpPrefix: string, hpAddGate: string) => {
    const p = state.properties[0];
    if (!p) return;
    const hpEditGate = `${hpPrefix}_edit`;
    const isLetOut = p.propertyType === 'Let Out' || (!p.propertyType && p.type === 'let-out');
    const usageLabel = p.propertyType || (p.type === 'let-out' ? 'Let Out' : 'Self Occupied');
    if (p.addrDetail) pushEntry(`${hpPrefix}.AddressDetailWithZipCode.AddrDetail`, 'HP Address', p.addrDetail, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (p.city) pushEntry(`${hpPrefix}.AddressDetailWithZipCode.CityOrTownOrDistrict`, 'HP City', p.city, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (p.stateCode) pushEntry(`${hpPrefix}.AddressDetailWithZipCode.StateCode_select`, 'HP State Code', p.stateCode, 'select', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (p.countryCode) pushEntry(`${hpPrefix}.AddressDetailWithZipCode.CountryCode_select`, 'HP Country Code', p.countryCode, 'select', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (p.pinCode) pushEntry(`${hpPrefix}.AddressDetailWithZipCode.PinCode`, 'HP PIN Code', p.pinCode, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    pushEntry(`${hpPrefix}.PropertyOwner_select`, 'HP Property Owner', p.propertyOwner || 'Self', 'select', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    pushEntry(`${hpPrefix}.PropCoOwnedFlg_select`, 'HP Co-Owned', p.coOwned || 'No', 'select', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    pushEntry(`${hpPrefix}.IfLetOut_select`, 'HP Property Type', usageLabel, 'select', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);

    if (isLetOut && p.tenant && (p.tenant.name || p.tenant.pan || p.tenant.panTan)) {
      if (p.tenant.name) pushEntry(`${hpPrefix}.TenantDetails.0.NameofTenant`, 'HP Tenant Name', p.tenant.name, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
      if (p.tenant.pan) pushEntry(`${hpPrefix}.TenantDetails.0.PANofTenant`, 'HP Tenant PAN', p.tenant.pan, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
      if (p.tenant.panTan) pushEntry(`${hpPrefix}.TenantDetails.0.PANTANofTenant`, 'HP Tenant PAN/TAN', p.tenant.panTan, 'text', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    }

    if (Math.round(p.grossAnnualRent) > 0) pushEntry(`${hpPrefix}.Rentdetails.AnnualLetableValue`, 'HP Gross Rent Received', Math.round(p.grossAnnualRent), 'currency', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (Math.round(p.rentNotRealized ?? 0) > 0) pushEntry(`${hpPrefix}.Rentdetails.RentNotRealized`, 'HP Unrealized Rent', Math.round(p.rentNotRealized ?? 0), 'currency', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (Math.round(p.municipalTaxes) > 0) pushEntry(`${hpPrefix}.Rentdetails.LocalTaxes`, 'HP Municipal Taxes Paid', Math.round(p.municipalTaxes), 'currency', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);
    if (Math.round(p.arrearsUnrealizedRentRcvd ?? 0) > 0) pushEntry(`${hpPrefix}.Rentdetails.ArrearsUnrealizedRentRcvd`, 'HP Arrears / Unrealized Rent Received', Math.round(p.arrearsUnrealizedRentRcvd ?? 0), 'currency', 'PropertyDetails', 'houseProperty', hpAddGate, hpEditGate);

    const loan = p.loan24b;
    const loanInterest = Math.round(loan?.interestUs24B ?? p.homeLoanInterest ?? 0);
    if (loan && loanInterest > 0) {
      const loanGate = `${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls_add_another`;
      pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanTknFrom_select`, '24(b) Loan Taken From', loan.loanTakenFrom || 'Bank', 'select', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      if (loan.bankOrInstnName) pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.BankOrInstnName`, '24(b) Bank / Institution Name', loan.bankOrInstnName, 'text', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      if (loan.loanAccountNo) pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanAccNoOfBankOrInstnRefNo`, '24(b) Loan Account No.', loan.loanAccountNo, 'text', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      if (loan.sanctionDate) pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.DateofLoan_input`, '24(b) Loan Sanction Date', formatItdDate(loan.sanctionDate), 'date', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      if (Math.round(loan.totalLoanAmt) > 0) pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.TotalLoanAmt`, '24(b) Total Loan Amount', Math.round(loan.totalLoanAmt), 'currency', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      if (Math.round(loan.outstandingAmt) > 0) pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanOutstndngAmt`, '24(b) Loan Outstanding Amount', Math.round(loan.outstandingAmt), 'currency', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
      pushEntry(`${hpPrefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.InterestUs24B`, '24(b) Interest Paid', loanInterest, 'currency', 'ScheduleUs24BDtls', 'houseProperty', loanGate, hpAddGate);
    }
  };

  // Helper: emit verified Other Sources rows using exact verbatim portal dropdown strings
  const collectOsRows = (): Array<{ nature: string; amount: number }> => {
    const rows: Array<{ nature: string; amount: number }> = [];
    if (savInt > 0) rows.push({ nature: 'Interest from Saving Bank Account', amount: savInt });
    if (fdInt > 0) rows.push({ nature: 'Interest from Deposit(Bank/Post Office/Cooperative Society)', amount: fdInt });
    if (itRefundInt > 0) rows.push({ nature: 'Interest from Income Tax Refund', amount: itRefundInt });
    if (famPension > 0) rows.push({ nature: 'Family pension', amount: famPension });
    if (divTotal > 0) rows.push({ nature: 'Dividend', amount: divTotal });
    const gifts = Math.round(Number(state.otherSources.taxableGifts ?? 0));
    if (gifts > 0) rows.push({ nature: 'Any Other', amount: gifts });
    return rows;
  };

  const employerCategory = (state.profile.employerCategory || 'Others').trim();
  const tds1Rows = state.taxesPaid.tds1Rows ?? [];
  const tds2Rows = state.taxesPaid.tds2Rows ?? [];
  const tds3Rows = state.taxesPaid.tds3Rows ?? [];
  const tcsRows = state.taxesPaid.tcsRows ?? [];
  const challanRows = state.taxesPaid.challanRows ?? [];
  const sec10Rows = state.employers.flatMap((e) => e.sec10Allowances ?? []).filter((r) => r.amount > 0 && r.natureDesc);
  const exemptRows = (state.business.exemptIncomeRows ?? []).filter((r) => r.amount > 0 && r.category && r.subCategory);
  const ltcg112ASale = Math.round(Number(state.capitalGains.ltcg112ATotalSaleConsideration ?? 0));
  const ltcg112ACost = Math.round(Number(state.capitalGains.ltcg112ATotalCostOfAcquisition ?? 0));
  const ltcg112AGain = Math.max(0, ltcg112ASale - ltcg112ACost);
  const reliefUs89 = Math.round(Number(state.taxesPaid.reliefUs89 ?? 0));

  // =========================================================================
  // EXACT VERIFIED AY 2026-27 EMITTERS: ITR-1 (fo-itr1-ay2026)
  // =========================================================================
  if (formCode === 'ITR-1') {
    pushEntry('Personal_Information.EmployerCategory_select', 'Employer Category', employerCategory, 'select', 'Personal_Information', 'regime');
    pushEntry('Personal_Information.FilingStatus.OptOutNewTaxRegime', 'Opt Out of New Tax Regime', winKey === 'old' ? 'Y' : 'N', 'radio', 'Personal_Information', 'regime');
    pushEntry('Personal_Information.FilingStatus.AsseseeRepFlg', 'Representative Assessee Flag', 'N', 'radio', 'Personal_Information', 'regime');

    if (salaryActive) {
      const salParent = 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit';
      const salAddGate = 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls_add_another';
      pushEntry('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary', 'Salary u/s 17(1)', isHuf ? 0 : sec17_1, 'currency', 'Income_From_Salary', 'salary', undefined, salParent);
      if (!isHuf && sec17_2 > 0) pushEntry('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue', 'Perquisites u/s 17(2)', sec17_2, 'currency', 'Income_From_Salary', 'salary', undefined, salParent);
      if (!isHuf && sec17_3 > 0) pushEntry('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary', 'Profits in lieu u/s 17(3)', sec17_3, 'currency', 'Income_From_Salary', 'salary', undefined, salParent);
      for (let i = 0; i < sec10Rows.length; i++) {
        pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls.${i}.SalNatureDesc_select`, `Sec 10 Allowance ${i + 1} Nature`, sec10Rows[i].natureDesc, 'select', 'AllwncExemptUs10Dtls', 'salary', salAddGate, salParent);
        pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls.${i}.SalOthAmount`, `Sec 10 Allowance ${i + 1} Amount`, Math.round(sec10Rows[i].amount), 'currency', 'AllwncExemptUs10Dtls', 'salary', salAddGate, salParent);
      }
    }

    if (hpActive) {
      emitVerifiedHpEntries(
        'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.PropertyDetails.0',
        'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.PropertyDetails_add_another',
      );
    }

    const osRows = collectOsRows();
    const osGate1 = 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc_add_another';
    for (let i = 0; i < osRows.length; i++) {
      pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc.${i}.OthSrcNatureDesc_select`, `Other Sources ${i + 1} Nature`, osRows[i].nature, 'select', 'OthersIncDtlsOthSrc', 'otherSources', osGate1);
      pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc.${i}.OthSrcOthAmount`, `Other Sources ${i + 1} Amount`, osRows[i].amount, 'currency', 'OthersIncDtlsOthSrc', 'otherSources', osGate1);
    }

    const eiGate1 = 'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls_add_another';
    for (let i = 0; i < exemptRows.length; i++) {
      pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.${i}.Category_select`, `Exempt Income ${i + 1} Category`, exemptRows[i].category, 'select', 'ExemptIncAgriOthUs10Dtls', 'scheduleEI', eiGate1);
      pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.${i}.SubCategory_select`, `Exempt Income ${i + 1} Sub-Category`, exemptRows[i].subCategory, 'select', 'ExemptIncAgriOthUs10Dtls', 'scheduleEI', eiGate1);
      pushEntry(`Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.${i}.OthAmount`, `Exempt Income ${i + 1} Amount`, Math.round(exemptRows[i].amount), 'currency', 'ExemptIncAgriOthUs10Dtls', 'scheduleEI', eiGate1);
    }

    if ((ltcg112ASale > 0 || ltcg112ACost > 0) && ltcg112AGain <= 125_000) {
      pushEntry('Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn', '112A Total Sale Consideration', ltcg112ASale, 'currency', 'LTCG112A', 'schedule112A');
      pushEntry('Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn', '112A Total Cost of Acquisition', ltcg112ACost, 'currency', 'LTCG112A', 'schedule112A');
    }

    if (sec80CCD2 > 0) {
      pushEntry('Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer', 'Section 80CCD(2)', sec80CCD2, 'currency', 'ScheduleVIA', 'deductionsVIA', undefined, 'Total_Deductions.ScheduleVIA.Sec80CCD2_edit');
    }

    // Tax Paid — ITR-1
    const tds1Gate = 'Tax_Paid.TDSonSalaries.TDSonSalary_add_another';
    for (let i = 0; i < tds1Rows.length; i++) {
      const r = tds1Rows[i];
      if (r.tan) pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.EmployerOrDeductorOrCollectDetl.TAN`, `TDS1 Row ${i + 1} TAN`, r.tan, 'text', 'TDSonSalary', 'taxesPaid', tds1Gate);
      if (r.employerName) pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName`, `TDS1 Row ${i + 1} Employer`, r.employerName, 'text', 'TDSonSalary', 'taxesPaid', tds1Gate);
      pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.IncChrgSal`, `TDS1 Row ${i + 1} Income Chargeable`, Math.round(r.incomeChargeableSal), 'currency', 'TDSonSalary', 'taxesPaid', tds1Gate);
      pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.TotalTDSSal`, `TDS1 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDSonSalary', 'taxesPaid', tds1Gate);
    }

    const tds2Gate1 = 'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal_add_another';
    for (let i = 0; i < tds2Rows.length; i++) {
      const r = tds2Rows[i];
      if (r.tan) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.EmployerOrDeductorOrCollectDetl.TAN`, `TDS2 Row ${i + 1} TAN`, r.tan, 'text', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      if (r.deductorName) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName`, `TDS2 Row ${i + 1} Deductor`, r.deductorName, 'text', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      if (r.tdsSection) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.TDSSection_select`, `TDS2 Row ${i + 1} Section`, r.tdsSection, 'select', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.AmtForTaxDeduct`, `TDS2 Row ${i + 1} Gross Amount`, Math.round(r.grossReceipt), 'currency', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      if (r.deductedYr) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.DeductedYr_select`, `TDS2 Row ${i + 1} Year`, r.deductedYr, 'select', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.TotTDSOnAmtPaid`, `TDS2 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.${i}.ClaimOutOfTotTDSOnAmtPaid`, `TDS2 Row ${i + 1} TDS Claimed`, Math.round(r.tdsClaimed), 'currency', 'TDSonOthThanSal', 'taxesPaid', tds2Gate1);
    }

    const tds3Gate = 'Tax_Paid.ScheduleTDS3Dtls.TDS3Details_add_another';
    for (let i = 0; i < tds3Rows.length; i++) {
      const r = tds3Rows[i];
      if (r.panOfTenant) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.PANofTenant`, `TDS3 Row ${i + 1} Tenant PAN`, r.panOfTenant, 'text', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.nameOfTenant) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.NameOfTenant`, `TDS3 Row ${i + 1} Tenant Name`, r.nameOfTenant, 'text', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.tdsSection) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.TDSSection_select`, `TDS3 Row ${i + 1} Section`, r.tdsSection, 'select', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.GrsRcptToTaxDeduct`, `TDS3 Row ${i + 1} Gross Receipt`, Math.round(r.grossReceipt), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.deductedYr) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.DeductedYr_select`, `TDS3 Row ${i + 1} Year`, r.deductedYr, 'select', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.TDSDeducted`, `TDS3 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.TDSClaimed`, `TDS3 Row ${i + 1} TDS Claimed`, Math.round(r.tdsClaimed), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
    }

    const tcsGate = 'Tax_Paid.ScheduleTCS.TCS_add_another';
    for (let i = 0; i < tcsRows.length; i++) {
      const r = tcsRows[i];
      if (r.tan) pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.EmployerOrDeductorOrCollectDetl.TAN`, `TCS Row ${i + 1} TAN`, r.tan, 'text', 'ScheduleTCS', 'taxesPaid', tcsGate);
      if (r.collectorName) pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName`, `TCS Row ${i + 1} Collector`, r.collectorName, 'text', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.AmtTaxCollected`, `TCS Row ${i + 1} Gross Amount`, Math.round(r.grossAmt), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
      if (r.collectedYr) pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.CollectedYr_select`, `TCS Row ${i + 1} Year`, r.collectedYr, 'select', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.TotalTCS`, `TCS Row ${i + 1} Total TCS`, Math.round(r.totalTcs), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.AmtTCSClaimedThisYear`, `TCS Row ${i + 1} Claimed`, Math.round(r.tcsClaimed), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
    }

    const chGate1 = 'Tax_Paid.TaxPayments.TaxPayment_add_another';
    for (let i = 0; i < challanRows.length; i++) {
      const r = challanRows[i];
      if (r.bsrCode) pushEntry(`Tax_Paid.TaxPayments.TaxPayment.${i}.BSRCode`, `Challan ${i + 1} BSR Code`, r.bsrCode, 'text', 'TaxPayment', 'taxesPaid', chGate1);
      if (r.depositDate) pushEntry(`Tax_Paid.TaxPayments.TaxPayment.${i}.DateDep_input`, `Challan ${i + 1} Deposit Date`, formatItdDate(r.depositDate), 'date', 'TaxPayment', 'taxesPaid', chGate1);
      if (r.serialNo) pushEntry(`Tax_Paid.TaxPayments.TaxPayment.${i}.SrlNoOfChaln`, `Challan ${i + 1} Serial No.`, r.serialNo, 'text', 'TaxPayment', 'taxesPaid', chGate1);
      pushEntry(`Tax_Paid.TaxPayments.TaxPayment.${i}.Amt`, `Challan ${i + 1} Amount`, Math.round(r.amount), 'currency', 'TaxPayment', 'taxesPaid', chGate1);
    }

    if (reliefUs89 > 0) {
      pushEntry('Total_Tax_Liability.Computatin_of_Tax.Section89', 'Relief u/s 89', reliefUs89, 'currency', 'Total_Tax_Liability', 'partB_TTI');
    }
  }

  // =========================================================================
  // EXACT VERIFIED AY 2026-27 EMITTERS: ITR-4 (fo-itr4-ay2026)
  // =========================================================================
  if (formCode === 'ITR-4') {
    const f10 = state.profile.form10IEA ?? {
      filedEarlierAY: 'N' as const,
      earlierAY: '',
      earlierAckNo: '',
      filedCurrAY: (winKey === 'old' ? 'Y' : 'N') as 'Y' | 'N',
      currAYDate: '',
      currAYAckNo: '',
    };
    const earlierFlag = f10.filedEarlierAY === 'Y' ? 'Y' : 'N';
    const currFlag = winKey === 'old' ? 'Y' : f10.filedCurrAY === 'Y' ? 'Y' : 'N';

    pushEntry('Personal_Information.EmployerCategory_select', 'Employer Category', employerCategory, 'select', 'Personal_Information', 'regime');
    // Form10IEAEarlierAYOldRegime MUST be clicked before F10IEACurrAYOldRegime mounts.
    pushEntry('Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime', 'Form 10-IEA Filed Earlier AY', earlierFlag, 'radio', 'Personal_Information', 'regime');
    if (earlierFlag === 'N') {
      pushEntry('Personal_Information.FilingStatus.TaxRegimeDetails.F10IEACurrAYOldRegime', 'Form 10-IEA Current AY Opt-Out', currFlag, 'radio', 'Personal_Information', 'regime');
      if (currFlag === 'Y') {
        if (f10.currAYDate) pushEntry('Personal_Information.FilingStatus.TaxRegimeDetails.F10IEADateCurrAYOldTax_input', 'Form 10-IEA Filing Date', formatItdDate(f10.currAYDate), 'date', 'Personal_Information', 'regime');
        if (f10.currAYAckNo) pushEntry('Personal_Information.FilingStatus.TaxRegimeDetails.F10IEAAckNoCurrAYOldTax', 'Form 10-IEA Ack No.', f10.currAYAckNo, 'number', 'Personal_Information', 'regime');
      }
    }
    pushEntry('Personal_Information.FilingStatus.AsseseeRepFlg', 'Representative Assessee Flag', 'N', 'radio', 'Personal_Information', 'regime');

    // Business & Profession (Income_From_BP)
    const bpParent = 'Gross_Total_Income.Income_From_BP_edit';
    const meta44AD = state.business.meta44AD;
    const meta44ADA = state.business.meta44ADA;
    const meta44AE = state.business.meta44AE;
    const other44AD = Math.round(Number(state.business.otherModeReceipts44AD ?? 0));
    const cash44ADA = Math.round(Number(state.business.cashReceipts44ADA ?? 0));
    const other44ADA = Math.round(Number(state.business.otherModeReceipts44ADA ?? 0));
    const aeCarriages = state.business.goodsCarriages44AE ?? [];

    if (digitalTurnover44AD > 0 || cashTurnover44AD > 0 || other44AD > 0 || meta44AD?.codeAD) {
      const gate44AD = 'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another';
      if (meta44AD?.nameOfBusiness || bizTradeName) pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.NameOfBusiness', '44AD Name of Business', meta44AD?.nameOfBusiness || bizTradeName, 'text', 'NatOfBus44AD', 'businessBP', gate44AD, bpParent);
      pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.CodeAD_select', '44AD Business Code', meta44AD?.codeAD || bizCode || '09028', 'select', 'NatOfBus44AD', 'businessBP', gate44AD, bpParent);
      if (meta44AD?.description || bizDesc) pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.Description', '44AD Description', meta44AD?.description || bizDesc, 'text', 'NatOfBus44AD', 'businessBP', gate44AD, bpParent);
      if (digitalTurnover44AD > 0) {
        pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank', '44AD Digital Turnover', digitalTurnover44AD, 'currency', 'P44ADObject', 'businessBP', undefined, bpParent);
        pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD6Per', '44AD Presumptive Income (6%)', Math.round(digitalTurnover44AD * 0.06), 'currency', 'P44ADObject', 'businessBP', undefined, bpParent);
      }
      if (cashTurnover44AD > 0) {
        pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOverInCash', '44AD Cash Turnover', cashTurnover44AD, 'currency', 'P44ADObject', 'businessBP', undefined, bpParent);
        pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD8Per', '44AD Presumptive Income (8%)', Math.round(cashTurnover44AD * 0.08), 'currency', 'P44ADObject', 'businessBP', undefined, bpParent);
      }
      if (other44AD > 0) {
        pushEntry('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverAnyOthMode', '44AD Other Mode Turnover', other44AD, 'currency', 'P44ADObject', 'businessBP', undefined, bpParent);
      }
    }

    if (grossReceipts44ADA > 0 || cash44ADA > 0 || other44ADA > 0 || meta44ADA?.codeADA) {
      const gate44ADA = 'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another';
      const bank44ADA = Math.max(0, grossReceipts44ADA - cash44ADA - other44ADA);
      if (meta44ADA?.nameOfBusiness || bizTradeName) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.NameOfBusiness', '44ADA Name of Profession', meta44ADA?.nameOfBusiness || bizTradeName, 'text', 'NatOfBus44ADA', 'businessBP', gate44ADA, bpParent);
      pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.CodeADA_select', '44ADA Profession Code', meta44ADA?.codeADA || bizCode || '14001', 'select', 'NatOfBus44ADA', 'businessBP', gate44ADA, bpParent);
      if (meta44ADA?.description || bizDesc) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.Description', '44ADA Description', meta44ADA?.description || bizDesc, 'text', 'NatOfBus44ADA', 'businessBP', gate44ADA, bpParent);
      if (bank44ADA > 0) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA', '44ADA Bank Receipts', bank44ADA, 'currency', 'P44ADAObject', 'businessBP', undefined, bpParent);
      if (cash44ADA > 0) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTotalTrnOverInCash44ADA', '44ADA Cash Receipts', cash44ADA, 'currency', 'P44ADAObject', 'businessBP', undefined, bpParent);
      if (other44ADA > 0) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverAnyOthMode44ADA', '44ADA Other Mode Receipts', other44ADA, 'currency', 'P44ADAObject', 'businessBP', undefined, bpParent);
      if (deemedProfit44ADA > 0) pushEntry('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA', '44ADA Presumptive Income', deemedProfit44ADA, 'currency', 'P44ADAObject', 'businessBP', undefined, bpParent);
    }

    if (aeCarriages.length > 0 || meta44AE?.codeAE) {
      const gate44AE = 'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE_add_another';
      const goodsGate = 'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE_add_another';
      if (meta44AE?.nameOfBusiness) pushEntry('Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.NameOfBusiness', '44AE Name of Business', meta44AE.nameOfBusiness, 'text', 'NatOfBus44AE', 'businessBP', gate44AE, bpParent);
      if (meta44AE?.codeAE) pushEntry('Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.CodeAE_select', '44AE Business Code', meta44AE.codeAE, 'select', 'NatOfBus44AE', 'businessBP', gate44AE, bpParent);
      if (meta44AE?.description) pushEntry('Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.Description', '44AE Description', meta44AE.description, 'text', 'NatOfBus44AE', 'businessBP', gate44AE, bpParent);
      for (let i = 0; i < aeCarriages.length; i++) {
        const g = aeCarriages[i];
        if (g.regNumber) pushEntry(`Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.${i}.RegNumberGoodsCarriage`, `44AE Carriage ${i + 1} Reg No.`, g.regNumber, 'text', 'GoodsDtlsUs44AE', 'businessBP', goodsGate, bpParent);
        if (g.ownedLeasedHired) pushEntry(`Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.${i}.OwnedLeasedHiredFlag_select`, `44AE Carriage ${i + 1} Ownership`, g.ownedLeasedHired, 'select', 'GoodsDtlsUs44AE', 'businessBP', goodsGate, bpParent);
        if (g.tonnageMt) pushEntry(`Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.${i}.TonnageCapacity`, `44AE Carriage ${i + 1} Tonnage`, g.tonnageMt, 'text', 'GoodsDtlsUs44AE', 'businessBP', goodsGate, bpParent);
        if (g.holdingPeriodMonths) pushEntry(`Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.${i}.HoldingPeriod`, `44AE Carriage ${i + 1} Holding Months`, g.holdingPeriodMonths, 'text', 'GoodsDtlsUs44AE', 'businessBP', goodsGate, bpParent);
        pushEntry(`Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.${i}.PresumptiveIncome`, `44AE Carriage ${i + 1} Income`, Math.round(g.presumptiveIncome), 'currency', 'GoodsDtlsUs44AE', 'businessBP', goodsGate, bpParent);
      }
    }

    // Salary (ITR-4 uses NatureOfSalary, NOT Salary!)
    if (salaryActive) {
      const salParent4 = 'Gross_Total_Income.Income_From_Salary_edit';
      const salAddGate4 = 'Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls_add_another';
      pushEntry('Gross_Total_Income.Income_From_Salary.NatureOfSalary', 'Salary u/s 17(1)', isHuf ? 0 : sec17_1, 'currency', 'Income_From_Salary', 'salary', undefined, salParent4);
      if (!isHuf && sec17_2 > 0) pushEntry('Gross_Total_Income.Income_From_Salary.PerquisitesValue', 'Perquisites u/s 17(2)', sec17_2, 'currency', 'Income_From_Salary', 'salary', undefined, salParent4);
      if (!isHuf && sec17_3 > 0) pushEntry('Gross_Total_Income.Income_From_Salary.ProfitsInSalary', 'Profits in lieu u/s 17(3)', sec17_3, 'currency', 'Income_From_Salary', 'salary', undefined, salParent4);
      for (let i = 0; i < sec10Rows.length; i++) {
        pushEntry(`Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls.${i}.SalNatureDesc_select`, `Sec 10 Allowance ${i + 1} Nature`, sec10Rows[i].natureDesc, 'select', 'AllwncExemptUs10Dtls', 'salary', salAddGate4, salParent4);
        pushEntry(`Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls.${i}.SalOthAmount`, `Sec 10 Allowance ${i + 1} Amount`, Math.round(sec10Rows[i].amount), 'currency', 'AllwncExemptUs10Dtls', 'salary', salAddGate4, salParent4);
      }
    }

    if (hpActive) {
      emitVerifiedHpEntries(
        'Gross_Total_Income.Income_From_HP.PropertyDetails.0',
        'Gross_Total_Income.Income_From_HP.PropertyDetails_add_another',
      );
    }

    const osRows = collectOsRows();
    const osGate4 = 'Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc_add_another';
    for (let i = 0; i < osRows.length; i++) {
      pushEntry(`Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc.${i}.Grp3.OthSrcNatureDesc_select`, `Other Sources ${i + 1} Nature`, osRows[i].nature, 'select', 'OthersIncDtlsOthSrc', 'otherSources', osGate4);
      pushEntry(`Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc.${i}.Grp3.OthSrcOthAmount`, `Other Sources ${i + 1} Amount`, osRows[i].amount, 'currency', 'OthersIncDtlsOthSrc', 'otherSources', osGate4);
    }

    // Disclosure & Exempt Income (disclosure_exempt_income)
    const bp = state.business.businessParticulars;
    const deiParent = 'Disclosure_Exempt_Income.FinanclPartclrOfBusiness_edit';
    if (bp) {
      const deiFields: Array<[keyof typeof bp, string, string]> = [
        ['ownCapital', 'PartnerMemberOwnCapital', 'DEI E11 Own Capital'],
        ['securedLoans', 'SecuredLoans', 'DEI E12 Secured Loans'],
        ['unsecuredLoans', 'UnSecuredLoans', 'DEI E13 Unsecured Loans'],
        ['advances', 'Advances', 'DEI E14 Advances'],
        ['sundryCreditors', 'SundryCreditors', 'DEI E15 Sundry Creditors'],
        ['otherLiabilities', 'OthrCurrLiab', 'DEI E16 Other Liabilities'],
        ['fixedAssets', 'FixedAssets', 'DEI E18 Fixed Assets'],
        ['investments', 'Investments', 'DEI E19 Investments'],
        ['inventories', 'Inventories', 'DEI E20 Inventories'],
        ['sundryDebtors', 'SundryDebtors', 'DEI E21 Sundry Debtors'],
        ['bankBalance', 'BalWithBanks', 'DEI E22 Balance with Banks'],
        ['cashInHand', 'CashInHand', 'DEI E23 Cash in Hand'],
        ['loansAndAdvances', 'LoansAndAdvances', 'DEI E24 Loans and Advances'],
        ['otherAssets', 'OtherAssets', 'DEI E24b Other Assets'],
      ];
      for (const [k, domLeaf, lbl] of deiFields) {
        const val = Math.round(Number(bp[k] ?? 0));
        if (val > 0) {
          pushEntry(`Disclosure_Exempt_Income.FinanclPartclrOfBusiness.${domLeaf}`, lbl, val, 'currency', 'FinanclPartclrOfBusiness', 'dei', undefined, deiParent);
        }
      }
    }

    const gstRows = (state.business.gstTurnovers ?? []).filter((g) => g.gstinNo.trim());
    const gstGate = 'Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN_add_another';
    for (let i = 0; i < gstRows.length; i++) {
      pushEntry(`Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN.${i}.GSTINNo`, `GSTIN ${i + 1}`, gstRows[i].gstinNo.trim(), 'text', 'TurnoverGrsRcptForGSTIN', 'dei', gstGate);
      pushEntry(`Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN.${i}.AmtTurnGrossRcptGSTIN`, `GST Turnover ${i + 1}`, Math.round(gstRows[i].turnover), 'currency', 'TurnoverGrsRcptForGSTIN', 'dei', gstGate);
    }

    const eiGate4 = 'Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls_add_another';
    for (let i = 0; i < exemptRows.length; i++) {
      pushEntry(`Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.${i}.Category_select`, `Exempt Income ${i + 1} Category`, exemptRows[i].category, 'select', 'ExemptUs10Dtls', 'dei', eiGate4);
      pushEntry(`Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.${i}.SubCategory_select`, `Exempt Income ${i + 1} Sub-Category`, exemptRows[i].subCategory, 'select', 'ExemptUs10Dtls', 'dei', eiGate4);
      pushEntry(`Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.${i}.OthAmount`, `Exempt Income ${i + 1} Amount`, Math.round(exemptRows[i].amount), 'currency', 'ExemptUs10Dtls', 'dei', eiGate4);
    }

    if ((ltcg112ASale > 0 || ltcg112ACost > 0) && ltcg112AGain <= 125_000) {
      pushEntry('LTCG112A.TotSaleCnsdrn', '112A Total Sale Consideration', ltcg112ASale, 'currency', 'LTCG112A', 'schedule112A');
      pushEntry('LTCG112A.TotCstAcqisn', '112A Total Cost of Acquisition', ltcg112ACost, 'currency', 'LTCG112A', 'schedule112A');
    }

    if (sec80CCD2 > 0) {
      pushEntry('Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer', 'Section 80CCD(2)', sec80CCD2, 'currency', 'ScheduleVIA', 'deductionsVIA', undefined, 'Total_Deductions.ScheduleVIA.Sec80CCD2_edit');
    }

    // Tax Paid — ITR-4
    const tds1Gate = 'Tax_Paid.TDSonSalaries.TDSonSalary_add_another';
    for (let i = 0; i < tds1Rows.length; i++) {
      const r = tds1Rows[i];
      if (r.tan) pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.EmployerOrDeductorOrCollectDetl.TAN`, `TDS1 Row ${i + 1} TAN`, r.tan, 'text', 'TDSonSalary', 'taxesPaid', tds1Gate);
      if (r.employerName) pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName`, `TDS1 Row ${i + 1} Employer`, r.employerName, 'text', 'TDSonSalary', 'taxesPaid', tds1Gate);
      pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.IncChrgSal`, `TDS1 Row ${i + 1} Income Chargeable`, Math.round(r.incomeChargeableSal), 'currency', 'TDSonSalary', 'taxesPaid', tds1Gate);
      pushEntry(`Tax_Paid.TDSonSalaries.TDSonSalary.${i}.TotalTDSSal`, `TDS1 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDSonSalary', 'taxesPaid', tds1Gate);
    }

    const tds2Gate4 = 'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls_add_another';
    for (let i = 0; i < tds2Rows.length; i++) {
      const r = tds2Rows[i];
      if (r.tan) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.TANOfDeductor`, `TDS2 Row ${i + 1} TAN`, r.tan, 'text', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      if (r.tdsSection) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.TDSSection_select`, `TDS2 Row ${i + 1} Section`, r.tdsSection, 'select', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      if (r.deductedYr) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp5.DeductedYr_select`, `TDS2 Row ${i + 1} Year`, r.deductedYr, 'select', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      if (Math.round(r.broughtFwdTds) > 0) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp5.BroughtFwdTDSAmt`, `TDS2 Row ${i + 1} Brought Fwd TDS`, Math.round(r.broughtFwdTds), 'currency', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp6.TDSDeducted`, `TDS2 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp7.TDSClaimed`, `TDS2 Row ${i + 1} TDS Claimed`, Math.round(r.tdsClaimed), 'currency', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp8.GrossAmount`, `TDS2 Row ${i + 1} Gross Amount`, Math.round(r.grossReceipt), 'currency', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
      if (r.headOfIncome) pushEntry(`Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.${i}.Grp8.HeadOfIncome_select`, `TDS2 Row ${i + 1} Head of Income`, r.headOfIncome, 'select', 'TDSonOthThanSalDtls', 'taxesPaid', tds2Gate4);
    }

    const tds3Gate = 'Tax_Paid.ScheduleTDS3Dtls.TDS3Details_add_another';
    for (let i = 0; i < tds3Rows.length; i++) {
      const r = tds3Rows[i];
      if (r.panOfTenant) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.PANofTenant`, `TDS3 Row ${i + 1} Tenant PAN`, r.panOfTenant, 'text', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.tdsSection) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.TDSSection_select`, `TDS3 Row ${i + 1} Section`, r.tdsSection, 'select', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.deductedYr) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp9.DeductedYr_select`, `TDS3 Row ${i + 1} Year`, r.deductedYr, 'select', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (Math.round(r.broughtFwdTds) > 0) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp9.BroughtFwdTDSAmt`, `TDS3 Row ${i + 1} Brought Fwd TDS`, Math.round(r.broughtFwdTds), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp10.TDSDeducted`, `TDS3 Row ${i + 1} TDS Deducted`, Math.round(r.tdsDeducted), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp11.TDSClaimed`, `TDS3 Row ${i + 1} TDS Claimed`, Math.round(r.tdsClaimed), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp12.GrossAmount`, `TDS3 Row ${i + 1} Gross Amount`, Math.round(r.grossReceipt), 'currency', 'TDS3Details', 'taxesPaid', tds3Gate);
      if (r.headOfIncome) pushEntry(`Tax_Paid.ScheduleTDS3Dtls.TDS3Details.${i}.Grp12.HeadOfIncome_select`, `TDS3 Row ${i + 1} Head of Income`, r.headOfIncome, 'select', 'TDS3Details', 'taxesPaid', tds3Gate);
    }

    const tcsGate = 'Tax_Paid.ScheduleTCS.TCS_add_another';
    for (let i = 0; i < tcsRows.length; i++) {
      const r = tcsRows[i];
      if (r.tan) pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.EmployerOrDeductorOrCollectDetl.TAN`, `TCS Row ${i + 1} TAN`, r.tan, 'text', 'ScheduleTCS', 'taxesPaid', tcsGate);
      if (r.collectorName) pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName`, `TCS Row ${i + 1} Collector`, r.collectorName, 'text', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.Amtfrom26AS`, `TCS Row ${i + 1} Amount from 26AS`, Math.round(r.grossAmt), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.TotalTCS`, `TCS Row ${i + 1} Total TCS`, Math.round(r.totalTcs), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
      pushEntry(`Tax_Paid.ScheduleTCS.TCS.${i}.AmtTCSClaimedThisYear`, `TCS Row ${i + 1} Claimed`, Math.round(r.tcsClaimed), 'currency', 'ScheduleTCS', 'taxesPaid', tcsGate);
    }

    const chGate4 = 'Tax_Paid.ScheduleIT.TaxPayment_add_another';
    for (let i = 0; i < challanRows.length; i++) {
      const r = challanRows[i];
      if (r.bsrCode) pushEntry(`Tax_Paid.ScheduleIT.TaxPayment.${i}.BSRCode`, `Challan ${i + 1} BSR Code`, r.bsrCode, 'text', 'ScheduleIT', 'taxesPaid', chGate4);
      if (r.depositDate) pushEntry(`Tax_Paid.ScheduleIT.TaxPayment.${i}.DateDep_input`, `Challan ${i + 1} Deposit Date`, formatItdDate(r.depositDate), 'date', 'ScheduleIT', 'taxesPaid', chGate4);
      if (r.serialNo) pushEntry(`Tax_Paid.ScheduleIT.TaxPayment.${i}.SrlNoOfChaln`, `Challan ${i + 1} Serial No.`, r.serialNo, 'text', 'ScheduleIT', 'taxesPaid', chGate4);
      pushEntry(`Tax_Paid.ScheduleIT.TaxPayment.${i}.Amt`, `Challan ${i + 1} Amount`, Math.round(r.amount), 'currency', 'ScheduleIT', 'taxesPaid', chGate4);
    }

    if (reliefUs89 > 0) {
      pushEntry('Total_Tax_Liability.Computatin_of_Tax.Section89', 'Relief u/s 89', reliefUs89, 'currency', 'Total_Tax_Liability', 'partB_TTI');
    }
  }

  // Explicit typed entries for ITR-2 / ITR-3 active schedules
  if (formCode === 'ITR-2' || formCode === 'ITR-3') {
    for (let i = 0; i < employerRows.length; i++) {
      const emp = employerRows[i];
      if (emp.sec17_1 > 0) {
        pushEntry(`ScheduleS.Salaries.${i}.Salarys.Salary`, `${emp.label} Salary 17(1)`, emp.sec17_1, 'currency', 'ScheduleS', 'salary', 'ScheduleS.Salaries_add_lbl');
      }
      if (emp.sec17_2 > 0) {
        pushEntry(`ScheduleS.Salaries.${i}.Salarys.ValueOfPerquisites`, `${emp.label} Perquisites 17(2)`, emp.sec17_2, 'currency', 'ScheduleS', 'salary', 'ScheduleS.Salaries_add_lbl');
      }
      if (emp.sec17_3 > 0) {
        pushEntry(`ScheduleS.Salaries.${i}.Salarys.ProfitsinLieuOfSalary`, `${emp.label} Profits in lieu 17(3)`, emp.sec17_3, 'currency', 'ScheduleS', 'salary', 'ScheduleS.Salaries_add_lbl');
      }
      if (emp.professionalTax16_iii > 0) {
        pushEntry(`ScheduleS.DeductionUs16.${i}.ProfessionalTaxUs16iii`, `${emp.label} Professional Tax 16(iii)`, emp.professionalTax16_iii, 'currency', 'ScheduleS', 'salary', 'ScheduleS.Salaries_add_lbl');
      }
    }
    if (!isHuf && hra10_13A > 0) {
      pushEntry('ScheduleEA10_13A.Placeofwork', 'HRA Place of Work', isMetro ? 'Metro' : 'Non-Metro', 'select', 'ScheduleEA10_13A', 'salary');
      pushEntry('ScheduleEA10_13A.BasicSalary', 'HRA Basic Salary', basicSalary, 'currency', 'ScheduleEA10_13A', 'salary');
      pushEntry('ScheduleEA10_13A.ActlHRARecv', 'HRA Actual Received', actualHraReceived, 'currency', 'ScheduleEA10_13A', 'salary');
      pushEntry('ScheduleEA10_13A.ActlRentPaid', 'HRA Actual Rent Paid', actualRentPaid, 'currency', 'ScheduleEA10_13A', 'salary');
    }

    for (let i = 0; i < propertyRows.length; i++) {
      const prop = propertyRows[i];
      if (prop.grossRent > 0) {
        pushEntry(`ScheduleHP.PropertyDetails.${i}.Rentdetails.AnnualLetableValue`, `${prop.label} Gross Rent`, prop.grossRent, 'currency', 'ScheduleHP', 'houseProperty', 'ScheduleHP.PropertyDetails_add_lbl');
      }
      if (prop.municipalTaxes > 0) {
        pushEntry(`ScheduleHP.PropertyDetails.${i}.Rentdetails.LocalTaxes`, `${prop.label} Municipal Taxes`, prop.municipalTaxes, 'currency', 'ScheduleHP', 'houseProperty', 'ScheduleHP.PropertyDetails_add_lbl');
      }
      if (prop.homeLoanInterest24b > 0) {
        const sec24bKey =
          formCode === 'ITR-3'
            ? `ScheduleHP.PropertyDetails.${i}.Rentdetails.Section24B`
            : `ScheduleHP.PropertyDetails.${i}.Rentdetails.Section24B.Section24BDtls.InterestUs24B`;
        pushEntry(sec24bKey, `${prop.label} Interest u/s 24(b)`, prop.homeLoanInterest24b, 'currency', 'ScheduleHP', 'houseProperty', 'ScheduleHP.PropertyDetails_add_lbl');
      }
    }

    if (formCode === 'ITR-3' && businessActive) {
      if (grossReceipts44ADA > 0) {
        pushEntry(
          'PARTA_PL.NatOfBus44ADA.0.Code',
          'PARTA_PL 44ADA Business Code',
          bizCode || '14001',
          'select',
          'PARTA_PL',
          'profitLoss',
          'PARTA_PL.NatOfBus44ADA_add_another',
          'PARTA_PL.PARTA_PL_Gr293_edit',
        );
        if (bizTradeName) {
          pushEntry(
            'PARTA_PL.NatOfBus44ADA.0.TradeName1',
            'PARTA_PL 44ADA Trade Name',
            bizTradeName,
            'text',
            'PARTA_PL',
            'profitLoss',
            'PARTA_PL.NatOfBus44ADA_add_another',
            'PARTA_PL.PARTA_PL_Gr293_edit',
          );
        }
        if (bizDesc) {
          pushEntry(
            'PARTA_PL.NatOfBus44ADA.0.Description',
            'PARTA_PL 44ADA Business Description',
            bizDesc,
            'text',
            'PARTA_PL',
            'profitLoss',
            'PARTA_PL.NatOfBus44ADA_add_another',
            'PARTA_PL.PARTA_PL_Gr293_edit',
          );
        }
        pushEntry(
          'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
          'PARTA_PL 44ADA Gross Receipts (Bank / Digital)',
          grossReceipts44ADA,
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr293_edit',
        );
      }
      if (deemedProfit44ADA > 0) {
        pushEntry(
          'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
          'PARTA_PL 44ADA Presumptive Income',
          deemedProfit44ADA,
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr293_edit',
        );
      }
      if (digitalTurnover44AD > 0 || cashTurnover44AD > 0) {
        pushEntry(
          'PARTA_PL.NatOfBus44AD.0.Code',
          'PARTA_PL 44AD Business Code',
          bizCode || '09028',
          'select',
          'PARTA_PL',
          'profitLoss',
          'PARTA_PL.NatOfBus44AD_add_another',
          'PARTA_PL.PARTA_PL_Gr269_edit',
        );
        if (bizTradeName) {
          pushEntry(
            'PARTA_PL.NatOfBus44AD.0.TradeName1',
            'PARTA_PL 44AD Trade Name',
            bizTradeName,
            'text',
            'PARTA_PL',
            'profitLoss',
            'PARTA_PL.NatOfBus44AD_add_another',
            'PARTA_PL.PARTA_PL_Gr269_edit',
          );
        }
        if (bizDesc) {
          pushEntry(
            'PARTA_PL.NatOfBus44AD.0.Description',
            'PARTA_PL 44AD Business Description',
            bizDesc,
            'text',
            'PARTA_PL',
            'profitLoss',
            'PARTA_PL.NatOfBus44AD_add_another',
            'PARTA_PL.PARTA_PL_Gr269_edit',
          );
        }
      }
      if (digitalTurnover44AD > 0) {
        pushEntry(
          'PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank',
          'PARTA_PL 44AD Digital Turnover',
          digitalTurnover44AD,
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr269_edit',
        );
        pushEntry(
          'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD6Per',
          'PARTA_PL 44AD Presumptive Income (6% Digital)',
          Math.round(digitalTurnover44AD * 0.06),
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr269_edit',
        );
      }
      if (cashTurnover44AD > 0) {
        pushEntry(
          'PARTA_PL.PersumptiveInc44AD.GrsTotalTrnOverInCash',
          'PARTA_PL 44AD Cash Turnover',
          cashTurnover44AD,
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr269_edit',
        );
        pushEntry(
          'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD8Per',
          'PARTA_PL 44AD Presumptive Income (8% Cash)',
          Math.round(cashTurnover44AD * 0.08),
          'currency',
          'PARTA_PL',
          'profitLoss',
          undefined,
          'PARTA_PL.PARTA_PL_Gr269_edit',
        );
      }
      if (fnoNetProfit !== 0) {
        pushEntry('ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C', 'BP F&O Net P&L', fnoNetProfit, 'currency', 'ITR3ScheduleBP', 'businessBP');
      }
      if (intradaySpeculativeProfit !== 0) {
        pushEntry('ITR3ScheduleBP.SpecBusinessInc.NetPLFrmSpecBus', 'BP Speculative Net P&L', intradaySpeculativeProfit, 'currency', 'ITR3ScheduleBP', 'businessBP');
      }
      if (regularBooksProfit !== 0) {
        pushEntry('ITR3ScheduleBP.BusinessIncOthThanSpec.ProfBfrTaxPL', 'BP Regular Books Profit Before Tax', regularBooksProfit, 'currency', 'ITR3ScheduleBP', 'businessBP');
      }
    }

    if (formCode === 'ITR-3') {
      if (sec80C > 0) {
        pushEntry(
          'Schedule80C.Schedule80CDtls.0.Amount',
          'Schedule 80C Amount',
          sec80C,
          'currency',
          'Schedule80C',
          'schedule80C',
          'Schedule80C.Schedule80CDtls_add_lbl',
        );
      }
      if (deduction80DBuckets.selfAmount > 0) {
        pushEntry(
          `Schedule80D.Sec80DSelfFamSrCtznHealth.${deduction80DBuckets.selfBucketKey}.Sch80DInsDtls.HealthInsAmt`,
          'Schedule 80D Self/Family Premium',
          deduction80DBuckets.selfAmount,
          'currency',
          'Schedule80D',
          'schedule80D',
          `Schedule80D.Sec80DSelfFamSrCtznHealth.${deduction80DBuckets.selfBucketKey}.Sch80DInsDtls_add_lbl`,
        );
      }
      if (deduction80DBuckets.selfPreventive > 0) {
        pushEntry(
          'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.PrevHlthChckUpSlfFam',
          'Schedule 80D Preventive Health Checkup (Self/Family)',
          deduction80DBuckets.selfPreventive,
          'currency',
          'Schedule80D',
          'schedule80D',
          'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls_add_lbl',
        );
      }
      if (deduction80DBuckets.parentsAmount > 0) {
        pushEntry(
          `Schedule80D.Sec80DSelfFamSrCtznHealth.${deduction80DBuckets.parentsBucketKey}.Sch80DInsDtls.HealthInsAmt`,
          'Schedule 80D Parents Premium',
          deduction80DBuckets.parentsAmount,
          'currency',
          'Schedule80D',
          'schedule80D',
          `Schedule80D.Sec80DSelfFamSrCtznHealth.${deduction80DBuckets.parentsBucketKey}.Sch80DInsDtls_add_lbl`,
        );
      }
    }

    if (viaActive) {
      if (formCode === 'ITR-2' && sec80C > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80C', 'Section 80C', sec80C, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80CCD1B > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80CCD1B', 'Section 80CCD(1B)', sec80CCD1B, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80CCD2 > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployer', 'Section 80CCD(2)', sec80CCD2, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (formCode === 'ITR-2' && sec80D > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80D', 'Section 80D', sec80D, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80E > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80E', 'Section 80E', sec80E, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80EEA > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80EEA', 'Section 80EEA', sec80EEA, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80DD > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80DD', 'Section 80DD', sec80DD, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80U > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80U', 'Section 80U', sec80U, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80GG > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80GG', 'Section 80GG', sec80GG, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80TTA > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80TTA', 'Section 80TTA', sec80TTA, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80TTB > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80TTB', 'Section 80TTB', sec80TTB, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
      if (sec80G > 0) {
        pushEntry('ScheduleVIA.UsrDeductUndChapVIA.Section80G', 'Section 80G', sec80G, 'currency', 'ScheduleVIA', 'deductionsVIA');
      }
    }

    // Schedule FA — Foreign Bank & Foreign Equity/Debt Interests
    if (Array.isArray(state.foreignAssets) && state.foreignAssets.length > 0) {
      let bankIdx = 0;
      let eqIdx = 0;
      for (let i = 0; i < state.foreignAssets.length; i++) {
        const fa = state.foreignAssets[i];
        if (!fa) continue;
        if (fa.assetType === 'bank') {
          const gate = 'ScheduleFA.DtlsForiegnBank_add_lbl';
          if (fa.country) pushEntry(`ScheduleFA.DtlsForiegnBank.${bankIdx}.CountryName`, 'Foreign Bank Country', fa.country, 'text', 'ScheduleFA.DtlsForiegnBank', 'scheduleFA', gate);
          if (fa.custodian) pushEntry(`ScheduleFA.DtlsForiegnBank.${bankIdx}.Bankname`, 'Foreign Bank Name', fa.custodian, 'text', 'ScheduleFA.DtlsForiegnBank', 'scheduleFA', gate);
          if (fa.peakBalanceInr > 0) pushEntry(`ScheduleFA.DtlsForiegnBank.${bankIdx}.PeakBalanceDuringPeriod`, 'Foreign Bank Peak Balance', Math.round(fa.peakBalanceInr), 'currency', 'ScheduleFA.DtlsForiegnBank', 'scheduleFA', gate);
          if (fa.closingBalanceInr > 0) pushEntry(`ScheduleFA.DtlsForiegnBank.${bankIdx}.ClosingBalance`, 'Foreign Bank Closing Balance', Math.round(fa.closingBalanceInr), 'currency', 'ScheduleFA.DtlsForiegnBank', 'scheduleFA', gate);
          bankIdx++;
        } else {
          const gate = 'ScheduleFA.DtlsForeignEquityDebtInterest_add_lbl';
          if (fa.country) pushEntry(`ScheduleFA.DtlsForeignEquityDebtInterest.${eqIdx}.CountryName`, 'Foreign Equity Country', fa.country, 'text', 'ScheduleFA.DtlsForeignEquityDebtInterest', 'scheduleFA', gate);
          if (fa.custodian || fa.description) pushEntry(`ScheduleFA.DtlsForeignEquityDebtInterest.${eqIdx}.NameOfEntity`, 'Foreign Entity Name', fa.custodian || fa.description, 'text', 'ScheduleFA.DtlsForeignEquityDebtInterest', 'scheduleFA', gate);
          if (fa.peakBalanceInr > 0) pushEntry(`ScheduleFA.DtlsForeignEquityDebtInterest.${eqIdx}.PeakBalanceDuringPeriod`, 'Foreign Equity Peak Balance', Math.round(fa.peakBalanceInr), 'currency', 'ScheduleFA.DtlsForeignEquityDebtInterest', 'scheduleFA', gate);
          if (fa.closingBalanceInr > 0) pushEntry(`ScheduleFA.DtlsForeignEquityDebtInterest.${eqIdx}.ClosingBalance`, 'Foreign Equity Closing Balance', Math.round(fa.closingBalanceInr), 'currency', 'ScheduleFA.DtlsForeignEquityDebtInterest', 'scheduleFA', gate);
          if (fa.grossProceedsInr > 0) pushEntry(`ScheduleFA.DtlsForeignEquityDebtInterest.${eqIdx}.TotGrossAmtPaidCredited`, 'Foreign Equity Gross Proceeds', Math.round(fa.grossProceedsInr), 'currency', 'ScheduleFA.DtlsForeignEquityDebtInterest', 'scheduleFA', gate);
          eqIdx++;
        }
      }
    }

    // Schedule AL — Assets and Liabilities
    if (state.scheduleAL && hasScheduleAL) {
      const al = state.scheduleAL;
      const alGate = 'ScheduleAL.ImmovableDetails_add_lbl';
      if (al.immovablePropertyCost > 0) {
        pushEntry('ScheduleAL.ImmovableDetails.0.Amount', 'Schedule AL Immovable Property Cost', Math.round(al.immovablePropertyCost), 'currency', 'ScheduleAL.ImmovableDetails', 'scheduleAL', alGate);
      }
      if (al.bankDepositsAndCash > 0) {
        pushEntry('ScheduleAL.MovableAsset.DepositsInBank', 'Schedule AL Bank Deposits & Cash', Math.round(al.bankDepositsAndCash), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.sharesAndSecurities > 0) {
        pushEntry('ScheduleAL.MovableAsset.SharesAndSecurities', 'Schedule AL Shares & Securities', Math.round(al.sharesAndSecurities), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.insurancePolicies > 0) {
        pushEntry('ScheduleAL.MovableAsset.InsurancePolicies', 'Schedule AL Insurance Policies', Math.round(al.insurancePolicies), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.loansAndAdvancesGiven > 0) {
        pushEntry('ScheduleAL.MovableAsset.LoansAndAdvancesGiven', 'Schedule AL Loans & Advances', Math.round(al.loansAndAdvancesGiven), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.jewelleryBullion > 0) {
        pushEntry('ScheduleAL.MovableAsset.JewelleryBullionEtc', 'Schedule AL Jewellery & Bullion', Math.round(al.jewelleryBullion), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.vehiclesYachtsAircraft > 0) {
        pushEntry('ScheduleAL.MovableAsset.VehiclYachtsBoatsAircrafts', 'Schedule AL Vehicles / Yachts / Aircraft', Math.round(al.vehiclesYachtsAircraft), 'currency', 'ScheduleAL.MovableAsset', 'scheduleAL');
      }
      if (al.totalLiabilities > 0) {
        pushEntry('ScheduleAL.LiabilityInRelatAssets', 'Schedule AL Total Liabilities', Math.round(al.totalLiabilities), 'currency', 'ScheduleAL', 'scheduleAL');
      }
    }

    if (tdsSalary > 0) {
      pushEntry('ScheduleTDS1.TDSonSalary.0.TotalTDSSal', 'TDS1 Total TDS on Salary', tdsSalary, 'currency', 'ScheduleTDS1', 'taxesPaid', 'ScheduleTDS1.TDSonSalary_add_lbl');
    }
  }

  const unsigned: Omit<SignedAutofillPayload, 'checksum'> = {
    magic: BRIDGE_MAGIC,
    bridgeVersion: BRIDGE_MAGIC,
    version: 1,
    assessmentYear: '2026-27',
    timestamp: new Date().toISOString(),
    profileName: profileName.trim() || 'SELF',
    itrForm: result.itr.form,
    formCode,
    regime: winKey,
    optingOutNewRegime: winKey === 'old' ? 'Yes' : 'No',
    activeScheduleCount,
    entries,
    scheduleDirectives,
    oracleAssertions,
    employerRows,
    propertyRows,
    deduction80DBuckets,
    schedules: {
      salary: {
        active: salaryActive,
        sec17_1: isHuf ? 0 : sec17_1,
        sec17_2: isHuf ? 0 : sec17_2,
        sec17_3: isHuf ? 0 : sec17_3,
        hra10_13A: isHuf ? 0 : hra10_13A,
        lta10_5: isHuf ? 0 : lta10_5,
        stdDeduction16_ia: Math.round(win.standardDeduction),
        professionalTax16_iii: Math.round(win.professionalTaxDeduction),
        netSalary: Math.round(win.netSalary),
        basicSalary,
        actualHraReceived,
        actualRentPaid,
        isMetro,
      },
      houseProperty: {
        active: hpActive,
        type: hpType,
        grossRent,
        municipalTaxes,
        homeLoanInterest24b,
        netHp: Math.round(win.housePropertyNet),
      },
      business: {
        active: businessActive,
        grossReceipts44ADA,
        deemedProfit44ADA,
        digitalTurnover44AD,
        cashTurnover44AD,
        deemedProfit44AD,
        fnoNetProfit,
        fnoAbsoluteTurnover,
        intradaySpeculativeProfit,
        regularBooksProfit,
        netBusinessIncome,
        hasNonPresumptiveBusiness,
        onlyPresumptive44AD_44ADA,
        liable44AA,
        totalBusinessTurnover,
        liable44ABAudit,
      },
      capitalGains: {
        active: cgActive,
        stcg111A: Math.round(sp.stcg111ATaxable),
        ltcg112A: Math.round(sp.ltcg112ANetBeforeExemption),
        realEstateLtcg: Math.round(sp.realEstateLtcgTaxable),
        realEstateSaleConsideration: Math.round(state.capitalGains.realEstate.saleConsideration),
        realEstatePurchaseCost: Math.round(
          state.capitalGains.realEstate.acquiredBeforeJuly23_2024 &&
            sp.realEstateComparison.chosenMethod === '20-indexed'
            ? state.capitalGains.realEstate.indexedCost
            : state.capitalGains.realEstate.purchaseCost,
        ),
        otherLtcg112: Math.round(sp.otherLtcg112Taxable),
        debtOtherStcg: Math.round(win.capitalGainsSlabIncome),
        cryptoVda: Math.round(sp.cryptoTaxable),
        cryptoSaleValue: Math.round(state.capitalGains.cryptoSaleValue),
        cryptoAcquisitionCost: Math.round(state.capitalGains.cryptoAcquisitionCost),
        exemptionsTotal: Math.round(sp.exemptions.totalExemptionsApplied),
      },
      otherSources: {
        active: osActive,
        savingsInterest: Math.round(state.otherSources.savingsInterest),
        depositInterest: Math.round(state.otherSources.fdRdBondInterest),
        dividends: Math.round(state.otherSources.dividends),
        familyPension: Math.round(state.otherSources.familyPension),
        taxableGifts: Math.round(state.otherSources.taxableGifts),
        lottery115BB: Math.round(state.otherSources.lotteryAndGaming),
      },
      deductionsVIA: {
        active: viaActive,
        sec80C,
        sec80CCD1B,
        sec80CCD2,
        sec80D,
        sec80E,
        sec80TTA,
        sec80TTB,
        sec80G,
        sec80GG,
        sec80U_DD,
        totalVIA: Math.round(win.totalChapter6ADeductions),
      },
      taxesPaid: {
        active: taxesPaidActive,
        tdsSalary,
        tdsOther,
        tcs,
        advanceAndSelfAssessment,
        totalTaxesPaid: Math.round(win.totalTaxesPaid),
      },
      reconciliation: {
        grossTotalIncome: Math.round(win.grossTotalIncome),
        totalTaxableIncome: Math.round(win.totalTaxableIncome),
        totalTaxLiability: Math.round(win.totalTaxLiability),
        netTaxPayable: Math.round(Math.max(0, win.netTaxPayable)),
        refundDue: Math.round(Math.max(0, -win.netTaxPayable)),
      },
    },
  };

  const cleanedUnsigned = stripUndefinedDeep(unsigned);
  return stripUndefinedDeep({
    ...cleanedUnsigned,
    checksum: computePayloadChecksum(cleanedUnsigned),
  });
}

function numericRow(
  id: string,
  itdLabel: string,
  sectionTag: string,
  amount: number,
  helperNote?: string,
): ItdMirrorField {
  const rounded = Math.round(amount);
  return {
    id,
    itdLabel,
    sectionTag,
    rawValue: String(rounded),
    displayValue: formatINR(rounded),
    isNumeric: true,
    helperNote,
  };
}

/**
 * Generates the exact 5-step Online ITD Portal Screen Mirror for `eportal.incometax.gov.in`.
 * Only includes active non-zero schedules + mandatory confirmation rows.
 */
export function buildItdMirrorSteps(
  state: TaxInputState,
  result: TaxComparisonResult,
  profileName: string,
): ItdMirrorStep[] {
  const payload = buildSignedAutofillPayload(state, result, profileName);
  const {
    salary,
    houseProperty,
    business,
    capitalGains,
    otherSources,
    deductionsVIA,
    taxesPaid,
    reconciliation,
  } = payload.schedules;

  // Step 1: Personal & Regime Selection (Mandatory confirmations)
  const step1Fields: ItdMirrorField[] = [
    {
      id: 's1-itr-form',
      itdLabel: 'Select ITR Form Applicable (Rule 12)',
      sectionTag: 'ITR Selection',
      rawValue: payload.itrForm,
      displayValue: payload.itrForm,
      isNumeric: false,
      mandatory: true,
    },
    {
      id: 's1-opt-out',
      itdLabel: 'Are you opting out of New Tax Regime u/s 115BAC(6)?',
      sectionTag: 'MANDATORY TOGGLE',
      rawValue: payload.optingOutNewRegime,
      displayValue:
        payload.optingOutNewRegime === 'Yes'
          ? 'Yes (Switch to Old Regime)'
          : 'No (Continue Default New Regime)',
      isNumeric: false,
      mandatory: true,
      helperNote:
        payload.optingOutNewRegime === 'Yes'
          ? 'Old Regime saves you more tax — explicitly click YES on Portal Step 1.'
          : 'Default New Regime wins — leave toggle on NO.',
    },
    {
      id: 's1-status',
      itdLabel: 'Filing Status & Residential Category',
      sectionTag: 'Personal Info',
      rawValue: `${state.profile.entityType === 'huf' ? 'HUF' : 'Individual'} · ${state.profile.residentialStatus === 'nri' ? 'Non-Resident (NRI)' : 'Resident (ROR)'}`,
      displayValue: `${state.profile.entityType === 'huf' ? 'HUF' : 'Individual'} · ${state.profile.residentialStatus === 'nri' ? 'NRI' : 'Resident'}`,
      isNumeric: false,
      mandatory: true,
    },
  ];

  // Step 2: Gross Total Income [Salary, HP, CG, OS] — Active non-zero fields only
  const step2Fields: ItdMirrorField[] = [];
  if (salary.active) {
    if (salary.sec17_1 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-1', 'Salary as per provisions contained in Sec 17(1)', 'Schedule S · 17(1)', salary.sec17_1),
      );
    if (salary.sec17_2 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-2', 'Value of Perquisites as per Sec 17(2)', 'Schedule S · 17(2)', salary.sec17_2),
      );
    if (salary.sec17_3 > 0)
      step2Fields.push(
        numericRow('s2-sal-17-3', 'Profits in lieu of Salary as per Sec 17(3)', 'Schedule S · 17(3)', salary.sec17_3),
      );
    if (salary.hra10_13A > 0)
      step2Fields.push(
        numericRow(
          's2-sal-hra',
          'Exempt Allowances — Sec 10(13A) House Rent Allowance',
          'Schedule S · 10(13A)',
          salary.hra10_13A,
          'Click "+ Add Another" under Allowances Exempt u/s 10 and pick 10(13A).',
        ),
      );
    if (salary.lta10_5 > 0)
      step2Fields.push(
        numericRow(
          's2-sal-lta',
          'Exempt Allowances — Sec 10(5) Leave Travel Assistance',
          'Schedule S · 10(5)',
          salary.lta10_5,
        ),
      );
    if (salary.stdDeduction16_ia > 0)
      step2Fields.push(
        numericRow(
          's2-sal-std',
          'Standard Deduction u/s 16(ia) [IT Act 2025: Sec 19(a)]',
          'Schedule S · 16(ia)',
          salary.stdDeduction16_ia,
          'Auto-populated by portal — verify figure matches.',
        ),
      );
    if (salary.professionalTax16_iii > 0)
      step2Fields.push(
        numericRow(
          's2-sal-pt',
          'Tax on Employment / Professional Tax u/s 16(iii)',
          'Schedule S · 16(iii)',
          salary.professionalTax16_iii,
        ),
      );
  }

  if (houseProperty.active) {
    if (houseProperty.grossRent > 0)
      step2Fields.push(
        numericRow(
          's2-hp-rent',
          'Annual Value / Gross Rent Received (Let-Out Property)',
          'Schedule HP · 23(1)',
          houseProperty.grossRent,
        ),
      );
    if (houseProperty.municipalTaxes > 0)
      step2Fields.push(
        numericRow(
          's2-hp-muni',
          'Tax Paid to Local Authorities (Municipal Taxes)',
          'Schedule HP',
          houseProperty.municipalTaxes,
        ),
      );
    if (houseProperty.homeLoanInterest24b > 0)
      step2Fields.push(
        numericRow(
          's2-hp-24b',
          'Interest Payable on Borrowed Capital u/s 24(b)',
          'Schedule HP · 24(b)',
          houseProperty.homeLoanInterest24b,
        ),
      );
  }

  if (business.active) {
    if (business.grossReceipts44ADA > 0)
      step2Fields.push(
        numericRow(
          's2-bp-44ada-gross',
          'Gross Receipts u/s 44ADA (Professionals)',
          'Sec 58 / 44ADA',
          business.grossReceipts44ADA,
        ),
      );
    if (business.deemedProfit44ADA > 0)
      step2Fields.push(
        numericRow(
          's2-bp-44ada-profit',
          'Presumptive Income u/s 44ADA (Deemed Profit)',
          'Sec 58 / 44ADA',
          business.deemedProfit44ADA,
        ),
      );
    if (business.digitalTurnover44AD > 0)
      step2Fields.push(
        numericRow(
          's2-bp-44ad-digital',
          '6% Digital Turnover u/s 44AD (Non-Cash)',
          'Sec 58 / 44AD',
          business.digitalTurnover44AD,
        ),
      );
    if (business.cashTurnover44AD > 0)
      step2Fields.push(
        numericRow(
          's2-bp-44ad-cash',
          '8% Other / Cash Turnover u/s 44AD',
          'Sec 58 / 44AD',
          business.cashTurnover44AD,
        ),
      );
    if (business.deemedProfit44AD > 0)
      step2Fields.push(
        numericRow(
          's2-bp-44ad-profit',
          'Presumptive Income u/s 44AD (Deemed Profit)',
          'Sec 58 / 44AD',
          business.deemedProfit44AD,
        ),
      );
    if (business.fnoNetProfit !== 0)
      step2Fields.push(
        numericRow(
          's2-bp-fno',
          'F&O / Non-Speculative Business Profit (or Loss)',
          'Schedule BP · F&O',
          business.fnoNetProfit,
        ),
      );
    if (business.intradaySpeculativeProfit !== 0)
      step2Fields.push(
        numericRow(
          's2-bp-intraday',
          'Speculative Activity / Intraday Equity Profit',
          'Schedule BP · Spec.',
          business.intradaySpeculativeProfit,
        ),
      );
    if (business.regularBooksProfit !== 0)
      step2Fields.push(
        numericRow(
          's2-bp-regular',
          'Regular Books Net Profit (P&L Before Tax)',
          'Schedule BP',
          business.regularBooksProfit,
        ),
      );
  }

  if (capitalGains.active) {
    if (capitalGains.stcg111A > 0)
      step2Fields.push(
        numericRow(
          's2-cg-111a',
          'Short-Term Capital Gains on Listed Equity u/s 111A (20%)',
          'Schedule CG · 111A',
          capitalGains.stcg111A,
        ),
      );
    if (capitalGains.ltcg112A > 0)
      step2Fields.push(
        numericRow(
          's2-cg-112a',
          'Long-Term Capital Gains on Listed Equity u/s 112A (12.5% above ₹1.25L)',
          'Schedule 112A',
          capitalGains.ltcg112A,
        ),
      );
    if (capitalGains.realEstateLtcg > 0)
      step2Fields.push(
        numericRow(
          's2-cg-re',
          'Long-Term Capital Gains on Land / Building u/s 112',
          'Schedule CG · 112',
          capitalGains.realEstateLtcg,
        ),
      );
    if (capitalGains.otherLtcg112 > 0)
      step2Fields.push(
        numericRow(
          's2-cg-other112',
          'Other Long-Term Capital Gains (Gold / Unlisted / Overseas)',
          'Schedule CG · 112',
          capitalGains.otherLtcg112,
        ),
      );
    if (capitalGains.debtOtherStcg > 0)
      step2Fields.push(
        numericRow(
          's2-cg-debt',
          'Short-Term Capital Gains (Debt MF / Sec 50AA / Other Assets)',
          'Schedule CG · Slab',
          capitalGains.debtOtherStcg,
        ),
      );
    if (capitalGains.cryptoVda > 0)
      step2Fields.push(
        numericRow(
          's2-cg-vda',
          'Income from Transfer of Virtual Digital Assets u/s 115BBH (30%)',
          'Schedule VDA',
          capitalGains.cryptoVda,
        ),
      );
    if (capitalGains.exemptionsTotal > 0)
      step2Fields.push(
        numericRow(
          's2-cg-exempt',
          'Capital Gains Exemptions Claimed (Sec 54 / 54EC / 54F)',
          'Schedule CG · Ded.',
          capitalGains.exemptionsTotal,
        ),
      );
  }

  if (otherSources.active) {
    if (otherSources.savingsInterest > 0)
      step2Fields.push(
        numericRow('s2-os-sav', 'Interest from Saving Bank Account', 'Schedule OS · 1(b)(i)', otherSources.savingsInterest),
      );
    if (otherSources.depositInterest > 0)
      step2Fields.push(
        numericRow(
          's2-os-fd',
          'Interest from Deposit (Bank / Post Office / Co-op FD)',
          'Schedule OS · 1(b)(ii)',
          otherSources.depositInterest,
        ),
      );
    if (otherSources.dividends > 0)
      step2Fields.push(
        numericRow('s2-os-div', 'Dividend Income (Indian Shares / Mutual Funds)', 'Schedule OS · 1(a)', otherSources.dividends),
      );
    if (otherSources.familyPension > 0)
      step2Fields.push(
        numericRow('s2-os-fp', 'Family Pension Received u/s 57(iia)', 'Schedule OS', otherSources.familyPension),
      );
    if (otherSources.taxableGifts > 0)
      step2Fields.push(
        numericRow('s2-os-gift', 'Taxable Gifts & Miscellaneous Income', 'Schedule OS · 56(2)(x)', otherSources.taxableGifts),
      );
    if (otherSources.lottery115BB > 0)
      step2Fields.push(
        numericRow('s2-os-lot', 'Winnings from Lotteries / Online Gaming (30% Flat)', 'Schedule OS · 115BB', otherSources.lottery115BB),
      );
  }

  // Step 3: Total Deductions [VI-A]
  const step3Fields: ItdMirrorField[] = [];
  if (deductionsVIA.sec80C > 0)
    step3Fields.push(numericRow('s3-80c', '80C — LIC, PPF, EPF, ELSS, Home Loan Principal', 'Sec 123 (80C)', deductionsVIA.sec80C));
  if (deductionsVIA.sec80CCD1B > 0)
    step3Fields.push(numericRow('s3-80ccd1b', '80CCD(1B) — Additional Self NPS Contribution', 'Sec 124 (80CCD(1B))', deductionsVIA.sec80CCD1B));
  if (deductionsVIA.sec80CCD2 > 0)
    step3Fields.push(numericRow('s3-80ccd2', '80CCD(2) — Employer Contribution to NPS', 'Sec 124 (80CCD(2))', deductionsVIA.sec80CCD2));
  if (deductionsVIA.sec80D > 0)
    step3Fields.push(numericRow('s3-80d', '80D — Health Insurance Premium & Preventive Checkup', 'Sec 126 (80D)', deductionsVIA.sec80D));
  if (deductionsVIA.sec80E > 0)
    step3Fields.push(numericRow('s3-80e', '80E — Interest on Higher Education Loan', 'Sec 129 (80E)', deductionsVIA.sec80E));
  if (deductionsVIA.sec80TTA > 0)
    step3Fields.push(numericRow('s3-80tta', '80TTA — Interest on Savings Bank (<60)', 'Sec 137 (80TTA)', deductionsVIA.sec80TTA));
  if (deductionsVIA.sec80TTB > 0)
    step3Fields.push(numericRow('s3-80ttb', '80TTB — Interest on Deposits (Senior Citizen)', 'Sec 137 (80TTB)', deductionsVIA.sec80TTB));
  if (deductionsVIA.sec80G > 0)
    step3Fields.push(numericRow('s3-80g', '80G — Donations to Eligible Funds & Charities', 'Sec 133 (80G)', deductionsVIA.sec80G));
  if (deductionsVIA.sec80GG > 0)
    step3Fields.push(numericRow('s3-80gg', '80GG — Rent Paid without HRA', 'Sec 134 (80GG)', deductionsVIA.sec80GG));
  if (deductionsVIA.sec80U_DD > 0)
    step3Fields.push(numericRow('s3-80udd', '80DD / 80U — Specified Disability Deduction', 'Sec 127/128', deductionsVIA.sec80U_DD));
  if (step3Fields.length === 0) {
    step3Fields.push({
      id: 's3-none',
      itdLabel: 'Confirm Zero Chapter VI-A Deductions (Skip Schedule VI-A)',
      sectionTag: payload.regime === 'new' ? 'NEW REGIME' : 'NONE',
      rawValue: '0',
      displayValue: '₹0 (Click Continue)',
      isNumeric: true,
      mandatory: true,
    });
  }

  // Step 4: Taxes Paid [TDS/TCS/Challan 280]
  const step4Fields: ItdMirrorField[] = [];
  if (taxesPaid.tdsSalary > 0)
    step4Fields.push(numericRow('s4-tds-sal', 'Total TDS Deducted on Salary (Schedule TDS1)', 'Form 16 / 26AS', taxesPaid.tdsSalary));
  if (taxesPaid.tdsOther > 0)
    step4Fields.push(numericRow('s4-tds-oth', 'Total TDS Other Than Salary (Schedule TDS2)', 'Form 16A / AIS', taxesPaid.tdsOther));
  if (taxesPaid.tcs > 0)
    step4Fields.push(numericRow('s4-tcs', 'Total Tax Collected at Source (Schedule TCS)', 'Form 27D', taxesPaid.tcs));
  if (taxesPaid.advanceAndSelfAssessment > 0)
    step4Fields.push(numericRow('s4-adv', 'Advance Tax & Self-Assessment Tax Paid (Schedule IT)', 'Challan 280', taxesPaid.advanceAndSelfAssessment));
  step4Fields.push(
    numericRow('s4-total', 'Total Taxes Paid Credit (Verify Portal Total Matches)', 'PartB-TTI · 10', taxesPaid.totalTaxesPaid),
  );

  // Step 5: Final Tax Liability Reconciliation
  const step5Fields: ItdMirrorField[] = [
    numericRow('s5-gti', 'Gross Total Income (Part B-TI)', 'Check Total', reconciliation.grossTotalIncome),
    numericRow('s5-ti', 'Total Taxable Income (Rounded u/s 288A)', 'Part B-TI · 11', reconciliation.totalTaxableIncome),
    numericRow('s5-tax', 'Gross Tax Liability (Incl. Surcharge & 4% Cess)', 'Part B-TTI · 7', reconciliation.totalTaxLiability),
    reconciliation.netTaxPayable > 0
      ? numericRow(
          's5-balance',
          'Net Self-Assessment Tax Payable (Pay via e-Pay Tax Challan 280)',
          'PAYABLE',
          reconciliation.netTaxPayable,
        )
      : numericRow(
          's5-refund',
          'Net Refund Due to Nominated Primary Bank Account',
          'REFUND',
          reconciliation.refundDue,
        ),
  ];

  return [
    {
      stepNumber: 1,
      id: 'step-1-personal',
      title: '1. Personal & Regime Selection',
      portalPath: 'e-File → Income Tax Returns → File ITR → Personal Information',
      fields: step1Fields,
    },
    {
      stepNumber: 2,
      id: 'step-2-gti',
      title: '2. Gross Total Income [Salary, HP, BP, CG, OS]',
      portalPath: 'Schedule S · Schedule HP · Schedule BP / 44ADA / 44AD · Schedule CG/112A · Schedule OS',
      fields: step2Fields.length > 0 ? step2Fields : [numericRow('s2-zero', 'Gross Total Income', 'Part B-TI', 0)],
    },
    {
      stepNumber: 3,
      id: 'step-3-via',
      title: '3. Total Deductions [Schedule VI-A]',
      portalPath: 'Schedule VI-A → Chapter VI-A Deductions',
      fields: step3Fields,
    },
    {
      stepNumber: 4,
      id: 'step-4-taxes',
      title: '4. Taxes Paid [TDS / TCS / Challan 280]',
      portalPath: 'Schedule TDS1 · Schedule TDS2 · Schedule TCS · Schedule IT',
      fields: step4Fields,
    },
    {
      stepNumber: 5,
      id: 'step-5-reconcile',
      title: '5. Final Tax Liability Reconciliation',
      portalPath: 'Total Tax Liability → Preview & Proceed to Verification',
      fields: step5Fields,
    },
  ];
}

// ============================================================================
// STRICT 3-TIER DETERMINISTIC DOM AUTOFILL ENGINE (Angular / React Compatible)
// ============================================================================

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeLabel(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Comma- and decimal-safe readback normalizer for Angular Material / ITD rupee inputs
 * (e.g. "12,50,000.00" or "₹ 12,50,000" -> 1250000).
 */
export function parseNormalizedIntegerReadback(rawValue: string): number | null {
  const cleaned = String(rawValue ?? '').replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return Math.round(num);
}

function isEditableVisibleInput(el: Element | null): el is HTMLInputElement {
  if (!el || el.tagName !== 'INPUT') return false;
  const input = el as HTMLInputElement;
  if (input.disabled || input.readOnly) return false;
  if (input.type === 'hidden') return false;
  if (input.type === 'radio' || input.type === 'checkbox') return true;
  if (typeof window !== 'undefined') {
    const style = window.getComputedStyle(input);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

/**
 * Sets value on an Angular Reactive Form / Mask / React controlled `<input>` using the
 * native HTMLInputElement prototype setter and full keyboard + InputEvent + change + blur cascade.
 */
export function setReactiveInputValue(el: HTMLInputElement, rawValue: number | string): void {
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  el.focus();
  el.dispatchEvent(new FocusEvent('focus', { bubbles: true }));

  const trimmedRaw = typeof rawValue === 'string' ? rawValue.trim() : String(rawValue);
  let formatted = trimmedRaw;
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    formatted = String(Math.round(rawValue));
  } else if (trimmedRaw !== '') {
    const maybeNum = parseNormalizedIntegerReadback(trimmedRaw);
    if (maybeNum !== null && /^[-+]?(?:\u20B9|\u00E2\u201A\u00B9|[,\s\d])+(\.\d+)?$/.test(trimmedRaw)) {
      formatted = String(maybeNum);
    }
  }

  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '0' }));
  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(el, formatted);
  } else {
    el.value = formatted;
  }
  if (typeof InputEvent !== 'undefined') {
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: formatted,
      }),
    );
  } else {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: '0' }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

export function setReactiveSelectValue(el: HTMLSelectElement, code: string): boolean {
  const targetNorm = normalizeLabel(code);
  const matchingOption = Array.from(el.options).find(
    (opt) =>
      normalizeLabel(opt.value) === targetNorm ||
      normalizeLabel(opt.textContent ?? '').includes(targetNorm),
  );
  if (!matchingOption) return false;

  const nativeSetter = Object.getOwnPropertyDescriptor(
    window.HTMLSelectElement.prototype,
    'value',
  )?.set;
  if (nativeSetter) {
    nativeSetter.call(el, matchingOption.value);
  } else {
    el.value = matchingOption.value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  return el.value === matchingOption.value;
}

async function setMaterialSelectValue(
  triggerEl: HTMLElement,
  code: string,
): Promise<boolean> {
  const targetNorm = normalizeLabel(code);
  triggerEl.click();

  const option = await new Promise<HTMLElement | null>((resolve) => {
    const findOption = () => {
      const options = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.cdk-overlay-container mat-option, .cdk-overlay-container [role="option"], [role="listbox"] [role="option"]',
        ),
      );
      return (
        options.find((opt) => normalizeLabel(opt.textContent ?? '').includes(targetNorm)) ?? null
      );
    };
    const immediate = findOption();
    if (immediate) {
      resolve(immediate);
      return;
    }
    const observer = new MutationObserver(() => {
      const found = findOption();
      if (found) {
        observer.disconnect();
        resolve(found);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => {
      observer.disconnect();
      resolve(findOption());
    }, 180);
  });

  if (!option) return false;
  option.click();
  await sleep(50);
  return true;
}

function isRadioChecked(el: HTMLInputElement): boolean {
  if (el.checked) return true;
  const matRadio = el.closest('mat-radio-button, .mdc-radio');
  if (
    matRadio &&
    (matRadio.classList.contains('mat-radio-checked') ||
      matRadio.classList.contains('mdc-radio--checked'))
  ) {
    return true;
  }
  return false;
}

function clickRadioTarget(el: HTMLInputElement): void {
  const target = el.closest<HTMLElement>('mat-radio-button, .mdc-form-field, label') ?? el;
  target.click();
  if (!isRadioChecked(el)) {
    el.click();
  }
}

function normalizeSchemaAttr(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\[\d+\]/g, '')
    .replace(/\.\d+\./g, '.')
    .replace(/\.\d+$/g, '')
    .trim();
}

/**
 * Tier-0 Exact CBDT JSON Schema dot-path resolver.
 * Matches visible editable inputs/selects/mat-selects/mat-radio-groups against
 * exact or suffix `name` / `id` CBDT schema dot-paths (including indexed array paths like `.0.`).
 */
export function resolveBySchemaDotPath(
  scopeRoot: HTMLElement,
  dotPathPatterns: string[],
): HTMLInputElement | null {
  if (!dotPathPatterns || dotPathPatterns.length === 0) return null;

  const candidates = Array.from(
    scopeRoot.querySelectorAll<HTMLInputElement>('input'),
  ).filter(
    (el): el is HTMLInputElement =>
      isEditableVisibleInput(el) && el.type !== 'radio' && el.type !== 'checkbox',
  );

  for (const pattern of dotPathPatterns) {
    const rawPat = pattern.toLowerCase().trim();
    const normPat = normalizeSchemaAttr(pattern);
    if (!rawPat) continue;

    // Pass 1: exact match on name or id
    const exact = candidates.find((el) => {
      const n = (el.getAttribute('name') ?? '').toLowerCase().trim();
      const id = (el.getAttribute('id') ?? '').toLowerCase().trim();
      return n === rawPat || id === rawPat;
    });
    if (exact) return exact;

    // Pass 2: exact dot-path suffix match (normalizing `.0.` / `[0]` indices)
    const suffix = candidates.find((el) => {
      const nRaw = (el.getAttribute('name') ?? '').toLowerCase().trim();
      const idRaw = (el.getAttribute('id') ?? '').toLowerCase().trim();
      const nNorm = normalizeSchemaAttr(nRaw);
      const idNorm = normalizeSchemaAttr(idRaw);
      return (
        (nRaw && (nRaw.endsWith('.' + rawPat) || nRaw.endsWith(rawPat))) ||
        (idRaw && (idRaw.endsWith('.' + rawPat) || idRaw.endsWith(rawPat))) ||
        (nNorm && (nNorm === normPat || nNorm.endsWith('.' + normPat))) ||
        (idNorm && (idNorm === normPat || idNorm.endsWith('.' + normPat)))
      );
    });
    if (suffix) return suffix;
  }

  return null;
}

function isElementReadonlyFormula(el: HTMLInputElement, formCode: ItrFormCode): boolean {
  if (el.readOnly) return true;
  const attrs = [
    el.getAttribute('name') ?? '',
    el.getAttribute('id') ?? '',
    el.getAttribute('formcontrolname') ?? '',
    el.getAttribute('data-itd-field') ?? '',
  ];
  return attrs.some((attr) => attr && isReadonlyFormulaKey(formCode, attr));
}

function resolveTargetInput(
  scopeRoot: HTMLElement,
  tier1Keys: string[],
  tier2Labels: string[],
  schemaDotPaths?: string[],
  formCode?: ItrFormCode,
): { input: HTMLInputElement; tier: 'Tier 0 (Schema)' | 'Tier 1 (Key)' | 'Tier 2 (Label)' } | null {
  const safeDotPaths =
    formCode && schemaDotPaths
      ? schemaDotPaths.filter((p) => !isReadonlyFormulaKey(formCode, p))
      : schemaDotPaths;

  // Tier 0: Exact CBDT JSON Schema dot-path resolver (name / id dot-paths)
  if (safeDotPaths && safeDotPaths.length > 0) {
    const schemaHit = resolveBySchemaDotPath(scopeRoot, safeDotPaths);
    if (schemaHit && (!formCode || !isElementReadonlyFormula(schemaHit, formCode))) {
      return { input: schemaHit, tier: 'Tier 0 (Schema)' };
    }
  }

  // Tier 1: Explicit formcontrolname / data-itd-field / name / id / aria-label dictionary keys
  for (const key of tier1Keys) {
    if (formCode && isReadonlyFormulaKey(formCode, key)) continue;
    const escaped = key.replace(/"/g, '\\"');
    const selectors = [
      `input[formcontrolname="${escaped}"]`,
      `input[data-itd-field="${escaped}"]`,
      `input[name="${escaped}"]`,
      `input[id="${escaped}"]`,
      `input[aria-label*="${escaped}" i]`,
    ];
    for (const sel of selectors) {
      const candidate = scopeRoot.querySelector(sel);
      if (
        isEditableVisibleInput(candidate) &&
        candidate.type !== 'radio' &&
        candidate.type !== 'checkbox' &&
        (!formCode || !isElementReadonlyFormula(candidate, formCode))
      ) {
        return { input: candidate, tier: 'Tier 1 (Key)' };
      }
    }
  }

  // Tier 2: Smallest matching container with strictly 1 visible editable non-readonly input
  const containers = Array.from(
    scopeRoot.querySelectorAll<HTMLElement>(
      'mat-form-field, [data-itd-row], .itd-field-row, tr, .form-group, .row, .card-body, label',
    ),
  );
  for (const labelNeedle of tier2Labels) {
    const normNeedle = normalizeLabel(labelNeedle);
    let bestMatch: { input: HTMLInputElement; score: number } | null = null;
    for (const container of containers) {
      const text = normalizeLabel(container.textContent ?? '');
      if (!text.includes(normNeedle)) continue;
      const inputs = Array.from(container.querySelectorAll('input')).filter(
        (el): el is HTMLInputElement =>
          isEditableVisibleInput(el) &&
          el.type !== 'radio' &&
          el.type !== 'checkbox' &&
          (!formCode || !isElementReadonlyFormula(el, formCode)),
      );
      if (inputs.length === 1) {
        const score = text.length;
        if (!bestMatch || score < bestMatch.score) {
          bestMatch = { input: inputs[0], score };
        }
      }
    }
    if (bestMatch) {
      return { input: bestMatch.input, tier: 'Tier 2 (Label)' };
    }
  }

  return null;
}

export function clearAutofillHighlights(containerRoot: HTMLElement): void {
  const badges = containerRoot.querySelectorAll('[data-tc-autofill-badge="true"]');
  badges.forEach((b) => b.remove());

  const highlighted = containerRoot.querySelectorAll<HTMLElement>('[data-tc-autofill-state]');
  highlighted.forEach((el) => {
    el.removeAttribute('data-tc-autofill-state');
    el.style.outline = '';
    el.style.outlineOffset = '';
    el.style.boxShadow = '';
  });
}

function decorateElement(
  el: HTMLElement,
  mode: 'verified' | 'dry-run' | 'mismatch',
  badgeText: string,
): void {
  el.setAttribute('data-tc-autofill-state', mode);
  if (mode === 'verified') {
    el.style.outline = '2px solid #059669';
    el.style.outlineOffset = '1px';
    el.style.boxShadow = '0 0 0 3px rgba(5, 150, 105, 0.16)';
  } else if (mode === 'dry-run') {
    el.style.outline = '2px dashed #2563eb';
    el.style.outlineOffset = '1px';
    el.style.boxShadow = '0 0 0 3px rgba(37, 99, 235, 0.14)';
  } else {
    el.style.outline = '2px solid #dc2626';
    el.style.outlineOffset = '1px';
  }

  const host = el.closest('[data-itd-row]') ?? el.parentElement;
  if (!host) return;
  const existing = host.querySelector('[data-tc-autofill-badge="true"]');
  if (existing) existing.remove();

  const badge = document.createElement('span');
  badge.setAttribute('data-tc-autofill-badge', 'true');
  badge.textContent = badgeText;
  badge.style.display = 'inline-flex';
  badge.style.alignItems = 'center';
  badge.style.marginLeft = '0';
  badge.style.padding = '2px 7px';
  badge.style.borderRadius = '4px';
  badge.style.fontSize = '10px';
  badge.style.fontWeight = '700';
  badge.style.letterSpacing = '0.06em';
  badge.style.fontFamily = "'Montserrat', sans-serif";
  badge.style.fontVariantNumeric = 'tabular-nums';
  badge.style.whiteSpace = 'nowrap';
  const isPrefillDiff = mode === 'verified' && badgeText.startsWith('UPDATED PREFILL');
  if (isPrefillDiff) {
    badge.style.background = 'rgba(217, 119, 6, 0.14)';
    badge.style.color = '#b45309';
    badge.style.border = '1px solid rgba(217, 119, 6, 0.45)';
  } else if (mode === 'verified') {
    badge.style.background = 'rgba(5, 150, 105, 0.14)';
    badge.style.color = '#059669';
    badge.style.border = '1px solid rgba(5, 150, 105, 0.45)';
  } else if (mode === 'dry-run') {
    badge.style.background = 'rgba(37, 99, 235, 0.12)';
    badge.style.color = '#2563eb';
    badge.style.border = '1px solid rgba(37, 99, 235, 0.4)';
  } else {
    badge.style.background = 'rgba(220, 38, 38, 0.12)';
    badge.style.color = '#dc2626';
    badge.style.border = '1px solid rgba(220, 38, 38, 0.4)';
  }

  const badgeSlot = host.querySelector('[data-itd-badge-slot]') ?? el.parentElement;
  badgeSlot?.appendChild(badge);
}

interface InternalFieldSpec {
  id: string;
  scheduleKey: AutofillScheduleKey;
  itdScheduleKey?: ItdScheduleKey;
  label: string;
  kind: 'radio' | 'number' | 'sec10-exemption' | 'action-reminder';
  value: number | string;
  exemptionCode?: '10(13A)' | '10(5)';
  addGateDomId?: string;
  reminderMessage?: string;
  schemaDotPaths?: string[];
  tier1Keys: string[];
  tier2Labels: string[];
}

function mapItdScheduleKeyToAutofillKey(itdKey: ItdScheduleKey): AutofillScheduleKey {
  switch (itdKey) {
    case 'regime':
      return 'regime';
    case 'salary':
      return 'salary';
    case 'houseProperty':
      return 'houseProperty';
    case 'manufacturing':
    case 'trading':
    case 'profitLoss':
    case 'balanceSheet':
    case 'otherInfo43B':
    case 'businessBP':
    case 'scheduleIF':
      return 'business';
    case 'capitalGains':
    case 'schedule112A':
    case 'scheduleVDA':
      return 'capitalGains';
    case 'otherSources':
    case 'scheduleSPI':
    case 'scheduleSI':
    case 'scheduleEI':
    case 'schedulePTI':
    case 'schedule5A':
    case 'scheduleCYLA':
    case 'scheduleBFLA':
    case 'scheduleCFL':
      return 'otherSources';
    case 'schedule80C':
    case 'schedule80D':
    case 'schedule80G':
    case 'schedule80GGA':
    case 'schedule80GGC':
    case 'deductionsVIA':
      return 'deductionsVIA';
    case 'scheduleFA':
    case 'scheduleFSI':
    case 'scheduleTR':
    case 'scheduleAL':
    case 'dei':
    case 'taxesPaid':
    case 'partB_TTI':
      return 'taxesPaid';
  }
}

function buildFieldSpecsFromPayload(payload: SignedAutofillPayload): InternalFieldSpec[] {
  const formCode = payload.formCode ?? normalizeItrFormCode(payload.itrForm);
  const {
    salary,
    houseProperty,
    business,
    capitalGains,
    otherSources,
    deductionsVIA,
    taxesPaid,
  } = payload.schedules;
  const specs: InternalFieldSpec[] = [];

  // Regime: ITR-2 edits OptOutNewTaxRegime directly; ITR-3 requires Form 10-IEA acknowledgement when opting out with business/F&O income
  if (formCode === 'ITR-3' && payload.optingOutNewRegime === 'Yes' && business?.active) {
    specs.push({
      id: 'regime-form-10iea',
      scheduleKey: 'regime',
      itdScheduleKey: 'regime',
      label: 'Form 10-IEA Acknowledgement (ITR-3 Old Regime Opt-Out)',
      kind: 'action-reminder',
      value: 'Form 10-IEA Required',
      reminderMessage:
        'ITR-3 business/F&O Old Regime opt-out requires filing Form 10-IEA and entering Acknowledgement No. & Date of Filing in Part A-GEN1.',
      tier1Keys: [],
      tier2Labels: [],
    });
  } else if (formCode !== 'ITR-3') {
    specs.push({
      id: 'regime-opt-out',
      scheduleKey: 'regime',
      itdScheduleKey: 'regime',
      label: 'Opting out of New Tax Regime u/s 115BAC(6)',
      kind: 'radio',
      value: payload.optingOutNewRegime,
      schemaDotPaths: [
        'PartA_GEN1.FilingStatus.OptOutNewTaxRegime',
        'FilingStatus.OptOldRegimeCurrAY',
        'OptOutNewTaxRegime',
        '115BAC',
      ],
      tier1Keys: ['optOutNewRegime'],
      tier2Labels: ['opting out of new tax regime', '115bac(6)'],
    });
  }

  // Multi-Employer Salary Loop (ScheduleS.Salaries_add_lbl for index > 0)
  if (salary.active) {
    const empRows = payload.employerRows && payload.employerRows.length > 0 ? payload.employerRows : null;
    if (empRows) {
      for (const emp of empRows) {
        const i = emp.index;
        const gate = i > 0 ? 'ScheduleS.Salaries_add_lbl' : undefined;
        const suffixLabel = empRows.length > 1 ? ` [${emp.label}]` : '';
        if (emp.sec17_1 > 0)
          specs.push({
            id: i === 0 ? 'sal-17-1' : `sal-emp-${i}-17-1`,
            scheduleKey: 'salary',
            itdScheduleKey: 'salary',
            label: `Salary u/s 17(1)${suffixLabel}`,
            kind: 'number',
            value: emp.sec17_1,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleS.Salaries.${i}.Salarys.Salary`,
              `Salaries.${i}.Salary`,
              ...(i === 0
                ? [
                    'ScheduleS.Salaries.Salarys.Salary',
                    'Salaries.Salary',
                    'Sec17_1',
                    'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary',
                    'Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.DtlsSalUsSec171',
                    'DtlsSalUsSec171',
                    'GrossSalary',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['salarySec17_1', 'salary', 'sec17_1'] : [`salarySec17_1_${i}`],
            tier2Labels: i === 0 ? ['17(1)', 'salary as per provisions'] : [],
          });
        if (emp.sec17_2 > 0)
          specs.push({
            id: i === 0 ? 'sal-17-2' : `sal-emp-${i}-17-2`,
            scheduleKey: 'salary',
            itdScheduleKey: 'salary',
            label: `Perquisites u/s 17(2)${suffixLabel}`,
            kind: 'number',
            value: emp.sec17_2,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleS.Salaries.${i}.Salarys.ValueOfPerquisites`,
              `Salaries.${i}.ValueOfPerquisites`,
              ...(i === 0
                ? [
                    'ScheduleS.Salaries.Salarys.ValueOfPerquisites',
                    'Salaries.ValueOfPerquisites',
                    'PerquisitesValue',
                    'Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.PerquisitesValue',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['perquisitesSec17_2', 'perquisites', 'sec17_2'] : [`perquisitesSec17_2_${i}`],
            tier2Labels: i === 0 ? ['17(2)', 'value of perquisites'] : [],
          });
        if (emp.sec17_3 > 0)
          specs.push({
            id: i === 0 ? 'sal-17-3' : `sal-emp-${i}-17-3`,
            scheduleKey: 'salary',
            itdScheduleKey: 'salary',
            label: `Profits in Lieu u/s 17(3)${suffixLabel}`,
            kind: 'number',
            value: emp.sec17_3,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleS.Salaries.${i}.Salarys.ProfitsinLieuOfSalary`,
              `Salaries.${i}.ProfitsInLieuOfSalary`,
              ...(i === 0
                ? [
                    'ScheduleS.Salaries.Salarys.ProfitsinLieuOfSalary',
                    'Salaries.ProfitsInLieuOfSalary',
                    'ProfitsInSalary',
                    'Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfitsInSalary',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['profitsSec17_3', 'profitsInLieu', 'sec17_3'] : [`profitsSec17_3_${i}`],
            tier2Labels: i === 0 ? ['17(3)', 'profits in lieu'] : [],
          });
        if (emp.professionalTax16_iii > 0)
          specs.push({
            id: i === 0 ? 'sal-pt-16-iii' : `sal-emp-${i}-pt-16-iii`,
            scheduleKey: 'salary',
            itdScheduleKey: 'salary',
            label: `Professional Tax u/s 16(iii)${suffixLabel}`,
            kind: 'number',
            value: emp.professionalTax16_iii,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleS.DeductionUs16.${i}.ProfessionalTaxUs16iii`,
              ...(i === 0
                ? [
                    'ScheduleS.DeductionUs16.ProfessionalTaxUs16iii',
                    'ProfessionalTaxUs16iii',
                    'TaxOnEmployment',
                    'Gross_Total_Income.Income_From_Salary.ScheduleEA10_13A.ProfessionalTaxUs16iii',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['profTax16_iii', 'professionalTax', 'sec16_iii'] : [`profTax16_iii_${i}`],
            tier2Labels: i === 0 ? ['16(iii)', 'professional tax'] : [],
          });
      }
    } else {
      if (salary.sec17_1 > 0)
        specs.push({
          id: 'sal-17-1',
          scheduleKey: 'salary',
          itdScheduleKey: 'salary',
          label: 'Salary u/s 17(1)',
          kind: 'number',
          value: salary.sec17_1,
          schemaDotPaths: ['ScheduleS.Salaries.Salarys.Salary', 'Salaries.Salary', 'Sec17_1', 'DtlsSalUsSec171', 'GrossSalary'],
          tier1Keys: ['salarySec17_1', 'salary', 'sec17_1'],
          tier2Labels: ['17(1)', 'salary as per provisions'],
        });
      if (salary.sec17_2 > 0)
        specs.push({
          id: 'sal-17-2',
          scheduleKey: 'salary',
          itdScheduleKey: 'salary',
          label: 'Perquisites u/s 17(2)',
          kind: 'number',
          value: salary.sec17_2,
          schemaDotPaths: ['ScheduleS.Salaries.Salarys.ValueOfPerquisites', 'Salaries.ValueOfPerquisites', 'PerquisitesValue'],
          tier1Keys: ['perquisitesSec17_2', 'perquisites', 'sec17_2'],
          tier2Labels: ['17(2)', 'value of perquisites'],
        });
      if (salary.sec17_3 > 0)
        specs.push({
          id: 'sal-17-3',
          scheduleKey: 'salary',
          itdScheduleKey: 'salary',
          label: 'Profits in Lieu u/s 17(3)',
          kind: 'number',
          value: salary.sec17_3,
          schemaDotPaths: ['ScheduleS.Salaries.Salarys.ProfitsinLieuOfSalary', 'Salaries.ProfitsInLieuOfSalary', 'ProfitsInSalary'],
          tier1Keys: ['profitsSec17_3', 'profitsInLieu', 'sec17_3'],
          tier2Labels: ['17(3)', 'profits in lieu'],
        });
      if (salary.professionalTax16_iii > 0)
        specs.push({
          id: 'sal-pt-16-iii',
          scheduleKey: 'salary',
          itdScheduleKey: 'salary',
          label: 'Professional Tax u/s 16(iii)',
          kind: 'number',
          value: salary.professionalTax16_iii,
          schemaDotPaths: ['ScheduleS.DeductionUs16.ProfessionalTaxUs16iii', 'ProfessionalTaxUs16iii', 'TaxOnEmployment'],
          tier1Keys: ['profTax16_iii', 'professionalTax', 'sec16_iii'],
          tier2Labels: ['16(iii)', 'professional tax'],
        });
    }

    if (salary.hra10_13A > 0)
      specs.push({
        id: 'sal-hra-10-13a',
        scheduleKey: 'salary',
        itdScheduleKey: 'salary',
        label: 'HRA Exemption u/s 10(13A)',
        kind: 'sec10-exemption',
        exemptionCode: '10(13A)',
        addGateDomId: 'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
        value: salary.hra10_13A,
        schemaDotPaths: ['ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalOthAmount', 'AllwncExemptUs10Dtls.0.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'],
        tier1Keys: ['sec10_13A'],
        tier2Labels: ['10(13A)'],
      });
    if (salary.lta10_5 > 0)
      specs.push({
        id: 'sal-lta-10-5',
        scheduleKey: 'salary',
        itdScheduleKey: 'salary',
        label: 'LTA Exemption u/s 10(5)',
        kind: 'sec10-exemption',
        exemptionCode: '10(5)',
        addGateDomId: 'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
        value: salary.lta10_5,
        schemaDotPaths: ['ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalOthAmount', 'AllwncExemptUs10Dtls.1.SalOthAmount', 'SalOthAmount', 'SalNatureDesc'],
        tier1Keys: ['sec10_5'],
        tier2Labels: ['10(5)'],
      });
  }

  // Multi-Property House Property Loop (ITR-2 vs ITR-3 exact 24(b) path)
  if (houseProperty.active) {
    const hp24bPath =
      formCode === 'ITR-3'
        ? 'ScheduleHP.PropertyDetails.Rentdetails.Section24B'
        : 'ScheduleHP.PropertyDetails.Rentdetails.Section24B.Section24BDtls.InterestUs24B';
    const propRows = payload.propertyRows && payload.propertyRows.length > 0 ? payload.propertyRows : null;
    if (propRows) {
      for (const prop of propRows) {
        const i = prop.index;
        const gate = i > 0 ? 'ScheduleHP.PropertyDetails_add_lbl' : undefined;
        const suffixLabel = propRows.length > 1 ? ` [${prop.label}]` : '';
        if (prop.grossRent > 0)
          specs.push({
            id: i === 0 ? 'hp-gross-rent' : `hp-${i}-gross-rent`,
            scheduleKey: 'houseProperty',
            itdScheduleKey: 'houseProperty',
            label: `Annual Value / Gross Rent${suffixLabel}`,
            kind: 'number',
            value: prop.grossRent,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleHP.PropertyDetails.${i}.Rentdetails.AnnualLetableValue`,
              `PropertyDetails.${i}.GrossRentReceived`,
              ...(i === 0
                ? [
                    'ScheduleHP.PropertyDetails.Rentdetails.AnnualLetableValue',
                    'PropertyDetails.0.GrossRentReceived',
                    'GrossRentReceived',
                    'AnnualOfLetableValue',
                    'AnnualLetableValue',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['hpGrossRent', 'grossRentReceived'] : [`hpGrossRent_${i}`],
            tier2Labels: i === 0 ? ['annual value / gross rent', 'gross rent'] : [],
          });
        if (prop.municipalTaxes > 0)
          specs.push({
            id: i === 0 ? 'hp-muni-tax' : `hp-${i}-muni-tax`,
            scheduleKey: 'houseProperty',
            itdScheduleKey: 'houseProperty',
            label: `Municipal Taxes Paid${suffixLabel}`,
            kind: 'number',
            value: prop.municipalTaxes,
            addGateDomId: gate,
            schemaDotPaths: [
              `ScheduleHP.PropertyDetails.${i}.Rentdetails.LocalTaxes`,
              `PropertyDetails.${i}.TaxPaidlocalAuth`,
              ...(i === 0
                ? [
                    'ScheduleHP.PropertyDetails.Rentdetails.LocalTaxes',
                    'PropertyDetails.0.TaxPaidlocalAuth',
                    'TaxPaidlocalAuth',
                    'LocalTaxes',
                  ]
                : []),
            ],
            tier1Keys: i === 0 ? ['hpMunicipalTax', 'taxPaidLocalAuth'] : [`hpMunicipalTax_${i}`],
            tier2Labels: i === 0 ? ['municipal taxes', 'local authorities'] : [],
          });
        if (prop.homeLoanInterest24b > 0)
          specs.push({
            id: i === 0 ? 'hp-24b' : `hp-${i}-24b`,
            scheduleKey: 'houseProperty',
            itdScheduleKey: 'houseProperty',
            label: `24(b) Home Loan Interest${suffixLabel}`,
            kind: 'number',
            value: prop.homeLoanInterest24b,
            addGateDomId: gate,
            schemaDotPaths: [
              hp24bPath,
              ...(formCode === 'ITR-3'
                ? [`ScheduleHP.PropertyDetails.${i}.Rentdetails.Section24B`]
                : [
                    `ScheduleHP.PropertyDetails.${i}.Rentdetails.Section24B.Section24BDtls.InterestUs24B`,
                    ...(i === 0 ? ['PropertyDetails.0.InterestPayable', 'InterestPayable', 'InterestUs24B'] : []),
                  ]),
            ],
            tier1Keys: i === 0 ? ['hpInterest24b', 'interestPayable24b'] : [`hpInterest24b_${i}`],
            tier2Labels: i === 0 ? ['24(b)', 'interest payable on borrowed capital'] : [],
          });
      }
    } else {
      if (houseProperty.grossRent > 0)
        specs.push({
          id: 'hp-gross-rent',
          scheduleKey: 'houseProperty',
          itdScheduleKey: 'houseProperty',
          label: 'Annual Value / Gross Rent',
          kind: 'number',
          value: houseProperty.grossRent,
          schemaDotPaths: ['ScheduleHP.PropertyDetails.Rentdetails.AnnualLetableValue', 'GrossRentReceived', 'AnnualLetableValue'],
          tier1Keys: ['hpGrossRent', 'grossRentReceived'],
          tier2Labels: ['annual value / gross rent', 'gross rent'],
        });
      if (houseProperty.municipalTaxes > 0)
        specs.push({
          id: 'hp-muni-tax',
          scheduleKey: 'houseProperty',
          itdScheduleKey: 'houseProperty',
          label: 'Municipal Taxes Paid',
          kind: 'number',
          value: houseProperty.municipalTaxes,
          schemaDotPaths: ['ScheduleHP.PropertyDetails.Rentdetails.LocalTaxes', 'TaxPaidlocalAuth', 'LocalTaxes'],
          tier1Keys: ['hpMunicipalTax', 'taxPaidLocalAuth'],
          tier2Labels: ['municipal taxes', 'local authorities'],
        });
      if (houseProperty.homeLoanInterest24b > 0)
        specs.push({
          id: 'hp-24b',
          scheduleKey: 'houseProperty',
          itdScheduleKey: 'houseProperty',
          label: '24(b) Home Loan Interest',
          kind: 'number',
          value: houseProperty.homeLoanInterest24b,
          schemaDotPaths: [
            hp24bPath,
            ...(formCode === 'ITR-3' ? [] : ['PropertyDetails.0.InterestPayable', 'InterestPayable', 'InterestUs24B']),
          ],
          tier1Keys: ['hpInterest24b', 'interestPayable24b'],
          tier2Labels: ['24(b)', 'interest payable on borrowed capital'],
        });
    }
  }

  if (business && business.active) {
    if (business.grossReceipts44ADA > 0)
      specs.push({
        id: 'bp-44ada-gross',
        scheduleKey: 'business',
        itdScheduleKey: formCode === 'ITR-3' ? 'profitLoss' : 'businessBP',
        label: 'Gross Receipts u/s 44ADA',
        kind: 'number',
        value: business.grossReceipts44ADA,
        addGateDomId: 'PARTA_PL.NatOfBus44ADA_add_lbl',
        schemaDotPaths: [
          'PARTA_PL.PersumptiveInc44ADA.GrsReceipt',
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsReceipt',
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
          'GrsTrnOverBank44ADA',
          'NatOfBus44ADA.GrsReceipt',
          'PARTA_PL_Gr293.GrsReceipt',
          'GrossReceipts',
        ],
        tier1Keys: ['bpGrossReceipts44ADA', 'grossReceipts44ADA', 'totalGrossReceipts44ADA', 'grsTrnOverBank44ADA'],
        tier2Labels: ['gross receipts u/s 44ada', 'gross receipts 44ada'],
      });
    if (business.deemedProfit44ADA > 0)
      specs.push({
        id: 'bp-44ada-profit',
        scheduleKey: 'business',
        itdScheduleKey: formCode === 'ITR-3' ? 'profitLoss' : 'businessBP',
        label: 'Presumptive Income u/s 44ADA',
        kind: 'number',
        value: business.deemedProfit44ADA,
        addGateDomId: 'PARTA_PL.NatOfBus44ADA_add_lbl',
        schemaDotPaths: [
          'PARTA_PL.PersumptiveInc44ADA.PersumptiveInc44ADA',
          'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
          'TotPersumptiveInc44ADA',
          'NatOfBus44ADA.PresumptiveInc44ADA',
          'PresumptiveInc44ADA',
          'TotPresumptiveInc44ADA',
        ],
        tier1Keys: ['bpDeemedProfit44ADA', 'deemedProfit44ADA', 'presumptiveIncome44ADA'],
        tier2Labels: ['presumptive income u/s 44ada', 'deemed profit 44ada'],
      });
    if (business.digitalTurnover44AD > 0)
      specs.push({
        id: 'bp-44ad-digital',
        scheduleKey: 'business',
        itdScheduleKey: formCode === 'ITR-3' ? 'profitLoss' : 'businessBP',
        label: '6% Digital Turnover u/s 44AD',
        kind: 'number',
        value: business.digitalTurnover44AD,
        addGateDomId: 'PARTA_PL.NatOfBus44AD_add_lbl',
        schemaDotPaths: [
          'PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank',
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank',
          'GrsTrnOverBank',
          'NatOfBus44AD.GrsTrnovrBank',
          'PARTA_PL_Gr269.GrsTrnovrBank',
          'GrsTrnovrBank',
        ],
        tier1Keys: ['bpDigitalTurnover44AD', 'digitalTurnover44AD', 'digitalReceipts44AD'],
        tier2Labels: ['6% digital turnover 44ad', 'digital turnover u/s 44ad'],
      });
    if (business.cashTurnover44AD > 0)
      specs.push({
        id: 'bp-44ad-cash',
        scheduleKey: 'business',
        itdScheduleKey: formCode === 'ITR-3' ? 'profitLoss' : 'businessBP',
        label: '8% Other Turnover u/s 44AD',
        kind: 'number',
        value: business.cashTurnover44AD,
        addGateDomId: 'PARTA_PL.NatOfBus44AD_add_lbl',
        schemaDotPaths: [
          'PARTA_PL.PersumptiveInc44AD.GrsTrnOverAnyOthMode',
          'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverAnyOthMode',
          'GrsTrnOverAnyOthMode',
          'NatOfBus44AD.GrsTrnovrAnyOthMode',
          'PARTA_PL_Gr269.GrsTrnovrAnyOthMode',
          'GrsTrnovrAnyOthMode',
        ],
        tier1Keys: ['bpCashTurnover44AD', 'cashTurnover44AD', 'cashReceipts44AD'],
        tier2Labels: ['8% other turnover 44ad', 'cash turnover u/s 44ad'],
      });
    if (business.fnoNetProfit !== 0)
      specs.push({
        id: 'bp-fno',
        scheduleKey: 'business',
        itdScheduleKey: 'businessBP',
        label: 'F&O / Non-Speculative Profit',
        kind: 'number',
        value: business.fnoNetProfit,
        schemaDotPaths: [
          'ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C',
          'BusinessIncOthThanSpec',
          'BusinessIncOthThanSpec.NetPLBusOthThanSpec',
        ],
        tier1Keys: ['bpFnoNetProfit', 'fnoNetProfit', 'nonSpeculativeProfit'],
        tier2Labels: ['f&o / non-speculative profit', 'non-speculative business'],
      });
    if (business.intradaySpeculativeProfit !== 0)
      specs.push({
        id: 'bp-intraday',
        scheduleKey: 'business',
        itdScheduleKey: 'businessBP',
        label: 'Speculative Activity / Intraday',
        kind: 'number',
        value: business.intradaySpeculativeProfit,
        schemaDotPaths: [
          'ITR3ScheduleBP.SpecBusinessInc.NetPLFrmSpecBus',
          'SpeculativeInc.NetPLFromSpecBus',
          'NetPLFromSpecBus',
          'SpeculativeInc',
          'IntraDay',
          'TurnOverSpecAct',
        ],
        tier1Keys: ['bpIntradayProfit', 'intradaySpeculativeProfit', 'speculativeProfit'],
        tier2Labels: ['speculative activity / intraday', 'speculative business'],
      });
    if (business.regularBooksProfit !== 0)
      specs.push({
        id: 'bp-regular',
        scheduleKey: 'business',
        itdScheduleKey: 'businessBP',
        label: 'Regular Books Net Profit',
        kind: 'number',
        value: business.regularBooksProfit,
        schemaDotPaths: ['ITR3ScheduleBP.BusinessIncOthThanSpec.ProfBfrTaxPL', 'ProfitBeforeTax', 'PresumptiveInc44AD'],
        tier1Keys: ['bpRegularProfit', 'regularBooksProfit', 'profitBeforeTaxBP'],
        tier2Labels: ['regular books net profit', 'profit before tax bp'],
      });
  }

  if (capitalGains.active) {
    if (capitalGains.stcg111A > 0)
      specs.push({
        id: 'cg-111a',
        scheduleKey: 'capitalGains',
        itdScheduleKey: 'capitalGains',
        label: 'STCG u/s 111A (20% Equity)',
        kind: 'number',
        value: capitalGains.stcg111A,
        schemaDotPaths: [
          'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.FullConsideration',
          'ShortTermCapGainFor23.EquityMFonSTT',
          'EquityMFonSTT',
          'SaleOnOtherAssets',
        ],
        tier1Keys: ['cgStcg111A', 'stcg111A'],
        tier2Labels: ['111a', 'short-term equity'],
      });
    if (capitalGains.ltcg112A > 0)
      specs.push({
        id: 'cg-112a',
        scheduleKey: 'capitalGains',
        itdScheduleKey: 'schedule112A',
        label: 'LTCG u/s 112A (12.5% Listed Equity)',
        kind: 'number',
        value: capitalGains.ltcg112A,
        addGateDomId: 'Schedule112A.Schedule112ADtls_add_lbl',
        schemaDotPaths: [
          'Schedule112A.Schedule112ADtls.SalePricePerShareUnit',
          'LTCG112A.TotSaleCnsdrn',
          'LongTermCapGain23.SaleOfEquityShareUs112A',
          'SaleOfEquityShareUs112A',
          'Schedule112ADtls.0.FullValueConsd',
          'Schedule112ADtls',
        ],
        tier1Keys: ['cgLtcg112A', 'ltcg112A'],
        tier2Labels: ['112a', 'long-term equity'],
      });
    if (capitalGains.otherLtcg112 + capitalGains.realEstateLtcg > 0)
      specs.push({
        id: 'cg-112-other',
        scheduleKey: 'capitalGains',
        itdScheduleKey: 'capitalGains',
        label: 'Other LTCG u/s 112 (Property/Gold)',
        kind: 'number',
        value: capitalGains.otherLtcg112 + capitalGains.realEstateLtcg,
        schemaDotPaths: [
          'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.FullValueConsdRecvUnUs50C',
          'LongTermCapGain23.SaleofLandBuildDtls',
          'SaleofLandBuildDtls',
          'Proviso112Applicable',
        ],
        tier1Keys: ['cgOtherLtcg112', 'otherLtcg112'],
        tier2Labels: ['other ltcg u/s 112', 'property / gold ltcg'],
      });
    if (capitalGains.cryptoSaleValue > 0 || capitalGains.cryptoVda > 0)
      specs.push({
        id: 'cg-vda',
        scheduleKey: 'capitalGains',
        itdScheduleKey: 'scheduleVDA',
        label: 'VDA / Crypto u/s 115BBH (30%)',
        kind: 'number',
        value: capitalGains.cryptoVda,
        addGateDomId: 'ScheduleVDA.ScheduleVDADtls_add_lbl',
        schemaDotPaths: [
          'ScheduleVDA.ScheduleVDADtls.ConsiderationReceived',
          'ScheduleVDADtls.0.ConsdRecv',
          'ScheduleVDADtls.ConsdRecv',
          'ScheduleVDADtls',
        ],
        tier1Keys: ['cgCryptoVda', 'vda115BBH'],
        tier2Labels: ['115bbh', 'virtual digital assets'],
      });
  }

  if (otherSources.active) {
    if (otherSources.savingsInterest > 0)
      specs.push({
        id: 'os-savings',
        scheduleKey: 'otherSources',
        label: 'Savings Bank Interest',
        kind: 'number',
        value: otherSources.savingsInterest,
        schemaDotPaths: [
          'IncOthThanOwnRaceHorse.InterestGross.FromSavBank',
          'InterestGross.FromSavBank',
          'SavBankInt',
        ],
        tier1Keys: ['osSavingsInterest', 'savingsBankInterest'],
        tier2Labels: ['savings bank interest', 'saving bank'],
      });
    if (otherSources.depositInterest > 0)
      specs.push({
        id: 'os-deposit',
        scheduleKey: 'otherSources',
        label: 'Deposit Interest (FD / RD / Bond)',
        kind: 'number',
        value: otherSources.depositInterest,
        schemaDotPaths: [
          'IncOthThanOwnRaceHorse.InterestGross.FromTermDeposit',
          'InterestGross.FromTermDeposit',
          'DepositInt',
        ],
        tier1Keys: ['osDepositInterest', 'depositInterest'],
        tier2Labels: ['deposit interest', 'fd / rd'],
      });
    if (otherSources.dividends > 0)
      specs.push({
        id: 'os-dividends',
        scheduleKey: 'otherSources',
        label: 'Dividend Income',
        kind: 'number',
        value: otherSources.dividends,
        schemaDotPaths: [
          'IncOthThanOwnRaceHorse.DividendGross',
          'DividendGross',
          'DividendIncOthThan222e',
        ],
        tier1Keys: ['osDividends', 'dividendIncome'],
        tier2Labels: ['dividend income'],
      });
    if (otherSources.familyPension > 0)
      specs.push({
        id: 'os-family-pension',
        scheduleKey: 'otherSources',
        label: 'Family Pension',
        kind: 'number',
        value: otherSources.familyPension,
        schemaDotPaths: ['IncOthThanOwnRaceHorse.FamilyPension', 'FamilyPension'],
        tier1Keys: ['osFamilyPension', 'familyPension'],
        tier2Labels: ['family pension'],
      });
  }

  if (deductionsVIA.active) {
    if (deductionsVIA.sec80C > 0) {
      if (formCode === 'ITR-3') {
        // ITR-3 locks ScheduleVIA.UsrDeductUndChapVIA.Section80C as read-only; write via Schedule80C
        specs.push({
          id: 'via-80c',
          scheduleKey: 'deductionsVIA',
          itdScheduleKey: 'schedule80C',
          label: 'Sec 80C Investments (Schedule 80C)',
          kind: 'number',
          value: deductionsVIA.sec80C,
          schemaDotPaths: [
            'Schedule80C.Schedule80CDtls.Amount',
            'Schedule80CDtls.Amount',
            'Schedule80CDtls',
          ],
          tier1Keys: ['ded80C', 'sec80C'],
          tier2Labels: ['80c'],
        });
      } else {
        specs.push({
          id: 'via-80c',
          scheduleKey: 'deductionsVIA',
          itdScheduleKey: 'deductionsVIA',
          label: 'Sec 80C Investments',
          kind: 'number',
          value: deductionsVIA.sec80C,
          schemaDotPaths: [
            'Total_Deductions.ScheduleVIA.Sec80C.UsrSection80C',
            'UsrSection80C',
            'UsrDeductUndChapVIA.Section80C',
            'Section80C',
          ],
          tier1Keys: ['ded80C', 'sec80C'],
          tier2Labels: ['80c'],
        });
      }
    }
    if (deductionsVIA.sec80CCD1B > 0)
      specs.push({
        id: 'via-80ccd1b',
        scheduleKey: 'deductionsVIA',
        itdScheduleKey: 'deductionsVIA',
        label: 'Sec 80CCD(1B) Self NPS',
        kind: 'number',
        value: deductionsVIA.sec80CCD1B,
        schemaDotPaths: [
          'Total_Deductions.ScheduleVIA.Sec80CCD1B.UsrSection80CCD1B',
          'UsrSection80CCD1B',
          'UsrDeductUndChapVIA.Section80CCD1B',
          'Section80CCD1B',
          'PRANDtls',
        ],
        tier1Keys: ['ded80CCD1B', 'sec80CCD1B'],
        tier2Labels: ['80ccd(1b)'],
      });
    if (deductionsVIA.sec80CCD2 > 0)
      specs.push({
        id: 'via-80ccd2',
        scheduleKey: 'deductionsVIA',
        itdScheduleKey: 'deductionsVIA',
        label: 'Sec 80CCD(2) Employer NPS',
        kind: 'number',
        value: deductionsVIA.sec80CCD2,
        schemaDotPaths: [
          'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer',
          'UsrSection80CCDEmployer',
          'UsrDeductUndChapVIA.Section80CCD2',
          'Section80CCD2',
          'Section80CCDEmployer',
        ],
        tier1Keys: ['ded80CCD2', 'sec80CCD2'],
        tier2Labels: ['80ccd(2)'],
      });
    if (deductionsVIA.sec80D > 0) {
      if (formCode === 'ITR-3' && payload.deduction80DBuckets) {
        const b = payload.deduction80DBuckets;
        const selfGate = `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.selfBucketKey}.Sch80DInsDtls_add_lbl`;
        const parentsGate = `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.parentsBucketKey}.Sch80DInsDtls_add_lbl`;
        const selfField = b.selfIsSenior ? 'HlthInsPremSlfFamSrCtzn' : 'HlthInsPremSlfFam';
        const parentsField = b.parentsIsSenior ? 'HlthInsPremParentsSrCtzn' : 'HlthInsPremParents';
        if (b.selfAmount + b.selfPreventive > 0) {
          specs.push({
            id: 'via-80d-self',
            scheduleKey: 'deductionsVIA',
            itdScheduleKey: 'schedule80D',
            label: `Sec 80D Health Insurance (Self/Family${b.selfIsSenior ? ' Senior' : ''})`,
            kind: 'number',
            value: b.selfAmount + b.selfPreventive,
            addGateDomId: selfGate,
            schemaDotPaths: [
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.selfBucketKey}.Sch80DInsDtls.HealthInsAmt`,
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.selfBucketKey}.${selfField}`,
              selfField,
            ],
            tier1Keys: ['ded80DSelf', 'ded80D', 'sec80D'],
            tier2Labels: ['80d'],
          });
        }
        if (b.parentsAmount > 0) {
          specs.push({
            id: 'via-80d-parents',
            scheduleKey: 'deductionsVIA',
            itdScheduleKey: 'schedule80D',
            label: `Sec 80D Health Insurance (Parents${b.parentsIsSenior ? ' Senior' : ''})`,
            kind: 'number',
            value: b.parentsAmount,
            addGateDomId: parentsGate,
            schemaDotPaths: [
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.parentsBucketKey}.Sch80DInsDtls.HealthInsAmt`,
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.parentsBucketKey}.${parentsField}`,
              parentsField,
            ],
            tier1Keys: ['ded80DParents', 'sec80DParents'],
            tier2Labels: ['80d parents', 'parents health insurance'],
          });
        }
        if (b.selfAmount + b.selfPreventive === 0 && b.parentsAmount === 0) {
          specs.push({
            id: 'via-80d',
            scheduleKey: 'deductionsVIA',
            itdScheduleKey: 'schedule80D',
            label: 'Sec 80D Health Insurance',
            kind: 'number',
            value: deductionsVIA.sec80D,
            addGateDomId: selfGate,
            schemaDotPaths: [
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.selfBucketKey}.Sch80DInsDtls.HealthInsAmt`,
              `Schedule80D.Sec80DSelfFamSrCtznHealth.${b.selfBucketKey}.${selfField}`,
            ],
            tier1Keys: ['ded80D', 'sec80D'],
            tier2Labels: ['80d'],
          });
        }
      } else {
        specs.push({
          id: 'via-80d',
          scheduleKey: 'deductionsVIA',
          itdScheduleKey: 'deductionsVIA',
          label: 'Sec 80D Health Insurance',
          kind: 'number',
          value: deductionsVIA.sec80D,
          schemaDotPaths: [
            'Total_Deductions.ScheduleVIA.Sec80D.Sec80DSelfFamSrCtznHealth.HlthInsPremSlfFam',
            'HlthInsPremSlfFam',
            'UsrDeductUndChapVIA.Section80D',
            'Section80D',
            'Sec80DSelfFamSrCtznHealth',
          ],
          tier1Keys: ['ded80D', 'sec80D'],
          tier2Labels: ['80d'],
        });
      }
    }
    if (deductionsVIA.sec80E > 0)
      specs.push({
        id: 'via-80e',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80E Education Loan',
        kind: 'number',
        value: deductionsVIA.sec80E,
        schemaDotPaths: [
          'Total_Deductions.ScheduleVIA.Sec80E.UsrSection80E',
          'UsrSection80E',
          'UsrDeductUndChapVIA.Section80E',
          'Section80E',
          'Schedule80EDtls',
        ],
        tier1Keys: ['ded80E', 'sec80E'],
        tier2Labels: ['80e'],
      });
    if (deductionsVIA.sec80TTA > 0)
      specs.push({
        id: 'via-80tta',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80TTA Savings Interest',
        kind: 'number',
        value: deductionsVIA.sec80TTA,
        schemaDotPaths: [
          'Total_Deductions.ScheduleVIA.Sec80TTA.UsrSection80TTA',
          'UsrSection80TTA',
          'UsrDeductUndChapVIA.Section80TTA',
          'Section80TTA',
        ],
        tier1Keys: ['ded80TTA', 'sec80TTA'],
        tier2Labels: ['80tta'],
      });
    if (deductionsVIA.sec80TTB > 0)
      specs.push({
        id: 'via-80ttb',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80TTB Senior Interest',
        kind: 'number',
        value: deductionsVIA.sec80TTB,
        schemaDotPaths: [
          'Total_Deductions.ScheduleVIA.Sec80TTB.UsrSection80TTB',
          'UsrSection80TTB',
          'UsrDeductUndChapVIA.Section80TTB',
          'Section80TTB',
        ],
        tier1Keys: ['ded80TTB', 'sec80TTB'],
        tier2Labels: ['80ttb'],
      });
    if (deductionsVIA.sec80G > 0)
      specs.push({
        id: 'via-80g',
        scheduleKey: 'deductionsVIA',
        label: 'Sec 80G Donations',
        kind: 'number',
        value: deductionsVIA.sec80G,
        schemaDotPaths: ['UsrDeductUndChapVIA.Section80G', 'Section80G'],
        tier1Keys: ['ded80G', 'sec80G'],
        tier2Labels: ['80g'],
      });
  }

  if (taxesPaid.active) {
    if (taxesPaid.tdsSalary > 0)
      specs.push({
        id: 'tp-tds-sal',
        scheduleKey: 'taxesPaid',
        itdScheduleKey: 'taxesPaid',
        label: 'TDS on Salary (Schedule TDS1)',
        kind: 'number',
        value: taxesPaid.tdsSalary,
        addGateDomId: 'ScheduleTDS1.TDSonSalary_add_lbl',
        schemaDotPaths: ['ScheduleTDS1.TDSonSalary.TotalTDSSal', 'TDSonSalary.0.TotalTDSSal', 'TotalTDSSal', 'TDSonSalary'],
        tier1Keys: ['tpTdsSalary', 'tdsSalary'],
        tier2Labels: ['tds on salary', 'schedule tds1'],
      });
    if (taxesPaid.tdsOther > 0)
      specs.push({
        id: 'tp-tds-oth',
        scheduleKey: 'taxesPaid',
        itdScheduleKey: 'taxesPaid',
        label: 'TDS Other Than Salary (TDS2)',
        kind: 'number',
        value: taxesPaid.tdsOther,
        addGateDomId: 'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl',
        schemaDotPaths: ['ScheduleTDS2.TDSOthThanSalaryDtls.TotTDSOnAmtPaid', 'TDSOthThanSalaryDtls.0.AmtClaimed', 'TDSOthThanSalaryDtls'],
        tier1Keys: ['tpTdsOther', 'tdsOther'],
        tier2Labels: ['tds other than salary', 'tds2'],
      });
    if (taxesPaid.advanceAndSelfAssessment > 0)
      specs.push({
        id: 'tp-adv',
        scheduleKey: 'taxesPaid',
        itdScheduleKey: 'taxesPaid',
        label: 'Advance / Self-Assessment Tax',
        kind: 'number',
        value: taxesPaid.advanceAndSelfAssessment,
        addGateDomId: 'ScheduleIT.TaxPayment_add_lbl',
        schemaDotPaths: ['ScheduleIT.TaxPayment.Amt', 'ScheduleIT.TaxPayment.0.Amt', 'TaxPayment.0.Amt', 'ScheduleIT'],
        tier1Keys: ['tpAdvanceTax', 'advanceTaxPaid'],
        tier2Labels: ['advance / self-assessment', 'challan 280'],
      });
  }

  return specs;
}

const UNSAFE_BUTTON_WORDS = /\b(delete|cancel|back|submit|remove|reset|proceed to e-verify)\b/i;

async function ensureScheduleExpanded(
  containerRoot: HTMLElement,
  scheduleKey: string,
): Promise<{ scope: HTMLElement; schedulePresent: boolean }> {
  const section = containerRoot.querySelector<HTMLElement>(
    `[data-itd-schedule="${scheduleKey}"]`,
  );
  if (!section) {
    return { scope: containerRoot, schedulePresent: false };
  }

  const toggleBtn = section.querySelector<HTMLElement>(
    'button[aria-expanded="false"], mat-expansion-panel-header[aria-expanded="false"]',
  );
  if (toggleBtn) {
    toggleBtn.click();
    await sleep(50);
  }

  // Live ITD read-only summary card gate: safely click "Edit" if no editable inputs are mounted yet
  const editableInputs = Array.from(section.querySelectorAll('input')).filter(
    (el): el is HTMLInputElement => isEditableVisibleInput(el) && el.type !== 'radio',
  );
  if (editableInputs.length === 0 && scheduleKey !== 'regime') {
    const editBtn = Array.from(section.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => {
        const txt = normalizeLabel(btn.textContent ?? '');
        if (!txt || UNSAFE_BUTTON_WORDS.test(txt)) return false;
        return txt === 'edit' || txt === 'edit details' || txt === 'add details';
      },
    );
    if (editBtn) {
      editBtn.click();
      await new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          const mounted = Array.from(section.querySelectorAll('input')).some((el) =>
            isEditableVisibleInput(el),
          );
          if (mounted) {
            observer.disconnect();
            resolve();
          }
        });
        observer.observe(section, { childList: true, subtree: true });
        setTimeout(() => {
          observer.disconnect();
          resolve();
        }, 150);
      });
    }
  }

  return { scope: section, schedulePresent: true };
}

async function waitForNewSec10Row(
  scopeRoot: HTMLElement,
  previousCount: number,
): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const check = () => {
      const rows = scopeRoot.querySelectorAll<HTMLElement>('[data-itd-sec10-row]');
      if (rows.length > previousCount) {
        return rows[rows.length - 1];
      }
      return null;
    };
    const immediate = check();
    if (immediate) {
      resolve(immediate);
      return;
    }

    const observer = new MutationObserver(() => {
      const found = check();
      if (found) {
        observer.disconnect();
        resolve(found);
      }
    });
    observer.observe(scopeRoot, { childList: true, subtree: true });

    setTimeout(() => {
      observer.disconnect();
      resolve(check());
    }, 120);
  });
}

/**
 * Executes the sequential 35ms fluid 3-Tier DOM Autofill Engine on either the
 * In-App Mock ITD Portal Sandbox OR live ITD e-Filing schedule panels.
 */
export async function runDomAutofill(
  containerRoot: HTMLElement,
  payload: SignedAutofillPayload,
  options?: {
    dryRun?: boolean;
    stepDelayMs?: number;
    onProgress?: (entry: AutofillEntryResult, done: number, total: number) => void;
  },
): Promise<AutofillRunReport> {
  const dryRun = Boolean(options?.dryRun);
  const stepDelayMs = options?.stepDelayMs ?? 35;
  const formCode: ItrFormCode = payload.formCode ?? normalizeItrFormCode(payload.itrForm);

  clearAutofillHighlights(containerRoot);

  const specs = buildFieldSpecsFromPayload(payload);
  const entries: AutofillEntryResult[] = [];
  const undoSnapshot: UndoSnapshotEntry[] = [];
  let confirmedEmptySchedules = 0;

  for (let idx = 0; idx < specs.length; idx++) {
    const spec = specs[idx];
    const primaryKey = spec.itdScheduleKey ?? spec.scheduleKey;
    let expanded = await ensureScheduleExpanded(containerRoot, primaryKey);
    if (!expanded.schedulePresent && spec.itdScheduleKey && spec.itdScheduleKey !== spec.scheduleKey) {
      expanded = await ensureScheduleExpanded(containerRoot, spec.scheduleKey);
    }
    const { scope, schedulePresent } = expanded;
    const hasNamedSchedules = containerRoot.querySelector('[data-itd-schedule]') !== null;

    if (spec.kind === 'action-reminder') {
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: String(spec.value),
        readbackValue: '',
        status: 'action-required',
        tier: 'Unresolved',
        onActiveScreen: !hasNamedSchedules || schedulePresent,
        message: spec.reminderMessage ?? 'Manual confirmation required on portal.',
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      continue;
    }

    if (spec.kind === 'radio') {
      const targetVal = String(spec.value);
      const shortVal = targetVal.toLowerCase() === 'yes' ? 'y' : 'n';
      const radios = Array.from(
        scope.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      );
      const targetRadio = radios.find((r) => {
        const valLower = r.value.toLowerCase();
        const lblText = normalizeLabel(r.closest('mat-radio-button, label')?.textContent ?? '');
        return (
          valLower === targetVal.toLowerCase() ||
          valLower === shortVal ||
          lblText === targetVal.toLowerCase() ||
          lblText.startsWith(targetVal.toLowerCase() + ' ')
        );
      });
      if (!targetRadio) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetVal,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          onActiveScreen: !hasNamedSchedules || schedulePresent,
          message: 'Regime opt-out radio control not visible on active screen.',
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      if (dryRun) {
        decorateElement(targetRadio, 'dry-run', `PREVIEW: ${targetVal}`);
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetVal,
          readbackValue: isRadioChecked(targetRadio) ? targetVal : 'Unchecked',
          status: 'dry-run-match',
          tier: 'Radio',
          onActiveScreen: true,
          message: `Matched Regime radio "${targetVal}" (Dry-Run — no change applied).`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        await sleep(stepDelayMs);
        continue;
      }

      const prevCheckedRadio = radios.find((r) => isRadioChecked(r));
      if (prevCheckedRadio) {
        undoSnapshot.push({
          element: prevCheckedRadio,
          kind: 'radio',
          previousValue: prevCheckedRadio.value,
          previousChecked: true,
        });
      }

      clickRadioTarget(targetRadio);
      await sleep(60);

      const verified = isRadioChecked(targetRadio);
      decorateElement(
        targetRadio,
        verified ? 'verified' : 'mismatch',
        verified ? `FILLED: ${targetVal}` : 'VERIFY RADIO',
      );
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetVal,
        readbackValue: verified ? targetVal : 'Unchecked',
        status: verified ? 'verified' : 'mismatch',
        tier: 'Radio',
        onActiveScreen: true,
        message: verified
          ? `Verified Regime Opt-Out = ${targetVal}.`
          : 'Radio toggle did not persist after click.',
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    if (spec.kind === 'sec10-exemption' && spec.exemptionCode) {
      const targetStr = String(Math.round(Number(spec.value)));
      const existingRows = Array.from(
        scope.querySelectorAll<HTMLElement>('[data-itd-sec10-row]'),
      );
      let row = existingRows.find((r) => {
        const sel = r.querySelector<HTMLSelectElement>('select');
        if (sel && sel.value === spec.exemptionCode) return true;
        const matSel = r.querySelector<HTMLElement>('mat-select, [role="combobox"]');
        return Boolean(
          matSel &&
            normalizeLabel(matSel.textContent ?? '').includes(normalizeLabel(spec.exemptionCode!)),
        );
      });

      if (!row && !dryRun) {
        const emptyRow = existingRows.find((r) => {
          const sel = r.querySelector<HTMLSelectElement>('select');
          if (sel && (!sel.value || sel.value === '')) return true;
          const matSel = r.querySelector<HTMLElement>('mat-select, [role="combobox"]');
          return Boolean(matSel && !normalizeLabel(matSel.textContent ?? '').includes('10('));
        });
        if (emptyRow) {
          row = emptyRow;
        } else {
          const addBtn = scope.querySelector<HTMLButtonElement>(
            '[data-itd-action="add-sec10"]',
          );
          if (addBtn) {
            addBtn.click();
            row = (await waitForNewSec10Row(scope, existingRows.length)) ?? undefined;
            await sleep(40);
          }
        }
      }

      if (dryRun) {
        const addBtn = scope.querySelector<HTMLElement>('[data-itd-action="add-sec10"]');
        const targetEl = row ?? addBtn;
        if (targetEl) {
          decorateElement(
            targetEl,
            'dry-run',
            `PREVIEW: ${spec.exemptionCode} · ${formatINR(Number(targetStr))}`,
          );
          const entry: AutofillEntryResult = {
            id: spec.id,
            scheduleKey: spec.scheduleKey,
            label: spec.label,
            targetValue: targetStr,
            readbackValue: 'Preview',
            status: 'dry-run-match',
            tier: 'Dropdown+Input',
            onActiveScreen: true,
            message: `Will select ${spec.exemptionCode} and enter ${formatINR(Number(targetStr))}.`,
          };
          entries.push(entry);
          options?.onProgress?.(entry, idx + 1, specs.length);
          await sleep(stepDelayMs);
          continue;
        }
      }

      if (!row) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetStr,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          onActiveScreen: !hasNamedSchedules || schedulePresent,
          message: `Click "+ Add Another" under Sec 10 Exemptions, pick ${spec.exemptionCode}, and enter ${targetStr}.`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      const selectEl = row.querySelector<HTMLSelectElement>('select');
      const matSelectEl = row.querySelector<HTMLElement>('mat-select, [role="combobox"]');
      const amountEl = row.querySelector<HTMLInputElement>('input');
      if ((!selectEl && !matSelectEl) || !amountEl) {
        const entry: AutofillEntryResult = {
          id: spec.id,
          scheduleKey: spec.scheduleKey,
          label: spec.label,
          targetValue: targetStr,
          readbackValue: '',
          status: 'action-required',
          tier: 'Unresolved',
          onActiveScreen: true,
          message: `Sec 10 row missing dropdown or amount box for ${spec.exemptionCode}.`,
        };
        entries.push(entry);
        options?.onProgress?.(entry, idx + 1, specs.length);
        continue;
      }

      if (selectEl) {
        undoSnapshot.push({
          element: selectEl,
          kind: 'select',
          previousValue: selectEl.value,
        });
      }
      undoSnapshot.push({
        element: amountEl,
        kind: 'input',
        previousValue: amountEl.value,
      });

      const selectedOk = selectEl
        ? setReactiveSelectValue(selectEl, spec.exemptionCode)
        : await setMaterialSelectValue(matSelectEl!, spec.exemptionCode);
      await sleep(40);
      setReactiveInputValue(amountEl, targetStr);
      await sleep(60);

      const parsedReadback = parseNormalizedIntegerReadback(amountEl.value);
      const readback = parsedReadback !== null ? String(parsedReadback) : amountEl.value.trim();
      const dropdownMatched = selectEl ? selectEl.value === spec.exemptionCode : selectedOk;
      const verified =
        selectedOk && dropdownMatched && amountEl.value.trim() !== '' && readback === targetStr;
      decorateElement(
        amountEl,
        verified ? 'verified' : 'mismatch',
        verified ? `FILLED: ${formatINR(Number(targetStr))}` : 'VERIFY ROW',
      );
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: readback,
        status: verified ? 'verified' : 'mismatch',
        tier: 'Dropdown+Input',
        onActiveScreen: true,
        message: verified
          ? `Selected ${spec.exemptionCode} & verified ${formatINR(Number(targetStr))}.`
          : `Expected ${spec.exemptionCode} = ${targetStr}, readback "${readback}".`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    // Standard Numeric Field — 4-Tier Deterministic Resolver with read-only formula guard & _add_lbl gate retry
    const targetStr = String(Math.round(Number(spec.value)));
    let resolved = resolveTargetInput(
      scope,
      spec.tier1Keys,
      spec.tier2Labels,
      spec.schemaDotPaths,
      formCode,
    );
    if (!resolved && spec.addGateDomId && !dryRun) {
      const gateIdEsc = spec.addGateDomId.replace(/"/g, '\\"');
      const gateBtn =
        document.getElementById(spec.addGateDomId) ??
        scope.querySelector<HTMLElement>(`[data-itd-gate="${gateIdEsc}"]`) ??
        containerRoot.querySelector<HTMLElement>(`[data-itd-gate="${gateIdEsc}"]`);
      if (gateBtn) {
        gateBtn.click();
        await sleep(60);
        resolved = resolveTargetInput(
          scope,
          spec.tier1Keys,
          spec.tier2Labels,
          spec.schemaDotPaths,
          formCode,
        );
      }
    }
    if (!resolved || isElementReadonlyFormula(resolved.input, formCode)) {
      const onScreen = !hasNamedSchedules || schedulePresent;
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: '',
        status: 'action-required',
        tier: 'Unresolved',
        onActiveScreen: onScreen,
        message: onScreen
          ? `Open matching ITD schedule or fill ${formatINR(Number(targetStr))} manually.`
          : `Queued for another ITD schedule screen (${formatINR(Number(targetStr))}).`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      continue;
    }

    if (dryRun) {
      decorateElement(resolved.input, 'dry-run', `PREVIEW: ${formatINR(Number(targetStr))}`);
      const entry: AutofillEntryResult = {
        id: spec.id,
        scheduleKey: spec.scheduleKey,
        label: spec.label,
        targetValue: targetStr,
        readbackValue: resolved.input.value || '0',
        status: 'dry-run-match',
        tier: resolved.tier,
        onActiveScreen: true,
        message: `Matched via ${resolved.tier} (Dry-Run).`,
      };
      entries.push(entry);
      options?.onProgress?.(entry, idx + 1, specs.length);
      await sleep(stepDelayMs);
      continue;
    }

    const previousRaw = resolved.input.value;
    const previousNum = parseNormalizedIntegerReadback(previousRaw);
    const hadDifferentPrefill =
      previousNum !== null && previousNum !== 0 && String(previousNum) !== targetStr;

    undoSnapshot.push({
      element: resolved.input,
      kind: 'input',
      previousValue: previousRaw,
    });

    setReactiveInputValue(resolved.input, targetStr);
    await sleep(60);

    const parsedReadback = parseNormalizedIntegerReadback(resolved.input.value);
    const readback = parsedReadback !== null ? String(parsedReadback) : resolved.input.value.trim();
    const verified = resolved.input.value.trim() !== '' && readback === targetStr;
    const badgeLabel = !verified
      ? 'MISMATCH'
      : hadDifferentPrefill
        ? `UPDATED PREFILL: ${formatINR(previousNum!)} -> ${formatINR(Number(targetStr))}`
        : `FILLED: ${formatINR(Number(targetStr))}`;
    decorateElement(
      resolved.input,
      verified ? 'verified' : 'mismatch',
      badgeLabel,
    );
    const entry: AutofillEntryResult = {
      id: spec.id,
      scheduleKey: spec.scheduleKey,
      label: spec.label,
      targetValue: targetStr,
      readbackValue: readback,
      status: verified ? 'verified' : 'mismatch',
      tier: resolved.tier,
      onActiveScreen: true,
      prefillUpdated: verified && hadDifferentPrefill,
      previousPrefillValue: hadDifferentPrefill ? String(previousNum!) : undefined,
      message: !verified
        ? `Readback "${readback}" did not match target "${targetStr}".`
        : hadDifferentPrefill
          ? `UPDATED PREFILL: ${formatINR(previousNum!)} -> ${formatINR(Number(targetStr))} via ${resolved.tier}.`
          : `Verified readback ${formatINR(Number(targetStr))} via ${resolved.tier}.`,
    };
    entries.push(entry);
    options?.onProgress?.(entry, idx + 1, specs.length);
    await sleep(stepDelayMs);
  }

  // Empty-Schedule Parse, Zero-Initialize & Confirm Pass
  // Ensures zero-entry schedules flip from Pending to Confirmed instead of being skipped
  const directives =
    payload.scheduleDirectives ??
    getSchemaForForm(formCode).map((s) => ({
      scheduleKey: s.scheduleKey,
      itdScheduleName: s.itdScheduleName,
      angularRoute: s.angularRoute,
      mode: 'active-empty' as ScheduleDirectiveMode,
      confirmRequired: s.allowEmptyConfirm,
      addGateDomIds: s.addGateDomIds,
    }));

  for (const dir of directives) {
    if (dir.mode !== 'active-empty') continue;
    const section = containerRoot.querySelector<HTMLElement>(
      `[data-itd-schedule="${dir.scheduleKey}"]`,
    );
    if (!section) continue;

    await ensureScheduleExpanded(containerRoot, dir.scheduleKey);
    const schemaEntry = getScheduleEntry(formCode, dir.scheduleKey);
    const displayName = schemaEntry?.itdScheduleName ?? dir.itdScheduleName;

    const editableInputs = Array.from(section.querySelectorAll<HTMLInputElement>('input')).filter(
      (el) =>
        isEditableVisibleInput(el) &&
        el.type !== 'radio' &&
        el.type !== 'checkbox' &&
        !isElementReadonlyFormula(el, formCode),
    );

    let zeroFilledCount = 0;
    for (const input of editableInputs) {
      if (input.value.trim() !== '') continue;
      if (!dryRun) {
        undoSnapshot.push({
          element: input,
          kind: 'input',
          previousValue: input.value,
        });
        setReactiveInputValue(input, '0');
        decorateElement(input, 'verified', 'FILLED: ₹0');
      } else {
        decorateElement(input, 'dry-run', 'PREVIEW: ₹0');
      }
      zeroFilledCount++;
    }

    const confirmBtn =
      section.querySelector<HTMLButtonElement>('[data-itd-action="confirm-schedule"]') ??
      Array.from(section.querySelectorAll<HTMLButtonElement>('button')).find((btn) => {
        const txt = normalizeLabel(btn.textContent ?? '');
        if (!txt || UNSAFE_BUTTON_WORDS.test(txt)) return false;
        return /confirm|save/i.test(txt);
      });

    if (!dryRun && confirmBtn) {
      confirmBtn.click();
      confirmedEmptySchedules++;
      await sleep(40);
    }

    const emptyEntry: AutofillEntryResult = {
      id: `empty-confirm-${dir.scheduleKey}`,
      scheduleKey: mapItdScheduleKeyToAutofillKey(dir.scheduleKey),
      label: `${displayName} (Empty Schedule Parsed & Confirmed)`,
      targetValue: '0',
      readbackValue: dryRun ? 'Preview Confirm' : confirmBtn ? 'Confirmed' : 'Zero-Verified',
      status: dryRun ? 'dry-run-match' : 'verified',
      tier: 'Tier 0 (Schema)',
      onActiveScreen: true,
      message: dryRun
        ? `Will zero-initialize ${zeroFilledCount} blank input(s) and confirm ${displayName}.`
        : `Zero-initialized ${zeroFilledCount} blank input(s) and ${confirmBtn ? 'clicked Confirm/Save' : 'verified ₹0 state'} on ${displayName}.`,
    };
    entries.push(emptyEntry);
    options?.onProgress?.(emptyEntry, entries.length, entries.length);
  }

  const verifiedCount = entries.filter(
    (e) => e.status === 'verified' || e.status === 'dry-run-match',
  ).length;
  const queuedOtherScreens = entries.filter(
    (e) => e.status === 'action-required' && e.onActiveScreen === false,
  ).length;
  const errorCount = entries.filter((e) => e.status === 'mismatch').length;
  const actionRequired = entries.filter(
    (e) => (e.status === 'action-required' && e.onActiveScreen !== false) || e.status === 'mismatch',
  );

  return {
    mode: dryRun ? 'dry-run' : 'live',
    verifiedCount,
    verifiedOnScreen: verifiedCount,
    queuedOtherScreens,
    confirmedEmptySchedules,
    totalTargetCount: entries.length,
    errorCount,
    actionRequiredCount: actionRequired.length,
    entries,
    actionRequired,
    undoSnapshot,
  };
}

export function undoDomAutofill(
  containerRoot: HTMLElement,
  snapshot: UndoSnapshotEntry[],
): void {
  for (let i = snapshot.length - 1; i >= 0; i--) {
    const item = snapshot[i];
    if (!item.element.isConnected) continue;
    if (item.kind === 'input') {
      setReactiveInputValue(item.element as HTMLInputElement, item.previousValue);
    } else if (item.kind === 'select') {
      setReactiveSelectValue(item.element as HTMLSelectElement, item.previousValue);
    } else if (item.kind === 'radio' && item.previousChecked) {
      (item.element as HTMLInputElement).click();
    }
  }
  clearAutofillHighlights(containerRoot);
}
