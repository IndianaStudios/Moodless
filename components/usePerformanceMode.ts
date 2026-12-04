import { useEffect, useState } from 'react';
import {
  getPerformanceProfile,
  PERFORMANCE_EVENT,
  type PerformanceProfile,
} from '../services/performanceMode';

/**
 * Suscripción reactiva al perfil de rendimiento. La mayoría de la app se
 * adapta solo con CSS (`html[data-perf="low"]`); este hook se usa únicamente
 * donde hace falta decidir en JS, como las transiciones de ruta.
 */
export function usePerformanceMode(): PerformanceProfile {
  const [profile, setProfile] = useState<PerformanceProfile>(() =>
    getPerformanceProfile()
  );

  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<PerformanceProfile>).detail;
      setProfile(detail === 'low' ? 'low' : 'high');
    };

    window.addEventListener(PERFORMANCE_EVENT, onChange);
    // Sincroniza por si el perfil cambió entre el render y el efecto.
    setProfile(getPerformanceProfile());

    return () => window.removeEventListener(PERFORMANCE_EVENT, onChange);
  }, []);

  return profile;
}

export default usePerformanceMode;
