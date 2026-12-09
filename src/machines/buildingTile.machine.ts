/**
 * Une tuile du bâti 3D (voir domain/buildings.ts) : chaque tuile autour du point visé a son acteur, et ses états
 * disent où elle en est — aucun drapeau :
 *
 *   queued ──(tile.granted)──▶ loading ──▶ drawn ──(tile.left)──▶ gone
 *      ▲                          │  ╲──▶ failed
 *      │                          ▼
 *      └──(après RETRY_MS)── waiting                (le relais n'a pas encore tout : relief en préparation, voies prises)
 *
 * Une tuile ne charge que quand le calque le lui accorde (`tile.granted`) : il n'en laisse charger que quelques-unes
 * à la fois, la plus proche d'abord. Le SPW ne reçoit ainsi jamais une rafale — ni d'un visiteur qui ouvre une vue,
 * ni d'une tuile qui revient à la charge : celle qui doit attendre repasse dans la file.
 *
 * Les volumes ne sont dessinés que dans `drawn`, effacés en en sortant : une tuile qui quitte le champ, ou un
 * calque qu'on éteint, ne laisse rien derrière elle. Les effets (charger, dessiner, effacer) appartiennent au
 * calque du bâti, qui les fournit par `provide`.
 */

import { assign, fromPromise, setup } from 'xstate';
import type { Building, BuildingTile } from '../domain/buildings.ts';
import { NotReady } from '../services/buildings.ts';

/** Délai avant de redemander une tuile dont le relief exact se prépare. */
export const RETRY_MS = 20_000;

export type BuildingTileEvent = { type: 'tile.granted' } | { type: 'tile.left' };

export interface BuildingTileContext {
  tile: BuildingTile;
  buildings: readonly Building[];
}

/** Paramètres des effets : la tuile, et ses volumes. */
export interface BuildingTileParams {
  tile: BuildingTile;
  buildings: readonly Building[];
}

const tileParams = ({ context }: { context: BuildingTileContext }): BuildingTileParams => ({ tile: context.tile, buildings: context.buildings });

export const buildingTileMachine = setup({
  types: {
    context: {} as BuildingTileContext,
    events: {} as BuildingTileEvent,
    input: {} as { tile: BuildingTile },
  },
  actors: {
    /** Les bâtiments de la tuile, montés en volumes (fourni par le calque). */
    load: fromPromise<Building[], BuildingTile>(async () => []),
  },
  delays: { RETRY_MS },
  guards: {
    /** Le relais n'a pas encore tout (relief en préparation, voies prises) : on reviendra. */
    notReady: (_, error: unknown) => error instanceof NotReady,
  },
  actions: {
    recordBuildings: assign({ buildings: (_, buildings: Building[]) => buildings }),
    /** Dessine les volumes de la tuile (fourni par le calque). */
    draw: (_, _params: BuildingTileParams) => {},
    /** Efface les volumes de la tuile (fourni par le calque). */
    erase: (_, _params: BuildingTileParams) => {},
  },
}).createMachine({
  id: 'buildingTile',
  context: ({ input }) => ({ tile: input.tile, buildings: [] }),
  initial: 'queued',
  on: { 'tile.left': { target: '.gone' } },
  states: {
    /** En file : la tuile attend que le calque lui accorde de charger. */
    queued: {
      on: { 'tile.granted': 'loading' },
    },
    loading: {
      invoke: {
        src: 'load',
        input: ({ context }) => context.tile,
        onDone: { target: 'drawn', actions: { type: 'recordBuildings', params: ({ event }) => event.output } },
        onError: [
          { guard: { type: 'notReady', params: ({ event }: { event: { error: unknown } }) => event.error }, target: 'waiting' },
          { target: 'failed' },
        ],
      },
    },
    /** Le relais n'a pas encore tout : un peu plus tard, la tuile repasse dans la file. */
    waiting: {
      after: { RETRY_MS: 'queued' },
    },
    drawn: {
      entry: { type: 'draw', params: tileParams },
      exit: { type: 'erase', params: tileParams },
    },
    /** Pas de bâti ici (hors de la couverture, relais absent) : la tuile reste vide. */
    failed: {},
    /** La tuile a quitté le champ : ses volumes sont effacés en sortant de `drawn`. */
    gone: { type: 'final' },
  },
});
