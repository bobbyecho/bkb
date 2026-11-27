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

`pnpm release` is interactive. Its state is saved after every step in
`.bkb-local/release/state.json`, so a failure is continued with `pnpm release --resume` and a
change of mind with `pnpm release --discard`.

1. **Preflight:** clean working tree, on `main`, `origin` is `github.com/bobbyecho/bkb`,
   `origin/main` is an ancestor of `HEAD` (or does not exist), `gh` and `npm` are logged in.
   Every problem is reported at once.
2. **Checks:** `pnpm check`, `pnpm test:sdk` and `pnpm test:cli-node14` (the packed SDK and CLI
   are what goes to npm).
3. **Recommended version** from the commits since the last `v*` tag, read as Conventional
   Commits: `!` or `BREAKING CHANGE` is major, `feat` is minor, `fix`, `perf` and
   `refactor` are patch, and a commit that is not conventional counts as a patch and is flagged.
   Only `docs`, `test`, `chore`, `style`, `ci` or `build` commits warns that nothing needs
   releasing and offers a patch. After a pre-release tag the offer is to release it as it is. The
   first release has no previous tag and is offered as `1.0.0`.
4. **Prompt:** shows the last tag, the commits grouped, and the recommendation. Enter accepts
   it; `major`, `minor` or `patch` picks a bump; any semantic version can be typed. A version
   must be valid, greater than the last tag, and not an existing tag. A pre-release
   (`1.1.0-beta.1`) becomes a GitHub pre-release and is published to npm with `--tag next`.
5. **Release notes** are generated from the commits (Features, Fixes, Performance, Other, with
   BKB IDs) and opened in `$VISUAL`/`$EDITOR` (`--no-edit` skips it). The `1.0.0` notes are a
   hand-edited draft: they describe the product, not 160 commits.
6. **Prepare:** versions synced, `CHANGELOG.md` updated, `chore(release): vX.Y.Z` committed and an
   annotated `vX.Y.Z` tag made. Nothing has left this Mac yet.
7. **Artifacts:** `pnpm build`, `pnpm package:mac` (signed and notarized), the five npm tarballs
   with `pnpm pack`, and `SHA256SUMS.txt`, all in `.bkb-local/release/<version>/`.
8. **Confirmation:** a summary of what will happen, and the owner types the version back. Anything
   else stops here with nothing published.
9. **Push** `main` and the tag, **draft** a GitHub release with the notes and every artifact
   (`gh release create --draft --verify-tag`), **publish to npm**, then make the release public.

| Flag            | Effect                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--dry-run`     | Everything up to artifacts, `npm publish --dry-run` for each package, then the release commit and tag are undone. Nothing is pushed or published. |
| `--unsigned`    | Unsigned apps. Implies `--dry-run`: an unsigned release is never published.                                                                       |
| `--resume`      | Continue the release in progress, skipping what is done (down to each npm package).                                                               |
| `--discard`     | Abandon it: the local release commit and tag go. Refused once the release was pushed.                                                             |
| `--skip-checks` | Skip step 2, for rehearsals.                                                                                                                      |
| `--no-edit`     | Do not open the notes in an editor.                                                                                                               |

`pnpm release:next` prints the recommendation and changes nothing; `--notes` also prints the draft
notes and `--choose` runs the version prompt (a terminal is required) and prints what would be
released. The order of the steps, the skips, the dry run and the resume are tested with fake
git, GitHub and npm ports in `tests/release-run.test.ts`.

## Artifacts

| File                                                                  | Made by                                                                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BKB-X.Y.Z-arm64.dmg`, `…-x64.dmg`                                    | `pnpm package:mac`: electron-builder, hardened runtime, Developer ID signing, notarization, staple ([DISTRIBUTION.md](DISTRIBUTION.md#packaging)) |
| `bkbdev-core-X.Y.Z.tgz`, `bkbdev-cli-X.Y.Z.tgz` and the three plugins | `pnpm pack`; the same files are published to npm                                                                                                  |
| `SHA256SUMS.txt`                                                      | the script (`shasum -a 256 -c SHA256SUMS.txt`)                                                                                                    |

The `darwin-process` Swift helper is compiled for both architectures and signed with the app.
App Sandbox stays off because BKB runs `adb`, `xcrun`, Gradle and the user's Node. Each DMG is
checked with `codesign --verify --deep --strict` and `spctl --assess` before upload. Auto-update
is out of scope for 1.0.0.

## Publish order

The steps that reach outside this Mac come last, after everything that can fail locally has passed
and the owner has confirmed:

1. Push `main` and the tag. This is reversible by hand (delete the tag).
2. Create a **draft** GitHub release with the notes and artifacts. A draft is invisible to
   everyone else, and a retry replaces its files.
3. `npm publish --access public` in order: `core`, the three plugins, `cli`, from the tarballs that
   are attached to the release. A version already on npm is skipped, so a retry is safe, and each
   package done is remembered. **An npm version can never be reused**, which is why the dry run and
   the confirmation come first.
4. Make the release public.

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
- `origin/main` already holds GitHub's own first commit (a license-only tree with no shared
  history). `pnpm release` refuses to start until `origin/main` is part of this branch. The
  non-destructive way: `git merge --allow-unrelated-histories -s ours origin/main` (keeps this
  tree exactly, adds one merge commit); the alternative is a one-time `git push --force`.
- The published CLI manifest still lists the private `@bkb/protocol` under `devDependencies`
  (consumers never install devDependencies, but the name shows on npm).

## Rehearsal

Before the first real release, run the whole script against a private throwaway repository
and `npm publish --dry-run`, install the DMG on a Mac that has never run BKB, and run
`npx @bkbdev/cli init` from the packed tarballs.
