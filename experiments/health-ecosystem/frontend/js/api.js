export const API_BASE = "/api/v1";

export async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });

  const payload = await res.json().catch(() => ({ ok: false, error: "Invalid server response." }));
  if (!res.ok || !payload.ok) {
    const err = new Error(payload.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return payload.data;
}

export async function requireSessionRole(expectedRole) {
  try {
    const me = await apiRequest("/auth/me");
    if (expectedRole && me.role !== expectedRole) {
      window.location.href = `${me.role}.html`;
      return null;
    }
    return me;
  } catch {
    window.location.href = "index.html";
    return null;
  }
}

export async function logoutAndRedirect() {
  try {
    await apiRequest("/auth/logout", { method: "POST" });
  } finally {
    window.location.href = "index.html";
  }
}