-- The Barefoot app a session belongs to: 'choptima', 'blender', or 'planner'. The three share this table,
-- and each accepts only its own sessions. Every session stored before this one is Choptima's, and so is
-- one stored without naming its app, as the version live while this is applied does.
-- Blender and Planner name themselves when they store a session.
ALTER TABLE sessions ADD COLUMN app TEXT NOT NULL DEFAULT 'choptima';
