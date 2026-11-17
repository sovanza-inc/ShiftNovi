"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

type Props = {
  site: { lat: number; lng: number; radiusM: number };
  /** The employee's last reading, if any. */
  me?: { lat: number; lng: number; inside: boolean } | null;
  className?: string;
};

/**
 * Site boundary map (EW2 / EW3 / O2) on OpenStreetMap tiles via Leaflet.
 * Leaflet touches `window`, so it is imported inside the effect and never runs on the server.
 */
export function SiteMap({ site, me, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<import("leaflet").Map | null>(null);
  const meLayer = useRef<import("leaflet").Layer | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !el.current || map.current) return;
      const m = L.map(el.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false }).setView([site.lat, site.lng], 16);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(m);
      L.circle([site.lat, site.lng], { radius: site.radiusM, color: "#0077ff", weight: 2, fillColor: "#0077ff", fillOpacity: 0.12 }).addTo(m);
      L.marker([site.lat, site.lng], {
        icon: L.divIcon({
          className: "",
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          html: '<span style="display:flex;width:30px;height:30px;border-radius:999px;background:#092d72;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3);align-items:center;justify-content:center"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/></svg></span>',
        }),
        interactive: false,
      }).addTo(m);
      map.current = m;
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, [site.lat, site.lng, site.radiusM]);

  useEffect(() => {
    (async () => {
      const L = await import("leaflet");
      const m = map.current;
      if (!m) return;
      meLayer.current?.remove();
      meLayer.current = null;
      if (!me) return;
      const dot = L.circleMarker([me.lat, me.lng], { radius: 7, color: "#fff", weight: 3, fillColor: me.inside ? "#0077ff" : "#dc2626", fillOpacity: 1 }).addTo(m);
      meLayer.current = dot;
      m.fitBounds(L.latLngBounds([[site.lat, site.lng], [me.lat, me.lng]]).pad(0.6), { maxZoom: 16 });
    })();
  }, [me, site.lat, site.lng]);

  return <div ref={el} className={className} role="img" aria-label="Map of the site boundary" />;
}
