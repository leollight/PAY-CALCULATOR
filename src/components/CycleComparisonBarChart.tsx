import React, { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, X } from 'lucide-react';
import { CycleComparisonItem } from '../types/payroll';
import { formatCurrency } from '../utils/payrollEngine';

interface CycleComparisonBarChartProps {
  items: CycleComparisonItem[];
  compact?: boolean;
  onSelectCycle?: (cycleKey: string) => void;
}

function pairedPercentages(netPay: number, deductions: number): { netPct: string; dedPct: string } {
  const total = netPay + deductions;
  if (total <= 0) return { netPct: '0%', dedPct: '0%' };
  const netVal = Math.round((netPay / total) * 1000) / 10;
  const dedVal = Math.round((100 - netVal) * 10) / 10;
  const fmt = (n: number) => (Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`);
  return { netPct: fmt(netVal), dedPct: fmt(dedVal) };
}

export const CycleComparisonBarChart: React.FC<CycleComparisonBarChartProps> = React.memo(
  ({ items, compact = false, onSelectCycle }) => {
    const [hovered, setHovered] = useState<{
      label: string;
      series: string;
      value: number;
      pctText: string;
      key: string;
    } | null>(null);
    const [expanded, setExpanded] = useState(false);
    const uid = useId().replace(/:/g, '');

    useEffect(() => {
      if (!expanded) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setExpanded(false);
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }, [expanded]);

    const maxDataVal = Math.max(
      3500,
      ...items.map((i) => Math.max(i.netPay, i.deductions))
    );
    const yMax = Math.ceil(maxDataVal / 500) * 500;
    const tickStep = yMax > 4500 ? 1000 : 500;
    const ticks: number[] = [];
    for (let v = 0; v <= yMax; v += tickStep) ticks.push(v);

    const renderSvgChart = (isLarge: boolean) => {
      const W = isLarge ? 760 : compact ? 430 : 468;
      const H = isLarge ? 450 : compact ? 305 : 320;
      const padL = isLarge ? 72 : 56;
      const padR = isLarge ? 28 : 18;
      const padT = isLarge ? 44 : 38;
      const padB = isLarge ? 68 : 54;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const depthX = isLarge ? 12 : 8;
      const depthY = isLarge ? 9 : 6;
      const suffix = isLarge ? `${uid}-lg` : `${uid}-sm`;

      const yPos = (val: number) => padT + plotH - (Math.max(val, 0) / yMax) * plotH;
      const groupW = plotW / Math.max(items.length, 1);
      const barW = Math.min(isLarge ? 76 : 46, Math.floor(groupW * 0.36));
      const barGap = isLarge ? 16 : 9;

      const render3DBar = (
        x: number,
        val: number,
        pctText: string,
        frontGrad: string,
        sideGrad: string,
        topColor: string,
        seriesName: string,
        cycleLabel: string,
        cycleKey: string
      ) => {
        const h = Math.max(0, (val / yMax) * plotH);
        const y = padT + plotH - h;
        const showInside = h >= (isLarge ? 52 : 42);
        const barKey = `${suffix}-${cycleKey}-${seriesName}`;
        const isActive = hovered?.key === barKey;

        return (
          <g
            key={barKey}
            onMouseEnter={() =>
              setHovered({ label: cycleLabel, series: seriesName, value: val, pctText, key: barKey })
            }
            onMouseLeave={() => setHovered(null)}
            onClick={(e) => {
              e.stopPropagation();
              if (isLarge) {
                onSelectCycle?.(cycleKey);
              } else {
                setExpanded(true);
              }
            }}
            className="cursor-pointer"
            style={{ filter: isActive ? 'brightness(1.08)' : undefined }}
          >
            {h > 0.5 && (
              <>
                <polygon
                  points={`${x + 2},${padT + plotH + 2} ${x + barW + depthX + 2},${padT + plotH - depthY + 2} ${x + barW + depthX + 2},${padT + plotH + 2}`}
                  fill="rgba(15, 23, 42, 0.16)"
                />
                {/* Top 3D bevel face with crisp white edge outline */}
                <polygon
                  points={`${x},${y} ${x + depthX},${y - depthY} ${x + barW + depthX},${y - depthY} ${x + barW},${y}`}
                  fill={topColor}
                  stroke="#ffffff"
                  strokeWidth={isLarge ? 2 : 1.5}
                  strokeLinejoin="round"
                />
                {/* Right 3D depth face with crisp white edge outline */}
                <polygon
                  points={`${x + barW},${y} ${x + barW + depthX},${y - depthY} ${x + barW + depthX},${padT + plotH - depthY} ${x + barW},${padT + plotH}`}
                  fill={`url(#${sideGrad})`}
                  stroke="#ffffff"
                  strokeWidth={isLarge ? 2 : 1.5}
                  strokeLinejoin="round"
                />
                {/* Front 3D face with crisp white edge outline */}
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  fill={`url(#${frontGrad})`}
                  stroke="#ffffff"
                  strokeWidth={isLarge ? 2 : 1.5}
                  strokeLinejoin="round"
                />
                {/* Subtle bright inner specular ridge along top front corner */}
                <line
                  x1={x + 1}
                  y1={y}
                  x2={x + barW - 1}
                  y2={y}
                  stroke="#ffffff"
                  strokeWidth={isLarge ? 2.2 : 1.7}
                  strokeLinecap="round"
                />
              </>
            )}

            {val > 0 && (
              <g className="pointer-events-none">
                <text
                  x={x + barW / 2}
                  y={showInside ? y + h / 2 - (isLarge ? 3 : 2) : y - depthY - (isLarge ? 20 : 15)}
                  textAnchor="middle"
                  className={`font-num font-extrabold ${
                    showInside
                      ? isLarge
                        ? 'fill-white text-[13px]'
                        : 'fill-white text-[9.5px]'
                      : isLarge
                        ? 'fill-slate-950 text-[12.5px]'
                        : 'fill-slate-950 text-[9px]'
                  }`}
                  style={showInside ? { textShadow: '0 1px 2px rgba(0,0,0,0.55)' } : undefined}
                >
                  £{Math.round(val).toLocaleString('en-GB')}
                </text>
                <text
                  x={x + barW / 2}
                  y={showInside ? y + h / 2 + (isLarge ? 14 : 10) : y - depthY - (isLarge ? 5 : 4)}
                  textAnchor="middle"
                  className={`font-num font-extrabold ${
                    showInside
                      ? isLarge
                        ? 'fill-white text-[12px]'
                        : 'fill-white text-[9px]'
                      : isLarge
                        ? 'fill-slate-800 text-[11.5px]'
                        : 'fill-slate-800 text-[8.5px]'
                  }`}
                  style={showInside ? { textShadow: '0 1px 2px rgba(0,0,0,0.55)' } : undefined}
                >
                  ({pctText})
                </text>
              </g>
            )}
          </g>
        );
      };

      return (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Payment Cycles Comparison 3D Bar Chart"
        >
          <defs>
            <linearGradient id={`barNetFront-${suffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#16c94b" />
              <stop offset="50%" stopColor="#00a933" />
              <stop offset="100%" stopColor="#008227" />
            </linearGradient>
            <linearGradient id={`barNetSide-${suffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#008a29" />
              <stop offset="100%" stopColor="#005a1b" />
            </linearGradient>
            <linearGradient id={`barDedFront-${suffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ff3b3b" />
              <stop offset="50%" stopColor="#ff0000" />
              <stop offset="100%" stopColor="#cc0000" />
            </linearGradient>
            <linearGradient id={`barDedSide-${suffix}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#c70000" />
              <stop offset="100%" stopColor="#850000" />
            </linearGradient>
          </defs>

          <rect x={padL} y={padT - 8} width={plotW} height={plotH + 8} fill="#f8fafc" rx="2" />

          {ticks.map((t) => {
            const y = yPos(t);
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke={t === 0 ? '#000000' : '#cbd5e1'}
                  strokeWidth={t === 0 ? 2.2 : 1}
                  strokeDasharray={t === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className={`fill-slate-900 font-num font-bold ${isLarge ? 'text-[13px]' : 'text-[10px]'}`}
                >
                  £{t.toLocaleString('en-GB')}
                </text>
              </g>
            );
          })}

          <line
            x1={padL}
            y1={padT - 8}
            x2={padL}
            y2={padT + plotH}
            stroke="#000000"
            strokeWidth="2"
          />

          {items.map((item, idx) => {
            const groupCenterX = padL + groupW * idx + groupW / 2;
            const totalBarsW = barW * 2 + barGap;
            const xNet = groupCenterX - totalBarsW / 2;
            const xDed = xNet + barW + barGap;
            const pcts = pairedPercentages(item.netPay, item.deductions);

            return (
              <g key={item.cycleKey}>
                {item.isCurrent && (
                  <rect
                    x={groupCenterX - totalBarsW / 2 - 8}
                    y={padT + plotH + 6}
                    width={totalBarsW + 24}
                    height={isLarge ? 24 : 18}
                    rx="3"
                    fill="#dbeafe"
                  />
                )}

                {render3DBar(
                  xNet,
                  item.netPay,
                  pcts.netPct,
                  `barNetFront-${suffix}`,
                  `barNetSide-${suffix}`,
                  '#44dd70',
                  'Net Pay',
                  item.label,
                  item.cycleKey
                )}
                {render3DBar(
                  xDed,
                  item.deductions,
                  pcts.dedPct,
                  `barDedFront-${suffix}`,
                  `barDedSide-${suffix}`,
                  '#ff6666',
                  'Deductions',
                  item.label,
                  item.cycleKey
                )}

                <text
                  x={groupCenterX + (isLarge ? 5 : 3)}
                  y={padT + plotH + (isLarge ? 23 : 19)}
                  textAnchor="middle"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCycle?.(item.cycleKey);
                  }}
                  className={`font-extrabold cursor-pointer ${
                    isLarge ? 'text-[14px]' : 'text-[10.5px]'
                  } ${item.isCurrent ? 'fill-[#0a53a8]' : 'fill-slate-950'}`}
                >
                  {item.label}
                </text>
              </g>
            );
          })}

          <g transform={`translate(${W / 2 - (isLarge ? 120 : 88)}, ${H - (isLarge ? 24 : 18)})`}>
            <rect
              x="0"
              y="0"
              width={isLarge ? 16 : 13}
              height={isLarge ? 16 : 13}
              rx="2"
              fill={`url(#barNetFront-${suffix})`}
              stroke="#000000"
              strokeWidth="0.8"
            />
            <text
              x={isLarge ? 24 : 19}
              y={isLarge ? 13 : 10.5}
              className={`fill-slate-950 font-extrabold ${isLarge ? 'text-[14px]' : 'text-[11px]'}`}
            >
              Net Pay
            </text>
            <rect
              x={isLarge ? 122 : 86}
              y="0"
              width={isLarge ? 16 : 13}
              height={isLarge ? 16 : 13}
              rx="2"
              fill={`url(#barDedFront-${suffix})`}
              stroke="#000000"
              strokeWidth="0.8"
            />
            <text
              x={isLarge ? 146 : 105}
              y={isLarge ? 13 : 10.5}
              className={`fill-slate-950 font-extrabold ${isLarge ? 'text-[14px]' : 'text-[11px]'}`}
            >
              Deductions
            </text>
          </g>
        </svg>
      );
    };

    return (
      <>
        <div className="w-full flex flex-col items-center justify-start bg-white p-1 select-none">
          <div
            onClick={() => setExpanded(true)}
            className="group relative w-full border-[2.5px] border-black bg-white px-2 pt-1.5 pb-1 cursor-pointer hover:border-[#0a53a8] transition-colors"
            title="Click to expand chart"
          >
            <div className="relative mb-1 flex items-center justify-center border-b-2 border-black/15 pb-1">
              <span className="text-center text-[11px] font-extrabold tracking-[0.06em] text-slate-950 px-6">
                PAYMENT CYCLES COMPARISON
              </span>
              <button
                type="button"
                aria-label="Expand chart"
                title="Expand chart"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded(true);
                }}
                className="absolute right-0 top-1/2 -translate-y-1/2 flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-slate-50 text-slate-700 hover:border-black hover:bg-[#0a53a8] hover:text-white transition-colors cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {renderSvgChart(false)}

            {hovered && !expanded && (
              <div className="pointer-events-none absolute top-8 right-2 rounded border border-slate-800 bg-slate-900/95 px-2.5 py-1 text-[10.5px] font-bold text-white shadow-md whitespace-nowrap">
                {hovered.label} · {hovered.series}: {formatCurrency(hovered.value)} ({hovered.pctText})
              </div>
            )}
          </div>
        </div>

        {expanded &&
          createPortal(
            <div
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 sm:p-8 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setExpanded(false);
              }}
            >
              <div className="relative w-full max-w-[960px] rounded-xl border-[3px] border-black bg-white shadow-2xl overflow-hidden">
                <div className="sheet-header-blue flex items-center justify-between border-b-[3px] border-black px-4 py-2.5">
                  <div className="w-8" aria-hidden="true" />
                  <h2 className="text-center text-sm sm:text-base font-extrabold tracking-[0.07em] text-white">
                    PAYMENT CYCLES COMPARISON
                  </h2>
                  <button
                    type="button"
                    aria-label="Close expanded chart"
                    title="Exit expanded view"
                    onClick={() => setExpanded(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-md border-2 border-white/70 bg-black/20 text-white hover:bg-white hover:text-black transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="relative p-4 sm:p-6 bg-white">
                  {renderSvgChart(true)}
                  {hovered && (
                    <div className="pointer-events-none absolute top-6 right-6 rounded-md border border-slate-800 bg-slate-900/95 px-3 py-1.5 text-xs font-bold text-white shadow-md whitespace-nowrap">
                      {hovered.label} · {hovered.series}: {formatCurrency(hovered.value)} ({hovered.pctText})
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }
);

CycleComparisonBarChart.displayName = 'CycleComparisonBarChart';
