"use client";

import React, { useEffect, useRef, useState } from "react";
import {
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
  file?: File;
};

const DEFAULT_DATE = new Date().toISOString().split("T")[0];

type TransactionFormProps = {
  editingTx: TransactionItem | null;
  extractedLines?: { description: string; amount: number; date?: string }[];
  onSubmit: (drafts: TransactionDraft[]) => void;
  onCancelEdit: () => void;
  onOpenExtraction: (mode: "budget" | "expense") => void;
  className?: string;
};

export function TransactionForm({
  editingTx,
  extractedLines,
  onSubmit,
  onCancelEdit,
  onOpenExtraction,
  className = "",
}: TransactionFormProps) {
  const [date, setDate] = useState<string>(DEFAULT_DATE);
  const [title, setTitle] = useState<string>("");
  const [kind, setKind] = useState<TransactionKind>("outflow");
  const [status, setStatus] = useState<TransactionStatus>("realized");
  const [amountInput, setAmountInput] = useState<string>("");
  const [isTermin, setIsTermin] = useState<boolean>(false);
  const [file, setFile] = useState<File | undefined>(undefined);

  const [drafts, setDrafts] = useState<TransactionDraft[]>([]);
  const [editingDraftIndex, setEditingDraftIndex] = useState<number | null>(null);
  
  const docInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (extractedLines && extractedLines.length > 0) {
      const newDrafts: TransactionDraft[] = extractedLines.map((line) => ({
        date: line.date || DEFAULT_DATE,
        title: line.description,
        kind: "outflow",
        status: "planned",
        amount: line.amount,
        isTermin: false,
      }));
      setDrafts((prev) => [...prev, ...newDrafts]);
    }
  }, [extractedLines]);

  const resetForm = () => {
    setDate(DEFAULT_DATE);
    setTitle("");
    setKind("outflow");
    setStatus("realized");
    setAmountInput("");
    setIsTermin(false);
    setFile(undefined);
    setEditingDraftIndex(null);
  };

  useEffect(() => {
    if (editingTx) {
      setDate(editingTx.date);
      setTitle(editingTx.title);
      setKind(editingTx.kind);
      setStatus(editingTx.status);
      setAmountInput(String(editingTx.amount));
      setIsTermin(Boolean(editingTx.isTermin) && editingTx.kind === "inflow");
      setFile(undefined);
      setDrafts([]);
      setEditingDraftIndex(null);
    } else {
      resetForm();
    }
  }, [editingTx]);

  const handleKindChange = (next: TransactionKind) => {
    setKind(next);
    if (next === "outflow") setIsTermin(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      if (selected.size > 10000000) {
        alert("File exceeds 10 MB limit.");
        e.target.value = "";
        return;
      }
      setFile(selected);
    }
  };

  const buildDraft = (): TransactionDraft | null => {
    const numericAmount = Number(amountInput.replace(/[^0-9]/g, ""));
    if (!title.trim() || !numericAmount || numericAmount <= 0) return null;

    return {
      date,
      title: title.trim(),
      kind,
      status,
      amount: numericAmount,
      isTermin: kind === "inflow" ? isTermin : false,
      file,
    };
  };

  const handleAddToQueue = (e: React.MouseEvent) => {
    e.preventDefault();
    const draft = buildDraft();
    if (draft) {
      if (editingDraftIndex !== null) {
        setDrafts((prev) => {
          const copy = [...prev];
          copy[editingDraftIndex] = draft;
          return copy;
        });
      } else {
        setDrafts((prev) => [...prev, draft]);
      }
      resetForm();
    }
  };

  const handleRemoveDraft = (index: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== index));
    if (editingDraftIndex === index) {
      resetForm();
    } else if (editingDraftIndex !== null && editingDraftIndex > index) {
      // Shift index if we removed an item before the one being edited
      setEditingDraftIndex(editingDraftIndex - 1);
    }
  };

  const handleEditDraft = (index: number) => {
    if (editingDraftIndex === index) return; // already editing this one

    // 1. If we were editing a previous draft, save its current state first
    if (editingDraftIndex !== null) {
      const currentDraft = buildDraft();
      if (currentDraft) {
        setDrafts((prev) => {
          const copy = [...prev];
          copy[editingDraftIndex] = currentDraft;
          return copy;
        });
      }
    }

    // 2. Load the new draft into the form
    const draft = drafts[index];
    setDate(draft.date);
    setTitle(draft.title);
    setKind(draft.kind);
    setStatus(draft.status);
    setAmountInput(String(draft.amount));
    setIsTermin(draft.isTermin);
    setFile(draft.file);
    setEditingDraftIndex(index);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingTx) {
      const draft = buildDraft();
      if (draft) onSubmit([draft]);
      return;
    }
    
    const currentDraft = buildDraft();
    let finalDrafts = [...drafts];
    
    if (editingDraftIndex !== null && currentDraft) {
       finalDrafts[editingDraftIndex] = currentDraft;
    } else if (currentDraft) {
       finalDrafts.push(currentDraft);
    }

    if (finalDrafts.length > 0) {
      onSubmit(finalDrafts);
      setDrafts([]);
      resetForm();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`card card-border bg-base-100 w-full min-w-0 flex flex-col max-h-[calc(100dvh-2rem)] ${className}`}
    >
      <div className="p-3.5 sm:p-5 border-b border-base-content/5 flex items-center justify-between shrink-0 form-header bg-base-200/50 rounded-t-box">
        <h2 className="card-title text-sm sm:text-base">
          {editingTx ? "Edit Transaction" : drafts.length > 0 ? `Pending (${drafts.length})` : "New Transaction"}
        </h2>
        {editingTx && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={onCancelEdit}>Cancel</button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">

        {!editingTx && (
          <div className="rounded-box border border-dashed border-primary/40 bg-primary/5 p-3 text-center shrink-0">
            <p className="text-xs font-medium opacity-80 mb-2">AI Document Extraction</p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-sm btn-outline btn-primary flex-1" onClick={() => onOpenExtraction("budget")}>
                Extract Budget
              </button>
              <button type="button" className="btn btn-sm btn-outline btn-primary flex-1" onClick={() => onOpenExtraction("expense")}>
                Extract Expense
              </button>
            </div>
          </div>
        )}

        {drafts.length > 0 && (
          <div className="space-y-2 pr-1">
            {drafts.map((d, i) => (
              <div 
                key={i} 
                className={`flex items-center justify-between gap-2 p-2 rounded border transition-colors cursor-pointer group ${
                  editingDraftIndex === i 
                    ? "bg-primary/10 border-primary shadow-sm" 
                    : "bg-base-200/50 border-base-content/5 hover:border-primary/50"
                }`}
                onClick={() => handleEditDraft(i)}
              >
                <div className="min-w-0">
                  <div className={`text-xs font-semibold truncate transition-colors ${editingDraftIndex === i ? "text-primary" : "group-hover:text-primary"}`}>
                    {d.title}
                  </div>
                  <div className="text-[10px] opacity-70 tabular-nums">
                    {d.kind === "inflow" ? "+" : "-"}Rp{d.amount.toLocaleString("id-ID")}
                  </div>
                </div>
                <button 
                  type="button" 
                  className="btn btn-sm btn-ghost btn-circle text-error shrink-0 opacity-100" 
                  onClick={(e) => {
                    e.stopPropagation(); 
                    handleRemoveDraft(i);
                  }}
                  title="Remove from queue"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="divider my-0 text-[10px] opacity-50">
          {drafts.length > 0 ? (editingDraftIndex !== null ? "EDITING QUEUED ITEM" : "OR ADD MANUALLY") : ""}
        </div>

        <div className="form-control min-w-0">
          <span className="label-text text-xs mb-1.5">Type</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-base-200/50 border border-base-content/10">
            <button
              type="button"
              onClick={() => handleKindChange("inflow")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${kind === "inflow" ? "border-0 bg-emerald-500 text-white shadow-md ring-2 ring-emerald-400/50" : "border border-emerald-500/40 bg-transparent text-emerald-600 hover:bg-emerald-500/10"}`}
            >
              Inflow (+)
            </button>
            <button
              type="button"
              onClick={() => handleKindChange("outflow")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${kind === "outflow" ? "border-0 bg-rose-500 text-white shadow-md ring-2 ring-rose-400/50" : "border border-rose-500/40 bg-transparent text-rose-600 hover:bg-rose-500/10"}`}
            >
              Outflow (-)
            </button>
          </div>
        </div>

        <div className="form-control min-w-0">
          <span className="label-text text-xs mb-1.5">Stage</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-base-200/50 border border-base-content/10">
            <button
              type="button"
              onClick={() => setStatus("realized")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${status === "realized" ? "border-0 bg-emerald-500 text-white shadow-md ring-2 ring-emerald-400/50" : "border border-emerald-500/40 bg-transparent text-emerald-600 hover:bg-emerald-500/10"}`}
            >
              Realized
            </button>
            <button
              type="button"
              onClick={() => setStatus("planned")}
              className={`btn btn-xs sm:btn-sm rounded-full transition-all font-semibold ${status === "planned" ? "border-0 bg-indigo-500 text-white shadow-md ring-2 ring-indigo-400/50 border-dashed" : "border border-dashed border-indigo-400/50 bg-transparent text-indigo-600 hover:bg-indigo-500/10"}`}
            >
              Planned
            </button>
          </div>
        </div>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Date</span>
          <input type="date" className="input input-bordered input-sm w-full" value={date} onChange={(e) => setDate(e.target.value)} required={drafts.length === 0} />
        </label>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Description / Item</span>
          <input type="text" placeholder="e.g. Termin 2 Cair" className="input input-bordered input-sm w-full" value={title} onChange={(e) => setTitle(e.target.value)} required={drafts.length === 0} />
        </label>

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Amount (IDR)</span>
          <input type="text" inputMode="numeric" placeholder="15000000" className="input input-bordered input-sm w-full tabular-nums" value={amountInput} onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9]/g, ""))} required={drafts.length === 0} />
        </label>

        {kind === "inflow" && (
          <label className="label cursor-pointer justify-start gap-2 pt-1">
            <input type="checkbox" className="checkbox checkbox-xs checkbox-warning" checked={isTermin} onChange={(e) => setIsTermin(e.target.checked)} />
            <span className="label-text text-xs">Mark as Termin inflow</span>
          </label>
        )}

        <label className="form-control min-w-0">
          <span className="label-text text-xs mb-1">Proof / Invoice File (max 10 MB)</span>
          <input type="file" className="file-input file-input-bordered file-input-sm w-full" onChange={handleFileChange} />
          {file && (
            <div className="flex items-center justify-between gap-2 mt-1">
              <span className="text-[11px] opacity-75 truncate">Attached: {file.name}</span>
              <button type="button" className="btn btn-ghost btn-xs text-error px-1 shrink-0" onClick={() => setFile(undefined)}>Remove</button>
            </div>
          )}
        </label>
      </div>

      <div className="p-3.5 sm:p-5 border-t border-base-content/5 shrink-0 bg-base-200/50 rounded-b-box flex flex-col gap-2">
        {!editingTx && (
          <button type="button" onClick={handleAddToQueue} className="btn btn-outline btn-sm w-full">
            {editingDraftIndex !== null ? "Update Queue Item" : "Add to Queue"}
          </button>
        )}
        <button type="submit" className="btn btn-primary btn-sm w-full font-semibold shadow-md">
          {editingTx 
            ? "Save Changes" 
            : drafts.length > 0 || title 
              ? `Save All (${drafts.length + (editingDraftIndex === null && title ? 1 : 0)})` 
              : "Add Transaction"}
        </button>
      </div>
    </form>
  );
}