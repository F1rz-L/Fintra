"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatRupiah } from "@/lib/projectCashflow";
import { apiRequest } from "@/lib/api";

export type ExtractedLine = {
  description: string;
  amount: number;
  date?: string;
};

/** Which form tab the extraction came from; drives the queued row's stage. */
export type ExtractionMode = "budget" | "expense";

/** Result payload of `GET /extractions/{id}`. */
type ExtractionResult = {
  extraction_id: string;
  project_id: number;
  kind: string;
  status: string;
  document_date?: string;
  lines?: {
    line_no?: number;
    source_text?: string;
    description?: string;
    section?: string;
    line_type?: string;
    qty?: number | null;
    unit?: string | null;
    unit_price?: number | null;
    amount?: number | null;
  }[];
  sum_of_lines?: number;
  document_total?: number;
  total_mismatch?: boolean;
  problems?: string[];
  /** Present only when the backend reports `status: "failed"`. */
  message?: string;
};

/** Poll interval and the give-up point, so a stuck job cannot spin forever. */
const POLL_INTERVAL_MS = 2000;
const MAX_POLLS = 90;

type ExtractionStatus = "idle" | "uploading" | "polling" | "review" | "error";

type ExtractionModalProps = {
  isOpen: boolean;
  onClose: () => void;
  projectId: string;
  mode: ExtractionMode;
  onExtractSuccess: (lines: ExtractedLine[], mode: ExtractionMode) => void;
};

/**
 * Mounted only while open, so every visit starts from a clean slate without a
 * reset effect, and any in-flight poll timer is torn down on unmount.
 */
export function ExtractionModal({ isOpen, ...rest }: ExtractionModalProps) {
  if (!isOpen) return null;
  return <ExtractionDialog {...rest} />;
}

function ExtractionDialog({
  onClose,
  projectId,
  mode,
  onExtractSuccess,
}: Omit<ExtractionModalProps, "isOpen">) {
  const [status, setStatus] = useState<ExtractionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<ExtractedLine[]>([]);

  // The backend reports which date the document carried; using it keeps the
  // queued drafts on the receipt's date instead of "today".
  const [documentDate, setDocumentDate] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<{
    sumOfLines?: number;
    documentTotal?: number;
    problems: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // A closed modal must stop polling; otherwise a finished job writes into a
  // component the user has already dismissed.
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollCount = useRef(0);

  const stopPolling = () => {
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  };

  useEffect(() => stopPolling, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setStatus("uploading");
    setError(null);
    setMismatch(null);
    pollCount.current = 0;

    try {
      const formData = new FormData();
      formData.append("file", file);

      const endpoint = mode === "budget" ? "budget-extractions" : "expense-extractions";

      // Goes through apiRequest so auth, 401 handling and error messages stay
      // consistent with the rest of the app. FormData is posted as-is.
      const data = await apiRequest<{ extraction_id: string }>(
        `/projects/${projectId}/${endpoint}`,
        { method: "POST", body: formData }
      );

      setStatus("polling");
      pollExtraction(data.extraction_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memulai ekstraksi.");
      setStatus("error");
      // Let the user retry with the same file.
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const pollExtraction = async (id: string) => {
    try {
      const data = await apiRequest<ExtractionResult>(`/extractions/${id}`);

      if (data.status === "done") {
        // `amount` is nullable on the schema, so drop rows the parser could not
        // price rather than queueing Rp0 transactions.
        const parsed: ExtractedLine[] = (data.lines ?? [])
          .filter((line) => typeof line.amount === "number" && line.amount !== 0)
          .map((line) => ({
            description: line.description?.trim() || line.source_text?.trim() || "Tanpa deskripsi",
            amount: line.amount as number,
            date: data.document_date || undefined,
          }));

        setLines(parsed);
        setDocumentDate(data.document_date || null);
        setMismatch(
          data.total_mismatch || (data.problems?.length ?? 0) > 0
            ? {
                sumOfLines: data.sum_of_lines,
                documentTotal: data.document_total,
                problems: data.problems ?? [],
              }
            : null
        );
        setStatus("review");
      } else if (data.status === "failed") {
        setError(data.message || "Ekstraksi gagal.");
        setStatus("error");
      } else {
        pollCount.current += 1;
        if (pollCount.current >= MAX_POLLS) {
          setError("Ekstraksi memakan waktu terlalu lama. Coba lagi.");
          setStatus("error");
          return;
        }
        stopPolling();
        pollTimer.current = setTimeout(() => pollExtraction(id), POLL_INTERVAL_MS);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memeriksa status ekstraksi.");
      setStatus("error");
    }
  };

  return (
    <div className="modal modal-open" role="dialog" aria-modal="true">
      <div className="modal-box max-w-2xl">
        <h3 className="font-bold text-lg mb-4">
          Ekstraksi AI ({mode === "budget" ? "Rencana" : "Realisasi"})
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
            <p className="text-sm font-medium mb-1">Unggah dokumen untuk mengekstrak baris</p>
            <button
              className={`btn btn-primary btn-sm mt-3 ${status === "uploading" ? "loading" : ""}`}
              onClick={() => fileInputRef.current?.click()}
              disabled={status === "uploading"}
            >
              {status === "uploading" ? "Mengunggah..." : "Pilih Berkas"}
            </button>
          </div>
        )}

        {status === "polling" && (
          <div className="flex flex-col items-center justify-center py-16">
            <span className="loading loading-spinner loading-lg text-primary mb-4"></span>
            <p className="text-sm font-medium">Membaca dokumen dengan AI...</p>
          </div>
        )}

        {status === "review" && (
          <div className="space-y-4">
            <div className="alert alert-info text-sm py-2">
              <span>
                Ditemukan {lines.length} baris
                {documentDate ? ` bertanggal ${documentDate}` : ""}. Baris ini
                akan mengisi formulir transaksi — tinjau dulu sebelum menyimpan.
              </span>
            </div>

            {mismatch && (
              <div className="alert alert-warning text-sm py-2">
                <div className="space-y-1">
                  <p className="font-semibold">
                    Total baris tidak cocok dengan total dokumen.
                  </p>
                  {typeof mismatch.sumOfLines === "number" &&
                    typeof mismatch.documentTotal === "number" && (
                      <p className="tabular-nums">
                        Jumlah baris {formatRupiah(mismatch.sumOfLines)} ·
                        total dokumen {formatRupiah(mismatch.documentTotal)}
                      </p>
                    )}
                  {mismatch.problems.map((p) => (
                    <p key={p} className="opacity-80">
                      {p}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {lines.length === 0 ? (
              <div className="text-center py-6 text-sm opacity-70">
                Tidak ada baris yang bisa dipakai dari dokumen ini. Coba berkas
                lain atau masukkan transaksi secara manual.
              </div>
            ) : (
            <div className="max-h-60 overflow-y-auto border border-base-content/10 rounded-box">
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Deskripsi</th>
                    <th className="text-right">Jumlah</th>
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
            )}
          </div>
        )}

        <div className="modal-action mt-6">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Batal
          </button>
          {status === "review" && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onExtractSuccess(lines, mode);
                onClose();
              }}
              disabled={lines.length === 0}
            >
              Isi Formulir dengan {lines.length} Baris
            </button>
          )}
        </div>
      </div>
      <button type="button" className="modal-backdrop" onClick={onClose} />
    </div>
  );
}
