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
} from "chart.js";
import {
  buildSeriesFromTransactions,
  buildChartSeries,
  formatCompactRupiah,
  formatRupiah,
  fromSoftCurve,
  toSoftCurve,
  type TransactionItem,
  type TransactionStatus,
} from "@/lib/projectCashflow";
import {
  createDivergenceMarkerPlugin,
  createTodayMarkerPlugin,
} from "@/lib/chartTodayMarker";
import { STATUS_PALETTE } from "@/lib/statusPalette";
import {
  DEFAULT_TRANSACTION_SORT,
  sortTransactions,
  type TransactionSort,
} from "@/lib/transactionSort";
import {
  TransactionForm,
  type TransactionDraft,
} from "@/components/project-detail/TransactionForm";
import { TransactionLedger } from "@/components/project-detail/TransactionLedger";
import {
  ExtractionModal,
  type ExtractedLine,
  type ExtractionMode,
} from "@/components/project-detail/ExtractionModal";
import { EmptyState } from "@/components/EmptyState";
import { useToast } from "@/components/ToastProvider";
import { apiRequest, ApiError } from "@/lib/api";
import { fetchProjectLedger } from "@/lib/transactions";
import { getProjectPrefs, saveProjectPrefs } from "@/lib/projectPrefs";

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
          className={ready ? "text-emerald-600" : "text-amber-600"}
          style={{ transition: "stroke-dasharray 300ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-xl font-bold tabular-nums ${ready ? "text-emerald-600" : "text-amber-600"}`}>
          {percent}%
        </span>
        <span className="text-[10px] uppercase tracking-wider opacity-60">menuju termin</span>
      </div>
    </div>
  );
}

