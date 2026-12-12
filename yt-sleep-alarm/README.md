# eepytube

A minimalist Manifest V3 sleep timer and rotatable alarm clock extension for YouTube.

## Highlights

- **Minimalist `eepytube` UI**: Clean obsidian surfaces, hairline dividers, `Arial Nova Light` typography, and CSS layout variables at the top of `popup.css`.
- **Rotatable Clock & Countdown**: Interactive dual-hand rotatable analog clock with rotary bezel and scroll-wheel fine-tuning, synced with digital time readout and repeat days.
- **Native YouTube Sleep Timer Pairing (`content.js`)**: Automatically pairs YouTube's built-in Sleep timer menu selections (`10 minutes`, `30 minutes`, `1 hour`, `End of video`, `Off`) with your saved extension settings.
- **On-Screen Alarm Popup (`alarm-popup.html`)**: Dedicated centered alarm window with **Snooze** and **Turn Off Alarm** controls.
- **Custom Sound Import & Linked Presets**: 6 built-in chimes plus Windows File Explorer / macOS Finder audio import stored in IndexedDB, and presets tied to sleep timer settings.

## Project Structure

```text
yt-sleep-alarm/
├── manifest.json
├── background.js
├── content.js
├── offscreen.html
├── offscreen.js
├── popup.html
├── popup.css
├── popup.js
├── alarm-popup.html
├── alarm-popup.js
├── add-sound.html
├── add-sound.js
├── shared/
│   ├── constants.js
│   └── sound-db.js
├── ui/
│   ├── store.js
│   ├── header.js
│   ├── alert-banner.js
│   ├── rotatable-clock.js
│   ├── timer-panel.js
│   ├── presets-panel.js
│   ├── sounds-panel.js
│   └── settings-panel.js
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```
