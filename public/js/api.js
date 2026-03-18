const SESSION_KEY = "waimai-session-token";
const USER_KEY = "waimai-session-user";

function getToken() {
  return window.localStorage.getItem(SESSION_KEY);
}

function getUser() {
  const raw = window.localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

function saveSession(token, user) {
  window.localStorage.setItem(SESSION_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function clearSession() {
  window.localStorage.removeItem(SESSION_KEY);
  window.localStorage.removeItem(USER_KEY);
}

async function logoutAndRedirect() {
  try {
    await apiFetch("/api/logout", { method: "POST", body: JSON.stringify({}) });
  } catch (_error) {
  } finally {
    clearSession();
    window.location.href = "/login";
  }
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");

  const token = getToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = response.headers.get("content-type")?.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message = typeof payload === "string" ? payload : payload.message;
    if (response.status === 401) {
      clearSession();
    }
    throw new Error(message || "请求失败，请稍后再试。");
  }

  return payload;
}

async function ensureRole(role) {
  const token = getToken();
  if (!token) {
    window.location.href = "/login";
    return null;
  }

  try {
    const payload = await apiFetch("/api/me", { method: "GET", headers: {} });
    if (payload.user.role !== role) {
      window.location.href = payload.user.homePath;
      return null;
    }
    saveSession(token, payload.user);
    return payload.user;
  } catch (_error) {
    window.location.href = "/login";
    return null;
  }
}

function formatCurrency(value) {
  return `￥${Number(value).toFixed(2)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function redirectByRole(user) {
  window.location.href = user.homePath;
}

window.WaimaiApp = {
  apiFetch,
  clearSession,
  ensureRole,
  escapeHtml,
  formatCurrency,
  getToken,
  getUser,
  logoutAndRedirect,
  redirectByRole,
  saveSession,
};
