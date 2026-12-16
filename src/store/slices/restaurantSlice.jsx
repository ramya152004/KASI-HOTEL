import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiGet, apiPost } from "../../utils/api";

export const fetchRestaurants = createAsyncThunk(
  "restaurants/fetchRestaurants",
  async () => apiGet("/restaurants"),
);

export const addRestaurant = createAsyncThunk(
  "restaurants/addRestaurant",
  async (restaurant) => apiPost("/restaurants", restaurant),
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
      })
      .addCase(addRestaurant.fulfilled, (state, action) => {
        state.restaurantList.push(action.payload);
      });
  },
});

export default RestaurantSlice.reducer;
