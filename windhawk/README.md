# SparkDock Complete (Windhawk mod)

One Windhawk mod that gives Windows' own Start menu, volume pop-up and brightness
pop-up the SparkDock look. SparkDock itself no longer touches the Windows key or
the volume keys; this mod does it from inside Windows instead.

| Part | Process | How |
| --- | --- | --- |
| Start menu | `StartMenuExperienceHost.exe`, `SearchHost.exe` | XAML styles (SparkDock theme: dark glass, `Radius`, `Tint`, `Blur`) |
| Volume pop-up | `explorer.exe` | takes the volume keys, sets the volume in 2 % steps, draws its own bar |
| Brightness pop-up | `explorer.exe` | listens for brightness changes, draws its own bar, hides Windows' flyout |

The **Theme** setting offers SparkDock's themes (Black, Graphite, White, macOS,
Clear, colours copied from `src/styles/themes.css`). Pick the one the dock uses:
the Start menu and the bar both follow it.

## Install

1. Windhawk > **Create a new mod**.
2. Replace the whole editor text with [`sparkdock-complete.wh.cpp`](sparkdock-complete.wh.cpp).
3. **Compile mod**, then **Exit editing mode**. Explorer and the Start menu pick it up
   on their own; the settings are on the mod's **Settings** tab.

If Windows' brightness flyout still shows: turn on **Log the brightness flyout
detection**, enable logging on the mod's **Advanced** tab, press a brightness key
once and keep the log.

## Licence

`sparkdock-complete.wh.cpp` is GPL-3.0 (not MIT like the rest of SparkDock): its
Start menu part is the styling engine of *Windows 11 Start Menu Styler* by m417z
([windhawk-mods](https://github.com/ramensoftware/windhawk-mods)), with the bundled
themes replaced by the SparkDock theme. The volume and brightness pop-up is
SparkDock's own code.
