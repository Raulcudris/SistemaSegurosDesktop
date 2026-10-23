import { useState } from 'react';

import type { MonthPoint } from '../../shared/types';
import { money, moneyCompact, monthLabel, monthLabelLong } from '../lib/format';

const WIDTH = 820;
const HEIGHT = 280;
const PAD = { left: 58, right: 14, top: 16, bottom: 34 };

function niceMax(value: number): number {
  if (value <= 0) return 1000;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const normalized = value / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

export function TrendChart({ data }: { data: MonthPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);

  if (!data.length) {
    return <div className="flex h-[280px] items-center justify-center text-sm text-slate-400">Sin datos para graficar.</div>;
  }

  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const maxValue = niceMax(Math.max(...data.map((item) => Math.max(item.ingresos, item.egresos)), 1));
  const step = innerWidth / data.length;
  const barWidth = Math.min(18, Math.max(5, step * 0.28));
  const showEvery = data.length > 18 ? 3 : data.length > 12 ? 2 : 1;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const pointer = hover === null ? null : data[hover];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 px-1 text-[11px] font-medium text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Ingresos
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Egresos
        </span>
        <span className="ml-auto text-slate-400">Pasa el cursor para ver el detalle</span>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-auto w-full" role="img" aria-label="Ingresos y egresos por mes">
          {ticks.map((tick) => {
            const y = PAD.top + innerHeight * (1 - tick);
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={WIDTH - PAD.right}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? '0' : '4 4'}
                />
                <text x={PAD.left - 8} y={y + 4} textAnchor="end" fontSize={10} fill="#94a3b8">
                  {moneyCompact(maxValue * tick)}
                </text>
              </g>
            );
          })}

          {data.map((item, index) => {
            const center = PAD.left + step * index + step / 2;
            const incomeHeight = maxValue > 0 ? (item.ingresos / maxValue) * innerHeight : 0;
            const expenseHeight = maxValue > 0 ? (item.egresos / maxValue) * innerHeight : 0;
            const isHover = hover === index;

            return (
              <g
                key={item.mes}
                onMouseEnter={() => setHover(index)}
                onMouseLeave={() => setHover(null)}
              >
                <rect
                  x={PAD.left + step * index}
                  y={PAD.top}
                  width={step}
                  height={innerHeight}
                  fill={isHover ? '#f1f5f9' : 'transparent'}
                />
                <rect
                  x={center - barWidth - 1.5}
                  y={PAD.top + innerHeight - incomeHeight}
                  width={barWidth}
                  height={Math.max(incomeHeight, item.ingresos > 0 ? 1.5 : 0)}
                  rx={3}
                  fill="#10b981"
                  opacity={isHover ? 1 : 0.9}
                />
                <rect
                  x={center + 1.5}
                  y={PAD.top + innerHeight - expenseHeight}
                  width={barWidth}
                  height={Math.max(expenseHeight, item.egresos > 0 ? 1.5 : 0)}
                  rx={3}
                  fill="#f43f5e"
                  opacity={isHover ? 1 : 0.9}
                />
                {index % showEvery === 0 ? (
                  <text
                    x={center}
                    y={HEIGHT - 12}
                    textAnchor="middle"
                    fontSize={10}
                    fill={isHover ? '#0f172a' : '#94a3b8'}
                    fontWeight={isHover ? 700 : 400}
                  >
                    {monthLabel(item.mes)}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>

        {pointer && hover !== null ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-[190px] -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg"
            style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
          >
            <p className="mb-1.5 font-bold capitalize text-slate-900">{monthLabelLong(pointer.mes)}</p>
            <div className="space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Ingresos</span>
                <span className="font-semibold text-emerald-600">{money(pointer.ingresos)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Egresos</span>
                <span className="font-semibold text-rose-600">{money(pointer.egresos)}</span>
              </div>
              <div className="mt-1 flex justify-between gap-2 border-t border-slate-100 pt-1">
                <span className="text-slate-500">Utilidad</span>
                <span className={pointer.utilidad >= 0 ? 'font-bold text-slate-900' : 'font-bold text-rose-600'}>
                  {money(pointer.utilidad)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
