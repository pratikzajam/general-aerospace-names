const defaultDb = require('../../config/db');

async function getDashboardSummary(db = defaultDb) {
  const [
    productsAgg,
    ordersAgg,
    lowStockProductsResult,
    unreadNotificationsResult,
  ] = await Promise.all([
    db.query(
      `SELECT COUNT(*)::int AS total_products
       FROM products
       WHERE deleted_at IS NULL`
    ),
    db.query(
      `SELECT
         COUNT(*)::int AS total_orders,
         COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending_orders,
         COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_orders,
         COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_orders,
         COALESCE(SUM(total_amount) FILTER (WHERE status IN ('PENDING', 'COMPLETED')), 0)::numeric(12,2) AS total_revenue,
         COALESCE(SUM(total_amount) FILTER (WHERE status = 'COMPLETED'), 0)::numeric(12,2) AS completed_revenue
       FROM orders`
    ),
    db.query(
      `SELECT id, sku, name, category, price, stock_quantity AS "stockQuantity", low_stock_threshold AS "lowStockThreshold"
       FROM products
       WHERE deleted_at IS NULL AND stock_quantity <= low_stock_threshold
       ORDER BY stock_quantity ASC, name ASC`
    ),
    db.query(
      `SELECT COUNT(*)::int AS unread_count
       FROM notifications
       WHERE is_read = FALSE`
    ),
  ]);

  const prodStats = productsAgg.rows[0];
  const ordStats = ordersAgg.rows[0];
  const lowStockProducts = lowStockProductsResult.rows.map((p) => ({
    ...p,
    price: Number(p.price),
    stockQuantity: Number(p.stockQuantity),
    lowStockThreshold: Number(p.lowStockThreshold),
  }));

  return {
    totalProducts: prodStats.total_products,
    totalOrders: ordStats.total_orders,
    pendingOrders: ordStats.pending_orders,
    completedOrders: ordStats.completed_orders,
    cancelledOrders: ordStats.cancelled_orders,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    totalOrderRevenue: Number(ordStats.total_revenue),
    completedOrderRevenue: Number(ordStats.completed_revenue),
    unreadNotificationsCount: unreadNotificationsResult.rows[0].unread_count,
  };
}

module.exports = {
  getDashboardSummary,
};

