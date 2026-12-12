import {
  DEFAULT_PRESETS,
  DEFAULT_SETTINGS,
  computeNativeSleepSchedule,
  computeNextClockOccurrence,
  normalizeSettings
} from "./shared/constants.js";

const ALARM_PREFIX = "alarm:";
const SNOOZE_PREFIX = "snooze:";
const NOTIFICATION_ID = "yt-sleep-ringing";

const shortTimers = new Map();
const firingIds = new Set();
let creatingOffscreenPromise = null;
let alarmPopupWindowId = null;

async function setRingingStorage(ringingState) {
  await chrome.storage.local.set({
    ringing: ringingState,
    runtime: {
      ringing: Boolean(ringingState),
      ringingLabel: ringingState ? ringingState.label : ""
    }
  });
}

async function openAlarmPopupWindow() {
  try {
    if (alarmPopupWindowId !== null) {
      try {
        await chrome.windows.update(alarmPopupWindowId, { focused: true });
        return;
      } catch {
        alarmPopupWindowId = null;
      }
    }

    const width = 380;
    const height = 310;
    let left;
    let top;

    try {
      const currentWin = await chrome.windows.getLastFocused();
      if (currentWin && typeof currentWin.left === "number" && typeof currentWin.top === "number") {
        left = Math.round(currentWin.left + Math.max(0, ((currentWin.width || 1200) - width) / 2));
        top = Math.round(currentWin.top + Math.max(24, ((currentWin.height || 800) - height) / 3));
      }
    } catch {
      // Ignore window positioning errors
    }

    const created = await chrome.windows.create({
      url: chrome.runtime.getURL("alarm-popup.html"),
      type: "popup",
      width,
      height,
      focused: true,
      ...(left !== undefined ? { left, top } : {})
    });

    if (created && created.id !== undefined) {
      alarmPopupWindowId = created.id;
    }
  } catch (err) {
    console.warn("Could not open alarm popup window:", err);
  }
}

async function closeAlarmPopupWindow() {
  if (alarmPopupWindowId === null) return;
  const id = alarmPopupWindowId;
  alarmPopupWindowId = null;
  try {
    await chrome.windows.remove(id);
  } catch {
    // Already closed
  }
}

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === alarmPopupWindowId) {
    alarmPopupWindowId = null;
  }
});

async function getState() {
  const data = await chrome.storage.local.get(["settings", "presets", "alarms", "ringing"]);
  const settings = normalizeSettings(data.settings || DEFAULT_SETTINGS);
  const presets = Array.isArray(data.presets) && data.presets.length > 0 ? data.presets : DEFAULT_PRESETS;
  const alarms = Array.isArray(data.alarms) ? data.alarms : [];
  const ringing = data.ringing || null;
  return { settings, presets, alarms, ringing };
}

async function ensureInitialized() {
  const data = await chrome.storage.local.get(["settings", "presets", "alarms"]);
  const updates = {};
  if (!data.settings) updates.settings = normalizeSettings(DEFAULT_SETTINGS);
  if (!Array.isArray(data.presets) || data.presets.length === 0) updates.presets = DEFAULT_PRESETS;
  if (!Array.isArray(data.alarms)) updates.alarms = [];
  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
  await resyncAllAlarms();
}

async function updateBadge() {
  const { alarms, ringing } = await getState();
  if (ringing) {
    await chrome.action.setBadgeText({ text: "RING" });
    await chrome.action.setBadgeBackgroundColor({ color: "#e11d48" });
    return;
  }
  const activeCount = alarms.filter(
    (a) => a.enabled && (a.targetTime || a.mode === "end-of-video")
  ).length;
  if (activeCount > 0) {
    await chrome.action.setBadgeText({ text: activeCount > 1 ? String(activeCount) : "ON" });
    await chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
  } else {
    await chrome.action.setBadgeText({ text: "" });
  }
}

function clearShortTimer(key) {
  const timer = shortTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    shortTimers.delete(key);
  }
}

