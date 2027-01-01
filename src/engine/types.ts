export type ThemeId = 'sovereign' | 'kyoto' | 'jaipur' | 'nordic';
export type ThemeMode = 'light' | 'dark';

export type EntityType = 'individual' | 'huf';
export type ResidentialStatus = 'resident' | 'nri';
export type AgeBracket = 'under60' | '60to79' | '80plus';

export type NavTabId =
  | 'overview'
  | 'salary'
  | 'house-property'
  | 'business'
  | 'capital-gains'
  | 'other-sources'
  | 'deductions'
  | 'taxes-paid'
  | 'advance-tax'
  | 'global-assets'
  | 'reconciliation'
  | 'family-hub'
  | 'advisory'
  | 'import'
  | 'filing-copilot'
  | 'computation';

export type FivePeriodTuple = [number, number, number, number, number];

export interface QuarterlyIncomeMatrix {
  /** Q1 (Apr 1–Jun 15), Q2 (Jun 16–Sep 15), Q3 (Sep 16–Dec 15), Q4 (Dec 16–Mar 15), Q5 (Mar 16–Mar 31) */
  stcg111A: FivePeriodTuple;
  ltcg112A: FivePeriodTuple;
  otherCg: FivePeriodTuple;
  dividends: FivePeriodTuple;
  casualIncome: FivePeriodTuple;
}

export interface AdvanceTaxChallan {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  note: string;
}

export interface AdvanceTaxInput {
  regimeOverride: 'recommended' | 'new' | 'old';
  usePresumptiveSingleInstallment: boolean;
  simulationDate: string; // YYYY-MM-DD (defaults to 2026-12-15)
  monthsAfterMarchFor234B: number; // default 4 (Apr-Jul)
  quarterlyMatrix: QuarterlyIncomeMatrix;
  challans: AdvanceTaxChallan[];
}

export interface Sec10AllowanceItem {
  natureDesc: string;
  amount: number;
}

export interface EmployerSalary {
  id: string;
  label: string;
  basicDa: number;
  hraReceived: number;
  ltaReceived: number;
  ltaExempt: number;
  specialAllowances: number;
  perquisites: number;
  profitsInLieu: number;
  employerNps: number;
  professionalTax: number;
  sec10Allowances?: Sec10AllowanceItem[];
}

export type RentPaymentMode = 'UPI' | 'Bank Transfer' | 'Cheque' | 'Cash';
export type RentReceiptFrequency = 'monthly' | 'quarterly';

export interface HraCalculatorInput {
  enabled: boolean;
  annualRentPaid: number;
  isMetro: boolean;
  // Stage 3: HRA Compliance & Rent Receipt Generator
  landlordName: string;
  landlordPan: string;
  coOwnerSplit: boolean;
  coOwnerCount: number;
  tenantName: string;
  propertyAddress: string;
  paymentMode: RentPaymentMode;
  receiptFrequency: RentReceiptFrequency;
}

export type PropertyType = 'self-occupied' | 'let-out';

export interface HousePropertyTenant {
  name: string;
  pan: string;
  panTan: string;
}

export interface HousePropertyLoan24b {
  loanTakenFrom: 'Bank' | 'Other than bank' | string;
  bankOrInstnName: string;
  loanAccountNo: string;
  sanctionDate: string; // DD-MMM-YYYY
  totalLoanAmt: number;
  outstandingAmt: number;
  interestUs24B: number;
}

export interface HousePropertyItem {
  id: string;
  label: string;
  type: PropertyType;
  grossAnnualRent: number;
  municipalTaxes: number;
  homeLoanInterest: number;
  // Verified AY 2026-27 ITR-1 / ITR-4 House Property metadata (NO Aadhaar)
  addrDetail?: string;
  city?: string;
  stateCode?: string;
  countryCode?: string;
  pinCode?: string;
  propertyOwner?: string;
  coOwned?: 'Yes' | 'No' | string;
  ownerSharePct?: number;
  propertyType?: 'Self Occupied' | 'Let Out' | 'Deemed let out' | string;
  rentNotRealized?: number;
  arrearsUnrealizedRentRcvd?: number;
  tenant?: HousePropertyTenant;
  loan24b?: HousePropertyLoan24b;
}

