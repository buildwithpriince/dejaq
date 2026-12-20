// Inline stroke icons (CLAUDE.md: no emoji, inline stroke SVG only).

type P = { size?: number };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.3,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  focusable: false,
});

export const ArrowRight = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const ChevronLeft = ({ size = 22 }: P) => (
  <svg {...base(size)}>
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
export const ChevronRight = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
export const ShareIcon = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6" />
  </svg>
);
export const CloseIcon = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);
export const CheckIcon = ({ size = 22 }: P) => (
  <svg {...base(size)} strokeWidth={3}>
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);
export const PapersIcon = ({ size = 20 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <path d="M8 3.5h8.5L20 7v10H8zM5 7v13.5h11M11.5 9h5M11.5 13h5" />
  </svg>
);
export const HourglassIcon = ({ size = 20 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <path d="M6 3.5h12M6 20.5h12M7.5 3.5v3.5l4.5 5 4.5-5V3.5M7.5 20.5V17l4.5-5 4.5 5v3.5" />
  </svg>
);
export const PeopleIcon = ({ size = 20 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <circle cx="9" cy="8.5" r="3.5" />
    <path d="M2.5 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M15.500 5.300a3.500 3.500 0 0 1 0 6.400M18 14.600c2 .8 3.200 2.700 3.500 5.400" />
  </svg>
);
export const PassportIcon = ({ size = 20 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <circle cx="12" cy="10" r="3.500" />
    <path d="M9 17h6" />
  </svg>
);
export const DiceIcon = ({ size = 26 }: P) => (
  <svg {...base(size)} strokeWidth={2}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <g fill="currentColor" stroke="none">
      <circle cx="8.5" cy="8.5" r="1.5" />
      <circle cx="15.5" cy="8.5" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="8.5" cy="15.5" r="1.5" />
      <circle cx="15.5" cy="15.5" r="1.5" />
    </g>
  </svg>
);
