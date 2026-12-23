-- How much of record_versions each account takes up, so that a push can be refused past the limit
-- without counting everything the account holds (worker/sync.ts). For each version: its body in bytes,
-- and 512 for the rest of its row and its index entries. Counts Choptima's records only: each Barefoot
-- app keeps its own count beside its own table.
--
-- A push that may not go in sets bytes to -1, which the CHECK refuses, so the whole push rolls back. The
-- Worker knows the refusal by the constraint's name. `previous` is what bytes was before the push.
--
-- A Worker that does not know this table, as the one before it during a deploy or after a rollback,
-- stores and deletes without counting. So the Worker counts an account again before it refuses it.
CREATE TABLE record_usage (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  bytes INTEGER NOT NULL CONSTRAINT account_storage_limit CHECK (bytes >= 0),
  previous INTEGER NOT NULL DEFAULT 0
);
INSERT INTO record_usage (user_id, bytes)
  SELECT user_id, SUM(512 + COALESCE(LENGTH(CAST(body AS BLOB)), 0)) FROM record_versions GROUP BY user_id;
