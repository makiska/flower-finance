CREATE TABLE IF NOT EXISTS app_users (
  telegram_id TEXT PRIMARY KEY,
  first_name TEXT,
  last_name TEXT,
  username TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
