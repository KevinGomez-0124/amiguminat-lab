import type { YarnColor } from '../types/amigurumi';

export type PatternPresetId = 'jirafa' | 'bolita' | 'curva' | 'calabaza';

export interface PatternPreset {
  id: PatternPresetId;
  label: string;
  description: string;
  pattern: string;
}

export const DEFAULT_YARN_PALETTE: YarnColor[] = [
  { id: 'amarillo', name: 'Amarillo', hex: '#F5C842' },
  { id: 'cafe', name: 'Café', hex: '#7B4B2A' },
  { id: 'blanco', name: 'Blanco', hex: '#F9F4EC' },
  { id: 'rosa-coral', name: 'Rosa Coral', hex: '#F68C84' },
  { id: 'naranja', name: 'Naranja', hex: '#F2934A' },
  { id: 'verde', name: 'Verde', hex: '#5E9E63' },
  { id: 'negro', name: 'Negro', hex: '#2B2B2B' },
];

export const DEFAULT_GIRAFFE_PATTERN = `# Jirafita Amigurumi — Patrón base AMIGUMINAT

CABEZA
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: (4pb, 1aum)×6 (36)
7v-11v: 36pb (36)
12v: (4pb, 1dism)×6 (30)
13v: (3pb, 1dism)×6 (24)
14v: (2pb, 1dism)×6 (18)
15v: (1pb, 1dism)×6 (12)
16v: 6dism (6)

HOCICO
Color: blanco
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: BLO 18pb (18)
5v-6v: 18pb (18)

CUERPO
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v-9v: 30pb (30)
10v: (3pb, 1dism)×6 (24)
11v-12v: 24pb (24)
13v: (2pb, 1dism)×6 (18)
14v: 18pb (18)
15v: (1pb, 1dism)×6 (12)
Cambio de color (café)
16v: 12pb (12)
Cambio de color (amarillo)
17v-21v: 12pb (12)

PATAS (×2)
Color: café
1v: am de 6pb (6)
2v: 6aum (12)
3v: BLO 12pb (12)
4v: 12pb (12)
Cambio de color (amarillo)
5v-10v: 12pb (12)

BRAZOS (×2)
Color: café
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v: 9pb (9)
Cambio de color (amarillo)
4v-9v: 9pb (9)

OREJAS (×2)
Color: amarillo
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v: (2pb, 1aum)×3 (12)
4v-5v: 12pb (12)
6v: (2pb, 1dism)×3 (9)
7v: (1pb, 1dism)×3 (6)

CUERNITOS (×2)
Color: café
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v: 9pb (9)
4v: (1pb, 1dism)×3 (6)
Cambio de color (amarillo)
5v-6v: 6pb (6)`;

export const SPHERE_TEST_PATTERN = `# Bolita perfecta — Prueba de precisión topológica

BOLITA
Color: rosa coral
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: 30pb (30)
Cambio de color (blanco)
7v-8v: 30pb (30)
Cambio de color (rosa coral)
9v: 30pb (30)
10v: (3pb, 1dism)×6 (24)
11v: (2pb, 1dism)×6 (18)
12v: (1pb, 1dism)×6 (12)
13v: 6dism (6)`;

export const CURVE_TECHNIQUES_PATTERN = `# Curva y técnicas — Base BLO, barriga asimétrica, pma/pa y bobble

FIGURA
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: BLO 18pb (18)
5v: 18pb (18)
Cambio de color (rosa coral)
6v: 6pb, 6aum, 6pb (24)
7v: 6pb, 12pb, 6pb (24)
8v: 6pb, 4pb, 1bobble, 2pb, 1bobble, 4pb, 6pb (24)
Cambio de color (blanco)
9v: 6pb, 4pma, 4pa, 4pma, 6pb (24)
10v: 6pb, 6dism inv, 6pb (18)
Cambio de color (amarillo)
11v: (1pb, 1dism)×6 (12)
12v: 6dism (6)`;

export const PUMPKIN_KEYCHAIN_PATTERN = `# Llavero Calabaza Amigurumi — con gajos esculpidos y tallo

CUERPO DE LA CALABAZA
Color: naranja
Gajos: 6
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-9v: 24pb (24)
10v: (2pb, 1dism)×6 (18)
11v: (1pb, 1dism)×6 (12)
# Rellena con fibra antes de cerrar y pasa la hebra por el centro para los 6 gajos
12v: 6dism (6)

TALLO
Color: verde
1v: am de 6pb (6)
2v-4v: 6pb (6)`;

export const PATTERN_PRESETS: Record<PatternPresetId, PatternPreset> = {
  jirafa: {
    id: 'jirafa',
    label: 'Jirafita AMIGUMINAT',
    description: 'Jirafa ensamblada de 7 secciones y 11 piezas físicas',
    pattern: DEFAULT_GIRAFFE_PATTERN,
  },
  bolita: {
    id: 'bolita',
    label: 'Bolita perfecta',
    description: 'Esfera pura 6→30→6 con franja blanca para validar precisión',
    pattern: SPHERE_TEST_PATTERN,
  },
  curva: {
    id: 'curva',
    label: 'Curva y técnicas',
    description: 'Base BLO, barriga asimétrica, bobble, pma/pa y dism inv',
    pattern: CURVE_TECHNIQUES_PATTERN,
  },
  calabaza: {
    id: 'calabaza',
    label: 'Calabaza llavero',
    description: 'Calabaza naranja con 6 gajos esculpidos y tallo verde',
    pattern: PUMPKIN_KEYCHAIN_PATTERN,
  },
};
