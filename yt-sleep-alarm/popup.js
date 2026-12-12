import { DEFAULT_PRESETS, normalizeSettings } from "./shared/constants.js";
import { initAlertBanner } from "./ui/alert-banner.js";
import { initHeader } from "./ui/header.js";
import { initPresetsPanel } from "./ui/presets-panel.js";
import { initSettingsPanel } from "./ui/settings-panel.js";
import { initSoundsPanel } from "./ui/sounds-panel.js";
import { loadInitialState, refreshSounds, subscribe, uiState } from "./ui/store.js";
import { initTimerPanel } from "./ui/timer-panel.js";

document.addEventListener("DOMContentLoaded", async () => {
  function switchTab(tabName) {
    uiState.activeTab = tabName;
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === `tab-${tabName}`);
    });
  }

  const header = initHeader();
  const alertBanner = initAlertBanner();
  const timerPanel = initTimerPanel({ onOpenTab: switchTab });
  const presetsPanel = initPresetsPanel({
    onOpenTab: switchTab,
    onStartPreset: () => timerPanel.submitEditorAlarm()
  });
  const soundsPanel = initSoundsPanel();
  const settingsPanel = initSettingsPanel();

  subscribe((topic) => {
    if (topic === "all" || topic === "settings") {
      header.render();
      timerPanel.renderEditor();
      timerPanel.renderAlarms();
      soundsPanel.render();
      settingsPanel.render();
    }
    if (topic === "all" || topic === "editor") {
      timerPanel.renderEditor();
    }
    if (topic === "all" || topic === "alarms") {
      timerPanel.renderAlarms();
    }
    if (topic === "all" || topic === "presets") {
      presetsPanel.render();
    }
    if (topic === "all" || topic === "sounds") {
      soundsPanel.render();
      timerPanel.renderEditor();
      timerPanel.renderAlarms();
    }
    if (topic === "all" || topic === "alert") {
      alertBanner.render();
    }
  });

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.settings) {
      uiState.settings = normalizeSettings(changes.settings.newValue);
      refreshSounds();
      header.render();
      timerPanel.renderEditor();
      soundsPanel.render();
      settingsPanel.render();
    }
    if (changes.alarms) {
      uiState.alarms = changes.alarms.newValue || [];
      timerPanel.renderAlarms();
    }
    if (changes.presets) {
      uiState.presets = changes.presets.newValue || DEFAULT_PRESETS;
      presetsPanel.render();
    }
    if (changes.ringing) {
      uiState.ringing = changes.ringing.newValue || null;
      alertBanner.render();
    }
    if (changes.snoozed) {
      uiState.snoozed = changes.snoozed.newValue || null;
      alertBanner.render();
    }
  });

  window.addEventListener("focus", () => {
    refreshSounds();
  });

  await loadInitialState();

  const initialTab = new URLSearchParams(location.search).get("tab");
  if (initialTab) switchTab(initialTab);

  setInterval(() => {
    header.render();
    timerPanel.tick();
    if (uiState.snoozed) alertBanner.render();
  }, 1000);
});
