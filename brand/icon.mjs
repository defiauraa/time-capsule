// Time Capsule brand marks. The ribbon pinches into an hourglass: a gift sealed until its time.
export const INK = "#171717", BLUE = "#2155F5", YEL = "#FFD84D", COR = "#FF705F", CREAM = "#FFF8E8", WHITE = "#FFFFFF";
export function mark({ box = COR, rib = YEL, ink = INK, sand = INK, sw = 3 } = {}) {
  // a capsule-shaped box; the ribbon pinches into an hourglass, with sand already falling
  return `<g stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">
  <rect x="7" y="18" width="50" height="41" rx="13" fill="${box}"/>
  <path d="M7.5 30h49" fill="none"/>
  <path d="M22 18h20l-8.2 20.5L42 59H22l8.2-20.5z" fill="${rib}"/>
  <path d="M32 17.5c-3.5-8.5-14.5-12-17-6.5-2.2 5 7.5 7.6 17 6.5z" fill="${rib}"/>
  <path d="M32 17.5c3.5-8.5 14.5-12 17-6.5 2.2 5-7.5 7.6-17 6.5z" fill="${rib}"/>
  <path d="M27.6 58.5 32 49.5l4.4 9z" fill="${sand}" stroke-width="${sw*0.55}"/>
  <circle cx="32" cy="44.5" r="${sw*0.45}" fill="${sand}" stroke="none"/>
  </g>`;
}
export const iconSvg = (o = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${mark(o)}</svg>`;
export const appIconSvg = (bg = BLUE) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><g transform="translate(6 7) scale(.81)">${mark({ sw: 3.4 })}</g></svg>`;
