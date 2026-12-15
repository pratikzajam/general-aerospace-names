const defaultDb = require('../../config/db');
const AppError = require('../../utils/AppError');
const { syncLowStockNotification } = require('../notifications/notifications.service');

function formatProduct(row) {
  const stockQuantity = Number(row.stock_quantity);
  const lowStockThreshold = Number(row.low_stock_threshold);
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    price: Number(row.price),
    stockQuantity,
    lowStockThreshold,
    isLowStock: stockQuantity <= lowStockThreshold,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listProducts(
  { page = 1, limit = 10, search = '', category = '', lowStock },
  db = defaultDb
) {
  const conditions = ['deleted_at IS NULL'];
  const values = [];

  if (search) {
    values.push(`%${search}%`);
    const idx = values.length;
    conditions.push(`(name ILIKE $${idx} OR sku ILIKE $${idx})`);
  }

  if (category) {
    values.push(category);
    conditions.push(`LOWER(category) = LOWER($${values.length})`);
  }

  if (lowStock === 'true') {
    conditions.push('stock_quantity <= low_stock_threshold');
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;
  const offset = (page - 1) * limit;

  const countResult = await db.query(
    `SELECT COUNT(*)::int AS total FROM products ${whereSql}`,
    values
  );
  const total = countResult.rows[0].total;

  const listValues = [...values, limit, offset];
  const itemsResult = await db.query(
    `SELECT id, sku, name, description, category, price, stock_quantity, low_stock_threshold, created_at, updated_at
     FROM products
     ${whereSql}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
    listValues
  );

  const categoriesResult = await db.query(
    `SELECT DISTINCT category FROM products WHERE deleted_at IS NULL ORDER BY category ASC`
  );

  return {
    items: itemsResult.rows.map(formatProduct),
    categories: categoriesResult.rows.map((r) => r.category),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getProductById(id, db = defaultDb) {
  const result = await db.query(
    `SELECT id, sku, name, description, category, price, stock_quantity, low_stock_threshold, created_at, updated_at
     FROM products
     WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );

  if (result.rowCount === 0) {
    throw new AppError('Product not found.', 404);
  }

  return formatProduct(result.rows[0]);
}

async function createProduct(data, db = defaultDb) {
  return db.withTransaction(async (client) => {
    const duplicate = await client.query(
      `SELECT id FROM products WHERE LOWER(sku) = LOWER($1) AND deleted_at IS NULL`,
      [data.sku]
    );
    if (duplicate.rowCount > 0) {
      throw new AppError(`A product with SKU "${data.sku}" already exists.`, 409);
    }

    const result = await client.query(
      `INSERT INTO products (sku, name, description, category, price, stock_quantity, low_stock_threshold)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, sku, name, description, category, price, stock_quantity, low_stock_threshold, created_at, updated_at`,
      [
        data.sku,
        data.name,
        data.description || '',
        data.category,
        data.price,
        data.stockQuantity,
        data.lowStockThreshold ?? 10,
      ]
    );

    const row = result.rows[0];
    const notification = await syncLowStockNotification(client, row);

    return {
      product: formatProduct(row),
      lowStockNotification: notification,
    };
  });
}

async function updateProduct(id, data, db = defaultDb) {
  return db.withTransaction(async (client) => {
    const existingResult = await client.query(
      `SELECT * FROM products WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [id]
    );
    if (existingResult.rowCount === 0) {
      throw new AppError('Product not found.', 404);
    }

    if (data.sku !== undefined) {
      const duplicate = await client.query(
        `SELECT id FROM products WHERE LOWER(sku) = LOWER($1) AND id <> $2 AND deleted_at IS NULL`,
        [data.sku, id]
      );
      if (duplicate.rowCount > 0) {
        throw new AppError(`A product with SKU "${data.sku}" already exists.`, 409);
      }
    }

    const fieldMap = {
      sku: 'sku',
      name: 'name',
      description: 'description',
      category: 'category',
      price: 'price',
      stockQuantity: 'stock_quantity',
      lowStockThreshold: 'low_stock_threshold',
    };

    const setClauses = [];
    const values = [];

    for (const [key, column] of Object.entries(fieldMap)) {
      if (data[key] !== undefined) {
        values.push(data[key]);
        setClauses.push(`${column} = $${values.length}`);
      }
    }

    setClauses.push('updated_at = NOW()');
    values.push(id);

    const updatedResult = await client.query(
      `UPDATE products
       SET ${setClauses.join(', ')}
       WHERE id = $${values.length}
       RETURNING id, sku, name, description, category, price, stock_quantity, low_stock_threshold, created_at, updated_at`,
      values
    );

    const row = updatedResult.rows[0];
    const notification = await syncLowStockNotification(client, row);

    return {
      product: formatProduct(row),
      lowStockNotification: notification,
    };
  });
}

async function deleteProduct(id, db = defaultDb) {
  const result = await db.query(
    `UPDATE products
     SET deleted_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id, sku, name`,
    [id]
  );

  if (result.rowCount === 0) {
    throw new AppError('Product not found.', 404);
  }

  return result.rows[0];
}

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};

