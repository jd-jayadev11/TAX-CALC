// ============================================================================
// ITD AY 2026-27 SIGNED PAYLOAD & ADAPTIVE AUTOFILL ENGINE (V5.2)
// Backward-compatible with FilingCopilotModule & MockItdPortalSandbox
// ============================================================================

import {
  ControlKind,
  ItrFormType,
  isFormulaOnlyControl,
  resolvePortalOptionCandidates,
} from './itdSchemaRegistry';
import type { SignedAutofillEntry } from './legacyAutofillEngine';

export interface AutofillEntryV5 {
  id: string;
  scheduleKey: string;
  kind: ControlKind;
  value: string | boolean;
  label?: string;
  labelHints?: string[];
  subformGateId?: string;
  subformSaveId?: string;
  arrayBasePath?: string;
  rowIndex?: number;
}

export interface StructuredItr1Payload {
  personalInfo: {
    employerCategory: string;
    filingSectionRadioId: string;
    receiptNo: string;
    origRetFiledDate: string;
    optOutNewTaxRegime: 'Y' | 'N';
    asseseeRepFlg: 'Y' | 'N';
    useFirstBankForRefund: boolean;
    contact: {
      confirmSecondaryAddressOnly: boolean;
      secondaryAddSame: 'Y' | 'N';
      updateFullContact: boolean;
      mobileNo: string;
      email: string;
      residenceNo: string;
      residenceName: string;
      roadOrStreet: string;
      localityOrArea: string;
      cityOrTownOrDistrict: string;
      stateCodeText: string;
      pinCode: string;
    };
  };
  grossTotalIncome: {
    salary: {
      enabled: boolean;
      salary17_1: string;
      perquisites17_2: string;
      profits17_3: string;
      exemptAllowances: Array<{ natureText: string; amount: string }>;
    };
    houseProperty: {
      enabled: boolean;
      address: string;
      city: string;
      stateText: string;
      countryText: string;
      pinCode: string;
      propertyOwnerText: string;
      coOwnedText: string;
      typeOfPropertyText: string;
      tenantName: string;
      tenantPan: string;
      grossRent: string;
      unrealizedRent: string;
      localTaxes: string;
      arrearsRent: string;
      loanDetails: {
        hasLoan: boolean;
        loanTakenFromText: string;
        bankName: string;
        loanAccountNo: string;
        sanctionDate: string;
        totalLoanAmt: string;
        outstandingAmt: string;
        interest24b: string;
      };
    };
    otherSources: Array<{ natureText: string; amount: string }>;
    exemptIncome: Array<{ categoryText: string; subCategoryText: string; amount: string }>;
    ltcg112A: {
      enabled: boolean;
      totSaleConsideration: string;
      totCostOfAcquisition: string;
    };
  };
  totalDeductions: {
    sec80CCD2: string;
  };
  taxPaid: {
    tds1Salary: Array<{
      tan: string;
      deductorName: string;
      incomeChargeable: string;
      taxDeducted: string;
    }>;
    tds2OtherThanSalary: Array<{
      tan: string;
      deductorName: string;
      sectionText: string;
      grossReceipt: string;
      deductedYearText: string;
      taxDeducted: string;
      taxClaimed: string;
    }>;
    tds3Tenant: Array<{
      tenantPan: string;
      tenantAadhaar: string;
      tenantName: string;
      sectionText: string;
      grossReceipt: string;
      deductedYearText: string;
      taxDeducted: string;
      taxClaimed: string;
    }>;
    tcs: Array<{
      tan: string;
      collectorName: string;
      grossPayment: string;
      collectedYearText: string;
      taxCollected: string;
      tcsClaimed: string;
    }>;
    challanPayments: Array<{
      bsrCode: string;
      dateOfDeposit: string;
      challanSerialNo: string;
      amount: string;
    }>;
  };
  taxLiability: {
    reliefSection89: string;
  };
}

export interface StructuredItr4Payload {
  personalInfo: {
    employerCategory: string;
    filingSectionRadioId: string;
    receiptNo: string;
    origRetFiledDate: string;
    form10IEAEarlierAY: 'Y' | 'N' | 'NA';
    form10IEACurrAY: 'Y' | 'N';
    form10IEADate: string;
    form10IEAAckNo: string;
    asseseeRepFlg: 'Y' | 'N';
    useFirstBankForRefund: boolean;
  };
  grossTotalIncome: {
    business: {
      enabled: boolean;
      sec44AD?: {
        nameOfBusiness: string;
        codeAD: string;
        description: string;
        turnoverBank: string;
        turnoverCash: string;
        turnoverOther: string;
        income6Per: string;
        income8Per: string;
      };
      sec44ADA?: {
        nameOfBusiness: string;
        codeADA: string;
        description: string;
        receiptsBank: string;
        receiptsCash: string;
        receiptsOther: string;
        presumptiveIncome: string;
      };
      sec44AE?: {
        nameOfBusiness: string;
        codeAE: string;
        description: string;
        carriages: Array<{
          regNumber: string;
          ownedLeasedHired: string;
          tonnageMt: string;
          holdingMonths: string;
          presumptiveIncome: string;
        }>;
      };
    };
    salary: {
      enabled: boolean;
      natureOfSalary17_1: string;
      perquisites17_2: string;
      profits17_3: string;
      exemptAllowances: Array<{ natureText: string; amount: string }>;
    };
    houseProperty: StructuredItr1Payload['grossTotalIncome']['houseProperty'];
    otherSources: Array<{ natureText: string; amount: string }>;
  };
  disclosureExemptIncome: {
    enabled: boolean;
    particulars?: {
      ownCapital: string;
      securedLoans: string;
      unsecuredLoans: string;
      advances: string;
      sundryCreditors: string;
      otherLiabilities: string;
      fixedAssets: string;
      investments: string;
      inventories: string;
      sundryDebtors: string;
      bankBalance: string;
      cashInHand: string;
      loansAndAdvances: string;
      otherAssets: string;
    };
    gstTurnovers: Array<{ gstinNo: string; turnover: string }>;
    exemptIncome: Array<{ categoryText: string; subCategoryText: string; amount: string }>;
  };
  ltcg112A: {
    enabled: boolean;
    totSaleConsideration: string;
    totCostOfAcquisition: string;
  };
  totalDeductions: {
    sec80CCD2: string;
  };
  taxPaid: {
    tds1Salary: Array<{
      tan: string;
      deductorName: string;
      incomeChargeable: string;
      taxDeducted: string;
    }>;
    tds2OtherThanSalary: Array<{
      tan: string;
      sectionText: string;
      deductedYearText: string;
      broughtFwdTds: string;
      taxDeducted: string;
      taxClaimed: string;
      grossReceipt: string;
      headOfIncomeText: string;
    }>;
    tds3Tenant: Array<{
      tenantPan: string;
      sectionText: string;
      deductedYearText: string;
      broughtFwdTds: string;
      taxDeducted: string;
      taxClaimed: string;
      grossReceipt: string;
      headOfIncomeText: string;
    }>;
    tcs: Array<{
      tan: string;
      collectorName: string;
      amtFrom26AS: string;
      taxCollected: string;
      tcsClaimed: string;
    }>;
    challanPayments: Array<{
      bsrCode: string;
      dateOfDeposit: string;
      challanSerialNo: string;
      amount: string;
    }>;
  };
  taxLiability: {
    reliefSection89: string;
  };
}

