CREATE TABLE case_history (
  case_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_runs (
  run_id TEXT PRIMARY KEY,
  checked_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  added INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX collection_time ON collection_runs(checked_at DESC);
--> statement-breakpoint
ALTER TABLE session_analysis ADD COLUMN case_snapshot TEXT;
