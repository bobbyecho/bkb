# Assets and bundle size

Open **Assets** after connecting a React Native or Expo project and a running Metro
server. Assets automatically lists the files referenced by the selected development
bundle graph, checks authorized file sizes and shows previews, variants and duplicate
content. It does not scan every file in the project or claim that each asset has
already appeared on screen. Image requests are shown in Network, not here.

## Daily workflow

Choose the project and Metro in the global toolbar, then open Assets. A single
registered Metro is used automatically; when several are registered, select one
explicitly rather than merging their bundles. Discovery and measurement run without
Collect/Measure steps. The list appears while sizes are being checked. Assets are
ordered by known size, with a search field and details; the view shows only the list.
**Refresh assets** (the icon button beside the search) recollects and measures this context; it does not reload the app,
restart Metro or clear its caches. Returning from another tool reuses the retained
inventory for the same workspace, endpoint, entry and platform.

There are no bundle settings (removed 2026-11-26): the entry is always detected and the
platform comes from the selected device. RN uses package.json main or index; Expo
resolves its configured main (including installed package entries), falling back to
expo/AppEntry. In a pnpm/Yarn/npm monorepo, Expo's Metro serves files from the monorepo
root, so the Expo entry is taken relative to that root (for example apps/cashier/index).
An Expo Router app also sends `transform.routerRoot` like Expo's own bundle URL (from
app.json `extra.router.root` or the expo-router plugin `root`, else `src/app` or `app`);
without it Metro finds no routes and lists only library assets.
Resolution reads metadata and module paths without evaluating app code.
An entry outside the application's Metro-visible root or an unsupported route fails
visibly in the empty state. A selected device supplies
the initial platform; otherwise Android is the displayed default. No device/runtime
is required. Opening Assets may trigger normal transforms in the already-running Metro.

Bundle Analysis (S7 artifact import, generation, contribution estimates and build
comparisons) was removed on 2026-11-26 because it does not fit the current product;
git history keeps it. Assets is the only build tool in the sidebar.

## Asset Explorer inventory foundation

BKB-091 through BKB-093 provide the bounded inventory bridge, authorized measurement
and visual browser. The simplified workflow uses those same ownership and generation
checks internally; generation/hash/coverage metadata does not occupy the main toolbar.
Inventory and build artifact measurement retain separate stores and identities.

`window.bkb.assetExplorer.request(action)` supports `state`, `collect`, `page`,
`measure`, `file`, `cancel` and `forget`. The canonical runtime schemas are in
[asset-explorer.ts](../packages/protocol/src/asset-explorer.ts); ES2015-compatible
SDK types and shared bounds are in
[asset-registration.ts](../packages/protocol/src/asset-registration.ts).

For `collect`, supply a registered workspace, its explicitly registered loopback
Metro origin, an entry path and Android/iOS platform. The `metro-assets-json-v1`
adapter requests `/<entry>.assets?platform=...&dev=true&minify=false&lazy=false`.
It uses the already-running server and installed configuration; registration alone
does not initiate graph work or execute project configuration in BKB. An explicit
collection can cause Metro to transform dependencies and run its asset plugins.
No repository-wide directory scan, production bundle-size total or app-visible
asset claim is made.

