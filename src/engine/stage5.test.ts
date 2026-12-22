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

    // Security & V5.0.4 capability checks in extension JS/HTML files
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

    // V5.0.4 Live DOM Introspection Engine & streamlined Shadow DOM HUD checks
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

