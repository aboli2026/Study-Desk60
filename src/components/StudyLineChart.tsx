import React, { useState, useMemo } from 'react';
import {
  WeeklyDayPoint,
  formatCompactMinutesPersian,
  formatDurationPersian,
} from '../utils/studyStatsEngine';

interface StudyLineChartProps {
  points: WeeklyDayPoint[];
}

export const StudyLineChart: React.FC<StudyLineChartProps> = ({ points }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const maxMinutes = useMemo(() => {
    const peak = points.reduce((m, p) => Math.max(m, p.minutes), 0);
    if (peak <= 0) return 60;
    // Nice clean upper bound
    if (peak <= 30) return 30;
    if (peak <= 60) return 60;
    return Math.ceil(peak / 30) * 30;
  }, [points]);

  const width = 640;
  const height = 180;
  const padX = 28;
  const padTop = 24;
  const padBottom = 16;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const coords = useMemo(() => {
    const count = Math.max(1, points.length - 1);
    return points.map((pt, idx) => {
      const x = padX + (idx / count) * plotW;
      const y = padTop + plotH - (pt.minutes / maxMinutes) * plotH;
      return { x, y, pt };
    });
  }, [points, maxMinutes, plotW, plotH]);

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  const areaPath = useMemo(() => {
    if (coords.length === 0) return '';
    const first = coords[0];
    const last = coords[coords.length - 1];
    const baseLineY = padTop + plotH;
    const lineSegments = coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    return `M ${first.x.toFixed(1)} ${baseLineY} ${lineSegments} L ${last.x.toFixed(1)} ${baseLineY} Z`;
  }, [coords, plotH]);

  const activePoint =
    selectedIdx !== null && coords[selectedIdx] ? coords[selectedIdx] : null;

  return (
    <section
      aria-label="نمودار خطی روند مطالعه 7 روز اخیر"
      className="bg-white rounded-3xl shadow-[0_12px_30px_-4px_rgba(0,0,0,0.10),0_4px_10px_-2px_rgba(0,0,0,0.06)] p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-neutral-900">
            روند زمان مطالعه 7 روز اخیر
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            بر اساس نشست‌های مطالعه ثبت‌شده در هر روز
          </p>
        </div>

        {activePoint ? (
          <div className="text-xs font-semibold text-neutral-800 tabular-nums bg-neutral-100 px-3 py-1.5 rounded-xl">
            <span>{activePoint.pt.weekdayLabel}</span>
            <span className="mx-1.5 text-neutral-400">·</span>
            <span>{formatDurationPersian(activePoint.pt.minutes)}</span>
            <span className="mx-1.5 text-neutral-400">·</span>
            <span className="text-neutral-500">{activePoint.pt.sessionCount} نشست</span>
          </div>
        ) : (
          <span className="text-[11px] text-neutral-400 tabular-nums">
            سقف محور: {formatDurationPersian(maxMinutes)}
          </span>
        )}
      </div>

      {/* Crisp Monochrome SVG Line Chart */}
      <div className="w-full" dir="ltr">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 sm:h-48 overflow-visible"
          role="img"
          aria-label="روند مطالعه هفت روز اخیر"
        >
          <defs>
            <linearGradient id="studyLineArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#171717" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#171717" stopOpacity="0.00" />
            </linearGradient>
          </defs>

          {/* Subtle Horizontal Gridlines (0%, 50%, 100%) */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + plotH * (1 - ratio);
            return (
              <line
                key={ratio}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke={ratio === 0 ? '#e5e5e5' : '#f0f0f0'}
                strokeWidth="1"
              />
            );
          })}

          {/* Area Fill */}
          {areaPath && <path d={areaPath} fill="url(#studyLineArea)" />}

          {/* Main Line */}
          {polylinePoints && (
            <polyline
              fill="none"
              stroke="#171717"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* Data Points & Value Labels */}
          {coords.map((c, idx) => {
            const isSelected = selectedIdx === idx;
            const isToday = c.pt.isToday;
            return (
              <g
                key={c.pt.dayKey}
                className="cursor-pointer"
                onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
                onMouseEnter={() => setSelectedIdx(idx)}
                onMouseLeave={() => setSelectedIdx(null)}
              >
                {/* Invisible wider hit area */}
                <circle cx={c.x} cy={c.y} r="18" fill="transparent" />

                {/* Value label above node */}
                {c.pt.minutes > 0 && (
                  <text
                    x={c.x}
                    y={c.y - 11}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={isSelected || isToday ? '700' : '600'}
                    fill={isSelected || isToday ? '#171717' : '#737373'}
                  >
                    {formatCompactMinutesPersian(c.pt.minutes)}
                  </text>
                )}

                {/* Node Dot */}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isSelected ? 5.5 : isToday ? 4.5 : 3.5}
                  fill={isSelected || isToday ? '#171717' : '#ffffff'}
                  stroke="#171717"
                  strokeWidth={isSelected || isToday ? 2.5 : 2}
                />
              </g>
            );
          })}
        </svg>

        {/* Crisp HTML X-Axis Labels aligned to the 7 columns */}
        <div className="grid grid-cols-7 gap-1 pt-2">
          {points.map((pt, idx) => {
            const isSelected = selectedIdx === idx;
            return (
              <button
                key={pt.dayKey}
                type="button"
                onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
                className={`flex flex-col items-center py-1 rounded-lg transition-colors cursor-pointer ${
                  isSelected ? 'bg-neutral-100' : 'hover:bg-neutral-50'
                }`}
              >
                <span
                  className={`text-[11px] truncate max-w-full ${
                    pt.isToday || isSelected
                      ? 'font-bold text-neutral-900'
                      : 'font-medium text-neutral-500'
                  }`}
                >
                  {pt.weekdayShort}
                </span>
                <span className="text-[10px] text-neutral-400 tabular-nums truncate max-w-full mt-0.5">
                  {pt.dateLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
