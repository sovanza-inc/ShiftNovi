/** Placeholder for page content while it loads; the sidebar stays in place. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="h-8 w-64 animate-pulse rounded-lg bg-line" />
      <div className="mt-2 h-4 w-96 animate-pulse rounded bg-line/70" />
      <div className="mt-6 grid grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-card bg-white" />
        ))}
      </div>
      <div className="mt-6 h-72 animate-pulse rounded-card bg-white" />
    </div>
  );
}
