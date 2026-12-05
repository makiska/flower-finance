const { sql, sqlOne } = require('./db');
const { SHOP_TIMEZONE, isValidTimeZone, normalizeTimeZone } = require('./time');

const telegramLookupTried = new Set();
let appUsersReady = false;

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
  if (appUsersReady) return;
  await sql(`CREATE TABLE IF NOT EXISTS app_users (
    telegram_id TEXT PRIMARY KEY,
    first_name TEXT,
    last_name TEXT,
    username TEXT,
    timezone TEXT NOT NULL DEFAULT 'Europe/Moscow',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await sql(
    `ALTER TABLE app_users ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Europe/Moscow'`
  );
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
     SET first_name = NULL
     WHERE telegram_id = $1
       AND first_name = 'Мама'
       AND COALESCE(btrim(last_name), '') = ''
       AND COALESCE(btrim(username), '') = ''`,
    [shopUserId()]
  );
  await fillNamesFromTelegram();
  appUsersReady = true;
}

async function fillNamesFromTelegram() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!token) return;
  const rows = await sql(
    `SELECT telegram_id FROM app_users
     WHERE COALESCE(btrim(first_name), '') = ''
       AND COALESCE(btrim(last_name), '') = ''
       AND COALESCE(btrim(username), '') = ''`
  );
  for (const row of rows) {
    const id = String(row.telegram_id || '');
    if (!/^\d+$/.test(id) || telegramLookupTried.has(id)) continue;
    telegramLookupTried.add(id);
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/getChat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: Number(id) }),
        signal: AbortSignal.timeout(5000),
      });
      const body = await response.json().catch(() => null);
      const chat = body && body.ok ? body.result : null;
      if (!chat || chat.type !== 'private') continue;
      const first = String(chat.first_name || '').trim();
      const last = String(chat.last_name || '').trim();
      const username = String(chat.username || '').trim();
      if (!first && !last && !username) continue;
      await sql(
        `UPDATE app_users
         SET first_name = NULLIF($2, ''),
             last_name = NULLIF($3, ''),
             username = NULLIF($4, ''),
             updated_at = NOW()
         WHERE telegram_id = $1
           AND COALESCE(btrim(first_name), '') = ''
           AND COALESCE(btrim(last_name), '') = ''
           AND COALESCE(btrim(username), '') = ''`,
        [id, first, last, username]
      );
    } catch {
      /* The list keeps «Без имени» until the next restart. */
    }
  }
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

async function userTimeZone(userId) {
  if (!userId) return SHOP_TIMEZONE;
  await ensureAppUsers();
  const row = await sqlOne('SELECT timezone FROM app_users WHERE telegram_id = $1', [String(userId)]);
  return normalizeTimeZone(row?.timezone);
}

async function zoneForView(view) {
  if (!view || view.all) return SHOP_TIMEZONE;
  return userTimeZone(view.userId);
}

async function saveUserTimeZone(userId, timeZone) {
  const id = String(userId || '');
  const zone = String(timeZone || '').trim();
  if (!id || !isValidTimeZone(zone)) return false;
  await ensureAppUsers();
  await sql(
    `INSERT INTO app_users (telegram_id, timezone, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (telegram_id) DO UPDATE SET
       timezone = EXCLUDED.timezone,
       updated_at = NOW()`,
    [id, zone]
  );
  return true;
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
  isAdmin,
  ensureAppUsers,
  rememberTelegramUser,
  userTimeZone,
  zoneForView,
  saveUserTimeZone,
  listLedgerUsers,
};
