// ============================================================================
// ITD AY 2026-27 SCHEMA & SELF-LEARNING REGISTRY (ITR-1, ITR-2, ITR-3, ITR-4)
// Backward-compatible with existing UI imports + verified live portal mappings
// ============================================================================

export type ItrFormType = 'ITR1' | 'ITR2' | 'ITR3' | 'ITR4';

export type ControlKind =
  | 'text'
  | 'number'
  | 'select'
  | 'radio'
  | 'checkbox'
  | 'date'
  | 'readonly';

// --- Preserved Legacy Interfaces for Zero-Breakage UI Compilation ---
export interface ItdFieldEntry {
  id: string;
  name?: string;
  label: string;
  scheduleKey: string;
  kind: ControlKind;
  formulaOnly?: boolean;
  arrayBasePath?: string;
  subformGateId?: string;
  subformSaveId?: string;
  labelHints?: string[];
}

export interface ItdScheduleSpec {
  canonicalToken: string;
  displayLabel: string;
  summaryPrefixes: string[];
  compatibleChildTokens: string[];
  saveButtonId?: string;
}

// ----------------------------------------------------------------------------
// 1. PARENT <-> CHILD SCHEDULE TOKEN COMPATIBILITY MAP
// Fixes `rejected_schedule_mismatch` across ITR-1, ITR-2, ITR-3, and ITR-4
// ----------------------------------------------------------------------------
export const ITD_SCHEDULE_SPECS: Record<string, ItdScheduleSpec> = {
  personalinformation: {
    canonicalToken: 'personalinformation',
    displayLabel: 'Personal Information',
    summaryPrefixes: ['P Info', 'Personal Information', 'Part A'],
    compatibleChildTokens: ['personalinformation', 'contact', 'bankdetails', 'filingstatus'],
    saveButtonId: 'Personal_Information_save',
  },
  grosstotalincome: {
    canonicalToken: 'grosstotalincome',
    displayLabel: 'Gross Total Income',
    summaryPrefixes: ['GTI', 'Gross Total Income'],
    compatibleChildTokens: [
      'grosstotalincome',
      's',
      'salary',
      'incomefromsalary',
      'hp',
      'schedulehp',
      'incomefromhp',
      'os',
      'scheduleos',
      'incomefromos',
      'exemptincome',
      'ei',
      'ltcg112a',
      'cg',
      'schedulecg',
      'bp',
      'schedulebp',
      'incomefrombp',
      'p44adobject',
      'p44adaobject',
      'p44aeobject',
      'natofbus44ad',
      'natofbus44ada',
      'natofbus44ae',
      'goodsdtlsus44ae',
      'vda',
      'schedulevda',
      'si',
      'schedulesi',
    ],
    saveButtonId: 'Gross_Total_Income_save',
  },
  disclosureexemptincome: {
    canonicalToken: 'disclosureexemptincome',
    displayLabel: 'Disclosure Exempt Income',
    summaryPrefixes: ['DEI', 'Disclosure Exempt Income', 'Disclosure & Exempt Income'],
    compatibleChildTokens: [
      'disclosureexemptincome',
      'dei',
      'financlpartclrofbusiness',
      'turnovergrsrcptforgstin',
      'exemptus10dtls',
      'exemptincome',
    ],
    saveButtonId: 'Disclosure_Exempt_Income_save',
  },
  totaldeductions: {
    canonicalToken: 'totaldeductions',
    displayLabel: 'Total Deductions',
    summaryPrefixes: ['Tot Deduct', 'Total Deductions', 'VI-A', 'Schedule VI-A'],
    compatibleChildTokens: [
      'totaldeductions',
      'via',
      'schedulevia',
      'sec80ccd2',
      'sec80c',
      'sec80d',
      'sec80tta',
      'sec80ttb',
      'sec80g',
      'sec80gg',
    ],
    saveButtonId: 'Total_Deductions_save',
  },
  taxpaid: {
    canonicalToken: 'taxpaid',
    displayLabel: 'Tax Paid',
    summaryPrefixes: ['TP', 'TDS', 'Tax Paid', 'Taxes Paid'],
    compatibleChildTokens: [
      'taxpaid',
      'tds1',
      'tds2',
      'tds3',
      'tds',
      'tdsonsalaries',
      'tdsonoththansals',
      'tdsonoththansaldtls',
      'scheduletds3dtls',
      'tcs',
      'scheduletcs',
      'it',
      'scheduleit',
      'taxpayments',
    ],
    saveButtonId: 'Tax_Paid_save',
  },
  totaltaxliability: {
    canonicalToken: 'totaltaxliability',
    displayLabel: 'Total Tax Liability',
    summaryPrefixes: ['Tax Liab', 'Total Tax Liability', 'Part B - TTI', 'Part B-TTI'],
    compatibleChildTokens: ['totaltaxliability', 'tti', 'partbtti', 'computationoftax', 'section89'],
    saveButtonId: 'Total_Tax_Liability_save',
  },
};

