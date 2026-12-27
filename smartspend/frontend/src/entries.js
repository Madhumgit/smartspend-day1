import { api } from "./api";

export const getMonth = (month) => api(`/calendar/?month=${month}`);
export const getEnvelopes = () => api("/envelopes/");
export const getVoiceStatus = () => api("/voice/status/");
export const talkToCharacter = (category, text = "", history = []) =>
  api("/character/", { category, text, history });
export const readText = (text) => api("/parse/", { text });
export const saveEntry = (draft, inputMethod) =>
  api("/transactions/", { ...draft, ...(inputMethod ? { input_method: inputMethod } : {}) });
export const updateEntry = (id, data) => api(`/transactions/${id}/`, data, "PATCH");
export const createCategory = (name) => api("/categories/", { name });
export const removeEntry = (id) => api(`/transactions/${id}/`, null, "DELETE");
export const undoEntry = (id) => api(`/transactions/${id}/`, null, "DELETE");
export const getCategories = () => api("/categories/");
export const updateCategory = (id, data) => api(`/categories/${id}/`, data, "PATCH");

// --- dashboard, analysis, profile ---
export const getDashboard = () => api("/dashboard/");
export const getAlerts = () => api("/alerts/");

export function analysisParams(query) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") params.set(key, value);
  });
  return params.toString();
}
export const getAnalysis = (query, refresh = false) =>
  api(`/analysis/?${analysisParams(query)}${refresh ? "&refresh=1" : ""}`);
export const analysisDownloadPath = (query, format) =>
  `/analysis/download/?${analysisParams({ ...query, format })}`;

export const getProfile = () => api("/profile/");
export const updateProfile = (data) => api("/profile/", data, "PATCH");
export const getGoals = () => api("/goals/");
export const createGoal = (data) => api("/goals/", data);
export const updateGoal = (id, data) => api(`/goals/${id}/`, data, "PATCH");
export const removeGoal = (id) => api(`/goals/${id}/`, null, "DELETE");
export const getMemories = () => api("/memories/");
export const addMemory = (data) => api("/memories/", data);
export const updateMemory = (id, data) => api(`/memories/${id}/`, data, "PATCH");
export const removeMemory = (id) => api(`/memories/${id}/`, null, "DELETE");
export const deleteAccount = (data) => api("/account/delete/", data);

function voiceFile(blob) {
  const type = blob.type || "audio/webm";
  const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  return new File([blob], `voice-note.${ext}`, { type });
}

// --- Money Buddy assistant (intents -> tools -> RAG -> Sarvam LLM -> Bulbul) ---
export function askAssistant(payload, signal) {
  return api("/assistant/", payload, "POST", { signal });
}

export function askAssistantVoice({ blob, ...fields }, signal) {
  const form = new FormData();
  form.append("audio", voiceFile(blob));
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    form.append(key, typeof value === "string" ? value : JSON.stringify(value));
  });
  return api("/assistant/voice/", form, "POST", { signal });
}

// --- legacy envelope buddy voice endpoints (kept so older clients keep working) ---
export function talkToCharacterVoice(category, blob, history = []) {
  const form = new FormData();
  form.append("audio", voiceFile(blob));
  if (category !== null && category !== undefined && category !== "") {
    form.append("category", String(category));
  }
  form.append("history", JSON.stringify(history));
  return api("/character/voice/", form);
}

export function transcribeVoice(blob) {
  const form = new FormData();
  form.append("audio", voiceFile(blob));
  return api("/transcribe/", form);
}
