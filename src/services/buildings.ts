import { buildingTileUrl, BUILDINGS_LEVEL, extrudeBuildings, parseBuildingRings, type Building, type BuildingTile } from '../domain/buildings.ts';
import { EXACT_COUNT, exactReliefUrl, type ExactReliefIndex } from '../domain/exactRelief.ts';

/**
 * La tuile n'est pas encore prête : le relais prépare son relief exact, ou ses voies vers le PICC sont toutes prises.
 * Il faudra redemander, plus tard.
 */
export class NotReady extends Error {
  constructor() { super('pas encore prêt'); }
}

/** Altitudes exactes d'une tuile du bâti ; `NotReady` tant que le relais les prépare. */
async function exactValues(index: ExactReliefIndex, model: 'MNT' | 'MNS', tile: BuildingTile, signal: AbortSignal): Promise<Uint16Array> {
  const url = exactReliefUrl(index, `RELIEF/WALLONIE_${model}_2021_2022`, BUILDINGS_LEVEL, tile.i, tile.j);
  if (!url) throw new Error('relief exact indisponible');
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (response.status === 202 || response.status >= 500) throw new NotReady();
  if (!response.ok || !(response.headers.get('Content-Type') ?? '').startsWith('application/octet-stream')) throw new Error('relief exact indisponible');
  const values = new Uint16Array(await response.arrayBuffer());
  if (values.length !== EXACT_COUNT) throw new Error('relief exact : taille inattendue');
  return values;
}

/** Les bâtiments d'une tuile, montés en volumes ; `NotReady` tant que le relais n'a pas tout. */
export async function loadBuildingTile(tile: BuildingTile, index: ExactReliefIndex, signal: AbortSignal): Promise<Building[]> {
  const [answer, mnt, mns] = await Promise.all([
    fetch(buildingTileUrl(tile), { signal, credentials: 'omit' }).then((response) => {
      // les voies du relais vers le PICC sont toutes prises : on repassera
      if (response.status === 202 || response.status >= 500) throw new NotReady();
      if (!response.ok || !(response.headers.get('Content-Type') ?? '').includes('json')) throw new Error('bâti indisponible');
      return response.json() as Promise<unknown>;
    }),
    exactValues(index, 'MNT', tile, signal),
    exactValues(index, 'MNS', tile, signal),
  ]);
  return extrudeBuildings(parseBuildingRings(answer), tile, mnt, mns);
}
