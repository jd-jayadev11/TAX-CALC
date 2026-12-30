import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  CalendarClock,
  Coins,
  Compass,
  FileSpreadsheet,
  GitCompareArrows,
  Globe2,
  Home,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Send,
  ShieldCheck,
  TrendingUp,
  UploadCloud,
  Users,
} from 'lucide-react';
import { EntityType, HeadBadges, NavTabId } from '../engine/types';
import { formatINRCompact } from '../utils/formatters';

interface NavBadgeContext {
  badges: HeadBadges;
  entityType: EntityType;
  itrForm: string;
  advanceTaxBadge: string;
  advisoryCount: number;
  globalBadge?: string;
  reconMismatchCount?: number;
  profileCount?: number;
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
    id: 'overview',
    label: 'OVERVIEW',
    shortLabel: 'Home',
    icon: LayoutDashboard,
    getBadge: () => ({ text: 'LIVE', accent: true }),
  },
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
    label: 'TAXES PAID',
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
    id: 'global-assets',
    label: 'GLOBAL & CFL',
    shortLabel: 'Global',
    icon: Globe2,
    getBadge: (ctx) => ({
      text: ctx.globalBadge || 'FA/AL',
      accent: Boolean(ctx.globalBadge && ctx.globalBadge !== '0'),
      muted: !ctx.globalBadge || ctx.globalBadge === '0',
    }),
  },
  {
    id: 'reconciliation',
    label: 'AIS MATCH',
    shortLabel: 'Match',
    icon: GitCompareArrows,
    getBadge: (ctx) => ({
      text:
        ctx.reconMismatchCount && ctx.reconMismatchCount > 0
          ? `${ctx.reconMismatchCount} DIFF`
          : 'SYNC',
      accent: Boolean(ctx.reconMismatchCount && ctx.reconMismatchCount > 0),
      muted: !ctx.reconMismatchCount,
    }),
  },
  {
    id: 'family-hub',
    label: 'FAMILY HUB',
    shortLabel: 'Family',
    icon: Users,
    getBadge: (ctx) => ({
      text: `${ctx.profileCount ?? 1} PROF`,
      accent: (ctx.profileCount ?? 1) > 1,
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
    label: 'TAX SUMMARY',
    shortLabel: 'Summary',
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
  globalBadge?: string;
  reconMismatchCount?: number;
  profileCount?: number;
  adaptiveSidebarDefault?: boolean;
  onRecordSidebarPreference?: (collapsed: boolean) => void;
}

export function DesktopSidebarNav({
  activeTab,
  onSelectTab,
  badges,
  entityType,
  itrForm,
  advanceTaxBadge,
  advisoryCount,
  globalBadge,
  reconMismatchCount,
  profileCount,
  adaptiveSidebarDefault = false,
  onRecordSidebarPreference,
}: SidebarNavProps) {
  const [collapsed, setCollapsed] = useState<boolean>(adaptiveSidebarDefault);

  useEffect(() => {
    setCollapsed(adaptiveSidebarDefault);
  }, [adaptiveSidebarDefault]);

  const handleToggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    onRecordSidebarPreference?.(next);
  };
  const ctx: NavBadgeContext = {
    badges,
    entityType,
    itrForm,
    advanceTaxBadge,
    advisoryCount,
    globalBadge,
    reconMismatchCount,
    profileCount,
  };

  const navGroups: { heading: string; ids: NavTabId[] }[] = [
    { heading: 'WORKSPACE', ids: ['overview'] },
    {
      heading: 'INCOME & DEDUCTIONS',
      ids: [
        'salary',
        'house-property',
        'business',
        'capital-gains',
        'other-sources',
        'deductions',
        'taxes-paid',
      ],
    },
    {
      heading: 'PLANNING & FILING',
      ids: [
        'advance-tax',
        'global-assets',
        'reconciliation',
        'family-hub',
        'advisory',
        'import',
        'filing-copilot',
        'computation',
      ],
    },
  ];

  const groups = navGroups.map((group) => ({
    ...group,
    items: group.ids
      .map((id) => NAV_ITEMS.find((n) => n.id === id))
      .filter((it): it is NavItem => Boolean(it)),
  }));

  return (
    <aside
      aria-label="Tax modules navigation"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={`no-print hidden lg:flex shrink-0 flex-col lg:h-full lg:py-5 overflow-hidden transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        collapsed ? 'w-[64px]' : 'w-[248px]'
      }`}
    >
      <div className="theme-surface flex max-h-full flex-col overflow-y-auto overflow-x-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-2">
        <div
          className={`mb-2 flex h-11 shrink-0 items-center border-b border-[var(--border)]/60 px-1.5 ${
            collapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <span
            aria-hidden={collapsed}
            className={`micro-label text-[9.5px] tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap overflow-hidden transition-opacity duration-150 ${
              collapsed ? 'opacity-0 w-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            MODULES
          </span>
          <button
            type="button"
            onClick={handleToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            data-testid="sidebar-collapse-toggle"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <nav className="flex flex-col gap-3">
          {groups.map((group, groupIdx) => (
            <div
              key={group.heading}
              className={
                groupIdx > 0
                  ? 'border-t border-[var(--border)]/60 pt-2.5 flex flex-col gap-0.5'
                  : 'flex flex-col gap-0.5'
              }
            >
              <div
                aria-hidden={collapsed}
                className={`px-2.5 micro-label text-[9.5px] tracking-[0.12em] text-[var(--text-secondary)] whitespace-nowrap overflow-hidden transition-opacity duration-150 ${
                  collapsed ? 'h-0 pb-0 opacity-0 w-0 pointer-events-none' : 'pb-1 opacity-100'
                }`}
              >
                {group.heading}
              </div>
              {group.items
                .map((item) => {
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
                      aria-label={collapsed ? item.shortLabel : undefined}
                      title={collapsed ? `${item.shortLabel} · ${badge.text}` : undefined}
                      className={`group relative flex w-full items-center overflow-hidden rounded-[var(--radius-control)] transition-colors ${
                        collapsed
                          ? 'justify-center px-1.5 py-2'
                          : 'justify-between gap-2 px-2.5 py-2 text-left'
                      } ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--accent)]"
                        />
                      )}
                      <span className={`flex items-center min-w-0 ${collapsed ? 'justify-center' : 'flex-1 gap-2'}`}>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                          }`}
                          strokeWidth={1.75}
                        />
                        <span
                          aria-hidden={collapsed}
                          className={`font-display text-[10.5px] font-bold tracking-[0.04em] leading-tight whitespace-nowrap overflow-hidden transition-opacity duration-150 ${
                            collapsed ? 'opacity-0 w-0 pointer-events-none' : 'min-w-0 flex-1 truncate opacity-100'
                          }`}
                        >
                          {item.label}
                        </span>
                      </span>
                      <span
                        aria-hidden={collapsed}
                        className={`shrink-0 tabular-nums whitespace-nowrap overflow-hidden transition-opacity duration-150 ${
                          collapsed ? 'opacity-0 w-0 pointer-events-none' : 'opacity-100'
                        } ${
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
            </div>
          ))}
        </nav>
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
  globalBadge,
  reconMismatchCount,
  profileCount,
}: SidebarNavProps) {
  const ctx: NavBadgeContext = {
    badges,
    entityType,
    itrForm,
    advanceTaxBadge,
    advisoryCount,
    globalBadge,
    reconMismatchCount,
    profileCount,
  };
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [activeTab]);

  return (
    <nav
      aria-label="Mobile tax modules"
      className="no-print lg:hidden border-b border-[var(--border)] bg-[var(--bg-surface)]"
    >
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1.5 pwa-safe-x">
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
              ref={active ? activeBtnRef : undefined}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 leading-none transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="font-display text-[11px] font-bold tracking-wider uppercase leading-none">
                {item.shortLabel}
              </span>
              {showBadge && (
                <span
                  className={`text-[10px] font-semibold tabular-nums leading-none ${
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

const MOBILE_BOTTOM_TABS: {
  id: NavTabId;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard },
  { id: 'salary', label: 'Salary', icon: Briefcase },
  { id: 'family-hub', label: 'Family', icon: Users },
  { id: 'filing-copilot', label: 'Co-Pilot', icon: Send },
  { id: 'computation', label: 'Sheet', icon: FileSpreadsheet },
];

export function MobileBottomNav({
  activeTab,
  onSelectTab,
}: {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
}) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md pwa-safe-bottom"
    >
      <div className="mx-auto grid max-w-3xl grid-cols-5 items-center justify-items-center pwa-safe-x">
        {MOBILE_BOTTOM_TABS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[50px] w-full flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-center transition-colors ${
                active
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2px] w-7 -translate-x-1/2 rounded-b bg-[var(--accent)]"
                />
              )}
              <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.75} />
              <span className="max-w-full truncate font-display text-[10px] font-bold uppercase leading-tight tracking-[0.02em]">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