export interface TaxCalcPayloadV5 {
  schemaVersion: '5.2.0';
  generatedAt: string;
  assessmentYear: string;
  itrType: ItrFormType;
  regime: 'NEW' | 'OLD';
  taxpayerPan?: string;
  entries: AutofillEntryV5[];
  structuredItr1?: StructuredItr1Payload;
  structuredItr4?: StructuredItr4Payload;
  scheduleTotals?: Record<string, number>;
  signature: {
    algorithm: 'FNV1A-DJB2-XOR-V5';
    entryCount: number;
    checksum: string;
  };
}

// ----------------------------------------------------------------------------
// 1. DETERMINISTIC CHECKSUM SIGNER & VERIFIER
// ----------------------------------------------------------------------------
function computePayloadChecksum(entries: AutofillEntryV5[], itrType: string, ay: string): string {
  const canonical = JSON.stringify({
    ay,
    itrType,
    entries: entries.map((e) => ({
      id: e.id,
      s: e.scheduleKey,
      k: e.kind,
      v: String(e.value),
    })),
  });

  let fnv = 0x811c9dc5;
  let djb2 = 5381;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    fnv ^= ch;
    fnv = Math.imul(fnv, 0x01000193) >>> 0;
    djb2 = ((djb2 << 5) + djb2 + ch) >>> 0;
  }

  const xorHex = ((fnv ^ djb2) >>> 0).toString(16).padStart(8, '0');
  return `${fnv.toString(16).padStart(8, '0')}-${djb2.toString(16).padStart(8, '0')}-${xorHex}`;
}

export function verifyAutofillPayloadSignature(payload: TaxCalcPayloadV5): boolean {
  if (!payload || !Array.isArray(payload.entries) || !payload.signature) return false;
  if (payload.signature.entryCount !== payload.entries.length) return false;
  const expected = computePayloadChecksum(payload.entries, payload.itrType, payload.assessmentYear);
  return expected === payload.signature.checksum;
}

// ----------------------------------------------------------------------------
// 2. LIVE-TESTED DEFAULT ITR-1 SAMPLE PAYLOAD (AY 2026-27)
// ----------------------------------------------------------------------------
export function getSampleItr1StructuredPayload(): StructuredItr1Payload {
  return {
    personalInfo: {
      employerCategory: 'Others',
      filingSectionRadioId: '139_5',
      receiptNo: '741937980180726',
      origRetFiledDate: '18-Jul-2026',
      optOutNewTaxRegime: 'N',
      asseseeRepFlg: 'N',
      useFirstBankForRefund: true,
      contact: {
        confirmSecondaryAddressOnly: true,
        secondaryAddSame: 'Y',
        updateFullContact: false,
        mobileNo: '9876543210',
        email: 'sample.taxpayer@example.com',
        residenceNo: 'No 12',
        residenceName: 'Lakshmi Narayana Apartments',
        roadOrStreet: 'GST Road',
        localityOrArea: 'Chromepet',
        cityOrTownOrDistrict: 'Chennai',
        stateCodeText: '29-Tamil Nadu',
        pinCode: '600044',
      },
    },
    grossTotalIncome: {
      salary: {
        enabled: true,
        salary17_1: '1450000',
        perquisites17_2: '50000',
        profits17_3: '0',
        exemptAllowances: [],
      },
      houseProperty: {
        enabled: true,
        address: 'Plot 45, 2nd Cross Street, Tambaram',
        city: 'Chennai',
        stateText: '29-Tamil Nadu',
        countryText: '91-INDIA',
        pinCode: '600045',
        propertyOwnerText: 'Self',
        coOwnedText: 'No',
        typeOfPropertyText: 'Let Out',
        tenantName: 'Arun Kumar',
        tenantPan: '',
        grossRent: '240000',
        unrealizedRent: '0',
        localTaxes: '12000',
        arrearsRent: '0',
        loanDetails: {
          hasLoan: true,
          loanTakenFromText: 'Bank',
          bankName: 'State Bank of India',
          loanAccountNo: '30987654321',
          sanctionDate: '15-May-2022',
          totalLoanAmt: '3500000',
          outstandingAmt: '2850000',
          interest24b: '185000',
        },
      },
      otherSources: [
        { natureText: 'Interest from Saving Bank Account', amount: '14500' },
        { natureText: 'Interest from Deposit(Bank/Post Office/Cooperative Society)', amount: '38000' },
      ],
      exemptIncome: [
        {
          categoryText: 'Sums received from policies/contributions such as LIC/NPS/PF/Sukanya Samriddhi Yojana',
          subCategoryText: '10(10D)',
          amount: '25000',
        },
      ],
      ltcg112A: {
        enabled: true,
        totSaleConsideration: '210000',
        totCostOfAcquisition: '135000',
      },
    },
    totalDeductions: {
      sec80CCD2: '85000',
    },
    taxPaid: {
      tds1Salary: [
        {
          tan: 'CHEN12345A',
          deductorName: 'ACME TECH SOLUTIONS PVT LTD',
          incomeChargeable: '1425000',
          taxDeducted: '135000',
        },
      ],
      tds2OtherThanSalary: [
        {
          tan: 'MUMS98765B',
          deductorName: 'HDFC BANK LTD',
          sectionText: '194A',
          grossReceipt: '38000',
          deductedYearText: '2025-26',
          taxDeducted: '3800',
          taxClaimed: '3800',
        },
      ],
      tds3Tenant: [
        {
          tenantPan: 'ABCDE1234F',
          tenantAadhaar: '',
          tenantName: 'ARUN KUMAR',
          sectionText: '194IB',
          grossReceipt: '240000',
          deductedYearText: '2025-26',
          taxDeducted: '4800',
          taxClaimed: '4800',
        },
      ],
      tcs: [
        {
          tan: 'MUMT54321C',
          collectorName: 'SAMPLE AUTO DEALERS LTD',
          grossPayment: '1100000',
          collectedYearText: '2025-26',
          taxCollected: '11000',
          tcsClaimed: '11000',
        },
      ],
      challanPayments: [
        {
          bsrCode: '0510308',
          dateOfDeposit: '15-Mar-2026',
          challanSerialNo: '04512',
          amount: '10000',
        },
      ],
    },
    taxLiability: {
      reliefSection89: '0',
    },
  };
}

// ----------------------------------------------------------------------------
// 3. MAP WEB APP TAX STATE -> STRUCTURED ITR-1 + GENERIC ENTRIES (ITR-1..4)
// ----------------------------------------------------------------------------
// TEMPORARY PORTAL TESTING FLAG: Set to false when the new AY portal opens for original 139(1) filings.
export const TEST_FORCE_REVISED_139_5 = true;

