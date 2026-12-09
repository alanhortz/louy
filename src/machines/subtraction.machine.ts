/**
 * Les vues aériennes et les objets au sol affichés ensemble (voir domain/subtraction.ts).
 *
 * Chaque objet au sol affiché a son propre acteur. Ses états disent ce qu'on fait de lui face aux vues aériennes
 * à l'écran — aucun drapeau :
 * - `arriving` : son fichier complet n'est pas là, on ne connaît pas son volume ;
 * - `standing` : il est là, sans vue aérienne ;
 * - `judging` : une vue aérienne est là, on regarde si elle a un toit au-dessus de son trajet filmé ;
 * - `undecided` : ce regard a échoué — on ne touche à rien jusqu'à ce que les vues changent ;
 * - `outdoors` : il est dehors (un mur dans une cour) — les splats des vues dans son volume sont éteints, il est
 *   plus juste qu'elles de près ;
 * - `indoors` : il est dans un bâtiment (une pièce) — vu du dehors, le bâtiment des vues l'emporte, l'objet
 *   s'efface et seules les arêtes du bloc qui le délimite, en bleu, disent qu'il est là ; la caméra entrée dans le
 *   bâtiment, la délimitation s'en va et l'objet remplace les vues : leurs splats dans son volume sont éteints.
 *
 * L'objet n'est annoncé à la machine qu'une fois affiché : la soustraction ne creuse jamais une vue sous un objet qui
 * n'est pas encore là. Et il n'est « prêt » pour les indicateurs de chargement qu'en arrivant dans un état stable
 * (`settled`) : tant qu'on le raccorde aux vues — jugement, soustraction —, il est « en raccord ».
 *
 * Un acteur par objet, et non un état par combinaison d'objets et de vues : les états restent les mêmes quel que
 * soit le nombre de lieux affichés. Les effets (lire les volumes, éteindre des splats, effacer un objet)
 * appartiennent au calque des splats, qui les fournit par `provide`.
 */

import { assign, enqueueActions, fromPromise, setup, spawnChild } from 'xstate';
import { covers, type Footprint } from '../domain/subtraction.ts';

/** Position de la caméra, dans le repère du viewer. */
export interface CameraPosition { x: number; y: number; z: number }

/** Ce que le calque des splats annonce à un objet au sol. */
export type CarveEvent =
  | { type: 'object.loaded'; object: string; volume: Footprint }
  | { type: 'object.dropped'; object: string }
  | { type: 'views.changed'; views: readonly string[] }
  | { type: 'camera.moved'; camera: CameraPosition };

export interface CarveContext {
  /** Identifiant de l'objet au sol. */
  object: string;
  /** Vues aériennes à l'écran. */
  views: readonly string[];
  /** Volume de l'objet, connu une fois son fichier complet reçu. */
  volume: Footprint | null;
  /** Dernière position connue de la caméra. */
  camera: CameraPosition | null;
  /** Le dedans du bâtiment où l'objet a été filmé, quand il est dans un bâtiment. */
  interior: Footprint | null;
}

export interface CarveInput {
  object: string;
  views: readonly string[];
  camera: CameraPosition | null;
}

/** Paramètres des effets : l'objet, son volume, le dedans de son bâtiment, et les vues concernées. */
export interface CarveParams {
  object: string;
  volume: Footprint | null;
  interior: Footprint | null;
  views: readonly string[];
}

const carveParams = ({ context }: { context: CarveContext }): CarveParams =>
  ({ object: context.object, volume: context.volume, interior: context.interior, views: context.views });

const inside = (interior: Footprint | null, camera: CameraPosition | null): boolean =>
  interior !== null && camera !== null && covers(interior, camera.x, camera.y, camera.z);

