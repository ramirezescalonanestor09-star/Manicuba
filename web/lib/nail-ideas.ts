// "Juega con ideas": disenos de unas generados al azar a partir de los gustos de la clienta.
// Todo ocurre en el telefono; el servidor solo recibe la imagen si ella decide pedirlo.

export type NailKind = 'liso' | 'french' | 'ombre' | 'brillo' | 'flores' | 'lineas' | 'marmol' | 'puntos';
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
  { id: 'brillo', label: 'Brillo' },
  { id: 'flores', label: 'Flores' },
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

const NUDE = '#E2BEAC';
const FRENCH_BASE = '#F6DAD3';
const NEUTRALS = ['#FAF6F2', '#D9B45A', '#C9CCD6', '#26262C'];

export function makeIdea(prefs: IdeaPrefs, seed: number): NailIdea {
  const r = rng(seed);
  const all = COLORS.map((c) => c.hex);
  // Con gustos elegidos, casi siempre se respetan; a veces entra un neutro para dar contraste.
  const colors = prefs.colors.length ? [...prefs.colors] : [pick(r, all), pick(r, all)];
  if (colors.length === 1 || r() < 0.35) colors.push(pick(r, NEUTRALS));
  const kinds = prefs.kinds.length ? prefs.kinds : KINDS.map((k) => k.id);

  const main = pick(r, colors);
  const second = pick(r, colors.filter((c) => c !== main).length ? colors.filter((c) => c !== main) : NEUTRALS);
  const mainKind = pick(r, kinds);
  const otherKind = pick(r, kinds);

  const paint = (kind: NailKind, base: string, accent: string): NailPaint =>
    kind === 'french' ? { kind, base: FRENCH_BASE, accent: base === NUDE ? accent : base } : { kind, base, accent };

  const a = paint(mainKind, main, second);
  const b = paint(otherKind === mainKind ? 'liso' : otherKind, r() < 0.5 ? second : main, r() < 0.5 ? main : second);
  const layout = r();
  let nails: NailPaint[];
  if (layout < 0.3) nails = [a, a, a, a, a]; // todas iguales
  else if (layout < 0.65) nails = [a, b, a, a, a]; // acento en el anular
  else if (layout < 0.85) nails = [a, b, a, b, a]; // alternadas
  else nails = [b, a, b, a, b];

  return {
    seed,
    shape: prefs.shape ?? pick(r, SHAPES).id,
    length: prefs.length ?? pick(r, LENGTHS).id,
    skin: prefs.skin,
    nails,
  };
}

const colorName = (hex: string) => COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? 'color';
const KIND_TEXT: Record<NailKind, (p: NailPaint) => string> = {
  liso: (p) => `${colorName(p.base)} liso`,
  french: (p) => `french con punta en ${colorName(p.accent)}`,
  ombre: (p) => `degradado de ${colorName(p.accent)} a ${colorName(p.base)}`,
  brillo: (p) => `${colorName(p.base)} con brillo ${colorName(p.accent)}`,
  flores: (p) => `${colorName(p.base)} con flores en ${colorName(p.accent)}`,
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
