"use client";

import { LocateFixed, MapPin, MapPinOff, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { SiteMap } from "@/components/maps/site-map";
import { Avatar, Badge, buttonClass, Card, cn } from "@/components/ui";
import type { ClockAction, ClockState } from "@/lib/attendance/clock";
import { clockPunch } from "./actions";

type Reading = { lat: number; lng: number; accuracy: number; distance: number; inside: boolean };

export type ClockPanelProps = {
  employee: { name: string; code: string; photoUrl: string | null; team: string | null; jobTitle: string | null };
  /** When off, punches outside the radius are recorded and flagged for the manager instead of refused. */
  restrictToRadius: boolean;
  site: { id: string; name: string; address: string | null; lat: number; lng: number; radiusM: number };
  shift: { start: string; end: string; startMs: number; endMs: number; breakMinutes: number } | null;
  state: ClockState;
  actions: ClockAction[];
  /** Worked minutes before the current open interval, plus when that interval (if any) started. */
  workedBeforeMin: number;
  openSinceMs: number | null;
  breakMin: number;
  /** Server time when the page rendered, so the first render matches on server and client. */
  nowMs: number;
  /** Rendered under the attendance card (today's punches). */
  children?: React.ReactNode;
};

const actionLabel: Record<ClockAction, string> = { in: "Clock in", break_start: "Start break", break_end: "End break", out: "Clock out" };
const stateBadge: Record<ClockState, [string, "success" | "warning" | "neutral"]> = { working: ["On shift", "success"], on_break: ["On break", "warning"], off: ["Not clocked in", "neutral"] };

// Same rule as the server (lib/clock.ts), for the live hint only; the server decides.
function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371_000 * Math.asin(Math.sqrt(h));
}
const fmtDur = (min: number) => `${Math.floor(min / 60)} h ${String(Math.floor(min % 60)).padStart(2, "0")} min`;

