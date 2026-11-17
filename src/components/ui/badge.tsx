import { cn } from "./utils";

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
