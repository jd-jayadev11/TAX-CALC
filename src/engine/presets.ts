import { TaxInputState, ThemeId } from './types';

export const STORAGE_KEY = 'tax_calc_ty2026_v1';

export interface ThemeMeta {
  id: ThemeId;
  shortName: string;
  fullName: string;
  swatchLight: string;
  swatchDark: string;
  accentLight: string;
  accentDark: string;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'sovereign',
    shortName: 'Sovereign',
    fullName: 'SOVEREIGN MINT & OBSIDIAN',
    swatchLight: '#F7F6F2',
    swatchDark: '#0B0C0E',
    accentLight: '#9A7B3E',
    accentDark: '#D4AF37',
  },
  {
    id: 'kyoto',
    shortName: 'Kyoto',
    fullName: 'KYOTO MATCHA & SUMI',
    swatchLight: '#F4F5F0',
    swatchDark: '#0D110F',
    accentLight: '#3B624C',
    accentDark: '#7FA88E',
  },
  {
    id: 'jaipur',
    shortName: 'Jaipur',
    fullName: 'JAIPUR TERRACOTTA & SANDSTONE',
    swatchLight: '#FAF5F0',
    swatchDark: '#120E0D',
    accentLight: '#B85038',
    accentDark: '#E07A5F',
  },
  {
    id: 'nordic',
    shortName: 'Nordic',
    fullName: 'NORDIC MONOCHROME & PLASMA',
    swatchLight: '#F3F4F6',
    swatchDark: '#050507',
    accentLight: '#5B21B6',
    accentDark: '#A78BFA',
  },
];

export function createEmptyTaxState(): TaxInputState {
  return {
    profile: {
      entityType: 'individual',
      residentialStatus: 'resident',
      ageBracket: 'under60',
    },
    employers: [
      {
        id: 'emp-1',
        label: 'Primary Employer',
        basicDa: 0,
        hraReceived: 0,
        ltaReceived: 0,
        ltaExempt: 0,
        specialAllowances: 0,
        perquisites: 0,
        profitsInLieu: 0,
        employerNps: 0,
        professionalTax: 0,
      },
    ],
    hra: {
      enabled: false,
      annualRentPaid: 0,
      isMetro: true,
      landlordName: '',
      landlordPan: '',
      coOwnerSplit: false,
      coOwnerCount: 2,
      tenantName: '',
      propertyAddress: '',
      paymentMode: 'UPI',
      receiptFrequency: 'monthly',
    },
    properties: [],
    business: {
      grossReceipts44ADA: 0,
      profitPercent44ADA: 50,
      digitalReceipts44AD: 0,
      cashReceipts44AD: 0,
      fnoNetPnl: 0,
      fnoExpenses: 0,
      fnoAbsoluteTurnover: 0,
      intradayNetPnl: 0,
      regularBooksNetProfit: 0,
    },
    capitalGains: {
      stcg111A: 0,
      ltcg112A: 0,
      realEstate: {
        saleConsideration: 0,
        purchaseCost: 0,
        acquiredBeforeJuly23_2024: false,
        indexedCost: 0,
      },
      otherLtcg112: 0,
      debtAndOtherStcg: 0,
      cryptoSaleValue: 0,
      cryptoAcquisitionCost: 0,
      stcl: 0,
      ltcl: 0,
      exemptions: {
        sec86_54F: {
          applyToComputation: false,
          netSaleConsideration: 0,
          plannedInvestment: 0,
          ownsAtMostOneHouse: true,
        },
        sec82_54: {
          applyToComputation: false,
          plannedInvestment: 0,
        },
        sec85_54EC: {
          applyToComputation: false,
          plannedBondInvestment: 0,
        },
      },
      harvesting: {
        applySimulatedLoss: false,
        simulatedStcl: 0,
        simulatedLtcl: 0,
      },
    },
    otherSources: {
      savingsInterest: 0,
      fdRdBondInterest: 0,
      dividends: 0,
      familyPension: 0,
      taxableGifts: 0,
      lotteryAndGaming: 0,
    },
    deductions: {
      isGovtEmployeeForNps: false,
      agnipath80CCH: 0,
      sec123_80C: 0,
      selfNps80CCD1B: 0,
      healthSelfFamily: 0,
      healthSelfPreventive: 0,
      healthParents: 0,
      healthParentsAreSenior: false,
      educationLoan80E: 0,
      homeLoanExtra80EEA_EEB: 0,
      disability80U_80DD: 0,
      rentWithoutHra80GG: 0,
      donations80G_100: 0,
      donations80G_50: 0,
    },
    taxesPaid: {
      tdsSalary: 0,
      tdsOther: 0,
      tcsCollected: 0,
      advanceAndSelfAssessmentTax: 0,
    },
    advanceTax: {
      regimeOverride: 'recommended',
      usePresumptiveSingleInstallment: false,
      simulationDate: '2026-12-15',
      monthsAfterMarchFor234B: 4,
      quarterlyMatrix: {
        stcg111A: [0, 0, 0, 0, 0],
        ltcg112A: [0, 0, 0, 0, 0],
        otherCg: [0, 0, 0, 0, 0],
        dividends: [0, 0, 0, 0, 0],
        casualIncome: [0, 0, 0, 0, 0],
      },
      challans: [],
    },
    foreignAssets: [],
    foreignIncome: [],
    scheduleAL: {
      immovablePropertyCost: 0,
      jewelleryBullion: 0,
      vehiclesYachtsAircraft: 0,
      bankDepositsAndCash: 0,
      sharesAndSecurities: 0,
      insurancePolicies: 0,
      loansAndAdvancesGiven: 0,
      totalLiabilities: 0,
    },
    cflLedger: [],
    reconciliation: {},
    savedScenarios: [],
  };
}

