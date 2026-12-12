import type { NextAuthConfig } from "next-auth";

export const authConfig: NextAuthConfig = {
  // Auth.js trusts the request host only on Vercel by default; on any other
  // host (`next start`, a VPS) every auth() call throws UntrustedHost and the
  // page fails with "An error occurred in the Server Components render".
  trustHost: true,
  pages: {
    signIn: "/",
  },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = (user as { role: string }).role;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
      }
      return session;
    },
  },
};
