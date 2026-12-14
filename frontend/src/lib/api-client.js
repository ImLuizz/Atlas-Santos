/**
 * Lightweight HTTP client wrapper for backend API communication.
 */
export async function apiFetch(endpoint, options = {}) {
  const defaultHeaders = {
    ...(options.body && !(options.body instanceof FormData)
      ? { "Content-Type": "application/json" }
      : {}),
    ...(["POST", "PATCH", "PUT", "DELETE"].includes(options.method)
      ? { "X-Atlas-Request": "1" }
      : {}),
  };

  if (
    endpoint === "/api/v1/photos" &&
    options.method === "POST" &&
    options.body instanceof FormData
  ) {
    const { ticket } = await apiFetch("/api/v1/photos/upload-ticket", {
      method: "POST",
      signal: options.signal,
    });
    if (ticket) defaultHeaders["X-Atlas-Upload"] = ticket;
  }

  const response = await fetch(endpoint, {
    ...options,
    headers: {
      ...defaultHeaders,
      ...options.headers,
    },
    credentials: "include",
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    const error = new Error(
      errorBody.detail || `Request failed with status ${response.status}`
    );
    error.status = response.status;
    error.payload = errorBody;
    throw error;
  }

  return response.json();
}
