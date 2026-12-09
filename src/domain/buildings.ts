/**
 * Bâti 3D : les bâtiments du PICC (Projet informatique de cartographie continue, SPW) montés en volumes — du sol
 * (relief exact du terrain, MNT) jusqu'à leur toit (médiane de la surface, MNS, sur leur emprise). Des volumes
 * simples, toit plat : ils situent un lieu filmé dans son quartier, ils ne le remplacent pas.
 *
 * Le bâti arrive par tuiles de 128 m, celles du niveau le plus fin du viewer : la même grille que le relief
 * exact, dont chaque tuile donne les altitudes de son emprise. Les contours viennent du relais
 * (`/edge/v1/bati/<i>/<j>.json`), qui les demande au PICC et les garde un an.
 */

import { EXACT_OFFSET, EXACT_STEP } from './exactRelief.ts';
import { intersectsCoverage, isValidAddress, MAX_LEVEL, paddedExtent, REQUEST_PX, tileExtent, tileSize, ROOT_X0, ROOT_Y0 } from './tiling.ts';

/** Niveau des tuiles du bâti : le plus fin, 128 m de côté. */
export const BUILDINGS_LEVEL = MAX_LEVEL;
export const BUILDINGS_ROOT = '/edge/v1/bati';
/** Rayon autour du point visé où le bâti est dessiné, en mètres. */
export const BUILDINGS_RADIUS = 250;
/** Au-delà de cet éloignement de la vue, le bâti n'est plus dessiné : il ne serait qu'un grain. */
export const BUILDINGS_MAX_DISTANCE = 3000;
/** Couche des emprises des bâtiments dans le PICC. */
const PICC_BUILDINGS = 'https://geoservices.wallonie.be/arcgis/rest/services/TOPOGRAPHIE/PICC_VDIFF/MapServer/11/query';

export interface BuildingTile { i: number; j: number }

/** Un bâtiment : son contour (Lambert 2008, sans répéter le premier point), son pied et son toit (altitudes). */
export interface Building {
  ring: readonly (readonly [number, number])[];
  base: number;
  top: number;
}

export const buildingTileKey = ({ i, j }: BuildingTile): string => `${i}/${j}`;
export const buildingTileUrl = ({ i, j }: BuildingTile): string => `${BUILDINGS_ROOT}/${i}/${j}.json`;

/** Les tuiles du bâti autour d'un point (Lambert 2008), la plus proche d'abord. */
export function buildingTilesAround(x: number, y: number, radius = BUILDINGS_RADIUS): BuildingTile[] {
  const size = tileSize(BUILDINGS_LEVEL);
  const tiles: (BuildingTile & { d: number })[] = [];
  for (let i = Math.floor((x - radius - ROOT_X0) / size); i <= Math.floor((x + radius - ROOT_X0) / size); i += 1) {
    for (let j = Math.floor((y - radius - ROOT_Y0) / size); j <= Math.floor((y + radius - ROOT_Y0) / size); j += 1) {
      const e = tileExtent(BUILDINGS_LEVEL, i, j);
      const dx = Math.max(e.xmin - x, 0, x - e.xmax), dy = Math.max(e.ymin - y, 0, y - e.ymax);
      const d = Math.hypot(dx, dy);
      if (d <= radius && isValidAddress({ level: BUILDINGS_LEVEL, i, j }) && intersectsCoverage(e)) tiles.push({ i, j, d });
    }
  }
  return tiles.sort((a, b) => a.d - b.d).map(({ i, j }) => ({ i, j }));
}

/* ------------------------------------------------------------------------------------- côté relais --- */

export const BUILDINGS_ROUTE = /^\/bati\/(\d{1,6})\/(\d{1,6})\.json$/;

/** La tuile que désigne un chemin du relais, ou `null` hors de Wallonie. */
export function parseBuildingsPath(path: string): BuildingTile | null {
  const match = BUILDINGS_ROUTE.exec(path);
  if (!match) return null;
  const tile = { i: Number(match[1]), j: Number(match[2]) };
  const address = { level: BUILDINGS_LEVEL, ...tile };
  return isValidAddress(address) && intersectsCoverage(tileExtent(BUILDINGS_LEVEL, tile.i, tile.j)) ? tile : null;
}

/** La demande au PICC : les emprises qui touchent la tuile, en Lambert 2008. */
export function buildingsRequest({ i, j }: BuildingTile): { url: string; body: string } {
  const e = tileExtent(BUILDINGS_LEVEL, i, j);
  const body = new URLSearchParams({
    geometry: `${e.xmin},${e.ymin},${e.xmax},${e.ymax}`, geometryType: 'esriGeometryEnvelope', inSR: '3812', outSR: '3812',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID', returnGeometry: 'true', f: 'json',
  }).toString();
  return { url: PICC_BUILDINGS, body };
}

