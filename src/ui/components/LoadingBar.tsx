import { useSelector } from '@xstate/react';
import { walkPhase } from '../../machines/walk.machine.ts';
import { useChild } from '../actors.ts';

/**
 * Une barre fine, tout en haut de l'écran, tant que quelque chose arrive : les tuiles du relief, les splats d'un lieu,
 * l'arrivée dans une visite. Elle se remplit quand on connaît l'avancement (les splats d'un lieu), sinon un reflet
 * ambré la parcourt. Elle reste visible pendant une visite, où le reste de l'interface s'efface.
 */
export function LoadingBar() {
  const relief = useSelector(useChild('activity'), (snapshot) => snapshot.value === 'loading');
  const scan = useSelector(useChild('viewer'), (snapshot) => snapshot.context.scanBuild?.fraction ?? null);
  const arriving = useSelector(useChild('walk'), (snapshot) => walkPhase(snapshot) === 'arriving');
  const active = relief || scan !== null || arriving;
  return (
    <div
      className="loading-bar"
      data-active={active}
      data-mode={scan !== null ? 'progress' : 'sweep'}
      style={{ '--progress': scan ?? 0 } as React.CSSProperties}
      role="progressbar"
      aria-hidden={!active}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={scan !== null ? Math.round(scan * 100) : undefined}
    >
      <span className="loading-bar-fill" />
    </div>
  );
}
