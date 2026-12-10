/**
 * Scans 3D, de deux sortes.
 *
 * Un lieu reconstruit en « gaussian splats » à partir d'une vidéo, calé sur le
 * relief LiDAR et dessiné dans la carte : un fichier de splats exprimé dans le
 * repère du viewer (x = est, y = altitude, z = −nord, en mètres) autour d'un
 * point d'ancrage donné en Lambert 2008.
 *
 * Ou un objet relevé de près — maillage texturé glTF, tel qu'en exporte une
 * application de scan — signalé sur la carte et examiné dans sa propre
 * visionneuse. Quand il a aussi des splats, c'est le même relevé posé à sa place
 * dans la carte : toucher son marqueur l'y dessine, le toucher de nouveau ouvre
 * la visionneuse.
 *
 * Les images d'origine viennent de vidéos publiées sous licence libre : chaque
 * scan porte le crédit de son auteur, affiché partout où le scan l'est.
 */

import { isTranslations, type Translations } from './localized.ts';
import { isClip, type ScanClip } from './clips.ts';

export interface Scan {
  id: string;
  name: string;
  /** Point d'ancrage, en Lambert 2008. */
  x: number;
  y: number;
  /** Adresse du fichier de splats, pour un lieu dessiné dans la carte. */
  splats?: string;
  /** Adresse du maillage glTF (.glb), pour un objet ouvert dans la visionneuse. */
  mesh?: string;
  /**
   * L'objet est un équipement de survie (défibrillateur…) : il est signalé sur son propre
   * calque, que l'on doit pouvoir trouver sans le chercher parmi les autres objets.
   */
  survival?: SurvivalKind;
  /** L'objet est là pour s'amuser (borne d'arcade…) : il a lui aussi son calque. */
  fun?: FunKind;
  /** L'objet est une œuvre d'art de rue (fresque, lettrage, détail peint…) : elle aussi sur son calque. */
  art?: ArtKind;
  /** L'objet relève d'un projet soutenu par un pouvoir public — la Wallonie : il a son calque, lui aussi. */
  backed?: BackedBy;
  /**
   * Où la balade au sol commence dans ce lieu, en Lambert 2008, et vers où l'on regarde en
   * arrivant (cap en degrés) ; à défaut, à son ancrage, dans le cap de la carte.
   */
  walk?: { x: number; y: number; azimuth?: number };
  /**
   * Le lieu est reconstruit d'une visite filmée à pied (intérieurs, lieux abandonnés) : il ne se voit que d'où la
   * caméra est passée. Adresse du trajet de la caméra ; la balade y est contrainte — avancer et reculer le long du
   * trajet, le regard seul est libre (voir `WalkRoute`).
   */
  route?: string;
  /**
   * Le lieu n'est pas filmé mais tracé : des splats fabriqués à partir de données (un réseau routier…),
   * à l'échelle du territoire. Ses positions demandent toute la précision disponible, il descend se
   * poser sur le relief à son arrivée, et l'on ne s'y promène pas à pied.
   */
  trace?: boolean;
  /**
   * Plus grande étendue du lieu au sol, en mètres, quand elle est petite : en dessous de
   * `WALKABLE_SPAN`, il n'y a pas la place de s'y promener et la visite n'est pas proposée.
   */
  span?: number;
  /**
   * Le lieu est une image du sol : des prises de vue faites à la verticale, redressées et posées sur le
   * relief, une tache plate par case. Elle a son propre calque, « Ortho drone », et l'on ne s'y promène pas.
   */
  orthophoto?: boolean;
  /**
   * Le lieu est un nuage de points : ceux que la reconstruction a retrouvés dans les images, avant
   * d'en faire des gaussian splats. Il a son calque, « Nuages de points ».
   */
  cloud?: boolean;
  /**
   * Année des images dont le lieu est reconstruit, quand elles sont anciennes : tant qu'il est sélectionné,
   * la carte montre autour de lui le relief et la photo aérienne les plus proches de cette année-là.
   */
  year?: number;
  /**
   * Le lieu se regarde au centimètre : un objet relevé de près, aux taches de quelques millimètres. Le viewer
   * garde alors ses positions en pleine précision, au lieu de l'encodage compact (demi-précision : à 80 m
   * d'altitude, un pas de 6 cm, qui découpe un objet en tranches horizontales).
   */
  fine?: boolean;
  /**
   * Ce que l'on peut taper dans la recherche pour trouver ce lieu et y descendre en visite (le sujet d'une fresque,
   * un surnom…), quand son nom ne le dit pas.
   */
  search?: string[];
  /** Le même relevé en haute définition, quand il existe : c'est le réglage de l'application qui choisit. */
  hd?: { splats: string; more?: string[] };
  /**
   * Suite du relevé, quand il pèse plus qu'un seul fichier ne peut porter : `splats` donne l'essentiel du lieu,
   * ces fichiers y ajoutent le détail, l'un après l'autre.
   */
  more?: string[];
  /**
   * Aperçu du relevé : le même lieu en dix fois moins de splats. Il s'affiche en premier, le temps que le
   * fichier complet arrive, puis lui cède la place.
   */
  preview?: string;
  /**
   * Version légère du relevé, pour les téléphones : environ 350 000 splats (6 à 7 Mo), là où la version standard
   * en a près d'un million. Elle remplace la standard sur un appareil de poche, sauf si le visiteur demande la haute.
   */
  light?: string;
  /**
   * Où poser le marqueur, quand ce n'est pas sur l'ancrage : plusieurs relevés d'un même lieu
   * (volume, orthophoto, nuage de points) ont le même ancrage, et leurs marqueurs se recouvriraient.
   */
  marker?: { x: number; y: number };
  /**
   * Le fichier de splats est un arbre de détail découpé en blocs (`.rad` de Spark, fabriqué par `build-lod
   * --rad-chunked`) : il est diffusé en continu — une version grossière tout de suite, le détail autour de la vue
   * ensuite —, sans aperçu ni apparition animée.
   */
  paged?: boolean;
  /**
   * Le lieu n'est proposé nulle part — ni marqueur, ni liste, ni crédits — : seul un lien direct (`sel=scans:<id>`)
   * l'ouvre. Pour un essai publié sans être annoncé.
   */
  unlisted?: boolean;
  /**
   * Altitude du sol de l'objet, en mètres, quand il n'est pas sur le relief : une pièce filmée à un étage. Son
   * marqueur est posé à cette hauteur, et non sur le relief LiDAR, qui en donne le toit.
   */
  altitude?: number;
  /**
   * Finesses plus grossières d'un tracé : chacune remplace la précédente quand la vue s'éloigne
   * au-delà de `beyond` mètres, pour que le tracé reste lisible de loin.
   */
  levels?: { splats: string; beyond: number; width?: number }[];
  /**
   * Demi-largeur du trait d'un tracé tel qu'il est fabriqué, en mètres (pour le fichier principal, et `width`
   * de chaque finesse) : le viewer s'en sert pour garder au trait la même épaisseur à l'écran quand la vue recule.
   */
  width?: number;
  /** Noms à poser le long d'un tracé (le numéro d'une route), en Lambert 2008 ; `rank` : les plus importants d'abord. */
  labels?: { text: string; x: number; y: number; rank: number }[];
  /** Ce que disent les couleurs d'un tracé : une ligne par couleur, montrée dans sa fiche. */
  legend?: { label: string; colour: string }[];
  /** Séquences de la vidéo d'origine, replacées dans le lieu là où la caméra les a tournées. */
  clips?: ScanClip[];
  /** Ce qu'il y a à savoir de l'objet ou du lieu, en une phrase ou deux : affiché dans sa visionneuse ou sa fiche. */
  note?: string;
  /** Un lien qui termine la note (l'auteur d'une œuvre, son site), ouvert dans un nouvel onglet. */
  link?: { label: string; url: string };
  /** Photos de l'objet tel qu'on le trouve sur place, consultées dans sa visionneuse. */
  photos?: ScanPhoto[];
  /** Auteur et licence des images d'origine. */
  credit: ScanCredit;
  /** Traductions des textes ci-dessus (voir domain/localized.ts). */
  i18n?: Translations;
  /** Cadrage d'ouverture ; à défaut, la caméra se place au-dessus de l'ancrage. */
  view?: ScanView;
}

