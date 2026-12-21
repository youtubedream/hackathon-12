// SVG sources, modifications and licenses are listed in CREDITS.md.
const ICONS = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"><defs>
<symbol id="i-mail" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" />
  <rect x="2" y="4" width="20" height="16" rx="2" /></symbol>
<symbol id="i-gift" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14" />
  <path d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8" />
  <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" />
  <rect x="3" y="7" width="18" height="4" rx="1" /></symbol>
<symbol id="i-router" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="8" x="2" y="14" rx="2" />
  <path d="M6.01 18H6" />
  <path d="M10.01 18H10" />
  <path d="M15 10v4" />
  <path d="M17.84 7.17a4 4 0 0 0-5.66 0" />
  <path d="M20.66 4.34a8 8 0 0 0-11.31 0" /></symbol>
<symbol id="i-house" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
  <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></symbol>
<symbol id="i-mouse-pointer-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z" /></symbol>
<symbol id="i-eraser" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" />
  <path d="m5.082 11.09 8.828 8.828" /></symbol>
<symbol id="i-shield-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
  <path d="m9 12 2 2 4-4" /></symbol>
<symbol id="i-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></symbol>
<symbol id="i-heart" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" /></symbol>
<symbol id="i-coins" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" />
  <path d="M15 6h1v4" />
  <path d="m6.134 14.768.866-.5 2 3.464" />
  <circle cx="16" cy="8" r="6" /></symbol>
<symbol id="i-circle-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" />
  <path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5" />
  <path d="M12 17h.01" /></symbol>
<symbol id="i-settings" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
  <circle cx="12" cy="12" r="3" /></symbol>
<symbol id="i-play" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></symbol>
<symbol id="i-pause" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="14" y="3" width="5" height="18" rx="1" />
  <rect x="5" y="3" width="5" height="18" rx="1" /></symbol>
<symbol id="i-plus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" />
  <path d="M12 5v14" /></symbol>
<symbol id="i-minus" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14" /></symbol>
<symbol id="i-scan" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2" />
  <path d="M17 3h2a2 2 0 0 1 2 2v2" />
  <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
  <path d="M7 21H5a2 2 0 0 1-2-2v-2" /></symbol>
<symbol id="i-x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18" />
  <path d="m6 6 12 12" /></symbol>
<symbol id="i-chevrons-up" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m17 11-5-5-5 5" />
  <path d="m17 18-5-5-5 5" /></symbol>
<symbol id="i-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></symbol>
<symbol id="i-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
  <path d="M7 11V7a5 5 0 0 1 10 0v4" /></symbol>
<symbol id="i-lock-keyhole" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="16" r="1" />
  <rect x="3" y="10" width="18" height="12" rx="2" />
  <path d="M7 10V7a5 5 0 0 1 10 0v3" /></symbol>
<symbol id="i-brick-wall" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" />
  <path d="M12 9v6" />
  <path d="M16 15v6" />
  <path d="M16 3v6" />
  <path d="M3 15h18" />
  <path d="M3 9h18" />
  <path d="M8 15v6" />
  <path d="M8 3v6" /></symbol>
<symbol id="i-fingerprint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
  <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
  <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
  <path d="M2 12a10 10 0 0 1 18-6" />
  <path d="M2 16h.01" />
  <path d="M21.8 16c.2-2 .131-5.354 0-6" />
  <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
  <path d="M8.65 22c.21-.66.45-1.32.57-2" />
  <path d="M9 6.8a6 6 0 0 1 9 5.2v2" /></symbol>
<symbol id="i-globe" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" />
  <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
  <path d="M2 12h20" /></symbol>
<symbol id="i-network" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><rect x="16" y="16" width="6" height="6" rx="1" />
  <rect x="2" y="16" width="6" height="6" rx="1" />
  <rect x="9" y="2" width="6" height="6" rx="1" />
  <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" />
  <path d="M12 12V8" /></symbol>
<symbol id="i-timer" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><line x1="10" x2="14" y1="2" y2="2" />
  <line x1="12" x2="15" y1="14" y2="11" />
  <circle cx="12" cy="14" r="8" /></symbol>
