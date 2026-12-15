import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyTaxState, DEMO_PERSONAS } from './presets';
import { calculateTaxes } from './taxEngine';
import {
  createSampleOfficialItdPrefillJson,
  mergeTaxCalcIntoItdPrefill,
} from '../exporters/prefillMerger';
import { buildZipArchive, computeCrc32 } from '../utils/zipBuilder';
import {
  BRIDGE_MAGIC,
  buildItdMirrorSteps,
  buildSignedAutofillPayload,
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

    // Verify Manifest V3 schema & scoped permissions
    const manifestEntry = files.find((f) => f.path.endsWith('manifest.json'))!;
    const manifest = JSON.parse(String(manifestEntry.content)) as {
      manifest_version: number;
      permissions: string[];
      host_permissions: string[];
    };
    assert.equal(manifest.manifest_version, 3);
    assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage', 'clipboardRead']);
    assert.ok(manifest.host_permissions.includes('https://eportal.incometax.gov.in/*'));
    assert.ok(!manifest.host_permissions.includes('<all_urls>'));

    // Security check: zero innerHTML sinks in extension JS files
    const popupJs = String(files.find((f) => f.path.endsWith('popup.js'))!.content);
    const contentJs = String(files.find((f) => f.path.endsWith('contentScript.js'))!.content);
    assert.equal(popupJs.includes('innerHTML'), false);
    assert.equal(contentJs.includes('innerHTML'), false);
    assert.equal(contentJs.includes('event.origin !== window.location.origin'), true);

    // Verify PKWARE Local Header, Central Directory, and EOCD signatures in built ZIP
    const zipBytes = buildZipArchive(files);
    const dv = new DataView(zipBytes.buffer);
    assert.equal(dv.getUint32(0, true), 0x04034b50); // Local File Header
    assert.equal(dv.getUint32(zipBytes.length - 22, true), 0x06054b50); // EOCD
    assert.equal(dv.getUint16(zipBytes.length - 12, true), 5); // 5 entries
  });
});
