# Warehouse Inventory & Order Management System

A full-stack Inventory and Order Management System built with **React.js**, **Express.js**, and **PostgreSQL**.

For a detailed visual breakdown of the system architecture, database ER diagram, and step-by-step workflows, see [APPLICATION_FLOW.md](./APPLICATION_FLOW.md).

---

## Tech Stack

- **Frontend:** React.js (Vite), React Router, Context API
- **Backend:** Node.js, Express.js, Zod validation, `bcrypt`, `jsonwebtoken`
- **Database:** PostgreSQL (`pg` connection pool + SQL migrations)

---

## Quick Start

### 1. Start PostgreSQL
Using the included Docker Compose file:
```bash
docker compose up -d
```
Or point `backend/.env` to an existing PostgreSQL instance.

### 2. Backend Setup
```bash
cd backend
cp .env.example .env
npm install
npm run migrate
npm run seed
npm run dev
```
The API runs on `http://localhost:5000`.

#### Seeded Demo Accounts
- **Admin:** `admin@warehouse.com` / `Admin@123`
- **Employee:** `employee@warehouse.com` / `Employee@123`

### 3. Frontend Setup
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
The React dashboard runs on `http://localhost:5173`.

---

## Database Transactions & Concurrent Order Handling

All stock-mutating order operations (`POST /api/orders` and `PATCH /api/orders/:id/cancel`) execute inside an explicit PostgreSQL ACID transaction (`BEGIN` → operations → `COMMIT`, or `ROLLBACK` on any error):

1. **Aggregate & Sort Product IDs:** Duplicate `productId` lines in an order payload are summed first, then sorted in ascending order (`ORDER BY id ASC`) before acquiring database locks.
2. **Pessimistic Row-Level Locking (`FOR UPDATE`):**
   ```sql
   SELECT id, sku, name, price, stock_quantity, low_stock_threshold
   FROM products
   WHERE id = ANY($1::int[]) AND deleted_at IS NULL
   ORDER BY id ASC
   FOR UPDATE;
   ```
   - **Prevents Overselling:** Concurrent requests for the same product serialize at the locked row, ensuring the second transaction reads the post-deduction `stock_quantity`.
   - **Prevents Deadlocks:** Deterministic ascending lock order guarantees two overlapping multi-item orders (`[A, B]` and `[B, A]`) never deadlock.
3. **All-or-Nothing Validation:** Stock availability for *every* requested item is verified before any `UPDATE products` or `INSERT INTO orders` runs. If Product C has 6 units available and 10 are requested, an `AppError` (HTTP `409 Conflict`) is thrown, triggering `ROLLBACK`—zero stock is deducted for Products A or B, and no incomplete order is saved.
4. **Order Cancellation Restoration:** Cancelling a `PENDING` order locks both the order row (`FOR UPDATE`) and its product rows (`ORDER BY id ASC FOR UPDATE`), prevents double-cancellation, restores stock atomically, and marks the order `CANCELLED`.

---

## Running Tests

```bash
cd backend
npm test
```

## API Testing

Import `postman_collection.json` into Postman, or open the public Postman links directly:
- **Public Postman Workspace:** https://go.postman.co/workspace/Inventory-%26-Order-Management-Sy~5bf95fda-88dd-438a-bd8e-91841d8c29be/overview
- **Public Postman API Docs:** https://documenter.getpostman.com/view/29358204/2sBYPy2rKH

Run **Auth → Login (Admin)** (which auto-saves the JWT token to `{{token}}`), and test all endpoints including **Create Order (Module 4 Rollback Scenario)**.

---

## Deploying to Vercel (Backend + Frontend)

Deploy this repository as **two Vercel projects** from the same GitHub repo:

### 1. Backend Project (`backend/`)
- **Root Directory:** `backend`
- **Entrypoint / Config:** `backend/api/index.js` and `backend/vercel.json` are already configured.
- **Environment Variables:**
  - `DATABASE_URL` (your Neon pooled connection string)
  - `JWT_SECRET` (strong random secret)
  - `JWT_EXPIRES_IN=7d`
  - `NODE_ENV=production`
  - `CORS_ORIGIN=https://<your-frontend-project>.vercel.app`

### 2. Frontend Project (`frontend/`)
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite` (`npm run build` → `dist`)
- **SPA Routing:** `frontend/vercel.json` is already configured.
- **Environment Variable:**
  - `VITE_API_BASE_URL=https://<your-backend-project>.vercel.app/api`


