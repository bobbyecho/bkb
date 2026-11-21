// Mirrors assets/brand/logo-dark.svg; currentColor lets the theme choose ink.
const MARK = 'M268 380V268H380M644 268H756V380M756 644V756H644M380 756H268V644';
const LETTERS = [
  'M8 0V120M0 7.5H56A26.25 26.25 0 0 1 56 60H8M8 60H60A26.25 26.25 0 0 1 60 112.5H0',
  'M120 0V120M194 -12L124 70M147 49L200 132',
  'M230 0V120M222 7.5H278A26.25 26.25 0 0 1 278 60H230M230 60H282A26.25 26.25 0 0 1 282 112.5H222',
];

export function Logo({ className = '' }: { className?: string }): React.JSX.Element {
  return (
    <svg className={className} viewBox="0 0 472 120" role="img" aria-label="BKB">
      <defs>
        <clipPath id="bkb-logo-cap">
          <rect x="0" y="0" width="320" height="120" />
        </clipPath>
      </defs>
      <g transform="scale(0.2113) translate(-228 -228)" fill="none" stroke="currentColor">
        <path d={MARK} strokeWidth="40" />
        <path d="M404 432L484 512L404 592" strokeWidth="48" />
        <rect x="524" y="556" width="112" height="44" fill="currentColor" stroke="none" />
      </g>
      <g
        transform="translate(152 0)"
        fill="none"
        stroke="currentColor"
        strokeWidth="15"
        clipPath="url(#bkb-logo-cap)"
      >
        {LETTERS.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
