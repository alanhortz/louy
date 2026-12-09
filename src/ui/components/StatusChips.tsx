import { useSelector } from '@xstate/react';
import { useTranslation } from 'react-i18next';
import { locationNotice } from '../../machines/location.machine.ts';
import { AERIAL_LABEL } from '../../domain/scans.ts';
import { isOrbiting } from '../../machines/viewer.machine.ts';
import { useChild } from '../actors.ts';
import { count } from '../format.ts';
import { FlapText } from './FlapText.tsx';

/**
 * Pastilles d'état transitoires : chargement des tuiles, orbite, confirmation de
 * partage. Celle du relief est animée à palettes, comme dans God's Eye View.
 */
export function StatusChips() {
  const { t } = useTranslation();
  const viewer = useChild('viewer');
  const share = useChild('share');
  const activity = useChild('activity');
  const phase = useSelector(activity, (snapshot) => snapshot.value);
  const points = useSelector(activity, (snapshot) => snapshot.context.points);
  const orbiting = useSelector(viewer, isOrbiting);
  const suspended = useSelector(viewer, (snapshot) => snapshot.matches({ attached: 'suspended' }));
  const failure = useSelector(viewer, (snapshot) => snapshot.context.failure);
  const scanBuild = useSelector(viewer, (snapshot) => snapshot.context.scanBuild);
  const coordinates = useSelector(useChild('coordinates'), (snapshot) => (
    snapshot.matches('copied') || snapshot.matches('shown')
      ? { text: snapshot.context.text, copied: snapshot.matches('copied') } : null
  ), (a, b) => a?.text === b?.text && a?.copied === b?.copied);
  const whereabouts = useSelector(useChild('location'), locationNotice);
  const outcome = useSelector(share, (snapshot) => (snapshot.matches('confirmed') ? snapshot.context.outcome : null));

  return (
    <div className="chips" aria-live="polite">
      {failure && <span className="chip" data-tone="warning">{t('chips.renderFailed', { reason: failure })}</span>}
      {suspended && <span className="chip" data-tone="warning">{t('chips.suspended')}</span>}
      {orbiting && (
        <button type="button" className="chip" onClick={() => viewer.send({ type: 'viewer.orbitStopped' })}>
          {t('chips.orbiting')}
        </button>
      )}
      {phase !== 'quiet' && !orbiting && (
        <span className="chip" data-phase={phase}>
          <FlapText text={phase === 'loading' ? t('chips.loadingRelief') : t('chips.reliefLoaded', { points: count(points) })} />
        </span>
      )}
      {scanBuild && (
        <span className="chip chip-progress" data-phase="loading" style={{ '--progress': scanBuild.fraction } as React.CSSProperties}>
          {t(AERIAL_LABEL)} · {scanBuild.phase === 'fitting' ? t('chips.scanFitting')
            : `${scanBuild.phase === 'loading' ? t('chips.scanDownloading') : t('chips.scanBuilding')} ${Math.round(scanBuild.fraction * 100)} %`}
        </span>
      )}
      {outcome && <span className="chip">{outcome === 'copied' ? t('chips.linkCopied') : t('chips.shared')}</span>}
      {coordinates && <span className="chip">{coordinates.copied ? t('chips.coordinatesCopied', { text: coordinates.text ?? '' }) : coordinates.text}</span>}
      {whereabouts && <span className="chip">{t(whereabouts)}</span>}
    </div>
  );
}
