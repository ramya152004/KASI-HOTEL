import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchMyOrders } from "../store/slices/orderSlice";
import { formatOrderStatus } from "../utils/orderStatus";
import {
  formatPaymentMethod,
  formatPaymentStatus,
} from "../utils/paymentStatus";

function Profile() {
  var dispatch = useDispatch();
  var user = useSelector((state) => state.Auth.session);
  var orders = useSelector((state) => state.Order.orderList);
  var pagination = useSelector((state) => state.Order.pagination);
  var orderStatus = useSelector((state) => state.Order.status);
  var [page, setPage] = useState(1);

  useEffect(() => {
    if (user) {
      dispatch(fetchMyOrders({ page: page, limit: 20 }));
    }
  }, [dispatch, user, page]);

  if (!user) return null;

  return (
    <div className="container py-4" style={{ maxWidth: "640px" }}>
      <h3 className="fw-bold mb-4">My Profile</h3>
      <div className="summary">
        <p className="mb-2">
          <span className="text-muted">Name: </span>
          {user.name}
        </p>
        <p className="mb-2">
          <span className="text-muted">Email: </span>
          {user.email}
        </p>
        <p className="mb-0">
          <span className="text-muted">Mobile: </span>
          {user.phone}
        </p>
      </div>
      <h4 className="fw-bold mt-4 mb-3">My orders</h4>
      {orderStatus === "loading" && <p className="text-muted">Loading orders...</p>}
      {orderStatus === "failed" && (
        <p className="text-danger">Could not load your order history.</p>
      )}
      {orderStatus === "ready" && orders.length === 0 && (
        <p className="text-muted">You have not placed any orders yet.</p>
      )}
      <div className="d-flex flex-column gap-3">
        {orders.map((order) => (
          <div className="summary" key={order.orderId || order._id}>
            <div className="d-flex justify-content-between gap-2">
              <strong>Order #{(order.orderId || order._id).slice(-8)}</strong>
              <span className="badge bg-light text-dark border text-capitalize">
                {formatOrderStatus(order.status)}
              </span>
            </div>
            <p className="small text-muted mb-2">
              {new Date(order.createdAt).toLocaleString()}
            </p>
            <p className="mb-1">
              {order.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ")}
            </p>
            <p className="small mb-1">
              <span className="text-muted">Delivery address: </span>
              {order.deliveryAddress || "Not provided"}
            </p>
            <p className="small mb-2">
              <span className="text-muted">Contact: </span>
              {order.contactPhone || user.phone || "Not provided"}
            </p>
            <p className="small mb-1">
              <span className="text-muted">Payment method: </span>
              {formatPaymentMethod(order.paymentMethod)}
            </p>
            <p className="small mb-2">
              <span className="text-muted">Payment status: </span>
              {formatPaymentStatus(order.paymentStatus, order.paymentMethod)}
            </p>
            <strong>Total: ₹{order.total}</strong>
          </div>
        ))}
      </div>
      {pagination.totalPages > 1 && (
        <div className="d-flex justify-content-between align-items-center mt-3">
          <button
            className="btn btn-light border"
            disabled={page <= 1 || orderStatus === "loading"}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span className="small text-muted">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            className="btn btn-light border"
            disabled={page >= pagination.totalPages || orderStatus === "loading"}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
export default Profile;
