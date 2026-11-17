import { CircleAlert, CircleCheck, Info, Users } from "lucide-react";
import { Card } from "./card";
import { cn } from "./utils";

const notice = {
  success: { className: "border-success/20 bg-success-soft text-success", icon: CircleCheck },
  danger: { className: "border-transparent bg-danger-soft text-danger", icon: CircleAlert },
  warning: { className: "border-warning/30 bg-warning-soft text-warning", icon: CircleAlert },
  info: { className: "border-line bg-white text-subtle", icon: Info },
} as const;

/** Full-width message above page content ("Leave approved.", "Pay period locked."). */
export function Notice({ tone = "success", icon = true, children, className }: { tone?: keyof typeof notice; icon?: boolean | React.ReactNode; children: React.ReactNode; className?: string }) {
  const t = notice[tone];
  const Icon = t.icon;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("mb-4 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs", t.className, className)}>
      {icon === true ? <Icon className="size-4 shrink-0" /> : icon || null}
      <span>{children}</span>
    </div>
  );
}

/** Inline result under a form's fields. */
export function FormMessage({ tone, children }: { tone: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("rounded-md px-3 py-2.5 text-xs", tone === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>
      {children}
    </p>
  );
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

/** Shown on employee pages when the login has no employee record yet. */
export function NotLinked() {
  return (
    <Card>
      <EmptyState icon={<Users className="size-5" />} title="Your employee profile isn't linked yet" detail="Ask your manager to link your login to your employee record." />
    </Card>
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
