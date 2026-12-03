import { useEffect, useState } from 'react';

/**
 * Puerta de refracción real: solo Chromium aplica filtros SVG en
 * backdrop-filter de forma fiable. Safari/Firefox usan el fallback
 * (banda cáustica estática).
 */
export function useRefraction(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      const ua = navigator.userAgent || '';
      if (/Chrome|Chromium|Edg/i.test(ua) && !/Firefox|FxiOS/i.test(ua)) {
        setOn(true);
      }
    } catch {
      /* sin UA: fallback estático */
    }
  }, []);
  return on;
}

export default useRefraction;
