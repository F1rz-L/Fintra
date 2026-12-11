"use client";

import React, { useState } from "react";
import {
  formatCompactRupiah,
  formatRupiah,
  type TransactionItem,
  type TransactionStatus,
} from "@/lib/projectCashflow";

type TransactionLedgerProps = {
  transactions: TransactionItem[];
  statusFilter: "all" | TransactionStatus;
  onStatusFilterChange: (value: "all" | TransactionStatus) => void;
  runningById: Map<string, number>;
  onEdit: (tx: TransactionItem) => void;
  onDelete: (id: string) => void;
};

function AttachmentButton({ transactionId }: { transactionId: string }) {
  const [isDownloading, setIsDownloading] = useState(false);

  const downloadFile = async () => {
    setIsDownloading(true);
    try {
      const token = localStorage.getItem("dyva_token");
      const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api/v1";
      
      const response = await fetch(`${apiUrl}/transaction/${transactionId}/file`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) throw new Error("Failed to download file");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      
      // Create a temporary link to trigger the download
      const a = document.createElement("a");
      a.href = url;
      // Try to extract filename from headers if available, otherwise use a generic name
      a.download = `attachment-${transactionId}.pdf`; 
      document.body.appendChild(a);
      a.click();
      
      // Cleanup
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Download failed", error);
      alert("Failed to download the file.");
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="tooltip tooltip-left" data-tip="Download Attachment">
      <button
        type="button"
        onClick={downloadFile}
        disabled={isDownloading}
        aria-label="Download Attachment"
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

export function TransactionLedger({
  transactions,
  statusFilter,
  onStatusFilterChange,
  runningById,
  onEdit,
  onDelete,
}: TransactionLedgerProps) {
  return (
    <div className="card bg-base-100 border border-base-content/10 shadow-lg shadow-base-content/5 lg:col-span-8 w-full min-w-0">
      <div className="card-body p-3.5 sm:p-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="card-title text-sm sm:text-base">
              Transaction Ledger ({transactions.length})
            </h2>
            <div className="flex items-center gap-3 text-[11px] opacity-80">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                Realized (Solid / Settled)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full border border-dashed border-indigo-400 bg-indigo-500/20" />
                Planned (Forecast / Dashed)
              </span>
            </div>
          </div>

          <div className="join self-start sm:self-auto">
            {(["all", "realized", "planned"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`btn btn-xs join-item capitalize ${
                  statusFilter === tab ? "btn-active btn-neutral" : ""
                }`}
                onClick={() => onStatusFilterChange(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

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
                    ? "border border-dashed border-indigo-400/50 bg-indigo-500/[0.05]"
                    : "border border-solid border-emerald-500/25 bg-base-100/80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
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

                  {isPlanned ? (
                    <span className="badge badge-xs border border-dashed border-indigo-400 bg-indigo-500/15 text-indigo-300 font-semibold shrink-0">
                      Planned
                    </span>
                  ) : (
                    <span className="badge badge-xs badge-success font-semibold shrink-0">
                      Realized
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-base-content/10">
                  <span
                    className={`font-semibold tabular-nums ${
                      isPlanned ? "italic opacity-90" : ""
                    } ${
                      tx.kind === "inflow" ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {formatRupiah(signedAmount, true)}
                  </span>
                  <span className="opacity-75 tabular-nums">
                    Bal: {formatCompactRupiah(runningCash, true)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="min-w-0 text-xs">
                    {tx.attachment ? (
                      <AttachmentButton transactionId={tx.id} />
                    ) : (
                      <span className="opacity-40">No file</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => onEdit(tx)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs text-error"
                      onClick={() => onDelete(tx.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {transactions.length === 0 && (
            <div className="text-center py-6 opacity-60 text-sm rounded-box border border-base-content/10 bg-base-100/50">
              No transactions in this filter.
            </div>
          )}
        </div>

        {/* Desktop Table (>= md, no zebra striping) */}
        <div className="hidden md:block overflow-x-auto rounded-box border border-base-content/10 bg-base-100/60">
          <table className="table table-sm">
            <thead>
              <tr className="border-b border-base-content/15">
                <th>Date</th>
                <th>Item</th>
                <th>Stage</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Running Cash</th>
                <th className="text-center">File</th>
                <th className="text-right">Actions</th>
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
                        ? "bg-indigo-500/[0.06] hover:bg-indigo-500/[0.11]"
                        : "bg-transparent hover:bg-emerald-500/[0.05]"
                    }`}
                  >
                    <td className="whitespace-nowrap tabular-nums">{tx.date}</td>
                    <td className="font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className={`w-1.5 h-4 rounded-full shrink-0 ${
                            isPlanned
                              ? "border border-dashed border-indigo-400 bg-indigo-400/20"
                              : "bg-emerald-400"
                          }`}
                        />
                        <span>{tx.title}</span>
                      </span>
                      {tx.isTermin && (
                        <span className="badge badge-warning badge-xs ml-1.5">
                          Termin
                        </span>
                      )}
                    </td>
                    <td>
                      {isPlanned ? (
                        <span className="badge badge-xs border border-dashed border-indigo-400 bg-indigo-500/15 text-indigo-300 font-semibold">
                          Planned
                        </span>
                      ) : (
                        <span className="badge badge-xs badge-success font-semibold">
                          Realized
                        </span>
                      )}
                    </td>
                    <td
                      className={`text-right whitespace-nowrap tabular-nums font-semibold ${
                        isPlanned ? "italic opacity-90" : ""
                      } ${
                        tx.kind === "inflow"
                          ? "text-emerald-400"
                          : "text-rose-400"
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
                        <span className="opacity-40 text-xs">—</span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => onEdit(tx)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs text-error"
                        onClick={() => onDelete(tx.id)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-6 opacity-60">
                    No transactions in this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}