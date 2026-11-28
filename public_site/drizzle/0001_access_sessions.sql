CREATE TABLE access_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX access_session_expiry ON access_sessions(expires_at);