export function normalizeScheduleToken(raw: string): string {
  const cleaned = (raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleaned) return '';
  if (cleaned === 'schedules' || cleaned.includes('incomefromsalary') || cleaned === 'salary') return 's';
  if (cleaned.includes('incomefromhp') || cleaned === 'schedulehp' || cleaned === 'houseproperty') return 'hp';
  if (cleaned.includes('incomefromos') || cleaned === 'scheduleos' || cleaned === 'othersources') return 'os';
  if (cleaned === 'dei' || cleaned.includes('disclosureexemptincome')) return 'disclosureexemptincome';
  if (cleaned.includes('exemptinc')) return 'exemptincome';
  if (cleaned.includes('ltcg112a')) return 'ltcg112a';
  if (cleaned.includes('schedulevia') || cleaned.includes('80ccd')) return 'via';
  if (cleaned === 'tds' || cleaned.includes('tds') || cleaned.includes('tcs') || cleaned.includes('taxpayment')) return 'taxpaid';
  return cleaned;
}

export function areScheduleTokensCompatible(entryTokenRaw: string, domOrRouteTokenRaw: string): boolean {
  const a = normalizeScheduleToken(entryTokenRaw);
  const b = normalizeScheduleToken(domOrRouteTokenRaw);
  if (!a || !b) return true;
  if (a === b) return true;

  for (const spec of Object.values(ITD_SCHEDULE_SPECS)) {
    const group = new Set([spec.canonicalToken, ...spec.compatibleChildTokens]);
    if (group.has(a) && group.has(b)) return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// 2. LIVE-VERIFIED PORTAL OPTION ALIASES (eportal.incometax.gov.in AY 2026-27)
// ----------------------------------------------------------------------------
export const ITD_PORTAL_OPTION_ALIASES: Record<string, string[]> = {
  private: ['Others'],
  'private sector': ['Others'],
  salaried: ['Others', 'Central Government', 'State Government', 'Public Sector Undertaking'],
  'savings interest': ['Interest from Saving Bank Account'],
  'saving bank interest': ['Interest from Saving Bank Account'],
  'fd interest': ['Interest from Deposit(Bank/Post Office/Cooperative Society)'],
  'fixed deposit interest': ['Interest from Deposit(Bank/Post Office/Cooperative Society)'],
  '10(10d)': ['Sums received from policies/contributions such as LIC/NPS/PF/Sukanya Samriddhi Yojana'],
  'lic maturity': ['Sums received from policies/contributions such as LIC/NPS/PF/Sukanya Samriddhi Yojana'],
  'let out': ['Let Out'],
  'self occupied': ['Self Occupied'],
  'deemed let out': ['Deemed Let Out'],
};

export function resolvePortalOptionCandidates(rawValue: string): string[] {
  const trimmed = (rawValue || '').trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const aliases = ITD_PORTAL_OPTION_ALIASES[lower] || [];
  return Array.from(new Set([...aliases, trimmed]));
}

// ----------------------------------------------------------------------------
// 3. UNIFIED SCHEMA REGISTRY (PRESERVING ALL LEGACY EXPORTS)
// ----------------------------------------------------------------------------
export const ITD_SCHEMA_REGISTRY: Record<string, ItdFieldEntry> = {
  'Personal_Information.EmployerCategory_select': {
    id: 'Personal_Information.EmployerCategory_select',
    name: 'EmployerCategory',
    label: 'Nature of Employment',
    scheduleKey: 'personalinformation',
    kind: 'select',
    labelHints: ['Nature of Employment'],
  },
  'Personal_Information.FilingStatus.ReceiptDate.ReceiptNo': {
    id: 'Personal_Information.FilingStatus.ReceiptDate.ReceiptNo',
    name: 'ReceiptNo',
    label: 'Receipt Number',
    scheduleKey: 'personalinformation',
    kind: 'text',
    labelHints: ['Receipt No', 'Acknowledgement'],
  },
  'Personal_Information.FilingStatus.ReceiptDate.OrigRetFiledDate_input': {
    id: 'Personal_Information.FilingStatus.ReceiptDate.OrigRetFiledDate_input',
    name: 'OrigRetFiledDate',
    label: 'Date of Filing of Original Return',
    scheduleKey: 'personalinformation',
    kind: 'date',
    labelHints: ['Date of filing of original return'],
  },
  'Personal_Information.Bank_Details.BankAccountDtls.AddtnlBankDetails.0.UseForRefund': {
    id: 'Personal_Information.Bank_Details.BankAccountDtls.AddtnlBankDetails.0.UseForRefund',
    name: 'UseForRefund',
    label: 'Select for Refund',
    scheduleKey: 'personalinformation',
    kind: 'checkbox',
    labelHints: ['Select for Refund'],
  },
  'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary': {
    id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary',
    name: 'Salary',
    label: 'Salary as per section 17(1)',
    scheduleKey: 'grosstotalincome',
    subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
    subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
    kind: 'number',
    labelHints: ['Salary as per section 17(1)'],
  },
  'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue': {
    id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue',
    name: 'PerquisitesValue',
    label: 'Value of perquisites as per section 17(2)',
    scheduleKey: 'grosstotalincome',
    subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
    subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
    kind: 'number',
    labelHints: ['Value of perquisites as per section 17(2)'],
  },
  'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary': {
    id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary',
    name: 'ProfitsInSalary',
    label: 'Profits in lieu of salary as per section 17(3)',
    scheduleKey: 'grosstotalincome',
    subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
    subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
    kind: 'number',
    labelHints: ['Profits in lieu of salary as per section 17(3)'],
  },
  'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.GrossSalary': {
    id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.GrossSalary',
    name: 'GrossSalary',
    label: 'Gross Salary',
    scheduleKey: 'grosstotalincome',
    kind: 'readonly',
    formulaOnly: true,
    labelHints: ['Gross Salary'],
  },
  'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.DeductionUs16ia': {
    id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.DeductionUs16ia',
name: 'DeductionUs16ia',
label: 'Standard deduction under section 16(ia)',
scheduleKey: 'grosstotalincome',
kind: 'readonly',
formulaOnly: true,
labelHints: ['Standard deduction under section 16(ia)'],
},
'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn': {
id: 'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn',
name: 'TotSaleCnsdrn',
label: 'Total Sale Consideration u/s 112A',
scheduleKey: 'grosstotalincome',
kind: 'number',
labelHints: ['Total Sale Consideration'],
},
'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn': {
id: 'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn',
name: 'TotCstAcqisn',
label: 'Total Cost of Acquisition u/s 112A',
scheduleKey: 'grosstotalincome',
kind: 'number',
labelHints: ['Total Cost of Acquisition'],
},
'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer': {
id: 'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer',
name: 'UsrSection80CCDEmployer',
label: '80CCD(2) Employer Contribution',
scheduleKey: 'totaldeductions',
subformGateId: 'Total_Deductions.ScheduleVIA.Sec80CCD2_edit',
subformSaveId: 'Total_Deductions.ScheduleVIA.Sec80CCD2_save',
kind: 'number',
labelHints: ['80CCD(2)', 'Employer'],
},
'Total_Tax_Liability.Computatin_of_Tax.Section89': {
id: 'Total_Tax_Liability.Computatin_of_Tax.Section89',
name: 'Section89',
label: 'Relief under section 89',
scheduleKey: 'totaltaxliability',
kind: 'number',
labelHints: ['Relief under section 89'],
},
};
export const ITD_CONTROL_GROUPS: Record<string, string[]> = {
personalinformation: [
'Personal_Information.EmployerCategory_select',
'Personal_Information.FilingStatus.ReceiptDate.ReceiptNo',
'Personal_Information.FilingStatus.ReceiptDate.OrigRetFiledDate_input',
'Personal_Information.Bank_Details.BankAccountDtls.AddtnlBankDetails.0.UseForRefund',
],
grosstotalincome: [
'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary',
'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue',
'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary',
'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn',
'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn',
],
totaldeductions: ['Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer'],
totaltaxliability: ['Total_Tax_Liability.Computatin_of_Tax.Section89'],
};
export function lookupItdControlById(id: string): ItdFieldEntry | undefined {
return ITD_SCHEMA_REGISTRY[id];
}
export function lookupItdControlByName(name: string): ItdFieldEntry | undefined {
const lower = (name || '').toLowerCase();
return Object.values(ITD_SCHEMA_REGISTRY).find(
(entry) => (entry.name || '').toLowerCase() === lower || entry.id.toLowerCase().endsWith('.' + lower)
);
}
const LEARNED_FORMULA_IDS = new Set<string>();

export function isFormulaOnlyControl(domId: string): boolean {
  if (domId && LEARNED_FORMULA_IDS.has(domId)) return true;
  const entry = ITD_SCHEMA_REGISTRY[domId];
  if (entry?.formulaOnly) return true;
  const lower = (domId || '').toLowerCase();
  return (
    lower.endsWith('.grosssalary') ||
    lower.endsWith('.net_salary') ||
    lower.endsWith('.deductionus16ia') ||
    lower.endsWith('.incomefromsal') ||
    lower.endsWith('.totalincome') ||
    lower.endsWith('.grosstotalincome') ||
    lower.endsWith('.totaltaxpayable')
  );
}

// ----------------------------------------------------------------------------
// 4. ZERO-TOUCH SELF-LEARNING SCHEMA STORE & PII-SAFE OVERLAY (v5.3.0)
// ----------------------------------------------------------------------------
export const LEARNED_SCHEMA_STORAGE_KEY = 'taxcalc_learned_schema_v5';
export const LEARNED_SCHEMA_VERSION = '5.3.0' as const;

export interface LearnedFieldRule {
  domId: string;
  labelHint?: string;
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedOptionRule {
  optionLabel: string;
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedGateRule {
  workingGateId: string;
  openMode: 'DIRECT' | 'LIST_SUBPAGE';
  hits: number;
  failures?: number;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface LearnedSchemaStoreV5 {
  version: '5.3.0';
  updatedAt: string;
  fields: Record<string, LearnedFieldRule>;
  options: Record<string, LearnedOptionRule>;
  gates: Record<string, LearnedGateRule>;
  formulaDomIds: string[];
}

export function createEmptyLearnedSchemaStore(): LearnedSchemaStoreV5 {
  return {
    version: LEARNED_SCHEMA_VERSION,
    updatedAt: new Date(0).toISOString(),
    fields: {},
    options: {},
    gates: {},
    formulaDomIds: [],
  };
}

const PAN_RE = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/i;
const TAN_RE = /\b[A-Z]{4}[0-9]{5}[A-Z]\b/i;
const LONG_DIGITS_RE = /\b\d{10,16}\b/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_LEARNED_RULES_PER_BUCKET = 1000;

export function isSafeStructuralToken(str: string): boolean {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!trimmed || trimmed.length > 180) return false;
  if (FORBIDDEN_KEYS.has(trimmed)) return false;
  if (trimmed.includes('@')) return false;
  if (PAN_RE.test(trimmed)) return false;
  if (TAN_RE.test(trimmed)) return false;
  if (LONG_DIGITS_RE.test(trimmed)) return false;
  return true;
}

function toSafeHits(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(1_000_000, Math.floor(n));
}

function toSafeFailures(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(1_000_000, Math.floor(n));
}

function toSafeTimestamp(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.length >= 10 && raw.length <= 40) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

/**
 * Exponential time-decayed confidence score with 60-day half-life constant
 * and explicit failure penalty (-1.5 per failed outcome).
 */
export function computeEffectiveConfidence(
  rule: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string },
  nowMs = Date.now(),
): number {
  const refRaw = rule.lastSuccessAt || rule.updatedAt || new Date(nowMs).toISOString();
  const refTs = Date.parse(refRaw);
  const daysSinceSuccess = Math.max(
    0,
    (nowMs - (Number.isFinite(refTs) ? refTs : nowMs)) / 86400000,
  );
  const rawScore = rule.hits * Math.exp(-daysSinceSuccess / 60) - (rule.failures || 0) * 1.5;
  return Math.max(0, Number(rawScore.toFixed(3)));
}

export function isExtensionRuleActive(
  rule: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string } | undefined,
  nowMs = Date.now(),
): boolean {
  if (!rule) return false;
  if ((rule.failures || 0) >= 3) return false;
  return computeEffectiveConfidence(rule, nowMs) >= 0.75;
}

export function sanitizeLearnedSchemaStore(raw: unknown): LearnedSchemaStoreV5 {
  const clean = createEmptyLearnedSchemaStore();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return clean;
  const input = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  clean.updatedAt = toSafeTimestamp(input.updatedAt, clean.updatedAt);

  if (input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields)) {
    let count = 0;
    for (const [k, v] of Object.entries(input.fields as Record<string, unknown>)) {
      if (count >= MAX_LEARNED_RULES_PER_BUCKET) break;
      if (!isSafeStructuralToken(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rule = v as Record<string, unknown>;
      const domId = typeof rule.domId === 'string' ? rule.domId.trim() : '';
      if (!isSafeStructuralToken(domId)) continue;
      const labelHintRaw = typeof rule.labelHint === 'string' ? rule.labelHint.trim() : '';
      const updatedAt = toSafeTimestamp(rule.updatedAt, nowIso);
      const entry: LearnedFieldRule = {
        domId,
        hits: toSafeHits(rule.hits),
        failures: toSafeFailures(rule.failures),
        updatedAt,
        lastSuccessAt: toSafeTimestamp(rule.lastSuccessAt, updatedAt),
      };
      if (labelHintRaw && isSafeStructuralToken(labelHintRaw)) {
        entry.labelHint = labelHintRaw;
      }
      clean.fields[k.trim()] = entry;
      count++;
    }
  }

  if (input.options && typeof input.options === 'object' && !Array.isArray(input.options)) {
    let count = 0;
    for (const [k, v] of Object.entries(input.options as Record<string, unknown>)) {
      if (count >= MAX_LEARNED_RULES_PER_BUCKET) break;
      if (!isSafeStructuralToken(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rule = v as Record<string, unknown>;
      const optionLabel = typeof rule.optionLabel === 'string' ? rule.optionLabel.trim() : '';
      if (!isSafeStructuralToken(optionLabel)) continue;
      const updatedAt = toSafeTimestamp(rule.updatedAt, nowIso);
      clean.options[k.trim()] = {
        optionLabel,
        hits: toSafeHits(rule.hits),
        failures: toSafeFailures(rule.failures),
        updatedAt,
        lastSuccessAt: toSafeTimestamp(rule.lastSuccessAt, updatedAt),
      };
      count++;
    }
  }

  if (input.gates && typeof input.gates === 'object' && !Array.isArray(input.gates)) {
    let count = 0;
    for (const [k, v] of Object.entries(input.gates as Record<string, unknown>)) {
      if (count >= MAX_LEARNED_RULES_PER_BUCKET) break;
      if (!isSafeStructuralToken(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rule = v as Record<string, unknown>;
      const workingGateId = typeof rule.workingGateId === 'string' ? rule.workingGateId.trim() : '';
      if (!isSafeStructuralToken(workingGateId)) continue;
      const openMode = rule.openMode === 'LIST_SUBPAGE' ? 'LIST_SUBPAGE' : 'DIRECT';
      const updatedAt = toSafeTimestamp(rule.updatedAt, nowIso);
      clean.gates[k.trim()] = {
        workingGateId,
        openMode,
        hits: toSafeHits(rule.hits),
        failures: toSafeFailures(rule.failures),
        updatedAt,
        lastSuccessAt: toSafeTimestamp(rule.lastSuccessAt, updatedAt),
      };
      count++;
    }
  }

  if (Array.isArray(input.formulaDomIds)) {
    const seen = new Set<string>();
    for (const item of input.formulaDomIds) {
      if (seen.size >= MAX_LEARNED_RULES_PER_BUCKET) break;
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!isSafeStructuralToken(id) || seen.has(id)) continue;
      seen.add(id);
    }
    clean.formulaDomIds = Array.from(seen).sort();
  }

  return clean;
}

function shouldReplaceRule(
  existing: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string } | undefined,
  candidate: { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string },
  nowMs: number,
): boolean {
  if (!existing) return true;
  const candConf = computeEffectiveConfidence(candidate, nowMs);
  const exConf = computeEffectiveConfidence(existing, nowMs);
  if (candConf !== exConf) return candConf > exConf;
  return Date.parse(candidate.updatedAt) >= Date.parse(existing.updatedAt);
}

function pruneSchemaBucket<T extends { hits: number; failures?: number; updatedAt: string; lastSuccessAt?: string }>(
  bucket: Record<string, T>,
  nowMs: number,
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [k, rule] of Object.entries(bucket)) {
    if ((rule.failures || 0) >= 4) continue;
    if (computeEffectiveConfidence(rule, nowMs) < 0.25) continue;
    out[k] = rule;
  }
  return out;
}

export function mergeLearnedSchemaStores(
  base: LearnedSchemaStoreV5,
  incoming: unknown,
  options?: { pruneOnMerge?: boolean; nowMs?: number },
): LearnedSchemaStoreV5 {
  const safeBase = sanitizeLearnedSchemaStore(base);
  const safeInc = sanitizeLearnedSchemaStore(incoming);
  const nowMs = options?.nowMs ?? Date.now();
  const pruneOnMerge = options?.pruneOnMerge ?? false;

  const merged: LearnedSchemaStoreV5 = {
    version: LEARNED_SCHEMA_VERSION,
    updatedAt:
      Date.parse(safeInc.updatedAt) > Date.parse(safeBase.updatedAt)
        ? safeInc.updatedAt
        : safeBase.updatedAt,
    fields: { ...safeBase.fields },
    options: { ...safeBase.options },
    gates: { ...safeBase.gates },
    formulaDomIds: [],
  };

  for (const [k, rule] of Object.entries(safeInc.fields)) {
    if (shouldReplaceRule(merged.fields[k], rule, nowMs)) {
      merged.fields[k] = rule;
    }
  }
  for (const [k, rule] of Object.entries(safeInc.options)) {
    if (shouldReplaceRule(merged.options[k], rule, nowMs)) {
      merged.options[k] = rule;
    }
  }
  for (const [k, rule] of Object.entries(safeInc.gates)) {
    if (shouldReplaceRule(merged.gates[k], rule, nowMs)) {
      merged.gates[k] = rule;
    }
  }

  if (pruneOnMerge) {
    merged.fields = pruneSchemaBucket(merged.fields, nowMs);
    merged.options = pruneSchemaBucket(merged.options, nowMs);
    merged.gates = pruneSchemaBucket(merged.gates, nowMs);
  }

  const formulaSet = new Set<string>([...safeBase.formulaDomIds, ...safeInc.formulaDomIds]);
  merged.formulaDomIds = Array.from(formulaSet).sort().slice(0, MAX_LEARNED_RULES_PER_BUCKET);

  const fieldCount = Object.keys(merged.fields).length;
  const optCount = Object.keys(merged.options).length;
  const gateCount = Object.keys(merged.gates).length;
  if (fieldCount > MAX_LEARNED_RULES_PER_BUCKET) {
    const trimmed = Object.entries(merged.fields)
      .sort(
        (a, b) =>
          computeEffectiveConfidence(b[1], nowMs) - computeEffectiveConfidence(a[1], nowMs) ||
          Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt),
      )
      .slice(0, MAX_LEARNED_RULES_PER_BUCKET);
    merged.fields = Object.fromEntries(trimmed);
  }
  if (optCount > MAX_LEARNED_RULES_PER_BUCKET) {
    const trimmed = Object.entries(merged.options)
      .sort(
        (a, b) =>
          computeEffectiveConfidence(b[1], nowMs) - computeEffectiveConfidence(a[1], nowMs) ||
          Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt),
      )
      .slice(0, MAX_LEARNED_RULES_PER_BUCKET);
    merged.options = Object.fromEntries(trimmed);
  }
  if (gateCount > MAX_LEARNED_RULES_PER_BUCKET) {
    const trimmed = Object.entries(merged.gates)
      .sort(
        (a, b) =>
          computeEffectiveConfidence(b[1], nowMs) - computeEffectiveConfidence(a[1], nowMs) ||
          Date.parse(b[1].updatedAt) - Date.parse(a[1].updatedAt),
      )
      .slice(0, MAX_LEARNED_RULES_PER_BUCKET);
    merged.gates = Object.fromEntries(trimmed);
  }

  return merged;
}

/**
 * Records a live autofill outcome on an extension schema rule so failing or stale
 * ITD portal mappings automatically demote and retire.
 */
export function recordExtensionRuleOutcome(
  category: 'fields' | 'options' | 'gates',
  key: string,
  succeeded: boolean,
  storeOverride?: LearnedSchemaStoreV5,
): LearnedSchemaStoreV5 {
  const current = storeOverride
    ? sanitizeLearnedSchemaStore(storeOverride)
    : loadLearnedSchemaFromLocalStorage();
  const bucket = current[category] as Record<
    string,
    LearnedFieldRule | LearnedOptionRule | LearnedGateRule
  >;
  const existing = bucket[key];
  if (!existing) return current;

  const now = new Date().toISOString();
  const updated = succeeded
    ? {
        ...existing,
        hits: Math.min(1_000_000, existing.hits + 1),
        updatedAt: now,
        lastSuccessAt: now,
      }
    : {
        ...existing,
        failures: Math.min(1_000_000, (existing.failures || 0) + 1),
        updatedAt: now,
      };

  const nextStore: LearnedSchemaStoreV5 = {
    ...current,
    updatedAt: now,
    [category]: {
      ...current[category],
      [key]: updated,
    },
  };
  saveLearnedSchemaToLocalStorage(nextStore);
  return nextStore;
}

export function getLearnedSchemaCounts(store: LearnedSchemaStoreV5): {
  fields: number;
  options: number;
  gates: number;
  formulaIds: number;
} {
  return {
    fields: Object.keys(store.fields || {}).length,
    options: Object.keys(store.options || {}).length,
    gates: Object.keys(store.gates || {}).length,
    formulaIds: Array.isArray(store.formulaDomIds) ? store.formulaDomIds.length : 0,
  };
}

export function loadLearnedSchemaFromLocalStorage(): LearnedSchemaStoreV5 {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyLearnedSchemaStore();
  }
  try {
    const raw = window.localStorage.getItem(LEARNED_SCHEMA_STORAGE_KEY);
    if (!raw) return createEmptyLearnedSchemaStore();
    return sanitizeLearnedSchemaStore(JSON.parse(raw));
  } catch {
    return createEmptyLearnedSchemaStore();
  }
}

export function saveLearnedSchemaToLocalStorage(store: LearnedSchemaStoreV5): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const clean = sanitizeLearnedSchemaStore(store);
    window.localStorage.setItem(LEARNED_SCHEMA_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function applyLearnedSchemaOverlay(store: LearnedSchemaStoreV5): void {
  const clean = sanitizeLearnedSchemaStore(store);

  // 1. Learned formula/read-only control IDs
  for (const id of clean.formulaDomIds) {
    LEARNED_FORMULA_IDS.add(id);
    if (ITD_SCHEMA_REGISTRY[id]) {
      ITD_SCHEMA_REGISTRY[id].formulaOnly = true;
    }
  }

  // 2. Learned field mappings -> augment ITD_SCHEMA_REGISTRY safely (skip stale/demoted rules)
  for (const [memKey, rule] of Object.entries(clean.fields)) {
    if (!isExtensionRuleActive(rule)) continue;
    const existing = ITD_SCHEMA_REGISTRY[rule.domId];
    if (existing) {
      if (rule.labelHint) {
        const hints = new Set(existing.labelHints || []);
        hints.add(rule.labelHint);
        existing.labelHints = Array.from(hints);
      }
      continue;
    }
    const parts = memKey.split('::');
    const routePart = parts[1] || 'grosstotalincome';
    const scheduleKey = normalizeScheduleToken(routePart) || 'grosstotalincome';
    const suffixName = rule.domId.split('.').pop() || rule.domId;
    const isSelect = rule.domId.endsWith('_select');
    const isDate = rule.domId.endsWith('_input');
    ITD_SCHEMA_REGISTRY[rule.domId] = {
      id: rule.domId,
      name: suffixName,
      label: rule.labelHint || suffixName,
      scheduleKey,
      kind: isSelect ? 'select' : isDate ? 'date' : LEARNED_FORMULA_IDS.has(rule.domId) ? 'readonly' : 'text',
      formulaOnly: LEARNED_FORMULA_IDS.has(rule.domId) || undefined,
      labelHints: rule.labelHint ? [rule.labelHint] : undefined,
    };
  }

  // 3. Learned dropdown option labels -> augment ITD_PORTAL_OPTION_ALIASES (skip stale/demoted rules)
  for (const [optKey, rule] of Object.entries(clean.options)) {
    if (!isExtensionRuleActive(rule)) continue;
    const sepIdx = optKey.lastIndexOf('::');
    const rawQuery = (sepIdx >= 0 ? optKey.slice(sepIdx + 2) : optKey).trim().toLowerCase();
    if (!rawQuery || !isSafeStructuralToken(rawQuery)) continue;
    const existing = ITD_PORTAL_OPTION_ALIASES[rawQuery] || [];
    if (!existing.includes(rule.optionLabel)) {
      ITD_PORTAL_OPTION_ALIASES[rawQuery] = [rule.optionLabel, ...existing];
    }
  }
}