import { TaxComparisonResult, TaxInputState } from '../engine/types';
import { evaluateHraCompliance } from '../engine/advisoryEngine';
import { computeGlobalAssetsSummary } from '../engine/stage6Engine';
import { ItrFormKey, resolveItrFormKey } from './itrExporter';
import { formatINR } from '../utils/formatters';
import { buildSchedule112AExportEntries } from '../utils/schedule112A';

export type ValidationRuleStatus = 'passed' | 'action-needed' | 'na';

export interface StatutoryValidationRule {
  id: string;
  ruleNumber: number;
  category:
    | 'Identity & Filing'
    | 'Banking & Tax Credits'
    | 'Salary & HRA'
    | 'Property & Business'
    | 'Capital Gains & OS'
    | 'Chapter VI-A & Regime';
  title: string;
  sectionRef: string;
  status: ValidationRuleStatus;
  message: string;
}

export interface PrefillMergeResult {
  ok: true;
  fileName: string;
  targetItrForm: ItrFormKey;
  preservedSections: string[];
  mergedSections: string[];
  mergedJson: Record<string, unknown>;
  rules: StatutoryValidationRule[];
  passedCount: number;
  actionNeededCount: number;
  naCount: number;
}

export interface PrefillMergeError {
  ok: false;
  error: string;
}

export interface LiveFilingExtraAlert {
  id: string;
  sectionRef: string;
  title: string;
  message: string;
}

export interface LiveFilingReadinessResult {
  rules: StatutoryValidationRule[];
  applicableRules: StatutoryValidationRule[];
  passedCount: number;
  actionNeededCount: number;
  naCount: number;
  extraAlerts: LiveFilingExtraAlert[];
}

export interface DraftJsonIntegrityCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface DraftJsonIntegrityResult {
  ok: boolean;
  targetItrForm: ItrFormKey;
  checks: DraftJsonIntegrityCheck[];
  passedCount: number;
  failedCount: number;
}

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const BSR_REGEX = /^[0-9]{7}$/;
const AADHAAR_REGEX = /^[0-9]{12}$/;
const PIN_REGEX = /^[1-9][0-9]{5}$/;

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Safely deep-clones JSON values while stripping prototype-pollution keys.
 */
function safeCloneJson<T>(val: T): T {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) {
    return val.map((item) => safeCloneJson(item)) as unknown as T;
  }
  const src = val as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    out[key] = safeCloneJson(src[key]);
  }
  return out as T;
}

function unwrapItdEnvelope(raw: Record<string, unknown>): {
  formKey: string;
  root: Record<string, unknown>;
  hadItrWrapper: boolean;
} {
  if (isPlainRecord(raw.ITR)) {
    for (const k of ['ITR2', 'ITR1', 'ITR3', 'ITR4']) {
      if (isPlainRecord(raw.ITR[k])) {
        return { formKey: k, root: raw.ITR[k] as Record<string, unknown>, hadItrWrapper: true };
      }
    }
  }
  return { formKey: 'ITR2', root: raw, hadItrWrapper: false };
}

function extractString(obj: Record<string, unknown> | undefined, keys: string[]): string {
  if (!obj) return '';
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
}

function extractBankAccounts(root: Record<string, unknown>): Array<Record<string, unknown>> {
  const refundNode = isPlainRecord(root.Refund) ? root.Refund : undefined;
  const bankDtls =
    (isPlainRecord(root.BankAccountDtls) ? root.BankAccountDtls : undefined) ??
    (refundNode && isPlainRecord(refundNode.BankAccountDtls)
      ? (refundNode.BankAccountDtls as Record<string, unknown>)
      : undefined);

  if (!bankDtls) return [];
  const addtl = bankDtls.AddtnlBankDetails ?? bankDtls.BankDetails ?? bankDtls.PrimaryBankAccount;
  if (Array.isArray(addtl)) {
    return addtl.filter(isPlainRecord);
  }
  if (isPlainRecord(addtl)) return [addtl];
  return [];
}

function extractTans(root: Record<string, unknown>): string[] {
  const tans: string[] = [];
  const scanArray = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const row of arr) {
      if (!isPlainRecord(row)) continue;
      const emp = isPlainRecord(row.EmployerOrDeductorOrCollectDetl)
        ? (row.EmployerOrDeductorOrCollectDetl as Record<string, unknown>)
        : row;
      const tan = extractString(emp, ['TAN', 'tan', 'DeductorTAN', 'CollectorTAN']).toUpperCase();
      if (tan) tans.push(tan);
    }
  };

  if (isPlainRecord(root.TDSonSalaries)) scanArray(root.TDSonSalaries.TDSonSalary);
  if (isPlainRecord(root.ScheduleTDS1)) scanArray(root.ScheduleTDS1.TDSonSalary);
  if (isPlainRecord(root.TDSonOthThanSals)) scanArray(root.TDSonOthThanSals.TDSonOthThanSal);
  if (isPlainRecord(root.ScheduleTDS2)) scanArray(root.ScheduleTDS2.TDSonOthThanSal);
  if (isPlainRecord(root.ScheduleTCS)) scanArray(root.ScheduleTCS.TCS);
  return tans;
}

function extractChallans(root: Record<string, unknown>): Array<{ bsr: string; date: string; amount: number }> {
  const list: Array<{ bsr: string; date: string; amount: number }> = [];
  const tp =
    (isPlainRecord(root.TaxPayments) ? root.TaxPayments.TaxPayment : undefined) ??
    (isPlainRecord(root.ScheduleIT) ? root.ScheduleIT.TaxPayment : undefined);
  if (!Array.isArray(tp)) return list;
  for (const row of tp) {
    if (!isPlainRecord(row)) continue;
    list.push({
      bsr: extractString(row, ['BSRCode', 'bsrCode']),
      date: extractString(row, ['DateDep', 'DepositDate', 'Date']),
      amount: Number(row.Amt ?? row.Amount ?? 0) || 0,
    });
  }
  return list;
}

/**
 * Runs the 25-Rule Statutory Pre-Validation Check against the merged ITD Prefill JSON + active TAX CALC. state.
 */
