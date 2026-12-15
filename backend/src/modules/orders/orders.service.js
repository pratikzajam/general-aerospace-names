const crypto = require('crypto');
const defaultDb = require('../../config/db');
const AppError = require('../../utils/AppError');
const { syncLowStockNotification } = require('../notifications/notifications.service');

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ORD-${datePart}-${randomPart}`;
}

function formatOrder(row) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    createdByName: row.created_by_name || undefined,
    customerName: row.customer_name,
    status: row.status,
    totalAmount: Number(row.total_amount),
    notes: row.notes,
    itemCount: row.item_count !== undefined ? Number(row.item_count) : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Merge duplicate productId entries in the request so total quantity per product is checked accurately.
 */
function aggregateOrderItems(items) {
  const qtyByProduct = new Map();
  for (const item of items) {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    qtyByProduct.set(productId, (qtyByProduct.get(productId) || 0) + quantity);
  }
  return qtyByProduct;
}

/**
 * Create a multi-product order inside an ACID PostgreSQL transaction with deterministic
 * row-level locking (ORDER BY id ASC FOR UPDATE) to prevent race conditions and deadlocks.
 */
async function createOrder({ userId, customerName, notes = '', items }, db = defaultDb) {
  const qtyByProduct = aggregateOrderItems(items);
  // Sort IDs ascending so concurrent multi-item orders always acquire locks in the same order
  const sortedProductIds = Array.from(qtyByProduct.keys()).sort((a, b) => a - b);

  return db.withTransaction(async (client) => {
    const lockedProductsResult = await client.query(
      `SELECT id, sku, name, price, stock_quantity, low_stock_threshold
       FROM products
       WHERE id = ANY($1::int[]) AND deleted_at IS NULL
       ORDER BY id ASC
       FOR UPDATE`,
      [sortedProductIds]
    );

    const productMap = new Map(
      lockedProductsResult.rows.map((row) => [Number(row.id), row])
    );

    const missingProductIds = sortedProductIds.filter((id) => !productMap.has(id));
    if (missingProductIds.length > 0) {
      throw new AppError(
        `Product(s) not found or deleted: ${missingProductIds.join(', ')}.`,
        404,
        { missingProductIds }
      );
    }

    // Validate stock for ALL requested items before modifying any row
    const insufficientItems = [];
    const lineItemsToInsert = [];
    let totalAmount = 0;

    for (const productId of sortedProductIds) {
      const product = productMap.get(productId);
      const requestedQty = qtyByProduct.get(productId);
      const availableQty = Number(product.stock_quantity);

      if (availableQty < requestedQty) {
        insufficientItems.push({
          productId,
          sku: product.sku,
          name: product.name,
          requested: requestedQty,
          available: availableQty,
        });
      } else {
        const unitPrice = Number(product.price);
        const lineTotal = Number((unitPrice * requestedQty).toFixed(2));
        totalAmount = Number((totalAmount + lineTotal).toFixed(2));

        lineItemsToInsert.push({
          product,
          productId,
          quantity: requestedQty,
          unitPrice,
          lineTotal,
        });
      }
    }

    if (insufficientItems.length > 0) {
      const summary = insufficientItems
        .map(
          (i) =>
            `${i.name} (${i.sku}): requested ${i.requested}, available ${i.available}`
        )
        .join('; ');
      throw new AppError(
        `Insufficient stock. Order failed and no inventory was deducted. Details: ${summary}`,
        409,
        { insufficientItems }
      );
    }

    // Deduct stock and check low-stock notification threshold
    const lowStockAlerts = [];
    for (const line of lineItemsToInsert) {
      const updatedProdResult = await client.query(
        `UPDATE products
         SET stock_quantity = stock_quantity - $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, sku, name, stock_quantity, low_stock_threshold`,
        [line.quantity, line.productId]
      );
      const updatedProd = updatedProdResult.rows[0];
      const alert = await syncLowStockNotification(client, updatedProd);
      if (alert) {
        lowStockAlerts.push(alert);
      }
    }

    const orderNumber = generateOrderNumber();
    const orderResult = await client.query(
      `INSERT INTO orders (order_number, user_id, customer_name, status, total_amount, notes)
       VALUES ($1, $2, $3, 'PENDING', $4, $5)
       RETURNING id, order_number, user_id, customer_name, status, total_amount, notes, created_at, updated_at`,
      [orderNumber, userId, customerName, totalAmount, notes || '']
    );

    const orderRow = orderResult.rows[0];
    const savedItems = [];

    for (const line of lineItemsToInsert) {
      const itemResult = await client.query(
        `INSERT INTO order_items (order_id, product_id, quantity, unit_price, line_total)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, order_id, product_id, quantity, unit_price, line_total`,
        [orderRow.id, line.productId, line.quantity, line.unitPrice, line.lineTotal]
      );
      const saved = itemResult.rows[0];
      savedItems.push({
        id: saved.id,
        productId: saved.product_id,
        sku: line.product.sku,
        name: line.product.name,
        quantity: saved.quantity,
        unitPrice: Number(saved.unit_price),
        lineTotal: Number(saved.line_total),
      });
    }

    return {
      order: {
        ...formatOrder(orderRow),
        items: savedItems,
      },
      lowStockAlerts,
    };
  });
}

async function listOrders(
  { page = 1, limit = 10, status, search = '' },
  db = defaultDb
) {
  const conditions = [];
  const values = [];

  if (status) {
    values.push(status);
    conditions.push(`o.status = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    const idx = values.length;
    conditions.push(`(o.order_number ILIKE $${idx} OR o.customer_name ILIKE $${idx})`);
  }

  const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * limit;

  const countResult = await db.query(
    `SELECT COUNT(*)::int AS total FROM orders o ${whereSql}`,
    values
  );
  const total = countResult.rows[0].total;

  const listValues = [...values, limit, offset];
  const ordersResult = await db.query(
    `SELECT
       o.id,
       o.order_number,
       o.user_id,
       u.name AS created_by_name,
       o.customer_name,
       o.status,
       o.total_amount,
       o.notes,
       o.created_at,
       o.updated_at,
       COUNT(oi.id)::int AS item_count
     FROM orders o
     JOIN users u ON u.id = o.user_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     ${whereSql}
     GROUP BY o.id, u.name
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
    listValues
  );

  return {
    items: ordersResult.rows.map(formatOrder),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getOrderById(id, db = defaultDb) {
  const orderResult = await db.query(
    `SELECT
       o.id,
       o.order_number,
       o.user_id,
       u.name AS created_by_name,
       o.customer_name,
       o.status,
       o.total_amount,
       o.notes,
       o.created_at,
       o.updated_at
     FROM orders o
     JOIN users u ON u.id = o.user_id
     WHERE o.id = $1`,
    [id]
  );

  if (orderResult.rowCount === 0) {
    throw new AppError('Order not found.', 404);
  }

  const itemsResult = await db.query(
    `SELECT
       oi.id,
       oi.product_id AS "productId",
       p.sku,
       p.name,
       oi.quantity,
       oi.unit_price AS "unitPrice",
       oi.line_total AS "lineTotal"
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1
     ORDER BY oi.id ASC`,
    [id]
  );

  return {
    ...formatOrder(orderResult.rows[0]),
    items: itemsResult.rows.map((item) => ({
      ...item,
      unitPrice: Number(item.unitPrice),
      lineTotal: Number(item.lineTotal),
    })),
  };
}

async function completeOrder(id, db = defaultDb) {
  return db.withTransaction(async (client) => {
    const orderResult = await client.query(
      `SELECT id, order_number, user_id, customer_name, status, total_amount, notes, created_at, updated_at
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (orderResult.rowCount === 0) {
      throw new AppError('Order not found.', 404);
    }

    const order = orderResult.rows[0];
    if (order.status === 'COMPLETED') {
      throw new AppError('Order is already completed.', 400);
    }
    if (order.status === 'CANCELLED') {
      throw new AppError('Cancelled orders cannot be marked as completed.', 400);
    }

    const updated = await client.query(
      `UPDATE orders
       SET status = 'COMPLETED', updated_at = NOW()
       WHERE id = $1
       RETURNING id, order_number, user_id, customer_name, status, total_amount, notes, created_at, updated_at`,
      [id]
    );

    return formatOrder(updated.rows[0]);
  });
}

