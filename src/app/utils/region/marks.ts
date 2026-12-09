import type { Mark } from './geography';

// Buildings and other marks of places, drawn around their point

const INK = 'stroke="#5d5348" stroke-width="1.4" stroke-linejoin="round"';

const house = (x: number, y: number, s: number, roof: string) =>
  `<path d="M${x - s} ${y}v${-s}h${2 * s}v${s}z" fill="#f6efe0" ${INK}/>` +
  `<path d="M${x - s * 1.25} ${y - s}l${s * 0.5} ${-s * 0.85}h${s * 1.5}l${s * 0.5} ${s * 0.85}z" fill="${roof}" ${INK}/>`;

const tower = (x: number, y: number, w: number, h: number) =>
  `<path d="M${x - w} ${y}v${-h}h${w * 0.5}v${w * 0.4}h${w * 0.3}v${-w * 0.4}h${w * 0.4}v${w * 0.4}h${w * 0.3}v${-w * 0.4}h${w * 0.5}v${h}z" fill="#eee7d8" ${INK}/>`;

const wall = (x: number, y: number, w: number, h: number) =>
  `<path d="M${x - w} ${y}v${-h}h${2 * w}v${h}z" fill="#e4dccb" ${INK}/><path d="M${x - 5} ${y}v-6a5 5 0 0 1 10 0v6z" fill="#5d5348"/>`;

const RED = ['#a85a43', '#b5654a', '#c0705a'];

export const MARK_DRAWINGS: Record<Mark, string> = {
  city: tower(-27, 8, 6, 24) + tower(27, 8, 6, 24) + house(-10, -3, 8, RED[0]) + house(11, -4, 8, RED[1]) + tower(0, -1, 5, 30) + wall(0, 13, 27, 14),
  village: house(-12, 3, 7, RED[1]) + house(11, 1, 6, RED[0]) + house(0, 12, 8, RED[2]),
  inn: house(0, 9, 10, '#8f6a3f') + `<path d="M15 9v-19m0 2h9" fill="none" ${INK}/><path d="M18 -8h7v6h-7z" fill="#e0b95a" ${INK}/>`,
  tower: tower(0, 10, 7, 32),
  castle: tower(-16, 9, 6, 26) + tower(16, 9, 6, 26) + tower(0, 4, 8, 34) + wall(0, 12, 16, 13),
  ruin:
    `<path d="M-16 10v-23l4 3 3-4v13l5 3v8zM4 10v-12l4-2 2-9 5 2v21z" fill="#ddd6c6" ${INK}/><path d="M-4 10l3-5 5 5zM18 10l3-4 4 4z" fill="#cfc7b5" ${INK}/>`,
  temple: `<path d="M-17 10h34v-4h-34zM-12 6v-14h4v14zM-2 6v-14h4v14zM8 6v-14h4v14zM-17 -8h34l-17 -11z" fill="#f3eee2" ${INK}/>`,
  cave: `<path d="M-20 11c1-14 8-23 19-25 12 1 20 11 21 25z" fill="#b5ae9c" ${INK}/><path d="M-8 11c0-9 3-14 8-14s8 5 8 14z" fill="#3f3832"/>`,
  camp: `<path d="M-17 9l10-19 10 19zM2 10l8-15 8 15z" fill="#e6d3a8" ${INK}/><path d="M-10 9l3-9 3 9zM8 10l2-7 2 7z" fill="#5d5348"/>`,
  wreck:
    `<g transform="rotate(-13)" ${INK}><path d="M-27 2h50l8-9c0 15-9 21-18 21h-27c-8 0-12-5-13-12z" fill="#8a6b4d"/>` +
    `<path d="M-7 2l3-33M11 2l-1-22" fill="none" stroke-width="2.4"/><path d="M-4-28c10 3 13 10 9 18l-11-1z" fill="#f3eee2"/></g>`,
  none: '',
};
