"use client";

import { CircleHelp } from "lucide-react";
import { useActionState, useState } from "react";
import { SiteMap } from "@/components/site-map";
import { buttonClass, Card } from "@/components/ui";
import { type GeofenceState, saveGeofence } from "../actions";

const field = "h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

/** O2: click the map to move the centre; the circle follows the radius as you type. */
export function GeofenceEditor({ site, side }: { site: { id: string; address: string | null; lat: number; lng: number; radiusM: number; budgetHours: number | null }; side: React.ReactNode }) {
  const [state, action, pending] = useActionState<GeofenceState, FormData>(saveGeofence.bind(null, site.id), {});
  const [lat, setLat] = useState(site.lat);
  const [lng, setLng] = useState(site.lng);
  const [radius, setRadius] = useState(site.radiusM);
  const r = Math.min(2000, Math.max(10, radius || 0));

  return (
    <form action={action} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid gap-4">
        <SiteMap
          site={{ lat, lng, radiusM: r }}
          onPick={(a, b) => {
            setLat(a);
            setLng(b);
          }}
          className="h-[440px] overflow-hidden rounded-card border border-line"
        />
        <Card className="p-5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <CircleHelp className="size-4" /> Clock-in boundary
          </p>
          <p className="mt-1.5 text-xs text-subtle">
            Click the map to move the centre to the building’s entrance. Staff can clock in online only inside the circle (unless the radius restriction is off under Privacy &amp; location). Centre: {lat.toFixed(5)}, {lng.toFixed(5)}
          </p>
        </Card>
      </div>
      <Card className="p-6">
        <h2 className="text-[15px] font-semibold">Boundary settings</h2>
        <input type="hidden" name="lat" value={lat} />
        <input type="hidden" name="lng" value={lng} />
        <div className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-xs text-ink">
            Radius (metres)
            <input name="radiusM" type="number" min={50} max={2000} step={10} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className={field} />
            <input type="range" min={50} max={500} step={10} value={Math.min(500, radius)} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Radius slider" className="accent-[#0077ff]" />
            <span className="text-[11px] text-subtle">100–200 m suits most sites. Very small boundaries cause false blocks because phone GPS drifts.</span>
          </label>
          <label className="grid gap-1.5 text-xs text-ink">
            Address
            <input name="address" defaultValue={site.address ?? ""} className={field} />
          </label>
          <label className="grid gap-1.5 text-xs text-ink">
            Labour budget per pay period (hours)
            <input name="budgetHours" type="number" min={0} defaultValue={site.budgetHours ?? ""} className={field} />
          </label>
          {state.error && (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
              {state.error}
            </p>
          )}
          {state.ok && (
            <p role="status" className="rounded-md bg-success-soft px-3 py-2.5 text-xs text-success">
              {state.ok}
            </p>
          )}
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            {pending ? "Saving…" : "Save geofence"}
          </button>
        </div>
        {side}
      </Card>
    </form>
  );
}
