"use client";

import { Bell, Building2, CalendarDays, ChevronDown, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { breadcrumb } from "@/lib/nav";
import { Logo } from "@/components/shell/logo";
import { Sidebar, type SidebarProps } from "@/components/shell/sidebar";
import { Avatar } from "@/components/ui";

type TopBarProps = {
  periodLabel?: string;
  sites?: { id: string; name: string }[];
  showFilters?: boolean;
  bellHref?: string;
  unread?: number;
  /** Top-right account menu (staff): Billing, Users, Integrations, Settings. */
  account?: { name: string; photoUrl?: string | null; items: { href: string; label: string }[] };
};

/**
 * Application chrome (Figma D1): 224px navy column with the logo header and sidebar, a 64px top bar,
 * and page content. Below 1024px the sidebar becomes a slide-in drawer.
 */
export function AppFrame({ sidebar, topBar, children }: { sidebar: Omit<SidebarProps, "onNavigate">; topBar: TopBarProps; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen lg:pl-56">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col bg-navy lg:flex">
        <BrandHeader />
        <div className="min-h-0 flex-1">
          <Sidebar {...sidebar} />
        </div>
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button className="absolute inset-0 bg-ink/40" aria-label="Close navigation" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-navy shadow-xl">
            <div className="flex items-center justify-between pr-3">
              <BrandHeader />
              <button className="rounded-md p-2 text-side-text hover:text-white" aria-label="Close navigation" onClick={() => setOpen(false)}>
                <X className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <Sidebar {...sidebar} onNavigate={() => setOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center gap-4 bg-canvas/95 px-4 backdrop-blur sm:px-7">
        <button className="-ml-1 rounded-md p-2 text-ink lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}>
          <Menu className="size-5" />
        </button>
        <Suspense fallback={<div className="flex-1" />}>
          <TopBar {...topBar} />
        </Suspense>
      </header>
      <main className="px-4 pt-2 pb-10 sm:px-7">{children}</main>
    </div>
  );
}

function BrandHeader() {
  return (
    <Link href="/" className="flex h-16 shrink-0 items-center px-[22px]" aria-label="ShiftNovi home">
      <Logo reversed className="h-[46px] self-center" />
    </Link>
  );
}

/** Figma "V3 / Top bar": breadcrumb, quick search, pay period, site filter, notifications. */
function TopBar({ periodLabel, sites = [], showFilters = true, bellHref = "/notifications", unread = 0, account }: TopBarProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const siteId = params.get("site") ?? "";
  const siteName = sites.find((s) => s.id === siteId)?.name;
  const crumb = breadcrumb(pathname);

  function chooseSite(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("site", id);
    else next.delete("site");
    router.push(`${pathname}${next.size ? `?${next}` : ""}`);
  }

  return (
    <>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2.5 text-xs leading-4">
        <span className="truncate text-ink">{crumb.section}</span>
        {(crumb.page || showFilters) && (
          <>
            <span className="text-[#69788d]">/</span>
            <span className="truncate font-medium text-ink">{crumb.page ?? siteName ?? "All sites"}</span>
          </>
        )}
      </nav>
      <span className="flex-1" />
      {showFilters && (
        <>
          <form action="/people" className="hidden h-9 w-[280px] items-center gap-2 rounded-md bg-canvas px-2 md:flex">
            <Search className="size-5 shrink-0 text-subtle" strokeWidth={1.75} />
            <input
              name="q"
              placeholder="Search people, sites, reports"
              aria-label="Search people"
              className="min-w-0 flex-1 bg-transparent text-[11px] text-ink outline-none placeholder:text-[#69788d]"
            />
            <kbd className="flex h-5 items-center rounded-[3px] border border-line bg-white px-1 text-[10px] font-medium text-ink">⌘K</kbd>
          </form>
          {periodLabel && (
            <span className="hidden h-9 items-center gap-2 rounded-md border border-line bg-white px-2 text-xs font-medium text-ink sm:flex">
              <CalendarDays className="size-5 text-subtle" strokeWidth={1.75} />
              {periodLabel}
            </span>
          )}
          {sites.length > 0 && (
            <label className="flex h-9 items-center gap-2 rounded-md border border-line bg-white pl-2 text-xs font-medium text-ink">
              <Building2 className="size-5 text-subtle" strokeWidth={1.75} />
              <select value={siteId} onChange={(e) => chooseSite(e.target.value)} aria-label="Filter by site" className="h-full cursor-pointer appearance-none bg-transparent pr-3 outline-none">
                <option value="">All sites</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {!showFilters && <span className="hidden text-[11px] text-subtle sm:inline">Australia/Sydney</span>}
      <Link href={bellHref} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative flex size-10 items-center justify-center rounded-md text-ink hover:bg-white">
        <Bell className="size-5" strokeWidth={1.75} />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] leading-none font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Link>
      {account && <AccountMenu {...account} />}
    </>
  );
}

/** Avatar menu in the top-right corner. A <details> element, so it opens without extra state and closes on navigation. */
function AccountMenu({ name, photoUrl, items }: NonNullable<TopBarProps["account"]>) {
  const pathname = usePathname();
  return (
    <details key={pathname} className="relative">
      <summary
        className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-md px-1.5 text-xs font-medium text-ink hover:bg-white [&::-webkit-details-marker]:hidden"
        aria-label="Account menu"
      >
        <Avatar name={name} src={photoUrl} size={28} />
        <span className="hidden max-w-32 truncate md:inline">{name}</span>
        <ChevronDown className="size-4 text-subtle" />
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-line bg-white p-1 shadow-lg" role="menu">
        {items.map((i) => (
          <Link key={i.href} href={i.href} role="menuitem" className="block rounded-md px-3 py-2 text-[13px] text-ink hover:bg-canvas">
            {i.label}
          </Link>
        ))}
      </div>
    </details>
  );
}
