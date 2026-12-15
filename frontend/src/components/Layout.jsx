import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { user, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="brand">
            <h1 className="brand-title">Warehouse OMS</h1>
            <p className="brand-subtitle">Inventory &amp; Order Control</p>
          </div>
          <nav className="nav-links">
            <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Dashboard
            </NavLink>
            <NavLink to="/products" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Products
            </NavLink>
            {isAdmin && (
              <NavLink to="/products/new" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                Add Product
              </NavLink>
            )}
            <NavLink to="/orders/new" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Create Order
            </NavLink>
            <NavLink to="/orders" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Orders History
            </NavLink>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="user-pill">
            <div className="user-name">{user?.name}</div>
            <div className="user-role">{user?.role}</div>
          </div>
          <button type="button" className="btn btn-secondary" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
      </aside>

      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}

