import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  loginUser,
  logoutuser,
  registerUser,
} from "./authSlice";
import { apiGet, apiPost } from "../../utils/api";

export const placeOrder = createAsyncThunk(
  "orders/placeOrder",
  async (items, { rejectWithValue }) => {
    try {
      return await apiPost("/orders", { items });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const fetchMyOrders = createAsyncThunk("orders/fetchMyOrders", async () =>
  apiGet("/orders/me"),
);

const OrderSlice = createSlice({
  name: "orders",
  initialState: { orderList: [], status: "idle" },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.fulfilled, (state) => {
        state.orderList = [];
        state.status = "idle";
      })
      .addCase(registerUser.fulfilled, (state) => {
        state.orderList = [];
        state.status = "idle";
      })
      .addCase(logoutuser, (state) => {
        state.orderList = [];
        state.status = "idle";
      })
      .addCase(fetchMyOrders.pending, (state) => {
        state.status = "loading";
        state.orderList = [];
      })
      .addCase(fetchMyOrders.fulfilled, (state, action) => {
        state.orderList = action.payload;
        state.status = "ready";
      })
      .addCase(fetchMyOrders.rejected, (state) => {
        state.status = "failed";
      })
      .addCase(placeOrder.fulfilled, (state, action) => {
        state.orderList.unshift(action.payload);
      });
  },
});

export default OrderSlice.reducer;
