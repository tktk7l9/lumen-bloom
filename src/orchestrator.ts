// The sun/moon use the device's real location when available (falling back
// to Tokyo otherwise); the render loop recomputes their positions on a slow
// cadence since they barely move frame to frame. Weather polls far less
// often — Open-Meteo's own data updates roughly hourly. URL query params
// can pin the location (?lat=&lng=), shift time (?t=), pick the centerpiece
// (?obj=), or force the HUD (?hud=).

import {
  arrangementForDate,
  findArrangement,
  flowerCalendar,
  type Arrangement,
} from "./engine/arrangements";
import { moonPosition } from "./engine/astro/lunar";
import { moonPhase } from "./engine/astro/moonphase";
import { sunPosition } from "./engine/astro/solar";
import type { GeoLocation } from "./engine/astro/types";
import { bloomStageForDate } from "./engine/bloomCycle";
import {
  isLocationGranted,
  loadSavedLocation,
  requestLocation,
  saveLocation,
} from "./engine/geolocation/geolocation";
import { deriveSceneState } from "./engine/scene-state/sceneState";
import { canRestorePrompt, restoreButtonVisible, type OverlayFlags } from "./engine/overlayState";
import { parseUrlOverrides, withObjectId } from "./engine/urlState";
import { afterNextPaint, yieldToMain } from "./engine/util/yieldToMain";
import { fetchCurrentWeather } from "./engine/weather/client";
import { shouldKeepStale } from "./engine/weather/staleness";
import type { WeatherSnapshot } from "./engine/weather/types";
import type { Stage } from "./scene/stage";
import { createFlowerCatalog } from "./ui/flowerCatalog";
import { createHud } from "./ui/hud";
import { createInfoCard } from "./ui/infoCard";
import { createPermissionPrompt } from "./ui/permissionPrompt";
import { createRestoreButton } from "./ui/restoreButton";
import { storage } from "./ui/storage";
import { createToast } from "./ui/toast";
import { setupWakeLock } from "./ui/wakeLock";

// Used until a real GPS fix lands (or forever, if the user denies it).
const FALLBACK_LOCATION: GeoLocation = { lat: 35.6762, lng: 139.6503 }; // Tokyo

const SUN_UPDATE_INTERVAL_SEC = 1;
// Under reduced motion the loop stops once a picture is finished, so the
// sun is refreshed on a plain timer instead — slower is fine, since a value
// that moves this little is indistinguishable at 1s vs 5min granularity anyway.
const SUN_REDUCED_MOTION_REFRESH_MS = 5 * 60 * 1000;
const HUD_REFRESH_MS = 30 * 1000;
const WEATHER_POLL_MS = 12 * 60 * 1000;
// A fetch failure keeps showing the last good weather for a while (a rain
// scene shouldn't visibly clear up just because one poll failed), but past
// this age an unreachable API falls back to a neutral mood instead.
const WEATHER_MAX_STALE_MS = 30 * 60 * 1000;
// How often a wallpaper that comes back into view may look up where it is.
const LOCATION_RECHECK_MS = 60 * 60 * 1000;
// The first picture gets better with every pass. The veil lifts once it is
// past the rough stage, or after a moment on a device that is slow at it.
const VEIL_PASSES = 12;
const VEIL_MIN_PASSES = 3;
const VEIL_MAX_MS = 1500;