export interface ScanCredit {
  /** Traductions des textes ci-dessus (voir domain/localized.ts). */
  i18n?: Translations;
  author: string;
  /** Titre de la vidéo d'origine. */
  title: string;
  /** Page où la vidéo et sa licence sont publiées. */
  url: string;
  /** Licence, en abrégé (« CC BY »). */
  licence: string;
  /** Compte Instagram de l'auteur, montré par une icône à côté de son nom. */
  instagram?: string;
}

export interface ScanPhoto {
  /** Traductions des textes ci-dessus (voir domain/localized.ts). */
  i18n?: Translations;
  /** Adresse de la photo, servie par le site. */
  src: string;
  /** Vignette de la même photo ; à défaut, la photo elle-même en tient lieu. */
  thumb?: string;
  /** Ce que la photo montre, en une phrase : c'est aussi son texte de remplacement. */
  caption?: string;
}

export interface ScanView {
  /** Point visé, en Lambert 2008. */
  x: number;
  y: number;
  /** Hauteur de la caméra au-dessus du point visé, en mètres. */
  height: number;
  /** Cap de la vue, en degrés. */
  azimuth: number;
  /**
   * Amplitude de l'orbite d'ouverture, en degrés. Un lieu filmé d'un seul côté
   * n'est net que de ce côté : l'orbite s'arrête avant d'en montrer l'envers.
   * Le signe donne le sens : positif, le cap décroît ; négatif, il croît.
   * À défaut, la caméra tourne jusqu'au premier geste du visiteur.
   */
  sweep?: number;
}

