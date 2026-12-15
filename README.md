<div align="center">

<img src="build/icon.png" alt="" width="96">

# Bubblecast

**Record your screen, your voice and a round camera bubble. Free, no time limit, no account.**

A small open-source alternative to Loom that saves videos straight to your computer.

[![CI](https://github.com/Heigen007/bubblecast/actions/workflows/ci.yml/badge.svg)](https://github.com/Heigen007/bubblecast/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)
![macOS](https://img.shields.io/badge/macOS-beta-999)
![Linux](https://img.shields.io/badge/Linux-beta-999)

<br>

<a href="docs/bubblecast-demo.mp4"><img src="docs/demo.gif" alt="Bubblecast: the camera bubble is dragged into place, Alt+Shift+R starts the recording, the toolbar shows a timer" width="720"></a>

**[▶ Watch the 34-second demo](docs/bubblecast-demo.mp4)**

</div>

## Download

Get the latest version on the **[Releases page](https://github.com/Heigen007/bubblecast/releases/latest)**:

| System | File |
|---|---|
| Windows 10 / 11 | `Bubblecast-Setup-x.y.z.exe` (installs in one click) or `Bubblecast-Portable-x.y.z.exe` (runs without installing) |
| macOS (Apple Silicon and Intel) | `Bubblecast-x.y.z-mac-*.dmg` |
| Linux | `Bubblecast-x.y.z-linux-x86_64.AppImage` |

The apps are not code-signed yet, so the system warns on first launch:

- **Windows:** "Windows protected your PC" → **More info** → **Run anyway**.
- **macOS:** right-click the app → **Open**, or run `xattr -cr /Applications/Bubblecast.app` if it says the app is damaged.

**No install at all?** Open the browser version: **[heigen007.github.io/bubblecast](https://heigen007.github.io/bubblecast/)** (Chrome or Edge). It records the whole screen too, with the bubble drawn into the video.

## How to use

1. Open Bubblecast. The camera bubble appears in the corner of the screen.
2. Drag the bubble wherever you like. Hover it to pick the size **S / M / L** or hide it.
3. Choose the microphone, turn computer sound on or off.
4. Press **Start recording** or **Alt+Shift+R**. After a 3-2-1 countdown everything on the screen is recorded.
5. Press **Stop** on the toolbar or **Alt+Shift+R** again. The video is saved as MP4 in `Videos/Bubblecast`, and you can open it or show it in the folder.

| Hotkey | Action |
|---|---|
| `Alt+Shift+R` | start / stop |
| `Alt+Shift+P` | pause / resume |
| `Alt+Shift+B` | show / hide the bubble |
| `Alt+Shift+N` | Show / hide your notes |

The hotkeys work from any app.

## What it does

- **Whole screen**, any window, any app. With several monitors you choose which one.
- **Camera bubble** in a real always-on-top window: you see yourself while you work, and the recording shows exactly what you see.
- **Microphone and computer sound** mixed into one track (computer sound on Windows).
- **The control panel and the recording toolbar are not in the video** (Windows; on macOS they may show).
- **MP4 (H.264 + AAC)** that plays everywhere, written to disk second by second, so an hour-long recording does not fill your memory.
- **No limits, no account, no upload.** Nothing leaves your computer.
- English and Russian interface.

## Notes that stay out of the video

Pick a text or Markdown file under **Notes for you** and Bubblecast shows it in a small always-on-top window. You read your script while recording, the viewers never see it: the window is excluded from screen capture (Windows 10 2004+ and macOS). `A+` / `A−` change the font, **Reload** re-reads the file after you edit it.

## Build it yourself

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/Heigen007/bubblecast.git
cd bubblecast
npm install
npm start            # run the app
npm run dist:win     # build the Windows installer into dist/
npm run dist         # build for the system you are on
```

Push a tag like `v1.0.1` and GitHub Actions builds Windows, macOS and Linux versions and attaches them to a release (`.github/workflows/release.yml`).

### How it works

| Piece | File |
|---|---|
| Windows, hotkeys, screen source, saving to disk | `src/main.js` |
| Control panel and the recorder (`MediaRecorder`) | `src/ui/panel.html`, `src/ui/panel.js` |
| Camera bubble (round transparent window, drag, size) | `src/ui/bubble.html`, `src/ui/bubble.js` |
| Recording toolbar | `src/ui/toolbar.html`, `src/ui/toolbar.js` |
| Interface texts | `src/ui/i18n.js` |
| Browser version (no install) | `docs/` |

The screen is captured with Electron's `desktopCapturer` (computer sound through Windows loopback), the panel and toolbar use `setContentProtection` to stay out of the capture, and the recording is streamed to the file in one-second pieces.

## Contributing

Issues and pull requests are welcome. Keep the app small: one window to set up, one bubble, one toolbar.

## License

[MIT](LICENSE). Sound effects in the demo video: Pixabay Content License.
