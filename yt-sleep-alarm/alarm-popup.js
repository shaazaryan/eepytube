const $ = (id) => document.getElementById(id);

function updateClock() {
  $("clock").textContent = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function loadAlarmInfo() {
  chrome.storage.local.get(["runtime", "settings"], (data) => {
    const rt = data.runtime || {};
    const settings = data.settings || {};
    const snoozeMins = Number(settings.snoozeMinutes) || 5;

    $("label").textContent = rt.ringingLabel || settings.alarmLabel || "Alarm";
    $("snoozeBtn").textContent = `Snooze (${snoozeMins} min)`;

    if (rt.ringing === false) {
      window.close();
    }
  });
}

$("snoozeBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "SNOOZE_ALARM" }, () => {
    void chrome.runtime.lastError;
    window.close();
  });
});

$("offBtn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "DISMISS_ALARM" }, () => {
    void chrome.runtime.lastError;
    window.close();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.runtime) {
    loadAlarmInfo();
  }
});

updateClock();
loadAlarmInfo();
setInterval(updateClock, 1000);
