import type { Tone } from "@/components/ui";

export type DeviceHealth = "online" | "delayed" | "offline" | "pending" | "blocked";

/**
 * Terminals poll every 10 s (Delay=10 in the handshake), so silence tells us their state:
 * under 2 min online, under 15 min delayed, otherwise offline.
 */
export function deviceHealth(status: string, lastSeenAt: Date | null): DeviceHealth {
  if (status === "blocked") return "blocked";
  if (!lastSeenAt) return "pending";
  const mins = (Date.now() - lastSeenAt.getTime()) / 60000;
  return mins <= 2 ? "online" : mins <= 15 ? "delayed" : "offline";
}

export const healthTone: Record<DeviceHealth, Tone> = {
  online: "success",
  delayed: "warning",
  offline: "danger",
  pending: "neutral",
  blocked: "danger",
};

export const healthLabel: Record<DeviceHealth, string> = {
  online: "Online",
  delayed: "Delayed",
  offline: "Offline",
  pending: "Waiting for first connection",
  blocked: "Blocked",
};
