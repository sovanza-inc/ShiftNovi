/** Figma button styles. Apply to <button>, <Link> or <a> so links and buttons look the same. */
export const buttonClass = {
  primary: "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-navy px-4 text-[13px] font-medium text-white hover:bg-navy/90 disabled:opacity-60",
  secondary: "inline-flex h-9 items-center justify-center gap-2 rounded-md border border-line bg-white px-3.5 text-[13px] font-medium text-ink hover:bg-canvas disabled:opacity-60",
  danger: "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-danger px-4 text-[13px] font-medium text-white hover:bg-danger/90 disabled:opacity-60",
  ghostDanger: "inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-[13px] font-medium text-danger hover:bg-danger-soft disabled:opacity-60",
  link: "inline-flex items-center gap-1.5 text-xs font-medium text-navy hover:text-primary",
  /** Small table-row action. */
  row: "inline-flex h-8 items-center justify-center gap-2 rounded-md border border-line bg-white px-3 text-xs font-medium text-ink hover:bg-canvas disabled:opacity-60",
};
