import { cn } from "./utils";

/** Data table primitives matching the Figma table widgets: pale header, hairline rows, horizontal scroll on small screens. */
export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-xs whitespace-nowrap", className)}>{children}</table>
    </div>
  );
}

export function THead({ children }: { children: React.ReactNode }) {
  return (
    <thead>
      <tr className="bg-table-head text-left text-[10px] leading-4 text-faint">{children}</tr>
    </thead>
  );
}

export function Th({ children, className, numeric }: { children?: React.ReactNode; className?: string; numeric?: boolean }) {
  return <th className={cn("h-10 px-3 font-medium first:pl-4 last:pr-4", numeric && "text-right", className)}>{children}</th>;
}

export function Tr({ children, className }: { children: React.ReactNode; className?: string }) {
  return <tr className={cn("border-b border-line-soft last:border-0", className)}>{children}</tr>;
}

export function Td({ children, className, numeric }: { children?: React.ReactNode; className?: string; numeric?: boolean }) {
  return <td className={cn("h-12 px-3 text-[13px] text-ink first:pl-4 last:pr-4", numeric && "text-right tabular-nums", className)}>{children}</td>;
}

/** "Showing 5 records" strip under a table. */
export function TableFooter({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-line-soft px-4 py-3 text-[11px] text-subtle">
      <span>{children}</span>
      <span className="flex-1" />
      {aside}
    </div>
  );
}
