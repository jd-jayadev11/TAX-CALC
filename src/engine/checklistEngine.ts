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
      title: `Match Form 16 (${state.employers.length} employer${state.employers.length > 1 ? 's' : ''}) with AIS & Form 26AS`,
      detail: `Check that Gross Salary (${formatINR(win.grossSalary)}) and Salary TDS (${formatINR(state.taxesPaid.tdsSalary)}) match your Form 16 and AIS.`,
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
        title: 'Keep signed rent receipts & landlord PAN',
        detail: `Annual rent (${formatINR(hraComp.annualRent)}) is over ₹1 Lakh. Save receipts, rent agreement, bank trail, and Landlord PAN${hraComp.panValidFormat ? ` (${state.hra.landlordPan.toUpperCase()})` : ' (not yet valid)'}.`,
        critical: true,
      });
    } else {
      items.push({
        id: 'chk-hra-receipts',
        category: 'HRA & Rent',
        sectionTag: 'SEC 10(13A)',
        title: 'Keep signed rent receipts & bank transfer proof',
        detail: `Save rent receipts for ${formatINR(hraComp.annualRent)} paid in TY 2026–27.`,
        critical: false,
      });
    }

    if (hraComp.tds194IBTriggered) {
      items.push({
        id: 'chk-hra-194ib',
        category: 'HRA & Rent',
        sectionTag: 'SEC 393(1) SL. 2(i) (194-IB)',
        title: `File Form 26QC (2% Rent TDS: ${formatINR(hraComp.annualTdsAt2Percent)}) & give Form 16C`,
        detail: `Monthly rent per owner (${formatINR(hraComp.effectiveMonthlyRentPerOwner)}) exceeds ₹50,000. Pay 2% TDS within 30 days of March end.`,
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
      title: 'Save home loan interest certificate',
      detail: `Download the FY 2026–27 lender certificate showing ${formatINR(totalHomeLoanInt)} interest, plus municipal tax receipts.`,
      critical: false,
    });
  }

  // 4. Chapter VI-A Deductions (80C, 80D, 80G, NPS)
  if (state.deductions.sec123_80C > 0 || state.deductions.selfNps80CCD1B > 0) {
    items.push({
      id: 'chk-80c-nps',
      category: 'Deductions',
      sectionTag: 'SEC 123 (80C) / 124 (80CCD)',
      title: 'Save 80C & NPS contribution proofs',
      detail: 'Keep EPF/PPF passbook, ELSS statements, LIC receipts, and NPS statements.',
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
      title: 'Save health insurance tax certificates & payment proof',
      detail: `Health premiums (${formatINR(total80D)}) must be paid digitally (cash allowed only up to ₹5,000 for check-ups).`,
      critical: false,
    });
  }

  const total80G = state.deductions.donations80G_100 + state.deductions.donations80G_50;
  if (total80G > 0) {
    items.push({
      id: 'chk-80g',
      category: 'Deductions',
      sectionTag: 'SEC 133 (80G) · FORM 10BE',
      title: 'Collect Form 10BE certificates for 80G donations',
      detail: `Donations (${formatINR(total80G)}) need Form 10BE from the charity and digital payment proof (cash >₹2,000 disallowed).`,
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
      title: 'Save broker P&L & mutual fund capital gains statements',
      detail: 'Needed for ISIN-wise equity details, Jan 2018 values, and quarterly sale dates.',
      critical: true,
    });
  }

  if (sp.exemptions.sec82_54Applied > 0 || sp.exemptions.sec86_54FApplied > 0) {
    const totalHouseEx = sp.exemptions.sec82_54Applied + sp.exemptions.sec86_54FApplied;
    items.push({
      id: 'chk-cgas-54-54f',
      category: 'Capital Gains',
      sectionTag: 'SEC 82 (54) / SEC 86 (54F)',
      title: 'Keep property deeds & park unused funds in CGAS before filing',
      detail: `Exemption claimed: ${formatINR(totalHouseEx)}. Deposit any unspent amount in a CGAS bank account before the ITR due date.`,
      critical: true,
    });
  }

  if (sp.exemptions.sec85_54ECApplied > 0) {
    items.push({
      id: 'chk-54ec-bonds',
      category: 'Capital Gains',
      sectionTag: 'SEC 85 (54EC) · 6 MONTHS',
      title: 'Save 54EC bond allotment certificate (5-year lock-in)',
      detail: `Invest ${formatINR(sp.exemptions.sec85_54ECApplied)} in REC/PFC/IRFC/NHAI bonds within 6 months of sale.`,
      critical: true,
    });
  }

  if (sp.cryptoTaxable > 0) {
    items.push({
      id: 'chk-vda-194s',
      category: 'Capital Gains',
      sectionTag: 'SEC 115BBH · 194S TDS',
      title: 'Match crypto exchange report with 1% TDS in Form 26AS',
      detail: `Keep buy-cost proof for ${formatINR(sp.cryptoTaxable)} crypto gains and check 1% TDS credits.`,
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
        title: 'File Form 10-IEA before due date to choose Old Regime',
        detail: 'Required on the Income Tax Portal if you have business, freelance, or F&O income and pick Old Regime.',
        critical: true,
      });
    }
    if (state.business.fnoNetPnl !== 0 || state.business.intradayNetPnl !== 0) {
      items.push({
        id: 'chk-fno-44ab',
        category: 'Business & Regime',
        sectionTag: 'SEC 63 (44AB) · ITR-3',
        title: 'Save broker F&O / intraday ledger & expense summary',
        detail: `Record turnover (${formatINR(state.business.fnoAbsoluteTurnover)}) and trading expenses (${formatINR(state.business.fnoExpenses)}) for ITR-3.`,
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
      title: `File ${result.itr.form} on time before due date to carry forward losses`,
      detail: 'Late filing forfeits carry-forward for capital (8 yrs), F&O (8 yrs), and intraday (4 yrs) losses.',
      critical: true,
    });
  }

  // 8. Challan 280 / Advance Tax / Self-Assessment Tax Credits
  if (win.totalTaxesPaid > 0 || win.netTaxPayable > 0) {
    items.push({
      id: 'chk-challan-280',
      category: 'Filing & Credits',
      sectionTag: 'FORM 26AS · CHALLAN 280',
      title: 'Check TDS, TCS & Challan 280 entries before filing',
      detail:
        win.netTaxPayable > 0
          ? `Pay remaining tax (${formatINR(win.netTaxPayable)}) via Challan 280 (Minor Head 300) before filing ${result.itr.form}.`
          : `Confirm all tax credits (${formatINR(win.totalTaxesPaid)}) match Form 26AS to avoid refund delays.`,
      critical: win.netTaxPayable > 0,
    });
  }

  // Ensure at least one baseline verification item when profile is empty
  if (items.length === 0) {
    items.push({
      id: 'chk-baseline-ais',
      category: 'Filing & Credits',
      sectionTag: 'ITD PORTAL · AIS / 26AS',
      title: 'Review AIS & Form 26AS on the Income Tax Portal',
      detail: 'Add your income or load a sample profile to build your personalized filing checklist.',
      critical: false,
    });
  }

  return items;
}
