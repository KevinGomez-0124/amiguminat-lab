import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  GitBranch,
  Link2,
  RotateCcw,
  ScanEye,
} from 'lucide-react';
import type {
  AttachZone,
  JoinType,
  ParsedPattern,
  PieceOrientation,
  PieceShapeMode,
  RenderMode,
  YarnColor,
} from '../types/amigurumi';
import {
  ATTACH_ZONE_LABELS,
  JOIN_TYPE_LABELS,
  SHAPE_MODE_LABELS,
  resolveAssemblyGraph,
  type ResolvedPieceConnection,
} from '../engine/assemblyGraph';
import { parseToVisualModel, serializeVisualModel } from '../parser/patternSerializer';

interface AssemblyConnectionsPanelProps {
  parsed: ParsedPattern;
  patternText: string;
  palette: YarnColor[];
  onPatternTextChange: (next: string) => void;
  renderMode: RenderMode;
  onRenderModeChange: (mode: RenderMode) => void;
}

const JOIN_TYPES: JoinType[] = ['incrustado', 'cosido', 'aplanado', 'continuo', 'parche', 'sentado'];
const ORIENTATIONS: Array<{ value: PieceOrientation; label: string }> = [
  { value: 'abajo-arriba', label: 'Base → arriba' },
  { value: 'arriba-abajo', label: 'Arriba → abajo' },
  { value: 'horizontal', label: 'Horizontal (hocico)' },
];
const ATTACH_ZONES: AttachZone[] = [
  'arriba',
  'abajo',
  'lados',
  'lado-izq',
  'lado-der',
  'superior-lados',
  'frente',
  'frente-abajo',
  'frente-izq',
  'frente-der',
  'atras',
  'cuello',
];
const SHAPE_MODES: PieceShapeMode[] = [
  'normal',
  'borde-aplanado',
  'plana',
  'filas',
  'hoja',
  'corona-floral',
  'peluca',
  'gafas',
  'oval',
  'parche',
  'bufanda',
];

const JOIN_BADGE_STYLES: Record<JoinType, string> = {
  incrustado: 'bg-amber-100 text-amber-900 border-amber-300',
  cosido: 'bg-pastel-soft text-charcoal/80 border-pastel',
  aplanado: 'bg-sky-50 text-sky-800 border-sky-200',
  continuo: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  parche: 'bg-orange-50 text-orange-800 border-orange-200',
  sentado: 'bg-teal-50 text-teal-800 border-teal-200',
};

function getDescendants(
  rootId: string,
  childrenByParent: Map<string | null, ResolvedPieceConnection[]>
): Set<string> {
  const blocked = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const kids = childrenByParent.get(id) ?? [];
    for (const kid of kids) {
      if (!blocked.has(kid.pieceId)) {
        blocked.add(kid.pieceId);
        queue.push(kid.pieceId);
      }
    }
  }
  return blocked;
}