export const carveMachine = setup({
  types: {
    context: {} as CarveContext,
    events: {} as CarveEvent,
    input: {} as CarveInput,
  },
  actors: {
    /**
     * Les vues ont-elles un toit au-dessus du trajet filmé de l'objet ? Rend le dedans du bâtiment, ou `null` :
     * l'objet est dehors (fourni par le calque).
     */
    judge: fromPromise<Footprint | null, CarveParams>(async () => null),
  },
  guards: {
    /** L'événement concerne cet objet-ci : tous les objets entendent tout. */
    isThisObject: ({ context, event }) => 'object' in event && event.object === context.object,
    hasViews: ({ context }) => context.views.length > 0,
    hasNoView: ({ context }) => context.views.length === 0,
    isSheltered: (_, interior: Footprint | null) => interior !== null,
    cameraEnters: ({ context, event }) => event.type === 'camera.moved' && inside(context.interior, event.camera),
    cameraLeaves: ({ context, event }) => event.type === 'camera.moved' && !inside(context.interior, event.camera),
    cameraIsInside: ({ context }) => inside(context.interior, context.camera),
  },
  actions: {
    recordVolume: assign({ volume: ({ context, event }) => (event.type === 'object.loaded' ? event.volume : context.volume) }),
    recordViews: assign({ views: ({ context, event }) => (event.type === 'views.changed' ? event.views : context.views) }),
    recordCamera: assign({ camera: ({ context, event }) => (event.type === 'camera.moved' ? event.camera : context.camera) }),
    recordInterior: assign({ interior: (_, interior: Footprint | null) => interior }),
    /** Éteint, dans les vues, les splats qui tombent dans le volume de l'objet (fourni par le calque). */
    subtract: (_, _params: CarveParams) => {},
    /** Rallume les splats que cet objet avait éteints (fourni par le calque). */
    restore: (_, _params: CarveParams) => {},
    /** Efface l'objet : le bâtiment des vues l'emporte (fourni par le calque). */
    hideObject: (_, _params: CarveParams) => {},
    /** Remontre l'objet (fourni par le calque). */
    showObject: (_, _params: CarveParams) => {},
    /** Dessine les arêtes du bloc qui délimite l'objet, en bleu (fourni par le calque). */
    showOutline: (_, _params: CarveParams) => {},
    /** Efface ces arêtes (fourni par le calque). */
    hideOutline: (_, _params: CarveParams) => {},
    /** L'objet est raccordé aux vues : il est prêt, pour les indicateurs de chargement (fourni par le calque). */
    settled: (_, _params: CarveParams) => {},
  },
}).createMachine({
  id: 'carve',
  context: ({ input }) => ({ ...input, volume: null, interior: null }),
  initial: 'arriving',
  on: {
    'object.dropped': { guard: 'isThisObject', target: '.gone' },
    'camera.moved': { actions: 'recordCamera' },
    'views.changed': { actions: 'recordViews' },
  },
  states: {
    arriving: {
      on: { 'object.loaded': { guard: 'isThisObject', target: 'sorting', actions: 'recordVolume' } },
    },
    /** L'objet vient d'être affiché : seul, il est prêt ; avec une vue aérienne, on le raccorde d'abord. */
    sorting: {
      always: [{ guard: 'hasViews', target: 'judging' }, { target: 'standing' }],
    },
    standing: {
      entry: { type: 'settled', params: carveParams },
      always: { guard: 'hasViews', target: 'judging' },
    },
    judging: {
      invoke: {
        src: 'judge',
        input: carveParams,
        onDone: [
          {
            guard: { type: 'isSheltered', params: ({ event }) => event.output },
            target: 'indoors',
            actions: { type: 'recordInterior', params: ({ event }) => event.output },
          },
          { target: 'outdoors' },
        ],
        // une vue illisible : on ne touche à rien, jusqu'à ce que les vues changent
        onError: { target: 'undecided' },
      },
      always: { guard: 'hasNoView', target: 'standing' },
      // une vue arrive ou s'en va pendant qu'on regarde : on regarde de nouveau
      on: { 'views.changed': { target: 'judging', reenter: true, actions: 'recordViews' } },
    },
    /** Le jugement a échoué : on ne touche à rien ; une autre vue, ou la même rechargée, relance le jugement. */
    undecided: {
      entry: { type: 'settled', params: carveParams },
      always: { guard: 'hasNoView', target: 'standing' },
      on: { 'views.changed': { target: 'judging', actions: 'recordViews' } },
    },
    outdoors: {
      entry: [{ type: 'subtract', params: carveParams }, { type: 'settled', params: carveParams }],
      exit: { type: 'restore', params: carveParams },
      always: { guard: 'hasNoView', target: 'standing' },
      // une vue arrive, s'en va, ou change de fichier (l'aperçu, puis le fichier complet) : on regarde de nouveau
      on: { 'views.changed': { target: 'judging', actions: 'recordViews' } },
    },
    indoors: {
      initial: 'placing',
      always: { guard: 'hasNoView', target: 'standing' },
      on: { 'views.changed': { target: 'judging', actions: 'recordViews' } },
      states: {
        placing: {
          always: [{ guard: 'cameraIsInside', target: 'visited' }, { target: 'seenFromOutside' }],
        },
        /** La caméra est hors du bâtiment : il l'emporte, l'objet s'efface, sa délimitation dit où il est. */
        seenFromOutside: {
          entry: [{ type: 'hideObject', params: carveParams }, { type: 'showOutline', params: carveParams }, { type: 'settled', params: carveParams }],
          exit: [{ type: 'hideOutline', params: carveParams }, { type: 'showObject', params: carveParams }],
          on: { 'camera.moved': [{ guard: 'cameraEnters', target: 'visited', actions: 'recordCamera' }, { actions: 'recordCamera' }] },
        },
        /** La caméra est dans le bâtiment : l'objet remplace les vues — leurs splats dans son volume sont éteints. */
        visited: {
          entry: [{ type: 'subtract', params: carveParams }, { type: 'settled', params: carveParams }],
          exit: { type: 'restore', params: carveParams },
          on: { 'camera.moved': [{ guard: 'cameraLeaves', target: 'seenFromOutside', actions: 'recordCamera' }, { actions: 'recordCamera' }] },
        },
      },
    },
    /** L'objet a quitté l'écran : ce qu'il avait changé est remis en sortant de son état. */
    gone: { type: 'final' },
  },
});

