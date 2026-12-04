/**
 * Perfil de rendimiento automático.
 *
 * En equipos de gama media/baja los materiales con `backdrop-filter` y las
 * animaciones continuas pueden saturar la GPU. Este módulo decide una sola vez
 * (por arranque) si conviene aplicar el perfil "low", que sustituye esos
 * efectos por superficies opacas y animaciones mínimas.
 *
 * La detección se aplica también a escritorio, pero sin castigar a un PC solo
 * por tener 4 núcleos: un equipo con 16 GB de RAM y una GPU dedicada debe
 * mantener los materiales completos. Los navegadores no exponen la VRAM, así
 * que se combinan las señales disponibles:
 *  - Memoria RAM aproximada (`deviceMemory`, capada a 8 en Chromium).
 *  - Número de núcleos.
 *  - Renderizado por software (SwiftShader, llvmpipe...), que sí es una señal
 *    clara de que la GPU no está acelerando.
 *  - Una sonda breve de FPS cuando no hay datos suficientes.
 *
 * El perfil no se persiste: se recalcula en cada arranque. Así una detección
 * puntual nunca deja el dispositivo bloqueado en modo bajo.
 */

export type PerformanceProfile = 'low' | 'high';

type HardwareProfile = PerformanceProfile | 'unknown';

export const PERFORMANCE_EVENT = 'moodless:perfchange';

// Clave de versiones anteriores que sí persistían el perfil. Se limpia para
// que los equipos que quedaron marcados como "low" vuelvan a evaluarse.
const LEGACY_STORAGE_KEY = 'moodless.perf.low';

const PROBE_FRAMES = 90;
const PROBE_DELAY_MS = 2400;

let probeStarted = false;

const hasDom = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

export function getPerformanceProfile(): PerformanceProfile {
  if (!hasDom()) return 'high';
  return document.documentElement.dataset.perf === 'low' ? 'low' : 'high';
}

export function applyPerformanceProfile(profile: PerformanceProfile): void {
  if (!hasDom()) return;

  document.documentElement.dataset.perf = profile;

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
 * Si Chrome está usando un rasterizador software (por GPU bloqueada, escritorio
 * remoto o controladores problemáticos), el blur es especialmente caro.
 */
function usesSoftwareRenderer(): boolean {
  if (!hasDom()) return false;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl');
    if (!gl) return false;

    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';

    gl.getExtension('WEBGL_lose_context')?.loseContext();

    return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(
      renderer
    );
  } catch {
    return false;
  }
}

/**
 * Devuelve `unknown` cuando no hay datos suficientes y conviene medir FPS.
 * La memoria manda sobre los núcleos: 8 GB o más se considera suficiente
 * incluso con 4 núcleos, que es habitual en portátiles perfectamente válidos.
 */
function detectHardwareProfile(): HardwareProfile {
  if (!hasDom()) return 'unknown';

  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  const handheld = isHandheld();

  const memoryKnown = typeof memory === 'number' && memory > 0;
  const coresKnown = typeof cores === 'number' && cores > 0;

  if (usesSoftwareRenderer()) return 'low';

  // CPUs realmente limitadas.
  if (coresKnown && cores <= 2) return 'low';

  // 4 GB o menos es el umbral habitual de gama baja en Android y ChromeOS.
  if (memoryKnown && memory <= 4) return 'low';

  // 8 u 16 GB (Chromium capa el valor en 8): suficiente para la interfaz,
  // aunque el equipo tenga 4 núcleos.
  if (memoryKnown && memory >= 8) return 'high';

  // En escritorio, 4 núcleos es una configuración normal y no debe bastar para
  // bajar el perfil. Si no hay memoria disponible, se confía en la GPU.
  if (!handheld && coresKnown && cores >= 4) return 'high';

  // En móviles, 4 núcleos sin más contexto se queda corto.
  if (handheld && coresKnown && cores <= 4) return 'low';

  if (coresKnown && cores >= 8) return 'high';

  return 'unknown';
}

/**
 * Mide ~1,5 s de frames tras el arranque. Solo se usa cuando el hardware no da
 * una respuesta clara, para no bajar el perfil por una carga puntual en un
 * equipo que sí tiene recursos. No usa estado de React ni provoca repintados.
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

  // Limpia el flag persistido por versiones anteriores.
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* almacenamiento no disponible */
  }

  const hardware = detectHardwareProfile();

  if (hardware === 'low') {
    applyPerformanceProfile('low');
    return 'low';
  }

  document.documentElement.dataset.perf = 'high';

  // Solo los equipos sin datos concluyentes se miden en tiempo real.
  if (hardware === 'unknown') probeFrameRate();

  return 'high';
}
