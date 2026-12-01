import { cn } from "./utils";

/** Text input, select and textarea styling shared by every form. */
export const fieldClass =
  "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15 disabled:bg-canvas disabled:text-subtle [&:is(input,textarea):read-only]:bg-canvas [&:is(input,textarea):read-only]:text-subtle";
export const textareaClass = "w-full rounded-md border border-line bg-white px-3 py-2 text-sm leading-6 text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

/** A labelled control with optional help text under it. */
export function Field({ label, help, children, className }: { label: React.ReactNode; help?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("grid gap-1.5 text-xs text-ink", className)}>
      {label}
      {children}
      {help && <span className="text-[11px] text-subtle">{help}</span>}
    </label>
  );
}

/** Checkbox with a label and an explanation line. */
export function CheckField({ name, label, help, defaultChecked }: { name: string; label: React.ReactNode; help?: React.ReactNode; defaultChecked?: boolean }) {
  return (
    <label className="flex items-start gap-2.5 text-xs text-ink">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-[#092d72]" />
      <span>
        {label}
        {help && <span className="block text-[11px] text-subtle">{help}</span>}
      </span>
    </label>
  );
}

/** Small on/off switch backed by a checkbox, so it posts with the form. */
export function Toggle({ name, defaultChecked, label }: { name: string; defaultChecked?: boolean; label: string }) {
  return (
    <label className="relative inline-flex cursor-pointer items-center">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} aria-label={label} className="peer sr-only" />
      <span className="h-5 w-9 rounded-full bg-line transition peer-checked:bg-navy peer-focus-visible:ring-3 peer-focus-visible:ring-primary/30" />
      <span className="absolute left-0.5 size-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
    </label>
  );
}