export function createEmptyStructuredItr1Payload(): StructuredItr1Payload {
  return {
    personalInfo: {
      employerCategory: 'Others',
      filingSectionRadioId: TEST_FORCE_REVISED_139_5 ? '139_5' : '139_1',
      receiptNo: TEST_FORCE_REVISED_139_5 ? '741937980180726' : '',
      origRetFiledDate: TEST_FORCE_REVISED_139_5 ? '18-Jul-2026' : '',
      optOutNewTaxRegime: 'N',
      asseseeRepFlg: 'N',
      useFirstBankForRefund: true,
      contact: {
        confirmSecondaryAddressOnly: true,
        secondaryAddSame: 'Y',
        updateFullContact: false,
        mobileNo: '',
        email: '',
        residenceNo: '',
        residenceName: '',
        roadOrStreet: '',
        localityOrArea: '',
        cityOrTownOrDistrict: '',
        stateCodeText: '29-Tamil Nadu',
        pinCode: '',
      },
    },
    grossTotalIncome: {
      salary: {
        enabled: false,
        salary17_1: '0',
        perquisites17_2: '0',
        profits17_3: '0',
        exemptAllowances: [],
      },
      houseProperty: {
        enabled: false,
        address: '',
        city: '',
        stateText: '',
        countryText: '91-INDIA',
        pinCode: '',
        propertyOwnerText: 'Self',
        coOwnedText: 'No',
        typeOfPropertyText: 'Self Occupied',
        tenantName: '',
        tenantPan: '',
        grossRent: '0',
        unrealizedRent: '0',
        localTaxes: '0',
        arrearsRent: '0',
        loanDetails: {
          hasLoan: false,
          loanTakenFromText: 'Bank',
          bankName: '',
          loanAccountNo: '',
          sanctionDate: '',
          totalLoanAmt: '0',
          outstandingAmt: '0',
          interest24b: '0',
        },
      },
      otherSources: [],
      exemptIncome: [],
      ltcg112A: {
        enabled: false,
        totSaleConsideration: '0',
        totCostOfAcquisition: '0',
      },
    },
    totalDeductions: {
      sec80CCD2: '0',
    },
    taxPaid: {
      tds1Salary: [],
      tds2OtherThanSalary: [],
      tds3Tenant: [],
      tcs: [],
      challanPayments: [],
    },
    taxLiability: {
      reliefSection89: '0',
    },
  };
}

export function convertLegacyEntriesToV5(
  legacyEntries?: ReadonlyArray<SignedAutofillEntry>,
): AutofillEntryV5[] {
  if (!Array.isArray(legacyEntries) || legacyEntries.length === 0) return [];
  const seen = new Set<string>();
  const out: AutofillEntryV5[] = [];
  for (const e of legacyEntries) {
    if (!e || !e.fieldId || seen.has(e.fieldId)) continue;
    if (e.value === '' || e.value === undefined || e.value === null) continue;
    seen.add(e.fieldId);
    const kind: ControlKind =
      e.fieldType === 'currency' || e.fieldType === 'number'
        ? 'number'
        : e.fieldType === 'select'
          ? 'select'
          : e.fieldType === 'radio'
            ? 'radio'
            : e.fieldType === 'date'
              ? 'date'
              : 'text';
    const labelHints = [e.label, e.sectionHint].filter((v): v is string => Boolean(v && v.trim()));
    out.push({
      id: e.fieldId,
      scheduleKey: e.scheduleKey,
      kind,
      value: String(e.value),
      label: e.label,
      labelHints: labelHints.length > 0 ? labelHints : undefined,
      subformGateId: e.parentGateDomId || e.addGateDomId,
    });
  }
  return out;
}

function cleanAmount(val: unknown): string {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '';
  return String(Math.round(num));
}

