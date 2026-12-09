/**
 * Soustraction d'une vue aérienne sous un objet au sol.
 *
 * Un lieu filmé à pied (un mur, une pièce) est photoréaliste de près ; la vue de drone du même site, prise de
 * haut, ne l'est pas au sol. Quand les deux sont affichés, les splats du drone qui tombent dans le volume de
 * l'objet au sol viennent brouiller celui-ci : on les retire, le temps que l'objet est là.
 *
 * Le volume de l'objet est son emprise, case par case : dans chaque case du plan où ses splats opaques sont
 * assez nombreux, de son plus bas à son plus haut — un toit du drone qui le surplombe reste donc visible.
 */

import type { Scan } from './scans.ts';

/** Côté d'une case de l'emprise, en mètres. */
export const CELL = 0.5;
/** Splats opaques qu'il faut dans une case pour qu'elle compte : quelques égarés ne creusent pas le drone. */
const MIN_SPLATS = 4;
/** Opacité en dessous de laquelle un splat est du brouillard de reconstruction, pas de la matière. */
export const OPAQUE = 0.3;
/** Marge, en hauteur, au-dessus et au-dessous de l'objet. */
const VERTICAL_MARGIN = 0.5;
/** Élargissement de l'emprise, en cases, pour ne pas laisser un liseré du drone autour de l'objet. */
const GROW = 1;

/** Un objet au sol : un lieu filmé à pied, que l'on visite le long de son trajet. */
export function isGroundObject(scan: Scan): boolean {
  return Boolean(scan.route);
}

/** Une vue aérienne : un lieu filmé d'en haut, que les objets au sol viennent remplacer. */
export function isAerialView(scan: Scan): boolean {
  return Boolean(scan.splats) && !scan.route && !scan.trace && !scan.orthophoto && !scan.cloud;
}

/** Volume d'un objet au sol, dans le repère du viewer (x est, y altitude, z sud). */
export interface Footprint {
  /** Case → [bas, haut] de l'objet dans cette case, marges comprises. */
  readonly cells: ReadonlyMap<string, readonly [number, number]>;
}

const key = (i: number, k: number): string => `${i},${k}`;

/** L'emprise d'un objet, tirée des centres de ses splats opaques (x, y, z à la suite). */
export function footprint(points: Float32Array): Footprint {
  const counts = new Map<string, { n: number; low: number; high: number }>();
  for (let p = 0; p + 2 < points.length; p += 3) {
    const k = key(Math.floor(points[p]! / CELL), Math.floor(points[p + 2]! / CELL));
    const y = points[p + 1]!;
    const cell = counts.get(k);
    if (cell) { cell.n += 1; cell.low = Math.min(cell.low, y); cell.high = Math.max(cell.high, y); }
    else counts.set(k, { n: 1, low: y, high: y });
  }
  const cells = new Map<string, [number, number]>();
  for (const [k, cell] of counts) {
    if (cell.n < MIN_SPLATS) continue;
    const [i, j] = k.split(',').map(Number) as [number, number];
    for (let di = -GROW; di <= GROW; di += 1) {
      for (let dj = -GROW; dj <= GROW; dj += 1) {
        const near = key(i + di, j + dj);
        const range = cells.get(near);
        const low = cell.low - VERTICAL_MARGIN; const high = cell.high + VERTICAL_MARGIN;
        cells.set(near, range ? [Math.min(range[0], low), Math.max(range[1], high)] : [low, high]);
      }
    }
  }
  return { cells };
}

/** Portée la plus grande prise en compte pour un splat étendu, en mètres : au-delà, c'est du brouillard. */
const MAX_REACH = 2;

/**
 * Le splat (centre dans le repère du viewer, `reach` : sa portée en mètres) touche-t-il le volume de l'objet ?
 * Un splat de la vue aérienne vu de haut est souvent large : son centre peut tomber à côté de l'objet alors que
 * sa tache le recouvre.
 */
export function covers(volume: Footprint, x: number, y: number, z: number, reach = 0): boolean {
  const r = Math.min(Math.max(reach, 0), MAX_REACH);
  const i0 = Math.floor((x - r) / CELL); const i1 = Math.floor((x + r) / CELL);
  const k0 = Math.floor((z - r) / CELL); const k1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i += 1) {
    for (let k = k0; k <= k1; k += 1) {
      const range = volume.cells.get(key(i, k));
      if (range !== undefined && y + r >= range[0] && y - r <= range[1]) return true;
    }
  }
  return false;
}

/** Part du trajet filmé qu'un toit de la vue aérienne doit couvrir pour que l'objet soit à l'intérieur. */
const ROOFED_SHARE = 0.5;
/** Un toit : de la matière de la vue aérienne entre 1 et 15 m au-dessus de la caméra, à moins d'un mètre. */
const ROOF_LOW = 1;
const ROOF_HIGH = 15;
const ROOF_CELL = 1;
/** Le dedans d'un bâtiment, autour du trajet filmé : 2 m de part et d'autre, 2 m au-dessus et au-dessous. */
const INTERIOR_REACH = 2;

