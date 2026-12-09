import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchMyOrders } from "../store/slices/orderSlice";

function Profile() {
  var dispatch = useDispatch();
  var user = useSelector((state) => state.Auth.session);
  var orders = useSelector((state) => state.Order.orderList);
  var orderStatus = useSelector((state) => state.Order.status);

  useEffect(() => {
    if (user) {
      dispatch(fetchMyOrders());
    }
  }, [dispatch, user]);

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
                {order.status}
              </span>
            </div>
            <p className="small text-muted mb-2">
              {new Date(order.createdAt).toLocaleString()}
            </p>
            <p className="mb-1">
              {order.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ")}
            </p>
            <strong>Total: ₹{order.total}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
export default Profile;
