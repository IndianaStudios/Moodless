import React from 'react';
import { useLensLight } from './useLensLight';

interface LensFrameProps {
  className?: string;
  innerClassName?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Lente de borde para piezas hero flotantes (nav, mini-player, tarjeta Peek).
 *
 * Dibuja el anillo especular como fondo real de 1px (padding-box) en lugar de
 * pseudo-elemento con máscara, así sigue cualquier border-radius con geometría
 * exacta y sin artefactos en esquinas. El interior conserva el fondo glass.
 */
export const LensFrame: React.FC<LensFrameProps> = ({
  className = '',
  innerClassName = '',
  style,
  children,
}) => {
  const lightRef = useLensLight<HTMLDivElement>();
  return (
    <div ref={lightRef} className={`lens-frame ${className}`} style={style}>
      <div className={`lens-frame-inner ${innerClassName}`}>{children}</div>
    </div>
  );
};

export default LensFrame;
