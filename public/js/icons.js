/* Clay-style app icons + small monochrome glyphs. */

const APP_ICONS = {
  files: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-files-back" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC98F"/><stop offset="1" stop-color="#EE8F47"/></linearGradient>
      <linearGradient id="gi-files-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEF9"/><stop offset="1" stop-color="#F0E4CD"/></linearGradient>
    </defs>
    <path d="M11 17a7 7 0 0 1 7-7h9.6a7 7 0 0 1 5 2.1L36 15.6h10a7 7 0 0 1 7 7V20H11v-3Z" fill="url(#gi-files-back)"/>
    <path d="M11 24a7 7 0 0 1 7-7h28a7 7 0 0 1 7 7v22a7 7 0 0 1-7 7H18a7 7 0 0 1-7-7V24Z" fill="url(#gi-files-front)"/>
    <ellipse cx="21" cy="27.5" rx="9" ry="2.6" fill="#FFFFFF" opacity=".7"/>
    <path d="M17 33h18M17 39h13" stroke="#D9C8AC" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,
  terminal: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-term" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A3627"/><stop offset="1" stop-color="#241A13"/></linearGradient>
    </defs>
    <rect x="8" y="11" width="48" height="42" rx="10" fill="url(#gi-term)"/>
    <rect x="11" y="14" width="42" height="15" rx="7" fill="#FFFFFF" opacity=".06"/>
    <path d="M17 27l7 6-7 6" stroke="#F2E7D3" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M29 40h14" stroke="#8FB7FF" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="49" cy="20" r="2.4" fill="#F2A25C"/>
    <circle cx="42" cy="20" r="2.4" fill="#8FB7FF"/>
  </svg>`,
  editor: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-edit-page" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEF9"/><stop offset="1" stop-color="#F1E5CF"/></linearGradient>
      <linearGradient id="gi-edit-pen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4D97FF"/><stop offset="1" stop-color="#006BFF"/></linearGradient>
    </defs>
    <path d="M14 12a5 5 0 0 1 5-5h20l11 11v34a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V12Z" fill="url(#gi-edit-page)"/>
    <path d="M39 7v8a3 3 0 0 0 3 3h8" fill="#E7D9BF"/>
    <path d="M21 24h14M21 31h11M21 38h8" stroke="#D3BF9F" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M46.6 30.4a4 4 0 0 1 5.6 5.6L39 49.4l-7.2 1.7 1.7-7.2 13.1-13.5Z" fill="url(#gi-edit-pen)"/>
  </svg>`,
  preview: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-prev-frame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEF9"/><stop offset="1" stop-color="#EFE3CC"/></linearGradient>
      <linearGradient id="gi-prev-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BCD7FF"/><stop offset="1" stop-color="#8FB7FF"/></linearGradient>
    </defs>
    <rect x="8" y="12" width="48" height="40" rx="8" fill="url(#gi-prev-frame)"/>
    <rect x="13" y="17" width="38" height="26" rx="4" fill="url(#gi-prev-sky)"/>
    <circle cx="24" cy="25" r="4" fill="#FFF3D6"/>
    <path d="M13 40l10-9 8 6 7-7 13 10v2a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4v-2Z" fill="#F2A25C"/>
    <path d="M13 42l11-8 8 5 7-5 12 8v1a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4v-1Z" fill="#7FB069" opacity=".9"/>
  </svg>`,
  system: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-sys" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEF9"/><stop offset="1" stop-color="#EFE3CC"/></linearGradient>
    </defs>
    <circle cx="32" cy="32" r="23" fill="url(#gi-sys)"/>
    <path d="M14 40a18 18 0 0 1 36 0" fill="none" stroke="#E4D5BA" stroke-width="7" stroke-linecap="round"/>
    <path d="M14 40a18 18 0 0 1 22-17" fill="none" stroke="#006BFF" stroke-width="7" stroke-linecap="round"/>
    <circle cx="32" cy="40" r="4.4" fill="#33261A"/>
    <path d="M32 40l8-9" stroke="#33261A" stroke-width="3.4" stroke-linecap="round"/>
  </svg>`,
  settings: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-set" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD9A8"/><stop offset="1" stop-color="#F29B52"/></linearGradient>
    </defs>
    <g fill="url(#gi-set)">
      <rect x="28" y="6" width="8" height="12" rx="4"/>
      <rect x="28" y="46" width="8" height="12" rx="4"/>
      <rect x="6" y="28" width="12" height="8" rx="4"/>
      <rect x="46" y="28" width="12" height="8" rx="4"/>
      <rect x="28" y="6" width="8" height="12" rx="4" transform="rotate(45 32 32)"/>
      <rect x="28" y="46" width="8" height="12" rx="4" transform="rotate(45 32 32)"/>
      <rect x="28" y="6" width="8" height="12" rx="4" transform="rotate(-45 32 32)"/>
      <rect x="28" y="46" width="8" height="12" rx="4" transform="rotate(-45 32 32)"/>
    </g>
    <circle cx="32" cy="32" r="15" fill="url(#gi-set)"/>
    <circle cx="32" cy="32" r="9" fill="#FFFEF9"/>
    <circle cx="32" cy="32" r="4.5" fill="#E4D5BA"/>
  </svg>`,
  trash: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-trash" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFEF9"/><stop offset="1" stop-color="#EDE0C9"/></linearGradient>
    </defs>
    <path d="M19 22h26l-2.4 28a6 6 0 0 1-6 5.5H27.4a6 6 0 0 1-6-5.5L19 22Z" fill="url(#gi-trash)"/>
    <rect x="14" y="15" width="36" height="7" rx="3.5" fill="#F2A25C"/>
    <path d="M26 12a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4" fill="none" stroke="#F2A25C" stroke-width="4" stroke-linecap="round"/>
    <path d="M27 30v16M32 30v16M37 30v16" stroke="#D9C8AC" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`,
  about: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-about" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4D97FF"/><stop offset="1" stop-color="#0053CC"/></linearGradient>
    </defs>
    <circle cx="32" cy="32" r="23" fill="url(#gi-about)"/>
    <path d="M32 16l3.4 9.6L45 29l-9.6 3.4L32 42l-3.4-9.6L19 29l9.6-3.4L32 16Z" fill="#FFF6E6"/>
    <circle cx="45" cy="18" r="3" fill="#F2A25C"/>
    <circle cx="18" cy="43" r="2.4" fill="#FFF6E6" opacity=".8"/>
  </svg>`,
  opencode: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient id="gi-oc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5AA2FF"/><stop offset="1" stop-color="#0057D8"/></linearGradient>
    </defs>
    <rect x="9" y="11" width="46" height="42" rx="12" fill="url(#gi-oc)"/>
    <rect x="12" y="14" width="40" height="15" rx="8" fill="#FFFFFF" opacity=".14"/>
    <path d="M22 27l-6 5.5 6 5.5" stroke="#FFF6E6" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M42 27l6 5.5-6 5.5" stroke="#FFF6E6" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M35 25l-6 15" stroke="#F2A25C" stroke-width="3.2" stroke-linecap="round"/>
  </svg>`,
  launcher: `
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <g fill="#006BFF">
      <rect x="12" y="12" width="11" height="11" rx="3.5"/>
      <rect x="26.5" y="12" width="11" height="11" rx="3.5" fill="#F2A25C"/>
      <rect x="41" y="12" width="11" height="11" rx="3.5"/>
    </g>
    <g fill="#F2A25C">
      <rect x="12" y="26.5" width="11" height="11" rx="3.5"/>
      <rect x="26.5" y="26.5" width="11" height="11" rx="3.5" fill="#006BFF"/>
      <rect x="41" y="26.5" width="11" height="11" rx="3.5"/>
    </g>
    <g fill="#006BFF">
      <rect x="12" y="41" width="11" height="11" rx="3.5"/>
      <rect x="26.5" y="41" width="11" height="11" rx="3.5"/>
      <rect x="41" y="41" width="11" height="11" rx="3.5" fill="#F2A25C"/>
    </g>
  </svg>`,
};

