"use client";

import React from "react";

interface EmptyStateProps {
  /** Headline. Keep it short and specific. */
  title: string;
  /** Optional supporting line explaining what to do next. */
  description?: string;
  /** Optional action rendered under the copy. */
  action?: React.ReactNode;
  /** `error` uses the error accent and a warning glyph. */
  tone?: "neutral" | "error";
  /** Rendered inside the dashed panel, e.g. a retry button spinner state. */
  children?: React.ReactNode;
}

/**
 * The single empty/failed panel used across the app.
 *
 * Keeping one component means "Belum ada proyek" and "Gagal memuat proyek"
 * cannot drift into looking like the same thing — which is exactly the bug this
 * was introduced to fix: a failed request used to render the empty state and
 * read as if the user's data had vanished.
 */
export function EmptyState({
  title,
  description,
  action,
  tone = "neutral",
  children,
}: EmptyStateProps) {
  const isError = tone === "error";

  return (
    <div
      className={`flex flex-col items-center justify-center py-16 px-4 text-center rounded-3xl border border-dashed bg-base-200/30 backdrop-blur-sm ${
        isError ? "border-error/40" : "border-base-content/20"
      }`}
      role={isError ? "alert" : undefined}
    >
      {isError ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 mb-3 text-error"
          aria-hidden="true"
        >
          <path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
        </svg>
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-8 h-8 mb-3 opacity-30"
          aria-hidden="true"
        >
          <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
      )}

      <h3 className="text-lg font-semibold mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-base-content/60 max-w-sm mb-5">
          {description}
        </p>
      )}

      {action}
      {children}
    </div>
  );
}
