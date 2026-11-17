import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/** Page title row (Figma "Page heading"): 24px title, small metadata line, actions on the right. */
export function PageHeader({ title, meta, actions }: { title: string; meta?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl leading-[30px] font-semibold tracking-tight">{title}</h1>
        {meta && <div className="mt-1 flex flex-wrap items-center gap-2 text-xs leading-4 text-subtle">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  );
}

/** "← Timesheets" link above a detail page's title. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="mb-3 inline-flex items-center gap-1.5 text-xs text-subtle hover:text-ink">
      <ArrowLeft className="size-3.5" /> {children}
    </Link>
  );
}

export const Dot = () => <span className="text-faint">·</span>;