function normalizeEmployerCategory(raw?: string): string {
  if (!raw) return 'Others';
  const candidates = resolvePortalOptionCandidates(raw);
return candidates[0] || 'Others';
}
export function mapAppStateToStructuredItr1(state?: Record<string, any>): StructuredItr1Payload {
const safeState = state && typeof state === 'object' ? state : {};
const base = createEmptyStructuredItr1Payload();
const sal = safeState.salary || safeState.income?.salary || {};
const hp = safeState.houseProperty || safeState.income?.houseProperty || {};
const os = safeState.otherSources || safeState.income?.otherSources || {};
const ded = safeState.deductions || {};
const tax = safeState.taxesPaid || safeState.taxPaid || {};
const profile = safeState.profile || safeState.personalInfo || {};
// Personal Info
if (profile.employerCategory) {
base.personalInfo.employerCategory = normalizeEmployerCategory(profile.employerCategory);
}
if (profile.filingSection === '139(1)' || profile.filingSectionRadioId === '139_1') {
base.personalInfo.filingSectionRadioId = '139_1';
} else if (profile.filingSection === '139(4)' || profile.filingSectionRadioId === '139_4') {
base.personalInfo.filingSectionRadioId = '139_4';
} else if (profile.filingSection === '139(5)' || profile.filingSectionRadioId === '139_5') {
base.personalInfo.filingSectionRadioId = '139_5';
}
if (profile.receiptNo) base.personalInfo.receiptNo = String(profile.receiptNo);
if (profile.origRetFiledDate) base.personalInfo.origRetFiledDate = String(profile.origRetFiledDate);
if (safeState.regime === 'OLD' || profile.optOutNewTaxRegime === 'Y') {
base.personalInfo.optOutNewTaxRegime = 'Y';
} else if (safeState.regime === 'NEW' || profile.optOutNewTaxRegime === 'N') {
base.personalInfo.optOutNewTaxRegime = 'N';
}
// Salary (supports both generic state.salary and TaxInputState.employers[])
const employersArr = Array.isArray(safeState.employers) ? safeState.employers : [];
const emp17_1 = employersArr.reduce((acc: number, e: any) => acc + Number(e?.basicDa || 0) + Number(e?.hraReceived || 0) + Number(e?.ltaReceived || 0) + Number(e?.specialAllowances || 0), 0);
const emp17_2 = employersArr.reduce((acc: number, e: any) => acc + Number(e?.perquisites || 0), 0);
const emp17_3 = employersArr.reduce((acc: number, e: any) => acc + Number(e?.profitsInLieu || 0), 0);
const empLtaExempt = employersArr.reduce((acc: number, e: any) => acc + Number(e?.ltaExempt || 0), 0);
const empProfTax = employersArr.reduce((acc: number, e: any) => acc + Number(e?.professionalTax || 0), 0);
const empSec10 = employersArr.flatMap((e: any) =>
  Array.isArray(e?.sec10Allowances)
    ? e.sec10Allowances
        .filter((r: any) => Number(r?.amount) > 0 && r?.natureDesc)
        .map((r: any) => ({ natureText: String(r.natureDesc), amount: cleanAmount(r.amount) }))
    : [],
);
const empNps = employersArr.reduce((acc: number, e: any) => acc + Number(e?.employerNps || 0), 0);

const s17_1 = cleanAmount(sal.grossSalary ?? sal.basicSalary ?? sal.salary17_1 ?? (emp17_1 > 0 ? emp17_1 : undefined));
const s17_2 = cleanAmount(sal.perquisites ?? sal.perquisites17_2 ?? (emp17_2 > 0 ? emp17_2 : undefined));
const s17_3 = cleanAmount(sal.profitsInLieu ?? sal.profits17_3 ?? (emp17_3 > 0 ? emp17_3 : undefined));
const sHraExempt = cleanAmount(sal.hraExempt ?? safeState.hraExempt);
const sLtaExempt = cleanAmount(sal.ltaExempt ?? (empLtaExempt > 0 ? empLtaExempt : undefined));
const sProfTax = cleanAmount(sal.profTax16iii ?? sal.profTax ?? sal.professionalTax ?? (empProfTax > 0 ? empProfTax : undefined));
if (s17_1 || s17_2 || s17_3 || sHraExempt || sLtaExempt || sProfTax || empSec10.length > 0) {
base.grossTotalIncome.salary.enabled = true;
base.grossTotalIncome.salary.salary17_1 = s17_1 || '0';
base.grossTotalIncome.salary.perquisites17_2 = s17_2 || '0';
base.grossTotalIncome.salary.profits17_3 = s17_3 || '0';
if (empSec10.length > 0) base.grossTotalIncome.salary.exemptAllowances = empSec10;
}
// House Property (supports both generic state.houseProperty and TaxInputState.properties[])
const firstProp = Array.isArray(safeState.properties) && safeState.properties.length > 0 ? safeState.properties[0] : null;
const hpSource = Object.keys(hp).length > 0 ? hp : (firstProp || {});
const hpRent = cleanAmount(hpSource.letOutGrossRent ?? hpSource.grossRent ?? hpSource.annualLetableValue ?? hpSource.grossAnnualRent);
const hpInterest = cleanAmount(
  hpSource.selfOccupiedInterest24b ??
  hpSource.letOutInterest24b ??
  hpSource.interest24b ??
  hpSource.loanInterest ??
  hpSource.interestOnLoan ??
  hpSource.loan24b?.interestUs24B ??
  hpSource.homeLoanInterest,
);
const hpMunicipalTax = cleanAmount(hpSource.letOutMunicipalTax ?? hpSource.municipalTaxes ?? hpSource.localTaxes);
if (hpRent || hpInterest || hpMunicipalTax) {
base.grossTotalIncome.houseProperty.enabled = true;
if (hpSource.address || hpSource.addrDetail) base.grossTotalIncome.houseProperty.address = String(hpSource.address || hpSource.addrDetail);
if (hpSource.city) base.grossTotalIncome.houseProperty.city = String(hpSource.city);
if (hpSource.stateCode) base.grossTotalIncome.houseProperty.stateText = String(hpSource.stateCode);
if (hpSource.countryCode) base.grossTotalIncome.houseProperty.countryText = String(hpSource.countryCode);
if (hpSource.pinCode) base.grossTotalIncome.houseProperty.pinCode = String(hpSource.pinCode);
if (hpSource.propertyOwner) base.grossTotalIncome.houseProperty.propertyOwnerText = String(hpSource.propertyOwner);
if (hpSource.coOwned) base.grossTotalIncome.houseProperty.coOwnedText = String(hpSource.coOwned);
if (hpRent || hpMunicipalTax) {
base.grossTotalIncome.houseProperty.typeOfPropertyText = String(hpSource.propertyType || 'Let Out');
base.grossTotalIncome.houseProperty.grossRent = hpRent || '0';
base.grossTotalIncome.houseProperty.unrealizedRent = cleanAmount(hpSource.rentNotRealized) || '0';
base.grossTotalIncome.houseProperty.localTaxes = hpMunicipalTax || '0';
base.grossTotalIncome.houseProperty.arrearsRent = cleanAmount(hpSource.arrearsUnrealizedRentRcvd) || '0';
if (hpSource.tenantName || hpSource.tenant?.name) base.grossTotalIncome.houseProperty.tenantName = String(hpSource.tenantName || hpSource.tenant?.name);
if (hpSource.tenant?.pan) base.grossTotalIncome.houseProperty.tenantPan = String(hpSource.tenant.pan);
} else {
base.grossTotalIncome.houseProperty.typeOfPropertyText = 'Self Occupied';
}
if (hpInterest) {
base.grossTotalIncome.houseProperty.loanDetails.hasLoan = true;
base.grossTotalIncome.houseProperty.loanDetails.interest24b = hpInterest;
if (hpSource.loan24b?.loanTakenFrom) base.grossTotalIncome.houseProperty.loanDetails.loanTakenFromText = String(hpSource.loan24b.loanTakenFrom);
if (hpSource.bankName || hpSource.loan24b?.bankOrInstnName) base.grossTotalIncome.houseProperty.loanDetails.bankName = String(hpSource.bankName || hpSource.loan24b?.bankOrInstnName);
if (hpSource.loanAccountNo || hpSource.loan24b?.loanAccountNo) base.grossTotalIncome.houseProperty.loanDetails.loanAccountNo = String(hpSource.loanAccountNo || hpSource.loan24b?.loanAccountNo);
if (hpSource.loan24b?.sanctionDate) base.grossTotalIncome.houseProperty.loanDetails.sanctionDate = String(hpSource.loan24b.sanctionDate);
if (hpSource.loan24b?.totalLoanAmt) base.grossTotalIncome.houseProperty.loanDetails.totalLoanAmt = cleanAmount(hpSource.loan24b.totalLoanAmt) || '0';
if (hpSource.loan24b?.outstandingAmt) base.grossTotalIncome.houseProperty.loanDetails.outstandingAmt = cleanAmount(hpSource.loan24b.outstandingAmt) || '0';
} else {
base.grossTotalIncome.houseProperty.loanDetails.hasLoan = false;
}
}
// Other Sources
const savingsAmt = cleanAmount(os.savingsInterest);
const fdAmt = cleanAmount(os.fdInterest ?? os.depositInterest ?? os.fdRdBondInterest);
const itRefundAmt = cleanAmount(os.itRefundInterest);
const familyPensionAmt = cleanAmount(os.familyPension);
const dividendAmt = cleanAmount(os.dividends ?? os.dividendIncome);
const otherAmt = cleanAmount(os.otherInterest);
const giftsAmt = cleanAmount(os.taxableGifts);
if (savingsAmt || fdAmt || itRefundAmt || familyPensionAmt || dividendAmt || otherAmt || giftsAmt) {
const items: Array<{ natureText: string; amount: string }> = [];
if (savingsAmt) items.push({ natureText: 'Interest from Saving Bank Account', amount: savingsAmt });
if (fdAmt) items.push({ natureText: 'Interest from Deposit(Bank/Post Office/Cooperative Society)', amount: fdAmt });
if (itRefundAmt) items.push({ natureText: 'Interest from Income Tax Refund', amount: itRefundAmt });
if (familyPensionAmt) items.push({ natureText: 'Family pension', amount: familyPensionAmt });
if (dividendAmt) items.push({ natureText: 'Dividend', amount: dividendAmt });
if (otherAmt) items.push({ natureText: 'Any Other', amount: otherAmt });
if (giftsAmt) items.push({ natureText: 'Any Other', amount: giftsAmt });
base.grossTotalIncome.otherSources = items;
}
// Exempt Income & LTCG 112A
const exRows = Array.isArray(safeState.business?.exemptIncomeRows) ? safeState.business.exemptIncomeRows : [];
if (exRows.length > 0) {
base.grossTotalIncome.exemptIncome = exRows
  .filter((r: any) => Number(r?.amount) > 0)
  .map((r: any) => ({
    categoryText: String(r.category || ''),
    subCategoryText: String(r.subCategory || ''),
    amount: cleanAmount(r.amount),
  }));
} else {
const exemptAmt = cleanAmount(safeState.exemptIncome ?? os.exemptIncome);
if (exemptAmt) {
base.grossTotalIncome.exemptIncome = [
{
categoryText: 'Sums received from policies/contributions such as LIC/NPS/PF/Sukanya Samriddhi Yojana',
subCategoryText: '10(10D)',
amount: exemptAmt,
},
];
}
}
const ltcgSale = cleanAmount(safeState.capitalGains?.ltcg112aSale ?? safeState.capitalGains?.ltcg112ATotalSaleConsideration ?? safeState.ltcg112A?.saleConsideration);
const ltcgCost = cleanAmount(safeState.capitalGains?.ltcg112aCost ?? safeState.capitalGains?.ltcg112ATotalCostOfAcquisition ?? safeState.ltcg112A?.costOfAcquisition);
const ltcgGainRaw = Number(safeState.capitalGains?.ltcg112A ?? 0);
if (ltcgSale || ltcgCost) {
base.grossTotalIncome.ltcg112A = {
enabled: true,
totSaleConsideration: ltcgSale || '0',
totCostOfAcquisition: ltcgCost || '0',
};
} else if (Number.isFinite(ltcgGainRaw) && ltcgGainRaw > 0) {
base.grossTotalIncome.ltcg112A = {
enabled: true,
totSaleConsideration: cleanAmount(ltcgGainRaw) || '0',
totCostOfAcquisition: '0',
};
}
// Deductions
const ccd2 = cleanAmount(ded.sec80CCD2 ?? ded.npsEmployer ?? (empNps > 0 ? empNps : undefined));
if (ccd2) {
base.totalDeductions.sec80CCD2 = ccd2;
}
// Tax Paid (prefer structured rows when present in TaxInputState; zero fake sample TANs/challans)
if (Array.isArray(tax.tds1Rows) && tax.tds1Rows.length > 0) {
base.taxPaid.tds1Salary = tax.tds1Rows.map((r: any) => ({
  tan: String(r.tan || ''),
  deductorName: String(r.employerName || ''),
  incomeChargeable: cleanAmount(r.incomeChargeableSal) || '0',
  taxDeducted: cleanAmount(r.tdsDeducted) || '0',
}));
} else {
const tdsSal = cleanAmount(tax.tdsSalary ?? tax.tds1);
if (tdsSal) {
base.taxPaid.tds1Salary = [
{
tan: String(tax.tdsDeductorTan || tax.employerTan || ''),
deductorName: String(tax.tdsDeductorName || tax.employerName || ''),
incomeChargeable: base.grossTotalIncome.salary.salary17_1,
taxDeducted: tdsSal,
},
];
}
}
if (Array.isArray(tax.tds2Rows) && tax.tds2Rows.length > 0) {
base.taxPaid.tds2OtherThanSalary = tax.tds2Rows.map((r: any) => ({
  tan: String(r.tan || ''),
  deductorName: String(r.deductorName || ''),
  sectionText: String(r.tdsSection || '194A'),
  grossReceipt: cleanAmount(r.grossReceipt) || '0',
  deductedYearText: String(r.deductedYr || '2025-26'),
  taxDeducted: cleanAmount(r.tdsDeducted) || '0',
  taxClaimed: cleanAmount(r.tdsClaimed) || '0',
}));
} else {
const tdsOth = cleanAmount(tax.tdsOther ?? tax.tds2);
if (tdsOth) {
base.taxPaid.tds2OtherThanSalary = [
{
tan: String(tax.bankTan || tax.tdsDeductorTan || ''),
deductorName: String(tax.bankName || tax.tdsDeductorName || ''),
sectionText: '194A',
grossReceipt: fdAmt || '0',
deductedYearText: '2025-26',
taxDeducted: tdsOth,
taxClaimed: tdsOth,
},
];
}
}
if (Array.isArray(tax.tds3Rows) && tax.tds3Rows.length > 0) {
base.taxPaid.tds3Tenant = tax.tds3Rows.map((r: any) => ({
  tenantPan: String(r.panOfTenant || ''),
  tenantAadhaar: '',
  tenantName: String(r.nameOfTenant || ''),
  sectionText: String(r.tdsSection || '194IB'),
  grossReceipt: cleanAmount(r.grossReceipt) || '0',
  deductedYearText: String(r.deductedYr || '2025-26'),
  taxDeducted: cleanAmount(r.tdsDeducted) || '0',
  taxClaimed: cleanAmount(r.tdsClaimed) || '0',
}));
}
if (Array.isArray(tax.tcsRows) && tax.tcsRows.length > 0) {
base.taxPaid.tcs = tax.tcsRows.map((r: any) => ({
  tan: String(r.tan || ''),
  collectorName: String(r.collectorName || ''),
  grossPayment: cleanAmount(r.grossAmt) || '0',
  collectedYearText: String(r.collectedYr || '2025-26'),
  taxCollected: cleanAmount(r.totalTcs) || '0',
  tcsClaimed: cleanAmount(r.tcsClaimed) || '0',
}));
} else {
const tcsAmt = cleanAmount(tax.tcsCollected ?? tax.tcs);
if (tcsAmt) {
base.taxPaid.tcs = [
{
tan: String(tax.tcsCollectorTan || tax.collectorTan || ''),
collectorName: String(tax.tcsCollectorName || tax.collectorName || ''),
grossPayment: '0',
collectedYearText: '2025-26',
taxCollected: tcsAmt,
tcsClaimed: tcsAmt,
},
];
}
}
if (Array.isArray(tax.challanRows) && tax.challanRows.length > 0) {
base.taxPaid.challanPayments = tax.challanRows.map((r: any) => ({
  bsrCode: String(r.bsrCode || ''),
  dateOfDeposit: String(r.depositDate || ''),
  challanSerialNo: String(r.serialNo || ''),
  amount: cleanAmount(r.amount) || '0',
}));
} else {
const splitChallanSum =
  Number(tax.advanceTaxPaid || 0) + Number(tax.selfAssessmentTaxPaid || 0);
const advChallan = cleanAmount(
  splitChallanSum > 0
    ? splitChallanSum
    : (tax.advanceAndSelfAssessmentTax ?? tax.advanceTax ?? tax.selfAssessmentTax ?? tax.challanAmount),
);
if (advChallan) {
base.taxPaid.challanPayments = [
{
bsrCode: String(tax.challanBsrCode || tax.bsrCode || ''),
dateOfDeposit: String(tax.challanDepositDate || tax.challanDate || ''),
challanSerialNo: String(tax.challanSerialNo || ''),
amount: advChallan,
},
];
}
}
const sec89 = cleanAmount(tax.reliefUs89 ?? tax.reliefSection89 ?? safeState.reliefSection89);
if (sec89) {
base.taxLiability.reliefSection89 = sec89;
}
return base;
}

