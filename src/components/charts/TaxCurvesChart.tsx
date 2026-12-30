import React, { useMemo, useRef, useState } from 'react';
import { EffectiveRateCurveResult } from '../../engine/stage6Engine';
import { formatINR, formatINRCompact } from '../../utils/formatters';

interface TaxCurvesChartProps {
  curve: EffectiveRateCurveResult;
  recommendedRegime: 'new' | 'old' | 'equal';
}

const CHART_W = 680;
const CHART_H = 248;
const PAD_L = 44;
const PAD_R = 32;
const PAD_T = 28;
const PAD_B = 34;

export function TaxCurvesChart({ curve, recommendedRegime }: TaxCurvesChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [mode, setMode] = useState<'rate' | 'tax'>('rate');
  const svgRef = useRef<SVGSVGElement | null>(null);

  const plotW = CHART_W - PAD_L - PAD_R;
  const plotH = CHART_H - PAD_T - PAD_B;
  const maxIncome = 10_000_000;

  const maxY = useMemo(() => {
    if (mode === 'rate') {
      const peak = curve.points.reduce(
        (m, p) => Math.max(m, p.newEffectiveRate, p.oldEffectiveRate),
        28,
      );
      return Math.ceil(peak / 4) * 4;
    }
    const peakTax = curve.points.reduce((m, p) => Math.max(m, p.newTax, p.oldTax), 1_000_000);
    return Math.ceil(peakTax / 400_000) * 400_000;
  }, [curve.points, mode]);

  const toX = (inc: number) => PAD_L + (Math.min(maxIncome, Math.max(0, inc)) / maxIncome) * plotW;
  const toY = (val: number) => PAD_T + plotH - (Math.min(maxY, Math.max(0, val)) / (maxY || 1)) * plotH;

  const newPath = useMemo(
    () =>
      curve.points
        .map((p, i) => {
          const val = mode === 'rate' ? p.newEffectiveRate : p.newTax;
          return `${i === 0 ? 'M' : 'L'} ${toX(p.income).toFixed(1)} ${toY(val).toFixed(1)}`;
        })
        .join(' '),
    [curve.points, mode, maxY],
  );

  const newAreaPath = useMemo(() => {
    if (!curve.points.length || !newPath) return '';
    const firstX = toX(curve.points[0].income).toFixed(1);
    const lastX = toX(curve.points[curve.points.length - 1].income).toFixed(1);
    const baseY = (PAD_T + plotH).toFixed(1);
    return `${newPath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  }, [curve.points, newPath, plotH]);

  const oldPath = useMemo(
    () =>
      curve.points
        .map((p, i) => {
          const val = mode === 'rate' ? p.oldEffectiveRate : p.oldTax;
          return `${i === 0 ? 'M' : 'L'} ${toX(p.income).toFixed(1)} ${toY(val).toFixed(1)}`;
        })
        .join(' '),
    [curve.points, mode, maxY],
  );

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || curve.points.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const ratio = Math.min(1, Math.max(0, (svgX - PAD_L) / plotW));
    const targetIncome = ratio * maxIncome;
    let bestIdx = 0;
    let bestDist = Math.abs(curve.points[0].income - targetIncome);
    for (let i = 1; i < curve.points.length; i++) {
      const dist = Math.abs(curve.points[i].income - targetIncome);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx((prev) => (prev === bestIdx ? prev : bestIdx));
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxY * t);
  const xTicks = [0, 1_275_000, 2_500_000, 5_000_000, 7_500_000, 10_000_000];
  const hovered = hoverIdx !== null ? curve.points[hoverIdx] : null;
  const clampedCurrentIncome = Math.min(maxIncome, Math.max(0, curve.currentGrossIncome));

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="micro-label text-[10px] text-[var(--accent)]">
            TAX COMPARISON · ₹0 TO ₹1 CRORE
          </div>
          <h3 className="mt-1 font-display text-[15px] font-extrabold text-[var(--text-primary)]">
            {mode === 'rate'
              ? 'Tax Rate Across Income Levels'
              : 'Total Tax Across Income Levels'}
          </h3>
        </div>

        <div
          role="group"
          aria-label="Chart metric toggle"
          className="inline-flex rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] p-0.5 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setMode('rate')}
            className={`min-h-[34px] rounded px-3 font-display text-[10px] font-bold tracking-wider uppercase transition-colors ${
              mode === 'rate'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Effective %
          </button>
          <button
            type="button"
            onClick={() => setMode('tax')}
            className={`min-h-[34px] rounded px-3 font-display text-[10px] font-bold tracking-wider uppercase transition-colors ${
              mode === 'tax'
                ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Tax ₹
          </button>
        </div>
      </div>

      {/* Legend & Crossover Strip */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
          <span className="h-0.5 w-4 rounded bg-[var(--accent)]" />
          New Regime (Default)
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
          <span className="h-0.5 w-4 rounded border-t-2 border-dashed border-[var(--success)]" />
          Old Regime (Current Deductions)
        </span>
        {curve.crossoverIncome !== null && (
          <span className="text-[11px] font-semibold text-[var(--warning)] tabular-nums">
            Crossover near {formatINRCompact(curve.crossoverIncome)}
          </span>
        )}
      </div>

      {/* Responsive SVG Plot */}
      <div className="relative mt-3 w-full overflow-x-auto no-scrollbar">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CHART_W} ${CHART_H}`}
          className="h-auto w-full min-w-[440px] select-none touch-none cursor-crosshair"
          role="img"
          aria-label="New versus Old Tax Regime curve across income levels"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="newRegimeAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {/* Grid lines */}
          {yTicks.map((tick, idx) => {
            const y = toY(tick);
            return (
              <g key={idx}>
                <line
                  x1={PAD_L}
                  x2={CHART_W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke="var(--border)"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize={10}
                  className="tabular-nums"
                >
                  {mode === 'rate' ? `${Math.round(tick)}%` : formatINRCompact(tick)}
                </text>
              </g>
            );
          })}

          {/* Marginal Cliff Vertical Markers */}
          {curve.cliffs.map((cliff) => {
            const x = toX(cliff.income);
            return (
              <g key={cliff.income}>
                <line
                  x1={x}
                  x2={x}
                  y1={PAD_T}
                  y2={CHART_H - PAD_B}
                  stroke="var(--warning)"
                  strokeOpacity={0.45}
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
                <text
                  x={x - (cliff.income >= maxIncome * 0.9 ? 8 : 0)}
                  y={PAD_T - 10}
                  textAnchor={cliff.income >= maxIncome * 0.9 ? 'end' : 'middle'}
                  fill="var(--warning)"
                  fontSize={9}
                  fontWeight={700}
                >
                  {cliff.label}
                </text>
              </g>
            );
          })}

          {/* X-Axis Labels */}
          {xTicks.map((tick) => {
            const x = toX(tick);
            const label =
              tick === 0
                ? '₹0'
                : tick === 1_275_000
                  ? '₹12.75L'
                  : tick === 10_000_000
                    ? '₹1Cr'
                    : `₹${(tick / 100_000).toFixed(0)}L`;
            return (
              <text
                key={tick}
                x={x}
                y={CHART_H - 12}
                textAnchor={tick === 0 ? 'start' : tick === maxIncome ? 'end' : 'middle'}
                fill="var(--text-secondary)"
                fontSize={10}
                className="tabular-nums"
              >
                {label}
              </text>
            );
          })}

          {/* New Regime vertical gradient area fill */}
          {newAreaPath && (
            <path d={newAreaPath} fill="url(#newRegimeAreaGrad)" stroke="none" pointerEvents="none" />
          )}

          {/* Old Regime dashed line */}
          <path
            d={oldPath}
            fill="none"
            stroke="var(--success)"
            strokeWidth={2.25}
            strokeDasharray="5 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* New Regime solid line */}
          <path
            d={newPath}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* "YOU ARE HERE" Live Pin Marker */}
          {curve.currentGrossIncome > 0 && (() => {
            const pinX = toX(clampedCurrentIncome);
            const nearestPt = curve.points.reduce((best, p) =>
              Math.abs(p.income - clampedCurrentIncome) < Math.abs(best.income - clampedCurrentIncome)
                ? p
                : best,
            curve.points[0]);
            const pinRate =
              recommendedRegime === 'old'
                ? nearestPt.oldEffectiveRate
                : nearestPt.newEffectiveRate;
            const pinVal =
              mode === 'rate'
                ? pinRate
                : recommendedRegime === 'old'
                  ? nearestPt.oldTax
                  : nearestPt.newTax;
            const pinY = toY(pinVal);
            const pinColor = recommendedRegime === 'old' ? 'var(--success)' : 'var(--accent)';
            const nearRight = clampedCurrentIncome > maxIncome * 0.72;
            const labelText = `YOU · ${formatINRCompact(curve.currentGrossIncome)} (${pinRate.toFixed(1)}%)`;
            const pillW = Math.max(98, labelText.length * 5.8 + 12);
            const pillX = nearRight ? pinX - pillW - 6 : pinX + 6;
            const pillY = Math.max(PAD_T + 4, pinY - 26);
            return (
              <g data-testid="chart-you-are-here">
                <line
                  x1={pinX}
                  x2={pinX}
                  y1={PAD_T}
                  y2={CHART_H - PAD_B}
                  stroke={pinColor}
                  strokeOpacity={0.75}
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                />
                <circle cx={pinX} cy={pinY} r={8.5} fill={pinColor} fillOpacity={0.22} />
                <circle
                  cx={pinX}
                  cy={pinY}
                  r={4.5}
                  fill={pinColor}
                  stroke="var(--bg-surface)"
                  strokeWidth={1.75}
                />
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={16}
                  rx={3}
                  fill="var(--bg-surface)"
                  stroke={pinColor}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />
                <text
                  x={pillX + pillW / 2}
                  y={pillY + 11}
                  textAnchor="middle"
                  fill={pinColor}
                  fontSize={9}
                  fontWeight={800}
                  className="tabular-nums"
                >
                  {labelText}
                </text>
              </g>
            );
          })()}

          {/* Continuous crosshair & active hover markers */}
          {hovered && (() => {
            const x = toX(hovered.income);
            const yNew = toY(mode === 'rate' ? hovered.newEffectiveRate : hovered.newTax);
            const yOld = toY(mode === 'rate' ? hovered.oldEffectiveRate : hovered.oldTax);
            return (
              <g pointerEvents="none">
                <line
                  x1={x}
                  x2={x}
                  y1={PAD_T}
                  y2={CHART_H - PAD_B}
                  stroke="var(--border)"
                  strokeWidth={1.5}
                />
                <circle
                  cx={x}
                  cy={yNew}
                  r={4.5}
                  fill="var(--accent)"
                  stroke="var(--bg-surface)"
                  strokeWidth={1.5}
                />
                <circle
                  cx={x}
                  cy={yOld}
                  r={4.5}
                  fill="var(--success)"
                  stroke="var(--bg-surface)"
                  strokeWidth={1.5}
                />
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Live Readout Strip */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--bg-canvas)] px-3 py-2 text-[11.5px] leading-snug tabular-nums">
        {hovered ? (
          <>
            <span className="font-display text-[10.5px] font-bold tracking-wider text-[var(--text-primary)] uppercase break-words">
              At {hovered.label} Income
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-[var(--accent)] break-words">
                New: {formatINR(hovered.newTax)} ({hovered.newEffectiveRate}%)
              </span>
              <span className="font-semibold text-[var(--success)] break-words">
                Old: {formatINR(hovered.oldTax)} ({hovered.oldEffectiveRate}%)
              </span>
            </div>
          </>
        ) : (
          <span className="text-[var(--text-secondary)] break-words">
            Hover across the chart to compare New vs Old tax at any income level up to ₹1 Cr.
          </span>
        )}
      </div>
    </div>
  );
}
