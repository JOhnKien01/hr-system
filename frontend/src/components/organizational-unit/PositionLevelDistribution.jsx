import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Doughnut } from "react-chartjs-2";

import "../../utils/chartSetup";
import {
  formatDistributionPercent,
  formatPercent,
  positionLevelDistribution,
} from "../../utils/organizationalUnits";

// Percentages drawn on each slice, matching the tinted scale used
// by the level pills. Slices too thin for a label keep only the
// legend/tooltip value.
const percentageLabels = {
  id: "ouPercentageLabels",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const values = chart.data.datasets[0]?.data ?? [];
    // Every share is against all plantilla items, not just the drawn segments.
    const total =
      chart.options.plugins?.percentageLabels?.total ??
      values.reduce((sum, value) => sum + value, 0);

    if (!total) return;

    ctx.save();
    ctx.font = "700 10px Arial, Helvetica, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    meta.data.forEach((arc, index) => {
      const percentage = (values[index] / total) * 100;
      if (percentage < 5) return;

      const angle = (arc.startAngle + arc.endAngle) / 2;
      const radius = (arc.innerRadius + arc.outerRadius) / 2;
      const x = arc.x + Math.cos(angle) * radius;
      const y = arc.y + Math.sin(angle) * radius;

      ctx.fillText(formatPercent(percentage), x, y);
    });

    ctx.restore();
  },
};

// The floating tooltip is measured against these numbers before it paints,
// so the CSS width must stay in sync with TOOLTIP_WIDTH. It sits under the
// donut's centre value, inside the chart card.
const TOOLTIP_WIDTH = 210;
const TOOLTIP_HEIGHT = 38;
const TOOLTIP_GAP = 8;
const TOOLTIP_CENTER_OFFSET = 61;
const VIEWPORT_EDGE = 12;

// Ring thickness: the hole was 66% of the radius, which left a thin band.
// 52% keeps the same outer diameter while making the band ~40% thicker,
// and the in-slice percentage labels still sit at the band's mid-radius.
//
// layout.padding leaves room for the hovered slice's offset, so the ring
// and its arc never touch (and get clipped by) the canvas edge. The
// built-in canvas tooltip is disabled: it renders inside the chart and
// covered the donut's centre. handleExternalTooltip below replaces it
// with a portal-rendered element under the donut's centre value.
const baseOptions = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: "52%",
  layout: { padding: 4 },
  plugins: {
    legend: { display: false },
    tooltip: { enabled: false },
  },
};

