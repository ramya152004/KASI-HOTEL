import { configureStore } from "@reduxjs/toolkit";

import Auth from "./slices/authSlice";
import Restaurants from "./slices/restaurantSlice";
import Products from "./slices/productSlice";
import Cart from "./slices/CartSlice";
import Orders from "./slices/orderSlice";
import { save } from "../utils/storage";
export const store = configureStore({
  reducer: {
    Auth: Auth,
    Restaurant: Restaurants,
    Product: Products,
    Cart: Cart,
    Order: Orders,
  },
});

// The cart stays local; accounts, menu items, and orders are stored by the API.
let lastC = null;
let lastS = null;
store.subscribe(() => {
  const state = store.getState();
  if (state.Cart.cartitems !== lastC) {
    lastC = state.Cart.cartitems;
    save("skypark_cart", lastC);
  }
  if (state.Auth.session !== lastS) {
    lastS = state.Auth.session;
    save("skypark_session", lastS);
  }
});