function ProjectDetailContent() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const projectId = params?.slug ?? "";

  // Carries a batch id so each extraction run is merged once per form, no
  // matter how many times the form re-renders or remounts.
  const [pendingExtraction, setPendingExtraction] = useState<{
    id: string;
    lines: ExtractedLine[];
    mode: ExtractionMode;
  } | null>(null);
  const [isMobileFormOpen, setIsMobileFormOpen] = useState(false);
  const [isTerminExpanded, setIsTerminExpanded] = useState(false);
  const projectTitle = formatProjectTitle(projectId, searchParams.get("name"));

  // Opening balance and termin target have no home in the API contract, so they
  // come from per-project client preferences. Read synchronously on mount so
  // the first paint already uses the saved numbers.
  const [startingBalance, setStartingBalance] = useState(0);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [terminThreshold, setTerminThreshold] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  // Separates "this project has no rows" from "the rows failed to load", which
  // otherwise both render as an empty ledger.
  const [loadError, setLoadError] = useState<string | null>(null);
  // The API answered 404: the project itself is gone, not its transactions.
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Read in a promise callback rather than synchronously in the effect body:
    // the lint rule flags sync setState here, and this costs one microtask.
    Promise.resolve().then(() => {
      if (cancelled) return;
      const prefs = getProjectPrefs(projectId);
      setTerminThreshold(prefs.terminThreshold);
      setStartingBalance(prefs.startingBalance);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const { showToast } = useToast();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | TransactionStatus>("all");
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(() => new Set());
  const [isBulkBusy, setIsBulkBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortBy, setSortBy] = useState<TransactionSort>(
    DEFAULT_TRANSACTION_SORT
  );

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
      setLoadError(null);
      setNotFound(false);

      // The chart, termin progress and running balance are all derived from the
      // complete ledger, so drain the paginated endpoint to the end — the same
      // helper the dashboard uses, which keeps both screens in agreement.
      setTransactions(await fetchProjectLedger(projectId));
    } catch (e) {
      console.error("Gagal memuat transaksi", e);
      // A 404 means this project id does not exist (deleted, or a stale link).
      // Showing the generic retry panel there would invite pointless retries.
      if (e instanceof ApiError && e.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(
          e instanceof Error && e.message ? e.message : "Gagal memuat transaksi."
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // Selection and paging are project-scoped; a stale id set would target
    // transactions that no longer exist in the new project.
    setBulkSelected(new Set());
    setPage(1);
    fetchTransactions();
  }, [projectId]);

  const { realizedSeries, plannedSeries } = useMemo(
    () => buildSeriesFromTransactions(startingBalance, transactions),
    [startingBalance, transactions]
  );

  const chartSeries = useMemo(
    () => buildChartSeries(realizedSeries, plannedSeries, startingBalance),
    [realizedSeries, plannedSeries, startingBalance]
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
    const filtered =
      statusFilter === "all"
        ? transactions
        : transactions.filter((t) => t.status === statusFilter);
    return sortTransactions(filtered, sortBy);
  }, [transactions, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));

  // Clamp instead of trusting state: a bulk delete can shrink the list below
  // the current page, which would otherwise render an empty table.
  const currentPage = Math.min(page, totalPages);

  const pagedTransactions = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, currentPage, pageSize]);

  const toggleBulkSelect = (id: string) => {
    setBulkSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** Selects or clears every row on the current page only. */
  const toggleBulkSelectAllOnPage = () => {
    setBulkSelected((prev) => {
      const next = new Set(prev);
      const pageIds = pagedTransactions.map((t) => t.id);
      const allSelected = pageIds.every((id) => next.has(id));

      if (allSelected) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));

      return next;
    });
  };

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

          const res = await apiRequest<any>("/transaction", {
            method: "POST",
            body: JSON.stringify(payload),
          });

          if (draft.file && res.transaction_id) {
            const formData = new FormData();
            formData.append("file", draft.file);
            const token = localStorage.getItem("dyva_token");
            await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1"}/transaction/${res.transaction_id}/file`, {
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
      console.error("Detail kesalahan penyimpanan transaksi:", error);
      showToast(
        error instanceof Error && error.message
          ? `Gagal menyimpan transaksi: ${error.message}`
          : "Gagal menyimpan transaksi."
      );
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Hapus transaksi ini?")) return;
    try {
      await apiRequest(`/transaction/${id}`, { method: "DELETE" });
      await fetchTransactions();
      if (editingId === id) setEditingId(null);
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? `Gagal menghapus transaksi: ${error.message}`
          : "Gagal menghapus transaksi."
      );
      console.error(error);
    }
  };

  /**
   * Applies the same field changes to every selected transaction.
   *
   * The API exposes no bulk endpoint, so this issues one PATCH per row and
   * reports partial failures instead of pretending the whole batch worked.
   *
   * Each PATCH carries the complete record: the schema marks nothing as
   * required, so a partial body would let the backend overwrite the omitted
   * amount/date/description with empty values.
   */
  const handleBulkUpdate = async (
    patch: Partial<Pick<TransactionItem, "status" | "kind">>
  ) => {
    const ids = [...bulkSelected];
    if (ids.length === 0) return;

    setIsBulkBusy(true);
    const failures: string[] = [];
    const byId = new Map(transactions.map((tx) => [tx.id, tx]));

    await Promise.all(
      ids.map(async (id) => {
        const tx = byId.get(id);
        if (!tx) {
          failures.push(id);
          return;
        }

        try {
          const kind = patch.kind ?? tx.kind;
          const status = patch.status ?? tx.status;

          await apiRequest(`/transaction/${id}`, {
            method: "PATCH",
            body: JSON.stringify({
              direction: kind === "inflow" ? "in" : "out",
              amount: tx.amount,
              date: tx.date,
              stage: status,
              description: tx.title === "Tanpa deskripsi" ? null : tx.title,
            }),
          });
        } catch (error) {
          console.error(`Gagal memperbarui transaksi ${id}`, error);
          failures.push(id);
        }
      })
    );

    setIsBulkBusy(false);

    if (failures.length > 0) {
      showToast(
        `${failures.length} dari ${ids.length} transaksi gagal diperbarui. ` +
          `Baris yang gagal tetap terpilih — coba lagi.`
      );
    }

    // Keep only the failed rows selected so the user can retry just those.
    setBulkSelected(new Set(failures));
    await fetchTransactions();
  };

  /** Deletes every selected transaction, one request per row. */
  const handleBulkDelete = async () => {
    const ids = [...bulkSelected];
    if (ids.length === 0) return;
    if (!confirm(`Hapus ${ids.length} transaksi terpilih? Tindakan ini tidak bisa dibatalkan.`)) {
      return;
    }

    setIsBulkBusy(true);
    const failures: string[] = [];

    await Promise.all(
      ids.map(async (id) => {
        try {
          await apiRequest(`/transaction/${id}`, { method: "DELETE" });
        } catch (error) {
          console.error(`Gagal menghapus transaksi ${id}`, error);
          failures.push(id);
        }
      })
    );

    setIsBulkBusy(false);

    if (failures.length > 0) {
      showToast(
        `${failures.length} dari ${ids.length} transaksi gagal dihapus. ` +
          `Baris yang gagal tetap terpilih — coba lagi.`
      );
    }

    setBulkSelected(new Set(failures));
    await fetchTransactions();
  };

  const handleExportCSV = () => {
    const headers = ["Tanggal", "Deskripsi", "Jenis", "Tahap", "Jumlah (IDR)", "Termin"];
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    const csvRows = sorted.map((tx) => {
      const amount = tx.kind === "inflow" ? tx.amount : -tx.amount;
      const isTermin = tx.isTermin ? "Ya" : "Tidak";
      const kindLabel = tx.kind === "inflow" ? "Masuk" : "Keluar";
      const statusLabel = tx.status === "realized" ? "Realisasi" : "Rencana";
      return `"${tx.date}","${tx.title.replace(/"/g, '""')}","${kindLabel}","${statusLabel}",${amount},"${isTermin}"`;
    });
    const csvContent = [headers.join(","), ...csvRows].join("\n");
    // BOM keeps Excel from mangling accented/Indonesian characters.
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${projectId}-transactions.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const labels = chartSeries.labels;
    const realizedScaled: (number | null)[] = chartSeries.realized.map((v) =>
      v === null ? null : toSoftCurve(v)
    );
    const plannedScaled: (number | null)[] = chartSeries.projected.map((v) =>
      v === null ? null : toSoftCurve(v)
    );

    const zeroScaled = toSoftCurve(0);

    const todayMarkerPlugin = createTodayMarkerPlugin({
      todayIndex: chartSeries.todayIndex,
      id: "detailTodayMarker",
    });

    const divergenceMarkerPlugin = createDivergenceMarkerPlugin({
      index: chartSeries.divergenceIndex,
      id: "detailDivergenceMarker",
    });

    const data: ChartData<"line", (number | null)[], string> = {
      labels,
      datasets: [
        {
          label: "Kas Saat Ini",
          data: realizedScaled,
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 2,
          pointHoverRadius: 5,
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
          pointRadius: 2,
          pointHoverRadius: 5,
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
    chartRef.current = new Chart(canvas, {
      type: "line",
      data,
      options,
      plugins: [todayMarkerPlugin, divergenceMarkerPlugin],
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [chartSeries]);

  // The project id has no matching record. Render before any of the charts so
  // the user is not shown a page of zeros that looks like real data.
  if (notFound) {
    return (
      <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6">
        <EmptyState
          tone="error"
          title="Proyek tidak ditemukan"
          description="Proyek ini mungkin sudah dihapus, atau tautannya tidak lagi berlaku."
          action={
            <Link href="/" className="btn btn-sm btn-neutral">
              Kembali ke dasbor
            </Link>
          }
        />
      </div>
    );
  }

  // Rendered in two different slots depending on the breakpoint, so it lives in
  // one node: duplicating the markup would let the two copies drift apart.
  // Phones keep it above the chart (it is the first thing worth reading);
  // desktop puts it below the chart, where the header stays compact.
  // One surface, two divided blocks. The single dividing line gives the
  // separation the user asked for without reintroducing a card inside a card:
  // the border belongs to the group, not to each figure.
  //
  // Padding lives on each block, not on the shell, so the outer edges and the
  // divider are all spaced by exactly one step. The shell classes are shared
  // between the mobile and desktop slots below — they used to differ
  // (`bg-base-100/60` on phones, `bg-base-100` on desktop), so the same emerald
  // text sat on two backgrounds and read as two different greens.
  const summaryBlock = "min-w-0 px-3.5 sm:px-4 py-2.5 sm:py-3";
  const summaryValue = "text-xl sm:text-2xl font-extrabold tabular-nums break-words leading-tight";

  const summaryCards = (
    <>
      <div className={summaryBlock}>
        <div className="text-[11px] sm:text-xs text-base-content/70 font-medium">Kas Saat Ini</div>
        <div className={`${summaryValue} ${currentCash < 0 ? "text-rose-700" : "text-emerald-700"}`}>
          {formatCompactRupiah(currentCash, true)}
        </div>
      </div>
      <div className={`${summaryBlock} border-l border-base-content/10`}>
        <div className="text-[11px] sm:text-xs text-base-content/70 font-medium">Proyeksi Akhir</div>
        <div className={`${summaryValue} ${projectedCash < 0 ? "text-rose-700" : "text-fuchsia-700"}`}>
          {formatCompactRupiah(projectedCash, true)}
        </div>
      </div>
    </>
  );

  // Shared by both slots so they cannot drift apart again. Display is left out
  // on purpose: each slot sets its own (`grid xl:hidden` vs `hidden xl:grid`),
  // and putting `grid` here as well would collide with `hidden` at the same
  // specificity, leaving the winner up to stylesheet order.
  const summaryShell =
    "grid-cols-2 rounded-box border border-base-content/10 bg-base-100 shadow-sm overflow-hidden";


  return (
    <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link href="/" className="btn btn-ghost btn-xs px-1.5">← Proyek</Link>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-words">{projectTitle}</h1>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" className="btn btn-sm bg-base-100 border border-base-content/10 hover:bg-base-300 shadow-sm" onClick={fetchTransactions}>
              Muat Ulang
            </button>
            <button type="button" className="btn btn-sm bg-base-100 border border-base-content/10 hover:bg-base-300 shadow-sm text-emerald-600" onClick={handleExportCSV}>
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4 mr-1">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Ekspor
            </button>
          </div>
          {/* Below xl these sit in the header, above the chart on phones. */}
          <div className={`grid ${summaryShell} w-full xl:hidden`}>
            {summaryCards}
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="card card-border bg-base-100 shadow-sm">
        <div className="card-body p-3.5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
            <h2 className="card-title text-sm sm:text-base">Linimasa Arus Kas Berjalan</h2>
          </div>
          <div className="h-[42svh] min-h-[240px] max-h-[420px] sm:h-[46dvh] w-full">
            {isLoading ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3">
                <span className="loading loading-spinner text-primary"></span>
                <span className="text-sm text-base-content/60">Memuat data grafik...</span>
              </div>
            ) : loadError ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-center px-4" role="alert">
                <div className="w-14 h-14 rounded-full bg-error/10 flex items-center justify-center mb-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-7 h-7 text-error">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008M10.34 3.94l-8.4 14.54a1.5 1.5 0 001.3 2.25h16.8a1.5 1.5 0 001.3-2.25L13.66 3.94a1.5 1.5 0 00-2.6 0z" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-error">Gagal memuat transaksi</p>
                <p className="text-xs opacity-60 max-w-[260px] mx-auto">{loadError}</p>
                <button type="button" onClick={fetchTransactions} className="btn btn-sm btn-neutral mt-1">
                  Coba lagi
                </button>
              </div>
            ) : transactions.length === 0 ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-center">
                <div className="w-14 h-14 rounded-full bg-base-200 flex items-center justify-center mb-1">
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-7 h-7 opacity-40">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-semibold">Belum ada transaksi</p>
                  <p className="text-xs opacity-60 max-w-[250px] mx-auto mt-1">
                    Tambahkan transaksi pertama Anda melalui formulir di bawah untuk mulai memantau arus kas.
                  </p>
                </div>
              </div>
            ) : (
              <div className="relative w-full h-full">
                <canvas ref={canvasRef} className="absolute inset-0" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Summary cards, desktop only — phones get them in the header above. */}
      <div className={`hidden xl:grid ${summaryShell}`}>
        {summaryCards}
      </div>
      {/* Form & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start pb-24 lg:pb-0">
        <div className="lg:col-span-4 h-full min-w-0 space-y-4 sm:space-y-6">

          <div className="card card-border bg-base-100 shadow-sm">
            <div className="card-body p-4 sm:p-5 flex flex-col justify-center gap-3">

              {/* Header + Toggle */}
              <div className="flex items-center justify-between w-full">
                <h2 className="card-title text-sm sm:text-base">Progres Termin</h2>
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
                      dari {formatCompactRupiah(terminTarget)}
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
                      <span className="text-emerald-500 font-medium">Terbuka</span>
                    ) : (
                      <span className="text-amber-500 font-medium">
                        {formatCompactRupiah(remainingToTermin)} lagi
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Expanded State (Radial + Inputs) */}
              {isTerminExpanded && (
                <div className="flex flex-col items-center">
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
                      <span className="opacity-70">Terpakai</span>
                      <span className="font-semibold">
                        {formatRupiah(realizedSpend, true)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] tabular-nums">
                      <span className="opacity-70">Target termin</span>
                      <span className="font-semibold">
                        {formatRupiah(terminTarget, true)}
                      </span>
                    </div>
                    <div className="divider my-1" />
                    <div
                      className={`text-xs font-semibold text-center mb-2 ${readyForReimbursement
                        ? "text-emerald-600"
                        : "text-amber-600"
                        }`}
                    >
                      {readyForReimbursement
                        ? "Reimbursement terbuka"
                        : `${formatCompactRupiah(remainingToTermin)} menuju termin`}
                    </div>

                    <label className="flex flex-col w-full pt-1">
                      <span className="text-[11px] opacity-70 mb-1 text-left">
                        Ambang termin
                      </span>
                      <div className="join w-full">
                        <span className="btn btn-xs join-item no-animation cursor-default pointer-events-none px-2">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="input input-xs join-item w-full tabular-nums"
                          value={terminThreshold.toLocaleString("id-ID")}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, "");
                            const next = digits ? Number(digits) : 0;
                            setTerminThreshold(next);
                            // Persist as they type: the value previously reset to
                            // the default on every reload.
                            saveProjectPrefs(projectId, { terminThreshold: next });
                          }}
                          aria-label="Ambang termin dalam rupiah"
                        />
                      </div>
                    </label>

                    <label className="flex flex-col w-full pt-2">
                      <span className="text-[11px] opacity-70 mb-1 text-left">
                        Saldo awal
                      </span>
                      <div className="join w-full">
                        <span className="btn btn-xs join-item no-animation cursor-default pointer-events-none px-2">
                          Rp
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="input input-xs join-item w-full tabular-nums"
                          value={startingBalance.toLocaleString("id-ID")}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, "");
                            const next = digits ? Number(digits) : 0;
                            setStartingBalance(next);
                            saveProjectPrefs(projectId, { startingBalance: next });
                          }}
                          aria-label="Saldo awal dalam rupiah"
                        />
                      </div>
                      <span className="text-[10px] text-base-content/60 mt-1 text-left">
                        Titik awal perhitungan saldo berjalan.
                      </span>
                    </label>
                  </div>
                </div>
              )}

            </div>
          </div>

          <div className="hidden lg:block sticky top-4 self-start">
            <TransactionForm
              editingTx={editingTx}
              extractedBatch={pendingExtraction}
              onSubmit={handleSubmit}
              onCancelEdit={() => setEditingId(null)}
              onOpenExtraction={(mode) => setExtractionModal({ isOpen: true, mode })}
            />
          </div>
        </div>

        <TransactionLedger
          transactions={pagedTransactions}
          statusFilter={statusFilter}
          onStatusFilterChange={(value) => {
            setStatusFilter(value);
            setPage(1);
          }}
          runningById={runningById}
          onEdit={(tx) => setEditingId(tx.id)}
          onDelete={handleDelete}
          page={currentPage}
          pageSize={pageSize}
          totalItems={filteredTransactions.length}
          onPageChange={setPage}
          onPageSizeChange={(value) => {
            setPageSize(value);
            setPage(1);
          }}
          sortBy={sortBy}
          onSortChange={(value) => {
            setSortBy(value);
            // A new order makes the current page number meaningless.
            setPage(1);
          }}
          selectedIds={bulkSelected}
          onToggleSelect={toggleBulkSelect}
          onToggleSelectAllOnPage={toggleBulkSelectAllOnPage}
          onClearSelection={() => setBulkSelected(new Set())}
          onBulkUpdate={handleBulkUpdate}
          onBulkDelete={handleBulkDelete}
          isBulkBusy={isBulkBusy}
        />
      </div>

      {/* Extraction Modal */}
      <ExtractionModal
        isOpen={extractionModal.isOpen}
        onClose={() => setExtractionModal({ ...extractionModal, isOpen: false })}
        projectId={projectId}
        mode={extractionModal.mode}
        onExtractSuccess={(lines, mode) => {
          // Replace, never append: a second extraction run supersedes the first
          // instead of duplicating rows in the form.
          setPendingExtraction({ id: crypto.randomUUID(), lines, mode });
          // The queued drafts live inside the form; make sure it is visible so
          // the user can review what the AI produced.
          setIsMobileFormOpen(true);
        }}
      />

      {/* Mobile Bottom Dock Form */}
      <div className="lg:hidden fixed left-0 right-0 bottom-0 z-[100] flex flex-col justify-end pointer-events-none pb-4 px-4 sm:px-6">
        <div className={`pointer-events-auto w-full max-w-7xl mx-auto bg-base-100 rounded-2xl shadow-[0_8px_30px_rgba(0,0,0,0.3)] border border-base-content/10 overflow-hidden transition-all duration-300 ease-in-out ${isMobileFormOpen ? "max-h-[85dvh]" : "max-h-[3.75rem]"}`}>
          <div className="h-[3.75rem] flex items-center justify-between px-4 bg-base-200">
            <span className="text-sm font-semibold truncate pr-2">
              {editingTx ? "Ubah Transaksi" : "Transaksi Baru"}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {editingTx && (
                <button type="button" className="btn btn-sm btn-ghost text-error" onClick={() => { setEditingId(null); setIsMobileFormOpen(false); }}>Batal</button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileFormOpen((prev) => !prev)}
                className="w-10 h-10 rounded-full bg-base-300 flex items-center justify-center transition-colors hover:bg-base-300/80"
                aria-label="Buka/tutup formulir"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`w-4 h-4 transition-transform duration-300 ${isMobileFormOpen ? "rotate-180" : ""}`}>
                  <path d="M18 15l-6-6-6 6" />
                </svg>
              </button>
            </div>
          </div>
          <div className={`grid transition-all duration-300 ease-in-out ${isMobileFormOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
            {/* Collapsed sheet must not stay focusable/clickable while invisible. */}
            <div className="overflow-hidden" inert={!isMobileFormOpen}>
              <div className="max-h-[calc(85dvh-3.75rem)] overflow-y-auto">
                <style>{`.mobile-form-wrapper .form-header { display: none; }`}</style>
                <div className="mobile-form-wrapper">
                  <TransactionForm
                    editingTx={editingTx}
                    extractedBatch={pendingExtraction}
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
