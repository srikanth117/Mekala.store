const test = require("node:test");
const assert = require("node:assert/strict");
const {
  getEligibleRewardPercent,
  getEligibleRewardIndex,
  getPersonalDiscountAmount,
  isDiscountEligible,
  normalizeItems,
  validateOrderInput,
  validateRequestedItems,
} = require("./createOrder");

test("reward tiers account for completed and already-consumed rewards", () => {
  assert.equal(getEligibleRewardPercent(0, 0), 30);
  assert.equal(getEligibleRewardPercent(0, 1), 20);
  assert.equal(getEligibleRewardPercent(2, 0), 10);
  assert.equal(getEligibleRewardPercent(3, 1), 0);
});

test("reward progression advances past a tier already unlocked by completed orders", () => {
  const indexBeforeRedemption = getEligibleRewardIndex(1, 0);
  assert.equal(indexBeforeRedemption, 1);
  assert.equal(getEligibleRewardPercent(1, indexBeforeRedemption), 20);
  assert.equal(getEligibleRewardIndex(1, indexBeforeRedemption + 1), 2);
  assert.equal(getEligibleRewardIndex(2, 0, [1]), 1);
});

test("personal discounts are bound to their owner and available only once", () => {
  const discount = {
    customerUid: "customer-1",
    percent: 25,
    active: true,
    expiresAt: "2027-01-10",
  };
  assert.equal(isDiscountEligible(discount, "customer-1", "2027-01-10"), true);
  assert.equal(isDiscountEligible(discount, "customer-2", "2027-01-01"), false);
  assert.equal(isDiscountEligible({ ...discount, active: false }, "customer-1", "2027-01-01"), false);
  assert.equal(isDiscountEligible({ ...discount, consumedByOrderId: "order-1" }, "customer-1", "2027-01-01"), false);
  assert.equal(isDiscountEligible({ ...discount, reservedByOrderId: "order-1" }, "customer-1", "2027-01-01"), false);
  assert.equal(isDiscountEligible({ ...discount, status: "used" }, "customer-1", "2027-01-01"), false);
  assert.equal(isDiscountEligible({ ...discount, minimumOrderAmount: -1 }, "customer-1", "2027-01-01"), false);
  assert.equal(isDiscountEligible(discount, "customer-1", "2027-01-11"), false);
  assert.equal(isDiscountEligible({ ...discount, expiresAt: "not-a-date" }, "customer-1", "2027-01-01"), false);
});

test("personal discount totals enforce minimum, maximum, and subtotal limits", () => {
  const percentage = {
    discountType: "percentage",
    discountValue: 25,
    minimumOrderAmount: 500,
    maximumDiscountAmount: 100,
  };
  assert.equal(getPersonalDiscountAmount(percentage, 499), 0);
  assert.equal(getPersonalDiscountAmount(percentage, 500), 100);
  assert.equal(getPersonalDiscountAmount({ ...percentage, maximumDiscountAmount: 0 }, 500), 125);
  assert.equal(getPersonalDiscountAmount({
    discountType: "fixed",
    discountValue: 300,
    minimumOrderAmount: 0,
    maximumDiscountAmount: 0,
  }, 200), 200);
});

test("order items use catalog identity and prices, not client-supplied values", () => {
  const requested = validateRequestedItems([
    { id: "goat-curry-cut", quantity: 2, name: "Forged name", unitPrice: 0.01 },
  ]);
  const normalized = normalizeItems(requested, new Map([
    ["goat-curry-cut", { name: "Catalog cut", weight: "500 g", price: 549 }],
  ]));
  assert.deepEqual(normalized, [{
    id: "goat-curry-cut",
    name: "Catalog cut",
    weight: "500 g",
    quantity: 2,
    unitPrice: 549,
  }]);
});

test("order item validation rejects duplicates and invalid quantities", () => {
  assert.throws(() => validateRequestedItems([
    { id: "goat-curry-cut", quantity: 1 },
    { id: "goat-curry-cut", quantity: 1 },
  ]), { code: "invalid-argument" });
  assert.throws(() => validateRequestedItems([{ id: "goat-curry-cut", quantity: 0 }]), {
    code: "invalid-argument",
  });
});

test("order input accepts any today or future non-Sunday date and rejects past dates", () => {
  const auth = { token: { email: "buyer@example.com", phone_number: "+917799272575" } };
  const futureDate = "2099-05-13"; // Wednesday
  const valid = validateOrderInput({
    customerName: "Ravi",
    address: "Indiramma Colony, Siddipet",
    deliveryDate: futureDate,
    fulfillment: "Delivery",
    paymentMethod: "cash_on_delivery",
  }, auth);
  assert.equal(valid.deliveryDate, futureDate);

  assert.throws(() => validateOrderInput({
    customerName: "Ravi",
    address: "Indiramma Colony, Siddipet",
    deliveryDate: "2020-01-05",
    fulfillment: "Delivery",
    paymentMethod: "cash_on_delivery",
  }, auth), { code: "invalid-argument" });
});