export default function PositionLevelDistribution({ summary }) {
  // Occupied counts per level plus the combined Vacant segment.
  const categories = useMemo(
    () => positionLevelDistribution(summary),
    [summary],
  );
  // Set by Chart.js's external tooltip hook; null means nothing hovered.
  const [tooltip, setTooltip] = useState(null);
  // The chart card, used to keep the tooltip inside it horizontally.
  const panelRef = useRef(null);

  const chartData = useMemo(
    () => ({
      labels: categories.map((category) => category.name),
      datasets: [
        {
          data: categories.map((category) => category.value),
          backgroundColor: categories.map((category) => category.color),
          borderWidth: 0,
          hoverOffset: 2,
        },
      ],
    }),
    [categories],
  );

  const handleExternalTooltip = useCallback(
    ({ chart, tooltip: chartTooltip }) => {
      if (!chartTooltip || chartTooltip.opacity === 0) {
        setTooltip(null);
        return;
      }

      const point = chartTooltip.dataPoints?.[0];
      const category = point ? categories[point.dataIndex] : null;
      const canvas = chart?.canvas;
      if (!point || !category || !canvas) return;

      // Centre the tooltip under the donut and sit it just beneath the
      // loaded-record count, inside the chart area. The left edge is then
      // nudged back within the chart card's bounds so it can never drift to
      // the card's corner, and both axes stay inside the viewport.
      const rect = canvas.getBoundingClientRect();
      const panelRect = panelRef.current?.getBoundingClientRect();

      const centreX = rect.left + rect.width / 2;
      const centreY = rect.top + rect.height / 2;

      const minLeft = panelRect
        ? panelRect.left + TOOLTIP_GAP
        : VIEWPORT_EDGE;
      const maxLeft = panelRect
        ? Math.max(panelRect.right - TOOLTIP_WIDTH - TOOLTIP_GAP, minLeft)
        : window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_EDGE;

      let left = centreX - TOOLTIP_WIDTH / 2;
      left = Math.min(Math.max(left, minLeft), maxLeft);
      left = Math.min(
        Math.max(left, VIEWPORT_EDGE),
        window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_EDGE,
      );

      const top = Math.min(
        centreY + TOOLTIP_CENTER_OFFSET,
        window.innerHeight - TOOLTIP_HEIGHT - VIEWPORT_EDGE,
      );

      const percentage =
        summary.recordCount > 0
          ? (Number(point.raw) / summary.recordCount) * 100
          : 0;
      const nextTooltip = {
        label: category.name,
        color: category.color,
        count: point.raw,
        percentage: formatPercent(percentage),
        left: Math.round(left),
        top: Math.round(top),
      };

      // Chart.js calls this on every pointer move; only re-render when the
      // hovered level or the anchored position actually changes.
      setTooltip((previous) =>
        previous &&
        previous.label === nextTooltip.label &&
        previous.count === nextTooltip.count &&
        previous.left === nextTooltip.left &&
        previous.top === nextTooltip.top
          ? previous
          : nextTooltip,
      );
    },
    [categories, summary.recordCount],
  );

  const options = useMemo(
    () => ({
      ...baseOptions,
      plugins: {
        ...baseOptions.plugins,
        percentageLabels: { total: summary.recordCount },
        tooltip: {
          enabled: false,
          external: handleExternalTooltip,
        },
      },
    }),
    [handleExternalTooltip, summary.recordCount],
  );

  // A fixed-position tooltip would drift away from the ring when the
  // dashboard or its overview column moves.
  useEffect(() => {
    if (!tooltip) return undefined;

    const hideTooltip = () => setTooltip(null);
    window.addEventListener("scroll", hideTooltip, true);
    window.addEventListener("resize", hideTooltip);

    return () => {
      window.removeEventListener("scroll", hideTooltip, true);
      window.removeEventListener("resize", hideTooltip);
    };
  }, [tooltip]);

  return (
    <>
      <section
        className="ou-panel"
        ref={panelRef}
        aria-label="Distribution of plantilla items by position level"
      >
        <div className="ou-panel-head">
          <h4>Distribution by Position Level</h4>
        </div>

        <div className="ou-distribution-body">
          <div className="ou-donut-wrap">
            <Doughnut
              data={chartData}
              options={options}
              plugins={[percentageLabels]}
            />
            <div className="ou-donut-center" aria-hidden="true">
              <strong>{summary.recordCount}</strong>
              <span>TOTAL</span>
            </div>
          </div>

          <ul className="ou-legend">
            {categories.map((category) => (
              <li key={category.code} className="ou-legend-item">
                <span
                  className="ou-legend-dot"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                <span className="ou-legend-label">{category.name}</span>
                <span className="ou-legend-value">{category.value}</span>
                <span className="ou-legend-pct">
                  {formatDistributionPercent(category.value, summary.recordCount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {tooltip &&
        createPortal(
          <div
            className="ou-chart-tooltip"
            style={{ left: tooltip.left, top: tooltip.top }}
            role="status"
          >
            <span
              className="ou-chart-tooltip-dot"
              style={{ backgroundColor: tooltip.color }}
              aria-hidden="true"
            />
            <span className="ou-chart-tooltip-text">
              <strong>{tooltip.label}:</strong>{" "}
              <span className="ou-chart-tooltip-value">
                {tooltip.count} ({tooltip.percentage})
              </span>
            </span>
          </div>,
          document.body,
        )}
    </>
  );
}
