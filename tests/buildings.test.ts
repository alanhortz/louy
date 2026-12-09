import { describe, expect, it } from 'vitest';
import { createActor, fromPromise } from 'xstate';
import { BUILDINGS_LEVEL, buildingTilesAround, compactBuildings, extrudeBuildings, parseBuildingRings, type Building, type BuildingTile } from '../src/domain/buildings.ts';
import { EXACT_COUNT, EXACT_OFFSET, EXACT_STEP } from '../src/domain/exactRelief.ts';
import { paddedExtent, REQUEST_PX, tileExtent } from '../src/domain/tiling.ts';
import { buildingsMachine } from '../src/machines/buildings.machine.ts';
import { buildingTileMachine, type BuildingTileParams } from '../src/machines/buildingTile.machine.ts';
import { NotReady } from '../src/services/buildings.ts';

/** Une tuile au milieu de Liège, et un bâtiment carré de 10 m en son centre. */
const tile: BuildingTile = buildingTilesAround(733750, 646565, 1)[0]!;
const e = tileExtent(BUILDINGS_LEVEL, tile.i, tile.j);
const cx = (e.xmin + e.xmax) / 2, cy = (e.ymin + e.ymax) / 2;
const square: [number, number][] = [[cx - 5, cy - 5], [cx + 5, cy - 5], [cx + 5, cy + 5], [cx - 5, cy + 5]];

/** Un relief exact : le sol à 140 m, et 152 m sur le carré (le toit). */
function relief(roof: number): Uint16Array {
  const p = paddedExtent({ level: BUILDINGS_LEVEL, ...tile });
  const step = (p.xmax - p.xmin) / REQUEST_PX;
  const values = new Uint16Array(EXACT_COUNT);
  for (let row = 0; row < REQUEST_PX; row += 1) {
    for (let col = 0; col < REQUEST_PX; col += 1) {
      const x = p.xmin + (col + 0.5) * step, y = p.ymax - (row + 0.5) * step;
      const onRoof = Math.abs(x - cx) < 5 && Math.abs(y - cy) < 5;
      values[row * REQUEST_PX + col] = Math.round(((onRoof ? roof : 140) - EXACT_OFFSET) / EXACT_STEP);
    }
  }
  return values;
}

describe('bâti 3D : contours et volumes', () => {
  it('garde un bâtiment dans la tuile qui porte son premier point, une seule fois', () => {
    const answer = { features: [{ geometry: { rings: [[...square, square[0]]] } }, { geometry: { rings: [[[e.xmax + 50, cy], [e.xmax + 60, cy], [e.xmax + 60, cy + 5], [e.xmax + 50, cy]]] } }] };
    const rings = parseBuildingRings(compactBuildings(answer, tile));
    expect(rings).toHaveLength(1);
    expect(rings[0]).toHaveLength(4);
  });

  it('monte le bâtiment du sol (MNT) au toit (médiane du MNS)', () => {
    const [building] = extrudeBuildings([square], tile, relief(140), relief(152));
    expect(building!.base).toBeCloseTo(140, 1);
    expect(building!.top).toBeCloseTo(152, 1);
  });

  it('laisse de côté ce qui n’a pas 2 m de haut', () => {
    expect(extrudeBuildings([square], tile, relief(140), relief(141))).toEqual([]);
  });
});

/** Le calque, avec des annonces notées au lieu d'être envoyées à l'application. */
const layer = (visible: boolean, log: string[] = []) => createActor(buildingsMachine.provide({
  actions: { publish: () => { log.push('allumé'); }, withdraw: () => { log.push('éteint'); } },
}), { input: { visible } }).start();

describe('calque du bâti', () => {
  it('s’allume et s’éteint, en l’annonçant', () => {
    const log: string[] = [];
    const actor = layer(false, log);
    expect(actor.getSnapshot().value).toBe('hidden');
    actor.send({ type: 'buildings.toggled' });
    expect(actor.getSnapshot().value).toBe('shown');
    actor.send({ type: 'buildings.toggled' });
    expect(actor.getSnapshot().value).toBe('hidden');
    expect(log).toEqual(['allumé', 'éteint']);
  });

  it('s’ouvre allumé quand le lien le demande', () => {
    expect(layer(true).getSnapshot().value).toBe('shown');
  });
});

/** Une tuile, avec des effets qui notent ce qu'ils font ; `load` : ce que rend le chargement. */
function tileActor(load: () => Promise<Building[]>) {
  const log: string[] = [];
  const actor = createActor(buildingTileMachine.provide({
    actors: { load: fromPromise<Building[], BuildingTile>(load) },
    actions: {
      draw: (_, p: BuildingTileParams) => { log.push(`dessine ${p.buildings.length}`); },
      erase: (_, p: BuildingTileParams) => { log.push(`efface ${p.buildings.length}`); },
    },
    delays: { RETRY_MS: 10 },
  }), { input: { tile } }).start();
  actor.subscribe((snapshot) => { if (snapshot.matches('queued')) actor.send({ type: 'tile.granted' }); });
  actor.send({ type: 'tile.granted' });
  return { actor, log };
}
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const one: Building = { ring: square, base: 140, top: 152 };

describe('tuile du bâti', () => {
  it('attend en file tant que le calque ne lui accorde pas de charger', async () => {
    let calls = 0;
    const actor = createActor(buildingTileMachine.provide({
      actors: { load: fromPromise<Building[], BuildingTile>(async () => { calls += 1; return [one]; }) },
    }), { input: { tile } }).start();
    await settle();
    expect(actor.getSnapshot().value).toBe('queued');
    expect(calls).toBe(0);
  });

  it('se dessine une fois chargée, s’efface en quittant le champ', async () => {
    const { actor, log } = tileActor(async () => [one]);
    await settle();
    expect(actor.getSnapshot().value).toBe('drawn');
    actor.send({ type: 'tile.left' });
    expect(log).toEqual(['dessine 1', 'efface 1']);
    expect(actor.getSnapshot().status).toBe('done');
  });

  it('attend le relief exact en préparation, puis redemande', async () => {
    let calls = 0;
    const { actor } = tileActor(async () => { calls += 1; if (calls === 1) throw new NotReady(); return [one]; });
    await settle();
    expect(actor.getSnapshot().value).toBe('waiting');
    await settle(30);
    expect(actor.getSnapshot().value).toBe('drawn');
  });

  it('reste vide quand le bâti n’est pas disponible', async () => {
    const { actor, log } = tileActor(async () => { throw new Error('bâti indisponible'); });
    await settle();
    expect(actor.getSnapshot().value).toBe('failed');
    expect(log).toEqual([]);
  });
});
