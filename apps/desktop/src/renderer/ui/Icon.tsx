// Small line icons for controls whose meaning the glyph carries (16px, currentColor).
const PATHS = {
  folder:
    'M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z',
  search: 'M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10.5 10.5 14 14',
  check: 'M3 8.5 6.5 12 13 4.5',
  phone:
    'M5.5 2h5A1.5 1.5 0 0 1 12 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 4 12.5v-9A1.5 1.5 0 0 1 5.5 2zM7 12h2',
  trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1l.5-8M7 7v4M9 7v4',
  terminal:
    'M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5zM5.5 6.5 7.5 8l-2 1.5M8.5 10h2.5',
  copy: 'M5.5 5.5h6A1.5 1.5 0 0 1 13 7v6a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 4 13V7a1.5 1.5 0 0 1 1.5-1.5zM3 10.5v-6A1.5 1.5 0 0 1 4.5 3h6',
  code: 'M6 5 3 8l3 3M10 5l3 3-3 3',
  close: 'M4 4l8 8M12 4 4 12',
  'chevron-down': 'M4 6l4 4 4-4',
  more: 'M8 5h.01M8 8h.01M8 11h.01',
  wrench:
    'M9.8 4.2a0.67 0.67 0 0 0 0 0.93l1.07 1.07a0.67 0.67 0 0 0 0.93 0l2.51-2.51a4 4 0 0 1-5.29 5.29l-4.61 4.61a1.41 1.41 0 0 1-2-2l4.61-4.61a4 4 0 0 1 5.29-5.29l-2.51 2.51z',
  stop: 'M5.5 4h5A1.5 1.5 0 0 1 12 5.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 4 10.5v-5A1.5 1.5 0 0 1 5.5 4z',
  pause: 'M5.5 3.5v9M10.5 3.5v9',
  // A list order: the arrow points from the first row to the last one.
  'order-down': 'M4.5 3v10M2 10.5 4.5 13 7 10.5M9.5 4.5h4.5M9.5 8h3.5M9.5 11.5h2.5',
  'order-up': 'M4.5 13V3M2 5.5 4.5 3 7 5.5M9.5 4.5h4.5M9.5 8h3.5M9.5 11.5h2.5',
  play: 'M5 3.5v9l7-4.5z',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h.01',
  network: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12',
  image:
    'M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM2.5 11.5 6 8l3 3 2-2 3 3M10.5 6h.01',
  storage:
    'M3 4.5C3 3.7 5.2 3 8 3s5 .7 5 1.5S10.8 6 8 6 3 5.3 3 4.5zM3 4.5v7C3 12.3 5.2 13 8 13s5-.7 5-1.5v-7M3 8c0 .8 2.2 1.5 5 1.5S13 8.8 13 8',
  refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3',
  back: 'M9.5 3.5 5 8l4.5 4.5',
  home: 'M8 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  recents:
    'M5.5 4h5A1.5 1.5 0 0 1 12 5.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 4 10.5v-5A1.5 1.5 0 0 1 5.5 4z',
  drawer: 'M4 4h.01M8 4h.01M12 4h.01M4 8h.01M8 8h.01M12 8h.01M4 12h.01M8 12h.01M12 12h.01',
} as const;

// Glyphs drawn as a solid shape instead of a line.
const SOLID = new Set<keyof typeof PATHS>(['stop']);

export function Icon({
  name,
  size = 16,
}: {
  name: keyof typeof PATHS;
  size?: number;
}): React.JSX.Element {
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={PATHS[name]}
        fill={SOLID.has(name) ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
