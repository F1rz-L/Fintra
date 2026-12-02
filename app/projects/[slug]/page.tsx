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
  const source =
    queryName?.trim() || decodeURIComponent(rawSlug).replace(/-/g, " ");
  const words = source.split(/\s+/).filter(Boolean);

  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && SMALL_WORDS.has(lower)) {
        return lower;
      }
      if (
        word.length <= 4 &&
        word === word.toUpperCase() &&
        /[A-Z]/.test(word)
      ) {
        return word;
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function RadialProgress({
  ratio,
  size = 140,
  stroke = 12,
  ready = false,
}: {
  ratio: number;
  size?: number;
  stroke?: number;
  ready?: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * clamped;
  const gap = circumference - dash;
  const percent = Math.round(clamped * 100);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-base-content/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${gap}`}
          className={ready ? "text-emerald-400" : "text-amber-400"}
          style={{ transition: "stroke-dasharray 300ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`text-xl font-bold tabular-nums ${ready ? "text-emerald-400" : "text-amber-400"
            }`}
        >
          {percent}%
        </span>
        <span className="text-[10px] uppercase tracking-wider opacity-60">
          to termin
        </span>
      </div>
    </div>
  );
}

function ProjectDetailContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const rawSlug = params?.slug ?? "default-project";
  const [isMobileFormOpen, setIsMobileFormOpen] = useState(false);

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

  const terminTarget = terminThreshold;
  const realizedSpend = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      if (tx.status !== "realized") return sum;
      if (tx.kind !== "outflow") return sum;
      return sum + tx.amount;
    }, 0);
  }, [transactions]);

  const terminRatio = terminTarget > 0 ? realizedSpend / terminTarget : 1;
  const remainingToTermin = Math.max(0, terminTarget - realizedSpend);
  const readyForReimbursement =
    terminTarget > 0 && realizedSpend >= terminTarget;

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

    const stageDividerPlugin: Plugin<"line"> = {
      id: "detailStageDivider",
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
      plugins: [stageDividerPlugin],
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [realizedSeries, plannedSeries]);

  return (
    <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      {/* Header & Summary Stats */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/" className="btn btn-ghost btn-xs px-1.5">
              ← Projects
            </Link>
            <span className="badge badge-ghost badge-xs">Session Draft</span>
            <span
              className={`badge badge-xs ${readyForReimbursement
                  ? "badge-success badge-soft"
                  : "badge-ghost opacity-75"
                }`}
            >
              {readyForReimbursement ? "Ready for reimbursement" : "Spending"}
            </span>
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 w-full">
            <div className="stat bg-base-200 rounded-box px-3.5 py-2 sm:px-4 sm:py-2.5 border border-base-content/10 min-w-0">
              <div className="stat-title text-[11px] sm:text-xs truncate">
                Current Cash
              </div>
              <div
                className={`stat-value text-base sm:text-lg tabular-nums truncate ${currentCash < 0 ? "text-rose-400" : "text-emerald-400"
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
          </div>
          <div className="h-[42svh] min-h-[240px] max-h-[420px] sm:h-[46dvh] w-full">
            <canvas ref={canvasRef} />
          </div>
        </div>
      </div>

      {/* CRUD Form & Responsive Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start pb-24 lg:pb-0">
        <div className="lg:col-span-4 min-w-0 space-y-4 sm:space-y-6">
          {/* Termin radial progress card — NOT sticky */}
          <div className="card card-border bg-base-200/80">
            <div className="card-body p-4 sm:p-5 flex flex-col items-center justify-center gap-3 text-center">
              <h2 className="card-title text-sm sm:text-base">
                Termin Progress
              </h2>

              <RadialProgress
                ratio={terminRatio}
                ready={readyForReimbursement}
                size={150}
                stroke={14}
              />

              <div className="w-full space-y-1">
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="opacity-70">Spent</span>
                  <span className="font-semibold">
                    {formatRupiah(realizedSpend, true)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="opacity-70">Termin target</span>
                  <span className="font-semibold">
                    {formatRupiah(terminTarget, true)}
                  </span>
                </div>
                <div className="divider my-1" />
                <div
                  className={`text-xs font-semibold ${readyForReimbursement
                      ? "text-emerald-400"
                      : "text-amber-400"
                    }`}
                >
                  {readyForReimbursement
                    ? "Reimbursement unlocked"
                    : `${formatCompactRupiah(remainingToTermin)} until termin`}
                </div>

                {/* Editable termin threshold */}
                <label className="form-control w-full pt-2">
                  <span className="label-text text-[11px] opacity-70 mb-1 text-left">
                    Termin threshold
                  </span>
                  <div className="join w-full">
                    <span className="btn btn-xs join-item no-animation cursor-default pointer-events-none px-2">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="input input-bordered input-xs join-item w-full tabular-nums"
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
              </div>
            </div>
          </div>

          {/* Desktop Form Wrapper — Sticky */}
          <div className="hidden lg:block lg:sticky lg:top-4 self-start">
            <TransactionForm
              editingTx={editingTx}
              onSubmit={handleSubmit}
              onCancelEdit={() => setEditingId(null)}
            />
          </div>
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

            {/* Mobile Bottom Dock Form */}
      <div className="lg:hidden fixed left-0 right-0 bottom-0 z-[100] flex flex-col justify-end pointer-events-none pb-4 px-4 sm:px-6">
        <div
          className={`pointer-events-auto w-full max-w-7xl mx-auto bg-base-200/95 backdrop-blur-md rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.3)] border border-base-content/10 overflow-hidden transition-all duration-300 ease-in-out
            ${
              isMobileFormOpen
                ? "max-h-[85dvh]"
                : "max-h-[3.75rem]"
            }`}
        >
          {/* Top Bar */}
          <div className="h-[3.75rem] flex items-center justify-between px-4 bg-base-200">
            <span className="text-sm font-semibold truncate pr-2">
              {editingTx ? "Edit Transaction" : "New Transaction"}
            </span>
            
            <div className="flex items-center gap-2 shrink-0">
              {editingTx && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost text-error"
                  onClick={() => {
                    setEditingId(null);
                    setIsMobileFormOpen(false);
                  }}
                >
                  Cancel
                </button>
              )}
              
              <button
                type="button"
                onClick={() => setIsMobileFormOpen((prev) => !prev)}
                className="w-8 h-8 rounded-full bg-base-300 flex items-center justify-center transition-colors hover:bg-base-300/80"
                aria-label="Toggle form"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`w-4 h-4 transition-transform duration-300 ${
                    isMobileFormOpen ? "rotate-180" : ""
                  }`}
                >
                  <path d="M18 15l-6-6-6 6" />
                </svg>
              </button>
            </div>
          </div>

          {/* The Form itself */}
          <div
            className={`grid transition-all duration-300 ease-in-out ${
              isMobileFormOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="overflow-hidden">
              <div className="max-h-[calc(85dvh-3.75rem)] overflow-y-auto">
                <style>{`
                  .mobile-form-wrapper .form-header { display: none; }
                `}</style>
                <div className="mobile-form-wrapper">
                  <TransactionForm
                    editingTx={editingTx}
                    onSubmit={(draft) => {
                      handleSubmit(draft);
                      setIsMobileFormOpen(false);
                    }}
                    onCancelEdit={() => {
                      setEditingId(null);
                      setIsMobileFormOpen(false);
                    }}
                    className="border-none shadow-none rounded-none bg-transparent pb-safe"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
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