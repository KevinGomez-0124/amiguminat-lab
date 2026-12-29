import type {
  AttachZone,
  JoinType,
  ParsedPattern,
  ParsedPiece,
  PieceShapeMode,
} from '../types/amigurumi';
import { normalizeText } from '../parser/crochetParser';

export type PieceRole =
  | 'body'
  | 'head'
  | 'leg'
  | 'arm'
  | 'snout'
  | 'ear'
  | 'horn'
  | 'tail'
  | 'stem'
  | 'leaf'
  | 'spot'
  | 'tentacle'
  | 'hat'
  | 'scarf'
  | 'spine'
  | 'petal'
  | 'hair'
  | 'glasses'
  | 'other';

export interface NeckTubeInfo {
  hasNeckTube: boolean;
  neckStartRoundIndex: number;
  neckRoundsCount: number;
}

export interface ResolvedPieceConnection {
  pieceId: string;
  parentId: string | null;
  parentName: string | null;
  role: PieceRole;
  zone: AttachZone;
  joinType: JoinType;
  shapeMode: PieceShapeMode;
  heightRatio: number;
  insertDepth: number;
  angleDeg: number;
  attachRowRange?: [number, number] | null;
  azimuthOffsetStitches?: number;
  explicit: boolean;
  autoSummary: string;
}

export interface AssemblyGraph {
  rootId: string | null;
  nodes: ResolvedPieceConnection[];
  byId: Map<string, ResolvedPieceConnection>;
  childrenByParent: Map<string | null, ResolvedPieceConnection[]>;
  topoOrder: ResolvedPieceConnection[];
}

export function detectPieceRole(pieceName: string): PieceRole {
  const norm = normalizeText(pieceName);
  if (/(cabello|pelo|peluca|flequillo|mechon)/.test(norm)) return 'hair';
  if (/(gafas|lentes|anteojos|antifaz)/.test(norm)) return 'glasses';
  if (/(petalo|girasol|corona\s*floral)/.test(norm)) return 'petal';
  if (/(mejilla|cachete|mancha|lunar|parche|peca)/.test(norm)) return 'spot';
  if (/(tentaculo|pulpo)/.test(norm)) return 'tentacle';
  if (/(sombrero|gorro|corona|mono|lazo|flor|boina)/.test(norm)) return 'hat';
  if (/(bufanda|chalina|collar|cinturon|cinta|corbatin)/.test(norm)) return 'scarf';
  if (/(espina|cresta|aleta\s+dorsal|pua)/.test(norm)) return 'spine';
  if (/(cuerpo|torso|panza|barriga|calabaza)/.test(norm)) return 'body';
  if (/(cabeza|craneo)/.test(norm)) return 'head';
  if (/(pata|pierna|pie)/.test(norm)) return 'leg';
  if (/(brazo|ala|aleta|mano)/.test(norm)) return 'arm';
  if (/(hocico|nariz|trompa|pico)/.test(norm)) return 'snout';
  if (/oreja/.test(norm)) return 'ear';
  if (/(cuern|osicono|antena)/.test(norm)) return 'horn';
  if (/(cola|rabito|rabo)/.test(norm)) return 'tail';
  if (/(tallo|cabito|pedunculo|ramita|palito)/.test(norm)) return 'stem';
  if (/(hoja|hojita)/.test(norm)) return 'leaf';
  return 'other';
}

export function detectNeckTubeInfo(piece: ParsedPiece): NeckTubeInfo {
  const rounds = piece.rounds;
  if (rounds.length < 8) {
    return { hasNeckTube: false, neckStartRoundIndex: -1, neckRoundsCount: 0 };
  }

  let maxStitches = 0;
  let maxIdx = 0;
  for (let i = 0; i < rounds.length; i += 1) {
    if (rounds[i].producedCount > maxStitches) {
      maxStitches = rounds[i].producedCount;
      maxIdx = i;
    }
  }

  if (maxStitches < 18) {
    return { hasNeckTube: false, neckStartRoundIndex: -1, neckRoundsCount: 0 };
  }

  const threshold = maxStitches * 0.55;
  let neckCount = 0;
  let idx = rounds.length - 1;
  while (idx > maxIdx && rounds[idx].producedCount <= threshold) {
    neckCount += 1;
    idx -= 1;
  }

  if (neckCount >= 2) {
    return {
      hasNeckTube: true,
      neckStartRoundIndex: rounds.length - neckCount,
      neckRoundsCount: neckCount,
    };
  }

  return { hasNeckTube: false, neckStartRoundIndex: -1, neckRoundsCount: 0 };
}

