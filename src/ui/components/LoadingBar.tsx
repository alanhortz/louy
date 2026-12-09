import { useSelector } from '@xstate/react';
import { walkPhase } from '../../machines/walk.machine.ts';
import { useChild } from '../actors.ts';

/** Part du téléchargement dans la barre, puis de la construction du lieu (son apparition) ; le reste est le raccord. */
const DOWNLOAD_SHARE = 0.8;
const BUILD_SHARE = 0.15;

/**
 * L'avancement d'un lieu, de 0 à 1 : son fichier qui arrive, puis le lieu qui se construit, puis — pour un objet au
 * sol affiché avec une vue aérienne — son raccord à cette vue.
 */
export const placeProgress = (build: { phase: 'loading' | 'building' | 'fitting'; fraction: number }): number =>
  build.phase === 'loading' ? build.fraction * DOWNLOAD_SHARE
    : build.phase === 'building' ? DOWNLOAD_SHARE + build.fraction * BUILD_SHARE
      : DOWNLOAD_SHARE + BUILD_SHARE + build.fraction * (1 - DOWNLOAD_SHARE - BUILD_SHARE);

/**
 * Pendant une visite, une barre fine tout en haut de l'écran : l'avancement du lieu dans lequel on entre — son
 * fichier qui arrive, puis le lieu qui se construit. Pleine pendant l'arrivée si le lieu est déjà là.
 */
export function LoadingBar() {
  const build = useSelector(useChild('viewer'), (snapshot) => snapshot.context.scanBuild);
  const phase = useSelector(useChild('walk'), walkPhase);
  const inVisit = phase === 'arriving' || phase === 'walking';
  const active = inVisit && (build !== null || phase === 'arriving');
  const progress = build ? placeProgress(build) : 1;
  return (
    <div
      className="loading-bar"
      data-active={active}
      style={{ '--progress': progress } as React.CSSProperties}
      role="progressbar"
      aria-hidden={!active}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
    >
      <span className="loading-bar-fill" />
    </div>
  );
}
