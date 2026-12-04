/**
 * Perfil de rendimiento automático.
 *
 * En equipos de gama media/baja los materiales con `backdrop-filter` y las
 * animaciones continuas pueden saturar la GPU. Este módulo decide una sola vez
 * (por arranque) si conviene aplicar el perfil "low", que sustituye esos
 * efectos por superficies opacas y animaciones mínimas.
 *
 * La detección se aplica también a escritorio, pero con un criterio
 * conservador: `deviceMemory` y `hardwareConcurrency` pueden ser alterados por
 * extensiones de privacidad, modo incógnito o funciones anti-fingerprinting.
 * Por eso un escritorio solo baja de perfil si las señales son realmente
 * débiles o si la sonda de FPS mide un rendimiento bajo. Un equipo con 4 GB
 * "reportados" pero muchos núcleos y GPU por hardware se queda en `high`.
 *
 * Señales:
 *  - Memoria y núcleos, disponibles en Chromium.
 *  - Renderizado por software (SwiftShader, llvmpipe...), útil para logs y
 *    para móviles, pero no decisivo por sí solo en escritorio.
 *  - Una sonda breve de FPS cuando el hardware no da una respuesta clara.
 *
 * El perfil no se persiste: se recalcula en cada arranque. Así una detección
 * puntual nunca deja el dispositivo bloqueado en modo bajo.
 */

export type PerformanceProfile = 'low' | 'high';

type HardwareProfile = PerformanceProfile | 'unknown';

type RendererInfo = {
  software: boolean;
  renderer: string | null;
};

type Signals = {
  memory: number | null;
  cores: number | null;
  handheld: boolean;
  software: boolean;
  renderer: string | null;
};

type Detection = {
  profile: HardwareProfile;
  reason: string;
};

export const PERFORMANCE_EVENT = 'moodless:perfchange';

// Clave de versiones anteriores que sí persistían el perfil. Se limpia para
// que los equipos que quedaron marcados como "low" vuelvan a evaluarse.
const LEGACY_STORAGE_KEY = 'moodless.perf.low';

const PROBE_FRAMES = 120;
const PROBE_DELAY_MS = 3200;
const P75_THRESHOLD_MS = 34;
const SLOW_FRAME_MS = 50;
const SLOW_RATIO_THRESHOLD = 0.4;

let probeStarted = false;

const hasDom = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

export function getPerformanceProfile(): PerformanceProfile {
  if (!hasDom()) return 'high';
  return document.documentElement.dataset.perf === 'low' ? 'low' : 'high';
}

export function applyPerformanceProfile(
  profile: PerformanceProfile,
  reason = 'manual'
): void {
  if (!hasDom()) return;

  document.documentElement.dataset.perf = profile;
  document.documentElement.dataset.perfReason = reason;

  window.dispatchEvent(
    new CustomEvent<PerformanceProfile>(PERFORMANCE_EVENT, { detail: profile })
  );
}

/** Móviles y tablets. Los portátiles táctiles con ratón no entran aquí. */
function isHandheld(): boolean {
  if (!hasDom() || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  } catch {
    return false;
  }
}

/**
 * Si el navegador está usando un rasterizador software (GPU bloqueada,
 * escritorio remoto, controladores problemáticos...), el blur es más caro.
 * En escritorio se usa solo como diagnóstico: una extensión o una sesión
 * concreta puede reportarlo sin que el equipo sea realmente lento.
 */
function getRendererInfo(): RendererInfo {
  if (!hasDom()) return { software: false, renderer: null };

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl');
    if (!gl) return { software: false, renderer: null };

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';

    gl.getExtension('WEBGL_lose_context')?.loseContext();

    return {
      software: /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(
        renderer
      ),
      renderer: renderer || null,
    };
  } catch {
    return { software: false, renderer: null };
  }
}

function readSignals(): Signals {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  const renderer = getRendererInfo();

  return {
    memory: typeof memory === 'number' && memory > 0 ? memory : null,
    cores: typeof cores === 'number' && cores > 0 ? cores : null,
    handheld: isHandheld(),
    software: renderer.software,
    renderer: renderer.renderer,
  };
}

/**
 * Los valores de memoria/núcleos pueden estar "farbleados" por el navegador.
 * En escritorio, 4 GB y 4 núcleos ya se consideran suficientes para la
 * interfaz; por debajo de eso se mide el rendimiento real. En móviles se
 * mantiene el criterio conservador, porque ahí el ahorro de GPU importa más.
 */
