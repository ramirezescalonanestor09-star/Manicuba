// Paletas de marca que la manicuri elige para la app de su salon.
// Las claves coinciden con BrandTheme en server/apps/tenants/models.py.

type RGB = [number, number, number];

export interface BrandTheme {
  key: string;
  label: string;
  primary: RGB;
  accent: RGB;
}

export const BRAND_THEMES: BrandTheme[] = [
  { key: 'rosa', label: 'Rosa', primary: [236, 79, 122], accent: [168, 80, 211] },
  { key: 'turquesa', label: 'Turquesa', primary: [14, 154, 160], accent: [47, 111, 214] },
  { key: 'coral', label: 'Coral', primary: [232, 108, 56], accent: [210, 69, 106] },
  { key: 'violeta', label: 'Violeta', primary: [124, 77, 219], accent: [214, 79, 160] },
  { key: 'esmeralda', label: 'Esmeralda', primary: [16, 140, 100], accent: [22, 130, 170] },
  { key: 'vino', label: 'Vino', primary: [150, 36, 80], accent: [200, 120, 60] },
];

export function brandTheme(key: string | null | undefined): BrandTheme {
  return BRAND_THEMES.find((t) => t.key === key) ?? BRAND_THEMES[0];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
}

export function hex(c: RGB): string {
  return '#' + c.map((n) => n.toString(16).padStart(2, '0')).join('');
}

const WHITE: RGB = [255, 255, 255];
const DARK_BG: RGB = [17, 12, 23];
const vars = (c: RGB) => c.join(' ');

/** CSS que sustituye los colores de la app por los del salon, en claro y en oscuro. */
export function brandCss(key: string | null | undefined): string {
  const t = brandTheme(key);
  const light = [
    `--primary:${vars(t.primary)}`,
    `--primary-soft:${vars(mix(t.primary, WHITE, 0.86))}`,
    `--accent:${vars(t.accent)}`,
    `--accent-soft:${vars(mix(t.accent, WHITE, 0.88))}`,
    `--ring:${vars(t.primary)}`,
    `--shadow-color:${vars(mix(t.primary, [0, 0, 0], 0.15))}`,
  ].join(';');
  const dark = [
    `--primary:${vars(mix(t.primary, WHITE, 0.28))}`,
    `--primary-soft:${vars(mix(t.primary, DARK_BG, 0.72))}`,
    `--accent:${vars(mix(t.accent, WHITE, 0.3))}`,
    `--accent-soft:${vars(mix(t.accent, DARK_BG, 0.74))}`,
    `--ring:${vars(mix(t.primary, WHITE, 0.28))}`,
    `--shadow-color:0 0 0`,
  ].join(';');
  return `:root{${light}}.dark{${dark}}`;
}