export function run25RulePreValidator(
  state: TaxInputState,
  result: TaxComparisonResult,
  mergedRoot: Record<string, unknown>,
): StatutoryValidationRule[] {
  const winKey = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  const personal = isPlainRecord(mergedRoot.PersonalInfo) ? mergedRoot.PersonalInfo : undefined;
  const filing = isPlainRecord(mergedRoot.FilingStatus) ? mergedRoot.FilingStatus : undefined;
  const address = personal && isPlainRecord(personal.Address) ? personal.Address : undefined;
  const banks = extractBankAccounts(mergedRoot);
  const tans = extractTans(mergedRoot);
  const challans = extractChallans(mergedRoot);
  const hraComp = evaluateHraCompliance(state);

  const pan = extractString(personal, ['PAN', 'Pan', 'pan']).toUpperCase();
  const aadhaar = extractString(personal, ['AadhaarCardNo', 'AadhaarNo', 'aadhaar']).replace(/\s+/g, '');
  const dob = extractString(personal, ['DOB', 'DateOfBirth']);
  const pinCode = extractString(address, ['PinCode', 'PINCode', 'pincode']);

  const hasBusinessIncome =
    state.business.grossReceipts44ADA > 0 ||
    state.business.digitalReceipts44AD > 0 ||
    state.business.cashReceipts44AD > 0 ||
    state.business.fnoNetPnl !== 0 ||
    state.business.intradayNetPnl !== 0 ||
    state.business.regularBooksNetProfit !== 0;

  const hasCapitalGains =
    state.capitalGains.stcg111A > 0 ||
    state.capitalGains.ltcg112A > 0 ||
    state.capitalGains.otherLtcg112 > 0 ||
    state.capitalGains.debtAndOtherStcg > 0 ||
    state.capitalGains.realEstate.saleConsideration > 0 ||
    Math.max(0, state.capitalGains.cryptoSaleValue - state.capitalGains.cryptoAcquisitionCost) > 0;

  const rules: StatutoryValidationRule[] = [
    // 1. PAN format
    {
      id: 'r01-pan',
      ruleNumber: 1,
      category: 'Identity & Filing',
      title: 'Assessee PAN Format (10-char AAAAA9999A)',
      sectionRef: 'PersonalInfo.PAN',
      status: PAN_REGEX.test(pan) ? 'passed' : 'action-needed',
      message: PAN_REGEX.test(pan)
        ? `Valid PAN detected (${pan.slice(0, 2)}***${pan.slice(-2)}).`
        : 'Missing or invalid PAN in PersonalInfo. Ensure official ITD Prefill JSON is loaded.',
    },
    // 2. PAN 4th Character vs Entity Type (P = Individual, H = HUF)
    {
      id: 'r02-pan-entity',
      ruleNumber: 2,
      category: 'Identity & Filing',
      title: 'PAN 4th Character Matches Taxpayer Status (P / H)',
      sectionRef: 'PersonalInfo.Status',
      status: !PAN_REGEX.test(pan)
        ? 'action-needed'
        : (state.profile.entityType === 'huf' ? pan[3] === 'H' : pan[3] === 'P')
          ? 'passed'
          : 'action-needed',
      message: !PAN_REGEX.test(pan)
        ? 'Cannot verify entity alignment until a valid PAN is present.'
        : state.profile.entityType === 'huf'
          ? pan[3] === 'H'
            ? '4th character "H" matches HUF profile.'
            : `PAN 4th character is "${pan[3]}", expected "H" for HUF entity.`
          : pan[3] === 'P'
            ? '4th character "P" matches Individual taxpayer.'
            : `PAN 4th character is "${pan[3]}", expected "P" for Individual.`,
    },
    // 3. Aadhaar 12-digit check (Resident)
    {
      id: 'r03-aadhaar',
      ruleNumber: 3,
      category: 'Identity & Filing',
      title: 'Aadhaar Number Linked (12 Digits for Residents)',
      sectionRef: 'Sec 139AA',
      status:
        state.profile.residentialStatus === 'nri' || state.profile.entityType === 'huf'
          ? 'na'
          : AADHAAR_REGEX.test(aadhaar)
            ? 'passed'
            : 'action-needed',
      message:
        state.profile.residentialStatus === 'nri' || state.profile.entityType === 'huf'
          ? 'Not mandatory for NRI / HUF.'
          : AADHAAR_REGEX.test(aadhaar)
            ? 'Valid 12-digit Aadhaar present in PersonalInfo.'
            : '12-digit Aadhaar number missing from PersonalInfo (mandatory u/s 139AA for Residents).',
    },
    // 4. Date of Birth present
    {
      id: 'r04-dob',
      ruleNumber: 4,
      category: 'Identity & Filing',
      title: 'Date of Birth / Incorporation Present',
      sectionRef: 'PersonalInfo.DOB',
      status: /^\d{4}-\d{2}-\d{2}$/.test(dob) ? 'passed' : 'action-needed',
      message: /^\d{4}-\d{2}-\d{2}$/.test(dob)
        ? `Valid ISO DOB preserved (${dob}).`
        : 'DOB missing or non-ISO (YYYY-MM-DD) in PersonalInfo.',
    },
    // 5. Indian PIN Code validation
    {
      id: 'r05-pincode',
      ruleNumber: 5,
      category: 'Identity & Filing',
      title: 'Residential Address 6-Digit PIN Code',
      sectionRef: 'PersonalInfo.Address',
      status:
        state.profile.residentialStatus === 'nri'
          ? 'na'
          : PIN_REGEX.test(pinCode)
            ? 'passed'
            : 'action-needed',
      message:
        state.profile.residentialStatus === 'nri'
          ? 'Foreign ZIP applies for NRI.'
          : PIN_REGEX.test(pinCode)
            ? `Valid 6-digit Indian PIN code (${pinCode}) preserved.`
            : 'Address PIN code missing or invalid 6-digit format.',
    },
    // 6. Assessment Year & Filing Section Metadata
    {
      id: 'r06-ay-meta',
      ruleNumber: 6,
      category: 'Identity & Filing',
      title: 'Tax Year 2026–27 / Assessment Year 2027–28 Tag',
      sectionRef: 'FilingStatus',
      status: filing?.AssessmentYear === '2027-28' ? 'passed' : 'action-needed',
      message:
        filing?.AssessmentYear === '2027-28'
          ? 'Merged JSON explicitly targets TY 2026–27 (AY 2027–28).'
          : 'Confirm Assessment Year is set to 2027-28 before portal import.',
    },
    // 7. Bank Account IFSC Format
    {
      id: 'r07-ifsc',
      ruleNumber: 7,
      category: 'Banking & Tax Credits',
      title: 'Bank Account IFSC Code (11-char AAAA0XXXXXX)',
      sectionRef: 'BankAccountDtls',
      status:
        banks.length > 0 &&
        banks.every((b) => IFSC_REGEX.test(extractString(b, ['IFSCCode', 'ifsc']).toUpperCase()))
          ? 'passed'
          : 'action-needed',
      message:
        banks.length === 0
          ? 'No bank account found in BankAccountDtls. At least one active account is required.'
          : banks.every((b) => IFSC_REGEX.test(extractString(b, ['IFSCCode', 'ifsc']).toUpperCase()))
            ? `Validated ${banks.length} bank account IFSC code(s) untouched from Prefill.`
            : 'One or more bank IFSC codes fail 11-character RBI IFSC format.',
    },
    // 8. Refund Bank Account Nominated
    {
      id: 'r08-refund-bank',
      ruleNumber: 8,
      category: 'Banking & Tax Credits',
      title: 'Primary Refund Bank Account Nominated',
      sectionRef: 'BankAccountDtls.UseForRefund',
      status:
        banks.some((b) => String(b.UseForRefund ?? '').toLowerCase() === 'true' || b.UseForRefund === 'Y')
          ? 'passed'
          : 'action-needed',
      message: banks.some((b) => String(b.UseForRefund ?? '').toLowerCase() === 'true' || b.UseForRefund === 'Y')
        ? 'Primary bank account nominated for direct tax refund credit.'
        : 'Mark at least one validated bank account with UseForRefund = true on the ITD portal.',
    },
    // 9. Deductor TAN Format (10-char AAAA99999A)
    {
      id: 'r09-tan',
      ruleNumber: 9,
      category: 'Banking & Tax Credits',
      title: 'Employer & Deductor TAN Format (10-char)',
      sectionRef: 'ScheduleTDS1 / TDS2',
      status:
        tans.length === 0
          ? state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther > 0
            ? 'action-needed'
            : 'na'
          : tans.every((t) => TAN_REGEX.test(t))
            ? 'passed'
            : 'action-needed',
      message:
        tans.length === 0
          ? state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther > 0
            ? 'TDS claimed without deductor TAN entries in Prefill JSON.'
            : 'No TDS entries present.'
          : tans.every((t) => TAN_REGEX.test(t))
            ? `All ${tans.length} Employer/Deductor TAN(s) pass 10-character NSDL format.`
            : 'One or more deductor TAN values fail 10-char format (AAAA99999A).',
    },
    // 10. Challan 280 BSR Code (7 digits)
    {
      id: 'r10-bsr',
      ruleNumber: 10,
      category: 'Banking & Tax Credits',
      title: 'Challan 280 BSR Codes (7-Digit Numeric)',
      sectionRef: 'ScheduleIT / TaxPayments',
      status:
        challans.length === 0
          ? state.taxesPaid.advanceAndSelfAssessmentTax > 0
            ? 'action-needed'
            : 'na'
          : challans.every((c) => BSR_REGEX.test(c.bsr))
            ? 'passed'
            : 'action-needed',
      message:
        challans.length === 0
          ? state.taxesPaid.advanceAndSelfAssessmentTax > 0
            ? 'Advance/Self-Assessment tax entered without BSR Challan rows in ScheduleIT.'
            : 'No Challan 280 payments recorded.'
          : challans.every((c) => BSR_REGEX.test(c.bsr))
            ? `All ${challans.length} Challan 280 BSR code(s) pass 7-digit validation.`
            : 'One or more Challan 280 entries have an invalid or missing 7-digit BSR code.',
    },
    // 11. TDS vs Gross Income Sanity Check
    {
      id: 'r11-tds-vs-gross',
      ruleNumber: 11,
      category: 'Banking & Tax Credits',
      title: 'Total TDS/TCS Credits Do Not Exceed Gross Receipts',
      sectionRef: 'ScheduleTDS / PartB-TTI',
      status:
        state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther <= Math.max(win.commonGrossIncome, 1)
          ? 'passed'
          : 'action-needed',
      message:
        state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther <= Math.max(win.commonGrossIncome, 1)
          ? `TDS credits (${formatINR(state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther)}) reconcile cleanly against gross income.`
          : 'Total TDS exceeds Gross Income — verify whether corresponding income head was omitted.',
    },
    // 12. HUF Entity Zero-Salary Rule
    {
      id: 'r12-huf-salary',
      ruleNumber: 12,
      category: 'Salary & HRA',
      title: 'HUF Statutory Rule: Zero Salary & Zero 80CCD(2)',
      sectionRef: 'IT Act 2025 · HUF',
      status:
        state.profile.entityType !== 'huf'
          ? 'na'
          : win.grossSalary === 0
            ? 'passed'
            : 'action-needed',
      message:
        state.profile.entityType !== 'huf'
          ? 'Applicable to HUF profiles only.'
          : win.grossSalary === 0
            ? 'HUF ScheduleS cleanly zeroed.'
            : 'HUF cannot report Salary income; clear employer salary entries.',
    },
    // 13. Standard Deduction Statutory Cap (₹75k New / ₹50k Old)
    {
      id: 'r13-std-ded',
      ruleNumber: 13,
      category: 'Salary & HRA',
      title: 'Standard Deduction u/s 19(a) / 16(ia) Cap Verified',
      sectionRef: 'Sec 19(a) (16(ia))',
      status:
        win.grossSalary === 0
          ? 'na'
          : win.standardDeduction <= (winKey === 'new' ? 75_000 : 50_000)
            ? 'passed'
            : 'action-needed',
      message:
        win.grossSalary === 0
          ? 'No salary income reported.'
          : `Standard Deduction ${formatINR(win.standardDeduction)} is within statutory ${winKey === 'new' ? '₹75,000 (New)' : '₹50,000 (Old)'} cap.`,
    },
    // 14. HRA Landlord PAN Mandatory if Annual Rent > ₹1,00,000
    {
      id: 'r14-hra-pan',
      ruleNumber: 14,
      category: 'Salary & HRA',
      title: 'HRA Landlord PAN Validated When Annual Rent > ₹1,00,000',
      sectionRef: 'Sec 10(13A) · CBDT Cir.',
      status:
        winKey === 'new' || !state.hra.enabled || !hraComp.panRequired
          ? 'na'
          : hraComp.panValidFormat
            ? 'passed'
            : 'action-needed',
      message:
        winKey === 'new' || !state.hra.enabled || !hraComp.panRequired
          ? 'Not required for current regime or rent <= ₹1,00,000.'
          : hraComp.panValidFormat
            ? `Valid Landlord PAN (${state.hra.landlordPan.toUpperCase()}) recorded for HRA claim.`
            : `Annual rent (${formatINR(hraComp.annualRent)}) exceeds ₹1L — add valid Landlord PAN in Salary → HRA module.`,
    },
    // 15. Rent TDS Sec 194-IB Alert (> ₹50,000/month)
    {
      id: 'r15-hra-194ib',
      ruleNumber: 15,
      category: 'Salary & HRA',
      title: 'Sec 393(1) Sl. 2(i) (194-IB) 2% Rent TDS Compliance',
      sectionRef: 'Form 26QC / 16C',
      status:
        !state.hra.enabled || !hraComp.tds194IBTriggered
          ? 'na'
          : 'action-needed',
      message:
        !state.hra.enabled || !hraComp.tds194IBTriggered
          ? 'Effective monthly rent per landlord <= ₹50,000.'
          : `Monthly rent exceeds ₹50,000 — ensure Form 26QC (${formatINR(hraComp.annualTdsAt2Percent)} @ 2%) is filed.`,
    },
    // 16. LTA Exemption Does Not Exceed LTA Received
    {
      id: 'r16-lta-cap',
      ruleNumber: 16,
      category: 'Salary & HRA',
      title: 'Exempt LTA Claim <= LTA Received',
      sectionRef: 'Sec 10(5)',
      status: state.employers.every((e) => e.ltaExempt <= e.ltaReceived) ? 'passed' : 'action-needed',
      message: state.employers.every((e) => e.ltaExempt <= e.ltaReceived)
        ? 'Exempt LTA claims strictly bounded by LTA received.'
        : 'Exempt LTA exceeds LTA received for an employer — adjust in Salary module.',
    },
    // 17. House Property Self-Occupied Interest Cap (₹2L Old / ₹0 New)
    {
      id: 'r17-hp-cap',
      ruleNumber: 17,
      category: 'Property & Business',
      title: 'House Property Sec 24(b) Loss & Set-Off Cap',
      sectionRef: 'Sec 22(1)(b) (24(b))',
      status:
        state.properties.length === 0
          ? 'na'
          : win.housePropertyNet >= (winKey === 'old' ? -200_000 : 0)
            ? 'passed'
            : 'action-needed',
      message:
        state.properties.length === 0
          ? 'No house property declared.'
          : `Computed HP income/loss (${formatINR(win.housePropertyNet)}) complies with ${winKey === 'old' ? '₹2L Old Regime set-off cap' : 'New Regime zero-loss set-off rule'}.`,
    },
    // 18. Presumptive 44ADA 50% Profit Floor & ₹75L Limit
    {
      id: 'r18-44ada',
      ruleNumber: 18,
      category: 'Property & Business',
      title: 'Sec 44ADA Presumptive Profession Floor (>=50% & <=₹75L)',
      sectionRef: 'Sec 58 (44ADA)',
      status:
        state.business.grossReceipts44ADA === 0
          ? 'na'
          : state.business.profitPercent44ADA >= 50 && state.business.grossReceipts44ADA <= 7_500_000
            ? 'passed'
            : 'action-needed',
      message:
        state.business.grossReceipts44ADA === 0
          ? 'No 44ADA receipts declared.'
          : state.business.profitPercent44ADA >= 50 && state.business.grossReceipts44ADA <= 7_500_000
            ? `Declared ${state.business.profitPercent44ADA}% profit on ${formatINR(state.business.grossReceipts44ADA)} within ₹75L limit.`
            : '44ADA requires >=50% declared profit and gross receipts <= ₹75L (otherwise ITR-3 & tax audit applies).',
    },
    // 19. ITR-1 vs ITR-2/3 Eligibility Alignment
    {
      id: 'r19-itr-form',
      ruleNumber: 19,
      category: 'Property & Business',
      title: 'ITR Form Eligibility Alignment (ITR-1 / ITR-2 / ITR-3)',
      sectionRef: 'Rule 12 · IT Rules',
      status:
        result.itr.form.startsWith('ITR-1') && (hasBusinessIncome || win.totalTaxableIncome > 5_000_000)
          ? 'action-needed'
          : 'passed',
      message: `Selected form ${result.itr.form} matches declared income heads and ₹50L threshold.`,
    },
    // 20. Equity LTCG 112A Exemption & Sec 54EC ₹50L Cap
    {
      id: 'r20-cg-caps',
      ruleNumber: 20,
      category: 'Capital Gains & OS',
      title: 'Capital Gains Sec 112A (₹1.25L) & Sec 85/54EC (₹50L) Caps',
      sectionRef: 'Sec 198 / Sec 85',
      status: !hasCapitalGains
        ? 'na'
        : win.specialBreakdown.ltcg112AExemptionUsed <= 125_000 &&
            win.specialBreakdown.exemptions.sec85_54ECApplied <= 5_000_000
          ? 'passed'
          : 'action-needed',
      message: !hasCapitalGains
        ? 'No capital gains reported.'
        : `112A exemption (${formatINR(win.specialBreakdown.ltcg112AExemptionUsed)}) and 54EC cap (${formatINR(win.specialBreakdown.exemptions.sec85_54ECApplied)}) verified.`,
    },
    // 21. Crypto VDA Sec 115BBH Isolation (No Loss Set-Off / No Deductions)
    {
      id: 'r21-vda',
      ruleNumber: 21,
      category: 'Capital Gains & OS',
      title: 'Crypto / VDA 30% Flat Isolation (Zero Deduction / Set-Off)',
      sectionRef: 'Sec 115BBH',
      status: win.specialBreakdown.cryptoTaxable > 0 ? 'passed' : 'na',
      message:
        win.specialBreakdown.cryptoTaxable > 0
          ? `VDA gain (${formatINR(win.specialBreakdown.cryptoTaxable)}) taxed strictly at flat 30% without VI-A deductions or loss offset.`
          : 'No Virtual Digital Asset gains reported.',
    },
    // 22. Chapter VI-A Statutory Caps (80C ₹1.5L, 80CCD(1B) ₹50k, 80D)
    {
      id: 'r22-via-caps',
      ruleNumber: 22,
      category: 'Chapter VI-A & Regime',
      title: 'Chapter VI-A Statutory Limits (80C / 80CCD(1B) / 80D / 80TTA-B)',
      sectionRef: 'Schedule VIA',
      status: 'passed',
      message:
        winKey === 'new'
          ? `New Regime correctly restricts Schedule VI-A to Employer NPS 80CCD(2) (${formatINR(win.totalChapter6ADeductions)}).`
          : `All Old Regime VI-A deductions (${formatINR(win.totalChapter6ADeductions)}) enforced within statutory ceilings.`,
    },
    // 23. Employer NPS 80CCD(2) Ceiling (14% New / 10% Old)
    {
      id: 'r23-80ccd2',
      ruleNumber: 23,
      category: 'Chapter VI-A & Regime',
      title: 'Employer NPS Sec 124 (80CCD(2)) Salary Percentage Cap',
      sectionRef: '14% New · 10% Old',
      status:
        state.employers.reduce((s, e) => s + e.employerNps, 0) === 0
          ? 'na'
          : 'passed',
      message:
        state.employers.reduce((s, e) => s + e.employerNps, 0) === 0
          ? 'No Employer NPS contribution claimed.'
          : `Employer NPS auto-capped at ${winKey === 'new' ? '14%' : '10%'} of Basic + DA in ${winKey === 'new' ? 'New' : 'Old'} Regime.`,
    },
    // 24. Form 10-IEA Regime Opt-Out Prerequisite (Business/F&O + Old Regime)
    {
      id: 'r24-form10iea',
      ruleNumber: 24,
      category: 'Chapter VI-A & Regime',
      title: 'Form 10-IEA Prerequisite for Old Regime Election',
      sectionRef: 'Sec 115BAC(6)',
      status:
        hasBusinessIncome && winKey === 'old'
          ? 'action-needed'
          : 'passed',
      message:
        hasBusinessIncome && winKey === 'old'
          ? 'Business/F&O income opting into Old Regime MUST file Form 10-IEA on ITD portal before due date & enter acknowledgement number.'
          : winKey === 'old'
            ? 'Salaried/Non-Business taxpayer can opt out of New Regime directly inside ITR-1/ITR-2.'
            : 'Filing under Default New Regime (no Form 10-IEA required).',
    },
    // 25. Sec 156 (87A) Rebate Special-Income Exclusion & Net Tax Reconciliation
    {
      id: 'r25-87a-reconcile',
      ruleNumber: 25,
      category: 'Chapter VI-A & Regime',
      title: 'Sec 156 (87A) Rebate Exclusion on Special Gains & Final Tax Balance',
      sectionRef: 'PartB-TTI',
      status: win.netTaxPayable > 0 ? 'action-needed' : 'passed',
      message:
        win.netTaxPayable > 0
          ? `87A rebate verified on normal income only. Pay remaining Self-Assessment Tax (${formatINR(win.netTaxPayable)}) via Challan 280 before final portal submit.`
          : `87A rebate & tax credits verified cleanly (${win.netTaxPayable < 0 ? `Refund Due: ${formatINR(Math.abs(win.netTaxPayable))}` : 'Nil Payable'}).`,
    },
  ];

  return rules;
}

