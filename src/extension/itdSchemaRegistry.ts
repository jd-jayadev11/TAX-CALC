/**
 * Exact Angular Schema Registry for the Income Tax e-Filing Portal (eportal.incometax.gov.in).
 *
 * Extracted from the live portal Angular lazy-loaded bundles:
 * - ITR-2: 9223.74e476dc3bf0f721.js
 * - ITR-3: 2130.7f561a5906d3a9cf.js
 * - ITR-1 / ITR-4: Sahaj (7941.js) & Sugam (3555.js) companion entries for unified typing
 *
 * Zero external dependencies. Strict-mode TypeScript.
 * Do NOT mutate `readonlyFormulaKeys` on the portal — use them solely for post-fill assertions.
 */

export type ItrFormCode = 'ITR-1' | 'ITR-2' | 'ITR-3' | 'ITR-4';

export type ItdScheduleKey =
  | 'regime'
  | 'salary'
  | 'houseProperty'
  | 'manufacturing'
  | 'trading'
  | 'profitLoss'
  | 'balanceSheet'
  | 'otherInfo43B'
  | 'businessBP'
  | 'capitalGains'
  | 'schedule112A'
  | 'scheduleVDA'
  | 'otherSources'
  | 'schedule80C'
  | 'schedule80D'
  | 'schedule80G'
  | 'schedule80GGA'
  | 'schedule80GGC'
  | 'deductionsVIA'
  | 'scheduleFSI'
  | 'scheduleTR'
  | 'scheduleFA'
  | 'scheduleAL'
  | 'scheduleSPI'
  | 'scheduleSI'
  | 'scheduleEI'
  | 'schedulePTI'
  | 'scheduleIF'
  | 'schedule5A'
  | 'scheduleCYLA'
  | 'scheduleBFLA'
  | 'scheduleCFL'
  | 'dei'
  | 'taxesPaid'
  | 'partB_TTI';

export interface ItdScheduleSchemaEntry {
  readonly scheduleKey: ItdScheduleKey;
  readonly itdScheduleName: string;
  readonly angularRoute: string;
  readonly addGateDomIds: readonly string[];
  readonly editableKeys: readonly string[];
  readonly readonlyFormulaKeys: readonly string[];
  readonly allowEmptyConfirm: true;
}

/**
 * Shared global roll-up read-only formula paths referenced across Part B-TI / Part B-TTI.
 * Included on the terminal `taxesPaid` summary/reconciliation entry and indexed by
 * `isReadonlyFormulaKey()` so no autofill step can ever attempt to overwrite computed totals.
 */
const SHARED_PART_B_READONLY_KEYS: readonly string[] = [
  'PartB_TI.GrossTotalIncome',
  'PartB_TI.TotalIncome',
  'PartB_TI.AggregateIncome',
  'PartB_TI.LossesOfCurrentYearCarriedFwd',
  'PartB_TTI.ComputationOfTaxLiability.GrossTaxLiability',
  'PartB_TTI.ComputationOfTaxLiability.AggregateTaxInterestLiability',
  'PartB_TTI.TaxPaid.TaxesPaid.TotalTaxesPaid',
  'PartB_TTI.Refund.RefundDue',
  'PartB_TTI.AmountPayable.BalTaxPayable',
];

const SCHEDULE_80D_ADD_GATE_IDS: readonly string[] = [
  'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls_add_lbl',
  'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.Sch80DInsDtls_add_lbl',
  'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.Sch80DInsDtls_add_lbl',
  'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.Sch80DInsDtls_add_lbl',
];

const SCHEDULE_TAXES_PAID_ADD_GATE_IDS: readonly string[] = [
  'ScheduleTDS1.TDSonSalary_add_lbl',
  'ScheduleTDS2.TDSOthThanSalaryDtls_add_lbl',
  'ScheduleTCS.TCS_add_lbl',
  'ScheduleIT.TaxPayment_add_lbl',
];

const SCHEDULE_CG_LAND_ADD_GATE_IDS: readonly string[] = [
  'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls_add_lbl',
  'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls_add_lbl',
];

const SCHEDULE_80C_ADD_GATE_IDS: readonly string[] = [
  'Schedule80C.Schedule80CDtls_add_lbl',
];

const SCHEDULE_80C_EDITABLE_KEYS: readonly string[] = [
  'Schedule80C.Schedule80CDtls.0.IdentificationNo',
  'Schedule80C.Schedule80CDtls.0.Amount',
  'Schedule80C.Schedule80CDtls.IdentificationNo',
  'Schedule80C.Schedule80CDtls.Amount',
];

const SCHEDULE_FA_ADD_GATE_IDS: readonly string[] = [
  'ScheduleFA.DtlsForiegnBank_add_lbl',
  'ScheduleFA.DtlsForeignEquityDebtInterest_add_lbl',
];

const SCHEDULE_AL_ADD_GATE_IDS: readonly string[] = [
  'ScheduleAL.ImmovableDetails_add_lbl',
];

/**
 * Optional schedules users can manually enable on "Select Schedule" across ITR forms.
 * Keeps `readonlyFormulaKeys` strictly blocked from writes while enabling Confirm/Save routing.
 */
