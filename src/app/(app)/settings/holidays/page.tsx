import { CalendarDays, Trash2 } from "lucide-react";
import Link from "next/link";
import { ActionForm, Badge, buttonClass, Card, CardHeader, EmptyState, Field, fieldClass, InfoCard, PageHeader } from "@/components/ui";
import { sequential, withTenant } from "@/db";
import { sites } from "@/db/schema";
import { requireRole } from "@/lib/auth/session";
import { ymdIn } from "@/lib/dates";
import { holidaysBetween, REGIONS, STATES } from "@/lib/holidays";
import { fmtDay } from "@/lib/format";
import { asc } from "drizzle-orm";
import { SettingsTabs } from "../tabs";
import { addHoliday, removeHoliday, setSiteRegion, suggestNational } from "./actions";

export const metadata = { title: "Public holidays" };

/** D3 §6: public holiday calendars (national and per state), and which one each site follows. */
export default async function HolidaySettingsPage({ searchParams }: PageProps<"/settings/holidays">) {
  const { active } = await requireRole("admin");
  const sp = await searchParams;
  const thisYear = Number(ymdIn(new Date()).slice(0, 4));
  const asked = Number(typeof sp.year === "string" ? sp.year : "");
  const year = Number.isInteger(asked) && asked >= thisYear - 1 && asked <= thisYear + 3 ? asked : thisYear;
  const [list, siteList] = await withTenant(active.tenantId, async (tx) =>
    sequential([holidaysBetween(tx, `${year}-01-01`, `${year}-12-31`), tx.select({ id: sites.id, name: sites.name, region: sites.holidayRegion }).from(sites).orderBy(asc(sites.name))]),
  );
  const years = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2];

  return (
    <>
      <PageHeader title="Public holidays" meta="The holidays that apply to your sites. They will drive public holiday pay once the award rules are built." />
      <SettingsTabs current="/settings/holidays" role={active.role} />
      <div className="grid max-w-3xl gap-5">
        <InfoCard title="Entered by hand for now">
          There is no official holiday feed connected yet. Add the holidays you observe, or fill in the national ones and check them against your state&rsquo;s calendar. Substitute days for holidays that
          fall on a weekend differ by state, so add those yourself.
        </InfoCard>

        <Card>
          <CardHeader title="Site calendars" />
          <ul className="border-t border-line-soft">
            {siteList.length === 0 && <li className="px-4 py-3 text-xs text-subtle">No sites yet.</li>}
            {siteList.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                <span className="min-w-40 flex-1">{s.name}</span>
                <form action={setSiteRegion.bind(null, s.id)} className="flex items-center gap-2">
                  <select name="region" defaultValue={s.region ?? ""} aria-label={`Holiday calendar for ${s.name}`} className={`${fieldClass} w-60`}>
                    <option value="">National holidays only</option>
                    {Object.entries(STATES).map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button className={buttonClass.secondary}>Save</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title={`Holidays in ${year}`} />
          <div className="flex flex-wrap gap-2 border-t border-line-soft px-4 py-3">
            {years.map((y) => (
              <Link key={y} href={`/settings/holidays?year=${y}`} className={y === year ? buttonClass.primary : buttonClass.secondary}>
                {y}
              </Link>
            ))}
          </div>
          {list.length === 0 ? (
            <EmptyState icon={<CalendarDays className="size-5" />} title={`No holidays listed for ${year}`} detail="Add one below, or fill in the national holidays." />
          ) : (
            <ul className="border-t border-line-soft">
              {list.map((h) => (
                <li key={h.id} className="flex items-center gap-3 border-b border-line-soft px-4 py-2.5 text-[13px] text-ink last:border-0">
                  <span className="w-32 text-xs text-subtle">{fmtDay(h.date)}</span>
                  <span className="flex-1">{h.name}</span>
                  <Badge tone={h.region === "national" ? "info" : "neutral"} dot={false}>
                    {h.region === "national" ? "National" : h.region}
                  </Badge>
                  <form action={removeHoliday.bind(null, h.id)}>
                    <button className={buttonClass.ghostDanger} aria-label={`Remove ${h.name} on ${h.date}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Fill in national holidays" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={suggestNational} submit={`Add national holidays`}>
              <Field label="Year">
                <select name="year" defaultValue={year} className={`${fieldClass} max-w-40`}>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="text-[11px] text-subtle">
                New Year&rsquo;s Day, Australia Day, Good Friday, Easter Monday, Anzac Day, Christmas Day and Boxing Day on their calendar dates. Anything already listed is kept.
              </p>
            </ActionForm>
          </div>
        </Card>

        <Card>
          <CardHeader title="Add a holiday" />
          <div className="border-t border-line-soft p-4">
            <ActionForm action={addHoliday} submit="Add holiday">
              <Field label="Date">
                <input name="date" type="date" className={`${fieldClass} max-w-48`} />
              </Field>
              <Field label="Name">
                <input name="name" maxLength={80} placeholder="e.g. Melbourne Cup Day" className={`${fieldClass} max-w-sm`} />
              </Field>
              <Field label="Applies to">
                <select name="region" className={`${fieldClass} max-w-sm`} defaultValue="national">
                  {Object.entries(REGIONS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </ActionForm>
          </div>
        </Card>
      </div>
    </>
  );
}