/**
 * La réponse du PICC réduite aux contours, au centimètre : `[[x, y, x, y, …], …]`. Un bâtiment qui touche
 * plusieurs tuiles n'est gardé que par celle qui porte le premier point de son contour : jamais en double.
 * `null` si la réponse n'est pas celle attendue.
 */
export function compactBuildings(answer: unknown, { i, j }: BuildingTile): number[][] | null {
  const features = (answer as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return null;
  const e = tileExtent(BUILDINGS_LEVEL, i, j);
  const rings: number[][] = [];
  for (const feature of features) {
    const geometry = (feature as { geometry?: { rings?: unknown } } | null)?.geometry;
    if (!Array.isArray(geometry?.rings)) continue;
    // l'anneau extérieur seulement : les cours intérieures ne changent pas la silhouette d'un volume plein
    const ring = geometry.rings[0];
    if (!Array.isArray(ring) || ring.length < 4) continue;
    const [x0, y0] = ring[0] as [number, number];
    if (!(x0 >= e.xmin && x0 < e.xmax && y0 >= e.ymin && y0 < e.ymax)) continue;
    const flat: number[] = [];
    for (const point of ring.slice(0, -1)) {
      const [x, y] = point as [number, number];
      if (!Number.isFinite(x) || !Number.isFinite(y)) { flat.length = 0; break; }
      flat.push(Math.round(x * 100) / 100, Math.round(y * 100) / 100);
    }
    if (flat.length >= 6) rings.push(flat);
  }
  return rings;
}

/* ------------------------------------------------------------------------------------- côté viewer --- */

/** Lit les contours servis par le relais ; tolérante : ce qui n'a pas la forme attendue est ignoré. */
export function parseBuildingRings(payload: unknown): [number, number][][] {
  if (!Array.isArray(payload)) return [];
  return payload
    .filter((flat): flat is number[] => Array.isArray(flat) && flat.length >= 6 && flat.length % 2 === 0 && flat.every(Number.isFinite))
    .map((flat) => Array.from({ length: flat.length / 2 }, (_, k) => [flat[2 * k]!, flat[2 * k + 1]!] as [number, number]));
}

/** Le point (x, y) est-il dans l'anneau ? (règle du rayon) */
function inside(ring: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let hit = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a, a += 1) {
    const [xa, ya] = ring[a]!, [xb, yb] = ring[b]!;
    if ((ya > y) !== (yb > y) && x < xa + ((y - ya) * (xb - xa)) / (yb - ya)) hit = !hit;
  }
  return hit;
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)]!;
};

/**
 * Monte les contours en volumes : le pied au plus bas du terrain (MNT) sous l'emprise — un bâtiment sur une pente
 * ne flotte pas —, le toit à la médiane de la surface (MNS) sur l'emprise. Les altitudes viennent des tuiles exactes
 * (`REQUEST_PX` × `REQUEST_PX` valeurs sur la tuile élargie de sa marge, première ligne au nord, zéro sans donnée).
 * Un bâtiment sans altitude mesurée, ou plus bas que 2 m, est laissé de côté.
 */
export function extrudeBuildings(rings: readonly (readonly (readonly [number, number])[])[], tile: BuildingTile, mnt: Uint16Array, mns: Uint16Array): Building[] {
  const p = paddedExtent({ level: BUILDINGS_LEVEL, ...tile });
  const step = (p.xmax - p.xmin) / REQUEST_PX;
  const altitude = (values: Uint16Array, col: number, row: number): number | null => {
    if (col < 0 || row < 0 || col >= REQUEST_PX || row >= REQUEST_PX) return null;
    const v = values[row * REQUEST_PX + col]!;
    return v === 0 ? null : v * EXACT_STEP + EXACT_OFFSET;
  };
  const buildings: Building[] = [];
  for (const ring of rings) {
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const [x, y] of ring) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    const ground: number[] = [], surface: number[] = [];
    for (let col = Math.floor((xmin - p.xmin) / step); col <= Math.floor((xmax - p.xmin) / step); col += 1) {
      for (let row = Math.floor((p.ymax - ymax) / step); row <= Math.floor((p.ymax - ymin) / step); row += 1) {
        const x = p.xmin + (col + 0.5) * step, y = p.ymax - (row + 0.5) * step;
        if (!inside(ring, x, y)) continue;
        const g = altitude(mnt, col, row), s = altitude(mns, col, row);
        if (g !== null) ground.push(g);
        if (s !== null) surface.push(s);
      }
    }
    const base = ground.length > 0 ? Math.min(...ground) : null;
    const top = median(surface);
    if (base === null || top === null || top - base < 2) continue;
    buildings.push({ ring, base, top });
  }
  return buildings;
}
