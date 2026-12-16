# Changelog

## 0.1.20

- Windows' own Start menu is back on the Windows key and the Start button. The new SparkDock Complete Windhawk mod (windhawk/) styles it, and the volume and brightness pop-ups, with SparkDock's themes.
- The dock no longer jumps or flashes when cards open or windows change, and stays calmer while terminals update their titles.
- Notifications show the app's icon and a red dot instead of a count. Screenshot notifications stay in the notification list instead of popping up.
- The large music player has an even cover margin and a better placed progress bar.

## 0.1.19

- Fixed a white strip behind magnified dock icons.
- Fixed missing Steam icons and pinned shortcuts that failed to open Steam.
- Moved the notification close button beside the timestamp.

## 0.1.18

- Open Command Center from its own widget or add its icon to Controls.
- Right-click widgets to edit them. Reorder controls and choose icon shapes and active indicators.
- Resize Clock and Day and Time with a live preview. Choose Normal, Compact, Bar or Mini in the Now Playing editor.
- Simplified the widget catalog and removed automations. WhatsApp notifications still show contact photos when available.
- Improved sound panel buttons, reduced background updates and fixed screen space reservation when moving or hiding the dock.

## 0.1.17

- Dock settings now have separate Media and Notifications tabs and updated glass styles.
- Album artwork colours can be applied separately to the player and its context menu.
- WhatsApp notifications now show sender photos when available.

## 0.1.16

- Controls: the Bluetooth panel now lists paired devices, with connected devices first and
  battery levels where available. Slow replies no longer leave the panel stuck refreshing.

## 0.1.15

- Day Clock: the tile is as wide as the time, the time uses the dock's regular font in a smaller,
  lighter weight, and the seconds ring and the weekday follow your theme's accent colour.

## 0.1.14

- Displays, Follow: a Follow delay slider in Settings, Dock, from Instant to 3 s, for how long the
  pointer stays on another screen before the dock moves there.
- Notifications: a "Show for" slider (2 to 30 s) for how long a new notification stays above the
  dock. Notifications now glide up and down with the dock as it shows and hides, and fade out
  when they go, while the others close up smoothly.
- New widgets: Sky, the weather on a sky that changes with the conditions and the time of day;
  Sky Mini, its small version with just the city, temperature and icon; and Day Clock, big hours
  inside a ring of ticks that light up with the seconds, with the day above them if you want it.
- The Finance, Analytics, Developer and Social widgets are gone.

## 0.1.13

- Displays, Follow: the dock moves to the screen the pointer stays on for about a second, also
  with screens placed one above the other. It stays put while a card is open.

## 0.1.12

- Launch at startup: SparkDock now opens as soon as you sign in, instead of a minute later with
  the other startup apps. It no longer shows in Task Manager's Startup apps list; turn it on or
  off in Settings, General.

## 0.1.11

- Apps: Steam shows with its own logo and name (it used to show a plain "S" named Steam Client
  WebHelper), and its window joins the Steam pin.

## 0.1.10

- Auto-hide: the dock now comes back only when the pointer touches the screen edge under the
  bar, not anywhere along the edge. A full-width bar still uses the whole edge.

## 0.1.9

- Controls: a Battery button. Like Volume, its square border fills to the charge (green while
  charging, amber and red when low); click it for the battery details. Add it with the pencil
  while the Widgets panel is open.

## 0.1.8

- Automatic updates: SparkDock downloads new versions in the background and tells you when one
  is ready; Restart and update in Settings > About installs it. Turn it off there too. About also
  lists what's new in each version.
- Start with Windows works again: the switch registers the installed SparkDock for your account
  only, and an older entry that pointed somewhere else is moved to it on the next start.
- Auto-hide: passing over the dock no longer shows the bar too high for a moment. The window keeps
  the room tile names and window previews need, and gives back only a card's space.
- Less flicker on the bar when labels, cards and auto-hide come and go.
- Games and full-screen videos: no notification pop-ups or sounds over them (they stay in the
  notification centre; a finished timer shows once you leave). A browser that was maximised before
  going full screen now counts as full screen too.

## 0.1.7

- GlintBar is now SparkDock. Settings and saved keys move over by themselves on the first start.
- Language: SparkDock speaks Portuguese (Portugal) or English. Pick it in Settings > General; the
  first start follows Windows.
- Notifications: SparkDock has its own notification centre (the Notifications widget), grouped by
  app, with only apps' notifications (Windows Security, Settings and other system senders are left
  out). Apps on the dock show a badge with their count.