export interface PresumptiveMeta44AD {
  nameOfBusiness: string;
  codeAD: string;
  description: string;
}

export interface PresumptiveMeta44ADA {
  nameOfBusiness: string;
  codeADA: string;
  description: string;
}

export interface PresumptiveMeta44AE {
  nameOfBusiness: string;
  codeAE: string;
  description: string;
}

export interface GoodsCarriage44AEItem {
  regNumber: string;
  ownedLeasedHired: 'Hired' | 'Owned' | 'Leased' | string;
  tonnageMt: string;
  holdingPeriodMonths: string;
  presumptiveIncome: number;
}

export interface BusinessParticularsDEI {
  ownCapital: number;
  securedLoans: number;
  unsecuredLoans: number;
  advances: number;
  sundryCreditors: number;
  otherLiabilities: number;
  fixedAssets: number;
  investments: number;
  inventories: number;
  sundryDebtors: number;
  bankBalance: number;
  cashInHand: number;
  loansAndAdvances: number;
  otherAssets: number;
}

export interface GstTurnoverItem {
  gstinNo: string;
  turnover: number;
}

export interface ExemptIncomeRow {
  category: string;
  subCategory: string;
  amount: number;
}

export interface BusinessInput {
  // 44ADA Presumptive Profession
  grossReceipts44ADA: number;
  profitPercent44ADA: number; // default 50 (>=50)
  // 44AD Presumptive Business
  digitalReceipts44AD: number;
  cashReceipts44AD: number;
  // F&O Trading (Non-Speculative Business)
  fnoNetPnl: number; // can be negative
  fnoExpenses: number;
  fnoAbsoluteTurnover: number; // Sec 44AB Options/Futures absolute turnover
  // Intraday Equity (Speculative Business)
  intradayNetPnl: number; // can be negative
  // Regular Business Books
  regularBooksNetProfit: number; // can be negative
  // ITD Portal Business Identity Metadata (optional for backwards compatibility)
  businessCode?: string;
  tradeName?: string;
  businessDescription?: string;
  // Verified AY 2026-27 ITR-4 Presumptive 44AD / 44ADA / 44AE & DEI fields
  meta44AD?: PresumptiveMeta44AD;
  otherModeReceipts44AD?: number;
  meta44ADA?: PresumptiveMeta44ADA;
  cashReceipts44ADA?: number;
  otherModeReceipts44ADA?: number;
  meta44AE?: PresumptiveMeta44AE;
  goodsCarriages44AE?: GoodsCarriage44AEItem[];
  businessParticulars?: BusinessParticularsDEI;
  gstTurnovers?: GstTurnoverItem[];
  exemptIncomeRows?: ExemptIncomeRow[];
}

export interface RealEstateLtcgInput {
  saleConsideration: number;
  purchaseCost: number;
  acquiredBeforeJuly23_2024: boolean;
  indexedCost: number;
  // ITD Portal Mandatory Immovable Property Transfer Metadata (optional)
  propertyPurchaseDate?: string; // DD-MMM-YYYY
  propertySaleDate?: string; // DD-MMM-YYYY
  propertyStampDutyValue?: number;
  propertyBuyerName?: string;
  propertyBuyerSharePct?: number;
  propertyBuyerAddress?: string;
  propertyBuyerStateCode?: string;
  propertyBuyerPinCode?: string;
}

export interface CapitalGainsExemptionsInput {
  sec86_54F: {
    applyToComputation: boolean;
    netSaleConsideration: number;
    plannedInvestment: number;
    ownsAtMostOneHouse: boolean;
  };
  sec82_54: {
    applyToComputation: boolean;
    plannedInvestment: number;
  };
  sec85_54EC: {
    applyToComputation: boolean;
    plannedBondInvestment: number;
  };
}

