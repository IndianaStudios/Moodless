import { useEffect, useRef } from 'react';

/**
 * Luz dinámica estilo Liquid Glass con inercia: sigue el puntero/dedo con
 * retardo elástico (lerp por rAF) y, en dispositivos sin hover, responde al
 * giroscopio como luz ambiental. Escribe --lx/--ly/--lo por CSS vars, sin
 * estado React. No hace nada con prefers-reduced-motion.
 */
export function useLensLight<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    let reduced = false;
    try {
      reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    } catch {
      /* matchMedia no disponible: seguir igualmente */
    }
    if (reduced) return;
    if (document.documentElement.dataset.perf === 'low') return;

    let tx = 50;
    let ty = 0;
    let cx = 50;
    let cy = 0;
    let placed = false;
    let raf = 0;
    let running = false;
    const ambient =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none)').matches;

    // El giroscopio hacía que cada inclinación del móvil (incluido el propio
    // gesto de scroll) disparara varios rAF y repintara superficies glass.
    // En táctil solo conservamos la luz que sigue al dedo.
    const canTilt =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const lowPerformance = () =>
      document.documentElement.dataset.perf === 'low';

    const paint = () => {
      el.style.setProperty('--lx', `${cx.toFixed(1)}%`);
      el.style.setProperty('--ly', `${cy.toFixed(1)}%`);
    };

    const tick = () => {
      cx += (tx - cx) * 0.16;
      cy += (ty - cy) * 0.16;
      paint();
      if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) {
        raf = requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const kick = () => {
      if (!running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };

    const setTarget = (clientX: number, clientY: number) => {
      if (lowPerformance()) return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      tx = ((clientX - r.left) / r.width) * 100;
      ty = ((clientY - r.top) / r.height) * 100;
      if (!placed) {
        cx = tx;
        cy = ty;
        placed = true;
        paint();
      } else {
        kick();
      }
      el.style.setProperty('--lo', '1');
    };

    const hide = () => {
      if (!ambient) el.style.setProperty('--lo', '0');
    };

    const onMove = (e: PointerEvent) => setTarget(e.clientX, e.clientY);

    let lastGamma = 0;
    let lastBeta = 0;

    const onTilt = (e: DeviceOrientationEvent) => {
      if (lowPerformance()) return;
      if (document.hidden) return;
      if (e.gamma == null || e.beta == null) return;

      // Deadzone de 1.2 grados para evitar saturar la CPU en reposo
      if (Math.abs(e.gamma - lastGamma) < 1.2 && Math.abs(e.beta - lastBeta) < 1.2) {
        return;
      }
      lastGamma = e.gamma;
      lastBeta = e.beta;

      const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
      // gamma -45..45 → x 8..92 ; beta -30..45 → y 8..92
      tx = ((clamp(e.gamma, -45, 45) + 45) / 90) * 84 + 8;
      ty = ((clamp(e.beta, -30, 45) + 30) / 75) * 84 + 8;
      if (!placed) {
        cx = tx;
        cy = ty;
        placed = true;
        paint();
      } else {
        kick();
      }
      if (ambient) el.style.setProperty('--lo', '1');
    };

    const requestTilt = () => {
      try {
        const DOE = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<string>;
        } | undefined;
        if (DOE && typeof DOE.requestPermission === 'function') {
          DOE.requestPermission().catch(() => {});
        }
      } catch {
        /* sin permiso de giroscopio: solo puntero */
      }
      window.removeEventListener('pointerdown', requestTilt);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerdown', onMove);
    el.addEventListener('pointerleave', hide);
    el.addEventListener('pointercancel', hide);
    if (canTilt) {
      window.addEventListener('deviceorientation', onTilt);
      window.addEventListener('pointerdown', requestTilt);
    }
    return () => {
      cancelAnimationFrame(raf);
      running = false;
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerdown', onMove);
      el.removeEventListener('pointerleave', hide);
      el.removeEventListener('pointercancel', hide);
      if (canTilt) {
        window.removeEventListener('deviceorientation', onTilt);
        window.removeEventListener('pointerdown', requestTilt);
      }
    };
  }, []);

  return ref;
}

export default useLensLight;
