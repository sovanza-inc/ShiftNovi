import { X } from "lucide-react";
import Link from "next/link";
import { cn } from "./utils";

/*
 * Drawers and dialogs are opened by a URL parameter (?shift=new, ?approve=id) and closed by linking back,
 * so they work without client JavaScript and survive a refresh.
 */

/** Right-hand panel (R2 shift editor, T4 punch editor, invite user). */
export function Drawer({ title, close, subtitle, children }: { title: string; close: string; subtitle?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <Link href={close} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl">
        <div className={cn("flex items-center", subtitle ? "mb-1" : "mb-5")}>
          <h2 className="text-lg font-semibold">{title}</h2>
          <span className="flex-1" />
          <Link href={close} scroll={false} aria-label="Close" className="rounded-md p-1.5 text-subtle hover:bg-canvas">
            <X className="size-5" />
          </Link>
        </div>
        {subtitle && <p className="mb-5 text-xs text-subtle">{subtitle}</p>}
        {children}
      </aside>
    </div>
  );
}

/**
 * Centred confirmation dialog (R3 publish, T5 lock, L5 approve). Pass a server action as `action`
 * to make the whole dialog a form; buttons go in `footer`.
 */
export function Modal({
  title,
  subtitle,
  close,
  action,
  footer,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  close: string;
  action?: (form: FormData) => void | Promise<void>;
  footer: React.ReactNode;
  children?: React.ReactNode;
}) {
  const body = (
    <>
      <h2 className="text-lg font-semibold">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-subtle">{subtitle}</p>}
      {children}
      <div className="mt-5 flex justify-end gap-2">{footer}</div>
    </>
  );
  const box = "relative w-full max-w-md rounded-card bg-white p-6 shadow-2xl";
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <Link href={close} scroll={false} className="absolute inset-0 bg-ink/30" aria-label="Close" />
      {action ? (
        <form action={action} className={box}>
          {body}
        </form>
      ) : (
        <div className={box}>{body}</div>
      )}
    </div>
  );
}
