import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyTaxState } from '../engine/presets';
import { calculateTaxes } from '../engine/taxEngine';
import { buildDraftItrJson } from '../exporters/itrExporter';
import {
  createSampleOfficialItdPrefillJson,
  mergeTaxCalcIntoItdPrefill,
} from '../exporters/prefillMerger';
import {
  buildCapitalGainsPatchFrom112ARows,
  buildSchedule112AExportEntries,
  computeSchedule112ARowMetrics,
  summarizeSchedule112ARows,
} from './schedule112A';

test('computeSchedule112ARowMetrics handles plain gains and Jan 31 2018 FMV grandfathering', () => {
  // No FMV
  assert.deepEqual(
    computeSchedule112ARowMetrics({
      numShares: 100,
      salePricePerUnit: 2500,
      costOfAcquisition: 150000,
      fmv31Jan2018: 0,
    }),
    { saleValue: 250000, effectiveCost: 150000, gain: 100000 },
  );

  // FMV higher than actual cost but lower than sale price -> uses FMV * shares
  assert.deepEqual(
    computeSchedule112ARowMetrics({
      numShares: 100,
      salePricePerUnit: 2500,
      costOfAcquisition: 100000,
      fmv31Jan2018: 1800,
    }),
    { saleValue: 250000, effectiveCost: 180000, gain: 70000 },
  );

  // FMV higher than sale price -> capped at sale value (no artificial loss created)
  assert.deepEqual(
    computeSchedule112ARowMetrics({
      numShares: 100,
      salePricePerUnit: 1500,
      costOfAcquisition: 100000,
      fmv31Jan2018: 2000,
    }),
    { saleValue: 150000, effectiveCost: 150000, gain: 0 },
  );

  // Actual cost higher than both FMV and sale price -> preserves genuine capital loss
  assert.deepEqual(
    computeSchedule112ARowMetrics({
      numShares: 100,
      salePricePerUnit: 1200,
      costOfAcquisition: 180000,
      fmv31Jan2018: 1500,
    }),
    { saleValue: 120000, effectiveCost: 180000, gain: -60000 },
  );
});

test('summarizeSchedule112ARows and buildCapitalGainsPatchFrom112ARows sync row 0 scalars and totals', () => {
  const rows = [
    {
      id: 'r1',
      isinCode: 'INE002A01018',
      shareName: 'RELIANCE INDUSTRIES LTD',
      numShares: 100,
      salePricePerUnit: 2800,
      costOfAcquisition: 120000,
      fmv31Jan2018: 1000,
    },
    {
      id: 'r2',
      isinCode: 'INF109K01Z48',
      shareName: 'ICICI PRU NIFTY 50 INDEX FUND',
      numShares: 200,
      salePricePerUnit: 250,
      costOfAcquisition: 60000,
      fmv31Jan2018: 0,
    },
  ];

  const totals = summarizeSchedule112ARows(rows);
  assert.deepEqual(totals, {
    totalSaleValue: 330000,
    totalEffectiveCost: 180000,
    totalActualCost: 180000,
    netGain: 150000,
  });

  const patch = buildCapitalGainsPatchFrom112ARows(rows);
  assert.equal(patch.isinCode, 'INE002A01018');
  assert.equal(patch.shareName, 'RELIANCE INDUSTRIES LTD');
  assert.equal(patch.noOfShares, 100);
  assert.equal(patch.salePricePerUnit, 2800);
  assert.equal(patch.costOfAcquisition112A, 120000);
  assert.equal(patch.fmv31Jan2018, 1000);
  assert.equal(patch.ltcg112ATotalSaleConsideration, 330000);
  assert.equal(patch.ltcg112ATotalCostOfAcquisition, 180000);
  assert.equal(patch.ltcg112A, 150000);

  // Empty reset
  const reset = buildCapitalGainsPatchFrom112ARows([]);
  assert.deepEqual(reset.schedule112ARows, []);
  assert.equal(reset.isinCode, '');
  assert.equal(reset.noOfShares, 0);
  assert.equal(reset.ltcg112A, 0);
  assert.equal(reset.ltcg112ATotalSaleConsideration, 0);
  assert.equal(reset.ltcg112ATotalCostOfAcquisition, 0);
});

