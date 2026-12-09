import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { apiPost, apiGet, clearToken, getToken, setToken } from "../../utils/api";
import { load } from "../../utils/storage";

export const registerUser = createAsyncThunk(
  "auth/registerUser",
  async (form, { rejectWithValue }) => {
    try {
      const result = await apiPost("/auth/register", form);
      setToken(result.token);
      return result.user;
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const loginUser = createAsyncThunk(
  "auth/loginUser",
  async (form, { rejectWithValue }) => {
    try {
      const result = await apiPost("/auth/login", form);
      setToken(result.token);
      return result.user;
    } catch (error) {
      return rejectWithValue(error.message);
    }
  },
);

export const bootstrapAuth = createAsyncThunk(
  "auth/bootstrapAuth",
  async (_, { rejectWithValue }) => {
    if (!getToken()) {
      return null;
    }
    try {
      return await apiGet("/auth/me");
    } catch (error) {
      if (error.status === 401) {
        clearToken();
        return null;
      }
      return rejectWithValue(error.message);
    }
  },
);

const AuthSlice = createSlice({
  name: "auth",
  initialState: {
    session: load("skypark_session", null),
    status: "idle",
  },
  reducers: {
    logoutuser: (state) => {
      state.session = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(registerUser.fulfilled, (state, action) => {
        state.session = action.payload;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.session = action.payload;
      })
      .addCase(bootstrapAuth.fulfilled, (state, action) => {
        state.session = action.payload;
        state.status = "ready";
      })
      .addCase(bootstrapAuth.rejected, (state) => {
        state.status = "failed";
      });
  },
});

export const { logoutuser } = AuthSlice.actions;
export default AuthSlice.reducer;
