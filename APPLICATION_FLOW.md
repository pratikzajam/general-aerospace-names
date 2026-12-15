# Inventory & Order Management System — Application Flow & Architecture

## 1. System Overview

This application is a full-stack **Inventory and Order Management System** designed for warehouse operations, built with:
- **Frontend:** React.js (Vite, React Router, Context API)
- **Backend:** Node.js + Express.js (REST API, Zod validation, JWT + bcrypt authentication)
- **Database:** PostgreSQL (`pg` connection pool, SQL migrations, ACID transactions with row-level locking)

---

## 2. High-Level Architecture

```mermaid
flowchart LR
    Client["React.js Frontend (Vite)"] -->|"HTTP + JWT Bearer Token"| API["Express.js REST API"]
    API --> AuthMW["Auth & Role Middleware (JWT + RBAC)"]
    AuthMW --> ValMW["Zod Request Validation"]
    ValMW --> Services["Business Logic Services"]
    Services -->|"Parameterized SQL / Transactions"| PG[("PostgreSQL Database")]
```

### Role-Based Access Matrix

| Capability | Admin | Employee |
| :--- | :---: | :---: |
| Register / Login | Yes | Yes |
| View Dashboard & Reporting | Yes | Yes |
| View / Search / Filter Products | Yes | Yes |
| Create / Update / Delete Products | Yes | No (`403 Forbidden`) |
| Create Orders (Multi-Product) | Yes | Yes |
| View Order History & Details | Yes | Yes |
| Complete / Cancel Eligible Orders | Yes | Yes |
| View & Acknowledge Low-Stock Alerts | Yes | Yes |

---

## 3. Database Schema & Relationships

```mermaid
erDiagram
    USERS ||--o{ ORDERS : creates
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : referenced_in
    PRODUCTS ||--o{ NOTIFICATIONS : triggers

    USERS {
        serial id PK
        varchar name
        varchar email UK
        varchar password_hash
        varchar role "Admin | Employee"
        timestamptz created_at
    }

    PRODUCTS {
        serial id PK
        varchar sku UK "Unique among active products"
        varchar name
        text description
        varchar category
        numeric price
        integer stock_quantity
        integer low_stock_threshold
        timestamptz deleted_at "Soft delete"
        timestamptz created_at
        timestamptz updated_at
    }

    ORDERS {
        serial id PK
        varchar order_number UK
        integer user_id FK
        varchar customer_name
        varchar status "PENDING | COMPLETED | CANCELLED"
        numeric total_amount
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    ORDER_ITEMS {
        serial id PK
        integer order_id FK
        integer product_id FK
        integer quantity
        numeric unit_price "Price snapshot at order time"
        numeric line_total
    }

    NOTIFICATIONS {
        serial id PK
        integer product_id FK
        varchar type "LOW_STOCK"
        text message
        boolean is_read
        timestamptz created_at
    }
```

### Key Schema Design Decisions
1. **Price Snapshots (`order_items.unit_price`):** Order line items store the product price at the time the order was placed so future price updates never alter historical order totals or revenue reports.
2. **Soft Delete (`products.deleted_at`):** Deleting a product sets `deleted_at` instead of removing the row, preserving referential integrity for historical `order_items`. A partial unique index enforces SKU uniqueness across active products (`WHERE deleted_at IS NULL`).
3. **Database Constraints:** `CHECK (stock_quantity >= 0)`, `CHECK (price >= 0)`, and `CHECK (quantity > 0)` act as a final safety net inside PostgreSQL alongside application-level checks.

---

## 4. Application Flows

### 4.1 Authentication & Authorization Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as React Login Page
    participant API as Express /api/auth
    participant DB as PostgreSQL

    User->>UI: Enter email & password (or register)
    UI->>API: POST /api/auth/register or /login
    API->>API: Validate payload (Zod)
    alt Register
        API->>API: Hash password with bcrypt (salt rounds = 10)
        API->>DB: INSERT INTO users (role: Admin | Employee)
    else Login
        API->>DB: SELECT user by email
        API->>API: bcrypt.compare(password, password_hash)
    end
    API-->>UI: 200/201 + JWT token + user profile
    UI->>UI: Store token & user in AuthContext / localStorage
    UI->>API: Subsequent requests with Authorization: Bearer <token>
    API->>API: Verify JWT & enforce role (requireRole('Admin'))