export function mapAppStateToStructuredItr4(state?: Record<string, any>): StructuredItr4Payload {
  const safeState = state && typeof state === 'object' ? state : {};
  const itr1Base = mapAppStateToStructuredItr1(safeState);
  const profile = safeState.profile || safeState.personalInfo || {};
  const form10IEA = profile.form10IEA || {};
  const biz = safeState.business || safeState.income?.business || {};
  const tax = safeState.taxesPaid || safeState.taxPaid || {};

  const earlierRaw = form10IEA.filedEarlierAY;
  const form10IEAEarlierAY: 'Y' | 'N' | 'NA' =
    earlierRaw === 'Y' || earlierRaw === 'N' || earlierRaw === 'NA' ? earlierRaw : 'N';
  const form10IEACurrAY: 'Y' | 'N' =
    safeState.regime === 'OLD' || form10IEA.filedCurrAY === 'Y' ? 'Y' : 'N';

  const toNum = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const toAmtStr = (v: unknown): string => String(Math.round(toNum(v)));

  // 44AD Presumptive Business
  const dig44AD = toNum(biz.digitalReceipts44AD);
  const cash44AD = toNum(biz.cashReceipts44AD);
  const other44AD = toNum(biz.otherModeReceipts44AD);
  const meta44AD = biz.meta44AD || {};
  const has44AD =
    dig44AD > 0 ||
    cash44AD > 0 ||
    other44AD > 0 ||
    Boolean(meta44AD.codeAD || meta44AD.nameOfBusiness || meta44AD.description);
  const sec44AD = has44AD
    ? {
        nameOfBusiness: String(meta44AD.nameOfBusiness || biz.tradeName || ''),
        codeAD: String(meta44AD.codeAD || biz.businessCode || ''),
        description: String(meta44AD.description || biz.businessDescription || ''),
        turnoverBank: String(Math.round(dig44AD)),
        turnoverCash: String(Math.round(cash44AD)),
        turnoverOther: String(Math.round(other44AD)),
        income6Per: String(Math.round(dig44AD * 0.06)),
        income8Per: String(Math.round((cash44AD + other44AD) * 0.08)),
      }
    : undefined;

  // 44ADA Presumptive Profession
  const gross44ADA = toNum(biz.grossReceipts44ADA);
  const cash44ADA = toNum(biz.cashReceipts44ADA);
  const other44ADA = toNum(biz.otherModeReceipts44ADA);
  const pct44ADA = Math.max(50, toNum(biz.profitPercent44ADA) || 50);
  const meta44ADA = biz.meta44ADA || {};
  const has44ADA =
    gross44ADA > 0 ||
    cash44ADA > 0 ||
    other44ADA > 0 ||
    Boolean(meta44ADA.codeADA || meta44ADA.nameOfBusiness || meta44ADA.description);
  const sec44ADA = has44ADA
    ? {
        nameOfBusiness: String(meta44ADA.nameOfBusiness || biz.tradeName || ''),
        codeADA: String(meta44ADA.codeADA || biz.businessCode || ''),
        description: String(meta44ADA.description || biz.businessDescription || ''),
        receiptsBank: String(Math.round(Math.max(0, gross44ADA - cash44ADA - other44ADA))),
        receiptsCash: String(Math.round(cash44ADA)),
        receiptsOther: String(Math.round(other44ADA)),
        presumptiveIncome: String(Math.round((gross44ADA * pct44ADA) / 100)),
      }
    : undefined;

  // 44AE Goods Carriages
  const carriagesArr = Array.isArray(biz.goodsCarriages44AE) ? biz.goodsCarriages44AE : [];
  const meta44AE = biz.meta44AE || {};
  const has44AE =
    carriagesArr.length > 0 ||
    Boolean(meta44AE.codeAE || meta44AE.nameOfBusiness || meta44AE.description);
  const sec44AE = has44AE
    ? {
        nameOfBusiness: String(meta44AE.nameOfBusiness || biz.tradeName || ''),
        codeAE: String(meta44AE.codeAE || ''),
        description: String(meta44AE.description || biz.businessDescription || ''),
        carriages: carriagesArr.map((c: any) => ({
          regNumber: String(c?.regNumber || ''),
          ownedLeasedHired: String(c?.ownedLeasedHired || 'Owned'),
          tonnageMt: String(c?.tonnageMt || ''),
          holdingMonths: String(c?.holdingPeriodMonths ?? c?.holdingMonths ?? '12'),
          presumptiveIncome: toAmtStr(c?.presumptiveIncome),
        })),
      }
    : undefined;

  // DEI: Financial Particulars (E11–E24b), GST Turnovers, Exempt Income
  const bp = biz.businessParticulars;
  const hasParticulars =
    bp &&
    typeof bp === 'object' &&
    [
      bp.ownCapital,
      bp.securedLoans,
      bp.unsecuredLoans,
      bp.advances,
      bp.sundryCreditors,
      bp.otherLiabilities,
      bp.fixedAssets,
      bp.investments,
      bp.inventories,
      bp.sundryDebtors,
      bp.bankBalance,
      bp.cashInHand,
      bp.loansAndAdvances,
      bp.otherAssets,
    ].some((v) => toNum(v) > 0);
  const particulars = hasParticulars
    ? {
        ownCapital: toAmtStr(bp.ownCapital),
        securedLoans: toAmtStr(bp.securedLoans),
        unsecuredLoans: toAmtStr(bp.unsecuredLoans),
        advances: toAmtStr(bp.advances),
        sundryCreditors: toAmtStr(bp.sundryCreditors),
        otherLiabilities: toAmtStr(bp.otherLiabilities),
        fixedAssets: toAmtStr(bp.fixedAssets),
        investments: toAmtStr(bp.investments),
        inventories: toAmtStr(bp.inventories),
        sundryDebtors: toAmtStr(bp.sundryDebtors),
        bankBalance: toAmtStr(bp.bankBalance),
        cashInHand: toAmtStr(bp.cashInHand),
        loansAndAdvances: toAmtStr(bp.loansAndAdvances),
        otherAssets: toAmtStr(bp.otherAssets),
      }
    : undefined;

  const gstTurnovers = (Array.isArray(biz.gstTurnovers) ? biz.gstTurnovers : [])
    .filter((g: any) => Boolean(g?.gstinNo) || toNum(g?.turnover) > 0)
    .map((g: any) => ({
      gstinNo: String(g?.gstinNo || ''),
      turnover: toAmtStr(g?.turnover),
    }));

  const exemptIncome = itr1Base.grossTotalIncome.exemptIncome;

  // Tax Paid (with broughtFwdTds, headOfIncomeText, amtFrom26AS)
  const tds2OtherThanSalary =
    Array.isArray(tax.tds2Rows) && tax.tds2Rows.length > 0
      ? tax.tds2Rows.map((r: any) => ({
          tan: String(r?.tan || ''),
          sectionText: String(r?.tdsSection || '194A'),
          deductedYearText: String(r?.deductedYr || '2025-26'),
          broughtFwdTds: toAmtStr(r?.broughtFwdTds),
          taxDeducted: toAmtStr(r?.tdsDeducted),
          taxClaimed: toAmtStr(r?.tdsClaimed),
          grossReceipt: toAmtStr(r?.grossReceipt),
          headOfIncomeText: String(r?.headOfIncome || 'Other Sources'),
        }))
      : itr1Base.taxPaid.tds2OtherThanSalary.map((r) => ({
          tan: r.tan,
          sectionText: r.sectionText,
          deductedYearText: r.deductedYearText,
          broughtFwdTds: '0',
          taxDeducted: r.taxDeducted,
          taxClaimed: r.taxClaimed,
          grossReceipt: r.grossReceipt,
          headOfIncomeText: 'Other Sources',
        }));

  const tds3Tenant =
    Array.isArray(tax.tds3Rows) && tax.tds3Rows.length > 0
      ? tax.tds3Rows.map((r: any) => ({
          tenantPan: String(r?.panOfTenant || ''),
          sectionText: String(r?.tdsSection || '194IB'),
          deductedYearText: String(r?.deductedYr || '2025-26'),
          broughtFwdTds: toAmtStr(r?.broughtFwdTds),
          taxDeducted: toAmtStr(r?.tdsDeducted),
          taxClaimed: toAmtStr(r?.tdsClaimed),
          grossReceipt: toAmtStr(r?.grossReceipt),
          headOfIncomeText: String(r?.headOfIncome || 'House Property'),
        }))
      : itr1Base.taxPaid.tds3Tenant.map((r) => ({
          tenantPan: r.tenantPan,
          sectionText: r.sectionText,
          deductedYearText: r.deductedYearText,
          broughtFwdTds: '0',
          taxDeducted: r.taxDeducted,
          taxClaimed: r.taxClaimed,
          grossReceipt: r.grossReceipt,
          headOfIncomeText: 'House Property',
        }));

  const tcs =
    Array.isArray(tax.tcsRows) && tax.tcsRows.length > 0
      ? tax.tcsRows.map((r: any) => ({
          tan: String(r?.tan || ''),
          collectorName: String(r?.collectorName || ''),
          amtFrom26AS: toAmtStr(r?.grossAmt),
          taxCollected: toAmtStr(r?.totalTcs),
          tcsClaimed: toAmtStr(r?.tcsClaimed),
        }))
      : itr1Base.taxPaid.tcs.map((r) => ({
          tan: r.tan,
          collectorName: r.collectorName,
          amtFrom26AS: r.grossPayment,
          taxCollected: r.taxCollected,
          tcsClaimed: r.tcsClaimed,
        }));

  return {
    personalInfo: {
      employerCategory: itr1Base.personalInfo.employerCategory,
      filingSectionRadioId: itr1Base.personalInfo.filingSectionRadioId,
      receiptNo: itr1Base.personalInfo.receiptNo,
      origRetFiledDate: itr1Base.personalInfo.origRetFiledDate,
      form10IEAEarlierAY,
      form10IEACurrAY,
      form10IEADate: String(form10IEA.currAYDate || ''),
      form10IEAAckNo: String(form10IEA.currAYAckNo || ''),
      asseseeRepFlg: itr1Base.personalInfo.asseseeRepFlg,
      useFirstBankForRefund: itr1Base.personalInfo.useFirstBankForRefund,
    },
    grossTotalIncome: {
      business: {
        enabled: Boolean(sec44AD || sec44ADA || sec44AE),
        ...(sec44AD ? { sec44AD } : {}),
        ...(sec44ADA ? { sec44ADA } : {}),
        ...(sec44AE ? { sec44AE } : {}),
      },
      salary: {
        enabled: itr1Base.grossTotalIncome.salary.enabled,
        natureOfSalary17_1: itr1Base.grossTotalIncome.salary.salary17_1,
        perquisites17_2: itr1Base.grossTotalIncome.salary.perquisites17_2,
        profits17_3: itr1Base.grossTotalIncome.salary.profits17_3,
        exemptAllowances: itr1Base.grossTotalIncome.salary.exemptAllowances,
      },
      houseProperty: itr1Base.grossTotalIncome.houseProperty,
      otherSources: itr1Base.grossTotalIncome.otherSources,
    },
    disclosureExemptIncome: {
      enabled: Boolean(particulars || gstTurnovers.length > 0 || exemptIncome.length > 0),
      ...(particulars ? { particulars } : {}),
      gstTurnovers,
      exemptIncome,
    },
    ltcg112A: itr1Base.grossTotalIncome.ltcg112A,
    totalDeductions: {
      sec80CCD2: itr1Base.totalDeductions.sec80CCD2,
    },
    taxPaid: {
      tds1Salary: itr1Base.taxPaid.tds1Salary,
      tds2OtherThanSalary,
      tds3Tenant,
      tcs,
      challanPayments: itr1Base.taxPaid.challanPayments,
    },
    taxLiability: {
      reliefSection89: itr1Base.taxLiability.reliefSection89,
    },
  };
}
// ----------------------------------------------------------------------------
// 4. BUILD FLAT + STRUCTURED SIGNED PAYLOAD (FOR ITR-1, ITR-2, ITR-3, ITR-4)
// ----------------------------------------------------------------------------
export function buildSignedAutofillPayload(input: {
itrType?: ItrFormType;
assessmentYear?: string;
regime?: 'NEW' | 'OLD';
taxpayerPan?: string;
appState?: Record<string, any>;
extraEntries?: AutofillEntryV5[];
scheduleTotals?: Record<string, number>;
}): TaxCalcPayloadV5 {
const itrType: ItrFormType = input.itrType || 'ITR1';
const assessmentYear = input.assessmentYear || '2026-27';
const appState = input.appState && typeof input.appState === 'object' ? input.appState : {};
const regime = input.regime || (appState.regime === 'OLD' ? 'OLD' : 'NEW');
const structured = mapAppStateToStructuredItr1(appState);
const entries: AutofillEntryV5[] = [];
const seenIds = new Set<string>();
const pushSafe = (entry: AutofillEntryV5) => {
if (!entry.id || isFormulaOnlyControl(entry.id) || seenIds.has(entry.id)) return;
if (entry.value === '' || entry.value === undefined || entry.value === null) return;
seenIds.add(entry.id);
entries.push(entry);
};
// Personal Information entries
pushSafe({
id: 'Personal_Information.EmployerCategory_select',
scheduleKey: 'personalinformation',
kind: 'select',
value: structured.personalInfo.employerCategory,
labelHints: ['Nature of Employment'],
});
pushSafe({
id: structured.personalInfo.filingSectionRadioId,
scheduleKey: 'personalinformation',
kind: 'radio',
value: true,
labelHints: ['Filing Section'],
});
if (structured.personalInfo.filingSectionRadioId === '139_5') {
pushSafe({
id: 'Personal_Information.FilingStatus.ReceiptDate.ReceiptNo',
scheduleKey: 'personalinformation',
kind: 'text',
value: structured.personalInfo.receiptNo,
labelHints: ['Receipt No'],
});
pushSafe({
id: 'Personal_Information.FilingStatus.ReceiptDate.OrigRetFiledDate_input',
scheduleKey: 'personalinformation',
kind: 'date',
value: structured.personalInfo.origRetFiledDate,
labelHints: ['Date of filing of original return'],
});
}
// Salary & LTCG 112A ITR-1 flat entries (skipped for ITR-4 where structuredItr4 drives the extension runner)
if (itrType !== 'ITR4') {
if (structured.grossTotalIncome.salary.enabled) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: structured.grossTotalIncome.salary.salary17_1,
labelHints: ['Salary as per section 17(1)'],
});
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: structured.grossTotalIncome.salary.perquisites17_2,
labelHints: ['Value of perquisites'],
});
if (Number(structured.grossTotalIncome.salary.profits17_3) > 0) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsinSalary',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: structured.grossTotalIncome.salary.profits17_3,
labelHints: ['Profits in lieu of salary', '17(3)'],
});
}
}
const salObj = appState.salary || appState.income?.salary || {};
const employersArr = Array.isArray(appState.employers) ? appState.employers : [];
const hraExemptVal = cleanAmount(salObj.hraExempt ?? appState.hraExempt);
const ltaExemptVal = cleanAmount(
  salObj.ltaExempt ??
  employersArr.reduce((acc: number, e: any) => acc + Number(e?.ltaExempt || 0), 0),
);
const profTaxVal = cleanAmount(
  salObj.profTax16iii ??
  salObj.profTax ??
  salObj.professionalTax ??
  employersArr.reduce((acc: number, e: any) => acc + Number(e?.professionalTax || 0), 0),
);
if (hraExemptVal) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.HraExempt',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: hraExemptVal,
labelHints: ['House rent allowance', '10(13A)', 'HRA'],
});
}
if (ltaExemptVal) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.LtaExempt',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: ltaExemptVal,
labelHints: ['Leave travel', '10(5)', 'LTA'],
});
}
if (profTaxVal) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfessionalTaxUs16iii',
scheduleKey: 'grosstotalincome',
subformGateId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
subformSaveId: 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_save',
kind: 'number',
value: profTaxVal,
labelHints: ['Tax on employment', '16(iii)', 'Professional Tax'],
});
}
// LTCG 112A entries
if (structured.grossTotalIncome.ltcg112A.enabled) {
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn',
scheduleKey: 'grosstotalincome',
kind: 'number',
value: structured.grossTotalIncome.ltcg112A.totSaleConsideration,
labelHints: ['Total Sale Consideration'],
});
pushSafe({
id: 'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn',
scheduleKey: 'grosstotalincome',
kind: 'number',
value: structured.grossTotalIncome.ltcg112A.totCostOfAcquisition,
labelHints: ['Total Cost of Acquisition'],
});
}
}
// Deductions entries (New Regime 80CCD(2) + Old Regime Chapter VI-A for self-learning discovery)
if (Number(structured.totalDeductions.sec80CCD2) > 0) {
pushSafe({
id: 'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer',
scheduleKey: 'totaldeductions',
subformGateId: 'Total_Deductions.ScheduleVIA.Sec80CCD2_edit',
subformSaveId: 'Total_Deductions.ScheduleVIA.Sec80CCD2_save',
kind: 'number',
value: structured.totalDeductions.sec80CCD2,
labelHints: ['80CCD(2)', 'Employer'],
});
}
const dedObj = appState.deductions || {};
const oldRegimeDeductions: Array<{ id: string; raw: unknown; labelHints: string[] }> = [
  { id: 'Total_Deductions.ScheduleVIA.Sec80C', raw: dedObj.sec80C ?? dedObj.sec123_80C, labelHints: ['80C', 'Section 80C', 'LIC', 'PPF'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80CCC', raw: dedObj.sec80CCC, labelHints: ['80CCC', 'Section 80CCC', 'Pension Fund'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80CCD1', raw: dedObj.sec80CCD1, labelHints: ['80CCD(1)', 'Employee NPS', '80CCD1'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80CCD1B', raw: dedObj.sec80CCD1B ?? dedObj.selfNps80CCD1B, labelHints: ['80CCD(1B)', 'Additional NPS', '80CCD1B'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80D.SelfAndFamily', raw: dedObj.sec80D_self ?? dedObj.healthSelfFamily, labelHints: ['80D', 'Self and Family', 'Health Insurance'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80D.Parents', raw: dedObj.sec80D_parents ?? dedObj.healthParents, labelHints: ['80D', 'Parents', 'Health Insurance Parents'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80DD', raw: dedObj.sec80DD, labelHints: ['80DD', 'Maintenance of Dependent'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80DDB', raw: dedObj.sec80DDB, labelHints: ['80DDB', 'Medical Treatment'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80E', raw: dedObj.sec80E ?? dedObj.educationLoan80E, labelHints: ['80E', 'Education Loan'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80EE', raw: dedObj.sec80EE, labelHints: ['80EE', 'Home Loan Interest 80EE'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80EEA', raw: dedObj.sec80EEA ?? dedObj.homeLoanExtra80EEA_EEB, labelHints: ['80EEA', 'Affordable Housing Loan'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80EEB', raw: dedObj.sec80EEB, labelHints: ['80EEB', 'Electric Vehicle Loan'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80G_100', raw: dedObj.sec80G_100 ?? dedObj.donations80G_100, labelHints: ['80G', '100%', 'Donations'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80G_50', raw: dedObj.sec80G_50 ?? dedObj.donations80G_50, labelHints: ['80G', '50%', 'Donations'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80GG', raw: dedObj.sec80GG ?? dedObj.rentWithoutHra80GG, labelHints: ['80GG', 'Rent Paid'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80GGC', raw: dedObj.sec80GGC, labelHints: ['80GGC', 'Political Party'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80TTA', raw: dedObj.sec80TTA, labelHints: ['80TTA', 'Saving Account Interest'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80TTB', raw: dedObj.sec80TTB, labelHints: ['80TTB', 'Senior Citizen Interest'] },
  { id: 'Total_Deductions.ScheduleVIA.Sec80U', raw: dedObj.sec80U ?? dedObj.disability80U_80DD, labelHints: ['80U', 'Person with Disability'] },
];
for (const d of oldRegimeDeductions) {
  const amt = cleanAmount(d.raw);
  if (amt) {
    pushSafe({
      id: d.id,
      scheduleKey: 'totaldeductions',
      kind: 'number',
      value: amt,
      labelHints: d.labelHints,
    });
  }
}
// Merge any additional ITR-2 / ITR-3 / ITR-4 entries supplied by caller
if (Array.isArray(input.extraEntries)) {
for (const extra of input.extraEntries) {
pushSafe(extra);
}
}
const defaultScheduleTotals: Record<string, number> = {};
if (structured.grossTotalIncome.salary.enabled) {
  const s17_1 = Number(structured.grossTotalIncome.salary.salary17_1) || 0;
  const p17_2 = Number(structured.grossTotalIncome.salary.perquisites17_2) || 0;
  const p17_3 = Number(structured.grossTotalIncome.salary.profits17_3) || 0;
  const grossSal = Math.round(s17_1 + p17_2 + p17_3);
  if (grossSal > 0) {
    defaultScheduleTotals['Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.GrossSalary'] = grossSal;
  }
}
const mergedScheduleTotals: Record<string, number> = {
  ...defaultScheduleTotals,
  ...(input.scheduleTotals && typeof input.scheduleTotals === 'object' ? input.scheduleTotals : {}),
};
const structuredItr4 = itrType === 'ITR4' ? mapAppStateToStructuredItr4(appState) : undefined;
const checksum = computePayloadChecksum(entries, itrType, assessmentYear);
return {
schemaVersion: '5.2.0',
generatedAt: new Date().toISOString(),
assessmentYear,
itrType,
regime,
taxpayerPan: input.taxpayerPan,
entries,
structuredItr1: structured,
...(structuredItr4 ? { structuredItr4 } : {}),
scheduleTotals: mergedScheduleTotals,
signature: {
algorithm: 'FNV1A-DJB2-XOR-V5',
entryCount: entries.length,
checksum,
},
};
}