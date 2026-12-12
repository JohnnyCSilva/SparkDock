import changelog from "../../../CHANGELOG.md?raw";
import conf from "../../../src-tauri/tauri.conf.json";
import { describe, expect, it } from "vitest";
import { parseChangelog } from "./UpdatesGroup";

describe("parseChangelog", () => {
  it("splits versions and joins wrapped bullets", () => {
    const md = "# Changelog\n\n## 0.1.8\n\n- One\n  continued.\n- Two\n\n## 0.1.7\n\n- Old\n";
    expect(parseChangelog(md)).toEqual([
      { version: "0.1.8", lines: ["One continued.", "Two"] },
      { version: "0.1.7", lines: ["Old"] },
    ]);
  });

  it("reads the real CHANGELOG.md, newest first, matching the app version", () => {
    const releases = parseChangelog(changelog);
    const version = conf.version;
    expect(releases[0].version).toBe(version);
    expect(releases[0].lines.length).toBeGreaterThan(0);
  });
});
