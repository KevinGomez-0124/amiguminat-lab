import type {
  AttachZone,
  CloseStyle,
  HairStrandsSpec,
  JoinType,
  LineStatus,
  LoopMode,
  ParsedPattern,
  ParsedPiece,
  ParsedRound,
  PieceConnection,
  PieceOrientation,
  PieceShapeMode,
  SculptingTie,
  StartStyle,
  StitchBodyType,
  StitchShaping,
  StitchType,
  StitchUnit,
  StuffingLevel,
  YarnColor,
} from '../types/amigurumi';

const MAX_RANGE_EXPANSION = 200;
const MAX_REPEAT_COUNT = 200;
const MAX_NESTING_DEPTH = 6;

const STITCH_SPECS: Record<
  Exclude<StitchType, 'am'>,
  {
    consumes: number;
    produces: number;
    heightFactor: number;
    yarnFactor: number;
    bodyType: StitchBodyType;
    shaping: StitchShaping;
  }
> = {
  pb: { consumes: 1, produces: 1, heightFactor: 1.0, yarnFactor: 1.0, bodyType: 'pb', shaping: 'normal' },
  aum: { consumes: 1, produces: 2, heightFactor: 1.0, yarnFactor: 1.0, bodyType: 'pb', shaping: 'inc' },
  aum3: { consumes: 1, produces: 3, heightFactor: 1.0, yarnFactor: 1.0, bodyType: 'pb', shaping: 'inc' },
  dism: { consumes: 2, produces: 1, heightFactor: 1.0, yarnFactor: 1.0, bodyType: 'pb', shaping: 'dec' },
  dism3: { consumes: 3, produces: 1, heightFactor: 1.0, yarnFactor: 1.0, bodyType: 'pb', shaping: 'dec' },
  pma: { consumes: 1, produces: 1, heightFactor: 1.48, yarnFactor: 1.35, bodyType: 'pma', shaping: 'normal' },
  pa: { consumes: 1, produces: 1, heightFactor: 1.98, yarnFactor: 1.75, bodyType: 'pa', shaping: 'normal' },
  dpa: { consumes: 1, produces: 1, heightFactor: 2.55, yarnFactor: 2.25, bodyType: 'dpa', shaping: 'normal' },
  tpa: { consumes: 1, produces: 1, heightFactor: 3.1, yarnFactor: 2.75, bodyType: 'tpa', shaping: 'normal' },
  pd: { consumes: 1, produces: 1, heightFactor: 0.42, yarnFactor: 0.65, bodyType: 'pd', shaping: 'normal' },
  cad: { consumes: 0, produces: 1, heightFactor: 0.62, yarnFactor: 0.55, bodyType: 'cad', shaping: 'chain' },
  bobble: { consumes: 1, produces: 1, heightFactor: 1.18, yarnFactor: 2.6, bodyType: 'bobble', shaping: 'bobble' },
  puff: { consumes: 1, produces: 1, heightFactor: 1.22, yarnFactor: 2.4, bodyType: 'puff', shaping: 'bobble' },
  fp: { consumes: 1, produces: 1, heightFactor: 1.08, yarnFactor: 1.35, bodyType: 'fp', shaping: 'normal' },
  bp: { consumes: 1, produces: 1, heightFactor: 1.04, yarnFactor: 1.35, bodyType: 'bp', shaping: 'normal' },
  cangrejo: { consumes: 1, produces: 1, heightFactor: 0.92, yarnFactor: 1.45, bodyType: 'cangrejo', shaping: 'normal' },
  picot: { consumes: 0, produces: 1, heightFactor: 1.32, yarnFactor: 1.75, bodyType: 'picot', shaping: 'chain' },
  abanico: { consumes: 1, produces: 5, heightFactor: 1.98, yarnFactor: 1.75, bodyType: 'pa', shaping: 'inc' },
  saltar: { consumes: 1, produces: 0, heightFactor: 0.0, yarnFactor: 0.0, bodyType: 'pb', shaping: 'normal' },
};

export const FALLBACK_COLORS: Record<string, { name: string; hex: string }> = {
  'gris claro': { name: 'Gris claro', hex: '#B2B7C0' },
  'gris oscuro': { name: 'Gris oscuro', hex: '#5E636A' },
  'azul oscuro': { name: 'Azul oscuro', hex: '#1F3557' },
  'azul marino': { name: 'Azul marino', hex: '#1F3557' },
  'azul claro': { name: 'Azul claro', hex: '#82BCE5' },
  'verde hoja': { name: 'Verde hoja', hex: '#4F8F45' },
  'verde oscuro': { name: 'Verde oscuro', hex: '#2E5E35' },
  'verde claro': { name: 'Verde claro', hex: '#95D5B2' },
  'verde menta': { name: 'Verde menta', hex: '#95D5B2' },
  'amarillo miel': { name: 'Amarillo miel', hex: '#E5A016' },
  'amarillo oro': { name: 'Amarillo oro', hex: '#E5A924' },
  'amarillo claro': { name: 'Amarillo claro', hex: '#FDE68A' },
  'rojo vivo': { name: 'Rojo vivo', hex: '#C61D23' },
  'cafe oscuro': { name: 'Café oscuro', hex: '#4A2C1A' },
  'cafe claro': { name: 'Café claro', hex: '#A6754B' },
  'rosa palo': { name: 'Rosa palo', hex: '#DFA3A0' },
  miel: { name: 'Miel', hex: '#E5A016' },
  mostaza: { name: 'Mostaza', hex: '#E5A924' },
  piel: { name: 'Piel', hex: '#F2C7A5' },
  carne: { name: 'Carne', hex: '#F2C7A5' },
  durazno: { name: 'Durazno', hex: '#F4B99B' },
  melocoton: { name: 'Melocotón', hex: '#F4B99B' },
  canela: { name: 'Canela', hex: '#B56B3A' },
  caramelo: { name: 'Caramelo', hex: '#B56B3A' },
  chocolate: { name: 'Chocolate', hex: '#4A2C1A' },
  arena: { name: 'Arena', hex: '#D9C09B' },
  fucsia: { name: 'Fucsia', hex: '#D83A7E' },
  vinotinto: { name: 'Vinotinto', hex: '#7A2034' },
  vino: { name: 'Vino', hex: '#7A2034' },
  amarillo: { name: 'Amarillo', hex: '#F5C842' },
  cafe: { name: 'Café', hex: '#7B4B2A' },
  marron: { name: 'Marrón', hex: '#7B4B2A' },
  blanco: { name: 'Blanco', hex: '#F9F4EC' },
  negro: { name: 'Negro', hex: '#1F1F22' },
  rosa: { name: 'Rosa', hex: '#F68C84' },
  rosado: { name: 'Rosado', hex: '#F68C84' },
  coral: { name: 'Coral', hex: '#F68C84' },
  rojo: { name: 'Rojo', hex: '#C41E24' },
  azul: { name: 'Azul', hex: '#4B83C3' },
  celeste: { name: 'Celeste', hex: '#88C9E8' },
  turquesa: { name: 'Turquesa', hex: '#42B3A6' },
  verde: { name: 'Verde', hex: '#63A368' },
  morado: { name: 'Morado', hex: '#8C6BB1' },
  lila: { name: 'Lila', hex: '#BBA2D8' },
  naranja: { name: 'Naranja', hex: '#EE8228' },
  gris: { name: 'Gris', hex: '#8F969C' },
  beige: { name: 'Beige', hex: '#DEC7A4' },
  crema: { name: 'Crema', hex: '#F5EAD6' },
};

const FALLBACK_COLOR_KEYS_DESC = Object.keys(FALLBACK_COLORS).sort((a, b) => b.length - a.length);

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function capitalizeColorName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Sin color';
  return cleaned
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function deterministicHex(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360;
  }
  const h = Math.abs(hash);
  const s = 56;
  const l = 60;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function resolveColor(rawName: string, palette: YarnColor[]): { name: string; hex: string } {
  const cleaned = rawName.trim().replace(/[.:;,]+$/, '').trim();
  const query = normalizeText(cleaned).replace(/\s+/g, ' ');
  if (!query) {
    const first = palette[0] ?? { name: 'Amarillo', hex: '#F5C842' };
    return { name: first.name, hex: first.hex };
  }

  // 1. Exact normalized match in editable palette
  const exact = palette.find((c) => normalizeText(c.name) === query || normalizeText(c.id) === query);
  if (exact) {
    return { name: exact.name, hex: exact.hex };
  }

  // 2. Exact match in Spanish color dictionary (preserves multi-word shades like "gris claro", "cafe claro")
  if (FALLBACK_COLORS[query]) {
    return FALLBACK_COLORS[query];
  }

  // 3. Longest-key-first match in dictionary before partial palette match
  for (const key of FALLBACK_COLOR_KEYS_DESC) {
    if (query.includes(key)) {
      return FALLBACK_COLORS[key];
    }
  }

  // 4. Partial match in editable palette
  const partial = palette.find((c) => {
    const norm = normalizeText(c.name);
    return norm.includes(query) || query.includes(norm);
  });
  if (partial) {
    return { name: partial.name, hex: partial.hex };
  }

  return {
    name: capitalizeColorName(cleaned),
    hex: deterministicHex(query),
  };
}

const EMOJI_COLOR_HINTS: Array<{ emoji: string; color: string }> = [
  { emoji: '🟠', color: 'naranja' },
  { emoji: '🟧', color: 'naranja' },
  { emoji: '🟡', color: 'amarillo' },
  { emoji: '🟨', color: 'amarillo' },
  { emoji: '🟢', color: 'verde' },
  { emoji: '🟩', color: 'verde' },
  { emoji: '🟤', color: 'café' },
  { emoji: '🟫', color: 'café' },
  { emoji: '⚪', color: 'blanco' },
  { emoji: '⬜', color: 'blanco' },
  { emoji: '⚫', color: 'negro' },
  { emoji: '⬛', color: 'negro' },
  { emoji: '🔴', color: 'rojo' },
  { emoji: '🟥', color: 'rojo' },
  { emoji: '🔵', color: 'azul' },
  { emoji: '🟦', color: 'azul' },
  { emoji: '🟣', color: 'morado' },
  { emoji: '🟪', color: 'morado' },
  { emoji: '🩷', color: 'rosa coral' },
];

function stripLeadingDecorations(rawLine: string): { text: string; emojiColorHint: string | null } {
  let text = rawLine.trim();
  let emojiColorHint: string | null = null;

  // Detect leading color circle or square emoji hint before stripping
  for (const hint of EMOJI_COLOR_HINTS) {
    if (text.startsWith(hint.emoji)) {
      emojiColorHint = hint.color;
      break;
    }
  }

  // Keep # or // comment lines intact
  if (text.startsWith('#') || text.startsWith('//')) {
    return { text, emojiColorHint: null };
  }

  // Strip leading keycap digits (1️⃣, 2️⃣, ...), emojis, variation selectors, bullets
  let prev = '';
  while (text !== prev) {
    prev = text;
    text = text
      .replace(/^\d+\uFE0F?\u20E3\s*/, '')
      .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, '')
      .replace(/^[•▪▸►‣⁃◦–—\-*]\s+/, '')
      .trim();
  }

  return { text, emojiColorHint };
}

function matchRibsDirective(line: string): number | null {
  const trimmed = line.trim();
  const patterns = [
    /^gajos\s*(?::\s*|\s+)(\d+)\s*$/i,
    /^esculpir\s*(?::\s*|\s+)(\d+)\s*(?:gajos?)?\s*$/i,
  ];
  for (const regex of patterns) {
    const m = trimmed.match(regex);
    if (m) {
      const value = Number(m[1]);
      if (Number.isNaN(value) || value <= 0) return 0;
      return Math.min(16, Math.max(4, value));
    }
  }
  return null;
}

