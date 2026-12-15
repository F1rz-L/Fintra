import type { Plugin } from "chart.js";

/**
 * Draws the "today" boundary and shades the future region.
 *
 * Shared by every cashflow chart so the realized/planned split always reads the
 * same way: solid up to today, dashed beyond it.
 */
export function createTodayMarkerPlugin(options: {
  todayIndex: number | null;
  id?: string;
}): Plugin<"line"> {
  const { todayIndex, id = "todayMarker" } = options;

  return {
    id,
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x) return;
      if (todayIndex === null || todayIndex < 0) return;

      const boundaryX = scales.x.getPixelForValue(todayIndex);
      ctx.save();

      // Shade everything past today so the dashed half reads as "forecast".
      if (boundaryX < chartArea.right) {
        ctx.fillStyle = "rgba(148, 163, 184, 0.06)";
        ctx.fillRect(
          boundaryX,
          chartArea.top,
          chartArea.right - boundaryX,
          chartArea.bottom - chartArea.top
        );
      }

      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.moveTo(boundaryX, chartArea.top);
      ctx.lineTo(boundaryX, chartArea.bottom);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = "10px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "rgba(100, 116, 139, 0.9)";
      ctx.textAlign = "left";
      ctx.fillText("Hari ini", boundaryX + 5, chartArea.top + 10);

      ctx.restore();
    },
  };
}

/**
 * Marks the first date where the forecast leaves actual cash behind.
 *
 * The realized line and the projected line start out identical; the point where
 * they part is the moment planning stopped matching reality. Drawn as a magenta
 * dot on the projected line, with no text so it stays a visual cue only.
 */
export function createDivergenceMarkerPlugin(options: {
  index: number | null;
  /** Pixel radius of the marker dot. */
  radius?: number;
  id?: string;
}): Plugin<"line"> {
  const { index, radius = 4, id = "divergenceMarker" } = options;

  return {
    id,
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x || !scales.y) return;
      if (index === null || index < 0) return;

      // Prefer the projected dataset's own point so the dot sits exactly on the
      // dashed line rather than on an interpolated position.
      const projectedMeta = chart.getDatasetMeta(1);
      const point = projectedMeta?.data?.[index];
      if (!point || typeof point.y !== "number") return;

      const x = scales.x.getPixelForValue(index);
      const y = point.y;

      ctx.save();

      // Halo makes the dot readable over both the line and the fill.
      ctx.beginPath();
      ctx.arc(x, y, radius + 2.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgb(192, 38, 211)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgb(255, 255, 255)";
      ctx.stroke();

      ctx.restore();
    },
  };
}
