import assert from "node:assert/strict";
import test from "node:test";
import { createPaymentVerificationHandler } from "./paymentVerification.js";

const keySecret = "test-key-secret";
const paymentSignature =
  "52ad48fe69910cc4ff878d2533d40ad27f198d1def065079fb15f9f4bf29ae0b";
const requestBody = {
  razorpay_order_id: "order_test_123",
  razorpay_payment_id: "pay_test_456",
};

function createHarness({
  orderOverrides = {},
  keySecretOverride = keySecret,
  customerId = "customer-1",
} = {}) {
  const order = {
    _id: "internal-order-id",
    customer: "customer-1",
    razorpayOrderId: requestBody.razorpay_order_id,
    paymentStatus: "pending",
    razorpayPaymentId: undefined,
    paidAt: undefined,
    saveCalls: 0,
    ...orderOverrides,
    async save() {
      this.saveCalls += 1;
    },
    toObject() {
      return {
        orderId: this._id,
        paymentStatus: this.paymentStatus,
        razorpayPaymentId: this.razorpayPaymentId,
        paidAt: this.paidAt,
      };
    },
  };
  const calls = { findOne: [], findOneAndUpdate: [], updateOne: [] };
  const Order = {
    async findOne(filter) {
      calls.findOne.push(filter);
      return (
        filter.razorpayOrderId === order.razorpayOrderId &&
        filter.customer === order.customer
      )
        ? order
        : null;
    },
    async updateOne(filter, update) {
      calls.updateOne.push({ filter, update });
      if (
        filter._id === order._id &&
        filter.paymentStatus.$ne === "paid" &&
        order.paymentStatus !== "paid"
      ) {
        Object.assign(order, update.$set);
        return { matchedCount: 1 };
      }
      return { matchedCount: 0 };
    },
    async findOneAndUpdate(filter, update) {
      calls.findOneAndUpdate.push({ filter, update });
      if (
        filter._id === order._id &&
        filter.paymentStatus.$ne === "paid" &&
        order.paymentStatus !== "paid"
      ) {
        Object.assign(order, update.$set);
        return order;
      }
      return null;
    },
  };
  const handler = createPaymentVerificationHandler({
    Order,
    keySecret: keySecretOverride,
    serializeOrder: (value) => value.toObject(),
  });
  const response = createHarnessResponse();
  const req = {
    user: { _id: customerId, role: "customer" },
    body: {
      ...requestBody,
      razorpay_signature: paymentSignature,
    },
  };
  return { calls, handler, order, req, response };
}

test("valid signature marks the customer's order paid", async () => {
  const { handler, order, req, response } = createHarness();

  await handler(req, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.paymentStatus, "paid");
  assert.equal(response.body.razorpayPaymentId, requestBody.razorpay_payment_id);
  assert.ok(order.paidAt instanceof Date);
  assert.equal(order.saveCalls, 0);
});

test("wrong signature marks an unpaid order failed and responds 400", async () => {
  const { calls, handler, order, req, response } = createHarness();
  req.body.razorpay_signature = "f".repeat(64);

  await handler(req, response);

  assert.equal(response.statusCode, 400);
  assert.equal(order.paymentStatus, "failed");
  assert.equal(order.saveCalls, 0);
  assert.deepEqual(calls.updateOne[0].filter.paymentStatus, { $ne: "paid" });
});

test("a signature with the wrong length is rejected without throwing", async () => {
  const { handler, order, req, response } = createHarness();
  req.body.razorpay_signature = "short";

  await handler(req, response);

  assert.equal(response.statusCode, 400);
  assert.equal(order.paymentStatus, "failed");
});

test("an order belonging to someone else is not found or changed", async () => {
  const { calls, handler, order, req, response } = createHarness({
    customerId: "customer-2",
  });

  await handler(req, response);

  assert.equal(response.statusCode, 404);
  assert.equal(response.body.message, "Order not found.");
  assert.equal(order.paymentStatus, "pending");
  assert.equal(calls.updateOne.length, 0);
});

test("admin accounts cannot verify customer payments", async () => {
  const { calls, handler, order, req, response } = createHarness();
  req.user.role = "admin";

  await handler(req, response);

  assert.equal(response.statusCode, 403);
  assert.equal(calls.findOne.length, 0);
  assert.equal(order.paymentStatus, "pending");
});

test("repeated verification is idempotent and a later bad signature cannot fail a paid order", async () => {
  const { handler, order, req, response } = createHarness();

  await handler(req, response);
  const paidAt = order.paidAt;
  const paymentId = order.razorpayPaymentId;
  assert.equal(order.saveCalls, 0);

  const repeatedResponse = createHarnessResponse();
  await handler(req, repeatedResponse);
  assert.equal(repeatedResponse.statusCode, 200);
  assert.equal(order.saveCalls, 0);
  assert.equal(order.paidAt, paidAt);

  req.body.razorpay_signature = "0".repeat(64);
  const badRepeatResponse = createHarnessResponse();
  await handler(req, badRepeatResponse);
  assert.equal(badRepeatResponse.statusCode, 200);
  assert.equal(order.paymentStatus, "paid");
  assert.equal(order.razorpayPaymentId, paymentId);
  assert.equal(order.paidAt, paidAt);
});

test("concurrent valid verifications do not overwrite the first payment details", async () => {
  const { handler, order, req } = createHarness();
  const secondRequest = {
    user: req.user,
    body: {
      razorpay_order_id: requestBody.razorpay_order_id,
      razorpay_payment_id: "pay_test_second",
      razorpay_signature:
        "d54d869291067af55c23ccf32a2fa39e9b80a53c04126acc1f605bc33b458363",
    },
  };
  const firstResponse = createHarnessResponse();
  const secondResponse = createHarnessResponse();

  await Promise.all([
    handler(req, firstResponse),
    handler(secondRequest, secondResponse),
  ]);

  assert.equal(firstResponse.statusCode, 200);
  assert.equal(secondResponse.statusCode, 200);
  assert.equal(order.paymentStatus, "paid");
  assert.ok(
    [requestBody.razorpay_payment_id, "pay_test_second"].includes(
      order.razorpayPaymentId,
    ),
  );
  assert.equal(order.paidAt instanceof Date, true);
});

test("missing and non-string fields are rejected before looking up an order", async (t) => {
  const invalidBodies = [
    { ...requestBody },
    { ...requestBody, razorpay_signature: 123 },
    { ...requestBody, razorpay_payment_id: null, razorpay_signature: "signature" },
    { razorpay_order_id: {}, razorpay_payment_id: "payment", razorpay_signature: "signature" },
  ];

  for (const body of invalidBodies) {
    await t.test(JSON.stringify(body), async () => {
      const { calls, handler, order, req, response } = createHarness();
      req.body = body;

      await handler(req, response);

      assert.equal(response.statusCode, 400);
      assert.equal(calls.findOne.length, 0);
      assert.equal(order.paymentStatus, "pending");
    });
  }
});

function createHarnessResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}
