import Image from "next/image";
import { cn } from "@/components/ui";

/**
 * Approved ShiftNovi logo, exported from Figma ("ShiftNovi / Approved asset / *").
 * Sized by height only; self-start + object-contain stop flex parents from stretching it.
 */
export function Logo({ reversed = false, white = false, className }: { reversed?: boolean; white?: boolean; className?: string }) {
  return (
    <Image
      // white: all-white version for the bright-blue sign-in panel (made from the reversed logo's shape).
      src={white ? "/brand/logo-white.png" : reversed ? "/brand/logo-reversed.png" : "/brand/logo-primary.png"}
      alt="ShiftNovi"
      width={705}
      height={207}
      priority
      className={cn("h-9 w-auto max-w-none shrink-0 self-start object-contain", className)}
    />
  );
}

export function LogoMark({ className }: { className?: string }) {
  return <Image src="/brand/mark.png" alt="" width={192} height={247} className={cn("h-8 w-auto max-w-none shrink-0 object-contain", className)} />;
}
