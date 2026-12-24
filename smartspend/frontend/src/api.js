const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000/api";

export async function api(path, body, method = body ? "POST" : "GET") {
  const token = localStorage.getItem("token");
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Token ${token}` }) },
    body: body && JSON.stringify(body),
  }).catch(() => { throw new Error("Cannot reach the server. Is Django running?"); });
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (res.status === 401) { localStorage.removeItem("token"); location.reload(); }
  if (!res.ok) throw new Error(Object.values(data || {}).flat().join(" ") || "Something went wrong.");
  return data;
}
