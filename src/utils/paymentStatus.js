export function formatPaymentMethod(paymentMethod) {
  return paymentMethod === "ONLINE" ? "Pay Online" : "Cash on Delivery";
}

export function formatPaymentStatus(paymentStatus, paymentMethod) {
  if (paymentMethod !== "ONLINE" || paymentStatus === "cod") return "COD";
  if (paymentStatus === "paid") return "Paid";
  if (paymentStatus === "pending") return "Pending";
  if (paymentStatus === "failed") return "Failed";
  return "Unknown";
}
