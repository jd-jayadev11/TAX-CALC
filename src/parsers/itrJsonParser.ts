import {
  AdvanceTaxChallan,
  AgeBracket,
  ChallanRow,
  ResidentialStatus,
  TcsRow,
  Tds1Row,
  Tds2Row,
} from '../engine/types';
import { isParserRuleActive, loadLearnedParsers } from './learnedParserRegistry';
import { ExtractedFieldRow, ImportTargetField, ParsedImportPreview } from './types';

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') {
    const n = Number(v.replace(/(?:\u20B9|\u00E2\u201A\u00B9|[,\s])+/g, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function deriveAgeBracketFromDob(dob: string): AgeBracket | undefined {
  const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})/) ?? dob.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (!m) return undefined;
  const year = m[1].length === 4 ? Number(m[1]) : Number(m[3]);
  if (!Number.isFinite(year) || year < 1900 || year > 2026) return undefined;
  // Age as of end of TY 2026–27 (31 March 2027)
  const age = 2027 - year;
  if (age >= 80) return '80plus';
  if (age >= 60) return '60to79';
  return 'under60';
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatItdChallanDate(isoDate: string): string {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  const monthIdx = Number(m[2]) - 1;
  const mon = SHORT_MONTHS[monthIdx] ?? m[2];
  return `${m[3]}-${mon}-${m[1]}`;
}

function normalizeChallanDate(raw: unknown): string {
  if (typeof raw !== 'string') return '2026-06-15';
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '2026-06-15';
}

/**
 * Unwraps official ITD ITR JSON root wrappers (ITR.ITR1, ITR.ITR2, ITR.ITR3, ITR.ITR4, or flat Prefill JSON).
 */
function unwrapItdRoot(parsed: Record<string, unknown>): Record<string, unknown> {
  const itrWrap = asRecord(parsed.ITR);
  if (itrWrap) {
    for (const key of ['ITR2', 'ITR3', 'ITR1', 'ITR4']) {
      const inner = asRecord(itrWrap[key]);
      if (inner) return inner;
    }
  }
  return parsed;
}

/**
 * Extracts Schedule CFL (Carry Forward of Losses) from a prior-year filed ITR-2 / ITR-3 JSON.
 */
function extractScheduleCfl(root: Record<string, unknown>): {
  stcl: number;
  ltcl: number;
  hpLoss: number;
  fnoLoss: number;
  speculativeLoss: number;
  foundScheduleCfl: boolean;
} {
  const cfl = asRecord(root.ScheduleCFL) ?? asRecord(root.scheduleCFL);
  if (!cfl) {
    return { stcl: 0, ltcl: 0, hpLoss: 0, fnoLoss: 0, speculativeLoss: 0, foundScheduleCfl: false };
  }

  let stcl = 0;
  let ltcl = 0;
  let hpLoss = 0;
  let fnoLoss = 0;
  let speculativeLoss = 0;

  // Prefer official TotalLossSetOff / TotalOfBFLossesEarlierYrs / LossSummaryDetail blocks if present
  const summaryNode =
    asRecord(cfl.TotalLossSetOff) ??
    asRecord(cfl.LossSummaryDetail) ??
    asRecord(cfl.TotalOfBFLossesEarlierYrs);

  const readSummary = (obj: Record<string, unknown>) => {
    const ls = asRecord(obj.LossSummaryDetail) ?? obj;
    stcl += Math.abs(
      toNum(ls.TotalSTCGIdLoss ?? ls.STCLoss ?? ls.ShortTermCapitalLoss ?? ls.stcl),
    );
    ltcl += Math.abs(
      toNum(ls.TotalLTCGLoss ?? ls.LTCLoss ?? ls.LongTermCapitalLoss ?? ls.ltcl),
    );
    hpLoss += Math.abs(
      toNum(ls.TotalHPPTILossCF ?? ls.HPLoss ?? ls.HousePropertyLoss ?? ls.hpLoss),
    );
    fnoLoss += Math.abs(
      toNum(
        ls.TotalLossFromBus ??
          ls.BusLossOthThanSpecLoss ??
          ls.NonSpeculativeBusinessLoss ??
          ls.fnoLoss,
      ),
    );
    speculativeLoss += Math.abs(
      toNum(ls.TotalLossFromSpecBus ?? ls.SpeculativeLoss ?? ls.intradayLoss),
    );
  };

  if (summaryNode) {
    readSummary(summaryNode);
  }

  // Also include CurrentAYloss if summary node did not already total it
  const currAy = asRecord(cfl.CurrentAYloss);
  if (currAy && stcl === 0 && ltcl === 0 && hpLoss === 0 && fnoLoss === 0 && speculativeLoss === 0) {
    readSummary(currAy);
  }

  // Also scan CarryForwardLossDetail array rows if neither summary yielded values
  if (stcl === 0 && ltcl === 0 && hpLoss === 0 && fnoLoss === 0 && speculativeLoss === 0) {
    const arr = Array.isArray(cfl.LossCFSummary)
      ? cfl.LossCFSummary
      : Array.isArray(cfl.CarryForwardLosses)
        ? cfl.CarryForwardLosses
        : [];
    for (const item of arr) {
      const rec = asRecord(item);
      if (rec) readSummary(rec);
    }
  }

  return {
    stcl: Math.round(stcl),
    ltcl: Math.round(ltcl),
    hpLoss: Math.round(hpLoss),
    fnoLoss: Math.round(fnoLoss),
    speculativeLoss: Math.round(speculativeLoss),
    foundScheduleCfl: true,
  };
}

