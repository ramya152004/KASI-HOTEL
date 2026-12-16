import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { loginUser, logoutuser } from "./authSlice";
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

export const fetchMyOrders = createAsyncThunk(
  "orders/fetchMyOrders",
  async ({ page = 1, limit = 20 } = {}) =>
    apiGet(`/orders/me?page=${page}&limit=${limit}`),
);

const OrderSlice = createSlice({
  name: "orders",
  initialState: {
    orderList: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    status: "idle",
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.fulfilled, (state) => {
        state.orderList = [];
        state.pagination = { page: 1, limit: 20, total: 0, totalPages: 0 };
        state.status = "idle";
      })
      .addCase(logoutuser, (state) => {
        state.orderList = [];
        state.pagination = { page: 1, limit: 20, total: 0, totalPages: 0 };
        state.status = "idle";
      })
      .addCase(fetchMyOrders.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchMyOrders.fulfilled, (state, action) => {
        state.orderList = action.payload.items;
        state.pagination = action.payload.pagination;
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
