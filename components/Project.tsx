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
  DEFAULT_TERMIN_THRESHOLD_IDR,
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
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

export interface ProjectProps {
  name: string;
  title?: string;
  description?: string;
  realizedSeries?: BalancePoint[];
  plannedSeries?: BalancePoint[];
  terminTargetIdr?: number;
  transactions?: TransactionItem[];
  isLoading?: boolean; // <-- Added for buffering
}

export default function Project({
  name,
  title,
  description,
  realizedSeries = [],
  plannedSeries = [],
  terminTargetIdr = DEFAULT_TERMIN_THRESHOLD_IDR,
  transactions = [],
  isLoading = false,
}: ProjectProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartInstanceRef = useRef<
    Chart<"line", (number | null)[], string> | null
  >(null);

  const projectName = name ?? title ?? "Projek";
  const hasDescription =
    typeof description === "string" && description.trim().length > 0;

  const currentBalance = useMemo(() => {
    return realizedSeries[realizedSeries.length - 1]?.balance ?? 0;
  }, [realizedSeries]);

  const projectedEndBalance = useMemo(() => {
    const lastPlanned = plannedSeries[plannedSeries.length - 1]?.balance;
    return typeof lastPlanned === "number" ? lastPlanned : currentBalance;
  }, [plannedSeries, currentBalance]);

  // ---- Termin / reimbursement progress ----
  const realizedSpend = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      if (tx.status !== "realized") return sum;
      if (tx.kind !== "outflow") return sum;
      return sum + tx.amount;
    }, 0);
  }, [transactions]);

  const target = Math.max(0, terminTargetIdr);
  const rawProgress = target > 0 ? realizedSpend / target : 1;
  const progressRatio = Math.max(0, Math.min(1, rawProgress));
  const progressPercent = Math.round(progressRatio * 100);
  const remainingToTermin = Math.max(0, target - realizedSpend);
  const readyForReimbursement = target > 0 && realizedSpend >= target;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || isLoading) return;

    const series = buildChartSeries(realizedSeries, plannedSeries, 0);
    const labels = series.labels;

    const realizedScaled: (number | null)[] = series.realized.map((v) =>
      v === null ? null : toSoftCurve(v)
    );
    const plannedScaled: (number | null)[] = series.projected.map((v) =>
      v === null ? null : toSoftCurve(v)
    );

    const zeroScaled = toSoftCurve(0);

    const todayMarkerPlugin = createTodayMarkerPlugin({
      todayIndex: series.todayIndex,
      id: "cardTodayMarker",
    });

    const divergenceMarkerPlugin = createDivergenceMarkerPlugin({
      index: series.divergenceIndex,
      id: "cardDivergenceMarker",
    });

    const data: ChartData<"line", (number | null)[], string> = {
      labels,
      datasets: [
        {
          label: "Kas Saat Ini",
          data: realizedScaled,
          tension: 0.25,
          borderWidth: 1.85,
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
          borderWidth: 1.85,
          borderDash: [4, 3],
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
      animation: { duration: 250 },
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => {
              const scaledVal = context.parsed.y;
              if (scaledVal === null || scaledVal === undefined) return "";
              const balance = fromSoftCurve(scaledVal);
              return `${context.dataset.label}: ${formatRupiah(balance, true)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 8,
            font: { size: 11 },
          },
        },
        y: {
          suggestedMin: -toSoftCurve(18_000_000),
          suggestedMax: toSoftCurve(85_000_000),
          border: { display: false },
          grid: {
            color: (ctx) =>
              Math.abs(Number(ctx.tick?.value ?? 0)) < 1e-6
                ? "rgba(148, 163, 184, 0.55)"
                : "rgba(148, 163, 184, 0.1)",
          },
          ticks: {
            maxTicksLimit: 7,
            font: { size: 11 },
            callback: (tickValue) => {
              const scaled = Number(tickValue);
              if (Math.abs(scaled) < 1e-6) return "Rp0";
              const realVal = fromSoftCurve(scaled);
              return formatCompactRupiah(realVal, true);
            },
          },
        },
      },
    };

    if (chartInstanceRef.current) chartInstanceRef.current.destroy();

    chartInstanceRef.current = new Chart(canvas, {
      type: "line",
      data,
      options,
      plugins: [todayMarkerPlugin, divergenceMarkerPlugin],
    });

    return () => {
      if (chartInstanceRef.current) {
        chartInstanceRef.current.destroy();
        chartInstanceRef.current = null;
      }
    };
  }, [realizedSeries, plannedSeries, isLoading]);

  const hasData = transactions.length > 0;

  // Render Skeleton if loading
  if (isLoading) {
    return (
      <div className="card w-full flex flex-col md:flex-row md:items-stretch animate-pulse">
        <div className="card-body flex-2 min-w-0 justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="h-6 bg-base-300 rounded w-3/4"></div>
            <div className="h-4 bg-base-300 rounded w-1/2"></div>
          </div>
          <div className="space-y-2 pt-1">
            <div className="h-16 bg-base-300 rounded-box"></div>
            <div className="grid grid-cols-2 gap-2">
              <div className="h-12 bg-base-300 rounded-box"></div>
              <div className="h-12 bg-base-300 rounded-box"></div>
            </div>
          </div>
        </div>
        <div className="flex-2 p-4 h-56 md:h-auto min-h-[14rem] w-full md:w-auto md:min-w-[300px] flex items-center justify-center">
          <span className="loading loading-spinner text-primary"></span>
        </div>
      </div>
    );
  }

  return (
    <div className="card w-full flex flex-col md:flex-row md:items-stretch">
      <div className="card-body flex-2 min-w-0 justify-between gap-4">
        <div className="space-y-1 min-w-0">
          {/*
            The edit/delete buttons are absolutely positioned over the card's
            top-right corner. Once the card stacks (below md) that corner is
            shared with this status badge, so reserve the same gutter here or
            the buttons cover the badge. Two 40px circles + 8px gap + the 16px
            offset = 104px from the card edge, minus the 24px card padding that
            the content already sits inside -> 80px to merely touch, 96px
            (pr-24) for a comfortable gap. Cleared at md, where the card goes
            side-by-side and the body no longer reaches that corner.
          */}
          <div className="flex items-start justify-between gap-2 pr-24 md:pr-0">
            <h2 className="card-title text-base font-semibold tracking-tight break-words line-clamp-2 flex-1 min-w-0">
              {projectName}
            </h2>
            <span
              className={`badge badge-sm shrink-0 mt-0.5 ${readyForReimbursement
                  ? "badge-success badge-soft"
                  : "badge-ghost opacity-75"
                }`}
            >
              {readyForReimbursement ? "Siap reimbursement" : "Pengeluaran"}
            </span>
          </div>
          {hasDescription && (
            <p className="text-xs opacity-70 leading-relaxed break-words line-clamp-3">
              {description}
            </p>
          )}
        </div>

        {/*
          One flat block with a hairline divider instead of two filled sub-cards.
          These sat inside the project card, so each figure was a box in a box;
          a single divider carries the same grouping without the extra edges.
        */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] uppercase tracking-wider text-base-content/60">
              Progres Termin
            </div>
            <div
              className={`text-[10px] font-semibold tabular-nums ${
                readyForReimbursement ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {progressPercent}%
            </div>
          </div>

          <progress
            className={`progress w-full h-2 ${
              readyForReimbursement ? "progress-success" : "progress-warning"
            }`}
            value={progressRatio * 100}
            max={100}
          />

          <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
            <span className="text-base-content/70">
              Terpakai {formatCompactRupiah(realizedSpend)}
            </span>
            {readyForReimbursement ? (
              <span className="text-emerald-700 font-semibold">
                Reimbursement terbuka
              </span>
            ) : (
              <span className="text-amber-700 font-semibold">
                {formatCompactRupiah(remainingToTermin)} menuju termin
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 border-t border-base-content/10">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-base-content/60">
                Kas Saat Ini
              </div>
              <div className="text-lg font-bold tabular-nums mt-0.5 text-emerald-700 break-words">
                {formatCompactRupiah(currentBalance, true)}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-base-content/60">
                Proyeksi Akhir
              </div>
              <div
                className={`text-lg font-bold tabular-nums mt-0.5 break-words ${
                  projectedEndBalance < 0 ? "text-rose-700" : "text-fuchsia-700"
                }`}
              >
                {formatCompactRupiah(projectedEndBalance, true)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Canvas sits in an absolutely-positioned box so Chart.js cannot feed its own height back to the card. */}
      <div className="flex-2 p-4 h-56 md:h-auto min-h-[14rem] w-full md:w-auto md:min-w-[300px] flex items-center justify-center relative">
        {hasData ? (
          <div className="absolute inset-4">
            <canvas ref={canvasRef} />
          </div>
        ) : (
          <div className="text-center space-y-2 text-base-content/60">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8 mx-auto">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
            </svg>
            <p className="text-xs font-medium">Belum ada transaksi</p>
          </div>
        )}
      </div>
    </div>
  );
}
