import { Briefcase, Building, GraduationCap, HardHat, Heart, QrCode, User } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BackLink, buttonClass, Card } from "@/components/ui";
import { requireRole } from "@/lib/auth/session";
import { isPersonType, PERSON_TYPES, type PersonType } from "@/lib/people/rules";

export const metadata = { title: "Add person" };

const icons: Record<PersonType, typeof User> = { employee: User, contractor: HardHat, labour_hire: Building, intern: Briefcase, student: GraduationCap, volunteer: Heart, visitor: QrCode };

/** Add Person, step 1 (PDF p.10): choose the person type. It's locked on the profile afterwards. */
export default async function AddPersonPage({ searchParams }: PageProps<"/people/new">) {
  await requireRole("manager");
  const sp = await searchParams;
  if (typeof sp.type === "string" && isPersonType(sp.type)) redirect(`/people/new/${sp.type}`);

  return (
    <>
      <BackLink href="/people">People</BackLink>
      <Card className="mx-auto max-w-3xl p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Add Person</h1>
        <p className="mt-1 text-[13px] text-subtle">Choose the type of person you want to add.</p>
        <form className="mt-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(PERSON_TYPES) as PersonType[]).map((k, i) => {
              const Icon = icons[k];
              return (
                <label
                  key={k}
                  className="relative flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-line p-4 text-center hover:border-primary/50 has-checked:border-primary has-checked:bg-pale/60 has-checked:ring-1 has-checked:ring-primary"
                >
                  <input type="radio" name="type" value={k} defaultChecked={i === 0} className="peer sr-only" />
                  <Icon className="size-7 text-primary" strokeWidth={1.5} />
                  <span className="text-[14px] font-semibold text-ink">{PERSON_TYPES[k].label}</span>
                  <span className="text-[11px] leading-4 text-subtle">{PERSON_TYPES[k].hint}</span>
                </label>
              );
            })}
          </div>
          <div className="mt-6 flex justify-end gap-2 border-t border-line-soft pt-5">
            <Link href="/people" className={buttonClass.secondary}>
              Cancel
            </Link>
            <button className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-[13px] font-medium text-white hover:bg-primary/90">Continue →</button>
          </div>
        </form>
      </Card>
    </>
  );
}
