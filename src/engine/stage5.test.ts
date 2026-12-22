import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import { calculateTaxes } from './taxEngine';
import { buildDraftItrJson } from '../exporters/itrExporter';
import {
  createSampleOfficialItdPrefillJson,
  mergeTaxCalcIntoItdPrefill,
  runLiveFilingReadinessCheck,
  validateDraftItrJsonIntegrity,
} from '../exporters/prefillMerger';
import { buildZipArchive, computeCrc32 } from '../utils/zipBuilder';
import {
  BRIDGE_MAGIC,
  buildItdMirrorSteps,
  buildSignedAutofillPayload,
  parseNormalizedIntegerReadback,
  verifySignedPayload,
} from '../extension/autofillEngine';
import { buildExtensionPackageFiles } from '../extension/extensionPackager';

describe('Stage 5: Official ITD Prefill-JSON Merger & 25-Rule Pre-Validator', () => {
  it('preserves PersonalInfo, BankAccountDtls, Employer TANs, and Challan 280 while surgically merging schedules', () => {
    const persona = DEMO_PERSONAS.find((p) => p.id === 'tech-equity-28')!;
    const result = calculateTaxes(persona.state);
    const samplePrefill = createSampleOfficialItdPrefillJson('individual');

    const merged = mergeTaxCalcIntoItdPrefill(
      samplePrefill,
      'ITD_Prefill_Sample.json',
      persona.state,
      result,
    );

    assert.equal(merged.ok, true);
    if (!merged.ok) return;

    assert.equal(merged.rules.length, 25);
    assert.ok(merged.preservedSections.includes('PersonalInfo'));
    assert.ok(merged.preservedSections.includes('BankAccountDtls'));
    assert.ok(merged.preservedSections.includes('TDSonSalaries (Employer TANs)'));
    assert.ok(merged.preservedSections.includes('TaxPayments (Challan 280)'));

    const itrEnvelope = merged.mergedJson.ITR as Record<string, Record<string, unknown>>;
    const root = itrEnvelope[merged.targetItrForm];
    const personal = root.PersonalInfo as Record<string, unknown>;
    assert.equal(personal.PAN, 'ABCPE4829K');

    const tdsSalaries = root.TDSonSalaries as { TDSonSalary: Array<Record<string, unknown>> };
    const empDetl = tdsSalaries.TDSonSalary[0]
      .EmployerOrDeductorOrCollectDetl as Record<string, unknown>;
    assert.equal(empDetl.TAN, 'BLRA12345B');

    const partBTi = root['PartB-TI'] as Record<string, number>;
    const win =
      result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
    assert.equal(partBTi.TotalIncome, Math.round(win.totalTaxableIncome));
  });

  it('flags statutory violations in 25-Rule Pre-Validator (bad PAN, IFSC, missing HRA Landlord PAN, 44ADA floor, Form 10-IEA)', () => {
    const st = createEmptyTaxState();
    st.employers[0].basicDa = 1_200_000;
    st.employers[0].hraReceived = 480_000;
    st.hra.enabled = true;
    st.hra.annualRentPaid = 360_000;
    st.hra.landlordPan = ''; // Missing landlord PAN > ₹1L
    st.deductions.sec123_80C = 150_000;
    st.deductions.healthSelfFamily = 25_000;
    st.business.grossReceipts44ADA = 8_000_000; // Exceeds ₹75L limit
    st.business.profitPercent44ADA = 40; // Below 50% floor

    const result = calculateTaxes(st);
    const badPrefill = JSON.stringify({
      ITR: {
        ITR2: {
          PersonalInfo: {
            PAN: 'BADPAN',
            DOB: '',
            AadhaarCardNo: '123',
            Address: { PinCode: '000' },
          },
          BankAccountDtls: {
            AddtnlBankDetails: [{ IFSCCode: 'INVALID', UseForRefund: 'false' }],
          },
          TaxPayments: {
            TaxPayment: [{ BSRCode: '123', Amt: 10000 }],
          },
          __proto__: { polluted: true },
        },
      },
    });

    const merged = mergeTaxCalcIntoItdPrefill(badPrefill, 'bad.json', st, result);
    assert.equal(merged.ok, true);
    if (!merged.ok) return;

    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    const byId = Object.fromEntries(merged.rules.map((r) => [r.id, r]));
    assert.equal(byId['r01-pan'].status, 'action-needed');
    assert.equal(byId['r07-ifsc'].status, 'action-needed');
    assert.equal(byId['r08-refund-bank'].status, 'action-needed');
    assert.equal(byId['r10-bsr'].status, 'action-needed');
    assert.equal(byId['r18-44ada'].status, 'action-needed');
  });
});

