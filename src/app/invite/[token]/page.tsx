import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/shell/logo";
import { buttonClass } from "@/components/ui";
import { AcceptForm } from "./accept-form";
import { connection } from "next/server";
import { findInvite } from "@/lib/auth/invites";

export const metadata: Metadata = { title: "Accept invite" };

const roleText = { admin: "an admin", manager: "a manager", employee: "a team member" } as const;

/** Figma A5: accept a team invitation and set a password. */
export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md">
        <Logo className="mx-auto mb-8 h-10" />
        <div className="rounded-card border border-line bg-white p-8 shadow-[0_1px_2px_rgba(0,26,66,0.03)]">
          <Suspense fallback={<div aria-busy="true" className="h-72 animate-pulse rounded-md bg-canvas" />}>
            <Invite params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const found = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await findInvite(token) : null;
  if (!found) {
    return (
      <div className="text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-warning-soft text-warning">
          <CircleAlert className="size-5" />
        </span>
        <h1 className="mt-4 text-xl font-semibold">This invite isn’t valid</h1>
        <p className="mt-2 text-sm text-subtle">It may have expired, been used already, or been revoked. Ask your workspace admin to send a new one.</p>
        <Link href="/login" className={`${buttonClass.secondary} mt-6`}>
          Go to sign in
        </Link>
      </div>
    );
  }
  return (
    <>
      <h1 className="text-xl font-semibold">Join {found.tenantName}</h1>
      <p className="mt-1.5 mb-6 text-sm text-subtle">
        You’ve been invited as {roleText[found.invite.role]}. {found.hasAccount ? "Confirm your password to add this workspace to your login." : "Set a password to finish."}
      </p>
      <AcceptForm token={token} name={found.invite.name} email={found.invite.email} hasAccount={found.hasAccount} />
    </>
  );
}
