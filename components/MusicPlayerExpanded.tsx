import React, { useState, useRef } from 'react';
import { motion, AnimatePresence, useMotionValue, useTransform, type PanInfo } from 'framer-motion';
import { Play, Pause, FastForward, Rewind, ChevronDown, ListMusic, Repeat, Shuffle, Volume2, VolumeX, X, Star, MoreHorizontal, Share2, ExternalLink } from 'lucide-react';
import { YouTubeTrack, cleanTrackTitle, cleanChannelTitle } from '../services/youtubeMusicService';
import { useToast } from './ToastProvider';
import { triggerHaptic } from '../constants';
import { ImpactStyle } from '@capacitor/haptics';

interface MusicPlayerExpandedProps {
  queue: YouTubeTrack[];
  currentIndex: number;
  isPlaying: boolean;
  onStateChange: (isPlaying: boolean) => void;
  onTrackChange: (index: number) => void;
  onClose: () => void;
  moodColor: string;
  currentTime?: number;
  duration?: number;
  onSeek?: (time: number) => void;
  volume?: number;
  onVolumeChange?: (volume: number) => void;
  /** Cierre total del reproductor (difiere de onClose, que minimiza). */
  onDismiss?: () => void;
  /** Modo de salida para la animación iOS (lo fija el padre antes de cerrar). */
  exitMode?: 'minimize' | 'dismiss';
  /** Punto de absorción medido (hacia mini o nav). Nulo = animación genérica. */
  absorbTarget?: { x: number; y: number; scale: number } | null;
}

