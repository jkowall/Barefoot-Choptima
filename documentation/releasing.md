# How releases work

Barefoot Choptima has one release version for the app, and separate version numbers inside it for the things a diver's records depend on. This page says what each one means and how a release is made.

## The app version

- `version` in `package.json`. The app shows it in Settings, under About, and this site shows it in the navigation bar.
- It follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html), and stays below 1.0 until the store release. 0.1.0 is the first public web release. Until 1.0, a minor version adds or changes features and a patch version only fixes. 1.0.0 is the store release, phase 5 of the [roadmap](../ROADMAP.md).
- From 1.0.0, a major version marks a change that needs a diver to act, such as an export from an older version that no longer imports.
- The version changes only in a release. Work between releases collects under `Unreleased` in the changelog.

## Versions inside the app

| Version | Where it is set | Raised when |
| --- | --- | --- |
| List structure, per list | `structureVersion` in `src/checklists/` | A step, field, value, range, timer, source, or mark of origin changes |
| Step text, per list and text pack | `textVersion` in `src/checklists/text/` | Any step wording changes |
| Step notes | `notesVersion` in `src/checklists/notes/` | A note, a source, or the place a note attaches changes |
| Alert wording | `ALERT_WORDING_VERSION` in `src/engine/alertWording.ts` | Any cell or range alert wording changes. Past runs show their flags in the current wording |
| Unofficial notice | `NOTICE_VERSION` in `src/app/words.ts` | The notice changes. Every diver then acknowledges it again at first run |
| Database | `DATABASE_VERSION` in `src/storage/schema.ts` | The IndexedDB stores change. The migration ships in the same change |
| Record format | `RECORD_VERSION` in `src/storage/schema.ts` | The shape of a stored record changes |
| Export file | `EXPORT_VERSION` in `src/storage/types.ts` | The shape of the export document changes |

The list and text versions are pinned by hash in `src/checklists/manifest.ts`, which is append-only. A run records the content version and text pack it was run against, and a released version is never edited or removed, so an old run is still shown as it was run. [Checklist content](checklist-content.md) and [step notes](step-notes.md) have the details, and AGENTS.md has the rules: any change to wording, a value, alert wording, or a note raises its version in the same change and needs the owner's proofread before release.

Content reaches divers only in an app release. The changelog gives each content change its own line, naming the list, the generation, and the new version.

## The changelog

[CHANGELOG.md](../CHANGELOG.md) follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/):

- `## [Unreleased]` comes first and collects changes as they land.
- Each release is `## [x.y.z] - YYYY-MM-DD`, newest first.
- Entries sit under `### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, or `### Security`, written for a diver.
- Link definitions at the bottom point each version at its comparison on GitHub.

A unit test checks these headings, and the release workflow refuses a tag whose version has no section.

## Making a release

1. Check `main`: CI and the documentation build are green.
2. Get the owner's sign-offs: the proofread of every content or notes version that changed, and screenshots of changed screens.
3. On a branch, set the release version with `npm version x.y.z --no-git-tag-version`, which updates `package.json` and `package-lock.json`. The first release skips this, because `package.json` already says 0.1.0. In `CHANGELOG.md`, move the `Unreleased` entries under `## [0.1.0] - YYYY-MM-DD`, leave an empty `Unreleased` section above it, and update the link definitions. Open a pull request, and merge it once its checks pass.
4. Tag the merge commit with a signed tag and push the tag:

   ```bash
   git switch main
   git pull
   git tag -s v0.1.0 -m "Barefoot Choptima 0.1.0"
   git push origin v0.1.0
   ```

5. The [release workflow](../.github/workflows/release.yml) first checks the tag's signature. It refuses a lightweight tag, an unsigned tag, and a tag signed by any key other than a GPG key or SSH signing key registered on the repository owner's GitHub account, so the key that signs the tag must be added there. It then checks that the tagged commit is on `main`, that the tag matches `package.json`, and that `CHANGELOG.md` has a dated section for it. It runs `npm run check`, then publishes the GitHub release with that section as its notes. The workflow runs as it stands at the tagged commit, so the signature check catches a tag made by mistake; it does not stop someone who can push to `main` and change the workflow.

## After the first release: restoring the app link

Until the first release is deployed, this site says what the first release will include and marks the app link as not live. When the app is deployed (the owner connects Workers Builds, see [deployment](deployment.md)), restore these in the same pull request or a follow-up:

1. In `documentation/.vitepress/config.mts`, set `APP_LIVE` to `true`, which brings back the "Open the app" item in the navigation bar.
2. In `documentation/index.md`, replace the hero action "Web app, not live until the first release" with "Open the app", linking to https://choptima.barefootdive.app/, and change the tagline and the "Where to start" paragraph to say the web app is live.
3. In `documentation/features.md`, `documentation/guide/getting-started.md`, and `README.md`, change "will include" and "not live yet" wording to the present tense, and point the support page link in the getting started guide at the live page.
4. Run `npm run docs:build`, and check that no page still says the app is unreleased.

## What deploys, and when

| What | How | When |
| --- | --- | --- |
| The web app at choptima.barefootdive.app | Cloudflare Workers Builds ([deployment](deployment.md)) | Each push to `main` |
| This site | GitHub Pages, through the docs workflow | Each push to `main` |
| The GitHub release | The release workflow | Each signed version tag |

The app and this site therefore change with every merge to `main`, before a release is tagged, and a release is live when its pull request merges. The tag records which commit that was.
