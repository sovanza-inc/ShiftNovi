import { cn } from "./utils";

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

/** Label / value rows inside a card (workspace defaults, dialog summaries). */
export function DefinitionList({ items, className }: { items: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("text-xs", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-4 border-b border-line-soft py-3 last:border-0">
          <dt className="text-subtle">{k}</dt>
          <dd className="text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled tip card ("Changes are managed by your manager"). */
export function InfoCard({ icon, title, children, className }: { icon?: React.ReactNode; title: string; children: React.ReactNode; className?: string }) {
  return (
    <Card className={cn("p-5", className)}>
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        {icon}
        {title}
      </p>
      <div className="mt-1.5 text-xs leading-5 text-subtle">{children}</div>
    </Card>
  );
}
