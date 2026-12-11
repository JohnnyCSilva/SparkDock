import { ChevronUp } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { call, useService } from "../../../core/backend";
import { describeError } from "../../../core/http";
import { defineWidget, type CardProps, type TileProps } from "../../../core/widget";
import { Button, ErrorState, Skeleton, TileFrame } from "../../../ui";
import type { TrayIcon, TrayList } from "../shared/types";

function TrayTile({ size, isSample }: TileProps) {
  // Asked once: whether this Windows lets SparkDock list the icons does not change while it runs.
  const list = useService<TrayList>("system", "tray_list", undefined, { enabled: !isSample });
  // Where the icons can't be listed the card would be empty, so a click opens Windows' own
  // "hidden icons" flyout straight away.
  const direct = list.data !== undefined && list.data !== null && !list.data.supported;
  return (
    <div
      className="h-full w-full"
      onClick={(e) => {
        if (!direct) return;
        e.stopPropagation();
        call("system", "tray_overflow").catch((err) => console.warn("tray: could not open the flyout", err));
      }}
    >
      <TileFrame padded={false} className="justify-center" title={direct ? "Hidden icons" : "Tray icons"}>
        <ChevronUp size={Math.round(size * 0.44)} className="text-dim" strokeWidth={2.4} />
      </TileFrame>
    </div>
  );
}

function IconButton({ icon, onError }: { icon: TrayIcon; onError: (m: string) => void }) {
  const send = (button: "left" | "right" | "double") =>
    call("system", "tray_click", { hwnd: icon.hwnd, uid: icon.uid, callback: icon.callback, version: icon.version ?? 0, button }).catch((e) => onError(describeError(e)));
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    // Wait a moment so a double-click isn't also sent as a single click.
    if (e.detail > 1) return;
    clickTimer.current = setTimeout(() => void send("left"), 220);
  };
  const onDoubleClick = (e: MouseEvent) => {
    e.stopPropagation();
    clearTimeout(clickTimer.current);
    void send("double");
  };
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void send("right");
  };
  return (
    <button
      type="button"
      title={icon.tooltip || "Tray icon"}
      aria-label={icon.tooltip || "Tray icon"}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className="g-press grid h-10 w-10 place-items-center rounded-xl hover:bg-hover"
    >
      {icon.icon ? (
        <img src={icon.icon} alt="" className="h-5 w-5 object-contain" draggable={false} />
      ) : (
        <span className="grid h-5 w-5 place-items-center rounded-md bg-track text-[10px] font-semibold text-dim">{(icon.tooltip || "?").slice(0, 1)}</span>
      )}
    </button>
  );
}

export function TrayCard(_: CardProps) {
  const list = useService<TrayList>("system", "tray_list", undefined, { refreshMs: 3000 });
  const [error, setError] = useState<string | null>(null);
  const data = list.data;
  const openOverflow = () => call("system", "tray_overflow").catch((e) => setError(describeError(e)));
  // Icons next to the clock first, then the hidden ones: one grid, nothing else.
  const icons = data ? [...data.icons.filter((i) => !i.overflow), ...data.icons.filter((i) => i.overflow)] : [];

  return (
    <div className="p-2">
      {!data && list.loading && (
        <div className="grid grid-cols-5 gap-0.5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-10 rounded-xl" />
          ))}
        </div>
      )}
      {icons.length > 0 && (
        <div className="grid grid-cols-5 gap-0.5">
          {icons.map((i) => (
            <IconButton key={i.key} icon={i} onError={setError} />
          ))}
        </div>
      )}
      {data && icons.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-2 py-3 text-center text-[12px] text-dim">
          {data.supported ? "No tray icons yet." : (data.reason ?? "Tray icons can't be read here.")}
          <Button size="sm" icon={ChevronUp} onClick={openOverflow}>
            Hidden icons
          </Button>
        </div>
      )}
      {(error || list.error) && <ErrorState className="mt-2" message={error ?? describeError(list.error)} onRetry={list.refresh} />}
    </div>
  );
}

export default defineWidget({
  id: "system.tray",
  name: "Tray",
  category: "System",
  description: "Your notification-area icons in SparkDock's own grid: click to open an app, right-click for its menu, double-click like the taskbar.",
  keywords: ["notification area", "system tray", "icons", "hidden icons", "overflow"],
  icon: ChevronUp,
  size: "s",
  Tile: TrayTile,
  Card: TrayCard,
  cardSize: { width: 236 },
});
