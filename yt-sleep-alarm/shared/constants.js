export const BUILTIN_SOUNDS = [
  {
    id: "classic-beep",
    name: "Classic Digital Beep",
    description: "Crisp 880 Hz rhythmic tri-beep",
    builtin: true
  },
  {
    id: "gentle-chime",
    name: "Gentle Wind Chime",
    description: "Warm harmonic bell arpeggio",
    builtin: true
  },
  {
    id: "marimba-glow",
    name: "Marimba Glow",
    description: "Soft wooden-style melodic tones",
    builtin: true
  },
  {
    id: "morning-bell",
    name: "Morning Bell",
    description: "Bright resonant alarm bell",
    builtin: true
  },
  {
    id: "soft-radar",
    name: "Soft Radar",
    description: "Steady mellow synth pulse",
    builtin: true
  },
  {
    id: "urgent-siren",
    name: "Wake-Up Pulse",
    description: "High-contrast alternating wake tone",
    builtin: true
  }
];

export const DEFAULT_SETTINGS = {
  pauseYouTube: true,
  youtubeScope: "active", // "active" | "all"
  fadeOutYouTubeSeconds: 10,
  triggerAlarm: true,
  soundId: "gentle-chime",
  volume: 0.8,
  loopAlarm: true,
  fadeInAlarm: true,
  snoozeMinutes: 5,
  autoSilenceMinutes: 5,
  alarmOffsetMinutes: 0,
  use24Hour: false
};

export const DEFAULT_PRESETS = [
  {
    id: "preset-quick-nap",
    name: "Quick Nap",
    mode: "countdown",
    durationMinutes: 20,
    hour: 14,
    minute: 0,
    repeatDays: [],
    builtin: true,
    settings: {
      pauseYouTube: true,
      youtubeScope: "active",
      fadeOutYouTubeSeconds: 5,
      triggerAlarm: true,
      soundId: "gentle-chime",
      volume: 0.75,
      loopAlarm: true,
      fadeInAlarm: true,
      snoozeMinutes: 5
    }
  },
  {
    id: "preset-bedtime-sleep",
    name: "Bedtime Sleep",
    mode: "countdown",
    durationMinutes: 45,
    hour: 23,
    minute: 0,
    repeatDays: [],
    builtin: true,
    settings: {
      pauseYouTube: true,
      youtubeScope: "all",
      fadeOutYouTubeSeconds: 15,
      triggerAlarm: false,
      soundId: "gentle-chime",
      volume: 0.5,
      loopAlarm: false,
      fadeInAlarm: true,
      snoozeMinutes: 10
    }
  },
  {
    id: "preset-deep-focus",
    name: "Deep Focus",
    mode: "countdown",
    durationMinutes: 60,
    hour: 10,
    minute: 0,
    repeatDays: [],
    builtin: true,
    settings: {
      pauseYouTube: true,
      youtubeScope: "active",
      fadeOutYouTubeSeconds: 0,
      triggerAlarm: true,
      soundId: "marimba-glow",
      volume: 0.8,
      loopAlarm: false,
      fadeInAlarm: false,
      snoozeMinutes: 5
    }
  },
  {
    id: "preset-morning-wake",
    name: "Morning Wake",
    mode: "clock",
    durationMinutes: 30,
    hour: 7,
    minute: 0,
    repeatDays: [1, 2, 3, 4, 5],
    builtin: true,
    settings: {
      pauseYouTube: true,
      youtubeScope: "all",
      fadeOutYouTubeSeconds: 5,
      triggerAlarm: true,
      soundId: "morning-bell",
      volume: 0.9,
      loopAlarm: true,
      fadeInAlarm: true,
      snoozeMinutes: 10
    }
  }
];

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const DAY_SHORT_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

export function normalizeSettings(partial = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...partial };
  merged.pauseYouTube = Boolean(merged.pauseYouTube);
  merged.youtubeScope = merged.youtubeScope === "all" ? "all" : "active";
  merged.fadeOutYouTubeSeconds = Math.max(0, Math.min(60, Number(merged.fadeOutYouTubeSeconds) || 0));
  merged.triggerAlarm = Boolean(merged.triggerAlarm);
  merged.soundId = typeof merged.soundId === "string" && merged.soundId ? merged.soundId : DEFAULT_SETTINGS.soundId;
  merged.volume = Math.max(0.05, Math.min(1, Number.isFinite(Number(merged.volume)) ? Number(merged.volume) : DEFAULT_SETTINGS.volume));
  merged.loopAlarm = Boolean(merged.loopAlarm);
  merged.fadeInAlarm = Boolean(merged.fadeInAlarm);
  merged.snoozeMinutes = Math.max(1, Math.min(60, Number(merged.snoozeMinutes) || DEFAULT_SETTINGS.snoozeMinutes));
  merged.autoSilenceMinutes = Math.max(0, Math.min(60, Number(merged.autoSilenceMinutes) || 0));
  merged.alarmOffsetMinutes = Math.max(0, Math.min(1440, Math.floor(Number(merged.alarmOffsetMinutes) || 0)));
  merged.use24Hour = Boolean(merged.use24Hour);
  return merged;
}

