import {
  BUILTIN_SOUNDS,
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  normalizeSettings
} from "../shared/constants.js";
import { getAllSounds } from "../shared/sound-db.js";

export const uiState = {
  settings: normalizeSettings(DEFAULT_SETTINGS),
  presets: [...DEFAULT_PRESETS],
  alarms: [],
  sounds: [...BUILTIN_SOUNDS],
  ringing: null,
  snoozed: null,
  youtubeTabCount: 0,
  previewingSoundId: null,
  activeTab: "timer",
  isEphemeralPopup: false,
  editor: {
    mode: "countdown", // "countdown" | "clock"
    editingAlarmId: null,
    cdHours: 0,
    cdMinutes: 30,
    hour: 7,
    minute: 0,
    repeatDays: [],
    label: ""
  }
};

const listeners = new Set();

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notify(topic = "all") {
  for (const listener of listeners) {
    listener(topic, uiState);
  }
}

export function sendBg(message) {
  return chrome.runtime.sendMessage(message);
}

let toastTimer = null;
export function showToast(msg) {
  const toastEl = document.getElementById("toast");
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2200);
}

export function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function persistSettings(partial, { skipBg = false } = {}) {
  uiState.settings = normalizeSettings({ ...uiState.settings, ...partial });
  notify("settings");
  if (!skipBg) {
    await sendBg({ type: "SAVE_SETTINGS", settings: uiState.settings });
  }
}

export async function refreshSounds() {
  uiState.sounds = await getAllSounds();
  notify("sounds");
}

export async function detectPopupContext() {
  const params = new URLSearchParams(location.search);
  if (params.get("standalone") === "1" || params.get("sidepanel") === "1") {
    uiState.isEphemeralPopup = false;
    return;
  }
  if (typeof chrome.runtime.getContexts === "function") {
    try {
      const contexts = await chrome.runtime.getContexts({ contextTypes: ["POPUP"] });
      uiState.isEphemeralPopup = contexts.length > 0;
      return;
    } catch {
      // Fallback
    }
  }
  uiState.isEphemeralPopup = true;
}

export async function loadInitialState() {
  await detectPopupContext();
  const res = await sendBg({ type: "GET_FULL_STATE" });
  if (res && res.ok) {
    uiState.settings = normalizeSettings(res.settings);
    uiState.presets = res.presets || DEFAULT_PRESETS;
    uiState.alarms = res.alarms || [];
    uiState.ringing = res.ringing || null;
    uiState.snoozed = res.snoozed || null;
    uiState.youtubeTabCount = res.youtubeTabCount || 0;
  }
  uiState.sounds = await getAllSounds();
  notify("all");
}
