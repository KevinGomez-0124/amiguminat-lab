# Amiguminat Lab

**Amiguminat Lab** es el MVP local en español para diseñar patrones de amigurumis, visualizarlos en 3D vuelta por vuelta y calcular su consumo de lana y precios sugeridos en tiempo real bajo las reglas de la marca artesanal **AMIGUMINAT**.

## Características principales

1. **Editor de Patrones en Español con validador en vivo**
   - Secciones por pieza (`CABEZA`, `CUERPO`, `PATAS (×2)`, `BRAZOS (×2)`, `OREJAS (×2)`, `HOCICO`, `CUERNITOS (×2)`).
   - Vueltas simples y rangos (`1v: am de 6pb (6)`, `6v-8v: 22pb`, `19v: (6pb, 1dism)×6, 4pb (46)`).
   - Puntos soportados: `am`, `pb`, `aum`, `dism`, `pma`, `pa`, `pd`, `cad`, `BLO`, `FLO`.
   - Cambios de color inline (`Color: café`, `Cambio de color (amarillo)`, etc.) conectados a una paleta editable.
   - Validador automático vuelta por vuelta que compara puntos producidos vs. escritos y puntos consumidos vs. la vuelta anterior.
   - Incluye una **jirafita amigurumi** precargada con 7 secciones (11 piezas físicas, 75 vueltas únicas y 1.488 puntos totales).

2. **Simulador 3D en vivo (Three.js)**
   - Convierte cada vuelta en anillos reales (`r ∝ puntos / 2π`) con altura proporcional al tipo de punto (`pb`, `pma`, `pa`, etc.).
   - Renderiza cada punto con `InstancedMesh` para mantener fluidez en equipos con 8 GB de RAM.
   - Permite alternar entre **vista ensamblada completa** o **una pieza individual**, usar el **slider de progreso de tejido** (manual o animado), mostrar/ocultar **ojos de seguridad** y rotar/hacer zoom con `OrbitControls`.

3. **Motor de Consumo de Lana y Costeo AMIGUMINAT**
   - Grosor/aguja seleccionable: `2.5 mm fino (~0.014 g/pt)`, `3.0 mm medio (~0.018 g/pt)`, `4.0 mm chenille (~0.032 g/pt)` + `10%` de merma editable.
   - Desglose por color con gramos y ovillos de 100 g a comprar.
   - Parámetros editables AMIGUMINAT: ovillo 100 g (`$12.500 COP`), tarifa hora (`$10.000 COP/h`), velocidad (`950 pts/h` + armado por pieza), nivel de patrón (`×1.0`, `×1.20`, `×1.35`), empaque (`$5.000 COP`), insumos extra (`$4.000 COP`) y margen (`30%`).
   - Precios redondeados a múltiplos de `$1.000 COP`: **Precio Piso**, **Precio Sugerido (+30%)**, **Precio Urgente (+20%)** y **ganancia neta por hora**.
   - Exportación rápida en texto listo para pegar en WhatsApp.

## Estructura del proyecto

```text
amiguminat-lab/
├── src/
│   ├── parser/
│   │   ├── crochetParser.ts          # Parser y validador en español
│   │   └── __tests__/
│   ├── engine/
│   │   ├── costEngine.ts             # Consumo de lana, precios COP y resumen WhatsApp
│   │   └── __tests__/
│   ├── viewer/
│   │   └── CrochetScene3D.ts         # Motor 3D con Three.js + OrbitControls
│   ├── components/
│   │   ├── HeaderBar.tsx
│   │   ├── PatternEditorPanel.tsx
│   │   ├── Viewer3DPanel.tsx
│   │   └── CostEnginePanel.tsx
│   ├── data/
│   │   └── defaultPattern.ts         # Paleta base y jirafita amigurumi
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
npm test      # Ejecuta las pruebas unitarias del parser y motor de costeo
npm run build # Verifica tipos con TypeScript y genera el bundle de producción
```
