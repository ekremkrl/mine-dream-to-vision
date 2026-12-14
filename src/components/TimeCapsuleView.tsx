import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Download,
  Eye,
  EyeOff,
  Feather,
  KeyRound,
  Loader2,
  Lock,
  MailOpen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type { BoardState, Language, TimeCapsuleLetter } from '../types/board';
import { CATEGORY_LABELS, t } from '../i18n/translations';
import { downloadTimeCapsuleIcs, getTimeCapsuleCalendarEvent } from '../utils/icsExport';
import {
  CapsuleUnlockError,
  quicknetTimestampMs,
  sealCapsuleDualEnvelope,
  unsealCapsuleViaPasscode,
  unsealCapsuleViaTimelock,
  validatePasscodeStrength,
  type DecryptedCapsulePayload,
} from '../utils/capsuleCrypto';
import { playWaxCrackSound } from '../utils/sound';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { CalendarAddMenu } from './CalendarAddMenu';
import { PushNotificationsPanel } from './PushNotificationsPanel';
import { loadPushAstroSigns } from '../utils/pushNotifications';

interface TimeCapsuleViewProps {
  state: BoardState;
  lang: Language;
  onBackToStudio: () => void;
  onSealCapsule: (capsule: TimeCapsuleLetter) => void;
  onOpenCapsule: (decrypted?: DecryptedCapsulePayload) => void;
  onResetCapsule: () => void;
  onCalendarDownloaded: (customMessage?: string) => void;
  onExportBackup: () => void;
  onOpenInstall?: () => void;
  onOpenNotificationSettings?: () => void;
  isIosSafariNonStandalone?: boolean;
  isAppInstalled?: boolean;
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalIsoDate(d);
}

function formatReadableDate(dateIso: string, lang: Language): string {
  if (!dateIso) return '';
  try {
    const d = new Date(`${dateIso.slice(0, 10)}T12:00:00`);
    return d.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return dateIso;
  }
}

function formatStationeryBrandHeader(title: string, year: number): string {
  const clean = (title || '').trim();
  if (!clean) return `MINE · ${year}`;
  const norm = clean.toLowerCase().replace(/\s+/g, ' ');
  if (norm === `mine ${year}` || norm === `mine · ${year}` || norm === 'mine') {
    return `MINE · ${year}`;
  }
  if (norm.startsWith('mine ')) {
    return clean.includes(String(year)) ? clean : `${clean} · ${year}`;
  }
  return clean.includes(String(year)) ? `MINE · ${clean}` : `MINE · ${year} · ${clean}`;
}

export const TimeCapsuleView: React.FC<TimeCapsuleViewProps> = ({
  state,
  lang,
  onBackToStudio,
  onSealCapsule,
  onOpenCapsule,
  onResetCapsule,
  onCalendarDownloaded,
  onExportBackup,
  onOpenInstall,
  onOpenNotificationSettings,
  isIosSafariNonStandalone,
  isAppInstalled,
}) => {
  const isTr = lang === 'tr';
  const capsule = state.timeCapsule;
  const [message, setMessage] = useState(capsule?.openedAt ? capsule.message : '');
  const [unlockDate, setUnlockDate] = useState(capsule?.unlockDate || `${state.year + 1}-01-01`);
  const [promiseLine, setPromiseLine] = useState(capsule?.openedAt ? capsule.promises?.[0] || '' : '');

  // Step 2: Seal Confirmation Dialog + Dual-Envelope Timelock / Optional Early-Break Passcode
  const [showSealConfirm, setShowSealConfirm] = useState(false);
  const [lockMode, setLockMode] = useState<'passcode' | 'strict'>('passcode');
  const [sealPasscode, setSealPasscode] = useState('');
  const [showSealPasscode, setShowSealPasscode] = useState(false);
  const [sealingBusy, setSealingBusy] = useState(false);
  const [sealError, setSealError] = useState('');
  const confirmDialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(confirmDialogRef, showSealConfirm);

  // Unlock / Early-Break Prompt + Wrong-Code Shake + Unsealing Wax-Crack Animation
  const [showUnlockPrompt, setShowUnlockPrompt] = useState(false);
  const [unlockPasscodeInput, setUnlockPasscodeInput] = useState('');
  const [showUnlockPasscode, setShowUnlockPasscode] = useState(false);
  const [unlockError, setUnlockError] = useState('');
  const [timelockNotice, setTimelockNotice] = useState('');
  const [unlockingBusy, setUnlockingBusy] = useState(false);
  const [envelopeShake, setEnvelopeShake] = useState(false);
  const [isUnsealing, setIsUnsealing] = useState(false);
  const [confirmLegacyBreak, setConfirmLegacyBreak] = useState(false);
  const unsealTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (unsealTimerRef.current) window.clearTimeout(unsealTimerRef.current);
    };
  }, []);

  // Escape closes the seal confirmation modal cleanly
  useEffect(() => {
    if (!showSealConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSealConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSealConfirm]);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [datePresets] = useState(() => ({
    todayIso: toLocalIsoDate(new Date()),
    minIso: addDaysIso(1),
    in6Months: addDaysIso(180),
    in1Year: addDaysIso(365),
  }));

  // Live 60-second ticker so countdown updates dynamically while the tab stays open
  useEffect(() => {
    if (!capsule || capsule.openedAt) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [capsule]);

  const visuals = useMemo(
    () => state.items.filter((i) => i.type === 'image' && !i.isSticker),
    [state.items]
  );
  const achievedCount = visuals.filter((i) => i.achieved).length;
  const taggedGoals = useMemo(
    () => visuals.filter((i) => i.goalTitle && !i.isSelfPortrait).slice(0, 6),
    [visuals]
  );

  const countdown = useMemo(() => {
    if (!capsule?.unlockDate) return { ready: false, days: 0, hours: 0 };
    const targetMs =
      typeof capsule.timelockRound === 'number' && capsule.timelockRound >= 1
        ? quicknetTimestampMs(capsule.timelockRound)
        : new Date(`${capsule.unlockDate}T00:00:00`).getTime();
    const diff = targetMs - nowMs;
    if (diff <= 0) return { ready: true, days: 0, hours: 0 };
    const days = Math.floor(diff / (24 * 3600 * 1000));
    const hours = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
    return { ready: false, days, hours };
  }, [capsule, nowMs]);

  const passcodeChecks = useMemo(() => validatePasscodeStrength(sealPasscode), [sealPasscode]);
  const canConfirmSeal = !sealingBusy && (lockMode === 'strict' || passcodeChecks.ok);

  // Step 1 submit -> opens confirmation modal instead of locking immediately!
  const handleRequestSeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSealError('');
    setShowSealConfirm(true);
  };

  // Step 2 confirm -> encrypts with AES-256-GCM + drand Quicknet BLS12-381 Timelock (+ optional PBKDF2 210k wrap)
  const handleConfirmSeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirmSeal || !message.trim()) return;
    setSealingBusy(true);
    setSealError('');
    try {
      const sealed = await sealCapsuleDualEnvelope({
        message: message.trim(),
        promises: promiseLine.trim() ? [promiseLine.trim()] : undefined,
        unlockDate: unlockDate || `${state.year + 1}-01-01`,
        lockMode,
        passcode: lockMode === 'passcode' ? sealPasscode : undefined,
      });
      onSealCapsule(sealed);
      setMessage('');
      setPromiseLine('');
      setShowSealConfirm(false);
      setSealPasscode('');
    } catch {
      setSealError(
        isTr
          ? 'Tarayıcında WebCrypto şifreleme motoru başlatılamadı — lütfen güncel HTTPS sekmesinde tekrar dene.'
          : 'Could not initialize WebCrypto encryption in this browser — please retry in an HTTPS tab.'
      );
    } finally {
      setSealingBusy(false);
    }
  };

  // Dramatic 1.45s wax-crack + 3D flap + gliding letter reveal ceremony
  const triggerUnsealCeremony = (decrypted?: DecryptedCapsulePayload) => {
    if (isUnsealing) return;
    setShowUnlockPrompt(false);
    setUnlockError('');
    setTimelockNotice('');
    setUnlockPasscodeInput('');
    setConfirmLegacyBreak(false);
    playWaxCrackSound(state.soundEnabled);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onOpenCapsule(decrypted);
      return;
    }

    setIsUnsealing(true);
    unsealTimerRef.current = window.setTimeout(() => {
      setIsUnsealing(false);
      onOpenCapsule(decrypted);
    }, 1450);
  };

  const hasPasscodeLock = Boolean(
    capsule?.lockMode === 'passcode' &&
      ((capsule.passcodeWrappedKey && capsule.passcodeWrapIv && capsule.passcodeSalt) ||
        (capsule.passcodeHash && capsule.passcodeSalt))
  );

  // 1-Click Zero-Passcode Unlock on/after unlockDate via League of Entropy drand Timelock!
  const handleTimelockOpen = async () => {
    if (!capsule || unlockingBusy || isUnsealing) return;
    setUnlockingBusy(true);
    setTimelockNotice('');
    setUnlockError('');
    try {
      const decrypted = await unsealCapsuleViaTimelock(capsule);
      triggerUnsealCeremony(decrypted);
    } catch (err) {
      if (err instanceof CapsuleUnlockError && err.code === 'TOO_EARLY_NETWORK_TIME') {
        setTimelockNotice(
          isTr
            ? 'Kriptografik zaman kilidi ağı (League of Entropy) henüz açılış gününün gelmediğini doğruladı. Cihaz saati ileri alınsa bile zaman kilidi yalnızca gerçek açılış gününde çözülür.'
            : 'The League of Entropy cryptographic timelock network verified that the unlock date has not arrived yet — advancing the device clock cannot bypass the mathematical seal.'
        );
        setEnvelopeShake(true);
        window.setTimeout(() => setEnvelopeShake(false), 520);
      } else if (err instanceof CapsuleUnlockError && err.code === 'OFFLINE_TIMELOCK') {
        setTimelockNotice(
          hasPasscodeLock
            ? isTr
              ? 'Şifresiz açılış anahtarını çekmek için kısa bir internet bağlantısı gerekiyor — veya çevrimdışıysan aşağıdan erken açma şifrenle hemen açabilirsin.'
              : 'A brief internet connection is needed for zero-passcode timelock opening — or enter your early-break passcode below to open offline right now.'
            : isTr
            ? 'Şifresiz kriptografik mührü çözmek için lütfen internete bağlanıp tekrar dokun.'
            : 'Please connect to the internet and tap again to fetch the public unlock-day timelock key.'
        );
        if (hasPasscodeLock) {
          setShowUnlockPrompt(true);
        }
      } else {
        setTimelockNotice(
          isTr
            ? 'Mühür doğrulanırken bir hata oluştu — lütfen birkaç saniye sonra tekrar dene.'
            : 'Could not verify the cryptographic seal — please try again in a moment.'
        );
      }
    } finally {
      setUnlockingBusy(false);
    }
  };

  const handleVerifyEarlyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capsule || !hasPasscodeLock || unlockingBusy) return;
    setUnlockingBusy(true);
    setUnlockError('');
    try {
      const decrypted = await unsealCapsuleViaPasscode(capsule, unlockPasscodeInput);
      triggerUnsealCeremony(decrypted);
    } catch {
      setUnlockError(t(lang, 'capsuleUnlockPasscodeWrong'));
      setEnvelopeShake(true);
      window.setTimeout(() => setEnvelopeShake(false), 520);
    } finally {
      setUnlockingBusy(false);
    }
  };

  const appendPrompt = (promptText: string) => {
    setMessage((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n\n${promptText}\n` : `${promptText}\n`;
    });
  };

  const capsuleCalendarEvent = useMemo(
    () => (capsule ? getTimeCapsuleCalendarEvent(capsule, state.title, lang) : null),
    [capsule, state.title, lang]
  );

  const isLocked = Boolean(capsule && !capsule.openedAt);
  const isOpened = Boolean(capsule && capsule.openedAt);
  const isStrictLocked = capsule?.lockMode === 'strict';
  const isV3Encrypted = Boolean(capsule?.encryptedPayload && capsule?.timelockRound);
  const unlockYearLabel = capsule?.unlockDate?.slice(0, 4) || String(state.year + 1);

  const writingPrompts = [
    t(lang, 'capsuleDeskPrompt1'),
    t(lang, 'capsuleDeskPrompt2'),
    t(lang, 'capsuleDeskPrompt3'),
  ];

  return (
    <main className="page-scroll" id="time-capsule-view">
      <div className="page-container">
        <header className="editorial-header">
          <div>
            <h1 className="editorial-h1">{t(lang, 'capsuleModalTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'capsuleWriteSub')}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isLocked && capsule && capsuleCalendarEvent && (
              <CalendarAddMenu
                id="btn-capsule-header-ics"
                lang={lang}
                mode="single"
                singleEvent={capsuleCalendarEvent}
                onDownloadIcs={() => downloadTimeCapsuleIcs(capsule, state.title, lang)}
                onActionToast={onCalendarDownloaded}
              />
            )}
            <button
              id="btn-capsule-back-studio"
              type="button"
              className="btn-secondary"
              onClick={onBackToStudio}
            >
              <ArrowLeft size={14} />
              <span>{t(lang, 'capsuleBackToStudio')}</span>
            </button>
          </div>
        </header>

        <div className="capsule-desk-grid">
          {/* PRIMARY EDITORIAL WRITING / VAULT STAGE */}
          <section className="capsule-desk-main">
            {/* STATE 1: Write Letter -> Opens 2-Step Confirmation + Dual-Envelope Encryption Modal */}
            {!capsule && (
              <form onSubmit={handleRequestSeal} className="capsule-compose-card">
                <div className="capsule-stationery capsule-stationery-lg">
                  <div className="capsule-stationery-head">
                    <span>{formatStationeryBrandHeader(state.title, state.year)}</span>
                    <span>{formatReadableDate(datePresets.todayIso, lang)}</span>
                  </div>
                  <textarea
                    id="capsule-letter-input"
                    className="capsule-letter-textarea"
                    rows={9}
                    maxLength={8000}
                    placeholder={t(lang, 'capsuleLetterPlaceholder')}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    required
                  />
                  <div
                    className="capsule-char-counter"
                    aria-live="polite"
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      marginTop: 6,
                      fontSize: 11,
                      color: message.length >= 7600 ? 'var(--stamp-red)' : 'var(--ink-muted)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {message.length.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')} /{' '}
                    {(8000).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US')}
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="capsule-promise-input">
                    <span>{t(lang, 'capsulePromiseLabel')}</span>
                  </label>
                  <input
                    id="capsule-promise-input"
                    type="text"
                    className="text-input"
                    placeholder={t(lang, 'capsulePromisePlaceholder')}
                    value={promiseLine}
                    onChange={(e) => setPromiseLine(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="capsule-unlock-date">
                    <span>{t(lang, 'capsuleUnlockDateLabel')}</span>
                  </label>
                  <div className="capsule-date-presets">
                    <button
                      type="button"
                      className={`shape-btn ${unlockDate === datePresets.in6Months ? 'active' : ''}`}
                      onClick={() => setUnlockDate(datePresets.in6Months)}
                    >
                      {t(lang, 'capsulePreset6m')}
                    </button>
                    <button
                      type="button"
                      className={`shape-btn ${unlockDate === `${state.year + 1}-01-01` ? 'active' : ''}`}
                      onClick={() => setUnlockDate(`${state.year + 1}-01-01`)}
                    >
                      {t(lang, 'capsulePreset2028')}
                    </button>
                    <button
                      type="button"
                      className={`shape-btn ${unlockDate === datePresets.in1Year ? 'active' : ''}`}
                      onClick={() => setUnlockDate(datePresets.in1Year)}
                    >
                      {t(lang, 'capsulePreset1y')}
                    </button>
                  </div>
                  <input
                    id="capsule-unlock-date"
                    type="date"
                    className="text-input"
                    value={unlockDate}
                    min={datePresets.minIso}
                    onChange={(e) => setUnlockDate(e.target.value)}
                    required
                  />
                </div>

                <div className="capsule-compose-footer">
                  <button
                    id="btn-seal-time-capsule"
                    type="submit"
                    className="btn-wax"
                    disabled={!message.trim()}
                    style={{ height: 42, padding: '0 24px', fontSize: 13.5 }}
                  >
                    <Lock size={14} />
                    <span>{t(lang, 'capsuleSealBtn')}</span>
                  </button>
                </div>
              </form>
            )}

            {/* STATE 2: Sealed Wax-Envelope Vault (AES-256-GCM + Zero-Passcode Timelock) */}
            {isLocked && capsule && (
              <div className="capsule-vault-card">
                <div
                  className={`wax-envelope-card wax-envelope-lg ${envelopeShake ? 'wax-envelope-shake' : ''} ${isUnsealing ? 'is-unsealing' : ''}`}
                  id="wax-sealed-envelope"
                >
                  {/* Gliding letter sheet visible as flap opens during unsealing animation */}
                  <div className="wax-rising-letter" aria-hidden="true">
                    <span className="wax-rising-eyebrow">MINE · {unlockYearLabel}</span>
                    <div className="wax-rising-line" />
                    <div className="wax-rising-line short" />
                    <div className="wax-rising-line" />
                  </div>

                  {/* 3D Animated Envelope Top Flap */}
                  <div className="wax-envelope-flap" />

                  <div className="wax-envelope-to">
                    <span>{isTr ? 'Kime:' : 'To:'}</span>
                    <strong>
                      {isTr ? `Gelecekteki Ben (${unlockYearLabel})` : `Future Me (${unlockYearLabel})`}
                    </strong>
                  </div>

                  {/* Wax Seal Medallion (splits into 2 cracked halves + gold spark burst during unsealing!) */}
                  <div className="wax-seal-stage" aria-hidden="true">
                    <div className="wax-seal-medallion">
                      <span>MINE</span>
                      <small>{unlockYearLabel}</small>
                    </div>
                    <div className="wax-seal-half wax-seal-half-left">
                      <span>MI</span>
                    </div>
                    <div className="wax-seal-half wax-seal-half-right">
                      <span>NE</span>
                    </div>
                    <span className="wax-spark spark-1" />
                    <span className="wax-spark spark-2" />
                    <span className="wax-spark spark-3" />
                    <span className="wax-spark spark-4" />
                  </div>

                  <div className="wax-envelope-date">
                    {isUnsealing ? (
                      <strong>{t(lang, 'capsuleUnsealingText')}</strong>
                    ) : (
                      <>
                        {t(lang, 'capsuleUnlockDateLabel')}:{' '}
                        <strong>{formatReadableDate(capsule.unlockDate, lang)}</strong>
                      </>
                    )}
                  </div>
                </div>

                {!isUnsealing && (
                  <>
                    {countdown.ready ? (
                      <button
                        id="btn-open-ready-capsule"
                        type="button"
                        className="btn-wax"
                        style={{ width: '100%', maxWidth: 440, height: 44 }}
                        disabled={unlockingBusy}
                        onClick={() => void handleTimelockOpen()}
                      >
                        {unlockingBusy ? (
                          <Loader2 size={15} className="pinterest-spin" />
                        ) : (
                          <Sparkles size={15} />
                        )}
                        <span>{t(lang, 'capsuleReadyToOpenBtn')}</span>
                      </button>
                    ) : (
                      <div className="capsule-countdown-box" id="capsule-countdown-box" style={{ maxWidth: 440 }}>
                        <span className="capsule-countdown-label">{t(lang, 'capsuleCountdownLabel')}</span>
                        <div className="capsule-countdown-nums">
                          <div>
                            <strong>{countdown.days}</strong>
                            <span>{t(lang, 'capsuleDaysUnit')}</span>
                          </div>
                          <span className="capsule-countdown-colon">·</span>
                          <div>
                            <strong>{countdown.hours}</strong>
                            <span>{t(lang, 'capsuleHoursUnit')}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {timelockNotice && (
                      <p
                        className="capsule-unlock-error"
                        id="capsule-timelock-notice"
                        style={{ maxWidth: 440, textAlign: 'center', margin: '2px 0 0' }}
                      >
                        {timelockNotice}
                      </p>
                    )}

                    {/* Cryptographic Dual-Envelope / Strict Lock Status Badge */}
                    {isV3Encrypted && (
                      <div className="capsule-strict-pill" id="capsule-crypto-status-pill">
                        <ShieldCheck size={14} />
                        <span>
                          {isStrictLocked
                            ? t(lang, 'capsuleStrictLockedNote')
                            : isTr
                            ? 'AES-256-GCM + Timelock ile şifrelendi — açılış gününde şifresiz tek tıkla açılır.'
                            : 'AES-256-GCM + Timelock encrypted — opens in 1 click on unlock day with zero passcode.'}
                        </span>
                      </div>
                    )}

                    {!isV3Encrypted && !countdown.ready && isStrictLocked && (
                      <div className="capsule-strict-pill" id="capsule-strict-lock-pill">
                        <ShieldCheck size={14} />
                        <span>{t(lang, 'capsuleStrictLockedNote')}</span>
                      </div>
                    )}

                    {/* Early-Break (or Offline Unlock-Day Fallback) Passcode Verification Box */}
                    {hasPasscodeLock && showUnlockPrompt && (
                      <form
                        className="capsule-unlock-box"
                        id="capsule-passcode-unlock-box"
                        onSubmit={handleVerifyEarlyPasscode}
                      >
                        <div className="capsule-unlock-head">
                          <KeyRound size={14} />
                          <span>{t(lang, 'capsuleUnlockPasscodeTitle')}</span>
                        </div>
                        <div className="capsule-passcode-input-wrap">
                          <input
                            id="capsule-unlock-passcode-input"
                            type={showUnlockPasscode ? 'text' : 'password'}
                            className="text-input"
                            placeholder={t(lang, 'capsuleUnlockPasscodePlaceholder')}
                            value={unlockPasscodeInput}
                            onChange={(e) => {
                              setUnlockPasscodeInput(e.target.value);
                              setUnlockError('');
                            }}
                            autoComplete="off"
                            required
                          />
                          <button
                            type="button"
                            className="passcode-eye-btn"
                            onClick={() => setShowUnlockPasscode((v) => !v)}
                            aria-label={isTr ? 'Şifreyi göster veya gizle' : 'Toggle passcode visibility'}
                          >
                            {showUnlockPasscode ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        {unlockError && (
                          <p className="capsule-unlock-error" id="capsule-unlock-error">
                            {unlockError}
                          </p>
                        )}
                        <div className="capsule-unlock-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ height: 34, fontSize: 12 }}
                            onClick={() => {
                              setShowUnlockPrompt(false);
                              setUnlockPasscodeInput('');
                              setUnlockError('');
                            }}
                          >
                            {t(lang, 'cancelBtn')}
                          </button>
                          <button
                            id="btn-break-seal-submit"
                            type="submit"
                            className="btn-danger"
                            style={{ height: 34, fontSize: 12 }}
                            disabled={!unlockPasscodeInput || unlockingBusy}
                          >
                            {unlockingBusy ? (
                              <Loader2 size={13} className="pinterest-spin" />
                            ) : (
                              <MailOpen size={13} />
                            )}
                            <span>{t(lang, 'capsuleBreakConfirmBtn')}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="capsule-vault-actions">
                      {capsuleCalendarEvent && (
                        <CalendarAddMenu
                          id="btn-capsule-add-ics"
                          lang={lang}
                          mode="single"
                          align="left"
                          singleEvent={capsuleCalendarEvent}
                          onDownloadIcs={() => downloadTimeCapsuleIcs(capsule, state.title, lang)}
                          onActionToast={onCalendarDownloaded}
                        />
                      )}

                      {/* Passcode-Protected Early Break */}
                      {!countdown.ready && hasPasscodeLock && !showUnlockPrompt && (
                        <button
                          id="btn-break-seal-ask"
                          type="button"
                          className="btn-ghost-danger"
                          onClick={() => setShowUnlockPrompt(true)}
                        >
                          <KeyRound size={13} />
                          <span>{t(lang, 'capsuleBreakEarlyBtn')}</span>
                        </button>
                      )}

                      {/* Legacy backward-compatible early break (for pre-V2.5 capsules without passcode) */}
                      {!countdown.ready &&
                        !isV3Encrypted &&
                        !isStrictLocked &&
                        !hasPasscodeLock &&
                        (!confirmLegacyBreak ? (
                          <button
                            id="btn-break-seal-ask"
                            type="button"
                            className="btn-ghost-danger"
                            onClick={() => setConfirmLegacyBreak(true)}
                          >
                            <MailOpen size={13} />
                            <span>{t(lang, 'capsuleBreakEarlyBtn')}</span>
                          </button>
                        ) : (
                          <button
                            id="btn-break-seal-confirm"
                            type="button"
                            className="btn-danger"
                            onClick={() =>
                              triggerUnsealCeremony({
                                message: capsule.message,
                                promises: capsule.promises,
                              })
                            }
                          >
                            <MailOpen size={13} />
                            <span>{t(lang, 'capsuleBreakConfirmBtn')}</span>
                          </button>
                        ))}
                    </div>

                    {/* Automatic Unlock-Day & 7-Day Countdown Lock-Screen Alert */}
                    {!countdown.ready && (() => {
                      const cachedSigns = loadPushAstroSigns();
                      return (
                        <PushNotificationsPanel
                          lang={lang}
                          variant="inline-capsule"
                          hasAstroProfile={Boolean(cachedSigns.sunSign || state.astro?.enabled)}
                          profile={{
                            lang,
                            sunSign: cachedSigns.sunSign || (state.astro?.enabled ? state.astro.zodiacSign : undefined),
                            risingSign: cachedSigns.risingSign,
                            capsuleUnlockDate: capsule.unlockDate,
                          }}
                          onOpenInstallApp={onOpenInstall}
                          onOpenFullSettings={onOpenNotificationSettings}
                          onNotify={onCalendarDownloaded}
                        />
                      );
                    })()}

                    {/* Archival Safeguard: Honest iOS Safari 7-day ITP notice + 1-click encrypted .mine.json backup + universal Home Screen guide */}
                    <div className="capsule-safeguard-box" id="capsule-safeguard-box">
                      <div className="capsule-safeguard-head">
                        <ShieldAlert size={15} strokeWidth={1.8} />
                        <strong>{t(lang, 'capsuleSafeguardTitle')}</strong>
                      </div>
                      <p className="capsule-safeguard-desc">{t(lang, 'capsuleSafeguardDesc')}</p>
                      {(!isAppInstalled || isIosSafariNonStandalone) && (
                        <p className="capsule-safeguard-hint" id="capsule-home-screen-hint">
                          {isTr
                            ? 'iPhone Safari: Paylaş (↑) → Ana Ekrana Ekle · Android/PC: Tarayıcı menüsü → Uygulamayı Yükle.'
                            : 'iPhone Safari: Share (↑) → Add to Home Screen · Android/Desktop: Browser menu → Install App.'}
                        </p>
                      )}
                      <div className="capsule-safeguard-actions">
                        <button
                          id="btn-capsule-backup-json"
                          type="button"
                          className="btn-secondary"
                          style={{ height: 36, fontSize: 12 }}
                          onClick={onExportBackup}
                        >
                          <Download size={13} />
                          <span>{t(lang, 'capsuleBackupBtn')}</span>
                        </button>
                        {onOpenInstall && (!isAppInstalled || isIosSafariNonStandalone) && (
                          <button
                            id="btn-capsule-ios-add-home"
                            type="button"
                            className="btn-secondary"
                            style={{ height: 36, fontSize: 12 }}
                            onClick={onOpenInstall}
                          >
                            <Smartphone size={13} />
                            <span>
                              {isTr ? 'Ana Ekrana Nasıl Eklenir?' : 'How to Add to Home Screen'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* STATE 3: Unsealed Archival Letter View (with smooth paper-reveal entrance) */}
            {isOpened && capsule && (
              <div className="capsule-opened-paper capsule-opened-paper-lg capsule-reveal-anim" id="capsule-opened-letter">
                <div className="capsule-opened-top">
                  <span className="capsule-opened-eyebrow">{t(lang, 'capsuleOpenedHeading')}</span>
                  <span className="capsule-opened-meta">
                    {t(lang, 'capsuleSealedOnLabel')}: {formatReadableDate(capsule.sealedAt, lang)}
                  </span>
                </div>

                <p className="capsule-opened-body">{capsule.message}</p>

                {capsule.promises && capsule.promises[0] && (
                  <div className="capsule-opened-promise">✦ “{capsule.promises[0]}”</div>
                )}

                <div className="capsule-opened-footer">
                  <div className="capsule-opened-stats">
                    <Award size={15} />
                    <span>
                      {isTr
                        ? `Panonda şu ana kadar ${achievedCount} / ${visuals.length} hedef GERÇEKLEŞTİ mührü aldı.`
                        : `${achievedCount} of ${visuals.length} visuals on your board are stamped ACHIEVED.`}
                    </span>
                  </div>

                  <button
                    id="btn-capsule-write-new"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setMessage('');
                      setPromiseLine('');
                      setSealPasscode('');
                      setShowUnlockPrompt(false);
                      setConfirmLegacyBreak(false);
                      onResetCapsule();
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>{t(lang, 'capsuleWriteNewBtn')}</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* RIGHT CONTEXT SIDEBAR: Board Summary, Goals & Writing Prompts */}
          <aside className="capsule-desk-sidebar">
            <div className="astro-card">
              <div className="capsule-sidebar-head">
                <Feather size={14} strokeWidth={1.8} />
                <span>{t(lang, 'capsuleDeskBoardTitle')}</span>
              </div>

              <div className="capsule-board-title">{state.title}</div>

              <div className="capsule-stats-pills">
                <span className="capsule-stat-pill">
                  <strong>{visuals.length}</strong> {t(lang, 'capsuleDeskStatsVisuals')}
                </span>
                <span className="capsule-stat-pill achieved">
                  <strong>{achievedCount}</strong> {t(lang, 'capsuleDeskStatsAchieved')}
                </span>
              </div>

              {state.personalMantra && (
                <blockquote className="capsule-sidebar-mantra">
                  “{state.personalMantra}”
                </blockquote>
              )}

              {taggedGoals.length > 0 && (
                <div className="capsule-sidebar-section">
                  <span className="mobile-settings-label">{t(lang, 'capsuleDeskGoalsLabel')}</span>
                  <div className="capsule-goals-list">
                    {taggedGoals.map((item) => {
                      const cat = item.goalCategory ? CATEGORY_LABELS[item.goalCategory] : null;
                      return (
                        <div key={item.id} className="capsule-goal-row">
                          <span
                            className="cat-dot"
                            style={{ backgroundColor: cat?.color || '#7d674c', marginRight: 0 }}
                          />
                          <span className="capsule-goal-name">{item.goalTitle}</span>
                          {item.achieved && (
                            <Award size={13} style={{ color: 'var(--success)', flexShrink: 0 }} />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {!capsule && (
              <div className="astro-card">
                <div className="capsule-sidebar-head">
                  <Sparkles size={14} strokeWidth={1.8} />
                  <span>{t(lang, 'capsuleDeskPromptsTitle')}</span>
                </div>
                <div className="capsule-prompts-list">
                  {writingPrompts.map((promptText, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="capsule-prompt-btn"
                      onClick={() => appendPrompt(promptText)}
                    >
                      <span>“{promptText}”</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* 2-STEP SEAL CONFIRMATION & DUAL-ENVELOPE ENCRYPTION MODAL */}
      {showSealConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t(lang, 'capsuleSealConfirmTitle')}
          onMouseDown={(e) => e.target === e.currentTarget && setShowSealConfirm(false)}
        >
          <div className="modal-card compact" id="capsule-seal-confirm-modal" ref={confirmDialogRef}>
            <form onSubmit={handleConfirmSeal} style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div className="modal-header">
                <h2 className="modal-title">{t(lang, 'capsuleSealConfirmTitle')}</h2>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowSealConfirm(false)}
                  aria-label={isTr ? 'Kapat' : 'Close'}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p className="control-hint" style={{ margin: 0, lineHeight: 1.55 }}>
                  {t(lang, 'capsuleSealConfirmDesc')}
                </p>

                <div className="capsule-confirm-date-pill">
                  <Lock size={13} />
                  <span>
                    {t(lang, 'capsuleUnlockDateLabel')}:{' '}
                    <strong>{formatReadableDate(unlockDate, lang)}</strong>
                  </span>
                </div>

                <p className="control-hint" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>
                  {isTr
                    ? '✦ Mektubun mühürlü kaldığı sürece cihazında AES-256-GCM + kriptografik zaman kilidiyle şifreli tutulur (düz metin saklanmaz). Açılış gününde kilidi açtığında okunabilir metin yalnızca kendi cihazındaki yerel hafızada (ve sonraki .mine.json yedeklerinde) saklanır.'
                    : '✦ Encrypted on-device with AES-256-GCM + cryptographic timelock while sealed (zero plaintext stored). Once unlocked on or after unlock day, the readable text is kept locally on your device (and in subsequent .mine.json backups).'}
                </p>

                {/* Early-Break Protection Mode Switcher */}
                <div className="field-group">
                  <span className="field-label">{t(lang, 'capsuleLockModeLabel')}</span>
                  <div className="capsule-lock-modes">
                    <button
                      id="capsule-lock-mode-passcode"
                      type="button"
                      className={`capsule-lock-mode-card ${lockMode === 'passcode' ? 'active' : ''}`}
                      onClick={() => setLockMode('passcode')}
                    >
                      <div className="capsule-lock-mode-title">
                        <KeyRound size={14} />
                        <strong>{t(lang, 'capsuleLockModePasscode')}</strong>
                      </div>
                      <span>{t(lang, 'capsuleLockModePasscodeHint')}</span>
                    </button>

                    <button
                      id="capsule-lock-mode-strict"
                      type="button"
                      className={`capsule-lock-mode-card ${lockMode === 'strict' ? 'active' : ''}`}
                      onClick={() => setLockMode('strict')}
                    >
                      <div className="capsule-lock-mode-title">
                        <ShieldCheck size={14} />
                        <strong>{t(lang, 'capsuleLockModeStrict')}</strong>
                      </div>
                      <span>{t(lang, 'capsuleLockModeStrictHint')}</span>
                    </button>
                  </div>
                </div>

                {/* Strong Multi-Character-Class Passcode Input + Live Checklist */}
                {lockMode === 'passcode' && (
                  <div className="field-group">
                    <label className="field-label" htmlFor="capsule-seal-passcode-input">
                      <span>{t(lang, 'capsulePasscodeLabel')}</span>
                    </label>
                    <div className="capsule-passcode-input-wrap">
                      <input
                        id="capsule-seal-passcode-input"
                        type={showSealPasscode ? 'text' : 'password'}
                        className="text-input"
                        placeholder={t(lang, 'capsulePasscodePlaceholder')}
                        value={sealPasscode}
                        onChange={(e) => setSealPasscode(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="passcode-eye-btn"
                        onClick={() => setShowSealPasscode((v) => !v)}
                        aria-label={isTr ? 'Şifreyi göster veya gizle' : 'Toggle passcode visibility'}
                      >
                        {showSealPasscode ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    <div className="passcode-rules-grid" id="capsule-passcode-rules">
                      <span className={`passcode-rule ${passcodeChecks.length ? 'met' : ''}`}>
                        <Check size={11} /> {t(lang, 'capsulePasscodeRuleLen')}
                      </span>
                      <span className={`passcode-rule ${passcodeChecks.upper ? 'met' : ''}`}>
                        <Check size={11} /> {t(lang, 'capsulePasscodeRuleUpper')}
                      </span>
                      <span className={`passcode-rule ${passcodeChecks.lower ? 'met' : ''}`}>
                        <Check size={11} /> {t(lang, 'capsulePasscodeRuleLower')}
                      </span>
                      <span className={`passcode-rule ${passcodeChecks.digit ? 'met' : ''}`}>
                        <Check size={11} /> {t(lang, 'capsulePasscodeRuleDigit')}
                      </span>
                      <span className={`passcode-rule ${passcodeChecks.symbol ? 'met' : ''}`}>
                        <Check size={11} /> {t(lang, 'capsulePasscodeRuleSymbol')}
                      </span>
                    </div>
                  </div>
                )}

                {sealError && <p className="capsule-unlock-error">{sealError}</p>}
              </div>

              <div className="modal-footer modal-footer-responsive">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowSealConfirm(false)}
                >
                  {t(lang, 'cancelBtn')}
                </button>
                <button
                  id="btn-confirm-seal-capsule"
                  type="submit"
                  className="btn-wax"
                  disabled={!canConfirmSeal}
                  style={{ height: 40, padding: '0 20px', fontSize: 13 }}
                >
                  {sealingBusy ? (
                    <Loader2 size={14} className="pinterest-spin" />
                  ) : (
                    <Lock size={14} />
                  )}
                  <span>{t(lang, 'capsuleConfirmSealAction')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
};
