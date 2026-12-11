"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatRupiah } from "@/lib/projectCashflow";
import { apiRequest } from "@/lib/api";

type ExtractedLine = {
  description: string;
  amount: number;
  date?: string;
};

type ExtractionStatus = "idle" | "uploading" | "polling" | "review" | "error";

export function ExtractionModal({
  isOpen,
  onClose,
  projectId,
  mode,
  onExtractSuccess, // Renamed from onSuccess
}: {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  mode: "budget" | "expense";
  onExtractSuccess: (lines: ExtractedLine[]) => void; // Now passes lines back
}) {
  const [status, setStatus] = useState<ExtractionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<ExtractedLine[]>([]);
  const [extractionId, setExtractionId] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) {
      setStatus("idle");
      setError(null);
      setLines([]);
      setExtractionId(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus("uploading");
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const token = localStorage.getItem("dyva_token");
      const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080/api/v1";
      const endpoint = mode === "budget" ? "budget-extractions" : "expense-extractions";

      const res = await fetch(`${apiUrl}/projects/${projectId}/${endpoint}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!res.ok) throw new Error("Failed to start extraction");
      const data = await res.json();
      
      setExtractionId(data.extraction_id);
      setStatus("polling");
      pollExtraction(data.extraction_id);
    } catch (err: any) {
      setError(err.message);
      setStatus("error");
    }
  };

  const pollExtraction = async (id: string) => {
    try {
      const data = await apiRequest<any>(`/extractions/${id}`);

      if (data.status === "done") {
        setLines(data.lines || []);
        setStatus("review");
      } else if (data.status === "failed") {
        setError(data.message || "Extraction failed.");
        setStatus("error");
      } else {
        setTimeout(() => pollExtraction(id), 2000);
      }
    } catch (err: any) {
      setError(err.message);
      setStatus("error");
    }
  };

  return (
    <div className="modal modal-open" role="dialog" aria-modal="true">
      <div className="modal-box max-w-2xl">
        <h3 className="font-bold text-lg mb-4">
          AI Extraction ({mode === "budget" ? "Planned" : "Realized"})
        </h3>

        {error && (
          <div className="alert alert-error mb-4 text-sm py-2">
            <span>{error}</span>
          </div>
        )}

        {(status === "idle" || status === "uploading") && (
          <div className="flex flex-col items-center justify-center py-10 border-2 border-dashed border-base-content/20 rounded-xl bg-base-200/30">
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.csv,.txt"
              className="hidden"
              ref={fileInputRef}
              onChange={handleUpload}
            />
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-10 h-10 opacity-40 mb-3">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
            </svg>
            <p className="text-sm font-medium mb-1">Upload a document to extract lines</p>
            <button
              className={`btn btn-primary btn-sm mt-3 ${status === "uploading" ? "loading" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              disabled={status === "uploading"}
            >
              {status === "uploading" ? "Uploading..." : "Select File"}
            </button>
          </div>
        )}

        {status === "polling" && (
          <div className="flex flex-col items-center justify-center py-16">
            <span className="loading loading-spinner loading-lg text-primary mb-4"></span>
            <p className="text-sm font-medium">Reading document with AI...</p>
          </div>
        )}

        {status === "review" && (
          <div className="space-y-4">
            <div className="alert alert-info text-sm py-2">
              <span>Found {lines.length} lines. Click below to add them to your edit queue.</span>
            </div>
            
            <div className="max-h-60 overflow-y-auto border border-base-content/10 rounded-box">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, i) => (
                    <tr key={i}>
                      <td className="text-sm">{line.description}</td>
                      <td className="text-right tabular-nums font-semibold text-sm">
                        {formatRupiah(line.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="modal-action mt-6">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {status === "review" && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onExtractSuccess(lines);
                onClose();
              }}
              disabled={lines.length === 0}
            >
              Add {lines.length} Lines to Queue
            </button>
          )}
        </div>
      </div>
      <button type="button" className="modal-backdrop" onClick={onClose} />
    </div>
  );
}