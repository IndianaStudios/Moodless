import React from 'react';
import { motion } from 'framer-motion';

interface IOSCollapsingHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  inlineTitle?: string;
  scrollY: number;
  threshold?: number;
  topClass?: string;
  actions?: React.ReactNode;
}

/**
 * Cabecera estilo iOS 27: Large Title que colapsa con blur Liquid Glass
 * progresivo y fundido elástico hacia la barra superior compacta.
 */
export const IOSCollapsingHeader: React.FC<IOSCollapsingHeaderProps> = ({
  eyebrow,
  title,
  subtitle,
  inlineTitle,
  scrollY,
  threshold = 60,
  topClass = '-mt-[max(2.25rem,env(safe-area-inset-top),2.5rem)] pt-[max(2.25rem,env(safe-area-inset-top),2.5rem)]',
  actions,
}) => {
  // Progresión 0 a 1 suave
  const progress = Math.min(1, Math.max(0, (scrollY - 15) / (threshold - 15)));

  return (
    <>
      {/* Barra superior fija/sticky con blur Liquid Glass */}
      <div
        className={`sticky top-0 z-30 -mx-6 px-6 pb-2.5 transition-colors duration-150 ${topClass}`}
        style={{
          background: progress > 0.05
            ? `rgba(12, 12, 14, ${progress * 0.82})`
            : 'transparent',
          backdropFilter: progress > 0.08 ? `blur(${progress * 28}px) saturate(${100 + progress * 95}%)` : 'none',
          WebkitBackdropFilter: progress > 0.08 ? `blur(${progress * 28}px) saturate(${100 + progress * 95}%)` : 'none',
          borderBottom: `1px solid rgba(255, 255, 255, ${progress * 0.08})`,
        }}
      >
        <div className="flex h-11 items-center justify-between">
          <div className="flex-1 min-w-0 pr-3">
            <motion.div
              style={{
                opacity: progress,
                transform: `translateY(${(1 - progress) * 8}px) scale(${0.94 + progress * 0.06})`,
              }}
              className="pointer-events-none"
            >
              <h1 className="text-[15px] font-semibold tracking-[-0.015em] text-white truncate">
                {inlineTitle || title}
              </h1>
            </motion.div>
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