function matchShapeDirective(line: string): PieceShapeMode | null {
  const m = line.trim().match(/^forma\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const val = normalizeText(m[1]).replace(/\s+/g, '-');
  if (val === 'normal' || val === '3d' || val === 'redonda') return 'normal';
  if (val === 'borde-aplanado' || val === 'borde-plano' || val === 'hombro-aplanado') {
    return 'borde-aplanado';
  }
  if (val === 'plana' || val === 'aplanada' || val === 'oreja') {
    return 'plana';
  }
  if (
    val === 'filas' ||
    val === 'ida-y-vuelta' ||
    val === 'plano-abierto' ||
    val === 'abierta' ||
    val === 'triangulo-plano'
  ) {
    return 'filas';
  }
  if (val === 'hoja' || val === 'hojita' || val === 'oval-cadena' || val === 'cadeneta-oval') {
    return 'hoja';
  }
  if (
    val === 'corona-floral' ||
    val === 'corona' ||
    val === 'petalos' ||
    val === 'girasol' ||
    val === 'aro-floral'
  ) {
    return 'corona-floral';
  }
  if (val === 'peluca' || val === 'cabello' || val === 'pelo' || val === 'mechones') {
    return 'peluca';
  }
  if (val === 'gafas' || val === 'lentes' || val === 'anteojos' || val === 'antifaz') {
    return 'gafas';
  }
  if (val === 'oval' || val === 'ovalada' || val === 'hocico') return 'oval';
  if (val === 'parche' || val === 'disco' || val === 'mancha') return 'parche';
  if (
    val === 'bufanda' ||
    val === 'chalina' ||
    val === 'collar' ||
    val === 'cinta' ||
    val === 'faja'
  ) {
    return 'bufanda';
  }
  return null;
}

function matchOrientationDirective(line: string): PieceOrientation | null {
  const m = line.trim().match(/^(?:sentido|eje|orientaci[oó]n)\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const val = normalizeText(m[1]).replace(/\s+/g, '-');
  if (
    val === 'arriba-abajo' ||
    val === 'top-down' ||
    val === 'invertido' ||
    val === 'invertida' ||
    val === 'de-arriba-a-abajo' ||
    val === 'de-arriba-abajo'
  ) {
    return 'arriba-abajo';
  }
  if (
    val === 'horizontal' ||
    val === 'hocico' ||
    val === 'desde-hocico' ||
    val === 'cabeza-hocico' ||
    val === 'acostado' ||
    val === 'acostada'
  ) {
    return 'horizontal';
  }
  if (
    val === 'abajo-arriba' ||
    val === 'vertical' ||
    val === 'normal' ||
    val === 'bottom-up' ||
    val === 'de-abajo-a-arriba'
  ) {
    return 'abajo-arriba';
  }
  return null;
}

function matchStuffingDirective(line: string): StuffingLevel | null {
  const m = line.trim().match(/^relleno\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const val = normalizeText(m[1]).replace(/\s+/g, '-');
  if (val === 'auto' || val === 'automatico') return 'auto';
  if (
    val === 'firme' ||
    val === 'alto' ||
    val === 'completo' ||
    val === 'duro' ||
    val === 'bien-relleno'
  ) {
    return 'firme';
  }
  if (
    val === 'ligero' ||
    val === 'suave' ||
    val === 'poco' ||
    val === 'poquito' ||
    val === 'medio'
  ) {
    return 'ligero';
  }
  if (
    val === 'sin-relleno' ||
    val === 'sin-rellenar' ||
    val === 'no' ||
    val === 'ninguno' ||
    val === 'vacio' ||
    val === 'nada' ||
    val === '0'
  ) {
    return 'sin-relleno';
  }
  return null;
}

function matchCloseStyleDirective(line: string): CloseStyle | null {
  const m = line.trim().match(/^cierre\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const val = normalizeText(m[1]).replace(/\s+/g, '-');
  if (val === 'auto' || val === 'automatico') return 'auto';
  if (
    val === 'doblado' ||
    val === 'doblar' ||
    val === 'plano' ||
    val === 'aplanado' ||
    val === 'juntos' ||
    val === 'doblar-y-cerrar'
  ) {
    return 'doblado';
  }
  if (val === 'anillo' || val === 'fruncido' || val === 'cerrado') return 'anillo';
  if (val === 'abierto' || val === 'sin-cerrar') return 'abierto';
  return null;
}

function matchBaseStyleDirective(line: string): StartStyle | null {
  const m = line.trim().match(/^base\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const val = normalizeText(m[1]).replace(/\s+/g, '-');
  if (val === 'auto' || val === 'automatico') return 'auto';
  if (
    val === 'cadena-oval' ||
    val === 'oval' ||
    val === 'ovalada' ||
    val === 'cadena' ||
    val === 'cadeneta'
  ) {
    return 'cadena-oval';
  }
  if (val === 'anillo' || val === 'am' || val === 'mr' || val === 'circular') {
    return 'anillo';
  }
  return null;
}

function matchSculptingTieDirective(line: string): SculptingTie | null {
  const m = line.trim().match(/^tensar\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;
  const body = normalizeText(m[1]).trim();
  const eyeMatch = body.match(
    /^ojos?\s*[,;:\s]+(?:r(?:onda)?|v(?:uelta)?)?\s*(\d+)\s*v?(?:\s*[,;:\s]+(\d+(?:\.\d+)?)\s*%?)?$/
  );
  if (eyeMatch) {
    const round = Math.max(1, Number(eyeMatch[1]));
    const rawPct = eyeMatch[2] ? Number(eyeMatch[2]) : 26;
    const ratio = Math.max(0.05, Math.min(0.65, rawPct > 1 ? rawPct / 100 : rawPct));
    return { kind: 'eyes', roundA: round, roundB: round, pullRatio: ratio, azimuthDeg: 28 };
  }
  const ringMatch = body.match(
    /^(?:r(?:onda)?|v(?:uelta)?)?\s*(\d+)\s*v?\s*[-–—a]\s*(?:r(?:onda)?|v(?:uelta)?)?\s*(\d+)\s*v?(?:\s*[,;:\s]+(\d+(?:\.\d+)?)\s*%?)?$/
  );
  if (ringMatch) {
    const roundA = Math.max(1, Number(ringMatch[1]));
    const roundB = Math.max(1, Number(ringMatch[2]));
    const rawPct = ringMatch[3] ? Number(ringMatch[3]) : 25;
    const ratio = Math.max(0.05, Math.min(0.65, rawPct > 1 ? rawPct / 100 : rawPct));
    return { kind: 'rings', roundA, roundB, pullRatio: ratio };
  }
  return null;
}

function matchProseStuffingHint(line: string): StuffingLevel | null {
  const norm = normalizeText(line);
  if (!norm) return null;
  if (/(?:sin\s+rellen(?:ar|o)|no\s+(?:se\s+)?rellen(?:a|ar)|dejar\s+sin\s+relleno)/.test(norm)) {
    return 'sin-relleno';
  }
  if (
    /(?:rellen(?:ar|o)\s+(?:liger(?:o|amente)|suave(?:mente)?|poquito|poco)|poco\s+relleno)/.test(
      norm
    )
  ) {
    return 'ligero';
  }
  if (/(?:rellen(?:ar|o)\s+(?:firme(?:mente)?|bien|bastante))/.test(norm)) {
    return 'firme';
  }
  return null;
}

function matchFoldCloseProse(line: string): boolean {
  const norm = normalizeText(line);
  if (!norm) return false;
  return /(?:dobla(?:r)?(?:\s+por\s+la\s+mitad)?\s+(?:y\s+)?(?:cierra|cerrar|teje(?:r)?|unir)|cerrar\s+(?:doblando|tomando\s+ambos\s+lados|juntando\s+ambos\s+lados|uniendo\s+ambos\s+lados)|dobla(?:r)?\s+el\s+borde\s+y\s+cerrar)/.test(
    norm
  );
}

function parseRowRangeToken(raw: string): [number, number] | null {
  const pNorm = normalizeText(raw).trim();
  const m = pNorm.match(
    /^(?:entre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?|carr\.?)\s*|(?:en\s+(?:la\s+)?)?(?:vueltas?|rondas?|filas?|carr\.?)\s*[:=]?\s*|v)?(\d+)\s*v?(?:\s*(?:[-–—]|y|a|al)\s*(?:la\s+)?(?:vuelta|ronda|fila|carr\.?)?\s*(\d+)\s*v?)?$/
  );
  if (!m) return null;
  const r1 = Number(m[1]);
  const r2 = m[2] ? Number(m[2]) : r1;
  if (r1 > 0 && r2 >= r1 && r2 <= 200) return [r1, r2];
  return null;
}

function parseStitchWidthFromText(norm: string): number | null {
  const patterns = [
    /(?:cubriendo|sobre|abarca(?:ndo)?|ancho\s*(?:de)?|de)\s+(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)\b/,
    /(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)\s+de\s+ancho\b/,
    /^(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)$/,
  ];
  for (const re of patterns) {
    const m = norm.match(re);
    if (m) {
      const val = Number(m[1]);
      if (val > 0 && val <= 40) return val;
    }
  }
  return null;
}

function matchEyesDirective(
  line: string
): { rowRange: [number, number]; separationStitches: number | null } | null {
  const norm = normalizeText(line);
  // Explicit: "Ojos: 10v-11v", "Ojos: 10v-11v, 6 pts", "Ojos: 10v, sep 6", "Ojos: 12-13"
  const explicit = norm.match(/^ojos?\s*(?::\s*|\s+)(.+)$/);
  if (explicit) {
    const body = explicit[1].trim();
    let rowRange: [number, number] | null = null;
    let separationStitches: number | null = null;

    const parts = body.split(/[,;|]/).map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      const sepMatch = part.match(
        /^(?:sep(?:aracion|arados?)?(?:\s+(?:por|de))?\s*[:=]?\s*)?(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)(?:\s+de\s+(?:separacion|distancia))?$/
      );
      const bareSepMatch = part.match(/^sep(?:aracion|arados?)?\s*[:=]?\s*(\d+(?:\.\d+)?)$/);
      if (sepMatch) {
        const val = Number(sepMatch[1]);
        if (val > 0 && val <= 40) separationStitches = val;
        continue;
      }
      if (bareSepMatch) {
        const val = Number(bareSepMatch[1]);
        if (val > 0 && val <= 40) separationStitches = val;
        continue;
      }
      const range = parseRowRangeToken(part);
      if (range && !rowRange) {
        rowRange = range;
      }
    }

    // Handle inline clause without comma: "Ojos: 10v-11v con 6 pts de separacion"
    if (!rowRange) {
      const inlineRange = body.match(
        /^(?:entre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?)?\s*)?(\d+)\s*v?(?:\s*(?:[-–—]|y|a|al)\s*(?:la\s+)?(?:vuelta|ronda|fila)?\s*(\d+)\s*v?)?/
      );
      if (inlineRange) {
        const r1 = Number(inlineRange[1]);
        const r2 = inlineRange[2] ? Number(inlineRange[2]) : r1;
        if (r1 > 0 && r2 >= r1 && r2 <= 200) rowRange = [r1, r2];
      }
    }
    if (separationStitches === null) {
      const inlineSep = body.match(
        /(?:con|a|separad[oa]s?\s+(?:por|a)|sep(?:aracion)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)(?:\s+de\s+(?:separacion|distancia))?|(?:^|[\s,])(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)\s+de\s+(?:separacion|distancia)/
      );
      if (inlineSep) {
        const val = Number(inlineSep[1] ?? inlineSep[2]);
        if (val > 0 && val <= 40) separationStitches = val;
      }
    }
    if (rowRange) {
      return { rowRange, separationStitches };
    }
  }

  // Natural prose: "Colocar ojos entre las vueltas 10 y 11 con 6 puntos de separación"
  const prose = norm.match(
    /(?:coloc(?:ar|a)|pon(?:er)?|ubicar|poner\s+los)\s+(?:los\s+)?oj(?:os|itos)\b.*?\bentre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?|carr\.?|carreiras?)?\s*(\d+)\s*(?:v)?\s*(?:y|[-–—]|a)\s*(?:la\s+)?(?:vuelta|ronda|fila|carr\.?)?\s*(\d+)/
  );
  if (prose) {
    const r1 = Number(prose[1]);
    const r2 = Number(prose[2]);
    if (r1 > 0 && r2 >= r1) {
      const sepMatch = norm.match(
        /(?:con|a|separad[oa]s?\s+(?:por|a))\s+(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)(?:\s+de\s+(?:separacion|distancia))?|(\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)\s+de\s+(?:separacion|distancia)/
      );
      const sepVal = sepMatch ? Number(sepMatch[1] ?? sepMatch[2]) : null;
      const separationStitches = sepVal !== null && sepVal > 0 && sepVal <= 40 ? sepVal : null;
      return { rowRange: [r1, r2], separationStitches };
    }
  }
  return null;
}

function resolveFacialColor(raw: string, palette: YarnColor[]): string {
  const trimmed = raw.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed;
  const norm = normalizeText(trimmed)
    .replace(/\bnegra\b/g, 'negro')
    .replace(/\brosada\b/g, 'rosa')
    .replace(/\broja\b/g, 'rojo')
    .replace(/\bcafe\b/g, 'cafe');
  return resolveColor(norm, palette).hex;
}

function matchNoseDirective(
  line: string,
  palette: YarnColor[]
): { rowRange: [number, number] | null; colorHex: string | null; widthStitches: number | null } | null {
  const trimmed = line.trim();
  const norm = normalizeText(trimmed);

  // Explicit: "Nariz: 3v-4v", "Nariz: 8v-9v, 3 pts, negro", "Nariz: bordada negro", "Nariz: seguridad"
  const explicit = trimmed.match(/^nariz\s*(?::\s*|\s+)(.+)$/i);
  if (explicit) {
    const body = explicit[1].trim();
    const parts = body.split(/[,|;]/).map((s) => s.trim()).filter(Boolean);
    let rowRange: [number, number] | null = null;
    let colorHex: string | null = null;
    let widthStitches: number | null = null;
    for (const part of parts) {
      const pNorm = normalizeText(part);
      const widthVal = parseStitchWidthFromText(pNorm);
      if (widthVal !== null) {
        widthStitches = widthVal;
        continue;
      }
      const rangeM = parseRowRangeToken(pNorm);
      if (rangeM && !rowRange) {
        rowRange = rangeM;
        continue;
      }
      if (/^(?:seguridad|plastico|negra|oval)$/.test(pNorm)) {
        if (!colorHex) colorHex = '#1A1A1D';
        continue;
      }
      const cleaned = pNorm
        .replace(/^(?:bordar|bordad[ao]|coser|hilo|en|de|color)\s+/g, '')
        .replace(/^(?:bordar|bordad[ao]|coser|hilo|en|de|color)\s+/g, '')
        .trim();
      if (/^#[0-9a-f]{6}$/i.test(cleaned) || /^[a-z\s]+$/i.test(cleaned)) {
        if (cleaned) colorHex = resolveFacialColor(cleaned, palette);
      }
    }
    if (widthStitches === null) {
      widthStitches = parseStitchWidthFromText(norm);
    }
    if (rowRange !== null || colorHex !== null || widthStitches !== null) {
      return { rowRange, colorHex, widthStitches };
    }
  }

  // Natural prose: "• Bordar nariz negra", "Bordar nariz en negro cubriendo 3 puntos"
  const embroidered = norm.match(
    /(?:bordar|coser)?\s*(?:la\s+)?nariz(?:\s+(?:bordada|en|de\s+color))?\s+(negr[ao]|caf[eé]|marr[oó]n|ros[ao]d?[ao]?|roj[ao])/
  );
  if (embroidered) {
    return {
      rowRange: null,
      colorHex: resolveFacialColor(embroidered[1], palette),
      widthStitches: parseStitchWidthFromText(norm),
    };
  }

  // Natural prose: "Coloca el hocico entre filas 3 y 4", "Nariz de seguridad entre 3v-4v"
  const prose = norm.match(
    /(?:coloc(?:ar|a)|pon(?:er)?|ubicar)?\s*(?:el\s+|la\s+)?(?:nariz|hocico)(?:\s+de\s+(?:seguridad|plastico))?\b.*?\bentre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?|carr\.?|carreiras?)?\s*(\d+)\s*v?\s*(?:y|[-–—]|a)\s*(?:la\s+)?(?:vuelta|ronda|fila|carr\.?)?\s*(\d+)/
  );
  if (prose) {
    const r1 = Number(prose[1]);
    const r2 = Number(prose[2]);
    if (r1 > 0 && r2 >= r1) {
      return {
        rowRange: [r1, r2],
        colorHex: '#1A1A1D',
        widthStitches: parseStitchWidthFromText(norm),
      };
    }
  }
  return null;
}

function matchEyebrowsDirective(
  line: string,
  palette: YarnColor[]
): { colorHex: string; rowRange: [number, number] | null; widthStitches: number | null } | null {
  const trimmed = line.trim();
  const norm = normalizeText(trimmed);
  const explicit = trimmed.match(/^cejas?\s*(?::\s*|\s+)(.+)$/i);
  let body: string | null = explicit ? explicit[1] : null;
  if (!body) {
    const prose = norm.match(/(?:bordar|hacer|coser|colocar)\s+(?:las?\s+)?cejas?\b(.*)$/);
    if (prose) body = prose[1].trim() || 'si';
  }
  if (!body) return null;

  const val = normalizeText(body);
  if (/^(?:no|ninguna|ningunas|sin)$/.test(val)) return null;

  let rowRange: [number, number] | null = null;
  let widthStitches: number | null = null;
  let colorHex = '#1F1F22';

  const parts = body.split(/[,|;]/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const pNorm = normalizeText(part);
    const w = parseStitchWidthFromText(pNorm);
    if (w !== null) {
      widthStitches = w;
      continue;
    }
    const r = parseRowRangeToken(pNorm);
    if (r && !rowRange) {
      rowRange = r;
      continue;
    }
    const colorMatch = pNorm.match(
      /(#[0-9a-f]{6}|negr[ao]|caf[eé](?:\s+oscuro|\s+claro)?|marr[oó]n|gris|blanco|azul|rojo|rosa)/i
    );
    if (colorMatch) {
      colorHex = resolveFacialColor(colorMatch[1], palette);
    }
  }

  if (!rowRange) {
    const proseRange = val.match(
      /(?:entre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?)?\s*|en\s+(?:la\s+)?(?:vuelta|ronda|fila)\s*)(\d+)\s*v?(?:\s*(?:y|[-–—]|a)\s*(?:la\s+)?(?:vuelta|ronda|fila)?\s*(\d+)\s*v?)?/
    );
    if (proseRange) {
      const r1 = Number(proseRange[1]);
      const r2 = proseRange[2] ? Number(proseRange[2]) : r1;
      if (r1 > 0 && r2 >= r1 && r2 <= 200) rowRange = [r1, r2];
    }
  }
  if (widthStitches === null) {
    widthStitches = parseStitchWidthFromText(val);
  }
  if (colorHex === '#1F1F22') {
    const fallbackColor = val.match(
      /(#[0-9a-f]{6}|negr[ao]|caf[eé](?:\s+oscuro|\s+claro)?|marr[oó]n|gris|blanco|azul|rojo|rosa)/i
    );
    if (fallbackColor) colorHex = resolveFacialColor(fallbackColor[1], palette);
  }
  return { colorHex, rowRange, widthStitches };
}

function matchMouthDirective(
  line: string,
  palette: YarnColor[]
): { colorHex: string; rowRange: [number, number] | null; widthStitches: number | null } | null {
  const trimmed = line.trim();
  const norm = normalizeText(trimmed);
  const explicit = trimmed.match(/^(?:boca|sonrisa)\s*(?::\s*|\s+)(.+)$/i);
  let body: string | null = explicit ? explicit[1] : null;
  if (!body) {
    const prose = norm.match(/(?:bordar|hacer|coser|colocar)\s+(?:la\s+)?(?:boca|sonrisa)\b(.*)$/);
    if (prose) body = prose[1].trim() || 'si';
  }
  if (!body) return null;

  const val = normalizeText(body);
  if (/^(?:no|ninguna|sin)$/.test(val)) return null;

  let rowRange: [number, number] | null = null;
  let widthStitches: number | null = null;
  let colorHex = '#C41E24';

  const parts = body.split(/[,|;]/).map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const pNorm = normalizeText(part);
    const w = parseStitchWidthFromText(pNorm);
    if (w !== null) {
      widthStitches = w;
      continue;
    }
    const r = parseRowRangeToken(pNorm);
    if (r && !rowRange) {
      rowRange = r;
      continue;
    }
    const colorMatch = pNorm.match(
      /(#[0-9a-f]{6}|roj[ao](?:\s+vivo)?|negr[ao]|ros[ao]d?[ao]?|caf[eé](?:\s+oscuro|\s+claro)?|marr[oó]n|coral|fucsia|vinotinto)/i
    );
    if (colorMatch) {
      colorHex = resolveFacialColor(colorMatch[1], palette);
    }
  }

  if (!rowRange) {
    const proseRange = val.match(
      /(?:entre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?)?\s*|en\s+(?:la\s+)?(?:vuelta|ronda|fila)\s*)(\d+)\s*v?(?:\s*(?:y|[-–—]|a)\s*(?:la\s+)?(?:vuelta|ronda|fila)?\s*(\d+)\s*v?)?/
    );
    if (proseRange) {
      const r1 = Number(proseRange[1]);
      const r2 = proseRange[2] ? Number(proseRange[2]) : r1;
      if (r1 > 0 && r2 >= r1 && r2 <= 200) rowRange = [r1, r2];
    }
  }
  if (widthStitches === null) {
    widthStitches = parseStitchWidthFromText(val);
  }
  if (colorHex === '#C41E24') {
    const fallbackColor = val.match(
      /(#[0-9a-f]{6}|roj[ao](?:\s+vivo)?|negr[ao]|ros[ao]d?[ao]?|caf[eé](?:\s+oscuro|\s+claro)?|marr[oó]n|coral|fucsia|vinotinto)/i
    );
    if (fallbackColor) colorHex = resolveFacialColor(fallbackColor[1], palette);
  }
  return { colorHex, rowRange, widthStitches };
}

function matchConnectDirective(line: string): PieceConnection | null {
  const m = line.trim().match(/^(?:conectar|unir\s+a|coser\s+a)\s*(?::\s*|\s+)(.+)$/i);
  if (!m) return null;

  const parts = m[1]
    .split(/[,|]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const rawParent = parts[0];
  const parentNorm = normalizeText(rawParent);
  const parentName = /^(?:raiz|base|ninguna|ninguno|suelta|libre|null|-)$/.test(parentNorm)
    ? null
    : rawParent;

  let zone: AttachZone = 'arriba';
  let joinType: JoinType = 'cosido';
  let heightRatio: number | undefined;
  let insertDepth: number | undefined;
  let angleDeg: number | undefined;
  let attachRowRange: [number, number] | null = null;
  let azimuthOffsetStitches: number | undefined;

  for (let i = 1; i < parts.length; i += 1) {
    const rawToken = normalizeText(parts[i]);

    // Numeric attributes: altura 76%, prof 78%, incrustación 78%, ángulo 36°
    const heightMatch = rawToken.match(/^(?:altura|alt|y)\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*%?$/);
    if (heightMatch) {
      const v = Number(heightMatch[1]);
      heightRatio = Math.max(0, Math.min(1.2, v > 1.2 ? v / 100 : v));
      continue;
    }

    const depthMatch = rawToken.match(
      /^(?:prof(?:undidad)?|incrustacion|insercion|solape)\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*%?$/
    );
    if (depthMatch) {
      const v = Number(depthMatch[1]);
      insertDepth = Math.max(0, Math.min(1.0, v > 1.0 ? v / 100 : v));
      continue;
    }

    const angleMatch = rawToken.match(/^(?:angulo|ang|inclinacion)\s*[:=]?\s*(-?\d+(?:\.\d+)?)\s*°?$/);
    if (angleMatch) {
      angleDeg = Math.max(-180, Math.min(180, Number(angleMatch[1])));
      continue;
    }

    // Azimuth stitch offset: "desp 3 pts", "pos -2 pts", "+3 pts", "-2 pb"
    const despMatch = rawToken.match(
      /^(?:desp(?:lazamiento)?|offset|pos(?:icion)?|giro)\s*[:=]?\s*([+-]?\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)?$/
    );
    const signedPtsMatch = rawToken.match(/^([+-]\d+(?:\.\d+)?)\s*(?:pts?|puntos?|pb)$/);
    if (despMatch || signedPtsMatch) {
      const val = Number((despMatch ?? signedPtsMatch)![1]);
      if (Number.isFinite(val)) {
        azimuthOffsetStitches = Math.max(-40, Math.min(40, val));
      }
      continue;
    }

    // Explicit round attachment range: "vuelta 12v", "vuelta 12v-15v", "entre 12v y 15v", "12v-15v", "v12-15"
    if (/^(?:entre|vueltas?|rondas?|filas?|v\d|\d+v)/.test(rawToken)) {
      const rRange = parseRowRangeToken(rawToken);
      if (rRange) {
        attachRowRange = rRange;
        continue;
      }
    }

    // Strip optional "zona:" / "en:" / "tipo:" / "union:" prefixes
    const token = rawToken.replace(/^(?:zona|en|tipo|union)\s*[:=]\s*/, '').trim();

    // Zones
    if (/^(?:superior[-\s]?lados|arriba[-\s]?lados|coronilla)$/.test(token)) {
      zone = 'superior-lados';
    } else if (/^(?:lado[-\s]?izq(?:uierd[ao])?|brazo[-\s]?izq(?:uierd[ao])?)$/.test(token)) {
      zone = 'lado-izq';
    } else if (/^(?:lado[-\s]?der(?:ech[ao])?|brazo[-\s]?der(?:ech[ao])?)$/.test(token)) {
      zone = 'lado-der';
    } else if (/^(?:frente[-\s]?abajo|pecho[-\s]?abajo|delantero[-\s]?abajo|patas[-\s]?delanteras)$/.test(token)) {
      zone = 'frente-abajo';
    } else if (/^(?:frente[-\s]?izq(?:uierd[ao])?|izq(?:uierd[ao])?)$/.test(token)) {
      zone = 'frente-izq';
    } else if (/^(?:frente[-\s]?der(?:ech[ao])?|der(?:ech[ao])?)$/.test(token)) {
      zone = 'frente-der';
    } else if (/^(?:arriba|tope|cima|superior)$/.test(token)) {
      zone = 'arriba';
    } else if (/^(?:abajo|base|inferior)$/.test(token)) {
      zone = 'abajo';
    } else if (/^(?:lados|costados|lateral(?:es)?)$/.test(token)) {
      zone = 'lados';
    } else if (/^(?:frente|adelante|frontal|pecho|cara)$/.test(token)) {
      zone = 'frente';
    } else if (/^(?:atras|espalda|trasera|posterior)$/.test(token)) {
      zone = 'atras';
    } else if (/^(?:cuello|cintura|alrededor|collar)$/.test(token)) {
      zone = 'cuello';
    }

    // Join types
    if (/^(?:incrustad[ao]|embutid[ao]|cuello)$/.test(token)) {
      joinType = 'incrustado';
    } else if (/^(?:cosid[ao]|pegad[ao])$/.test(token)) {
      joinType = 'cosido';
    } else if (/^(?:aplanad[ao]|borde[-\s]?aplanado)$/.test(token)) {
      joinType = 'aplanado';
    } else if (/^(?:continu[ao]|integrado|sin[-\s]?costura)$/.test(token)) {
      joinType = 'continuo';
    } else if (/^(?:parche|superficie|aplique)$/.test(token)) {
      joinType = 'parche';
    } else if (/^(?:sentad[ao]|horizontal|apoyad[ao])$/.test(token)) {
      joinType = 'sentado';
    }
  }

  return {
    parentName,
    zone,
    joinType,
    heightRatio,
    insertDepth,
    angleDeg,
    ...(attachRowRange ? { attachRowRange } : {}),
    ...(azimuthOffsetStitches !== undefined ? { azimuthOffsetStitches } : {}),
    explicit: true,
  };
}

function matchProseAttachRowHint(
  line: string
): { rowRange: [number, number]; parentHint: string | null } | null {
  const norm = normalizeText(line);
  if (!norm) return null;
  if (!/(?:coser|unir|pegar|fijar|colocar|ubicar)\b/.test(norm)) return null;
  const m = norm.match(
    /\b(?:entre\s+(?:las?\s+)?(?:vueltas?|rondas?|filas?|carr\.?)\s*(\d+)\s*v?\s*(?:y|[-–—]|a)\s*(?:la\s+)?(?:vuelta|ronda|fila|carr\.?)?\s*(\d+)\s*v?|(?:en\s+(?:la\s+)?|a\s+la\s+altura\s+de\s+la\s+)(?:vuelta|ronda|fila|carr\.?)\s*(\d+)\s*v?(?:\s*(?:[-–—]|a|al)\s*(\d+)\s*v?)?)/
  );
  if (!m) return null;
  const r1 = Number(m[1] ?? m[3]);
  const r2 = Number(m[2] ?? m[4] ?? r1);
  if (!(r1 > 0 && r2 >= r1 && r2 <= 200)) return null;
  let parentHint: string | null = null;
  if (/\b(?:a\s+la|en\s+la)\s+cabeza\b/.test(norm)) parentHint = 'CABEZA';
  else if (/\b(?:al|en\s+el)\s+cuerpo\b/.test(norm)) parentHint = 'CUERPO';
  return { rowRange: [r1, r2], parentHint };
}

function matchLegJoinDirective(line: string): number | null {
  const norm = normalizeText(line);
  if (!norm) return null;
  const explicit = norm.match(
    /^(?:unir\s+piernas?|puente(?:\s+piernas?)?)\s*(?::\s*|\s+)(\d+)\s*(?:cad(?:enetas?)?|ch)?$/
  );
  if (explicit) {
    return Math.max(1, Math.min(12, Number(explicit[1])));
  }
  const prose = norm.match(
    /(?:unir|juntar)\s+(?:ambas|las|las\s+2|las\s+dos)\s+(?:piernas?|patas?)\s+(?:con|mediante)\s+(\d+)\s*(?:cad(?:enetas?)?|ch)\b/
  );
  if (prose) {
    return Math.max(1, Math.min(12, Number(prose[1])));
  }
  const proseAlt = norm.match(
    /(\d+)\s*(?:cad(?:enetas?)?|ch)\s+para\s+unir\s+(?:ambas|las)\s+(?:piernas?|patas?)/
  );
  if (proseAlt) {
    return Math.max(1, Math.min(12, Number(proseAlt[1])));
  }
  return null;
}

function matchHairStrandsDirective(line: string): HairStrandsSpec | null {
  const norm = normalizeText(line);
  if (!norm) return null;
  const explicit = norm.match(/^mechones?\s*(?::\s*|\s+)(.+)$/);
  if (explicit) {
    const body = explicit[1].trim();
    const pairMatch = body.match(/(\d+)\s*(?:de|,|x|×)\s*(\d+)\s*(?:cad(?:enetas?)?|ch)?/);
    const singleChain = body.match(/(\d+)\s*(?:cad(?:enetas?)?|ch)\b/);
    let count = 16;
    let chainLength = 0;
    if (pairMatch) {
      count = Math.max(4, Math.min(48, Number(pairMatch[1])));
      chainLength = Math.max(3, Math.min(40, Number(pairMatch[2])));
    } else if (singleChain) {
      chainLength = Math.max(3, Math.min(40, Number(singleChain[1])));
    }
    if (chainLength >= 3) {
      const curlMatch = body.match(/rizo\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?/);
      let curl: number | undefined;
      if (curlMatch) {
        const raw = Number(curlMatch[1]);
        curl = Math.max(0, Math.min(1, raw > 1 ? raw / 100 : raw));
      }
      return curl !== undefined ? { count, chainLength, curl } : { count, chainLength };
    }
  }
  const prose = norm.match(
    /(?:tejer|hacer|formar|con)\s+(\d+)\s+mechones?\s+(?:de\s+)?(\d+)\s*(?:cad(?:enetas?)?|ch)\b/
  );
  if (prose) {
    const count = Math.max(4, Math.min(48, Number(prose[1])));
    const chainLength = Math.max(3, Math.min(40, Number(prose[2])));
    return { count, chainLength };
  }
  return null;
}

function matchProseRibsHint(line: string): number | null {
  const norm = normalizeText(line);
  if (!norm) return null;
  const m = norm.match(
    /\b(\d+)(?:\s*[-–—a]\s*\d+)?\s*(?:gajos?|segmentos?|costillas?|secciones|divisiones)\b/
  );
  if (!m) return null;
  const value = Number(m[1]);
  if (Number.isNaN(value) || value < 4) return null;
  return Math.min(16, value);
}

function matchAbbreviationLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^(?:rondas?|vueltas?|vta\.?|rnd\.?|filas?|\d+\s*v)/i.test(trimmed)) return false;
  return /^[A-Za-z0-9\s/]{1,12}\s*(?:[—–=]|\s-\s)\s*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ].+$/.test(trimmed);
}

