// "Juega con ideas": disenos de unas generados al azar a partir de los gustos de la clienta.
// Todo ocurre en el telefono; el servidor solo recibe la imagen si ella decide pedirlo.

export type NailKind =
  | 'liso' | 'french' | 'ombre' | 'aura' | 'brillo' | 'flores' | 'hojas' | 'corazones'
  | 'estrellas' | 'ondas' | 'lineas' | 'marmol' | 'puntos';
export type NailShape = 'almendra' | 'cuadrada' | 'redonda' | 'stiletto';
export type NailLength = 'cortas' | 'medias' | 'largas';

export interface NailPaint {
  kind: NailKind;
  base: string;
  accent: string;
}

export interface NailIdea {
  seed: number;
  shape: NailShape;
  length: NailLength;
  skin: string;
  nails: NailPaint[]; // 5, de menique a pulgar
}

export interface IdeaPrefs {
  colors: string[]; // hex; vacio = sorprendeme
  kinds: NailKind[]; // vacio = cualquiera
  shape: NailShape | null;
  length: NailLength | null;
  skin: string;
}

export const COLORS: Array<{ name: string; hex: string }> = [
  { name: 'rojo', hex: '#B3182C' },
  { name: 'vino', hex: '#6E1430' },
  { name: 'rosa palo', hex: '#F2C4CE' },
  { name: 'fucsia', hex: '#E0327A' },
  { name: 'coral', hex: '#F27A5E' },
  { name: 'nude', hex: '#E2BEAC' },
  { name: 'blanco', hex: '#FAF6F2' },
  { name: 'negro', hex: '#26262C' },
  { name: 'azul noche', hex: '#182456' },
  { name: 'celeste', hex: '#A9CFF2' },
  { name: 'lila', hex: '#C9A7E8' },
  { name: 'esmeralda', hex: '#145C3C' },
  { name: 'menta', hex: '#BFE8D6' },
  { name: 'dorado', hex: '#D9B45A' },
  { name: 'plateado', hex: '#C9CCD6' },
  { name: 'amarillo', hex: '#F7DC6F' },
];

export const KINDS: Array<{ id: NailKind; label: string }> = [
  { id: 'liso', label: 'Liso' },
  { id: 'french', label: 'French' },
  { id: 'ombre', label: 'Degradado' },
  { id: 'aura', label: 'Aura' },
  { id: 'brillo', label: 'Brillo' },
  { id: 'flores', label: 'Flores' },
  { id: 'hojas', label: 'Hojas' },
  { id: 'corazones', label: 'Corazones' },
  { id: 'estrellas', label: 'Destellos' },
  { id: 'ondas', label: 'Ondas' },
  { id: 'lineas', label: 'Lineas' },
  { id: 'marmol', label: 'Marmol' },
  { id: 'puntos', label: 'Puntos' },
];

export const SHAPES: Array<{ id: NailShape; label: string }> = [
  { id: 'almendra', label: 'Almendra' },
  { id: 'cuadrada', label: 'Cuadrada' },
  { id: 'redonda', label: 'Redonda' },
  { id: 'stiletto', label: 'Stiletto' },
];

export const LENGTHS: Array<{ id: NailLength; label: string }> = [
  { id: 'cortas', label: 'Cortas' },
  { id: 'medias', label: 'Medias' },
  { id: 'largas', label: 'Largas' },
];

export const SKINS = ['#F0CDB4', '#E8BEA0', '#D6A582', '#BE8C69', '#8E5E42'];

