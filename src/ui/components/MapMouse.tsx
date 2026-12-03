import { XMarkIcon } from '@heroicons/react/24/outline';
import { useSelector } from '@xstate/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { walkPhase } from '../../machines/walk.machine.ts';
import { useApp, useChild } from '../actors.ts';

/**
 * Les commandes de la souris sur la carte, sur un ordinateur : une souris dans le style des flèches de la balade,
 * chaque zone nommée par son geste (voir MapControls). Une zone s'allume tant qu'on s'en sert : le bouton gauche
 * tenu déplace la carte, le droit (ou Maj et le gauche) la fait pivoter et l'incline, la molette zoome. Une croix
 * la referme pour de bon (machine de l'habillage, région `mouseHelp`).
 */
type Gesture = 'move' | 'rotate' | 'zoom';

const GESTURES = [
  { id: 'move', label: 'mouse.move' },
  { id: 'rotate', label: 'mouse.rotate' },
  { id: 'zoom', label: 'mouse.zoom' },
] as const satisfies readonly { id: Gesture; label: string }[];

/** La molette ne se « tient » pas : sa zone reste allumée un instant après le dernier cran. */
const WHEEL_GLOW_MS = 260;

/** Le geste vise la carte elle-même, pas un panneau ni un marqueur posé dessus. */
const onMap = (target: EventTarget | null) => target instanceof HTMLCanvasElement && target.closest('.stage') !== null;

export function MapMouse() {
  const { t } = useTranslation();
  const touch = useSelector(useApp(), (snapshot) => snapshot.context.support?.touch ?? false);
  const immersive = useSelector(useChild('viewer'), (snapshot) => snapshot.context.immersive);
  const phase = useSelector(useChild('walk'), walkPhase);
  const chrome = useChild('chrome');
  const wanted = useSelector(chrome, (snapshot) => snapshot.matches({ mouseHelp: 'shown' }));
  const [held, setHeld] = useState<Gesture | null>(null);
  const [wheel, setWheel] = useState(false);
  const shown = wanted && !touch && !immersive && phase === 'idle';

  useEffect(() => {
    if (!shown) return;
    let timer = 0;
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !onMap(event.target)) return;
      setHeld(event.button === 2 || event.shiftKey ? 'rotate' : event.button === 0 ? 'move' : null);
    };
    const release = () => setHeld(null);
    const scroll = (event: WheelEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.stage')) return;
      setWheel(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setWheel(false), WHEEL_GLOW_MS);
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    window.addEventListener('wheel', scroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
      window.removeEventListener('wheel', scroll);
    };
  }, [shown]);

  if (!shown) return null;
  const active = (id: Gesture) => (id === 'zoom' ? wheel : held === id);
  return (
    <div className="map-mouse" role="group" aria-label={t('mouse.label')}>
      <ul className="map-mouse-legend">
        {GESTURES.map(({ id, label }) => (
          <li key={id} className={`map-mouse-gesture map-mouse-gesture-${id}`} data-held={active(id)}>
            <span className="map-mouse-dot" aria-hidden="true" />
            {t(label)}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="map-mouse-close"
        aria-label={t('mouse.close')}
        title={t('mouse.close')}
        onClick={() => chrome.send({ type: 'chrome.mouseHelpClosed' })}
      >
        <XMarkIcon aria-hidden="true" />
      </button>
      <div className="map-mouse-body" aria-hidden="true">
        <span className="map-mouse-zone map-mouse-left" data-held={active('move')} />
        <span className="map-mouse-zone map-mouse-right" data-held={active('rotate')} />
        <span className="map-mouse-zone map-mouse-wheel" data-held={active('zoom')} />
      </div>
    </div>
  );
}