/**
 * Cancel an eligible (PENDING) order and atomically restore deducted product stock.
 */
async function cancelOrder(id, db = defaultDb) {
  return db.withTransaction(async (client) => {
    const orderResult = await client.query(
      `SELECT id, order_number, user_id, customer_name, status, total_amount, notes, created_at, updated_at
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [id]
    );

    if (orderResult.rowCount === 0) {
      throw new AppError('Order not found.', 404);
    }

    const order = orderResult.rows[0];
    if (order.status === 'CANCELLED') {
      throw new AppError('Order is already cancelled.', 400);
    }
    if (order.status === 'COMPLETED') {
      throw new AppError('Completed orders cannot be cancelled.', 400);
    }

    const itemsResult = await client.query(
      `SELECT product_id, quantity
       FROM order_items
       WHERE order_id = $1
       ORDER BY product_id ASC`,
      [id]
    );

    const productIds = itemsResult.rows.map((item) => Number(item.product_id));
    if (productIds.length > 0) {
      // Lock product rows in ascending ID order before restoring stock
      await client.query(
        `SELECT id FROM products WHERE id = ANY($1::int[]) ORDER BY id ASC FOR UPDATE`,
        [productIds]
      );

      for (const item of itemsResult.rows) {
        await client.query(
          `UPDATE products
           SET stock_quantity = stock_quantity + $1, updated_at = NOW()
           WHERE id = $2`,
          [item.quantity, item.product_id]
        );
      }
    }

    const updated = await client.query(
      `UPDATE orders
       SET status = 'CANCELLED', updated_at = NOW()
       WHERE id = $1
       RETURNING id, order_number, user_id, customer_name, status, total_amount, notes, created_at, updated_at`,
      [id]
    );

    return formatOrder(updated.rows[0]);
  });
}

module.exports = {
  createOrder,
  listOrders,
  getOrderById,
  completeOrder,
  cancelOrder,
};

