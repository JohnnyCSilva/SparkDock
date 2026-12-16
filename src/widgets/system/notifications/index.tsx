import { Bell, BellRing } from "lucide-react";
import { useTopicSelect } from "../../../core/backend";
import { defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { hasNotifications, type NotificationList } from "./types";

function NotificationsTile({ size, isSample }: TileProps) {
  // Only "is there something?" matters here: the tile stays still while the list changes.
  const live = useTopicSelect<NotificationList, boolean>("system", "notifications", hasNotifications, { enabled: !isSample });
  const any = isSample || live;
  const Icon = any ? BellRing : Bell;
  const dot = Math.max(8, Math.round(size * 0.2));
  return (
    <TileFrame padded={false} className="justify-center" title={any ? "You have notifications" : "Notifications"}>
      <Icon size={Math.round(size * 0.42)} strokeWidth={2} className="relative text-fg" />
      {any && (
        <span
          className="absolute rounded-full bg-bad ring-2 ring-[var(--g-bar)]"
          style={{ top: size * 0.16, right: size * 0.16, width: dot, height: dot }}
        />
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
