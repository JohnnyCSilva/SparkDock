import { useEffect, useState } from "react";
import { Download, RefreshCw, RotateCw } from "lucide-react";
import { call } from "../../core/backend";
import { getStored, setStored } from "../../core/store";
import { Button, Toggle } from "../../ui/controls";
import { Group, Row } from "../parts";
import { AUTO_UPDATE_KEY, checkForUpdate, installUpdate, useUpdateStatus, type UpdateStatus } from "../updates";

function describe(s: UpdateStatus | null, auto: boolean): string {
  if (!s) return "…";
  switch (s.state) {
    case "checking":
      return "Checking for updates…";
    case "downloading":
      return s.progress != null ? `Downloading ${s.version ?? ""} · ${Math.round(s.progress * 100)}%` : `Downloading ${s.version ?? ""}…`;
    case "ready":
      return `SparkDock ${s.version ?? ""} is ready. Restart to update.`;
    case "installing":
      return "Installing the update…";
    case "error":
      return "The last check didn't work. SparkDock tries again later.";
    case "unavailable":
      return "This build can't update itself. Download new versions from GitHub.";
    default:
      return auto ? "You have the latest version. SparkDock checks every few hours." : "Automatic updates are off.";
  }
}

/** Settings > About: automatic updates, the pending update and its notes. */
export function UpdatesGroup() {
  const status = useUpdateStatus();
  const [auto, setAuto] = useState(() => getStored<boolean>(AUTO_UPDATE_KEY, true));
  const [busy, setBusy] = useState(false);
  const unavailable = status?.state === "unavailable";
  const ready = status?.state === "ready";
  const working = status?.state === "checking" || status?.state === "downloading" || status?.state === "installing";

  return (
    <Group title="Updates" footer="SparkDock asks GitHub for a newer version; nothing about you is sent. Updates are signed and checked before they install.">
      <Row label="Automatic updates" description="Download new versions in the background. They install when you restart SparkDock.">
        <Toggle
          checked={auto && !unavailable}
          disabled={unavailable}
          label="Automatic updates"
          onChange={(v) => {
            setAuto(v);
            setStored(AUTO_UPDATE_KEY, v);
            call("app", "update_auto_set", { enabled: v }).catch(() => {});
          }}
        />
      </Row>
      <Row label={`Version ${status?.current ?? "…"}`} description={describe(status, auto)}>
        {ready ? (
          <Button size="sm" variant="primary" icon={RotateCw} onClick={() => void installUpdate()}>
            Restart and update
          </Button>
        ) : (
          <Button
            size="sm"
            icon={RefreshCw}
            disabled={unavailable || working || busy}
            onClick={() => {
              setBusy(true);
              checkForUpdate()
                .catch(() => {})
                .finally(() => setBusy(false));
            }}
          >
            Check for updates
          </Button>
        )}
      </Row>
      {(ready || status?.state === "downloading") && status?.notes && (
        <div className="mx-3.5 mb-3 rounded-lg bg-input p-3">
          <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-fg">
            <Download size={13} />
            {`What's new in ${status.version}`}
          </div>
          <Notes text={status.notes} />
        </div>
      )}
    </Group>
  );
}

interface Release {
  version: string;
  lines: string[];
}

/** "## 0.1.8" sections of CHANGELOG.md, newest first; bullets joined across wrapped lines. */
export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  let cur: Release | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const head = /^##\s+(.+?)\s*$/.exec(raw);
    if (head) {
      cur = { version: head[1], lines: [] };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("- ")) cur.lines.push(line.slice(2));
    else if (cur.lines.length) cur.lines[cur.lines.length - 1] += ` ${line}`;
  }
  return out;
}

function Notes({ text }: { text: string }) {
  const lines = text
    .split(/\r?\n(?=- )/)
    .map((l) => l.replace(/^- /, "").replace(/\s*\r?\n\s*/g, " ").trim())
    .filter(Boolean);
  return (
    <ul className="list-disc space-y-1 pl-4 text-[12px] leading-snug text-dim">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

/** Settings > About: what changed in each version (CHANGELOG.md, loaded on demand). */
export function ChangelogGroup() {
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    import("../../../CHANGELOG.md?raw")
      .then((m) => {
        if (!alive) return;
        const list = parseChangelog(m.default);
        setReleases(list);
        setOpen(list[0]?.version ?? null);
      })
      .catch(() => alive && setReleases([]));
    return () => {
      alive = false;
    };
  }, []);
  if (!releases || releases.length === 0) return null;
  return (
    <Group title="What's new">
      {releases.slice(0, 8).map((r) => (
        <div key={r.version}>
          <Row label={`Version ${r.version}`}>
            <Button size="sm" variant="ghost" onClick={() => setOpen(open === r.version ? null : r.version)}>
              {open === r.version ? "Hide" : "Show"}
            </Button>
          </Row>
          {open === r.version && (
            <ul className="mx-3.5 mb-3 list-disc space-y-1 rounded-lg bg-input py-3 pr-3 pl-7 text-[12px] leading-snug text-dim">
              {r.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </Group>
  );
}
