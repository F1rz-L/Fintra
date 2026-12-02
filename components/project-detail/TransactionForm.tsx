"use client";

import React, { useEffect, useState } from "react";
import {
  MAX_INLINE_FILE_BYTES,
  readFileAsDataUrl,
  type AttachmentMeta,
  type TransactionItem,
  type TransactionKind,
  type TransactionStatus,
} from "@/lib/projectCashflow";

export type TransactionDraft = {
  date: string;
  title: string;
  kind: TransactionKind;
  status: TransactionStatus;
  amount: number;
  isTermin: boolean;
  attachment?: AttachmentMeta;
};

const DEFAULT_DATE = "2026-11-26";

type TransactionFormProps = {
  editingTx: TransactionItem | null;
  onSubmit: (draft: TransactionDraft) => void;
  onCancelEdit: () => void;
};

export function TransactionForm({
  editingTx,
  onSubmit,
  onCancelEdit,
}: TransactionFormProps) {
  const [date, setDate] = useState<string>(DEFAULT_DATE);
  const [title, setTitle] = useState<string>("");
  const [kind, setKind] = useState<TransactionKind>("outflow");
  const [status, setStatus] = useState<TransactionStatus>("realized");
  const [amountInput, setAmountInput] = useState<string>("");
  const [isTermin, setIsTermin] = useState<boolean>(false);
  const [attachment, setAttachment] = useState<AttachmentMeta | undefined>(
    undefined
  );
  const [fileError, setFileError] = useState<string | null>(null);

  const resetForm = () => {
    setDate(DEFAULT_DATE);
    setTitle("");
    setKind("outflow");
    setStatus("realized");
    setAmountInput("");
    setIsTermin(false);
    setAttachment(undefined);
    setFileError(null);
  };

  useEffect(() => {
    if (editingTx) {
      setDate(editingTx.date);
      setTitle(editingTx.title);
      setKind(editingTx.kind);
      setStatus(editingTx.status);
      setAmountInput(String(editingTx.amount));
      setIsTermin(Boolean(editingTx.isTermin) && editingTx.kind === "inflow");
      setAttachment(editingTx.attachment);
      setFileError(null);
    } else {
      resetForm();
    }
  }, [editingTx]);

  // Termin is only meaningful for inflows — force it off when switching to outflow.
  const handleKindChange = (next: TransactionKind) => {
    setKind(next);
    if (next === "outflow") setIsTermin(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(null);

    if (file.size > MAX_INLINE_FILE_BYTES) {
      setFileError("File exceeds 1.5 MB limit for temporary session storage.");
      e.target.value = "";
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      setAttachment({
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        url: dataUrl,
      });
    } catch {
      setFileError("Could not read selected file.");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Strip any non-digit characters, then parse so formatting/spacing can't break it.
    const numericAmount = Number(amountInput.replace(/[^0-9]/g, ""));
    if (!title.trim() || !numericAmount || numericAmount <= 0) return;

    onSubmit({
      date,
      title: title.trim(),
      kind,
      status,
      amount: numericAmount,
      isTermin: kind === "inflow" ? isTermin : false,
      attachment,
    });

    if (!editingTx) resetForm();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="card card-border bg-base-200/80 lg:col-span-4 w-full min-w-0 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"
    >
      <div className="card-body p-3.5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="card-title text-sm sm:text-base">
            {editingTx ? "Edit Transaction" : "New Transaction"}
          </h2>
          {editingTx && (
            <button
              type="button"
              className="btn btn-xs btn-ghost"
              onClick={onCancelEdit}
            >
              Cancel
            </button>
          )}
        </div>

        {/* Pill Switch for Type */}
        <div className="form-control min-w-0">
          <span className="label-text text-xs mb-1.5">Type</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-base-100/80 border border-base-content/10">
            <button
              type="button"
              onClick={() => handleKindChange("inflow")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${
                kind === "inflow"
                  ? "border-0 bg-emerald-500 text-white shadow-md ring-2 ring-emerald-400/50"
                  : "border border-emerald-500/40 bg-transparent text-emerald-300/80 hover:bg-emerald-500/10 hover:text-emerald-200"
              }`}
            >
              Inflow (+)
            </button>
            <button
              type="button"
              onClick={() => handleKindChange("outflow")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${
                kind === "outflow"
                  ? "border-0 bg-rose-500 text-white shadow-md ring-2 ring-rose-400/50"
                  : "border border-rose-500/40 bg-transparent text-rose-300/80 hover:bg-rose-500/10 hover:text-rose-200"
              }`}
            >
              Outflow (-)
            </button>
          </div>
        </div>

        {/* Pill Switch for Stage */}
        <div className="form-control min-w-0">
          <span className="label-text text-xs mb-1.5">Stage</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-base-100/80 border border-base-content/10">
            <button
              type="button"
              onClick={() => setStatus("realized")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${
                status === "realized"
                  ? "border-0 bg-emerald-500 text-white shadow-md ring-2 ring-emerald-400/50"
                  : "border border-emerald-500/40 bg-transparent text-emerald-300/80 hover:bg-emerald-500/10 hover:text-emerald-200"
              }`}
            >
              Realized
            </button>
            <button
              type="button"
              onClick={() => setStatus("planned")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${
                status === "planned"
                  ? "border-0 bg-indigo-500 text-white shadow-md ring-2 ring-indigo-400/50 border-dashed"
                  : "border border-dashed border-indigo-400/50 bg-transparent text-indigo-300/80 hover:bg-indigo-500/10 hover:text-indigo-200"
              }`}
            >
              Planned
            </button>
          </div>
        </div>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Date</span>
          <input
            type="date"
            className="input input-bordered input-sm w-full"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Description / Item</span>
          <input
            type="text"
            placeholder="e.g. Termin 2 Cair or Konsumsi Panitia"
            className="input input-bordered input-sm w-full"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </label>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Amount (IDR)</span>
          <input
            type="text"
            inputMode="numeric"
            placeholder="15000000"
            className="input input-bordered input-sm w-full tabular-nums"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9]/g, ""))}
            required
          />
        </label>

        {/* Termin is only available for inflows */}
        {kind === "inflow" && (
          <label className="label cursor-pointer justify-start gap-2 pt-1">
            <input
              type="checkbox"
              className="checkbox checkbox-xs checkbox-warning"
              checked={isTermin}
              onChange={(e) => setIsTermin(e.target.checked)}
            />
            <span className="label-text text-xs">Mark as Termin inflow</span>
          </label>
        )}

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">
            Proof / Invoice File (max 1.5 MB)
          </span>
          <input
            type="file"
            className="file-input file-input-bordered file-input-sm w-full"
            onChange={handleFileChange}
          />
          {fileError && (
            <span className="text-[11px] text-error mt-1">{fileError}</span>
          )}
          {attachment && (
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="text-[11px] opacity-75 truncate">
                Attached: {attachment.name}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-xs text-error px-1 shrink-0"
                onClick={() => setAttachment(undefined)}
              >
                Remove
              </button>
            </div>
          )}
        </label>

        <button
          type="submit"
          className="btn btn-primary btn-sm w-full mt-2 font-semibold shadow-md"
        >
          {editingTx ? "Save Changes" : "Add Transaction"}
        </button>
      </div>
    </form>
  );
}