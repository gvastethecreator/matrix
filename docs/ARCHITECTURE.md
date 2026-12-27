# Contributor architecture overview

The editor and standalone exports run the same Three.js engine. React owns editor state; the engine owns rendering and GPU resources. The app has no application API or database.

## Module ownership

| Path                                           | Responsibility                                                                                                                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `App.tsx`                                      | Configuration state, side panel, idle fade, shortcuts, undo history, preset tour, reveal upload, copying and downloading the export. |
| `components/ParticleCanvas.tsx`                | Canvas and engine-controller lifecycle. Configuration updates keep the controller mounted.                                           |
| `components/ControlPanel.tsx`                  | Terminal-style tabbed controls, preset cards, and the field renderers.                                                               |
| `components/PresetPreview.tsx`                 | Canvas sketch of a preset's formation, glyphs, and colors for its card.                                                              |
| `config/controls.ts`                           | Declarative control sections: config key, widget kind, range, and visibility rule.                                                   |
| `config/initialConfig.ts`, `config/presets.ts` | Defaults, grouped presets; every preset starts from the defaults.                                                                    |
| `config/constants.ts`                          | Glyph strings, selectable options, direction vectors, and renderer budgets.                                                          |
| `config/configState.ts`                        | Stored-config parsing, defaults, numeric range normalization, and preset application.                                                |
| `utils/persist.ts`                             | Debounced storage writes, duplicate-write suppression, flush, and write-error results.                                               |
| `engine/matrixRain.js`                         | Shared WebGPU/WebGL2 renderer, shader effects, reveal masks, pointer input, and cleanup.                                             |
| `utils/exportHtml.ts`, `config/enginePin.ts`   | Standalone document generation and the Three.js CDN version pin.                                                                     |
| `utils/editorUx.ts`                            | Stored panel visibility, keyboard shortcuts, and editor notices.                                                                     |
| `utils/revealImage.ts`                         | Downscales an uploaded reveal image to a small JPEG data URL.                                                                        |
| `utils/random.ts`                              | Mutate: changes 3 to 5 visible controls, keeps ordered speed, trail, and depth ranges.                                               |
| `server.mjs`                                   | Local serving of an existing `dist/` build. Neither published site uses this server.                                                 |

## Configuration and persistence

`App` owns the active `Config`. The panel sends changes to React; it does not own a second saved configuration. `configState` combines saved values with defaults and normalizes the numeric ranges it validates.

The editor saves settings in `matrix_config` and panel visibility in `matrix_ui_visible`. Keep them stable. Persistence batches rapid edits, skips unchanged serialized values, and flushes pending changes during cleanup. Write failures are reported to the user. Custom glyph text uses a visible placeholder when empty or invalid.

Vite builds English at `/` and Spanish at `/es/` from one template. `utils/language.ts` supplies the metadata for both routes and stores explicit language choices in `matrix.language`. The editor changes the URL in place, preserving the query, fragment and undo history. `config/labels.ts` and `config/presets.ts` translate labels at the point of display. Preset keys and user-entered text stay unchanged in storage and exports.

## Rendering and export

`engine/matrixRain.js` is a plain JavaScript module with no imports. `runMatrixAnimation(THREE, canvas, config, tables)` receives Three.js and the lookup data from `engineTables` in `config/constants.ts`. The editor imports the module. The export embeds the file text through Vite's `?raw` import, removes `export`, and serializes `engineTables` beside it; standalone HTML imports the pinned `three.webgpu.js` module. Keep the file self-contained and do not replace the text with `Function#toString()`; minification would change that contract.

One TSL graph supports both WebGPU and the WebGL2 fallback. Each stream slot gets a fixed trail length when streams are built, and a per-instance slot attribute maps every drawn instance to a live glyph; the GPU never processes hidden trail slots. Reveal masks come from text, an uploaded image, or the camera; the shader reads their luminance. The optional audio mode reads microphone loudness with a Web Audio analyser each frame; loudness raises speed, glyph brightness, and bloom, and sudden energy jumps trigger a splash and a short glitch burst. Glyph transforms and visual effects run in the shader.

`formation` selects one entry of the engine's `shapes` table, which maps a position along a stream to a place in space; `curtain` is the flat rain. Each formation compiles its own material on first use, so the curtain never pays for the others. A new formation needs four matching parts: its entry in `shapes`, its path length in `pathLength()`, its name in `types.ts` and `formations`, and a sketch in `PresetPreview.tsx`. The CPU advances streams along that path length and stores it beside each stream, which keeps letters evenly spaced.

Look uniforms (colors, bloom, focus, sweep, CRT) glide to new values, and a new preset or formation fades in. The composite pass compresses only the rain's light, so highlights keep their hue and light backgrounds stay unchanged. Adaptive quality lowers the internal render size below about 45 fps, undoes a step that brings no gain, and never resizes the canvas. Font or character-set changes rebuild the glyph atlas; ordinary visual changes update uniforms. The engine observes canvas size, pauses while the document is hidden, and disposes its resources and listeners when destroyed.

Preserve `grow`, `attract`, `repel`, `swirl`, splash, and the direct download path. Rendering limits are capacity bounds; they do not promise a frame rate.

## Verification

`pnpm check` builds before running tests so the export test can inspect the fresh production bundle. The existing tests cover saved configuration, mutation limits, preset ranges, persistence, export documents, and engine instance limits and lifecycle. Renderer or interaction changes also need a rendered browser check.
