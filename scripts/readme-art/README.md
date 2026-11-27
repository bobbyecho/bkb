# README art

`hero.mjs` renders the animated BKB window at the top of the repository README, once per theme.
`node scripts/readme-art.mjs` writes `docs/assets/hero-light.svg` and `hero-dark.svg`;
`--check` reports a file that is out of date, and `tests/readme-art.test.ts` fails when one is.

- The layout follows [DESIGN.md](../../DESIGN.md) sections 7 and 8 and the colours are the
  Graphite tokens in `tokens.mjs`. The text is sample data, and the README says so.
- It plays once in under five seconds and rests on a complete frame. Under
  `prefers-reduced-motion` it shows that frame at once. There is no loop, so no pause control
  is needed.
- The SVG loads nothing and runs no script, because GitHub shows it as an image. The three font
  files in `fonts/` are embedded as data URIs and cover printable ASCII only.

## Fonts

`fonts/*.woff2` are static instances of the Geist and Geist Mono variable fonts in
[assets/fonts](../../assets/fonts) (SIL Open Font License, copied there), cut to printable ASCII
by `subset-fonts.py`. To rebuild them:

```sh
python3 -m venv /tmp/fonts && /tmp/fonts/bin/pip install fonttools brotli
/tmp/fonts/bin/python scripts/readme-art/subset-fonts.py
```

The SVG names them `BKB Sans` and `BKB Mono` and falls back to the system fonts when a viewer
does not load embedded fonts.