export function appIcon(name, cls = '') {
  const svg = APP_ICONS[name] || APP_ICONS.about;
  return `<span class="app-icon ${cls}">${svg}</span>`;
}

/* --- small monochrome glyphs (16px, currentColor) --- */

const GLYPHS = {
  file: 'M6 2h8l4 4v16H6V2Zm8 1v3h3',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z',
  image: 'M3 5h18v14H3V5Zm3 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-3 9 6-6 4 4 3-3 5 5',
  code: 'M8 6 3 12l5 6M16 6l5 6-5 6',
  archive: 'M4 3h16v4H4V3Zm1 4h14v14H5V7Zm5 4h4',
  audio: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm10-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  video: 'M3 6h12v12H3V6Zm12 4 6-3v10l-6-3',
  pdf: 'M6 2h8l4 4v16H6V2Zm8 1v3h3M8 13h8M8 17h5',
  upload: 'M12 16V4m0 0L6 10m6-6 6 6M4 20h16',
  download: 'M12 4v12m0 0 6-6m-6 6-6-6M4 20h16',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4',
  search: 'M10 3a7 7 0 1 0 4.6 12.3L20 20.7 21.4 19l-5.4-5.4A7 7 0 0 0 10 3Z',
  grid: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4Zm-9 9h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  list: 'M4 6h16M4 12h16M4 18h16',
  trash: 'M5 7h14l-1 13H6L5 7Zm3 0V4h8v3M3 7h18',
  edit: 'M4 20l4-1L20 7l-3-3L5 16l-1 4Z',
  copy: 'M9 9h11v11H9V9ZM4 15V4h11',
  move: 'M12 3v18m0-18-4 4m4-4 4 4M3 12h18m-18 0 4-4m-4 4 4 4',
  restore: 'M4 4v6h6M4.5 10a8 8 0 1 1 1 7',
  x: 'M5 5l14 14M19 5 5 19',
  chevronLeft: 'M14 6l-6 6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  home: 'M4 11 12 4l8 7v9h-5v-6h-6v6H4v-9Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2',
  disk: 'M5 4h14v6H5V4Zm0 9h14v7H5v-7Zm3-6h2m-2 9h2',
  cpu: 'M7 7h10v10H7V7ZM4 10h3M4 14h3m10-4h3m-3 4h3M10 4v3m4-3v3m-4 10v3m4-3v3',
  memory: 'M4 7h16v10H4V7Zm3 10v3m5-3v3m5-3v3M8 10v4m4-4v4m4-4v4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.2h.01M11 11h2v6h-2',
  sliders: 'M4 7h10m4 0h2M4 17h4m4 0h8M14 4v6M8 14v6',
  check: 'M5 13l4 4L20 6',
  external: 'M14 4h6v6M20 4 10 14M8 5H4v15h15v-4',
  save: 'M5 3h12l3 3v15H5V3Zm3 0v6h8V3m-8 12h8v6H8v-6Z',
  terminal: 'M4 5h16v14H4V5Zm3 4 3 3-3 3m6 0h5',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  palette: 'M12 3a9 9 0 0 0 0 18c2 0 2.5-1.2 2.5-2.5S13.5 16 15 16h2a4 4 0 0 0 4-4c0-5-4-9-9-9Zm-5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm3-4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  lock: 'M6 11h12v9H6v-9Zm2 0V7a4 4 0 1 1 8 0v4',
  pin: 'M12 2a5 5 0 0 0-5 5c0 4 5 15 5 15s5-11 5-15a5 5 0 0 0-5-5Zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  power: 'M12 3v9m6.4-5.4a9 9 0 1 1-12.8 0',
};

export function glyph(name) {
  const d = GLYPHS[name] || GLYPHS.file;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}

export function glyphIcon(name, cls = 'icon') {
  return `<span class="${cls}">${glyph(name)}</span>`;
}