/** Generador con semilla: la misma idea se dibuja siempre igual. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length)];

const C = Object.fromEntries(COLORS.map((c) => [c.name, c.hex])) as Record<string, string>;
const FRENCH_BASE = '#F6DAD3';

// Combinaciones que funcionan en una manicura real. De aqui salen "Sorprendeme" y los
// colores de compania cuando la clienta elige uno solo. Gris y negro solo aparecen en
// combinaciones pensadas para ellos, nunca como relleno.
const PALETTES: string[][] = [
  ['rosa palo', 'blanco', 'dorado'],
  ['rojo', 'blanco', 'dorado'],
  ['vino', 'nude', 'dorado'],
  ['fucsia', 'rosa palo', 'blanco'],
  ['coral', 'blanco', 'dorado'],
  ['nude', 'blanco', 'dorado'],
  ['azul noche', 'celeste', 'plateado'],
  ['celeste', 'blanco', 'lila'],
  ['lila', 'rosa palo', 'blanco'],
  ['esmeralda', 'nude', 'dorado'],
  ['menta', 'blanco', 'dorado'],
  ['amarillo', 'blanco', 'celeste'],
  ['coral', 'amarillo', 'blanco'],
  ['negro', 'dorado', 'blanco'],
  ['negro', 'rojo', 'blanco'],
].map((names) => names.map((n) => C[n]));

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Distancia entre dos colores: por debajo de ~110 un dibujo no se distingue del fondo. */
function distance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** Color para dibujar encima de `base` que se vea bien: uno de la paleta o blanco/vino. */
function visibleOn(base: string, options: string[], r: () => number): string {
  const ok = options.filter((c) => distance(c, base) >= 110);
  if (ok.length) return pick(r, ok);
  return [C['blanco'], C['dorado'], C['vino']].find((c) => distance(c, base) >= 110) ?? C['blanco'];
}

const PLAIN: NailKind[] = ['liso', 'french', 'ombre', 'aura'];
const ART: NailKind[] = ['brillo', 'flores', 'hojas', 'corazones', 'estrellas', 'ondas', 'lineas', 'marmol', 'puntos'];

function paletteFor(prefs: IdeaPrefs, r: () => number): string[] {
  if (!prefs.colors.length) return pick(r, PALETTES);
  if (prefs.colors.length >= 2) return prefs.colors;
  // Un solo color: se acompana con los de una combinacion que lo incluya.
  const mine = prefs.colors[0];
  const matches = PALETTES.filter((p) => p.includes(mine));
  const partners = matches.length ? pick(r, matches).filter((c) => c !== mine) : [C['blanco'], C['dorado']];
  return [mine, ...partners];
}

export function makeIdea(prefs: IdeaPrefs, seed: number): NailIdea {
  const r = rng(seed);
  const palette = paletteFor(prefs, r);
  // El primer color manda; los demas acompanan.
  const main = prefs.colors.length >= 2 ? pick(r, palette) : palette[0];
  const others = palette.filter((c) => c !== main);

  const wanted = prefs.kinds.length ? prefs.kinds : null;
  const plains = wanted ? wanted.filter((k) => PLAIN.includes(k)) : PLAIN;
  const arts = wanted ? wanted.filter((k) => ART.includes(k)) : ART;
  const plainKind: NailKind = plains.length ? pick(r, plains) : 'liso';
  const artKind: NailKind = arts.length ? pick(r, arts) : pick(r, plains.length > 1 ? plains.filter((k) => k !== plainKind) : plains);

  const paint = (kind: NailKind, base: string): NailPaint => {
    if (kind === 'french') return { kind, base: FRENCH_BASE, accent: visibleOn(FRENCH_BASE, [base, ...others], r) };
    if (kind === 'ombre' || kind === 'aura') {
      // Degradados: suaves, de un color claro al principal.
      // El fondo del degradado es siempre claro y calido: nunca gris ni negro.
      const soft = others.filter((c) => distance(c, base) >= 60 && luminance(c) > 0.7 && c !== C['plateado']);
      return { kind, base: soft.length ? pick(r, soft) : C['blanco'], accent: base };
    }
    return { kind, base, accent: visibleOn(base, others, r) };
  };

  const plain = paint(plainKind, main);
  // La una decorada va sobre el color principal o sobre uno de compania claro.
  const artBase = r() < 0.6 || !others.length ? main : pick(r, others);
  const art = paint(artKind, artBase);

  const layout = r();
  let nails: NailPaint[];
  if (!arts.length && plains.length <= 1) nails = [plain, plain, plain, plain, plain];
  else if (layout < 0.35) nails = [plain, art, plain, plain, plain]; // acento en el anular
  else if (layout < 0.65) nails = [plain, art, plain, art, plain]; // dos acentos
  else if (layout < 0.8) nails = [art, plain, art, plain, art]; // alternadas
  else if (layout < 0.92) nails = [art, art, art, art, art]; // todas decoradas
  else nails = [plain, plain, plain, plain, plain];

  return {
    seed,
    shape: prefs.shape ?? pick(r, SHAPES).id,
    length: prefs.length ?? pick(r, LENGTHS).id,
    skin: prefs.skin,
    nails,
  };
}