function decideProfile(signals: Signals): Detection {
  const { memory, cores, handheld, software } = signals;

  if (handheld) {
    if (software) return { profile: 'low', reason: 'handheld-software-renderer' };
    if (memory !== null && memory <= 4) {
      return { profile: 'low', reason: 'handheld-low-memory' };
    }
    if (cores !== null && cores <= 4) {
      return { profile: 'low', reason: 'handheld-low-cores' };
    }
    if (memory !== null && memory >= 8 && cores !== null && cores >= 8) {
      return { profile: 'high', reason: 'handheld-capable' };
    }
    return { profile: 'unknown', reason: 'handheld-measure' };
  }

  // Escritorio: 4/4 es una configuración normal. No se baja por un único
  // valor bajo, porque una extensión puede reducirlo artificialmente.
  if (memory !== null && cores !== null && memory >= 4 && cores >= 4) {
    return { profile: 'high', reason: 'desktop-capable' };
  }
  if ((memory !== null && memory >= 8) || (cores !== null && cores >= 8)) {
    return { profile: 'high', reason: 'desktop-capable' };
  }

  return { profile: 'unknown', reason: 'desktop-measure' };
}

function logDiagnostics(
  profile: PerformanceProfile,
  reason: string,
  signals: Signals
): void {
  // Útil para soporte: `data-perf-reason` en <html> y este objeto en consola.
  console.info('[Moodless] Perfil de rendimiento', {
    profile,
    reason,
    memory: signals.memory,
    cores: signals.cores,
    handheld: signals.handheld,
    softwareRenderer: signals.software,
    renderer: signals.renderer,
  });
}

/**
 * Mide ~2 s de frames tras el arranque. Solo se usa cuando el hardware no da
 * una respuesta clara. Los umbrales son conservadores para no bajar el perfil
 * por una carga puntual o por una animación de entrada.
 */
function probeFrameRate(): void {
  if (probeStarted) return;
  probeStarted = true;

  const start = () => {
    if (document.hidden) {
      document.addEventListener('visibilitychange', start, { once: true });
      return;
    }

    const samples: number[] = [];
    let last = performance.now();

    const tick = (now: number) => {
      const delta = now - last;
      last = now;

      // Ignora pausas por cambio de pestaña o bloqueos largos puntuales.
      if (delta > 0 && delta < 200) samples.push(delta);

      if (samples.length < PROBE_FRAMES) {
        window.requestAnimationFrame(tick);
        return;
      }

      const sorted = [...samples].sort((a, b) => a - b);
      const p75 = sorted[Math.floor(sorted.length * 0.75)] ?? 16.7;
      const slowRatio =
        samples.filter((delta) => delta > SLOW_FRAME_MS).length / samples.length;

      if (p75 > P75_THRESHOLD_MS || slowRatio > SLOW_RATIO_THRESHOLD) {
        applyPerformanceProfile('low', 'fps-probe');
      } else {
        document.documentElement.dataset.perfReason = 'fps-probe-ok';
      }
    };

    window.requestAnimationFrame(tick);
  };

  const schedule = () => {
    window.setTimeout(start, PROBE_DELAY_MS);
  };

  if (document.readyState === 'complete') {
    schedule();
  } else {
    window.addEventListener('load', schedule, { once: true });
  }
}

/**
 * Debe llamarse una sola vez, antes de montar React. Aplica el perfil inicial
 * de forma síncrona para que el primer render ya use los materiales correctos.
 *
 * `?perf=high` y `?perf=low` son un override de diagnóstico, solo para la
 * carga actual. No hay interruptor visible ni se guarda en el dispositivo.
 */
export function initPerformanceMode(): PerformanceProfile {
  if (!hasDom()) return 'high';

  // Limpia el flag persistido por versiones anteriores.
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* almacenamiento no disponible */
  }

  const signals = readSignals();
  const override = new URLSearchParams(window.location.search).get('perf');

  if (override === 'high' || override === 'low') {
    applyPerformanceProfile(override, 'url-override');
    logDiagnostics(override, 'url-override', signals);
    return override;
  }

  const detection = decideProfile(signals);
  const profile = detection.profile === 'low' ? 'low' : 'high';

  if (detection.profile === 'low') {
    applyPerformanceProfile('low', detection.reason);
  } else {
    document.documentElement.dataset.perf = 'high';
    document.documentElement.dataset.perfReason = detection.reason;
  }

  logDiagnostics(profile, detection.reason, signals);

  // Solo los equipos sin datos concluyentes se miden en tiempo real.
  if (detection.profile === 'unknown') {
    probeFrameRate();
  }

  return profile;
}
