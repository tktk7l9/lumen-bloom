# About this repository (for AI/Claude)

"Lumen Bloom": a 3D wallpaper that looks like a photograph of a vase on a window sill, lit in real time by the sun, moon and weather at the current location.
The camera looks at the window from inside the room. The window faces the equator (south in Japan), so the sun and moon shine in from their real direction and the bars' shadow moves across the oak table. Outside is a blurred garden that follows the season; rain runs down the glass, snow falls and settles outside, frost grows from the edges below 0 °C, and at night a room lamp and distant town lights take over. It is meant to be left running as a wallpaper.

## Development conventions

- **Vanilla Vite + TypeScript**. No framework. The UI is built directly in the DOM (`src/ui/`).
- **The lib (engine) layer = pure functions only, with no Three.js dependency** (`src/engine/**`). The scene layer (`src/scene/**`) only assembles Three.js and stays limited to drawing whatever the engine layer outputs. Procedural generation of vases and flowers follows the same principle, split into "shape computation (engine)" and "geometry assembly (scene)". Flowers are built in real metres.
- **Objects are generated procedurally**. External 3D assets (GLTF etc.) are not used (to keep the CSP self-contained and avoid licensing). Seasonal arrangements are the catalog in `src/engine/arrangements.ts` (pure data, including the weekly selection logic, 100% tested) + `src/scene/objects/arrangementFactory.ts` (catalog → Three.js group) + the per-kind builders in `objects/flora/`. When adding a new flower, touch this set of three (catalog entry → flora builder → the factory's `BUILDERS` table). Describe a flower with separate petals as a `Blossom` (`flora/blossom.ts`) where possible; every builder works through the `Plant` kit (`flora/plant.ts`), which instances the parts and moves them between bud, open and fallen. `arrangementFactory.test.ts` runs over the whole catalog and limits triangles and draw calls. `?obj=` pins one; the flower catalog (`src/ui/flowerCatalog.ts`, opened from the info card) lists them by month and sets the same parameter.
- **A strict CSP is assumed** (`public/_headers`, pinned by `src/headers.test.ts`). No inline script/style. The only external resource is the weather API (only `https://api.open-meteo.com` is added to `connect-src`). No external images are used at all: wood, plaster, petals, leaves, linen and the garden are GLSL baked into textures at startup (`src/scene/bake.ts`).
- **Permissions-Policy is `geolocation=(self), screen-wake-lock=(self)`**. Do not revert it to the template's deny-all (`geolocation=()`) (getting the current location is a core feature). camera stays `()`.
- **The picture is an average of many passes** (`src/scene/accumulator.ts`). Every pass draws the whole room with one sample of each light and one lens and subpixel position (`src/engine/render/sampling.ts`); soft shadows, bounced light, light through petals, depth of field and antialiasing all come from the sum. When it is finished, 3D drawing stops and only one fullscreen pass keeps running for the view outside (`src/scene/presenter.ts`). A change of light or flowers makes the next picture out of sight and fades it in.
  - Nothing in the room may move while passes are added: that is why the flowers do not sway.
  - `uPass` must be the plain pass counter. Noise that varies per pass (`stipple()` in `shaders/noise.ts`) leaves a fixed dot pattern with anything else.
  - Check details in a finished picture. After a few passes, shadows are still hard copies of single samples.
  - Alpha 0 in the room target means "open window": the present pass puts the outside there.
- **Lights are always the same four, in the same order** (`src/scene/lightRig.ts`; the order is relied on in `src/scene/litMaterial.ts`): directional 0 sun or moon, directional 1 the room, spot 0 a point of the window, spot 1 the sunlit table or the lamp. There is no ambient light, and the environment map only makes reflections; its diffuse part is removed because the sampled lights already stand for it.
- **Materials patch three.js shader snippets** (`replaceChunk()` in `litMaterial.ts` throws if a snippet is gone). `litMaterial.test.ts` runs the patches without a GPU, so a three.js upgrade that moves a snippet fails in CI instead of showing a black window.
- **The glass vase is traced, not rasterized** (`shaders/vessel.ts`): rays go through glass, water and stem pieces and read the room's color and depth of the same pass. Its caustics are photons counted in a texture. It is the most expensive shader per pixel; measure when you change it.
- **Quality is measured, not guessed** (`src/engine/render/quality.ts`, `measure()` in `stage.ts`): the first passes decide the number of pixels, passes, shadow texels and photons. It uses its own clock because the orchestrator clamps `dt`.
- **Browser storage goes through `src/ui/storage.ts`**, never `localStorage` directly: reading it throws when site data is blocked, which stopped the wallpaper before its first frame.
- **A lost GPU context reloads the page** (`webglcontextrestored` in `src/scene/stage.ts`): three rebuilds itself but not what was rendered into textures, and nearly everything here was.
- **Dynamic import for heavy work**: `src/orchestrator.ts` and everything after it is loaded from `src/main.ts` via `import()`. However, because this app is a wallpaper that needs 3D rendering right after startup, the principle used in other apps ("defer until click") does not apply as is.
- **Staged 3D boot (Lighthouse TBT/LCP, measured 2026-09-29)**: three.js lives in its own chunk (`src/scene/stage.ts`, imported by the orchestrator). The orchestrator paints the DOM overlays first (the info card text is the LCP element), then `bootScene()` builds the stage one step per task (`afterNextPaint`/`yieldToMain` in `src/engine/util/yieldToMain.ts`) and calls `stage.precompile()` (`src/scene/precompile.ts`) before the first frame. Before this, the first `render()` linked ~30 programs synchronously in one ~700ms task (mobile TBT 600ms+). Rules that keep it working: ① the first frame must not create new programs — precompile covers the room, vase, caustics, shadow-depth and fullscreen programs; if you add a render feature that changes program keys (new pass, light, shadow setting, environment), check that no program is created inside the first `render()` ② the first uniform query per program is a blocking GPU round trip, so precompile issues it one program per task ③ use `PCFShadowMap`, not `PCFSoftShadowMap` (removed in three r18x; the shadow pass swaps it on the first frame, which changes every program key and forces a full relink).

## Testing policy (lib 100%)

- `src/engine/**` has a 100% coverage gate (`vitest.config.ts`). `src/scene/**` is excluded as the Three.js/WebGL layer.
- `src/ui/**` and `src/orchestrator.ts` are covered by behavioural jsdom tests (Testing Library + user-event; gate 98%/95% branches in `vitest.config.ts`). Each DOM test file opts into jsdom with a `// @vitest-environment jsdom` docblock; engine tests stay in node. Query by role/accessible name and assert visible text, `hidden` state, focus and `localStorage` — no snapshot tests. jsdom has no `showModal()` / `close()`; `src/test/dialog.ts` stands in. `src/orchestrator.test.ts` mocks `./scene/stage` (the Three.js chunk) and fakes timers including `performance` and `requestAnimationFrame` so the frame loop's `dt` is on the same clock; `startApp()` has no teardown, so the test records the document/window listeners it adds and removes them after each test.
- Rendering is checked by eye: there is no GPU in CI. Look at a finished picture at several times of day (`?t=`), in rain and snow, and at bud, half-open and shedding stages; contact sheets of all kinds find mistakes that single pictures miss.
- Sun position calculation (`src/engine/astro/**`, ported from skydial) is checked against fixtures (`__fixtures__/ephemeris.ts`, source comments required): NOAA Solar Calculator, USNO, JPL Horizons. Tolerance ±1 min / ±0.1°.
- Weather mapping (`src/engine/weather/mapping.ts`) is tested table-driven over every WMO weather code category plus the unknown-code fallback.
- The weather client (`src/engine/weather/client.ts`) takes `fetchImpl` via DI and covers the four paths success / HTTP error / network exception / JSON parse failure with mocks. Without a caller signal it aborts on its own after `WEATHER_TIMEOUT_MS` and rejects bodies over `WEATHER_MAX_BODY_BYTES` before parsing; keep both. Verify the real Open-Meteo response shape once against the live API during development (mocks alone can't catch drift).
- The service worker (`public/sw.js`) is exercised by `src/sw.test.ts`, which loads the script into a fake `self` / `caches` / `fetch` global. The offline shell is keyed by `/` only: Workers static assets redirect `/index.html` to `/` (307), and a redirected response can't answer a navigation. Bump `CACHE` when the shell list or the caching rules change.
- Procedural generation (`src/engine/geometry/**`) is tested for determinism (same seed → same output), invariants (radius > 0 etc.) and boundary values.

## Sources for the astronomy

- Sun: Meeus "Astronomical Algorithms" ch.25 low-precision formulas (error ~0.01°). Moon: Meeus ch.47 truncated (~0.05°) + ch.48 (moon age, illuminated fraction), ported from skydial. Coordinate transforms and atmospheric refraction (Sæmundsson) live in `src/engine/astro/coords.ts`. Azimuth convention is N=0°, clockwise.
- The sun direction vector `sunDirection(azDeg, altDeg)` is the ENU unit vector `[sin(az)cos(alt), sin(alt), -cos(az)cos(alt)]` (Y up, -Z = north). The scene's axes belong to the window instead (-Z points out of it); `src/engine/window/windowSun.ts` converts.
- The light curves (`src/engine/scene-state/sceneState.ts`, continuous through twilight) are staging, not astronomy, so they are not checked against fixtures but by boundary-value and monotonicity tests. `windowLightDirection()` also bends the truth a little so that a high or sideways sun still reaches the table.

## Weather source

- [Open-Meteo](https://open-meteo.com/) `current` API (free, no API key, CORS enabled). Clear/cloudy/fog/rain/snow/thunderstorm is decided from the WMO weather code.
- On a fetch failure the last good value is kept (`shouldKeepStale`). Only when no fetch has ever succeeded does it fall back to a neutral mood, so the wallpaper doesn't break even if the weather API is completely down.

## Commit granularity

Commit once a phase comes together (astronomy engine port / Three.js skeleton / vase & flowers / sunlight wiring / Geolocation wiring / weather client / weather effects / finishing touches), together with its tests.
Keep tsc green / tests green / build green before committing.

## Notes

- **public** (since 2026-07-14). It is a public repository, so do not put personal information or real data in code/tests.
- The sun/moon positions and the weather are all approximations (not for navigation, surveying or disaster prevention). The window always faces the equator, whatever the viewer's own window does.
