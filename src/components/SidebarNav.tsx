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
    label: 'AIS RECONCILE',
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
  globalBadge?: string;
  reconMismatchCount?: number;
  profileCount?: number;
}

type NavFilterMode = 'active' | 'all';
const NAV_FILTER_STORAGE_KEY = 'tax_calc_nav_filter_v1';
const NAV_FILTER_EVENT = 'tax-calc-nav-filter-change';

const CORE_WORKFLOW_TABS = new Set<NavTabId>([
  'overview',
  'import',
  'reconciliation',
  'filing-copilot',
  'computation',
]);

function readInitialNavFilter(): NavFilterMode {
  if (typeof window === 'undefined') return 'active';
  try {
    const saved = window.localStorage.getItem(NAV_FILTER_STORAGE_KEY);
    return saved === 'all' ? 'all' : 'active';
  } catch {
    return 'active';
  }
}

function useNavFilterMode(): [NavFilterMode, (next: NavFilterMode) => void] {
  const [mode, setMode] = useState<NavFilterMode>(readInitialNavFilter);

  useEffect(() => {
    const onSync = () => setMode(readInitialNavFilter());
    window.addEventListener(NAV_FILTER_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(NAV_FILTER_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const updateMode = (next: NavFilterMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(NAV_FILTER_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota/privacy restrictions
    }
    window.dispatchEvent(new Event(NAV_FILTER_EVENT));
  };

  return [mode, updateMode];
}

function isTabActiveInFilingView(
  id: NavTabId,
  activeTab: NavTabId,
  ctx: NavBadgeContext,
): boolean {
  if (id === activeTab || CORE_WORKFLOW_TABS.has(id)) return true;
  switch (id) {
    case 'salary':
      return ctx.entityType !== 'huf' && ctx.badges.salary !== 0;
    case 'house-property':
      return ctx.badges.houseProperty !== 0;
    case 'business':
      return ctx.badges.business !== 0;
    case 'capital-gains':
      return ctx.badges.capitalGains !== 0;
    case 'other-sources':
      return ctx.badges.otherSources !== 0;
    case 'deductions':
      return ctx.badges.deductionsOld !== 0;
    case 'taxes-paid':
      return ctx.badges.taxesPaid !== 0;
    case 'advance-tax':
      return ctx.advanceTaxBadge !== 'EXEMPT' && ctx.advanceTaxBadge !== '₹0';
    case 'global-assets':
      return Boolean(ctx.globalBadge && ctx.globalBadge !== '0');
    case 'advisory':
      return ctx.advisoryCount > 0;
    case 'family-hub':
      return (ctx.profileCount ?? 1) > 1;
    default:
      return true;
  }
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
}: SidebarNavProps) {
  const [filterMode, setFilterMode] = useNavFilterMode();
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

  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.ids
        .map((id) => NAV_ITEMS.find((n) => n.id === id))
        .filter((it): it is NavItem => Boolean(it))
        .filter((it) =>
          filterMode === 'all' ? true : isTabActiveInFilingView(it.id, activeTab, ctx),
        ),
    }))
    .filter((group) => group.items.length > 0);

  const visibleCount = visibleGroups.reduce((sum, g) => sum + g.items.length, 0);
  const hiddenCount = NAV_ITEMS.length - visibleCount;

  return (
    <aside
      aria-label="Tax modules navigation"
      className="no-print hidden lg:flex lg:w-[264px] lg:shrink-0 lg:flex-col lg:h-full lg:py-5 lg:overflow-hidden"
    >
      <div className="theme-surface flex max-h-full flex-col overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-2">
        <div
          role="group"
          aria-label="Navigation view filter"
          className="mb-2 grid grid-cols-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5"
        >
          {(
            [
              { id: 'active', label: 'ACTIVE' },
              { id: 'all', label: 'ALL' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterMode(opt.id)}
              aria-pressed={filterMode === opt.id}
              className={`min-h-[28px] rounded px-2 font-display text-[9.5px] font-bold tracking-[0.08em] uppercase transition-colors ${
                filterMode === opt.id
                  ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <nav className="flex flex-col gap-3">
          {visibleGroups.map((group, groupIdx) => (
            <div
              key={group.heading}
              className={
                groupIdx > 0
                  ? 'border-t border-[var(--border)]/60 pt-2.5 flex flex-col gap-0.5'
                  : 'flex flex-col gap-0.5'
              }
            >
              <div className="px-2.5 pb-1 micro-label text-[9.5px] tracking-[0.12em] text-[var(--text-secondary)]">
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
                      className={`group relative flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-left transition-colors ${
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
            </div>
          ))}
        </nav>
        {filterMode === 'active' && hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="mt-2.5 w-full rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-2 text-center font-display text-[10px] font-bold tracking-wider uppercase text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
          >
            + Show {hiddenCount} Empty Modules
          </button>
        )}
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
  const [filterMode, setFilterMode] = useNavFilterMode();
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
  const visibleItems =
    filterMode === 'all'
      ? NAV_ITEMS
      : NAV_ITEMS.filter((item) => isTabActiveInFilingView(item.id, activeTab, ctx));
  const hiddenCount = NAV_ITEMS.length - visibleItems.length;

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  }, [activeTab, filterMode]);

  return (
    <nav
      aria-label="Mobile tax modules"
      className="no-print lg:hidden border-b border-[var(--border)] bg-[var(--bg-surface)]"
    >
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto py-1.5 pwa-safe-x">
        <button
          type="button"
          onClick={() => setFilterMode(filterMode === 'active' ? 'all' : 'active')}
          aria-pressed={filterMode === 'all'}
          className="inline-flex min-h-[38px] items-center justify-center rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-display text-[10px] font-bold tracking-wider uppercase text-[var(--accent)] whitespace-nowrap shrink-0"
        >
          {filterMode === 'active' && hiddenCount > 0 ? `+${hiddenCount} ALL` : filterMode === 'active' ? 'ALL' : 'ACTIVE'}
        </button>
        {visibleItems.map((item) => {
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
