import type {
  AttachZone,
  CloseStyle,
  JoinType,
  PieceOrientation,
  PieceShapeMode,
  StartStyle,
  StuffingLevel,
  YarnColor,
} from '../types/amigurumi';
import { normalizeText, parseCrochetPattern } from './crochetParser';
import {
  STITCH_CATALOG,
  buildSmartDecreaseExpr,
  buildSmartIncreaseExpr,
} from './patternSerializer';

export interface AutocompleteItem {
  id: string;
  label: string;
  insertText: string;
  detail: string;
  badge: string;
  kind: 'round' | 'stitch' | 'color' | 'directive' | 'piece' | 'connect' | 'shape';
  colorHex?: string;
}

export interface AutocompleteResult {
  items: AutocompleteItem[];
  replaceStart: number;
  replaceEnd: number;
  contextLabel: string;
  activePieceName: string | null;
  prevProduced: number | null;
  remainingBase: number | null;
  mode: 'round-start' | 'in-round' | 'color' | 'shape' | 'orientation' | 'connect' | 'piece-start';
}

const ORIENTATION_OPTIONS: Array<{ value: PieceOrientation; detail: string }> = [
  { value: 'abajo-arriba', detail: 'Estándar vertical (base → arriba)' },
  { value: 'arriba-abajo', detail: 'Tejida desde coronilla hacia la base' },
  { value: 'horizontal', detail: 'Tejida desde el hocico hacia la nuca' },
];

const STUFFING_OPTIONS: Array<{ value: StuffingLevel; detail: string }> = [
  { value: 'firme', detail: 'Relleno firme: volumen completo (cuerpo/cabeza)' },
  { value: 'ligero', detail: 'Relleno ligero: forma suave y flexible' },
  { value: 'sin-relleno', detail: 'Sin relleno: paredes planas / orejas / alas' },
  { value: 'auto', detail: 'Inferir automáticamente según cierre y forma' },
];

const CLOSE_OPTIONS: Array<{ value: CloseStyle; detail: string }> = [
  { value: 'doblado', detail: 'Doblar y cerrar tomando ambos lados (pinza real)' },
  { value: 'anillo', detail: 'Cerrar frunciendo en anillo con aguja' },
  { value: 'abierto', detail: 'Dejar borde abierto para coser' },
  { value: 'auto', detail: 'Detectar automáticamente según la última vuelta' },
];

const BASE_OPTIONS: Array<{ value: StartStyle; detail: string }> = [
  { value: 'cadena-oval', detail: 'Inicio ovalado trabajando ambos lados de la cadeneta' },
  { value: 'anillo', detail: 'Inicio circular en anillo mágico (am/mr)' },
  { value: 'auto', detail: 'Detectar automáticamente desde 1v y 2v' },
];

const SHAPE_OPTIONS: Array<{ value: PieceShapeMode; detail: string }> = [
  { value: 'normal', detail: 'Geometría 3D estándar' },
  { value: 'borde-aplanado', detail: 'Aplana el hombro/borde abierto (brazos)' },
  { value: 'plana', detail: 'Pieza doble plana con curva suave (orejas)' },
  { value: 'filas', detail: 'Tejido plano abierto en filas (ida y vuelta / gire)' },
  { value: 'hoja', detail: 'Hoja ovalada puntiaguda sobre cadeneta base' },
  { value: 'corona-floral', detail: 'Corona radial de pétalos alrededor del frente' },
  { value: 'peluca', detail: 'Casco de cabello con mechones en cascada' },
  { value: 'gafas', detail: 'Gafas / lentes frontales con puente y patillas' },
  { value: 'oval', detail: 'Forma ovalada mullida (hocico)' },
  { value: 'parche', detail: 'Disco convexo pegado a la superficie (manchas/mejillas)' },
  { value: 'bufanda', detail: 'Bufanda o collarín tejido con caída frontal y flecos' },
];

