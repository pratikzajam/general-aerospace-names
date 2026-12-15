const express = require('express');
const { z } = require('zod');
const notificationsController = require('./notifications.controller');
const { authenticate } = require('../../middleware/auth');
const validate = require('../../middleware/validate');

const router = express.Router();

const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

router.use(authenticate);

router.get('/', notificationsController.list);
router.patch('/read-all', notificationsController.markAllRead);
router.patch('/:id/read', validate({ params: idParamSchema }), notificationsController.markRead);

module.exports = router;

