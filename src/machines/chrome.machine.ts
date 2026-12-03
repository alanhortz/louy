/**
 * Machine de l'habillage : quels panneaux sont dépliés. Chaque panneau est une
 * région indépendante ; sur petit écran les panneaux sont exclusifs — en
 * déplier un replie les autres, pour que la carte reste visible. L'aide de la souris, sur la carte, est
 * une région à part : montrée, ou refermée par le visiteur — pour de bon, ce choix est gardé dans le navigateur.
 */

import { setup } from 'xstate';
import { acknowledge } from '../services/preferences.ts';

export const PANELS = ['layers', 'render', 'camera', 'imagery', 'orthophoto', 'clouds', 'drones', 'videos', 'vessels', 'settings', 'about'] as const;
export type PanelId = (typeof PANELS)[number];

export type ChromeEvent =
  | { type: 'chrome.toggled'; panel: PanelId }
  | { type: 'chrome.revealed'; panel: PanelId }
  | { type: 'chrome.dismissed'; panel: PanelId }
  /** Le visiteur referme l'aide de la souris : elle ne reviendra plus. */
  | { type: 'chrome.mouseHelpClosed' };

interface ChromeInput {
  exclusive: boolean;
  expanded: readonly PanelId[];
  /** L'aide de la souris est à montrer (le visiteur ne l'a pas refermée) ; montrée si rien n'est dit. */
  mouseHelp?: boolean;
}

const chrome = setup({
  types: {
    context: {} as ChromeInput,
    events: {} as ChromeEvent,
    input: {} as ChromeInput,
  },
  actions: {
    /** Le visiteur a refermé le panneau lui-même : inutile de le lui remontrer. */
    acknowledge: (_, panel: PanelId) => acknowledge(panel),
    acknowledgeMouseHelp: () => acknowledge('mouse'),
  },
  guards: {
    concerns: ({ event }, panel: PanelId) => 'panel' in event && event.panel === panel,
    /** Un autre panneau s'ouvre alors que les panneaux sont exclusifs. */
    yieldsTo: ({ context, event }, panel: PanelId) => context.exclusive && 'panel' in event && event.panel !== panel,
    startsExpanded: ({ context }, panel: PanelId) => context.expanded.includes(panel),
    wantsMouseHelp: ({ context }) => context.mouseHelp !== false,
  },
});

/** Région d'un panneau : repliée ou dépliée. */
const panelRegion = (panel: PanelId) => chrome.createStateConfig({
  initial: 'resolving',
  states: {
    resolving: {
      always: [
        { guard: { type: 'startsExpanded', params: panel }, target: 'expanded' },
        { target: 'collapsed' },
      ],
    },
    collapsed: {
      on: {
        'chrome.toggled': { guard: { type: 'concerns', params: panel }, target: 'expanded' },
        'chrome.revealed': { guard: { type: 'concerns', params: panel }, target: 'expanded' },
      },
    },
    expanded: {
      on: {
        'chrome.toggled': [
          {
            guard: { type: 'concerns', params: panel },
            target: 'collapsed',
            actions: { type: 'acknowledge', params: panel },
          },
          { guard: { type: 'yieldsTo', params: panel }, target: 'collapsed' },
        ],
        'chrome.revealed': { guard: { type: 'yieldsTo', params: panel }, target: 'collapsed' },
        'chrome.dismissed': { guard: { type: 'concerns', params: panel }, target: 'collapsed' },
      },
    },
  },
});

export const chromeMachine = chrome.createMachine({
  id: 'chrome',
  context: ({ input }) => input,
  type: 'parallel',
  states: {
    layers: panelRegion('layers'),
    render: panelRegion('render'),
    camera: panelRegion('camera'),
    imagery: panelRegion('imagery'),
    orthophoto: panelRegion('orthophoto'),
    clouds: panelRegion('clouds'),
    drones: panelRegion('drones'),
    videos: panelRegion('videos'),
    vessels: panelRegion('vessels'),
    settings: panelRegion('settings'),
    about: panelRegion('about'),
    mouseHelp: {
      initial: 'resolving',
      states: {
        resolving: {
          always: [{ guard: 'wantsMouseHelp', target: 'shown' }, { target: 'closed' }],
        },
        shown: {
          on: { 'chrome.mouseHelpClosed': { target: 'closed', actions: 'acknowledgeMouseHelp' } },
        },
        closed: {},
      },
    },
  },
});
