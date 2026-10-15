import { useCallback, useEffect, useState } from "react";
import {
  getCurrentUser,
  login as apiLogin,
  register as apiRegister,
  logout as apiLogout,
} from "../api/authApi";
import { AccountContext } from "./account";

// Single source of truth for the signed-in user. The user object comes
// from the backend only — never from local caches or hardcoded values.
// A stored token alone proves nothing; only a successful getCurrentUser()
// marks the session authenticated.
export function AccountProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem("token") || "";
    } catch {
      return "";
    }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const data = await getCurrentUser();
      setUser(data);
      setError("");
      return data;
    } catch (err) {
      setUser(null);
      setToken("");
      setError(err.message || "Session expired. Please sign in again.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const login = useCallback(async (credentials) => {
    setLoading(true);
    try {
      const { token: freshToken, user: freshUser } = await apiLogin(credentials);
      setToken(freshToken);
      setUser(freshUser);
      setError("");
      try {
        if (freshUser?.email) localStorage.setItem("hris_actor_email", freshUser.email);
      } catch {
        /* storage unavailable */
      }
      return freshUser;
    } catch (err) {
      setError(err.message || "Sign in failed. Please try again.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(async (userData) => {
    setLoading(true);
    try {
      const result = await apiRegister(userData);
      setError("");
      return result;
    } catch (err) {
      setError(err.message || "Registration failed. Please try again.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    apiLogout();
    setUser(null);
    setToken("");
    setError("");
  }, []);

  useEffect(() => {
    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- initial auth resolution
      setLoading(false);
      return;
    }
    reload();
  }, [reload, token]);

  return (
    <AccountContext.Provider
      value={{ user, account: user, token, loading, error, login, register, logout, reload }}
    >
      {children}
    </AccountContext.Provider>
  );
}
