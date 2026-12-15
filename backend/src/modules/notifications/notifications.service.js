const defaultDb = require('../../config/db');
const AppError = require('../../utils/AppError');

/**
 * Trigger or refresh an unread LOW_STOCK notification when product stock is at or below threshold.
 * Runs inside an active DB client/transaction.
 */
async function syncLowStockNotification(client, product) {
  const stockQty = Number(product.stock_quantity);
  const threshold = Number(product.low_stock_threshold);

  if (stockQty > threshold) {
    return null;
  }

  const message = `Low stock alert: ${product.name} (${product.sku}) has ${stockQty} unit(s) remaining (threshold: ${threshold}).`;

  const existing = await client.query(
    `SELECT id FROM notifications
     WHERE product_id = $1 AND type = 'LOW_STOCK' AND is_read = FALSE
     ORDER BY created_at DESC
     LIMIT 1`,
    [product.id]
  );

  if (existing.rowCount > 0) {
    const updated = await client.query(
      `UPDATE notifications
       SET message = $1, created_at = NOW()
       WHERE id = $2
       RETURNING id, product_id, type, message, is_read, created_at`,
      [message, existing.rows[0].id]
    );
    return updated.rows[0];
  }

  const inserted = await client.query(
    `INSERT INTO notifications (product_id, type, message)
     VALUES ($1, 'LOW_STOCK', $2)
     RETURNING id, product_id, type, message, is_read, created_at`,
    [product.id, message]
  );
  return inserted.rows[0];
}

async function listNotifications({ unreadOnly = false, limit = 25 }, db = defaultDb) {
  const whereClause = unreadOnly ? 'WHERE n.is_read = FALSE' : '';
  const result = await db.query(
    `SELECT
       n.id,
       n.product_id AS "productId",
       p.sku AS "productSku",
       p.name AS "productName",
       p.stock_quantity AS "currentStock",
       n.type,
       n.message,
       n.is_read AS "isRead",
       n.created_at AS "createdAt"
     FROM notifications n
     JOIN products p ON p.id = n.product_id
     ${whereClause}
     ORDER BY n.is_read ASC, n.created_at DESC
     LIMIT $1`,
    [limit]
  );

  return result.rows;
}

async function markAsRead(id, db = defaultDb) {
  const result = await db.query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE id = $1
     RETURNING id, product_id AS "productId", type, message, is_read AS "isRead", created_at AS "createdAt"`,
    [id]
  );
  if (result.rowCount === 0) {
    throw new AppError('Notification not found.', 404);
  }
  return result.rows[0];
}

async function markAllAsRead(db = defaultDb) {
  const result = await db.query(
    `UPDATE notifications SET is_read = TRUE WHERE is_read = FALSE`
  );
  return { updatedCount: result.rowCount };
}

module.exports = {
  syncLowStockNotification,
  listNotifications,
  markAsRead,
  markAllAsRead,
};
