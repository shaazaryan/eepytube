import { SoundEngine } from "./shared/sound-db.js";

const engine = new SoundEngine();

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;

  if (message.type === "OFFSCREEN_PLAY_ALARM") {
    const settings = message.settings || {};
    const autoSilenceMs =
      settings.loopAlarm && settings.autoSilenceMinutes > 0
        ? settings.autoSilenceMinutes * 60 * 1000
        : null;
    engine
      .play({
        soundId: settings.soundId || "gentle-chime",
        volume: settings.volume ?? 0.8,
        loop: Boolean(settings.loopAlarm),
        fadeIn: Boolean(settings.fadeInAlarm),
        maxDurationMs: autoSilenceMs,
        onEnded: () => {
          chrome.runtime.sendMessage({ type: "ALARM_AUDIO_ENDED" }).catch(() => {});
        }
      })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === "OFFSCREEN_STOP_ALARM") {
    engine.stop();
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
