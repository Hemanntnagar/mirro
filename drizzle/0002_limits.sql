CREATE TABLE IF NOT EXISTS quotas (bucket TEXT PRIMARY KEY, period BIGINT NOT NULL, hits INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS quotas_period ON quotas(period);
CREATE TABLE IF NOT EXISTS recovery_codes (account TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);
