export type StitchType =
  | 'am'
  | 'pb'
  | 'aum'
  | 'aum3'
  | 'dism'
  | 'dism3'
  | 'pma'
  | 'pa'
  | 'dpa'
  | 'tpa'
  | 'pd'
  | 'cad'
  | 'bobble'
  | 'puff'
  | 'fp'
  | 'bp'
  | 'cangrejo'
  | 'picot'
  | 'abanico'
  | 'saltar';

export type StitchBodyType =
  | 'pb'
  | 'pma'
  | 'pa'
  | 'dpa'
  | 'tpa'
  | 'pd'
  | 'cad'
  | 'bobble'
  | 'puff'
  | 'fp'
  | 'bp'
  | 'cangrejo'
  | 'picot';

export type StitchShaping = 'normal' | 'inc' | 'dec' | 'chain' | 'ring' | 'bobble';

export type EyeStyle = 'realista' | 'kawaii';

export type StitchStyle = 'X' | 'V';

export type RenderMode = 'fabric' | 'connections' | 'topology';

export type LoopMode = 'BOTH' | 'BLO' | 'FLO';

export type YarnFiberId = 'algodon' | 'chenille' | 'macrame' | 'acrilico';

export type PieceOrientation = 'abajo-arriba' | 'arriba-abajo' | 'horizontal';

export type StuffingLevel = 'auto' | 'firme' | 'ligero' | 'sin-relleno';

export type CloseStyle = 'auto' | 'abierto' | 'anillo' | 'doblado';

export type StartStyle = 'auto' | 'anillo' | 'cadena-oval';

export interface SculptingTie {
  kind: 'eyes' | 'rings';
  roundA: number;
  roundB: number;
  pullRatio: number;
  azimuthDeg?: number;
}

export type PieceShapeMode =
  | 'normal'
  | 'borde-aplanado'
  | 'plana'
  | 'oval'
  | 'parche'
  | 'bufanda'
  | 'filas'
  | 'hoja'
  | 'corona-floral'
  | 'peluca'
  | 'gafas';

export type JoinType = 'incrustado' | 'cosido' | 'aplanado' | 'continuo' | 'parche' | 'sentado';

export type AttachZone =
  | 'arriba'
  | 'abajo'
  | 'lados'
  | 'lado-izq'
  | 'lado-der'
  | 'superior-lados'
  | 'frente'
  | 'frente-abajo'
  | 'frente-izq'
  | 'frente-der'
  | 'atras'
  | 'cuello';

export interface PieceConnection {
  parentName: string | null;
  zone: AttachZone;
  joinType: JoinType;
  heightRatio?: number;
  insertDepth?: number;
  angleDeg?: number;
  attachRowRange?: [number, number] | null;
  azimuthOffsetStitches?: number;
  explicit: boolean;
}

export interface HairStrandsSpec {
  count: number;
  chainLength: number;
  curl?: number;
}

export interface YarnColor {
  id: string;
  name: string;
  hex: string;
}

export interface StitchUnit {
  type: StitchType;
  bodyType: StitchBodyType;
  shaping: StitchShaping;
  parentIndices: number[];
  colorName: string;
  colorHex: string;
  heightFactor: number;
  yarnFactor: number;
  loopMode: LoopMode;
}

export interface ParsedRound {
  id: string;
  pieceId: string;
  roundNumber: number;
  label: string;
  sourceLine: number;
  rawText: string;
  isMagicRing: boolean;
  isShortRow?: boolean;
  loopMode: LoopMode;
  expectedBase: number | null;
  consumedCount: number;
  producedCount: number;
  declaredCount: number | null;
  heightFactor: number;
  yarnWeightedStitches: number;
  colorName: string;
  colorHex: string;
  stitches: StitchUnit[];
  status: 'valid' | 'error';
  messages: string[];
}

export interface ParsedPiece {
  id: string;
  name: string;
  displayName: string;
  quantity: number;
  ribsCount: number;
  shapeMode: PieceShapeMode;
  orientation: PieceOrientation;
  stuffingLevel?: StuffingLevel;
  closeStyle?: CloseStyle;
  startStyle?: StartStyle;
  sculptingTies?: SculptingTie[];
  eyeRowRange?: [number, number] | null;
  eyeStitchSeparation?: number | null;
  noseRowRange?: [number, number] | null;
  noseColorHex?: string | null;
  noseWidthStitches?: number | null;
  eyebrowColorHex?: string | null;
  eyebrowRowRange?: [number, number] | null;
  eyebrowWidthStitches?: number | null;
  mouthColorHex?: string | null;
  mouthRowRange?: [number, number] | null;
  mouthWidthStitches?: number | null;
  legJoinBridgeChains?: number;
  hairStrands?: HairStrandsSpec | null;
  connection: PieceConnection | null;
  headerLine: number;
  rounds: ParsedRound[];
  totalStitchesPerUnit: number;
  totalStitchesAllUnits: number;
  hasErrors: boolean;
}

export interface LineStatus {
  lineNumber: number;
  kind: 'empty' | 'comment' | 'header' | 'color' | 'round' | 'unknown';
  status: 'neutral' | 'valid' | 'error';
  summary?: string;
  messages: string[];
  roundIds: string[];
}

export interface ParsedPattern {
  pieces: ParsedPiece[];
  lines: LineStatus[];
  totalRoundsUnique: number;
  totalStitches: number;
  totalPhysicalPieces: number;
  validRoundsCount: number;
  errorRoundsCount: number;
  hasErrors: boolean;
}

export type HookPresetId = '2.5mm' | '3.0mm' | '4.0mm';

export type PatternLevel = 1 | 2 | 3;

export interface CostConfig {
  yarnFiber: YarnFiberId;
  hookPreset: HookPresetId;
  skeinPriceCOP: number;
  hourlyRateCOP: number;
  stitchesPerHour: number;
  assemblyMinutesPerPiece: number;
  patternLevel: PatternLevel;
  packagingCOP: number;
  extrasCOP: number;
  marginPercent: number;
  wastePercent: number;
}

export interface ColorConsumption {
  colorName: string;
  colorHex: string;
  stitches: number;
  weightedStitches: number;
  baseGrams: number;
  gramsWithWaste: number;
  skeinsExact: number;
  skeinsToBuy: number;
  proportionalYarnCost: number;
}

export interface CostBreakdown {
  colors: ColorConsumption[];
  totalStitches: number;
  totalBaseGrams: number;
  totalGramsWithWaste: number;
  totalSkeinsToBuy: number;
  crochetHours: number;
  assemblyHours: number;
  totalHours: number;
  yarnCost: number;
  laborCost: number;
  materialsAndPackaging: number;
  rawFloor: number;
  floorPrice: number;
  suggestedPrice: number;
  urgentPrice: number;
  netProfitPerHour: number;
  pureMarginCOP: number;
  levelFactor: number;
}
