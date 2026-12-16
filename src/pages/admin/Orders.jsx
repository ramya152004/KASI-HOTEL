import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  fetchAdminOrders,
  updateOrderStatus,
} from "../../store/slices/orderSlice";
import {
  formatOrderStatus,
  orderStatusOptions,
} from "../../utils/orderStatus";
import {
  formatPaymentMethod,
  formatPaymentStatus,
} from "../../utils/paymentStatus";

const pageSize = 20;

function Orders() {
  const dispatch = useDispatch();
  const orders = useSelector((state) => state.Order.adminOrderList);
  const pagination = useSelector((state) => state.Order.adminPagination);
  const fetchStatus = useSelector((state) => state.Order.adminStatus);
  const fetchError = useSelector((state) => state.Order.adminError);
  const savingOrderIds = useSelector((state) => state.Order.savingOrderIds);
  const statusUpdateErrors = useSelector(
    (state) => state.Order.statusUpdateErrors,
  );
  const [page, setPage] = useState(1);

  useEffect(() => {
    dispatch(fetchAdminOrders({ page, limit: pageSize }));
  }, [dispatch, page]);

  const retryFetch = () => {
    dispatch(fetchAdminOrders({ page, limit: pageSize }));
  };

  const saveStatus = (orderId, status) => {
    dispatch(updateOrderStatus({ orderId, status }));
  };

  return (
    <main className="container py-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
        <div>
          <h3 className="fw-bold mb-1">Orders</h3>
          <p className="text-muted small mb-0">
            Review customer orders and update their status.
          </p>
        </div>
        <Link to="/admin" className="btn btn-light border rounded-pill px-4">
          <i className="fa-solid fa-utensils me-2" aria-hidden="true"></i>
          Manage dishes
        </Link>
      </div>

      {fetchStatus === "loading" && (
        <p className="text-muted" role="status">
          Loading orders...
        </p>
      )}

      {fetchStatus === "failed" && (
        <div className="alert alert-danger d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span>{fetchError || "Could not load orders."}</span>
          <button
            type="button"
            className="btn btn-outline-danger"
            onClick={retryFetch}
          >
            Retry
          </button>
        </div>
      )}

      {fetchStatus === "ready" && orders.length === 0 && (
        <div className="empty-cart text-center">
          <i className="fa-solid fa-receipt" aria-hidden="true"></i>
          <h5 className="mt-3">No orders yet</h5>
        </div>
      )}

      {fetchStatus === "ready" && orders.length > 0 && (
        <>
          <div className="d-flex flex-column gap-3">
            {orders.map((order) => {
              const orderId = order.orderId || order._id;
              const saving = savingOrderIds.includes(orderId);
              const currentStatus =
                order.status === "pending" ? "placed" : order.status;
              const updateError = statusUpdateErrors[orderId];

              return (
                <article className="admin-order-card" key={orderId}>
                  <div className="d-flex flex-wrap justify-content-between align-items-start gap-3 mb-3">
                    <div className="admin-order-id">
                      <span className="text-muted small d-block">Order ID</span>
                      <code>{orderId}</code>
                    </div>
                    <span className="badge bg-light text-dark border rounded-pill px-3 py-2">
                      {formatOrderStatus(order.status)}
                    </span>
                  </div>

                  <div className="row g-3">
                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-2">Customer</h6>
                      <p className="mb-1">
                        {order.customer?.name || "Customer unavailable"}
                      </p>
                      <p className="small text-muted mb-0">
                        Phone:{" "}
                        {order.customer?.phone ||
                          order.contactPhone ||
                          "Not provided"}
                      </p>
                    </div>

                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-2">Items</h6>
                      <ul className="list-unstyled mb-0">
                        {order.items.map((item, index) => (
                          <li key={`${item.productId}-${index}`}>
                            {item.quantity} × {item.productName}
                          </li>
                        ))}
                      </ul>
                      <p className="fw-bold mt-2 mb-0">Total: ₹{order.total}</p>
                      <p className="small mt-1 mb-0">
                        <span className="text-muted">Payment method: </span>
                        {formatPaymentMethod(order.paymentMethod)}
                      </p>
                      <p className="small mb-0">
                        <span className="text-muted">Payment status: </span>
                        {formatPaymentStatus(
                          order.paymentStatus,
                          order.paymentMethod,
                        )}
                      </p>
                    </div>

                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-1">Delivery address</h6>
                      <p className="admin-order-address mb-0">
                        {order.deliveryAddress || "Not provided"}
                      </p>
                    </div>

                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-1">Contact number</h6>
                      <p className="mb-0">
                        {order.contactPhone ||
                          order.customer?.phone ||
                          "Not provided"}
                      </p>
                    </div>

                    <div className="col-12 col-md-6">
                      <h6 className="fw-bold mb-1">Date and time</h6>
                      <p className="mb-0">
                        {order.createdAt
                          ? new Date(order.createdAt).toLocaleString()
                          : "Not available"}
                      </p>
                    </div>

                    <div className="col-12 col-md-6">
                      <label
                        htmlFor={`order-status-${orderId}`}
                        className="form-label fw-bold mb-1"
                      >
                        Update status
                      </label>
                      <select
                        id={`order-status-${orderId}`}
                        className="form-select"
                        value={currentStatus}
                        disabled={saving}
                        onChange={(event) =>
                          saveStatus(orderId, event.target.value)
                        }
                      >
                        {orderStatusOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {saving && (
                        <span className="small text-muted" role="status">
                          Saving status...
                        </span>
                      )}
                      {updateError && (
                        <p className="small text-danger mt-1 mb-0" role="alert">
                          {updateError}
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {pagination.totalPages > 1 && (
            <div className="d-flex justify-content-between align-items-center mt-4">
              <button
                type="button"
                className="btn btn-light border"
                disabled={page <= 1 || fetchStatus === "loading"}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </button>
              <span className="small text-muted">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                className="btn btn-light border"
                disabled={
                  page >= pagination.totalPages || fetchStatus === "loading"
                }
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}

export default Orders;
