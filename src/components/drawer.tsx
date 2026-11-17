import { X } from "lucide-react";
import Link from "next/link";

/** Right-hand panel opened by a URL parameter; closing is a link back, so it works without client JavaScript. */
export function Drawer({ title, close, children }: { title: string; close: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <Link href={close} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center">
          <h2 className="text-lg font-semibold">{title}</h2>
          <span className="flex-1" />
          <Link href={close} scroll={false} aria-label="Close" className="rounded-md p-1.5 text-subtle hover:bg-canvas">
            <X className="size-5" />
          </Link>
        </div>
        {children}
      </aside>
    </div>
  );
}
