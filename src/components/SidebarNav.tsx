import React from 'react';
import {
  Briefcase,
  Building2,
  CalendarClock,
  Coins,
  Compass,
  FileSpreadsheet,
  Home,
  Receipt,
  Send,
  ShieldCheck,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { EntityType, HeadBadges, NavTabId } from '../engine/types';
import { formatINRCompact } from '../utils/formatters';

interface NavBadgeContext {
  badges: HeadBadges;
  entityType: EntityType;
  itrForm: string;
  advanceTaxBadge: string;
  advisoryCount: number;
}

interface NavItem {
  id: NavTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  getBadge: (ctx: NavBadgeContext) => { text: string; accent?: boolean; muted?: boolean };
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'salary',
    label: 'SALARY',
    shortLabel: 'Salary',
    icon: Briefcase,
    getBadge: (ctx) =>
      ctx.entityType === 'huf'
        ? { text: 'N/A', muted: true }
        : { text: formatINRCompact(ctx.badges.salary) },
  },
  {
    id: 'house-property',
    label: 'HOUSE PROPERTY',
    shortLabel: 'Property',
    icon: Home,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.houseProperty) }),
  },
  {
    id: 'business',
    label: 'BUSINESS & F&O',
    shortLabel: 'Business',
    icon: Building2,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.business) }),
  },
  {
    id: 'capital-gains',
    label: 'CAPITAL GAINS',
    shortLabel: 'Cap Gains',
    icon: TrendingUp,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.capitalGains) }),
  },
  {
    id: 'other-sources',
    label: 'OTHER SOURCES',
    shortLabel: 'Other',
    icon: Coins,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.otherSources) }),
  },
  {
    id: 'deductions',
    label: 'DEDUCTIONS',
    shortLabel: 'Deductions',
    icon: ShieldCheck,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.deductionsOld) }),
  },
  {
    id: 'taxes-paid',
    label: 'TAXES PAID (TDS/ADV)',
    shortLabel: 'Taxes Paid',
    icon: Receipt,
    getBadge: (ctx) => ({ text: formatINRCompact(ctx.badges.taxesPaid) }),
  },
  {
    id: 'advance-tax',
    label: 'ADVANCE TAX',
    shortLabel: 'Adv Tax',
    icon: CalendarClock,
    getBadge: (ctx) => ({
      text: ctx.advanceTaxBadge,
      accent: ctx.advanceTaxBadge !== 'EXEMPT' && ctx.advanceTaxBadge !== '₹0',
    }),
  },
  {
    id: 'advisory',
    label: 'SMART ADVISORY',
    shortLabel: 'Advisory',
    icon: Compass,
    getBadge: (ctx) => ({
      text: ctx.advisoryCount > 0 ? `${ctx.advisoryCount} TIPS` : '0',
      accent: ctx.advisoryCount > 0,
      muted: ctx.advisoryCount === 0,
    }),
  },
  {
    id: 'import',
    label: 'IMPORT DATA',
    shortLabel: 'Import',
    icon: UploadCloud,
    getBadge: () => ({ text: 'LOCAL', accent: true }),
  },
  {
    id: 'filing-copilot',
    label: 'FILING CO-PILOT',
    shortLabel: 'Co-Pilot',
    icon: Send,
    getBadge: () => ({ text: 'ITD', accent: true }),
  },
  {
    id: 'computation',
    label: 'COMPUTATION SHEET',
    shortLabel: 'Sheet',
    icon: FileSpreadsheet,
    getBadge: (ctx) => ({ text: ctx.itrForm.split(' ')[0], accent: true }),
  },
];

interface SidebarNavProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  badges: HeadBadges;
  entityType: EntityType;
  itrForm: string;
  advanceTaxBadge: string;
  advisoryCount: number;
}

export function DesktopSidebarNav({
  activeTab,
  onSelectTab,
  badges,
  entityType,
  itrForm,
  advanceTaxBadge,
  advisoryCount,
}: SidebarNavProps) {
  const ctx: NavBadgeContext = {
    badges,
    entityType,
    itrForm,
    advanceTaxBadge,
    advisoryCount,
  };

  return (
    <aside
      aria-label="Tax modules navigation"
      className="no-print hidden lg:flex lg:w-[264px] lg:shrink-0 lg:flex-col lg:sticky lg:top-[105px] lg:h-[calc(100vh-120px)]"
    >
      <div className="theme-surface flex max-h-full flex-col overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-2">
        <div className="px-3 pt-2 pb-2.5 micro-label text-[10px] text-[var(--text-secondary)]">
          Income Heads &amp; Schedules
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = item.getBadge(ctx);
            const isNonZero = badge.text !== '₹0' && !badge.muted;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2.5 text-left transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--accent)]"
                  />
                )}
                <span className="flex items-center gap-2 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active
                        ? 'text-[var(--accent)]'
                        : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span className="font-display text-[10.5px] font-bold tracking-[0.04em] whitespace-nowrap">
                    {item.label}
                  </span>
                </span>
                <span
                  className={`shrink-0 tabular-nums ${
                    badge.accent
                      ? 'font-display text-[10px] font-bold tracking-wider text-[var(--accent)]'
                      : isNonZero
                        ? active
                          ? 'text-[11px] font-semibold text-[var(--accent)]'
                          : 'text-[11px] font-semibold text-[var(--text-primary)]'
                        : 'text-[10.5px] font-semibold text-[var(--text-secondary)]/60'
                  }`}
                >
                  {badge.text}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Quiet statutory footnote */}
      <div className="mt-3 px-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        100% client-side deterministic engine. Family vault saved locally in browser.
      </div>
    </aside>
  );
}

export function MobileHorizontalNav({
  activeTab,
  onSelectTab,
  badges,
  entityType,
  itrForm,
  advanceTaxBadge,
  advisoryCount,
}: SidebarNavProps) {
  const ctx: NavBadgeContext = {
    badges,
    entityType,
    itrForm,
    advanceTaxBadge,
    advisoryCount,
  };

  return (
    <nav
      aria-label="Mobile tax modules"
      className="no-print lg:hidden border-b border-[var(--border)] bg-[var(--bg-surface)]"
    >
      <div className="no-scrollbar flex items-center gap-1 overflow-x-auto px-3 py-2">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          const badge = item.getBadge(ctx);
          const showBadge =
            badge.text !== '₹0' &&
            badge.text !== 'LOCAL' &&
            badge.text !== 'N/A' &&
            badge.text !== '0';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="font-display text-[11px] font-bold tracking-wider uppercase">
                {item.shortLabel}
              </span>
              {showBadge && (
                <span
                  className={`text-[10px] font-semibold tabular-nums ${
                    active ? 'opacity-90' : 'text-[var(--accent)]'
                  }`}
                >
                  {badge.text}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
