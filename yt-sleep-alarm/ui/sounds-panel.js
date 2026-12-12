import { SoundEngine, addCustomSound, deleteCustomSound } from "../shared/sound-db.js";
import { escapeHtml, persistSettings, refreshSounds, showToast, uiState } from "./store.js";

export const previewEngine = new SoundEngine();

export function initSoundsPanel() {
  const addSoundBtn = document.getElementById("addSoundBtn");
  const soundFileInput = document.getElementById("soundFileInput");
  const customNameRow = document.getElementById("customNameRow");
  const customSoundNameInput = document.getElementById("customSoundNameInput");
  const confirmAddSoundBtn = document.getElementById("confirmAddSoundBtn");
  const cancelAddSoundBtn = document.getElementById("cancelAddSoundBtn");
  const soundsList = document.getElementById("soundsList");

  const volumeSlider = document.getElementById("volumeSlider");
  const volumeValueLabel = document.getElementById("volumeValueLabel");
  const loopAlarmToggle = document.getElementById("loopAlarmToggle");
  const fadeInAlarmToggle = document.getElementById("fadeInAlarmToggle");

  let pendingAudioFile = null;

  function render() {
    const selectedId = uiState.settings.soundId;
    soundsList.innerHTML = uiState.sounds
      .map((sound) => {
        const isSelected = sound.id === selectedId;
        const isPreviewing = uiState.previewingSoundId === sound.id;
        const meta = sound.builtin
          ? sound.description
          : `Custom · ${Math.max(1, Math.round((sound.size || 0) / 1024))} KB`;

        return `
          <div class="list-row sound-row ${isSelected ? "is-selected" : ""}" data-action="select-sound" data-id="${sound.id}">
            <div class="sound-left">
              <span class="radio-dot"></span>
              <div class="sound-text">
                <div class="sound-name">${escapeHtml(sound.name)}</div>
                <div class="sound-meta">${escapeHtml(meta)}</div>
              </div>
            </div>
            <div class="sound-actions">
              <button type="button" class="pill-btn" data-action="preview-sound" data-id="${sound.id}">
                ${isPreviewing ? "Stop" : "Play"}
              </button>
              ${
                sound.builtin
                  ? ""
                  : `<button type="button" class="subtle-action danger" data-action="delete-sound" data-id="${sound.id}" title="Delete">✕</button>`
              }
            </div>
          </div>
        `;
      })
      .join("");

    const volPct = Math.round(uiState.settings.volume * 100);
    volumeSlider.value = String(volPct);
    volumeValueLabel.textContent = `${volPct}%`;
    loopAlarmToggle.checked = uiState.settings.loopAlarm;
    fadeInAlarmToggle.checked = uiState.settings.fadeInAlarm;
  }

  function stageAudioFile(file) {
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(file.name)) {
      showToast("Choose an audio file");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("File must be under 15 MB");
      return;
    }
    pendingAudioFile = file;
    customSoundNameInput.value = file.name.replace(/\.[^/.]+$/, "");
    customNameRow.classList.remove("hidden");
    customSoundNameInput.focus();
  }

  async function commitCustomSound() {
    if (!pendingAudioFile) return;
    const name = customSoundNameInput.value.trim() || pendingAudioFile.name.replace(/\.[^/.]+$/, "");
    const arrayBuffer = await pendingAudioFile.arrayBuffer();
    const saved = await addCustomSound({
      name,
      mimeType: pendingAudioFile.type || "audio/mpeg",
      arrayBuffer
    });
    pendingAudioFile = null;
    customNameRow.classList.add("hidden");
    soundFileInput.value = "";
    await refreshSounds();
    await persistSettings({ soundId: saved.id });
    showToast(`Added "${saved.name}"`);
  }

  function openSystemFileExplorer() {
    if (uiState.isEphemeralPopup && chrome.windows?.create) {
      chrome.windows.create({
        url: chrome.runtime.getURL("add-sound.html"),
        type: "popup",
        width: 380,
        height: 300
      });
      return;
    }
    soundFileInput.value = "";
    soundFileInput.click();
  }

  addSoundBtn.addEventListener("click", openSystemFileExplorer);

  // Quiet drag-and-drop directly onto the sounds list
  soundsList.addEventListener("dragover", (e) => {
    e.preventDefault();
    soundsList.classList.add("dragover");
  });
  soundsList.addEventListener("dragleave", () => {
    soundsList.classList.remove("dragover");
  });
  soundsList.addEventListener("drop", (e) => {
    e.preventDefault();
    soundsList.classList.remove("dragover");
    stageAudioFile(e.dataTransfer?.files?.[0]);
  });

  soundFileInput.addEventListener("change", () => {
    stageAudioFile(soundFileInput.files?.[0]);
  });

  confirmAddSoundBtn.addEventListener("click", commitCustomSound);
  cancelAddSoundBtn.addEventListener("click", () => {
    pendingAudioFile = null;
    customNameRow.classList.add("hidden");
    soundFileInput.value = "";
  });

  soundsList.addEventListener("click", async (e) => {
    const previewBtn = e.target.closest("[data-action='preview-sound']");
    if (previewBtn) {
      e.stopPropagation();
      const id = previewBtn.dataset.id;
      if (uiState.previewingSoundId === id) {
        previewEngine.stop();
        uiState.previewingSoundId = null;
        render();
      } else {
        uiState.previewingSoundId = id;
        render();
        await previewEngine.play({
          soundId: id,
          volume: uiState.settings.volume,
          loop: false,
          fadeIn: false,
          maxDurationMs: 5000,
          onEnded: () => {
            uiState.previewingSoundId = null;
            render();
          }
        });
      }
      return;
    }

    const delBtn = e.target.closest("[data-action='delete-sound']");
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.id;
      if (uiState.previewingSoundId === id) {
        previewEngine.stop();
        uiState.previewingSoundId = null;
      }
      await deleteCustomSound(id);
      if (uiState.settings.soundId === id) {
        await persistSettings({ soundId: "gentle-chime" });
      }
      await refreshSounds();
      showToast("Removed");
      return;
    }

    const row = e.target.closest("[data-action='select-sound']");
    if (row) {
      await persistSettings({ soundId: row.dataset.id });
      render();
    }
  });

  volumeSlider.addEventListener("input", () => {
    const vol = Number(volumeSlider.value) / 100;
    uiState.settings.volume = vol;
    volumeValueLabel.textContent = `${volumeSlider.value}%`;
  });
  volumeSlider.addEventListener("change", () => {
    persistSettings({ volume: Number(volumeSlider.value) / 100 });
  });

  loopAlarmToggle.addEventListener("change", () => {
    persistSettings({ loopAlarm: loopAlarmToggle.checked });
  });
  fadeInAlarmToggle.addEventListener("change", () => {
    persistSettings({ fadeInAlarm: fadeInAlarmToggle.checked });
  });

  return { render };
}
