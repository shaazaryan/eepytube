import { DEFAULT_SETTINGS, normalizeSettings } from "./shared/constants.js";
import { SoundEngine, addCustomSound } from "./shared/sound-db.js";

const engine = new SoundEngine();

document.addEventListener("DOMContentLoaded", () => {
  const dropCard = document.getElementById("dropCard");
  const browseBtn = document.getElementById("browseBtn");
  const fileInput = document.getElementById("fileInput");
  const chosenFileLabel = document.getElementById("chosenFileLabel");
  const saveGroup = document.getElementById("saveGroup");
  const soundNameInput = document.getElementById("soundNameInput");
  const previewBtn = document.getElementById("previewBtn");
  const saveSoundBtn = document.getElementById("saveSoundBtn");
  const errorMsg = document.getElementById("errorMsg");

  let selectedFile = null;
  let previewUrl = null;
  let previewAudio = null;

  function showError(msg) {
    errorMsg.textContent = msg;
    errorMsg.classList.remove("hidden");
  }

  function clearPreview() {
    engine.stop();
    if (previewAudio) {
      previewAudio.pause();
      previewAudio = null;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
    previewBtn.textContent = "Preview";
  }

  function stageFile(file) {
    errorMsg.classList.add("hidden");
    clearPreview();
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(file.name)) {
      showError("Unsupported file type. Please choose an audio file.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showError("File is too large (max 15 MB).");
      return;
    }
    selectedFile = file;
    chosenFileLabel.textContent = `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
    soundNameInput.value = file.name.replace(/\.[^/.]+$/, "");
    saveGroup.classList.remove("hidden");
    soundNameInput.focus();
  }

  browseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    fileInput.value = "";
    fileInput.click();
  });

  dropCard.addEventListener("click", () => {
    fileInput.value = "";
    fileInput.click();
  });

  dropCard.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropCard.classList.add("dragover");
  });
  dropCard.addEventListener("dragleave", () => {
    dropCard.classList.remove("dragover");
  });
  dropCard.addEventListener("drop", (e) => {
    e.preventDefault();
    dropCard.classList.remove("dragover");
    stageFile(e.dataTransfer?.files?.[0]);
  });

  fileInput.addEventListener("change", () => {
    stageFile(fileInput.files?.[0]);
  });

  previewBtn.addEventListener("click", () => {
    if (!selectedFile) return;
    if (previewAudio && !previewAudio.paused) {
      clearPreview();
      return;
    }
    clearPreview();
    previewUrl = URL.createObjectURL(selectedFile);
    previewAudio = new Audio(previewUrl);
    previewAudio.volume = 0.8;
    previewAudio.onended = clearPreview;
    previewAudio.play().catch(() => showError("Unable to preview this audio format."));
    previewBtn.textContent = "Stop";
  });

  saveSoundBtn.addEventListener("click", async () => {
    if (!selectedFile) return;
    clearPreview();
    saveSoundBtn.disabled = true;
    saveSoundBtn.textContent = "Saving…";
    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const name = soundNameInput.value.trim() || selectedFile.name.replace(/\.[^/.]+$/, "");
      const saved = await addCustomSound({
        name,
        mimeType: selectedFile.type || "audio/mpeg",
        arrayBuffer
      });

      const data = await chrome.storage.local.get(["settings"]);
      const nextSettings = normalizeSettings({
        ...(data.settings || DEFAULT_SETTINGS),
        soundId: saved.id
      });
      await chrome.storage.local.set({ settings: nextSettings });
      window.close();
    } catch (err) {
      showError(`Failed to save sound: ${err?.message || err}`);
      saveSoundBtn.disabled = false;
      saveSoundBtn.textContent = "Save & Use";
    }
  });
});