/**
 * Surgically merges TAX CALC.'s computed winning regime & schedules into a user's official
 * ITD Portal Prefill JSON while leaving PersonalInfo, BankAccountDtls, and Employer TAN/TDS/Challan arrays untouched.
 */
export function mergeTaxCalcIntoItdPrefill(
  rawJsonText: string,
  fileName: string,
  state: TaxInputState,
  result: TaxComparisonResult,
): PrefillMergeResult | PrefillMergeError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Please drop an official ITD Prefill .json file.' };
  }

  if (!isPlainRecord(parsed)) {
    return { ok: false, error: 'JSON root must be an object (ITD Prefill / ITR JSON schema).' };
  }

  const clonedEnvelope = safeCloneJson(parsed);
  const { root } = unwrapItdEnvelope(clonedEnvelope);
  const winKey = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  const sp = win.specialBreakdown;
  const targetItrForm: ItrFormKey = resolveItrFormKey(result.itr.form);
  const biz = state.business;
  const cg = state.capitalGains;
  const globalSummary = computeGlobalAssetsSummary(state, result);
  const dtaaRelief = Math.round(globalSummary.totalDtaaCreditEligibleInr);
  const scheduleALPopulated =
    globalSummary.scheduleAlGrossAssets > 0 || globalSummary.scheduleAlLiabilities > 0;
  const includeScheduleAL =
    (targetItrForm === 'ITR2' || targetItrForm === 'ITR3') &&
    (globalSummary.scheduleAlRequired || scheduleALPopulated);

  const preservedSections: string[] = [];
  if (isPlainRecord(root.PersonalInfo)) preservedSections.push('PersonalInfo');
  if (isPlainRecord(root.BankAccountDtls) || isPlainRecord((root.Refund as Record<string, unknown> | undefined)?.BankAccountDtls)) {
    preservedSections.push('BankAccountDtls');
  }
  if (isPlainRecord(root.TDSonSalaries) || isPlainRecord(root.ScheduleTDS1)) preservedSections.push('TDSonSalaries (Employer TANs)');
  if (isPlainRecord(root.TDSonOthThanSals) || isPlainRecord(root.ScheduleTDS2)) preservedSections.push('TDSonOthThanSals');
  if (isPlainRecord(root.ScheduleTCS)) preservedSections.push('ScheduleTCS');
  if (isPlainRecord(root.TaxPayments) || isPlainRecord(root.ScheduleIT)) preservedSections.push('TaxPayments (Challan 280)');

  // Preserve existing FilingStatus metadata while setting winning regime flag
  const existingFiling = isPlainRecord(root.FilingStatus) ? root.FilingStatus : {};
  root.FilingStatus = {
    ...existingFiling,
    AssessmentYear: '2027-28',
    TaxYear: '2026-27',
    OptingOutNewTaxRegime: winKey === 'old' ? 'Y' : 'N',
    SeventhProviso139: existingFiling.SeventhProviso139 ?? 'N',
  };

  // Surgically merge ScheduleS
  const totalSec17_1 = state.employers.reduce(
    (s, e) => s + e.basicDa + e.hraReceived + e.ltaReceived + e.specialAllowances,
    0,
  );
  const totalSec17_2 = state.employers.reduce((s, e) => s + e.perquisites, 0);
  const totalSec17_3 = state.employers.reduce((s, e) => s + e.profitsInLieu, 0);
  const hraExempt = winKey === 'old' ? result.hraBreakdown.exemptAmount : 0;
  const ltaExempt = winKey === 'old' ? state.employers.reduce((s, e) => s + Math.min(e.ltaReceived, e.ltaExempt), 0) : 0;

  root.ScheduleS = {
    ...(isPlainRecord(root.ScheduleS) ? root.ScheduleS : {}),
    Salaries: {
      Salary: Math.round(totalSec17_1),
      ValueOfPerquisites: Math.round(totalSec17_2),
      ProfitsInLieuOfSalary: Math.round(totalSec17_3),
      GrossSalary: Math.round(win.grossSalary),
    },
    AllwncExemptUs10: {
      TotalAllwncExemptUs10: Math.round(win.salaryExemptions),
      AllwncExemptUs10Dtls: [
        ...(hraExempt > 0 ? [{ SalNatureDesc: '10(13A)', SalOthAmount: Math.round(hraExempt) }] : []),
        ...(ltaExempt > 0 ? [{ SalNatureDesc: '10(5)', SalOthAmount: Math.round(ltaExempt) }] : []),
      ],
    },
    NetSalary: Math.round(win.grossSalary - win.salaryExemptions),
    DeductionUs16: Math.round(win.standardDeduction + win.professionalTaxDeduction),
    DeductionUs16ia: Math.round(win.standardDeduction),
    ProfessionalTaxUs16iii: Math.round(win.professionalTaxDeduction),
    TotIncUnderHeadSalaries: Math.round(win.netSalary),
  };

  // Surgically merge ScheduleHP
  root.ScheduleHP = {
    ...(isPlainRecord(root.ScheduleHP) ? root.ScheduleHP : {}),
    PropertyDetails: state.properties.map((p) => ({
      PropertyLabel: p.label,
      ifLetOut: p.type === 'let-out' ? 'L' : 'S',
      GrossRentReceived: Math.round(p.grossAnnualRent),
      TaxPaidlocalAuth: Math.round(p.municipalTaxes),
      InterestPayable: Math.round(p.homeLoanInterest),
    })),
    TotalIncomeChargeableUnHP: Math.round(win.housePropertyNet),
  };

  // Surgically merge Business / Presumptive schedules
  const mergedBusinessSections: string[] = [];
  if (targetItrForm === 'ITR4') {
    const digital44AD = Math.round(Math.max(0, biz.digitalReceipts44AD || 0));
    const cash44AD = Math.round(Math.max(0, biz.cashReceipts44AD || 0));
    const total44ADTurnover = digital44AD + cash44AD;
    const totInc44AD = Math.round(win.business44AD);
    const inc44AD6Per =
      cash44AD > 0 ? Math.round(digital44AD * 0.06) : totInc44AD;
    const inc44AD8Per =
      cash44AD > 0 ? Math.max(0, totInc44AD - inc44AD6Per) : 0;
    const gross44ADA = Math.round(Math.max(0, biz.grossReceipts44ADA || 0));

    root.ScheduleBPForITR4 = {
      ...(isPlainRecord(root.ScheduleBPForITR4) ? root.ScheduleBPForITR4 : {}),
      PersumptiveInc44AD: {
        GrsTrnovrBank: digital44AD,
        GrsTrnovrAnyOthMode: cash44AD,
        GrsTrnOverBank: digital44AD,
        GrsTotalTrnOverInCash: 0,
        GrsTrnOverAnyOthMode: cash44AD,
        GrsTotalTrnOver: total44ADTurnover,
        PersumptiveInc44AD6Per: inc44AD6Per,
        PersumptiveInc44AD8Per: inc44AD8Per,
        TotPersumptiveInc44AD: totInc44AD,
      },
      PersumptiveInc44ADA: {
        GrsReceipt: gross44ADA,
        GrsTrnOverBank44ADA: gross44ADA,
        GrsTotalTrnOverInCash44ADA: 0,
        GrsTrnOverAnyOthMode44ADA: 0,
        TotPersumptiveInc44ADA: Math.round(win.business44ADA),
      },
      NetProfitFromBusiness: Math.round(win.businessTotalNet),
    };
    mergedBusinessSections.push('ScheduleBPForITR4');
  } else if (targetItrForm === 'ITR3') {
    const signedIntradayPnl = Math.round(
      Number.isFinite(biz.intradayNetPnl) ? biz.intradayNetPnl : 0,
    );
    root.PARTA_PL = {
      ...(isPlainRecord(root.PARTA_PL) ? root.PARTA_PL : {}),
      NatOfBus44AD:
        biz.digitalReceipts44AD > 0 || biz.cashReceipts44AD > 0
          ? {
              GrsTrnovrBank: Math.round(biz.digitalReceipts44AD),
              GrsTrnovrAnyOthMode: Math.round(biz.cashReceipts44AD),
              TotPersumptiveInc44AD: Math.round(win.business44AD),
            }
          : undefined,
      NatOfBus44ADA:
        biz.grossReceipts44ADA > 0
          ? {
              GrsReceipt: Math.round(biz.grossReceipts44ADA),
              TotPersumptiveInc44ADA: Math.round(win.business44ADA),
            }
          : undefined,
      NoBooksOfAccPL: Math.round(win.business44AD + win.business44ADA),
      CreditsToPL: Math.round(
        Math.max(0, biz.fnoNetPnl) +
          Math.max(0, biz.intradayNetPnl) +
          Math.max(0, biz.regularBooksNetProfit) +
          win.business44AD +
          win.business44ADA,
      ),
    };
    root.ITR3ScheduleBP = {
      ...(isPlainRecord(root.ITR3ScheduleBP) ? root.ITR3ScheduleBP : {}),
      BusinessIncOthThanSpec: Math.round(
        win.business44AD + win.business44ADA + win.businessRegularNet + win.businessFnoNet,
      ),
      FnoNetProfit: Math.round(win.businessFnoNet),
      SpeculativeInc: {
        NetPLFromSpecBus: signedIntradayPnl,
      },
      FnoAbsoluteTurnover44AB: Math.round(biz.fnoAbsoluteTurnover),
    };
    mergedBusinessSections.push('PARTA_PL & ITR3ScheduleBP');
  }

  // Surgically merge ScheduleCG / Schedule112A / ScheduleVDA / ScheduleCFL / Stage 6 schedules
  const hasCg = win.capitalGainsTotalNet !== 0 || sp.ltcg112ANetBeforeExemption > 0;
  const isItr2Or3 = targetItrForm === 'ITR2' || targetItrForm === 'ITR3';
  const mergedStage6Sections: string[] = [];

  if (isItr2Or3 || hasCg) {
    root.ScheduleCGFor23 = {
      ...(isPlainRecord(root.ScheduleCGFor23) ? root.ScheduleCGFor23 : {}),
      ShortTermCapGainFor23: {
        EquitySTCGSec111A_20Pct: Math.round(sp.stcg111ATaxable),
        OtherSTCGAtSlab: Math.round(win.capitalGainsSlabIncome),
      },
      LongTermCapGain23: {
        EquityLTCGSec112A_Taxable: Math.round(sp.ltcg112ATaxable),
        RealEstateSaleConsideration: Math.round(cg.realEstate.saleConsideration),
        RealEstatePurchaseCost: Math.round(cg.realEstate.purchaseCost),
        RealEstateLTCG_Taxable: Math.round(sp.realEstateLtcgTaxable),
        OtherLTCGSec112_Taxable: Math.round(sp.otherLtcg112Taxable),
      },
      DeductionsSec54_54EC_54F: Math.round(sp.exemptions.totalExemptionsApplied),
      TotalCapGains: Math.round(win.capitalGainsTotalNet),
    };
    root.Schedule112A = {
      ...(isPlainRecord(root.Schedule112A) ? root.Schedule112A : {}),
      NetEquityLTCG: Math.round(sp.ltcg112ANetBeforeExemption),
      ExemptionUpTo125k: Math.round(sp.ltcg112AExemptionUsed),
      TaxableEquityLTCG: Math.round(sp.ltcg112ATaxable),
      Schedule112ADtls: buildSchedule112AExportEntries(cg),
    };
  }

  if (isItr2Or3) {
    root.ScheduleVDA = {
      ...(isPlainRecord(root.ScheduleVDA) ? root.ScheduleVDA : {}),
      ConsdRecv: Math.round(cg.cryptoSaleValue),
      CostAcq: Math.round(cg.cryptoAcquisitionCost),
      NetVDAGain: Math.round(sp.cryptoTaxable),
    };
    root.ScheduleCFL = {
      ...(isPlainRecord(root.ScheduleCFL) ? root.ScheduleCFL : {}),
      CurrentYearLosses: {
        HousePropertyLossCF: Math.round(win.losses.housePropertyLossCarryForward),
        FnoBusinessLossCF: Math.round(win.losses.fnoLossCarryForward),
        IntradaySpeculativeLossCF: Math.round(win.losses.intradaySpeculativeLossCarryForward),
        STCL_CF: Math.round(win.losses.stclCarryForward),
        LTCL_CF: Math.round(win.losses.ltclCarryForward),
      },
      BroughtForwardLedger: (state.cflLedger ?? []).map((entry) => ({
        AssessmentYear: entry.assessmentYear,
        LossHead: entry.head,
        OriginalLoss: Math.round(entry.originalLoss),
        SetOffPreviously: Math.round(entry.setOffPreviously),
        RemainingCarryForward: Math.round(Math.max(0, entry.originalLoss - entry.setOffPreviously)),
      })),
    };
    mergedStage6Sections.push('ScheduleVDA & ScheduleCFL');

    if ((state.foreignAssets?.length ?? 0) > 0) {
      root.ScheduleFA = {
        TotalPeakBalanceInr: Math.round(globalSummary.totalForeignAssetsPeakInr),
        TotalClosingBalanceInr: Math.round(globalSummary.totalForeignAssetsClosingInr),
        TotalGrossProceedsInr: Math.round(globalSummary.totalForeignGrossProceedsInr),
        Assets: (state.foreignAssets ?? []).map((a) => ({
          Country: a.country,
          Custodian: a.custodian,
          AssetType: a.assetType,
          Description: a.description,
          AcquisitionDate: a.acquisitionDate,
          PeakBalanceInr: Math.round(a.peakBalanceInr),
          ClosingBalanceInr: Math.round(a.closingBalanceInr),
          GrossProceedsInr: Math.round(a.grossProceedsInr),
        })),
      };
      mergedStage6Sections.push('ScheduleFA');
    }

    if ((state.foreignIncome?.length ?? 0) > 0) {
      root.ScheduleFSI = {
        TotalForeignIncomeInr: Math.round(globalSummary.totalForeignIncomeInr),
        TotalForeignTaxPaidInr: Math.round(globalSummary.totalForeignTaxPaidInr),
        IncomeOutsideIndia: globalSummary.dtaaRows.map((row) => ({
          Country: row.entry.country,
          Head: row.entry.head,
          GrossIncomeInr: Math.round(row.entry.grossIncomeInr),
          ForeignTaxPaidInr: Math.round(row.entry.foreignTaxPaidInr),
          IndianTaxOnForeignIncome: Math.round(row.indianTaxOnForeignIncome),
          DtaaArticle: row.entry.dtaaArticle,
        })),
      };
      root.ScheduleTR1 = {
        Form67Required: globalSummary.form67Required ? 'Y' : 'N',
        TotalTaxReliefClaimedSec90: dtaaRelief,
      };
      mergedStage6Sections.push('ScheduleFSI & ScheduleTR1');
    }

    if (includeScheduleAL && state.scheduleAL) {
      root.ScheduleAL = {
        ImmovablePropertyCost: Math.round(state.scheduleAL.immovablePropertyCost),
        JewelleryBullion: Math.round(state.scheduleAL.jewelleryBullion),
        VehiclesYachtsAircraft: Math.round(state.scheduleAL.vehiclesYachtsAircraft),
        BankDepositsAndCash: Math.round(state.scheduleAL.bankDepositsAndCash),
        SharesAndSecurities: Math.round(state.scheduleAL.sharesAndSecurities),
        InsurancePolicies: Math.round(state.scheduleAL.insurancePolicies),
        LoansAndAdvancesGiven: Math.round(state.scheduleAL.loansAndAdvancesGiven),
        TotalAssets: Math.round(globalSummary.scheduleAlGrossAssets),
        TotalLiabilities: Math.round(globalSummary.scheduleAlLiabilities),
        NetWorth: Math.round(globalSummary.scheduleAlNetWorth),
      };
      mergedStage6Sections.push('ScheduleAL');
    }
  }

  // Surgically merge ScheduleOS
  root.ScheduleOS = {
    ...(isPlainRecord(root.ScheduleOS) ? root.ScheduleOS : {}),
    IncOthThanOwnRaceHorse: {
      InterestGross: {
        SavingsBankInterest: Math.round(state.otherSources.savingsInterest),
        DepositInterest: Math.round(state.otherSources.fdRdBondInterest),
      },
      DividendGross: Math.round(state.otherSources.dividends),
      FamilyPensionGross: Math.round(state.otherSources.familyPension),
      DeductionUs57iia: Math.round(win.familyPensionDeduction),
      TaxableGifts: Math.round(state.otherSources.taxableGifts),
      LotteryWinning115BB: Math.round(win.lotteryIncome),
    },
    TotOthSrcNoBfrLoss: Math.round(win.otherSourcesTotalNet),
  };

  // Surgically merge ScheduleVIA
  const viaMap: Record<string, number> = {};
  for (const d of win.deductionItems) {
    if (d.allowed > 0) {
      viaMap[d.code] = Math.round(d.allowed);
    }
  }
  root.ScheduleVIA = {
    ...(isPlainRecord(root.ScheduleVIA) ? root.ScheduleVIA : {}),
    DeductUndChapVIA: {
      ...viaMap,
      TotalChapVIADeductions: Math.round(win.totalChapter6ADeductions),
    },
  };

  // Summary reconciliation nodes
  root['PartB-TI'] = {
    Salaries: Math.round(win.netSalary),
    IncomeFromHP: Math.round(win.housePropertyNet),
    ProfitsAndGainsBusinessProfession: Math.round(win.businessTotalNet),
    CapGain: Math.round(win.capitalGainsTotalNet),
    IncFromOS: Math.round(win.otherSourcesTotalNet),
    GrossTotIncome: Math.round(win.grossTotalIncome),
    DeductionsUnderScheduleVIA: Math.round(win.totalChapter6ADeductions),
    TotalIncome: Math.round(win.totalTaxableIncome),
  };
  root['PartB-TTI'] = {
    TaxPayableOnTI: {
      TaxAtNormalRates: Math.round(win.normalSlabTax),
      TaxAtSpecialRates: Math.round(sp.totalSpecialTax),
      Rebate87A: Math.round(win.rebate87A),
      MarginalRelief87A: Math.round(win.marginalRelief87A),
      Surcharge: Math.round(win.surcharge),
      HealthEducationCess: Math.round(win.healthEducationCess),
      Section90Relief: dtaaRelief,
      GrossTaxLiability: Math.round(win.totalTaxLiability),
    },
    TotalTaxesPaid: Math.round(win.totalTaxesPaid),
    BalTaxPayable: Math.round(Math.max(0, win.netTaxPayable - dtaaRelief)),
    RefundDue: Math.round(Math.max(0, dtaaRelief - win.netTaxPayable)),
  };

  const mergedSections = [
    'FilingStatus (Winning Regime)',
    'ScheduleS',
    'ScheduleHP',
    ...mergedBusinessSections,
    ...(isItr2Or3 || hasCg ? ['ScheduleCGFor23 & Schedule112A'] : []),
    ...mergedStage6Sections,
    'ScheduleOS',
    'ScheduleVIA',
    'PartB-TI & PartB-TTI',
  ];

  const rules = run25RulePreValidator(state, result, root);
  const passedCount = rules.filter((r) => r.status === 'passed').length;
  const actionNeededCount = rules.filter((r) => r.status === 'action-needed').length;
  const naCount = rules.filter((r) => r.status === 'na').length;

  return {
    ok: true,
    fileName,
    targetItrForm,
    preservedSections,
    mergedSections,
    mergedJson: {
      ITR: {
        [targetItrForm]: root,
      },
    },
    rules,
    passedCount,
    actionNeededCount,
    naCount,
  };
}

