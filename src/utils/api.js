const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const TOKEN_KEY = "skypark_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error("Cannot connect to the API. Start the backend and check your network.");
  }

  if (response.status === 204) {
    return null;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message || "The request failed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export function apiGet(path) {
  return apiRequest(path);
}

export async function apiGetAllPages(path, limit = 100) {
  const items = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    const result = await apiGet(`${path}?page=${page}&limit=${limit}`);
    if (
      !result ||
      !Array.isArray(result.items) ||
      !result.pagination ||
      !Number.isSafeInteger(result.pagination.totalPages) ||
      result.pagination.totalPages < 0
    ) {
      throw new Error("The API returned an invalid paginated response.");
    }
    items.push(...result.items);
    totalPages = result.pagination.totalPages;
    page += 1;
  }
  return items;
}

export function apiPost(path, body) {
  return apiRequest(path, { method: "POST", body: JSON.stringify(body) });
}

export function apiPut(path, body) {
  return apiRequest(path, { method: "PUT", body: JSON.stringify(body) });
}

export function apiPatch(path, body) {
  return apiRequest(path, { method: "PATCH", body: JSON.stringify(body) });
}

export function apiDelete(path) {
  return apiRequest(path, { method: "DELETE" });
}