async function syncChromeAlarm(alarm) {
  const key = `${ALARM_PREFIX}${alarm.id}`;
  clearShortTimer(key);
  await chrome.alarms.clear(key);

  if (!alarm.enabled || !alarm.targetTime) return;

  const now = Date.now();
  let targetTime = alarm.targetTime;
  if (targetTime <= now) {
    if (alarm.mode === "clock") {
      targetTime = computeNextClockOccurrence(alarm.hour, alarm.minute, alarm.repeatDays, now + 1000);
      const { alarms } = await getState();
      const idx = alarms.findIndex((a) => a.id === alarm.id);
      if (idx !== -1) {
        alarms[idx].targetTime = targetTime;
        await chrome.storage.local.set({ alarms });
      }
    } else {
      targetTime = now + 500;
    }
  }

  await chrome.alarms.create(key, { when: targetTime });

  const delayMs = targetTime - now;
  if (delayMs > 0 && delayMs < 65000) {
    const t = setTimeout(() => {
      shortTimers.delete(key);
      handleAlarmTrigger(alarm.id);
    }, delayMs);
    shortTimers.set(key, t);
  }
}

async function resyncAllAlarms() {
  const { alarms } = await getState();
  for (const alarm of alarms) {
    if (alarm.enabled) {
      await syncChromeAlarm(alarm);
    }
  }
  await updateBadge();
}

async function hasOffscreenDocument() {
  if (typeof chrome.runtime.getContexts === "function") {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [chrome.runtime.getURL("offscreen.html")]
    });
    return contexts.length > 0;
  }
  return false;
}

async function ensureOffscreenDocument() {
  if (await hasOffscreenDocument()) return;
  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }
  creatingOffscreenPromise = chrome.offscreen
    .createDocument({
      url: "offscreen.html",
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Play sleep timer alarm chimes and custom uploaded alarm sounds reliably."
    })
    .catch((err) => {
      if (!String(err).includes("single offscreen document")) {
        throw err;
      }
    })
    .finally(() => {
      creatingOffscreenPromise = null;
    });
  await creatingOffscreenPromise;
}

async function closeOffscreenDocument() {
  try {
    if (await hasOffscreenDocument()) {
      await chrome.offscreen.closeDocument();
    }
  } catch {
    // Ignore if already closed
  }
}

async function startOffscreenAudio(settings) {
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({
    type: "OFFSCREEN_PLAY_ALARM",
    settings: normalizeSettings(settings)
  });
}

async function stopOffscreenAudio() {
  try {
    if (await hasOffscreenDocument()) {
      await chrome.runtime.sendMessage({ type: "OFFSCREEN_STOP_ALARM" });
    }
  } catch {
    // Ignore
  }
  await closeOffscreenDocument();
}

async function pauseYouTubeTabs(scope = "active", fadeOutSeconds = 0) {
  const tabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
  if (!tabs || tabs.length === 0) {
    return { affectedTabs: 0, hadPlayingVideo: false };
  }

  let targetTabs = tabs;
  if (scope !== "all") {
    const activeTab =
      tabs.find((t) => t.active) ||
      tabs.find((t) => t.audible) ||
      [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
    targetTabs = activeTab ? [activeTab] : [];
  }

  let hadPlayingVideo = false;
  let affectedTabs = 0;

  for (const tab of targetTabs) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [Math.max(0, Number(fadeOutSeconds) || 0)],
        func: (fadeSecs) => {
          if (window._ytSleepFadeTimer) {
            clearInterval(window._ytSleepFadeTimer);
            window._ytSleepFadeTimer = null;
          }
          const videos = Array.from(document.querySelectorAll("video")).filter(
            (v) => !v.paused && !v.ended
          );
          if (videos.length === 0) {
            return { paused: false };
          }

          if (!fadeSecs || fadeSecs <= 0) {
            videos.forEach((v) => v.pause());
            return { paused: true, faded: false };
          }

          const originals = videos.map((v) => ({ video: v, volume: v.volume }));
          const steps = Math.max(5, Math.min(60, Math.round(fadeSecs * 4)));
          const intervalMs = (fadeSecs * 1000) / steps;
          let currentStep = 0;

          window._ytSleepFadeTimer = setInterval(() => {
            currentStep += 1;
            const ratio = Math.max(0, 1 - currentStep / steps);
            originals.forEach(({ video, volume }) => {
              try {
                video.volume = Math.max(0, Math.min(1, volume * ratio));
              } catch {
                // Ignore
              }
            });
            if (currentStep >= steps) {
              clearInterval(window._ytSleepFadeTimer);
              window._ytSleepFadeTimer = null;
              originals.forEach(({ video, volume }) => {
                try {
                  video.pause();
                  video.volume = volume;
                } catch {
                  // Ignore
                }
              });
            }
          }, intervalMs);

          return { paused: true, faded: true };
        }
      });
      affectedTabs += 1;
      if (results && results.some((r) => r.result && r.result.paused)) {
        hadPlayingVideo = true;
      }
    } catch {
      // Tab might not be scriptable (e.g., discarded or restricted)
    }
  }

  return { affectedTabs, hadPlayingVideo };
}

