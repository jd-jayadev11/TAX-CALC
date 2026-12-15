import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Info,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CapitalGainsExemptionsInput,
  CapitalGainsHarvestingInput,
  NavTabId,
  TaxComparisonResult,
  TaxInputState,
} from '../../engine/types';
import { AdvisoryPriority, SmartAdvisoryReport } from '../../engine/advisoryEngine';
import { formatINR } from '../../utils/formatters';
import { CapitalGainsStudioSection } from './CapitalGainsStudioSection';

interface AdvisoryModuleProps {
  state: TaxInputState;
  result: TaxComparisonResult;
  report: SmartAdvisoryReport;
  onNavigateTab: (tab: NavTabId) => void;
  onUpdateExemptions: (
    updater: (prev: CapitalGainsExemptionsInput) => CapitalGainsExemptionsInput,
  ) => void;
  onUpdateHarvesting: (patch: Partial<CapitalGainsHarvestingInput>) => void;
}

type AdvisorySubView = 'actions' | 'studio';

function getPriorityStyle(priority: AdvisoryPriority) {
  switch (priority) {
    case 'high':
      return {
        border: 'border-l-[3px] border-l-[var(--accent)]',
        badge: 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]',
        label: 'HIGH IMPACT',
        Icon: ShieldCheck,
      };
    case 'medium':
      return {
        border: 'border-l-[3px] border-l-[var(--warning)]',
        badge: 'border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]',
        label: 'OPTIMIZE',
        Icon: AlertTriangle,
      };
    default:
      return {
        border: 'border-l-[3px] border-l-[var(--border)]',
        badge: 'border-[var(--border)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]',
        label: 'ADVISORY',
        Icon: Info,
      };
  }
}

export function AdvisoryModule({
  state,
  result,
  report,
  onNavigateTab,
  onUpdateExemptions,
  onUpdateHarvesting,
}: AdvisoryModuleProps) {
  const [subView, setSubView] = useState<AdvisorySubView>('actions');

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div>
          <div className="micro-label text-[var(--accent)]">
            DETERMINISTIC SMART CA ADVISORY · ZERO-AI RULE ENGINE
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Tax Optimization &amp; Compliance Advisory
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Ranked, rupee-quantified statutory opportunities computed synchronously across both New &amp; Old Regimes for TY 2026–27.
          </p>
        </div>

        {/* Sub-view Switcher */}
        <div
          role="tablist"
          aria-label="Advisory workspace views"
          className="flex items-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] p-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'actions'}
            onClick={() => setSubView('actions')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
              subView === 'actions'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Compass className="h-3.5 w-3.5" strokeWidth={1.75} />
            Action Plan ({report.opportunityCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subView === 'studio'}
            onClick={() => setSubView('studio')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase transition-colors whitespace-nowrap ${
              subView === 'studio'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
            CG Exemption Studio
          </button>
        </div>
      </div>

      {/* Executive Opportunity Summary Strip */}
      <section className="theme-surface grid grid-cols-1 gap-4 sm:grid-cols-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5">
        <div>
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            Active Opportunities &amp; Alerts
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
            {report.opportunityCount}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Statutory checks evaluated live
          </div>
        </div>

        <div>
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            Quantifiable Potential Savings
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold tabular-nums text-[var(--success)]">
            {formatINR(report.totalPotentialSavings)}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Combined tax &amp; future basis shields
          </div>
        </div>

        <div>
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            Current Optimal Regime
          </div>
          <div className="mt-1 font-display text-2xl font-extrabold uppercase tracking-tight text-[var(--accent)]">
            {result.recommendedRegime === 'old'
              ? 'Old Regime'
              : result.recommendedRegime === 'new'
                ? 'New Regime'
                : 'Equal'}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Recommended filing: <strong>{result.itr.form}</strong>
          </div>
        </div>
      </section>

      {subView === 'actions' ? (
        report.cards.length === 0 ? (
          <section className="theme-surface rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-8 text-center">
            <CheckCircle2
              className="mx-auto h-8 w-8 text-[var(--success)]"
              strokeWidth={1.75}
            />
            <h2 className="mt-3 font-display text-base font-bold text-[var(--text-primary)]">
              No Open Statutory Opportunities Detected
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Enter your Salary, Business, Capital Gains, or HRA figures (or load a Quick Demo profile in the top bar) to unlock live rupee-quantified optimization cards.
            </p>
          </section>
        ) : (
          <div className="flex flex-col gap-4">
            {report.cards.map((card) => {
              const style = getPriorityStyle(card.priority);
              const Icon = style.Icon;
              const opensStudioLocally =
                card.id === 'adv-sec82-85' ||
                card.id === 'adv-sec86-54f' ||
                card.id === 'adv-112a-harvest' ||
                card.id === 'adv-loss-harvest';

              return (
                <article
                  key={card.id}
                  className={`theme-surface rounded-[var(--radius-card)] border border-[var(--border)] ${style.border} bg-[var(--bg-surface)] p-5`}
                >
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            card.priority === 'high'
                              ? 'text-[var(--accent)]'
                              : card.priority === 'medium'
                                ? 'text-[var(--warning)]'
                                : 'text-[var(--text-secondary)]'
                          }`}
                          strokeWidth={1.75}
                        />
                        <span className="micro-label text-[10px] text-[var(--accent)]">
                          {card.sectionTag}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          · {card.category}
                        </span>
                      </div>
                      <h2 className="mt-1.5 font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
                        {card.title}
                      </h2>
                    </div>

                    <div
                      className={`self-start shrink-0 rounded-[var(--radius-control)] border px-3 py-1.5 font-display text-[10.5px] font-extrabold tracking-wider uppercase tabular-nums ${style.badge}`}
                    >
                      {card.savingLabel}
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {card.summary}
                  </p>

                  <ul className="mt-3.5 space-y-1.5 border-t border-[var(--border)] pt-3">
                    {card.actionSteps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-snug text-[var(--text-primary)]"
                      >
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                    {opensStudioLocally && (
                      <button
                        type="button"
                        onClick={() => setSubView('studio')}
                        className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 font-display text-[10.5px] font-bold tracking-wider uppercase text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Launch Studio Here
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigateTab(card.jumpTab)}
                      className="flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-1.5 font-display text-[10.5px] font-bold tracking-wider uppercase text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                    >
                      {card.ctaLabel}
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : (
        <CapitalGainsStudioSection
          state={state}
          result={result}
          onUpdateExemptions={onUpdateExemptions}
          onUpdateHarvesting={onUpdateHarvesting}
          compactHeader
        />
      )}
    </div>
  );
}