function defaultShapeForRole(role: PieceRole): PieceShapeMode {
  switch (role) {
    case 'arm':
      return 'borde-aplanado';
    case 'ear':
      return 'plana';
    case 'leaf':
      return 'hoja';
    case 'petal':
      return 'corona-floral';
    case 'hair':
      return 'peluca';
    case 'glasses':
      return 'gafas';
    case 'snout':
      return 'oval';
    case 'spot':
      return 'parche';
    case 'scarf':
      return 'bufanda';
    default:
      return 'normal';
  }
}

export function inferDefaultConnection(
  piece: ParsedPiece,
  allPieces: ParsedPiece[]
): ResolvedPieceConnection {
  const role = detectPieceRole(piece.name);
  const normName = normalizeText(piece.name);
  const body = allPieces.find((p) => detectPieceRole(p.name) === 'body') ?? null;
  const head = allPieces.find((p) => detectPieceRole(p.name) === 'head') ?? null;
  const effectiveShape =
    piece.shapeMode && piece.shapeMode !== 'normal'
      ? piece.shapeMode
      : defaultShapeForRole(role);

  const mk = (
    parent: ParsedPiece | null,
    zone: AttachZone,
    joinType: JoinType,
    heightRatio: number,
    insertDepth: number,
    angleDeg: number,
    autoSummary: string,
    shapeMode: PieceShapeMode = effectiveShape
  ): ResolvedPieceConnection => ({
    pieceId: piece.id,
    parentId: parent && parent.id !== piece.id ? parent.id : null,
    parentName: parent && parent.id !== piece.id ? parent.name : null,
    role,
    zone,
    joinType,
    shapeMode,
    heightRatio,
    insertDepth,
    angleDeg,
    explicit: false,
    autoSummary,
  });

  if (role === 'body') {
    return mk(null, 'abajo', 'continuo', 0, 0, 0, 'Pieza raíz (base del ensamble)');
  }

  if (role === 'head') {
    if (body) {
      const neckInfo = detectNeckTubeInfo(body);
      if (neckInfo.hasNeckTube) {
        return mk(
          body,
          'arriba',
          'incrustado',
          1.0,
          0.78,
          0,
          `Incrustada en cuello de ${body.name} (78%)`
        );
      }
      return mk(body, 'arriba', 'cosido', 1.0, 0.16, 0, `Cosida arriba de ${body.name}`);
    }
    return mk(null, 'abajo', 'continuo', 0, 0, 0, 'Pieza raíz');
  }

  if (role === 'leg') {
    return body
      ? mk(body, 'abajo', 'continuo', 0, 0.36, 3, `Unida en continuo bajo ${body.name}`)
      : mk(null, 'abajo', 'continuo', 0, 0, 0, 'Pieza base');
  }

  if (role === 'arm') {
    const isWing = /(ala|aleta)/.test(normName);
    return body
      ? mk(
          body,
          'lados',
          'aplanado',
          isWing ? 0.62 : 0.76,
          isWing ? 0.18 : 0.24,
          isWing ? 18 : 36,
          isWing ? `Alas planas en lados de ${body.name}` : `Borde aplanado en lados de ${body.name}`,
          piece.shapeMode !== 'normal' ? piece.shapeMode : isWing ? 'plana' : 'borde-aplanado'
        )
      : mk(null, 'lados', 'aplanado', 0.76, 0.24, 36, 'Sin cuerpo padre');
  }

  if (role === 'tentacle') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'abajo', 'cosido', 0, 0.18, 44, `Anillo radial bajo ${parent.name}`)
      : mk(null, 'abajo', 'cosido', 0, 0.18, 44, 'Tentáculos base');
  }

  if (role === 'hat') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'arriba', 'cosido', 1.0, 0.12, 0, `Apoyado arriba de ${parent.name}`)
      : mk(null, 'arriba', 'cosido', 1.0, 0.12, 0, 'Accesorio superior');
  }

  if (role === 'scarf') {
    const parent = body ?? head;
    return parent
      ? mk(
          parent,
          'cuello',
          'cosido',
          0.96,
          0.1,
          0,
          `Rodeando cuello de ${parent.name}`,
          piece.shapeMode !== 'normal' ? piece.shapeMode : 'bufanda'
        )
      : mk(null, 'cuello', 'cosido', 0.96, 0.1, 0, 'Bufanda suelta', 'bufanda');
  }

  if (role === 'spine') {
    const parent = body ?? head;
    return parent
      ? mk(parent, 'atras', 'cosido', 0.52, 0.18, 0, `Alineadas atrás de ${parent.name}`)
      : mk(null, 'atras', 'cosido', 0.52, 0.18, 0, 'Espinas sueltas');
  }

  if (role === 'snout') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'frente', 'cosido', 0.32, 0.16, 0, `Hocico oval al frente de ${parent.name}`)
      : mk(null, 'frente', 'cosido', 0.32, 0.16, 0, 'Sin cabeza padre');
  }

  if (role === 'ear') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'lados', 'aplanado', 0.77, 0.2, 24, `Oreja plana en lados de ${parent.name}`)
      : mk(null, 'lados', 'aplanado', 0.77, 0.2, 24, 'Sin cabeza padre');
  }

  if (role === 'horn') {
    const parent = head ?? body;
    return parent
      ? mk(
          parent,
          'superior-lados',
          'cosido',
          0.94,
          0.24,
          12,
          `Cosidos arriba de ${parent.name}`
        )
      : mk(null, 'superior-lados', 'cosido', 0.94, 0.24, 12, 'Sin cabeza padre');
  }

  if (role === 'spot') {
    const isCheek = /(mejilla|cachete)/.test(normName);
    const wantsHead = isCheek || /(cabeza|frente|cara|ojo)/.test(normName);
    const parent = wantsHead ? head ?? body : body ?? head;
    if (parent && isCheek) {
      return mk(
        parent,
        'frente',
        'parche',
        0.28,
        0.04,
        0,
        `Mejillas simétricas sobre ${parent.name}`,
        piece.shapeMode !== 'normal' ? piece.shapeMode : 'parche'
      );
    }
    if (parent && detectPieceRole(parent.name) === 'head') {
      return mk(
        parent,
        'frente-izq',
        'parche',
        0.78,
        0.04,
        0,
        `Parche sobre frente de ${parent.name}`,
        piece.shapeMode !== 'normal' ? piece.shapeMode : 'parche'
      );
    }
    if (parent) {
      return mk(
        parent,
        'frente-der',
        'parche',
        0.56,
        0.04,
        0,
        `Parche sobre pecho de ${parent.name}`,
        piece.shapeMode !== 'normal' ? piece.shapeMode : 'parche'
      );
    }
    return mk(null, 'frente', 'parche', 0.5, 0.04, 0, 'Parche suelto', 'parche');
  }

  if (role === 'tail') {
    return body
      ? mk(body, 'atras', 'cosido', 0.28, 0.2, 55, `Cosida atrás de ${body.name}`)
      : mk(null, 'atras', 'cosido', 0.28, 0.2, 55, 'Sin cuerpo padre');
  }

  if (role === 'hair') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'arriba', 'cosido', 1.0, 0.08, 0, `Peluca sobre ${parent.name}`, piece.shapeMode !== 'normal' ? piece.shapeMode : 'peluca')
      : mk(null, 'arriba', 'cosido', 1.0, 0.08, 0, 'Peluca suelta', 'peluca');
  }

  if (role === 'glasses') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'frente', 'parche', 0.5, 0.04, 0, `Gafas al frente de ${parent.name}`, piece.shapeMode !== 'normal' ? piece.shapeMode : 'gafas')
      : mk(null, 'frente', 'parche', 0.5, 0.04, 0, 'Gafas sueltas', 'gafas');
  }

  if (role === 'petal') {
    const parent = head ?? body;
    return parent
      ? mk(parent, 'atras', 'cosido', 0.5, 0.12, 0, `Corona floral tras ${parent.name}`, piece.shapeMode !== 'normal' ? piece.shapeMode : 'corona-floral')
      : mk(null, 'atras', 'cosido', 0.5, 0.12, 0, 'Corona floral suelta', 'corona-floral');
  }

  if (role === 'stem') {
    const parent = body ?? head;
    return parent
      ? mk(parent, 'arriba', 'cosido', 1.0, 0.22, 8, `Encajado arriba de ${parent.name}`)
      : mk(null, 'arriba', 'cosido', 1.0, 0.22, 8, 'Sin cuerpo padre');
  }

  if (role === 'leaf') {
    const stem = allPieces.find((p) => detectPieceRole(p.name) === 'stem') ?? null;
    if (stem && !body) {
      return mk(
        stem,
        'lados',
        'aplanado',
        0.52,
        0.14,
        32,
        `Hojas sobre tallo ${stem.name}`,
        piece.shapeMode !== 'normal' ? piece.shapeMode : 'hoja'
      );
    }
    const parent = body ?? head;
    return parent
      ? mk(
          parent,
          'arriba',
          'aplanado',
          0.98,
          0.14,
          48,
          `Junto al tallo en ${parent.name}`,
          piece.shapeMode !== 'normal' ? piece.shapeMode : 'hoja'
        )
      : mk(null, 'arriba', 'aplanado', 0.98, 0.14, 48, 'Sin cuerpo padre', 'hoja');
  }

  return mk(null, 'arriba', 'cosido', 0.5, 0.15, 0, 'Pieza independiente');
}

