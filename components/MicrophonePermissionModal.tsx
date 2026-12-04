import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { MicOff, RefreshCw, X, ShieldAlert } from 'lucide-react';
import { Capacitor } from '@capacitor/core';

interface MicrophonePermissionModalProps {
  open: boolean;
  onRetry: () => void;
  onClose: () => void;
}

type MicPlatform = 'android' | 'ios' | 'desktop';

/**
 * La app no puede reabrir el aviso nativo de permiso cuando el navegador ya
 * lo bloqueó (NotAllowedError). Lo que sí puede hacer es explicar cómo
 * desbloquearlo y ofrecer un reintento, que es lo que muestra este diálogo.
 */
const detectPlatform = (): { platform: MicPlatform; native: boolean } => {
  const native = Capacitor.isNativePlatform();
  const capacitorPlatform = Capacitor.getPlatform();

  if (capacitorPlatform === 'android') return { platform: 'android', native };
  if (capacitorPlatform === 'ios') return { platform: 'ios', native };

  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent;
    if (/android/i.test(ua)) return { platform: 'android', native: false };
    if (/iPhone|iPad|iPod/i.test(ua)) return { platform: 'ios', native: false };
    // iPadOS 13+ se presenta como Macintosh.
    if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
      return { platform: 'ios', native: false };
    }
  }

  return { platform: 'desktop', native: false };
};

const buildHint = (platform: MicPlatform, native: boolean): string => {
  if (native) {
    return 'Si ya está permitido y sigue sin funcionar, comprueba que no haya otra app usando el micrófono y vuelve a abrir Moodless.';
  }
  if (platform === 'ios') {
    return 'Si es la app instalada (sin barra de direcciones), revisa Ajustes de iOS → Privacidad y seguridad → Micrófono y comprueba Safari o Moodless.';
  }
  if (platform === 'android') {
    return 'En la app instalada también puedes revisar Ajustes de Android → Aplicaciones → Moodless → Permisos → Micrófono.';
  }
  return 'Si ya lo has permitido y sigue sin funcionar, revisa los permisos de micrófono en los ajustes de privacidad del sistema.';
};

const buildSteps = (platform: MicPlatform, native: boolean): string[] => {
  if (native && platform === 'android') {
    return [
      'Abre los Ajustes de Android.',
      'Entra en Aplicaciones → Moodless → Permisos.',
      'Activa Micrófono y vuelve a la app.',
    ];
  }

  if (native && platform === 'ios') {
    return [
      'Abre los Ajustes de iOS.',
      'Entra en Moodless → Micrófono.',
      'Activa el permiso y vuelve a la app.',
    ];
  }

  if (platform === 'ios') {
    return [
      'Toca el icono «aA» o el candado junto a la dirección.',
      'Abre Ajustes del sitio web → Micrófono.',
      'Elige Permitir y vuelve a esta pantalla.',
    ];
  }

  if (platform === 'android') {
    return [
      'Si ves la barra de direcciones, toca el candado o ⋮ y abre Configuración del sitio → Micrófono.',
      'Si es la app instalada (sin barra), abre Chrome → ⋮ → Ajustes → Configuración de sitios → Micrófono y permite este sitio.',
      'Vuelve a la app y pulsa Reintentar.',
    ];
  }

  return [
    'Haz clic en el candado o en el icono de ajustes de la barra de direcciones.',
    'Abre Permisos del sitio → Micrófono.',
    'Elige Permitir, recarga la página y vuelve a intentarlo.',
  ];
};

const MicrophonePermissionModal: React.FC<MicrophonePermissionModalProps> = ({
  open,
  onRetry,
  onClose,
}) => {
  const { platform, native } = useMemo(detectPlatform, []);
  const steps = useMemo(() => buildSteps(platform, native), [platform, native]);
  const hint = useMemo(() => buildHint(platform, native), [platform, native]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[280] flex items-end justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-xl sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mic-permission-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
        className="liquid-glass-elevated squircle-xl w-full max-w-md overflow-hidden p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-500/12 text-rose-200">
            <MicOff size={18} strokeWidth={1.9} />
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

        <h2 id="mic-permission-title" className="app-title mt-4 text-[1.35rem] text-white">
          El micrófono está bloqueado
        </h2>
        <p className="app-text-meta mt-2">
          {native
            ? 'La app no tiene permiso para usar el micrófono. Actívalo una vez en los ajustes del sistema y vuelve a intentarlo.'
            : 'El navegador no permite acceder al micrófono. Por seguridad, no deja que la app vuelva a mostrar su aviso automáticamente: tienes que activarlo una vez.'}
        </p>

        <ol className="mt-5 space-y-3">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[10px] font-semibold text-white/70">
                {index + 1}
              </span>
              <p className="text-[12.5px] leading-relaxed text-white/65">{step}</p>
            </li>
          ))}
        </ol>

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-400/15 bg-amber-400/[0.06] px-3.5 py-3">
          <ShieldAlert size={14} strokeWidth={1.9} className="mt-0.5 shrink-0 text-amber-200/80" />
          <p className="text-[11px] leading-relaxed text-white/45">{hint}</p>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="app-button app-button-primary squircle w-full py-3.5 text-sm"
          >
            <RefreshCw size={15} strokeWidth={2.2} />
            Reintentar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="app-button app-button-secondary squircle w-full py-3 text-[13px]"
          >
            Ahora no
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default MicrophonePermissionModal;
