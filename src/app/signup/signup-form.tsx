"use client";

import Link from "next/link";
import { useActionState } from "react";
import { authButtonClass, authInputClass, authLinkClass } from "@/components/shell/auth-layout";
import { PasswordInput } from "@/components/shell/password-input";
import { cn } from "@/components/ui";
import { createAccount, type SignupState } from "./actions";
import { REFERRAL_SOURCES } from "./options";

function Labeled({ label, error, children, optional }: { label: string; error?: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <label className="grid gap-1.5 text-xs text-ink">
      <span>
        {label}
        {optional && <span className="text-subtle"> (optional)</span>}
      </span>
      {children}
      {error && <span className="text-[11px] text-danger">{error}</span>}
    </label>
  );
}

export function SignupForm() {
  const [state, action, pending] = useActionState<SignupState, FormData>(createAccount, {});
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const err = (k: string) => cn(authInputClass, fe[k] && "border-danger");
  // key: re-mount with the returned values after an error (React resets uncontrolled forms after an action).
  return (
    <form key={JSON.stringify(v)} action={action} className="grid gap-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <Labeled label="First name" error={fe.firstName}>
          <input name="firstName" autoComplete="given-name" required defaultValue={v.firstName} className={err("firstName")} />
        </Labeled>
        <Labeled label="Last name" error={fe.lastName}>
          <input name="lastName" autoComplete="family-name" required defaultValue={v.lastName} className={err("lastName")} />
        </Labeled>
      </div>
      <Labeled label="Email address" error={fe.email}>
        <input name="email" type="email" autoComplete="email" required defaultValue={v.email} placeholder="you@company.com.au" className={err("email")} />
      </Labeled>
      <Labeled label="Password" error={fe.password}>
        <PasswordInput name="password" autoComplete="new-password" required minLength={10} placeholder="At least 10 characters" className={err("password")} />
      </Labeled>
      <Labeled label="Where did you hear about us?" optional>
        <select name="referral" defaultValue={v.referral ?? ""} className={authInputClass}>
          <option value="">Select an option</option>
          {Object.entries(REFERRAL_SOURCES).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </Labeled>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${authButtonClass} mt-1`}>
        {pending ? "Creating account…" : "Create account"}
      </button>
      <Link href="/login" className={authLinkClass}>
        Back to sign in
      </Link>
    </form>
  );
}
