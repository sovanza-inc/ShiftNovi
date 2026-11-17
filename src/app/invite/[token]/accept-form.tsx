"use client";

import { useActionState } from "react";
import { buttonClass } from "@/components/ui";
import { acceptInvite, type AcceptState } from "./actions";

const field = "h-11 w-full rounded-md border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/15";

export function AcceptForm({ token, name, email, hasAccount }: { token: string; name: string; email: string; hasAccount: boolean }) {
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvite.bind(null, token), {});
  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1.5 text-xs text-ink">
        Email
        <input value={email} readOnly className={`${field} bg-canvas text-subtle`} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        Your name
        <input name="name" defaultValue={name} required autoComplete="name" className={field} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        {hasAccount ? "Your ShiftNovi password" : "Choose a password"}
        <input name="password" type="password" required minLength={hasAccount ? 1 : 10} autoComplete={hasAccount ? "current-password" : "new-password"} className={field} />
        {!hasAccount && <span className="text-[11px] text-subtle">At least 10 characters. A short phrase is easier to remember.</span>}
      </label>
      {!hasAccount && (
        <label className="grid gap-1.5 text-xs text-ink">
          Confirm password
          <input name="confirm" type="password" required autoComplete="new-password" className={field} />
        </label>
      )}
      {state.error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2.5 text-xs text-danger">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} h-11`}>
        {pending ? "Joining…" : "Accept invite"}
      </button>
    </form>
  );
}
