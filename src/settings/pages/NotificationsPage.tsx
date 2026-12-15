import { Toggle } from "../../ui/controls";
import { Group, RangeRow, Row } from "../parts";
import { useStored } from "../../core/store";
import { HIDE_POPUPS_KEY, TOASTS_KEY } from "../../widgets/system/notifications/toasts";
import { TOAST_SECONDS, TOAST_SECONDS_KEY, toastSeconds } from "../../automations/alerts";

/** New app notifications as cards above the dock, and Windows' own pop-ups for those apps. */
export function NotificationsPage() {
  const [toasts, setToasts] = useStored<boolean>(TOASTS_KEY, true);
  const [hidePopups, setHidePopups] = useStored<boolean>(HIDE_POPUPS_KEY, false);
  const [seconds, setSeconds] = useStored<number>(TOAST_SECONDS_KEY, TOAST_SECONDS.fallback);
  return (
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
  );
}