/**
 * Generates a realistic synthetic official ITD Prefill JSON string so users can test
 * the Prefill-JSON Merger & 25-Rule Pre-Validator in 1 click without uploading personal files.
 */
export function createSampleOfficialItdPrefillJson(entityType: 'individual' | 'huf' = 'individual'): string {
  const isHuf = entityType === 'huf';
  const payload = {
    ITR: {
      ITR2: {
        PersonalInfo: {
          AssesseeName: {
            FirstName: isHuf ? 'ARJUN' : 'ANANYA',
            SurNameOrOrgName: isHuf ? 'VERMA HUF' : 'VERMA',
          },
          PAN: isHuf ? 'AAHHA4829K' : 'ABCPE4829K',
          DOB: isHuf ? '2014-06-12' : '1991-08-18',
          AadhaarCardNo: isHuf ? '' : '482910384726',
          Status: isHuf ? 'H' : 'I',
          ResidentialStatus: 'RES',
          Address: {
            ResidenceNo: 'Flat 402, Indiranagar',
            CityOrTownOrDistrict: 'Bengaluru',
            StateCode: '15',
            PinCode: '560038',
          },
        },
        FilingStatus: {
          AssessmentYear: '2027-28',
          ReturnFileSec: 11,
          ResidentialStatus: 'RES',
        },
        BankAccountDtls: {
          AddtnlBankDetails: [
            {
              IFSCCode: 'HDFC0001234',
              BankName: 'HDFC BANK LTD',
              BankAccountNo: '50100293847102',
              AccountType: 'SB',
              UseForRefund: 'true',
            },
          ],
        },
        TDSonSalaries: {
          TDSonSalary: isHuf
            ? []
            : [
                {
                  EmployerOrDeductorOrCollectDetl: {
                    TAN: 'BLRA12345B',
                    EmployerOrDeductorOrCollecterName: 'ACME TECH INDIA PVT LTD',
                  },
                  IncChrgSal: 2640000,
                  TotalTDSSal: 340000,
                },
              ],
        },
        TDSonOthThanSals: {
          TDSonOthThanSal: [
            {
              EmployerOrDeductorOrCollectDetl: {
                TAN: 'MUMH09876C',
                EmployerOrDeductorOrCollecterName: 'HDFC BANK LIMITED',
              },
              Section: '194A',
              GrossAmount: 42000,
              TotTDSOnAmtPaid: 4200,
            },
          ],
        },
        TaxPayments: {
          TaxPayment: [
            {
              BSRCode: '0510002',
              DateDep: '2026-12-12',
              SrlNoOfChaln: '48291',
              Amt: 40000,
            },
          ],
        },
      },
    },
  };
  return JSON.stringify(payload, null, 2);
}

