import {
  observeAuthState,
  signIn,
  signOutCurrentUser,
} from "./authService.js";

export function observeAdminAuthState(onUserChanged, onError) {
  return observeAuthState(onUserChanged, onError);
}

export function signInAdmin({ email, password }) {
  return signIn({ email, password });
}

export function signOutAdmin() {
  return signOutCurrentUser();
}
