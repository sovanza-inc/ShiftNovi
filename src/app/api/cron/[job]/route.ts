import { timingSafeEqual } from "node:crypto";
import { asSystem } from "@/db";
import { runApplyPayRates } from "@/lib/jobs/apply-pay-rates";
import { runDocumentReminders } from "@/lib/jobs/document-reminders";
import { runPurgeLocations } from "@/lib/jobs/purge-locations";

const JOBS = { "document-reminders": runDocumentReminders, "purge-locations": runPurgeLocations, "apply-pay-rates": runApplyPayRates } as const;

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Daily maintenance jobs for a host that calls URLs instead of running scripts (Vercel Cron, a hosted scheduler).
 * `GET /api/cron/document-reminders`, `/api/cron/purge-locations` or `/api/cron/apply-pay-rates` with `Authorization: Bearer <CRON_SECRET>`.
 * With no CRON_SECRET set the jobs are switched off, so a missing setting never leaves them open.
 */
export async function GET(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || secret.length < 16 || !same(given, secret)) return new Response("Not found", { status: 404 });
  const { job } = await params;
  if (!(job in JOBS)) return new Response("Not found", { status: 404 });
  const lines = await asSystem((tx) => JOBS[job as keyof typeof JOBS](tx));
  return Response.json({ job, ok: true, lines }, { headers: { "Cache-Control": "no-store" } });
}