```

---

### 4.2 Inventory Management & Low-Stock Notification Flow

1. **Create / Update Product (Admin Only):**
   - Request validated by Zod (`sku`, `name`, `category`, `price >= 0`, `stockQuantity >= 0`, `lowStockThreshold >= 0`).
   - Duplicate active SKU returns `409 Conflict`.
   - If `stockQuantity <= lowStockThreshold`, a `LOW_STOCK` record is inserted into `notifications`.
2. **Listing, Search, Filter & Pagination:**
   - `GET /api/products?search=&category=&page=1&limit=10&lowStock=false`
   - Filters active products (`deleted_at IS NULL`) using parameterized `ILIKE` search across `name` and `sku`, exact `category` filter, and SQL `LIMIT`/`OFFSET` pagination alongside total counts.
3. **Delete Product (Admin Only):**
   - Marks `deleted_at = NOW()` so active inventory hides the product while past orders remain intact.

---

### 4.3 Order Creation, Transaction & Concurrency Flow (Critical)

This is the core transactional workflow ensuring **zero partial updates** and **no overselling under concurrent requests**.

```mermaid
flowchart TD
    Start["POST /api/orders (items: A=5, B=3, C=10)"] --> Merge["Aggregate duplicate productIds in payload"]
    Merge --> Sort["Sort productIds ascending (Deadlock prevention)"]
    Sort --> Begin["BEGIN PostgreSQL Transaction"]
    Begin --> Lock["SELECT ... FROM products WHERE id = ANY($ids) AND deleted_at IS NULL ORDER BY id FOR UPDATE"]
    Lock --> Check{"All products exist AND stock_quantity >= requested_qty?"}
    Check -- "No (e.g. Product C has 6 < 10)" --> Rollback["ROLLBACK Transaction"]
    Rollback --> Err["Return 409 Conflict with item shortage details (No stock deducted, no order saved)"]
    Check -- "Yes" --> Calc["Calculate unit_price & total_amount from locked DB rows"]
    Calc --> Deduct["UPDATE products SET stock_quantity = stock_quantity - qty"]
    Deduct --> InsertOrder["INSERT INTO orders (status = 'PENDING', total_amount)"]
    InsertOrder --> InsertItems["INSERT INTO order_items (unit_price snapshot)"]
    InsertItems --> LowStock{"New stock_quantity <= low_stock_threshold?"}
    LowStock -- "Yes" --> Notify["INSERT INTO notifications (LOW_STOCK)"]
    LowStock -- "No" --> Commit["COMMIT Transaction"]
    Notify --> Commit
    Commit --> Success["Return 201 Created with full order + items"]
```

#### Why This Handles Concurrency Safely
- **Row-Level Pessimistic Locking (`FOR UPDATE`):** If two employees submit orders at the exact same millisecond for Product C (which has 6 units left), PostgreSQL acquires an exclusive row lock for the first transaction. The second transaction waits until the first `COMMIT`s or `ROLLBACK`s, then reads the updated `stock_quantity`—preventing lost updates and negative inventory.
- **Deadlock Prevention:** Because requested `productId`s are sorted in ascending order before `SELECT ... FOR UPDATE`, two concurrent orders containing `[Product A, Product B]` and `[Product B, Product A]` always acquire locks in the exact same order (`A` then `B`), eliminating circular lock waits.
- **All-or-Nothing Atomicity:** If Product A (5) and Product B (3) have enough stock, and Product C (10 requested, 6 available) fails validation, `ROLLBACK` ensures neither Product A nor Product B has its stock reduced and no partial order row exists.

---

### 4.4 Order Lifecycle & Cancellation Flow

```mermaid
stateDiagram-v2
    [*] --> PENDING: Order Created (Stock Deducted Atomically)
    PENDING --> COMPLETED: PATCH /api/orders/:id/complete
    PENDING --> CANCELLED: PATCH /api/orders/:id/cancel (Stock Restored Atomically)
    COMPLETED --> [*]
    CANCELLED --> [*]
```

- **Completing an Order (`PENDING -> COMPLETED`):** Marks the warehouse order as fulfilled/dispatched. Cannot complete an already cancelled or completed order.
- **Cancelling an Order (`PENDING -> CANCELLED`):**
  1. Begins a PostgreSQL transaction.
  2. Locks the order row (`SELECT ... FROM orders WHERE id = $1 FOR UPDATE`).
  3. Verifies `status === 'PENDING'`. (If `CANCELLED` or `COMPLETED`, rolls back and returns `400 Bad Request` so stock can never be restored twice.)
  4. Locks associated `products` rows in ascending `product_id` order (`FOR UPDATE`) and increments `stock_quantity += item.quantity`.
  5. Updates `orders.status = 'CANCELLED'` and commits.

---

### 4.5 Dashboard & Reporting Flow

`GET /api/dashboard/summary` aggregates real-time warehouse metrics from PostgreSQL:
- **Total Products:** Count of active products (`deleted_at IS NULL`).
- **Total Orders:** Count of all orders.
- **Pending Orders:** Count of orders with `status = 'PENDING'`.
- **Completed Orders:** Count of orders with `status = 'COMPLETED'`.
- **Low-Stock Products:** Active products where `stock_quantity <= low_stock_threshold`.
- **Total Order Revenue:** `SUM(total_amount)` for active/fulfilled orders (`status IN ('PENDING', 'COMPLETED')`, excluding `CANCELLED`).
- **Unread Notifications:** Recent `LOW_STOCK` alert records.

---

### 4.6 Frontend Navigation & User Journey (React.js)

1. **`/login` (Login & Register):** Users sign in (or register a new account). JWT and role (`Admin` / `Employee`) are persisted in `localStorage` and React `AuthContext`.
2. **`/` (Dashboard Summary):** Displays KPI cards (products, orders, pending, completed, revenue, low-stock count), a Low-Stock Products table, and dismissible/mark-as-read Low-Stock Notifications.
3. **`/products` (Product Listing):** Search by name/SKU, filter by category or low-stock status, paginate results. Admins see `+ Add Product`, `Edit`, and `Delete` controls; Employees have read-only inventory access.
4. **`/products/new` & `/products/:id/edit` (Admin Only):** Form to create or edit product SKU, name, category, price, stock quantity, and low-stock threshold.
5. **`/orders/new` (Create Order):** Add multiple products and quantities to an order cart, preview estimated total and available stock, and submit. Displays clear validation/insufficient-stock errors if any item lacks stock.
6. **`/orders` (Order History):** Lists all orders with status filters, expandable/modal line-item breakdown, and `Mark Completed` / `Cancel Order` buttons for `PENDING` orders.

