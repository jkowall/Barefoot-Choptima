-- How much of record_versions each account takes up, so that a push can be refused past the limit
-- without counting everything the account holds (worker/sync.ts). For each version: its body in bytes,
-- and 512 for the rest of its row and its index entries. A push that would pass the limit sets bytes to
-- -1, which the CHECK refuses, so the whole push rolls back. Counts Choptima's records only: each
-- Barefoot app keeps its own count beside its own table.
CREATE TABLE record_usage (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  bytes INTEGER NOT NULL CHECK (bytes >= 0)
);
INSERT INTO record_usage (user_id, bytes)
  SELECT user_id, SUM(512 + COALESCE(LENGTH(CAST(body AS BLOB)), 0)) FROM record_versions GROUP BY user_id;