async function showRingingNotification(ringingState) {
  const snoozeMin = ringingState.settings?.snoozeMinutes || 5;
  await chrome.notifications.clear(NOTIFICATION_ID);
  await chrome.notifications.create(NOTIFICATION_ID, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: ringingState.label || "Sleep Timer & Alarm",
    message: ringingState.settings?.pauseYouTube
      ? "Alarm triggered. Active YouTube playback paused."
      : "Your scheduled alarm is ringing.",
    priority: 2,
    requireInteraction: true,
    buttons: [
      { title: `Snooze (${snoozeMin}m)` },
      { title: "Dismiss" }
    ]
  });
}

async function showSilentSleepNotification(label) {
  await chrome.notifications.create(`yt-sleep-silent-${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: label || "Sleep Timer Finished",
    message: "YouTube playback has been paused.",
    priority: 1
  });
}

async function handleAlarmTrigger(alarmId, isSnooze = false) {
  const lockKey = `${isSnooze ? "snooze" : "alarm"}:${alarmId}`;
  if (firingIds.has(lockKey)) return;
  firingIds.add(lockKey);

  try {
    const { alarms, settings: globalSettings, ringing: existingRinging } = await getState();
    let label = "Sleep Timer & Alarm";
    let alarmSettings = globalSettings;
    let snoozeCount = 0;

    if (isSnooze) {
      if (existingRinging && existingRinging.alarmId === alarmId) {
        label = existingRinging.label;
        alarmSettings = normalizeSettings(existingRinging.settings);
        snoozeCount = existingRinging.snoozeCount || 1;
      }
    } else {
      const idx = alarms.findIndex((a) => a.id === alarmId);
      if (idx === -1) return;
      const alarm = alarms[idx];
      if (!alarm.enabled) return;

      label = alarm.label || (alarm.mode === "clock" ? "Alarm" : "Sleep Timer");
      alarmSettings = normalizeSettings(alarm.settings || globalSettings);

      if (alarm.mode === "clock" && Array.isArray(alarm.repeatDays) && alarm.repeatDays.length > 0) {
        alarm.targetTime = computeNextClockOccurrence(
          alarm.hour,
          alarm.minute,
          alarm.repeatDays,
          Date.now() + 2000
        );
        alarm.enabled = true;
      } else {
        alarm.enabled = false;
        alarm.targetTime = null;
      }
      alarms[idx] = alarm;
      await chrome.storage.local.set({ alarms });
      await syncChromeAlarm(alarm);
    }

    let waitBeforeAlarmMs = 0;
    if (alarmSettings.pauseYouTube) {
      const ytResult = await pauseYouTubeTabs(
        alarmSettings.youtubeScope,
        alarmSettings.fadeOutYouTubeSeconds
      );
      if (ytResult.hadPlayingVideo && alarmSettings.fadeOutYouTubeSeconds > 0) {
        waitBeforeAlarmMs = Math.min(alarmSettings.fadeOutYouTubeSeconds * 1000, 60000);
      }
    }

    if (alarmSettings.triggerAlarm) {
      const startRing = async () => {
        const ringingState = {
          alarmId,
          label,
          startedAt: Date.now(),
          settings: alarmSettings,
          snoozeCount
        };
        await setRingingStorage(ringingState);
        await updateBadge();
        await startOffscreenAudio(alarmSettings);
        await showRingingNotification(ringingState);
        await openAlarmPopupWindow();
      };

      if (waitBeforeAlarmMs > 0) {
        setTimeout(startRing, waitBeforeAlarmMs);
      } else {
        await startRing();
      }
    } else {
      await updateBadge();
      if (waitBeforeAlarmMs > 0) {
        setTimeout(() => showSilentSleepNotification(label), waitBeforeAlarmMs);
      } else {
        await showSilentSleepNotification(label);
      }
    }
  } finally {
    setTimeout(() => firingIds.delete(lockKey), 3000);
  }
}

async function dismissRinging() {
  clearShortTimer(`${SNOOZE_PREFIX}active`);
  await chrome.alarms.clear(`${SNOOZE_PREFIX}active`);
  await stopOffscreenAudio();
  await chrome.notifications.clear(NOTIFICATION_ID);
  await setRingingStorage(null);
  await closeAlarmPopupWindow();
  await updateBadge();
}

async function snoozeRinging() {
  const { ringing } = await getState();
  if (!ringing) return null;

  const snoozeMinutes = Math.max(1, Number(ringing.settings?.snoozeMinutes) || 5);
  const snoozeUntil = Date.now() + snoozeMinutes * 60 * 1000;
  const snoozedState = {
    ...ringing,
    snoozeCount: (ringing.snoozeCount || 0) + 1,
    snoozedUntil: snoozeUntil
  };

  await stopOffscreenAudio();
  await chrome.notifications.clear(NOTIFICATION_ID);
  await setRingingStorage(null);
  await chrome.storage.local.set({ snoozed: snoozedState });
  await closeAlarmPopupWindow();

  const key = `${SNOOZE_PREFIX}active`;
  await chrome.alarms.clear(key);
  await chrome.alarms.create(key, { when: snoozeUntil });

  if (snoozeMinutes * 60 * 1000 < 65000) {
    const t = setTimeout(() => {
      shortTimers.delete(key);
      triggerSnoozedAlarm();
    }, snoozeMinutes * 60 * 1000);
    shortTimers.set(key, t);
  }

  await updateBadge();
  return snoozedState;
}

async function triggerSnoozedAlarm() {
  const data = await chrome.storage.local.get(["snoozed"]);
  const snoozed = data.snoozed;
  if (!snoozed) return;
  await chrome.storage.local.remove("snoozed");

  const ringingState = {
    alarmId: snoozed.alarmId,
    label: `${snoozed.label} (Snoozed)`,
    startedAt: Date.now(),
    settings: normalizeSettings(snoozed.settings),
    snoozeCount: snoozed.snoozeCount || 1
  };
  await setRingingStorage(ringingState);
  await updateBadge();
  await startOffscreenAudio(ringingState.settings);
  await showRingingNotification(ringingState);
  await openAlarmPopupWindow();
}

chrome.runtime.onInstalled.addListener(() => {
  ensureInitialized();
});

chrome.runtime.onStartup.addListener(() => {
  ensureInitialized();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm || !alarm.name) return;
  if (alarm.name.startsWith(ALARM_PREFIX)) {
    const id = alarm.name.slice(ALARM_PREFIX.length);
    handleAlarmTrigger(id, false);
  } else if (alarm.name === `${SNOOZE_PREFIX}active`) {
    triggerSnoozedAlarm();
  }
});

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (notificationId !== NOTIFICATION_ID) return;
  if (buttonIndex === 0) {
    snoozeRinging();
  } else if (buttonIndex === 1) {
    dismissRinging();
  }
});

chrome.notifications.onClosed.addListener((notificationId, byUser) => {
  if (notificationId === NOTIFICATION_ID && byUser) {
    dismissRinging();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  (async () => {
    switch (message.type) {
      case "GET_FULL_STATE": {
        const state = await getState();
        const extra = await chrome.storage.local.get(["snoozed"]);
        const ytTabs = await chrome.tabs.query({ url: "*://*.youtube.com/*" });
        sendResponse({
          ok: true,
          ...state,
          snoozed: extra.snoozed || null,
          youtubeTabCount: ytTabs.length
        });
        break;
      }

      case "SAVE_SETTINGS": {
        const nextSettings = normalizeSettings(message.settings);
        const { alarms } = await getState();
        const nativeIdx = alarms.findIndex((a) => a.id === "yt-native-sleep" && a.enabled);
        let alarmsUpdated = false;
        if (nativeIdx !== -1) {
          const nativeAlarm = alarms[nativeIdx];
          nativeAlarm.settings = nextSettings;
          const newOffset = nextSettings.triggerAlarm ? nextSettings.alarmOffsetMinutes : 0;
          nativeAlarm.offsetMinutes = newOffset;
          if (nativeAlarm.mode === "countdown" && nativeAlarm.sleepEndTime && nativeAlarm.sleepEndTime > Date.now()) {
            const sleepMins = nativeAlarm.sleepMinutes || 0;
            nativeAlarm.durationMinutes = sleepMins + newOffset;
            nativeAlarm.targetTime = nativeAlarm.sleepEndTime + newOffset * 60 * 1000;
            nativeAlarm.label = newOffset > 0 ? `YouTube Sleep (+${newOffset}m)` : "YouTube Sleep Timer";
            await syncChromeAlarm(nativeAlarm);
          }
          alarms[nativeIdx] = nativeAlarm;
          alarmsUpdated = true;
        }
        await chrome.storage.local.set(alarmsUpdated ? { settings: nextSettings, alarms } : { settings: nextSettings });
        sendResponse({ ok: true, settings: nextSettings });
        break;
      }

      case "UPSERT_ALARM": {
        const { alarms, settings: globalSettings } = await getState();
        const input = message.alarm || {};
        const now = Date.now();
        const mode = input.mode === "clock" ? "clock" : "countdown";
        const alarmSettings = normalizeSettings(input.settings || globalSettings);
        const enabled = input.enabled !== false;

        let targetTime = null;
        if (enabled) {
          if (mode === "clock") {
            targetTime = computeNextClockOccurrence(input.hour, input.minute, input.repeatDays || [], now);
          } else {
            const mins = Math.max(0.25, Number(input.durationMinutes) || 30);
            targetTime = now + Math.round(mins * 60 * 1000);
          }
        }

        const alarmObj = {
          id: input.id || `alarm-${now}-${Math.random().toString(36).slice(2, 6)}`,
          label: (input.label || (mode === "clock" ? "Alarm" : "Sleep Timer")).trim().slice(0, 48),
          mode,
          enabled,
          durationMinutes: Math.max(0.25, Number(input.durationMinutes) || 30),
          hour: Math.max(0, Math.min(23, Number(input.hour) || 0)),
          minute: Math.max(0, Math.min(59, Number(input.minute) || 0)),
          repeatDays: Array.isArray(input.repeatDays) ? input.repeatDays : [],
          targetTime,
          settings: alarmSettings,
          createdAt: input.createdAt || now
        };

        const idx = alarms.findIndex((a) => a.id === alarmObj.id);
        if (idx !== -1) {
          alarms[idx] = alarmObj;
        } else {
          alarms.unshift(alarmObj);
        }

        await chrome.storage.local.set({ alarms });
        await syncChromeAlarm(alarmObj);
        await updateBadge();
        sendResponse({ ok: true, alarm: alarmObj, alarms });
        break;
      }

      case "TOGGLE_ALARM": {
        const { alarms } = await getState();
        const idx = alarms.findIndex((a) => a.id === message.id);
        if (idx === -1) {
          sendResponse({ ok: false, error: "Alarm not found" });
          break;
        }
        const alarm = alarms[idx];
        alarm.enabled = Boolean(message.enabled);
        if (alarm.enabled) {
          if (alarm.mode === "clock") {
            alarm.targetTime = computeNextClockOccurrence(alarm.hour, alarm.minute, alarm.repeatDays, Date.now());
          } else {
            alarm.targetTime = Date.now() + Math.round((alarm.durationMinutes || 30) * 60 * 1000);
          }
        } else {
          alarm.targetTime = null;
        }
        alarms[idx] = alarm;
        await chrome.storage.local.set({ alarms });
        await syncChromeAlarm(alarm);
        await updateBadge();
        sendResponse({ ok: true, alarm, alarms });
        break;
      }

      case "DELETE_ALARM": {
        const { alarms } = await getState();
        const nextAlarms = alarms.filter((a) => a.id !== message.id);
        clearShortTimer(`${ALARM_PREFIX}${message.id}`);
        await chrome.alarms.clear(`${ALARM_PREFIX}${message.id}`);
        await chrome.storage.local.set({ alarms: nextAlarms });
        await updateBadge();
        sendResponse({ ok: true, alarms: nextAlarms });
        break;
      }

      case "DISMISS_ALARM":
      case "DISMISS_RINGING": {
        await dismissRinging();
        sendResponse({ ok: true });
        break;
      }

      case "SNOOZE_ALARM":
      case "SNOOZE_RINGING": {
        const snoozed = await snoozeRinging();
        sendResponse({ ok: true, snoozed });
        break;
      }

      case "CANCEL_SNOOZE": {
        clearShortTimer(`${SNOOZE_PREFIX}active`);
        await chrome.alarms.clear(`${SNOOZE_PREFIX}active`);
        await chrome.storage.local.remove("snoozed");
        await closeAlarmPopupWindow();
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }

      case "CANCEL_ALL": {
        await dismissRinging();
        clearShortTimer(`${SNOOZE_PREFIX}active`);
        await chrome.alarms.clear(`${SNOOZE_PREFIX}active`);
        await chrome.storage.local.remove("snoozed");
        const { alarms } = await getState();
        const nextAlarms = alarms.map((a) => {
          if (a.id === "yt-native-sleep" || a.mode === "countdown" || a.mode === "end-of-video") {
            clearShortTimer(`${ALARM_PREFIX}${a.id}`);
            chrome.alarms.clear(`${ALARM_PREFIX}${a.id}`);
            return { ...a, enabled: false, targetTime: null };
          }
          return a;
        });
        await chrome.storage.local.set({ alarms: nextAlarms });
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }

      case "START_COMBO": {
        const incoming = message.settings || {};
        const { alarms, settings: globalSettings } = await getState();
        const mergedSettings = normalizeSettings({ ...globalSettings, ...incoming });
        if (incoming.alarmMode === "none") {
          mergedSettings.triggerAlarm = false;
        } else if (incoming.alarmMode) {
          mergedSettings.triggerAlarm = true;
        }
        await chrome.storage.local.set({ settings: mergedSettings });

        const now = Date.now();
        const isEndOfVideo = incoming.sleepMode === "end-of-video";
        let nativeAlarm;

        if (isEndOfVideo) {
          const offset = mergedSettings.triggerAlarm ? mergedSettings.alarmOffsetMinutes : 0;
          nativeAlarm = {
            id: "yt-native-sleep",
            label: offset > 0 ? `YouTube End of Video (+${offset}m)` : "YouTube End of Video",
            mode: "end-of-video",
            enabled: true,
            durationMinutes: offset,
            sleepMinutes: 0,
            offsetMinutes: offset,
            sleepEndTime: null,
            hour: 0,
            minute: 0,
            repeatDays: [],
            targetTime: null,
            settings: mergedSettings,
            createdAt: now
          };
        } else {
          const schedule = computeNativeSleepSchedule(
            incoming.sleepMinutes,
            mergedSettings.alarmOffsetMinutes,
            mergedSettings.triggerAlarm,
            now
          );
          nativeAlarm = {
            id: "yt-native-sleep",
            label:
              schedule.offsetMinutes > 0
                ? `YouTube Sleep (+${schedule.offsetMinutes}m)`
                : "YouTube Sleep Timer",
            mode: "countdown",
            enabled: true,
            durationMinutes: schedule.totalMinutes,
            sleepMinutes: schedule.sleepMinutes,
            offsetMinutes: schedule.offsetMinutes,
            sleepEndTime: schedule.sleepEndTime,
            hour: 0,
            minute: 0,
            repeatDays: [],
            targetTime: schedule.targetTime,
            settings: mergedSettings,
            createdAt: now
          };
        }

        const idx = alarms.findIndex((a) => a.id === "yt-native-sleep");
        if (idx !== -1) {
          alarms[idx] = nativeAlarm;
        } else {
          alarms.unshift(nativeAlarm);
        }
        await chrome.storage.local.set({ alarms });
        await syncChromeAlarm(nativeAlarm);
        await updateBadge();
        sendResponse({ ok: true, alarm: nativeAlarm });
        break;
      }

      case "END_OF_VIDEO_REACHED": {
        const { alarms } = await getState();
        const idx = alarms.findIndex((a) => a.id === "yt-native-sleep");
        if (idx === -1 || !alarms[idx].enabled) {
          sendResponse({ ok: true });
          break;
        }
        const alarm = alarms[idx];
        const offset = alarm.settings?.triggerAlarm
          ? Math.max(0, Number(alarm.offsetMinutes ?? alarm.settings?.alarmOffsetMinutes) || 0)
          : 0;

        if (offset > 0) {
          const now = Date.now();
          alarm.mode = "countdown";
          alarm.durationMinutes = offset;
          alarm.sleepMinutes = 0;
          alarm.offsetMinutes = offset;
          alarm.sleepEndTime = now;
          alarm.targetTime = now + offset * 60 * 1000;
          alarm.label = `Post-Video Alarm (+${offset}m)`;
          alarms[idx] = alarm;
          await chrome.storage.local.set({ alarms });
          await syncChromeAlarm(alarm);
          await updateBadge();
        } else {
          await handleAlarmTrigger("yt-native-sleep", false);
        }
        sendResponse({ ok: true });
        break;
      }

      case "SAVE_PRESETS": {
        const presets = Array.isArray(message.presets) ? message.presets : DEFAULT_PRESETS;
        await chrome.storage.local.set({ presets });
        sendResponse({ ok: true, presets });
        break;
      }

      case "ALARM_AUDIO_ENDED": {
        await closeOffscreenDocument();
        await setRingingStorage(null);
        await closeAlarmPopupWindow();
        await updateBadge();
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse({ ok: false, error: "Unknown message type" });
    }
  })();

  return true;
});
