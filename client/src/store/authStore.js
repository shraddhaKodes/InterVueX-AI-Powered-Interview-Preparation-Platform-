import { create } from "zustand";
import {
  getUserProfile,
  loginUser,
  logoutUser,
  registerUser,
} from "../api/authApi";

const applySession = (set, data) => {
  const nextUser = data?.user || null;
  set({
    user: nextUser,
    token: null,
    isAuthenticated: Boolean(nextUser),
    error: null,
  });
};

const initializeSession = async (set) => {
  try {
    const response = await getUserProfile();
    const nextUser = response?.user || response;
    if (nextUser?.id || nextUser?._id) {
      set({ user: nextUser, token: null, isAuthenticated: true, error: null });
      return;
    }
  } catch {
    // Ignore and leave the store unauthenticated.
  }

  set({ user: null, token: null, isAuthenticated: false, error: null });
};

export const useAuthStore = create((set) => {
  void initializeSession(set);

  return {
    user: null,
    token: null,
    isAuthenticated: false,
    isLoading: false,
    error: null,

    login: async (credentials) => {
      set({ isLoading: true, error: null });

      try {
        const data = await loginUser(credentials);
        applySession(set, data);

        set({ isLoading: false });
        return data;
      } catch (error) {
        const message = error.response?.data?.message || "Unable to sign in.";
        set({ error: message, isLoading: false });
        throw new Error(message, { cause: error });
      }
    },

    register: async (payload) => {
      set({ isLoading: true, error: null });

      try {
        const data = await registerUser(payload);
        applySession(set, data);

        set({ isLoading: false });
        return data;
      } catch (error) {
        const message =
          error.response?.data?.message || "Unable to create account.";
        set({ error: message, isLoading: false });
        throw new Error(message, { cause: error });
      }
    },

    setGoogleSession: (data) => {
      applySession(set, data);
    },

    logout: async () => {
      try {
        await logoutUser();
      } catch {
        // Ignore and clear the local auth state.
      }

      set({
        user: null,
        token: null,
        isAuthenticated: false,
        error: null,
      });
    },

    clearError: () => set({ error: null }),
  };
});
