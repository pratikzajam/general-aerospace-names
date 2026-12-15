const express = require('express');
const productsController = require('./products.controller');
const validate = require('../../middleware/validate');
const { authenticate, requireRole } = require('../../middleware/auth');
const {
  idParamSchema,
  createProductSchema,
  updateProductSchema,
  listProductsQuerySchema,
} = require('./products.schema');

const router = express.Router();

// All product endpoints require authentication
router.use(authenticate);

// Employees and Admins can view products
router.get(
  '/',
  validate({ query: listProductsQuerySchema }),
  productsController.list
);
router.get(
  '/:id',
  validate({ params: idParamSchema }),
  productsController.getOne
);

// Only Admin can create, update, or delete products
router.post(
  '/',
  requireRole('Admin'),
  validate({ body: createProductSchema }),
  productsController.create
);
router.put(
  '/:id',
  requireRole('Admin'),
  validate({ params: idParamSchema, body: updateProductSchema }),
  productsController.update
);
router.delete(
  '/:id',
  requireRole('Admin'),
  validate({ params: idParamSchema }),
  productsController.remove
);

module.exports = router;

