/** The SVG ink filter (#dq-ink) from the mockups. Render once, near the app root. */
export function InkFilter() {
  return (
    <svg aria-hidden="true" width="0" height="0" focusable="false" className="dq-sr">
      <filter id="dq-ink">
        <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves={3} seed={7} result="n" />
        <feColorMatrix
          in="n"
          type="matrix"
          values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2 1.8"
          result="m"
        />
        <feComposite in="SourceGraphic" in2="m" operator="in" result="s" />
        <feDisplacementMap in="s" in2="n" scale={2} />
      </filter>
    </svg>
  );
}
