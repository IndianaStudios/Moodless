/**
 * Perfil de rendimiento automático.
 *
 * En móviles de gama media/baja los materiales con `backdrop-filter` y las
 * animaciones continuas pueden saturar la GPU. Este módulo decide una sola vez
 * (por arranque) si conviene aplicar el perfil "low", que sustituye esos
 * efectos por superficies opacas y animaciones mínimas.
 *
 * La detección combina:
 *  - Señales de hardware (memoria y núcleos), disponibles en Chromium.
 *  - Preferencias de accesibilidad (reducir movimiento/transparencia).
 *  - Una sonda breve de FPS como respaldo para iOS y navegadores sin
 *    `deviceMemory`.
 *
 * El perfil "low" detectado por hardware se recuerda entre sesiones. El
 * detectado por la sonda se aplica solo a la sesión actual para no dejar el
 * modo activado por un pico puntual.
 */

export type PerformanceProfile = 'low' | 'high';

export const PERFORMANCE_EVENT = 'moodless:perfchange';

const STORAGE_KEY = 'moodless.perf.low';
const PROBE_FRAMES = 90;
const PROBE_DELAY_MS = 1800;

let probeStarted = false;

const hasDom = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

export function getPerformanceProfile(): PerformanceProfile {
  if (!hasDom()) return 'high';
  return document.documentElement.dataset.perf === 'low' ? 'low' : 'high';
}

export function applyPerformanceProfile(
  profile: PerformanceProfile,
  options: { persist?: boolean } = {}
): void {
  if (!hasDom()) return;

  document.documentElement.dataset.perf = profile;

  if (profile === 'low' && options.persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* almacenamiento no disponible: aplicar solo en esta sesión */
    }
  }

  window.dispatchEvent(
    new CustomEvent<PerformanceProfile>(PERFORMANCE_EVENT, { detail: profile })
  );
}

function hasPersistedLowProfile(): boolean {
  if (!hasDom()) return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function prefersReducedEffects(): boolean {
  if (!hasDom() || typeof window.matchMedia !== 'function') return false;
  try {
    return (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches
    );
  } catch {
    return false;
  }
}

function hardwareLooksLow(): boolean {
  if (!hasDom()) return false;

  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;

  const lowMemory = typeof memory === 'number' && memory > 0 && memory <= 4;
  const lowCores = typeof cores === 'number' && cores > 0 && cores <= 4;

  return lowMemory || lowCores;
}

/**
 * Mide ~1,5 s de frames tras el arranque. No usa estado de React ni provoca
 * repintados: solo acumula deltas y, si el dispositivo va claramente por
 * debajo de 40 fps, baja el perfil para esta sesión.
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
      const slowRatio = samples.filter((delta) => delta > 34).length / samples.length;

      if (p75 > 26 || slowRatio > 0.25) {
        applyPerformanceProfile('low');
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
 */
export function initPerformanceMode(): PerformanceProfile {
  if (!hasDom()) return 'high';

  if (hasPersistedLowProfile()) {
    applyPerformanceProfile('low');
    return 'low';
  }

  if (prefersReducedEffects() || hardwareLooksLow()) {
    // Solo se persiste la señal de hardware; las preferencias del sistema
    // pueden cambiar y no queremos dejar el modo bloqueado para siempre.
    applyPerformanceProfile('low', { persist: hardwareLooksLow() });
    return 'low';
  }

  document.documentElement.dataset.perf = 'high';
  probeFrameRate();
  return 'high';
}
