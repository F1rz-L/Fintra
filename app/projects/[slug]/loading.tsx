/**
 * Instant loading shell for a project detail page.
 *
 * Mirrors the real page's structure — header, chart, then the form/ledger grid —
 * so the layout does not reflow when the ledger arrives.
 */
export default function Loading() {
  return (
    <div className="max-w-7xl mx-auto px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      <div className="space-y-2">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-7 w-64" />
      </div>

      <div className="skeleton h-[42svh] min-h-[240px] max-h-[420px] w-full rounded-box" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <div className="lg:col-span-4 space-y-4 sm:space-y-6">
          <div className="skeleton h-40 w-full rounded-box" />
          <div className="skeleton h-64 w-full rounded-box" />
        </div>
        <div className="lg:col-span-8">
          <div className="skeleton h-[420px] w-full rounded-box" />
        </div>
      </div>
    </div>
  );
}