export const SCAN_MANIFEST = '/scans/index.json';

/**
 * Noms donnés au visiteur. Le code dit « scan » ; à l'écran on distingue deux
 * choses, chacune avec son calque : l'imagerie aérienne — un lieu filmé au drone
 * et reconstruit en volume dans la carte — et les objets scannés, relevés de près
 * et examinés dans leur visionneuse. Ce sont des clefs de traduction (`src/i18n`) : l'interface les résout.
 */
export const AERIAL_LABEL = 'layer.aerial';
export const OBJECTS_LABEL = 'layer.objects';
export const SURVIVAL_LABEL = 'layer.survival';
export const FUN_LABEL = 'layer.fun';
export const ART_LABEL = 'layer.art';
export const BACKED_LABEL = 'layer.backed';
export const ORTHO_LABEL = 'layer.ortho';
export const CLOUD_LABEL = 'layer.clouds';

/** Équipements de survie reconnus, et le nom de chacun à l'écran. */
export const SURVIVAL_KINDS = { defibrillator: 'Défibrillateur' } as const;
export type SurvivalKind = keyof typeof SURVIVAL_KINDS;

/** Objets de loisir reconnus, et le nom de chacun à l'écran. */
export const FUN_KINDS = { arcade: 'Borne d’arcade' } as const;
export type FunKind = keyof typeof FUN_KINDS;

/** Soutiens reconnus, et le nom de chacun à l'écran. */
export const BACKERS = { wallonie: 'Projet soutenu par la Wallonie' } as const;
export type BackedBy = keyof typeof BACKERS;

/** Genres d'art reconnus, et le nom de chacun à l'écran. */
export const ART_KINDS = { street: 'Art de rue' } as const;
export type ArtKind = keyof typeof ART_KINDS;

/** Hauteur de survol à l'ouverture d'un scan sans cadrage propre. */
export const SCAN_HEIGHT = 110;

/** Une liste d'adresses du site, ou rien. */
const isSiteList = (value: unknown): boolean =>
  value === undefined || (Array.isArray(value) && value.every((item) => typeof item === 'string' && /^\/(?!\/)/.test(item)));

