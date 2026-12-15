const { z } = require('zod');

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid order ID.'),
});

const orderItemSchema = z.object({
  productId: z.coerce.number().int().positive('Product ID must be a positive integer.'),
  quantity: z.coerce.number().int().positive('Quantity must be at least 1.'),
});

const createOrderSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, 'Customer name must be at least 2 characters.')
    .max(200),
  notes: z.string().trim().max(1000).optional().default(''),
  items: z
    .array(orderItemSchema)
    .min(1, 'Order must contain at least one product.'),
});

const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED']).optional(),
  search: z.string().trim().optional().default(''),
});

module.exports = {
  idParamSchema,
  createOrderSchema,
  listOrdersQuerySchema,
};

