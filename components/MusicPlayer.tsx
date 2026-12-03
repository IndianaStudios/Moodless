import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, FastForward, Rewind } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { YouTubeTrack, cleanTrackTitle, cleanChannelTitle } from '../services/youtubeMusicService';
import MusicPlayerExpanded from './MusicPlayerExpanded';

interface MusicPlayerProps {
  queue: YouTubeTrack[];
  currentIndex: number;
  isPlaying: boolean;
  visible?: boolean;
  onStateChange: (isPlaying: boolean) => void;
  onTrackChange: (index: number) => void;
  onClose: () => void;
  moodColor: string;
}

const formatMiniTime = (seconds: number) => {
  if (isNaN(seconds) || seconds === null || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

const MusicPlayer: React.FC<MusicPlayerProps> = ({
  queue,
  currentIndex,
  isPlaying,
  visible = true,
  onStateChange,
  onTrackChange,
  onClose,
  moodColor,
}) => {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [volume, setVolume] = useState(80);
  // Modo de salida para animaciones tipo iOS: minimizar (hacia la mini)
  // o cerrar del todo (hacia el nav). Se mide el rectángulo destino para
  // que la grande sea absorbida por el elemento correspondiente.
  const [exitMode, setExitMode] = useState<'minimize' | 'dismiss'>('minimize');
  const [absorb, setAbsorb] = useState<{ x: number; y: number; scale: number } | null>(null);
  const [miniAbsorb, setMiniAbsorb] = useState<{ x: number; y: number; scale: number } | null>(null);
  const playerRef = useRef<any>(null);
  const stateRef = useRef({ queue, currentIndex, isPlaying });

  useEffect(() => {
    stateRef.current = { queue, currentIndex, isPlaying };
  }, [queue, currentIndex, isPlaying]);

  const currentTrack = queue[currentIndex];

  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
  }, [currentIndex]);

  const handleNextTrack = () => {
    const { queue: q, currentIndex: idx } = stateRef.current;
    if (idx < q.length - 1) {
      onTrackChange(idx + 1);
    } else {
      onStateChange(false);
      if (playerRef.current && typeof playerRef.current.pauseVideo === 'function') {
        playerRef.current.pauseVideo();
      }
    }
  };

  const measureAbsorb = (targetSelector: string, sourceSelector: string) => {
    try {
      const target = document.querySelector(targetSelector);
      const source = document.querySelector(sourceSelector);
      if (!target || !source) return null;
      const t = target.getBoundingClientRect();
      const s = source.getBoundingClientRect();
      if (!s.width || !s.height) return null;
      return {
        x: (t.left + t.width / 2) - (s.left + s.width / 2),
        y: (t.top + t.height / 2) - (s.top + s.height / 2),
        scale: Math.min(0.9, Math.max(0.12, t.width / s.width)),
      };
    } catch {
      return null;
    }
  };

  const minimize = () => {
    setAbsorb(measureAbsorb('[data-player-mini]', '[data-player-expanded]'));
    setExitMode('minimize');
    setExpanded(false);
  };

  const dismissAll = () => {
    setAbsorb(measureAbsorb('nav[aria-label="Navegación principal"]', '[data-player-expanded]'));
    setMiniAbsorb(measureAbsorb('nav[aria-label="Navegación principal"]', '[data-player-mini]'));
    setExitMode('dismiss');
    setExpanded(false);
    onClose();
  };

  const handleVolumeChange = (v: number) => {
    const next = Math.min(100, Math.max(0, Math.round(v)));
    setVolume(next);
    const p = playerRef.current;
    if (p && typeof p.setVolume === 'function') {
      try { p.setVolume(next); } catch { /* ignore */ }
    }
  };

  useEffect(() => {
    if (!playerReady) return;
    const p = playerRef.current;
    if (p && typeof p.setVolume === 'function') {
      try { p.setVolume(volume); } catch { /* ignore */ }
    }
    // Solo al estar listo el reproductor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerReady]);

  const handlePrevTrack = () => {
    if (currentTime > 3) {
      const p = playerRef.current;
      if (p && typeof p.seekTo === 'function') {
        try {
          p.seekTo(0, true);
          setCurrentTime(0);
        } catch { /* ignore */ }
      }
    } else if (currentIndex > 0) {
      onTrackChange(currentIndex - 1);
    }
  };

  const initPlayer = (initialQueue?: YouTubeTrack[], initialIndex?: number, initialPlaying?: boolean) => {
    const win = window as any;
    if (!win.YT || !win.YT.Player) return;
    const q = initialQueue ?? stateRef.current.queue;
    const idx = initialIndex ?? stateRef.current.currentIndex;
    const playing = initialPlaying ?? stateRef.current.isPlaying;
    if (q.length === 0) return;
    const track = q[idx];
    if (!track) return;

    if (playerRef.current) return;

    playerRef.current = new win.YT.Player('yt-player-container', {
      height: '1',
      width: '1',
      videoId: track.id,
      playerVars: {
        autoplay: playing ? 1 : 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        modestbranding: 1,
        rel: 0,
        showinfo: 0,
        iv_load_policy: 3,
        playsinline: 1,
      },
      events: {
        onReady: (event: any) => {
          setPlayerReady(true);
          if (playing) {
            event.target.playVideo();
          }
        },
        onStateChange: (event: any) => {
          if (event.data === 0) {
            handleNextTrack();
          } else if (event.data === 1) {
            onStateChange(true);
          } else if (event.data === 2) {
            onStateChange(false);
          }
        },
        onError: () => {
          handleNextTrack();
        },
      },
    });
  };

  useEffect(() => {
    const originalPostMessage = window.postMessage.bind(window);
    window.postMessage = ((message: any, targetOrigin: string, ...rest: any[]) => {
      try {
        if (typeof targetOrigin === 'string' && targetOrigin !== '*' && targetOrigin !== window.location.origin) {
          return undefined;
        }
        return originalPostMessage(message, targetOrigin, ...rest);
      } catch (err) {
        return undefined;
      }
    }) as typeof window.postMessage;

    const originalConsoleError = console.error.bind(console);
    const ytWarningRegex = /target origin provided|player is not attached to the DOM|www-widgetapi\.js/i;
    console.error = ((...args: any[]) => {
      const first = args[0];
      if (typeof first === 'string' && ytWarningRegex.test(first)) return;
      if (first instanceof Error && (first.message?.includes('target origin') || first.message?.includes('not attached to the DOM'))) return;
      return originalConsoleError(...args);
    }) as typeof console.error;

    // Los avisos internos del script de YouTube llegan como errores no
    // capturados (no pasan por console.error): se filtran por regex en
    // fase de captura. Solo afecta a mensajes del widget; el resto intacto.
    const onWindowError = (e: ErrorEvent) => {
      const msg = `${e.message || ''} ${e.filename || ''}`;
      if (ytWarningRegex.test(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener('error', onWindowError, true);

    const win = window as any;
    if (!win.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      const firstScriptTag = document.getElementsByTagName('script')[0];
      if (firstScriptTag && firstScriptTag.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      } else {
        document.head.appendChild(tag);
      }
    }

    if (win.YT && win.YT.Player) {
      initPlayer(queue, currentIndex, isPlaying);
    } else {
      const prevCallback = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        if (prevCallback) prevCallback();
        initPlayer(queue, currentIndex, isPlaying);
      };
    }

    return () => {
      window.postMessage = originalPostMessage;
      console.error = originalConsoleError;
      window.removeEventListener('error', onWindowError, true);
      setPlayerReady(false);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {
          console.error(e);
        }
        playerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (queue.length === 0 || !playerReady) return;
    const track = queue[currentIndex];
    if (!track) return;

    const p = playerRef.current;
    if (!p || typeof p.loadVideoById !== 'function') return;

    try {
      p.loadVideoById(track.id);
    } catch (e) {
      console.error(e);
    }
    if (isPlaying) {
      const tryPlay = (n = 0) => {
        const pp = playerRef.current;
        if (!pp || typeof pp.playVideo !== 'function') return;
        try {
          pp.playVideo();
        } catch {
          if (n < 5) setTimeout(() => tryPlay(n + 1), 200);
          return;
        }
        try {
          const st = pp.getPlayerState?.();
          if ((st === -1 || st === 3) && n < 5) {
            setTimeout(() => tryPlay(n + 1), 200);
          }
        } catch {
          /* ignore */
        }
      };
      setTimeout(tryPlay, 50);
    } else {
      try { p.pauseVideo(); } catch { /* ignore */ }
    }
  }, [currentIndex, queue, playerReady]);

  useEffect(() => {
    if (!playerReady) return;
    const p = playerRef.current;
    if (!p || typeof p.playVideo !== 'function') return;
    try {
      if (isPlaying) p.playVideo();
      else p.pauseVideo();
    } catch {
      /* ignore */
    }
  }, [isPlaying, playerReady]);

  useEffect(() => {
    let timer: any;
    if (isPlaying) {
      timer = setInterval(() => {
        if (playerRef.current && typeof playerRef.current.getCurrentTime === 'function') {
          setCurrentTime(playerRef.current.getCurrentTime());
        }
        if (playerRef.current && typeof playerRef.current.getDuration === 'function') {
          const dur = playerRef.current.getDuration();
          if (dur) setDuration(dur);
        }
      }, 500);
    }
    return () => clearInterval(timer);
  }, [isPlaying]);

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const remainingMini = duration > 0 ? Math.max(0, duration - currentTime) : 0;

  if (!currentTrack) return null;

  return (
    <>
      <AnimatePresence>
        {visible && (
          <motion.div
            key="mini-player"
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={miniAbsorb && exitMode === 'dismiss'
              ? { opacity: [1, 1, 0], scale: [1, miniAbsorb.scale], x: [0, miniAbsorb.x], y: [0, miniAbsorb.y], transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1], times: [0, 0.7, 1] } }
              : exitMode === 'dismiss'
                ? { opacity: 0, y: 120, scale: 0.95, transition: { duration: 0.3, ease: [0.16, 1, 0.3, 1] } }
                : { y: 80, opacity: 0 }
            }
            transition={{ type: 'spring', stiffness: 380, damping: 30, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-0 bottom-[6.5rem] z-40"
          >
          <div id="yt-player-container" style={{ position: 'fixed', top: '-9999px', left: '-9999px', width: '1px', height: '1px', opacity: 0, pointerEvents: 'none' }} />

          <div className="mx-auto max-w-lg px-2">
          <div
            data-player-mini
            role="button"
            tabIndex={0}
            onClick={() => setExpanded(true)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(true); } }}
            className="relative rounded-full border border-white/12 bg-[#1c1c1e]/85 px-3.5 pb-2.5 pt-2.5 text-left shadow-[0_12px_36px_rgba(0,0,0,0.5)] backdrop-blur-2xl"
            aria-label={`Expandir reproductor: ${cleanTrackTitle(currentTrack.title)}`}
          >
            <div className="flex cursor-pointer items-center gap-2.5">
              <img
                src={currentTrack.thumbnail}
                className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-[0_2px_8px_rgba(0,0,0,0.25)]"
                alt=""
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight text-white">
                  {cleanTrackTitle(currentTrack.title)}
                </p>
                <p className="mt-0.5 truncate text-[12px] leading-tight text-white/55">
                  {cleanChannelTitle(currentTrack.channelTitle)}
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handlePrevTrack(); }}
                disabled={currentIndex === 0 && currentTime <= 3}
                className="flex h-10 w-9 shrink-0 items-center justify-center text-white/70 transition-all hover:scale-105 hover:text-white active:scale-95 disabled:opacity-30"
                aria-label="Anterior"
              >
                <Rewind size={20} fill="currentColor" strokeWidth={0} />
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onStateChange(!isPlaying); }}
                className="flex h-10 w-10 shrink-0 items-center justify-center text-white transition-transform hover:scale-105 active:scale-95"
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? <Pause size={26} fill="currentColor" strokeWidth={0} /> : <Play size={26} fill="currentColor" strokeWidth={0} className="ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); handleNextTrack(); }}
                disabled={currentIndex === queue.length - 1}
                className="flex h-10 w-9 shrink-0 items-center justify-center text-white/70 transition-all hover:scale-105 hover:text-white active:scale-95 disabled:opacity-30"
                aria-label="Siguiente"
              >
                <FastForward size={20} fill="currentColor" strokeWidth={0} />
              </button>
            </div>

            <div className="mt-1 flex items-center gap-2" aria-hidden="true">
              <span className="w-8 text-[11px] font-medium tabular-nums text-white/55">
                {formatMiniTime(currentTime)}
              </span>
              <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-white/60 transition-[width] duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span className="w-8 text-right text-[11px] font-medium tabular-nums text-white/55">
                -{formatMiniTime(remainingMini)}
              </span>
            </div>
          </div>
          </div>
      </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {expanded && (
          <MusicPlayerExpanded
            queue={queue}
            currentIndex={currentIndex}
            isPlaying={isPlaying}
            onStateChange={onStateChange}
            onTrackChange={onTrackChange}
            onClose={minimize}
            moodColor={moodColor}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            onVolumeChange={handleVolumeChange}
            onDismiss={dismissAll}
            exitMode={exitMode}
            absorbTarget={absorb}
            onSeek={(time) => {
              if (playerRef.current && typeof playerRef.current.seekTo === 'function') {
                playerRef.current.seekTo(time, true);
                setCurrentTime(time);
              }
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default MusicPlayer;
