import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MoodEntry } from '../types';
import { EMOTIONAL_PALETTE, triggerHaptic } from '../constants';
import { format, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { es } from 'date-fns/locale';
import { PlusCircle, X, Sparkles, Calendar, PencilSparkles, Share2, MoreHorizontal, Mic } from 'lucide-react';
import Reveal from './Reveal';
import PullToRefresh from './PullToRefresh';
import { db } from '../services/firebase';
import { collection, query, orderBy, getDocs, limit, deleteDoc, doc } from 'firebase/firestore';
import { ImpactStyle } from '@capacitor/haptics';
import { haptic } from '../constants';
import { soundEffects } from '../services/soundEffects';
import { useToast } from './ToastProvider';
import PeekPopContextMenu from './PeekPopContextMenu';
import ShareStoryCardModal from './ShareStoryCardModal';
import { voiceTherapyService } from '../services/voiceTherapyService';
import IOSCollapsingHeader from './IOSCollapsingHeader';

interface HistoryViewProps {
  entries: MoodEntry[];
  onEntriesRefresh?: (entries: MoodEntry[]) => void;
  onNavigateToLog: () => void;
  onOpenContextChat: (entry?: MoodEntry) => void;
  onOpenVoiceTherapy?: () => void;
  loggedToday?: boolean;
}

const HistoryView: React.FC<HistoryViewProps> = ({ entries, onEntriesRefresh, onNavigateToLog, onOpenContextChat, onOpenVoiceTherapy, loggedToday = true }) => {
  const { today, monthStart, days } = useMemo(() => {
    const t = new Date();
    const start = startOfMonth(t);
    const end = endOfMonth(t);
    return {
      today: t,
      monthStart: start,
      days: eachDayOfInterval({ start, end })
    };
  }, []);

  const [zoomedMoodBuddy, setZoomedMoodBuddy] = React.useState<string | null>(null);
  const [zoomedColor, setZoomedColor] = React.useState('#fff');
  const [contextMenuEntry, setContextMenuEntry] = React.useState<MoodEntry | null>(null);
  const [shareModalEntry, setShareModalEntry] = React.useState<MoodEntry | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const toast = useToast();

  /**
   * Índice fecha → entrada. Antes se recorrían todas las entradas y se
   * parseaban fechas dentro de cada una de las ~31 celdas del calendario.
   */
  const entryByDate = useMemo(() => {
    const map = new Map<string, MoodEntry>();
    if (!Array.isArray(entries)) return map;
    for (const entry of entries) {
      if (!entry?.date) continue;
      try {
        const parsed = new Date(
          entry.date.includes('T') ? entry.date : `${entry.date}T12:00:00`
        );
        if (!Number.isNaN(parsed.getTime())) {
          const key = format(parsed, 'yyyy-MM-dd');
          // Las entradas llegan de más reciente a más antigua: se conserva la
          // primera del día para mantener el mismo criterio que el `find`
          // anterior cuando había varias entradas en la misma fecha.
          if (!map.has(key)) map.set(key, entry);
        }
      } catch {
        /* fecha inválida: se ignora */
      }
    }
    return map;
  }, [entries]);

  const longPressTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const touchStartPos = React.useRef<{ x: number; y: number } | null>(null);

  const startLongPress = (entry: MoodEntry, clientX: number, clientY: number) => {
    touchStartPos.current = { x: clientX, y: clientY };
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      soundEffects.play('pop');
      triggerHaptic(ImpactStyle.Heavy);
      setContextMenuEntry(entry);
      longPressTimerRef.current = null;
    }, 400);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPos.current = null;
  };

  const checkMoveCancel = (clientX: number, clientY: number) => {
    if (!touchStartPos.current || !longPressTimerRef.current) return;
    const dist = Math.hypot(clientX - touchStartPos.current.x, clientY - touchStartPos.current.y);
    if (dist > 10) {
      cancelLongPress();
    }
  };

  const handleDeleteEntry = async (entryToDelete: MoodEntry) => {
    try {
      const userId = (await import('../services/firebase')).auth.currentUser?.uid;
      if (!userId) return;
      await deleteDoc(doc(db, 'users', userId, 'entries', entryToDelete.id));
      onEntriesRefresh?.(entries.filter((e) => e.id !== entryToDelete.id));
      toast.success('Entrada eliminada de tu diario');
      haptic('success');
    } catch (err) {
      console.error('Error deleting entry:', err);
      toast.error('No se pudo eliminar la entrada');
      haptic('error');
    }
  };

  const handleRefresh = async () => {
    try {
      const userId = (await import('../services/firebase')).auth.currentUser?.uid;
      if (!userId) return;
      const snapshot = await getDocs(query(collection(db, 'users', userId, 'entries'), orderBy('date', 'desc'), limit(100)));
      const fresh = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as MoodEntry));
      onEntriesRefresh?.(fresh);
    } catch (err) {
      console.error('History refresh failed:', err);
    }
  };

  return (
    <PullToRefresh
      onRefresh={handleRefresh}
      containerRef={scrollContainerRef}
      className="flex flex-1 flex-col overflow-y-auto no-scrollbar px-6 pb-40 pt-[max(2.25rem,env(safe-area-inset-top),2.5rem)]"
    >
      <IOSCollapsingHeader
        eyebrow="Diario"
        title={format(today, 'MMMM yyyy', { locale: es })}
        inlineTitle={`Diario · ${format(today, 'MMMM yyyy', { locale: es })}`}
        subtitle="Tu mapa visual de emociones"
        scrollRef={scrollContainerRef}
        actions={
          <>
            {onOpenVoiceTherapy && (
              <motion.button
                whileTap={{ scale: 0.9 }}
                whileHover={{ scale: 1.05 }}
                transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                type="button"
                onMouseEnter={() => {
                  voiceTherapyService.prefetchSpeech('Hola... Me alegra tenerte aquí.');
                }}
                onTouchStart={() => {
                  voiceTherapyService.prefetchSpeech('Hola... Me alegra tenerte aquí.');
                }}
                onClick={() => { triggerHaptic(); onOpenVoiceTherapy(); }}
                className="app-icon-button h-9 w-9 rounded-2xl border-cyan-400/25 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                aria-label="Abrir terapeuta de voz"
                title="Terapeuta de voz"
              >
                <Mic size={17} strokeWidth={1.8} />
              </motion.button>
            )}
            <motion.button
              whileTap={{ scale: 0.9 }}
              whileHover={{ scale: 1.05 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
              type="button"
              onClick={() => { triggerHaptic(); onOpenContextChat(); }}
              className="app-icon-button h-9 w-9 rounded-2xl border-violet-400/20 bg-violet-500/10 text-violet-200 hover:bg-violet-500/15"
              aria-label="Abrir contexto emocional"
              title="Contexto emocional"
            >
              <Sparkles size={17} strokeWidth={1.8} />
            </motion.button>
          </>
        }
      />

      {!loggedToday && (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 350, damping: 28, ease: [0.16, 1, 0.3, 1] }}
          whileTap={{ scale: 0.98 }}
          onClick={() => { triggerHaptic(); onNavigateToLog(); }}
          className="app-surface mb-6 flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-all hover:bg-white/[0.05]"
          aria-label="Registrar tu vibe de hoy"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="app-list-icon shrink-0 text-violet-200">
              <PencilSparkles size={16} strokeWidth={1.8} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Aún no has registrado hoy</p>
              <p className="app-text-meta truncate">Toca para capturar tu vibe.</p>
            </div>
          </div>
          <span className="app-button app-button-primary shrink-0 px-4 py-2 text-sm pointer-events-none">
            Registrar
          </span>
        </motion.button>
      )}

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 350, damping: 28, ease: [0.16, 1, 0.3, 1] }}
        className="mb-8 grid w-full max-w-2xl shrink-0 grid-cols-7 gap-2 sm:mx-auto sm:gap-2.5"
      >
        {['D', 'L', 'M', 'X', 'J', 'V', 'S'].map((d) => (
          <div key={d} className="mb-1 text-center text-[10px] font-semibold uppercase tracking-wider text-white/40">
            {d}
          </div>
        ))}
        {Array.from({ length: monthStart.getDay() }, (_, i) => (
          <div key={`empty-${i}`} />
        ))}
        {days.map((day, idx) => {
          const entry = entryByDate.get(format(day, 'yyyy-MM-dd')) ?? null;
          const paletteEntry = entry ? EMOTIONAL_PALETTE.find(p => p.category === entry.category) : null;
          const moodBuddy = paletteEntry?.moodBuddy || '/mascot_calm_nobg.png';

          return (
            <motion.div
              key={day.toISOString()}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 380, damping: 26, delay: idx * 0.008, ease: [0.16, 1, 0.3, 1] }}
              className="app-surface aspect-square rounded-xl flex items-center justify-center relative overflow-hidden transition-all"
              style={entry ? { backgroundColor: entry.color, opacity: 0.25 + (entry.intensity * 0.5) } : {}}
            >
              {entry && (
                <motion.button
                  whileTap={{ scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                  onClick={() => {
                    triggerHaptic();
                    setZoomedMoodBuddy(moodBuddy);
                    setZoomedColor(entry.color);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    soundEffects.play('pop');
                    triggerHaptic(ImpactStyle.Heavy);
                    setContextMenuEntry(entry);
                  }}
                  onTouchStart={(e) => startLongPress(entry, e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchMove={(e) => checkMoveCancel(e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchEnd={cancelLongPress}
                  onMouseDown={(e) => startLongPress(entry, e.clientX, e.clientY)}
                  onMouseMove={(e) => checkMoveCancel(e.clientX, e.clientY)}
                  onMouseUp={cancelLongPress}
                  className="absolute inset-0 flex items-center justify-center cursor-pointer"
                  title="Mantén pulsado para acciones rápidas"
                >
                  <img src={moodBuddy} alt="MoodBuddy" loading="lazy" decoding="async" className="w-full h-full object-cover opacity-80 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />
                  <span className="absolute bottom-1 right-2 text-[10px] font-semibold text-white drop-shadow-lg pointer-events-none">{format(day, 'd')}</span>
                </motion.button>
              )}
              {!entry && <span className="text-[10px] text-white/45 font-semibold">{format(day, 'd')}</span>}
            </motion.div>
          );
        })}
      </motion.div>

      <div className="space-y-4 app-history-list">
        <h3 className="app-eyebrow">Recientes</h3>

        {entries.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 350, damping: 28, ease: [0.16, 1, 0.3, 1] }}
            className="app-surface flex flex-col items-center justify-center py-12 text-center"
          >
            <div className="app-surface mb-5 flex h-16 w-16 items-center justify-center rounded-full">
              <Calendar size={24} className="text-white/55" strokeWidth={1.7} />
            </div>
            <h3 className="app-title mb-2 text-xl text-white">Tu diario está vacío</h3>
            <p className="mb-6 app-text-meta">Registra tu primera emoción para empezar a ver tu mapa.</p>
            <motion.button
              whileTap={{ scale: 0.95 }}
              whileHover={{ scale: 1.02 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
              type="button"
              onClick={() => { triggerHaptic(); onNavigateToLog(); }}
              className="app-button app-button-primary px-6 py-3 text-sm"
            >
              <PlusCircle size={17} strokeWidth={1.8} />
              Registrar mi primera emoción
            </motion.button>
          </motion.div>
        ) : (
          [...entries]
            .reverse()
            .slice(0, 10)
            .map((entry, idx) => {
              const paletteEntry = EMOTIONAL_PALETTE.find((p) => p.category === entry.category);
              const moodLabel = paletteEntry?.label || 'Estado';
              const moodBuddy = paletteEntry?.moodBuddy || '/mascot_calm_nobg.png';

              return (
                <motion.div
                  key={entry.id}
                  initial={{ opacity: 0, y: 18, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 350, damping: 28, delay: idx * 0.04, ease: [0.16, 1, 0.3, 1] }}
                  className="app-surface-raised group relative overflow-hidden rounded-[1.75rem] transition-transform active:scale-[0.99] select-none"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    soundEffects.play('pop');
                    triggerHaptic(ImpactStyle.Heavy);
                    setContextMenuEntry(entry);
                  }}
                  onTouchStart={(e) => startLongPress(entry, e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchMove={(e) => checkMoveCancel(e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchEnd={cancelLongPress}
                  onMouseDown={(e) => startLongPress(entry, e.clientX, e.clientY)}
                  onMouseMove={(e) => checkMoveCancel(e.clientX, e.clientY)}
                  onMouseUp={cancelLongPress}
                >
                  <div className="flex items-center justify-between gap-4 p-5">
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                      type="button"
                      className="relative flex h-16 w-16 cursor-zoom-in items-center justify-center overflow-hidden rounded-[1.4rem] shadow-inner shrink-0"
                      style={{ backgroundColor: `${entry.color}22` }}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerHaptic();
                        setZoomedMoodBuddy(moodBuddy);
                        setZoomedColor(entry.color);
                      }}
                      title="Ampliar MoodBuddy"
                    >
                      <div className="absolute inset-0 opacity-25 blur-xl" style={{ backgroundColor: entry.color }} />
                      <img src={moodBuddy} alt="" loading="lazy" decoding="async" className="relative h-full w-full object-cover opacity-90" />
                    </motion.button>
                    <div
                      className="flex-1 min-w-0 cursor-pointer"
                      onClick={() => {
                        soundEffects.play('pop');
                        triggerHaptic(ImpactStyle.Heavy);
                        setContextMenuEntry(entry);
                      }}
                    >
                      <div className="text-sm font-semibold capitalize tracking-[-0.015em] text-white">
                        {format(new Date(entry.date + 'T12:00:00'), "EEEE, d 'de' MMMM", { locale: es })}
                      </div>
                      <div className="mt-0.5 text-xs font-medium text-white/45">{moodLabel}</div>
                    </div>
                    {/* Botón táctil para compartir tarjeta visual directamente */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEffects.play('pop');
                        triggerHaptic();
                        setShareModalEntry(entry);
                      }}
                      className="p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 active:scale-95 text-white/60 hover:text-white transition-all border border-white/[0.06] shrink-0"
                      aria-label="Compartir historia de Instagram"
                      title="Compartir tarjeta"
                    >
                      <Share2 size={16} strokeWidth={1.8} />
                    </button>
                  </div>
                </motion.div>
              );
            })
        )}
      </div>

      <AnimatePresence>
        {zoomedMoodBuddy && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="app-overlay z-50"
            role="dialog"
            aria-modal="true"
            aria-label="Vista ampliada de MoodBuddy"
            onClick={() => setZoomedMoodBuddy(null)}
          >
            <button
              type="button"
              className="app-overlay-backdrop"
              onClick={() => setZoomedMoodBuddy(null)}
              aria-label="Cerrar vista ampliada"
            />
            <div className="app-sheet max-w-sm p-6">
              <div className="app-sheet-handle" />
              <button
                type="button"
                className="app-icon-button absolute right-4 top-4"
                onClick={() => setZoomedMoodBuddy(null)}
                aria-label="Cerrar vista ampliada"
              >
                <X size={20} />
              </button>
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 10 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28, ease: [0.16, 1, 0.3, 1] }}
                className="relative aspect-square w-full pt-8"
              >
                <div
                  className="absolute inset-0 rounded-full blur-[100px] opacity-20"
                  style={{ backgroundColor: zoomedColor }}
                />
                <img
                  src={zoomedMoodBuddy}
                  alt="MoodBuddy"
                  className="relative z-10 h-full w-full rounded-3xl object-contain"
                />
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <PeekPopContextMenu
        isOpen={!!contextMenuEntry}
        entry={contextMenuEntry}
        onClose={() => setContextMenuEntry(null)}
        onShare={(entry) => setShareModalEntry(entry)}
        onOpenContextChat={(entry) => onOpenContextChat(entry)}
        onZoom={(entry) => {
          const pal = EMOTIONAL_PALETTE.find((p) => p.category === entry.category);
          setZoomedMoodBuddy(pal?.moodBuddy || '/mascot_calm_nobg.png');
          setZoomedColor(entry.color);
        }}
        onDelete={handleDeleteEntry}
      />

      <ShareStoryCardModal
        isOpen={!!shareModalEntry}
        entry={shareModalEntry}
        onClose={() => setShareModalEntry(null)}
      />
    </PullToRefresh>
  );
};

export default HistoryView;
