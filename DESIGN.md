# BKB visual design: Sticker

Status: Sticker is implemented for Console, Network, Assets, Images, Storage, Connections and Preferences. Shared inspection panes and guided setup are implemented; Asset Explorer and automatic Images remain planned.
Sheet/Vinyl tokens, local fonts and reusable primitives are in the Electron renderer.
Validation scope and evidence are recorded in [VALIDATION.md](docs/VALIDATION.md).

Primary reference: [Hallmark Sticker](https://www.usehallmark.com/themes/sticker/),
including its published [tokens](https://www.usehallmark.com/themes/sticker/tokens.css).
This replaces the previous Vercel direction. The owner reconfirmed Sticker on
2026-11-19. Buoy informs desktop workflows, not a palette/font/theme migration;
see [DESKTOP-DX.md](docs/DESKTOP-DX.md).

## 1. Direction and application adaptation

Design Read: a React Native debugging workbench with warm paper, dark ink, hot pink
primary actions, lime selection, white die-cut edges and hard offset shadows.
Theme: Sticker, by request. Light colourway: Sheet. Dark colourway: Vinyl.
Dial: ENERGY 2 / RHYTHM 2 / MOTION 1.

The header brand slot shows BKB alone, without a descriptive subtitle. The planned
Console name replaces Logs and contains Runtime/Metro/SDK sources; Native Logs is
separate. Do not add a Metro Output destination. A planned Refresh action and its
shortcut reload the selected development app/Metro clients, never BKB's renderer.

Keep the project's target toolbar, working navigation, data views, accessible input,
editor preferences and real debugging content. This is an app-screen adaptation:
borrow Sticker's material and typography, not its storefront page composition.
The signature is the target-scoped debugging dataset, framed by Sticker controls.

Use colour deliberately: pink for a primary action, lime for selected/highlighted
content, ink for text and strong boundaries. Data panes remain quiet paper/ink
surfaces. Give raised primary controls and dialogs a white die-cut edge and a hard
shadow. Ordinary rows and pane boundaries stay flat.

All workbench geometry stays axis-aligned. Do not tilt controls, tables, cards, text
or previews; rotation makes spacing and hit targets harder to verify. No gradients,
blurred shadows, texture, decorative stickers, mascots or nested card stacks. Existing
app captures and inspected image assets retain their actual colours and proportions.

Profiling and user-facing diagnostic export remain excluded. History is temporary
and bounded; Images provides Clear. See [the active feature plan](docs/PLAN.md).

## 2. Typography and font delivery

| Role                                  | Family        | Weight    | Default size / line height |
| ------------------------------------- | ------------- | --------- | -------------------------- |
| BKB wordmark and short brand display  | Bowlby One SC | 400       | 28px / 32px                |
| View title                            | Sofia Sans    | 700       | 24px / 32px                |
| Section title                         | Sofia Sans    | 700       | 20px / 28px                |
| Body and default controls             | Sofia Sans    | 400 / 600 | 16px / 24px                |
| Labels, tabs, table headers, metadata | Sofia Sans    | 600 / 700 | 14px / 20px                |
| Logs, keys/values, paths, bytes, code | Geist Mono    | 400 / 500 | 14px / 22px                |

Bowlby is a branding role only. Do not use it for controls, table headers, technical
values or dense section labels. Ordinary headings/labels use sentence case, without
tracked capitals. Use tabular numerals for counts, timestamps, durations and bytes.
All colour and font-family declarations belong in the root/theme token blocks.
No component declares its own font family or substitutes another display face.

Minimum BKB-authored text is 14 CSS px, including placeholders, hints, errors,
tooltips, menus and badges. Never shrink type to fit a control. Let containers grow,
wrap or change pane arrangement. Captured device pixels are not BKB-authored text.
Use a fixed app type scale; no viewport-fluid headings or font synthesis.

Bundled local assets:

- Sofia Sans normal variable weights covering 400, 600 and 700.
- Bowlby One SC regular 400.
- Existing [Geist Mono variable font](assets/fonts/GeistMono-Variable.woff2).

Sofia Sans and Bowlby include Latin and Latin Extended subsets. Their pinned URLs,
hashes and unchanged licenses are recorded in [font provenance](assets/fonts/README.md).
The renderer serves these assets locally without a runtime font CDN dependency.
Official sources: [Sofia Sans](https://github.com/google/fonts/tree/main/ofl/sofiasans)
and [Bowlby One SC](https://github.com/google/fonts/tree/main/ofl/bowlbyonesc).
Fallbacks: body `ui-sans-serif, system-ui, sans-serif`; brand `Arial Black, sans-serif`;
technical `SFMono-Regular, Consolas, monospace`. Set `font-synthesis: none` and check
fallback layout before relying on exact glyph metrics.

## 3. Colour, surface and motion tokens

These token values are sRGB adaptations of Sticker's published OKLCH colours.
Semantic/dark readability adjustments are BKB decisions. Use existing role names when
migrating the current renderer; keep a single root block and a single dark override,
not a parallel palette per feature. System mode selects the same Sheet/Vinyl tokens.

| Role                               | Sheet     | Vinyl     |
| ---------------------------------- | --------- | --------- |
| Canvas                             | `#F5F0E7` | `#1B1813` |
| Sidebar / secondary surface        | `#EFE6D8` | `#312D27` |
| Main surface                       | `#FFFDF8` | `#27221C` |
| Primary text                       | `#1B1813` | `#F5F0E7` |
| Secondary text                     | `#312D27` | `#D2C9BC` |
| Muted text                         | `#6A6159` | `#B3A9A0` |
| Essential control border           | `#6A6159` | `#948A82` |
| Decorative divider                 | `#E4DCCD` | `#4A4238` |
| Primary action fill                | `#D3036A` | `#D3036A` |
| Primary action hover               | `#B30057` | `#B30057` |
| Primary action text / die-cut edge | `#FEFDFB` | `#FEFDFB` |
| Selected/highlighted fill          | `#CAE649` | `#CAE649` |
| Text on selection                  | `#1B1813` | `#1B1813` |
| Secondary text on selection        | `#312D27` | `#312D27` |
| Keyboard focus                     | `#D3036A` | `#FF9FBD` |
| Success text                       | `#1C5F31` | `#83D494` |
| Warning text                       | `#754B00` | `#F5C761` |
| Danger text                        | `#BE2323` | `#FDA297` |
| Hard-shadow ink                    | `#1B1813` | `#0E0C09` |

Pink is a filled action, not body/link text on warm paper. Source links use text ink
plus an underline; hover may use the pink underline. Selected lime rows override all
ordinary text to the ink-on-selection roles, including metadata; do not retain dark
mode's light text on lime. Semantic colours always have text/icons, never colour alone.

Use radius tokens: control pill `999px`, field `12px`, raised panel/dialog `18px`,
small data tag `8px`. Flat adjoining panes have square shared edges. Do not add a
rounded wrapper around every dataset. Draw shared dividers once.

The BKB hard-shadow token is `4px 4px 0 var(--shadow-ink)`; pressed shadow is
`1px 1px 0 var(--shadow-ink)`. Raised white die-cut borders are 4px, within the
border box. No blurred elevation. Use raised treatment on a standalone primary
control or overlapping dialog, not every action or row. Reserve an 8px paint gutter
where a shadow meets a clipping boundary. Existing gaps are measured between border
boxes; shadows never participate in flow, alter centring, or hide another control.

Focus appears instantly with a 2px outline and 2px offset. On a selected lime surface,
use a two-tone ink/contrasting outer focus treatment that remains visible against
both the selection and surrounding pane. Never clip focus or shadow paint to fix
layout. All actual combinations need rendered checks.

The proposed primary/secondary/muted/semantic text pairs against their three neutral
surfaces, white-on-pink actions, and ink-on-lime selection were calculated at a minimum
4.90:1. Tested essential control/focus pairs reached at least 4.05:1. Local calculation
record: `.bkb-local/evidence/sticker-token-contrast.json`. These are token-level
calculations, not proof that the new theme is rendered or accessibility-certified.

Controls may transition colour, opacity or hard shadow over 120ms. No hover rotation,
layout-changing hover border, page reveal, animated row insertion or continuous
status pulse. Respect reduced motion. Re-render outlines are functional feedback
with explicit controls/coalescing and a non-flashing alternative.

## 4. Spacing system and ownership

Use one 4px-based scale: `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64` CSS px.
Map it to named spacing tokens in the shared renderer token stylesheet. Components
reference tokens, not literal padding/gap values. Borders, focus rings, hard-shadow
offsets, measured preview coordinates and calculated border compensation are
geometry tokens, not new arbitrary spacing values.

| Relationship                                  | Required spacing                                         |
| --------------------------------------------- | -------------------------------------------------------- |
| Icon to label / small related values          | 8px                                                      |
| Field label to control; control to hint/error | 8px                                                      |
| Buttons in one action group                   | 12px; same gap after wrapping                            |
| Fields or peer controls in one form group     | 16px                                                     |
| Content clusters inside one panel body        | 16px                                                     |
| Main panel content inset                      | 24px                                                     |
| Independent sections in one settings view     | 32px                                                     |
| Main toolbar horizontal inset                 | 24px                                                     |
| Main toolbar vertical inset                   | 16px                                                     |
| Detail pane horizontal inset                  | 24px                                                     |
| Data cell horizontal inset                    | 16px; outermost column follows the pane's 24px gutter    |
| Nested object/tree indentation                | 16px per level                                           |
| Select trailing chevron                       | 16px frame, 16px end inset; reserve 48px at the text end |

A region has one spacing owner. The shell owns pane placement; PanelHeader owns its
header inset; PanelBody owns body inset; Field owns label/control/hint spacing;
ActionGroup owns button gaps. Child text/controls have no independent outer margin.
Do not put a padded PanelBody inside another padded PanelBody. Use an explicit
flush body variant for tables/streams, not compensating negative margins.

Reset default heading/paragraph/list/form margins in the shared base layer. Lists
use their recipe, not incidental browser margins. Prefer flex/grid `gap` for peers;
never combine margins and gap for the same relationship. Avoid `space-between` for
ordinary peer spacing; use it only to separate intentional leading/trailing zones.
Use logical properties and `min-width: 0` for shrinking grid/flex content.

No per-screen `padding: 15px`, arbitrary utility value, margin nudge, empty spacer,
negative margin or magic `calc()` to align one instance. A necessary exception must
have a named semantic token/variant, documented reason and regression coverage.
Fix the primitive recipe instead of fixing five call sites independently.

## 5. Component geometry recipes

`box-sizing: border-box` applies to elements and pseudo-elements. All size recipes
include borders. Inputs/buttons in a shared row have the same minimum outer height,
text line-height and vertical text centre. Border width changes require derived
padding, not different alignment or different component height.

| Recipe                               | Geometry and spacing                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Default button / text input / select | 48px minimum height; 24px control line-height; 16px total inline inset from outer edge to content                     |
| Compact data action                  | 40px minimum height; 20px line-height; minimum 44px hit area when touch-accessible; use only the named compact recipe |
| IconButton                           | Square at the selected button size; centred icon; same focus and state geometry                                       |
| Field                                | Stacked label/control/hint; 8px gaps; label/hint 14px/20px; error replaces/extends the same hint region               |
| PanelHeader                          | 24px inline / 16px block inset; title/subtitle gap 8px; content/action zones separated by 16px                        |
| PanelBody                            | 24px inset, with 16px between content clusters; flush variant has no inset                                            |
| ActionGroup                          | 12px row/column gap; wrap without changing control heights or introducing extra margins                               |
| Sidebar                              | 16px inset; 8px between items; each item at least 48px high with 16px inline inset and 8px icon/text gap              |
| FilterBar                            | 24px inline / 12px block inset; 16px between fields; controls use the common 48px recipe                              |
| Single-line data row                 | 48px minimum; common column grid; shared 16px cell inset and 24px outer gutter                                        |
| Multiline log row                    | Content-measured height with the same cell insets and line gaps; never clip text into a fixed 48px box                |
| Menu/list option                     | 44px minimum height; 16px inline inset and 8px icon/label gap; increase height when content wraps                     |
| Dialog                               | At most 640px for an ordinary form; content inset 24px; 24px between header/body/footer; action gap 12px              |
| Badge                                | 14px/20px label; 12px inline and 4px block inset; text state and an optional meaningful icon                          |

For default controls, the outer-to-line-box block inset is `(48px - 24px) / 2 = 12px`.
CSS padding equals that inset minus the variant's border width. Likewise inline
padding equals the shared 16px inset minus border width. A 4px die-cut border and a
2px input border therefore keep the same text alignment and outer height; their
computed padding differs only by deliberate border compensation. Keep this formula
inside the primitive, not duplicated at call sites.

Use minimum sizes, not a fixed height that clips enlarged text. Derive content
height from actual line boxes and let controls/rows grow with wrapping or 200% zoom.
Hover/active/disabled/loading states keep the same border allocation, text inset,
icon slot and footprint. A loading spinner replaces the same-size icon slot; it
must not change button width or the action-group gap.

Virtualized lists must use the actual row-size model after the new padding/fonts
are applied. Update measurements, offsets and scroll-to-item together. Do not retain
old fixed row-offset constants under a new visual recipe.

## 6. Reusable primitives: DRY and KISS

One shared primitive owns each repeated interaction. Keep these inside
`apps/desktop/src/renderer/ui/`; do not create another workspace package for one
application. Create a primitive only when migrating a real use site, and move
existing consumers to it as part of that change. Do not scaffold unused components.

Implemented primitives:

- Button and IconButton, sharing the same size/state geometry.
- Field, TextField and SelectField, using native label composition.
- Stack, ActionGroup, PanelHeader and PanelSection spacing recipes.
- StatusBadge and SelectableRow for the existing event list.
- DataTable and TableAction for the Assets workbench: shared header/cell geometry,
  one padding owner for action cells and contained horizontal scrolling.

Add Tabs, Dialog, tree/table rows or Tooltip only when an actual interaction needs
them. The compact navigation uses a native popover, sharing its destination list
with the desktop sidebar.

Each primitive exposes a small typed semantic API, such as a named variant and
size, native attributes, accessible label and event callbacks. Do not expose an
unbounded set of padding/colour/height booleans or a universal style-configuration
object. Feature code supplies content/state and behavior; primitives never fetch
logs, run device commands, access storage, or launch editors.

DRY: shared tokens, repeated visual/state recipes and accessible interaction logic
have one owner. A repeated visual fix changes that owner and its existing consumers.
KISS: prefer normal React composition/native elements, local feature logic and clear
props. Avoid universal form builders, generic component factories, deep inheritance,
polymorphic type machinery or a second theme system. Do not merge unrelated features
merely because two JSX blocks look similar.

Composition preserves native roles, labels, refs, focus, keyboard behavior, disabled
states and existing handlers/test hooks. Feature wrappers may position primitives;
they may not override their internal padding, border, font size or focus treatment.
Do not copy the Button CSS into a feature stylesheet. If a real use case needs a new
variant, add and verify one semantic variant at the shared owner.

## 7. Desktop layout and context

Target 1440 x 900, also verify 1280 x 800 and 960 x 640. The app workspace uses
available window width; prose/forms have readable local maximum widths. Do not
centre a narrow marketing container around a data workbench.

The toolbar contains BKB branding, Project, Metro when applicable, Device,
App/runtime and one primary connection action. Keep labels visible and control
baselines aligned. Below approximately 1200px, wrap labelled context controls into
a full-width grid instead of shrinking typography. Minimum-width behaviour is a
shared shell recipe, not a separate breakpoint hack in every view.

Sidebar expanded width is 208px. At constrained widths use a 64px icon rail/menu
with accessible names and keyboard access. Main workspace is `minmax(0, 1fr)`.
A detail/preview pane prefers 360px, but is not a simultaneous hard requirement:
move it below or into a dedicated detail view when it would squeeze the dataset.
Use a keyboard-operable splitter with at least a 12px hit area.

Keep shared gutter alignment across PanelHeader, FilterBar, empty state and the
first/last table columns. Choose overlay gutters so scrollbars, shadows, focus rings
and resize handles do not consume content unexpectedly. Sticky table headers and
rows use the same grid template/column widths and scroll container.

Long names wrap or truncate with an accessible full-value/copy route. Never hide
all identifying context. Invalid/unavailable/disconnected selections remain explicit;
switching panels does not change event/command ownership. No tool relies on colour
or a mouse gesture alone. Preserve default/remapped source navigation preferences.

## 8. Tool presentation and states

Logs use readable virtualized rows and details with Pause/Resume, search and copy.
Inspector uses an unfiltered real app preview, component tree/props and source action.
Network uses an aligned request table and selected request details. Assets uses a
size-ranked table with clear artifact/byte basis and comparable snapshots. Images
uses lifecycle rows and known dimensions/duration, with safe available thumbnails.
Storage uses provider/key selection and bounded read-only raw/JSON details.
Re-renders uses descending instance counts, before/after details and non-interactive
app/preview boxes. All follow the same header, filter, row and detail recipes.

Every data region has loading, empty, error, disconnected/limited and populated
states, with a real next action where available. Capture failures remain in context.
Copy confirmation may be brief. Live updates never steal focus or force scroll
when the user is inspecting earlier content. Avoid assertive per-event announcements.
Overlays/menus must fit the viewport, handle Escape and return focus appropriately.

## 9. Implementation and layout acceptance

The theme migration is not complete after changing a palette. Its gate includes:

1. Bundle/license the two new fonts and define one shared token/base layer.
2. Migrate existing repeated controls to real reusable primitives without changing
   behavior or inventing new feature screens.
3. Apply shell/panel/field/row recipes across Logs, Connections and Preferences,
   including empty, error, loading, selected, disabled and wrapped states.
4. Compare identical primitives across views: equal border-box dimensions, content
   insets, icon alignment, gaps and focus treatment for the same recipe/state.
5. Test 1440/1280/960 widths, 200% text/zoom, both colourways, long target names,
   multiline labels/errors, wrapped actions, scrollbars and detail-pane transitions.
6. Verify bounding-box alignment and spacing against tokens with a 1 CSS px tolerance
   for border/rounding effects. Assert no overlap, clipped focus, table header drift,
   double inset or shell horizontal overflow; allow horizontal scrolling inside a
   wide data region. Do not use root clipping to conceal a measured overflow defect.
7. Capture actual Electron screenshots and interaction evidence. Check font loading,
   14px minimums, contrast/focus, native preview coordinates and virtual row geometry.
8. Review actual duplication and primitive API size. Reject an instance-specific
   padding override or abstraction added only to avoid a small JSX repetition.

A documentation-only update cannot establish zero layout defects. The checks above
are required before claiming the Sticker migration is implemented and spacing verified.
Current Electron smoke screenshots cover the Sticker implementation. Future tool
screens must meet these same gates; existing-view evidence does not validate
unimplemented Images, Storage or Re-renders panels. Assets has separate S7 checks.

## 10. References and implementation records

- [Sticker reference](https://www.usehallmark.com/themes/sticker/).
- [Published Sticker tokens](https://www.usehallmark.com/themes/sticker/tokens.css).
- [Sofia Sans upstream](https://github.com/google/fonts/tree/main/ofl/sofiasans).
- [Bowlby One SC upstream](https://github.com/google/fonts/tree/main/ofl/bowlbyonesc).
- [Existing Geist Mono assets/licenses](assets/fonts/README.md).
- [Engineering standards](docs/ENGINEERING.md) and [active TODO](TODO.md).

- [Shared tokens](apps/desktop/src/renderer/tokens.css) and
  [primitive recipes](apps/desktop/src/renderer/ui/primitives.css).
- [Control primitives](apps/desktop/src/renderer/ui/Button.tsx),
  [fields](apps/desktop/src/renderer/ui/Fields.tsx) and
  [layout primitives](apps/desktop/src/renderer/ui/Layout.tsx).
- [Measured event list](apps/desktop/src/renderer/EventList.tsx): TanStack Virtual
  measures wrapped rows and observes resize instead of assuming a fixed height.
- [Electron layout checks](scripts/sticker-desktop-smoke.mjs) and
  [control state/contrast checks](scripts/sticker-control-smoke.mjs).

ESLint rejects raw button/input/select/label elements outside the primitive directory
in renderer TSX. Features retain their native handlers, refs and attributes through
small typed wrappers. Layout positioning stays in the shell; control insets belong
to the primitive stylesheet.

## Images workbench implementation

Images reuses PanelHeader, PanelSection, ActionGroup, Field, Button, DataTable and
TableAction. Feature code owns no primitive padding or control-state overrides.
The existing paper/ink surfaces, pink primary action and lime selection continue
without new decoration. Natural dimensions, provider progress and cache fields use
the same 14px minimum. Captured PNGs preserve their pixels/aspect ratio; a fixed
neutral backing keeps transparent dark content visible in either theme. Tables
scroll inside their region and the feature pane scrolls independently at 200% zoom.

## Revised desktop workflow

Canonical interaction requirements are in [DESKTOP-DX.md](docs/DESKTOP-DX.md).
Use wide list/detail panes with a shared accessible divider and narrow-layout Back
navigation restoring position/focus. Migrate real consumers through one composition;
keep current primitive padding/gap recipes. Primary Assets becomes Asset Explorer
with automatic discovery/measurement and collapsed advanced settings. Bundle Analysis
has its own sidebar destination. Images gets visual inspection and proven
automatic integration. Existing explicit wrappers are a baseline, not completion
of that new acceptance gate.

Console, Assets and Images now use InspectionPane. At a container width of 900px,
selection opens a second pane with a 12px divider hit area. A 35–65% list ratio
keeps both regions usable; pointer drag, Left/Right and Home/End share those bounds.
Below that width, selection replaces the list with details and a labelled Back
button. Returning restores list scroll and row focus, including virtualized rows.
The feature retains its own bounded scroll region at 200% zoom.

Panel and detail gutters remain 24px; Back uses 16px vertical and 24px horizontal
padding. FieldGrid owns 16px gaps and Disclosure keeps optional snapshot metadata
and integration examples out of the primary inspection path. These primitives
give feature code a single owner for spacing and interaction geometry.

Presentation state is scoped to workspace/context/provider/query in bounded memory.
Filters, selection IDs, paging and geometry survive tool navigation; diagnostic
payloads are always looked up from current retained data. Nothing is exported or
persisted as diagnostic history. Bundle command drafts/previews require fresh
configuration after leaving Assets.

Storage uses the same list/detail, provider fields and shared controls. Key search
covers the retained bounded listing; values are fetched on selection. Redacted or
truncated values disable Copy. Native selects retain semantics/ref forwarding;
SelectField owns its decorative, non-interactive chevron and trailing text space.
Multiple/size listboxes retain native rendering, and forced-colour mode restores
the platform arrow. Compact navigation has a viewport fallback so added tools
remain reachable at 200% zoom.

### Inspector image controls

The shared Button `image` variant owns a rectangular, zero-padding image hit surface
with the normal control boundary, hover/disabled states and focus ring. It does not
inherit pill geometry. Image dimensions and aspect ratio determine its height; it
is not a 48px text button. Inspector feature CSS controls only the image's viewport
fit and the responsive image/details grid. Hierarchy buttons use `aria-pressed` and
the shared lime selection recipe so selection remains visible and keyboard-readable.

### Short viewport reflow

At viewport heights of 600 CSS px or less, the shared shell grows with content and
allows document-level vertical scrolling. The workspace has a 60dvh minimum so the
selectors and status regions cannot reduce the tool surface to a thin strip at
200% zoom. Image/control padding and the 14px type floor remain unchanged. This is
viewport geometry owned by the shell, not a per-feature spacing override.
