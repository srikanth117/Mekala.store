import { createContext, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../hooks/useAuth.js";
import {
  addUserCartItem,
  clearUserCart,
  clearGuestCart,
  getCartErrorMessage,
  mergeGuestCart,
  observeUserCart,
  readGuestCart,
  removeUserCartItem,
  saveGuestCart,
  setUserCartItemQuantity,
} from "../services/cartService.js";

export const CartContext = createContext(null);

function updateItemQuantity(items, product, quantity) {
  const existing = items.find((item) => item.id === product.id);
  if (quantity < 1) return items.filter((item) => item.id !== product.id);
  return existing
    ? items.map((item) => item.id === product.id ? { ...item, quantity } : item)
    : [...items, { ...product, quantity }];
}

export function CartProvider({ children }) {
  const [initialCart] = useState(readGuestCart);
  const [items, setItems] = useState(initialCart.items);
  const [cartError, setCartError] = useState(initialCart.error);
  const [cartNotice, setCartNotice] = useState(null);
  const [syncedUserId, setSyncedUserId] = useState(null);
  const [syncFailedUserId, setSyncFailedUserId] = useState(null);
  const itemsRef = useRef(initialCart.items);
  const guestCartIdRef = useRef(initialCart.cartId);
  const cartNoticeIdRef = useRef(0);
  const { user } = useAuth();
  const userId = user?.uid || null;
  const cartReady = userId ? syncedUserId === userId : syncedUserId === null;
  const cartLoading = userId
    ? syncedUserId !== userId && syncFailedUserId !== userId
    : syncedUserId !== null;

  const setCurrentItems = useCallback((nextItems) => {
    itemsRef.current = nextItems;
    setItems(nextItems);
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    const guestCart = readGuestCart();

    if (!userId) {
      setSyncedUserId(null);
      setSyncFailedUserId(null);
      guestCartIdRef.current = guestCart.cartId;
      setCurrentItems(guestCart.items);
      setCartError(guestCart.error);
      return () => {
        active = false;
      };
    }

    setSyncedUserId(null);
    setSyncFailedUserId(null);
    setCartError(guestCart.error);
    guestCartIdRef.current = guestCart.cartId;

    mergeGuestCart(userId, guestCart.cartId, guestCart.items)
      .then((accountItems) => {
        if (!active) return;
        setCurrentItems(accountItems);
        if (!guestCart.error) {
          try {
            clearGuestCart();
          } catch (error) {
            setCartError(getCartErrorMessage(error));
          }
        }
        setSyncedUserId(userId);
        unsubscribe = observeUserCart(
          userId,
          (nextItems) => {
            if (active) setCurrentItems(nextItems);
          },
          (error) => {
            if (!active) return;
            setSyncedUserId(null);
            setSyncFailedUserId(userId);
            setCartError(getCartErrorMessage(error));
          },
        );
      })
      .catch((error) => {
        if (!active) return;
        setSyncFailedUserId(userId);
        setCartError(getCartErrorMessage(error));
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId, setCurrentItems]);

  const saveGuestItems = useCallback((nextItems) => {
    setCurrentItems(nextItems);
    try {
      saveGuestCart(guestCartIdRef.current, nextItems);
      setCartError("");
      return true;
    } catch (error) {
      setCartError(getCartErrorMessage(error));
      return false;
    }
  }, [setCurrentItems]);

  const canEditAccountCart = useCallback(() => {
    if (!userId) return false;
    if (syncedUserId === userId) return true;
    setCartError(syncFailedUserId === userId
      ? "Your account cart could not sync. Check the database setup and try again."
      : "Your account cart is still syncing. Please try again shortly.");
    return false;
  }, [userId, syncedUserId, syncFailedUserId]);

  const addToCart = useCallback(async (product) => {
    setCartNotice(null);
    if (cartLoading) {
      setCartError("Your cart is syncing. Please try again shortly.");
      return false;
    }
    if (userId) {
      if (!canEditAccountCart()) return false;
      try {
        await addUserCartItem(userId, product.id);
        setCartError("");
        setCartNotice({ id: ++cartNoticeIdRef.current, message: `${product.name} added to your cart.` });
        return true;
      } catch (error) {
        setCartError(getCartErrorMessage(error));
        return false;
      }
    }
    const current = itemsRef.current;
    const existing = current.find((item) => item.id === product.id);
    const saved = saveGuestItems(existing
      ? current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item)
      : [...current, { ...product, quantity: 1 }]);
    if (!saved) return false;
    setCartNotice({ id: ++cartNoticeIdRef.current, message: `${product.name} added to your cart.` });
    return true;
  }, [cartLoading, userId, canEditAccountCart, saveGuestItems]);

  const removeFromCart = useCallback(async (id) => {
    if (cartLoading) {
      setCartError("Your cart is syncing. Please try again shortly.");
      return;
    }
    if (userId) {
      if (!canEditAccountCart()) return;
      try {
        await removeUserCartItem(userId, id);
        setCartError("");
      } catch (error) {
        setCartError(getCartErrorMessage(error));
      }
      return;
    }
    saveGuestItems(itemsRef.current.filter((item) => item.id !== id));
  }, [cartLoading, userId, canEditAccountCart, saveGuestItems]);

  const setQuantity = useCallback(async (id, quantity) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;
    if (cartLoading) {
      setCartError("Your cart is syncing. Please try again shortly.");
      return;
    }
    if (userId) {
      if (!canEditAccountCart()) return;
      try {
        await setUserCartItemQuantity(userId, id, quantity);
        setCartError("");
      } catch (error) {
        setCartError(getCartErrorMessage(error));
      }
      return;
    }
    const product = itemsRef.current.find((item) => item.id === id);
    if (product) saveGuestItems(updateItemQuantity(itemsRef.current, product, quantity));
  }, [cartLoading, userId, canEditAccountCart, saveGuestItems]);

  const clearCartError = useCallback(() => setCartError(""), []);
  const clearCartNotice = useCallback((noticeId) => {
    setCartNotice((current) => current?.id === noticeId ? null : current);
  }, []);
  const clearCart = useCallback(async () => {
    if (userId) {
      if (!canEditAccountCart()) return false;
      try {
        await clearUserCart(userId);
        setCurrentItems([]);
        setCartError("");
        return true;
      } catch (error) {
        setCartError(getCartErrorMessage(error));
        return false;
      }
    }
    return saveGuestItems([]);
  }, [userId, canEditAccountCart, setCurrentItems, saveGuestItems]);
  const value = useMemo(() => ({
    items,
    clearCart,
    addToCart,
    cartNotice,
    clearCartNotice,
    removeFromCart,
    setQuantity,
    cartError,
    cartLoading,
    cartReady,
    clearCartError,
  }), [items, addToCart, clearCart, cartNotice, clearCartNotice, removeFromCart, setQuantity, cartError, cartLoading, cartReady, clearCartError]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
