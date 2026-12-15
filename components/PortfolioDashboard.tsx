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
} from "chart.js";
import {
  buildChartSeries,
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
  toLocalIsoDate,
  toSoftCurve,
  type BalancePoint,
  type TransactionItem,
} from "@/lib/projectCashflow";
import {
  createDivergenceMarkerPlugin,
  createTodayMarkerPlugin,
} from "@/lib/chartTodayMarker";
import { STATUS_PALETTE } from "@/lib/statusPalette";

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

/**
 * "12 Nov" plus how many whole days late, e.g. "12 Nov (3 hari lewat)".
 *
 * Both dates are plain YYYY-MM-DD calendar dates, so they are converted to UTC
 * midnights before differencing. Parsing locally instead would make the result
 * depend on whether daylight saving happens to shift one of them.
 */
function formatOverdueDate(iso: string, todayIso: string): string {
  const label = new Date(`${iso}T00:00:00`).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
  const then = Date.parse(`${iso}T00:00:00Z`);
  const now = Date.parse(`${todayIso}T00:00:00Z`);
  if (!Number.isFinite(then) || !Number.isFinite(now)) return label;
  const days = Math.round((now - then) / 86_400_000);
  if (days <= 0) return label;
  return `${label} · ${days} hari lewat`;
}

export interface PortfolioProjectSummary {
  slug: string;
  name: string;
  /** Opening cash for the project, needed to recover its net realized flow. */
  startingBalance?: number;
  realizedSeries: BalancePoint[];
  plannedSeries: BalancePoint[];
}

type PortfolioDashboardProps = {
  projects: PortfolioProjectSummary[];
  aggregate: {
    realizedSeries: BalancePoint[];
    plannedSeries: BalancePoint[];
  };
  /**
   * Planned rows whose date has already passed, flattened from every project
   * and sorted oldest-first. Empty means nothing is overdue, and the alert is
   * not rendered at all.
   */
  overduePlans: OverduePlan[];
};

/**
 * A planned transaction whose date has already passed, flattened out of its
 * project so the alert can name the project and still sort across all of them.
 */
export interface OverduePlan {
  projectId: string;
  projectName: string;
  title: string;
  date: string;
  amount: number;
  kind: TransactionItem["kind"];
}

