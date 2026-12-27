import type { SVGProps } from "react";

/**
 * Drawlith's icon set: 20px grid, 1.6 stroke, round ends and joins like a felt pen.
 * All icons are decorative (aria-hidden);
 * the control that holds one carries the accessible name.
 */
const PATHS = {
  select: <path d="M5 3.5v12.2l3.3-3.1 2.3 4.7 2.1-1-2.3-4.6 4.6-.3z" />,
  hand: (
    <path d="M7 10.5V5.2a1.2 1.2 0 0 1 2.4 0V9m0-4.8a1.2 1.2 0 0 1 2.4 0V9m0-3.6a1.2 1.2 0 0 1 2.4 0V9.4m0-2a1.2 1.2 0 0 1 2.4 0v4.4c0 3.1-2.3 5.7-5.4 5.7h-.6c-1.8 0-3-.8-4.1-2.3L3.3 11.6a1.2 1.2 0 0 1 1.9-1.5L7 12" />
  ),
  rectangle: <path d="M3.5 5h13v10h-13z" />,
  diamond: <path d="M10 2.8 17.2 10 10 17.2 2.8 10z" />,
  ellipse: <ellipse cx="10" cy="10" rx="7" ry="5.6" />,
  arrow: <path d="M3.8 16.2 15.6 4.4M9.2 4.4h6.4v6.4" />,
  line: <path d="M3.8 16.2 16.2 3.8" />,
  highlighter: <path d="M12.6 3.4l4 4-7.4 7.4h-4v-4zM10.6 5.4l4 4M3 17.2h8" />,
  draw: <path d="M3 14.5c1.8-3.6 3.4-6.3 4.9-6.3 1.6 0 .8 5 2.9 5 1.9 0 2.6-5.6 6.2-8" />,
  text: <path d="M4.5 5.5v-2h11v2M10 3.5v13M7.3 16.5h5.4" />,
  textbox: <path d="M3 5.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM6.5 7.5h7M6.5 10.5h5M6.5 13.5h3" />,
  present: <path d="M2.5 4h15M3.5 4v8.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V4M10 13.5v3M7 17.5l3-1 3 1M8.5 7l3.5 2-3.5 2z" />,
  outline: <path d="M4 5h.01M7 5h9M4 10h.01M7 10h9M7 15h9M4 15h.01M3.5 5h1M3.5 10h1M3.5 15h1" />,
  sticky: <path d="M3.5 3.5h13v8.6l-4.4 4.4H3.5zM16.5 12.1h-4.4v4.4" />,
  frame: <path d="M3 7.5h14v9H3zM3 4.5h6" />,
  image: (
    <>
      <path d="M3 4.5h14v11H3zM3 13l4-3.8 3 2.8 2.2-2 4.8 4.5" />
      <circle cx="13.2" cy="7.8" r="1.2" />
    </>
  ),
  crop: <path d="M6 2.5V14h11.5M2.5 6H14v11.5" />,
  eraser: <path d="M9 16.5h7.5M4 12.4l7.1-7.1a1.4 1.4 0 0 1 2 0l2.6 2.6a1.4 1.4 0 0 1 0 2l-6.6 6.6H8.1zM7.4 9.1l4.5 4.5" />,
  laser: (
    <>
      <path d="M3.5 16.5c2.5-1 4.2-2.8 6.3-5.4" strokeDasharray="0.1 2.6" />
      <circle cx="12.6" cy="7.6" r="2.4" fill="currentColor" stroke="none" />
      <path d="M12.6 2.6v.8M17.6 7.6h-.8M16.1 4.1l-.6.6" />
    </>
  ),
  shapes: (
    <>
      <path d="M3 9.5h7v7H3z" />
      <circle cx="13.5" cy="6.5" r="3.5" />
    </>
  ),
  note: <path d="M3.5 3.5h13v8.6l-4.4 4.4H3.5zM16.5 12.1h-4.4v4.4" />,
  help: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8 8a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.3v.4M10 13.9v.1" />
    </>
  ),
  sliders: <path d="M3.5 6h6M13.5 6h3M3.5 14h3M10.5 14h6M11.5 4v4M8.5 12v4" />,
  eyedropper: <path d="M12.5 4.5l3 3M11 6l3 3-7.5 7.5H3.5v-3L11 6zM13.2 3.3a1.8 1.8 0 0 1 2.5 0l1 1a1.8 1.8 0 0 1 0 2.5L15.5 8 12 4.5z" />,
  palette: (
    <>
      <path d="M10 2.5a7.5 7.5 0 1 0 0 15c1.2 0 1.6-.9 1.2-1.8-.5-1.1.2-2.2 1.4-2.2h1.8a3.1 3.1 0 0 0 3.1-3.1C17.5 5.7 14.1 2.5 10 2.5z" />
      <circle cx="6.5" cy="9" r=".9" fill="currentColor" />
      <circle cx="9.5" cy="6" r=".9" fill="currentColor" />
      <circle cx="13.2" cy="7.2" r=".9" fill="currentColor" />
    </>
  ),
  
  lock: <path d="M5 9h10v8H5zM7.2 9V6.6a2.8 2.8 0 0 1 5.6 0V9" />,
  unlock: <path d="M5 9h10v8H5zM7.2 9V6.6a2.8 2.8 0 0 1 5.4-1" />,
  pen: <path d="M4 16l1-4 7.8-7.8a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L8 15zM11.6 5.4l3 3" />,
  undo: <path d="M7.5 4.8 4 8.3l3.5 3.5M4 8.3h8.2a3.8 3.8 0 0 1 0 7.7H9" />,
  redo: <path d="M12.5 4.8 16 8.3l-3.5 3.5M16 8.3H7.8a3.8 3.8 0 0 0 0 7.7H11" />,
  plus: <path d="M10 4.5v11M4.5 10h11" />,
  minus: <path d="M4.5 10h11" />,
  fit: <path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4" />,
  home: <path d="M3 9.5 10 3.5l7 6M5 8v8.5h10V8M8.3 16.5v-4.3h3.4v4.3" />,
  boards: <path d="M3.5 3.5h5.5v5.5H3.5zM11 3.5h5.5v5.5H11zM3.5 11h5.5v5.5H3.5zM11 11h5.5v5.5H11z" />,
  list: <path d="M3.5 5h13M3.5 10h13M3.5 15h13" />,
  back: <path d="M11.5 4.5 6 10l5.5 5.5" />,
  next: <path d="M8.5 4.5 14 10l-5.5 5.5" />,
  down: <path d="M5 8l5 5 5-5" />,
  code: <path d="M7 6 3 10l4 4M13 6l4 4-4 4M11 4 9 16" />,
  moveUp: <path d="M10 16V4M5 9l5-5 5 5" />,
  moveDown: <path d="M10 4v12M5 11l5 5 5-5" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="4.5" cy="10" r="1.4" />
      <circle cx="10" cy="10" r="1.4" />
      <circle cx="15.5" cy="10" r="1.4" />
    </g>
  ),
  history: <path d="M3.6 10a6.4 6.4 0 1 0 1.9-4.5M3.5 3.5v2.8h2.8M10 6.5V10l2.6 1.6" />,
  search: <path d="M8.7 3.7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12.4 12.4l4.1 4.1" />,
  folder: <path d="M2.5 5h5.3l1.6 1.8h8.1v9H2.5z" />,
  trash: <path d="M3.5 5.5h13M8 5.5v-2h4v2M5.3 5.5l.8 11h7.8l.8-11M8.4 8.5v5M11.6 8.5v5" />,
  check: <path d="M4.5 10.5 8 14l7.5-8" />,
  close: <path d="M5 5l10 10M15 5 5 15" />,
  sun: (
    <>
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </>
  ),
  moon: <path d="M15.8 12.6A6.6 6.6 0 0 1 7.4 4.2a6.6 6.6 0 1 0 8.4 8.4z" />,
  download: <path d="M10 3.5v9M6 8.8l4 4 4-4M4 16.5h12" />,
  upload: <path d="M10 13V4M6 7.7l4-4 4 4M4 16.5h12" />,
  library: <path d="M3.5 4h3v12.5h-3zM8.5 4h3v12.5h-3zM13.4 4.6l2.8-.7 2.3 11.8-2.8.6z" />,
  keyboard: <path d="M2.5 5.5h15v9h-15zM5.5 8.5h1M8.5 8.5h1M11.5 8.5h1M14.5 8.5h1M6.5 11.5h7" />,
  link: <path d="M8.6 11.4a3 3 0 0 0 4.2 0l2.7-2.7a3 3 0 0 0-4.2-4.2L10.2 5.6M11.4 8.6a3 3 0 0 0-4.2 0l-2.7 2.7a3 3 0 0 0 4.2 4.2l1.1-1.1" />,
  duplicate: <path d="M7 7h9.5v9.5H7zM13 7V3.5H3.5V13H7" />,
  group: <path d="M2.5 5.5v-3h3M14.5 2.5h3v3M17.5 14.5v3h-3M5.5 17.5h-3v-3M6 6h5v5H6zM9 9h5v5H9z" />,
  ungroup: <path d="M4 4h6v6H4zM10 10h6v6h-6z" />,
  flipH: <path d="M10 2.5v15M8 5.5 3.5 14H8zM12 5.5l4.5 8.5H12z" />,
  flipV: <path d="M2.5 10h15M5.5 8 14 3.5V8zM5.5 12l8.5 4.5V12z" />,
  front: <path d="M10 16.5V6.5M6.5 10 10 6.5l3.5 3.5M4.5 3.5h11" />,
  forward: <path d="M10 15.5V5.5M6.5 9 10 5.5 13.5 9" />,
  backward: <path d="M10 4.5v10M6.5 11l3.5 3.5 3.5-3.5" />,
  backmost: <path d="M10 3.5v10M6.5 10l3.5 3.5 3.5-3.5M4.5 16.5h11" />,
  alignLeft: <path d="M3.5 2.5v15M6 5.5h10v3H6zM6 11.5h6v3H6z" />,
  alignCenterH: <path d="M10 2.5v15M4.5 5.5h11v3h-11zM7 11.5h6v3H7z" />,
  alignRight: <path d="M16.5 2.5v15M4 5.5h10v3H4zM8 11.5h6v3H8z" />,
  alignTop: <path d="M2.5 3.5h15M5.5 6v10h3V6zM11.5 6v6h3V6z" />,
  alignCenterV: <path d="M2.5 10h15M5.5 4.5h3v11h-3zM11.5 7h3v6h-3z" />,
  alignBottom: <path d="M2.5 16.5h15M5.5 4v10h3V4zM11.5 8v6h3V8z" />,
  distributeH: <path d="M3.5 2.5v15M16.5 2.5v15M8.5 6h3v8h-3z" />,
  distributeV: <path d="M2.5 3.5h15M2.5 16.5h15M6 8.5h8v3H6z" />,
  roller: <path d="M4 3h9.5v4.5H4zM13.5 5H17v4.5H9.5V12M8 12h3v5.5H8z" />,
  gapX: <path d="M3 4v12M17 4v12M6.5 10h7M8 8.2 6.2 10 8 11.8M12 8.2l1.8 1.8-1.8 1.8" />,
  gapY: <path d="M4 3h12M4 17h12M10 6.5v7M8.2 8 10 6.2 11.8 8M8.2 12 10 13.8l1.8-1.8" />,
  command: <path d="M7 7h6v6H7zM7 7H5.2A1.8 1.8 0 1 1 7 5.2zM13 7V5.2A1.8 1.8 0 1 1 14.8 7zM13 13h1.8a1.8 1.8 0 1 1-1.8 1.8zM7 13v1.8A1.8 1.8 0 1 1 5.2 13z" />,
  sidebar: <path d="M2.5 3.5h15v13h-15zM12.5 3.5v13" />,
  grid: <path d="M2.5 7h15M2.5 13h15M7 2.5v15M13 2.5v15" />,
  magnet: <path d="M5 3.5v6.5a5 5 0 0 0 10 0V3.5h-3.2V10a1.8 1.8 0 0 1-3.6 0V3.5zM5 6.6h3.2M11.8 6.6H15" />,
  open: <path d="M2.5 5h5.3l1.6 1.8h8.1v2.4M2.5 5v10.8h12.2l2.8-6.6H5.6l-3.1 6.6" />,
  export: <path d="M10 12V3.5M6.5 7 10 3.5 13.5 7M4 10.5v6h12v-6" />,
  signout: <path d="M8 3.5H3.5v13H8M12.5 6.5 16 10l-3.5 3.5M16 10H7.5" />,
  user: <path d="M10 3.5a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zM3.5 17c.6-3.2 3.3-5 6.5-5s5.9 1.8 6.5 5" />,
  eye: (
    <>
      <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" />
      <circle cx="10" cy="10" r="2.3" />
    </>
  ),
  eyeOff: <path d="M4.2 6.6A14 14 0 0 0 2 10s3 5.5 8 5.5c1.3 0 2.4-.4 3.4-.9M7.8 4.8c.7-.2 1.4-.3 2.2-.3 5 0 8 5.5 8 5.5a14 14 0 0 1-1.9 2.5M3 3l14 14" />,
  matchCase: <path d="M2.5 15 6.5 5l4 10M3.9 11.6h5.2M17 9v6M17 12a2.4 2.7 0 1 1-4.8 0 2.4 2.7 0 0 1 4.8 0z" />,
  replace: <path d="M4 8.5V7a2 2 0 0 1 2-2h9M12.5 2.5 15 5l-2.5 2.5M16 11.5V13a2 2 0 0 1-2 2H5M7.5 12.5 5 15l2.5 2.5" />,
  layers: <path d="m10 3 7.5 4-7.5 4-7.5-4zM2.5 10.5l7.5 4 7.5-4M2.5 13.800l7.5 4 7.5-4" />,
  cloud: <path d="M6 15.5h8.5a3.3 3.3 0 0 0 .4-6.6A4.8 4.8 0 0 0 5.6 8 3.8 3.8 0 0 0 6 15.5z" />,
  cloudOff: <path d="M6 15.5h8.5M15.9 13.9a3.3 3.3 0 0 0-1-5 4.8 4.8 0 0 0-7.4-3.1M5.3 8.2A3.8 3.8 0 0 0 6 15.5M3 3l14 14" />,
  alert: <path d="M10 3 18 16.5H2zM10 8v4M10 13.8v.4" />,
  textLeft: <path d="M3.5 5h13M3.5 8.5h8M3.5 12h13M3.5 15.5h8" />,
  textCenter: <path d="M3.5 5h13M6 8.5h8M3.5 12h13M6 15.5h8" />,
  textRight: <path d="M3.5 5h13M8.5 8.5h8M3.5 12h13M8.5 15.5h8" />,
  valignTop: <path d="M3.5 3.5h13M10 7v9.5M6.8 10.2 10 7l3.2 3.2" />,
  valignMiddle: <path d="M3.5 10h13M10 3v4.5M10 12.5V17M7.5 5l2.5 2.5L12.5 5M7.5 15l2.5-2.5 2.5 2.5" />,
  valignBottom: <path d="M3.5 16.5h13M10 3.5V13M6.8 9.8 10 13l3.2-3.2" />,
  restore: <path d="M3.6 10a6.4 6.4 0 1 0 1.9-4.5M3.5 3.5v2.8h2.8" />,
  // Pages: a sheet with a drawing on it, and a sheet with writing on it.
  canvasPage: <path d="M4.5 3h11v14h-11zM7 12.5c1.2-2.4 2.2-4 3.1-4 1 0 .5 3 1.9 3 .8 0 1.3-1.3 1.6-2.3" />,
  docPage: <path d="M4.5 3h11v14h-11zM7.2 7h5.6M7.2 10h5.6M7.2 13h3.4" />,
  pages: <path d="M6.5 2.8h9.7v12.4M3.8 5.6h9.7v11.6H3.8z" />,
  star: <path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5L10 14.2l-4.5 2.4.9-5-3.6-3.5 5-.7z" />,
  pin: <path d="M7.2 3h5.6M8 3v5l-2.5 3.2h9L12 8V3M10 11.2V17" />,
  grip: <path d="M7.5 5h.01M12.5 5h.01M7.5 10h.01M12.5 10h.01M7.5 15h.01M12.5 15h.01" strokeWidth={2.6} />,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
