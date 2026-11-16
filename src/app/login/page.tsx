import { CalendarDays, CircleCheck, FileCheck2, ScanFace } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { Logo } from "@/components/logo";
import { Avatar } from "@/components/ui";
import { HOME_COOKIE, HOME_PATHS } from "@/lib/home-cookie";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const features = [
  {
    icon: CalendarDays,
    title: "Plan with clarity",
    text: "Build and publish rosters for every site.",
  },
  {
    icon: ScanFace,
    title: "Capture attendance",
    text: "Keep clock events and verification evidence together.",
  },
  {
    icon: FileCheck2,
    title: "Review with confidence",
    text: "Check exceptions before approving hours.",
  },
];

/** Figma A1: navy brand panel with product preview, sign-in form on white. */
export default function LoginPage() {
  return (
    <main className="grid h-dvh overflow-hidden bg-white lg:grid-cols-[minmax(0,604fr)_minmax(0,836fr)]">
      <section className="hidden h-dvh flex-col overflow-hidden bg-navy px-12 py-10 text-white lg:flex">
        <Logo reversed className="h-11" />
        <div className="flex min-h-0 flex-1 flex-col justify-center py-6">
          <p className="text-[11px] font-medium tracking-[0.12em] text-primary uppercase">
            Workforce management
          </p>
          <h1 className="mt-3 text-[32px] leading-[40px] font-semibold">
            Every shift.
            <br />
            Every hour.
            <br />
            Under control.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-white/75">
            One place to plan work, capture attendance and review the hours that
            matter.
          </p>

          {/* Illustrative product preview (static marketing content). */}
          <div
            aria-hidden
            className="mt-6 hidden max-w-[510px] rounded-xl bg-white p-5 text-ink shadow-xl [@media(min-height:880px)]:block"
          >
            <div className="flex items-center text-sm font-medium">
              Head Office
              <span className="flex-1" />
              <span className="inline-flex h-[22px] items-center gap-1.5 rounded-[5px] bg-success-soft px-2 text-[11px] font-medium text-success">
                <span className="size-1.5 rounded-full bg-current" /> Live
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <p className="text-[11px] text-subtle">Labour hours</p>
                <p className="text-2xl font-semibold text-navy">
                  1,284{" "}
                  <span className="text-xs font-normal text-subtle">
                    / 1,320 h
                  </span>
                </p>
              </div>
              <div>
                <p className="text-[11px] text-subtle">On shift now</p>
                <p className="text-2xl font-semibold text-navy">
                  42{" "}
                  <span className="text-xs font-normal text-subtle">
                    of 48 people
                  </span>
                </p>
              </div>
            </div>
            <div className="mt-2 h-1 rounded-full bg-[#eaf0f5]">
              <div className="h-1 w-[97%] rounded-full bg-primary" />
            </div>
            {[
              [
                "Emma Wilson",
                "/avatars/emma.png",
                "06:00–14:00",
                "Face verified",
              ],
              [
                "Liam Nguyen",
                "/avatars/liam.png",
                "07:00–15:00",
                "Attendance recorded",
              ],
            ].map(([n, p, t, s]) => (
              <div
                key={n}
                className="mt-3 flex items-center gap-3 border-t border-line-soft pt-3 text-xs"
              >
                <Avatar name={n} src={p} />
                <span>
                  <span className="block font-medium">{n}</span>
                  <span className="text-[11px] text-subtle">{t}</span>
                </span>
                <span className="flex-1" />
                <span className="flex items-center gap-1.5 text-[11px] text-subtle">
                  <CircleCheck className="size-4 text-success" /> {s}
                </span>
              </div>
            ))}
          </div>

          <ul className="mt-6 hidden gap-3.5 [@media(min-height:680px)]:grid">
            {features.map((f) => (
              <li key={f.title} className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-primary">
                  <f.icon className="size-4" strokeWidth={1.75} />
                </span>
                <span>
                  <span className="block text-sm font-medium">{f.title}</span>
                  <span className="text-xs text-white/65">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-white/60">
          ShiftNovi · Built for Australian workplaces
        </p>
      </section>

      <section className="flex h-dvh items-center justify-center overflow-y-auto px-6 py-8">
        <div className="w-full max-w-[440px]">
          <div className="mb-8 lg:hidden">
            <Logo className="h-10" />
          </div>
          <h2 className="text-2xl leading-8 font-semibold text-ink">
            Sign in to ShiftNovi
          </h2>
          <p className="mt-2 mb-7 text-sm text-subtle">
            Use your work email and password.
          </p>
          <LoginForm />
          <Suspense fallback={null}>
            <SignedInRedirect />
          </Suspense>
          <p className="mt-8 text-xs text-subtle">
            Hosted in Australia · Secure account access
          </p>
        </div>
      </section>
    </main>
  );
}

// Request-time part: already signed in? Skip the login page.
async function SignedInRedirect() {
  await connection();
  if ((await auth())?.user) {
    const home = (await cookies()).get(HOME_COOKIE)?.value;
    redirect(home && (HOME_PATHS as readonly string[]).includes(home) ? home : "/");
  }
  return null;
}
