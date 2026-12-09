import { describe, expect, it } from 'vitest';
import { createActor, fromPromise } from 'xstate';
import { covers, footprint, interior, isAerialView, isGroundObject, isSheltered, outlineBox, type Footprint } from '../src/domain/subtraction.ts';
import type { Scan } from '../src/domain/scans.ts';
import { carveMachine, subtractionMachine, type CarveParams } from '../src/machines/subtraction.machine.ts';

/** Un mur de 4 m de long et 3 m de haut, posé à 100 m d'altitude, plus un splat égaré loin de lui. */
function wall(): Float32Array {
  const points: number[] = [];
  for (let x = 0; x < 4; x += 0.1) for (let y = 100; y <= 103; y += 0.1) points.push(x, y, 0.2);
  points.push(20, 100, 20);
  return new Float32Array(points);
}

describe('volume d’un objet au sol', () => {
  const volume = footprint(wall());

  it('couvre l’objet, de son pied à son sommet, et un peu autour', () => {
    expect(covers(volume, 2, 101, 0.2)).toBe(true);
    expect(covers(volume, 2, 99.6, 0.2)).toBe(true);
    expect(covers(volume, 4.3, 101, 0.2)).toBe(true);
  });

  it('laisse ce qui le surplombe, ce qui est loin, et le splat égaré', () => {
    expect(covers(volume, 2, 110, 0.2)).toBe(false);
    expect(covers(volume, 2, 101, 5)).toBe(false);
    expect(covers(volume, 20, 100, 20)).toBe(false);
  });

  it('compte un splat large dont la tache déborde sur l’objet', () => {
    expect(covers(volume, 2, 101, 2)).toBe(false);
    expect(covers(volume, 2, 101, 2, 1.5)).toBe(true);
  });
});

/** Le trajet filmé : la caméra longe le mur, à 1,5 m du sol. */
const path = new Float32Array([0.5, 101.5, 1.5, 2, 101.5, 1.5, 3.5, 101.5, 1.5]);

describe('objet dans un bâtiment', () => {
  it('sous un toit de la vue aérienne, le trajet est dedans ; sous le ciel, dehors', () => {
    const roof: number[] = [];
    for (let x = -1; x < 5; x += 0.25) for (let z = 0; z < 3; z += 0.25) roof.push(x, 105, z);
    expect(isSheltered(path, new Float32Array(roof))).toBe(true);
    expect(isSheltered(path, new Float32Array([2, 130, 1.5]))).toBe(false);
    expect(isSheltered(path, new Float32Array([2, 100, 1.5]))).toBe(false);
  });

  it('le dedans couvre la pièce sous le toit et les abords du trajet, pas la cour ni le dessus du toit', () => {
    // la pièce : le mur, et une cour vue par la fenêtre, de 6 à 10 m plus loin, sans toit
    const room: number[] = [...wall()];
    for (let x = 0; x < 4; x += 0.1) for (let z = 6; z < 10; z += 0.1) room.push(x, 100, z);
    const roof: number[] = [];
    for (let x = -1; x < 5; x += 0.25) for (let z = -1; z < 4; z += 0.25) roof.push(x, 105, z);
    const inner = interior(path, footprint(new Float32Array(room)), new Float32Array(roof));
    expect(covers(inner, 0.2, 102, 0.2)).toBe(true);
    expect(covers(inner, 2, 101.5, 2.5)).toBe(true);
    expect(covers(inner, 2, 101, 8)).toBe(false);
    expect(covers(inner, 0.2, 110, 0.2)).toBe(false);
  });
});

describe('bloc qui délimite un objet', () => {
  it('enveloppe le mur, d’aplomb, de son pied à son sommet', () => {
    const box = outlineBox(footprint(wall()))!;
    expect(box.length).toBeGreaterThan(4);
    expect(box.width).toBeLessThan(2.5);
    expect(box.height).toBeCloseTo(4, 0);
    expect(box.x).toBeCloseTo(2, 0);
  });
});

describe('objets au sol et vues aériennes', () => {
  const base: Scan = { id: 'a', name: 'a', x: 0, y: 0, splats: '/a.spz', credit: { author: 'a', title: 'a', url: 'https://example.org', licence: 'a' } };

  it('un lieu filmé à pied est un objet au sol ; un vol de drone est une vue aérienne', () => {
    expect(isGroundObject({ ...base, route: '/a-trajet.json' })).toBe(true);
    expect(isAerialView({ ...base, route: '/a-trajet.json' })).toBe(false);
    expect(isAerialView(base)).toBe(true);
    expect(isAerialView({ ...base, trace: true })).toBe(false);
    expect(isAerialView({ ...base, orthophoto: true })).toBe(false);
  });
});

/** La machine, avec des effets qui notent ce qu'ils font ; `inner` : la réponse des vues (le dedans d'un bâtiment). */
function start(inner: Footprint | null = null) {
  const log: string[] = [];
  const actor = createActor(subtractionMachine.provide({
    actors: {
      carve: carveMachine.provide({
        actors: { judge: fromPromise<Footprint | null, CarveParams>(async () => inner) },
        actions: {
          subtract: (_, p: CarveParams) => { log.push(`creuse ${p.object} dans ${p.views.join('+')}`); },
          restore: (_, p: CarveParams) => { log.push(`rallume ${p.object}`); },
          hideObject: (_, p: CarveParams) => { log.push(`efface ${p.object}`); },
          showObject: (_, p: CarveParams) => { log.push(`montre ${p.object}`); },
          showOutline: (_, p: CarveParams) => { log.push(`délimite ${p.object}`); },
          hideOutline: (_, p: CarveParams) => { log.push(`efface la délimitation de ${p.object}`); },
        },
      }),
    },
  })).start();
  return { actor, log };
}

