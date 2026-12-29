import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Eye, EyeOff, Grid2X2, Move, Pause, Play, RotateCcw, X } from 'lucide-react';
import type {
  AttachZone,
  EyeStyle,
  HookPresetId,
  ParsedPattern,
  PieceConnection,
  RenderMode,
  StitchStyle,
  YarnFiberId,
} from '../types/amigurumi';
import { ATTACH_ZONE_LABELS, resolveAssemblyGraph } from '../engine/assemblyGraph';
import { YARN_FIBERS } from '../engine/costEngine';
import { CrochetScene3D, type AssemblyDragUpdate } from '../viewer/CrochetScene3D';

interface Viewer3DPanelProps {
  pattern: ParsedPattern;
  selectedPieceId: string | 'all';
  onSelectedPieceChange: (next: string | 'all') => void;
  maxRoundsToShow: number;
  onMaxRoundsChange: (next: number) => void;
  totalVisibleRounds: number;
  showEyes: boolean;
  onToggleEyes: () => void;
  eyeStyle: EyeStyle;
  onEyeStyleChange: (style: EyeStyle) => void;
  stitchStyle: StitchStyle;
  onStitchStyleChange: (style: StitchStyle) => void;
  renderMode: RenderMode;
  onRenderModeChange: (mode: RenderMode) => void;
  hookPreset: HookPresetId;
  yarnFiber: YarnFiberId;
  estimatedHeightCm: number;
  onSceneHeightChange: (units: number) => void;
  editAssemblyMode: boolean;
  onToggleEditAssembly: () => void;
  editingAssemblyPieceId: string | null;
  onSelectAssemblyPiece: (pieceId: string | null) => void;
  onUpdatePieceConnection: (pieceId: string, patch: Partial<PieceConnection>) => void;
}

