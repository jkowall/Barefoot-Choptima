// Checks a release tag against package.json and CHANGELOG.md, then prints that version's changelog section.
// The release workflow runs it: node scripts/release-notes.mjs v0.1.0 > release-notes.md
// See documentation/releasing.md.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RELEASE_HEADING = /^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})$/;

/** Returns the version a tag names, after checking it is v plus a version that equals package.json's. */
export function versionFromTag(tag, packageVersion) {
  const version = tag.startsWith("v") ? tag.slice(1) : "";
  if (!VERSION.test(version)) throw new Error(`Tag ${tag} is not "v" followed by a version such as 1.2.3.`);
  if (version !== packageVersion) throw new Error(`Tag ${tag} does not match the package.json version ${packageVersion}.`);
  return version;
}

function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

function isRealDate(text) {
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

/**
 * Checks the changelog's version headings (Keep a Changelog 1.1.0): "## [Unreleased]" first, then
 * "## [x.y.z] - YYYY-MM-DD" for each release, newest first, with real dates. Returns the released versions.
 */
export function checkChangelog(changelog) {
  const headings = changelog.split(/\r?\n/).filter((line) => line.startsWith("## "));
  if (headings[0] !== "## [Unreleased]") throw new Error('CHANGELOG.md must open with a "## [Unreleased]" section.');
  const versions = [];
  for (const heading of headings.slice(1)) {
    const match = RELEASE_HEADING.exec(heading);
    if (match === null) throw new Error(`CHANGELOG.md heading "${heading}" is not "## [x.y.z] - YYYY-MM-DD".`);
    const [, version, date] = match;
    if (!VERSION.test(version)) throw new Error(`CHANGELOG.md version ${version} is not a version such as 1.2.3.`);
    if (!isRealDate(date)) throw new Error(`CHANGELOG.md date ${date} for ${version} is not a real date.`);
    const previous = versions.at(-1);
    if (previous !== undefined && compareVersions(previous, version) <= 0) {
      throw new Error(`CHANGELOG.md lists ${version} after ${previous}; releases go newest first.`);
    }
    versions.push(version);
  }
  return versions;
}

/** Returns the body of a version's changelog section, without its heading or the link definitions after it. */
export function releaseSection(changelog, version) {
  checkChangelog(changelog);
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}] - `));
  if (start === -1) throw new Error(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" section.`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  const body = lines
    .slice(start + 1, next === -1 ? lines.length : next)
    .filter((line) => !/^\[[^\]]+\]: \S+$/.test(line))
    .join("\n")
    .trim();
  if (body === "") throw new Error(`CHANGELOG.md section ${version} is empty.`);
  return `${body}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  try {
    const tag = process.argv[2] ?? "";
    const { version: packageVersion } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
    const version = versionFromTag(tag, packageVersion);
    process.stdout.write(releaseSection(readFileSync(new URL("CHANGELOG.md", root), "utf8"), version));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