/**
 * Computes the sleep end timestamp and alarm fire timestamp for a paired
 * YouTube native Sleep timer duration + optional post-sleep alarm offset.
 */
export function computeNativeSleepSchedule(sleepMinutes, offsetMinutes = 0, triggerAlarm = true, nowMs = Date.now()) {
  const sleepMins = Math.max(1, Number(sleepMinutes) || 30);
  const effectiveOffset = triggerAlarm ? Math.max(0, Math.min(1440, Math.floor(Number(offsetMinutes) || 0))) : 0;
  const totalMinutes = sleepMins + effectiveOffset;
  const sleepEndTime = nowMs + Math.round(sleepMins * 60 * 1000);
  const targetTime = nowMs + Math.round(totalMinutes * 60 * 1000);
  return {
    sleepMinutes: sleepMins,
    offsetMinutes: effectiveOffset,
    totalMinutes,
    sleepEndTime,
    targetTime
  };
}

/**
 * Compute the next epoch timestamp (ms) for a clock alarm set to hour:minute.
 * repeatDays is an array of weekday indices (0 = Sun ... 6 = Sat). Empty means one-time.
 */
export function computeNextClockOccurrence(hour, minute, repeatDays = [], nowMs = Date.now()) {
  const h = Math.max(0, Math.min(23, Math.floor(Number(hour) || 0)));
  const m = Math.max(0, Math.min(59, Math.floor(Number(minute) || 0)));
  const validDays = Array.isArray(repeatDays)
    ? [...new Set(repeatDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];

  const now = new Date(nowMs);
  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      h,
      m,
      0,
      0
    );
    if (candidate.getTime() <= nowMs) continue;
    if (validDays.length === 0 || validDays.includes(candidate.getDay())) {
      return candidate.getTime();
    }
  }
  // Fallback (should not happen)
  return nowMs + 24 * 60 * 60 * 1000;
}

export function formatClockTime(hour, minute, use24Hour = false) {
  const h = ((Math.floor(Number(hour) || 0) % 24) + 24) % 24;
  const m = ((Math.floor(Number(minute) || 0) % 60) + 60) % 60;
  const mm = String(m).padStart(2, "0");
  if (use24Hour) {
    return `${String(h).padStart(2, "0")}:${mm}`;
  }
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm} ${period}`;
}

export function formatCountdownClock(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatRelativeDuration(ms) {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (ms < 60000) {
    const sec = Math.max(1, Math.ceil(ms / 1000));
    return `${sec}s`;
  }
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function formatRepeatDays(repeatDays = []) {
  if (!Array.isArray(repeatDays) || repeatDays.length === 0) return "Once";
  const sorted = [...new Set(repeatDays)].sort((a, b) => a - b);
  if (sorted.length === 7) return "Every day";
  if (sorted.join(",") === "1,2,3,4,5") return "Weekdays";
  if (sorted.join(",") === "0,6") return "Weekends";
  return sorted.map((d) => DAY_LABELS[d]).join(", ");
}

export function describePresetSettings(preset) {
  const s = normalizeSettings(preset.settings);
  const parts = [];
  if (preset.mode === "clock") {
    parts.push(formatClockTime(preset.hour, preset.minute, false));
  } else {
    parts.push(`${preset.durationMinutes}m`);
  }
  if (s.pauseYouTube) {
    parts.push(s.fadeOutYouTubeSeconds > 0 ? `Fade YT ${s.fadeOutYouTubeSeconds}s` : "Pause YT");
  }
  if (s.triggerAlarm) {
    const builtin = BUILTIN_SOUNDS.find((b) => b.id === s.soundId);
    parts.push(builtin ? builtin.name : "Custom Sound");
    if (s.alarmOffsetMinutes > 0) {
      parts.push(`+${s.alarmOffsetMinutes}m offset`);
    }
  } else {
    parts.push("Silent Sleep");
  }
  return parts;
}
