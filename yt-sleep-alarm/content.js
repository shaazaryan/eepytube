(() => {
  if (window.__ytNativeSleepTimerBridgeInstalled) return;
  window.__ytNativeSleepTimerBridgeInstalled = true;

  let lastNativeTriggerKey = "";
  let lastNativeTriggerAt = 0;
  let watchEndOfVideo = false;
  let boundVideo = null;

  function onVideoEnded() {
    if (!watchEndOfVideo) return;
    watchEndOfVideo = false;
    chrome.runtime.sendMessage({ type: "END_OF_VIDEO_REACHED" }, () => {
      void chrome.runtime.lastError;
    });
  }

  function attachVideoEndListener() {
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    if (!video || video === boundVideo) return;
    if (boundVideo) {
      boundVideo.removeEventListener("ended", onVideoEnded);
    }
    boundVideo = video;
    boundVideo.addEventListener("ended", onVideoEnded);
  }

  function parseNativeSleepChoice(rawText) {
    const text = String(rawText || "").trim().toLowerCase();
    if (!text) return null;

    if (text === "off" || text.includes("turn off") || text.includes("cancel")) {
      return { kind: "off" };
    }

    if (text.includes("end of video") || text.includes("end of current video")) {
      return { kind: "end-of-video", minutes: 0 };
    }

    const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/);
    if (hourMatch) {
      const mins = Math.round(parseFloat(hourMatch[1]) * 60);
      if (mins > 0) return { kind: "timer", minutes: mins };
    }

    const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
    if (minMatch) {
      const mins = Math.round(parseFloat(minMatch[1]));
      if (mins > 0) return { kind: "timer", minutes: mins };
    }

    return null;
  }

  function findMenuItemCandidate(target) {
    if (!(target instanceof Element)) return null;
    const item = target.closest(
      '[role="menuitemradio"], [role="menuitem"], ytd-menu-service-item-renderer, .ytp-menuitem'
    );
    if (!item) return null;

    if (!item.closest(".ytp-popup, .ytp-settings-menu, tp-yt-iron-dropdown, ytd-popup-container")) {
      return null;
    }

    const labelText = (item.textContent || "").replace(/\s+/g, " ").trim();
    if (/^sleep timer\b/i.test(labelText) && !/\d|off|end of/i.test(labelText)) {
      return null;
    }

    return { item, labelText };
  }

  document.addEventListener(
    "click",
    (event) => {
      const found = findMenuItemCandidate(event.target);
      if (!found) return;

      const parsed = parseNativeSleepChoice(found.labelText);
      if (!parsed) return;

      const triggerKey = `${parsed.kind}:${parsed.minutes || 0}`;
      const now = Date.now();
      if (triggerKey === lastNativeTriggerKey && now - lastNativeTriggerAt < 800) {
        return;
      }
      lastNativeTriggerKey = triggerKey;
      lastNativeTriggerAt = now;

      chrome.storage.local.get(["settings"], (data) => {
        if (chrome.runtime.lastError) return;
        const saved = data.settings || {};

        if (parsed.kind === "off") {
          watchEndOfVideo = false;
          chrome.runtime.sendMessage({ type: "CANCEL_ALL" }, () => {
            void chrome.runtime.lastError;
          });
          return;
        }

        watchEndOfVideo = parsed.kind === "end-of-video";
        if (watchEndOfVideo) {
          attachVideoEndListener();
        }

        const nextSettings = {
          ...saved,
          sleepMode: parsed.kind === "end-of-video" ? "end-of-video" : "timer",
          sleepMinutes: parsed.kind === "timer" ? parsed.minutes : saved.sleepMinutes || 30,
          alarmMode:
            saved.alarmMode && saved.alarmMode !== "none" ? saved.alarmMode : "with-sleep"
        };

        chrome.runtime.sendMessage({ type: "START_COMBO", settings: nextSettings }, () => {
          void chrome.runtime.lastError;
        });
      });
    },
    true
  );
})();
