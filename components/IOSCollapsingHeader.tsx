import React, { useEffect, useRef } from 'react';

interface IOSCollapsingHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  inlineTitle?: string;
  /** Contenedor con scroll (el div que tiene overflow-y-auto). */
  scrollRef: React.RefObject<HTMLDivElement | null>;
  threshold?: number;
  topClass?: string;
  actions?: React.ReactNode;
}

/**
 * Cabecera estilo iOS: Large Title que colapsa hacia una barra compacta.
 *
 * El scroll se lee con requestAnimationFrame y se escribe directamente en el
 * DOM mediante `--header-progress` y la clase `is-stuck`. Así el contenedor
 * padre no se re-renderiza en cada frame y el blur de la barra se activa una
 * sola vez (radio fijo), en lugar de recalcularse continuamente.
 */
export const IOSCollapsingHeader: React.FC<IOSCollapsingHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  inlineTitle,
  scrollRef,
  threshold = 60,
  topClass = '-mt-[max(2.25rem,env(safe-area-inset-top),2.5rem)] pt-[max(2.25rem,env(safe-area-inset-top),2.5rem)]',
  actions,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const lastProgressRef = useRef(-1);
  const stuckRef = useRef(false);

  useEffect(() => {
    const scrollEl = scrollRef.current;
    const barEl = barRef.current;
    if (!scrollEl || !barEl) return;

    let raf = 0;

    const paint = () => {
      raf = 0;

      const range = Math.max(1, threshold - 15);
      const progress = Math.min(1, Math.max(0, (scrollEl.scrollTop - 15) / range));
      const nextStuck = progress > 0.08;

      // Evita escribir estilos si el frame no cambia nada visible.
      if (
        Math.abs(progress - lastProgressRef.current) < 0.008 &&
        nextStuck === stuckRef.current
      ) {
        return;
      }

      lastProgressRef.current = progress;
      barEl.style.setProperty('--header-progress', progress.toFixed(3));

      if (nextStuck !== stuckRef.current) {
        stuckRef.current = nextStuck;
        barEl.classList.toggle('is-stuck', nextStuck);
      }
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(paint);
    };

    paint();
    scrollEl.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      scrollEl.removeEventListener('scroll', onScroll);
    };
  }, [scrollRef, threshold]);

  return (
    <>
      {/* Barra superior fija con blur activado solo al superar el umbral. */}
      <div
        ref={barRef}
        className={`ios-collapsing-bar sticky top-0 z-30 -mx-6 px-6 pb-2.5 ${topClass}`}
      >
        <div className="ios-collapsing-bar-bg" aria-hidden="true" />
        <div className="relative z-10 flex h-11 items-center justify-between">
          <div className="flex-1 min-w-0 pr-3">
            <div className="ios-collapsing-inline-title pointer-events-none">
              <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-white truncate">
                {inlineTitle || title}
              </h1>
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      </div>

      {/* Large Title principal de la página */}
      <header className="mb-7 mt-2 flex items-end justify-between">
        <div>
          {eyebrow && <p className="app-eyebrow mb-2">{eyebrow}</p>}
          <h2 className="app-title text-[clamp(1.5rem,4vw,1.875rem)] capitalize text-white">
            {title}
          </h2>
          {subtitle && <p className="mt-1 text-sm text-white/50">{subtitle}</p>}
        </div>
      </header>
    </>
  );
};

export default IOSCollapsingHeader;