<symbol id="i-trash-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10 11v6" />
  <path d="M14 11v6" />
  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  <path d="M3 6h18" />
  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></symbol>
<symbol id="i-rotate-ccw" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
  <path d="M3 3v5h5" /></symbol>
<symbol id="i-volume-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
  <path d="M16 9a5 5 0 0 1 0 6" />
  <path d="M19.364 18.364a9 9 0 0 0 0-12.728" /></symbol>
<symbol id="i-volume-x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z" />
  <path d="m16.5 14.5 5-5" />
  <path d="m16.5 9.5 5 5" /></symbol>
<symbol id="i-move" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20" />
  <path d="m15 19-3 3-3-3" />
  <path d="m19 9 3 3-3 3" />
  <path d="M2 12h20" />
  <path d="m5 9-3 3 3 3" />
  <path d="m9 5 3-3 3 3" /></symbol>
<symbol id="i-circle-alert" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" />
  <line x1="12" x2="12" y1="8" y2="12" />
  <line x1="12" x2="12.01" y1="16" y2="16" /></symbol>
<symbol id="i-mouse-pointer-click" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4.1 12 6" />
  <path d="m5.1 8-2.9-.8" />
  <path d="m6 12-1.9 2" />
  <path d="M7.2 2.2 8 5.1" />
  <path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" /></symbol>
<symbol id="i-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16" />
  <path d="M4 12h16" />
  <path d="M4 19h16" /></symbol>
<symbol id="i-circle-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" />
  <path d="m16 9-5.5 5.5L8 12" /></symbol>
<symbol id="i-info" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10" />
  <path d="M12 16v-4" />
  <path d="M12 8h.01" /></symbol>
<symbol id="i-hand" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2" />
  <path d="M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2" />
  <path d="M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8" />
  <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" /></symbol>
<symbol id="i-chart-no-axes-column" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21v-6" />
  <path d="M12 21V3" />
  <path d="M19 21V9" /></symbol>
<symbol id="i-sliders-horizontal" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5H3" />
  <path d="M12 19H3" />
  <path d="M14 3v4" />
  <path d="M16 17v4" />
  <path d="M21 12h-9" />
  <path d="M21 19h-5" />
  <path d="M21 5h-7" />
  <path d="M8 10v4" />
  <path d="M8 12H3" /></symbol>
<symbol id="i-map" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z" />
  <path d="M15 5.764v15" />
  <path d="M9 3.236v15" /></symbol>
<symbol id="i-pin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5" />
  <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" /></symbol>
