# Pixel Cat Companion

A cute, always-on-top pixel-art desktop pet that lives on your screen. Inspired by [comnyang.com](https://comnyang.com), built with Electron and pure Canvas rendering.

## Features

🐱 **Always-On-Top Transparent Window** — The cat floats above all other apps and you can click through to interact with anything underneath.

👀 **Mouse Tracking** — The cat's eyes follow your cursor in real-time.

⌨️ **Keyboard Reaction** — The cat kneads its paws when you type, and overheats if you type too fast.

🎮 **Interactive Mochi Drag** — Click and drag the cat to stretch and deform it like mochi.

🐾 **Desktop Icon Walking** — The cat reads your macOS desktop and walks to each icon, sniffing at files and folders.

🔊 **Synthetic Meows** — Every meow is generated in real-time with Web Audio API—no audio files needed.

🍅 **Pomodoro Timer** — Built-in work/break timer with floating display.

💪 **Stretch Reminders** — Configurable reminders to take breaks and stretch.

✨ **Customization** — Pick the cat's fur color, pattern, eye color, and personality.

🎨 **10-Step Onboarding** — Personalized setup wizard on first launch.

## Quick Start

### Prerequisites

- Node.js 16+
- macOS 10+ (Windows support in progress)
- ~180MB disk space for Electron

### Installation

```bash
git clone https://github.com/yourusername/pixel-cat-companion.git
cd pixel-cat-companion
npm install
```

### Running

```bash
npm start
```

The cat will appear in the bottom-right corner of your screen.

### Building a Distributable

```bash
# macOS .dmg installer
npm run build:mac

# Windows installer
npm run build:win
```

Output goes to `dist/`.

## How It Works

### Architecture

- **main.js** — Electron main process, global mouse polling, AppleScript execution
- **preload.js** — Secure IPC bridge via contextBridge
- **renderer/cat.js** — Core cat logic, state machine, animations, meow synthesis
- **renderer/settings.html/js** — Customization panel
- **renderer/onboarding.html/js** — 10-step setup wizard

### Pixel Art Rendering

The cat is drawn entirely with Canvas `fillRect()` calls on a custom pixel grid. The key variable is **P** (canvas pixels per pixel-art unit):

```javascript
const P = 3;  // Each "pixel" is 3×3 canvas pixels
```

Change P and the entire cat scales uniformly.

The white border effect uses a two-pass render:
1. **Border pass**: All spans expanded 1px and drawn in white
2. **Color pass**: Actual colors drawn on top

This creates clean, crisp outlines without complex path logic.

### State Machine

The cat has 12 states:
- `IDLE` — Resting, breathing gently
- `WALK` — Pacing around
- `WALK_TO` — Walking toward a desktop icon
- `KNEAD` — Paws alternating (triggered by typing)
- `OVERHEAT` — Red tint + steam (triggered by fast typing)
- `HAPPY` — Big smile, ears up
- `HUNT` — Ears flat, eyes dilated (triggered by fast cursor movement)
- `STRETCH` — Yoga pose, stretch reminder
- `SLEEP` — Z's floating, eyes closed
- `THINK` — Paw on chin
- `DRAG` — Being dragged/deformed
- `PAPER` — Playing with a paper/file

Each state has entry/exit logic and a duration timer.

### Global Input Polling

Mouse position is sampled every 50ms via `screen.getCursorScreenPoint()`. Speed is calculated and sent to the renderer via IPC. Keyboard events use `uiohook-napi` for global detection (requires macOS Accessibility permission).

### Sound Synthesis

Meows are generated with Web Audio API:
- **Sawtooth oscillator** for the raspy base
- **Frequency envelope** (620 → 950 → 550 Hz for normal meow)
- **Bandpass filter** at 900Hz to shape the formant
- **Second harmonic** for richness

No audio files—everything is procedural.

### Desktop Icon Walking

On macOS, the app executes AppleScript to query Finder for desktop icon positions:

```applescript
tell application "Finder"
  set itemList to every item of desktop
  repeat with f in itemList
    set position of f
  end repeat
end tell
```

The cat then walks from icon to icon, sniffing for 2 seconds at each one.

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Cmd+Q` | Quit the app |
| Double-click cat | Open quick color picker |
| Right-click cat | Context menu (Wander, Settings, Quit) |

## Settings

Launch the settings panel via the tray icon or right-click menu. Customize:

- Owner and cat names
- Fur color, pattern, eye color
- Body type (slim/normal/fluffy)
- Pomodoro durations
- Stretch reminder interval
- Sound on/off
- Input sensitivity

Settings are saved to `~/.config/Electron/Pixel\ Cat\ Companion/config.json` (electron-store).

## macOS Permissions

The app requests these permissions:
- **Accessibility** (for global keyboard hooks via uiohook-napi) — Required for keyboard reactions. Grant via System Settings → Privacy & Security → Accessibility.
- **Microphone** (optional, for future sound input features)

## Troubleshooting

### App won't start
- Ensure Electron binary downloaded correctly: `ls node_modules/electron/dist/`
- If missing, manually unzip from `~/Library/Caches/electron/` to `node_modules/electron/dist/` and ensure `path.txt` exists with no trailing newline.

### Cat doesn't react to typing
- macOS requires Accessibility permission. Open System Settings → Privacy & Security → Accessibility and allow "Electron".

### Desktop icon walking not working
- Ensure Finder is running and has permission to access the desktop (unusual, but check System Settings).

### App doesn't appear
- Check if it's hidden. Click the tray icon and select "Show/Hide Cat".

## Performance

- ~120MB RAM when running (mostly Chromium)
- ~1-2% CPU during idle animation
- Scales to ~5-10% during active interactions (walking, dragging, typing)
- Consider Tauri for smaller bundle (~10MB) and lower resource usage

## Future Ideas

- 🪟 Windows support (PowerShell for desktop icon walking)
- 📱 Mobile version (React Native)
- 🎵 Sound input reactions (react to nearby sounds)
- 🌐 Multiplayer (two cats on the same desktop)
- 📊 Activity stats (hours worked, keys typed, mouse distance)
- 🎭 More personalities and animations
- 🧩 Plugin system for custom states and behaviors

## License

MIT

## Credits

Inspired by [comnyang.com](https://comnyang.com). Built with Electron, Canvas, and lots of pixel art.

Meow synth algorithm based on formant analysis of real cat vocalizations.

---

Made with 💙 and ~2000 lines of vanilla JavaScript.
