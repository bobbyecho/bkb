# BKB brand assets

The mark is the inspector: a hat, a high collar and a seam down the face. It is one path in
[`scripts/brand/inspector-mark.mjs`](../../scripts/brand/inspector-mark.mjs), and every file here is generated from it:

```sh
node scripts/brand-assets.mjs            # the SVGs
node scripts/brand-assets.mjs --raster   # also app-icon-1024.png, app-icon.icns and docs/assets/social-preview.png
```

`--raster` needs Chromium (Playwright's, or `BKB_CHROMIUM=<path to a Chromium or headless shell>`) and macOS
`iconutil`. `tests/brand-assets.test.ts` fails when an SVG is out of date.

| File                                                 | Use                                                                                                                                     |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `mark.svg`                                           | The mark alone, one colour (`currentColor`), flat. For the interface.                                                                   |
| `logo-dark.svg`, `logo-light.svg`                    | The mark and the letters BKB, flat: dark ink for light backgrounds, light ink for dark ones. The app header (`ui/Logo.tsx`) mirrors it. |
| `app-icon.svg`, `app-icon-1024.png`, `app-icon.icns` | The application icon: the mark in white metal on a graphite square (`#0E0E0F` at the bottom, never pure black).                         |
| `logo-round.svg`, `logo-round-512.png`               | The round logo: the same mark in a circle, for the README, avatars and anywhere a circle is wanted.                                     |
| `docs/assets/social-preview.png`                     | The repository's social preview (1280 by 640). Upload it in the repository settings, under Social preview.                              |

The interface stays flat (DESIGN.md has no gradients or glows); only the icon and the social preview have the metal finish.

## Provenance

The mark was drawn by the BKB team. The files here were traced from that drawing, so they follow its shape to within anti-aliasing.
