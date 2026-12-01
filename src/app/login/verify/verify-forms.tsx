"use client";

import { KeyRound, Mail, MessageSquareText, ShieldCheck } from "lucide-react";
import { useActionState } from "react";
import { authButtonClass, authInputClass, authLinkClass } from "@/components/shell/auth-layout";
import { cn } from "@/components/ui";
import type { MfaMethod } from "@/db/schema";
import { changeVerifyMethod, chooseVerifyMethod, resendVerifyCode, submitVerifyCode, type VerifyState } from "../actions";

const METHODS: { id: MfaMethod; label: string; detail: string; icon: typeof Mail }[] = [
  { id: "sms", label: "Text message (SMS)", detail: "Get a 6-digit code to your mobile number", icon: MessageSquareText },
  { id: "email", label: "Email verification code", detail: "Get a 6-digit code to your email address", icon: Mail },
  { id: "totp", label: "Authenticator app", detail: "Use a 6-digit code from Google Authenticator or Microsoft Authenticator", icon: ShieldCheck },
];

const Alert = ({ state }: { state: VerifyState }) =>
  state.error ? (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
      {state.error}
    </p>
  ) : state.ok ? (
    <p role="status" className="rounded-lg bg-success-soft px-3 py-2.5 text-sm text-success">
      {state.ok}
    </p>
  ) : null;

/** Three option cards (A2 mockup). Unavailable methods stay visible but disabled, with the reason. */
export function ChooseMethod({ available, preferred, phone }: { available: Record<MfaMethod, boolean>; preferred: MfaMethod | null; phone: string | null }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(chooseVerifyMethod, {});
  const initial = preferred && available[preferred] ? preferred : METHODS.find((m) => available[m.id])?.id;
  return (
    <form action={action} className="grid gap-3">
      {METHODS.map((m) => {
        const off = !available[m.id];
        const reason = off ? (m.id === "sms" && !phone ? "Add a mobile number in Settings → Security to use SMS." : "Not connected yet.") : m.id === "sms" && phone ? `Sent to ${phone}` : null;
        return (
          <label
            key={m.id}
            className={cn(
              "flex cursor-pointer items-center gap-4 rounded-lg border border-line p-4 has-checked:border-auth-button has-checked:bg-auth-button/5 has-checked:ring-2 has-checked:ring-auth-button/20",
              off && "cursor-not-allowed opacity-55",
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-pale text-auth-button">
              <m.icon className="size-5" strokeWidth={1.75} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">{m.label}</span>
              <span className="block text-xs text-subtle">{m.detail}</span>
              {reason && <span className="mt-0.5 block text-[11px] text-subtle">{reason}</span>}
            </span>
            <input type="radio" name="method" value={m.id} defaultChecked={m.id === initial} disabled={off} className="size-5 accent-[#0e9af0]" />
          </label>
        );
      })}
      <Alert state={state} />
      <button type="submit" disabled={pending} className={`${authButtonClass} mt-2`}>
        {pending ? "Sending…" : "Send verification code"}
      </button>
    </form>
  );
}

export function CodeForm({ canResend }: { canResend: boolean }) {
  const [state, action, pending] = useActionState<VerifyState, FormData>(submitVerifyCode, {});
  const [resent, resend, resending] = useActionState<VerifyState, FormData>(resendVerifyCode, {});
  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-4">
        <label className="grid gap-2 text-xs text-ink">
          Verification code
          <input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            placeholder="123456"
            className={cn(authInputClass, "text-center font-mono text-lg tracking-[0.5em]")}
          />
        </label>
        <Alert state={state} />
        <button type="submit" disabled={pending} className={authButtonClass}>
          <KeyRound className="size-4" /> {pending ? "Verifying…" : "Verify and sign in"}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {canResend && (
          <form action={resend}>
            <button disabled={resending} className={authLinkClass}>
              Resend code
            </button>
          </form>
        )}
        <form action={changeVerifyMethod}>
          <button className={authLinkClass}>Try another method</button>
        </form>
      </div>
      <Alert state={resent} />
    </div>
  );
}
