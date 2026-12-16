import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import CartRow from "../components/cart/CartRow";
import { clearcart, removefromcart } from "../store/slices/CartSlice";
import { placeOrder as saveOrder } from "../store/slices/orderSlice";
import {
  Alert,
  Toast,
  askLogin,
  confirmOrder,
  confirmRemove,
} from "../utils/alerts";

function Cart() {
  var dispatch = useDispatch();
  var navigate = useNavigate();
  var cartitems = useSelector((state) => state.Cart.cartitems);
  var session = useSelector((state) => state.Auth.session); // who is logged in (null = guest)
  var count = cartitems.reduce((sum, obj) => sum + obj.quantity, 0);
  var [deliveryAddress, setDeliveryAddress] = useState("");
  var [contactPhoneEntry, setContactPhoneEntry] = useState(null);
  var contactPhone =
    contactPhoneEntry && contactPhoneEntry.userId === session?.userId
      ? contactPhoneEntry.value
      : session?.phone || "";
  var [deliveryErrors, setDeliveryErrors] = useState({});
  var [orderError, setOrderError] = useState("");
  var total = cartitems.reduce(
    (sum, obj) => sum + obj.productPrice * obj.quantity,
    0,
  );

  var handleDeliveryChange = (event) => {
    var { name, value } = event.target;
    if (name === "deliveryAddress") setDeliveryAddress(value);
    if (name === "contactPhone") {
      setContactPhoneEntry({ userId: session?.userId, value });
    }
    setDeliveryErrors((current) => ({ ...current, [name]: "" }));
    setOrderError("");
  };

  var validateDeliveryDetails = () => {
    var trimmedAddress = deliveryAddress.trim();
    var trimmedPhone = contactPhone.trim();
    var errors = {};
    if (trimmedAddress.length < 10 || trimmedAddress.length > 300) {
      errors.deliveryAddress = "Enter an address between 10 and 300 characters.";
    }
    if (!/^[6-9]\d{9}$/.test(trimmedPhone)) {
      errors.contactPhone = "Enter a valid 10-digit Indian mobile number.";
    }
    setDeliveryErrors(errors);
    return Object.keys(errors).length === 0;
  };

  var removeNow = (item) => {
    confirmRemove(item.productName).then((result) => {
      if (result.isConfirmed) {
        dispatch(removefromcart(item.productId));
        Toast.fire({ icon: "success", title: "Removed from cart" });
      } else {
        Toast.fire({ icon: "info", title: "Your item is safe" });
      }
    });
  };

  var placeOrder = async () => {
    // login is kept in Redux (state.Auth.session), not in localStorage "isLoggedin"
    if (!session) {
      askLogin(navigate, "/cart");
      return;
    }
    if (session.role === "admin") {
      Toast.fire({ icon: "info", title: "Admin accounts cannot place orders" });
      return;
    }
    if (!validateDeliveryDetails()) return;
    var result = await confirmOrder(total);
    if (!result.isConfirmed) return;
    try {
      var order = await dispatch(
        saveOrder(
          {
            items: cartitems.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
            })),
            deliveryAddress: deliveryAddress.trim(),
            contactPhone: contactPhone.trim(),
          },
        ),
      ).unwrap();
      dispatch(clearcart());
      await Alert.fire({
        icon: "success",
        title: "Order placed!",
        text: `Order #${order.orderId.slice(-8)} saved. Total: ₹${order.total}.`,
      });
      navigate("/home");
    } catch (error) {
      var message = error.message || error;
      setOrderError(message);
      Alert.fire({ icon: "error", title: "Could not place order", text: message });
    }
  };

  return (
    <>
      <div className="container py-4">
        <h3 className="fw-bold mb-4">My Cart</h3>

        {cartitems.length === 0 ? (
          <div className="empty-cart text-center">
            <i className="fa-solid fa-cart-shopping"></i>
            <h5 className="mt-3">Your cart is empty</h5>
            <p className="text-muted">Add some tasty dishes from the menu.</p>
            <button
              className="btn btn-brand rounded-pill px-4"
              onClick={() => navigate("/home")}
            >
              Browse menu
            </button>
          </div>
        ) : (
          <div className="row g-4">
            <div className="col-lg-8">
              {cartitems.map((item) => (
                <CartRow
                  key={item.productId}
                  item={item}
                  onRemove={removeNow}
                />
              ))}
            </div>

            <div className="col-lg-4">
              <div className="summary">
                <h5 className="fw-bold mb-3">Order summary</h5>
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted">Items</span>
                  <span>{count}</span>
                </div>
                <div className="d-flex justify-content-between fs-5 fw-bold mb-3">
                  <span>Total</span>
                  <span>₹{total}</span>
                </div>
                <div className="mb-3">
                  <label htmlFor="deliveryAddress" className="form-label">
                    Delivery address
                  </label>
                  <textarea
                    id="deliveryAddress"
                    name="deliveryAddress"
                    className={
                      "form-control" +
                      (deliveryErrors.deliveryAddress ? " is-invalid" : "")
                    }
                    rows="3"
                    maxLength="300"
                    value={deliveryAddress}
                    onChange={handleDeliveryChange}
                    aria-invalid={Boolean(deliveryErrors.deliveryAddress)}
                    aria-describedby={
                      deliveryErrors.deliveryAddress
                        ? "deliveryAddressError"
                        : undefined
                    }
                    required
                  />
                  {deliveryErrors.deliveryAddress && (
                    <div id="deliveryAddressError" className="invalid-feedback">
                      {deliveryErrors.deliveryAddress}
                    </div>
                  )}
                </div>
                <div className="mb-3">
                  <label htmlFor="contactPhone" className="form-label">
                    Contact phone
                  </label>
                  <input
                    id="contactPhone"
                    name="contactPhone"
                    type="tel"
                    inputMode="numeric"
                    maxLength="10"
                    className={
                      "form-control" +
                      (deliveryErrors.contactPhone ? " is-invalid" : "")
                    }
                    value={contactPhone}
                    onChange={handleDeliveryChange}
                    aria-invalid={Boolean(deliveryErrors.contactPhone)}
                    aria-describedby={
                      deliveryErrors.contactPhone ? "contactPhoneError" : undefined
                    }
                    required
                  />
                  {deliveryErrors.contactPhone && (
                    <div id="contactPhoneError" className="invalid-feedback">
                      {deliveryErrors.contactPhone}
                    </div>
                  )}
                </div>
                {orderError && (
                  <p className="alert alert-danger py-2" role="alert">
                    {orderError}
                  </p>
                )}
                <button
                  className="btn btn-brand w-100 btn-lg"
                  onClick={placeOrder}
                >
                  Place order
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
export default Cart;
