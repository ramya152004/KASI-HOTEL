import { createHmac, timingSafeEqual } from "node:crypto";

export function createPaymentVerificationHandler({
  Order,
  keySecret,
  serializeOrder,
}) {
  return async (req, res) => {
    if (req.user.role !== "customer") {
      return res.status(403).json({ message: "Customer access is required." });
    }

    const body =
      req.body && typeof req.body === "object" && !Array.isArray(req.body)
        ? req.body
        : {};
    const {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature,
    } = body;

    if (
      typeof razorpayOrderId !== "string" ||
      !razorpayOrderId.trim() ||
      typeof razorpayPaymentId !== "string" ||
      !razorpayPaymentId.trim() ||
      typeof razorpaySignature !== "string" ||
      !razorpaySignature.trim()
    ) {
      return res.status(400).json({
        message: "Razorpay order, payment, and signature fields are required.",
      });
    }
    const order = await Order.findOne({
      razorpayOrderId,
      customer: req.user._id,
    });
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }
    if (order.paymentStatus === "paid") {
      return res.json(serializeOrder(order));
    }
    if (!keySecret) {
      return res.status(503).json({ message: "Online payments are not configured." });
    }

    const expectedSignature = createHmac("sha256", keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`, "utf8")
      .digest();
    const providedSignature = /^[a-f\d]{64}$/i.test(razorpaySignature)
      ? Buffer.from(razorpaySignature, "hex")
      : Buffer.alloc(0);
    const signatureMatches =
      expectedSignature.length === providedSignature.length &&
      timingSafeEqual(expectedSignature, providedSignature);

    if (!signatureMatches) {
      const result = await Order.updateOne(
        { _id: order._id, paymentStatus: { $ne: "paid" } },
        { $set: { paymentStatus: "failed" } },
      );
      if (result.matchedCount === 0) {
        const latestOrder = await Order.findOne({
          razorpayOrderId,
          customer: req.user._id,
        });
        if (latestOrder?.paymentStatus === "paid") {
          return res.json(serializeOrder(latestOrder));
        }
      }
      return res.status(400).json({ message: "Payment verification failed." });
    }

    const paidOrder = await Order.findOneAndUpdate(
      { _id: order._id, paymentStatus: { $ne: "paid" } },
      {
        $set: {
          paymentStatus: "paid",
          razorpayPaymentId,
          paidAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    );
    if (paidOrder) {
      return res.json(serializeOrder(paidOrder));
    }
    const latestOrder = await Order.findOne({
      razorpayOrderId,
      customer: req.user._id,
    });
    if (latestOrder?.paymentStatus === "paid") {
      return res.json(serializeOrder(latestOrder));
    }
    return res.status(404).json({ message: "Order not found." });
  };
}