/** Laisse les vues répondre (le jugement est asynchrone). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const volume = footprint(wall());
const loaded = (object: string) => ({ type: 'object.loaded' as const, object, volume });

describe('objet dehors : les vues aériennes sont creusées', () => {
  it('ne creuse qu’une fois l’objet reçu et une vue à l’écran', async () => {
    const { actor, log } = start();
    actor.send({ type: 'object.wanted', object: 'mur' });
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    expect(log).toEqual([]);
    actor.send(loaded('mur'));
    await settle();
    expect(log).toEqual(['creuse mur dans drone']);
  });

  it('rallume la vue quand l’objet s’en va', async () => {
    const { actor, log } = start();
    actor.send({ type: 'object.wanted', object: 'mur' });
    actor.send(loaded('mur'));
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    actor.send({ type: 'object.dropped', object: 'mur' });
    expect(log).toEqual(['creuse mur dans drone', 'rallume mur']);
  });

  it('rallume quand la vue s’en va, recreuse quand elle revient ou change de fichier', async () => {
    const { actor, log } = start();
    actor.send({ type: 'object.wanted', object: 'mur' });
    actor.send(loaded('mur'));
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    actor.send({ type: 'view.hidden', view: 'drone' });
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    expect(log).toEqual(['creuse mur dans drone', 'rallume mur', 'creuse mur dans drone', 'rallume mur', 'creuse mur dans drone']);
  });

  it('traite chaque objet à part : l’un s’en va, l’autre continue de creuser', async () => {
    const { actor, log } = start();
    for (const object of ['mur', 'portail']) {
      actor.send({ type: 'object.wanted', object });
      actor.send(loaded(object));
    }
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    actor.send({ type: 'object.dropped', object: 'mur' });
    expect(log).toEqual(['creuse mur dans drone', 'creuse portail dans drone', 'rallume mur']);
  });

  it('un objet seul, sans vue aérienne, ne fait rien', async () => {
    const { actor, log } = start();
    actor.send({ type: 'object.wanted', object: 'mur' });
    actor.send(loaded('mur'));
    await settle();
    actor.send({ type: 'object.dropped', object: 'mur' });
    expect(log).toEqual([]);
  });
});

describe('objet dans un bâtiment : le bâtiment l’emporte vu du dehors, tout se superpose dedans', () => {
  const outside = { x: 2, y: 101, z: 30 };
  const within = { x: 2, y: 101.5, z: 1.5 };

  it('vu du dehors, l’objet s’efface ; la caméra entrée, il revient et remplace le drone', async () => {
    const { actor, log } = start(interior(path, footprint(wall()), new Float32Array()));
    actor.send({ type: 'camera.moved', camera: outside });
    actor.send({ type: 'object.wanted', object: 'visage' });
    actor.send(loaded('visage'));
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    expect(log).toEqual(['efface visage', 'délimite visage']);
    actor.send({ type: 'camera.moved', camera: within });
    expect(log).toEqual(['efface visage', 'délimite visage', 'efface la délimitation de visage', 'montre visage', 'creuse visage dans drone']);
    actor.send({ type: 'camera.moved', camera: { ...within, x: 2.2 } });
    actor.send({ type: 'camera.moved', camera: outside });
    expect(log.slice(5)).toEqual(['rallume visage', 'efface visage', 'délimite visage']);
  });

  it('caméra déjà dedans à l’arrivée de la vue : l’objet remplace le drone tout de suite', async () => {
    const { actor, log } = start(interior(path, footprint(wall()), new Float32Array()));
    actor.send({ type: 'camera.moved', camera: within });
    actor.send({ type: 'object.wanted', object: 'visage' });
    actor.send(loaded('visage'));
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    expect(log).toEqual(['creuse visage dans drone']);
  });

  it('la vue s’en va : l’objet revient', async () => {
    const { actor, log } = start(interior(path, footprint(wall()), new Float32Array()));
    actor.send({ type: 'camera.moved', camera: outside });
    actor.send({ type: 'object.wanted', object: 'visage' });
    actor.send(loaded('visage'));
    actor.send({ type: 'view.shown', view: 'drone' });
    await settle();
    actor.send({ type: 'view.hidden', view: 'drone' });
    expect(log).toEqual(['efface visage', 'délimite visage', 'efface la délimitation de visage', 'montre visage']);
  });
});

describe('indicateurs de chargement', () => {
  it('l’objet n’est prêt qu’une fois raccordé au drone : après la soustraction, pas avant', async () => {
    const log: string[] = [];
    const actor = createActor(subtractionMachine.provide({
      actors: {
        carve: carveMachine.provide({
          actors: { judge: fromPromise<Footprint | null, CarveParams>(async () => null) },
          actions: {
            subtract: (_, p: CarveParams) => { log.push(`creuse ${p.object}`); },
            settled: (_, p: CarveParams) => { log.push(`prêt ${p.object}`); },
          },
        }),
      },
    })).start();
    actor.send({ type: 'view.shown', view: 'drone' });
    actor.send({ type: 'object.wanted', object: 'mur' });
    expect(log).toEqual([]);
    actor.send(loaded('mur'));
    expect(log).toEqual([]);
    await settle();
    expect(log).toEqual(['creuse mur', 'prêt mur']);
  });

  it('sans vue aérienne, l’objet est prêt dès qu’il est affiché', () => {
    const log: string[] = [];
    const actor = createActor(subtractionMachine.provide({
      actors: { carve: carveMachine.provide({ actions: { settled: (_, p: CarveParams) => { log.push(`prêt ${p.object}`); } } }) },
    })).start();
    actor.send({ type: 'object.wanted', object: 'mur' });
    actor.send(loaded('mur'));
    expect(log).toEqual(['prêt mur']);
  });
});
