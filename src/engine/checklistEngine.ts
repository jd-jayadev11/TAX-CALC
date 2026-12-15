import { TaxComparisonResult, TaxInputState } from './types';
import { evaluateHraCompliance } from './advisoryEngine';
import { formatINR } from '../utils/formatters';

export interface AuditChecklistItem {
  id: string;
  category:
    | 'Income Proof'
    | 'HRA & Rent'
    | 'Deductions'
    | 'Capital Gains'
    | 'Business & Regime'
    | 'Filing & Credits';
  sectionTag: string;
  title: string;
  detail: string;
  critical: boolean;
}

/**
 * Generates a dynamic, personalized "Audit-Proof" Statutory Document & Compliance Checklist
 * triggered strictly by the active profile's non-zero income heads, claims, and exemptions.
 */
export function generateAuditChecklist(
  state: TaxInputState,
  result: TaxComparisonResult,
): AuditChecklistItem[] {
  const items: AuditChecklistItem[] = [];
  const winKey = result.recommendedRegime === 'old' ? 'old' : 'new';
  const win = winKey === 'old' ? result.oldRegime : result.newRegime;
  const sp = win.specialBreakdown;
  const isHuf = state.profile.entityType === 'huf';

  // 1. Salary & Form 16 reconciliation
  if (!isHuf && win.grossSalary > 0) {
    items.push({
      id: 'chk-form16-ais',
      category: 'Income Proof',
      sectionTag: 'FORM 16 · AIS / 26AS',
      title: `Reconcile Form 16 Part A & B (${state.employers.length} employer${state.employers.length > 1 ? 's' : ''}) with AIS & Form 26AS`,
      detail: `Verify Gross Salary (${formatINR(win.grossSalary)}) and Salary TDS (${formatINR(state.taxesPaid.tdsSalary)}) match TRACES Form 16 and ITD AIS/TIS.`,
      critical: true,
    });
  }

  // 2. HRA > ₹1L & > ₹50K/mo (194-IB)
  if (!isHuf && state.hra.enabled && state.hra.annualRentPaid > 0) {
    const hraComp = evaluateHraCompliance(state);
    if (hraComp.panRequired) {
      items.push({
        id: 'chk-hra-pan-receipts',
        category: 'HRA & Rent',
        sectionTag: 'SEC 10(13A) · >₹1L RENT',
        title: 'Maintain Signed Rent Receipts, Leave & License Agreement & Landlord PAN',
        detail: `Annual rent of ${formatINR(hraComp.annualRent)} exceeds ₹1,00,000. Retain 12-month/quarterly receipts, bank transfer trail, and Landlord PAN${hraComp.panValidFormat ? ` (${state.hra.landlordPan.toUpperCase()})` : ' (not yet validated)'}.`,
        critical: true,
      });
    } else {
      items.push({
        id: 'chk-hra-receipts',
        category: 'HRA & Rent',
        sectionTag: 'SEC 10(13A)',
        title: 'Retain Signed Rent Receipts & Bank Payment Trail',
        detail: `Keep rent receipts for ${formatINR(hraComp.annualRent)} paid in TY 2026–27.`,
        critical: false,
      });
    }

    if (hraComp.tds194IBTriggered) {
      items.push({
        id: 'chk-hra-194ib',
        category: 'HRA & Rent',
        sectionTag: 'SEC 393(1) SL. 2(i) (194-IB)',
        title: `File Form 26QC (${formatINR(hraComp.annualTdsAt2Percent)} TDS @ 2%) & Issue Form 16C`,
        detail: `Monthly rent per landlord (${formatINR(hraComp.effectiveMonthlyRentPerOwner)}) exceeds ₹50,000. Deposit 2% TDS within 30 days of March end (or tenancy end).`,
        critical: true,
      });
    }
  }

  // 3. House Property Loan Interest
  const totalHomeLoanInt = state.properties.reduce((s, p) => s + Math.max(0, p.homeLoanInterest), 0);
  if (totalHomeLoanInt > 0) {
    items.push({
      id: 'chk-hp-loan',
      category: 'Income Proof',
      sectionTag: 'SEC 24(b) · HOUSING LOAN',
      title: 'Download Home Loan Interest & Principal Certificate from Lender',
      detail: `Retain FY 2026–27 lender certificate confirming ${formatINR(totalHomeLoanInt)} interest, property possession letter, and municipal tax receipts.`,
      critical: false,
    });
  }

  // 4. Chapter VI-A Deductions (80C, 80D, 80G, NPS)
  if (state.deductions.sec123_80C > 0 || state.deductions.selfNps80CCD1B > 0) {
    items.push({
      id: 'chk-80c-nps',
      category: 'Deductions',
      sectionTag: 'SEC 123 (80C) / 124 (80CCD)',
      title: 'Archive 80C & Self NPS Tier-I Contribution Proofs',
      detail: `Keep EPF/PPF passbook, ELSS statement, LIC premium receipts, and NPS PRAN transaction statement.`,
      critical: false,
    });
  }

  const total80D =
    state.deductions.healthSelfFamily +
    state.deductions.healthSelfPreventive +
    state.deductions.healthParents;
  if (total80D > 0) {
    items.push({
      id: 'chk-80d',
      category: 'Deductions',
      sectionTag: 'SEC 126 (80D)',
      title: 'Verify Digital Banking Trail & Insurer Tax Certificates for Sec 80D',
      detail: `Health insurance premiums (${formatINR(total80D)}) must be paid via non-cash digital mode (only preventive check-ups up to ₹5,000 allow cash).`,
      critical: false,
    });
  }

  const total80G = state.deductions.donations80G_100 + state.deductions.donations80G_50;
  if (total80G > 0) {
    items.push({
      id: 'chk-80g',
      category: 'Deductions',
      sectionTag: 'SEC 133 (80G) · FORM 10BE',
      title: 'Collect Form 10BE Certificate & Donee PAN for 80G Donations',
      detail: `Claims totaling ${formatINR(total80G)} require Form 10BE issued by the trust and digital payment proof (cash donations above ₹2,000 are disallowed).`,
      critical: true,
    });
  }

  // 5. Capital Gains & Exemption Proofs (Sec 82/54, 86/54F, 85/54EC)
  const hasCapitalGains =
    state.capitalGains.stcg111A > 0 ||
    state.capitalGains.ltcg112A > 0 ||
    state.capitalGains.otherLtcg112 > 0 ||
    state.capitalGains.debtAndOtherStcg > 0 ||
    state.capitalGains.realEstate.saleConsideration > 0;

  if (hasCapitalGains) {
    items.push({
      id: 'chk-cg-statements',
      category: 'Capital Gains',
      sectionTag: 'SCHEDULE 112A / CG',
      title: 'Archive Broker Tax P&L & CAMS/KFintech Consolidated MF CG Statements',
      detail: `Required to substantiate ISIN-wise Schedule 112A entries, Jan 31, 2018 grandfathering FMV, and quarter-wise Sec 425 (234C) proviso dates.`,
      critical: true,
    });
  }

  if (sp.exemptions.sec82_54Applied > 0 || sp.exemptions.sec86_54FApplied > 0) {
    const totalHouseEx = sp.exemptions.sec82_54Applied + sp.exemptions.sec86_54FApplied;
    items.push({
      id: 'chk-cgas-54-54f',
      category: 'Capital Gains',
      sectionTag: 'SEC 82 (54) / SEC 86 (54F)',
      title: `Retain Sale/Purchase Deeds & Deposit Unutilized Funds in CGAS Before ITR Due Date`,
      detail: `Exemptions claimed total ${formatINR(totalHouseEx)}. Any unutilized gain/consideration not yet paid to seller/builder before the ITR due date MUST be parked in a Capital Gains Account Scheme (CGAS) bank account.`,
      critical: true,
    });
  }

  if (sp.exemptions.sec85_54ECApplied > 0) {
    items.push({
      id: 'chk-54ec-bonds',
      category: 'Capital Gains',
      sectionTag: 'SEC 85 (54EC) · 6 MONTHS',
      title: 'Preserve REC / PFC / IRFC / NHAI 5-Year Bond Allotment Certificate',
      detail: `Investment of ${formatINR(sp.exemptions.sec85_54ECApplied)} must be completed within 6 months of property transfer date (5-year statutory lock-in).`,
      critical: true,
    });
  }

  if (sp.cryptoTaxable > 0) {
    items.push({
      id: 'chk-vda-194s',
      category: 'Capital Gains',
      sectionTag: 'SEC 115BBH · 194S TDS',
      title: 'Reconcile Crypto/VDA Exchange Ledger & 1% TDS (Sec 194S) Credits',
      detail: `Maintain acquisition cost trail for ${formatINR(sp.cryptoTaxable)} VDA gain and verify 1% VDA TDS entries in Form 26AS / AIS.`,
      critical: true,
    });
  }

  // 6. Business / F&O / Form 10-IEA Regime Election
  const hasBusinessIncome =
    state.business.grossReceipts44ADA > 0 ||
    state.business.digitalReceipts44AD > 0 ||
    state.business.cashReceipts44AD > 0 ||
    state.business.fnoNetPnl !== 0 ||
    state.business.intradayNetPnl !== 0 ||
    state.business.regularBooksNetProfit !== 0;

  if (hasBusinessIncome) {
    if (winKey === 'old') {
      items.push({
        id: 'chk-form-10iea',
        category: 'Business & Regime',
        sectionTag: 'FORM 10-IEA · MANDATORY',
        title: 'File Form 10-IEA Before Due Date to Opt Into Old Tax Regime',
        detail: `Taxpayers with Business, Profession, or F&O income MUST e-file Form 10-IEA on the ITD portal before the statutory ITR due date to validly elect the Old Regime.`,
        critical: true,
      });
    }
    if (state.business.fnoNetPnl !== 0 || state.business.intradayNetPnl !== 0) {
      items.push({
        id: 'chk-fno-44ab',
        category: 'Business & Regime',
        sectionTag: 'SEC 63 (44AB) · ITR-3',
        title: 'Keep Broker F&O / Intraday Ledger, Contract Notes & Trading Expense Summary',
        detail: `Document Sec 44AB absolute turnover (${formatINR(state.business.fnoAbsoluteTurnover)}) and trading charges (${formatINR(state.business.fnoExpenses)}) for ITR-3 Balance Sheet & P&L.`,
        critical: true,
      });
    }
  }

  // 7. Carry-Forward Losses — Schedule CFL On-Time Filing Warning
  const hasLosses =
    win.losses.stclCarryForward > 0 ||
    win.losses.ltclCarryForward > 0 ||
    win.losses.fnoLossCarryForward > 0 ||
    win.losses.intradaySpeculativeLossCarryForward > 0 ||
    win.losses.housePropertyLossCarryForward > 0;

  if (hasLosses) {
    items.push({
      id: 'chk-cfl-deadline',
      category: 'Filing & Credits',
      sectionTag: 'SCHEDULE CFL · SEC 139(3)',
      title: `File ${result.itr.form} Strictly Before Statutory Due Date to Preserve Loss Carry-Forward`,
      detail: `Belated filing forfeits carry-forward rights for Capital (8 yrs), F&O (8 yrs), and Speculative Intraday (4 yrs) losses.`,
      critical: true,
    });
  }

  // 8. Challan 280 / Advance Tax / Self-Assessment Tax Credits
  if (win.totalTaxesPaid > 0 || win.netTaxPayable > 0) {
    items.push({
      id: 'chk-challan-280',
      category: 'Filing & Credits',
      sectionTag: 'FORM 26AS · CHALLAN 280',
      title: 'Verify All TDS, TCS & Challan 280 BSR/CIN Entries Before Submission',
      detail:
        win.netTaxPayable > 0
          ? `Deposit remaining Self-Assessment Tax of ${formatINR(win.netTaxPayable)} via Challan 280 (Minor Head 300) before filing ${result.itr.form}.`
          : `Confirm total tax credits (${formatINR(win.totalTaxesPaid)}) appear accurately in Form 26AS to avoid refund delays.`,
      critical: win.netTaxPayable > 0,
    });
  }

  // Ensure at least one baseline verification item when profile is empty
  if (items.length === 0) {
    items.push({
      id: 'chk-baseline-ais',
      category: 'Filing & Credits',
      sectionTag: 'ITD PORTAL · AIS / 26AS',
      title: 'Review Annual Information Statement (AIS) & Form 26AS on ITD Portal',
      detail: 'Add your income heads or load a sample profile to auto-generate tailored statutory proof items.',
      critical: false,
    });
  }

  return items;
}
