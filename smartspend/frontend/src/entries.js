import { api } from "./api";

export const getMonth = (month) => api(`/calendar/?month=${month}`);
export const getEnvelopes = () => api("/envelopes/");
export const talkToCharacter = (category, text = "") =>
  api("/character/", { category, text, mute: true });
export const readText = (text) => api("/parse/", { text });
export const saveEntry = (draft, inputMethod) =>
  api("/transactions/", { ...draft, input_method: inputMethod });
export const createCategory = (name) => api("/categories/", { name });
export const removeEntry = (id) => api(`/transactions/${id}/`, null, "DELETE");

export function listen() {
  return new Promise((resolve, reject) => {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      reject(new Error("Voice input is not supported in this browser."));
      return;
    }

    const recognition = new Speech();
    recognition.lang = "en-IN";
    recognition.onresult = (event) => resolve(event.results[0][0].transcript);
    recognition.onerror = () => reject(new Error("Could not hear you. Please try again."));
    recognition.onend = () => reject(new Error("Nothing was heard."));
    recognition.start();
  });
}
