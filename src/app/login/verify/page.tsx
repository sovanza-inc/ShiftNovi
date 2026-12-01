import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import QRCode from "qrcode";
import { Suspense } from "react";
import { AuthLayout, authLinkClass } from "@/components/shell/auth-layout";
import { asSystem } from "@/db";
import { maskEmail, maskPhone } from "@/lib/auth/mfa";
import { otpauthUrl } from "@/lib/auth/totp";
import { latestMessage, showDevCodes } from "@/lib/messaging";
import { pendingChallenge } from "../actions";
import { ChooseMethod, CodeForm } from "./verify-forms";

export const metadata: Metadata = { title: "Verify your sign-in" };

/** A2: admins confirm sign-in by SMS, email code or authenticator app. */
export default function VerifyPage() {
  return (
    <Suspense fallback={<AuthLayout title="Verify your sign-in">{null}</AuthLayout>}>
      <Verify />
    </Suspense>
  );
}

async function Verify() {
  await connection();
  const p = await pendingChallenge();
  if (!p) redirect("/login?expired=1");
  const { ch } = p;
  const c = ch.challenge;
  const subtitle = <>Admin access{ch.workspace && <> · {ch.workspace}</>}</>;
  const back = (
    <Link href="/login" className={`${authLinkClass} mt-5`}>
      ← Back to sign in
    </Link>
  );

  if (!c.method) {
    return (
      <AuthLayout title="Verify your sign-in" subtitle={subtitle}>
        <p className="mb-4 text-sm text-ink">Choose how you would like to receive your verification code.</p>
        <ChooseMethod available={ch.available} preferred={ch.user.lastMethod ?? (ch.user.hasAuthenticator ? "totp" : null)} phone={ch.phone ? maskPhone(ch.phone) : null} />
        {back}
      </AuthLayout>
    );
  }

  // Authenticator enrolment: scan the QR code, then confirm one code before the secret is saved.
  if (c.method === "totp" && c.pendingSecret) {
    const url = otpauthUrl(c.pendingSecret, ch.user.email);
    const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 168 });
    return (
      <AuthLayout title="Set up your authenticator" subtitle={subtitle}>
        <ol className="mb-4 grid list-decimal gap-1 pl-5 text-sm text-ink">
          <li>Open Google Authenticator or Microsoft Authenticator and add an account.</li>
          <li>Scan this code, or enter the key by hand.</li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        <div className="mb-5 flex items-center gap-5 rounded-lg border border-line p-4">
          <span className="block size-[168px] shrink-0" dangerouslySetInnerHTML={{ __html: svg }} />
          <span className="min-w-0 text-xs text-subtle">
            Setup key
            <code data-testid="totp-secret" className="mt-1 block font-mono text-[13px] break-all text-ink">
              {c.pendingSecret.match(/.{1,4}/g)!.join(" ")}
            </code>
          </span>
        </div>
        <CodeForm canResend={false} />
        {back}
      </AuthLayout>
    );
  }

  const where = c.method === "sms" ? `your mobile ${ch.phone ? maskPhone(ch.phone) : ""}` : c.method === "email" ? maskEmail(ch.user.email) : "your authenticator app";
  // Development only: email and SMS aren't connected, so show the code that would have been sent.
  const devCode = showDevCodes() && c.method !== "totp" ? await asSystem(async (tx) => (await latestMessage(tx, ch.user.id, "mfa_code"))?.body.match(/\b\d{6}\b/)?.[0] ?? null) : null;
  return (
    <AuthLayout title="Enter your code" subtitle={subtitle}>
      <p className="mb-4 text-sm text-ink">{c.method === "totp" ? "Enter the 6-digit code from your authenticator app." : `We sent a 6-digit code to ${where}. It expires in 10 minutes.`}</p>
      {devCode && (
        <p className="mb-4 rounded-lg border border-dashed border-warning/40 bg-warning-soft px-3 py-2.5 text-xs text-warning">
          Development only: {c.method === "sms" ? "SMS" : "email"} isn&apos;t connected yet, so the code is shown here: <strong data-testid="dev-code">{devCode}</strong>
        </p>
      )}
      <CodeForm canResend={c.method !== "totp"} />
      {back}
    </AuthLayout>
  );
}