const ZONE_OPTIONS: Array<{ value: AttachZone; detail: string }> = [
  { value: 'arriba', detail: 'Coronilla o tope de la pieza padre' },
  { value: 'abajo', detail: 'Base inferior (patas / tentáculos)' },
  { value: 'lados', detail: 'Costados simétricos (brazos / orejas / alas)' },
  { value: 'lado-izq', detail: 'Solo lado izquierdo (pose asimétrica)' },
  { value: 'lado-der', detail: 'Solo lado derecho (pose asimétrica)' },
  { value: 'superior-lados', detail: 'Parte alta lateral (cuernitos / antenas / orejas)' },
  { value: 'frente', detail: 'Frontal +Z (hocico / mejillas ×2 / gafas)' },
  { value: 'frente-abajo', detail: 'Frente inferior del pecho (patas delanteras sentadas)' },
  { value: 'frente-izq', detail: 'Frontal izquierda' },
  { value: 'frente-der', detail: 'Frontal derecha' },
  { value: 'atras', detail: 'Espalda / -Z (cola / espinas / corona floral)' },
  { value: 'cuello', detail: 'Rodeando cuello o cintura (bufanda / collar / cinturón)' },
];

const JOIN_OPTIONS: Array<{ value: JoinType; detail: string }> = [
  { value: 'incrustado', detail: 'Embute un tubo/cuello dentro de la pieza' },
  { value: 'cosido', detail: 'Cose el borde abierto contra la superficie' },
  { value: 'aplanado', detail: 'Une con borde aplanado (sin esquina)' },
  { value: 'continuo', detail: 'Solapa suave simulando tejido continuo' },
  { value: 'parche', detail: 'Aplique plano pegado sobre la curvatura' },
  { value: 'sentado', detail: 'Patas horizontales apoyadas hacia adelante' },
];

const PIECE_TEMPLATES = [
  { label: 'CABEZA', detail: 'Pieza principal superior' },
  { label: 'CUERPO', detail: 'Torso o base raíz' },
  { label: 'PATAS (×2)', detail: 'Par de patas inferiores' },
  { label: 'BRAZOS (×2)', detail: 'Par de brazos laterales' },
  { label: 'OREJAS (×2)', detail: 'Par de orejas planas' },
  { label: 'TENTACULOS (×8)', detail: 'Anillo radial de 8 tentáculos' },
  { label: 'ALAS (×2)', detail: 'Par de alas laterales' },
  { label: 'HOCICO', detail: 'Hocico oval frontal' },
  { label: 'MEJILLAS (×2)', detail: 'Par simétrico frontal' },
  { label: 'BUFANDA', detail: 'Bufanda o collarín alrededor del cuello' },
  { label: 'TALLO', detail: 'Tallo superior' },
  { label: 'HOJA', detail: 'Hoja lateral superior' },
];

function computeProducedFromExpr(expr: string, palette: YarnColor[]): number | null {
  const res = parseCrochetPattern(`TMP\n1v: ${expr}`, palette);
  const round = res.pieces[0]?.rounds[0];
  return round && round.producedCount > 0 ? round.producedCount : null;
}

