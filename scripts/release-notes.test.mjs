import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkChangelog, releaseSection, versionFromTag } from "./release-notes.mjs";

const changelog = [
  "# Changelog",
  "",
  "## [Unreleased]",
  "",
  "### Added",
  "",
  "- Something not yet released.",
  "",
  "## [0.2.0] - 2027-02-01",
  "",
  "### Fixed",
  "",
  "- A fix.",
  "",
  "## [0.1.0] - 2026-12-31",
  "",
  "### Added",
  "",
  "- The first release.",
  "",
  "[Unreleased]: https://github.com/jkowall/Barefoot-Choptima/compare/v0.2.0...HEAD",
  "[0.2.0]: https://github.com/jkowall/Barefoot-Choptima/compare/v0.1.0...v0.2.0",
  "[0.1.0]: https://github.com/jkowall/Barefoot-Choptima/releases/tag/v0.1.0",
  "",
].join("\n");

describe("versionFromTag", () => {
  it("returns the version when the tag matches package.json", () => {
    expect(versionFromTag("v0.1.0", "0.1.0")).toBe("0.1.0");
  });

  it("refuses a tag without the v prefix or with a malformed version", () => {
    for (const tag of ["0.1.0", "v0.1", "v01.1.0", "v0.1.0-rc.1", "v", ""]) {
      expect(() => versionFromTag(tag, "0.1.0")).toThrow(/is not "v" followed by a version/);
    }
  });

  it("refuses a tag that differs from package.json", () => {
    expect(() => versionFromTag("v0.1.1", "0.1.0")).toThrow(/does not match the package.json version 0.1.0/);
  });
});

describe("checkChangelog", () => {
  it("returns the released versions, newest first", () => {
    expect(checkChangelog(changelog)).toEqual(["0.2.0", "0.1.0"]);
  });

  it("needs the Unreleased section first", () => {
    expect(() => checkChangelog("# Changelog\n\n## [0.1.0] - 2026-12-31\n")).toThrow(/must open with/);
    expect(() => checkChangelog("# Changelog\n")).toThrow(/must open with/);
  });

  it("refuses an undated, misnamed, or wrongly dated release heading", () => {
    for (const heading of ["## 0.1.0", "## [0.1.0]", "## [0.1.0] (unreleased)", "## [0.1.0] - 2026-02-30", "## [0.1] - 2026-12-31"]) {
      expect(() => checkChangelog(`## [Unreleased]\n\n${heading}\n`)).toThrow(/CHANGELOG.md/);
    }
  });

  it("refuses releases out of order or repeated", () => {
    expect(() => checkChangelog("## [Unreleased]\n## [0.1.0] - 2026-12-31\n## [0.2.0] - 2027-02-01\n")).toThrow(/newest first/);
    expect(() => checkChangelog("## [Unreleased]\n## [0.1.0] - 2026-12-31\n## [0.1.0] - 2026-12-31\n")).toThrow(/newest first/);
  });
});

describe("the project changelog", () => {
  it("follows the format the release workflow reads", () => {
    const text = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
    expect(() => checkChangelog(text)).not.toThrow();
  });
});

describe("releaseSection", () => {
  it("returns a middle section's body", () => {
    expect(releaseSection(changelog, "0.2.0")).toBe("### Fixed\n\n- A fix.\n");
  });

  it("leaves out the link definitions after the last section", () => {
    expect(releaseSection(changelog, "0.1.0")).toBe("### Added\n\n- The first release.\n");
  });

  it("refuses a version with no section, or an empty one", () => {
    expect(() => releaseSection(changelog, "0.3.0")).toThrow(/has no "## \[0.3.0\]/);
    expect(() => releaseSection("## [Unreleased]\n\n## [0.1.0] - 2026-12-31\n\n", "0.1.0")).toThrow(/is empty/);
  });
});
