/**
 * Calque du bâti 3D : les bâtiments du PICC montés en volumes autour du point visé (voir domain/buildings.ts).
 * Même allure que dans l'atelier des reconstructions : murs et toit plat, gris clair translucide, arêtes claires —
 * ils situent les lieux filmés dans leur quartier sans rien cacher du relief.
 *
 * Chaque tuile de 128 m a son acteur (machines/buildingTile.machine.ts), qui dit quand la charger, la redemander,
 * la dessiner ou l'effacer ; le calque ne fait que suivre le point visé et exécuter ces effets.
 */

import {
  BufferGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, LineBasicMaterial, LineSegments, Mesh,
  MeshLambertMaterial, Scene as ThreeScene, ShapeUtils, Vector2, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import { createActor, fromPromise, type Actor } from 'xstate';
import { buildingTileKey, buildingTilesAround, BUILDINGS_MAX_DISTANCE, type Building, type BuildingTile } from '../domain/buildings.ts';
import type { ExactReliefIndex } from '../domain/exactRelief.ts';
import * as T from '../domain/tiling.ts';
import { buildingTileMachine, type BuildingTileParams } from '../machines/buildingTile.machine.ts';
import { loadBuildingTile } from '../services/buildings.ts';

/**
 * Tuiles qui chargent en même temps, au plus : chacune demande ses contours au PICC et son relief exact au SPW (par le
 * relais) ; une vue neuve en voudrait une vingtaine d'un coup.
 */
const LOADING_AT_ONCE = 2;

export class BuildingsLayer {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new ThreeScene();
  readonly #onDirty: () => void;
  readonly #exactRelief: () => ExactReliefIndex;
  /** L'acteur de chaque tuile autour du point visé. */
  readonly #tiles = new Map<string, Actor<typeof buildingTileMachine>>();
  /** Volumes dessinés, par tuile. */
  readonly #drawn = new Map<string, Group>();
  readonly #walls = new MeshLambertMaterial({ color: 0xd6d9e2, transparent: true, opacity: 0.38, side: DoubleSide, depthWrite: false });
  readonly #edges = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
  /** Tuiles voulues la dernière fois, la plus proche d'abord : on ne refait le compte que si elles changent. */
  #wanted = '';
  #order: string[] = [];

  constructor(renderer: WebGLRenderer, exactRelief: () => ExactReliefIndex, onDirty: () => void) {
    this.#renderer = renderer;
    this.#exactRelief = exactRelief;
    this.#onDirty = onDirty;
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.position.set(0.4, 1, 0.3);
    this.#scene.add(new HemisphereLight(0xffffff, 0x4a5560, 1.3), sun);
  }

  /** Suit le point visé (Lambert) : les tuiles autour sont demandées, celles qui s'en éloignent s'en vont. */
  follow(x: number, y: number, distance: number): void {
    const tiles = distance > BUILDINGS_MAX_DISTANCE ? [] : buildingTilesAround(x, y);
    const wanted = tiles.map(buildingTileKey).join(' ');
    if (wanted === this.#wanted) return;
    this.#wanted = wanted;
    this.#order = tiles.map(buildingTileKey);
    const keys = new Set(this.#order);
    for (const [key, actor] of this.#tiles) {
      if (keys.has(key)) continue;
      actor.send({ type: 'tile.left' });
      this.#tiles.delete(key);
    }
    for (const tile of tiles) {
      const key = buildingTileKey(tile);
      if (!this.#tiles.has(key)) this.#tiles.set(key, this.#spawn(tile));
    }
    this.#pump();
  }

  /** Accorde de charger aux tuiles en file, la plus proche d'abord, tant qu'il y a de la place. */
  #pump(): void {
    let loading = [...this.#tiles.values()].filter((actor) => actor.getSnapshot().matches('loading')).length;
    for (const key of this.#order) {
      if (loading >= LOADING_AT_ONCE) return;
      const actor = this.#tiles.get(key);
      if (!actor?.getSnapshot().matches('queued')) continue;
      actor.send({ type: 'tile.granted' });
      loading += 1;
    }
  }

  #spawn(tile: BuildingTile): Actor<typeof buildingTileMachine> {
    const actor = createActor(buildingTileMachine.provide({
      actors: {
        load: fromPromise<Building[], BuildingTile>(({ input, signal }) => loadBuildingTile(input, this.#exactRelief(), signal)),
      },
      actions: {
        draw: (_, params: BuildingTileParams) => this.#draw(params),
        erase: (_, params: BuildingTileParams) => this.#erase(params),
      },
    }), { input: { tile } });
    // une tuile qui finit de charger, ou qui repasse dans la file, libère ou demande une place
    actor.subscribe(() => queueMicrotask(() => this.#pump()));
    return actor.start();
  }

  /** Les volumes d'une tuile : murs et toit plat, et leurs arêtes — toit, pied et coins. */
  #draw({ tile, buildings }: BuildingTileParams): void {
    const faces: number[] = [], edges: number[] = [];
    for (const { ring, base, top } of buildings) {
      const a = ring.map(([x, y]) => [x - T.ORIGIN.x, -(y - T.ORIGIN.y)] as const);
      a.forEach(([x, z], k) => {
        const [x2, z2] = a[(k + 1) % a.length]!;
        faces.push(x, base, z, x2, base, z2, x2, top, z2, x, base, z, x2, top, z2, x, top, z);
        edges.push(x, top, z, x2, top, z2, x, base, z, x2, base, z2, x, base, z, x, top, z);
      });
      for (const triangle of ShapeUtils.triangulateShape(a.map(([x, z]) => new Vector2(x, z)), [])) {
        for (const corner of triangle) { const [x, z] = a[corner!]!; faces.push(x, top, z); }
      }
    }
    const group = new Group();
    if (faces.length > 0) {
      const walls = new BufferGeometry();
      walls.setAttribute('position', new Float32BufferAttribute(faces, 3));
      walls.computeVertexNormals();
      const lines = new BufferGeometry();
      lines.setAttribute('position', new Float32BufferAttribute(edges, 3));
      const volumes = new Mesh(walls, this.#walls);
      const outline = new LineSegments(lines, this.#edges);
      volumes.renderOrder = 2; outline.renderOrder = 3;
      group.add(volumes, outline);
    }
    this.#scene.add(group);
    this.#drawn.set(buildingTileKey(tile), group);
    this.#onDirty();
  }

  #erase({ tile }: BuildingTileParams): void {
    const key = buildingTileKey(tile);
    const group = this.#drawn.get(key);
    if (!group) return;
    group.removeFromParent();
    group.traverse((child) => { if (child instanceof Mesh || child instanceof LineSegments) child.geometry.dispose(); });
    this.#drawn.delete(key);
    this.#onDirty();
  }

  /** Dessine le bâti par-dessus le relief : translucide, il ne le cache pas. */
  render(camera: PerspectiveCamera): void {
    if (this.#drawn.size === 0) return;
    const autoClear = this.#renderer.autoClear;
    this.#renderer.autoClear = false;
    this.#renderer.setRenderTarget(null);
    this.#renderer.clearDepth();
    this.#renderer.render(this.#scene, camera);
    this.#renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const actor of this.#tiles.values()) actor.send({ type: 'tile.left' });
    this.#tiles.clear();
    this.#walls.dispose();
    this.#edges.dispose();
  }
}
