import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Phone, X, HeartHandshake } from 'lucide-react';
import { CRISIS_RESOURCES, CRISIS_URGENT_HINT } from '../services/crisisDetection';

interface CrisisSupportModalProps {
  open: boolean;
  onClose: () => void;
  /** Titulo del aviso: deteccion automatica o peticion del usuario. */
  reason?: 'detected' | 'manual';
}

const CrisisSupportModal: React.FC<CrisisSupportModalProps> = ({ open, onClose, reason = 'manual' }) => {
  if (!open || typeof document === 'undefined') return null;

  // Portal a body: los contenedores de los modales de voz/chat aplican
  // transform, lo que convierte sus hijos fixed en relativos a ese
  // contenedor. Sin portal, esta hoja se abriria desplazada.
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[280] flex items-end justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-xl sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Recursos de ayuda urgente"
    >
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        className="liquid-glass-elevated squircle-xl w-full max-w-md overflow-hidden p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="app-list-icon shrink-0 text-rose-200">
            <HeartHandshake size={18} strokeWidth={1.8} />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="app-icon-button h-9 w-9 shrink-0"
            aria-label="Cerrar"
          >
            <X size={16} strokeWidth={1.9} />
          </button>
        </div>

        <h2 className="app-title mt-4 text-[1.35rem] text-white">
          {reason === 'detected' ? 'Lo que has dicho me preocupa' : 'Ayuda urgente'}
        </h2>
        <p className="app-text-meta mt-2">
          {reason === 'detected'
            ? 'Lo que me has contado suena muy serio. No quiero que te quedes solo con esto, y una IA no es la persona adecuada para ayudarte ahora mismo.'
            : CRISIS_URGENT_HINT}
        </p>

        <ul className="mt-5 space-y-2.5">
          {CRISIS_RESOURCES.map((r) => (
            <li key={r.id}>
              <a
                href={r.href}
                className="app-surface-raised flex items-center gap-3 rounded-2xl p-3.5 transition-colors hover:bg-white/[0.08]"
              >
                <span className="app-list-icon shrink-0 text-rose-200">
                  <Phone size={15} strokeWidth={1.8} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-white">
                    {r.label}
                    <span className="ml-2 font-mono tabular-nums text-rose-200">{r.value}</span>
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-white/50">
                    {r.description}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>

        <p className="mt-5 text-[11px] leading-relaxed text-white/40">
          Moodless es una herramienta de apoyo, no un servicio de salud mental ni una
          atención urgente. Si hay riesgo inmediato, llama al 112.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="app-button app-button-secondary squircle mt-5 w-full py-3 text-sm"
        >
          Volver
        </button>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default CrisisSupportModal;
