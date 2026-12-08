"use client";

import { useId } from "react";
import {
  formatNumber,
  type MonthlyMetric,
} from "@/lib/dashboard-data";

function formatChartCurrency(
  value: number,
  compact: boolean,
  currencyCode: "GBP" | "USD" | "EUR" | null,
): string {
  if (!currencyCode) {
    return new Intl.NumberFormat("en-GB", {
      maximumFractionDigits: compact ? 1 : 0,
      notation: compact ? "compact" : "standard",
    }).format(value);
  }
  return new Intl.NumberFormat(currencyCode === "GBP" ? "en-GB" : "en-US", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: compact ? 1 : 0,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

export interface ChartSeries {
  key: keyof MonthlyMetric;
  label: string;
  color: string;
}

export function TrendChart({
  title,
  points,
  series,
  currency = true,
  currencyCode = "USD",
  area = false,
}: {
  title: string;
  points: MonthlyMetric[];
  series: ChartSeries[];
  currency?: boolean;
  currencyCode?: "GBP" | "USD" | "EUR" | null;
  area?: boolean;
}) {
  const titleId = useId();
  const width = 760;
  const height = 270;
  const left = 64;
  const right = 18;
  const top = 18;
  const bottom = 38;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const values = points.flatMap((point) =>
    series.map((item) => Number(point[item.key])),
  );
  const maxValue = Math.max(...values, 1) * 1.12;
  const x = (index: number) =>
    left + (points.length <= 1 ? chartWidth / 2 : (index / (points.length - 1)) * chartWidth);
  const y = (value: number) => top + chartHeight - (value / maxValue) * chartHeight;
  const ticks = Array.from({ length: 4 }, (_, index) =>
    (maxValue * (3 - index)) / 3,
  );
  const labelIndexes = new Set(
    [0, Math.floor((points.length - 1) / 3), Math.floor((2 * (points.length - 1)) / 3), points.length - 1]
      .filter((index) => index >= 0),
  );

  return (
    <div className="bi-chart-wrap">
      <svg
        className="bi-trend-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>{title}</title>
        {ticks.map((tick, index) => {
          const tickY = y(tick);
          return (
            <g key={index}>
              <line
                x1={left}
                x2={width - right}
                y1={tickY}
                y2={tickY}
                className="bi-chart-grid"
              />
              <text x={left - 10} y={tickY + 4} textAnchor="end" className="bi-chart-y-label">
                {currency && currencyCode
                  ? formatChartCurrency(tick, true, currencyCode)
                  : formatNumber(tick)}
              </text>
            </g>
          );
        })}
        {series.map((item) => {
          const coords = points.map((point, index) => ({
            x: x(index),
            y: y(Number(point[item.key])),
            point,
          }));
          const path = coords
            .map((coordinate, index) =>
              `${index === 0 ? "M" : "L"} ${coordinate.x} ${coordinate.y}`,
            )
            .join(" ");
          const areaPath =
            coords.length > 1
              ? `${path} L ${coords[coords.length - 1].x} ${top + chartHeight} L ${coords[0].x} ${top + chartHeight} Z`
              : "";
          return (
            <g key={item.key}>
              {area && item.key === series[0]?.key && areaPath && (
                <path d={areaPath} fill={item.color} opacity="0.09" />
              )}
              <path
                d={path}
                fill="none"
                stroke={item.color}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {coords.length <= 36 && coords.map((coordinate) => (
                <circle
                  key={coordinate.point.month}
                  cx={coordinate.x}
                  cy={coordinate.y}
                  r="3.3"
                  fill={item.color}
                  className="bi-chart-point"
                >
                  <title>
                    {`${coordinate.point.label} · ${item.label}: ${
                      currency && currencyCode
                        ? formatChartCurrency(Number(coordinate.point[item.key]), false, currencyCode)
                        : formatNumber(Number(coordinate.point[item.key]))
                    }`}
                  </title>
                </circle>
              ))}
            </g>
          );
        })}
        {Array.from(labelIndexes).map((index) => (
          <text
            key={index}
            x={x(index)}
            y={height - 10}
            textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}
            className="bi-chart-x-label"
          >
            {points[index]?.label}
          </text>
        ))}
      </svg>
      <div className="bi-chart-legend">
        {series.map((item) => (
          <span key={item.key}>
            <i style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SourceBars({
  rows,
  metric = "revenue",
  title,
  currencyCode = "USD",
}: {
  rows: Array<{ name: string; revenue: number; leads: number; conversions: number; spend: number }>;
  metric?: "revenue" | "leads" | "conversions" | "spend";
  title: string;
  currencyCode?: "GBP" | "USD" | "EUR" | null;
}) {
  const max = Math.max(...rows.map((row) => row[metric]), 1);
  return (
    <div className="bi-source-bars" role="img" aria-label={title}>
      {rows.map((row, index) => {
        const value = row[metric];
        const width = Math.max((value / max) * 100, 2);
        return (
          <div className="bi-bar-row" key={row.name}>
            <span className="bi-bar-label">{row.name}</span>
            <span className="bi-bar-track">
              <span
                className={`bi-bar-fill bi-bar-fill--${index % 4}`}
                style={{ width: `${width}%` }}
              />
            </span>
            <strong>{metric === "revenue" || metric === "spend"
              ? formatChartCurrency(value, true, currencyCode)
              : formatNumber(value)}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function FunnelChart({
  steps,
}: {
  steps: Array<{ label: string; value: number; color?: string }>;
}) {
  const max = Math.max(...steps.map((step) => step.value), 1);
  return (
    <ol className="bi-funnel">
      {steps.map((step, index) => (
        <li key={step.label} className="bi-funnel-step">
          <div className="bi-funnel-label">
            <span>{step.label}</span>
            <strong>{formatNumber(step.value)}</strong>
          </div>
          <div className="bi-funnel-track">
            <span
              className={`bi-funnel-fill bi-funnel-fill--${index % 4}`}
              style={{ width: `${Math.max((step.value / max) * 100, 8)}%` }}
            />
          </div>
          {index > 0 && steps[index - 1].value > 0 && (
            <span className="bi-funnel-rate">
              {((step.value / steps[index - 1].value) * 100).toFixed(1)}% from previous
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
