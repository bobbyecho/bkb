# BKB font assets

The Electron renderer loads Sofia Sans for interface text, Bowlby One SC for the
BKB wordmark, and Geist Mono for technical content. All are bundled WOFF2 assets;
there is no runtime font CDN request or system installation requirement.

[fonts.css](fonts.css) registers Sofia Sans normal weights 400–700 and Bowlby One SC
400, each with Latin and Latin Extended subsets, plus Geist Mono normal 100–900.
Other scripts use the system fallbacks in [DESIGN.md](../../DESIGN.md). Italics are
not bundled. The Electron layout smoke explicitly loads and checks these families,
including Latin Extended characters.

## Sticker font provenance

[sticker-provenance.json](sticker-provenance.json) records immutable Google Fonts
WOFF2 URLs, byte lengths and SHA-256 hashes. Binaries are unmodified, with simplified
local filenames. Their WOFF2 signatures and hashes were checked locally.

The official Google Fonts license files are pinned to revision
`7af0d90b4d532ffa4b041937b560c6df4e7b1e95` and retained unchanged:

- [SofiaSans-OFL.txt](SofiaSans-OFL.txt)
- [BowlbyOneSC-OFL.txt](BowlbyOneSC-OFL.txt)

## Geist font provenance

Upstream: [vercel/geist-font](https://github.com/vercel/geist-font).
Pinned revision: `ef2597cfc42f4797676df105517ccc0a1cfa6569`.

| Local file                 | Upstream path                                    | SHA-256                                                            |
| -------------------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `Geist-Variable.woff2`     | `fonts/Geist/webfonts/Geist[wght].woff2`         | `2ffebe993e969069a9789d15164b7715d42491b5835516c5e3b935d5f81b05f1` |
| `GeistMono-Variable.woff2` | `fonts/GeistMono/webfonts/GeistMono[wght].woff2` | `afaacc4c5fbba89d2ebf7a02dc4070208540874592a5504d57175782fe893101` |

Git blob hashes were verified against upstream tree metadata. Geist Sans remains
as a historical asset but is not registered or loaded by the Sticker renderer.
The upstream [OFL.txt](OFL.txt) and [LICENSE.txt](LICENSE.txt) are unchanged.

The build includes these notices under `apps/desktop/dist/licenses/fonts`.
Retain the relevant licenses when packaging distributions containing these fonts.
