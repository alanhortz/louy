import { describe, expect, it } from 'vitest';
import { placeProgress } from '../src/ui/components/LoadingBar.tsx';

describe('barre de progression d’une visite', () => {
  it('compte le téléchargement pour 80 %, la construction pour 15 %, puis le raccord à la vue aérienne', () => {
    expect(placeProgress({ phase: 'loading', fraction: 0 })).toBe(0);
    expect(placeProgress({ phase: 'loading', fraction: 0.5 })).toBeCloseTo(0.4);
    expect(placeProgress({ phase: 'building', fraction: 0 })).toBeCloseTo(0.8);
    expect(placeProgress({ phase: 'building', fraction: 1 })).toBeCloseTo(0.95);
    expect(placeProgress({ phase: 'fitting', fraction: 1 })).toBeCloseTo(1);
  });
});
