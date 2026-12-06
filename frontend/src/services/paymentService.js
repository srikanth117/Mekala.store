import { requireAppwriteConfig } from "./appwrite.js";

export async function createPayment() {
  requireAppwriteConfig();
  throw new Error("Payment processing is not configured. Connect a payment provider before accepting orders.");
}