function matchInstructiveNote(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^\([^)]+\)$/.test(trimmed)) return true;
  if (trimmed.length > 64) return true;
  if (/[.!?]$/.test(trimmed) && trimmed.split(/\s+/).length >= 5) return true;

  const norm = normalizeText(trimmed);
  if (!norm) return false;
  if (/^(?:nivel|nota|tip|consejo)\s*:/.test(norm)) return true;
  return /^(?:rellena(?:r)?|relleno|cose(?:r)?|pega(?:r)?|deja(?:r)?\s+hebra|coloca(?:r)?\s+(?:los\s+)?ojos|pon(?:er)?\s+(?:los\s+)?ojos|corta(?:r)?\s+(?:el\s+)?hilo|esconde(?:r)?\s+(?:las?\s+)?hebras?|remata(?:r)?|arma(?:r)?|borda(?:r)?|pasa(?:r)?|frunce(?:r)?|cierra(?:r)?\s+(?:dejando|y\s+remata|el\s+agujero|con\s+aguja)|asegura(?:r)?|tira(?:r)?|usa(?:r)?|para\s+simular|debes\s+obtener|ganchillo|aguja|hilo\s+de|en\s+este\s+post|un\s+llavero|una\s+calabaza|este\s+patron)\b/.test(
    norm
  );
}