<symbol id="i-toy" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M15.75 19.13C14.92 19.13 14.25 18.29 14.25 17.25C14.25 16.22 14.92 15.38 15.75 15.38C16.58 15.38 17.25 16.22 17.25 17.25C17.25 18.29 16.58 19.13 15.75 19.13M12 11.25C10.76 11.25 9.75 10.41 9.75 9.38C9.75 8.34 10.76 7.5 12 7.5C13.24 7.5 14.25 8.34 14.25 9.38C14.25 10.41 13.24 11.25 12 11.25M8.25 19.13C7.42 19.13 6.75 18.29 6.75 17.25C6.75 16.22 7.42 15.38 8.25 15.38C9.08 15.38 9.75 16.22 9.75 17.25C9.75 18.29 9.08 19.13 8.25 19.13M12 8.25C12.41 8.25 12.75 8.59 12.75 9C12.75 9.41 12.41 9.75 12 9.75C11.59 9.75 11.25 9.41 11.25 9C11.25 8.59 11.59 8.25 12 8.25M18.75 12C18.43 12 18.12 12.07 17.84 12.2C17.36 11.59 16.71 11.07 15.93 10.67C16.5 9.87 16.84 8.9 16.84 7.85C16.84 7.83 16.84 7.81 16.84 7.79C17.93 7.56 18.75 6.59 18.75 5.42C18.75 4.09 17.66 3 16.33 3C15.64 3 15 3.29 14.58 3.75C13.83 3.28 12.95 3 12 3C11.05 3 10.16 3.28 9.42 3.75C9 3.29 8.36 3 7.67 3C6.34 3 5.25 4.09 5.25 5.42C5.25 6.58 6.07 7.55 7.15 7.79C7.15 7.81 7.15 7.83 7.15 7.85C7.15 8.9 7.5 9.88 8.06 10.67C7.29 11.07 6.64 11.59 6.16 12.2C5.88 12.07 5.57 12 5.25 12C4 12 3 13 3 14.25C3 15.5 4 16.5 5.25 16.5C5.27 16.5 5.29 16.5 5.31 16.5C5.27 16.74 5.25 17 5.25 17.25C5.25 19.32 6.59 21 8.25 21C9.26 21 10.15 20.37 10.7 19.41C11.12 19.47 11.55 19.5 12 19.5C12.45 19.5 12.88 19.47 13.3 19.41C13.85 20.37 14.74 21 15.75 21C17.41 21 18.75 19.32 18.75 17.25C18.75 17 18.73 16.74 18.69 16.5C18.71 16.5 18.73 16.5 18.75 16.5C20 16.5 21 15.5 21 14.25C21 13 20 12 18.75 12" /></symbol>
<symbol id="i-game" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M7,6H17A6,6 0 0,1 23,12A6,6 0 0,1 17,18C15.22,18 13.63,17.23 12.53,16H11.47C10.37,17.23 8.78,18 7,18A6,6 0 0,1 1,12A6,6 0 0,1 7,6M6,9V11H4V13H6V15H8V13H10V11H8V9H6M15.5,12A1.5,1.5 0 0,0 14,13.5A1.5,1.5 0 0,0 15.5,15A1.5,1.5 0 0,0 17,13.5A1.5,1.5 0 0,0 15.5,12M18.5,9A1.5,1.5 0 0,0 17,10.5A1.5,1.5 0 0,0 18.5,12A1.5,1.5 0 0,0 20,10.5A1.5,1.5 0 0,0 18.5,9Z" /></symbol>
<symbol id="i-pine" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M10,21V18H3L8,13H5L10,8H7L12,3L17,8H14L19,13H16L21,18H14V21H10Z" /></symbol>
<symbol id="i-wire" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M15,3V7.59L7.59,15H3V21H9V16.42L16.42,9H21V3M17,5H19V7H17M5,17H7V19H5" /></symbol>
<symbol id="i-strong" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M10,17L6,13L7.41,11.59L10,14.17L16.59,7.58L18,9M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1Z" /></symbol>
<symbol id="i-star" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12,1L9,9L1,12L9,15L12,23L15,15L23,12L15,9L12,1Z" /></symbol>
<symbol id="i-heartfull" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12,21.35L10.55,20.03C5.4,15.36 2,12.27 2,8.5C2,5.41 4.42,3 7.5,3C9.24,3 10.91,3.81 12,5.08C13.09,3.81 14.76,3 16.5,3C19.58,3 22,5.41 22,8.5C22,12.27 18.6,15.36 13.45,20.03L12,21.35Z" /></symbol>
<symbol id="i-speed" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M13,6V18L21.5,12M4,18L12.5,12L4,6V18Z" /></symbol>
<symbol id="i-playfull" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8,5.14V19.14L19,12.14L8,5.14Z" /></symbol>
<symbol id="i-stop" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M14,19H18V5H14M6,19H10V5H6V19Z" /></symbol>
<symbol id="i-sleigh" viewBox="0 0 640 512" fill="currentColor" stroke="none"><path d="M64 32C46.3 32 32 46.3 32 64S46.3 96 64 96l0 160c0 41.8 26.7 77.4 64 90.5l0 69.5-72 0c-13.3 0-24 10.7-24 24s10.7 24 24 24l504 0c44.2 0 80-35.8 80-80l0-8c0-13.3-10.7-24-24-24s-24 10.7-24 24l0 8c0 17.7-14.3 32-32 32l-80 0 0-64c53 0 96-43 96-96l0-96c17.7 0 32-14.3 32-32s-14.3-32-32-32l-32 0c-17.7 0-32 14.3-32 32l0 32c0 35.3-28.7 64-64 64l-48.9 0c-48.5 0-92.8-27.4-114.5-70.8l-25.2-50.5C237.7 59.4 193.4 32 144.9 32L64 32zM432 416l-256 0 0-64 256 0 0 64z"/></symbol>
<symbol id="i-santa" viewBox="6 5 60 60" stroke-width="2"><g>
    <ellipse cx="35.921" cy="37.3" rx="11.3137" ry="5.6569" fill="#FFFFFF"/>
    <path fill="#FFFFFF" d="M46.9415,35.7854c0.5998,0.5178,0.9795,1.2837,0.9795,2.1382c0,1.5594-1.2643,2.8236-2.8235,2.8236 c0,1.5593-1.2643,2.8235-2.8236,2.8235c-0.533,0-1.026-0.1564-1.4514-0.4131c0.1258,0.8535-0.1304,1.7527-0.7874,2.4096 c-1.1026,1.1027-2.8904,1.1027-3.9929,0c-0.0461-0.046-0.0785-0.0994-0.1205-0.1475c-0.5177,0.5924-1.2698,0.9745-2.1183,0.9745 c-1.5593,0-2.8236-1.2642-2.8236-2.8235c0-0.1419,0.0216-0.278,0.0417-0.4143c-0.4256,0.2575-0.9195,0.4143-1.4534,0.4143 c-1.5593,0-2.8236-1.2642-2.8236-2.8235c-0.7225,0-1.4451-0.2758-1.9964-0.8271c-1.1028-1.1026-1.1028-2.8904,0-3.993"/>
    <path fill="#FC5144" d="M25.0245,20.3199C25.5304,13.6761,30.921,9.3,35.921,9.3c6,0,9.0025,1.39,10.8816,2.3793 c10.4928,5.524,8.7806,17.3451,7.9726,22.6407c0.0496-0.0038,0.0952-0.02,0.1458-0.02c0.7418,0,1.3818,0.4086,1.7272,1.0084 c0.6921-0.0009,1.366,0.3491,1.7369,0.9916c0.3708,0.6424,0.3372,1.4011-0.0098,2c0.347,0.5989,0.3806,1.3575,0.0098,2 c-0.3709,0.6424-1.0447,0.9924-1.7368,0.9915C56.3029,41.8914,55.6628,42.3,54.921,42.3s-1.382-0.4086-1.7273-1.0085 c-0.6922,0.0009-1.366-0.3491-1.7368-0.9915c-0.3709-0.6425-0.3372-1.4011,0.0097-2c-0.3469-0.5989-0.3806-1.3576-0.0097-2 c0.0542-0.094,0.127-0.1681,0.1933-0.2494l-1.0313-0.4833L25.0245,20.3199z"/>
    <path fill="#E03C34" d="M25.3932,20.6669L44.921,20.3c0,0,4-3-1-10c14,4,11.0735,22.8005,11.0837,22.9368 c-0.0188-0.0256-0.0771,0.0845-0.2295,1.0832c0.0496-0.0038,0.0952-0.02,0.1458-0.02l-3.4641,2 c0.0542-0.094,0.127-0.1681,0.1933-0.2494l-1.0597,0.5655L25.3932,20.6669z"/>
    <path fill="#E03C34" d="M55.0047,33.2368C55.0174,33.2542,55.0118,33.3315,55.0047,33.2368L55.0047,33.2368z"/>
    <path fill="#FFFFFF" d="M50.921,38.3c0,2.2091,1.7908,4,4,4c2.2091,0,4-1.7909,4-4s-1.7909-4-4-4c-2,1-2,1-3.2961,1.7331 C51.1809,36.6774,50.921,37.4584,50.921,38.3z"/>
    <path fill="#6A462F" d="M16.0537,58.5598C13.9381,56.7262,12.6,54.0194,12.6,51.0001c0-4.503,3.9885-7.646,7.6297-8.6534 c1.3738-0.38,2.8394,0.0319,3.7804,1.1026C26.2083,45.9505,30.0567,51.4447,28.6,58"/>
    <path fill="#FFFFFF" d="M46.7431,20.3H25.0989c-0.6506,0-1.1779,0.4175-1.1779,0.9325v3.135c0,0.515,0.5273,0.9325,1.1779,0.9325 h0.2961h21.3481c0.6505,0,1.1779-0.4175,1.1779-0.9325v-3.135C47.921,20.7175,47.3936,20.3,46.7431,20.3z"/>
    <path fill="#FC5144" d="M54.796,60.9c0,0,2-13.9-10-13.9c-3.1919,2.1279-5.9264,3.5984-9,3.5921h0.125 c-3.0736,0.0063-5.8082-1.4642-9-3.5921c-12,0-10,13.9-10,13.9"/>
    <path fill="#E03C34" d="M44.796,47c-3.1699,2.1133-4.875,3-8.9375,3.5886C48.921,51,48.921,56.9,49.6831,60.9 c4.2379,0,5.1129,0,5.1129,0S56.796,47,44.796,47z"/>
    <path fill="#FFFFFF" d="M38.921,61v-5.9095c5.5076-0.3459,9.5193-2.7944,10.9741-7.0259C48.5656,47.4055,46.9,47,44.796,47 c-3.1699,2.1133-5.8895,3.5746-8.9375,3.5886c-3.048-0.014-5.7676-1.4753-8.9375-3.5886c-2.0474,0-3.6792,0.3846-4.991,1.0124 c2.4717,4.1207,6.142,6.3653,10.991,6.9589V61"/>
    <path fill="#A57939" d="M12.6,51.0001c0-4.503,3.9885-7.646,7.6297-8.6534c1.3738-0.38,2.8394,0.0319,3.7804,1.1026 C26.2083,45.9505,30.0567,51.4447,28.6,58c0,0-9-9-11-9"/>
  </g>
  <g/>
  <g>
    <path fill="#FFCD9E" d="M46.5401,25.3207c0.4651,1.5491,0.7195,3.2271,0.7195,4.9793c0,1.7891-0.3386,5-0.7492,5.077 c-5.5894-3.077-12.7152-4.7519-21.1523,0.0855C24.921,34.3,24.5824,32.1215,24.5824,30.3c0-1.4757,0.1804-2.8987,0.5152-4.2364"/>
  </g>
  <g/>
  <g>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M46.9415,35.7854c0.5998,0.5178,0.9795,1.2837,0.9795,2.1382c0,1.5594-1.2643,2.8236-2.8235,2.8236 c0,1.5593-1.2643,2.8235-2.8236,2.8235c-0.533,0-1.026-0.1564-1.4514-0.4131c0.1258,0.8535-0.1304,1.7527-0.7874,2.4096 c-1.1026,1.1027-2.8904,1.1027-3.9929,0c-0.0461-0.046-0.0785-0.0994-0.1205-0.1475c-0.5177,0.5924-1.2698,0.9745-2.1183,0.9745 c-1.5593,0-2.8236-1.2642-2.8236-2.8235c0-0.1419,0.0216-0.278,0.0417-0.4143c-0.4256,0.2575-0.9195,0.4143-1.4534,0.4143 c-1.5593,0-2.8236-1.2642-2.8236-2.8235c-0.7225,0-1.4451-0.2758-1.9964-0.8271c-1.1028-1.1026-1.1028-2.8904,0-3.993"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M16.0537,58.5598C13.9381,56.7262,12.6,54.0194,12.6,51.0001c0-4.503,3.9885-7.646,7.6297-8.6534 c1.3738-0.38,2.8394,0.0319,3.7804,1.1026C26.2083,45.9505,30.0567,51.4447,28.6,58"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M46.5401,25.3207c0.4651,1.5491,0.7195,3.2271,0.7195,4.9793c0,1.7891-0.3386,5-0.7492,5.077 c-5.5894-3.077-12.7152-4.7519-21.1523,0.0855C24.921,34.3,24.5824,32.1215,24.5824,30.3c0-1.4757,0.1804-2.8987,0.5152-4.2364"/>
    <path d="M29.9208,28.9392c0,1.1045,0.8965,2,2,2s2-0.8955,2-2c0-1.1035-0.8965-2-2-2 C30.8173,26.9392,29.9208,27.8357,29.9208,28.9392"/>
    <path d="M37.9208,28.9392c0,1.1045,0.8965,2,2,2s2-0.8955,2-2c0-1.1035-0.8965-2-2-2S37.9208,27.8357,37.9208,28.9392"/>
    <path d="M35.921,38.9416c1.1518,0,2.3037-0.2861,3.4472-0.8579c0.4942-0.2471,0.6944-0.8477,0.4473-1.3418 c-0.2466-0.4937-0.8462-0.6943-1.3418-0.4473c-1.7178,0.8594-3.3877,0.8594-5.1055,0c-0.4946-0.247-1.0947-0.0464-1.3417,0.4473 c-0.2471,0.4941-0.0469,1.0947,0.4472,1.3418C33.6173,38.6555,34.7691,38.9416,35.921,38.9416z"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M46.8175,20.3199c-0.0737-0.9671-0.1899-1.8861-0.359-2.7506"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M46.7431,20.3H25.0989c-0.6506,0-1.1779,0.4175-1.1779,0.9325v3.135c0,0.515,0.5273,0.9325,1.1779,0.9325h0.2961h21.3481 c0.6505,0,1.1779-0.4175,1.1779-0.9325v-3.135C47.921,20.7175,47.3936,20.3,46.7431,20.3z"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M25.0245,20.3199C25.5304,13.6761,30.921,9.3,35.921,9.3c6,0,9.0025,1.39,10.8816,2.3793 c10.4928,5.524,8.7806,17.3451,7.9726,22.6407c0.0496-0.0038,0.0952-0.02,0.1458-0.02c0.7418,0,1.3818,0.4086,1.7272,1.0084 c0.6921-0.0009,1.366,0.3491,1.7369,0.9916c0.3708,0.6424,0.3372,1.4011-0.0098,2c0.347,0.5989,0.3806,1.3575,0.0098,2 c-0.3709,0.6424-1.0447,0.9924-1.7368,0.9915C56.3029,41.8914,55.6628,42.3,54.921,42.3s-1.382-0.4086-1.7273-1.0085 c-0.6922,0.0009-1.366-0.3491-1.7368-0.9915c-0.3709-0.6425-0.3372-1.4011,0.0097-2c-0.3469-0.5989-0.3806-1.3576-0.0097-2 c0.0542-0.094,0.127-0.1681,0.1933-0.2494l-1.0313-0.4833"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M16.0537,58.5598C13.9381,56.7262,12.6,54.0194,12.6,51.0001c0-4.503,3.9885-7.646,7.6297-8.6534 c1.3738-0.38,2.8394,0.0319,3.7804,1.1026C26.2083,45.9505,30.0567,51.4447,28.6,58c0,0-9-9-11-9"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M25.0245,20.3199C25.5304,13.6761,30.921,9.3,35.921,9.3c6,0,9.0025,1.39,10.8816,2.3793 c10.4928,5.524,8.7806,17.3451,7.9726,22.6407c0.0496-0.0038,0.0952-0.02,0.1458-0.02c0.7418,0,1.3818,0.4086,1.7272,1.0084 c0.6921-0.0009,1.366,0.3491,1.7369,0.9916c0.3708,0.6424,0.3372,1.4011-0.0098,2c0.347,0.5989,0.3806,1.3575,0.0098,2 c-0.3709,0.6424-1.0447,0.9924-1.7368,0.9915C56.3029,41.8914,55.6628,42.3,54.921,42.3s-1.382-0.4086-1.7273-1.0085 c-0.6922,0.0009-1.366-0.3491-1.7368-0.9915c-0.3709-0.6425-0.3372-1.4011,0.0097-2c-0.3469-0.5989-0.3806-1.3576-0.0097-2 c0.0542-0.094,0.127-0.1681,0.1933-0.2494l-1.0313-0.4833"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M16.92,59.9981c0,0-0.97-6.3,2.49-10.13"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M54.8,59.9981c0,0,1.36-8.85-4.9-11.93c-0.17-0.08-0.34-0.16-0.51-0.24c-0.18-0.07-0.36-0.14-0.55-0.21 c-0.19-0.06-0.38-0.12-0.58-0.18c-0.4-0.11-0.82-0.2-1.26-0.28c-0.68-0.1-1.41-0.16-2.2-0.16c-0.6,0.4-1.18,0.78-1.75,1.12 c-0.2,0.12-0.39,0.24-0.59,0.35c-0.18,0.1-0.36,0.2-0.54,0.3c-0.18,0.11-0.36,0.21-0.54,0.3c-0.37,0.19-0.74,0.36-1.11,0.52 s-0.73,0.3-1.1,0.42c-0.18,0.06-0.36,0.12-0.55,0.17c-0.14,0.04-0.28,0.08-0.42,0.11c-0.2,0.05-0.39,0.09-0.58,0.13 c-0.06,0.01-0.13,0.02-0.19,0.03c-0.32,0.06-0.65,0.1-0.98,0.12c-0.19,0.01-0.39,0.02-0.59,0.02c-0.05,0-0.09,0-0.14,0 c-0.18,0-0.35-0.01-0.53-0.03c-0.12,0-0.24-0.02-0.36-0.03c-0.18-0.02-0.36-0.04-0.54-0.08c-0.09-0.01-0.19-0.03-0.28-0.05 c-0.18-0.03-0.35-0.07-0.53-0.11c-0.03-0.01-0.07-0.02-0.1-0.03c-0.1-0.02-0.2-0.05-0.3-0.08c-0.18-0.05-0.36-0.11-0.53-0.17 c-0.37-0.12-0.73-0.26-1.1-0.42c-1.47-0.63-2.94-1.53-4.53-2.59c-0.12,0-0.24,0-0.35,0.01"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M28.88,53.9881c1.24,0.48,2.59,0.81,4.04,0.98v5.03"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M38.92,59.9981v-4.91c5.51-0.34,9.52-2.79,10.98-7.02c-0.17-0.08-0.34-0.16-0.51-0.24c-0.18-0.07-0.36-0.14-0.55-0.21 c-0.19-0.06-0.38-0.12-0.58-0.18c-0.4-0.11-0.82-0.2-1.26-0.28c-0.68-0.1-1.41-0.16-2.2-0.16c-0.6,0.4-1.18,0.78-1.75,1.12 c-0.2,0.12-0.39,0.24-0.59,0.35c-0.18,0.11-0.36,0.22-0.54,0.3c-0.18,0.11-0.36,0.21-0.54,0.3c-0.37,0.19-0.74,0.36-1.11,0.52 s-0.73,0.3-1.1,0.42c-0.18,0.07-0.36,0.13-0.55,0.17c-0.14,0.04-0.28,0.08-0.42,0.11c-0.2,0.05-0.39,0.09-0.58,0.13 c-0.06,0.01-0.13,0.02-0.19,0.03c-0.32,0.06-0.65,0.1-0.98,0.12c-0.19,0.01-0.39,0.02-0.59,0.02c-0.05,0-0.09,0-0.14,0 c-0.18,0-0.35-0.01-0.53-0.03c-0.12,0-0.24-0.02-0.36-0.03c-0.18-0.02-0.36-0.04-0.54-0.08c-0.09-0.01-0.19-0.03-0.28-0.05 c-0.21-0.04-0.42-0.09-0.63-0.14c-0.1-0.02-0.2-0.05-0.3-0.08c-0.18-0.05-0.36-0.11-0.53-0.17c-0.37-0.12-0.73-0.26-1.1-0.42 c-1.47-0.63-2.94-1.53-4.53-2.59c-0.12,0-0.24,0-0.35,0.01"/>
    <path fill="none" stroke="#212832" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="10" stroke-width="2" d="M12.6,51.0001c0-4.503,3.9885-7.646,7.6297-8.6534c1.3738-0.38,2.8394,0.0319,3.7804,1.1026 C26.2083,45.9505,30.0567,51.4447,28.6,58c0,0-9-9-11-9"/>
  </g></symbol>
</defs></svg>`;
