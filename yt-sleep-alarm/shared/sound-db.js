import { BUILTIN_SOUNDS } from "./constants.js";

const DB_NAME = "yt-sleep-alarm-db";
const DB_VERSION = 1;
const STORE_NAME = "customSounds";

function openSoundDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listCustomSounds() {
  const db = await openSoundDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result || []).map((item) => ({
        id: item.id,
        name: item.name,
        mimeType: item.mimeType,
        size: item.size,
        createdAt: item.createdAt,
        builtin: false
      }));
      items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getCustomSoundData(id) {
  const db = await openSoundDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function addCustomSound({ name, mimeType, arrayBuffer }) {
  const db = await openSoundDb();
  const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    id,
    name: (name || "Custom Sound").trim().slice(0, 60),
    mimeType: mimeType || "audio/mpeg",
    size: arrayBuffer.byteLength,
    data: arrayBuffer,
    createdAt: Date.now()
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    size: record.size,
    createdAt: record.createdAt,
    builtin: false
  };
}

export async function deleteCustomSound(id) {
  const db = await openSoundDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getAllSounds() {
  let custom = [];
  try {
    custom = await listCustomSounds();
  } catch {
    custom = [];
  }
  return [...BUILTIN_SOUNDS, ...custom];
}

/**
 * Web Audio + HTMLAudio playback engine for both built-in synthesized alarm patterns
 * and custom uploaded audio files.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.loopTimer = null;
    this.stopTimer = null;
    this.activeNodes = [];
    this.htmlAudio = null;
    this.htmlAudioUrl = null;
    this.isPlaying = false;
  }

  _ensureContext() {
    if (!this.ctx || this.ctx.state === "closed") {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  stop() {
    this.isPlaying = false;
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    for (const node of this.activeNodes) {
      try {
        if (typeof node.stop === "function") node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeNodes = [];
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterGain = null;
    }
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause();
        this.htmlAudio.src = "";
      } catch {
        // Ignore
      }
      this.htmlAudio = null;
    }
    if (this.htmlAudioUrl) {
      URL.revokeObjectURL(this.htmlAudioUrl);
      this.htmlAudioUrl = null;
    }
  }

  _playTone(ctx, dest, { freq, startOffset, duration, type = "sine", peak = 0.5, endFreq = null }) {
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.025, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
    this.activeNodes.push(osc, gain);
  }

  _triggerBuiltinCycle(soundId, ctx, dest) {
    switch (soundId) {
      case "classic-beep": {
        [0, 0.35, 0.7].forEach((offset) => {
          this._playTone(ctx, dest, { freq: 880, startOffset: offset, duration: 0.22, type: "sine", peak: 0.65 });
        });
        return 1800;
      }
      case "gentle-chime": {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          this._playTone(ctx, dest, { freq, startOffset: idx * 0.22, duration: 0.85, type: "triangle", peak: 0.5 });
        });
        return 2200;
      }
      case "marimba-glow": {
        const notes = [440, 554.37, 659.25, 880, 659.25];
        notes.forEach((freq, idx) => {
          this._playTone(ctx, dest, { freq, startOffset: idx * 0.19, duration: 0.36, type: "sine", peak: 0.6 });
        });
        return 2000;
      }
      case "morning-bell": {
        [0, 0.22, 0.44, 0.9, 1.12].forEach((offset) => {
          this._playTone(ctx, dest, { freq: 1174.66, startOffset: offset, duration: 0.18, type: "triangle", peak: 0.55 });
          this._playTone(ctx, dest, { freq: 1760, startOffset: offset, duration: 0.14, type: "sine", peak: 0.28 });
        });
        return 2000;
      }
      case "soft-radar": {
        this._playTone(ctx, dest, { freq: 587.33, startOffset: 0, duration: 0.55, type: "sine", peak: 0.55 });
        this._playTone(ctx, dest, { freq: 587.33, startOffset: 0.75, duration: 0.55, type: "sine", peak: 0.45 });
        return 2100;
      }
      case "urgent-siren": {
        [0, 0.3, 0.6, 0.9].forEach((offset, i) => {
          const freq = i % 2 === 0 ? 960 : 720;
          this._playTone(ctx, dest, { freq, startOffset: offset, duration: 0.26, type: "sawtooth", peak: 0.32 });
        });
        return 1400;
      }
      default: {
        this._playTone(ctx, dest, { freq: 880, startOffset: 0, duration: 0.35, type: "sine", peak: 0.6 });
        return 1500;
      }
    }
  }

  async play({ soundId = "gentle-chime", volume = 0.8, loop = false, fadeIn = false, maxDurationMs = null, onEnded = null } = {}) {
    this.stop();
    this.isPlaying = true;
    const targetVol = Math.max(0.05, Math.min(1, Number(volume) || 0.8));

    const isBuiltin = BUILTIN_SOUNDS.some((s) => s.id === soundId);

    if (!isBuiltin) {
      const custom = await getCustomSoundData(soundId).catch(() => null);
      if (custom && custom.data) {
        await this._playCustomBuffer(custom, { volume: targetVol, loop, fadeIn, maxDurationMs, onEnded });
        return;
      }
      // Fallback to default builtin if custom sound was removed
      soundId = "gentle-chime";
    }

    const ctx = this._ensureContext();
    const master = ctx.createGain();
    this.masterGain = master;
    master.connect(ctx.destination);

    if (fadeIn) {
      master.gain.setValueAtTime(0.02, ctx.currentTime);
      master.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + 8.0);
    } else {
      master.gain.setValueAtTime(targetVol, ctx.currentTime);
    }

    const cycleMs = this._triggerBuiltinCycle(soundId, ctx, master);

    if (loop) {
      this.loopTimer = setInterval(() => {
        if (!this.isPlaying) return;
        this._triggerBuiltinCycle(soundId, ctx, master);
      }, cycleMs);
    } else {
      this.stopTimer = setTimeout(() => {
        this.stop();
        if (onEnded) onEnded();
      }, cycleMs + 100);
    }

    if (maxDurationMs && maxDurationMs > 0) {
      setTimeout(() => {
        if (this.isPlaying) {
          this.stop();
          if (onEnded) onEnded();
        }
      }, maxDurationMs);
    }
  }

  async _playCustomBuffer(custom, { volume, loop, fadeIn, maxDurationMs, onEnded }) {
    try {
      const ctx = this._ensureContext();
      const bufferCopy = custom.data.slice(0);
      const audioBuffer = await ctx.decodeAudioData(bufferCopy);
      if (!this.isPlaying) return;

      const master = ctx.createGain();
      this.masterGain = master;
      master.connect(ctx.destination);

      if (fadeIn) {
        master.gain.setValueAtTime(0.02, ctx.currentTime);
        master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 8.0);
      } else {
        master.gain.setValueAtTime(volume, ctx.currentTime);
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = Boolean(loop);
      source.connect(master);
      source.onended = () => {
        if (!loop && this.isPlaying) {
          this.stop();
          if (onEnded) onEnded();
        }
      };
      source.start(0);
      this.activeNodes.push(source);

      if (maxDurationMs && maxDurationMs > 0) {
        this.stopTimer = setTimeout(() => {
          this.stop();
          if (onEnded) onEnded();
        }, maxDurationMs);
      }
    } catch {
      // Fallback to HTMLAudioElement if decodeAudioData cannot decode this container
      if (!this.isPlaying) return;
      const blob = new Blob([custom.data], { type: custom.mimeType || "audio/mpeg" });
      this.htmlAudioUrl = URL.createObjectURL(blob);
      const audio = new Audio(this.htmlAudioUrl);
      audio.loop = Boolean(loop);
      audio.volume = fadeIn ? 0.1 : volume;
      this.htmlAudio = audio;
      audio.onended = () => {
        if (!loop && this.isPlaying) {
          this.stop();
          if (onEnded) onEnded();
        }
      };
      await audio.play().catch(() => {});
      if (fadeIn) {
        let step = 0;
        const fadeTimer = setInterval(() => {
          if (!this.isPlaying || !this.htmlAudio) {
            clearInterval(fadeTimer);
            return;
          }
          step += 1;
          this.htmlAudio.volume = Math.min(volume, 0.1 + ((volume - 0.1) * step) / 16);
          if (step >= 16) clearInterval(fadeTimer);
        }, 500);
      }
      if (maxDurationMs && maxDurationMs > 0) {
        this.stopTimer = setTimeout(() => {
          this.stop();
          if (onEnded) onEnded();
        }, maxDurationMs);
      }
    }
  }
}
