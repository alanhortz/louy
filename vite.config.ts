import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { cameraSourceUrl } from './src/domain/cameraView.ts';
import { vesselPageUrl } from './src/domain/vessels.ts';
import { entropy } from './build/entropy/plugin.ts';
import { publishedAssets } from './build/published-assets.ts';
import { supportGate } from './build/support-gate.ts';

export default defineConfig({
  plugins: [react(), supportGate(), entropy('Alan Hortz'), publishedAssets()],
  build: {
    target: 'es2022',
    sourcemap: false,
    // Aucun fichier incorporé en `data:` : la politique de sécurité du site
    // (`font-src 'self'`) refuserait une police ainsi incorporée.
    assetsInlineLimit: 0,
    rolldownOptions: {
      output: {
        // Les bibliothèques changent rarement : isolées, elles restent en cache
        // chez le visiteur quand seul le code de l'application est redéployé.
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three/ },
            // moteur de splats : chargé à la demande, jamais avec le reste des bibliothèques
            { name: 'spark', test: /node_modules[\\/]@sparkjsdev/ },
            { name: 'vendor', test: /node_modules/ },
          ],
        },
      },
    },
  },
  worker: { format: 'es' },
  server: {
    // En développement il n'y a pas de Worker : ces relais tiennent lieu du sien.
    proxy: {
      // bateaux : vers EuRIS, qui n'autorise pas les appels directs depuis un navigateur
      '^/edge/v1/vessels/(0|100|200|300)\\.json$': {
        target: new URL(vesselPageUrl(0)).origin,
        changeOrigin: true,
        rewrite: (path) => { const url = new URL(vesselPageUrl(Number(path.split('/').pop()!.replace('.json', '')))); return url.pathname + url.search; },
      },
      // image d'une caméra routière : même rôle, vers Trafiroutes, pour que le viewer puisse en lire les pixels
      '^/edge/v1/cameras/\\d{1,3}\\.jpg(\\?.*)?$': {
        target: new URL(cameraSourceUrl('0')).origin,
        changeOrigin: true,
        rewrite: (path) => new URL(cameraSourceUrl(path.split('?')[0]!.split('/').pop()!.replace('.jpg', ''))).pathname,
      },
      // relief exact d'une tuile : le Worker en production (ou un `wrangler dev`, via LOUY_EDGE) le prépare et le garde
      '^/edge/v1/relief/': {
        target: process.env.LOUY_EDGE ?? 'https://louy.be',
        changeOrigin: true,
      },
      // contours du bâti 3D : le Worker les demande au PICC et les garde un mois
      '^/edge/v1/bati/': {
        target: process.env.LOUY_EDGE ?? 'https://louy.be',
        changeOrigin: true,
      },
    },
  },
});