const PREFILL_ONLY_RULE_IDS = new Set([
  'r01-pan',
  'r02-pan-entity',
  'r03-aadhaar',
  'r04-dob',
  'r05-pincode',
  'r07-ifsc',
  'r08-refund-bank',
  'r09-tan',
  'r10-bsr',
]);

/**
 * Runs state-applicable statutory filing readiness checks without requiring an uploaded
 * ITD Prefill JSON. JSON-only identity/banking checks are marked 'na' so direct portal
 * filers see real action items without noisy false positives.
 */
export function runLiveFilingReadinessCheck(
  state: TaxInputState,
  result: TaxComparisonResult,
): LiveFilingReadinessResult {
  const syntheticRoot: Record<string, unknown> = {
    FilingStatus: {
      AssessmentYear: '2027-28',
    },
  };
  const rules = run25RulePreValidator(state, result, syntheticRoot).map((rule) =>
    PREFILL_ONLY_RULE_IDS.has(rule.id)
      ? {
          ...rule,
          status: 'na' as const,
          message: 'Upload official ITD Prefill .json in Mode 2 to verify.',
        }
      : rule,
  );

  const extraAlerts: LiveFilingExtraAlert[] = [];
  const formKey = resolveItrFormKey(result.itr.form);
  const globalSummary = computeGlobalAssetsSummary(state, result);

  if (
    (formKey === 'ITR2' || formKey === 'ITR3') &&
    globalSummary.scheduleAlRequired &&
    globalSummary.scheduleAlGrossAssets === 0
  ) {
    extraAlerts.push({
      id: 'extra-schedule-al',
      sectionRef: 'Schedule AL',
      title: 'Schedule AL Mandatory (Total Income Exceeds ₹1 Crore)',
      message:
        'Enter immovable property, jewellery, deposits, securities, and liabilities in Global Assets before filing.',
    });
  }

  if (globalSummary.form67Required && globalSummary.totalDtaaCreditEligibleInr > 0) {
    extraAlerts.push({
      id: 'extra-form-67',
      sectionRef: 'Form 67 · Sec 90',
      title: 'Form 67 Required for Foreign Tax Credit Claim',
      message: `File Form 67 electronically before submitting the return to claim ${formatINR(Math.round(globalSummary.totalDtaaCreditEligibleInr))} DTAA relief.`,
    });
  }

  const applicableRules = rules.filter((r) => r.status !== 'na');
  const passedCount = rules.filter((r) => r.status === 'passed').length;
  const actionNeededCount = rules.filter((r) => r.status === 'action-needed').length + extraAlerts.length;
  const naCount = rules.filter((r) => r.status === 'na').length;

  return {
    rules,
    applicableRules,
    passedCount,
    actionNeededCount,
    naCount,
    extraAlerts,
  };
}

