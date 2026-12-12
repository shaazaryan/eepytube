import {
  DAY_SHORT_LABELS,
  computeNextClockOccurrence,
  formatClockTime,
  formatCountdownClock,
  formatRelativeDuration,
  formatRepeatDays,
  normalizeSettings
} from "../shared/constants.js";
import { RotatableClock } from "./rotatable-clock.js";
import { escapeHtml, notify, persistSettings, sendBg, showToast, uiState } from "./store.js";

export function initTimerPanel({ onOpenTab }) {
  const modeCountdownBtn = document.getElementById("modeCountdownBtn");
  const modeClockBtn = document.getElementById("modeClockBtn");
  const countdownControls = document.getElementById("countdownControls");
  const clockControls = document.getElementById("clockControls");

  const cdHours = document.getElementById("cdHours");
  const cdMinutes = document.getElementById("cdMinutes");

  const digitalReadout = document.getElementById("clockDigitalReadout");
  const clockFineRow = document.getElementById("clockFineRow");
  const amBtn = document.getElementById("amBtn");
  const pmBtn = document.getElementById("pmBtn");
  const ampmToggle = document.getElementById("ampmToggle");
  const clockHourInput = document.getElementById("clockHourInput");
  const clockMinuteInput = document.getElementById("clockMinuteInput");
  const clockEtaPreview = document.getElementById("clockEtaPreview");
  const repeatDaysGroup = document.getElementById("repeatDaysGroup");

  const alarmLabelInput = document.getElementById("alarmLabelInput");
  const linkedSettingsText = document.getElementById("linkedSettingsText");
  const jumpToSettingsBtn = document.getElementById("jumpToSettingsBtn");
  const startPrimaryBtn = document.getElementById("startPrimaryBtn");
  const cancelEditBtn = document.getElementById("cancelEditBtn");
  const alarmsSectionHeader = document.getElementById("alarmsSectionHeader");
  const alarmsList = document.getElementById("alarmsList");

  const rotatableClock = new RotatableClock(document.getElementById("rotatableClockSvg"), {
    getTime: () => ({ hour: uiState.editor.hour, minute: uiState.editor.minute }),
    onChange: ({ hour, minute }) => {
      uiState.editor.hour = hour;
      uiState.editor.minute = minute;
      renderEditor();
    }
  });

  function updateEta() {
    const nextTs = computeNextClockOccurrence(
      uiState.editor.hour,
      uiState.editor.minute,
      uiState.editor.repeatDays
    );
    clockEtaPreview.textContent = `Rings in ${formatRelativeDuration(nextTs - Date.now())}`;
  }

  function renderLinkedSummary() {
    const s = uiState.settings;
    const parts = [];
    parts.push(
      s.pauseYouTube
        ? s.fadeOutYouTubeSeconds > 0
          ? `Fade YT ${s.fadeOutYouTubeSeconds}s`
          : "Pause YT"
        : "YT On"
    );
    if (s.triggerAlarm) {
      const snd = uiState.sounds.find((item) => item.id === s.soundId);
      parts.push(snd ? snd.name : "Alarm");
    } else {
      parts.push("Silent");
    }
    linkedSettingsText.textContent = parts.join(" · ");
  }

  function renderRepeatPills() {
    repeatDaysGroup.innerHTML = DAY_SHORT_LABELS.map((label, idx) => {
      const active = uiState.editor.repeatDays.includes(idx);
      return `<button type="button" class="day-pill ${active ? "active" : ""}" data-day="${idx}">${label}</button>`;
    }).join("");
  }

  function renderEditor() {
    const ed = uiState.editor;
    const use24 = uiState.settings.use24Hour;

    modeCountdownBtn.classList.toggle("active", ed.mode === "countdown");
    modeClockBtn.classList.toggle("active", ed.mode === "clock");
    countdownControls.classList.toggle("hidden", ed.mode !== "countdown");
    clockControls.classList.toggle("hidden", ed.mode !== "clock");

    cdHours.value = String(ed.cdHours).padStart(2, "0");
    cdMinutes.value = String(ed.cdMinutes).padStart(2, "0");

    if (use24) {
      digitalReadout.textContent = `${String(ed.hour).padStart(2, "0")}:${String(ed.minute).padStart(2, "0")}`;
      ampmToggle.classList.add("hidden");
    } else {
      const h12 = ed.hour % 12 === 0 ? 12 : ed.hour % 12;
      digitalReadout.textContent = `${String(h12).padStart(2, "0")}:${String(ed.minute).padStart(2, "0")}`;
      ampmToggle.classList.remove("hidden");
      amBtn.classList.toggle("active", ed.hour < 12);
      pmBtn.classList.toggle("active", ed.hour >= 12);
    }

    clockHourInput.value = String(ed.hour);
    clockMinuteInput.value = String(ed.minute);
    alarmLabelInput.value = ed.label;

    rotatableClock.render();
    renderRepeatPills();
    updateEta();
    renderLinkedSummary();

    if (ed.editingAlarmId) {
      startPrimaryBtn.textContent = "Save Changes";
      cancelEditBtn.classList.remove("hidden");
    } else {
      startPrimaryBtn.textContent = ed.mode === "clock" ? "Set Alarm" : "Start Timer";
      cancelEditBtn.classList.add("hidden");
    }
  }

  function renderAlarms() {
    if (uiState.alarms.length === 0) {
      alarmsSectionHeader.classList.add("hidden");
      alarmsList.classList.add("hidden");
      alarmsList.innerHTML = "";
      return;
    }

    alarmsSectionHeader.classList.remove("hidden");
    alarmsList.classList.remove("hidden");

    const now = Date.now();
    alarmsList.innerHTML = uiState.alarms
      .map((alarm) => {
        const s = normalizeSettings(alarm.settings);
        const snd = uiState.sounds.find((item) => item.id === s.soundId);
        const soundName = s.triggerAlarm ? (snd ? snd.name : "Custom") : "Silent";

        let timeLabel = `${alarm.durationMinutes}m`;
        if (alarm.mode === "clock") {
          timeLabel = formatClockTime(alarm.hour, alarm.minute, uiState.settings.use24Hour);
        } else if (alarm.mode === "end-of-video") {
          timeLabel = "End of video";
        }

        const repeatText = alarm.mode === "clock" ? ` · ${formatRepeatDays(alarm.repeatDays)}` : "";
        let statusHtml = `<span class="alarm-status-off">Off</span>`;
        if (alarm.enabled) {
          if (alarm.mode === "end-of-video") {
            statusHtml = `<span class="alarm-countdown">Armed</span>`;
          } else if (alarm.targetTime) {
            statusHtml = `<span class="alarm-countdown" data-target-time="${alarm.targetTime}">${formatCountdownClock(
              Math.max(0, alarm.targetTime - now)
            )}</span>`;
          }
        }

        return `
          <div class="list-row alarm-item ${alarm.enabled ? "is-enabled" : ""}" data-alarm-id="${alarm.id}">
            <div class="alarm-main">
              <div class="alarm-time-row">
                <span class="alarm-time">${timeLabel}</span>
                ${statusHtml}
              </div>
              <div class="alarm-meta">${escapeHtml(alarm.label)}${repeatText} · ${escapeHtml(soundName)}</div>
            </div>
            <div class="alarm-controls">
              ${
                alarm.mode === "end-of-video"
                  ? ""
                  : `<button type="button" class="subtle-action" data-action="edit-alarm" data-id="${alarm.id}" title="Edit">Edit</button>`
              }
              <button type="button" class="subtle-action danger" data-action="delete-alarm" data-id="${alarm.id}" title="Delete">✕</button>
              <input type="checkbox" class="ios-switch" data-action="toggle-alarm" data-id="${alarm.id}" ${
                alarm.enabled ? "checked" : ""
              } />
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function submitEditorAlarm() {
    const ed = uiState.editor;
    const payload = {
      id: ed.editingAlarmId || undefined,
      mode: ed.mode,
      enabled: true,
      label: ed.label.trim() || (ed.mode === "clock" ? "Alarm" : "Sleep Timer"),
      settings: { ...uiState.settings }
    };

    if (ed.mode === "countdown") {
      const totalMinutes = Math.max(0, ed.cdHours) * 60 + Math.max(0, ed.cdMinutes);
      if (totalMinutes <= 0) {
        showToast("Set a duration above 0");
        return;
      }
      payload.durationMinutes = totalMinutes;
    } else {
      payload.hour = Math.max(0, Math.min(23, ed.hour));
      payload.minute = Math.max(0, Math.min(59, ed.minute));
      payload.repeatDays = [...ed.repeatDays];
    }

    const res = await sendBg({ type: "UPSERT_ALARM", alarm: payload });
    if (res?.ok) {
      uiState.alarms = res.alarms;
      uiState.editor.editingAlarmId = null;
      uiState.editor.label = "";
      notify("alarms");
      notify("editor");
      showToast(ed.mode === "clock" ? "Alarm set" : "Timer started");
    }
  }

  modeCountdownBtn.addEventListener("click", () => {
    uiState.editor.mode = "countdown";
    renderEditor();
  });
  modeClockBtn.addEventListener("click", () => {
    uiState.editor.mode = "clock";
    renderEditor();
  });

  cdHours.addEventListener("input", () => {
    uiState.editor.cdHours = Math.max(0, Math.min(23, Number(cdHours.value) || 0));
  });
  cdMinutes.addEventListener("input", () => {
    uiState.editor.cdMinutes = Math.max(0, Math.min(59, Number(cdMinutes.value) || 0));
  });

  document.querySelectorAll("[data-cd-min]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const total = Number(btn.dataset.cdMin);
      uiState.editor.cdHours = Math.floor(total / 60);
      uiState.editor.cdMinutes = total % 60;
      renderEditor();
    });
  });

  digitalReadout.addEventListener("click", () => {
    clockFineRow.classList.toggle("hidden");
  });

  amBtn.addEventListener("click", () => {
    if (uiState.editor.hour >= 12) uiState.editor.hour -= 12;
    renderEditor();
  });
  pmBtn.addEventListener("click", () => {
    if (uiState.editor.hour < 12) uiState.editor.hour += 12;
    renderEditor();
  });

  clockHourInput.addEventListener("input", () => {
    uiState.editor.hour = Math.max(0, Math.min(23, Math.floor(Number(clockHourInput.value) || 0)));
    renderEditor();
  });
  clockMinuteInput.addEventListener("input", () => {
    uiState.editor.minute = Math.max(0, Math.min(59, Math.floor(Number(clockMinuteInput.value) || 0)));
    renderEditor();
  });

  repeatDaysGroup.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-day]");
    if (!btn) return;
    const day = Number(btn.dataset.day);
    const list = uiState.editor.repeatDays;
    uiState.editor.repeatDays = list.includes(day)
      ? list.filter((d) => d !== day)
      : [...list, day].sort((a, b) => a - b);
    renderEditor();
  });

  alarmLabelInput.addEventListener("input", () => {
    uiState.editor.label = alarmLabelInput.value;
  });

  jumpToSettingsBtn.addEventListener("click", () => onOpenTab("settings"));
  startPrimaryBtn.addEventListener("click", submitEditorAlarm);
  cancelEditBtn.addEventListener("click", () => {
    uiState.editor.editingAlarmId = null;
    uiState.editor.label = "";
    renderEditor();
  });

  alarmsList.addEventListener("click", async (e) => {
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;
    const { action, id } = actionEl.dataset;

    if (action === "delete-alarm") {
      const res = await sendBg({ type: "DELETE_ALARM", id });
      if (res?.ok) {
        uiState.alarms = res.alarms;
        renderAlarms();
        showToast("Removed");
      }
    } else if (action === "edit-alarm") {
      const alarm = uiState.alarms.find((a) => a.id === id);
      if (!alarm) return;
      await persistSettings(alarm.settings || uiState.settings);
      uiState.editor.editingAlarmId = alarm.id;
      uiState.editor.mode = alarm.mode === "clock" ? "clock" : "countdown";
      uiState.editor.cdHours = Math.floor((alarm.durationMinutes || 30) / 60);
      uiState.editor.cdMinutes = Math.round((alarm.durationMinutes || 30) % 60);
      uiState.editor.hour = alarm.hour ?? 7;
      uiState.editor.minute = alarm.minute ?? 0;
      uiState.editor.repeatDays = Array.isArray(alarm.repeatDays) ? [...alarm.repeatDays] : [];
      uiState.editor.label = alarm.label || "";
      renderEditor();
    }
  });

  alarmsList.addEventListener("change", async (e) => {
    const toggle = e.target.closest("[data-action='toggle-alarm']");
    if (!toggle) return;
    const res = await sendBg({
      type: "TOGGLE_ALARM",
      id: toggle.dataset.id,
      enabled: toggle.checked
    });
    if (res?.ok) {
      uiState.alarms = res.alarms;
      renderAlarms();
    }
  });

  return {
    renderEditor,
    renderAlarms,
    submitEditorAlarm,
    tick() {
      if (uiState.editor.mode === "clock") updateEta();
      const now = Date.now();
      document.querySelectorAll("[data-target-time]").forEach((node) => {
        const target = Number(node.dataset.targetTime);
        if (!target) return;
        const diff = target - now;
        node.textContent = diff > 0 ? formatCountdownClock(diff) : "00:00";
      });
    }
  };
}