function extractClosingProseExpr(line: string): string | null {
  const trimmed = line.trim();
  const leadMatch = trimmed.match(
    /^(?:cierra|cerrar|termina|terminar|finaliza|finalizar|haz|hacer|teje|tejer)\s+(?:con\s+)?(.+)$/i
  );
  if (!leadMatch) return null;

  let body = leadMatch[1].trim();
  body = body
    .replace(
      /\s*,?\s*(?:y\s+)?(?:remata(?:r)?|cierra(?:\s+el\s+agujero)?|corta(?:r)?\s+(?:el\s+)?hilo|esconde(?:r)?\s+(?:las?\s+)?hebras?|deja(?:r|ndo)?\s+hebra.*)\s*[.]*$/i,
      ''
    )
    .trim();

  return body || null;
}

function extractImplicitRoundExpr(line: string): string | null {
  const trimmed = line.trim();
  const closing = extractClosingProseExpr(trimmed);
  if (closing) return closing;

  if (
    /^(?:con|en)\s+(?:color\s+|hilo\s+)?[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]{0,24}?\s*:\s*\S+/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }

  if (/^(?:mr|am|anillo\s+m[aá]gico)\b/i.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function matchRelativeRoundsLine(line: string, lastRoundNumber: number): RoundHeaderMatch | null {
  const trimmed = line.trim();
  const m = trimmed.match(
    /^(?:(?:teje(?:r)?|haz|hacer|repetir)\s+)?(?:(\d+)\s*[-–—a]\s*)?(\d+)\s+(?:vueltas?|rondas?|filas?)(?:\s+m[aá]s)?\s+(?:en|de|con)\s+(.+)$/i
  );
  if (!m) return null;

  const count = Number(m[2]);
  if (Number.isNaN(count) || count <= 0 || count > MAX_RANGE_EXPANSION) return null;

  const start = Math.max(1, lastRoundNumber + 1);
  const end = start + count - 1;
  return {
    start,
    end,
    label: start === end ? `${start}v` : `${start}v-${end}v`,
    body: m[3].trim(),
  };
}

function matchStandaloneColorLine(line: string): string | null {
  const trimmed = line.trim();
  const patterns = [
    /^cambio\s+(?:de\s+)?color\s*(?:\(\s*([^)]+)\s*\)|:\s*(.+)|\s+a\s+(.+)|\s+(.+))$/i,
    /^cambiar\s+(?:a\s+)?(?:color\s+|hilo\s+)?(?:\(\s*([^)]+)\s*\)|:\s*(.+)|(.+))$/i,
    /^(?:color|hilo)\s*(?::\s*(.+)|\(\s*([^)]+)\s*\))$/i,
    /^(?:color|hilo)\s+(.+)$/i,
  ];
  for (let idx = 0; idx < patterns.length; idx += 1) {
    const m = trimmed.match(patterns[idx]);
    if (!m) continue;
    const value = m.slice(1).find((g) => Boolean(g && g.trim()));
    if (!value) continue;
    const cleaned = value.replace(/^["']|["']$/g, '').trim();
    if (idx === 3) {
      if (/^de\s+/i.test(cleaned)) continue;
      if (cleaned.split(/\s+/).length > 3) continue;
    }
    return cleaned;
  }
  return null;
}

interface RoundHeaderMatch {
  start: number;
  end: number;
  body: string;
  label: string;
}

function matchRoundHeader(line: string): RoundHeaderMatch | null {
  const trimmed = line.trim();
  const patterns = [
    // Rondas 5–9:, Vueltas 5 a 9:, Filas 5-9:, Carr 5-8:, Carreira 5-8:, 6v-8v:, 6-8v:
    /^(?:rondas?|vueltas?|vta\.?|rnd\.?|filas?|carreiras?|carr\.?|v|r)\s*(\d+)\s*v?\s*(?:[-–—]|al?|a\s+la)\s*(?:rondas?|vueltas?|vta\.?|rnd\.?|filas?|carreiras?|carr\.?|v|r)?\s*(\d+)\s*v?(?:\s*\([^)]*\))?(?:\s*[:.]\s*|\s+)(.+)$/i,
    /^(\d+)\s*v?\s*(?:[-–—]|al?)\s*(\d+)\s*v(?:\s*\([^)]*\))?(?:\s*[:.]\s*|\s+)(.+)$/i,
    /^(\d+)\s*v(?:\s*[-–—]\s*(\d+)\s*v?)?(?:\s*\([^)]*\))?(?:\s*[:.]\s*|\s+)(.+)$/i,
    /^(?:ronda|vuelta|vta\.?|rnd\.?|fila|carreira|carr\.?|r)\s*(\d+)(?:\s*\([^)]*\))?(?:\s*[:.]\s*|\s+)(.+)$/i,
  ];

  for (let idx = 0; idx < patterns.length; idx += 1) {
    const m = trimmed.match(patterns[idx]);
    if (!m) continue;

    if (idx === 3) {
      const start = Number(m[1]);
      return {
        start,
        end: start,
        label: `${start}v`,
        body: m[2].trim(),
      };
    }

    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : start;
    if (Number.isNaN(start) || Number.isNaN(end) || start <= 0 || end < start) {
      return null;
    }
    const label = start === end ? `${start}v` : `${start}v-${end}v`;
    return {
      start,
      end,
      label,
      body: m[3].trim(),
    };
  }
  return null;
}

function matchPieceHeader(line: string): { name: string; displayName: string; quantity: number } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed.length > 64) return null;

  // Reject lines that obviously look like comments or instructions
  if (/^[#/]/.test(trimmed)) return null;
  if (/^\d/.test(trimmed)) return null;

  const cleanNoColon = trimmed.replace(/\s*:\s*$/, '').trim();
  const qtyRegex = /^(.*?)(?:\(\s*[×xX*]\s*(\d+)\s*\)|\s+[×xX*]\s*(\d+))\s*$/;
  const m = cleanNoColon.match(qtyRegex);

  let baseName = cleanNoColon;
  let quantity = 1;
  let displayName = cleanNoColon;

  if (m) {
    baseName = m[1].trim();
    const parsedQty = Number(m[2] ?? m[3]);
    if (parsedQty > 0 && parsedQty <= 50) {
      quantity = parsedQty;
    }
    displayName = `${baseName} (×${quantity})`;
  }

  if (!baseName) return null;
  // Piece headers should consist of readable words (letters, numbers, spaces, accents, hyphen, slash)
  if (!/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s\-/()]*$/.test(baseName)) {
    return null;
  }

  return {
    name: baseName,
    displayName,
    quantity,
  };
}

