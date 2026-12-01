import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { auth } from "@/auth";
import { AuthLayout } from "@/components/shell/auth-layout";
import { HOME_COOKIE, HOME_PATHS } from "@/lib/auth/home-cookie";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

/** A1: bright-blue brand panel with product preview, sign-in form on white. */
export default function LoginPage() {
  return (
    <AuthLayout title="Sign in to ShiftNovi" subtitle="Use your work email and password.">
      <LoginForm />
      <Suspense fallback={null}>
        <SignedInRedirect />
      </Suspense>
    </AuthLayout>
  );
}

// Request-time part: already signed in? Skip the login page.
async function SignedInRedirect() {
  await connection();
  if ((await auth())?.user) {
    const home = (await cookies()).get(HOME_COOKIE)?.value;
    redirect(home && (HOME_PATHS as readonly string[]).includes(home) ? home : "/");
  }
  return null;
}
