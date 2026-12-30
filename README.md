# OpenCode OS

A desktop-style web shell for this machine: a file manager, a **real terminal**, a Monaco editor, rich previews, live system status, settings and a trash can, inside one warm-cream desktop page.

Inspired by [Muse OS](https://github.com/fuzionix/muse-os) (a community build guide for Muse Spaces). This is an independent adaptation for a local machine, not affiliated with Meta or Muse.

## Screenshots

| Desktop | Files |
| --- | --- |
| ![Desktop](docs/screenshots/desktop.png) | ![Files](docs/screenshots/files.png) |

| Terminal | Editor (Vim) |
| --- | --- |
| ![Terminal](docs/screenshots/terminal.png) | ![Editor](docs/screenshots/editor.png) |

| OpenCode | System |
| --- | --- |
| ![OpenCode](docs/screenshots/opencode.png) | ![System](docs/screenshots/system.png) |

| Settings | Dark mode |
| --- | --- |
| ![Settings](docs/screenshots/settings.png) | ![Dark mode](docs/screenshots/dark-mode.png) |

## What it is, and is not

- It **is** a local web app (`127.0.0.1` only) with your real files and a real PTY shell behind it.
- It is **not** an operating system, not remote access, and not a sandbox. It runs with exactly the permissions of the user who started it.

## Quick start

```bash
cd opencode-os
npm install
npm start
# open http://127.0.0.1:4173
```

Requirements: Linux, Node.js 20+, a C toolchain for `node-pty` (it builds a native PTY binding on install).

## Configuration

| Env var | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4173` | HTTP port (always bound to `127.0.0.1`) |
| `OPENCODE_OS_ROOT` | `$HOME` | Directory the file manager and terminal start in |
| `MAX_UPLOAD` | `256 MiB` | Per-file upload cap |

## Apps

| App | What it does |
| --- | --- |
| Files | Browse, search (recursive too), upload by drag-and-drop or picker, rename, copy, move, download, trash |
| Terminal | Real shell sessions over WebSocket + PTY (multiple tabs), xterm.js rendering |
| OpenCode | The OpenCode app's own editor / web UI, embedded from the local OpenCode service |
| Editor | Monaco with tabs, dirty tracking, conflict-safe saves, Vim mode (`:w`, `:q`, `:wq`) |
| Preview | Images with zoom, PDF, text, safe Markdown, video, audio, details for the rest |
| System | Live CPU / memory / storage meters with history charts |
| Settings | Theme, accent, wallpaper, font scale, animations, dock position, editor and terminal options |
| Trash | Restore, delete forever, empty, all with confirmation |

## Project layout

```text
opencode-os/
├─ server.js            # static server + filesystem API + system stats + PTY WebSocket
├─ public/
│  ├─ index.html        # shell markup
│  ├─ css/desktop.css   # the whole visual language
│  ├─ js/
│  │  ├─ main.js        # boot, registry, desktop, dock, launcher, status widget
│  │  ├─ wm.js          # window manager (drag, resize, stacking, maximize)
│  │  ├─ state.js       # settings + layout persistence (localStorage)
│  │  ├─ ui.js          # helpers, dialogs, menus, custom controls
│  │  ├─ icons.js       # hand-drawn clay SVG icons + glyphs
│  │  └─ apps/          # files, terminal, editor, preview, system, settings, about
│  └─ vendor/           # xterm, Monaco, monaco-vim, Geist fonts (all local, no CDN)
├─ scripts/smoke.mjs    # headless Chrome end-to-end check with screenshots
└─ data/                # trash, recent list, audit log (created at runtime)
```

## Desktop builds (Electron)

The same app ships as a desktop executable that opens **fullscreen** on launch
(`electron/main.js` runs the server in the main process and loads one window).

```bash
npm run electron        # run the desktop shell from source
npm run dist:linux      # AppImage  -> dist/
npm run dist:win        # portable .exe (cross-build from Linux works with wine)
npm run dist:mac        # .dmg (must run on macOS)
```

A macOS executable can only be built on a Mac, so `.github/workflows/build.yml`
builds all three targets on native GitHub runners (Linux, Windows, macOS) and
attaches them to a release when a `v*` tag is pushed.

## Safety notes

- Everything binds to `127.0.0.1`; cross-origin browser requests are refused (Origin check), so a hostile page cannot drive the local shell.
- The terminal is a genuine shell: anything you could do in a terminal on this machine, you can do here.
- Uploads are sniffed and blocked for executables, shebang scripts and private keys; writes, renames and trashes are recorded in `data/audit.log` (paths only, never contents).

## Smoke test

With the server running:

```bash
node scripts/smoke.mjs
```

It boots the desktop in headless Chrome, opens every app, types in the terminal, uploads and trashes a test file, switches to dark mode and mobile width, and fails loudly on console errors. Screenshots land in `/tmp/ocos-check/`.

## Credits

Visual language inspired by Muse OS. Built with Node.js, xterm.js, Monaco Editor, monaco-vim and the Geist typeface. Icons are hand-drawn SVG. MIT licensed.
