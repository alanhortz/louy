import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Les commandes du clavier pendant une balade, sur un ordinateur : les quatre flèches, en T renversé, dans le style
 * du bandeau. Une touche s'allume tant qu'on la tient — la flèche, ou sa voisine de la main gauche (Z et S sur un
 * clavier belge, W et S sur un clavier américain : les touches sont lues par leur place, comme dans WalkControls).
 */
const KEYS = [
  { id: 'up', codes: ['ArrowUp', 'KeyW'], label: 'walk.keyForward', glyph: '↑' },
  { id: 'left', codes: ['ArrowLeft'], label: 'walk.keyLeft', glyph: '←' },
  { id: 'down', codes: ['ArrowDown', 'KeyS'], label: 'walk.keyBack', glyph: '↓' },
  { id: 'right', codes: ['ArrowRight'], label: 'walk.keyRight', glyph: '→' },
] as const;

type KeyId = (typeof KEYS)[number]['id'];

export function WalkKeys() {
  const { t } = useTranslation();
  const [held, setHeld] = useState<ReadonlySet<KeyId>>(new Set());
  useEffect(() => {
    const keyOf = (code: string) => KEYS.find((key) => (key.codes as readonly string[]).includes(code))?.id;
    const press = (pressed: boolean) => (event: KeyboardEvent) => {
      // dans un champ de saisie, les flèches ne commandent pas la marche (WalkControls les ignore aussi)
      if (event.target instanceof HTMLElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName)) return;
      const id = keyOf(event.code);
      if (!id) return;
      setHeld((current) => {
        if (current.has(id) === pressed) return current;
        const next = new Set(current);
        if (pressed) next.add(id); else next.delete(id);
        return next;
      });
    };
    const down = press(true), up = press(false), release = () => setHeld(new Set());
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', release);
    };
  }, []);
  return (
    <div className="walk-keys" role="group" aria-label={t('walk.keys')}>
      {KEYS.map((key) => (
        <kbd key={key.id} className={`walk-key walk-key-${key.id}`} data-held={held.has(key.id)} title={t(key.label)} aria-label={t(key.label)}>
          {key.glyph}
        </kbd>
      ))}
    </div>
  );
}
