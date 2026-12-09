import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiGet } from "../../utils/api";

export const fetchRestaurants = createAsyncThunk(
  "restaurants/fetchRestaurants",
  async () => apiGet("/restaurants"),
);

const RestaurantSlice = createSlice({
  name: "restaurants",
  initialState: {
    restaurantList: [],
    status: "idle",
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchRestaurants.pending, (state) => {
        state.status = "loading";
      })
      .addCase(fetchRestaurants.fulfilled, (state, action) => {
        state.restaurantList = action.payload;
        state.status = "ready";
      })
      .addCase(fetchRestaurants.rejected, (state) => {
        state.status = "failed";
      });
  },
});

export default RestaurantSlice.reducer;
