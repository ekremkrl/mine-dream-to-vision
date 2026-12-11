import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CalendarPlus,
  Download,
  Feather,
  Lock,
  MailOpen,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { BoardState, Language, TimeCapsuleLetter } from '../types/board';
import { CATEGORY_LABELS, t } from '../i18n/translations';
import { downloadTimeCapsuleIcs } from '../utils/icsExport';

interface TimeCapsuleViewProps {
  state: BoardState;
  lang: Language;
  onBackToStudio: () => void;
  onSealCapsule: (capsule: TimeCapsuleLetter) => void;
  onOpenCapsule: () => void;
  onResetCapsule: () => void;
  onCalendarDownloaded: () => void;
  onExportBackup: () => void;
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

export const TimeCapsuleView: React.FC<TimeCapsuleViewProps> = ({
  state,
  lang,
  onBackToStudio,
  onSealCapsule,
  onOpenCapsule,
  onResetCapsule,
  onCalendarDownloaded,
  onExportBackup,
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

  const appendPrompt = (promptText: string) => {
    setMessage((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n\n${promptText}\n` : `${promptText}\n`;
    });
  };

  const isLocked = Boolean(capsule && !capsule.openedAt);
  const isOpened = Boolean(capsule && capsule.openedAt);

  const writingPrompts = [
    t(lang, 'capsuleDeskPrompt1'),
    t(lang, 'capsuleDeskPrompt2'),
    t(lang, 'capsuleDeskPrompt3'),
  ];

  return (
    <div className="page-scroll" id="time-capsule-view">
      <div className="page-container">
        <header className="editorial-header">
          <div>
            <h1 className="editorial-h1">{t(lang, 'capsuleModalTitle')}</h1>
            <p className="editorial-sub">{t(lang, 'capsuleWriteSub')}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isLocked && capsule && (
              <button
                id="btn-capsule-header-ics"
                type="button"
                className="btn-secondary"
                onClick={() => {
                  downloadTimeCapsuleIcs(capsule, state.title, lang);
                  onCalendarDownloaded();
                }}
              >
                <CalendarPlus size={14} />
                <span>{t(lang, 'capsuleCalendarBtn')}</span>
              </button>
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
            {/* STATE 1: Write & Seal New Letter */}
            {!capsule && (
              <form onSubmit={handleSeal} className="capsule-compose-card">
                <div className="capsule-stationery capsule-stationery-lg">
                  <div className="capsule-stationery-head">
                    <span>
                      MINE · {state.year} · {state.title}
                    </span>
                    <span>{formatReadableDate(dateSnapshot.todayIso, lang)}</span>
                  </div>
                  <textarea
                    id="capsule-letter-input"
                    className="capsule-letter-textarea"
                    rows={9}
                    placeholder={t(lang, 'capsuleLetterPlaceholder')}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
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

            {/* STATE 2: Sealed Wax-Envelope Vault */}
            {isLocked && capsule && (
              <div className="capsule-vault-card">
                <div className="wax-envelope-card wax-envelope-lg" id="wax-sealed-envelope">
                  <div className="wax-envelope-flap" />
                  <div className="wax-envelope-to">
                    <span>{lang === 'tr' ? 'Kime:' : 'To:'}</span>
                    <strong>
                      {lang === 'tr' ? `Gelecekteki Ben (${state.year})` : `Future Me (${state.year})`}
                    </strong>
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
                    style={{ width: '100%', maxWidth: 440, height: 44 }}
                    onClick={onOpenCapsule}
                  >
                    <Sparkles size={15} />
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

                <div className="capsule-vault-actions">
                  <button
                    id="btn-capsule-add-ics"
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      downloadTimeCapsuleIcs(capsule, state.title, lang);
                      onCalendarDownloaded();
                    }}
                  >
                    <CalendarPlus size={14} />
                    <span>{t(lang, 'capsuleCalendarBtn')}</span>
                  </button>

                  {!countdown.ready &&
                    (!confirmEarlyBreak ? (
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
                    ))}
                </div>

                {/* Archival Safeguard: Honest iOS Safari 7-day ITP notice + 1-click .mine.json backup */}
                <div className="capsule-safeguard-box" id="capsule-safeguard-box">
                  <div className="capsule-safeguard-head">
                    <ShieldAlert size={15} strokeWidth={1.8} />
                    <strong>{t(lang, 'capsuleSafeguardTitle')}</strong>
                  </div>
                  <p className="capsule-safeguard-desc">{t(lang, 'capsuleSafeguardDesc')}</p>
                  <button
                    id="btn-capsule-backup-json"
                    type="button"
                    className="btn-secondary"
                    style={{ height: 34, fontSize: 12 }}
                    onClick={onExportBackup}
                  >
                    <Download size={13} />
                    <span>{t(lang, 'capsuleBackupBtn')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* STATE 3: Unsealed Archival Letter View */}
            {isOpened && capsule && (
              <div className="capsule-opened-paper capsule-opened-paper-lg" id="capsule-opened-letter">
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
                      {lang === 'tr'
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
                      setConfirmEarlyBreak(false);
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
    </div>
  );
};
