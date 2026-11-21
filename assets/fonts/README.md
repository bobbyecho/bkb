# BKB font assets

The Electron renderer loads Geist for interface text and Geist Mono for technical
content (DESIGN.md section 2). Both are bundled variable WOFF2 assets; there is no
runtime font CDN request or system installation requirement.

[fonts.css](fonts.css) registers both families with normal weights 100 to 900.
Other scripts use the system fallbacks in [DESIGN.md](../../DESIGN.md). Italics are
not bundled. The Electron layout check explicitly loads and checks these families,
including Latin Extended characters.

Sofia Sans and Bowlby One SC were removed with the Sticker theme (decision 0004).

## Geist font provenance

Upstream: [vercel/geist-font](https://github.com/vercel/geist-font).
Pinned revision: `ef2597cfc42f4797676df105517ccc0a1cfa6569`.

| Local file                 | Upstream path                                    | SHA-256                                                            |
| -------------------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `Geist-Variable.woff2`     | `fonts/Geist/webfonts/Geist[wght].woff2`         | `2ffebe993e969069a9789d15164b7715d42491b5835516c5e3b935d5f81b05f1` |
| `GeistMono-Variable.woff2` | `fonts/GeistMono/webfonts/GeistMono[wght].woff2` | `afaacc4c5fbba89d2ebf7a02dc4070208540874592a5504d57175782fe893101` |

Git blob hashes were verified against upstream tree metadata.
The upstream [OFL.txt](OFL.txt) and [LICENSE.txt](LICENSE.txt) are unchanged.

The build includes these notices under `apps/desktop/dist/licenses/fonts`.
Retain the relevant licenses when packaging distributions containing these fonts.