function findParentPieceByName(
  parentName: string | null,
  currentId: string,
  allPieces: ParsedPiece[]
): ParsedPiece | null {
  if (!parentName) return null;
  const target = normalizeText(parentName);
  if (!target) return null;
  const exact = allPieces.find(
    (p) => p.id !== currentId && normalizeText(p.name) === target
  );
  if (exact) return exact;
  return (
    allPieces.find((p) => {
      if (p.id === currentId) return false;
      const n = normalizeText(p.name);
      return n.includes(target) || target.includes(n);
    }) ?? null
  );
}

function wouldCreateCycle(
  pieceId: string,
  candidateParentId: string,
  parentMap: Map<string, string | null>
): boolean {
  let cursor: string | null = candidateParentId;
  const visited = new Set<string>([pieceId]);
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor) ?? null;
  }
  return false;
}

export const JOIN_TYPE_LABELS: Record<JoinType, string> = {
  incrustado: 'Incrustado',
  cosido: 'Cosido',
  aplanado: 'Aplanado',
  continuo: 'Continuo',
  parche: 'Parche',
  sentado: 'Sentado (adelante)',
};

export const ATTACH_ZONE_LABELS: Record<AttachZone, string> = {
  arriba: 'Arriba',
  abajo: 'Abajo',
  lados: 'Lados',
  'lado-izq': 'Lado izq.',
  'lado-der': 'Lado der.',
  'superior-lados': 'Superior / lados',
  frente: 'Frente',
  'frente-abajo': 'Frente abajo',
  'frente-izq': 'Frente izq.',
  'frente-der': 'Frente der.',
  atras: 'Atrás',
  cuello: 'Cuello / cintura',
};

