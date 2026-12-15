const bcrypt = require('bcrypt');
const { pool } = require('../config/db');

async function seedDatabase() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const adminHash = await bcrypt.hash('Admin@123', 10);
    const employeeHash = await bcrypt.hash('Employee@123', 10);

    await client.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES
         ('Warehouse Admin', 'admin@warehouse.com', $1, 'Admin'),
         ('Warehouse Employee', 'employee@warehouse.com', $2, 'Employee')
       ON CONFLICT (email) DO NOTHING`,
      [adminHash, employeeHash]
    );

    const sampleProducts = [
      {
        sku: 'ELEC-1001',
        name: 'Wireless Barcode Scanner',
        description: '2D handheld Bluetooth warehouse scanner',
        category: 'Electronics',
        price: 129.99,
        stockQuantity: 25,
        lowStockThreshold: 8,
      },
      {
        sku: 'ELEC-1002',
        name: 'Thermal Shipping Label Printer',
        description: 'High-speed 4x6 direct thermal label printer',
        category: 'Electronics',
        price: 189.5,
        stockQuantity: 6,
        lowStockThreshold: 10,
      },
      {
        sku: 'PACK-2001',
        name: 'Heavy-Duty Corrugated Boxes (25-Pack)',
        description: '18x14x12 double-wall shipping cartons',
        category: 'Packaging',
        price: 45.0,
        stockQuantity: 80,
        lowStockThreshold: 15,
      },
      {
        sku: 'PACK-2002',
        name: 'Industrial Packing Tape Rolls (12-Pack)',
        description: 'Clear 2-inch acrylic adhesive tape',
        category: 'Packaging',
        price: 24.99,
        stockQuantity: 42,
        lowStockThreshold: 10,
      },
      {
        sku: 'SAFE-3001',
        name: 'Steel-Toe Safety Boots',
        description: 'Slip-resistant warehouse protective footwear',
        category: 'Safety',
        price: 95.0,
        stockQuantity: 18,
        lowStockThreshold: 5,
      },
      {
        sku: 'TOOL-4001',
        name: 'Hydraulic Pallet Jack',
        description: '5500 lb capacity standard fork pallet truck',
        category: 'Equipment',
        price: 449.0,
        stockQuantity: 4,
        lowStockThreshold: 5,
      },
    ];

    for (const p of sampleProducts) {
      const inserted = await client.query(
        `INSERT INTO products (sku, name, description, category, price, stock_quantity, low_stock_threshold)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (LOWER(sku)) WHERE deleted_at IS NULL DO NOTHING
         RETURNING id, name, sku, stock_quantity, low_stock_threshold`,
        [
          p.sku,
          p.name,
          p.description,
          p.category,
          p.price,
          p.stockQuantity,
          p.lowStockThreshold,
        ]
      );

      if (inserted.rowCount > 0) {
        const prod = inserted.rows[0];
        if (prod.stock_quantity <= prod.low_stock_threshold) {
          await client.query(
            `INSERT INTO notifications (product_id, type, message)
             VALUES ($1, 'LOW_STOCK', $2)`,
            [
              prod.id,
              `Low stock alert: ${prod.name} (${prod.sku}) has ${prod.stock_quantity} unit(s) left (threshold: ${prod.low_stock_threshold}).`,
            ]
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('Seed completed successfully.');
    console.log('Demo Admin:    admin@warehouse.com / Admin@123');
    console.log('Demo Employee: employee@warehouse.com / Employee@123');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seedDatabase()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });

