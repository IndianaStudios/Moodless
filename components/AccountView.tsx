import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { User, authService } from '../services/authService';
import { notificationService } from '../services/notificationService';
import { MoodEntry } from '../types';
import { EMOTIONAL_PALETTE, haptic } from '../constants';
import { useToast } from './ToastProvider';
import Reveal from './Reveal';
import ModalShell from './ModalShell';
import { soundEffects } from '../services/soundEffects';
import {
  Zap,
  Mail,
  Bell,
  BellOff,
  Volume2,
  VolumeX,
  AlertTriangle,
  ShieldCheck,
  Loader2,
  TrendingUp,
  Calendar,
  FileText,
  ChevronRight,
  LogOut,
  Trash2,
  Mic,
  Download,
  Play,
  Check,
  ChevronDown,
} from 'lucide-react';
import { useVoiceConsent } from './useVoiceConsent';
import VoiceConsentModal from './VoiceConsentModal';
import { voiceTherapyService } from '../services/voiceTherapyService';

interface AccountViewProps {
  user: User;
  entries: MoodEntry[];
  onLogout: () => void;
  onUserUpdate?: (updatedUser: User) => void;
  onEditProfile?: () => void;
  onSupport?: () => void;
  onAdmin?: () => void;
  onLegal?: (type: 'privacy' | 'terms') => void;
  appVersion: string;
  onOpenChangelog?: () => void;
}

const getInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map(p => p.charAt(0).toUpperCase()).join('');
};

