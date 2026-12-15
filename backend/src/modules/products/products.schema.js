const { z } = require('zod');

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Invalid product ID.'),
});

const createProductSchema = z.object({
  sku: z.string().trim().min(1, 'SKU is required.').max(100),
  name: z.string().trim().min(1, 'Product name is required.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  category: z.string().trim().min(1, 'Category is required.').max(100),
  price: z.coerce.number().min(0, 'Price cannot be negative.'),
  stockQuantity: z.coerce
    .number()
    .int('Stock quantity must be an integer.')
    .min(0, 'Stock quantity cannot be negative.'),
  lowStockThreshold: z.coerce
    .number()
    .int('Low stock threshold must be an integer.')
    .min(0, 'Low stock threshold cannot be negative.')
    .optional()
    .default(10),
});

const updateProductSchema = z
  .object({
    sku: z.string().trim().min(1, 'SKU cannot be empty.').max(100).optional(),
    name: z.string().trim().min(1, 'Name cannot be empty.').max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    category: z
      .string()
      .trim()
      .min(1, 'Category cannot be empty.')
      .max(100)
      .optional(),
    price: z.coerce.number().min(0, 'Price cannot be negative.').optional(),
    stockQuantity: z.coerce
      .number()
      .int('Stock quantity must be an integer.')
      .min(0, 'Stock quantity cannot be negative.')
      .optional(),
    lowStockThreshold: z.coerce
      .number()
      .int('Low stock threshold must be an integer.')
      .min(0, 'Low stock threshold cannot be negative.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().optional().default(''),
  category: z.string().trim().optional().default(''),
  lowStock: z.enum(['true', 'false']).optional(),
});

module.exports = {
  idParamSchema,
  createProductSchema,
  updateProductSchema,
  listProductsQuerySchema,
};

