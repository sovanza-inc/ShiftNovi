import { ArrowRight, ChartNoAxesCombined, Clock3, CreditCard, Fingerprint, KeyRound, ScanFace, ShieldAlert, Smartphone, Sparkles, WifiOff, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Avatar, Badge, Card, CardHeader, cn, EmptyState, type Tone } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import type { WorkforceOverview } from "@/lib/attendance/workforce";

const nf = new Intl.NumberFormat("en-AU", { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
export const fmtHours = (h: number) => nf.format(Math.round(h));
export const fmtMoney = (n: number) => money.format(Math.round(n));

/** Figma "V3 / Widget / …" KPI card: 12px label + icon, 30px value, context row. */
export function KpiCard(props: {
  href: string;
  label: string;
  icon: LucideIcon;
  value: React.ReactNode;
  valueTone?: "navy" | "ink";
  suffix?: React.ReactNode;
  right?: React.ReactNode;
  pill?: { tone: Tone; text: string };
  context?: React.ReactNode;
  contextRight?: React.ReactNode;
}) {
  const Icon = props.icon;
  return (
    <Link href={props.href} className="flex h-32 flex-col gap-1 rounded-card border border-line bg-white p-5 shadow-[0_1px_1px_rgba(0,26,66,0.03)] transition hover:border-primary/40">
      <div className="flex h-5 items-center gap-3 text-xs leading-4 text-subtle">
        {props.label}
        <span className="flex-1" />
        <Icon className="size-5 text-subtle" strokeWidth={1.75} />
      </div>
      <div className="flex h-[38px] items-center gap-1.5">
        <span className={cn("text-[30px] leading-[38px] font-semibold tracking-[-0.7px]", props.valueTone === "ink" ? "text-ink" : "text-navy")}>{props.value}</span>
        {props.suffix && <span className="text-xs leading-4 text-subtle">{props.suffix}</span>}
        <span className="flex-1" />
        {props.right && <span className="text-xs leading-4 font-medium text-ink">{props.right}</span>}
      </div>
      <div className="flex h-[22px] items-center gap-[7px] text-[11px] leading-4 text-subtle">
        {props.pill && <Badge tone={props.pill.tone}>{props.pill.text}</Badge>}
        {props.context}
        <span className="flex-1" />
        {props.contextRight}
      </div>
    </Link>
  );
}

export function TerminalAlert({ name, since, href }: { name: string; since: Date | null; href: string }) {
  return (
    <div className="mb-6 flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-line bg-white py-2 pr-2 pl-3 text-xs leading-4">
      <span className="h-5 w-[3px] rounded-full bg-danger" />
      <WifiOff className="size-5 text-danger" strokeWidth={1.75} />
      <span className="font-medium text-ink">
        {name} offline{since ? ` since ${fmtTime(since)}` : ""}
      </span>
      <span className="text-subtle">Punches stay on the terminal — uploads resume when it reconnects.</span>
      <span className="flex-1" />
      <Link href={href} className="flex h-7 items-center gap-1.5 px-2.5 font-medium text-danger">
        View terminal <ArrowRight className="size-5" strokeWidth={1.75} />
      </Link>
    </div>
  );
}

/** Smooth path through points (Catmull-Rom converted to cubic Béziers). */
function smooth(points: [number, number][]) {
  if (points.length < 2) return points.length ? `M${points[0][0]},${points[0][1]}` : "";
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

const METRICS = { hours: "Hours", cost: "Cost", overtime: "Overtime" } as const;
export type Metric = keyof typeof METRICS;

/** Figma "Labour hours vs budget": area for actual, dashed line for what was rostered, metric tabs. */
export function LabourChart({ o, metric, baseHref }: { o: WorkforceOverview; metric: Metric; baseHref: string }) {
  const W = 704,
    H = 240,
    L = 36,
    R = 8,
    T = 12,
    B = 30;
  const values = o.series.map((d) => (metric === "cost" ? d.cost : metric === "overtime" ? d.overtime : d.actual));
  const planned = o.series.map((d) => (metric === "cost" ? d.plannedCost : metric === "overtime" ? 0 : d.planned));
  const max = Math.max(1, ...values, ...planned) * 1.1;
  const step = metric === "cost" ? Math.pow(10, Math.floor(Math.log10(max / 3))) * 2 : max > 60 ? 40 : max > 12 ? 10 : 2;
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, o.series.length - 1);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const done = o.series.map((d, i) => [x(i), y(values[i]), d.future] as const).filter((p) => !p[2]);
  const linePts = done.map(([px, py]) => [Number(px.toFixed(1)), Number(py.toFixed(1))] as [number, number]);
  const plannedPts = planned.map((v, i) => [Number(x(i).toFixed(1)), Number(y(v).toFixed(1))] as [number, number]);
  const area = linePts.length ? `${smooth(linePts)} L${linePts.at(-1)![0]},${y(0)} L${linePts[0][0]},${y(0)} Z` : "";
  const ticks = [0, 1, 2, 3].map((k) => (top / 3) * k);
  const fmt = (v: number) => (metric === "cost" ? `$${nf.format(v / 1000)}k` : `${nf.format(v)} h`);
  const todayIdx = o.series.findIndex((d) => d.future) - 1;

  const total = values.reduce((n, v) => n + v, 0);
  const budgetToDate = o.budgetHours * ((o.series.filter((d) => !d.future).length || 1) / o.series.length);
  const variance = o.hours - budgetToDate;

  return (
    <Card className="flex flex-col p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-6 font-semibold">Labour {METRICS[metric].toLowerCase()} vs roster</h2>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] leading-4 text-subtle">
            {metric === "hours" ? (
              <>
                <span>
                  Actual <b className="font-medium text-ink">{fmtHours(o.hours)} h</b>
                </span>
                <span>
                  Budget <b className="font-medium text-ink">{fmtHours(o.budgetHours)} h</b>
                </span>
                <span>·</span>
                <span className={variance > 0 ? "font-medium text-warning" : "font-medium text-success"}>
                  {variance > 0 ? "+" : "−"}
                  {fmtHours(Math.abs(variance))} h {variance > 0 ? "over" : "under"} budget to date
                </span>
              </>
            ) : metric === "cost" ? (
              <span>
                Labour cost so far <b className="font-medium text-ink">{fmtMoney(total)}</b> of {fmtMoney(o.budgetCost)} budget
              </span>
            ) : (
              <span>
                Hours beyond rostered shift length <b className="font-medium text-ink">{fmtHours(total)} h</b> this period
              </span>
            )}
          </p>
        </div>
        <nav aria-label="Chart metric" className="flex h-8 items-center rounded-lg border border-line bg-canvas/60 p-0.5 text-[11px]">
          {(Object.keys(METRICS) as Metric[]).map((m) => (
            <Link
              key={m}
              href={`${baseHref}${baseHref.includes("?") ? "&" : "?"}metric=${m}`}
              scroll={false}
              className={cn("rounded-md px-4 py-1.5", m === metric ? "bg-white font-semibold text-ink shadow-sm" : "text-subtle hover:text-ink")}
            >
              {METRICS[m]}
            </Link>
          ))}
        </nav>
      </div>
      <div className="mt-3 flex gap-5 text-[10px] text-subtle">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded bg-primary" /> Actual
        </span>
        {metric !== "overtime" && (
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-3.5 border-t border-dashed border-faint" /> Rostered
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Labour ${METRICS[metric].toLowerCase()} by day this pay period`}>
        <defs>
          <linearGradient id="sn-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0077FF" stopOpacity="0.22" />
            <stop offset="1" stopColor="#0077FF" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#EFF2F5" />
            <text x={L - 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill="#8D9CB0">
              {fmt(t)}
            </text>
          </g>
        ))}
        {o.series.map((d, i) => (
          <text key={d.ymd} x={x(i)} y={H - 10} textAnchor="middle" fontSize="10" fill={i === todayIdx ? "#092D72" : "#8D9CB0"} fontWeight={i === todayIdx ? 600 : 400}>
            {i === 0 || d.label.startsWith("1 ") || i === todayIdx ? d.label : d.label.split(" ")[0]}
          </text>
        ))}
        {metric !== "overtime" && <path d={smooth(plannedPts)} fill="none" stroke="#9AA6B2" strokeWidth="1.25" strokeDasharray="4 4" />}
        {area && <path d={area} fill="url(#sn-area)" />}
        {linePts.length > 0 && <path d={smooth(linePts)} fill="none" stroke="#0077FF" strokeWidth="2.25" strokeLinecap="round" />}
        {linePts.map(([px, py], i) => (
          <circle key={i} cx={px} cy={py} r={i === linePts.length - 1 ? 4 : 2.5} fill="white" stroke="#0077FF" strokeWidth="1.75">
            <title>{`${o.series[i].label}: ${fmt(values[i])}${metric !== "overtime" ? ` (rostered ${fmt(planned[i])})` : ""}`}</title>
          </circle>
        ))}
      </svg>
    </Card>
  );
}

const insightIcon = { chart: ChartNoAxesCombined, shield: ShieldAlert, clock: Clock3 };

/** Figma "V3 / Widget / AI insights": purple-tinted card with up to three anomaly alerts. */
export function InsightsCard({ insights }: { insights: WorkforceOverview["insights"] }) {
  return (
    <div className="flex flex-col gap-3 rounded-card border border-ai-line bg-gradient-to-r from-[#faf8ff] to-white p-6">
      <div className="flex h-6 items-center gap-2">
        <Sparkles className="size-5 text-ai" strokeWidth={1.75} />
        <h2 className="text-[15px] leading-6 font-semibold">AI insights</h2>
        <span className="flex-1" />
        <Link href="/assistant" className="flex h-6 items-center rounded-[5px] bg-[#f1ebff] px-3 text-[11px] font-medium text-ai">
          Ask AI
        </Link>
      </div>
      {insights.length === 0 ? (
        <p className="rounded-lg border border-[#ece5ff] bg-white p-4 text-xs leading-5 text-subtle">No unusual patterns this week. Budgets, verification and arrivals all look normal.</p>
      ) : (
        insights.map((ins) => {
          const Icon = insightIcon[ins.icon];
          return (
            <div key={ins.title} className="flex min-h-16 items-center gap-3 rounded-lg border border-[#ece5ff] bg-white p-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-ai-soft text-ai">
                <Icon className="size-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-5 font-semibold text-ink">{ins.title}</span>
                <span className="mt-1 block text-xs leading-4 text-subtle">{ins.detail}</span>
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}

const verifyIcon: Record<string, LucideIcon> = { face: ScanFace, fingerprint: Fingerprint, card: CreditCard, password: KeyRound };
const statusPill = {
  on_shift: { tone: "success", text: "On shift" },
  late: { tone: "warning", text: "Late" },
  not_started: { tone: "neutral", text: "Not started" },
  finished: { tone: "info", text: "Finished" },
} as const;

/** Figma "V3 / Widget / Today's shifts". */
export function TodayShifts({ o, page, pageHref }: { o: WorkforceOverview; page: number; pageHref: (p: number) => string }) {
  const per = 5;
  const rows = o.todayShifts;
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const current = Math.min(Math.max(1, page), pages);
  const slice = rows.slice((current - 1) * per, current * per);

  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Today’s shifts"
        aside={<Badge tone="neutral">{rows.length} total</Badge>}
        action={
          <div className="flex items-center gap-4 text-[11px] text-subtle">
            <span className="font-medium">Late {o.lateCount}</span>
            <span>Not started {o.notStarted}</span>
            <Link href="/roster" className="flex h-7 items-center gap-1.5 text-xs font-medium text-navy">
              View roster <ArrowRight className="size-5" strokeWidth={1.75} />
            </Link>
          </div>
        }
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Clock3 className="size-5" />} title="No shifts rostered today" detail="Published shifts appear here with each person's clock-in and verification." />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="bg-table-head text-left text-[10px] leading-4 font-medium text-faint">
                  <th className="h-6 px-4 font-medium">Employee</th>
                  <th className="px-3 font-medium">Site</th>
                  <th className="px-3 font-medium">Shift</th>
                  <th className="px-3 font-medium">In</th>
                  <th className="px-3 font-medium">Verify</th>
                  <th className="px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => {
                  const Icon = r.clockedInAt ? (r.source === "mobile" ? Smartphone : (verifyIcon[r.verifyMode ?? ""] ?? ScanFace)) : Clock3;
                  const weak = r.verifyMode === "card" || r.verifyMode === "password";
                  const pill = statusPill[r.status];
                  return (
                    <tr key={r.id} className="h-10 border-b border-line-soft">
                      <td className="px-4 py-1">
                        <span className="flex items-center gap-[9px]">
                          <Avatar name={`${r.employee.firstName} ${r.employee.lastName}`} src={r.employee.photoUrl} />
                          <span className="leading-4">
                            <span className="block text-sm leading-5 font-medium text-ink">
                              {r.employee.firstName} {r.employee.lastName}
                            </span>
                            <span className="block text-[11px] text-faint">{r.employee.jobTitle}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-3 text-subtle">{r.site}</td>
                      <td className="px-3 text-ink">
                        {fmtTime(r.startsAt)}–{fmtTime(r.endsAt)}
                      </td>
                      <td className={cn("px-3 font-medium", r.late ? "text-warning" : "text-ink")}>{r.clockedInAt ? fmtTime(r.clockedInAt) : "—"}</td>
                      <td className="px-3">
                        <Icon
                          className={cn("size-5", weak ? "text-warning" : "text-subtle")}
                          strokeWidth={1.75}
                          aria-label={r.verifyMode ?? (r.source === "mobile" ? "Mobile app" : "Not clocked in")}
                        />
                      </td>
                      <td className="px-4">
                        <Badge tone={pill.tone}>{pill.text}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex h-8 items-center gap-2 px-4 text-[10px] leading-4 text-faint">
            Showing {(current - 1) * per + 1}–{(current - 1) * per + slice.length} of {rows.length}
            <span className="flex-1" />
            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
              <Link key={p} href={pageHref(p)} scroll={false} aria-current={p === current ? "page" : undefined} className={cn("px-1", p === current ? "font-semibold text-navy" : "hover:text-ink")}>
                {p}
              </Link>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** Figma "V3 / Widget / Sites": hours against budget and labour cost per site. */
export function SitesCard({ o }: { o: WorkforceOverview }) {
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex h-6 items-center gap-3">
        <h2 className="text-[15px] leading-6 font-semibold">Sites</h2>
        <span className="flex-1" />
        <span className="text-[10px] leading-4 text-faint">Hours &amp; labour cost</span>
      </div>
      {o.perSite.map((s) => {
        const over = s.budget > 0 && s.projected > s.budget;
        const pct = s.budget ? Math.min(100, (s.hours / s.budget) * 100) : 0;
        return (
          <div key={s.id} className="flex flex-col gap-1.5">
            <div className="flex h-[18px] items-center gap-3 text-xs leading-4">
              <span className="font-medium text-ink">{s.name}</span>
              <span className="flex-1" />
              <span className={cn("text-[11px] font-medium", over ? "text-warning" : "text-subtle")}>
                {fmtHours(s.hours)} / {s.budget ? `${fmtHours(s.budget)} h` : "no budget"}
              </span>
            </div>
            <div className="h-1 rounded-sm bg-[#eaf0f5]">
              <div className={cn("h-1 rounded-sm", over ? "bg-navy" : "bg-primary")} style={{ width: `${pct}%` }} />
            </div>
            <div className="flex h-4 items-center text-[10px] leading-4 text-subtle">
              {fmtMoney(s.cost)}
              <span className="flex-1" />
              {over && <span className="font-medium text-warning">On pace for {Math.round((s.projected / s.budget - 1) * 100)}% over budget</span>}
            </div>
          </div>
        );
      })}
      <span className="flex-1" />
      <div className="flex h-6 items-center text-[11px] leading-4 text-subtle">
        Total labour cost
        <span className="flex-1" />
        <span className="text-xs font-semibold text-navy">{fmtMoney(o.cost)}</span>
      </div>
    </Card>
  );
}
