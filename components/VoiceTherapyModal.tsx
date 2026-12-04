import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import {
  Mic,
  MicOff,
  X,
  Volume2,
  VolumeX,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  PhoneCall,
} from 'lucide-react';
import { voiceTherapyService, DialogueTurn } from '../services/voiceTherapyService';
import { soundEffects } from '../services/soundEffects';
import { triggerHaptic, haptic } from '../constants';
import { ImpactStyle } from '@capacitor/haptics';
import { useRefraction } from './useRefraction';
import { useToast } from './ToastProvider';
import { detectCrisis, CRISIS_SPOKEN_MESSAGE } from '../services/crisisDetection';
import { useVoiceConsent } from './useVoiceConsent';
import VoiceConsentModal from './VoiceConsentModal';
import MicrophonePermissionModal from './MicrophonePermissionModal';
import CrisisSupportModal from './CrisisSupportModal';

interface VoiceTherapyModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
}

type VoiceState = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'synthesizing' | 'speaking';

export const VoiceTherapyModal: React.FC<VoiceTherapyModalProps> = ({
  isOpen,
  onClose,
  userName,
}) => {
  const toast = useToast();
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [volumeLevel, setVolumeLevel] = useState<number>(0);
  const [history, setHistory] = useState<DialogueTurn[]>([
    {
      role: 'assistant',
      text: `Hola${userName ? ` ${userName}` : ''}... Me alegra tenerte aquí. Tómate tu tiempo, respira... y cuéntame, ¿cómo estás hoy?`,
    },
  ]);
  const [showTranscript, setShowTranscript] = useState(false);
  const [autoListen, setAutoListen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [micPermissionOpen, setMicPermissionOpen] = useState(false);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisReason, setCrisisReason] = useState<'detected' | 'manual'>('manual');
  const consent = useVoiceConsent();
  // Refracción real del borde superior solo en Chromium.
  const refractionOn = useRefraction();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const currentSpeakIdRef = useRef<number>(0);
  const hasSpokenGreetingRef = useRef<boolean>(false);
  const startingRecordingRef = useRef<boolean>(false);

  const dragY = useMotionValue(0);
  const backdropOpacity = useTransform(dragY, [0, 240], [1, 0]);

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 100 || info.velocity.y > 450) {
      triggerHaptic(ImpactStyle.Light);
      soundEffects.play('pop');
      onClose();
    } else {
      dragY.set(0);
    }
  };

  // Pre-cargar la locución del saludo cuando el usuario interactúe o abra el modal,
  // evitando bloquear la CPU/RAM en el arranque inicial de la aplicación.
  useEffect(() => {
    if (!isOpen) return;
    const greetingText = `Hola${userName ? ` ${userName}` : ''}... Me alegra tenerte aquí. Tómate tu tiempo, respira... y cuéntame, ¿cómo estás hoy?`;
    voiceTherapyService.prefetchSpeech(greetingText);
  }, [isOpen, userName]);

  // Reproducir saludo inicial al abrir el modal si no está en silencio
  useEffect(() => {
    if (isOpen) {
      if (!hasSpokenGreetingRef.current) {
        hasSpokenGreetingRef.current = true;
        soundEffects.play('pop');
        triggerHaptic();
        const initialGreet = history[0]?.text;
        if (initialGreet) {
          speakText(initialGreet);
        }
      }
    } else {
      hasSpokenGreetingRef.current = false;
      // Invalida cualquier locución en vuelo para que no arranque después.
      currentSpeakIdRef.current += 1;
      stopCurrentAudio();
      voiceTherapyService.cancelRecording();
      setVoiceState('idle');
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
      }
    }

    return () => {
      currentSpeakIdRef.current += 1;
      stopCurrentAudio();
      voiceTherapyService.cancelRecording();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
      }
    };
  }, [isOpen]);

  const stopCurrentAudio = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  };

  /**
   * Descarta la locución actual y cualquier síntesis pendiente.
   *
   * En el móvil el saludo inicial puede tardar varios segundos (el modelo
   * TTS se carga on-device). Si la persona toca el micrófono mientras
   * tanto, debe poder hablar de inmediato en lugar de esperar a que
   * termine una locución que ya no le interesa.
   */
  const cancelSpeech = () => {
    currentSpeakIdRef.current += 1;
    stopCurrentAudio();
    setVolumeLevel(0);
  };

  /**
   * Conecta el elemento de audio al visualizador reactivo del orbe
   */
  const connectAudioAnalyser = (audio: HTMLAudioElement) => {
    try {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaElementSource(audio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyserRef.current = analyser;
      source.connect(analyser);
      analyser.connect(ctx.destination);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateAiVol = () => {
        if (!analyserRef.current || audio.ended) return;
        if (!audio.paused) {
          analyserRef.current.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setVolumeLevel(Math.min(1, avg / 95));
        }
        animFrameRef.current = requestAnimationFrame(updateAiVol);
      };
      animFrameRef.current = requestAnimationFrame(updateAiVol);
    } catch (e) {
      console.warn('[VoiceTherapy] Web Audio API playback analysis fallback:', e);
    }
  };

  /**
   * Sintetiza y reproduce la voz del terapeuta enlazada al visualizador de volumen.
   * La locución se sintetiza como un flujo armónico completo para asegurar
   * máxima estabilidad tonal, calidez y prosodia humana ininterrumpida.
   */
  const speakText = async (text: string) => {
    if (isMuted) return;

    const speakId = ++currentSpeakIdRef.current;
    setVoiceState('synthesizing');

    try {
      const audioUrl = await voiceTherapyService.synthesizeSpeech(text);

      // Si mientras se sintetizaba se canceló o se inició otra locución, descartar
      if (speakId !== currentSpeakIdRef.current) return;

      stopCurrentAudio();
      setVoiceState('speaking');

      const audio = new Audio(audioUrl);
      // El ritmo ya se aplica en el servidor (prosody rate + pausas <break>).
      // Slowing aquí además (playbackRate < 1) deformaba la prosodia y sonaba
      // robótico, así que se reproduce a velocidad nativa.
      audio.playbackRate = 1;
      audio.preload = 'auto';
      audioRef.current = audio;

      connectAudioAnalyser(audio);

      audio.onended = () => {
        if (speakId !== currentSpeakIdRef.current) return;
        setVoiceState('idle');
        setVolumeLevel(0);
        if (autoListen) {
          setTimeout(() => handleStartListening(), 400);
        }
      };

      audio.onerror = () => {
        if (speakId !== currentSpeakIdRef.current) return;
        setVoiceState('idle');
        setVolumeLevel(0);
      };

      await audio.play();
    } catch (err: any) {
      if (speakId !== currentSpeakIdRef.current) return;
      console.warn('[VoiceTherapy] Phonon TTS unavailable, using Web Speech fallback:', err.message);

      // Fallback a Web Speech nativo
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'es-ES';
          utterance.rate = 1;
          utterance.pitch = 0.96;
          setVoiceState('speaking');

          const pulseInterval = setInterval(() => {
            setVolumeLevel(0.25 + Math.random() * 0.35);
          }, 150);

          utterance.onend = () => {
            clearInterval(pulseInterval);
            setVolumeLevel(0);
            setVoiceState('idle');
            if (autoListen) {
              setTimeout(() => handleStartListening(), 400);
            }
          };

          utterance.onerror = () => {
            clearInterval(pulseInterval);
            setVolumeLevel(0);
            setVoiceState('idle');
          };

          window.speechSynthesis.speak(utterance);
          return;
        } catch (synthErr) {
          console.warn('[VoiceTherapy] Browser speech synthesis fallback failed:', synthErr);
        }
      }
      setVoiceState('idle');
    }
  };

  /**
   * Inicia la grabación del micrófono del usuario.
   */
  const handleStartListening = async (consentJustGranted = false) => {
    // Sin consentimiento explicito no se toca el microfono.
    if (!consent.granted && !consentJustGranted) {
      setConsentOpen(true);
      return;
    }
    // Evita abrir dos capturas si se pulsa dos veces mientras el sistema
    // muestra el diálogo de permisos.
    if (startingRecordingRef.current) return;
    startingRecordingRef.current = true;

    // Interrumpe el saludo o cualquier locución pendiente: el usuario
    // quiere hablar ya, no esperar a que termine la síntesis.
    cancelSpeech();
    soundEffects.play('tap');
    haptic('tap');

    try {
      await voiceTherapyService.startRecording((vol) => {
        setVolumeLevel(vol);
      });
      setVoiceState('listening');
    } catch (err: any) {
      console.error('Error starting mic:', err);
      const name = err?.name;
      if (name === 'NotAllowedError') {
        // El navegador ya no volverá a mostrar su aviso por su cuenta:
        // abrimos la guía con los pasos para desbloquearlo.
        setMicPermissionOpen(true);
      } else if (name === 'SecurityError') {
        toast.error('El micrófono necesita una conexión segura (HTTPS).');
      } else if (name === 'NotFoundError') {
        toast.error('No se encontró ningún micrófono en este dispositivo.');
      } else if (name === 'NotReadableError') {
        toast.error('El micrófono está ocupado por otra aplicación.');
      } else {
        toast.error(err?.message || 'No se pudo acceder al micrófono');
      }
      setVoiceState('idle');
    } finally {
      startingRecordingRef.current = false;
    }
  };

  /**
   * Detiene la grabación, transcribe con Whisper y consulta a GPT-OSS 120B.
   */
  const handleStopListening = async () => {
    soundEffects.play('pop');
    haptic('select');
    setVoiceState('transcribing');
    setVolumeLevel(0);

    try {
      const audioBlob = await voiceTherapyService.stopRecording();
      if (audioBlob.size < 500) {
        setVoiceState('idle');
        return;
      }

      // 1. STT con Groq Whisper Large v3
      const transcribedText = await voiceTherapyService.transcribeAudio(audioBlob);

      if (!transcribedText.trim()) {
        toast.info('No alcancé a escucharte bien. ¿Puedes repetirlo?');
        setVoiceState('idle');
        return;
      }

      const updatedHistory: DialogueTurn[] = [
        ...history,
        { role: 'user', text: transcribedText },
      ];
      setHistory(updatedHistory);

      // 1.5 Protocolo de crisis: se evalua LOCALMENTE, antes de enviar nada
      // al modelo. Si hay riesgo alto, la IA no interviene: responde el
      // sistema y se muestran recursos de ayuda real.
      const crisis = detectCrisis(transcribedText);
      if (crisis.severity === 'high') {
        setVoiceState('speaking');
        setCrisisReason('detected');
        setCrisisOpen(true);
        const crisisReply: DialogueTurn = { role: 'assistant', text: CRISIS_SPOKEN_MESSAGE };
        setHistory((prev) => [...prev, crisisReply]);
        speakText(CRISIS_SPOKEN_MESSAGE);
        return;
      }

      // 2. LLM con Groq GPT-OSS 120B
      setVoiceState('thinking');
      const responseText = await voiceTherapyService.getTherapistResponse(
        transcribedText,
        updatedHistory,
        crisis.severity === 'concern'
      );

      const finalHistory: DialogueTurn[] = [
        ...updatedHistory,
        { role: 'assistant', text: responseText },
      ];
      setHistory(finalHistory);

      // 3. TTS con Phonon de Gradium (on-device, es)
      speakText(responseText);
    } catch (err: any) {
      console.error('[VoiceTherapy] Interaction failed:', err);
      toast.error(err.message || 'Error procesando tu voz');
      setVoiceState('idle');
    }
  };

  const toggleListening = () => {
    if (voiceState === 'listening') {
      handleStopListening();
      return;
    }
    // 'synthesizing' también debe poder interrumpirse: en móvil el saludo
    // inicial puede tardar varios segundos y el botón parecía muerto.
    // 'transcribing' y 'thinking' siguen bloqueados (el botón está disabled).
    if (voiceState !== 'transcribing' && voiceState !== 'thinking') {
      handleStartListening();
    }
  };

  if (!isOpen) return null;

  // Escala reactiva del orbe según el volumen de la voz (usuario o IA)
  const orbScale = 1 + volumeLevel * 0.45;

  return (
    <>
      <AnimatePresence>
        <div key="voice-therapy-wrapper" className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Apple Deep Glass Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            style={{ opacity: backdropOpacity }}
            className="absolute inset-0 app-overlay-backdrop"
            onClick={() => {
              soundEffects.play('pop');
              onClose();
            }}
          />

        {/* Modal Shell Inmersivo */}
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.92, y: 20 }}
          transition={{ type: 'spring', stiffness: 380, damping: 28 }}
          style={{ y: dragY, touchAction: 'pan-y' }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.08, bottom: 0.85 }}
          onDragEnd={handleDragEnd}
          className={`voice-therapy-card relative z-10 flex flex-col items-center justify-between w-full max-w-md h-[85vh] max-h-[720px] squircle-xl liquid-glass-elevated p-6 overflow-hidden select-none ${refractionOn ? 'refraction-on' : ''}`}
        >
          <div className="app-sheet-handle pointer-events-none mb-2 shrink-0" aria-hidden="true" />
          <div className="edge-refraction" aria-hidden="true" />
          {/* Header Superior */}
          <div className="w-full flex items-center justify-between z-20">
            {/* Cápsula de Modo */}
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-pill shadow-sm">
              <Sparkles size={13} className="text-violet-300" />
              <span className="text-[10px] font-bold tracking-[0.2em] text-white/90 uppercase">
                Terapeuta de Voz
              </span>
            </div>

            {/* Acciones Rápidas */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setIsMuted(!isMuted);
                  if (!isMuted) stopCurrentAudio();
                }}
                className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white border border-white/10 transition-all"
                title={isMuted ? 'Activar voz' : 'Silenciar'}
                aria-label={isMuted ? 'Activar voz' : 'Silenciar'}
              >
                {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setCrisisReason('manual');
                  setCrisisOpen(true);
                }}
                className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white border border-white/10 transition-all"
                title="Ayuda urgente"
                aria-label="Ayuda urgente"
              >
                <PhoneCall size={16} />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEffects.play('pop');
                  onClose();
                }}
                className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white/70 hover:text-white border border-white/10 transition-all"
                aria-label="Cerrar"
              >
                <X size={16} strokeWidth={2} />
              </button>
            </div>
          </div>

          {/* Centro: Mascota Viva y Reactiva de Moodless */}
          <div className="relative my-auto flex flex-col items-center justify-center">
            {/* Halo de luz ambiental difuminada detrás de la mascota */}
            <motion.div
              animate={{
                scale: voiceState === 'listening' ? [1.1, 1.35, 1.1] : voiceState === 'speaking' ? [1.05, 1.25, 1.05] : [1, 1.1, 1],
                opacity: voiceState === 'speaking' || voiceState === 'listening' ? 0.65 : 0.35,
              }}
              transition={{ repeat: Infinity, duration: voiceState === 'speaking' ? 1.6 : 3.5, ease: 'easeInOut' }}
              className="absolute w-80 h-80 rounded-full blur-[90px] pointer-events-none"
              style={{
                background:
                  voiceState === 'listening'
                    ? 'radial-gradient(circle, rgba(168,85,247,0.7) 0%, rgba(59,130,246,0.5) 100%)'
                    : voiceState === 'thinking' || voiceState === 'transcribing' || voiceState === 'synthesizing'
                    ? 'radial-gradient(circle, rgba(234,179,8,0.7) 0%, rgba(249,115,22,0.5) 100%)'
                    : voiceState === 'speaking'
                    ? 'radial-gradient(circle, rgba(244,114,182,0.75) 0%, rgba(139,92,246,0.6) 100%)'
                    : 'radial-gradient(circle, rgba(45,212,191,0.6) 0%, rgba(99,102,241,0.5) 100%)',
              }}
            />

            {/* Contenedor Fijo de la Mascota (sin movimiento corporal, solo boca animada al hablar) */}
            <div className="relative w-48 h-48 sm:w-52 sm:h-52 flex items-center justify-center select-none">
              {/* Resplandor radial detrás de la mascota */}
              <div
                className="absolute inset-2 rounded-full opacity-40 blur-xl pointer-events-none transition-colors duration-500"
                style={{
                  background:
                    voiceState === 'speaking'
                      ? 'radial-gradient(circle, rgba(250,204,21,0.85) 0%, rgba(244,114,182,0.4) 70%, transparent 100%)'
                      : voiceState === 'listening'
                      ? 'radial-gradient(circle, rgba(168,85,247,0.8) 0%, rgba(59,130,246,0.4) 70%, transparent 100%)'
                      : 'radial-gradient(circle, rgba(45,212,191,0.7) 0%, transparent 70%)',
                }}
              />

              {/* Imagen estática de la Mascota */}
              <img
                src="/mascot_joy_nobg.png"
                alt="Mascota Moodless"
                draggable={false}
                className="relative z-10 w-full h-full object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)] pointer-events-none"
              />

              {/* Boca animada sincronizada con el volumen real de la voz (coordenadas exactas sobre 500x500) */}
              {voiceState === 'speaking' && (() => {
                const open = Math.min(1, Math.max(0, volumeLevel * 1.45));
                const leftX = 230;
                const rightX = 270;
                const midX = 250;
                const cornerY = 235;
                const upperCtrlY = 243 - open * 5;
                const lowerCtrlY = 254 + open * 24;
                const mouthPath =
                  open > 0.08
                    ? `M ${leftX} ${cornerY} Q ${midX} ${upperCtrlY} ${rightX} ${cornerY} Q ${midX} ${lowerCtrlY} ${leftX} ${cornerY} Z`
                    : `M ${leftX} ${cornerY} Q ${midX} 254 ${rightX} ${cornerY}`;

                return (
                  <svg
                    viewBox="0 0 500 500"
                    className="absolute inset-0 z-20 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <defs>
                      <radialGradient id="mascot-face-patch" cx="50%" cy="45%" r="55%">
                        <stop offset="0%" stopColor="#f9dc84" stopOpacity="1" />
                        <stop offset="65%" stopColor="#f7d57c" stopOpacity="0.98" />
                        <stop offset="100%" stopColor="#f6d279" stopOpacity="0" />
                      </radialGradient>
                      <clipPath id="mascot-mouth-clip">
                        <path d={mouthPath} />
                      </clipPath>
                    </defs>

                    {/* Parche suave que oculta la sonrisa estática mientras la boca se mueve */}
                    <ellipse
                      cx="250"
                      cy="242"
                      rx="28"
                      ry="16"
                      fill="url(#mascot-face-patch)"
                    />

                    {/* Interior de la boca abierta + lengua */}
                    {open > 0.08 && (
                      <g clipPath="url(#mascot-mouth-clip)">
                        <path d={mouthPath} fill="#4d2b16" />
                        <ellipse
                          cx="250"
                          cy={248 + open * 9}
                          rx={11 + open * 3}
                          ry={6 + open * 4}
                          fill="#eb7a7a"
                        />
                      </g>
                    )}

                    {/* Contorno de la boca en el mismo tono marrón oscuro de la mascota */}
                    <path
                      d={mouthPath}
                      fill="none"
                      stroke="#71542f"
                      strokeWidth="4.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                );
              })()}

              {/* Burbuja o Badge de Estado contextual sobre la mascota */}
              <div className="absolute bottom-1 right-2 z-20">
                <AnimatePresence mode="wait">
                  {voiceState === 'listening' && (
                    <motion.div
                      key="badge-listening"
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      className="flex items-center justify-center w-8 h-8 rounded-full bg-purple-500/80 backdrop-blur-md shadow-lg border border-white/20"
                    >
                      <Mic size={15} className="text-white animate-pulse" />
                    </motion.div>
                  )}
                  {(voiceState === 'transcribing' || voiceState === 'thinking' || voiceState === 'synthesizing') && (
                    <motion.div
                      key="badge-thinking"
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      className="flex items-center justify-center w-8 h-8 rounded-full bg-amber-500/80 backdrop-blur-md shadow-lg border border-white/20"
                    >
                      <Loader2 size={15} className="animate-spin text-white" />
                    </motion.div>
                  )}
                  {voiceState === 'speaking' && (
                    <motion.div
                      key="badge-speaking"
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      className="flex items-center justify-center w-8 h-8 rounded-full bg-pink-500/80 backdrop-blur-md shadow-lg border border-white/20"
                    >
                      <Volume2 size={15} className="text-white" />
                    </motion.div>
                  )}
                  {voiceState === 'idle' && (
                    <motion.div
                      key="badge-idle"
                      initial={{ scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0, opacity: 0 }}
                      className="flex items-center justify-center w-8 h-8 rounded-full bg-white/10 backdrop-blur-md shadow-md border border-white/15"
                    >
                      <Sparkles size={14} className="text-yellow-300" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Mensaje de Estado */}
            <motion.p
              key={voiceState}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-6 text-sm font-semibold tracking-wide text-white/80 text-center"
            >
              {voiceState === 'idle' && 'Toca el micrófono para hablar con tu Buddy'}
              {voiceState === 'listening' && 'Te escucho atentamente...'}
              {voiceState === 'transcribing' && 'Entendiendo lo que sientes...'}
              {voiceState === 'thinking' && 'Pensando en cómo acompañarte...'}
              {voiceState === 'synthesizing' && 'Preparando respuesta...'}
              {voiceState === 'speaking' && 'Hablando contigo...'}
            </motion.p>
          </div>

          {/* Panel Desplegable de Transcripción / Conversación */}
          <div className="w-full mb-3 z-20">
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setShowTranscript(!showTranscript);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs text-white/50 hover:text-white/80 transition-colors"
            >
              <MessageCircle size={13} />
              <span>{showTranscript ? 'Ocultar transcripción' : 'Ver transcripción'}</span>
              {showTranscript ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>

            <AnimatePresence>
              {showTranscript && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 140, opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="mt-2 w-full rounded-2xl bg-white/[0.06] backdrop-blur-xl border border-white/10 p-3 overflow-y-auto no-scrollbar space-y-2 text-xs"
                >
                  {history.map((turn, i) => (
                    <div
                      key={i}
                      className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] px-3 py-1.5 rounded-xl ${
                          turn.role === 'user'
                            ? 'bg-violet-500/25 text-white border border-violet-500/30'
                            : 'bg-white/[0.08] text-white/90 border border-white/10'
                        }`}
                      >
                        {turn.text}
                      </div>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Barra de Controles Inferior */}
          <div className="w-full flex items-center justify-between gap-4 pt-3 border-t border-white/[0.08] z-20">
            {/* Toggle Conversación Continua */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setAutoListen(!autoListen);
              }}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-all ${
                autoListen
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-white/[0.05] border-white/10 text-white/50 hover:text-white/80'
              }`}
            >
              Modo continuo: {autoListen ? 'ON' : 'OFF'}
            </button>

            {/* Botón Principal del Micrófono */}
            <motion.button
              whileTap={{ scale: 0.92 }}
              whileHover={{ scale: 1.04 }}
              type="button"
              onClick={toggleListening}
              disabled={voiceState === 'transcribing' || voiceState === 'thinking'}
              className={`relative flex items-center justify-center w-16 h-16 rounded-full shadow-2xl transition-all ${
                voiceState === 'listening'
                  ? 'bg-rose-500 text-white shadow-rose-500/40 ring-4 ring-rose-500/30'
                  : 'bg-white text-black shadow-white/20'
              } disabled:opacity-50`}
              aria-label={voiceState === 'listening' ? 'Terminar de hablar' : 'Comenzar a hablar'}
            >
              {voiceState === 'listening' ? (
                <MicOff size={24} strokeWidth={2.2} />
              ) : (
                <Mic size={24} strokeWidth={2.2} />
              )}
            </motion.button>

            {/* Espaciador simétrico */}
            <div className="w-24 text-right">
              <span className="text-[10px] text-white/30 uppercase tracking-widest font-mono">
                Phonon
              </span>
            </div>
          </div>

          {/* Aviso: no es atención profesional. Visible durante toda la sesión. */}
          <p className="w-full shrink-0 pt-2 text-center text-[9.5px] leading-relaxed text-white/30">
            Apoyarte entre iguales, no atención profesional. Si estás en crisis, pulsa{' '}
            <button
              type="button"
              onClick={() => { setCrisisReason('manual'); setCrisisOpen(true); }}
              className="font-semibold text-rose-200/80 underline underline-offset-2"
            >
              ayuda urgente
            </button>
            .
          </p>
        </motion.div>
      </div>
    </AnimatePresence>

    <VoiceConsentModal
      key="voice-consent-modal"
      open={consentOpen}
      onAccept={() => {
        consent.grant();
        setConsentOpen(false);
        // Llamada directa (sin setTimeout) para conservar el gesto de usuario
        // que iOS exige al solicitar permiso de micrófono.
        void handleStartListening(true);
      }}
      onDismiss={() => setConsentOpen(false)}
    />

    <MicrophonePermissionModal
      open={micPermissionOpen}
      onClose={() => setMicPermissionOpen(false)}
      onRetry={() => {
        setMicPermissionOpen(false);
        void handleStartListening();
      }}
    />

    <CrisisSupportModal
      key="crisis-support-modal"
      open={crisisOpen}
      onClose={() => setCrisisOpen(false)}
      reason={crisisReason}
    />
  </>
  );
};

export default VoiceTherapyModal;