const colorName = (hex: string) =>
  hex === FRENCH_BASE ? 'rosa natural' : (COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'color');
const KIND_TEXT: Record<NailKind, (p: NailPaint) => string> = {
  liso: (p) => `${colorName(p.base)} liso`,
  french: (p) => `french con punta en ${colorName(p.accent)}`,
  ombre: (p) => `degradado de ${colorName(p.accent)} a ${colorName(p.base)}`,
  aura: (p) => `efecto aura en ${colorName(p.accent)} sobre ${colorName(p.base)}`,
  brillo: (p) => `${colorName(p.base)} con brillo ${colorName(p.accent)}`,
  flores: (p) => `${colorName(p.base)} con flores en ${colorName(p.accent)}`,
  hojas: (p) => `${colorName(p.base)} con hojas en ${colorName(p.accent)}`,
  corazones: (p) => `${colorName(p.base)} con corazones en ${colorName(p.accent)}`,
  estrellas: (p) => `${colorName(p.base)} con destellos en ${colorName(p.accent)}`,
  ondas: (p) => `${colorName(p.base)} con ondas en ${colorName(p.accent)}`,
  lineas: (p) => `${colorName(p.base)} con lineas en ${colorName(p.accent)}`,
  marmol: (p) => `efecto marmol en ${colorName(p.base)} y ${colorName(p.accent)}`,
  puntos: (p) => `${colorName(p.base)} con puntos en ${colorName(p.accent)}`,
};

/** Texto para la manicuri: que se ve en la idea, en palabras. */
export function describeIdea(idea: NailIdea): string {
  const texts = idea.nails.map((p) => KIND_TEXT[p.kind](p));
  const counts = new Map<string, number>();
  texts.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
  const sorted = [...counts.entries()].sort((x, y) => y[1] - x[1]);
  const [mainText] = sorted[0];
  const rest = sorted.slice(1).map(([t]) => t);
  const accent = rest.length
    ? `, ${counts.get(rest[0]) === 1 ? 'y una de acento en' : 'alternadas con'} ${rest.join(' y ')}`
    : ' en todas las unas';
  return `Me gusta esta idea: ${mainText}${accent}. Forma ${idea.shape}, ${idea.length}.`;
}

// --- Ideas guardadas y paso de la idea elegida al formulario -----------------

const SAVED = 'manicuba.ideas';
const PENDING = 'manicuba.idea.pending';

export function getSavedIdeas(): NailIdea[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(SAVED) || '[]');
    return Array.isArray(list) ? list.filter((i) => i && Array.isArray(i.nails) && i.nails.length === 5) : [];
  } catch {
    return [];
  }
}

export function toggleSavedIdea(idea: NailIdea): NailIdea[] {
  const list = getSavedIdeas();
  const next = list.some((i) => i.seed === idea.seed)
    ? list.filter((i) => i.seed !== idea.seed)
    : [idea, ...list].slice(0, 12);
  try {
    window.localStorage.setItem(SAVED, JSON.stringify(next));
  } catch {
    /* sin almacenamiento: no se guardan */
  }
  return next;
}

export function setPendingIdea(image: string, text: string) {
  try {
    window.sessionStorage.setItem(PENDING, JSON.stringify({ image, text }));
  } catch {
    /* si no cabe, el formulario se abre sin la imagen */
  }
}

/** No se borra al leer: en desarrollo React monta dos veces y se perderia. */
export function takePendingIdea(): { image: string; text: string } | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING);
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.image === 'string' && typeof v.text === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** Convierte el dibujo (SVG) en una foto JPEG para adjuntarla a la solicitud. */
export async function svgToJpeg(svg: SVGSVGElement, size = 900): Promise<string> {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  await new Promise<void>((ok, fail) => {
    img.onload = () => ok();
    img.onerror = () => fail(new Error('No se pudo preparar la imagen'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar la imagen');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  return canvas.toDataURL('image/jpeg', 0.88);
}
