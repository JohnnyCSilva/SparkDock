import { DISTANCE_RANGE, dockActions, PADDING_RANGE, presetFor, SIZE_PRESETS, SIZE_RANGE, SPACING_RANGE, useDock, type SizePreset } from "../../dock/layout";
import { Segmented, Toggle } from "../../ui/controls";
import { editDockMeasures, heightLabel, rebaseToScreen, useFit } from "../../dock/fit";
import { dockAlign, FOLLOW_DELAY_RANGE, followDelay, updateDockPrefs, useDockPrefs, type DockAlign, type TaskbarMode } from "../keys";
import { Group, RangeRow, Row } from "../parts";

/** "Instant", or the delay in seconds ("0.6 s"). */
function followDelayLabel(ms: number): string {
  return ms <= 0 ? "Instant" : `${(ms / 1000).toFixed(1)} s`;
}

export function DockPage() {
  const d = useDock();
  const p = useDockPrefs();
  const { fit, screenHeight } = useFit();
  // Every size as drawn on the screen Settings is open on (the dock's own values at factor 1).
  const shown = rebaseToScreen(d, fit) ?? d;
  const preset = presetFor(shown.sizePx);
  const setSize = (px: number) => editDockMeasures({ sizePx: px });
  // Older layouts only know hideTaskbar: show "Leave it alone" when it is off.
  const taskbar: TaskbarMode = !d.hideTaskbar && p.taskbarMode === "hidden" ? "leave" : p.taskbarMode;
  const setTaskbar = (mode: TaskbarMode) => {
    updateDockPrefs({ taskbarMode: mode });
    dockActions.update({ hideTaskbar: mode === "hidden" });
  };

  return (
    <>
      <Group title="Size">
        <Row label="Size" info="S matches the height of the Windows taskbar and L is meant for large or high-DPI screens. For any other height, use the Height slider below. Sizes are for the screen this window is on.">
          <Segmented
            value={preset}
            options={[
              { value: "s" as SizePreset, label: "S" },
              { value: "m" as SizePreset, label: "M" },
              { value: "l" as SizePreset, label: "L" },
              ...(preset === "custom" ? [{ value: "custom" as SizePreset, label: `${shown.sizePx}px` }] : []),
            ]}
            onChange={(v) => v !== "custom" && setSize(SIZE_PRESETS[v])}
          />
        </Row>
        <RangeRow
          label="Height"
          info={`Height is a share of the screen's height, so the dock keeps its proportions on smaller and larger screens. It stays between ${SIZE_RANGE.min} and ${SIZE_RANGE.max} px.`}
          value={shown.sizePx}
          min={SIZE_RANGE.min}
          max={SIZE_RANGE.max}
          format={(v) => heightLabel(v, screenHeight)}
          onChange={setSize}
        />
      </Group>

      <Group title="Spacing">
        <RangeRow
          label="Spacing"
          info="Space left between neighbouring widgets."
          value={shown.spacing}
          min={SPACING_RANGE.min}
          max={SPACING_RANGE.max}
          onChange={(v) => editDockMeasures({ spacing: v })}
        />
        <RangeRow
          label="Padding"
          info="Room inside the dock around its widgets."
          value={shown.padding}
          min={PADDING_RANGE.min}
          max={PADDING_RANGE.max}
          onChange={(v) => editDockMeasures({ padding: v })}
        />
        <RangeRow
          label="Distance from edge"
          info="Leaves a gap between the dock and the screen edge. At 0 the dock touches the edge."
          value={shown.distance}
          min={DISTANCE_RANGE.min}
          max={DISTANCE_RANGE.max}
          onChange={(v) => editDockMeasures({ distance: v })}
        />
      </Group>

      <Group title="Position">
        <Row label="Screen edge" info="Choose which edge holds the dock. Cards and menus always open toward the centre.">
          <Segmented
            value={d.edge}
            options={[
              { value: "bottom", label: "Bottom" },
              { value: "top", label: "Top" },
            ]}
            onChange={(v) => dockActions.update({ edge: v })}
          />
        </Row>
        <Row label="Full width" info="Stretch the dock across the full screen width, as the taskbar does. Off, the bar is centred and only as wide as its widgets.">
          <Toggle label="Full width" checked={d.fullWidth} onChange={(v) => dockActions.update({ fullWidth: v })} />
        </Row>
        {d.fullWidth && (
          <Row
            label="Align widgets"
            info="Choose where widgets line up on a full-width dock. Fill: widgets stretch to span the whole bar (Apps keeps its width). If there are too many to fit, they begin at the left and you can scroll."
          >
            <Segmented
              value={dockAlign(p.fullWidthAlign)}
              options={[
                { value: "left" as DockAlign, label: "Left" },
                { value: "center" as DockAlign, label: "Center" },
                { value: "right" as DockAlign, label: "Right" },
                { value: "fill" as DockAlign, label: "Fill" },
              ]}
              onChange={(v) => updateDockPrefs({ fullWidthAlign: v })}
            />
          </Row>
        )}
        <Row
          label="Displays"
          info="Main: one dock, on your primary display. All: each display gets its own dock with its own reserved space. Follow: one dock that moves to the display the pointer stays on."
        >
          <Segmented
            value={p.displays}
            options={[
              { value: "main", label: "Main" },
              { value: "all", label: "All" },
              { value: "follow", label: "Follow" },
            ]}
            onChange={(v) => updateDockPrefs({ displays: v })}
          />
        </Row>
        {p.displays === "follow" && (
          <RangeRow
            label="Follow delay"
            info="How long the pointer stays on another display before the dock moves there. Instant moves it at once; resting at that display's dock edge takes half as long."
            value={followDelay(p.followDelayMs)}
            min={FOLLOW_DELAY_RANGE.min}
            max={FOLLOW_DELAY_RANGE.max}
            step={FOLLOW_DELAY_RANGE.step}
            format={followDelayLabel}
            onChange={(v) => updateDockPrefs({ followDelayMs: v })}
          />
        )}
        <Row label="Lock dock" info="Stops the dock from being dragged to another edge. Widgets can be rearranged only with the Widgets picker open.">
          <Toggle label="Lock dock" checked={p.lockDock} onChange={(v) => updateDockPrefs({ lockDock: v })} />
        </Row>
      </Group>

      <Group title="Behaviour">
        <Row label="Auto-hide" info="Hides the dock until you push the pointer against its screen edge or press the Windows key.">
          <Toggle label="Auto-hide" checked={d.autoHide} onChange={(v) => dockActions.update({ autoHide: v })} />
        </Row>
        <Row label="Show on desktop" info="Needs auto-hide. The dock stays visible while you look at the bare desktop with no window on top." disabled={!d.autoHide}>
          <Toggle label="Show on desktop" checked={p.showOnDesktop} onChange={(v) => updateDockPrefs({ showOnDesktop: v })} />
        </Row>
        <Row label="Only for maximized windows" info="Needs auto-hide. The dock stays up and hides only while the window in front is maximized; restore or switch away from it and the dock comes back." disabled={!d.autoHide}>
          <Toggle label="Only for maximized windows" checked={p.onlyWhenMaximized} onChange={(v) => updateDockPrefs({ onlyWhenMaximized: v })} />
        </Row>
      </Group>

      <Group title="Windows taskbar" footer="No Windows files are modified. When SparkDock quits, your taskbar returns to its previous state.">
        <Row label="Taskbar" info="Hidden: SparkDock hides the taskbar for as long as it runs. Auto-hide: SparkDock turns on the taskbar's built-in auto-hide. Leave it alone: no change to the taskbar.">
          <Segmented
            value={taskbar}
            options={[
              { value: "hidden", label: "Hidden" },
              { value: "autohide", label: "Auto-hide" },
              { value: "leave", label: "Leave it alone" },
            ]}
            onChange={setTaskbar}
          />
        </Row>
        <Row label="Keep windows clear of the dock" info="Reserves the dock's strip, so maximised windows end where the dock begins.">
          <Toggle label="Keep windows clear of the dock" checked={d.reserveSpace} onChange={(v) => dockActions.update({ reserveSpace: v })} />
        </Row>
      </Group>
    </>
  );
}
