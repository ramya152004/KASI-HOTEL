import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { loginUser, logoutuser } from "./authSlice";
import { apiGet, apiPatch, apiPost } from "../../utils/api";

export const placeOrder = createAsyncThunk(
  "orders/placeOrder",
  async ({ items, deliveryAddress, contactPhone }, { rejectWithValue }) => {
    try {
      return await apiPost("/orders", { items, deliveryAddress, contactPhone });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const createPaymentOrder = createAsyncThunk(
  "orders/createPaymentOrder",
  async ({ items, deliveryAddress, contactPhone }, { rejectWithValue }) => {
    try {
      return await apiPost("/payments/create-order", {
        items,
        deliveryAddress,
        contactPhone,
      });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const verifyPayment = createAsyncThunk(
  "orders/verifyPayment",
  async (
    { razorpay_order_id, razorpay_payment_id, razorpay_signature },
    { rejectWithValue },
  ) => {
    try {
      return await apiPost("/payments/verify", {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      });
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

export const fetchAdminOrders = createAsyncThunk(
  "orders/fetchAdminOrders",
  async ({ page = 1, limit = 20 } = {}) =>
    apiGet(`/orders?page=${page}&limit=${limit}`),
);

export const updateOrderStatus = createAsyncThunk(
  "orders/updateOrderStatus",
  async ({ orderId, status }, { rejectWithValue }) => {
    try {
      return await apiPatch(`/orders/${orderId}/status`, { status });
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

const emptyPagination = { page: 1, limit: 20, total: 0, totalPages: 0 };

const OrderSlice = createSlice({
  name: "orders",
  initialState: {
    orderList: [],
    pagination: { ...emptyPagination },
    status: "idle",
    adminOrderList: [],
    adminPagination: { ...emptyPagination },
    adminStatus: "idle",
    adminError: null,
    savingOrderIds: [],
    statusUpdateErrors: {},
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(loginUser.fulfilled, (state) => {
        state.orderList = [];
        state.pagination = { ...emptyPagination };
        state.status = "idle";
        state.adminOrderList = [];
        state.adminPagination = { ...emptyPagination };
        state.adminStatus = "idle";
        state.adminError = null;
        state.savingOrderIds = [];
        state.statusUpdateErrors = {};
      })
      .addCase(logoutuser, (state) => {
        state.orderList = [];
        state.pagination = { ...emptyPagination };
        state.status = "idle";
        state.adminOrderList = [];
        state.adminPagination = { ...emptyPagination };
        state.adminStatus = "idle";
        state.adminError = null;
        state.savingOrderIds = [];
        state.statusUpdateErrors = {};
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
      .addCase(fetchAdminOrders.pending, (state) => {
        state.adminStatus = "loading";
        state.adminError = null;
      })
      .addCase(fetchAdminOrders.fulfilled, (state, action) => {
        state.adminOrderList = action.payload.items;
        state.adminPagination = action.payload.pagination;
        state.adminStatus = "ready";
      })
      .addCase(fetchAdminOrders.rejected, (state, action) => {
        state.adminStatus = "failed";
        state.adminError = action.error.message || "Could not load orders.";
      })
      .addCase(updateOrderStatus.pending, (state, action) => {
        const orderId = action.meta.arg.orderId;
        state.savingOrderIds.push(orderId);
        delete state.statusUpdateErrors[orderId];
      })
      .addCase(updateOrderStatus.fulfilled, (state, action) => {
        const updatedOrder = action.payload;
        state.savingOrderIds = state.savingOrderIds.filter(
          (orderId) => orderId !== updatedOrder.orderId,
        );
        const index = state.adminOrderList.findIndex(
          (order) => order.orderId === updatedOrder.orderId,
        );
        if (index !== -1) state.adminOrderList[index] = updatedOrder;
      })
      .addCase(updateOrderStatus.rejected, (state, action) => {
        const orderId = action.meta.arg.orderId;
        state.savingOrderIds = state.savingOrderIds.filter(
          (savingId) => savingId !== orderId,
        );
        state.statusUpdateErrors[orderId] =
          action.payload || action.error.message || "Could not update order status.";
      })
      .addCase(placeOrder.fulfilled, (state, action) => {
        state.orderList.unshift(action.payload);
      })
      .addCase(verifyPayment.fulfilled, (state, action) => {
        const index = state.orderList.findIndex(
          (order) => order.orderId === action.payload.orderId,
        );
        if (index >= 0) state.orderList[index] = action.payload;
        else state.orderList.unshift(action.payload);
      });
  },
});

export default OrderSlice.reducer;
