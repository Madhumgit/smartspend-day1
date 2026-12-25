const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export function errorMessage(data) {
  if (!data) return "";
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.error === "string") return data.error;
  if (Array.isArray(data)) return data.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(" ");
  return Object.values(data)
    .flat()
    .map((value) => (typeof value === "string" ? value : JSON.stringify(value)))
    .join(" ");
}

function authHeaders() {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Token ${token}` } : {};
}

function networkError(err) {
  if (err && (err.name === "AbortError" || err.code === 20)) return err;
  return new Error("Cannot reach the server. Is Django running?");
}

export async function api(path, body, method = body ? "POST" : "GET", { signal } = {}) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const headers = { ...authHeaders() };
  if (body && !isForm) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    signal,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  }).catch((err) => {
    throw networkError(err);
  });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (res.status === 401) {
    localStorage.removeItem("token");
    location.reload();
  }
  if (!res.ok) {
    const err = new Error(errorMessage(data) || "Something went wrong.");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/** Fetch an authenticated file (report / export) and save it through the browser. */
export async function downloadFile(path, fallbackName = "smartspend-download") {
  const res = await fetch(BASE + path, { headers: authHeaders() }).catch(() => {
    throw new Error("Cannot reach the server. Is Django running?");
  });
  if (res.status === 401) {
    localStorage.removeItem("token");
    location.reload();
  }
  if (!res.ok) {
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }
    throw new Error(errorMessage(data) || "The download could not be prepared.");
  }
  const blob = await res.blob();
  const disposition = res.headers.get("Content-Disposition") || "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match ? match[1] : fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return filename;
}