const AccountView: React.FC<AccountViewProps> = ({ user, entries, onLogout, onEditProfile, onSupport, onAdmin, onLegal, appVersion, onOpenChangelog }) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [notifsEnabled, setNotifsEnabled] = useState(false);
  const [soundsEnabled, setSoundsEnabled] = useState(soundEffects.isEnabled());
  const [voiceConsentOpen, setVoiceConsentOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(() => voiceTherapyService.getPreferredVoiceId());
  const [voiceDropdownOpen, setVoiceDropdownOpen] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const previewAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const voiceConsent = useVoiceConsent();
  const toast = useToast();

  const handleSelectVoice = async (voiceId: string) => {
    setSelectedVoiceId(voiceId);
    voiceTherapyService.setPreferredVoiceId(voiceId);
    haptic('select');
    const voiceObj = Object.values(voiceTherapyService.constructor['SPANISH_SPAIN_VOICES'] || {}).find((v: any) => v.id === voiceId) as any;
    toast.success(`Voz predeterminada: ${voiceObj?.name || 'Actualizada'}`);
  };

  const handlePreviewVoice = async (e: React.MouseEvent, voiceId: string, name: string) => {
    e.stopPropagation();
    haptic('select');

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }

    if (previewingVoiceId === voiceId) {
      setPreviewingVoiceId(null);
      return;
    }

    try {
      setPreviewingVoiceId(voiceId);
      const sampleText = `Hola, soy ${name}. Estoy aquí para escucharte y acompañarte siempre que lo necesites.`;
      const url = await voiceTherapyService.synthesizeSpeech(sampleText, voiceId);
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => setPreviewingVoiceId(null);
      audio.onerror = () => setPreviewingVoiceId(null);
      await audio.play();
    } catch (err: any) {
      console.warn('Error reproduciendo muestra de voz:', err);
      setPreviewingVoiceId(null);
      toast.error('No se pudo reproducir la muestra de audio');
    }
  };

  useEffect(() => {
    const loadPrefs = async () => {
      const enabled = await notificationService.getPreference(user.id);
      setNotifsEnabled(enabled);
    };
    loadPrefs();
  }, [user.id]);

  const handleToggleNotifs = async () => {
    const previousState = notifsEnabled;
    setIsSyncing(true);

    try {
      if (notifsEnabled) {
        setNotifsEnabled(false);
        await notificationService.savePreference(user.id, false);
        haptic('success');
        toast.success('Recordatorios desactivados');
      } else {
        const permission = await notificationService.requestPermission();
        if (permission === 'granted') {
          setNotifsEnabled(true);
          await notificationService.savePreference(user.id, true);
          await notificationService.initFCM(user.id);
          haptic('success');
          toast.success('Recordatorios activados');
        } else {
          haptic('error');
          toast.error('Necesitas dar permiso en el navegador para activar los recordatorios.');
        }
      }
    } catch (error: any) {
      console.error('Error saving preference:', error);
      setNotifsEnabled(previousState);
      haptic('error');
      toast.error(`No se pudo guardar la preferencia: ${error.message || 'Error desconocido'}.`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const token = await authService.getIdToken();
      if (!token) {
        toast.error('Tu sesión ha caducado. Vuelve a entrar para exportar tus datos.');
        return;
      }
      const response = await fetch('/api/export-data', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err?.error || 'No se pudieron exportar tus datos');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `moodless-datos-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      haptic('success');
      toast.success('Tus datos se han descargado');
    } catch (error: any) {
      console.error('Error exportando datos:', error);
      haptic('error');
      toast.error(error?.message || 'No se pudieron exportar tus datos.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    try {
      await authService.deleteAccount();
      onLogout();
    } catch (error: any) {
      haptic('error');
      toast.error(error?.message === 'REAUTH_NEEDED'
        ? 'Por seguridad, cierra sesión, vuelve a entrar y confirma el borrado de nuevo.'
        : 'No se pudo borrar la cuenta. Inténtalo de nuevo.');
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-6 pb-40 pt-16">
      <Reveal className="mb-8 flex flex-col items-center text-center">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.name}
            className="mb-4 h-24 w-24 rounded-full object-cover ring-1 ring-white/15 shadow-[0_8px_28px_rgba(0,0,0,0.36)]"
          />
        ) : (
          <div className="apple-avatar mb-4 h-24 w-24 text-3xl tracking-[-0.04em]">
            {getInitials(user.name) || 'M'}
          </div>
        )}
        <p className="app-eyebrow mb-2">Perfil</p>
        <h2 className="app-title text-[clamp(1.5rem,4.5vw,1.875rem)] capitalize text-white">{user.name}</h2>
        <div className="mt-2 flex items-center gap-1.5 app-text-meta">
          <Mail size={12} strokeWidth={1.8} />
          <span>{user.email}</span>
        </div>
      </Reveal>

      <Reveal className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
        {(() => {
          const loggedDates = new Set(entries.map(e => e.date));
          const today = new Date(); today.setHours(0,0,0,0);
          const fmt = (d: Date) => d.toISOString().split('T')[0];
          let streak = 0; let checkDate = new Date(today);
          if (loggedDates.has(fmt(checkDate))) { streak = 1; checkDate.setDate(checkDate.getDate()-1); }
          else { checkDate.setDate(checkDate.getDate()-1); if (!loggedDates.has(fmt(checkDate))) { streak = 0; } else { streak = 1; checkDate.setDate(checkDate.getDate()-1); } }
          if (streak > 0) { while(loggedDates.has(fmt(checkDate))) { streak++; checkDate.setDate(checkDate.getDate()-1); } }
          return (
            <div className="app-surface flex flex-col items-center rounded-2xl p-4">
              <Zap className="text-yellow-400 mb-1.5" size={15} strokeWidth={1.8} />
              <span className="text-xl font-semibold tracking-[-0.025em]">{streak}</span>
              <span className="app-text-eyebrow">Racha</span>
            </div>
          );
        })()}
        <div className="app-surface flex flex-col items-center rounded-2xl p-4">
          <Calendar className="text-blue-400 mb-1.5" size={15} strokeWidth={1.8} />
          <span className="text-xl font-semibold tracking-[-0.025em]">{entries.length}</span>
          <span className="app-text-eyebrow">Vibes</span>
        </div>
        {(() => {
          if (entries.length < 3) return (
            <div className="app-surface flex flex-col items-center rounded-2xl p-4">
              <TrendingUp className="text-white/40 mb-1.5" size={15} strokeWidth={1.8} />
              <span className="text-xl font-semibold tracking-[-0.025em] text-white/40">—</span>
              <span className="app-text-eyebrow">Pocas</span>
            </div>
          );
          const sorted = [...entries].sort((a,b) => a.date.localeCompare(b.date));
          const recent = sorted.slice(-7); const previous = sorted.slice(-14,-7);
          const avg = (arr: MoodEntry[]) => arr.reduce((s,e) => s + (e.valence||3), 0) / (arr.length||1);
          const diff = avg(recent) - (previous.length > 0 ? avg(previous) : avg(recent));
          const t = diff > 0.3 ? { s: '↑', c: 'text-emerald-400', l: 'Sube' } : diff < -0.3 ? { s: '↓', c: 'text-red-400', l: 'Baja' } : { s: '→', c: 'text-blue-400', l: 'Estable' };
          return (
            <div className="app-surface flex flex-col items-center rounded-2xl p-4">
              <TrendingUp className={`${t.c} mb-1.5`} size={15} strokeWidth={1.8} />
              <span className={`text-xl font-semibold tracking-[-0.025em] ${t.c}`}>{t.s}</span>
              <span className="app-text-eyebrow">{t.l}</span>
            </div>
          );
        })()}
        {(() => {
          if (entries.length === 0) return (
            <div className="app-surface flex flex-col items-center rounded-2xl p-4">
              <Bell className="text-white/35 mb-1.5" size={15} strokeWidth={1.8} />
              <span className="text-xs font-semibold tracking-[-0.01em] text-white/40">Sin datos</span>
              <span className="app-text-eyebrow">Aura</span>
            </div>
          );
          const recent = [...entries].sort((a,b) => b.date.localeCompare(a.date)).slice(0,7);
          const counts: Record<string,number> = {};
          recent.forEach(e => { counts[e.category] = (counts[e.category]||0)+1; });
          const dominant = Object.entries(counts).sort((a,b) => b[1]-a[1])[0][0];
          const palette = EMOTIONAL_PALETTE.find(p => p.category === dominant);
          const label = palette?.label || 'Neutral';
          const color = palette?.hex || '#94A3B8';
          return (
            <div className="app-surface flex flex-col items-center rounded-2xl p-4">
              <span className="mb-1.5 inline-block h-3 w-3 rounded-full" style={{ backgroundColor: color, boxShadow: `0 0 12px ${color}80` }} />
              <span className="text-[13px] font-semibold tracking-[-0.015em]" style={{ color }}>{label}</span>
              <span className="app-text-eyebrow">Aura</span>
            </div>
          );
        })()}
      </Reveal>

      <div className="space-y-6">
        <Reveal>
          <section>
            <h3 className="app-text-eyebrow mb-4 ml-2">Ajustes de Cuenta</h3>
            <div className="app-group">
              <div className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className={`app-list-icon ${notifsEnabled ? 'bg-emerald-500/10 text-emerald-300' : 'text-white/50'}`}>
                    {isSyncing ? <Loader2 size={17} className="animate-spin" /> : (notifsEnabled ? <Bell size={17} strokeWidth={1.8} /> : <BellOff size={17} strokeWidth={1.8} />)}
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-medium block">Recordatorios</span>
                    <span className="app-text-eyebrow">
                      {isSyncing ? 'Guardando...' : (notifsEnabled ? 'Activos' : 'Inactivos')}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifsEnabled}
                  aria-label="Activar recordatorios"
                  onClick={isSyncing ? undefined : handleToggleNotifs}
                  className="switch"
                  data-on={notifsEnabled}
                  data-disabled={isSyncing}
                />
              </div>
              <div className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className={`app-list-icon ${soundsEnabled ? 'bg-indigo-500/10 text-indigo-300' : 'text-white/50'}`}>
                    {soundsEnabled ? <Volume2 size={17} strokeWidth={1.8} /> : <VolumeX size={17} strokeWidth={1.8} />}
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-medium block">Sonidos de interfaz</span>
                    <span className="app-text-eyebrow">
                      {soundsEnabled ? 'Activados' : 'Silencio'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={soundsEnabled}
                  aria-label="Activar sonidos de interfaz"
                  onClick={() => {
                    const next = !soundsEnabled;
                    setSoundsEnabled(next);
                    soundEffects.setEnabled(next);
                    if (next) soundEffects.play('toggle');
                    haptic('select');
                  }}
                  className="switch"
                  data-on={soundsEnabled}
                />
              </div>
              <div className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className={`app-list-icon ${voiceConsent.granted ? 'bg-violet-500/10 text-violet-300' : 'text-white/50'}`}>
                    <Mic size={17} strokeWidth={1.8} />
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-medium block">Terapeuta de voz</span>
                    <span className="app-text-eyebrow">
                      {voiceConsent.granted ? 'Micrófono autorizado' : 'Micrófono no autorizado'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={voiceConsent.granted}
                  aria-label="Autorizar el uso del micrófono para el terapeuta de voz"
                  onClick={() => {
                    haptic('select');
                    if (voiceConsent.granted) {
                      voiceConsent.revoke();
                      toast.info('Micrófono desautorizado. Puedes volver a activarlo cuando quieras.');
                    } else {
                      setVoiceConsentOpen(true);
                    }
                  }}
                  className="switch"
                  data-on={voiceConsent.granted}
                />
              </div>

              {/* Selector Desplegable de Voz en Español (España) para el Terapeuta IA */}
              <button
                type="button"
                onClick={() => {
                  haptic('select');
                  setVoiceDropdownOpen(prev => !prev);
                }}
                className="app-list-row"
              >
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-purple-500/10 text-purple-300">
                    <Volume2 size={17} strokeWidth={1.8} />
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-medium block">Voz del Terapeuta</span>
                    <span className="app-text-eyebrow">
                      {(() => {
                        const voices = Object.values(voiceTherapyService.constructor['SPANISH_SPAIN_VOICES'] || {}) as any[];
                        const current = voices.find(v => v.id === selectedVoiceId);
                        return current ? `${current.name} (${current.gender})` : 'Alicia (Femenina)';
                      })()}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-white/40 hidden sm:inline">Cambiar</span>
                  <ChevronDown
                    size={16}
                    className={`apple-chevron transition-transform duration-200 ${voiceDropdownOpen ? 'rotate-180 text-purple-400' : ''}`}
                    strokeWidth={1.8}
                  />
                </div>
              </button>

              <AnimatePresence initial={false}>
                {voiceDropdownOpen && (
                  <motion.div
                    key="voice-dropdown-content"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{
                      height: 'auto',
                      opacity: 1,
                      transition: {
                        height: { type: 'spring', stiffness: 350, damping: 32, mass: 0.8 },
                        opacity: { duration: 0.2, ease: [0.32, 0.72, 0, 1] },
                      },
                    }}
                    exit={{
                      height: 0,
                      opacity: 0,
                      transition: {
                        height: { duration: 0.22, ease: [0.32, 0.72, 0, 1] },
                        opacity: { duration: 0.15 },
                      },
                    }}
                    className="overflow-hidden bg-white/[0.02] border-t border-white/[0.04]"
                  >
                    <div className="px-5 pb-4 pt-2 space-y-2">
                      <span className="text-[11px] text-white/40 block pb-1">
                        Selecciona una voz de España (ejecución 100% local en tu dispositivo):
                      </span>
                      <div className="grid grid-cols-1 gap-1.5">
                        {Object.values(voiceTherapyService.constructor['SPANISH_SPAIN_VOICES'] || {}).map((voice: any) => {
                          const isSelected = selectedVoiceId === voice.id;
                          const isPlaying = previewingVoiceId === voice.id;

                          return (
                            <motion.div
                              key={voice.id}
                              whileTap={{ scale: 0.985 }}
                              onClick={() => handleSelectVoice(voice.id)}
                              className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-colors border ${
                                isSelected
                                  ? 'bg-purple-500/15 border-purple-500/40 text-white'
                                  : 'bg-white/[0.03] border-white/[0.05] hover:bg-white/[0.06] text-white/80'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={(e) => handlePreviewVoice(e, voice.id, voice.name)}
                                  className={`p-1.5 rounded-full transition-colors ${
                                    isPlaying
                                      ? 'bg-purple-500 text-white animate-pulse'
                                      : 'bg-white/10 hover:bg-white/20 text-white/70'
                                  }`}
                                  title="Escuchar muestra"
                                >
                                  {isPlaying ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Play size={12} fill="currentColor" />
                                  )}
                                </button>
                                <div className="text-left">
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">{voice.name}</span>
                                    <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded-full bg-white/10 text-white/60">
                                      {voice.gender}
                                    </span>
                                  </div>
                                  <span className="text-xs text-white/40 block mt-0.5">
                                    {voice.description}
                                  </span>
                                </div>
                              </div>

                              {isSelected && (
                                <div className="flex items-center gap-1 text-purple-400 font-medium text-xs pr-1">
                                  <Check size={14} strokeWidth={2.5} />
                                  <span>Activa</span>
                                </div>
                              )}
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <button onClick={() => { haptic('select'); onEditProfile?.(); }} className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-blue-500/10 text-blue-300">
                    <ShieldCheck size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-sm font-medium">Información Personal</span>
                </div>
                <ChevronRight size={16} className="apple-chevron" strokeWidth={1.8} />
              </button>
              <button
                onClick={() => { haptic('select'); handleExportData(); }}
                disabled={isExporting}
                className="app-list-row disabled:opacity-60"
              >
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-emerald-500/10 text-emerald-300">
                    {isExporting ? <Loader2 size={17} className="animate-spin" /> : <Download size={17} strokeWidth={1.8} />}
                  </div>
                  <div className="text-left">
                    <span className="text-sm font-medium block">Exportar mis datos</span>
                    <span className="app-text-eyebrow">
                      {isExporting ? 'Preparando...' : 'Archivo JSON con todo tu historial'}
                    </span>
                  </div>
                </div>
                <ChevronRight size={16} className="apple-chevron" strokeWidth={1.8} />
              </button>
              <button onClick={() => { haptic('select'); onSupport?.(); }} className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-purple-500/10 text-purple-300">
                    <AlertTriangle size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-sm font-medium">Ayuda y Soporte</span>
                </div>
                <ChevronRight size={16} className="apple-chevron" strokeWidth={1.8} />
              </button>
              {onAdmin && (
                <button onClick={() => { haptic('select'); onAdmin(); }} className="app-list-row app-list-row-danger">
                  <div className="flex items-center gap-4">
                    <div className="app-list-icon bg-red-500/10 text-red-300">
                      <ShieldCheck size={17} strokeWidth={1.8} />
                    </div>
                    <span className="text-sm font-medium">Panel Admin</span>
                  </div>
                  <ChevronRight size={16} className="text-red-400/60" strokeWidth={1.8} />
                </button>
              )}
            </div>
          </section>
        </Reveal>

        <Reveal delay={0.05}>
          <section>
            <h3 className="app-text-eyebrow mb-4 ml-2">Legal y Transparencia</h3>
            <div className="app-group">
              <button onClick={() => { haptic('select'); onLegal?.('privacy'); }} className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-purple-500/10 text-purple-300">
                    <ShieldCheck size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-sm font-medium">Política de Privacidad</span>
                </div>
                <ChevronRight size={16} className="apple-chevron" strokeWidth={1.8} />
              </button>
              <button onClick={() => { haptic('select'); onLegal?.('terms'); }} className="app-list-row">
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-blue-500/10 text-blue-300">
                    <FileText size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-sm font-medium">Términos y Condiciones</span>
                </div>
                <ChevronRight size={16} className="apple-chevron" strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={onOpenChangelog}
                disabled={!onOpenChangelog}
                className={`app-list-row w-full text-left transition-colors ${onOpenChangelog ? 'hover:bg-white/[0.04] cursor-pointer' : 'cursor-default'}`}
              >
                <div className="flex items-center gap-4">
                  <div className="app-list-icon bg-violet-500/10 text-violet-300">
                    <Zap size={17} strokeWidth={1.8} />
                  </div>
                  <span className="text-sm font-medium">Versión</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="app-text-eyebrow">{appVersion}</span>
                  {onOpenChangelog && <ChevronRight size={14} className="apple-chevron" strokeWidth={1.8} />}
                </div>
              </button>
            </div>
          </section>
        </Reveal>

        <Reveal delay={0.1}>
          <button
            type="button"
            onClick={onLogout}
            className="app-button app-button-secondary w-full py-4 text-sm"
          >
            <LogOut size={16} strokeWidth={1.8} /> Cerrar sesión
          </button>
        </Reveal>

        <Reveal delay={0.12}>
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="app-button app-button-danger mt-4 w-full py-4 text-sm"
          >
            <Trash2 size={16} strokeWidth={1.8} /> Eliminar cuenta definitivamente
          </button>
        </Reveal>
      </div>

      <ModalShell open={showDeleteConfirm} onClose={() => setShowDeleteConfirm(false)} ariaLabel="Eliminar cuenta" zClass="z-[300]">
        <div className="app-sheet max-w-xs border-red-500/20 p-8 text-center">
          <AlertTriangle size={28} className="mx-auto text-red-400" strokeWidth={1.8} />
          <h4 id="delete-account-title" className="mt-5 text-lg font-semibold tracking-[-0.02em]">¿Eliminar cuenta?</h4>
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" onClick={handleDeleteAccount} className="app-button app-button-danger w-full" disabled={isDeleting}>
              {isDeleting ? <Loader2 size={16} className="animate-spin" /> : 'Sí, borrar todo'}
            </button>
            <button type="button" onClick={() => setShowDeleteConfirm(false)} className="app-button app-button-secondary w-full">Cancelar</button>
          </div>
        </div>
      </ModalShell>

      <VoiceConsentModal
        open={voiceConsentOpen}
        onAccept={() => {
          voiceConsent.grant();
          setVoiceConsentOpen(false);
          toast.success('Micrófono autorizado');
        }}
        onDismiss={() => setVoiceConsentOpen(false)}
      />
    </div>
  );
};

export default AccountView;