/**
 * Deterministically parses BOTH:
 *  1) Official ITD Prefill JSON (PersonalInfo, TDSonSalaries, TDSonOthThanSals, ScheduleTCS, TaxPayments Challan 280)
 *  2) Prior-Year Filed ITR-2 / ITR-3 JSON (Schedule CFL Carry-Forward Losses)
 */
export function parseItdItrJsonText(
  jsonText: string,
  fileName = 'ITD_Prefill.json',
): { ok: true; preview: ParsedImportPreview } | { ok: false; error: string } {
  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Select an official ITD Prefill or Filed ITR JSON file.' };
  }

  const top = asRecord(rawParsed);
  if (!top) {
    return { ok: false, error: 'JSON root must be an object.' };
  }

  const root = unwrapItdRoot(top);
  const rows: ExtractedFieldRow[] = [];
  const summaryNotes: string[] = [];
  const profilePatch: { residentialStatus?: ResidentialStatus; ageBracket?: AgeBracket } = {};
  const challansPatch: AdvanceTaxChallan[] = [];
  const tds1RowsPatch: Tds1Row[] = [];
  const tds2RowsPatch: Tds2Row[] = [];
  const tcsRowsPatch: TcsRow[] = [];
  const challanRowsPatch: ChallanRow[] = [];
  const caNotes: string[] = [];

  // 1. PersonalInfo & FilingStatus (Age bracket + Residential status)
  const personal =
    asRecord(root.PersonalInfo) ??
    asRecord(asRecord(root.PartA_GEN1)?.PersonalInfo) ??
    asRecord(top.personalInfo);
  const filing =
    asRecord(root.FilingStatus) ??
    asRecord(asRecord(root.PartA_GEN1)?.FilingStatus) ??
    asRecord(top.filingStatus);

  if (personal?.DOB && typeof personal.DOB === 'string') {
    const bracket = deriveAgeBracketFromDob(personal.DOB);
    if (bracket) {
      profilePatch.ageBracket = bracket;
      summaryNotes.push(
        `Detected taxpayer age bracket from DOB (${personal.DOB}): ${
          bracket === '80plus' ? '80+ Super Senior' : bracket === '60to79' ? '60–79 Senior Citizen' : '< 60 yrs'
        }.`,
      );
    }
  }
  const resCode = String(filing?.ResidentialStatus ?? personal?.ResidentialStatus ?? '').toUpperCase();
  if (resCode === 'NRI' || resCode === 'NR' || resCode === 'NON_RESIDENT') {
    profilePatch.residentialStatus = 'nri';
    summaryNotes.push('Detected Residential Status: Non-Resident (NRI).');
  } else if (resCode === 'RES' || resCode === 'RESIDENT') {
    profilePatch.residentialStatus = 'resident';
  }

  // 2. TDSonSalaries (Employer name, gross salary, Salary TDS)
  let grossSalary = 0;
  let tdsSalary = 0;
  let employerName = '';

  const tdsSalNode =
    asRecord(root.ScheduleTDS1)?.TDSonSalary ??
    asRecord(root.TDSonSalaries)?.TDSonSalary ??
    root.TDSonSalaries ??
    root.tdsOnSalaries;
  const tdsSalList = Array.isArray(tdsSalNode) ? tdsSalNode : [];

  for (const item of tdsSalList) {
    const rec = asRecord(item);
    if (!rec) continue;
    const empOrDed = asRecord(rec.EmployerOrDeductorOrCollectDetl);
    const empName =
      typeof empOrDed?.EmployerOrDeductorOrCollecterName === 'string'
        ? empOrDed.EmployerOrDeductorOrCollecterName.trim()
        : typeof rec.EmployerName === 'string'
          ? rec.EmployerName.trim()
          : '';
    const tan = String(empOrDed?.TAN ?? rec.TAN ?? '').trim().toUpperCase();
    if (!employerName && empName) {
      employerName = empName;
    }
    const rowGross = Math.round(toNum(rec.IncChrgSal ?? rec.GrossSalary ?? rec.IncomeChargeableSalaries));
    const rowTds = Math.round(toNum(rec.TotalTDSSal ?? rec.TaxDeducted ?? rec.TDSDeducted));
    grossSalary += rowGross;
    tdsSalary += rowTds;
    if (rowGross > 0 || rowTds > 0) {
      tds1RowsPatch.push({
        tan,
        employerName: empName || 'Employer',
        incomeChargeableSal: rowGross,
        tdsDeducted: rowTds,
      });
    }
  }

  // 3. TDSonOthThanSals (194A FD Interest, 194 Dividends, 194J/194JB 44ADA Professional Receipts, 194I Rent, 194S VDA, TDS Other)
  let fdInterest194A = 0;
  let dividends194 = 0;
  let profReceipts194J = 0;
  let tdsOther = 0;
  let hasVda194S = false;
  let hasRent194I = false;
  const learnedJsonCodes = loadLearnedParsers().jsonCodes;
  const learnedTdsBuckets = new Map<string, { codeKey: string; targetField: ImportTargetField; amount: number }>();
  const unmappedTdsSections = new Map<string, number>();

  const tdsOthNode =
    asRecord(root.ScheduleTDS2)?.TDSonOthThanSal ??
    asRecord(root.TDSonOthThanSals)?.TDSonOthThanSal ??
    root.TDSonOthThanSals ??
    root.tdsOnOtherThanSalaries;
  const tdsOthList = Array.isArray(tdsOthNode) ? tdsOthNode : [];

  for (const item of tdsOthList) {
    const rec = asRecord(item);
    if (!rec) continue;
    const dedDetl = asRecord(rec.DeductorTANAddDtls) ?? asRecord(rec.EmployerOrDeductorOrCollectDetl);
    const tan = String(dedDetl?.TAN ?? rec.TAN ?? '').trim().toUpperCase();
    const deductorName = String(
      dedDetl?.EmployerOrDeductorOrCollecterName ??
        dedDetl?.DeductorName ??
        rec.DeductorName ??
        '',
    ).trim();
    const sec = String(rec.TDSCreditName ?? rec.Section ?? rec.HeadOfIncome ?? rec.SecCode ?? '')
      .toUpperCase()
      .trim();
    const grossAmt = Math.round(toNum(rec.GrossAmount ?? rec.AmtForTaxDeduct ?? rec.Receipts ?? 0));
    const tdsDeducted = Math.round(
      toNum(rec.TotTDSOnAmtPaid ?? rec.TaxDeducted ?? rec.TDSDeducted ?? rec.TDSClaimed ?? 0),
    );
    const tdsClaimed = Math.round(
      toNum(
        rec.ClaimOutOfTotTDSOnAmtPaid ??
          rec.TDSClaimed ??
          rec.TotTDSOnAmtPaid ??
          rec.TaxDeducted ??
          rec.TDSDeducted ??
          0,
      ),
    );
    const tdsAmt = tdsDeducted > 0 ? tdsDeducted : tdsClaimed;
    const deductedYr = String(rec.DeductedYr ?? rec.FinancialYear ?? '2026').trim();
    const broughtFwdTds = Math.round(toNum(rec.BroughtFwdTDS ?? rec.TDSBF ?? 0));
    const headOfIncome = String(rec.HeadOfIncome ?? rec.TDSCreditName ?? '').trim();

    tdsOther += tdsAmt;

    if (sec.includes('194S')) {
      hasVda194S = true;
    } else if ((sec.includes('194I') || sec.includes('194-I')) && !sec.includes('194IB')) {
      hasRent194I = true;
    }

    if (grossAmt > 0 || tdsAmt > 0) {
      tds2RowsPatch.push({
        tan,
        deductorName: deductorName || 'Deductor',
        tdsSection: sec,
        grossReceipt: grossAmt,
        deductedYr,
        broughtFwdTds,
        tdsDeducted: tdsAmt,
        tdsClaimed: tdsClaimed > 0 ? tdsClaimed : tdsAmt,
        headOfIncome,
      });
    }

    if (sec.includes('194A')) {
      fdInterest194A += grossAmt;
    } else if (sec === '194' || sec.includes('194K') || sec.includes('DIVIDEND')) {
      dividends194 += grossAmt;
    } else if (sec.includes('194J') || sec.includes('194JB') || sec.includes('PROF')) {
      profReceipts194J += grossAmt;
    } else if (!sec.includes('194S') && !sec.includes('194I') && !sec.includes('194-I') && sec) {
      const learnedCandidate = learnedJsonCodes[sec];
      const learned = learnedCandidate && isParserRuleActive(learnedCandidate) ? learnedCandidate : undefined;
      if (learned) {
        const val = learned.targetField.startsWith('taxesPaid.')
          ? tdsAmt
          : grossAmt > 0
            ? grossAmt
            : tdsAmt;
        if (val > 0) {
          const bKey = `${sec}::${learned.targetField}`;
          const prev = learnedTdsBuckets.get(bKey);
          learnedTdsBuckets.set(bKey, {
            codeKey: sec,
            targetField: learned.targetField as ImportTargetField,
            amount: (prev?.amount ?? 0) + val,
          });
        }
      } else if (grossAmt > 0 || tdsAmt > 0) {
        unmappedTdsSections.set(sec, (unmappedTdsSections.get(sec) ?? 0) + (grossAmt > 0 ? grossAmt : tdsAmt));
      }
    }
  }

  // 4. ScheduleTCS
  let tcsTotal = 0;
  const tcsNode =
    asRecord(root.ScheduleTCS)?.TCS ??
    root.ScheduleTCS ??
    root.tcsDetails;
  const tcsList = Array.isArray(tcsNode) ? tcsNode : [];
  for (const item of tcsList) {
    const rec = asRecord(item);
    if (!rec) continue;
    const colDetl = asRecord(rec.EmployerOrDeductorOrCollectDetl) ?? asRecord(rec.CollectorDetails);
    const tan = String(colDetl?.TAN ?? rec.TAN ?? '').trim().toUpperCase();
    const collectorName = String(
      colDetl?.EmployerOrDeductorOrCollecterName ?? rec.CollectorName ?? 'Collector',
    ).trim();
    const grossAmt = Math.round(toNum(rec.GrossAmount ?? rec.AmtForTaxCollect ?? 0));
    const collectedYr = String(rec.CollectedYr ?? rec.FinancialYear ?? '2026').trim();
    const totalTcs = Math.round(toNum(rec.TotalTCS ?? rec.TaxCollected ?? rec.AmtTCSClaimedThisYear ?? 0));
    const tcsClaimed = Math.round(toNum(rec.AmtTCSClaimedThisYear ?? rec.TotalTCS ?? rec.TaxCollected ?? 0));
    tcsTotal += totalTcs;
    if (grossAmt > 0 || totalTcs > 0) {
      tcsRowsPatch.push({
        tan,
        collectorName,
        grossAmt,
        collectedYr,
        totalTcs,
        tcsClaimed,
      });
    }
  }

  // 5. TaxPayments (Challan 280 -> Advance Tax Challan Ledger!)
  const taxPayNode =
    asRecord(root.ScheduleIT)?.TaxPayment ??
    asRecord(root.TaxPayments)?.TaxPayment ??
    root.TaxPayments ??
    root.taxPayments;
  const taxPayList = Array.isArray(taxPayNode) ? taxPayNode : [];
  let challansTotal = 0;

  for (let i = 0; i < taxPayList.length; i++) {
    const rec = asRecord(taxPayList[i]);
    if (!rec) continue;
    const amt = Math.round(toNum(rec.Amt ?? rec.Amount ?? rec.TaxPaid ?? 0));
    if (amt <= 0) continue;
    const bsr = String(rec.BSRCode ?? rec.bsrCode ?? '').trim();
    const srl = String(rec.SrlNoOfChaln ?? rec.ChallanNo ?? '').trim();
    const date = normalizeChallanDate(rec.DateDep ?? rec.DepositDate ?? rec.Date);
    challansTotal += amt;
    challansPatch.push({
      id: `itd-ch-${i + 1}`,
      date,
      amount: amt,
      note: bsr ? `Challan 280 · BSR ${bsr}${srl ? ` · #${srl}` : ''}` : 'ITD Challan 280',
    });
    challanRowsPatch.push({
      bsrCode: bsr,
      depositDate: formatItdChallanDate(date),
      serialNo: srl,
      amount: amt,
    });
  }

  if (hasVda194S) {
    caNotes.push(
      'Detected Sec 194S Crypto/VDA TDS in Schedule TDS2 — report exact VDA sale/cost in Schedule VDA (flat 30% tax).',
    );
  }
  if (hasRent194I) {
    caNotes.push(
      'Detected Sec 194I Rent Received TDS in Schedule TDS2 — verify rental income under House Property or Business Income.',
    );
  }

  // 6. Schedule CFL (Prior-Year Filed ITR-2 / ITR-3 Carry-Forward Losses)
  const cfl = extractScheduleCfl(root);

  // Build verified rows
  if (grossSalary > 0) {
    rows.push({
      id: 'itd-sal-gross',
      source: 'itr-prefill',
      category: 'Salary',
      label: employerName ? `Gross Salary (${employerName})` : 'Gross Salary (ITD Prefill)',
      sectionTag: 'TDSonSalaries · 192',
      targetField: 'salary.basicDa',
      amount: grossSalary,
      selected: true,
    });
  }
  if (tdsSalary > 0) {
    rows.push({
      id: 'itd-tds-sal',
      source: 'itr-prefill',
      category: 'Taxes Paid',
      label: 'Salary TDS Credit (Schedule TDS1)',
      sectionTag: 'SEC 192 · TDS1',
      targetField: 'taxesPaid.tdsSalary',
      amount: tdsSalary,
      selected: true,
    });
  }
  if (fdInterest194A > 0) {
    rows.push({
      id: 'itd-fd-194a',
      source: 'itr-prefill',
      category: 'Other Sources',
      label: 'Bank FD / Bond Interest (TDS u/s 194A)',
      sectionTag: 'SEC 194A · TDS2',
      targetField: 'otherSources.fdRdBondInterest',
      amount: fdInterest194A,
      selected: true,
    });
  }
  if (dividends194 > 0) {
    rows.push({
      id: 'itd-div-194',
      source: 'itr-prefill',
      category: 'Other Sources',
      label: 'Dividend Income (TDS u/s 194 / 194K)',
      sectionTag: 'SEC 194 · TDS2',
      targetField: 'otherSources.dividends',
      amount: dividends194,
      selected: true,
    });
  }
  if (profReceipts194J > 0) {
    rows.push({
      id: 'itd-prof-194j',
      source: 'itr-prefill',
      category: 'Business & F&O',
      label: 'Professional Receipts (TDS u/s 194J / 194JB → 44ADA)',
      sectionTag: 'SEC 58 (44ADA)',
      targetField: 'business.grossReceipts44ADA',
      amount: profReceipts194J,
      selected: true,
      meta: 'Auto-routed to 44ADA Presumptive Profession (50% floor)',
    });
  }
  if (tdsOther > 0) {
    rows.push({
      id: 'itd-tds-other',
      source: 'itr-prefill',
      category: 'Taxes Paid',
      label: 'Other-Than-Salary TDS Credit (Schedule TDS2)',
      sectionTag: 'SCHEDULE TDS2',
      targetField: 'taxesPaid.tdsOther',
      amount: tdsOther,
      selected: true,
    });
  }
  if (tcsTotal > 0) {
    rows.push({
      id: 'itd-tcs',
      source: 'itr-prefill',
      category: 'Taxes Paid',
      label: 'Tax Collected at Source (Schedule TCS)',
      sectionTag: 'SCHEDULE TCS',
      targetField: 'taxesPaid.tcsCollected',
      amount: tcsTotal,
      selected: true,
    });
  }
  if (challansTotal > 0) {
    rows.push({
      id: 'itd-challans',
      source: 'itr-prefill',
      category: 'Taxes Paid',
      label: `Advance / Self-Assessment Tax (${challansPatch.length} Challan 280 entries)`,
      sectionTag: 'SCHEDULE IT · CHALLAN 280',
      targetField: 'taxesPaid.advanceTaxChallans',
      amount: challansTotal,
      selected: true,
      meta: 'Auto-populates Advance Tax Challan Ledger with exact BSR & dates',
    });
  }

  for (const [bKey, bucket] of learnedTdsBuckets.entries()) {
    rows.push({
      id: `itd-learned-${bKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      source: 'itr-prefill',
      category: bucket.targetField.startsWith('taxesPaid.')
        ? 'Taxes Paid'
        : bucket.targetField.startsWith('business.')
          ? 'Business & F&O'
          : bucket.targetField.startsWith('capitalGains.')
            ? 'Capital Gains'
            : 'Other Sources',
      label: `Learned TDS Section (${bucket.codeKey})`,
      sectionTag: `LEARNED · ${bucket.codeKey}`,
      targetField: bucket.targetField,
      amount: bucket.amount,
      selected: true,
      meta: `Auto-mapped using learned rule → ${bucket.targetField}`,
    });
  }

  for (const [codeKey, amt] of unmappedTdsSections.entries()) {
    rows.push({
      id: `itd-unmapped-${codeKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      source: 'itr-prefill',
      category: 'Other Sources',
      label: `Unrecognized TDS Section (${codeKey})`,
      sectionTag: 'UNMAPPED CODE',
      targetField: 'otherSources.fdRdBondInterest',
      amount: amt,
      selected: false,
      meta: `Unmapped ITD Code: ${codeKey}`,
      unmappedCodeKey: codeKey,
    });
  }

  // Schedule CFL Carry-Forward Loss rows
  if (cfl.stcl > 0) {
    rows.push({
      id: 'cfl-stcl',
      source: 'prior-itr-cfl',
      category: 'Schedule CFL',
      label: 'Brought-Forward Short-Term Capital Loss (STCL)',
      sectionTag: 'SCHEDULE CFL · 8 YRS',
      targetField: 'capitalGains.stcl',
      amount: cfl.stcl,
      selected: true,
      meta: 'Offsets current year STCG & LTCG automatically',
    });
  }
  if (cfl.ltcl > 0) {
    rows.push({
      id: 'cfl-ltcl',
      source: 'prior-itr-cfl',
      category: 'Schedule CFL',
      label: 'Brought-Forward Long-Term Capital Loss (LTCL)',
      sectionTag: 'SCHEDULE CFL · 8 YRS',
      targetField: 'capitalGains.ltcl',
      amount: cfl.ltcl,
      selected: true,
      meta: 'Offsets current year LTCG automatically',
    });
  }
  if (cfl.hpLoss > 0) {
    rows.push({
      id: 'cfl-hp',
      source: 'prior-itr-cfl',
      category: 'Schedule CFL',
      label: 'Brought-Forward House Property Loss',
      sectionTag: 'SCHEDULE CFL · 8 YRS',
      targetField: 'houseProperty.broughtForwardLoss',
      amount: cfl.hpLoss,
      selected: true,
      meta: 'Added as Brought-Forward HP Loss shield',
    });
  }
  if (cfl.fnoLoss > 0) {
    rows.push({
      id: 'cfl-fno',
      source: 'prior-itr-cfl',
      category: 'Schedule CFL',
      label: 'Brought-Forward Non-Speculative Business / F&O Loss',
      sectionTag: 'SCHEDULE CFL · 8 YRS',
      targetField: 'business.fnoNetPnl',
      amount: -cfl.fnoLoss,
      selected: true,
      meta: 'Offsets current year non-speculative F&O / business profit',
    });
  }
  if (cfl.speculativeLoss > 0) {
    rows.push({
      id: 'cfl-spec',
      source: 'prior-itr-cfl',
      category: 'Schedule CFL',
      label: 'Brought-Forward Speculative (Intraday) Loss',
      sectionTag: 'SCHEDULE CFL · 4 YRS',
      targetField: 'business.intradayNetPnl',
      amount: -cfl.speculativeLoss,
      selected: true,
      meta: 'Offsets future speculative intraday profits only',
    });
  }

  const isCflOnly = cfl.foundScheduleCfl && grossSalary === 0 && tdsOther === 0 && challansTotal === 0;
  const sourceType = isCflOnly ? 'prior-itr-cfl' : 'itr-prefill';

  if (rows.length === 0) {
    return {
      ok: false,
      error:
        'No ITD Prefill (TDSonSalaries, TDSonOthThanSals, ScheduleTCS, TaxPayments) or Schedule CFL loss blocks found in this JSON.',
    };
  }

  summaryNotes.push(
    isCflOnly
      ? 'Extracted unabsorbed brought-forward losses from Prior-Year Filed ITR Schedule CFL.'
      : 'Parsed Official ITD Prefill JSON locally (TDS1, TDS2, TCS, Challan 280 ledger, and/or Schedule CFL).',
  );

  return {
    ok: true,
    preview: {
      source: sourceType,
      fileName,
      sourceTitle: isCflOnly
        ? 'Prior-Year ITR Schedule CFL (Loss Extractor)'
        : 'Official ITD Prefill / ITR JSON',
      entityLabel: employerName || undefined,
      caNotes: caNotes.length > 0 ? caNotes : undefined,
      rows,
      profilePatch: Object.keys(profilePatch).length > 0 ? profilePatch : undefined,
      challansPatch: challansPatch.length > 0 ? challansPatch : undefined,
      tds1RowsPatch: tds1RowsPatch.length > 0 ? tds1RowsPatch : undefined,
      tds2RowsPatch: tds2RowsPatch.length > 0 ? tds2RowsPatch : undefined,
      tcsRowsPatch: tcsRowsPatch.length > 0 ? tcsRowsPatch : undefined,
      challanRowsPatch: challanRowsPatch.length > 0 ? challanRowsPatch : undefined,
      summaryNotes,
      recommendedJumpTab: isCflOnly ? 'capital-gains' : challansPatch.length > 0 ? 'advance-tax' : 'taxes-paid',
    },
  };
}

