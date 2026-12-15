<h1 align="center">SparkDock</h1>

<p align="center">A fast, customizable widget dock for Windows 10 and 11.</p>

<p align="center"><img src="docs/screenshots/dock.png" alt="The SparkDock dock: apps, now playing, weather, calendar, CPU, memory, network, quick switches, tray and clock" width="100%"></p>

Right-click a widget and choose **Edit widget** to change its settings. Command Center brings Wi-Fi, Bluetooth, sound, brightness, battery and power together. Controls lets you arrange individual buttons on the dock.

<p align="center"><img src="docs/screenshots/demo.gif" alt="SparkDock in use: a magnified icon, the CPU, weather, calendar and quick-toggle cards, the widget picker, Settings and the six themes" width="100%"></p>

## Highlights

- **36 widgets** across five categories. Pick the ones you want and arrange them in any order.
- **Taskbar features.** Pinned and running apps, hover previews of windows, right-click jump lists, a Start button, tray icons, and space reserved so maximised windows don't cover the dock.
- **Top or bottom, pill or full width.** Three preset sizes and a height slider, adjustable spacing and padding, left / centre / right alignment or Fill (widgets stretch edge to edge), auto-hide, and either a dock on each display or a single dock that moves between displays with the pointer.
- **Six themes**, two of them glass, and an accent colour of your choice.
- **Magnification.** Icons under the pointer enlarge and extend past the top of the bar.
- **Quiet.** The dock hides itself on any display where a full-screen game or video is running, and idles at well under 1 % CPU.
- **Private.** Nothing to sign up for, no telemetry and no SparkDock server. Pasted keys are stored in Windows Credential Manager.
- **No system changes.** Runs without administrator rights and modifies no system files. Your taskbar returns to normal as soon as SparkDock exits.

## Screenshots

These screenshots show earlier versions of SparkDock.

**Magnification**

![A magnified app icon rising above the dock](docs/screenshots/magnify.png)

**Themes** (top to bottom: Black, White, Midnight, Glass, Frosted Glass, Clear)

![The dock in each of the six themes](docs/screenshots/themes.png)

**Layouts** (top to bottom: docked at the top edge, full width with centred widgets, small, large)

![The dock at the top edge, full width, small and large](docs/screenshots/layouts.png)

**Widget picker**

![The widget picker with categories, search and previews](docs/screenshots/picker.png)

**Settings**

![The Appearance page in Settings with the six themes](docs/screenshots/settings.png)

**Window previews**

![A preview of an open window above its app icon](docs/screenshots/preview.png)

## Widgets

| Category | Count | What is in it |
|---|---:|---|
| System | 15 | Command Center, Controls, CPU, memory, network, battery, battery ring, brightness, notifications, tray, keyboard, input language, theme switch, do not disturb, show desktop |
| Clocks | 6 | Clock with adjustable width, analog, day clock, flip, date and day number |
| Productivity | 4 | To-dos, notes, timer, stopwatch |
| Apps & Files | 8 | Apps, app or folder, recently opened, recycle bin, search, commands, storage, screenshot capture |
| Media & Audio | 3 | Now Playing (Normal, Compact, Bar or Mini), output volume with a per-app mixer, microphone |

## Install

1. Open the latest release on the [Releases page](../../releases/latest) and download an installer:
   - `SparkDock_<version>_x64-setup.exe` installs for your user only and needs no administrator rights (recommended).
   - `SparkDock_<version>_x64_en-US.msi` installs for the whole machine.
2. Run it. The installer is not code-signed, so Windows SmartScreen shows "Windows protected your PC". Click **More info**, then **Run anyway**.
3. Start SparkDock from the Start menu. To start it when you sign in, switch on Settings > General > Launch at startup.

Or install with [Scoop](https://scoop.sh/):

```sh
scoop bucket add sparkdock https://github.com/JohnnyCSilva/SparkDock
scoop install sparkdock
```

SparkDock needs a 64-bit (x64) PC with Windows 10 or 11. The installer adds Microsoft Edge WebView2 if it is missing.

Updating works by installing a newer version on top of the current one, and your settings carry over. To remove SparkDock, open Settings > Apps > Installed apps in Windows and uninstall it there. With Scoop, use `scoop update sparkdock` and `scoop uninstall sparkdock` instead.

## Getting started

- By default the dock sits along the bottom edge, and SparkDock hides the Windows taskbar for as long as it is running. To keep the taskbar, or to use its built-in auto-hide, change Settings > Dock > Taskbar.
- **Click** a widget to see its card. Clicking anywhere else or pressing Esc closes it.
- **Right-click** the dock to reach **Widgets…** (add or remove widgets), **Settings** and **Quit SparkDock**. Right-click a widget to edit or remove it.
- **Drag** widgets to change their order. To put the dock at the top instead, grab an empty part of it and drop it in the upper half of the screen.
- **Keyboard:** Alt+T shows your to-dos. Win+Alt+T gives the dock keyboard focus: arrow keys move between items, Enter opens one and Esc exits.

The initial layout contains Apps, Now Playing, CPU, RAM, Network, Command Center, Tray and Clock.

## Privacy and data

Windows notification access enables app notifications, including WhatsApp contact photos when available.

| What | Where |
|---|---|
| Settings, layout, notes, to-dos | `%APPDATA%\SparkDock` |
| Logs (never contain keys) | `%APPDATA%\SparkDock\logs` |

Settings > General > Backup exports and imports your layout and settings, without keys.

## Known limitations

- **Tray icons** are listed only on Windows 10 and early Windows 11. Newer Windows 11 versions keep them where other apps cannot read them; the widget then opens the Windows tray overflow instead.
- **Live glass** (off by default) refracts the screen content behind the dock. With it on, the dock does not appear in screenshots or screen recordings.
- **No automatic updates**, and no build for ARM PCs.
- Battery, brightness, Bluetooth and Wi-Fi widgets need hardware that Windows exposes to apps. Where it does not, the widget says so.

## Development

SparkDock is built with Tauri 2 (Rust and WebView2), React 19, TypeScript and Tailwind. Each feature area owns one Rust service folder and one widget folder, and the two sides talk through a single generic call. [CLAUDE.md](CLAUDE.md) describes the architecture and how to add a widget or a service.

The UI runs in any browser against built-in sample data:

```sh
npm ci
npm run dev        # http://localhost:1420
```

Checks that run locally:

```sh
npx tsc --noEmit
npx vitest run
node scripts/check-ipc.mjs   # every call the UI makes exists in Rust
```

Rust is compiled on GitHub Actions, by manual trigger only:

- **Check** runs the TypeScript checks, `cargo check` and the Rust unit tests.
- **Build** produces the installers and then runs the app on the Windows runner. A script drives it with the real mouse and keyboard: cards, menus, typing, hotkeys, launching apps, drags, auto-hide, full screen, live glass, taskbar modes, idle CPU and crash recovery. It also calls every read-only service and renders every widget. The results land in the `sparkdock-smoke` artifact; `summary.md` is the file to read.

The installers on the Releases page come from a Build run that passed the smoke test.

## Licence

SparkDock is based on [GlintBar](https://github.com/candiesdoodle/glintbar) by The GlintBar Authors, used under the MIT licence.

SparkDock is released under the [MIT licence](LICENSE). The libraries and data services it uses keep their own licences; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## More

- [Changelog](CHANGELOG.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)
