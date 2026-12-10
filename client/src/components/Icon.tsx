/**
 * Simple line icons as inline SVG (UI design 1, principle 10: no images to download).
 * Icons are decoration only; every icon sits next to a text label.
 */

const paths = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  flocks:
    'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14a6.5 6.5 0 013.5 6',
  users:
    'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14a6.5 6.5 0 013.5 6',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  barn: 'M3 10l9-6 9 6M5 9v11h14V9M9 20v-6h6v6',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  leaf: 'M5 19C5 11 10 5 20 4c-1 10-7 15-15 15zM5 19l7-7',
  phone: 'M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2',
  heartPlus: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10zM12 9v6M9 12h6',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 5l7 7-7 7',
  check: 'M5 13l4 4L19 7',
  cross: 'M6 6l12 12M18 6L6 18',
  alert: 'M12 4l9 16H3L12 4zM12 10v4M12 17h.01',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5h.01',
  sync: 'M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5',
  offline:
    'M3 3l18 18M8.5 16.5a5 5 0 017 0M5 13a10 10 0 014.5-2.6M19 13a10 10 0 00-2.2-1.6M2 9a15 15 0 015-3M22 9a15 15 0 00-9.6-3.9M12 20h.01',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  egg: 'M12 3c-4 0-7 6.5-7 11a7 7 0 0014 0c0-4.5-3-11-7-11z',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff:
    'M3 3l18 18M10.6 6.1A10 10 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.6 6.6C3.8 8.4 2 12 2 12s4 7 10 7a9.6 9.6 0 004.4-1M9.9 9.9a3 3 0 004.2 4.2',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z',
  key: 'M14 10a4 4 0 11-8 0 4 4 0 018 0zM13 12l7 7M17 16l2-2M15 18l2-2',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  feed: 'M4 20h16M6 20V9l6-5 6 5v11M10 20v-6h4v6',
  backspace: 'M9 5h11v14H9l-6-7 6-7zM12 9l5 6M17 9l-5 6',
  share: 'M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  addSquare:
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM12 8v8M8 12h8',
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  name: IconName;
  /** Extra classes; the icon stays 20 px unless these set their own h-/w- size. */
  className?: string;
  /** Spin (for the syncing pill). */
  spin?: boolean;
}

export function Icon({ name, className = '', spin = false }: IconProps) {
  const size = /(^|\s)(h|size)-/.test(className) ? '' : 'h-5 w-5';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${size} ${className} shrink-0 ${spin ? 'animate-spin' : ''}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}
