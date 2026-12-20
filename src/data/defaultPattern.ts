import type { YarnColor } from '../types/amigurumi';

export const DEFAULT_YARN_PALETTE: YarnColor[] = [
  { id: 'amarillo', name: 'Amarillo', hex: '#F5C842' },
  { id: 'cafe', name: 'Café', hex: '#7B4B2A' },
  { id: 'blanco', name: 'Blanco', hex: '#F9F4EC' },
  { id: 'rosa-coral', name: 'Rosa Coral', hex: '#F68C84' },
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