/** EW2 / EW3: read the browser location at the tap, show it against the site boundary, record the punch. */
export function ClockPanel(p: ClockPanelProps) {
  const router = useRouter();
  const [reading, setReading] = useState<Reading | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(p.nowMs);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const locate = () =>
    new Promise<Reading>((resolve, reject) => {
      if (!("geolocation" in navigator)) return reject(new Error("This browser can't share your location. Use the site terminal instead."));
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocating(false);
          const r = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
          const distance = Math.round(distanceM(r, p.site));
          const next = { ...r, distance, inside: r.accuracy <= 100 && distance <= p.site.radiusM + Math.min(r.accuracy, 50) };
          setReading(next);
          resolve(next);
        },
        (err) => {
          setLocating(false);
          reject(
            new Error(
              err.code === err.PERMISSION_DENIED
                ? "Location is blocked for this site in your browser. Allow location in the address bar's site settings, then refresh."
                : "We couldn't get your location. Check that location services are on, then try again.",
            ),
          );
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
      );
    });

  const refresh = () => {
    setError(null);
    setNotice(null);
    locate().catch((e: Error) => setError(e.message));
  };

  const punch = (type: ClockAction) => {
    setError(null);
    setNotice(null);
    start(async () => {
      try {
        // Always read a fresh location at the moment of the tap.
        const r = await locate();
        const res = await clockPunch({ type, siteId: p.site.id, lat: r.lat, lng: r.lng, accuracy: r.accuracy });
        if (!res.ok) return setError(res.error);
        setNotice(
          `${actionLabel[type]} recorded at ${new Date().toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Australia/Sydney" })}${res.distance !== null ? `, ${res.distance} m from ${p.site.name}` : ""}.${res.warning ? ` ${res.warning}` : ""}`,
        );
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      }
    });
  };

  const worked = p.workedBeforeMin + (p.openSinceMs && p.state === "working" ? Math.max(0, (now - p.openSinceMs) / 60_000) : 0);
  const progress = p.shift ? Math.min(1, Math.max(0, (now - p.shift.startMs) / (p.shift.endMs - p.shift.startMs))) : 0;
  const outside = reading && !reading.inside && p.restrictToRadius;
  const [badge, tone] = stateBadge[p.state];

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="grid gap-4">
        <Card className="p-5">
          <div className="flex items-center gap-3">
            <Avatar name={p.employee.name} src={p.employee.photoUrl} size={36} />
            <div>
              <p className="text-[13px] font-semibold text-ink">{p.employee.name}</p>
              <p className="text-[11px] text-subtle">{[p.employee.code, p.employee.team, p.employee.jobTitle].filter(Boolean).join(" · ")}</p>
            </div>
            <span className="flex-1" />
            <Badge tone={tone}>{badge}</Badge>
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
            <p className="text-[34px] leading-10 font-semibold tracking-tight text-navy">{p.shift ? `${p.shift.start}–${p.shift.end}` : "No shift today"}</p>
            <p className="text-right text-xs text-subtle">
              {p.shift ? "Today’s rostered shift" : "You can still clock in if your manager asked you to work"}
              <span className="block text-[11px] text-faint">Australia/Sydney</span>
            </p>
          </div>
          <div className="mt-4 h-1.5 rounded-full bg-canvas">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
          <div className="mt-5 flex flex-wrap items-end gap-x-10 gap-y-4">
            <div>
              <p className="text-xs text-subtle">Worked</p>
              <p className="text-[15px] font-semibold text-ink">{fmtDur(worked)}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">{p.breakMin ? "Break taken" : "Unpaid break"}</p>
              <p className="text-[15px] font-semibold text-ink">{p.breakMin ? `${Math.round(p.breakMin)} min` : p.shift ? `${p.shift.breakMinutes} min` : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Shift ends</p>
              <p className="text-[15px] font-semibold text-ink">{p.shift?.end ?? "—"}</p>
            </div>
            <span className="flex-1" />
            <div className="flex flex-wrap gap-2">
              {p.actions.map((a, i) => (
                <button key={a} onClick={() => punch(a)} disabled={pending || locating || !!outside} className={cn(i === 0 ? buttonClass.primary : buttonClass.secondary, "h-10 min-w-28")}>
                  {pending ? "Checking location…" : actionLabel[a]}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-4 flex gap-2 rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
              <MapPinOff className="size-4 shrink-0" /> {error}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-4 rounded-md bg-success-soft px-3 py-2.5 text-xs text-success">
              {notice}
            </p>
          )}
        </Card>
        {p.children}
      </div>

      <Card className="p-5">
        <div className="flex items-center">
          <h2 className="text-[15px] font-semibold">Your current site</h2>
          <span className="flex-1" />
          <button onClick={refresh} disabled={locating} className="rounded-md p-1.5 text-subtle hover:bg-canvas hover:text-ink" aria-label="Refresh location" title="Refresh location">
            <LocateFixed className={cn("size-4", locating && "animate-pulse")} />
          </button>
        </div>
        <SiteMap site={p.site} me={reading} className="mt-3 h-52 overflow-hidden rounded-lg border border-line" />
        <p className="mt-4 text-lg font-semibold text-navy">{p.site.name}</p>
        <p className="text-xs text-subtle">{p.site.address}</p>
        <div className="mt-4 flex items-start gap-3 border-b border-line-soft pb-4">
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-md",
              !reading ? "bg-canvas text-subtle" : reading.inside ? "bg-success-soft text-success" : "bg-danger-soft text-danger",
            )}
          >
            {reading && !reading.inside ? <MapPinOff className="size-4" /> : <MapPin className="size-4" />}
          </span>
          <span className="text-xs">
            <span className="block text-[13px] font-medium text-ink">
              {locating ? "Getting your location…" : !reading ? "Location not checked yet" : reading.inside ? "Within the site boundary" : "Outside the site boundary"}
            </span>
            <span className="text-subtle">
              {reading && !reading.inside && !p.restrictToRadius ? "You can still clock in; your manager will review the location. " : ""}
              {reading
                ? `${reading.distance} m away · ${p.site.radiusM} m allowed radius · accurate to ${Math.round(reading.accuracy)} m`
                : `Checked when you tap a clock button · ${p.site.radiusM} m allowed radius`}
            </span>
          </span>
        </div>
        <p className="mt-4 flex gap-2.5 text-[11px] leading-4 text-subtle">
          <ShieldCheck className="size-4 shrink-0" /> Location is captured only when you clock in, take a break or clock out. It is never tracked in the background.
        </p>
      </Card>
    </div>
  );
}
