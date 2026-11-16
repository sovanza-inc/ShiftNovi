import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { asSystem } from "@/db";
import { auditLog, users } from "@/db/schema";

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name: string; isSuperAdmin: boolean };
  }
  interface User {
    isSuperAdmin?: boolean;
  }
}

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        return asSystem(async (tx) => {
          const [user] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
          // Compare against a dummy hash when the user is missing so timing doesn't reveal which emails exist.
          const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva");
          if (!user || !ok) return null;

          await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
          await tx.insert(auditLog).values({ actorUserId: user.id, action: "auth.sign_in", entity: "user", entityId: user.id });
          return { id: user.id, email: user.email, name: user.name, isSuperAdmin: user.isSuperAdmin };
        });
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.sa = user.isSuperAdmin ?? false;
      }
      return token;
    },
    session({ session, token }) {
      session.user.id = token.uid as string;
      session.user.isSuperAdmin = Boolean(token.sa);
      return session;
    },
  },
});
