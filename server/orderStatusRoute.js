import mongoose from "mongoose";

const allowedOrderStatuses = new Set([
  "pending",
  "placed",
  "preparing",
  "out_for_delivery",
  "delivered",
  "cancelled",
]);

export function createOrderStatusHandler({ Order, serializeOrder }) {
  return async (req, res) => {
    const { orderId } = req.params;
    const { status } = req.body || {};
    if (
      !mongoose.isValidObjectId(orderId) ||
      typeof status !== "string" ||
      !allowedOrderStatuses.has(status)
    ) {
      return res.status(400).json({ message: "Enter a valid order ID and status." });
    }

    const order = await Order.findByIdAndUpdate(
      orderId,
      { status },
      { new: true, runValidators: true },
    )
      .populate("customer", "name email phone role")
      .lean();
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }
    return res.json(serializeOrder(order));
  };
}
