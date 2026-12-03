import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { X, Send, Mic, Sparkles, Loader2, MessageCircle } from 'lucide-react';
import { analyzeEmotionalContext, summarizeChatHistory } from '../services/geminiService';
import { EMOTIONAL_PALETTE } from '../constants';
import { MoodEntry } from '../types';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { db } from '../services/firebase';
import { collection, addDoc, serverTimestamp, query, orderBy, getDocs } from 'firebase/firestore';
import ModalShell from './ModalShell';
import { detectCrisis, CRISIS_SPOKEN_MESSAGE } from '../services/crisisDetection';
import CrisisSupportModal from './CrisisSupportModal';

interface Message {
  role: 'user' | 'ai';
  text: string;
}

// Umbral: si el historial acumulado supera este tamaño (en caracteres), lo resumimos.
const HISTORY_LIMIT_CHARS = 25000;
// Mantener estos últimos N turnos en crudo (no se resumen) para preservar
// la inmediatez de la conversación reciente.
const RECENT_TURNS_TO_KEEP = 8;

interface ContextChatProps {
  userId: string;
  onClose: () => void;
  onOpenVoiceMode?: () => void;
  initialEntry?: MoodEntry | null;
}

/** Mensaje inicial: genérico, o anclado a la entrada del diario consultada. */
const buildInitialMessages = (entry?: MoodEntry | null): Message[] => {
  const generic: Message[] = [
    { role: 'ai', text: 'Hola, ¿qué ha pasado hoy? Cuéntame un poco para entender mejor cómo te sientes.' },
  ];
  if (!entry) return generic;
  try {
    const palette = EMOTIONAL_PALETTE.find((p) => p.category === entry.category);
    const label = palette?.label || 'Emoción';
    const rawDate = entry.date.includes('T') ? entry.date : `${entry.date}T12:00:00`;
    const day = format(new Date(rawDate), "EEEE, d 'de' MMMM", { locale: es });
    const pct = Math.round((entry.intensity || 0.5) * 100);
    let quote = '';
    if (entry.report && typeof entry.report === 'string') {
      const m = entry.report.match(/"explanation"\s*:\s*"([^"]+)"/);
      const text = (m ? m[1] : entry.report).replace(/^\{.*\}|["']/g, '').trim();
      if (text) quote = ` Registraste: "${text.slice(0, 140)}${text.length > 140 ? '…' : ''}"`;
    }
    return [{
      role: 'ai',
      text: `Veo tu registro del ${day}: ${label} · intensidad ${pct}%.${quote} ¿Qué te gustaría explorar de ese día?`,
    }];
  } catch {
    return generic;
  }
};

const ContextChat: React.FC<ContextChatProps> = ({ userId, onClose, onOpenVoiceMode, initialEntry }) => {
  const [messages, setMessages] = useState<Message[]>(() => buildInitialMessages(initialEntry));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [pastMemory, setPastMemory] = useState('');
  // Resumen de los turnos antiguos cuando la conversación crece mucho.
  // Lo regeneramos solo cuando es estrictamente necesario (ver handleSend).
  const [historySummary, setHistorySummary] = useState('');
  const [summarizing, setSummarizing] = useState(false);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const startListening = () => {
    // @ts-ignore
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Tu navegador no soporta el reconocimiento de voz.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-ES';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      setInput(prev => (prev ? prev + ' ' + transcript : transcript));
    };

    recognition.start();
  };

  useEffect(() => {
    const fetchPastMemory = async () => {
      try {
        const q = query(
          collection(db, 'users', userId, 'emotional_context_logs'),
          orderBy('timestamp', 'desc'),
        );
        const snapshot = await getDocs(q);
        const logs = snapshot.docs.map(doc => {
          const data = doc.data();
          return `[${data.date}] ${data.contexto?.join(', ')}: ${data.userInput}`;
        }).reverse();
        setPastMemory(logs.join('\n'));
      } catch (err) {
        console.error('Error fetching past memory:', err);
      }
    };
    fetchPastMemory();
  }, [userId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim() || loading) return;

    const userText = input.trim();
    const newMessages = [...messages, { role: 'user' as const, text: userText }];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      // Protocolo de crisis: se evalua LOCALMENTE, antes de enviar nada al
      // modelo. Si hay riesgo alto, la IA no interviene: responde el sistema.
      const crisis = detectCrisis(userText);
      if (crisis.severity === 'high') {
        setMessages((prev) => [...prev, { role: 'ai', text: CRISIS_SPOKEN_MESSAGE }]);
        setCrisisOpen(true);
        return;
      }

      // Construir historial EXCLUYENDO el mensaje que acabamos de añadir
      // (lo pasamos aparte como "última intervención" para que el modelo
      // entienda claramente qué es lo nuevo vs el contexto previo).
      const previousTurns = newMessages.slice(1, -1);
      const historyStr = previousTurns
        .map(m => `${m.role === 'user' ? 'Usuario' : 'IA'}: ${m.text}`)
        .join('\n');

      // Si el historial acumulado supera el umbral, comprimimos los turnos
      // antiguos en un resumen para no perder coherencia ni calidad.
      let effectiveHistory = historyStr;
      if (historyStr.length > HISTORY_LIMIT_CHARS && previousTurns.length > RECENT_TURNS_TO_KEEP) {
        const cutoff = previousTurns.length - RECENT_TURNS_TO_KEEP;
        const olderTurns = previousTurns.slice(0, cutoff);
        const recentTurns = previousTurns.slice(cutoff);
        const olderStr = olderTurns.map(m => `${m.role === 'user' ? 'Usuario' : 'IA'}: ${m.text}`).join('\n');
        if (olderStr !== historySummary) {
          setSummarizing(true);
          try {
            const summary = await summarizeChatHistory(olderStr);
            setHistorySummary(summary);
          } catch (e) {
            console.warn('[ContextChat] No se pudo resumir el historial, usando crudo:', e);
            setHistorySummary('');
          } finally {
            setSummarizing(false);
          }
        }
        const recentStr = recentTurns.map(m => `${m.role === 'user' ? 'Usuario' : 'IA'}: ${m.text}`).join('\n');
        effectiveHistory = historySummary
          ? `[Resumen de turnos anteriores — no repetir preguntas ya hechas, mantener el foco temático]\n${historySummary}\n\n[Turnos recientes]\n${recentStr}`
          : recentStr;
      }

      const result = await analyzeEmotionalContext(userText, effectiveHistory, pastMemory);

      if (!result.necesita_aclaracion) {
        const today = new Date().toISOString().split('T')[0];
        const newLog = await addDoc(collection(db, 'users', userId, 'emotional_context_logs'), {
          date: today,
          timestamp: serverTimestamp(),
          contexto: result.contexto,
          emocion: result.emocion,
          energia: result.energia,
          intensidad: result.intensidad,
          userInput: userText,
          aiResponse: result.respuesta,
        });
        // Actualizar la memoria local con el nuevo log para que turnos
        // posteriores del mismo chat tengan contexto actualizado.
        setPastMemory(prev => {
          const entry = `[${today}] ${(result.contexto || []).join(', ') || 'N/A'}: ${userText}`;
          return prev ? `${prev}\n${entry}` : entry;
        });
        // (newLog se podría usar para deduplicación futura si se quiere)
        void newLog;
      }

      setMessages(prev => [...prev, { role: 'ai', text: result.respuesta }]);
    } catch (error) {
      console.error('Error in ContextChat:', error);
      setMessages(prev => [...prev, { role: 'ai', text: 'Lo siento, he tenido un pequeño lapsus. ¿Puedes repetirlo?' }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell open onClose={onClose} ariaLabel="Contexto emocional" zClass="z-[110]" variant="plain">
      <div className="app-sheet material-thick flex max-w-lg flex-col h-[88dvh]">

        <div className="p-5 border-b border-white/[0.06] flex items-center justify-between apple-vibrancy">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-500/[0.16] rounded-xl border border-purple-400/15">
              <MessageCircle size={17} className="text-purple-300" strokeWidth={1.8} />
            </div>
            <div>
              <h3 id="context-chat-title" className="text-sm font-semibold text-white tracking-[-0.005em]">Contexto emocional</h3>
              <p className="app-text-meta">Asistente IA</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onOpenVoiceMode && (
              <button
                type="button"
                onClick={onOpenVoiceMode}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-purple-500/15 border border-purple-400/20 text-purple-200 text-xs font-medium hover:bg-purple-500/25 transition-all"
                aria-label="Abrir modo voz"
                title="Modo Voz (Terapeuta)"
              >
                <Sparkles size={13} className="text-purple-300 animate-pulse" />
                <span>Modo Voz</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="app-icon-button h-9 w-9"
              aria-label="Cerrar contexto emocional"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar"
        >
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm font-medium tracking-[-0.005em] ${
                msg.role === 'user'
                  ? 'bg-purple-500/85 text-white rounded-tr-md shadow-[0_6px_18px_rgba(168,85,247,0.25)]'
                  : 'app-surface text-white/85 rounded-tl-md'
              }`}>
                {msg.text}
              </div>
            </div>
          ))}
          {(loading || summarizing) && (
            <div className="flex flex-col gap-2 items-start">
              {summarizing && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="app-surface border-violet-400/20 px-4 py-2.5 rounded-2xl rounded-tl-md flex items-center gap-2.5 max-w-[85%]"
                  role="status"
                  aria-live="polite"
                  aria-label="Resumiendo conversación"
                >
                  <Sparkles size={13} className="text-violet-300 animate-pulse shrink-0" strokeWidth={1.8} />
                  <span className="text-xs app-text-meta">
                    Resumiendo conversación para mantener el contexto…
                  </span>
                </motion.div>
              )}
              {loading && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="app-surface px-4 py-3 rounded-2xl rounded-tl-md flex items-center gap-2.5 max-w-[85%]"
                  role="status"
                  aria-live="polite"
                  aria-label="Analizando contexto"
                >
                  <Loader2 size={14} className="text-purple-300 animate-spin shrink-0" />
                  <span className="text-xs app-text-meta">
                    {summarizing ? 'Pensando tu respuesta…' : 'Analizando contexto…'}
                  </span>
                </motion.div>
              )}
            </div>
          )}
        </div>

        <div className="p-5 bg-[var(--app-bg)]/50 border-t border-white/[0.06] apple-vibrancy">
          <div className="relative flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && handleSend()}
              placeholder="¿Qué te ha afectado más hoy?"
              className="app-input py-3.5 pl-5 pr-24 text-sm"
            />
            <div className="absolute right-1.5 flex items-center gap-1">
              <button
                type="button"
                onClick={startListening}
                className={`app-icon-button h-9 w-9 border-0 bg-transparent ${isListening ? 'text-red-400 animate-pulse' : 'text-white/45 hover:text-purple-300'}`}
                aria-label="Dictar por voz"
              >
                <Mic size={18} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={handleSend}
                disabled={!input.trim() || loading}
                className={`app-icon-button h-9 w-9 rounded-xl ${
                  input.trim() && !loading ? 'bg-purple-500/85 text-white border-purple-500/40' : 'border-transparent bg-transparent text-white/45'
                }`}
                aria-label="Enviar"
              >
                <Send size={17} strokeWidth={2} />
              </button>
            </div>
          </div>
          <div className="mt-4 flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {['¿Qué ha pasado hoy?', '¿Cómo te sientes?', 'Algo que me quieras contar'].map((s, i) => (
              <button
                key={i}
                onClick={() => setInput(s)}
                className="shrink-0 px-3.5 py-1.5 app-surface rounded-full text-[11px] font-medium hover:bg-white/[0.08] hover:text-white/90 transition-all"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>

      <CrisisSupportModal open={crisisOpen} onClose={() => setCrisisOpen(false)} reason="detected" />
    </ModalShell>
  );
};

export default ContextChat;
