import { Nfc, ScanFace, Smartphone } from "lucide-react";
import { Logo } from "@/components/shell/logo";
import type { PlanCode } from "@/lib/nav";

export const PLAN_ICON: Record<PlanCode, typeof Nfc> = { nfc: Nfc, mobile: Smartphone, zkteco: ScanFace };

/** Light page frame for plan selection, set-up and checkout (W2–W6a mockups): logo header, soft blue wash. */
export function SignupFrame({ product, children }: { product?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-linear-to-b from-[#eef7ff] via-white to-white">
      <header className="mx-auto flex max-w-[1160px] items-center gap-4 px-6 pt-8">
        <Logo className="h-9" />
        {product && (
          <>
            <span className="h-6 w-px bg-line" />
            <span className="flex items-center gap-2 text-[17px] font-semibold text-auth-button">{product}</span>
          </>
        )}
      </header>
      <div className="mx-auto max-w-[1160px] px-6 pt-6 pb-16">{children}</div>
    </main>
  );
}

/** One row of a set-up panel: icon, title + detail, control on the right. */
export function SetupRow({ icon, title, detail, children }: { icon: React.ReactNode; title: string; detail?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line-soft bg-[#f6fbff] px-4 py-3">
      <span className="text-auth-button">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        {detail && <span className="block text-xs text-subtle">{detail}</span>}
      </span>
      {children}
    </div>
  );
}
