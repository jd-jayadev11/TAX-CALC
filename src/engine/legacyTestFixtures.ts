import { createEmptyTaxState } from './presets';
import { TaxInputState } from './types';

export interface LegacyPersonaFixture {
  id: string;
  label: string;
  state: TaxInputState;
}

export function getLegacySalariedZero(): LegacyPersonaFixture {
  const s = createEmptyTaxState();
  s.employers[0].basicDa = 8_00_000;
  s.employers[0].hraReceived = 1_50_000;
  s.employers[0].specialAllowances = 3_25_000;
  s.employers[0].professionalTax = 2_400;
  s.deductions.sec123_80C = 1_00_000;
  s.deductions.healthSelfFamily = 25_000;
  s.otherSources.savingsInterest = 0;
  s.taxesPaid.tdsSalary = 0;
  return { id: 'salaried-1275', label: 'Salaried ₹12.75L (₹0 Tax)', state: s };
}

export function getLegacyTechEquity28(): LegacyPersonaFixture {
  const s = createEmptyTaxState();
  s.employers[0].basicDa = 14_00_000;
  s.employers[0].hraReceived = 5_00_000;
  s.employers[0].specialAllowances = 6_00_000;
  s.employers[0].perquisites = 3_00_000;
  s.employers[0].employerNps = 1_40_000;
  s.employers[0].professionalTax = 2_500;
  s.hra.enabled = true;
  s.hra.annualRentPaid = 4_80_000;
  s.hra.isMetro = true;
  s.properties = [
    {
      id: 'hp-legacy-1',
      label: 'Primary Residence',
      type: 'self-occupied',
      grossAnnualRent: 0,
      municipalTaxes: 0,
      homeLoanInterest: 2_00_000,
    },
  ];
  s.capitalGains.stcg111A = 1_20_000;
  s.capitalGains.ltcg112A = 3_50_000;
  s.capitalGains.isinCode = 'INE002A01018';
  s.capitalGains.shareName = 'RELIANCE INDUSTRIES LTD';
  s.capitalGains.noOfShares = 100;
  s.capitalGains.salePricePerUnit = 3_500;
  s.capitalGains.costOfAcquisition112A = 0;
  s.capitalGains.fmv31Jan2018 = 0;
  s.deductions.sec123_80C = 1_50_000;
  s.deductions.selfNps80CCD1B = 50_000;
  s.deductions.healthSelfFamily = 25_000;
  s.deductions.healthParents = 50_000;
  s.deductions.healthParentsAreSenior = true;
  s.otherSources.savingsInterest = 18_000;
  s.otherSources.dividends = 24_000;
  s.taxesPaid.tdsSalary = 3_80_000;
  s.taxesPaid.tdsOther = 2_400;
  s.taxesPaid.tdsDeductorTan = 'MUMR12345A';
  s.taxesPaid.tdsDeductorName = 'HDFC BANK LTD';
  return { id: 'tech-equity-28', label: 'Tech + Equity ₹28L (ITR-2)', state: s };
}

export function getLegacyFreelancerFno45(): LegacyPersonaFixture {
  const s = createEmptyTaxState();
  s.business.grossReceipts44ADA = 45_00_000;
  s.business.profitPercent44ADA = 50;
  s.business.fnoNetPnl = -1_80_000;
  s.business.fnoExpenses = 45_000;
  s.business.fnoAbsoluteTurnover = 18_40_000;
  s.business.intradayNetPnl = -32_000;
  s.business.businessCode = '14001';
  s.business.tradeName = 'KAVITA CONSULTING';
  s.business.businessDescription = 'Software Consultancy & F&O Trading';
  s.capitalGains.stcg111A = 80_000;
  s.capitalGains.realEstate.saleConsideration = 85_00_000;
  s.capitalGains.realEstate.purchaseCost = 45_00_000;
  s.otherSources.fdRdBondInterest = 65_000;
  s.deductions.sec123_80C = 1_50_000;
  s.taxesPaid.tdsOther = 2_25_000;
  s.taxesPaid.advanceAndSelfAssessmentTax = 60_000;
  return { id: 'freelancer-fno-45', label: 'Freelancer + F&O ₹45L (ITR-3)', state: s };
}

export function getLegacyConsultant44ada24(): LegacyPersonaFixture {
  const s = createEmptyTaxState();
  s.business.grossReceipts44ADA = 24_00_000;
  s.business.profitPercent44ADA = 50;
  s.business.businessCode = '14001';
  s.business.tradeName = 'ARJUN ADVISORY';
  s.business.businessDescription = 'Independent Technical Consulting';
  s.otherSources.savingsInterest = 0;
  s.otherSources.fdRdBondInterest = 0;
  s.taxesPaid.tdsOther = 1_20_000;
  return { id: 'consultant-44ada-24', label: '44ADA Consultant ₹24L (ITR-4)', state: s };
}
