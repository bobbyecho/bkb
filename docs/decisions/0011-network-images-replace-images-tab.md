# 0011: Image requests live in Network; the Images tab is removed

Status: owner-approved on 2026-12-06 ([plan](../NETWORK-IMAGES-PLAN.md), section 14).
Supersedes the Images parts of decisions 0002 and 0007 (item 5, expo-image detection; item 6,
the `<app> Images` connection; item 7, Images as a provider connection).

## Context

The Images tab observed `Image`, `ImageBackground` and `expo-image` components through a Babel
transform and wrapper callbacks. It saw the component side of a load (source, display size,
outcome) but not the request: no headers, no status, no protocol, no redirects, and nothing for
images loaded by native libraries that the transform does not touch. Developers debugging an
image look for the request and its response, which is what Network already shows. Keeping two
tools meant two setups, two connections per app and a Babel transform over every image import.

## Decision

1. The Images tab and everything behind it are removed: the desktop view, navigation entry and
   IPC, the agent's image registry, the `images` diagnostic tool and capability, the SDK
   entries `@bkbdev/core/images`, `/images/react`, `/images/automatic` and `/images/babel`,
   the Babel `images` option and expo-image detection, and the `<app> Images` connection.
2. Image requests are shown in Network. A row is an image row by one classification rule in
   the protocol package (`isImageRow`), not by a new transport. Network gets an
   `All | Fetch/XHR | Image` filter. Native capture (Android first) and library adapters
   follow the plan's phases.
3. BKB shows no image previews or thumbnails anywhere in Network. The URL is shown whole and
   a developer can fetch it with curl. Image display in the desktop could hurt its
   performance.
4. The Babel `images` option is ignored when present, so existing `babel.config.js` files keep
   working. Removed SDK entry points fail to resolve; this is a public API break and ships as
   a major version (2.0.0), cut with the process in `docs/RELEASE.md` when the owner asks.
5. Not affected: the Asset Explorer (asset registration and previews of bundled assets) and
   the element inspector's image preview. They are separate tools with their own sources.

## Consequences

- One setup path for image debugging: the same `@bkbdev/core/register` import as before.
- Loads served from an image library's memory or disk cache make no HTTP request and have no
  row (plan decision O3). The old tab listed them; Network will not.
- Archived, not deleted: `docs/archive/IMAGES.md` and the two evidence files
  `docs/archive/images-verification.json` and `images-automatic-verification.json`. TODO items
  BKB-069 through BKB-073, BKB-094 through BKB-096 and BKB-169 stay as history, marked retired.
- Fixture apps that import the removed entries (`ImageScenario.js`) need their imports removed
  by whoever owns the fixtures.
