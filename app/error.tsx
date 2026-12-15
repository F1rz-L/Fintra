"use client";

import React, { useEffect } from "react";
import Link from "next/link";

/**
 * Route-level error boundary.
 *
 * Next 16 passes `retry` (not the older `reset`) to re-render the segment and
 * re-run its data fetching. Whatever threw is almost always a render-time
 * failure, so offering a retry is more useful than a dead-end message.
 *
 * Named RouteError rather than Error: a component called `Error` shadows the
 * global Error constructor, which silently breaks `instanceof Error` below.
 */
export default function RouteError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled error in route segment:", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "Terjadi kesalahan yang tidak terduga.";

  return (
    <main className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="card card-border bg-base-100 shadow-sm w-full max-w-md">
        <div className="card-body items-center text-center gap-3">
          <div className="w-14 h-14 rounded-full bg-error/10 flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-7 h-7 text-error"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m0 3.75h.008M10.34 3.94l-8.4 14.54a1.5 1.5 0 001.3 2.25h16.8a1.5 1.5 0 001.3-2.25L13.66 3.94a1.5 1.5 0 00-2.6 0z"
              />
            </svg>
          </div>

          <h1 className="card-title text-lg">Terjadi kesalahan</h1>
          <p className="text-sm opacity-70 break-words">{message}</p>

          <div className="card-actions mt-2">
            <button type="button" className="btn btn-neutral btn-sm" onClick={() => retry()}>
              Coba lagi
            </button>
            <Link href="/" className="btn btn-ghost btn-sm">
              Kembali ke dasbor
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
