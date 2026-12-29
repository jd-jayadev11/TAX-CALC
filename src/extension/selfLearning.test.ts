import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyLearnedSchemaOverlay,
  createEmptyLearnedSchemaStore,
  isFormulaOnlyControl,
  isSafeStructuralToken,
  ITD_PORTAL_OPTION_ALIASES,
  ITD_SCHEMA_REGISTRY,
  mergeLearnedSchemaStores,
  sanitizeLearnedSchemaStore,
} from './itdSchemaRegistry';
import { convertLegacyEntriesToV5 } from './autofillEngine';
import { buildExtensionBundleFiles, EXTENSION_VERSION } from './extensionPackager';
import schemaSyncHandler from '../../api/schema-sync';

function createMockReq(method: string, body?: unknown): IncomingMessage & { body?: unknown } {
  const ee = new EventEmitter() as IncomingMessage & { body?: unknown };
  ee.method = method;
  if (body !== undefined) {
    ee.body = body;
  }
  return ee;
}

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body = '';
  const res = {
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = val;
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    end(chunk?: string) {
      if (chunk) body += chunk;
    },
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
  } as unknown as ServerResponse;

  return {
    res,
    getStatus: () => statusCode,
    getHeaders: () => headers,
    getJson: () => (body ? JSON.parse(body) : null),
  };
}

test('isSafeStructuralToken rejects PII, oversized strings, and forbidden keys', () => {
  assert.equal(isSafeStructuralToken('ABCDE1234F'), false);
  assert.equal(isSafeStructuralToken('abcde1234f'), false);
  assert.equal(isSafeStructuralToken('CHEN12345A'), false);
  assert.equal(isSafeStructuralToken('9876543210'), false);
  assert.equal(isSafeStructuralToken('1234567890123456'), false);
  assert.equal(isSafeStructuralToken('user@example.com'), false);
  assert.equal(isSafeStructuralToken('__proto__'), false);
  assert.equal(isSafeStructuralToken('constructor'), false);
  assert.equal(isSafeStructuralToken('prototype'), false);
  assert.equal(isSafeStructuralToken('a'.repeat(181)), false);
  assert.equal(isSafeStructuralToken(''), false);

  assert.equal(isSafeStructuralToken('Gross_Total_Income.ITR1_IncomeDeductions.Income_From_Salary.Salary'), true);
  assert.equal(isSafeStructuralToken('Interest from Saving Bank Account'), true);
  assert.equal(isSafeStructuralToken('ITR2::schedule_cg::SaleConsideration'), true);
});

