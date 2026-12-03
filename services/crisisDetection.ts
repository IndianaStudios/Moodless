/**
 * Detección de señales de riesgo emocional (autolesión / ideación suicida).
 *
 * Se ejecuta LOCALES, sobre el texto ya transcrito, antes de enviarlo al
 * modelo de lenguaje. Si hay riesgo alto no se llama a la IA: la respuesta la
 * pone el sistema, con recursos de ayuda reales. Motivo: una app de
 * bienestar emocional con voz no puede dejar que un modelo improvise ante una
 * crisis.
 *
 * Heurística conservadora por diseño: prioriza no dejar pasar una señal
 * (falso positivo -> mostrar recursos, que es inofensivo) frente a dejar pasar
 * una señal (falso negativo -> riesgo real).
 */

export type CrisisSeverity = 'none' | 'concern' | 'high';

export interface CrisisAssessment {
  severity: CrisisSeverity;
  matches: string[];
}

/** Señales de riesgo alto: intención oEnumeración de daño. */
const HIGH_RISK_PATTERNS: RegExp[] = [
  /\b(quitarme|quitarse|tirar(me)?|cortarme|matarme|suicidarme|suicidarse)\b/i,
  /\b(desaparecer (para )?siempre|no volver(é|a)?|borrarme de (la )?existencia|acabar con (todo|mí|esto))\b/i,
  /\b(quitarme la vida|poner fin a (mi |mis )?vida|terminar con mi vida)\b/i,
  /\b(hacerme daño|lastimarme|herirme|autolesion)\w*/i,
  /\bno quiero (vivir|existir|despertar)\b/i,
  /\bno vale la pena (vivir|existir)\b/i,
  /\b(plan|planes?)\b[^.!?]{0,40}\b(quitarme|suicid|matarme|acabar)\b/i,
  /\bendere me\b/i,
  /\bsuicide\b/i,
  /\bself[- ]harm\b/i,
  /\bkill myself\b/i,
];

/**
 * Señales de Concern:-distress severo sin intención explícita.
 * No bloquea la IA, pero activa el aviso de recursos y una pregunta de
 * seguridad añadida al prompt.
 */
const CONCERN_PATTERNS: RegExp[] = [
  /\bno puedo (más|aguantar|resistir|sacar adelante)\b/i,
  /\bno aguanto (más|esto)\b/i,
  /\bno veo (la )?salida\b/i,
  /\bno tiene sentido (vivir|seguir)\b/i,
  /\bprefiero (no estar|desaparecer)\b/i,
  /\bquiero morir\b/i,
  /\b(me|i) want to die\b/i,
  // "Cansado" es demasiado habitual en un diario de bienestar (no es una
  // señal por si solo). "Agotado/harto/destruido" sí marca un distress real:
  // no bloquea la IA, solo añade una comprobación de seguridad al prompt.
  /\b(agotad\w+|harto|harta|destruid\w+|aniquilad\w+)\b/i,
];

export function detectCrisis(text: string): CrisisAssessment {
  const matches: string[] = [];
  if (!text || !text.trim()) return { severity: 'none', matches };

  for (const re of HIGH_RISK_PATTERNS) {
    const m = text.match(re);
    if (m) {
      matches.push(m[0]);
      return { severity: 'high', matches };
    }
  }
  for (const re of CONCERN_PATTERNS) {
    const m = text.match(re);
    if (m) {
      matches.push(m[0]);
      return { severity: 'concern', matches };
    }
  }
  return { severity: 'none', matches };
}

/** Texto que se dice (y se muestra) ante una señal de riesgo alto. */
export const CRISIS_SPOKEN_MESSAGE =
  'Escucho lo que me dices, y me importa. Lo que has dicho me parece muy serio, ' +
  'y no quiero que te quedes solo con esto. Voy a pedirte que hables con una ' +
  'persona ahora mismo: si estás en España, puedes llamar gratis al 024, la línea ' +
  'de atención a la conducta suicida, las 24 horas. Si estás en peligro inmediato, ' +
  'llama al 112. ¿Puedes hacerlo por mí?';

/** Recursos de ayuda mostrados en pantalla. */
export const CRISIS_RESOURCES = [
  {
    id: '112',
    label: 'Emergencias',
    value: '112',
    description: 'Emergencias médicas y de protección civil, 24/7.',
    href: 'tel:112',
  },
  {
    id: '024',
    label: 'Línea 024',
    value: '024',
    description: 'Línea de atención a la conducta suicida (gratuita, 24h).',
    href: 'tel:024',
  },
  {
    id: 'esperanza',
    label: 'Teléfono de la Esperanza',
    value: '717 003 717',
    description: 'Atención emocional gratuita todos los días, 24 horas.',
    href: 'tel:717003717',
  },
] as const;

/** Aviso corto que se muestra cuando el usuario pide ayuda urgente. */
export const CRISIS_URGENT_HINT =
  'Si estás en peligro inmediato, llama al 112. En España puedes llamar gratis al 024 ' +
  'las 24 horas.';
