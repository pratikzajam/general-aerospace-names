const express = require('express');
const ordersController = require('./orders.controller');
const validate = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const {
  idParamSchema,
  createOrderSchema,
  listOrdersQuerySchema,
} = require('./orders.schema');

const router = express.Router();

// Both Admin and Employee can view and manage orders
router.use(authenticate);

router.get(
  '/',
  validate({ query: listOrdersQuerySchema }),
  ordersController.list
);
router.get(
  '/:id',
  validate({ params: idParamSchema }),
  ordersController.getOne
);
router.post(
  '/',
  validate({ body: createOrderSchema }),
  ordersController.create
);
router.patch(
  '/:id/complete',
  validate({ params: idParamSchema }),
  ordersController.complete
);
router.patch(
  '/:id/cancel',
  validate({ params: idParamSchema }),
  ordersController.cancel
);

module.exports = router;