const formatTime = (seconds: number) => {
  if (isNaN(seconds) || seconds === null || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

const MusicPlayerExpanded: React.FC<MusicPlayerExpandedProps> = ({
  queue,
  currentIndex,
  isPlaying,
  onStateChange,
  onTrackChange,
  onClose,
  moodColor,
  currentTime = 0,
  duration = 0,
  onSeek,
  volume = 80,
  onVolumeChange,
  onDismiss,
  exitMode = 'minimize',
  absorbTarget = null,
}) => {
  const [showQueue, setShowQueue] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatOn, setRepeatOn] = useState(false);
  const scrubbingRef = useRef(false);
  const toast = useToast();
  const y = useMotionValue(0);
  const opacity = useTransform(y, [0, 200], [1, 0.4]);

  const currentTrack = queue[currentIndex];

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 100 || info.velocity.y > 450) {
      triggerHaptic(ImpactStyle.Light);
      onClose();
    } else {
      y.set(0);
    }
  };

  const handleNext = () => {
    if (currentIndex < queue.length - 1) {
      onTrackChange(currentIndex + 1);
    } else {
      onStateChange(false);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) onTrackChange(currentIndex - 1);
  };

  const setFromClick = (e: React.MouseEvent<HTMLDivElement>, max: number, apply: (v: number) => void) => {
    if (max <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    apply(ratio * max);
  };

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onSeek) return;
    setFromClick(e, duration, onSeek);
  };

  const handleVolumeClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onVolumeChange) return;
    setFromClick(e, 100, onVolumeChange);
  };

  const onSliderKey = (e: React.KeyboardEvent, max: number, value: number, apply?: (v: number) => void) => {
    if (!apply || max <= 0) return;
    const step = max > 100 ? 5 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      apply(Math.min(max, value + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      apply(Math.max(0, value - step));
    }
  };

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const remaining = duration > 0 ? Math.max(0, duration - currentTime) : 0;

  // Favoritos persistentes (estrella estilo Apple Music).
  const FAV_KEY = 'moodless.fav-tracks';
  const [favs, setFavs] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : [];
    } catch {
      return [];
    }
  });

  if (!currentTrack) return null;

  const trackUrl = `https://www.youtube.com/watch?v=${currentTrack.id}`;
  const isFav = favs.includes(currentTrack.id);
  const toggleFav = () => {
    setFavs((prev) => {
      const next = prev.includes(currentTrack.id)
        ? prev.filter((id) => id !== currentTrack.id)
        : [...prev, currentTrack.id];
      try {
        localStorage.setItem(FAV_KEY, JSON.stringify(next));
      } catch {
        /* almacenamiento no disponible */
      }
      return next;
    });
  };

  const handleShareTrack = async () => {
    setShowMenu(false);
    try {
      if (navigator.share) {
        await navigator.share({ title: cleanTrackTitle(currentTrack.title), text: cleanChannelTitle(currentTrack.channelTitle), url: trackUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(trackUrl);
        toast.success('Enlace copiado');
      }
    } catch {
      /* compartir cancelado */
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={absorbTarget
        ? { opacity: [1, 1, 0], scale: [1, absorbTarget.scale], x: [0, absorbTarget.x], y: [0, absorbTarget.y], borderRadius: [0, 28], transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1], times: [0, 0.7, 1] } }
        : exitMode === 'dismiss'
          ? { opacity: 0, scale: 0.82, y: 260, transition: { duration: 0.34, ease: [0.16, 1, 0.3, 1] } }
          : { opacity: 0, scale: 0.9, y: 140, borderRadius: 28, transition: { type: 'spring', stiffness: 380, damping: 30 } }
      }
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[200] bg-black"
      data-player-expanded
      role="dialog"
      aria-modal="true"
      aria-label="Reproductor en pantalla completa"
    >
      {/* Fondo: carátula difuminada estilo Apple Music + velo oscuro + tinte emocional */}
      <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
        <img
          src={currentTrack.thumbnail}
          alt=""
          className="absolute inset-0 h-full w-full scale-125 object-cover blur-[70px] saturate-[1.8]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/70 to-black/90" />
        <div
          className="absolute inset-0 opacity-25"
          style={{ background: `radial-gradient(120% 60% at 50% 0%, ${moodColor}55 0%, transparent 70%)` }}
        />
      </div>

      <motion.div
        className="absolute inset-0 flex flex-col"
        style={{ y, opacity }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.08, bottom: 0.85 }}
        onDragEnd={handleDragEnd}
      >
        {/* Cabecera mínima: cerrar + cola */}
        <header className="flex items-center justify-between p-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white/70 transition-colors hover:text-white"
            aria-label="Minimizar reproductor"
          >
            <ChevronDown size={26} strokeWidth={2} />
          </button>
          <div className="h-10 w-10" aria-hidden="true" />
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-7 pb-8">
          {/* Carátula */}
          <motion.div
            initial={{ scale: 0.94, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1], delay: 0.05 }}
            className="relative aspect-square w-full overflow-hidden rounded-2xl shadow-[0_30px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
          >
            <img
              src={currentTrack.thumbnail}
              alt={currentTrack.title}
              className="h-full w-full object-cover"
            />
          </motion.div>

          {/* Título / artista + estrella y ··· como en Apple Music */}
          <div className="mb-1 mt-6 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[21px] font-semibold tracking-[-0.02em] text-white">
                {cleanTrackTitle(currentTrack.title)}
              </h2>
              <p className="mt-0.5 truncate text-[17px] text-white/55">
                {cleanChannelTitle(currentTrack.channelTitle)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={toggleFav}
                aria-pressed={isFav}
                aria-label={isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-all hover:scale-105 active:scale-95 ${isFav ? 'text-white' : 'text-white/45 hover:text-white/80'}`}
              >
                <Star size={20} strokeWidth={1.8} fill={isFav ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                onClick={() => setShowMenu(s => !s)}
                aria-label="Más acciones"
                aria-expanded={showMenu}
                className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${showMenu ? 'text-white' : 'text-white/45 hover:text-white/80'}`}
              >
                <MoreHorizontal size={20} strokeWidth={1.8} />
              </button>
            </div>
          </div>

          {/* Progreso estilo Apple: barra fina + transcurrido / -restante */}
          <div className="mt-2">
            <div
              className="group flex h-6 cursor-pointer touch-none items-center"
              onClick={handleSeekClick}
              onPointerDown={(e) => {
                (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                scrubbingRef.current = true;
                handleSeekClick(e);
              }}
              onPointerMove={(e) => { if (scrubbingRef.current) handleSeekClick(e); }}
              onPointerUp={() => { scrubbingRef.current = false; }}
              onPointerCancel={() => { scrubbingRef.current = false; }}
              role="slider"
              tabIndex={0}
              aria-label="Progreso"
              aria-valuenow={Math.round(progressPercent)}
              aria-valuemin={0}
              aria-valuemax={100}
              onKeyDown={(e) => onSliderKey(e, duration, currentTime, onSeek)}
            >
              <div className="relative h-[5px] w-full overflow-hidden rounded-full bg-white/[0.18]">
                <div
                  className="h-full rounded-full bg-white transition-[width] duration-100"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
            <div className="mt-0.5 flex justify-between text-[11px] font-medium tabular-nums text-white/45">
              <span>{formatTime(currentTime)}</span>
              <span>-{formatTime(remaining)}</span>
            </div>
          </div>

          {/* Controles: glifos directos, sin pastilla */}
          <div className="mt-3 flex items-center justify-between px-2">
            <button
              type="button"
              onClick={handlePrev}
              disabled={currentIndex === 0}
              className="text-white transition-all hover:scale-105 active:scale-95 disabled:opacity-25"
              aria-label="Anterior"
            >
              <Rewind size={38} strokeWidth={1.6} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={() => onStateChange(!isPlaying)}
              className="text-white transition-all hover:scale-105 active:scale-95"
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            >
              {isPlaying ? (
                <Pause size={46} strokeWidth={1.6} fill="currentColor" />
              ) : (
                <Play size={46} strokeWidth={1.6} fill="currentColor" className="ml-1" />
              )}
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={currentIndex === queue.length - 1}
              className="text-white transition-all hover:scale-105 active:scale-95 disabled:opacity-25"
              aria-label="Siguiente"
            >
              <FastForward size={38} strokeWidth={1.6} fill="currentColor" />
            </button>
          </div>

          {/* Volumen */}
          <div className="mt-4 flex items-center gap-2.5">
            <VolumeX size={14} className="shrink-0 text-white/45" strokeWidth={1.8} />
            <div
              className="flex h-6 flex-1 cursor-pointer items-center"
              onClick={handleVolumeClick}
              role="slider"
              tabIndex={0}
              aria-label="Volumen"
              aria-valuenow={Math.round(volume)}
              aria-valuemin={0}
              aria-valuemax={100}
              onKeyDown={(e) => onSliderKey(e, 100, volume, onVolumeChange)}
            >
              <div className="relative h-[5px] w-full overflow-hidden rounded-full bg-white/[0.18]">
                <div
                  className="h-full rounded-full bg-white/80"
                  style={{ width: `${Math.min(100, Math.max(0, volume))}%` }}
                />
              </div>
            </div>
            <Volume2 size={14} className="shrink-0 text-white/45" strokeWidth={1.8} />
          </div>

          {/* Aleatorio / cola / repetir */}
          <div className="mt-4 flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setShuffleOn(s => !s)}
              aria-pressed={shuffleOn}
              aria-label="Aleatorio"
              className={`transition-colors ${shuffleOn ? 'text-white' : 'text-white/40 hover:text-white/70'}`}
            >
              <Shuffle size={20} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setShowQueue(s => !s)}
              aria-label="A continuación"
              aria-expanded={showQueue}
              className={`transition-colors ${showQueue ? 'text-white' : 'text-white/40 hover:text-white/70'}`}
            >
              <ListMusic size={20} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => setRepeatOn(r => !r)}
              aria-pressed={repeatOn}
              aria-label="Repetir"
              className={`transition-colors ${repeatOn ? 'text-white' : 'text-white/40 hover:text-white/70'}`}
            >
              <Repeat size={20} strokeWidth={1.8} />
            </button>
          </div>
        </main>

        {/* Menú ··· : ver en YouTube, compartir, favorito */}
        <AnimatePresence>
          {showMenu && (
            <>
              <motion.button
                type="button"
                aria-label="Cerrar menú"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setShowMenu(false)}
                className="absolute inset-0 z-10 bg-black/40"
              />
              <motion.div
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 24 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-x-4 bottom-4 z-20 overflow-hidden rounded-2xl border border-white/10 bg-[#1c1c1e]/90 backdrop-blur-2xl"
                role="menu"
                aria-label="Acciones de la canción"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowMenu(false); window.open(trackUrl, '_blank', 'noopener'); }}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left text-[15px] text-white transition-colors hover:bg-white/[0.06]"
                >
                  <span>Ver en YouTube</span>
                  <ExternalLink size={17} className="text-white/60" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={handleShareTrack}
                  className="flex w-full items-center justify-between border-t border-white/[0.08] px-4 py-3.5 text-left text-[15px] text-white transition-colors hover:bg-white/[0.06]"
                >
                  <span>Compartir canción</span>
                  <Share2 size={17} className="text-white/60" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { toggleFav(); setShowMenu(false); }}
                  className="flex w-full items-center justify-between border-t border-white/[0.08] px-4 py-3.5 text-left text-[15px] text-white transition-colors hover:bg-white/[0.06]"
                >
                  <span>{isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}</span>
                  <Star size={17} className={isFav ? 'text-white' : 'text-white/60'} strokeWidth={1.8} fill={isFav ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setShowMenu(false); (onDismiss ?? onClose)(); }}
                  className="flex w-full items-center justify-between border-t border-white/[0.08] px-4 py-3.5 text-left text-[15px] font-medium text-red-400 transition-colors hover:bg-white/[0.06]"
                >
                  <span>Cerrar reproductor</span>
                  <X size={17} className="text-red-400" strokeWidth={1.8} />
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Cola "A continuación" */}
        <AnimatePresence>
          {showQueue && (
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-x-0 bottom-0 z-10 flex max-h-[62vh] flex-col overflow-hidden rounded-t-[1.25rem] border-t border-white/10 bg-[#1c1c1e]/85 backdrop-blur-2xl"
            >
              <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-white/25" aria-hidden="true" />
              <div className="flex items-center justify-between border-b border-white/[0.06] px-5 pb-4 pt-2">
                <p className="text-[15px] font-semibold tracking-[-0.01em] text-white">A continuación</p>
                <button
                  onClick={() => setShowQueue(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-white/70 transition-colors hover:text-white"
                  aria-label="Cerrar lista"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="no-scrollbar flex-1 overflow-y-auto p-3">
                {queue.map((track, idx) => {
                  const isCurrent = idx === currentIndex;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onTrackChange(idx)}
                      className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left transition-colors ${
                        isCurrent ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <img src={track.thumbnail} className="h-11 w-11 shrink-0 rounded-lg object-cover" alt="" />
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-[14px] font-medium tracking-[-0.005em] ${isCurrent ? 'text-white' : 'text-white/85'}`}>
                          {cleanTrackTitle(track.title)}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-white/45">{cleanChannelTitle(track.channelTitle)}</p>
                      </div>
                      {isCurrent && (
                        <span className="flex h-3.5 items-end gap-0.5" aria-hidden="true">
                          <span className="w-0.5 rounded-full bg-white/85 animate-[nowPlayingWave_1s_ease-in-out_infinite]" style={{ height: '100%' }} />
                          <span className="w-0.5 rounded-full bg-white/85 animate-[nowPlayingWave_1.2s_ease-in-out_infinite]" style={{ height: '70%' }} />
                          <span className="w-0.5 rounded-full bg-white/85 animate-[nowPlayingWave_0.8s_ease-in-out_infinite]" style={{ height: '90%' }} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
};

export default MusicPlayerExpanded;
