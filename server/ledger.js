const { sql, sqlOne } = require('./db');

function shopUserId() {
  return process.env.SHOP_USER_TELEGRAM_ID?.trim() || '296676631';
}

function isAdmin(req) {
  const { isAdminUser } = require('./catalog');
  return isAdminUser(req);
}

function displayName(row) {
  const full = [row?.first_name, row?.last_name].filter(Boolean).join(' ').trim();
  if (full) return full;
  if (row?.username) return `@${row.username}`;
  return 'Без имени';
}

function resolveLedgerView(req) {
  const self = String(req.auth?.userId || '');
  if (!isAdmin(req)) return { userId: self, all: false, readOnly: false };
  const requested = String(req.get('x-ledger-view') || req.query.view || 'all').trim();
  if (!requested || requested === 'all') return { userId: null, all: true, readOnly: true };
  if (requested === self) return { userId: self, all: false, readOnly: false };
  return { userId: requested, all: false, readOnly: true };
}

function assertWritable(req, res) {
  const view = resolveLedgerView(req);
  if (view.readOnly) {
    res.status(403).json({ error: 'Чужой учёт можно только смотреть' });
    return false;
  }
  return true;
}

async function ensureAppUsers() {
  await sql(`CREATE TABLE IF NOT EXISTS app_users (
    telegram_id TEXT PRIMARY KEY,
    first_name TEXT,
    last_name TEXT,
    username TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await sql(
    `INSERT INTO app_users (telegram_id)
     SELECT DISTINCT user_id FROM operations
     WHERE user_id IS NOT NULL
     ON CONFLICT (telegram_id) DO NOTHING`
  );
  await sql(
    `INSERT INTO app_users (telegram_id)
     SELECT DISTINCT user_id FROM products
     WHERE user_id IS NOT NULL AND is_preset = false
     ON CONFLICT (telegram_id) DO NOTHING`
  );
  await sql(
    `UPDATE app_users
     SET first_name = 'Мама'
     WHERE telegram_id = $1 AND (first_name IS NULL OR first_name = '')`,
    [shopUserId()]
  );
}

async function rememberTelegramUser(user) {
  const id = user?.id != null ? String(user.id) : '';
  if (!id) return;
  await ensureAppUsers();
  await sql(
    `INSERT INTO app_users (telegram_id, first_name, last_name, username, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (telegram_id) DO UPDATE SET
       first_name = COALESCE(NULLIF(EXCLUDED.first_name, ''), app_users.first_name),
       last_name = COALESCE(NULLIF(EXCLUDED.last_name, ''), app_users.last_name),
       username = COALESCE(NULLIF(EXCLUDED.username, ''), app_users.username),
       updated_at = NOW()`,
    [
      id,
      String(user.first_name || '').trim(),
      String(user.last_name || '').trim(),
      String(user.username || '').trim(),
    ]
  );
}

async function listLedgerUsers() {
  await ensureAppUsers();
  const rows = await sql(
    `SELECT telegram_id, first_name, last_name, username
     FROM app_users
     ORDER BY first_name NULLS LAST, username NULLS LAST, telegram_id`
  );
  return rows.map((row) => ({
    id: row.telegram_id,
    name: displayName(row),
  }));
}

module.exports = {
  displayName,
  resolveLedgerView,
  assertWritable,
  ensureAppUsers,
  rememberTelegramUser,
  listLedgerUsers,
};
