import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../services/firebase';

const CONSENT_KEY = 'moodless.voiceConsent.v1';

export interface VoiceConsentState {
  /** Consentimiento vigente para usar el microfono. */
  granted: boolean;
  /** Version del aviso aceptado, para poder re-pedirlo si cambia la politica. */
  version: number;
  grantedAt: number | null;
}

const CURRENT_VERSION = 1;

const readLocal = (): VoiceConsentState => {
  if (typeof localStorage === 'undefined') {
    return { granted: false, version: CURRENT_VERSION, grantedAt: null };
  }
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return { granted: false, version: CURRENT_VERSION, grantedAt: null };
    const parsed = JSON.parse(raw);
    if (parsed?.version !== CURRENT_VERSION) {
      return { granted: false, version: CURRENT_VERSION, grantedAt: null };
    }
    return {
      granted: !!parsed.granted,
      version: CURRENT_VERSION,
      grantedAt: typeof parsed.grantedAt === 'number' ? parsed.grantedAt : null,
    };
  } catch {
    return { granted: false, version: CURRENT_VERSION, grantedAt: null };
  }
};

/**
 * Consentimiento explicito para usar el microfono.
 *
 * Se guarda en DOS sitios a proposito:
 *  - en la cuenta (Firestore), que es la prueba demostrable que exige el
 *    RGPD (art. 7.1) y ademas sincroniza entre dispositivos;
 *  - en localStorage, para que el permiso se aplique al instante y no haya
 *    que esperar a la red en cada arranque.
 */
export function useVoiceConsent() {
  const [state, setState] = useState<VoiceConsentState>(() => readLocal());

  // Sincroniza con la cuenta: manda lo que este firmado en el servidor.
  useEffect(() => {
    let cancelled = false;
    const user = auth.currentUser;
    if (!user) {
      setState(readLocal());
      return;
    }
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        const remote = snap.data()?.preferences?.voiceConsent as
          | { granted?: boolean; version?: number; grantedAt?: number }
          | undefined;
        if (cancelled) return;
        if (remote?.granted && remote.version === CURRENT_VERSION) {
          const next: VoiceConsentState = {
            granted: true,
            version: CURRENT_VERSION,
            grantedAt: typeof remote.grantedAt === 'number' ? remote.grantedAt : Date.now(),
          };
          setState(next);
          try {
            localStorage.setItem(CONSENT_KEY, JSON.stringify(next));
          } catch {
            /* almacenamiento no disponible */
          }
        } else {
          setState(readLocal());
        }
      } catch {
        if (!cancelled) setState(readLocal());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.currentUser?.uid]);

  const grant = useCallback(() => {
    const next: VoiceConsentState = {
      granted: true,
      version: CURRENT_VERSION,
      grantedAt: Date.now(),
    };
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify(next));
    } catch {
      /* almacenamiento no disponible */
    }
    setState(next);

    // Copia en la cuenta: registro demostrable del consentimiento.
    const user = auth.currentUser;
    if (user) {
      void setDoc(
        doc(db, 'users', user.uid),
        { preferences: { voiceConsent: next } },
        { merge: true }
      ).catch(() => {
        /* si falla, el consentimiento local sigue siendo valido */
      });
    }
  }, []);

  const revoke = useCallback(() => {
    try {
      localStorage.removeItem(CONSENT_KEY);
    } catch {
      /* almacenamiento no disponible */
    }
    setState({ granted: false, version: CURRENT_VERSION, grantedAt: null });

    const user = auth.currentUser;
    if (user) {
      void setDoc(
        doc(db, 'users', user.uid),
        { preferences: { voiceConsent: { granted: false, version: CURRENT_VERSION, grantedAt: null } } },
        { merge: true }
      ).catch(() => {
        /* noop */
      });
    }
  }, []);

  return { ...state, grant, revoke };
}

export default useVoiceConsent;
