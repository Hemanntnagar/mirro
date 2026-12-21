CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, password TEXT);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE boards (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE grants (board TEXT NOT NULL, account TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY(board,account));
--> statement-breakpoint
CREATE TABLE invites (code TEXT PRIMARY KEY, board TEXT NOT NULL, role TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE cells (board TEXT NOT NULL, object TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, stamp TEXT NOT NULL, PRIMARY KEY(board,object,field));
--> statement-breakpoint
CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT NOT NULL, op TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX events_board_seq ON events(board,seq);
--> statement-breakpoint
CREATE TABLE versions (id TEXT PRIMARY KEY, board TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE comments (id TEXT PRIMARY KEY, board TEXT NOT NULL, object TEXT NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, parent TEXT, resolved INTEGER DEFAULT 0, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX comments_board ON comments(board,created);
--> statement-breakpoint
CREATE TABLE notifications (id TEXT PRIMARY KEY, account TEXT NOT NULL, board TEXT NOT NULL, text TEXT NOT NULL, read INTEGER DEFAULT 0, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE presence (board TEXT NOT NULL, client TEXT NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY(board,client));
--> statement-breakpoint
CREATE TABLE jobs (id TEXT PRIMARY KEY, board TEXT NOT NULL, account TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER NOT NULL, result TEXT, created INTEGER NOT NULL);
