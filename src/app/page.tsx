import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ShellFallback } from "@/components/shell/shell-fallback";
import { getContext, homeFor } from "@/lib/auth/session";

export default function Home() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <RedirectHome />
    </Suspense>
  );
}

async function RedirectHome(): Promise<React.ReactNode> {
  const { user, active } = await getContext();
  if (active) redirect(homeFor(active.role));
  redirect(user.isSuperAdmin ? "/platform" : "/signup/plan");
}