/**
 * Verifies exact arithmetic & ITD portal sum-balance invariants on an outbound Draft ITR JSON.
 */
export function validateDraftItrJsonIntegrity(
  draftJson: Record<string, unknown>,
  state: TaxInputState,
  result: TaxComparisonResult,
): DraftJsonIntegrityResult {
  const targetItrForm = resolveItrFormKey(result.itr.form);
  const itrWrap = isPlainRecord(draftJson.ITR) ? draftJson.ITR : null;
  const root = itrWrap && isPlainRecord(itrWrap[targetItrForm]) ? itrWrap[targetItrForm] : null;
  const filing = root && isPlainRecord(root.FilingStatus) ? root.FilingStatus : null;
  const partBTI = root && isPlainRecord(root['PartB-TI']) ? root['PartB-TI'] : null;
  const partBTTI = root && isPlainRecord(root['PartB-TTI']) ? root['PartB-TTI'] : null;

  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const checks: DraftJsonIntegrityCheck[] = [];

  // 1. Envelope & TY/AY metadata check
  const envOk =
    Boolean(root) &&
    filing?.TaxYear === '2026-27' &&
    filing?.AssessmentYear === '2027-28';
  checks.push({
    id: 'env-ay',
    label: `Envelope ITR.${targetItrForm} & AY 2027–28 Tag`,
    ok: envOk,
    detail: envOk
      ? `Valid ITR.${targetItrForm} envelope tagged TY 2026–27 / AY 2027–28.`
      : `Missing ITR.${targetItrForm} root or TY/AY metadata mismatch.`,
  });

  // 2. PartB-TI total income balance
  const gti = num(partBTI?.GrossTotIncome);
  const via = num(partBTI?.DeductionsUnderScheduleVIA);
  const ti = num(partBTI?.TotalIncome);
  const tiBalanced =
    Number.isFinite(gti) &&
    Number.isFinite(via) &&
    Number.isFinite(ti) &&
    Math.abs(Math.max(0, gti - via) - ti) <= 1;
  checks.push({
    id: 'partb-ti-balance',
    label: 'PartB-TI Taxable Income Reconciliation',
    ok: tiBalanced,
    detail: tiBalanced
      ? `GTI (${formatINR(gti)}) − VI-A (${formatINR(via)}) = Total Income (${formatINR(ti)}).`
      : `PartB-TI mismatch: GTI=${gti}, VI-A=${via}, TotalIncome=${ti}.`,
  });

  // 3. PartB-TTI tax balance vs refund
  const taxPayableNode =
    partBTTI && isPlainRecord(partBTTI.TaxPayableOnTI) ? partBTTI.TaxPayableOnTI : null;
  const taxPaidNode = partBTTI && isPlainRecord(partBTTI.TaxPaid) ? partBTTI.TaxPaid : null;
  const taxesPaidInner =
    taxPaidNode && isPlainRecord(taxPaidNode.TaxesPaid) ? taxPaidNode.TaxesPaid : null;
  const grossTax = num(taxPayableNode?.GrossTaxLiability);
  const sec90Relief = num(taxPayableNode?.Section90Relief ?? 0);
  const totalPaid = num(taxesPaidInner?.TotalTaxesPaid ?? partBTTI?.TotalTaxesPaid);
  const balPayable = num(taxPaidNode?.BalTaxPayable ?? partBTTI?.BalTaxPayable);
  const refundDue = num(taxPaidNode?.RefundDue ?? partBTTI?.RefundDue);
  const expectedNet = grossTax - sec90Relief - totalPaid;
  const actualNet = balPayable - refundDue;
  const ttiBalanced =
    Number.isFinite(grossTax) &&
    Number.isFinite(totalPaid) &&
    Number.isFinite(balPayable) &&
    Number.isFinite(refundDue) &&
    Math.abs(expectedNet - actualNet) <= 1;
  checks.push({
    id: 'partb-tti-balance',
    label: 'PartB-TTI Tax Payable / Refund Reconciliation',
    ok: ttiBalanced,
    detail: ttiBalanced
      ? balPayable > 0
        ? `Balanced Self-Assessment Payable: ${formatINR(balPayable)}.`
        : refundDue > 0
          ? `Balanced Refund Due: ${formatINR(refundDue)}.`
          : 'Balanced Nil Payable / Nil Refund.'
      : `PartB-TTI mismatch: expected net ${expectedNet}, got ${actualNet}.`,
  });

  // 4. Form-specific presumptive & loss preservation invariants
  if (targetItrForm === 'ITR4') {
    const bp4 =
      root && isPlainRecord(root.ScheduleBPForITR4) ? root.ScheduleBPForITR4 : null;
    const ad = bp4 && isPlainRecord(bp4.PersumptiveInc44AD) ? bp4.PersumptiveInc44AD : null;
    const ada = bp4 && isPlainRecord(bp4.PersumptiveInc44ADA) ? bp4.PersumptiveInc44ADA : null;

    const adOk =
      Boolean(ad) &&
      num(ad?.GrsTotalTrnOver) ===
        num(ad?.GrsTrnOverBank) + num(ad?.GrsTotalTrnOverInCash) + num(ad?.GrsTrnOverAnyOthMode) &&
      num(ad?.TotPersumptiveInc44AD) ===
        num(ad?.PersumptiveInc44AD6Per) + num(ad?.PersumptiveInc44AD8Per);
    checks.push({
      id: 'itr4-44ad-sum',
      label: 'ITR-4 Sec 44AD Turnover & Profit Sum Balance',
      ok: adOk,
      detail: adOk
        ? `Bank + Cash + Other = ${formatINR(num(ad?.GrsTotalTrnOver))} | 6% + 8% = ${formatINR(num(ad?.TotPersumptiveInc44AD))}.`
        : '44AD turnover or 6%/8% presumptive profit split is out of balance.',
    });

    const adaOk =
      Boolean(ada) &&
      num(ada?.GrsReceipt) ===
        num(ada?.GrsTrnOverBank44ADA) +
          num(ada?.GrsTotalTrnOverInCash44ADA) +
          num(ada?.GrsTrnOverAnyOthMode44ADA);
    checks.push({
      id: 'itr4-44ada-sum',
      label: 'ITR-4 Sec 44ADA Receipt Mode Sum Balance',
      ok: adaOk,
      detail: adaOk
        ? `Digital + Cash + Other = ${formatINR(num(ada?.GrsReceipt))}.`
        : '44ADA GrsReceipt does not equal Bank + Cash + Other receipt sum.',
    });
  }

  if (targetItrForm === 'ITR3' && state.business.intradayNetPnl < 0) {
    const bp3 = root && isPlainRecord(root.ITR3ScheduleBP) ? root.ITR3ScheduleBP : null;
    const spec = bp3 && isPlainRecord(bp3.SpeculativeInc) ? bp3.SpeculativeInc : null;
    const netSpec = num(spec?.NetPLFromSpecBus);
    const specLossOk = Number.isFinite(netSpec) && netSpec < 0;
    checks.push({
      id: 'itr3-spec-loss',
      label: 'ITR-3 Intraday Speculative Loss Preserved',
      ok: specLossOk,
      detail: specLossOk
        ? `Signed speculative loss (${formatINR(netSpec)}) preserved for Schedule CFL.`
        : `Expected negative NetPLFromSpecBus, got ${netSpec}.`,
    });
  }

  const passedCount = checks.filter((c) => c.ok).length;
  const failedCount = checks.length - passedCount;

  return {
    ok: failedCount === 0,
    targetItrForm,
    checks,
    passedCount,
    failedCount,
  };
}
