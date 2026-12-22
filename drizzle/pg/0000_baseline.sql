CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, password TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS boards (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, created BIGINT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS grants (board TEXT NOT NULL, account TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY(board,account));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, board TEXT NOT NULL, role TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cells (board TEXT NOT NULL, object TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, stamp TEXT NOT NULL, PRIMARY KEY(board,object,field));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS events (seq BIGSERIAL PRIMARY KEY, board TEXT NOT NULL, op TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, created BIGINT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS events_board_seq ON events(board,seq);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY, board TEXT NOT NULL, name TEXT NOT NULL, created BIGINT NOT NULL, data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, board TEXT NOT NULL, object TEXT NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, parent TEXT, resolved BIGINT DEFAULT 0, created BIGINT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS comments_board ON comments(board,created);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, account TEXT NOT NULL, board TEXT NOT NULL, text TEXT NOT NULL, read BIGINT DEFAULT 0, created BIGINT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS presence (board TEXT NOT NULL, client TEXT NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, seen BIGINT NOT NULL, PRIMARY KEY(board,client));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, board TEXT NOT NULL, account TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, progress BIGINT NOT NULL, result TEXT, created BIGINT NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS grants_account ON grants(account,board);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS notifications_recent ON notifications(account,created DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS versions_recent ON versions(board,created DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS presence_recent ON presence(board,seen);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS workspaces_owner ON workspaces(owner);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotas (bucket TEXT PRIMARY KEY, period BIGINT NOT NULL, hits INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS quotas_period ON quotas(period);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS recovery_codes (account TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);
