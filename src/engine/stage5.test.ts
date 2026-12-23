import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import {
  getLegacyTechEquity28,
  getLegacyFreelancerFno45,
  getLegacyConsultant44ada24,
} from './legacyTestFixtures';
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
  canonicalJsonForChecksum,
  computePayloadChecksum,
  parseNormalizedIntegerReadback,
  stripUndefinedDeep,
  verifySignedPayload,
} from '../extension/autofillEngine';
import {
  buildExtensionPackageFiles,
  EXTENSION_VERSION,
} from '../extension/extensionPackager';
import { getScheduleEntry, getSchemaForForm, isReadonlyFormulaKey } from '../extension/itdSchemaRegistry';

describe('Stage 5: Official ITD Prefill-JSON Merger & 25-Rule Pre-Validator', () => {
  it('preserves PersonalInfo, BankAccountDtls, Employer TANs, and Challan 280 while surgically merging schedules', () => {
    const persona = getLegacyTechEquity28();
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
    const persona = getLegacyTechEquity28();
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
    const persona = getLegacyTechEquity28();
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

  it('preserves negative intraday speculative loss and computes deterministic ITR-3 audit metadata for legacy freelancer-fno-45', () => {
    const persona = getLegacyFreelancerFno45();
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
    assert.ok(paths.includes('manifest.json'));
    assert.ok(paths.includes('popup.html'));
    assert.ok(paths.includes('popup.js'));
    assert.ok(paths.includes('contentScript.js'));
    assert.ok(paths.includes('README_INSTALL.txt'));

    // Verify Manifest V3 schema, EXTENSION_VERSION & scoped permissions
    const manifestEntry = files.find((f) => f.path.endsWith('manifest.json'))!;
    const manifest = JSON.parse(String(manifestEntry.content)) as {
      manifest_version: number;
      version: string;
      permissions: string[];
      host_permissions: string[];
      action: { default_title: string };
      web_accessible_resources: Array<{ resources: string[]; matches: string[] }>;
    };
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, EXTENSION_VERSION);
    assert.equal(manifest.action.default_title, `TAX CALC. Auto-Pilot v${EXTENSION_VERSION}`);
    assert.deepEqual(manifest.permissions, ['storage', 'activeTab', 'scripting']);
    assert.ok(manifest.host_permissions.includes('https://*.incometax.gov.in/*'));
    assert.ok(manifest.host_permissions.includes('https://*.run.app/*'));
    assert.ok(manifest.host_permissions.includes('https://*.usercontent.goog/*'));
    assert.ok(!manifest.host_permissions.includes('<all_urls>'));
    assert.ok(manifest.web_accessible_resources[0].resources.includes('default_payload.json'));

    // Security & V5.1.0 capability checks in extension JS/HTML files
    const popupHtml = String(files.find((f) => f.path.endsWith('popup.html'))!.content);
    const popupJs = String(files.find((f) => f.path.endsWith('popup.js'))!.content);
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);

    // Ensure generated extension scripts parse with zero syntax errors
    assert.doesNotThrow(() => new Function(popupJs));
    assert.doesNotThrow(() => new Function(contentJs));

    // Security invariants
    assert.equal(popupJs.includes('innerHTML'), false);
    assert.equal(contentJs.includes('innerHTML'), false);
    assert.equal(/location\.hash\s*=/.test(contentJs), false);
    assert.equal(/location\.href\s*=/.test(contentJs), false);
    assert.equal(contentJs.includes('history.pushState'), false);
    assert.equal(contentJs.includes('event.origin !== window.location.origin'), true);

    // Streamlined dark UI, zero external fonts, unified rawJson storage & popup checks
    assert.equal(popupHtml.includes('Tax Calc Auto-Pilot'), true);
    assert.equal(popupHtml.includes(`v${EXTENSION_VERSION}`), true);
    assert.equal(popupHtml.includes('btn-autopilot'), true);
    assert.equal(popupHtml.includes('Start Auto-Pilot'), true);
    assert.equal(popupHtml.includes('Sync tab'), true);
    assert.equal(popupHtml.includes('Dry-run'), true);
    assert.equal(popupHtml.includes('Export log'), true);
    assert.equal(popupHtml.includes('Open Tax Calc and click Sync tab.'), true);
    assert.equal(popupHtml.includes('Entries'), true);
    assert.equal(popupHtml.includes('Verified'), true);
    assert.equal(popupHtml.includes('Empty'), true);
    assert.equal(popupHtml.includes('btn-clipboard'), false);
    assert.equal(popupHtml.includes('btn-default'), false);
    assert.equal(popupHtml.includes('btn-fill'), false);
    assert.equal(popupHtml.includes('btn-stop'), false);
    assert.equal(popupHtml.includes('100% Local MV3 Bridge'), false);
    assert.equal(popupHtml.includes('fonts.googleapis'), false);
    assert.equal(popupHtml.includes('@import'), false);

    assert.equal(popupJs.includes('TAX_CALC_ITD_PAYLOAD_V5'), true);
    assert.equal(popupJs.includes('TAX_CALC_LOAD_SIGNED_PAYLOAD'), true);
    assert.equal(popupJs.includes('rawJson'), true);
    assert.equal(popupJs.includes('syncedAt'), true);
    assert.equal(popupJs.includes('Stop Auto-Pilot'), true);
    assert.equal(popupJs.includes('canonicalJsonForChecksum'), true);
    assert.equal(popupJs.includes("world: 'MAIN'"), true);
    assert.equal(popupJs.includes('chrome.scripting.executeScript'), true);
    assert.equal(popupJs.includes('default_payload.json'), true);

    // V5.1.0 Live DOM Introspection Engine & streamlined Shadow DOM HUD checks
    assert.equal(contentJs.includes(`Auto-Pilot v${EXTENSION_VERSION}`), true);
    assert.equal(contentJs.includes('TAX_CALC_ITD_PAYLOAD_V5'), true);
    assert.equal(contentJs.includes('TAX_CALC_LOAD_SIGNED_PAYLOAD'), true);
    assert.equal(contentJs.includes('TAX_CALC_AUTOPILOT_QUEUE_V5'), true);
    assert.equal(contentJs.includes('canonicalJsonForChecksum'), true);
    assert.equal(contentJs.includes('rawJson'), true);
    assert.equal(contentJs.includes("logBtn.textContent = 'Log'"), true);
    assert.equal(contentJs.includes("toggleBtn.textContent = 'Start'"), true);
    assert.equal(contentJs.includes("hudRefs.toggleBtn.textContent = 'Stop'"), true);
    assert.equal(contentJs.includes("dryBtn.textContent = 'Dry-run'"), true);
    assert.equal(contentJs.includes('undoBtn'), false);
    assert.equal(contentJs.includes('fonts.googleapis'), false);
    assert.equal(contentJs.includes('attachShadow'), true);
    assert.equal(contentJs.includes('fo-schedules-summary'), true);
    assert.equal(contentJs.includes('fo-select-schedules'), true);
    assert.equal(contentJs.includes('fo-proceed'), true);
    assert.equal(contentJs.includes('show-content'), true);
    assert.equal(contentJs.includes('show details'), true);
    assert.equal(contentJs.includes('mat-expansion-panel-header'), true);
    assert.equal(contentJs.includes('mat-select'), true);
    assert.equal(contentJs.includes('clickGateAndWait'), true);
    assert.equal(contentJs.includes('_add_lbl'), true);
    assert.equal(contentJs.includes('_lbl'), true);
    assert.equal(contentJs.includes('READONLY_FORMULA_KEYS'), true);
    assert.equal(contentJs.includes('isSessionEnded'), true);
    assert.equal(contentJs.includes('chrome.storage.onChanged'), true);
    assert.equal(contentJs.includes('ensurePayloadLoaded'), true);
    assert.equal(contentJs.includes('MutationObserver'), true);
    assert.equal(contentJs.includes('popstate'), true);
    assert.equal(contentJs.includes('hashchange'), true);
    assert.equal(contentJs.includes('provide your confirmation'), true);
    assert.equal(contentJs.includes('modify if required'), true);
    assert.equal(contentJs.includes('add more schedules'), true);
    assert.equal(contentJs.includes('proceed to verification'), true);

    // Verify popup.js and contentScript.js canonical checksum parity, wrapper round-trips, and tamper rejection
    const extractApi = (src: string, endMarker: string) => {
      const start = src.indexOf('function canonicalJsonForChecksum(value)');
      const end = src.indexOf(endMarker, start);
      assert.ok(start >= 0 && end > start, `Could not slice API ending at ${endMarker}`);
      return new Function(
        'const BRIDGE_MAGIC = "TAX_CALC_ITD_BRIDGE_V1";\n' +
          src.slice(start, end) +
          '\nreturn { canonicalJsonForChecksum, computePayloadChecksum, computeChecksum, unwrapPayloadInput, verifyPayload };',
      )() as {
        canonicalJsonForChecksum: (v: unknown) => string;
        computePayloadChecksum: (p: unknown) => string;
        computeChecksum: (p: unknown) => string;
        unwrapPayloadInput: (p: unknown) => { ok: boolean; rawJson?: string; parsed?: unknown; error?: string };
        verifyPayload: (p: unknown) => { ok: boolean; error?: string; rawJson?: string; payload?: unknown };
      };
    };
    const popupApi = extractApi(popupJs, 'function formatRegimeLabel(');
    const contentApi = extractApi(contentJs, 'async function saveVerifiedWrapper(');

    // Edge cases: key order invariance, undefined/checksum omission, non-finite & -0 normalization
    const edgeA = { b: 2, a: 1, skip: undefined, checksum: 'deadbeefdeadbeef', bad: Number.NaN, inf: Number.POSITIVE_INFINITY, negZero: -0 };
    const edgeB = { a: 1, b: 2, bad: null, inf: null, negZero: 0 };
    assert.equal(canonicalJsonForChecksum(edgeA), canonicalJsonForChecksum(edgeB));
    assert.equal(popupApi.canonicalJsonForChecksum(edgeA), canonicalJsonForChecksum(edgeB));
    assert.equal(contentApi.canonicalJsonForChecksum(edgeA), canonicalJsonForChecksum(edgeB));
    assert.deepEqual(stripUndefinedDeep({ a: 1, b: undefined, c: Number.NaN, d: -0, arr: [1, undefined, Number.NEGATIVE_INFINITY] }), {
      a: 1,
      c: null,
      d: 0,
      arr: [1, null, null],
    });

    for (const persona of DEMO_PERSONAS) {
      const res = calculateTaxes(persona.state);
      const payload = buildSignedAutofillPayload(persona.state, res, persona.label);
      const rawJson = JSON.stringify(payload);
      const roundTripped = JSON.parse(rawJson);
      const wrapper = { rawJson, syncedAt: Date.now(), source: 'sync-tab' };

      // Checksum identity across engine, popup, and content after JSON round-trip
      assert.equal(computePayloadChecksum(payload), payload.checksum);
      assert.equal(popupApi.computePayloadChecksum(roundTripped), payload.checksum);
      assert.equal(contentApi.computePayloadChecksum(roundTripped), payload.checksum);

      // Direct payload, round-tripped copy, and rawJson wrapper all verify cleanly
      assert.equal(verifySignedPayload(payload).ok, true, `engine verify failed for ${persona.id}`);
      assert.equal(verifySignedPayload(roundTripped).ok, true, `engine round-trip failed for ${persona.id}`);
      assert.equal(popupApi.verifyPayload(payload).ok, true, `popup verify failed for ${persona.id}`);
      assert.equal(popupApi.verifyPayload(wrapper).ok, true, `popup wrapper verify failed for ${persona.id}`);
      assert.equal(contentApi.verifyPayload(payload).ok, true, `content verify failed for ${persona.id}`);
      assert.equal(contentApi.verifyPayload(wrapper).ok, true, `content wrapper verify failed for ${persona.id}`);

      // Number tamper -> diagnostic mismatch in all 3 verifiers
      const tamperedNum = structuredClone(payload);
      tamperedNum.schedules.reconciliation.totalTaxableIncome += 1;
      for (const resCheck of [
        verifySignedPayload(tamperedNum),
        popupApi.verifyPayload(tamperedNum),
        contentApi.verifyPayload(tamperedNum),
      ]) {
        assert.equal(resCheck.ok, false);
        assert.ok(String(resCheck.error || '').includes('Checksum mismatch: got '));
      }

      // String tamper -> diagnostic mismatch in all 3 verifiers
      const tamperedStr = structuredClone(payload);
      tamperedStr.profileName += 'X';
      for (const resCheck of [
        verifySignedPayload(tamperedStr),
        popupApi.verifyPayload(tamperedStr),
        contentApi.verifyPayload(tamperedStr),
      ]) {
        assert.equal(resCheck.ok, false);
        assert.ok(String(resCheck.error || '').includes('Checksum mismatch: got '));
      }

      const draft = buildDraftItrJson(persona.state, res, persona.label);
      const integrity = validateDraftItrJsonIntegrity(draft, persona.state, res);
      assert.equal(
        integrity.ok,
        true,
        `Draft JSON integrity failed for ${persona.id}: ${JSON.stringify(integrity.checks.filter((c) => !c.ok))}`,
      );
    }

    // Verify PKWARE Local Header, Central Directory, and EOCD signatures in built ZIP
    const zipBytes = buildZipArchive(files);
    const dv = new DataView(zipBytes.buffer);
    assert.equal(dv.getUint32(0, true), 0x04034b50); // Local File Header
    assert.equal(dv.getUint32(zipBytes.length - 22, true), 0x06054b50); // EOCD
    assert.equal(dv.getUint16(zipBytes.length - 12, true), 5); // 5 entries
  });

  it('detectCurrentPage() and findReturnSummaryCards() handle live #/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary non-button DOM', async () => {
    const files = buildExtensionPackageFiles();
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);

    // Ensure contentScript.js never mutates location and persists queue state to chrome.storage.local
    assert.equal(contentJs.includes('persistQueueToChromeStorage'), true);
    assert.equal(contentJs.includes('hydrateQueueStateFromStorage'), true);
    assert.equal(/(window\.)?location\.(hash|href|pathname)\s*=/.test(contentJs), false);

    // Minimal DOM node helper supporting selector matching for tag, role, and class
    type FakeEl = {
      tagName: string;
      id: string;
      role: string;
      className: string;
      attrs: Record<string, string>;
      parentElement: FakeEl | null;
      children: FakeEl[];
      ownText: string;
      visible: boolean;
      clicks: number;
      scrolled: number;
      readonly innerText: string;
      readonly textContent: string;
      getAttribute(name: string): string | null;
      getBoundingClientRect(): { width: number; height: number };
      contains(other: FakeEl | null): boolean;
      matches(sel: string): boolean;
      closest(sel: string): FakeEl | null;
      querySelectorAll(sel: string): FakeEl[];
      querySelector(sel: string): FakeEl | null;
      appendChild(child: FakeEl): FakeEl;
      click(): void;
      scrollIntoView(): void;
    };

    const makeEl = (
      tag: string,
      opts: { id?: string; role?: string; className?: string; text?: string; visible?: boolean; attrs?: Record<string, string> } = {},
    ): FakeEl => {
      const el: FakeEl = {
        tagName: tag.toUpperCase(),
        id: opts.id || '',
        role: opts.role || '',
        className: opts.className || '',
        attrs: opts.attrs || {},
        parentElement: null,
        children: [],
        ownText: opts.text || '',
        visible: opts.visible !== false,
        clicks: 0,
        scrolled: 0,
        get innerText(): string {
          return this.children.length === 0
            ? this.ownText
            : [this.ownText, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' ');
        },
        get textContent(): string {
          return this.innerText;
        },
        getAttribute(name: string): string | null {
          if (name === 'id') return this.id || null;
          if (name === 'role') return this.role || null;
          if (name === 'class') return this.className || null;
          return this.attrs[name] ?? null;
        },
        getBoundingClientRect() {
          return this.visible ? { width: 120, height: 32 } : { width: 0, height: 0 };
        },
        contains(other: FakeEl | null): boolean {
          if (!other) return false;
          if (other === this) return true;
          return this.children.some((c) => c.contains(other));
        },
        matches(sel: string): boolean {
          const parts = sel.split(',').map((s) => s.trim()).filter(Boolean);
          return parts.some((p) => {
            if (p.startsWith('#')) return this.id === p.slice(1);
            if (p.startsWith('.')) return this.className.split(/\s+/).includes(p.slice(1));
            const attrMatch = p.match(/^\[([a-z-]+)="([^"]+)"\]$/i);
            if (attrMatch) return this.getAttribute(attrMatch[1]) === attrMatch[2];
            const attrPresent = p.match(/^\[([a-z-]+)\]$/i);
            if (attrPresent) return this.getAttribute(attrPresent[1]) !== null;
            return this.tagName === p.toUpperCase();
          });
        },
        closest(sel: string): FakeEl | null {
          let cur: FakeEl | null = this;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        querySelectorAll(sel: string): FakeEl[] {
          const out: FakeEl[] = [];
          const walk = (node: FakeEl) => {
            for (const child of node.children) {
              if (child.matches(sel)) out.push(child);
              walk(child);
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel: string): FakeEl | null {
          return this.querySelectorAll(sel)[0] || null;
        },
        appendChild(child: FakeEl): FakeEl {
          child.parentElement = this;
          this.children.push(child);
          return child;
        },
        click() {
          this.clicks += 1;
        },
        scrollIntoView() {
          this.scrolled += 1;
        },
      };
      return el;
    };

    const body = makeEl('body');
    const summaryRoot = makeEl('div', { className: 'summary-list' });
    body.appendChild(summaryRoot);
    const heading = makeEl('h1', { text: 'Return Summary' });
    summaryRoot.appendChild(heading);

    // Card 1: non-button nested div > span trigger with trailing ">"
    const cardBs = makeEl('div', { className: 'card-row' });
    cardBs.appendChild(makeEl('div', { text: 'PartA - Balance Sheet' }));
    const bsActionWrap = makeEl('div', { className: 'action-wrap' });
    const bsTrigger = makeEl('span', { text: 'Provide your confirmation >' });
    bsActionWrap.appendChild(bsTrigger);
    cardBs.appendChild(bsActionWrap);
    summaryRoot.appendChild(cardBs);

    // Card 2: non-button span with Material icon text "chevron_right"
    const cardHp = makeEl('div', { className: 'card-row' });
    cardHp.appendChild(makeEl('div', { text: 'Schedule HP' }));
    const hpActionWrap = makeEl('div', { className: 'action-wrap' });
    const hpTrigger = makeEl('span', { text: 'Modify if required chevron_right' });
    hpActionWrap.appendChild(hpTrigger);
    cardHp.appendChild(hpActionWrap);
    summaryRoot.appendChild(cardHp);

    // Card 3: clickable <a role="button"> wrapping span trigger
    const cardCg = makeEl('div', { className: 'card-row' });
    cardCg.appendChild(makeEl('div', { text: 'Schedule CG' }));
    const cgLink = makeEl('a', { role: 'button', className: 'card-link' });
    const cgTrigger = makeEl('span', { text: 'Provide your confirmation' });
    cgLink.appendChild(cgTrigger);
    cardCg.appendChild(cgLink);
    summaryRoot.appendChild(cardCg);

    // Card 4: Part A - P & L with "Modify if required"
    const cardPl = makeEl('div', { className: 'card-row' });
    cardPl.appendChild(makeEl('div', { text: 'Part A - P & L' }));
    const plTrigger = makeEl('div', { text: 'Modify if required ›' });
    cardPl.appendChild(plTrigger);
    summaryRoot.appendChild(cardPl);

    // Forbidden footer actions that must NEVER be returned
    const addMore = makeEl('div', { className: 'footer-row' });
    addMore.appendChild(makeEl('span', { text: 'Add more schedules' }));
    summaryRoot.appendChild(addMore);

    const proceed = makeEl('div', { className: 'footer-row' });
    proceed.appendChild(makeEl('button', { text: 'Proceed to verification' }));
    summaryRoot.appendChild(proceed);

    // Hidden card that must be ignored
    const hiddenCard = makeEl('div', { className: 'card-row', visible: false });
    hiddenCard.appendChild(makeEl('div', { text: 'Schedule 112A', visible: false }));
    hiddenCard.appendChild(makeEl('span', { text: 'Provide your confirmation', visible: false }));
    summaryRoot.appendChild(hiddenCard);

    const chromeStore: Record<string, unknown> = {};
    const sessionStore: Record<string, string> = {};
    const fakeWindow = {
      location: {
        href: 'https://eportal.incometax.gov.in/iec/foservices/#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary',
        hash: '#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary',
        pathname: '/iec/foservices/',
      },
      getComputedStyle: (el: FakeEl) => ({
        display: el.visible ? 'block' : 'none',
        visibility: el.visible ? 'visible' : 'hidden',
        opacity: el.visible ? '1' : '0',
      }),
    };
    const fakeDocument = {
      body,
      documentElement: body,
      querySelector: (sel: string) => body.querySelector(sel),
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    };
    const fakeChrome = {
      storage: {
        local: {
          set: async (obj: Record<string, unknown>) => Object.assign(chromeStore, obj),
          get: async (key: string) => ({ [key]: chromeStore[key] }),
        },
      },
    };
    const fakeSessionStorage = {
      getItem: (k: string) => sessionStore[k] ?? null,
      setItem: (k: string, v: string) => {
        sessionStore[k] = v;
      },
    };

    const sliceBetween = (src: string, startMarker: string, endMarker: string) => {
      const s = src.indexOf(startMarker);
      const e = src.indexOf(endMarker, s);
      assert.ok(s >= 0 && e > s, `Failed slicing contentScript.js from ${startMarker} to ${endMarker}`);
      return src.slice(s, e);
    };

    const runtimeCode = [
      'const QUEUE_KEY = "TAX_CALC_AUTOPILOT_QUEUE_V5";',
      'const EXCLUDED_HUD_IDS = ["taxcalc-autopilot-hud"];',
      'const CR_CHAR = String.fromCharCode(13);',
      'const LF_CHAR = String.fromCharCode(10);',
      'const TAB_CHAR = String.fromCharCode(9);',
      'const NBSP_CHAR = String.fromCharCode(160);',
      'let activePayload = null;',
      'function updateHud() {}',
      'function logEvent() {}',
      'function getUnifiedEntries() { return []; }',
      'function detectSubformRoute() { return null; }',
      sliceBetween(contentJs, 'const SCHEMA_REGISTRY =', '// Read-only calculated ITD portal fields'),
      sliceBetween(contentJs, 'const FORBIDDEN_BUTTON_TERMS =', 'const ACTIVE_EMPTY_ALLOWLIST ='),
      sliceBetween(contentJs, 'function normalizeText(value)', 'function stripNonNumericText(value)'),
      sliceBetween(contentJs, 'function defaultQueueState()', 'function canonicalJsonForChecksum(value)'),
      sliceBetween(contentJs, 'function isInExcludedChrome(el)', 'function getButtonLabel(el)'),
      sliceBetween(contentJs, 'const SHORT_SCHEDULE_TOKENS =', '// 2. Accordion Expander'),
      'return { detectCurrentPage, findReturnSummaryCards, normalizeActionText, isCardActiveInPayload, writeQueueState, hydrateQueueStateFromStorage, readQueueState };',
    ].join('\n');

    const api = new Function('window', 'document', 'chrome', 'sessionStorage', runtimeCode)(
      fakeWindow,
      fakeDocument,
      fakeChrome,
      fakeSessionStorage,
    ) as {
      detectCurrentPage: () => {
        isReturnSummary: boolean;
        isSubform: boolean;
        activeScheduleKey: string | null;
        summaryCardCount: number;
      };
      findReturnSummaryCards: () => Array<{
        el: FakeEl;
        clickTarget: FakeEl;
        title: string;
        cardKey: string;
        actionText: string;
        needsConfirmation: boolean;
      }>;
      normalizeActionText: (v: string) => string;
      writeQueueState: (next: Record<string, unknown>) => Record<string, unknown>;
      hydrateQueueStateFromStorage: () => Promise<Record<string, unknown>>;
      readQueueState: () => Record<string, unknown>;
    };

    assert.equal(api.normalizeActionText('Provide your confirmation >'), 'Provide your confirmation');
    assert.equal(api.normalizeActionText('Modify if required chevron_right'), 'Modify if required');
    assert.equal(api.normalizeActionText('Modify if required keyboard_arrow_right ›'), 'Modify if required');

    const page = api.detectCurrentPage();
    assert.equal(page.isReturnSummary, true);
    assert.equal(page.isSubform, false);
    assert.equal(page.activeScheduleKey, null);
    assert.equal(page.summaryCardCount, 4);

    // Heading-only fallback (no fo-schedules-summary in URL) still detects Return Summary & never falls back to ScheduleS
    fakeWindow.location.hash = '#/dashboard/other';
    fakeWindow.location.pathname = '/iec/foservices/';
    const headingPage = api.detectCurrentPage();
    assert.equal(headingPage.isReturnSummary, true);
    assert.equal(headingPage.isSubform, false);
    assert.equal(headingPage.activeScheduleKey, null);

    // Verify exact DOM order, deduplication of nested div>span, clickTarget, and needsConfirmation flags
    const cards = api.findReturnSummaryCards();
    assert.equal(cards.length, 4);
    assert.equal(cards[0].title, 'parta - balance sheet');
    assert.equal(cards[0].needsConfirmation, true);
    assert.equal(cards[0].clickTarget, bsTrigger);
    assert.equal(cards[1].title, 'schedule hp');
    assert.equal(cards[1].needsConfirmation, false);
    assert.equal(cards[1].clickTarget, hpTrigger);
    assert.equal(cards[2].title, 'schedule cg');
    assert.equal(cards[2].needsConfirmation, true);
    assert.equal(cards[2].clickTarget, cgLink); // closest clickable <a> inside card row
    assert.equal(cards[3].title, 'part a - p & l');
    assert.equal(cards[3].needsConfirmation, false);
    assert.equal(cards[3].clickTarget, plTrigger);

    // Verify queue state persists to chrome.storage.local and rehydrates cleanly
    api.writeQueueState({
      isRunning: true,
      attemptedCardKeys: [cards[0].cardKey],
      confirmedEmptySchedules: 2,
      verifiedCount: 7,
    });
    assert.deepEqual(chromeStore['TAX_CALC_AUTOPILOT_QUEUE_V5'], {
      isRunning: true,
      attemptedCardKeys: [cards[0].cardKey],
      confirmedEmptySchedules: 2,
      verifiedCount: 7,
      pendingSubformFill: null,
      pendingSubformStack: [],
      lastPayloadChecksum: null,
      visitedSchedules: [],
      savedVerifiedSchedules: [],
      blockedSchedules: [],
      fieldsMatchedCount: 0,
      fieldsWrittenCount: 0,
      fieldsReadbackVerifiedCount: 0,
      fieldsFailedCount: 0,
      childSubformsPending: [],
      childSubformsCompleted: [],
      completedChildFieldIds: [],
      verifiedChildRecords: [],
      healedErrorSignatures: [],
      priorityScheduleTokens: [],
      skippedSchedules: [],
      runOutcome: 'idle',
    });
    delete sessionStore['TAX_CALC_AUTOPILOT_QUEUE_V5'];
    const rehydrated = await api.hydrateQueueStateFromStorage();
    assert.equal(rehydrated.isRunning, true);
    assert.deepEqual(rehydrated.attemptedCardKeys, [cards[0].cardKey]);
    assert.equal(rehydrated.confirmedEmptySchedules, 2);
    assert.equal(rehydrated.verifiedCount, 7);
  });

  it('dynamically routes, guards collisions, fill-first writes optional schedules (ScheduleAL / Schedule80G), and resets on checksum change', async () => {
    const files = buildExtensionPackageFiles();
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);

    // Static checks: registry embedded + strict gate score + separated lifecycle trace events
    assert.equal(contentJs.includes('SCHEMA_REGISTRY'), true);
    assert.equal(contentJs.includes('READONLY_PATHS_BY_FORM'), true);
    assert.equal(contentJs.includes('field_matched'), true);
    assert.equal(contentJs.includes('field_written'), true);
    assert.equal(contentJs.includes('field_readback_verified'), true);
    assert.equal(contentJs.includes('schedule_save_started'), true);
    assert.equal(contentJs.includes('schedule_save_confirmed'), true);
    assert.equal(contentJs.includes('schedule_verification_failed'), true);
    assert.equal(contentJs.includes('schedule_dom_snapshot'), true);
    assert.equal(contentJs.includes('field_verified'), false);
    assert.equal(contentJs.includes('field_unmatched'), true);
    assert.equal(contentJs.includes('pendingSubformFill'), true);
    assert.equal(contentJs.includes('queue_reset_checksum_changed'), true);

    const sliceBetween = (src: string, startMarker: string, endMarker: string) => {
      const s = src.indexOf(startMarker);
      const e = src.indexOf(endMarker, s);
      assert.ok(s >= 0 && e > s, `Failed slicing contentScript.js from ${startMarker} to ${endMarker}`);
      return src.slice(s, e);
    };

    const basePersona = DEMO_PERSONAS[0];
    const baseResult = calculateTaxes(basePersona.state);
    const basePayload = buildSignedAutofillPayload(basePersona.state, baseResult, basePersona.label);

    // Inject optional schedules outside the default test profile: ScheduleAL & Schedule80G
    const syntheticUnsigned = structuredClone(basePayload) as unknown as Record<string, unknown>;
    delete syntheticUnsigned.checksum;
    const syntheticEntries = [
      ...((syntheticUnsigned.entries as Array<Record<string, unknown>>) || []),
      {
        schedule: 'ScheduleAL',
        scheduleKey: 'ScheduleAL',
        fieldId: 'ScheduleAL.MovableAsset.DepositsInBank',
        label: 'Deposits in Bank',
        value: 450000,
        fieldType: 'currency',
        sectionHint: 'ScheduleAL',
      },
      {
        schedule: 'ScheduleAL',
        scheduleKey: 'ScheduleAL',
        fieldId: 'ScheduleAL.TotalAssets',
        label: 'Total Assets',
        value: 999999,
        fieldType: 'currency',
        sectionHint: 'ScheduleAL',
      },
      {
        schedule: 'Schedule80G',
        scheduleKey: 'Schedule80G',
        fieldId: 'Schedule80G.Don100Percent.TotalEligibleDonations',
        label: 'Eligible Donation 80G',
        value: 25000,
        fieldType: 'currency',
        sectionHint: 'Schedule80G',
      },
    ];
    syntheticUnsigned.entries = syntheticEntries;
    const syntheticPayload = {
      ...syntheticUnsigned,
      checksum: computePayloadChecksum(syntheticUnsigned as never),
    };
    assert.equal(verifySignedPayload(syntheticPayload).ok, true);

    type DynEl = {
      tagName: string;
      id: string;
      name: string;
      type: string;
      value: string;
      readOnly: boolean;
      disabled: boolean;
      role: string;
      className: string;
      attrs: Record<string, string>;
      parentElement: DynEl | null;
      children: DynEl[];
      ownText: string;
      style: Record<string, string>;
      readonly innerText: string;
      readonly textContent: string;
      getAttribute(n: string): string | null;
      getBoundingClientRect(): { width: number; height: number };
      contains(o: DynEl | null): boolean;
      matches(sel: string): boolean;
      closest(sel: string): DynEl | null;
      querySelectorAll(sel: string): DynEl[];
      querySelector(sel: string): DynEl | null;
      appendChild(c: DynEl): DynEl;
      focus(): void;
      blur(): void;
      dispatchEvent(): boolean;
      click(): void;
      scrollIntoView(): void;
    };

    const makeEl = (
      tag: string,
      opts: {
        id?: string;
        name?: string;
        type?: string;
        value?: string;
        readOnly?: boolean;
        disabled?: boolean;
        role?: string;
        className?: string;
        text?: string;
        attrs?: Record<string, string>;
      } = {},
    ): DynEl => {
      const el: DynEl = {
        tagName: tag.toUpperCase(),
        id: opts.id || '',
        name: opts.name || '',
        type: opts.type || 'text',
        value: opts.value || '',
        readOnly: Boolean(opts.readOnly),
        disabled: Boolean(opts.disabled),
        role: opts.role || '',
        className: opts.className || '',
        attrs: opts.attrs || {},
        parentElement: null,
        children: [],
        ownText: opts.text || '',
        style: {},
        get innerText(): string {
          return this.children.length === 0
            ? this.ownText
            : [this.ownText, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' ');
        },
        get textContent(): string {
          return this.innerText;
        },
        getAttribute(n: string) {
          if (n === 'id') return this.id || null;
          if (n === 'name') return this.name || null;
          if (n === 'role') return this.role || null;
          if (n === 'class') return this.className || null;
          return this.attrs[n] ?? null;
        },
        getBoundingClientRect: () => ({ width: 140, height: 32 }),
        contains(o) {
          if (!o) return false;
          return o === this || this.children.some((c) => c.contains(o));
        },
        matches(sel) {
          return sel.split(',').map((s) => s.trim()).filter(Boolean).some((p) => {
            if (p.startsWith('#')) return this.id === p.slice(1);
            if (p.startsWith('.')) return this.className.split(/\s+/).includes(p.slice(1));
            const am = p.match(/^\[([a-z-]+)="([^"]+)"\]$/i);
            if (am) return this.getAttribute(am[1]) === am[2];
            const aeq = p.match(/^\[([a-z-]+)\*="([^"]+)"\]$/i);
            if (aeq) return String(this.getAttribute(aeq[1]) || '').includes(aeq[2]);
            const ap = p.match(/^\[([a-z-]+)\]$/i);
            if (ap) return this.getAttribute(ap[1]) !== null;
            return this.tagName === p.toUpperCase();
          });
        },
        closest(sel) {
          let cur: DynEl | null = this;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        querySelectorAll(sel) {
          const out: DynEl[] = [];
          const walk = (n: DynEl) => {
            for (const c of n.children) {
              if (c.matches(sel)) out.push(c);
              walk(c);
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel) {
          return this.querySelectorAll(sel)[0] || null;
        },
        appendChild(c) {
          c.parentElement = this;
          this.children.push(c);
          return c;
        },
        focus() {},
        blur() {},
        dispatchEvent: () => true,
        click() {},
        scrollIntoView() {},
      };
      return el;
    };

    const body = makeEl('body');
    const summaryWrap = makeEl('fo-schedules-summary');
    body.appendChild(summaryWrap);

    // Optional ScheduleAL card reading "Modify if required" (no "Provide your confirmation")
    const alCard = makeEl('div', { className: 'card-row' });
    alCard.appendChild(makeEl('span', { className: 'schedule-badge', text: 'AL' }));
    alCard.appendChild(makeEl('div', { text: 'Assets and Liabilities' }));
    alCard.appendChild(makeEl('span', { text: 'Modify if required >' }));
    summaryWrap.appendChild(alCard);

    // Collision decoy card: "Fast Equity" with "Modify if required" MUST NOT match "fa" or "if"!
    const decoyCard = makeEl('div', { className: 'card-row' });
    decoyCard.appendChild(makeEl('div', { text: 'Fast Equity Note' }));
    decoyCard.appendChild(makeEl('span', { text: 'Modify if required' }));
    summaryWrap.appendChild(decoyCard);

    // Dedicated Schedule 80G card + parent VI-A card
    const gCard = makeEl('div', { className: 'card-row' });
    gCard.appendChild(makeEl('div', { text: 'Schedule 80G' }));
    gCard.appendChild(makeEl('span', { text: 'Modify if required' }));
    summaryWrap.appendChild(gCard);

    const viaCard = makeEl('div', { className: 'card-row' });
    viaCard.appendChild(makeEl('div', { text: 'Chapter VI-A' }));
    viaCard.appendChild(makeEl('span', { text: 'Modify if required' }));
    summaryWrap.appendChild(viaCard);

    const chromeStore: Record<string, unknown> = {};
    const sessionStore: Record<string, string> = {};
    const traceEvents: Array<{ event: string; detail: Record<string, unknown> | null }> = [];

    const fakeWindow = {
      location: {
        href: 'https://eportal.incometax.gov.in/iec/foservices/#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary',
        hash: '#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary',
        pathname: '/iec/foservices/',
      },
      HTMLInputElement: { prototype: {} },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    };
    const fakeDocument = {
      body,
      documentElement: body,
      querySelector: (sel: string) => body.querySelector(sel),
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    };
    const fakeChrome = {
      storage: {
        local: {
          set: async (obj: Record<string, unknown>) => Object.assign(chromeStore, obj),
          get: async (key: string) => ({ [key]: chromeStore[key] }),
        },
      },
    };
    const fakeSessionStorage = {
      getItem: (k: string) => sessionStore[k] ?? null,
      setItem: (k: string, v: string) => {
        sessionStore[k] = v;
      },
    };

    const runtimeCode = [
      'const QUEUE_KEY = "TAX_CALC_AUTOPILOT_QUEUE_V5";',
      'const EXCLUDED_HUD_IDS = ["taxcalc-autopilot-hud"];',
      'const CR_CHAR = String.fromCharCode(13);',
      'const NBSP_CHAR = String.fromCharCode(160);',
      'let activePayload = injectedPayload;',
      'let lastUndoSnapshot = [];',
      'let currentStatusText = "";',
      'function updateHud() {}',
      'function logEvent(evt, detail) { traceEvents.push({ event: evt, detail: detail || null }); }',
      'function sleep() { return Promise.resolve(); }',
      'function detectSubformRoute() { return null; }',
      'function isSessionEnded() { return false; }',
      'function ensurePayloadLoaded() { return Promise.resolve(activePayload); }',
      'async function expandAllAccordions() { return 0; }',
      'function nearestSectionText() { return ""; }',
      sliceBetween(contentJs, 'const SCHEMA_REGISTRY =', 'const FORBIDDEN_BUTTON_TERMS ='),
      sliceBetween(contentJs, 'const FORBIDDEN_BUTTON_TERMS =', 'const ACTIVE_EMPTY_ALLOWLIST ='),
      sliceBetween(contentJs, 'const NESTED_ONE_ROW_ADD_GATES =', 'const CR_CHAR ='),
      sliceBetween(contentJs, 'function normalizeText(value)', 'function sleep(ms)'),
      sliceBetween(contentJs, 'function redactValueForLog(value)', 'function loadTrace()'),
      sliceBetween(contentJs, 'function defaultQueueState()', 'function canonicalJsonForChecksum(value)'),
      sliceBetween(contentJs, 'function isInExcludedChrome(el)', 'function isPortalWebsiteHost()'),
      sliceBetween(contentJs, 'const SHORT_SCHEDULE_TOKENS =', '// 2. Accordion Expander'),
      sliceBetween(contentJs, 'function isRowZeroMountedForGate(', 'function snapshotVisibleInputs()'),
      sliceBetween(contentJs, 'function isPopulatedEntry(', 'function isActiveEmptyScheduleKey('),
      'return { toCanonicalScheduleToken, buildDynamicScheduleMap, resolveCardScheduleToken, detectCurrentPage, findReturnSummaryCards, filterEntriesForSchedule, getUnifiedEntries, fillActivePage, readQueueState, writeQueueState, resetQueueForNewRun, syncQueueChecksumIfChanged, isCardActiveInPayload };',
    ].join('\n');

    const api = new Function(
      'window',
      'document',
      'chrome',
      'sessionStorage',
      'injectedPayload',
      'traceEvents',
      'Event',
      runtimeCode,
    )(fakeWindow, fakeDocument, fakeChrome, fakeSessionStorage, syntheticPayload, traceEvents, class { constructor(_t: string) {} }) as {
      toCanonicalScheduleToken: (s: string) => string;
      buildDynamicScheduleMap: (p: unknown) => { activeTokens: Record<string, boolean>; routeToKey: Record<string, string> };
      resolveCardScheduleToken: (badge: string, title: string, map: unknown) => string;
      detectCurrentPage: () => { isReturnSummary: boolean; activeScheduleKey: string | null };
      findReturnSummaryCards: () => Array<{ title: string; badgeCode: string; scheduleToken: string; needsConfirmation: boolean }>;
      filterEntriesForSchedule: (entries: Array<Record<string, unknown>>, key: string) => Array<Record<string, unknown>>;
      getUnifiedEntries: (p: unknown) => Array<Record<string, unknown>>;
      fillActivePage: (dryRun: boolean, p: unknown) => Promise<{ wroteCount: number; matchedCount: number; queueState: { verifiedCount: number } }>;
      readQueueState: () => { isRunning: boolean; attemptedCardKeys: string[]; confirmedEmptySchedules: number; verifiedCount: number; pendingSubformFill: unknown; lastPayloadChecksum: string | null };
      writeQueueState: (next: Record<string, unknown>) => unknown;
      syncQueueChecksumIfChanged: (checksum: string) => void;
      isCardActiveInPayload: (card: unknown, p: unknown) => boolean;
    };

    // 1. Canonical token normalization across ALL schedule forms
    assert.equal(api.toCanonicalScheduleToken('Schedule80D'), '80d');
    assert.equal(api.toCanonicalScheduleToken('Schedule80G'), '80g');
    assert.equal(api.toCanonicalScheduleToken('ScheduleAL'), 'al');
    assert.equal(api.toCanonicalScheduleToken('ScheduleFA'), 'fa');
    assert.equal(api.toCanonicalScheduleToken('ScheduleIF'), 'if');
    assert.equal(api.toCanonicalScheduleToken('Schedule5A'), '5a');
    assert.equal(api.toCanonicalScheduleToken('ITR3ScheduleBP'), 'bp');
    assert.equal(api.toCanonicalScheduleToken('PARTA_PL'), 'partapl');
    assert.equal(api.toCanonicalScheduleToken('ScheduleCGFor23'), 'cg');
    assert.equal(api.toCanonicalScheduleToken('ScheduleTDS1'), 'taxpaid');
    assert.equal(api.toCanonicalScheduleToken('ScheduleTCS'), 'taxpaid');
    assert.equal(api.toCanonicalScheduleToken('ScheduleIT'), 'taxpaid');

    // 2. Collision safety + dynamic Chapter VI-A parent/child linking
    const dynMap = api.buildDynamicScheduleMap(syntheticPayload);
    assert.equal(dynMap.activeTokens['al'], true);
    assert.equal(dynMap.activeTokens['80g'], true);
    assert.equal(dynMap.activeTokens['via'], true);
    assert.equal(api.resolveCardScheduleToken('', 'Fast Equity Note Modify if required', dynMap), '');
    assert.equal(api.resolveCardScheduleToken('AL', 'Assets and Liabilities', dynMap), 'al');
    assert.equal(api.resolveCardScheduleToken('', 'Schedule IF', dynMap), 'if');

    const summaryCards = api.findReturnSummaryCards();
    assert.equal(summaryCards[0].scheduleToken, 'al');
    assert.equal(api.isCardActiveInPayload(summaryCards[0], syntheticPayload), true);
    assert.equal(summaryCards[1].scheduleToken, ''); // decoy "Fast Equity Note" never matches fa/if
    assert.equal(api.isCardActiveInPayload(summaryCards[1], syntheticPayload), false);
    assert.equal(summaryCards[2].scheduleToken, '80g');
    assert.equal(api.isCardActiveInPayload(summaryCards[2], syntheticPayload), true);
    assert.equal(summaryCards[3].scheduleToken, 'via');
    assert.equal(api.isCardActiveInPayload(summaryCards[3], syntheticPayload), true);

    const viaEntries = api.filterEntriesForSchedule(api.getUnifiedEntries(syntheticPayload), 'ScheduleVIA');
    assert.ok(viaEntries.some((e) => e.fieldId === 'Schedule80G.Don100Percent.TotalEligibleDonations'));

    // 3. Dynamic hash route resolution (known optional schedule + unknown future schedule, never blindly ScheduleS)
    body.children = [];
    fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/schedule-custom-new';
    assert.equal(api.detectCurrentPage().activeScheduleKey, 'schedule-custom-new');

    fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/scheduleal';
    assert.equal(api.detectCurrentPage().activeScheduleKey, 'ScheduleAL');

    // 4. Fill-first execution on ScheduleAL: writes editable field, SKIPS readonly TotalAssets, increments verifiedCount, logs trace
    const editableDeposit = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank', name: 'ScheduleAL.MovableAsset.DepositsInBank' });
    const readonlyTotal = makeEl('input', { id: 'ScheduleAL.TotalAssets', name: 'ScheduleAL.TotalAssets', value: '0' });
    body.appendChild(editableDeposit);
    body.appendChild(readonlyTotal);

    const fillRes = await api.fillActivePage(false, syntheticPayload);
    assert.equal(editableDeposit.value, '450000');
    assert.equal(readonlyTotal.value, '0'); // readonly formula key MUST NEVER be overwritten
    assert.equal(fillRes.wroteCount, 1);
    assert.equal(api.readQueueState().verifiedCount, 1);
    assert.ok(traceEvents.some((t) => t.event === 'schedule_dom_snapshot' && t.detail?.scheduleKey === 'ScheduleAL'));
    assert.ok(traceEvents.some((t) => t.event === 'field_matched' && t.detail?.fieldId === 'ScheduleAL.MovableAsset.DepositsInBank'));
    assert.ok(traceEvents.some((t) => t.event === 'field_written' && t.detail?.fieldId === 'ScheduleAL.MovableAsset.DepositsInBank'));
    assert.ok(traceEvents.some((t) => t.event === 'field_readback_verified' && t.detail?.fieldId === 'ScheduleAL.MovableAsset.DepositsInBank'));
    assert.ok(traceEvents.some((t) => t.event === 'field_unmatched' && t.detail?.fieldId === 'ScheduleAL.TotalAssets' && t.detail?.rejectionReason === 'rejected_formula'));
    // Redaction check: raw amount "450000" must never appear in trace events
    assert.equal(JSON.stringify(traceEvents).includes('450000'), false);

    // 5. Checksum-change reset guardrail clears stale queue counters
    api.writeQueueState({
      isRunning: true,
      attemptedCardKeys: ['scheduleal'],
      confirmedEmptySchedules: 3,
      verifiedCount: 5,
      pendingSubformFill: { parentScheduleKey: 'ScheduleAL' },
      lastPayloadChecksum: 'aaaaaaaaaaaaaaaa',
    });
    api.syncQueueChecksumIfChanged('bbbbbbbbbbbbbbbb');
    const resetState = api.readQueueState();
    assert.equal(resetState.isRunning, false);
    assert.deepEqual(resetState.attemptedCardKeys, []);
    assert.equal(resetState.confirmedEmptySchedules, 0);
    assert.equal(resetState.verifiedCount, 0);
    assert.equal(resetState.pendingSubformFill, null);
    assert.equal(resetState.lastPayloadChecksum, 'bbbbbbbbbbbbbbbb');
  });

  it('prevents false-success saves, enforces strict unambiguous matching, redacts live DOM snapshots, verifies readback & post-save, preserves empty-schedule confirm, and resumes parent after child subform', async () => {
    const files = buildExtensionPackageFiles();
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);

    const sliceBetween = (src: string, startMarker: string, endMarker: string) => {
      const s = src.indexOf(startMarker);
      const e = src.indexOf(endMarker, s);
      assert.ok(s >= 0 && e > s, `Failed slicing contentScript.js from ${startMarker} to ${endMarker}`);
      return src.slice(s, e);
    };

    type TestEl = {
      tagName: string;
      id: string;
      name: string;
      type: string;
      value: string;
      readOnly: boolean;
      disabled: boolean;
      role: string;
      className: string;
      placeholder: string;
      attrs: Record<string, string>;
      parentElement: TestEl | null;
      children: TestEl[];
      ownText: string;
      style: Record<string, string>;
      isConnected: boolean;
      clicks: number;
      onClick?: () => void;
      readonly innerText: string;
      readonly textContent: string;
      getAttribute(n: string): string | null;
      getBoundingClientRect(): { width: number; height: number };
      contains(o: TestEl | null): boolean;
      matches(sel: string): boolean;
      closest(sel: string): TestEl | null;
      querySelectorAll(sel: string): TestEl[];
      querySelector(sel: string): TestEl | null;
      appendChild(c: TestEl): TestEl;
      focus(): void;
      blur(): void;
      dispatchEvent(): boolean;
      click(): void;
      scrollIntoView(): void;
    };

    const makeEl = (
      tag: string,
      opts: {
        id?: string;
        name?: string;
        type?: string;
        value?: string;
        readOnly?: boolean;
        disabled?: boolean;
        role?: string;
        className?: string;
        placeholder?: string;
        text?: string;
        attrs?: Record<string, string>;
        onClick?: () => void;
      } = {},
    ): TestEl => {
      const attrs: Record<string, string> = { ...(opts.attrs || {}) };
      if (opts.placeholder) attrs.placeholder = opts.placeholder;
      if (opts.name) attrs.name = opts.name;
      const el: TestEl = {
        tagName: tag.toUpperCase(),
        id: opts.id || '',
        name: opts.name || '',
        type: opts.type || (tag.toLowerCase() === 'input' ? 'text' : ''),
        value: opts.value || '',
        readOnly: Boolean(opts.readOnly),
        disabled: Boolean(opts.disabled),
        role: opts.role || '',
        className: opts.className || '',
        placeholder: opts.placeholder || '',
        attrs,
        parentElement: null,
        children: [],
        ownText: opts.text || '',
        style: {},
        isConnected: true,
        clicks: 0,
        onClick: opts.onClick,
        get innerText(): string {
          return this.children.length === 0
            ? this.ownText
            : [this.ownText, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' ');
        },
        get textContent(): string {
          return this.innerText;
        },
        getAttribute(n: string) {
          if (n === 'id') return this.id || null;
          if (n === 'name') return this.name || null;
          if (n === 'role') return this.role || null;
          if (n === 'class') return this.className || null;
          if (n === 'type') return this.type || null;
          if (n === 'placeholder') return this.placeholder || null;
          return this.attrs[n] ?? null;
        },
        getBoundingClientRect: () => ({ width: 140, height: 32 }),
        contains(o) {
          if (!o) return false;
          return o === this || this.children.some((c) => c.contains(o));
        },
        matches(sel) {
          return sel.split(',').map((s) => s.trim()).filter(Boolean).some((p) => {
            if (p.startsWith('#')) return this.id === p.slice(1);
            if (p.startsWith('.')) return this.className.split(/\s+/).includes(p.slice(1));
            const tagAttr = p.match(/^([a-z0-9-]+)\[([a-z-]+)="([^"]+)"\]$/i);
            if (tagAttr) return this.tagName === tagAttr[1].toUpperCase() && this.getAttribute(tagAttr[2]) === tagAttr[3];
            const am = p.match(/^\[([a-z-]+)="([^"]+)"\]$/i);
            if (am) return this.getAttribute(am[1]) === am[2];
            const aeq = p.match(/^\[([a-z-]+)\*="([^"]+)"\]$/i);
            if (aeq) return String(this.getAttribute(aeq[1]) || '').includes(aeq[2]);
            const aend = p.match(/^\[([a-z-]+)\$="([^"]+)"\]$/i);
            if (aend) return String(this.getAttribute(aend[1]) || '').endsWith(aend[2]);
            const ap = p.match(/^\[([a-z-]+)\]$/i);
            if (ap) return this.getAttribute(ap[1]) !== null;
            return this.tagName === p.toUpperCase();
          });
        },
        closest(sel) {
          let cur: TestEl | null = this;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        querySelectorAll(sel) {
          const out: TestEl[] = [];
          const walk = (n: TestEl) => {
            for (const c of n.children) {
              if (c.matches(sel)) out.push(c);
              walk(c);
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel) {
          return this.querySelectorAll(sel)[0] || null;
        },
        appendChild(c) {
          c.parentElement = this;
          this.children.push(c);
          return c;
        },
        focus() {},
        blur() {},
        dispatchEvent: () => true,
        click() {
          this.clicks += 1;
          if (this.onClick) this.onClick();
        },
        scrollIntoView() {},
      };
      return el;
    };

    const createHarness = (payload: Record<string, unknown>, initialHash: string) => {
      const body = makeEl('body');
      const chromeStore: Record<string, unknown> = {};
      const sessionStore: Record<string, string> = {};
      const traceEvents: Array<{ event: string; detail: Record<string, unknown> | null }> = [];
      let executionTraceRef: Array<{ event: string; detail: Record<string, unknown> | null }> = traceEvents;

      const fakeWindow = {
        location: {
          href: 'https://eportal.incometax.gov.in/iec/foservices/' + initialHash,
          hash: initialHash,
          pathname: '/iec/foservices/',
        },
        HTMLInputElement: { prototype: {} },
        HTMLTextAreaElement: { prototype: {} },
        getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
      };
      const fakeDocument = {
        body,
        documentElement: body,
        getElementById: (id: string) => body.querySelector('#' + id),
        querySelector: (sel: string) => body.querySelector(sel),
        querySelectorAll: (sel: string) => body.querySelectorAll(sel),
      };
      const fakeChrome = {
        storage: {
          local: {
            set: async (obj: Record<string, unknown>) => Object.assign(chromeStore, obj),
            get: async (key: string) => ({ [key]: chromeStore[key] }),
          },
        },
      };
      const fakeSessionStorage = {
        getItem: (k: string) => sessionStore[k] ?? null,
        setItem: (k: string, v: string) => {
          sessionStore[k] = v;
        },
      };

      const runtimeCode = [
        'const ENGINE_VERSION = "' + EXTENSION_VERSION + '";',
        'const QUEUE_KEY = "TAX_CALC_AUTOPILOT_QUEUE_V5";',
        'const EXCLUDED_HUD_IDS = ["taxcalc-autopilot-hud"];',
        'const CR_CHAR = String.fromCharCode(13);',
        'const NBSP_CHAR = String.fromCharCode(160);',
        'let activePayload = injectedPayload;',
        'let executionTrace = traceEvents;',
        'let lastUndoSnapshot = [];',
        'let stepInFlight = false;',
        'let currentStatusText = "";',
        'function updateHud() {}',
        'function scheduleAutoResume() {}',
        'function logEvent(evt, detail) { executionTrace.push({ event: evt, detail: detail || null }); }',
        'function sleep() { return Promise.resolve(); }',
        'function waitForDomMutation() { return Promise.resolve(true); }',
        'function isSessionEnded() { return false; }',
        'function ensurePayloadLoaded() { return Promise.resolve(activePayload); }',
        'async function expandAllAccordions() { return 0; }',
        sliceBetween(contentJs, 'const SCHEMA_REGISTRY =', 'const FORBIDDEN_BUTTON_TERMS ='),
        sliceBetween(contentJs, 'const FORBIDDEN_BUTTON_TERMS =', 'const NESTED_ONE_ROW_ADD_GATES ='),
        sliceBetween(contentJs, 'const NESTED_ONE_ROW_ADD_GATES =', 'const CR_CHAR ='),
        sliceBetween(contentJs, 'function normalizeText(value)', 'function sleep(ms)'),
        sliceBetween(contentJs, 'function redactValueForLog(value)', 'function loadTrace()'),
        sliceBetween(contentJs, 'function defaultQueueState()', 'function canonicalJsonForChecksum(value)'),
        sliceBetween(contentJs, 'function isInExcludedChrome(el)', 'function isPortalWebsiteHost()'),
        sliceBetween(contentJs, 'function getChildSaveTokenFromMarker(marker)', '// Dynamic schedule tokens'),
        sliceBetween(contentJs, 'const SHORT_SCHEDULE_TOKENS =', '// 2. Accordion Expander'),
        sliceBetween(contentJs, 'function nearestSectionText(', '// 3. Section-Targeted Gate Clicker'),
        sliceBetween(contentJs, 'async function clickGateAndWait(', 'function triggerDownloadLog()'),
        sliceBetween(contentJs, 'function isPopulatedEntry(', 'function undoLastWrites()'),
        'return { runAutoPilotStep, fillActivePage, resolveStrictControlForEntry, verifyReadbackValue, captureLiveScheduleDomSnapshot, buildDiagnosticReportJson, readQueueState, writeQueueState, resetQueueForNewRun, detectSubformRoute, findSaveButtonResolution, areScheduleTokensCompatible, verifyPersistedRecordsInDom };',
      ].join('\n');

      const api = new Function(
        'window',
        'document',
        'chrome',
        'sessionStorage',
        'injectedPayload',
        'traceEvents',
        'Event',
        runtimeCode,
      )(fakeWindow, fakeDocument, fakeChrome, fakeSessionStorage, payload, executionTraceRef, class { constructor(_t: string) {} }) as {
        runAutoPilotStep: (p?: unknown) => Promise<Record<string, unknown>>;
        fillActivePage: (dryRun: boolean, p?: unknown) => Promise<Record<string, unknown>>;
        resolveStrictControlForEntry: (e: Record<string, unknown>, used: unknown[]) => Record<string, unknown>;
        verifyReadbackValue: (a: string, b: string, t: string) => { ok: boolean; reason: string | null; recalculated?: boolean };
        captureLiveScheduleDomSnapshot: (k: string) => { snapshot: { controlCount: number; controls: Array<Record<string, unknown>> } };
        buildDiagnosticReportJson: () => string;
        readQueueState: () => Record<string, unknown>;
        writeQueueState: (next: Record<string, unknown>) => Record<string, unknown>;
        resetQueueForNewRun: (checksum: string | null, running: boolean) => Record<string, unknown>;
        detectSubformRoute: () => string | null;
        findSaveButtonResolution: (k: string) => { btn: unknown; reason: string | null; matchCount: number; candidateIds: string[] };
        areScheduleTokensCompatible: (a: string, b: string) => boolean;
        verifyPersistedRecordsInDom: (records: Array<Record<string, unknown>>) => {
          ok: boolean;
          verifiedCount: number;
          failedCount: number;
          missingCount: number;
          recalculatedCount: number;
          ambiguousCount: number;
          failures: Array<Record<string, unknown>>;
        };
      };

      return { body, fakeWindow, traceEvents, api };
    };

    const makeSignedPayload = (itrForm: string, entries: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) => {
      const unsigned: Record<string, unknown> = {
        magic: BRIDGE_MAGIC,
        bridgeVersion: BRIDGE_MAGIC,
        version: 1,
        profileName: 'Test Profile',
        itrForm,
        formCode: itrForm,
        regime: 'new',
        entries,
        scheduleDirectives: [],
        ...extra,
      };
      return { ...unsigned, checksum: computePayloadChecksum(unsigned as never) };
    };

    // 1. Populated schedule with ZERO matched fields MUST NOT be saved.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'PARTA_PL', fieldId: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA', label: '44ADA Gross Receipts (Bank / Digital)', value: 2400000, fieldType: 'currency', sectionHint: 'PARTA_PL' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/parta_pl');
      const unrelatedInput = makeEl('input', { id: 'unrelated_box', name: 'unrelated_box', placeholder: 'Enter note' });
      const disabledBtnInput = makeEl('input', { id: 'PARTA_PL.SomeDisabled', disabled: true, attrs: { 'aria-label': 'Some Disabled Field' } });
      const saveBtn = makeEl('button', { id: 'PARTA_PL_save', text: 'Save' });
      h.body.appendChild(unrelatedInput);
      h.body.appendChild(disabledBtnInput);
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(saveBtn.clicks, 0); // Save MUST NOT be clicked!
      const q = h.api.readQueueState();
      assert.equal(q.isRunning, false);
      assert.equal(q.runOutcome, 'incomplete_blocked');
      assert.equal((q.blockedSchedules as unknown[]).length, 1);
      assert.equal((q.savedVerifiedSchedules as unknown[]).length, 0);
      // Live DOM snapshot captured disabled & visible controls with NO raw values
      const snap = h.traceEvents.find((t) => t.event === 'schedule_dom_snapshot');
      assert.ok(snap);
      const controls = snap!.detail!.controls as Array<Record<string, unknown>>;
      assert.ok(controls.some((c) => c.id === 'PARTA_PL.SomeDisabled' && c.disabled === true));
      assert.ok(controls.every((c) => !('value' in c)));
      assert.ok(h.traceEvents.some((t) => t.event === 'schedule_verification_failed' && t.detail?.stage === 'pre_save_zero_writes'));
    }

    // 2. Partially matched populated schedule MUST NOT be saved or reported successful.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'PARTA_PL', fieldId: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA', label: '44ADA Gross Receipts (Bank / Digital)', value: 2400000, fieldType: 'currency' },
        { scheduleKey: 'PARTA_PL', fieldId: 'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA', label: '44ADA Presumptive Income', value: 1200000, fieldType: 'currency' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/parta_pl');
      h.body.appendChild(makeEl('input', { id: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA' }));
      const saveBtn = makeEl('button', { id: 'PARTA_PL_save', text: 'Save' });
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(saveBtn.clicks, 0);
      const q = h.api.readQueueState();
      assert.equal(q.fieldsWrittenCount, 1);
      assert.equal(q.fieldsReadbackVerifiedCount, 1);
      assert.equal((q.savedVerifiedSchedules as unknown[]).length, 0);
      assert.equal((q.blockedSchedules as unknown[]).length, 1);
    }

    // 3. Correctly matched and written field passes distinct lifecycle + readback verification (formatted & negative) and redacts amounts.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'ITR3ScheduleBP', fieldId: 'ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C', label: 'BP F&O Net P&L', value: -225000, fieldType: 'currency' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/itr3schedulebp');
      const inp = makeEl('input', { id: 'ITR3ScheduleBP.BusinessIncOthThanSpec.NetPLFromBusOthThanSpec7A7B7C' });
      const saveBtn = makeEl('button', { id: 'ITR3ScheduleBP_save', text: 'Save' });
      h.body.appendChild(inp);
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, true);
      assert.equal(res.savedAndVerified, true);
      assert.equal(saveBtn.clicks, 1);
      assert.equal(inp.value, '-225000');
      assert.equal(h.api.verifyReadbackValue('-225000', '₹ -2,25,000.00', 'currency').ok, true);
      assert.equal(h.api.verifyReadbackValue('15-Mar-2026', '2026-03-15', 'date').ok, true);
      const events = h.traceEvents.map((t) => t.event);
      assert.ok(events.includes('schedule_dom_snapshot'));
      assert.ok(events.includes('field_matched'));
      assert.ok(events.includes('field_written'));
      assert.ok(events.includes('field_readback_verified'));
      assert.ok(events.includes('schedule_save_started'));
      assert.ok(events.includes('schedule_save_confirmed'));
      // Raw sensitive amount must NEVER appear in the exported diagnostic report
      const report = h.api.buildDiagnosticReportJson();
      assert.equal(report.includes('225000'), false);
    }

    // 4. Ambiguous DOM match, type mismatch (date vs amount, ISIN vs number), cross-schedule mismatch, and double-assignment are rejected.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'Schedule112A', fieldId: 'Schedule112A.Schedule112ADtls.0.ISINCode', label: 'ISIN Code', value: 'INE002A01018', fieldType: 'text' },
        { scheduleKey: 'ScheduleVDA', fieldId: 'ScheduleVDA.ScheduleVDADtls.0.DateOfTransfer', label: 'Date of Transfer', value: '15-Mar-2026', fieldType: 'date' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedule112a');
      // Two identical label inputs WITH valid schedule context -> MUST reject as ambiguous
      const schedContainer = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleAL' } });
      const lblA = makeEl('label', { text: 'Same Label', attrs: { for: 'dup1' } });
      const dup1 = makeEl('input', { id: 'dup1' });
      const lblB = makeEl('label', { text: 'Same Label', attrs: { for: 'dup2' } });
      const dup2 = makeEl('input', { id: 'dup2' });
      // Wrong type: number input for ISIN
      const isinNum = makeEl('input', { id: 'Schedule112A.Schedule112ADtls.0.ISINCode', type: 'number' });
      // Wrong type: amount input for date
      const dateAmt = makeEl('input', { id: 'ScheduleVDA.ScheduleVDADtls.0.DateOfTransfer', type: 'number', placeholder: 'Amount' });
      // Wrong schedule: ScheduleHP control matching a ScheduleAL leaf key
      const wrongSched = makeEl('input', { id: 'ScheduleHP.MovableAsset.DepositsInBank' });
      schedContainer.appendChild(lblA);
      schedContainer.appendChild(dup1);
      schedContainer.appendChild(lblB);
      schedContainer.appendChild(dup2);
      h.body.appendChild(schedContainer);
      h.body.appendChild(isinNum);
      h.body.appendChild(dateAmt);
      h.body.appendChild(wrongSched);

      const ambRes = h.api.resolveStrictControlForEntry({ scheduleKey: 'ScheduleAL', fieldId: 'NoSuchId', label: 'Same Label', fieldType: 'currency' }, []);
      assert.equal(ambRes.matched, false);
      assert.equal(String(ambRes.rejectionReason).includes('rejected_ambiguous'), true);

      const isinRes = h.api.resolveStrictControlForEntry(pl.entries[0] as Record<string, unknown>, []);
      assert.equal(isinRes.matched, false);
      assert.equal(String(isinRes.rejectionReason).includes('isin_cannot_be_number'), true);

      const dateRes = h.api.resolveStrictControlForEntry(pl.entries[1] as Record<string, unknown>, []);
      assert.equal(dateRes.matched, false);
      assert.equal(String(dateRes.rejectionReason).includes('date_cannot_be_number'), true);

      const schedRes = h.api.resolveStrictControlForEntry(
        { scheduleKey: 'ScheduleAL', fieldId: 'ScheduleAL.MovableAsset.DepositsInBank', label: 'Deposits in Bank', fieldType: 'currency' },
        [],
      );
      assert.equal(schedRes.matched, false);
      assert.equal(schedRes.rejectionReason, 'rejected_schedule_mismatch');
    }

    // 5. Actually empty allowlisted schedule retains confirmation flow; non-allowlisted empty schedule does NOT zero-fill.
    {
      const pl = makeSignedPayload('ITR-3', []);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/parta_oi');
      const blankNum = makeEl('input', { id: 'PARTA_OI.Sec43B.TaxDutyCess', type: 'number', value: '' });
      const confirmBtn = makeEl('button', { id: 'PARTA_OI_confirm', text: 'Confirm' });
      h.body.appendChild(blankNum);
      h.body.appendChild(confirmBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, true);
      assert.equal(blankNum.value, '0'); // allowlisted empty schedule zero-fills
      assert.equal(confirmBtn.clicks, 1);
      assert.equal(h.api.readQueueState().confirmedEmptySchedules, 1);

      const h2 = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedule-other-empty');
      const nonAllowBlank = makeEl('input', { id: 'other_amount', type: 'number', value: '' });
      const nonAllowConfirm = makeEl('button', { id: 'other_confirm', text: 'Confirm' });
      h2.body.appendChild(nonAllowBlank);
      h2.body.appendChild(nonAllowConfirm);
      h2.api.resetQueueForNewRun(String(pl.checksum), true);
      await h2.api.runAutoPilotStep(pl);
      assert.equal(nonAllowBlank.value, ''); // non-allowlisted schedule does NOT blindly zero-fill!
      assert.equal(nonAllowConfirm.clicks, 1);
    }

    // 6. Parent schedule with pending child subform defers save, completes child, and resumes parent cleanly.
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
        sectionHint: 'SaleofLandBuildDtls',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry], {
        scheduleDirectives: [
          { scheduleKey: 'capitalGains', itdScheduleName: 'ScheduleCGFor23', angularRoute: 'schedulecgfor23', addGateDomIds: ['SaleofLandBuildDtls_add_lbl'], mode: 'populated' },
        ],
      });
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const addGate = makeEl('button', {
        id: 'SaleofLandBuildDtls_add_lbl',
        text: 'Add',
        onClick: () => {
          h.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/SaleofLandBuildDtls.0';
        },
      });
      const persistedChildInput = makeEl('input', { id: childEntry.fieldId, value: '8500000' });
      const editChildTrigger = makeEl('button', {
        id: 'SaleofLandBuildDtls_edit',
        text: 'Edit',
        onClick: () => {
          h.body.appendChild(persistedChildInput);
        },
      });
      const parentSave = makeEl('button', {
        id: 'ScheduleCGFor23_save',
        text: 'Save',
        onClick: () => {
          h.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          // Keep persisted value readable after parent Save.
          if (!h.body.contains(persistedChildInput)) h.body.appendChild(persistedChildInput);
        },
      });
      h.body.appendChild(addGate);
      h.body.appendChild(parentSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      // Step 1 on parent: clicks gate, navigates to child, DEFERS parent save
      const step1 = await h.api.runAutoPilotStep(pl);
      assert.equal(step1.ok, true);
      assert.equal(parentSave.clicks, 0);
      assert.ok(h.api.readQueueState().pendingSubformFill);

      // Step 2 on child subform: fills child input, saves child WITH confirmation banner AND unique Edit reopen returning persisted value
      h.body.children = [];
      const childInput = makeEl('input', { id: childEntry.fieldId });
      const childSave = makeEl('button', {
        id: 'SaleofLandBuildDtls_save',
        text: 'Save',
        onClick: () => {
          h.body.children = [];
          h.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23';
          h.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          h.body.appendChild(editChildTrigger);
        },
      });
      h.body.appendChild(childInput);
      h.body.appendChild(childSave);
      const step2 = await h.api.runAutoPilotStep(pl);
      assert.equal(step2.ok, true);
      assert.equal(step2.savedAndVerified, true);
      assert.equal(childInput.value, '8500000');
      assert.equal(childSave.clicks, 1);
      assert.equal(editChildTrigger.clicks, 1);
      assert.equal(h.api.readQueueState().pendingSubformFill, null);
      assert.ok((h.api.readQueueState().completedChildFieldIds as string[]).includes(childEntry.fieldId));

      // Step 3 back on parent: verifies persisted values independently alongside confirmation banner
      h.body.children = [];
      h.body.appendChild(parentSave);
      const step3 = await h.api.runAutoPilotStep(pl);
      assert.equal(step3.ok, true);
      assert.equal(step3.savedAndVerified, true);
      assert.equal(parentSave.clicks, 1);
      assert.ok((h.api.readQueueState().savedVerifiedSchedules as string[]).includes('ScheduleCGFor23'));
    }

    // 7. Clicking Save alone MUST NOT mark schedule successful if post-save recalculation/navigation leaves persistence unverified.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'ScheduleAL', fieldId: 'ScheduleAL.MovableAsset.DepositsInBank', label: 'Deposits in Bank', value: 500000, fieldType: 'currency' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      const inp = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank' });
      const saveBtn = makeEl('button', {
        id: 'ScheduleAL_save',
        text: 'Save',
        onClick: () => {
          // Simulate portal silently wiping/recalculating the value on Save
          inp.value = '0';
        },
      });
      h.body.appendChild(inp);
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(saveBtn.clicks, 1);
      assert.equal((h.api.readQueueState().savedVerifiedSchedules as string[]).length, 0);
      assert.equal((h.api.readQueueState().blockedSchedules as unknown[]).length, 1);
      assert.ok(h.traceEvents.some((t) => t.event === 'schedule_verification_failed' && t.detail?.stage === 'post_save'));

      // Also test navigating away without explicit save confirmation banner -> NOT marked successful
      const hNav = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      const inpNav = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank' });
      const saveNav = makeEl('button', {
        id: 'ScheduleAL_save',
        text: 'Save',
        onClick: () => {
          hNav.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary';
        },
      });
      hNav.body.appendChild(inpNav);
      hNav.body.appendChild(saveNav);
      hNav.api.resetQueueForNewRun(String(pl.checksum), true);
      const navRes = await hNav.api.runAutoPilotStep(pl);
      assert.equal(navRes.ok, false);
      assert.equal(navRes.blocked, true);
      assert.equal((hNav.api.readQueueState().savedVerifiedSchedules as string[]).length, 0);
    }

    // 8. Regression: Child route returning to parent without save confirmation MUST NOT mark child fields completed and MUST block parent resume.
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
        sectionHint: 'SaleofLandBuildDtls',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry], {
        scheduleDirectives: [
          { scheduleKey: 'capitalGains', itdScheduleName: 'ScheduleCGFor23', angularRoute: 'schedulecgfor23', addGateDomIds: ['SaleofLandBuildDtls_add_lbl'], mode: 'populated' },
        ],
      });
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/SaleofLandBuildDtls.0');
      const childInput = makeEl('input', { id: childEntry.fieldId });
      const childSave = makeEl('button', {
        id: 'SaleofLandBuildDtls_save',
        text: 'Save',
        onClick: () => {
          // Simulate portal jumping back to parent with NO confirmation banner and NO readable persisted DOM.
          h.body.children = [];
          h.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23';
        },
      });
      h.body.appendChild(childInput);
      h.body.appendChild(childSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        pendingSubformFill: {
          parentScheduleKey: 'ScheduleCGFor23',
          parentHash: '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23',
          childKey: 'SaleofLandBuildDtls.0',
          entryFieldIds: [childEntry.fieldId],
          gateId: 'SaleofLandBuildDtls_add_lbl',
        },
        childSubformsPending: ['SaleofLandBuildDtls.0'],
      });

      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      const q = h.api.readQueueState();
      assert.equal((q.completedChildFieldIds as string[]).includes(childEntry.fieldId), false);
      assert.ok(q.pendingSubformFill);
      assert.equal((q.pendingSubformFill as Record<string, unknown>).verificationPending, true);
      assert.equal((q.childSubformsCompleted as string[]).length, 0);
      assert.ok((q.childSubformsPending as string[]).includes('SaleofLandBuildDtls.0'));

      // Parent resume (explicitly restarted) MUST remain blocked and MUST NOT click parent Save or skip unresolved child entries.
      const parentSave = makeEl('button', { id: 'ScheduleCGFor23_save', text: 'Save' });
      h.body.appendChild(parentSave);
      h.api.writeQueueState({ ...h.api.readQueueState(), isRunning: true });
      const resumeRes = await h.api.runAutoPilotStep(pl);
      assert.equal(resumeRes.ok, false);
      assert.equal(resumeRes.blocked, true);
      assert.equal(parentSave.clicks, 0);
      assert.equal((h.api.readQueueState().savedVerifiedSchedules as string[]).length, 0);
    }

    // 9. Regression: Child field value wiped during Save cannot be marked persisted.
    {
      const childEntry = {
        scheduleKey: 'ScheduleVDA',
        fieldId: 'ScheduleVDA.ScheduleVDADtls.0.SaleConsideration',
        label: 'VDA Sale Consideration',
        value: 300000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/ScheduleVDADtls.0');
      const inp = makeEl('input', { id: childEntry.fieldId });
      const saveBtn = makeEl('button', {
        id: 'ScheduleVDADtls_save',
        text: 'Save',
        onClick: () => {
          inp.value = '0'; // silently wiped during Save
        },
      });
      h.body.appendChild(inp);
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        pendingSubformFill: {
          parentScheduleKey: 'ScheduleVDA',
          parentHash: '#/foreturns-ay26/fo-itr3-ay2026/schedulevda',
          childKey: 'ScheduleVDADtls.0',
          entryFieldIds: [childEntry.fieldId],
          gateId: '',
        },
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(saveBtn.clicks, 1);
      const q = h.api.readQueueState();
      assert.equal((q.completedChildFieldIds as string[]).includes(childEntry.fieldId), false);
      assert.ok(q.pendingSubformFill);
      assert.equal((q.savedVerifiedSchedules as string[]).length, 0);
    }

    // 10. Regression: Parent Save (allCompletedViaChild) with NO confirmation and NO persistence evidence MUST be blocked (even if URL stays unchanged).
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const parentSave = makeEl('button', { id: 'ScheduleCGFor23_save', text: 'Save' }); // no banner, no field DOM, URL unchanged
      h.body.appendChild(parentSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        completedChildFieldIds: [childEntry.fieldId],
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(parentSave.clicks, 1);
      assert.equal((h.api.readQueueState().savedVerifiedSchedules as string[]).includes('ScheduleCGFor23'), false);
      assert.ok(h.traceEvents.some((t) => t.event === 'schedule_verification_failed' && t.detail?.reason === 'parent_save_unconfirmed_after_child'));

      // Also verify existing blocked child prevents parent Save or clearing blocked status.
      const hBlk = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const pSaveBlk = makeEl('button', { id: 'ScheduleCGFor23_save', text: 'Save' });
      hBlk.body.appendChild(pSaveBlk);
      hBlk.api.resetQueueForNewRun(String(pl.checksum), true);
      hBlk.api.writeQueueState({
        ...hBlk.api.readQueueState(),
        completedChildFieldIds: [childEntry.fieldId],
        blockedSchedules: [{ scheduleKey: 'SaleofLandBuildDtls.0', parentScheduleKey: 'ScheduleCGFor23', reason: 'child_failed' }],
      });
      const blkRes = await hBlk.api.runAutoPilotStep(pl);
      assert.equal(blkRes.ok, false);
      assert.equal(blkRes.blocked, true);
      assert.equal(pSaveBlk.clicks, 0);
      assert.equal((hBlk.api.readQueueState().blockedSchedules as unknown[]).length, 1);
    }

    // 11. Regression: Unrelated visible Save button is NEVER clicked as a fallback; multiple matching Save buttons reject as ambiguous.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'ScheduleAL', fieldId: 'ScheduleAL.MovableAsset.DepositsInBank', label: 'Deposits in Bank', value: 100000, fieldType: 'currency' },
      ]);
      const hUnrel = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      const inp = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank' });
      const unrelatedSave = makeEl('button', { id: 'OtherSchedule_save', text: 'Save' });
      const genericSave = makeEl('button', { id: 'btn_generic', text: 'Save' });
      hUnrel.body.appendChild(inp);
      hUnrel.body.appendChild(unrelatedSave);
      hUnrel.body.appendChild(genericSave);
      hUnrel.api.resetQueueForNewRun(String(pl.checksum), true);
      const unrelRes = await hUnrel.api.runAutoPilotStep(pl);
      assert.equal(unrelRes.ok, false);
      assert.equal(unrelRes.blocked, true);
      assert.equal(unrelatedSave.clicks, 0);
      assert.equal(genericSave.clicks, 0);
      assert.equal(hUnrel.api.findSaveButtonResolution('ScheduleAL').reason, 'save_button_not_found');

      const hAmb = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      const inpAmb = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank' });
      const saveA = makeEl('button', { id: 'ScheduleAL_save', text: 'Save' });
      const saveB = makeEl('button', { id: 'form.ScheduleAL_save', text: 'Save' });
      hAmb.body.appendChild(inpAmb);
      hAmb.body.appendChild(saveA);
      hAmb.body.appendChild(saveB);
      hAmb.api.resetQueueForNewRun(String(pl.checksum), true);
      const ambRes = await hAmb.api.runAutoPilotStep(pl);
      assert.equal(ambRes.ok, false);
      assert.equal(ambRes.blocked, true);
      assert.equal(saveA.clicks, 0);
      assert.equal(saveB.clicks, 0);
      assert.equal(hAmb.api.findSaveButtonResolution('ScheduleAL').reason, 'save_button_ambiguous');
      assert.equal(hAmb.api.findSaveButtonResolution('ScheduleAL').matchCount, 2);
    }

    // 12. Regression: ScheduleOS_save is classified as top-level; ScheduleOS_Gr1, Schedule112ADtls, ScheduleVDADtls, SaleofLandBuildDtls remain child subforms.
    {
      const pl = makeSignedPayload('ITR-3', []);
      const checkSaveBtnSubform = (hash: string, buttonId: string) => {
        const h = createHarness(pl, hash);
        h.body.appendChild(makeEl('button', { id: buttonId, text: 'Save' }));
        return h.api.detectSubformRoute();
      };
      // Top-level schedules MUST return null
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/scheduleos', 'ScheduleOS_save'), null);
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedule112a', 'Schedule112A_save'), null);
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedulevda', 'ScheduleVDA_save'), null);
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23', 'ScheduleCGFor23_save'), null);
      // Legitimate child subform save IDs & URL markers MUST still be detected
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/scheduleos', 'ScheduleOS_Gr1_save'), 'ScheduleOS_Gr1');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedule112a', 'Schedule112ADtls_save'), 'Schedule112ADtls');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedulevda', 'ScheduleVDADtls_save'), 'ScheduleVDADtls');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23', 'SaleofLandBuildDtls_save'), 'SaleofLandBuildDtls');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/Schedule112ADtls.0', 'x'), 'Schedule112ADtls.0');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/ScheduleVDADtls.0', 'x'), 'ScheduleVDADtls.0');
      assert.equal(checkSaveBtnSubform('#/foreturns-ay26/fo-itr3-ay2026/SaleofLandBuildDtls.0', 'x'), 'SaleofLandBuildDtls.0');
    }

    // 13. Regression: Missing schedule metadata fails closed for leaf-key and label matches, while exact full-path identity still matches.
    {
      const pl = makeSignedPayload('ITR-3', [
        { scheduleKey: 'ScheduleAL', fieldId: 'ScheduleAL.MovableAsset.DepositsInBank', label: 'Deposits in Bank', value: 500000, fieldType: 'currency' },
      ]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      assert.equal(h.api.areScheduleTokensCompatible('al', ''), false);
      assert.equal(h.api.areScheduleTokensCompatible('', 'al'), false);
      assert.equal(h.api.areScheduleTokensCompatible('al', 'al'), true);

      // Bare leaf-key input WITHOUT schedule prefix or [data-itd-schedule] -> MUST reject!
      const bareLeaf = makeEl('input', { id: 'DepositsInBank' });
      h.body.appendChild(bareLeaf);
      const leafRes = h.api.resolveStrictControlForEntry(pl.entries[0] as Record<string, unknown>, []);
      assert.equal(leafRes.matched, false);
      assert.equal(leafRes.rejectionReason, 'rejected_missing_schedule_metadata');

      // Bare label input WITHOUT schedule metadata -> MUST reject!
      h.body.children = [];
      h.body.appendChild(makeEl('label', { text: 'Deposits in Bank', attrs: { for: 'plain_field_1' } }));
      h.body.appendChild(makeEl('input', { id: 'plain_field_1' }));
      const lblRes = h.api.resolveStrictControlForEntry(pl.entries[0] as Record<string, unknown>, []);
      assert.equal(lblRes.matched, false);
      assert.equal(lblRes.rejectionReason, 'rejected_missing_schedule_metadata');

      // Exact full field-path identity -> MUST still match!
      h.body.children = [];
      const exactFull = makeEl('input', { id: 'ScheduleAL.MovableAsset.DepositsInBank' });
      h.body.appendChild(exactFull);
      const exactRes = h.api.resolveStrictControlForEntry(pl.entries[0] as Record<string, unknown>, []);
      assert.equal(exactRes.matched, true);
      assert.equal(exactRes.strategy, 'exact_id');

      // Leaf-key WITH explicit matching [data-itd-schedule] container -> MUST match!
      h.body.children = [];
      const scopedDiv = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleAL' } });
      scopedDiv.appendChild(makeEl('input', { id: 'DepositsInBank' }));
      h.body.appendChild(scopedDiv);
      const scopedRes = h.api.resolveStrictControlForEntry(pl.entries[0] as Record<string, unknown>, []);
      assert.equal(scopedRes.matched, true);
      assert.equal(scopedRes.strategy, 'exact_leaf_key');
    }

    // 14. Regression: Child save banner + wiped child values MUST be blocked (even after navigation + reopen).
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/SaleofLandBuildDtls.0');
      const childInput = makeEl('input', { id: childEntry.fieldId });
      const reopenedWiped = makeEl('input', { id: childEntry.fieldId, value: '0' });
      const editBtn = makeEl('button', {
        id: 'SaleofLandBuildDtls_edit',
        text: 'Edit',
        onClick: () => {
          h.body.appendChild(reopenedWiped);
        },
      });
      const childSave = makeEl('button', {
        id: 'SaleofLandBuildDtls_save',
        text: 'Save',
        onClick: () => {
          h.body.children = [];
          h.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23';
          h.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          h.body.appendChild(editBtn);
        },
      });
      h.body.appendChild(childInput);
      h.body.appendChild(childSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        pendingSubformFill: {
          parentScheduleKey: 'ScheduleCGFor23',
          parentHash: '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23',
          childKey: 'SaleofLandBuildDtls.0',
          entryFieldIds: [childEntry.fieldId],
          gateId: '',
        },
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal(editBtn.clicks, 1);
      const q = h.api.readQueueState();
      assert.equal((q.completedChildFieldIds as string[]).includes(childEntry.fieldId), false);
      assert.ok(q.pendingSubformFill);
      assert.ok(h.traceEvents.some((t) => t.event === 'schedule_verification_failed' && t.detail?.reason === 'child_post_save_verification_failed_despite_banner'));
    }

    // 15. Regression: Child save banner + recalculated child values MUST be blocked.
    {
      const childEntry = {
        scheduleKey: 'ScheduleVDA',
        fieldId: 'ScheduleVDA.ScheduleVDADtls.0.SaleConsideration',
        label: 'VDA Sale Consideration',
        value: 300000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/ScheduleVDADtls.0');
      const inp = makeEl('input', { id: childEntry.fieldId });
      const saveBtn = makeEl('button', {
        id: 'ScheduleVDADtls_save',
        text: 'Save',
        onClick: () => {
          inp.value = '250000'; // recalculated unexpectedly despite success banner
          h.body.appendChild(makeEl('div', { text: 'Changes saved successfully', role: 'alert' }));
        },
      });
      h.body.appendChild(inp);
      h.body.appendChild(saveBtn);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        pendingSubformFill: {
          parentScheduleKey: 'ScheduleVDA',
          parentHash: '#/foreturns-ay26/fo-itr3-ay2026/schedulevda',
          childKey: 'ScheduleVDADtls.0',
          entryFieldIds: [childEntry.fieldId],
          gateId: '',
        },
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, false);
      assert.equal(res.blocked, true);
      assert.equal((h.api.readQueueState().completedChildFieldIds as string[]).includes(childEntry.fieldId), false);
      assert.equal((h.api.readQueueState().childSubformsCompleted as string[]).length, 0);
    }

    // 16. Regression: Child save banner + all values independently verified via unique Edit reopen IS accepted (and stores control identity without raw tax value).
    {
      const childEntry = {
        scheduleKey: 'Schedule112A',
        fieldId: 'Schedule112A.Schedule112ADtls.0.CostAcqWithoutIndx',
        label: 'Cost of Acquisition',
        value: 412345,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/Schedule112ADtls.0');
      const childInput = makeEl('input', { id: 'real_dom_cost_112a', name: 'Schedule112A.Schedule112ADtls.0.CostAcqWithoutIndx' });
      const reopenedInput = makeEl('input', { id: 'real_dom_cost_112a', name: 'Schedule112A.Schedule112ADtls.0.CostAcqWithoutIndx', value: '412345' });
      const editBtn = makeEl('button', {
        id: 'Schedule112ADtls_edit',
        text: 'Edit',
        onClick: () => {
          h.body.appendChild(reopenedInput);
        },
      });
      const childSave = makeEl('button', {
        id: 'Schedule112ADtls_save',
        text: 'Save',
        onClick: () => {
          h.body.children = [];
          h.fakeWindow.location.hash = '#/foreturns-ay26/fo-itr3-ay2026/schedule112a';
          h.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          h.body.appendChild(editBtn);
        },
      });
      h.body.appendChild(childInput);
      h.body.appendChild(childSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        pendingSubformFill: {
          parentScheduleKey: 'Schedule112A',
          parentHash: '#/foreturns-ay26/fo-itr3-ay2026/schedule112a',
          childKey: 'Schedule112ADtls.0',
          entryFieldIds: [childEntry.fieldId],
          gateId: '',
        },
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, true);
      assert.equal(res.savedAndVerified, true);
      assert.equal(editBtn.clicks, 1);
      const q = h.api.readQueueState();
      assert.ok((q.completedChildFieldIds as string[]).includes(childEntry.fieldId));
      const storedIdentities = q.verifiedChildRecords as Array<Record<string, unknown>>;
      assert.equal(storedIdentities.length, 1);
      assert.equal(storedIdentities[0].domId, 'real_dom_cost_112a');
      assert.equal('expectedValue' in storedIdentities[0], false); // never persist raw tax values in queue state
    }

    // 17. Regression: Parent save banner + wiped parent values (and missing control identity) MUST be blocked.
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);

      // Case A: Banner present, real DOM control wiped to 0 -> BLOCKED.
      const hWiped = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const liveCtrl = makeEl('input', { id: 'real_cg_full_cons', value: '0' });
      const schedWiped = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleCGFor23' } });
      schedWiped.appendChild(liveCtrl);
      const pSaveWiped = makeEl('button', {
        id: 'ScheduleCGFor23_save',
        text: 'Save',
        onClick: () => {
          hWiped.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          hWiped.body.appendChild(schedWiped);
        },
      });
      hWiped.body.appendChild(pSaveWiped);
      hWiped.api.resetQueueForNewRun(String(pl.checksum), true);
      hWiped.api.writeQueueState({
        ...hWiped.api.readQueueState(),
        completedChildFieldIds: [childEntry.fieldId],
        verifiedChildRecords: [{
          fieldId: childEntry.fieldId,
          fieldType: 'currency',
          domId: 'real_cg_full_cons',
          name: '',
          scheduleKey: 'ScheduleCGFor23',
          parentScheduleKey: 'ScheduleCGFor23',
          childKey: 'SaleofLandBuildDtls.0',
        }],
      });
      const wipedRes = await hWiped.api.runAutoPilotStep(pl);
      assert.equal(wipedRes.ok, false);
      assert.equal(wipedRes.blocked, true);
      assert.equal((hWiped.api.readQueueState().savedVerifiedSchedules as string[]).includes('ScheduleCGFor23'), false);
      assert.ok((wipedRes.missingEvidence as string[]).includes('matching_persisted_values'));

      // Case B: Banner present, NO recorded matched control identity (even if a control happens to share id === fieldId) -> BLOCKED!
      const hNoId = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const fakeMatch = makeEl('input', { id: childEntry.fieldId, value: '8500000' });
      const pSaveNoId = makeEl('button', {
        id: 'ScheduleCGFor23_save',
        text: 'Save',
        onClick: () => {
          hNoId.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          hNoId.body.appendChild(fakeMatch);
        },
      });
      hNoId.body.appendChild(pSaveNoId);
      hNoId.api.resetQueueForNewRun(String(pl.checksum), true);
      hNoId.api.writeQueueState({
        ...hNoId.api.readQueueState(),
        completedChildFieldIds: [childEntry.fieldId],
        verifiedChildRecords: [], // no proven control identity!
      });
      const noIdRes = await hNoId.api.runAutoPilotStep(pl);
      assert.equal(noIdRes.ok, false);
      assert.equal(noIdRes.blocked, true);
      assert.ok((noIdRes.missingEvidence as string[]).includes('matched_control_identity'));
    }

    // 18. Regression: Parent save banner + all values independently verified via recorded control identity IS accepted.
    {
      const childEntry = {
        scheduleKey: 'ScheduleCGFor23',
        fieldId: 'ScheduleCGFor23.LongTermCapGain23.SaleofLandBuild.SaleofLandBuildDtls.0.FullConsideration',
        label: 'Property Full Consideration',
        value: 8500000,
        fieldType: 'currency',
      };
      const pl = makeSignedPayload('ITR-3', [childEntry]);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/schedulecgfor23');
      const liveCtrl = makeEl('input', { id: 'real_cg_full_cons', value: '8500000' });
      const schedDiv = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleCGFor23' } });
      schedDiv.appendChild(liveCtrl);
      const pSave = makeEl('button', {
        id: 'ScheduleCGFor23_save',
        text: 'Save',
        onClick: () => {
          h.body.appendChild(makeEl('div', { text: 'Details saved successfully', role: 'alert' }));
          h.body.appendChild(schedDiv);
        },
      });
      h.body.appendChild(pSave);
      h.api.resetQueueForNewRun(String(pl.checksum), true);
      h.api.writeQueueState({
        ...h.api.readQueueState(),
        completedChildFieldIds: [childEntry.fieldId],
        verifiedChildRecords: [{
          fieldId: childEntry.fieldId,
          fieldType: 'currency',
          domId: 'real_cg_full_cons',
          name: '',
          scheduleKey: 'ScheduleCGFor23',
          parentScheduleKey: 'ScheduleCGFor23',
          childKey: 'SaleofLandBuildDtls.0',
        }],
      });
      const res = await h.api.runAutoPilotStep(pl);
      assert.equal(res.ok, true);
      assert.equal(res.savedAndVerified, true);
      assert.ok((h.api.readQueueState().savedVerifiedSchedules as string[]).includes('ScheduleCGFor23'));
    }

    // 19. Regression: Duplicate control names in verifyPersistedRecordsInDom() reject as post_save_control_ambiguous; wrong-schedule name rejected.
    {
      const pl = makeSignedPayload('ITR-3', []);
      const h = createHarness(pl, '#/foreturns-ay26/fo-itr3-ay2026/scheduleal');
      const schedAL = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleAL' } });
      schedAL.appendChild(makeEl('input', { id: 'al_dup_1', name: 'shared_amount', value: '500000' }));
      schedAL.appendChild(makeEl('input', { id: 'al_dup_2', name: 'shared_amount', value: '500000' }));
      h.body.appendChild(schedAL);
      const ambCheck = h.api.verifyPersistedRecordsInDom([{
        fieldId: 'ScheduleAL.MovableAsset.DepositsInBank',
        scheduleKey: 'ScheduleAL',
        fieldType: 'currency',
        domId: '',
        name: 'shared_amount',
        expectedValue: '500000',
      }]);
      assert.equal(ambCheck.ok, false);
      assert.equal(ambCheck.ambiguousCount, 1);
      assert.equal(ambCheck.failures[0].reason, 'post_save_control_ambiguous');

      // Different schedule's control with the same name MUST NOT verify ScheduleAL!
      h.body.children = [];
      const schedHP = makeEl('div', { attrs: { 'data-itd-schedule': 'ScheduleHP' } });
      schedHP.appendChild(makeEl('input', { id: 'hp_amt', name: 'shared_amount', value: '500000' }));
      h.body.appendChild(schedHP);
      const mismatchCheck = h.api.verifyPersistedRecordsInDom([{
        fieldId: 'ScheduleAL.MovableAsset.DepositsInBank',
        scheduleKey: 'ScheduleAL',
        fieldType: 'currency',
        domId: '',
        name: 'shared_amount',
        expectedValue: '500000',
      }]);
      assert.equal(mismatchCheck.ok, false);
      assert.equal(mismatchCheck.failures[0].reason, 'post_save_control_schedule_mismatch');
    }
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
      const draft = buildDraftItrJson(persona.state, result, persona.label);
      const integrity = validateDraftItrJsonIntegrity(draft, persona.state, result);
      assert.equal(
        integrity.ok,
        true,
        `Persona ${persona.id} failed integrity: ${JSON.stringify(integrity.checks.filter((c) => !c.ok))}`,
      );
    }
  });
});

