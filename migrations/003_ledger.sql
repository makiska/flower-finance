ALTER TABLE operations ADD COLUMN IF NOT EXISTS user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_operations_user ON operations (user_id);