describe('Stage 5: Signed Autofill Payload, Integrity Checksum & 5-Step ITD Mirror', () => {
  it('builds a valid checksummed payload and rejects tampered payloads', () => {
    const persona = DEMO_PERSONAS.find((p) => p.id === 'tech-equity-28')!;
    const result = calculateTaxes(persona.state);
    const payload = buildSignedAutofillPayload(persona.state, result, 'SELF');

    assert.equal(payload.magic, BRIDGE_MAGIC);
    assert.equal(payload.version, 1);
    assert.equal(payload.checksum.length, 16);
    assert.ok(payload.activeScheduleCount >= 3);

    const verified = verifySignedPayload(payload);
    assert.equal(verified.ok, true);

    // Tamper with a single rupee -> must fail checksum verification
    const tampered = structuredClone(payload);
    tampered.schedules.salary.sec17_1 += 1;
    const rejected = verifySignedPayload(tampered);
    assert.equal(rejected.ok, false);
  });

  it('produces 5 ITD Mirror steps with comma-free raw integer strings for all numeric rows', () => {
    const persona = DEMO_PERSONAS.find((p) => p.id === 'tech-equity-28')!;
    const result = calculateTaxes(persona.state);
    const steps = buildItdMirrorSteps(persona.state, result, 'SELF');

    assert.equal(steps.length, 5);
    assert.ok(steps[0].title.includes('Personal & Regime Selection'));
    assert.ok(steps[4].title.includes('Final Tax Liability Reconciliation'));

    const numericFields = steps.flatMap((s) => s.fields).filter((f) => f.isNumeric);
    assert.ok(numericFields.length >= 8);
    for (const f of numericFields) {
      assert.match(f.rawValue, /^-?\d+$/, `Expected pure integer for ${f.id}, got ${f.rawValue}`);
    }
  });

  it('includes Business/44ADA/44AD/F&O schedule in payload, mirror steps, and normalizes masked readback values', () => {
    const st = createEmptyTaxState();
    st.business.grossReceipts44ADA = 2_400_000;
    st.business.profitPercent44ADA = 55;
    st.business.digitalReceipts44AD = 3_000_000;
    st.business.cashReceipts44AD = 500_000;
    st.business.fnoNetPnl = 180_000;
    st.business.fnoExpenses = 15_000;
    st.business.intradayNetPnl = 45_000;
    st.business.regularBooksNetProfit = 120_000;

    const result = calculateTaxes(st);
    const payload = buildSignedAutofillPayload(st, result, 'CONSULTANT');

    assert.equal(payload.schedules.business.active, true);
    assert.equal(payload.schedules.business.grossReceipts44ADA, 2_400_000);
    assert.equal(payload.schedules.business.deemedProfit44ADA, 1_320_000);
    assert.equal(payload.schedules.business.digitalTurnover44AD, 3_000_000);
    assert.equal(payload.schedules.business.cashTurnover44AD, 500_000);
    assert.equal(payload.schedules.business.fnoNetProfit, 165_000);
    assert.equal(payload.schedules.business.intradaySpeculativeProfit, 45_000);
    assert.equal(payload.schedules.business.regularBooksProfit, 120_000);
    assert.ok(payload.schedules.business.netBusinessIncome > 0);
    assert.equal(verifySignedPayload(payload).ok, true);

    const steps = buildItdMirrorSteps(st, result, 'CONSULTANT');
    const step2Ids = steps[1].fields.map((f) => f.id);
    assert.ok(step2Ids.includes('s2-bp-44ada-gross'));
    assert.ok(step2Ids.includes('s2-bp-44ada-profit'));
    assert.ok(step2Ids.includes('s2-bp-44ad-digital'));
    assert.ok(step2Ids.includes('s2-bp-44ad-cash'));
    assert.ok(step2Ids.includes('s2-bp-44ad-profit'));
    assert.ok(step2Ids.includes('s2-bp-fno'));
    assert.ok(step2Ids.includes('s2-bp-intraday'));
    assert.ok(step2Ids.includes('s2-bp-regular'));

    // Angular masked currency readback normalization
    assert.equal(parseNormalizedIntegerReadback('₹ 12,34,567.00'), 1234567);
    assert.equal(parseNormalizedIntegerReadback('1,50,000'), 150000);
    assert.equal(parseNormalizedIntegerReadback('-42,300.00'), -42300);
    assert.equal(parseNormalizedIntegerReadback('0.00'), 0);
    assert.equal(parseNormalizedIntegerReadback('   '), null);
  });

  it('populates real estate and crypto sale/cost pairs in capitalGains payload with valid checksum', () => {
    const st = createEmptyTaxState();
    st.capitalGains.realEstate.enabled = true;
    st.capitalGains.realEstate.acquiredBeforeJuly23_2024 = true;
    st.capitalGains.realEstate.saleConsideration = 9_500_000;
    st.capitalGains.realEstate.purchaseCost = 4_000_000;
    st.capitalGains.realEstate.indexedCost = 7_600_000;
    st.capitalGains.cryptoSaleValue = 450_000;
    st.capitalGains.cryptoAcquisitionCost = 200_000;

    const result = calculateTaxes(st);
    const payload = buildSignedAutofillPayload(st, result, 'INVESTOR');
    const win =
      result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
    const expectedCost =
      win.specialBreakdown.realEstateComparison.chosenMethod === '20-indexed'
        ? 7_600_000
        : 4_000_000;

    assert.equal(payload.schedules.capitalGains.realEstateSaleConsideration, 9_500_000);
    assert.equal(payload.schedules.capitalGains.realEstatePurchaseCost, expectedCost);
    assert.equal(payload.schedules.capitalGains.cryptoSaleValue, 450_000);
    assert.equal(payload.schedules.capitalGains.cryptoAcquisitionCost, 200_000);
    assert.equal(verifySignedPayload(payload).ok, true);

    // Tampering with raw sale/cost must invalidate checksum
    const tampered = structuredClone(payload);
    tampered.schedules.capitalGains.cryptoSaleValue += 1;
    assert.equal(verifySignedPayload(tampered).ok, false);
  });

  it('preserves negative intraday speculative loss and computes deterministic ITR-3 audit metadata for DEMO_PERSONAS[2]', () => {
    const persona = DEMO_PERSONAS[2];
    assert.equal(persona.id, 'freelancer-fno-45');
    const result = calculateTaxes(persona.state);
    const payload = buildSignedAutofillPayload(persona.state, result, 'FREELANCER');

    assert.equal(payload.schedules.business.intradaySpeculativeProfit, -32_000);
    assert.equal(payload.schedules.business.fnoNetProfit, -225_000);
    assert.equal(payload.schedules.business.fnoAbsoluteTurnover, 1_840_000);
    assert.equal(payload.schedules.business.hasNonPresumptiveBusiness, true);
    assert.equal(payload.schedules.business.onlyPresumptive44AD_44ADA, false);
    assert.equal(payload.schedules.business.liable44AA, true);
    assert.equal(payload.schedules.business.totalBusinessTurnover, 6_372_000);
    assert.equal(payload.schedules.business.liable44ABAudit, false);
    assert.equal(verifySignedPayload(payload).ok, true);

    // Tampering with any new audit metadata field must invalidate checksum
    const tampered = structuredClone(payload);
    tampered.schedules.business.liable44AA = false;
    assert.equal(verifySignedPayload(tampered).ok, false);
  });

  it('populates HRA sub-schedule inputs (basicSalary, actualHraReceived, actualRentPaid, isMetro) and hashes them into checksum', () => {
    const st = createEmptyTaxState();
    st.employers[0].basicDa = 1_500_000;
    st.employers[0].hraReceived = 600_000;
    st.hra.enabled = true;
    st.hra.annualRentPaid = 480_000;
    st.hra.isMetro = true;

    const result = calculateTaxes(st);
    const payload = buildSignedAutofillPayload(st, result, 'SALARIED');

    assert.equal(payload.schedules.salary.basicSalary, 1_500_000);
    assert.equal(payload.schedules.salary.actualHraReceived, 600_000);
    assert.equal(payload.schedules.salary.actualRentPaid, 480_000);
    assert.equal(payload.schedules.salary.isMetro, true);
    assert.equal(verifySignedPayload(payload).ok, true);

    for (const mutate of [
      (p: typeof payload) => { p.schedules.salary.basicSalary += 1; },
      (p: typeof payload) => { p.schedules.salary.actualHraReceived += 1; },
      (p: typeof payload) => { p.schedules.salary.actualRentPaid += 1; },
      (p: typeof payload) => { p.schedules.salary.isMetro = false; },
    ]) {
      const tampered = structuredClone(payload);
      mutate(tampered);
      assert.equal(verifySignedPayload(tampered).ok, false);
    }

    // HUF taxpayers cannot claim HRA
    const hufState = structuredClone(st);
    hufState.profile.entityType = 'huf';
    const hufPayload = buildSignedAutofillPayload(hufState, calculateTaxes(hufState), 'HUF');
    assert.equal(hufPayload.schedules.salary.basicSalary, 0);
    assert.equal(hufPayload.schedules.salary.actualHraReceived, 0);
    assert.equal(hufPayload.schedules.salary.actualRentPaid, 0);
    assert.equal(hufPayload.schedules.salary.isMetro, false);
  });
});

