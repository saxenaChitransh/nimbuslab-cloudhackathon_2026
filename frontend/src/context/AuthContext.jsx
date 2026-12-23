import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState(null);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await apiRequest('/api/config');
      setConfig(cfg);
      setApiError(null);
    } catch (err) {
      setApiError(err.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      await loadConfig();
      const token = getStoredToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const res = await apiRequest('/api/auth/me');
        if (active) setUser(res.user);
      } catch {
        setStoredToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [loadConfig]);

  const login = async (email, password) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async ({ name, organization, email, password }) => {
    const res = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { name, organization, email, password },
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        config,
        loading,
        apiError,
        isAdmin: user?.role === 'admin',
        login,
        register,
        logout,
        reloadConfig: loadConfig,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