export interface CapitalGainsHarvestingInput {
  applySimulatedLoss: boolean;
  simulatedStcl: number;
  simulatedLtcl: number;
}

export interface Schedule112ARow {
  id: string;
  isinCode: string;
  shareName: string;
  numShares: number;
  salePricePerUnit: number;
  costOfAcquisition: number;
  fmv31Jan2018: number;
}

export interface CapitalGainsInput {
  // Listed Equity & Equity MF
  stcg111A: number; // 20%
  ltcg112A: number; // 12.5% above 1.25L
  // Real Estate / Land / Building LTCG
  realEstate: RealEstateLtcgInput;
  // Gold / Unlisted / Overseas Shares LTCG (>24m)
  otherLtcg112: number; // 12.5%
  // Debt MF (50AA) & Non-Equity STCG -> Slab
  debtAndOtherStcg: number;
  // Crypto / Virtual Digital Assets (115BBH) -> Flat 30%
  cryptoSaleValue: number;
  cryptoAcquisitionCost: number;
  // Capital Losses (Current year / Brought forward)
  stcl: number; // Offsets STCG & LTCG
  ltcl: number; // Offsets LTCG only
  // Stage 3: Exemption Studio (Sec 82/54, 86/54F, 85/54EC) & Harvesting Simulator
  exemptions: CapitalGainsExemptionsInput;
  harvesting: CapitalGainsHarvestingInput;
  // ITD Portal Schedule 112A Equity LTCG Metadata (optional)
  isinCode?: string;
  shareName?: string;
  noOfShares?: number;
  salePricePerUnit?: number;
  costOfAcquisition112A?: number;
  fmv31Jan2018?: number;
  // Verified AY 2026-27 ITR-1 inline & ITR-4 /ltcg112a summary totals (gain <= ₹1.25L)
  ltcg112ATotalSaleConsideration?: number;
  ltcg112ATotalCostOfAcquisition?: number;
  // Optional itemized multi-scrip Schedule 112A transactions (synced back to primary scalars)
  schedule112ARows?: Schedule112ARow[];
  // ITD Portal Schedule VDA Crypto Metadata (optional)
  vdaDateOfAcquisition?: string; // DD-MMM-YYYY
  vdaDateOfTransfer?: string; // DD-MMM-YYYY
  vdaIncomeHead?: 'Capital Gain' | 'Business Income';
}

export interface OtherSourcesInput {
  savingsInterest: number;
  fdRdBondInterest: number;
  dividends: number;
  familyPension: number;
  taxableGifts: number;
  lotteryAndGaming: number; // Flat 30%, no BEL, no 87A
  // ITD Portal Schedule OS Interest Split & Quarterly Dividend Breakup (optional)
  itRefundInterest?: number;
  dividendsQuarterly?: {
    q1: number;
    q2: number;
    q3: number;
    q4: number;
    q5: number;
  };
}

export interface DeductionsInput {
  // Both regimes
  isGovtEmployeeForNps: boolean; // 14% in Old Regime for Govt, 10% for Private; 14% for all in New
  agnipath80CCH: number;
  // Old Regime Only
  sec123_80C: number; // max 1.5L
  selfNps80CCD1B: number; // max 50k
  // 80D Health Insurance
  healthSelfFamily: number;
  healthSelfPreventive: number;
  healthParents: number;
  healthParentsAreSenior: boolean;
  // Education, Home, Disability, Rent, Donations
  educationLoan80E: number;
  homeLoanExtra80EEA_EEB: number;
  disability80U_80DD: number;
  rentWithoutHra80GG: number;
  donations80G_100: number;
  donations80G_50: number;
}

export interface Tds1Row {
  tan: string;
  employerName: string;
  incomeChargeableSal: number;
  tdsDeducted: number;
}

