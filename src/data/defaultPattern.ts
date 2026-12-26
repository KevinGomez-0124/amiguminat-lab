import type { YarnColor } from '../types/amigurumi';

export type PatternPresetId = 'jirafa' | 'pulpo' | 'bolita' | 'curva' | 'calabaza';

export interface PatternPreset {
  id: PatternPresetId;
  label: string;
  description: string;
  pattern: string;
}

export const DEFAULT_YARN_PALETTE: YarnColor[] = [
  { id: 'amarillo', name: 'Amarillo', hex: '#F9CE3B' },
  { id: 'cafe', name: 'Café', hex: '#724326' },
  { id: 'blanco', name: 'Blanco', hex: '#F9F4EC' },
  { id: 'rosa-coral', name: 'Rosa Coral', hex: '#F68C84' },
  { id: 'naranja', name: 'Naranja', hex: '#F2934A' },
  { id: 'verde', name: 'Verde', hex: '#5E9E63' },
  { id: 'negro', name: 'Negro', hex: '#2B2B2B' },
];

export const DEFAULT_GIRAFFE_PATTERN = `# Jirafita AMIGUMINAT — Proporciones reales con cuello incrustado y uniones

CUERPO
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: (4pb, 1aum)×6 (36)
7v-9v: 36pb (36)
10v: (4pb, 1dism)×6 (30)
11v-12v: 30pb (30)
13v: (3pb, 1dism)×6 (24)
14v: (2pb, 1dism)×6 (18)
15v: (1pb, 1dism)×6 (12)
# Cuello estructural largo para incrustar dentro de la cabeza
16v-20v: 12pb (12)

CABEZA
Color: amarillo
Conectar: CUERPO, arriba, incrustado, prof 78%
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: (4pb, 1aum)×6 (36)
7v: (5pb, 1aum)×6 (42)
8v-12v: 42pb (42)
13v: (5pb, 1dism)×6 (36)
14v: (4pb, 1dism)×6 (30)
15v: (3pb, 1dism)×6 (24)
16v: (2pb, 1dism)×6 (18)
17v: (1pb, 1dism)×6 (12)
18v: 6dism (6)

HOCICO
Color: blanco
Forma: oval
Conectar: CABEZA, frente, cosido, altura 32%, prof 16%
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: BLO 18pb (18)
5v: 18pb (18)

PATAS (×2)
Color: café
Conectar: CUERPO, abajo, continuo, prof 36%, ángulo 3°
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: BLO 18pb (18)
5v: 18pb (18)
Cambio de color (amarillo)
6v-9v: 18pb (18)

BRAZOS (×2)
Color: café
Forma: borde-aplanado
Conectar: CUERPO, lados, aplanado, altura 76%, prof 24%, ángulo 36°
1v: am de 6pb (6)
2v: 6aum (12)
3v: BLO 12pb (12)
4v: 12pb (12)
Cambio de color (amarillo)
5v-8v: 12pb (12)

OREJAS (×2)
Color: amarillo
Forma: plana
Conectar: CABEZA, lados, aplanado, altura 77%, prof 20%, ángulo 24°
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v: (2pb, 1aum)×3 (12)
4v: (3pb, 1aum)×3 (15)
5v-6v: 15pb (15)
7v: (3pb, 1dism)×3 (12)
8v: (2pb, 1dism)×3 (9)
9v: (1pb, 1dism)×3 (6)

CUERNITOS (×2)
Color: café
Conectar: CABEZA, superior-lados, cosido, altura 94%, prof 24%, ángulo 12°
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v: (2pb, 1aum)×3 (12)
4v: 12pb (12)
5v: (2pb, 1dism)×3 (9)
Cambio de color (amarillo)
6v-7v: 9pb (9)

MANCHAS PECHO (×3)
Color: café
Forma: parche
Conectar: CUERPO, frente-der, parche, altura 56%
1v: am de 6pb (6)
2v: 6aum (12)

MANCHAS CABEZA (×3)
Color: café
Forma: parche
Conectar: CABEZA, frente-izq, parche, altura 78%
1v: am de 8pb (8)`;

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

export const OCTOPUS_KAWAII_PATTERN = `# Pulpito kawaii — Demostración de ensamble genérico (×8 tentáculos radiales, dpa y picot)

CABEZA
Color: lila
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: (4pb, 1aum)×6 (36)
7v-10v: 36pb (36)
11v: (4pb, 1dism)×6 (30)
12v: (3pb, 1dism)×6 (24)
13v: (2pb, 1dism)×6 (18)
14v: (1pb, 1dism)×6 (12)
15v: 6dism (6)

TENTACULOS (×8)
Color: lila
Conectar: CABEZA, abajo, cosido, prof 18%, ángulo 48°
1v: am de 6pb (6)
2v: (1pb, 1aum)×3 (9)
3v-5v: 9pb (9)

MEJILLAS (×2)
Color: rosa coral
Forma: parche
Conectar: CABEZA, frente, parche, altura 28%
1v: am de 6pb (6)

CORONA
Color: amarillo
Conectar: CABEZA, arriba, cosido, prof 10%
1v: am de 12pb (12)
2v: (1pd, 1dpa, 1picot, 1dpa)×4 (16)`;

export const PATTERN_PRESETS: Record<PatternPresetId, PatternPreset> = {
  jirafa: {
    id: 'jirafa',
    label: 'Jirafita AMIGUMINAT',
    description: 'Jirafa ensamblada de 9 secciones y 17 piezas físicas',
    pattern: DEFAULT_GIRAFFE_PATTERN,
  },
  pulpo: {
    id: 'pulpo',
    label: 'Pulpito kawaii',
    description: 'Pulpo con 8 tentáculos radiales, mejillas simétricas y corona dpa/picot',
    pattern: OCTOPUS_KAWAII_PATTERN,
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
