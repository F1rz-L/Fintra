"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  formatCompactRupiah,
  formatRupiah,
  type TransactionItem,
  type TransactionStatus,
} from "@/lib/projectCashflow";
import { useToast } from "@/components/ToastProvider";
import {
  SORT_OPTIONS,
  type TransactionSort,
} from "@/lib/transactionSort";

type TransactionLedgerProps = {
  transactions: TransactionItem[];
  statusFilter: "all" | TransactionStatus;
  onStatusFilterChange: (value: "all" | TransactionStatus) => void;
  runningById: Map<string, number>;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;

  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;

  sortBy: TransactionSort;
  onSortChange: (sort: TransactionSort) => void;

  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllOnPage: () => void;
  onClearSelection: () => void;
  onBulkUpdate: (
    patch: Partial<Pick<TransactionItem, "status" | "kind">>
  ) => void;
  onBulkDelete: () => void;
  isBulkBusy: boolean;
};

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

/**
 * Inline icons for the bulk-action controls. Stroke-based so they inherit the
 * button's text colour, and 4x4 so they line up with `btn-xs` sizing.
 */
const iconProps = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  className: "w-3.5 h-3.5",
  "aria-hidden": true,
} as const;

function CheckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

/** Checkbox-with-check: the "N baris dipilih" marker. */
function SelectionIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function ArrowDownLeftIcon() {
  return (
    <svg {...iconProps}>
      <path d="M17 7L7 17" />
      <path d="M17 17H7V7" />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg {...iconProps}>
      <path d="M7 17L17 7" />
      <path d="M7 7h10v10" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 14h10l1-14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg {...iconProps}>
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function ChevronLeftIcon() {
  return (
    <svg {...iconProps}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

/** Chevron with a bar: "jump to first/last page". */
function ChevronBarLeftIcon() {
  return (
    <svg {...iconProps}>
      <path d="M18 18L12 12l6-6" />
      <path d="M6 18V6" />
    </svg>
  );
}

function ChevronBarRightIcon() {
  return (
    <svg {...iconProps}>
      <path d="M6 18l6-6-6-6" />
      <path d="M18 18V6" />
    </svg>
  );
}

function AttachmentButton({ transactionId }: { transactionId: string }) {
  const [isDownloading, setIsDownloading] = useState(false);
  const { showToast } = useToast();

  const downloadFile = async () => {
    setIsDownloading(true);
    try {
      const token = localStorage.getItem("dyva_token");
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";
      
      const response = await fetch(`${apiUrl}/transaction/${transactionId}/file`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) throw new Error("Gagal mengunduh berkas");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      
      // Create a temporary link to trigger the download
      const a = document.createElement("a");
      a.href = url;
      // Try to extract filename from headers if available, otherwise use a generic name
      a.download = `lampiran-${transactionId}.pdf`; 
      document.body.appendChild(a);
      a.click();
      
      // Cleanup
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Gagal mengunduh", error);
      showToast("Gagal mengunduh berkas.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="tooltip tooltip-left" data-tip="Unduh Lampiran">
      <button
        type="button"
        onClick={downloadFile}
        disabled={isDownloading}
        aria-label="Unduh Lampiran"
        className="btn btn-ghost btn-xs btn-square text-primary hover:bg-primary/15"
      >
        {isDownloading ? (
          <span className="loading loading-spinner loading-xs"></span>
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
          </svg>
        )}
      </button>
    </div>
  );
}

/**
 * Clickable column header. `aria-sort` is set on the `th` (not the button) so
 * screen readers announce the table's current ordering, and the whole label is
 * a real button so it is reachable by keyboard.
 */
function SortableTh({
  label,
  active,
  direction,
  onClick,
  className = "",
}: {
  label: string;
  active: boolean;
  direction: "ascending" | "descending" | "none";
  onClick: () => void;
  className?: string;
}) {
  return (
    <th aria-sort={direction} className={className}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-base-content ${
          active ? "text-base-content" : ""
        }`}
      >
        {label}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`w-3 h-3 transition-transform ${
            active ? "opacity-100" : "opacity-30"
          } ${active && direction === "ascending" ? "rotate-180" : ""}`}
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </th>
  );
}

export function TransactionLedger({
  transactions,
  statusFilter,
  onStatusFilterChange,
  runningById,
  onEdit,
  onDelete,
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
  sortBy,
  onSortChange,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllOnPage,
  onClearSelection,
  onBulkUpdate,
  onBulkDelete,
  isBulkBusy,
}: TransactionLedgerProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const firstRow = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, totalItems);

  const pageIds = transactions.map((t) => t.id);
  const selectedOnPage = pageIds.filter((id) => selectedIds.has(id)).length;
  const allOnPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const someOnPageSelected = selectedOnPage > 0 && !allOnPageSelected;
  const hasSelection = selectedIds.size > 0;

  // Only the two sortable columns drive these header arrows.
  const isDateSort = sortBy === "date-desc" || sortBy === "date-asc";
  const isAmountSort = sortBy === "amount-desc" || sortBy === "amount-asc";

  // `indeterminate` only exists on the DOM node, never as a JSX prop.
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected;
    }
  }, [someOnPageSelected]);

  return (
    <div className="card bg-base-100 border border-base-content/10 shadow-lg shadow-base-content/5 lg:col-span-8 w-full min-w-0">
      <div className="card-body p-3.5 sm:p-6 space-y-3">
        <div className="flex flex-col gap-2">
          <h2 className="card-title text-sm sm:text-base">
            Daftar Transaksi ({totalItems})
          </h2>

          {/*
            Filter and sort share a row and wrap on narrow screens. The sort
            select needs a label: an unlabelled dropdown next to three
            "semua/realisasi/rencana" buttons reads as a fourth filter.
          */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="join">
              {(["all", "realized", "planned"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`btn btn-xs join-item ${
                    statusFilter === tab
                      ? "btn-active border-0 " +
                        (tab === "realized"
                          ? "bg-emerald-500 text-white"
                          : tab === "planned"
                            ? "bg-fuchsia-600 text-white"
                            : "bg-neutral text-neutral-content")
                      : ""
                  }`}
                  onClick={() => onStatusFilterChange(tab)}
                  aria-pressed={statusFilter === tab}
                >
                  {tab === "all" ? "semua" : tab === "realized" ? "realisasi" : "rencana"}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1.5 ml-auto min-w-0">
              <span className="text-xs opacity-60 shrink-0">Urutkan</span>
              <select
                className="select select-xs w-auto max-w-[11rem]"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as TransactionSort)}
                aria-label="Urutkan transaksi"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/*
          Bulk action bar. Hidden while nothing is selected so the table keeps
          its usual vertical rhythm.

          It has to read as a bar that took over the table, not as one more row.
          base-200 sits only ~4% lighter than the base-100 card behind it, which
          made the whole strip wash out — the border and the shadow are what
          actually carry the separation, so neither may be dropped. The top edge
          is thicker than the rest to read as a shelf the table slides under.
        */}
        {hasSelection && (
          <div
            className="flex flex-wrap items-center gap-2 rounded-box border-2 border-primary/40 bg-base-300 px-2.5 py-2 shadow-sm"
            role="region"
            aria-label="Aksi untuk transaksi terpilih"
          >
            <span className="badge badge-primary badge-sm gap-1 font-semibold tabular-nums">
              <SelectionIcon />
              {selectedIds.size} dipilih
            </span>

            {/*
              Buttons on the bar get an explicit base-100 surface. The default
              `btn` paints base-200, which on a base-300 bar left them nearly
              tone-on-tone — the controls were there but did not look pressable.
            */}
            {/* Tahap */}
            <div className="join">
              <button
                type="button"
                disabled={isBulkBusy}
                aria-label="Tandai realisasi"
                className="btn btn-xs join-item bg-base-100 border-base-content/15 tooltip tooltip-bottom"
                data-tip="Tandai realisasi"
                onClick={() => onBulkUpdate({ status: "realized" })}
              >
                <CheckIcon />
                <span className="hidden sm:inline">Realisasi</span>
              </button>
              <button
                type="button"
                disabled={isBulkBusy}
                aria-label="Tandai rencana"
                className="btn btn-xs join-item bg-base-100 border-base-content/15 tooltip tooltip-bottom"
                data-tip="Tandai rencana"
                onClick={() => onBulkUpdate({ status: "planned" })}
              >
                <ClockIcon />
                <span className="hidden sm:inline">Rencana</span>
              </button>
            </div>

            {/* Arah */}
            <div className="join">
              <button
                type="button"
                disabled={isBulkBusy}
                aria-label="Jadikan dana masuk"
                className="btn btn-xs join-item bg-base-100 border-base-content/15 tooltip tooltip-bottom"
                data-tip="Jadikan dana masuk"
                onClick={() => onBulkUpdate({ kind: "inflow" })}
              >
                <ArrowDownLeftIcon />
                <span className="hidden sm:inline">Masuk</span>
              </button>
              <button
                type="button"
                disabled={isBulkBusy}
                aria-label="Jadikan dana keluar"
                className="btn btn-xs join-item bg-base-100 border-base-content/15 tooltip tooltip-bottom"
                data-tip="Jadikan dana keluar"
                onClick={() => onBulkUpdate({ kind: "outflow" })}
              >
                <ArrowUpRightIcon />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>

            <button
              type="button"
              disabled={isBulkBusy}
              aria-label="Hapus transaksi terpilih"
              className="btn btn-xs btn-error btn-square tooltip tooltip-bottom"
              data-tip="Hapus transaksi terpilih"
              onClick={onBulkDelete}
            >
              <TrashIcon />
            </button>

            <div className="ml-auto flex items-center gap-1.5">
              {isBulkBusy && (
                <span className="loading loading-spinner loading-xs opacity-70"></span>
              )}
              <button
                type="button"
                disabled={isBulkBusy}
                aria-label="Batalkan pilihan"
                className="btn btn-ghost btn-xs btn-square tooltip tooltip-bottom"
                data-tip="Batalkan pilihan"
                onClick={onClearSelection}
              >
                <CloseIcon />
              </button>
            </div>
          </div>
        )}

        {/* Mobile Card List (< md) */}
        <div className="space-y-2.5 md:hidden">
          {transactions.map((tx) => {
            const isPlanned = tx.status === "planned";
            const signedAmount = tx.kind === "inflow" ? tx.amount : -tx.amount;
            const runningCash = runningById.get(tx.id) ?? 0;

            return (
              <div
                key={tx.id}
                className={`rounded-box p-3 space-y-2 transition-colors ${
                  isPlanned
                    ? "border border-dashed border-fuchsia-600/40 bg-fuchsia-600/5"
                    : "border border-solid border-success/25 bg-base-100/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <input
                      type="checkbox"
                      className="checkbox checkbox-xs mt-0.5 shrink-0"
                      checked={selectedIds.has(tx.id)}
                      onChange={() => onToggleSelect(tx.id)}
                      aria-label={`Pilih transaksi ${tx.title}`}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] opacity-60 tabular-nums">
                        {tx.date}
                      </div>
                      <div className="font-semibold text-sm break-words">
                        {tx.title}
                        {tx.isTermin && (
                          <span className="badge badge-warning badge-xs ml-1.5">
                            Termin
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isPlanned ? (
                    <span className="badge badge-xs badge-dash text-fuchsia-700 font-semibold shrink-0">
                      Rencana
                    </span>
                  ) : (
                    <span className="badge badge-xs badge-success font-semibold shrink-0">
                      Realisasi
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-base-content/10">
                  <span
                    className={`font-semibold tabular-nums ${
                      isPlanned ? "italic opacity-90" : ""
                    } ${
                      tx.kind === "inflow" ? "text-success" : "text-error"
                    }`}
                  >
                    {formatRupiah(signedAmount, true)}
                  </span>
                  <span className="opacity-75 tabular-nums">
                    Saldo: {formatCompactRupiah(runningCash, true)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="min-w-0 text-xs">
                    {tx.attachment ? (
                      <AttachmentButton transactionId={tx.id} />
                    ) : (
                      <span className="text-base-content/60">Tanpa berkas</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Solid fills: btn-ghost renders with no background at all and
                        read as transparent "dead" controls. */}
                    <button
                      type="button"
                      className="btn btn-outline btn-neutral btn-xs"
                      onClick={() => onEdit(tx)}
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-error"
                      onClick={() => onDelete(tx.id)}
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {transactions.length === 0 && (
            <div className="text-center py-6 text-sm text-base-content/70">
              Tidak ada transaksi pada filter ini.
            </div>
          )}
        </div>

        {/* Desktop Table (>= md, no zebra striping) */}
        <div className="hidden md:block overflow-x-auto border-t border-base-content/10">
          <table className="table table-sm">
            <thead>
              <tr className="border-b border-base-content/15">
                <th className="w-8">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    className="checkbox checkbox-xs"
                    checked={allOnPageSelected}
                    onChange={onToggleSelectAllOnPage}
                    aria-label="Pilih semua transaksi di halaman ini"
                  />
                </th>
                <SortableTh
                  label="Tanggal"
                  active={isDateSort}
                  direction={
                    isDateSort
                      ? sortBy === "date-desc"
                        ? "descending"
                        : "ascending"
                      : "none"
                  }
                  onClick={() =>
                    onSortChange(
                      sortBy === "date-desc" ? "date-asc" : "date-desc"
                    )
                  }
                />
                <th>Item</th>
                <th>Tahap</th>
                <SortableTh
                  label="Jumlah"
                  active={isAmountSort}
                  direction={
                    isAmountSort
                      ? sortBy === "amount-desc"
                        ? "descending"
                        : "ascending"
                      : "none"
                  }
                  onClick={() =>
                    onSortChange(
                      sortBy === "amount-desc" ? "amount-asc" : "amount-desc"
                    )
                  }
                  className="text-right"
                />
                <th className="text-right">Kas Berjalan</th>
                <th className="text-center">Berkas</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => {
                const isPlanned = tx.status === "planned";
                const signedAmount =
                  tx.kind === "inflow" ? tx.amount : -tx.amount;
                const runningCash = runningById.get(tx.id) ?? 0;

                return (
                  <tr
                    key={tx.id}
                    className={`border-b border-base-content/10 transition-colors ${
                      isPlanned
                        ? "bg-fuchsia-600/5 hover:bg-fuchsia-600/10"
                        : "bg-transparent hover:bg-success/5"
                    }`}
                  >
                    <td>
                      <input
                        type="checkbox"
                        className="checkbox checkbox-xs"
                        checked={selectedIds.has(tx.id)}
                        onChange={() => onToggleSelect(tx.id)}
                        aria-label={`Pilih transaksi ${tx.title}`}
                      />
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{tx.date}</td>
                    <td className="font-medium">
                      <span>{tx.title}</span>
                      {tx.isTermin && (
                        <span className="badge badge-warning badge-xs ml-1.5">
                          Termin
                        </span>
                      )}
                    </td>
                    <td>
                      {isPlanned ? (
                        <span className="badge badge-xs badge-dash text-fuchsia-700 font-semibold">
                          Rencana
                        </span>
                      ) : (
                        <span className="badge badge-xs badge-success font-semibold">
                          Realisasi
                        </span>
                      )}
                    </td>
                    <td
                      className={`text-right whitespace-nowrap tabular-nums font-semibold ${
                        isPlanned ? "italic opacity-90" : ""
                      } ${
                        tx.kind === "inflow"
                          ? "text-success"
                          : "text-error"
                      }`}
                    >
                      {formatRupiah(signedAmount, true)}
                    </td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {formatCompactRupiah(runningCash, true)}
                    </td>
                    <td className="text-center whitespace-nowrap">
                      {tx.attachment ? (
                        <AttachmentButton transactionId={tx.id} />
                      ) : (
                        <span className="text-base-content/50 text-xs">—</span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        className="btn btn-outline btn-neutral btn-xs"
                        onClick={() => onEdit(tx)}
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-error"
                        onClick={() => onDelete(tx.id)}
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                );
              })}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-6 text-base-content/70">
                    Tidak ada transaksi pada filter ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer, shared by both layouts */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 text-xs opacity-70">
            <span className="tabular-nums">
              {firstRow}–{lastRow} dari {totalItems}
            </span>
            <select
              className="select select-xs w-auto"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Jumlah baris per halaman"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size} / halaman
                </option>
              ))}
            </select>
          </div>

          <div className="join self-start sm:self-auto">
            <button
              type="button"
              className="btn btn-xs join-item btn-square tooltip tooltip-bottom"
              onClick={() => onPageChange(1)}
              disabled={page <= 1}
              aria-label="Halaman pertama"
              data-tip="Halaman pertama"
            >
              <ChevronBarLeftIcon />
            </button>
            <button
              type="button"
              className="btn btn-xs join-item tooltip tooltip-bottom"
              onClick={() => onPageChange(page - 1)}
              disabled={page <= 1}
              aria-label="Halaman sebelumnya"
              data-tip="Halaman sebelumnya"
            >
              <ChevronLeftIcon />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>

            <span className="btn btn-xs join-item no-animation cursor-default pointer-events-none tabular-nums">
              {page} / {totalPages}
            </span>

            <button
              type="button"
              className="btn btn-xs join-item tooltip tooltip-bottom"
              onClick={() => onPageChange(page + 1)}
              disabled={page >= totalPages}
              aria-label="Halaman berikutnya"
              data-tip="Halaman berikutnya"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRightIcon />
            </button>
            <button
              type="button"
              className="btn btn-xs join-item btn-square tooltip tooltip-bottom"
              onClick={() => onPageChange(totalPages)}
              disabled={page >= totalPages}
              aria-label="Halaman terakhir"
              data-tip="Halaman terakhir"
            >
              <ChevronBarRightIcon />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
