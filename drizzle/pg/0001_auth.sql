CREATE TABLE IF NOT EXISTS mirro_auth_user (
  id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
  "emailVerified" boolean DEFAULT false NOT NULL, image text,
  "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mirro_auth_account (
  id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES mirro_auth_user(id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text,
  "accessTokenExpiresAt" timestamp, "refreshTokenExpiresAt" timestamp,
  scope text, password text, "createdAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mirro_auth_account_user_idx ON mirro_auth_account("userId");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mirro_auth_session (
  id text PRIMARY KEY, "expiresAt" timestamp NOT NULL, token text UNIQUE NOT NULL,
  "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now(),
  "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES mirro_auth_user(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mirro_auth_session_user_idx ON mirro_auth_session("userId");
--> statement-breakpoint
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='mirro_session_link' AND conrelid='mirro_auth_session'::regclass) THEN
 ALTER TABLE mirro_auth_session ADD CONSTRAINT mirro_session_link FOREIGN KEY(token) REFERENCES sessions(token) ON DELETE CASCADE;
 END IF;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mirro_auth_verification (
  id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL,
  "expiresAt" timestamp NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now(),
  "updatedAt" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS mirro_auth_verification_identifier_idx ON mirro_auth_verification(identifier);
