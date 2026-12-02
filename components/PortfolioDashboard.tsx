"use client";

import React, { useEffect, useMemo, useRef } from "react";
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
  type ChartData,
  type ChartOptions,
  type Plugin,
} from "chart.js";
import {
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
  toSoftCurve,
  type BalancePoint,
} from "@/lib/projectCashflow";

Chart.register(
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler
);

export interface PortfolioProjectSummary {
  slug: string;
  name: string;
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
}

type PortfolioDashboardProps = {
  projects: PortfolioProjectSummary[];
  aggregate: {
    realizedSeries: BalancePoint[];
    plannedSeries: BalancePoint[];
  };
};

export function PortfolioDashboard({
  projects,
  aggregate,
}: PortfolioDashboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<"line", (number | null)[], string> | null>(
    null
  );

  const totals = useMemo(() => {
    let current = 0;
    let projected = 0;
    let realizedTxnCount = 0;
    let plannedTxnCount = 0;

    for (const p of projects) {
      const lastRealized =
        p.realizedSeries[p.realizedSeries.length - 1]?.balance ?? 0;
      const lastPlanned =
        p.plannedSeries[p.plannedSeries.length - 1]?.balance ?? lastRealized;

      current += lastRealized;
      projected += lastPlanned;
      realizedTxnCount += p.realizedSeries.length;
      plannedTxnCount += p.plannedSeries.length;
    }

    // Net realized flow = last aggregated realized balance - first one.
    // (Equivalent to summing signed deltas across realized transactions.)
    const firstRealized = aggregate.realizedSeries[0]?.balance ?? 0;
    const lastRealized =
      aggregate.realizedSeries[aggregate.realizedSeries.length - 1]?.balance ??
      firstRealized;
    const netRealizedFlow = lastRealized - firstRealized;

    return {
      current,
      projected,
      total: projects.length,
      realizedTxnCount,
      plannedTxnCount,
      netRealizedFlow,
    };
  }, [projects, aggregate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { realizedSeries, plannedSeries } = aggregate;
    const labels = [
      ...realizedSeries.map((d) => d.date),
      ...plannedSeries.map((d) => d.date),
    ];
    const splitIndex = realizedSeries.length;

    const realizedScaled: (number | null)[] = [
      ...realizedSeries.map((d) => toSoftCurve(d.balance)),
      ...plannedSeries.map(() => null),
    ];
    const plannedScaled: (number | null)[] = [
      ...realizedSeries.map(() => null),
      ...plannedSeries.map((d) => toSoftCurve(d.balance)),
    ];

    const zeroScaled = toSoftCurve(0);

    const dividerPlugin: Plugin<"line"> = {
      id: "portfolioStageDivider",
      beforeDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.x || !scales.y) return;

        ctx.save();

        if (splitIndex > 0 && splitIndex < labels.length) {
          const prevX = scales.x.getPixelForValue(splitIndex - 1);
          const nextX = scales.x.getPixelForValue(splitIndex);
          const dividerX = (prevX + nextX) / 2;

          ctx.beginPath();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.strokeStyle = "rgba(148, 163, 184, 0.3)";
          ctx.moveTo(dividerX, chartArea.top);
          ctx.lineTo(dividerX, chartArea.bottom);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.font = "10px system-ui, -apple-system, sans-serif";
          ctx.fillStyle = "rgba(148, 163, 184, 0.75)";
          ctx.textAlign = "right";
          ctx.fillText("REALIZED", dividerX - 6, chartArea.top + 10);
          ctx.textAlign = "left";
          ctx.fillText("PLANNED", dividerX + 6, chartArea.top + 10);
        }

        ctx.restore();
      },
    };

    const data: ChartData<"line", (number | null)[], string> = {
      labels,
      datasets: [
        {
          label: "Portfolio Realized",
          data: realizedScaled,
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          borderColor: "rgb(16, 185, 129)",
          fill: {
            target: { value: zeroScaled },
            above: "rgba(16, 185, 129, 0.1)",
            below: "rgba(244, 63, 94, 0.14)",
          },
        },
        {
          label: "Portfolio Planned",
          data: plannedScaled,
          tension: 0.25,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          borderColor: "rgb(99, 102, 241)",
          fill: {
            target: { value: zeroScaled },
            above: "rgba(99, 102, 241, 0.1)",
            below: "rgba(244, 63, 94, 0.1)",
          },
        },
      ],
    };

    const options: ChartOptions<"line"> = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: true,
          position: "top",
          align: "end",
          labels: {
            boxWidth: 12,
            boxHeight: 10,
            padding: 10,
            font: { size: 11 },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              if (v === null || v === undefined) return "";
              const real = fromSoftCurve(v);
              return `${ctx.dataset.label}: ${formatRupiah(real, true)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            maxTicksLimit: 8,
            maxRotation: 0,
            autoSkip: true,
            font: { size: 10 },
          },
        },
        y: {
          border: { display: false },
          grid: {
            color: (ctx) =>
              Math.abs(Number(ctx.tick?.value ?? 0)) < 1e-6
                ? "rgba(148, 163, 184, 0.55)"
                : "rgba(148, 163, 184, 0.1)",
          },
          ticks: {
            maxTicksLimit: 6,
            font: { size: 10 },
            callback: (val) => {
              const s = Number(val);
              if (Math.abs(s) < 1e-6) return "Rp0";
              return formatCompactRupiah(fromSoftCurve(s), true);
            },
          },
        },
      },
    };

    if (chartRef.current) chartRef.current.destroy();
    chartRef.current = new Chart(canvas, {
      type: "line",
      data,
      options,
      plugins: [dividerPlugin],
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [aggregate]);

  const hasData =
    aggregate.realizedSeries.length > 0 || aggregate.plannedSeries.length > 0;

  return (
    <section className="card card-border bg-base-200/80 w-full">
      <div className="card-body p-3.5 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="card-title text-sm sm:text-base">
            Portfolio Overview
          </h2>
          <span className="badge badge-ghost badge-xs sm:badge-sm">
            {totals.total} project{totals.total === 1 ? "" : "s"}
          </span>
        </div>

        {/* KPI inner cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          <div className="stat bg-base-100/70 rounded-box px-3.5 py-2.5 border border-base-content/10 min-w-0">
            <div className="stat-title text-[11px] sm:text-xs truncate">
              Total Realized Cash
            </div>
            <div
              className={`stat-value text-base sm:text-xl tabular-nums truncate ${
                totals.current < 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {formatCompactRupiah(totals.current, true)}
            </div>
          </div>

          <div className="stat bg-base-100/70 rounded-box px-3.5 py-2.5 border border-base-content/10 min-w-0">
            <div className="stat-title text-[11px] sm:text-xs truncate">
              Total Projected End
            </div>
            <div
              className={`stat-value text-base sm:text-xl tabular-nums truncate ${
                totals.projected < 0 ? "text-rose-400" : "text-indigo-400"
              }`}
            >
              {formatCompactRupiah(totals.projected, true)}
            </div>
          </div>

          <div className="stat bg-base-100/70 rounded-box px-3.5 py-2.5 border border-base-content/10 min-w-0">
            <div className="stat-title text-[11px] sm:text-xs truncate">
              Net Realized Flow
            </div>
            <div
              className={`stat-value text-base sm:text-xl tabular-nums truncate ${
                totals.netRealizedFlow < 0
                  ? "text-rose-400"
                  : "text-emerald-400"
              }`}
            >
              {formatCompactRupiah(totals.netRealizedFlow, true)}
            </div>
          </div>
        </div>

        {/* Health strip inner card */}
        <div className="rounded-box border border-base-content/10 bg-base-100/60 px-3.5 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs opacity-90">
          <span>
            <strong className="tabular-nums">{totals.total}</strong> project
            {totals.total === 1 ? "" : "s"}
          </span>
          <span className="opacity-40">·</span>
          <span>
            <strong className="tabular-nums">{totals.realizedTxnCount}</strong>{" "}
            realized txns
          </span>
          <span className="opacity-40">·</span>
          <span>
            <strong className="tabular-nums">{totals.plannedTxnCount}</strong>{" "}
            planned txns
          </span>
        </div>

        {/* Chart inner card */}
        <div className="rounded-box border border-base-content/10 bg-base-100/60 p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <h3 className="text-xs sm:text-sm font-semibold">
              Portfolio Running Cashflow
            </h3>
          </div>
          {hasData ? (
            <div className="h-[34svh] min-h-[220px] max-h-[360px] w-full">
              <canvas ref={canvasRef} />
            </div>
          ) : (
            <div className="h-[34svh] min-h-[220px] max-h-[360px] w-full flex items-center justify-center rounded-box border border-dashed border-base-content/15 text-sm opacity-60">
              No project data yet — add or seed a project to populate the
              portfolio chart.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}