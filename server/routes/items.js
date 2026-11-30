const {
  listItems,
  createPersonalItem,
  isAdminUser,
} = require('../catalog');
const { resolveLedgerView, assertWritable, listLedgerUsers, userTimeZone, saveUserTimeZone } = require('../ledger');
const { timeZonePlace } = require('../time');

async function listItemsHandler(req, res, next) {
  try {
    const view = resolveLedgerView(req);
    const items = await listItems({
      userId: view.all ? '' : view.userId,
      presetsOnly: view.all,
      search: req.query.search,
    });
    res.json(items);
  } catch (err) {
    next(err);
  }
}

async function createItemHandler(req, res, next) {
  try {
    if (!assertWritable(req, res)) return;
    const created = await createPersonalItem({
      userId: req.auth?.userId,
      name: req.body?.name,
      group: req.body?.group || req.body?.category_name,
      categoryId: req.body?.category_id,
    });
    if (created.error) {
      return res.status(created.status).json({ error: created.error, item: created.item || undefined });
    }
    res.status(created.status).json(created.item);
  } catch (err) {
    next(err);
  }
}

async function usersHandler(req, res, next) {
  try {
    if (!isAdminUser(req)) return res.status(403).json({ error: 'Нет доступа' });
    res.json(await listLedgerUsers());
  } catch (err) {
    next(err);
  }
}

async function meHandler(req, res, next) {
  try {
    const zone = await userTimeZone(req.auth?.userId);
    res.json({
      userId: req.auth?.userId || null,
      authType: req.auth?.type || null,
      isAdmin: isAdminUser(req),
      timezone: zone,
      place: timeZonePlace(zone),
    });
  } catch (err) {
    next(err);
  }
}

async function saveTimezoneHandler(req, res, next) {
  try {
    const userId = req.auth?.userId;
    if (!userId) return res.status(401).json({ error: 'Требуется авторизация' });
    const saved = await saveUserTimeZone(userId, req.body?.timezone);
    if (!saved) return res.status(400).json({ error: 'Неизвестный часовой пояс' });
    const zone = await userTimeZone(userId);
    res.json({ timezone: zone, place: timeZonePlace(zone) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listItemsHandler,
  createItemHandler,
  meHandler,
  saveTimezoneHandler,
  usersHandler,
};
