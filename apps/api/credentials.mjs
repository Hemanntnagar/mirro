import { eq, and, isNull } from "drizzle-orm";
import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { accounts, sessionsTable, recovery } from "./schema.mjs";
const users = pgTable("mirro_auth_user", {
  id: text().primaryKey(),
  name: text(),
  email: text(),
  emailVerified: boolean(),
  image: text(),
  createdAt: timestamp(),
  updatedAt: timestamp(),
});
const providers = pgTable("mirro_auth_account", {
  id: text().primaryKey(),
  accountId: text(),
  userId: text(),
  providerId: text(),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamp(),
  refreshTokenExpiresAt: timestamp(),
  scope: text(),
  password: text(),
  createdAt: timestamp(),
  updatedAt: timestamp(),
});

const authSessions = pgTable("mirro_auth_session", {
  id: text().primaryKey(),
  userId: text(),
  token: text().unique(),
  expiresAt: timestamp(),
  createdAt: timestamp(),
  updatedAt: timestamp(),
  ipAddress: text(),
  userAgent: text(),
});
const verification = pgTable("mirro_auth_verification", {
  id: text().primaryKey(),
  identifier: text(),
  value: text(),
  expiresAt: timestamp(),
  createdAt: timestamp(),
  updatedAt: timestamp(),
});
export const authSchema = {
  mirro_auth_user: users,
  mirro_auth_account: providers,
  mirro_auth_session: authSessions,
  mirro_auth_verification: verification,
};
function fail(message, status = 401) {
  throw Object.assign(new Error(message), { status });
}
const revision = () => "ba:" + crypto.randomUUID();

// The membership record contains a revision only. A reset changes the revision,
// invalidating verification that completed concurrently with the reset.
export function credentials(db, { password, internalAdapter }) {
  async function write(tx, { id, name, email }, hash) {
    const now = new Date();
    await tx
      .insert(users)
      .values({
        id,
        name,
        email,
        emailVerified: false,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: { name, email, updatedAt: now },
      });
    await tx
      .insert(providers)
      .values({
        id,
        accountId: id,
        userId: id,
        providerId: "credential",
        password: hash,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: providers.id,
        set: { password: hash, updatedAt: now },
      });
  }
  async function verify(user, plain, legacy) {
    if (
      !user?.email ||
      !user.password ||
      typeof plain !== "string" ||
      plain.length > 1024
    )
      return null;
    if (user.password.startsWith("ba:")) {
      const record = await internalAdapter.findCredentialAccount(user.id);
      if (
        !record?.password ||
        !(await password.verify({ hash: record.password, password: plain }))
      )
        return null;
      return user.password;
    }
    // Only upgrade after the existing password proves ownership.
    if (!(await legacy(plain, user.password))) return null;
    const hash = await password.hash(plain);
    return db.transaction(async (tx) => {
      const next = revision();
      const [updated] = await tx
        .update(accounts)
        .set({ password: next })
        .where(
          and(eq(accounts.id, user.id), eq(accounts.password, user.password)),
        )
        .returning();
      if (!updated) return null;
      await write(tx, updated, hash);
      return next;
    });
  }
  return {
    async ensureUser(id) {
      const now = new Date();
      await db
        .insert(users)
        .values({
          id,
          name: id,
          email: "guest:" + id,
          emailVerified: false,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing({ target: users.id });
    },
    async register(user, plain, upgrade) {
      const hash = await password.hash(plain);
      const next = revision();
      try {
        await db.transaction(async (tx) => {
          const data = { ...user, password: next };
          if (upgrade) {
            const [updated] = await tx
              .update(accounts)
              .set(data)
              .where(and(eq(accounts.id, user.id), isNull(accounts.email)))
              .returning();
            if (!updated) fail("Account changed", 409);
            await tx
              .delete(sessionsTable)
              .where(eq(sessionsTable.accountId, user.id));
          } else await tx.insert(accounts).values(data);
          await write(tx, user, hash);
        });
      } catch (e) {
        if (e.cause?.code === "23505") fail("Email already in use", 409);
        throw e;
      }
      return next;
    },
    verify,
    async checkRevision(userId, version) {
      const [current] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.id, userId), eq(accounts.password, version)));
      if (!current) fail("Account changed");
    },
    async issueCode(id, plain, digest, legacy) {
      const [user] = await db
        .select()
        .from(accounts)
        .where(eq(accounts.id, id));
      const version = await verify(user, plain, legacy);
      if (!version) fail("Confirm your current password");
      await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(accounts)
          .where(and(eq(accounts.id, id), eq(accounts.password, version)))
          .for("update");
        if (!current) fail("Account changed");
        await tx
          .insert(recovery)
          .values({ account: id, digest })
          .onConflictDoUpdate({ target: recovery.account, set: { digest } });
      });
    },
    async reset(id, digest, plain) {
      const hash = await password.hash(plain);
      await db.transaction(async (tx) => {
        const [user] = await tx
          .select()
          .from(accounts)
          .where(eq(accounts.id, id))
          .for("update");
        const [used] = await tx
          .delete(recovery)
          .where(and(eq(recovery.account, id), eq(recovery.digest, digest)))
          .returning();
        if (!used || !user) fail("Invalid recovery code");
        await tx
          .update(accounts)
          .set({ password: revision() })
          .where(eq(accounts.id, id));
        await write(tx, user, hash);
        await tx.delete(sessionsTable).where(eq(sessionsTable.accountId, id));
      });
    },
  };
}
