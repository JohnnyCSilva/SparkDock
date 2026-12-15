import { Segmented, Toggle } from "../../ui/controls";
import { updateAppearance, useAppearancePrefs, updateDockPrefs, useDockPrefs, type IconSize } from "../keys";
import { Group, RangeRow, Row } from "../parts";

export function AppsPage() {
  const prefs = useAppearancePrefs();
  const p = useDockPrefs();
  return (
    <>
      <Group title="Apps on the dock">
        <Row label="App icon size" info="Sets the icon size for pinned apps, running apps and the Start button.">
          <Segmented
            value={prefs.appIconSize}
            options={[
              { value: "s" as IconSize, label: "Small" },
              { value: "m" as IconSize, label: "Medium" },
              { value: "l" as IconSize, label: "Large" },
            ]}
            onChange={(v) => updateAppearance({ appIconSize: v })}
          />
        </Row>
        <Row label="App cards" info="On: every app gets a tile behind it, like a widget. Off: apps show as bare icons on the bar.">
          <Toggle label="App cards" checked={prefs.appCards} onChange={(v) => updateAppearance({ appCards: v })} />
        </Row>
      </Group>
      <Group title="Behaviour">
        <Row label="Magnification" info="App icons get bigger under the pointer as you move along the dock.">
          <Toggle label="Magnification" checked={p.magnification} onChange={(v) => updateDockPrefs({ magnification: v })} />
        </Row>
        <RangeRow
          label="Magnified size"
          info="The largest size an icon reaches, as a percentage of its normal size."
          value={Math.round(p.magnifyScale * 100)}
          min={120}
          max={200}
          step={5}
          format={(v) => `${v}%`}
          disabled={!p.magnification}
          onChange={(v) => updateDockPrefs({ magnifyScale: v / 100 })}
        />
        <Row label="Window previews" info="Hover over a running app to get a preview of each of its windows.">
          <Toggle label="Window previews" checked={p.windowPreviews} onChange={(v) => updateDockPrefs({ windowPreviews: v })} />
        </Row>
        <Row label="Highlight the active app" info="The app whose window is in front gets a coloured background on the dock.">
          <Toggle label="Highlight the active app" checked={p.highlightActive} onChange={(v) => updateDockPrefs({ highlightActive: v })} />
        </Row>
      </Group>
    </>
  );
}