test('buildSchedule112AExportEntries prefers itemized rows and falls back to scalar fields', () => {
  const state = createEmptyTaxState();
  state.capitalGains.isinCode = 'INE009A01021';
  state.capitalGains.shareName = 'INFOSYS LTD';
  state.capitalGains.noOfShares = 50;
  state.capitalGains.salePricePerUnit = 1800;
  state.capitalGains.costOfAcquisition112A = 60000;
  state.capitalGains.fmv31Jan2018 = 0;

  const scalarEntries = buildSchedule112AExportEntries(state.capitalGains);
  assert.equal(scalarEntries.length, 1);
  assert.equal(scalarEntries[0].ISINCode, 'INE009A01021');
  assert.equal(scalarEntries[0].FullValueConsdRecvUnexch, 90000);
  assert.equal(scalarEntries[0].Balance, 30000);

  const patch = buildCapitalGainsPatchFrom112ARows([
    {
      id: 'a',
      isinCode: 'ine002a01018',
      shareName: 'RELIANCE',
      numShares: 10,
      salePricePerUnit: 3000,
      costOfAcquisition: 20000,
      fmv31Jan2018: 0,
    },
    {
      id: 'b',
      isinCode: 'INE467B01029',
      shareName: 'TCS',
      numShares: 20,
      salePricePerUnit: 4000,
      costOfAcquisition: 50000,
      fmv31Jan2018: 0,
    },
  ]);
  Object.assign(state.capitalGains, patch);

  const multiEntries = buildSchedule112AExportEntries(state.capitalGains);
  assert.equal(multiEntries.length, 2);
  assert.equal(multiEntries[0].ISINCode, 'INE002A01018');
  assert.equal(multiEntries[1].ISINCode, 'INE467B01029');
  assert.equal(multiEntries[1].Balance, 30000);
});

test('itrExporter and prefillMerger include Schedule112ADtls without dropping existing keys', () => {
  const state = createEmptyTaxState();
  state.otherSources.fdRdBondInterest = 800000;
  Object.assign(
    state.capitalGains,
    buildCapitalGainsPatchFrom112ARows([
      {
        id: 'row-1',
        isinCode: 'INE002A01018',
        shareName: 'RELIANCE',
        numShares: 100,
        salePricePerUnit: 2500,
        costOfAcquisition: 100000,
        fmv31Jan2018: 0,
      },
      {
        id: 'row-2',
        isinCode: 'INE467B01029',
        shareName: 'TCS',
        numShares: 50,
        salePricePerUnit: 3600,
        costOfAcquisition: 120000,
        fmv31Jan2018: 0,
      },
    ]),
  );

  const result = calculateTaxes(state);
  const payload = buildDraftItrJson(state, result, 'Test Profile') as Record<string, any>;
  const rootKey = Object.keys(payload.ITR)[0];
  const schedule112A = payload.ITR[rootKey].Schedule112A;
  assert.ok(schedule112A);
  assert.equal(schedule112A.NetEquityLTCG, 210000);
  assert.equal(schedule112A.TaxableEquityLTCG, 85000);
  assert.equal(schedule112A.Schedule112ADtls.length, 2);

  const samplePrefill = createSampleOfficialItdPrefillJson('individual');
  const merged = mergeTaxCalcIntoItdPrefill(samplePrefill, 'prefill.json', state, result);
  assert.equal(merged.ok, true);
  if (merged.ok) {
    const mergedObj = merged.mergedJson as Record<string, any>;
    const mergedRootKey = Object.keys(mergedObj.ITR)[0];
    const merged112A = mergedObj.ITR[mergedRootKey].Schedule112A;
    assert.ok(merged112A);
    assert.equal(merged112A.NetEquityLTCG, 210000);
    assert.equal(merged112A.ExemptionUpTo125k, 125000);
    assert.equal(merged112A.Schedule112ADtls.length, 2);
  }
});
