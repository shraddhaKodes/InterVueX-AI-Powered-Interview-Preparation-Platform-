import { createContext, useContext, useEffect, useState } from "react";
import {
  loginUser,
  registerUser,
  loginWithGoogle,
  forgotPassword as forgotPasswordRequest,
  resetPassword as resetPasswordRequest,
  getUserProfile,
  logoutUser,
} from "../api/authApi.js";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await getUserProfile();
        if (cancelled) return;

        const meUser = res?.user || res;
        if (meUser?.id || meUser?._id) {
          setUser(meUser);
          setToken(null);
          setIsAuthenticated(true);
        } else {
          setUser(null);
          setToken(null);
          setIsAuthenticated(false);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setToken(null);
          setIsAuthenticated(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const saveSession = (data) => {
    const nextUser = data?.user || null;
    setUser(nextUser);
    setToken(null);
    setIsAuthenticated(Boolean(nextUser));
  };

  const clearSession = async () => {
    try {
      await logoutUser();
    } catch {
      // Ignore logout errors and still clear client state.
    }

    setToken(null);
    setUser(null);
    setIsAuthenticated(false);
  };

  const login = async (email, password) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await loginUser({ email, password });
      saveSession(data);
      return data;
    } catch (err) {
      const message =
        err.response?.data?.message || err.message || "Unable to sign in.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (payload) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await registerUser(payload);
      saveSession(data);
      return data;
    } catch (err) {
      const message =
        err.response?.data?.message || err.message || "Unable to sign up.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const googleLogin = async (idToken) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await loginWithGoogle(idToken);
      saveSession(data);
      return data;
    } catch (err) {
      const message =
        err.response?.data?.message || err.message || "Unable to sign in.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const forgotPassword = async (email) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await forgotPasswordRequest({ email });
      return data;
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.message ||
        "Unable to send reset email.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const resetPassword = async (token, password, confirmPassword) => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await resetPasswordRequest({
        token,
        password,
        confirmPassword,
      });
      return data;
    } catch (err) {
      const message =
        err.response?.data?.message ||
        err.message ||
        "Unable to reset password.";
      setError(message);
      throw new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await clearSession();
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated,
        isLoading,
        error,
        login,
        register,
        googleLogin,
        forgotPassword,
        resetPassword,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
