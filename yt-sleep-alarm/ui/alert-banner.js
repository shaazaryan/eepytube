import { formatCountdownClock } from "../shared/constants.js";
import { sendBg, showToast, uiState } from "./store.js";

export function initAlertBanner() {
  const alertBanner = document.getElementById("alertBanner");
  const alertTitle = document.getElementById("alertTitle");
  const alertSubtitle = document.getElementById("alertSubtitle");
  const snoozeBtn = document.getElementById("snoozeBtn");
  const dismissBtn = document.getElementById("dismissBtn");

  function render() {
    if (uiState.ringing) {
      alertBanner.classList.remove("hidden");
      alertTitle.textContent = uiState.ringing.label || "Alarm";
      const snd = uiState.sounds.find((s) => s.id === uiState.ringing.settings?.soundId);
      alertSubtitle.textContent = snd ? snd.name : "Ringing";
      const snoozeMin = uiState.ringing.settings?.snoozeMinutes || uiState.settings.snoozeMinutes || 5;
      snoozeBtn.textContent = `Snooze (${snoozeMin}m)`;
      snoozeBtn.classList.remove("hidden");
      dismissBtn.textContent = "Turn Off";
      dismissBtn.dataset.action = "dismiss-ringing";
      return;
    }

    if (uiState.snoozed && uiState.snoozed.snoozedUntil > Date.now()) {
      alertBanner.classList.remove("hidden");
      alertTitle.textContent = `${uiState.snoozed.label} (Snoozed)`;
      alertSubtitle.textContent = `Rings in ${formatCountdownClock(
        uiState.snoozed.snoozedUntil - Date.now()
      )}`;
      snoozeBtn.classList.add("hidden");
      dismissBtn.textContent = "Cancel";
      dismissBtn.dataset.action = "cancel-snooze";
      return;
    }

    alertBanner.classList.add("hidden");
  }

  snoozeBtn.addEventListener("click", async () => {
    const res = await sendBg({ type: "SNOOZE_RINGING" });
    uiState.ringing = null;
    uiState.snoozed = res?.snoozed || null;
    render();
    showToast("Snoozed");
  });

  dismissBtn.addEventListener("click", async () => {
    if (dismissBtn.dataset.action === "cancel-snooze") {
      await sendBg({ type: "CANCEL_SNOOZE" });
      uiState.snoozed = null;
    } else {
      await sendBg({ type: "DISMISS_RINGING" });
      uiState.ringing = null;
    }
    render();
  });

  return { render };
}
