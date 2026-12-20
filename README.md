# Amiguminat Lab

**Amiguminat Lab** es una aplicación web en español para diseñar patrones de amigurumis, validarlos vuelta por vuelta, simularlos en **3D con topología real de crochet** y calcular su consumo de lana y precios sugeridos en tiempo real bajo las reglas de **AMIGUMINAT**.

## Características principales

1. **Editor de Patrones en Español con validador y topología real**
   - Secciones por pieza (`CABEZA`, `CUERPO`, `PATAS (×2)`, `BRAZOS (×2)`, `OREJAS (×2)`, `HOCICO`, `CUERNITOS (×2)`).
   - Vueltas simples y rangos (`1v: am de 6pb (6)`, `6v-8v: 22pb`, `19v: (6pb, 1dism)×6, 4pb (46)`).
   - Puntos y técnicas soportadas: `am`, `pb`, `aum`, `aum pma`, `aum pa`, `aum3` (`aum triple`), `dism`, `dism inv`, `dism3`, `pma`, `pa`, `pd`, `cad`, `bobble` (`puff` / `piña` / `popcorn` / `garbanzo`) y modificadores `BLO`, `FLO`, `ambas` (incluso mixtos en una misma vuelta, ej. `6pb BLO, 6pb FLO`).
   - Cambios de color inline (`Color: café`, `Cambio de color (amarillo)`, etc.) conectados a una paleta editable.
   - Validador vuelta por vuelta con trazado exacto de índices padre-hijo (`parentIndices`).
   - Incluye **3 presets listos para probar**: **Jirafita AMIGUMINAT**, **Bolita perfecta** (esfera pura `6→30→6` con franja blanca) y **Curva y técnicas** (base `BLO`, barriga asimétrica, `bobble`, `pma`/`pa` y `dism inv`).

2. **Simulador 3D Topológico (Three.js + XPBD)**
   - **Grafo físico por punto (`crochetTopology.ts`)**: cada punto se enlaza a sus padres reales (`aum` 1→2, `dism` 2→1, `BLO` bisagra ~90°, `FLO` hacia afuera, `pma`/`pa` más altos que `pb`) y se relaja mediante XPBD (60 iteraciones) + presión interna de relleno.
   - **Malla textil continua con atlas PBR procedural (`crochetTexture.ts`)**: reemplaza las bolitas sueltas por tejido continuo coloreado punto por punto con mapa normal Sobel, oclusión ambiental y rugosidad mate de lana.
   - Alterna entre **puntada `X` (Yarn-Under)** y **`V` (Yarn-Over)**, y entre **Tejido** realista o **Malla de tensión** (azul = flojo, verde = ideal, rojo = tenso).
   - Acabado de brillo fibroso (`sheen`) adaptado al grosor elegido (`2.5 mm`, `3.0 mm`, `4.0 mm chenille`).
   - Vista ensamblada completa o por pieza, slider de progreso de tejido, ojos de seguridad con reflejo y cámara `OrbitControls`.

3. **Motor de Consumo de Lana y Costeo AMIGUMINAT**
   - Grosor/aguja seleccionable: `2.5 mm fino (~0.014 g/pt)`, `3.0 mm medio (~0.018 g/pt)`, `4.0 mm chenille (~0.032 g/pt)` + merma editable (`+10%`).
   - Desglose por color con gramos y ovillos de 100 g a comprar.
   - Parámetros editables AMIGUMINAT: ovillo 100 g (`$12.500 COP`), tarifa hora (`$10.000 COP/h`), velocidad (`950 pts/h` + armado por pieza), nivel de patrón (`×1.0`, `×1.20`, `×1.35`), empaque (`$5.000 COP`), insumos extra (`$4.000 COP`) y margen (`30%`).
   - Precios redondeados a múltiplos de `$1.000 COP`: **Precio Piso**, **Precio Sugerido (+30%)**, **Precio Urgente (+20%)** y **ganancia neta por hora**.
   - Exportación rápida en texto listo para pegar en WhatsApp.

## Estructura del proyecto

```text
amiguminat-lab/
├── src/
│   ├── parser/
│   │   ├── crochetParser.ts          # Parser, validador y topología padre-hijo en español
│   │   └── __tests__/
│   ├── engine/
│   │   ├── costEngine.ts             # Consumo de lana, precios COP y resumen WhatsApp
│   │   └── __tests__/
│   ├── viewer/
│   │   ├── crochetTopology.ts        # Motor físico XPBD + presión de relleno
│   │   ├── crochetTexture.ts         # Atlas procedural PBR de crochet (X / V, pma/pa, BLO, pd)
│   │   ├── CrochetScene3D.ts         # Malla textil continua y modo Malla de tensión
│   │   └── __tests__/
│   ├── components/
│   │   ├── HeaderBar.tsx
│   │   ├── PatternEditorPanel.tsx
│   │   ├── Viewer3DPanel.tsx
│   │   └── CostEnginePanel.tsx
│   ├── data/
│   │   └── defaultPattern.ts         # Paleta base y 3 presets (Jirafita, Bolita, Curva)
│   ├── types/
│   │   └── amigurumi.ts
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Cómo ejecutarlo localmente

```bash
npm install
npm run dev
```

Abre la dirección que imprime Vite en tu navegador (por defecto `http://127.0.0.1:5173`).

## Pruebas y compilación

```bash
npm test      # Pruebas unitarias del parser, motor de costeo y topología XPBD
npm run build # Verifica tipos con TypeScript y genera el bundle de producción (base: './')
```
