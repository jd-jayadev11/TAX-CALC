import { CapitalGainsInput, Schedule112ARow } from '../engine/types';

export interface Schedule112ARowMetrics {
  saleValue: number;
  effectiveCost: number;
  gain: number;
}

export interface Schedule112ATotals {
  totalSaleValue: number;
  totalEffectiveCost: number;
  totalActualCost: number;
  netGain: number;
}

export interface Schedule112AExportEntry {
  ISINCode: string;
  ShareName: string;
  NumShares: number;
  SalePricePerUnit: number;
  FullValueConsdRecvUnexch: number;
  CostAcqWithoutIndex: number;
  FairMktValuePerShare: number;
  EffectiveCostAcq: number;
  Balance: number;
}

export function computeSchedule112ARowMetrics(row: Pick<Schedule112ARow, 'numShares' | 'salePricePerUnit' | 'costOfAcquisition' | 'fmv31Jan2018'>): Schedule112ARowMetrics {
  const shares = Math.max(0, Number(row.numShares) || 0);
  const salePrice = Math.max(0, Number(row.salePricePerUnit) || 0);
  const actualCost = Math.max(0, Number(row.costOfAcquisition) || 0);
  const fmv = Math.max(0, Number(row.fmv31Jan2018) || 0);

  const saleValue = Math.round(shares * salePrice);
  const effectiveCost =
    fmv > 0
      ? Math.round(Math.max(actualCost, Math.min(saleValue, fmv * shares)))
      : Math.round(actualCost);
  const gain = saleValue - effectiveCost;

  return { saleValue, effectiveCost, gain };
}

export function summarizeSchedule112ARows(rows: Schedule112ARow[]): Schedule112ATotals {
  let totalSaleValue = 0;
  let totalEffectiveCost = 0;
  let totalActualCost = 0;
  let netGain = 0;

  for (const row of rows) {
    const m = computeSchedule112ARowMetrics(row);
    totalSaleValue += m.saleValue;
    totalEffectiveCost += m.effectiveCost;
    totalActualCost += Math.round(Math.max(0, Number(row.costOfAcquisition) || 0));
    netGain += m.gain;
  }

  return {
    totalSaleValue: Math.round(totalSaleValue),
    totalEffectiveCost: Math.round(totalEffectiveCost),
    totalActualCost: Math.round(totalActualCost),
    netGain: Math.round(netGain),
  };
}

/**
 * Builds the backward-compatible CapitalGainsInput patch synced from `schedule112ARows`.
 * Row 0 hydrates primary scalar fields; totals hydrate `ltcg112ATotalSaleConsideration`,
 * `ltcg112ATotalCostOfAcquisition`, and `ltcg112A`.
 */
export function buildCapitalGainsPatchFrom112ARows(rows: Schedule112ARow[]): Partial<CapitalGainsInput> {
  if (rows.length === 0) {
    return {
      schedule112ARows: [],
      isinCode: '',
      shareName: '',
      noOfShares: 0,
      salePricePerUnit: 0,
      costOfAcquisition112A: 0,
      fmv31Jan2018: 0,
      ltcg112ATotalSaleConsideration: 0,
      ltcg112ATotalCostOfAcquisition: 0,
      ltcg112A: 0,
    };
  }

  const first = rows[0];
  const totals = summarizeSchedule112ARows(rows);

  return {
    schedule112ARows: rows,
    isinCode: first.isinCode,
    shareName: first.shareName,
    noOfShares: first.numShares,
    salePricePerUnit: first.salePricePerUnit,
    costOfAcquisition112A: first.costOfAcquisition,
    fmv31Jan2018: first.fmv31Jan2018,
    ltcg112ATotalSaleConsideration: totals.totalSaleValue,
    ltcg112ATotalCostOfAcquisition: totals.totalEffectiveCost,
    ltcg112A: Math.max(0, totals.netGain),
  };
}

/**
 * Produces normalized Schedule 112A export entries for ITR JSON & Prefill Merger.
 * Emits every itemized row when `schedule112ARows.length > 0`, else falls back to primary scalar fields.
 */
export function buildSchedule112AExportEntries(cg: CapitalGainsInput): Schedule112AExportEntry[] {
  const rows = cg.schedule112ARows ?? [];
  if (rows.length > 0) {
    return rows.map((row) => {
      const m = computeSchedule112ARowMetrics(row);
      return {
        ISINCode: (row.isinCode || '').trim().toUpperCase(),
        ShareName: (row.shareName || '').trim(),
        NumShares: Math.max(0, Number(row.numShares) || 0),
        SalePricePerUnit: Math.max(0, Number(row.salePricePerUnit) || 0),
        FullValueConsdRecvUnexch: m.saleValue,
        CostAcqWithoutIndex: Math.round(Math.max(0, Number(row.costOfAcquisition) || 0)),
        FairMktValuePerShare: Math.max(0, Number(row.fmv31Jan2018) || 0),
        EffectiveCostAcq: m.effectiveCost,
        Balance: m.gain,
      };
    });
  }

  const hasScalarData =
    Boolean(cg.isinCode?.trim()) ||
    Boolean(cg.shareName?.trim()) ||
    (cg.noOfShares ?? 0) > 0 ||
    (cg.ltcg112ATotalSaleConsideration ?? 0) > 0 ||
    (cg.ltcg112ATotalCostOfAcquisition ?? 0) > 0 ||
    (cg.costOfAcquisition112A ?? 0) > 0;

  if (!hasScalarData) return [];

  const numShares = Math.max(0, Number(cg.noOfShares) || 0);
  const salePricePerUnit = Math.max(0, Number(cg.salePricePerUnit) || 0);
  const computedSale = Math.round(numShares * salePricePerUnit);
  const saleValue =
    (cg.ltcg112ATotalSaleConsideration ?? 0) > 0
      ? Math.round(cg.ltcg112ATotalSaleConsideration ?? 0)
      : computedSale;
  const costAcq =
    (cg.costOfAcquisition112A ?? 0) > 0
      ? Math.round(cg.costOfAcquisition112A ?? 0)
      : Math.round(cg.ltcg112ATotalCostOfAcquisition ?? 0);
  const fmv = Math.max(0, Number(cg.fmv31Jan2018) || 0);
  const effectiveCost =
    fmv > 0 && numShares > 0
      ? Math.round(Math.max(costAcq, Math.min(saleValue, fmv * numShares)))
      : costAcq;

  return [
    {
      ISINCode: (cg.isinCode || '').trim().toUpperCase(),
      ShareName: (cg.shareName || '').trim(),
      NumShares: numShares,
      SalePricePerUnit: salePricePerUnit,
      FullValueConsdRecvUnexch: saleValue,
      CostAcqWithoutIndex: costAcq,
      FairMktValuePerShare: fmv,
      EffectiveCostAcq: effectiveCost,
      Balance: saleValue - effectiveCost,
    },
  ];
}
