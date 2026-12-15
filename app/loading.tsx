/**
 * Instant loading shell for the dashboard.
 *
 * The dashboard waits on a request per project before it can render cards, so
 * without this the screen would sit on the previous page's content. Matches the
 * real layout closely enough that the swap does not jump.
 */
export default function Loading() {
  return (
    <main className="min-h-screen">
      <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-8 pb-32">
        <div className="border-b border-base-content/10 pb-6 space-y-2">
          <div className="skeleton h-8 w-40" />
          <div className="skeleton h-4 w-64" />
        </div>

        <div className="skeleton h-56 w-full rounded-box" />

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="skeleton h-6 w-32" />
            <div className="skeleton h-5 w-20 rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="skeleton h-48 w-full rounded-box"
              />
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