export interface DemoPersona {
  id: string;
  label: string;
  subtitle: string;
  state: TaxInputState;
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    id: 'salaried-1275',
    label: '₹12.75L Salaried',
    subtitle: 'Zero tax under New Regime via ₹75K Std Ded + Sec 156 (87A)',
    state: {
      ...createEmptyTaxState(),
      employers: [
        {
          id: 'emp-1',
          label: 'Primary Employer',
          basicDa: 6_37_500,
          hraReceived: 2_55_000,
          ltaReceived: 0,
          ltaExempt: 0,
          specialAllowances: 3_82_500,
          perquisites: 0,
          profitsInLieu: 0,
          employerNps: 0,
          professionalTax: 2_400,
        },
      ],
      hra: {
        ...createEmptyTaxState().hra,
        enabled: true,
        annualRentPaid: 2_40_000,
        isMetro: true,
      },
      otherSources: {
        savingsInterest: 0,
        fdRdBondInterest: 0,
        dividends: 0,
        familyPension: 0,
        taxableGifts: 0,
        lotteryAndGaming: 0,
      },
      deductions: {
        ...createEmptyTaxState().deductions,
        sec123_80C: 1_50_000,
        healthSelfFamily: 25_000,
      },
      taxesPaid: {
        tdsSalary: 0,
        tdsOther: 0,
        tcsCollected: 0,
        advanceAndSelfAssessmentTax: 0,
      },
    },
  },
  {
    id: 'tech-equity-28',
    label: '₹28L Tech + Equity',
    subtitle: 'High salary, Employer NPS, Equity LTCG/STCG & Home Loan',
    state: {
      ...createEmptyTaxState(),
      employers: [
        {
          id: 'emp-1',
          label: 'Primary Employer',
          basicDa: 12_00_000,
          hraReceived: 4_80_000,
          ltaReceived: 60_000,
          ltaExempt: 45_000,
          specialAllowances: 6_60_000,
          perquisites: 1_20_000,
          profitsInLieu: 0,
          employerNps: 1_20_000,
          professionalTax: 2_400,
        },
      ],
      hra: {
        ...createEmptyTaxState().hra,
        enabled: true,
        annualRentPaid: 4_20_000,
        isMetro: true,
      },
      properties: [
        {
          id: 'prop-1',
          label: 'Self-Occupied Residence',
          type: 'self-occupied',
          grossAnnualRent: 0,
          municipalTaxes: 0,
          homeLoanInterest: 2_00_000,
        },
      ],
      capitalGains: {
        ...createEmptyTaxState().capitalGains,
        stcg111A: 1_40_000,
        ltcg112A: 2_60_000,
        realEstate: {
          saleConsideration: 0,
          purchaseCost: 0,
          acquiredBeforeJuly23_2024: false,
          indexedCost: 0,
        },
        otherLtcg112: 0,
        debtAndOtherStcg: 35_000,
        cryptoSaleValue: 0,
        cryptoAcquisitionCost: 0,
        stcl: 0,
        ltcl: 0,
      },
      otherSources: {
        savingsInterest: 14_000,
        fdRdBondInterest: 42_000,
        dividends: 28_000,
        familyPension: 0,
        taxableGifts: 0,
        lotteryAndGaming: 0,
      },
      deductions: {
        ...createEmptyTaxState().deductions,
        sec123_80C: 1_50_000,
        selfNps80CCD1B: 50_000,
        healthSelfFamily: 25_000,
        healthParents: 50_000,
        healthParentsAreSenior: true,
      },
      taxesPaid: {
        tdsSalary: 3_40_000,
        tdsOther: 7_000,
        tcsCollected: 0,
        advanceAndSelfAssessmentTax: 45_000,
      },
    },
  },
  {
    id: 'freelancer-fno-45',
    label: '₹45L Freelancer + F&O',
    subtitle: 'Sec 44ADA 50% Presumptive + F&O Loss + Property Grandfathering',
    state: {
      ...createEmptyTaxState(),
      employers: [
        {
          id: 'emp-1',
          label: 'Primary Employer',
          basicDa: 0,
          hraReceived: 0,
          ltaReceived: 0,
          ltaExempt: 0,
          specialAllowances: 0,
          perquisites: 0,
          profitsInLieu: 0,
          employerNps: 0,
          professionalTax: 0,
        },
      ],
      business: {
        grossReceipts44ADA: 45_00_000,
        profitPercent44ADA: 50,
        digitalReceipts44AD: 0,
        cashReceipts44AD: 0,
        fnoNetPnl: -1_80_000,
        fnoExpenses: 45_000,
        fnoAbsoluteTurnover: 18_40_000,
        intradayNetPnl: -32_000,
        regularBooksNetProfit: 0,
      },
      capitalGains: {
        ...createEmptyTaxState().capitalGains,
        stcg111A: 90_000,
        ltcg112A: 1_95_000,
        realEstate: {
          saleConsideration: 85_00_000,
          purchaseCost: 45_00_000,
          acquiredBeforeJuly23_2024: true,
          indexedCost: 66_00_000,
        },
        otherLtcg112: 0,
        debtAndOtherStcg: 0,
        cryptoSaleValue: 1_50_000,
        cryptoAcquisitionCost: 1_00_000,
        stcl: 0,
        ltcl: 0,
      },
      otherSources: {
        savingsInterest: 18_000,
        fdRdBondInterest: 65_000,
        dividends: 35_000,
        familyPension: 0,
        taxableGifts: 0,
        lotteryAndGaming: 0,
      },
      deductions: {
        ...createEmptyTaxState().deductions,
        sec123_80C: 1_50_000,
        selfNps80CCD1B: 50_000,
        healthSelfFamily: 25_000,
        healthParents: 45_000,
        healthParentsAreSenior: true,
        rentWithoutHra80GG: 60_000,
      },
      taxesPaid: {
        tdsSalary: 0,
        tdsOther: 4_50_000,
        tcsCollected: 0,
        advanceAndSelfAssessmentTax: 2_80_000,
      },
    },
  },
  {
    id: 'consultant-44ada-24',
    label: '₹24L Consultant (44ADA · ITR-4)',
    subtitle: 'Pure Sec 44ADA ₹24L @ 50% = ₹12L taxable · ₹0 tax via Sec 156/87A (ITR-4 Sugam)',
    state: {
      ...createEmptyTaxState(),
      business: {
        grossReceipts44ADA: 24_00_000,
        profitPercent44ADA: 50,
        digitalReceipts44AD: 0,
        cashReceipts44AD: 0,
        fnoNetPnl: 0,
        fnoExpenses: 0,
        fnoAbsoluteTurnover: 0,
        intradayNetPnl: 0,
        regularBooksNetProfit: 0,
      },
      deductions: {
        ...createEmptyTaxState().deductions,
        sec123_80C: 1_50_000,
        healthSelfFamily: 25_000,
      },
    },
  },
];
