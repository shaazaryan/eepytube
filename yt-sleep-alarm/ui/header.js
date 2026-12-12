import { persistSettings, uiState } from "./store.js";

export function initHeader() {
  const ytStatusText = document.getElementById("ytStatusText");
  const liveTime = document.getElementById("liveTime");
  const liveDate = document.getElementById("liveDate");
  const toggle24hBtn = document.getElementById("toggle24hBtn");

  function render() {
    const count = uiState.youtubeTabCount || 0;
    ytStatusText.textContent = count > 0 ? `YouTube ready (${count})` : "Alarm ready";

    const now = new Date();
    const use24 = uiState.settings.use24Hour;
    liveTime.textContent = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: !use24
    });
    liveDate.textContent = now.toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric"
    });
    toggle24hBtn.textContent = use24 ? "24h" : "12h";
  }

  toggle24hBtn.addEventListener("click", () => {
    persistSettings({ use24Hour: !uiState.settings.use24Hour });
  });

  return { render };
}