export interface Tds2Row {
  tan: string;
  deductorName: string;
  tdsSection: string;
  grossReceipt: number;
  deductedYr: string;
  broughtFwdTds: number;
  tdsDeducted: number;
  tdsClaimed: number;
  headOfIncome: string;
}

export interface Tds3Row {
  panOfTenant: string;
  nameOfTenant: string;
  tdsSection: string;
  grossReceipt: number;
  deductedYr: string;
  broughtFwdTds: number;
  tdsDeducted: number;
  tdsClaimed: number;
  headOfIncome: string;
}

export interface TcsRow {
  tan: string;
  collectorName: string;
  grossAmt: number;
  collectedYr: string;
  totalTcs: number;
  tcsClaimed: number;
}

export interface ChallanRow {
  bsrCode: string;
  depositDate: string; // DD-MMM-YYYY
  serialNo: string;
  amount: number;
}

export interface TaxesPaidInput {
  tdsSalary: number;
  tdsOther: number;
  tcsCollected: number;
  advanceAndSelfAssessmentTax: number;
  // ITD Portal Schedule TDS2 & Schedule IT Metadata (optional)
  tdsDeductorTan?: string;
  tdsDeductorName?: string;
  challanBsrCode?: string;
  challanDepositDate?: string; // DD-MMM-YYYY
  challanSerialNo?: string;
  // Verified AY 2026-27 structured ITR-1 / ITR-4 Tax Paid rows (NO Aadhaar)
  tds1Rows?: Tds1Row[];
  tds2Rows?: Tds2Row[];
  tds3Rows?: Tds3Row[];
  tcsRows?: TcsRow[];
  challanRows?: ChallanRow[];
  reliefUs89?: number;
}

export interface Form10IEAInput {
  filedEarlierAY: 'Y' | 'N' | 'NA';
  earlierAY: string;
  earlierAckNo: string;
  filedCurrAY: 'Y' | 'N';
  currAYDate: string; // DD-MMM-YYYY
  currAYAckNo: string;
}

export interface TaxInputState {
  profile: {
    entityType: EntityType;
    residentialStatus: ResidentialStatus;
    ageBracket: AgeBracket;
    employerCategory?: string;
    form10IEA?: Form10IEAInput;
  };
  employers: EmployerSalary[];
  hra: HraCalculatorInput;
  properties: HousePropertyItem[];
  business: BusinessInput;
  capitalGains: CapitalGainsInput;
  otherSources: OtherSourcesInput;
  deductions: DeductionsInput;
  taxesPaid: TaxesPaidInput;
  advanceTax: AdvanceTaxInput;
  // Stage 6: Global Assets, Schedule AL, CFL Ledger, Reconciliation & What-If Scenarios (optional for backwards compatibility)
  foreignAssets?: ForeignAssetEntry[];
  foreignIncome?: ForeignIncomeEntry[];
  scheduleAL?: ScheduleALInput;
  cflLedger?: CflLedgerEntry[];
  reconciliation?: ReconciliationSources;
  savedScenarios?: WhatIfScenario[];
}

export type ForeignAssetType = 'rsu' | 'espp' | 'equity' | 'bank' | 'other';

export interface ForeignAssetEntry {
  id: string;
  country: string;
  custodian: string;
  assetType: ForeignAssetType;
  description: string;
  acquisitionDate: string; // YYYY-MM-DD
  peakBalanceInr: number;
  closingBalanceInr: number;
  grossProceedsInr: number;
}

export type ForeignIncomeHead = 'dividend' | 'capital-gains' | 'salary' | 'interest';

export interface ForeignIncomeEntry {
  id: string;
  country: string;
  head: ForeignIncomeHead;
  grossIncomeInr: number;
  foreignTaxPaidInr: number;
  dtaaArticle: string;
}