This route is an adapter verified against installed Metro source, not a promise
that every Metro/Expo middleware exposes it. Metro's documented
[bundle requests](https://metrobundler.dev/docs/getting-started/#url-and-bundle-request)
and [asset configuration](https://metrobundler.dev/docs/configuration/#assetplugins)
provide context; malformed, inaccessible or unsupported `.assets` responses produce
an error. Tested Android development combinations are:

| Fixture                  | Metro  | Node    | Result                                        |
| ------------------------ | ------ | ------- | --------------------------------------------- |
| RN 0.70.15               | 0.72.4 | 16.20.2 | Graph inventory and SDK-entry bundling passed |
| Expo 58.0.26 / RN 0.88.1 | 0.87.1 | 22.17.0 | Graph inventory and SDK-entry bundling passed |
| RN 0.62.3                | 0.59.0 | 14.21.3 | Graph inventory and SDK-entry bundling passed |

The probe creates one referenced PNG with 1x/2x variants and an unreferenced PNG
inside each existing fixture. Only the referenced logical asset appears. Original
source/configuration hashes are checked after temporary files and owned CLIs are
removed. This is bundler evidence, not new Android/iOS device execution or proof
of all RN minors. Expo Go remains excluded.

Every inventory exposes source, coverage, adapter version, capture time and an opaque
generation. Graph captures are snapshots of a selected entry/platform, with the
workspace's registered endpoint association. A capture generation does not prove
Metro process identity or detect an external server restart. Refresh explicitly to
replace a capture. Optional `@bkbdev/core/assets` registration uses authenticated pairing
and the actual SDK runtime/registry identities; it does not infer a device or Metro
association from an app name. Registration covers an app-defined subset and is not
evidence of rendering, visibility, use or non-use.

Paging requires the exact inventory ID and generation. Runtime updates produce a
new generation; outdated pages, replaced connections, forgotten endpoints and removed
or re-paired workspaces cannot publish/read under their previous ownership. New graph
collection cancels previous captures of the same entry/platform/endpoint. Cancellation
aborts BKB's read and publication, not an external Metro process or server-side work
already underway. Forget removes inventory metadata, never project files.

| Boundary             | Limit                                                         |
| -------------------- | ------------------------------------------------------------- |
| Retained inventories | 16 per BKB session, oldest evicted                            |
| Inventory            | 1,000 logical entries; 1 MiB response and normalized metadata |
| Graph requests       | 2 concurrent; 120-second deadline                             |
| Page                 | 50 entries / 64,000 encoded entry bytes                       |
| Variants             | 16 per asset                                                  |
| Runtime registration | 20 entries per batch; one unacknowledged batch                |

Capacity and malformed responses fail visibly instead of silently claiming complete
coverage. HTTP redirects and non-loopback origins are rejected. Paths returned by
Metro are untrusted metadata hints and do not authorize file reads on their own.
Until explicit measurement, byte sizes are unavailable and dimensions/scales are
Metro- or application-reported.

## Measure and inspect development files

Discovery starts measurement automatically. Measurement reads only
allowlisted regular asset files whose canonical paths remain inside the registered
application or its nearest declared monorepo ancestor. Symlink escapes, extension
mismatches and unrelated source/code files are rejected. Runtime registration is
metadata-only and cannot grant host-file access. No remote image URL is fetched.

Each available variant exposes development file bytes, SHA-256 and supported header
metadata. PNG/JPEG/GIF dimensions come from bounded header parsing. Fonts expose
format and, for supported Unicode TTF/OTF name records, family/style from the
[OpenType name table](https://learn.microsoft.com/en-us/typography/opentype/spec/name).
WOFF/WOFF2 names remain unavailable. Missing metadata stays unavailable rather than
being inferred. Duplicate counts compare hashes of distinct canonical files in the
measured subset. They do not establish unused assets or shipped bundle duplication.

Search by name/path, filter by kind and known/unavailable sizes, and order by name,
known size or duplicate content. The shared list/detail pane shows 50 tiles per page
and retains workspace/inventory presentation state. Variant details distinguish
reported and measured dimensions, source and coverage. **Open asset file** uses the
configured editor after checking the exact current file receipt; it opens the file
at line/column 1 rather than guessing a component usage location.

Image previews accept validated PNG/JPEG/GIF headers up to four megapixels and return
static PNG thumbnails of at most 160 × 160 pixels. SVG is never rendered, and other
formats including WebP currently expose metadata only. Font samples use bounded local
font data through the sandbox renderer's FontFace decoder, with cleanup on selection
change. Invalid fonts display an unavailable state. No arbitrary URL, active document,
iframe or project script is executed for a preview.

| Measurement/preview boundary           | Limit                              |
| -------------------------------------- | ---------------------------------- |
| Asset file / scan byte budget          | 8 MiB / 64 MiB                     |
| Scan variants / deadline               | 2,000 / 30 seconds                 |
| Shared graph/measurement jobs          | 2 concurrent                       |
| Measured metadata and file receipts    | 4 MiB per inventory                |
| Preview queue / concurrent decoding    | 64 waiting / 2 active              |
| Preview cache                          | 32 entries / 6 MiB encoded payload |
| Font preview / declared WOFF expansion | 2 MiB / 8 MiB                      |

Partial measurement reports unavailable variants; total entry bytes are known only
when all variants were measured. The byte budget reserves file size before reading,
so failed reads can consume that budget. Measurement changes the generation both
when starting and publishing. Preview and editor requests recheck workspace ownership,
generation, canonical authority, file identity and content hash. Changed files require
remeasurement. Cancellation/forget/workspace removal invalidate old receipts. Reports
and previews remain bounded session data, with no user-facing export or persistent
history. Development source bytes are never added to shipped artifact totals.

## Verification

`pnpm check` covers the unit tests and owned contracts after build.

`pnpm test:asset-explorer-desktop` exercises automatic discovery/measurement, Refresh,
multiple-Metro isolation/retry, separate menu navigation and 50-tile paging,
restoration, search/kind/size/order controls, PNG and decoded font previews, SVG
refusal, changed-file rejection, configured editor arguments,
keyboard Back/focus, select geometry, both themes and 200% zoom.
Focused integration tests cover measurement generation/ownership, duplicate identity,
path/symlink/monorepo authority and bounded raster/OpenType parsing.

`pnpm test:asset-explorer-fixtures` now checks measured bytes, header dimensions,
SHA-256, two distinct duplicate variants and stale-generation rejection in the same
three existing development Metro fixtures and default entry detection, while verifying original configuration
hashes. [File measurement evidence](../compatibility/asset-explorer-files-verification.json)
is separate from the historical BKB-091 inventory proof. This adds no new device,
iOS, automatic Image registration or full RN minor-range compatibility claim.
