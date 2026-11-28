CREATE TABLE visitor_analysis (
  slot TEXT NOT NULL,
  request_id TEXT NOT NULL,
  case_ids TEXT NOT NULL,
  quota_day TEXT NOT NULL,
  started_ms INTEGER NOT NULL,
  charged INTEGER NOT NULL DEFAULT 1,
  status INTEGER NOT NULL DEFAULT 202,
  result TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (slot, request_id)
);
--> statement-breakpoint
CREATE INDEX visitor_quota_day ON visitor_analysis (quota_day, charged, slot);