export function Viewer3DPanel({
  pattern,
  selectedPieceId,
  onSelectedPieceChange,
  maxRoundsToShow,
  onMaxRoundsChange,
  totalVisibleRounds,
  showEyes,
  onToggleEyes,
  eyeStyle,
  onEyeStyleChange,
  stitchStyle,
  onStitchStyleChange,
  renderMode,
  onRenderModeChange,
  hookPreset,
  yarnFiber,
  estimatedHeightCm,
  onSceneHeightChange,
  editAssemblyMode,
  onToggleEditAssembly,
  editingAssemblyPieceId,
  onSelectAssemblyPiece,
  onUpdatePieceConnection,
}: Viewer3DPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CrochetScene3D | null>(null);
  const lastReportedHeightRef = useRef<number>(0);
  const selectAssemblyRef = useRef(onSelectAssemblyPiece);
  const updateConnRef = useRef(onUpdatePieceConnection);
  selectAssemblyRef.current = onSelectAssemblyPiece;
  updateConnRef.current = onUpdatePieceConnection;
  const [webglError, setWebglError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Create and manage Three.js scene lifecycle safely under StrictMode
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let scene: CrochetScene3D | null = null;
    try {
      scene = new CrochetScene3D(container);
      sceneRef.current = scene;
      setWebglError(null);
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'No se pudo iniciar WebGL en este navegador.'
      );
      return;
    }

    const observer = new ResizeObserver(() => {
      sceneRef.current?.resize();
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Push pattern updates and viewer controls into 3D scene
  useEffect(() => {
    if (!sceneRef.current) return;
    const res = sceneRef.current.update(pattern, {
      selectedPieceId,
      maxRoundsToShow,
      showEyes,
      eyeStyle,
      stitchStyle,
      renderMode,
      hookPreset,
      yarnFiber,
    });
    if (
      res &&
      Math.abs(res.sceneHeightUnits - lastReportedHeightRef.current) > 0.02
    ) {
      lastReportedHeightRef.current = res.sceneHeightUnits;
      onSceneHeightChange(res.sceneHeightUnits);
    }
  }, [
    pattern,
    selectedPieceId,
    maxRoundsToShow,
    showEyes,
    eyeStyle,
    stitchStyle,
    renderMode,
    hookPreset,
    yarnFiber,
    onSceneHeightChange,
  ]);

  // Keep raycast/drag assembly edit configuration synced with latest callbacks
  useEffect(() => {
    sceneRef.current?.setAssemblyEditConfig(
      editAssemblyMode && selectedPieceId === 'all',
      editingAssemblyPieceId,
      {
        onSelectPiece: (id) => selectAssemblyRef.current(id),
        onDragAttach: (upd: AssemblyDragUpdate) => {
          updateConnRef.current(upd.pieceId, {
            parentName: upd.parentName,
            zone: upd.zone,
            heightRatio: upd.heightRatio,
            attachRowRange: upd.attachRowRange,
          });
        },
      }
    );
  }, [editAssemblyMode, selectedPieceId, editingAssemblyPieceId, pattern]);

  // Playback timer to watch the amigurumi grow round by round
  useEffect(() => {
    if (!isPlaying) return;
    if (totalVisibleRounds <= 1) {
      setIsPlaying(false);
      return;
    }

    const timer = window.setInterval(() => {
      onMaxRoundsChange(maxRoundsToShow >= totalVisibleRounds ? 1 : maxRoundsToShow + 1);
    }, 150);

    return () => window.clearInterval(timer);
  }, [isPlaying, maxRoundsToShow, totalVisibleRounds, onMaxRoundsChange]);

  const activeInfo = useMemo(() => {
    if (selectedPieceId !== 'all') {
      const piece = pattern.pieces.find((p) => p.id === selectedPieceId);
      if (!piece) return { label: 'Sin pieza', stitchesShown: 0 };
      const shown = piece.rounds.slice(0, maxRoundsToShow);
      return {
        label:
          shown.length > 0
            ? `${piece.name} · ${shown[shown.length - 1].label}`
            : piece.name,
        stitchesShown: shown.reduce((sum, r) => sum + r.producedCount, 0),
      };
    }

    let remaining = maxRoundsToShow;
    let lastLabel = 'Inicio';
    let stitchesShown = 0;
    for (const piece of pattern.pieces) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, piece.rounds.length);
      const slice = piece.rounds.slice(0, take);
      stitchesShown += slice.reduce((sum, r) => sum + r.producedCount, 0) * piece.quantity;
      if (slice.length > 0) {
        lastLabel = `${piece.name} · ${slice[slice.length - 1].label}`;
      }
      remaining -= take;
    }
    return { label: lastLabel, stitchesShown };
  }, [pattern, selectedPieceId, maxRoundsToShow]);

  const editingMeta = useMemo(() => {
    if (!editAssemblyMode || selectedPieceId !== 'all' || !editingAssemblyPieceId) return null;
    const graph = resolveAssemblyGraph(pattern);
    const node = graph.byId.get(editingAssemblyPieceId);
    const piece = pattern.pieces.find((p) => p.id === editingAssemblyPieceId);
    if (!node || !piece || !node.parentId) return null;
    const parentPiece = pattern.pieces.find((p) => p.id === node.parentId);
    if (!parentPiece) return null;
    return { node, piece, parentPiece };
  }, [editAssemblyMode, selectedPieceId, editingAssemblyPieceId, pattern]);

  const progressPct =
    totalVisibleRounds > 1
      ? Math.min(100, Math.max(0, ((maxRoundsToShow - 1) / (totalVisibleRounds - 1)) * 100))
      : 100;

  return (
    <section
      aria-label="Simulador 3D interactivo"
      className="relative flex min-h-[460px] flex-col overflow-hidden bg-[#FFF9F5] lg:min-h-0"
    >
      {/* WebGL canvas container */}
      <div
        ref={containerRef}
        id="viewer-canvas-container"
        className="h-full min-h-[460px] w-full flex-1 select-none cursor-grab active:cursor-grabbing lg:min-h-0"
      />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#FFF9F5] p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-pastel bg-cream p-5 shadow-md">
            <Box className="mx-auto mb-2 h-8 w-8 text-coral" />
            <h3 className="font-display text-base font-bold text-charcoal">
              Vista 3D no disponible
            </h3>
            <p className="mt-1 text-xs text-charcoal/70">{webglError}</p>
          </div>
        </div>
      )}

      {/* Floating top toolbar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-pastel/90 bg-cream/92 px-2.5 py-1.5 shadow-sm backdrop-blur-sm">
            <label htmlFor="piece-selector" className="text-[11px] font-extrabold text-charcoal/60">
              Vista:
            </label>
            <select
              id="piece-selector"
              value={selectedPieceId}
              onChange={(e) => {
                setIsPlaying(false);
                onSelectedPieceChange(e.target.value);
              }}
              className="max-w-[240px] bg-transparent pr-1 text-xs font-bold text-charcoal outline-none"
            >
              <option value="all">Vista completa (ensamblada)</option>
              {pattern.pieces.map((piece) => (
                <option key={piece.id} value={piece.id}>
                  {piece.displayName} ({piece.rounds.length}v)
                </option>
              ))}
            </select>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {selectedPieceId === 'all' && pattern.pieces.length > 1 && (
              <button
                id="toggle-edit-assembly"
                type="button"
                onClick={onToggleEditAssembly}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-sm backdrop-blur-sm transition ${
                  editAssemblyMode
                    ? 'border-coral bg-coral text-white'
                    : 'border-pastel bg-cream/92 text-charcoal/80 hover:border-coral hover:bg-pastel-soft'
                }`}
                title="Haz clic en una pieza 3D y arrástrala sobre su padre para ajustar dónde se cose"
              >
                <Move className="h-3.5 w-3.5" />
                <span>Ajustar piezas</span>
              </button>
            )}

            <button
              id="toggle-eyes"
              type="button"
              onClick={onToggleEyes}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-sm backdrop-blur-sm transition ${
                showEyes
                  ? 'border-coral/70 bg-pastel text-charcoal'
                  : 'border-pastel bg-cream/92 text-charcoal/70 hover:bg-pastel-soft'
              }`}
            >
              {showEyes ? (
                <Eye className="h-3.5 w-3.5 text-coral-dark" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-charcoal/50" />
              )}
              <span>Ojos</span>
            </button>

            {showEyes && (
              <div
                className="inline-flex items-center gap-0.5 rounded-xl border border-pastel/90 bg-cream/92 p-0.5 shadow-sm backdrop-blur-sm"
                role="group"
                aria-label="Estilo de ojos"
              >
                <button
                  id="eye-style-realista"
                  type="button"
                  onClick={() => onEyeStyleChange('realista')}
                  className={`rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
                    eyeStyle === 'realista'
                      ? 'bg-coral text-white shadow-2xs'
                      : 'text-charcoal/70 hover:bg-pastel-soft'
                  }`}
                  title="Ojos de seguridad clásicos brillantes"
                >
                  Real
                </button>
                <button
                  id="eye-style-kawaii"
                  type="button"
                  onClick={() => onEyeStyleChange('kawaii')}
                  className={`rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
                    eyeStyle === 'kawaii'
                      ? 'bg-coral text-white shadow-2xs'
                      : 'text-charcoal/70 hover:bg-pastel-soft'
                  }`}
                  title="Ojos kawaii grandes con destellos"
                >
                  Kawaii
                </button>
              </div>
            )}

            <button
              id="reset-camera"
              type="button"
              onClick={() => sceneRef.current?.resetCamera()}
              className="inline-flex items-center gap-1 rounded-xl border border-pastel bg-cream/92 px-2.5 py-1.5 text-xs font-bold text-charcoal shadow-sm backdrop-blur-sm transition hover:border-coral hover:bg-pastel-soft"
              title="Centrar cámara 3D"
            >
              <RotateCcw className="h-3.5 w-3.5 text-coral-dark" />
              <span className="hidden sm:inline">Centrar</span>
            </button>
          </div>
        </div>

        {/* Second slim floating row: Stitch style X/V & Fabric/Mesh mode */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="pointer-events-auto inline-flex items-center gap-1 rounded-xl border border-pastel/90 bg-cream/90 p-1 shadow-xs backdrop-blur-sm"
            role="group"
            aria-label="Estilo de punto bajo"
          >
            <span className="px-1.5 text-[10px] font-extrabold uppercase tracking-wide text-charcoal/55">
              Punto:
            </span>
            <button
              id="stitch-style-x"
              type="button"
              onClick={() => onStitchStyleChange('X')}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition ${
                stitchStyle === 'X'
                  ? 'bg-coral text-white shadow-2xs'
                  : 'text-charcoal/70 hover:bg-pastel-soft'
              }`}
              title="Punto en X (Yarn-Under, más compacto y firme)"
            >
              X (YU)
            </button>
            <button
              id="stitch-style-v"
              type="button"
              onClick={() => onStitchStyleChange('V')}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition ${
                stitchStyle === 'V'
                  ? 'bg-coral text-white shadow-2xs'
                  : 'text-charcoal/70 hover:bg-pastel-soft'
              }`}
              title="Punto en V (Yarn-Over, clásico más alto)"
            >
              V (YO)
            </button>
          </div>

          <div
            className="pointer-events-auto inline-flex items-center gap-0.5 rounded-xl border border-pastel/90 bg-cream/90 p-1 shadow-xs backdrop-blur-sm"
            role="group"
            aria-label="Modo de visualización 3D"
          >
            <button
              id="render-mode-fabric"
              type="button"
              onClick={() => onRenderModeChange('fabric')}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition ${
                renderMode === 'fabric'
                  ? 'bg-coral text-white shadow-2xs'
                  : 'text-charcoal/70 hover:bg-pastel-soft'
              }`}
              title="Tejido realista con textura de algodón"
            >
              Tejido
            </button>
            <button
              id="render-mode-connections"
              type="button"
              onClick={() => onRenderModeChange('connections')}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition ${
                renderMode === 'connections'
                  ? 'bg-yellow text-charcoal shadow-2xs'
                  : 'text-charcoal/70 hover:bg-pastel-soft'
              }`}
              title="Rayos X de uniones, anclajes e incrustación de cuello"
            >
              Uniones
            </button>
            <button
              id="render-mode-topology"
              type="button"
              onClick={() => onRenderModeChange('topology')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-extrabold transition ${
                renderMode === 'topology'
                  ? 'bg-emerald-500 text-white shadow-2xs'
                  : 'text-charcoal/70 hover:bg-pastel-soft'
              }`}
              title="Malla topológica de tensión"
            >
              <Grid2X2 className="h-3 w-3" />
              Malla
            </button>
          </div>
        </div>

        {/* Helper pill when interactive assembly editing is active */}
        {editAssemblyMode && selectedPieceId === 'all' && (
          <div
            id="assembly-edit-hint"
            className="self-center rounded-full border border-coral/60 bg-cream/95 px-3 py-1 text-[11px] font-bold text-charcoal shadow-sm backdrop-blur-sm"
          >
            Haz clic en una pieza y arrástrala sobre su padre
          </div>
        )}
      </div>

      {/* Fiber & estimated height badge in fabric mode */}
      {renderMode === 'fabric' && (
        <div
          id="viewer-fiber-badge"
          className="pointer-events-none absolute left-3 bottom-[104px] inline-flex items-center gap-1.5 rounded-full border border-pastel bg-cream/90 px-2.5 py-1 text-[10px] font-bold text-charcoal/80 shadow-2xs backdrop-blur-xs"
        >
          <span className="h-2 w-2 rounded-full bg-coral" />
          <span>
            {YARN_FIBERS[yarnFiber].label}
            {estimatedHeightCm > 0 ? ` · ~${estimatedHeightCm.toFixed(1)} cm` : ''}
          </span>
        </div>
      )}

      {/* Connections X-Ray legend */}
      {renderMode === 'connections' && (
        <div className="pointer-events-none absolute left-3 bottom-[104px] hidden items-center gap-2 rounded-full border border-amber-300/90 bg-cream/92 px-2.5 py-1 text-[10px] font-bold text-charcoal/80 shadow-2xs backdrop-blur-xs sm:inline-flex">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-yellow border border-amber-500/40" /> Padre / Eje incrustado
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-coral" /> Anclaje hijo
          </span>
        </div>
      )}

      {/* Strain legend when in topology inspection mode */}
      {renderMode === 'topology' && (
        <div className="pointer-events-none absolute left-3 bottom-[104px] hidden items-center gap-2 rounded-full border border-pastel bg-cream/90 px-2.5 py-1 text-[10px] font-bold text-charcoal/75 shadow-2xs backdrop-blur-xs sm:inline-flex">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-500" /> Flojo
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" /> Ideal
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" /> Tenso
          </span>
        </div>
      )}

      {/* Compact floating HUD for exact round / zone / depth / angle adjustments */}
      {editingMeta && (
        <div
          id="assembly-edit-hud"
          className="pointer-events-auto absolute right-3 bottom-[106px] z-10 w-[238px] rounded-2xl border border-coral/60 bg-cream/95 p-3 shadow-lg backdrop-blur-sm"
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <div className="min-w-0">
              <div className="truncate font-display text-xs font-bold text-charcoal">
                {editingMeta.piece.name} → {editingMeta.parentPiece.name}
              </div>
              <div className="text-[10px] font-bold text-coral-dark">
                {editingMeta.node.attachRowRange
                  ? editingMeta.node.attachRowRange[0] === editingMeta.node.attachRowRange[1]
                    ? `Vuelta ${editingMeta.node.attachRowRange[0]}v`
                    : `Vueltas ${editingMeta.node.attachRowRange[0]}v-${editingMeta.node.attachRowRange[1]}v`
                  : `Altura ${Math.round(editingMeta.node.heightRatio * 100)}%`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectAssemblyPiece(null)}
              className="rounded-lg p-1 text-charcoal/50 transition hover:bg-pastel-soft hover:text-charcoal"
              aria-label="Cerrar panel de ajuste"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2 text-[11px]">
            <label className="block">
              <span className="mb-0.5 block font-bold text-charcoal/70">Zona</span>
              <select
                id="assembly-hud-zone"
                value={editingMeta.node.zone}
                onChange={(e) =>
                  onUpdatePieceConnection(editingMeta.piece.id, {
                    parentName: editingMeta.parentPiece.name,
                    zone: e.target.value as AttachZone,
                  })
                }
                className="w-full rounded-lg border border-pastel bg-white px-2 py-1 text-[11px] font-bold text-charcoal outline-none focus:border-coral"
              >
                {(Object.keys(ATTACH_ZONE_LABELS) as AttachZone[]).map((zoneKey) => (
                  <option key={zoneKey} value={zoneKey}>
                    {ATTACH_ZONE_LABELS[zoneKey]}
                  </option>
                ))}
              </select>
            </label>

            {editingMeta.parentPiece.rounds.length >= 2 && (() => {
              const pRounds = editingMeta.parentPiece.rounds;
              const firstR = pRounds[0].roundNumber;
              const lastR = pRounds[pRounds.length - 1].roundNumber;
              const currentR = editingMeta.node.attachRowRange
                ? Math.round(
                    (editingMeta.node.attachRowRange[0] + editingMeta.node.attachRowRange[1]) * 0.5
                  )
                : Math.round(firstR + editingMeta.node.heightRatio * (lastR - firstR));
              const clampedR = Math.max(firstR, Math.min(lastR, currentR));
              return (
                <label className="block">
                  <div className="flex justify-between font-bold text-charcoal/70">
                    <span>Vuelta / Altura</span>
                    <span className="font-mono text-coral-dark">{clampedR}v</span>
                  </div>
                  <input
                    id="assembly-hud-round"
                    type="range"
                    min={firstR}
                    max={lastR}
                    step={1}
                    value={clampedR}
                    onChange={(e) => {
                      const nextR = Number(e.target.value);
                      const ratio =
                        lastR > firstR
                          ? Math.max(0.02, Math.min(0.98, (nextR - firstR) / (lastR - firstR)))
                          : 0.5;
                      onUpdatePieceConnection(editingMeta.piece.id, {
                        parentName: editingMeta.parentPiece.name,
                        attachRowRange: [nextR, nextR],
                        heightRatio: Math.round(ratio * 100) / 100,
                      });
                    }}
                    className="amiguminat-slider mt-1 w-full"
                  />
                </label>
              );
            })()}

            <label className="block">
              <div className="flex justify-between font-bold text-charcoal/70">
                <span>Profundidad</span>
                <span className="font-mono text-coral-dark">
                  {Math.round(editingMeta.node.insertDepth * 100)}%
                </span>
              </div>
              <input
                id="assembly-hud-depth"
                type="range"
                min={0}
                max={100}
                step={2}
                value={Math.round(editingMeta.node.insertDepth * 100)}
                onChange={(e) =>
                  onUpdatePieceConnection(editingMeta.piece.id, {
                    parentName: editingMeta.parentPiece.name,
                    insertDepth: Number(e.target.value) / 100,
                  })
                }
                className="amiguminat-slider mt-1 w-full"
              />
            </label>

            <label className="block">
              <div className="flex justify-between font-bold text-charcoal/70">
                <span>Ángulo</span>
                <span className="font-mono text-coral-dark">
                  {Math.round(editingMeta.node.angleDeg)}°
                </span>
              </div>
              <input
                id="assembly-hud-angle"
                type="range"
                min={-120}
                max={120}
                step={2}
                value={Math.max(-120, Math.min(120, Math.round(editingMeta.node.angleDeg)))}
                onChange={(e) =>
                  onUpdatePieceConnection(editingMeta.piece.id, {
                    parentName: editingMeta.parentPiece.name,
                    angleDeg: Number(e.target.value),
                  })
                }
                className="amiguminat-slider mt-1 w-full"
              />
            </label>
          </div>
        </div>
      )}

      {/* Subtle hint */}
      {!editingMeta && (
        <div className="pointer-events-none absolute right-3 bottom-[104px] hidden rounded-full bg-cream/85 px-2.5 py-1 text-[10px] font-semibold text-charcoal/60 shadow-2xs backdrop-blur-xs sm:block">
          Arrastra para rotar · Rueda para zoom
        </div>
      )}

      {/* Floating bottom progress bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
        <div className="pointer-events-auto rounded-2xl border border-pastel bg-cream/94 px-3.5 py-2.5 shadow-md backdrop-blur-sm">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-display font-semibold text-charcoal">
              Progreso de tejido:{' '}
              <span className="text-coral-dark">{activeInfo.label}</span>
            </span>
            <span className="rounded-full bg-pastel-soft px-2 py-0.5 font-mono text-[11px] font-bold text-charcoal/80">
              {maxRoundsToShow}/{totalVisibleRounds} v ·{' '}
              {activeInfo.stitchesShown.toLocaleString('es-CO')} pts
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              id="toggle-play"
              type="button"
              onClick={() => {
                if (!isPlaying && maxRoundsToShow >= totalVisibleRounds) {
                  onMaxRoundsChange(1);
                }
                setIsPlaying((p) => !p);
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral text-white shadow-sm transition hover:bg-coral-dark active:scale-95"
              aria-label={isPlaying ? 'Pausar crecimiento' : 'Animar tejido vuelta por vuelta'}
              title={isPlaying ? 'Pausar' : 'Reproducir vuelta por vuelta'}
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
            </button>

            <input
              id="progress-slider"
              type="range"
              min={1}
              max={Math.max(1, totalVisibleRounds)}
              value={Math.min(Math.max(1, maxRoundsToShow), Math.max(1, totalVisibleRounds))}
              onChange={(e) => {
                setIsPlaying(false);
                onMaxRoundsChange(Number(e.target.value));
              }}
              aria-label="Progreso de tejido vuelta por vuelta"
              className="amiguminat-slider w-full"
              style={{
                background: `linear-gradient(to right, #F68C84 0%, #FFD23F ${progressPct}%, #FDE3DE ${progressPct}%, #FDE3DE 100%)`,
              }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
