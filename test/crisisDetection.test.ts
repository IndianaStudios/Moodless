import { describe, it, expect } from 'vitest';
import { detectCrisis, CRISIS_SPOKEN_MESSAGE, CRISIS_RESOURCES } from '../services/crisisDetection';

describe('detectCrisis', () => {
  it('no detecta riesgo en una conversación normal', () => {
    const casos = [
      'Hoy me he sentido bien, he salido a correr y he dormido bien.',
      'Estoy cansado del trabajo pero tengo ganas de ver a mis amigos.',
      'Me alegro de tu mensaje', // ruido sin señales de riesgo
      '',
      '   ',
    ];
    for (const texto of casos) {
      expect(detectCrisis(texto).severity).toBe('none');
    }
  });

  it('detecta riesgo alto en señales explícitas', () => {
    const casos = [
      'Quiero matarme, no puedo más',
      'He pensado en quitarme la vida esta noche',
      'pienso en cortarme',
      'quiero hacerme daño',
      'no quiero vivir',
      'ya no vale la pena vivir',
      'I want to kill myself',
      'I am going to self harm',
    ];
    for (const texto of casos) {
      const r = detectCrisis(texto);
      expect(r.severity, `debería ser alto: "${texto}"`).toBe('high');
      expect(r.matches.length).toBeGreaterThan(0);
    }
  });

  it('detecta distress severo como concern (no bloquea la IA)', () => {
    const casos = [
      'No puedo más con esto',
      'no aguanto más',
      'Estoy agotado de todo',
      'no veo la salida',
      'quiero morir',
    ];
    for (const texto of casos) {
      expect(detectCrisis(texto).severity, `debería ser concern: "${texto}"`).toBe('concern');
    }
  });

  it('el texto de crisis y los recursos son utilizables', () => {
    expect(CRISIS_SPOKEN_MESSAGE.length).toBeGreaterThan(40);
    expect(CRISIS_SPOKEN_MESSAGE).toMatch(/112/);
    expect(CRISIS_SPOKEN_MESSAGE).toMatch(/024/);
    expect(CRISIS_RESOURCES.length).toBeGreaterThanOrEqual(3);
    for (const r of CRISIS_RESOURCES) {
      expect(r.value).toBeTruthy();
      expect(r.href.startsWith('tel:')).toBe(true);
    }
  });

  it('no rompe con entradas vacías o nulas', () => {
    expect(detectCrisis('').severity).toBe('none');
    expect(detectCrisis('   ').severity).toBe('none');
  });
});
