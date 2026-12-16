import { configureStore } from "@reduxjs/toolkit";

import Auth from "./slices/authSlice";
import Restaurants from "./slices/restaurantSlice";
import Products from "./slices/productSlice";
import Cart, { setcart } from "./slices/CartSlice";
import Orders from "./slices/orderSlice";
import { load, save } from "../utils/storage";
export const store = configureStore({
  reducer: {
    Auth: Auth,
    Restaurant: Restaurants,
    Product: Products,
    Cart: Cart,
    Order: Orders,
  },
});

let lastC = store.getState().Cart.cartitems;
let lastS = store.getState().Auth.session;

function getUserId(session) {
  return session?.userId || session?._id || session?.id || null;
}

function getCartKey(session) {
  var userId = getUserId(session);
  return userId ? `skypark_cart_${String(userId)}` : "skypark_cart_guest";
}

store.subscribe(() => {
  const state = store.getState();
  if (state.Auth.session !== lastS) {
    save(getCartKey(lastS), lastC);
    save("skypark_session", state.Auth.session);

    lastS = state.Auth.session;
    const savedCart = load(getCartKey(state.Auth.session), []);
    const cartItems = Array.isArray(savedCart) ? savedCart : [];
    if (JSON.stringify(state.Cart.cartitems) !== JSON.stringify(cartItems)) {
      store.dispatch(setcart(cartItems));
    } else {
      lastC = state.Cart.cartitems;
    }
    return;
  }
  if (state.Cart.cartitems !== lastC) {
    lastC = state.Cart.cartitems;
    save(getCartKey(state.Auth.session), lastC);
  }
});
