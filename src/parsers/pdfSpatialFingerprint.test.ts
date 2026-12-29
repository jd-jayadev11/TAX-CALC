import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  buildPdfSpatialProfile,
  findMatchingSpatialCell,
  lookupSpatialCellValue,
} from './pdfSpatialFingerprint';
import {
  __resetLearnedParsersMemoryForTests,
  createEmptyLearnedParserStore,
  getLearnedParserCount,
  isParserRuleActive,
  loadLearnedParsers,
  mergeLearnedParserStores,
  recordLearnedPdfSpatialRule,
  recordParserRuleOutcome,
  sanitizeLearnedParserStore,
} from './learnedParserRegistry';
import { extractForm16FromTextItems, PdfTextItem } from './form16Parser';
import { extractCamsKfintechFromTextItems } from './universalBrokerParser';

beforeEach(() => {
  __resetLearnedParsersMemoryForTests();
});

describe('Intelligence Upgrade Phase 2 — 2D PDF Spatial-Grid Layout Fingerprinting', () => {
  it('produces identical zero-PII sp1_ signatures when raw names, PANs, ISINs, and amounts change at the same coordinates', () => {
    const docA: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'ACME TECHNOLOGIES PVT LTD' },
      { page: 1, x: 40, y: 730, str: 'ABCDE1234F' },
      { page: 1, x: 420, y: 700, str: '18,50,000.00' },
      { page: 1, x: 420, y: 660, str: '2,10,450.00' },
      { page: 2, x: 40, y: 720, str: 'INE002A01018' },
      { page: 2, x: 420, y: 720, str: '1,50,000.00' },
    ];

    const docB: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'ZENITH HOLDINGS LLP' },
      { page: 1, x: 40, y: 730, str: 'ZYXWV9876K' },
      { page: 1, x: 420, y: 700, str: '32,75,900.00' },
      { page: 1, x: 420, y: 660, str: '5,42,100.00' },
      { page: 2, x: 40, y: 720, str: 'INE467B01029' },
      { page: 2, x: 420, y: 720, str: '1,25,000.00' },
    ];

    const profileA = buildPdfSpatialProfile(docA);
    const profileB = buildPdfSpatialProfile(docB);

    assert.match(profileA.layoutSignature, /^sp1_[0-9a-f]{8}$/);
    assert.equal(profileA.layoutSignature, profileB.layoutSignature);
    assert.equal(profileA.pageCount, 2);

    const serialized = JSON.stringify(profileA);
    assert.equal(serialized.includes('ACME'), false);
    assert.equal(serialized.includes('ABCDE1234F'), false);
    assert.equal(serialized.includes('INE002A01018'), false);
  });

  it('supports exact lookup and +/-1 rowBucket tolerance while rejecting column/page mismatches', () => {
    const profile = buildPdfSpatialProfile([
      { page: 1, x: 40, y: 700, str: 'LABEL A' },
      { page: 1, x: 450, y: 700, str: '1,25,000' },
      { page: 1, x: 450, y: 650, str: '95,000' },
    ]);

    const firstCell = findMatchingSpatialCell(profile, 125000);
    assert.ok(firstCell);

    assert.equal(lookupSpatialCellValue(profile, firstCell), 125000);
    assert.equal(
      lookupSpatialCellValue(profile, {
        page: firstCell.page,
        rowBucket: firstCell.rowBucket + 1,
        colBucket: firstCell.colBucket,
      }),
      125000,
    );
    assert.equal(
      lookupSpatialCellValue(profile, {
        page: firstCell.page,
        rowBucket: firstCell.rowBucket + 3,
        colBucket: firstCell.colBucket,
      }),
      null,
    );
    assert.equal(
      lookupSpatialCellValue(profile, {
        page: firstCell.page + 1,
        rowBucket: firstCell.rowBucket,
        colBucket: firstCell.colBucket,
      }),
      null,
    );
  });

  it('reverse-matches 1 or 2 identical cells and rejects >2 ambiguous cells or non-positive amounts', () => {
    const uniqueAndTwo = buildPdfSpatialProfile([
      { page: 1, x: 400, y: 700, str: '1,11,000' },
      { page: 1, x: 400, y: 600, str: '50,000' },
      { page: 1, x: 400, y: 500, str: '50,000' },
      { page: 1, x: 400, y: 400, str: '25,000' },
      { page: 1, x: 400, y: 300, str: '25,000' },
      { page: 1, x: 400, y: 200, str: '25,000' },
    ]);

    assert.ok(findMatchingSpatialCell(uniqueAndTwo, 111000));
    assert.ok(findMatchingSpatialCell(uniqueAndTwo, 50000));
    assert.equal(findMatchingSpatialCell(uniqueAndTwo, 25000), null);
    assert.equal(findMatchingSpatialCell(uniqueAndTwo, 0), null);
    assert.equal(findMatchingSpatialCell(uniqueAndTwo, -500), null);
  });

  it('sanitizes pdfSpatial rules strictly and enforces merge/consensus/pruning rules', () => {
    const now = new Date().toISOString();
    const staleIso = new Date(Date.now() - 180 * 86400000).toISOString();

    const sanitized = sanitizeLearnedParserStore({
      pdfSpatial: {
        'sp1_aabbccdd::salary.basicDa': {
          key: 'sp1_aabbccdd::salary.basicDa',
          layoutSignature: 'sp1_aabbccdd',
          targetField: 'salary.basicDa',
          page: 2,
          rowBucket: 30,
          colBucket: 18,
          hits: 3,
          failures: 0,
          updatedAt: now,
          lastSuccessAt: now,
        },
        bad_sig: {
          key: 'bad::salary.basicDa',
          layoutSignature: 'ACME_PAN_ABCDE1234F',
          targetField: 'salary.basicDa',
          page: 1,
          rowBucket: 10,
          colBucket: 10,
          hits: 5,
          updatedAt: now,
        },
        out_of_bounds: {
          key: 'sp1_11223344::salary.basicDa',
          layoutSignature: 'sp1_11223344',
          targetField: 'salary.basicDa',
          page: 9,
          rowBucket: 45,
          colBucket: 30,
          hits: 5,
          updatedAt: now,
        },
        invalid_field: {
          key: 'sp1_11223344::unknown.secretField',
          layoutSignature: 'sp1_11223344',
          targetField: 'unknown.secretField',
          page: 1,
          rowBucket: 5,
          colBucket: 5,
          hits: 5,
          updatedAt: now,
        },
      },
    });

    assert.deepEqual(Object.keys(sanitized.pdfSpatial), ['sp1_aabbccdd::salary.basicDa']);
    assert.equal(getLearnedParserCount(sanitized), 1);

    const serverMerged = mergeLearnedParserStores(
      createEmptyLearnedParserStore(),
      sanitizeLearnedParserStore({
        pdfSpatial: {
          'sp1_aabbccdd::salary.basicDa': {
            key: 'sp1_aabbccdd::salary.basicDa',
            layoutSignature: 'sp1_aabbccdd',
            targetField: 'salary.basicDa',
            page: 2,
            rowBucket: 30,
            colBucket: 18,
            hits: 2,
            failures: 0,
            updatedAt: now,
          },
          'sp1_deadbeef::salary.hraExempt': {
            key: 'sp1_deadbeef::salary.hraExempt',
            layoutSignature: 'sp1_deadbeef',
            targetField: 'salary.hraExempt',
            page: 2,
            rowBucket: 25,
            colBucket: 18,
            hits: 5,
            failures: 4,
            updatedAt: now,
          },
          'sp1_cafebabe::taxesPaid.tdsSalary': {
            key: 'sp1_cafebabe::taxesPaid.tdsSalary',
            layoutSignature: 'sp1_cafebabe',
            targetField: 'taxesPaid.tdsSalary',
            page: 1,
            rowBucket: 20,
            colBucket: 18,
            hits: 1,
            failures: 0,
            updatedAt: staleIso,
          },
        },
      }),
      { mode: 'server', minRemoteHits: 1, pruneOnMerge: true },
    );

    assert.deepEqual(Object.keys(serverMerged.pdfSpatial), ['sp1_aabbccdd::salary.basicDa']);

    // Client consensus requires effective confidence >= 1.5
    const clientMerged = mergeLearnedParserStores(
      createEmptyLearnedParserStore(),
      sanitizeLearnedParserStore({
        pdfSpatial: {
          'sp1_aabbccdd::salary.basicDa': {
            key: 'sp1_aabbccdd::salary.basicDa',
            layoutSignature: 'sp1_aabbccdd',
            targetField: 'salary.basicDa',
            page: 2,
            rowBucket: 30,
            colBucket: 18,
            hits: 1,
            failures: 0,
            updatedAt: now,
          },
          'sp1_22334455::taxesPaid.tdsSalary': {
            key: 'sp1_22334455::taxesPaid.tdsSalary',
            layoutSignature: 'sp1_22334455',
            targetField: 'taxesPaid.tdsSalary',
            page: 1,
            rowBucket: 18,
            colBucket: 19,
            hits: 2,
            failures: 0,
            updatedAt: now,
          },
        },
      }),
      { mode: 'client' },
    );
    assert.deepEqual(Object.keys(clientMerged.pdfSpatial), ['sp1_22334455::taxesPaid.tdsSalary']);
  });

  it('recovers Form 16 fields via active learned pdfSpatial geometry when anchor labels are garbled and ignores demoted rules', () => {
    const garbledForm16: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'HDR_BLK_01' },
      { page: 1, x: 40, y: 700, str: 'COL_X_99' },
      { page: 1, x: 420, y: 700, str: '19,40,000.00' },
      { page: 1, x: 40, y: 650, str: 'ROW_Y_44' },
      { page: 1, x: 420, y: 650, str: '2,15,000.00' },
      { page: 1, x: 40, y: 600, str: 'ROW_Z_12' },
      { page: 1, x: 420, y: 600, str: '1,50,000.00' },
    ];

    const baseline = extractForm16FromTextItems(garbledForm16, 'Garbled_Form16.pdf');
    assert.equal(baseline.rows.length, 0);
    assert.ok(baseline.spatialProfile);

    const basicCell = findMatchingSpatialCell(baseline.spatialProfile, 1940000);
    const tdsCell = findMatchingSpatialCell(baseline.spatialProfile, 215000);
    const sec80cCell = findMatchingSpatialCell(baseline.spatialProfile, 150000);
    assert.ok(basicCell && tdsCell && sec80cCell);

    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'salary.basicDa', basicCell);
    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'taxesPaid.tdsSalary', tdsCell);
    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'deductions.sec123_80C', sec80cCell);

    // Zero PII in stored learned rule
    const stored = loadLearnedParsers();
    const rawRuleJson = JSON.stringify(stored.pdfSpatial);
    assert.equal(rawRuleJson.includes('HDR_BLK_01'), false);
    assert.equal(rawRuleJson.includes('1940000'), false);

    const recovered = extractForm16FromTextItems(garbledForm16, 'Garbled_Form16.pdf');
    assert.equal(recovered.rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 1940000);
    assert.equal(recovered.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary')?.amount, 215000);
    assert.equal(recovered.rows.find((r) => r.targetField === 'deductions.sec123_80C')?.amount, 150000);
    assert.ok(recovered.caNotes?.includes('Matched field via learned PDF table geometry'));

    // Demote TDS rule via failure outcome -> should stop matching
    const tdsKey = `${baseline.spatialProfile.layoutSignature}::taxesPaid.tdsSalary`;
    recordParserRuleOutcome('pdfSpatial', tdsKey, false);
    const demotedStore = loadLearnedParsers();
    assert.equal(isParserRuleActive(demotedStore.pdfSpatial[tdsKey]), false);

    const afterDemotion = extractForm16FromTextItems(garbledForm16, 'Garbled_Form16.pdf');
    assert.equal(afterDemotion.rows.find((r) => r.targetField === 'taxesPaid.tdsSalary'), undefined);
    assert.equal(afterDemotion.rows.find((r) => r.targetField === 'salary.basicDa')?.amount, 1940000);
  });

  it('recovers CAMS/Broker PDF capital gains and dividends via active learned pdfSpatial geometry when labels are garbled', () => {
    const garbledCams: PdfTextItem[] = [
      { page: 1, x: 40, y: 760, str: 'STM_HDR' },
      { page: 1, x: 40, y: 700, str: 'FLD_A' },
      { page: 1, x: 420, y: 700, str: '84,500.00' },
      { page: 1, x: 40, y: 650, str: 'FLD_B' },
      { page: 1, x: 420, y: 650, str: '1,92,000.00' },
      { page: 1, x: 40, y: 600, str: 'FLD_C' },
      { page: 1, x: 420, y: 600, str: '37,250.00' },
      { page: 1, x: 40, y: 550, str: 'FLD_D' },
      { page: 1, x: 420, y: 550, str: '14,800.00' },
    ];

    const baseline = extractCamsKfintechFromTextItems(garbledCams, 'Garbled_CAS.pdf');
    assert.ok(baseline.spatialProfile);
    assert.equal(baseline.rows.find((r) => r.targetField === 'capitalGains.stcg111A'), undefined);

    const stcgCell = findMatchingSpatialCell(baseline.spatialProfile, 84500);
    const ltcgCell = findMatchingSpatialCell(baseline.spatialProfile, 192000);
    const debtCell = findMatchingSpatialCell(baseline.spatialProfile, 37250);
    const divCell = findMatchingSpatialCell(baseline.spatialProfile, 14800);
    assert.ok(stcgCell && ltcgCell && debtCell && divCell);

    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'capitalGains.stcg111A', stcgCell);
    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'capitalGains.ltcg112A', ltcgCell);
    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'capitalGains.debtAndOtherStcg', debtCell);
    recordLearnedPdfSpatialRule(baseline.spatialProfile.layoutSignature, 'otherSources.dividends', divCell);

    const recovered = extractCamsKfintechFromTextItems(garbledCams, 'Garbled_CAS.pdf');
    assert.equal(recovered.rows.find((r) => r.targetField === 'capitalGains.stcg111A')?.amount, 84500);
    assert.equal(recovered.rows.find((r) => r.targetField === 'capitalGains.ltcg112A')?.amount, 192000);
    assert.equal(recovered.rows.find((r) => r.targetField === 'capitalGains.debtAndOtherStcg')?.amount, 37250);
    assert.equal(recovered.rows.find((r) => r.targetField === 'otherSources.dividends')?.amount, 14800);
    assert.ok(recovered.summaryNotes.includes('Matched field via learned PDF table geometry'));
    assert.ok(recovered.caNotes?.includes('Matched field via learned PDF table geometry'));
  });
});