/**
 * Sample Official ITD Prefill + Prior-Year Schedule CFL JSON for one-click verification testing.
 */
export function createSampleItdPrefillAndCflPreview(): ParsedImportPreview {
  const sampleJson = {
    ITR: {
      ITR2: {
        PersonalInfo: {
          DOB: '1991-08-14',
          ResidentialStatus: 'RES',
        },
        FilingStatus: {
          ResidentialStatus: 'RES',
        },
        ScheduleTDS1: {
          TDSonSalary: [
            {
              EmployerOrDeductorOrCollectDetl: {
                EmployerOrDeductorOrCollecterName: 'Vertex Systems India Pvt Ltd',
              },
              IncChrgSal: 24_50_000,
              TotalTDSSal: 3_15_000,
            },
          ],
        },
        ScheduleTDS2: {
          TDSonOthThanSal: [
            {
              Section: '194A',
              GrossAmount: 92_000,
              TotTDSOnAmtPaid: 9_200,
            },
            {
              Section: '194',
              GrossAmount: 48_000,
              TotTDSOnAmtPaid: 4_800,
            },
            {
              Section: '194JB',
              GrossAmount: 6_50_000,
              TotTDSOnAmtPaid: 65_000,
            },
          ],
        },
        ScheduleTCS: {
          TCS: [{ TotalTCS: 12_500 }],
        },
        ScheduleIT: {
          TaxPayment: [
            { BSRCode: '0240001', DateDep: '2026-09-14', SrlNoOfChaln: '48120', Amt: 45_000 },
            { BSRCode: '0240001', DateDep: '2026-12-12', SrlNoOfChaln: '79311', Amt: 60_000 },
          ],
        },
        ScheduleCFL: {
          TotalLossSetOff: {
            TotalSTCGIdLoss: 85_000,
            TotalLTCGLoss: 1_10_000,
            TotalHPPTILossCF: 65_000,
            TotalLossFromBus: 95_000,
          },
        },
      },
    },
  };

  const parsed = parseItdItrJsonText(
    JSON.stringify(sampleJson),
    'Sample_ITD_Prefill_and_Prior_ScheduleCFL.json',
  );
  if (parsed.ok) return parsed.preview;
  throw new Error(parsed.error);
}