export interface ScheduleALInput {
  immovablePropertyCost: number;
  jewelleryBullion: number;
  vehiclesYachtsAircraft: number;
  bankDepositsAndCash: number;
  sharesAndSecurities: number;
  insurancePolicies: number;
  loansAndAdvancesGiven: number;
  totalLiabilities: number;
}

export type CflLossHead =
  | 'house-property'
  | 'stcl'
  | 'ltcl'
  | 'business-non-spec'
  | 'speculative';

export interface CflLedgerEntry {
  id: string;
  assessmentYear: string; // e.g., 'AY 2025-26'
  head: CflLossHead;
  originalLoss: number;
  setOffPreviously: number;
}

export interface SourceComparisonSnapshot {
  sourceLabel: string;
  capturedAt: string;
  grossSalary: number;
  dividends: number;
  interest: number;
  stcg111A: number;
  ltcg112A: number;
  tdsTotal: number;
  deductorTan?: string;
  assessmentYear?: string;
  otherLtcg112?: number;
  debtAndOtherStcg?: number;
  stcl?: number;
  ltcl?: number;
  fnoNetPnl?: number;
  intradayNetPnl?: number;
  sec10Exempt?: number;
  parsedTradeCount?: number;
  skippedRowsCount?: number;
  caNotes?: string[];
}

export interface ReconciliationSources {
  form16?: SourceComparisonSnapshot;
  ais?: SourceComparisonSnapshot;
  broker?: SourceComparisonSnapshot;
}

export interface WhatIfScenario {
  id: string;
  name: string;
  savedAt: string;
  recommendedRegime: 'new' | 'old' | 'equal';
  newTaxLiability: number;
  oldTaxLiability: number;
  bestTaxLiability: number;
  effectiveTaxRate: number;
  grossTotalIncome: number;
  totalDeductionsOld: number;
  netTaxPayable: number;
}

export interface HraExemptionBreakdown {
  actualHraReceived: number;
  rentMinusTenPercentBasic: number;
  metroPercentOfBasic: number;
  exemptAmount: number;
  totalBasicDa: number;
}

export interface RealEstateTaxComparison {
  unindexedGain: number;
  indexedGain: number;
  taxAt12_5WithoutIndexation: number;
  taxAt20WithIndexation: number;
  grandfatheringApplicable: boolean;
  chosenMethod: '12.5-unindexed' | '20-indexed';
  effectiveTax: number;
  taxSavedByGrandfathering: number;
}

export interface SlabRow {
  rangeLabel: string;
  ratePercent: number;
  taxableInSlab: number;
  taxAmount: number;
}

export interface DeductionItemResult {
  code: string;
  label: string;
  claimed: number;
  allowed: number;
  cap: number | null;
  regimeScope: 'both' | 'old-only';
}

export interface CapitalGainsExemptionBreakdown {
  realEstateGainBeforeExemptions: number;
  nonHouseLtcgBeforeExemptions: number;
  sec82_54Applied: number;
  sec85_54ECApplied: number;
  sec86_54FApplied: number;
  totalExemptionsApplied: number;
  ltcg112ARemainingTaxFreeHeadroom: number;
  simulatedStclApplied: number;
  simulatedLtclApplied: number;
}

export interface SpecialRateBreakdown {
  stcg111ATaxable: number;
  stcg111ATax: number;
  ltcg112ANetBeforeExemption: number;
  ltcg112AExemptionUsed: number;
  ltcg112ATaxable: number;
  ltcg112ATax: number;
  realEstateLtcgTaxable: number;
  realEstateLtcgTax: number;
  realEstateComparison: RealEstateTaxComparison;
  otherLtcg112Taxable: number;
  otherLtcg112Tax: number;
  cryptoTaxable: number;
  cryptoTax: number;
  lotteryTaxable: number;
  lotteryTax: number;
  belShiftAppliedTo111A: number;
  belShiftAppliedTo112: number;
  belShiftAppliedTo112A: number;
  totalBelShiftApplied: number;
  totalSpecialIncome: number;
  totalSpecialTax: number;
  exemptions: CapitalGainsExemptionBreakdown;
}

