import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authConfig } from "./auth.config";

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  session: { strategy: "jwt" },
  callbacks: {
    ...authConfig.callbacks,
    // Logins are JWTs, so without this a deleted or deactivated account would
    // stay signed in until its token expired. Re-check the user on every
    // server-side auth() call and keep the role in step with the database.
    async jwt(params) {
      const token = await authConfig.callbacks!.jwt!(params);
      if (!token || params.user || !token.id) return token;
      const current = await prisma.user.findUnique({
        where: { id: token.id as string },
        select: { isActive: true, role: true },
      });
      if (!current || !current.isActive) return null;
      token.role = current.role;
      return token;
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        identifier: { label: "Mobile Number / Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const identifier = credentials?.identifier as string | undefined;
        const password = credentials?.password as string | undefined;
        if (!identifier || !password) return null;

        const user = await prisma.user.findFirst({
          where: {
            OR: [
              { email: identifier.trim() },
              { email: identifier.trim().toLowerCase() },
              { phone: identifier.trim() },
              { phone: identifier.replace(/[\s()-]/g, "") },
            ],
          },
        });
        if (!user) return null;
        if (!user.isActive || user.isGuest) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user.id,
          name: `${user.firstName} ${user.lastName}`,
          email: user.email,
          role: user.role,
        };
      },
    }),
  ],
});
