export const orderStatusOptions = [
  { value: "placed", label: "Placed" },
  { value: "preparing", label: "Preparing" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
];

export function formatOrderStatus(status) {
  if (status === "pending") return "Placed";
  return (
    orderStatusOptions.find((option) => option.value === status)?.label ||
    String(status || "Unknown").replace(/_/g, " ")
  );
}
