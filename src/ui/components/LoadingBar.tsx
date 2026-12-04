import { useSelector } from '@xstate/react';
import { walkPhase } from '../../machines/walk.machine.ts';
import { useChild } from '../actors.ts';

/** Part du téléchargement dans la barre : le reste est la construction du lieu (son apparition). */
const DOWNLOAD_SHARE = 0.8;

/** L'avancement d'un lieu, de 0 à 1 : son fichier qui arrive, puis le lieu qui se construit. */
export const placeProgress = (build: { phase: 'loading' | 'building'; fraction: number }): number =>
  build.phase === 'loading' ? build.fraction * DOWNLOAD_SHARE : DOWNLOAD_SHARE + build.fraction * (1 - DOWNLOAD_SHARE);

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