- Notification pop-ups above the dock: the sender's photo or app logo, at most two at a time, three
  seconds each, Reply/Open and Clear on hover. WhatsApp's Reply opens that chat. They also show while
  the dock is auto-hidden or under a full-screen app, and close by themselves once the app takes its
  notification back or you switch to it.
- Settings > Dock > Notifications: show pop-ups above the dock, and hide Windows' own pop-ups for
  each app while SparkDock runs (put back when it closes).
- New widget, Controls: the buttons you choose in one tile that grows with each of them. Volume
  (scroll to change it, the border shows the level), tray icons, notifications, Power (lock, sleep,
  sign out, restart, shut down, and Update and restart / shut down when updates are waiting),
  Wi-Fi and Bluetooth with their own lists, the Quick Toggles switches, keyboard, light/dark mode,
  show desktop, screenshot and lock. Choose them with the pencil while the Widgets panel is open,
  or from the Power menu.
- Tray: on Windows 11 SparkDock collects the tray icons itself and shows them in a grid.
- Auto-hide: a new option to hide only while a maximised window is in front, and maximised windows
  now grow to the full screen as soon as the dock stops reserving its strip.
- Much lighter: about 190 MB instead of 475 MB with a dock on two displays. The dock draws
  without the GPU, frees memory while nothing is open, and gives a card's space back once it closes.
- Graphite theme: dark squircle tiles with a soft sheen.
- Removed: the AI widgets and the AI limit automation.

## 0.1.6

- The dock's height is now a share of the screen's height, shown as a percentage next to the
  Height slider in Settings > Dock. On a shorter or taller screen, such as a Remote Desktop session,
  the bar keeps its proportions instead of its pixel size; cards, menus and Settings keep their size.
  The widgets never get smaller or larger than the Height slider allows (26 to 120 px).
- The dock re-sizes itself if the screen's scale percentage changes without Windows announcing it.

## 0.1.5

- Fixed: clicking a window preview, or an item in an app's right-click menu, also opened the Apps
  settings card.
- Magnification eases in and out, and the app icons no longer jump sideways when it starts (most
  visible with Fill, left or right alignment).
- Magnified icons no longer follow the pointer while it is inside a window preview or a
  right-click menu, and they go back to normal after a click in one.
- New option, Highlight the active app (Settings > Dock, or the Apps card): the app whose window is
  in front gets a tinted background that follows the theme and widget style.
- Fixed: a grey box around Settings, cards and menus over a bright window (the panel's shadow was
  wider than the part of the screen the dock draws on). Panel shadows are smaller now.
- Audio Output: click the tile's round icon to mute or unmute.
- Tray: on Windows 11 22H2 and later, where tray icons can't be listed, a click on the tile opens
  Windows' own hidden-icons flyout directly.

## 0.1.4

- Settings > About links to the project page and to the issue list on GitHub.

## 0.1.3

- Fixed: with a dock on each display, the dock on a second display could disappear after its
  right-click menu, Settings or the widget search was used. It now stays visible, and the log
  records every time a dock window is hidden, moved or re-created, with the reason.
- Settings > Dock > Align widgets has a new choice, Fill: on a full-width dock the widgets stretch so
  together they span the whole bar, with each one's content kept at its usual size in its middle.

## 0.1.2

First public release.

- A dock that replaces the Windows 10/11 taskbar: pinned and running apps with window previews and
  jump lists, a Start button, tray icons, and space reserved so maximised windows stop at the dock.
- 110 widgets in 13 categories: system monitors, media, weather, clocks, calendar, to-dos, notes,
  timers, screen time, files, and account widgets for AI plan limits, revenue, analytics,
  developer tools, mail, GitHub, stocks and social follower counts.
- Account widgets show sample numbers until connected. Keys stay in Windows Credential Manager and
  every request goes straight from the PC to the service; there is no server or telemetry.
- Top or bottom edge, pill or full width, three sizes plus a height slider, auto-hide, magnified
  icons, one dock per display or one that follows the pointer, and six themes including two glass.
- Hides the Windows taskbar while running (or switches on its auto-hide, or leaves it alone) and
  always restores it on exit, sign-out or a crash.
- Hides on displays showing a full-screen app, idles well under 1 % CPU, and offers automations
  such as pausing music before meetings and alerts when an AI plan is nearly used up.
- Keyboard control of the dock (Win+Alt+T), and settings backup and restore.