test('sanitizeLearnedSchemaStore strips PII entries and mergeLearnedSchemaStores resolves conflicts', () => {
  const dirty = {
    version: '5.3.0',
    updatedAt: '2026-12-01T00:00:00.000Z',
    fields: {
      'ITR1::gti::Salary': { domId: 'Gross_Total_Income.Salary', labelHint: 'Salary 17(1)', hits: 3, updatedAt: '2026-12-01T00:00:00.000Z' },
      'ITR1::pinfo::ABCDE1234F': { domId: 'bad.pan.key', hits: 99, updatedAt: '2026-12-02T00:00:00.000Z' },
      'ITR1::pinfo::Email': { domId: 'test@example.com', hits: 99, updatedAt: '2026-12-02T00:00:00.000Z' },
    },
    options: {
      'Sel1::fd interest': { optionLabel: 'Interest from Deposit(Bank/Post Office/Cooperative Society)', hits: 2, updatedAt: '2026-12-01T00:00:00.000Z' },
      'Sel2::phone': { optionLabel: '9876543210', hits: 5, updatedAt: '2026-12-01T00:00:00.000Z' },
    },
    gates: {
      'ITR1::Tax_Paid.TDSonSalaries.TDSonSalary': { workingGateId: 'Tax_Paid.TDSonSalaries.TDSonSalary_add_another', openMode: 'DIRECT', hits: 2, updatedAt: '2026-12-01T00:00:00.000Z' },
    },
    formulaDomIds: ['Computed.FieldA', 'CHEN12345A'],
  };

  const sanitized = sanitizeLearnedSchemaStore(dirty);
  assert.equal(Object.keys(sanitized.fields).length, 1);
  assert.equal(Object.keys(sanitized.options).length, 1);
  assert.equal(Object.keys(sanitized.gates).length, 1);
  assert.deepEqual(sanitized.formulaDomIds, ['Computed.FieldA']);

  const incoming = {
    version: '5.3.0',
    updatedAt: '2026-12-05T00:00:00.000Z',
    fields: {
      'ITR1::gti::Salary': { domId: 'Old.LowHits', hits: 1, updatedAt: '2026-12-10T00:00:00.000Z' },
    },
    options: {
      'Sel1::fd interest': { optionLabel: 'Interest from Deposit (Updated)', hits: 2, updatedAt: '2026-12-09T00:00:00.000Z' },
    },
    gates: {
      'ITR1::Tax_Paid.TDSonSalaries.TDSonSalary': { workingGateId: 'Tax_Paid.TDSonSalaries.TDSonSalary_edit', openMode: 'LIST_SUBPAGE', hits: 5, updatedAt: '2026-12-02T00:00:00.000Z' },
    },
    formulaDomIds: ['Computed.FieldB', 'Computed.FieldA'],
  };

  const merged = mergeLearnedSchemaStores(sanitized, incoming);
  assert.equal(merged.fields['ITR1::gti::Salary'].domId, 'Gross_Total_Income.Salary');
  assert.equal(merged.options['Sel1::fd interest'].optionLabel, 'Interest from Deposit (Updated)');
  assert.equal(merged.gates['ITR1::Tax_Paid.TDSonSalaries.TDSonSalary'].workingGateId, 'Tax_Paid.TDSonSalaries.TDSonSalary_edit');
  assert.equal(merged.gates['ITR1::Tax_Paid.TDSonSalaries.TDSonSalary'].openMode, 'LIST_SUBPAGE');
  assert.deepEqual(merged.formulaDomIds, ['Computed.FieldA', 'Computed.FieldB']);
});

test('applyLearnedSchemaOverlay updates registry, aliases, and formulaOnly detection', () => {
  const store = createEmptyLearnedSchemaStore();
  store.fields['ITR2::schedule_cg::CustomField'] = {
    domId: 'ScheduleCG.TestLearnedField',
    labelHint: 'Learned CG Field',
    hits: 2,
    updatedAt: '2026-12-15T00:00:00.000Z',
  };
  store.options['SomeSelect::custom nature'] = {
    optionLabel: 'Exact Portal Label XYZ',
    hits: 3,
    updatedAt: '2026-12-15T00:00:00.000Z',
  };
  store.formulaDomIds = ['ScheduleCG.LearnedComputedTotal'];

  applyLearnedSchemaOverlay(store);
  assert.ok(ITD_SCHEMA_REGISTRY['ScheduleCG.TestLearnedField']);
  assert.equal(ITD_PORTAL_OPTION_ALIASES['custom nature']?.[0], 'Exact Portal Label XYZ');
  assert.equal(isFormulaOnlyControl('ScheduleCG.LearnedComputedTotal'), true);
});

test('convertLegacyEntriesToV5 keeps sectionHint and addGateDomId fallback', () => {
  const out = convertLegacyEntriesToV5([
    {
      fieldId: 'ScheduleBP.Turnover',
      scheduleKey: 'grosstotalincome',
      fieldType: 'currency',
      value: 500000,
      label: 'Gross Turnover',
      sectionHint: '44AD Business',
      addGateDomId: 'ScheduleBP_add_another',
    } as never,
  ]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].labelHints, ['Gross Turnover', '44AD Business']);
  assert.equal(out[0].subformGateId, 'ScheduleBP_add_another');
});

