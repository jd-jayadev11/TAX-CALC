import React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { NavTabId } from '../engine/types';

export interface GuidedFilingStep {
  id: NavTabId;
  label: string;
}

export const GUIDED_FILING_SEQUENCE: GuidedFilingStep[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'import', label: 'Import Data' },
  { id: 'salary', label: 'Salary' },
  { id: 'house-property', label: 'House Property' },
  { id: 'business', label: 'Business & F&O' },
  { id: 'capital-gains', label: 'Capital Gains' },
  { id: 'other-sources', label: 'Other Sources' },
  { id: 'deductions', label: 'Deductions' },
  { id: 'taxes-paid', label: 'Taxes Paid' },
  { id: 'advance-tax', label: 'Advance Tax' },
  { id: 'global-assets', label: 'Global & CFL' },
  { id: 'reconciliation', label: 'AIS Reconcile' },
  { id: 'advisory', label: 'Smart Advisory' },
  { id: 'computation', label: 'Computation Sheet' },
  { id: 'filing-copilot', label: 'Filing Co-Pilot' },
  { id: 'family-hub', label: 'Family Hub' },
];

interface GuidedStepBarProps {
  activeTab: NavTabId;
  onNavigate: (tab: NavTabId) => void;
}

export function GuidedStepBar({ activeTab, onNavigate }: GuidedStepBarProps) {
  const index = GUIDED_FILING_SEQUENCE.findIndex((s) => s.id === activeTab);
  if (index === -1) return null;

  const total = GUIDED_FILING_SEQUENCE.length;
  const current = GUIDED_FILING_SEQUENCE[index];
  const prev = index > 0 ? GUIDED_FILING_SEQUENCE[index - 1] : null;
  const next = index < total - 1 ? GUIDED_FILING_SEQUENCE[index + 1] : null;

  return (
    <nav
      aria-label="Guided filing step navigation"
      className="no-print mt-6 flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3.5"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums whitespace-nowrap sm:order-2">
          <span className="font-semibold text-[var(--text-primary)]">
            Step {index + 1} of {total}
          </span>
          <span aria-hidden="true">·</span>
          <span>{current.label}</span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:contents">
          <div className="min-w-0 sm:flex-1 sm:order-1">
            {prev ? (
              <button
                type="button"
                onClick={() => onNavigate(prev.id)}
                className="inline-flex min-h-[42px] w-full sm:w-auto max-w-full items-center justify-center sm:justify-start gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{prev.label}</span>
              </button>
            ) : (
              <span className="inline-flex min-h-[42px] items-center text-xs text-[var(--text-secondary)]">
                Start of flow
              </span>
            )}
          </div>

          <div className="flex min-w-0 sm:flex-1 justify-end sm:order-3">
            {next ? (
              <button
                type="button"
                onClick={() => onNavigate(next.id)}
                className="inline-flex min-h-[42px] w-full sm:w-auto max-w-full items-center justify-center sm:justify-end gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-contrast)] transition-opacity hover:opacity-90 whitespace-nowrap"
              >
                <span className="truncate">Next: {next.label}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('overview')}
                className="inline-flex min-h-[42px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap"
              >
                <span>Overview</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="flex w-full gap-1"
      >
        {GUIDED_FILING_SEQUENCE.map((step, i) => (
          <div
            key={step.id}
            className={`h-1 flex-1 rounded-full transition-colors ${
              i <= index ? 'bg-[var(--accent)]' : 'bg-[var(--bg-elevated)]'
            }`}
          />
        ))}
      </div>
    </nav>
  );
}
