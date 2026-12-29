import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Globe2,
  Landmark,
  Layers,
  Plus,
  ShieldCheck,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import {
  CflLedgerEntry,
  CflLossHead,
  ForeignAssetEntry,
  ForeignAssetType,
  ForeignIncomeEntry,
  ForeignIncomeHead,
  ScheduleALInput,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import {
  computeCflLedgerSummary,
  computeGlobalAssetsSummary,
  getCflMetaForHead,
} from '../../engine/stage6Engine';
import { formatINR } from '../../utils/formatters';

interface GlobalAssetsModuleProps {
  state: TaxInputState;
  result: TaxComparisonResult;
  onUpdateState: (updater: (prev: TaxInputState) => TaxInputState) => void;
}

type InnerTab = 'fa-fsi' | 'schedule-al' | 'cfl';

export function GlobalAssetsModule({ state, result, onUpdateState }: GlobalAssetsModuleProps) {
  const [innerTab, setInnerTab] = useState<InnerTab>('fa-fsi');
  const summary = useMemo(() => computeGlobalAssetsSummary(state, result), [state, result]);
  const cflSummary = useMemo(() => computeCflLedgerSummary(state), [state]);

  const foreignAssets = state.foreignAssets ?? [];
  const foreignIncome = state.foreignIncome ?? [];
  const scheduleAL: ScheduleALInput = state.scheduleAL ?? {
    immovablePropertyCost: 0,
    jewelleryBullion: 0,
    vehiclesYachtsAircraft: 0,
    bankDepositsAndCash: 0,
    sharesAndSecurities: 0,
    insurancePolicies: 0,
    loansAndAdvancesGiven: 0,
    totalLiabilities: 0,
  };
  const cflLedger = state.cflLedger ?? [];

  const updateAlField = (key: keyof ScheduleALInput, value: string) => {
    const num = Math.max(0, Number(value.replace(/[^0-9.]/g, '')) || 0);
    onUpdateState((prev) => ({
      ...prev,
      scheduleAL: {
        ...(prev.scheduleAL ?? scheduleAL),
        [key]: num,
      },
    }));
  };

  const handleLoadSampleRsu = () => {
    onUpdateState((prev) => ({
      ...prev,
      foreignAssets: [
        {
          id: `fa-${Date.now()}-1`,
          country: 'United States',
          custodian: 'Morgan Stanley E*TRADE',
          assetType: 'rsu',
          description: 'Vested US Tech RSUs (NASDAQ)',
          acquisitionDate: '2025-05-15',
          peakBalanceInr: 1_850_000,
          closingBalanceInr: 1_620_000,
          grossProceedsInr: 320_000,
        },
        {
          id: `fa-${Date.now()}-2`,
          country: 'United States',
          custodian: 'Charles Schwab',
          assetType: 'equity',
          description: 'US ETF / S&P 500 Holdings',
          acquisitionDate: '2024-08-10',
          peakBalanceInr: 640_000,
          closingBalanceInr: 615_000,
          grossProceedsInr: 0,
        },
      ],
      foreignIncome: [
        {
          id: `fi-${Date.now()}-1`,
          country: 'United States',
          head: 'dividend',
          grossIncomeInr: 42_000,
          foreignTaxPaidInr: 10_500, // 25% US withholding under India-US DTAA
          dtaaArticle: 'Art. 10 (25%)',
        },
      ],
    }));
  };

  const handleAddAsset = () => {
    const entry: ForeignAssetEntry = {
      id: `fa-${Date.now()}`,
      country: 'United States',
      custodian: '',
      assetType: 'rsu',
      description: '',
      acquisitionDate: '2026-01-15',
      peakBalanceInr: 0,
      closingBalanceInr: 0,
      grossProceedsInr: 0,
    };
    onUpdateState((prev) => ({ ...prev, foreignAssets: [...(prev.foreignAssets ?? []), entry] }));
  };

  const handleUpdateAsset = (id: string, patch: Partial<ForeignAssetEntry>) => {
    onUpdateState((prev) => ({
      ...prev,
      foreignAssets: (prev.foreignAssets ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const handleDeleteAsset = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      foreignAssets: (prev.foreignAssets ?? []).filter((a) => a.id !== id),
    }));
  };

  const handleAddForeignIncome = () => {
    const entry: ForeignIncomeEntry = {
      id: `fi-${Date.now()}`,
      country: 'United States',
      head: 'dividend',
      grossIncomeInr: 0,
      foreignTaxPaidInr: 0,
      dtaaArticle: 'Art. 10 (25%)',
    };
    onUpdateState((prev) => ({ ...prev, foreignIncome: [...(prev.foreignIncome ?? []), entry] }));
  };

  const handleUpdateForeignIncome = (id: string, patch: Partial<ForeignIncomeEntry>) => {
    onUpdateState((prev) => ({
      ...prev,
      foreignIncome: (prev.foreignIncome ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
    }));
  };

  const handleDeleteForeignIncome = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      foreignIncome: (prev.foreignIncome ?? []).filter((f) => f.id !== id),
    }));
  };

  const handleAddCflRow = () => {
    const entry: CflLedgerEntry = {
      id: `cfl-${Date.now()}`,
      assessmentYear: 'AY 2026-27',
      head: 'stcl',
      originalLoss: 0,
      setOffPreviously: 0,
    };
    onUpdateState((prev) => ({ ...prev, cflLedger: [...(prev.cflLedger ?? []), entry] }));
  };

  const handleUpdateCfl = (id: string, patch: Partial<CflLedgerEntry>) => {
    onUpdateState((prev) => ({
      ...prev,
      cflLedger: (prev.cflLedger ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const handleDeleteCfl = (id: string) => {
    onUpdateState((prev) => ({
      ...prev,
      cflLedger: (prev.cflLedger ?? []).filter((c) => c.id !== id),
    }));
  };

  const handleSyncCurrentYearLosses = () => {
    const win = result.recommendedRegime === 'old' ? result.oldRegime : result.newRegime;
    const toAdd: CflLedgerEntry[] = [];
    if (win.losses.stclCarryForward > 0) {
      toAdd.push({
        id: `cfl-sync-stcl-${Date.now()}`,
        assessmentYear: 'AY 2027-28',
        head: 'stcl',
        originalLoss: Math.round(win.losses.stclCarryForward),
        setOffPreviously: 0,
      });
    }
    if (win.losses.ltclCarryForward > 0) {
      toAdd.push({
        id: `cfl-sync-ltcl-${Date.now()}`,
        assessmentYear: 'AY 2027-28',
        head: 'ltcl',
        originalLoss: Math.round(win.losses.ltclCarryForward),
        setOffPreviously: 0,
      });
    }
    if (win.losses.fnoLossCarryForward > 0) {
      toAdd.push({
        id: `cfl-sync-fno-${Date.now()}`,
        assessmentYear: 'AY 2027-28',
        head: 'business-non-spec',
        originalLoss: Math.round(win.losses.fnoLossCarryForward),
        setOffPreviously: 0,
      });
    }
    if (win.losses.intradaySpeculativeLossCarryForward > 0) {
      toAdd.push({
        id: `cfl-sync-intra-${Date.now()}`,
        assessmentYear: 'AY 2027-28',
        head: 'speculative',
        originalLoss: Math.round(win.losses.intradaySpeculativeLossCarryForward),
        setOffPreviously: 0,
      });
    }
    if (toAdd.length === 0) return;
    onUpdateState((prev) => ({
      ...prev,
      cflLedger: [...(prev.cflLedger ?? []), ...toAdd],
    }));
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div className="min-w-0 flex-1 basis-[280px]">
          <div className="micro-label text-[10px] text-[var(--accent)]">
            FOREIGN ASSETS &amp; PAST LOSSES
          </div>
          <h1 className="fluid-h1 mt-1 font-display font-extrabold tracking-tight text-[var(--text-primary)]">
            Foreign Stocks (RSU), Net Worth &amp; Past Losses
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Disclose US RSUs/foreign accounts (Schedule FA), foreign tax credit (Form 67), assets &gt;₹1 Cr (Schedule AL), and past losses (CFL).
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSampleRsu}
          className="btn-adaptive inline-flex shrink-0 min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)] sm:whitespace-nowrap"
        >
          <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
          Load Sample US RSU
        </button>
      </div>

      {/* Inner Switcher */}
      <div className="auto-grid-cards-3">
        {[
          {
            id: 'fa-fsi' as InnerTab,
            label: 'Schedule FA & Foreign Tax',
            sub: `${foreignAssets.length} Asset(s) · FTC ${formatINR(summary.totalDtaaCreditEligibleInr)}`,
            icon: Globe2,
          },
          {
            id: 'schedule-al' as InnerTab,
            label: 'Assets & Liabilities (>₹1 Cr)',
            sub: summary.scheduleAlRequired ? 'MANDATORY' : 'Optional below ₹1 Cr',
            icon: Landmark,
          },
          {
            id: 'cfl' as InnerTab,
            label: 'Brought-Forward Losses',
            sub: `${cflSummary.rows.length} Entry · ${formatINR(cflSummary.totalEligibleRemaining)}`,
            icon: Layers,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = innerTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setInnerTab(tab.id)}
              className={`flex items-start gap-2.5 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60'
              }`}
            >
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'}`}
                strokeWidth={1.75}
              />
              <div className="min-w-0">
                <div className="font-display text-[11px] font-bold leading-snug break-words text-[var(--text-primary)]">
                  {tab.label}
                </div>
                <div className="mt-0.5 text-[10.5px] leading-snug break-words text-[var(--text-secondary)] tabular-nums">
                  {tab.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Schedule FA & FSI / DTAA */}
      {innerTab === 'fa-fsi' && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="auto-grid-cards-3">
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3.5">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">
                Total Peak Foreign Assets
              </div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--text-primary)] tabular-nums">
                {formatINR(summary.totalForeignAssetsPeakInr)}
              </div>
            </div>
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-3.5">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">
                Closing Balance (Dec 31)
              </div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--text-primary)] tabular-nums">
                {formatINR(summary.totalForeignAssetsClosingInr)}
              </div>
            </div>
            <div className="rounded-[var(--radius-card)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3.5">
              <div className="micro-label text-[9.5px] text-[var(--accent)]">
                Eligible Form 67 Foreign Tax Credit
              </div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--accent)] tabular-nums">
                {formatINR(summary.totalDtaaCreditEligibleInr)}
              </div>
            </div>
          </div>

          {summary.scheduleFaRequired && (
            <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-[var(--warning)]/40 bg-[var(--warning-soft)] p-3 text-[12px]">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
              <div>
                <strong className="font-display text-[10.5px] uppercase text-[var(--warning)]">
                  ITR-2 / ITR-3 Mandatory · Calendar Year Jan–Dec Disclosure
                </strong>
                <p className="mt-0.5 text-[var(--text-primary)]">
                  Residents holding foreign RSUs, ESPPs, shares, or bank accounts must disclose peak &amp; closing balances in Schedule FA (Black Money Act penalty protection).
                  {summary.form67Required ? ' Submit Form 67 online before filing your return to claim DTAA credit.' : ''}
                </p>
              </div>
            </div>
          )}

          {/* Foreign Assets Table */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h3 className="font-display text-[13.5px] font-extrabold text-[var(--text-primary)]">
                  Schedule FA — Foreign Assets (RSUs / ESPP / Shares / Bank)
                </h3>
                <p className="text-[11.5px] text-[var(--text-secondary)]">
                  Enter INR-converted peak balance, closing balance, and gross sale proceeds.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddAsset}
                className="btn-adaptive inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Add Asset
              </button>
            </div>

            {foreignAssets.length === 0 ? (
              <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] p-6 text-center text-[12px] text-[var(--text-secondary)]">
                No foreign assets recorded. Add vested US RSUs, ESPPs, overseas brokerage accounts, or click &ldquo;Load Sample US RSU&rdquo;.
              </div>
            ) : (
              <div className="space-y-3">
                {foreignAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="auto-grid-fields-2">
                      <input
                        type="text"
                        value={asset.country}
                        onChange={(e) => handleUpdateAsset(asset.id, { country: e.target.value })}
                        placeholder="Country (e.g. United States)"
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)]"
                      />
                      <input
                        type="text"
                        value={asset.custodian}
                        onChange={(e) => handleUpdateAsset(asset.id, { custodian: e.target.value })}
                        placeholder="Custodian (e.g. Morgan Stanley E*TRADE)"
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)]"
                      />
                      <select
                        value={asset.assetType}
                        onChange={(e) =>
                          handleUpdateAsset(asset.id, { assetType: e.target.value as ForeignAssetType })
                        }
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] text-[var(--text-primary)]"
                      >
                        <option value="rsu">RSU (Vested)</option>
                        <option value="espp">ESPP Shares</option>
                        <option value="equity">Foreign Equity / ETF</option>
                        <option value="bank">Foreign Bank Account</option>
                        <option value="other">Other Foreign Asset</option>
                      </select>
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          value={asset.acquisitionDate}
                          onChange={(e) => handleUpdateAsset(asset.id, { acquisitionDate: e.target.value })}
                          className="min-h-[36px] flex-1 rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[11.5px] text-[var(--text-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteAsset(asset.id)}
                          aria-label="Delete foreign asset"
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <label className="block">
                        <span className="text-[10px] font-display font-bold uppercase text-[var(--text-secondary)]">
                          Peak Value (₹)
                        </span>
                        <input
                          type="number"
                          value={asset.peakBalanceInr || ''}
                          onChange={(e) =>
                            handleUpdateAsset(asset.id, { peakBalanceInr: Number(e.target.value) || 0 })
                          }
                          placeholder="0"
                          className="mt-0.5 min-h-[36px] w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-display font-bold uppercase text-[var(--text-secondary)]">
                          Closing Value (₹)
                        </span>
                        <input
                          type="number"
                          value={asset.closingBalanceInr || ''}
                          onChange={(e) =>
                            handleUpdateAsset(asset.id, { closingBalanceInr: Number(e.target.value) || 0 })
                          }
                          placeholder="0"
                          className="mt-0.5 min-h-[36px] w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-display font-bold uppercase text-[var(--text-secondary)]">
                          Gross Sale Proceeds (₹)
                        </span>
                        <input
                          type="number"
                          value={asset.grossProceedsInr || ''}
                          onChange={(e) =>
                            handleUpdateAsset(asset.id, { grossProceedsInr: Number(e.target.value) || 0 })
                          }
                          placeholder="0"
                          className="mt-0.5 min-h-[36px] w-full rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Foreign Income & Form 67 DTAA Relief */}
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="min-w-0">
                <h3 className="font-display text-[13.5px] font-extrabold text-[var(--text-primary)]">
                  Foreign Income &amp; DTAA Credit (Form 67)
                </h3>
                <p className="text-[11.5px] text-[var(--text-secondary)]">
                  Credit is capped at the lower of foreign tax paid and Indian tax on that income.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddForeignIncome}
                className="btn-adaptive inline-flex min-h-[34px] items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Add Income
              </button>
            </div>

            {foreignIncome.length === 0 ? (
              <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] p-5 text-center text-[12px] text-[var(--text-secondary)]">
                No foreign dividend, capital gain, or salary entries added yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {summary.dtaaRows.map(({ entry, indianTaxOnForeignIncome, eligibleCredit, excessForeignTaxLost }) => (
                  <div
                    key={entry.id}
                    className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                      <input
                        type="text"
                        value={entry.country}
                        onChange={(e) => handleUpdateForeignIncome(entry.id, { country: e.target.value })}
                        placeholder="Country"
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px]"
                      />
                      <select
                        value={entry.head}
                        onChange={(e) =>
                          handleUpdateForeignIncome(entry.id, { head: e.target.value as ForeignIncomeHead })
                        }
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px]"
                      >
                        <option value="dividend">Dividend</option>
                        <option value="capital-gains">Capital Gains</option>
                        <option value="salary">Salary</option>
                        <option value="interest">Interest</option>
                      </select>
                      <input
                        type="number"
                        value={entry.grossIncomeInr || ''}
                        onChange={(e) =>
                          handleUpdateForeignIncome(entry.id, { grossIncomeInr: Number(e.target.value) || 0 })
                        }
                        placeholder="Gross Income (₹)"
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                      />
                      <input
                        type="number"
                        value={entry.foreignTaxPaidInr || ''}
                        onChange={(e) =>
                          handleUpdateForeignIncome(entry.id, { foreignTaxPaidInr: Number(e.target.value) || 0 })
                        }
                        placeholder="Tax Paid Abroad (₹)"
                        className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={entry.dtaaArticle}
                          onChange={(e) => handleUpdateForeignIncome(entry.id, { dtaaArticle: e.target.value })}
                          placeholder="DTAA Article"
                          className="min-h-[36px] flex-1 rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[11.5px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteForeignIncome(entry.id)}
                          aria-label="Delete foreign income"
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums">
                      <span className="text-[var(--text-secondary)]">
                        Indian Tax on Foreign Income: <strong>{formatINR(indianTaxOnForeignIncome)}</strong>
                      </span>
                      <span className="font-semibold text-[var(--success)]">
                        Eligible Form 67 FTC: {formatINR(eligibleCredit)}
                      </span>
                      {excessForeignTaxLost > 0 && (
                        <span className="text-[var(--warning)]">
                          Uncapped Excess: {formatINR(excessForeignTaxLost)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Schedule AL (>Rs. 1 Crore Income) */}
      {innerTab === 'schedule-al' && (
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-[14px] font-extrabold text-[var(--text-primary)]">
                Schedule AL — Assets &amp; Liabilities (At Cost)
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Mandatory in ITR-2 / ITR-3 when Total Taxable Income exceeds ₹1,00,00,000 (₹1 Crore).
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2.5 py-1 font-display text-[10px] font-bold uppercase ${
                summary.scheduleAlRequired
                  ? 'border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]'
                  : 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              {summary.scheduleAlRequired ? (
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={1.75} />
              )}
              {summary.scheduleAlRequired ? 'Mandatory (>₹1 Cr)' : 'Not Triggered'}
            </span>
          </div>

          <div className="auto-grid-fields-2">
            {(
              [
                ['immovablePropertyCost', 'Immovable Property (Land / House at Cost)'],
                ['jewelleryBullion', 'Jewellery, Bullion & Precious Metals'],
                ['vehiclesYachtsAircraft', 'Vehicles, Yachts, Boats & Aircraft'],
                ['bankDepositsAndCash', 'Bank Deposits & Cash in Hand'],
                ['sharesAndSecurities', 'Shares, Mutual Funds & Securities'],
                ['insurancePolicies', 'Insurance Policies (Surrender / Paid Value)'],
                ['loansAndAdvancesGiven', 'Loans & Advances Given'],
                ['totalLiabilities', 'Total Liabilities in Relation to Above Assets'],
              ] as Array<[keyof ScheduleALInput, string]>
            ).map(([key, label]) => (
              <label key={key} className="block">
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">{label}</span>
                <div className="relative mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-[var(--text-secondary)]">
                    ₹
                  </span>
                  <input
                    type="number"
                    value={scheduleAL[key] || ''}
                    onChange={(e) => updateAlField(key, e.target.value)}
                    placeholder="0"
                    className="min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] pl-7 pr-3 text-[13px] font-semibold text-[var(--text-primary)] tabular-nums focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </label>
            ))}
          </div>

          <div className="auto-grid-cards-3 border-t border-[var(--border)] pt-4">
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">Gross Assets</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--text-primary)] tabular-nums">
                {formatINR(summary.scheduleAlGrossAssets)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">Total Liabilities</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--warning)] tabular-nums">
                {formatINR(summary.scheduleAlLiabilities)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--accent)]">Declared Net Worth</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--accent)] tabular-nums">
                {formatINR(summary.scheduleAlNetWorth)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Schedule CFL Interactive Ledger */}
      {innerTab === 'cfl' && (
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-[14px] font-extrabold text-[var(--text-primary)]">
                Schedule CFL — 8-Year &amp; 4-Year Loss Carry-Forward Ledger
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Tracks brought-forward losses, statutory expiry year, and strict set-off compatibility rules.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSyncCurrentYearLosses}
                className="btn-adaptive inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)]"
              >
                <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
                Sync Current Losses
              </button>
              <button
                type="button"
                onClick={handleAddCflRow}
                className="btn-adaptive inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-1.5 font-display text-[10px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                Add Loss Year
              </button>
            </div>
          </div>

          <div className="auto-grid-cards-3">
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">Eligible Carry-Forward</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--success)] tabular-nums">
                {formatINR(cflSummary.totalEligibleRemaining)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">Expiring AY 2027–28</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--warning)] tabular-nums">
                {formatINR(cflSummary.totalExpiringThisYear)}
              </div>
            </div>
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-3">
              <div className="micro-label text-[9.5px] text-[var(--text-secondary)]">Expired (Unusable)</div>
              <div className="fluid-kpi-num mt-1 font-display font-extrabold text-[var(--danger)] tabular-nums">
                {formatINR(cflSummary.totalExpired)}
              </div>
            </div>
          </div>

          {cflLedger.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] p-6 text-center text-[12px] text-[var(--text-secondary)]">
              No brought-forward losses logged. Import a prior-year ITR JSON, sync current losses, or add an entry manually.
            </div>
          ) : (
            <div className="space-y-2.5">
              {cflSummary.rows.map(({ entry, remainingLoss, expiryAssessmentYear, yearsLeft, isExpired, setOffRule }) => (
                <div
                  key={entry.id}
                  className={`rounded-[var(--radius-control)] border p-3 ${
                    isExpired
                      ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)]/50'
                      : 'border-[var(--border)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                    <select
                      value={entry.assessmentYear}
                      onChange={(e) => handleUpdateCfl(entry.id, { assessmentYear: e.target.value })}
                      className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12px]"
                    >
                      {[
                        'AY 2018-19',
                        'AY 2019-20',
                        'AY 2020-21',
                        'AY 2021-22',
                        'AY 2022-23',
                        'AY 2023-24',
                        'AY 2024-25',
                        'AY 2025-26',
                        'AY 2026-27',
                        'AY 2027-28',
                      ].map((ay) => (
                        <option key={ay} value={ay}>
                          {ay}
                        </option>
                      ))}
                    </select>
                    <select
                      value={entry.head}
                      onChange={(e) => handleUpdateCfl(entry.id, { head: e.target.value as CflLossHead })}
                      className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 text-[12px]"
                    >
                      {(['house-property', 'stcl', 'ltcl', 'business-non-spec', 'speculative'] as CflLossHead[]).map(
                        (h) => (
                          <option key={h} value={h}>
                            {getCflMetaForHead(h).label}
                          </option>
                        ),
                      )}
                    </select>
                    <input
                      type="number"
                      value={entry.originalLoss || ''}
                      onChange={(e) => handleUpdateCfl(entry.id, { originalLoss: Number(e.target.value) || 0 })}
                      placeholder="Original Loss (₹)"
                      className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                    />
                    <input
                      type="number"
                      value={entry.setOffPreviously || ''}
                      onChange={(e) => handleUpdateCfl(entry.id, { setOffPreviously: Number(e.target.value) || 0 })}
                      placeholder="Set Off Earlier (₹)"
                      className="min-h-[36px] rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 text-[12px] tabular-nums"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[12.5px] font-extrabold text-[var(--text-primary)] tabular-nums">
                        {formatINR(remainingLoss)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCfl(entry.id)}
                        aria-label="Delete loss entry"
                        className="p-2 text-[var(--text-secondary)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                    <span className="text-[var(--text-secondary)]">{setOffRule}</span>
                    <span
                      className={`font-semibold ${
                        isExpired
                          ? 'text-[var(--danger)]'
                          : yearsLeft === 0
                            ? 'text-[var(--warning)]'
                            : 'text-[var(--success)]'
                      }`}
                    >
                      {isExpired
                        ? `Expired after ${expiryAssessmentYear}`
                        : yearsLeft === 0
                          ? `Final year (${expiryAssessmentYear})`
                          : `Expires ${expiryAssessmentYear} (${yearsLeft} yr left)`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
