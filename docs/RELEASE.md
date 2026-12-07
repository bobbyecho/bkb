# Releasing BKB

Status: the tooling is built and tested; nothing has been released yet. Tasks BKB-191 to
BKB-198 in [TODO.md](../TODO.md) track the work. Packaging itself (BKB-058) is part of this
plan; the owner's S11 hold still applies to BKB-053 to BKB-057, BKB-059 and BKB-060.

Start with [the first release](#the-first-release) for the order of things, and
[when something fails](#when-something-fails) when a release stops halfway.

## Decisions

| Topic         | Decision                                                                                                                                            |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repository    | `https://github.com/bobbyecho/bkb`, public                                                                                                          |
| License       | MIT, `Copyright (c) 2026 Bobby Echo Prasetyo`                                                                                                       |
| First version | `1.0.0`; one version for the app and every published package                                                                                        |
| npm scope     | `@bkbdev`: `@bkbdev/core`, `@bkbdev/cli`, `@bkbdev/plugin-renders`, `@bkbdev/plugin-zustand`, `@bkbdev/plugin-react-query`, `@bkbdev/plugin-sqlite` |
| CLI command   | stays `bkb` (`bin`), so `npx @bkbdev/cli init` and `bkb init` both work                                                                             |
| Internal      | `@bkb/protocol`, `@bkb/agent`, `@bkb/desktop` keep their names: they are private and never published                                                |
| Platforms     | macOS 13 or later only: Apple Silicon (`arm64`) and Intel (`x64`). Windows and Linux are not supported, so no artifact is built for them            |
| macOS app ID  | `dev.bkb.desktop`                                                                                                                                   |
| Where to run  | the owner's Mac through one script; no GitHub Actions release workflow yet (`check.yml` keeps running the checks)                                   |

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
   BKB IDs) and opened in `$VISUAL`/`$EDITOR`, else vim (vi without it: macOS `vi` reports an error after any
   mistyped command even when the notes were saved) (`--no-edit` skips it). The `1.0.0` notes are a
   hand-edited draft: they describe the product, not 160 commits.
6. **Prepare:** versions synced, `CHANGELOG.md` updated, `chore(release): vX.Y.Z` committed and an
   annotated `vX.Y.Z` tag made. Nothing has left this Mac yet.
7. **Artifacts:** `pnpm build`, `pnpm package:mac` (signed and notarized), the five npm tarballs
   with `pnpm pack`, and `SHA256SUMS.txt`, all in `.bkb-local/release/<version>/`.
8. **Confirmation:** a summary of what will happen, and the owner types the version back. Anything
   else stops here with nothing published.
9. **Push** `main` and the tag, **draft** a GitHub release with the notes and every artifact
   (`gh release create --draft --verify-tag`), **publish to npm**, then make the release public.

| Flag                    | Effect                                                                                                                                                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--dry-run`             | Everything up to artifacts, `npm publish --dry-run` for each package, then the release commit and tag are undone. Nothing is pushed or published.                                                                                                                       |
| `--unsigned`            | Unsigned apps. Implies `--dry-run`: an unsigned release is never published.                                                                                                                                                                                             |
| `--unnotarized`         | Apps with an ad-hoc signature (no Developer ID) that are published. For a release before the Developer ID certificate exists: the notes gain an "Opening BKB on macOS" section and the confirmation says the apps are not signed. Cannot be combined with `--unsigned`. |
| `--resume`              | Continue the release in progress, skipping what is done (down to each npm package).                                                                                                                                                                                     |
| `--discard`             | Abandon it: the local release commit and tag go. Refused once the release was pushed.                                                                                                                                                                                   |
| `--skip-checks`         | Skip step 2, for rehearsals.                                                                                                                                                                                                                                            |
| `--no-edit`             | Do not open the notes in an editor.                                                                                                                                                                                                                                     |
| `--rehearse owner/repo` | Release to a throwaway repository: GitHub steps real, npm only `--dry-run` ([Rehearsal](#rehearsal)). Refuses the real repository.                                                                                                                                      |

`pnpm release:next` prints the recommendation and changes nothing; `--notes` also prints the draft
notes and `--choose` runs the version prompt (a terminal is required) and prints what would be
released. The order of the steps, the skips, the dry run and the resume are tested with fake
git, GitHub and npm ports in `tests/release-run.test.ts`.

## Artifacts

| File                                                                  | Made by                                                                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BKB-arm64.dmg`, `BKB-x64.dmg`                                        | `pnpm package:mac`: electron-builder, hardened runtime, Developer ID signing, notarization, staple ([DISTRIBUTION.md](DISTRIBUTION.md#packaging)) |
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

| Need               | One-time setup                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm                | `npm login`; with 2FA the script passes npm's one-time-password prompt through. The account must be allowed to publish under `@bkbdev` (`npm org ls bkbdev`).                      |
| GitHub             | `gh auth login`                                                                                                                                                                    |
| Apple signing      | the **Developer ID Application** certificate in the login Keychain (an Apple Development certificate cannot sign for distribution; set `BKB_SIGN_IDENTITY` when there are several) |
| Apple notarization | `xcrun notarytool store-credentials bkb-notary` (the script reads the profile name from `BKB_NOTARY_PROFILE`)                                                                      |

A future CI release would use a granular npm automation token and Apple API key stored as
GitHub Secrets.

## The first release

In this order. Each step says how you know it worked.

1. **Reconcile `origin/main`.** GitHub created the repository with its own first commit (a
   license-only tree with no shared history), and `pnpm release` refuses to start until
   `origin/main` is part of this branch. Non-destructive: `git merge --allow-unrelated-histories
-s ours origin/main` keeps this tree exactly and adds one merge commit. The alternative is a
   one-time `git push --force`. _Done when:_ `git merge-base --is-ancestor origin/main HEAD` exits 0.
2. **Scan the history once more.** `brew install gitleaks`, then `gitleaks detect`. The grep scan
   already done found nothing; `gitleaks` is stricter. Evidence files in `compatibility/` and two
   plan documents contain the author's local `/Users/…` paths; they are captured data and stay.
3. **Apple** (skip it with `pnpm release --unnotarized`, which publishes unsigned apps; users then confirm the first open in System Settings > Privacy & Security). Create the Developer ID Application certificate (Xcode > Settings > Accounts >
   Manage Certificates), store the notary profile (`xcrun notarytool store-credentials
bkb-notary`), then `pnpm package:mac` and open the DMG on a Mac that has never run BKB.
   _Done when:_ the app opens without a Gatekeeper warning and `spctl --assess` accepts it.
4. **npm.** `npm login`, then `npm org ls bkbdev` lists you. The names `@bkbdev/core`, `@bkbdev/cli`
   and the three plugins must be free: `npm view @bkbdev/core` answers `E404`.
5. **Rehearse** ([below](#rehearsal)) until it ends with "Released".
6. **Release.** From `main`, clean, in the real repository: `pnpm release`. Take `1.0.0`, edit the
   notes (what BKB is, install, known limits), type `1.0.0` when asked.
7. **Check what users get.** Download the DMG from the Releases page (or `https://github.com/bobbyecho/bkb/releases/latest/download/BKB-arm64.dmg`) and open it; in a React Native
   app run `npx @bkbdev/cli init`; `npm view @bkbdev/core version` prints `1.0.0`;
   `shasum -a 256 -c SHA256SUMS.txt` is `OK` for every file.

## Every release

Land the work on `main` with Conventional Commit messages, then `pnpm release:next` shows what the
next version would be. `pnpm release` does the rest and asks once, at the end, before anything
leaves your Mac. Nothing else needs doing: the changelog, versions, tag, GitHub release and npm
packages all come from the script.

## Rehearsal

A rehearsal runs the real script against a throwaway GitHub repository, with the real signing and
notarization, and rehearses npm with `npm publish --dry-run`. It never touches the real repository
or the real npm packages. `--rehearse owner/repo` does exactly that: the GitHub steps are real,
npm only dry-runs.

```sh
gh repo create bobbyecho/bkb-rehearsal --private
git clone . ../bkb-rehearsal && cd ../bkb-rehearsal       # from your bkb checkout
git remote set-url origin https://github.com/bobbyecho/bkb-rehearsal.git
git push -u origin main
pnpm install --frozen-lockfile
pnpm release --rehearse bobbyecho/bkb-rehearsal
```

Check on GitHub that the private repository has the `chore(release): v1.0.0` commit, the `v1.0.0`
tag, and a public release with both DMGs, the five tarballs, `SHA256SUMS.txt` and the notes. Install
the DMG from it. Then `gh repo delete bobbyecho/bkb-rehearsal --yes`. `pnpm release --rehearse`
refuses the real repository, and a typo in a flag is an error, not a real release.
`pnpm release --dry-run` is the lighter rehearsal: no GitHub at all, and it undoes itself.

## When something fails

The state of a release is in `.bkb-local/release/state.json`. `pnpm release --resume` carries on
from the step that failed; nothing that finished is repeated, down to each npm package.

| It stopped at                     | State                                | Do                                                                                     |
| --------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------- |
| preflight, checks, version, notes | nothing changed                      | fix what it names and run `pnpm release` again                                         |
| build, signing or notarization    | release commit and tag exist locally | fix it and `--resume`, or `--discard` to remove the commit and tag                     |
| the confirmation                  | built, not pushed                    | `--resume` asks again                                                                  |
| push                              | maybe `main` or the tag is on GitHub | fix the cause (for example `origin/main` moved) and `--resume`                         |
| draft release                     | pushed                               | `--resume` replaces the draft's files; a stuck draft: `gh release delete vX.Y.Z --yes` |
| npm (some packages done)          | those packages are on npm            | fix the cause (login, 2FA code) and `--resume`; it publishes only the rest             |
| making the release public         | everything is published              | `--resume`, or `gh release edit vX.Y.Z --draft=false`                                  |

An npm version can never be reused. A bad version stays: `npm deprecate @bkbdev/core@1.0.0
"use 1.0.1"`, fix it and release the next patch. A wrong tag that was pushed: `git push --delete
origin vX.Y.Z && git tag -d vX.Y.Z`. `--discard` is refused once the release was pushed, on
purpose.

## Known gaps

- The published CLI manifest still lists the private `@bkb/protocol` under `devDependencies`
  (consumers never install devDependencies, but the name shows on npm).
- Signing, notarization and a real `npm publish` have not been run; the rehearsal is where they
  are first exercised.
- No GitHub Actions release workflow, and no auto-update.
