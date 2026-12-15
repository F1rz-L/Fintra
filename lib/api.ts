const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

/**
 * Error carrying the HTTP status, so callers can tell "this record does not
 * exist" (404) from "the network/server failed" and respond differently.
 */
export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("dyva_token") : null;

  const headers = new Headers(options.headers);
  // FormData bodies must keep the browser-generated multipart boundary.
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  // If token is invalid/expired, clear it and redirect
  if (response.status === 401) {
    if (typeof window !== "undefined") {
      localStorage.removeItem("dyva_token");
      localStorage.removeItem("dyva_user");
      
      // Force a hard redirect to clear any stale React state
      window.location.href = "/login"; 
    }
    throw new ApiError("Tidak memiliki akses", 401);
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => null);
    throw new ApiError(
      errorData?.message || "Terjadi kesalahan",
      response.status
    );
  }

  if (response.status === 204) return {} as T;
  return response.json();
}
