CREATE TABLE session_analysis (
  session_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  case_ids TEXT NOT NULL,
  started_ms INTEGER NOT NULL,
  finished_ms INTEGER,
  model TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 202,
  total_tokens INTEGER,
  result TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (session_id, request_id)
);