export function startApp(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#scene");
  const appMount = document.querySelector<HTMLDivElement>("#app");
  if (!canvas || !appMount) return;

  // Start fetching the Three.js chunk right away; the overlays below don't
  // need it and paint while it downloads.
  const stageModule = import("./scene/stage");

  const overrides = parseUrlOverrides(window.location.search, Date.now());
  const now = (): Date => new Date(Date.now() + (overrides.timeOffsetMs ?? 0));

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Cheap DOM (HUD, location prompt) goes up before the expensive 3D init so
  // the page has real text content seconds earlier on slow devices. The
  // prompt's click handler is bound lazily — the heavy pieces it needs are
  // created right after.
  // Hiding an overlay is instant; an undo toast and a restore button make
  // it reversible (SHIG 57, 54, 60). Focus follows the overlay back so a
  // keyboard user never lands on <body>.
  const toast = createToast(appMount, () => restoreButton.focus());
  const restoreButton = createRestoreButton(appMount, restoreOverlays);
  const hud = createHud(appMount, overrides.hud, () => {
    toast.show("時計を隠しました", () => {
      hud.show();
      syncRestoreButton();
      hud.focus();
    });
    syncRestoreButton();
  });
  const infoCard = createInfoCard(appMount, overrides.info, {
    onUserHide: () => {
      toast.show("花の説明を隠しました", () => {
        infoCard.show();
        syncRestoreButton();
        infoCard.focus();
      });
      syncRestoreButton();
    },
    onOpenCatalog: () => {
      const date = now();
      const weekly = arrangementForDate(date, currentLocation.lat);
      catalog.open({
        months: flowerCalendar(date, currentLocation.lat),
        weeklyId: weekly.id,
        shownId: (pickedArrangement ?? weekly).id,
      });
    },
    onBackToWeekly: () => pickArrangement(null),
  });
  const catalog = createFlowerCatalog(appMount, pickArrangement);
  let requestGeolocation: (() => void) | null = null;
  const wantsPrompt =
    overrides.location === null && loadSavedLocation(storage) === null;
  const prompt = wantsPrompt
    ? createPermissionPrompt(appMount, () => {
        toast.show("位置情報の案内を隠しました", () => {
          // The toast may outlive a GPS fix; the prompt must stay gone then.
          if (canRestorePrompt(overlayFlags())) prompt?.restore();
          syncRestoreButton();
          prompt?.focus();
        });
        syncRestoreButton();
      })
    : null;
  prompt?.show(() => requestGeolocation?.());
  // Set once the location is known (GPS fix): the prompt is gone for good.
  let locationResolved = false;

  function overlayFlags(): OverlayFlags {
    return {
      hudHidden: hud.isUserHidden(),
      infoHidden: infoCard.isUserHidden(),
      promptHidden: prompt?.isUserHidden() ?? false,
      locationResolved,
    };
  }

  function syncRestoreButton(): void {
    restoreButton.setVisible(restoreButtonVisible(overlayFlags()));
  }

  function restoreOverlays(): void {
    const flags = overlayFlags();
    if (flags.hudHidden) hud.show();
    if (flags.infoHidden) infoCard.show();
    if (canRestorePrompt(flags)) prompt?.restore();
    syncRestoreButton();
    // The restore button just hid itself; hand focus to the first overlay
    // that came back.
    if (flags.hudHidden) hud.focus();
    else if (flags.infoHidden) infoCard.focus();
    else prompt?.focus();
  }
  syncRestoreButton();

  // The 3D stage is built by bootScene() below, spread over several tasks.
  // Until it lands, applyScene() only updates the DOM overlays.
  let stage: Stage | null = null;
  setupWakeLock();

  let currentLocation: GeoLocation =
    overrides.location ?? loadSavedLocation(storage) ?? FALLBACK_LOCATION;
  let currentWeather: WeatherSnapshot | null = null;
  let currentArrangementId: string | null = null;

  // ?obj= or the catalog picks one arrangement; otherwise the weekly seasonal
  // rotation decides, re-checked every applyScene so a wallpaper left running
  // for weeks swaps its flowers when the week rolls over.
  let pickedArrangement: Arrangement | null = overrides.objectId
    ? findArrangement(overrides.objectId)
    : null;

  /** null goes back to the weekly rotation. The URL follows, so a reload or a shared link agrees. */
  function pickArrangement(arrangement: Arrangement | null): void {
    pickedArrangement = arrangement;
    const { pathname, search, hash } = window.location;
    const query = withObjectId(search, arrangement?.id ?? null);
    window.history.replaceState(window.history.state, "", `${pathname}${query}${hash}`);
    applyScene();
    wake();
  }

  function applyScene(): void {
    const date = now();

    const arrangement = pickedArrangement ?? arrangementForDate(date, currentLocation.lat);
    infoCard.render(arrangement.name, arrangement.description, pickedArrangement !== null);

    const sun = sunPosition(date, currentLocation);
    const phase = moonPhase(date);
    if (stage) {
      if (arrangement.id !== currentArrangementId) {
        currentArrangementId = arrangement.id;
        stage.setArrangement(arrangement);
      }
      // Every applyScene, not just on arrangement swap — the day-in-week
      // keeps advancing even while the arrangement itself stays the same.
      stage.setBloomStage(bloomStageForDate(date));
      const moon = {
        position: moonPosition(date, currentLocation),
        illumination: phase.illumination,
      };
      stage.setScene(
        deriveSceneState({ sun, moon, weather: currentWeather, latitude: currentLocation.lat, date }),
      );
    }
    hud.render({
      now: date,
      weather: currentWeather,
      arrangementName: arrangement.name,
      moonPhaseName: sun.apparentAltitude < -6 ? phase.name : null,
    });
  }

  // The loading veil (index.html) paints instantly via CSS; this fades it
  // out once the real scene has actually been composited to the screen —
  // one rAF only guarantees the draw call was issued, the second guarantees
  // the browser painted it, so there's no one-frame flash of empty canvas.
  function hideLoadingVeil(): void {
    const veil = document.getElementById("loading");
    if (!veil) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        veil.classList.add("loading--done");
        window.setTimeout(() => veil.remove(), 700);
      });
    });
  }

  async function refreshWeather(): Promise<void> {
    const location = currentLocation;
    const result = await fetchCurrentWeather(location);
    // The location changed while this was in flight: its own fetch is on the
    // way, and this answer may well arrive after it.
    if (location !== currentLocation) return;
    if (result.ok) {
      currentWeather = result.snapshot;
    } else if (!shouldKeepStale(currentWeather, Date.now(), WEATHER_MAX_STALE_MS)) {
      currentWeather = null;
    }
    applyScene();
    wake();
  }

  // Text overlays first (they are the page's first contentful/largest
  // paint), with the fallback/saved location and no weather yet — the GPS
  // fix and the weather fetch both resolve asynchronously and never block
  // first paint.
  applyScene();

  // Staged 3D boot: each step runs in its own task so no single task holds
  // the main thread for the whole Three.js startup. The loading veil stays
  // up until the first picture has taken shape.
  async function bootScene(target: HTMLCanvasElement): Promise<void> {
    const [{ createStage }] = await Promise.all([stageModule, afterNextPaint(window)]);
    const yieldBetween = (): Promise<void> => yieldToMain(window);
    const created = await createStage(target, { reducedMotion, yieldBetween });
    stage = created;
    applyScene();
    created.resize();
    await yieldBetween();
    // Link every shader the first frame needs up front, off the main thread
    // where KHR_parallel_shader_compile is available; without it this
    // behaves like a synchronous first frame.
    try {
      await created.precompile();
    } catch (error) {
      // Precompile is only a speed-up: if it fails (driver quirk, a new
      // material type the shadow stand-ins don't cover), the first frame
      // still links whatever is missing synchronously.
      console.warn("Shader precompile failed; continuing without it", error);
    }
    window.addEventListener("resize", () => {
      created.resize();
      wake();
    });
    // From here on the loop may draw; before, a weather/GPS update landing
    // mid-boot must not trigger a synchronous shader link ahead of precompile.
    booted = true;
    veilSince = performance.now();
    if (!document.hidden) startPeriodicUpdates();
  }

  function moveTo(loc: GeoLocation): void {
    currentLocation = loc;
    saveLocation(storage, loc);
    currentWeather = null; // the weather of the old location
    applyScene();
    wake();
    void refreshWeather();
  }

  // The permission dialog only ever opens from the prompt's button (a user
  // gesture): auto-requesting on load annoys first-time visitors and trips
  // Chrome's no-gesture violation. Returning users start from the saved fix,
  // and a URL-pinned location wins over everything — no GPS, no prompt.
  requestGeolocation = (): void => {
    prompt?.setState("pending");
    void requestLocation(navigator.geolocation).then((loc) => {
      if (loc) {
        locationResolved = true;
        prompt?.hide();
        syncRestoreButton();
        moveTo(loc);
      } else {
        prompt?.setState("failed");
      }
    });
  };

  // The saved fix would otherwise be final: with it there is no prompt, so a
  // laptop taken to another city kept the sun and weather of the first one.
  // Only where the permission already stands, so nobody is asked anything.
  let locationCheckedAt = -Infinity;
  async function followSavedLocation(): Promise<void> {
    if (overrides.location || loadSavedLocation(storage) === null) return;
    if (performance.now() - locationCheckedAt < LOCATION_RECHECK_MS) return;
    locationCheckedAt = performance.now();
    if (!(await isLocationGranted(navigator.permissions))) return;
    const loc = await requestLocation(navigator.geolocation);
    // About a kilometre: less changes neither the light nor the weather.
    if (
      loc &&
      Math.hypot(loc.lat - currentLocation.lat, loc.lng - currentLocation.lng) > 0.01
    ) {
      moveTo(loc);
    }
  }

  // --- Periodic updates, paused while the tab/window is hidden (battery/CPU) ---
  let rafId: number | null = null;
  let weatherIntervalId: number | null = null;
  let sunIntervalId: number | null = null;
  let hudIntervalId: number | null = null;
  let booted = false;
  /** When the first picture was begun; null once the veil has been lifted. */
  let veilSince: number | null = null;
  let last = performance.now();
  let sunAccumulatorSec = 0;
  let frameAccumulatorSec = 0;

  /** Start drawing again after a change; a no-op while the loop is running. */
  function wake(): void {
    if (!booted || document.hidden || rafId !== null) return;
    last = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function liftVeil(current: Stage): void {
    if (veilSince === null || current.passes < VEIL_MIN_PASSES) return;
    const ready = current.passes >= Math.min(VEIL_PASSES, current.passesNeeded);
    if (!ready && performance.now() - veilSince < VEIL_MAX_MS) return;
    veilSince = null;
    hideLoadingVeil();
  }

  function tick(nowMs: number): void {
    rafId = null;
    if (!stage) return;
    const dt = Math.min(0.1, (nowMs - last) / 1000);
    last = nowMs;

    // Adaptive frame rate: every frame while a picture is being made or
    // faded in, 30fps for rain and snow, 10fps for the slow drift outside —
    // a big battery win for a wallpaper that spends most of its life doing
    // almost nothing. 0 means nothing is left to draw (reduced motion).
    frameAccumulatorSec += dt;
    const rate = stage.frameRate;
    if (rate === 0) return;
    rafId = requestAnimationFrame(tick);
    // Half a frame of slack: at 60fps the timestamps jitter around 1/60s.
    if (frameAccumulatorSec < 1 / rate - 0.008) return;
    const step = frameAccumulatorSec;
    frameAccumulatorSec = 0;

    if (!reducedMotion) {
      sunAccumulatorSec += step;
      if (sunAccumulatorSec >= SUN_UPDATE_INTERVAL_SEC) {
        sunAccumulatorSec = 0;
        applyScene();
      }
    }

    stage.frame(step);
    liftVeil(stage);
  }

  function startPeriodicUpdates(): void {
    weatherIntervalId = window.setInterval(() => void refreshWeather(), WEATHER_POLL_MS);
    hudIntervalId = window.setInterval(() => applyScene(), HUD_REFRESH_MS);
    if (reducedMotion) {
      sunIntervalId = window.setInterval(() => {
        applyScene();
        wake();
      }, SUN_REDUCED_MOTION_REFRESH_MS);
    }
    sunAccumulatorSec = 0;
    wake();
  }

  function stopPeriodicUpdates(): void {
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (weatherIntervalId !== null) window.clearInterval(weatherIntervalId);
    if (sunIntervalId !== null) window.clearInterval(sunIntervalId);
    if (hudIntervalId !== null) window.clearInterval(hudIntervalId);
    rafId = null;
    weatherIntervalId = null;
    sunIntervalId = null;
    hudIntervalId = null;
  }

  document.addEventListener("visibilitychange", () => {
    // Before the boot finishes there is no loop to pause; bootScene()
    // starts it once the first frame is up.
    if (!booted) return;
    if (document.hidden) {
      stopPeriodicUpdates();
    } else {
      applyScene();
      void refreshWeather();
      startPeriodicUpdates();
      void followSavedLocation();
    }
  });

  // The weather request goes out in parallel with the 3D boot; if it lands
  // first, the first 3D frame already shows the real weather.
  void refreshWeather();
  void followSavedLocation();
  bootScene(canvas).catch((error: unknown) => {
    // No WebGL, or the Three.js chunk did not load. The clock, weather and
    // flower card still work; say why there is no picture behind them.
    console.error("3D scene failed to start", error);
    document.querySelector(".loading-glow")?.remove();
    const text = document.querySelector(".loading-text");
    if (text) text.textContent = "3D表示を始められませんでした。再読み込みするか、別のブラウザでお試しください。";
  });
}
