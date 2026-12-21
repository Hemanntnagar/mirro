CREATE INDEX IF NOT EXISTS grants_account ON grants(account,board);
CREATE INDEX IF NOT EXISTS notifications_recent ON notifications(account,created DESC);
CREATE INDEX IF NOT EXISTS versions_recent ON versions(board,created DESC);
CREATE INDEX IF NOT EXISTS presence_recent ON presence(board,seen);
CREATE INDEX IF NOT EXISTS workspaces_owner ON workspaces(owner);
