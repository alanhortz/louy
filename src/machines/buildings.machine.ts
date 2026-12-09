/**
 * Machine du calque « Bâti 3D » : les bâtiments du PICC montés en volumes autour du point visé (voir
 * domain/buildings.ts). Un calque comme les autoroutes — on l'allume, on l'éteint —, sans marqueur ni sélection ;
 * ses tuiles, elles, ont chacune leur acteur dans le moteur (buildingTile.machine.ts).
 *
 *   opening ──▶ hidden ⇄ shown        (ouvert directement dans `shown` par un lien qui porte le calque)
 */

import { sendParent, setup, type SnapshotFrom } from 'xstate';
import type { LayerFeed } from './places.machine.ts';

export type BuildingsEvent = { type: 'buildings.toggled' };

export type BuildingsEmitted = { type: 'buildings.changed'; visible: boolean };

export const buildingsMachine = setup({
  types: {
    events: {} as BuildingsEvent,
    input: {} as { visible: boolean } | undefined,
  },
  guards: {
    /** Un lien partagé ouvre la carte calque allumé : l'entrée de l'acteur, lue au démarrage, ne reste nulle part. */
    openedVisible: ({ event }) => (event as { input?: { visible?: boolean } }).input?.visible === true,
  },
  actions: {
    publish: sendParent((): BuildingsEmitted => ({ type: 'buildings.changed', visible: true })),
    withdraw: sendParent((): BuildingsEmitted => ({ type: 'buildings.changed', visible: false })),
  },
}).createMachine({
  id: 'buildings',
  initial: 'opening',
  states: {
    opening: {
      always: [{ guard: 'openedVisible', target: 'shown' }, { target: 'hidden' }],
    },
    hidden: {
      on: { 'buildings.toggled': 'shown' },
    },
    shown: {
      entry: 'publish',
      exit: 'withdraw',
      on: { 'buildings.toggled': 'hidden' },
    },
  },
});

/* ------------------------------------------------------------- lecture --- */

type BuildingsSnapshot = SnapshotFrom<typeof buildingsMachine>;

export const buildingsFeed = (snapshot: BuildingsSnapshot): LayerFeed => (snapshot.matches('shown') ? 'nominal' : 'off');
