import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_GIRAFFE_PATTERN,
  DEFAULT_YARN_PALETTE,
  PATTERN_PRESETS,
  type PatternPresetId,
} from './data/defaultPattern';
import {
  calculateCostBreakdown,
  DEFAULT_COST_CONFIG,
  estimateHeightCm,
  YARN_FIBERS,
} from './engine/costEngine';
import { normalizeText, parseCrochetPattern } from './parser/crochetParser';
import type {
  CostConfig,
  EyeStyle,
  RenderMode,
  StitchStyle,
  YarnColor,
  YarnFiberId,
} from './types/amigurumi';
import { HeaderBar } from './components/HeaderBar';
import { PatternEditorPanel } from './components/PatternEditorPanel';
import { Viewer3DPanel } from './components/Viewer3DPanel';
import { CostEnginePanel } from './components/CostEnginePanel';

export function App() {
  const [activePreset, setActivePreset] = useState<PatternPresetId>('jirafa');
  const [patternText, setPatternText] = useState<string>(DEFAULT_GIRAFFE_PATTERN);
  const [palette, setPalette] = useState<YarnColor[]>(DEFAULT_YARN_PALETTE);
  const [costConfig, setCostConfig] = useState<CostConfig>(DEFAULT_COST_CONFIG);
  const [selectedPieceId, setSelectedPieceId] = useState<string | 'all'>('all');
  const [showEyes, setShowEyes] = useState<boolean>(true);
  const [eyeStyle, setEyeStyle] = useState<EyeStyle>('realista');
  const [stitchStyle, setStitchStyle] = useState<StitchStyle>('X');
  const [renderMode, setRenderMode] = useState<RenderMode>('fabric');
  const [sceneHeightUnits, setSceneHeightUnits] = useState<number>(15);

  const parsed = useMemo(
    () => parseCrochetPattern(patternText, palette),
    [patternText, palette]
  );

  const breakdown = useMemo(
    () => calculateCostBreakdown(parsed, costConfig),
    [parsed, costConfig]
  );

  const estimatedHeightCm = useMemo(
    () => estimateHeightCm(sceneHeightUnits, costConfig.yarnFiber, costConfig.hookPreset),
    [sceneHeightUnits, costConfig.yarnFiber, costConfig.hookPreset]
  );

  // Fall back to full assembled view if the selected piece header was removed
  const effectiveSelectedPieceId = useMemo(() => {
    if (selectedPieceId === 'all') return 'all';
    const exists = parsed.pieces.some((p) => p.id === selectedPieceId);
    return exists ? selectedPieceId : 'all';
  }, [parsed.pieces, selectedPieceId]);

  const totalVisibleRounds = useMemo(() => {
    if (effectiveSelectedPieceId === 'all') {
      return Math.max(1, parsed.totalRoundsUnique);
    }
    const piece = parsed.pieces.find((p) => p.id === effectiveSelectedPieceId);
    return Math.max(1, piece?.rounds.length ?? 1);
  }, [parsed, effectiveSelectedPieceId]);

  const patternSig = useMemo(
    () => parsed.pieces.map((p) => p.id).join(','),
    [parsed.pieces]
  );

  const [maxRoundsToShow, setMaxRoundsToShow] = useState<number>(totalVisibleRounds);
  const prevTotalRef = useRef<number>(totalVisibleRounds);
  const prevPieceRef = useRef<string>(effectiveSelectedPieceId);
  const prevPatternSigRef = useRef<string>(patternSig);

  const shouldSnapToEnd =
    prevPieceRef.current !== effectiveSelectedPieceId ||
    ((prevPatternSigRef.current !== patternSig || totalVisibleRounds !== prevTotalRef.current) &&
      maxRoundsToShow >= prevTotalRef.current) ||
    maxRoundsToShow > totalVisibleRounds;
  const effectiveMaxRoundsToShow = shouldSnapToEnd
    ? totalVisibleRounds
    : Math.max(1, maxRoundsToShow);

  useEffect(() => {
    const pieceChanged = prevPieceRef.current !== effectiveSelectedPieceId;
    const patternChanged = prevPatternSigRef.current !== patternSig;
    const wasAtEnd = maxRoundsToShow >= prevTotalRef.current;

    if (pieceChanged || (patternChanged && wasAtEnd) || wasAtEnd || maxRoundsToShow > totalVisibleRounds) {
      setMaxRoundsToShow(totalVisibleRounds);
    }

    prevTotalRef.current = totalVisibleRounds;
    prevPieceRef.current = effectiveSelectedPieceId;
    prevPatternSigRef.current = patternSig;
  }, [totalVisibleRounds, effectiveSelectedPieceId, patternSig, maxRoundsToShow]);

  const handleUpdateColorHex = (id: string, hex: string) => {
    setPalette((prev) => prev.map((c) => (c.id === id ? { ...c, hex } : c)));
  };

  const handleAddColor = (name: string, hex: string) => {
    const norm = normalizeText(name);
    if (!norm) return;
    setPalette((prev) => {
      if (prev.some((c) => normalizeText(c.name) === norm)) {
        return prev.map((c) => (normalizeText(c.name) === norm ? { ...c, hex } : c));
      }
      return [...prev, { id: `${norm}-${Date.now()}`, name: name.trim(), hex }];
    });
  };

  const handleRemoveColor = (id: string) => {
    setPalette((prev) => (prev.length > 1 ? prev.filter((c) => c.id !== id) : prev));
  };

  const handleConfigChange = <K extends keyof CostConfig>(key: K, value: CostConfig[K]) => {
    setCostConfig((prev) => {
      if (key === 'yarnFiber') {
        const nextFiber = value as YarnFiberId;
        const spec = YARN_FIBERS[nextFiber];
        let nextHook = prev.hookPreset;
        if ((nextFiber === 'chenille' || nextFiber === 'macrame') && prev.hookPreset !== '4.0mm') {
          nextHook = spec.recommendedHook;
        } else if (nextFiber === 'algodon' && prev.hookPreset === '4.0mm') {
          nextHook = spec.recommendedHook;
        }
        return { ...prev, yarnFiber: nextFiber, hookPreset: nextHook };
      }
      return { ...prev, [key]: value };
    });
  };

  const handleSelectPreset = (presetId: PatternPresetId) => {
    const preset = PATTERN_PRESETS[presetId];
    setActivePreset(presetId);
    setPatternText(preset.pattern);
    setSelectedPieceId('all');
    setRenderMode('fabric');
  };

  const handleResetGiraffe = () => {
    setActivePreset('jirafa');
    setPalette(DEFAULT_YARN_PALETTE);
    setPatternText(DEFAULT_GIRAFFE_PATTERN);
    setSelectedPieceId('all');
    setShowEyes(true);
    setEyeStyle('realista');
    setStitchStyle('X');
    setRenderMode('fabric');
    setCostConfig(DEFAULT_COST_CONFIG);
  };

  return (
    <div className="flex min-h-screen flex-col bg-cream text-charcoal lg:h-screen lg:overflow-hidden">
      <HeaderBar
        pattern={parsed}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        onResetGiraffe={handleResetGiraffe}
      />

      <main className="grid flex-1 grid-cols-1 lg:h-[calc(100vh-56px)] lg:grid-cols-[370px_minmax(0,1fr)_370px] xl:grid-cols-[395px_minmax(0,1fr)_385px]">
        <PatternEditorPanel
          patternText={patternText}
          onPatternTextChange={setPatternText}
          parsed={parsed}
          palette={palette}
          onUpdateColorHex={handleUpdateColorHex}
          onAddColor={handleAddColor}
          onRemoveColor={handleRemoveColor}
          renderMode={renderMode}
          onRenderModeChange={setRenderMode}
        />

        <Viewer3DPanel
          pattern={parsed}
          selectedPieceId={effectiveSelectedPieceId}
          onSelectedPieceChange={setSelectedPieceId}
          maxRoundsToShow={effectiveMaxRoundsToShow}
          onMaxRoundsChange={setMaxRoundsToShow}
          totalVisibleRounds={totalVisibleRounds}
          showEyes={showEyes}
          onToggleEyes={() => setShowEyes((v) => !v)}
          eyeStyle={eyeStyle}
          onEyeStyleChange={setEyeStyle}
          stitchStyle={stitchStyle}
          onStitchStyleChange={setStitchStyle}
          renderMode={renderMode}
          onRenderModeChange={setRenderMode}
          hookPreset={costConfig.hookPreset}
          yarnFiber={costConfig.yarnFiber}
          estimatedHeightCm={estimatedHeightCm}
          onSceneHeightChange={setSceneHeightUnits}
        />

        <CostEnginePanel
          pattern={parsed}
          config={costConfig}
          breakdown={breakdown}
          estimatedHeightCm={estimatedHeightCm}
          onConfigChange={handleConfigChange}
        />
      </main>
    </div>
  );
}

export default App;