describe('Stage 5: Auto-Pilot V5.1.0 Multi-Stage Gates, Optional Schedules & DateRange Numerics', () => {
  it('ships EXTENSION_VERSION 5.1.0 across manifest, README, popup, and content script with zero unsafe patterns', () => {
    assert.equal(EXTENSION_VERSION, '5.1.0');
    const files = buildExtensionPackageFiles();
    const manifest = JSON.parse(String(files.find((f) => f.path === 'manifest.json')!.content)) as { version: string };
    const readme = String(files.find((f) => f.path === 'README_INSTALL.txt')!.content);
    const contentJs = String(files.find((f) => f.path === 'contentScript.js')!.content);
    const popupJs = String(files.find((f) => f.path === 'popup.js')!.content);

    assert.equal(manifest.version, '5.1.0');
    assert.ok(readme.includes('VERSION 5.1.0'));
    assert.ok(contentJs.includes("const ENGINE_VERSION = '5.1.0'"));
    assert.doesNotThrow(() => new Function(contentJs));
    assert.doesNotThrow(() => new Function(popupJs));
    assert.equal(contentJs.includes('innerHTML'), false);
    assert.equal(/(window\.)?location\.(hash|href|pathname)\s*=/.test(contentJs), false);

    // Ensure new subform markers & empty allowlist schedules are embedded
    for (const marker of ['PARTA_PL_Gr269', 'PARTA_PL_Gr293', 'PARTA_PL_Gr309', 'NoBooksOfAccPL', 'Sch80DInsDtls', 'Schedule80CDtls']) {
      assert.ok(contentJs.includes(marker), `Missing SUBFORM_ROUTE_MARKERS entry: ${marker}`);
    }
    for (const emptyKey of ['PARTA_BS', 'ScheduleEI', 'ScheduleSPI', 'SchedulePTI', 'ScheduleIF', 'Schedule5A', 'ScheduleFSI', 'ScheduleTR']) {
      assert.ok(contentJs.includes(`'${emptyKey}'`), `Missing ACTIVE_EMPTY_ALLOWLIST entry: ${emptyKey}`);
    }
  });

  it('registers exact parent-to-child gate IDs and optional user-enabled schedules across ITR-1/2/3/4', () => {
    const itr3Pl = getScheduleEntry('ITR-3', 'profitLoss')!;
    assert.deepEqual(itr3Pl.addGateDomIds, [
      'PARTA_PL.PARTA_PL_Gr269_edit',
      'PARTA_PL.NatOfBus44AD_add_lbl',
      'PARTA_PL.NatOfBus44AD_add_another',
      'PARTA_PL.PARTA_PL_Gr293_edit',
      'PARTA_PL.NatOfBus44ADA_add_lbl',
      'PARTA_PL.NatOfBus44ADA_add_another',
    ]);
    assert.deepEqual(getScheduleEntry('ITR-3', 'schedule80C')!.addGateDomIds, ['Schedule80C.Schedule80CDtls_add_lbl']);
    assert.ok(getScheduleEntry('ITR-3', 'schedule80C')!.editableKeys.includes('Schedule80C.Schedule80CDtls.0.Amount'));
    assert.deepEqual(getScheduleEntry('ITR-3', 'schedule80G')!.addGateDomIds, [
      'Schedule80G.Don100Percent.DoneeWithPan_add_lbl',
      'Schedule80G.Don50PercentNoApprReqd.DoneeWithPan_add_lbl',
    ]);
    assert.deepEqual(getScheduleEntry('ITR-2', 'scheduleFA')!.addGateDomIds, [
      'ScheduleFA.DtlsForiegnBank_add_lbl',
      'ScheduleFA.DtlsForeignEquityDebtInterest_add_lbl',
    ]);
    assert.deepEqual(getScheduleEntry('ITR-2', 'scheduleAL')!.addGateDomIds, ['ScheduleAL.ImmovableDetails_add_lbl']);

    const itr4Bp = getScheduleEntry('ITR-4', 'businessBP')!;
    assert.equal(itr4Bp.angularRoute, 'gross_total_income');
    assert.deepEqual(itr4Bp.addGateDomIds, [
      'Gross_Total_Income.Income_From_BP_edit',
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another',
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another',
      'Gross_Total_Income.Income_From_BP.P44AEObject.NatOfBus44AE_add_another',
      'Gross_Total_Income.Income_From_BP.P44AEObject.GoodsDtlsUs44AE_add_another',
    ]);

    const optionalNames = [
      'Schedule80G', 'Schedule80GGA', 'Schedule80GGC', 'ScheduleFSI', 'ScheduleTR',
      'ScheduleSPI', 'ScheduleSI', 'ScheduleEI', 'SchedulePTI', 'ScheduleIF',
      'Schedule5A', 'ScheduleCYLA', 'ScheduleBFLA', 'ScheduleCFL',
    ];
    for (const form of ['ITR-1', 'ITR-2', 'ITR-3', 'ITR-4'] as const) {
      const names = new Set(getSchemaForForm(form).map((s) => s.itdScheduleName));
      for (const opt of optionalNames) {
        assert.ok(names.has(opt), `${form} missing optional schedule ${opt}`);
      }
    }
  });

  it('enforces AY 2026-27 44ADA/44AD read-only vs editable rules and emits exact ITR-3/ITR-4 paths across all DEMO_PERSONAS', () => {
    // Registry read-only vs editable checks
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44ADA.GrsReceipt'), true);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA'), false);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA'), false);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44AD.GrsTotalTrnOver'), true);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD'), true);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD6Per'), false);
    assert.equal(isReadonlyFormulaKey('ITR-3', 'PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD8Per'), false);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'PersumptiveInc44ADA.GrsReceipt'), true);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'PersumptiveInc44ADA.TotPersumptiveInc44ADA'), false);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'PersumptiveInc44AD.GrsTotalTrnOver'), true);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'PersumptiveInc44AD.TotPersumptiveInc44AD'), true);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsReceipt'), true);
    assert.equal(isReadonlyFormulaKey('ITR-4', 'Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA'), false);

    const itr3Pl = getScheduleEntry('ITR-3', 'profitLoss')!;
    assert.ok(itr3Pl.readonlyFormulaKeys.includes('PARTA_PL.PersumptiveInc44ADA.GrsReceipt'));
    assert.ok(!itr3Pl.readonlyFormulaKeys.includes('PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA'));
    assert.ok(itr3Pl.editableKeys.includes('PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD6Per'));
    assert.ok(itr3Pl.editableKeys.includes('PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD8Per'));

    for (const persona of [...DEMO_PERSONAS, getLegacyConsultant44ada24(), getLegacyFreelancerFno45()]) {
      const result = calculateTaxes(persona.state);
      const payload = buildSignedAutofillPayload(persona.state, result, persona.label);
      assert.equal(verifySignedPayload(payload).ok, true, `Signed payload invalid for ${persona.id}`);
      assert.equal(payload.checksum, computePayloadChecksum(payload));

      if (persona.id === 'consultant-44ada-24') {
        const ids = (payload.entries ?? []).map((e) => e.fieldId);
        const bankIdx = ids.indexOf('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.GrsTrnOverBank44ADA');
        const totIdx = ids.indexOf('Gross_Total_Income.Income_From_BP.P44ADAObject.PersumptiveInc44ADA.TotPersumptiveInc44ADA');
        assert.ok(bankIdx >= 0, 'ITR-4 missing GrsTrnOverBank44ADA');
        assert.ok(totIdx > bankIdx, 'ITR-4 must emit TotPersumptiveInc44ADA after GrsTrnOverBank44ADA');
        assert.equal(ids.some((id) => id.endsWith('PersumptiveInc44ADA.GrsReceipt')), false);
      }

      if (persona.id === 'freelancer-fno-45') {
        const entries = payload.entries ?? [];
        const ids = entries.map((e) => e.fieldId);
        const bankIdx = ids.indexOf('PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA');
        const totIdx = ids.indexOf('PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA');
        assert.ok(bankIdx >= 0, 'ITR-3 missing PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA');
        assert.ok(totIdx > bankIdx, 'ITR-3 must emit TotPersumptiveInc44ADA after GrsTrnOverBank44ADA');
        assert.equal(entries[bankIdx].parentGateDomId, 'PARTA_PL.PARTA_PL_Gr293_edit');
        assert.equal(entries[bankIdx].addGateDomId, undefined);
        assert.equal(entries[totIdx].parentGateDomId, 'PARTA_PL.PARTA_PL_Gr293_edit');
        assert.equal(entries[totIdx].addGateDomId, undefined);
        assert.equal(ids.includes('PARTA_PL.PersumptiveInc44ADA.GrsReceipt'), false);
        assert.equal(ids.includes('PARTA_PL.PersumptiveInc44ADA.PersumptiveInc44ADA'), false);
      }
    }

    // ITR-4 44AD 6%/8% split emission check
    const itr4AdState = createEmptyTaxState();
    itr4AdState.business.digitalReceipts44AD = 10_00_000;
    itr4AdState.business.cashReceipts44AD = 5_00_000;
    const itr4AdPayload = buildSignedAutofillPayload(itr4AdState, calculateTaxes(itr4AdState), 'ITR4_44AD');
    const itr4AdMap = new Map((itr4AdPayload.entries ?? []).map((e) => [e.fieldId, e]));
    assert.equal(itr4AdMap.get('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTrnOverBank')?.value, 10_00_000);
    assert.equal(itr4AdMap.get('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD6Per')?.value, 60_000);
    assert.equal(itr4AdMap.get('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp1.GrsTotalTrnOverInCash')?.value, 5_00_000);
    assert.equal(itr4AdMap.get('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.Grp2.PersumptiveInc44AD8Per')?.value, 40_000);
    assert.equal(itr4AdMap.has('Gross_Total_Income.Income_From_BP.P44ADObject.PersumptiveInc44AD.TotPersumptiveInc44AD'), false);

    // Old-regime ITR-3 with 44AD + 44ADA + 80C/80D/80G/FA/AL/TCS
    const full = createEmptyTaxState();
    full.business.grossReceipts44ADA = 45_00_000;
    full.business.profitPercent44ADA = 50;
    full.business.digitalReceipts44AD = 10_00_000;
    full.business.cashReceipts44AD = 5_00_000;
    full.business.fnoNetPnl = -50_000;
    full.deductions.sec123_80C = 1_50_000;
    full.deductions.healthSelfFamily = 25_000;
    full.deductions.healthSelfPreventive = 5_000;
    full.deductions.healthParents = 50_000;
    full.deductions.healthParentsAreSenior = true;
    full.deductions.donations80G_100 = 20_000;
    full.taxesPaid.tcsCollected = 15_000;
    full.foreignAssets = [
      {
        id: 'fa-bank',
        country: 'USA',
        custodian: 'CHASE BANK',
        assetType: 'bank',
        description: 'Checking',
        acquisitionDate: '2023-01-10',
        peakBalanceInr: 4_00_000,
        closingBalanceInr: 2_50_000,
        grossProceedsInr: 0,
      },
      {
        id: 'fa-eq',
        country: 'USA',
        custodian: 'ALPHABET INC',
        assetType: 'rsu',
        description: 'RSUs',
        acquisitionDate: '2023-06-15',
        peakBalanceInr: 12_00_000,
        closingBalanceInr: 10_00_000,
        grossProceedsInr: 1_00_000,
      },
    ];
    full.scheduleAL = {
      immovablePropertyCost: 60_00_000,
      jewelleryBullion: 3_00_000,
      vehiclesYachtsAircraft: 8_00_000,
      bankDepositsAndCash: 10_00_000,
      sharesAndSecurities: 15_00_000,
      insurancePolicies: 2_00_000,
      loansAndAdvancesGiven: 0,
      totalLiabilities: 20_00_000,
    };
    const fullRes = calculateTaxes(full);
    const fullResForcedOld = { ...fullRes, recommendedRegime: 'old' as const };
    const fullPayload = buildSignedAutofillPayload(full, fullResForcedOld, 'FULL_ITR3');
    assert.equal(verifySignedPayload(fullPayload).ok, true);
    const entryMap = new Map((fullPayload.entries ?? []).map((e) => [e.fieldId, e]));
    assert.equal(entryMap.get('PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank')?.value, 10_00_000);
    assert.equal(entryMap.get('PARTA_PL.PersumptiveInc44AD.GrsTrnOverBank')?.parentGateDomId, 'PARTA_PL.PARTA_PL_Gr269_edit');
    assert.equal(entryMap.get('PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD6Per')?.value, 60_000);
    assert.equal(entryMap.get('PARTA_PL.PersumptiveInc44AD.GrsTotalTrnOverInCash')?.value, 5_00_000);
    assert.equal(entryMap.get('PARTA_PL.PersumptiveInc44AD.PersumptiveInc44AD8Per')?.value, 40_000);
    assert.equal(entryMap.has('PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD'), false);
    assert.equal(entryMap.get('Schedule80C.Schedule80CDtls.0.Amount')?.addGateDomId, 'Schedule80C.Schedule80CDtls_add_lbl');
    assert.equal(
      entryMap.get('Schedule80D.Sec80DSelfFamSrCtznHealth.Sec80DSelfFamHIDtls.PrevHlthChckUpSlfFam')?.value,
      5_000,
    );
    assert.ok(entryMap.has('ScheduleFA.DtlsForiegnBank.0.PeakBalanceDuringPeriod'));
    assert.ok(entryMap.has('ScheduleFA.DtlsForeignEquityDebtInterest.0.ClosingBalance'));
    assert.equal(entryMap.get('ScheduleAL.ImmovableDetails.0.Amount')?.addGateDomId, 'ScheduleAL.ImmovableDetails_add_lbl');
    assert.equal(entryMap.get('ScheduleTCS.TCS.0.AmtTCSClaimedThisYear')?.addGateDomId, 'ScheduleTCS.TCS_add_lbl');
  });

  it('allows DateRange quarterly dividend and PercentageShare numeric inputs and traverses parent-to-child gates in order', async () => {
    const files = buildExtensionPackageFiles();
    const contentJs = String(files.find((f) => f.path === 'contentScript.js')!.content);

    const sliceBetween = (src: string, startMarker: string, endMarker: string) => {
      const s = src.indexOf(startMarker);
      const e = src.indexOf(endMarker, s);
      assert.ok(s >= 0 && e > s, `Failed slicing contentScript.js from ${startMarker} to ${endMarker}`);
      return src.slice(s, e);
    };

    // 1. Verify isNonNumericInputMetadata allows DateRange & PercentageShare while still rejecting real date/ISIN/TAN fields
    const metaApi = new Function(
      'const CR_CHAR = String.fromCharCode(13); const LF_CHAR = String.fromCharCode(10); const TAB_CHAR = String.fromCharCode(9); const NBSP_CHAR = String.fromCharCode(160);' +
        sliceBetween(contentJs, 'function normalizeText(value)', 'function stripNonNumericText(value)') +
        sliceBetween(contentJs, 'function escapeRegExp(str)', 'function buildDynamicScheduleMap(') +
        sliceBetween(contentJs, 'const NON_NUMERIC_META_TERMS =', 'const MONTH_MAP =') +
        sliceBetween(contentJs, 'function isNonNumericInputMetadata(el, extraLabelBlob)', 'function isSafeEditableControl(el)') +
        'return { isNonNumericInputMetadata };',
    )() as { isNonNumericInputMetadata: (el: Record<string, unknown>, extra: string) => boolean };

    assert.equal(
      metaApi.isNonNumericInputMetadata(
        { id: 'ScheduleOS.IncOthThanOwnRaceHorse.DividendInc.DateRange.Up16Of9To15Of12', name: '', placeholder: '', getAttribute: () => null },
        'Dividend Date Range Q3',
      ),
      false,
    );
    assert.equal(
      metaApi.isNonNumericInputMetadata(
        { id: 'SaleofLandBuildDtls.0.TrnsfImmblPrprtyDtls.0.PercentageShare', name: '', placeholder: '', getAttribute: () => null },
        'Property Buyer Percentage Share',
      ),
      false,
    );
    assert.equal(
      metaApi.isNonNumericInputMetadata(
        { id: 'ScheduleVDA.ScheduleVDADtls.0.DateofAcquisition_input', name: '', placeholder: 'DD-MMM-YYYY', getAttribute: () => null },
        'Date of Acquisition',
      ),
      true,
    );
    assert.equal(
      metaApi.isNonNumericInputMetadata(
        { id: 'Schedule112A.Schedule112ADtls.0.ISINCode', name: '', placeholder: '', getAttribute: () => null },
        'ISIN Code',
      ),
      true,
    );

    // 2. Verify parentGateDomId -> addGateDomId click order in fillActivePage()
    const clickedIds: string[] = [];
    let stage = 0;

    type GateEl = {
      tagName: string;
      id: string;
      name: string;
      type: string;
      value: string;
      readOnly: boolean;
      disabled: boolean;
      role: string;
      className: string;
      attrs: Record<string, string>;
      parentElement: GateEl | null;
      children: GateEl[];
      ownText: string;
      style: Record<string, string>;
      readonly innerText: string;
      readonly textContent: string;
      getAttribute(n: string): string | null;
      getBoundingClientRect(): { width: number; height: number };
      contains(o: GateEl | null): boolean;
      matches(sel: string): boolean;
      closest(sel: string): GateEl | null;
      querySelectorAll(sel: string): GateEl[];
      querySelector(sel: string): GateEl | null;
      appendChild(c: GateEl): GateEl;
      focus(): void;
      blur(): void;
      dispatchEvent(): boolean;
      click(): void;
      scrollIntoView(): void;
    };

    const makeEl = (
      tag: string,
      opts: { id?: string; name?: string; text?: string; value?: string; attrs?: Record<string, string>; onClick?: () => void } = {},
    ): GateEl => {
      const el: GateEl = {
        tagName: tag.toUpperCase(),
        id: opts.id || '',
        name: opts.name || '',
        type: 'text',
        value: opts.value || '',
        readOnly: false,
        disabled: false,
        role: '',
        className: '',
        attrs: opts.attrs || {},
        parentElement: null,
        children: [],
        ownText: opts.text || '',
        style: {},
        get innerText(): string {
          return this.children.length === 0 ? this.ownText : [this.ownText, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' ');
        },
        get textContent(): string {
          return this.innerText;
        },
        getAttribute(n: string) {
          if (n === 'id') return this.id || null;
          if (n === 'name') return this.name || null;
          return this.attrs[n] ?? null;
        },
        getBoundingClientRect: () => ({ width: 120, height: 32 }),
        contains(o) {
          return Boolean(o && (o === this || this.children.some((c) => c.contains(o))));
        },
        matches(sel) {
          return sel.split(',').map((s) => s.trim()).filter(Boolean).some((p) => {
            if (p.startsWith('#')) return this.id === p.slice(1);
            const am = p.match(/^([a-z]+)\[id\$="([^"]+)"\]$/i);
            if (am) return this.tagName === am[1].toUpperCase() && this.id.endsWith(am[2]);
            const ap = p.match(/^\[([a-z-]+)="([^"]+)"\]$/i);
            if (ap) return this.getAttribute(ap[1]) === ap[2];
            const apr = p.match(/^\[([a-z-]+)\]$/i);
            if (apr) return this.getAttribute(apr[1]) !== null;
            return this.tagName === p.toUpperCase();
          });
        },
        closest(sel) {
          let cur: GateEl | null = this;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        querySelectorAll(sel) {
          const out: GateEl[] = [];
          const walk = (n: GateEl) => {
            for (const c of n.children) {
              if (c.matches(sel)) out.push(c);
              walk(c);
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel) {
          return this.querySelectorAll(sel)[0] || null;
        },
        appendChild(c) {
          c.parentElement = this;
          this.children.push(c);
          return c;
        },
        focus() {},
        blur() {},
        dispatchEvent: () => true,
        click() {
          if (this.id) clickedIds.push(this.id);
          if (opts.onClick) opts.onClick();
        },
        scrollIntoView() {},
      };
      return el;
    };

    const body = makeEl('body');
    const parentGate = makeEl('button', {
      id: 'PARTA_PL.PARTA_PL_Gr293_edit',
      text: 'Edit',
      onClick: () => {
        if (stage === 0) {
          stage = 1;
          body.appendChild(
            makeEl('input', {
              id: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
              name: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
            }),
          );
          body.appendChild(
            makeEl('input', {
              id: 'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
              name: 'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
            }),
          );
          body.appendChild(
            makeEl('input', {
              id: 'PARTA_PL.PersumptiveInc44ADA.GrsReceipt',
              name: 'PARTA_PL.PersumptiveInc44ADA.GrsReceipt',
            }),
          );
          body.appendChild(
            makeEl('input', {
              id: 'PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD',
              name: 'PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD',
            }),
          );
        }
      },
    });
    body.appendChild(parentGate);

    const unsigned = {
      magic: BRIDGE_MAGIC,
      version: 1 as const,
      timestamp: new Date().toISOString(),
      profileName: 'GATE_TEST',
      itrForm: 'ITR-3',
      formCode: 'ITR-3' as const,
      regime: 'new' as const,
      optingOutNewRegime: 'No' as const,
      activeScheduleCount: 1,
      entries: [
        {
          fieldId: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
          label: 'PARTA_PL 44ADA Gross Receipts (Bank / Digital)',
          value: 4500000,
          fieldType: 'currency' as const,
          sectionHint: 'PARTA_PL',
          scheduleKey: 'profitLoss' as const,
          parentGateDomId: 'PARTA_PL.PARTA_PL_Gr293_edit',
        },
        {
          fieldId: 'PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA',
          label: 'PARTA_PL 44ADA Presumptive Income',
          value: 2250000,
          fieldType: 'currency' as const,
          sectionHint: 'PARTA_PL',
          scheduleKey: 'profitLoss' as const,
          parentGateDomId: 'PARTA_PL.PARTA_PL_Gr293_edit',
        },
      ],
      scheduleDirectives: [
        {
          scheduleKey: 'profitLoss' as const,
          itdScheduleName: 'PARTA_PL',
          angularRoute: 'parta_pl',
          mode: 'populated' as const,
          confirmRequired: true,
          addGateDomIds: ['PARTA_PL.PARTA_PL_Gr293_edit'],
        },
      ],
      schedules: buildSignedAutofillPayload(createEmptyTaxState(), calculateTaxes(createEmptyTaxState()), 'T').schedules,
    };
    const signed = { ...unsigned, checksum: computePayloadChecksum(unsigned) };

    const chromeStore: Record<string, unknown> = {
      TAX_CALC_ITD_PAYLOAD_V5: { rawJson: JSON.stringify(signed), syncedAt: Date.now(), source: 'test' },
    };
    const sessionStore: Record<string, string> = {};
    const fakeWindow = {
      location: {
        href: 'https://eportal.incometax.gov.in/iec/foservices/#/foreturns-ay26/fo-itr3-ay2026/parta_pl',
        hash: '#/foreturns-ay26/fo-itr3-ay2026/parta_pl',
        pathname: '/iec/foservices/',
      },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    };
    const fakeDocument = {
      body,
      documentElement: body,
      getElementById: (id: string) => body.querySelector('#' + id),
      querySelector: (sel: string) => body.querySelector(sel),
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    };
    const fakeChrome = {
      storage: {
        local: {
          set: async (obj: Record<string, unknown>) => Object.assign(chromeStore, obj),
          get: async (key: string) => ({ [key]: chromeStore[key] }),
        },
      },
    };
    const fakeSessionStorage = {
      getItem: (k: string) => sessionStore[k] ?? null,
      setItem: (k: string, v: string) => { sessionStore[k] = v; },
    };

    const instrumentedContentJs = contentJs.replace(
      /\n\s*loadTrace\(\);[\s\S]*\}\)\(\);?\s*$/,
      '\n  return { fillActivePage, isReadonlyFormulaField, isActiveEmptyScheduleKey, findSaveButtonResolution };\n})();',
    );
    assert.ok(
      instrumentedContentJs.includes('return { fillActivePage, isReadonlyFormulaField, isActiveEmptyScheduleKey, findSaveButtonResolution };'),
      'Failed instrumenting contentScript.js startup block',
    );

    const api = new Function(
      'window',
      'document',
      'chrome',
      'sessionStorage',
      'localStorage',
      'setTimeout',
      'clearTimeout',
      'MutationObserver',
      'return ' + instrumentedContentJs,
    )(
      { ...fakeWindow, addEventListener: () => {} },
      fakeDocument,
      fakeChrome,
      fakeSessionStorage,
      fakeSessionStorage,
      (fn: () => void) => { fn(); return 1; },
      () => {},
      class { observe() {} disconnect() {} },
    ) as {
      fillActivePage: (dryRun: boolean, overridePayload: unknown) => Promise<{ readbackVerifiedCount: number; wroteCount: number; status: string }>;
      isReadonlyFormulaField: (el: unknown) => boolean;
      isActiveEmptyScheduleKey: (k: string) => boolean;
      findSaveButtonResolution: (k: string | null) => { btn: unknown };
    };

    const fillRes = await api.fillActivePage(false, signed);
    assert.deepEqual(clickedIds, ['PARTA_PL.PARTA_PL_Gr293_edit']);
    assert.equal(fillRes.wroteCount, 2);
    assert.equal(fillRes.readbackVerifiedCount, 2);
    assert.equal(fillRes.status, 'verified');
    assert.equal(body.querySelector('#PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA')?.value, '4500000');
    assert.equal(body.querySelector('#PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA')?.value, '2250000');
    assert.equal(api.isReadonlyFormulaField(body.querySelector('#PARTA_PL.PersumptiveInc44ADA.GrsReceipt')), true);
    assert.equal(api.isReadonlyFormulaField(body.querySelector('#PARTA_PL.PersumptiveInc44AD.TotPersumptiveInc44AD')), true);
    assert.equal(api.isReadonlyFormulaField(body.querySelector('#PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA')), false);
    assert.equal(api.isReadonlyFormulaField(body.querySelector('#PARTA_PL.PersumptiveInc44ADA.TotPersumptiveInc44ADA')), false);
    assert.equal(api.isActiveEmptyScheduleKey('ScheduleEI'), true);
    assert.equal(api.isActiveEmptyScheduleKey('ScheduleFSI'), true);
    assert.equal(api.isActiveEmptyScheduleKey('ScheduleTR'), true);
  });

  it('emits proactive 44ADA/44AD business codes, PartA_GEN2 under regime, and ITR-1/ITR-4 OptOutNewTaxRegime', () => {
    const itr3 = createEmptyTaxState();
    itr3.business.grossReceipts44ADA = 45_00_000;
    itr3.business.profitPercent44ADA = 50;
    itr3.business.digitalReceipts44AD = 10_00_000;
    itr3.business.cashReceipts44AD = 5_00_000;
    itr3.business.fnoNetPnl = -25_000;
    itr3.business.businessCode = '14002';
    itr3.business.tradeName = 'ACME STUDIO';
    itr3.business.businessDescription = 'Design & Software Consulting';
    const itr3Payload = buildSignedAutofillPayload(itr3, calculateTaxes(itr3), 'ITR3_BIZ_CODES');
    assert.equal(verifySignedPayload(itr3Payload).ok, true);
    const m3 = new Map((itr3Payload.entries ?? []).map((e) => [e.fieldId, e]));

    assert.equal(m3.get('PartA_GEN2.NatOfBus.NatureOfBusiness.1.Code')?.scheduleKey, 'regime');
    assert.equal(m3.get('PartA_GEN2.NatOfBus.NatureOfBusiness.1.TradeName1')?.scheduleKey, 'regime');
    assert.equal(m3.get('PartA_GEN2.NatOfBus.NatureOfBusiness.1.Description')?.scheduleKey, 'regime');

    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.Code')?.value, '14002');
    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.Code')?.fieldType, 'select');
    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.Code')?.addGateDomId, 'PARTA_PL.NatOfBus44ADA_add_another');
    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.Code')?.parentGateDomId, 'PARTA_PL.PARTA_PL_Gr293_edit');
    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.TradeName1')?.value, 'ACME STUDIO');
    assert.equal(m3.get('PARTA_PL.NatOfBus44ADA.0.Description')?.value, 'Design & Software Consulting');

    assert.equal(m3.get('PARTA_PL.NatOfBus44AD.0.Code')?.value, '14002');
    assert.equal(m3.get('PARTA_PL.NatOfBus44AD.0.Code')?.addGateDomId, 'PARTA_PL.NatOfBus44AD_add_another');
    assert.equal(m3.get('PARTA_PL.NatOfBus44AD.0.Code')?.parentGateDomId, 'PARTA_PL.PARTA_PL_Gr269_edit');

    const itr4 = createEmptyTaxState();
    itr4.business.grossReceipts44ADA = 18_00_000;
    itr4.business.profitPercent44ADA = 50;
    itr4.business.digitalReceipts44AD = 6_00_000;
    itr4.business.cashReceipts44AD = 2_00_000;
    const itr4Payload = buildSignedAutofillPayload(itr4, calculateTaxes(itr4), 'ITR4_BIZ_CODES');
    assert.equal(verifySignedPayload(itr4Payload).ok, true);
    const m4 = new Map((itr4Payload.entries ?? []).map((e) => [e.fieldId, e]));
    assert.equal(m4.get('Personal_Information.EmployerCategory_select')?.scheduleKey, 'regime');
    assert.equal(m4.get('Personal_Information.FilingStatus.TaxRegimeDetails.Form10IEAEarlierAYOldRegime')?.fieldType, 'radio');
    assert.equal(m4.get('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.CodeADA_select')?.fieldType, 'select');
    assert.equal(
      m4.get('Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA.0.CodeADA_select')?.addGateDomId,
      'Gross_Total_Income.Income_From_BP.P44ADAObject.NatOfBus44ADA_add_another',
    );
    assert.equal(m4.get('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.CodeAD_select')?.fieldType, 'select');
    assert.equal(
      m4.get('Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD.0.CodeAD_select')?.addGateDomId,
      'Gross_Total_Income.Income_From_BP.P44ADObject.NatOfBus44AD_add_another',
    );

    const itr1 = createEmptyTaxState();
    itr1.employers[0].basicDa = 12_00_000;
    const itr1Payload = buildSignedAutofillPayload(itr1, calculateTaxes(itr1), 'ITR1_REGIME');
    assert.equal(
      (itr1Payload.entries ?? []).find((e) => e.fieldId === 'Personal_Information.EmployerCategory_select')?.scheduleKey,
      'regime',
    );
  });

  it('self-heals 44ADA business code, mandatory fields, cross-schedule redirects, single-retry guard, skip-and-continue, and top-to-bottom routing', async () => {
    const files = buildExtensionPackageFiles();
    const contentJs = String(files.find((f) => f.path === 'contentScript.js')!.content);
    const instrumentedContentJs = contentJs.replace(
      /\n\s*loadTrace\(\);[\s\S]*\}\)\(\);?\s*$/,
      '\n  return { attemptSelfHealFromValidationError, attemptUniversalOnScreenRecovery, runAutoPilotStep, filterEntriesForSchedule, readQueueState, writeQueueState };\n})();',
    );
    assert.ok(instrumentedContentJs.includes('return { attemptSelfHealFromValidationError'));

    type MockEl = {
      tagName: string;
      id: string;
      name: string;
      type: string;
      value: string;
      readOnly: boolean;
      disabled: boolean;
      required: boolean;
      role: string;
      className: string;
      attrs: Record<string, string>;
      options?: Array<{ value: string; text: string; selected?: boolean }>;
      parentElement: MockEl | null;
      children: MockEl[];
      ownText: string;
      style: Record<string, string>;
      readonly innerText: string;
      readonly textContent: string;
      visible: boolean;
      getAttribute(n: string): string | null;
      hasAttribute(n: string): boolean;
      getBoundingClientRect(): { width: number; height: number };
      contains(o: MockEl | null): boolean;
      matches(sel: string): boolean;
      closest(sel: string): MockEl | null;
      querySelectorAll(sel: string): MockEl[];
      querySelector(sel: string): MockEl | null;
      appendChild(c: MockEl): MockEl;
      remove(): void;
      focus(): void;
      blur(): void;
      dispatchEvent(): boolean;
      click(): void;
      scrollIntoView(): void;
    };

    const makeHarness = (initialHash: string, startState: Record<string, unknown> = {}) => {
      const clickedIds: string[] = [];
      const clickedTexts: string[] = [];
      const makeEl = (
        tag: string,
        opts: {
          id?: string;
          name?: string;
          type?: string;
          role?: string;
          className?: string;
          text?: string;
          value?: string;
          required?: boolean;
          visible?: boolean;
          attrs?: Record<string, string>;
          options?: Array<{ value: string; text: string; selected?: boolean }>;
          style?: Record<string, string>;
          onClick?: () => void;
        } = {},
      ): MockEl => {
        const el: MockEl = {
          tagName: tag.toUpperCase(),
          id: opts.id || '',
          name: opts.name || '',
          type: opts.type || 'text',
          value: opts.value || '',
          readOnly: false,
          disabled: false,
          required: Boolean(opts.required),
          role: opts.role || '',
          className: opts.className || '',
          attrs: opts.attrs || {},
          options: opts.options,
          parentElement: null,
          children: [],
          ownText: opts.text || '',
          style: opts.style || {},
          visible: opts.visible !== false,
          get innerText(): string {
            return this.children.length === 0 ? this.ownText : [this.ownText, ...this.children.map((c) => c.innerText)].filter(Boolean).join(' ');
          },
          get textContent(): string {
            return this.innerText;
          },
          getAttribute(n: string) {
            if (n === 'id') return this.id || null;
            if (n === 'name') return this.name || null;
            if (n === 'role') return this.role || null;
            if (n === 'type') return this.type || null;
            if (n === 'class') return this.className || null;
            if (n === 'required') return this.required ? 'true' : (this.attrs.required ?? null);
            return this.attrs[n] ?? null;
          },
          hasAttribute(n: string) {
            return this.getAttribute(n) !== null;
          },
          getBoundingClientRect() {
            return this.visible ? { width: 120, height: 32 } : { width: 0, height: 0 };
          },
          contains(o) {
            return Boolean(o && (o === this || this.children.some((c) => c.contains(o))));
          },
          matches(sel) {
            return sel.split(',').map((s) => s.trim()).filter(Boolean).some((part) => {
              // Handle simple class/attr/id/tag combinations
              let rem = part;
              const tagMatch = rem.match(/^([a-z0-9-]+)/i);
              if (tagMatch) {
                if (this.tagName !== tagMatch[1].toUpperCase()) return false;
                rem = rem.slice(tagMatch[1].length);
              }
              const idMatches = [...rem.matchAll(/#([^.[\s]+)/g)];
              for (const im of idMatches) {
                if (this.id !== im[1]) return false;
              }
              rem = rem.replace(/#([^.[\s]+)/g, '');
              const clsMatches = [...rem.matchAll(/\.([^.[\s]+)/g)];
              const ownClasses = this.className.split(/\s+/).filter(Boolean);
              for (const cm of clsMatches) {
                if (!ownClasses.includes(cm[1])) return false;
              }
              rem = rem.replace(/\.([^.[\s]+)/g, '');
              const attrMatches = [...rem.matchAll(/\[([a-z0-9-]+)(?:([*$^]?=)"([^"]*)")?\]/gi)];
              for (const am of attrMatches) {
                const av = this.getAttribute(am[1]);
                if (!am[2]) {
                  if (av === null) return false;
                } else if (am[2] === '=') {
                  if (av !== am[3]) return false;
                } else if (am[2] === '$=') {
                  if (!av || !av.endsWith(am[3])) return false;
                } else if (am[2] === '^=') {
                  if (!av || !av.startsWith(am[3])) return false;
                } else if (am[2] === '*=') {
                  if (!av || !av.includes(am[3])) return false;
                }
              }
              rem = rem.replace(/\[[^\]]+\]/g, '');
              return rem.trim() === '';
            });
          },
          closest(sel) {
            let cur: MockEl | null = this;
            while (cur) {
              if (cur.matches(sel)) return cur;
              cur = cur.parentElement;
            }
            return null;
          },
          querySelectorAll(sel) {
            const out: MockEl[] = [];
            const walk = (n: MockEl) => {
              for (const c of n.children) {
                if (c.matches(sel)) out.push(c);
                walk(c);
              }
            };
            walk(this);
            return out;
          },
          querySelector(sel) {
            return this.querySelectorAll(sel)[0] || null;
          },
          appendChild(c) {
            c.parentElement = this;
            this.children.push(c);
            return c;
          },
          remove() {
            if (this.parentElement) {
              this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
              this.parentElement = null;
            }
          },
          focus() {},
          blur() {},
          dispatchEvent: () => true,
          click() {
            if (this.id) clickedIds.push(this.id);
            clickedTexts.push(this.innerText);
            if (opts.onClick) opts.onClick();
          },
          scrollIntoView() {},
        };
        return el;
      };

      const body = makeEl('body');
      const chromeStore: Record<string, unknown> = { ...startState };
      const sessionStore: Record<string, string> = {};
      const loc = {
        href: 'https://eportal.incometax.gov.in/iec/foservices/' + initialHash,
        hash: initialHash,
        pathname: '/iec/foservices/',
      };
      const fakeWindow = {
        location: loc,
        addEventListener: () => {},
        getComputedStyle: (el: MockEl) => ({
          display: el.visible ? 'block' : 'none',
          visibility: el.visible ? 'visible' : 'hidden',
          opacity: el.visible ? '1' : '0',
          color: el.style.color || 'rgb(33, 37, 41)',
        }),
      };
      const findById = (node: MockEl, targetId: string): MockEl | null => {
        for (const c of node.children) {
          if (c.id === targetId) return c;
          const hit = findById(c, targetId);
          if (hit) return hit;
        }
        return null;
      };
      const fakeDocument = {
        body,
        documentElement: body,
        getElementById: (id: string) => findById(body, id),
        querySelector: (sel: string) => body.querySelector(sel),
        querySelectorAll: (sel: string) => body.querySelectorAll(sel),
      };
      const fakeChrome = {
        storage: {
          local: {
            set: async (obj: Record<string, unknown>) => Object.assign(chromeStore, obj),
            get: async (key: string) => ({ [key]: chromeStore[key] }),
          },
        },
      };
      const fakeSessionStorage = {
        getItem: (k: string) => sessionStore[k] ?? null,
        setItem: (k: string, v: string) => { sessionStore[k] = v; },
      };

      const api = new Function(
        'window', 'document', 'chrome', 'sessionStorage', 'localStorage',
        'setTimeout', 'clearTimeout', 'MutationObserver',
        'return ' + instrumentedContentJs,
      )(
        fakeWindow, fakeDocument, fakeChrome, fakeSessionStorage, fakeSessionStorage,
        (fn: () => void) => { fn(); return 1; },
        () => {},
        class { observe() {} disconnect() {} },
      ) as {
        attemptSelfHealFromValidationError: (err: string, payload: unknown) => Promise<{ recovered: boolean; redirected?: boolean; toToken?: string; reason?: string; bannerText?: string }>;
        attemptUniversalOnScreenRecovery: (payload: unknown, info: Record<string, unknown>) => Promise<{ recovered: boolean; redirected?: boolean; toToken?: string; reason?: string; bannerText?: string }>;
        runAutoPilotStep: (payload: unknown) => Promise<{ ok: boolean; skipped?: boolean; alreadyCompleted?: boolean; incomplete?: boolean; message: string; queueState: Record<string, unknown> }>;
        filterEntriesForSchedule: (entries: unknown[], key: string) => Array<{ fieldId: string }>;
        readQueueState: () => Record<string, unknown>;
        writeQueueState: (q: Record<string, unknown>) => void;
      };

      return { api, body, makeEl, clickedIds, clickedTexts, chromeStore, loc };
    };

    const makeSigned = (entries: Array<Record<string, unknown>>, directives: Array<Record<string, unknown>> = []) => {
      const unsigned = {
        magic: BRIDGE_MAGIC,
        version: 1 as const,
        timestamp: new Date().toISOString(),
        profileName: 'HEAL_TEST',
        itrForm: 'ITR-3',
        formCode: 'ITR-3' as const,
        regime: 'new' as const,
        optingOutNewRegime: 'No' as const,
        activeScheduleCount: 1,
        entries,
        scheduleDirectives: directives,
        schedules: buildSignedAutofillPayload(createEmptyTaxState(), calculateTaxes(createEmptyTaxState()), 'T').schedules,
      };
      return { ...unsigned, checksum: computePayloadChecksum(unsigned) };
    };

    // Scenario 2: 44ADA Business Code self-heal opens gate, selects code, retries Save, clears banner
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl/parta_pl-parta_pl_gr293');
      const banner = h.makeEl('div', {
        className: 'alert-danger',
        text: 'Please select Business code from the drop down in schedule Profit and Loss A/c in 44ADA',
      });
      let selectEl: MockEl | null = null;
      const gate = h.makeEl('button', {
        id: 'PARTA_PL.NatOfBus44ADA_add_another',
        text: 'Add Another',
        onClick: () => {
          if (!selectEl) {
            selectEl = h.makeEl('select', {
              id: 'PARTA_PL.NatOfBus44ADA.0.Code',
              name: 'PARTA_PL.NatOfBus44ADA.0.Code',
              options: [
                { value: '', text: 'Select' },
                { value: '14001', text: '14001 - Software Consultancy' },
              ],
            });
            h.body.appendChild(selectEl);
          }
        },
      });
      const saveBtn = h.makeEl('button', {
        id: 'PARTA_PL_Gr293_save',
        text: 'Save',
        onClick: () => {
          if (selectEl && selectEl.value === '14001') {
            banner.remove();
          }
        },
      });
      h.body.appendChild(banner);
      h.body.appendChild(gate);
      h.body.appendChild(saveBtn);

      const signed = makeSigned([
        {
          fieldId: 'PARTA_PL.NatOfBus44ADA.0.Code',
          label: '44ADA Business Code',
          value: '14001',
          fieldType: 'select',
          sectionHint: 'PARTA_PL',
          scheduleKey: 'profitLoss',
          addGateDomId: 'PARTA_PL.NatOfBus44ADA_add_another',
          parentGateDomId: 'PARTA_PL.PARTA_PL_Gr293_edit',
        },
      ]);
      const res = await h.api.attemptSelfHealFromValidationError(banner.innerText, signed);
      assert.equal(res.recovered, true);
      assert.ok(h.clickedIds.includes('PARTA_PL.NatOfBus44ADA_add_another'));
      assert.ok(h.clickedIds.includes('PARTA_PL_Gr293_save'));
      assert.equal((selectEl as MockEl | null)?.value, '14001');
      assert.equal(h.body.querySelectorAll('.alert-danger').length, 0);
    }

    // Scenario 3 (Test A): Generic mandatory field auto-heal fills PinCode from payload & retries Save
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/partagen1');
      const banner = h.makeEl('div', { className: 'alert-danger', text: 'Please enter Pin Code' });
      const pinInput = h.makeEl('input', {
        id: 'PartA_GEN1.PersonalInfo.Address.PinCode',
        name: 'PinCode',
        attrs: { 'aria-required': 'true', 'aria-label': 'Pin Code' },
      });
      const saveBtn = h.makeEl('button', {
        id: 'PartA_GEN1_save',
        text: 'Save',
        onClick: () => {
          if (pinInput.value === '560001') banner.remove();
        },
      });
      h.body.appendChild(banner);
      h.body.appendChild(pinInput);
      h.body.appendChild(saveBtn);

      const signed = makeSigned([
        { fieldId: 'PartA_GEN1.PersonalInfo.Address.PinCode', label: 'Pin Code', value: '560001', fieldType: 'text', sectionHint: 'PartA_GEN1', scheduleKey: 'regime' },
      ]);
      const res = await h.api.attemptUniversalOnScreenRecovery(signed, { scheduleKey: 'PartA_GEN1', bannerText: 'Please enter Pin Code', retrySave: true });
      assert.equal(res.recovered, true);
      assert.equal(pinInput.value, '560001');
      assert.ok(h.clickedIds.includes('PartA_GEN1_save'));
    }

    // Scenario 4 (Test B): Cross-schedule prerequisite redirect queues partagen1 & clicks PARTA_PL_back
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl');
      h.api.writeQueueState({ isRunning: true, attemptedCardKeys: ['partageneralinformation', 'partapl'] });
      const backBtn = h.makeEl('button', { id: 'PARTA_PL_back', text: 'Back' });
      h.body.appendChild(backBtn);

      const signed = makeSigned([]);
      const res = await h.api.attemptUniversalOnScreenRecovery(signed, {
        scheduleKey: 'PARTA_PL',
        bannerText: 'Please select Nature of Business in Part A - GEN2',
        retrySave: true,
      });
      assert.equal(res.redirected, true);
      assert.equal(res.toToken, 'partagen1');
      const q = h.api.readQueueState();
      assert.deepEqual(q.priorityScheduleTokens, ['partagen1']);
      assert.deepEqual(q.attemptedCardKeys, ['partapl']);
      assert.ok(h.clickedIds.includes('PARTA_PL_back'));
    }

    // Scenario 5 (Test C): Single-retry loop guard halts with incomplete_blocked & exact banner message when no _back button exists
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl');
      h.api.writeQueueState({ isRunning: true });
      const banner = h.makeEl('div', { className: 'alert-danger', text: 'Mandatory schedule mismatch on portal' });
      const saveBtn = h.makeEl('button', { id: 'PARTA_PL_save', text: 'Save' });
      const input = h.makeEl('input', { id: 'PARTA_PL.TestVal', name: 'PARTA_PL.TestVal' });
      h.body.appendChild(banner);
      h.body.appendChild(input);
      h.body.appendChild(saveBtn);

      const signed = makeSigned([
        { fieldId: 'PARTA_PL.TestVal', label: 'Test Val', value: 100, fieldType: 'currency', sectionHint: 'PARTA_PL', scheduleKey: 'profitLoss' },
      ]);
      const stepRes = await h.api.runAutoPilotStep(signed);
      assert.equal(stepRes.ok, false);
      assert.equal(stepRes.queueState.runOutcome, 'incomplete_blocked');
      assert.equal(stepRes.queueState.isRunning, false);
      assert.ok(stepRes.message.includes('Mandatory schedule mismatch on portal'));

      const second = await h.api.attemptUniversalOnScreenRecovery(signed, {
        scheduleKey: 'PARTA_PL',
        bannerText: 'Mandatory schedule mismatch on portal',
        retrySave: true,
      });
      assert.equal(second.recovered, false);
      assert.equal(second.reason, 'already_attempted');
    }

    // Scenario 7: Already-confirmed empty schedules are skipped while active schedules open top-to-bottom starting from PartA-Gen
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary');
      h.api.writeQueueState({ isRunning: true });
      h.body.appendChild(h.makeEl('h1', { text: 'Return Summary' }));

      const makeCard = (title: string, action: string, id: string) => {
        const row = h.makeEl('div', { className: 'summary-card' });
        row.appendChild(h.makeEl('h3', { text: title }));
        const trigger = h.makeEl('span', { id, text: action });
        row.appendChild(trigger);
        h.body.appendChild(row);
        return trigger;
      };
      makeCard('Part A - General Information', 'Provide your confirmation >', 'card-gen');
      makeCard('PartA - Manufacturing Account', 'Modify if required >', 'card-ma');
      makeCard('PartA - Balance Sheet', 'Modify if required >', 'card-bs');
      makeCard('Part A - P & L', 'Modify if required >', 'card-pl');

      const signed = makeSigned(
        [
          { fieldId: 'PartA_GEN2.NatOfBus.NatureOfBusiness.1.Code', label: 'Nature of Business Code', value: '14001', fieldType: 'select', sectionHint: 'PartA_GEN2', scheduleKey: 'regime' },
          { fieldId: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA', label: '44ADA Receipts', value: 1000000, fieldType: 'currency', sectionHint: 'PARTA_PL', scheduleKey: 'profitLoss' },
        ],
        [
          { scheduleKey: 'regime', itdScheduleName: 'PartA_GEN1', angularRoute: 'partagen1', mode: 'populated', confirmRequired: true, addGateDomIds: [] },
          { scheduleKey: 'profitLoss', itdScheduleName: 'PARTA_PL', angularRoute: 'parta_pl', mode: 'populated', confirmRequired: true, addGateDomIds: [] },
        ],
      );
      const r1 = await h.api.runAutoPilotStep(signed);
      assert.equal(r1.ok, true);
      assert.equal(h.clickedIds[0], 'card-gen');

      const r2 = await h.api.runAutoPilotStep(signed);
      assert.equal(r2.ok, true);
      assert.equal(h.clickedIds[1], 'card-pl');

      const r3 = await h.api.runAutoPilotStep(signed);
      assert.equal(r3.ok, true);
      assert.equal(r3.queueState.runOutcome, 'complete');
      assert.equal(h.clickedIds.includes('card-ma'), false);
      assert.equal(h.clickedIds.includes('card-bs'), false);
    }

    // Scenario 8: Unresolvable error with _back button skips schedule, continues running, and completes with skips
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl');
      h.api.writeQueueState({ isRunning: true });
      const banner = h.makeEl('div', { className: 'alert-danger', text: 'Mandatory field validation error' });
      const saveBtn = h.makeEl('button', { id: 'PARTA_PL_save', text: 'Save' });
      const backBtn = h.makeEl('button', { id: 'PARTA_PL_back', text: 'Back' });
      const input = h.makeEl('input', { id: 'PARTA_PL.TestVal', name: 'PARTA_PL.TestVal' });
      h.body.appendChild(banner);
      h.body.appendChild(input);
      h.body.appendChild(saveBtn);
      h.body.appendChild(backBtn);

      const signed = makeSigned([
        { fieldId: 'PARTA_PL.TestVal', label: 'Test Val', value: 500, fieldType: 'currency', sectionHint: 'PARTA_PL', scheduleKey: 'profitLoss' },
      ]);
      const skipRes = await h.api.runAutoPilotStep(signed);
      assert.equal(skipRes.skipped, true);
      assert.equal(skipRes.queueState.isRunning, true);
      assert.ok(h.clickedIds.includes('PARTA_PL_back'));
      assert.equal((skipRes.queueState.skippedSchedules as Array<{ scheduleKey: string }>).length, 1);

      // Move to Return Summary with all cards already attempted -> completed_with_skips
      h.loc.hash = '#/foreturns-ay26/fo-itr3-ay2026/fo-schedules-summary';
      for (const c of [...h.body.children]) c.remove();
      h.body.appendChild(h.makeEl('h1', { text: 'Return Summary' }));
      const finishRes = await h.api.runAutoPilotStep(signed);
      assert.equal(finishRes.ok, true);
      assert.equal(finishRes.queueState.runOutcome, 'completed_with_skips');
      assert.ok(finishRes.message.includes('1 skipped'));
    }

    // Scenario 9: Already-completed child subform clicks _back instead of re-saving
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl/parta_pl-parta_pl_gr293');
      h.api.writeQueueState({ isRunning: true, childSubformsCompleted: ['PARTA_PL_Gr293'], pendingSubformFill: null });
      h.body.appendChild(h.makeEl('button', { id: 'PARTA_PL_Gr293_save', text: 'Save' }));
      h.body.appendChild(h.makeEl('button', { id: 'PARTA_PL_Gr293_back', text: 'Back' }));

      const res = await h.api.runAutoPilotStep(makeSigned([]));
      assert.equal(res.ok, true);
      assert.equal(res.alreadyCompleted, true);
      assert.ok(h.clickedIds.includes('PARTA_PL_Gr293_back'));
      assert.equal(h.clickedIds.includes('PARTA_PL_Gr293_save'), false);
    }

    // Scenario 10: filterEntriesForSchedule includes entries whose parentGateDomId/addGateDomId matches PARTA_PL_Gr293
    {
      const h = makeHarness('#/foreturns-ay26/fo-itr3-ay2026/parta_pl/parta_pl-parta_pl_gr293');
      const filtered = h.api.filterEntriesForSchedule(
        [
          {
            fieldId: 'PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA',
            label: '44ADA Receipts',
            value: 1000,
            scheduleKey: 'profitLoss',
            parentGateDomId: 'PARTA_PL.PARTA_PL_Gr293_edit',
          },
          {
            fieldId: 'PARTA_PL.NatOfBus44ADA.0.Code',
            label: '44ADA Code',
            value: '14001',
            scheduleKey: 'profitLoss',
            addGateDomId: 'PARTA_PL.NatOfBus44ADA_add_another',
            parentGateDomId: 'PARTA_PL.PARTA_PL_Gr293_edit',
          },
          {
            fieldId: 'ScheduleHP.PropCoOwnedFlg',
            label: 'HP Co-owned',
            value: 'NO',
            scheduleKey: 'houseProperty',
          },
        ],
        'PARTA_PL_Gr293',
      );
      assert.deepEqual(
        filtered.map((e) => e.fieldId),
        ['PARTA_PL.PersumptiveInc44ADA.GrsTrnOverBank44ADA', 'PARTA_PL.NatOfBus44ADA.0.Code'],
      );
    }
  });
});