test('api/schema-sync supports OPTIONS, GET, and POST with PII stripping and memory fallback', async () => {
  const optRes = createMockRes();
  await schemaSyncHandler(createMockReq('OPTIONS'), optRes.res);
  assert.equal(optRes.getStatus(), 204);
  assert.equal(optRes.getHeaders()['access-control-allow-origin'], '*');

  const postRes = createMockRes();
  await schemaSyncHandler(
    createMockReq('POST', {
      delta: {
        fields: {
          'ITR4::bp::GrossTurnover': { domId: 'ScheduleBP.GrossTurnover', hits: 4, updatedAt: '2026-12-20T00:00:00.000Z' },
          'ITR4::bp::BadPan': { domId: 'ABCDE1234F', hits: 10, updatedAt: '2026-12-20T00:00:00.000Z' },
        },
        formulaDomIds: ['ScheduleBP.ComputedNetProfit'],
      },
    }),
    postRes.res,
  );
  assert.equal(postRes.getStatus(), 200);
  const postJson = postRes.getJson();
  assert.equal(postJson.ok, true);
  assert.equal(postJson.storageMode, 'memory-fallback');
  assert.equal(postJson.counts.fields, 1);
  assert.equal(postJson.counts.formulaIds, 1);

  const getRes = createMockRes();
  await schemaSyncHandler(createMockReq('GET'), getRes.res);
  assert.equal(getRes.getStatus(), 200);
  const getJson = getRes.getJson();
  assert.equal(getJson.ok, true);
  assert.equal(getJson.store.fields['ITR4::bp::GrossTurnover'].domId, 'ScheduleBP.GrossTurnover');
});

test('extensionPackager builds valid v5.3.0 bundle with background worker and syntax-checked scripts', () => {
  assert.equal(EXTENSION_VERSION, '5.3.0');
  const learned = createEmptyLearnedSchemaStore();
  learned.fields['ITR1::gti::Test'] = {
    domId: 'Gross_Total_Income.Test',
    hits: 2,
    updatedAt: '2026-12-20T00:00:00.000Z',
  };
  const files = buildExtensionBundleFiles(null, learned);
  const byPath = Object.fromEntries(files.map((f) => [f.path, f.content]));

  assert.ok(byPath['manifest.json']);
  assert.ok(byPath['background.js']);
  assert.ok(byPath['popup.html']);
  assert.ok(byPath['popup.js']);
  assert.ok(byPath['contentScript.js']);
  assert.ok(byPath['payload.json']);
  assert.ok(byPath['learnedSchema.json']);

  const manifest = JSON.parse(byPath['manifest.json']);
  assert.equal(manifest.version, '5.3.0');
  assert.equal(manifest.background.service_worker, 'background.js');

  const learnedParsed = JSON.parse(byPath['learnedSchema.json']);
  assert.equal(learnedParsed.fields['ITR1::gti::Test'].domId, 'Gross_Total_Income.Test');

  JSON.parse(byPath['payload.json']);
  assert.doesNotThrow(() => new Function(byPath['background.js']));
  assert.doesNotThrow(() => new Function(byPath['popup.js']));
  assert.doesNotThrow(() => new Function(byPath['contentScript.js']));

  assert.ok(byPath['popup.html'].includes('v5.3.0 SELF-LEARN'));
  assert.ok(byPath['popup.html'].includes('learnedStats'));
  assert.ok(byPath['contentScript.js'].includes('fillPersonalInformation'));
  assert.ok(byPath['contentScript.js'].includes('fillGrossTotalIncome'));
  assert.ok(byPath['contentScript.js'].includes('fillTotalDeductions'));
  assert.ok(byPath['contentScript.js'].includes('fillTaxPaid'));
  assert.ok(byPath['contentScript.js'].includes('fillTaxLiability'));
  assert.ok(byPath['contentScript.js'].includes('runAdaptiveMultiItrPass'));
  assert.ok(byPath['contentScript.js'].includes('PUSH_LEARNED_DELTA'));
});
