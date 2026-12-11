import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
import { useService } from "../../../core/backend";
import type { CardProps } from "../../../core/widget";
import { CardFrame, Toggle, cx } from "../../../ui";
import type { ToggleState } from "../shared/types";
import { ALL_CONTROLS, chosenButtons, controlInfo, MAX_BUTTONS, type ControlId, type ControlsConfig } from "./shared";

/** Choose the tile's buttons and their order. Switches this PC doesn't have are left out. */
export function Customize({ config, setConfig }: CardProps<ControlsConfig>) {
  const toggles = useService<ToggleState>("system", "toggles_state");
  const chosen = chosenButtons(config);
  const rest = ALL_CONTROLS.filter((id) => !chosen.includes(id) && controlInfo(id, toggles.data).available);
  const full = chosen.length >= MAX_BUTTONS;

  const save = (next: ControlId[]) => setConfig({ buttons: next });
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= chosen.length) return;
    const next = [...chosen];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };

  return (
    <CardFrame title="Controls" subtitle={`${chosen.length} of ${MAX_BUTTONS} buttons`} icon={SlidersHorizontal}>
      <div className="-mx-1 flex flex-col">
        {chosen.map((id, i) => (
          <Row key={id} id={id} state={toggles.data} on onChange={() => save(chosen.filter((b) => b !== id))} disabled={chosen.length <= 1}>
            <button type="button" className="g-press grid h-6 w-6 place-items-center rounded-md text-dim hover:bg-hover disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up" title="Move up">
              <ChevronUp size={14} />
            </button>
            <button
              type="button"
              className="g-press grid h-6 w-6 place-items-center rounded-md text-dim hover:bg-hover disabled:opacity-30"
              disabled={i === chosen.length - 1}
              onClick={() => move(i, 1)}
              aria-label="Move down"
              title="Move down"
            >
              <ChevronDown size={14} />
            </button>
          </Row>
        ))}
        {rest.length > 0 && <div className="mx-1 my-1.5 border-t border-line" />}
        {rest.map((id) => (
          <Row key={id} id={id} state={toggles.data} on={false} onChange={() => save([...chosen, id])} disabled={full} />
        ))}
      </div>
      {full && <div className="mt-2 text-[11.5px] text-dim">Up to {MAX_BUTTONS} buttons. Turn one off to add another.</div>}
    </CardFrame>
  );
}

function Row({
  id,
  state,
  on,
  onChange,
  disabled,
  children,
}: {
  id: ControlId;
  state: ToggleState | undefined;
  on: boolean;
  onChange: () => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  const info = controlInfo(id, state);
  return (
    <div className={cx("flex items-center gap-2 rounded-lg px-1 py-1", !on && "opacity-80")}>
      <info.icon size={15} className={on ? "text-accent" : "text-dim"} />
      <span className="min-w-0 flex-1 truncate text-[12.5px]">{info.label}</span>
      {children}
      <Toggle checked={on} onChange={onChange} disabled={disabled} label={on ? `Remove ${info.label} from the tile` : `Put ${info.label} on the tile`} />
    </div>
  );
}
