import type { Mark, Place, Point } from './geography';
import { Layout, OUTSIDE, toPixels } from './ground';
import { INK, STONE } from './symbols';

// Buildings and other marks of places, drawn around their point

const LINE = `stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"`;
const ROOFS = ['#b9583f', '#c4694b', '#a84c37'];
const BLUE = '#5c7f9a';

const shadow = (rx: number, y: number) => `<ellipse cx="4" cy="${y}" rx="${rx}" ry="${(rx * 0.22).toFixed(1)}" fill="#3d3a2a" opacity=".25"/>`;

const house = (x: number, y: number, s: number, roof: number) =>
  `<path d="M${x - s} ${y}v${-s * 0.9}h${2 * s}v${s * 0.9}z" fill="#f1e8d3" ${LINE}/><path d="M${x - s * 1.2} ${y - s * 0.9}l${s * 0.5} ${-s * 0.9}h${s * 1.4}l${s * 0.5} ${s * 0.9}z" fill="${ROOFS[roof]}" ${LINE}/>`;

// With a blue spire, or battlements
const tower = (x: number, y: number, w: number, h: number, spire = false) =>
  `<path d="M${x - w} ${y}v${-h}h${2 * w}v${h}z" fill="${STONE}" ${LINE}/><path d="M${x} ${y}v${-h}h${w}v${h}z" fill="${INK}" opacity=".14"/>` +
  (spire
    ? `<path d="M${x - w * 1.4} ${y - h}L${x} ${y - h - w * 2.6}L${x + w * 1.4} ${y - h}z" fill="${BLUE}" ${LINE}/>`
    : `<path d="M${x - w * 1.25} ${y - h}v-4h${w * 0.6}v1.8h${w * 0.65}v-1.8h${w * 0.6}v1.8h${w * 0.65}v4z" fill="${STONE}" ${LINE}/>`);

const door = (x: number, y: number, r: number, high: number) => `<path d="M${x - r} ${y}v${-high}a${r} ${r} 0 0 1 ${2 * r} 0v${high}z" fill="${INK}"/>`;

export const MARK_DRAWINGS: Record<Mark, string> = {
  city:
    shadow(36, 14) + tower(-24, 0, 4, 15) + tower(24, 0, 4, 15) + house(-13, -7, 6, 0) + house(12, -8, 6, 1) + tower(0, -5, 4.5, 21, true) +
    house(-17, 1, 6, 2) + house(17, 1, 6, 0) + house(-5, 2, 6, 1) + house(6, 3, 6, 2) +
    `<path d="M-31 13v-13q31 9 62 0v13q-31 7-62 0z" fill="${STONE}" ${LINE}/>${door(0, 16.5, 5, 6)}<path d="M-24 6v3M-15 8v3M15 8v3M24 6v3" ${LINE}/>` +
    tower(-31, 14, 5, 18, true) + tower(31, 14, 5, 18, true),
  // With no wall
  town:
    shadow(33, 13) + house(-13, -9, 6, 0) + house(12, -9, 6, 1) + tower(0, -5, 4, 18, true) + house(-23, -1, 6, 2) + house(23, -1, 6, 0) + house(-9, 2, 6, 1) + house(9, 3, 6, 2) +
    house(-18, 10, 6, 0) + house(18, 11, 6, 1) + house(0, 13, 6.5, 0),
  village: shadow(24, 11) + house(-9, -3, 5.5, 1) + tower(5, -1, 3, 11, true) + house(-15, 6, 6, 0) + house(15, 4, 6, 2) + house(0, 10, 6.5, 1),
  inn: shadow(17, 10) + house(0, 10, 9, 2) + `<path d="M15 10v-18h8" fill="none" ${LINE}/><path d="M18.5 -8v6h6v-6z" fill="#e0b95a" ${LINE}/>`,
  tower: shadow(13, 10) + tower(0, 10, 6, 24, true),
  castle:
    shadow(26, 12) + tower(-9, 2, 4, 22) + tower(9, 2, 4, 22) + tower(0, 4, 6.5, 30, true) +
    `<path d="M-18 12v-12h36v12z" fill="${STONE}" ${LINE}/>${door(0, 12, 4.5, 5)}` + tower(-19, 12, 5, 17) + tower(19, 12, 5, 17),
  ruin:
    shadow(21, 10) + `<path d="M-16 10v-23l4 3 3-4v13l5 3v8zM4 10v-12l4-2 2-9 5 2v21z" fill="${STONE}" ${LINE}/><path d="M-12 -2h3M-13 4h4M8 2h4M7 6h3" ${LINE} opacity=".6"/>` +
    `<path d="M-4 10l3-5 5 5zM18 10l3-4 4 4z" fill="#b8ad99" ${LINE}/>`,
  temple:
    shadow(20, 10) + `<path d="M-17 10h34v-4h-34zM-12 6v-14h4v14zM-2 6v-14h4v14zM8 6v-14h4v14z" fill="#f1e8d3" ${LINE}/><path d="M-17 -8h34l-17 -11z" fill="${BLUE}" ${LINE}/>`,
  cave: shadow(23, 11) + `<path d="M-20 11c1-14 8-23 19-25 12 1 20 11 21 25z" fill="#b5aa9c" ${LINE}/><path d="M4-13c8 4 13 13 16 24h-9c0-9-2-18-7-24z" fill="${INK}" opacity=".16"/>${door(0, 11, 8, 4)}`,
  camp:
    shadow(19, 9) + `<path d="M-17 9l10-19 10 19zM2 10l8-15 8 15z" fill="#e6d3a8" ${LINE}/><path d="M-10 9l3-9 3 9zM8 10l2-7 2 7z" fill="${INK}"/>`,
  wreck:
    `<g transform="rotate(-13)" ${LINE}><path d="M-27 2h50l8-9c0 15-9 21-18 21h-27c-8 0-12-5-13-12z" fill="#8a6b4d"/>` +
    '<path d="M-7 2l3-33M11 2l-1-22" fill="none"/><path d="M-4-28c10 3 13 10 9 18l-11-1z" fill="#f3eee2"/></g>',
  none: '',
};

// Half its width, and how far below its point it stands
export const MARK_SIZES: Record<Mark, [number, number]> = {
  city: [40, 16], town: [33, 14], village: [24, 11], inn: [20, 11], tower: [12, 11], castle: [26, 13], ruin: [22, 11], temple: [20, 11], cave: [22, 12], camp: [19, 11], wreck: [0, 0], none: [0, 0],
};

export const MARK_SCALE = 1.15;

// A mark on the shore moves until it stands on land, no farther than 30
export function ashore({ top, isWater }: Layout, { mark, x, y }: Place): Point {
  const at = toPixels([x, y]);
  if (mark === 'wreck' || mark === 'none' || isWater(top(at))) return at;
  const [w, below] = MARK_SIZES[mark].map(v => v * MARK_SCALE);
  const dry = ([px, py]: Point) => [[-w, 0], [w, 0], [-w, below], [0, below], [w, below], [-w / 2, -8], [w / 2, -8]].every(([a, b]) => !isWater(top([px + a, py + b])));
  for (let reach = 0; reach <= 30; reach += 6) {
    for (let k = 0; k < (reach ? 16 : 1); k++) {
      const q: Point = [at[0] + Math.cos((k * Math.PI) / 8) * reach, at[1] + Math.sin((k * Math.PI) / 8) * reach];
      if (dry(q) && (!reach || top(q) !== OUTSIDE)) return q;
    }
  }
  return at;
}
