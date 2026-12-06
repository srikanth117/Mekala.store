import { createContext, useEffect, useMemo, useState } from "react";
import { appwriteConfigured } from "../services/appwrite.js";
import {
  observeAdminAuthState,
  signOutAdmin,
} from "../services/adminAuthService.js";
import { getAuthErrorMessage } from "../services/authService.js";

export const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authReady, setAuthReady] = useState(!appwriteConfigured);

  useEffect(() => {
    if (!appwriteConfigured) return undefined;
    try {
      return observeAdminAuthState(
        (nextUser) => {
          setUser(nextUser);
          setAuthError("");
          setAuthReady(true);
        },
        (error) => {
          setAuthError(getAuthErrorMessage(error));
          setAuthReady(true);
        },
      );
    } catch (error) {
      setAuthError(getAuthErrorMessage(error));
      setAuthReady(true);
      return undefined;
    }
  }, []);

  const value = useMemo(
    () => ({ user, authError, authReady, signOut: signOutAdmin }),
    [user, authError, authReady],
  );
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}
