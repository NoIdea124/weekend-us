'use client';

import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User, Couple } from '@/types';

interface AuthState {
  user: User | null;
  couple: Couple | null;
  partner: User | null;
  token: string | null;
  isLoading: boolean;
  login: (phone: string, code: string) => Promise<boolean>;
  logout: () => void;
  refreshCouple: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [couple, setCouple] = useState<Couple | null>(null);
  const [partner, setPartner] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const savedToken = localStorage.getItem('weekend_us_token');
    if (savedToken) {
      setToken(savedToken);
      fetchUser(savedToken);
    } else {
      setIsLoading(false);
    }
  }, []);

  async function fetchUser(authToken: string) {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user);
        if (data.couple) {
          setCouple(data.couple);
          setPartner(data.partner);
        }
      } else {
        // Token invalid or user gone (e.g. DB reset) — clear everything
        localStorage.removeItem('weekend_us_token');
        sessionStorage.removeItem('weekend_us_generating');
        setToken(null);
      }
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }

  const login = async (phone: string, _code: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('weekend_us_token', data.token);
      if (data.couple) {
        setCouple(data.couple);
        setPartner(data.partner);
      }
      return true;
    } catch {
      return false;
    }
  };

  const logout = () => {
    localStorage.removeItem('weekend_us_token');
    setToken(null);
    setUser(null);
    setCouple(null);
    setPartner(null);
  };

  const refreshCouple = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/couple/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCouple(data.couple);
        setPartner(data.partner);
      }
    } catch {
      // ignore
    }
  }, [token]);

  return (
    <AuthContext.Provider value={{ user, couple, partner, token, isLoading, login, logout, refreshCouple }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