function findMatchingDelim(text: string, openIndex: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    if (text[i] === openChar) depth += 1;
    else if (text[i] === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingParen(text: string, openIndex: number): number {
  return findMatchingDelim(text, openIndex, '(', ')');
}

interface ParseRoundState {
  colorName: string;
  colorHex: string;
  loopMode: LoopMode;
  isMagicRing: boolean;
  consumedCount: number;
  producedCount: number;
  baseCursor: number;
  lastBatchStart: number;
  stitches: StitchUnit[];
  unknownTokens: string[];
  hadTrailingLoopOverride: boolean;
  sawTurnInstruction: boolean;
  sawOvalChainHint: boolean;
}

function pushStitchUnits(
  state: ParseRoundState,
  type: StitchType,
  bodyType: StitchBodyType,
  shaping: StitchShaping,
  parentIndices: number[],
  count: number,
  heightFactor: number,
  yarnFactor: number
) {
  for (let i = 0; i < count; i += 1) {
    state.stitches.push({
      type,
      bodyType,
      shaping,
      parentIndices: [...parentIndices],
      colorName: state.colorName,
      colorHex: state.colorHex,
      heightFactor,
      yarnFactor,
      loopMode: state.loopMode,
    });
  }
}

interface ParseExprContext {
  prevProduced: number | null;
  declaredCount: number | null;
}

function parseExpression(
  expr: string,
  state: ParseRoundState,
  palette: YarnColor[],
  depth = 0,
  context: ParseExprContext = { prevProduced: null, declaredCount: null }
): void {
  if (depth > MAX_NESTING_DEPTH) {
    state.unknownTokens.push('anidamiento excesivo');
    return;
  }

  // Bare whole-round stitch shorthand at depth 0 (e.g. "pb", "solo pb", "BLO pb", "sl st", "dpa", "fp")
  if (depth === 0) {
    const bareRoundCount = context.prevProduced ?? context.declaredCount;
    const bareMatch = expr
      .trim()
      .match(
        /^(?:solo\s+)?(?:(BLO|FLO)\s+)?(puntos?\s+altos?\s+dobles?|puntos?\s+altos?\s+triples?|varetas?\s+dobles?|varetas?\s+triples?|medias?\s+varetas?|puntos?\s+medios?\s+altos?|puntos?\s+altos?|puntos?\s+deslizados?|puntos?\s+enanos?|puntos?\s+bajos?|punto\s+cangrejo|varetas?|dpa|pad|vd|tr|tpa|pat|vt|dtr|pma|mpa|hdc|mv|sl\s*st|fpdc|fpsc|fp|pbr|bpdc|bpsc|bp|pbra|cangrejo|pbi|pc|pb|mp|sc|pa|dc|pd|pe|pr)(?:\s+(?:en\s+)?(BLO|FLO))?$/i
      );
    if (bareMatch && bareRoundCount !== null && bareRoundCount >= 2) {
      const mod = (bareMatch[1] ?? bareMatch[3] ?? '').toUpperCase();
      if (mod === 'BLO' || mod === 'FLO') {
        state.loopMode = mod;
      }
      const alias = normalizeText(bareMatch[2]).replace(/\s+/g, ' ');
      let rawType: 'pma' | 'pb' | 'pa' | 'dpa' | 'tpa' | 'pd' | 'fp' | 'bp' | 'cangrejo' = 'pb';
      if (/^(?:tpa|pat|vt|dtr|punto.*triple|vareta.*triple)/.test(alias)) rawType = 'tpa';
      else if (/^(?:dpa|pad|vd|tr|punto.*doble|vareta.*doble)/.test(alias)) rawType = 'dpa';
      else if (/^(?:pma|mpa|hdc|mv|media.*vareta|punto.*medio)/.test(alias)) rawType = 'pma';
      else if (/^(?:pa|dc|vareta|punto.*alto)/.test(alias)) rawType = 'pa';
      else if (/^(?:pd|pe|pr|sl ?st|punto.*deslizado|punto.*enano)/.test(alias)) rawType = 'pd';
      else if (/^(?:fp|fpdc|fpsc|pbr)/.test(alias)) rawType = 'fp';
      else if (/^(?:bp|bpdc|bpsc|pbra)/.test(alias)) rawType = 'bp';
      else if (/^(?:cangrejo|pbi|pc|punto cangrejo)/.test(alias)) rawType = 'cangrejo';

      const spec = STITCH_SPECS[rawType];
      state.consumedCount += bareRoundCount * spec.consumes;
      state.producedCount += bareRoundCount * spec.produces;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < bareRoundCount; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          rawType,
          spec.bodyType,
          spec.shaping,
          [pIdx],
          1,
          spec.heightFactor,
          spec.yarnFactor
        );
      }
      return;
    }
  }

  let i = 0;
  let lastWasStitch = false;
  const len = expr.length;

  const readSuffixMultiplier = (offset: number): { mult: number; consumedLen: number } => {
    const m = expr.slice(offset).match(/^\s*(?:[×xX*]\s*(\d+)|(\d+)\s*[×xX])\b/);
    if (!m) return { mult: 1, consumedLen: 0 };
    const raw = Number(m[1] ?? m[2]);
    const val = Math.min(Math.max(raw, 0), MAX_REPEAT_COUNT);
    if (raw > MAX_REPEAT_COUNT) {
      state.unknownTokens.push(`repetición demasiado alta (×${raw})`);
      return { mult: 0, consumedLen: m[0].length };
    }
    return { mult: val, consumedLen: m[0].length };
  };

  while (i < len) {
    // Skip whitespace, arrows, and common separators
    const sepMatch = expr.slice(i).match(/^(?:[\s,;+·•|]+|→|->|=>)/);
    if (sepMatch) {
      if (/[,;+·•|→]|->|=>/.test(sepMatch[0])) {
        lastWasStitch = false;
      }
      i += sepMatch[0].length;
      continue;
    }

    const rest = expr.slice(i);

    // Native oval chain hint phrases (must run BEFORE inlineConColor and turnMatch so "en la 2da cad:" or "por el otro lado de la cadena" never trigger color or flat 'filas')
    const ovalChainHintMatch = rest.match(
      /^(?:(?:empezando|comenzando|iniciando|desde|a\s+partir\s+de)\s+)?(?:en\s+)?(?:la\s+(?:2(?:da|ª|º)?|segunda)\s+cad(?:eneta|ena)?|(?:por\s+el\s+otro\s+lado|al\s+otro\s+lado|alrededor)\s+de\s+la\s+cad(?:eneta|ena)?|en\s+la\s+[uú]ltima\s+cad(?:eneta|ena)?)\s*:?(?=$|[\s,;+·•|.)])/i
    );
    if (ovalChainHintMatch) {
      state.sawOvalChainHint = true;
      lastWasStitch = false;
      i += ovalChainHintMatch[0].length;
      continue;
    }

    // Inline "Con verde:" / "En color rojo:" directive (must run before fillerMatch consumes "con")
    const inlineConColor = rest.match(
      /^(?:con|en)\s+(?:color\s+|hilo\s+)?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]{0,24}?)\s*:/i
    );
    if (inlineConColor) {
      const resolved = resolveColor(inlineConColor[1], palette);
      state.colorName = resolved.name;
      state.colorHex = resolved.hex;
      lastWasStitch = false;
      i += inlineConColor[0].length;
      continue;
    }

    // Turn-and-chain / flat-row prose ("1 cad y gire", "1 cad, gire", "gire", "por el otro lado")
    const turnMatch = rest.match(
      /^(?:(?:\d+\s*)?(?:cad(?:enas?)?|ch)\s*(?:,|y)?\s*)?(?:gir(?:e|ar)|volte(?:e|ar)|de\s+la\s+vuelta|por\s+el\s+otro\s+(?:extremo|lado)|al\s+otro\s+lado)(?=$|[\s,;+·•|.)])/i
    );
    if (turnMatch) {
      state.sawTurnInstruction = true;
      lastWasStitch = false;
      i += turnMatch[0].length;
      continue;
    }

    // Connector and harmless filler words commonly used in WhatsApp / PDF patterns
    const fillerMatch = rest.match(
      /^(?:y|dentro|en\s+el\s+anillo|alrededor|en\s+total|tejer\s+igual|sin\s+aumentos?|sin\s+disminuciones?|con|de)(?=$|[\s,;+·•|)])/i
    );
    if (fillerMatch) {
      lastWasStitch = false;
      i += fillerMatch[0].length;
      continue;
    }

    // Inline color directive: Cambio de color (café), Color: café, [café]
    const inlineColorChange = rest.match(
      /^(?:cambio\s+(?:de\s+)?color|cambiar\s+(?:a\s+)?(?:color\s+|hilo\s+)?)\s*(?:\(\s*([^)]+)\s*\)|:\s*([^,;]+)|a\s+([^,;]+))/i
    );
    if (inlineColorChange) {
      const rawColor = inlineColorChange[1] ?? inlineColorChange[2] ?? inlineColorChange[3] ?? '';
      const resolved = resolveColor(rawColor, palette);
      state.colorName = resolved.name;
      state.colorHex = resolved.hex;
      lastWasStitch = false;
      i += inlineColorChange[0].length;
      continue;
    }

    const inlineColorPrefix = rest.match(/^(?:color|hilo)\s*:\s*([^,;()]+)/i);
    if (inlineColorPrefix) {
      const resolved = resolveColor(inlineColorPrefix[1], palette);
      state.colorName = resolved.name;
      state.colorHex = resolved.hex;
      lastWasStitch = false;
      i += inlineColorPrefix[0].length;
      continue;
    }

    // Bracket expression: either mixed same-stitch increase "[1pb, 1pbo]" (×N) OR color tag "[café]"
    if (rest[0] === '[') {
      const closeBracketIdx = findMatchingDelim(expr, i, '[', ']');
      if (closeBracketIdx === -1) {
        state.unknownTokens.push('corchete sin cerrar');
        break;
      }
      const inner = expr.slice(i + 1, closeBracketIdx).trim();
      const afterClose = expr.slice(closeBracketIdx + 1);
      const repMatch = afterClose.match(/^\s*(?:[×xX*]\s*(\d+)|(\d+)\s*(?:[×xX]|veces?))\b/i);

      // Probe whether inner text is a stitch sequence rather than a color name
      const probeState: ParseRoundState = {
        colorName: state.colorName,
        colorHex: state.colorHex,
        loopMode: state.loopMode,
        isMagicRing: false,
        consumedCount: 0,
        producedCount: 0,
        baseCursor: 0,
        lastBatchStart: 0,
        stitches: [],
        unknownTokens: [],
        hadTrailingLoopOverride: false,
        sawTurnInstruction: false,
        sawOvalChainHint: false,
      };
      parseExpression(inner, probeState, palette, depth + 1, context);
      const isStitchCluster =
        inner.length > 0 && probeState.unknownTokens.length === 0 && probeState.stitches.length > 0;

      if (isStitchCluster) {
        const repeatRaw = repMatch ? Number(repMatch[1] ?? repMatch[2]) : 1;
        const repeat = Math.min(Math.max(repeatRaw, 0), MAX_REPEAT_COUNT);
        if (repeatRaw > MAX_REPEAT_COUNT) {
          state.unknownTokens.push(`repetición demasiado alta (×${repeatRaw})`);
        } else {
          const groupStart = state.stitches.length;
          for (let r = 0; r < repeat; r += 1) {
            const pIdx = state.baseCursor;
            state.baseCursor += 1;
            state.consumedCount += 1;
            state.producedCount += probeState.stitches.length;
            for (const unit of probeState.stitches) {
              state.stitches.push({
                ...unit,
                parentIndices: [pIdx],
              });
            }
          }
          if (probeState.sawTurnInstruction) state.sawTurnInstruction = true;
          if (probeState.sawOvalChainHint) state.sawOvalChainHint = true;
          state.colorName = probeState.colorName;
          state.colorHex = probeState.colorHex;
          state.lastBatchStart = groupStart;
          lastWasStitch = state.stitches.length > groupStart;
        }
        i = closeBracketIdx + 1 + (repMatch ? repMatch[0].length : 0);
        continue;
      }

      const resolved = resolveColor(inner, palette);
      state.colorName = resolved.name;
      state.colorHex = resolved.hex;
      lastWasStitch = false;
      i = closeBracketIdx + 1;
      continue;
    }

    // Loop mode modifiers: "en BLO", "BLO", "en FLO", "FLO", "en ambas", "ambas hebras", "ambas"
    const loopMatch = rest.match(/^(?:(en)\s+)?(BLO|FLO|ambas(?:\s+hebras)?)\b/i);
    if (loopMatch) {
      const rawMode = loopMatch[2].toUpperCase();
      const mode: LoopMode = rawMode === 'BLO' ? 'BLO' : rawMode === 'FLO' ? 'FLO' : 'BOTH';
      const precededByEn = Boolean(loopMatch[1]);
      if (precededByEn && state.stitches.length > 0) {
        state.loopMode = mode;
        state.hadTrailingLoopOverride = true;
        for (const s of state.stitches) {
          s.loopMode = mode;
        }
      } else if (lastWasStitch && state.lastBatchStart < state.stitches.length) {
        for (let k = state.lastBatchStart; k < state.stitches.length; k += 1) {
          state.stitches[k].loopMode = mode;
        }
      } else {
        state.loopMode = mode;
      }
      lastWasStitch = false;
      i += loopMatch[0].length;
      continue;
    }

    // Repeated or parenthesized groups: (...)×N, (...)xN, (...) Nx, (...)*N, (...) N veces, or (BLO)
    if (rest[0] === '(') {
      const closeIdx = findMatchingParen(expr, i);
      if (closeIdx === -1) {
        state.unknownTokens.push('paréntesis sin cerrar');
        break;
      }

      const inner = expr.slice(i + 1, closeIdx).trim();
      const afterClose = expr.slice(closeIdx + 1);
      const repMatch = afterClose.match(/^\s*(?:[×xX*]\s*(\d+)|(\d+)\s*(?:[×xX]|veces?))\b/i);

      if (repMatch) {
        const repeatRaw = Number(repMatch[1] ?? repMatch[2]);
        const repeat = Math.min(Math.max(repeatRaw, 0), MAX_REPEAT_COUNT);
        if (repeatRaw > MAX_REPEAT_COUNT) {
          state.unknownTokens.push(`repetición demasiado alta (×${repeatRaw})`);
        } else {
          const groupStart = state.stitches.length;
          for (let r = 0; r < repeat; r += 1) {
            parseExpression(inner, state, palette, depth + 1, context);
          }
          state.lastBatchStart = groupStart;
          lastWasStitch = state.stitches.length > groupStart;
        }
        i = closeIdx + 1 + repMatch[0].length;
        continue;
      }

      if (/^(?:color|hilo)\s*:\s*/i.test(inner)) {
        const resolved = resolveColor(inner.replace(/^(?:color|hilo)\s*:\s*/i, ''), palette);
        state.colorName = resolved.name;
        state.colorHex = resolved.hex;
        lastWasStitch = false;
      } else {
        const groupStart = state.stitches.length;
        parseExpression(inner, state, palette, depth + 1, context);
        state.lastBatchStart = groupStart;
        lastWasStitch = state.stitches.length > groupStart;
      }
      i = closeIdx + 1;
      continue;
    }

    // Reverse magic ring syntax: "6pb en am", "7pb en am", "6 pb en anillo mágico"
    const revMagicMatch = rest.match(
      /^(?:(\d+)\s*)?(pma|mpa|hdc|pa|dc|pd|pe|pr|sl\s*st|pb|mp|sc|cad|ch|puntos?\s+bajos?)\s+en\s+(?:un\s+|el\s+)?(?:mr|am|anillo\s+m[aá]gico)(?=$|[\s,;+·•|.)])/i
    );
    if (revMagicMatch) {
      const count = revMagicMatch[1] ? Number(revMagicMatch[1]) : 6;
      const rawMagicType = normalizeText(revMagicMatch[2] ?? 'pb').replace(/\s+/g, '');
      let stitchType: 'pma' | 'pa' | 'pd' | 'pb' | 'cad' = 'pb';
      if (['pma', 'mpa', 'hdc'].includes(rawMagicType)) stitchType = 'pma';
      else if (['pa', 'dc'].includes(rawMagicType)) stitchType = 'pa';
      else if (['pd', 'pe', 'pr', 'slst'].includes(rawMagicType)) stitchType = 'pd';
      else if (['cad', 'ch'].includes(rawMagicType)) stitchType = 'cad';

      const spec = STITCH_SPECS[stitchType] ?? STITCH_SPECS.pb;
      state.isMagicRing = true;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      pushStitchUnits(
        state,
        'am',
        spec.bodyType,
        'ring',
        [],
        count,
        spec.heightFactor,
        spec.yarnFactor
      );
      lastWasStitch = true;
      i += revMagicMatch[0].length;
      continue;
    }

    // Magic ring: "MR → 6 pb dentro", "am de 6pb", "anillo mágico de 6pb", etc.
    const magicMatch = rest.match(
      /^(?:mr|am|anillo\s+m[aá]gico)(?:\s+(?:de|con))?(?:\s*(?:→|->|=>|:))?(?:\s+(\d+))?\s*(pma|mpa|hdc|pa|dc|pd|pe|pr|sl\s*st|pb|mp|sc|cad|ch|puntos?\s+bajos?)?(?:\s+(?:dentro|en\s+el\s+anillo|alrededor|en\s+total))?(?=$|[\s,;+·•|)])/i
    );
    if (magicMatch) {
      const count = magicMatch[1] ? Number(magicMatch[1]) : 6;
      const rawMagicType = normalizeText(magicMatch[2] ?? 'pb').replace(/\s+/g, '');
      let stitchType: 'pma' | 'pa' | 'pd' | 'pb' | 'cad' = 'pb';
      if (['pma', 'mpa', 'hdc'].includes(rawMagicType)) stitchType = 'pma';
      else if (['pa', 'dc'].includes(rawMagicType)) stitchType = 'pa';
      else if (['pd', 'pe', 'pr', 'slst'].includes(rawMagicType)) stitchType = 'pd';
      else if (['cad', 'ch'].includes(rawMagicType)) stitchType = 'cad';

      const spec = STITCH_SPECS[stitchType] ?? STITCH_SPECS.pb;
      state.isMagicRing = true;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      pushStitchUnits(
        state,
        'am',
        spec.bodyType,
        'ring',
        [],
        count,
        spec.heightFactor,
        spec.yarnFactor
      );
      lastWasStitch = true;
      i += magicMatch[0].length;
      continue;
    }

    // Natural phrase: "pb en cada punto", "un punto en cada punto", "1 pb en cada punto", "pma en cada punto"
    const eachStitchMatch = rest.match(
      /^(?:(?:un|1)\s+)?(pma|mpa|hdc|pa|dc|pd|pe|pr|sl\s*st|pb|mp|sc|puntos?\s+medios?\s+altos?|puntos?\s+altos?|puntos?\s+deslizados?|puntos?\s+bajos?|punto)\s+en\s+cada\s+(?:punto|pto\.?|espacio)(?=$|[\s,;+·•|)])/i
    );
    if (eachStitchMatch) {
      const count = context.prevProduced ?? context.declaredCount ?? 6;
      const rawAlias = normalizeText(eachStitchMatch[1]).replace(/\s+/g, ' ');
      let rawType: 'pma' | 'pa' | 'pd' | 'pb' = 'pb';
      if (/^(?:pma|mpa|hdc|punto.*medio)/.test(rawAlias)) rawType = 'pma';
      else if (/^(?:pa|dc|punto.*alto)/.test(rawAlias)) rawType = 'pa';
      else if (/^(?:pd|pe|pr|sl ?st|punto.*deslizado)/.test(rawAlias)) rawType = 'pd';

      const spec = STITCH_SPECS[rawType];
      state.consumedCount += count * spec.consumes;
      state.producedCount += count * spec.produces;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          rawType,
          spec.bodyType,
          spec.shaping,
          [pIdx],
          1,
          spec.heightFactor,
          spec.yarnFactor
        );
      }
      lastWasStitch = true;
      i += eachStitchMatch[0].length;
      continue;
    }

    const resolveBodyKey = (raw: string | undefined): 'pb' | 'pma' | 'pa' | 'dpa' | 'tpa' => {
      if (!raw) return 'pb';
      const n = normalizeText(raw);
      if (n === 'tpa' || n === 'pat' || n === 'vt' || n === 'dtr') return 'tpa';
      if (n === 'dpa' || n === 'pad' || n === 'vd' || n === 'tr') return 'dpa';
      if (n === 'pma' || n === 'mpa' || n === 'hdc' || n === 'mv') return 'pma';
      if (n === 'pa' || n === 'dc' || n === 'vareta') return 'pa';
      return 'pb';
    };

    // Triple increase: aum3, aumt, aum triple, w (+ optional body type & suffix multiplier)
    const inc3Match = rest.match(
      /^(\d+)?\s*(?:aum\s*3|aumt|aum\s+triple|inc\s*3|w)(?:\s+(?:de\s+)?(tpa|pat|vt|dtr|dpa|pad|vd|tr|pma|mpa|hdc|mv|pa|dc|vareta|pb|mp|sc))?(?=$|[\s,;+·•|×xX*)])/i
    );
    if (inc3Match) {
      const lead = inc3Match[1] ? Number(inc3Match[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + inc3Match[0].length);
      const count = lead * mult;
      const bodySpec = STITCH_SPECS[resolveBodyKey(inc3Match[2])];
      state.consumedCount += count;
      state.producedCount += count * 3;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          'aum3',
          bodySpec.bodyType,
          'inc',
          [pIdx],
          3,
          bodySpec.heightFactor,
          bodySpec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += inc3Match[0].length + consumedLen;
      continue;
    }

    // Triple decrease: dism3, dis3, dismt, dism triple, m (+ optional inv / body type & suffix mult)
    const dec3Match = rest.match(
      /^(\d+)?\s*(?:dism\s*3|dis\s*3|dec\s*3|dismt|dism\s+triple|m)(?:\s+(?:invisible|inv))?(?:\s+(?:de\s+)?(tpa|pat|vt|dtr|dpa|pad|vd|tr|pma|mpa|hdc|mv|pa|dc|vareta|pb|mp|sc))?(?=$|[\s,;+·•|×xX*)])/i
    );
    if (dec3Match) {
      const lead = dec3Match[1] ? Number(dec3Match[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + dec3Match[0].length);
      const count = lead * mult;
      const bodySpec = STITCH_SPECS[resolveBodyKey(dec3Match[2])];
      state.consumedCount += count * 3;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const p0 = state.baseCursor;
        state.baseCursor += 3;
        pushStitchUnits(
          state,
          'dism3',
          bodySpec.bodyType,
          'dec',
          [p0, p0 + 1, p0 + 2],
          1,
          bodySpec.heightFactor,
          bodySpec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += dec3Match[0].length + consumedLen;
      continue;
    }

    // Standard increase (supports "aum", "inc", "aumento", "aum × 6", "aum dpa", etc.)
    const incMatch = rest.match(
      /^(\d+)?\s*(?:aum|inc|aumentos?)(?:\s+(?:de\s+)?(tpa|pat|vt|dtr|dpa|pad|vd|tr|pma|mpa|hdc|mv|pa|dc|vareta|pb|mp|sc))?(?=$|[\s,;+·•|×xX*)])/i
    );
    if (incMatch) {
      const lead = incMatch[1] ? Number(incMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + incMatch[0].length);
      const count = lead * mult;
      const bodySpec = STITCH_SPECS[resolveBodyKey(incMatch[2])];
      state.consumedCount += count;
      state.producedCount += count * 2;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          'aum',
          bodySpec.bodyType,
          'inc',
          [pIdx],
          2,
          bodySpec.heightFactor,
          bodySpec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += incMatch[0].length + consumedLen;
      continue;
    }

    // Standard or invisible decrease ("dis", "dism", "dim", "dec", "disminución", "dis × 6", "dism inv")
    const decMatch = rest.match(
      /^(\d+)?\s*(?:dism|disminuci[oó]n(?:es)?|dis|dim|dec)(?:\s+(?:invisible|inv))?(?:\s+(?:de\s+)?(tpa|pat|vt|dtr|dpa|pad|vd|tr|pma|mpa|hdc|mv|pa|dc|vareta|pb|mp|sc))?(?=$|[\s,;+·•|×xX*)])/i
    );
    if (decMatch) {
      const lead = decMatch[1] ? Number(decMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + decMatch[0].length);
      const count = lead * mult;
      const bodySpec = STITCH_SPECS[resolveBodyKey(decMatch[2])];
      state.consumedCount += count * 2;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const p0 = state.baseCursor;
        state.baseCursor += 2;
        pushStitchUnits(
          state,
          'dism',
          bodySpec.bodyType,
          'dec',
          [p0, p0 + 1],
          1,
          bodySpec.heightFactor,
          bodySpec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += decMatch[0].length + consumedLen;
      continue;
    }

    // Skip stitch: "1saltar", "saltar 2", "2sk", "skip 1" (consumes base without producing stitches)
    const skipMatch = rest.match(/^(\d+)?\s*(?:saltar|sal|skip|sk)(?:\s+(\d+))?(?=$|[\s,;+·•|×xX*)])/i);
    if (skipMatch) {
      const lead = skipMatch[1] ? Number(skipMatch[1]) : skipMatch[2] ? Number(skipMatch[2]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + skipMatch[0].length);
      const count = lead * mult;
      state.consumedCount += count;
      state.baseCursor += count;
      lastWasStitch = false;
      i += skipMatch[0].length + consumedLen;
      continue;
    }

    // Shell / fan stitch: "abanico", "concha", "shell" (1 base stitch -> 5 tall pa stitches)
    const fanMatch = rest.match(/^(\d+)?\s*(?:abanicos?|conchas?|shells?)(?=$|[\s,;+·•|×xX*)])/i);
    if (fanMatch) {
      const lead = fanMatch[1] ? Number(fanMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + fanMatch[0].length);
      const count = lead * mult;
      const spec = STITCH_SPECS.abanico;
      state.consumedCount += count;
      state.producedCount += count * 5;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          'abanico',
          spec.bodyType,
          spec.shaping,
          [pIdx],
          5,
          spec.heightFactor,
          spec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += fanMatch[0].length + consumedLen;
      continue;
    }

    // Puff / garbanzo cluster (distinct soft relief from bobble)
    const puffMatch = rest.match(/^(\d+)?\s*(?:puffs?|garbanzos?)(?=$|[\s,;+·•|×xX*)])/i);
    if (puffMatch) {
      const lead = puffMatch[1] ? Number(puffMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + puffMatch[0].length);
      const count = lead * mult;
      const spec = STITCH_SPECS.puff;
      state.consumedCount += count;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          'puff',
          spec.bodyType,
          spec.shaping,
          [pIdx],
          1,
          spec.heightFactor,
          spec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += puffMatch[0].length + consumedLen;
      continue;
    }

    // Textured bobble cluster stitches: bobble, pbo, piña, pina, popcorn, palomita
    const bobbleMatch = rest.match(
      /^(\d+)?\s*(?:bobbles?|pbo|pi[nñ]as?|popcorns?|palomitas?)(?=$|[\s,;+·•|×xX*)])/i
    );
    if (bobbleMatch) {
      const lead = bobbleMatch[1] ? Number(bobbleMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + bobbleMatch[0].length);
      const count = lead * mult;
      const spec = STITCH_SPECS.bobble;
      state.consumedCount += count;
      state.producedCount += count;
      state.lastBatchStart = state.stitches.length;
      for (let k = 0; k < count; k += 1) {
        const pIdx = state.baseCursor;
        state.baseCursor += 1;
        pushStitchUnits(
          state,
          'bobble',
          'bobble',
          'bobble',
          [pIdx],
          1,
          spec.heightFactor,
          spec.yarnFactor
        );
      }
      lastWasStitch = count > 0;
      i += bobbleMatch[0].length + consumedLen;
      continue;
    }

    // Standard single-base stitch tokens (Spanish + LATAM + English aliases, longest first)
    const stitchMatch = rest.match(
      /^(\d+)?\s*(puntos?\s+altos?\s+dobles?|puntos?\s+altos?\s+triples?|varetas?\s+dobles?|varetas?\s+triples?|medias?\s+varetas?|puntos?\s+medios?\s+altos?|puntos?\s+altos?|puntos?\s+deslizados?|puntos?\s+enanos?|puntos?\s+bajos?|punto\s+cangrejo|relieve[-\s]delante|relieve[-\s]del|relieve[-\s]atras|relieve[-\s]detras|cadenas?|varetas?|cangrejo|ptpicots?|picots?|dpa|pad|vd|tr|tpa|pat|vt|dtr|pma|mpa|hdc|mv|sl\s*st|fpdc|fpsc|fp|pbr|bpdc|bpsc|bp|pbra|pbi|pc|pb|mp|sc|pa|dc|pd|pe|pr|cad|ch)(?=$|[\s,;+·•|×xX*)])/i
    );
    if (stitchMatch) {
      const lead = stitchMatch[1] ? Number(stitchMatch[1]) : 1;
      const { mult, consumedLen } = readSuffixMultiplier(i + stitchMatch[0].length);
      const count = lead * mult;
      const alias = normalizeText(stitchMatch[2]).replace(/\s+/g, ' ');
      let rawType:
        | 'pma'
        | 'pb'
        | 'pa'
        | 'dpa'
        | 'tpa'
        | 'pd'
        | 'cad'
        | 'fp'
        | 'bp'
        | 'cangrejo'
        | 'picot' = 'pb';
      if (/^(?:tpa|pat|vt|dtr|punto.*triple|vareta.*triple)/.test(alias)) rawType = 'tpa';
      else if (/^(?:dpa|pad|vd|tr|punto.*doble|vareta.*doble)/.test(alias)) rawType = 'dpa';
      else if (/^(?:pma|mpa|hdc|mv|media.*vareta|punto.*medio)/.test(alias)) rawType = 'pma';
      else if (/^(?:pa|dc|vareta|punto.*alto)/.test(alias)) rawType = 'pa';
      else if (/^(?:pd|pe|pr|sl ?st|punto.*deslizado|punto.*enano)/.test(alias)) rawType = 'pd';
      else if (/^(?:cad|ch|cadena)/.test(alias)) rawType = 'cad';
      else if (/^(?:fp|fpdc|fpsc|pbr|relieve[-\s]del)/.test(alias)) rawType = 'fp';
      else if (/^(?:bp|bpdc|bpsc|pbra|relieve[-\s](?:atras|detras))/.test(alias)) rawType = 'bp';
      else if (/^(?:cangrejo|pbi|pc|punto cangrejo)/.test(alias)) rawType = 'cangrejo';
      else if (/^(?:pt)?picot/.test(alias)) rawType = 'picot';

      const spec = STITCH_SPECS[rawType];
      state.consumedCount += count * spec.consumes;
      state.producedCount += count * spec.produces;
      state.lastBatchStart = state.stitches.length;

      for (let k = 0; k < count; k += 1) {
        if (spec.consumes === 0) {
          pushStitchUnits(
            state,
            rawType,
            spec.bodyType,
            spec.shaping,
            [],
            1,
            spec.heightFactor,
            spec.yarnFactor
          );
        } else {
          const pIdx = state.baseCursor;
          state.baseCursor += 1;
          pushStitchUnits(
            state,
            rawType,
            spec.bodyType,
            spec.shaping,
            [pIdx],
            1,
            spec.heightFactor,
            spec.yarnFactor
          );
        }
      }
      lastWasStitch = count > 0;
      i += stitchMatch[0].length + consumedLen;
      continue;
    }

    // Unknown token chunk up to next separator or parenthesis
    const unknownMatch = rest.match(/^[^\s,;+·•|()[\]]+/);
    const badToken = unknownMatch ? unknownMatch[0] : rest[0];
    state.unknownTokens.push(badToken);
    lastWasStitch = false;
    i += badToken.length;
  }
}

