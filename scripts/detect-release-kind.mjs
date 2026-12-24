// Decide whether a release only changes the web bundle ("web") or also the Tauri shell ("full").
// stdout: "web" | "full" (consumed by CI). Diagnostics go to stderr.
import { execSync } from "node:child_process";

// Only paths that affect the web bundle. Anything not listed is treated as a shell change.
const WEB_ONLY = [
  /^apps\/desktop-web\//,
  /^packages\/(ui|shared|core-contracts)\//,
  /^release-notes\//,
  /^docs\//,
  /^pnpm-lock\.yaml$/,
  /^package\.json$/, // only the version field may change, checked below
];

const sh = (c) => execSync(c, { encoding: "utf8" }).trim();

const lastFull = sh('git tag --list "v[0-9]*.[0-9]*.[0-9]*" --sort=-v:refname').split("\n")[0];
if (!lastFull) {
  console.error("no full-release tag found, treating as full");
  console.log("full");
  process.exit(0);
}

const files = sh(`git diff --name-only ${lastFull}...HEAD`).split("\n").filter(Boolean);
const shellFiles = files.filter((f) => !WEB_ONLY.some((re) => re.test(f)));

if (files.includes("package.json")) {
  const a = JSON.parse(sh(`git show ${lastFull}:package.json`));
  const b = JSON.parse(sh("git show HEAD:package.json"));
  delete a.version;
  delete b.version;
  if (JSON.stringify(a) !== JSON.stringify(b)) shellFiles.push("package.json");
}

const kind = shellFiles.length ? "full" : "web";
console.error(`base=${lastFull} kind=${kind}`);
if (shellFiles.length) console.error(`shell changes:\n${shellFiles.join("\n")}`);
// minShell for a web release = version of the last full release.
console.error(`minShell=${lastFull.replace(/^v/, "")}`);
console.log(kind);
