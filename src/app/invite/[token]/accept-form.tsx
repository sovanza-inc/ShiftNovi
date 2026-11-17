"use client";

import { useActionState } from "react";
import { buttonClass, fieldClass, FormMessage } from "@/components/ui";
import { acceptInvite, type AcceptState } from "./actions";

export function AcceptForm({ token, name, email, hasAccount }: { token: string; name: string; email: string; hasAccount: boolean }) {
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptInvite.bind(null, token), {});
  return (
    <form action={action} className="grid gap-4">
      <label className="grid gap-1.5 text-xs text-ink">
        Email
        <input value={email} readOnly className={`${fieldClass} bg-canvas text-subtle`} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        Your name
        <input name="name" defaultValue={name} required autoComplete="name" className={fieldClass} />
      </label>
      <label className="grid gap-1.5 text-xs text-ink">
        {hasAccount ? "Your ShiftNovi password" : "Choose a password"}
        <input name="password" type="password" required minLength={hasAccount ? 1 : 10} autoComplete={hasAccount ? "current-password" : "new-password"} className={fieldClass} />
        {!hasAccount && <span className="text-[11px] text-subtle">At least 10 characters. A short phrase is easier to remember.</span>}
      </label>
      {!hasAccount && (
        <label className="grid gap-1.5 text-xs text-ink">
          Confirm password
          <input name="confirm" type="password" required autoComplete="new-password" className={fieldClass} />
        </label>
      )}
      {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
      <button type="submit" disabled={pending} className={`${buttonClass.primary} h-11`}>
        {pending ? "Joining…" : "Accept invite"}
      </button>
    </form>
  );
}