function getDominantColor(
  stitches: StitchUnit[],
  fallbackName: string,
  fallbackHex: string
): { name: string; hex: string } {
  if (stitches.length === 0) {
    return { name: fallbackName, hex: fallbackHex };
  }
  const counts = new Map<string, { name: string; hex: string; count: number }>();
  for (const s of stitches) {
    const key = normalizeText(s.colorName);
    const current = counts.get(key);
    if (current) {
      current.count += 1;
    } else {
      counts.set(key, { name: s.colorName, hex: s.colorHex, count: 1 });
    }
  }
  let best = { name: fallbackName, hex: fallbackHex, count: -1 };
  for (const entry of counts.values()) {
    if (entry.count > best.count) {
      best = entry;
    }
  }
  return { name: best.name, hex: best.hex };
}

function slugifyId(text: string, fallbackIndex: number): string {
  const slug = normalizeText(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `pieza-${fallbackIndex}`;
}

export function parseCrochetPattern(input: string, palette: YarnColor[]): ParsedPattern {
  const defaultColor = palette[0]
    ? { name: palette[0].name, hex: palette[0].hex }
    : { name: 'Amarillo', hex: '#F5C842' };

  const rawLines = input.split(/\r?\n/);
  const pieces: ParsedPiece[] = [];
  const lineStatuses: LineStatus[] = [];
  const pieceIdCounts = new Map<string, number>();

  let currentPiece: ParsedPiece | null = null;
  let activeColor = { ...defaultColor };
  let prevProduced: number | null = null;
  let lastRoundNumber = 0;

  interface PendingPieceHeader {
    name: string;
    displayName: string;
    quantity: number;
    lineNumber: number;
    lineStatusIndex: number;
    emojiColorHint: string | null;
    explicitColor: { name: string; hex: string } | null;
    ribsCount: number;
    shapeMode: PieceShapeMode;
    orientation: PieceOrientation;
    stuffingLevel: StuffingLevel;
    closeStyle: CloseStyle;
    startStyle: StartStyle;
    sculptingTies: SculptingTie[];
    eyeRowRange: [number, number] | null;
    eyeStitchSeparation: number | null;
    noseRowRange: [number, number] | null;
    noseColorHex: string | null;
    noseWidthStitches: number | null;
    eyebrowColorHex: string | null;
    eyebrowRowRange: [number, number] | null;
    eyebrowWidthStitches: number | null;
    mouthColorHex: string | null;
    mouthRowRange: [number, number] | null;
    mouthWidthStitches: number | null;
    legJoinBridgeChains: number;
    hairStrands: HairStrandsSpec | null;
    connection: PieceConnection | null;
    hasExplicitDirective: boolean;
  }
  let pendingPieceHeader: PendingPieceHeader | null = null;

  const ensurePiece = (
    name: string,
    displayName: string,
    quantity: number,
    lineNumber: number,
    emojiColorHint: string | null = null,
    explicitColor: { name: string; hex: string } | null = null,
    ribsCount = 0,
    shapeMode: PieceShapeMode = 'normal',
    connection: PieceConnection | null = null,
    orientation: PieceOrientation = 'abajo-arriba',
    eyeRowRange: [number, number] | null = null,
    noseRowRange: [number, number] | null = null,
    noseColorHex: string | null = null,
    eyebrowColorHex: string | null = null,
    mouthColorHex: string | null = null,
    stuffingLevel: StuffingLevel = 'auto',
    closeStyle: CloseStyle = 'auto',
    startStyle: StartStyle = 'auto',
    sculptingTies: SculptingTie[] = [],
    eyeStitchSeparation: number | null = null,
    noseWidthStitches: number | null = null,
    eyebrowRowRange: [number, number] | null = null,
    eyebrowWidthStitches: number | null = null,
    mouthRowRange: [number, number] | null = null,
    mouthWidthStitches: number | null = null,
    legJoinBridgeChains = 0,
    hairStrands: HairStrandsSpec | null = null
  ) => {
    const baseId = slugifyId(name, pieces.length + 1);
    const seen = pieceIdCounts.get(baseId) ?? 0;
    pieceIdCounts.set(baseId, seen + 1);
    const id = seen === 0 ? baseId : `${baseId}-${seen + 1}`;
    const piece: ParsedPiece = {
      id,
      name,
      displayName,
      quantity,
      ribsCount,
      shapeMode,
      orientation,
      stuffingLevel,
      closeStyle,
      startStyle,
      sculptingTies: sculptingTies.map((t) => ({ ...t })),
      eyeRowRange,
      eyeStitchSeparation,
      noseRowRange,
      noseColorHex,
      noseWidthStitches,
      eyebrowColorHex,
      eyebrowRowRange,
      eyebrowWidthStitches,
      mouthColorHex,
      mouthRowRange,
      mouthWidthStitches,
      legJoinBridgeChains,
      hairStrands: hairStrands ? { ...hairStrands } : null,
      connection,
      headerLine: lineNumber,
      rounds: [],
      totalStitchesPerUnit: 0,
      totalStitchesAllUnits: 0,
      hasErrors: false,
    };
    pieces.push(piece);
    currentPiece = piece;
    prevProduced = null;
    lastRoundNumber = 0;
    activeColor = explicitColor
      ? { ...explicitColor }
      : emojiColorHint
        ? resolveColor(emojiColorHint, palette)
        : { ...defaultColor };
    return piece;
  };

  const getCurrentPiece = (): ParsedPiece | null => currentPiece;

  const flushPendingHeader = (forceMaterialize: boolean) => {
    if (!pendingPieceHeader) return;
    const p = pendingPieceHeader;
    pendingPieceHeader = null;
    if (forceMaterialize || p.hasExplicitDirective) {
      ensurePiece(
        p.name,
        p.displayName,
        p.quantity,
        p.lineNumber,
        p.emojiColorHint,
        p.explicitColor,
        p.ribsCount,
        p.shapeMode,
        p.connection,
        p.orientation,
        p.eyeRowRange,
        p.noseRowRange,
        p.noseColorHex,
        p.eyebrowColorHex,
        p.mouthColorHex,
        p.stuffingLevel,
        p.closeStyle,
        p.startStyle,
        p.sculptingTies,
        p.eyeStitchSeparation,
        p.noseWidthStitches,
        p.eyebrowRowRange,
        p.eyebrowWidthStitches,
        p.mouthRowRange,
        p.mouthWidthStitches,
        p.legJoinBridgeChains,
        p.hairStrands
      );
    } else if (lineStatuses[p.lineStatusIndex]) {
      lineStatuses[p.lineStatusIndex].kind = 'comment';
      lineStatuses[p.lineStatusIndex].summary = undefined;
    }
  };

  const commitParsedRound = (
    lineNumber: number,
    rawDisplay: string,
    startRound: number,
    endRound: number,
    exprBodyInput: string
  ) => {
    if (pendingPieceHeader) {
      flushPendingHeader(true);
    }
    if (!currentPiece) {
      ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
    }
    const targetPiece = currentPiece!;

    const expansionCount = endRound - startRound + 1;
    if (expansionCount > MAX_RANGE_EXPANSION) {
      lineStatuses.push({
        lineNumber,
        kind: 'round',
        status: 'error',
        messages: [`El rango (${startRound}v-${endRound}v) supera el máximo de ${MAX_RANGE_EXPANSION} vueltas.`],
        roundIds: [],
      });
      targetPiece.hasErrors = true;
      return;
    }

    let exprBody = exprBodyInput;
    // Strip trailing PDF round-count note like "- (3carr)", "(4 vueltas)", "- (2filas)"
    exprBody = exprBody
      .replace(/(?:\s*[-–—])?\s*\(\s*\d+\s*(?:carr(?:eiras?)?\.?|vueltas?|v|filas?|rondas?)\s*\)\s*$/i, '')
      .trim();
    let declaredCount: number | null = null;
    const declaredMatch = exprBody.match(/(?:\s*[-–—])?\s*\(\s*(\d+)\s*(?:pts?|puntos?)?\s*\)\s*$/i);
    if (declaredMatch) {
      declaredCount = Number(declaredMatch[1]);
      exprBody = exprBody.slice(0, declaredMatch.index).trim();
    }

    const state: ParseRoundState = {
      colorName: activeColor.name,
      colorHex: activeColor.hex,
      loopMode: 'BOTH',
      isMagicRing: false,
      consumedCount: 0,
      producedCount: 0,
      baseCursor: 0,
      lastBatchStart: 0,
      stitches: [],
      unknownTokens: [],
      hadTrailingLoopOverride: false,
      sawTurnInstruction: false,
      sawOvalChainHint: false,
    };

    parseExpression(exprBody, state, palette, 0, { prevProduced, declaredCount });

    const startsInMagicRing =
      targetPiece.rounds.length >= 1 && targetPiece.rounds[0].isMagicRing;
    const isShortRowInRound =
      state.sawTurnInstruction &&
      startsInMagicRing &&
      prevProduced !== null &&
      state.consumedCount > 0 &&
      state.consumedCount < prevProduced;

    if (state.sawTurnInstruction && targetPiece.shapeMode === 'normal' && !isShortRowInRound) {
      targetPiece.shapeMode = 'filas';
    }

    // Persist active color if an inline color directive appeared
    activeColor = { name: state.colorName, hex: state.colorHex };

    const startsOnlyWithChain =
      !state.isMagicRing &&
      state.consumedCount === 0 &&
      state.stitches.length > 0 &&
      state.stitches.every((s) => s.type === 'cad');

    const prevRoundObj =
      targetPiece.rounds.length === 1 ? targetPiece.rounds[0] : null;
    const prevWasPureChain =
      prevRoundObj !== null &&
      prevRoundObj.stitches.length >= 3 &&
      prevRoundObj.stitches.every((s) => s.type === 'cad');
    const isOvalChainSecondRound =
      prevWasPureChain &&
      targetPiece.shapeMode !== 'filas' &&
      !state.sawTurnInstruction &&
      prevProduced !== null &&
      (targetPiece.startStyle === 'cadena-oval' ||
        state.sawOvalChainHint ||
        (state.consumedCount > prevProduced &&
          state.consumedCount >= Math.max(4, 2 * prevProduced - 4) &&
          state.consumedCount <= 2 * prevProduced));
    if (isOvalChainSecondRound && (!targetPiece.startStyle || targetPiece.startStyle === 'auto')) {
      targetPiece.startStyle = 'cadena-oval';
    }

    const avgHeight =
      state.stitches.length > 0
        ? state.stitches.reduce((acc, s) => acc + s.heightFactor, 0) / state.stitches.length
        : 1.0;

    const yarnWeighted = state.stitches.reduce((acc, s) => acc + s.yarnFactor, 0);
    const dominant = getDominantColor(state.stitches, activeColor.name, activeColor.hex);

    const lineRoundIds: string[] = [];
    const lineMessages: string[] = [];
    let lineHasError = false;

    for (let rNum = startRound; rNum <= endRound; rNum += 1) {
      const messages: string[] = [];
      const expectedBase = prevProduced;

      if (state.unknownTokens.length > 0) {
        messages.push(`Token no reconocido: ${state.unknownTokens.join(', ')}`);
      }

      if (state.producedCount === 0) {
        messages.push('La vuelta no produce ningún punto.');
      }

      if (declaredCount !== null && declaredCount !== state.producedCount) {
        messages.push(
          `Escrito (${declaredCount}), pero la vuelta produce ${state.producedCount} pts`
        );
      }

      if (isOvalChainSecondRound && rNum === startRound && expectedBase !== null) {
        const minOvalBase = Math.max(4, 2 * expectedBase - 4);
        const maxOvalBase = 2 * expectedBase;
        if (state.consumedCount < minOvalBase || state.consumedCount > maxOvalBase) {
          messages.push(
            `Consume ${state.consumedCount} pts base en cadena oval, esperado entre ${minOvalBase} y ${maxOvalBase} pts`
          );
        }
      } else if (
        expectedBase !== null &&
        !state.isMagicRing &&
        !startsOnlyWithChain &&
        !isShortRowInRound &&
        state.consumedCount !== expectedBase
      ) {
        messages.push(
          `Consume ${state.consumedCount} pts base, pero la vuelta anterior dejó ${expectedBase} pts`
        );
      }

      const status: 'valid' | 'error' = messages.length > 0 ? 'error' : 'valid';
      if (status === 'error') {
        lineHasError = true;
        for (const msg of messages) {
          if (!lineMessages.includes(msg)) {
            lineMessages.push(msg);
          }
        }
      }

      const roundId = `${targetPiece.id}-r${rNum}-l${lineNumber}`;
      const parsedRound: ParsedRound = {
        id: roundId,
        pieceId: targetPiece.id,
        roundNumber: rNum,
        label: `${rNum}v`,
        sourceLine: lineNumber,
        rawText: rawDisplay,
        isMagicRing: state.isMagicRing,
        ...(isShortRowInRound ? { isShortRow: true } : {}),
        loopMode: state.loopMode,
        expectedBase,
        consumedCount: state.consumedCount,
        producedCount: state.producedCount,
        declaredCount,
        heightFactor: avgHeight,
        yarnWeightedStitches: yarnWeighted,
        colorName: dominant.name,
        colorHex: dominant.hex,
        stitches: state.stitches.map((s) => ({ ...s, parentIndices: [...s.parentIndices] })),
        status,
        messages,
      };

      targetPiece.rounds.push(parsedRound);
      targetPiece.totalStitchesPerUnit += parsedRound.producedCount;
      lineRoundIds.push(roundId);
      lastRoundNumber = Math.max(lastRoundNumber, rNum);

      // Keep prevProduced intact across short rows so the next full round validates cleanly
      if (state.producedCount > 0 && !isShortRowInRound) {
        prevProduced = state.producedCount;
      }
    }

    if (lineHasError) {
      targetPiece.hasErrors = true;
    }

    lineStatuses.push({
      lineNumber,
      kind: 'round',
      status: lineHasError ? 'error' : 'valid',
      summary: `${state.producedCount} pts`,
      messages: lineMessages,
      roundIds: lineRoundIds,
    });
  };

  for (let idx = 0; idx < rawLines.length; idx += 1) {
    const lineNumber = idx + 1;
    const rawLine = rawLines[idx];
    const { text: trimmed, emojiColorHint } = stripLeadingDecorations(rawLine);

    if (!trimmed) {
      lineStatuses.push({
        lineNumber,
        kind: 'empty',
        status: 'neutral',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const standaloneColor = matchStandaloneColorLine(trimmed);
    if (standaloneColor) {
      const resolved = resolveColor(standaloneColor, palette);
      if (pendingPieceHeader) {
        pendingPieceHeader.explicitColor = resolved;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        activeColor = resolved;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'color',
        status: 'neutral',
        summary: resolved.name,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const ribsVal = matchRibsDirective(trimmed);
    if (ribsVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.ribsCount = ribsVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.ribsCount = ribsVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: ribsVal > 0 ? `${ribsVal} gajos` : 'Sin gajos',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const shapeVal = matchShapeDirective(trimmed);
    if (shapeVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.shapeMode = shapeVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.shapeMode = shapeVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Forma: ${shapeVal}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const orientVal = matchOrientationDirective(trimmed);
    if (orientVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.orientation = orientVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.orientation = orientVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Sentido: ${orientVal}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const stuffingVal = matchStuffingDirective(trimmed);
    if (stuffingVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.stuffingLevel = stuffingVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.stuffingLevel = stuffingVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Relleno: ${stuffingVal}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const closeVal = matchCloseStyleDirective(trimmed);
    if (closeVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.closeStyle = closeVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.closeStyle = closeVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Cierre: ${closeVal}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const baseStyleVal = matchBaseStyleDirective(trimmed);
    if (baseStyleVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.startStyle = baseStyleVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.startStyle = baseStyleVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Base: ${baseStyleVal}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const tieVal = matchSculptingTieDirective(trimmed);
    if (tieVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.sculptingTies.push(tieVal);
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        if (!currentPiece!.sculptingTies) currentPiece!.sculptingTies = [];
        currentPiece!.sculptingTies.push(tieVal);
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary:
          tieVal.kind === 'eyes'
            ? `Tensar ojos (${tieVal.roundA}v, ${Math.round(tieVal.pullRatio * 100)}%)`
            : `Tensar ${tieVal.roundA}v-${tieVal.roundB}v (${Math.round(tieVal.pullRatio * 100)}%)`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const eyesVal = matchEyesDirective(trimmed);
    if (eyesVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.eyeRowRange = eyesVal.rowRange;
        if (eyesVal.separationStitches !== null) {
          pendingPieceHeader.eyeStitchSeparation = eyesVal.separationStitches;
        }
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.eyeRowRange = eyesVal.rowRange;
        if (eyesVal.separationStitches !== null) {
          activePiece.eyeStitchSeparation = eyesVal.separationStitches;
        }
      }
      const rangeStr =
        eyesVal.rowRange[0] === eyesVal.rowRange[1]
          ? `${eyesVal.rowRange[0]}v`
          : `${eyesVal.rowRange[0]}v-${eyesVal.rowRange[1]}v`;
      const sepStr =
        eyesVal.separationStitches !== null ? `, ${eyesVal.separationStitches} pts` : '';
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Ojos: ${rangeStr}${sepStr}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const noseVal = matchNoseDirective(trimmed, palette);
    if (noseVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        if (noseVal.rowRange) pendingPieceHeader.noseRowRange = noseVal.rowRange;
        if (noseVal.colorHex) pendingPieceHeader.noseColorHex = noseVal.colorHex;
        if (noseVal.widthStitches !== null) {
          pendingPieceHeader.noseWidthStitches = noseVal.widthStitches;
        }
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        if (noseVal.rowRange) activePiece.noseRowRange = noseVal.rowRange;
        if (noseVal.colorHex) activePiece.noseColorHex = noseVal.colorHex;
        if (noseVal.widthStitches !== null) {
          activePiece.noseWidthStitches = noseVal.widthStitches;
        }
      }
      const parts: string[] = [];
      if (noseVal.rowRange) {
        parts.push(
          noseVal.rowRange[0] === noseVal.rowRange[1]
            ? `${noseVal.rowRange[0]}v`
            : `${noseVal.rowRange[0]}v-${noseVal.rowRange[1]}v`
        );
      }
      if (noseVal.widthStitches !== null) {
        parts.push(`${noseVal.widthStitches} pts`);
      }
      const nSummary = parts.length > 0 ? `Nariz: ${parts.join(', ')}` : 'Nariz de seguridad';
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: nSummary,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const eyebrowsVal = matchEyebrowsDirective(trimmed, palette);
    if (eyebrowsVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.eyebrowColorHex = eyebrowsVal.colorHex;
        if (eyebrowsVal.rowRange) pendingPieceHeader.eyebrowRowRange = eyebrowsVal.rowRange;
        if (eyebrowsVal.widthStitches !== null) {
          pendingPieceHeader.eyebrowWidthStitches = eyebrowsVal.widthStitches;
        }
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.eyebrowColorHex = eyebrowsVal.colorHex;
        if (eyebrowsVal.rowRange) activePiece.eyebrowRowRange = eyebrowsVal.rowRange;
        if (eyebrowsVal.widthStitches !== null) {
          activePiece.eyebrowWidthStitches = eyebrowsVal.widthStitches;
        }
      }
      const bParts: string[] = [];
      if (eyebrowsVal.rowRange) {
        bParts.push(
          eyebrowsVal.rowRange[0] === eyebrowsVal.rowRange[1]
            ? `${eyebrowsVal.rowRange[0]}v`
            : `${eyebrowsVal.rowRange[0]}v-${eyebrowsVal.rowRange[1]}v`
        );
      }
      if (eyebrowsVal.widthStitches !== null) bParts.push(`${eyebrowsVal.widthStitches} pts`);
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: bParts.length > 0 ? `Cejas: ${bParts.join(', ')}` : 'Cejas bordadas',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const mouthVal = matchMouthDirective(trimmed, palette);
    if (mouthVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.mouthColorHex = mouthVal.colorHex;
        if (mouthVal.rowRange) pendingPieceHeader.mouthRowRange = mouthVal.rowRange;
        if (mouthVal.widthStitches !== null) {
          pendingPieceHeader.mouthWidthStitches = mouthVal.widthStitches;
        }
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.mouthColorHex = mouthVal.colorHex;
        if (mouthVal.rowRange) activePiece.mouthRowRange = mouthVal.rowRange;
        if (mouthVal.widthStitches !== null) {
          activePiece.mouthWidthStitches = mouthVal.widthStitches;
        }
      }
      const mParts: string[] = [];
      if (mouthVal.rowRange) {
        mParts.push(
          mouthVal.rowRange[0] === mouthVal.rowRange[1]
            ? `${mouthVal.rowRange[0]}v`
            : `${mouthVal.rowRange[0]}v-${mouthVal.rowRange[1]}v`
        );
      }
      if (mouthVal.widthStitches !== null) mParts.push(`${mouthVal.widthStitches} pts`);
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: mParts.length > 0 ? `Boca: ${mParts.join(', ')}` : 'Boca bordada',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const connVal = matchConnectDirective(trimmed);
    if (connVal !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.connection = connVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.connection = connVal;
      }
      const extraConn: string[] = [connVal.joinType];
      if (connVal.attachRowRange) {
        extraConn.push(
          connVal.attachRowRange[0] === connVal.attachRowRange[1]
            ? `${connVal.attachRowRange[0]}v`
            : `${connVal.attachRowRange[0]}v-${connVal.attachRowRange[1]}v`
        );
      }
      if (connVal.azimuthOffsetStitches) {
        extraConn.push(`desp ${connVal.azimuthOffsetStitches} pts`);
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: connVal.parentName
          ? `Conectar → ${connVal.parentName} (${extraConn.join(', ')})`
          : 'Pieza raíz',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const legJoinVal = matchLegJoinDirective(trimmed);
    if (legJoinVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.legJoinBridgeChains = legJoinVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.legJoinBridgeChains = legJoinVal;
      } else {
        ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        getCurrentPiece()!.legJoinBridgeChains = legJoinVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Unir piernas: ${legJoinVal}cad`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const hairStrandsVal = matchHairStrandsDirective(trimmed);
    if (hairStrandsVal !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.hairStrands = hairStrandsVal;
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.hairStrands = hairStrandsVal;
      } else {
        ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        getCurrentPiece()!.hairStrands = hairStrandsVal;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Mechones: ${hairStrandsVal.count} de ${hairStrandsVal.chainLength}cad`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    if (matchAbbreviationLine(trimmed)) {
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const roundHeader = matchRoundHeader(trimmed);
    if (roundHeader) {
      commitParsedRound(lineNumber, trimmed, roundHeader.start, roundHeader.end, roundHeader.body);
      continue;
    }

    const effectiveLastRound = pendingPieceHeader ? 0 : lastRoundNumber;
    const relativeRounds = matchRelativeRoundsLine(trimmed, effectiveLastRound);
    if (relativeRounds) {
      commitParsedRound(
        lineNumber,
        trimmed,
        relativeRounds.start,
        relativeRounds.end,
        relativeRounds.body
      );
      continue;
    }

    // Auto-detect folded flat closing prose BEFORE implicit round extraction (so "Doblar y cerrar con 4pb" does not fail base count)
    if (matchFoldCloseProse(trimmed)) {
      if (pendingPieceHeader) {
        pendingPieceHeader.closeStyle = 'doblado';
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        if (!currentPiece) {
          ensurePiece('PIEZA 1', 'PIEZA 1', 1, lineNumber);
        }
        currentPiece!.closeStyle = 'doblado';
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: 'Cierre doblado',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    // Auto-detect stuffing density prose ("sin rellenar", "relleno ligero", "rellenar firme")
    const proseStuffing = matchProseStuffingHint(trimmed);
    if (proseStuffing !== null) {
      if (pendingPieceHeader) {
        pendingPieceHeader.stuffingLevel = proseStuffing;
        pendingPieceHeader.hasExplicitDirective = true;
      } else {
        const activePiece = getCurrentPiece();
        if (activePiece) activePiece.stuffingLevel = proseStuffing;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `Relleno: ${proseStuffing}`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    // Unnumbered / closing prose rounds (e.g. "Cierra con dis × 6 y remata", "Con verde: MR → 6 pb (6)")
    const proseCandidate = extractImplicitRoundExpr(trimmed);
    if (proseCandidate) {
      const effectivePrevProduced = pendingPieceHeader ? null : prevProduced;
      const probeColor = pendingPieceHeader
        ? pendingPieceHeader.explicitColor ??
          (pendingPieceHeader.emojiColorHint
            ? resolveColor(pendingPieceHeader.emojiColorHint, palette)
            : activeColor)
        : activeColor;
      const probeState: ParseRoundState = {
        colorName: probeColor.name,
        colorHex: probeColor.hex,
        loopMode: 'BOTH',
        isMagicRing: false,
        consumedCount: 0,
        producedCount: 0,
        baseCursor: 0,
        lastBatchStart: 0,
        stitches: [],
        unknownTokens: [],
        hadTrailingLoopOverride: false,
        sawTurnInstruction: false,
        sawOvalChainHint: false,
      };
      let probeDeclared: number | null = null;
      let cleanProbe = proseCandidate;
      const decl = cleanProbe.match(/\(\s*(\d+)\s*(?:pts?|puntos?)?\s*\)\s*$/i);
      if (decl) {
        probeDeclared = Number(decl[1]);
        cleanProbe = cleanProbe.slice(0, decl.index).trim();
      }
      parseExpression(cleanProbe, probeState, palette, 0, {
        prevProduced: effectivePrevProduced,
        declaredCount: probeDeclared,
      });
      if (probeState.unknownTokens.length === 0 && probeState.producedCount > 0) {
        const nextRound = effectiveLastRound + 1;
        commitParsedRound(lineNumber, trimmed, nextRound, nextRound, proseCandidate);
        continue;
      }
    }

    // Auto-detect sculpted pumpkin ribs from prose hints (e.g. "en 6–8 segmentos")
    const proseRibs = matchProseRibsHint(trimmed);
    if (proseRibs !== null) {
      const target =
        pieces.find((p) => /calabaza|cuerpo|pumpkin|body/.test(normalizeText(p.name))) ??
        [...pieces]
          .filter((p) => p.rounds.length >= 4)
          .sort((a, b) => b.totalStitchesPerUnit - a.totalStitchesPerUnit)[0];
      if (target && target.ribsCount === 0) {
        target.ribsCount = proseRibs;
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary: `${proseRibs} gajos`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    // Auto-detect exact round attachment hints in prose (e.g. "Coser entre las vueltas 12 y 15")
    const proseAttach = matchProseAttachRowHint(trimmed);
    if (proseAttach !== null) {
      const activePiece = getCurrentPiece();
      if (pendingPieceHeader) {
        pendingPieceHeader.connection = pendingPieceHeader.connection
          ? { ...pendingPieceHeader.connection, attachRowRange: proseAttach.rowRange }
          : {
              parentName: proseAttach.parentHint,
              zone: 'lados',
              joinType: 'cosido',
              attachRowRange: proseAttach.rowRange,
              explicit: false,
            };
        pendingPieceHeader.hasExplicitDirective = true;
      } else if (activePiece) {
        activePiece.connection = activePiece.connection
          ? { ...activePiece.connection, attachRowRange: proseAttach.rowRange }
          : {
              parentName: proseAttach.parentHint,
              zone: 'lados',
              joinType: 'cosido',
              attachRowRange: proseAttach.rowRange,
              explicit: false,
            };
      }
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        summary:
          proseAttach.rowRange[0] === proseAttach.rowRange[1]
            ? `Coser en ${proseAttach.rowRange[0]}v`
            : `Coser en ${proseAttach.rowRange[0]}v-${proseAttach.rowRange[1]}v`,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    // Instructive craft notes and blog prose paragraphs are neutral comments
    if (matchInstructiveNote(trimmed)) {
      lineStatuses.push({
        lineNumber,
        kind: 'comment',
        status: 'neutral',
        messages: [],
        roundIds: [],
      });
      continue;
    }

    const pieceHeader = matchPieceHeader(trimmed);
    if (pieceHeader) {
      flushPendingHeader(false);
      pendingPieceHeader = {
        name: pieceHeader.name,
        displayName: pieceHeader.displayName,
        quantity: pieceHeader.quantity,
        lineNumber,
        lineStatusIndex: lineStatuses.length,
        emojiColorHint,
        explicitColor: null,
        ribsCount: 0,
        shapeMode: 'normal',
        orientation: 'abajo-arriba',
        stuffingLevel: 'auto',
        closeStyle: 'auto',
        startStyle: 'auto',
        sculptingTies: [],
        eyeRowRange: null,
        eyeStitchSeparation: null,
        noseRowRange: null,
        noseColorHex: null,
        noseWidthStitches: null,
        eyebrowColorHex: null,
        eyebrowRowRange: null,
        eyebrowWidthStitches: null,
        mouthColorHex: null,
        mouthRowRange: null,
        mouthWidthStitches: null,
        legJoinBridgeChains: 0,
        hairStrands: null,
        connection: null,
        hasExplicitDirective: false,
      };
      lineStatuses.push({
        lineNumber,
        kind: 'header',
        status: 'neutral',
        summary: pieceHeader.displayName,
        messages: [],
        roundIds: [],
      });
      continue;
    }

    // Unrecognized line
    lineStatuses.push({
      lineNumber,
      kind: 'unknown',
      status: 'error',
      messages: [`Línea no reconocida: "${trimmed}"`],
      roundIds: [],
    });
    const lastPiece = pieces[pieces.length - 1];
    if (lastPiece) {
      lastPiece.hasErrors = true;
    }
  }

  flushPendingHeader(false);

  let totalRoundsUnique = 0;
  let totalStitches = 0;
  let totalPhysicalPieces = 0;
  let validRoundsCount = 0;
  let errorRoundsCount = 0;

  for (const piece of pieces) {
    // Auto-detect chained hair strands on hair/wig pieces when not explicitly declared
    if (
      !piece.hairStrands &&
      (piece.shapeMode === 'peluca' || /cabello|peluca|pelo|hair|wig/.test(normalizeText(piece.name)))
    ) {
      const chainRuns: number[] = [];
      for (const round of piece.rounds) {
        let run = 0;
        for (const st of round.stitches) {
          if (st.type === 'cad') {
            run += 1;
          } else {
            if (run >= 5) chainRuns.push(run);
            run = 0;
          }
        }
        if (run >= 5) chainRuns.push(run);
      }
      if (chainRuns.length >= 2) {
        const avgLen = chainRuns.reduce((a, b) => a + b, 0) / chainRuns.length;
        piece.hairStrands = {
          count: Math.max(6, Math.min(36, chainRuns.length)),
          chainLength: Math.max(5, Math.min(36, Math.round(avgLen))),
        };
      }
    }

    piece.totalStitchesAllUnits = piece.totalStitchesPerUnit * piece.quantity;
    totalRoundsUnique += piece.rounds.length;
    totalStitches += piece.totalStitchesAllUnits;
    totalPhysicalPieces += piece.quantity;
    for (const round of piece.rounds) {
      if (round.status === 'valid') validRoundsCount += 1;
      else errorRoundsCount += 1;
    }
  }

  return {
    pieces,
    lines: lineStatuses,
    totalRoundsUnique,
    totalStitches,
    totalPhysicalPieces,
    validRoundsCount,
    errorRoundsCount,
    hasErrors: errorRoundsCount > 0 || lineStatuses.some((l) => l.kind === 'unknown'),
  };
}
