delete process.env.DATABASE_URL;
delete process.env.FLOWER_DATA_DIR;
process.env.LEGACY_OWNER_TELEGRAM_ID = '296676631';
process.env.ADMIN_TELEGRAM_ID = '296676631';
process.env.SHOP_USER_TELEGRAM_ID = '566523551';

const assert = require('node:assert/strict');
const { sql, sqlOne, initDb } = require('../server/db');
const {
  detectSubgroup,
  scoreNames,
  createPersonalItem,
  listItems,
  listPendingCandidates,
  approveCandidate,
  queueCatalogCandidate,
  retireReplacedCandidate,
  isAdminUser,
} = require('../server/catalog');
const { loadAnalytics } = require('../server/routes/analytics');
const { monthBounds } = require('../server/time');
const { saveUserTimeZone } = require('../server/ledger');
const { createOperationsRouter } = require('../server/routes/operations');
const { createCategoryHandler } = require('../server/routes/categories');

function check(name, value, subgroup) {
  assert.equal(detectSubgroup(name, value), subgroup, `${name} -> ${subgroup}`);
}

async function main() {
  check('Монстера Альба', 'Ароидные', 'Монстеры');
  check('Филодендрон ред', 'Ароидные', 'Филодендроны');
  check('Бегония Макулата', 'Бегонии', 'Тростниковые (Кейн)');
  check('Бегония Рекс Эскарго', 'Бегонии', 'Декоративно-лиственные (Рекс)');
  check('Фикус Бенджамина Кинки', 'Фикусы', 'Фикусы Бенджамина');
  check('Фикус Эластика Робуста', 'Фикусы', 'Каучуконосные (Эластика)');
  check('Алоказия Зебрина', 'Ароидные', 'Алоказии');
  check('Традесканция Зебрина', 'Другие растения', 'Традесканции');
  check('Лейка', 'Расходники', null);
  check('Неизвестное растение', 'Другие растения', null);
  assert.ok(
    scoreNames('Фикус шревериана', 'Фикус Эластика Шривериана (Elastica Shivereana)') >= 0.66
  );
  assert.ok(scoreNames('Фикус шревериана', 'Фикус Бенджамина Барок (Benjamina Barok)') < 0.45);

  await sql('SELECT 1');
  const aroid = await sqlOne(`SELECT id FROM categories WHERE name = 'Ароидные'`);
  const supplies = await sqlOne(`SELECT id FROM categories WHERE name = 'Расходники'`);
  const legacy = await sqlOne(
    `INSERT INTO products (name, category_id) VALUES ('Монстера Альба Вариегата (Albo Variegata)', $1) RETURNING id`,
    [aroid.id]
  );
  const supply = await sqlOne(
    `INSERT INTO products (name, category_id) VALUES ('Лейка', $1) RETURNING id`,
    [supplies.id]
  );
  const sale = await sqlOne(
    `INSERT INTO operations (type, product_id, quantity, amount, comment)
     VALUES ('sale', $1, 2, 1500, 'витрина') RETURNING id`,
    [legacy.id]
  );
  await sql(
    `INSERT INTO operations (type, product_id, quantity, amount, comment)
     VALUES ('expense', NULL, 1, 80, 'доставка')`
  );

  const first = await initDb();
  assert.equal(first.operationsBefore, 2);
  assert.equal(first.operationsAfter, 2);
  assert.equal(first.orphans, 0);
  assert.equal(first.personalBefore, 2);
  assert.ok(first.presetAfter > 200);
  assert.equal(first.totalAfter, first.personalAfter + first.presetAfter);

  const kept = await sqlOne(
    `SELECT id, user_id, is_preset, shared, subgroup, preset_id FROM products WHERE id = $1`,
    [legacy.id]
  );
  assert.equal(Number(kept.id), Number(legacy.id));
  assert.equal(kept.user_id, '566523551');
  assert.equal(Boolean(kept.is_preset), false);
  assert.equal(Boolean(kept.shared), true);
  assert.equal(kept.subgroup, 'Монстеры');
  assert.ok(kept.preset_id);
  const preset = await sqlOne(`SELECT id, is_preset FROM products WHERE id = $1`, [kept.preset_id]);
  assert.equal(Boolean(preset.is_preset), true);
  assert.notEqual(Number(preset.id), Number(legacy.id));

  const supplyRow = await sqlOne(`SELECT subgroup, user_id, is_preset FROM products WHERE id = $1`, [supply.id]);
  assert.equal(supplyRow.subgroup, null);
  assert.equal(supplyRow.user_id, '566523551');
  assert.equal(Boolean(supplyRow.is_preset), false);

  const still = await sqlOne(`SELECT product_id, amount, user_id FROM operations WHERE id = $1`, [sale.id]);
  assert.equal(Number(still.product_id), Number(legacy.id));
  assert.equal(Number(still.amount), 1500);
  assert.equal(still.user_id, '566523551');

  const second = await initDb();
  assert.equal(second.presetsInserted, 0);
  assert.equal(second.operationsAfter, 2);
  assert.equal(second.presetAfter, first.presetAfter);

  const created = await createPersonalItem({
    userId: '111',
    name: 'Редкая хойя',
    group: 'Хойи',
  });
  assert.equal(created.status, 201);
  assert.equal(created.item.subgroup, null);
  const again = await createPersonalItem({ userId: '111', name: 'Редкая хойя', group: 'Хойи' });
  assert.equal(again.status, 409);
  await createPersonalItem({ userId: '222', name: '  Редкая   хойя ', group: 'Хойи' });
  const pending = await listPendingCandidates();
  const candidate = pending.find((row) => row.normalized_name === 'редкая хойя');
  assert.ok(candidate);
  assert.equal(candidate.users_count, 2);
  assert.ok(Array.isArray(candidate.similar));

  const snow = await createPersonalItem({
    userId: '111',
    name: 'Бег.снежный шторм',
    group: 'Бегонии',
  });
  await sql(
    `INSERT INTO operations (type, product_id, quantity, amount, comment)
     VALUES ('sale', $1, 1, 0, 'черновик')`,
    [snow.item.id]
  );
  const snowPending = (await listPendingCandidates()).find((row) => row.display_name === 'Бег.снежный шторм');
  assert.ok(snowPending);
  assert.ok(snowPending.similar[0].name.includes('Снежный Шторм'));
  assert.ok(snowPending.similar[0].score >= 0.45);

  const found = await listItems({ userId: '111', search: 'birkin' });
  assert.ok(found.some((item) => item.name.includes('Биркин') && item.is_preset));
  const byWords = await listItems({ userId: '111', search: 'фикус шри' });
  assert.ok(byWords.some((item) => item.name.includes('Шривериана') && item.is_preset));
  assert.equal(byWords.some((item) => item.name.includes('Барок')), false);
  const legacyVisible = await listItems({ userId: '222', search: 'Albo Variegata' });
  assert.equal(legacyVisible.some((item) => Number(item.id) === Number(legacy.id)), false);
  const ownerItems = await listItems({ userId: '566523551', search: 'Albo Variegata' });
  assert.equal(ownerItems.some((item) => Number(item.id) === Number(legacy.id)), true);

  await sql(
    `INSERT INTO operations (type, product_id, quantity, amount, comment)
     VALUES ('sale', $1, 1, 0, 'редкая')`,
    [created.item.id]
  );
  const approved = await approveCandidate(candidate.id, {
    name: 'Редкая хойя (Rare)',
    group: 'Хойи',
    subgroup: 'Ампельные и мелколистные',
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.removed_personal, 2);
  assert.equal(approved.moved_operations, 1);
  const presetRare = await sqlOne(
    `SELECT id, is_preset, subgroup FROM products WHERE name = 'Редкая хойя (Rare)'`
  );
  assert.equal(Boolean(presetRare.is_preset), true);
  assert.equal(presetRare.subgroup, 'Ампельные и мелколистные');
  assert.equal(Number(approved.preset_id), Number(presetRare.id));
  const rareLeft = await sql(
    `SELECT id FROM products WHERE is_preset = false AND LOWER(name) LIKE '%редкая хойя%'`
  );
  assert.equal(rareLeft.length, 0);
  const rareOp = await sqlOne(`SELECT product_id FROM operations WHERE comment = 'редкая'`);
  assert.equal(Number(rareOp.product_id), Number(presetRare.id));
  assert.equal((await listPendingCandidates()).some((row) => row.id === candidate.id), false);

  const substituted = await approveCandidate(snowPending.id, {
    presetId: snowPending.similar[0].id,
    name: 'не использовать',
    group: 'Бегонии',
  });
  assert.equal(substituted.ok, true);
  assert.equal(substituted.preset_id, snowPending.similar[0].id);
  assert.equal(substituted.removed_personal, 1);
  assert.equal(substituted.moved_operations, 1);
  assert.equal(await sqlOne(`SELECT id FROM products WHERE name = 'Бег.снежный шторм'`), null);

  const report = await loadAnalytics('month', '566523551');
  assert.equal(report.summary.revenue, 1500);
  const stranger = await loadAnalytics('month', '222');
  assert.equal(stranger.summary.revenue, 0);
  const everyone = await loadAnalytics('month', null);
  assert.equal(everyone.summary.revenue, 1500);
  assert.equal(everyone.timezone, 'Europe/Moscow');
  assert.equal(everyone.timezone_label, 'Сутки по Москве');
  const late = new Date('2026-11-30T18:30:00Z');
  const moscowMonth = monthBounds(late, 'Europe/Moscow');
  assert.equal(moscowMonth.start, '2026-10-31T21:00:00.000Z');
  assert.equal(moscowMonth.end, '2026-11-30T21:00:00.000Z');
  const khabarovskMonth = monthBounds(late, 'Asia/Vladivostok');
  assert.equal(khabarovskMonth.start, '2026-11-30T14:00:00.000Z');
  assert.equal(khabarovskMonth.end, '2026-12-31T14:00:00.000Z');
  assert.equal(await saveUserTimeZone('777', 'Mars/Base'), false);
  assert.equal(await saveUserTimeZone('777', 'Asia/Vladivostok'), true);
  const night = await sqlOne(
    `INSERT INTO operations (type, product_id, quantity, amount, comment, date, user_id)
     VALUES ('sale', $1, 1, 9, 'ночь', '2026-11-30T15:00:00.000Z', '777')
     RETURNING id`,
    [presetRare.id]
  );
  const farLedger = await loadAnalytics('all', '777', 'Asia/Vladivostok');
  assert.equal(farLedger.summary.revenue, 9);
  assert.deepEqual(farLedger.by_month.map((row) => row.month), ['2026-12']);
  assert.equal(farLedger.by_weekday.find((row) => row.weekday === 2).revenue, 9);
  assert.match(farLedger.timezone_label, /Владивосток|Asia\/Vladivostok/);
  const nightAsMoscow = await loadAnalytics('all', '777', 'Europe/Moscow');
  assert.deepEqual(nightAsMoscow.by_month.map((row) => row.month), ['2026-11']);
  assert.equal(nightAsMoscow.by_weekday.find((row) => row.weekday === 1).revenue, 9);
  assert.ok(report.dynamics.length >= 1);
  assert.ok(report.by_subgroup.some((row) => row.subgroup === 'Монстеры' && row.quantity === 2));

  assert.equal(isAdminUser({ auth: { type: 'telegram', userId: '296676631' } }), true);
  assert.equal(isAdminUser({ auth: { type: 'telegram', userId: '111' } }), false);
  assert.equal(isAdminUser({ auth: { type: 'cursor', userId: '296676631' } }), false);

  const typo = await createPersonalItem({
    userId: '111',
    name: 'Фикус шревериана',
    group: 'Ароидные',
  });
  assert.equal(typo.status, 201);
  await sql('UPDATE products SET name = $1, category_id = (SELECT id FROM categories WHERE name = $2) WHERE id = $3', [
    'Фикус шривериана',
    'Фикусы',
    typo.item.id,
  ]);
  await queueCatalogCandidate({ userId: '111', name: 'Фикус шривериана', group: 'Фикусы', subgroup: null });
  await retireReplacedCandidate('Фикус шревериана');
  const reviewNames = (await listPendingCandidates()).map((row) => row.display_name);
  assert.equal(reviewNames.includes('Фикус шревериана'), false);
  assert.equal(reviewNames.includes('Фикус шривериана'), true);

  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.auth = { type: 'telegram', userId: req.get('x-user') };
    next();
  });
  app.use('/api/operations', createOperationsRouter());
  app.post('/api/categories', createCategoryHandler);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const momList = await fetch(`${base}/api/operations`, { headers: { 'x-user': '566523551' } });
  const momBody = await momList.json();
  assert.ok(momBody.items.some((row) => Number(row.id) === Number(sale.id)));
  const otherList = await fetch(`${base}/api/operations`, { headers: { 'x-user': '222' } });
  const otherBody = await otherList.json();
  assert.equal(otherBody.items.some((row) => Number(row.id) === Number(sale.id)), false);
  const stolen = await fetch(`${base}/api/operations/${sale.id}`, {
    method: 'DELETE',
    headers: { 'x-user': '222' },
  });
  assert.equal(stolen.status, 404);
  const keptSale = await sqlOne('SELECT id FROM operations WHERE id = $1', [sale.id]);
  assert.ok(keptSale);
  const adminList = await fetch(`${base}/api/operations`, { headers: { 'x-user': '296676631' } });
  const adminBody = await adminList.json();
  assert.ok(adminBody.items.some((row) => Number(row.id) === Number(sale.id)));
  assert.equal(adminBody.items.find((row) => Number(row.id) === Number(sale.id)).owner_name, 'Без имени');
  assert.equal(adminBody.timezone, 'Europe/Moscow');
  assert.equal(adminBody.timezone_label, 'Сутки по Москве');
  const farList = await fetch(`${base}/api/operations`, {
    headers: { 'x-user': '296676631', 'x-ledger-view': '777' },
  });
  const farBody = await farList.json();
  assert.equal(farBody.timezone, 'Asia/Vladivostok');
  assert.ok(farBody.items.some((row) => Number(row.id) === Number(night.id)));
  const edited = await fetch(`${base}/api/operations/${sale.id}`, {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      'x-user': '296676631',
      'x-ledger-view': 'all',
    },
    body: JSON.stringify({ amount: 111 }),
  });
  assert.equal(edited.status, 200);
  const afterEdit = await sqlOne('SELECT user_id, amount FROM operations WHERE id = $1', [sale.id]);
  assert.equal(String(afterEdit.user_id), '566523551');
  assert.equal(Number(afterEdit.amount), 111);
  const spoof = await fetch(`${base}/api/operations`, {
    headers: { 'x-user': '222', 'x-ledger-view': 'all' },
  });
  const spoofBody = await spoof.json();
  assert.equal(spoofBody.items.some((row) => Number(row.id) === Number(sale.id)), false);
  const deniedGroup = await fetch(`${base}/api/categories`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user': '222' },
    body: JSON.stringify({ name: 'Новая подгруппа' }),
  });
  assert.equal(deniedGroup.status, 403);
  const allowedGroup = await fetch(`${base}/api/categories`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user': '296676631' },
    body: JSON.stringify({ name: 'Новая подгруппа' }),
  });
  assert.equal(allowedGroup.status, 201);
  server.close();

  await sql('DELETE FROM operations WHERE id = $1', [night.id]);
  const finalOps = await sqlOne('SELECT COUNT(*)::int AS c FROM operations');
  assert.equal(Number(finalOps.c), 4);
  console.log('catalog_ok', first.presetAfter, 'presets');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
