import { releaseHeld } from "../../alerts/alerts";
import { useAlertSettings } from "../../alerts/settings";
import { SOUNDS, type SoundId } from "../../alerts/sounds";
import { Toggle } from "../../ui/controls";
import { Group, RangeRow, Row } from "../parts";
import { useStored } from "../../core/store";
import { HIDE_POPUPS_KEY, TOASTS_KEY } from "../../widgets/system/notifications/toasts";
import { TOAST_SECONDS, TOAST_SECONDS_KEY, toastSeconds } from "../../alerts/alerts";

/** New app notifications as cards above the dock, and Windows' own pop-ups for those apps. */
export function NotificationsPage() {
  const [toasts, setToasts] = useStored<boolean>(TOASTS_KEY, true);
  const [hidePopups, setHidePopups] = useStored<boolean>(HIDE_POPUPS_KEY, false);
  const [seconds, setSeconds] = useStored<number>(TOAST_SECONDS_KEY, TOAST_SECONDS.fallback);
  const { quiet, sound, volume, soundFor } = useAlertSettings();
  const updateQuiet = (patch: Partial<typeof quiet>) => {
    useAlertSettings.setState({ quiet: { ...quiet, ...patch } });
    releaseHeld();
  };
  return (
    <>
    <Group title="Pop-ups">
      <Row label="Show above the dock" info="New notifications from apps pop up as a card over the dock for a few seconds. Hover it for Reply/Open and Clear.">
        <Toggle label="Show above the dock" checked={toasts} onChange={setToasts} />
      </Row>
      <RangeRow
        label="Show for"
        info="How long a new notification stays above the dock. Hovering it keeps it there; SparkDock's own alerts (timers, reminders) stay at least 9 s."
        value={toastSeconds(seconds)}
        min={TOAST_SECONDS.min}
        max={TOAST_SECONDS.max}
        unit=" s"
        onChange={setSeconds}
        disabled={!toasts}
      />
      <Row
        label="Hide Windows pop-ups"
        info="Needs Show above the dock. Apps' notifications still reach the notification centre, without Windows' own pop-up; system alerts keep theirs. Put back when SparkDock closes."
        disabled={!toasts}
      >
        <Toggle label="Hide Windows pop-ups" checked={toasts && hidePopups} onChange={setHidePopups} />
      </Row>
    </Group>
    <Group title="Quiet hours">
      <Row label="Quiet hours" description="Alerts are held during these hours and shown once they end.">
        <Toggle label="Quiet hours" checked={quiet.enabled} onChange={enabled => updateQuiet({ enabled })} />
      </Row>
      {quiet.enabled && <Row label="From - to">
        {(["from", "to"] as const).map(key => (
          <input key={key} type="time" aria-label={key === "from" ? "From" : "To"} value={quiet[key]}
            className="ml-1 rounded-md bg-input px-2 py-1 text-xs"
            onChange={e => e.target.value && updateQuiet({ [key]: e.target.value })} />
        ))}
      </Row>}
    </Group>
    <Group title="Alert sound">
      <Row label="Alert sound">
        <select aria-label="Alert sound" className="rounded-md bg-input p-1 text-xs" value={sound}
          onChange={e => useAlertSettings.setState({ sound: e.target.value as SoundId | "none" })}>
          <option value="none">None</option>
          {SOUNDS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Row>
      <RangeRow label="Alert volume" min={0} max={100} unit="%" value={Math.round(volume * 100)}
        disabled={sound === "none"} onChange={v => useAlertSettings.setState({ volume: v / 100 })} />
      {(["timer", "todo"] as const).map(kind => {
        const label = kind === "timer" ? "Timer" : "To-do reminders";
        return <Row key={kind} label={label}>
          <Toggle label={label} checked={soundFor[kind]} onChange={on =>
            useAlertSettings.setState({ soundFor: { ...soundFor, [kind]: on } })} />
        </Row>;
      })}
    </Group>
    </>
  );
}
