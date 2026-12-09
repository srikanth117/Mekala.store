import { useState } from "react";
import { formatPrice } from "../../utils/formatPrice.js";

function formatCompactTick(value) {
  if (value >= 100000) return `${(value / 1000).toFixed(0)}k`;
  if (value >= 1000) {
    const k = value / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(Math.round(value));
}

export function RevenueAreaChart({ points = [], height = 220 }) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!points.length) {
    return (
      <div className="admin-chart-empty">
        <p>No revenue points recorded for this period yet.</p>
      </div>
    );
  }

  const width = 760;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 34;
  const innerWidth = width - padLeft - padRight;
  const innerHeight = height - padTop - padBottom;

  const rawMax = Math.max(...points.map((point) => Number(point.revenue || 0)), 0);
  const maxVal = rawMax > 0 ? rawMax * 1.12 : 1000;
  const ticks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => maxVal * ratio);

  const coords = points.map((point, index) => {
    const x = points.length === 1
      ? padLeft + innerWidth / 2
      : padLeft + (index / (points.length - 1)) * innerWidth;
    const y = padTop + innerHeight - (Number(point.revenue || 0) / maxVal) * innerHeight;
    return { ...point, x, y };
  });

  const linePath = coords
    .map((pt, index) => `${index === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
    .join(" ");

  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(2)} ${(padTop + innerHeight).toFixed(2)} L ${coords[0].x.toFixed(2)} ${(padTop + innerHeight).toFixed(2)} Z`
    : "";

  const xLabelStep = coords.length > 8 ? Math.ceil(coords.length / 6) : 1;
  const hoveredPoint = hoveredIndex !== null ? coords[hoveredIndex] : null;

  return (
    <div className="admin-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="admin-area-chart"
        role="img"
        aria-label="Revenue trend chart"
      >
        <defs>
          <linearGradient id="mekalaRevenueGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8b2426" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#8b2426" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {ticks.map((tick, idx) => {
          const y = padTop + (idx / (ticks.length - 1)) * innerHeight;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="admin-chart-gridline"
              />
              <text x={padLeft - 10} y={y + 3} textAnchor="end" className="admin-chart-tick">
                {formatCompactTick(tick)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#mekalaRevenueGradient)" />}
        {coords.length > 1 && <path d={linePath} fill="none" className="admin-chart-line" />}

        {coords.map((pt, index) => {
          const showLabel = index === 0 || index === coords.length - 1 || index % xLabelStep === 0;
          const active = hoveredIndex === index;
          return (
            <g key={pt.label || index}>
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 10}
                  textAnchor={index === 0 && coords.length > 1 ? "start" : index === coords.length - 1 && coords.length > 1 ? "end" : "middle"}
                  className="admin-chart-tick"
                >
                  {pt.label}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={active ? 6 : 4.2}
                className={`admin-chart-dot${active ? " is-active" : ""}`}
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={16}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
              />
            </g>
          );
        })}
      </svg>

      {hoveredPoint && (
        <div
          className="admin-chart-tooltip"
          style={{
            left: `${Math.min(82, Math.max(18, (hoveredPoint.x / width) * 100))}%`,
            top: `${Math.max(8, (hoveredPoint.y / height) * 100 - 14)}%`,
          }}
        >
          <strong>{hoveredPoint.fullLabel || hoveredPoint.label}</strong>
          <span>{formatPrice(hoveredPoint.revenue || 0)} · {hoveredPoint.orders || 0} orders</span>
        </div>
      )}
    </div>
  );
}

export function CategoryShareChart({ categories = [] }) {
  if (!categories.length) {
    return <div className="admin-empty">Category revenue share will appear once orders are placed.</div>;
  }

  const maxRevenue = Math.max(...categories.map((item) => Number(item.revenue || 0)), 1);

  return (
    <div className="admin-category-bars">
      {categories.map((item) => {
        const pct = Math.max(4, Math.round((Number(item.revenue || 0) / maxRevenue) * 100));
        return (
          <div className="admin-category-bar-item" key={item.name}>
            <div className="admin-category-bar-head">
              <strong>{item.name}</strong>
              <span>{formatPrice(item.revenue || 0)} · {item.units || 0} units</span>
            </div>
            <div className="admin-category-bar-track">
              <div className="admin-category-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
