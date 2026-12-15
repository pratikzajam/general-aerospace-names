import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../api/client';

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadDashboard() {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, notifRes] = await Promise.all([
        apiRequest('/dashboard/summary'),
        apiRequest('/notifications?limit=15'),
      ]);
      setSummary(summaryRes.data);
      setNotifications(notifRes.data.notifications);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function markNotificationRead(id) {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function markAllRead() {
    try {
      await apiRequest('/notifications/read-all', { method: 'PATCH' });
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  if (loading) {
    return <div className="card">Loading dashboard metrics...</div>;
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Warehouse Dashboard</h1>
          <p className="page-subtitle">Real-time inventory, orders, and low-stock monitoring</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to="/orders/new" className="btn btn-primary">
            + Create Order
          </Link>
          <button type="button" className="btn btn-secondary" onClick={loadDashboard}>
            Refresh
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {summary && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Total Products</div>
              <div className="kpi-value">{summary.totalProducts}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Orders</div>
              <div className="kpi-value">{summary.totalOrders}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Pending Orders</div>
              <div className="kpi-value warn">{summary.pendingOrders}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Completed Orders</div>
              <div className="kpi-value success">{summary.completedOrders}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Low-Stock Products</div>
              <div className={`kpi-value ${summary.lowStockCount > 0 ? 'warn' : ''}`}>
                {summary.lowStockCount}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Revenue</div>
              <div className="kpi-value success">
                ${Number(summary.totalOrderRevenue || 0).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h2 className="card-title">Low-Stock Products ({summary.lowStockCount})</h2>
              {summary.lowStockProducts.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                  All active products are above their low-stock thresholds.
                </p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>Product</th>
                        <th>Stock</th>
                        <th>Threshold</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.lowStockProducts.map((item) => (
                        <tr key={item.id}>
                          <td>{item.sku}</td>
                          <td>{item.name}</td>
                          <td>
                            <span className="badge badge-low">{item.stockQuantity}</span>
                          </td>
                          <td>{item.lowStockThreshold}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 14,
                }}
              >
                <h2 className="card-title" style={{ margin: 0 }}>
                  Low-Stock Notifications ({summary.unreadNotificationsCount} unread)
                </h2>
                {summary.unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={markAllRead}
                  >
                    Mark All Read
                  </button>
                )}
              </div>

              {notifications.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>
                  No stock notifications triggered yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`alert ${n.isRead ? 'alert-warning' : 'alert-error'}`}
                      style={{
                        marginBottom: 0,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        opacity: n.isRead ? 0.7 : 1,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{n.message}</div>
                        <div style={{ fontSize: '0.78rem', marginTop: 2 }}>
                          {new Date(n.createdAt).toLocaleString()}
                        </div>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => markNotificationRead(n.id)}
                        >
                          Acknowledge
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

