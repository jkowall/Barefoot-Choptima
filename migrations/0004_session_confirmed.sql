-- When the person last proved, by signing in again with a linked provider, that the account is theirs.
-- Null until they do: until then the sign-in itself, created_at, is the proof. Choptima's Worker asks for
-- a recent one before it links a sign-in method or deletes the account (worker/auth.ts). Blender's and
-- Planner's Workers can use it the same way.
ALTER TABLE sessions ADD COLUMN confirmed_at INTEGER;
