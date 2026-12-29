import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronUp, Scale, X } from 'lucide-react';
import { RegimeResult, TaxComparisonResult } from '../engine/types';
import { formatINR, formatINRCompact, formatPercent } from '../utils/formatters';

interface IntelligenceDockProps {
  result: TaxComparisonResult;
  onOpenComputation: () => void;
  mobileSheetOpen: boolean;
  onSetMobileSheetOpen: (open: boolean) => void;
}

function RegimeCard({
  title,
  subTag,
  res,
  isWinner,
}: {
  title: string;
  subTag?: string;
  res: RegimeResult;
  isWinner: boolean;
}) {
  const isRefund = res.netTaxPayable < 0;
  const totalRelief = res.rebate87A + res.marginalRelief87A;
  const surchargeAndCess = res.surcharge + res.healthEducationCess;
  const fullTaxStr = formatINR(res.totalTaxLiability);
  const isExtremeTax = Math.abs(res.totalTaxLiability) >= 1_00_00_00_000;
  const displayTaxStr = isExtremeTax ? formatINRCompact(res.totalTaxLiability) : fullTaxStr;
  const heroSizeClass = isExtremeTax
    ? 'text-base leading-snug'
    : fullTaxStr.length >= 13
      ? 'text-[13.5px] leading-snug'
      : fullTaxStr.length >= 11
        ? 'text-[15px] leading-snug'
        : 'text-lg';

  return (
    <motion.div
      layout
      initial={{ opacity: 0.92, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={`theme-surface min-w-0 overflow-hidden flex flex-col rounded-[var(--radius-control)] border p-3 transition-colors duration-200 ${
        isWinner
          ? 'border-[var(--accent)] bg-[var(--accent-soft)]/55'
          : 'border-[var(--border)] bg-[var(--bg-canvas)]/70'
      }`}
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="micro-label text-[10px] tracking-[0.08em] text-[var(--text-primary)] whitespace-nowrap">
          {title}
        </span>
        <div className="h-[13px] flex items-center">
          <AnimatePresence mode="wait" initial={false}>
            {isWinner ? (
              <motion.span
                key="best"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.16 }}
                className="font-display text-[9.5px] font-extrabold uppercase tracking-wider text-[var(--accent)] whitespace-nowrap"
              >
                BEST OPTION
              </motion.span>
            ) : subTag ? (
              <motion.span
                key="sub"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="font-display text-[9.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)] whitespace-nowrap"
              >
                {subTag}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={`${title}-${Math.round(res.totalTaxLiability)}`}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          title={fullTaxStr}
          className={`mt-1.5 min-w-0 font-display font-extrabold tracking-tight tabular-nums text-[var(--text-primary)] whitespace-nowrap truncate ${heroSizeClass}`}
        >
          {displayTaxStr}
        </motion.div>
      </AnimatePresence>
      {isExtremeTax && (
        <div
          title={fullTaxStr}
          className="mt-0.5 text-[10px] leading-tight text-[var(--text-secondary)] tabular-nums truncate"
        >
          {fullTaxStr}
        </div>
      )}

      <div className="mt-2.5 flex flex-col gap-1 border-t border-[var(--border)] pt-2 text-[11px]">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">Gross</span>
          <span className="font-semibold tabular-nums whitespace-nowrap">
            {formatINRCompact(res.commonGrossIncome)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">Deductions</span>
          <span className="font-semibold tabular-nums text-[var(--success)] whitespace-nowrap">
            −{formatINRCompact(res.totalAllDeductionsAndExemptions)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">Taxable</span>
          <motion.span
            key={`ti-${Math.round(res.totalTaxableIncome)}`}
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
            className="font-semibold tabular-nums whitespace-nowrap"
          >
            {formatINRCompact(res.totalTaxableIncome)}
          </motion.span>
        </div>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">Base Tax</span>
          <span className="font-semibold tabular-nums whitespace-nowrap">
            {formatINRCompact(res.taxBeforeRebate)}
          </span>
        </div>
        <AnimatePresence initial={false}>
          {totalRelief > 0 && (
            <motion.div
              key="relief"
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center justify-between gap-1.5 overflow-hidden"
            >
              <span className="text-[var(--text-secondary)] whitespace-nowrap">87A Relief</span>
              <span className="font-semibold tabular-nums text-[var(--success)] whitespace-nowrap">
                −{formatINRCompact(totalRelief)}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">Cess & Sur.</span>
          <span className="font-semibold tabular-nums whitespace-nowrap">
            {formatINRCompact(surchargeAndCess)}
          </span>
        </div>

        <div className="mt-1 flex items-center justify-between gap-1.5 border-t border-[var(--border)] pt-1.5 font-semibold">
          <span className="text-[var(--text-secondary)] whitespace-nowrap">
            {isRefund ? 'Refund' : 'Payable'}
          </span>
          <span
            className={`tabular-nums whitespace-nowrap ${
              isRefund ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {formatINRCompact(Math.abs(res.netTaxPayable))}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

function IntelligenceContent({
  result,
  onOpenComputation,
}: {
  result: TaxComparisonResult;
  onOpenComputation: () => void;
}) {
  const { newRegime, oldRegime, recommendedRegime, taxSavings, breakeven, itr } = result;
  const winnerRegime = recommendedRegime === 'old' ? oldRegime : newRegime;

  // Winner Banner text
  const fullSavingsStr = formatINR(taxSavings);
  const bannerSavingsStr =
    Math.abs(taxSavings) >= 1_00_00_00_000 ? formatINRCompact(taxSavings) : fullSavingsStr;
  const fullEqualTaxStr = formatINR(newRegime.totalTaxLiability);
  const bannerEqualTaxStr =
    Math.abs(newRegime.totalTaxLiability) >= 1_00_00_00_000
      ? formatINRCompact(newRegime.totalTaxLiability)
      : fullEqualTaxStr;
  let bannerHeadline = 'BOTH REGIMES EQUAL · ₹0 TAX';
  let bannerTitle = bannerHeadline;
  let bannerSub = 'Enter income figures to compare New vs Old Regime.';
  if (recommendedRegime === 'new') {
    bannerHeadline = `NEW REGIME SAVES ${bannerSavingsStr}`;
    bannerTitle = `NEW REGIME SAVES ${fullSavingsStr}`;
    bannerSub = `Effective rate ${formatPercent(newRegime.effectiveTaxRate)} vs ${formatPercent(oldRegime.effectiveTaxRate)} in Old Regime`;
  } else if (recommendedRegime === 'old') {
    bannerHeadline = `OLD REGIME SAVES ${bannerSavingsStr}`;
    bannerTitle = `OLD REGIME SAVES ${fullSavingsStr}`;
    bannerSub = `Effective rate ${formatPercent(oldRegime.effectiveTaxRate)} vs ${formatPercent(newRegime.effectiveTaxRate)} in New Regime`;
  } else if (newRegime.commonGrossIncome > 0) {
    bannerHeadline = `BOTH REGIMES EQUAL · ${bannerEqualTaxStr} TAX`;
    bannerTitle = `BOTH REGIMES EQUAL · ${fullEqualTaxStr} TAX`;
    bannerSub = `Effective tax rate ${formatPercent(newRegime.effectiveTaxRate)} under both options`;
  }

  // Tax Composition Bar (based on Recommended Regime against common Gross Income)
  const gti = Math.max(1, winnerRegime.commonGrossIncome);
  const normalTaxNet = Math.max(
    0,
    winnerRegime.normalSlabTax - winnerRegime.rebate87A - winnerRegime.marginalRelief87A,
  );
  const specialTaxNet = Math.max(
    0,
    winnerRegime.taxAfterRebate - normalTaxNet,
  );
  const cessSurcharge = winnerRegime.surcharge + winnerRegime.healthEducationCess;
  const takeHome = Math.max(0, winnerRegime.commonGrossIncome - winnerRegime.totalTaxLiability);

  const hasIncome = winnerRegime.commonGrossIncome > 0;
  const pctTakeHome = hasIncome ? (takeHome / gti) * 100 : 100;
  const pctNormal = hasIncome ? (normalTaxNet / gti) * 100 : 0;
  const pctSpecial = hasIncome ? (specialTaxNet / gti) * 100 : 0;
  const pctCessSurch = hasIncome ? (cessSurcharge / gti) * 100 : 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Winner Recommendation Banner */}
      <motion.div
        layout
        className="rounded-[var(--radius-control)] bg-[var(--accent)] px-4 py-3.5 text-[var(--accent-contrast)] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-[10px] font-bold uppercase tracking-[0.12em] opacity-85">
            Regime Verdict
          </span>
          <span className="font-display text-[10px] font-bold uppercase tracking-wider opacity-90">
            {itr.form.split(' ')[0]}
          </span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${recommendedRegime}-${Math.round(taxSavings)}`}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <div
              title={bannerTitle}
              className="mt-1 font-display text-sm font-extrabold tracking-wide tabular-nums leading-snug break-words"
            >
              {bannerHeadline}
            </div>
            <div className="mt-1 text-[11px] opacity-85 leading-snug">{bannerSub}</div>
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Side-by-Side Regime Cards */}
      <motion.div layout className="grid grid-cols-2 gap-2.5">
        <RegimeCard
          title="NEW REGIME"
          subTag="DEFAULT"
          res={newRegime}
          isWinner={recommendedRegime === 'new' || (recommendedRegime === 'equal' && hasIncome)}
        />
        <RegimeCard
          title="OLD REGIME"
          res={oldRegime}
          isWinner={recommendedRegime === 'old'}
        />
      </motion.div>

      {/* Breakeven & Tax Composition Meters (decluttered when GTI === 0) */}
      <AnimatePresence mode="wait" initial={false}>
        {!hasIncome ? (
          <motion.div
            key="empty-meters"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg-canvas)]/60 p-3.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]"
          >
            Breakeven &amp; tax composition meters activate automatically once you enter income or load a sample profile.
          </motion.div>
        ) : (
          <motion.div
            key="active-meters"
            layout
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col gap-4"
          >
            {/* Deduction Breakeven Meter */}
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)]/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 micro-label text-[10px] text-[var(--text-secondary)]">
                  <Scale className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                  Deduction Breakeven Meter
                </div>
                <span className="font-display text-[10px] font-bold tabular-nums text-[var(--accent)]">
                  {breakeven.progressPercent}%
                </span>
              </div>

              {/* Custom CSS progress bar */}
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${Math.max(hasIncome ? 4 : 0, breakeven.progressPercent)}%`,
                    backgroundColor:
                      breakeven.status === 'old-already-wins'
                        ? 'var(--success)'
                        : 'var(--accent)',
                  }}
                />
              </div>

              <div className="mt-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {breakeven.status === 'new-wins-achievable' && (
                  <>
                    Old Regime needs{' '}
                    <strong className="text-[var(--text-primary)] tabular-nums">
                      +{formatINR(breakeven.additionalDeductionNeeded)}
                    </strong>{' '}
                    more in Old-only deductions (target{' '}
                    <span className="tabular-nums">{formatINR(breakeven.breakevenTargetDeductions)}</span>)
                    to beat New Regime.
                  </>
                )}
                {breakeven.status === 'old-already-wins' && (
                  <>
                    You exceeded the Old Regime breakeven by{' '}
                    <strong className="text-[var(--success)] tabular-nums">
                      +{formatINR(breakeven.surplusDeductionAboveBreakeven)}
                    </strong>{' '}
                    (current Old-only claims{' '}
                    <span className="tabular-nums">{formatINR(breakeven.currentOldOnlyDeductions)}</span>).
                  </>
                )}
                {(breakeven.status === 'new-wins-unreachable' || breakeven.status === 'equal') && (
                  <span>{breakeven.summaryText}</span>
                )}
              </div>
            </div>

            {/* Visual Tax Composition Bar */}
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)]/70 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="micro-label text-[10px] text-[var(--text-secondary)]">
                  Income & Tax Composition
                </span>
                <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                  {recommendedRegime === 'old' ? 'Old Regime' : 'New Regime'}
                </span>
              </div>

              <div
                aria-label="Income and tax composition bar"
                className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              >
                <div
                  style={{ width: `${pctTakeHome}%`, backgroundColor: 'var(--success)' }}
                  className="h-full transition-all duration-200"
                  title={`Net Take-Home: ${formatINR(takeHome)}`}
                />
                {pctNormal > 0 && (
                  <div
                    style={{ width: `${pctNormal}%`, backgroundColor: 'var(--accent)' }}
                    className="h-full transition-all duration-200"
                    title={`Normal Slab Tax: ${formatINR(normalTaxNet)}`}
                  />
                )}
                {pctSpecial > 0 && (
                  <div
                    style={{ width: `${pctSpecial}%`, backgroundColor: 'var(--warning)' }}
                    className="h-full transition-all duration-200"
                    title={`Special-Rate Tax: ${formatINR(specialTaxNet)}`}
                  />
                )}
                {pctCessSurch > 0 && (
                  <div
                    style={{ width: `${pctCessSurch}%`, backgroundColor: 'var(--danger)' }}
                    className="h-full transition-all duration-200"
                    title={`Surcharge & 4% Cess: ${formatINR(cessSurcharge)}`}
                  />
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-xs bg-[var(--success)]" />
                    Take-Home
                  </span>
                  <span className="font-semibold tabular-nums">{formatINRCompact(takeHome)}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-xs bg-[var(--accent)]" />
                    Slab Tax
                  </span>
                  <span className="font-semibold tabular-nums">{formatINRCompact(normalTaxNet)}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-xs bg-[var(--warning)]" />
                    Special Tax
                  </span>
                  <span className="font-semibold tabular-nums">{formatINRCompact(specialTaxNet)}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-xs bg-[var(--danger)]" />
                    Surch./Cess
                  </span>
                  <span className="font-semibold tabular-nums">{formatINRCompact(cessSurcharge)}</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CTA to Computation Sheet */}
      <button
        type="button"
        onClick={onOpenComputation}
        className="flex w-full items-center justify-between rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
      >
        <span>Full CA Computation Sheet</span>
        <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function IntelligenceDock({
  result,
  onOpenComputation,
  mobileSheetOpen,
  onSetMobileSheetOpen,
}: IntelligenceDockProps) {
  const { newRegime, oldRegime, recommendedRegime, taxSavings } = result;
  const [barTucked, setBarTucked] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    if (mobileSheetOpen) {
      setBarTucked(false);
      return;
    }
    lastScrollYRef.current = window.scrollY;
    const onScroll = () => {
      if (window.innerWidth >= 1024) {
        setBarTucked(false);
        return;
      }
      const y = window.scrollY;
      const delta = y - lastScrollYRef.current;
      if (y < 48) {
        setBarTucked(false);
      } else if (delta > 6 && y > 64) {
        setBarTucked(true);
      } else if (delta < -6) {
        setBarTucked(false);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mobileSheetOpen]);

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSetMobileSheetOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSheetOpen, onSetMobileSheetOpen]);

  const compactVerdict =
    recommendedRegime === 'new'
      ? `NEW SAVES ${formatINRCompact(taxSavings)}`
      : recommendedRegime === 'old'
        ? `OLD SAVES ${formatINRCompact(taxSavings)}`
        : `EQUAL · ${formatINRCompact(newRegime.totalTaxLiability)}`;

  return (
    <>
      {/* Desktop Sticky Right Dock (356px) */}
      <aside
        aria-label="Live tax intelligence dock"
        className="no-print hidden xl:flex xl:w-[356px] xl:shrink-0 xl:flex-col xl:h-full xl:py-5 xl:overflow-hidden"
      >
        <div className="theme-surface max-h-full overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <IntelligenceContent
            result={result}
            onOpenComputation={onOpenComputation}
          />
        </div>
      </aside>

      {/* Mobile & Tablet Fixed Summary Bar (auto-tucks on scroll down <1024px; always visible on 1024–1279px) */}
      <div
        data-tucked={barTucked && !mobileSheetOpen ? 'true' : 'false'}
        className={`no-print xl:hidden fixed bottom-[calc(51px+max(0.625rem,env(safe-area-inset-bottom)))] lg:bottom-0 left-0 right-0 z-30 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:pb-[max(0.625rem,env(safe-area-inset-bottom))] transition-all duration-200 ease-out ${
          barTucked && !mobileSheetOpen
            ? 'translate-y-3 opacity-0 pointer-events-none lg:translate-y-0 lg:opacity-100 lg:pointer-events-auto'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="mx-auto flex h-12 max-w-3xl items-center justify-between gap-3 pwa-safe-x">
          <button
            type="button"
            onClick={() => onSetMobileSheetOpen(true)}
            aria-label="Open tax summary and regime comparison sheet"
            className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
          >
            <div className="min-w-0">
              <div className="font-display text-[11px] font-extrabold tracking-wider text-[var(--accent)] truncate tabular-nums">
                {compactVerdict}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] tabular-nums truncate">
                New {formatINRCompact(newRegime.totalTaxLiability)} · Old{' '}
                {formatINRCompact(oldRegime.totalTaxLiability)}
              </div>
            </div>
            <span className="inline-flex h-8 items-center justify-center gap-1 rounded-[var(--radius-control)] bg-[var(--accent)] px-3 font-display text-[10px] font-bold uppercase tracking-wider leading-none text-[var(--accent-contrast)] whitespace-nowrap shrink-0">
              Summary
              <ChevronUp className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Slide-Up Bottom Sheet Drawer */}
      {mobileSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tax intelligence summary"
          className="no-print xl:hidden fixed inset-0 z-50 flex flex-col justify-end"
        >
          <button
            type="button"
            aria-label="Close summary backdrop"
            onClick={() => onSetMobileSheetOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          />
          <div className="theme-surface relative z-10 max-h-[85vh] overflow-y-auto rounded-t-2xl border-t border-[var(--border)] bg-[var(--bg-surface)] px-4 pt-3 shadow-2xl pwa-sheet-bottom">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border)]" />
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="micro-label text-[11px] text-[var(--text-primary)]">
                Tax Intelligence Summary
              </span>
              <button
                type="button"
                onClick={() => onSetMobileSheetOpen(false)}
                aria-label="Close tax summary"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
              >
                <X className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </button>
            </div>
            <IntelligenceContent
              result={result}
              onOpenComputation={() => {
                onSetMobileSheetOpen(false);
                onOpenComputation();
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
