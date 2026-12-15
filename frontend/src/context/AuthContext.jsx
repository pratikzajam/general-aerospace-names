import { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem('oms_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser);
  const [token, setToken] = useState(() => localStorage.getItem('oms_token'));

  useEffect(() => {
    function handleStorageChange(e) {
      if (e.key === 'oms_token' || e.key === 'oms_user' || e.key === null) {
        setToken(localStorage.getItem('oms_token'));
        setUser(readStoredUser());
      }
    }
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  useEffect(() => {
    if (!token) return;
    apiRequest('/auth/me')
      .then((res) => {
        const freshUser = res.data.user;
        localStorage.setItem('oms_user', JSON.stringify(freshUser));
        setUser(freshUser);
      })
      .catch(() => {
        setToken(localStorage.getItem('oms_token'));
        setUser(readStoredUser());
      });
  }, [token]);

  function saveSession(nextToken, nextUser) {
    localStorage.setItem('oms_token', nextToken);
    localStorage.setItem('oms_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }

  async function login(email, password) {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    saveSession(res.data.token, res.data.user);
    return res.data.user;
  }

  async function register({ name, email, password, role }) {
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role }),
    });
    saveSession(res.data.token, res.data.user);
    return res.data.user;
  }

  function logout() {
    localStorage.removeItem('oms_token');
    localStorage.removeItem('oms_user');
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user),
        isAdmin: user?.role === 'Admin',
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

