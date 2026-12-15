const notificationsService = require('./notifications.service');

async function list(req, res, next) {
  try {
    const unreadOnly = req.query.unreadOnly === 'true';
    const limit = Math.min(Number(req.query.limit || 25), 100);
    const notifications = await notificationsService.listNotifications({
      unreadOnly,
      limit,
    });
    res.status(200).json({
      success: true,
      data: { notifications },
    });
  } catch (err) {
    next(err);
  }
}

async function markRead(req, res, next) {
  try {
    const notification = await notificationsService.markAsRead(Number(req.params.id));
    res.status(200).json({
      success: true,
      data: { notification },
    });
  } catch (err) {
    next(err);
  }
}

async function markAllRead(_req, res, next) {
  try {
    const result = await notificationsService.markAllAsRead();
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  markRead,
  markAllRead,
};

