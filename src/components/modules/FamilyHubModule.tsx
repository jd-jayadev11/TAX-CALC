import React, { useMemo } from 'react';
import {
  ArrowUpRight,
  Compass,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { VaultProfile } from '../../state/vault';
import { computeFamilyConsolidatedReport } from '../../engine/stage6Engine';
import { formatINR, formatINRCompact } from '../../utils/formatters';

interface FamilyHubModuleProps {
  profiles: VaultProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onPrintFamilyPacket: () => void;
}

export function FamilyHubModule({
  profiles,
  activeProfileId,
  onSelectProfile,
  onPrintFamilyPacket,
}: FamilyHubModuleProps) {
  const report = useMemo(() => computeFamilyConsolidatedReport(profiles), [profiles]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="micro-label text-[10px] text-[var(--accent)]">
            MULTI-PROFILE VAULT · HOUSEHOLD &amp; HUF OPTIMIZER
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Consolidated Family Tax Hub
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Aggregate liabilities across SELF, SPOUSE, PARENTS, and HUF profiles with deterministic tax-splitting opportunities and printable executive packet.
          </p>
        </div>

        <button
          type="button"
          onClick={onPrintFamilyPacket}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-2 font-display text-[10.5px] font-bold tracking-wider text-[var(--accent-contrast)] uppercase hover:opacity-90 whitespace-nowrap self-start sm:self-auto"
        >
          <Printer className="h-3.5 w-3.5" strokeWidth={1.75} />
          Print Executive Family Packet
        </button>
      </div>

      {/* Household KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            Combined Gross Income
          </div>
          <div className="mt-1.5 font-display text-[21px] font-extrabold text-[var(--text-primary)] tabular-nums">
            {formatINR(report.totalGrossIncome)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {report.members.length} Active Vault Profile(s)
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            Optimal Household Tax
          </div>
          <div className="mt-1.5 font-display text-[21px] font-extrabold text-[var(--text-primary)] tabular-nums">
            {formatINR(report.totalRecommendedTax)}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
            Effective {report.combinedEffectiveRate.toFixed(2)}%
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-4">
          <div className="micro-label text-[10px] text-[var(--accent)]">
            Combined Regime Savings
          </div>
          <div className="mt-1.5 font-display text-[21px] font-extrabold text-[var(--accent)] tabular-nums">
            {formatINR(report.totalFamilySavings)}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-[var(--text-primary)]">
            Best regime picked per member
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="micro-label text-[10px] text-[var(--text-secondary)]">
            {report.totalNetPayable < 0 ? 'Net Household Refund' : 'Net Household Payable'}
          </div>
          <div
            className={`mt-1.5 font-display text-[21px] font-extrabold tabular-nums ${
              report.totalNetPayable < 0 ? 'text-[var(--success)]' : 'text-[var(--warning)]'
            }`}
          >
            {formatINR(Math.abs(report.totalNetPayable))}
          </div>
          <div className="mt-1 text-[11px] text-[var(--text-secondary)] tabular-nums">
            Paid Credits: {formatINRCompact(report.totalTaxesPaid)}
          </div>
        </div>
      </div>

      {/* Per-Member Consolidated Table */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h3 className="font-display text-[13px] font-extrabold text-[var(--text-primary)]">
              Member-by-Member Tax Position
            </h3>
          </div>
          <span className="text-[11px] text-[var(--text-secondary)]">Click a member to switch active workspace</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-[12px] tabular-nums">
            <thead className="border-b border-[var(--border)] bg-[var(--bg-elevated)] font-display text-[10px] font-bold tracking-wider text-[var(--text-secondary)] uppercase">
              <tr>
                <th className="px-4 py-2.5">Profile</th>
                <th className="px-3 py-2.5">Form / Age</th>
                <th className="px-3 py-2.5 text-right">GTI</th>
                <th className="px-3 py-2.5 text-right">New Tax</th>
                <th className="px-3 py-2.5 text-right">Old Tax</th>
                <th className="px-3 py-2.5 text-center">Winner</th>
                <th className="px-3 py-2.5 text-right">Net Due / (Ref)</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {report.members.map((m) => {
                const isActive = m.profileId === activeProfileId;
                return (
                  <tr
                    key={m.profileId}
                    className={isActive ? 'bg-[var(--accent-soft)]/40' : 'hover:bg-[var(--bg-canvas)]/60'}
                  >
                    <td className="px-4 py-3">
                      <div className="font-display text-[12px] font-bold text-[var(--text-primary)]">
                        {m.name}
                      </div>
                      <div className="text-[10.5px] text-[var(--text-secondary)]">
                        {m.entityType.toUpperCase()}
                        {m.hasScheduleFA ? ' · FA' : ''}
                        {m.hasScheduleAL ? ' · AL' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[11.5px] text-[var(--text-secondary)]">
                      {m.itrForm.split(' ')[0]} · {m.ageBracket}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-[var(--text-primary)]">
                      {formatINR(m.grossTotalIncome)}
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--text-secondary)]">
                      {formatINR(m.newTax)}
                    </td>
                    <td className="px-3 py-3 text-right text-[var(--text-secondary)]">
                      {formatINR(m.oldTax)}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span
                        className={`font-display text-[10px] font-extrabold uppercase ${
                          m.recommendedRegime === 'old'
                            ? 'text-[var(--success)]'
                            : 'text-[var(--accent)]'
                        }`}
                      >
                        {m.recommendedRegime === 'equal' ? 'EQUAL' : m.recommendedRegime}
                      </span>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-semibold ${
                        m.netPayable < 0 ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {m.netPayable < 0 ? `(${formatINR(Math.abs(m.netPayable))})` : formatINR(m.netPayable)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectProfile(m.profileId)}
                        className="inline-flex items-center gap-1 font-display text-[10px] font-bold tracking-wider text-[var(--accent)] uppercase hover:underline"
                      >
                        {isActive ? 'Active' : 'Switch'}
                        {!isActive && <ArrowUpRight className="h-3 w-3" strokeWidth={2} />}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Deterministic Family Splitting Tips */}
      <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex items-center gap-2 mb-3">
          <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} />
          <h3 className="font-display text-[14px] font-extrabold text-[var(--text-primary)]">
            Family Tax-Splitting &amp; HUF Optimization Insights
          </h3>
        </div>

        {report.tips.length === 0 ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-4 text-[12px] text-[var(--text-secondary)]">
            <ShieldCheck className="h-4 w-4 text-[var(--success)]" strokeWidth={1.75} />
            Your household vault appears balanced. Add SPOUSE, PARENTS, or HUF profiles with income data to unlock cross-member splitting tips.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {report.tips.map((tip) => (
              <div
                key={tip.id}
                className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-display text-[12px] font-bold text-[var(--text-primary)]">
                    {tip.title}
                  </div>
                  <span className="shrink-0 font-display text-[10px] font-bold text-[var(--success)] tabular-nums">
                    ~{formatINRCompact(tip.estimatedBenefit)}
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] font-display font-bold uppercase tracking-wider text-[var(--accent)]">
                  Target: {tip.targetProfileName}
                </div>
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                  {tip.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
