import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Minus,
  FilePlus2,
  UploadCloud,
} from 'lucide-react';
import {
  NavTabId,
  ReconciliationSources,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import { computeReconciliationReport, ReconciliationRow } from '../../engine/stage6Engine';
import { formatINR } from '../../utils/formatters';

interface ReconciliationModuleProps {
  state: TaxInputState;
  result: TaxComparisonResult;
  onUpdateReconciliation: (next: ReconciliationSources) => void;
  onApplyReconciledValue?: (field: ReconciliationRow['key'], value: number) => void;
  onNavigateTab: (tab: NavTabId) => void;
}

export function ReconciliationModule({
  state,
  result,
  onUpdateReconciliation,
  onApplyReconciledValue,
  onNavigateTab,
}: ReconciliationModuleProps) {
  const report = useMemo(() => computeReconciliationReport(state, result), [state, result]);
  const recon = state.reconciliation ?? {};
  const [copiedNotes, setCopiedNotes] = useState(false);

  const caNotesText = useMemo(() => {
    const lines: string[] = [
      'TAX CALC. — RECONCILIATION & CA HANDOFF NOTES (TY 2026–27 / AY 2027–28)',
      `Recommended Form: ${result.itr.form} · Sources Linked: ${report.readySourcesCount}/3 · Mismatches: ${report.mismatchCount}`,
      '',
    ];
    for (const row of report.rows) {
      if (row.status === 'empty') continue;
      const parts = [`Entered: ${formatINR(row.entered)}`];
      if (row.form16 !== null) parts.push(`Form16: ${formatINR(row.form16)}`);
      if (row.ais !== null) parts.push(`AIS: ${formatINR(row.ais)}`);
      if (row.broker !== null) parts.push(`Broker: ${formatINR(row.broker)}`);
      const flag = row.status === 'mismatch' ? `[MISMATCH ±${formatINR(row.maxDiff)}]` : row.status === 'minor-diff' ? `[ROUNDING ±₹${Math.round(row.maxDiff)}]` : row.status === 'matched' ? '[MATCH]' : '[SINGLE]';
      lines.push(`- ${row.label} (${row.sectionTag}): ${parts.join(' | ')} ${flag}`);
    }
    const sourceMeta = [recon.form16, recon.ais, recon.broker].filter(Boolean);
    const notes = sourceMeta.flatMap((s) => s?.caNotes ?? []);
    if (notes.length > 0) {
      lines.push('', 'Parser / Source Notes:');
      for (const n of notes) lines.push(`- ${n}`);
    }
    return lines.join('\n');
  }, [recon.ais, recon.broker, recon.form16, report, result.itr.form]);

  const handleCopyCaNotes = async () => {
    try {
      await navigator.clipboard.writeText(caNotesText);
      setCopiedNotes(true);
      window.setTimeout(() => setCopiedNotes(false), 2500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const linkedSourceDetails = [
    recon.form16 ? { key: 'form16', tag: 'Form 16', snap: recon.form16 } : null,
    recon.ais ? { key: 'ais', tag: 'AIS / TIS', snap: recon.ais } : null,
    recon.broker ? { key: 'broker', tag: 'Broker P&L', snap: recon.broker } : null,
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));

  const updateSourceField = (
    source: 'form16' | 'ais' | 'broker',
    field: 'grossSalary' | 'dividends' | 'interest' | 'stcg111A' | 'ltcg112A' | 'tdsTotal',
    value: string,
  ) => {
    const num = Math.max(0, Number(value.replace(/[^0-9.]/g, '')) || 0);
    const existing = recon[source] ?? {
      sourceLabel: source === 'form16' ? 'Form 16' : source === 'ais' ? 'AIS / TIS' : 'Broker P&L',
      capturedAt: new Date().toISOString(),
      grossSalary: 0,
      dividends: 0,
      interest: 0,
      stcg111A: 0,
      ltcg112A: 0,
      tdsTotal: 0,
    };
    onUpdateReconciliation({
      ...recon,
      [source]: {
        ...existing,
        [field]: num,
        capturedAt: new Date().toISOString(),
      },
    });
  };

  const handleLoadSampleDiff = () => {
    const now = new Date().toISOString();
    onUpdateReconciliation({
      form16: {
        sourceLabel: 'Sample Form 16',
        capturedAt: now,
        grossSalary: result.newRegime.grossSalary || 2_400_000,
        dividends: 0,
        interest: 0,
        stcg111A: 0,
        ltcg112A: 0,
        tdsTotal: Math.max(0, state.taxesPaid.tdsSalary || 340_000),
      },
      ais: {
        sourceLabel: 'Sample AIS / TIS',
        capturedAt: now,
        grossSalary: result.newRegime.grossSalary || 2_400_000,
        dividends: (state.otherSources.dividends || 28_000) + 6_500, // intentional mismatch
        interest: (state.otherSources.savingsInterest + state.otherSources.fdRdBondInterest || 56_000) + 4_200,
        stcg111A: state.capitalGains.stcg111A || 120_000,
        ltcg112A: state.capitalGains.ltcg112A || 280_000,
        tdsTotal: (state.taxesPaid.tdsSalary + state.taxesPaid.tdsOther) || 340_000,
      },
      broker: {
        sourceLabel: 'Sample Broker P&L',
        capturedAt: now,
        grossSalary: 0,
        dividends: state.otherSources.dividends || 28_000,
        interest: 0,
        stcg111A: state.capitalGains.stcg111A || 120_000,
        ltcg112A: state.capitalGains.ltcg112A || 280_000,
        tdsTotal: 0,
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="micro-label text-[10px] text-[var(--accent)]">
            PRE-FILING AUDIT · SEC 143(1) PROTECTION
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            AIS vs Form 16 Reconciliation
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Compare your entered tax figures against imported Form 16, AIS/TIS, and Broker Tax P&amp;L to catch discrepancies before filing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyCaNotes}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
          >
            {copiedNotes ? (
              <Check className="h-3.5 w-3.5 text-[var(--success)]" strokeWidth={2} />
            ) : (
              <ClipboardCopy className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
            )}
            {copiedNotes ? 'Copied Notes' : 'Copy CA Notes'}
          </button>
          <button
            type="button"
            onClick={handleLoadSampleDiff}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)] whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
            Sample Diff
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('import')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-2 font-display text-[10px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase hover:opacity-90 whitespace-nowrap"
          >
            <UploadCloud className="h-3.5 w-3.5" strokeWidth={1.75} />
            Import Hub
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">Sources Linked</div>
          <div className="mt-1 font-display text-[22px] font-extrabold text-[var(--text-primary)] tabular-nums">
            {report.readySourcesCount}/3
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            Form 16 · AIS/TIS · Broker P&amp;L
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">Matched Heads</div>
          <div className="mt-1 font-display text-[22px] font-extrabold text-[var(--success)] tabular-nums">
            {report.matchedCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Variance ≤ ₹100 rounding</div>
        </div>
        <div
          className={`rounded-[var(--radius-card)] border p-4 ${
            report.mismatchCount > 0
              ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)]'
              : 'border-[var(--border)] bg-[var(--bg-surface)]'
          }`}
        >
          <div
            className={`micro-label text-[10px] ${
              report.mismatchCount > 0 ? 'text-[var(--danger)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Active Mismatches
          </div>
          <div
            className={`mt-1 font-display text-[22px] font-extrabold tabular-nums ${
              report.mismatchCount > 0 ? 'text-[var(--danger)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {report.mismatchCount}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {report.mismatchCount > 0 ? 'Review before submitting ITR' : 'Clean across compared sources'}
          </div>
        </div>
      </div>

      {/* Comparison Matrix */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[11.5px]">
            <thead className="border-b border-[var(--border)] bg-[var(--bg-elevated)]">
              <tr className="font-display text-[9.5px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
                <th className="px-3 py-2.5">Income / Credit Head</th>
                <th className="px-1.5 py-2.5 text-right">Entered</th>
                <th className="px-1.5 py-2.5 text-right">Form 16</th>
                <th className="px-1.5 py-2.5 text-right">AIS / TIS</th>
                <th className="px-1.5 py-2.5 text-right">Broker P&amp;L</th>
                <th className="px-3 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] tabular-nums">
              {report.rows.map((row) => {
                const canForm16 = row.key === 'grossSalary' || row.key === 'tdsTotal';
                const canBroker =
                  row.key === 'dividends' || row.key === 'stcg111A' || row.key === 'ltcg112A';
                return (
                  <React.Fragment key={row.key}>
                    <tr className="align-middle hover:bg-[var(--bg-canvas)]/50">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[var(--text-primary)] leading-tight">{row.label}</div>
                        <div className="text-[10px] text-[var(--text-secondary)]">{row.sectionTag}</div>
                      </td>
                      <td className="px-1.5 py-2.5 text-right font-semibold text-[var(--text-primary)] whitespace-nowrap">
                        {formatINR(row.entered)}
                      </td>
                      <td className="px-1.5 py-2 text-right">
                        {canForm16 ? (
                          <input
                            type="number"
                            aria-label={`${row.label} Form 16`}
                            value={row.form16 ?? ''}
                            onChange={(e) => updateSourceField('form16', row.key, e.target.value)}
                            placeholder="—"
                            className="w-[80px] rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-1 text-right text-[11px] tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:border-[var(--accent)] focus:outline-none"
                          />
                        ) : (
                          <span className="text-[var(--text-secondary)]/50 text-[10.5px]">N/A</span>
                        )}
                      </td>
                      <td className="px-1.5 py-2 text-right">
                        <input
                          type="number"
                          aria-label={`${row.label} AIS`}
                          value={row.ais ?? ''}
                          onChange={(e) => updateSourceField('ais', row.key, e.target.value)}
                          placeholder="—"
                          className="w-[80px] rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-1 text-right text-[11px] tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:border-[var(--accent)] focus:outline-none"
                        />
                      </td>
                      <td className="px-1.5 py-2 text-right">
                        {canBroker ? (
                          <input
                            type="number"
                            aria-label={`${row.label} Broker`}
                            value={row.broker ?? ''}
                            onChange={(e) => updateSourceField('broker', row.key, e.target.value)}
                            placeholder="—"
                            className="w-[80px] rounded border border-[var(--border)] bg-[var(--bg-canvas)] px-1.5 py-1 text-right text-[11px] tabular-nums [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:border-[var(--accent)] focus:outline-none"
                          />
                        ) : (
                          <span className="text-[var(--text-secondary)]/50 text-[10.5px]">N/A</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {row.status === 'matched' && (
                          <span className="inline-flex items-center gap-1 font-display text-[9.5px] font-bold text-[var(--success)] uppercase">
                            <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={2} />
                            Match
                          </span>
                        )}
                        {row.status === 'minor-diff' && (
                          <span className="inline-flex items-center gap-1 font-display text-[9.5px] font-bold text-[var(--accent)] uppercase">
                            <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={2} />
                            ±₹{Math.round(row.maxDiff)}
                          </span>
                        )}
                        {row.status === 'mismatch' && (
                          <span className="inline-flex items-center gap-1 font-display text-[9.5px] font-bold text-[var(--danger)] uppercase">
                            <AlertTriangle className="h-3 w-3 shrink-0" strokeWidth={2} />
                            Diff {formatINR(row.maxDiff)}
                          </span>
                        )}
                        {(row.status === 'single-source' || row.status === 'empty') && (
                          <span className="inline-flex items-center gap-1 font-display text-[9.5px] font-bold text-[var(--text-secondary)] uppercase">
                            <Minus className="h-3 w-3 shrink-0" strokeWidth={2} />
                            {row.status === 'empty' ? 'Empty' : '1 Src'}
                          </span>
                        )}
                      </td>
                    </tr>
                    {row.status === 'mismatch' && (() => {
                      const crossDeltas: string[] = [];
                      if (
                        row.form16 !== null &&
                        row.ais !== null &&
                        Math.abs(row.form16 - row.ais) > 100
                      ) {
                        crossDeltas.push(
                          `Form 16 vs AIS: ${formatINR(Math.abs(row.form16 - row.ais))}`,
                        );
                      }
                      if (
                        row.ais !== null &&
                        row.broker !== null &&
                        Math.abs(row.ais - row.broker) > 100
                      ) {
                        crossDeltas.push(
                          `AIS vs Broker: ${formatINR(Math.abs(row.ais - row.broker))}`,
                        );
                      }
                      const applyCandidates = [
                        row.form16 !== null && Math.abs(row.entered - row.form16) > 0
                          ? { label: 'Use Form 16', value: row.form16 }
                          : null,
                        row.ais !== null && Math.abs(row.entered - row.ais) > 0
                          ? { label: 'Use AIS', value: row.ais }
                          : null,
                        row.broker !== null && Math.abs(row.entered - row.broker) > 0
                          ? { label: 'Use Broker', value: row.broker }
                          : null,
                      ].filter((c): c is { label: string; value: number } => Boolean(c));

                      return (
                        <tr className="bg-[var(--danger-soft)]/50">
                          <td colSpan={6} className="px-3.5 py-2 text-[11px] font-medium text-[var(--danger)]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <span>{row.hint}</span>
                                {crossDeltas.length > 0 && (
                                  <span className="ml-2 font-semibold text-[var(--text-primary)]">
                                    ({crossDeltas.join(' · ')})
                                  </span>
                                )}
                              </div>
                              {onApplyReconciledValue && applyCandidates.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  {applyCandidates.map((cand) => (
                                    <button
                                      key={cand.label}
                                      type="button"
                                      onClick={() => onApplyReconciledValue(row.key, cand.value)}
                                      className="inline-flex min-h-[26px] items-center rounded border border-[var(--border)] bg-[var(--bg-surface)] px-2 py-0.5 font-display text-[9.5px] font-bold tracking-wider text-[var(--text-primary)] uppercase hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap"
                                    >
                                      {cand.label} ({formatINR(cand.value)})
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })()}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Compact Source Diagnostics & CA Handoff Notes */}
      {linkedSourceDetails.length > 0 && (
        <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="micro-label text-[10px] text-[var(--accent)]">
              Linked Source Attribution &amp; CA Notes
            </div>
            <span className="text-[11px] text-[var(--text-secondary)]">
              Auto-captured from local imports
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {linkedSourceDetails.map(({ key, tag, snap }) => (
              <div
                key={key}
                className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[11px]"
              >
                <div className="font-display text-[10px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  {tag} · {snap.sourceLabel}
                </div>
                <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[var(--text-secondary)] tabular-nums">
                  {snap.deductorTan && <span>TAN {snap.deductorTan}</span>}
                  {snap.assessmentYear && <span>{snap.assessmentYear}</span>}
                  {(snap.parsedTradeCount ?? 0) > 0 && <span>{snap.parsedTradeCount} trades</span>}
                  {(snap.skippedRowsCount ?? 0) > 0 && <span>{snap.skippedRowsCount} skipped</span>}
                  {(snap.stcl ?? 0) > 0 && <span>STCL {formatINR(snap.stcl!)}</span>}
                  {(snap.ltcl ?? 0) > 0 && <span>LTCL {formatINR(snap.ltcl!)}</span>}
                </div>
                {snap.caNotes && snap.caNotes.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-[10.5px] leading-snug text-[var(--text-secondary)]">
                    {snap.caNotes.slice(0, 2).map((note) => (
                      <li key={note}>• {note}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
