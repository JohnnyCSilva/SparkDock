#!/usr/bin/env node
// Writes src-tauri/target/release/bundle/latest.json for the automatic updater
// (src-tauri/src/services/core/update.rs): the version from tauri.conf.json, its notes from
// CHANGELOG.md ("## <version>"), and the signed NSIS installer. Attach latest.json, the setup
// .exe and nothing else to the GitHub release: SparkDock reads
// releases/latest/download/latest.json and downloads the installer from the same release.
//
// Usage: node scripts/updater-manifest.mjs   (after a build with createUpdaterArtifacts)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "JohnnyCSilva/SparkDock";
const root = fileURLToPath(new URL("..", import.meta.url));
const conf = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const version = conf.version;
const name = `${conf.productName}_${version}_x64-setup.exe`;
const bundle = join(root, "src-tauri/target/release/bundle");
const exe = join(bundle, "nsis", name);
const sig = `${exe}.sig`;

if (!existsSync(exe) || !existsSync(sig)) {
  console.error(`updater-manifest: ${name} or its .sig is missing (build with the signing key and createUpdaterArtifacts).`);
  process.exit(1);
}

/** The bullets under "## <version>" in CHANGELOG.md, as Markdown. */
function notesFor(v) {
  const md = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `## ${v}`);
  if (start < 0) return "";
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith("## ")) break;
    out.push(l);
  }
  return out.join("\n").trim();
}

const notes = notesFor(version);
if (!notes) console.warn(`updater-manifest: CHANGELOG.md has no "## ${version}" section; the update has no notes.`);

const entry = {
  signature: readFileSync(sig, "utf8").trim(),
  url: `https://github.com/${REPO}/releases/latest/download/${name}`,
};
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": entry, "windows-x86_64-nsis": entry },
};
writeFileSync(join(bundle, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`updater-manifest: latest.json for ${version} (${name})`);