describe('Stage 5: Pure-TS ZIP Builder & Manifest V3 Chrome Extension Packager', () => {
  it('generates standard PKWARE ZIP archive with exact CRC-32 and all 5 MV3 extension files', () => {
    // IEEE CRC-32 standard test vector: "123456789" -> 0xCBF43926
    const testVec = new TextEncoder().encode('123456789');
    assert.equal(computeCrc32(testVec), 0xcbf43926);

    const files = buildExtensionPackageFiles();
    assert.equal(files.length, 5);
    const paths = files.map((f) => f.path);
    assert.ok(paths.includes('tax-calc-itd-autofill/manifest.json'));
    assert.ok(paths.includes('tax-calc-itd-autofill/popup.html'));
    assert.ok(paths.includes('tax-calc-itd-autofill/popup.js'));
    assert.ok(paths.includes('tax-calc-itd-autofill/contentScript.js'));
    assert.ok(paths.includes('tax-calc-itd-autofill/README_INSTALL.txt'));

    // Verify Manifest V3 schema, v4.0.5 version & scoped permissions
    const manifestEntry = files.find((f) => f.path.endsWith('manifest.json'))!;
    const manifest = JSON.parse(String(manifestEntry.content)) as {
      manifest_version: number;
      version: string;
      permissions: string[];
      host_permissions: string[];
      action: { default_title: string };
    };
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, '4.0.5');
    assert.equal(manifest.action.default_title, 'TAX CALC. Autofill Bridge v4.0.5');
    assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage', 'clipboardRead']);
    assert.ok(manifest.host_permissions.includes('https://eportal.incometax.gov.in/*'));
    assert.ok(!manifest.host_permissions.includes('<all_urls>'));

    // Security & v4.0.5 capability checks in extension JS/HTML files
    const popupHtml = String(files.find((f) => f.path.endsWith('popup.html'))!.content);
    const popupJs = String(files.find((f) => f.path.endsWith('popup.js'))!.content);
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);

    // Ensure generated extension scripts parse with zero syntax errors
    assert.doesNotThrow(() => new Function(popupJs));
    assert.doesNotThrow(() => new Function(contentJs));

    assert.equal(popupHtml.includes('MV3 AUTO-PILOT V4.0.5'), true);
    assert.equal(popupHtml.includes('btn-autopilot'), true);
    assert.equal(popupHtml.includes('fonts.googleapis.com/css2?family=Montserrat'), true);
    assert.equal(popupJs.includes('TAX_CALC_AUTOPILOT_START'), true);
    assert.equal(popupJs.includes('TAX_CALC_AUTOPILOT_STOP'), true);
    assert.equal(popupJs.includes("'taxesPaid'"), true);
    assert.equal(popupJs.includes('innerHTML'), false);
    assert.equal(contentJs.includes('innerHTML'), false);
    assert.equal(contentJs.includes('event.origin !== window.location.origin'), true);
    assert.equal(popupJs.includes('tax-calc-live-bridge-payload'), true);
    assert.equal(popupJs.includes('chrome.scripting.executeScript'), true);
    assert.equal(contentJs.includes('attachShadow'), true);
    assert.equal(contentJs.includes('Fill ->'), true);
    assert.equal(contentJs.includes('mat-select'), true);
    assert.equal(contentJs.includes('bpGrossReceipts44ADA'), true);
    assert.equal(contentJs.includes('FILLED ON THIS SCREEN'), true);
    assert.equal(contentJs.includes('QUEUED OTHER'), true);
    assert.equal(contentJs.includes('UNSAFE_BUTTON_WORDS'), true);

    // v2.0 Tier-0 CBDT JSON Schema dot-path & safety checks
    assert.equal(contentJs.includes('resolveBySchemaDotPath'), true);
    assert.equal(contentJs.includes('fo-schedules-summary'), true);
    assert.equal(contentJs.includes('AUTO-FILL ACTIVE SCHEDULES'), true);
    assert.equal(contentJs.includes('AUTO-SAVE: '), true);
    assert.equal(contentJs.includes('UPDATED PREFILL'), true);
    assert.equal(contentJs.includes('iconEdit'), true);
    assert.equal(contentJs.includes('addDetailsButton'), true);
    assert.equal(contentJs.includes('deleteButtonDark'), true);
    assert.equal(contentJs.includes('confirm'), true);
    assert.equal(contentJs.includes('Salaries.Salary'), true);
    assert.equal(contentJs.includes('ScheduleVDADtls'), true);
    assert.equal(contentJs.includes('NatOfBus44ADA'), true);
    assert.equal(contentJs.includes('UsrDeductUndChapVIA.Section80C'), true);

    // v3.3.1 Inner-schedule sub-card, API hydration, multi-column climber & Security-Guard checks
    assert.equal(/location\.hash\s*=/.test(contentJs), false);
    assert.equal(/location\.href\s*=/.test(contentJs), false);
    assert.equal(contentJs.includes('history.pushState'), false);
    assert.equal(contentJs.includes('waitForScheduleReady'), true);
    assert.equal(contentJs.includes('fillCurrentScheduleWithSubCards'), true);
    assert.equal(contentJs.includes('resolveByRowClimber'), true);
    assert.equal(contentJs.includes('waitForSubFormSaveReturn'), true);
    assert.equal(contentJs.includes('clickSubCardCancelOrBack'), true);
    assert.equal(contentJs.includes('collectSubCardGates'), true);
    assert.equal(contentJs.includes('buildTargetGateMatchers'), true);
    assert.equal(contentJs.includes('normal applicable rates'), true);
    assert.equal(contentJs.includes('special rates'), true);
    assert.equal(contentJs.includes('no account'), true);
    assert.equal(contentJs.includes('DividendIncOthThan'), true);
    assert.equal(contentJs.includes('SavBank'), true);
    assert.equal(contentJs.includes('TermDeposit'), true);
    assert.equal(contentJs.includes('GrsReceipt'), true);
    assert.equal(contentJs.includes('GrossRent'), true);
    assert.equal(contentJs.includes('10(11)'), true);
    assert.equal(contentJs.includes('10(12)'), true);
    assert.equal(contentJs.includes('isSessionEnded'), true);
    assert.equal(contentJs.includes('dispatchFullClick'), true);
    assert.equal(contentJs.includes('mousedown'), true);
    assert.equal(contentJs.includes('mouseup'), true);
    assert.equal(contentJs.includes('focusout'), true);
    assert.equal(contentJs.includes('getElementsByName'), true);
    assert.equal(contentJs.includes('lib-schedules-summary-dashboard'), true);
    assert.equal(contentJs.includes('normal-button-primary'), true);
    assert.equal(contentJs.includes('2(22)(e)'), true);
    assert.equal(contentJs.includes('2(22)(f)'), true);
    assert.equal(contentJs.includes('provident'), true);
    assert.equal(contentJs.includes('app-schedules'), true);
    assert.equal(contentJs.includes('app-schedulecgfor23'), true);
    assert.equal(contentJs.includes('app-schedulevda'), true);
    assert.equal(contentJs.includes('PARTA_PL'), true);
    assert.equal(contentJs.includes("['regime', 'salary', 'houseProperty', 'business', 'capitalGains', 'otherSources', 'deductionsVIA', 'taxesPaid']"), true);
    assert.equal(contentJs.includes("k !== 'regime'"), true);
    assert.equal(contentJs.includes('due to security reasons'), true);
    assert.equal(contentJs.includes('session has expired'), true);
    assert.equal(contentJs.includes('AUTO-PILOT STOPPED (PORTAL SESSION ENDED)'), true);
    assert.equal(contentJs.includes('clickReturnSummaryTile'), true);
    assert.equal(contentJs.includes('returnToSummarySafely'), true);
    assert.equal(contentJs.includes('visitedPanels'), true);
    assert.equal(contentJs.includes('back to summary'), true);
    assert.equal(contentJs.includes('lib-breadcrumbs'), true);
    assert.equal(contentJs.includes('TAX CALC. AUTO-PILOT V4.0.5'), true);
    assert.equal(contentJs.includes('READY V4.0.5'), true);
    // v4.0.1 All-ITR (ITR-1/2/3/4) exact DOM ID, exclude & roll-up chain checks
    const v401Tokens = [
      'detectActiveItrForm',
      'buildItr1WaterfallPlan',
      'fillSalaryAllowancesAndHraExact',
      'ScheduleEA10_13A',
      'Placeofwork',
      'BasicSalary',
      'DearnessAllwnc',
      'ActlHRARecv',
      'ActlRentPaid',
      'ITR1_IncomeDeductions.Income_From_Salary.Salary',
      'AsseseeShareProperty',
      'fillDividendQuarterlySplit',
      'Upto15Of6',
      'Upto15Of9',
      'Up16Of9To15Of12',
      'Up16Of12To15Of3',
      'Up16Of3To31Of3',
      'fillSchedule80CExact',
      'Schedule80CDtls',
      'IdentificationNo',
      '80CINV2026',
      'fillSchedule80DExact',
      'SeniorCitizenFlag',
      'ParentsSeniorCitizenFlag',
      'fillItr3PartABalanceSheetNoAccount',
      'part a p & l',
      'SCHEDULE_TILE_EXCLUDES',
      'rollup-confirm',
      'rollupCYLA',
      'rollupBFLA',
      'rollupCFL',
      'rollupSI',
      'rollupPartBTI',
      'rollupPartBTTI',
    ];
    for (const token of v401Tokens) {
      assert.equal(contentJs.includes(token), true, `Missing v4.0.1 token: ${token}`);
    }
    // Preserved v3.6.1 Verified ITR-4 (3555.js) exact literal ID & formula-balance checks
    assert.equal(contentJs.includes('GrsTrnOverBank44ADA'), true);
    assert.equal(contentJs.includes('NatOfBus44ADA_add_another'), true);
    assert.equal(contentJs.includes('Income_From_BP_save'), true);
    assert.equal(contentJs.includes('show-content'), true);
    assert.equal(contentJs.includes('PersumptiveInc44ADA'), true);
    assert.equal(contentJs.includes('GrsTotalTrnOverInCash44ADA'), true);
    assert.equal(contentJs.includes('GrsTrnOverAnyOthMode44ADA'), true);
    assert.equal(contentJs.includes('TotPersumptiveInc44ADA'), true);
    assert.equal(contentJs.includes('NatOfBus44AD_add_another'), true);
    assert.equal(contentJs.includes('PersumptiveInc44AD6Per'), true);
    assert.equal(contentJs.includes('PersumptiveInc44AD8Per'), true);
    assert.equal(contentJs.includes('Disclosure_Exempt_Income.FinanclPartclrOfBusiness.SundryCreditors'), true);
    assert.equal(contentJs.includes('Disclosure_Exempt_Income.FinanclPartclrOfBusiness.Inventories'), true);
    assert.equal(contentJs.includes('Disclosure_Exempt_Income.FinanclPartclrOfBusiness.CashInHand'), true);
    assert.equal(contentJs.includes('LTCG112A.TotSaleCnsdrn'), true);
    assert.equal(contentJs.includes('LTCG112A.TotCstAcqisn'), true);
    assert.equal(contentJs.includes('Total_Deductions.ScheduleVIA.Sec80C.UsrSection80C'), true);
    assert.equal(contentJs.includes('Total_Deductions.ScheduleVIA.Sec80CCD2.UsrSection80CCDEmployer'), true);
    assert.equal(contentJs.includes('DtlsSalUsSec171'), true);
    assert.equal(contentJs.includes('PAUSED: BUSINESS ACTIVE BUT 0 B1 INPUTS VERIFIED'), true);
    assert.equal(contentJs.includes('dockAlertAmber'), true);
    assert.equal(contentJs.includes('detectSummaryMode'), true);
    assert.equal(contentJs.includes('buildWaterfallPlan'), true);
    assert.equal(contentJs.includes('waitForUnlockedReturnSummaryTile'), true);
    assert.equal(contentJs.includes('inspectReturnSummaryTile'), true);
    assert.equal(contentJs.includes('trySkipQuestionsWizard'), true);
    assert.equal(contentJs.includes('isActionButtonVisible'), true);
    assert.equal(contentJs.includes('clickVisibleButtonWithScroll'), true);
    assert.equal(contentJs.includes('.modal:not(.show)'), true);
    assert.equal(contentJs.includes('ensurePersonalInfoDefaults'), true);
    assert.equal(contentJs.includes('fill44AdaDigitalSplit'), true);
    assert.equal(contentJs.includes('GrsTrnovrBank44ADA'), true);
    assert.equal(contentJs.includes('GrsTrnovrAnyOthMode44ADA'), true);
    assert.equal(contentJs.includes('fillFinancialParticularsZeros'), true);
    assert.equal(contentJs.includes('financlpartclrofbusiness'), true);
    assert.equal(contentJs.includes('sundrycreditors'), true);
    assert.equal(contentJs.includes('sundrydebtors'), true);
    assert.equal(contentJs.includes('stockintrade'), true);
    assert.equal(contentJs.includes('cashbal'), true);
    assert.equal(contentJs.includes('Professional Consultancy'), true);
    assert.equal(contentJs.includes('CONSULTANCY'), true);
    assert.equal(contentJs.includes('employercategory'), true);
    assert.equal(contentJs.includes('gross total income'), true);
    assert.equal(contentJs.includes('disclosure exempt income'), true);
    assert.equal(contentJs.includes('ltcg u/s 112a'), true);
    assert.equal(contentJs.includes('total tax liability'), true);
    assert.equal(contentJs.includes('fo-itr[14]'), true);
    assert.equal(contentJs.includes('fillPartAGeneralAuditAndNature'), true);
    assert.equal(contentJs.includes('isSpeculativeOnlyContext'), true);
    assert.equal(contentJs.includes('isOnScheduleBpPage'), true);
    assert.equal(contentJs.includes('forbidSpeculativeOnly'), true);
    assert.equal(contentJs.includes('bp-speculative'), true);
    assert.equal(contentJs.includes('scheduleBP'), true);
    assert.equal(contentJs.includes('liablesec44aaflg'), true);
    assert.equal(contentJs.includes('liablesec44abflg'), true);
    assert.equal(contentJs.includes('13010'), true);
    assert.equal(contentJs.includes('detectReturnSummaryDom'), true);
    assert.equal(contentJs.includes('select schedule'), true);
    assert.equal(contentJs.includes('ON RETURN SUMMARY'), true);
    assert.equal(contentJs.includes('chrome.storage.onChanged'), true);
    assert.equal(contentJs.includes('MutationObserver'), true);
    assert.equal(contentJs.includes('popstate'), true);
    assert.equal(contentJs.includes('fonts.googleapis.com/css2?family=Montserrat'), true);
    assert.equal(contentJs.includes("'taxesPaid'"), true);
    assert.equal(contentJs.includes('TAX_CALC_AUTOPILOT_START'), true);
    assert.equal(contentJs.includes('TAX_CALC_AUTOPILOT_STOP'), true);
    assert.equal(contentJs.includes('STORAGE_AUTOSAVE_KEY'), true);

    // v3.0+ Auto-Pilot route hint & companion checks
    assert.equal(contentJs.includes('__TAX_CALC_AUTOPILOT_V3__'), true);
    assert.equal(contentJs.includes('runHandsFreeAutoPilot'), true);
    assert.equal(contentJs.includes('hashchange'), true);
    assert.equal(contentJs.includes('isStepExecuting'), true);
    assert.equal(contentJs.includes('lib-loader'), true);
    assert.equal(contentJs.includes('lib-custom-popup-dialog'), true);
    assert.equal(contentJs.includes('lib-general-disclaimer-dialog'), true);
    assert.equal(contentJs.includes('STOP AUTO-PILOT'), true);
    assert.equal(contentJs.includes('AUTO-PILOT COMPLETE'), true);
    assert.equal(contentJs.includes('parta_pl/parta_pl-parta_pl_gr293'), true);
    assert.equal(contentJs.includes('parta_pl/parta_pl-parta_pl_gr269'), true);
    assert.equal(contentJs.includes('parta_pl/parta_pl-nobooksofaccpl'), true);
    assert.equal(contentJs.includes('itr3schedulebp'), true);
    assert.equal(contentJs.includes('schedulevda/schedulevda-schedulevdadtls/0'), true);
    assert.equal(contentJs.includes('schedule112a/schedule112a-schedule112adtls/0'), true);
    assert.equal(contentJs.includes('schedulecgfor23/schedulecgfor23-shorttermcapgainfor23-equitymfonstt/0'), true);
    assert.equal(contentJs.includes('scheduleos/scheduleos-scheduleos_gr5'), true);
    assert.equal(contentJs.includes('scheduleos/scheduleos-scheduleos_gr73'), true);
    assert.equal(contentJs.includes('schedule80d'), true);
    assert.equal(contentJs.includes('schedulevia'), true);
    assert.equal(contentJs.includes('14001'), true);
    assert.equal(contentJs.includes('2025-04-10'), true);
    assert.equal(contentJs.includes('After 31st Jan 2018'), true);

    // Verify PKWARE Local Header, Central Directory, and EOCD signatures in built ZIP
    const zipBytes = buildZipArchive(files);
    const dv = new DataView(zipBytes.buffer);
    assert.equal(dv.getUint32(0, true), 0x04034b50); // Local File Header
    assert.equal(dv.getUint32(zipBytes.length - 22, true), 0x06054b50); // EOCD
    assert.equal(dv.getUint16(zipBytes.length - 12, true), 5); // 5 entries
  });
});

