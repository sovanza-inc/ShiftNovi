import { Logo } from "@/components/shell/logo";

/** Static frame shown while the signed-in shell streams in (same geometry as AppFrame). */
export function ShellFallback() {
  return (
    <div className="min-h-screen lg:pl-56">
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col gap-3 bg-navy px-4 lg:flex">
        <div className="flex h-16 items-center px-1.5">
          <Logo reversed className="h-[46px] self-center" />
        </div>
        <div className="mt-1 h-[60px] animate-pulse rounded-lg bg-side-card" />
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="h-8 animate-pulse rounded-[7px] bg-white/5" />
        ))}
      </aside>
      <div className="h-16" />
      <div className="px-4 pt-2 sm:px-7">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-line" />
        <div className="mt-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-card bg-white" />
          ))}
        </div>
      </div>
    </div>
  );
}
