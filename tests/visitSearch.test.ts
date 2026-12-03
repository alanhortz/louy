import { describe, expect, it } from 'vitest';
import { parseScans, searchVisits } from '../src/domain/scans.ts';
import manifest from '../public/scans/index.json';

describe('recherche des visites', () => {
  const scans = parseScans(manifest);

  it('garde le mur du graffiti dans le manifeste, avec ses mots de recherche', () => {
    expect(scans.find((scan) => scan.id === 'ecole-du-graffiti')?.search).toEqual(['Charles Michel']);
  });

  it('trouve la visite de Charles Michel, sans accents ni majuscules, mot par mot', () => {
    for (const query of ['Charles Michel', 'charles', 'michel', 'MICHEL charl', 'chârles']) {
      expect(searchVisits(scans, query).map(({ scan }) => scan.id), query).toEqual(['ecole-du-graffiti']);
    }
  });

  it('ne propose rien pour une saisie trop courte ou qui ne correspond pas', () => {
    expect(searchVisits(scans, 'ch')).toEqual([]);
    expect(searchVisits(scans, 'Louis Michel')).toEqual([]);
  });

  it('refuse des mots de recherche sur un lieu sans splats', () => {
    const entry = { id: 'o', name: 'Objet', x: 0, y: 0, mesh: '/o.glb', search: ['x'], credit: { title: 't', url: 'https://a', author: 'a', licence: 'CC BY 4.0' } };
    expect(parseScans([entry])).toEqual([]);
  });
});