/**
 * Le trajet filmé (positions de la caméra, x, y, z à la suite, repère du viewer) passe-t-il dans un bâtiment ? Oui
 * si la vue aérienne a un toit au-dessus de la plus grande part de ses positions. On juge sur le trajet, pas sur
 * l'objet : une pièce reconstruite montre aussi la cour, vue par ses fenêtres, que le toit ne couvre pas.
 * `aerial` : centres des splats opaques de la vue aérienne, dans le même repère.
 */
export function isSheltered(path: Float32Array, aerial: Float32Array): boolean {
  const camera = new Map<string, number>();
  for (let p = 0; p + 2 < path.length; p += 3) {
    const k = key(Math.floor(path[p]! / ROOF_CELL), Math.floor(path[p + 2]! / ROOF_CELL));
    camera.set(k, Math.min(camera.get(k) ?? Infinity, path[p + 1]!));
  }
  if (camera.size === 0) return false;
  const roofed = new Set<string>();
  for (let p = 0; p + 2 < aerial.length; p += 3) {
    const k = key(Math.floor(aerial[p]! / ROOF_CELL), Math.floor(aerial[p + 2]! / ROOF_CELL));
    const y = camera.get(k);
    if (y !== undefined && aerial[p + 1]! > y + ROOF_LOW && aerial[p + 1]! < y + ROOF_HIGH) roofed.add(k);
  }
  return roofed.size / camera.size >= ROOFED_SHARE;
}

/**
 * Le dedans du bâtiment, là où la caméra est « entrée » : les cases du volume de l'objet que le toit de la vue
 * aérienne couvre, du bas de l'objet jusqu'au toit — la pièce entière, et pas la cour vue par ses fenêtres —, plus
 * les abords du trajet filmé, qui en font toujours partie.
 */
export function interior(path: Float32Array, volume: Footprint, aerial: Float32Array): Footprint {
  let floor = Infinity;
  for (let p = 1; p < path.length; p += 3) floor = Math.min(floor, path[p]!);
  // le plus haut de la vue aérienne dans chaque case de l'objet : son toit, s'il dépasse la caméra
  const tops = new Map<string, number>();
  for (let p = 0; p + 2 < aerial.length; p += 3) {
    const k = key(Math.floor(aerial[p]! / CELL), Math.floor(aerial[p + 2]! / CELL));
    if (volume.cells.has(k)) tops.set(k, Math.max(tops.get(k) ?? -Infinity, aerial[p + 1]!));
  }
  const cells = new Map<string, [number, number]>();
  for (const [k, range] of volume.cells) {
    const top = tops.get(k);
    if (top !== undefined && top > floor + ROOF_LOW) cells.set(k, [range[0], top]);
  }
  const grow = Math.ceil(INTERIOR_REACH / CELL);
  for (let p = 0; p + 2 < path.length; p += 3) {
    const i = Math.floor(path[p]! / CELL), k = Math.floor(path[p + 2]! / CELL);
    const low = path[p + 1]! - INTERIOR_REACH, high = path[p + 1]! + INTERIOR_REACH;
    for (let di = -grow; di <= grow; di += 1) {
      for (let dk = -grow; dk <= grow; dk += 1) {
        const near = key(i + di, k + dk);
        const range = cells.get(near);
        cells.set(near, range ? [Math.min(range[0], low), Math.max(range[1], high)] : [low, high]);
      }
    }
  }
  return { cells };
}

/** Le bloc qui délimite un objet : une boîte posée d'aplomb, tournée selon l'objet. */
export interface OutlineBox {
  /** Centre, dans le repère du viewer. */
  x: number;
  y: number;
  z: number;
  /** Longueur (le long du grand axe), hauteur, largeur, en mètres. */
  length: number;
  height: number;
  width: number;
  /** Rotation autour de la verticale, en radians (repère du viewer). */
  angle: number;
}

/**
 * Le bloc qui délimite le dedans d'un objet (voir `interior`) : ses cases, tournées selon leur grand axe, et de son
 * plus bas à son plus haut. `null` sans case.
 */
export function outlineBox(volume: Footprint): OutlineBox | null {
  const xs: number[] = [], zs: number[] = [];
  let low = Infinity, high = -Infinity;
  for (const [k, range] of volume.cells) {
    const [i, j] = k.split(',').map(Number) as [number, number];
    xs.push((i + 0.5) * CELL); zs.push((j + 0.5) * CELL);
    low = Math.min(low, range[0]); high = Math.max(high, range[1]);
  }
  if (xs.length === 0) return null;
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, mz = zs.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, szz = 0, sxz = 0;
  for (let p = 0; p < n; p += 1) { const dx = xs[p]! - mx, dz = zs[p]! - mz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  // le grand axe des cases : celui de la plus grande variance
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const c = Math.cos(angle), s = Math.sin(angle);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let p = 0; p < n; p += 1) {
    const dx = xs[p]! - mx, dz = zs[p]! - mz;
    const u = dx * c + dz * s, v = -dx * s + dz * c;
    u0 = Math.min(u0, u - CELL / 2); u1 = Math.max(u1, u + CELL / 2);
    v0 = Math.min(v0, v - CELL / 2); v1 = Math.max(v1, v + CELL / 2);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return {
    x: mx + um * c - vm * s, y: (low + high) / 2, z: mz + um * s + vm * c,
    length: u1 - u0, height: high - low, width: v1 - v0, angle,
  };
}