const OPTIONAL_USER_ENABLED_SCHEDULES: readonly ItdScheduleSchemaEntry[] = [
  {
    scheduleKey: 'schedule80G',
    itdScheduleName: 'Schedule80G',
    angularRoute: 'schedule80g',
    addGateDomIds: [
      'Schedule80G.Don100Percent.DoneeWithPan_add_lbl',
      'Schedule80G.Don50PercentNoApprReqd.DoneeWithPan_add_lbl',
    ],
    editableKeys: [
      'Schedule80G.Don100Percent.DoneeWithPan.0.DoneeWithPanName',
      'Schedule80G.Don100Percent.DoneeWithPan.0.DoneePAN',
      'Schedule80G.Don100Percent.DoneeWithPan.0.DonationAmt',
      'Schedule80G.Don50PercentNoApprReqd.DoneeWithPan.0.DoneeWithPanName',
      'Schedule80G.Don50PercentNoApprReqd.DoneeWithPan.0.DoneePAN',
      'Schedule80G.Don50PercentNoApprReqd.DoneeWithPan.0.DonationAmt',
    ],
    readonlyFormulaKeys: [
      'Schedule80G.TotalDonationsUs80G',
      'Schedule80G.TotalEligibleDonationsUs80G',
      'Schedule80G.Don100Percent.TotalEligibleDonations',
      'Schedule80G.Don50PercentNoApprReqd.TotalEligibleDonations',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80GGA',
    itdScheduleName: 'Schedule80GGA',
    angularRoute: 'schedule80gga',
    addGateDomIds: ['Schedule80GGA.DonationDtlsSciRsrchRuralDev_add_lbl'],
    editableKeys: [
      'Schedule80GGA.DonationDtlsSciRsrchRuralDev.0.DonationAmt',
    ],
    readonlyFormulaKeys: ['Schedule80GGA.TotalDonationAmt80GGA', 'Schedule80GGA.TotalEligibleDonationAmt80GGA'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80GGC',
    itdScheduleName: 'Schedule80GGC',
    angularRoute: 'schedule80ggc',
    addGateDomIds: ['Schedule80GGC.Schedule80GGCDetails_add_lbl'],
    editableKeys: [
      'Schedule80GGC.Schedule80GGCDetails.0.DonationAmt',
    ],
    readonlyFormulaKeys: ['Schedule80GGC.TotalDonationAmt80GGC', 'Schedule80GGC.TotalEligibleDonationAmt80GGC'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleFSI',
    itdScheduleName: 'ScheduleFSI',
    angularRoute: 'schedulefsi',
    addGateDomIds: ['ScheduleFSI.ScheduleFSIDtls_add_lbl'],
    editableKeys: [
      'ScheduleFSI.ScheduleFSIDtls.0.CountryCodeExcludingIndia',
      'ScheduleFSI.ScheduleFSIDtls.0.TaxIdentificationNo',
      'ScheduleFSI.ScheduleFSIDtls.0.IncFromOS',
      'ScheduleFSI.ScheduleFSIDtls.0.TaxPaidOutsideIndia',
    ],
    readonlyFormulaKeys: ['ScheduleFSI.TotalTaxPaidOutsideIndia'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleTR',
    itdScheduleName: 'ScheduleTR',
    angularRoute: 'scheduletr',
    addGateDomIds: ['ScheduleTR1.ScheduleTR_add_lbl'],
    editableKeys: [
      'ScheduleTR1.ScheduleTR.0.CountryCodeExcludingIndia',
      'ScheduleTR1.ScheduleTR.0.TaxReliefClaimed',
    ],
    readonlyFormulaKeys: ['ScheduleTR1.TotalTaxReliefClaimed'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleSPI',
    itdScheduleName: 'ScheduleSPI',
    angularRoute: 'schedulespi',
    addGateDomIds: ['ScheduleSPI.SpecifiedPersonInc_add_lbl'],
    editableKeys: ['ScheduleSPI.SpecifiedPersonInc.0.Amount'],
    readonlyFormulaKeys: ['ScheduleSPI.TotalSPI'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleSI',
    itdScheduleName: 'ScheduleSI',
    angularRoute: 'schedulesi',
    addGateDomIds: [],
    editableKeys: [],
    readonlyFormulaKeys: ['ScheduleSI.TotSplRateInc', 'ScheduleSI.TotSplRateIncTax'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleEI',
    itdScheduleName: 'ScheduleEI',
    angularRoute: 'scheduleei',
    addGateDomIds: [],
    editableKeys: [
      'ScheduleEI.InterestInc',
      'ScheduleEI.NetAgriIncOrOthIncRule7',
      'ScheduleEI.Others',
    ],
    readonlyFormulaKeys: ['ScheduleEI.TotalExemptInc'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedulePTI',
    itdScheduleName: 'SchedulePTI',
    angularRoute: 'schedulepti',
    addGateDomIds: ['SchedulePTI.PassThrInc_add_lbl'],
    editableKeys: ['SchedulePTI.PassThrInc.0.BusTrustName'],
    readonlyFormulaKeys: ['SchedulePTI.TotalPassThrInc'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleIF',
    itdScheduleName: 'ScheduleIF',
    angularRoute: 'scheduleif',
    addGateDomIds: ['ScheduleIF.PartnerFirmDetails_add_lbl'],
    editableKeys: ['ScheduleIF.PartnerFirmDetails.0.FirmName'],
    readonlyFormulaKeys: ['ScheduleIF.TotalProfitShare'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule5A',
    itdScheduleName: 'Schedule5A',
    angularRoute: 'schedule5a',
    addGateDomIds: [],
    editableKeys: ['Schedule5A.NameOfSpouse', 'Schedule5A.PANOfSpouse'],
    readonlyFormulaKeys: [],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleCYLA',
    itdScheduleName: 'ScheduleCYLA',
    angularRoute: 'schedulecyla',
    addGateDomIds: [],
    editableKeys: [],
    readonlyFormulaKeys: ['ScheduleCYLA.TotalCurYr.TotHPlossCurYr', 'ScheduleCYLA.TotalLossSetOff'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleBFLA',
    itdScheduleName: 'ScheduleBFLA',
    angularRoute: 'schedulebfla',
    addGateDomIds: [],
    editableKeys: [],
    readonlyFormulaKeys: ['ScheduleBFLA.TotalBFLossSetOff', 'ScheduleBFLA.IncomeOfCurrYrAftCYLABFLA'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleCFL',
    itdScheduleName: 'ScheduleCFL',
    angularRoute: 'schedulecfl',
    addGateDomIds: [],
    editableKeys: [],
    readonlyFormulaKeys: ['ScheduleCFL.TotalLossCFSummary'],
    allowEmptyConfirm: true,
  },
];

// ---------------------------------------------------------------------------
// ITR-2 Schema Registry (9223.74e476dc3bf0f721.js)
// ---------------------------------------------------------------------------

const ITR2_SCHEMA: readonly ItdScheduleSchemaEntry[] = [
  {
    scheduleKey: 'regime',
    itdScheduleName: 'PartA_GEN1',
    angularRoute: 'parta_gen1',
    addGateDomIds: [],
    editableKeys: [
      'PartA_GEN1.FilingStatus.OptOutNewTaxRegime',
      'PartA_GEN1.FilingStatus.ReturnFileSec',
      'PartA_GEN1.FilingStatus.ResidentialStatus',
      'PartA_GEN1.FilingStatus.BenefitUs115HFlg',
      'PartA_GEN1.FilingStatus.PortugueseCC5A',
      'PartA_GEN1.FilingStatus.AsseseeRepFlg',
      'PartA_GEN1.FilingStatus.FiiFpiFlag',
      'PartA_GEN1.FilingStatus.SeventhProvisio139',
    ],
    readonlyFormulaKeys: [
      'PartA_GEN1.PersonalInfo.PAN',
      'PartA_GEN1.PersonalInfo.DOB',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'salary',
    itdScheduleName: 'ScheduleS',
    angularRoute: 'schedules',
    addGateDomIds: [
      'ScheduleS.Salaries_add_lbl',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
    ],
    editableKeys: [
      'ScheduleS.Salaries.NameOfEmployer',
      'ScheduleS.Salaries.EmployerCategory',
      'ScheduleS.Salaries.TAN',
      'ScheduleS.Salaries.Salarys.Salary',
      'ScheduleS.Salaries.Salarys.ValueOfPerquisites',
      'ScheduleS.Salaries.Salarys.ProfitsinLieuOfSalary',
      'ScheduleS.Salaries.Salarys.IncomeNotified89A',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalNatureDesc',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalOthAmount',
      'ScheduleS.DeductionUs16.ProfessionalTaxUs16iii',
      'ScheduleS.DeductionUs16.EntertainmentAlw16ii',
      'ScheduleEA10_13A.Placeofwork',
      'ScheduleEA10_13A.BasicSalary',
      'ScheduleEA10_13A.DearnessAllwnc',
      'ScheduleEA10_13A.ActlHRARecv',
      'ScheduleEA10_13A.ActlRentPaid',
    ],
    readonlyFormulaKeys: [
      'ScheduleS.NetSalary',
      'ScheduleS.DeductionUnderSection16ia',
      'ScheduleS.TotalGrossSalary',
      'ScheduleS.AllwncExemptUs10.TotalAllwncExemptUs10',
      'ScheduleS.DeductionUs16.DeductionUs16ia',
      'ScheduleS.TotIncUnderHeadSalaries',
      'ScheduleEA10_13A.EligbleExmpAllwncUs13A',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'houseProperty',
    itdScheduleName: 'ScheduleHP',
    angularRoute: 'schedulehp',
    addGateDomIds: ['ScheduleHP.PropertyDetails_add_lbl'],
    editableKeys: [
      'ScheduleHP.PropertyDetails.PropertyOwner',
      'ScheduleHP.PropertyDetails.AsseseeShareProperty',
      'ScheduleHP.PropertyDetails.ifLetOut',
      'ScheduleHP.PropertyDetails.Rentdetails.AnnualLetableValue',
      'ScheduleHP.PropertyDetails.Rentdetails.TotalUnrealizedAndTax',
      'ScheduleHP.PropertyDetails.Rentdetails.LocalTaxes',
      'ScheduleHP.PropertyDetails.Rentdetails.Section24B.Section24BDtls.InterestUs24B',
      'ScheduleHP.PropertyDetails.Rentdetails.ArrearsUnrealizedRentRcvd',
    ],
    readonlyFormulaKeys: [
      'ScheduleHP.PropertyDetails.Rentdetails.BalanceALV',
      'ScheduleHP.PropertyDetails.Rentdetails.AnnualValue',
      'ScheduleHP.PropertyDetails.Rentdetails.ThirtyPercentOfBalance',
      'ScheduleHP.PropertyDetails.Rentdetails.IncomeOfHP',
      'ScheduleHP.TotalIncomeChargeableUnHP',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'capitalGains',
    itdScheduleName: 'ScheduleCGFor23',
    angularRoute: 'schedulecgfor23',
    addGateDomIds: SCHEDULE_CG_LAND_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.DeductSec48.AquisitCost',
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.DeductSec48.ExpOnTrans',
      'ScheduleCGFor23.ShortTermCapGainFor23.NRISecur115AD.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.SaleOnOtherAssets.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.SaleOnOtherAssets.DeductSec48.AquisitCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.FullValueConsdRecvUnUs50C',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.AquisitCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.ImproveCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.ExpOnTrans',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.ExemptionOrDednUs54.TotalExemption',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfBondsDebntr.FullConsideration',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfAssetNA.FullConsideration',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfAssetNA.DeductSec48.AquisitCost',
      'ScheduleCGFor23.CurrYrLosses',
    ],
    readonlyFormulaKeys: [
      'ScheduleCGFor23.TotScheduleCGFor23',
      'ScheduleCGFor23.ShortTermCapGainFor23.TotalSTCG',
      'ScheduleCGFor23.LongTermCapGain23.TotalLTCG',
      'ScheduleCGFor23.SumOfCGIncm',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule112A',
    itdScheduleName: 'Schedule112A',
    angularRoute: 'schedule112a',
    addGateDomIds: ['Schedule112A.Schedule112ADtls_add_lbl'],
    editableKeys: [
      'Schedule112A.Schedule112ADtls.ShareOnOrBefore',
      'Schedule112A.Schedule112ADtls.ISINCode',
      'Schedule112A.Schedule112ADtls.ShareUnitName',
      'Schedule112A.Schedule112ADtls.NumSharesUnits',
      'Schedule112A.Schedule112ADtls.SalePricePerShareUnit',
      'Schedule112A.Schedule112ADtls.CostAcqWithoutIndx',
      'Schedule112A.Schedule112ADtls.AcquisitionCost',
      'Schedule112A.Schedule112ADtls.LTCGBeforelowerB1B2',
      'Schedule112A.Schedule112ADtls.FairMktValuePerShareunit',
      'Schedule112A.Schedule112ADtls.ExpWhollyExclusive',
    ],
    readonlyFormulaKeys: [
      'Schedule112A.TotSaleCnsdrn',
      'Schedule112A.TotCstAcqisn',
      'Schedule112A.TotLTCG112A',
      'Schedule112A.TotDeduct',
      'Schedule112A.TotBalance',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleVDA',
    itdScheduleName: 'ScheduleVDA',
    angularRoute: 'schedulevda',
    addGateDomIds: ['ScheduleVDA.ScheduleVDADtls_add_lbl'],
    editableKeys: [
      'ScheduleVDA.ScheduleVDADtls.DateOfAcquisition',
      'ScheduleVDA.ScheduleVDADtls.DateOfTransfer',
      'ScheduleVDA.ScheduleVDADtls.HeadOfIncome',
      'ScheduleVDA.ScheduleVDADtls.CostOfAcquisition',
      'ScheduleVDA.ScheduleVDADtls.ConsiderationReceived',
    ],
    readonlyFormulaKeys: [
      'ScheduleVDA.TotIncCapGain',
      'ScheduleVDA.ScheduleVDADtls.IncomeFromTransfer',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'otherSources',
    itdScheduleName: 'ScheduleOS',
    angularRoute: 'scheduleos',
    addGateDomIds: [],
    editableKeys: [
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendGross',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.SavBank',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.TermDeposit',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.IntrstFrmIncmTaxRefund',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.AnyOtherInterest',
      'ScheduleOS.IncOthThanOwnRaceHorse.OthersGross.FamilyPension',
      'ScheduleOS.IncOthThanOwnRaceHorse.OthersGross.AnyOtherIncome',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of6',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of9',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of9To15Of12',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of12To15Of3',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of3To31Of3',
      'ScheduleOS.IncChargeableSpecialRates.LottPuzzlOthSrc',
    ],
    readonlyFormulaKeys: [
      'ScheduleOS.TotOthSrcNoRaceHorse',
      'ScheduleOS.IncOthThanOwnRaceHorse.GrossIncChrgblTaxAtAppRate',
      'ScheduleOS.IncOthThanOwnRaceHorse.TotalInterestGross',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80C',
    itdScheduleName: 'Schedule80C',
    angularRoute: 'schedule80c',
    addGateDomIds: SCHEDULE_80C_ADD_GATE_IDS,
    editableKeys: SCHEDULE_80C_EDITABLE_KEYS,
    readonlyFormulaKeys: ['Schedule80C.Total80C'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80D',
    itdScheduleName: 'Schedule80D',
    angularRoute: 'schedule80d',
    addGateDomIds: SCHEDULE_80D_ADD_GATE_IDS,
    editableKeys: [
      'Schedule80D.Sec80DSelfFamSrCtznHealth.SeniorCitizenFlag',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.ParentsSeniorCitizenFlag',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.HlthInsPremSlfFam',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.PrevHlthChckUpSlfFam',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.HlthInsPremSlfFamSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.MedExpSlfFamSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.HlthInsPremParents',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.PrevHlthChckUpParents',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.HlthInsPremParentsSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.MedExpParentsSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.Sch80DInsDtls.HealthInsAmt',
    ],
    readonlyFormulaKeys: [
      'Schedule80D.Sec80DSelfFamSrCtznHealth.EligibleAmountOfDedn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.TotHealthIns',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'deductionsVIA',
    itdScheduleName: 'ScheduleVIA',
    angularRoute: 'schedulevia',
    addGateDomIds: [],
    editableKeys: [
      'ScheduleVIA.UsrDeductUndChapVIA.Section80C',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCC',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployeeOrSE',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCD1B',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployer',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80D',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80DD',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80DDB',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80E',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80EEA',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80G',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80GG',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80TTA',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80TTB',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80U',
    ],
    readonlyFormulaKeys: [
      'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions',
      'ScheduleVIA.DeductUndChapVIA.PartB_ChapVIA_Total',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleFA',
    itdScheduleName: 'ScheduleFA',
    angularRoute: 'schedulefa',
    addGateDomIds: SCHEDULE_FA_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleFA.DtlsForiegnBank.CountryName',
      'ScheduleFA.DtlsForiegnBank.CountryCode',
      'ScheduleFA.DtlsForiegnBank.Bankname',
      'ScheduleFA.DtlsForiegnBank.ForeignAccountNumber',
      'ScheduleFA.DtlsForiegnBank.PeakBalanceDuringPeriod',
      'ScheduleFA.DtlsForiegnBank.ClosingBalance',
      'ScheduleFA.DtlsForeignEquityDebtInterest.CountryName',
      'ScheduleFA.DtlsForeignEquityDebtInterest.NameOfEntity',
      'ScheduleFA.DtlsForeignEquityDebtInterest.InitialValOfInvstmnt',
      'ScheduleFA.DtlsForeignEquityDebtInterest.PeakBalanceDuringPeriod',
      'ScheduleFA.DtlsForeignEquityDebtInterest.ClosingBalance',
      'ScheduleFA.DtlsForeignEquityDebtInterest.TotGrossAmtPaidCredited',
    ],
    readonlyFormulaKeys: [],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleAL',
    itdScheduleName: 'ScheduleAL',
    angularRoute: 'scheduleal',
    addGateDomIds: SCHEDULE_AL_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleAL.ImmovableDetails.Description',
      'ScheduleAL.ImmovableDetails.Amount',
      'ScheduleAL.MovableAsset.DepositsInBank',
      'ScheduleAL.MovableAsset.SharesAndSecurities',
      'ScheduleAL.MovableAsset.InsurancePolicies',
      'ScheduleAL.MovableAsset.LoansAndAdvancesGiven',
      'ScheduleAL.MovableAsset.CashInHand',
      'ScheduleAL.MovableAsset.JewelleryBullionEtc',
      'ScheduleAL.MovableAsset.ArchCollDrawPaintSulpArt',
      'ScheduleAL.MovableAsset.VehiclYachtsBoatsAircrafts',
      'ScheduleAL.LiabilityInRelatAssets',
    ],
    readonlyFormulaKeys: ['ScheduleAL.TotalAssets'],
    allowEmptyConfirm: true,
  },
  ...OPTIONAL_USER_ENABLED_SCHEDULES,
  {
    scheduleKey: 'taxesPaid',
    itdScheduleName: 'TaxPaid',
    angularRoute: 'taxpaid',
    addGateDomIds: SCHEDULE_TAXES_PAID_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleTDS1.TDSonSalary.EmployerOrDeductorOrCollectDetl.TAN',
      'ScheduleTDS1.TDSonSalary.IncChrgSal',
      'ScheduleTDS1.TDSonSalary.TotalTDSSal',
      'ScheduleTDS2.TDSOthThanSalaryDtls.TANOfDeductor',
      'ScheduleTDS2.TDSOthThanSalaryDtls.GrossAmount',
      'ScheduleTDS2.TDSOthThanSalaryDtls.TotTDSOnAmtPaid',
      'ScheduleTCS.TCS.0.AmtTCSClaimedThisYear',
      'ScheduleTCS.TCS.AmtTCSClaimedThisYear',
      'ScheduleIT.TaxPayment.BSRCode',
      'ScheduleIT.TaxPayment.DateDep',
      'ScheduleIT.TaxPayment.SrlNoOfChaln',
      'ScheduleIT.TaxPayment.Amt',
    ],
    readonlyFormulaKeys: SHARED_PART_B_READONLY_KEYS,
    allowEmptyConfirm: true,
  },
];

// ---------------------------------------------------------------------------
// ITR-3 Schema Registry (2130.7f561a5906d3a9cf.js)
// ---------------------------------------------------------------------------

const ITR3_SCHEMA: readonly ItdScheduleSchemaEntry[] = [
  {
    scheduleKey: 'regime',
    itdScheduleName: 'PartA_GEN1',
    angularRoute: 'parta_gen1',
    addGateDomIds: [],
    editableKeys: [
      // Business/profession regime opt-out in ITR-3 uses Form 10-IEA rather than OptOutNewTaxRegime
      'PartA_GEN1.FilingStatus.Form10IEADateOfFiling',
      'PartA_GEN1.FilingStatus.Form10IEAAckNo',
      'PartA_GEN1.FilingStatus.OptOutNewTaxRegimeForm10IEA',
      'PartA_GEN1.FilingStatus.ReturnFileSec',
      'PartA_GEN1.FilingStatus.ResidentialStatus',
      'PartA_GEN1.FilingStatus.SeventhProvisio139',
      'PartA_GEN1.AuditInfo.LiableSec44AAflg',
      'PartA_GEN1.AuditInfo.IncDclrdUs',
      'PartA_GEN1.AuditInfo.TotalSalesExceedOneCr',
      'PartA_GEN1.AuditInfo.LiableSec44ABflg',
    ],
    readonlyFormulaKeys: [
      // OptOutNewTaxRegime toggle is governed by Form 10-IEA in ITR-3 and must not be written directly
      'PartA_GEN1.FilingStatus.OptOutNewTaxRegime',
      'PartA_GEN1.PersonalInfo.PAN',
      'PartA_GEN1.PersonalInfo.DOB',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'salary',
    itdScheduleName: 'ScheduleS',
    angularRoute: 'schedules',
    addGateDomIds: [
      'ScheduleS.Salaries_add_lbl',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls_add_lbl',
    ],
    editableKeys: [
      'ScheduleS.Salaries.NameOfEmployer',
      'ScheduleS.Salaries.EmployerCategory',
      'ScheduleS.Salaries.TAN',
      'ScheduleS.Salaries.Salarys.Salary',
      'ScheduleS.Salaries.Salarys.ValueOfPerquisites',
      'ScheduleS.Salaries.Salarys.ProfitsinLieuOfSalary',
      'ScheduleS.Salaries.Salarys.IncomeNotified89A',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalNatureDesc',
      'ScheduleS.AllwncExemptUs10.AllwncExemptUs10Dtls.SalOthAmount',
      'ScheduleS.DeductionUs16.ProfessionalTaxUs16iii',
      'ScheduleS.DeductionUs16.EntertainmentAlw16ii',
      'ScheduleEA10_13A.Placeofwork',
      'ScheduleEA10_13A.BasicSalary',
      'ScheduleEA10_13A.DearnessAllwnc',
      'ScheduleEA10_13A.ActlHRARecv',
      'ScheduleEA10_13A.ActlRentPaid',
    ],
    readonlyFormulaKeys: [
      'ScheduleS.NetSalary',
      'ScheduleS.DeductionUnderSection16ia',
      'ScheduleS.TotalGrossSalary',
      'ScheduleS.AllwncExemptUs10.TotalAllwncExemptUs10',
      'ScheduleS.DeductionUs16.DeductionUs16ia',
      'ScheduleS.TotIncUnderHeadSalaries',
      'ScheduleEA10_13A.EligbleExmpAllwncUs13A',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'houseProperty',
    itdScheduleName: 'ScheduleHP',
    angularRoute: 'schedulehp',
    addGateDomIds: ['ScheduleHP.PropertyDetails_add_lbl'],
    editableKeys: [
      'ScheduleHP.PropertyDetails.PropertyOwner',
      'ScheduleHP.PropertyDetails.AsseseeShareProperty',
      'ScheduleHP.PropertyDetails.ifLetOut',
      'ScheduleHP.PropertyDetails.Rentdetails.AnnualLetableValue',
      'ScheduleHP.PropertyDetails.Rentdetails.TotalUnrealizedAndTax',
      'ScheduleHP.PropertyDetails.Rentdetails.LocalTaxes',
      // ITR-3 binds Section 24(b) directly; IntOnBorwCap & TotalInterestUs24B are read-only
      'ScheduleHP.PropertyDetails.Rentdetails.Section24B',
      'ScheduleHP.PropertyDetails.Rentdetails.ArrearsUnrealizedRentRcvd',
    ],
    readonlyFormulaKeys: [
      'ScheduleHP.PropertyDetails.Rentdetails.IntOnBorwCap',
      'ScheduleHP.PropertyDetails.Rentdetails.TotalInterestUs24B',
      'ScheduleHP.PropertyDetails.Rentdetails.Section24B.Section24BDtls.InterestUs24B',
      'ScheduleHP.PropertyDetails.Rentdetails.BalanceALV',
      'ScheduleHP.PropertyDetails.Rentdetails.AnnualValue',
      'ScheduleHP.PropertyDetails.Rentdetails.ThirtyPercentOfBalance',
      'ScheduleHP.PropertyDetails.Rentdetails.IncomeOfHP',
      'ScheduleHP.TotalIncomeChargeableUnHP',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'manufacturing',
    itdScheduleName: 'ManufacturingAccount',
    angularRoute: 'manufacturingaccount',
    addGateDomIds: [],
    editableKeys: [
      'ManufacturingAccount.OpeningInventory.OpngStckRawMat',
      'ManufacturingAccount.OpeningInventory.OpngStckWrkinPrgrs',
      'ManufacturingAccount.OpeningInventory.Purchases',
      'ManufacturingAccount.OpeningInventory.DirectWages',
      'ManufacturingAccount.OpeningInventory.DirectExpenses.CarriageInward',
      'ManufacturingAccount.OpeningInventory.DirectExpenses.PowerAndFuel',
      'ManufacturingAccount.OpeningInventory.DirectExpenses.OtherDirectExpenses',
      'ManufacturingAccount.ClosingStock.ClsngStckRawMaterial',
      'ManufacturingAccount.ClosingStock.ClsngStckWrkInPrgrs',
    ],
    readonlyFormulaKeys: [
      'ManufacturingAccount.CostOfGoodsPrdcd',
      'ManufacturingAccount.OpeningInventory.OpngInvntryTotal',
      'ManufacturingAccount.ClosingStock.ClsngStckTotal',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'trading',
    itdScheduleName: 'TradingAccount',
    angularRoute: 'tradingaccount',
    addGateDomIds: [],
    editableKeys: [
      'TradingAccount.SaleOfGoods',
      'TradingAccount.SaleOfServices',
      'TradingAccount.OpngStckOfFinishedStcks',
      'TradingAccount.Purchases',
      'TradingAccount.DirectExpenses',
      'TradingAccount.ClsngStckOfFinishedStcks',
    ],
    readonlyFormulaKeys: [
      'TradingAccount.GrossProfitFrmBusProf',
      'TradingAccount.TotRevenueFrmOperations',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'profitLoss',
    itdScheduleName: 'PARTA_PL',
    angularRoute: 'parta_pl',
    addGateDomIds: [
      'PARTA_PL.PARTA_PL_Gr269_edit',
      'PARTA_PL.NatOfBus44AD_add_lbl',
      'PARTA_PL.NatOfBus44AD_add_another',
      'PARTA_PL.PARTA_PL_Gr293_edit',
      'PARTA_PL.NatOfBus44ADA_add_lbl',
      'PARTA_PL.NatOfBus44ADA_add_another',
    ],
    editableKeys: [
      'PARTA_PL.NatOfBus44AD.0.Code',
      'PARTA_PL.NatOfBus44AD.0.TradeName1',
      'PARTA_PL.NatOfBus44AD.0.Description',
      'PARTA_PL.NatOfBus44ADA.0.Code',
      'PARTA_PL.NatOfBus44ADA.0.TradeName1',
      'PARTA_PL.NatOfBus44ADA.0.Description',
      'PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank',
      'PARTA_PL.PersumptiveInc44AD.GrsTotalTrnOverInCash',
      'PARTA_PL.PersumptiveInc44AD.GrsTrnOverAnyOthMode',
      'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD6Per',
      'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD8Per',
      'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
      'PARTA_PL.PersumptiveInc44ADA.GrsTotalTrnOverInCash44ADA',
      'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverAnyOthMode44ADA',
      'PARTA_PL.PersumptiveInc44ADA.PersumptiveInc44ADA',
      'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
      'PARTA_PL.NoBooksOfAccPL.GrossReceipt',
      'PARTA_PL.NoBooksOfAccPL.GrossProfit',
      'PARTA_PL.NoBooksOfAccPL.Expenses',
      'PARTA_PL.NoBooksOfAccPL.NetProfit',
      'PARTA_PL.NoBooksOfAccPL.SpeculativeGrossRcpt',
      'PARTA_PL.NoBooksOfAccPL.SpeculativeNetProfit',
    ],
    readonlyFormulaKeys: [
      'PARTA_PL.PersumptiveInc44AD.GrsTotalTrnOver',
      'PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD',
      'PARTA_PL.PersumptiveInc44ADA.GrsReceipt',
      'PARTA_PL.DebitsToPL.TotalExpenses',
      'PARTA_PL.CreditsToPL.TotCreditsToPL',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'balanceSheet',
    itdScheduleName: 'PARTA_BS',
    angularRoute: 'parta_bs',
    addGateDomIds: [],
    editableKeys: [
      'PARTA_BS.NoBooksOfAccBS.TotSundryDbtAmt',
      'PARTA_BS.NoBooksOfAccBS.TotSundryCrdtAmt',
      'PARTA_BS.NoBooksOfAccBS.TotStkInTradAmt',
      'PARTA_BS.NoBooksOfAccBS.CashBalAmt',
      'PARTA_BS.FundSrc.PropFund.PropCap',
      'PARTA_BS.FundSrc.LoanFunds.SecuredLoans.TotalSecuredLoans',
      'PARTA_BS.FundSrc.LoanFunds.UnsecuredLoans.TotalUnsecuredLoans',
      'PARTA_BS.FundApply.FixedAsset.GrossBlock',
      'PARTA_BS.FundApply.FixedAsset.Depreciation',
      'PARTA_BS.FundApply.CurrAssetLoanAdv.CurrAsset.CashOrBankBal.CashinHand',
      'PARTA_BS.FundApply.CurrAssetLoanAdv.CurrAsset.CashOrBankBal.BankBal',
    ],
    readonlyFormulaKeys: [
      'PARTA_BS.FundSrc.TotFundSrc',
      'PARTA_BS.FundApply.TotFundApply',
      'PARTA_BS.FundApply.FixedAsset.NetBlock',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'otherInfo43B',
    itdScheduleName: 'PARTA_OI',
    angularRoute: 'parta_oi',
    addGateDomIds: [],
    editableKeys: [
      'PARTA_OI.MethodOfAcct',
      'PARTA_OI.ChangeInMethodOfAcct',
      'PARTA_OI.MethodOfValClgStk.RawMaterial',
      'PARTA_OI.MethodOfValClgStk.FinishedGoods',
      'PARTA_OI.Sec43B.TaxDutyCess',
      'PARTA_OI.Sec43B.EmpContribution',
      'PARTA_OI.Sec43B.BonusComm',
      'PARTA_OI.Sec43B.IntLoanBorrow',
      'PARTA_OI.Sec43B.LeaveEncash',
      'PARTA_OI.Sec43B.MSMEPayment',
      'PARTA_OI.AmtDisallUs40.AmtDisallUs40ia',
      'PARTA_OI.AmtDisallUs40A.CashPaymentExceed10k',
    ],
    readonlyFormulaKeys: [
      'PARTA_OI.Sec43B.Total43BDisallowance',
      'PARTA_OI.AmtDisallUs40.TotalDisallUs40',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'businessBP',
    itdScheduleName: 'ITR3ScheduleBP',
    angularRoute: 'itr3schedulebp',
    addGateDomIds: [],
    editableKeys: [
      'ITR3ScheduleBP.BusinessIncOthThanSpec.ProfBfrTaxPL',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.IncRecCredPLOthHeadDtls.Salary',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.IncRecCredPLOthHeadDtls.HouseProperty',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.IncRecCredPLOthHeadDtls.CapitalGains',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.IncRecCredPLOthHeadDtls.OtherSources',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.PersumptiveInc44AD',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.PersumptiveInc44ADA',
      'ITR3ScheduleBP.SpecBusinessInc.NetPLFrmSpecBus',
      'ITR3ScheduleBP.SpecifiedBusinessInc.NetPLFrmSpecifiedBus',
    ],
    readonlyFormulaKeys: [
      'ITR3ScheduleBP.BusinessIncOthThanSpec.AdjustedPLOthThanSpec',
      'ITR3ScheduleBP.BusinessIncOthThanSpec.TotalAdjustedPL',
      'ITR3ScheduleBP.IncChrgUnHdProftGain',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'capitalGains',
    itdScheduleName: 'ScheduleCGFor23',
    angularRoute: 'schedulecgfor23',
    addGateDomIds: SCHEDULE_CG_LAND_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.DeductSec48.AquisitCost',
      'ScheduleCGFor23.ShortTermCapGainFor23.EquityMFonSTT.DeductSec48.ExpOnTrans',
      'ScheduleCGFor23.ShortTermCapGainFor23.NRISecur115AD.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.SaleOnOtherAssets.FullConsideration',
      'ScheduleCGFor23.ShortTermCapGainFor23.SaleOnOtherAssets.DeductSec48.AquisitCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.FullValueConsdRecvUnUs50C',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.AquisitCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.ImproveCost',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.DeductSec48.ExpOnTrans',
      'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.ExemptionOrDednUs54.TotalExemption',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfBondsDebntr.FullConsideration',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfAssetNA.FullConsideration',
      'ScheduleCGFor23.LongTermCapGain23.SaleOfAssetNA.DeductSec48.AquisitCost',
      'ScheduleCGFor23.CurrYrLosses',
    ],
    readonlyFormulaKeys: [
      'ScheduleCGFor23.TotScheduleCGFor23',
      'ScheduleCGFor23.ShortTermCapGainFor23.TotalSTCG',
      'ScheduleCGFor23.LongTermCapGain23.TotalLTCG',
      'ScheduleCGFor23.SumOfCGIncm',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule112A',
    itdScheduleName: 'Schedule112A',
    angularRoute: 'schedule112a',
    addGateDomIds: ['Schedule112A.Schedule112ADtls_add_lbl'],
    editableKeys: [
      'Schedule112A.Schedule112ADtls.ShareOnOrBefore',
      'Schedule112A.Schedule112ADtls.ISINCode',
      'Schedule112A.Schedule112ADtls.ShareUnitName',
      'Schedule112A.Schedule112ADtls.NumSharesUnits',
      'Schedule112A.Schedule112ADtls.SalePricePerShareUnit',
      'Schedule112A.Schedule112ADtls.CostAcqWithoutIndx',
      'Schedule112A.Schedule112ADtls.AcquisitionCost',
      'Schedule112A.Schedule112ADtls.LTCGBeforelowerB1B2',
      'Schedule112A.Schedule112ADtls.FairMktValuePerShareunit',
      'Schedule112A.Schedule112ADtls.ExpWhollyExclusive',
    ],
    readonlyFormulaKeys: [
      'Schedule112A.TotSaleCnsdrn',
      'Schedule112A.TotCstAcqisn',
      'Schedule112A.TotLTCG112A',
      'Schedule112A.TotDeduct',
      'Schedule112A.TotBalance',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleVDA',
    itdScheduleName: 'ScheduleVDA',
    angularRoute: 'schedulevda',
    addGateDomIds: ['ScheduleVDA.ScheduleVDADtls_add_lbl'],
    editableKeys: [
      'ScheduleVDA.ScheduleVDADtls.DateOfAcquisition',
      'ScheduleVDA.ScheduleVDADtls.DateOfTransfer',
      'ScheduleVDA.ScheduleVDADtls.HeadOfIncome',
      'ScheduleVDA.ScheduleVDADtls.CostOfAcquisition',
      'ScheduleVDA.ScheduleVDADtls.ConsiderationReceived',
    ],
    readonlyFormulaKeys: [
      'ScheduleVDA.TotIncCapGain',
      'ScheduleVDA.ScheduleVDADtls.IncomeFromTransfer',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'otherSources',
    itdScheduleName: 'ScheduleOS',
    angularRoute: 'scheduleos',
    addGateDomIds: [],
    editableKeys: [
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendGross',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.SavBank',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.TermDeposit',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.IntrstFrmIncmTaxRefund',
      'ScheduleOS.IncOthThanOwnRaceHorse.InterestGross.AnyOtherInterest',
      'ScheduleOS.IncOthThanOwnRaceHorse.OthersGross.FamilyPension',
      'ScheduleOS.IncOthThanOwnRaceHorse.OthersGross.AnyOtherIncome',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of6',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Upto15Of9',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of9To15Of12',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of12To15Of3',
      'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of3To31Of3',
      'ScheduleOS.IncChargeableSpecialRates.LottPuzzlOthSrc',
    ],
    readonlyFormulaKeys: [
      'ScheduleOS.TotOthSrcNoRaceHorse',
      'ScheduleOS.IncOthThanOwnRaceHorse.GrossIncChrgblTaxAtAppRate',
      'ScheduleOS.IncOthThanOwnRaceHorse.TotalInterestGross',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80C',
    itdScheduleName: 'Schedule80C',
    angularRoute: 'schedule80c',
    addGateDomIds: SCHEDULE_80C_ADD_GATE_IDS,
    editableKeys: SCHEDULE_80C_EDITABLE_KEYS,
    readonlyFormulaKeys: ['Schedule80C.Total80C'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule80D',
    itdScheduleName: 'Schedule80D',
    angularRoute: 'schedule80d',
    addGateDomIds: SCHEDULE_80D_ADD_GATE_IDS,
    editableKeys: [
      'Schedule80D.Sec80DSelfFamSrCtznHealth.SeniorCitizenFlag',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.ParentsSeniorCitizenFlag',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.HlthInsPremSlfFam',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.PrevHlthChckUpSlfFam',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.HlthInsPremSlfFamSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.MedExpSlfFamSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamSrCtznHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.HlthInsPremParents',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.PrevHlthChckUpParents',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsHIDtls.Sch80DInsDtls.HealthInsAmt',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.HlthInsPremParentsSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.MedExpParentsSrCtzn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DParentsSrCtznHIDtls.Sch80DInsDtls.HealthInsAmt',
    ],
    readonlyFormulaKeys: [
      'Schedule80D.Sec80DSelfFamSrCtznHealth.EligibleAmountOfDedn',
      'Schedule80D.Sec80DSelfFamSrCtznHealth.TotHealthIns',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'deductionsVIA',
    itdScheduleName: 'ScheduleVIA',
    angularRoute: 'schedulevia',
    addGateDomIds: [],
    editableKeys: [
      // Section80C & Section80D are populated strictly via Schedule80C / Schedule80D in ITR-3
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCC',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployeeOrSE',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCD1B',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80CCDEmployer',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80DD',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80DDB',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80E',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80EEA',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80G',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80GG',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80TTA',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80TTB',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80U',
    ],
    readonlyFormulaKeys: [
      'ScheduleVIA.UsrDeductUndChapVIA.Section80C',
      'ScheduleVIA.UsrDeductUndChapVIA.Section80D',
      'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions',
      'ScheduleVIA.DeductUndChapVIA.PartB_ChapVIA_Total',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleFA',
    itdScheduleName: 'ScheduleFA',
    angularRoute: 'schedulefa',
    addGateDomIds: SCHEDULE_FA_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleFA.DtlsForiegnBank.CountryName',
      'ScheduleFA.DtlsForiegnBank.CountryCode',
      'ScheduleFA.DtlsForiegnBank.Bankname',
      'ScheduleFA.DtlsForiegnBank.ForeignAccountNumber',
      'ScheduleFA.DtlsForiegnBank.PeakBalanceDuringPeriod',
      'ScheduleFA.DtlsForiegnBank.ClosingBalance',
      'ScheduleFA.DtlsForeignEquityDebtInterest.CountryName',
      'ScheduleFA.DtlsForeignEquityDebtInterest.NameOfEntity',
      'ScheduleFA.DtlsForeignEquityDebtInterest.InitialValOfInvstmnt',
      'ScheduleFA.DtlsForeignEquityDebtInterest.PeakBalanceDuringPeriod',
      'ScheduleFA.DtlsForeignEquityDebtInterest.ClosingBalance',
      'ScheduleFA.DtlsForeignEquityDebtInterest.TotGrossAmtPaidCredited',
    ],
    readonlyFormulaKeys: [],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleAL',
    itdScheduleName: 'ScheduleAL',
    angularRoute: 'scheduleal',
    addGateDomIds: SCHEDULE_AL_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleAL.ImmovableDetails.Description',
      'ScheduleAL.ImmovableDetails.Amount',
      'ScheduleAL.MovableAsset.DepositsInBank',
      'ScheduleAL.MovableAsset.SharesAndSecurities',
      'ScheduleAL.MovableAsset.InsurancePolicies',
      'ScheduleAL.MovableAsset.LoansAndAdvancesGiven',
      'ScheduleAL.MovableAsset.CashInHand',
      'ScheduleAL.MovableAsset.JewelleryBullionEtc',
      'ScheduleAL.MovableAsset.ArchCollDrawPaintSulpArt',
      'ScheduleAL.MovableAsset.VehiclYachtsBoatsAircrafts',
      'ScheduleAL.LiabilityInRelatAssets',
    ],
    readonlyFormulaKeys: ['ScheduleAL.TotalAssets'],
    allowEmptyConfirm: true,
  },
  ...OPTIONAL_USER_ENABLED_SCHEDULES,
  {
    scheduleKey: 'taxesPaid',
    itdScheduleName: 'TaxPaid',
    angularRoute: 'taxpaid',
    addGateDomIds: SCHEDULE_TAXES_PAID_ADD_GATE_IDS,
    editableKeys: [
      'ScheduleTDS1.TDSonSalary.EmployerOrDeductorOrCollectDetl.TAN',
      'ScheduleTDS1.TDSonSalary.IncChrgSal',
      'ScheduleTDS1.TDSonSalary.TotalTDSSal',
      'ScheduleTDS2.TDSOthThanSalaryDtls.TANOfDeductor',
      'ScheduleTDS2.TDSOthThanSalaryDtls.GrossAmount',
      'ScheduleTDS2.TDSOthThanSalaryDtls.TotTDSOnAmtPaid',
      'ScheduleTCS.TCS.0.AmtTCSClaimedThisYear',
      'ScheduleTCS.TCS.AmtTCSClaimedThisYear',
      'ScheduleIT.TaxPayment.BSRCode',
      'ScheduleIT.TaxPayment.DateDep',
      'ScheduleIT.TaxPayment.SrlNoOfChaln',
      'ScheduleIT.TaxPayment.Amt',
    ],
    readonlyFormulaKeys: SHARED_PART_B_READONLY_KEYS,
    allowEmptyConfirm: true,
  },
];

// ---------------------------------------------------------------------------
// ITR-1 (Sahaj - fo-itr1-ay2026) & ITR-4 (Sugam - fo-itr4-ay2026) Schema Registries
// Verified AY 2026-27 portal paths — ZERO Aadhaar fields.
// ---------------------------------------------------------------------------

const P1_HP_PREFIX = 'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.PropertyDetails.0';
const P4_HP_PREFIX = 'Gross_Total_Income.Income_From_HP.PropertyDetails.0';

function buildHpEditableKeys(prefix: string): string[] {
  return [
    `${prefix}.AddressDetailWithZipCode.AddrDetail`,
    `${prefix}.AddressDetailWithZipCode.CityOrTownOrDistrict`,
    `${prefix}.AddressDetailWithZipCode.StateCode_select`,
    `${prefix}.AddressDetailWithZipCode.CountryCode_select`,
    `${prefix}.AddressDetailWithZipCode.PinCode`,
    `${prefix}.PropertyOwner_select`,
    `${prefix}.PropCoOwnedFlg_select`,
    `${prefix}.IfLetOut_select`,
    `${prefix}.TenantDetails.0.NameofTenant`,
    `${prefix}.TenantDetails.0.PANofTenant`,
    `${prefix}.TenantDetails.0.PANTANofTenant`,
    `${prefix}.Rentdetails.AnnualLetableValue`,
    `${prefix}.Rentdetails.RentNotRealized`,
    `${prefix}.Rentdetails.LocalTaxes`,
    `${prefix}.Rentdetails.ArrearsUnrealizedRentRcvd`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanTknFrom_select`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.BankOrInstnName`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanAccNoOfBankOrInstnRefNo`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.DateofLoan_input`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.TotalLoanAmt`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.LoanOutstndngAmt`,
    `${prefix}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls.0.InterestUs24B`,
  ];
}

function buildHpReadonlyKeys(prefix: string): string[] {
  return [
    `${prefix}.AddressDetailWithZipCode.ZipCode`,
    `${prefix}.Rentdetails.IntOnBorwCap`,
    `${prefix}.Rentdetails.ScheduleUs24B.TotalInterestUs24B`,
  ];
}

const SHARED_TDS1_EDITABLE_KEYS: readonly string[] = [
  'Tax_Paid.TDSonSalaries.TDSonSalary.0.EmployerOrDeductorOrCollectDetl.TAN',
  'Tax_Paid.TDSonSalaries.TDSonSalary.0.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName',
  'Tax_Paid.TDSonSalaries.TDSonSalary.0.IncChrgSal',
  'Tax_Paid.TDSonSalaries.TDSonSalary.0.TotalTDSSal',
];

const ITR1_SCHEMA: readonly ItdScheduleSchemaEntry[] = [
  {
    scheduleKey: 'regime',
    itdScheduleName: 'Personal_Information',
    angularRoute: 'personal_information',
    addGateDomIds: [],
    editableKeys: [
      'Personal_Information.EmployerCategory_select',
      'Personal_Information.FilingStatus.OptOutNewTaxRegime',
      'Personal_Information.FilingStatus.AsseseeRepFlg',
    ],
    readonlyFormulaKeys: [
      'PartA_GEN1.PersonalInfo.PAN',
      'PartA_GEN1.PersonalInfo.DOB',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'salary',
    itdScheduleName: 'ScheduleS',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary_edit',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.PerquisitesValue',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfitsInSalary',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls.0.SalNatureDesc_select',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.AllwncExemptUs10Dtls.0.SalOthAmount',
    ],
    readonlyFormulaKeys: [
      'ScheduleS.NetSalary',
      'ScheduleS.DeductionUnderSection16ia',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.GrossSalary',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.TotalAllwncExemptUs10',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.DeductionUs16',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.DeductionUs16ia',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.EntertainmentAlw16ii',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.ProfessionalTaxUs16iii',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.DtlsSalUsSec171',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'houseProperty',
    itdScheduleName: 'ScheduleHP',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      `${P1_HP_PREFIX}_edit`,
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.PropertyDetails_add_another',
      `${P1_HP_PREFIX}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls_add_another`,
    ],
    editableKeys: buildHpEditableKeys(P1_HP_PREFIX),
    readonlyFormulaKeys: [
      ...buildHpReadonlyKeys(P1_HP_PREFIX),
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.TotalIncomeOfHP',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_HP.TotalIncomeChargeableUnHP',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'otherSources',
    itdScheduleName: 'ScheduleOS',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc.0.OthSrcNatureDesc_select',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.OthersIncDtlsOthSrc.0.OthSrcOthAmount',
    ],
    readonlyFormulaKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.IncomeOthSrc',
      'Gross_Total_Income.ITR1_IncomeDeductions.Income_From_OS.IncomeOthSrc',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'scheduleEI',
    itdScheduleName: 'ScheduleEI',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.0.Category_select',
      'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.0.SubCategory_select',
      'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Dtls.0.OthAmount',
    ],
    readonlyFormulaKeys: [
      'ScheduleEI.TotalExemptInc',
      'Gross_Total_Income.ITR1_IncomeDeductions.Exempt_Income.ExemptIncAgriOthUs10Total',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule112A',
    itdScheduleName: 'Schedule112A',
    angularRoute: 'gross_total_income',
    addGateDomIds: [],
    editableKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotSaleCnsdrn',
      'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.TotCstAcqisn',
    ],
    readonlyFormulaKeys: [
      'Gross_Total_Income.ITR1_IncomeDeductions.LTCG112A.LongCap112A',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'deductionsVIA',
    itdScheduleName: 'ScheduleVIA',
    angularRoute: 'total_deductions',
    addGateDomIds: ['Total_Deductions.ScheduleVIA.Sec80CCD2_edit'],
    editableKeys: [
      'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer',
    ],
    readonlyFormulaKeys: [
      'Total_Deductions.ScheduleVIA.Sec80CCD2.SysSection80CCDEmployer',
      'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'taxesPaid',
    itdScheduleName: 'Tax_Paid',
    angularRoute: 'tax_paid',
    addGateDomIds: [
      'Tax_Paid.TDSonSalaries.TDSonSalary_add_another',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal_add_another',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details_add_another',
      'Tax_Paid.ScheduleTCS.TCS_add_another',
      'Tax_Paid.TaxPayments.TaxPayment_add_another',
    ],
    editableKeys: [
      ...SHARED_TDS1_EDITABLE_KEYS,
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.EmployerOrDeductorOrCollectDetl.TAN',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.TDSSection_select',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.AmtForTaxDeduct',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.DeductedYr_select',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.TotTDSOnAmtPaid',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSal.0.ClaimOutOfTotTDSOnAmtPaid',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.PANofTenant',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.NameOfTenant',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.TDSSection_select',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.GrsRcptToTaxDeduct',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.DeductedYr_select',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.TDSDeducted',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.TDSClaimed',
      'Tax_Paid.ScheduleTCS.TCS.0.EmployerOrDeductorOrCollectDetl.TAN',
      'Tax_Paid.ScheduleTCS.TCS.0.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName',
      'Tax_Paid.ScheduleTCS.TCS.0.AmtTaxCollected',
      'Tax_Paid.ScheduleTCS.TCS.0.CollectedYr_select',
      'Tax_Paid.ScheduleTCS.TCS.0.TotalTCS',
      'Tax_Paid.ScheduleTCS.TCS.0.AmtTCSClaimedThisYear',
      'Tax_Paid.TaxPayments.TaxPayment.0.BSRCode',
      'Tax_Paid.TaxPayments.TaxPayment.0.DateDep_input',
      'Tax_Paid.TaxPayments.TaxPayment.0.SrlNoOfChaln',
      'Tax_Paid.TaxPayments.TaxPayment.0.Amt',
    ],
    readonlyFormulaKeys: SHARED_PART_B_READONLY_KEYS,
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'partB_TTI',
    itdScheduleName: 'PartB_TTI',
    angularRoute: 'total_tax_liability',
    addGateDomIds: [],
    editableKeys: ['Total_Tax_Liability.Computatin_of_Tax.Section89'],
    readonlyFormulaKeys: [
      'Total_Tax_Liability.Computation_of_Income.TotalIncome',
      'Total_Tax_Liability.Computatin_of_Tax.Tax_Pay_Tot_Inc.TotalTaxPayable',
      'Total_Tax_Liability.Total_Int_fee.IntrstPayUs234A',
      'Total_Tax_Liability.Total_Int_fee.IntrstPayUs234B',
      'Total_Tax_Liability.Total_Int_fee.IntrstPayUs234C',
      'Total_Tax_Liability.Total_Int_fee.LateFilingFee234F',
      'Total_Tax_Liability.Total_Int_fee.FeeFurnish234I',
      ...SHARED_PART_B_READONLY_KEYS,
    ],
    allowEmptyConfirm: true,
  },
  ...OPTIONAL_USER_ENABLED_SCHEDULES,
];

const ITR4_SCHEMA: readonly ItdScheduleSchemaEntry[] = [
  {
    scheduleKey: 'regime',
    itdScheduleName: 'Personal_Information',
    angularRoute: 'personal_information',
    addGateDomIds: [],
    editableKeys: [
      'Personal_Information.EmployerCategory_select',
      'Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime',
      'Personal_Information.FilingStatus.TaxRegimeDetails.F10IEACurrAYOldRegime',
      'Personal_Information.FilingStatus.TaxRegimeDetails.F10IEADateCurrAYOldTax_input',
      'Personal_Information.FilingStatus.TaxRegimeDetails.F10IEAAckNoCurrAYOldTax',
      'Personal_Information.FilingStatus.AsseseeRepFlg',
    ],
    readonlyFormulaKeys: ['Personal_Information.Status_select'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'businessBP',
    itdScheduleName: 'ITR3ScheduleBP',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.Income_From_BP_edit',
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another',
      'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE_add_another',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.NameOfBusiness',
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.CodeAD_select',
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.Description',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOverInCash',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverAnyOthMode',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD6Per',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD8Per',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.NameOfBusiness',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.CodeADA_select',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.Description',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTotalTrnOverInCash44ADA',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverAnyOthMode44ADA',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
      'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.NameOfBusiness',
      'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.CodeAE_select',
      'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE.0.Description',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.0.RegNumberGoodsCarriage',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.0.OwnedLeasedHiredFlag_select',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.0.TonnageCapacity',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.0.HoldingPeriod',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE.0.PresumptiveIncome',
    ],
    readonlyFormulaKeys: [
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOver',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.GrsTotalTrnOver',
      'Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.TotPersumptiveInc44AD',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsReceipt',
      'Gross_Total_Income.Income_From_BP.P44AEObject.PersumptiveInc44AE.TotPersumInc44AE',
      'Gross_Total_Income.Income_From_BP.P44AEObject.PersumptiveInc44AE.SalInterestByFirm',
      'PersumptiveInc44AD.GrsTotalTrnOver',
      'PersumptiveInc44AD.TotPersumptiveInc44AD',
      'PersumptiveInc44ADA.GrsReceipt',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'salary',
    itdScheduleName: 'ScheduleS',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.Income_From_Salary_edit',
      'Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.Income_From_Salary.NatureOfSalary',
      'Gross_Total_Income.Income_From_Salary.PerquisitesValue',
      'Gross_Total_Income.Income_From_Salary.ProfitsInSalary',
      'Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls.0.SalNatureDesc_select',
      'Gross_Total_Income.Income_From_Salary.AllwncExemptUs10Dtls.0.SalOthAmount',
    ],
    readonlyFormulaKeys: [
      'ScheduleS.NetSalary',
      'ScheduleS.DeductionUnderSection16ia',
      'Gross_Total_Income.Income_From_Salary.GrossSalary',
      'Gross_Total_Income.Income_From_Salary.TotalAllwncExemptUs10',
      'Gross_Total_Income.Income_From_Salary.DeductionUs16',
      'Gross_Total_Income.Income_From_Salary.DeductionUs16ia',
      'Gross_Total_Income.Income_From_Salary.EntertainmentAlw16ii',
      'Gross_Total_Income.Income_From_Salary.ProfessionalTaxUs16iii',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'houseProperty',
    itdScheduleName: 'ScheduleHP',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      `${P4_HP_PREFIX}_edit`,
      'Gross_Total_Income.Income_From_HP.PropertyDetails_add_another',
      `${P4_HP_PREFIX}.Rentdetails.ScheduleUs24B.ScheduleUs24BDtls_add_another`,
    ],
    editableKeys: buildHpEditableKeys(P4_HP_PREFIX),
    readonlyFormulaKeys: buildHpReadonlyKeys(P4_HP_PREFIX),
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'otherSources',
    itdScheduleName: 'ScheduleOS',
    angularRoute: 'gross_total_income',
    addGateDomIds: [
      'Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc_add_another',
    ],
    editableKeys: [
      'Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc.0.Grp3.OthSrcNatureDesc_select',
      'Gross_Total_Income.Income_From_OS.OthersIncDtlsOthSrc.0.Grp3.OthSrcOthAmount',
    ],
    readonlyFormulaKeys: [],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'dei',
    itdScheduleName: 'Disclosure_Exempt_Income',
    angularRoute: 'disclosure_exempt_income',
    addGateDomIds: [
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness_edit',
      'Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN_add_another',
      'Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls_add_another',
    ],
    editableKeys: [
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.PartnerMemberOwnCapital',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SecuredLoans',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.UnSecuredLoans',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.Advances',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SundryCreditors',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.OthrCurrLiab',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.FixedAssets',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.Investments',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.Inventories',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SundryDebtors',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.BalWithBanks',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.CashInHand',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.LoansAndAdvances',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.OtherAssets',
      'Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN.0.GSTINNo',
      'Disclosure_Exempt_Income.TurnoverGrsRcptForGSTINObj.TurnoverGrsRcptForGSTIN.0.AmtTurnGrossRcptGSTIN',
      'Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.0.Category_select',
      'Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.0.SubCategory_select',
      'Disclosure_Exempt_Income.Exempt_Income.ExemptUs10Dtls.0.OthAmount',
    ],
    readonlyFormulaKeys: [
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.TotCapLiabilities',
      'Disclosure_Exempt_Income.FinanclPartclrOfBusiness.TotalAssets',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'schedule112A',
    itdScheduleName: 'Schedule112A',
    angularRoute: 'ltcg112a',
    addGateDomIds: [],
    editableKeys: [
      'LTCG112A.TotSaleCnsdrn',
      'LTCG112A.TotCstAcqisn',
    ],
    readonlyFormulaKeys: ['LTCG112A.LongCap112A'],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'deductionsVIA',
    itdScheduleName: 'ScheduleVIA',
    angularRoute: 'total_deductions',
    addGateDomIds: ['Total_Deductions.ScheduleVIA.Sec80CCD2_edit'],
    editableKeys: [
      'Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer',
    ],
    readonlyFormulaKeys: [
      'Total_Deductions.ScheduleVIA.Sec80CCD2.SysSection80CCDEmployer',
      'ScheduleVIA.DeductUndChapVIA.TotalChapVIADeductions',
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'taxesPaid',
    itdScheduleName: 'Tax_Paid',
    angularRoute: 'tax_paid',
    addGateDomIds: [
      'Tax_Paid.TDSonSalaries.TDSonSalary_add_another',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls_add_another',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details_add_another',
      'Tax_Paid.ScheduleTCS.TCS_add_another',
      'Tax_Paid.ScheduleIT.TaxPayment_add_another',
    ],
    editableKeys: [
      ...SHARED_TDS1_EDITABLE_KEYS,
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.TANOfDeductor',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.TDSSection_select',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp5.DeductedYr_select',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp5.BroughtFwdTDSAmt',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp6.TDSDeducted',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp7.TDSClaimed',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp8.GrossAmount',
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.Grp8.HeadOfIncome_select',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.PANofTenant',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.TDSSection_select',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp9.DeductedYr_select',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp9.BroughtFwdTDSAmt',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp10.TDSDeducted',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp11.TDSClaimed',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp12.GrossAmount',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.Grp12.HeadOfIncome_select',
      'Tax_Paid.ScheduleTCS.TCS.0.EmployerOrDeductorOrCollectDetl.TAN',
      'Tax_Paid.ScheduleTCS.TCS.0.EmployerOrDeductorOrCollectDetl.EmployerOrDeductorOrCollecterName',
      'Tax_Paid.ScheduleTCS.TCS.0.Amtfrom26AS',
      'Tax_Paid.ScheduleTCS.TCS.0.TotalTCS',
      'Tax_Paid.ScheduleTCS.TCS.0.AmtTCSClaimedThisYear',
      'Tax_Paid.ScheduleIT.TaxPayment.0.BSRCode',
      'Tax_Paid.ScheduleIT.TaxPayment.0.DateDep_input',
      'Tax_Paid.ScheduleIT.TaxPayment.0.SrlNoOfChaln',
      'Tax_Paid.ScheduleIT.TaxPayment.0.Amt',
    ],
    readonlyFormulaKeys: [
      'Tax_Paid.TDSonOthThanSals.TDSonOthThanSalDtls.0.TDSCreditCarriedFwd',
      'Tax_Paid.ScheduleTDS3Dtls.TDS3Details.0.TDSCreditCarriedFwd',
      ...SHARED_PART_B_READONLY_KEYS,
    ],
    allowEmptyConfirm: true,
  },
  {
    scheduleKey: 'partB_TTI',
    itdScheduleName: 'PartB_TTI',
    angularRoute: 'total_tax_liability',
    addGateDomIds: [],
    editableKeys: ['Total_Tax_Liability.Computatin_of_Tax.Section89'],
    readonlyFormulaKeys: [
      'Total_Tax_Liability.Computatin_of_Tax.Tax_Pay_Tot_Inc.TotalTaxPayable',
      'Total_Tax_Liability.Computatin_of_Tax.IntrstPayUs234A',
      'Total_Tax_Liability.Computatin_of_Tax.IntrstPayUs234B',
      'Total_Tax_Liability.Computatin_of_Tax.IntrstPayUs234C',
      'Total_Tax_Liability.Computatin_of_Tax.LateFilingFee234F',
      'Total_Tax_Liability.Computatin_of_Tax.FeeFurnish234I',
      ...SHARED_PART_B_READONLY_KEYS,
    ],
    allowEmptyConfirm: true,
  },
  ...OPTIONAL_USER_ENABLED_SCHEDULES,
];

const SCHEMA_BY_FORM: Record<ItrFormCode, readonly ItdScheduleSchemaEntry[]> = {
  'ITR-1': ITR1_SCHEMA,
  'ITR-2': ITR2_SCHEMA,
  'ITR-3': ITR3_SCHEMA,
  'ITR-4': ITR4_SCHEMA,
};

const READONLY_INDEX_BY_FORM: Record<ItrFormCode, ReadonlySet<string>> = {
  'ITR-1': buildReadonlyIndex(ITR1_SCHEMA),
  'ITR-2': buildReadonlyIndex(ITR2_SCHEMA),
  'ITR-3': buildReadonlyIndex(ITR3_SCHEMA),
  'ITR-4': buildReadonlyIndex(ITR4_SCHEMA),
};

function buildReadonlyIndex(entries: readonly ItdScheduleSchemaEntry[]): ReadonlySet<string> {
  const index = new Set<string>();
  for (const key of SHARED_PART_B_READONLY_KEYS) {
    index.add(key);
    index.add(key.toLowerCase());
  }
  for (const entry of entries) {
    for (const key of entry.readonlyFormulaKeys) {
      index.add(key);
      index.add(key.toLowerCase());
    }
  }
  return index;
}

/**
 * Returns the ordered schedule schema registry for the given ITR form.
 * Returns a fresh array copy so callers cannot mutate the module registry.
 */
export function getSchemaForForm(form: ItrFormCode): ItdScheduleSchemaEntry[] {
  return [...SCHEMA_BY_FORM[form]];
}

/**
 * Looks up a single schedule schema entry by logical `scheduleKey` for the given ITR form.
 */
export function getScheduleEntry(
  form: ItrFormCode,
  scheduleKey: string,
): ItdScheduleSchemaEntry | undefined {
  return SCHEMA_BY_FORM[form].find((entry) => entry.scheduleKey === scheduleKey);
}

/**
 * Returns `true` if the given ITD form control path is a computed read-only formula field
 * that must NEVER be written to (only read back for post-fill assertions).
 */
export function isReadonlyFormulaKey(form: ItrFormCode, key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  const index = READONLY_INDEX_BY_FORM[form];
  return index.has(trimmed) || index.has(trimmed.toLowerCase());
}
