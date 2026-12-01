"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState } from "react";
import { authButtonClass, authInputClass, authLinkClass } from "@/components/shell/auth-layout";
import { PasswordInput } from "@/components/shell/password-input";
import { login, type LoginState } from "./actions";

const notices: Record<string, string> = {
  expired: "Your verification step timed out. Sign in again.",
  locked: "Too many incorrect codes. Sign in again to get a new one.",
  joined: "You've joined the workspace. Sign in to continue; admins confirm sign-in with a code.",
};

/** Carries ?next= through sign-in and shows why the user was sent back here. Isolated so the form itself is never swapped out. */
function FromQuery() {
  const sp = useSearchParams();
  const notice = Object.keys(notices).find((k) => sp.has(k));
  return (
    <>
      <input type="hidden" name="next" value={sp.get("next") ?? ""} />
      {notice && <p className="rounded-lg bg-pale px-3 py-2.5 text-sm text-ink">{notices[notice]}</p>}
    </>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});

  return (
    <form action={action} className="grid gap-4">
      <Suspense fallback={null}>
        <FromQuery />
      </Suspense>
      <label className="grid gap-2 text-xs text-ink">
        Work email
        <input name="email" type="email" autoComplete="email" required defaultValue={state.email} placeholder="you@company.com.au" className={authInputClass} />
      </label>
      <label className="grid gap-2 text-xs text-ink">
        Password
        <PasswordInput name="password" autoComplete="current-password" required className={authInputClass} />
      </label>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${authButtonClass} mt-1`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="mt-2 text-sm text-subtle">
        <span className="font-medium text-ink">Forgot password?</span> Ask your workspace admin to send a reset link.
      </p>
      <p className="text-sm text-subtle">
        New to ShiftNovi?{" "}
        <Link href="/signup" className={authLinkClass}>
          Create an account
        </Link>
      </p>
    </form>
  );
}
