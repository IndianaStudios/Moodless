import React from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Mic, ShieldCheck, Database, X, Check } from 'lucide-react';

interface VoiceConsentModalProps {
  open: boolean;
  onAccept: () => void;
  onDismiss?: () => void;
}

const points = [
  {
    icon: Mic,
    title: 'Tu voz se graba solo mientras hablas',
    body: 'El audio se procesa en memoria, en tu dispositivo. No se guarda ninguna copia: ni en tu móvil, ni en nuestros servidores, ni en los proveedores.',
  },
  {
    icon: Database,
    title: 'Quién lo procesa',
    body: 'Groq transcribe tu audio a texto (modelo Whisper) y la voz de la terapeuta se sintetiza 100% en local en tu dispositivo con Phonon de Gradium, sin enviar el audio generado a servidores externos.',
  },
  {
    icon: ShieldCheck,
    title: 'Qué guardamos',
    body: 'Solo el texto de la conversación, si tú lo decides. Puedes revocar este consentimiento en Ajustes y borrar tu cuenta completa cuando quieras.',
  },
];

/**
 * Consentimiento informado del microfono. Sin este "si" no se graba nada:
 * la primera vez que se abre el terapeuta de voz se pide de forma explicita.
 */
const VoiceConsentModal: React.FC<VoiceConsentModalProps> = ({ open, onAccept, onDismiss }) => {
  if (!open || typeof document === 'undefined') return null;

  // Portal a body (los contenedores de los modales aplican transform).
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[260] flex items-end justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-xl sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Consentimiento para usar el microfono"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        className="liquid-glass-elevated squircle-xl w-full max-w-md overflow-hidden p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="app-list-icon shrink-0 text-violet-200">
            <Mic size={18} strokeWidth={1.8} />
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="app-icon-button h-9 w-9 shrink-0"
              aria-label="Cerrar"
            >
              <X size={16} strokeWidth={1.9} />
            </button>
          )}
        </div>

        <h2 className="app-title mt-4 text-[1.35rem] text-white">
          Antes de usar la voz
        </h2>
        <p className="app-text-meta mt-2">
          El terapeuta de voz necesita tu micrófono. Esto es lo que pasa con tu audio:
        </p>

        <ul className="mt-5 space-y-3.5">
          {points.map((p) => (
            <li key={p.title} className="flex gap-3">
              <p.icon size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-violet-200/80" />
              <div>
                <p className="text-[13px] font-semibold text-white">{p.title}</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-white/55">{p.body}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onAccept}
            className="app-button app-button-primary squircle w-full py-3.5 text-sm"
          >
            <Check size={15} strokeWidth={2.2} />
            Acepto y quiero hablar
          </button>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="app-button app-button-secondary squircle w-full py-3 text-[13px]"
            >
              Ahora no
            </button>
          )}
        </div>

        <p className="mt-4 text-center text-[10.5px] leading-relaxed text-white/35">
          Puedes cambiar tu decisión en Ajustes → Terapeuta de voz.
        </p>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default VoiceConsentModal;
