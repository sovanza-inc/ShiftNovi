import { clsx, type ClassValue } from "clsx";
import Image from "next/image";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** White surface with the Figma widget border and hairline shadow. */
export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-card border border-line bg-white shadow-[0_1px_2px_rgba(0,26,66,0.03)]", className)} {...props} />;
}

export function CardHeader({ title, aside, action, className }: { title: string; aside?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-11 items-center gap-2.5 px-4 py-2.5", className)}>
      <h2 className="text-[15px] leading-6 font-semibold">{title}</h2>
      {aside}
      <span className="flex-1" />
      {action}
    </div>
  );
}

const tones = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-pale text-primary",
  neutral: "bg-[#f1f5f9] text-subtle",
  ai: "bg-ai-soft text-ai",
} as const;
export type Tone = keyof typeof tones;

/** Status pill (Figma "Status / …"): 22px tall, 5px radius, 6px dot. */
export function Badge({ tone = "neutral", dot = true, children, className }: { tone?: Tone; dot?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-[5px] px-[7px] text-[11px] leading-4 font-medium whitespace-nowrap", tones[tone], className)}>
      {dot && <span className="size-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export const buttonClass = {
  primary: "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-navy px-4 text-[13px] font-medium text-white hover:bg-navy/90 disabled:opacity-60",
  secondary: "inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line bg-white px-3.5 text-[13px] font-medium text-ink hover:bg-canvas disabled:opacity-60",
  link: "inline-flex items-center gap-1.5 text-xs font-medium text-navy hover:text-primary",
};

/** Page title row (Figma "Page heading"): 24px title, small metadata line, actions on the right. */
export function PageHeader({ title, meta, actions }: { title: string; meta?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl leading-[30px] font-semibold tracking-tight">{title}</h1>
        {meta && <div className="mt-1 flex flex-wrap items-center gap-2 text-xs leading-4 text-subtle">{meta}</div>}
      </div>
      {actions && <div className="flex gap-3">{actions}</div>}
    </div>
  );
}

export const Dot = () => <span className="text-faint">·</span>;

export function Avatar({ name, src, size = 28, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  if (src) return <Image src={src} alt="" width={size} height={size} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-pale text-[11px] font-semibold text-primary", className)}
      style={{ width: size, height: size }}
    >
      {initials}
    </span>
  );
}

/** Data table primitives matching "Table columns" / row styles in the Figma widgets. */
export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-xs whitespace-nowrap", className)}>{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn("h-6 bg-table-head px-4 text-left text-[10px] leading-4 font-medium text-faint first:pl-4", className)}>{children}</th>;
}
export function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cn("h-10 border-b border-line-soft px-4 py-1.5 text-subtle", className)}>{children}</td>;
}

export function EmptyState({ icon, title, detail, action }: { icon: React.ReactNode; title: string; detail: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl bg-pale text-primary">{icon}</span>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-subtle">{detail}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ComingSoon({ title, items }: { title: string; items: string[] }) {
  return (
    <Card className="p-8">
      <p className="text-xs font-medium text-primary">Next build step</p>
      <h2 className="mt-1 text-lg font-semibold">{title}</h2>
      <ul className="mt-4 grid gap-2 text-sm text-ink/80">
        {items.map((i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
            {i}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Static KPI tile in the same style as the dashboard widgets. */
export function Kpi({ label, value, suffix, foot, icon }: { label: string; value: React.ReactNode; suffix?: string; foot?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <Card className="flex min-h-32 flex-col gap-1 p-5">
      <span className="flex h-5 items-center text-xs leading-4 text-subtle">
        {label}
        <span className="flex-1" />
        {icon}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="text-[30px] leading-[38px] font-semibold tracking-[-0.7px] text-navy">{value}</span>
        {suffix && <span className="text-xs text-subtle">{suffix}</span>}
      </span>
      {foot && <div className="flex min-h-[22px] items-center text-[11px] leading-4 text-subtle">{foot}</div>}
    </Card>
  );
}