describe('Filing Accuracy & ITD Portal Reliability Upgrades', () => {
  it('runLiveFilingReadinessCheck suppresses JSON-only PAN/IFSC/TAN/BSR false positives while flagging real state issues', () => {
    const state = createEmptyTaxState();
    state.employers = [
      {
        id: 'e1',
        label: 'Employer 1',
        basicDa: 20_00_000,
        hraReceived: 6_00_000,
        ltaReceived: 0,
        ltaExempt: 0,
        specialAllowances: 4_00_000,
        perquisites: 0,
        profitsInLieu: 0,
        employerNps: 0,
        professionalTax: 2_500,
      },
    ];
    state.business.grossReceipts44ADA = 45_00_000;
    state.business.profitPercent44ADA = 50;
    state.hra.enabled = true;
    state.hra.annualRentPaid = 7_20_000; // ₹60k/month -> 194-IB & Landlord PAN
    state.hra.landlordPan = '';
    const result = calculateTaxes(state);
    const readiness = runLiveFilingReadinessCheck(state, result);

    const panRule = readiness.rules.find((r) => r.id === 'r01-pan')!;
    const ifscRule = readiness.rules.find((r) => r.id === 'r07-ifsc')!;
    const tanRule = readiness.rules.find((r) => r.id === 'r09-tan')!;
    const bsrRule = readiness.rules.find((r) => r.id === 'r10-bsr')!;
    assert.equal(panRule.status, 'na');
    assert.equal(ifscRule.status, 'na');
    assert.equal(tanRule.status, 'na');
    assert.equal(bsrRule.status, 'na');
    assert.ok(readiness.naCount >= 9);

    const rentTdsRule = readiness.rules.find((r) => r.id === 'r15-hra-194ib')!;
    assert.equal(rentTdsRule.status, 'action-needed');
  });

  it('runLiveFilingReadinessCheck emits Schedule AL reminder when total income exceeds ₹1 Cr and assets are empty', () => {
    const state = createEmptyTaxState();
    state.employers = [
      {
        id: 'e1',
        label: 'Exec',
        basicDa: 1_20_00_000,
        hraReceived: 0,
        ltaReceived: 0,
        ltaExempt: 0,
        specialAllowances: 0,
        perquisites: 0,
        profitsInLieu: 0,
        employerNps: 0,
        professionalTax: 0,
      },
    ];
    const result = calculateTaxes(state);
    const readiness = runLiveFilingReadinessCheck(state, result);
    assert.ok(readiness.extraAlerts.some((a) => a.id === 'extra-schedule-al'));
  });

  it('ITR-4 Draft & Merged JSON include exact sum-balanced 44AD/44ADA formula fields and pass integrity check', () => {
    const state = createEmptyTaxState();
    state.business.grossReceipts44ADA = 24_00_000;
    state.business.profitPercent44ADA = 50;
    state.business.digitalReceipts44AD = 10_00_000;
    state.business.cashReceipts44AD = 5_00_000;
    const result = calculateTaxes(state);
    assert.ok(result.itr.form.startsWith('ITR-4'));

    const draft = buildDraftItrJson(state, result, 'Consultant') as {
      ITR: {
        ITR4: {
          ScheduleBPForITR4: {
            PersumptiveInc44AD: Record<string, number>;
            PersumptiveInc44ADA: Record<string, number>;
          };
        };
      };
    };
    const ad = draft.ITR.ITR4.ScheduleBPForITR4.PersumptiveInc44AD;
    const ada = draft.ITR.ITR4.ScheduleBPForITR4.PersumptiveInc44ADA;

    assert.equal(ad.GrsTotalTrnOver, 15_00_000);
    assert.equal(ad.GrsTrnOverBank + ad.GrsTotalTrnOverInCash + ad.GrsTrnOverAnyOthMode, ad.GrsTotalTrnOver);
    assert.equal(ad.PersumptiveInc44AD6Per + ad.PersumptiveInc44AD8Per, ad.TotPersumptiveInc44AD);
    assert.equal(ada.GrsTrnOverBank44ADA, 24_00_000);
    assert.equal(ada.GrsTrnOverBank44ADA + ada.GrsTotalTrnOverInCash44ADA + ada.GrsTrnOverAnyOthMode44ADA, ada.GrsReceipt);

    const integrity = validateDraftItrJsonIntegrity(draft, state, result);
    assert.equal(integrity.ok, true);
    assert.equal(integrity.failedCount, 0);

    // Tamper 44ADA receipt split and verify validator catches imbalance
    ada.GrsTrnOverBank44ADA = 100;
    const badIntegrity = validateDraftItrJsonIntegrity(draft, state, result);
    assert.equal(badIntegrity.ok, false);
    assert.ok(badIntegrity.checks.some((c) => c.id === 'itr4-44ada-sum' && !c.ok));

    // Verify Prefill Merger emits matching balanced ITR-4 fields
    const merged = mergeTaxCalcIntoItdPrefill(
      createSampleOfficialItdPrefillJson('individual'),
      'prefill.json',
      state,
      result,
    );
    assert.equal(merged.ok, true);
    if (merged.ok) {
      const mAd = ((merged.mergedJson.ITR as Record<string, unknown>).ITR4 as Record<string, unknown>)
        .ScheduleBPForITR4 as { PersumptiveInc44AD: Record<string, number> };
      assert.equal(mAd.PersumptiveInc44AD.GrsTotalTrnOver, 15_00_000);
      assert.equal(
        mAd.PersumptiveInc44AD.PersumptiveInc44AD6Per + mAd.PersumptiveInc44AD.PersumptiveInc44AD8Per,
        mAd.PersumptiveInc44AD.TotPersumptiveInc44AD,
      );
    }
  });

  it('ITR-3 Draft & Merged JSON preserve signed negative intraday speculative loss', () => {
    const state = createEmptyTaxState();
    state.business.grossReceipts44ADA = 45_00_000;
    state.business.profitPercent44ADA = 50;
    state.business.fnoNetPnl = -2_25_000;
    state.business.intradayNetPnl = -32_000;
    const result = calculateTaxes(state);
    assert.ok(result.itr.form.startsWith('ITR-3'));

    const draft = buildDraftItrJson(state, result, 'Trader') as {
      ITR: {
        ITR3: {
          ITR3ScheduleBP: {
            FnoNetProfit: number;
            SpeculativeInc: { NetPLFromSpecBus: number };
          };
        };
      };
    };
    assert.equal(draft.ITR.ITR3.ITR3ScheduleBP.FnoNetProfit, -2_25_000);
    assert.equal(draft.ITR.ITR3.ITR3ScheduleBP.SpeculativeInc.NetPLFromSpecBus, -32_000);

    const integrity = validateDraftItrJsonIntegrity(draft, state, result);
    assert.equal(integrity.ok, true);
    assert.ok(integrity.checks.some((c) => c.id === 'itr3-spec-loss' && c.ok));

    const merged = mergeTaxCalcIntoItdPrefill(
      createSampleOfficialItdPrefillJson('individual'),
      'prefill.json',
      state,
      result,
    );
    assert.equal(merged.ok, true);
    if (merged.ok) {
      const mBp = ((merged.mergedJson.ITR as Record<string, unknown>).ITR3 as Record<string, unknown>)
        .ITR3ScheduleBP as { SpeculativeInc: { NetPLFromSpecBus: number } };
      assert.equal(mBp.SpeculativeInc.NetPLFromSpecBus, -32_000);
    }
  });

  it('validateDraftItrJsonIntegrity passes across all built-in demo personas', () => {
    for (const persona of DEMO_PERSONAS) {
      const result = calculateTaxes(persona.state);
      const draft = buildDraftItrJson(persona.state, result, persona.name);
      const integrity = validateDraftItrJsonIntegrity(draft, persona.state, result);
      assert.equal(
        integrity.ok,
        true,
        `Persona ${persona.id} failed integrity: ${JSON.stringify(integrity.checks.filter((c) => !c.ok))}`,
      );
    }
  });
});

