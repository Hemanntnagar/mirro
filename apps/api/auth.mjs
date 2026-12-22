import { credentials, authSchema } from "./credentials.mjs";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

export async function sessions(db) {
  const options = {
    baseURL: process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3000",
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 1024,
    },
    user: { modelName: "mirro_auth_user" },
    account: { modelName: "mirro_auth_account" },
    session: { modelName: "mirro_auth_session" },
    verification: { modelName: "mirro_auth_verification" },
  };
  const context = await betterAuth(options).$context;
  const { internalAdapter } = context;
  const provider = credentials(db, context);
  return {
    ...provider,
    async issue(userId, token, expiresAt, version) {
      await provider.ensureUser(userId);
      await internalAdapter.createSession(
        userId,
        false,
        { token, expiresAt },
        true,
      );
      if (version) await provider.checkRevision(userId, version);
    },
    async valid(token) {
      const record = await internalAdapter.findSession(token);
      return record && record.session.expiresAt.getTime() > Date.now();
    },
  };
}
