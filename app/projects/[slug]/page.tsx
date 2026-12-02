"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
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
  buildSeriesFromTransactions,
  calculateRunningBalancesById,
  clearProjectSessionData,
  DEFAULT_TERMIN_THRESHOLD_IDR,
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
  generateDummyTransactions,
  loadProjectSessionData,
  saveProjectSessionData,
  toSoftCurve,
  type TransactionItem,
  type TransactionStatus,
} from "@/lib/projectCashflow";
import {
  TransactionForm,
  type TransactionDraft,
} from "@/components/project-detail/TransactionForm";
import { TransactionLedger } from "@/components/project-detail/TransactionLedger";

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

const SMALL_WORDS = new Set([
  "ke",
  "di",
  "dari",
  "dan",
  "atau",
  "yang",
  "untuk",
  "pada",
  "to",
  "of",
  "in",
  "on",
  "and",
  "or",
  "the",
  "a",
  "an",
]);

function formatProjectTitle(rawSlug: string, queryName?: string | null): string {
  const source = queryName?.trim() || decodeURIComponent(rawSlug).replace(/-/g, " ");
  const words = source.split(/\s+/).filter(Boolean);

  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && SMALL_WORDS.has(lower)) {
        return lower;
      }
      if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
        return word;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function ProjectDetailContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const rawSlug = params?.slug ?? "default-project";

  const projectTitle = formatProjectTitle(rawSlug, searchParams.get("name"));

  const seededInitial = useMemo(
    () => generateDummyTransactions(projectTitle),
    [projectTitle]
  );

  const [startingBalance, setStartingBalance] = useState<number>(
    seededInitial.startingBalance
  );
  const [transactions, setTransactions] = useState<TransactionItem[]>(
    seededInitial.transactions
  );
  const [terminThreshold, setTerminThreshold] = useState<number>(
    DEFAULT_TERMIN_THRESHOLD_IDR
  );
  const [isDirty, setIsDirty] = useState<boolean>(false);

  useEffect(() => {
    const loaded = loadProjectSessionData(rawSlug, {
      startingBalance: seededInitial.startingBalance,
      transactions: seededInitial.transactions,
      terminThreshold: DEFAULT_TERMIN_THRESHOLD_IDR,
    });
    setStartingBalance(loaded.startingBalance);
    setTransactions(loaded.transactions);
    setTerminThreshold(loaded.terminThreshold ?? DEFAULT_TERMIN_THRESHOLD_IDR);
    setIsDirty(false);
  }, [rawSlug, seededInitial]);

  useEffect(() => {
    if (!isDirty) return;
    saveProjectSessionData(rawSlug, {
      startingBalance,
      transactions,
      terminThreshold,
    });
  }, [rawSlug, startingBalance, transactions, terminThreshold, isDirty]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | TransactionStatus>(
    "all"
  );

  const editingTx = useMemo(
    () => transactions.find((t) => t.id === editingId) ?? null,
    [transactions, editingId]
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<"line", (number | null)[], string> | null>(
    null
  );

  const { realizedSeries, plannedSeries } = useMemo(
    () => buildSeriesFromTransactions(startingBalance, transactions),
    [startingBalance, transactions]
  );

  const currentCash =
    realizedSeries[realizedSeries.length - 1]?.balance ?? startingBalance;
  const projectedCash =
    plannedSeries[plannedSeries.length - 1]?.balance ?? currentCash;

  const belowTerminWarning = currentCash < terminThreshold;

  const filteredTransactions = useMemo(() => {
    const sorted = [...transactions].sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    if (statusFilter === "all") return sorted;
    return sorted.filter((t) => t.status === statusFilter);
  }, [transactions, statusFilter]);

  const runningById = useMemo(
    () => calculateRunningBalancesById(startingBalance, transactions),
    [startingBalance, transactions]
  );

  const handleResetSessionData = () => {
    clearProjectSessionData(rawSlug);
    setStartingBalance(seededInitial.startingBalance);
    setTransactions(seededInitial.transactions);
    setTerminThreshold(DEFAULT_TERMIN_THRESHOLD_IDR);
    setIsDirty(false);
    setEditingId(null);
  };

  const handleSubmit = (draft: TransactionDraft) => {
    if (editingId) {
      setTransactions((prev) =>
        prev.map((item) =>
          item.id === editingId ? { ...item, ...draft } : item
        )
      );
    } else {
      const created: TransactionItem = {
        id: `tx-${crypto.randomUUID()}`,
        ...draft,
      };
      setTransactions((prev) => [...prev, created]);
    }
    setIsDirty(true);
    setEditingId(null);
  };

  const handleEdit = (tx: TransactionItem) => {
    setEditingId(tx.id);
  };

  const handleDelete = (id: string) => {
    setTransactions((prev) => prev.filter((item) => item.id !== id));
    setIsDirty(true);
    if (editingId === id) setEditingId(null);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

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
    const terminScaled = toSoftCurve(terminThreshold);

    const bandPlugin: Plugin<"line"> = {
      id: "detailTerminBand",
      beforeDatasetsDraw(chart) {
        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.x || !scales.y) return;

        ctx.save();

        const yTermin = scales.y.getPixelForValue(terminScaled);
        const clampedY = Math.max(
          chartArea.top,
          Math.min(chartArea.bottom, yTermin)
        );

        if (chartArea.bottom > clampedY) {
          ctx.fillStyle = "rgba(245, 158, 11, 0.12)";
          ctx.fillRect(
            chartArea.left,
            clampedY,
            chartArea.right - chartArea.left,
            chartArea.bottom - clampedY
          );

          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1;
          ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
          ctx.moveTo(chartArea.left, clampedY);
          ctx.lineTo(chartArea.right, clampedY);
          ctx.stroke();
        }

        if (splitIndex > 0 && splitIndex < labels.length) {
          const prevX = scales.x.getPixelForValue(splitIndex - 1);
          const nextX = scales.x.getPixelForValue(splitIndex);
          const dividerX = (prevX + nextX) / 2;

          ctx.beginPath();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
          ctx.moveTo(dividerX, chartArea.top);
          ctx.lineTo(dividerX, chartArea.bottom);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.font = "11px system-ui, -apple-system, sans-serif";
          ctx.fillStyle = "rgba(148, 163, 184, 0.8)";
          ctx.textAlign = "right";
          ctx.fillText("REALIZED", dividerX - 8, chartArea.top + 14);
          ctx.textAlign = "left";
          ctx.fillText("PLANNED", dividerX + 8, chartArea.top + 14);
        }

        ctx.restore();
      },
    };

    const data: ChartData<"line", (number | null)[], string> = {
      labels,
      datasets: [
        {
          label: "Realized Cash",
          data: realizedScaled,
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 2,
          pointHoverRadius: 5,
          borderColor: "rgb(16, 185, 129)",
          fill: {
            target: { value: zeroScaled },
            above: "rgba(16, 185, 129, 0.1)",
            below: "rgba(244, 63, 94, 0.14)",
          },
        },
        {
          label: "Planned Cash",
          data: plannedScaled,
          tension: 0.25,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 2,
          pointHoverRadius: 5,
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
              const tag = real < terminThreshold ? " • Termin warning" : "";
              return `${ctx.dataset.label}: ${formatRupiah(real, true)}${tag}`;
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
          suggestedMin: -toSoftCurve(15_000_000),
          suggestedMax: toSoftCurve(90_000_000),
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
      plugins: [bandPlugin],
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [realizedSeries, plannedSeries, terminThreshold]);

  return (
    <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6 overflow-x-clip">
      {/* Header & Summary Stats */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/" className="btn btn-ghost btn-xs px-1.5">
              ← Projects
            </Link>
            <span className="badge badge-ghost badge-xs">Session Draft</span>
            {belowTerminWarning && (
              <span className="badge badge-warning badge-soft badge-xs">
                Termin Warning
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words">
            {projectTitle}
          </h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
          <button
            type="button"
            className="btn btn-outline btn-xs sm:btn-sm self-start sm:self-auto shrink-0"
            onClick={handleResetSessionData}
          >
            Reset Session Data
          </button>

          {/* Termin threshold editor */}
          <label className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] sm:text-xs opacity-70 whitespace-nowrap">
              Termin threshold
            </span>
            <div className="join">
              <span className="btn btn-xs sm:btn-sm join-item no-animation cursor-default pointer-events-none px-2">
                Rp
              </span>
              <input
                type="text"
                inputMode="numeric"
                className="input input-bordered input-xs sm:input-sm join-item w-28 sm:w-32 tabular-nums"
                value={terminThreshold.toLocaleString("id-ID")}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^0-9]/g, "");
                  setTerminThreshold(digits ? Number(digits) : 0);
                  setIsDirty(true);
                }}
                aria-label="Termin threshold in IDR"
              />
            </div>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 w-full">
            <div className="stat bg-base-200 rounded-box px-3.5 py-2 sm:px-4 sm:py-2.5 border border-base-content/10 min-w-0">
              <div className="stat-title text-[11px] sm:text-xs truncate">
                Current Cash
              </div>
              <div
                className={`stat-value text-base sm:text-lg tabular-nums truncate ${belowTerminWarning ? "text-amber-400" : "text-emerald-400"
                  }`}
              >
                {formatCompactRupiah(currentCash, true)}
              </div>
            </div>

            <div className="stat bg-base-200 rounded-box px-3.5 py-2 sm:px-4 sm:py-2.5 border border-base-content/10 min-w-0">
              <div className="stat-title text-[11px] sm:text-xs truncate">
                Projected End
              </div>
              <div
                className={`stat-value text-base sm:text-lg tabular-nums truncate ${projectedCash < 0 ? "text-rose-400" : "text-indigo-400"
                  }`}
              >
                {formatCompactRupiah(projectedCash, true)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Large Cashflow Chart */}
      <div className="card card-border bg-base-200/80">
        <div className="card-body p-3.5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <h2 className="card-title text-sm sm:text-base">
              Running Cashflow Timeline
            </h2>
            <span className="badge badge-warning badge-soft badge-xs sm:badge-sm self-start sm:self-auto">
              Termin warning &lt; {formatCompactRupiah(terminThreshold, true)}
            </span>
          </div>
          <div className="h-[42svh] min-h-[240px] max-h-[420px] sm:h-[46dvh] w-full">
            <canvas ref={canvasRef} />
          </div>
        </div>
      </div>

      {/* CRUD Form & Responsive Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <div className="lg:col-span-4 min-w-0 sticky top-4 z-10 self-start">
          <TransactionForm
            editingTx={editingTx}
            onSubmit={handleSubmit}
            onCancelEdit={() => setEditingId(null)}
          />
        </div>
        <TransactionLedger
          transactions={filteredTransactions}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          runningById={runningById}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      </div>
    </div>
  );
}

export default function ProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6">
          <div className="skeleton h-[42svh] min-h-[240px] w-full rounded-box" />
        </div>
      }
    >
      <ProjectDetailContent />
    </Suspense>
  );
}