import { Bell, BellRing } from "lucide-react";
import { useTopic } from "../../../core/backend";
import { defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { SAMPLE_LIST, type NotificationList } from "./types";

function NotificationsTile({ size, isSample }: TileProps) {
  const live = useTopic<NotificationList>("system", "notifications", { enabled: !isSample });
  const list = isSample ? SAMPLE_LIST : live;
  const count = list?.access === "allowed" ? list.items.length : 0;
  const Icon = count > 0 ? BellRing : Bell;
  const badge = Math.max(12, Math.round(size * 0.3));
  return (
    <TileFrame padded={false} className="justify-center" title={count > 0 ? `${count} notification${count === 1 ? "" : "s"}` : "Notifications"}>
      <Icon size={Math.round(size * 0.42)} strokeWidth={2} className="relative text-fg" />
      {count > 0 && (
        <span
          className="absolute grid place-items-center rounded-full bg-bad px-[3px] font-semibold text-white tabular-nums ring-2 ring-[var(--g-bar)]"
          style={{ top: size * 0.1, right: size * 0.1, minWidth: badge, height: badge, fontSize: Math.max(8.5, badge * 0.62), lineHeight: 1 }}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </TileFrame>
  );
}

export default defineWidget({
  id: "system.notifications",
  name: "Notifications",
  category: "System",
  description: "Your notifications in SparkDock's own panel, grouped by app. Dismiss them one by one, clear an app, or click one to open its app.",
  keywords: ["notification center", "action center", "alerts", "toasts", "inbox"],
  icon: BellRing,
  size: "s",
  Tile: NotificationsTile,
  Card: lazyPart(() => import("./NotificationsCard").then((m) => m.NotificationsCard)),
  cardSize: { width: 360 },
});
