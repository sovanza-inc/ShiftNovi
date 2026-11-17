import { cookies } from "next/headers";
import { signOut } from "@/auth";
import { HOME_COOKIE } from "@/lib/auth/home-cookie";
import { Logo } from "@/components/shell/logo";
import { buttonClass, Card } from "@/components/ui";

export default function NoAccess() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md p-8 text-center">
        <Logo className="mx-auto self-center" />
        <h1 className="mt-6 text-xl font-semibold">No workspace yet</h1>
        <p className="mt-2 text-sm text-muted">Your account isn&apos;t part of a ShiftNovi workspace. Ask your employer to invite you.</p>
        <form
          className="mt-6"
          action={async () => {
            "use server";
            (await cookies()).delete(HOME_COOKIE);
            await signOut({ redirectTo: "/login" });
          }}
        >
          <button className={buttonClass.secondary}>Sign out</button>
        </form>
      </Card>
    </main>
  );
}
