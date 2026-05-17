# Reworld Layout Plugin

External [Simularca](https://github.com/elliotwoods) plugin that procedurally lays out the **Reworld** art installation: a grid of circular **modules** grouped into rectangular **panels**, with an optional faceted curvature between side-by-side panel columns.

## Model

- Each module is drawn as a flat circle.
- Modules are grouped into panels (default 3 x 3 modules).
- Panel size is **calculated** = `modulesPerPanel x modulePitch` (not user-entered). At the 140 mm default pitch a 3 x 3 panel is 420 x 420 mm.
- Panels tile into a grid (default 6 x 6 panels).
- Horizontally adjacent panel columns are rotated about world Y by `panelCurvature` degrees at their shared vertical seam (rigid, faceted). The first panel column lies in the XY plane.
- Panels stacked vertically (rows) are **not** rotated.

All linear values are millimetres in the inspector and converted to metres (the app's scene unit) internally.

## Parameters

| Parameter | Default | Unit | Notes |
|---|---|---|---|
| Modules / Panel X | 3 | – | module columns per panel |
| Modules / Panel Y | 3 | – | module rows per panel |
| Panels X | 6 | – | panel columns (curvature applies here) |
| Panels Y | 6 | – | panel rows (no curvature) |
| Module Pitch | 140 | mm | center-to-center; panel size derived from this |
| Module Diameter | 120 | mm | circle drawn per module |
| Panel Curvature | 4 | deg | angle per vertical seam; negative reverses the fan |
| Circle Segments | 48 | – | circle tessellation |
| Module Color | #ffffff | – | |

The inspector status panel reports the calculated panel size, total panels/modules, total fan angle, flat span and chord width.

## Build

```
npm install
npm run build
```

This emits `dist/index.js` (+ `dist/index.d.ts`), which the desktop app auto-discovers from `plugins-external/*/dist/index.js` on startup and via dev hot-reload.

## Load in the host app

Place this repo at `plugins-external/simularca-reworld-layout-plugin` inside the Simularca working tree, run `npm run build`, and restart (or let the dev session hot-reload). You can also load it manually in the Simularca console:

```
plugin.load("file:///ABSOLUTE_PATH/dist/index.js")
```

Then spawn the **Reworld Layout** actor.

## Test

```
npm run typecheck
npm run test
```
