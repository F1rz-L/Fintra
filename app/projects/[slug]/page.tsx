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
  DEFAULT_TERMIN_THRESHOLD_IDR,
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
  toSoftCurve,
  type TransactionItem,
  type TransactionStatus,
} from "@/lib/projectCashflow";
import {
  TransactionForm,
  type TransactionDraft,
} from "@/components/project-detail/TransactionForm";
import { TransactionLedger } from "@/components/project-detail/TransactionLedger";
import { ExtractionModal } from "@/components/project-detail/ExtractionModal";
import { apiRequest } from "@/lib/api";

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
  "ke", "di", "dari", "dan", "atau", "yang", "untuk", "pada",
  "to", "of", "in", "on", "and", "or", "the", "a", "an",
]);

function formatProjectTitle(rawSlug: string, queryName?: string | null): string {
  const source =
    queryName?.trim() || decodeURIComponent(rawSlug).replace(/-/g, " ");
  const words = source.split(/\s+/).filter(Boolean);

  return words
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && SMALL_WORDS.has(lower)) return lower;
      if (word.length <= 4 && word === word.toUpperCase() && /[A-Z]/.test(word)) return word;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function RadialProgress({
  ratio, size = 140, stroke = 12, ready = false,
}: {
  ratio: number; size?: number; stroke?: number; ready?: boolean;
}) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * clamped;
  const gap = circumference - dash;
  const percent = Math.round(clamped * 100);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-base-content/10" />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none"
          stroke="currentColor" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${dash} ${gap}`}
          className={ready ? "text-emerald-400" : "text-amber-400"}
          style={{ transition: "stroke-dasharray 300ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-xl font-bold tabular-nums ${ready ? "text-emerald-400" : "text-amber-400"}`}>
          {percent}%
        </span>
        <span className="text-[10px] uppercase tracking-wider opacity-60">to termin</span>
      </div>
    </div>
  );
}

function ProjectDetailContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const projectId = params?.slug ?? "";

  const [extractedLines, setExtractedLines] = useState<{ description: string; amount: number; date?: string }[]>([]);
  const [isMobileFormOpen, setIsMobileFormOpen] = useState(false);
  const [isTerminExpanded, setIsTerminExpanded] = useState(false);
  const projectTitle = formatProjectTitle(projectId, searchParams.get("name"));

  const startingBalance = 0;
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [terminThreshold, setTerminThreshold] = useState<number>(DEFAULT_TERMIN_THRESHOLD_IDR);
  const [isLoading, setIsLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | TransactionStatus>("all");

  const [extractionModal, setExtractionModal] = useState<{ isOpen: boolean; mode: "budget" | "expense" }>({
    isOpen: false,
    mode: "budget",
  });

  const editingTx = useMemo(() => transactions.find((t) => t.id === editingId) ?? null, [transactions, editingId]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<"line", (number | null)[], string> | null>(null);

  const fetchTransactions = async () => {
    try {
      setIsLoading(true);
      const res = await apiRequest<{ items: any[] }>(`/projects/${projectId}/transactions?page=1&limit=100`);

      const mapped: TransactionItem[] = (res.items || []).map((t) => ({
        id: t.transaction_id,
        date: t.transaction_date,
        title: t.description || "No description",
        amount: t.amount,
        kind: t.direction === "in" ? "inflow" : "outflow",
        status: t.stage === "realized" ? "realized" : "planned",
        isTermin: !!t.termin_id,
        attachment: t.has_file ? { name: "Attachment", size: 0, type: "", url: "" } : undefined
      }));

      setTransactions(mapped);
    } catch (e) {
      console.error("Failed to load transactions", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [projectId]);

  const { realizedSeries, plannedSeries } = useMemo(
    () => buildSeriesFromTransactions(startingBalance, transactions),
    [startingBalance, transactions]
  );

  const currentCash = realizedSeries[realizedSeries.length - 1]?.balance ?? startingBalance;
  const projectedCash = plannedSeries[plannedSeries.length - 1]?.balance ?? currentCash;

  const realizedSpend = useMemo(() => {
    return transactions.reduce((sum, tx) => {
      if (tx.status !== "realized") return sum;
      if (tx.kind !== "outflow") return sum;
      return sum + tx.amount;
    }, 0);
  }, [transactions]);

  const terminTarget = terminThreshold;
  const terminRatio = terminTarget > 0 ? realizedSpend / terminTarget : 1;
  const remainingToTermin = Math.max(0, terminTarget - realizedSpend);
  const readyForReimbursement = terminTarget > 0 && realizedSpend >= terminTarget;

  const filteredTransactions = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    if (statusFilter === "all") return sorted;
    return sorted.filter((t) => t.status === statusFilter);
  }, [transactions, statusFilter]);

  const runningById = useMemo(() => {
    let running = startingBalance;
    const map = new Map<string, number>();
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    for (const tx of sorted) {
      running += tx.kind === "inflow" ? tx.amount : -tx.amount;
      map.set(tx.id, running);
    }
    return map;
  }, [startingBalance, transactions]);

  const handleSubmit = async (drafts: TransactionDraft[]) => {
    try {
      if (editingId) {
        const draft = drafts[0];
        if (!draft) return;

        await apiRequest(`/transaction/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            direction: draft.kind === "inflow" ? "in" : "out",
            amount: draft.amount,
            date: draft.date, // <-- Changed from transaction_date
            stage: draft.status,
            description: draft.title || null,
          })
        });
        // ... file upload logic ...
        setEditingId(null);
      } else {
        for (const draft of drafts) {
          const payload = {
            project_id: Number(projectId),
            direction: draft.kind === "inflow" ? "in" : "out",
            amount: draft.amount,
            date: draft.date, // <-- Changed from transaction_date
            stage: draft.status,
            description: draft.title || null,
          };

          console.log("Sending payload:", payload); // Keep this to verify!

          const res = await apiRequest<any>("/transaction", {
            method: "POST",
            body: JSON.stringify(payload),
          });

          if (draft.file && res.transaction_id) {
            const formData = new FormData();
            formData.append("file", draft.file);
            const token = localStorage.getItem("dyva_token");
            await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api/v1"}/transaction/${res.transaction_id}/file`, {
              method: "PUT",
              headers: { Authorization: `Bearer ${token}` },
              body: formData,
            });
          }
        }
      }
      await fetchTransactions();
      setIsMobileFormOpen(false);
    } catch (error: any) {
      console.error("Transaction save error details:", error);
      alert("Failed to save transaction. Check console.");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this transaction?")) return;
    try {
      await apiRequest(`/transaction/${id}`, { method: "DELETE" });
      await fetchTransactions();
      if (editingId === id) setEditingId(null);
    } catch (error) {
      alert("Failed to delete transaction.");
      console.error(error);
    }
  };

  const handleExportCSV = () => {
    const headers = ["Date", "Description", "Type", "Stage", "Amount (IDR)", "Is Termin"];
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    const csvRows = sorted.map((tx) => {
      const amount = tx.kind === "inflow" ? tx.amount : -tx.amount;
      const isTermin = tx.isTermin ? "Yes" : "No";
      return `"${tx.date}","${tx.title.replace(/"/g, '""')}","${tx.kind}","${tx.status}",${amount},"${isTermin}"`;
    });
    const csvContent = [headers.join(","), ...csvRows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${projectId}-transactions.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
        legend: { display: true, position: "top", align: "end", labels: { boxWidth: 12, boxHeight: 10, padding: 10, font: { size: 11 } } },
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
        x: { grid: { display: false }, ticks: { maxTicksLimit: 8, maxRotation: 0, autoSkip: true, font: { size: 10 } } },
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
    chartRef.current = new Chart(canvas, { type: "line", data, options, plugins: [stageDividerPlugin] });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [realizedSeries, plannedSeries]);

  return (
    <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/" className="btn btn-ghost btn-xs px-1.5">← Projects</Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words">{projectTitle}</h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" className="btn btn-sm bg-base-100 border border-base-content/10 hover:bg-base-300 shadow-sm" onClick={fetchTransactions}>
              Refresh
            </button>
            <button type="button" className="btn btn-sm bg-base-100 border border-base-content/10 hover:bg-base-300 shadow-sm text-emerald-600" onClick={handleExportCSV}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4 mr-1">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Export
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3 w-full">
            <div className="card bg-base-100 rounded-box px-3.5 py-2 sm:px-4 sm:py-2.5 border border-base-content/10 shadow-sm min-w-0">
              <div className="stat-title text-[11px] sm:text-xs truncate opacity-70 font-medium">Current Cash</div>
              <div className={`stat-value text-base sm:text-lg tabular-nums truncate ${currentCash < 0 ? "text-rose-500" : "text-emerald-500"}`}>
                {formatCompactRupiah(currentCash, true)}
              </div>
            </div>
            <div className="card bg-base-100 rounded-box px-3.5 py-2 sm:px-4 sm:py-2.5 border border-base-content/10 shadow-sm min-w-0">
              <div className="stat-title text-[11px] sm:text-xs truncate opacity-70 font-medium">Projected End</div>
              <div className={`stat-value text-base sm:text-lg tabular-nums truncate ${projectedCash < 0 ? "text-rose-500" : "text-indigo-500"}`}>
                {formatCompactRupiah(projectedCash, true)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="card card-border bg-base-100 shadow-sm">
        <div className="card-body p-3.5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <h2 className="card-title text-sm sm:text-base">Running Cashflow Timeline</h2>
          </div>
          <div className="h-[42svh] min-h-[240px] max-h-[420px] sm:h-[46dvh] w-full">
            {isLoading ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                <span className="loading loading-spinner text-primary"></span>
                <span className="text-sm opacity-50">Loading chart data...</span>
              </div>
            ) : transactions.length === 0 ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-14 h-14 rounded-full bg-base-200 flex items-center justify-center mb-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-7 h-7 opacity-40">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-semibold">No transactions yet</p>
                  <p className="text-xs opacity-60 max-w-[250px] mx-auto mt-1">
                    Add your first transaction using the form below to start tracking your cashflow.
                  </p>
                </div>
              </div>
            ) : (
              <canvas ref={canvasRef} />
            )}
          </div>
        </div>
      </div>

      {/* Form & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start pb-24 lg:pb-0">
        <div className="lg:col-span-4 h-full min-w-0 space-y-4 sm:space-y-6">

          <div className="card card-border bg-base-100 shadow-sm">
            <div className="card-body p-4 sm:p-5 flex flex-col justify-center gap-3">

              {/* Header + Toggle */}
              <div className="flex items-center justify-between w-full">
                <h2 className="card-title text-sm sm:text-base">Termin Progress</h2>
                <button
                  type="button"
                  onClick={() => setIsTerminExpanded((prev) => !prev)}
                  className="btn btn-ghost btn-xs btn-circle text-base-content/50 hover:text-base-content"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`w-4 h-4 transition-transform duration-300 ${isTerminExpanded ? "rotate-180" : ""
                      }`}
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </div>

              {/* Collapsed State (Linear Bar) */}
              {!isTerminExpanded && (
                <div className="space-y-2 mt-1">
                  <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold">
                      {formatCompactRupiah(realizedSpend)}
                    </span>
                    <span className="opacity-60">
                      of {formatCompactRupiah(terminTarget)}
                    </span>
                  </div>
                  <progress
                    className={`progress w-full h-2.5 ${readyForReimbursement ? "progress-success" : "progress-warning"
                      }`}
                    value={terminRatio * 100}
                    max={100}
                  />
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={`font-semibold ${readyForReimbursement ? "text-emerald-500" : "text-amber-500"}`}>
                      {Math.round(terminRatio * 100)}%
                    </span>
                    {readyForReimbursement ? (
                      <span className="text-emerald-500 font-medium">Unlocked</span>
                    ) : (
                      <span className="text-amber-500 font-medium">
                        {formatCompactRupiah(remainingToTermin)} to go
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Expanded State (Radial + Inputs) */}
              {isTerminExpanded && (
                <div className="flex flex-col items-center animate-in fade-in slide-in-from-top-4 duration-200">
                  <div className="py-2">
                    <RadialProgress
                      ratio={terminRatio}
                      ready={readyForReimbursement}
                      size={140}
                      stroke={14}
                    />
                  </div>

                  <div className="w-full space-y-1 mt-2">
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
                      className={`text-xs font-semibold text-center mb-2 ${readyForReimbursement
                        ? "text-emerald-400"
                        : "text-amber-400"
                        }`}
                    >
                      {readyForReimbursement
                        ? "Reimbursement unlocked"
                        : `${formatCompactRupiah(remainingToTermin)} until termin`}
                    </div>

                    <label className="form-control w-full pt-1">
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
                          }}
                          aria-label="Termin threshold in IDR"
                        />
                      </div>
                    </label>
                  </div>
                </div>
              )}

            </div>
          </div>

          <div className="hidden lg:block sticky top-4 self-start">
            <TransactionForm
              editingTx={editingTx}
              extractedLines={extractedLines}
              onSubmit={handleSubmit}
              onCancelEdit={() => setEditingId(null)}
              onOpenExtraction={(mode) => setExtractionModal({ isOpen: true, mode })}
            />
          </div>
        </div>

        <TransactionLedger
          transactions={filteredTransactions}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          runningById={runningById}
          onEdit={(tx) => setEditingId(tx.id)}
          onDelete={handleDelete}
        />
      </div>

      {/* Extraction Modal */}
      <ExtractionModal
        isOpen={extractionModal.isOpen}
        onClose={() => setExtractionModal({ ...extractionModal, isOpen: false })}
        projectId={projectId}
        mode={extractionModal.mode}
        onExtractSuccess={(lines) => setExtractedLines(lines)} // <-- Handles the data
      />

      {/* Mobile Bottom Dock Form */}
      <div className="lg:hidden fixed left-0 right-0 bottom-0 z-[100] flex flex-col justify-end pointer-events-none pb-4 px-4 sm:px-6">
        <div className={`pointer-events-auto w-full max-w-7xl mx-auto bg-base-100 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.3)] border border-base-content/10 overflow-hidden transition-all duration-300 ease-in-out ${isMobileFormOpen ? "max-h-[85dvh]" : "max-h-[3.75rem]"}`}>
          <div className="h-[3.75rem] flex items-center justify-between px-4 bg-base-200">
            <span className="text-sm font-semibold truncate pr-2">
              {editingTx ? "Edit Transaction" : "New Transaction"}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {editingTx && (
                <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => { setEditingId(null); setIsMobileFormOpen(false); }}>Cancel</button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileFormOpen((prev) => !prev)}
                className="w-8 h-8 rounded-full bg-base-300 flex items-center justify-center transition-colors hover:bg-base-300/80"
                aria-label="Toggle form"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`w-4 h-4 transition-transform duration-300 ${isMobileFormOpen ? "rotate-180" : ""}`}>
                  <path d="M18 15l-6-6-6 6" />
                </svg>
              </button>
            </div>
          </div>
          <div className={`grid transition-all duration-300 ease-in-out ${isMobileFormOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
            <div className="overflow-hidden">
              <div className="max-h-[calc(85dvh-3.75rem)] overflow-y-auto">
                <style>{`.mobile-form-wrapper .form-header { display: none; }`}</style>
                <div className="mobile-form-wrapper">
                  <TransactionForm
                    editingTx={editingTx}
                    extractedLines={extractedLines}
                    onSubmit={handleSubmit}
                    onCancelEdit={() => setEditingId(null)}
                    onOpenExtraction={(mode) => setExtractionModal({ isOpen: true, mode })}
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
    <Suspense fallback={
      <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6">
        <div className="skeleton h-[42svh] min-h-[240px] w-full rounded-box" />
      </div>
    }>
      <ProjectDetailContent />
    </Suspense>
  );
}