const isScan = (value: unknown): value is Scan => {
  const scan = value as Partial<Scan> | null;
  return typeof scan === 'object' && scan !== null
    && typeof scan.id === 'string' && typeof scan.name === 'string'
    && Number.isFinite(scan.x) && Number.isFinite(scan.y)
    // un lieu a ses splats, un objet son maillage ; un objet relevé de près peut aussi être posé dans la carte, et a les deux
    && (typeof scan.splats === 'string' || typeof scan.mesh === 'string') && isCredit(scan.credit)
    && isTranslations(scan.i18n) && isTranslations(scan.credit.i18n)
    && (scan.view === undefined || isView(scan.view))
    // une séquence filmée se replace dans un lieu, pas autour d'un objet
    && (scan.clips === undefined || (typeof scan.splats === 'string' && Array.isArray(scan.clips) && scan.clips.every(isClip)))
    // on ne se promène que dans un lieu
    && (scan.walk === undefined || (typeof scan.splats === 'string' && Number.isFinite(scan.walk?.x) && Number.isFinite(scan.walk?.y)
      && (scan.walk?.azimuth === undefined || Number.isFinite(scan.walk.azimuth))))
    && (scan.note === undefined || typeof scan.note === 'string')
    && (scan.link === undefined || (typeof scan.link?.label === 'string' && scan.link.label.length > 0 && typeof scan.link.url === 'string' && /^https:\/\//.test(scan.link.url)))
    && (scan.year === undefined || (typeof scan.splats === 'string' && Number.isInteger(scan.year) && scan.year >= 1900 && scan.year <= 2100))
    && (scan.trace === undefined || (typeof scan.splats === 'string' && typeof scan.trace === 'boolean'))
    && (scan.span === undefined || (typeof scan.splats === 'string' && Number.isFinite(scan.span) && scan.span > 0))
    // le trajet d'une visite à pied : une adresse du site, comme les fichiers du lieu
    && (scan.route === undefined || (typeof scan.splats === 'string' && typeof scan.route === 'string' && /^\/(?!\/)/.test(scan.route)))
    && (scan.fine === undefined || (typeof scan.splats === 'string' && typeof scan.fine === 'boolean'))
    // des mots qui mènent à une visite : il faut un lieu dessiné dans la carte
    && (scan.search === undefined || (typeof scan.splats === 'string' && Array.isArray(scan.search) && scan.search.length > 0
      && scan.search.every((term) => typeof term === 'string' && term.trim().length > 0)))
    && (scan.orthophoto === undefined || (typeof scan.splats === 'string' && typeof scan.orthophoto === 'boolean'))
    && (scan.hd === undefined || (typeof scan.splats === 'string' && typeof scan.hd?.splats === 'string' && /^\/(?!\/)/.test(scan.hd.splats) && isSiteList(scan.hd.more)))
    && (scan.more === undefined || (typeof scan.splats === 'string' && isSiteList(scan.more)))
    && (scan.preview === undefined || (typeof scan.splats === 'string' && typeof scan.preview === 'string' && /^\/(?!\/)/.test(scan.preview)))
    && (scan.light === undefined || (typeof scan.splats === 'string' && typeof scan.light === 'string' && /^\/(?!\/)/.test(scan.light)))
    && (scan.cloud === undefined || (typeof scan.splats === 'string' && typeof scan.cloud === 'boolean'))
    && (scan.marker === undefined || (Number.isFinite(scan.marker?.x) && Number.isFinite(scan.marker?.y)))
    && (scan.legend === undefined || (Array.isArray(scan.legend)
      && scan.legend.every((entry) => typeof entry?.label === 'string' && /^#[0-9a-f]{6}$/i.test(entry.colour ?? ''))))
    && (scan.labels === undefined || (scan.trace === true && Array.isArray(scan.labels)
      && scan.labels.every((label) => typeof label?.text === 'string' && [label.x, label.y, label.rank].every(Number.isFinite))))
    && (scan.width === undefined || (scan.trace === true && Number.isFinite(scan.width) && scan.width > 0))
    && (scan.levels === undefined || (scan.trace === true && Array.isArray(scan.levels)
      && scan.levels.every((level) => typeof level?.splats === 'string' && /^\/(?!\/)/.test(level.splats) && Number.isFinite(level.beyond) && level.beyond > 0
        && (level.width === undefined || (Number.isFinite(level.width) && level.width > 0)))))
    // des photos n'accompagnent qu'un objet : c'est sa visionneuse qui les montre
    && (scan.photos === undefined || (typeof scan.mesh === 'string' && Array.isArray(scan.photos) && scan.photos.every(isPhoto)))
    // un équipement de survie est toujours un objet, d'un genre connu
    && (scan.survival === undefined || (typeof scan.mesh === 'string' && scan.survival in SURVIVAL_KINDS))
    // de même un objet de loisir ; et un objet n'appartient qu'à une catégorie
    && (scan.fun === undefined || (typeof scan.mesh === 'string' && scan.fun in FUN_KINDS && scan.survival === undefined))
    && (scan.backed === undefined || (typeof scan.mesh === 'string' && scan.backed in BACKERS
      && scan.survival === undefined && scan.fun === undefined && scan.art === undefined))
    // une œuvre de rue est un objet relevé de près, ou un lieu filmé à pied (un mur peint) : seulement ses splats
    && (scan.art === undefined || ((typeof scan.mesh === 'string' || typeof scan.splats === 'string') && scan.art in ART_KINDS
      && scan.survival === undefined && scan.fun === undefined));
};

const isCredit = (value: unknown): value is ScanCredit => {
  const credit = value as Partial<ScanCredit> | null;
  return typeof credit === 'object' && credit !== null
    && [credit.author, credit.title, credit.url, credit.licence].every((field) => typeof field === 'string')
    && /^https:\/\//.test(credit.url!)
    && (credit.instagram === undefined || (typeof credit.instagram === 'string' && /^https:\/\/(www\.)?instagram\.com\/[\w.]+\/?$/.test(credit.instagram)));
};

/** Une photo vient du site lui-même : aucune adresse extérieure n'est chargée au nom du visiteur. */
const isPhoto = (value: unknown): value is ScanPhoto => {
  const photo = value as Partial<ScanPhoto> | null;
  const local = (path: unknown) => typeof path === 'string' && /^\/(?!\/)/.test(path);
  return typeof photo === 'object' && photo !== null && local(photo.src)
    && (photo.thumb === undefined || local(photo.thumb))
    && (photo.caption === undefined || typeof photo.caption === 'string');
};

/** Photos attachées à un objet ; aucune pour la plupart. */
export const scanPhotos = (scan: Scan): readonly ScanPhoto[] => scan.photos ?? [];

const isView = (value: unknown): value is ScanView => {
  const view = value as Partial<ScanView> | null;
  return typeof view === 'object' && view !== null
    && [view.x, view.y, view.height, view.azimuth].every(Number.isFinite)
    && (view.sweep === undefined || Number.isFinite(view.sweep));
};

/** Survol qui ouvre un scan : son cadrage s'il en a un, sinon l'aplomb de son ancrage. */
export const scanFlyover = (scan: Scan) => ({
  x: scan.view?.x ?? scan.x,
  y: scan.view?.y ?? scan.y,
  height: scan.view?.height ?? SCAN_HEIGHT,
  azimuth: scan.view?.azimuth,
  orbit: true,
  turns: scan.view?.sweep === undefined ? undefined : scan.view.sweep / 360,
  // un objet à un étage : l'orbite tourne à sa hauteur, pas sur le toit que le relief en donne
  ...(scan.altitude !== undefined ? { altitude: scan.altitude } : {}),
});

/** Point où la balade au sol commence dans un lieu, quand le visiteur n'en désigne pas un lui-même. */
export const walkStart = (scan: Scan): { x: number; y: number; azimuth?: number } => scan.walk ?? { x: scan.x, y: scan.y };

/** Étendue en dessous de laquelle un lieu est trop petit pour qu'on s'y promène. */
export const WALKABLE_SPAN = 30;

/** Peut-on se poser au sol dans ce lieu et s'y promener ? Ni dans un tracé, ni dans une image du sol, ni dans un lieu de quelques mètres. */
export const isWalkable = (scan: Scan): boolean =>
  scan.splats !== undefined && !scan.trace && !scan.orthophoto && !scan.cloud && (scan.span === undefined || scan.span >= WALKABLE_SPAN);

/**
 * Lieux de l'imagerie aérienne, dessinés dans la carte : filmés au drone et reconstruits en volume. Les objets
 * relevés de près n'en sont pas, même posés dans la carte : ils se dessinent quand on touche leur marqueur.
 */
export const placeScans = (scans: readonly Scan[]): Scan[] =>
  scans.filter((scan) => scan.splats !== undefined && scan.mesh === undefined && !scan.trace && !scan.orthophoto && !scan.cloud);

/** L'objet est aussi posé dans la carte, à sa place et à l'échelle : toucher son marqueur l'y dessine. */
export const isPlacedObject = (scan: Scan): boolean => scan.mesh !== undefined && scan.splats !== undefined;

/** Nuages de points du calque du même nom. */
export const cloudScans = (scans: readonly Scan[]): Scan[] => scans.filter((scan) => scan.splats !== undefined && scan.cloud === true);

/** Images du sol du calque « Ortho drone ». */
export const orthophotoScans = (scans: readonly Scan[]): Scan[] => scans.filter((scan) => scan.splats !== undefined && scan.orthophoto === true);

/** Tracés à l'échelle du territoire : ils ne sont pas des lieux filmés, et ont leur propre calque. */
export const traceScans = (scans: readonly Scan[]): Scan[] => scans.filter((scan) => scan.splats !== undefined && scan.trace === true);

/** L'objet est un équipement de survie, signalé sur son propre calque. */
export const isSurvivalScan = (scan: Scan): boolean => scan.survival !== undefined;

/** L'objet est là pour s'amuser, signalé sur son propre calque. */
export const isFunScan = (scan: Scan): boolean => scan.fun !== undefined;

/** L'objet relève d'un projet soutenu par la Wallonie, signalé sur son propre calque. */
export const isBackedScan = (scan: Scan): boolean => scan.backed !== undefined;

/** L'objet est une œuvre d'art de rue, signalée sur son propre calque. */
export const isArtScan = (scan: Scan): boolean => scan.art !== undefined;

/**
 * Une œuvre de rue qui n'est pas un objet mais un lieu (un mur peint filmé à pied, sans maillage) : elle se signale
 * dans le calque Street art, mais se dessine, se décrit et se visite comme un lieu de l'imagerie.
 */
export const isArtPlace = (scan: Scan): boolean => isArtScan(scan) && scan.mesh === undefined && scan.splats !== undefined;

/** Clef du nom du calque auquel un objet appartient : c'est ce que sa visionneuse annonce. */
export const objectLabel = (scan: Scan) =>
  (isSurvivalScan(scan) ? SURVIVAL_LABEL : isFunScan(scan) ? FUN_LABEL : isArtScan(scan) ? ART_LABEL : isBackedScan(scan) ? BACKED_LABEL : OBJECTS_LABEL);

/** Le scan est un objet, à examiner dans la visionneuse. */
export const isObjectScan = (scan: Scan): boolean => scan.mesh !== undefined;

/** Étendue d'un ensemble de scans : la plus grande distance entre deux d'entre eux, en mètres. */
export const scansSpread = (scans: readonly Scan[]): number =>
  Math.max(0, ...scans.flatMap((a) => scans.map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

/**
 * Survol qui défait un groupe de marqueurs : au-dessus de leur milieu, à une
 * hauteur où l'étendue du groupe occupe une bonne part de l'écran.
 */
export function fitFlyover(scans: readonly Scan[]) {
  const x = scans.reduce((sum, scan) => sum + scan.x, 0) / scans.length;
  const y = scans.reduce((sum, scan) => sum + scan.y, 0) / scans.length;
  return { x, y, height: Math.max(150, scansSpread(scans) * 1.1), orbit: false };
}

/**
 * Lecture tolérante du manifeste : toute entrée incomplète est écartée, ainsi que celles qui sont
 * mises de côté (`disabled`) — un relevé retiré le temps d'être refait, sans perdre sa description.
 */
/** Minuscules sans accents : la recherche ne tient compte ni des unes ni des autres. */
const foldTerm = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** Une visite trouvée par la recherche, et les mots qui l'ont trouvée (ce que le visiteur cherchait). */
export interface VisitMatch { scan: Scan; term: string }

/**
 * Les visites que la saisie désigne : chacun de ses mots doit se trouver dans l'un des mots de recherche d'un lieu.
 * Rien tant que la saisie est trop courte pour désigner quoi que ce soit.
 */
export const searchVisits = (scans: readonly Scan[], input: string): VisitMatch[] => {
  const words = foldTerm(input).split(/\s+/).filter(Boolean);
  if (words.join('').length < 3) return [];
  return scans.flatMap((scan) => {
    const term = scan.search?.find((candidate) => words.every((word) => foldTerm(candidate).includes(word)));
    return term ? [{ scan, term }] : [];
  });
};

export const parseScans = (manifest: unknown): Scan[] =>
  Array.isArray(manifest) ? manifest.filter((entry) => (entry as { disabled?: unknown } | null)?.disabled !== true).filter(isScan) : [];

/** Au-delà de cette distance de la vue, un relevé n'est pas téléchargé d'avance : on n'y sera pas de sitôt. */
export const PRELOAD_RADIUS = 3000;

/**
 * Relevés à télécharger d'avance, pour qu'ils s'affichent sans attente quand on y arrive : ceux qui sont
 * proches du point regardé, et seulement ceux-là. Un lieu à cinquante kilomètres coûterait ses mégaoctets
 * à un visiteur qui ne le verra peut-être jamais.
 */
export const scansWorthPreloading = <T extends { x: number; y: number }>(scans: readonly T[], at: { x: number; y: number }): T[] =>
  scans.filter((scan) => Math.hypot(scan.x - at.x, scan.y - at.y) <= PRELOAD_RADIUS);

/** Ordre de chargement : le relevé le plus proche du point regardé d'abord. */
export const nearestFirst = <T extends { x: number; y: number }>(scans: readonly T[], at: { x: number; y: number }): T[] =>
  [...scans].sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
