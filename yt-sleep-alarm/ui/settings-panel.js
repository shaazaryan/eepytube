import { persistSettings, showToast, uiState } from "./store.js";

export function initSettingsPanel() {
  const pauseYtToggle = document.getElementById("pauseYtToggle");
  const ytFadeSelect = document.getElementById("ytFadeSelect");
  const triggerAlarmToggle = document.getElementById("triggerAlarmToggle");
  const snoozeSelect = document.getElementById("snoozeSelect");
  const autoSilenceSelect = document.getElementById("autoSilenceSelect");
  const openSidePanelBtn = document.getElementById("openSidePanelBtn");

  function render() {
    const s = uiState.settings;
    pauseYtToggle.checked = s.pauseYouTube;
    ytFadeSelect.value = String(s.fadeOutYouTubeSeconds);
    ytFadeSelect.disabled = !s.pauseYouTube;
    triggerAlarmToggle.checked = s.triggerAlarm;
    snoozeSelect.value = String(s.snoozeMinutes);
    autoSilenceSelect.value = String(s.autoSilenceMinutes);

    if (!chrome.sidePanel?.open || !uiState.isEphemeralPopup) {
      openSidePanelBtn?.closest(".list-row")?.classList.add("hidden");
    }
  }

  pauseYtToggle.addEventListener("change", () => {
    persistSettings({ pauseYouTube: pauseYtToggle.checked });
  });
  ytFadeSelect.addEventListener("change", () => {
    persistSettings({ fadeOutYouTubeSeconds: Number(ytFadeSelect.value) });
  });
  triggerAlarmToggle.addEventListener("change", () => {
    persistSettings({ triggerAlarm: triggerAlarmToggle.checked });
  });
  snoozeSelect.addEventListener("change", () => {
    persistSettings({ snoozeMinutes: Number(snoozeSelect.value) });
  });
  autoSilenceSelect.addEventListener("change", () => {
    persistSettings({ autoSilenceMinutes: Number(autoSilenceSelect.value) });
  });

  if (openSidePanelBtn) {
    openSidePanelBtn.addEventListener("click", async () => {
      try {
        const win = await chrome.windows.getCurrent();
        await chrome.sidePanel.open({ windowId: win.id });
        window.close();
      } catch {
        showToast("Side panel unavailable");
      }
    });
  }

  return { render };
}
