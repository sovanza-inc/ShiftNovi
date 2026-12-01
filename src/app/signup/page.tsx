import type { Metadata } from "next";
import { AuthLayout } from "@/components/shell/auth-layout";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create your account" };

/** W1: create an account (bright-blue palette), then choose a plan. */
export default function SignupPage() {
  return (
    <AuthLayout title="Create your account" subtitle={<span className="font-medium">Get started with ShiftNovi</span>}>
      <SignupForm />
    </AuthLayout>
  );
}
