"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useActionState } from "react";
import { buttonClass } from "@/components/ui";
import { login, type LoginState } from "./actions";

const input =
  "h-11 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none placeholder:text-muted focus:border-primary focus:ring-3 focus:ring-primary/15";

/** Carries ?next= through sign-in. Isolated in its own boundary so the form itself is never swapped out. */
function NextField() {
  return <input type="hidden" name="next" value={useSearchParams().get("next") ?? ""} />;
}

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});

  return (
    <form action={action} className="grid gap-4">
      <Suspense fallback={null}>
        <NextField />
      </Suspense>
      <label className="grid gap-2 text-xs text-ink">
        Work email
        <input name="email" type="email" autoComplete="email" required defaultValue={state.email} placeholder="you@company.com.au" className={input} />
      </label>
      <label className="grid gap-2 text-xs text-ink">
        Password
        <input name="password" type="password" autoComplete="current-password" required className={input} />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} mt-1 h-10 text-sm`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="mt-2 text-sm text-subtle">
        <span className="font-medium text-navy">Forgot password?</span> Ask your workspace admin to send a reset link.
      </p>
    </form>
  );
}