export const SHAPE_MODE_LABELS: Record<PieceShapeMode, string> = {
  normal: 'Normal (3D)',
  'borde-aplanado': 'Borde aplanado',
  plana: 'Plana (oreja)',
  filas: 'Filas planas (ida/vuelta)',
  hoja: 'Hoja ovalada',
  'corona-floral': 'Corona floral / pétalos',
  peluca: 'Peluca / mechones',
  gafas: 'Gafas / lentes',
  oval: 'Oval (hocico)',
  parche: 'Parche (mancha)',
  bufanda: 'Bufanda / collarín',
};

export function resolveAssemblyGraph(pattern: ParsedPattern): AssemblyGraph {
  const pieces = pattern.pieces;
  const nodes: ResolvedPieceConnection[] = [];
  const byId = new Map<string, ResolvedPieceConnection>();
  const parentMap = new Map<string, string | null>();

  for (const piece of pieces) {
    const inferred = inferDefaultConnection(piece, pieces);
    let resolved: ResolvedPieceConnection = inferred;

    if (piece.connection && piece.connection.explicit) {
      const conn = piece.connection;
      const parentPiece = findParentPieceByName(conn.parentName, piece.id, pieces);
      const joinLabel = JOIN_TYPE_LABELS[conn.joinType];
      const depthPct = Math.round((conn.insertDepth ?? inferred.insertDepth) * 100);
      let computedHeightRatio = conn.heightRatio ?? inferred.heightRatio;
      if (
        conn.heightRatio === undefined &&
        conn.attachRowRange &&
        parentPiece &&
        parentPiece.rounds.length > 1
      ) {
        const midR = (conn.attachRowRange[0] + conn.attachRowRange[1]) * 0.5;
        const firstR = parentPiece.rounds[0].roundNumber;
        const lastR = parentPiece.rounds[parentPiece.rounds.length - 1].roundNumber;
        if (lastR > firstR) {
          computedHeightRatio = Math.max(0.02, Math.min(0.98, (midR - firstR) / (lastR - firstR)));
        }
      }
      const rowSuffix = conn.attachRowRange
        ? conn.attachRowRange[0] === conn.attachRowRange[1]
          ? ` (${conn.attachRowRange[0]}v)`
          : ` (${conn.attachRowRange[0]}v-${conn.attachRowRange[1]}v)`
        : '';
      resolved = {
        pieceId: piece.id,
        parentId: parentPiece ? parentPiece.id : null,
        parentName: parentPiece ? parentPiece.name : conn.parentName,
        role: inferred.role,
        zone: conn.zone ?? inferred.zone,
        joinType: conn.joinType ?? inferred.joinType,
        shapeMode:
          piece.shapeMode && piece.shapeMode !== 'normal'
            ? piece.shapeMode
            : defaultShapeForRole(inferred.role),
        heightRatio: computedHeightRatio,
        insertDepth: conn.insertDepth ?? inferred.insertDepth,
        angleDeg: conn.angleDeg ?? inferred.angleDeg,
        ...(conn.attachRowRange
          ? { attachRowRange: [...conn.attachRowRange] as [number, number] }
          : {}),
        ...(conn.azimuthOffsetStitches !== undefined
          ? { azimuthOffsetStitches: conn.azimuthOffsetStitches }
          : {}),
        explicit: true,
        autoSummary: parentPiece
          ? `${joinLabel} en ${ATTACH_ZONE_LABELS[conn.zone].toLowerCase()} de ${parentPiece.name}${rowSuffix} (${depthPct}%)`
          : 'Pieza raíz (explícita)',
      };
    } else if (piece.connection && piece.connection.attachRowRange) {
      const conn = piece.connection;
      const parentPiece =
        (conn.parentName ? findParentPieceByName(conn.parentName, piece.id, pieces) : null) ??
        (inferred.parentId ? pieces.find((p) => p.id === inferred.parentId) ?? null : null);
      let computedHeightRatio = inferred.heightRatio;
      if (parentPiece && parentPiece.rounds.length > 1) {
        const midR = (conn.attachRowRange![0] + conn.attachRowRange![1]) * 0.5;
        const firstR = parentPiece.rounds[0].roundNumber;
        const lastR = parentPiece.rounds[parentPiece.rounds.length - 1].roundNumber;
        if (lastR > firstR) {
          computedHeightRatio = Math.max(0.02, Math.min(0.98, (midR - firstR) / (lastR - firstR)));
        }
      }
      const rowSuffix =
        conn.attachRowRange![0] === conn.attachRowRange![1]
          ? ` (${conn.attachRowRange![0]}v)`
          : ` (${conn.attachRowRange![0]}v-${conn.attachRowRange![1]}v)`;
      resolved = {
        ...inferred,
        parentId: parentPiece ? parentPiece.id : inferred.parentId,
        parentName: parentPiece ? parentPiece.name : inferred.parentName,
        heightRatio: computedHeightRatio,
        attachRowRange: [...conn.attachRowRange!] as [number, number],
        autoSummary: `${inferred.autoSummary}${rowSuffix}`,
      };
    }

    nodes.push(resolved);
    byId.set(piece.id, resolved);
    parentMap.set(piece.id, resolved.parentId);
  }

  // Break any accidental self-loops or cycles safely
  for (const node of nodes) {
    if (node.parentId && wouldCreateCycle(node.pieceId, node.parentId, new Map(parentMap))) {
      // Only break the link if walking upward actually returns to this node
      let cursor: string | null = node.parentId;
      let cycleDetected = false;
      const seen = new Set<string>([node.pieceId]);
      while (cursor) {
        if (seen.has(cursor)) {
          cycleDetected = true;
          break;
        }
        seen.add(cursor);
        cursor = parentMap.get(cursor) ?? null;
      }
      if (cycleDetected) {
        node.parentId = null;
        node.parentName = null;
        parentMap.set(node.pieceId, null);
        node.autoSummary = 'Ciclo corregido (raíz)';
      }
    }
  }

  const childrenByParent = new Map<string | null, ResolvedPieceConnection[]>();
  for (const node of nodes) {
    const key = node.parentId ?? null;
    const list = childrenByParent.get(key) ?? [];
    list.push(node);
    childrenByParent.set(key, list);
  }

  // Determine root piece (prefer body, then first parentless node)
  const rootNode =
    nodes.find((n) => n.parentId === null && n.role === 'body') ??
    nodes.find((n) => n.parentId === null) ??
    nodes[0] ??
    null;

  // Topological traversal (parents before children)
  const topoOrder: ResolvedPieceConnection[] = [];
  const emitted = new Set<string>();
  const visit = (node: ResolvedPieceConnection) => {
    if (emitted.has(node.pieceId)) return;
    if (node.parentId) {
      const parent = byId.get(node.parentId);
      if (parent && !emitted.has(parent.pieceId)) {
        visit(parent);
      }
    }
    emitted.add(node.pieceId);
    topoOrder.push(node);
  };
  for (const node of nodes) {
    visit(node);
  }

  return {
    rootId: rootNode?.pieceId ?? null,
    nodes,
    byId,
    childrenByParent,
    topoOrder,
  };
}