export function PortfolioDashboard({
  projects,
  aggregate,
  overduePlans,
}: PortfolioDashboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<"line", (number | null)[], string> | null>(
    null
  );

  const totals = useMemo(() => {
    let current = 0;
    let projected = 0;

    for (const p of projects) {
      const lastRealized =
        p.realizedSeries[p.realizedSeries.length - 1]?.balance ?? 0;
      const lastPlanned =
        p.plannedSeries[p.plannedSeries.length - 1]?.balance ?? lastRealized;

      current += lastRealized;
      projected += lastPlanned;
    }

    // Net realized flow = closing balance minus opening balance, per project.
    // Differencing the first and last aggregate balances skews badly now that
    // the aggregate spans the union of every project's dates, where projects
    // that have not started yet are legitimately carried forward at zero.
    const netRealizedFlow = projects.reduce((sum, p) => {
      const series = p.realizedSeries;
      if (series.length === 0) return sum;
      const closing = series[series.length - 1].balance;
      return sum + (closing - (p.startingBalance ?? 0));
    }, 0);

    return {
      current,
      projected,
      total: projects.length,
      netRealizedFlow,
    };
  }, [projects]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const { realizedSeries, plannedSeries } = aggregate;
    const series = buildChartSeries(realizedSeries, plannedSeries, 0);
    const labels = series.labels;

    const realizedScaled: (number | null)[] = series.realized.map((v) =>
      v === null ? null : toSoftCurve(v)
    );
    const plannedScaled: (number | null)[] = series.projected.map((v) =>
      v === null ? null : toSoftCurve(v)
    );

    const zeroScaled = toSoftCurve(0);

    const dividerPlugin = createTodayMarkerPlugin({
      todayIndex: series.todayIndex,
      id: "portfolioTodayMarker",
    });

    const divergenceMarkerPlugin = createDivergenceMarkerPlugin({
      index: series.divergenceIndex,
      id: "portfolioDivergenceMarker",
    });

    const data: ChartData<"line", (number | null)[], string> = {
      labels,
      datasets: [
        {
          label: "Kas Saat Ini",
          data: realizedScaled,
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          borderColor: STATUS_PALETTE.realized.line,
          fill: {
            target: { value: zeroScaled },
            above: STATUS_PALETTE.realized.fillAbove,
            below: STATUS_PALETTE.realized.fillBelow,
          },
        },
        {
          label: "Proyeksi Kas",
          data: plannedScaled,
          tension: 0.25,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 0,
          pointHoverRadius: 4,
          borderColor: STATUS_PALETTE.planned.line,
          fill: {
            target: { value: zeroScaled },
            above: STATUS_PALETTE.planned.fillAbove,
            below: STATUS_PALETTE.planned.fillBelow,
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
      plugins: [dividerPlugin, divergenceMarkerPlugin],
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

  const overdueCount = overduePlans.length;
  // Not overdue: rows marked as done early, and rows at/after today. The alert
  // describes work whose date has passed while its stage is still "rencana".
  const overdueTotal = overduePlans.reduce((sum, p) => sum + p.amount, 0);
  const overdueOldest = overduePlans[0];
  // Same local-calendar "today" the overdue filter used, so the day count in
  // the alert cannot disagree with the list that triggered it.
  const todayIso = toLocalIsoDate();

  return (
    <section className="card bg-base-100 w-full min-w-0">
      <div className="card-body p-3.5 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="card-title text-sm sm:text-base">
            Ringkasan Portofolio
          </h2>
          <span className="badge badge-ghost badge-xs sm:badge-sm">
            {totals.total} proyek
          </span>
        </div>

        {/* Overdue alert. Only rendered when there is a planned row whose date
            is earlier than today: a plan left unrealized past its date is the
            one state here that needs a decision. */}
        {overdueCount > 0 && overdueOldest && (
          <div role="alert" className="alert alert-warning alert-soft alert-vertical sm:alert-horizontal">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              className="w-5 h-5 shrink-0"
              strokeWidth="1.5"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
              />
            </svg>
            <div className="min-w-0">
              <h3 className="font-semibold text-sm">
                {overdueCount} rencana sudah lewat tanggal
              </h3>
              <p className="text-xs sm:text-sm text-base-content/80 mt-0.5 tabular-nums">
                Total nominal {formatRupiah(overdueTotal)} belum direalisasikan
              </p>
              <p className="text-xs mt-0.5 text-base-content/70 break-words">
                Rencana tertua:{" "}
                <span className="font-medium text-base-content">{overdueOldest.title}</span>
                {" · "}
                {overdueOldest.projectName}
                {" · "}
                {formatOverdueDate(overdueOldest.date, todayIso)}
              </p>
            </div>
          </div>
        )}

        {/*
          Flat KPI blocks, not nested cards. The outer card is the single
          surface: the previous markup put three bordered, filled `.stat`
          panels inside it, so every figure sat in a box inside a box.
          Dividers carry the grouping instead — the border belongs to the
          group, not to each figure. The value text is deliberately larger than
          the label so the number is what the eye lands on first.
        */}
        <div className="grid grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0 pr-3">
            <div className="text-[10px] sm:text-xs text-base-content/70 leading-tight">
              Total Kas Saat Ini
            </div>
            <div
              className={`text-lg sm:text-2xl font-extrabold tabular-nums break-words leading-tight ${
                totals.current < 0 ? "text-rose-600" : "text-emerald-600"
              }`}
            >
              {formatCompactRupiah(totals.current, true)}
            </div>
          </div>

          <div className="min-w-0 px-3 border-l border-base-content/10">
            <div className="text-[10px] sm:text-xs text-base-content/70 leading-tight">
              Total Proyeksi Akhir
            </div>
            <div
              className={`text-lg sm:text-2xl font-extrabold tabular-nums break-words leading-tight ${
                totals.projected < 0 ? "text-rose-600" : "text-fuchsia-700"
              }`}
            >
              {formatCompactRupiah(totals.projected, true)}
            </div>
          </div>

          <div className="min-w-0 col-span-2 pt-3 mt-3 border-t border-base-content/10 lg:col-span-1 lg:px-3 lg:pt-0 lg:mt-0 lg:border-t-0 lg:border-l">
            <div className="text-[10px] sm:text-xs text-base-content/70 leading-tight">
              Arus Realisasi Bersih
            </div>
            <div
              className={`text-lg sm:text-2xl font-extrabold tabular-nums break-words leading-tight ${
                totals.netRealizedFlow < 0
                  ? "text-rose-600"
                  : "text-emerald-600"
              }`}
            >
              {formatCompactRupiah(totals.netRealizedFlow, true)}
            </div>
          </div>
        </div>

        {/*
          1. The old "coverage strip" is gone. It was a permanent nag: every
             load scrolled past "N trx rencana belum direalisasi" whether or not
             anything needed attention, and a count of planned rows is not a
             problem by itself — a plan for next month is simply a plan.
          2. The alert above only fires for a planned row dated BEFORE today.
             That is the state worth interrupting for: the date has passed and
             the money still is not in the realized curve.
        */}

        {/* Chart: sits directly on the card surface, no inner panel. */}
        <div className="pt-1">
          <h3 className="text-xs sm:text-sm font-semibold mb-1.5">
            Arus Kas Portofolio Berjalan
          </h3>
          {hasData ? (
            <div className="relative h-[34svh] min-h-[220px] max-h-[360px] w-full">
              <canvas ref={canvasRef} className="absolute inset-0" />
            </div>
          ) : (
            <div className="h-[34svh] min-h-[220px] max-h-[360px] w-full flex items-center justify-center rounded-box border border-dashed border-base-content/20 text-sm text-base-content/70">
              Belum ada data proyek — tambahkan proyek untuk mengisi grafik
              portofolio.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
