import { auth } from './firebase';

export interface DialogueTurn {
  role: 'user' | 'assistant';
  text: string;
}

export class VoiceTherapyService {
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];
  private audioStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private animFrameId: number | null = null;
  private recordStart = 0;
  private autoStopTimer: ReturnType<typeof setTimeout> | null = null;

  /** Tope de duracion de una grabacion (evita envios gigantes y abuso). */
  static readonly MAX_RECORDING_MS = 120_000;
  /** Tope de tamano antes de codificar en base64 y subir. */
  static readonly MAX_AUDIO_BYTES = 3 * 1024 * 1024;

  /**
   * Inicia la captura del micrófono con análisis de frecuencias en tiempo real.
   */
  public async startRecording(onVolumeChange?: (vol: number) => void): Promise<void> {
    this.audioChunks = [];

    // En contextos no seguros (HTTP) el navegador oculta mediaDevices y el
    // error nativo sería un TypeError poco claro para el usuario.
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('El micrófono necesita una conexión segura (HTTPS) o la app instalada.');
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Este navegador no permite grabar audio.');
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.audioStream = stream;

    // Conectar analyser para visualizador de volumen
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioCtx = new AudioCtx();
        // En iOS el contexto puede arrancar suspendido tras el await de
        // getUserMedia; reanudarlo hace que el visualizador de volumen funcione.
        if (this.audioCtx.state === 'suspended') {
          this.audioCtx.resume().catch(() => {});
        }
        const source = this.audioCtx.createMediaStreamSource(stream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 64;
        source.connect(this.analyser);

        const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
        const updateVol = () => {
          if (!this.analyser) return;
          this.analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;
          const normalized = Math.min(1, avg / 128);
          onVolumeChange?.(normalized);
          this.animFrameId = requestAnimationFrame(updateVol);
        };
        updateVol();
      }
    } catch (e) {
      console.warn('[VoiceTherapyService] AudioContext analysis not supported:', e);
    }

    // Determinar mejor mimeType disponible
    let mimeType = 'audio/webm';
    if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
      mimeType = 'audio/webm;codecs=opus';
    } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
      mimeType = 'audio/mp4';
    }

    this.mediaRecorder = new MediaRecorder(stream, { mimeType });
    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.audioChunks.push(event.data);
      }
    };

    this.mediaRecorder.start(100);
    this.recordStart = Date.now();
    // Tope automatico: corta la grabacion al llegar al limite.
    this.autoStopTimer = setTimeout(() => {
      if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
        this.mediaRecorder.stop();
      }
    }, VoiceTherapyService.MAX_RECORDING_MS);
  }

  /**
   * Detiene la grabación y libera los recursos del micrófono.
   */
  public async stopRecording(): Promise<Blob> {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.autoStopTimer) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }

    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        return reject(new Error('MediaRecorder no inicializado'));
      }

      this.mediaRecorder.onstop = () => {
        const mimeType = this.mediaRecorder?.mimeType || 'audio/webm';
        const audioBlob = new Blob(this.audioChunks, { type: mimeType });
        this.audioChunks = [];

        // Detener pistas de micrófono
        if (this.audioStream) {
          this.audioStream.getTracks().forEach((track) => track.stop());
          this.audioStream = null;
        }

        resolve(audioBlob);
      };

      this.mediaRecorder.stop();
    });
  }

  /**
   * Cancela la grabación activa sin guardar audio.
   */
  public cancelRecording(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.autoStopTimer) {
      clearTimeout(this.autoStopTimer);
      this.autoStopTimer = null;
    }
    if (this.audioStream) {
      this.audioStream.getTracks().forEach((track) => track.stop());
      this.audioStream = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
    this.audioChunks = [];
  }

  /**
   * Transcribe un Blob de audio mediante Groq Whisper Large v3.
   */
  public async transcribeAudio(audioBlob: Blob): Promise<string> {
    // Tope en cliente: por encima de esto la carga base64 no cabe en el body
    // de Vercel (4.5 MB) y el error que veria el usuario seria confuso.
    if (audioBlob.size > VoiceTherapyService.MAX_AUDIO_BYTES) {
      throw new Error(
        'La grabación es demasiado larga. Vuelve a intentarlo con un mensaje más corto.'
      );
    }
    const token = await auth.currentUser?.getIdToken();

    // Convertir Blob a Base64
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        const b64 = res.includes(',') ? res.split(',')[1] : res;
        resolve(b64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(audioBlob);
    });

    const response = await fetch('/api/voice-transcribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType: audioBlob.type || 'audio/webm',
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Error en transcripción (${response.status})`);
    }

    const data = await response.json();
    return data.text || '';
  }

  /**
   * Genera la respuesta del terapeuta usando Groq GPT-OSS 120B con prompt oral.
   * @param concern true si la transcripcion mostraba señales de distress severo:
   *                se anade una comprobacion de seguridad al prompt.
   */
  public async getTherapistResponse(
    userText: string,
    history: DialogueTurn[],
    concern = false
  ): Promise<string> {
    const token = await auth.currentUser?.getIdToken();

    const systemPrompt = `Eres un terapeuta y acompañante emocional profundamente humano, sensible y cercano en Moodless.
Tu respuesta será leída en voz alta por un sintetizador de voz, por lo que tu estilo debe ser 100% oral, espontáneo y lleno de matices emocionales:
1. Habla con calidez, usando pausas naturales (puntos suspensivos '...' o comas para dar respiro).
2. Usa entonación afectuosa y preguntas reflexivas que inviten a desahogarse, como lo haría un buen terapeuta en una consulta íntima.
3. Máximo 2 o 3 frases. Sé conciso pero con mucha presencia y empatía.
4. NUNCA uses viñetas, listas, números, asteriscos ni código. Escribe únicamente el texto tal y como debe ser pronunciado.` +
      (concern
        ? ' IMPORTANTE: la persona muestra un cansancio o un malestar muy profundo. Antes de cualquier otra cosa, ' +
          'pregunta de forma directa y amable si se siente a salvo ahora mismo, y sugiere hablar con alguien de confianza ' +
          'si lo necesita. No minimices lo que siente.'
        : '');

    const formattedHistory = history
      .slice(-6)
      .map((t) => `${t.role === 'user' ? 'Usuario' : 'Terapeuta'}: ${t.text}`)
      .join('\n');

    const prompt = formattedHistory
      ? `${formattedHistory}\nUsuario: ${userText}\nTerapeuta:`
      : `Usuario: ${userText}\nTerapeuta:`;

    const response = await fetch('/api/generate-ai', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        prompt,
        task: 'voice_therapy',
        model: 'openai/gpt-oss-20b',
        systemPrompt,
        maxTokens: 120,
        temperature: 0.7,
      }),
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `Error en terapeuta (${response.status})`);
    }

    const data = await response.json();
    let text = (data.result || '').trim();

    // Limpiar cualquier prefijo que pueda haber puesto el modelo
    text = text.replace(/^Terapeuta:\s*/i, '');
    text = text.replace(/[*_#`]/g, '');
    return text;
  }

  // Cache en memoria para URLs de audio ya sintetizadas (evita cálculos repetidos)
  private audioBlobCache = new Map<string, string>();
  private inFlightCache = new Map<string, Promise<string>>();
  /** Tope de entradas: por encima, se revoca la URL mas antigua para no
   *  acumular blobs en memoria durante una sesion larga. */
  private static readonly MAX_AUDIO_CACHE = 24;

  // Voces españolas (España / Peninsular) servidas 100% en local desde /voices/
  public static readonly SPANISH_SPAIN_VOICES = {
    Alicia: {
      id: 'alicia-es',
      name: 'Alicia',
      description: 'Cálida, pausada y empática (Recomendada)',
      gender: 'Femenina',
      url: '/voices/alicia-es.safetensors',
    },
    Noa: {
      id: 'noa-es',
      name: 'Noa',
      description: 'Joven, clara y luminosa',
      gender: 'Femenina',
      url: '/voices/noa-es.safetensors',
    },
    Celia: {
      id: 'celia-es',
      name: 'Celia',
      description: 'Cercana, serena y equilibrada',
      gender: 'Femenina',
      url: '/voices/celia-es.safetensors',
    },
    Marcos: {
      id: 'marcos-es',
      name: 'Marcos',
      description: 'Atenta, templada y reflexiva',
      gender: 'Masculina',
      url: '/voices/marcos-es.safetensors',
    },
    Guillermo: {
      id: 'guillermo-es',
      name: 'Guillermo',
      description: 'Grave, reposada y compasiva',
      gender: 'Masculina',
      url: '/voices/guillermo-es.safetensors',
    },
  } as const;

  public static readonly DEFAULT_SPANISH_VOICE = 'alicia-es';
  private static readonly PREFERRED_VOICE_STORAGE_KEY = 'moodless_preferred_voice_id';

  /**
   * Obtiene la voz guardada por el usuario o la predeterminada ('alicia-es').
   */
  public getPreferredVoiceId(): string {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = localStorage.getItem(VoiceTherapyService.PREFERRED_VOICE_STORAGE_KEY);
      if (stored && Object.values(VoiceTherapyService.SPANISH_SPAIN_VOICES).some(v => v.id === stored)) {
        return stored;
      }
    }
    return VoiceTherapyService.DEFAULT_SPANISH_VOICE;
  }

  /**
   * Guarda la voz elegida por el usuario como predeterminada.
   */
  public setPreferredVoiceId(voiceId: string): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(VoiceTherapyService.PREFERRED_VOICE_STORAGE_KEY, voiceId);
    }
  }

  // Instancia de Phonon TTS (Gradium) para síntesis local on-device
  private phononInstance: any = null;
  private phononInitPromise: Promise<any> | null = null;

  /**
   * Inicializa la instancia de Phonon TTS con el modelo Phonon 40M Multilingual
   * servido 100% desde archivos locales en /models/phonon-40m/ y /voices/
   * sin dependencias de red externas ni tokens en runtime.
   *
   * `device: 'auto'` usa WebGPU cuando el navegador ofrece un adaptador de
   * hardware y los pesos son q8 en GGUF (es nuestro caso); si no, cae a CPU
   * sin fallar. WebGPU no necesita aislamiento de origen, así que las
   * cabeceras actuales de vercel.json siguen siendo válidas.
   */
  public async getPhonon(): Promise<any> {
    if (this.phononInstance) return this.phononInstance;
    if (!this.phononInitPromise) {
      this.phononInitPromise = (async () => {
        const { PhononTTS } = await import('phonon-tts');

        // Voces de España servidas 100% en local
        const spanishVoicesMap: Record<string, string> = {
          'alicia-es': VoiceTherapyService.SPANISH_SPAIN_VOICES.Alicia.url,
          'noa-es': VoiceTherapyService.SPANISH_SPAIN_VOICES.Noa.url,
          'celia-es': VoiceTherapyService.SPANISH_SPAIN_VOICES.Celia.url,
          'marcos-es': VoiceTherapyService.SPANISH_SPAIN_VOICES.Marcos.url,
          'guillermo-es': VoiceTherapyService.SPANISH_SPAIN_VOICES.Guillermo.url,
        };

        // Modelo Phonon 40M Multilingual servido 100% desde archivos locales
        const phonon40mLocal = {
          weights: { q8: '/models/phonon-40m/model.q8.gguf' },
          tokenizer: '/models/phonon-40m/tokenizer.json',
          config: '/models/phonon-40m/config.json',
          voices: spanishVoicesMap,
          defaultVoice: VoiceTherapyService.DEFAULT_SPANISH_VOICE,
        };

        console.log('[VoiceTherapyService] Cargando Phonon 40M Multilingual 100% local (GPU automática si está disponible, si no CPU) con voces de España...');
        const instance = await PhononTTS.load({
          model: phonon40mLocal,
          lang: 'es',
          quant: 'q8',
          device: 'auto',
          voices: ['alicia-es'],
        });
        this.phononInstance = instance;
        // Útil para comprobar en el móvil si se está usando GPU y con cuántos hilos.
        console.log(
          '[VoiceTherapyService] ✅ Phonon 40M Multilingual cargado 100% local. ' +
          `device=${instance.device} (${instance.deviceReason}), threads=${instance.threads}, ` +
          `idiomas=${(instance.languages || []).join(',')}, voces=${(instance.voices || []).join(',')}`,
        );
        return instance;
      })().catch((err) => {
        this.phononInitPromise = null;
        console.error('[VoiceTherapyService] Error fatal cargando Phonon TTS:', err);
        throw err;
      });
    }
    return this.phononInitPromise;
  }

  private setCachedAudio(key: string, url: string) {
    this.audioBlobCache.set(key, url);
    while (this.audioBlobCache.size > VoiceTherapyService.MAX_AUDIO_CACHE) {
      const oldestKey = this.audioBlobCache.keys().next().value as string | undefined;
      if (oldestKey === undefined) break;
      const oldestUrl = this.audioBlobCache.get(oldestKey);
      this.audioBlobCache.delete(oldestKey);
      if (oldestUrl) {
        try { URL.revokeObjectURL(oldestUrl); } catch { /* noop */ }
      }
    }
  }

  /**
   * Pre-carga el modelo Phonon y genera en segundo plano la locución inicial
   * para que la reproducción sea instantánea (0ms) al iniciar la sesión.
   */
  public prefetchSpeech(
    text: string,
    voiceId?: string,
    opts?: { rate?: string; emotion?: string }
  ): void {
    if (!text || !text.trim()) return;
    this.synthesizeSpeech(text, voiceId, opts).catch(() => {});
  }

  /**
   * Sintetiza la respuesta en voz con Phonon de Gradium (100% local on-device).
   * Emplea cache en memoria y deduplicación en vuelo para latencia cero en frases cacheadas.
   */
  public async synthesizeSpeech(
    text: string,
    voiceId?: string,
    opts?: { rate?: string; emotion?: string },
  ): Promise<string> {
    const cleanText = text.trim();
    if (!cleanText) return '';

    // Si no se especifica voz, usamos la preferencia guardada del usuario (o Alicia por defecto)
    const targetVoice = voiceId || this.getPreferredVoiceId();

    const cacheKey = `${cleanText}|${targetVoice}|${opts?.rate || ''}|${opts?.emotion || ''}`;

    if (this.audioBlobCache.has(cacheKey)) {
      return this.audioBlobCache.get(cacheKey)!;
    }

    if (this.inFlightCache.has(cacheKey)) {
      return this.inFlightCache.get(cacheKey)!;
    }

    const synthPromise = (async () => {
      const tts = await this.getPhonon();
      const availableVoices: string[] = tts.voices || [];
      const chosenVoice = availableVoices.includes(targetVoice)
        ? targetVoice
        : availableVoices.find((v: string) => v.endsWith('-es')) || targetVoice;

      const wavBlob: Blob = await tts.synthWav(cleanText, {
        ...(chosenVoice ? { voice: chosenVoice } : {}),
      });

      const objectUrl = URL.createObjectURL(wavBlob);
      this.setCachedAudio(cacheKey, objectUrl);
      return objectUrl;
    })();

    this.inFlightCache.set(cacheKey, synthPromise);
    try {
      return await synthPromise;
    } finally {
      this.inFlightCache.delete(cacheKey);
    }
  }
}

export const voiceTherapyService = new VoiceTherapyService();