export function AssemblyConnectionsPanel({
  parsed,
  patternText,
  palette,
  onPatternTextChange,
  renderMode,
  onRenderModeChange,
}: AssemblyConnectionsPanelProps) {
  const graph = useMemo(() => resolveAssemblyGraph(parsed), [parsed]);
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    const head = parsed.pieces.find((p) => p.name.toLowerCase().includes('cabeza'));
    return head?.id ?? parsed.pieces[0]?.id ?? null;
  });

  const piecesById = useMemo(
    () => new Map(parsed.pieces.map((p) => [p.id, p])),
    [parsed.pieces]
  );

  const updatePieceConnection = (
    pieceId: string,
    patch: Partial<{
      parentName: string | null;
      zone: AttachZone;
      joinType: JoinType;
      heightRatio: number;
      insertDepth: number;
      angleDeg: number;
      shapeMode: PieceShapeMode;
      orientation: PieceOrientation;
    }>
  ) => {
    const visual = parseToVisualModel(patternText, palette);
    const resolved = graph.byId.get(pieceId);
    if (!resolved) return;

    const next = visual.map((vp) => {
      if (vp.id !== pieceId) return vp;
      const nextShape = patch.shapeMode ?? vp.shapeMode;
      const nextOrientation = patch.orientation ?? vp.orientation;
      const nextParent =
        patch.parentName !== undefined ? patch.parentName : resolved.parentName;
      return {
        ...vp,
        shapeMode: nextShape,
        orientation: nextOrientation,
        connection: {
          parentName: nextParent,
          zone: patch.zone ?? resolved.zone,
          joinType: patch.joinType ?? resolved.joinType,
          heightRatio: patch.heightRatio ?? resolved.heightRatio,
          insertDepth: patch.insertDepth ?? resolved.insertDepth,
          angleDeg: patch.angleDeg ?? resolved.angleDeg,
          explicit: true,
        },
      };
    });

    onPatternTextChange(serializeVisualModel(next));
  };

  const resetPieceToAuto = (pieceId: string) => {
    const visual = parseToVisualModel(patternText, palette);
    const next = visual.map((vp) =>
      vp.id === pieceId
        ? {
            ...vp,
            connection: null,
            shapeMode: 'normal' as PieceShapeMode,
            orientation: 'abajo-arriba' as PieceOrientation,
          }
        : vp
    );
    onPatternTextChange(serializeVisualModel(next));
  };

  const renderTreeNode = (node: ResolvedPieceConnection, depth: number) => {
    const piece = piecesById.get(node.pieceId);
    if (!piece) return null;
    const kids = graph.childrenByParent.get(node.pieceId) ?? [];
    const colorHex = piece.rounds[0]?.colorHex ?? '#F68C84';

    return (
      <div key={`tree-${node.pieceId}`}>
        <button
          type="button"
          onClick={() => setExpandedId(node.pieceId)}
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          className={`flex w-full items-center justify-between gap-1.5 rounded-lg py-1 pr-2 text-left text-[11px] transition ${
            expandedId === node.pieceId
              ? 'bg-pastel text-charcoal font-bold'
              : 'hover:bg-pastel-soft text-charcoal/85'
          }`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {depth > 0 && <span className="font-mono text-charcoal/35">└</span>}
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
              style={{ backgroundColor: colorHex }}
            />
            <span className="truncate">{piece.displayName}</span>
          </span>
          {node.parentId && (
            <span
              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold ${
                JOIN_BADGE_STYLES[node.joinType]
              }`}
            >
              {JOIN_TYPE_LABELS[node.joinType]}
              {node.joinType === 'incrustado' ? ` ${Math.round(node.insertDepth * 100)}%` : ''}
            </span>
          )}
        </button>
        {kids.map((kid) => renderTreeNode(kid, depth + 1))}
      </div>
    );
  };

  const rootNodes = graph.childrenByParent.get(null) ?? [];

  return (
    <div className="soft-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto bg-[#FFFBF9] p-2.5">
      {/* Compact X-Ray toggle banner */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-pastel bg-pastel-soft/65 px-2.5 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-display text-xs font-bold text-charcoal">
            <GitBranch className="h-3.5 w-3.5 text-coral-dark" />
            Mapa de ensamble
          </div>
          <p className="text-[10px] text-charcoal/65">
            Define cómo se incrustan, cosen o apoyan las piezas
          </p>
        </div>
        <button
          id="assembly-toggle-xray"
          type="button"
          onClick={() =>
            onRenderModeChange(renderMode === 'connections' ? 'fabric' : 'connections')
          }
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold transition ${
            renderMode === 'connections'
              ? 'border-amber-400 bg-yellow text-charcoal shadow-2xs'
              : 'border-coral/40 bg-cream text-coral-dark hover:bg-pastel'
          }`}
          title="Ver uniones y cuello incrustado en rayos X"
        >
          <ScanEye className="h-3.5 w-3.5" />
          <span>{renderMode === 'connections' ? 'Viendo Uniones' : 'Ver Rayos X'}</span>
        </button>
      </div>

      {/* Hierarchy Tree */}
      {rootNodes.length > 0 && (
        <div
          id="assembly-tree"
          className="space-y-0.5 rounded-xl border border-pastel bg-cream p-1.5"
        >
          {rootNodes.map((node) => renderTreeNode(node, 0))}
        </div>
      )}

      {/* Editable piece cards */}
      {parsed.pieces.length === 0 ? (
        <p className="rounded-xl border border-dashed border-pastel p-4 text-center text-xs text-charcoal/55">
          Agrega piezas en <strong>Visual</strong> o <strong>Código</strong> para conectarlas.
        </p>
      ) : (
        <div className="space-y-1.5">
          {parsed.pieces.map((piece) => {
            const node = graph.byId.get(piece.id);
            if (!node) return null;
            const isOpen = expandedId === piece.id;
            const blockedParents = getDescendants(piece.id, graph.childrenByParent);
            const validParents = parsed.pieces.filter((cand) => !blockedParents.has(cand.id));
            const colorHex = piece.rounds[0]?.colorHex ?? '#F68C84';

            return (
              <div
                key={piece.id}
                className="overflow-hidden rounded-xl border border-pastel bg-cream shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : piece.id)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition hover:bg-pastel-soft/50"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-charcoal/50" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-charcoal/50" />
                    )}
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: colorHex }}
                    />
                    <span className="truncate font-display text-xs font-bold text-charcoal">
                      {piece.displayName}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-charcoal/60">
                    <Link2 className="h-3 w-3 text-coral-dark" />
                    {node.parentName ? node.parentName : 'Raíz'}
                  </span>
                </button>

                {isOpen && (
                  <div className="space-y-2 border-t border-pastel/75 bg-[#FFFDFB] px-2.5 py-2.5 text-[11px]">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-0.5 font-semibold text-charcoal/75">
                        <span className="text-[10px] uppercase tracking-wide text-charcoal/50">
                          Se conecta a
                        </span>
                        <select
                          aria-label={`Pieza padre de ${piece.name}`}
                          value={node.parentName ?? ''}
                          onChange={(e) =>
                            updatePieceConnection(piece.id, {
                              parentName: e.target.value || null,
                            })
                          }
                          className="rounded-lg border border-pastel bg-white px-1.5 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
                        >
                          <option value="">Ninguna (raíz)</option>
                          {validParents.map((cand) => (
                            <option key={cand.id} value={cand.name}>
                              {cand.displayName}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-0.5 font-semibold text-charcoal/75">
                        <span className="text-[10px] uppercase tracking-wide text-charcoal/50">
                          Forma 3D
                        </span>
                        <select
                          aria-label={`Forma de ${piece.name}`}
                          value={node.shapeMode}
                          onChange={(e) =>
                            updatePieceConnection(piece.id, {
                              shapeMode: e.target.value as PieceShapeMode,
                            })
                          }
                          className="rounded-lg border border-pastel bg-white px-1.5 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
                        >
                          {SHAPE_MODES.map((m) => (
                            <option key={m} value={m}>
                              {SHAPE_MODE_LABELS[m]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="flex flex-col gap-0.5 font-semibold text-charcoal/75">
                      <span className="text-[10px] uppercase tracking-wide text-charcoal/50">
                        Sentido de tejido
                      </span>
                      <select
                        aria-label={`Sentido de ${piece.name}`}
                        value={piece.orientation}
                        onChange={(e) =>
                          updatePieceConnection(piece.id, {
                            orientation: e.target.value as PieceOrientation,
                          })
                        }
                        className="rounded-lg border border-pastel bg-white px-1.5 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
                      >
                        {ORIENTATIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    {node.parentName && (
                      <>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5 font-semibold text-charcoal/75">
                            <span className="text-[10px] uppercase tracking-wide text-charcoal/50">
                              Tipo de unión
                            </span>
                            <select
                              aria-label={`Tipo de unión de ${piece.name}`}
                              value={node.joinType}
                              onChange={(e) =>
                                updatePieceConnection(piece.id, {
                                  joinType: e.target.value as JoinType,
                                })
                              }
                              className="rounded-lg border border-pastel bg-white px-1.5 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
                            >
                              {JOIN_TYPES.map((jt) => (
                                <option key={jt} value={jt}>
                                  {JOIN_TYPE_LABELS[jt]}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-0.5 font-semibold text-charcoal/75">
                            <span className="text-[10px] uppercase tracking-wide text-charcoal/50">
                              Zona
                            </span>
                            <select
                              aria-label={`Zona de unión de ${piece.name}`}
                              value={node.zone}
                              onChange={(e) =>
                                updatePieceConnection(piece.id, {
                                  zone: e.target.value as AttachZone,
                                })
                              }
                              className="rounded-lg border border-pastel bg-white px-1.5 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
                            >
                              {ATTACH_ZONES.map((z) => (
                                <option key={z} value={z}>
                                  {ATTACH_ZONE_LABELS[z]}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div className="space-y-1.5 pt-0.5">
                          <label className="flex items-center justify-between gap-2 text-[10px] font-bold text-charcoal/70">
                            <span>Altura</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={Math.round(node.heightRatio * 100)}
                              onChange={(e) =>
                                updatePieceConnection(piece.id, {
                                  heightRatio: Number(e.target.value) / 100,
                                })
                              }
                              aria-label={`Altura de unión de ${piece.name}`}
                              className="amiguminat-slider flex-1"
                            />
                            <span className="w-9 text-right font-mono text-charcoal">
                              {Math.round(node.heightRatio * 100)}%
                            </span>
                          </label>

                          <label className="flex items-center justify-between gap-2 text-[10px] font-bold text-charcoal/70">
                            <span>Incrustación</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              data-piece={piece.id}
                              value={Math.round(node.insertDepth * 100)}
                              onChange={(e) =>
                                updatePieceConnection(piece.id, {
                                  insertDepth: Number(e.target.value) / 100,
                                })
                              }
                              aria-label={`Incrustación de ${piece.name}`}
                              className="amiguminat-slider flex-1"
                            />
                            <span className="w-9 text-right font-mono text-charcoal">
                              {Math.round(node.insertDepth * 100)}%
                            </span>
                          </label>

                          <label className="flex items-center justify-between gap-2 text-[10px] font-bold text-charcoal/70">
                            <span>Ángulo</span>
                            <input
                              type="range"
                              min={-180}
                              max={180}
                              step={1}
                              value={Math.round(node.angleDeg)}
                              onChange={(e) =>
                                updatePieceConnection(piece.id, {
                                  angleDeg: Number(e.target.value),
                                })
                              }
                              aria-label={`Ángulo de ${piece.name}`}
                              className="amiguminat-slider flex-1"
                            />
                            <span className="w-9 text-right font-mono text-charcoal">
                              {Math.round(node.angleDeg)}°
                            </span>
                          </label>
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-between gap-2 border-t border-pastel/60 pt-1.5">
                      <span className="truncate text-[10px] text-charcoal/60">
                        {node.autoSummary}
                      </span>
                      <button
                        type="button"
                        onClick={() => resetPieceToAuto(piece.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-pastel bg-pastel-soft/60 px-1.5 py-0.5 text-[10px] font-bold text-charcoal/75 transition hover:border-coral hover:bg-pastel"
                        title="Volver a conexión automática"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        Auto
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
