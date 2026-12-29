import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GIRAFFE_PATTERN,
  DEFAULT_YARN_PALETTE,
  PATTERN_PRESETS,
} from '../../data/defaultPattern';
import { parseCrochetPattern } from '../crochetParser';
import { parseToVisualModel, serializeVisualModel } from '../patternSerializer';

describe('parseCrochetPattern', () => {
  it('valida correctamente los 6 presets (jirafa, pinguino, pulpo, bolita, curva, calabaza) sin errores', () => {
    expect(Object.keys(PATTERN_PRESETS)).toHaveLength(6);
    for (const preset of Object.values(PATTERN_PRESETS)) {
      const parsed = parseCrochetPattern(preset.pattern, DEFAULT_YARN_PALETTE);
      expect(parsed.hasErrors, `Preset ${preset.id} debería ser válido`).toBe(false);
      expect(parsed.errorRoundsCount).toBe(0);
    }

    const pumpkin = parseCrochetPattern(PATTERN_PRESETS.calabaza.pattern, DEFAULT_YARN_PALETTE);
    expect(pumpkin.pieces[0].ribsCount).toBe(6);
    expect(pumpkin.pieces[1].name).toBe('TALLO');

    const octopus = parseCrochetPattern(PATTERN_PRESETS.pulpo.pattern, DEFAULT_YARN_PALETTE);
    expect(octopus.pieces).toHaveLength(4);
    expect(octopus.pieces.find((p) => p.name === 'TENTACULOS')?.quantity).toBe(8);
    expect(octopus.pieces.find((p) => p.name === 'MEJILLAS')?.quantity).toBe(2);
    expect(octopus.pieces.find((p) => p.name === 'CORONA')?.rounds[1].producedCount).toBe(16);

    const penguin = parseCrochetPattern(PATTERN_PRESETS.pinguino.pattern, DEFAULT_YARN_PALETTE);
    expect(penguin.pieces.map((p) => p.name)).toEqual([
      'CUERPO',
      'CABEZA',
      'PICO',
      'ALAS',
      'PATAS',
      'MEJILLAS',
      'BUFANDA',
    ]);
    const headR12 = penguin.pieces[1].rounds[11];
    expect(new Set(headR12.stitches.map((s) => s.colorName)).size).toBe(2);
  });

  it('acepta literalmente el patrón de calabaza con emojis, flechas, rangos y prosa en español', () => {
    const naturalPumpkin = `🟠 CUERPO DE LA CALABAZA
1️⃣ Ronda 1: MR → 6 pb dentro (6)
2️⃣ Ronda 2: aum × 6 (12)
3️⃣ Ronda 3: (pb, aum) × 6 (18)
4️⃣ Ronda 4: (2 pb, aum) × 6 (24)
5️⃣ Rondas 5–9: pb en cada punto (24)
6️⃣ Ronda 10: (2 pb, dis) × 6 (18)
7️⃣ Ronda 11: (pb, dis) × 6 (12)
8️⃣ Rellena con fibra antes de cerrar
9️⃣ Cierra con dis × 6 y remata`;

    const parsed = parseCrochetPattern(naturalPumpkin, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.errorRoundsCount).toBe(0);
    expect(parsed.pieces).toHaveLength(1);
    expect(parsed.pieces[0].name).toBe('CUERPO DE LA CALABAZA');
    expect(parsed.pieces[0].rounds).toHaveLength(12);
    expect(parsed.totalStitches).toBe(216);
    expect(parsed.pieces[0].rounds[0].colorName).toBe('Naranja');
    expect(parsed.pieces[0].rounds[11].producedCount).toBe(6);
  });

  it('parsea literalmente el post completo de Tejearte (intro, materiales, abreviaturas, cuerpo, tallo y rugosidades)', () => {
    const tejeartePost = `Un llavero de calabaza amigurumi es un proyecto pequeño, adorable y perfecto para regalos, accesorios o decoraciones otoñales. Se teje con puntos básicos de crochet y requiere muy poco material, lo que lo hace ideal incluso para principiantes.

En este post vas a encontrar:

Materiales necesarios
Patrón paso a paso
Explicación de cada parte
Videotutorial embebido para seguimiento visual
Consejos de acabados
🧵 Nivel y materiales
Nivel: 🟢 Principiante – Intermedio
Materiales:

Hilo de algodón o mezcla color naranja y verde
Ganchillo de 2.5–3.5 mm
Relleno (fibra sintética)
Llavero o anilla metálica
Aguja lanera para rematar
📍 Abreviaturas (terminología)
(Usamos términos comunes de crochet en español)

cad — cadeneta
pb — punto bajo
aum — aumento (2 pb en mismo punto)
dis — disminución (2 pb juntos)
sl st — punto deslizado
MR — anillo mágico
🧶 Patrón de calabaza amigurumi (llavero)
🟠 CUERPO DE LA CALABAZA
1️⃣ Ronda 1: MR → 6 pb dentro (6)
2️⃣ Ronda 2: aum × 6 (12)
3️⃣ Ronda 3: (pb, aum) × 6 (18)
4️⃣ Ronda 4: (2 pb, aum) × 6 (24)
5️⃣ Rondas 5–9: pb en cada punto (24)
6️⃣ Ronda 10: (2 pb, dis) × 6 (18)
7️⃣ Ronda 11: (pb, dis) × 6 (12)
8️⃣ Rellena con fibra antes de cerrar
9️⃣ Cierra con dis × 6 y remata

👉 Debes obtener una bolita ligeramente ovalada que será la base de tu calabaza.

🟩 Tallo
1️⃣ Con verde: MR → 6 pb (6)
2️⃣ 2–3 vueltas más en pb (6)
3️⃣ Cierra dejando hebra larga
4️⃣ Cose el tallo en el centro superior de la calabaza

🪡 Rugosidades de calabaza (opcional)
Para simular las “costillas” de la calabaza:

Usar hilo más oscuro
Pasar una aguja desde arriba hacia abajo en 6–8 segmentos
Tirar suavemente hasta marcar
🔗 Acabado llavero
Cose el aro metálico al tallo o directamente al cuerpo con punto deslizado reforzado
Asegura con nudo fuerte
Esconde hebras con aguja lanera`;

    const parsed = parseCrochetPattern(tejeartePost, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.errorRoundsCount).toBe(0);
    expect(parsed.pieces).toHaveLength(2);

    const body = parsed.pieces[0];
    expect(body.name).toBe('CUERPO DE LA CALABAZA');
    expect(body.rounds).toHaveLength(12);
    expect(body.totalStitchesPerUnit).toBe(216);
    expect(body.rounds[0].colorName).toBe('Naranja');
    expect(body.ribsCount).toBe(6);

    const stem = parsed.pieces[1];
    expect(stem.name).toBe('Tallo');
    expect(stem.rounds).toHaveLength(4);
    expect(stem.rounds.map((r) => r.label)).toEqual(['1v', '2v', '3v', '4v']);
    expect(stem.totalStitchesPerUnit).toBe(24);
    expect(stem.rounds[0].colorName).toBe('Verde');

    expect(parsed.totalStitches).toBe(240);
  });

  it('soporta alias sl st como punto deslizado y preserva piezas vacías con Color explícito', () => {
    const slstPattern = `PRUEBA
Color: amarillo
1v: am de 6pb (6)
2v: 6 sl st (6)`;
    const parsedSlst = parseCrochetPattern(slstPattern, DEFAULT_YARN_PALETTE);
    expect(parsedSlst.hasErrors).toBe(false);
    expect(parsedSlst.pieces[0].rounds[1].stitches.every((s) => s.type === 'pd')).toBe(true);

    const explicitEmpty = `PIEZA VACIA
Color: rosa coral`;
    const parsedEmpty = parseCrochetPattern(explicitEmpty, DEFAULT_YARN_PALETTE);
    expect(parsedEmpty.hasErrors).toBe(false);
    expect(parsedEmpty.pieces).toHaveLength(1);
    expect(parsedEmpty.pieces[0].name).toBe('PIEZA VACIA');
  });

  it('valida correctamente el patrón precargado de la jirafita AMIGUMINAT', () => {
    const parsed = parseCrochetPattern(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);

    expect(parsed.hasErrors).toBe(false);
    expect(parsed.errorRoundsCount).toBe(0);
    expect(parsed.pieces).toHaveLength(9);
    expect(parsed.totalPhysicalPieces).toBe(17);
    expect(parsed.totalRoundsUnique).toBe(79);
    expect(parsed.validRoundsCount).toBe(79);
    expect(parsed.totalStitches).toBe(1890);

    const byColor = new Map<string, number>();
    for (const piece of parsed.pieces) {
      for (const round of piece.rounds) {
        for (const stitch of round.stitches) {
          byColor.set(stitch.colorName, (byColor.get(stitch.colorName) ?? 0) + piece.quantity);
        }
      }
    }

    expect(byColor.get('Amarillo')).toBe(1416);
    expect(byColor.get('Café')).toBe(402);
    expect(byColor.get('Blanco')).toBe(72);
  });

  it('expande rangos de vueltas correctamente', () => {
    const input = `CUERPO
Color: amarillo
1v: am de 22pb (22)
6v-8v: 22pb`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds).toHaveLength(4);
    expect(parsed.pieces[0].rounds.map((r) => r.label)).toEqual(['1v', '6v', '7v', '8v']);
    expect(parsed.totalStitches).toBe(88);
  });

  it('valida expresiones complejas con grupos repetidos y remanentes', () => {
    const input = `PIEZA
18v: am de 52pb (52)
19v: (6pb, 1dism)×6, 4pb (46)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    const round19 = parsed.pieces[0].rounds[1];

    expect(round19.status).toBe('valid');
    expect(round19.consumedCount).toBe(52);
    expect(round19.producedCount).toBe(46);
    expect(round19.declaredCount).toBe(46);
  });

  it('detecta errores cuando el conteo escrito no coincide con el calculado', () => {
    const input = `CABEZA
1v: am de 6pb (6)
2v: 6aum (10)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(true);
    expect(parsed.errorRoundsCount).toBe(1);
    expect(parsed.pieces[0].rounds[1].status).toBe('error');
    expect(parsed.pieces[0].rounds[1].messages[0]).toContain('Escrito (10)');
  });

  it('detecta errores cuando la base consumida no coincide con la vuelta anterior', () => {
    const input = `CABEZA
1v: am de 6pb (6)
2v: 8aum (16)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(true);
    expect(parsed.errorRoundsCount).toBe(1);
    expect(parsed.pieces[0].rounds[1].status).toBe('error');
    expect(parsed.pieces[0].rounds[1].messages[0]).toContain('Consume 8 pts base');
  });

  it('soporta todos los puntos (am, pb, aum, dism, pma, pa, pd, cad, BLO, FLO) y cambios de color', () => {
    const input = `PRUEBA
Color: blanco
1v: am de 6pb (6)
2v: BLO 2pb, 1aum, 1dism, 1pma (6)
3v: FLO 2pa, 2pd, 1cad, Cambio de color (rosa coral), 2pb (7)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds[1].loopMode).toBe('BLO');
    expect(parsed.pieces[0].rounds[2].loopMode).toBe('FLO');

    const lastStitchColors = parsed.pieces[0].rounds[2].stitches.slice(-2).map((s) => s.colorName);
    expect(lastStitchColors).toEqual(['Rosa Coral', 'Rosa Coral']);

    const heightRound2 = parsed.pieces[0].rounds[1].heightFactor;
    expect(heightRound2).toBeGreaterThan(1.0);
  });

  it('registra parentIndices exactos para aum, aum3, dism inv, aum pma, bobble/piña y hebras mixtas', () => {
    const input = `TOPO
1v: am de 8pb (8)
2v: 1pb, 1aum, 1aum3, 1dism inv, 1aum pma, 1bobble, 1piña (11)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);

    const stitches = parsed.pieces[0].rounds[1].stitches;
    expect(stitches).toHaveLength(11);
    // 1pb -> parent [0]
    expect(stitches[0].parentIndices).toEqual([0]);
    // 1aum -> parents [1], [1]
    expect(stitches[1].parentIndices).toEqual([1]);
    expect(stitches[2].parentIndices).toEqual([1]);
    expect(stitches[1].shaping).toBe('inc');
    // 1aum3 -> parents [2], [2], [2]
    expect(stitches[3].parentIndices).toEqual([2]);
    expect(stitches[4].parentIndices).toEqual([2]);
    expect(stitches[5].parentIndices).toEqual([2]);
    // 1dism inv -> parents [3, 4]
    expect(stitches[6].parentIndices).toEqual([3, 4]);
    expect(stitches[6].shaping).toBe('dec');
    // 1aum pma -> parents [5], [5] con bodyType pma
    expect(stitches[7].parentIndices).toEqual([5]);
    expect(stitches[8].parentIndices).toEqual([5]);
    expect(stitches[7].bodyType).toBe('pma');
    // 1bobble -> parent [6], 1piña -> parent [7]
    expect(stitches[9].bodyType).toBe('bobble');
    expect(stitches[9].parentIndices).toEqual([6]);
    expect(stitches[10].bodyType).toBe('bobble');
    expect(stitches[10].parentIndices).toEqual([7]);

    // Mixto BLO/FLO dentro de la misma vuelta
    const mixed = parseCrochetPattern(
      `MIX\n1v: am de 12pb (12)\n2v: 6pb BLO, 6pb FLO (12)`,
      DEFAULT_YARN_PALETTE
    );
    expect(mixed.hasErrors).toBe(false);
    expect(mixed.pieces[0].rounds[1].stitches.slice(0, 6).every((s) => s.loopMode === 'BLO')).toBe(
      true
    );
    expect(mixed.pieces[0].rounds[1].stitches.slice(6).every((s) => s.loopMode === 'FLO')).toBe(
      true
    );
  });

  it('soporta nuevos puntos y alias LATAM (dpa, tpa, puff, fp, bp, cangrejo, picot, abanico, saltar, mv, vareta, w, m)', () => {
    const exact = `NUEVOS
1v: am de 12pb (12)
2v: 1dpa, 1tpa, 1puff, 1fp, 1bp, 1cangrejo, 1picot, 1abanico, 1saltar, 1w, 1m (16)`;
    const parsed = parseCrochetPattern(exact, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds[1].consumedCount).toBe(12);
    expect(parsed.pieces[0].rounds[1].producedCount).toBe(16);

    const bodyTypes = parsed.pieces[0].rounds[1].stitches.map((s) => s.bodyType);
    expect(bodyTypes).toContain('dpa');
    expect(bodyTypes).toContain('tpa');
    expect(bodyTypes).toContain('puff');
    expect(bodyTypes).toContain('fp');
    expect(bodyTypes).toContain('bp');
    expect(bodyTypes).toContain('cangrejo');
    expect(bodyTypes).toContain('picot');

    const fanStitches = parsed.pieces[0].rounds[1].stitches.filter((s) => s.type === 'abanico');
    expect(fanStitches).toHaveLength(5);

    const aliases = `ALIAS
1v: am de 8pb (8)
2v: 2mv, 2vareta, 1garbanzo, 1palomita, 1concha, 1sk (11)`;
    const parsedAliases = parseCrochetPattern(aliases, DEFAULT_YARN_PALETTE);
    expect(parsedAliases.hasErrors).toBe(false);
    expect(parsedAliases.pieces[0].rounds[1].consumedCount).toBe(8);
    expect(parsedAliases.pieces[0].rounds[1].producedCount).toBe(11);
    const aliasTypes = parsedAliases.pieces[0].rounds[1].stitches.map((s) => s.bodyType);
    expect(aliasTypes).toContain('pma');
    expect(aliasTypes).toContain('pa');
    expect(aliasTypes).toContain('puff');
    expect(aliasTypes).toContain('bobble');
  });

  it('soporta colores de varias palabras, piel y tonos gris claro/oscuro distintos', () => {
    const pattern = `CUERPO
Color: gris claro
1v: am de 6pb (6)
2v: 3pb, Cambio de color (gris oscuro), 3pb (6)

CABEZA
Color: piel
1v: am de 6pb (6)

HOJAS
Color: verde hoja
1v: am de 6pb (6)

PETALOS
Color: amarillo oro
1v: am de 6pb (6)

PANTALON
Color: azul oscuro
1v: am de 6pb (6)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const lightGray = parsed.pieces[0].rounds[1].stitches[0].colorHex;
    const darkGray = parsed.pieces[0].rounds[1].stitches[5].colorHex;
    expect(lightGray).not.toBe(darkGray);
    expect(parsed.pieces[1].rounds[0].colorHex).not.toBe(lightGray);
    expect(parsed.pieces[2].rounds[0].colorHex).not.toBe(parsed.pieces[3].rounds[0].colorHex);
    expect(parsed.pieces[4].rounds[0].colorHex).not.toBe(darkGray);
  });

  it('parsea Sentido, Ojos, Nariz (explícitos y en prosa) y Conectar con prefijos y nuevas zonas', () => {
    const pattern = `CABEZA
Sentido: horizontal
Ojos: 10v-11v
Nariz: 3v-4v, negro
1v: am de 6pb (6)
2v: 6pb (6)

CUERPO
Sentido: arriba-abajo
Poner los ojos entre las vueltas 5 y 6
Nariz de seguridad entre las vueltas 2 y 3
1v: am de 6pb (6)

PATA
Conectar: CABEZA, zona: frente-abajo, tipo: sentado
1v: am de 6pb (6)

BRAZO IZQ
Conectar: CUERPO, zona: lado-izq, tipo: cosido
1v: am de 6pb (6)

BRAZO DER
Conectar: CUERPO, zona: lado-der, tipo: cosido
1v: am de 6pb (6)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);

    const head = parsed.pieces[0];
    expect(head.orientation).toBe('horizontal');
    expect(head.eyeRowRange).toEqual([10, 11]);
    expect(head.noseRowRange).toEqual([3, 4]);
    expect(head.noseColorHex).toBeTruthy();

    const body = parsed.pieces[1];
    expect(body.orientation).toBe('arriba-abajo');
    expect(body.eyeRowRange).toEqual([5, 6]);
    expect(body.noseRowRange).toEqual([2, 3]);

    expect(parsed.pieces[2].connection?.zone).toBe('frente-abajo');
    expect(parsed.pieces[2].connection?.joinType).toBe('sentado');
    expect(parsed.pieces[3].connection?.zone).toBe('lado-izq');
    expect(parsed.pieces[4].connection?.zone).toBe('lado-der');
  });

  it('soporta carr, dim, pbo, ptpicot, aumentos mixtos [1pb, 1pbo] y filas giradas (1 cad y gire)', () => {
    const pattern = `OREJA
carr 1: am de 6pb (6)
carr 2: [1pb, 1pbo], 3pb, 1dim, 1ptpicot (7)
carr 3: ([1pb, 1pbo])×3, 4pb, 1 cad y gire (10)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);

    const ear = parsed.pieces[0];
    expect(ear.shapeMode).toBe('filas');

    const r2 = ear.rounds[1];
    expect(r2.consumedCount).toBe(6);
    expect(r2.producedCount).toBe(7);
    expect(r2.stitches.some((s) => s.bodyType === 'bobble')).toBe(true);
    expect(r2.stitches.some((s) => s.bodyType === 'picot')).toBe(true);

    const r3 = ear.rounds[2];
    expect(r3.consumedCount).toBe(7);
    expect(r3.producedCount).toBe(10);
    expect(r3.stitches.filter((s) => s.bodyType === 'bobble')).toHaveLength(3);
  });

  it('soporta sintaxis real PDF: 6pb en am, (1pb, 1aum) 6x - (18), [1pb, 1pbo] 2x, - (3carr) y mpa', () => {
    const pattern = `CABEZA
Color: café
carr 1. 6pb en am - (6)
carr 2. 6aum - (12)
carr 3. (1pb, 1aum) 6x - (18)
carr 4-6. 18pb - (3carr)
carr 7. 2pb, [1pb, 1pbo] 2x, 2mpa, 12pb - (20)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds).toHaveLength(7);
    expect(parsed.pieces[0].rounds[0].isMagicRing).toBe(true);
    expect(parsed.pieces[0].rounds[0].producedCount).toBe(6);
    expect(parsed.pieces[0].rounds[2].producedCount).toBe(18);
    expect(parsed.pieces[0].rounds[6].consumedCount).toBe(18);
    expect(parsed.pieces[0].rounds[6].producedCount).toBe(20);
    expect(parsed.pieces[0].rounds[6].stitches.filter((s) => s.bodyType === 'bobble')).toHaveLength(2);
    expect(parsed.pieces[0].rounds[6].stitches.filter((s) => s.bodyType === 'pma')).toHaveLength(2);

    const light = parseCrochetPattern(`A\nColor: gris claro\n1v: am de 6pb (6)`, DEFAULT_YARN_PALETTE);
    expect(light.pieces[0].rounds[0].colorHex).toBe('#B2B7C0');
  });

  it('acepta ángulos de postura de brazo hasta ±180° en Conectar', () => {
    const pattern = `CUERPO
1v: am de 6pb (6)

BRAZO DER
Conectar: CUERPO, lado-der, cosido, altura 90%, ángulo 142°
1v: am de 6pb (6)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[1].connection?.angleDeg).toBe(142);
  });

  it('reconoce Cejas, Boca, Nariz bordada y amarillo miel / rojo vivo', () => {
    const pattern = `CABEZA
Color: amarillo miel
Ojos: 7-8
Cejas: negro
1v: am de 6pb (6)

HOCICO
Color: amarillo miel
Nariz: negro
Boca: rojo
1v: am de 6pb (6)

HOCICO 2
• Bordar nariz negra
Cejas: líneas curvas suaves
Boca: pequeña línea roja
1v: am de 6pb (6)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds[0].colorHex).toBe('#E5A016');
    expect(parsed.pieces[0].eyebrowColorHex).toBe('#1F1F22');
    expect(parsed.pieces[1].noseColorHex).toBe('#1F1F22');
    expect(parsed.pieces[1].mouthColorHex).toBe('#C41E24');
    expect(parsed.pieces[2].noseColorHex).toBe('#1F1F22');
    expect(parsed.pieces[2].eyebrowColorHex).toBe('#1F1F22');
    expect(parsed.pieces[2].mouthColorHex).toBe('#C41E24');
  });

  it('parsea cadena oval nativa sin marcar filas y sin error de conteo en vuelta 2', () => {
    const oval = `HOCICO
1v: 6cad (6)
2v: desde la 2da cad: 1aum, 3pb, 1aum3, 3pb, 1pb (12)
3v-5v: 12pb (12)`;
    const parsed = parseCrochetPattern(oval, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].startStyle).toBe('cadena-oval');
    expect(parsed.pieces[0].shapeMode).toBe('normal');
    expect(parsed.pieces[0].rounds[1].producedCount).toBe(12);
  });

  it('reconoce directivas y prosa de relleno, cierre doblado y tensores internos', () => {
    const pattern = `OREJA
Relleno: sin-relleno
1v: am de 6pb (6)
2v: 6aum (12)
Doblar y cerrar tomando ambos lados

BRAZO
Sin rellenar
Cierre: doblado
1v: am de 6pb (6)
2v: 6aum (12)

CABEZA
Rellenar firme
Tensar: ojos, 8v, 30%
Tensar: 5v-10v, 25%
1v: am de 6pb (6)

COJIN
Relleno ligero
1v: am de 6pb (6)`;

    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].stuffingLevel).toBe('sin-relleno');
    expect(parsed.pieces[0].closeStyle).toBe('doblado');
    expect(parsed.pieces[1].stuffingLevel).toBe('sin-relleno');
    expect(parsed.pieces[1].closeStyle).toBe('doblado');
    expect(parsed.pieces[2].stuffingLevel).toBe('firme');
    expect(parsed.pieces[2].sculptingTies).toEqual([
      { kind: 'eyes', roundA: 8, roundB: 8, pullRatio: 0.3, azimuthDeg: 28 },
      { kind: 'rings', roundA: 5, roundB: 10, pullRatio: 0.25 },
    ]);
    expect(parsed.pieces[3].stuffingLevel).toBe('ligero');
  });

  it('conserva Base, Relleno, Cierre y Tensar en round-trip de patternSerializer', () => {
    const original = `CABEZA
Color: amarillo
Base: cadena-oval
Relleno: firme
Cierre: doblado
Tensar: ojos, 4v, 30%
Tensar: 2v-5v, 20%
1v: 6cad (6)
2v: 1aum, 3pb, 1aum3, 3pb, 1pb (12)
3v-5v: 12pb (12)`;
    const visual = parseToVisualModel(original, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    expect(serialized).toContain('Base: cadena-oval');
    expect(serialized).toContain('Relleno: firme');
    expect(serialized).toContain('Cierre: doblado');
    expect(serialized).toContain('Tensar: ojos, 4v, 30%');
    expect(serialized).toContain('Tensar: 2v-5v, 20%');
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);
    expect(reparsed.hasErrors).toBe(false);
    expect(reparsed.pieces[0].startStyle).toBe('cadena-oval');
    expect(reparsed.pieces[0].stuffingLevel).toBe('firme');
    expect(reparsed.pieces[0].closeStyle).toBe('doblado');
    expect(reparsed.pieces[0].sculptingTies).toHaveLength(2);
  });

  it('parsea coordenadas exactas en puntos para ojos, nariz, cejas, boca, unir piernas y mechones (explícito y prosa)', () => {
    const pattern = `CABEZA
Color: piel
Ojos: 10v-11v, 6 pts
Nariz: 8v-9v, 3 pts, negro
Cejas: 13v, 3 pts, negro
Boca: 6v, 4 pts, rojo
1v: am de 6pb (6)

PIERNAS (×2)
Color: azul
Unir piernas: 3cad
1v: am de 6pb (6)

CABELLO
Color: café
Mechones: 16 de 14cad, rizo 35%
1v: am de 6pb (6)

OREJAS (×2)
Color: piel
Coser entre las vueltas 12 y 15
1v: am de 6pb (6)

CABEZA PROSA
Colocar ojos entre las vueltas 9 y 10 con 7 puntos de separación
Bordar nariz negra cubriendo 3 puntos
Unir ambas piernas con 4 cadenetas
Tejer 12 mechones de 10 cadenetas
1v: am de 6pb (6)`;

    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);

    const head = parsed.pieces[0];
    expect(head.eyeRowRange).toEqual([10, 11]);
    expect(head.eyeStitchSeparation).toBe(6);
    expect(head.noseRowRange).toEqual([8, 9]);
    expect(head.noseWidthStitches).toBe(3);
    expect(head.eyebrowRowRange).toEqual([13, 13]);
    expect(head.eyebrowWidthStitches).toBe(3);
    expect(head.mouthRowRange).toEqual([6, 6]);
    expect(head.mouthWidthStitches).toBe(4);

    const legs = parsed.pieces[1];
    expect(legs.legJoinBridgeChains).toBe(3);

    const hair = parsed.pieces[2];
    expect(hair.hairStrands).toEqual({ count: 16, chainLength: 14, curl: 0.35 });

    const ears = parsed.pieces[3];
    expect(ears.connection?.attachRowRange).toEqual([12, 15]);

    const prose = parsed.pieces[4];
    expect(prose.eyeRowRange).toEqual([9, 10]);
    expect(prose.eyeStitchSeparation).toBe(7);
    expect(prose.noseWidthStitches).toBe(3);
    expect(prose.legJoinBridgeChains).toBe(4);
    expect(prose.hairStrands).toEqual({ count: 12, chainLength: 10 });

    // Round-trip via patternSerializer preserves all new fields
    const visual = parseToVisualModel(
      `CABEZA
Color: piel
Ojos: 10v-11v, 6 pts
Nariz: 8v-9v, 3 pts, negro
Cejas: 13v, 3 pts, negro
Boca: 6v, 4 pts, rojo
Unir piernas: 3cad
Mechones: 16 de 14cad, rizo 35%
1v: am de 6pb (6)

OREJAS (×2)
Color: piel
Conectar: CABEZA, lados, cosido, vuelta 12v-15v, desp 2 pts
1v: am de 6pb (6)`,
      DEFAULT_YARN_PALETTE
    );
    const serialized = serializeVisualModel(visual);
    expect(serialized).toContain('Ojos: 10v-11v, 6 pts');
    expect(serialized).toContain('Nariz: 8v-9v, 3 pts, negro');
    expect(serialized).toContain('Cejas: 13v, 3 pts, negro');
    expect(serialized).toContain('Boca: 6v, 4 pts, rojo');
    expect(serialized).toContain('Unir piernas: 3cad');
    expect(serialized).toContain('Mechones: 16 de 14cad, rizo 35%');
    expect(serialized).toContain('vuelta 12v-15v');
    expect(serialized).toContain('desp 2 pts');

    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);
    expect(reparsed.hasErrors).toBe(false);
    expect(reparsed.pieces[0].eyeStitchSeparation).toBe(6);
    expect(reparsed.pieces[1].connection?.attachRowRange).toEqual([12, 15]);
    expect(reparsed.pieces[1].connection?.azimuthOffsetStitches).toBe(2);
  });

  it('mantiene shapeMode normal en vueltas cortas parciales (isShortRow) sobre anillo mágico y valida la siguiente vuelta completa', () => {
    const pattern = `TALON
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb (12)
4v: 5pb, girar (5)
5v: 12pb (12)`;

    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const piece = parsed.pieces[0];
    expect(piece.shapeMode).toBe('normal');
    expect(piece.rounds[3].isShortRow).toBe(true);
    expect(piece.rounds[3].status).toBe('valid');
    expect(piece.rounds[4].status).toBe('valid');
    expect(piece.rounds[4].expectedBase).toBe(12);
  });
});
