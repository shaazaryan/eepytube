import { DEFAULT_PRESETS, describePresetSettings, normalizeSettings } from "../shared/constants.js";
import { escapeHtml, notify, persistSettings, sendBg, showToast, uiState } from "./store.js";

export function initPresetsPanel({ onOpenTab, onStartPreset }) {
  const newPresetName = document.getElementById("newPresetName");
  const saveCurrentPresetBtn = document.getElementById("saveCurrentPresetBtn");
  const presetsList = document.getElementById("presetsList");
  const restorePresetsBtn = document.getElementById("restorePresetsBtn");

  function render() {
    const hasMissingBuiltin = DEFAULT_PRESETS.some(
      (def) => !uiState.presets.some((p) => p.id === def.id)
    );
    restorePresetsBtn.parentElement.classList.toggle("hidden", !hasMissingBuiltin);

    presetsList.innerHTML = uiState.presets
      .map((preset) => {
        const summary = describePresetSettings(preset).join(" · ");
        const deleteBtn = preset.builtin
          ? ""
          : `<button type="button" class="subtle-action danger" data-action="delete-preset" data-id="${preset.id}" title="Delete preset">✕</button>`;

        return `
          <div class="list-row preset-row">
            <div class="preset-info">
              <div class="preset-name">${escapeHtml(preset.name)}</div>
              <div class="preset-summary">${escapeHtml(summary)}</div>
            </div>
            <div class="preset-actions">
              ${deleteBtn}
              <button type="button" class="pill-btn" data-action="apply-preset" data-id="${preset.id}">Load</button>
              <button type="button" class="pill-btn pill-btn--accent" data-action="start-preset" data-id="${preset.id}">Start</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function applyPreset(preset, startImmediately = false) {
    const tiedSettings = normalizeSettings({ ...uiState.settings, ...preset.settings });
    await persistSettings(tiedSettings);

    uiState.editor.editingAlarmId = null;
    uiState.editor.mode = preset.mode === "clock" ? "clock" : "countdown";
    if (uiState.editor.mode === "countdown") {
      const total = Math.max(1, Number(preset.durationMinutes) || 30);
      uiState.editor.cdHours = Math.floor(total / 60);
      uiState.editor.cdMinutes = total % 60;
    } else {
      uiState.editor.hour = preset.hour ?? 7;
      uiState.editor.minute = preset.minute ?? 0;
      uiState.editor.repeatDays = Array.isArray(preset.repeatDays) ? [...preset.repeatDays] : [];
    }
    uiState.editor.label = preset.name;
    notify("editor");
    onOpenTab("timer");

    if (startImmediately) {
      await onStartPreset();
    } else {
      showToast(`Loaded "${preset.name}"`);
    }
  }

  saveCurrentPresetBtn.addEventListener("click", async () => {
    const name = newPresetName.value.trim();
    if (!name) {
      showToast("Name your preset");
      return;
    }
    const ed = uiState.editor;
    const newPreset = {
      id: `preset-${Date.now()}`,
      name,
      mode: ed.mode,
      durationMinutes: Math.max(1, ed.cdHours * 60 + ed.cdMinutes),
      hour: ed.hour,
      minute: ed.minute,
      repeatDays: [...ed.repeatDays],
      builtin: false,
      settings: { ...uiState.settings }
    };
    uiState.presets = [newPreset, ...uiState.presets];
    await sendBg({ type: "SAVE_PRESETS", presets: uiState.presets });
    newPresetName.value = "";
    render();
    showToast(`Saved "${name}"`);
  });

  presetsList.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const preset = uiState.presets.find((p) => p.id === btn.dataset.id);
    if (!preset) return;

    if (btn.dataset.action === "apply-preset") {
      await applyPreset(preset, false);
    } else if (btn.dataset.action === "start-preset") {
      await applyPreset(preset, true);
    } else if (btn.dataset.action === "delete-preset") {
      uiState.presets = uiState.presets.filter((p) => p.id !== preset.id);
      await sendBg({ type: "SAVE_PRESETS", presets: uiState.presets });
      render();
      showToast("Deleted");
    }
  });

  restorePresetsBtn.addEventListener("click", async () => {
    uiState.presets = [...DEFAULT_PRESETS];
    await sendBg({ type: "SAVE_PRESETS", presets: uiState.presets });
    render();
    showToast("Defaults restored");
  });

  return { render };
}
