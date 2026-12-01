import Image from "next/image";
import { cn } from "./utils";

/** Photo, or initials on pale blue when there's no photo. */
export function Avatar({ name, src, size = 28, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  // Uploaded photos (/files/…) need the visitor's session cookie, so they skip the image optimiser.
  // eslint-disable-next-line @next/next/no-img-element
  if (src?.startsWith("/files/")) return <img src={src} alt="" width={size} height={size} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
  if (src) return <Image src={src} alt="" width={size} height={size} className={cn("shrink-0 rounded-full object-cover", className)} style={{ width: size, height: size }} />;
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-pale text-[11px] font-semibold text-primary", className)} style={{ width: size, height: size }}>
      {initials}
    </span>
  );
}

/** Avatar with a name and a second line, as used in table rows. */
export function PersonCell({ name, sub, src, size = 28 }: { name: string; sub?: React.ReactNode; src?: string | null; size?: number }) {
  return (
    <span className="flex items-center gap-3">
      <Avatar name={name} src={src} size={size} />
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-ink">{name}</span>
        {sub && <span className="block truncate text-[11px] text-subtle">{sub}</span>}
      </span>
    </span>
  );
}
