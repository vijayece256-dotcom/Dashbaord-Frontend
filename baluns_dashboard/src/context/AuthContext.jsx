import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../config/env.js";
import { jwtDecode } from "jwt-decode";
const AuthContext = createContext(null);
const SESSION_KEY = "baluns_auth_session";

function parseReportingManager(value) {
  const flag = String(value ?? "").trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  if (flag === "false" || flag === "0") return false;
  return undefined;
}

function readReportingManager(data, decoded, previous = false) {
  const flags = [data.profile?.isReportingManager, data.isReportingManager].map(parseReportingManager);
  if (flags.includes(true)) return true;
  if (flags.includes(false)) return false;
  return parseReportingManager(decoded.isReportingManager) ?? previous;
}

function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY));
    if (!saved?.token) return null;
    return saved;
  } catch {
    return null;
  }
}

// "vijay.kumar@baluns.com" -> "Vijay Kumar" (until the API gives us a name)
const nameFromEmail = (email) =>
  email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loadSession);
  const [serverStatus, setServerStatus] = useState("checking");
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const refreshRequest = useRef(null);

  useEffect(() => {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }, [session]);

  const refreshIfExpired = useCallback(() => {
    const current = sessionRef.current;
    if (!current || Date.parse(current.expiresAt) > Date.now()) return;
    if (refreshRequest.current?.session === current) return refreshRequest.current.promise;
    if (!current.refreshToken) {
      setSession((previous) => previous === current ? null : previous);
      return;
    }

    const promise = (async () => {
      try {
        const response = await fetch(API_BASE_URL + "/v1/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshtoken: current.refreshToken }),
        });
        if (response.status === 401 || response.status === 403) {
          setSession((previous) => previous === current ? null : previous);
          return;
        }
        if (!response.ok) return;

        const data = await response.json();
        const decoded = jwtDecode(data.token);
        setSession((previous) => previous === current ? {
          ...previous,
          token: data.token,
          refreshToken: data.refreshtoken ?? previous.refreshToken,
          expiresAt: data.expiresAt,
          refreshExpiresAt: data.refreshExpiresAt ?? previous.refreshExpiresAt,
          user: {
            ...previous.user,
            role: data.profile?.userType ?? data.userType ?? decoded.userType ?? previous.user.role,
            isReportingManager: readReportingManager(data, decoded, previous.user.isReportingManager),
          },
        } : previous);
      } catch {
        // A health check or returning to the tab can retry after a network failure.
      } finally {
        if (refreshRequest.current?.session === current) refreshRequest.current = null;
      }
    })();
    refreshRequest.current = { session: current, promise };
    return promise;
  }, []);

  const checkServer = useCallback(async (showChecking = false) => {
    if (showChecking) setServerStatus("checking");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(API_BASE_URL + "/healthCheck", { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw Error("Server health check failed.");
    } catch {
      setServerStatus("offline");
      return false;
    } finally {
      clearTimeout(timeout);
    }
    await refreshIfExpired();
    setServerStatus("online");
    return true;
  }, [refreshIfExpired]);

  useEffect(() => {
    void checkServer();
    const timer = setInterval(checkServer, 15000);
    return () => clearInterval(timer);
  }, [checkServer]);

  useEffect(() => {
    if (!session?.expiresAt || serverStatus !== "online") return;
    const expiry = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(refreshIfExpired, Math.max(0, expiry - Date.now()));
    return () => clearTimeout(timer);
  }, [session?.expiresAt, serverStatus, refreshIfExpired]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshIfExpired();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshIfExpired]);

  // ---------- Sign in / out ----------

  // The Login page calls this with the backend's response
  const signIn = (data, email) => {
    const decoded = jwtDecode(data.token);
    const profile = data.profile ?? {};
    const firstName = profile.firstname ?? profile.firstName ?? "";
    const lastName = profile.lastname ?? profile.lastName ?? "";

    setSession({
      token: data.token,
      refreshToken: data.refreshtoken,
      expiresAt: data.expiresAt,
      refreshExpiresAt: data.refreshExpiresAt,
      user: {
        id: data.employeeId ?? decoded.sub ?? "",
        email: profile.email ?? email,
        name: `${firstName} ${lastName}`.trim() || nameFromEmail(email),
        role: profile.userType ?? data.userType ?? decoded.userType ?? "user",
        featureAccess: Array.isArray(profile.featureAccess)
          ? profile.featureAccess
          : [],
        isReportingManager: readReportingManager(data, decoded),
        designation: profile.designation?.name ?? "",
        team: profile.team?.name ?? "",
        phoneNumber: profile.phonenumber ?? profile.phoneNumber ?? profile.phone ?? "",
        avatar: "",
        mustChangePassword:
          data.message === "NEW_PASSWORD_REQUIRED",
      },
    });
  };

  const logout = () => setSession(null);

  // Will be replaced when we connect the password endpoint
  // Used by the first-login page (temporary password) and the Settings > Profile tab
  const changePassword = async ({ currentPassword, newPassword, confirmPassword }) => {
    const current = sessionRef.current;
    if (!current) return { ok: false, error: "You are not signed in." };

    try {
      const response = await fetch(`${API_BASE_URL}/v1/auth/password`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${current.token}`,
        },
        // CHECK these two field names against Swagger (PUT /auth/password)
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401) {
          return {
            ok: false,
            error: data.message || "Current password is incorrect, or your session has expired.",
          };
        }
        return { ok: false, error: data.message || "Could not change the password. Try again." };
      }

      // Password is set: clear the "must change" flag. If the server sent fresh
      // tokens, use them.
      setSession((prev) =>
        prev && {
          ...prev,
          token: data.token ?? prev.token,
          refreshToken: data.refreshtoken ?? prev.refreshToken,
          expiresAt: data.expiresAt ?? prev.expiresAt,
          refreshExpiresAt: data.refreshExpiresAt ?? prev.refreshExpiresAt,
          user: { ...prev.user, mustChangePassword: false },
        }
      );

      return { ok: true };
    } catch {
      return { ok: false, error: "Cannot reach the server. Check that the backend is running." };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user: session?.user ?? null,
        token: session?.token ?? null,
        isAdmin: session?.user?.role === "admin",
        serverStatus,
        checkServer,
        signIn,
        logout,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