export interface LossSummary {
  housePropertyLossAdjusted: number;
  housePropertyLossCarryForward: number;
  fnoLossAdjusted: number;
  fnoLossCarryForward: number;
  intradaySpeculativeLossCarryForward: number;
  stclAdjusted: number;
  stclCarryForward: number;
  ltclAdjusted: number;
  ltclCarryForward: number;
}

export interface RegimeResult {
  regime: 'new' | 'old';
  basicExemptionLimit: number;
  // Gross & Net Income by Head
  grossSalary: number;
  salaryExemptions: number; // HRA + LTA
  standardDeduction: number;
  professionalTaxDeduction: number;
  netSalary: number;

  housePropertyNet: number; // After inter-head cap
  housePropertyRaw: number;

  business44ADA: number;
  business44AD: number;
  businessFnoNet: number;
  businessIntradayNet: number;
  businessRegularNet: number;
  businessTotalNet: number;

  capitalGainsSlabIncome: number; // Debt MF / Other STCG net of STCL
  capitalGainsSpecialIncome: number; // 111A + 112A + 112 + Crypto
  capitalGainsTotalNet: number;

  otherSourcesNormalNet: number; // Savings + FD + Dividends + Family Pension net + Gifts
  familyPensionDeduction: number;
  lotteryIncome: number;
  otherSourcesTotalNet: number;

  grossTotalIncome: number;
  commonGrossIncome: number;

  // Chapter VI-A Deductions
  deductionItems: DeductionItemResult[];
  totalChapter6ADeductions: number;
  totalAllDeductionsAndExemptions: number; // Std ded + HRA + LTA + PT + FamPension ded + Ch VI-A

  // Taxable Income Split (rounded u/s 288A)
  normalTaxableIncome: number;
  specialTaxableIncome: number;
  totalTaxableIncome: number;

  // Tax Computation
  slabBreakdown: SlabRow[];
  normalSlabTax: number;
  specialBreakdown: SpecialRateBreakdown;
  taxBeforeRebate: number;

  rebate87A: number;
  marginalRelief87A: number;
  taxAfterRebate: number;

  surchargeRateNormal: number;
  surchargeRateCapped: number;
  surchargeBeforeRelief: number;
  surchargeMarginalRelief: number;
  surcharge: number;

  healthEducationCess: number;
  totalTaxLiability: number; // Rounded u/s 288B

  totalTaxesPaid: number;
  netTaxPayable: number; // Positive = payable, Negative = refund
  effectiveTaxRate: number; // % of Gross Total Income

  losses: LossSummary;
}

export interface BreakevenAnalysis {
  status:
    | 'old-already-wins'
    | 'new-wins-achievable'
    | 'new-wins-unreachable'
    | 'equal';
  currentOldOnlyDeductions: number;
  additionalDeductionNeeded: number; // > 0 when new wins and achievable
  surplusDeductionAboveBreakeven: number; // > 0 when old already wins
  breakevenTargetDeductions: number;
  progressPercent: number; // 0 to 100
  summaryText: string;
}

export interface ITRRecommendation {
  form: 'ITR-1 (Sahaj)' | 'ITR-2' | 'ITR-3' | 'ITR-4 (Sugam)';
  reasons: string[];
}

export interface HeadBadges {
  salary: number;
  houseProperty: number;
  business: number;
  capitalGains: number;
  otherSources: number;
  deductionsOld: number;
  taxesPaid: number;
}

export interface TaxComparisonResult {
  newRegime: RegimeResult;
  oldRegime: RegimeResult;
  recommendedRegime: 'new' | 'old' | 'equal';
  taxSavings: number;
  hraBreakdown: HraExemptionBreakdown;
  breakeven: BreakevenAnalysis;
  itr: ITRRecommendation;
  headBadges: HeadBadges;
}
