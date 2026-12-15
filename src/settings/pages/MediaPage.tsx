import { Disc3, Pause, SkipForward } from "lucide-react";
import { menuBackground, menuTint, PLAYER_IDS, playerColour } from "../../appearance/player";
import { useTopic } from "../../core/backend";
import { useDock } from "../../dock/layout";
import { Toggle } from "../../ui/controls";
import type { NowPlaying } from "../../widgets/media/types";
import { updateAppearance, useAppearancePrefs } from "../keys";
import { Group, Row } from "../parts";

export function MediaPage() {
  const prefs = useAppearancePrefs();
  const legacy = useDock((s) => s.instances.some((i) => PLAYER_IDS.has(i.widgetId) && i.config?.albumAccent === true));
  const enabled = prefs.playerColour ?? legacy;
  const menu = menuTint(prefs);
  return (
    <>
      <Group title="Player" className="mb-3">
        <Row label="Album cover colour in the player" description="Use the current cover when the player shares it with Windows.">
          <Toggle label="Album cover colour in the player" checked={enabled} onChange={(v) => updateAppearance({ playerColour: v })} />
        </Row>
        {enabled && (
          <Row label="Taskbar player">
            <Toggle label="Taskbar player" checked={prefs.playerTile} onChange={(v) => updateAppearance({ playerColour: true, playerTile: v, playerMenu: menu })} />
          </Row>
        )}
        {enabled && (
          <Row label="Context menu" info="Applies to playback controls and the player’s right-click menu.">
            <Toggle label="Context menu" checked={menu} onChange={(v) => updateAppearance({ playerColour: true, playerMenu: v })} />
          </Row>
        )}
        {menu && (
          <Row label="Gradient menu" info="Turn off for a solid colour.">
            <Toggle label="Gradient menu" checked={prefs.playerGradient} onChange={(v) => updateAppearance({ playerGradient: v })} />
          </Row>
        )}
      </Group>
      {enabled && <PlayerPreview tile={prefs.playerTile} menu={menu} gradient={prefs.playerGradient} />}
      <Group title="Accent colour">
        <Row label="Album art accent" description="Use the cover colour for highlights throughout SparkDock.">
          <Toggle label="Album art accent" checked={prefs.albumArtAccent} onChange={(v) => updateAppearance({ albumArtAccent: v })} />
        </Row>
      </Group>
    </>
  );
}

function PlayerPreview({ tile, menu, gradient }: { tile: boolean; menu: boolean; gradient: boolean }) {
  const track = useTopic<NowPlaying>("media", "now_playing");
  const colour = playerColour(track) ?? "#b36bdf";
  const cover = track?.active && track.cover;
  return (
    <Group title="Preview" className="mb-3">
      <div className="flex flex-wrap items-end justify-center gap-x-8 gap-y-2 p-3" aria-hidden>
        {[false, true].map((panel) => (
          <div key={String(panel)} className="flex flex-col items-center gap-1">
            <div
              className="flex w-44 items-center gap-2 rounded-xl border border-card-line px-2.5 text-fg shadow-sm"
              style={{
                height: panel ? 58 : 46,
                background: panel ? (menu ? menuBackground(colour, gradient) : "var(--g-card)") :
                  tile ? `color-mix(in srgb, ${colour} 26%, var(--g-tile))` : "var(--g-tile)",
              }}
            >
              {cover ? <img src={cover} alt="" className="size-8 rounded-md object-cover" /> :
                <Disc3 size={32} className="rounded-md p-1 text-white" style={{ background: colour }} />}
              <span className="flex flex-1 flex-col gap-1">
                <span className="h-1 rounded-full bg-fg/70" />
                <span className="h-1 w-2/3 rounded-full bg-dim/50" />
              </span>
              <Pause size={14} fill="currentColor" />
              <SkipForward size={14} fill="currentColor" />
            </div>
            <span className="text-[11px] text-dim">{panel ? "Context menu" : "Taskbar player"}</span>
          </div>
        ))}
      </div>
    </Group>
  );
}