function getCurrentTokenBounds(
  text: string,
  cursorPos: number,
  boundaryRegex = /[\s,;+·•|(:=]/
): { start: number; prefix: string } {
  let start = cursorPos;
  while (start > 0 && !boundaryRegex.test(text[start - 1])) {
    start -= 1;
  }
  return { start, prefix: text.slice(start, cursorPos) };
}

function matchesPrefix(prefix: string, candidates: string[]): boolean {
  const normP = normalizeText(prefix);
  if (!normP) return true;
  return candidates.some((c) => normalizeText(c).includes(normP));
}

export function getPatternAutocomplete(
  patternText: string,
  cursorPos: number,
  palette: YarnColor[]
): AutocompleteResult {
  const safeCursor = Math.max(0, Math.min(cursorPos, patternText.length));
  const lineStart = patternText.lastIndexOf('\n', safeCursor - 1) + 1;
  const lineEndIdx = patternText.indexOf('\n', safeCursor);
  const lineEnd = lineEndIdx === -1 ? patternText.length : lineEndIdx;
  const lineBefore = patternText.slice(lineStart, safeCursor);

  const fullParsed = parseCrochetPattern(patternText, palette);
  const allPieceNames = fullParsed.pieces.map((p) => p.name);

  // Determine active piece context right before the current line
  const textBeforeLine = patternText.slice(0, lineStart);
  const beforeParsed = parseCrochetPattern(textBeforeLine, palette);
  const lastPiece = beforeParsed.pieces[beforeParsed.pieces.length - 1] ?? null;
  const lastRound = lastPiece?.rounds[lastPiece.rounds.length - 1] ?? null;

  const activePieceName = lastPiece?.name ?? null;
  const lastRoundNumber = lastRound?.roundNumber ?? 0;
  const prevProduced = lastRound?.producedCount ?? null;

  // 1. After "Color:" / "Hilo:" / "Cambio de color ("
  const colorLineMatch = lineBefore.match(
    /(?:cambio\s+(?:de\s+)?color\s*(?:\(\s*([^)]*)$|:\s*(.*)$|\s+a\s+(.*)$)|\b(?:color|hilo)\s*:\s*([^,;()]*))$/i
  );
  if (colorLineMatch) {
    const rawQuery = (
      colorLineMatch[1] ??
      colorLineMatch[2] ??
      colorLineMatch[3] ??
      colorLineMatch[4] ??
      ''
    ).trim();
    const needsCloseParen =
      /cambio\s+(?:de\s+)?color\s*\(/i.test(lineBefore) &&
      !patternText.slice(safeCursor, lineEnd).startsWith(')');
    const replaceStart = safeCursor - rawQuery.length;
    const items: AutocompleteItem[] = palette
      .filter((c) => matchesPrefix(rawQuery, [c.name, c.id]))
      .map((c) => ({
        id: `color-${c.id}`,
        label: c.name,
        insertText: needsCloseParen ? `${c.name.toLowerCase()})` : c.name.toLowerCase(),
        detail: c.hex,
        badge: 'Color',
        kind: 'color',
        colorHex: c.hex,
      }));
    const extraColors = [
      { id: 'amarillo-miel', name: 'Amarillo miel', hex: '#E5A016' },
      { id: 'rojo-vivo', name: 'Rojo vivo', hex: '#C61D23' },
    ];
    for (const extra of extraColors) {
      if (
        !items.some((it) => it.label.toLowerCase() === extra.name.toLowerCase()) &&
        matchesPrefix(rawQuery, [extra.name, extra.id])
      ) {
        items.push({
          id: `color-${extra.id}`,
          label: extra.name,
          insertText: needsCloseParen ? `${extra.name.toLowerCase()})` : extra.name.toLowerCase(),
          detail: extra.hex,
          badge: 'Color',
          kind: 'color',
          colorHex: extra.hex,
        });
      }
    }
    return {
      items,
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Paleta de hilos',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'color',
    };
  }

  // 2. After "Forma:"
  const shapeMatch = lineBefore.match(/^\s*forma\s*:\s*([A-Za-záéíóúñ\- ]*)$/i);
  if (shapeMatch) {
    const query = shapeMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    const items: AutocompleteItem[] = SHAPE_OPTIONS.filter((o) =>
      matchesPrefix(query, [o.value, o.detail])
    ).map((o) => ({
      id: `shape-${o.value}`,
      label: o.value,
      insertText: o.value,
      detail: o.detail,
      badge: 'Forma',
      kind: 'shape',
    }));
    return {
      items,
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Forma 3D',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'shape',
    };
  }

  // 2b. After "Sentido:" / "Eje:" / "Orientacion:"
  const orientationMatch = lineBefore.match(
    /^\s*(?:sentido|eje|orientaci[oó]n)\s*:\s*([A-Za-záéíóúñ\- ]*)$/i
  );
  if (orientationMatch) {
    const query = orientationMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    const items: AutocompleteItem[] = ORIENTATION_OPTIONS.filter((o) =>
      matchesPrefix(query, [o.value, o.detail])
    ).map((o) => ({
      id: `orient-${o.value}`,
      label: o.value,
      insertText: o.value,
      detail: o.detail,
      badge: 'Eje',
      kind: 'shape',
    }));
    return {
      items,
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Orientación 3D',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'orientation',
    };
  }

  // 2c. After "Relleno:"
  const stuffingMatch = lineBefore.match(/^\s*relleno\s*:\s*([A-Za-záéíóúñ\- ]*)$/i);
  if (stuffingMatch) {
    const query = stuffingMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    return {
      items: STUFFING_OPTIONS.filter((o) => matchesPrefix(query, [o.value, o.detail])).map((o) => ({
        id: `stuff-${o.value}`,
        label: o.value,
        insertText: o.value,
        detail: o.detail,
        badge: 'Relleno',
        kind: 'shape',
      })),
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Nivel de relleno físico',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'shape',
    };
  }

  // 2d. After "Cierre:"
  const closeMatch = lineBefore.match(/^\s*cierre\s*:\s*([A-Za-záéíóúñ\- ]*)$/i);
  if (closeMatch) {
    const query = closeMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    return {
      items: CLOSE_OPTIONS.filter((o) => matchesPrefix(query, [o.value, o.detail])).map((o) => ({
        id: `close-${o.value}`,
        label: o.value,
        insertText: o.value,
        detail: o.detail,
        badge: 'Cierre',
        kind: 'shape',
      })),
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Estilo de cierre',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'shape',
    };
  }

  // 2e. After "Base:"
  const baseMatch = lineBefore.match(/^\s*base\s*:\s*([A-Za-záéíóúñ\- ]*)$/i);
  if (baseMatch) {
    const query = baseMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    return {
      items: BASE_OPTIONS.filter((o) => matchesPrefix(query, [o.value, o.detail])).map((o) => ({
        id: `base-${o.value}`,
        label: o.value,
        insertText: o.value,
        detail: o.detail,
        badge: 'Base',
        kind: 'shape',
      })),
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Tipo de inicio',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'shape',
    };
  }

  // 2f. After "Tensar:"
  const tieMatch = lineBefore.match(/^\s*tensar\s*:\s*([A-Za-záéíóúñ0-9,\-% ]*)$/i);
  if (tieMatch) {
    const query = tieMatch[1].trim();
    const replaceStart = safeCursor - query.length;
    const tieOptions: AutocompleteItem[] = [
      { id: 'tie-eyes', label: 'ojos, 8v, 28%', insertText: 'ojos, 8v, 28%', detail: 'Hundir cuencas de ojos con hilo tensor interno', badge: 'Tensor', kind: 'directive' },
      { id: 'tie-rings', label: '6v-12v, 25%', insertText: '6v-12v, 25%', detail: 'Acercar dos vueltas para esculpir volumen', badge: 'Tensor', kind: 'directive' },
    ];
    return {
      items: tieOptions.filter((o) => matchesPrefix(query, [o.label, o.detail])),
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: 'Esculpido interno (tensores)',
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'shape',
    };
  }

  // 3. After "Conectar:" / "Unir a:" / "Coser a:"
  const connectMatch = lineBefore.match(/^\s*(?:conectar|unir\s+a|coser\s+a)\s*:\s*(.*)$/i);
  if (connectMatch) {
    const body = connectMatch[1];
    const segments = body.split(',');
    const segIdx = segments.length - 1;
    const rawSeg = segments[segIdx].replace(/^\s+/, '');
    const replaceStart = safeCursor - rawSeg.length;

    let items: AutocompleteItem[] = [];
    let ctx = 'Conexión';

    if (segIdx === 0) {
      ctx = 'Pieza padre';
      const headerMatchLines = textBeforeLine.split(/\r?\n/);
      let currentHeader: string | null = null;
      for (let i = headerMatchLines.length - 1; i >= 0; i -= 1) {
        const trimmed = headerMatchLines[i].trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        if (
          /^(?:color|hilo|forma|sentido|eje|orientaci[oó]n|relleno|cierre|base|tensar|unir\s+piernas?|puente|mechones?|ojos?|nariz|cejas?|boca|conectar|unir\s+a|coser\s+a|gajos|cambio\s+(?:de\s+)?color)\b/i.test(
            trimmed
          )
        ) {
          continue;
        }
        if (/^(?:\d+\s*(?:️⃣|v|r|ronda|vuelta)|rondas?\s+\d)/i.test(trimmed)) {
          // Inside an already-parsed piece's rounds — fall back to lastPiece?.name
          currentHeader = activePieceName;
          break;
        }
        const cleaned = trimmed
          .replace(/^[^\p{L}\p{N}]+/u, '')
          .replace(/\s*\([×xX]?\s*\d+\s*\)\s*$/, '')
          .replace(/\s+[×xX]\s*\d+\s*$/, '')
          .trim();
        if (cleaned && cleaned.length <= 45 && !cleaned.includes(':')) {
          currentHeader = cleaned;
          break;
        }
      }
      const excludeNorm = normalizeText(currentHeader ?? activePieceName ?? '');
      const others = allPieceNames.filter((n) => normalizeText(n) !== excludeNorm);
      items = [
        ...others.map((name) => ({
          id: `conn-parent-${name}`,
          label: name,
          insertText: name,
          detail: 'Conectar esta pieza a ' + name,
          badge: 'Pieza',
          kind: 'connect' as const,
        })),
        {
          id: 'conn-parent-raiz',
          label: 'raíz',
          insertText: 'raíz',
          detail: 'Sin padre (pieza base del ensamble)',
          badge: 'Raíz',
          kind: 'connect' as const,
        },
      ].filter((it) => matchesPrefix(rawSeg, [it.label, it.detail]));
    } else if (segIdx === 1) {
      ctx = 'Zona de unión';
      items = ZONE_OPTIONS.filter((z) => matchesPrefix(rawSeg, [z.value, z.detail])).map((z) => ({
        id: `conn-zone-${z.value}`,
        label: z.value,
        insertText: z.value,
        detail: z.detail,
        badge: 'Zona',
        kind: 'connect',
      }));
    } else if (segIdx === 2) {
      ctx = 'Tipo de unión';
      items = JOIN_OPTIONS.filter((j) => matchesPrefix(rawSeg, [j.value, j.detail])).map((j) => ({
        id: `conn-join-${j.value}`,
        label: j.value,
        insertText: j.value,
        detail: j.detail,
        badge: 'Unión',
        kind: 'connect',
      }));
    } else {
      ctx = 'Ajustes finos';
      items = [
        { id: 'conn-vuelta', label: 'vuelta 10v-12v', insertText: 'vuelta 10v-12v', detail: 'Vuelta exacta del padre donde coser la pieza', badge: 'Vuelta', kind: 'connect' as const },
        { id: 'conn-desp', label: 'desp 2 pts', insertText: 'desp 2 pts', detail: 'Desplazamiento angular en puntos sobre el padre', badge: 'Desp', kind: 'connect' as const },
        { id: 'conn-alt', label: 'altura 75%', insertText: 'altura 75%', detail: 'Altura sobre la pieza padre', badge: 'Alt', kind: 'connect' as const },
        { id: 'conn-prof', label: 'prof 78%', insertText: 'prof 78%', detail: 'Profundidad de inserción/incrustación', badge: 'Prof', kind: 'connect' as const },
        { id: 'conn-ang', label: 'ángulo 30°', insertText: 'ángulo 30°', detail: 'Inclinación en grados', badge: 'Áng', kind: 'connect' as const },
      ].filter((it) => matchesPrefix(rawSeg, [it.label, it.detail]));
    }

    return {
      items,
      replaceStart,
      replaceEnd: safeCursor,
      contextLabel: ctx,
      activePieceName,
      prevProduced,
      remainingBase: null,
      mode: 'connect',
    };
  }

  // 4. Inside a round header line (e.g. "5v: 6pb, dp")
  const inRoundMatch = lineBefore.match(
    /^\s*(?:rondas?|vueltas?|vta\.?|rnd\.?|filas?|v|r)?\s*\d+\s*v?(?:\s*[-–—a]\s*\d+\s*v?)?\s*:\s*(.*)$/i
  );
  if (inRoundMatch) {
    const exprBefore = inRoundMatch[1];
    const token = getCurrentTokenBounds(lineBefore, lineBefore.length);
    const prefixRaw = token.prefix;
    // Strip leading digit count so "6p" searches "p" and inserts "6pb" or "6pma"
    const numPrefixMatch = prefixRaw.match(/^(\d+)(.*)$/);
    const leadNum = numPrefixMatch ? numPrefixMatch[1] : '';
    const wordQuery = numPrefixMatch ? numPrefixMatch[2] : prefixRaw;

    // Measure consumed base stitches from completed expression before current token
    const completedExpr = exprBefore
      .slice(0, Math.max(0, exprBefore.length - prefixRaw.length))
      .replace(/[,;+\s]+$/, '')
      .trim();

    let consumedSoFar = 0;
    if (completedExpr) {
      const dummy = prevProduced !== null ? `1v: am de ${prevProduced}pb\n2v: ${completedExpr}` : `1v: ${completedExpr}`;
      const probe = parseCrochetPattern(`PROBE\n${dummy}`, palette);
      const rProbe = probe.pieces[0]?.rounds[probe.pieces[0].rounds.length - 1];
      if (rProbe) {
        consumedSoFar = rProbe.consumedCount;
      }
    }

    const remainingBase = prevProduced !== null ? Math.max(0, prevProduced - consumedSoFar) : null;
    const items: AutocompleteItem[] = [];

    // Smart remaining-base completion suggestions at the very top
    if (remainingBase !== null && remainingBase > 0 && !leadNum) {
      const smartFill: AutocompleteItem[] = [
        {
          id: 'rem-pb',
          label: `${remainingBase}pb`,
          insertText: `${remainingBase}pb`,
          detail: `Completa los ${remainingBase} pts base restantes`,
          badge: `Restan ${remainingBase}`,
          kind: 'stitch',
        },
        {
          id: 'rem-aum',
          label: `${remainingBase}aum`,
          insertText: `${remainingBase}aum`,
          detail: `Aumentos → ${remainingBase * 2} pts nuevos`,
          badge: `→ ${remainingBase * 2}`,
          kind: 'stitch',
        },
      ];
      if (remainingBase % 2 === 0 && remainingBase >= 2) {
        smartFill.push({
          id: 'rem-dism',
          label: `${remainingBase / 2}dism`,
          insertText: `${remainingBase / 2}dism`,
          detail: `Disminuciones → ${remainingBase / 2} pts nuevos`,
          badge: `→ ${remainingBase / 2}`,
          kind: 'stitch',
        });
      }
      items.push(...smartFill.filter((it) => matchesPrefix(wordQuery, [it.label, it.detail])));
    }

    // Filtered stitch catalog
    for (const st of STITCH_CATALOG) {
      if (st.code === 'am' && consumedSoFar > 0) continue;
      if (!matchesPrefix(wordQuery, [st.code, st.label, ...st.aliases])) continue;
      const insertText =
        st.code === 'am'
          ? 'am de 6pb'
          : leadNum
            ? `${leadNum}${st.code}`
            : st.code;
      items.push({
        id: `st-${st.code}`,
        label: leadNum && st.code !== 'am' ? `${leadNum}${st.code}` : st.code,
        insertText,
        detail: `${st.label} · ${st.description}`,
        badge: st.math,
        kind: 'stitch',
      });
    }

    // Loop / color modifiers inside round
    const extras: AutocompleteItem[] = [
      { id: 'mod-blo', label: 'BLO', insertText: 'BLO ', detail: 'Solo hebra trasera (ángulo 90°)', badge: 'Hebra', kind: 'directive' },
      { id: 'mod-flo', label: 'FLO', insertText: 'FLO ', detail: 'Solo hebra delantera (volante/borde)', badge: 'Hebra', kind: 'directive' },
      { id: 'mod-color', label: 'Cambio de color (', insertText: 'Cambio de color (', detail: 'Cambiar color de hilo en la vuelta', badge: 'Color', kind: 'directive' },
    ];
    items.push(...extras.filter((it) => matchesPrefix(prefixRaw, [it.label, it.detail])));

    const ctxLabel =
      remainingBase !== null && prevProduced !== null
        ? `${activePieceName ?? 'Vuelta'} · Base ${prevProduced} · Restan ${remainingBase}`
        : activePieceName
          ? `${activePieceName} · Puntos`
          : 'Puntos de crochet';

    return {
      items: items.slice(0, 12),
      replaceStart: lineStart + token.start,
      replaceEnd: safeCursor,
      contextLabel: ctxLabel,
      activePieceName,
      prevProduced,
      remainingBase,
      mode: 'in-round',
    };
  }

  // 5. Start of line / empty line / typing directive or header
  const query = lineBefore.trim();
  const replaceStart = lineStart + (lineBefore.length - lineBefore.trimStart().length);
  const items: AutocompleteItem[] = [];

  if (activePieceName && prevProduced !== null) {
    const nextR = lastRoundNumber + 1;
    const incExpr = buildSmartIncreaseExpr(prevProduced);
    const incTotal = computeProducedFromExpr(incExpr, palette);
    const decExpr = prevProduced >= 6 ? buildSmartDecreaseExpr(prevProduced) : null;
    const decTotal = decExpr ? computeProducedFromExpr(decExpr, palette) : null;

    items.push({
      id: 'next-inc',
      label: `${nextR}v: ${incExpr}${incTotal ? ` (${incTotal})` : ''}`,
      insertText: `${nextR}v: ${incExpr}${incTotal ? ` (${incTotal})` : ''}`,
      detail: 'Siguiente aumento estándar (+6)',
      badge: 'Aum',
      kind: 'round',
    });
    items.push({
      id: 'next-straight',
      label: `${nextR}v: ${prevProduced}pb (${prevProduced})`,
      insertText: `${nextR}v: ${prevProduced}pb (${prevProduced})`,
      detail: 'Vuelta recta sin aumentos',
      badge: 'Recta',
      kind: 'round',
    });
    items.push({
      id: 'next-range',
      label: `${nextR}v-${nextR + 2}v: ${prevProduced}pb (${prevProduced})`,
      insertText: `${nextR}v-${nextR + 2}v: ${prevProduced}pb (${prevProduced})`,
      detail: '3 vueltas seguidas rectas',
      badge: 'Rango',
      kind: 'round',
    });
    if (decExpr && decTotal) {
      items.push({
        id: 'next-dec',
        label: `${nextR}v: ${decExpr} (${decTotal})`,
        insertText: `${nextR}v: ${decExpr} (${decTotal})`,
        detail: 'Siguiente disminución estándar (-6)',
        badge: 'Dism',
        kind: 'round',
      });
    }
    items.push({
      id: 'next-blo',
      label: `${nextR}v: BLO ${prevProduced}pb (${prevProduced})`,
      insertText: `${nextR}v: BLO ${prevProduced}pb (${prevProduced})`,
      detail: 'Vuelta en hebra trasera (quiebre 90°)',
      badge: 'BLO',
      kind: 'round',
    });
  } else if (activePieceName) {
    items.push(
      {
        id: 'start-am6',
        label: '1v: am de 6pb (6)',
        insertText: '1v: am de 6pb (6)',
        detail: 'Anillo mágico estándar de 6 puntos',
        badge: 'Inicio',
        kind: 'round',
      },
      {
        id: 'start-am8',
        label: '1v: am de 8pb (8)',
        insertText: '1v: am de 8pb (8)',
        detail: 'Anillo mágico ancho de 8 puntos',
        badge: 'Inicio',
        kind: 'round',
      },
      {
        id: 'start-cad',
        label: '1v: 6cad (6)',
        insertText: '1v: 6cad (6)',
        detail: 'Base inicial con cadenetas',
        badge: 'Cadena',
        kind: 'round',
      }
    );
  }

  // Piece directives
  items.push(
    { id: 'dir-color', label: 'Color: ', insertText: 'Color: ', detail: 'Definir color base de la pieza', badge: 'Color', kind: 'directive' },
    { id: 'dir-cambio', label: 'Cambio de color (', insertText: 'Cambio de color (', detail: 'Cambiar color de hilo desde aquí', badge: 'Color', kind: 'directive' },
    { id: 'dir-conectar', label: 'Conectar: ', insertText: 'Conectar: ', detail: 'Unir esta pieza a otra en 3D', badge: 'Ensamble', kind: 'directive' },
    { id: 'dir-forma', label: 'Forma: ', insertText: 'Forma: ', detail: 'filas, hoja, corona-floral, peluca, gafas, plana…', badge: 'Forma', kind: 'directive' },
    { id: 'dir-sentido', label: 'Sentido: ', insertText: 'Sentido: ', detail: 'abajo-arriba, arriba-abajo u horizontal', badge: 'Eje', kind: 'directive' },
    { id: 'dir-ojos', label: 'Ojos: 10v-11v', insertText: 'Ojos: 10v-11v', detail: 'Ubicar ojos de seguridad entre vueltas', badge: 'Ojos', kind: 'directive' },
    { id: 'dir-nariz', label: 'Nariz: 3v-4v', insertText: 'Nariz: 3v-4v', detail: 'Ubicar nariz de seguridad en el hocico', badge: 'Nariz', kind: 'directive' },
    { id: 'dir-nariz-color', label: 'Nariz: negro', insertText: 'Nariz: negro', detail: 'Bordar nariz ovalada sobre el hocico o cabeza', badge: 'Nariz', kind: 'directive' },
    { id: 'dir-cejas', label: 'Cejas: negro', insertText: 'Cejas: negro', detail: 'Bordar cejas curvas sobre los ojos', badge: 'Cejas', kind: 'directive' },
    { id: 'dir-boca', label: 'Boca: rojo', insertText: 'Boca: rojo', detail: 'Bordar sonrisa pequeña en hocico o cabeza', badge: 'Boca', kind: 'directive' },
    { id: 'dir-gajos', label: 'Gajos: 6', insertText: 'Gajos: 6', detail: 'Esculpir 6 gajos tipo calabaza', badge: 'Gajos', kind: 'directive' },
    { id: 'dir-relleno', label: 'Relleno: ', insertText: 'Relleno: ', detail: 'firme, ligero o sin-relleno (volumen físico)', badge: 'Física', kind: 'directive' },
    { id: 'dir-cierre', label: 'Cierre: ', insertText: 'Cierre: ', detail: 'doblado (pinza real), anillo o abierto', badge: 'Física', kind: 'directive' },
    { id: 'dir-base', label: 'Base: ', insertText: 'Base: ', detail: 'cadena-oval o anillo mágico', badge: 'Base', kind: 'directive' },
    { id: 'dir-tensar', label: 'Tensar: ', insertText: 'Tensar: ', detail: 'Hilos internos (ojos, 8v, 28% o 6v-12v, 25%)', badge: 'Tensor', kind: 'directive' },
    { id: 'dir-unir-piernas', label: 'Unir piernas: 3cad', insertText: 'Unir piernas: 3cad', detail: 'Puente de cadenetas entre piernas al unir al torso', badge: 'Piernas', kind: 'directive' },
    { id: 'dir-mechones', label: 'Mechones: 16 de 14cad', insertText: 'Mechones: 16 de 14cad', detail: 'Simulación física de mechones de cabello con gravedad', badge: 'Cabello', kind: 'directive' }
  );

  // Piece header templates
  for (const tpl of PIECE_TEMPLATES) {
    items.push({
      id: `piece-${tpl.label}`,
      label: tpl.label,
      insertText: tpl.label,
      detail: tpl.detail,
      badge: 'Pieza',
      kind: 'piece',
    });
  }

  const filtered = query
    ? items.filter((it) => matchesPrefix(query, [it.label, it.detail, it.badge]))
    : items;

  const ctxLabel = activePieceName
    ? prevProduced !== null
      ? `${activePieceName} · Vuelta ${lastRoundNumber + 1} · Base ${prevProduced}`
      : `${activePieceName} · Inicio`
    : 'Nueva pieza';

  return {
    items: filtered.slice(0, 10),
    replaceStart,
    replaceEnd: safeCursor,
    contextLabel: ctxLabel,
    activePieceName,
    prevProduced,
    remainingBase: null,
    mode: activePieceName ? 'round-start' : 'piece-start',
  };
}
