import { createContext, useEffect, useMemo, useState } from "react";
import { appwriteConfigured } from "../services/appwrite.js";
import { getAuthErrorMessage, observeAuthState, signOutCurrentUser } from "../services/authService.js";

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authReady, setAuthReady] = useState(!appwriteConfigured);

  useEffect(() => {
    if (!appwriteConfigured) return undefined;

    try {
      return observeAuthState(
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
    () => ({ user, setUser, authError, authReady, signOut: signOutCurrentUser }),
    [user, authError, authReady],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
