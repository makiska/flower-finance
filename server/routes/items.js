const {
  listItems,
  createPersonalItem,
  isAdminUser,
} = require('../catalog');
const { resolveLedgerView, assertWritable, listLedgerUsers } = require('../ledger');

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

function meHandler(req, res) {
  res.json({
    userId: req.auth?.userId || null,
    authType: req.auth?.type || null,
    isAdmin: isAdminUser(req),
  });
}

module.exports = {
  listItemsHandler,
  createItemHandler,
  meHandler,
  usersHandler,
};
