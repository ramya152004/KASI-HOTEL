import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import {
  apiDelete,
  apiGetAllPages,
  apiPost,
  apiPut,
} from "../../utils/api";

export const fetchDishes = createAsyncThunk("products/fetchDishes", async () =>
  apiGetAllPages("/dishes"),
);

export const addDish = createAsyncThunk("products/addDish", async (dish) =>
  apiPost("/dishes", dish),
);

export const updateDish = createAsyncThunk(
  "products/updateDish",
  async (dish) => apiPut(`/dishes/${dish.productId}`, dish),
);

export const deleteDish = createAsyncThunk(
  "products/deleteDish",
  async (productId) => {
    await apiDelete(`/dishes/${productId}`);
    return productId;
  },
);

export const resetMenu = createAsyncThunk("products/resetMenu", async () =>
  apiPost("/dishes/reset", {}),
);

const ProductSlice = createSlice({
  name: "products",
  initialState: {
    productList: [],
    selectedProduct: null,
    status: "idle",
  },
  reducers: {
    getone: (state, action) => {
      state.selectedProduct =
        state.productList.find((obj) => obj.productId == action.payload) || null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchDishes.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchDishes.fulfilled, (state, action) => {
        state.productList = action.payload;
        state.status = "ready";
      })
      .addCase(fetchDishes.rejected, (state) => {
        state.status = "failed";
      })
      .addCase(addDish.fulfilled, (state, action) => {
        state.productList.push(action.payload);
      })
      .addCase(updateDish.fulfilled, (state, action) => {
        const index = state.productList.findIndex(
          (obj) => obj.productId === action.payload.productId,
        );
        if (index !== -1) {
          state.productList[index] = action.payload;
        }
      })
      .addCase(deleteDish.fulfilled, (state, action) => {
        state.productList = state.productList.filter(
          (obj) => obj.productId !== action.payload,
        );
      })
      .addCase(resetMenu.fulfilled, (state, action) => {
        state.productList = action.payload;
        state.selectedProduct = null;
      });
  },
});

export const { getone } = ProductSlice.actions;
export default ProductSlice.reducer;
