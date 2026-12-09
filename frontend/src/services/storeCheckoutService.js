import { executeStoreFunction } from "./appwrite.js";

export async function getStoreCheckoutConfig() {
  return executeStoreFunction("/storeCheckoutConfig");
}

export async function validateStoreCoupon(code, subtotal) {
  return executeStoreFunction("/validateCoupon", { code, subtotal });
}
