# Releasing BKB

Status: plan approved by the owner on 2026-11-27. Tasks BKB-191 to BKB-198 in
[TODO.md](../TODO.md) track the work; this page becomes the runbook as each part lands.
Packaging itself (BKB-058) is part of this plan. The owner's S11 hold still applies to
BKB-053 to BKB-057, BKB-059 and BKB-060.

## Decisions

| Topic         | Decision                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Repository    | `https://github.com/bobbyecho/bkb`, public                                                                                               |
| License       | MIT, `Copyright (c) 2026 Bobby Echo Prasetyo`                                                                                            |
| First version | `1.0.0`; one version for the app and every published package                                                                             |
| npm scope     | `@bkbdev`: `@bkbdev/core`, `@bkbdev/cli`, `@bkbdev/plugin-renders`, `@bkbdev/plugin-zustand`, `@bkbdev/plugin-react-query`               |
| CLI command   | stays `bkb` (`bin`), so `npx @bkbdev/cli init` and `bkb init` both work                                                                  |
| Internal      | `@bkb/protocol`, `@bkb/agent`, `@bkb/desktop` keep their names: they are private and never published                                     |
| Platforms     | macOS 13 or later only: Apple Silicon (`arm64`) and Intel (`x64`). Windows and Linux are not supported, so no artifact is built for them |
| macOS app ID  | `dev.bkb.desktop`                                                                                                                        |
| Where to run  | the owner's Mac through one script; no GitHub Actions release workflow yet (`check.yml` keeps running the checks)                        |

## Version source

`version` in the root `package.json` is the only source. The release script copies it into
every workspace `package.json`, so the app, SDK, CLI and plugins never disagree.

## The release script

`pnpm release` is interactive. Each step stops on failure and can be resumed.

1. **Preflight:** clean working tree, on `main`, equal to `origin/main`; `gh auth status`;
   `npm whoami` is a member of `bkbdev`; the Developer ID identity and the notarization
   profile exist; `pnpm check` passes.
2. **Recommended version** from the commits since the last `v*` tag, read as Conventional
   Commits: `!` or `BREAKING CHANGE` is major, `feat` is minor, `fix`, `perf` and
   `refactor` are patch, and a commit that is not conventional counts as a patch and is flagged.
   Only `docs`, `test`, `chore`, `style`, `ci` or `build` commits warns that nothing needs
   releasing and offers a patch. After a pre-release tag the offer is to release it as it is. The first release has no previous tag and is offered as `1.0.0`.
3. **Prompt:** shows the last tag, the commits grouped, and the recommendation. Enter accepts
   it; `major`, `minor` or `patch` picks a bump; any semantic version can be typed. A version
   must be valid, greater than the last tag, and not an existing tag. A pre-release
   (`1.1.0-beta.1`) becomes a GitHub pre-release and is published to npm with `--tag next`.
4. **Release notes** are generated from the commits (Features, Fixes, Performance, Other, with
   BKB IDs), added to `CHANGELOG.md`, and opened in `$EDITOR` before anything is committed. The
   `1.0.0` notes are written by hand: they describe the product, not 160 commits.
5. **Version commit and tag:** `chore(release): vX.Y.Z` and an annotated `vX.Y.Z` tag.
6. **Artifacts** (below) and `SHA256SUMS.txt`, then a summary and a final confirmation.
7. **Publish** (below).

`pnpm release:next` prints the recommendation and changes nothing; `--notes` also prints the draft notes and `--choose` runs the version prompt (a terminal is required) and prints what would be released. `pnpm release --dry-run`
does everything except pushing and publishing. The pure parts (commit parsing, bump
recommendation, version validation, note rendering) have unit tests.

## Artifacts

| File                                            | Made by                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------ |
| `BKB-X.Y.Z-arm64.dmg`, `…-x64.dmg`              | electron-builder, hardened runtime, Developer ID signing, notarization, staple |
| `bkbdev-core-X.Y.Z.tgz`, `bkbdev-cli-X.Y.Z.tgz` | `pnpm pack`                                                                    |
| `SHA256SUMS.txt`                                | the script                                                                     |

The `darwin-process` Swift helper is compiled for each architecture and signed with the app.
App Sandbox stays off because BKB runs `adb`, `xcrun`, Gradle and the user's Node. Each DMG
is checked with `codesign --verify --deep --strict` and `spctl --assess` before upload.
Auto-update is out of scope for 1.0.0.

## Publish order

1. Create a **draft** GitHub release with the notes and artifacts (`gh release create --draft --verify-tag`).
2. `npm publish --access public` in order: `core`, the plugins, `cli`. A version already on npm
   is skipped, so a retry after a failure is safe. An npm version can never be reused, so
   `npm publish --dry-run` and `npm pack` are checked first.
3. Push the commit and the tag, then publish the draft.

The script never publishes without the final confirmation.

## Credentials

Nothing secret goes into the repository or into a chat. The script uses what is already on
the machine:

| Need               | One-time setup                                                                 |
| ------------------ | ------------------------------------------------------------------------------ |
| npm                | `npm login`; with 2FA the script passes npm's one-time-password prompt through |
| GitHub             | `gh auth login`                                                                |
| Apple signing      | the Developer ID Application certificate in the login Keychain                 |
| Apple notarization | `xcrun notarytool store-credentials <profile>`                                 |

A future CI release would use a granular npm automation token and Apple API key stored as
GitHub Secrets.

## Before the first push

- [x] `LICENSE` (MIT) and an end-user README.
- [x] History scanned for credentials with grep patterns (cloud and VCS tokens, private keys,
      JWTs, password-like fields): nothing found. `gitleaks` was not installed; run it once
      before pushing.
- Evidence files in `compatibility/` and two plan documents contain the author's local
  `/Users/…` paths. They are captured data and stay as they are.
- Other repositories the owner works with are the owner's to clean up; BKB does not touch them.

## Rehearsal

Before the first real release, run the whole script against a private throwaway repository
and `npm publish --dry-run`, install the DMG on a Mac that has never run BKB, and run
`npx @bkbdev/cli init` from the packed tarballs.
