const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_for_unit_tests_32chars';

const app = require('../src/app');
const ordersService = require('../src/modules/orders/orders.service');

/**
 * In-memory fake PostgreSQL client/pool implementing BEGIN / COMMIT / ROLLBACK
 * so transaction rollback, locking order, and stock consistency can be verified deterministically.
 */
function createInMemoryDb(initialProducts) {
  const committedState = {
    products: new Map(initialProducts.map((p) => [p.id, { ...p }])),
    orders: new Map(),
    orderItems: [],
    notifications: [],
    nextOrderId: 1,
    nextOrderItemId: 1,
    nextNotificationId: 1,
  };

  const txLog = [];

  async function withTransaction(callback) {
    // Snapshot state on BEGIN; restore on ROLLBACK
    const workingProducts = new Map(
      Array.from(committedState.products.entries()).map(([k, v]) => [k, { ...v }])
    );
    const workingOrders = new Map(
      Array.from(committedState.orders.entries()).map(([k, v]) => [k, { ...v }])
    );
    const workingOrderItems = committedState.orderItems.map((x) => ({ ...x }));
    const workingNotifications = committedState.notifications.map((x) => ({ ...x }));
    let workingNextOrderId = committedState.nextOrderId;
    let workingNextOrderItemId = committedState.nextOrderItemId;
    let workingNextNotificationId = committedState.nextNotificationId;

    const client = {
      async query(sql, params = []) {
        const normalized = sql.replace(/\s+/g, ' ').trim();

        if (normalized.startsWith('SELECT id, sku, name, price, stock_quantity, low_stock_threshold FROM products')) {
          const ids = params[0];
          txLog.push({ op: 'LOCK_PRODUCTS', ids });
          const rows = ids
            .map((id) => workingProducts.get(id))
            .filter((p) => p && !p.deleted_at)
            .sort((a, b) => a.id - b.id);
          return { rowCount: rows.length, rows };
        }

        if (normalized.startsWith('UPDATE products SET stock_quantity = stock_quantity -')) {
          const [qty, id] = params;
          const prod = workingProducts.get(id);
          prod.stock_quantity -= qty;
          return { rowCount: 1, rows: [{ ...prod }] };
        }

        if (normalized.startsWith('UPDATE products SET stock_quantity = stock_quantity +')) {
          const [qty, id] = params;
          const prod = workingProducts.get(id);
          prod.stock_quantity += qty;
          return { rowCount: 1, rows: [{ ...prod }] };
        }

        if (normalized.startsWith('SELECT id FROM products WHERE id = ANY')) {
          const ids = params[0];
          const rows = ids
            .map((id) => workingProducts.get(id))
            .filter(Boolean)
            .sort((a, b) => a.id - b.id)
            .map((p) => ({ id: p.id }));
          return { rowCount: rows.length, rows };
        }

        if (normalized.startsWith('SELECT id FROM notifications')) {
          const productId = params[0];
          const found = workingNotifications.filter(
            (n) => n.product_id === productId && n.type === 'LOW_STOCK' && !n.is_read
          );
          return { rowCount: found.length, rows: found };
        }

        if (normalized.startsWith('INSERT INTO notifications')) {
          const [productId, message] = params;
          const notif = {
            id: workingNextNotificationId++,
            product_id: productId,
            type: 'LOW_STOCK',
            message,
            is_read: false,
            created_at: new Date().toISOString(),
          };
          workingNotifications.push(notif);
          return { rowCount: 1, rows: [notif] };
        }

        if (normalized.startsWith('UPDATE notifications')) {
          const [message, id] = params;
          const notif = workingNotifications.find((n) => n.id === id);
          notif.message = message;
          return { rowCount: 1, rows: [notif] };
        }

        if (normalized.startsWith('INSERT INTO orders')) {
          const [orderNumber, userId, customerName, totalAmount, notes] = params;
          const order = {
            id: workingNextOrderId++,
            order_number: orderNumber,
            user_id: userId,
            customer_name: customerName,
            status: 'PENDING',
            total_amount: totalAmount,
            notes,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          workingOrders.set(order.id, order);
          return { rowCount: 1, rows: [order] };
        }

        if (normalized.startsWith('INSERT INTO order_items')) {
          const [orderId, productId, quantity, unitPrice, lineTotal] = params;
          const item = {
            id: workingNextOrderItemId++,
            order_id: orderId,
            product_id: productId,
            quantity,
            unit_price: unitPrice,
            line_total: lineTotal,
          };
          workingOrderItems.push(item);
          return { rowCount: 1, rows: [item] };
        }

        if (normalized.startsWith('SELECT id, order_number, user_id, customer_name, status')) {
          const orderId = params[0];
          const order = workingOrders.get(orderId);
          return { rowCount: order ? 1 : 0, rows: order ? [order] : [] };
        }

        if (normalized.startsWith('SELECT product_id, quantity FROM order_items')) {
          const orderId = params[0];
          const rows = workingOrderItems
            .filter((i) => i.order_id === orderId)
            .sort((a, b) => a.product_id - b.product_id);
          return { rowCount: rows.length, rows };
        }

        if (normalized.startsWith("UPDATE orders SET status = 'CANCELLED'")) {
          const orderId = params[0];
          const order = workingOrders.get(orderId);
          order.status = 'CANCELLED';
          return { rowCount: 1, rows: [order] };
        }

        throw new Error(`Unhandled mock SQL: ${normalized}`);
      },
    };

    txLog.push({ op: 'BEGIN' });
    try {
      const result = await callback(client);
      // Commit working state
      committedState.products = workingProducts;
      committedState.orders = workingOrders;
      committedState.orderItems = workingOrderItems;
      committedState.notifications = workingNotifications;
      committedState.nextOrderId = workingNextOrderId;
      committedState.nextOrderItemId = workingNextOrderItemId;
      committedState.nextNotificationId = workingNextNotificationId;
      txLog.push({ op: 'COMMIT' });
      return result;
    } catch (err) {
      // Rollback discards working state
      txLog.push({ op: 'ROLLBACK' });
      throw err;
    }
  }

  return {
    withTransaction,
    state: committedState,
    txLog,
  };
}

test('Module 4 Scenario: Rolls back entire order when Product C has insufficient stock (6 available vs 10 requested)', async () => {
  const db = createInMemoryDb([
    { id: 1, sku: 'SKU-A', name: 'Product A', price: 10, stock_quantity: 20, low_stock_threshold: 5 },
    { id: 2, sku: 'SKU-B', name: 'Product B', price: 15, stock_quantity: 10, low_stock_threshold: 5 },
    { id: 3, sku: 'SKU-C', name: 'Product C', price: 25, stock_quantity: 6, low_stock_threshold: 5 },
  ]);

  await assert.rejects(
    () =>
      ordersService.createOrder(
        {
          userId: 1,
          customerName: 'Acme Corp',
          // Unsorted order in input to verify deadlock-safe ascending lock order [1, 2, 3]
          items: [
            { productId: 3, quantity: 10 },
            { productId: 1, quantity: 5 },
            { productId: 2, quantity: 3 },
          ],
        },
        db
      ),
    (err) => {
      assert.equal(err.statusCode, 409);
      assert.match(err.message, /Insufficient stock/);
      assert.equal(err.details.insufficientItems.length, 1);
      assert.equal(err.details.insufficientItems[0].productId, 3);
      assert.equal(err.details.insufficientItems[0].available, 6);
      assert.equal(err.details.insufficientItems[0].requested, 10);
      return true;
    }
  );

  // Verify zero partial inventory updates and zero saved orders
  assert.equal(db.state.products.get(1).stock_quantity, 20);
  assert.equal(db.state.products.get(2).stock_quantity, 10);
  assert.equal(db.state.products.get(3).stock_quantity, 6);
  assert.equal(db.state.orders.size, 0);
  assert.equal(db.state.orderItems.length, 0);
  assert.equal(db.txLog.at(-1).op, 'ROLLBACK');
});

test('Creates order atomically, calculates total, triggers low-stock alert, and restores stock on cancel', async () => {
  const db = createInMemoryDb([
    { id: 1, sku: 'SKU-A', name: 'Product A', price: 12.5, stock_quantity: 10, low_stock_threshold: 5 },
    { id: 2, sku: 'SKU-B', name: 'Product B', price: 30, stock_quantity: 8, low_stock_threshold: 5 },
  ]);

  const created = await ordersService.createOrder(
    {
      userId: 2,
      customerName: 'Global Logistics',
      items: [
        { productId: 2, quantity: 4 },
        { productId: 1, quantity: 2 },
      ],
    },
    db
  );

  // Verify total amount = 4*30 + 2*12.5 = 145
  assert.equal(created.order.totalAmount, 145);
  assert.equal(created.order.status, 'PENDING');
  assert.equal(db.state.products.get(1).stock_quantity, 8);
  assert.equal(db.state.products.get(2).stock_quantity, 4);

  // Product B dropped to 4 <= threshold 5 -> triggered low stock notification
  assert.equal(created.lowStockAlerts.length, 1);
  assert.equal(db.state.notifications.length, 1);

  // Cancel order and confirm stock restoration
  const cancelled = await ordersService.cancelOrder(created.order.id, db);
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(db.state.products.get(1).stock_quantity, 10);
  assert.equal(db.state.products.get(2).stock_quantity, 8);

  // Double-cancellation must fail
  await assert.rejects(
    () => ordersService.cancelOrder(created.order.id, db),
    (err) => err.statusCode === 400
  );
});

test('Auth & RBAC middleware blocks unauthenticated users and restricts Employee from product mutations', async () => {
  const employeeToken = jwt.sign(
    { sub: 2, email: 'emp@warehouse.com', name: 'Emp', role: 'Employee' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  // No token -> 401
  const unauthRes = await request(app).get('/api/products');
  assert.equal(unauthRes.status, 401);

  // Employee creating product -> 403
  const forbiddenRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${employeeToken}`)
    .send({
      sku: 'TEST-1',
      name: 'Test Item',
      category: 'General',
      price: 10,
      stockQuantity: 5,
    });
  assert.equal(forbiddenRes.status, 403);

  // Validation error on empty order -> 400
  const invalidOrderRes = await request(app)
    .post('/api/orders')
    .set('Authorization', `Bearer ${employeeToken}`)
    .send({
      customerName: 'A',
      items: [],
    });
  assert.equal(invalidOrderRes.status, 400);
});

