import React, { useId, useState } from 'react';
import { formatCurrency } from '../utils/payrollEngine';

interface NetPayPieChartProps {
  netPay: number;
  deductions: number;
  grossPay: number;
}

export const NetPayPieChart: React.FC<NetPayPieChartProps> = React.memo(
  ({ netPay, deductions, grossPay }) => {
    const [hovered, setHovered] = useState<'net' | 'ded' | null>(null);
    const uid = useId().replace(/:/g, '');

    const total = Math.max(netPay + deductions, 0);
    const netFrac = total > 0 ? Math.min(Math.max(netPay / total, 0), 1) : 0;
    const dedFrac = total > 0 ? Math.min(Math.max(deductions / total, 0), 1) : 0;

    // Guarantee displayed percentages sum cleanly to 100.0%
    const netPctNum = total > 0 ? Math.round(netFrac * 1000) / 10 : 0;
    const dedPctNum = total > 0 ? Math.round((100 - netPctNum) * 10) / 10 : 0;

    const cx = 152;
    const cy = 122;
    const rx = 112;
    const ry = 78;
    const depth = 24;

    const startAngle = -Math.PI / 2;
    const dedEndAngle = startAngle + dedFrac * Math.PI * 2;
    const netEndAngle = startAngle + Math.PI * 2;

    const arcPath = (a1: number, a2: number, yOffset = 0) => {
      const x1 = cx + rx * Math.cos(a1);
      const y1 = cy + yOffset + ry * Math.sin(a1);
      const x2 = cx + rx * Math.cos(a2);
      const y2 = cy + yOffset + ry * Math.sin(a2);
      const largeArc = a2 - a1 > Math.PI ? 1 : 0;
      return `M ${cx} ${cy + yOffset} L ${x1} ${y1} A ${rx} ${ry} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    };

    const sideWallPath = (a1: number, a2: number) => {
      const segs: string[] = [];
      const intervals: [number, number][] = [];
      const normPush = (s: number, e: number) => {
        const clampedStart = Math.max(s, 0);
        const clampedEnd = Math.min(e, Math.PI);
        if (clampedEnd > clampedStart + 0.001) intervals.push([clampedStart, clampedEnd]);
      };
      normPush(a1, a2);
      normPush(a1 - Math.PI * 2, a2 - Math.PI * 2);
      normPush(a1 + Math.PI * 2, a2 + Math.PI * 2);

      for (const [s, e] of intervals) {
        const x1 = cx + rx * Math.cos(s);
        const y1 = cy + ry * Math.sin(s);
        const x2 = cx + rx * Math.cos(e);
        const y2 = cy + ry * Math.sin(e);
        const large = e - s > Math.PI ? 1 : 0;
        segs.push(
          `M ${x1} ${y1} A ${rx} ${ry} 0 ${large} 1 ${x2} ${y2} L ${x2} ${y2 + depth} A ${rx} ${ry} 0 ${large} 0 ${x1} ${y1 + depth} Z`
        );
      }
      return segs.join(' ');
    };

    const dedMid = (startAngle + dedEndAngle) / 2;
    const netMid = (dedEndAngle + netEndAngle) / 2;
    const dedLabelX = cx + rx * 0.56 * Math.cos(dedMid);
    const dedLabelY = cy + ry * 0.56 * Math.sin(dedMid);
    const netLabelX = cx + rx * 0.52 * Math.cos(netMid);
    const netLabelY = cy + ry * 0.52 * Math.sin(netMid);

    const dedPop = hovered === 'ded' ? `translate(${Math.cos(dedMid) * 5}, ${Math.sin(dedMid) * 4})` : undefined;
    const netPop = hovered === 'net' ? `translate(${Math.cos(netMid) * 4}, ${Math.sin(netMid) * 3})` : undefined;

    return (
      <div className="w-full flex flex-col items-center justify-start bg-white px-2 pt-2 pb-2 select-none">
        <div className="w-full max-w-[490px]">
          <div className="mb-1.5 flex items-center justify-center border-b-2 border-black/15 pb-1">
            <span className="text-center text-[13px] font-extrabold tracking-[0.08em] text-slate-950">
              NETPAY &amp; DEDUCTIONS
            </span>
          </div>

          <div className="relative w-full">
            <svg
              viewBox="0 0 460 242"
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="Net Pay and Deductions 3D Pie Chart"
            >
              <defs>
                <linearGradient id={`netTop-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#16c94b" />
                  <stop offset="55%" stopColor="#00a933" />
                  <stop offset="100%" stopColor="#008c2a" />
                </linearGradient>
                <linearGradient id={`netSide-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#00661e" />
                  <stop offset="48%" stopColor="#008227" />
                  <stop offset="100%" stopColor="#005e1c" />
                </linearGradient>
                <linearGradient id={`dedTop-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ff3b3b" />
                  <stop offset="55%" stopColor="#ff0000" />
                  <stop offset="100%" stopColor="#d40000" />
                </linearGradient>
                <linearGradient id={`dedSide-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#990000" />
                  <stop offset="50%" stopColor="#c40000" />
                  <stop offset="100%" stopColor="#850000" />
                </linearGradient>
                <radialGradient id={`shadow-${uid}`} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="rgba(15, 23, 42, 0.22)" />
                  <stop offset="70%" stopColor="rgba(15, 23, 42, 0.1)" />
                  <stop offset="100%" stopColor="rgba(15, 23, 42, 0)" />
                </radialGradient>
              </defs>

              <ellipse
                cx={cx}
                cy={cy + depth + 9}
                rx={rx * 1.04}
                ry={ry * 0.96}
                fill={`url(#shadow-${uid})`}
              />

              {total <= 0 ? (
                <>
                  <ellipse cx={cx} cy={cy + depth} rx={rx} ry={ry} fill="#cbd5e1" />
                  <ellipse
                    cx={cx}
                    cy={cy}
                    rx={rx}
                    ry={ry}
                    fill="#e2e8f0"
                    stroke="#64748b"
                    strokeWidth="1.5"
                  />
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    className="fill-slate-600 text-xs font-bold"
                  >
                    No shifts logged
                  </text>
                </>
              ) : (
                <>
                  {netFrac > 0.999 ? (
                    <g
                      onMouseEnter={() => setHovered('net')}
                      onMouseLeave={() => setHovered(null)}
                      className="cursor-pointer"
                    >
                      <path
                        d={`M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 0 ${cx + rx} ${cy} L ${cx + rx} ${cy + depth} A ${rx} ${ry} 0 0 1 ${cx - rx} ${cy + depth} Z`}
                        fill={`url(#netSide-${uid})`}
                      />
                      <ellipse
                        cx={cx}
                        cy={cy}
                        rx={rx}
                        ry={ry}
                        fill={`url(#netTop-${uid})`}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    </g>
                  ) : (
                    <>
                      {netFrac > 0 && (
                        <g
                          transform={netPop}
                          onMouseEnter={() => setHovered('net')}
                          onMouseLeave={() => setHovered(null)}
                          className="cursor-pointer transition-transform duration-150"
                        >
                          <path d={sideWallPath(dedEndAngle, netEndAngle)} fill={`url(#netSide-${uid})`} />
                          <path
                            d={arcPath(dedEndAngle, netEndAngle)}
                            fill={`url(#netTop-${uid})`}
                            stroke="#ffffff"
                            strokeWidth="2"
                          />
                        </g>
                      )}

                      {dedFrac > 0 && (
                        <g
                          transform={dedPop}
                          onMouseEnter={() => setHovered('ded')}
                          onMouseLeave={() => setHovered(null)}
                          className="cursor-pointer transition-transform duration-150"
                        >
                          <path d={sideWallPath(startAngle, dedEndAngle)} fill={`url(#dedSide-${uid})`} />
                          <path
                            d={arcPath(startAngle, dedEndAngle)}
                            fill={`url(#dedTop-${uid})`}
                            stroke="#ffffff"
                            strokeWidth="2"
                          />
                        </g>
                      )}
                    </>
                  )}

                  {dedFrac >= 0.05 && (
                    <text
                      x={dedLabelX}
                      y={dedLabelY + 4}
                      textAnchor="middle"
                      className="pointer-events-none font-num text-[13px] font-extrabold fill-white"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.55)' }}
                    >
                      {dedPctNum.toFixed(1)}%
                    </text>
                  )}
                  {netFrac >= 0.05 && (
                    <text
                      x={netLabelX}
                      y={netLabelY + 4}
                      textAnchor="middle"
                      className="pointer-events-none font-num text-[14px] font-extrabold fill-white"
                      style={{ textShadow: '0 1px 3px rgba(0,0,0,0.55)' }}
                    >
                      {netPctNum.toFixed(1)}%
                    </text>
                  )}
                </>
              )}

              {/* Centred Legend Cards */}
              <g transform="translate(288, 68)">
                <g
                  onMouseEnter={() => setHovered('net')}
                  onMouseLeave={() => setHovered(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x="-6"
                    y="-8"
                    width="172"
                    height="46"
                    rx="6"
                    fill={hovered === 'net' ? '#f0fdf4' : '#f8fafc'}
                    stroke={hovered === 'net' ? '#00a933' : '#cbd5e1'}
                    strokeWidth="1.5"
                  />
                  <rect x="4" y="4" width="14" height="22" rx="3" fill={`url(#netTop-${uid})`} />
                  <text x="90" y="13" textAnchor="middle" className="fill-slate-900 text-[11.5px] font-extrabold">
                    Net Pay
                  </text>
                  <text x="90" y="29" textAnchor="middle" className="fill-[#008f2b] font-num text-[11.5px] font-extrabold">
                    {formatCurrency(netPay)} ({grossPay > 0 ? netPctNum.toFixed(1) : '0.0'}%)
                  </text>
                </g>

                <g
                  transform="translate(0, 58)"
                  onMouseEnter={() => setHovered('ded')}
                  onMouseLeave={() => setHovered(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x="-6"
                    y="-8"
                    width="172"
                    height="46"
                    rx="6"
                    fill={hovered === 'ded' ? '#fef2f2' : '#f8fafc'}
                    stroke={hovered === 'ded' ? '#ff0000' : '#cbd5e1'}
                    strokeWidth="1.5"
                  />
                  <rect x="4" y="4" width="14" height="22" rx="3" fill={`url(#dedTop-${uid})`} />
                  <text x="90" y="13" textAnchor="middle" className="fill-slate-900 text-[11.5px] font-extrabold">
                    Total Deductions
                  </text>
                  <text x="90" y="29" textAnchor="middle" className="fill-[#d90000] font-num text-[11.5px] font-extrabold">
                    {formatCurrency(deductions)} ({grossPay > 0 ? dedPctNum.toFixed(1) : '0.0'}%)
                  </text>
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
    );
  }
);

NetPayPieChart.displayName = 'NetPayPieChart';
