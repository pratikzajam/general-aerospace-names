import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';

function StatusBadge({ status }) {
  const cls =
    status === 'COMPLETED'
      ? 'badge-completed'
      : status === 'CANCELLED'
        ? 'badge-cancelled'
        : 'badge-pending';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  async function fetchOrders(targetPage = page) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: '10',
      });
      if (statusFilter) params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest(`/orders?${params.toString()}`);
      setOrders(res.data.items);
      setPagination(res.data.pagination);
    } catch (err) {
      setError(err.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchOrders(page);
  }, [page, statusFilter]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    fetchOrders(1);
  }

  async function viewOrderDetails(orderId) {
    setError('');
    try {
      const res = await apiRequest(`/orders/${orderId}`);
      setSelectedOrder(res.data.order);
    } catch (err) {
      setError(err.message || 'Failed to load order details.');
    }
  }

  async function handleComplete(order) {
    setError('');
    setSuccess('');
    try {
      await apiRequest(`/orders/${order.id}/complete`, { method: 'PATCH' });
      setSuccess(`Order ${order.orderNumber} marked as COMPLETED.`);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) => ({ ...prev, status: 'COMPLETED' }));
      }
      fetchOrders(page);
    } catch (err) {
      setError(err.message || 'Failed to complete order.');
    }
  }

  async function handleCancel(order) {
    setError('');
    setSuccess('');
    setCancellingId(order.id);
    try {
      await apiRequest(`/orders/${order.id}/cancel`, { method: 'PATCH' });
      setConfirmCancelId(null);
      setSuccess(`Order ${order.orderNumber} cancelled and stock restored.`);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder((prev) => ({ ...prev, status: 'CANCELLED' }));
      }
      fetchOrders(page);
    } catch (err) {
      setError(err.message || 'Failed to cancel order.');
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Order History</h1>
          <p className="page-subtitle">Track order fulfillment, inspect items, or cancel pending orders</p>
        </div>
        <Link to="/orders/new" className="btn btn-primary">
          + Create Order
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <form className="toolbar" onSubmit={handleSearchSubmit}>
          <input
            className="input"
            type="text"
            placeholder="Search order # or customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            Search
          </button>

          <select
            className="select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </form>

        {loading ? (
          <p>Loading orders...</p>
        ) : orders.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No orders found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td><code>{order.orderNumber}</code></td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{order.customerName}</div>
                      {order.createdByName && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          By: {order.createdByName}
                        </div>
                      )}
                    </td>
                    <td>{order.itemCount}</td>
                    <td>${order.totalAmount.toFixed(2)}</td>
                    <td><StatusBadge status={order.status} /></td>
                    <td>{new Date(order.createdAt).toLocaleString()}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => viewOrderDetails(order.id)}
                        >
                          Details
                        </button>
                        {order.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleComplete(order)}
                            >
                              Complete
                            </button>
                            {confirmCancelId === order.id ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={cancellingId === order.id}
                                  onClick={() => handleCancel(order)}
                                >
                                  {cancellingId === order.id ? 'Cancelling...' : 'Confirm Cancel'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={cancellingId === order.id}
                                  onClick={() => setConfirmCancelId(null)}
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => setConfirmCancelId(order.id)}
                              >
                                Cancel
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {selectedOrder && (
        <div className="modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <div className="card modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <div>
                <h2 className="card-title" style={{ margin: 0 }}>
                  Order {selectedOrder.orderNumber}
                </h2>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Customer: {selectedOrder.customerName}
                </div>
              </div>
              <StatusBadge status={selectedOrder.status} />
            </div>

            {selectedOrder.notes && (
              <p style={{ fontSize: '0.9rem', marginTop: 0 }}>
                <strong>Notes:</strong> {selectedOrder.notes}
              </p>
            )}

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th>Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.items.map((item) => (
                    <tr key={item.id}>
                      <td><code>{item.sku}</code></td>
                      <td>{item.name}</td>
                      <td>{item.quantity}</td>
                      <td>${item.unitPrice.toFixed(2)}</td>
                      <td>${item.lineTotal.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                marginTop: 16,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <strong>Total: ${selectedOrder.totalAmount.toFixed(2)}</strong>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelectedOrder(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

