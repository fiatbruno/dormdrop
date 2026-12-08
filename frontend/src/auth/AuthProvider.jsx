
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { AuthContext } from "./AuthContext";
import {
  getToken,
  subscribe,
  login,
  logout,
} from "./session";

import { getProfile } from "../api/profileApi";

export default function AuthProvider({ children }) {
  const token = useSyncExternalStore(
    subscribe,
    getToken
  );

  const [sessionProfile, setSessionProfile] = useState(null);
  const profileRequestId = useRef(0);

  const refreshSessionProfile = useCallback(async () => {
    if (!token || getToken() !== token) return;

    const requestId = ++profileRequestId.current;
    const profile = await getProfile().catch(() => null);
    if (requestId === profileRequestId.current && getToken() === token) {
      setSessionProfile({ token, profile });
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;

    void refreshSessionProfile();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshSessionProfile();
    };
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);

    return () => {
      profileRequestId.current += 1;
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
    };
  }, [token, refreshSessionProfile]);

  const isAuthenticated = Boolean(token);
  const profile = sessionProfile?.token === token ? sessionProfile.profile : null;
  const adminChecking = isAuthenticated && sessionProfile?.token !== token;
  const isAdmin =
    Array.isArray(profile?.capabilities) &&
    profile.capabilities.includes("VIEW_MEMBER_DIRECTORY");

  return (
    <AuthContext.Provider
      value={{
        token,
        isAuthenticated,
        isAdmin,
        adminChecking,
        profilePictureUrl: profile?.profilePictureUrl,
        refreshSessionProfile,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
