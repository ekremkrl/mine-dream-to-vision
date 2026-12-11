import React, { useMemo, useState } from 'react';
import {
  Award,
  CalendarPlus,
  Lock,
  Mail,
  MailOpen,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { BoardState, Language, TimeCapsuleLetter } from '../types/board';
import { t } from '../i18n/translations';
import { downloadTimeCapsuleIcs } from '../utils/icsExport';

interface TimeCapsuleModalProps {
  state: BoardState;
  lang: Language;
  onClose: () => void;
  onSealCapsule: (capsule: TimeCapsuleLetter) => void;
  onOpenCapsule: () => void;
  onResetCapsule: () => void;
  onCalendarDownloaded: () => void;
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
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

export const TimeCapsuleModal: React.FC<TimeCapsuleModalProps> = ({
  state,
  lang,
  onClose,
  onSealCapsule,
  onOpenCapsule,
  onResetCapsule,
  onCalendarDownloaded,
}) => {
  const capsule = state.timeCapsule;
  const [message, setMessage] = useState(capsule?.message || '');
  const [unlockDate, setUnlockDate] = useState(capsule?.unlockDate || `${state.year + 1}-01-01`);
  const [promiseLine, setPromiseLine] = useState(capsule?.promises?.[0] || '');
  const [confirmEarlyBreak, setConfirmEarlyBreak] = useState(false);

  const [dateSnapshot] = useState(() => ({
    nowMs: Date.now(),
    todayIso: new Date().toISOString().slice(0, 10),
    minIso: addDaysIso(1),
    in6Months: addDaysIso(180),
    in1Year: addDaysIso(365),
  }));
  const achievedCount = state.items.filter((i) => i.achieved).length;
  const totalVisuals = state.items.filter((i) => i.type === 'image' && !i.isSticker).length;

  const countdown = useMemo(() => {
    if (!capsule?.unlockDate) return { ready: false, days: 0, hours: 0 };
    const targetMs = new Date(`${capsule.unlockDate}T00:00:00`).getTime();
    const diff = targetMs - dateSnapshot.nowMs;
    if (diff <= 0) return { ready: true, days: 0, hours: 0 };
    const days = Math.floor(diff / (24 * 3600 * 1000));
    const hours = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
    return { ready: false, days, hours };
  }, [capsule, dateSnapshot.nowMs]);

  const handleSeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    onSealCapsule({
      message: message.trim(),
      unlockDate: unlockDate || `${state.year + 1}-01-01`,
      sealedAt: new Date().toISOString(),
      promises: promiseLine.trim() ? [promiseLine.trim()] : undefined,
    });
  };

  const isLocked = Boolean(capsule && !capsule.openedAt);
  const isOpened = Boolean(capsule && capsule.openedAt);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-card compact" id="time-capsule-modal" style={{ maxWidth: 560 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            {isOpened ? <MailOpen size={19} strokeWidth={1.7} /> : <Mail size={19} strokeWidth={1.7} />}
            <h2 className="modal-title">{t(lang, 'capsuleModalTitle')}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* STATE 1: Write & Seal New Letter */}
        {!capsule && (
          <form onSubmit={handleSeal}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p className="control-hint">{t(lang, 'capsuleWriteSub')}</p>

              <div className="capsule-stationery">
                <div className="capsule-stationery-head">
                  <span>MINE · {state.year}</span>
                  <span>{formatReadableDate(dateSnapshot.todayIso, lang)}</span>
                </div>
                <textarea
                  id="capsule-letter-input"
                  className="capsule-letter-textarea"
                  rows={6}
                  placeholder={t(lang, 'capsuleLetterPlaceholder')}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  autoFocus
                  required
                />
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
                    className={`shape-btn ${unlockDate === dateSnapshot.in6Months ? 'active' : ''}`}
                    onClick={() => setUnlockDate(dateSnapshot.in6Months)}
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
                    className={`shape-btn ${unlockDate === dateSnapshot.in1Year ? 'active' : ''}`}
                    onClick={() => setUnlockDate(dateSnapshot.in1Year)}
                  >
                    {t(lang, 'capsulePreset1y')}
                  </button>
                </div>
                <input
                  id="capsule-unlock-date"
                  type="date"
                  className="text-input"
                  value={unlockDate}
                  min={dateSnapshot.minIso}
                  onChange={(e) => setUnlockDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="modal-footer modal-footer-responsive">
              <button type="button" className="btn-secondary" onClick={onClose}>
                {t(lang, 'cancelBtn')}
              </button>
              <button
                id="btn-seal-time-capsule"
                type="submit"
                className="btn-wax"
                disabled={!message.trim()}
              >
                <Lock size={14} />
                <span>{t(lang, 'capsuleSealBtn')}</span>
              </button>
            </div>
          </form>
        )}

        {/* STATE 2: Sealed Wax-Envelope Vault (Locked Countdown or Ready-to-Open) */}
        {isLocked && capsule && (
          <>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
              <div className="wax-envelope-card" id="wax-sealed-envelope">
                <div className="wax-envelope-flap" />
                <div className="wax-envelope-to">
                  <span>{lang === 'tr' ? 'Kime:' : 'To:'}</span>
                  <strong>{lang === 'tr' ? `Gelecekteki Ben (${state.year})` : `Future Me (${state.year})`}</strong>
                </div>
                <div className="wax-seal-medallion" aria-hidden="true">
                  <span>MINE</span>
                  <small>{state.year}</small>
                </div>
                <div className="wax-envelope-date">
                  {t(lang, 'capsuleUnlockDateLabel')}:{' '}
                  <strong>{formatReadableDate(capsule.unlockDate, lang)}</strong>
                </div>
              </div>

              {countdown.ready ? (
                <button
                  id="btn-open-ready-capsule"
                  type="button"
                  className="btn-wax"
                  style={{ width: '100%' }}
                  onClick={onOpenCapsule}
                >
                  <Sparkles size={15} />
                  <span>{t(lang, 'capsuleReadyToOpenBtn')}</span>
                </button>
              ) : (
                <div className="capsule-countdown-box" id="capsule-countdown-box">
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

              <div style={{ display: 'flex', gap: 8, width: '100%', flexWrap: 'wrap' }}>
                <button
                  id="btn-capsule-add-ics"
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1 }}
                  onClick={() => {
                    downloadTimeCapsuleIcs(capsule, state.title, lang);
                    onCalendarDownloaded();
                  }}
                >
                  <CalendarPlus size={14} />
                  <span>{t(lang, 'capsuleCalendarBtn')}</span>
                </button>
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              {!countdown.ready && (
                !confirmEarlyBreak ? (
                  <button
                    id="btn-break-seal-ask"
                    type="button"
                    className="btn-ghost-danger"
                    onClick={() => setConfirmEarlyBreak(true)}
                  >
                    <MailOpen size={13} />
                    <span>{t(lang, 'capsuleBreakEarlyBtn')}</span>
                  </button>
                ) : (
                  <button
                    id="btn-break-seal-confirm"
                    type="button"
                    className="btn-danger"
                    onClick={() => {
                      setConfirmEarlyBreak(false);
                      onOpenCapsule();
                    }}
                  >
                    <MailOpen size={13} />
                    <span>{t(lang, 'capsuleBreakConfirmBtn')}</span>
                  </button>
                )
              )}
              <button type="button" className="btn-primary" onClick={onClose} style={{ marginLeft: 'auto' }}>
                {t(lang, 'galleryDoneBtn')}
              </button>
            </div>
          </>
        )}

        {/* STATE 3: Unsealed Archival Letter View */}
        {isOpened && capsule && (
          <>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="capsule-opened-paper" id="capsule-opened-letter">
                <div className="capsule-opened-top">
                  <span className="capsule-opened-eyebrow">{t(lang, 'capsuleOpenedHeading')}</span>
                  <span className="capsule-opened-meta">
                    {t(lang, 'capsuleSealedOnLabel')}: {formatReadableDate(capsule.sealedAt, lang)}
                  </span>
                </div>

                <p className="capsule-opened-body">{capsule.message}</p>

                {capsule.promises && capsule.promises[0] && (
                  <div className="capsule-opened-promise">
                    ✦ “{capsule.promises[0]}”
                  </div>
                )}

                <div className="capsule-opened-stats">
                  <Award size={14} />
                  <span>
                    {lang === 'tr'
                      ? `Panonda şu ana kadar ${achievedCount} / ${totalVisuals} hedef GERÇEKLEŞTİ mührü aldı.`
                      : `${achievedCount} of ${totalVisuals} visuals on your board are stamped ACHIEVED.`}
                  </span>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
              <button
                id="btn-capsule-write-new"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setMessage('');
                  setPromiseLine('');
                  onResetCapsule();
                }}
              >
                <RotateCcw size={13} />
                <span>{t(lang, 'capsuleWriteNewBtn')}</span>
              </button>
              <button type="button" className="btn-primary" onClick={onClose}>
                {t(lang, 'galleryDoneBtn')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