/** Ce que le calque des splats annonce : les objets au sol et les vues aériennes qui vont et viennent, la caméra. */
export type SubtractionEvent =
  | { type: 'object.wanted'; object: string }
  | { type: 'object.loaded'; object: string; volume: Footprint }
  | { type: 'object.dropped'; object: string }
  | { type: 'view.shown'; view: string }
  | { type: 'view.hidden'; view: string }
  | { type: 'camera.moved'; camera: CameraPosition };

export const subtractionMachine = setup({
  types: {
    /** `spawned` : acteurs d'objets créés jusqu'ici — chacun reçoit ainsi son propre identifiant. */
    context: {} as { views: readonly string[]; camera: CameraPosition | null; spawned: number },
    events: {} as SubtractionEvent,
  },
  actors: { carve: carveMachine },
  actions: {
    spawnCarve: spawnChild('carve', {
      id: ({ context }) => `carve-${context.spawned}`,
      input: ({ context, event }) => ({ object: event.type === 'object.wanted' ? event.object : '', views: context.views, camera: context.camera }),
    }),
    countSpawn: assign({ spawned: ({ context }) => context.spawned + 1 }),
    addView: assign({
      views: ({ context, event }) => (event.type === 'view.shown' ? [...context.views.filter((v) => v !== event.view), event.view] : context.views),
    }),
    removeView: assign({
      views: ({ context, event }) => (event.type === 'view.hidden' ? context.views.filter((v) => v !== event.view) : context.views),
    }),
    recordCamera: assign({ camera: ({ context, event }) => (event.type === 'camera.moved' ? event.camera : context.camera) }),
    /** Transmet l'événement à chaque objet au sol ; chacun ne retient que ce qui le concerne. */
    tellObjects: enqueueActions(({ event, enqueue, self }) => {
      if (event.type !== 'object.loaded' && event.type !== 'object.dropped' && event.type !== 'camera.moved') return;
      for (const child of Object.values(self.getSnapshot().children)) if (child?.getSnapshot().status === 'active') enqueue.sendTo(child, event);
    }),
    tellViews: enqueueActions(({ context, enqueue, self }) => {
      for (const child of Object.values(self.getSnapshot().children)) if (child?.getSnapshot().status === 'active') enqueue.sendTo(child, { type: 'views.changed', views: context.views });
    }),
  },
}).createMachine({
  id: 'subtraction',
  context: { views: [], camera: null, spawned: 0 },
  initial: 'watching',
  states: {
    watching: {
      on: {
        'object.wanted': { actions: ['spawnCarve', 'countSpawn'] },
        'object.loaded': { actions: 'tellObjects' },
        'object.dropped': { actions: 'tellObjects' },
        'view.shown': { actions: ['addView', 'tellViews'] },
        'view.hidden': { actions: ['removeView', 'tellViews'] },
        'camera.moved': { actions: ['recordCamera', 'tellObjects'] },
      },
    },
  },
});
