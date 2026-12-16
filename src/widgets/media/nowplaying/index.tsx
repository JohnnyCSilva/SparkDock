import { Music, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import type { CSSProperties } from "react";
import type { NowPlaying } from "../types";
import { CompactTile } from "./compact";
import { BarTile } from "./bar";
import { MiniTile } from "./mini";
import { tileWidth, defineWidget, lazyPart, type TileProps } from "../../../core/widget";
import { TileFrame } from "../../../ui";
import { TileSampleBadge } from "../../../ui/TileSampleBadge";
import type { NowPlayingConfig } from "../NowPlayingCard";
import { useTileAccent, artistLine, Cover, Equalizer, hasTrack, idleText, isPlaying, mediaControl, TileButton, useNowPlaying, usePosition } from "../shared";

/** The bar alone ticks every second while playing: the rest of the tile stays still. */
function Progress({ np, style }: { np: NowPlaying; style: CSSProperties }) {
  const { frac } = usePosition(np);
  return (
    <div className="pointer-events-none absolute h-[2px] overflow-hidden rounded-full bg-track" style={style}>
      <div className="h-full rounded-full bg-accent" style={{ width: `${frac * 100}%` }} />
    </div>
  );
}

function NowPlayingTile({ config, size, isSample }: TileProps<NowPlayingConfig>) {
  const np = useNowPlaying(isSample);
  const tint = useTileAccent(np, config.albumAccent);
  const playing = isPlaying(np);
  const track = hasTrack(np);
  // The cover sits the same distance from the top, bottom and left edge (inside the 1 px border),
  // and its corners follow the tile's: radius = the tile's radius minus that distance.
  const inset = Math.max(3, Math.round(size * 0.13));
  const cover = size - 2 - inset * 2;
  const gap = Math.round(size * 0.16);
  const right = Math.round(size * 0.1);
  const btn = Math.round(size * 0.56);
  const icon = Math.round(size * 0.3);
  const roomy = size >= 40;
  // Nothing playing: no greyed-out buttons, so the words get the room.
  const idle = !track && np !== undefined && !isSample;
  const act = (a: "play_pause" | "next" | "previous") => {
    if (!isSample) mediaControl(a);
  };
  return (
    <TileFrame style={{ gap, paddingLeft: inset, paddingRight: right, ...tint }} title={track ? `${np.title} - ${np.artist}` : "Now Playing"}>
      <Cover np={track ? np : undefined} size={cover} radiusCss={`max(3px, calc(var(--g-radius-tile) - ${inset + 1}px))`} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1">
          {track && <Equalizer playing={playing} height={Math.round(size * 0.2)} className="text-accent" />}
          <div className="truncate font-semibold" style={{ fontSize: Math.max(10, Math.round(size * 0.27)) }}>
            {track ? np.title || np.appName : idleText(np)}
          </div>
        </div>
        <div className="truncate text-dim" style={{ fontSize: Math.max(9, Math.round(size * 0.22)) }}>
          {track ? artistLine(np) : idle ? "Start a song or video" : "Songs and videos"}
        </div>
      </div>
      <div className={idle ? "hidden" : "flex shrink-0 items-center"}>
        {roomy && (
          <TileButton label="Previous" disabled={!track || !np.canPrevious} onPress={() => act("previous")} style={{ width: btn * 0.85, height: btn }}>
            <SkipBack size={icon * 0.85} fill="currentColor" />
          </TileButton>
        )}
        <TileButton label={playing ? "Pause" : "Play"} disabled={!track || !np.canPlayPause} onPress={() => act("play_pause")} style={{ width: btn, height: btn }}>
          {playing ? <Pause size={icon} fill="currentColor" /> : <Play size={icon} fill="currentColor" />}
        </TileButton>
        <TileButton label="Next" disabled={!track || !np.canNext} onPress={() => act("next")} style={{ width: btn * 0.85, height: btn }}>
          <SkipForward size={icon * 0.85} fill="currentColor" />
        </TileButton>
      </div>
      {track && np.durationMs ? (
        // Under the words and buttons, clear of the cover, halfway between the cover's bottom and the edge.
        <Progress np={np} style={{ left: inset + cover + gap, right: right + 2, bottom: Math.max(2, Math.round(inset / 2)) }} />
      ) : null}
      {isSample && <TileSampleBadge size={size} />}
    </TileFrame>
  );
}

export default defineWidget<NowPlayingConfig>({
  id: "media.nowplaying",
  name: "Now Playing",
  category: "Media & Audio",
  description: "Album art, track and artist, with back, play/pause and skip.",
  keywords: ["music", "spotify", "player", "song", "track", "album", "controls", "media"],
  icon: Music,
  size: "xl",
  width: ({ format }, height, spacing) => {
    if (format === "mini") return height;
    if (format === "compact") return tileWidth("l", height, spacing);
    return undefined;
  },
  Tile(props) {
    const { format } = props.config;
    const Tile = format === "compact" ? CompactTile : format === "bar" ? BarTile : format === "mini" ? MiniTile : NowPlayingTile;
    return <Tile {...props} />;
  },
  Card: lazyPart(() => import("../NowPlayingCard").then(m => m.NowPlayingCard)),
  Editor: lazyPart(() => import("../NowPlayingCard").then(m => m.PlayerEditor)),
  cardSize: { width: 320 },
  defaultConfig: { albumAccent: false, format: "normal" },
});
